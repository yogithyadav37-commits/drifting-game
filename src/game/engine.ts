import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildProvingGroundArena, type ArenaBuildResult } from './arenaBuilder';
import { ProceduralDriftAudio } from './audioEngine';
import { buildHeroDriftCar, type SculptedCarRig } from './carBuilder';
import { InputHub } from './inputHub';
import { RapierVehicleWorld } from './rapierVehicle';
import { HERO_CAR_SPEC } from './tyrePhysics';
import type {
  ArenaMapData,
  DrivingSettings,
  GameScreenState,
  SpawnZone,
  VehicleTelemetry,
} from './types';

function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

// Reusable zero-GC math scratchpad
const _carPos = new THREE.Vector3();
const _carQuat = new THREE.Quaternion();
const _carForward = new THREE.Vector3();
const _carRight = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _smokeDummy = new THREE.Object3D();
const _skidDummy = new THREE.Object3D();

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
}

export interface ApexDriftEngineCallbacks {
  onTelemetry: (telemetry: VehicleTelemetry) => void;
  onScreenStateChange: (state: GameScreenState) => void;
  onSettingsChange: (settings: DrivingSettings) => void;
  onReady: (mapData: ArenaMapData) => void;
}

export class ApexDriftEngine {
  private container: HTMLElement;
  private callbacks: ApexDriftEngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private keyLight!: THREE.DirectionalLight;

  private arena!: ArenaBuildResult;
  private carRig!: SculptedCarRig;
  private vehicleWorld!: RapierVehicleWorld;
  private inputHub!: InputHub;
  private audio = new ProceduralDriftAudio();

  // Pooled tyre smoke ring buffer (zero GC)
  private smokePool: SmokeParticle[] = [];
  private smokeMesh!: THREE.InstancedMesh;
  private smokeCursor = 0;
  private smokeEmitAccum = 0;

  // Persistent dual-wheel rubber skid marks ring buffer (zero GC)
  private skidMesh!: THREE.InstancedMesh;
  private readonly skidCapacity = 520;
  private skidCursor = 0;
  private prevRearWheelPos: Array<{ x: number; z: number; valid: boolean }> = [
    { x: 0, z: 0, valid: false },
    { x: 0, z: 0, valid: false },
  ];

  private screenState: GameScreenState = 'title';
  private settings: DrivingSettings;

