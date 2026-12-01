import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';

const P = Math.PI;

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
const cyl = (rt, rb, h, seg = 20) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r, ws = 20, hs = 14) => new THREE.SphereGeometry(r, ws, hs);
const tor = (R, t, rs = 12, ts = 30) => new THREE.TorusGeometry(R, t, rs, ts);
const cone = (r, h, seg = 20) => new THREE.ConeGeometry(r, h, seg);
const rbox = (w, h, d, r = 0.04, seg = 3) =>
  new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const tube = (pts, r, seg = 24, rs = 8) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rs, false);

function extrude(shape, depth, bevel = 0.04, curveSeg = 10) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: curveSeg,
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
  g.addColorStop(0, 'rgba(20,24,50,0.48)');
  g.addColorStop(0.55, 'rgba(20,24,50,0.22)');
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
      map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.44,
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

/* ================= TINY & SMALL FOOD ================= */

function buildMacaron(v) {
  const g = new THREE.Group();
  const shell = std([0xff99c8, 0xa9def9, 0xe4c1f9, 0xfcf6bd][v % 4], 0.35);
  const cream = std(0xfff9f0, 0.4);
  const b1 = mk(sph(0.32, 18, 10), shell, 0, 0.1, 0);
  b1.scale.set(1, 0.36, 1);
  g.add(b1);
  g.add(mk(cyl(0.31, 0.31, 0.08, 18), cream, 0, 0.17, 0));
  const b2 = mk(sph(0.32, 18, 10), shell, 0, 0.24, 0);
  b2.scale.set(1, 0.38, 1);
  g.add(b2);
  return g;
}

function buildCroissant() {
  const g = new THREE.Group();
  const dough = std(0xe5a246, 0.5);
  const pts = [[-0.42, 0.12, 0.18], [-0.24, 0.22, -0.1], [0, 0.27, -0.18], [0.24, 0.22, -0.1], [0.42, 0.12, 0.18]];
  g.add(mk(tube(pts, 0.15, 22, 10), dough));
  [-0.22, 0, 0.22].forEach((x, i) => {
    const seg = mk(sph(0.18 - Math.abs(i - 1) * 0.03, 14, 10), std(0xd99036, 0.55), x, 0.22, -0.12 + Math.abs(i - 1) * 0.06);
    seg.scale.set(0.85, 1.05, 1.15);
    g.add(seg);
  });
  return g;
}

function buildDonut(v) {
  const g = new THREE.Group();
  const iceCol = [0xff7fb0, 0x6b3a22, 0x8fe3c0, 0xb99cff][v % 4];
  g.add(mk(tor(0.33, 0.18, 16, 36), std(0xe8a95c, 0.65), 0, 0.18, 0, P / 2));
  const ice = std(iceCol, 0.18, 0.05);
  const icing = mk(tor(0.33, 0.19, 16, 36), ice, 0, 0.26, 0, P / 2);
  icing.scale.set(1, 1, 0.55);
  g.add(icing);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * P * 2;
    const b = mk(sph(0.065, 10, 8), ice, Math.cos(a) * 0.5, 0.24 - (i % 2) * 0.02, Math.sin(a) * 0.5);
    b.scale.y = 1.25;
    g.add(b);
  }
  const cols = [0xffffff, 0x7ee0ff, 0xffe066, 0x9bf29b, 0xff8a8a, 0xc79bff];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * P * 2 + Math.sin(i) * 0.1;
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
  const leaf = mk(sph(0.1, 12, 8), std(0x4cc04c, 0.45), 0.14, 0.72, 0.02, 0, 0.3, 0.45);
  leaf.scale.set(1.7, 0.22, 0.85);
  g.add(leaf);
  return g;
}

