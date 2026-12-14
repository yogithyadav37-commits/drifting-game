import type { ArenaMapData, MinimapSegment, TimeOfDay } from './types';
import type { WallColliderBox } from './rapierVehicle';

export type TrackId =
  | 'free_roam'
  | 'city_night'
  | 'mountain_pass'
  | 'docks'
  | 'desert'
  | 'snow';

export type SessionMode = 'free_roam' | 'drift' | 'time_trial';

export interface TrackSurfaceProfile {
  label: string;
  gripScale: number; // Multiplier on base tyre peak grip (1.0 = dry asphalt, 0.72 = packed snow)
  rollingDragScale: number;
  smokeHex: number;
  skidMarkHex: number;
  skidMarkOpacity: number;
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  shortName: string;
  location: string;
  tagline: string;
  recommendedTimeOfDay: TimeOfDay;
  parLapSec: number;
  roadHalfWidthM: number;
  shoulderWidthM: number;
  surface: TrackSurfaceProfile;
  controlPoints: Array<[number, number]>; // Empty for free_roam (uses proving ground arenaBuilder)
}

export interface TrackSplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number; // outward normal in XZ
  nz: number;
  curvature: number;
  s: number; // cumulative arc length (m)
}

export interface TrackCheckpoint {
  index: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
  s: number;
  isStartFinish: boolean;
}

export interface TrackWallSegment {
  x: number;
  z: number;
  length: number;
  rotY: number;
  side: 'outer' | 'inner';
}

export interface GeneratedTrackGeometry {
  definition: TrackDefinition;
  samples: TrackSplineSample[];
  totalLengthM: number;
  roadHalfWidthM: number;
  shoulderWidthM: number;
  wallOffsetM: number;
  walls: TrackWallSegment[];
  wallColliders: WallColliderBox[];
  checkpoints: TrackCheckpoint[];
  clippingZones: Array<{ x: number; z: number; radius: number; label: string }>;
  spawnPos: { x: number; y: number; z: number };
  spawnHeading: number; // Three.js Y rotation where forward = (-sin(rotY), -cos(rotY))
  maxExtentM: number;
  mapData: ArenaMapData;
}

export const TRACK_ORDER: readonly TrackId[] = [
  'free_roam',
  'city_night',
  'mountain_pass',
  'docks',
  'desert',
  'snow',
] as const;

