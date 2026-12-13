import * as THREE from 'three';
import type { CarModelId } from './carBodySculptor';

export type IntroMode = 'full' | 'short';

export type IntroBeat = 'approach' | 'tandem' | 'spiral' | 'reveal' | 'done';

export interface PathSample {
  s: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  headingRad: number;
  curvature: number; // signed rad/m (+ = turning left, - = turning right)
}

export interface IntroCarSpec {
  index: number;
  modelId: CarModelId;
  paintHex: number;
  rimHex: number;
  caliperHex: number;
}

export interface IntroCarPose {
  index: number;
  modelId: CarModelId;
  x: number;
  y: number;
  z: number;
  headingRad: number; // chassis world yaw (Three.js rotation.y, forward = -Z)
  tangentHeadingRad: number;
  driftAngleRad: number; // signed chassis slip angle relative to path tangent
  frontSteerRad: number; // counter-steered front wheel angle
  frontSpinRad: number;
  rearSpinRad: number;
  bodyRollRad: number;
  bodyPitchRad: number;
  speedMps: number;
  driftIntensity: number; // 0..1 for smoke/skids/sparks
  inSpiralCircle: boolean;
  arcDistance: number;
}

export interface IntroCameraState {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
  motionBlur: number; // 0..1
  dofStrength: number; // 0..1
  focusDistance: number;
  shake: number;
}

export interface IntroTimelineState {
  storyTime: number; // canonical 0..8.0s timeline
  rawTime: number;
  duration: number;
  mode: IntroMode;
  beat: IntroBeat;
  headlightIntensity: number; // 0..1
  engineSwell: number; // 0..1
  smokeCloudDensity: number; // 0..1 (builds 5..6.5s)
  logoPunchProgress: number; // 0..1 (6.5..8.0s)
  logoScale: number; // scale overshoot curve
  logoOpacity: number;
  lightSweepProgress: number; // -0.2..1.3 diagonal metallic glint
  smokeShockwave: number; // 0..1 radial outward push at 6.5s
  fadeToMenu: number; // 0..1 smooth fade 7.35..8.0s
  finished: boolean;
}

export const INTRO_CAR_COUNT = 20;
export const INTRO_FULL_DURATION_SEC = 8.0;
export const INTRO_SHORT_DURATION_SEC = 3.0;
export const INTRO_CAR_SPACING_M = 5.65;
export const INTRO_CIRCLE_RADIUS_M = 18.4;

const INTRO_SEEN_STORAGE_KEY = 'apex-drift-intro-seen-v1';

const FLEET_LIVERIES: ReadonlyArray<{
  modelId: CarModelId;
  paintHex: number;
  rimHex: number;
  caliperHex: number;
}> = [
  { modelId: 'r34', paintHex: 0x0f4ec2, rimHex: 0xb08a4c, caliperHex: 0xdca424 }, // Bayside Blue R34
  { modelId: 'rx7', paintHex: 0xbe141e, rimHex: 0x5d6676, caliperHex: 0xe82820 }, // Vintage Crimson FD3S
  { modelId: 's15', paintHex: 0xc2cdd9, rimHex: 0xb88f50, caliperHex: 0xe82820 }, // Pewter Silver S15
  { modelId: 'r34', paintHex: 0x3b1b6e, rimHex: 0xd4b472, caliperHex: 0xdca424 }, // Midnight Purple R34
  { modelId: 'rx7', paintHex: 0xe2b116, rimHex: 0x262b34, caliperHex: 0xe82820 }, // Sunburst Yellow FD3S
  { modelId: 's15', paintHex: 0xe4e9f0, rimHex: 0x9b7844, caliperHex: 0xff3b30 }, // Aero Pearl White S15
  { modelId: 'r34', paintHex: 0x161c28, rimHex: 0xc69c56, caliperHex: 0xdca424 }, // Black Pearl R34
  { modelId: 'rx7', paintHex: 0x0e5c8a, rimHex: 0xd0d8e4, caliperHex: 0xff3b30 }, // Innocent Blue FD3S
  { modelId: 's15', paintHex: 0xd43818, rimHex: 0x303642, caliperHex: 0xdca424 }, // Signal Vermilion S15
  { modelId: 'r34', paintHex: 0xd8dfe8, rimHex: 0xa6854d, caliperHex: 0xdca424 }, // White Pearl R34
  { modelId: 'rx7', paintHex: 0x1e222b, rimHex: 0xb88f50, caliperHex: 0xe82820 }, // Brilliant Black FD3S
  { modelId: 's15', paintHex: 0x146d7a, rimHex: 0xcbd4e0, caliperHex: 0xff3b30 }, // Racing Teal S15
  { modelId: 'r34', paintHex: 0x19419c, rimHex: 0xd0d6e0, caliperHex: 0xdca424 }, // Sonic Blue R34
  { modelId: 'rx7', paintHex: 0xa4101c, rimHex: 0x9c7b46, caliperHex: 0xe82820 }, // Spirit Red FD3S
  { modelId: 's15', paintHex: 0x505a6a, rimHex: 0xc29854, caliperHex: 0xff3b30 }, // Gunmetal S15
  { modelId: 'r34', paintHex: 0x8e1922, rimHex: 0xc49c56, caliperHex: 0xdca424 }, // Active Red R34
  { modelId: 'rx7', paintHex: 0xd8dee6, rimHex: 0x454d5c, caliperHex: 0xe82820 }, // Chaste White FD3S
  { modelId: 's15', paintHex: 0x203c86, rimHex: 0xb89050, caliperHex: 0xff3b30 }, // Sapphire S15
  { modelId: 'r34', paintHex: 0x5c6678, rimHex: 0xb28a4c, caliperHex: 0xdca424 }, // Athlete Silver R34
  { modelId: 'rx7', paintHex: 0x245c44, rimHex: 0xc8a05a, caliperHex: 0xe82820 }, // Racing Green FD3S
];

