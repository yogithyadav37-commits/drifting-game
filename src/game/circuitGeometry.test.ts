import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOuterCircuitData } from './circuitGeometry';

test('Outer drift circuit forms a closed ~1.3 km loop completely outside the central arena', () => {
  const circuit = buildOuterCircuitData(144);

  assert.equal(circuit.samples.length, 144);
  assert.ok(
    circuit.totalLengthM > 1100 && circuit.totalLengthM < 2200,
    `expected circuit length in 1.1–2.2 km range, got ${circuit.totalLengthM.toFixed(1)}m`
  );
  assert.ok(circuit.roadHalfWidthM >= 12, 'circuit road should be generously wide (>= 24m) for easy drifting');

  for (const s of circuit.samples) {
    const r = Math.hypot(s.x, s.z);
    assert.ok(r > 105, `circuit sample (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) intrudes too close to arena (r=${r.toFixed(1)}m)`);
    assert.ok(Math.abs(Math.hypot(s.tx, s.tz) - 1) < 1e-5, 'tangent must be unit-length');
    assert.ok(Math.abs(Math.hypot(s.nx, s.nz) - 1) < 1e-5, 'outward normal must be unit-length');
  }
});

test('Outer drift circuit leaves clean open North and South portals with 4 connector guardrails', () => {
  const circuit = buildOuterCircuitData(144);

  const blockingNorth = circuit.walls.filter(
    (w) => w.side === 'inner' && Math.abs(w.x) < 12 && w.z < -100
  );
  const blockingSouth = circuit.walls.filter(
    (w) => w.side === 'inner' && Math.abs(w.x) < 12 && w.z > 100
  );

  assert.equal(blockingNorth.length, 0, 'North portal doorway into outer circuit must be unobstructed');
  assert.equal(blockingSouth.length, 0, 'South portal doorway into outer circuit must be unobstructed');
  assert.equal(circuit.connectorWalls.length, 4, 'expected 4 side guardrails forming North & South access runways');
});
