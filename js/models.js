import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';

const P = Math.PI;

/* ---------- material / geometry helpers ---------- */
const std = (color, rough = 0.5, metal = 0.0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const dbl = (color, rough = 0.5, metal = 0.0, extra = {}) => std(color, rough, metal, { side: THREE.DoubleSide, ...extra });
const glow = (color, emissive, k = 1.0) => std(color, 0.3, 0, { emissive, emissiveIntensity: k });

function mk(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const cyl = (rt, rb, h, seg = 24) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r, ws = 24, hs = 16) => new THREE.SphereGeometry(r, ws, hs);
const tor = (R, t, rs = 14, ts = 36) => new THREE.TorusGeometry(R, t, rs, ts);
const cone = (r, h, seg = 24) => new THREE.ConeGeometry(r, h, seg);
const rbox = (w, h, d, r = 0.04, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const lathe = (pts, seg = 36) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const tube = (pts, r, seg = 28, rs = 10) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rs, false);

function extrude(shape, depth, bevel = 0.04, curveSeg = 10) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: curveSeg,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/* ---------- soft contact shadow ---------- */
let _shadowTex = null;
function shadowTexture() {
  if (_shadowTex) return _shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(20,24,50,0.55)');
  g.addColorStop(0.55, 'rgba(20,24,50,0.28)');
  g.addColorStop(1, 'rgba(20,24,50,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  _shadowTex = new THREE.CanvasTexture(c);
  _shadowTex.colorSpace = THREE.SRGBColorSpace;
  return _shadowTex;
}
let _shadowMat = null;
export function createContactShadow(radius) {
  if (!_shadowMat) {
    _shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.45,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 1.9, radius * 1.9), _shadowMat);
  m.rotation.x = -P / 2;
  m.position.y = 0.01;
  m.renderOrder = 4;
  m.userData.isContactShadow = true;
  return m;
}

/* ---------- procedural textures ---------- */
let _waffle = null;
function waffleTexture() {
  if (_waffle) return _waffle;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#e8b673';
  x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#b9823f';
  x.lineWidth = 6;
  for (let i = -128; i < 256; i += 32) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 128, 128); x.stroke();
    x.beginPath(); x.moveTo(i + 128, 0); x.lineTo(i, 128); x.stroke();
  }
  _waffle = new THREE.CanvasTexture(c);
  _waffle.wrapS = _waffle.wrapT = THREE.RepeatWrapping;
  _waffle.repeat.set(3, 2);
  _waffle.colorSpace = THREE.SRGBColorSpace;
  return _waffle;
}

export function setPropRenderOrder(group, order = 5) {
  group.traverse((o) => {
    if (o.isMesh && !o.userData.isContactShadow) {
      o.renderOrder = order;
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return group;
}

/* ================= FOOD ================= */

function buildDonut(v) {
  const g = new THREE.Group();
  const iceCol = [0xff7fb0, 0x6b3a22, 0x8fe3c0, 0xb99cff][v % 4];
  g.add(mk(tor(0.33, 0.18, 20, 44), std(0xe8a95c, 0.65), 0, 0.18, 0, P / 2));
  const ice = std(iceCol, 0.18, 0.05);
  const icing = mk(tor(0.33, 0.19, 20, 44), ice, 0, 0.26, 0, P / 2);
  icing.scale.set(1, 1, 0.55);
  g.add(icing);
  // wavy drip bulges around the outer edge
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * P * 2;
    const b = mk(sph(0.065 + (i % 3) * 0.012, 12, 8), ice, Math.cos(a) * 0.5, 0.24 - (i % 2) * 0.02, Math.sin(a) * 0.5);
    b.scale.y = 1.25;
    g.add(b);
  }
  const cols = [0xffffff, 0x7ee0ff, 0xffe066, 0x9bf29b, 0xff8a8a, 0xc79bff];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * P * 2 + Math.sin(i) * 0.1;
    const off = Math.sin(i * 2.7) * 0.085;
    const r = 0.33 + off;
    const y = 0.26 + 0.105 * Math.sqrt(1 - Math.min(1, (off / 0.19) ** 2)) + 0.012;
    g.add(mk(new THREE.CapsuleGeometry(0.014, 0.06, 2, 6), std(cols[i % cols.length], 0.4), Math.cos(a) * r, y, Math.sin(a) * r, P / 2, 0, i * 1.9));
  }
  return g;
}

function buildApple(v) {
  const g = new THREE.Group();
  const col = [0xe5322d, 0x7ed13b, 0xff6a3d, 0xd7263d][v % 4];
  g.add(mk(lathe([[0, 0.01], [0.17, 0.02], [0.31, 0.1], [0.39, 0.24], [0.4, 0.4], [0.34, 0.55], [0.2, 0.62], [0.09, 0.58], [0, 0.53]]), dbl(col, 0.16, 0.05)));
  g.add(mk(tube([[0, 0.56, 0], [0.01, 0.68, 0], [0.05, 0.78, 0]], 0.02, 10, 6), std(0x6b4423, 0.8)));
  const leaf = mk(sph(0.1, 14, 8), std(0x4cc04c, 0.45), 0.14, 0.72, 0.02, 0, 0.3, 0.45);
  leaf.scale.set(1.7, 0.22, 0.85);
  g.add(leaf);
  g.add(mk(sph(0.05, 8, 6), std(0xffffff, 0.2, 0, { transparent: true, opacity: 0.35 }), -0.16, 0.42, 0.28));
  return g;
}

function buildCheese() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0.55, 0);
  shape.lineTo(-0.4, 0.46);
  shape.lineTo(-0.4, -0.46);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.05, bevelSegments: 4 });
  g.add(mk(geo, std(0xffd23f, 0.35), 0, 0.045, 0, -P / 2));
  const dark = std(0xe3a800, 0.5);
  [[0.1, 0.0, 0.07], [-0.18, 0.2, 0.06], [-0.2, -0.18, 0.08], [0.25, 0.02, 0.045]].forEach(([x, z, r]) => {
    const h = mk(sph(r, 12, 8), dark, x, 0.43, z);
    h.scale.y = 0.35;
    g.add(h);
  });
  [[0.1, 0.18], [-0.2, 0.06]].forEach(([x, y]) => {
    const h = mk(sph(0.06, 12, 8), dark, 0.18 - x * 0.2, y + 0.1, 0.3);
    h.scale.z = 0.3;
    g.add(h);
  });
  return g;
}

