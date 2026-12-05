import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createStaticConvexHullShape, exportConvexGeometry, installStaticHullContacts } from './convexHullCollision.js';

// Simplified Dream Chaser exterior based on the supplied vehicle reference.
// Model axes: X span, Y up, +Z nose. Approx. 9 m long and 7.16 m across.
const INSPECTION_POSITION = new THREE.Vector3(-15, -4, 7);
const COLLISION_OVERLAY_NAME = 'Dream Chaser Cannon collision hulls';

function addCollisionOverlay(vehicle, body) {
  const overlay = new THREE.Group();
  overlay.name = COLLISION_OVERLAY_NAME;
  overlay.visible = false;
  const material = new THREE.LineBasicMaterial({
    color: 0xffc05c, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false
  });

  body.shapes.forEach((shape, index) => {
    const surface = new THREE.BufferGeometry();
    const positions = shape.vertices.flatMap(vertex => vertex.toArray());
    const triangles = [];
    for (const face of shape.faces) {
      for (let i = 1; i < face.length - 1; i++) triangles.push(face[0], face[i], face[i + 1]);
    }
    surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    surface.setIndex(triangles);
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(surface), material);
    surface.dispose();
    outline.position.copy(body.shapeOffsets[index]);
    outline.quaternion.copy(body.shapeOrientations[index]);
    overlay.add(outline);
  });

  vehicle.add(overlay);
}

export function setInspectionCollisionVisibility(vehicle, visible) {
  const overlay = vehicle?.getObjectByName(COLLISION_OVERLAY_NAME);
  if (overlay) overlay.visible = visible;
}

async function loadDetailedInspectionVehicle(scene, world) {
  const url = new URL('./assets/dream-chaser/dream-chaser.glb?v=2', import.meta.url);
  const { scene: model } = await new GLTFLoader().loadAsync(url.href);
  const hulls = model.userData.collisionHulls;
  if (!hulls) throw new Error('Missing Dream Chaser collision geometry');

  const body = new CANNON.Body({
    mass: 0,
    position: new CANNON.Vec3(INSPECTION_POSITION.x, INSPECTION_POSITION.y, INSPECTION_POSITION.z)
  });
  installStaticHullContacts(world);
  // The GLB stores reduced collision outlines separately from the render mesh.
  // Each section retains its own hull, leaving the gaps between sections open.
  for (const points of Object.values(hulls)) {
    const geometry = new ConvexGeometry(points.map(point => new THREE.Vector3(...point)));
    const data = exportConvexGeometry(geometry);
    geometry.dispose();
    const { shape, center } = createStaticConvexHullShape(data);
    body.addShape(shape, center);
  }

  const vehicle = new THREE.Group();
  vehicle.name = 'Dream Chaser inspection vehicle';
  vehicle.position.copy(INSPECTION_POSITION);
  model.quaternion.copy(body.quaternion);
  model.traverse(child => {
    if (child.isMesh) {
      child.castShadow = !child.material.alphaTest;
      child.receiveShadow = true;
    }
  });
  const spaceplane = model.getObjectByName('Dream_Chaser');
  if (spaceplane) {
    model.updateMatrixWorld(true);
    await addReferenceMarkings(spaceplane, model);
  }
  vehicle.add(model);
  const fill = new THREE.PointLight(0xffffff, 18, 12);
  fill.position.set(4, 5, 2);
  vehicle.add(fill);
  addCollisionOverlay(vehicle, body);
  scene.add(vehicle);
  world.addBody(body);
  return vehicle;
}

export async function addInspectionVehicle(scene, world) {
  try {
    return await loadDetailedInspectionVehicle(scene, world);
  } catch (error) {
    console.warn('Using the built-in Dream Chaser model:', error);
    return addBuiltInInspectionVehicle(scene, world);
  }
}

