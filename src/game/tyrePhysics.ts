import type { CarPhysicsSpec, TransmissionMode } from './types';

export const GRAVITY = 9.81;

export const HERO_CAR_SPEC: CarPhysicsSpec = {
  id: 'kuroda-rs7',
  name: 'KURODA RS-7',
  classLabel: 'Drift Pro',
  massKg: 1280,
  wheelbaseM: 2.62,
  trackWidthM: 1.72,
  cgHeightM: 0.56, // Realistic FR chassis weight transfer into turns & transitions
  wheelRadiusM: 0.34,
  suspensionRestM: 0.36,
  suspensionStiffness: 34000,
  suspensionDamping: 5100,
  maxSteerRad: 1.05, // ~60 deg pro drift angle-kit steering lock so front tyres bite past deep slides
  maxEngineTorqueNm: 455, // Punchy RWD drift power so throttle genuinely drives rear slip & angle
  maxRpm: 8500,
  idleRpm: 950,
  redlineRpm: 7600,
  // Realistic wide-spread 6-speed drift & touring gearbox (crisp drops + deep overdrive 5th/6th)
  gearRatios: [0, 3.65, 2.38, 1.72, 1.32, 1.04, 0.84],
  finalDrive: 5.15,
  brakeForceN: 17600,
  handbrakeRearGripScale: 0.22,
  frontGripPeak: 1.32, // Balanced FR sports front bite — crisp turn-in without snapping nose into curve
  rearGripPeak: 1.15, // Sweet-spot FR rear traction for effortless power-oversteer & silky angle control
  driftSlipBias: 0.56,
  topSpeedKmh: 118, // Controllable low-speed drift envelope with authentic circuit momentum
  dragCoeff: 0.42,
  downforceCoeff: 0.92,
};

export interface PacejkaParams {
  B: number; // stiffness factor
  C: number; // shape factor
  D: number; // peak friction coefficient
  E: number; // curvature / post-peak dropoff factor
}

export const FRONT_TYRE_PARAMS: PacejkaParams = {
  B: 6.4,
  C: 1.32,
  D: 1.32,
  E: 0.42,
};

export const REAR_TYRE_PARAMS: PacejkaParams = {
  B: 5.5,
  C: 1.30,
  D: 1.15,
  E: 0.58,
};

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Pacejka Magic Formula normalized friction curve.
 * Returns normalized force multiplier in [-D, +D] for a given slip angle (rad) or slip ratio.
 */
export function computePacejkaMu(slip: number, params: PacejkaParams): number {
  const { B, C, D, E } = params;
  const bx = B * slip;
  const inner = bx - E * (bx - Math.atan(bx));
  return D * Math.sin(C * Math.atan(inner));
}

