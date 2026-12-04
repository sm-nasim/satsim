import * as CANNON from 'cannon-es';

// Legacy exports store one copy of each vertex per triangle. Share indices
// at identical positions while keeping the original world-space surface.
function weldHull(vertices, faces) {
  const unique = [];
  const byPosition = new Map();
  const indices = vertices.map(({ x, y, z }) => {
    const key = `${x},${y},${z}`;
    if (!byPosition.has(key)) {
      byPosition.set(key, unique.length);
      unique.push({ x, y, z });
    }
    return byPosition.get(key);
  });
  return { vertices: unique, faces: faces.map(face => face.map(index => indices[index])) };
}

export function exportConvexGeometry(geometry) {
  const positions = geometry.getAttribute('position');
  const vertices = Array.from({ length: positions.count }, (_, index) => ({
    x: positions.getX(index),
    y: positions.getY(index),
    z: positions.getZ(index)
  }));
  const indices = geometry.getIndex();
  const faces = [];
  for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
    faces.push(indices ? [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)] : [i, i + 1, i + 2]);
  }
  return weldHull(vertices, faces);
}

class StaticConvexHull extends CANNON.ConvexPolyhedron {
  clipAgainstHull(position, rotation, other, otherPosition, otherRotation, axis, minDistance, maxDistance, contacts) {
    const referenceBounds = [];
    const otherBounds = [];
    CANNON.ConvexPolyhedron.project(this, axis, position, rotation, referenceBounds);
    CANNON.ConvexPolyhedron.project(other, axis, otherPosition, otherRotation, otherBounds);
    const positiveExit = referenceBounds[0] - otherBounds[1];
    const negativeExit = otherBounds[0] - referenceBounds[1];

    // Cannon orients the axis using the hull centers. Near a thin, tapered
    // wing that can pick the far face. Use the shorter exit for the contact
    // normal and bound the correction by the overlap on that axis.
    const penetration = Math.min(positiveExit, negativeExit);
    if (positiveExit < negativeExit) axis.negate(axis);
    super.clipAgainstHull(position, rotation, other, otherPosition, otherRotation,
      axis, Math.max(minDistance, -penetration), maxDistance, contacts);
  }

  // Cannon 0.20 reconstructs clipping planes from the first faces that
  // share a vertex with the witness face. That list need not contain the
  // planes that bound it on a triangulated hull. Clip by the actual hull.
  clipFaceAgainstHull(separatingNormal, position, rotation, worldVertices, minDistance, maxDistance, contacts) {
    const inverse = rotation.conjugate();
    const localNormal = inverse.vmult(separatingNormal);
    let witness = 0;
    for (let i = 1; i < this.faceNormals.length; i++) {
      if (this.faceNormals[i].dot(localNormal) < this.faceNormals[witness].dot(localNormal)) witness = i;
    }

    let polygon = worldVertices.map(vertex => inverse.vmult(vertex.vsub(position)));
    for (let i = 0; i < this.faces.length && polygon.length >= 2; i++) {
      if (i === witness) continue;
      const clipped = [];
      this.clipFaceAgainstPlane(polygon, clipped, this.faceNormals[i], this.getPlaneConstantOfFace(i));
      polygon = clipped;
    }

    const normal = this.faceNormals[witness];
    const plane = this.getPlaneConstantOfFace(witness);
    const worldNormal = rotation.vmult(normal);
    for (const vertex of polygon) {
      const depth = Math.max(minDistance, normal.dot(vertex) + plane);
      if (depth <= Math.min(maxDistance, 1e-6)) {
        contacts.push({ point: rotation.vmult(vertex).vadd(position), normal: worldNormal, depth });
      }
    }
  }
}

const configuredWorlds = new WeakSet();

export function installStaticHullContacts(world) {
  if (configuredWorlds.has(world)) return;
  configuredWorlds.add(world);
  const narrowphase = world.narrowphase;
  const originalBoxConvex = narrowphase.boxConvex;

  narrowphase.boxConvex = function (box, hull, boxPosition, hullPosition, boxRotation, hullRotation,
    boxBody, hullBody, boxShape, hullShape, justTest) {
    if (!(hull instanceof StaticConvexHull)) return originalBoxConvex.apply(this, arguments);

    // Cannon normally takes one incident triangle from the station mesh.
    // Using the station as reference clips a box face against the full hull.
    const boxPolyhedron = box.convexPolyhedronRepresentation;
    boxPolyhedron.material = box.material;
    boxPolyhedron.collisionResponse = box.collisionResponse;
    return this.convexConvex(hull, boxPolyhedron, hullPosition, boxPosition, hullRotation, boxRotation,
      hullBody, boxBody, hullShape ?? hull, boxShape ?? box, justTest);
  };
}

export function createStaticConvexHullShape(data) {
  const hull = weldHull(data.vertices, data.faces);
  const vertices = hull.vertices.map(v => new CANNON.Vec3(v.x, v.y, v.z));
  const center = new CANNON.Vec3();
  for (const vertex of vertices) center.vadd(vertex, center);
  center.scale(1 / vertices.length, center);
  for (const vertex of vertices) vertex.vsub(center, vertex);

  const faces = hull.faces.map(face => {
    const [a, b, c] = face.map(index => vertices[index]);
    const normal = b.vsub(a).cross(c.vsub(a));
    return normal.dot(a) < 0 ? face.reverse() : face;
  });
  return { shape: new StaticConvexHull({ vertices, faces }), center };
}

export function createStaticConvexHullBody(data) {
  const { shape, center } = createStaticConvexHullShape(data);
  return new CANNON.Body({ mass: 0, position: center, shape });
}
