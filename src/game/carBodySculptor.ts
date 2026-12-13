import * as THREE from 'three';

export type CarModelId = 'r34' | 'rx7' | 's15';

export interface CarReplicaProfile {
  id: CarModelId;
  displayName: string;
  subtitle: string;
  badgeText: string;
  plateText: string;
  paintHex: number;
  paintMetalness: number;
  paintRoughness: number;
  hoodCarbon: boolean;
  roofCarbon: boolean;
  rimHex: number;
  rimLipHex: number;
  caliperHex: number;
  wingStyle: 'r34_dual' | 'rx7_gt' | 's15_drift';
  headlightStyle: 'r34_xenon' | 'rx7_sleek' | 's15_cateye';
  taillightStyle: 'r34_quad' | 'rx7_bar' | 's15_blade';
  exhaustStyle: 'single_cannon' | 'dual_twin';
  // Exact real-world scaled proportions (chassisTiltGroup local coords; axleY = 0.14, groundY = -0.20)
  zFront: number;
  zRear: number;
  halfWidthNose: number;
  halfWidthFrontArch: number;
  halfWidthWaist: number;
  halfWidthRearArch: number;
  halfWidthTail: number;
  archFlareFront: number;
  archFlareRear: number;
  hoodHeightFront: number;
  hoodHeightCowl: number;
  hoodPowerBulge: number;
  beltHeightDoor: number;
  beltHeightRear: number;
  tailDeckHeight: number;
  sideCreaseSharpness: number; // 0 = ultra-organic curvy (FD3S), 0.55 = sleek wedge (S15), 0.9 = crisp athletic (R34)
  frontMouthWidthRatio: number; // Fraction of nose width recessed for lower FMIC air dam
  frontMouthTopY: number;
  // Greenhouse & pillar proportions (authentic coupe proportions, NOT narrow bubble domes!)
  zWsBase: number;
  zWsTop: number;
  zRoofRear: number;
  zRearGlassEnd: number;
  roofHeightPeak: number;
  roofHalfWidth: number;
  cPillarWidthFactor: number;
  cPillarSailWidth: number; // Broad muscular C-pillar sail width (R34 wide, FD3S fastback sleek, S15 balanced)
  doubleBubbleRoof: boolean;
}

export const CAR_REPLICA_ORDER: readonly CarModelId[] = ['r34', 'rx7', 's15'] as const;

export const CAR_REPLICA_PROFILES: Record<CarModelId, CarReplicaProfile> = {
  r34: {
    id: 'r34',
    displayName: 'SKYLINE GT-R R34',
    subtitle: 'BAYSIDE BLUE · RB26 TWIN-TURBO SPEC',
    badgeText: 'GT-R',
    plateText: 'R34-GTR',
    paintHex: 0x0f4ec2, // Iconic Bayside Blue Metallic (TV2)
    paintMetalness: 0.84,
    paintRoughness: 0.16,
    hoodCarbon: false,
    roofCarbon: false,
    rimHex: 0xa6854d, // Classic Volk TE37 Bronze
    rimLipHex: 0xdde2ea,
    caliperHex: 0xdca424, // Gold Brembo 6-piston
    wingStyle: 'r34_dual',
    headlightStyle: 'r34_xenon',
    taillightStyle: 'r34_quad',
    exhaustStyle: 'single_cannon',
    // Real R34 GT-R proportions: 4.60m long, 1.88m widebody, tall muscular beltline, crisp 3-box coupe greenhouse
    zFront: -2.28,
    zRear: 2.22,
    halfWidthNose: 0.87,
    halfWidthFrontArch: 0.955,
    halfWidthWaist: 0.9,
    halfWidthRearArch: 0.97,
    halfWidthTail: 0.88,
    archFlareFront: 0.052,
    archFlareRear: 0.064,
    hoodHeightFront: 0.455,
    hoodHeightCowl: 0.575,
    hoodPowerBulge: 0.026,
    beltHeightDoor: 0.6,
    beltHeightRear: 0.64,
    tailDeckHeight: 0.625,
    sideCreaseSharpness: 0.88,
    frontMouthWidthRatio: 0.62,
    frontMouthTopY: 0.22,
    zWsBase: -0.78,
    zWsTop: -0.18,
    zRoofRear: 0.82,
    zRearGlassEnd: 1.54,
    roofHeightPeak: 1.055,
    roofHalfWidth: 0.665,
    cPillarWidthFactor: 0.94,
    cPillarSailWidth: 0.24,
    doubleBubbleRoof: false,
  },
  rx7: {
    id: 'rx7',
    displayName: 'RX-7 FD3S SPIRIT R',
    subtitle: 'VINTAGE CRIMSON · 13B TWIN-ROTOR DRIFT',
    badgeText: 'RX-7',
    plateText: 'FD3S-7',
    paintHex: 0xba121c, // Iconic Mazda Vintage Red Pearl
    paintMetalness: 0.8,
    paintRoughness: 0.14,
    hoodCarbon: false,
    roofCarbon: false,
    rimHex: 0x586070, // Brushed Satin Gunmetal Forged Deep-Dish
    rimLipHex: 0xe8edf5,
    caliperHex: 0xe82820,
    wingStyle: 'rx7_gt',
    headlightStyle: 'rx7_sleek',
    taillightStyle: 'rx7_bar',
    exhaustStyle: 'single_cannon',
    // Real FD3S proportions: low sweeping nose, dramatic Coke-bottle waist, voluptuous rear haunches, double-bubble fastback roof
    zFront: -2.22,
    zRear: 2.12,
    halfWidthNose: 0.84,
    halfWidthFrontArch: 0.965,
    halfWidthWaist: 0.855,
    halfWidthRearArch: 0.995,
    halfWidthTail: 0.84,
    archFlareFront: 0.065,
    archFlareRear: 0.082,
    hoodHeightFront: 0.395,
    hoodHeightCowl: 0.525,
    hoodPowerBulge: 0.018,
    beltHeightDoor: 0.545,
    beltHeightRear: 0.635,
    tailDeckHeight: 0.56,
    sideCreaseSharpness: 0.08,
    frontMouthWidthRatio: 0.66,
    frontMouthTopY: 0.215,
    zWsBase: -0.68,
    zWsTop: -0.06,
    zRoofRear: 0.64,
    zRearGlassEnd: 1.64, // Long flowing fastback hatch glass
    roofHeightPeak: 0.965,
    roofHalfWidth: 0.59,
    cPillarWidthFactor: 0.74,
    cPillarSailWidth: 0.14,
    doubleBubbleRoof: true,
  },
  s15: {
    id: 's15',
    displayName: 'SILVIA S15 SPEC-R',
    subtitle: 'PEWTER PEARL · SR20DET VERTEX AERO',
    badgeText: 'SPEC-R',
    plateText: 'S15-DRF',
    paintHex: 0xc2cdd9, // Iconic Pewter / Aero Silver Metallic
    paintMetalness: 0.88,
    paintRoughness: 0.15,
    hoodCarbon: true,
    roofCarbon: false,
    rimHex: 0xb88f50, // Concave Bronze Forged 6-spoke
    rimLipHex: 0xeef2f8,
    caliperHex: 0xe82820,
    wingStyle: 's15_drift',
    headlightStyle: 's15_cateye',
    taillightStyle: 's15_blade',
    exhaustStyle: 'dual_twin',
    // Real S15 proportions: sleek low pointed shark nose, smooth fast coupe roofline, muscular curved fenders & tucked aero tail
    zFront: -2.26,
    zRear: 2.16,
    halfWidthNose: 0.85,
    halfWidthFrontArch: 0.95,
    halfWidthWaist: 0.88,
    halfWidthRearArch: 0.965,
    halfWidthTail: 0.855,
    archFlareFront: 0.058,
    archFlareRear: 0.068,
    hoodHeightFront: 0.415,
    hoodHeightCowl: 0.545,
    hoodPowerBulge: 0.016,
    beltHeightDoor: 0.57,
    beltHeightRear: 0.62,
    tailDeckHeight: 0.59,
    sideCreaseSharpness: 0.52,
    frontMouthWidthRatio: 0.64,
    frontMouthTopY: 0.215,
    zWsBase: -0.74,
    zWsTop: -0.14,
    zRoofRear: 0.72,
    zRearGlassEnd: 1.52,
    roofHeightPeak: 1.0,
    roofHalfWidth: 0.625,
    cPillarWidthFactor: 0.84,
    cPillarSailWidth: 0.18,
    doubleBubbleRoof: false,
  },
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Monotone cubic Hermite spline evaluator (Fritsch-Carlson) — produces C1-continuous,
 * overshoot-free Class-A automotive curves with zero flat segments or kinks.
 */
function evalMonotoneCubic(x: number, keys: Array<[number, number]>): number {
  const n = keys.length;
  if (x <= keys[0][0]) return keys[0][1];
  if (x >= keys[n - 1][0]) return keys[n - 1][1];

  let i = 0;
  for (let k = 0; k < n - 1; k++) {
    if (x >= keys[k][0] && x <= keys[k + 1][0]) {
      i = k;
      break;
    }
  }

  const h = keys[i + 1][0] - keys[i][0];
  const slope = (k: number) => (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]);
  const dCurr = slope(i);

  const computeTangent = (idx: number) => {
    if (idx === 0) return slope(0);
    if (idx === n - 1) return slope(n - 2);
    const sPrev = slope(idx - 1);
    const sNext = slope(idx);
    if (sPrev * sNext <= 0) return 0;
    return (2 * sPrev * sNext) / (sPrev + sNext);
  };

  const m0 = computeTangent(i);
  const m1 = computeTangent(i + 1);
  const t = (x - keys[i][0]) / h;
  const t2 = t * t;
  const t3 = t2 * t;

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const val = h00 * keys[i][1] + h10 * h * m0 + h01 * keys[i + 1][1] + h11 * h * m1;
  if (!Number.isFinite(val)) return keys[i][1] + dCurr * (x - keys[i][0]);
  return val;
}