function buildCheese() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0.55, 0);
  shape.lineTo(-0.4, 0.46);
  shape.lineTo(-0.4, -0.46);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.05, bevelSegments: 3 });
  g.add(mk(geo, std(0xffd23f, 0.35), 0, 0.045, 0, -P / 2));
  const dark = std(0xe3a800, 0.5);
  [[0.1, 0.0, 0.07], [-0.18, 0.2, 0.06], [-0.2, -0.18, 0.08], [0.25, 0.02, 0.045]].forEach(([x, z, r]) => {
    const h = mk(sph(r, 10, 8), dark, x, 0.43, z);
    h.scale.y = 0.35;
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
  for (let i = 0; i <= 42; i++) {
    const t = i / 42;
    const a = t * P * 5.2;
    const r = 0.27 * Math.pow(1 - t, 0.85) + 0.02;
    pts.push([Math.cos(a) * r, 0.37 + t * 0.36, Math.sin(a) * r]);
  }
  g.add(mk(tube(pts, 0.1, 90, 10), std(fr, 0.3)));
  g.add(mk(sph(0.075, 14, 10), std(0xd91e36, 0.18, 0.1), 0, 0.79, 0));
  return g;
}

function buildCoffee() {
  const g = new THREE.Group();
  g.add(mk(lathe([[0, 0], [0.24, 0], [0.25, 0.02], [0.33, 0.6], [0.345, 0.62], [0, 0.62]]), dbl(0xf6f6f6, 0.45)));
  g.add(mk(new THREE.CylinderGeometry(0.319, 0.2805, 0.26, 24, 1, true), dbl(0xb7773f, 0.85), 0, 0.31, 0));
  g.add(mk(cyl(0.065, 0.065, 0.012, 16), std(0x1f9d6a, 0.5), 0, 0.31, 0.305, P / 2));
  g.add(mk(lathe([[0, 0.62], [0.31, 0.62], [0.365, 0.635], [0.365, 0.675], [0.335, 0.695], [0.25, 0.705], [0.2, 0.745], [0, 0.745]]), dbl(0xffffff, 0.35)));
  return g;
}

function buildIcecream(v) {
  const g = new THREE.Group();
  const s1 = [0xff9ec4, 0xfff0a8, 0xc9a7ff, 0xa5ecd9][v % 4];
  const s2 = [0xa5ecd9, 0xff9ec4, 0xfff0a8, 0xffc2a0][v % 4];
  // served in a cute chunky dessert cup so it's grounded (not tall/skinny)
  g.add(mk(cyl(0.38, 0.28, 0.38, 22), std(0xe8b673, 0.78), 0, 0.19, 0));
  g.add(mk(tor(0.38, 0.035, 8, 22), std(0xd49a4c, 0.75), 0, 0.38, 0, P / 2));
  g.add(mk(sph(0.35, 22, 16), std(s1, 0.35), 0, 0.52, 0));
  g.add(mk(sph(0.26, 20, 14), std(s2, 0.35), 0, 0.82, 0));
  g.add(mk(sph(0.065, 12, 8), std(0xd91e36, 0.18), 0, 1.09, 0));
  g.add(mk(cyl(0.035, 0.035, 0.34, 8), std(0x7a4a28, 0.6), 0.16, 0.96, 0.05, 0.2, 0, -0.35));
  return g;
}

function buildPizza() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.68);
  shape.lineTo(-0.34, -0.48);
  shape.lineTo(0.34, -0.48);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3 });
  g.add(mk(geo, std(0xffc94d, 0.45), 0, 0.03, 0, -P / 2));
  g.add(mk(new THREE.CapsuleGeometry(0.095, 0.6, 5, 12), std(0xdb9440, 0.65), 0, 0.085, 0.5, 0, 0, P / 2));
  const pep = std(0xc0392b, 0.4);
  [[0, -0.28], [-0.14, 0.12], [0.15, 0.1], [0, 0.38], [0.02, 0.0]].forEach(([x, z]) => {
    const p = mk(sph(0.09, 12, 8), pep, x, 0.135, z);
    p.scale.y = 0.28;
    g.add(p);
  });
  return g;
}

function buildBurger() {
  const g = new THREE.Group();
  g.add(mk(lathe([[0, 0], [0.48, 0], [0.54, 0.04], [0.53, 0.13], [0, 0.15]]), dbl(0xd69a42, 0.55)));
  g.add(mk(cyl(0.55, 0.55, 0.13, 24), std(0x6b3b21, 0.75), 0, 0.215, 0));
  g.add(mk(rbox(0.98, 0.03, 0.98, 0.012, 2), std(0xffc72c, 0.3), 0, 0.3, 0, 0, P / 4, 0));
  g.add(mk(cyl(0.46, 0.46, 0.04, 22), std(0xe5322d, 0.35), 0, 0.335, 0));
  const lettuce = std(0x55c24a, 0.55);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * P * 2;
    const b = mk(sph(0.1, 8, 6), lettuce, Math.cos(a) * 0.52, 0.375, Math.sin(a) * 0.52);
    b.scale.set(1.2, 0.5, 1.2);
    g.add(b);
  }
  g.add(mk(lathe([[0, 0.38], [0.55, 0.38], [0.58, 0.45], [0.55, 0.57], [0.42, 0.69], [0.2, 0.76], [0, 0.78]]), dbl(0xe0a24e, 0.4)));
  const seed = std(0xfff3d0, 0.5);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.12 + (i % 3) * 0.12;
    const y = 0.38 + 0.4 * Math.sqrt(Math.max(0, 1 - (r / 0.58) ** 2)) + 0.01;
    const s = mk(sph(0.035, 8, 6), seed, Math.cos(a) * r, y, Math.sin(a) * r);
    s.scale.set(1.5, 0.6, 1);
    g.add(s);
  }
  return g;
}

function buildCake() {
  const g = new THREE.Group();
  g.add(mk(cyl(0.95, 0.95, 0.55, 32), std(0xffa6c9, 0.4), 0, 0.275, 0));
  g.add(mk(tor(0.95, 0.055, 8, 36), std(0xffffff, 0.35), 0, 0.55, 0, P / 2));
  g.add(mk(cyl(0.6, 0.6, 0.45, 28), std(0xfff1d6, 0.4), 0, 0.775, 0));
  g.add(mk(tor(0.6, 0.05, 8, 30), std(0xff6fa5, 0.3), 0, 1.0, 0, P / 2));
  [0, 1, 2, 3, 4].forEach((i) => {
    const a = (i / 5) * P * 2 + 0.3;
    g.add(mk(sph(0.1, 10, 8), std(0xe0245e, 0.25), Math.cos(a) * 0.82, 0.62, Math.sin(a) * 0.82));
  });
  [0xff5d5d, 0x5da9ff, 0xffd23f].forEach((c, i) => {
    const a = (i / 3) * P * 2;
    const x = Math.cos(a) * 0.28, z = Math.sin(a) * 0.28;
    g.add(mk(cyl(0.035, 0.035, 0.3, 8), std(c, 0.4), x, 1.17, z));
    g.add(mk(sph(0.05, 8, 6), glow(0xffe27a, 0xffb300, 1.2), x, 1.36, z));
  });
  return g;
}