// Sample a grid onto the fuselage so panels and lettering follow its curvature.
function addHullPanel(fuselage, vehicle, corners, direction, material, offset = 0.014, acceptsHit = () => true) {
  const geometry = new THREE.PlaneGeometry(1, 1, 16, 8);
  const positions = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const raycaster = new THREE.Raycaster();
  const top = new THREE.Vector3();
  const bottom = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const points = corners.map(point => new THREE.Vector3(...point));
  for (let i = 0; i < positions.count; i++) {
    top.copy(points[0]).lerp(points[1], uv.getX(i));
    bottom.copy(points[2]).lerp(points[3], uv.getX(i));
    origin.copy(bottom).lerp(top, uv.getY(i));
    raycaster.set(origin, direction);
    const hit = raycaster.intersectObject(fuselage, true)[0];
    if (!hit || !acceptsHit(hit)) {
      geometry.dispose();
      return;
    }
    const point = hit.point.addScaledVector(direction, -offset);
    positions.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  const panel = new THREE.Mesh(geometry, material);
  vehicle.add(panel);
  return panel;
}

function createDecal(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const paint = canvas.getContext('2d');
  draw(paint);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
}

function createMarkingMaterial() {
  return createDecal(1024, 256, paint => {
    paint.strokeStyle = '#cb9537';
    paint.lineWidth = 16;
    paint.beginPath();
    paint.ellipse(351, 122, 305, 84, -0.08, Math.PI * 0.83, Math.PI * 1.64);
    paint.stroke();
    paint.fillStyle = '#17445d';
    paint.font = 'italic bold 88px Arial, sans-serif';
    paint.fillText('Dream Chaser', 74, 152);
  });
}

async function addReferenceMarkings(fuselage, vehicle) {
  const dreamChaser = createDecal(768, 220, paint => {
    paint.fillStyle = '#101318';
    paint.beginPath();
    paint.moveTo(345, 15);
    paint.bezierCurveTo(210, 32, 28, 85, 15, 138);
    paint.bezierCurveTo(0, 183, 206, 208, 421, 165);
    paint.quadraticCurveTo(552, 142, 741, 79);
    paint.quadraticCurveTo(520, 140, 344, 149);
    paint.bezierCurveTo(212, 157, 95, 146, 90, 117);
    paint.quadraticCurveTo(112, 68, 345, 15);
    paint.fill();
    paint.beginPath();
    paint.moveTo(333, 23);
    paint.lineTo(340, 5);
    paint.lineTo(358, 12);
    paint.quadraticCurveTo(402, -3, 415, 4);
    paint.quadraticCurveTo(400, 17, 333, 23);
    paint.fill();
    paint.font = 'italic bold 114px Arial, sans-serif';
    paint.fillText('Dream Chaser', 93, 144, 660);
  });
  const sierraSpace = createDecal(512, 176, paint => {
    paint.fillStyle = '#101318';
    paint.textAlign = 'center';
    paint.font = 'italic 112px Helvetica, Arial, sans-serif';
    paint.fillText('SIERRA', 256, 111, 490);
    paint.font = '38px Helvetica, Arial, sans-serif';
    paint.fillText('S P A C E', 256, 162);
  });
  const markings = [
    { name: 'Dream Chaser wordmark', centerZ: 0.97, width: 1.29, bottom: 0.22, top: 0.395, material: dreamChaser },
    { name: 'Sierra Space marking', centerZ: 0.94, width: 0.68, bottom: 0.09, top: 0.215, material: sierraSpace },
    { name: 'United States flag', centerZ: -0.12, width: 0.47, bottom: 0.15, top: 0.40, material: createFlagMaterial() }
  ];
  const isWhiteHull = hit => hit.object.material.name.startsWith('white');
  for (const side of [-1, 1]) {
    for (const { name, centerZ, width, bottom, top, material } of markings) {
      // Allow the browser to paint between the surface projections.
      await new Promise(resolve => setTimeout(resolve, 0));
      const left = centerZ + side * width / 2;
      const right = centerZ - side * width / 2;
      const x = side * 4;
      const panel = addHullPanel(fuselage, vehicle, [
        [x, top, left], [x, top, right], [x, bottom, left], [x, bottom, right]
      ], new THREE.Vector3(-side, 0, 0), material, 0.013, isWhiteHull);
      if (panel) panel.name = name;
    }
  }
}

function createFlagMaterial() {
  return createDecal(320, 192, paint => {
    const stripe = 192 / 13;
    for (let i = 0; i < 13; i++) {
      paint.fillStyle = i % 2 ? '#f7f4ea' : '#a72c35';
      paint.fillRect(0, Math.floor(i * stripe), 320, Math.ceil(stripe));
    }
    paint.fillStyle = '#243251';
    paint.fillRect(0, 0, 128, 7 * stripe);
    paint.fillStyle = '#fff';
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < (row % 2 ? 5 : 6); col++) {
        paint.beginPath();
        paint.arc(13 + col * 20 + (row % 2) * 10, 8 + row * 11, 2.6, 0, 2 * Math.PI);
        paint.fill();
      }
    }
  });
}

