import {
  sampleTrackAtArcLength,
  type GeneratedTrackGeometry,
  type TrackCheckpoint,
  type TrackId,
} from './trackCatalog';
import type { CarModelId } from './types';

export const GHOST_STORAGE_PREFIX = 'apex_drift_ghost_v1:';
export const GHOST_SAMPLE_HZ = 15;
export const GHOST_SAMPLE_DT = 1 / GHOST_SAMPLE_HZ;
export const MAX_GHOST_FRAMES = 2200; // ~146 seconds max single lap

export interface GhostKeyframe {
  t: number; // seconds since lap start
  x: number;
  y: number;
  z: number;
  yaw: number; // radians
  pitch: number;
  roll: number;
  steer: number; // front wheel steer angle (rad)
  speedMps: number;
}

export interface StoredGhostRun {
  version: 1;
  trackId: TrackId;
  carModel: CarModelId;
  lapTimeSec: number;
  recordedAtMs: number;
  isParGhost: boolean;
  frames: GhostKeyframe[];
}

export interface SampledGhostPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number;
  speedMps: number;
  active: boolean;
}

export interface LapProgressState {
  lapCount: number;
  currentLapSec: number;
  bestLapSec: number | null;
  lastLapSec: number | null;
  nextCheckpointIdx: number; // 1..(N-1) then 0 for start/finish completion
  checkpointsCleared: number;
  totalCheckpoints: number;
  started: boolean;
  lapJustCompleted: boolean;
  isNewBestLap: boolean;
  prevX: number;
  prevZ: number;
  hasPrev: boolean;
}

export function createInitialLapProgress(totalCheckpoints: number): LapProgressState {
  return {
    lapCount: 0,
    currentLapSec: 0,
    bestLapSec: null,
    lastLapSec: null,
    nextCheckpointIdx: Math.min(1, Math.max(0, totalCheckpoints - 1)),
    checkpointsCleared: 0,
    totalCheckpoints,
    started: false,
    lapJustCompleted: false,
    isNewBestLap: false,
    prevX: 0,
    prevZ: 0,
    hasPrev: false,
  };
}

/**
 * Checks whether segment (x0,z0)->(x1,z1) crossed through checkpoint gate plane in forward direction
 * within its lateral width corridor.
 */
function crossedCheckpointGate(
  cp: TrackCheckpoint,
  x0: number,
  z0: number,
  x1: number,
  z1: number
): boolean {
  const d0 = (x0 - cp.x) * cp.tx + (z0 - cp.z) * cp.tz;
  const d1 = (x1 - cp.x) * cp.tx + (z1 - cp.z) * cp.tz;

  // Must cross forward from behind (d0 <= 0) to ahead (d1 > 0) within a single tick step
  if (d0 > 0 || d1 <= 0) return false;
  if (d1 - d0 > 35) return false; // Ignore teleports

  const frac = d0 === d1 ? 0.5 : -d0 / (d1 - d0);
  const cx = x0 + (x1 - x0) * frac;
  const cz = z0 + (z1 - z0) * frac;
  const lateral = Math.abs((cx - cp.x) * cp.nx + (cz - cp.z) * cp.nz);
  return lateral <= cp.halfWidth;
}

/**
 * Advances deterministic sequential checkpoint & lap timer state.
 * Players must clear checkpoints 1..(N-1) in sequence before crossing Start/Finish (0)
 * so cutting corners or reversing over the line never registers a bogus lap.
 */
