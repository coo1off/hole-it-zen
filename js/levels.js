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
    id: 1, name: 'Пекарня', full: 'Сладкое утро', emoji: '🍩', theme: 'bakery', arenaRadius: 13, startHoleRadius: 0.92, seed: 101,
    missions: [{ type: 'donut', count: 6 }, { type: 'coffee', count: 4 }],
    fillers: { apple: 10, cupcake: 9, cheese: 8, icecream: 8, donut: 3 },
  },
  {
    id: 2, name: 'Пикник', full: 'Уютный пикник', emoji: '🍔', theme: 'meadow', arenaRadius: 14.5, startHoleRadius: 0.92, seed: 202,
    missions: [{ type: 'burger', count: 5 }, { type: 'pizza', count: 4 }, { type: 'cake', count: 2 }],
    fillers: { apple: 9, cheese: 8, donut: 8, cupcake: 7, coffee: 6, icecream: 5 },
  },
  {
    id: 3, name: 'Город', full: 'Игрушечный город', emoji: '🚗', theme: 'town', arenaRadius: 16, startHoleRadius: 0.92, seed: 303, roadHalf: 2.8,
    missions: [{ type: 'cone', count: 6 }, { type: 'car', count: 4 }, { type: 'house', count: 2 }],
    fillers: { hydrant: 8, lamp: 8, tree: 9, bus: 4, cone: 6, car: 3, house: 2 },
  },
  {
    id: 4, name: 'Пляж', full: 'Пляжный дзен', emoji: '⛱️', theme: 'beach', arenaRadius: 15.5, startHoleRadius: 0.92, seed: 404,
    missions: [{ type: 'duck', count: 5 }, { type: 'umbrella', count: 4 }, { type: 'castle', count: 2 }],
    fillers: { ball: 11, icecream: 8, palm: 6, duck: 4, cupcake: 4 },
  },
  {
    id: 5, name: 'Мега-остров', full: 'Мега-остров', emoji: '🌟', theme: 'plaza', arenaRadius: 18, startHoleRadius: 0.95, seed: 505,
    missions: [{ type: 'donut', count: 5 }, { type: 'car', count: 4 }, { type: 'castle', count: 3 }, { type: 'house', count: 2 }],
    fillers: { apple: 10, cone: 10, duck: 8, burger: 6, tree: 8, umbrella: 4, cake: 3, cupcake: 6 },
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

/** Placement rules for the toy town: houses on lawns, cars on lanes, lamps by the curb. */
function townRules(rh) {
  const off = (x, z, m) => Math.abs(x) > rh + m && Math.abs(z) > rh + m;
  return {
    allow(type, x, z) {
      const ax = Math.abs(x), az = Math.abs(z);
      switch (type) {
        case 'house': case 'tree': return off(x, z, 0.9);
        case 'hydrant': return off(x, z, 0.5);
        case 'lamp': return (ax > rh + 0.2 && ax < rh + 0.9 && az > rh + 1.2) || (az > rh + 0.2 && az < rh + 0.9 && ax > rh + 1.2);
        case 'car': return (ax < rh - 0.9 && az > rh + 1.0) || (az < rh - 0.9 && ax > rh + 1.0);
        case 'bus': return (ax < rh - 1.2 && az > rh + 1.6) || (az < rh - 1.2 && ax > rh + 1.6);
        case 'cone': return ax < rh + 0.3 || az < rh + 0.3;
        default: return true;
      }
    },
    yaw(type, x, z) {
      const ax = Math.abs(x), az = Math.abs(z);
      if (type === 'car' || type === 'bus') {
        if (ax < az) return x > 0 ? Math.PI / 2 : -Math.PI / 2;
        return z > 0 ? Math.PI : 0;
      }
      if (type === 'house') {
        if (ax - rh < az - rh) return x > 0 ? -Math.PI / 2 : Math.PI / 2;
        return z > 0 ? Math.PI : 0;
      }
      if (type === 'lamp') {
        if (ax < az) return x > 0 ? 0 : Math.PI; // near horizontal road (small |z|)... fixed below
        return 0;
      }
      return null;
    },
  };
}

/** Deterministic clustered placement. Always spawns mission count + 1 spare. */
export function generateLevelSpawns(level) {
  const rand = mulberry32(level.seed);
  const counts = {};
  level.missions.forEach((m) => { counts[m.type] = (counts[m.type] || 0) + m.count + 1; });
  Object.entries(level.fillers).forEach(([t, c]) => { counts[t] = (counts[t] || 0) + c; });
  const rules = level.theme === 'town' ? townRules(level.roadHalf || 2.8) : null;
  const rad = (t) => ITEM_CATALOG[t].radius;
  const types = Object.keys(counts).sort((a, b) => rad(b) - rad(a));

  const placed = [];
  const spawns = [];

  const valid = (type, x, z, gap) => {
    const r = rad(type);
    if (Math.hypot(x, z) > level.arenaRadius - r - 0.5) return false;
    if (Math.hypot(x, z) < 2.6 + r * 0.4) return false;
    if (rules && !rules.allow(type, x, z)) return false;
    return placed.every((p) => Math.hypot(p.x - x, p.z - z) >= p.rad + r + gap);
  };

  const sample = (type, center, spread) => {
    const maxR = level.arenaRadius - rad(type) - 0.5;
    let gap = 0.25;
    for (let attempt = 0; attempt < 900; attempt++) {
      if (attempt > 0 && attempt % 300 === 0) gap -= 0.12;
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
      if (center && attempt === 450) break;
    }
    return null;
  };

  const commit = (type, pos) => {
    placed.push({ x: pos.x, z: pos.z, rad: rad(type) });
    let yaw = rules ? rules.yaw(type, pos.x, pos.z) : null;
    if (type === 'lamp' && rules) {
      // arm points toward the road
      const ax = Math.abs(pos.x), az = Math.abs(pos.z);
      yaw = ax < az ? (pos.x > 0 ? Math.PI : 0) : (pos.z > 0 ? Math.PI / 2 : -Math.PI / 2);
      if (ax > az) yaw = pos.z > 0 ? Math.PI / 2 : -Math.PI / 2; else yaw = pos.x > 0 ? Math.PI : 0;
    }
    if (yaw === null || yaw === undefined) yaw = rand() * Math.PI * 2;
    spawns.push({ type, x: pos.x, z: pos.z, yaw, variant: Math.floor(rand() * 4) });
  };

  for (const type of types) {
    let remaining = counts[type];
    while (remaining > 0) {
      const size = Math.min(remaining, 3 + Math.floor(rand() * 3));
      const center = sample(type, null, 0);
      for (let i = 0; i < size; i++) {
        let pos = center && i > 0 ? sample(type, center, 1.2 + size * 0.5) : center;
        if (!pos) pos = sample(type, null, 0);
        if (!pos) {
          // last resort: ignore overlaps but honor rules
          for (let k = 0; k < 400 && !pos; k++) {
            const a = rand() * Math.PI * 2;
            const rr = 3 + rand() * Math.max(0.1, level.arenaRadius - rad(type) - 3.5);
            const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
            if (!rules || rules.allow(type, x, z)) pos = { x, z };
          }
          if (!pos) pos = { x: 3.5, z: 3.5 };
        }
        commit(type, pos);
      }
      remaining -= size;
    }
  }
  return spawns;
}