function addFuselageTileUVs(geometry) {
  const positions = geometry.getAttribute('position');
  const uvs = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i += 3) {
    const angles = [i, i + 1, i + 2].map(index =>
      Math.atan2(positions.getX(index), positions.getY(index)) / (Math.PI * 2) + 0.5);
    const crossesBellySeam = Math.max(...angles) - Math.min(...angles) > 0.5;
    angles.forEach((angle, corner) => {
      const index = i + corner;
      uvs[index * 2] = crossesBellySeam && angle < 0.5 ? angle + 1 : angle;
      uvs[index * 2 + 1] = (positions.getZ(index) + 4.5) / 9;
    });
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function createFuselageFinish() {
  const finish = document.createElement('canvas');
  const relief = document.createElement('canvas');
  finish.width = relief.width = 1024;
  finish.height = relief.height = 1024;
  const paint = finish.getContext('2d');
  const height = relief.getContext('2d');
  paint.fillStyle = '#d8dade';
  paint.fillRect(0, 0, 1024, 1024);
  height.fillStyle = '#959595';
  height.fillRect(0, 0, 1024, 1024);
  for (let row = 0; row < 32; row++) {
    for (let column = -1; column < 32; column++) {
      const x = column * 32 + (row % 2) * 16;
      const y = row * 32;
      const shade = 244 + ((row * 23 + (column + 1) * 13) % 9);
      paint.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      paint.fillRect(x + 1, y + 1, 31, 31);
      height.fillStyle = '#dedede';
      height.fillRect(x + 1, y + 1, 31, 31);
    }
  }
  const map = new THREE.CanvasTexture(finish);
  const bumpMap = new THREE.CanvasTexture(relief);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = bumpMap.wrapS = THREE.RepeatWrapping;
  return { map, bumpMap, bumpScale: 0.006 };
}

function createCockpitGlass() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const paint = canvas.getContext('2d');
  const tint = paint.createLinearGradient(0, 0, 38, 128);
  tint.addColorStop(0, '#6c8294');
  tint.addColorStop(0.28, '#354859');
  tint.addColorStop(0.63, '#101a27');
  tint.addColorStop(1, '#273b50');
  paint.fillStyle = tint;
  paint.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, emissive: 0x121e2c, emissiveIntensity: 0.22,
    metalness: 0.15, roughness: 0.19, side: THREE.DoubleSide
  });
}

function smoothHullNormals(geometry, faces, vertexCount) {
  const normals = geometry.getAttribute('normal');
  const sums = Array.from({ length: vertexCount }, () => new THREE.Vector3());
  const normal = new THREE.Vector3();
  faces.forEach((face, index) => {
    normal.fromBufferAttribute(normals, index * 3);
    face.forEach(vertex => sums[vertex].add(normal));
  });
  sums.forEach(sum => sum.normalize());
  faces.forEach((face, index) => {
    face.forEach((vertex, corner) => {
      const sum = sums[vertex];
      normals.setXYZ(index * 3 + corner, sum.x, sum.y, sum.z);
    });
  });
}