function buildCupcake(v) {
  const g = new THREE.Group();
  const wrap = [0xff7eb3, 0x6ec6ff, 0xffd23f, 0xb99cff][v % 4];
  const fr = [0xfff4f8, 0xffd1e3, 0x9be8d0, 0xd9c2ff][v % 4];
  g.add(mk(cyl(0.38, 0.26, 0.32, 16), std(wrap, 0.55, 0, { flatShading: true }), 0, 0.16, 0));
  g.add(mk(cyl(0.4, 0.4, 0.04, 16), std(wrap, 0.5), 0, 0.33, 0));
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const a = t * P * 5.5;
    const r = 0.27 * Math.pow(1 - t, 0.85) + 0.02;
    pts.push([Math.cos(a) * r, 0.37 + t * 0.36, Math.sin(a) * r]);
  }
  g.add(mk(tube(pts, 0.1, 140, 12), std(fr, 0.3)));
  g.add(mk(sph(0.075, 16, 12), std(0xd91e36, 0.18, 0.1), 0, 0.79, 0));
  g.add(mk(tube([[0, 0.85, 0], [0.02, 0.92, 0], [0.07, 0.95, 0]], 0.012, 8, 5), std(0x5a3a1e, 0.7)));
  return g;
}

function buildCoffee() {
  const g = new THREE.Group();
  g.add(mk(lathe([[0, 0], [0.24, 0], [0.25, 0.02], [0.33, 0.6], [0.345, 0.62], [0, 0.62]]), dbl(0xf6f6f6, 0.45)));
  g.add(mk(new THREE.CylinderGeometry(0.319, 0.2805, 0.26, 32, 1, true), dbl(0xb7773f, 0.85), 0, 0.31, 0));
  g.add(mk(cyl(0.065, 0.065, 0.012, 20), std(0x1f9d6a, 0.5), 0, 0.31, 0.305, P / 2));
  g.add(mk(lathe([[0, 0.62], [0.31, 0.62], [0.365, 0.635], [0.365, 0.675], [0.335, 0.695], [0.25, 0.705], [0.2, 0.745], [0, 0.745]]), dbl(0xffffff, 0.35)));
  const hole = mk(sph(0.07, 12, 8), std(0x3a2a20, 0.6), 0.16, 0.742, 0);
  hole.scale.y = 0.25;
  g.add(hole);
  return g;
}

function buildIcecream(v) {
  const g = new THREE.Group();
  const s1 = [0xff9ec4, 0xfff0a8, 0xc9a7ff, 0xa5ecd9][v % 4];
  const s2 = [0xa5ecd9, 0xff9ec4, 0xfff0a8, 0xffc2a0][v % 4];
  g.add(mk(cone(0.3, 0.8, 28), std(0xffffff, 0.8, 0, { map: waffleTexture() }), 0, 0.4, 0, P));
  g.add(mk(tor(0.3, 0.05, 10, 28), std(0xd9a15a, 0.8), 0, 0.8, 0, P / 2));
  g.add(mk(sph(0.34, 28, 20), std(s1, 0.35), 0, 0.97, 0));
  const ruffle = std(s1, 0.35);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * P * 2;
    g.add(mk(sph(0.1, 10, 8), ruffle, Math.cos(a) * 0.3, 0.84, Math.sin(a) * 0.3));
  }
  g.add(mk(sph(0.28, 28, 20), std(s2, 0.35), 0, 1.3, 0));
  g.add(mk(sph(0.065, 14, 10), std(0xd91e36, 0.18), 0, 1.6, 0));
  g.add(mk(cyl(0.035, 0.035, 0.38, 10), std(0x7a4a28, 0.6), 0.16, 1.55, 0.05, 0.2, 0, -0.35));
  return g;
}

