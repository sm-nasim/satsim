// File: hudUpdater.js

import * as THREE from 'three';
import { drawNavball } from './navball.js';

const attitudeOrientation = new THREE.Quaternion();
const attitudeEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const bodyVelocity = new THREE.Vector3();

// UI elements cache to avoid repeated DOM queries
const uiElements = {
  statusPanel: null,
  positionInfo: null,
  velocityInfo: null,
  angularVelocityInfo: null,
  navballPanel: null,
  navballGrid: null,
  navballMarker: null,
  navballTravel: null,
  attitudeValues: {},
  firingThrusterCount: null,
  thrustIndicators: [],
  statusInfo: null,
  cameraModeInfo: null,
  fineControlInfo: null,
  fuelPercent: null,
  fuelBar: null,
  dryMass: null,
  fuelMass: null,
  totalMass: null,
  controlMode: null,
  reactionWheelStatus: null,
  rwList: null,
  cmgStatus: null,
  cmgList: null,
  lampStatusText: null,
  lampCount: null,
  distInfo: null,
  nearestSurface: null,
  distElements: {},
  dockingTargetLabel: null,
  dockingStatus: null,
  dockDistance: null,
  angularDiff: null,
  dockingSpeed: null,
  dockingAngularSpeed: null
};

// Initialize UI element references
export function initializeUI() {
  uiElements.statusPanel = document.getElementById('status-panel');
  uiElements.positionInfo = document.querySelectorAll('#position-info td');
  uiElements.velocityInfo = document.querySelectorAll('#velocity-info td');
  uiElements.angularVelocityInfo = document.querySelectorAll('#angular-velocity-info td');
  uiElements.navballPanel = document.getElementById('navball-panel');
  uiElements.navballGrid = document.getElementById('navball-grid');
  uiElements.navballMarker = document.getElementById('navball-marker');
  uiElements.navballTravel = document.getElementById('navball-travel');
  for (const angle of ['roll', 'pitch', 'yaw']) {
    uiElements.attitudeValues[angle] = document.getElementById(`${angle}-info`);
  }
  uiElements.firingThrusterCount = document.getElementById('firing-thruster-count');
  uiElements.thrustIndicators = [...document.querySelectorAll('#thrust-indicators [data-direction]')];
  uiElements.statusInfo = document.getElementById('status-info');
  uiElements.cameraModeInfo = document.getElementById('camera-mode-info');
  uiElements.fineControlInfo = document.getElementById('fine-control-info');
  uiElements.fuelPercent = document.getElementById('fuel-percent');
  uiElements.fuelBar = document.getElementById('fuel-bar');
  uiElements.dryMass = document.getElementById('dry-mass');
  uiElements.fuelMass = document.getElementById('fuel-mass');
  uiElements.totalMass = document.getElementById('total-mass');
  uiElements.controlMode = document.getElementById('control-mode');
  uiElements.reactionWheelStatus = document.getElementById('reaction-wheel-status');
  uiElements.rwList = document.getElementById('rw-list');
  uiElements.cmgStatus = document.getElementById('cmg-status');
  uiElements.cmgList = document.getElementById('cmg-list');
  uiElements.lampStatusText = document.getElementById('lamp-status-text');
  uiElements.lampCount = document.getElementById('lamp-count');
  uiElements.distInfo = document.getElementById('distance-info');
  uiElements.nearestSurface = document.getElementById('dist-nearest');
  uiElements.dockingTargetLabel = document.getElementById('docking-target-label');
  uiElements.dockingStatus = document.getElementById('docking-status');
  uiElements.dockDistance = document.getElementById('dock-distance');
  uiElements.angularDiff = document.getElementById('angular-diff');
  uiElements.dockingSpeed = document.getElementById('docking-speed');
  uiElements.dockingAngularSpeed = document.getElementById('docking-angular-speed');
  
  // Cache distance elements
  ['x-pos', 'x-neg', 'y-pos', 'y-neg', 'z-pos', 'z-neg'].forEach(id => {
    uiElements.distElements[id] = document.getElementById(`dist-${id}`);
  });
}

/**
 * Updates all UI elements in a single call for better organization.
 * @param {object} params - Object containing all necessary parameters
 */
