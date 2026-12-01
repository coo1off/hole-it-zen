import * as CANNON from 'cannon-es';

export const GROUP_GROUND = 1;
export const GROUP_PROP_GROUND = 2;
export const GROUP_PROP_HOLE = 4;
export const GROUP_HOLE_COLLAR = 8;
export const GROUP_ARENA_WALL = 16;

export const CONTOUR_POINTS = 64;
export const PIT_DEPTH = 11;
export const PHYSICS_STEP = 1 / 60;
export const SLEEPING = CANNON.Body.SLEEPING;

const COLLAR_SEGMENTS = 16;
const LEDGE_WIDTH = 5;
const LEDGE_DEPTH = 0.8;
const SHAFT_WIDTH = 0.26;
const PROPS = GROUP_PROP_GROUND | GROUP_PROP_HOLE;
const PROP_CONTACTS = PROPS | GROUP_ARENA_WALL;
const SIZE_LIMIT_SHAPE = 32;
const UP = new CANNON.Vec3(0, 1, 0);
const UNIT_X = new Float64Array(CONTOUR_POINTS);
const UNIT_Z = new Float64Array(CONTOUR_POINTS);

for (let i = 0; i < CONTOUR_POINTS; i++) {
  const angle = i * 2 * Math.PI / CONTOUR_POINTS;
  UNIT_X[i] = Math.cos(angle);
  UNIT_Z[i] = Math.sin(angle);
}

export class HoleContour {
  constructor() {
    this.x = new Float64Array(CONTOUR_POINTS);
    this.z = new Float64Array(CONTOUR_POINTS);
    this.radius = 0;
    this.revision = 0;
  }

  set(x, z, radius, wallRadius) {
    if (x === this.centerX && z === this.centerZ && radius === this.radius && wallRadius === this.wallRadius) return;
    this.centerX = x;
    this.centerZ = z;
    this.radius = radius;
    this.wallRadius = wallRadius;
    this.revision++;

    const blend = Math.min(0.24, radius * 0.16);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < CONTOUR_POINTS; i++) {
      let px = x + radius * UNIT_X[i], pz = z + radius * UNIT_Z[i];
      const distance = Math.hypot(px, pz);
      const clearance = wallRadius - distance;
      if (clearance < blend) {
        // A smooth minimum rounds the joins between the two circular arcs.
        const correction = Math.max(0, 1 - Math.abs(clearance) / blend);
        const scale = (Math.min(distance, wallRadius) - blend * correction * correction * 0.25) / distance;
        px *= scale;
        pz *= scale;
      }
      this.x[i] = px;
      this.z[i] = pz;
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minZ = Math.min(minZ, pz);
      maxZ = Math.max(maxZ, pz);
    }
    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;

    // The centroid is a stable anchor for the taper and the smaller rings inside the pit.
    let area = 0, cx = 0, cz = 0;
    for (let i = 0; i < CONTOUR_POINTS; i++) {
      const j = (i + 1) % CONTOUR_POINTS;
      const ax = this.x[i] - x, az = this.z[i] - z, bx = this.x[j] - x, bz = this.z[j] - z;
      const cross = ax * bz - az * bx;
      area += cross;
      cx += (ax + bx) * cross;
      cz += (az + bz) * cross;
    }
    this.pitX = x + cx / (3 * area);
    this.pitZ = z + cz / (3 * area);
    let clearance = Infinity;
    for (let i = 0; i < CONTOUR_POINTS; i++) {
      const j = (i + 1) % CONTOUR_POINTS;
      const dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i];
      const distance = (dx * (this.pitZ - this.z[i]) - dz * (this.pitX - this.x[i])) / Math.hypot(dx, dz);
      clearance = Math.min(clearance, distance);
    }
    this.innerRadius = clearance;
  }
}

// Cannon sorts SAP by AABB minimum. Use the same bounds for early termination
// so a long ledge or an offset prop cannot hide a later overlapping body.
class ArenaBroadphase extends CANNON.SAPBroadphase {
  autoDetectAxis() {}