function buildPizza() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.7);
  shape.lineTo(-0.34, -0.5);
  shape.lineTo(0.34, -0.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3 });
  g.add(mk(geo, std(0xffc94d, 0.45), 0, 0.03, 0, -P / 2));
  g.add(mk(new THREE.CapsuleGeometry(0.095, 0.62, 6, 14), std(0xdb9440, 0.65), 0, 0.085, 0.52, 0, 0, P / 2));
  const pep = std(0xc0392b, 0.4);
  [[0, -0.3], [-0.14, 0.12], [0.15, 0.1], [0, 0.4], [0.02, 0.0]].forEach(([x, z]) => {
    const p = mk(sph(0.09, 14, 8), pep, x, 0.135, z);
    p.scale.y = 0.28;
    g.add(p);
  });
  const basil = std(0x3aa84a, 0.5);
  [[-0.1, -0.12], [0.1, 0.28], [0.12, -0.05]].forEach(([x, z], i) => {
    const b = mk(sph(0.06, 10, 6), basil, x, 0.145, z, 0, i, 0);
    b.scale.set(1.3, 0.2, 0.8);
    g.add(b);
  });
  return g;
}

function buildBurger() {
  const g = new THREE.Group();
  const bun = std(0xe0a24e, 0.5);
  g.add(mk(lathe([[0, 0], [0.48, 0], [0.54, 0.04], [0.53, 0.13], [0, 0.15]]), dbl(0xd69a42, 0.55)));
  g.add(mk(cyl(0.55, 0.55, 0.13, 32), std(0x6b3b21, 0.75), 0, 0.215, 0));
  g.add(mk(tor(0.55, 0.065, 10, 32), std(0x5a3019, 0.8), 0, 0.215, 0, P / 2));
  const cheese = std(0xffc72c, 0.3);
  g.add(mk(rbox(0.98, 0.03, 0.98, 0.012, 2), cheese, 0, 0.3, 0, 0, P / 4, 0));
  [0, 1, 2, 3].forEach((i) => {
    const a = (i / 4) * P * 2 + P / 4 + P / 4;
    g.add(mk(rbox(0.26, 0.03, 0.2, 0.01, 2), cheese, Math.cos(a) * 0.5, 0.25, Math.sin(a) * 0.5, 0.0, -a, 0.9));
  });
  g.add(mk(cyl(0.46, 0.46, 0.04, 28), std(0xe5322d, 0.35), 0, 0.335, 0));
  const lettuce = std(0x55c24a, 0.55);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * P * 2;
    const b = mk(sph(0.1, 10, 8), lettuce, Math.cos(a) * 0.52, 0.375, Math.sin(a) * 0.52);
    b.scale.set(1.2, 0.5, 1.2);
    g.add(b);
  }
  g.add(mk(cyl(0.48, 0.48, 0.03, 28), lettuce, 0, 0.365, 0));
  g.add(mk(lathe([[0, 0.38], [0.55, 0.38], [0.58, 0.45], [0.55, 0.57], [0.42, 0.69], [0.2, 0.76], [0, 0.78]]), dbl(0xe0a24e, 0.4)));
  const seed = std(0xfff3d0, 0.5);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const r = 0.1 + (i % 4) * 0.1;
    const y = 0.38 + 0.4 * Math.sqrt(Math.max(0, 1 - (r / 0.58) ** 2)) + 0.01;
    const s = mk(sph(0.035, 8, 6), seed, Math.cos(a) * r, y, Math.sin(a) * r);
    s.scale.set(1.5, 0.6, 1);
    g.add(s);
  }
  return g;
}

