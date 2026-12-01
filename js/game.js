import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { createItemMesh, ITEM_CATALOG } from './models.js';
import { LEVELS, THEMES, generateLevelSpawns } from './levels.js';
import { sound } from './sound.js';
import { ArenaPhysics, HoleContour, PHYSICS_STEP, SLEEPING } from './physics.js';
import {
  createHoleDisc, updateHoleDisc, createWell, updateWell, updateWellBottom, createRimTube, updateRimTube,
} from './hole-geometry.js';

// Gradual 8-tier progression curve: takes real clearing to unlock giant buildings!
const TIER_XP = [0, 85, 220, 440, 780, 1280, 1960, 2900];
const TIER_RADII = [0.74, 0.98, 1.32, 1.78, 2.28, 2.86, 3.45, 4.05];

function holeProgression(xp, startRadius) {
  const scale = startRadius / TIER_RADII[0];
  let tier = 1;
  for (let i = 1; i < TIER_XP.length; i++) {
    if (xp >= TIER_XP[i]) tier = i + 1;
    else break;
  }
  const idx = Math.min(tier - 1, TIER_XP.length - 2);
  const xp0 = TIER_XP[idx];
  const xp1 = TIER_XP[idx + 1];
  const frac = tier >= TIER_XP.length ? 1 : THREE.MathUtils.clamp((xp - xp0) / (xp1 - xp0), 0, 1);
  const r0 = TIER_RADII[idx] * scale;
  const r1 = TIER_RADII[idx + 1] * scale;
  const radius = tier >= TIER_XP.length ? TIER_RADII[TIER_RADII.length - 1] * scale : r0 + (r1 - r0) * frac;
  return { tier, frac, radius };
}
const _v = new THREE.Vector3();
const roundProps = new Set([
  'macaron', 'apple', 'ball', 'coffee', 'cupcake', 'donut', 'icecream',
  'burger', 'cake', 'tree', 'umbrella', 'gazebo', 'lighthouse',
]);

function measureTemplate(mesh, round) {
  mesh.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  const vertex = new THREE.Vector3();

  const visitVertices = (visit) => {
    mesh.traverse((node) => {
      if (!node.isMesh || node.userData.isContactShadow) return;
      const { position } = node.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
        visit(vertex);
      }
    });
  };
  visitVertices((point) => bounds.expandByPoint(point));
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  let radiusSquared = 0;
  if (round) {
    visitVertices((point) => {
      radiusSquared = Math.max(radiusSquared, (point.x - center.x) ** 2 + (point.z - center.z) ** 2);
    });
  }
  return {
    width: size.x, height: size.y, depth: size.z, bottom: bounds.min.y,
    centerX: center.x, centerZ: center.z, cylinderRadius: Math.sqrt(radiusSquared),
  };
}

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const stencilNotHole = {
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
  stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
};
const stencilInHole = {
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc,
  stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
};