  collisionPairs(world, pairsA, pairsB) {
    if (this.dirty) {
      this.sortList();
      this.dirty = false;
    }
    const bodies = this.axisList;
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i], maxX = a.aabb.upperBound.x;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (b.aabb.lowerBound.x > maxX) break;
        if (!this.needBroadphaseCollision(a, b) || !a.aabb.overlaps(b.aabb)) continue;
        pairsA.push(a);
        pairsB.push(b);
      }
    }
  }
}

function addPlane(world, y, group, mask, shapeMask = -1) {
  const plane = new CANNON.Plane();
  plane.collisionFilterMask = shapeMask;
  const body = new CANNON.Body({
    shape: plane, position: new CANNON.Vec3(0, y, 0), collisionFilterGroup: group, collisionFilterMask: mask,
  });
  body.quaternion.set(-Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4));
  body.aabbNeedsUpdate = true;
  body.updateAABB();
  world.addBody(body);
}

function addArenaWalls(world, radius) {
  const segments = 64;
  const halfLength = radius * Math.tan(Math.PI / segments);
  const depth = 0.7;
  // Tangent inner faces keep the playable opening clear along the arena arc.
  const shape = new CANNON.Box(new CANNON.Vec3(halfLength + 0.06, 10, depth));
  for (let i = 0; i < segments; i++) {
    const angle = i * 2 * Math.PI / segments;
    const nx = Math.cos(angle), nz = Math.sin(angle);
    const body = new CANNON.Body({
      shape, position: new CANNON.Vec3(nx * (radius + depth), 1, nz * (radius + depth)),
      collisionFilterGroup: GROUP_ARENA_WALL, collisionFilterMask: PROPS,
    });
    body.quaternion.setFromAxisAngle(UP, -angle - Math.PI / 2);
    body.aabbNeedsUpdate = true;
    body.updateAABB();
    world.addBody(body);
  }
}

function addCollarSegment(world) {
  const body = new CANNON.Body({
    type: CANNON.Body.KINEMATIC, collisionFilterGroup: GROUP_HOLE_COLLAR, collisionFilterMask: GROUP_PROP_HOLE,
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(1, LEDGE_DEPTH / 2, LEDGE_WIDTH / 2)),
    new CANNON.Vec3(0, -LEDGE_DEPTH / 2, LEDGE_WIDTH / 2));
  const shaftTop = -LEDGE_DEPTH + 0.02;
  body.addShape(new CANNON.Box(new CANNON.Vec3(1, (PIT_DEPTH + shaftTop) / 2, SHAFT_WIDTH / 2)),
    new CANNON.Vec3(0, (shaftTop - PIT_DEPTH) / 2, SHAFT_WIDTH / 2));
  world.addBody(body);
  return { body, nx: 0, nz: 0, edge: 0 };
}

function resizeBoxLength(shape, halfLength) {
  if (Math.abs(shape.halfExtents.x - halfLength) < 1e-8) return;
  shape.halfExtents.x = halfLength;
  shape.updateBoundingSphereRadius();
  // Stretch along x. Face normals and normalized edge directions stay the same.
  const hull = shape.convexPolyhedronRepresentation;
  for (const vertex of hull.vertices) vertex.x = Math.sign(vertex.x) * halfLength;
  hull.boundingSphereRadius = shape.boundingSphereRadius;
  hull.worldVerticesNeedsUpdate = true;
}