function buildCake() {
  const g = new THREE.Group();
  g.add(mk(cyl(0.95, 0.95, 0.55, 48), std(0xffa6c9, 0.4), 0, 0.275, 0));
  g.add(mk(tor(0.95, 0.055, 10, 56), std(0xffffff, 0.35), 0, 0.55, 0, P / 2));
  const pearl = std(0xffffff, 0.2, 0.1);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * P * 2;
    g.add(mk(sph(0.055, 10, 8), pearl, Math.cos(a) * 0.95, 0.05, Math.sin(a) * 0.95));
  }
  g.add(mk(cyl(0.6, 0.6, 0.45, 40), std(0xfff1d6, 0.4), 0, 0.775, 0));
  g.add(mk(tor(0.6, 0.05, 10, 44), std(0xff6fa5, 0.3), 0, 1.0, 0, P / 2));
  const berry = std(0xd91e5a, 0.2, 0.05);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * P * 2;
    const b = mk(sph(0.07, 10, 8), berry, Math.cos(a) * 0.6, 0.97, Math.sin(a) * 0.6);
    b.scale.y = 1.3;
    g.add(b);
  }
  [0, 1, 2, 3, 4].forEach((i) => {
    const a = (i / 5) * P * 2 + 0.3;
    const s = mk(sph(0.1, 14, 10), std(0xe0245e, 0.25), Math.cos(a) * 0.82, 0.62, Math.sin(a) * 0.82);
    s.scale.y = 1.2;
    g.add(s);
    g.add(mk(sph(0.05, 8, 6), std(0x3aa84a, 0.5), Math.cos(a) * 0.82, 0.74, Math.sin(a) * 0.82));
  });
  [0xff5d5d, 0x5da9ff, 0xffd23f].forEach((c, i) => {
    const a = (i / 3) * P * 2;
    const x = Math.cos(a) * 0.28, z = Math.sin(a) * 0.28;
    g.add(mk(cyl(0.035, 0.035, 0.3, 10), std(c, 0.4), x, 1.17, z));
    g.add(mk(sph(0.05, 10, 8), glow(0xffe27a, 0xffb300, 1.2), x, 1.36, z));
  });
  return g;
}

/* ================= CITY ================= */

function buildCone() {
  const g = new THREE.Group();
  g.add(mk(rbox(0.82, 0.08, 0.82, 0.035, 3), std(0x2f3442, 0.7), 0, 0.04, 0));
  g.add(mk(cyl(0.065, 0.3, 0.82, 32), std(0xff7a1a, 0.35), 0, 0.49, 0));
  g.add(mk(cyl(0.214, 0.249, 0.12, 32), std(0xffffff, 0.3), 0, 0.34, 0));
  g.add(mk(cyl(0.151, 0.18, 0.1, 32), std(0xffffff, 0.3), 0, 0.57, 0));
  g.add(mk(sph(0.07, 14, 10), std(0xff7a1a, 0.35), 0, 0.9, 0));
  return g;
}

function buildHydrant() {
  const g = new THREE.Group();
  const red = dbl(0xe03a2f, 0.3, 0.15);
  const gold = std(0xf2c230, 0.3, 0.6);
  g.add(mk(lathe([[0, 0], [0.31, 0], [0.31, 0.07], [0.25, 0.12], [0.22, 0.22], [0.22, 0.5], [0.27, 0.54], [0.27, 0.6], [0.22, 0.64], [0.2, 0.7], [0.12, 0.84], [0, 0.88]]), red));
  g.add(mk(cyl(0.075, 0.075, 0.1, 6), gold, 0, 0.93, 0));
  [-1, 1].forEach((s) => {
    g.add(mk(cyl(0.1, 0.1, 0.26, 18), red, s * 0.3, 0.46, 0, 0, 0, P / 2));
    g.add(mk(cyl(0.12, 0.12, 0.05, 18), gold, s * 0.44, 0.46, 0, 0, 0, P / 2));
  });
  g.add(mk(cyl(0.11, 0.11, 0.14, 18), red, 0, 0.46, 0.27, P / 2));
  g.add(mk(cyl(0.13, 0.13, 0.04, 18), gold, 0, 0.46, 0.35, P / 2));
  [0.26, 0.3].forEach((y, i) => g.add(mk(sph(0.03, 8, 6), gold, 0.0 + i * 0.1 - 0.05, y + 0.2, 0.2)));
  return g;
}

function buildLamp() {
  const g = new THREE.Group();
  const iron = dbl(0x2f3440, 0.4, 0.5);
  g.add(mk(lathe([[0, 0], [0.26, 0], [0.26, 0.08], [0.14, 0.18], [0.08, 0.32], [0.055, 0.55], [0.05, 1.75]]), iron));
  g.add(mk(tube([[0, 1.7, 0], [0, 1.95, 0], [0.1, 2.1, 0], [0.32, 2.12, 0]], 0.04, 24, 8), iron));
  g.add(mk(sph(0.2, 24, 16), glow(0xfff1b0, 0xffd35c, 1.1), 0.32, 1.95, 0));
  g.add(mk(cone(0.26, 0.18, 24), iron, 0.32, 2.2, 0));
  g.add(mk(cyl(0.12, 0.12, 0.05, 20), iron, 0.32, 1.79, 0));
  return g;
}

function buildTree(v) {
  const g = new THREE.Group();
  g.add(mk(lathe([[0, 0], [0.16, 0], [0.12, 0.2], [0.09, 0.5]]), dbl(0x7a4a28, 0.9)));
  if (v % 2 === 0) {
    const gs = [0x2f9e5b, 0x3bb36b, 0x4cc77c, 0x5fd68c];
    [[0.72, 0.8, 0.7], [0.58, 0.72, 1.08], [0.44, 0.64, 1.42], [0.3, 0.5, 1.72]].forEach(([r, h, y], i) => {
      g.add(mk(cone(r, h, 28), std(gs[i], 0.6), 0, y, 0));
    });
  } else {
    [[0, 1.0, 0, 0.55, 0x38b26a], [0.3, 0.8, 0.1, 0.4, 0x45c277], [-0.28, 0.85, -0.1, 0.42, 0x2f9e5b], [0.05, 1.45, 0.05, 0.42, 0x52cf84], [-0.1, 0.78, 0.3, 0.34, 0x4cc77c]].forEach(([x, y, z, r, c]) => {
      g.add(mk(new THREE.IcosahedronGeometry(r, 2), std(c, 0.55), x, y, z));
    });
  }
  return g;
}