export interface WheelLoads {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

/**
 * Computes per-wheel normal load (Newtons) with longitudinal & lateral weight transfer.
 * Positive longAccelMps2 = accelerating (shifts load rearward).
 * Positive latAccelMps2 = accelerating right (shifts load to left wheels).
 */
export function computeWheelLoads(
  spec: CarPhysicsSpec,
  longAccelMps2: number,
  latAccelMps2: number,
  speedMps: number
): WheelLoads {
  const aeroDownforce = spec.downforceCoeff * speedMps * speedMps;
  const totalWeight = spec.massKg * GRAVITY + aeroDownforce;

  // 52% front / 48% rear static balance (ideal FR drift layout)
  const frontStatic = totalWeight * 0.52;
  const rearStatic = totalWeight * 0.48;

  const clampedLong = clamp(longAccelMps2, -14, 14);
  const clampedLat = clamp(latAccelMps2, -16, 16);

  const longTransfer = (spec.massKg * clampedLong * spec.cgHeightM) / spec.wheelbaseM;
  const frontAxleLoad = clamp(frontStatic - longTransfer, totalWeight * 0.16, totalWeight * 0.84);
  const rearAxleLoad = clamp(rearStatic + longTransfer, totalWeight * 0.16, totalWeight * 0.84);

  // Split lateral load transfer 54% front / 46% rear anti-roll stiffness
  const totalLatTransfer = (spec.massKg * clampedLat * spec.cgHeightM) / spec.trackWidthM;
  const frontLatTransfer = totalLatTransfer * 0.54;
  const rearLatTransfer = totalLatTransfer * 0.46;

  const minWheelLoad = totalWeight * 0.04;

  return {
    fl: Math.max(minWheelLoad, frontAxleLoad * 0.5 + frontLatTransfer),
    fr: Math.max(minWheelLoad, frontAxleLoad * 0.5 - frontLatTransfer),
    rl: Math.max(minWheelLoad, rearAxleLoad * 0.5 + rearLatTransfer),
    rr: Math.max(minWheelLoad, rearAxleLoad * 0.5 - rearLatTransfer),
  };
}

/**
 * Computes smooth turbo inline-6 / drift torque curve (0..1 multiplier of maxEngineTorqueNm).
 */
export function computeEngineTorqueCurve(rpm: number, spec: CarPhysicsSpec): number {
  const norm = clamp((rpm - spec.idleRpm) / (spec.maxRpm - spec.idleRpm), 0, 1);
  if (rpm > spec.maxRpm - 180) {
    return 0.22;
  }
  const lowEnd = 0.68 + 0.32 * Math.sin(clamp(norm * 1.45, 0, 1) * Math.PI * 0.5);
  const topTaper = norm > 0.86 ? 1 - (norm - 0.86) * 0.7 : 1;
  return clamp(lowEnd * topTaper, 0.48, 1.0);
}

export interface DrivetrainState {
  gear: number; // -1 = R, 1..6
  rpm: number;
  shiftCooldownSec: number;
  shiftCutTimerSec: number;
  shiftBlipTimerSec: number;
  shiftDirection: -1 | 0 | 1;
  highGearCruiseTimerSec: number;
  revLimiterPhase: number;
  clutchKickTimerSec: number;
  clutchKickCooldownSec: number;
}

export function createInitialDrivetrain(spec: CarPhysicsSpec): DrivetrainState {
  return {
    gear: 1,
    rpm: spec.idleRpm,
    shiftCooldownSec: 0,
    shiftCutTimerSec: 0,
    shiftBlipTimerSec: 0,
    shiftDirection: 0,
    highGearCruiseTimerSec: 0,
    revLimiterPhase: 0,
    clutchKickTimerSec: 0,
    clutchKickCooldownSec: 0,
  };
}

export interface DrivetrainStepResult {
  driveForceN: number;
  rpm: number;
  gear: number;
  isShifting: boolean;
  shiftDirection: -1 | 0 | 1;
  revLimiterActive: boolean;
  clutchKickBurst: boolean;
  rearWheelSpinBoost: number;
}

/**
 * Advances gearbox, engine RPM, realistic shift torque cut / rev-match blip, clutch-kick shockwave,
 * and computes rear axle drive force inside a controllable low-speed drift envelope.
 */
export function stepDrivetrain(
  state: DrivetrainState,
  spec: CarPhysicsSpec,
  dt: number,
  forwardSpeedMps: number,
  throttle: number,
  brake: number,
  handbrake: boolean,
  clutchKickJustPressed: boolean,
  shiftUpJustPressed: boolean,
  shiftDownJustPressed: boolean,
  transmission: TransmissionMode,
  totalSpeedMps?: number,
  absSlipDeg = 0
): DrivetrainStepResult {
  state.shiftCooldownSec = Math.max(0, state.shiftCooldownSec - dt);
  state.shiftCutTimerSec = Math.max(0, state.shiftCutTimerSec - dt);
  state.shiftBlipTimerSec = Math.max(0, state.shiftBlipTimerSec - dt);
  state.clutchKickCooldownSec = Math.max(0, state.clutchKickCooldownSec - dt);

  if (state.shiftCutTimerSec <= 0 && state.shiftBlipTimerSec <= 0) {
    state.shiftDirection = 0;
  }

  if (clutchKickJustPressed && state.clutchKickCooldownSec <= 0 && state.gear >= 1) {
    state.clutchKickTimerSec = 0.36;
    state.clutchKickCooldownSec = 0.52;
  }

  if (state.clutchKickTimerSec > 0) {
    state.clutchKickTimerSec = Math.max(0, state.clutchKickTimerSec - dt);
  }

  const maxGear = spec.gearRatios.length - 1;
  const maxSpeedMps = spec.topSpeedKmh / 3.6;
  const effectiveSpeedMps =
    state.gear === -1
      ? Math.abs(forwardSpeedMps)
      : Math.max(Math.max(0, forwardSpeedMps), (totalSpeedMps ?? Math.abs(forwardSpeedMps)) * 0.9);

  const gearRatioBeforeShift =
    state.gear === -1 ? -3.25 : spec.gearRatios[clamp(state.gear, 1, maxGear)];
  const wheelAngularVel = effectiveSpeedMps / spec.wheelRadiusM;
  const coupledRpm =
    Math.abs(wheelAngularVel * gearRatioBeforeShift * spec.finalDrive) * (60 / (2 * Math.PI));

  const performUpshift = (cooldownSec: number) => {
    const prevGear = state.gear;
    const prevRatio = Math.abs(gearRatioBeforeShift);
    if (state.gear === -1) {
      state.gear = 1;
    } else if (state.gear < maxGear) {
      state.gear += 1;
    }
    if (state.gear !== prevGear) {
      state.shiftCooldownSec = cooldownSec;
      state.shiftCutTimerSec = 0.13;
      state.shiftBlipTimerSec = 0;
      state.shiftDirection = 1;
      state.highGearCruiseTimerSec = 0;
      if (prevGear >= 1 && state.gear >= 1) {
        const nextRatio = spec.gearRatios[state.gear];
        state.rpm = clamp(
          state.rpm * (nextRatio / Math.max(prevRatio, 0.45)),
          spec.idleRpm + 650,
          spec.redlineRpm
        );
      }
    }
  };

  const performDownshift = (cooldownSec: number) => {
    const prevGear = state.gear;
    if (state.gear > 1) {
      state.gear -= 1;
    } else if (state.gear === 1 && forwardSpeedMps < 1.8) {
      state.gear = -1;
    }
    if (state.gear !== prevGear) {
      state.shiftCooldownSec = cooldownSec;
      state.highGearCruiseTimerSec = 0;
      if (state.gear >= 1) {
        state.shiftCutTimerSec = 0.075;
        state.shiftBlipTimerSec = 0.16;
        state.shiftDirection = -1;
      } else {
        state.shiftCutTimerSec = 0.12;
        state.shiftBlipTimerSec = 0;
        state.shiftDirection = -1;
      }
    }
  };

  // Manual paddle shifts (always work in manual, and also allow manual override in auto)
  if (shiftUpJustPressed && state.shiftCooldownSec <= 0) {
    performUpshift(0.18);
  } else if (shiftDownJustPressed && state.shiftCooldownSec <= 0) {
    performDownshift(0.18);
  } else if (transmission === 'auto' && state.shiftCooldownSec <= 0) {
    if (state.gear >= 1 && brake > 0.35 && throttle < 0.1 && forwardSpeedMps < 0.7) {
      state.gear = -1;
      state.shiftCooldownSec = 0.28;
      state.shiftCutTimerSec = 0.12;
      state.shiftDirection = -1;
    } else if (state.gear === -1 && throttle > 0.18 && forwardSpeedMps > -0.7) {
      state.gear = 1;
      state.shiftCooldownSec = 0.28;
      state.shiftCutTimerSec = 0.12;
      state.shiftDirection = 1;
    } else if (state.gear >= 1) {
      const driftingNow = absSlipDeg > 16;
      const upshiftRpm = driftingNow
        ? spec.redlineRpm - 180
        : throttle > 0.72
          ? spec.redlineRpm - 450
          : spec.redlineRpm - 1550;
      const downshiftRpm = driftingNow ? 3600 : throttle > 0.65 ? 3250 : 2650;
      const shiftRpmCheck = Math.max(state.rpm, coupledRpm);

      // Track sustained top-speed cruising so auto smoothly enters overdrive 5th/6th
      if (!driftingNow && state.gear >= 4 && effectiveSpeedMps >= maxSpeedMps * 0.9) {
        state.highGearCruiseTimerSec += dt;
      } else {
        state.highGearCruiseTimerSec = Math.max(0, state.highGearCruiseTimerSec - dt * 2.5);
      }

      const cruiseOverdriveReady =
        !driftingNow &&
        !handbrake &&
        state.gear >= 4 &&
        state.gear < maxGear &&
        state.highGearCruiseTimerSec >= 0.48 &&
        coupledRpm > 3900;

      if ((shiftRpmCheck >= upshiftRpm || cruiseOverdriveReady) && state.gear < maxGear && !handbrake) {
        performUpshift(0.32);
      } else if (coupledRpm <= downshiftRpm && state.gear > 1) {
        performDownshift(0.32);
      }
    }
  }

  const gearRatio = state.gear === -1 ? -3.25 : spec.gearRatios[clamp(state.gear, 1, maxGear)];
  const postCoupledRpm =
    Math.abs((effectiveSpeedMps / spec.wheelRadiusM) * gearRatio * spec.finalDrive) *
    (60 / (2 * Math.PI));

  const inClutchFlare = state.clutchKickTimerSec > 0.28;
  const inClutchDump = state.clutchKickTimerSec > 0 && state.clutchKickTimerSec <= 0.28;
  const isUpshiftCut = state.shiftCutTimerSec > 0 && state.shiftDirection === 1;
  const isDownshiftBlip = state.shiftBlipTimerSec > 0 && state.shiftDirection === -1;

  let targetRpm = Math.max(spec.idleRpm, postCoupledRpm);
  if (inClutchFlare) {
    targetRpm = Math.max(targetRpm, spec.redlineRpm * 0.92);
  } else if (isDownshiftBlip) {
    // Crisp rev-match throttle blip when grabbing a lower gear
    targetRpm = Math.max(targetRpm, postCoupledRpm + 580);
  } else if (isUpshiftCut) {
    // During upshift clutch cut, flywheel drops cleanly right onto the next gear's ratio
    targetRpm = Math.max(spec.idleRpm, postCoupledRpm);
  } else if (handbrake && throttle > 0.15) {
    targetRpm = Math.max(
      targetRpm,
      spec.idleRpm + throttle * (spec.redlineRpm - spec.idleRpm) * 0.78
    );
  } else if (throttle > 0.25 && state.gear >= 1) {
    // Only add genuine wheelspin / launch slip RPM (never fake straight-line high-gear inflation)
    const launchSlipRpm =
      state.gear === 1 && effectiveSpeedMps < 11 ? (1 - effectiveSpeedMps / 11) * 620 : 0;
    const driftSlipRpm = absSlipDeg > 14 ? Math.min(760, (absSlipDeg - 14) * 24) : 0;
    targetRpm += throttle * (launchSlipRpm + driftSlipRpm);
  }

  // Rhythmic fuel/ignition rev-limiter bounce when pegged at redline
  let revLimiterActive = false;
  if (targetRpm >= spec.maxRpm - 180 && throttle > 0.2 && !isUpshiftCut) {
    revLimiterActive = true;
    state.revLimiterPhase = (state.revLimiterPhase + dt * 11.5) % 1;
    const bounceDrop = state.revLimiterPhase < 0.45 ? 340 : 0;
    targetRpm = spec.maxRpm - 120 - bounceDrop;
  } else {
    state.revLimiterPhase = 0;
  }

  targetRpm = clamp(targetRpm, spec.idleRpm, spec.maxRpm);
  const rpmRate = isUpshiftCut ? 18 : isDownshiftBlip ? 22 : targetRpm > state.rpm ? 13 : 9.5;
  const rpmAlpha = 1 - Math.exp(-rpmRate * dt);
  state.rpm += (targetRpm - state.rpm) * rpmAlpha;

  const torqueFactor = computeEngineTorqueCurve(state.rpm, spec);
  let effectiveThrottle = throttle;

  if (state.gear === -1 && transmission === 'auto') {
    effectiveThrottle = brake;
  }

  let torqueMult = 1.0;
  let rearWheelSpinBoost = 0;

  if (inClutchFlare) {
    torqueMult = 0.2;
  } else if (inClutchDump) {
    torqueMult = 1.65;
    rearWheelSpinBoost = 1.0;
    effectiveThrottle = Math.max(effectiveThrottle, 0.88);
  } else if (isUpshiftCut) {
    // Realistic brief clutch/ignition torque pause between gears
    torqueMult = 0.08;
  } else if (state.shiftCutTimerSec > 0 && state.shiftDirection === -1) {
    // Brief downshift sync before rear tyres catch the lower gear
    torqueMult = 0.28;
  } else if (revLimiterActive && state.revLimiterPhase < 0.45) {
    torqueMult = 0.12;
  }

  // Smooth top-speed governor starting at 86% of spec.topSpeedKmh and cutting cleanly to 0 at 100%
  const speedCeilingFactor =
    effectiveSpeedMps > maxSpeedMps * 0.86
      ? clamp(1 - (effectiveSpeedMps - maxSpeedMps * 0.86) / (maxSpeedMps * 0.14), 0, 1)
      : 1;

  const wheelTorqueNm =
    spec.maxEngineTorqueNm *
    torqueFactor *
    effectiveThrottle *
    gearRatio *
    spec.finalDrive *
    0.88 *
    torqueMult *
    speedCeilingFactor;

  const driveForceN = wheelTorqueNm / spec.wheelRadiusM;

  return {
    driveForceN,
    rpm: state.rpm,
    gear: state.gear,
    isShifting: state.shiftCutTimerSec > 0,
    shiftDirection: state.shiftDirection,
    revLimiterActive,
    clutchKickBurst: inClutchDump,
    rearWheelSpinBoost,
  };
}

/**
 * Computes front steering angle (radians) with authentic drift steering geometry:
 * - Speed-sensitive progressive inward lock (never slams 50 deg inward at speed).
 * - Natural caster self-alignment toward velocity vector when hands are released mid-drift
 *   so the car NEVER auto-dives deeper into the curve on its own.
 * - Committing deeper into a curve happens ONLY when you actively hold inward steering,
 *   proportionally unwinding countersteer / biting into the apex on demand.
 * - Full pro-drift angle-kit unlocked smoothly when countersteering.
 */
export function computeAssistedSteerAngle(
  rawSteerInput: number, // -1 (left) .. +1 (right)
  localVelForwardMps: number,
  localVelRightMps: number,
  yawRateRadPerSec: number,
  spec: CarPhysicsSpec,
  assistEnabled: boolean
): number {
  const speed = Math.hypot(localVelForwardMps, localVelRightMps);
  const slipAngleRad =
    speed < 2.2 ? 0 : Math.atan2(localVelRightMps, Math.max(localVelForwardMps, 3.2));
  const absSlip = Math.abs(slipAngleRad);

  const absRaw = Math.abs(rawSteerInput);
  // Nonlinear center-precision shaping: light taps stay gentle, full hold commits cleanly
  const shapedSteer = Math.sign(rawSteerInput) * (0.45 * absRaw + 0.55 * absRaw * absRaw);

  const isActivelyCountering =
    absRaw > 0.08 && absSlip > 0.08 && Math.sign(rawSteerInput) === Math.sign(slipAngleRad);
  const isDeepeningSlide =
    absRaw > 0.08 && absSlip > 0.08 && Math.sign(rawSteerInput) !== Math.sign(slipAngleRad);

  // Realistic speed-sensitive normal turn-in: ~32 deg at parking speed, tapering to ~16 deg at 100 km/h
  const lowSpeedMaxRad = Math.min(spec.maxSteerRad, 0.56);
  const speedSteerScale = clamp(1 - Math.max(0, speed - 7) / 42, 0.44, 1.0);
  const normalInwardRad = shapedSteer * lowSpeedMaxRad * speedSteerScale;

  if (!assistEnabled || localVelForwardMps < 2.2) {
    if (isActivelyCountering) {
      return clamp(rawSteerInput * spec.maxSteerRad, -spec.maxSteerRad, spec.maxSteerRad);
    }
    return clamp(normalInwardRad, -spec.maxSteerRad, spec.maxSteerRad);
  }

  // Natural pneumatic-trail / caster alignment target (front tyres track velocity direction so car holds its arc!)
  const casterAlignTarget = clamp(
    slipAngleRad * 0.8 + yawRateRadPerSec * 0.06,
    -spec.maxSteerRad * 0.88,
    spec.maxSteerRad * 0.88
  );

  // 1. Active countersteer: trim angle smoothly from neutral caster proportionally to press amount!
  // Short/light presses only adjust drift angle by a few degrees; full hold cleanly straightens
  // without snapping the front wheels massively past velocity and flipping drift direction.
  if (isActivelyCountering) {
    const shapedMag = 0.35 * absRaw + 0.65 * absRaw * absRaw;
    const extraTrimRad = Math.sign(rawSteerInput) * shapedMag * 0.24;
    const slipTrackTarget = slipAngleRad * 0.88 + extraTrimRad + yawRateRadPerSec * 0.04;
    // Smoothly blend from neutral caster toward trimmed countersteer angle based on press amount
    const pressBlend = clamp(0.35 + shapedMag * 0.65, 0, 1);
    const chosen = casterAlignTarget * (1 - pressBlend) + slipTrackTarget * pressBlend;
    return clamp(chosen, -spec.maxSteerRad, spec.maxSteerRad);
  }

  // 2. Actively steering INTO the curve mid-drift:
  // Steer inward proportionally FROM the neutral caster alignment!
  // Brief/light input gently tightens the line; holding full inward steer unwinds countersteer
  // and bites into the apex to commit hard into tight curves!
  if (isDeepeningSlide) {
    const maxInwardCommitRad = clamp(0.46 - Math.max(0, speed - 12) * 0.007, 0.28, 0.46);
    const commitTarget = casterAlignTarget + shapedSteer * maxInwardCommitRad;
    // Blend smoothly from normal entry steering into caster-relative commit as slip develops
    const driftBlend = clamp((absSlip - 0.08) / 0.2, 0, 1);
    const blended = normalInwardRad * (1 - driftBlend) + commitTarget * driftBlend;
    return clamp(blended, -spec.maxSteerRad * 0.85, spec.maxSteerRad * 0.85);
  }

  // 3. Hands-off / neutral steering mid-drift:
  // Front tyres align smoothly with velocity vector so the car HOLDS your chosen drift angle & curve
  // instead of auto-diving deeper into the inside wall!
  const slipWeight = clamp((absSlip - 0.06) / 0.2, 0, 1);
  const casterWeight = slipWeight * 0.88;
  const blended = normalInwardRad * (1 - casterWeight) + casterAlignTarget * casterWeight;
  return clamp(blended, -spec.maxSteerRad, spec.maxSteerRad);
}

/**
 * Authentic commit-on-demand drift yaw controller (Nm):
 * - ZERO auto-dive on drift initiation or when releasing steering!
 * - Releasing steering damps excess inward spin velocity so the car settles cleanly onto the arc you set.
 * - Holding inward steering + throttle smoothly and proportionally deepens the curve ONLY while held.
 * - Active countersteer provides weighted, progressive line-opening and transitions.
 */
export function computeDriftSustainTorque(
  rawSteerInput: number,
  throttle: number,
  handbrake: boolean,
  forwardSpeedMps: number,
  rightSpeedMps: number,
  yawRateRadPerSec: number,
  assistEnabled: boolean
): number {
  const speed = Math.hypot(forwardSpeedMps, rightSpeedMps);
  if (speed < 3.5 || forwardSpeedMps < 0.8) {
    return 0;
  }

  const slipRad = Math.atan2(rightSpeedMps, Math.max(forwardSpeedMps, 3.0));
  const absSlip = Math.abs(slipRad);
  const driftSign = Math.sign(slipRad); // -1 = right drift, +1 = left drift
  const absRaw = Math.abs(rawSteerInput);

  const counterSteering = absRaw > 0.08 && absSlip > 0.08 && Math.sign(rawSteerInput) === driftSign;
  const steeringIntoDrift = absRaw > 0.08 && absSlip > 0.08 && Math.sign(rawSteerInput) !== driftSign;

  let torque = 0;

  // 1. Intentional handbrake initiation kick (requires momentum + steer)
  if (handbrake && absRaw > 0.12 && forwardSpeedMps > 5.0) {
    const hbSpeedScale = clamp((forwardSpeedMps - 5.0) / 14, 0.4, 1.0);
    torque += -rawSteerInput * 1750 * hbSpeedScale;
  }

  // 2. Active countersteer: proportional angle trim based on press amount & duration!
  // Gently trims drift angle on short/light presses and tapers smoothly as slip approaches 0 deg
  // so countersteering NEVER whips the car into an unintended opposite-direction drift.
  if (counterSteering) {
    const shapedMag = 0.3 * absRaw + 0.7 * absRaw * absRaw;
    const speedAuthority = clamp(speed / 20, 0.75, 1.35);
    const slipTaper = clamp((absSlip - 0.07) / 0.26, 0.16, 1.0);
    const deepHelp = 1 + clamp((absSlip - 0.45) / 0.7, 0, 0.35);

    torque +=
      -Math.sign(rawSteerInput) *
      (650 + shapedMag * 1450) *
      shapedMag *
      speedAuthority *
      slipTaper *
      deepHelp;

    // Gently brake any remaining inward spin velocity (proportional to press, never whips past zero)
    if (Math.sign(yawRateRadPerSec) === driftSign) {
      torque += -yawRateRadPerSec * (420 + shapedMag * 520);
    }
  } else if (steeringIntoDrift) {
    // 3. COMMIT-ON-DEMAND INWARD STEERING:
    // Only rotates deeper into the curve proportionally while you actively hold inward steer!
    const shapedMag = 0.35 * absRaw + 0.65 * absRaw * absRaw;
    const speedFactor = clamp((speed - 4.5) / 15, 0.35, 1.15);
    const overRotateFade = clamp(1 - Math.max(0, absSlip - 0.92) / 0.35, 0.15, 1.0);
    torque += -Math.sign(rawSteerInput) * (620 + throttle * 1120) * shapedMag * speedFactor * overRotateFade;

    // Gentle late guard way past 58 deg (1.01 rad) if assist is ON
    if (assistEnabled && absSlip > 1.01) {
      const excess = absSlip - 1.01;
      torque += -driftSign * (excess * 5400 + excess * excess * 7000);
    }
  } else {
    // 4. Controlled power-oversteer entry ONLY under deliberate heavy steer + throttle from straight grip
    if (throttle > 0.68 && absRaw > 0.5 && speed > 8.5 && absSlip <= 0.1) {
      const powerExcess = clamp((throttle - 0.62) / 0.38, 0, 1);
      const steerExcess = clamp((absRaw - 0.45) / 0.55, 0, 1);
      torque += -Math.sign(rawSteerInput) * powerExcess * steerExcess * 480;
    }

    // 5. Hands-off mid-drift: ZERO auto-dive!
    // If the car is still rotating inward after you released steering, actively damp that inward rotation
    // so the car settles right at the angle you initiated instead of diving further into the curve!
    const inwardYawVel = yawRateRadPerSec * driftSign; // > 0 means nose is still diving deeper
    if (absSlip >= 0.12 && inwardYawVel > 0.05) {
      const arrestGain = assistEnabled ? 1150 : 480;
      torque += -driftSign * inwardYawVel * arrestGain;
    } else if (absSlip >= 0.15 && absSlip < 0.48 && throttle > 0.5 && inwardYawVel <= 0.08) {
      // Gentle steady-state throttle maintenance ONLY when car has stopped diving inward & angle is shallow
      const powerPush = clamp((throttle - 0.45) / 0.55, 0, 1);
      const shallowWindow = clamp((0.48 - absSlip) / 0.25, 0, 1);
      const speedFactor = clamp((speed - 6.0) / 14, 0.35, 1.0);
      torque += driftSign * powerPush * 420 * shallowWindow * speedFactor;
    }

    // Late over-rotation catch past 56 deg (0.98 rad) if assist is ON
    if (assistEnabled && absSlip > 0.98) {
      const excess = absSlip - 0.98;
      const spinCatchScale = clamp(speed / 19, 0.85, 1.55);
      torque += -driftSign * (excess * 6200 + excess * excess * 8000) * spinCatchScale;
    } else if (assistEnabled && throttle < 0.15 && absSlip > 0.32) {
      // Off-throttle smooth natural recovery toward straight line
      const recoverScale = clamp(speed / 20, 0.7, 1.3);
      torque += -driftSign * clamp(absSlip - 0.26, 0, 0.55) * 1950 * recoverScale;
    }
  }

  // Planted chassis yaw damping — firm enough to stop unintended dive or countersteer overshoot past 0 deg
  const straightLineCalm = absSlip < 0.06 && absRaw < 0.08;
  const baseDamp = counterSteering
    ? 440
    : steeringIntoDrift
      ? 340
      : straightLineCalm
        ? 720
        : assistEnabled
          ? 520
          : 220;
  torque += -yawRateRadPerSec * baseDamp;

  return clamp(torque, -13500, 13500);
}

/**
 * Progressive anti-spin yaw rate governor (rad/s).
 * - When actively steering into a curve, leaves yaw 100% free up to 58 deg (1.01 rad).
 * - When hands are released mid-drift (|rawSteer| < 0.08), softly caps runaway inward dive velocity
 *   so the car holds the curve cleanly instead of diving deeper on its own.
 * - NEVER restricts countersteer yaw velocity.
 */
export function computeAntiSpinYawRate(
  currentYawRate: number,
  slipAngleRad: number,
  rawSteerInput: number,
  speedMps: number,
  assistEnabled: boolean
): number {
  if (!assistEnabled || speedMps < 3.5) {
    return currentYawRate;
  }

  const absSlip = Math.abs(slipAngleRad);
  const driftSign = Math.sign(slipAngleRad); // -1 = right drift (spin yaw < 0), +1 = left drift (spin yaw > 0)
  const spinRate = currentYawRate * driftSign; // positive means spinning DEEPER into the drift

  // NEVER restrict countersteer yaw (spinRate <= 0 means nose is straightening/transitioning!)
  const activelyCountering =
    Math.abs(rawSteerInput) > 0.08 && Math.sign(rawSteerInput) === driftSign;
  if (spinRate <= 0 || activelyCountering) {
    return currentYawRate;
  }

  // Hands-off mid-drift anti-dive guard: if player let go of steering, cap excess inward spin velocity
  // so the car holds the drift angle instead of diving uncontrollably deeper into the curve!
  const handsOff = Math.abs(rawSteerInput) <= 0.08;
  if (handsOff && absSlip > 0.24 && absSlip < 1.01) {
    const maxHandsOffDive = clamp(0.45 - (absSlip - 0.24) * 0.45, 0.12, 0.45);
    if (spinRate > maxHandsOffDive) {
      return driftSign * maxHandsOffDive;
    }
    return currentYawRate;
  }

  if (absSlip < 1.01) {
    // Below ~58 deg while steering: 100% free, natural drift rotation!
    return currentYawRate;
  }

  // Smoothly taper runaway spin-in velocity between 58 deg (1.01 rad) and 70 deg (1.22 rad)
  if (absSlip < 1.22) {
    const t = (absSlip - 1.01) / (1.22 - 1.01);
    const maxSpinRate = 1.55 * (1 - t);
    if (spinRate > maxSpinRate) {
      return driftSign * maxSpinRate;
    }
    return currentYawRate;
  }

  // Past 70 deg: mild safety pull-back if assist is ON
  const excess = Math.min(0.45, absSlip - 1.22);
  return -driftSign * (0.14 + excess * 0.85);
}

/**
 * Computes lateral & longitudinal tyre force vector for a single wheel under combined slip.
 */
export function computeCombinedTyreForces(
  normalLoadN: number,
  slipAngleRad: number,
  requestedLongForceN: number,
  isRear: boolean,
  handbrakeActive: boolean,
  clutchKickBurst: boolean,
  surfaceGripScale = 1.0,
  throttle = 0,
  isCounterSteering = false
): { lateralForceN: number; longitudinalForceN: number; slipRatio: number } {
  if (normalLoadN <= 10) {
    return { lateralForceN: 0, longitudinalForceN: 0, slipRatio: 0 };
  }

  const baseParams = isRear ? REAR_TYRE_PARAMS : FRONT_TYRE_PARAMS;
  const loadSensitivity = Math.pow(Math.max(normalLoadN / 3200, 0.2), -0.09);
  let gripScale = surfaceGripScale * loadSensitivity;

  if (!isRear && isCounterSteering) {
    gripScale *= 1.1;
  }

  if (isRear && handbrakeActive) {
    gripScale *= HERO_CAR_SPEC.handbrakeRearGripScale;
  }
  if (isRear && clutchKickBurst) {
    gripScale *= 0.5;
  }

  const maxTractionN = normalLoadN * baseParams.D * gripScale;
  const maxLongTractionN = maxTractionN * (isRear ? 1.76 : 1.25);
  const longForceN = clamp(requestedLongForceN, -maxLongTractionN, maxLongTractionN);

  const longRatio = clamp(Math.abs(requestedLongForceN) / Math.max(maxLongTractionN, 1), 0, 1.8);
  const slideFactor = clamp((Math.abs(slipAngleRad) - 0.08) / 0.36, 0, 1);

  // Smooth, progressive rear power-slip so throttle breaks rear traction cleanly into a controllable slide
  const rearPowerSlipScale = isRear
    ? isCounterSteering
      ? clamp(1 - clamp(throttle, 0, 1) * 0.2, 0.66, 1.0)
      : clamp(1 - clamp(throttle, 0, 1) * (0.24 + slideFactor * 0.34), 0.38, 1.0)
    : 1.0;

  const lateralAvailability = isRear
    ? clamp(
        Math.sqrt(Math.max(0.24, 1 - Math.min(longRatio, 0.87) * Math.min(longRatio, 0.87))) *
          rearPowerSlipScale,
        isCounterSteering ? 0.50 : 0.31,
        1.0
      )
    : clamp(
        Math.sqrt(Math.max(0.55, 1 - Math.min(longRatio, 0.8) * Math.min(longRatio, 0.8))),
        0.74,
        1.0
      );

  const muLat = computePacejkaMu(slipAngleRad, baseParams) * gripScale * lateralAvailability;
  const lateralForceN = -muLat * normalLoadN;

  const slipRatio = clamp(
    Math.max(0, longRatio - 0.62) +
      (isRear && throttle > 0.35 && slideFactor > 0.2 ? 0.45 * throttle : 0) +
      (isRear && handbrakeActive ? 0.9 : 0) +
      (isRear && clutchKickBurst ? 0.65 : 0),
    0,
    1.5
  );

  return {
    lateralForceN,
    longitudinalForceN: longForceN,
    slipRatio,
  };
}
