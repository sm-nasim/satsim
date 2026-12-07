import * as THREE from 'three';

// The configuration gives the force on the craft. The cone tip points along the exhaust.
export function createThrusterNozzle(position, forceDirection) {
  const geometry = new THREE.ConeGeometry(0.03, 0.08, 8);
  const material = new THREE.MeshStandardMaterial({
    color: 0xff5500, emissive: 0x451402, metalness: 0.1, roughness: 0.8
  });
  material.userData.idleEmissive = material.emissive.getHex();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  const exhaustDirection = new THREE.Vector3().copy(forceDirection).normalize().negate();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), exhaustDirection);
  return mesh;
}
