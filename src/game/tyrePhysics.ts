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
  maxEngineTorqueNm: 425, // Crisp RWD turbo torque so throttle cleanly breaks rear traction & modulates drift angle
  maxRpm: 8500,
  idleRpm: 950,
  redlineRpm: 7600,
  // Realistic wide-spread 6-speed drift & touring gearbox (crisp drops + deep overdrive 5th/6th)
  gearRatios: [0, 3.65, 2.38, 1.72, 1.32, 1.04, 0.84],
  finalDrive: 5.15,
  brakeForceN: 17200,
  handbrakeRearGripScale: 0.2,
  frontGripPeak: 1.44,
  rearGripPeak: 1.12, // Realistic rear bite when gripping, breaks loose cleanly under power/weight transfer
  driftSlipBias: 0.64,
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
  B: 7.2,
  C: 1.34,
  D: 1.44,
  E: 0.42,
};

export const REAR_TYRE_PARAMS: PacejkaParams = {
  B: 5.5,
  C: 1.28,
  D: 1.12,
  E: 0.68,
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
 * Computes assisted front steering angle (radians).
 * - Crisp, progressive normal turn-in with rock-solid straight-line stability.
 * - Full 60-deg pro-drift lock unlocked when actively countersteering.
 * - Smooth automatic velocity-tracking front alignment during hands-off drift holds.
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

  const isActivelyCountering =
    Math.abs(rawSteerInput) > 0.08 &&
    absSlip > 0.08 &&
    Math.sign(rawSteerInput) === Math.sign(slipAngleRad);

  // Refined progressive normal steering (44 deg max, lightly calmed at high speed)
  const normalMaxRad = Math.min(spec.maxSteerRad, 0.76);
  const highSpeedScale = clamp(1 - Math.max(0, speed - 22) / 140, 0.68, 1.0);
  const playerSteerRad = isActivelyCountering
    ? rawSteerInput * spec.maxSteerRad
    : rawSteerInput * normalMaxRad * highSpeedScale;

  if (!assistEnabled || localVelForwardMps < 2.2) {
    return clamp(playerSteerRad, -spec.maxSteerRad, spec.maxSteerRad);
  }

  // In a right drift, slipAngleRad < 0 AND yawRateRadPerSec < 0 -> both add negative (left) countersteer
  const counterSteerTarget = clamp(
    slipAngleRad * 0.86 + yawRateRadPerSec * 0.085,
    -spec.maxSteerRad * 0.94,
    spec.maxSteerRad * 0.94
  );

  if (isActivelyCountering) {
    const extraBiteRad = rawSteerInput * (0.3 + Math.abs(rawSteerInput) * 0.24);
    const pastVelocityTarget = slipAngleRad + extraBiteRad + yawRateRadPerSec * 0.08;
    const minDirectLock = rawSteerInput * spec.maxSteerRad * 0.78;
    const chosen =
      Math.abs(pastVelocityTarget) > Math.abs(minDirectLock) ? pastVelocityTarget : minDirectLock;
    return clamp(chosen, -spec.maxSteerRad, spec.maxSteerRad);
  }

  // Player steering INTO the slide: allow natural deepening up to ~40 deg before progressive assist steps in
  const isDeepeningSlide =
    Math.abs(rawSteerInput) > 0.14 &&
    absSlip > 0.12 &&
    Math.sign(rawSteerInput) !== Math.sign(slipAngleRad);

  if (isDeepeningSlide) {
    const spinGuardWeight = clamp((absSlip - 0.58) / 0.24, 0, 0.84);
    const blended =
      playerSteerRad * (1 - spinGuardWeight * 0.7) + counterSteerTarget * spinGuardWeight;
    return clamp(blended, -spec.maxSteerRad, spec.maxSteerRad);
  }

  // Hands-off / neutral steer: subtle self-aligning caster torque (realistic front-wheel alignment,
  // not full autopilot, so active countersteering & throttle feathering feel genuinely rewarding!)
  const slipWeight = clamp((absSlip - 0.07) / 0.26, 0, 1);
  const assistWeight = 0.2 + slipWeight * 0.44;
  const blended = playerSteerRad * (1 - assistWeight * 0.25) + counterSteerTarget * assistWeight;
  return clamp(blended, -spec.maxSteerRad, spec.maxSteerRad);
}

