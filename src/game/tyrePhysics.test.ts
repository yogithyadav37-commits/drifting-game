import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAntiSpinYawRate,
  computeAssistedSteerAngle,
  computeCombinedTyreForces,
  computeDriftSustainTorque,
  computePacejkaMu,
  computeWheelLoads,
  createInitialDrivetrain,
  FRONT_TYRE_PARAMS,
  HERO_CAR_SPEC,
  REAR_TYRE_PARAMS,
  stepDrivetrain,
} from './tyrePhysics';

test('Pacejka slip curve is odd-symmetric, peaks cleanly, and tapers smoothly post-peak', () => {
  const zero = computePacejkaMu(0, REAR_TYRE_PARAMS);
  assert.equal(zero, 0);

  const posPeak = computePacejkaMu(0.32, REAR_TYRE_PARAMS);
  const negPeak = computePacejkaMu(-0.32, REAR_TYRE_PARAMS);
  assert.ok(posPeak > 0.78, `expected peak > 0.78, got ${posPeak}`);
  assert.ok(Math.abs(posPeak + negPeak) < 1e-9, 'curve must be odd-symmetric');

  const frontPeak = computePacejkaMu(0.28, FRONT_TYRE_PARAMS);
  assert.ok(frontPeak > posPeak, 'front tyre should have higher peak grip than drift rear tyre');
});

test('Longitudinal and lateral weight transfer shifts wheel normal loads realistically', () => {
  const neutral = computeWheelLoads(HERO_CAR_SPEC, 0, 0, 0);
  assert.ok(neutral.fl > neutral.rl, 'static FR balance should be slightly front-biased');

  // Hard braking shifts weight forward
  const braking = computeWheelLoads(HERO_CAR_SPEC, -9.0, 0, 20);
  assert.ok(braking.fl > neutral.fl, 'braking increases front load');
  assert.ok(braking.rl < neutral.rl, 'braking unloads rear axle for drift initiation');

  // Hard acceleration shifts weight rearward
  const accel = computeWheelLoads(HERO_CAR_SPEC, 7.0, 0, 15);
  assert.ok(accel.rl > neutral.rl, 'acceleration transfers load to rear wheels');

  // Cornering shifts weight to outside wheels
  const cornerRight = computeWheelLoads(HERO_CAR_SPEC, 0, 8.0, 25);
  assert.ok(cornerRight.fl > cornerRight.fr, 'lateral G loads outside front wheel');
  assert.ok(cornerRight.rl > cornerRight.rr, 'lateral G loads outside rear wheel');
});

test('Handbrake, clutch kick, and full-throttle power-oversteer drop rear lateral grip to sustain slides', () => {
  const coastRear = computeCombinedTyreForces(3200, 0.35, 0, true, false, false, 1.0, 0);
  const fullThrottleRear = computeCombinedTyreForces(3200, 0.35, 3800, true, false, false, 1.0, 1.0);
  const handbrakeRear = computeCombinedTyreForces(3200, 0.25, 2000, true, true, false, 1.0, 0);
  const clutchKickRear = computeCombinedTyreForces(3200, 0.25, 3500, true, false, true, 1.0, 0.8);

  assert.ok(
    Math.abs(fullThrottleRear.lateralForceN) < Math.abs(coastRear.lateralForceN) * 0.65,
    'full throttle mid-slide must reduce rear lateral grip smoothly without dropping to ice'
  );
  assert.ok(
    Math.abs(handbrakeRear.lateralForceN) < Math.abs(coastRear.lateralForceN) * 0.35,
    'handbrake must sharply reduce rear lateral grip'
  );
  assert.ok(
    Math.abs(clutchKickRear.lateralForceN) < Math.abs(coastRear.lateralForceN) * 0.55,
    'clutch kick burst must reduce rear lateral grip to break traction'
  );
});

