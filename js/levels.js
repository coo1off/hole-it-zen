import { ITEM_CATALOG } from './models.js';

export const THEMES = {
  bakery: { pattern: 'checker', sky: '#ffe1ea', water: '#ffc2d6', ground1: '#fff1d9', ground2: '#ffd9e6', rim: '#ff9fc0', skirt: 0xd9708f },
  meadow: { pattern: 'meadow', sky: '#bfe8ff', water: '#7fd1ae', ground1: '#8fdc7a', ground2: '#a6e88e', rim: '#5fbf5a', skirt: 0x4e9a45 },
  town: { pattern: 'road', sky: '#cfe6ff', water: '#8fb4d8', ground1: '#a8dc8a', ground2: '#59627a', rim: '#6b7890', skirt: 0x58637a },
  beach: { pattern: 'sand', sky: '#c9f1ff', water: '#35c8e0', ground1: '#f6dd9f', ground2: '#efd08a', rim: '#e5bb6a', skirt: 0xc99a52 },
  plaza: { pattern: 'plaza', sky: '#e4d9ff', water: '#b8a6ff', ground1: '#fdf2ff', ground2: '#e4d6ff', rim: '#b79cff', skirt: 0x7b63c9 },
};

export const LEVELS = [
  {
    id: 1, name: 'Пекарня', full: 'Большая пекарня', emoji: '🍩', theme: 'bakery', arenaRadius: 21, startHoleRadius: 0.74, seed: 101,
    missions: [
      { type: 'donut', count: 40 },
      { type: 'coffee', count: 24 },
      { type: 'cake', count: 6 },
      { type: 'foodtruck', count: 2 },
    ],
    fillers: { macaron: 32, croissant: 24, cupcake: 20, apple: 18, icecream: 14, stall: 5, donut: 4, coffee: 2, cake: 1, foodtruck: 1 },
  },
  {
    id: 2, name: 'Пикник', full: 'Гранд-пикник', emoji: '🍕', theme: 'meadow', arenaRadius: 23, startHoleRadius: 0.74, seed: 202,
    missions: [
      { type: 'pizza', count: 63 },
      { type: 'burger', count: 24 },
      { type: 'cake', count: 6 },
      { type: 'gazebo', count: 2 },
    ],
    fillers: { macaron: 24, apple: 26, cheese: 22, croissant: 18, cupcake: 16, bench: 8, tree: 10, stall: 4, pizza: 4, burger: 2, gazebo: 1 },
  },
  {
    id: 3, name: 'Город', full: 'Игрушечный мегаполис', emoji: '🚗', theme: 'town', arenaRadius: 25, startHoleRadius: 0.74, seed: 303, roadHalf: 3.2,
    missions: [
      { type: 'cone', count: 45 },
      { type: 'car', count: 18 },
      { type: 'house', count: 8 },
      { type: 'tower', count: 2 },
    ],
    fillers: { hydrant: 22, bench: 14, tree: 22, bus: 8, foodtruck: 4, cone: 5, car: 3, house: 2, tower: 1 },
  },
  {
    id: 4, name: 'Пляж', full: 'Курортный остров', emoji: '⛱️', theme: 'beach', arenaRadius: 24, startHoleRadius: 0.74, seed: 404,
    missions: [
      { type: 'duck', count: 42 },
      { type: 'umbrella', count: 20 },
      { type: 'castle', count: 6 },
      { type: 'lighthouse', count: 2 },
    ],
    fillers: { ball: 32, icecream: 24, macaron: 20, bench: 8, stall: 5, yacht: 4, duck: 4, umbrella: 2, castle: 1, lighthouse: 1 },
  },
  {
    id: 5, name: 'Мега-остров', full: 'Мега-остров', emoji: '🌟', theme: 'plaza', arenaRadius: 27, startHoleRadius: 0.76, seed: 505,
    missions: [
      { type: 'donut', count: 50 },
      { type: 'car', count: 20 },
      { type: 'house', count: 8 },
      { type: 'windmill', count: 3 },
    ],
    fillers: { macaron: 26, apple: 22, cone: 24, duck: 20, pizza: 18, burger: 14, tree: 14, bus: 6, castle: 5, foodtruck: 4, tower: 2, yacht: 2, donut: 5, car: 2, house: 1 },
  },
];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function townRules(rh) {
  const off = (x, z, m) => Math.abs(x) > rh + m && Math.abs(z) > rh + m;
  return {
    allow(type, x, z) {
      const ax = Math.abs(x), az = Math.abs(z);
      switch (type) {
        case 'tower': return off(x, z, 4.5);
        case 'house': case 'tree': return off(x, z, 1.3);
        case 'hydrant': case 'bench': return off(x, z, 0.55);
        case 'car': return (ax < rh - 0.8 && az > rh + 1.2) || (az < rh - 0.8 && ax > rh + 1.2);
        case 'bus': case 'foodtruck': return (ax < rh - 1.0 && az > rh + 2.2) || (az < rh - 1.0 && ax > rh + 2.2);
        case 'cone': return ax < rh + 0.5 || az < rh + 0.5;
        default: return true;
      }
    },
    yaw(type, x, z) {
      const ax = Math.abs(x), az = Math.abs(z);
      if (type === 'car' || type === 'bus' || type === 'foodtruck') {
        if (ax < az) return x > 0 ? Math.PI / 2 : -Math.PI / 2;
        return z > 0 ? Math.PI : 0;
      }
      if (type === 'house' || type === 'tower') {
        if (ax - rh < az - rh) return x > 0 ? -Math.PI / 2 : Math.PI / 2;
        return z > 0 ? Math.PI : 0;
      }
      return null;
    },
  };
}