function drawGroundTexture(theme, R, roadHalf = 2.8, size = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const r = rng(7);
  const k = size / (2 * R); // px per world unit
  const X = (u) => size / 2 + u * k;
  ctx.fillStyle = theme.ground1;
  ctx.fillRect(0, 0, size, size);

  if (theme.pattern === 'checker') {
    const n = 16, s = size / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if ((i + j) % 2) { ctx.fillStyle = theme.ground2; ctx.fillRect(i * s, j * s, s, s); }
    }
  } else if (theme.pattern === 'meadow') {
    // blanket geometry (used to keep flowers/grass off it)
    const bs = 400, ang = 0.35, cx = size / 2, cy = size / 2;
    const onBlanket = (x, y) => {
      const dx = x - cx, dy = y - cy;
      const rx = dx * Math.cos(-ang) - dy * Math.sin(-ang);
      const ry = dx * Math.sin(-ang) + dy * Math.cos(-ang);
      return Math.abs(rx) < bs / 2 + 22 && Math.abs(ry) < bs / 2 + 22;
    };
    ctx.fillStyle = theme.ground2;
    for (let i = 0; i < 900; i++) {
      const x = r() * size, y = r() * size;
      if (onBlanket(x, y)) continue;
      ctx.beginPath(); ctx.ellipse(x, y, 10 + r() * 22, 5 + r() * 9, r() * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#7bcf68';
    for (let i = 0; i < 600; i++) {
      const x = r() * size, y = r() * size;
      if (onBlanket(x, y)) continue;
      ctx.fillRect(x, y, 3, 12);
    }
    for (let i = 0; i < 46; i++) {
      const x = r() * size, y = r() * size;
      if (onBlanket(x, y)) continue;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // blanket with soft shadow, drawn last
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.shadowColor = 'rgba(30,70,30,0.35)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-bs / 2 - 14, -bs / 2 - 14, bs + 28, bs + 28);
    ctx.shadowBlur = 0;
    const cell = 40;
    for (let i = 0; i < bs / cell; i++) for (let j = 0; j < bs / cell; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#ffffff' : '#ff8a9b';
      ctx.fillRect(-bs / 2 + i * cell, -bs / 2 + j * cell, cell, cell);
    }
    ctx.restore();
  } else if (theme.pattern === 'road') {
    // lawns with mowing stripes
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let i = 0; i < 16; i += 2) ctx.fillRect(i * size / 16, 0, size / 16, size);
    const rp = roadHalf * k;
    const sw = 0.8 * k;
    ctx.fillStyle = '#ebe6da'; // sidewalks
    ctx.fillRect(size / 2 - rp - sw, 0, 2 * (rp + sw), size);
    ctx.fillRect(0, size / 2 - rp - sw, size, 2 * (rp + sw));
    ctx.fillStyle = '#59627a'; // asphalt
    ctx.fillRect(size / 2 - rp, 0, 2 * rp, size);
    ctx.fillRect(0, size / 2 - rp, size, 2 * rp);
    ctx.fillStyle = '#ffe28a'; // center dashes, outside the junction and crosswalks
    for (let u = roadHalf + 1.9; u < R - 0.4; u += 1.15) {
      [-1, 1].forEach((s) => {
        ctx.fillRect(size / 2 - 0.06 * k, X(s * u) - 0.28 * k, 0.12 * k, 0.56 * k);
        ctx.fillRect(X(s * u) - 0.28 * k, size / 2 - 0.06 * k, 0.56 * k, 0.12 * k);
      });
    }
    ctx.fillStyle = '#ffffff'; // zebra crossings
    for (let b = -roadHalf + 0.35; b < roadHalf - 0.2; b += 0.8) {
      [-1, 1].forEach((s) => {
        const z0 = s > 0 ? roadHalf + 0.3 : -(roadHalf + 1.3);
        ctx.fillRect(X(b), X(z0), 0.45 * k, 1.0 * k);
        ctx.fillRect(X(z0), X(b), 1.0 * k, 0.45 * k);
      });
    }
  } else if (theme.pattern === 'sand') {
    ctx.strokeStyle = theme.ground2; ctx.lineWidth = 6;
    for (let i = 0; i < 38; i++) {
      const x = r() * size, y = r() * size;
      ctx.beginPath(); ctx.arc(x, y, 40 + r() * 80, 0.2, 1.4 + r()); ctx.stroke();
    }
    ctx.fillStyle = '#fff6df';
    for (let i = 0; i < 60; i++) { ctx.beginPath(); ctx.arc(r() * size, r() * size, 3 + r() * 4, 0, Math.PI * 2); ctx.fill(); }
  } else if (theme.pattern === 'plaza') {
    const n = 12, s = size / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if ((i + j) % 2) { ctx.fillStyle = theme.ground2; ctx.fillRect(i * s, j * s, s, s); }
    }
    ctx.strokeStyle = '#b79cff'; ctx.lineWidth = 10;
    [140, 260, 380].forEach((rad) => { ctx.beginPath(); ctx.arc(size / 2, size / 2, rad, 0, Math.PI * 2); ctx.stroke(); });
  }
  ctx.strokeStyle = theme.rim;
  ctx.lineWidth = 44;
  ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2 - 22, 0, Math.PI * 2); ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class HoleGame {
  constructor(canvas, cb = {}) {
    this.canvas = canvas;
    this.cb = cb;
    this.levelIndex = 0;
    this.props = [];
    this.sucking = [];
    this.templates = {};
    this.paused = false;
    this.contour = new HoleContour();
    this.meshContourRevision = -1;
    this.lastMeshPulse = -1;
    this.physicsTime = 0;
    this.haloGeos = {};
    this.missions = [];
    this.input = { x: 0, y: 0 };
    this.keys = {};
    this.pointer = { id: null, ox: 0, oy: 0 };
    this.movedOnce = false;
    this.won = false;
    this.shake = 0;
    this.pulse = 0;
    this.time = 0;
    this.shadowSize = 16;
    this.camDist = 16;
    this.focus = { x: 0, z: 0 };
    this.hole = { x: 0, z: 0, vx: 0, vz: 0, radius: 1, visualRadius: 0.5, rv: 0, xp: 0, tier: 1 };
    this.arenaRadius = 13;
    this.startRadius = 0.92;
    this.eaten = 0;

    this.isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || window.innerWidth <= 520;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 320);

    // studio image-based lighting for glossy toy materials
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.38;
    pmrem.dispose();

    this.initLights();
    this.initHoleMeshes();
    this.initParticles();
    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.haloGroup = new THREE.Group();
    this.scene.add(this.haloGroup);
    this.haloMat = new THREE.MeshBasicMaterial({
      color: 0xffe27a, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, ...stencilNotHole,
    });

    this.bindInput();
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    this.resize();

    this.last = 0;
    document.addEventListener('visibilitychange', () => {
      this.paused = document.hidden;
      if (!this.paused) this.last = performance.now();
    });
    this.loop = (t) => {
      requestAnimationFrame(this.loop);
      if (this.paused) return;
      if (this.last && t - this.last < 13.5) return; // cap 120Hz ProMotion to 60fps without dropping 60Hz frames
      const dt = Math.min(0.05, this.last ? (t - this.last) / 1000 : 0.016);
      this.last = t;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(this.loop);
    window.__perf = () => ({ calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles });
  }

  initLights() {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xcfe3ff, 0.72));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.75);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.isMobile ? 1024 : 1536, this.isMobile ? 1024 : 1536);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 110 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 2;
    this.sun = sun;
    this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xbfdcff, 0.5);
    fill.position.set(-8, 10, -6);
    this.scene.add(fill);
  }

  initHoleMeshes() {
    const maskMat = new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, depthTest: false,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp,
    });
    this.mask = new THREE.Mesh(createHoleDisc(), maskMat);
    this.mask.renderOrder = 1;
    this.scene.add(this.mask);

    this.well = new THREE.Mesh(createWell(), new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, ...stencilInHole,
    }));
    this.well.renderOrder = 3;
    this.scene.add(this.well);

    this.wellBottom = new THREE.Mesh(createHoleDisc(), new THREE.MeshBasicMaterial({ color: 0x05050d, ...stencilInHole }));
    this.wellBottom.renderOrder = 3;
    this.scene.add(this.wellBottom);

    // swirling arcs inside the well for depth
    this.swirls = [];
    [[-1.0, 0.9, 0.14], [-2.2, 0.8, 0.1]].forEach(([y, r, op], i) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.07, r, 48, 1, 0, 4.4),
        new THREE.MeshBasicMaterial({ color: 0x8b92ff, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, ...stencilInHole })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.renderOrder = 3;
      m.userData.dir = i % 2 ? -1 : 1;
      this.scene.add(m);
      this.swirls.push(m);
    });

    this.rimInner = new THREE.Mesh(createRimTube(), new THREE.MeshBasicMaterial({ color: 0x1d2140 }));
    this.rim = new THREE.Mesh(createRimTube(), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.rimGlow = new THREE.Mesh(createRimTube(), new THREE.MeshBasicMaterial({
      color: 0xbfe9ff, transparent: true, opacity: 0.28, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    for (const mesh of [this.mask, this.well, this.wellBottom, this.rimInner, this.rim, this.rimGlow]) {
      // The dynamic positions are in world space. A cached geometry bound would go stale.
      mesh.frustumCulled = false;
    }
    for (const mesh of [this.rimInner, this.rim, this.rimGlow]) {
      mesh.renderOrder = 4;
      this.scene.add(mesh);
    }
  }

  initParticles() {
    this.particles = [];
    const geo = new THREE.OctahedronGeometry(0.1, 0);
    for (let i = 0; i < 120; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      m.visible = false;
      m.renderOrder = 6;
      this.scene.add(m);
      this.particles.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, max: 1, active: false });
    }
  }

  spawnParticle(x, y, z, vx, vy, vz, life, color) {
    const p = this.particles.find((q) => !q.active);
    if (!p) return;
    p.active = true; p.life = p.max = life;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.mesh.position.set(x, y, z);
    p.mesh.material.color.setHex(color);
    p.mesh.visible = true;
    p.mesh.scale.setScalar(1);
  }

  burst(count, palette, speed = 5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * this.hole.visualRadius * 0.7;
      const sp = speed * (0.4 + Math.random() * 0.7);
      this.spawnParticle(
        this.hole.x + Math.cos(a) * r, 0.1, this.hole.z + Math.sin(a) * r,
        Math.cos(a) * sp * 0.5, sp * (0.8 + Math.random() * 0.7), Math.sin(a) * sp * 0.5,
        0.7 + Math.random() * 0.4, palette[(Math.random() * palette.length) | 0]
      );
    }
  }

  confetti() {
    const pal = [0xff6b9d, 0xffd23f, 0x4dd0ff, 0x7dff9b, 0xb48cff];
    for (let i = 0; i < 110; i++) {
      this.spawnParticle(
        this.hole.x + (Math.random() - 0.5) * 9, 4 + Math.random() * 4, this.hole.z + (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 2, -1 - Math.random() * 2, (Math.random() - 0.5) * 2,
        2.5, pal[(Math.random() * pal.length) | 0]
      );
    }
  }

  bindInput() {
    const cv = this.canvas;
    const joy = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    const MAX = 56;
    cv.addEventListener('pointerdown', (e) => {
      sound.unlock();
      this.pointer.id = e.pointerId;
      this.pointer.ox = e.clientX; this.pointer.oy = e.clientY;
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      if (joy) { joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.remove('hidden'); }
      if (knob) knob.style.transform = 'translate(0,0)';
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointer.id) return;
      let dx = e.clientX - this.pointer.ox, dy = e.clientY - this.pointer.oy;
      const len = Math.hypot(dx, dy);
      if (len > MAX) {
        const kk = (len - MAX) / len;
        this.pointer.ox += dx * kk; this.pointer.oy += dy * kk;
        dx = e.clientX - this.pointer.ox; dy = e.clientY - this.pointer.oy;
        if (joy) { joy.style.left = this.pointer.ox + 'px'; joy.style.top = this.pointer.oy + 'px'; }
      }
      const l2 = Math.min(1, Math.hypot(dx, dy) / MAX);
      const ang = Math.atan2(dy, dx);
      const mag = l2 < 0.08 ? 0 : l2;
      this.input.x = Math.cos(ang) * mag; this.input.y = Math.sin(ang) * mag;
      if (knob) knob.style.transform = `translate(${Math.cos(ang) * l2 * 36}px, ${Math.sin(ang) * l2 * 36}px)`;
      this.noteMove(mag);
    });
    const end = (e) => {
      if (e.pointerId !== this.pointer.id) return;
      this.pointer.id = null;
      this.input.x = 0; this.input.y = 0;
      if (joy) joy.classList.add('hidden');
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => { this.keys[e.key.toLowerCase()] = true; });
    window.addEventListener('keyup', (e) => { this.keys[e.key.toLowerCase()] = false; });
  }

  noteMove(mag) {
    if (!this.movedOnce && mag > 0.2) {
      this.movedOnce = true;
      if (this.cb.onFirstMove) this.cb.onFirstMove();
    }
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getTemplate(type, variant) {
    const key = type + ':' + variant;
    if (!this.templates[key]) {
      const mesh = createItemMesh(type, variant);
      this.templates[key] = { mesh, dimensions: measureTemplate(mesh, roundProps.has(type)) };
    }
    return this.templates[key];
  }

  haloGeo(radius) {
    const key = radius.toFixed(2);
    if (!this.haloGeos[key]) this.haloGeos[key] = new THREE.RingGeometry(radius * 0.82, radius * 1.18, 40);
    return this.haloGeos[key];
  }

  clearLevel() {
    for (const p of this.props) this.removePropMeshes(p);
    this.props.length = 0;
    for (const s of this.sucking) this.levelGroup.remove(s.mesh);
    this.sucking.length = 0;
    this.physics = null;
    [...this.levelGroup.children].forEach((o) => {
      this.levelGroup.remove(o);
      o.traverse((n) => {
        if (n.geometry) n.geometry.dispose();
        if (n.material) {
          if (n.material.map) n.material.map.dispose();
          n.material.dispose();
        }
      });
    });
    this.clouds = null;
    this.particles.forEach((p) => { p.active = false; p.mesh.visible = false; });
  }

  detachOverlays(p) {
    if (p.shadow) this.haloGroup.remove(p.shadow);
    if (p.halo) this.haloGroup.remove(p.halo);
  }

  removePropMeshes(p) {
    this.levelGroup.remove(p.mesh);
    this.detachOverlays(p);
  }

  buildClouds(R, theme) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92, emissive: 0xffffff, emissiveIntensity: 0.25 });
    const rnd = rng(99);
    for (let i = 0; i < 8; i++) {
      const cl = new THREE.Group();
      const n = 3 + Math.floor(rnd() * 3);
      for (let j = 0; j < n; j++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(1.1 + rnd() * 1.1, 14, 10), mat);
        s.position.set((j - n / 2) * 1.5, rnd() * 0.5, (rnd() - 0.5) * 1.2);
        s.scale.y = 0.65;
        cl.add(s);
      }
      const a = (i / 8) * Math.PI * 2 + rnd() * 0.5;
      const rr = R * (1.55 + rnd() * 0.7) + 6;
      cl.position.set(Math.cos(a) * rr, 1 + rnd() * 6, Math.sin(a) * rr);
      cl.rotation.y = rnd() * 3;
      group.add(cl);
    }
    this.levelGroup.add(group);
    this.clouds = group;
  }

  loadLevel(index) {
    this.levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
    const level = LEVELS[this.levelIndex];
    const theme = THEMES[level.theme];
    this.clearLevel();
    this.won = false;
    this.eaten = 0;
    this.arenaRadius = level.arenaRadius;
    this.wallRadius = this.arenaRadius - 0.35;
    this.physics = new ArenaPhysics(this.wallRadius);
    this.physicsTime = 0;
    this.pulse = 0;
    this.startRadius = level.startHoleRadius;

    this.scene.background = new THREE.Color(theme.sky);
    this.scene.fog = new THREE.Fog(theme.sky, 85, 220);

    const R = level.arenaRadius;
    const groundMat = new THREE.MeshStandardMaterial({
      map: drawGroundTexture(theme, R, level.roadHalf), roughness: 0.92, metalness: 0, envMapIntensity: 0.5, ...stencilNotHole,
    });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(R, 112), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.renderOrder = 2;
    this.levelGroup.add(ground);

    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(R, R * 0.96, 0.8, 80, 1, true),
      new THREE.MeshStandardMaterial({ color: theme.skirt, roughness: 0.8, side: THREE.DoubleSide, ...stencilNotHole })
    );
    skirt.position.y = -0.4;
    skirt.renderOrder = 2;
    this.levelGroup.add(skirt);

    const water = new THREE.Mesh(
      new THREE.RingGeometry(R * 0.96, 170, 80),
      new THREE.MeshStandardMaterial({ color: theme.water, roughness: 0.3, metalness: 0.1, ...stencilNotHole })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.9;
    water.renderOrder = 2;
    this.levelGroup.add(water);

    this.buildClouds(R, theme);

    const missionTypes = new Set(level.missions.map((m) => m.type));
    generateLevelSpawns(level).forEach((s) => {
      const def = ITEM_CATALOG[s.type];
      const { mesh: template, dimensions } = this.getTemplate(s.type, s.variant);
      const instance = template.clone(true);
      let shadow = null;
      instance.traverse((node) => { if (node.userData.isContactShadow) shadow = node; });
      const rigid = this.physics.addProp(dimensions, s.x, s.z, s.yaw, def.minHole);
      const mesh = new THREE.Group();
      // The body origin is inside the prop. Offset the visual pivot back to the model origin.
      instance.position.set(-dimensions.centerX, -rigid.comY, -dimensions.centerZ);
      mesh.add(instance);
      this.levelGroup.add(mesh);
      if (shadow) this.haloGroup.add(shadow);
      const p = { type: s.type, def, rigid, mesh, shadow, halo: null, isTarget: missionTypes.has(s.type), syncedOnce: false };
      if (p.isTarget) {
        const halo = new THREE.Mesh(this.haloGeo(def.radius), this.haloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.renderOrder = 4;
        this.haloGroup.add(halo);
        p.halo = halo;
      }
      this.syncProp(p);
      this.props.push(p);
    });

    this.missions = level.missions.map((m) => ({ type: m.type, target: m.count, count: 0 }));

    Object.assign(this.hole, {
      x: 0, z: 0, vx: 0, vz: 0, radius: level.startHoleRadius, visualRadius: level.startHoleRadius * 0.5, rv: 0, xp: 0, tier: 1,
    });
    this.focus.x = 0; this.focus.z = 0;
    this.camDist = this.targetCamDist();
    this.updateContour();
    this.physics.updateCollar(this.contour);
    this.updateHoleMeshes(0);

    if (this.cb.onLevel) this.cb.onLevel(level, this.missions, this.levelIndex);
    if (this.cb.onMissions) this.cb.onMissions(this.missions, null);
    if (this.cb.onProgress) this.cb.onProgress({ tier: 1, frac: 0 });
  }

  restart() { this.loadLevel(this.levelIndex); }

  updateContour() {
    const h = this.hole;
    this.contour.set(h.x, h.z, Math.max(0.05, h.visualRadius), this.wallRadius);
  }

  updateHoleMeshes(dt) {
    const contour = this.contour;
    const contourChanged = this.meshContourRevision !== contour.revision;
    if (contourChanged) {
      updateHoleDisc(this.mask.geometry, contour, 0.005);
      updateWell(this.well.geometry, contour);
      updateWellBottom(this.wellBottom.geometry, contour);
      this.meshContourRevision = contour.revision;
    }
    if (contourChanged || this.lastMeshPulse !== this.pulse) {
      const r = contour.radius;
      const pulse = 1 + this.pulse;
      updateRimTube(this.rimInner.geometry, contour, -0.015 * r, 0.04 * r, 0.028, 0.04 * r);
      updateRimTube(this.rim.geometry, contour, 0.03 * r, 0.055 * r * pulse, 0.032, 0.045 * r * pulse);
      updateRimTube(this.rimGlow.geometry, contour, 0.03 * r, 0.16 * r * pulse, 0.024, 0.06 * r * pulse);
      this.lastMeshPulse = this.pulse;
    }
    for (const swirl of this.swirls) {
      swirl.position.x = contour.pitX;
      swirl.position.z = contour.pitZ;
      const scale = Math.max(0.01, contour.innerRadius) * 0.95;
      swirl.scale.set(scale, scale, 1);
      swirl.rotation.z += dt * 1.2 * swirl.userData.dir;
    }
  }

  worldToScreen(x, y, z) {
    _v.set(x, y, z).project(this.camera);
    return { x: (_v.x * 0.5 + 0.5) * window.innerWidth, y: (-_v.y * 0.5 + 0.5) * window.innerHeight };
  }

  update(dt) {
    const h = this.hole;
    this.time += dt;

    let ix = this.input.x, iy = this.input.y;
    const k = this.keys;
    const kx = (k['arrowright'] || k['d'] ? 1 : 0) - (k['arrowleft'] || k['a'] ? 1 : 0);
    const ky = (k['arrowdown'] || k['s'] ? 1 : 0) - (k['arrowup'] || k['w'] ? 1 : 0);
    if (kx || ky) {
      const l = Math.hypot(kx, ky); ix = kx / l; iy = ky / l; this.noteMove(1);
    }
    if (!this.physics) return;
    this.physicsTime = Math.min(this.physicsTime + dt, PHYSICS_STEP * 3);
    while (this.physicsTime >= PHYSICS_STEP) {
      this.moveHole(PHYSICS_STEP, ix, iy);
      this.updateContour();
      this.physics.step(this.contour, h.radius);
      this.physicsTime -= PHYSICS_STEP;
    }

    this.pulse *= Math.exp(-7 * dt);
    if (this.pulse < 0.001) this.pulse = 0;
    this.haloMat.opacity = 0.32 + 0.2 * Math.sin(this.time * 3.2);
    if (this.clouds) this.clouds.rotation.y += dt * 0.012;

    this.updateProps();
    this.updateSucking(dt);
    this.updateParticles(dt);
    this.updateHoleMeshes(dt);
    this.updateCamera(dt);
  }

  moveHole(dt, ix, iy) {
    const h = this.hole;
    const speed = 4.6 + h.radius * 1.15;
    const response = Math.min(1, 10 * dt);
    h.vx += (ix * speed - h.vx) * response;
    h.vz += (iy * speed - h.vz) * response;

    const freeDistance = this.wallRadius - h.radius;
    const maxDistance = this.wallRadius - Math.min(0.42, h.radius * 0.32);
    const distance = Math.hypot(h.x, h.z);
    if (distance > freeDistance) {
      const nx = h.x / distance, nz = h.z / distance;
      const compression = distance - freeDistance;
      const travel = maxDistance - freeDistance;
      const spring = 12 * compression * dt;
      h.vx -= nx * spring;
      h.vz -= nz * spring;
      const outwardSpeed = Math.max(0, h.vx * nx + h.vz * nz);
      const resistance = 2 * (compression / travel) ** 2;
      const slowed = outwardSpeed * resistance / (1 + resistance);
      h.x -= nx * slowed * dt;
      h.z -= nz * slowed * dt;
    }
    h.x += h.vx * dt;
    h.z += h.vz * dt;
    const nextDistance = Math.hypot(h.x, h.z);
    if (nextDistance > maxDistance) {
      h.x *= maxDistance / nextDistance;
      h.z *= maxDistance / nextDistance;
    }

    h.rv += (h.radius - h.visualRadius) * 120 * dt;
    h.rv *= Math.exp(-9 * dt);
    h.visualRadius += h.rv * dt;
    if (Math.abs(h.rv) < 0.001 && Math.abs(h.radius - h.visualRadius) < 0.0001) {
      h.visualRadius = h.radius;
      h.rv = 0;
    }
  }

  syncProp(p) {
    const { body, groundY, falling } = p.rigid;
    const { position, quaternion } = body;
    p.mesh.position.copy(position);
    p.mesh.quaternion.copy(quaternion);
    const up = 1 - 2 * (quaternion.x * quaternion.x + quaternion.z * quaternion.z);
    const visible = !falling && up > 0.85 && position.y > groundY - 0.12;
    if (p.shadow) {
      p.shadow.position.set(position.x, 0.012, position.z);
      p.shadow.visible = visible;
    }
    if (p.halo) {
      p.halo.position.set(position.x, 0.012, position.z);
      p.halo.visible = p.isTarget && visible;
    }
    p.syncedOnce = true;
  }

  updateProps() {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      if (this.physics.isEaten(p.rigid)) {
        const vy = Math.min(-3, p.rigid.body.velocity.y);
        this.physics.removeProp(p.rigid);
        this.detachOverlays(p);
        this.props.splice(i, 1);
        this.sucking.push({ mesh: p.mesh, age: 0, vy });
        this.onEaten(p);
      } else if (p.rigid.body.sleepState !== SLEEPING || !p.syncedOnce) {
        this.syncProp(p);
      }
    }
  }

  updateSucking(dt) {
    const { pitX, pitZ } = this.contour;
    const pull = Math.min(1, 14 * dt);
    for (let i = this.sucking.length - 1; i >= 0; i--) {
      const s = this.sucking[i];
      s.age += dt;
      const t = s.age / 0.24;
      if (t >= 1) {
        this.levelGroup.remove(s.mesh);
        this.sucking.splice(i, 1);
        continue;
      }
      s.vy -= 42 * dt;
      s.mesh.position.x += (pitX - s.mesh.position.x) * pull;
      s.mesh.position.z += (pitZ - s.mesh.position.z) * pull;
      s.mesh.position.y += s.vy * dt;
      s.mesh.rotation.y += 10 * dt;
      s.mesh.scale.setScalar(Math.max(0.02, 1 - t * t));
    }
  }

  onEaten(p) {
    const h = this.hole;
    this.eaten++;
    h.xp += p.def.xp;
    const prog = holeProgression(h.xp, this.startRadius);
    h.radius = prog.radius;
    this.pulse = 0.09;

    const m = this.missions.find((q) => q.type === p.type);
    const isTarget = !!m && m.count < m.target;
    if (isTarget) {
      m.count++;
      if (m.count >= m.target) {
        for (const q of this.props) {
          if (q.type !== p.type || !q.halo) continue;
          q.isTarget = false;
          q.halo.visible = false;
        }
      }
    }
    sound.playSwallow(isTarget);
    const scr = this.worldToScreen(h.x, 0.8, h.z);
    this.burst(isTarget ? 14 : 6, isTarget ? [0xffe066, 0xffffff, p.def.color] : [0xffffff, p.def.color], isTarget ? 6 : 4);
    if (this.cb.onSwallow) this.cb.onSwallow({ type: p.type, def: p.def, isTarget, x: scr.x, y: scr.y });
    if (isTarget && this.cb.onMissions) this.cb.onMissions(this.missions, p.type);

    if (prog.tier > h.tier) {
      h.tier = prog.tier;
      this.shake = 0.35;
      this.pulse = 0.24;
      h.rv += 2.2;
      sound.playGrow();
      this.burst(28, [0x67e8f9, 0xa5b4fc, 0xf9a8d4, 0xffffff], 7.5);
      if (this.cb.onTierUp) this.cb.onTierUp(scr.x, scr.y - 36);
    }
    if (this.cb.onProgress) this.cb.onProgress({ tier: h.tier, frac: prog.frac });

    if (!this.won && this.missions.every((q) => q.count >= q.target)) {
      this.won = true;
      setTimeout(() => {
        sound.playWin();
        this.confetti();
        if (this.cb.onWin) this.cb.onWin({ eaten: this.eaten, size: h.radius / this.startRadius, levelIndex: this.levelIndex });
      }, 800);
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6; p.mesh.rotation.y += dt * 5;
      p.life -= dt;
      p.mesh.scale.setScalar(Math.max(0.01, Math.min(1, (p.life / p.max) * 1.5)));
      if (p.life <= 0 || p.mesh.position.y < 0) { p.active = false; p.mesh.visible = false; }
    }
  }

  targetCamDist() {
    const aspect = Math.max(0.42, this.camera.aspect || 1);
    const portraitExtra = aspect < 1 ? (1 / aspect - 1) * 9.5 : 0;
    return 13.5 + this.hole.visualRadius * 6.0 + portraitExtra;
  }

  updateCamera(dt) {
    const h = this.hole;
    const base = this.targetCamDist();
    this.camDist += (base - this.camDist) * Math.min(1, 2.5 * dt);
    const fk = Math.min(1, 6 * dt);
    this.focus.x += (h.x - this.focus.x) * fk;
    this.focus.z += (h.z - this.focus.z) * fk;
    this.shake *= Math.exp(-6 * dt);
    const sx = (Math.random() - 0.5) * this.shake, sz = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(this.focus.x + sx, this.camDist * 0.86, this.focus.z + this.camDist * 0.5 + sz);
    this.camera.lookAt(this.focus.x, 0, this.focus.z - 0.6);
    this.sun.position.set(this.focus.x + 12, 24, this.focus.z - 9);
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);

    // keep shadow frustum snug around what the camera sees
    const want = Math.max(18, this.camDist * 0.85);
    if (Math.abs(want - this.shadowSize) > 0.6) {
      this.shadowSize = want;
      const sc = this.sun.shadow.camera;
      sc.left = -want; sc.right = want; sc.top = want; sc.bottom = -want;
      sc.updateProjectionMatrix();
    }
  }
}