test('Sustained drift yaw arrests auto-dive on steer release, commits deeper only when steering in, and catches spinouts', () => {
  // Right drift: forwardSpeed = 18 m/s, rightSpeed = -6 m/s (slip ~ -18 deg, driftSign = -1)
  // At steady state (yawRate = 0), throttle maintains gentle drift angle without slamming nose inward
  const sustainRight = computeDriftSustainTorque(0, 1.0, false, 18, -6, 0, true);
  assert.ok(
    sustainRight < -100 && sustainRight > -600,
    `expected gentle steady-state drift maintenance (-600..-100 Nm), got ${sustainRight}`
  );

  // If nose is still swinging deeper (yawRate = -0.7) after player RELEASES steering (steer = 0),
  // torque MUST be positive (arresting the inward dive) instead of pulling the car deeper into the curve!
  const arrestDiveOnRelease = computeDriftSustainTorque(0, 1.0, false, 18, -7.5, -0.7, true);
  assert.ok(
    arrestDiveOnRelease > 400,
    `releasing steering mid-drift must arrest inward dive (> 400 Nm), got ${arrestDiveOnRelease}`
  );

  // Excessive right angle (forward = 10, right = -24 -> ~67 deg) with assist ON should catch spinout (+ torque)
  const catchSpin = computeDriftSustainTorque(0, 1.0, false, 10, -24, -0.5, true);
  assert.ok(
    catchSpin > 300,
    `expected positive anti-spin catch torque at extreme right angle (> 60 deg), got ${catchSpin}`
  );

  // Holding steer INTO the curve (steer = +1.0) during right drift commits deeper proportionally (more than partial steer)
  const partialCommit = computeDriftSustainTorque(0.4, 0.9, false, 16, -10.5, -0.1, true);
  const fullCommit = computeDriftSustainTorque(1.0, 0.9, false, 16, -10.5, -0.1, true);
  assert.ok(
    fullCommit < -1000 && fullCommit < partialCommit * 2,
    `holding full inward steer (${fullCommit}) must commit deeper than partial steer (${partialCommit})`
  );

  // Light countersteer tap (-0.3) trims drift angle gently; full hold (-1.0) applies stronger progressive trim
  const lightCounter = computeDriftSustainTorque(-0.3, 0.9, false, 18, -8, -0.2, true);
  const fullCounter = computeDriftSustainTorque(-1.0, 0.9, false, 18, -8, -0.2, true);
  assert.ok(
    lightCounter > 100 && lightCounter < 650,
    `light countersteer tap must gently trim angle (100..650 Nm), got ${lightCounter}`
  );
  assert.ok(
    fullCounter > lightCounter * 3 && fullCounter < 4000,
    `full countersteer (${fullCounter}) must scale smoothly above light tap (${lightCounter}) without whipping`
  );
});

test('Drivetrain shifts through gears and fires clutch kick torque burst', () => {
  const dtState = createInitialDrivetrain(HERO_CAR_SPEC);

  // Manual upshift and downshift
  let res = stepDrivetrain(dtState, HERO_CAR_SPEC, 1 / 60, 12, 1, 0, false, false, true, false, 'manual');
  assert.equal(res.gear, 2, 'manual shift up advances to 2nd gear');

  dtState.shiftCooldownSec = 0;
  res = stepDrivetrain(dtState, HERO_CAR_SPEC, 1 / 60, 12, 1, 0, false, false, false, true, 'manual');
  assert.equal(res.gear, 1, 'manual shift down returns to 1st gear');

  // Clutch kick sequence: flare first, then torque dump
  stepDrivetrain(dtState, HERO_CAR_SPEC, 0.05, 16, 0.9, 0, false, true, false, false, 'manual');
  let sawBurst = false;
  for (let i = 0; i < 12; i++) {
    const stepRes = stepDrivetrain(dtState, HERO_CAR_SPEC, 0.03, 16, 0.9, 0, false, false, false, false, 'manual');
    if (stepRes.clutchKickBurst) sawBurst = true;
  }
  assert.equal(sawBurst, true, 'clutch kick must transition into rear torque dump phase');
});

