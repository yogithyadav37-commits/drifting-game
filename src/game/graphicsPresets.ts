import { clamp } from './tyrePhysics';
import type { DrivingSettings, GraphicsQuality, TimeOfDay } from './types';

export const SETTINGS_STORAGE_KEY = 'apex_drift_settings_v2';

export interface TimeOfDayPreset {
  id: TimeOfDay;
  label: string;
  zenithHex: number;
  midSkyHex: number;
  horizonHex: number;
  sunsetHex: number;
  sunCoreHex: number;
  sunDir: [number, number, number];
  cloudTintHex: number;
  cloudStrength: number;
  sunsetSpreadStrength: number;
  starsStrength: number;
  backgroundHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyHex: number;
  keyIntensity: number;
  keyOffset: [number, number, number];
  rimHex: number;
  rimIntensity: number;
  rimOffset: [number, number, number];
  exposure: number;
  envIntensity: number;
  outerGroundHex: number;
  farRidgeHex: number;
  nearRidgeHex: number;
  floodLampEmissive: number;
  floodHaloOpacity: number;
  underGlowEmissive: number;
  gantryGlowEmissive: number;
  beaconVisible: boolean;
  headlightEmissive: number;
  headlightBeamOpacity: number;
  headlightSpotIntensity: number;
  rearGlowScale: number;
}

export interface QualityPreset {
  id: GraphicsQuality;
  label: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  bloomAllowed: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  motionBlurAllowed: boolean;
  motionBlurMax: number;
  smokePoolLimit: number;
  propShadows: boolean;
  secondaryDetailsVisible: boolean;
  headlightSpotEnabled: boolean;
  lodTier: 0 | 1 | 2;
}

export const DEFAULT_DRIVING_SETTINGS: DrivingSettings = {
  countersteerAssist: true,
  transmission: 'auto',
  cameraMode: 'drift',
  speedUnit: 'kmh',
  steerSensitivity: 1.0,
  audioMuted: false,
  timeOfDay: 'dusk',
  graphicsQuality: 'high',
  bloomEnabled: true,
  motionBlurEnabled: true,
  musicEnabled: true,
  masterVolume: 0.78,
  engineVolume: 0.88,
  sfxVolume: 0.84,
  musicVolume: 0.46,
};

export const TIME_OF_DAY_ORDER: readonly TimeOfDay[] = ['day', 'dusk', 'night'] as const;
export const GRAPHICS_QUALITY_ORDER: readonly GraphicsQuality[] = ['low', 'medium', 'high'] as const;

