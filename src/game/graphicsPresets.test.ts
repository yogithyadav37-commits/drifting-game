import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_DRIVING_SETTINGS,
  QUALITY_PRESETS,
  SETTINGS_STORAGE_KEY,
  TIME_OF_DAY_PRESETS,
  computeMotionBlurAmount,
  loadDrivingSettings,
  nextTimeOfDay,
  sanitizeDrivingSettings,
  saveDrivingSettings,
} from './graphicsPresets';

test('Time of Day presets transition cleanly from bright Day -> warm Dusk -> floodlit Night', () => {
  assert.equal(nextTimeOfDay('day'), 'dusk');
  assert.equal(nextTimeOfDay('dusk'), 'night');
  assert.equal(nextTimeOfDay('night'), 'day');

  // Daytime disables road headlight cones & floodlight halos while keeping high sun intensity
  assert.equal(TIME_OF_DAY_PRESETS.day.headlightBeamOpacity, 0);
  assert.equal(TIME_OF_DAY_PRESETS.day.floodHaloOpacity, 0);
  assert.ok(TIME_OF_DAY_PRESETS.day.keyIntensity > TIME_OF_DAY_PRESETS.night.keyIntensity);

  // Night maximizes headlight throw, floodlight bloom, and starfield while remaining readable
  assert.ok(TIME_OF_DAY_PRESETS.night.headlightBeamOpacity > TIME_OF_DAY_PRESETS.dusk.headlightBeamOpacity);
  assert.ok(TIME_OF_DAY_PRESETS.night.floodLampEmissive > TIME_OF_DAY_PRESETS.dusk.floodLampEmissive);
  assert.ok(TIME_OF_DAY_PRESETS.night.starsStrength > 0.8);
  assert.ok(TIME_OF_DAY_PRESETS.night.hemiIntensity >= 0.8);
});

test('Quality presets scale pixel ratio, shadow maps, bloom, and smoke budgets monotonically', () => {
  const { low, medium, high } = QUALITY_PRESETS;
  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.bloomAllowed, false);
  assert.equal(low.motionBlurAllowed, false);

  assert.ok(low.maxPixelRatio < medium.maxPixelRatio && medium.maxPixelRatio < high.maxPixelRatio);
  assert.ok(low.shadowMapSize < medium.shadowMapSize && medium.shadowMapSize < high.shadowMapSize);
  assert.ok(low.smokePoolLimit < medium.smokePoolLimit && medium.smokePoolLimit < high.smokePoolLimit);
  assert.ok(medium.bloomStrength < high.bloomStrength);
});

test('Speed motion blur stays zero below 55 km/h and scales smoothly with speed & drift angle', () => {
  assert.equal(computeMotionBlurAmount(0, 0, true, 0.62), 0);
  assert.equal(computeMotionBlurAmount(55, 25, true, 0.62), 0);
  assert.equal(computeMotionBlurAmount(180, 35, false, 0.62), 0);

  const cruise = computeMotionBlurAmount(110, 0, true, 0.62);
  const fastStraight = computeMotionBlurAmount(185, 0, true, 0.62);
  const fastDrift = computeMotionBlurAmount(185, 42, true, 0.62);

  assert.ok(cruise > 0 && cruise < fastStraight);
  assert.ok(fastDrift > fastStraight);
  assert.ok(fastDrift <= 0.62);
});

test('Settings localStorage persistence round-trips cleanly and guards corrupt values', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  assert.deepEqual(loadDrivingSettings(mockStorage), DEFAULT_DRIVING_SETTINGS);

  const custom = {
    ...DEFAULT_DRIVING_SETTINGS,
    timeOfDay: 'night' as const,
    graphicsQuality: 'medium' as const,
    bloomEnabled: false,
    musicEnabled: false,
    masterVolume: 0.65,
    musicVolume: 0.25,
  };
  saveDrivingSettings(custom, mockStorage);
  assert.ok(mem.has(SETTINGS_STORAGE_KEY));

  const restored = loadDrivingSettings(mockStorage);
  assert.equal(restored.timeOfDay, 'night');
  assert.equal(restored.graphicsQuality, 'medium');
  assert.equal(restored.bloomEnabled, false);
  assert.equal(restored.musicEnabled, false);
  assert.equal(restored.masterVolume, 0.65);
  assert.equal(restored.musicVolume, 0.25);

  // Corrupt or out-of-range fields sanitize safely to valid defaults/clamps
  const sanitized = sanitizeDrivingSettings({
    timeOfDay: 'midnight_invalid',
    graphicsQuality: 'ultra_invalid',
    masterVolume: 99,
    musicVolume: -5,
    steerSensitivity: NaN,
  });
  assert.equal(sanitized.timeOfDay, DEFAULT_DRIVING_SETTINGS.timeOfDay);
  assert.equal(sanitized.graphicsQuality, DEFAULT_DRIVING_SETTINGS.graphicsQuality);
  assert.equal(sanitized.masterVolume, 1);
  assert.equal(sanitized.musicVolume, 0);
  assert.equal(sanitized.steerSensitivity, DEFAULT_DRIVING_SETTINGS.steerSensitivity);
});
