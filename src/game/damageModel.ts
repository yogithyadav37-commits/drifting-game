import { clamp } from './tyrePhysics';
import type { CarDamageState } from './types';

export function createInitialDamageState(): CarDamageState {
  return {
    front: 0,
    rear: 0,
    left: 0,
    right: 0,
    overall: 0,
    engineHealth: 1,
    alignmentPull: 0,
    headlightLeftBroken: false,
    headlightRightBroken: false,
    taillightDamaged: false,
    wingDetached: false,
    splitterDetached: false,
    mirrorLeftDetached: false,
    mirrorRightDetached: false,
    impactCount: 0,
    lastHitLocalX: 0,
    lastHitLocalZ: -1,
    lastHitWorldX: 0,
    lastHitWorldY: 0.6,
    lastHitWorldZ: 0,
    lastHitStrength: 0,
  };
}

export interface DamageImpactInput {
  strength: number; // 0..1 normalized collision severity
  localHitX: number; // -1 (left) .. +1 (right)
  localHitZ: number; // -1 (front) .. +1 (rear)
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface DamageApplyResult {
  wingJustDetached: boolean;
  splitterJustDetached: boolean;
  debrisCount: number;
  sparkCount: number;
}

/**
 * Applies a directional collision impact to the 4 localized chassis zones,
 * updates broken lights / detached aero parts / engine degradation / subtle alignment pull,
 * and returns visual spawn cues (detached parts, sparks, carbon shards).
 */
export function applyCarImpactDamage(
  state: CarDamageState,
  input: DamageImpactInput
): DamageApplyResult {
  const s = clamp(input.strength, 0, 1);
  if (s < 0.14) {
    return {
      wingJustDetached: false,
      splitterJustDetached: false,
      debrisCount: 0,
      sparkCount: 0,
    };
  }

  const prevWingDetached = state.wingDetached;
  const prevSplitterDetached = state.splitterDetached;

  const dirLen = Math.hypot(input.localHitX, input.localHitZ) || 1;
  const nx = input.localHitX / dirLen;
  const nz = input.localHitZ / dirLen;

  // Directional damage weights (-Z = front, +Z = rear, -X = left, +X = right)
  const frontWeight = Math.max(0, -nz);
  const rearWeight = Math.max(0, nz);
  const leftWeight = Math.max(0, -nx);
  const rightWeight = Math.max(0, nx);

  const delta = s * 0.44;
  state.front = clamp(state.front + delta * (frontWeight * 0.95 + 0.12), 0, 1);
  state.rear = clamp(state.rear + delta * (rearWeight * 0.95 + 0.1), 0, 1);
  state.left = clamp(state.left + delta * (leftWeight * 0.95 + 0.08), 0, 1);
  state.right = clamp(state.right + delta * (rightWeight * 0.95 + 0.08), 0, 1);

  state.overall = clamp(
    (state.front * 0.34 + state.rear * 0.28 + state.left * 0.19 + state.right * 0.19) * 1.15,
    0,
    1
  );

  // Heavy front impacts degrade engine health slightly (triggers dark hood steam & modest power dip)
  if (state.front > 0.35) {
    state.engineHealth = clamp(1 - (state.front - 0.3) * 0.85, 0.35, 1);
  }

  // Side slams subtly knock alignment slightly toward the hit side (clamped small so car stays fun!)
  if (leftWeight > 0.45 && s > 0.35) {
    state.alignmentPull = clamp(state.alignmentPull - s * 0.32, -1, 1);
  } else if (rightWeight > 0.45 && s > 0.35) {
    state.alignmentPull = clamp(state.alignmentPull + s * 0.32, -1, 1);
  }

  // Individual lights & aero parts fail realistically at localized thresholds
  if (state.front > 0.4 && (nx <= 0.25 || state.front > 0.68)) {
    state.headlightLeftBroken = true;
  }
  if (state.front > 0.4 && (nx >= -0.25 || state.front > 0.68)) {
    state.headlightRightBroken = true;
  }
  if (state.front > 0.72) {
    state.splitterDetached = true;
  }
  if (state.rear > 0.48) {
    state.taillightDamaged = true;
  }
  if (state.rear > 0.74) {
    state.wingDetached = true;
  }
  if (state.left > 0.56) {
    state.mirrorLeftDetached = true;
  }
  if (state.right > 0.56) {
    state.mirrorRightDetached = true;
  }

  state.impactCount += 1;
  state.lastHitLocalX = nx;
  state.lastHitLocalZ = nz;
  state.lastHitWorldX = input.worldX;
  state.lastHitWorldY = input.worldY;
  state.lastHitWorldZ = input.worldZ;
  state.lastHitStrength = s;

  return {
    wingJustDetached: !prevWingDetached && state.wingDetached,
    splitterJustDetached: !prevSplitterDetached && state.splitterDetached,
    debrisCount: Math.round(4 + s * 12),
    sparkCount: Math.round(10 + s * 22),
  };
}

export interface DamageHandlingModifiers {
  enginePowerScale: number; // 0.78..1.0
  gripScale: number; // 0.86..1.0
  alignmentSteerBiasRad: number; // -0.045..+0.045
}

/**
 * Computes subtle, realistic physics consequences of accumulated car damage
 * while keeping the car drivable until the player hits Reset/Repair.
 */
export function computeDamageHandlingModifiers(state: CarDamageState): DamageHandlingModifiers {
  const enginePowerScale = clamp(0.78 + state.engineHealth * 0.22, 0.78, 1.0);
  const gripScale = clamp(1 - state.overall * 0.14, 0.86, 1.0);
  const alignmentSteerBiasRad = clamp(state.alignmentPull * 0.045, -0.045, 0.045);

  return {
    enginePowerScale,
    gripScale,
    alignmentSteerBiasRad,
  };
}