export interface BodySectionEval {
  z: number;
  wBot: number;
  wMid: number;
  wShoulder: number;
  yBot: number;
  yShoulder: number;
  yCenter: number;
  archLift: number;
  archFlare: number;
  fenderPeakLift: number;
}

export function evaluateBodyStation(
  z: number,
  p: CarReplicaProfile,
  halfBase: number
): BodySectionEval {
  const zFrontAxle = -halfBase;
  const zRearAxle = halfBase;

  // Smooth C1-continuous plan-view body width curve with full rounded bumper corners,
  // muscular front/rear arches, and authentic Coke-bottle waist tuck
  const baseWidth = evalMonotoneCubic(z, [
    [p.zFront, p.halfWidthNose * 0.72],
    [p.zFront + 0.05, p.halfWidthNose * 0.89],
    [p.zFront + 0.16, p.halfWidthNose * 0.985],
    [p.zFront + 0.34, p.halfWidthNose * 1.025],
    [zFrontAxle, p.halfWidthFrontArch],
    [zFrontAxle + 0.54, p.halfWidthWaist * 1.01],
    [-0.25, p.halfWidthWaist],
    [0.36, p.halfWidthWaist * 1.012],
    [zRearAxle - 0.48, p.halfWidthRearArch * 0.985],
    [zRearAxle, p.halfWidthRearArch],
    [p.zRear - 0.32, p.halfWidthTail * 1.03],
    [p.zRear - 0.12, p.halfWidthTail * 0.96],
    [p.zRear - 0.04, p.halfWidthTail * 0.88],
    [p.zRear, p.halfWidthTail * 0.76],
  ]);

  // Smooth circular wheel-arch cutout + sculpted widebody fender over-arch swell
  const archRadius = 0.392;
  const axleY = 0.14;
  let archLift = 0;
  let archFlare = 0;
  let fenderPeakLift = 0;

  for (const [axleZ, flareMax, isFront] of [
    [zFrontAxle, p.archFlareFront, true],
    [zRearAxle, p.archFlareRear, false],
  ] as const) {
    const dz = Math.abs(z - axleZ);
    if (dz < archRadius) {
      const circleY = axleY + Math.sqrt(Math.max(0, archRadius * archRadius - dz * dz));
      archLift = Math.max(archLift, circleY);
    }
    const flareSpan = archRadius * 1.58;
    if (dz < flareSpan) {
      const u = 1 - dz / flareSpan;
      const bell = u * u * (3 - 2 * u);
      archFlare = Math.max(archFlare, flareMax * bell);
      if (isFront) {
        // Classic FD3S / S15 / R34 sculpted front fender crown arch peaking gently over the front tire
        const crownBoost = p.id === 'rx7' ? 0.062 : p.id === 's15' ? 0.048 : 0.036;
        fenderPeakLift = Math.max(fenderPeakLift, crownBoost * bell);
      } else {
        const rearBoost = p.id === 'rx7' ? 0.042 : 0.022;
        fenderPeakLift = Math.max(fenderPeakLift, rearBoost * bell);
      }
    }
  }

  // Lower sill height: low coilover drift stance with smooth upward bumper chin & diffuser sweep
  let yBotBase = evalMonotoneCubic(z, [
    [p.zFront, 0.035],
    [p.zFront + 0.08, -0.042],
    [p.zFront + 0.25, -0.052],
    [zFrontAxle, -0.048],
    [0, -0.046],
    [zRearAxle, -0.042],
    [p.zRear - 0.26, -0.012],
    [p.zRear - 0.06, 0.045],
    [p.zRear, 0.09],
  ]);

  // Smooth shoulder beltline curve along entire car length
  const yShoulder =
    evalMonotoneCubic(z, [
      [p.zFront, p.hoodHeightFront * 0.72],
      [p.zFront + 0.08, p.hoodHeightFront * 0.92],
      [p.zFront + 0.22, p.hoodHeightFront * 1.01],
      [zFrontAxle, p.hoodHeightFront + (p.hoodHeightCowl - p.hoodHeightFront) * 0.56],
      [p.zWsBase, p.hoodHeightCowl],
      [0.0, p.beltHeightDoor],
      [0.72, p.beltHeightRear],
      [zRearAxle, p.beltHeightRear + 0.015],
      [p.zRear - 0.28, p.tailDeckHeight],
      [p.zRear - 0.08, p.tailDeckHeight - 0.022],
      [p.zRear, p.tailDeckHeight - 0.075],
    ]) + fenderPeakLift;

  if (archLift > yBotBase) {
    yBotBase = Math.min(archLift, yShoulder - 0.055);
  }

  // Smooth hood centerline power bulge + slight deck crown (flatter on R34, sculpted drop between high fenders on FD3S!)
  const hoodBulgeMask =
    smoothstep(p.zFront + 0.2, p.zFront + 0.62, z) *
    (1 - smoothstep(p.zWsBase - 0.22, p.zWsBase + 0.06, z));
  const noseRoundDrop = 1 - smoothstep(p.zFront, p.zFront + 0.22, z);
  const tailRoundDrop = smoothstep(p.zRear - 0.2, p.zRear, z);
  const baseCrown = p.id === 'rx7' ? 0.026 : p.id === 's15' ? 0.036 : 0.044;
  const crownLift =
    (baseCrown + p.hoodPowerBulge * hoodBulgeMask) *
    (1 - noseRoundDrop * 0.62) *
    (1 - tailRoundDrop * 0.55);

  // On RX-7 FD3S, the center hood sits slightly lower between the high sculpted front fenders!
  const yCenter = yShoulder - fenderPeakLift * (p.id === 'rx7' ? 0.55 : 0.35) + crownLift;

  const wShoulder = baseWidth * 0.955 + archFlare * 0.72;
  const wMid = baseWidth * (1.018 - p.sideCreaseSharpness * 0.01) + archFlare;
  const wBot = baseWidth * 0.96 + archFlare * 0.8;

  return {
    z,
    wBot,
    wMid,
    wShoulder,
    yBot: yBotBase,
    yShoulder,
    yCenter,
    archLift,
    archFlare,
    fenderPeakLift,
  };
}