export function updateUI(params) {
  const {
    satBody,
    isPaused,
    fuelMass,
    maxFuelMass,
    dryMass,
    attitudeControl,
    lampManager,
    thrusters,
    station,
    inspectionVehicle,
    dockingPortMesh,
    secondSpacecraftMesh,
    satMesh,
    raycaster,
    maxDistance,
    showDistanceInfo,
    cameraSystem,
    fineControlMode,
    isDocked,
    dockingStatus
  } = params;
  
  // Update paused overlay
  togglePausedOverlay(isPaused);
  
  // Update the unified HUD
  updateUnifiedHUD(satBody, isPaused, cameraSystem, fineControlMode, isDocked);
  updateThrustMonitor(thrusters, isPaused);
  
  // Update fuel gauge
  updateFuelGauge(fuelMass, maxFuelMass, dryMass);
  
  // Update attitude control status
  updateAttitudeControlStatus(attitudeControl);
  
  // Update lamp status
  updateLampStatus(lampManager);
  
  // Update docking information
  updateDockingInfo(isDocked, dockingStatus);
  
  // Update distance information if enabled
  if (showDistanceInfo) {
    calculateDistancesToWalls([station, inspectionVehicle, dockingPortMesh, secondSpacecraftMesh], satMesh, raycaster, maxDistance);
  }
}

function updateThrustMonitor(thrusters = [], isPaused) {
  let firing = 0;
  const directions = new Set();
  if (!isPaused) {
    for (const thruster of thrusters) {
      if (!thruster.active) continue;
      firing++;
      for (const axis of ['x', 'y', 'z']) {
        const component = thruster.dir[axis];
        if (Math.abs(component) > 1e-6) directions.add(`${axis}${component > 0 ? '+' : '-'}`);
      }
    }
  }
  const countText = `${firing} firing`;
  if (uiElements.firingThrusterCount && uiElements.firingThrusterCount.textContent !== countText) {
    uiElements.firingThrusterCount.textContent = countText;
  }
  for (const indicator of uiElements.thrustIndicators) {
    const active = String(directions.has(indicator.dataset.direction));
    if (indicator.dataset.firing !== active) indicator.dataset.firing = active;
  }
}

/**
 * Updates the unified HUD with satellite telemetry data, camera mode, and fine control status.
 * @param {object} satBody - The satellite's physics body with position, velocity, etc.
 * @param {boolean} isPaused - The current simulation state (paused or running).
 * @param {object} cameraSystem - The camera system object
 * @param {boolean} fineControlMode - Whether fine control mode is active
 * @param {boolean} isDocked - Whether the spacecraft is docked
 */
function updateUnifiedHUD(satBody, isPaused, cameraSystem, fineControlMode, isDocked) {
  if (!satBody) return;
  
  const p = satBody.position, v = satBody.velocity, av = satBody.angularVelocity;
  const q = satBody.quaternion;
  attitudeOrientation.set(q.x, q.y, q.z, q.w);
  const euler = attitudeEuler.setFromQuaternion(attitudeOrientation);
  const rpy = {
    roll: THREE.MathUtils.radToDeg(euler.z),
    pitch: -THREE.MathUtils.radToDeg(euler.x),
    yaw: THREE.MathUtils.radToDeg(euler.y)
  };
  
  const cameraModeText = cameraSystem ? cameraSystem.getCameraMode() : 'Unknown';
  const fineControlText = fineControlMode ? 'ON' : 'OFF';
  const fineControlColor = fineControlMode ? '#ffd691' : '';
  
  // Position and rates share the same world X/Y/Z columns.
  ['x', 'y', 'z'].forEach((axis, index) => {
    uiElements.positionInfo[index].textContent = p[axis].toFixed(2);
    uiElements.velocityInfo[index].textContent = v[axis].toFixed(2);
    uiElements.angularVelocityInfo[index].textContent = THREE.MathUtils.radToDeg(av[axis]).toFixed(2);
  });
  for (const [angle, value] of Object.entries(rpy)) {
    uiElements.attitudeValues[angle].textContent = `${value.toFixed(1)}°`;
  }
  const navball = uiElements.navballPanel;
  if (navball.open && !navball.classList.contains('screen-info-hidden')) {
    const worldToBody = attitudeOrientation.invert();
    drawNavball(uiElements.navballGrid, worldToBody);
    updateNavballTravel(v, worldToBody);
  }
  
  // Update status info
  if (uiElements.statusInfo) {
    uiElements.statusInfo.textContent = isPaused ? 'PAUSED' : 'RUNNING';
    uiElements.statusInfo.dataset.state = isPaused ? 'paused' : 'running';
  }
  
  // Update camera mode info
  if (uiElements.cameraModeInfo) {
    uiElements.cameraModeInfo.textContent = cameraModeText;
  }
  
  // Update fine control info
  if (uiElements.fineControlInfo) {
    uiElements.fineControlInfo.textContent = fineControlText;
    uiElements.fineControlInfo.style.color = fineControlColor;
  }
}