/* ================= CITY & PARK PROPS ================= */

function buildCone() {
  const g = new THREE.Group();
  g.add(mk(rbox(0.82, 0.08, 0.82, 0.035, 2), std(0x2f3442, 0.7), 0, 0.04, 0));
  g.add(mk(cyl(0.065, 0.3, 0.75, 22), std(0xff7a1a, 0.35), 0, 0.45, 0));
  g.add(mk(cyl(0.214, 0.249, 0.11, 22), std(0xffffff, 0.3), 0, 0.32, 0));
  g.add(mk(cyl(0.151, 0.18, 0.09, 22), std(0xffffff, 0.3), 0, 0.54, 0));
  return g;
}

function buildHydrant() {
  const g = new THREE.Group();
  const red = dbl(0xe03a2f, 0.3, 0.15);
  const gold = std(0xf2c230, 0.3, 0.6);
  g.add(mk(lathe([[0, 0], [0.31, 0], [0.31, 0.07], [0.25, 0.12], [0.22, 0.22], [0.22, 0.5], [0.27, 0.54], [0.27, 0.6], [0.22, 0.64], [0.2, 0.7], [0.12, 0.84], [0, 0.88]]), red));
  g.add(mk(cyl(0.075, 0.075, 0.1, 6), gold, 0, 0.93, 0));
  [-1, 1].forEach((s) => {
    g.add(mk(cyl(0.1, 0.1, 0.26, 14), red, s * 0.3, 0.46, 0, 0, 0, P / 2));
    g.add(mk(cyl(0.12, 0.12, 0.05, 14), gold, s * 0.44, 0.46, 0, 0, 0, P / 2));
  });
  return g;
}

function buildBench() {
  const g = new THREE.Group();
  const wood = std(0xb97a42, 0.75);
  const iron = std(0x2f3440, 0.5, 0.5);
  [-0.58, 0.58].forEach((x) => {
    g.add(mk(rbox(0.08, 0.38, 0.56, 0.02, 2), iron, x, 0.19, 0));
    g.add(mk(rbox(0.07, 0.42, 0.07, 0.02, 2), iron, x, 0.56, -0.25, -0.2, 0, 0));
  });
  g.add(mk(rbox(1.45, 0.07, 0.24, 0.02, 2), wood, 0, 0.4, 0.12));
  g.add(mk(rbox(1.45, 0.07, 0.24, 0.02, 2), wood, 0, 0.4, -0.14));
  g.add(mk(rbox(1.45, 0.14, 0.06, 0.02, 2), wood, 0, 0.62, -0.24, -0.2, 0, 0));
  g.add(mk(rbox(1.45, 0.14, 0.06, 0.02, 2), wood, 0, 0.79, -0.27, -0.2, 0, 0));
  return g;
}

