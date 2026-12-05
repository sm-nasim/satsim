export const DREAM_CHASER_DEMO = `// SatSim demo: Fly over Dream Chaser, sweep underneath its nose, and return to Gateway.
// This route uses the stock Gateway scenario and normal thruster commands.
const arcCenter = [-15, -4, 7];
// Keep a low profile above and below the fuselage, with extra room at the nose.
const arcHeight = 2.45;
const noseReach = 5.85;
const halfTurn = Math.PI;
const arcEntry = [arcCenter[0], arcCenter[1] + arcHeight, arcCenter[2]];
const arcExitHeight = arcCenter[1] - arcHeight;
const route = [
  { name: 'Clearing Gateway', point: [0, -7.6, 5.5], speed: 0.8 },
  { name: 'Approaching Dream Chaser', point: [-9, -7.6, arcCenter[2]], speed: 1.1 },
  { name: 'Climbing clear of Dream Chaser', point: [-9, arcEntry[1], arcCenter[2]], speed: 1.1 },
  { name: 'Flying over Dream Chaser', point: arcEntry, speed: 1.0 },
  { name: 'Sweeping down past Dream Chaser', point: arcEntry, speed: 0.75, verticalArc: true },
  { name: 'Returning beneath Dream Chaser', point: [0, arcExitHeight, arcCenter[2]], speed: 1.1 },
  { name: 'Returning to Gateway', point: [0, -7.6, 5.5], speed: 0.8 },
  { name: 'Lining up with the dock', point: [0, -4.15, 5.5], speed: 0.55 },
  { name: 'Final docking approach', point: [0, -3.0, 5.5], speed: 0.18 }
];

let leg = 0;
let burnAxis = -1;
let burnSign = 0;
let previousArcAngle;
let arcProgress = 0;
const home = Math.SQRT1_2;

function cross(a, b) {
  return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
}

// Rotate an inertial steering command into the spacecraft's thruster axes.
function toBody(vector, q) {
  const inverseAxis = [-q.x, -q.y, -q.z];
  const twice = cross(inverseAxis, vector).map(value => 2 * value);
  const correction = cross(inverseAxis, twice);
  return vector.map((value, i) => value + q.w * twice[i] + correction[i]);
}

function holdDockingAttitude(q, gyro) {
  // Body-local quaternion error to the stock docking attitude, a -90° X rotation.
  const error = [home * (q.x + q.w) * -1, home * (q.z - q.y), home * (-q.z - q.y)];
  const sign = q.w - q.x < 0 ? -1 : 1;
  const rates = [gyro.x, gyro.y, gyro.z];
  const positive = ['k', 'j', 'o'];
  const negative = ['i', 'l', 'u'];
  const demand = error.map((angle, axis) => 180 * angle * sign - rates[axis]);
  const axis = strongestAxis(demand);
  if (Math.abs(demand[axis]) > 0.65) return demand[axis] > 0 ? positive[axis] : negative[axis];
  return null;
}

function strongestAxis(command) {
  let strongest = 0;
  for (let axis = 1; axis < command.length; axis++) {
    if (Math.abs(command[axis]) > Math.abs(command[strongest])) strongest = axis;
  }
  return strongest;
}

function chooseTranslation(steering, engage) {
  // Keep a burn on the same bank until it has nearly reached its target
  // velocity. Then allow a different axis or the reverse bank for braking.
  if (burnAxis >= 0 && steering[burnAxis] * burnSign <= engage * 0.4) burnAxis = -1;
  if (burnAxis < 0) {
    const axis = strongestAxis(steering);
    if (Math.abs(steering[axis]) < engage) return null;
    burnAxis = axis;
    burnSign = Math.sign(steering[axis]);
  }
  return (burnSign > 0 ? ['a', 'e', 'w'] : ['d', 'q', 's'])[burnAxis];
}

function completedArc(current) {
  const y = (current[1] - arcCenter[1]) / arcHeight;
  const z = (current[2] - arcCenter[2]) / noseReach;
  const angle = Math.atan2(z, y);
  if (previousArcAngle !== undefined) {
    // Track progress in the vertical YZ plane across the ±180° boundary.
    arcProgress += (angle - previousArcAngle + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  }
  previousArcAngle = angle;
  return arcProgress >= halfTurn;
}

function arcVelocity(current, speed) {
  const y = (current[1] - arcCenter[1]) / arcHeight;
  const z = (current[2] - arcCenter[2]) / noseReach;
  const radius = Math.hypot(y, z);
  const angle = Math.atan2(z, y);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const radialCorrection = Math.max(-0.16, Math.min(0.16, (1 - radius) * 0.8));
  const tangentY = -arcHeight * sin;
  const tangentZ = noseReach * cos;
  const tangentSpeed = Math.min(speed - 0.19 * Math.abs(sin), 0.3 + 0.65 * (halfTurn - arcProgress));
  const tangentScale = tangentSpeed / Math.hypot(tangentY, tangentZ);
  return [
    (arcCenter[0] - current[0]) * 0.7,
    arcHeight * cos * radialCorrection + tangentY * tangentScale,
    noseReach * sin * radialCorrection + tangentZ * tangentScale
  ];
}

function computeControl(state) {
  const { position, velocity, quaternion, gyroBody } = state;
  const current = [position.x, position.y, position.z];
  const rates = [velocity.x, velocity.y, velocity.z];
  let target = route[leg];
  let error = target.point.map((value, i) => value - current[i]);
  let distance = Math.hypot(...error);

  // The inspection arc stays continuous from above the vehicle to below it.
  const legComplete = target.verticalArc ? completedArc(current) : distance < 0.14 && Math.hypot(...rates) < 0.09;
  if (leg < route.length - 1 && legComplete) {
    target = route[++leg];
    burnAxis = -1;
    error = target.point.map((value, i) => value - current[i]);
    distance = Math.hypot(...error);
    log(target.name);
  }

  const speed = Math.min(target.speed, 0.85 * distance, Math.sqrt(0.2 * distance));
  const desiredVelocity = target.verticalArc ? arcVelocity(current, target.speed)
    : error.map(component => distance > 0 ? speed * component / distance : 0);
  const velocityError = rates.map((rate, i) => desiredVelocity[i] - rate);
  const steering = toBody(velocityError, quaternion);
  const correction = holdDockingAttitude(quaternion, gyroBody);
  if (correction) burnAxis = -1;
  const command = correction ?? chooseTranslation(steering, leg === route.length - 1 ? 0.016 : 0.035);
  return { keys: command ? [command] : [], phase: target.name };
}
`;