function buildCar(v) {
  const g = new THREE.Group();
  const col = [0xff4d5e, 0x4da6ff, 0x45d6a4, 0xff9a3c][v % 4];
  const body = std(col, 0.2, 0.25);
  const bs = new THREE.Shape();
  bs.moveTo(-0.68, 0.14);
  bs.lineTo(0.7, 0.14);
  bs.quadraticCurveTo(0.8, 0.14, 0.8, 0.25);
  bs.lineTo(0.8, 0.36);
  bs.quadraticCurveTo(0.8, 0.46, 0.68, 0.48);
  bs.lineTo(0.3, 0.5);
  bs.lineTo(-0.6, 0.5);
  bs.quadraticCurveTo(-0.78, 0.5, -0.78, 0.38);
  bs.lineTo(-0.78, 0.25);
  bs.quadraticCurveTo(-0.78, 0.14, -0.68, 0.14);
  g.add(mk(extrude(bs, 0.58, 0.06), body));
  const cs = new THREE.Shape();
  cs.moveTo(-0.52, 0.49);
  cs.quadraticCurveTo(-0.48, 0.8, -0.26, 0.82);
  cs.lineTo(0.1, 0.82);
  cs.quadraticCurveTo(0.28, 0.78, 0.42, 0.49);
  cs.closePath();
  g.add(mk(extrude(cs, 0.5, 0.04), std(0x9bd7ff, 0.08, 0.5, { transparent: false })));
  g.add(mk(rbox(0.5, 0.05, 0.5, 0.02, 2), body, -0.14, 0.86, 0));
  const tire = std(0x20232a, 0.8);
  const hub = std(0xdfe6ee, 0.25, 0.8);
  [[0.5, 0.33], [0.5, -0.33], [-0.5, 0.33], [-0.5, -0.33]].forEach(([x, z]) => {
    g.add(mk(cyl(0.17, 0.17, 0.14, 24), tire, x, 0.17, z, P / 2));
    g.add(mk(cyl(0.09, 0.09, 0.145, 20), hub, x, 0.17, z, P / 2));
  });
  const chrome = std(0xe8eef5, 0.15, 0.9);
  g.add(mk(rbox(0.07, 0.08, 0.64, 0.03, 2), chrome, 0.86, 0.2, 0));
  g.add(mk(rbox(0.07, 0.08, 0.64, 0.03, 2), chrome, -0.84, 0.2, 0));
  const head = glow(0xfff3a0, 0xffe066, 1.0);
  [-0.2, 0.2].forEach((z) => {
    const h = mk(sph(0.065, 12, 8), head, 0.81, 0.36, z);
    h.scale.x = 0.5;
    g.add(h);
    const t = mk(sph(0.055, 12, 8), glow(0xff3b3b, 0xff2020, 0.8), -0.79, 0.36, z);
    t.scale.x = 0.5;
    g.add(t);
  });
  [-0.36, 0.36].forEach((z) => g.add(mk(sph(0.045, 10, 8), body, 0.2, 0.55, z)));
  return g;
}

function buildBus(v) {
  const g = new THREE.Group();
  const col = [0xffc61a, 0x4da6ff, 0xff6b81, 0x6ee7b7][v % 4];
  g.add(mk(rbox(2.3, 0.85, 0.96, 0.16, 5), std(col, 0.3, 0.15), 0, 0.62, 0));
  g.add(mk(rbox(2.32, 0.1, 0.98, 0.03, 3), std(0xffffff, 0.35), 0, 0.5, 0));
  const glass = std(0x7fc4ff, 0.08, 0.5);
  for (let i = 0; i < 5; i++) {
    [-1, 1].forEach((s) => g.add(mk(rbox(0.3, 0.27, 0.04, 0.02, 2), glass, -0.8 + i * 0.4, 0.82, s * 0.485)));
  }
  g.add(mk(rbox(0.04, 0.36, 0.84, 0.02, 2), glass, 1.16, 0.8, 0));
  g.add(mk(rbox(0.04, 0.2, 0.52, 0.02, 2), std(0x2a2f3a, 0.5, 0.3), 1.16, 0.4, 0));
  [-0.32, 0.32].forEach((z) => {
    const h = mk(sph(0.07, 12, 8), glow(0xfff3a0, 0xffe066, 1), 1.16, 0.4, z);
    h.scale.x = 0.4;
    g.add(h);
  });
  g.add(mk(rbox(0.5, 0.09, 0.34, 0.04, 2), std(0xe8eef5, 0.4, 0.3), -0.3, 1.11, 0));
  g.add(mk(rbox(0.4, 0.09, 0.3, 0.04, 2), std(0xe8eef5, 0.4, 0.3), 0.5, 1.11, 0));
  const tire = std(0x20232a, 0.8);
  const hub = std(0xdfe6ee, 0.25, 0.8);
  [[0.7, 0.49], [0.7, -0.49], [-0.7, 0.49], [-0.7, -0.49]].forEach(([x, z]) => {
    g.add(mk(cyl(0.22, 0.22, 0.14, 24), tire, x, 0.22, z, P / 2));
    g.add(mk(cyl(0.11, 0.11, 0.145, 20), hub, x, 0.22, z, P / 2));
  });
  return g;
}