function updateNavballTravel(velocity, worldToBody) {
  const marker = uiElements.navballMarker;
  const legend = uiElements.navballTravel;
  bodyVelocity.set(velocity.x, velocity.y, velocity.z);
  if (bodyVelocity.lengthSq() < 0.005 ** 2) {
    marker.hidden = true;
    if (legend.textContent !== 'Stationary') legend.textContent = 'Stationary';
    return;
  }

  bodyVelocity.applyQuaternion(worldToBody);
  const { x, y, z } = bodyVelocity;
  const radial = Math.hypot(x, y);
  const offNose = Math.atan2(radial, z);
  const reverse = z < 0;
  // Look down body +Z with +Y up. +X appears on the left of the dial.
  // For the rear hemisphere, project the opposite direction as a dashed marker.
  const angle = reverse ? Math.PI - offNose : offNose;
  const projection = radial > 0 ? (reverse ? -1 : 1) * (43 * angle / (Math.PI / 2)) / radial : 0;
  marker.style.setProperty('--travel-x', `${50 - x * projection}%`);
  marker.style.setProperty('--travel-y', `${50 - y * projection}%`);
  marker.dataset.direction = reverse ? 'reverse' : 'forward';
  marker.hidden = false;
  const label = `${reverse ? 'Opposite travel' : 'Travel'} · ${Math.round(THREE.MathUtils.radToDeg(offNose))}° off nose`;
  if (legend.textContent !== label) legend.textContent = label;
}

/**
 * Updates the fuel gauge display with current fuel information.
 * @param {number} fuelMass - Current fuel mass
 * @param {number} maxFuelMass - Maximum fuel capacity
 * @param {number} dryMass - Dry mass of the spacecraft
 */
function updateFuelGauge(fuelMass, maxFuelMass, dryMass) {
  if (!uiElements.fuelPercent) return;
  
  const fuelPercent = Math.max(0, (fuelMass / maxFuelMass) * 100);
  uiElements.fuelPercent.textContent = fuelPercent.toFixed(1);
  uiElements.fuelBar.style.width = fuelPercent + '%';
  uiElements.dryMass.textContent = dryMass.toFixed(1);
  uiElements.fuelMass.textContent = fuelMass.toFixed(1);
  uiElements.totalMass.textContent = (dryMass + fuelMass).toFixed(1);
  
  // Change fuel bar color based on fuel level
  if (fuelPercent > 50) {
    uiElements.fuelBar.style.backgroundColor = '#68d7bd';
  } else if (fuelPercent > 25) {
    uiElements.fuelBar.style.backgroundColor = '#ffd691';
  } else {
    uiElements.fuelBar.style.backgroundColor = '#ff898a';
  }
}

/**
 * Updates the attitude control status display.
 * @param {object} attitudeControl - The attitude control system object
 */
