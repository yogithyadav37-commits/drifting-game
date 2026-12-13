import type { DestructiblePropKind, DriftScoreState } from './types';

export const DRIFT_CONFIG = {
  minSlipAngleDeg: 10, // angle needed to START a drift
  sustainSlipAngleDeg: 5.5, // hysteresis floor while ALREADY drifting (never drops when releasing steer!)
  minSpeedKmh: 16, // speed needed to START a drift
  sustainSpeedKmh: 10, // speed floor while ALREADY drifting
  graceWindowSec: 2.5, // generous grace window for straightening out or S-curve transitions
  basePointsPerSec: 165,
  wallImpactResetThreshold: 0.25,
  maxCombo: 5,
  comboTierThresholdsSec: [0, 2.0, 4.8, 8.2, 12.2],
};

export function createInitialDriftState(): DriftScoreState {
  return {
    isDrifting: false,
    currentScore: 0,
    totalScore: 0,
    bestSingleDrift: 0,
    comboMultiplier: 1,
    comboProgress: 0,
    driftDurationSec: 0,
    graceTimerSec: 0,
    slipAngleDeg: 0,
    lastEvent: 'none',
    lastEventPoints: 0,
    lastEventTimerSec: 0,
    driftZoneMultiplier: 1,
    activeZoneTag: 'none',
    bonusCalloutText: '',
    bonusCalloutTimerSec: 0,
  };
}

const PROP_SMASH_POINTS: Record<DestructiblePropKind, { pts: number; label: string }> = {
  cone: { pts: 200, label: 'CONE SMASH' },
  bollard: { pts: 200, label: 'BOLLARD SMASH' },
  barrel: { pts: 350, label: 'BARREL SMASH' },
  tyre_stack: { pts: 500, label: 'TYRE SMASH' },
};

/**
 * Awards bonus points when smashing a destructible map prop.
 * Adds directly to the active drift chain (multiplied by combo!) or straight to totalScore if cruising.
 */
export function awardPropSmashBonus(
  state: DriftScoreState,
  kind: DestructiblePropKind
): number {
  const meta = PROP_SMASH_POINTS[kind];
  const bonus = meta.pts * Math.max(1, state.comboMultiplier);
  if (state.isDrifting) {
    state.currentScore += bonus;
    state.graceTimerSec = Math.max(state.graceTimerSec, DRIFT_CONFIG.graceWindowSec * 0.75);
  } else {
    state.totalScore += bonus;
  }
  state.bonusCalloutText = `${meta.label} +${bonus.toLocaleString()}`;
  state.bonusCalloutTimerSec = 1.45;
  return bonus;
}

export interface DriftStepInput {
  dt: number;
  speedKmh: number;
  slipAngleDeg: number; // absolute or signed slip angle in degrees
  groundedWheels: number;
  wallImpactStrength: number; // 0..1+ normalized collision impact
  inClippingZone: boolean;
  inUnderpassZone?: boolean;
  isAirborne?: boolean;
}

/**
 * Pure deterministic drift scoring state machine.
 * - Scores active slides from angle, speed, clipping-zone (1.5x) & container underpass (2.0x) bonuses.
 * - Uses angle & speed hysteresis + generous grace window so NOT turning / releasing steer mid-drift
 *   NEVER zeroes your points: it keeps scoring while sliding and BANKS every earned point on clean exit!
 * - Only genuine wall hits cancel unbanked points and reset combo to 1x.
 */
