import { clamp } from './tyrePhysics';
import type { VehicleTelemetry } from './types';

export interface EngineAudioParams {
  subFreqHz: number;
  coreFreqHz: number;
  growlFreqHz: number;
  filterCutoffHz: number;
  engineGain: number;
  intakeFreqHz: number;
  intakeGain: number;
  scrubFreqHz: number;
  scrubGain: number;
  howlFreqHz: number;
  howlGain: number;
  exhaustLoad: number;
}

/**
 * Pure, deterministic acoustic model for the Kuroda RS-7 inline-6 twin-turbo exhaust,
 * intake induction roar, gear-shift torque cut, and dual-layer asphalt tyre scrub.
 *
 * Key acoustic safeguards against "mosquito/buzzer" tones:
 * - Pitch follows a sub-linear warm curve capped at low, chesty exhaust fundamentals (<= 176 Hz core).
 * - Higher gears (5th/6th) emphasize deep bass and keep filter cutoffs relaxed and muscular.
 * - No high-frequency sine-wave turbo whine; only warm low-mid intake/exhaust air flow.
 * - Tyre audio uses wide asphalt rubber scrub (420–620 Hz) + gentle low-volume howl (< 1000 Hz).
 */
export function computeEngineAudioParams(
  tel: Pick<
    VehicleTelemetry,
    | 'rpm'
    | 'maxRpm'
    | 'gear'
    | 'throttle'
    | 'speedKmh'
    | 'slipAngleDeg'
    | 'handbrake'
    | 'isAirborne'
    | 'isShifting'
    | 'shiftDirection'
    | 'revLimiterActive'
  > & { idleRpm?: number }
): EngineAudioParams {
  const idleRpm = tel.idleRpm ?? 950;
  const maxRpm = Math.max(tel.maxRpm || 8500, idleRpm + 1000);
  const rpmNorm = clamp((tel.rpm - idleRpm) / (maxRpm - idleRpm), 0, 1);

  // Smooth sub-linear pitch curve so upper RPM stays rich & throaty instead of thin/nasal
  const pitchCurve = Math.pow(rpmNorm, 0.84);

  // Deep overdrive tone shift in 5th & 6th gears so top gear sounds refined and muscular
  const gearToneScale =
    tel.gear >= 6 ? 0.86 : tel.gear === 5 ? 0.92 : tel.gear === 4 ? 0.96 : 1.0;

  const coreFreqHz = (52 + pitchCurve * 124) * gearToneScale; // ~52 Hz idle -> ~151–176 Hz redline
  const subFreqHz = coreFreqHz * 0.5; // ~26 Hz idle -> ~75–88 Hz chesty sub-exhaust
  const growlFreqHz = coreFreqHz * 1.497; // Classic warm inline-6 fifth harmonic interval

  const load = clamp(tel.throttle * (0.4 + 0.6 * rpmNorm), 0, 1);
  const isUpshiftCut = tel.isShifting && tel.shiftDirection === 1;
  const isDownshiftBlip = tel.isShifting && tel.shiftDirection === -1;

  // Dual-stage lowpass filter ceiling strictly below 920 Hz (zero harsh sawtooth/mosquito buzz!)
  const gearFilterScale = tel.gear >= 6 ? 0.8 : tel.gear === 5 ? 0.88 : 1.0;
  let filterCutoffHz = (210 + pitchCurve * 440 + load * 260) * gearFilterScale;
  if (isUpshiftCut) {
    filterCutoffHz = Math.min(filterCutoffHz, 240);
  } else if (isDownshiftBlip) {
    filterCutoffHz = Math.min(920, filterCutoffHz + 180);
  }
  filterCutoffHz = clamp(filterCutoffHz, 175, 920);

  // Engine volume reacts organically to throttle load & cuts crisply during upshift
  let engineGain = 0.22 + load * 0.22 + rpmNorm * 0.08;
  if (isUpshiftCut) {
    engineGain *= 0.34;
  } else if (isDownshiftBlip) {
    engineGain = Math.min(0.54, engineGain * 1.18);
  }

  // Warm open-intake air rush (low-mid bandpass pink noise, never shrill)
  const intakeFreqHz = clamp(210 + pitchCurve * 260 + load * 90, 200, 560);
  const intakeGain = isUpshiftCut ? 0.02 : load * (0.045 + rpmNorm * 0.055);

  // Dual-layer asphalt tyre audio: broad warm rubber scrub + gentle low-pitch tyre howl
  const absSlip = Math.abs(tel.slipAngleDeg);
  const speedScale = clamp((tel.speedKmh - 14) / 45, 0, 1);
  const slipScale = clamp((absSlip - 8) / 28, 0, 1);
  const hbBoost = tel.handbrake && tel.speedKmh > 12 ? 0.45 : 0;
  const tyreIntensity = tel.isAirborne ? 0 : clamp((slipScale + hbBoost) * speedScale, 0, 1);

  const scrubFreqHz = 410 + slipScale * 210; // 410–620 Hz gritty tarmac scrub
  const scrubGain = tyreIntensity * 0.16;

  // Gentle soft howl only on deeper slides (> 16 deg), strictly below 980 Hz
  const deepSlip = clamp((absSlip - 16) / 24, 0, 1);
  const howlFreqHz = 780 + deepSlip * 185; // 780–965 Hz warm rubber howl
  const howlGain = tel.isAirborne ? 0 : deepSlip * speedScale * 0.032;

  return {
    subFreqHz,
    coreFreqHz,
    growlFreqHz,
    filterCutoffHz,
    engineGain,
    intakeFreqHz,
    intakeGain,
    scrubFreqHz,
    scrubGain,
    howlFreqHz,
    howlGain,
    exhaustLoad: load,
  };
}