function buildTree(v) {
  const g = new THREE.Group();
  g.add(mk(cyl(0.16, 0.22, 0.55, 14), std(0x7a4a28, 0.9), 0, 0.27, 0));
  if (v % 2 === 0) {
    const gs = [0x2f9e5b, 0x3bb36b, 0x4cc77c];
    [[0.85, 0.75, 0.72], [0.68, 0.65, 1.08], [0.48, 0.55, 1.4]].forEach(([r, h, y], i) => {
      g.add(mk(cone(r, h, 22), std(gs[i], 0.6), 0, y, 0));
    });
  } else {
    [[0, 0.95, 0, 0.62, 0x38b26a], [0.38, 0.82, 0.12, 0.45, 0x45c277], [-0.36, 0.85, -0.12, 0.46, 0x2f9e5b], [0.05, 1.38, 0.05, 0.46, 0x52cf84]].forEach(([x, y, z, r, c]) => {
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
  bs.moveTo(-0.72, 0.14);
  bs.lineTo(0.74, 0.14);
  bs.quadraticCurveTo(0.84, 0.14, 0.84, 0.25);
  bs.lineTo(0.84, 0.38);
  bs.quadraticCurveTo(0.84, 0.48, 0.72, 0.5);
  bs.lineTo(0.32, 0.52);
  bs.lineTo(-0.62, 0.52);
  bs.quadraticCurveTo(-0.82, 0.52, -0.82, 0.38);
  bs.lineTo(-0.82, 0.25);
  bs.quadraticCurveTo(-0.82, 0.14, -0.72, 0.14);
  g.add(mk(extrude(bs, 0.64, 0.06), body));
  const cs = new THREE.Shape();
  cs.moveTo(-0.54, 0.51);
  cs.quadraticCurveTo(-0.5, 0.84, -0.26, 0.86);
  cs.lineTo(0.12, 0.86);
  cs.quadraticCurveTo(0.3, 0.82, 0.44, 0.51);
  cs.closePath();
  g.add(mk(extrude(cs, 0.54, 0.04), std(0x9bd7ff, 0.08, 0.5)));
  g.add(mk(rbox(0.52, 0.05, 0.54, 0.02, 2), body, -0.14, 0.9, 0));
  const tire = std(0x20232a, 0.8);
  const hub = std(0xdfe6ee, 0.25, 0.8);
  [[0.52, 0.36], [0.52, -0.36], [-0.52, 0.36], [-0.52, -0.36]].forEach(([x, z]) => {
    g.add(mk(cyl(0.18, 0.18, 0.14, 18), tire, x, 0.18, z, P / 2));
    g.add(mk(cyl(0.095, 0.095, 0.146, 14), hub, x, 0.18, z, P / 2));
  });
  const head = glow(0xfff3a0, 0xffe066, 1.0);
  [-0.22, 0.22].forEach((z) => {
    g.add(mk(sph(0.065, 10, 8), head, 0.85, 0.37, z));
    g.add(mk(sph(0.055, 10, 8), glow(0xff3b3b, 0xff2020, 0.8), -0.83, 0.37, z));
  });
  return g;
}

function buildBus(v) {
  const g = new THREE.Group();
  const col = [0xffc61a, 0x4da6ff, 0xff6b81, 0x6ee7b7][v % 4];
  g.add(mk(rbox(2.35, 0.9, 1.0, 0.16, 4), std(col, 0.28, 0.15), 0, 0.65, 0));
  g.add(mk(rbox(2.37, 0.1, 1.02, 0.03, 2), std(0xffffff, 0.35), 0, 0.52, 0));
  const glass = std(0x7fc4ff, 0.08, 0.5);
  for (let i = 0; i < 5; i++) {
    [-1, 1].forEach((s) => g.add(mk(rbox(0.3, 0.28, 0.04, 0.02, 2), glass, -0.8 + i * 0.4, 0.84, s * 0.5)));
  }
  g.add(mk(rbox(0.04, 0.38, 0.86, 0.02, 2), glass, 1.18, 0.82, 0));
  const tire = std(0x20232a, 0.8);
  const hub = std(0xdfe6ee, 0.25, 0.8);
  [[0.72, 0.51], [0.72, -0.51], [-0.72, 0.51], [-0.72, -0.51]].forEach(([x, z]) => {
    g.add(mk(cyl(0.23, 0.23, 0.14, 18), tire, x, 0.23, z, P / 2));
    g.add(mk(cyl(0.11, 0.11, 0.146, 14), hub, x, 0.23, z, P / 2));
  });
  return g;
}

function buildHouse(v) {
  const g = new THREE.Group();
  const wall = std([0xfff0d0, 0xffe28a, 0xbfe3ff, 0xffc9d6][v % 4], 0.78);
  const roofC = std([0xe0523f, 0x4d7fe0, 0x7a5cc9, 0xd98a3d][v % 4], 0.52);
  g.add(mk(rbox(2.05, 0.2, 1.75, 0.04, 2), std(0x9aa3ad, 0.9), 0, 0.1, 0));
  g.add(mk(rbox(1.95, 1.05, 1.65, 0.07, 3), wall, 0, 0.72, 0));
  const tri = new THREE.Shape();
  tri.moveTo(-0.82, 0); tri.lineTo(0.82, 0); tri.lineTo(0, 0.66); tri.closePath();
  g.add(mk(new THREE.ExtrudeGeometry(tri, { depth: 1.85, bevelEnabled: false }), wall, -0.925, 1.24, 0, 0, P / 2, 0));
  const a = Math.atan2(0.66, 0.92);
  g.add(mk(rbox(2.25, 0.09, 1.15, 0.025, 2), roofC, 0, 1.58, 0.46, a, 0, 0));
  g.add(mk(rbox(2.25, 0.09, 1.15, 0.025, 2), roofC, 0, 1.58, -0.46, -a, 0, 0));
  g.add(mk(cyl(0.065, 0.065, 2.27, 12), roofC, 0, 1.9, 0, 0, 0, P / 2));
  g.add(mk(rbox(0.28, 0.65, 0.28, 0.02, 2), std(0xa8523a, 0.85), 0.6, 1.72, -0.38));
  g.add(mk(rbox(0.38, 0.66, 0.06, 0.03, 2), std(0x7a4a28, 0.6), 0, 0.53, 0.84));
  [-0.62, 0.62].forEach((x) => {
    g.add(mk(rbox(0.44, 0.44, 0.06, 0.03, 2), std(0xffffff, 0.5), x, 0.9, 0.84));
    g.add(mk(rbox(0.34, 0.34, 0.07, 0.02, 2), glow(0xa8dcff, 0xfff2b0, 0.55), x, 0.9, 0.845));
  });
  return g;
}

/* ================= BEACH PROPS ================= */

function buildBall() {
  const g = new THREE.Group();
  const cols = [0xff4d6d, 0xffffff, 0xffd23f, 0xffffff, 0x4da8ff, 0xffffff];
  cols.forEach((c, i) => {
    g.add(mk(new THREE.SphereGeometry(0.42, 14, 12, (i / 6) * P * 2, P / 3), std(c, 0.25), 0, 0.42, 0));
  });
  return g;
}

function buildDuck() {
  const g = new THREE.Group();
  const yel = std(0xffd93d, 0.25);
  const body = mk(sph(0.36, 20, 14), yel, 0, 0.33, 0);
  body.scale.set(1, 0.82, 1.2);
  g.add(body);
  g.add(mk(sph(0.26, 20, 14), yel, 0, 0.72, 0.26));
  g.add(mk(cone(0.14, 0.32, 14), yel, 0, 0.48, -0.44, -1.0, 0, 0));
  const bill = mk(sph(0.13, 12, 8), std(0xff8a1f, 0.35), 0, 0.67, 0.5);
  bill.scale.set(1.25, 0.55, 1.1);
  g.add(bill);
  [-1, 1].forEach((s) => {
    g.add(mk(sph(0.045, 8, 6), std(0x111111, 0.2), s * 0.13, 0.78, 0.45));
  });
  return g;
}

function buildUmbrella(v) {
  const g = new THREE.Group();
  const accent = [0xff4d6d, 0x38bdf8, 0xffa94d, 0xa855f7][v % 4];
  g.add(mk(cyl(0.36, 0.42, 0.12, 18), std(0xe0c08a, 0.85), 0, 0.06, 0));
  g.add(mk(cyl(0.04, 0.045, 1.25, 8), std(0x8a5a30, 0.6), 0, 0.62, 0));
  const n = 8;
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? 0xffffff : accent;
    const geo = new THREE.ConeGeometry(0.95, 0.45, 1, 1, false, (i / n) * P * 2, (P * 2) / n);
    g.add(mk(geo, dbl(c, 0.5), 0, 1.15, 0));
  }
  return g;
}

function buildCastle() {
  const g = new THREE.Group();
  const sand = std(0xf0cf8f, 0.95);
  const sand2 = std(0xe6bf78, 0.95);
  g.add(mk(rbox(2.0, 0.32, 2.0, 0.08, 2), sand, 0, 0.16, 0));
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, z]) => {
    g.add(mk(rbox(x ? 0.18 : 1.35, 0.48, z ? 0.18 : 1.35, 0.04, 2), sand2, x * 0.76, 0.54, z * 0.76));
  });
  g.add(mk(cyl(0.44, 0.48, 1.15, 18), sand, 0, 0.88, 0));
  g.add(mk(cone(0.56, 0.6, 18), std(0xff7a8a, 0.5), 0, 1.72, 0));
  [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([x, z]) => {
    g.add(mk(cyl(0.22, 0.24, 0.78, 14), sand2, x * 0.78, 0.68, z * 0.78));
    g.add(mk(cone(0.29, 0.34, 14), std(0x6ec6ff, 0.5), x * 0.78, 1.24, z * 0.78));
  });
  g.add(mk(rbox(0.32, 0.32, 0.06, 0.02, 2), std(0x5a4630, 0.9), 0, 0.46, 0.86));
  return g;
}