export const TRACK_CATALOG: Record<TrackId, TrackDefinition> = {
  free_roam: {
    id: 'free_roam',
    name: 'Proving Ground Free Roam',
    shortName: 'FREE ROAM',
    location: 'APEX TEST COMPLEX',
    tagline: 'Open drift pad, stunt ramps, containers & connected 1.35 km loop',
    recommendedTimeOfDay: 'dusk',
    parLapSec: 52,
    roadHalfWidthM: 13.0,
    shoulderWidthM: 4.5,
    surface: {
      label: 'DRY ASPHALT',
      gripScale: 1.0,
      rollingDragScale: 1.0,
      smokeHex: 0xe8eef6,
      skidMarkHex: 0x07090d,
      skidMarkOpacity: 0.68,
    },
    controlPoints: [],
  },
  city_night: {
    id: 'city_night',
    name: 'Shuto Bay City Night',
    shortName: 'CITY NIGHT',
    location: 'TOKYO BAY EXPRESS',
    tagline: 'Floodlit metropolitan highway sweepers & elevated skyline chicanes',
    recommendedTimeOfDay: 'night',
    parLapSec: 54,
    roadHalfWidthM: 12.2,
    shoulderWidthM: 3.4,
    surface: {
      label: 'HIGHWAY ASPHALT',
      gripScale: 1.0,
      rollingDragScale: 1.0,
      smokeHex: 0xcbd8ec,
      skidMarkHex: 0x05070b,
      skidMarkOpacity: 0.72,
    },
    controlPoints: [
      [0, -165],
      [96, -165],
      [188, -148],
      [232, -82],
      [224, 18],
      [172, 74],
      [212, 148],
      [138, 198],
      [34, 178],
      [-58, 196],
      [-156, 172],
      [-216, 102],
      [-194, 14],
      [-228, -74],
      [-172, -152],
      [-92, -165],
    ],
  },
  mountain_pass: {
    id: 'mountain_pass',
    name: 'Haruna Mountain Pass',
    shortName: 'MOUNTAIN',
    location: 'GUNMA TOUGE LOOP',
    tagline: 'Technical alpine switchbacks, pine cliff ledges & flowing S-bends',
    recommendedTimeOfDay: 'dusk',
    parLapSec: 60,
    roadHalfWidthM: 11.4,
    shoulderWidthM: 3.2,
    surface: {
      label: 'TOUGE TARMAC',
      gripScale: 0.95,
      rollingDragScale: 1.02,
      smokeHex: 0xe6ecf4,
      skidMarkHex: 0x0b0d12,
      skidMarkOpacity: 0.68,
    },
    controlPoints: [
      [0, -172],
      [84, -176],
      [166, -158],
      [216, -98],
      [164, -38],
      [236, 36],
      [212, 134],
      [132, 188],
      [48, 128],
      [-36, 184],
      [-136, 176],
      [-214, 118],
      [-176, 36],
      [-234, -46],
      [-192, -138],
      [-104, -170],
    ],
  },
  docks: {
    id: 'docks',
    name: 'Yokohama Harbor Docks',
    shortName: 'DOCKS',
    location: 'PORT CONTAINER YARD',
    tagline: 'Fast portside straights, tight container hairpins & gantry cranes',
    recommendedTimeOfDay: 'dusk',
    parLapSec: 52,
    roadHalfWidthM: 12.6,
    shoulderWidthM: 3.8,
    surface: {
      label: 'PORT CONCRETE',
      gripScale: 0.92,
      rollingDragScale: 1.04,
      smokeHex: 0xdfe4ea,
      skidMarkHex: 0x101318,
      skidMarkOpacity: 0.64,
    },
    controlPoints: [
      [0, -152],
      [96, -152],
      [182, -142],
      [204, -64],
      [148, -12],
      [202, 58],
      [188, 148],
      [92, 166],
      [0, 148],
      [-92, 166],
      [-186, 142],
      [-198, 56],
      [-146, -8],
      [-202, -74],
      [-174, -148],
      [-94, -152],
    ],
  },
  desert: {
    id: 'desert',
    name: 'Red Rock Desert Canyon',
    shortName: 'DESERT',
    location: 'MOJAVE MESA SPEEDWAY',
    tagline: 'Wide high-speed canyon sweepers & dusty red-rock drift bowls',
    recommendedTimeOfDay: 'day',
    parLapSec: 56,
    roadHalfWidthM: 13.4,
    shoulderWidthM: 4.4,
    surface: {
      label: 'DUSTY TARMAC',
      gripScale: 0.87,
      rollingDragScale: 1.06,
      smokeHex: 0xe2c4a2,
      skidMarkHex: 0x261d17,
      skidMarkOpacity: 0.56,
    },
    controlPoints: [
      [0, -176],
      [108, -178],
      [204, -146],
      [246, -54],
      [226, 56],
      [178, 148],
      [96, 198],
      [-6, 168],
      [-96, 196],
      [-188, 152],
      [-242, 62],
      [-212, -28],
      [-244, -112],
      [-176, -174],
      [-92, -176],
    ],
  },
  snow: {
    id: 'snow',
    name: 'Hokkaido Frost Circuit',
    shortName: 'SNOW',
    location: 'ALPINE ICE & SNOW',
    tagline: 'Low-grip snow-packed curves, deep drift angles & winter spruce ridges',
    recommendedTimeOfDay: 'day',
    parLapSec: 64,
    roadHalfWidthM: 13.0,
    shoulderWidthM: 4.2,
    surface: {
      label: 'PACKED SNOW',
      gripScale: 0.72,
      rollingDragScale: 1.12,
      smokeHex: 0xf2f8ff,
      skidMarkHex: 0x6f87a0,
      skidMarkOpacity: 0.44,
    },
    controlPoints: [
      [0, -162],
      [92, -164],
      [182, -138],
      [222, -62],
      [194, 24],
      [224, 112],
      [154, 178],
      [58, 166],
      [-34, 186],
      [-136, 168],
      [-208, 102],
      [-184, 18],
      [-220, -68],
      [-168, -148],
      [-86, -162],
    ],
  },
};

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

