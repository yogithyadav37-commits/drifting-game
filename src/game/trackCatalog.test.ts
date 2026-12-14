import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRACK_CATALOG,
  TRACK_ORDER,
  buildTrackGeometry,
  sampleTrackAtArcLength,
  type TrackId,
} from './trackCatalog';

const CIRCUIT_IDS: Array<Exclude<TrackId, 'free_roam'>> = [
  'city_night',
  'mountain_pass',
  'docks',
  'desert',
  'snow',
];

test('Track catalog exposes Free Roam plus all 5 themed circuits with distinct surface grip profiles', () => {
  assert.equal(TRACK_ORDER.length, 6);
  assert.equal(TRACK_CATALOG.city_night.surface.gripScale, 1.0);
  assert.ok(
    TRACK_CATALOG.snow.surface.gripScale < TRACK_CATALOG.desert.surface.gripScale,
    'Snow must have lower grip than Desert'
  );
  assert.ok(
    TRACK_CATALOG.desert.surface.gripScale < TRACK_CATALOG.docks.surface.gripScale,
    'Desert must have lower grip than Docks'
  );
  assert.ok(
    TRACK_CATALOG.docks.surface.gripScale < TRACK_CATALOG.mountain_pass.surface.gripScale,
    'Docks must have lower grip than Mountain Pass'
  );
});

test('All 5 spline circuits generate closed loops, 6 checkpoints, wide drivable roads, and clear spawns', () => {
  for (const id of CIRCUIT_IDS) {
    const geo = buildTrackGeometry(id);

    assert.ok(geo.totalLengthM > 950 && geo.totalLengthM < 2200, `${id} length=${geo.totalLengthM}`);
    assert.ok(geo.roadHalfWidthM >= 11.0, `${id} road half width too narrow`);
    assert.equal(geo.checkpoints.length, 6, `${id} should have 6 ordered checkpoints`);
    assert.equal(geo.checkpoints[0].isStartFinish, true);
    assert.ok(geo.clippingZones.length >= 4, `${id} should have corner clipping zones`);
    assert.equal(geo.walls.length, geo.samples.length * 2);

    // Verify spawn point sits safely away from every barrier wall
    for (const wall of geo.walls) {
      const dist = Math.hypot(wall.x - geo.spawnPos.x, wall.z - geo.spawnPos.z);
      assert.ok(dist > geo.roadHalfWidthM * 0.75, `${id} spawn too close to wall (${dist.toFixed(2)}m)`);
    }

    // Verify minimap segments & checkpoints are finite and within radiusM
    assert.ok(geo.mapData.segments.length >= 3);
    assert.equal(geo.mapData.checkpoints?.length, 6);
    for (const sm of geo.samples) {
      assert.ok(Math.hypot(sm.x, sm.z) < geo.mapData.radiusM);
    }

    // Verify arc-length sampler wraps smoothly around loop without NaN
    const s0 = sampleTrackAtArcLength(geo, 0);
    const sWrap = sampleTrackAtArcLength(geo, geo.totalLengthM);
    assert.ok(Math.hypot(s0.x - sWrap.x, s0.z - sWrap.z) < 0.05);
  }
});