test('Countersteer assist blends front steer toward velocity vector when enabled and yields raw steer when off', () => {
  const assisted = computeAssistedSteerAngle(0, 22, 11, -0.4, HERO_CAR_SPEC, true);
  const raw = computeAssistedSteerAngle(0, 22, 11, -0.4, HERO_CAR_SPEC, false);
  const activeCounter = computeAssistedSteerAngle(1.0, 22, 11, -0.4, HERO_CAR_SPEC, true);

  assert.equal(raw, 0, 'with assist disabled and zero input, steer stays 0');
  assert.ok(assisted > 0.12, `with car sliding right, assist should countersteer right (> 0.12 rad), got ${assisted}`);
  assert.ok(
    activeCounter > assisted,
    'actively steering into countersteer direction should yield stronger immediate counter-lean angle'
  );
});

test('Automatic gearbox upshifts cleanly under acceleration and downshifts when slowing', () => {
  const dtState = createInitialDrivetrain(HERO_CAR_SPEC);

  // Accelerate smoothly to ~56 km/h (15.5 m/s) -> should auto-shift from 1st to 2nd
  for (let i = 0; i < 40; i++) {
    stepDrivetrain(dtState, HERO_CAR_SPEC, 0.05, 15.5, 1.0, 0, false, false, false, false, 'auto', 15.5);
  }
  assert.ok(dtState.gear >= 2, `expected automatic upshift to >= 2nd gear at 56 km/h, got gear ${dtState.gear}`);

  // Continue accelerating to ~95 km/h (26.4 m/s) -> should auto-shift to 3rd
  for (let i = 0; i < 40; i++) {
    stepDrivetrain(dtState, HERO_CAR_SPEC, 0.05, 26.4, 1.0, 0, false, false, false, false, 'auto', 26.4);
  }
  assert.ok(dtState.gear >= 3, `expected automatic upshift to >= 3rd gear at 95 km/h, got gear ${dtState.gear}`);

  // Slow down to ~22 km/h (6 m/s) -> should auto-downshift back to 1st
  for (let i = 0; i < 50; i++) {
    stepDrivetrain(dtState, HERO_CAR_SPEC, 0.05, 6.0, 0.2, 0.5, false, false, false, false, 'auto', 6.0);
  }
  assert.equal(dtState.gear, 1, 'expected automatic downshift back to 1st gear at low speed');
});

test('Countersteer trims angle proportionally to press amount and tapers near 0 deg to prevent direction-flipping', () => {
  // 162 km/h (45 m/s) deep ~40 deg RIGHT drift: forward = 34.5 m/s, right = -29.0 m/s -> slip = -0.699 rad
  const slipRad = Math.atan2(-29.0, 34.5);
  const lightSteer = computeAssistedSteerAngle(-0.3, 34.5, -29.0, -0.3, HERO_CAR_SPEC, true);
  const fullSteer = computeAssistedSteerAngle(-1.0, 34.5, -29.0, -0.5, HERO_CAR_SPEC, true);
  const steerAssistOff = computeAssistedSteerAngle(-1.0, 34.5, -29.0, -0.5, HERO_CAR_SPEC, false);

  assert.ok(
    fullSteer < lightSteer - 0.12 && fullSteer < slipRad - 0.1,
    `full countersteer (${fullSteer.toFixed(3)}) must trim further than light tap (${lightSteer.toFixed(3)}) past slip (${slipRad.toFixed(3)})`
  );
  assert.ok(
    steerAssistOff < slipRad - 0.15,
    `high-speed manual countersteer (${steerAssistOff.toFixed(3)}) must unlock full drift angle past slip (${slipRad.toFixed(3)})`
  );

  // Verify yaw-rate sign: faster right spin (more negative yawRate) adds more negative caster/countersteer
  const mildSpinAssist = computeAssistedSteerAngle(0, 30, -14, -0.1, HERO_CAR_SPEC, true);
  const fastSpinAssist = computeAssistedSteerAngle(0, 30, -14, -1.2, HERO_CAR_SPEC, true);
  assert.ok(
    fastSpinAssist < mildSpinAssist,
    `faster right spin must add more negative countersteer (${fastSpinAssist} < ${mildSpinAssist})`
  );

  // Off-throttle high-speed countersteer applies weighted proportional torque (never violent whip!)
  // and tapers smoothly as slip nears 0 deg so it never flips into an opposite-direction drift
  const deepHighSpeedCounter = computeDriftSustainTorque(-1.0, 0, false, 34.5, -22.0, -0.6, true);
  const shallowSlipCounter = computeDriftSustainTorque(-1.0, 0, false, 34.5, -4.5, -0.1, true);
  const lowSpeedCounter = computeDriftSustainTorque(-1.0, 0, false, 14.0, -7.0, -0.3, true);
  assert.ok(
    deepHighSpeedCounter > 2000 && deepHighSpeedCounter < 5000,
    `expected controlled proportional countersteer torque (2000..5000 Nm), got ${deepHighSpeedCounter}`
  );
  assert.ok(
    deepHighSpeedCounter > lowSpeedCounter,
    `high-speed countersteer (${deepHighSpeedCounter}) must scale cleanly above low-speed (${lowSpeedCounter})`
  );
  assert.ok(
    shallowSlipCounter < deepHighSpeedCounter * 0.4,
    `countersteer torque must taper near 0 deg slip (${shallowSlipCounter} < 40% of ${deepHighSpeedCounter}) to avoid flipping direction`
  );

  // Rear lateral grip recovers smoothly when actively countersteering
  const rearDrifting = computeCombinedTyreForces(3200, 0.45, 3800, true, false, false, 1.0, 1.0, false);
  const rearCountering = computeCombinedTyreForces(3200, 0.45, 3800, true, false, false, 1.0, 1.0, true);
  assert.ok(
    Math.abs(rearCountering.lateralForceN) > Math.abs(rearDrifting.lateralForceN) * 1.2,
    'rear tyres should recover lateral bite during active countersteer without feeling overly sticky'
  );
});