const geometryCache = new Map<TrackId, GeneratedTrackGeometry>();

/**
 * Generates deterministic, non-self-intersecting closed-loop spline geometry,
 * 6 ordered checkpoints, corner clipping zones, Rapier wall colliders, spawn pose,
 * and projected minimap data for any of the 5 themed circuits.
 */
export function buildTrackGeometry(trackId: Exclude<TrackId, 'free_roam'>, sampleCount = 160): GeneratedTrackGeometry {
  if (sampleCount === 160) {
    const cached = geometryCache.get(trackId);
    if (cached) return cached;
  }

  const def = TRACK_CATALOG[trackId];
  const ctrl = def.controlPoints;
  const nCtrl = ctrl.length;

  const rawPts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < sampleCount; i++) {
    const u = (i / sampleCount) * nCtrl;
    const idx = Math.floor(u) % nCtrl;
    const localT = u - Math.floor(u);
    const p0 = ctrl[(idx - 1 + nCtrl) % nCtrl];
    const p1 = ctrl[idx];
    const p2 = ctrl[(idx + 1) % nCtrl];
    const p3 = ctrl[(idx + 2) % nCtrl];
    rawPts.push({
      x: catmullRom(p0[0], p1[0], p2[0], p3[0], localT),
      z: catmullRom(p0[1], p1[1], p2[1], p3[1], localT),
    });
  }

  const samples: TrackSplineSample[] = [];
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
    // Clockwise in XZ (North goes East +X): outward normal is (tz, -tx)
    const nx = tz;
    const nz = -tx;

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

    samples.push({ x: curr.x, z: curr.z, tx, tz, nx, nz, curvature, s: accumS });
  }

  const last = rawPts[sampleCount - 1];
  const first = rawPts[0];
  const totalLengthM = accumS + Math.hypot(first.x - last.x, first.z - last.z);

  const roadHalfWidthM = def.roadHalfWidthM;
  const shoulderWidthM = def.shoulderWidthM;
  const wallOffsetM = roadHalfWidthM + shoulderWidthM;

  const walls: TrackWallSegment[] = [];
  const wallColliders: WallColliderBox[] = [];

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
      const segLen = Math.hypot(bx - ax, bz - az) + 0.45;
      const rotY = -Math.atan2(bz - az, bx - ax);

      walls.push({ x: mx, z: mz, length: segLen, rotY, side });
      wallColliders.push({
        x: mx,
        y: 1.4,
        z: mz,
        halfX: segLen * 0.5,
        halfY: 1.5,
        halfZ: 0.65,
        rotY,
      });
    }
  }

  // 6 evenly spaced ordered checkpoints around the closed spline (index 0 = Start/Finish line)
  const checkpointCount = 6;
  const checkpoints: TrackCheckpoint[] = [];
  for (let c = 0; c < checkpointCount; c++) {
    const targetS = (c / checkpointCount) * totalLengthM;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < sampleCount; i++) {
      const diff = Math.abs(samples[i].s - targetS);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    const sm = samples[bestIdx];
    checkpoints.push({
      index: c,
      x: sm.x,
      z: sm.z,
      tx: sm.tx,
      tz: sm.tz,
      nx: sm.nx,
      nz: sm.nz,
      halfWidth: wallOffsetM + 1.5,
      s: sm.s,
      isStartFinish: c === 0,
    });
  }

  // Automatically place 6 outer drift clipping zones on the sharpest bends around the circuit
  const clippingZones: Array<{ x: number; z: number; radius: number; label: string }> = [];
  const candidateAngles = samples
    .map((sm, idx) => ({ idx, absCurv: Math.abs(sm.curvature), sm }))
    .filter((entry) => entry.idx > 6 && entry.idx < sampleCount - 6)
    .sort((a, b) => b.absCurv - a.absCurv);

  for (const cand of candidateAngles) {
    if (clippingZones.length >= 6) break;
    const tooClose = clippingZones.some(
      (z) => Math.hypot(z.x - cand.sm.x, z.z - cand.sm.z) < 72
    );
    if (tooClose) continue;
    const outerSign = cand.sm.curvature >= 0 ? 1 : -1;
    clippingZones.push({
      x: cand.sm.x + cand.sm.nx * (roadHalfWidthM * 0.45) * outerSign,
      z: cand.sm.z + cand.sm.nz * (roadHalfWidthM * 0.45) * outerSign,
      radius: 10.5,
      label: `CLIP ${clippingZones.length + 1}`,
    });
  }

  // Spawn 16m behind Start/Finish facing cleanly down the open straightaway
  const spawnIdx = (sampleCount - 2) % sampleCount;
  const sp = samples[spawnIdx];
  const spawnHeading = Math.atan2(-sp.tx, -sp.tz);
  const spawnPos = { x: sp.x, y: 0.58, z: sp.z };

  const roadPts: Array<[number, number]> = samples.map((sm) => [sm.x, sm.z]);
  const outerPts: Array<[number, number]> = samples.map((sm) => [
    sm.x + sm.nx * wallOffsetM,
    sm.z + sm.nz * wallOffsetM,
  ]);
  const innerPts: Array<[number, number]> = samples.map((sm) => [
    sm.x - sm.nx * wallOffsetM,
    sm.z - sm.nz * wallOffsetM,
  ]);

  const segments: MinimapSegment[] = [
    { points: roadPts, closed: true, kind: 'circuit_road' },
    { points: outerPts, closed: true, kind: 'lane' },
    { points: innerPts, closed: true, kind: 'lane' },
  ];

  const maxMapRadius = maxExtentM + wallOffsetM + 14;
  const mapData: ArenaMapData = {
    radiusM: maxMapRadius,
    segments,
    clippingZones,
    underpassZones: [],
    ramps: [],
    checkpoints: checkpoints.map((cp) => ({
      index: cp.index,
      x: cp.x,
      z: cp.z,
      isStartFinish: cp.isStartFinish,
    })),
  };

  const result: GeneratedTrackGeometry = {
    definition: def,
    samples,
    totalLengthM,
    roadHalfWidthM,
    shoulderWidthM,
    wallOffsetM,
    walls,
    wallColliders,
    checkpoints,
    clippingZones,
    spawnPos,
    spawnHeading,
    maxExtentM: maxMapRadius,
    mapData,
  };

  if (sampleCount === 160) {
    geometryCache.set(trackId, result);
  }
  return result;
}

/**
 * Evaluates a smooth interpolated pose at arc-length distance `s` along a circuit spline.
 */
export function sampleTrackAtArcLength(
  track: GeneratedTrackGeometry,
  sInput: number
): { x: number; z: number; tx: number; tz: number; nx: number; nz: number; curvature: number } {
  const { samples, totalLengthM } = track;
  const n = samples.length;
  const s = ((sInput % totalLengthM) + totalLengthM) % totalLengthM;

  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= s) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const a = samples[lo];
  const b = samples[(lo + 1) % n];
  const segLen = lo === n - 1 ? totalLengthM - a.s : b.s - a.s;
  const t = segLen > 0.0001 ? Math.max(0, Math.min(1, (s - a.s) / segLen)) : 0;

  const txRaw = a.tx + (b.tx - a.tx) * t;
  const tzRaw = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(txRaw, tzRaw) || 1;
  const tx = txRaw / tLen;
  const tz = tzRaw / tLen;

  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    tx,
    tz,
    nx: tz,
    nz: -tx,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
  };
}
