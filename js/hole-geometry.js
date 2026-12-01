import * as THREE from 'three';
import { CONTOUR_POINTS, PIT_DEPTH } from './physics.js';

const WELL_ROWS = 9;
const WELL_TAPER = 0.92;
const TUBE_SIDES = 8;
const tubeX = new Float32Array(TUBE_SIDES);
const tubeY = new Float32Array(TUBE_SIDES);
for (let i = 0; i < TUBE_SIDES; i++) {
  const angle = i * 2 * Math.PI / TUBE_SIDES;
  tubeX[i] = Math.cos(angle);
  tubeY[i] = Math.sin(angle);
}

function dynamicGeometry(vertices, indices) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(indices);
  return geometry;
}

export function createHoleDisc() {
  const indices = [];
  for (let i = 0; i < CONTOUR_POINTS; i++) indices.push(0, 1 + (i + 1) % CONTOUR_POINTS, i + 1);
  return dynamicGeometry(CONTOUR_POINTS + 1, indices);
}

export function updateHoleDisc(geometry, contour, y, scale = 1) {
  const position = geometry.attributes.position;
  const { pitX, pitZ } = contour;
  position.setXYZ(0, pitX, y, pitZ);
  for (let i = 0; i < CONTOUR_POINTS; i++) {
    position.setXYZ(i + 1, pitX + (contour.x[i] - pitX) * scale, y, pitZ + (contour.z[i] - pitZ) * scale);
  }
  position.needsUpdate = true;
}

export function createWell() {
  const indices = [];
  for (let row = 0; row < WELL_ROWS - 1; row++) {
    for (let i = 0; i < CONTOUR_POINTS; i++) {
      const a = row * CONTOUR_POINTS + i;
      const b = row * CONTOUR_POINTS + (i + 1) % CONTOUR_POINTS;
      indices.push(a, b, a + CONTOUR_POINTS, b, b + CONTOUR_POINTS, a + CONTOUR_POINTS);
    }
  }
  const geometry = dynamicGeometry(WELL_ROWS * CONTOUR_POINTS, indices);
  const colors = new THREE.BufferAttribute(new Float32Array(WELL_ROWS * CONTOUR_POINTS * 3), 3);
  const top = new THREE.Color('#1d2042'), bottom = new THREE.Color('#030308'), color = new THREE.Color();
  for (let row = 0; row < WELL_ROWS; row++) {
    color.copy(top).lerp(bottom, (row / (WELL_ROWS - 1)) ** 0.45);
    for (let i = 0; i < CONTOUR_POINTS; i++) colors.setXYZ(row * CONTOUR_POINTS + i, color.r, color.g, color.b);
  }
  geometry.setAttribute('color', colors);
  return geometry;
}

export function updateWell(geometry, contour) {
  const position = geometry.attributes.position;
  const { pitX, pitZ } = contour;
  for (let row = 0; row < WELL_ROWS; row++) {
    const t = row / (WELL_ROWS - 1);
    const scale = 1 - (1 - WELL_TAPER) * t;
    for (let i = 0; i < CONTOUR_POINTS; i++) {
      position.setXYZ(row * CONTOUR_POINTS + i,
        pitX + (contour.x[i] - pitX) * scale, -PIT_DEPTH * t, pitZ + (contour.z[i] - pitZ) * scale);
    }
  }
  position.needsUpdate = true;
}

export function updateWellBottom(geometry, contour) {
  updateHoleDisc(geometry, contour, -PIT_DEPTH + 0.015, WELL_TAPER + 0.001);
}

export function createRimTube() {
  const indices = [];
  for (let i = 0; i < CONTOUR_POINTS; i++) {
    const a = i * TUBE_SIDES, b = ((i + 1) % CONTOUR_POINTS) * TUBE_SIDES;
    for (let j = 0; j < TUBE_SIDES; j++) {
      const k = (j + 1) % TUBE_SIDES;
      indices.push(a + j, a + k, b + j, a + k, b + k, b + j);
    }
  }
  return dynamicGeometry(CONTOUR_POINTS * TUBE_SIDES, indices);
}

export function updateRimTube(geometry, contour, offset, width, y, height) {
  const position = geometry.attributes.position;
  for (let i = 0; i < CONTOUR_POINTS; i++) {
    const before = (i + CONTOUR_POINTS - 1) % CONTOUR_POINTS, after = (i + 1) % CONTOUR_POINTS;
    const dx = contour.x[after] - contour.x[before], dz = contour.z[after] - contour.z[before];
    const length = Math.hypot(dx, dz);
    for (let j = 0; j < TUBE_SIDES; j++) {
      const distance = offset + width * tubeX[j];
      let x = contour.x[i] + dz * distance / length;
      let z = contour.z[i] - dx * distance / length;
      const radius = Math.hypot(x, z);
      if (radius > contour.wallRadius) {
        const scale = contour.wallRadius / radius;
        x *= scale;
        z *= scale;
      }
      position.setXYZ(i * TUBE_SIDES + j, x, y + height * tubeY[j], z);
    }
  }
  position.needsUpdate = true;
}