function addCargoModule(vehicle, addStructure) {
  const metal = new THREE.Color(0xafbac3);
  const frame = new THREE.Color(0x475560);
  const radiator = new THREE.Color(0xdce4e8);
  function collar(zFront, zBack, frontRadius, backRadius, color) {
    const points = [];
    for (let i = 0; i < 12; i++) {
      const theta = i * Math.PI / 6;
      points.push(new THREE.Vector3(frontRadius * Math.cos(theta), frontRadius * Math.sin(theta), zFront));
      points.push(new THREE.Vector3(backRadius * Math.cos(theta), backRadius * Math.sin(theta), zBack));
    }
    addStructure(points, () => color);
  }
  function box(x, y, z, halfX, halfY, halfZ, color) {
    const points = [];
    for (const dx of [-halfX, halfX]) {
      for (const dy of [-halfY, halfY]) {
        for (const dz of [-halfZ, halfZ]) points.push(new THREE.Vector3(x + dx, y + dy, z + dz));
      }
    }
    addStructure(points, () => color);
  }

  // The forward collar overlaps the aft bulkhead to make a continuous assembly.
  collar(-4.44, -4.82, 0.78, 0.84, frame);
  collar(-4.82, -5.54, 0.84, 1.36, radiator);
  collar(-5.54, -8.02, 1.36, 1.36, metal);
  for (const z of [-5.64, -6.79, -7.91]) {
    collar(z, z - 0.055, 1.385, 1.385, radiator);
  }
  collar(-8.02, -8.28, 1.36, 1.08, radiator);
  collar(-8.28, -8.51, 0.63, 0.63, frame);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.065, 10, 32),
    new THREE.MeshStandardMaterial({ color: 0xbac8cd, metalness: 0.72, roughness: 0.35 })
  );
  rim.position.z = -8.53;
  vehicle.add(rim);

  const cells = createDecal(640, 384, paint => {
    paint.fillStyle = '#a3aebb';
    paint.fillRect(0, 0, 640, 384);
    paint.fillStyle = '#152639';
    paint.fillRect(7, 7, 626, 370);
    for (let row = 0; row < 12; row++) {
      for (let column = 0; column < 20; column++) {
        paint.fillStyle = (row + column) % 3 === 0 ? '#304968' : '#233756';
        paint.fillRect(12 + column * 31, 12 + row * 30, 29, 28);
      }
    }
    paint.fillStyle = '#748da5';
    paint.fillRect(11, 188, 618, 6);
  });
  for (const side of [-1, 1]) {
    box(side * 1.69, 0.12, -6.72, 0.50, 0.065, 0.075, frame);
    box(side * 2.10, 0.12, -6.72, 0.13, 0.13, 0.15, radiator);
    box(side * 1.38, 0.24, -6.72, 0.12, 0.28, 0.32, radiator);
    // A continuous spine joins the separate folding array sections.
    box(side * 4.26, 0.12, -6.72, 2.13, 0.033, 0.055, frame);
    for (let section = 0; section < 4; section++) {
      const x = side * (2.71 + section * 1.05);
      box(x, 0.12, -6.72, 0.50, 0.025, 0.58, frame);
      const surface = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.16), cells);
      surface.rotation.x = -Math.PI / 2;
      surface.position.set(x, 0.147, -6.72);
      vehicle.add(surface);
    }
  }
}