/**
 * Evaluates a single high-resolution point on the smooth cross-section curve of the lower body
 * at normalized half-section parameter u in [0, 1] (0 = bottom sill edge, 0.5 = shoulder crest, 1 = centerline spine).
 */
export function evaluateBodyCrossSectionPoint(
  s: BodySectionEval,
  p: CarReplicaProfile,
  u: number
): { x: number; y: number } {
  const h = Math.max(0.06, s.yShoulder - s.yBot);
  const crease = p.sideCreaseSharpness;
  const deckSpan = s.yCenter - s.yShoulder;

  // 8-control-point Class-A automotive half-section sampled smoothly via Catmull-Rom / cubic interpolation
  // Side flank (u = 0..0.58) with subtle lower rocker tuck, muscular door tumblehome & crisp/organic shoulder hip
  // Top deck (u = 0.58..1.0) transitioning smoothly across fender crown onto hood/trunk power-bulge spine
  const xKeys: Array<[number, number]> = [
    [0.0, s.wBot * 0.93], // lower sill tuck under
    [0.08, s.wBot * 1.005], // rocker skirt lip
    [0.24, s.wMid * (1.02 - crease * 0.012)], // muscular lower door belly
    [0.44, s.wMid * (1.008 + crease * 0.006)], // upper door character line
    [0.56, s.wShoulder * (1.012 + crease * 0.012)], // shoulder hip crease
    [0.66, s.wShoulder * 0.925], // top fender shoulder roll-in
    [0.82, s.wShoulder * 0.52], // mid hood / trunk deck
    [1.0, 0.0], // centerline spine
  ];

  const yKeys: Array<[number, number]> = [
    [0.0, s.yBot],
    [0.08, s.yBot + h * 0.14],
    [0.24, s.yBot + h * 0.44],
    [0.44, s.yBot + h * (0.74 + crease * 0.04)],
    [0.56, s.yBot + h * (0.93 + crease * 0.03)],
    [0.66, s.yShoulder + deckSpan * 0.34 + s.fenderPeakLift * 0.18],
    [0.82, s.yShoulder + deckSpan * 0.82],
    [1.0, s.yCenter],
  ];

  return {
    x: evalMonotoneCubic(u, xKeys),
    y: evalMonotoneCubic(u, yKeys),
  };
}

/**
 * Generates ultra-dense, smoothly graded longitudinal Z stations (~115 rings)
 * so bumpers, fenders, hood, doors, and circular wheel arches have zero visible polygon faceting!
 */
function buildLongitudinalStations(p: CarReplicaProfile, halfBase: number): number[] {
  const pts = new Set<number>();
  const addRange = (a: number, b: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      const z = a + ((b - a) * i) / steps;
      pts.add(Math.round(z * 1000) / 1000);
    }
  };

  // Ultra-dense rounded front bumper & nose lip wrap
  addRange(p.zFront, p.zFront + 0.12, 8);
  addRange(p.zFront + 0.12, p.zFront + 0.4, 10);
  // Smooth front overhang to front wheel arch
  addRange(p.zFront + 0.4, -halfBase - 0.44, 8);
  // Ultra-smooth circular front wheel arch cutout
  addRange(-halfBase - 0.44, -halfBase + 0.44, 24);
  // Smooth Coke-bottle door & waist flank
  addRange(-halfBase + 0.44, halfBase - 0.44, 20);
  // Ultra-smooth circular rear wheel arch cutout
  addRange(halfBase - 0.44, halfBase + 0.44, 24);
  // Rear quarter haunch to rear bumper wrap
  addRange(halfBase + 0.44, p.zRear - 0.36, 8);
  // Ultra-dense rounded rear bumper wrap
  addRange(p.zRear - 0.36, p.zRear - 0.1, 8);
  addRange(p.zRear - 0.1, p.zRear, 6);

  return Array.from(pts).sort((a, b) => a - b);
}

