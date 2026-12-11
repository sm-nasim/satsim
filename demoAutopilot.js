export const DREAM_CHASER_DEMO = `// SatSim demo: Gateway departure, Dream Chaser flyby, and return.
// This route uses the stock Gateway scenario and normal thruster commands.
const route = [
  { name: 'Clearing Gateway', point: [0, -7.6, 5.5], speed: 0.8 },
  { name: 'Clearing the I-Hab radiator', point: [4.0, -7.6, 5.5], speed: 0.8 },
  { name: 'Approaching Dream Chaser', point: [4.0, -7.6, 17.0], speed: 1.1 },
  { name: 'Dream Chaser flyby', point: [4.0, -4.9, 27.0], speed: 0.65 },
  { name: 'Turning back toward Gateway', point: [-5.0, -7.6, 27.0], speed: 0.8 },
  { name: 'Clearing I-Hab', point: [-5.0, -7.6, 5.5], speed: 1.1 },
  { name: 'Returning to Gateway', point: [0, -7.6, 5.5], speed: 1.1 },
  { name: 'Lining up with the dock', point: [0, -4.15, 5.5], speed: 0.55 },
  { name: 'Final docking approach', point: [0, -3.0, 5.5], speed: 0.18 }
];

let leg = 0;
let burnAxis = -1;
let burnSign = 0;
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

function computeControl(state) {
  const { position, velocity, quaternion, gyroBody } = state;
  const current = [position.x, position.y, position.z];
  const rates = [velocity.x, velocity.y, velocity.z];
  let target = route[leg];
  let error = target.point.map((value, i) => value - current[i]);
  let distance = Math.hypot(...error);

  // Finish each maneuver slowly before taking the next leg.
  if (leg < route.length - 1 && distance < 0.14 && Math.hypot(...rates) < 0.09) {
    target = route[++leg];
    burnAxis = -1;
    error = target.point.map((value, i) => value - current[i]);
    distance = Math.hypot(...error);
    log(target.name);
  }

  const speed = Math.min(target.speed, 0.85 * distance, Math.sqrt(0.2 * distance));
  const velocityError = rates.map((rate, i) => (distance > 0 ? speed * error[i] / distance : 0) - rate);
  const steering = toBody(velocityError, quaternion);
  const correction = holdDockingAttitude(quaternion, gyroBody);
  if (correction) burnAxis = -1;
  const command = correction ?? chooseTranslation(steering, leg === route.length - 1 ? 0.016 : 0.035);
  return { keys: command ? [command] : [], phase: target.name };
}
`;