/**
 * Semi-realistic simcade drift yaw controller (Nm).
 * - Lets Pacejka tyre physics & weight transfer drive natural turn-in and breakaway.
 * - Throttle depth genuinely modulates drift angle (~18 deg half-throttle -> ~42 deg full-throttle).
 * - Releasing throttle lets rear tyres hook back up naturally rather than sliding on rails.
 * - Responsive countersteer authority and gentle high-angle spin catch (when assist is ON).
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

  const counterSteering =
    Math.abs(rawSteerInput) > 0.08 &&
    absSlip > 0.08 &&
    Math.sign(rawSteerInput) === driftSign;
  const steeringIntoDrift =
    Math.abs(rawSteerInput) > 0.12 &&
    absSlip > 0.1 &&
    Math.sign(rawSteerInput) !== driftSign;

  let torque = 0;

  // 1. Handbrake initiation kick (requires real momentum + steering input)
  if (handbrake && Math.abs(rawSteerInput) > 0.1 && forwardSpeedMps > 5.0) {
    const hbSpeedScale = clamp((forwardSpeedMps - 5.0) / 14, 0.45, 1.0);
    torque += -rawSteerInput * 2350 * hbSpeedScale;
  }

  // 2. Active countersteer authority — sharp & tactile ON-THROTTLE and OFF-THROTTLE
  if (counterSteering) {
    const snapStrength = clamp(Math.abs(rawSteerInput), 0.15, 1.0);
    const highSpeedAuthority = clamp(speed / 16.5, 0.95, 2.25);
    const slipBonus = 1 + clamp(absSlip / 0.88, 0, 0.5);

    torque += -rawSteerInput * (2750 + snapStrength * 2450) * highSpeedAuthority * slipBonus;

    if (Math.sign(yawRateRadPerSec) === driftSign) {
      torque += -yawRateRadPerSec * (1750 + highSpeedAuthority * 620);
    }
  } else {
    // 3. Natural power-oversteer kick when pushing hard throttle + steering (scaled by load)
    if (throttle > 0.45 && Math.abs(rawSteerInput) > 0.22 && speed > 7.5 && absSlip < 0.42) {
      const initFade = clamp(1 - absSlip / 0.44, 0.2, 1.0);
      const powerExcess = clamp((throttle - 0.35) / 0.65, 0, 1);
      torque += -rawSteerInput * powerExcess * 1180 * initFade;
    }

    // 4. Subtle front bite assistance at low slip (lets real front Pacejka tyres do the main work)
    if (absSlip <= 0.1 && Math.abs(rawSteerInput) > 0.08 && speed > 9) {
      const gripTurnFactor = clamp((speed - 9) / 24, 0.2, 1.0);
      torque += -rawSteerInput * 540 * gripTurnFactor;
    }

    // 5. Throttle-modulated drift balance (hands-off stays subtle; real angle comes from throttle + steering!)
    if (absSlip >= 0.13 && throttle > 0.25) {
      // Half-throttle holds ~20–24 deg; full-throttle + turn-in stretches out to ~38–44 deg!
      const throttleAngle = 0.28 + clamp(throttle, 0, 1) * 0.28; // ~16 deg -> ~32 deg
      const targetSlipRad = steeringIntoDrift
        ? throttleAngle + 0.08 + Math.abs(rawSteerInput) * 0.14 // up to ~44 deg
        : throttleAngle; // neutral steer depends directly on throttle!

      const angleError = targetSlipRad - absSlip;
      if (angleError > 0) {
        const speedFactor = clamp((speed - 5.5) / 13, 0.35, 1.0);
        // Lighter assist torque than before so chassis inertia and rear tyres drive the feel
        const assistGain = steeringIntoDrift ? 2300 : 1750;
        torque += driftSign * clamp(angleError, 0, 0.38) * throttle * assistGain * speedFactor;
      } else if (assistEnabled && absSlip > 0.68) {
        // Progressive high-angle spin catch past ~39 deg (firm enough to prevent frustrating spins,
        // soft enough that you genuinely feel the rear pushing wide and want to countersteer!)
        const excess = absSlip - 0.68;
        const spinCatchScale = clamp(speed / 19, 0.9, 1.85);
        torque +=
          -driftSign *
          (clamp(excess, 0, 0.55) * 9200 + excess * excess * 11500) *
          spinCatchScale;
      }
    } else if (assistEnabled && absSlip > 0.36) {
      // Off-throttle natural recovery: tyres bite back smoothly without artificial snap
      const recoverScale = clamp(speed / 19, 0.75, 1.55);
      torque += -driftSign * clamp(absSlip - 0.3, 0, 0.6) * 3400 * recoverScale;
    }
  }

  // Natural yaw inertia damping (slightly looser than before so transitions have authentic weight!)
  const straightLineCalm = absSlip < 0.07 && Math.abs(rawSteerInput) < 0.08;
  const baseDamp = counterSteering
    ? 240
    : straightLineCalm
      ? 720
      : assistEnabled
        ? 440
        : 180;
  torque += -yawRateRadPerSec * baseDamp;

  return clamp(torque, -13500, 13500);
}

/**
 * Progressive post-step anti-spin yaw rate governor (rad/s).
 * Gives full natural yaw freedom all the way up to ~38 deg, then smoothly tapers excessive
 * spin-in velocity past ~45.5 deg while keeping active countersteer 100% unrestricted.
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
  if (absSlip < 0.66) {
    // Below ~38 deg: 100% natural, unassisted yaw physics & real chassis momentum
    return currentYawRate;
  }

  const driftSign = Math.sign(slipAngleRad); // -1 = right drift (spin yaw < 0), +1 = left drift (spin yaw > 0)
  const spinRate = currentYawRate * driftSign; // positive means spinning DEEPER into the drift

  // NEVER restrict countersteer yaw (spinRate <= 0 means nose is straightening/transitioning!)
  const activelyCountering =
    Math.abs(rawSteerInput) > 0.08 && Math.sign(rawSteerInput) === driftSign;
  if (spinRate <= 0 || activelyCountering) {
    return currentYawRate;
  }

  // Smoothly taper max allowed spin-in yaw velocity from 1.35 rad/s at 38 deg down to 0 at 45.5 deg (0.795 rad)
  if (absSlip < 0.795) {
    const t = (absSlip - 0.66) / (0.795 - 0.66);
    const maxSpinRate = 1.35 * (1 - t);
    if (spinRate > maxSpinRate) {
      return driftSign * maxSpinRate;
    }
    return currentYawRate;
  }

  // Past 45.5 deg: softly catch over-rotation without snapping like an arcade wall
  const excess = Math.min(0.45, absSlip - 0.795);
  const gentlePullBack = -driftSign * (0.18 + excess * 1.15);
  return gentlePullBack;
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
    gripScale *= 1.2;
  }

  if (isRear && handbrakeActive) {
    gripScale *= HERO_CAR_SPEC.handbrakeRearGripScale;
  }
  if (isRear && clutchKickBurst) {
    gripScale *= 0.52;
  }

  const maxTractionN = normalLoadN * baseParams.D * gripScale;
  const maxLongTractionN = maxTractionN * (isRear ? 1.76 : 1.25);
  const longForceN = clamp(requestedLongForceN, -maxLongTractionN, maxLongTractionN);

  const longRatio = clamp(Math.abs(requestedLongForceN) / Math.max(maxLongTractionN, 1), 0, 1.8);
  const slideFactor = clamp((Math.abs(slipAngleRad) - 0.08) / 0.34, 0, 1);
  const rearPowerSlipScale = isRear
    ? isCounterSteering
      ? clamp(1 - clamp(throttle, 0, 1) * 0.22, 0.66, 1.0)
      : clamp(1 - clamp(throttle, 0, 1) * (0.26 + slideFactor * 0.42), 0.32, 1.0)
    : 1.0;

  const lateralAvailability = isRear
    ? clamp(
        Math.sqrt(Math.max(0.18, 1 - Math.min(longRatio, 0.92) * Math.min(longRatio, 0.92))) *
          rearPowerSlipScale,
        isCounterSteering ? 0.5 : 0.22,
        1.0
      )
    : clamp(
        Math.sqrt(Math.max(0.5, 1 - Math.min(longRatio, 0.82) * Math.min(longRatio, 0.82))),
        0.72,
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