/* ================= NEW LARGE & GIANT LANDMARKS ================= */

function buildStall(v) {
  const g = new THREE.Group();
  const stripe = [0xff6b8b, 0x38bdf8, 0x34d399, 0xf59e0b][v % 4];
  g.add(mk(rbox(2.3, 0.95, 1.4, 0.07, 2), std(0xfff3e0, 0.7), 0, 0.475, 0));
  g.add(mk(rbox(2.42, 0.1, 1.54, 0.03, 2), std(0xc98a4b, 0.65), 0, 0.96, 0));
  [[-1.05, 0.58], [1.05, 0.58], [-1.05, -0.58], [1.05, -0.58]].forEach(([x, z]) => {
    g.add(mk(cyl(0.055, 0.055, 1.15, 10), std(0x7a4a28, 0.7), x, 1.5, z));
  });
  for (let i = 0; i < 6; i++) {
    g.add(mk(rbox(0.41, 0.14, 1.75, 0.04, 2), std(i % 2 ? 0xffffff : stripe, 0.45), -1.02 + i * 0.41, 2.08, 0.05, 0.16, 0, 0));
  }
  // display donuts/cakes on counter
  [-0.55, 0, 0.55].forEach((x, i) => {
    g.add(mk(cyl(0.22, 0.22, 0.16, 14), std([0xff9ec4, 0xffd23f, 0xa5ecd9][i], 0.35), x, 1.09, 0.25));
  });
  return g;
}

