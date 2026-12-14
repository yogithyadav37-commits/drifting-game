import * as THREE from 'three';
import type { IntroUiSnapshot } from '../components/CinematicIntroOverlay';
import { buildProvingGroundArena, type ArenaBuildResult } from './arenaBuilder';
import { ProceduralDriftAudio } from './audioEngine';
import { buildHeroDriftCar, type SculptedCarRig } from './carBuilder';
import { CinematicIntroAudio } from './cinematicAudio';
import { markFullIntroSeen, type IntroMode } from './cinematicChoreography';
import { CinematicIntroScene } from './cinematicIntroScene';
import {
  QUALITY_PRESETS,
  TIME_OF_DAY_PRESETS,
  nextTimeOfDay,
  type QualityPreset,
  type TimeOfDayPreset,
} from './graphicsPresets';
import { InputHub } from './inputHub';
import { PostProcessingPipeline } from './postProcessing';
import { RapierVehicleWorld } from './rapierVehicle';
import {
  applyQualityToRenderer,
  createRendererBundle,
  detectSoftwareGl,
  type RendererBundle,
} from './rendererFactory';
import {
  computeGhostTimeDeltaSec,
  createParGhostRun,
  GhostLapRecorder,
  loadSavedGhost,
  sampleGhostFrame,
  saveBestGhost,
  type StoredGhostRun,
} from './ghostReplay';
import {
  buildGhostCarRig,
  buildThemedCircuitTrack,
  type GhostCarRig,
} from './trackBuilder';
import {
  buildTrackGeometry,
  TRACK_CATALOG,
  type GeneratedTrackGeometry,
} from './trackCatalog';
import { HERO_CAR_SPEC } from './tyrePhysics';
import type {
  ArenaMapData,
  DrivingSettings,
  GameScreenState,
  SessionMode,
  SpawnZone,
  TrackId,
  VehicleTelemetry,
} from './types';

function createSoftSmokeCloudTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 64, y: 64, r: 52, a: 0.42 },
    { x: 46, y: 56, r: 36, a: 0.32 },
    { x: 82, y: 58, r: 34, a: 0.30 },
    { x: 58, y: 80, r: 34, a: 0.28 },
    { x: 74, y: 44, r: 30, a: 0.26 },
    { x: 42, y: 74, r: 28, a: 0.22 },
  ];

  for (const pf of puffs) {
    const grad = ctx.createRadialGradient(pf.x, pf.y, 2, pf.x, pf.y, pf.r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${pf.a})`);
    grad.addColorStop(0.55, `rgba(240, 244, 250, ${pf.a * 0.45})`);
    grad.addColorStop(1, 'rgba(230, 236, 245, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
const _smokeSpinQuat = new THREE.Quaternion();
const _smokeAxisZ = new THREE.Vector3(0, 0, 1);
const _skidDummy = new THREE.Object3D();
const _fxDummy = new THREE.Object3D();
const _fxColor = new THREE.Color();
const _sparkUp = new THREE.Vector3(0, 1, 0);
const _sparkDir = new THREE.Vector3();
const _sparkQuat = new THREE.Quaternion();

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
  rotZ: number;
  spinRate: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface DebrisParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  age: number;
  maxAge: number;
}

export interface ApexDriftEngineCallbacks {
  onTelemetry: (telemetry: VehicleTelemetry) => void;
  onScreenStateChange: (state: GameScreenState) => void;
  onSettingsChange: (settings: DrivingSettings) => void;
  onReady: (mapData: ArenaMapData) => void;
  onIntroUpdate?: (intro: IntroUiSnapshot) => void;
}

export class ApexDriftEngine {
  private container: HTMLElement;
  private callbacks: ApexDriftEngineCallbacks;
  private isSoftwareGl: boolean;

  private rendererBundle: RendererBundle | null = null;
  private renderer!: THREE.WebGLRenderer;
  private postProcessing: PostProcessingPipeline | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private activeTimePreset: TimeOfDayPreset = TIME_OF_DAY_PRESETS.dusk;
  private activeQualityPreset: QualityPreset = QUALITY_PRESETS.high;

  private arena!: ArenaBuildResult;
  private activeTrackGeo: GeneratedTrackGeometry | null = null;
  private activeSurfaceSmokeHex = 0xe8eef6;
  private ghostRig: GhostCarRig | null = null;
  private activeGhostRun: StoredGhostRun | null = null;
  private ghostRecorder = new GhostLapRecorder();
  private trackSwitchInFlight = false;
  private carRig!: SculptedCarRig;
  private vehicleWorld!: RapierVehicleWorld;
  private inputHub!: InputHub;
  private audio = new ProceduralDriftAudio();

  // Pooled tyre & engine-bay smoke ring buffer (zero GC)
  private smokePool: SmokeParticle[] = [];
  private smokeMesh!: THREE.InstancedMesh;
  private smokeTexture: THREE.CanvasTexture | null = null;
  private smokeCursor = 0;
  private smokeEmitAccum = 0;
  private engineSmokeAccum = 0;

  // Pooled metallic impact sparks, tumbling carbon/prop debris & persistent map impact scuffs
  private sparkPool: SparkParticle[] = [];
  private sparkMesh!: THREE.InstancedMesh;
  private sparkCursor = 0;

  private debrisPool: DebrisParticle[] = [];
  private debrisMesh!: THREE.InstancedMesh;
  private debrisCursor = 0;

  private scuffMesh!: THREE.InstancedMesh;
  private readonly scuffCapacity = 60;
  private scuffCursor = 0;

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
  private lastTimestamp = 0;
  private physicsAccum = 0;
  private titleOrbitAngle = 0.55;
  private hudEmitAccum = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private currentFov = 56;
  private wasAirborne = false;
  private smoothedVelDir = new THREE.Vector3(0, 0, -1);
  private repairAnimTimer = 0;
  private repairAnimDuration = 1.25;
  private repairSparkAccum = 0;

  // Real-time cinematic intro scene & Web Audio synthesizer
  private introScene: CinematicIntroScene | null = null;
  private introAudio = new CinematicIntroAudio();
  private introMode: IntroMode = 'full';
  private introStartMs = 0;
  private introElapsedSec = 0;
  private introIdleClock = 0;
  private introUiEmitAccum = 0;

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

  public async init(
    initialScreenState: GameScreenState,
    introMode: IntroMode | 'skip' = 'skip'
  ): Promise<void> {
    const useIntro = introMode !== 'skip' && initialScreenState !== 'playing';
    this.introMode = introMode === 'short' ? 'short' : 'full';
    this.screenState = useIntro ? 'intro_loading' : initialScreenState;
    document.body.dataset.state = this.screenState;

    const emitLoadProgress = (progress01: number, label: string) => {
      if (!useIntro) return;
      this.callbacks.onIntroUpdate?.({
        stage: 'loading',
        loadProgress: progress01,
        loadLabel: label,
        mode: this.introMode,
        timeline: null,
      });
    };

    emitLoadProgress(0.06, 'INITIALIZING 3D RENDERER');

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.activeTimePreset = TIME_OF_DAY_PRESETS[this.settings.timeOfDay] ?? TIME_OF_DAY_PRESETS.dusk;
    this.activeQualityPreset = QUALITY_PRESETS[this.settings.graphicsQuality] ?? QUALITY_PRESETS.high;

    const bundle = await createRendererBundle(
      width,
      height,
      this.activeQualityPreset,
      this.activeTimePreset.exposure
    );
    if (this.disposed) {
      bundle.dispose();
      return;
    }
    emitLoadProgress(0.22, 'LOADING CIRCUIT & PHYSICS');
    this.rendererBundle = bundle;
    this.renderer = bundle.renderer;
    this.isSoftwareGl = bundle.isSoftwareGl;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Scene with dynamic Day / Dusk / Night sky reflections & atmospheric fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.activeTimePreset.backgroundHex);
    this.scene.fog = new THREE.FogExp2(
      this.activeTimePreset.fogHex,
      this.activeTimePreset.fogDensity
    );
    this.scene.environment = bundle.envMaps[this.settings.timeOfDay];
    this.scene.environmentIntensity = this.activeTimePreset.envIntensity;

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.15, 1300);

    this.hemiLight = new THREE.HemisphereLight(
      this.activeTimePreset.hemiSkyHex,
      this.activeTimePreset.hemiGroundHex,
      this.activeTimePreset.hemiIntensity
    );
    this.hemiLight.position.set(0, 60, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(
      this.activeTimePreset.keyHex,
      this.activeTimePreset.keyIntensity
    );
    this.keyLight.position.set(...this.activeTimePreset.keyOffset);
    this.keyLight.castShadow = !this.isSoftwareGl && this.activeQualityPreset.shadowsEnabled;
    this.keyLight.shadow.mapSize.set(
      this.activeQualityPreset.shadowMapSize,
      this.activeQualityPreset.shadowMapSize
    );
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 155;
    const d = 28;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(
      this.activeTimePreset.rimHex,
      this.activeTimePreset.rimIntensity
    );
    this.rimLight.position.set(...this.activeTimePreset.rimOffset);
    this.scene.add(this.rimLight);

    // Selective bloom + peripheral speed motion blur post-processing (bypassed on Software GL / Low)
    this.postProcessing = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.camera,
      width,
      height,
      this.isSoftwareGl
    );
    this.postProcessing.applySettings(
      this.activeQualityPreset,
      this.settings.bloomEnabled,
      this.settings.motionBlurEnabled
    );
    this.postProcessing.setTimeOfDay(this.settings.timeOfDay);

    // Build Selected Track (Free Roam Proving Ground or one of 5 Themed Circuits) & Replica Car
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const initialTrackId = this.settings.trackId ?? 'free_roam';
    if (initialTrackId === 'free_roam') {
      this.activeTrackGeo = null;
      this.arena = buildProvingGroundArena(maxAniso);
    } else {
      this.activeTrackGeo = buildTrackGeometry(initialTrackId);
      this.arena = buildThemedCircuitTrack(this.activeTrackGeo, maxAniso);
    }
    this.activeSurfaceSmokeHex = TRACK_CATALOG[initialTrackId].surface.smokeHex;
    this.arena.applyLightingPreset(this.activeTimePreset);
    this.arena.applyQualityLod(this.activeQualityPreset);
    this.scene.add(this.arena.group);

    this.carRig = buildHeroDriftCar(HERO_CAR_SPEC, this.isSoftwareGl, this.settings.carModel);
    this.carRig.applyLightingPreset(this.activeTimePreset);
    this.carRig.applyQualityLod(this.activeQualityPreset);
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

    // Pooled soft volumetric camera-facing tyre & engine-bay smoke cloud billboards
    const smokeCount = 140;
    this.smokeTexture = createSoftSmokeCloudTexture();
    const smokeGeo = new THREE.PlaneGeometry(1.52, 1.52);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.smokeTexture,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.renderOrder = 6;
    _fxColor.setHex(0xe8eef6);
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
        rotZ: Math.random() * Math.PI * 2,
        spinRate: (Math.random() - 0.5) * 2.2,
      });
      _smokeDummy.position.set(0, -50, 0);
      _smokeDummy.scale.setScalar(0.001);
      _smokeDummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _smokeDummy.matrix);
      this.smokeMesh.setColorAt(i, _fxColor);
    }
    this.scene.add(this.smokeMesh);

    // Pooled metallic collision sparks (64 glowing streaks)
    const sparkCount = 64;
    const sparkGeo = new THREE.BoxGeometry(0.045, 0.36, 0.045);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffbe55,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < sparkCount; i++) {
      this.sparkPool.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.35,
      });
      _fxDummy.position.set(0, -50, 0);
      _fxDummy.scale.setScalar(0.001);
      _fxDummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _fxDummy.matrix);
    }
    this.scene.add(this.sparkMesh);

    // Pooled tumbling carbon/vermilion/prop debris shards (36 chunks)
    const debrisCount = 36;
    const debrisGeo = new THREE.BoxGeometry(0.24, 0.055, 0.18);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.25,
    });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisCount);
    this.debrisMesh.frustumCulled = false;
    _fxColor.setHex(0x1b2028);
    for (let i = 0; i < debrisCount; i++) {
      this.debrisPool.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        sx: 1,
        sy: 1,
        sz: 1,
        age: 0,
        maxAge: 1.8,
      });
      _fxDummy.position.set(0, -50, 0);
      _fxDummy.scale.setScalar(0.001);
      _fxDummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _fxDummy.matrix);
      this.debrisMesh.setColorAt(i, _fxColor);
    }
    this.scene.add(this.debrisMesh);

    // Persistent map crash/scrape scuff marks (60 decals)
    const scuffGeo = new THREE.PlaneGeometry(1.5, 0.68);
    scuffGeo.rotateX(-Math.PI / 2);
    const scuffMat = new THREE.MeshBasicMaterial({
      color: 0x0a0c10,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.scuffMesh = new THREE.InstancedMesh(scuffGeo, scuffMat, this.scuffCapacity);
    this.scuffMesh.frustumCulled = false;
    for (let i = 0; i < this.scuffCapacity; i++) {
      _fxDummy.position.set(0, -50, 0);
      _fxDummy.scale.setScalar(0.001);
      _fxDummy.updateMatrix();
      this.scuffMesh.setMatrixAt(i, _fxDummy.matrix);
    }
    this.scene.add(this.scuffMesh);

    // Initialize Rapier Physics World, Vehicle, Surface Physics & Map Props
    this.vehicleWorld = new RapierVehicleWorld(this.arena.mapData, HERO_CAR_SPEC, {
      trackGeo: this.activeTrackGeo,
      trackId: this.settings.trackId,
      sessionMode: this.settings.sessionMode,
    });
    await this.vehicleWorld.init(
      this.arena.walls,
      this.arena.ramps,
      this.arena.overheadBoxes,
      this.arena.destructibleProps
    );

    // Abort cleanly if React unmounted the engine while Rapier WASM was still loading
    if (this.disposed) {
      this.vehicleWorld.dispose();
      return;
    }

    this.applySurfaceFxTint(this.settings.trackId);
    this.setupGhostForActiveTrack();

    this.syncAudioMix();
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

    if (useIntro && this.screenState === 'intro_loading' && this.rendererBundle) {
      this.introScene = new CinematicIntroScene(
        this.renderer,
        this.rendererBundle.envMaps.night,
        this.isSoftwareGl
      );
      await this.introScene.preload(width, height, (p, label) => {
        emitLoadProgress(0.42 + p * 0.58, label);
      });
      if (this.disposed) {
        this.introScene.dispose();
        this.introScene = null;
        return;
      }
      this.screenState = 'intro_prompt';
      document.body.dataset.state = 'intro_prompt';
      this.introScene.updateAndRender(0.18, this.introMode, 0.016, true);
      this.callbacks.onIntroUpdate?.({
        stage: 'press_to_start',
        loadProgress: 1,
        loadLabel: 'READY',
        mode: this.introMode,
        timeline: null,
      });
    } else {
      this.renderFrame();
    }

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

  private renderFrame(): void {
    if (this.postProcessing) {
      this.postProcessing.render();
    } else if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private syncAudioMix(): void {
    this.audio.applyMix({
      audioMuted: Boolean(this.settings.audioMuted),
      musicEnabled: this.settings.musicEnabled,
      masterVolume: this.settings.masterVolume,
      engineVolume: this.settings.engineVolume,
      sfxVolume: this.settings.sfxVolume,
      musicVolume: this.settings.musicVolume,
    });
  }

  private applyTimeOfDayPreset(): void {
    const preset = TIME_OF_DAY_PRESETS[this.settings.timeOfDay] ?? TIME_OF_DAY_PRESETS.dusk;
    this.activeTimePreset = preset;

    if (!this.scene || !this.renderer) return;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(preset.backgroundHex);
    } else {
      this.scene.background = new THREE.Color(preset.backgroundHex);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(preset.fogHex);
      this.scene.fog.density = preset.fogDensity;
    }
    if (this.rendererBundle) {
      this.scene.environment = this.rendererBundle.envMaps[preset.id];
    }
    this.scene.environmentIntensity = preset.envIntensity;
    this.renderer.toneMappingExposure = preset.exposure;

    this.hemiLight.color.setHex(preset.hemiSkyHex);
    this.hemiLight.groundColor.setHex(preset.hemiGroundHex);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.keyLight.color.setHex(preset.keyHex);
    this.keyLight.intensity = preset.keyIntensity;

    this.rimLight.color.setHex(preset.rimHex);
    this.rimLight.intensity = preset.rimIntensity;
    this.rimLight.position.set(...preset.rimOffset);

    this.arena?.applyLightingPreset(preset);
    this.carRig?.applyLightingPreset(preset);
    this.postProcessing?.setTimeOfDay(preset.id);

    if (this.initialized) {
      this.syncCarTransform(0.016);
      this.renderFrame();
    }
  }

  private applyGraphicsQualityPreset(): void {
    const quality = QUALITY_PRESETS[this.settings.graphicsQuality] ?? QUALITY_PRESETS.high;
    this.activeQualityPreset = quality;

    if (!this.renderer) return;
    applyQualityToRenderer(this.renderer, quality, this.isSoftwareGl);

    if (this.keyLight) {
      const shadowsOn = !this.isSoftwareGl && quality.shadowsEnabled;
      this.keyLight.castShadow = shadowsOn;
      if (
        this.keyLight.shadow.mapSize.width !== quality.shadowMapSize ||
        this.keyLight.shadow.mapSize.height !== quality.shadowMapSize
      ) {
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
        this.keyLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      }
    }

    this.arena?.applyQualityLod(quality);
    this.carRig?.applyQualityLod(quality);
    this.postProcessing?.applySettings(
      quality,
      this.settings.bloomEnabled,
      this.settings.motionBlurEnabled
    );

    if (this.initialized) {
      this.syncCarTransform(0.016);
      this.renderFrame();
    }
  }

  private rebuildCarModel(): void {
    if (!this.scene || !this.carRig) return;
    if (this.carRig.modelId === this.settings.carModel) return;

    this.scene.remove(this.carRig.root);
    this.scene.remove(this.carRig.contactShadow);
    this.carRig.dispose();

    this.carRig = buildHeroDriftCar(HERO_CAR_SPEC, this.isSoftwareGl, this.settings.carModel);
    this.carRig.applyLightingPreset(this.activeTimePreset);
    this.carRig.applyQualityLod(this.activeQualityPreset);
    this.scene.add(this.carRig.root);
    this.scene.add(this.carRig.contactShadow);

    if (this.initialized) {
      this.syncCarTransform(0.016);
      this.renderFrame();
    }
  }

  private applySurfaceFxTint(trackId: TrackId): void {
    const surface = TRACK_CATALOG[trackId].surface;
    this.activeSurfaceSmokeHex = surface.smokeHex;
    const skidMat = this.skidMesh?.material as THREE.MeshBasicMaterial | undefined;
    if (skidMat) {
      skidMat.color.setHex(surface.skidMarkHex);
      skidMat.opacity = surface.skidMarkOpacity;
    }
  }

  private setupGhostForActiveTrack(): void {
    this.ghostRecorder.reset();
    if (this.ghostRig) {
      this.scene.remove(this.ghostRig.root);
      this.ghostRig.dispose();
      this.ghostRig = null;
    }
    this.activeGhostRun = null;

    if (!this.activeTrackGeo) {
      if (this.vehicleWorld) {
        this.vehicleWorld.telemetry.ghostActive = false;
        this.vehicleWorld.telemetry.ghostDeltaSec = null;
        this.vehicleWorld.telemetry.ghostPosX = null;
        this.vehicleWorld.telemetry.ghostPosZ = null;
      }
      return;
    }

    const trackId = this.activeTrackGeo.definition.id;
    const saved = loadSavedGhost(trackId);
    if (saved && !saved.isParGhost) {
      this.activeGhostRun = saved;
      this.vehicleWorld.setInitialBestLap(saved.lapTimeSec);
    } else {
      this.activeGhostRun = createParGhostRun(this.activeTrackGeo, this.settings.carModel);
      this.vehicleWorld.setInitialBestLap(null);
    }

    const ghostModel = this.activeGhostRun.carModel ?? this.settings.carModel;
    this.ghostRig = buildGhostCarRig(ghostModel, this.isSoftwareGl);
    this.ghostRig.setVisible(false);
    this.scene.add(this.ghostRig.root);
  }

  public async switchTrack(
    trackId: TrackId,
    nextSessionMode?: SessionMode,
    autoApplyTimeOfDay = true
  ): Promise<void> {
    if (this.disposed || !this.initialized || this.trackSwitchInFlight) return;
    this.trackSwitchInFlight = true;
    try {
      const resolvedMode: SessionMode =
        trackId === 'free_roam'
          ? 'free_roam'
          : nextSessionMode && nextSessionMode !== 'free_roam'
            ? nextSessionMode
            : this.settings.sessionMode === 'time_trial'
              ? 'time_trial'
              : 'drift';

      const recommendedTod = TRACK_CATALOG[trackId].recommendedTimeOfDay;
      const nextTod = autoApplyTimeOfDay ? recommendedTod : this.settings.timeOfDay;
      const todChanged = nextTod !== this.settings.timeOfDay;

      this.settings = {
        ...this.settings,
        trackId,
        sessionMode: resolvedMode,
        timeOfDay: nextTod,
      };

      // 1. Build new track geometry & Rapier physics world BEFORE disposing old world (zero null-pointer window!)
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const nextTrackGeo = trackId === 'free_roam' ? null : buildTrackGeometry(trackId);
      const nextArena =
        nextTrackGeo === null
          ? buildProvingGroundArena(maxAniso)
          : buildThemedCircuitTrack(nextTrackGeo, maxAniso);

      const nextVehicleWorld = new RapierVehicleWorld(nextArena.mapData, HERO_CAR_SPEC, {
        trackGeo: nextTrackGeo,
        trackId,
        sessionMode: resolvedMode,
      });
      await nextVehicleWorld.init(
        nextArena.walls,
        nextArena.ramps,
        nextArena.overheadBoxes,
        nextArena.destructibleProps
      );
      if (this.disposed) {
        nextVehicleWorld.dispose();
        nextArena.dispose();
        return;
      }

      // 2. Atomically swap scene track & Rapier world, then dispose previous instances cleanly
      const prevArena = this.arena;
      const prevWorld = this.vehicleWorld;
      this.activeTrackGeo = nextTrackGeo;
      this.arena = nextArena;
      this.vehicleWorld = nextVehicleWorld;

      if (prevArena) {
        this.scene.remove(prevArena.group);
        prevArena.dispose();
      }
      prevWorld?.dispose();

      this.scene.add(this.arena.group);
      if (todChanged) {
        this.applyTimeOfDayPreset();
      } else {
        this.arena.applyLightingPreset(this.activeTimePreset);
      }
      this.arena.applyQualityLod(this.activeQualityPreset);

      this.applySurfaceFxTint(trackId);
      this.setupGhostForActiveTrack();
      this.clearSmoke();
      this.clearSkidMarks();
      this.clearDamageFx(true);
      this.hitstopTimer = 0;
      this.cameraTrauma = 0;
      this.syncCarTransform(0.016);
      this.snapCameraForCurrentState();
      this.renderFrame();

      this.callbacks.onReady(this.arena.mapData);
      this.callbacks.onSettingsChange(this.settings);
      this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
    } finally {
      this.trackSwitchInFlight = false;
    }
  }

  private handleResize(): void {
    if (this.disposed || !this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.postProcessing?.resize(width, height);
    this.introScene?.resize(width, height);
  }

  public startIntroPlayback(): void {
    if (this.disposed || !this.introScene) return;
    this.audio.unlock();
    this.introAudio.unlock(Boolean(this.settings.audioMuted));
    this.introAudio.reset();
    this.introScene.resetSimulation();
    this.introStartMs = performance.now();
    this.introElapsedSec = 0;
    this.introUiEmitAccum = 0;
    this.screenState = 'intro_playing';
    document.body.dataset.state = 'intro_playing';
    this.inputHub?.setEnabled(false);

    const tl = this.introScene.updateAndRender(0, this.introMode, 0.016, true);
    this.callbacks.onScreenStateChange('intro_playing');
    this.callbacks.onIntroUpdate?.({
      stage: 'playing',
      loadProgress: 1,
      loadLabel: 'PLAYING',
      mode: this.introMode,
      timeline: tl,
    });
  }

  public skipIntro(): void {
    if (this.disposed) return;
    if (
      this.screenState !== 'intro_playing' &&
      this.screenState !== 'intro_prompt' &&
      this.screenState !== 'intro_loading'
    ) {
      return;
    }
    markFullIntroSeen();
    this.introAudio.fadeOutAndStop(0.22);
    this.screenState = 'title';
    document.body.dataset.state = 'title';
    this.inputHub?.setEnabled(false);
    this.snapCameraForCurrentState();
    this.syncCarTransform(0.016);
    this.renderFrame();
    this.callbacks.onScreenStateChange('title');
  }

  public async replayIntro(mode: IntroMode = 'full'): Promise<void> {
    if (this.disposed || !this.initialized || !this.rendererBundle) return;
    this.introMode = mode;
    if (!this.introScene) {
      const width = Math.max(1, this.container.clientWidth || window.innerWidth);
      const height = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.screenState = 'intro_loading';
      document.body.dataset.state = 'intro_loading';
      this.callbacks.onScreenStateChange('intro_loading');
      this.introScene = new CinematicIntroScene(
        this.renderer,
        this.rendererBundle.envMaps.night,
        this.isSoftwareGl
      );
      await this.introScene.preload(width, height, (p, label) => {
        this.callbacks.onIntroUpdate?.({
          stage: 'loading',
          loadProgress: p,
          loadLabel: label,
          mode,
          timeline: null,
        });
      });
      if (this.disposed) return;
    }
    this.startIntroPlayback();
  }

  private snapCameraForCurrentState(): void {
    this.vehicleWorld.getChassisPose(_carPos, _carQuat);
    _carForward.set(0, 0, -1).applyQuaternion(_carQuat).normalize();
    _carRight.set(1, 0, 0).applyQuaternion(_carQuat).normalize();
    if (this.screenState === 'title') {
      this.titleOrbitAngle = -0.82;
      const dist = 5.9;
      const cosA = Math.cos(this.titleOrbitAngle);
      const sinA = Math.sin(this.titleOrbitAngle);
      this.camera.position.set(
        _carPos.x + _carRight.x * (cosA * dist) + _carForward.x * (-sinA * dist),
        _carPos.y + 1.28,
        _carPos.z + _carRight.z * (cosA * dist) + _carForward.z * (-sinA * dist)
      );
      _currentLookAt.set(
        _carPos.x - _carRight.x * 1.15,
        _carPos.y + 0.45,
        _carPos.z - _carRight.z * 1.15
      );
      this.camera.lookAt(_currentLookAt);
    } else {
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
    this.renderFrame();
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
    this.renderFrame();
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public resetCarPosition(): void {
    if (this.disposed || !this.initialized) return;
    this.vehicleWorld.resetCar(true);
    this.ghostRecorder.reset();
    this.clearSmoke();
    this.resetSkidTrackers();
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();
    this.renderFrame();
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public repairCar(): void {
    if (this.disposed || !this.initialized) return;
    if (this.repairAnimTimer > 0) return;

    const prevDamage = { ...this.vehicleWorld.telemetry.damage };
    const wasDamaged = prevDamage.overall > 0.005;

    // Repair physics & chassis state immediately in-place so player keeps full drift momentum!
    this.vehicleWorld.repairCar();
    this.repairAnimDuration = wasDamaged ? 1.3 : 0.85;
    this.repairAnimTimer = this.repairAnimDuration;
    this.repairSparkAccum = 0;
    this.vehicleWorld.telemetry.repairProgress = 0.01;
    this.vehicleWorld.telemetry.drift.bonusCalloutText = wasDamaged
      ? 'PIT REPAIR · RESTORING CHASSIS'
      : 'PIT DIAGNOSTIC · CHASSIS 100%';
    this.vehicleWorld.telemetry.drift.bonusCalloutTimerSec = this.repairAnimDuration + 0.55;

    this.carRig.triggerRepairAnimation(prevDamage, this.repairAnimDuration);
    this.audio.unlock();
    this.audio.triggerRepairSound();
    this.syncCarTransform(0.016);
    this.renderFrame();
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public restartSession(): void {
    if (this.disposed || !this.initialized) return;
    this.vehicleWorld.resetCar(false);
    this.vehicleWorld.resetMapProps(this.arena.syncDestructibleProp);
    this.arena.flushDestructibleProps();
    this.ghostRecorder.reset();
    if (this.activeGhostRun && !this.activeGhostRun.isParGhost) {
      this.vehicleWorld.setInitialBestLap(this.activeGhostRun.lapTimeSec);
    }
    this.clearSmoke();
    this.clearSkidMarks();
    this.clearDamageFx(true);
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.screenState = 'playing';
    document.body.dataset.state = 'playing';
    this.inputHub.clearAll();
    this.inputHub.setEnabled(true);
    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();
    this.renderFrame();
    this.callbacks.onScreenStateChange('playing');
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public returnToTitle(): void {
    if (this.disposed || !this.initialized) return;
    this.vehicleWorld.resetCar(false, 'arena');
    this.vehicleWorld.resetMapProps(this.arena.syncDestructibleProp);
    this.arena.flushDestructibleProps();
    this.ghostRecorder.reset();
    this.ghostRig?.setVisible(false);
    this.clearSmoke();
    this.clearSkidMarks();
    this.clearDamageFx(true);
    this.screenState = 'title';
    document.body.dataset.state = 'title';
    this.inputHub.setEnabled(false);
    this.syncCarTransform(0.016);
    this.snapCameraForCurrentState();
    this.renderFrame();
    this.callbacks.onScreenStateChange('title');
    this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
  }

  public updateSettings(partial: Partial<DrivingSettings>): void {
    const prev = this.settings;

    if (partial.trackId !== undefined && partial.trackId !== prev.trackId) {
      void this.switchTrack(partial.trackId, partial.sessionMode, true);
      return;
    }

    this.settings = { ...this.settings, ...partial };
    if (this.settings.trackId === 'free_roam') {
      this.settings.sessionMode = 'free_roam';
    } else if (this.settings.sessionMode === 'free_roam') {
      this.settings.sessionMode = 'drift';
    }

    if (partial.sessionMode !== undefined && partial.sessionMode !== prev.sessionMode) {
      this.vehicleWorld?.setSessionMode(this.settings.sessionMode);
      this.ghostRecorder.reset();
      if (this.vehicleWorld) {
        this.callbacks.onTelemetry(this.vehicleWorld.telemetry);
      }
    }

    if (partial.ghostEnabled !== undefined && !partial.ghostEnabled) {
      this.ghostRig?.setVisible(false);
    }

    if (
      partial.audioMuted !== undefined ||
      partial.musicEnabled !== undefined ||
      partial.masterVolume !== undefined ||
      partial.engineVolume !== undefined ||
      partial.sfxVolume !== undefined ||
      partial.musicVolume !== undefined
    ) {
      this.syncAudioMix();
    }

    if (partial.timeOfDay !== undefined && partial.timeOfDay !== prev.timeOfDay) {
      this.applyTimeOfDayPreset();
    }

    if (
      (partial.graphicsQuality !== undefined && partial.graphicsQuality !== prev.graphicsQuality) ||
      (partial.bloomEnabled !== undefined && partial.bloomEnabled !== prev.bloomEnabled) ||
      (partial.motionBlurEnabled !== undefined && partial.motionBlurEnabled !== prev.motionBlurEnabled)
    ) {
      this.applyGraphicsQualityPreset();
    }

    if (partial.carModel !== undefined && partial.carModel !== prev.carModel) {
      this.rebuildCarModel();
    }

    this.callbacks.onSettingsChange(this.settings);
  }

  public cycleCameraMode(): void {
    const order: DrivingSettings['cameraMode'][] = ['drift', 'chase', 'hood', 'orbit'];
    const nextIdx = (order.indexOf(this.settings.cameraMode) + 1) % order.length;
    this.updateSettings({ cameraMode: order[nextIdx] });
  }

  public cycleTimeOfDay(): void {
    this.updateSettings({ timeOfDay: nextTimeOfDay(this.settings.timeOfDay) });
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

  private clearDamageFx(clearScuffs: boolean): void {
    for (let i = 0; i < this.sparkPool.length; i++) {
      this.sparkPool[i].active = false;
      _fxDummy.position.set(0, -50, 0);
      _fxDummy.scale.setScalar(0.001);
      _fxDummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _fxDummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.debrisPool.length; i++) {
      this.debrisPool[i].active = false;
      _fxDummy.position.set(0, -50, 0);
      _fxDummy.scale.setScalar(0.001);
      _fxDummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _fxDummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    if (clearScuffs) {
      for (let i = 0; i < this.scuffCapacity; i++) {
        _fxDummy.position.set(0, -50, 0);
        _fxDummy.scale.setScalar(0.001);
        _fxDummy.updateMatrix();
        this.scuffMesh.setMatrixAt(i, _fxDummy.matrix);
      }
      this.scuffMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private emitCollisionSparks(x: number, y: number, z: number, strength: number): void {
    const count = Math.round(12 + strength * 24);
    for (let i = 0; i < count; i++) {
      const p = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkPool.length;
      const angle = Math.random() * Math.PI * 2;
      const speed = 4.5 + Math.random() * (6.5 + strength * 9.5);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.35;
      p.y = Math.max(0.2, y + (Math.random() - 0.5) * 0.28);
      p.z = z + (Math.random() - 0.5) * 0.35;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.6 + Math.random() * (4.5 + strength * 3.8);
      p.vz = Math.sin(angle) * speed;
      p.age = 0;
      p.maxAge = 0.22 + Math.random() * 0.3;
    }
  }

  private emitDebrisBurst(
    x: number,
    y: number,
    z: number,
    strength: number,
    count: number,
    primaryHex: number,
    largePart = false
  ): void {
    for (let i = 0; i < count; i++) {
      const idx = this.debrisCursor;
      const p = this.debrisPool[idx];
      this.debrisCursor = (this.debrisCursor + 1) % this.debrisPool.length;
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.4 + Math.random() * (4.5 + strength * 6.0);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.45;
      p.y = Math.max(0.25, y + (Math.random() - 0.5) * 0.3);
      p.z = z + (Math.random() - 0.5) * 0.45;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.2 + Math.random() * (3.8 + strength * 3.2);
      p.vz = Math.sin(angle) * speed;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.rz = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * 14;
      p.vry = (Math.random() - 0.5) * 14;
      p.vrz = (Math.random() - 0.5) * 14;
      if (largePart && i === 0) {
        p.sx = 3.2;
        p.sy = 1.4;
        p.sz = 2.2;
      } else {
        p.sx = 0.65 + Math.random() * 1.1;
        p.sy = 0.6 + Math.random() * 0.9;
        p.sz = 0.65 + Math.random() * 1.1;
      }
      p.age = 0;
      p.maxAge = 1.35 + Math.random() * 0.95;

      const shadeHex = i % 3 === 0 ? 0xff3b30 : i % 2 === 0 ? primaryHex : 0x161a22;
      _fxColor.setHex(shadeHex);
      this.debrisMesh.setColorAt(idx, _fxColor);
    }
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  private stampMapImpactScuff(x: number, z: number, headingRad: number, strength: number): void {
    const scale = 0.75 + strength * 0.95;
    _fxDummy.position.set(x, 0.036, z);
    _fxDummy.rotation.set(0, headingRad + (Math.random() - 0.5) * 0.4, 0);
    _fxDummy.scale.set(scale, 1, scale * (0.9 + Math.random() * 0.45));
    _fxDummy.updateMatrix();
    this.scuffMesh.setMatrixAt(this.scuffCursor, _fxDummy.matrix);
    this.scuffCursor = (this.scuffCursor + 1) % this.scuffCapacity;
    this.scuffMesh.instanceMatrix.needsUpdate = true;
  }

  private updateDamageFx(dt: number): void {
    let sparksChanged = false;
    for (let i = 0; i < this.sparkPool.length; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;
      sparksChanged = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _fxDummy.position.set(0, -50, 0);
        _fxDummy.scale.setScalar(0.001);
        _fxDummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _fxDummy.matrix);
        continue;
      }
      p.vy -= 14.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.45;
        p.vx *= 0.78;
        p.vz *= 0.78;
      }

      const life = 1 - p.age / p.maxAge;
      const spd = Math.hypot(p.vx, p.vy, p.vz) || 1;
      _sparkDir.set(p.vx / spd, p.vy / spd, p.vz / spd);
      _sparkQuat.setFromUnitVectors(_sparkUp, _sparkDir);

      _fxDummy.position.set(p.x, p.y, p.z);
      _fxDummy.quaternion.copy(_sparkQuat);
      _fxDummy.scale.set(life, Math.max(0.25, life * (0.65 + spd * 0.1)), life);
      _fxDummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _fxDummy.matrix);
    }
    if (sparksChanged) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    }

    let debrisChanged = false;
    for (let i = 0; i < this.debrisPool.length; i++) {
      const p = this.debrisPool[i];
      if (!p.active) continue;
      debrisChanged = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _fxDummy.position.set(0, -50, 0);
        _fxDummy.scale.setScalar(0.001);
        _fxDummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, _fxDummy.matrix);
        continue;
      }
      p.vy -= 14.0 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.32;
        p.vx *= 0.68;
        p.vz *= 0.68;
        p.vrx *= 0.7;
        p.vry *= 0.7;
        p.vrz *= 0.7;
      }

      const fade = p.age > p.maxAge * 0.75 ? 1 - (p.age - p.maxAge * 0.75) / (p.maxAge * 0.25) : 1;
      _fxDummy.position.set(p.x, p.y, p.z);
      _fxDummy.rotation.set(p.rx, p.ry, p.rz);
      _fxDummy.scale.set(p.sx * fade, p.sy * fade, p.sz * fade);
      _fxDummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _fxDummy.matrix);
    }
    if (debrisChanged) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }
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

        const widthScale = 1.0 + Math.min(0.32, Math.abs(tel.slipAngleDeg) / 95);
        _skidDummy.position.set(mx, 0.034, mz);
        _skidDummy.rotation.set(0, rotY, 0);
        _skidDummy.scale.set(widthScale, 1.0, dist + 0.14);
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
      Math.max(0, (Math.abs(tel.slipAngleDeg) - 8) / 26) +
      (tel.handbrake && tel.speedKmh > 12 ? 0.9 : 0) +
      (tel.clutchKickActive ? 0.72 : 0);

    const smokeCap = Math.min(this.smokePool.length, this.activeQualityPreset.smokePoolLimit);
    let colorUpdated = false;
    if (slipIntensity > 0.12 && tel.speedKmh > 12) {
      const rateScale = smokeCap / this.smokePool.length;
      this.smokeEmitAccum += dt * Math.min(62, 22 + slipIntensity * 34) * rateScale;
      while (this.smokeEmitAccum >= 1) {
        this.smokeEmitAccum -= 1;
        const rearWheel = tel.wheels[this.smokeCursor % 2 === 0 ? 2 : 3];
        if (!rearWheel.grounded) continue;
        const idx = this.smokeCursor % smokeCap;
        const p = this.smokePool[idx];
        this.smokeCursor = (idx + 1) % smokeCap;
        p.active = true;
        p.x = rearWheel.worldX + (Math.random() - 0.5) * 0.28;
        p.y = 0.24;
        p.z = rearWheel.worldZ + (Math.random() - 0.5) * 0.28;
        p.vx = tel.velX * 0.14 + (Math.random() - 0.5) * 1.6;
        p.vy = 0.75 + Math.random() * 0.95;
        p.vz = tel.velZ * 0.14 + (Math.random() - 0.5) * 1.6;
        p.age = 0;
        p.maxAge = 0.72 + Math.random() * 0.48;
        p.baseScale = 0.56 + Math.min(0.95, slipIntensity * 0.56);
        p.rotZ = Math.random() * Math.PI * 2;
        p.spinRate = (Math.random() - 0.5) * 2.4;

        // Biome surface & time-of-day volumetric drift smoke / dust / snow powder tinting
        const brakingNow = tel.brake > 0.08 || tel.handbrake;
        _fxColor.setHex(this.activeSurfaceSmokeHex);
        if (this.settings.timeOfDay === 'dusk') {
          _fxColor.lerp(new THREE.Color(brakingNow ? 0xf0c0ba : 0xeadcd4), 0.35);
        } else if (this.settings.timeOfDay === 'night') {
          _fxColor.lerp(new THREE.Color(brakingNow ? 0xc97b84 : 0x8ea2c2), 0.45);
        }
        this.smokeMesh.setColorAt(idx, _fxColor);
        colorUpdated = true;
      }
    }

    // Dark engine-bay smoke wisps when front chassis/radiator is heavily crumpled
    if (tel.damage.front > 0.45) {
      const severity = Math.min(1, (tel.damage.front - 0.45) / 0.55);
      this.engineSmokeAccum += dt * (4.5 + severity * 10);
      if (this.engineSmokeAccum >= 1) {
        this.engineSmokeAccum -= 1;
        this.vehicleWorld.getChassisPose(_carPos, _carQuat);
        _carForward.set(0, 0, -1).applyQuaternion(_carQuat).normalize();
        const idx = this.smokeCursor % smokeCap;
        const p = this.smokePool[idx];
        this.smokeCursor = (idx + 1) % smokeCap;
        p.active = true;
        p.x = _carPos.x + _carForward.x * 1.45 + (Math.random() - 0.5) * 0.35;
        p.y = _carPos.y + 0.65;
        p.z = _carPos.z + _carForward.z * 1.45 + (Math.random() - 0.5) * 0.35;
        p.vx = tel.velX * 0.22 + (Math.random() - 0.5) * 0.7;
        p.vy = 1.4 + Math.random() * 0.9;
        p.vz = tel.velZ * 0.22 + (Math.random() - 0.5) * 0.7;
        p.age = 0;
        p.maxAge = 0.7 + Math.random() * 0.35;
        p.baseScale = 0.42 + severity * 0.36;
        p.rotZ = Math.random() * Math.PI * 2;
        p.spinRate = (Math.random() - 0.5) * 2.6;
        _fxColor.setHex(0x282d36);
        this.smokeMesh.setColorAt(idx, _fxColor);
        colorUpdated = true;
      }
    }
    if (colorUpdated && this.smokeMesh.instanceColor) {
      this.smokeMesh.instanceColor.needsUpdate = true;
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
      // Gentle air drag on rising smoke clouds
      const drag = Math.exp(-1.8 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const life = p.age / p.maxAge;
      // Smooth billow-out then clean dissolve shrink at tail end
      const fadeCurve = life < 0.72 ? 1.0 : 1.0 - (life - 0.72) / 0.28;
      const scale = p.baseScale * (0.55 + life * 2.15) * Math.max(0.02, fadeCurve);

      _smokeDummy.position.set(p.x, p.y, p.z);
      _smokeSpinQuat.setFromAxisAngle(_smokeAxisZ, p.rotZ + p.age * p.spinRate);
      _smokeDummy.quaternion.copy(this.camera.quaternion).multiply(_smokeSpinQuat);
      _smokeDummy.scale.setScalar(Math.max(0.01, scale));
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

    // Keep active Day/Dusk/Night key shadow frustum locked onto the player's car
    const [kx, ky, kz] = this.activeTimePreset.keyOffset;
    this.keyLight.position.set(_carPos.x + kx, ky, _carPos.z + kz);
    this.keyLight.target.position.set(_carPos.x, 0, _carPos.z);
  }

  private updateGhostPlayback(dt: number): void {
    const tel = this.vehicleWorld.telemetry;
    const shouldShowGhost =
      this.activeTrackGeo !== null &&
      this.activeGhostRun !== null &&
      this.ghostRig !== null &&
      this.settings.ghostEnabled &&
      (this.settings.sessionMode === 'time_trial' || !this.activeGhostRun.isParGhost);

    if (!shouldShowGhost || !this.activeTrackGeo || !this.activeGhostRun || !this.ghostRig) {
      this.ghostRig?.setVisible(false);
      tel.ghostActive = false;
      tel.ghostDeltaSec = null;
      tel.ghostPosX = null;
      tel.ghostPosZ = null;
      return;
    }

    const lapDuration = Math.max(1, this.activeGhostRun.lapTimeSec);
    const sampleTime =
      tel.currentLapSec > 0 ? tel.currentLapSec % lapDuration : 0;
    const pose = sampleGhostFrame(this.activeGhostRun.frames, sampleTime);
    this.ghostRig.updatePose(pose, dt);

    tel.ghostActive = pose.active;
    tel.ghostIsPar = this.activeGhostRun.isParGhost;
    tel.ghostPosX = pose.active ? pose.x : null;
    tel.ghostPosZ = pose.active ? pose.z : null;
    tel.ghostHeadingRad = pose.yaw;
    tel.ghostDeltaSec =
      tel.currentLapSec >= 0.5
        ? computeGhostTimeDeltaSec(
            this.activeTrackGeo,
            tel.posX,
            tel.posZ,
            this.activeGhostRun,
            sampleTime
          )
        : null;
  }

  private updateCamera(dt: number): void {
    this.vehicleWorld.getChassisPose(_carPos, _carQuat);
    _carForward.set(0, 0, -1).applyQuaternion(_carQuat).normalize();
    _carRight.set(1, 0, 0).applyQuaternion(_carQuat).normalize();

    if (this.screenState === 'title') {
      this.titleOrbitAngle += dt * 0.18;
      const dist = 5.9;
      const cosA = Math.cos(this.titleOrbitAngle);
      const sinA = Math.sin(this.titleOrbitAngle);
      _desiredCamPos.set(
        _carPos.x + _carRight.x * (cosA * dist) + _carForward.x * (-sinA * dist),
        _carPos.y + 1.28,
        _carPos.z + _carRight.z * (cosA * dist) + _carForward.z * (-sinA * dist)
      );
      _desiredLookAt.set(
        _carPos.x - _carRight.x * 1.15,
        _carPos.y + 0.45,
        _carPos.z - _carRight.z * 1.15
      );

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

    let targetFov = 56 + Math.min(12, tel.speedKmh * 0.105);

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
        _carPos.x - _carForward.x * 6.2,
        _carPos.y + 2.22,
        _carPos.z - _carForward.z * 6.2
      );
      _desiredLookAt.set(
        _carPos.x + _carForward.x * 5.2,
        _carPos.y + 0.82,
        _carPos.z + _carForward.z * 5.2
      );
      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-9.0 * dt));
      _currentLookAt.lerp(_desiredLookAt, 1 - Math.exp(-13 * dt));
    } else if (this.settings.cameraMode === 'orbit') {
      _desiredCamPos.set(
        _carPos.x - this.smoothedVelDir.x * 9.0,
        _carPos.y + 4.3,
        _carPos.z - this.smoothedVelDir.z * 9.0
      );
      _desiredLookAt.set(_carPos.x, _carPos.y + 0.7, _carPos.z);
      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-6.0 * dt));
      _currentLookAt.lerp(_desiredLookAt, 1 - Math.exp(-10 * dt));
    } else {
      const driftWeight = THREE.MathUtils.clamp((tel.speedKmh - 12) / 34, 0, 0.78);
      const camDirX = THREE.MathUtils.lerp(_carForward.x, this.smoothedVelDir.x, driftWeight);
      const camDirZ = THREE.MathUtils.lerp(_carForward.z, this.smoothedVelDir.z, driftWeight);
      const dirLen = Math.hypot(camDirX, camDirZ) || 1;
      const nx = camDirX / dirLen;
      const nz = camDirZ / dirLen;

      // Subtle cinematic side-profile swing during deep slides so the smoking widebody stance shines
      const sideSwing = THREE.MathUtils.clamp(tel.slipAngleDeg / 45, -1, 1) * 0.72;
      const chaseDist = 6.18 + Math.min(0.45, Math.abs(tel.slipAngleDeg) * 0.01);
      _desiredCamPos.set(
        _carPos.x - nx * chaseDist - _carRight.x * sideSwing,
        _carPos.y + 2.18,
        _carPos.z - nz * chaseDist - _carRight.z * sideSwing
      );
      _desiredLookAt.set(
        _carPos.x + _carForward.x * 3.2 + nx * 2.8,
        _carPos.y + 0.84,
        _carPos.z + _carForward.z * 3.2 + nz * 2.8
      );

      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-8.8 * dt));
      _currentLookAt.lerp(_desiredLookAt, 1 - Math.exp(-13.0 * dt));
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
    if (this.trackSwitchInFlight) {
      this.lastTimestamp = performance.now();
      this.scheduleNextFrame();
      return;
    }

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);
    const simBudget = this.isSoftwareGl ? Math.min(rawDt, 0.2) : dt;

    // Dedicated real-time cinematic intro loop (zero physics overhead during intro!)
    if (this.screenState === 'intro_loading') {
      this.scheduleNextFrame();
      return;
    }
    if (this.screenState === 'intro_prompt' && this.introScene) {
      this.introIdleClock += simBudget;
      const idleStoryT = 0.35 + Math.sin(this.introIdleClock * 0.9) * 0.12;
      this.introScene.updateAndRender(idleStoryT, 'full', simBudget, true);
      this.scheduleNextFrame();
      return;
    }
    if (this.screenState === 'intro_playing' && this.introScene) {
      const prevElapsed = this.introElapsedSec;
      this.introElapsedSec = Math.max(0, (now - this.introStartMs) / 1000);
      const introStepDt = Math.min(0.18, Math.max(0.016, this.introElapsedSec - prevElapsed));
      const tl = this.introScene.updateAndRender(
        this.introElapsedSec,
        this.introMode,
        introStepDt,
        true
      );
      this.introAudio.update(tl, introStepDt);

      this.introUiEmitAccum += introStepDt;
      // High-rate UI updates during 6.5-8.0s logo punch-out & metallic sweep for silky 60fps animation
      const emitInterval = tl.storyTime >= 6.35 ? 0.014 : 0.08;
      if (this.introUiEmitAccum >= emitInterval || tl.finished) {
        this.introUiEmitAccum = 0;
        this.callbacks.onIntroUpdate?.({
          stage: 'playing',
          loadProgress: 1,
          loadLabel: 'PLAYING',
          mode: this.introMode,
          timeline: tl,
        });
      }

      if (tl.finished) {
        this.skipIntro();
      }
      this.scheduleNextFrame();
      return;
    }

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
      if (input.timeOfDayJustPressed) {
        this.cycleTimeOfDay();
      }
      if (input.repairJustPressed) {
        this.repairCar();
      }
      if (input.resetJustPressed) {
        this.vehicleWorld.resetCar(true);
        this.ghostRecorder.reset();
        this.clearSmoke();
        this.resetSkidTrackers();
      }

      if (this.repairAnimTimer > 0) {
        this.repairAnimTimer = Math.max(0, this.repairAnimTimer - simBudget);
        const progress =
          this.repairAnimTimer > 0
            ? Math.min(1, 1 - this.repairAnimTimer / this.repairAnimDuration)
            : 0;
        this.vehicleWorld.telemetry.repairProgress = progress;

        // Emit crisp pit-welding sparks along both sides of the moving laser scan ring!
        if (this.repairAnimTimer > 0) {
          this.repairSparkAccum += simBudget * 26;
          if (this.repairSparkAccum >= 1) {
            this.repairSparkAccum -= 1;
            this.vehicleWorld.getChassisPose(_carPos, _carQuat);
            _carForward.set(0, 0, -1).applyQuaternion(_carQuat).normalize();
            _carRight.set(1, 0, 0).applyQuaternion(_carQuat).normalize();
            const scanLocalZ = -2.25 + progress * 4.5;
            for (const side of [-1, 1]) {
              const sx = _carPos.x - _carForward.x * scanLocalZ + _carRight.x * (side * 0.96);
              const sy = _carPos.y + 0.28 + Math.random() * 0.42;
              const sz = _carPos.z - _carForward.z * scanLocalZ + _carRight.z * (side * 0.96);
              this.emitCollisionSparks(sx, sy, sz, 0.24);
            }
          }
        } else {
          this.vehicleWorld.telemetry.drift.bonusCalloutText = 'CHASSIS RESTORED · 100%';
          this.vehicleWorld.telemetry.drift.bonusCalloutTimerSec = 1.25;
        }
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

          // Record 15 Hz Time Trial Ghost frames & persist PB on valid lap completion
          if (this.activeTrackGeo) {
            const tel = this.vehicleWorld.telemetry;
            if (tel.currentLapSec > 0) {
              this.vehicleWorld.getChassisPose(_carPos, _carQuat);
              const euler = new THREE.Euler().setFromQuaternion(_carQuat, 'YXZ');
              this.ghostRecorder.recordStep(tel.currentLapSec, fixedStep, {
                x: _carPos.x,
                y: _carPos.y,
                z: _carPos.z,
                yaw: euler.y,
                pitch: euler.x,
                roll: euler.z,
                steer: tel.assistedSteerRad,
                speedMps: tel.speedMps,
              });
            }
            if (this.vehicleWorld.lapJustCompleted) {
              if (
                this.vehicleWorld.lapJustCompletedIsBest &&
                tel.lastLapSec !== null &&
                this.ghostRecorder.getFrameCount() >= 15
              ) {
                const newBest = this.ghostRecorder.finalizeRun(
                  this.settings.trackId,
                  this.settings.carModel,
                  tel.lastLapSec
                );
                saveBestGhost(newBest);
                this.activeGhostRun = newBest;
                if (this.ghostRig && this.ghostRig.modelId !== newBest.carModel) {
                  this.scene.remove(this.ghostRig.root);
                  this.ghostRig.dispose();
                  this.ghostRig = buildGhostCarRig(newBest.carModel, this.isSoftwareGl);
                  this.scene.add(this.ghostRig.root);
                }
                tel.drift.bonusCalloutText = 'NEW PERSONAL BEST · GHOST SAVED';
                tel.drift.bonusCalloutTimerSec = 2.6;
              } else {
                tel.drift.bonusCalloutText = `LAP ${tel.lapCount} COMPLETE`;
                tel.drift.bonusCalloutTimerSec = 1.8;
              }
              this.ghostRecorder.reset();
            }
          }

          const propEv = this.vehicleWorld.lastPropSmashEvent;
          if (propEv) {
            this.audio.triggerPropSmash(propEv.kind, propEv.speedRatio);
            const propColor =
              propEv.kind === 'tyre_stack'
                ? 0x181a20
                : propEv.kind === 'barrel'
                  ? 0xe8ebf2
                  : 0xff5a2a;
            this.emitDebrisBurst(propEv.x, propEv.y, propEv.z, propEv.speedRatio * 0.65, 5, propColor, false);
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.08 * propEv.speedRatio);
          }

          const impactStr = this.vehicleWorld.telemetry.wallImpactStrength;
          if (impactStr >= 0.25) {
            const dmg = this.vehicleWorld.telemetry.damage;
            const dmgRes = this.vehicleWorld.lastDamageResult;
            this.cameraTrauma = Math.min(1, this.cameraTrauma + impactStr * 0.92);
            this.audio.triggerImpact(impactStr);
            this.emitCollisionSparks(dmg.lastHitWorldX, dmg.lastHitWorldY, dmg.lastHitWorldZ, impactStr);
            const detachedAero = Boolean(
              dmgRes?.wingJustDetached || dmgRes?.splitterJustDetached
            );
            this.emitDebrisBurst(
              dmg.lastHitWorldX,
              dmg.lastHitWorldY,
              dmg.lastHitWorldZ,
              impactStr,
              Math.round(5 + impactStr * 9),
              0xe8ecf3,
              detachedAero
            );
            this.stampMapImpactScuff(
              dmg.lastHitWorldX,
              dmg.lastHitWorldZ,
              this.vehicleWorld.telemetry.headingRad,
              impactStr
            );
            if (impactStr > 0.35) {
              this.hitstopTimer = 0.04;
              break;
            }
          }
        }
      }

      this.vehicleWorld.syncActiveProps(this.arena.syncDestructibleProp);
      this.arena.flushDestructibleProps();
      this.syncCarTransform(simBudget);
      this.updateGhostPlayback(simBudget);
      this.emitSkidMarks();

      // Tactile suspension landing bump when touching down off a stunt jump
      const airborneNow = this.vehicleWorld.telemetry.isAirborne;
      if (this.wasAirborne && !airborneNow) {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.28);
      }
      this.wasAirborne = airborneNow;

      this.updateCamera(simBudget);
      this.emitSmokeFromRearWheels(simBudget);
      this.updateDamageFx(simBudget);
    } else {
      this.ghostRig?.setVisible(false);
      this.updateCamera(simBudget);
    }

    this.audio.update(this.vehicleWorld.telemetry, simBudget, this.screenState !== 'playing');

    this.postProcessing?.updateMotion(
      this.vehicleWorld.telemetry.speedKmh,
      this.vehicleWorld.telemetry.slipAngleDeg,
      simBudget,
      this.screenState === 'playing'
    );
    this.renderFrame();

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
    this.introAudio.dispose();
    this.introScene?.dispose();
    this.introScene = null;
    this.vehicleWorld?.dispose();
    this.ghostRig?.dispose();
    this.ghostRig = null;
    this.carRig?.dispose();
    this.arena?.dispose();
    this.postProcessing?.dispose();
    this.postProcessing = null;
    this.skidMesh?.geometry.dispose();
    (this.skidMesh?.material as THREE.Material | undefined)?.dispose();
    this.smokeMesh?.geometry.dispose();
    (this.smokeMesh?.material as THREE.Material | undefined)?.dispose();
    this.smokeTexture?.dispose();
    this.smokeTexture = null;
    this.sparkMesh?.geometry.dispose();
    (this.sparkMesh?.material as THREE.Material | undefined)?.dispose();
    this.debrisMesh?.geometry.dispose();
    (this.debrisMesh?.material as THREE.Material | undefined)?.dispose();
    this.scuffMesh?.geometry.dispose();
    (this.scuffMesh?.material as THREE.Material | undefined)?.dispose();
    this.rendererBundle?.dispose();
    this.rendererBundle = null;
  }
}
