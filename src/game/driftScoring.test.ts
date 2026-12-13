import test from 'node:test';
import assert from 'node:assert/strict';
import { awardPropSmashBonus, createInitialDriftState, stepDriftScoring } from './driftScoring';

test('Drift scoring initiates above threshold, scales with combo and clipping zone, and banks on clean exit', () => {
  let state = createInitialDriftState();

  // Straight driving should not trigger drift
  state = stepDriftScoring(state, {
    dt: 0.1,
    speedKmh: 90,
    slipAngleDeg: 3,
    groundedWheels: 4,
    wallImpactStrength: 0,
    inClippingZone: false,
  });
  assert.equal(state.isDrifting, false);
  assert.equal(state.currentScore, 0);

  // Sustained drift for 3 seconds escalates combo to 2x
  for (let i = 0; i < 30; i++) {
    state = stepDriftScoring(state, {
      dt: 0.1,
      speedKmh: 82,
      slipAngleDeg: 34,
      groundedWheels: 4,
      wallImpactStrength: 0,
      inClippingZone: i >= 15,
    });
  }
  assert.equal(state.isDrifting, true);
  assert.ok(state.currentScore > 500, `expected > 500 unbanked points, got ${state.currentScore}`);
  assert.ok(state.comboMultiplier >= 2, `expected combo >= 2x, got ${state.comboMultiplier}x`);

  const unbankedBeforeExit = Math.round(state.currentScore);

  // Straighten out past grace timer (2.5s) -> points bank cleanly into totalScore
  for (let i = 0; i < 28; i++) {
    state = stepDriftScoring(state, {
      dt: 0.1,
      speedKmh: 75,
      slipAngleDeg: 2,
      groundedWheels: 4,
      wallImpactStrength: 0,
      inClippingZone: false,
    });
  }
  assert.equal(state.isDrifting, false);
  assert.equal(state.currentScore, 0);
  assert.equal(state.totalScore, unbankedBeforeExit);
  assert.equal(state.bestSingleDrift, unbankedBeforeExit);
  assert.equal(state.lastEvent, 'banked');
});

test('Wall hit immediately cancels unbanked drift points and resets combo to 1x', () => {
  let state = createInitialDriftState();

  for (let i = 0; i < 35; i++) {
    state = stepDriftScoring(state, {
      dt: 0.1,
      speedKmh: 85,
      slipAngleDeg: 38,
      groundedWheels: 4,
      wallImpactStrength: 0,
      inClippingZone: false,
    });
  }
  assert.ok(state.currentScore > 600);
  assert.ok(state.comboMultiplier >= 2);

  // Impact wall
  state = stepDriftScoring(state, {
    dt: 0.05,
    speedKmh: 45,
    slipAngleDeg: 20,
    groundedWheels: 4,
    wallImpactStrength: 0.65,
    inClippingZone: false,
  });

  assert.equal(state.isDrifting, false);
  assert.equal(state.currentScore, 0, 'unbanked score must be cleared on wall hit');
  assert.equal(state.comboMultiplier, 1, 'combo multiplier must reset to 1x');
  assert.equal(state.totalScore, 0, 'unbanked score must not be added to totalScore');
  assert.equal(state.lastEvent, 'wall_hit');
});

test('Container underpass applies 2.0x bonus and jump airtime preserves & scores active drift chain', () => {
  let state = createInitialDriftState();

  // Drift underneath a shipping container
  state = stepDriftScoring(state, {
    dt: 0.5,
    speedKmh: 85,
    slipAngleDeg: 35,
    groundedWheels: 4,
    wallImpactStrength: 0,
    inClippingZone: false,
    inUnderpassZone: true,
    isAirborne: false,
  });
  assert.equal(state.driftZoneMultiplier, 2.0);
  assert.equal(state.activeZoneTag, 'underpass');
  const scoreAfterUnderpass = state.currentScore;
  assert.ok(scoreAfterUnderpass > 150, `expected > 150 points from 2.0x underpass, got ${scoreAfterUnderpass}`);

  // Launch off jump ramp (0 grounded wheels, airborne) -> combo stays alive and scores airtime!
  state = stepDriftScoring(state, {
    dt: 0.6,
    speedKmh: 95,
    slipAngleDeg: 5,
    groundedWheels: 0,
    wallImpactStrength: 0,
    inClippingZone: false,
    inUnderpassZone: false,
    isAirborne: true,
  });
  assert.equal(state.isDrifting, true, 'jump airtime must keep drift chain alive');
  assert.equal(state.activeZoneTag, 'airtime');
  assert.ok(state.currentScore > scoreAfterUnderpass, 'airtime should add points to active drift chain');
});

test('Releasing steering mid-drift (low 7 deg glide or wide 90 deg angle) never zeroes drift and banks cleanly', () => {
  let state = createInitialDriftState();

  // Initiate a drift
  for (let i = 0; i < 15; i++) {
    state = stepDriftScoring(state, {
      dt: 0.1,
      speedKmh: 65,
      slipAngleDeg: 32,
      groundedWheels: 4,
      wallImpactStrength: 0,
      inClippingZone: false,
    });
  }
  const scoreAfterInit = state.currentScore;
  assert.ok(scoreAfterInit > 150);

  // Release steering so angle briefly narrows to 7 deg -> hysteresis MUST keep scoring without zeroing!
  for (let i = 0; i < 10; i++) {
    state = stepDriftScoring(state, {
      dt: 0.1,
      speedKmh: 58,
      slipAngleDeg: 7.0,
      groundedWheels: 4,
      wallImpactStrength: 0,
      inClippingZone: false,
    });
  }
  assert.equal(state.isDrifting, true, '7 deg glide mid-drift must stay active');
  assert.ok(state.currentScore > scoreAfterInit, 'points must keep accumulating during 7 deg glide');

  // Even a wide 90 deg angle without hitting a wall MUST NOT zero out the drift!
  const beforeWide = state.currentScore;
  state = stepDriftScoring(state, {
    dt: 0.2,
    speedKmh: 42,
    slipAngleDeg: 90,
    groundedWheels: 4,
    wallImpactStrength: 0,
    inClippingZone: false,
  });
  assert.equal(state.isDrifting, true, 'wide slip angle without wall impact must NOT zero out drift');
  assert.ok(state.currentScore > beforeWide, 'score must stay intact and grow during wide slide');
});

test('Smashing map props awards combo-scaled bonus points and timed HUD callout', () => {
  let state = createInitialDriftState();

  // Cruising prop smash adds directly to totalScore
  const cruiseBonus = awardPropSmashBonus(state, 'cone');
  assert.equal(cruiseBonus, 200);
  assert.equal(state.totalScore, 200);
  assert.match(state.bonusCalloutText, /CONE SMASH \+200/);
  assert.ok(state.bonusCalloutTimerSec > 1.0);

  // Build a 2x drift chain and smash a drift barrel -> 350 * 2 = +700 added to active drift!
  for (let i = 0; i < 25; i++) {
    state = stepDriftScoring(state, {
      dt: 0.1,
      speedKmh: 76,
      slipAngleDeg: 32,
      groundedWheels: 4,
      wallImpactStrength: 0,
      inClippingZone: false,
    });
  }
  assert.ok(state.comboMultiplier >= 2);
  const beforeSmash = state.currentScore;
  const barrelBonus = awardPropSmashBonus(state, 'barrel');
  assert.equal(barrelBonus, 350 * state.comboMultiplier);
  assert.equal(state.currentScore, beforeSmash + barrelBonus);
  assert.match(state.bonusCalloutText, /BARREL SMASH/);
});