export const TIME_OF_DAY_PRESETS: Record<TimeOfDay, TimeOfDayPreset> = {
  day: {
    id: 'day',
    label: 'DAY',
    zenithHex: 0x1d52a6,
    midSkyHex: 0x5c9ce0,
    horizonHex: 0xd8e8f6,
    sunsetHex: 0xffe8c2,
    sunCoreHex: 0xfff8e6,
    sunDir: [0.46, 0.72, -0.52],
    cloudTintHex: 0xeef5fc,
    cloudStrength: 0.16,
    sunsetSpreadStrength: 0.24,
    starsStrength: 0.0,
    backgroundHex: 0x89b4df,
    fogHex: 0xb7cde3,
    fogDensity: 0.00062,
    hemiSkyHex: 0xbcd8ff,
    hemiGroundHex: 0x3b4452,
    hemiIntensity: 1.38,
    keyHex: 0xfff6e5,
    keyIntensity: 2.75,
    keyOffset: [38, 68, -42],
    rimHex: 0x9cc4f4,
    rimIntensity: 0.78,
    rimOffset: [-42, 34, 40],
    exposure: 1.06,
    envIntensity: 1.15,
    outerGroundHex: 0x2a3441,
    farRidgeHex: 0x4b627f,
    nearRidgeHex: 0x35465c,
    floodLampEmissive: 0.22,
    floodHaloOpacity: 0.0,
    underGlowEmissive: 0.45,
    gantryGlowEmissive: 1.1,
    beaconVisible: false,
    headlightEmissive: 0.7,
    headlightBeamOpacity: 0.0,
    headlightSpotIntensity: 0.0,
    rearGlowScale: 0.34,
  },
  dusk: {
    id: 'dusk',
    label: 'DUSK',
    zenithHex: 0x111a34,
    midSkyHex: 0x253258,
    horizonHex: 0x5c3c5a,
    sunsetHex: 0xe8693c,
    sunCoreHex: 0xffd7a8,
    sunDir: [0.38, 0.11, -0.92],
    cloudTintHex: 0x5c4a7a,
    cloudStrength: 0.18,
    sunsetSpreadStrength: 0.85,
    starsStrength: 0.16,
    backgroundHex: 0x161928,
    fogHex: 0x1b1d2c,
    fogDensity: 0.00142,
    hemiSkyHex: 0x88a8de,
    hemiGroundHex: 0x241c28,
    hemiIntensity: 1.05,
    keyHex: 0xffb878,
    keyIntensity: 2.45,
    keyOffset: [-32, 42, -36],
    rimHex: 0x5c96ea,
    rimIntensity: 1.08,
    rimOffset: [42, 26, 44],
    exposure: 1.14,
    envIntensity: 0.92,
    outerGroundHex: 0x131720,
    farRidgeHex: 0x171b2d,
    nearRidgeHex: 0x121622,
    floodLampEmissive: 3.0,
    floodHaloOpacity: 0.72,
    underGlowEmissive: 2.2,
    gantryGlowEmissive: 2.2,
    beaconVisible: true,
    headlightEmissive: 2.6,
    headlightBeamOpacity: 0.68,
    headlightSpotIntensity: 14.0,
    rearGlowScale: 1.0,
  },
  night: {
    id: 'night',
    label: 'NIGHT',
    zenithHex: 0x040711,
    midSkyHex: 0x091022,
    horizonHex: 0x161c2f,
    sunsetHex: 0x2a3554,
    sunCoreHex: 0xd8e8ff,
    sunDir: [0.52, 0.36, -0.77],
    cloudTintHex: 0x1a243d,
    cloudStrength: 0.08,
    sunsetSpreadStrength: 0.16,
    starsStrength: 0.96,
    backgroundHex: 0x070a14,
    fogHex: 0x0b101d,
    fogDensity: 0.00168,
    hemiSkyHex: 0x5274b5,
    hemiGroundHex: 0x141620,
    hemiIntensity: 0.84,
    keyHex: 0x9cc0f8,
    keyIntensity: 1.65,
    keyOffset: [-28, 48, -32],
    rimHex: 0xff8a5c,
    rimIntensity: 0.62,
    rimOffset: [40, 22, 44],
    exposure: 1.08,
    envIntensity: 0.68,
    outerGroundHex: 0x0b0e16,
    farRidgeHex: 0x0d1220,
    nearRidgeHex: 0x090c16,
    floodLampEmissive: 4.4,
    floodHaloOpacity: 0.96,
    underGlowEmissive: 3.2,
    gantryGlowEmissive: 3.1,
    beaconVisible: true,
    headlightEmissive: 4.0,
    headlightBeamOpacity: 0.96,
    headlightSpotIntensity: 48.0,
    rearGlowScale: 1.35,
  },
};

export const QUALITY_PRESETS: Record<GraphicsQuality, QualityPreset> = {
  low: {
    id: 'low',
    label: 'LOW',
    maxPixelRatio: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    bloomAllowed: false,
    bloomStrength: 0.0,
    bloomThreshold: 0.94,
    bloomRadius: 0.35,
    motionBlurAllowed: false,
    motionBlurMax: 0.0,
    smokePoolLimit: 48,
    propShadows: false,
    secondaryDetailsVisible: false,
    headlightSpotEnabled: false,
    lodTier: 0,
  },
  medium: {
    id: 'medium',
    label: 'MED',
    maxPixelRatio: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    bloomAllowed: true,
    bloomStrength: 0.34,
    bloomThreshold: 0.92,
    bloomRadius: 0.38,
    motionBlurAllowed: true,
    motionBlurMax: 0.42,
    smokePoolLimit: 84,
    propShadows: false,
    secondaryDetailsVisible: true,
    headlightSpotEnabled: true,
    lodTier: 1,
  },
  high: {
    id: 'high',
    label: 'HIGH',
    maxPixelRatio: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    bloomAllowed: true,
    bloomStrength: 0.48,
    bloomThreshold: 0.9,
    bloomRadius: 0.44,
    motionBlurAllowed: true,
    motionBlurMax: 0.62,
    smokePoolLimit: 112,
    propShadows: true,
    secondaryDetailsVisible: true,
    headlightSpotEnabled: true,
    lodTier: 2,
  },
};

