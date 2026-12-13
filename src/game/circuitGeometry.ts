/**
 * Pure procedural geometry math for the Apex Proving Ground Outer Drift Circuit.
 * Wraps seamlessly around the central 76m-radius Stunt & Skidpad Arena and connects
 * via two wide 29m North & South access runways so players can flow directly from
 * the arena out onto a ~1.35 km flowing drift circuit (and back in!) without loading screens.
 */

export interface CircuitSample {
  x: number;
  z: number;
  tx: number; // unit tangent X (clockwise direction: North goes East +X)
  tz: number; // unit tangent Z
  nx: number; // outward unit normal X (pointing away from circuit interior)
  nz: number; // outward unit normal Z
  curvature: number; // signed curvature (rad/m) for placing kerbs & corner chevron boards
  s: number; // cumulative arc length (m)
}

export interface CircuitWallSegment {
  x: number;
  z: number;
  length: number;
  rotY: number;
  side: 'outer' | 'inner';
}

export interface CircuitData {
  samples: CircuitSample[];
  totalLengthM: number;
  roadHalfWidthM: number;
  shoulderWidthM: number;
  wallOffsetM: number;
  walls: CircuitWallSegment[];
  connectorWalls: CircuitWallSegment[];
  portalHalfWidthM: number;
  northGateZ: number;
  southGateZ: number;
  maxExtentM: number;
}

// Smooth motorsport drift circuit control points (clockwise: North straight goes East +X)
// Designed with wide, flowing sweepers, long East Carousel, technical West Esses, and clear North/South gates
const CIRCUIT_CONTROL_POINTS: Array<[number, number]> = [
  [0, -142], // North Start/Finish straight (connects to North Arena Gate at x=0, z=-76)
  [82, -146], // Fast North-East entry
  [168, -124], // NE wide sweeping hairpin entry
  [212, -52], // East sweeping apex
  [192, 22], // East Dockyard mid-bend
  [218, 96], // SE long carousel entry
  [162, 162], // SE carousel apex
  [78, 152], // South-East exit toward South straight
  [0, 142], // South Back Straight (connects to South Arena Gate at x=0, z=+76)
  [-86, 152], // SW sweeper entry
  [-172, 134], // SW drift hairpin
  [-210, 58], // West Mountain Esses 1
  [-176, -12], // West Mountain Esses 2 (counter-lean S-bend!)
  [-212, -88], // NW wide sweeper
  [-152, -152], // NW corner exit
  [-78, -144], // North straight approach
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Generates uniformly sampled outer drift circuit centerline, normals, curvature,
 * and inner/outer barrier segments with clean wide openings at North & South Arena Portals.
 */
export function buildOuterCircuitData(sampleCount = 144): CircuitData {
  const nCtrl = CIRCUIT_CONTROL_POINTS.length;
  const rawPts: Array<{ x: number; z: number }> = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = (i / sampleCount) * nCtrl;
    const idx = Math.floor(u) % nCtrl;
    const localT = u - Math.floor(u);

    const p0 = CIRCUIT_CONTROL_POINTS[(idx - 1 + nCtrl) % nCtrl];
    const p1 = CIRCUIT_CONTROL_POINTS[idx];
    const p2 = CIRCUIT_CONTROL_POINTS[(idx + 1) % nCtrl];
    const p3 = CIRCUIT_CONTROL_POINTS[(idx + 2) % nCtrl];

    rawPts.push({
      x: catmullRom(p0[0], p1[0], p2[0], p3[0], localT),
      z: catmullRom(p0[1], p1[1], p2[1], p3[1], localT),
    });
  }

  const samples: CircuitSample[] = [];
  let accumS = 0;
  let maxExtentM = 0;

  for (let i = 0; i < sampleCount; i++) {
    const prev = rawPts[(i - 1 + sampleCount) % sampleCount];
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % sampleCount];

    if (i > 0) {
      accumS += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    }

    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;

    // For clockwise loop in XZ (X right, Z down): outward normal is (tz, -tx)
    const nx = tz;
    const nz = -tx;

    // Signed curvature from angle change between prev->curr and curr->next
    const v1x = curr.x - prev.x;
    const v1z = curr.z - prev.z;
    const v2x = next.x - curr.x;
    const v2z = next.z - curr.z;
    const l1 = Math.hypot(v1x, v1z) || 1;
    const l2 = Math.hypot(v2x, v2z) || 1;
    const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
    const segAvg = (l1 + l2) * 0.5;
    const curvature = Math.asin(Math.max(-1, Math.min(1, cross))) / segAvg;

    const r = Math.hypot(curr.x, curr.z);
    if (r > maxExtentM) maxExtentM = r;

    samples.push({
      x: curr.x,
      z: curr.z,
      tx,
      tz,
      nx,
      nz,
      curvature,
      s: accumS,
    });
  }

  const last = rawPts[sampleCount - 1];
  const first = rawPts[0];
  const totalLengthM = accumS + Math.hypot(first.x - last.x, first.z - last.z);

  const roadHalfWidthM = 13.0; // Generous 26m-wide drift asphalt!
  const shoulderWidthM = 4.5; // Forgiving 4.5m paved runoff shoulder each side
  const wallOffsetM = roadHalfWidthM + shoulderWidthM; // 17.5m from centerline to barrier
  const portalHalfWidthM = 14.5; // Wide 29m-wide entry/exit portals connecting to central arena

  const walls: CircuitWallSegment[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % sampleCount];

    for (const side of ['outer', 'inner'] as const) {
      const sign = side === 'outer' ? 1 : -1;
      const ax = a.x + a.nx * wallOffsetM * sign;
      const az = a.z + a.nz * wallOffsetM * sign;
      const bx = b.x + b.nx * wallOffsetM * sign;
      const bz = b.z + b.nz * wallOffsetM * sign;

      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;

      // Leave clean open doorway gaps on INNER wall at North (x≈0, z<0) & South (x≈0, z>0) portals!
      if (side === 'inner' && Math.abs(mx) < portalHalfWidthM + 2.5 && Math.abs(mz) > 95) {
        continue;
      }

      const segLen = Math.hypot(bx - ax, bz - az) + 0.35;
      const rotY = -Math.atan2(bz - az, bx - ax);

      walls.push({
        x: mx,
        z: mz,
        length: segLen,
        rotY,
        side,
      });
    }
  }

  // Connector corridor side guardrails linking Central Arena portals (z = ±76) to Outer Circuit inner edge (z ≈ ±124.5)
  const northInnerZ = -142 + wallOffsetM;
  const arenaPortalZ = 75.5;
  const connLen = Math.abs(northInnerZ) - arenaPortalZ + 2.5;
  const connMidZ = (Math.abs(northInnerZ) + arenaPortalZ) * 0.5;

  const connectorWalls: CircuitWallSegment[] = [];
  for (const endSign of [-1, 1]) {
    for (const sideSign of [-1, 1]) {
      connectorWalls.push({
        x: sideSign * (portalHalfWidthM + 0.6),
        z: endSign * connMidZ,
        length: connLen,
        rotY: Math.PI / 2,
        side: 'outer',
      });
    }
  }

  return {
    samples,
    totalLengthM,
    roadHalfWidthM,
    shoulderWidthM,
    wallOffsetM,
    walls,
    connectorWalls,
    portalHalfWidthM,
    northGateZ: -76,
    southGateZ: 76,
    maxExtentM: maxExtentM + wallOffsetM + 10,
  };
}