export function stepDriftScoring(state: DriftScoreState, input: DriftStepInput): DriftScoreState {
  const {
    dt,
    speedKmh,
    groundedWheels,
    wallImpactStrength,
    inClippingZone,
    inUnderpassZone = false,
    isAirborne = false,
  } = input;
  const absAngle = Math.abs(input.slipAngleDeg);

  state.slipAngleDeg = input.slipAngleDeg;
  if (inUnderpassZone) {
    state.driftZoneMultiplier = 2.0;
    state.activeZoneTag = 'underpass';
  } else if (isAirborne) {
    state.driftZoneMultiplier = 1.5;
    state.activeZoneTag = 'airtime';
  } else if (inClippingZone) {
    state.driftZoneMultiplier = 1.5;
    state.activeZoneTag = 'clipping';
  } else {
    state.driftZoneMultiplier = 1.0;
    state.activeZoneTag = 'none';
  }

  if (state.lastEventTimerSec > 0) {
    state.lastEventTimerSec = Math.max(0, state.lastEventTimerSec - dt);
    if (state.lastEventTimerSec === 0) {
      state.lastEvent = 'none';
      state.lastEventPoints = 0;
    }
  }

  if (state.bonusCalloutTimerSec > 0) {
    state.bonusCalloutTimerSec = Math.max(0, state.bonusCalloutTimerSec - dt);
    if (state.bonusCalloutTimerSec === 0) {
      state.bonusCalloutText = '';
    }
  }

  // Only real wall collisions cancel unbanked drift & reset combo to 1x
  if (wallImpactStrength >= DRIFT_CONFIG.wallImpactResetThreshold) {
    if (state.currentScore > 0 || state.isDrifting || state.comboMultiplier > 1) {
      state.lastEvent = 'wall_hit';
      state.lastEventPoints = Math.round(state.currentScore);
      state.lastEventTimerSec = 1.6;
    }
    state.isDrifting = false;
    state.currentScore = 0;
    state.comboMultiplier = 1;
    state.comboProgress = 0;
    state.driftDurationSec = 0;
    state.graceTimerSec = 0;
    return state;
  }

  // Stunt jump airtime keeps any active drift chain alive AND awards airtime points!
  if (isAirborne && speedKmh >= DRIFT_CONFIG.sustainSpeedKmh) {
    state.isDrifting = true;
    state.graceTimerSec = DRIFT_CONFIG.graceWindowSec;
    state.driftDurationSec += dt;
    const speedFactor = Math.min(2.6, Math.max(0.6, speedKmh / 48));
    state.currentScore +=
      DRIFT_CONFIG.basePointsPerSec * 1.15 * speedFactor * state.comboMultiplier * dt;
    return state;
  }

  // Hysteresis: easier to sustain an active drift than start one, and NEVER zero out for wide angle!
  const angleThreshold = state.isDrifting
    ? DRIFT_CONFIG.sustainSlipAngleDeg
    : DRIFT_CONFIG.minSlipAngleDeg;
  const speedThreshold = state.isDrifting
    ? DRIFT_CONFIG.sustainSpeedKmh
    : DRIFT_CONFIG.minSpeedKmh;

  const validDriftFrame =
    groundedWheels >= 2 &&
    speedKmh >= speedThreshold &&
    absAngle >= angleThreshold;

  if (validDriftFrame) {
    state.isDrifting = true;
    state.graceTimerSec = DRIFT_CONFIG.graceWindowSec;
    state.driftDurationSec += dt;

    // Update combo tier from sustained drift duration
    const tiers = DRIFT_CONFIG.comboTierThresholdsSec;
    let tier = 1;
    for (let i = 1; i < tiers.length; i++) {
      if (state.driftDurationSec >= tiers[i]) {
        tier = i + 1;
      }
    }
    state.comboMultiplier = Math.min(tier, DRIFT_CONFIG.maxCombo);

    if (state.comboMultiplier >= DRIFT_CONFIG.maxCombo) {
      state.comboProgress = 1;
    } else {
      const currentStart = tiers[state.comboMultiplier - 1];
      const nextStart = tiers[state.comboMultiplier];
      state.comboProgress = Math.min(
        1,
        Math.max(0, (state.driftDurationSec - currentStart) / (nextStart - currentStart))
      );
    }

    // Score formula: tuned for crisp low-to-mid speed drifts (35–95 km/h) and smooth angle scaling
    const speedFactor = Math.min(2.4, Math.max(0.45, speedKmh / 46));
    const effectiveAngleDeg = Math.min(absAngle, 65);
    const angleFactor = Math.max(0.28, Math.sin(effectiveAngleDeg * (Math.PI / 180)) * 1.5);
    const deltaPoints =
      DRIFT_CONFIG.basePointsPerSec *
      speedFactor *
      angleFactor *
      state.comboMultiplier *
      state.driftZoneMultiplier *
      dt;

    state.currentScore += deltaPoints;
    return state;
  }

  // Transition / hands-off coasting grace window: preserves currentScore & combo without zeroing,
  // and cleanly BANKS every earned point into totalScore once the slide finishes!
  if (state.isDrifting) {
    state.graceTimerSec = Math.max(0, state.graceTimerSec - dt);
    if (state.graceTimerSec <= 0) {
      const banked = Math.round(state.currentScore);
      if (banked >= 1) {
        state.totalScore += banked;
        if (banked > state.bestSingleDrift) {
          state.bestSingleDrift = banked;
        }
        state.lastEvent = 'banked';
        state.lastEventPoints = banked;
        state.lastEventTimerSec = 1.8;
      }
      state.isDrifting = false;
      state.currentScore = 0;
      state.comboMultiplier = 1;
      state.comboProgress = 0;
      state.driftDurationSec = 0;
    }
  }

  return state;
}
