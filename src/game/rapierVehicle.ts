import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import {
  clamp,
  computeAntiSpinYawRate,
  computeAssistedSteerAngle,
  computeCombinedTyreForces,
  computeDriftSustainTorque,
  computeWheelLoads,
  createInitialDrivetrain,
  HERO_CAR_SPEC,
  stepDrivetrain,
  type DrivetrainState,
} from './tyrePhysics';
import { awardPropSmashBonus, createInitialDriftState, stepDriftScoring } from './driftScoring';
import {
  applyCarImpactDamage,
  computeDamageHandlingModifiers,
  createInitialDamageState,
  type DamageApplyResult,
} from './damageModel';
import {
  createInitialLapProgress,
  stepCircuitLapProgress,
  type LapProgressState,
} from './ghostReplay';
import type { GeneratedTrackGeometry } from './trackCatalog';
import type {
  ArenaMapData,
  CarDamageState,
  CarPhysicsSpec,
  ControlInput,
  DestructiblePropKind,
  DestructiblePropSpec,
  DrivingSettings,
  SessionMode,
  SpawnZone,
  TrackId,
  VehicleTelemetry,
  WheelTelemetry,
} from './types';

export interface PropSmashEvent {
  kind: DestructiblePropKind;
  speedRatio: number;
  x: number;
  y: number;
  z: number;
}

export interface WallColliderBox {
  x: number;
  y: number;
  z: number;
  halfX: number;
  halfY: number;
  halfZ: number;
  rotY?: number;
}

export interface RampColliderWedge {
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  rotY: number;
}

interface WheelMount {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  localX: number;
  localY: number;
  localZ: number;
  isFront: boolean;
  isRear: boolean;
  prevCompression: number;
  spinAngle: number;
}

// Reusable scratch math objects (zero GC in physics loop)
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _linVel = new THREE.Vector3();
const _angVel = new THREE.Vector3();
const _wheelOrigin = new THREE.Vector3();
const _wheelDown = new THREE.Vector3();
const _wheelFwd = new THREE.Vector3();
const _wheelRight = new THREE.Vector3();
const _relPos = new THREE.Vector3();
const _wheelVel = new THREE.Vector3();
const _forceVec = new THREE.Vector3();
const _prevLinVel = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

let rapierInitPromise: Promise<void> | null = null;

export async function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().catch((err) => {
      rapierInitPromise = null;
      throw err;
    });
  }
  await rapierInitPromise;
}

export class RapierVehicleWorld {
  public readonly spec: CarPhysicsSpec;
  private world!: RAPIER.World;
  private chassisBody!: RAPIER.RigidBody;
  private chassisCollider!: RAPIER.Collider;
  private wallColliderHandles = new Set<number>();
  private propColliderHandles = new Set<number>();
  private propSpecs: DestructiblePropSpec[] = [];
  private propBodies: RAPIER.RigidBody[] = [];
  private propSmashedFlags: boolean[] = [];
  private propsSmashedCount = 0;
  private drivetrain: DrivetrainState;
  private driftState = createInitialDriftState();
  private damageState: CarDamageState = createInitialDamageState();
  private wheels: WheelMount[];
  private arenaData: ArenaMapData;
  private activeSpawnZone: SpawnZone = 'arena';
  private spawnPos = new THREE.Vector3(0, 0.58, 34);
  private spawnHeading = 0; // facing -Z toward drift-under container, start gantry & North Circuit Portal
  private smoothedLongAccel = 0;
  private smoothedLatAccel = 0;
  private smoothedSteerRad = 0;
  private wallImpactCooldown = 0;
  private wallImpactPulse = 0;
  private prevSpeedMps = 0;
  private prevWorldX = 0;
  private lapCount = 0;
  private currentLapSec = 0;
  private lastLapSec: number | null = null;
  private bestLapSec: number | null = null;
  private circuitCheckpointSouth = false;
  private circuitTrackGeo: GeneratedTrackGeometry | null = null;
  private lapProgress: LapProgressState = createInitialLapProgress(0);
  private surfaceGripScale = 1.0;
  private rollingDragScale = 1.0;
  private activeTrackId: TrackId = 'free_roam';
  private activeSessionMode: SessionMode = 'free_roam';

  public lastDamageResult: DamageApplyResult | null = null;
  public lastPropSmashEvent: PropSmashEvent | null = null;
  public lapJustCompleted = false;
  public lapJustCompletedIsBest = false;
  public readonly telemetry: VehicleTelemetry;

