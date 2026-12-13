import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAudioBusGains,
  computeEngineAudioParams,
  computeMusicStepParams,
} from './audioModel';

const BASE_TEL = {
  rpm: 3200,
  maxRpm: 8500,
  gear: 3,
  throttle: 0.9,
  speedKmh: 75,
  slipAngleDeg: 0,
  handbrake: false,
  isAirborne: false,
  isShifting: false,
  shiftDirection: 0 as -1 | 0 | 1,
  revLimiterActive: false,
};

test('Engine audio stays warm and non-mosquito at high RPM and deeper in top gear', () => {
  const highRev3rd = computeEngineAudioParams({ ...BASE_TEL, gear: 3, rpm: 7600 });
  const topGear6th = computeEngineAudioParams({ ...BASE_TEL, gear: 6, rpm: 4200, speedKmh: 110 });
  const topGearHigh = computeEngineAudioParams({ ...BASE_TEL, gear: 6, rpm: 7600, speedKmh: 112 });

  assert.ok(
    highRev3rd.coreFreqHz <= 180,
    `core exhaust pitch must stay rich/throaty (<= 180 Hz), got ${highRev3rd.coreFreqHz}`
  );
  assert.ok(
    highRev3rd.filterCutoffHz <= 920,
    `warm lowpass filter must stay <= 920 Hz to prevent mosquito buzz, got ${highRev3rd.filterCutoffHz}`
  );
  assert.ok(
    topGear6th.coreFreqHz < 110,
    `6th gear cruise must be deep and relaxed (< 110 Hz), got ${topGear6th.coreFreqHz}`
  );
  assert.ok(
    topGearHigh.coreFreqHz < highRev3rd.coreFreqHz,
    'top gear overdrive should voice deeper than lower gears even at the same RPM'
  );
  assert.ok(
    topGearHigh.filterCutoffHz < highRev3rd.filterCutoffHz,
    'top gear filter should stay warmer than lower gears'
  );
});

test('Upshift cut audibly ducks engine gain & filter while downshift blip opens exhaust bark', () => {
  const steady = computeEngineAudioParams({ ...BASE_TEL, rpm: 6200, isShifting: false, shiftDirection: 0 });
  const upshiftCut = computeEngineAudioParams({ ...BASE_TEL, rpm: 5000, isShifting: true, shiftDirection: 1 });
  const downshiftBlip = computeEngineAudioParams({ ...BASE_TEL, rpm: 6200, isShifting: true, shiftDirection: -1 });

  assert.ok(
    upshiftCut.engineGain < steady.engineGain * 0.5,
    'upshift ignition cut must duck engine gain crisply'
  );
  assert.ok(
    upshiftCut.filterCutoffHz <= 250,
    `upshift cut should close exhaust filter cleanly, got ${upshiftCut.filterCutoffHz}`
  );
  assert.ok(
    downshiftBlip.filterCutoffHz > steady.filterCutoffHz,
    'downshift rev-match blip should briefly open exhaust filter'
  );
});

test('Tyre scrub audio stays warm asphalt texture below 1 kHz and mutes when airborne', () => {
  const sliding = computeEngineAudioParams({
    ...BASE_TEL,
    speedKmh: 68,
    slipAngleDeg: 32,
  });
  const airborne = computeEngineAudioParams({
    ...BASE_TEL,
    speedKmh: 68,
    slipAngleDeg: 32,
    isAirborne: true,
  });

  assert.ok(sliding.scrubGain > 0.08, 'drifting on asphalt should engage warm rubber scrub');
  assert.ok(sliding.scrubFreqHz < 650, `primary rubber scrub must stay warm (< 650 Hz), got ${sliding.scrubFreqHz}`);
  assert.ok(sliding.howlFreqHz < 980, `secondary tyre howl must stay below 980 Hz, got ${sliding.howlFreqHz}`);
  assert.ok(sliding.howlGain <= 0.035, 'secondary tyre howl must remain gentle and non-piercing');
  assert.equal(airborne.scrubGain, 0, 'airborne tyres must not scrub');
  assert.equal(airborne.howlGain, 0, 'airborne tyres must not howl');
});

test('Audio bus mixer respects mute, pause, music toggle, and independent channel sliders', () => {
  const active = computeAudioBusGains(
    {
      audioMuted: false,
      musicEnabled: true,
      masterVolume: 0.8,
      engineVolume: 0.9,
      sfxVolume: 0.7,
      musicVolume: 0.5,
    },
    false
  );
  assert.ok(active.masterGain > 0);
  assert.ok(active.engineBusGain > active.sfxBusGain);
  assert.ok(active.musicBusGain > 0);

  const musicOff = computeAudioBusGains(
    {
      audioMuted: false,
      musicEnabled: false,
      masterVolume: 0.8,
      engineVolume: 0.9,
      sfxVolume: 0.7,
      musicVolume: 0.5,
    },
    false
  );
  assert.equal(musicOff.musicBusGain, 0);
  assert.ok(musicOff.engineBusGain > 0);

  const paused = computeAudioBusGains(
    {
      audioMuted: false,
      musicEnabled: true,
      masterVolume: 1,
      engineVolume: 1,
      sfxVolume: 1,
      musicVolume: 1,
    },
    true
  );
  assert.equal(paused.masterGain, 0);
});

test('Procedural motorsport synth soundtrack stays warm, triggers snare backbeat & bar pad chords', () => {
  const barStart = computeMusicStepParams(0, 0, false, 1);
  const beatTwo = computeMusicStepParams(4, 90, false, 1);
  const driftStep = computeMusicStepParams(0, 130, true, 4);

  assert.equal(barStart.kickHit, true);
  assert.equal(barStart.snareHit, false);
  assert.ok(Array.isArray(barStart.padChordHz) && barStart.padChordHz.length === 3);
  assert.equal(beatTwo.snareHit, true);
  assert.equal(beatTwo.padChordHz, null);
  assert.ok(barStart.bassFreqHz > 50 && barStart.bassFreqHz < 90);
  assert.ok(driftStep.filterCutoffHz > barStart.filterCutoffHz);
  assert.ok(driftStep.filterCutoffHz <= 1160);
});

test('Aerodynamic wind rush scales at speed and turbo air-spool stays warm below 860 Hz', () => {
  const parked = computeEngineAudioParams({ ...BASE_TEL, speedKmh: 20, throttle: 0, rpm: 1000 });
  const boosted = computeEngineAudioParams({ ...BASE_TEL, speedKmh: 160, throttle: 1, rpm: 7400 });

  assert.equal(parked.windGain, 0);
  assert.equal(parked.turboSpoolGain, 0);
  assert.ok(boosted.windGain > 0.02);
  assert.ok(boosted.turboSpoolGain > 0.015);
  assert.ok(boosted.turboSpoolFreqHz <= 860, `turbo air spool must stay warm (<= 860 Hz), got ${boosted.turboSpoolFreqHz}`);
});


