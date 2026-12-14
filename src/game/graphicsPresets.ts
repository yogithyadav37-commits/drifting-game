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
  carModel: 'r34',
  trackId: 'free_roam',
  sessionMode: 'free_roam',
  ghostEnabled: true,
};

export const TIME_OF_DAY_ORDER: readonly TimeOfDay[] = ['day', 'dusk', 'night'] as const;
export const GRAPHICS_QUALITY_ORDER: readonly GraphicsQuality[] = ['low', 'medium', 'high'] as const;

export const TIME_OF_DAY_PRESETS: Record<TimeOfDay, TimeOfDayPreset> = {
  day: {
    id: 'day',
    label: 'DAY',
    zenithHex: 0x2662b8,
    midSkyHex: 0x6ea9e2,
    horizonHex: 0xdbe8f4,
    sunsetHex: 0xfff0d4,
    sunCoreHex: 0xfffaf0,
    sunDir: [0.46, 0.72, -0.52],
    cloudTintHex: 0xf4f8fc,
    cloudStrength: 0.22,
    sunsetSpreadStrength: 0.16,
    starsStrength: 0.0,
    backgroundHex: 0x9ec0df,
    fogHex: 0xc2d5e6,
    fogDensity: 0.00048,
    hemiSkyHex: 0xc6ddfa,
    hemiGroundHex: 0x4b5346,
    hemiIntensity: 1.28,
    keyHex: 0xfff7e8,
    keyIntensity: 2.55,
    keyOffset: [42, 72, -46],
    rimHex: 0xa6c8ee,
    rimIntensity: 0.55,
    rimOffset: [-42, 34, 40],
    exposure: 1.0,
    envIntensity: 0.52,
    outerGroundHex: 0x5c6b4e,
    farRidgeHex: 0x6a8096,
    nearRidgeHex: 0x4b5f52,
    floodLampEmissive: 0.12,
    floodHaloOpacity: 0.0,
    underGlowEmissive: 0.25,
    gantryGlowEmissive: 0.55,
    beaconVisible: false,
    headlightEmissive: 0.55,
    headlightBeamOpacity: 0.0,
    headlightSpotIntensity: 0.0,
    rearGlowScale: 0.38,
  },
  dusk: {
    id: 'dusk',
    label: 'DUSK',
    zenithHex: 0x1c3562,
    midSkyHex: 0x4c6896,
    horizonHex: 0xbd8874,
    sunsetHex: 0xe68b52,
    sunCoreHex: 0xffe0b2,
    sunDir: [0.42, 0.19, -0.88],
    cloudTintHex: 0xa48c98,
    cloudStrength: 0.22,
    sunsetSpreadStrength: 0.62,
    starsStrength: 0.06,
    backgroundHex: 0x4a556e,
    fogHex: 0x766c72,
    fogDensity: 0.00072,
    hemiSkyHex: 0xaac0e4,
    hemiGroundHex: 0x3b3834,
    hemiIntensity: 1.12,
    keyHex: 0xffd09c,
    keyIntensity: 2.35,
    keyOffset: [-34, 46, -40],
    rimHex: 0x7ba4d8,
    rimIntensity: 0.62,
    rimOffset: [42, 28, 44],
    exposure: 1.02,
    envIntensity: 0.44,
    outerGroundHex: 0x46523d,
    farRidgeHex: 0x4c5870,
    nearRidgeHex: 0x37433c,
    floodLampEmissive: 1.5,
    floodHaloOpacity: 0.24,
    underGlowEmissive: 1.15,
    gantryGlowEmissive: 0.95,
    beaconVisible: false,
    headlightEmissive: 1.9,
    headlightBeamOpacity: 0.38,
    headlightSpotIntensity: 12.0,
    rearGlowScale: 0.85,
  },
  night: {
    id: 'night',
    label: 'NIGHT',
    zenithHex: 0x050914,
    midSkyHex: 0x0b1326,
    horizonHex: 0x192238,
    sunsetHex: 0x26324d,
    sunCoreHex: 0xd8e6fa,
    sunDir: [0.52, 0.36, -0.77],
    cloudTintHex: 0x1c2740,
    cloudStrength: 0.08,
    sunsetSpreadStrength: 0.14,
    starsStrength: 0.92,
    backgroundHex: 0x080c16,
    fogHex: 0x0e1422,
    fogDensity: 0.00128,
    hemiSkyHex: 0x6280b8,
    hemiGroundHex: 0x1b2028,
    hemiIntensity: 0.92,
    keyHex: 0xb2cef4,
    keyIntensity: 1.55,
    keyOffset: [-28, 52, -32],
    rimHex: 0xd8a884,
    rimIntensity: 0.45,
    rimOffset: [40, 24, 44],
    exposure: 1.02,
    envIntensity: 0.34,
    outerGroundHex: 0x1b241b,
    farRidgeHex: 0x141b2c,
    nearRidgeHex: 0x11191a,
    floodLampEmissive: 2.6,
    floodHaloOpacity: 0.46,
    underGlowEmissive: 1.7,
    gantryGlowEmissive: 1.4,
    beaconVisible: true,
    headlightEmissive: 3.0,
    headlightBeamOpacity: 0.72,
    headlightSpotIntensity: 38.0,
    rearGlowScale: 1.12,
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
    bloomThreshold: 1.15,
    bloomRadius: 0.25,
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
    bloomStrength: 0.14,
    bloomThreshold: 1.1,
    bloomRadius: 0.28,
    motionBlurAllowed: true,
    motionBlurMax: 0.34,
    smokePoolLimit: 96,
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
    bloomStrength: 0.2,
    bloomThreshold: 1.06,
    bloomRadius: 0.32,
    motionBlurAllowed: true,
    motionBlurMax: 0.48,
    smokePoolLimit: 140,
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
  if (obj.carModel === 'r34' || obj.carModel === 'rx7' || obj.carModel === 's15') {
    base.carModel = obj.carModel;
  }
  if (
    obj.trackId === 'free_roam' ||
    obj.trackId === 'city_night' ||
    obj.trackId === 'mountain_pass' ||
    obj.trackId === 'docks' ||
    obj.trackId === 'desert' ||
    obj.trackId === 'snow'
  ) {
    base.trackId = obj.trackId;
  }
  if (
    obj.sessionMode === 'free_roam' ||
    obj.sessionMode === 'drift' ||
    obj.sessionMode === 'time_trial'
  ) {
    base.sessionMode = obj.sessionMode;
  }
  if (base.trackId === 'free_roam') {
    base.sessionMode = 'free_roam';
  } else if (base.sessionMode === 'free_roam') {
    base.sessionMode = 'drift';
  }
  if (typeof obj.ghostEnabled === 'boolean') {
    base.ghostEnabled = obj.ghostEnabled;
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