export function stepCircuitLapProgress(
  state: LapProgressState,
  checkpoints: readonly TrackCheckpoint[],
  posX: number,
  posZ: number,
  speedMps: number,
  dt: number
): LapProgressState {
  state.lapJustCompleted = false;
  state.isNewBestLap = false;

  const n = checkpoints.length;
  if (n < 2) return state;

  if (!state.hasPrev) {
    state.prevX = posX;
    state.prevZ = posZ;
    state.hasPrev = true;
    return state;
  }

  // Start clock once car launches or crosses Start/Finish
  if (!state.started && (speedMps > 1.2 || crossedCheckpointGate(checkpoints[0], state.prevX, state.prevZ, posX, posZ))) {
    state.started = true;
  }

  if (state.started) {
    state.currentLapSec += dt;
  }

  const targetCp = checkpoints[state.nextCheckpointIdx];
  if (targetCp && crossedCheckpointGate(targetCp, state.prevX, state.prevZ, posX, posZ)) {
    if (state.nextCheckpointIdx === 0) {
      // Completed full lap only after clearing all intermediate checkpoints!
      if (state.checkpointsCleared >= n - 1 && state.currentLapSec >= 8.0) {
        const finishedTime = state.currentLapSec;
        state.lapCount += 1;
        state.lastLapSec = finishedTime;
        state.lapJustCompleted = true;
        if (state.bestLapSec === null || finishedTime < state.bestLapSec) {
          state.bestLapSec = finishedTime;
          state.isNewBestLap = true;
        }
        state.currentLapSec = 0;
        state.checkpointsCleared = 0;
        state.nextCheckpointIdx = 1;
      }
    } else {
      state.checkpointsCleared += 1;
      state.nextCheckpointIdx = (state.nextCheckpointIdx + 1) % n;
    }
  }

  state.prevX = posX;
  state.prevZ = posZ;
  return state;
}

export function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = ((toRad - fromRad + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Compact 15 Hz keyframe recorder for Time Trial laps.
 */
export class GhostLapRecorder {
  private frames: GhostKeyframe[] = [];
  private sampleAccum = 0;

  public reset(): void {
    this.frames = [];
    this.sampleAccum = 0;
  }

  public recordStep(
    lapTimeSec: number,
    dt: number,
    pose: Omit<GhostKeyframe, 't'>,
    forceSample = false
  ): void {
    if (this.frames.length >= MAX_GHOST_FRAMES) return;
    this.sampleAccum += dt;
    if (forceSample || this.frames.length === 0 || this.sampleAccum >= GHOST_SAMPLE_DT) {
      this.sampleAccum = this.sampleAccum % GHOST_SAMPLE_DT;
      this.frames.push({
        t: round3(lapTimeSec),
        x: round3(pose.x),
        y: round3(pose.y),
        z: round3(pose.z),
        yaw: round3(pose.yaw),
        pitch: round3(pose.pitch),
        roll: round3(pose.roll),
        steer: round3(pose.steer),
        speedMps: round3(pose.speedMps),
      });
    }
  }

  public finalizeRun(
    trackId: TrackId,
    carModel: CarModelId,
    lapTimeSec: number
  ): StoredGhostRun {
    return {
      version: 1,
      trackId,
      carModel,
      lapTimeSec: round3(lapTimeSec),
      recordedAtMs: Date.now(),
      isParGhost: false,
      frames: this.frames.slice(),
    };
  }

  public getFrameCount(): number {
    return this.frames.length;
  }
}

/**
 * Samples a smooth interpolated ghost car pose at `timeSec` with shortest-arc yaw interpolation.
 */
export function sampleGhostFrame(
  frames: readonly GhostKeyframe[],
  timeSec: number
): SampledGhostPose {
  if (frames.length === 0) {
    return {
      x: 0,
      y: -50,
      z: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      steer: 0,
      speedMps: 0,
      active: false,
    };
  }

  if (frames.length === 1 || timeSec <= frames[0].t) {
    const f = frames[0];
    return {
      x: f.x,
      y: f.y,
      z: f.z,
      yaw: f.yaw,
      pitch: f.pitch,
      roll: f.roll,
      steer: f.steer,
      speedMps: f.speedMps,
      active: true,
    };
  }

  const last = frames[frames.length - 1];
  if (timeSec >= last.t) {
    return {
      x: last.x,
      y: last.y,
      z: last.z,
      yaw: last.yaw,
      pitch: last.pitch,
      roll: last.roll,
      steer: last.steer,
      speedMps: last.speedMps,
      active: true,
    };
  }

  // Binary search for bracketing keyframes [lo, lo + 1]
  let lo = 0;
  let hi = frames.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].t <= timeSec) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const a = frames[lo];
  const b = frames[lo + 1];
  const span = Math.max(0.0001, b.t - a.t);
  const u = Math.max(0, Math.min(1, (timeSec - a.t) / span));

  const yaw = a.yaw + shortestAngleDelta(a.yaw, b.yaw) * u;
  return {
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    z: a.z + (b.z - a.z) * u,
    yaw,
    pitch: a.pitch + (b.pitch - a.pitch) * u,
    roll: a.roll + (b.roll - a.roll) * u,
    steer: a.steer + (b.steer - a.steer) * u,
    speedMps: a.speedMps + (b.speedMps - a.speedMps) * u,
    active: true,
  };
}