function addBuiltInInspectionVehicle(scene, world) {
  const vehicle = new THREE.Group();
  vehicle.name = 'Dream Chaser inspection vehicle';
  const body = new CANNON.Body({
    mass: 0,
    position: new CANNON.Vec3(INSPECTION_POSITION.x, INSPECTION_POSITION.y, INSPECTION_POSITION.z)
  });
  const white = new THREE.Color(0xe8ebef);
  const tiles = new THREE.Color(0x262c35);
  const windowMaterial = createCockpitGlass();
  const windowFrame = new THREE.MeshStandardMaterial({
    color: 0x101923, roughness: 0.48, side: THREE.DoubleSide
  });

  function addStructure(points, surfaceColor, { smooth = false, tiled = false } = {}) {
    const geometry = new ConvexGeometry(points);
    const positions = geometry.getAttribute('position');
    const colors = [];
    const vertexIndices = new Map();
    const vertices = [];
    const faces = [];
    const origin = new CANNON.Vec3();
    const faceCenter = new THREE.Vector3();
    const faceNormal = new THREE.Vector3();
    const normals = geometry.getAttribute('normal');

    for (let i = 0; i < positions.count; i += 3) {
      const face = [];
      faceCenter.set(0, 0, 0);
      for (let j = i; j < i + 3; j++) {
        const x = positions.getX(j);
        const y = positions.getY(j);
        const z = positions.getZ(j);
        const key = [x, y, z].join(',');
        if (!vertexIndices.has(key)) {
          vertexIndices.set(key, vertices.length);
          const vertex = new CANNON.Vec3(x, y, z);
          vertices.push(vertex);
          origin.vadd(vertex, origin);
        }
        face.push(vertexIndices.get(key));
        faceCenter.x += x;
        faceCenter.y += y;
        faceCenter.z += z;
      }
      faces.push(face);
      faceNormal.fromBufferAttribute(normals, i);
      const color = surfaceColor(faceCenter.multiplyScalar(1 / 3), faceNormal);
      for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b);
    }

    origin.scale(1 / vertices.length, origin);
    for (const vertex of vertices) vertex.vsub(origin, vertex);
    body.addShape(new CANNON.ConvexPolyhedron({ vertices, faces }), origin);

    if (smooth) smoothHullNormals(geometry, faces, vertices.length);
    if (tiled) addFuselageTileUVs(geometry);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.72, metalness: 0.12,
      ...(tiled ? createFuselageFinish() : {})
    }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    vehicle.add(mesh);
    return mesh;
  }

  // Fuselage stations define the blunt nose, broad lifting body and aft taper.
  const fuselage = [];
  for (const [z, width, height, centerY] of [
    [-4.5, 0.92, 0.52, 0.05],
    [-3.75, 1.20, 0.68, 0.12],
    [-2.1, 1.39, 0.81, 0.21],
    [0.15, 1.28, 0.89, 0.23],
    [1.45, 1.18, 0.86, 0.22],
    [2.25, 1.05, 0.79, 0.18],
    [2.9, 0.94, 0.62, 0.05],
    [3.5, 0.78, 0.49, -0.02],
    [3.95, 0.64, 0.39, -0.10],
    [4.24, 0.48, 0.30, -0.14],
    [4.42, 0.31, 0.22, -0.16],
    [4.5, 0.10, 0.10, -0.16]
  ]) {
    for (let segment = 0; segment < 24; segment++) {
      const angle = segment * Math.PI / 12;
      fuselage.push(new THREE.Vector3(width * Math.cos(angle),
        Math.max(-0.56, centerY + height * Math.sin(angle)), z));
    }
  }
  const fuselageMesh = addStructure(fuselage,
    point => point.y < -0.25 || point.z > 3.62 ? tiles : white, { smooth: true, tiled: true });
  const down = new THREE.Vector3(0, -1, 0);
  const hatch = createDecal(192, 192, paint => {
    paint.strokeStyle = '#70808c';
    paint.lineWidth = 4;
    paint.beginPath();
    paint.roundRect(15, 15, 162, 162, 18);
    paint.stroke();
    paint.fillStyle = '#455461';
    paint.fillRect(78, 139, 36, 8);
  });
  addHullPanel(fuselageMesh, vehicle, [
    [-0.39, 2, 0.74], [0.39, 2, 0.74], [-0.39, 2, -0.20], [0.39, 2, -0.20]
  ], down, hatch);

  const nosePorts = createDecal(256, 128, paint => {
    for (const x of [55, 128, 201]) {
      paint.fillStyle = '#a8aaa6';
      paint.beginPath();
      paint.ellipse(x, 64, 28, 21, 0, 0, 2 * Math.PI);
      paint.fill();
      paint.fillStyle = '#111920';
      paint.beginPath();
      paint.ellipse(x, 65, 22, 15, 0, 0, 2 * Math.PI);
      paint.fill();
    }
  });
  addHullPanel(fuselageMesh, vehicle, [
    [-0.25, -0.07, 5], [0.25, -0.07, 5], [-0.25, -0.24, 5], [0.25, -0.24, 5]
  ], new THREE.Vector3(0, 0, -1), nosePorts);
  addHullPanel(fuselageMesh, vehicle, [
    [-0.77, 2, 2.42], [0.77, 2, 2.42],
    [-0.51, 2, 3.18], [0.51, 2, 3.18]
  ], down, windowFrame);

  const markings = createMarkingMaterial();
  const flag = createFlagMaterial();
  for (const side of [-1, 1]) {
    // Separate windshield panes leave a narrow center post and a dark frame.
    addHullPanel(fuselageMesh, vehicle, [
      [side * 0.035, 2, 2.49], [side * 0.63, 2, 2.49],
      [side * 0.04, 2, 3.10], [side * 0.46, 2, 3.07]
    ], down, windowMaterial, 0.027);
    addHullPanel(fuselageMesh, vehicle, [
      [side * 3, 0.76, 2.58], [side * 3, 0.83, 1.67],
      [side * 3, 0.50, 2.62], [side * 3, 0.61, 1.78]
    ], new THREE.Vector3(-side, 0, 0), windowFrame);
    addHullPanel(fuselageMesh, vehicle, [
      [side * 3, 0.73, 2.51], [side * 3, 0.79, 1.77],
      [side * 3, 0.55, 2.54], [side * 3, 0.65, 1.85]
    ], new THREE.Vector3(-side, 0, 0), windowMaterial, 0.027);

    // Lay out the text nose-to-tail on one side and reverse its placement
    // on the other so both sides read left-to-right when viewed externally.
    addHullPanel(fuselageMesh, vehicle, [
      [side * 3, 0.45, 1.55 + side * 0.94], [side * 3, 0.45, 1.55 - side * 0.94],
      [side * 3, -0.02, 1.55 + side * 0.94], [side * 3, -0.02, 1.55 - side * 0.94]
    ], new THREE.Vector3(-side, 0, 0), markings, 0.018);
    addHullPanel(fuselageMesh, vehicle, [
      [side * 3, 0.49, -0.62 + side * 0.37], [side * 3, 0.49, -0.62 - side * 0.37],
      [side * 3, 0.04, -0.62 + side * 0.37], [side * 3, 0.04, -0.62 - side * 0.37]
    ], new THREE.Vector3(-side, 0, 0), flag, 0.018);

    // Broad roots start inside the lifting body. The thin outer section
    // sweeps back and rises sharply at the tip in the reference silhouette.
    const wing = [];
    for (const [x, leadingZ, trailingZ, y, thickness] of [
      [0.72, 1.25, -4.05, 0.14, 0.33],
      [1.30, 0.68, -4.08, 0.02, 0.22],
      [2.10, -1.12, -3.81, 0.12, 0.12],
      [2.53, -1.91, -3.48, 0.77, 0.075],
      [3.58, -3.08, -4.00, 1.60, 0.028]
    ]) {
      const chord = leadingZ - trailingZ;
      wing.push(
        new THREE.Vector3(side * x, y, leadingZ),
        new THREE.Vector3(side * x, y + thickness, leadingZ - 0.22 * chord),
        new THREE.Vector3(side * x, y - thickness, leadingZ - 0.40 * chord),
        new THREE.Vector3(side * x, y, trailingZ)
      );
    }
    const wingMesh = addStructure(wing, (_point, normal) =>
      normal.y < -0.30 || normal.z > 0.54 ? tiles : white);
    addHullPanel(wingMesh, vehicle, [
      [side * 1.42, 3, -2.62], [side * 1.98, 3, -2.62],
      [side * 1.42, 3, -2.97], [side * 1.98, 3, -2.97]
    ], down, flag, 0.009);
  }

  const fin = [];
  for (const [y, z, halfWidth] of [[0.57, -1.37, 0.09], [0.43, -4.19, 0.11],
    [1.33, -3.57, 0.029], [1.28, -4.19, 0.035]]) {
    fin.push(new THREE.Vector3(-halfWidth, y, z), new THREE.Vector3(halfWidth, y, z));
  }
  addStructure(fin, point => point.y > 1.1 ? tiles : white);

  const engineMaterial = new THREE.MeshStandardMaterial({
    color: 0x64564a, metalness: 0.65, roughness: 0.40, side: THREE.DoubleSide
  });
  const engineProfile = [[0.10, 0], [0.125, 0.06], [0.15, 0.16], [0.25, 0.43],
    [0.226, 0.43], [0.13, 0.17], [0.087, 0.06]].map(([radius, length]) =>
    new THREE.Vector2(radius, length));
  const bell = new THREE.LatheGeometry(engineProfile, 24);
  for (const x of [-0.89, 0.89]) {
    const nozzle = new THREE.Mesh(bell, engineMaterial);
    nozzle.rotation.x = -Math.PI / 2;
    nozzle.position.set(x, -0.24, -4.33);
    vehicle.add(nozzle);
  }
  addCargoModule(vehicle, addStructure);

  // Fill the side visible from the default flight start for close inspection.
  const inspectionFill = new THREE.PointLight(0xffffff, 18, 12);
  inspectionFill.position.set(4, 5, 2);
  vehicle.add(inspectionFill);

  vehicle.position.copy(INSPECTION_POSITION);
  addCollisionOverlay(vehicle, body);
  scene.add(vehicle);
  world.addBody(body);
  return vehicle;
}
