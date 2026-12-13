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
  windFreqHz: number;
  windGain: number;
  turboSpoolFreqHz: number;
  turboSpoolGain: number;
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

  // Warm aerodynamic wind rush scaling subtly above 65 km/h
  const windNorm = clamp((tel.speedKmh - 65) / 145, 0, 1);
  const windFreqHz = 260 + windNorm * 320;
  const windGain = windNorm * windNorm * 0.065;

  // Subtle warm air-turbine spool breath (bandpass pink noise strictly <= 860 Hz, never shrill!)
  const spoolNorm = isUpshiftCut ? 0 : clamp((rpmNorm - 0.28) / 0.72, 0, 1) * tel.throttle;
  const turboSpoolFreqHz = clamp(520 + spoolNorm * 320, 520, 860);
  const turboSpoolGain = spoolNorm * 0.032;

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
    windFreqHz,
    windGain,
    turboSpoolFreqHz,
    turboSpoolGain,
    exhaustLoad: load,
  };
}

export interface AudioMixSettings {
  audioMuted: boolean;
  musicEnabled: boolean;
  masterVolume: number;
  engineVolume: number;
  sfxVolume: number;
  musicVolume: number;
}

export interface AudioBusGains {
  masterGain: number;
  engineBusGain: number;
  sfxBusGain: number;
  musicBusGain: number;
}

export function computeAudioBusGains(mix: AudioMixSettings, paused: boolean): AudioBusGains {
  if (paused || mix.audioMuted) {
    return { masterGain: 0, engineBusGain: 0, sfxBusGain: 0, musicBusGain: 0 };
  }
  const curve = (v: number) => Math.pow(clamp(v, 0, 1), 1.35);
  return {
    masterGain: 0.42 * curve(mix.masterVolume),
    engineBusGain: 1.0 * curve(mix.engineVolume),
    sfxBusGain: 1.0 * curve(mix.sfxVolume),
    musicBusGain: mix.musicEnabled ? 0.34 * curve(mix.musicVolume) : 0,
  };
}

export interface MusicStepParams {
  kickHit: boolean;
  snareHit: boolean;
  hatHit: boolean;
  hatAccent: boolean;
  bassFreqHz: number;
  arpFreqHz: number | null;
  padChordHz: number[] | null;
  filterCutoffHz: number;
}

// 4-bar D-minor nocturnal motorsport synth progression (64 sixteenth-note steps)
const BAR_ROOT_MIDI = [38, 34, 31, 33]; // D2, Bb1, G1, A1
const BAR_PAD_CHORDS_MIDI = [
  [50, 53, 57], // Dm
  [46, 50, 53], // Bb
  [43, 46, 50], // Gm
  [45, 49, 52], // A
];
const ARP_OFFSETS_SEMITONES = [12, 15, 19, 24, 19, 15, 17, 19];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Deterministic 64-step procedural motorsport dark-synth soundtrack step evaluator.
 * Filter cutoff remains strictly warm (460–1160 Hz) so the music adds pulse & atmosphere
 * without ever competing with or muddying the inline-6 exhaust note.
 */
export function computeMusicStepParams(
  stepIndex: number,
  speedKmh: number,
  isDrifting: boolean,
  comboMultiplier: number
): MusicStepParams {
  const step = ((Math.floor(stepIndex) % 64) + 64) % 64;
  const bar = Math.floor(step / 16);
  const beatStep = step % 16;

  const rootMidi = BAR_ROOT_MIDI[bar];
  const octaveJump = beatStep % 4 === 2 ? 12 : 0;
  const bassFreqHz = midiToHz(rootMidi + octaveJump);

  const kickHit = beatStep === 0 || beatStep === 4 || beatStep === 8 || beatStep === 12;
  const snareHit = beatStep === 4 || beatStep === 12;
  const hatHit = beatStep % 2 === 1 || (isDrifting && beatStep % 4 === 2);
  const hatAccent = beatStep === 2 || beatStep === 6 || beatStep === 10 || beatStep === 14;

  const speedEnergy = clamp((speedKmh - 20) / 140, 0, 1);
  const driftEnergy = isDrifting ? clamp(0.35 + (comboMultiplier - 1) * 0.16, 0.35, 1) : 0;
  const energy = clamp(speedEnergy * 0.65 + driftEnergy * 0.55, 0, 1);

  const playArp = beatStep % 2 === 0 && (energy > 0.18 || beatStep % 4 === 0);
  const arpSemi = ARP_OFFSETS_SEMITONES[(step >> 1) % ARP_OFFSETS_SEMITONES.length];
  const arpFreqHz = playArp ? midiToHz(rootMidi + arpSemi) : null;

  const padChordHz = beatStep === 0 ? BAR_PAD_CHORDS_MIDI[bar].map(midiToHz) : null;

  const filterCutoffHz = clamp(460 + energy * 680, 460, 1160);

  return {
    kickHit,
    snareHit,
    hatHit,
    hatAccent,
    bassFreqHz,
    arpFreqHz,
    padChordHz,
    filterCutoffHz,
  };
}