export class ArenaPhysics {
  constructor(wallRadius) {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -24, 0), allowSleep: true });
    this.world.broadphase = new ArenaBroadphase(this.world);
    this.world.broadphase.useBoundingBoxes = true;
    this.world.solver.iterations = 6;
    this.world.solver.tolerance = 0.001;
    Object.assign(this.world.defaultContactMaterial, {
      friction: 0.43, restitution: 0.035, contactEquationStiffness: 1e7, contactEquationRelaxation: 3,
    });
    addPlane(this.world, 0, GROUP_GROUND, GROUP_PROP_GROUND);
    // Below the rim, a second support catches catalog-locked props that could
    // otherwise slip through a narrow opening end-on. Unlocked shapes ignore it.
    addPlane(this.world, -0.48, GROUP_HOLE_COLLAR, GROUP_PROP_HOLE, SIZE_LIMIT_SHAPE);
    addArenaWalls(this.world, wallRadius);
    this.collar = [];
    for (let i = 0; i < COLLAR_SEGMENTS; i++) this.collar.push(addCollarSegment(this.world));
    this.props = [];
    this.revision = -1;
  }

  addProp(dimensions, x, z, yaw, minHole) {
    const { width, height, depth, centerX = 0, centerZ = 0, bottom = 0, cylinderRadius = 0 } = dimensions;
    const groundY = height * 0.32;
    const comY = bottom + groundY;
    const cylinderSides = 16;
    const radius = cylinderRadius / Math.cos(Math.PI / cylinderSides);
    const shape = radius
      ? new CANNON.Cylinder(radius, radius, height, cylinderSides)
      : new CANNON.Box(new CANNON.Vec3(width / 2, height / 2, depth / 2));
    const footprint = radius ? Math.PI * radius * radius : width * depth;
    const body = new CANNON.Body({
      mass: Math.max(0.08, footprint * height * 1.35),
      collisionFilterGroup: GROUP_PROP_GROUND, collisionFilterMask: PROP_CONTACTS | GROUP_GROUND,
      linearDamping: 0.12, angularDamping: 0.24, sleepSpeedLimit: 0.13, sleepTimeLimit: 0.55,
    });
    body.addShape(shape, new CANNON.Vec3(0, height / 2 - groundY, 0));
    body.quaternion.setFromAxisAngle(UP, yaw);
    body.position.set(
      x + Math.cos(yaw) * centerX + Math.sin(yaw) * centerZ,
      groundY,
      z - Math.sin(yaw) * centerX + Math.cos(yaw) * centerZ,
    );
    body.updateInertiaWorld(true);
    body.aabbNeedsUpdate = true;
    body.updateAABB();
    this.world.addBody(body);
    const prop = {
      body, comY, groundY, height, minHole, yaw, unlocked: false, falling: false, eaten: false,
      recovering: false, recoveryTime: 0, recoveryBottom: 0,
      recoveryStart: new CANNON.Quaternion(), recoveryEnd: new CANNON.Quaternion(),
      dropY: -(3 + height * 0.65),
    };
    this.props.push(prop);
    return prop;
  }

  removeProp(prop) {
    this.world.removeBody(prop.body);
    this.props.splice(this.props.indexOf(prop), 1);
  }

  updateCollar(contour) {
    if (this.revision === contour.revision && this.contour === contour) return false;
    this.revision = contour.revision;
    this.contour = contour;
    const stride = CONTOUR_POINTS / COLLAR_SEGMENTS;
    for (let i = 0; i < COLLAR_SEGMENTS; i++) {
      const segment = this.collar[i];
      const a = i * stride, b = (a + stride) % CONTOUR_POINTS;
      const dx = contour.x[b] - contour.x[a], dz = contour.z[b] - contour.z[a];
      const length = Math.hypot(dx, dz);
      const { body } = segment;
      body.position.set((contour.x[a] + contour.x[b]) * 0.5, 0, (contour.z[a] + contour.z[b]) * 0.5);
      // Local +z faces outward and local +x points back along the chord.
      body.quaternion.setFromAxisAngle(UP, Math.atan2(dz, -dx));
      const halfLength = length * 0.5 + Math.min(0.045, length * 0.09);
      resizeBoxLength(body.shapes[0], halfLength);
      resizeBoxLength(body.shapes[1], halfLength);
      body.updateBoundingRadius();
      body.aabbNeedsUpdate = true;
      segment.nx = dz / length;
      segment.nz = -dx / length;
      segment.edge = segment.nx * body.position.x + segment.nz * body.position.z;
    }
    return true;
  }

  overlapsOpening(bounds, contour, margin) {
    const { lowerBound: lo, upperBound: hi } = bounds;
    if (lo.x > contour.maxX + margin || hi.x < contour.minX - margin
        || lo.z > contour.maxZ + margin || hi.z < contour.minZ - margin) return false;
    for (const { nx, nz, edge } of this.collar) {
      const nearest = nx * (nx > 0 ? lo.x : hi.x) + nz * (nz > 0 ? lo.z : hi.z);
      if (nearest > edge + margin) return false;
    }
    return true;
  }

  setHoleLayer(body, near) {
    body.collisionFilterGroup = near ? GROUP_PROP_HOLE : GROUP_PROP_GROUND;
    body.collisionFilterMask = PROP_CONTACTS | (near ? GROUP_HOLE_COLLAR : GROUP_GROUND);
    body.wakeUp();
  }

  beginRecovery(prop, bottom) {
    const { body } = prop;
    prop.recovering = true;
    prop.recoveryTime = 0;
    prop.recoveryBottom = bottom;
    prop.recoveryStart.copy(body.quaternion);
    const { y, w } = body.quaternion;
    const length = Math.hypot(y, w);
    if (length > 1e-4) prop.recoveryEnd.set(0, y / length, 0, w / length);
    else prop.recoveryEnd.setFromAxisAngle(UP, prop.yaw);
    body.type = CANNON.Body.KINEMATIC;
    body.collisionFilterMask = 0;
    body.velocity.setZero();
    body.angularVelocity.setZero();
    body.wakeUp();
  }

  recoverProp(prop) {
    const { body } = prop;
    prop.recoveryTime += PHYSICS_STEP;
    const t = Math.min(1, prop.recoveryTime / 0.28);
    const progress = t * t * (3 - 2 * t);
    prop.recoveryStart.slerp(prop.recoveryEnd, progress, body.quaternion);
    body.updateAABB();
    // Match the lowest point of the rotating hull to the rising surface.
    body.position.y += prop.recoveryBottom * (1 - progress) + 0.005 * progress - body.aabb.lowerBound.y;
    body.aabbNeedsUpdate = true;
    if (t < 1) return;
    prop.recovering = false;
    body.type = CANNON.Body.DYNAMIC;
    body.updateInertiaWorld(true);
    this.setHoleLayer(body, false);
  }

  step(contour, nominalRadius = contour.radius) {
    const collarMoved = this.updateCollar(contour);
    for (const prop of this.props) {
      const { body } = prop;
      if (prop.recovering) {
        this.recoverProp(prop);
        continue;
      }
      if (prop.falling) continue;
      const unlocked = Math.min(nominalRadius, contour.radius) >= prop.minHole * 0.94;
      if (body.aabbNeedsUpdate) body.updateAABB();
      const near = body.collisionFilterGroup === GROUP_PROP_HOLE;
      const overlaps = this.overlapsOpening(body.aabb, contour, near ? 0.13 : 0.045);
      if (near && unlocked && overlaps
          && (body.aabb.upperBound.y < -0.04 || (body.position.y < -Math.max(0.32, prop.height * 0.32) && body.velocity.y < -0.5))) {
        prop.falling = true;
        prop.eaten = true;
        continue;
      }
      if (near && !overlaps && body.aabb.lowerBound.y < -0.045) {
        this.beginRecovery(prop, body.aabb.lowerBound.y);
        continue;
      }
      if (near !== overlaps) this.setHoleLayer(body, overlaps);
      if (overlaps && (collarMoved || unlocked !== prop.unlocked)) body.wakeUp();
      prop.unlocked = unlocked;
      body.shapes[0].collisionFilterGroup = unlocked ? 1 : SIZE_LIMIT_SHAPE | 1;
    }
    this.world.step(PHYSICS_STEP);
  }

  isEaten(prop) {
    return prop.eaten === true;
  }
}