  constructor(
    arenaData: ArenaMapData,
    spec: CarPhysicsSpec = HERO_CAR_SPEC,
    options?: {
      trackGeo?: GeneratedTrackGeometry | null;
      trackId?: TrackId;
      sessionMode?: SessionMode;
    }
  ) {
    this.spec = spec;
    this.arenaData = arenaData;
    this.circuitTrackGeo = options?.trackGeo ?? null;
    this.activeTrackId = options?.trackId ?? (this.circuitTrackGeo ? this.circuitTrackGeo.definition.id : 'free_roam');
    this.activeSessionMode = options?.sessionMode ?? (this.circuitTrackGeo ? 'drift' : 'free_roam');
    this.surfaceGripScale = this.circuitTrackGeo?.definition.surface.gripScale ?? 1.0;
    this.rollingDragScale = this.circuitTrackGeo?.definition.surface.rollingDragScale ?? 1.0;
    if (this.circuitTrackGeo) {
      this.spawnPos.set(
        this.circuitTrackGeo.spawnPos.x,
        this.circuitTrackGeo.spawnPos.y,
        this.circuitTrackGeo.spawnPos.z
      );
      this.spawnHeading = this.circuitTrackGeo.spawnHeading;
      this.activeSpawnZone = 'circuit';
      this.lapProgress = createInitialLapProgress(this.circuitTrackGeo.checkpoints.length);
    }
    this.drivetrain = createInitialDrivetrain(spec);

    const halfTrack = spec.trackWidthM * 0.5;
    const halfBase = spec.wheelbaseM * 0.5;

    this.wheels = [
      { id: 'fl', localX: -halfTrack, localY: -0.05, localZ: -halfBase, isFront: true, isRear: false, prevCompression: 0, spinAngle: 0 },
      { id: 'fr', localX: halfTrack, localY: -0.05, localZ: -halfBase, isFront: true, isRear: false, prevCompression: 0, spinAngle: 0 },
      { id: 'rl', localX: -halfTrack, localY: -0.05, localZ: halfBase, isFront: false, isRear: true, prevCompression: 0, spinAngle: 0 },
      { id: 'rr', localX: halfTrack, localY: -0.05, localZ: halfBase, isFront: false, isRear: true, prevCompression: 0, spinAngle: 0 },
    ];

    this.telemetry = {
      speedKmh: 0,
      speedMps: 0,
      rpm: spec.idleRpm,
      redlineRpm: spec.redlineRpm,
      maxRpm: spec.maxRpm,
      gear: 1,
      isShifting: false,
      shiftDirection: 0,
      revLimiterActive: false,
      throttle: 0,
      brake: 0,
      handbrake: false,
      clutchKickActive: false,
      steerInput: 0,
      assistedSteerRad: 0,
      slipAngleDeg: 0,
      yawRateRad: 0,
      lateralG: 0,
      longitudinalG: 0,
      posX: this.spawnPos.x,
      posY: this.spawnPos.y,
      posZ: this.spawnPos.z,
      velX: 0,
      velZ: 0,
      headingRad: this.spawnHeading,
      isCounterSteering: false,
      isAirborne: false,
      wallImpactStrength: 0,
      inputSource: 'keyboard',
      activeZone: this.activeSpawnZone,
      trackId: this.activeTrackId,
      sessionMode: this.activeSessionMode,
      lapCount: 0,
      currentLapSec: 0,
      lastLapSec: null,
      bestLapSec: null,
      checkpointIndex: 0,
      totalCheckpoints: this.circuitTrackGeo?.checkpoints.length ?? 0,
      ghostDeltaSec: null,
      ghostActive: false,
      ghostIsPar: false,
      ghostPosX: null,
      ghostPosZ: null,
      ghostHeadingRad: 0,
      drift: this.driftState,
      damage: this.damageState,
      repairProgress: 0,
      propsSmashed: 0,
      wheels: this.wheels.map((w) => ({
        id: w.id,
        grounded: true,
        compression: 0.4,
        steerAngle: 0,
        spinAngle: 0,
        slipAngleRad: 0,
        slipRatio: 0,
        normalLoadN: (spec.massKg * 9.81) / 4,
        worldX: w.localX,
        worldY: 0.34,
        worldZ: this.spawnPos.z + w.localZ,
      })),
    };
  }

  public async init(
    walls: WallColliderBox[],
    ramps: RampColliderWedge[] = [],
    overheadBoxes: WallColliderBox[] = [],
    destructibleProps: DestructiblePropSpec[] = []
  ): Promise<void> {
    await ensureRapierInitialized();

    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;

    // Ground static plane collider covering both Central Arena and entire Outer Drift Circuit (960x960m)
    const groundDesc = RAPIER.ColliderDesc.cuboid(480, 1.0, 480)
      .setTranslation(0, -1.0, 0)
      .setFriction(0.05)
      .setRestitution(0.0);
    this.world.createCollider(groundDesc);

    // Arena & Circuit barrier colliders (trigger combo reset on hard hits)
    for (const wall of walls) {
      const rotY = wall.rotY ?? 0;
      const halfAngle = rotY * 0.5;
      const desc = RAPIER.ColliderDesc.cuboid(wall.halfX, wall.halfY, wall.halfZ)
        .setTranslation(wall.x, wall.y, wall.z)
        .setRotation({ x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle) })
        .setFriction(0.22)
        .setRestitution(0.18);
      const col = this.world.createCollider(desc);
      this.wallColliderHandles.add(col.handle);
    }