/**
 * Generates a realistic, smooth drifting Par Pace Ghost around any circuit
 * so first-time Time Trial players immediately have a live pace ghost to chase & beat!
 */
export function createParGhostRun(
  track: GeneratedTrackGeometry,
  carModel: CarModelId = 'r34'
): StoredGhostRun {
  const lapSec = track.definition.parLapSec;
  const totalSteps = Math.max(120, Math.round(lapSec * GHOST_SAMPLE_HZ));
  const frames: GhostKeyframe[] = [];
  const startS = track.totalLengthM - 16; // Matches player spawn 16m behind start/finish

  // Integrate variable speed profile (slower through high curvature, faster down straights)
  const rawSpeeds: number[] = [];
  let sumInvSpeed = 0;
  for (let i = 0; i <= totalSteps; i++) {
    const frac = i / totalSteps;
    const s = startS + frac * track.totalLengthM;
    const sample = sampleTrackAtArcLength(track, s);
    const curvFactor = Math.min(1, Math.abs(sample.curvature) * 52);
    const relSpeed = 1.0 - curvFactor * 0.34;
    rawSpeeds.push(relSpeed);
    if (i < totalSteps) {
      sumInvSpeed += 1 / relSpeed;
    }
  }

  const avgNominalSpeed = track.totalLengthM / lapSec;
  const scaleSpeed = (sumInvSpeed / totalSteps) * avgNominalSpeed;

  let accumT = 0;
  const ds = track.totalLengthM / totalSteps;

  for (let i = 0; i <= totalSteps; i++) {
    const s = startS + i * ds;
    const sample = sampleTrackAtArcLength(track, s);
    const speedMps = rawSpeeds[i] * scaleSpeed;

    // Expressive realistic drift slip angle & counter-steer through corners!
    const driftSlipRad = Math.max(-0.52, Math.min(0.52, sample.curvature * 24));
    const baseYaw = Math.atan2(-sample.tx, -sample.tz);
    const yaw = baseYaw - driftSlipRad;
    const steer = driftSlipRad * 0.85;
    const roll = Math.max(-0.08, Math.min(0.08, sample.curvature * 2.2));
    // Slight racing-line apex offset toward inside of corners
    const apexOffset = Math.max(-3.2, Math.min(3.2, -sample.curvature * 140));

    frames.push({
      t: round3(accumT),
      x: round3(sample.x + sample.nx * apexOffset),
      y: 0.58,
      z: round3(sample.z + sample.nz * apexOffset),
      yaw: round3(yaw),
      pitch: 0,
      roll: round3(roll),
      steer: round3(steer),
      speedMps: round3(speedMps),
    });

    if (i < totalSteps) {
      accumT += ds / Math.max(4, speedMps);
    }
  }

  return {
    version: 1,
    trackId: track.definition.id,
    carModel,
    lapTimeSec: round3(accumT),
    recordedAtMs: 0,
    isParGhost: true,
    frames,
  };
}

