import * as THREE from 'three';

const degrees = Math.PI / 180;
const viewDirection = new THREE.Vector3();
const lastOrientation = new THREE.Quaternion(0, 0, 0, 0);
const latitudes = [-60, -30, 0, 30, 60];
const longitudes = Array.from({ length: 12 }, (_, i) => i * 30);

function direction(latitude, longitude) {
  const vertical = latitude * degrees;
  const azimuth = longitude * degrees;
  return new THREE.Vector3(
    Math.cos(vertical) * Math.sin(azimuth),
    Math.sin(vertical),
    Math.cos(vertical) * Math.cos(azimuth)
  );
}

const parallels = latitudes.map(latitude => ({
  points: Array.from({ length: 121 }, (_, i) => direction(latitude, i * 3)),
  equator: latitude === 0
}));
const meridians = longitudes.map(longitude => ({
  points: Array.from({ length: 61 }, (_, i) => direction(-90 + i * 3, longitude))
}));
const grid = [...meridians, ...parallels];

function project(vector, inverseOrientation, center, radius) {
  viewDirection.copy(vector).applyQuaternion(inverseOrientation);
  if (viewDirection.z < -1e-9) return null;
  const lateral = Math.hypot(viewDirection.x, viewDirection.y);
  const angle = Math.atan2(lateral, Math.max(0, viewDirection.z));
  const scale = lateral > 0 ? (angle / (Math.PI / 2)) * radius / lateral : 0;
  return [center - viewDirection.x * scale, center - viewDirection.y * scale];
}

export function drawNavball(canvas, inverseOrientation) {
  if (!canvas || lastOrientation.equals(inverseOrientation)) return;
  lastOrientation.copy(inverseOrientation);
  const context = canvas.getContext('2d');
  const center = canvas.width / 2;
  const radius = canvas.width * 0.43;
  context.clearRect(0, 0, canvas.width, canvas.height);

  for (const { points, equator } of grid) {
    context.strokeStyle = equator ? '#89ece3' : '#a0c2d48c';
    context.lineWidth = equator ? 2.5 : 1.25;
    context.beginPath();
    let drawing = false;
    for (const point of points) {
      const pixel = project(point, inverseOrientation, center, radius);
      if (!pixel) {
        drawing = false;
      } else if (drawing) {
        context.lineTo(...pixel);
      } else {
        context.moveTo(...pixel);
        drawing = true;
      }
    }
    context.stroke();
  }

  context.fillStyle = '#f2fbff';
  context.strokeStyle = '#092430';
  context.lineWidth = 4;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '600 17px system-ui, sans-serif';
  for (const latitude of [-90, -60, -30, 0, 30, 60, 90]) {
    const label = (latitude < 0 ? '−' : latitude > 0 ? '+' : '') + Math.abs(latitude) + '°';
    const longitudes = Math.abs(latitude) === 90 ? [0] : [30, 120, 210, 300];
    for (const longitude of longitudes) {
      const pixel = project(direction(latitude, longitude), inverseOrientation, center, radius);
      if (!pixel) continue;
      const x = Math.min(canvas.width - 27, Math.max(27, pixel[0]));
      const y = Math.min(canvas.height - 14, Math.max(14, pixel[1]));
      context.strokeText(label, x, y);
      context.fillText(label, x, y);
    }
  }
}