function updateAttitudeControlStatus(attitudeControl) {
  if (!attitudeControl || !attitudeControl.loaded) return;
  
  const status = attitudeControl.getStatus();
  
  // Update reaction wheel status
  if (status.mode === 'reactionwheels' && status.reactionWheels) {
    uiElements.reactionWheelStatus.style.display = 'block';
    uiElements.cmgStatus.style.display = 'none';
    
    uiElements.rwList.innerHTML = '';
    
    status.reactionWheels.forEach(wheel => {
      const wheelDiv = document.createElement('div');
      wheelDiv.className = 'wheel-momentum';
      
      const color = Math.abs(wheel.percentage) > 80 ? '#f00' : 
                   Math.abs(wheel.percentage) > 50 ? '#ff0' : '#0f0';
      
      wheelDiv.innerHTML = `
        <span></span>
        <div class="momentum-bar-container" aria-hidden="true">
          <div class="momentum-bar" style="width: ${Math.abs(wheel.percentage)}%; background-color: ${color}"></div>
        </div>
        <span class="wheel-momentum-value"></span>
      `;
      wheelDiv.firstElementChild.textContent = wheel.name;
      wheelDiv.lastElementChild.textContent = `${wheel.percentage}%`;
      
      uiElements.rwList.appendChild(wheelDiv);
    });
  }
  
  // Update CMG status
  if (status.mode === 'cmgs' && status.cmgs) {
    uiElements.reactionWheelStatus.style.display = 'none';
    uiElements.cmgStatus.style.display = 'block';
    
    uiElements.cmgList.innerHTML = '';
    
    status.cmgs.forEach(cmg => {
      const cmgDiv = document.createElement('div');
      cmgDiv.style.fontSize = '9px';
      cmgDiv.style.marginTop = '2px';
      
      const color = cmg.percentage > 80 ? '#f00' : 
                   cmg.percentage > 50 ? '#ff0' : '#0f0';
      
      cmgDiv.innerHTML = `
        <div>${cmg.name}: ${cmg.percentage}%</div>
        <div class="momentum-bar-container">
          <div class="momentum-bar" style="width: ${cmg.percentage}%; background-color: ${color}"></div>
        </div>
        <div style="font-size: 8px; margin-top: 1px;">
          H: X:${cmg.momentumX?.toFixed(1) || 0} Y:${cmg.momentumY?.toFixed(1) || 0} Z:${cmg.momentumZ?.toFixed(1) || 0}
        </div>
      `;
      
      uiElements.cmgList.appendChild(cmgDiv);
    });
  }
}

/**
 * Updates the lamp status display.
 * @param {object} lampManager - The lamp manager object
 */
function updateLampStatus(lampManager) {
  if (!uiElements.lampCount) return;
  
  if (lampManager && lampManager.lights.length > 0) {
    uiElements.lampCount.textContent = lampManager.lights.length;
  } else {
    uiElements.lampCount.textContent = '0';
  }
}

/**
 * Updates the docking information display.
 * @param {boolean} isDocked - Whether the spacecraft is docked
 * @param {object} dockingStatus - Object containing docking status information
 */
function updateDockingInfo(isDocked, dockingStatus) {
  if (!dockingStatus) return;
  
  // Update docking status text
  uiElements.dockingStatus.textContent = isDocked ? 'DOCKED' : 'NOT DOCKED';
  uiElements.dockingStatus.dataset.state = isDocked ? 'docked' : 'approach';
  
  // Update docking metrics
  if (uiElements.dockingTargetLabel && dockingStatus.label) {
    uiElements.dockingTargetLabel.textContent = dockingStatus.label;
  }
  uiElements.dockDistance.textContent = dockingStatus.distance.toFixed(3);
  uiElements.angularDiff.textContent = dockingStatus.angleDiff.toFixed(2);
  uiElements.dockingSpeed.textContent = dockingStatus.speed.toFixed(3);
  uiElements.dockingAngularSpeed.textContent = dockingStatus.angularSpeed.toFixed(3);
}

// Station, docking port, and target spacecraft are static once loaded.
let distanceRoots = [];
let distanceTargets = [];
let lastDistanceSample = -Infinity;
const previousDistanceOrigin = new THREE.Vector3();
const previousDistanceRotation = new THREE.Quaternion();

const distanceAxes = [
  ['x-pos', new THREE.Vector3(1, 0, 0)],
  ['x-neg', new THREE.Vector3(-1, 0, 0)],
  ['y-pos', new THREE.Vector3(0, 1, 0)],
  ['y-neg', new THREE.Vector3(0, -1, 0)],
  ['z-pos', new THREE.Vector3(0, 0, 1)],
  ['z-neg', new THREE.Vector3(0, 0, -1)]
];