/**
 * Estimates live signed time delta (seconds) between player's current arc-length progress
 * and the ghost's progress at `currentLapSec`. Negative = player is AHEAD of ghost!
 */
export function computeGhostTimeDeltaSec(
  track: GeneratedTrackGeometry,
  playerX: number,
  playerZ: number,
  ghost: StoredGhostRun,
  currentLapSec: number
): number | null {
  if (!ghost || ghost.frames.length < 2 || currentLapSec < 0.5) return null;
  const gPose = sampleGhostFrame(ghost.frames, currentLapSec);
  if (!gPose.active) return null;

  // Find closest spline sample for both player and ghost
  const nearestS = (x: number, z: number): number => {
    let bestD = Infinity;
    let bestS = 0;
    for (let i = 0; i < track.samples.length; i++) {
      const sm = track.samples[i];
      const d = (sm.x - x) * (sm.x - x) + (sm.z - z) * (sm.z - z);
      if (d < bestD) {
        bestD = d;
        bestS = sm.s;
      }
    }
    return bestS;
  };

  const pS = nearestS(playerX, playerZ);
  const gS = nearestS(gPose.x, gPose.z);
  const halfLen = track.totalLengthM * 0.5;
  let ds = pS - gS;
  if (ds > halfLen) ds -= track.totalLengthM;
  if (ds < -halfLen) ds += track.totalLengthM;

  const refSpeed = Math.max(14, gPose.speedMps);
  // If player is ahead (ds > 0), delta is negative (faster than ghost!)
  return -ds / refSpeed;
}

export function sanitizeStoredGhostRun(raw: unknown): StoredGhostRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || typeof obj.trackId !== 'string') return null;
  if (typeof obj.lapTimeSec !== 'number' || !Number.isFinite(obj.lapTimeSec) || obj.lapTimeSec < 5) {
    return null;
  }
  if (!Array.isArray(obj.frames) || obj.frames.length < 2 || obj.frames.length > MAX_GHOST_FRAMES) {
    return null;
  }

  const frames: GhostKeyframe[] = [];
  for (const f of obj.frames) {
    if (!f || typeof f !== 'object') return null;
    const kf = f as Record<string, unknown>;
    if (
      typeof kf.t !== 'number' ||
      typeof kf.x !== 'number' ||
      typeof kf.y !== 'number' ||
      typeof kf.z !== 'number' ||
      typeof kf.yaw !== 'number'
    ) {
      return null;
    }
    frames.push({
      t: kf.t,
      x: kf.x,
      y: kf.y,
      z: kf.z,
      yaw: kf.yaw,
      pitch: typeof kf.pitch === 'number' ? kf.pitch : 0,
      roll: typeof kf.roll === 'number' ? kf.roll : 0,
      steer: typeof kf.steer === 'number' ? kf.steer : 0,
      speedMps: typeof kf.speedMps === 'number' ? kf.speedMps : 22,
    });
  }

  const carModel: CarModelId =
    obj.carModel === 'rx7' || obj.carModel === 's15' ? obj.carModel : 'r34';

  return {
    version: 1,
    trackId: obj.trackId as TrackId,
    carModel,
    lapTimeSec: obj.lapTimeSec,
    recordedAtMs: typeof obj.recordedAtMs === 'number' ? obj.recordedAtMs : 0,
    isParGhost: Boolean(obj.isParGhost),
    frames,
  };
}

export function loadSavedGhost(
  trackId: TrackId,
  storage?: Pick<Storage, 'getItem'> | null
): StoredGhostRun | null {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return null;
    const raw = store.getItem(`${GHOST_STORAGE_PREFIX}${trackId}`);
    if (!raw) return null;
    return sanitizeStoredGhostRun(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveBestGhost(
  run: StoredGhostRun,
  storage?: Pick<Storage, 'setItem'> | null
): boolean {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return false;
    store.setItem(`${GHOST_STORAGE_PREFIX}${run.trackId}`, JSON.stringify(run));
    return true;
  } catch {
    return false;
  }
}