function buildHouse(v) {
  const g = new THREE.Group();
  const wall = std([0xfff0d0, 0xffe28a, 0xbfe3ff, 0xffc9d6][v % 4], 0.8);
  const roofC = std([0xe0523f, 0x4d7fe0, 0x7a5cc9, 0xd98a3d][v % 4], 0.55);
  g.add(mk(rbox(1.9, 0.18, 1.6, 0.04, 2), std(0x9aa3ad, 0.9), 0, 0.09, 0));
  g.add(mk(rbox(1.8, 1.0, 1.5, 0.07, 3), wall, 0, 0.68, 0));
  // gables
  const tri = new THREE.Shape();
  tri.moveTo(-0.75, 0);
  tri.lineTo(0.75, 0);
  tri.lineTo(0, 0.6);
  tri.closePath();
  const gab = mk(new THREE.ExtrudeGeometry(tri, { depth: 1.7, bevelEnabled: false }), wall, -0.85, 1.18, 0, 0, P / 2, 0);
  g.add(gab);
  // roof panels
  const a = Math.atan2(0.6, 0.85);
  g.add(mk(rbox(2.1, 0.08, 1.06, 0.025, 2), roofC, 0, 1.49, 0.425, a, 0, 0));
  g.add(mk(rbox(2.1, 0.08, 1.06, 0.025, 2), roofC, 0, 1.49, -0.425, -a, 0, 0));
  g.add(mk(cyl(0.06, 0.06, 2.12, 14), roofC, 0, 1.79, 0, 0, 0, P / 2));
  // chimney
  g.add(mk(rbox(0.26, 0.6, 0.26, 0.02, 2), std(0xa8523a, 0.85), 0.55, 1.62, -0.35));
  g.add(mk(rbox(0.34, 0.06, 0.34, 0.02, 2), std(0x8a3f2c, 0.85), 0.55, 1.94, -0.35));
  // door
  g.add(mk(rbox(0.36, 0.62, 0.06, 0.03, 2), std(0x7a4a28, 0.6), 0, 0.49, 0.76));
  g.add(mk(sph(0.025, 8, 6), std(0xf2c230, 0.3, 0.7), 0.11, 0.5, 0.8));
  g.add(mk(rbox(0.55, 0.06, 0.24, 0.02, 2), std(0xb9bec6, 0.9), 0, 0.21, 0.88));
  // windows with frames, sills & flower boxes
  [-0.6, 0.6].forEach((x) => {
    g.add(mk(rbox(0.42, 0.42, 0.06, 0.03, 2), std(0xffffff, 0.5), x, 0.85, 0.76));
    g.add(mk(rbox(0.32, 0.32, 0.07, 0.02, 2), glow(0xa8dcff, 0xfff2b0, 0.55), x, 0.85, 0.765));
    g.add(mk(rbox(0.48, 0.045, 0.12, 0.02, 2), std(0xffffff, 0.5), x, 0.62, 0.8));
    g.add(mk(rbox(0.4, 0.08, 0.1, 0.02, 2), std(0x7a4a28, 0.7), x, 0.57, 0.84));
    [-0.12, 0, 0.12].forEach((dx, i) => g.add(mk(sph(0.06, 8, 6), std([0xff7eb3, 0xffd23f, 0xff7eb3][i], 0.5), x + dx, 0.65, 0.86)));
  });
  return g;
}

/* ================= BEACH / PARK ================= */

function buildBall() {
  const g = new THREE.Group();
  const cols = [0xff4d6d, 0xffffff, 0xffd23f, 0xffffff, 0x4da8ff, 0xffffff];
  cols.forEach((c, i) => {
    g.add(mk(new THREE.SphereGeometry(0.42, 18, 14, (i / 6) * P * 2, P / 3), std(c, 0.25), 0, 0.42, 0));
  });
  g.add(mk(new THREE.SphereGeometry(0.425, 18, 6, 0, P * 2, 0, 0.3), std(0xffffff, 0.25), 0, 0.42, 0));
  g.add(mk(new THREE.SphereGeometry(0.425, 18, 6, 0, P * 2, P - 0.3, 0.3), std(0xffffff, 0.25), 0, 0.42, 0));
  g.add(mk(sph(0.04, 8, 6), std(0xff4d6d, 0.4), 0, 0.845, 0));
  return g;
}

