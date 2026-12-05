export const DREAM_CHASER_DEMO = `// SatSim demo: Gateway departure, one circuit around Dream Chaser, and return.
// This route uses the stock Gateway scenario and normal thruster commands.
const orbitCenter = [-15, -7.6, 7];
const orbitRadius = 6;
const fullCircle = 2 * Math.PI;
const orbitEntry = [orbitCenter[0] + orbitRadius, orbitCenter[1], orbitCenter[2]];
const route = [
  { name: 'Clearing Gateway', point: [0, -7.6, 5.5], speed: 0.8 },
  { name: 'Approaching Dream Chaser', point: orbitEntry, speed: 1.1 },
  { name: 'Circling Dream Chaser', point: orbitEntry, speed: 0.95, orbit: true },
  { name: 'Returning to Gateway', point: [0, -7.6, 5.5], speed: 1.1 },
  { name: 'Lining up with the dock', point: [0, -4.15, 5.5], speed: 0.55 },
  { name: 'Final docking approach', point: [0, -3.0, 5.5], speed: 0.18 }
];

let leg = 0;
let burnAxis = -1;
let burnSign = 0;
let previousOrbitAngle;
let orbitProgress = 0;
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

function completedOrbit(current) {
  const angle = Math.atan2(current[2] - orbitCenter[2], current[0] - orbitCenter[0]);
  if (previousOrbitAngle !== undefined) {
    // Unwrap the crossing at ±180° so the total measures a full circuit.
    orbitProgress += (angle - previousOrbitAngle + 3 * Math.PI) % fullCircle - Math.PI;
  }
  previousOrbitAngle = angle;
  return orbitProgress >= fullCircle;
}

function orbitVelocity(current, speed) {
  const x = current[0] - orbitCenter[0];
  const z = current[2] - orbitCenter[2];
  const radius = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const radialX = Math.cos(angle);
  const radialZ = Math.sin(angle);
  const radialSpeed = Math.max(-0.45, Math.min(0.45, (orbitRadius - radius) * 0.7));
  const tangentSpeed = Math.min(speed, 0.3 + 0.65 * (fullCircle - orbitProgress));
  return [
    radialX * radialSpeed - radialZ * tangentSpeed,
    (orbitCenter[1] - current[1]) * 0.7,
    radialZ * radialSpeed + radialX * tangentSpeed
  ];
}

function computeControl(state) {
  const { position, velocity, quaternion, gyroBody } = state;
  const current = [position.x, position.y, position.z];
  const rates = [velocity.x, velocity.y, velocity.z];
  let target = route[leg];
  let error = target.point.map((value, i) => value - current[i]);
  let distance = Math.hypot(...error);

  // Waypoints are stops. The circuit advances continuously until it covers 360°.
  const legComplete = target.orbit ? completedOrbit(current) : distance < 0.14 && Math.hypot(...rates) < 0.09;
  if (leg < route.length - 1 && legComplete) {
    target = route[++leg];
    burnAxis = -1;
    error = target.point.map((value, i) => value - current[i]);
    distance = Math.hypot(...error);
    log(target.name);
  }

  const speed = Math.min(target.speed, 0.85 * distance, Math.sqrt(0.2 * distance));
  const desiredVelocity = target.orbit ? orbitVelocity(current, target.speed)
    : error.map(component => distance > 0 ? speed * component / distance : 0);
  const velocityError = rates.map((rate, i) => desiredVelocity[i] - rate);
  const steering = toBody(velocityError, quaternion);
  const correction = holdDockingAttitude(quaternion, gyroBody);
  if (correction) burnAxis = -1;
  const command = correction ?? chooseTranslation(steering, leg === route.length - 1 ? 0.016 : 0.035);
  return { keys: command ? [command] : [], phase: target.name };
}
`;