function buildFoodTruck(v) {
  const g = new THREE.Group();
  const col = [0xff7eb3, 0x38bdf8, 0xffbe0b, 0x52d69b][v % 4];
  g.add(mk(rbox(3.1, 1.45, 1.55, 0.18, 3), std(col, 0.25, 0.18), 0, 1.05, 0));
  g.add(mk(rbox(3.12, 0.42, 1.58, 0.06, 2), std(0xffffff, 0.35), 0, 0.6, 0));
  // cab windshield
  g.add(mk(rbox(0.08, 0.55, 1.32, 0.03, 2), std(0x88d4ff, 0.1, 0.5), 1.54, 1.25, 0));
  // serving window + striped awning
  g.add(mk(rbox(1.35, 0.55, 0.06, 0.03, 2), std(0x2d3250, 0.6), -0.35, 1.22, 0.78));
  g.add(mk(rbox(1.45, 0.08, 0.3, 0.02, 2), std(0xfff3e0, 0.6), -0.35, 0.92, 0.9));
  for (let i = 0; i < 5; i++) {
    g.add(mk(rbox(0.29, 0.08, 0.55, 0.02, 2), std(i % 2 ? 0xffffff : 0xff4d6d, 0.45), -0.93 + i * 0.29, 1.56, 0.96, 0.32, 0, 0));
  }
  // giant roof donut sign!
  g.add(mk(tor(0.38, 0.16, 12, 24), std(0xff7fb0, 0.25), -0.3, 2.25, 0));
  const tire = std(0x20232a, 0.8);
  const hub = std(0xe5ecf4, 0.2, 0.8);
  [[0.95, 0.78], [0.95, -0.78], [-0.95, 0.78], [-0.95, -0.78]].forEach(([x, z]) => {
    g.add(mk(cyl(0.32, 0.32, 0.18, 18), tire, x, 0.32, z, P / 2));
    g.add(mk(cyl(0.16, 0.16, 0.19, 14), hub, x, 0.32, z, P / 2));
  });
  return g;
}

function buildGazebo() {
  const g = new THREE.Group();
  const white = std(0xffffff, 0.45);
  g.add(mk(cyl(1.85, 2.0, 0.26, 8), std(0xd8d4cc, 0.85), 0, 0.13, 0));
  g.add(mk(cyl(1.65, 1.75, 0.14, 8), std(0xede8df, 0.8), 0, 0.33, 0));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * P * 2;
    g.add(mk(cyl(0.09, 0.1, 1.55, 10), white, Math.cos(a) * 1.48, 1.15, Math.sin(a) * 1.48));
  }
  g.add(mk(tor(1.48, 0.08, 8, 8), white, 0, 1.9, 0, P / 2));
  g.add(mk(cone(2.05, 1.05, 8), std(0x4cb896, 0.45), 0, 2.45, 0));
  g.add(mk(sph(0.18, 12, 10), std(0xffd23f, 0.3, 0.4), 0, 3.02, 0));
  return g;
}

function buildTower(v) {
  const g = new THREE.Group();
  const baseC = std([0x64748b, 0x5c6bc0, 0x3b82f6, 0x0d9488][v % 4], 0.35, 0.2);
  const trim = std(0xf1f5f9, 0.4);
  const win = glow(0xbae6fd, 0xfff3b0, 0.65);
  // plinth
  g.add(mk(rbox(2.8, 0.4, 2.8, 0.08, 2), trim, 0, 0.2, 0));
  // lower block
  g.add(mk(rbox(2.5, 2.2, 2.5, 0.12, 3), baseC, 0, 1.5, 0));
  // upper setback block
  g.add(mk(rbox(1.9, 1.6, 1.9, 0.1, 3), baseC, 0, 3.35, 0));
  // roof crown + spire
  g.add(mk(rbox(2.05, 0.18, 2.05, 0.05, 2), trim, 0, 4.2, 0));
  g.add(mk(cyl(0.06, 0.18, 0.9, 12), trim, 0, 4.72, 0));
  // glowing windows on 4 faces
  for (let row = 0; row < 3; row++) {
    for (let col = -1; col <= 1; col++) {
      const y = 0.85 + row * 0.62;
      g.add(mk(rbox(0.42, 0.36, 0.06, 0.02, 2), win, col * 0.68, y, 1.25));
      g.add(mk(rbox(0.42, 0.36, 0.06, 0.02, 2), win, col * 0.68, y, -1.25));
      g.add(mk(rbox(0.06, 0.36, 0.42, 0.02, 2), win, 1.25, y, col * 0.68));
      g.add(mk(rbox(0.06, 0.36, 0.42, 0.02, 2), win, -1.25, y, col * 0.68));
    }
  }
  return g;
}

function buildLighthouse() {
  const g = new THREE.Group();
  g.add(mk(cyl(1.45, 1.75, 0.45, 14), std(0x94a3b8, 0.9), 0, 0.225, 0));
  const bands = [0xffffff, 0xe63946, 0xffffff, 0xe63946, 0xffffff];
  bands.forEach((c, i) => {
    const r0 = 1.15 - i * 0.12;
    const r1 = 1.03 - i * 0.12;
    g.add(mk(cyl(r1, r0, 0.62, 24), std(c, 0.45), 0, 0.72 + i * 0.6, 0));
  });
  // gallery deck + lantern room + dome
  g.add(mk(cyl(0.85, 0.75, 0.14, 20), std(0x1e293b, 0.5), 0, 3.45, 0));
  g.add(mk(cyl(0.55, 0.55, 0.55, 18), glow(0xfff3a0, 0xffd23f, 1.2), 0, 3.8, 0));
  g.add(mk(cone(0.68, 0.55, 18), std(0xe63946, 0.4), 0, 4.32, 0));
  return g;
}