export function nextTimeOfDay(current: TimeOfDay): TimeOfDay {
  const idx = TIME_OF_DAY_ORDER.indexOf(current);
  return TIME_OF_DAY_ORDER[(idx + 1) % TIME_OF_DAY_ORDER.length];
}

/**
 * Pure radial speed-motion-blur intensity curve (0..maxStrength).
 * Zero blur at parking/low speeds (< 55 km/h) so car & track stay razor-sharp;
 * smooth ramp up to exhilarating peripheral speed streak at 165+ km/h or deep high-speed slides.
 */
export function computeMotionBlurAmount(
  speedKmh: number,
  absSlipAngleDeg: number,
  enabled: boolean,
  maxStrength: number
): number {
  if (!enabled || maxStrength <= 0 || speedKmh <= 55) return 0;
  const speedNorm = clamp((speedKmh - 55) / 135, 0, 1);
  const driftBoost = clamp((absSlipAngleDeg - 14) / 36, 0, 1) * 0.22 * speedNorm;
  const curved = Math.pow(speedNorm, 1.35) * 0.85 + driftBoost;
  return clamp(curved, 0, 1) * maxStrength;
}

export function sanitizeDrivingSettings(raw: unknown): DrivingSettings {
  const base = { ...DEFAULT_DRIVING_SETTINGS };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.countersteerAssist === 'boolean') base.countersteerAssist = obj.countersteerAssist;
  if (obj.transmission === 'auto' || obj.transmission === 'manual') {
    base.transmission = obj.transmission;
  }
  if (
    obj.cameraMode === 'drift' ||
    obj.cameraMode === 'chase' ||
    obj.cameraMode === 'hood' ||
    obj.cameraMode === 'orbit'
  ) {
    base.cameraMode = obj.cameraMode;
  }
  if (obj.speedUnit === 'kmh' || obj.speedUnit === 'mph') base.speedUnit = obj.speedUnit;
  if (typeof obj.steerSensitivity === 'number' && Number.isFinite(obj.steerSensitivity)) {
    base.steerSensitivity = clamp(obj.steerSensitivity, 0.5, 1.6);
  }
  if (typeof obj.audioMuted === 'boolean') base.audioMuted = obj.audioMuted;
  if (obj.timeOfDay === 'day' || obj.timeOfDay === 'dusk' || obj.timeOfDay === 'night') {
    base.timeOfDay = obj.timeOfDay;
  }
  if (
    obj.graphicsQuality === 'low' ||
    obj.graphicsQuality === 'medium' ||
    obj.graphicsQuality === 'high'
  ) {
    base.graphicsQuality = obj.graphicsQuality;
  }
  if (typeof obj.bloomEnabled === 'boolean') base.bloomEnabled = obj.bloomEnabled;
  if (typeof obj.motionBlurEnabled === 'boolean') base.motionBlurEnabled = obj.motionBlurEnabled;
  if (typeof obj.musicEnabled === 'boolean') base.musicEnabled = obj.musicEnabled;
  if (typeof obj.masterVolume === 'number' && Number.isFinite(obj.masterVolume)) {
    base.masterVolume = clamp(obj.masterVolume, 0, 1);
  }
  if (typeof obj.engineVolume === 'number' && Number.isFinite(obj.engineVolume)) {
    base.engineVolume = clamp(obj.engineVolume, 0, 1);
  }
  if (typeof obj.sfxVolume === 'number' && Number.isFinite(obj.sfxVolume)) {
    base.sfxVolume = clamp(obj.sfxVolume, 0, 1);
  }
  if (typeof obj.musicVolume === 'number' && Number.isFinite(obj.musicVolume)) {
    base.musicVolume = clamp(obj.musicVolume, 0, 1);
  }

  return base;
}

export function loadDrivingSettings(
  storage?: Pick<Storage, 'getItem'> | null
): DrivingSettings {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return { ...DEFAULT_DRIVING_SETTINGS };
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DRIVING_SETTINGS };
    return sanitizeDrivingSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DRIVING_SETTINGS };
  }
}

export function saveDrivingSettings(
  settings: DrivingSettings,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeDrivingSettings(settings)));
  } catch {
    // Ignore storage quota or privacy-mode failures cleanly
  }
}
