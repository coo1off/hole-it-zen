import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { createItemMesh, ITEM_CATALOG } from './models.js';
import { LEVELS, THEMES, generateLevelSpawns } from './levels.js';
import { sound } from './sound.js';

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
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();

function applyOrientation(p) {
  _q1.setFromAxisAngle(_up, p.yaw);
  _e.set(p.tx, 0, p.tz);
  _q2.setFromEuler(_e);
  p.mesh.quaternion.copy(_q2).multiply(_q1);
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
    this.templates = {};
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

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 260);

    // studio image-based lighting for glossy toy materials
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.65;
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
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    this.resize();

    this.last = performance.now();
    this.loop = (t) => {
      requestAnimationFrame(this.loop);
      const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016);
      this.last = t;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(this.loop);
  }

  initLights() {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xcfe3ff, 0.75));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 3;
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
    this.mask = new THREE.Mesh(new THREE.CircleGeometry(1, 64), maskMat);
    this.mask.rotation.x = -Math.PI / 2;
    this.mask.position.y = 0.005;
    this.mask.renderOrder = 1;
    this.scene.add(this.mask);

    const wellGeo = new THREE.CylinderGeometry(1, 0.92, 10, 56, 14, true);
    const pos = wellGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const top = new THREE.Color('#2b2f5c'), bot = new THREE.Color('#05050d'), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp((5 - pos.getY(i)) / 10, 0, 1);
      c.copy(top).lerp(bot, Math.pow(t, 0.6));
      cols.set([c.r, c.g, c.b], i * 3);
    }
    wellGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.well = new THREE.Mesh(wellGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, ...stencilInHole }));
    this.well.position.y = -5;
    this.well.renderOrder = 3;
    this.scene.add(this.well);

    this.wellBottom = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshBasicMaterial({ color: 0x05050d, ...stencilInHole }));
    this.wellBottom.rotation.x = -Math.PI / 2;
    this.wellBottom.position.y = -9.9;
    this.wellBottom.renderOrder = 3;
    this.scene.add(this.wellBottom);

    // swirling arcs inside the well for depth
    this.swirls = [];
    [[-1.0, 0.9, 0.28], [-2.2, 0.8, 0.2]].forEach(([y, r, op], i) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.07, r, 48, 1, 0, 4.4),
        new THREE.MeshBasicMaterial({ color: 0x8b92ff, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, ...stencilInHole })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.renderOrder = 3;
      m.userData.baseY = y; m.userData.dir = i % 2 ? -1 : 1;
      this.scene.add(m);
      this.swirls.push(m);
    });

    // dark inner bevel + bright rim + soft glow
    this.rimInner = new THREE.Mesh(new THREE.TorusGeometry(0.985, 0.04, 8, 72), new THREE.MeshBasicMaterial({ color: 0x1d2140 }));
    this.rimInner.rotation.x = Math.PI / 2;
    this.rimInner.position.y = 0.028;
    this.rimInner.renderOrder = 4;
    this.scene.add(this.rimInner);

    this.rim = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.055, 12, 80), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.rim.rotation.x = Math.PI / 2;
    this.rim.position.y = 0.032;
    this.rim.renderOrder = 4;
    this.scene.add(this.rim);

    this.rimGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.03, 0.16, 8, 80),
      new THREE.MeshBasicMaterial({
        color: 0xbfe9ff, transparent: true, opacity: 0.28, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      })
    );
    this.rimGlow.rotation.x = Math.PI / 2;
    this.rimGlow.position.y = 0.024;
    this.rimGlow.renderOrder = 4;
    this.scene.add(this.rimGlow);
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
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getTemplate(type, variant) {
    const key = type + ':' + variant;
    if (!this.templates[key]) this.templates[key] = createItemMesh(type, variant);
    return this.templates[key];
  }

  haloGeo(radius) {
    const key = radius.toFixed(2);
    if (!this.haloGeos[key]) this.haloGeos[key] = new THREE.RingGeometry(radius * 0.82, radius * 1.18, 40);
    return this.haloGeos[key];
  }

  clearLevel() {
    this.props.forEach((p) => {
      this.levelGroup.remove(p.mesh);
      if (p.halo) this.haloGroup.remove(p.halo);
    });
    this.props = [];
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
    this.startRadius = level.startHoleRadius;

    this.scene.background = new THREE.Color(theme.sky);
    this.scene.fog = new THREE.Fog(theme.sky, 50, 130);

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
      new THREE.MeshStandardMaterial({ color: theme.skirt, roughness: 0.8, side: THREE.DoubleSide })
    );
    skirt.position.y = -0.4;
    skirt.renderOrder = 2;
    this.levelGroup.add(skirt);

    const water = new THREE.Mesh(
      new THREE.RingGeometry(R * 0.9, 170, 80),
      new THREE.MeshStandardMaterial({ color: theme.water, roughness: 0.3, metalness: 0.1 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.9;
    water.renderOrder = 2;
    this.levelGroup.add(water);

    this.buildClouds(R, theme);

    const missionTypes = new Set(level.missions.map((m) => m.type));
    generateLevelSpawns(level).forEach((s) => {
      const def = ITEM_CATALOG[s.type];
      const mesh = this.getTemplate(s.type, s.variant).clone(true);
      mesh.position.set(s.x, 0, s.z);
      this.levelGroup.add(mesh);
      let shadow = null;
      mesh.traverse((n) => { if (n.userData && n.userData.isContactShadow) shadow = n; });
      const p = {
        type: s.type, def, mesh, shadow, halo: null, x: s.x, z: s.z, y: 0, vy: 0, yaw: s.yaw, tx: 0, tz: 0,
        radius: def.radius, minHole: def.minHole || def.radius * 1.15, state: 'idle', wob: Math.random() * 6, tip: 0,
        spinX: (Math.random() - 0.5) * 6, spinY: (Math.random() - 0.5) * 4, spinZ: (Math.random() - 0.5) * 6,
      };
      if (missionTypes.has(s.type)) {
        const halo = new THREE.Mesh(this.haloGeo(def.radius), this.haloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.position.set(s.x, 0.014, s.z);
        halo.renderOrder = 4;
        this.haloGroup.add(halo);
        p.halo = halo;
      }
      applyOrientation(p);
      this.props.push(p);
    });

    this.missions = level.missions.map((m) => ({ type: m.type, target: m.count, count: 0 }));

    Object.assign(this.hole, {
      x: 0, z: 0, vx: 0, vz: 0, radius: level.startHoleRadius, visualRadius: level.startHoleRadius * 0.5, rv: 0, xp: 0, tier: 1,
    });
    this.focus.x = 0; this.focus.z = 0;
    this.camDist = 15;
    this.updateHoleMeshes();

    if (this.cb.onLevel) this.cb.onLevel(level, this.missions, this.levelIndex);
    if (this.cb.onMissions) this.cb.onMissions(this.missions, null);
    if (this.cb.onProgress) this.cb.onProgress({ tier: 1, frac: 0 });
  }

  restart() { this.loadLevel(this.levelIndex); }

  updateHoleMeshes() {
    const h = this.hole;
    const r = Math.max(0.05, h.visualRadius);
    this.mask.position.x = this.well.position.x = this.wellBottom.position.x = h.x;
    this.mask.position.z = this.well.position.z = this.wellBottom.position.z = h.z;
    this.mask.scale.set(r, r, 1);
    this.well.scale.set(r, 1, r);
    this.wellBottom.scale.set(r, r, 1);
    const rr = r * (1 + this.pulse);
    [this.rim, this.rimGlow, this.rimInner].forEach((m, i) => {
      m.position.x = h.x; m.position.z = h.z;
      m.scale.set(rr, rr, rr);
    });
    this.swirls.forEach((s) => {
      s.position.x = h.x; s.position.z = h.z;
      s.scale.set(r, r, 1);
      s.rotation.z += 0.02 * s.userData.dir;
    });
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
    const speed = 4.6 + h.radius * 1.15;
    const f = Math.min(1, 10 * dt);
    h.vx += (ix * speed - h.vx) * f;
    h.vz += (iy * speed - h.vz) * f;
    h.x += h.vx * dt; h.z += h.vz * dt;
    const maxD = this.arenaRadius - h.radius * 0.85;
    const d = Math.hypot(h.x, h.z);
    if (d > maxD) { h.x *= maxD / d; h.z *= maxD / d; }

    h.rv += (h.radius - h.visualRadius) * 120 * dt;
    h.rv *= Math.exp(-9 * dt);
    h.visualRadius += h.rv * dt;
    this.pulse *= Math.exp(-7 * dt);

    this.haloMat.opacity = 0.32 + 0.2 * Math.sin(this.time * 3.2);
    if (this.clouds) this.clouds.rotation.y += dt * 0.012;

    this.updateProps(dt);
    this.updateParticles(dt);
    this.updateHoleMeshes();
    this.updateCamera(dt);
  }

  updateProps(dt) {
    const h = this.hole;
    const R = h.visualRadius;
    const broad = R + 3.2;
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      if (p.state === 'idle') {
        const dx = h.x - p.x, dz = h.z - p.z;
        // Fast broadphase skip for far props (keeps 220+ items silky 60fps on iPhone)
        if (Math.abs(dx) > broad || Math.abs(dz) > broad) {
          if (p.tip > 0 || Math.abs(p.tx) > 0.002 || Math.abs(p.tz) > 0.002) {
            p.tip = Math.max(0, p.tip - dt * 3);
            p.tx *= Math.exp(-8 * dt); p.tz *= Math.exp(-8 * dt);
            applyOrientation(p);
          }
          continue;
        }
        const d = Math.hypot(dx, dz) || 1e-4;
        const nx = dx / d, nz = dz / d;
        const req = p.minHole;

        // STRICT SIZE GATE:
        // 1) h.radius < req * 0.94 => IMPOSSIBLE to swallow (heavy bump/wobble only)
        // 2) req * 0.94 <= h.radius < req * 1.12 => REALISTIC TIPPING (must center & tilt it in!)
        // 3) h.radius >= req * 1.12 => smooth suction
        if (h.radius >= req * 1.12 && d < R * 1.14) {
          const pull = 1 - d / (R * 1.14);
          const kk = Math.min(1, (2.4 + pull * 8.5) * dt);
          p.x += dx * kk * 0.62; p.z += dz * kk * 0.62;
          const a = pull * 0.72;
          p.tx += (nz * a - p.tx) * Math.min(1, 10 * dt);
          p.tz += (-nx * a - p.tz) * Math.min(1, 10 * dt);
          if (p.halo) p.halo.position.set(p.x, 0.014, p.z);
          if (d < R * 0.76) {
            p.state = 'falling';
            p.vy = -1.2;
            if (p.shadow) p.shadow.visible = false;
            if (p.halo) p.halo.visible = false;
          }
        } else if (h.radius >= req * 0.94 && d < R * 1.05) {
          // Borderline tipping physics: leans toward the pit and drops once tipped past threshold
          const centerFactor = THREE.MathUtils.clamp(1 - d / (R * 0.95), 0, 1);
          p.tip = Math.min(1.2, p.tip + (0.65 + centerFactor * 2.8) * dt);
          const kk = Math.min(1, (0.8 + centerFactor * 3.0) * dt);
          p.x += dx * kk * 0.35; p.z += dz * kk * 0.35;
          const tiltAngle = Math.min(0.85, 0.22 + p.tip * 0.55);
          p.tx += (nz * tiltAngle - p.tx) * Math.min(1, 9 * dt);
          p.tz += (-nx * tiltAngle - p.tz) * Math.min(1, 9 * dt);
          if (p.halo) p.halo.position.set(p.x, 0.014, p.z);
          if (p.tip >= 1.0 && d < R * 0.66) {
            p.state = 'falling';
            p.vy = -0.8;
            if (p.shadow) p.shadow.visible = false;
            if (p.halo) p.halo.visible = false;
          }
        } else if (h.radius < req * 0.94 && d < R + p.radius * 0.45) {
          // Strictly too large: heavy wobble on the edge, never falls in
          p.tip = Math.max(0, p.tip - dt * 4);
          p.wob += dt * 16;
          p.tx += (Math.sin(p.wob) * 0.055 - p.tx) * Math.min(1, 12 * dt);
          p.tz += (Math.cos(p.wob * 1.1) * 0.055 - p.tz) * Math.min(1, 12 * dt);
        } else {
          p.tip = Math.max(0, p.tip - dt * 3.5);
          p.tx += (0 - p.tx) * Math.min(1, 8 * dt);
          p.tz += (0 - p.tz) * Math.min(1, 8 * dt);
        }
        p.mesh.position.set(p.x, 0, p.z);
        applyOrientation(p);
      } else if (p.state === 'falling') {
        p.vy -= 30 * dt;
        p.y += p.vy * dt;
        const kk = Math.min(1, 7.5 * dt);
        p.x += (h.x - p.x) * kk; p.z += (h.z - p.z) * kk;
        p.tx += p.spinX * dt; p.tz += p.spinZ * dt; p.yaw += p.spinY * dt;
        const dropLimit = -(3.2 + p.def.height * 0.7);
        if (p.y < dropLimit * 0.55) {
          const s = Math.max(0.05, 1 - (dropLimit * 0.55 - p.y) / (Math.abs(dropLimit) * 0.55));
          p.mesh.scale.setScalar(s);
        }
        p.mesh.position.set(p.x, p.y, p.z);
        applyOrientation(p);
        if (p.y < dropLimit) {
          this.levelGroup.remove(p.mesh);
          if (p.halo) this.haloGroup.remove(p.halo);
          this.props.splice(i, 1);
          this.onEaten(p);
        }
      }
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
      if (m.count >= m.target) this.props.forEach((q) => { if (q.type === p.type && q.halo) q.halo.visible = false; });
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

  updateCamera(dt) {
    const h = this.hole;
    const aspect = this.camera.aspect;
    const base = 11 + h.visualRadius * 5.2 + (aspect < 1 ? (1 - aspect) * 7 : 0);
    this.camDist += (base - this.camDist) * Math.min(1, 2.5 * dt);
    const fk = Math.min(1, 6 * dt);
    this.focus.x += (h.x - this.focus.x) * fk;
    this.focus.z += (h.z - this.focus.z) * fk;
    this.shake *= Math.exp(-6 * dt);
    const sx = (Math.random() - 0.5) * this.shake, sz = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(this.focus.x + sx, this.camDist * 0.84, this.focus.z + this.camDist * 0.55 + sz);
    this.camera.lookAt(this.focus.x, 0, this.focus.z);
    this.sun.position.set(this.focus.x + 9, 18, this.focus.z + 7);
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);

    // keep shadow frustum snug around what the camera sees
    const want = Math.max(14, this.camDist * 0.8);
    if (Math.abs(want - this.shadowSize) > 0.6) {
      this.shadowSize = want;
      const sc = this.sun.shadow.camera;
      sc.left = -want; sc.right = want; sc.top = want; sc.bottom = -want;
      sc.updateProjectionMatrix();
    }
  }
}