    // Drivable stunt jump ramp wedges (convex hulls sunk flush into y=0 so wheels climb cleanly)
    for (const ramp of ramps) {
      const hw = ramp.width * 0.5;
      const hl = ramp.length * 0.5;
      const verts = new Float32Array([
        -hw, -0.04, hl,
        hw, -0.04, hl,
        -hw, -0.04, -hl,
        hw, -0.04, -hl,
        -hw, ramp.height, -hl,
        hw, ramp.height, -hl,
      ]);
      const hullDesc = RAPIER.ColliderDesc.convexHull(verts);
      if (hullDesc) {
        const halfAngle = ramp.rotY * 0.5;
        hullDesc
          .setTranslation(ramp.x, 0, ramp.z)
          .setRotation({ x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle) })
          .setFriction(0.06)
          .setRestitution(0.0);
        this.world.createCollider(hullDesc);
      }
    }

    // Elevated overhead container decks (solid roof/floor above car clearance, not counted as walls)
    for (const box of overheadBoxes) {
      const rotY = box.rotY ?? 0;
      const halfAngle = rotY * 0.5;
      const desc = RAPIER.ColliderDesc.cuboid(box.halfX, box.halfY, box.halfZ)
        .setTranslation(box.x, box.y, box.z)
        .setRotation({ x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle) })
        .setFriction(0.18)
        .setRestitution(0.1);
      this.world.createCollider(desc);
    }

    // Vehicle rigid body tuned for smooth, planted handling and zero jitter
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(this.spawnPos.x, this.spawnPos.y, this.spawnPos.z)
      .setLinearDamping(0.05)
      .setAngularDamping(1.05)
      .setCcdEnabled(true);
    this.chassisBody = this.world.createRigidBody(bodyDesc);

    const chassisColDesc = RAPIER.ColliderDesc.roundCuboid(0.84, 0.3, 1.94, 0.12)
      .setTranslation(0, 0.28, 0)
      .setMass(this.spec.massKg)
      .setFriction(0.12)
      .setRestitution(0.1);
    this.chassisCollider = this.world.createCollider(chassisColDesc, this.chassisBody);

    // Build real dynamic Rapier rigid bodies for all 66 destructible map props
    this.propSpecs = destructibleProps;
    this.propBodies = [];
    this.propSmashedFlags = [];
    this.propColliderHandles.clear();
    this.propsSmashedCount = 0;

    for (const p of destructibleProps) {
      const halfA = p.rotY * 0.5;
      const pBodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation({ x: 0, y: Math.sin(halfA), z: 0, w: Math.cos(halfA) })
        .setLinearDamping(p.kind === 'tyre_stack' ? 0.55 : 0.72)
        .setAngularDamping(p.kind === 'tyre_stack' ? 0.6 : 0.78);
      const pBody = this.world.createRigidBody(pBodyDesc);

      let colDesc: RAPIER.ColliderDesc;
      if (p.kind === 'cone') {
        colDesc = RAPIER.ColliderDesc.cylinder(0.33, 0.24)
          .setMass(4.5)
          .setFriction(0.55)
          .setRestitution(0.35);
      } else if (p.kind === 'barrel') {
        colDesc = RAPIER.ColliderDesc.cylinder(0.45, 0.34)
          .setMass(16)
          .setFriction(0.55)
          .setRestitution(0.32);
      } else if (p.kind === 'tyre_stack') {
        colDesc = RAPIER.ColliderDesc.cylinder(0.41, 0.45)
          .setMass(26)
          .setFriction(0.75)
          .setRestitution(0.56);
      } else {
        colDesc = RAPIER.ColliderDesc.cuboid(0.1, 0.55, 0.1)
          .setMass(6.5)
          .setFriction(0.5)
          .setRestitution(0.3);
      }
      const pCol = this.world.createCollider(colDesc, pBody);
      pBody.sleep();
      this.propColliderHandles.add(pCol.handle);
      this.propBodies.push(pBody);
      this.propSmashedFlags.push(false);
    }

    this.resetCar(true, 'arena');
  }

  public repairCar(): void {
    this.damageState = createInitialDamageState();
    this.telemetry.damage = this.damageState;
  }

  public resetMapProps(
    syncCb?: (
      index: number,
      pos: { x: number; y: number; z: number },
      quat: { x: number; y: number; z: number; w: number }
    ) => void
  ): void {
    this.propsSmashedCount = 0;
    this.telemetry.propsSmashed = 0;
    for (let i = 0; i < this.propBodies.length; i++) {
      const body = this.propBodies[i];
      const spec = this.propSpecs[i];
      const halfA = spec.rotY * 0.5;
      const q = { x: 0, y: Math.sin(halfA), z: 0, w: Math.cos(halfA) };
      body.setTranslation({ x: spec.x, y: spec.y, z: spec.z }, true);
      body.setRotation(q, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      body.sleep();
      this.propSmashedFlags[i] = false;
      if (syncCb) {
        syncCb(i, { x: spec.x, y: spec.y, z: spec.z }, q);
      }
    }
  }

  public syncActiveProps(
    syncCb: (
      index: number,
      pos: { x: number; y: number; z: number },
      quat: { x: number; y: number; z: number; w: number }
    ) => void
  ): void {
    for (let i = 0; i < this.propBodies.length; i++) {
      const body = this.propBodies[i];
      if (body.isSleeping()) continue;
      const t = body.translation();
      const r = body.rotation();
      syncCb(i, t, r);
    }
  }

  public setSessionMode(mode: SessionMode): void {
    this.activeSessionMode = mode;
    this.telemetry.sessionMode = mode;
  }

  public setInitialBestLap(bestLapSec: number | null): void {
    this.bestLapSec = bestLapSec;
    this.lapProgress.bestLapSec = bestLapSec;
    this.telemetry.bestLapSec = bestLapSec;
  }

  public resetCar(preserveTotalScore = true, targetZone?: SpawnZone): void {
    if (!this.chassisBody) return;
    if (this.circuitTrackGeo) {
      this.activeSpawnZone = 'circuit';
      this.spawnPos.set(
        this.circuitTrackGeo.spawnPos.x,
        this.circuitTrackGeo.spawnPos.y,
        this.circuitTrackGeo.spawnPos.z
      );
      this.spawnHeading = this.circuitTrackGeo.spawnHeading;
    } else {
      if (targetZone) {
        this.activeSpawnZone = targetZone;
      }
      if (this.activeSpawnZone === 'circuit') {
        // Spawn cleanly 28m before Outer Circuit Start/Finish Gantry facing East (+X -> rotY = -PI/2)
        this.spawnPos.set(-28, 0.58, -142);
        this.spawnHeading = -Math.PI / 2;
      } else {
        // Spawn on Central Arena Start Grid facing North (-Z) toward Container #1 & North Circuit Gate
        this.spawnPos.set(0, 0.58, 34);
        this.spawnHeading = 0;
      }
    }

    const halfAngle = this.spawnHeading * 0.5;
    this.chassisBody.setTranslation(
      { x: this.spawnPos.x, y: this.spawnPos.y, z: this.spawnPos.z },
      true
    );
    this.chassisBody.setRotation(
      { x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle) },
      true
    );
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);

    this.drivetrain = createInitialDrivetrain(this.spec);
    this.smoothedLongAccel = 0;
    this.smoothedLatAccel = 0;
    this.smoothedSteerRad = 0;
    this.wallImpactPulse = 0;
    this.wallImpactCooldown = 0;
    this.prevSpeedMps = 0;
    this.prevWorldX = this.spawnPos.x;
    this.currentLapSec = 0;
    this.circuitCheckpointSouth = false;
    this.lapJustCompleted = false;
    this.lapJustCompletedIsBest = false;

    const savedBestLap = preserveTotalScore ? this.bestLapSec : null;
    const savedLapCount = preserveTotalScore ? this.lapCount : 0;
    const savedLastLap = preserveTotalScore ? this.lastLapSec : null;
    if (!preserveTotalScore) {
      this.lapCount = 0;
      this.bestLapSec = null;
      this.lastLapSec = null;
    }
    this.lapProgress = createInitialLapProgress(this.circuitTrackGeo?.checkpoints.length ?? 0);
    this.lapProgress.bestLapSec = savedBestLap;
    this.lapProgress.lapCount = savedLapCount;
    this.lapProgress.lastLapSec = savedLastLap;
    this.lapProgress.prevX = this.spawnPos.x;
    this.lapProgress.prevZ = this.spawnPos.z;
    this.lapProgress.hasPrev = true;

    _prevLinVel.set(0, 0, 0);

    const savedTotal = preserveTotalScore ? this.driftState.totalScore : 0;
    const savedBest = preserveTotalScore ? this.driftState.bestSingleDrift : 0;
    this.driftState = createInitialDriftState();
    this.driftState.totalScore = savedTotal;
    this.driftState.bestSingleDrift = savedBest;
    this.damageState = createInitialDamageState();
    this.telemetry.drift = this.driftState;
    this.telemetry.damage = this.damageState;
    this.telemetry.isShifting = false;
    this.telemetry.shiftDirection = 0;
    this.telemetry.revLimiterActive = false;
    this.telemetry.activeZone = this.activeSpawnZone;
    this.telemetry.trackId = this.activeTrackId;
    this.telemetry.sessionMode = this.activeSessionMode;
    this.telemetry.posX = this.spawnPos.x;
    this.telemetry.posY = this.spawnPos.y;
    this.telemetry.posZ = this.spawnPos.z;
    this.telemetry.headingRad = this.spawnHeading;
    this.telemetry.lapCount = this.lapCount;
    this.telemetry.currentLapSec = this.currentLapSec;
    this.telemetry.lastLapSec = this.lastLapSec;
    this.telemetry.bestLapSec = this.bestLapSec;
    this.telemetry.checkpointIndex = 0;
    this.telemetry.totalCheckpoints = this.circuitTrackGeo?.checkpoints.length ?? 0;

    for (const w of this.wheels) {
      w.prevCompression = 0.35;
      w.spinAngle = 0;
    }
  }

  public getChassisPose(outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    if (!this.world || !this.chassisBody) {
      outPos.copy(this.spawnPos);
      outQuat.set(0, Math.sin(this.spawnHeading * 0.5), 0, Math.cos(this.spawnHeading * 0.5));
      return;
    }
    const t = this.chassisBody.translation();
    const r = this.chassisBody.rotation();
    outPos.set(t.x, t.y, t.z);
    outQuat.set(r.x, r.y, r.z, r.w);
  }

  public step(dt: number, input: ControlInput, settings: DrivingSettings): void {
    if (!this.world || !this.chassisBody) return;

    this.wallImpactCooldown = Math.max(0, this.wallImpactCooldown - dt);
    this.wallImpactPulse = 0;
    this.lastDamageResult = null;
    this.lastPropSmashEvent = null;

    // Extract current chassis transform & velocity
    this.getChassisPose(_pos, _quat);
    const lv = this.chassisBody.linvel();
    const av = this.chassisBody.angvel();
    _linVel.set(lv.x, lv.y, lv.z);
    _angVel.set(av.x, av.y, av.z);

    // Local basis vectors in Three.js convention (-Z forward, +X right, +Y up)
    _forward.set(0, 0, -1).applyQuaternion(_quat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();

    const forwardSpeed = _linVel.dot(_forward);
    const rightSpeed = _linVel.dot(_right);
    const totalSpeed = Math.hypot(forwardSpeed, rightSpeed);

    // Detect whether player is actively counter-steering / reversing into opposite lean
    const currentSlipRad =
      totalSpeed < 2.5 ? 0 : Math.atan2(rightSpeed, Math.max(Math.abs(forwardSpeed), 3.0));
    const absSlipDegNow = Math.abs(THREE.MathUtils.radToDeg(currentSlipRad));
    const isCounterSteering =
      Math.abs(input.steer) > 0.08 &&
      Math.abs(currentSlipRad) > 0.08 &&
      Math.sign(input.steer) === Math.sign(currentSlipRad);

    // Compute longitudinal & lateral acceleration for weight transfer (faster tracking during counter-lean!)
    const rawLongAccel =
      ((_linVel.x - _prevLinVel.x) * _forward.x + (_linVel.z - _prevLinVel.z) * _forward.z) /
      Math.max(dt, 0.004);
    const rawLatAccel =
      ((_linVel.x - _prevLinVel.x) * _right.x + (_linVel.z - _prevLinVel.z) * _right.z) /
      Math.max(dt, 0.004);
    const accelRate = isCounterSteering ? 18 : 11;
    const accelAlpha = 1 - Math.exp(-accelRate * dt);
    this.smoothedLongAccel += (clamp(rawLongAccel, -16, 16) - this.smoothedLongAccel) * accelAlpha;
    this.smoothedLatAccel += (clamp(rawLatAccel, -18, 18) - this.smoothedLatAccel) * accelAlpha;
    _prevLinVel.copy(_linVel);

    // Subtle handling modifiers from localized car damage
    const dmgMods = computeDamageHandlingModifiers(this.damageState);

    // Drivetrain step (passes totalSpeed & slip angle so auto gearbox holds drift torque band smoothly)
    const drive = stepDrivetrain(
      this.drivetrain,
      this.spec,
      dt,
      forwardSpeed,
      input.throttle,
      input.brake,
      input.handbrake,
      input.clutchKickJustPressed,
      input.shiftUpJustPressed,
      input.shiftDownJustPressed,
      settings.transmission,
      totalSpeed,
      absSlipDegNow
    );
    drive.driveForceN *= dmgMods.enginePowerScale;

    // Smooth steering rack actuator (crisp sharper turn-in, progressive counter-lean!)
    const rawTargetSteer = computeAssistedSteerAngle(
      input.steer,
      forwardSpeed,
      rightSpeed,
      _angVel.y,
      this.spec,
      settings.countersteerAssist
    );
    const targetSteerRad = clamp(
      rawTargetSteer + dmgMods.alignmentSteerBiasRad,
      -this.spec.maxSteerRad,
      this.spec.maxSteerRad
    );
    const reversingRack =
      Math.sign(targetSteerRad) !== Math.sign(this.smoothedSteerRad) &&
      Math.abs(this.smoothedSteerRad) > 0.03;
    const rackSpeed = isCounterSteering || reversingRack ? 13 : 11;
    this.smoothedSteerRad += (targetSteerRad - this.smoothedSteerRad) * (1 - Math.exp(-rackSpeed * dt));
    const steerAngleRad = this.smoothedSteerRad;

    // Per-wheel dynamic weight-transfer loads
    const loads = computeWheelLoads(
      this.spec,
      this.smoothedLongAccel,
      this.smoothedLatAccel,
      totalSpeed
    );

    const loadMap = {
      fl: loads.fl,
      fr: loads.fr,
      rl: loads.rl,
      rr: loads.rr,
    };

    const rayMaxLen = this.spec.suspensionRestM + this.spec.wheelRadiusM;
    let groundedWheels = 0;

    // 4-wheel raycast suspension + Pacejka tyre force integration
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      const wTel: WheelTelemetry = this.telemetry.wheels[i];

      _wheelOrigin
        .set(w.localX, w.localY, w.localZ)
        .applyQuaternion(_quat)
        .add(_pos);
      _wheelDown.copy(_up).negate();

      const ray = new RAPIER.Ray(
        { x: _wheelOrigin.x, y: _wheelOrigin.y, z: _wheelOrigin.z },
        { x: _wheelDown.x, y: _wheelDown.y, z: _wheelDown.z }
      );

      const hit = this.world.castRay(
        ray,
        rayMaxLen,
        true,
        undefined,
        undefined,
        this.chassisCollider,
        undefined,
        (col) => !this.propColliderHandles.has(col.handle)
      );

      const wheelSteer = w.isFront ? steerAngleRad : 0;
      wTel.steerAngle = wheelSteer;

      if (hit && hit.timeOfImpact <= rayMaxLen) {
        groundedWheels += 1;
        const dist = hit.timeOfImpact;
        const suspLength = Math.max(0.05, dist - this.spec.wheelRadiusM);
        const compression = clamp(1 - suspLength / this.spec.suspensionRestM, 0, 1);
        // Clamp damper velocity to eliminate rigid-body raycast chatter
        const compressionVel = clamp((compression - w.prevCompression) / dt, -4.5, 4.5);
        w.prevCompression = compression;

        const springForce =
          compression * this.spec.suspensionStiffness * this.spec.suspensionRestM +
          compressionVel * this.spec.suspensionDamping * this.spec.suspensionRestM;
        const clampedSpring = clamp(springForce, 0, 16500);

        _forceVec.copy(_up).multiplyScalar(clampedSpring * dt);
        this.chassisBody.applyImpulseAtPoint(
          { x: _forceVec.x, y: _forceVec.y, z: _forceVec.z },
          { x: _wheelOrigin.x, y: _wheelOrigin.y, z: _wheelOrigin.z },
          true
        );

        const contactY = _wheelOrigin.y - dist + this.spec.wheelRadiusM;
        _relPos.set(
          _wheelOrigin.x - _pos.x,
          contactY - _pos.y,
          _wheelOrigin.z - _pos.z
        );
        _wheelVel.copy(_angVel).cross(_relPos).add(_linVel);

        // Project wheel basis in 3D tangent plane so car climbs sloped jump ramps smoothly!
        const cosS = Math.cos(wheelSteer);
        const sinS = Math.sin(wheelSteer);
        _wheelFwd
          .copy(_forward)
          .multiplyScalar(cosS)
          .addScaledVector(_right, sinS)
          .normalize();
        _wheelRight
          .copy(_right)
          .multiplyScalar(cosS)
          .addScaledVector(_forward, -sinS)
          .normalize();

        const vLong = _wheelVel.dot(_wheelFwd);
        const vLat = _wheelVel.dot(_wheelRight);

        // Smooth stabilized slip angle (larger velocity floor eliminates low-speed jitter)
        const slipAngleRad =
          Math.hypot(vLong, vLat) < 0.8
            ? 0
            : Math.atan2(vLat, Math.max(Math.abs(vLong), 3.4));

        let reqLongN = 0;
        if (w.isRear) {
          reqLongN += drive.driveForceN * 0.5;
        }

        const isReversingInAuto = settings.transmission === 'auto' && drive.gear === -1;
        if (input.brake > 0.02 && !isReversingInAuto) {
          const brakeBias = w.isFront ? 0.65 : 0.35;
          const brakeDir = Math.abs(vLong) > 0.25 ? -Math.sign(vLong) : 0;
          reqLongN += brakeDir * this.spec.brakeForceN * input.brake * brakeBias * 0.5;
        } else if (isReversingInAuto && input.throttle > 0.02 && forwardSpeed < -0.25) {
          const brakeBias = w.isFront ? 0.65 : 0.35;
          reqLongN += this.spec.brakeForceN * input.throttle * brakeBias * 0.5;
        }

        if (w.isRear && input.handbrake && Math.abs(vLong) > 0.3) {
          reqLongN += -Math.sign(vLong) * 3200;
        }

        reqLongN += -vLong * 14 * this.rollingDragScale;

        const dynamicLoadN = loadMap[w.id];
        const tyreForce = computeCombinedTyreForces(
          dynamicLoadN,
          slipAngleRad,
          reqLongN,
          w.isRear,
          input.handbrake,
          drive.clutchKickBurst,
          dmgMods.gripScale * this.surfaceGripScale,
          input.throttle,
          isCounterSteering
        );

        // Apply tyre forces at true rigid-body worldCoM height so acceleration/drifting never causes
        // unintended wheelies or tip-ups, letting all 4 tyres stay planted while visual coilovers roll!
        const com = this.chassisBody.worldCom();
        _forceVec.set(
          (_wheelFwd.x * tyreForce.longitudinalForceN + _wheelRight.x * tyreForce.lateralForceN) * dt,
          (_wheelFwd.y * tyreForce.longitudinalForceN + _wheelRight.y * tyreForce.lateralForceN) * dt,
          (_wheelFwd.z * tyreForce.longitudinalForceN + _wheelRight.z * tyreForce.lateralForceN) * dt
        );

        this.chassisBody.applyImpulseAtPoint(
          { x: _forceVec.x, y: _forceVec.y, z: _forceVec.z },
          { x: _wheelOrigin.x, y: com.y, z: _wheelOrigin.z },
          true
        );

        let angularSpin = vLong / this.spec.wheelRadiusM;
        if (w.isRear && input.handbrake) {
          angularSpin *= 0.08;
        } else if (w.isRear && (input.throttle > 0.4 || drive.clutchKickBurst)) {
          angularSpin += (input.throttle * 14 + drive.rearWheelSpinBoost * 24) * Math.sign(drive.gear || 1);
        }
        w.spinAngle += angularSpin * dt;

        wTel.grounded = true;
        wTel.compression = compression;
        wTel.spinAngle = w.spinAngle;
        wTel.slipAngleRad = slipAngleRad;
        wTel.slipRatio = tyreForce.slipRatio;
        wTel.normalLoadN = dynamicLoadN;
        wTel.worldX = _wheelOrigin.x;
        wTel.worldY = contactY;
        wTel.worldZ = _wheelOrigin.z;
      } else {
        w.prevCompression = 0;
        wTel.grounded = false;
        wTel.compression = 0;
        wTel.slipAngleRad = 0;
        wTel.slipRatio = 0;
        wTel.normalLoadN = 0;
        wTel.worldX = _wheelOrigin.x;
        wTel.worldY = _wheelOrigin.y - this.spec.suspensionRestM;
        wTel.worldZ = _wheelOrigin.z;
      }
    }

    _euler.setFromQuaternion(_quat, 'YXZ');

    // Aerodynamic drag + sustained drift equilibrium torque + smooth ramp/airtime attitude control
    if (groundedWheels > 0) {
      const dragForce = -this.spec.dragCoeff * totalSpeed * totalSpeed * 0.5;
      if (totalSpeed > 0.2) {
        this.chassisBody.applyImpulse(
          {
            x: (_linVel.x / totalSpeed) * dragForce * dt,
            y: -this.spec.downforceCoeff * totalSpeed * totalSpeed * dt,
            z: (_linVel.z / totalSpeed) * dragForce * dt,
          },
          true
        );
      }

      const yawTorque = computeDriftSustainTorque(
        input.steer,
        input.throttle,
        input.handbrake,
        forwardSpeed,
        rightSpeed,
        _angVel.y,
        settings.countersteerAssist
      );

      // Heading-invariant chassis attitude control: project roll along _forward and pitch along _right!
      const localRollVel = _angVel.dot(_forward);
      const localPitchVel = _angVel.dot(_right);
      const rollMag = (_right.y * 8500 - localRollVel * 950) * dt;
      const pitchMag = (-_forward.y * 550 - localPitchVel * 320) * dt;

      const tx = _forward.x * rollMag + _right.x * pitchMag;
      const ty = yawTorque * dt;
      const tz = _forward.z * rollMag + _right.z * pitchMag;

      this.chassisBody.applyTorqueImpulse({ x: tx, y: ty, z: tz }, true);
    } else {
      // Robust 3D upright gyro stabilization off stunt jumps (works even past 90 deg tilt!)
      const invertBoost = _up.y < 0.25 ? 2.4 : 1.0;
      const uprightGain = 4800 * invertBoost;
      const localRollVel = _angVel.dot(_forward);
      const localPitchVel = _angVel.dot(_right);

      const dampX = _forward.x * (-localRollVel * 780) + _right.x * (-localPitchVel * 620);
      const dampZ = _forward.z * (-localRollVel * 780) + _right.z * (-localPitchVel * 620);

      const tx = (-_up.z * uprightGain + dampX) * dt;
      const ty = -_angVel.y * 320 * dt;
      const tz = (_up.x * uprightGain + dampZ) * dt;

      this.chassisBody.applyTorqueImpulse({ x: tx, y: ty, z: tz }, true);
    }

    // Step Rapier simulation
    this.world.step();

    // Post-step hard low-speed governor & zero-spinout yaw velocity limiter when grounded
    let postLv = this.chassisBody.linvel();
    const postAv = this.chassisBody.angvel();
    const maxSpeedMps = this.spec.topSpeedKmh / 3.6;
    const rawPostHoriz = Math.hypot(postLv.x, postLv.z);
    if (groundedWheels > 0 && rawPostHoriz > maxSpeedMps) {
      const clampedMag = maxSpeedMps + (rawPostHoriz - maxSpeedMps) * Math.exp(-10 * dt);
      const scale = clampedMag / rawPostHoriz;
      this.chassisBody.setLinvel(
        { x: postLv.x * scale, y: postLv.y, z: postLv.z * scale },
        true
      );
      postLv = this.chassisBody.linvel();
    }

    // Refresh pose after step for accurate anti-spin clamp & telemetry
    this.getChassisPose(_pos, _quat);
    _forward.set(0, 0, -1).applyQuaternion(_quat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    const finalFwd = postLv.x * _forward.x + postLv.z * _forward.z;
    const finalRight = postLv.x * _right.x + postLv.z * _right.z;
    const postSpeed = Math.hypot(postLv.x, postLv.z);

    const bodySlipRad =
      Math.hypot(finalFwd, finalRight) < 2.0
        ? 0
        : Math.atan2(finalRight, Math.max(Math.abs(finalFwd), 2.2));

    if (groundedWheels >= 2 && settings.countersteerAssist) {
      const safeYaw = computeAntiSpinYawRate(
        postAv.y,
        bodySlipRad,
        input.steer,
        postSpeed,
        settings.countersteerAssist
      );
      if (Math.abs(safeYaw - postAv.y) > 0.002) {
        this.chassisBody.setAngvel({ x: postAv.x, y: safeYaw, z: postAv.z }, true);
      }
    }

    // Detect real wall crashes & apply localized car + map damage!
    let touchingWall = false;
    this.world.contactPairsWith(this.chassisCollider, (otherCollider) => {
      if (this.wallColliderHandles.has(otherCollider.handle)) {
        touchingWall = true;
      }
    });

    const dvX = postLv.x - _linVel.x;
    const dvZ = postLv.z - _linVel.z;
    const impactDeltaV = Math.hypot(dvX, dvZ);
    const speedDrop = Math.max(0, this.prevSpeedMps - postSpeed);
    this.prevSpeedMps = postSpeed;

    if (
      touchingWall &&
      this.wallImpactCooldown <= 0 &&
      (impactDeltaV > 2.2 || speedDrop > 2.0 || (speedDrop > 0.9 && postSpeed > 8.5))
    ) {
      const severity = Math.max(impactDeltaV / 9.5, speedDrop / 7.2);
      this.wallImpactPulse = clamp(severity, 0.25, 1.0);
      this.wallImpactCooldown = 0.42;

      // Project velocity change onto chassis local frame to localize front/rear/left/right hit zone
      // If wall pushes car backward (+_forward is -Z local, so push along -_forward means front hit -> localZ = -1)
      const pushRight = dvX * _right.x + dvZ * _right.z;
      const pushFwd = dvX * _forward.x + dvZ * _forward.z;
      let localHitX = -pushRight;
      let localHitZ = pushFwd;
      const hitLen = Math.hypot(localHitX, localHitZ);
      if (hitLen < 0.05) {
        // Fallback to current travel direction
        localHitX = finalRight;
        localHitZ = -finalFwd;
      }
      const normHit = Math.hypot(localHitX, localHitZ) || 1;
      localHitX /= normHit;
      localHitZ /= normHit;

      const worldHitX = _pos.x + _right.x * localHitX * 0.95 - _forward.x * localHitZ * 1.95;
      const worldHitY = Math.max(0.35, _pos.y + 0.15);
      const worldHitZ = _pos.z + _right.z * localHitX * 0.95 - _forward.z * localHitZ * 1.95;

      this.lastDamageResult = applyCarImpactDamage(this.damageState, {
        strength: this.wallImpactPulse,
        localHitX,
        localHitZ,
        worldX: worldHitX,
        worldY: worldHitY,
        worldZ: worldHitZ,
      });
    }

    // Track smashed destructible map props (cones, barrels, tyre stacks, bollards)
    for (let i = 0; i < this.propBodies.length; i++) {
      if (this.propSmashedFlags[i]) continue;
      const pBody = this.propBodies[i];
      if (pBody.isSleeping()) continue;
      const t = pBody.translation();
      const s = this.propSpecs[i];
      const distToCar = Math.hypot(t.x - _pos.x, t.z - _pos.z);
      if (distToCar > 12) continue;
      const disp = Math.hypot(t.x - s.x, t.z - s.z);
      const pv = pBody.linvel();
      const pSpeed = Math.hypot(pv.x, pv.y, pv.z);
      if (disp > 0.32 || pSpeed > 1.6) {
        this.propSmashedFlags[i] = true;
        this.propsSmashedCount += 1;
        awardPropSmashBonus(this.driftState, s.kind);
        this.lastPropSmashEvent = {
          kind: s.kind,
          speedRatio: clamp(postSpeed / 22, 0.3, 1.0),
          x: t.x,
          y: Math.max(0.3, t.y),
          z: t.z,
        };
        // Heavy tyre stacks / barrels lightly scuff car bumper when slammed fast
        if ((s.kind === 'tyre_stack' || s.kind === 'barrel') && postSpeed > 11) {
          applyCarImpactDamage(this.damageState, {
            strength: 0.22,
            localHitX: 0,
            localHitZ: -1,
            worldX: t.x,
            worldY: 0.45,
            worldZ: t.z,
          });
        }
      }
    }

    const slipAngleDeg = THREE.MathUtils.radToDeg(bodySlipRad);

    // Check clipping zones
    let inClippingZone = false;
    for (let i = 0; i < this.arenaData.clippingZones.length; i++) {
      const z = this.arenaData.clippingZones[i];
      const dx = _pos.x - z.x;
      const dz = _pos.z - z.z;
      if (dx * dx + dz * dz <= z.radius * z.radius) {
        inClippingZone = true;
        break;
      }
    }

    // Check shipping container drift-under zones (OBB in local container XZ frame + under roof height)
    let inUnderpassZone = false;
    for (let i = 0; i < this.arenaData.underpassZones.length; i++) {
      const u = this.arenaData.underpassZones[i];
      const dx = _pos.x - u.x;
      const dz = _pos.z - u.z;
      const cosR = Math.cos(-u.rotY);
      const sinR = Math.sin(-u.rotY);
      const lx = dx * cosR + dz * sinR;
      const lz = -dx * sinR + dz * cosR;
      if (Math.abs(lx) <= u.halfWidth && Math.abs(lz) <= u.halfDepth && _pos.y < 2.2) {
        inUnderpassZone = true;
        break;
      }
    }

    const isAirborne = groundedWheels === 0 && _pos.y > 1.15;

    stepDriftScoring(this.driftState, {
      dt,
      speedKmh: postSpeed * 3.6,
      slipAngleDeg,
      groundedWheels,
      wallImpactStrength: this.wallImpactPulse,
      inClippingZone,
      inUnderpassZone,
      isAirborne,
    });

    // Track Arena vs Outer Circuit zone OR strict 6-checkpoint spline circuit lap timer
    this.lapJustCompleted = false;
    this.lapJustCompletedIsBest = false;
    let activeZone: SpawnZone = 'circuit';

    if (this.circuitTrackGeo) {
      stepCircuitLapProgress(
        this.lapProgress,
        this.circuitTrackGeo.checkpoints,
        _pos.x,
        _pos.z,
        postSpeed,
        dt
      );
      this.lapCount = this.lapProgress.lapCount;
      this.currentLapSec = this.lapProgress.currentLapSec;
      this.lastLapSec = this.lapProgress.lastLapSec;
      this.bestLapSec = this.lapProgress.bestLapSec;
      this.lapJustCompleted = this.lapProgress.lapJustCompleted;
      this.lapJustCompletedIsBest = this.lapProgress.isNewBestLap;
      this.telemetry.checkpointIndex = this.lapProgress.checkpointsCleared;
      this.telemetry.totalCheckpoints = this.lapProgress.totalCheckpoints;
    } else {
      const radialDist = Math.hypot(_pos.x, _pos.z);
      activeZone = radialDist > 96 ? 'circuit' : 'arena';
      if (activeZone === 'circuit') {
        if (postSpeed > 1.5 || this.currentLapSec > 0) {
          this.currentLapSec += dt;
        }
        if (_pos.z > 105) {
          this.circuitCheckpointSouth = true;
        }
        // Crossed North Start/Finish line (x=0, z<-105) after hitting South checkpoint!
        if (
          this.circuitCheckpointSouth &&
          _pos.z < -105 &&
          ((this.prevWorldX < 0 && _pos.x >= 0) || (this.prevWorldX > 0 && _pos.x <= 0))
        ) {
          if (this.currentLapSec > 12) {
            this.lapCount += 1;
            this.lastLapSec = this.currentLapSec;
            this.lapJustCompleted = true;
            if (this.bestLapSec === null || this.currentLapSec < this.bestLapSec) {
              this.bestLapSec = this.currentLapSec;
              this.lapJustCompletedIsBest = true;
            }
          }
          this.currentLapSec = 0;
          this.circuitCheckpointSouth = false;
        }
      }
      this.telemetry.checkpointIndex = 0;
      this.telemetry.totalCheckpoints = 0;
    }
    this.prevWorldX = _pos.x;

    const headingRad = Math.atan2(_forward.x, -_forward.z);
    const finalAv = this.chassisBody.angvel();

    this.telemetry.speedMps = postSpeed;
    this.telemetry.speedKmh = postSpeed * 3.6;
    this.telemetry.rpm = drive.rpm;
    this.telemetry.gear = drive.gear;
    this.telemetry.isShifting = drive.isShifting;
    this.telemetry.shiftDirection = drive.shiftDirection;
    this.telemetry.revLimiterActive = drive.revLimiterActive;
    this.telemetry.throttle = input.throttle;
    this.telemetry.brake = input.brake;
    this.telemetry.handbrake = input.handbrake;
    this.telemetry.clutchKickActive = this.drivetrain.clutchKickTimerSec > 0;
    this.telemetry.steerInput = input.steer;
    this.telemetry.assistedSteerRad = steerAngleRad;
    this.telemetry.slipAngleDeg = slipAngleDeg;
    this.telemetry.yawRateRad = finalAv.y;
    this.telemetry.lateralG = this.smoothedLatAccel / 9.81;
    this.telemetry.longitudinalG = this.smoothedLongAccel / 9.81;
    this.telemetry.posX = _pos.x;
    this.telemetry.posY = _pos.y;
    this.telemetry.posZ = _pos.z;
    this.telemetry.velX = postLv.x;
    this.telemetry.velZ = postLv.z;
    this.telemetry.headingRad = headingRad;
    this.telemetry.isCounterSteering = isCounterSteering;
    this.telemetry.isAirborne = isAirborne;
    this.telemetry.wallImpactStrength = this.wallImpactPulse;
    this.telemetry.inputSource = input.source;
    this.telemetry.activeZone = activeZone;
    this.telemetry.trackId = this.activeTrackId;
    this.telemetry.sessionMode = this.activeSessionMode;
    this.telemetry.lapCount = this.lapCount;
    this.telemetry.currentLapSec = this.currentLapSec;
    this.telemetry.lastLapSec = this.lastLapSec;
    this.telemetry.bestLapSec = this.bestLapSec;
    this.telemetry.damage = this.damageState;
    this.telemetry.propsSmashed = this.propsSmashedCount;
  }

  public dispose(): void {
    if (this.world) {
      try {
        this.world.free();
      } catch {
        // Already freed
      }
      this.world = undefined as unknown as RAPIER.World;
    }
  }
}
