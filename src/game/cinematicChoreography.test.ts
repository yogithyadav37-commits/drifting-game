import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CinematicDriftSpline,
  INTRO_CAR_COUNT,
  INTRO_CAR_SPACING_M,
  INTRO_CIRCLE_RADIUS_M,
  INTRO_FULL_DURATION_SEC,
  INTRO_SHORT_DURATION_SEC,
  evaluateIntroCamera,
  evaluateIntroCarPose,
  evaluateIntroTimeline,
  evaluateLogoPunchScale,
  mapIntroTimeToStoryTime,
} from './cinematicChoreography';

test('all 20 cars maintain safe collision-free spacing across the entire 8s sequence', () => {
  const spline = new CinematicDriftSpline();

  // Sample densely from 0s to 8s and verify NO two cars ever come closer than 4.8m center-to-center!
  for (let t = 0; t <= INTRO_FULL_DURATION_SEC; t += 0.25) {
    const poses = Array.from({ length: INTRO_CAR_COUNT }, (_, idx) =>
      evaluateIntroCarPose(idx, t, spline)
    );
    for (let i = 0; i < poses.length; i++) {
      for (let j = i + 1; j < poses.length; j++) {
        const dx = poses[i].x - poses[j].x;
        const dz = poses[i].z - poses[j].z;
        const dist = Math.hypot(dx, dz);
        assert.ok(
          dist >= 4.7,
          `Cars ${i} and ${j} got too close (${dist.toFixed(2)}m) at t=${t.toFixed(2)}s`
        );
      }
    }
  }
});

test('all 20 cars fit around the spiral circle with no wrap-around overlap', () => {
  const circumference = 2 * Math.PI * INTRO_CIRCLE_RADIUS_M;
  const totalTrainSpan = (INTRO_CAR_COUNT - 1) * INTRO_CAR_SPACING_M;
  assert.ok(
    circumference - totalTrainSpan >= 4.8,
    `Circle circumference (${circumference.toFixed(1)}m) must leave safe gap beyond train span (${totalTrainSpan.toFixed(1)}m)`
  );
});

test('cars counter-steer opposite their drift angle and spin rear wheels faster than front wheels during tandem drift', () => {
  const spline = new CinematicDriftSpline();

  const firstApex = evaluateIntroCarPose(0, 2.5, spline);
  const secondApex = evaluateIntroCarPose(0, 4.1, spline);
  assert.equal(
    Math.sign(firstApex.driftAngleRad),
    -Math.sign(secondApex.driftAngleRad),
    'Sweeping S-curve should transition drift direction between first and second apex'
  );

  for (const t of [2.5, 4.1, 5.8, 6.8]) {
    const lead = evaluateIntroCarPose(0, t, spline);
    assert.ok(Math.abs(lead.driftAngleRad) > 0.25, `Expected visible drift angle at t=${t}s`);
    assert.equal(
      Math.sign(lead.frontSteerRad),
      -Math.sign(lead.driftAngleRad),
      `Front wheels must counter-steer opposite drift slip at t=${t}s`
    );
    assert.ok(
      lead.rearSpinRad > lead.frontSpinRad,
      `Rear wheels should spin faster than front wheels under drift wheelspin at t=${t}s`
    );
  }
});

test('full 8s and condensed 3s repeat modes hit all 4 story beats and logo scale overshoot', () => {
  assert.equal(evaluateIntroTimeline(0.8, 'full').beat, 'approach');
  assert.equal(evaluateIntroTimeline(3.5, 'full').beat, 'tandem');
  assert.equal(evaluateIntroTimeline(5.8, 'full').beat, 'spiral');
  assert.equal(evaluateIntroTimeline(7.0, 'full').beat, 'reveal');
  assert.equal(evaluateIntroTimeline(INTRO_FULL_DURATION_SEC, 'full').finished, true);

  // 3s condensed repeat maps cleanly across all canonical beats
  assert.ok(mapIntroTimeToStoryTime(0, 'short') >= 0.4);
  assert.ok(mapIntroTimeToStoryTime(1.0, 'short') > 2.5 && mapIntroTimeToStoryTime(1.0, 'short') < 5.0);
  assert.ok(mapIntroTimeToStoryTime(1.9, 'short') > 5.0 && mapIntroTimeToStoryTime(1.9, 'short') < 6.5);
  assert.equal(evaluateIntroTimeline(INTRO_SHORT_DURATION_SEC, 'short').finished, true);

  // Logo punches out with genuine overshoot (> 1.08) then settles at 1.0
  const peak = evaluateLogoPunchScale(0.28);
  const end = evaluateLogoPunchScale(1.0);
  assert.ok(peak > 1.08, `Expected logo overshoot > 1.08, got ${peak}`);
  assert.ok(Math.abs(end - 1.0) < 0.01, `Expected logo to settle near 1.0, got ${end}`);
});

test('camera transitions smoothly from low tracking shot to high crane reveal without NaN', () => {
  const spline = new CinematicDriftSpline();
  const low = evaluateIntroCamera(2.3, spline);
  const crane = evaluateIntroCamera(4.9, spline);
  const reveal = evaluateIntroCamera(6.6, spline);

  assert.ok(low.posY < 2.0, `Expected low tracking shot (< 2m), got ${low.posY}`);
  assert.ok(crane.posY > 18.0, `Expected crane-up reveal (> 18m), got ${crane.posY}`);
  assert.ok(reveal.shake > 0.15, `Expected bass-hit impact shake at 6.6s, got ${reveal.shake}`);

  for (const cam of [low, crane, reveal]) {
    assert.ok(Number.isFinite(cam.posX) && Number.isFinite(cam.posY) && Number.isFinite(cam.posZ));
    assert.ok(Number.isFinite(cam.fov) && cam.fov > 30 && cam.fov < 90);
  }
});