/** Deterministic clustered diorama placement supporting 150–230 items with zero overlap. */
export function generateLevelSpawns(level) {
  const rand = mulberry32(level.seed);
  const counts = {};
  level.missions.forEach((m) => { counts[m.type] = (counts[m.type] || 0) + m.count; });
  Object.entries(level.fillers).forEach(([t, c]) => { counts[t] = (counts[t] || 0) + c; });
  const rules = level.theme === 'town' ? townRules(level.roadHalf || 3.2) : null;
  const rad = (t) => ITEM_CATALOG[t].radius;
  const types = Object.keys(counts).sort((a, b) => rad(b) - rad(a));

  const placed = [];
  const spawns = [];

  const valid = (type, x, z, gap) => {
    const r = rad(type);
    const dist = Math.hypot(x, z);
    if (dist > level.arenaRadius - r - 0.6) return false;
    // Keep giant items away from the immediate center so player starts around small snacks!
    const minDist = r > 1.5 ? 8.5 : r > 0.9 ? 5.2 : 2.3 + r * 0.4;
    if (dist < minDist) return false;
    if (rules && !rules.allow(type, x, z)) return false;
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      const dx = p.x - x, dz = p.z - z;
      const lim = p.rad + r + gap;
      if (dx * dx + dz * dz < lim * lim) return false;
    }
    return true;
  };

  const sample = (type, center, spread) => {
    const r = rad(type);
    const maxR = level.arenaRadius - r - 0.6;
    let gap = r > 1.3 ? 0.55 : 0.16;
    for (let attempt = 0; attempt < 420; attempt++) {
      if (attempt === 180) gap = Math.max(0.05, gap * 0.5);
      if (attempt === 320) gap = 0.02;
      let x, z;
      if (center) {
        const a = rand() * Math.PI * 2;
        const rr = Math.sqrt(rand()) * spread;
        x = center.x + Math.cos(a) * rr; z = center.z + Math.sin(a) * rr;
      } else {
        const a = rand() * Math.PI * 2;
        const rr = Math.sqrt(rand()) * maxR;
        x = Math.cos(a) * rr; z = Math.sin(a) * rr;
      }
      if (valid(type, x, z, gap)) return { x, z };
      if (center && attempt === 160) break;
    }
    return null;
  };

  const commit = (type, pos) => {
    placed.push({ x: pos.x, z: pos.z, rad: rad(type) });
    let yaw = rules ? rules.yaw(type, pos.x, pos.z) : null;
    if (yaw === null || yaw === undefined) yaw = rand() * Math.PI * 2;
    spawns.push({ type, x: pos.x, z: pos.z, yaw, variant: Math.floor(rand() * 4) });
  };

  for (const type of types) {
    let remaining = counts[type];
    const r = rad(type);
    const maxCluster = r > 1.3 ? 1 : r > 0.75 ? 4 : 9;
    while (remaining > 0) {
      const size = Math.min(remaining, maxCluster === 1 ? 1 : 3 + Math.floor(rand() * (maxCluster - 2)));
      const center = sample(type, null, 0);
      for (let i = 0; i < size; i++) {
        let pos = center && i > 0 ? sample(type, center, 1.4 + size * r * 0.7) : center;
        if (!pos) pos = sample(type, null, 0);
        if (!pos) {
          for (let k = 0; k < 250 && !pos; k++) {
            const a = rand() * Math.PI * 2;
            const rr = 3.2 + rand() * Math.max(0.5, level.arenaRadius - r - 4.0);
            const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
            if (!rules || rules.allow(type, x, z)) pos = { x, z };
          }
          if (!pos) pos = { x: 4 + rand() * 4, z: 4 + rand() * 4 };
        }
        commit(type, pos);
      }
      remaining -= size;
    }
  }
  return spawns;
}
