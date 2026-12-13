import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCarImpactDamage,
  computeDamageHandlingModifiers,
  createInitialDamageState,
} from './damageModel';

test('Front impacts localize damage to nose, break headlights, detach splitter, and degrade engine health', () => {
  const dmg = createInitialDamageState();
  assert.equal(dmg.overall, 0);
  assert.equal(dmg.engineHealth, 1);

  // Moderate front-left impact (localHitZ = -1, localHitX = -0.3)
  const hit1 = applyCarImpactDamage(dmg, {
    strength: 0.9,
    localHitX: -0.3,
    localHitZ: -0.95,
    worldX: 4,
    worldY: 0.6,
    worldZ: -20,
  });
  assert.ok(dmg.front > 0.35, `expected front damage > 0.35, got ${dmg.front}`);
  assert.ok(dmg.front > dmg.rear * 3, 'front crash should concentrate damage at front over rear');
  assert.equal(dmg.impactCount, 1);
  assert.ok(hit1.sparkCount > 15);
  assert.ok(hit1.debrisCount > 8);

  // Second heavy frontal slam detaches splitter, breaks both headlights, and lowers engineHealth
  const hit2 = applyCarImpactDamage(dmg, {
    strength: 0.95,
    localHitX: 0,
    localHitZ: -1,
    worldX: 4,
    worldY: 0.6,
    worldZ: -21,
  });
  assert.equal(dmg.headlightLeftBroken, true);
  assert.equal(dmg.headlightRightBroken, true);
  assert.equal(dmg.splitterDetached, true);
  assert.equal(hit2.splitterJustDetached, true);
  assert.ok(dmg.engineHealth < 0.8, `heavy front crash should degrade engine health, got ${dmg.engineHealth}`);
  assert.equal(dmg.wingDetached, false, 'front crash should not detach rear wing');
});

test('Rear impacts damage taillights and detach rear GT wing while side impacts pull alignment and knock mirrors', () => {
  const dmg = createInitialDamageState();

  // Two hard rear barrier hits
  applyCarImpactDamage(dmg, {
    strength: 0.95,
    localHitX: 0,
    localHitZ: 1,
    worldX: 0,
    worldY: 0.6,
    worldZ: 50,
  });
  const hit2 = applyCarImpactDamage(dmg, {
    strength: 0.95,
    localHitX: 0,
    localHitZ: 1,
    worldX: 0,
    worldY: 0.6,
    worldZ: 50,
  });

  assert.equal(dmg.taillightDamaged, true);
  assert.equal(dmg.wingDetached, true);
  assert.equal(hit2.wingJustDetached, true);

  // Side slam on the right side detaches right mirror and pulls steering alignment slightly right
  applyCarImpactDamage(dmg, {
    strength: 0.9,
    localHitX: 1,
    localHitZ: 0,
    worldX: 12,
    worldY: 0.6,
    worldZ: 0,
  });
  applyCarImpactDamage(dmg, {
    strength: 0.9,
    localHitX: 1,
    localHitZ: 0,
    worldX: 12,
    worldY: 0.6,
    worldZ: 0,
  });
  assert.equal(dmg.mirrorRightDetached, true);
  assert.ok(dmg.alignmentPull > 0.3, `right-side slam should pull alignment positive, got ${dmg.alignmentPull}`);
});

test('Damage handling modifiers keep damaged car drivable while reflecting lost power, grip, and slight pull', () => {
  const pristine = createInitialDamageState();
  const pristineMods = computeDamageHandlingModifiers(pristine);
  assert.equal(pristineMods.enginePowerScale, 1.0);
  assert.equal(pristineMods.gripScale, 1.0);
  assert.equal(pristineMods.alignmentSteerBiasRad, 0);

  const wrecked = createInitialDamageState();
  wrecked.front = 1;
  wrecked.rear = 1;
  wrecked.left = 0.8;
  wrecked.right = 0.8;
  wrecked.overall = 1;
  wrecked.engineHealth = 0.35;
  wrecked.alignmentPull = -0.8;

  const mods = computeDamageHandlingModifiers(wrecked);
  assert.ok(mods.enginePowerScale >= 0.78 && mods.enginePowerScale < 0.9);
  assert.ok(mods.gripScale >= 0.86 && mods.gripScale < 0.92);
  assert.ok(mods.alignmentSteerBiasRad < -0.02 && mods.alignmentSteerBiasRad >= -0.045);
});
