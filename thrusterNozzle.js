import * as THREE from 'three';

// The configuration gives the force on the craft. The nozzle opens the other way.
export function createThrusterNozzle(position, forceDirection) {
  const geometry = new THREE.LatheGeometry([
    [0.027, -0.037], [0.045, 0.034], [0.039, 0.037],
    [0.019, -0.032], [0.027, -0.037]
  ].map(([radius, height]) => new THREE.Vector2(radius, height)), 16);
  const material = new THREE.MeshStandardMaterial({
    color: 0xff973f, emissive: 0x8a300a, metalness: 0.1, roughness: 0.8
  });
  material.userData.idleEmissive = material.emissive.getHex();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  const exhaustDirection = new THREE.Vector3().copy(forceDirection).normalize().negate();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), exhaustDirection);
  return mesh;
}