  private frameId = 0;
  private disposed = false;
  private initialized = false;
  private pendingStart = false;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private lastTimestamp = 0;
  private physicsAccum = 0;
  private titleOrbitAngle = 0.55;
  private hudEmitAccum = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private currentFov = 58;
  private smoothedVelDir = new THREE.Vector3(0, 0, -1);

  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSettings: DrivingSettings,
    callbacks: ApexDriftEngineCallbacks
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
  }

  public async init(initialScreenState: GameScreenState): Promise<void> {
    this.screenState = initialScreenState;
    document.body.dataset.state = initialScreenState;

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Scene with deep twilight dusk sky & wide horizon fog covering entire Outer Drift Circuit
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111520);
    this.scene.fog = new THREE.FogExp2(0x111520, 0.0021);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.15, 1150);

    const hemi = new THREE.HemisphereLight(0x7ca2d6, 0x1d1c22, 0.94);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xffd7b0, 2.15);
    this.keyLight.position.set(36, 52, 28);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 140;
    const d = 28;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x5288d4, 0.85);
    rimLight.position.set(-40, 24, -45);
    this.scene.add(rimLight);

    // Build Arena + Connected Outer Drift Circuit & Hero Car
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.arena = buildProvingGroundArena(maxAniso);
    this.scene.add(this.arena.group);

    this.carRig = buildHeroDriftCar(HERO_CAR_SPEC, this.isSoftwareGl);
    this.scene.add(this.carRig.root);
    this.scene.add(this.carRig.contactShadow);

    // Persistent Dual-Wheel Rubber Skid Marks (520 instanced dark asphalt ribbons)
    const skidGeo = new THREE.PlaneGeometry(0.38, 1.0);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x07090d,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidCapacity);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < this.skidCapacity; i++) {
      _skidDummy.position.set(0, -50, 0);
      _skidDummy.scale.setScalar(0.001);
      _skidDummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _skidDummy.matrix);
    }
    this.scene.add(this.skidMesh);

    // Pooled tyre smoke instanced mesh
    const smokeCount = 84;
    const smokeGeo = new THREE.SphereGeometry(0.32, 12, 10);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xdce2ec,
      roughness: 0.98,
      metalness: 0.0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
    this.smokeMesh.frustumCulled = false;
    for (let i = 0; i < smokeCount; i++) {
      this.smokePool.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.9,
        baseScale: 0.5,
      });
      _smokeDummy.position.set(0, -50, 0);
      _smokeDummy.scale.setScalar(0.001);
      _smokeDummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _smokeDummy.matrix);
    }
    this.scene.add(this.smokeMesh);

    // Initialize Rapier Physics World & Vehicle
    this.vehicleWorld = new RapierVehicleWorld(this.arena.mapData, HERO_CAR_SPEC);
    await this.vehicleWorld.init(this.arena.walls, this.arena.ramps, this.arena.overheadBoxes);

    // Abort cleanly if React unmounted the engine while Rapier WASM was still loading
    if (this.disposed) {
      this.vehicleWorld.dispose();
      return;
    }

    this.audio.setMuted(Boolean(this.settings.audioMuted));
    this.initialized = true;

    if (this.pendingStart) {
      this.pendingStart = false;
      this.screenState = 'playing';
      document.body.dataset.state = 'playing';
    }

    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.render(this.scene, this.camera);

    this.inputHub = new InputHub();
    this.inputHub.setEnabled(this.screenState === 'playing');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.callbacks.onReady(this.arena.mapData);
    this.callbacks.onScreenStateChange(this.screenState);
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);

    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private handleResize(): void {
    if (this.disposed || !this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private snapCameraForCurrentState(): void {
    this.vehicleWorld.getChassisPose(_carPos, _carQuat);
    if (this.screenState === 'title') {
      this.titleOrbitAngle = -0.82;
      const dist = 5.9;
      this.camera.position.set(
        _carPos.x + Math.cos(this.titleOrbitAngle) * dist,
        _carPos.y + 1.28,
        _carPos.z + Math.sin(this.titleOrbitAngle) * dist
      );
      _currentLookAt.set(_carPos.x - 1.15, _carPos.y + 0.45, _carPos.z - 0.15);
      this.camera.lookAt(_currentLookAt);
    } else {
      _carForward.set(0, 0, -1).applyQuaternion(_carQuat).normalize();
      this.smoothedVelDir.copy(_carForward);
      this.camera.position.set(
        _carPos.x - _carForward.x * 6.8,
        _carPos.y + 2.55,
        _carPos.z - _carForward.z * 6.8
      );
      _currentLookAt.set(
        _carPos.x + _carForward.x * 4.5,
        _carPos.y + 0.9,
        _carPos.z + _carForward.z * 4.5
      );
      this.camera.lookAt(_currentLookAt);
    }
  }

  public startDriving(): void {
    if (this.disposed) return;
    this.audio.unlock();
    if (!this.initialized) {
      this.pendingStart = true;
      return;
    }
    this.screenState = 'playing';
    document.body.dataset.state = 'playing';
    this.inputHub.clearAll();
    this.inputHub.setEnabled(true);
    this.snapCameraForCurrentState();
    this.renderer.render(this.scene, this.camera);
    this.callbacks.onScreenStateChange('playing');
  }

  public pause(): void {
    if (this.disposed || !this.initialized || this.screenState !== 'playing') return;
    this.screenState = 'paused';
    document.body.dataset.state = 'paused';
    this.inputHub.setEnabled(false);
    this.callbacks.onScreenStateChange('paused');
  }

  public resume(): void {
    if (this.disposed || !this.initialized || this.screenState !== 'paused') return;
    this.audio.unlock();
    this.screenState = 'playing';
    document.body.dataset.state = 'playing';
    this.inputHub.clearAll();
    this.inputHub.setEnabled(true);
    this.callbacks.onScreenStateChange('playing');
  }

  public teleportToZone(zone: SpawnZone): void {
    if (this.disposed || !this.initialized) return;
    this.audio.unlock();
    this.vehicleWorld.resetCar(true, zone);
    this.clearSmoke();
    this.resetSkidTrackers();
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();
    this.renderer.render(this.scene, this.camera);
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public resetCarPosition(): void {
    if (this.disposed || !this.initialized) return;
    this.vehicleWorld.resetCar(true);
    this.clearSmoke();
    this.resetSkidTrackers();
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();
    this.renderer.render(this.scene, this.camera);
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public restartSession(): void {
    if (this.disposed || !this.initialized) return;
    this.vehicleWorld.resetCar(false);
    this.clearSmoke();
    this.clearSkidMarks();
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.screenState = 'playing';
    document.body.dataset.state = 'playing';
    this.inputHub.clearAll();
    this.inputHub.setEnabled(true);
    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();
    this.renderer.render(this.scene, this.camera);
    this.callbacks.onScreenStateChange('playing');
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public returnToTitle(): void {
    if (this.disposed || !this.initialized) return;
    this.vehicleWorld.resetCar(false, 'arena');
    this.clearSmoke();
    this.clearSkidMarks();
    this.screenState = 'title';
    document.body.dataset.state = 'title';
    this.inputHub.setEnabled(false);
    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();
    this.renderer.render(this.scene, this.camera);
    this.callbacks.onScreenStateChange('title');
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public updateSettings(partial: Partial<DrivingSettings>): void {
    this.settings = { ...this.settings, ...partial };
    if (partial.audioMuted !== undefined) {
      this.audio.setMuted(Boolean(partial.audioMuted));
    }
    this.callbacks.onSettingsChange(this.settings);
  }

  public cycleCameraMode(): void {
    const order: DrivingSettings['cameraMode'][] = ['drift', 'chase', 'hood', 'orbit'];
    const nextIdx = (order.indexOf(this.settings.cameraMode) + 1) % order.length;
    this.updateSettings({ cameraMode: order[nextIdx] });
  }

  private resetSkidTrackers(): void {
    this.prevRearWheelPos[0].valid = false;
    this.prevRearWheelPos[1].valid = false;
  }

  private clearSkidMarks(): void {
    this.resetSkidTrackers();
    for (let i = 0; i < this.skidCapacity; i++) {
      _skidDummy.position.set(0, -50, 0);
      _skidDummy.scale.setScalar(0.001);
      _skidDummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _skidDummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private clearSmoke(): void {
    for (let i = 0; i < this.smokePool.length; i++) {
      this.smokePool[i].active = false;
      _smokeDummy.position.set(0, -50, 0);
      _smokeDummy.scale.setScalar(0.001);
      _smokeDummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _smokeDummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  private emitSkidMarks(): void {
    const tel = this.vehicleWorld.telemetry;
    const sliding =
      !tel.isAirborne &&
      tel.speedKmh > 12 &&
      (Math.abs(tel.slipAngleDeg) > 9 || tel.handbrake || tel.clutchKickActive);

    let updated = false;
    for (let idx = 0; idx < 2; idx++) {
      const w = tel.wheels[idx + 2]; // rear-left (2), rear-right (3)
      const prev = this.prevRearWheelPos[idx];
      if (!sliding || !w || !w.grounded || w.worldY > 0.6) {
        prev.valid = false;
        continue;
      }

      if (!prev.valid) {
        prev.x = w.worldX;
        prev.z = w.worldZ;
        prev.valid = true;
        continue;
      }

      const dx = w.worldX - prev.x;
      const dz = w.worldZ - prev.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 4.0) {
        // Teleported or large jump
        prev.x = w.worldX;
        prev.z = w.worldZ;
        continue;
      }

      if (dist >= 0.42) {
        const mx = (w.worldX + prev.x) * 0.5;
        const mz = (w.worldZ + prev.z) * 0.5;
        const rotY = Math.atan2(dx, dz);

        _skidDummy.position.set(mx, 0.034, mz);
        _skidDummy.rotation.set(0, rotY, 0);
        _skidDummy.scale.set(1.0, 1.0, dist + 0.14);
        _skidDummy.updateMatrix();
        this.skidMesh.setMatrixAt(this.skidCursor, _skidDummy.matrix);
        this.skidCursor = (this.skidCursor + 1) % this.skidCapacity;
        updated = true;

        prev.x = w.worldX;
        prev.z = w.worldZ;
      }
    }

    if (updated) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private emitSmokeFromRearWheels(dt: number): void {
    const tel = this.vehicleWorld.telemetry;
    const slipIntensity =
      Math.max(0, (Math.abs(tel.slipAngleDeg) - 9) / 30) +
      (tel.handbrake && tel.speedKmh > 12 ? 0.85 : 0) +
      (tel.clutchKickActive ? 0.65 : 0);

    if (slipIntensity > 0.14 && tel.speedKmh > 12) {
      this.smokeEmitAccum += dt * Math.min(48, 18 + slipIntensity * 28);
      while (this.smokeEmitAccum >= 1) {
        this.smokeEmitAccum -= 1;
        const rearWheel = tel.wheels[this.smokeCursor % 2 === 0 ? 2 : 3];
        if (!rearWheel.grounded) continue;
        const p = this.smokePool[this.smokeCursor];
        this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;
        p.active = true;
        p.x = rearWheel.worldX + (Math.random() - 0.5) * 0.22;
        p.y = 0.18;
        p.z = rearWheel.worldZ + (Math.random() - 0.5) * 0.22;
        p.vx = (Math.random() - 0.5) * 1.4;
        p.vy = 0.9 + Math.random() * 1.1;
        p.vz = (Math.random() - 0.5) * 1.4;
        p.age = 0;
        p.maxAge = 0.55 + Math.random() * 0.4;
        p.baseScale = 0.35 + Math.min(0.65, slipIntensity * 0.45);
      }
    }

    let anyUpdated = false;
    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      anyUpdated = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _smokeDummy.position.set(0, -50, 0);
        _smokeDummy.scale.setScalar(0.001);
        _smokeDummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, _smokeDummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const lifeRatio = p.age / p.maxAge;
      const scale = p.baseScale * (0.65 + lifeRatio * 2.1) * (1 - lifeRatio * 0.35);
      _smokeDummy.position.set(p.x, p.y, p.z);
      _smokeDummy.scale.setScalar(Math.max(0.01, scale));
      _smokeDummy.rotation.set(p.age * 1.2, p.age * 0.8, 0);
      _smokeDummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _smokeDummy.matrix);
    }
    if (anyUpdated) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncCarTransform(dt: number): void {
    this.vehicleWorld.getChassisPose(_carPos, _carQuat);
    this.carRig.root.position.copy(_carPos);
    this.carRig.root.quaternion.copy(_carQuat);

    const altitudeAboveGround = Math.max(0, _carPos.y - 0.58);
    const shadowMat = this.carRig.contactShadow.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = THREE.MathUtils.clamp(0.72 - altitudeAboveGround * 0.16, 0.14, 0.72);
    const shadowScale = 1 + Math.min(0.45, altitudeAboveGround * 0.12);
    this.carRig.contactShadow.scale.set(shadowScale, 1, shadowScale);
    this.carRig.contactShadow.position.set(_carPos.x, 0.028, _carPos.z);
    this.carRig.contactShadow.rotation.y = this.vehicleWorld.telemetry.headingRad;

    this.carRig.updateVisuals(this.vehicleWorld.telemetry, dt);

    this.keyLight.position.set(_carPos.x + 32, 48, _carPos.z + 26);
    this.keyLight.target.position.set(_carPos.x, 0, _carPos.z);
  }

  private updateCamera(dt: number): void {
    this.vehicleWorld.getChassisPose(_carPos, _carQuat);
    _carForward.set(0, 0, -1).applyQuaternion(_carQuat).normalize();
    _carRight.set(1, 0, 0).applyQuaternion(_carQuat).normalize();

    if (this.screenState === 'title') {
      this.titleOrbitAngle += dt * 0.18;
      const dist = 5.9;
      const camX = _carPos.x + Math.cos(this.titleOrbitAngle) * dist;
      const camZ = _carPos.z + Math.sin(this.titleOrbitAngle) * dist;
      _desiredCamPos.set(camX, _carPos.y + 1.28, camZ);
      _desiredLookAt.set(_carPos.x - 1.15, _carPos.y + 0.45, _carPos.z - 0.15);

      const alpha = 1 - Math.exp(-3.5 * dt);
      this.camera.position.lerp(_desiredCamPos, alpha);
      _currentLookAt.lerp(_desiredLookAt, alpha);
      this.camera.lookAt(_currentLookAt);
      return;
    }

    const tel = this.vehicleWorld.telemetry;

    const velMag = Math.hypot(tel.velX, tel.velZ);
    if (velMag > 1.8) {
      _velDir.set(tel.velX / velMag, 0, tel.velZ / velMag);
      const velBlend = 1 - Math.exp(-(tel.isCounterSteering ? 9.5 : 5.5) * dt);
      this.smoothedVelDir.lerp(_velDir, velBlend).normalize();
    } else {
      this.smoothedVelDir.lerp(_carForward, 1 - Math.exp(-4.5 * dt)).normalize();
    }

    let targetFov = 58 + Math.min(11, tel.speedKmh * 0.085);

    if (this.settings.cameraMode === 'hood') {
      _desiredCamPos.copy(_carPos).addScaledVector(_carForward, 0.35);
      _desiredCamPos.y += 1.18;
      _desiredLookAt.copy(_carPos).addScaledVector(_carForward, 16);
      _desiredLookAt.y += 0.85;
      this.camera.position.copy(_desiredCamPos);
      _currentLookAt.copy(_desiredLookAt);
      targetFov = 68 + Math.min(8, tel.speedKmh * 0.06);
    } else if (this.settings.cameraMode === 'chase') {
      _desiredCamPos.set(
        _carPos.x - _carForward.x * 6.5,
        _carPos.y + 2.35,
        _carPos.z - _carForward.z * 6.5
      );
      _desiredLookAt.set(
        _carPos.x + _carForward.x * 5.0,
        _carPos.y + 0.85,
        _carPos.z + _carForward.z * 5.0
      );
      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-9.0 * dt));
      _currentLookAt.lerp(_desiredLookAt, 1 - Math.exp(-13 * dt));
    } else if (this.settings.cameraMode === 'orbit') {
      _desiredCamPos.set(
        _carPos.x - this.smoothedVelDir.x * 9.2,
        _carPos.y + 4.4,
        _carPos.z - this.smoothedVelDir.z * 9.2
      );
      _desiredLookAt.set(_carPos.x, _carPos.y + 0.7, _carPos.z);
      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-6.0 * dt));
      _currentLookAt.lerp(_desiredLookAt, 1 - Math.exp(-10 * dt));
    } else {
      const driftWeight = THREE.MathUtils.clamp((tel.speedKmh - 12) / 38, 0, 0.76);
      const camDirX = THREE.MathUtils.lerp(_carForward.x, this.smoothedVelDir.x, driftWeight);
      const camDirZ = THREE.MathUtils.lerp(_carForward.z, this.smoothedVelDir.z, driftWeight);
      const dirLen = Math.hypot(camDirX, camDirZ) || 1;
      const nx = camDirX / dirLen;
      const nz = camDirZ / dirLen;

      _desiredCamPos.set(_carPos.x - nx * 6.8, _carPos.y + 2.42, _carPos.z - nz * 6.8);
      _desiredLookAt.set(
        _carPos.x + _carForward.x * 3.4 + nx * 2.6,
        _carPos.y + 0.82,
        _carPos.z + _carForward.z * 3.4 + nz * 2.6
      );

      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-8.5 * dt));
      _currentLookAt.lerp(_desiredLookAt, 1 - Math.exp(-12.5 * dt));
    }

    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-6 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraTrauma > 0.001) {
      const shake = this.cameraTrauma * this.cameraTrauma * 0.34;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.7;
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.6);
    }

    this.camera.lookAt(_currentLookAt);

    const camBankTarget = THREE.MathUtils.clamp(-tel.lateralG * 0.022, -0.042, 0.042);
    this.camera.rotateZ(camBankTarget);
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);
    const simBudget = this.isSoftwareGl ? Math.min(rawDt, 0.2) : dt;

    const input = this.inputHub.poll(simBudget, this.settings.steerSensitivity);

    // Unlock audio cleanly on first driving input
    if (
      this.screenState === 'playing' &&
      (input.throttle > 0.05 || input.brake > 0.05 || Math.abs(input.steer) > 0.05)
    ) {
      this.audio.unlock();
    }

    if (input.pauseJustPressed) {
      if (this.screenState === 'playing') {
        this.pause();
      } else if (this.screenState === 'paused') {
        this.resume();
      }
    }

    if (this.screenState === 'playing') {
      if (input.cameraJustPressed) {
        this.cycleCameraMode();
      }
      if (input.assistToggleJustPressed) {
        this.updateSettings({ countersteerAssist: !this.settings.countersteerAssist });
      }
      if (input.resetJustPressed) {
        this.vehicleWorld.resetCar(true);
        this.clearSmoke();
        this.resetSkidTrackers();
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - simBudget);
      } else {
        const fixedStep = 1 / 60;
        const maxSubsteps = this.isSoftwareGl ? 12 : 4;
        this.physicsAccum = Math.min(this.physicsAccum + simBudget, fixedStep * maxSubsteps);
        while (this.physicsAccum >= fixedStep) {
          this.vehicleWorld.step(fixedStep, input, this.settings);
          this.physicsAccum -= fixedStep;

          if (this.vehicleWorld.telemetry.wallImpactStrength > 0.35) {
            this.cameraTrauma = Math.min(
              1,
              this.cameraTrauma + this.vehicleWorld.telemetry.wallImpactStrength * 0.9
            );
            this.audio.triggerImpact(this.vehicleWorld.telemetry.wallImpactStrength);
            this.hitstopTimer = 0.045;
            break;
          }
        }
      }

      this.syncCarTransform(simBudget);
      this.emitSkidMarks();
      this.emitSmokeFromRearWheels(simBudget);
    }

    this.audio.update(this.vehicleWorld.telemetry, simBudget, this.screenState !== 'playing');

    this.updateCamera(simBudget);
    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += simBudget;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    this.initialized = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver?.disconnect();
    this.inputHub?.dispose();
    this.audio.dispose();
    this.vehicleWorld?.dispose();
    this.carRig?.dispose();
    this.arena?.dispose();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    this.skidMesh?.geometry.dispose();
    (this.skidMesh?.material as THREE.Material | undefined)?.dispose();
    this.smokeMesh?.geometry.dispose();
    (this.smokeMesh?.material as THREE.Material | undefined)?.dispose();
    this.renderer?.dispose();
  }
}
