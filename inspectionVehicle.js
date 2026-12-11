import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createStaticConvexHullShape, exportConvexGeometry, installStaticHullContacts } from './convexHullCollision.js';

const MODEL_URL = new URL('./assets/dream-chaser/dream-chaser.glb?v=fuselage-markings', import.meta.url);
const DRACO_PATH = 'https://unpkg.com/three@0.168.0/examples/jsm/libs/draco/gltf/';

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

function placeAtGatewayPort(vehicle, model, station) {
  // The outward axial port on I-Hab. The source ring points along its local +X.
  const ring = station.getObjectByName('NDS_port_active003');
  const hatch = station.getObjectByName('NDS_port_active_hatch003');
  const cargo = model.getObjectByName('Cargo_module');
  if (!ring?.isMesh || !hatch?.isMesh || !cargo) {
    throw new Error('Missing I-Hab docking ring or Dream Chaser cargo module');
  }

  ring.geometry.computeBoundingBox();
  hatch.geometry.computeBoundingBox();
  const hatchCenter = hatch.geometry.boundingBox.getCenter(new THREE.Vector3());
  const attachPoint = ring.worldToLocal(hatch.localToWorld(hatchCenter));
  attachPoint.x = ring.geometry.boundingBox.max.x;
  ring.localToWorld(attachPoint);
  const outward = new THREE.Vector3(1, 0, 0).transformDirection(ring.matrixWorld);

  // Dream Chaser's +Z runs aft-to-nose. Keep the solar arrays level with
  // the station while matching the axis of the two docking rings.
  const up = new THREE.Vector3(0, 1, 0).transformDirection(station.matrixWorld);
  const right = new THREE.Vector3().crossVectors(up, outward).normalize();
  up.crossVectors(outward, right).normalize();
  vehicle.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, outward));

  const bounds = new THREE.Box3().setFromObject(cargo);
  const aft = bounds.getCenter(new THREE.Vector3());
  aft.z = bounds.min.z;
  vehicle.position.copy(attachPoint).addScaledVector(outward, 0.015)
    .sub(aft.applyQuaternion(vehicle.quaternion));
}

export async function addInspectionVehicle(scene, world, station) {
  const decoder = new DRACOLoader().setDecoderPath(DRACO_PATH);
  let model;
  try {
    ({ scene: model } = await new GLTFLoader().setDRACOLoader(decoder).loadAsync(MODEL_URL.href));
  } finally {
    decoder.dispose();
  }
  const hulls = model.userData.collisionHulls;
  if (!hulls) throw new Error('Missing Dream Chaser collision geometry');

  const vehicle = new THREE.Group();
  vehicle.name = 'Dream Chaser inspection vehicle';
  placeAtGatewayPort(vehicle, model, station);

  const body = new CANNON.Body({ mass: 0 });
  body.position.copy(vehicle.position);
  body.quaternion.copy(vehicle.quaternion);
  installStaticHullContacts(world);
  // Each section retains a separate hull so the gaps between sections stay open.
  for (const points of Object.values(hulls)) {
    const geometry = new ConvexGeometry(points.map(point => new THREE.Vector3(...point)));
    const data = exportConvexGeometry(geometry);
    geometry.dispose();
    const { shape, center } = createStaticConvexHullShape(data);
    body.addShape(shape, center);
  }

  model.traverse(child => {
    if (!child.isMesh) return;
    child.castShadow = !child.material.alphaTest;
    child.receiveShadow = true;
  });
  vehicle.add(model);
  addCollisionOverlay(vehicle, body);
  scene.add(vehicle);
  world.addBody(body);
  return vehicle;
}
