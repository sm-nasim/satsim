// File: environmentSetup.js
// Static scene decoration extracted from simulation.js: space station model,
// lighting rig, world axes helper, and the eye-chart target plane.
// Each function only needs the THREE scene (and optionally a config path).

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const MODEL_PATH = new URL('./assets/gateway/gateway-core-optimized.glb', import.meta.url);

// Publish the station once its model and world transforms are ready.
export function loadSpaceStation(scene, onLoaded) {
  const decoder = new DRACOLoader().setDecoderPath('https://unpkg.com/three@0.168.0/examples/jsm/libs/draco/gltf/');
  const loader = new GLTFLoader().setDRACOLoader(decoder);
  loader.load(MODEL_PATH.href, gltf => {
    decoder.dispose();
    const station = gltf.scene;
    station.scale.set(1,1,1);
    const rot1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI/180*-25);
    station.quaternion.multiply(rot1);
    const rot2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI/180*-10);
    station.quaternion.multiply(rot2);
    station.position.set(0, 0, 0);
    station.traverse((child) => {
      if (child.isMesh) {
        child.receiveShadow = true;
        child.castShadow = true;
      }
    });
    scene.add(station);
    station.updateWorldMatrix(true, true);
    onLoaded(station);
  }, undefined, error => {
    decoder.dispose();
    console.error('Gateway model failed to load:', error);
  });
}

// Add the lighting rig: low ambient, key directional light with high-quality
// shadows, and a soft fill light. Also adds a small world-axes helper.
export function setupLighting(scene, shadowMapSize = 2048) {
  // Reduced ambient light intensity to make shadows appear darker in shadowed areas
  scene.add(new THREE.AmbientLight(0x111111));

  // Use the shadow resolution selected by the simulator's graphics mode.
  const dirLight = new THREE.DirectionalLight(0xffffff, 2.5);
  // Keep the sun angle while placing Dream Chaser in front of its shadow camera.
  dirLight.position.set(-30, -6, -3);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 100;
  dirLight.shadow.camera.left = -20;
  dirLight.shadow.camera.right = 20;
  dirLight.shadow.camera.top = 20;
  dirLight.shadow.camera.bottom = -20;
  dirLight.shadow.normalBias = 0.001;
  dirLight.shadow.radius = 4;
  scene.add(dirLight);

  // Secondary fill light for subtle shadow gradients
  const fillLight = new THREE.DirectionalLight(0x334466, 0.15);
  fillLight.position.set(5, 1, 2);
  scene.add(fillLight);

  scene.add(new THREE.AxesHelper(5));
}

// Add the eye-chart target plane to the scene (loaded from 'eyechart.png').
export function addEyeChart(scene) {
  const textureLoader = new THREE.TextureLoader();
  textureLoader.load('eyechart.png', (texture) => {
    // Get the aspect ratio of the image
    const aspectRatio = texture.image.width / texture.image.height;

    // Set the longer dimension to 0.5m
    let width, height;
    if (aspectRatio > 1) {
      // Image is wider than tall
      width = 0.5;
      height = 0.5 / aspectRatio;
    } else {
      // Image is taller than wide (typical eye chart)
      height = 0.5;
      width = 0.5 * aspectRatio;
    }

    // Create plane geometry with calculated dimensions
    const eyeChartGeometry = new THREE.PlaneGeometry(width, height);
    const eyeChartMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      side: THREE.DoubleSide,
      metalness: 0,
      roughness: 1
    });
    const eyeChartMesh = new THREE.Mesh(eyeChartGeometry, eyeChartMaterial);

    // Position the eye chart
    eyeChartMesh.position.set(0, 0, 15);
    eyeChartMesh.receiveShadow = true;

    // Explicitly set rotation to face +z direction
    eyeChartMesh.rotation.set(0, 0, 0);

    scene.add(eyeChartMesh);
    console.log('Eye chart added to scene:', { width, height, position: eyeChartMesh.position });
  });
}