function buildYacht(v) {
  const g = new THREE.Group();
  const stripe = [0x2563eb, 0xef4444, 0x10b981, 0xf59e0b][v % 4];
  // sculpted boat hull
  const hs = new THREE.Shape();
  hs.moveTo(-1.55, -0.65);
  hs.lineTo(0.85, -0.65);
  hs.quadraticCurveTo(1.75, -0.45, 1.95, 0);
  hs.quadraticCurveTo(1.75, 0.45, 0.85, 0.65);
  hs.lineTo(-1.55, 0.65);
  hs.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hs, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 3 });
  g.add(mk(hullGeo, std(0xffffff, 0.25, 0.1), 0, 0.1, 0, -P / 2));
  g.add(mk(rbox(2.5, 0.12, 1.38, 0.04, 2), std(stripe, 0.3), -0.1, 0.52, 0));
  // cabin
  g.add(mk(rbox(1.5, 0.55, 1.05, 0.14, 3), std(0xf8fafc, 0.25), -0.35, 0.92, 0));
  g.add(mk(rbox(1.2, 0.24, 1.09, 0.04, 2), std(0x7dd3fc, 0.08, 0.5), -0.28, 0.98, 0));
  // mast + sail
  g.add(mk(cyl(0.045, 0.055, 2.2, 10), std(0xcbd5e1, 0.3, 0.6), 0.35, 1.9, 0));
  const sail = new THREE.Shape();
  sail.moveTo(0, 0); sail.lineTo(0, 1.85); sail.quadraticCurveTo(-0.7, 0.9, -1.25, 0.1); sail.closePath();
  g.add(mk(new THREE.ExtrudeGeometry(sail, { depth: 0.04, bevelEnabled: false }), std(0xffffff, 0.55), 0.32, 1.15, -0.02));
  return g;
}

function buildWindmill(v) {
  const g = new THREE.Group();
  const accent = [0xef4444, 0x3b82f6, 0x8b5cf6, 0x10b981][v % 4];
  g.add(mk(cyl(1.45, 1.75, 0.4, 12), std(0x94a3b8, 0.9), 0, 0.2, 0));
  g.add(mk(cyl(0.95, 1.45, 2.7, 12), std(0xfff5e4, 0.75), 0, 1.75, 0));
  g.add(mk(cone(1.18, 0.95, 12), std(accent, 0.45), 0, 3.55, 0));
  g.add(mk(rbox(0.5, 0.75, 0.1, 0.03, 2), std(0x7a4a28, 0.65), 0, 0.75, 1.38));
  // windmill hub + 4 sails
  g.add(mk(cyl(0.18, 0.18, 0.4, 12), std(0x7a4a28, 0.6), 0, 2.8, 1.05, P / 2));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * P * 2 + 0.4;
    const arm = new THREE.Group();
    arm.position.set(0, 2.8, 1.24);
    arm.rotation.z = a;
    arm.add(mk(rbox(0.08, 1.55, 0.06, 0.02, 2), std(0x7a4a28, 0.7), 0, 0.78, 0));
    arm.add(mk(rbox(0.42, 1.15, 0.04, 0.02, 2), std(accent, 0.5), 0.22, 0.92, 0));
    g.add(arm);
  }
  return g;
}

/* ================= CATALOG (strict minHole prevents tall/skinny cheese!) ================= */

export const ITEM_CATALOG = {};
function def(id, name, emoji, radius, minHole, height, xp, color, build) {
  ITEM_CATALOG[id] = { id, name, emoji, radius, minHole, height, xp, color, createMesh: build };
}

// Tier 1 — Tiny / Starter (start hole = 0.74)
def('macaron', 'Макарун', '🍬', 0.34, 0.44, 0.32, 3, 0xff99c8, buildMacaron);
def('apple', 'Яблоко', '🍎', 0.4, 0.52, 0.75, 4, 0xe5322d, buildApple);
def('croissant', 'Круассан', '🥐', 0.46, 0.56, 0.42, 4, 0xe5a246, buildCroissant);
def('cone', 'Конус', '🚧', 0.44, 0.58, 0.85, 4, 0xff7a1a, buildCone);
def('ball', 'Мяч', '🏐', 0.44, 0.58, 0.84, 4, 0xff4d6d, buildBall);
def('cheese', 'Сыр', '🧀', 0.46, 0.6, 0.45, 5, 0xffd23f, buildCheese);
def('coffee', 'Кофе', '☕', 0.44, 0.6, 0.75, 5, 0xb7773f, buildCoffee);
def('cupcake', 'Капкейк', '🧁', 0.46, 0.62, 0.85, 5, 0xff7eb3, buildCupcake);
def('donut', 'Пончик', '🍩', 0.5, 0.64, 0.45, 5, 0xff8fb8, buildDonut);
def('duck', 'Уточка', '🦆', 0.48, 0.64, 0.9, 5, 0xffd93d, buildDuck);
def('icecream', 'Мороженое', '🍦', 0.44, 0.64, 1.05, 5, 0xff9ec4, buildIcecream);

// Tier 2 — Medium (hole >= 0.82 .. 1.2)
def('hydrant', 'Гидрант', '🚒', 0.48, 0.78, 0.95, 9, 0xe03a2f, buildHydrant);
def('pizza', 'Пицца', '🍕', 0.58, 0.82, 0.25, 9, 0xffc94d, buildPizza);
def('burger', 'Бургер', '🍔', 0.64, 0.88, 0.8, 11, 0xe0a24e, buildBurger);
def('bench', 'Скамейка', '🪑', 0.78, 1.05, 0.85, 16, 0xb97a42, buildBench);
def('tree', 'Дерево', '🌲', 0.84, 1.15, 1.65, 18, 0x2f9e5b, buildTree);
def('umbrella', 'Зонтик', '⛱️', 0.9, 1.18, 1.4, 18, 0xff4d6d, buildUmbrella);

