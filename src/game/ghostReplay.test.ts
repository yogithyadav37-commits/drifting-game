import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GhostLapRecorder,
  computeGhostTimeDeltaSec,
  createInitialLapProgress,
  createParGhostRun,
  loadSavedGhost,
  sampleGhostFrame,
  saveBestGhost,
  shortestAngleDelta,
  stepCircuitLapProgress,
} from './ghostReplay';
import { buildTrackGeometry } from './trackCatalog';

test('Sequential checkpoint tracker enforces ordered progression and records PB lap cleanly', () => {
  const track = buildTrackGeometry('city_night');
  const lap = createInitialLapProgress(track.checkpoints.length);

  // Initialize prev position behind Start/Finish
  stepCircuitLapProgress(lap, track.checkpoints, track.spawnPos.x, track.spawnPos.z, 0, 0.016);

  // Trying to cross Start/Finish immediately without clearing checkpoints 1..5 must NOT count a lap
  const cp0 = track.checkpoints[0];
  stepCircuitLapProgress(lap, track.checkpoints, cp0.x - cp0.tx * 2, cp0.z - cp0.tz * 2, 20, 1.0);
  stepCircuitLapProgress(lap, track.checkpoints, cp0.x + cp0.tx * 2, cp0.z + cp0.tz * 2, 20, 1.0);
  assert.equal(lap.lapCount, 0);
  assert.equal(lap.lapJustCompleted, false);

  // Walk sequentially through checkpoints 1..5 then cross 0 after >8s
  for (let c = 1; c < track.checkpoints.length; c++) {
    const cp = track.checkpoints[c];
    stepCircuitLapProgress(lap, track.checkpoints, cp.x - cp.tx * 3, cp.z - cp.tz * 3, 25, 2.5);
    stepCircuitLapProgress(lap, track.checkpoints, cp.x + cp.tx * 3, cp.z + cp.tz * 3, 25, 2.5);
    assert.equal(lap.checkpointsCleared, c);
  }

  // Now cross Start/Finish (checkpoint 0)
  stepCircuitLapProgress(lap, track.checkpoints, cp0.x - cp0.tx * 3, cp0.z - cp0.tz * 3, 28, 2.0);
  stepCircuitLapProgress(lap, track.checkpoints, cp0.x + cp0.tx * 3, cp0.z + cp0.tz * 3, 28, 2.0);

  assert.equal(lap.lapCount, 1);
  assert.equal(lap.lapJustCompleted, true);
  assert.equal(lap.isNewBestLap, true);
  assert.ok(lap.bestLapSec !== null && lap.bestLapSec > 25);
  assert.equal(lap.nextCheckpointIdx, 1);
});

test('Ghost recorder, shortest-arc yaw interpolation, Par ghost & localStorage round-trip work cleanly', () => {
  const track = buildTrackGeometry('snow');
  const parGhost = createParGhostRun(track, 'rx7');

  assert.equal(parGhost.isParGhost, true);
  assert.ok(parGhost.frames.length >= 120);
  assert.ok(Math.abs(parGhost.lapTimeSec - track.definition.parLapSec) < 3.0);

  // Shortest angle delta wraps cleanly across +/- PI seam
  const delta = shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
  assert.ok(Math.abs(delta - 0.2) < 1e-6);

  // Mid-lap pose interpolation produces finite coordinates
  const midPose = sampleGhostFrame(parGhost.frames, parGhost.lapTimeSec * 0.5);
  assert.equal(midPose.active, true);
  assert.ok(Number.isFinite(midPose.x) && Number.isFinite(midPose.z) && Number.isFinite(midPose.yaw));

  // Ahead of ghost gives negative delta, behind gives positive delta
  const aheadPose = sampleGhostFrame(parGhost.frames, 12.0);
  const deltaAhead = computeGhostTimeDeltaSec(track, aheadPose.x, aheadPose.z, parGhost, 10.0);
  assert.ok(deltaAhead !== null && deltaAhead < -0.5, `Expected negative delta ahead, got ${deltaAhead}`);

  // Record & round-trip via mock localStorage
  const recorder = new GhostLapRecorder();
  for (let i = 0; i < 40; i++) {
    recorder.recordStep(i * 0.1, 0.1, {
      x: i * 1.5,
      y: 0.58,
      z: -100,
      yaw: -Math.PI / 2,
      pitch: 0,
      roll: 0.02,
      steer: 0.1,
      speedMps: 24,
    });
  }
  const run = recorder.finalizeRun('snow', 's15', 42.35);
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  assert.equal(saveBestGhost(run, mockStorage), true);
  const loaded = loadSavedGhost('snow', mockStorage);
  assert.ok(loaded !== null);
  assert.equal(loaded.carModel, 's15');
  assert.equal(loaded.lapTimeSec, 42.35);
  assert.equal(loaded.frames.length, run.frames.length);
  assert.equal(loaded.isParGhost, false);
});