export const INTRO_FLEET_SPECS: readonly IntroCarSpec[] = FLEET_LIVERIES.map((l, index) => ({
  index,
  ...l,
}));

export function hasSeenFullIntro(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(INTRO_SEEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markFullIntroSeen(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(INTRO_SEEN_STORAGE_KEY, '1');
    }
  } catch {
    // Ignore storage restriction errors in sandboxed iframes
  }
}

export function resolveInitialIntroMode(search: string): IntroMode | 'skip' {
  const params = new URLSearchParams(search);
  if (params.get('autostart') === '1') return 'skip';
  const forced = params.get('intro');
  if (forced === 'full') return 'full';
  if (forced === 'short') return 'short';
  if (forced === 'skip') return 'skip';
  return hasSeenFullIntro() ? 'short' : 'full';
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Maps a raw elapsed time in either full (8s) or condensed repeat (3s) mode
 * onto the canonical 0..8.0s story timeline so every beat stays synchronized.
 */
export function mapIntroTimeToStoryTime(rawTime: number, mode: IntroMode): number {
  if (mode === 'full') {
    return Math.max(0, Math.min(INTRO_FULL_DURATION_SEC, rawTime));
  }
  const t = Math.max(0, Math.min(INTRO_SHORT_DURATION_SEC, rawTime));
  // 3.0s condensed highlight pacing:
  // 0.00..0.45s -> 0.5..2.0s (headlights pierce wet night)
  // 0.45..1.50s -> 2.0..5.0s (20-car tandem S-curve + crane reveal)
  // 1.50..2.20s -> 5.0..6.5s (spiral into circle + smoke fills center)
  // 2.20..3.00s -> 6.5..8.0s (Apex Drift logo punch + light sweep + fade to menu)
  if (t <= 0.45) {
    return lerp(0.5, 2.0, t / 0.45);
  }
  if (t <= 1.5) {
    return lerp(2.0, 5.0, (t - 0.45) / 1.05);
  }
  if (t <= 2.2) {
    return lerp(5.0, 6.5, (t - 1.5) / 0.7);
  }
  return lerp(6.5, 8.0, (t - 2.2) / 0.8);
}

/**
 * Elastic scale overshoot for the "Apex Drift" logo punching out of the smoke cloud
 * (0.26 -> 1.13 peak overshoot -> settles cleanly at 1.00).
 */
export function evaluateLogoPunchScale(progress01: number): number {
  const p = clamp01(progress01);
  if (p <= 0) return 0.26;
  if (p < 0.28) {
    const u = p / 0.28;
    const easeOut = 1 - Math.pow(1 - u, 3);
    return lerp(0.26, 1.13, easeOut);
  }
  if (p < 0.54) {
    const u = (p - 0.28) / 0.26;
    return lerp(1.13, 0.985, smoothstep(0, 1, u));
  }
  const u = (p - 0.54) / 0.46;
  return lerp(0.985, 1.0, smoothstep(0, 1, u));
}

export function evaluateIntroTimeline(rawTime: number, mode: IntroMode): IntroTimelineState {
  const duration = mode === 'full' ? INTRO_FULL_DURATION_SEC : INTRO_SHORT_DURATION_SEC;
  const clampedRaw = Math.max(0, Math.min(duration, rawTime));
  const storyTime = mapIntroTimeToStoryTime(clampedRaw, mode);

  let beat: IntroBeat = 'approach';
  if (storyTime >= 7.98) beat = 'done';
  else if (storyTime >= 6.5) beat = 'reveal';
  else if (storyTime >= 5.0) beat = 'spiral';
  else if (storyTime >= 2.0) beat = 'tandem';

  const headlightIntensity = smoothstep(0.1, 1.05, storyTime);
  const engineSwell = smoothstep(0.1, 2.2, storyTime) * (1 - smoothstep(7.2, 8.0, storyTime));
  const smokeCloudDensity =
    smoothstep(4.8, 6.45, storyTime) * (1 - smoothstep(6.75, 7.65, storyTime) * 0.55);

  const logoPunchProgress = clamp01((storyTime - 6.5) / 1.5);
  const logoScale = storyTime >= 6.5 ? evaluateLogoPunchScale(logoPunchProgress) : 0.26;
  const logoOpacity =
    storyTime >= 6.5
      ? smoothstep(6.5, 6.66, storyTime) * (1 - smoothstep(7.45, 7.98, storyTime))
      : 0;
  const lightSweepProgress = storyTime >= 6.55 ? lerp(-0.25, 1.35, clamp01((storyTime - 6.55) / 0.72)) : -0.25;
  const smokeShockwave = storyTime >= 6.5 ? smoothstep(6.5, 6.72, storyTime) : 0;
  const fadeToMenu = smoothstep(7.35, 8.0, storyTime);

  return {
    storyTime,
    rawTime: clampedRaw,
    duration,
    mode,
    beat,
    headlightIntensity,
    engineSwell,
    smokeCloudDensity,
    logoPunchProgress,
    logoScale,
    logoOpacity,
    lightSweepProgress,
    smokeShockwave,
    fadeToMenu,
    finished: clampedRaw >= duration - 0.001,
  };
}

/**
 * Arc-length parameterized master spline:
 * 1) Dark straight entry -> wide sweeping S-curve (right sweep -> left apex -> right sweep)
 * 2) Seamless tangent-matched spiral into a continuous R=18.4m drift circle around (0, 0)!
 * All 20 cars follow exact fixed arc-length offsets along this curve so they NEVER collide or clip.
 */
export class CinematicDriftSpline {
  private readonly samples: PathSample[] = [];
  public readonly entryTotalLength: number;
  public readonly circleRadius: number;
  public readonly circleStartAngle: number;
  public readonly circleDirection = 1; // +1 counter-clockwise on XZ (nose pointing inward)

  constructor() {
    this.circleRadius = INTRO_CIRCLE_RADIUS_M;
    // Tangent entry into circle at angle = -PI/2 => point (0, -R) heading +X (+cos, +sin)
    // Wait: let's enter at point (R, 0) heading -Z (angle = 0, moving counter-clockwise: x = R cos(a), z = -R sin(a))!
    // Check tangent of (R cos(a), -R sin(a)): dx/da = -R sin(a), dz/da = -R cos(a).
    // At a = 0: point = (R, 0), unit tangent = (0, -1) (due north / -Z!).
    this.circleStartAngle = 0;

    // Control points leading smoothly from straight night entry -> sweeping S-curve -> tangent join at (R, 0) heading (0, -1)
    const R = this.circleRadius;
    const ctrlPoints = [
      new THREE.Vector3(-10, 0, 235), // Far back behind start so tail car (#19) is cleanly on straight at t=0
      new THREE.Vector3(-10, 0, 185),
      new THREE.Vector3(-6, 0, 142),
      new THREE.Vector3(24, 0, 108), // Wide right apex of sweeping S-curve
      new THREE.Vector3(2, 0, 78), // Fluid S-curve mid switchback transition
      new THREE.Vector3(-22, 0, 52), // Wide left apex of sweeping S-curve
      new THREE.Vector3(-2, 0, 28), // Sweeping exit toward spiral entry
      new THREE.Vector3(R * 0.92, 0, 14), // Smooth spiral tangent approach
      new THREE.Vector3(R, 0, 6.5), // Align tangent cleanly with (0, -1)
      new THREE.Vector3(R, 0, 0), // Exact tangent join onto the R=18.4m drift circle!
    ];

    const curve = new THREE.CatmullRomCurve3(ctrlPoints, false, 'centripetal', 0.5);
    const rawDivs = 720;
    const rawPts = curve.getPoints(rawDivs);

    // Build exact arc-length table with smoothed heading and signed curvature
    let accS = 0;
    const rawS: number[] = [0];
    for (let i = 1; i < rawPts.length; i++) {
      accS += rawPts[i].distanceTo(rawPts[i - 1]);
      rawS.push(accS);
    }
    this.entryTotalLength = accS;

    // Resample uniformly every 0.5m for O(1) lookup and smooth curvature estimation
    const stepM = 0.5;
    const numSamples = Math.floor(this.entryTotalLength / stepM) + 1;
    let cursor = 0;

    const uniformPts: Array<{ s: number; x: number; z: number }> = [];
    for (let i = 0; i < numSamples; i++) {
      const targetS = Math.min(this.entryTotalLength, i * stepM);
      while (cursor < rawS.length - 2 && rawS[cursor + 1] < targetS) {
        cursor++;
      }
      const segLen = Math.max(1e-6, rawS[cursor + 1] - rawS[cursor]);
      const frac = clamp01((targetS - rawS[cursor]) / segLen);
      uniformPts.push({
        s: targetS,
        x: lerp(rawPts[cursor].x, rawPts[cursor + 1].x, frac),
        z: lerp(rawPts[cursor].z, rawPts[cursor + 1].z, frac),
      });
    }

    // Compute tangents & smooth signed curvature using symmetric finite differences
    for (let i = 0; i < uniformPts.length; i++) {
      const iPrev = Math.max(0, i - 2);
      const iNext = Math.min(uniformPts.length - 1, i + 2);
      const dx = uniformPts[iNext].x - uniformPts[iPrev].x;
      const dz = uniformPts[iNext].z - uniformPts[iPrev].z;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len;
      const tz = dz / len;
      // Three.js car forward is -Z; rotation.y = atan2(-tx, -tz) maps (0,-1)->0, (1,0)->-PI/2, (-1,0)->+PI/2
      const headingRad = Math.atan2(-tx, -tz);

      // Estimate curvature over a +/- 4m window for liquid-smooth drift angle transitions
      const iBack = Math.max(0, i - 8);
      const iFwd = Math.min(uniformPts.length - 1, i + 8);
      const p0 = uniformPts[iBack];
      const p1 = uniformPts[i];
      const p2 = uniformPts[iFwd];
      const v1x = p1.x - p0.x;
      const v1z = p1.z - p0.z;
      const v2x = p2.x - p1.x;
      const v2z = p2.z - p1.z;
      const l1 = Math.hypot(v1x, v1z);
      const l2 = Math.hypot(v2x, v2z);
      let curvature = 0;
      if (l1 > 0.1 && l2 > 0.1) {
        // Cross product in XZ: (+ = turning left / counter-clockwise, - = turning right / clockwise)
        const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
        const sinTheta = Math.max(-0.98, Math.min(0.98, -cross));
        curvature = Math.asin(sinTheta) / ((l1 + l2) * 0.5);
      }

      // Blend final 10m smoothly into exact circle curvature (+1 / R)
      const distToEnd = this.entryTotalLength - uniformPts[i].s;
      if (distToEnd < 12) {
        const blend = smoothstep(12, 0, distToEnd);
        curvature = lerp(curvature, 1 / this.circleRadius, blend);
      }

      this.samples.push({
        s: uniformPts[i].s,
        x: uniformPts[i].x,
        z: uniformPts[i].z,
        tx,
        tz,
        headingRad,
        curvature,
      });
    }
  }

  public sampleAt(s: number): PathSample {
    if (s <= 0) {
      const first = this.samples[0];
      const ext = s; // negative
      return {
        s,
        x: first.x + first.tx * ext,
        z: first.z + first.tz * ext,
        tx: first.tx,
        tz: first.tz,
        headingRad: first.headingRad,
        curvature: 0,
      };
    }

    if (s >= this.entryTotalLength) {
      // Exact continuous circle around (0, 0) with radius R (counter-clockwise: x = R cos a, z = -R sin a)
      const circleArc = s - this.entryTotalLength;
      const R = this.circleRadius;
      const angle = this.circleStartAngle + circleArc / R;
      const x = R * Math.cos(angle);
      const z = -R * Math.sin(angle);
      const tx = -Math.sin(angle);
      const tz = -Math.cos(angle);
      return {
        s,
        x,
        z,
        tx,
        tz,
        headingRad: Math.atan2(-tx, -tz),
        curvature: 1 / R,
      };
    }

    const idxFloat = s / 0.5;
    const i0 = Math.min(this.samples.length - 2, Math.max(0, Math.floor(idxFloat)));
    const frac = clamp01(idxFloat - i0);
    const a = this.samples[i0];
    const b = this.samples[i0 + 1];

    const txRaw = lerp(a.tx, b.tx, frac);
    const tzRaw = lerp(a.tz, b.tz, frac);
    const tLen = Math.hypot(txRaw, tzRaw) || 1;
    const tx = txRaw / tLen;
    const tz = tzRaw / tLen;

    return {
      s,
      x: lerp(a.x, b.x, frac),
      z: lerp(a.z, b.z, frac),
      tx,
      tz,
      headingRad: Math.atan2(-tx, -tz),
      curvature: lerp(a.curvature, b.curvature, frac),
    };
  }
}

/**
 * Computes lead car arc-length position along the master spline at canonical storyTime (0..8s):
 * - 0..2s: approaches out of dark straight onto start of sweeping S-curve
 * - 2..5s: entire 20-car train whips door-to-door through the sweeping S-curve
 * - 5..6.5s: all 20 cars spiral into the R=18.4m circle around (0, 0)
 * - 6.5..8s: cars keep orbiting cleanly in synchronized drift around the smoke-parting logo
 */
export function evaluateLeadArcDistance(storyTime: number, spline: CinematicDriftSpline): number {
  const t = Math.max(0, storyTime);
  // Start lead car at s = 102m (tail car #19 is at 102 - 19*5.65 = -5.35m on straight approach)
  // At t = 2.0s: lead car hits s ≈ 158m (entering S-curve apex)
  // At t = 5.0s: lead car hits s ≈ entryTotalLength + 52m (well into the spiral circle!)
  // At t = 6.5s: lead car hits s ≈ entryTotalLength + 106m (all 20 cars orbiting the ring!)
  const baseStart = spline.entryTotalLength - 142;
  // Smooth speed profile: ramps from 24 m/s to 33.5 m/s in S-curve, holds 31 m/s in spiral ring
  const speedIntegral =
    24 * t +
    9.5 * Math.max(0, t - 0.6) -
    2.5 * Math.max(0, t - 4.6);
  return baseStart + speedIntegral;
}

export function evaluateIntroCarPose(
  carIndex: number,
  storyTime: number,
  spline: CinematicDriftSpline
): IntroCarPose {
  const leadS = evaluateLeadArcDistance(storyTime, spline);
  const s = leadS - carIndex * INTRO_CAR_SPACING_M;
  const sample = spline.sampleAt(s);

  // Authentic tandem drift slip angle: initiate early (~0.9s) so cars whip sideways right out of the opening reveal!
  const driftActivation = smoothstep(0.85, 1.55, storyTime);
  const rawSlip = Math.tanh(sample.curvature * 34) * 0.64;
  // In the spiral circle, lock in a crisp synchronized 35° (0.61 rad) inward-nose drift
  const inSpiralCircle = s >= spline.entryTotalLength - 10;
  const targetSlip = inSpiralCircle ? 0.61 : rawSlip;
  // Subtle natural organic shimmer per car (±1.4°) without breaking synchronized train look
  const microWave = Math.sin(storyTime * 2.8 + carIndex * 0.45) * 0.022 * driftActivation;
  const driftAngleRad = targetSlip * driftActivation + microWave;

  // Chassis heading = tangent heading + drift slip angle (nose pitched toward inside of turn)
  const headingRad = sample.headingRad + driftAngleRad;

  // Authentic counter-steer: front wheels point opposite the chassis slip angle toward velocity vector!
  const frontSteerRad = THREE.MathUtils.clamp(-driftAngleRad * 0.84, -0.56, 0.56);

  const speedMps = storyTime < 0.6 ? 24 : storyTime < 4.6 ? 33.5 : 31.0;
  const driftIntensity = clamp01(Math.abs(driftAngleRad) / 0.46);

  // Rear wheels spin significantly faster than rolling speed during drift (high wheelspin!)
  const frontSpinRad = (storyTime * speedMps) / 0.34 + carIndex * 1.1;
  const rearSpinRad = (storyTime * speedMps * (1 + driftIntensity * 1.45)) / 0.34 + carIndex * 1.7;

  // Expressive motorsport suspension roll & throttle squat
  const bodyRollRad = THREE.MathUtils.clamp(-driftAngleRad * 0.11, -0.075, 0.075);
  const bodyPitchRad = 0.018 * driftActivation;

  return {
    index: carIndex,
    modelId: INTRO_FLEET_SPECS[carIndex % INTRO_FLEET_SPECS.length].modelId,
    x: sample.x,
    y: 0.58,
    z: sample.z,
    headingRad,
    tangentHeadingRad: sample.headingRad,
    driftAngleRad,
    frontSteerRad,
    frontSpinRad,
    rearSpinRad,
    bodyRollRad,
    bodyPitchRad,
    speedMps,
    driftIntensity,
    inSpiralCircle,
    arcDistance: s,
  };
}

/**
 * Choreographs the cinematic camera across all 4 beats:
 * 0-2s: Ultra-low wet-asphalt shot facing oncoming Xenon beams slicing the dark night
 * 2-3.4s: Low tight tracking shot right beside the lead cars' counter-steering front wheels & sparks
 * 3.4-5.0s: Sweeping crane-up shot rising high to reveal the entire 20-car tandem S-curve line
 * 5.0-6.5s: Elevated orbital crane settling over the 20-car donut ring as thick smoke fills center
 * 6.5-8.0s: Dramatic center push-in & subtle bass-hit camera impact shake as "APEX DRIFT" punches out
 */
export function evaluateIntroCamera(
  storyTime: number,
  spline: CinematicDriftSpline
): IntroCameraState {
  const lead = evaluateIntroCarPose(0, storyTime, spline);
  const mid = evaluateIntroCarPose(6, storyTime, spline);
  const tail = evaluateIntroCarPose(14, storyTime, spline);

  if (storyTime < 1.15) {
    // 0-1.15s: Brief moody low 3/4 side reveal on dark wet night asphalt (offset cleanly off-axis so headlights cut the dark without blinding the lens!)
    const u = smoothstep(0, 1.15, storyTime);
    const aheadS = lead.arcDistance + lerp(16, 7.5, u);
    const ahead = spline.sampleAt(aheadS);
    const rightX = -ahead.tz;
    const rightZ = ahead.tx;
    return {
      posX: ahead.x + rightX * lerp(6.2, 8.2, u),
      posY: lerp(0.82, 1.25, u),
      posZ: ahead.z + rightZ * lerp(6.2, 8.2, u),
      lookX: lerp(lead.x, mid.x, 0.18 * u),
      lookY: 0.78,
      lookZ: lerp(lead.z, mid.z, 0.18 * u),
      fov: lerp(44, 50, u),
      motionBlur: lerp(0.08, 0.3, u),
      dofStrength: lerp(0.38, 0.28, u),
      focusDistance: Math.hypot(lead.x - ahead.x, lead.z - ahead.z),
      shake: 0.02 * u,
    };
  }

  if (storyTime < 3.25) {
    // 1.15-3.25s: Low aggressive door-to-door side & rear-3/4 tracking shot showcasing sculpted bodies, counter-steer & sparks (not staring into headlights!)
    const u = smoothstep(1.15, 3.25, storyTime);
    const leadSample = spline.sampleAt(lead.arcDistance);
    const rightX = -leadSample.tz;
    const rightZ = leadSample.tx;
    // Sweep smoothly from front-side 3/4 to pure side-door tracking alongside the tandem line
    const sideOffset = lerp(8.2, 11.2, u);
    const forwardOffset = lerp(7.5, -3.2, u);
    const posX = lead.x + leadSample.tx * forwardOffset + rightX * sideOffset;
    const posZ = lead.z + leadSample.tz * forwardOffset + rightZ * sideOffset;
    const posY = lerp(1.25, 2.35, u);
    const lookX = lerp(lead.x, mid.x, lerp(0.18, 0.45, u));
    const lookZ = lerp(lead.z, mid.z, lerp(0.18, 0.45, u));

    return {
      posX,
      posY,
      posZ,
      lookX,
      lookY: 0.88,
      lookZ,
      fov: lerp(50, 55, u),
      motionBlur: lerp(0.45, 0.72, u),
      dofStrength: 0.26,
      focusDistance: Math.hypot(posX - lookX, posZ - lookZ),
      shake: 0.055,
    };
  }

  if (storyTime < 5.0) {
    // 3.25-5.0s: Sweeping crane up & pull back to reveal ALL 20 cars drifting the S-curve in unison!
    const u = smoothstep(3.25, 5.0, storyTime);
    const anchorX = lerp(mid.x, tail.x * 0.35, u);
    const anchorZ = lerp(mid.z, tail.z * 0.35, u);

    const lowStart = spline.sampleAt(lead.arcDistance);
    const rightX = -lowStart.tz;
    const rightZ = lowStart.tx;
    const startX = lead.x + lowStart.tx * -3.2 + rightX * 11.2;
    const startZ = lead.z + lowStart.tz * -3.2 + rightZ * 11.2;

    const craneX = 36;
    const craneY = 23.5;
    const craneZ = 34;

    const posX = lerp(startX, craneX, u);
    const posY = lerp(2.35, craneY, u);
    const posZ = lerp(startZ, craneZ, u);

    const lookX = lerp(anchorX, 2.0, u);
    const lookZ = lerp(anchorZ, 8.0, u);

    return {
      posX,
      posY,
      posZ,
      lookX,
      lookY: lerp(0.9, 1.2, u),
      lookZ,
      fov: lerp(55, 52, u),
      motionBlur: lerp(0.58, 0.32, u),
      dofStrength: lerp(0.26, 0.14, u),
      focusDistance: Math.hypot(posX - lookX, posZ - lookZ),
      shake: lerp(0.05, 0.02, u),
    };
  }

  if (storyTime < 6.5) {
    // 5.0-6.5s: Cars spiral into tight circle around (0,0); camera glides smoothly into elevated hero angle over the ring
    const u = smoothstep(5.0, 6.5, storyTime);
    const orbitAngle = lerp(0.75, 1.42, u);
    const radius = lerp(49.5, 31.5, u);
    const posX = Math.cos(orbitAngle) * radius;
    const posZ = Math.sin(orbitAngle) * radius;
    const posY = lerp(23.5, 14.5, u);

    return {
      posX,
      posY,
      posZ,
      lookX: lerp(2.0, 0, u),
      lookY: lerp(1.2, 2.2, u),
      lookZ: lerp(8.0, 0, u),
      fov: lerp(52, 46, u),
      motionBlur: lerp(0.34, 0.45, u),
      dofStrength: lerp(0.18, 0.42, u),
      focusDistance: Math.hypot(posX, posZ),
      shake: 0.025 + u * 0.03,
    };
  }

  // 6.5-8.0s: Bass hit! Camera punches gently inward with impact rumble as logo erupts from the smoke cloud
  const u = smoothstep(6.5, 8.0, storyTime);
  const punchDecay = Math.exp(-(storyTime - 6.5) * 6.5);
  const orbitAngle = lerp(1.42, 1.62, u);
  const radius = lerp(31.5, 25.0, u) - punchDecay * 1.6;
  const posX = Math.cos(orbitAngle) * radius;
  const posZ = Math.sin(orbitAngle) * radius;
  const posY = lerp(14.5, 11.2, u);

  return {
    posX,
    posY,
    posZ,
    lookX: 0,
    lookY: lerp(2.2, 2.6, u),
    lookZ: 0,
    fov: lerp(46, 52, punchDecay * 0.65) + u * 2.5,
    motionBlur: 0.25 + punchDecay * 0.62,
    dofStrength: lerp(0.45, 0.62, u),
    focusDistance: Math.hypot(posX, posZ),
    shake: punchDecay * 0.38,
  };
}
