import * as THREE from 'three';
import type { SoldierRig } from './models';
import { walkableHeightAt, WorldCollisionData } from './terrain';

export interface VerletNode {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  radius: number;
}

export interface VerletConstraint {
  a: number;
  b: number;
  restLen: number;
}

export interface SoldierRagdoll {
  // 0: pelvis, 1: chest, 2: head, 3: lHand, 4: rHand, 5: lFoot, 6: rFoot
  nodes: VerletNode[];
  constraints: VerletConstraint[];
  baseYaw: number;
  timer: number;
  active: boolean;
}

export interface DynamicDebris {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  radius: number;
  life: number;
  maxLife: number;
}

const _tmpDelta = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _upVec = new THREE.Vector3(0, 1, 0);
const _lookTarget = new THREE.Vector3();

export function resolveSphereWorld(
  pos: THREE.Vector3,
  vel: THREE.Vector3 | null,
  radius: number,
  restitution: number,
  collisions: WorldCollisionData
): boolean {
  let bounced = false;
  const floor = walkableHeightAt(pos.x, pos.z, pos.y + 0.35, collisions);
  if (pos.y <= floor.y + radius) {
    pos.y = floor.y + radius;
    if (vel && vel.y < 0) {
      vel.y = Math.abs(vel.y) * restitution;
      vel.x *= 0.68;
      vel.z *= 0.68;
    }
    bounced = true;
  }

  for (let i = 0; i < collisions.boxes.length; i++) {
    const b = collisions.boxes[i];
    if (b.maxY <= -99) continue;
    const minY = b.minY ?? -10;
    if (pos.y - radius > b.maxY || pos.y + radius < minY) continue;

    const cx = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
    const cy = THREE.MathUtils.clamp(pos.y, minY, b.maxY);
    const cz = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);

    const dx = pos.x - cx;
    const dy = pos.y - cy;
    const dz = pos.z - cz;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq < radius * radius) {
      if (dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const ny = dy / d;
        const nz = dz / d;
        const push = radius - d;
        pos.x += nx * push;
        pos.y += ny * push;
        pos.z += nz * push;
        if (vel) {
          const vn = vel.x * nx + vel.y * ny + vel.z * nz;
          if (vn < 0) {
            vel.x -= (1 + restitution) * vn * nx;
            vel.y -= (1 + restitution) * vn * ny;
            vel.z -= (1 + restitution) * vn * nz;
          }
        }
        bounced = true;
      } else {
        pos.y = b.maxY + radius;
        if (vel && vel.y < 0) vel.y = Math.abs(vel.y) * restitution;
        bounced = true;
      }
    }
  }

  return bounced;
}

export function createSoldierRagdoll(
  rootPos: THREE.Vector3,
  yaw: number,
  impulse: THREE.Vector3,
  isHeadshot = false
): SoldierRagdoll {
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);

  const makeNode = (ox: number, oy: number, oz: number, radius: number, impulseScale: number): VerletNode => {
    const wx = rootPos.x + rightX * ox + fwdX * oz;
    const wy = rootPos.y + oy;
    const wz = rootPos.z + rightZ * ox + fwdZ * oz;
    const p = new THREE.Vector3(wx, wy, wz);
    const prev = p.clone().addScaledVector(impulse, -0.016 * impulseScale);
    return { pos: p, prev, radius };
  };

  const nodes: VerletNode[] = [
    makeNode(0, 0.92, 0, 0.16, 0.75), // 0: pelvis
    makeNode(0, 1.38, 0.02, 0.19, isHeadshot ? 0.95 : 1.15), // 1: chest
    makeNode(0, 1.72, 0.04, 0.13, isHeadshot ? 1.45 : 1.05), // 2: head
    makeNode(-0.28, 1.24, 0.18, 0.1, 0.95), // 3: lHand
    makeNode(0.28, 1.24, 0.22, 0.1, 0.95), // 4: rHand
    makeNode(-0.13, 0.14, -0.04, 0.11, 0.2), // 5: lFoot
    makeNode(0.13, 0.14, 0.06, 0.11, 0.2), // 6: rFoot
  ];

  const link = (a: number, b: number, restLen: number): VerletConstraint => ({ a, b, restLen });
  const constraints: VerletConstraint[] = [
    link(0, 1, 0.48),
    link(1, 2, 0.35),
    link(0, 2, 0.82),
    link(1, 3, 0.44),
    link(1, 4, 0.44),
    link(0, 5, 0.84),
    link(0, 6, 0.84),
    link(5, 6, 0.34),
    link(3, 4, 0.56),
  ];

  return {
    nodes,
    constraints,
    baseYaw: yaw,
    timer: 0,
    active: true,
  };
}