test('Anti-spin yaw rate governor leaves drift angle free up to 58 deg and only intervenes near spinout', () => {
  const deepDrift45 = computeAntiSpinYawRate(-1.1, -0.78, 1.0, 18, true);
  assert.equal(deepDrift45, -1.1, 'at 45 deg slip, natural yaw-in rate must remain completely unrestricted');

  const overLimit = computeAntiSpinYawRate(-1.2, -1.31, 1.0, 18, true);
  assert.ok(
    overLimit > 0,
    `past 70 deg right drift, late anti-spin catch must pull nose gently back (> 0), got ${overLimit}`
  );

  const activeCounterYaw = computeAntiSpinYawRate(1.8, -1.15, -1.0, 18, true);
  assert.equal(activeCounterYaw, 1.8, 'countersteer yaw velocity must never be damped by anti-spin limiter');
});

test('Low-speed drift envelope caps top speed cleanly for controllable handling', () => {
  assert.ok(
    HERO_CAR_SPEC.topSpeedKmh <= 120,
    `expected easy-to-handle low topSpeedKmh (<= 120), got ${HERO_CAR_SPEC.topSpeedKmh}`
  );

  const dtState = createInitialDrivetrain(HERO_CAR_SPEC);
  dtState.gear = 4;
  const maxSpeedMps = HERO_CAR_SPEC.topSpeedKmh / 3.6;

  const atLimit = stepDrivetrain(
    dtState,
    HERO_CAR_SPEC,
    1 / 60,
    maxSpeedMps * 1.01,
    1.0,
    0,
    false,
    false,
    false,
    false,
    'auto',
    maxSpeedMps * 1.01
  );
  assert.equal(atLimit.driveForceN, 0, 'driveForceN must taper cleanly to 0 at top-speed governor limit');
});