function buildDuck() {
  const g = new THREE.Group();
  const yel = std(0xffd93d, 0.25);
  const body = mk(sph(0.36, 28, 20), yel, 0, 0.33, 0);
  body.scale.set(1, 0.82, 1.2);
  g.add(body);
  g.add(mk(sph(0.2, 20, 14), yel, 0, 0.58, 0.26));
  g.add(mk(sph(0.26, 28, 20), yel, 0, 0.78, 0.28));
  g.add(mk(cone(0.14, 0.34, 20), yel, 0, 0.5, -0.46, -1.0, 0, 0));
  const bill = mk(sph(0.13, 14, 10), std(0xff8a1f, 0.35), 0, 0.72, 0.52);
  bill.scale.set(1.25, 0.55, 1.1);
  g.add(bill);
  const wing = std(0xffc61a, 0.3);
  [-1, 1].forEach((s) => {
    const w = mk(sph(0.2, 16, 12), wing, s * 0.34, 0.36, -0.02, 0, 0, s * 0.25);
    w.scale.set(0.3, 0.85, 1.15);
    g.add(w);
    g.add(mk(sph(0.045, 10, 8), std(0x111111, 0.2), s * 0.13, 0.84, 0.47));
    g.add(mk(sph(0.015, 6, 6), std(0xffffff, 0.2), s * 0.13 + 0.015, 0.855, 0.505));
    const cheek = mk(sph(0.05, 10, 8), std(0xff9ec4, 0.5), s * 0.2, 0.74, 0.46);
    cheek.scale.z = 0.4;
    g.add(cheek);
  });
  return g;
}

function buildUmbrella() {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  inner.rotation.z = 0.07;
  inner.add(mk(cyl(0.28, 0.32, 0.1, 24), std(0xe0c08a, 0.85), 0, 0.05, 0));
  inner.add(mk(cyl(0.03, 0.035, 1.8, 10), std(0x8a5a30, 0.6), 0, 0.9, 0));
  const n = 8;
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? 0xffffff : 0xff4d6d;
    const geo = new THREE.ConeGeometry(0.95, 0.5, 1, 1, false, (i / n) * P * 2, (P * 2) / n);
    inner.add(mk(geo, dbl(c, 0.5), 0, 1.6, 0));
    const th = ((i + 0.5) / n) * P * 2;
    const sc = mk(sph(0.3, 14, 8), std(c, 0.5), Math.sin(th) * 0.86, 1.34, Math.cos(th) * 0.86, 0, th, 0);
    sc.scale.set(1, 0.3, 0.55);
    inner.add(sc);
  }
  inner.add(mk(sph(0.06, 10, 8), std(0x8a5a30, 0.5), 0, 1.89, 0));
  g.add(inner);
  return g;
}

function leafGeometry() {
  const geo = new THREE.PlaneGeometry(1, 0.36, 12, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i);
    const t = px + 0.5;
    const w = py * (1 - 0.75 * t) * (t < 0.1 ? 0.6 + t * 4 : 1);
    p.setXYZ(i, t * 1.05, 0.32 * t - 0.65 * t * t, w);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildPalm() {
  const g = new THREE.Group();
  const pts = [[0, 0, 0], [0.08, 0.6, 0], [0.22, 1.2, 0], [0.2, 1.8, 0], [0.05, 2.3, 0]];
  g.add(mk(tube(pts, 0.11, 40, 12), std(0x9a6a3c, 0.9)));
  for (let i = 1; i < 6; i++) g.add(mk(tor(0.115, 0.018, 6, 16), std(0x7e5330, 0.9), 0.1 + Math.sin(i * 0.7) * 0.05, i * 0.38, 0, P / 2));
  const top = new THREE.Vector3(0.05, 2.3, 0);
  const lg = leafGeometry();
  for (let i = 0; i < 8; i++) {
    const holder = new THREE.Group();
    holder.position.copy(top);
    holder.rotation.y = (i / 8) * P * 2;
    holder.rotation.z = 0.12 * (i % 2);
    holder.add(mk(lg, dbl(i % 2 ? 0x34c26b : 0x2fb360, 0.55), 0, 0, 0));
    g.add(holder);
  }
  const coco = std(0x5a3a1e, 0.6);
  [[0.1, 0.1], [-0.1, 0.06], [0, -0.12]].forEach(([x, z]) => g.add(mk(sph(0.1, 14, 10), coco, top.x + x, top.y - 0.12, z)));
  return g;
}

function buildCastle() {
  const g = new THREE.Group();
  const sand = std(0xf0cf8f, 0.95);
  const sand2 = std(0xe6bf78, 0.95);
  g.add(mk(rbox(1.95, 0.3, 1.95, 0.08, 3), sand, 0, 0.15, 0));
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, z]) => {
    g.add(mk(rbox(x ? 0.17 : 1.3, 0.45, z ? 0.17 : 1.3, 0.04, 2), sand2, x * 0.74, 0.52, z * 0.74));
    for (let k = -2; k <= 2; k++) {
      const pos = k * 0.26;
      g.add(mk(rbox(0.1, 0.1, 0.1, 0.02, 2), sand2, x ? x * 0.74 : pos, 0.79, z ? z * 0.74 : pos));
    }
  });
  g.add(mk(lathe([[0, 0.3], [0.46, 0.3], [0.42, 0.7], [0.4, 1.3], [0.46, 1.34], [0.46, 1.42], [0, 1.42]]), dbl(0xf0cf8f, 0.95)));
  g.add(mk(cone(0.52, 0.6, 24), std(0xff7a8a, 0.5), 0, 1.72, 0));
  [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([x, z]) => {
    g.add(mk(lathe([[0, 0.3], [0.23, 0.3], [0.2, 0.6], [0.2, 1.0], [0.24, 1.04], [0, 1.04]]), dbl(0xe6bf78, 0.95), x * 0.76, 0, z * 0.76));
    g.add(mk(cone(0.28, 0.32, 20), std(0x6ec6ff, 0.5), x * 0.76, 1.2, z * 0.76));
  });
  // arched gate
  g.add(mk(rbox(0.3, 0.3, 0.05, 0.02, 2), std(0x5a4630, 0.9), 0, 0.46, 0.84));
  g.add(mk(cyl(0.15, 0.15, 0.05, 20), std(0x5a4630, 0.9), 0, 0.61, 0.84, P / 2));
  g.add(mk(cyl(0.012, 0.012, 0.4, 8), std(0x7a4a28, 0.7), 0, 2.2, 0));
  const flag = mk(new THREE.PlaneGeometry(0.28, 0.16), dbl(0xe0245e, 0.6), 0.15, 2.32, 0);
  g.add(flag);
  return g;
}