// Tier 3 — Large (hole >= 1.25 .. 1.65)
def('car', 'Машинка', '🚗', 0.95, 1.28, 0.95, 26, 0xff4d6d, buildCar);
def('cake', 'Торт', '🎂', 1.02, 1.32, 1.4, 28, 0xffa6c9, buildCake);
def('bus', 'Автобус', '🚌', 1.25, 1.58, 1.15, 38, 0xffc61a, buildBus);

// Tier 4 — Heavy Structures (hole >= 1.72 .. 2.05)
def('castle', 'Замок', '🏰', 1.28, 1.68, 2.0, 48, 0xf0cf8f, buildCastle);
def('house', 'Домик', '🏠', 1.35, 1.76, 2.0, 52, 0xe0523f, buildHouse);
def('stall', 'Прилавок', '🏪', 1.38, 1.8, 2.2, 54, 0xff6b8b, buildStall);
def('foodtruck', 'Фудтрак', '🚚', 1.6, 2.05, 2.4, 72, 0x38bdf8, buildFoodTruck);

// Tier 5 — GIANT Landmarks (hole >= 2.38 .. 2.85)
def('gazebo', 'Беседка', '🏛️', 1.95, 2.38, 3.0, 95, 0x4cb896, buildGazebo);
def('yacht', 'Яхта', '⛵', 1.95, 2.45, 2.9, 100, 0x2563eb, buildYacht);
def('lighthouse', 'Маяк', '🗼', 1.85, 2.55, 4.5, 115, 0xe63946, buildLighthouse);
def('tower', 'Башня', '🏢', 1.95, 2.68, 5.0, 125, 0x5c6bc0, buildTower);
def('windmill', 'Мельница', '🎡', 2.05, 2.82, 4.1, 145, 0x8b5cf6, buildWindmill);

const _sharedStdMat = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.54, metalness: 0.04, side: THREE.DoubleSide,
});
const _sharedGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true });

function mergeBucket(items, isGlow) {
  if (!items.length) return null;
  let totalVerts = 0;
  const parts = [];
  const tmpColor = new THREE.Color();
  const emColor = new THREE.Color();
  for (const { mesh, geo } of items) {
    const pos = geo.attributes.position;
    if (!pos || !pos.count) continue;
    totalVerts += pos.count;
    tmpColor.copy(mesh.material.color);
    if (isGlow && mesh.material.emissive) {
      emColor.copy(mesh.material.emissive);
      tmpColor.lerp(emColor, 0.55).multiplyScalar(1.12);
    }
    parts.push({ geo, r: tmpColor.r, g: tmpColor.g, b: tmpColor.b });
  }
  if (!totalVerts) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const { geo, r, g, b } of parts) {
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const count = pos.count;
    positions.set(pos.array, offset * 3);
    if (norm) normals.set(norm.array, offset * 3);
    for (let i = 0; i < count; i++) {
      const idx = (offset + i) * 3;
      colors[idx] = r;
      colors[idx + 1] = g;
      colors[idx + 2] = b;
    }
    offset += count;
    geo.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

function mergePropGroup(group, castShadow) {
  group.updateMatrixWorld(true);
  const stdItems = [];
  const glowItems = [];
  group.traverse((o) => {
    if (!o.isMesh || o.userData.isContactShadow) return;
    const cloned = o.geometry.clone();
    cloned.applyMatrix4(o.matrixWorld);
    const nonIdx = cloned.index ? cloned.toNonIndexed() : cloned;
    if (nonIdx !== cloned) cloned.dispose();
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    if (o.material && o.material.emissive && o.material.emissive.getHex() !== 0 && o.material.emissiveIntensity > 0) {
      glowItems.push({ mesh: o, geo: nonIdx });
    } else {
      stdItems.push({ mesh: o, geo: nonIdx });
    }
  });
  // Dispose intermediate geometries & per-part materials from builder
  group.traverse((o) => {
    if (o.isMesh) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    }
  });

  const out = new THREE.Group();
  const stdGeo = mergeBucket(stdItems, false);
  if (stdGeo) {
    const m = new THREE.Mesh(stdGeo, _sharedStdMat);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.renderOrder = 5;
    out.add(m);
  }
  const glowGeo = mergeBucket(glowItems, true);
  if (glowGeo) {
    const m = new THREE.Mesh(glowGeo, _sharedGlowMat);
    m.castShadow = false;
    m.receiveShadow = false;
    m.renderOrder = 5;
    out.add(m);
  }
  return out;
}

export function createItemMesh(type, variant = 0) {
  const d = ITEM_CATALOG[type];
  if (!d) throw new Error('Unknown item type: ' + type);
  const raw = d.createMesh(variant);
  const g = mergePropGroup(raw, d.radius >= 0.75);
  g.add(createContactShadow(d.radius * 0.92));
  return g;
}