/**
 * Builds the Class-A high-resolution compound-curved automotive lower body shell
 * (~112 longitudinal rings × 29 cross-section vertices = ~3,250 smooth vertices!)
 * with true rounded front/rear bumper caps, smooth sculpted front bumper air-dam recess,
 * circular wheel-arch cutouts, flared fenders, and liquid-smooth reflections.
 */
export function buildSculptedBodyShell(
  p: CarReplicaProfile,
  halfBase: number
): THREE.BufferGeometry {
  const zStations = buildLongitudinalStations(p, halfBase);
  const numZ = zStations.length;
  const halfSteps = 14; // 0..14 -> 15 points per half, mirrored => 29 smooth vertices per ring!
  const numV = halfSteps * 2 + 1;
  const ringVertCount = numZ * numV;

  // Build multi-ring domed front & rear end caps instead of a single spiky triangle fan!
  const capRings = 4;
  const frontCapStart = ringVertCount;
  const frontCapCenter = frontCapStart + capRings * numV;
  const rearCapStart = frontCapCenter + 1;
  const rearCapCenter = rearCapStart + capRings * numV;
  const totalVerts = rearCapCenter + 1;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const zSpan = p.zRear - p.zFront;

  for (let iz = 0; iz < numZ; iz++) {
    const z = zStations[iz];
    const s = evaluateBodyStation(z, p, halfBase);
    const uLen = (z - p.zFront) / zSpan;

    for (let iv = 0; iv < numV; iv++) {
      const mirrorIdx = iv <= halfSteps ? iv : numV - 1 - iv;
      const signX = iv < halfSteps ? -1 : iv > halfSteps ? 1 : 0;
      const uSec = mirrorIdx / halfSteps;
      const pt = evaluateBodyCrossSectionPoint(s, p, uSec);

      // Gentle front nose rounding curvature along X (plan-view aerodynamic bumper wrap!)
      const noseFactor = 1 - smoothstep(p.zFront, p.zFront + 0.32, z);
      const tailFactor = smoothstep(p.zRear - 0.28, p.zRear, z);
      const xNorm = s.wMid > 0.01 ? Math.abs(pt.x) / s.wMid : 0;
      const noseCurveZ = -0.058 * (1 - xNorm * xNorm) * noseFactor;
      const tailCurveZ = 0.044 * (1 - xNorm * xNorm) * tailFactor;

      const vIdx = iz * numV + iv;
      positions[vIdx * 3] = signX * pt.x;
      positions[vIdx * 3 + 1] = pt.y;
      positions[vIdx * 3 + 2] = z + noseCurveZ + tailCurveZ;

      uvs[vIdx * 2] = uLen;
      uvs[vIdx * 2 + 1] = iv / (numV - 1);
    }
  }

  // Smooth multi-ring front bumper face cap (with recessed dark lower air-dam mouth cavity!)
  const frontEval = evaluateBodyStation(zStations[0], p, halfBase);
  const frontCenterY = (frontEval.yBot + frontEval.yCenter) * 0.52;
  const frontCenterZ = p.zFront - 0.068;

  for (let r = 0; r < capRings; r++) {
    const frac = (r + 1) / (capRings + 1); // 0.2 .. 0.8 inward toward nose center
    const scale = 1 - frac;
    const bulgeZ = Math.sin(frac * Math.PI * 0.5) * 0.022;
    for (let iv = 0; iv < numV; iv++) {
      const baseIdx = iv; // ring 0
      const bx = positions[baseIdx * 3];
      const by = positions[baseIdx * 3 + 1];
      const bz = positions[baseIdx * 3 + 2];

      const cx = bx * scale;
      const cy = THREE.MathUtils.lerp(by, frontCenterY, frac);
      let cz = THREE.MathUtils.lerp(bz, frontCenterZ, frac * 0.72) - bulgeZ;

      // Sculpt an authentic recessed front bumper air-dam mouth inward for the exposed FMIC!
      const mouthHalfW = frontEval.wBot * p.frontMouthWidthRatio;
      const inMouthX = 1 - smoothstep(mouthHalfW * 0.78, mouthHalfW * 1.05, Math.abs(cx));
      const inMouthY =
        smoothstep(0.02, 0.065, cy) * (1 - smoothstep(p.frontMouthTopY - 0.02, p.frontMouthTopY + 0.04, cy));
      cz += inMouthX * inMouthY * 0.085;

      const dst = frontCapStart + r * numV + iv;
      positions[dst * 3] = cx;
      positions[dst * 3 + 1] = cy;
      positions[dst * 3 + 2] = cz;
      uvs[dst * 2] = 0;
      uvs[dst * 2 + 1] = iv / (numV - 1);
    }
  }
  positions[frontCapCenter * 3] = 0;
  positions[frontCapCenter * 3 + 1] = frontCenterY;
  positions[frontCapCenter * 3 + 2] = frontCenterZ;
  uvs[frontCapCenter * 2] = 0;
  uvs[frontCapCenter * 2 + 1] = 0.5;

  // Smooth multi-ring rear fascia cap (clean sculpted bumper & recessed license plate bay!)
  const rearEval = evaluateBodyStation(zStations[numZ - 1], p, halfBase);
  const rearCenterY = (rearEval.yBot + rearEval.yCenter) * 0.52;
  const rearCenterZ = p.zRear + 0.052;
  const lastRingOffset = (numZ - 1) * numV;

  for (let r = 0; r < capRings; r++) {
    const frac = (r + 1) / (capRings + 1);
    const scale = 1 - frac;
    const bulgeZ = Math.sin(frac * Math.PI * 0.5) * 0.016;
    for (let iv = 0; iv < numV; iv++) {
      const baseIdx = lastRingOffset + iv;
      const bx = positions[baseIdx * 3];
      const by = positions[baseIdx * 3 + 1];
      const bz = positions[baseIdx * 3 + 2];

      const cx = bx * scale;
      const cy = THREE.MathUtils.lerp(by, rearCenterY, frac);
      const cz = THREE.MathUtils.lerp(bz, rearCenterZ, frac * 0.7) + bulgeZ;

      const dst = rearCapStart + r * numV + iv;
      positions[dst * 3] = cx;
      positions[dst * 3 + 1] = cy;
      positions[dst * 3 + 2] = cz;
      uvs[dst * 2] = 1;
      uvs[dst * 2 + 1] = iv / (numV - 1);
    }
  }
  positions[rearCapCenter * 3] = 0;
  positions[rearCapCenter * 3 + 1] = rearCenterY;
  positions[rearCapCenter * 3 + 2] = rearCenterZ;
  uvs[rearCapCenter * 2] = 1;
  uvs[rearCapCenter * 2 + 1] = 0.5;

  const indices: number[] = [];

  // Main lofted outer surface + closed underbody floor
  for (let iz = 0; iz < numZ - 1; iz++) {
    for (let iv = 0; iv < numV - 1; iv++) {
      const a = iz * numV + iv;
      const b = (iz + 1) * numV + iv;
      const c = iz * numV + (iv + 1);
      const d = (iz + 1) * numV + (iv + 1);
      indices.push(a, b, c, b, d, c);
    }
    const l0 = iz * numV;
    const l1 = (iz + 1) * numV;
    const r0 = iz * numV + (numV - 1);
    const r1 = (iz + 1) * numV + (numV - 1);
    indices.push(r0, r1, l0, r1, l1, l0);
  }

  // Front cap concentric quads (facing -Z)
  for (let r = 0; r < capRings; r++) {
    const outerStart = r === 0 ? 0 : frontCapStart + (r - 1) * numV;
    const innerStart = frontCapStart + r * numV;
    for (let iv = 0; iv < numV - 1; iv++) {
      const o0 = outerStart + iv;
      const o1 = outerStart + iv + 1;
      const i0 = innerStart + iv;
      const i1 = innerStart + iv + 1;
      indices.push(i0, o0, o1, i0, o1, i1);
    }
    // Close bottom edge across sill
    indices.push(innerStart + numV - 1, outerStart + numV - 1, outerStart, innerStart + numV - 1, outerStart, innerStart);
  }
  const frontInnermost = frontCapStart + (capRings - 1) * numV;
  for (let iv = 0; iv < numV - 1; iv++) {
    indices.push(frontCapCenter, frontInnermost + iv, frontInnermost + iv + 1);
  }
  indices.push(frontCapCenter, frontInnermost + numV - 1, frontInnermost);

  // Rear cap concentric quads (facing +Z)
  for (let r = 0; r < capRings; r++) {
    const outerStart = r === 0 ? lastRingOffset : rearCapStart + (r - 1) * numV;
    const innerStart = rearCapStart + r * numV;
    for (let iv = 0; iv < numV - 1; iv++) {
      const o0 = outerStart + iv;
      const o1 = outerStart + iv + 1;
      const i0 = innerStart + iv;
      const i1 = innerStart + iv + 1;
      indices.push(i0, o1, o0, i0, i1, o1);
    }
    indices.push(innerStart + numV - 1, outerStart, outerStart + numV - 1, innerStart + numV - 1, innerStart, outerStart);
  }
  const rearInnermost = rearCapStart + (capRings - 1) * numV;
  for (let iv = 0; iv < numV - 1; iv++) {
    indices.push(rearCapCenter, rearInnermost + iv + 1, rearInnermost + iv);
  }
  indices.push(rearCapCenter, rearInnermost, rearInnermost + numV - 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Evaluates a point directly on the sculpted front nose surface for body-conforming
 * flush curved headlights, grilles & vents (zero sticking-out boxes!).
 */
export function evaluateNoseSurfacePoint(
  z: number,
  uSec: number,
  side: -1 | 1,
  p: CarReplicaProfile,
  halfBase: number,
  outwardOffset = 0.01
): THREE.Vector3 {
  const s = evaluateBodyStation(z, p, halfBase);
  const pt = evaluateBodyCrossSectionPoint(s, p, uSec);
  const noseFactor = 1 - smoothstep(p.zFront, p.zFront + 0.32, z);
  const xNorm = s.wMid > 0.01 ? Math.abs(pt.x) / s.wMid : 0;
  const noseCurveZ = -0.058 * (1 - xNorm * xNorm) * noseFactor;

  // Approximate outward surface normal along front corner
  const nx = side * (0.42 + 0.36 * xNorm);
  const ny = 0.25 + 0.45 * smoothstep(0.45, 0.72, uSec);
  const nz = -(0.82 - 0.32 * xNorm);
  const len = Math.hypot(nx, ny, nz) || 1;

  return new THREE.Vector3(
    side * pt.x + (nx / len) * outwardOffset,
    pt.y + (ny / len) * outwardOffset,
    z + noseCurveZ + (nz / len) * outwardOffset
  );
}

/**
 * Builds a sleek body-conforming curved polycarbonate lens / bezel patch mapped directly
 * onto the car's sculpted front nose corner so headlights sit 100% flush with real bodywork!
 */
export function buildConformingNosePatch(
  p: CarReplicaProfile,
  halfBase: number,
  side: -1 | 1,
  zMin: number,
  zMax: number,
  uMin: number,
  uMax: number,
  outwardOffset: number,
  segZ = 10,
  segU = 8
): THREE.BufferGeometry {
  const cols = segZ + 1;
  const rows = segU + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);

  for (let iz = 0; iz <= segZ; iz++) {
    const tz = iz / segZ;
    const z = THREE.MathUtils.lerp(zMin, zMax, tz);
    for (let iu = 0; iu <= segU; iu++) {
      const tu = iu / segU;
      const u = THREE.MathUtils.lerp(uMin, uMax, tu);
      const v = evaluateNoseSurfacePoint(z, u, side, p, halfBase, outwardOffset);
      const idx = iz * rows + iu;
      positions[idx * 3] = v.x;
      positions[idx * 3 + 1] = v.y;
      positions[idx * 3 + 2] = v.z;
      uvs[idx * 2] = tz;
      uvs[idx * 2 + 1] = tu;
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < segZ; iz++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iz * rows + iu;
      const b = (iz + 1) * rows + iu;
      const c = iz * rows + (iu + 1);
      const d = (iz + 1) * rows + (iu + 1);
      if (side < 0) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds sculpted widebody wheel-arch fender lip flares hugging all 4 circular wheel cutouts
 * for unmistakable JDM drift stance and razor-sharp arch silhouette.
 */
export function buildWheelArchFlareGeometry(
  p: CarReplicaProfile,
  halfBase: number,
  isFront: boolean,
  side: -1 | 1
): THREE.BufferGeometry {
  const axleZ = isFront ? -halfBase : halfBase;
  const axleY = 0.14;
  const rInner = 0.392;
  const rOuter = 0.445;
  const segs = 22;
  const angleStart = -Math.PI * 0.08;
  const angleEnd = Math.PI * 1.08;

  const positions = new Float32Array((segs + 1) * 3 * 3);
  const uvs = new Float32Array((segs + 1) * 3 * 2);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = THREE.MathUtils.lerp(angleStart, angleEnd, t);
    const cz = axleZ - Math.cos(ang) * rInner;
    const cy = Math.max(-0.04, axleY + Math.sin(ang) * rInner);
    const oz = axleZ - Math.cos(ang) * rOuter;
    const oy = Math.max(-0.04, axleY + Math.sin(ang) * rOuter);

    const s = evaluateBodyStation(cz, p, halfBase);
    const flareX = s.wMid * 1.012;
    const lipOut = Math.sin(t * Math.PI) * 0.028;

    const base = i * 3;
    // 0: inner wheel-well return edge
    positions[base * 3] = side * (flareX - 0.025);
    positions[base * 3 + 1] = cy;
    positions[base * 3 + 2] = cz;
    uvs[base * 2] = t;
    uvs[base * 2 + 1] = 0;

    // 1: outer proud arch crest lip
    positions[(base + 1) * 3] = side * (flareX + lipOut);
    positions[(base + 1) * 3 + 1] = (cy + oy) * 0.5;
    positions[(base + 1) * 3 + 2] = (cz + oz) * 0.5;
    uvs[(base + 1) * 2] = t;
    uvs[(base + 1) * 2 + 1] = 0.5;

    // 2: outer blend back into fender skin
    positions[(base + 2) * 3] = side * (flareX - 0.008);
    positions[(base + 2) * 3 + 1] = oy;
    positions[(base + 2) * 3 + 2] = oz;
    uvs[(base + 2) * 2] = t;
    uvs[(base + 2) * 2 + 1] = 1;
  }

  const indices: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    const b = (i + 1) * 3;
    for (let j = 0; j < 2; j++) {
      if (side > 0) {
        indices.push(a + j, b + j, a + j + 1, b + j, b + j + 1, a + j + 1);
      } else {
        indices.push(a + j, a + j + 1, b + j, b + j, a + j + 1, b + j + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Evaluates the authentic coupe greenhouse geometry at longitudinal station z.
 */
function evaluateGreenhouseStation(
  z: number,
  p: CarReplicaProfile,
  halfBase: number
): {
  wBase: number;
  wTop: number;
  yBase: number;
  ySideTop: number;
  yRoofCenter: number;
} {
  const body = evaluateBodyStation(z, p, halfBase);
  const wBase = body.wShoulder * 0.91;
  const yBase = body.yShoulder - 0.012;

  const yTopRaw = evalMonotoneCubic(z, [
    [p.zWsBase, yBase + 0.025],
    [p.zWsBase + 0.16, yBase + (p.roofHeightPeak - yBase) * 0.34],
    [p.zWsTop, p.roofHeightPeak - 0.022],
    [(p.zWsTop + p.zRoofRear) * 0.5, p.roofHeightPeak],
    [p.zRoofRear, p.roofHeightPeak - 0.028],
    [(p.zRoofRear + p.zRearGlassEnd) * 0.52, yBase + (p.roofHeightPeak - yBase) * 0.48],
    [p.zRearGlassEnd, yBase + 0.028],
  ]);

  // Authentic JDM coupe roof width (broad & grounded on R34, sleek teardrop on FD3S, balanced on S15)
  const wTop = evalMonotoneCubic(z, [
    [p.zWsBase, wBase * 0.89],
    [p.zWsTop, p.roofHalfWidth * 0.96],
    [(p.zWsTop + p.zRoofRear) * 0.5, p.roofHalfWidth],
    [p.zRoofRear, p.roofHalfWidth * p.cPillarWidthFactor],
    [p.zRearGlassEnd, wBase * 0.84 * p.cPillarWidthFactor],
  ]);

  const roofMask =
    smoothstep(p.zWsBase, p.zWsTop, z) * (1 - smoothstep(p.zRoofRear, p.zRearGlassEnd, z));
  const crown = (p.id === 'r34' ? 0.028 : 0.042) * (0.45 + 0.55 * roofMask);

  return {
    wBase,
    wTop,
    yBase,
    ySideTop: yTopRaw - crown * 0.5,
    yRoofCenter: yTopRaw + crown * 0.5,
  };
}

/**
 * Builds the smooth high-resolution compound-curved tinted glass canopy (windshield + side + rear glass).
 */
export function buildSculptedGlassCanopy(
  p: CarReplicaProfile,
  halfBase: number
): THREE.BufferGeometry {
  const numZ = 42;
  const halfSteps = 8;
  const numV = halfSteps * 2 + 1;
  const positions = new Float32Array(numZ * numV * 3);
  const uvs = new Float32Array(numZ * numV * 2);

  for (let iz = 0; iz < numZ; iz++) {
    const t = iz / (numZ - 1);
    const z = p.zWsBase + (p.zRearGlassEnd - p.zWsBase) * t;
    const g = evaluateGreenhouseStation(z, p, halfBase);

    for (let iv = 0; iv < numV; iv++) {
      const m = iv <= halfSteps ? iv : numV - 1 - iv;
      const sx = iv < halfSteps ? -1 : iv > halfSteps ? 1 : 0;
      const u = m / halfSteps; // 0 = base sill, 0.5 = roof rail edge, 1 = centerline roof

      let x: number;
      let y: number;
      if (u <= 0.5) {
        const s = u / 0.5;
        // Curved automotive side window tumblehome
        const bow = Math.sin(s * Math.PI) * 0.024;
        x = THREE.MathUtils.lerp(g.wBase, g.wTop, s) + bow;
        y = THREE.MathUtils.lerp(g.yBase, g.ySideTop, s) + bow * 0.35;
      } else {
        const s = (u - 0.5) / 0.5;
        x = g.wTop * (1 - s);
        const arch = Math.sin(s * Math.PI * 0.5);
        y = THREE.MathUtils.lerp(g.ySideTop, g.yRoofCenter, arch);
      }

      // Gentle wrap-around curvature of front windshield and rear glass along Z!
      const xRatio = g.wBase > 0.01 ? x / g.wBase : 0;
      const wsCurve = (1 - smoothstep(p.zWsBase, p.zWsTop + 0.1, z)) * 0.075 * xRatio * xRatio;
      const rgCurve = -smoothstep(p.zRoofRear - 0.1, p.zRearGlassEnd, z) * 0.065 * xRatio * xRatio;

      const idx = iz * numV + iv;
      positions[idx * 3] = sx * x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z + wsCurve + rgCurve;
      uvs[idx * 2] = t;
      uvs[idx * 2 + 1] = iv / (numV - 1);
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < numZ - 1; iz++) {
    for (let iv = 0; iv < numV - 1; iv++) {
      const a = iz * numV + iv;
      const b = (iz + 1) * numV + iv;
      const c = iz * numV + (iv + 1);
      const d = (iz + 1) * numV + (iv + 1);
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the smooth contoured sheet-metal roof skin panel (including iconic FD3S double-bubble contour!).
 */
export function buildSculptedRoofPanel(
  p: CarReplicaProfile,
  halfBase: number
): THREE.BufferGeometry {
  const numZ = 22;
  const halfSteps = 6;
  const numV = halfSteps * 2 + 1;
  const z0 = p.zWsTop - 0.03;
  const z1 = p.zRoofRear + 0.04;
  const positions = new Float32Array(numZ * numV * 3);
  const uvs = new Float32Array(numZ * numV * 2);

  for (let iz = 0; iz < numZ; iz++) {
    const t = iz / (numZ - 1);
    const z = z0 + (z1 - z0) * t;
    const g = evaluateGreenhouseStation(z, p, halfBase);
    const offset = 0.013;

    for (let iv = 0; iv < numV; iv++) {
      const m = iv <= halfSteps ? iv : numV - 1 - iv;
      const sx = iv < halfSteps ? -1 : iv > halfSteps ? 1 : 0;
      const u = m / halfSteps; // 0 = roof rail edge, 1 = center spine

      const x = (g.wTop + 0.022) * (1 - u);
      const arch = Math.sin(u * Math.PI * 0.5);
      // Iconic Mazda RX-7 FD3S double-bubble roof sculpt (slight center valley, subtle twin head domes)
      const doubleBubble = p.doubleBubbleRoof ? Math.sin(u * Math.PI) * 0.014 - (u > 0.75 ? 0.008 * (u - 0.75) / 0.25 : 0) : 0;
      const y = THREE.MathUtils.lerp(g.ySideTop, g.yRoofCenter, arch) + offset + doubleBubble;

      const idx = iz * numV + iv;
      positions[idx * 3] = sx * x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = t;
      uvs[idx * 2 + 1] = iv / (numV - 1);
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < numZ - 1; iz++) {
    for (let iv = 0; iv < numV - 1; iv++) {
      const a = iz * numV + iv;
      const b = (iz + 1) * numV + iv;
      const c = iz * numV + (iv + 1);
      const d = (iz + 1) * numV + (iv + 1);
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Helper to build a true flat-surfaced contoured sheet-metal structural pillar ribbon
 * hugging the exact tumblehome of the glass canopy (replaces cartoon floating tubes!).
 */
function buildContouredPillarStrip(
  p: CarReplicaProfile,
  halfBase: number,
  side: -1 | 1,
  zFrontTop: number,
  zFrontBot: number,
  zBackTop: number,
  zBackBot: number,
  outwardLift: number,
  segs = 12
): THREE.BufferGeometry {
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const uvs = new Float32Array((segs + 1) * 2 * 2);

  for (let i = 0; i <= segs; i++) {
    const s = i / segs; // 0 = base beltline, 1 = roof rail
    const z0 = THREE.MathUtils.lerp(zFrontBot, zFrontTop, s);
    const z1 = THREE.MathUtils.lerp(zBackBot, zBackTop, s);

    for (let j = 0; j < 2; j++) {
      const z = j === 0 ? z0 : z1;
      const g = evaluateGreenhouseStation(z, p, halfBase);
      const bow = Math.sin(s * Math.PI) * 0.024;
      const x = THREE.MathUtils.lerp(g.wBase, g.wTop, s) + bow + outwardLift;
      const y = THREE.MathUtils.lerp(g.yBase, g.ySideTop, s) + bow * 0.35 + outwardLift * 0.45;
      const xRatio = g.wBase > 0.01 ? x / g.wBase : 0;
      const wsCurve = (1 - smoothstep(p.zWsBase, p.zWsTop + 0.1, z)) * 0.075 * xRatio * xRatio;
      const rgCurve = -smoothstep(p.zRoofRear - 0.1, p.zRearGlassEnd, z) * 0.065 * xRatio * xRatio;

      const idx = i * 2 + j;
      positions[idx * 3] = side * x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z + wsCurve + rgCurve;
      uvs[idx * 2] = j;
      uvs[idx * 2 + 1] = s;
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = (i + 1) * 2;
    if (side > 0) {
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    } else {
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds solid contoured sheet-metal A-pillars, roof header rails, wide muscular C-pillar quarter sails,
 * and flush gloss-black B-pillar dividers — giving each replica its true real-world coupe greenhouse!
 * Returns pairs grouped per side: [A-pillar, roof-rail, C-pillar sail, B-pillar trim] × 2.
 */
export function buildCurvedPillarRails(
  p: CarReplicaProfile,
  halfBase: number
): THREE.BufferGeometry[] {
  const geos: THREE.BufferGeometry[] = [];
  const zB = THREE.MathUtils.lerp(p.zWsTop, p.zRoofRear, 0.56);

  for (const side of [-1, 1] as const) {
    // 0: Sculpted solid sheet-metal A-pillar framing the windshield & door glass
    geos.push(
      buildContouredPillarStrip(
        p,
        halfBase,
        side,
        p.zWsTop - 0.02,
        p.zWsBase - 0.02,
        p.zWsTop + 0.08,
        p.zWsBase + 0.09,
        0.012,
        14
      )
    );

    // 1: Muscular solid sheet-metal C-pillar quarter sail panel (exact replica width per model!)
    const cWidth = p.cPillarSailWidth;
    geos.push(
      buildContouredPillarStrip(
        p,
        halfBase,
        side,
        p.zRoofRear - cWidth * 0.48,
        p.zRearGlassEnd - cWidth * 1.18,
        p.zRoofRear + 0.05,
        p.zRearGlassEnd + 0.03,
        0.013,
        14
      )
    );

    // 2: Sleek gloss-black recessed B-pillar vertical divider between door & quarter glass
    geos.push(
      buildContouredPillarStrip(
        p,
        halfBase,
        side,
        zB - 0.01,
        zB - 0.045,
        zB + 0.055,
        zB + 0.03,
        0.008,
        8
      )
    );

    // 3: Sculpted upper roof-edge cant rail connecting A-pillar cleanly into C-pillar
    const railPts: THREE.Vector3[] = [];
    const samples = 14;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const z = THREE.MathUtils.lerp(p.zWsTop - 0.02, p.zRoofRear + 0.04, t);
      const g = evaluateGreenhouseStation(z, p, halfBase);
      railPts.push(new THREE.Vector3(side * (g.wTop + 0.014), g.ySideTop + 0.009, z));
    }
    geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 16, 0.022, 8, false));
  }

  return geos;
}

/**
 * Builds high-resolution curved hood panel overlay matching the exact body hood contour (S15 carbon hood!).
 */
export function buildSculptedHoodOverlay(
  p: CarReplicaProfile,
  halfBase: number
): THREE.BufferGeometry {
  const numZ = 24;
  const halfSteps = 6;
  const numV = halfSteps * 2 + 1;
  const z0 = p.zFront + 0.14;
  const z1 = p.zWsBase + 0.01;
  const positions = new Float32Array(numZ * numV * 3);
  const uvs = new Float32Array(numZ * numV * 2);

  for (let iz = 0; iz < numZ; iz++) {
    const t = iz / (numZ - 1);
    const z = z0 + (z1 - z0) * t;
    const s = evaluateBodyStation(z, p, halfBase);
    const lift = 0.009;

    for (let iv = 0; iv < numV; iv++) {
      const m = iv <= halfSteps ? iv : numV - 1 - iv;
      const sx = iv < halfSteps ? -1 : iv > halfSteps ? 1 : 0;
      const uSec = THREE.MathUtils.lerp(0.71, 1.0, m / halfSteps);
      const pt = evaluateBodyCrossSectionPoint(s, p, uSec);

      const noseFactor = 1 - smoothstep(p.zFront, p.zFront + 0.32, z);
      const xNorm = s.wMid > 0.01 ? Math.abs(pt.x) / s.wMid : 0;
      const noseCurveZ = -0.058 * (1 - xNorm * xNorm) * noseFactor;

      const idx = iz * numV + iv;
      positions[idx * 3] = sx * pt.x;
      positions[idx * 3 + 1] = pt.y + lift;
      positions[idx * 3 + 2] = z + noseCurveZ;
      uvs[idx * 2] = t;
      uvs[idx * 2 + 1] = iv / (numV - 1);
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < numZ - 1; iz++) {
    for (let iv = 0; iv < numV - 1; iv++) {
      const a = iz * numV + iv;
      const b = (iz + 1) * numV + iv;
      const c = iz * numV + (iv + 1);
      const d = (iz + 1) * numV + (iv + 1);
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a true cambered NACA motorsport airfoil wing blade (zero flat rectangular slabs!).
 */
export function buildAirfoilWingBladeGeometry(
  spanWidth: number,
  chordDepth: number,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Cross-section in XY where X = chord (-chord/2 leading edge .. +chord/2 trailing edge), Y = camber
  const halfC = chordDepth * 0.5;
  shape.moveTo(-halfC, 0);
  // Smooth rounded leading edge & cambered upper surface
  shape.bezierCurveTo(-halfC, thickness * 0.65, -halfC * 0.2, thickness * 0.6, halfC, thickness * 0.25);
  // Crisp trailing edge
  shape.lineTo(halfC, thickness * 0.06);
  // Concave downforce under-surface
  shape.bezierCurveTo(halfC * 0.2, -thickness * 0.22, -halfC * 0.55, -thickness * 0.45, -halfC, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: spanWidth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.translate(0, 0, -spanWidth * 0.5);
  // Rotate so span runs along X and chord runs along Z (+Z trailing edge)
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds profiled LatheGeometry rubber drift tire (curved rounded shoulders + sidewall profile),
 * stepped deep-dish forged wheel barrel, and tapered beveled forged spoke geometry!
 */
export function buildForgedWheelGeometries(
  wheelRadius: number,
  tyreWidth: number
): {
  tyreGeo: THREE.BufferGeometry;
  barrelLipGeo: THREE.BufferGeometry;
  innerBarrelGeo: THREE.BufferGeometry;
  hubCapGeo: THREE.BufferGeometry;
  forgedSpokeGeo: THREE.BufferGeometry;
} {
  const hw = tyreWidth * 0.5;
  const rRim = wheelRadius * 0.695;
  const rOuter = wheelRadius;

  // Curved semi-slick drift tire profile (high-segment smooth LatheGeometry!)
  const tyrePts = [
    new THREE.Vector2(rRim * 0.94, -hw * 0.88),
    new THREE.Vector2(rRim * 1.03, -hw * 0.96),
    new THREE.Vector2(rRim + (rOuter - rRim) * 0.48, -hw * 1.035),
    new THREE.Vector2(rOuter * 0.965, -hw * 0.95),
    new THREE.Vector2(rOuter, -hw * 0.76),
    new THREE.Vector2(rOuter * 1.005, 0),
    new THREE.Vector2(rOuter, hw * 0.76),
    new THREE.Vector2(rOuter * 0.965, hw * 0.95),
    new THREE.Vector2(rRim + (rOuter - rRim) * 0.48, hw * 1.035),
    new THREE.Vector2(rRim * 1.03, hw * 0.96),
    new THREE.Vector2(rRim * 0.94, hw * 0.88),
  ];
  const tyreGeo = new THREE.LatheGeometry(tyrePts, 36);
  tyreGeo.rotateZ(Math.PI / 2);

  // Stepped polished deep-dish outer barrel lip
  const lipPts = [
    new THREE.Vector2(rRim * 0.84, hw * 0.28),
    new THREE.Vector2(rRim * 0.86, hw * 0.46),
    new THREE.Vector2(rRim * 0.92, hw * 0.56),
    new THREE.Vector2(rRim * 0.96, hw * 0.84),
    new THREE.Vector2(rRim * 1.02, hw * 0.9),
    new THREE.Vector2(rRim * 0.98, hw * 0.94),
  ];
  const barrelLipGeo = new THREE.LatheGeometry(lipPts, 36);
  barrelLipGeo.rotateZ(-Math.PI / 2);

  const innerBarrelGeo = new THREE.CylinderGeometry(
    rRim * 0.84,
    rRim * 0.84,
    tyreWidth * 0.72,
    30,
    1,
    true
  );
  innerBarrelGeo.rotateZ(Math.PI / 2);

  const hubPts = [
    new THREE.Vector2(rRim * 0.27, -hw * 0.08),
    new THREE.Vector2(rRim * 0.29, hw * 0.14),
    new THREE.Vector2(rRim * 0.23, hw * 0.24),
    new THREE.Vector2(0.001, hw * 0.25),
  ];
  const hubCapGeo = new THREE.LatheGeometry(hubPts, 24);
  hubCapGeo.rotateZ(-Math.PI / 2);

  // Sculpted beveled tapered TE37 / forged monoblock wheel spoke (not a sharp rectangle!)
  const spokeLen = wheelRadius * 0.62;
  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-0.025, 0);
  spokeShape.lineTo(0.025, 0);
  spokeShape.lineTo(0.019, spokeLen);
  spokeShape.lineTo(-0.019, spokeLen);
  spokeShape.closePath();
  const forgedSpokeGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  forgedSpokeGeo.translate(0, -spokeLen * 0.5, -0.009);
  forgedSpokeGeo.rotateY(Math.PI / 2);

  return { tyreGeo, barrelLipGeo, innerBarrelGeo, hubCapGeo, forgedSpokeGeo };
}