/* ================= CATALOG ================= */

export const ITEM_CATALOG = {};
function def(id, name, emoji, radius, height, xp, color, build) {
  ITEM_CATALOG[id] = { id, name, emoji, radius, height, xp, color, createMesh: build };
}

def('donut', 'Пончик', '🍩', 0.52, 0.45, 10, 0xff8fb8, buildDonut);
def('apple', 'Яблоко', '🍎', 0.42, 0.85, 8, 0xe5322d, buildApple);
def('cheese', 'Сыр', '🧀', 0.48, 0.45, 9, 0xffd23f, buildCheese);
def('cupcake', 'Капкейк', '🧁', 0.5, 0.95, 10, 0xff7eb3, buildCupcake);
def('coffee', 'Кофе', '☕', 0.46, 0.75, 10, 0xb7773f, buildCoffee);
def('icecream', 'Мороженое', '🍦', 0.46, 1.6, 9, 0xff9ec4, buildIcecream);
def('pizza', 'Пицца', '🍕', 0.62, 0.2, 14, 0xffc94d, buildPizza);
def('burger', 'Бургер', '🍔', 0.68, 0.8, 16, 0xe0a24e, buildBurger);
def('cake', 'Торт', '🎂', 1.05, 1.4, 32, 0xffa6c9, buildCake);
def('cone', 'Конус', '🚧', 0.44, 0.95, 8, 0xff7a1a, buildCone);
def('hydrant', 'Гидрант', '🚒', 0.48, 1.0, 10, 0xe03a2f, buildHydrant);
def('lamp', 'Фонарь', '💡', 0.52, 2.3, 14, 0xffd35c, buildLamp);
def('tree', 'Ёлка', '🌲', 0.78, 1.9, 20, 0x2f9e5b, buildTree);
def('car', 'Машинка', '🚗', 0.92, 0.9, 28, 0xff4d6d, buildCar);
def('bus', 'Автобус', '🚌', 1.22, 1.15, 40, 0xffc61a, buildBus);
def('house', 'Домик', '🏠', 1.38, 2.0, 55, 0xe0523f, buildHouse);
def('ball', 'Мяч', '🏐', 0.48, 0.85, 9, 0xff4d6d, buildBall);
def('duck', 'Уточка', '🦆', 0.52, 1.0, 11, 0xffd93d, buildDuck);
def('umbrella', 'Зонтик', '⛱️', 0.88, 1.9, 24, 0xff4d6d, buildUmbrella);
def('palm', 'Пальма', '🌴', 0.85, 2.4, 24, 0x34c26b, buildPalm);
def('castle', 'Замок', '🏰', 1.28, 2.4, 48, 0xf0cf8f, buildCastle);

export function createItemMesh(type, variant = 0) {
  const d = ITEM_CATALOG[type];
  if (!d) throw new Error('Unknown item type: ' + type);
  const g = d.createMesh(variant);
  setPropRenderOrder(g, 5);
  g.add(createContactShadow(d.radius * 0.95));
  return g;
}