function nearestSurfaceDistance(origin, targets, maxDistance) {
  let nearestSquared = maxDistance * maxDistance;
  const closestPoint = new THREE.Vector3();
  const triangle = new THREE.Triangle();

  // A mesh's bounds give a lower limit on its distance. Scan the closest
  // candidates first and skip meshes that cannot improve the current result.
  const candidates = targets.map(target => ({
    ...target,
    boundsDistance: target.bounds.clampPoint(origin, closestPoint).distanceToSquared(origin)
  })).sort((a, b) => a.boundsDistance - b.boundsDistance);

  for (const { mesh, boundsDistance } of candidates) {
    if (boundsDistance >= nearestSquared) break;
    const { geometry, matrixWorld } = mesh;
    const positions = geometry.getAttribute('position');
    const indices = geometry.getIndex();
    const count = indices ? indices.count : positions.count;
    for (let i = 0; i + 2 < count; i += 3) {
      triangle.a.fromBufferAttribute(positions, indices ? indices.getX(i) : i).applyMatrix4(matrixWorld);
      triangle.b.fromBufferAttribute(positions, indices ? indices.getX(i + 1) : i + 1).applyMatrix4(matrixWorld);
      triangle.c.fromBufferAttribute(positions, indices ? indices.getX(i + 2) : i + 2).applyMatrix4(matrixWorld);
      triangle.closestPointToPoint(origin, closestPoint);
      const distanceSquared = closestPoint.distanceToSquared(origin);
      if (distanceSquared < nearestSquared) nearestSquared = distanceSquared;
    }
  }
  return Math.sqrt(nearestSquared);
}

function calculateDistancesToWalls(roots, satMesh, raycaster, maxDistance) {
  if (!satMesh || !uiElements.nearestSurface) return;
  const targetsChanged = roots.some((root, index) => root !== distanceRoots[index]);
  const now = performance.now();
  if (!targetsChanged && now - lastDistanceSample < 100) return;

  const origin = satMesh.getWorldPosition(new THREE.Vector3());
  const rotation = satMesh.getWorldQuaternion(new THREE.Quaternion());
  if (!targetsChanged && origin.equals(previousDistanceOrigin) && rotation.equals(previousDistanceRotation)) return;

  if (targetsChanged) {
    distanceRoots = roots;
    distanceTargets = [];
    for (const root of roots) {
      if (!root) continue;
      root.updateWorldMatrix(true, true);
      root.traverse(mesh => {
        if (!mesh.isMesh || !mesh.geometry?.getAttribute('position')) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        distanceTargets.push({
          mesh,
          bounds: mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
        });
      });
    }
  }

  previousDistanceOrigin.copy(origin);
  previousDistanceRotation.copy(rotation);
  lastDistanceSample = now;
  const nearest = nearestSurfaceDistance(origin, distanceTargets, maxDistance);
  uiElements.nearestSurface.textContent = nearest < maxDistance ? nearest.toFixed(2) + ' m' : '--';

  const meshes = distanceTargets.map(target => target.mesh);
  const direction = new THREE.Vector3();
  raycaster.far = maxDistance;
  for (const [name, axis] of distanceAxes) {
    raycaster.set(origin, direction.copy(axis).applyQuaternion(rotation));
    const [hit] = raycaster.intersectObjects(meshes, false);
    uiElements.distElements[name].textContent = hit ? hit.distance.toFixed(2) + ' m' : '--';
  }
}

// Toggle paused overlay visibility
function togglePausedOverlay(isPaused) {
  const overlay = document.getElementById('paused-overlay');
  if (overlay) {
    overlay.style.display = isPaused ? 'flex' : 'none';
  }
}

// Export a single function to toggle UI visibility
export function toggleUIVisibility(elementId, isVisible) {
  const element = document.getElementById(elementId);
  if (element) {
    element.style.display = isVisible ? 'block' : 'none';
  }
}

// Export a function to update UI text
export function updateUIText(elementId, text) {
  const element = document.getElementById(elementId);
  if (element) {
    element.textContent = text;
  }
}