export function stepSoldierRagdoll(
  ragdoll: SoldierRagdoll,
  dt: number,
  collisions: WorldCollisionData
): void {
  if (!ragdoll.active) return;
  ragdoll.timer += dt;
  if (ragdoll.timer > 2.8) {
    ragdoll.active = false;
    return;
  }

  const stepDt = Math.min(0.033, dt);
  const damping = ragdoll.timer > 1.4 ? 0.9 : 0.97;
  const gravity = -22.0 * stepDt * stepDt;

  for (let i = 0; i < ragdoll.nodes.length; i++) {
    const n = ragdoll.nodes[i];
    const vx = (n.pos.x - n.prev.x) * damping;
    const vy = (n.pos.y - n.prev.y) * damping;
    const vz = (n.pos.z - n.prev.z) * damping;
    n.prev.copy(n.pos);
    n.pos.x += vx;
    n.pos.y += vy + gravity;
    n.pos.z += vz;
  }

  for (let iter = 0; iter < 4; iter++) {
    for (let c = 0; c < ragdoll.constraints.length; c++) {
      const con = ragdoll.constraints[c];
      const na = ragdoll.nodes[con.a];
      const nb = ragdoll.nodes[con.b];
      _tmpDelta.subVectors(nb.pos, na.pos);
      const dist = _tmpDelta.length() || 0.001;
      const diff = (dist - con.restLen) / dist;
      na.pos.addScaledVector(_tmpDelta, diff * 0.5);
      nb.pos.addScaledVector(_tmpDelta, -diff * 0.5);
    }

    for (let i = 0; i < ragdoll.nodes.length; i++) {
      const n = ragdoll.nodes[i];
      const floor = walkableHeightAt(n.pos.x, n.pos.z, n.pos.y + 0.3, collisions);
      if (n.pos.y < floor.y + n.radius) {
        n.pos.y = floor.y + n.radius;
        n.prev.x = THREE.MathUtils.lerp(n.prev.x, n.pos.x, 0.35);
        n.prev.z = THREE.MathUtils.lerp(n.prev.z, n.pos.z, 0.35);
      }
      resolveSphereWorld(n.pos, null, n.radius, 0.1, collisions);
    }
  }
}

export function syncRagdollToRig(ragdoll: SoldierRagdoll, rig: SoldierRig): void {
  const pelvis = ragdoll.nodes[0].pos;
  const chest = ragdoll.nodes[1].pos;
  const head = ragdoll.nodes[2].pos;
  const lHand = ragdoll.nodes[3].pos;
  const rHand = ragdoll.nodes[4].pos;
  const lFoot = ragdoll.nodes[5].pos;
  const rFoot = ragdoll.nodes[6].pos;

  rig.root.position.copy(pelvis);
  rig.torso.position.set(0, 0, 0);

  _tmpDir.subVectors(chest, pelvis).normalize();
  rig.root.quaternion.setFromUnitVectors(_upVec, _tmpDir);
  rig.root.rotateOnAxis(_upVec, ragdoll.baseYaw);

  _invQuat.copy(rig.root.quaternion).invert();

  _localDir.subVectors(head, chest).applyQuaternion(_invQuat).normalize();
  rig.head.rotation.x = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(-_localDir.z, -0.8, 0.8)), -0.7, 0.7);
  rig.head.rotation.z = THREE.MathUtils.clamp(_localDir.x * 0.7, -0.5, 0.5);

  const aimLimb = (
    limb: THREE.Group,
    subJoint: THREE.Group,
    pivotOffset: THREE.Vector3,
    targetWorld: THREE.Vector3,
    isLeg: boolean
  ) => {
    _lookTarget.copy(targetWorld).sub(pelvis).applyQuaternion(_invQuat).sub(pivotOffset);
    const len = _lookTarget.length() || 0.1;
    const nx = _lookTarget.x / len;
    const ny = _lookTarget.y / len;
    const nz = _lookTarget.z / len;
    if (isLeg) {
      limb.position.set(pivotOffset.x, 0.02, 0);
      limb.rotation.x = Math.atan2(nz, -ny);
      limb.rotation.z = Math.atan2(nx, -ny) * 0.6;
      subJoint.rotation.x = 0.35;
    } else {
      limb.rotation.x = Math.atan2(-nz, ny) - 0.5;
      limb.rotation.z = nx * 0.75;
      subJoint.rotation.x = 0.28;
    }
  };

  aimLimb(rig.leftArm, rig.leftElbow, new THREE.Vector3(-0.25, 0.52, 0), lHand, false);
  aimLimb(rig.rightArm, rig.rightElbow, new THREE.Vector3(0.25, 0.52, 0), rHand, false);
  aimLimb(rig.leftLeg, rig.leftKnee, new THREE.Vector3(-0.11, 0, 0), lFoot, true);
  aimLimb(rig.rightLeg, rig.rightKnee, new THREE.Vector3(0.11, 0, 0), rFoot, true);
}