test('Realistic gear changes apply upshift torque cut with RPM drop, downshift rev-match blip, and top-gear overdrive cruise', () => {
  const dtState = createInitialDrivetrain(HERO_CAR_SPEC);
  dtState.gear = 1;
  dtState.rpm = 7200;

  // Trigger upshift at 13 m/s (46.8 km/h) -> should enter shift cut, drop torque & RPM cleanly
  const preShift = stepDrivetrain(dtState, HERO_CAR_SPEC, 1 / 60, 12.8, 1.0, 0, false, false, false, false, 'manual', 12.8);
  const onShift = stepDrivetrain(dtState, HERO_CAR_SPEC, 1 / 60, 12.8, 1.0, 0, false, false, true, false, 'manual', 12.8);
  assert.equal(onShift.gear, 2, 'manual upshift enters 2nd gear');
  assert.equal(onShift.isShifting, true, 'upshift must engage brief clutch/ignition torque cut');
  assert.equal(onShift.shiftDirection, 1, 'shiftDirection must be +1 on upshift');
  assert.ok(onShift.driveForceN < preShift.driveForceN * 0.25, 'drive force must pause briefly during shift cut');
  assert.ok(onShift.rpm < 5600, `upshift to 2nd should drop RPM meaningfully (< 5600), got ${onShift.rpm}`);

  // Clear shift cooldown and downshift back to 1st -> rev-match blip should flare RPM up
  dtState.shiftCooldownSec = 0;
  dtState.shiftCutTimerSec = 0;
  const beforeDownRpm = dtState.rpm;
  const onDown = stepDrivetrain(dtState, HERO_CAR_SPEC, 0.04, 11.5, 0.2, 0.4, false, false, false, true, 'manual', 11.5);
  assert.equal(onDown.gear, 1, 'manual downshift returns to 1st gear');
  assert.equal(onDown.shiftDirection, -1, 'shiftDirection must be -1 on downshift');
  assert.ok(onDown.rpm > beforeDownRpm + 250, `downshift rev-match blip should flare RPM up (${onDown.rpm} > ${beforeDownRpm})`);

  // Sustained cruise near top speed in auto should smoothly step into 5th/6th overdrive (< 5000 RPM)
  const cruiseState = createInitialDrivetrain(HERO_CAR_SPEC);
  cruiseState.gear = 4;
  cruiseState.rpm = 5600;
  const cruiseSpeedMps = (HERO_CAR_SPEC.topSpeedKmh * 0.96) / 3.6;
  for (let i = 0; i < 60; i++) {
    stepDrivetrain(cruiseState, HERO_CAR_SPEC, 0.05, cruiseSpeedMps, 1.0, 0, false, false, false, false, 'auto', cruiseSpeedMps, 0);
  }
  assert.ok(cruiseState.gear >= 5, `sustained top-speed cruise should step into overdrive 5th/6th, got gear ${cruiseState.gear}`);
  assert.ok(cruiseState.rpm < 5200, `top-gear cruise RPM should stay calm and deep (< 5200), got ${cruiseState.rpm}`);
});

test('Drift angle stays steady on steer release and deepens proportionally only when steering into the curve', () => {
  // At 24 deg right slip (forward 16, right -7.1 -> -0.42 rad):
  // Hands-off front wheels must caster-align along the velocity vector (negative angle) so car holds its line
  const handsOffSteer = computeAssistedSteerAngle(0, 16, -7.1, 0, HERO_CAR_SPEC, true);
  const partialInwardSteer = computeAssistedSteerAngle(0.4, 16, -7.1, 0, HERO_CAR_SPEC, true);
  const fullInwardSteer = computeAssistedSteerAngle(1.0, 16, -7.1, 0, HERO_CAR_SPEC, true);
  assert.ok(
    handsOffSteer < -0.22,
    `hands-off caster alignment must track velocity vector (< -0.22 rad) to prevent auto-dive, got ${handsOffSteer}`
  );
  assert.ok(
    partialInwardSteer > handsOffSteer + 0.05 && fullInwardSteer > partialInwardSteer + 0.15,
    `inward steering must commit proportionally (${handsOffSteer.toFixed(2)} < ${partialInwardSteer.toFixed(2)} < ${fullInwardSteer.toFixed(2)})`
  );

  // Hands-off anti-dive governor caps excess inward spin when player releases the wheel,
  // while actively steering into the curve keeps full yaw freedom up to 58 deg!
  const handsOffCapped = computeAntiSpinYawRate(-1.2, -0.45, 0, 18, true);
  assert.ok(
    Math.abs(handsOffCapped) < 0.5,
    `releasing steering mid-drift must cap excess inward dive rate (< 0.5 rad/s), got ${handsOffCapped}`
  );

  const natural50SteeringIn = computeAntiSpinYawRate(-1.05, -0.87, 1.0, 18, true);
  assert.equal(natural50SteeringIn, -1.05, 'when actively steering in below 58 deg slip, yaw remains unrestricted');
});




