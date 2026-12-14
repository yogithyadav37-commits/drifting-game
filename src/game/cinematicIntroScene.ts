import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildHeroDriftCar, type SculptedCarRig } from './carBuilder';
import {
  CAR_REPLICA_PROFILES,
  buildAirfoilWingBladeGeometry,
  buildForgedWheelGeometries,
  buildSculptedBodyShell,
  buildSculptedGlassCanopy,
  type CarModelId,
} from './carBodySculptor';
import {
  CinematicDriftSpline,
  INTRO_CAR_COUNT,
  INTRO_CIRCLE_RADIUS_M,
  INTRO_FLEET_SPECS,
  evaluateIntroCamera,
  evaluateIntroCarPose,
  evaluateIntroTimeline,
  type IntroCarPose,
  type IntroMode,
  type IntroTimelineState,
} from './cinematicChoreography';
import { createInitialDamageState } from './damageModel';
import { createInitialDriftState } from './driftScoring';
import { TIME_OF_DAY_PRESETS } from './graphicsPresets';
import { HERO_CAR_SPEC } from './tyrePhysics';
import type { VehicleTelemetry } from './types';

// Combined single-pass Cinematic Motion Blur + Depth-of-Field Bokeh + Film Vignette Shader (60 FPS!)
const CinematicDofMotionShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurStrength: { value: 0.0 },
    uDofStrength: { value: 0.0 },
    uFocusY: { value: 0.48 },
    uVignette: { value: 0.34 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlurStrength;
    uniform float uDofStrength;
    uniform float uFocusY;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, uFocusY);
      vec2 toEdge = vUv - center;
      float dist = length(toEdge);

      // Smooth anamorphic-style depth-of-field bokeh falloff above & below focal plane
      float dofBand = smoothstep(0.16, 0.56, abs(vUv.y - uFocusY));
      float dofRadius = uDofStrength * dofBand * 0.0075;

      // Radial peripheral drift motion blur
      float speedMask = smoothstep(0.18, 0.72, dist);
      float motStrength = uBlurStrength * speedMask * 0.022;

      vec4 col = texture2D(tDiffuse, vUv);

      if (motStrength > 0.001 || dofRadius > 0.0005) {
        vec4 acc = col * 0.26;
        // Directional speed streak taps
        acc += texture2D(tDiffuse, vUv - toEdge * motStrength * 0.45) * 0.14;
        acc += texture2D(tDiffuse, vUv - toEdge * motStrength * 0.95) * 0.10;
        acc += texture2D(tDiffuse, vUv + toEdge * motStrength * 0.45) * 0.10;
        // 6-tap bokeh disc for cinematic DOF softness
        acc += texture2D(tDiffuse, vUv + vec2(dofRadius, 0.0)) * 0.075;
        acc += texture2D(tDiffuse, vUv + vec2(-dofRadius, 0.0)) * 0.075;
        acc += texture2D(tDiffuse, vUv + vec2(dofRadius * 0.5, dofRadius * 0.86)) * 0.065;
        acc += texture2D(tDiffuse, vUv + vec2(-dofRadius * 0.5, dofRadius * 0.86)) * 0.065;
        acc += texture2D(tDiffuse, vUv + vec2(dofRadius * 0.5, -dofRadius * 0.86)) * 0.06;
        acc += texture2D(tDiffuse, vUv + vec2(-dofRadius * 0.5, -dofRadius * 0.86)) * 0.06;
        col = acc;
      }

      // Rich nocturnal cinema lens vignette
      float vig = 1.0 - smoothstep(0.45, 1.12, dist) * uVignette;
      col.rgb *= vig;
      gl_FragColor = col;
    }
  `,
};

// Volumetric-looking Soft GPU Tire Smoke ShaderMaterial (supports radial logo shockwave push!)
const VolumetricSmokeVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aSeed;
  attribute float aHeat;
  uniform float uPixelRatio;
  uniform float uShockwave;
  varying float vAlpha;
  varying float vSeed;
  varying float vHeat;
  varying float vHeight;

  void main() {
    vec3 pos = position;
    // Radial outward shockwave blast when "APEX DRIFT" punches out of the center smoke cloud!
    if (uShockwave > 0.001) {
      vec2 horiz = pos.xz;
      float r = length(horiz);
      if (r < 19.0) {
        vec2 dir = r > 0.05 ? horiz / r : vec2(cos(aSeed * 6.2831), sin(aSeed * 6.2831));
        float pushFactor = (1.0 - smoothstep(0.0, 19.0, r)) * uShockwave;
        pos.xz += dir * pushFactor * 14.5;
        pos.y += pushFactor * 2.2;
      }
    }

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float dist = max(1.5, -mvPos.z);
    gl_PointSize = clamp((aSize * 340.0 * uPixelRatio) / dist, 4.0, 420.0);

    vAlpha = aAlpha;
    vSeed = aSeed;
    vHeat = aHeat;
    vHeight = clamp(pos.y / 6.0, 0.0, 1.0);
  }
`;

const VolumetricSmokeFragmentShader = /* glsl */ `
  varying float vAlpha;
  varying float vSeed;
  varying float vHeat;
  varying float vHeight;

  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float ang = vSeed * 6.2831;
    float cs = cos(ang);
    float sn = sin(ang);
    vec2 rp = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);

    // Multi-lobe billowing volumetric cloud density (no flat circle look!)
    float d0 = length(rp);
    float d1 = length(rp - vec2(0.28, 0.18)) * 1.18;
    float d2 = length(rp - vec2(-0.26, -0.14)) * 1.22;
    float d3 = length(rp - vec2(0.08, -0.26)) * 1.28;
    float puff =
      smoothstep(1.0, 0.12, d0) * 0.56 +
      smoothstep(0.88, 0.10, d1) * 0.24 +
      smoothstep(0.86, 0.10, d2) * 0.22 +
      smoothstep(0.82, 0.10, d3) * 0.18;

    float alpha = clamp(puff, 0.0, 1.0) * vAlpha;
    if (alpha < 0.008) discard;

    // Fake volumetric 3D cloud shading: cool moonlight top-rim + warm crimson brake-light under-bounce + smoky dark core
    float topLight = clamp(0.55 - p.y * 0.45, 0.0, 1.0);
    vec3 shadowCol = vec3(0.16, 0.20, 0.28);
    vec3 moonLitCol = vec3(0.74, 0.82, 0.94);
    vec3 brakeWarmCol = vec3(0.92, 0.26, 0.20);
    vec3 col = mix(shadowCol, moonLitCol, topLight * 0.72 + vHeight * 0.22);
    col = mix(col, brakeWarmCol, vHeat * (1.0 - topLight) * 0.34);

    gl_FragColor = vec4(col, alpha);
  }
`;

function createWetNightAsphaltTextures(): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;

  // Color map: deep wet charcoal night tarmac
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  colCtx.fillStyle = '#0c0f15';
  colCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 10 + Math.floor(Math.random() * 20);
    colCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    colCtx.fillRect(x, y, 2, 2);
  }

  // Roughness map: low-roughness wet puddles (dark = glossy 0.08) vs damp micro-aggregate (lighter = 0.44)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  roughCtx.fillStyle = '#686868';
  roughCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 36; i++) {
    const px = Math.random() * size;
    const py = Math.random() * size;
    const rx = 30 + Math.random() * 76;
    // Wrap puddles across all 9 toroidal offsets so the wet asphalt has ZERO square tile seams!
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx + rx < 0 || cx - rx > size || cy + rx < 0 || cy - rx > size) continue;
        const grad = roughCtx.createRadialGradient(cx, cy, 4, cx, cy, rx);
        grad.addColorStop(0, 'rgba(30, 30, 30, 0.72)');
        grad.addColorStop(0.6, 'rgba(62, 62, 62, 0.36)');
        grad.addColorStop(1, 'rgba(104, 104, 104, 0)');
        roughCtx.fillStyle = grad;
        roughCtx.beginPath();
        roughCtx.arc(cx, cy, rx, 0, Math.PI * 2);
        roughCtx.fill();
      }
    }
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  bumpCtx.fillStyle = '#787878';
  bumpCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5000; i++) {
    const v = 90 + Math.floor(Math.random() * 65);
    bumpCtx.fillStyle = `rgb(${v},${v},${v})`;
    bumpCtx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  const configure = (c: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(34, 34);
    tex.anisotropy = 4;
    return tex;
  };

  return {
    colorMap: configure(colCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  };
}

function createHeadlightConeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);

  // Subtle, restrained volumetric headlight beam with soft Gaussian falloff (never washes out the cars!)
  ctx.save();
  ctx.translate(64, 168);
  ctx.scale(0.82, 1.38);
  const grad = ctx.createRadialGradient(0, 54, 2, 0, 0, 62);
  grad.addColorStop(0.0, 'rgba(218, 236, 255, 0.24)');
  grad.addColorStop(0.28, 'rgba(192, 222, 255, 0.12)');
  grad.addColorStop(0.58, 'rgba(165, 204, 250, 0.04)');
  grad.addColorStop(1.0, 'rgba(140, 185, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWetReflectionGlowTexture(hexRgb: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${hexRgb}, 0.52)`);
  grad.addColorStop(0.45, `rgba(${hexRgb}, 0.18)`);
  grad.addColorStop(1, `rgba(${hexRgb}, 0.0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface GpuSmokeSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseSize: number;
  seed: number;
  heat: number;
}

interface IntroSparkSlot {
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

interface HeroSlot {
  modelId: CarModelId;
  rig: SculptedCarRig;
  paintMaterials: THREE.MeshPhysicalMaterial[];
}

interface LodModelGroup {
  bodyMesh: THREE.InstancedMesh;
  glassMesh: THREE.InstancedMesh;
  wingMesh: THREE.InstancedMesh;
}

// Reusable zero-GC math scratchpad
const _dummy = new THREE.Object3D();
const _wheelDummy = new THREE.Object3D();
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _color = new THREE.Color();
const _sparkDir = new THREE.Vector3();
const _sparkUp = new THREE.Vector3(0, 1, 0);
const _sparkQuat = new THREE.Quaternion();

/**
 * Real-time Three.js Cinematic Intro Renderer:
 * - Shares the app's single WebGLRenderer (zero duplicate GPU contexts)
 * - Renders ALL 20 cars using the game's own Class-A car models (6 full-detail Hero LOD0 nearest camera + 14 Instanced LOD1)
 * - Volumetric-looking GPU soft smoke particles with radial shockwave blast on logo punch-out
 * - Instanced twin skid marks, bright chassis sparks, wet night asphalt puddle reflections
 * - Single-pass Bloom + Motion Blur + Depth of Field post-processing (GPU path, clean fallback on software WebGL)
 */
export class CinematicIntroScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly isSoftwareGl: boolean;
  private readonly nightEnvMap: THREE.Texture;
  private readonly spline = new CinematicDriftSpline();

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private dofMotionPass: ShaderPass | null = null;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private heroSlots: HeroSlot[] = [];
  private lodGroups!: Record<CarModelId, LodModelGroup>;
  private lodWheelMesh!: THREE.InstancedMesh;
  private lodHeadlightMesh!: THREE.InstancedMesh;
  private lodTaillightMesh!: THREE.InstancedMesh;
  private beamMesh!: THREE.InstancedMesh;
  private wetHeadGlowMesh!: THREE.InstancedMesh;
  private wetTailGlowMesh!: THREE.InstancedMesh;
  private beamMaterial!: THREE.MeshBasicMaterial;
  private wetHeadGlowMat!: THREE.MeshBasicMaterial;
  private wetTailGlowMat!: THREE.MeshBasicMaterial;

  // Volumetric GPU smoke Points
  private smokeCapacity = 1280;
  private smokeSlots: GpuSmokeSlot[] = [];
  private smokeCursor = 0;
  private smokeGeo!: THREE.BufferGeometry;
  private smokeMat!: THREE.ShaderMaterial;
  private smokePositions!: Float32Array;
  private smokeSizes!: Float32Array;
  private smokeAlphas!: Float32Array;
  private smokeSeeds!: Float32Array;
  private smokeHeats!: Float32Array;

  // Sparks & twin skid marks
  private readonly sparkCapacity = 460;
  private sparkSlots: IntroSparkSlot[] = [];
  private sparkCursor = 0;
  private sparkMesh!: THREE.InstancedMesh;

  private readonly skidCapacity = 1400;
  private skidCursor = 0;
  private skidMesh!: THREE.InstancedMesh;
  private prevRearTrackPos: Array<Array<{ x: number; z: number; valid: boolean }>> = [];

  private preloaded = false;
  private disposed = false;
  private emitAccum = 0;
  private sparkAccum = 0;
  private dummyTelemetry!: VehicleTelemetry;

  // Reusable poses array
  private readonly poses: IntroCarPose[] = [];
  private readonly distOrder: Array<{ carIdx: number; distSq: number }> = [];

  constructor(
    renderer: THREE.WebGLRenderer,
    nightEnvMap: THREE.Texture,
    isSoftwareGl: boolean
  ) {
    this.renderer = renderer;
    this.nightEnvMap = nightEnvMap;
    this.isSoftwareGl = isSoftwareGl;
    this.smokeCapacity = isSoftwareGl ? 420 : 1280;

    for (let i = 0; i < INTRO_CAR_COUNT; i++) {
      this.prevRearTrackPos.push([
        { x: 0, z: 0, valid: false },
        { x: 0, z: 0, valid: false },
      ]);
      this.distOrder.push({ carIdx: i, distSq: 0 });
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public async preload(
    width: number,
    height: number,
    onProgress: (progress01: number, label: string) => void
  ): Promise<void> {
    if (this.preloaded || this.disposed) return;

    const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    onProgress(0.12, 'BUILDING WET NIGHT CIRCUIT');
    await yieldFrame();
    if (this.disposed) return;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04070d);
    this.scene.fog = new THREE.FogExp2(0x050912, 0.0082);
    this.scene.environment = this.nightEnvMap;
    this.scene.environmentIntensity = 0.85;

    this.camera = new THREE.PerspectiveCamera(48, Math.max(1, width) / Math.max(1, height), 0.15, 650);

    this.buildNightEnvironment();

    onProgress(0.38, 'SCULPTING HERO DRIFT FLEET');
    await yieldFrame();
    if (this.disposed) return;

    this.buildHeroLod0Pool();

    onProgress(0.62, 'INSTANCING 20-CAR TANDEM TRAIN');
    await yieldFrame();
    if (this.disposed) return;

    this.buildLod1InstancedFleet();

    onProgress(0.8, 'INITIALIZING VOLUMETRIC GPU SMOKE & FX');
    await yieldFrame();
    if (this.disposed) return;

    this.buildVolumetricSmokeAndFx();
    this.buildPostProcessing(width, height);

    this.dummyTelemetry = {
      speedKmh: 112,
      speedMps: 31,
      rpm: 7400,
      redlineRpm: HERO_CAR_SPEC.redlineRpm,
      maxRpm: HERO_CAR_SPEC.maxRpm,
      gear: 3,
      isShifting: false,
      shiftDirection: 0,
      revLimiterActive: false,
      throttle: 0.9,
      brake: 0.15,
      handbrake: false,
      clutchKickActive: false,
      steerInput: 0,
      assistedSteerRad: 0,
      slipAngleDeg: 34,
      yawRateRad: 0,
      lateralG: 1.1,
      longitudinalG: 0.3,
      posX: 0,
      posY: 0.58,
      posZ: 0,
      velX: 0,
      velZ: -30,
      headingRad: 0,
      isCounterSteering: true,
      isAirborne: false,
      wallImpactStrength: 0,
      inputSource: 'keyboard',
      activeZone: 'arena',
      trackId: 'city_night',
      sessionMode: 'drift',
      lapCount: 0,
      currentLapSec: 0,
      lastLapSec: null,
      bestLapSec: null,
      checkpointIndex: 0,
      totalCheckpoints: 0,
      ghostDeltaSec: null,
      ghostActive: false,
      ghostIsPar: false,
      ghostPosX: null,
      ghostPosZ: null,
      ghostHeadingRad: 0,
      drift: createInitialDriftState(),
      damage: createInitialDamageState(),
      repairProgress: 0,
      propsSmashed: 0,
      wheels: [
        { id: 'fl', grounded: true, compression: 0.4, steerAngle: 0, spinAngle: 0, slipAngleRad: 0, slipRatio: 0, normalLoadN: 3200, worldX: 0, worldY: 0, worldZ: 0 },
        { id: 'fr', grounded: true, compression: 0.4, steerAngle: 0, spinAngle: 0, slipAngleRad: 0, slipRatio: 0, normalLoadN: 3200, worldX: 0, worldY: 0, worldZ: 0 },
        { id: 'rl', grounded: true, compression: 0.5, steerAngle: 0, spinAngle: 0, slipAngleRad: 0, slipRatio: 0, normalLoadN: 3600, worldX: 0, worldY: 0, worldZ: 0 },
        { id: 'rr', grounded: true, compression: 0.5, steerAngle: 0, spinAngle: 0, slipAngleRad: 0, slipRatio: 0, normalLoadN: 3600, worldX: 0, worldY: 0, worldZ: 0 },
      ],
    };

    onProgress(0.94, 'COMPILING SHADERS');
    await yieldFrame();
    if (this.disposed) return;

    // Position frame 0 cleanly and pre-compile all GPU shaders behind loading bar so zero pop-in occurs!
    this.resetSimulation();
    this.updateAndRender(0, 'full', 0.016, false);
    this.renderer.compile(this.scene, this.camera);

    this.preloaded = true;
    onProgress(1.0, 'READY');
  }

  private buildNightEnvironment(): void {
    // Crisp night moonlight + clean fill so all 20 sculpted drift cars gleam clearly right from second 1
    const hemi = new THREE.HemisphereLight(0x4a6fa8, 0x0e131e, 0.96);
    this.scene.add(hemi);

    const moonKey = new THREE.DirectionalLight(0xb8d4ff, 1.85);
    moonKey.position.set(36, 48, 28);
    this.scene.add(moonKey);

    const rimLight = new THREE.DirectionalLight(0xff4a38, 0.24);
    rimLight.position.set(-42, 26, -36);
    this.scene.add(rimLight);

    // Subtle overhead warm-sodium point lights above the S-curve and center arena to glint off wet asphalt
    const lightSpots: Array<[number, number, number, number, number]> = [
      [0, 14, 0, 0x7cb4ff, 110],
      [22, 12, 74, 0xffc688, 75],
      [-20, 12, 26, 0x7ab4ff, 75],
    ];
    if (!this.isSoftwareGl) {
      for (const [lx, ly, lz, hex, intensity] of lightSpots) {
        const pt = new THREE.PointLight(hex, intensity, 85, 1.6);
        pt.position.set(lx, ly, lz);
        this.scene.add(pt);
      }
    }

    // Glossy dark wet night asphalt with seamless puddle roughness variation
    const wetTex = createWetNightAsphaltTextures();
    this.track(wetTex.colorMap);
    this.track(wetTex.roughnessMap);
    this.track(wetTex.bumpMap);

    const groundGeo = this.track(new THREE.PlaneGeometry(520, 520));
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = this.track(
      new THREE.MeshStandardMaterial({
        map: wetTex.colorMap,
        roughnessMap: wetTex.roughnessMap,
        bumpMap: wetTex.bumpMap,
        bumpScale: 0.012,
        metalness: 0.14,
        roughness: 0.68,
        envMapIntensity: 1.25,
      })
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = false;
    this.scene.add(ground);

    // Subtle painted night circuit lane markings & center circle apex ring (adds crisp spatial speed sense!)
    const ringGeo = this.track(
      new THREE.RingGeometry(INTRO_CIRCLE_RADIUS_M - 0.16, INTRO_CIRCLE_RADIUS_M + 0.16, 72)
    );
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff3b30,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.015;
    this.scene.add(ringMesh);

    // Crisp stadium light towers + soft wet specular puddle reflections on the rain-slick tarmac
    const poleGeo = this.track(new THREE.CylinderGeometry(0.16, 0.24, 16, 8));
    const headGeo = this.track(new THREE.BoxGeometry(2.6, 0.45, 0.5));
    const poleMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.6, roughness: 0.5 })
    );
    const lampMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd8ecff,
        emissive: 0x9ecaff,
        emissiveIntensity: 3.4,
        roughness: 0.2,
      })
    );
    const warmLampMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffe4c4,
        emissive: 0xffb870,
        emissiveIntensity: 3.0,
        roughness: 0.2,
      })
    );
    const coolPuddleTex = this.track(createWetReflectionGlowTexture('140, 192, 255'));
    const warmPuddleTex = this.track(createWetReflectionGlowTexture('255, 178, 110'));
    const coolPuddleMat = this.track(
      new THREE.MeshBasicMaterial({
        map: coolPuddleTex,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const warmPuddleMat = this.track(
      new THREE.MeshBasicMaterial({
        map: warmPuddleTex,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const puddleGeo = this.track(new THREE.PlaneGeometry(26, 26));
    puddleGeo.rotateX(-Math.PI / 2);

    const towerCoords: Array<[number, number, boolean]> = [
      [-34, 120, false],
      [14, 112, true],
      [42, 72, false],
      [-38, 46, true],
      [-36, -12, false],
      [36, -18, true],
      [0, -38, false],
      [34, 24, true],
    ];
    for (const [tx, tz, warm] of towerCoords) {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(tx, 8, tz);
      this.scene.add(pole);

      const lamp = new THREE.Mesh(headGeo, warm ? warmLampMat : lampMat);
      lamp.position.set(tx, 15.8, tz);
      lamp.lookAt(0, 0, tz * 0.45);
      this.scene.add(lamp);

      const puddle = new THREE.Mesh(puddleGeo, warm ? warmPuddleMat : coolPuddleMat);
      puddle.position.set(tx * 0.62, 0.014, tz * 0.78);
      this.scene.add(puddle);
    }

    // Subtle red & white painted S-curve motorsport apex edge dashes for dramatic crane-shot track framing!
    const curbGeo = this.track(new THREE.PlaneGeometry(0.62, 3.2));
    curbGeo.rotateX(-Math.PI / 2);
    const redCurbMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.55, depthWrite: false })
    );
    const whiteCurbMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xe6edf6, transparent: true, opacity: 0.45, depthWrite: false })
    );
    let curbToggle = false;
    for (let s = 120; s < this.spline.entryTotalLength - 6; s += 5.0) {
      const sample = this.spline.sampleAt(s);
      const rightX = -sample.tz;
      const rightZ = sample.tx;
      curbToggle = !curbToggle;
      for (const side of [-1, 1]) {
        const cx = sample.x + rightX * side * 8.2;
        const cz = sample.z + rightZ * side * 8.2;
        // Keep S-curve curbing cleanly outside the central spiral circle!
        if (Math.hypot(cx, cz) < INTRO_CIRCLE_RADIUS_M + 4.8) continue;
        const curb = new THREE.Mesh(curbGeo, curbToggle ? redCurbMat : whiteCurbMat);
        curb.position.set(cx, 0.016, cz);
        curb.rotation.y = sample.headingRad;
        this.scene.add(curb);
      }
    }
  }

  private buildHeroLod0Pool(): void {
    // 6 Full-Detail Hero Cars (2x R34, 2x RX-7, 2x S15) dynamically assigned to the 6 cars nearest camera!
    const poolModels: CarModelId[] = ['r34', 'r34', 'rx7', 'rx7', 's15', 's15'];
    // Restrained cinematic night preset: disable duplicate Hero car road cones & lower SpotLight/emissive so headlights never blow out bloom!
    const cinematicNightPreset = {
      ...TIME_OF_DAY_PRESETS.night,
      headlightEmissive: 1.45,
      headlightBeamOpacity: 0.0,
      headlightSpotIntensity: 2.2,
    };

    for (const modelId of poolModels) {
      const rig = buildHeroDriftCar(HERO_CAR_SPEC, this.isSoftwareGl, modelId);
      rig.applyLightingPreset(cinematicNightPreset);
      rig.root.visible = false;
      this.scene.add(rig.root);

      // Collect the rig's metallic body paint materials so we can tint each hero slot to match its assigned car livery!
      const baseColor = CAR_REPLICA_PROFILES[modelId].paintHex;
      const paintMats: THREE.MeshPhysicalMaterial[] = [];
      const seen = new Set<THREE.Material>();
      rig.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (mat instanceof THREE.MeshPhysicalMaterial && !seen.has(mat)) {
            if (mat.color.getHex() === baseColor) {
              seen.add(mat);
              paintMats.push(mat);
            }
          }
        }
      });

      this.heroSlots.push({ modelId, rig, paintMaterials: paintMats });
    }
  }

  private buildLod1InstancedFleet(): void {
    const halfBase = HERO_CAR_SPEC.wheelbaseM * 0.5;

    const lodBodyMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff, // Tinted per instance via setColorAt!
        metalness: 0.82,
        roughness: 0.16,
        clearcoat: 0.8,
        clearcoatRoughness: 0.12,
        envMapIntensity: 0.95,
      })
    );
    const lodGlassMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0a111c,
        metalness: 0.25,
        roughness: 0.08,
        clearcoat: 0.9,
        envMapIntensity: 1.0,
      })
    );
    const lodWingMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x151922,
        metalness: 0.35,
        roughness: 0.38,
      })
    );

    const makeGroup = (modelId: CarModelId): LodModelGroup => {
      const profile = CAR_REPLICA_PROFILES[modelId];
      const bodyGeo = this.track(buildSculptedBodyShell(profile, halfBase));
      const glassGeo = this.track(buildSculptedGlassCanopy(profile, halfBase));
      const wingGeo = this.track(buildAirfoilWingBladeGeometry(1.7, 0.25, 0.042));
      const wingBaseZ = profile.zRear - 0.14;
      const wingBaseY = profile.tailDeckHeight + 0.29;
      wingGeo.translate(0, wingBaseY, wingBaseZ);

      const bodyMesh = new THREE.InstancedMesh(bodyGeo, lodBodyMat, INTRO_CAR_COUNT);
      const glassMesh = new THREE.InstancedMesh(glassGeo, lodGlassMat, INTRO_CAR_COUNT);
      const wingMesh = new THREE.InstancedMesh(wingGeo, lodWingMat, INTRO_CAR_COUNT);
      bodyMesh.frustumCulled = false;
      glassMesh.frustumCulled = false;
      wingMesh.frustumCulled = false;
      bodyMesh.count = 0;
      glassMesh.count = 0;
      wingMesh.count = 0;

      this.scene.add(bodyMesh, glassMesh, wingMesh);
      return { bodyMesh, glassMesh, wingMesh };
    };

    this.lodGroups = {
      r34: makeGroup('r34'),
      rx7: makeGroup('rx7'),
      s15: makeGroup('s15'),
    };

    // Instanced wheels for all LOD1 cars (up to 20 * 4 = 80 wheel instances in 1 draw call!)
    const { tyreGeo } = buildForgedWheelGeometries(HERO_CAR_SPEC.wheelRadiusM, 0.29);
    this.track(tyreGeo);
    const lodWheelMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x1a1e26, metalness: 0.22, roughness: 0.65 })
    );
    this.lodWheelMesh = new THREE.InstancedMesh(tyreGeo, lodWheelMat, INTRO_CAR_COUNT * 4);
    this.lodWheelMesh.frustumCulled = false;
    this.lodWheelMesh.count = 0;
    this.scene.add(this.lodWheelMesh);

    // Instanced crisp Xenon headlight pods & crimson taillights for LOD1 cars (restrained emissive = zero white washout!)
    const hlGeo = this.track(new THREE.BoxGeometry(0.28, 0.075, 0.07));
    const hlMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe6f2ff,
        emissive: 0xc2e0ff,
        emissiveIntensity: 1.55,
        roughness: 0.14,
      })
    );
    this.lodHeadlightMesh = new THREE.InstancedMesh(hlGeo, hlMat, INTRO_CAR_COUNT * 2);
    this.lodHeadlightMesh.frustumCulled = false;
    this.lodHeadlightMesh.count = 0;
    this.scene.add(this.lodHeadlightMesh);

    const tlGeo = this.track(new THREE.BoxGeometry(0.38, 0.09, 0.08));
    const tlMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff2218,
        emissive: 0xff1e14,
        emissiveIntensity: 2.8,
        roughness: 0.14,
      })
    );
    this.lodTaillightMesh = new THREE.InstancedMesh(tlGeo, tlMat, INTRO_CAR_COUNT * 2);
    this.lodTaillightMesh.frustumCulled = false;
    this.lodTaillightMesh.count = 0;
    this.scene.add(this.lodTaillightMesh);

    // Subtle Normal-Blended Low-Beam Headlight Cones (never additively stack into blinding glare across 20 cars!)
    const beamTex = this.track(createHeadlightConeTexture());
    this.beamMaterial = this.track(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0.24,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const beamGeo = this.track(new THREE.PlaneGeometry(1.45, 6.8));
    beamGeo.rotateX(-Math.PI / 2);
    beamGeo.translate(0, 0, -3.4);
    this.beamMesh = new THREE.InstancedMesh(beamGeo, this.beamMaterial, INTRO_CAR_COUNT * 2);
    this.beamMesh.frustumCulled = false;
    this.beamMesh.renderOrder = 3;
    this.scene.add(this.beamMesh);

    // Subtle Wet Asphalt Reflection Pools beneath all 20 cars (NormalBlending for front headlights to avoid stacking whiteout!)
    const headGlowTex = this.track(createWetReflectionGlowTexture('180, 215, 255'));
    this.wetHeadGlowMat = this.track(
      new THREE.MeshBasicMaterial({
        map: headGlowTex,
        transparent: true,
        opacity: 0.18,
        blending: THREE.NormalBlending,
        depthWrite: false,
      })
    );
    const tailGlowTex = this.track(createWetReflectionGlowTexture('255, 36, 26'));
    this.wetTailGlowMat = this.track(
      new THREE.MeshBasicMaterial({
        map: tailGlowTex,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const glowPlaneGeo = this.track(new THREE.PlaneGeometry(3.4, 4.4));
    glowPlaneGeo.rotateX(-Math.PI / 2);

    this.wetHeadGlowMesh = new THREE.InstancedMesh(
      glowPlaneGeo,
      this.wetHeadGlowMat,
      INTRO_CAR_COUNT
    );
    this.wetHeadGlowMesh.frustumCulled = false;
    this.wetHeadGlowMesh.renderOrder = 2;
    this.scene.add(this.wetHeadGlowMesh);

    this.wetTailGlowMesh = new THREE.InstancedMesh(
      glowPlaneGeo,
      this.wetTailGlowMat,
      INTRO_CAR_COUNT
    );
    this.wetTailGlowMesh.frustumCulled = false;
    this.wetTailGlowMesh.renderOrder = 2;
    this.scene.add(this.wetTailGlowMesh);
  }

  private buildVolumetricSmokeAndFx(): void {
    // 1. GPU Volumetric-Looking Soft Smoke Points
    this.smokePositions = new Float32Array(this.smokeCapacity * 3);
    this.smokeSizes = new Float32Array(this.smokeCapacity);
    this.smokeAlphas = new Float32Array(this.smokeCapacity);
    this.smokeSeeds = new Float32Array(this.smokeCapacity);
    this.smokeHeats = new Float32Array(this.smokeCapacity);

    this.smokeSlots = Array.from({ length: this.smokeCapacity }, () => ({
      active: false,
      x: 0,
      y: -50,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 1,
      baseSize: 1,
      seed: Math.random(),
      heat: 0,
    }));

    this.smokeGeo = this.track(new THREE.BufferGeometry());
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePositions, 3));
    this.smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(this.smokeSizes, 1));
    this.smokeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.smokeAlphas, 1));
    this.smokeGeo.setAttribute('aSeed', new THREE.BufferAttribute(this.smokeSeeds, 1));
    this.smokeGeo.setAttribute('aHeat', new THREE.BufferAttribute(this.smokeHeats, 1));

    this.smokeMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uPixelRatio: { value: this.renderer.getPixelRatio() },
          uShockwave: { value: 0 },
        },
        vertexShader: VolumetricSmokeVertexShader,
        fragmentShader: VolumetricSmokeFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
      })
    );

    const smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    smokePoints.frustumCulled = false;
    smokePoints.renderOrder = 8;
    this.scene.add(smokePoints);

    // 2. Instanced Bright Drift Chassis & Exhaust Sparks
    const sparkGeo = this.track(new THREE.BoxGeometry(0.036, 0.54, 0.036));
    const sparkMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffb84d,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkCapacity);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 9;
    this.scene.add(this.sparkMesh);

    this.sparkSlots = Array.from({ length: this.sparkCapacity }, () => ({
      active: false,
      x: 0,
      y: -50,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.4,
    }));

    // 3. Instanced Twin Rubber Skid Marks on Wet Asphalt
    const skidGeo = this.track(new THREE.PlaneGeometry(0.32, 1.0));
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x050608,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidCapacity);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 1;
    this.scene.add(this.skidMesh);
  }

  private buildPostProcessing(width: number, height: number): void {
    if (this.isSoftwareGl) return;

    const pr = this.renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * pr)),
      Math.max(1, Math.floor(height * pr)),
      { type: THREE.HalfFloatType, samples: 4 }
    );
    this.renderTarget = rt;

    const composer = new EffectComposer(this.renderer, rt);
    composer.setSize(width, height);
    composer.setPixelRatio(pr);

    const renderPass = new RenderPass(this.scene, this.camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
      0.34,
      0.38,
      1.08
    );
    const dofMotionPass = new ShaderPass(CinematicDofMotionShader);
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(dofMotionPass);
    composer.addPass(outputPass);

    this.composer = composer;
    this.bloomPass = bloomPass;
    this.dofMotionPass = dofMotionPass;
  }

  public resetSimulation(): void {
    this.smokeCursor = 0;
    this.sparkCursor = 0;
    this.skidCursor = 0;
    this.emitAccum = 0;
    this.sparkAccum = 0;

    for (let i = 0; i < this.smokeCapacity; i++) {
      this.smokeSlots[i].active = false;
      this.smokeAlphas[i] = 0;
      this.smokePositions[i * 3 + 1] = -50;
    }
    this.smokeGeo.attributes.position.needsUpdate = true;
    this.smokeGeo.attributes.aAlpha.needsUpdate = true;

    _dummy.position.set(0, -100, 0);
    _dummy.scale.setScalar(0.001);
    _dummy.updateMatrix();
    for (let i = 0; i < this.sparkCapacity; i++) {
      this.sparkSlots[i].active = false;
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.skidCapacity; i++) {
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < INTRO_CAR_COUNT; i++) {
      this.prevRearTrackPos[i][0].valid = false;
      this.prevRearTrackPos[i][1].valid = false;
    }
  }

  public resize(width: number, height: number): void {
    if (!this.camera) return;
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    if (this.smokeMat) {
      this.smokeMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    }
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(Math.max(1, width), Math.max(1, height));
      this.bloomPass?.resolution.set(Math.max(1, width), Math.max(1, height));
    }
  }

  private static readonly VORTEX_PUFF_COUNT = 140;

  private spawnSmokeParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    baseSize: number,
    maxAge: number,
    heat: number
  ): void {
    const dynamicStart = CinematicIntroScene.VORTEX_PUFF_COUNT;
    const dynamicSpan = Math.max(1, this.smokeCapacity - dynamicStart);
    const idx = dynamicStart + (this.smokeCursor % dynamicSpan);
    this.smokeCursor = (this.smokeCursor + 1) % dynamicSpan;
    const slot = this.smokeSlots[idx];
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.baseSize = baseSize;
    slot.seed = Math.random();
    slot.heat = heat;
  }

  private spawnSpark(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const slot = this.sparkSlots[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % this.sparkCapacity;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.maxAge = 0.24 + Math.random() * 0.24;
  }

  public updateAndRender(
    rawTime: number,
    mode: IntroMode,
    dt: number,
    shouldRender = true
  ): IntroTimelineState {
    const state = evaluateIntroTimeline(rawTime, mode);
    const t = state.storyTime;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

    // 1. Update Cinematic Camera
    const camState = evaluateIntroCamera(t, this.spline);
    const shakeX = (Math.sin(t * 53) * 0.6 + Math.cos(t * 79) * 0.4) * camState.shake;
    const shakeY = (Math.cos(t * 61) * 0.6 + Math.sin(t * 89) * 0.4) * camState.shake;
    this.camera.position.set(camState.posX + shakeX, camState.posY + shakeY, camState.posZ);
    this.camera.lookAt(camState.lookX, camState.lookY, camState.lookZ);
    if (Math.abs(this.camera.fov - camState.fov) > 0.05) {
      this.camera.fov = camState.fov;
      this.camera.updateProjectionMatrix();
    }

    // 2. Evaluate all 20 cars on exact fixed-spacing spline (zero collisions!)
    this.poses.length = 0;
    for (let i = 0; i < INTRO_CAR_COUNT; i++) {
      const pose = evaluateIntroCarPose(i, t, this.spline);
      this.poses.push(pose);
      const dx = pose.x - camState.posX;
      const dz = pose.z - camState.posZ;
      this.distOrder[i].carIdx = i;
      this.distOrder[i].distSq = dx * dx + dz * dz;
    }

    // Sort by distance to camera to assign the 6 closest cars to Full-Detail Hero LOD0!
    this.distOrder.sort((a, b) => a.distSq - b.distSq);

    const assignedHeroCarIndices = new Set<number>();
    const heroUsed = new Array<boolean>(this.heroSlots.length).fill(false);

    for (let k = 0; k < this.distOrder.length; k++) {
      if (assignedHeroCarIndices.size >= this.heroSlots.length) break;
      const carIdx = this.distOrder[k].carIdx;
      const pose = this.poses[carIdx];
      // Find an available Hero LOD0 slot matching this exact replica model!
      for (let h = 0; h < this.heroSlots.length; h++) {
        if (!heroUsed[h] && this.heroSlots[h].modelId === pose.modelId) {
          heroUsed[h] = true;
          assignedHeroCarIndices.add(carIdx);
          this.syncHeroSlot(this.heroSlots[h], pose, safeDt);
          break;
        }
      }
    }
    for (let h = 0; h < this.heroSlots.length; h++) {
      if (!heroUsed[h]) {
        this.heroSlots[h].rig.root.visible = false;
      }
    }

    // 3. Populate Instanced LOD1 Fleet + Beams + Wet Asphalt Reflections for ALL 20 cars
    const modelCounts: Record<CarModelId, number> = { r34: 0, rx7: 0, s15: 0 };
    let lodWheelIdx = 0;
    let lodLightIdx = 0;
    let beamIdx = 0;

    const halfBase = HERO_CAR_SPEC.wheelbaseM * 0.5;
    const halfTrack = HERO_CAR_SPEC.trackWidthM * 0.5 + 0.05;
    const wheelOffsets: ReadonlyArray<[number, number, boolean]> = [
      [-halfTrack, -halfBase, true],
      [halfTrack, -halfBase, true],
      [-halfTrack - 0.02, halfBase, false],
      [halfTrack + 0.02, halfBase, false],
    ];

    // Keep opening headlights restrained so the sculpted cars are immediately visible (zero whitewash!)
    const approachSoften = t < 1.8 ? 0.55 + 0.45 * (t / 1.8) : 1.0;
    this.beamMaterial.opacity = 0.24 * state.headlightIntensity * approachSoften;
    this.wetHeadGlowMat.opacity = 0.16 * state.headlightIntensity * approachSoften;
    this.wetTailGlowMat.opacity = 0.36 * (0.5 + 0.5 * state.headlightIntensity);

    for (let i = 0; i < INTRO_CAR_COUNT; i++) {
      const pose = this.poses[i];
      const spec = INTRO_FLEET_SPECS[i];
      const sinH = Math.sin(pose.headingRad);
      const cosH = Math.cos(pose.headingRad);
      // Forward = (-sinH, 0, -cosH), Right = (cosH, 0, -sinH)
      const fwdX = -sinH;
      const fwdZ = -cosH;
      const rightX = cosH;
      const rightZ = -sinH;

      // Headlight beam cones (2 per car)
      for (const side of [-0.62, 0.62]) {
        _dummy.position.set(
          pose.x + fwdX * 2.15 + rightX * side,
          0.26,
          pose.z + fwdZ * 2.15 + rightZ * side
        );
        _dummy.rotation.set(0.02, pose.headingRad, 0);
        _dummy.scale.set(1, 1, 0.72 + 0.28 * state.headlightIntensity);
        _dummy.updateMatrix();
        this.beamMesh.setMatrixAt(beamIdx++, _dummy.matrix);
      }

      // Wet asphalt reflection pools under nose & tail
      _dummy.position.set(pose.x + fwdX * 3.1, 0.022, pose.z + fwdZ * 3.1);
      _dummy.rotation.set(0, pose.headingRad, 0);
      _dummy.scale.set(0.95, 1, 1.15);
      _dummy.updateMatrix();
      this.wetHeadGlowMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(pose.x - fwdX * 2.4, 0.02, pose.z - fwdZ * 2.4);
      _dummy.rotation.set(0, pose.headingRad, 0);
      _dummy.scale.set(0.95, 1, 1.0);
      _dummy.updateMatrix();
      this.wetTailGlowMesh.setMatrixAt(i, _dummy.matrix);

      // LOD1 instanced car meshes for the 14 cars further from camera
      if (!assignedHeroCarIndices.has(i)) {
        const grp = this.lodGroups[pose.modelId];
        const mIdx = modelCounts[pose.modelId]++;

        _dummy.position.set(pose.x, pose.y - 0.38, pose.z);
        _dummy.rotation.set(pose.bodyPitchRad, pose.headingRad, pose.bodyRollRad, 'YXZ');
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();

        grp.bodyMesh.setMatrixAt(mIdx, _dummy.matrix);
        _color.setHex(spec.paintHex);
        grp.bodyMesh.setColorAt(mIdx, _color);
        grp.glassMesh.setMatrixAt(mIdx, _dummy.matrix);
        grp.wingMesh.setMatrixAt(mIdx, _dummy.matrix);

        // Instanced counter-steering front & spinning rear wheels
        for (const [wx, wz, isFront] of wheelOffsets) {
          _wheelDummy.position.set(
            pose.x + rightX * wx - fwdX * wz,
            0.34,
            pose.z + rightZ * wx - fwdZ * wz
          );
          _quatA.setFromAxisAngle(
            _axisY,
            pose.headingRad + (isFront ? -pose.frontSteerRad : 0)
          );
          _quatB.setFromAxisAngle(_axisX, -(isFront ? pose.frontSpinRad : pose.rearSpinRad));
          _wheelDummy.quaternion.multiplyQuaternions(_quatA, _quatB);
          _wheelDummy.scale.setScalar(1);
          _wheelDummy.updateMatrix();
          this.lodWheelMesh.setMatrixAt(lodWheelIdx++, _wheelDummy.matrix);
        }

        // Instanced glowing headlights & crimson taillights
        for (const side of [-0.62, 0.62]) {
          _dummy.position.set(
            pose.x + fwdX * 2.2 + rightX * side,
            0.54,
            pose.z + fwdZ * 2.2 + rightZ * side
          );
          _dummy.rotation.set(0, pose.headingRad, 0);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          this.lodHeadlightMesh.setMatrixAt(lodLightIdx, _dummy.matrix);

          _dummy.position.set(
            pose.x - fwdX * 2.18 + rightX * side * 0.9,
            0.68,
            pose.z - fwdZ * 2.18 + rightZ * side * 0.9
          );
          _dummy.rotation.set(0, pose.headingRad, 0);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          this.lodTaillightMesh.setMatrixAt(lodLightIdx, _dummy.matrix);
          lodLightIdx++;
        }
      }
    }

    for (const mid of ['r34', 'rx7', 's15'] as const) {
      const grp = this.lodGroups[mid];
      grp.bodyMesh.count = modelCounts[mid];
      grp.glassMesh.count = modelCounts[mid];
      grp.wingMesh.count = modelCounts[mid];
      grp.bodyMesh.instanceMatrix.needsUpdate = true;
      if (grp.bodyMesh.instanceColor) grp.bodyMesh.instanceColor.needsUpdate = true;
      grp.glassMesh.instanceMatrix.needsUpdate = true;
      grp.wingMesh.instanceMatrix.needsUpdate = true;
    }

    this.lodWheelMesh.count = lodWheelIdx;
    this.lodWheelMesh.instanceMatrix.needsUpdate = true;
    this.lodHeadlightMesh.count = lodLightIdx;
    this.lodHeadlightMesh.instanceMatrix.needsUpdate = true;
    this.lodTaillightMesh.count = lodLightIdx;
    this.lodTaillightMesh.instanceMatrix.needsUpdate = true;
    this.beamMesh.instanceMatrix.needsUpdate = true;
    this.wetHeadGlowMesh.instanceMatrix.needsUpdate = true;
    this.wetTailGlowMesh.instanceMatrix.needsUpdate = true;

    // 4. Emit & Update Twin Skid Marks, Volumetric GPU Smoke, and Sparks
    this.updateSkidsSmokeAndSparks(state, safeDt);

    // 5. Render Frame (with restrained Bloom + Motion Blur + DOF on GPU, direct render on software WebGL)
    if (shouldRender) {
      if (this.composer && this.dofMotionPass && this.bloomPass) {
        this.bloomPass.strength = 0.32 + state.smokeShockwave * 0.24;
        this.dofMotionPass.uniforms.uBlurStrength.value = camState.motionBlur;
        this.dofMotionPass.uniforms.uDofStrength.value = camState.dofStrength;
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    return state;
  }

  private syncHeroSlot(slot: HeroSlot, pose: IntroCarPose, dt: number): void {
    const spec = INTRO_FLEET_SPECS[pose.index];
    slot.rig.root.visible = true;
    slot.rig.root.position.set(pose.x, pose.y, pose.z);
    slot.rig.root.rotation.set(0, pose.headingRad, 0);

    for (let i = 0; i < slot.paintMaterials.length; i++) {
      slot.paintMaterials[i].color.setHex(spec.paintHex);
    }

    // Drive exact wheel counter-steer, high-RPM rear wheelspin, and coilover suspension lean!
    const tele = this.dummyTelemetry;
    tele.speedKmh = pose.speedMps * 3.6;
    tele.slipAngleDeg = THREE.MathUtils.radToDeg(pose.driftAngleRad);
    tele.lateralG = pose.driftAngleRad * 1.9;
    tele.longitudinalG = pose.bodyPitchRad * 24;
    tele.brake = pose.inSpiralCircle ? 0.35 : 0.05;
    tele.isCounterSteering = Math.abs(pose.frontSteerRad) > 0.1;

    tele.wheels[0].steerAngle = pose.frontSteerRad;
    tele.wheels[1].steerAngle = pose.frontSteerRad;
    tele.wheels[0].spinAngle = pose.frontSpinRad;
    tele.wheels[1].spinAngle = pose.frontSpinRad;
    tele.wheels[2].spinAngle = pose.rearSpinRad;
    tele.wheels[3].spinAngle = pose.rearSpinRad;

    slot.rig.updateVisuals(tele, dt);
  }

  private updateSkidsSmokeAndSparks(state: IntroTimelineState, dt: number): void {
    const t = state.storyTime;
    const halfBase = HERO_CAR_SPEC.wheelbaseM * 0.5;
    const halfTrack = HERO_CAR_SPEC.trackWidthM * 0.5;

    // A) Persistent dark twin rubber skid marks laid under all 20 drifting cars
    let skidsDirty = false;
    for (let i = 0; i < INTRO_CAR_COUNT; i++) {
      const pose = this.poses[i];
      const sinH = Math.sin(pose.headingRad);
      const cosH = Math.cos(pose.headingRad);
      const fwdX = -sinH;
      const fwdZ = -cosH;
      const rightX = cosH;
      const rightZ = -sinH;

      for (let w = 0; w < 2; w++) {
        const side = w === 0 ? -halfTrack : halfTrack;
        const wx = pose.x - fwdX * halfBase + rightX * side;
        const wz = pose.z - fwdZ * halfBase + rightZ * side;
        const prev = this.prevRearTrackPos[i][w];

        if (pose.driftIntensity > 0.24) {
          if (prev.valid) {
            const dx = wx - prev.x;
            const dz = wz - prev.z;
            const segLen = Math.hypot(dx, dz);
            if (segLen >= 0.45 && segLen < 7.5) {
              _dummy.position.set((prev.x + wx) * 0.5, 0.018, (prev.z + wz) * 0.5);
              _dummy.rotation.set(0, Math.atan2(dx, dz), 0);
              _dummy.scale.set(1, 1, segLen + 0.18);
              _dummy.updateMatrix();
              this.skidMesh.setMatrixAt(this.skidCursor, _dummy.matrix);
              this.skidCursor = (this.skidCursor + 1) % this.skidCapacity;
              skidsDirty = true;
              prev.x = wx;
              prev.z = wz;
            }
          } else {
            prev.x = wx;
            prev.z = wz;
            prev.valid = true;
          }
        } else {
          prev.valid = false;
        }
      }
    }
    if (skidsDirty) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }

    // B) Emit volumetric tire smoke from all drifting cars + swirling center vortex smoke in 5.0..6.5s!
    const smokeRate = this.isSoftwareGl ? 75 : 220;
    this.emitAccum += dt * smokeRate;
    while (this.emitAccum >= 1) {
      this.emitAccum -= 1;
      const carIdx = Math.floor(Math.random() * INTRO_CAR_COUNT);
      const pose = this.poses[carIdx];
      if (!pose || pose.driftIntensity < 0.2) continue;

      const sinH = Math.sin(pose.headingRad);
      const cosH = Math.cos(pose.headingRad);
      const fwdX = -sinH;
      const fwdZ = -cosH;
      const rightX = cosH;
      const rightZ = -sinH;
      const side = Math.random() < 0.5 ? -halfTrack : halfTrack;

      const rx = pose.x - fwdX * halfBase + rightX * side;
      const rz = pose.z - fwdZ * halfBase + rightZ * side;

      if (t >= 4.75 && t <= 6.6) {
        // Pull smoke smoothly inward toward (0, 1.4, 0) so the spiral circle fills with a dense center cloud!
        const toCenterX = -rx;
        const toCenterZ = -rz;
        const dist = Math.hypot(toCenterX, toCenterZ) || 1;
        const swirlSpeed = 7.5 + Math.random() * 5.0;
        this.spawnSmokeParticle(
          rx + (Math.random() - 0.5) * 0.6,
          0.35 + Math.random() * 0.35,
          rz + (Math.random() - 0.5) * 0.6,
          (toCenterX / dist) * swirlSpeed + (Math.random() - 0.5) * 2.5,
          1.15 + Math.random() * 1.1,
          (toCenterZ / dist) * swirlSpeed + (Math.random() - 0.5) * 2.5,
          2.2 + Math.random() * 1.4,
          1.9 + Math.random() * 0.7,
          0.75
        );
      } else {
        this.spawnSmokeParticle(
          rx + (Math.random() - 0.5) * 0.4,
          0.32,
          rz + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 2.8,
          1.1 + Math.random() * 0.85,
          (Math.random() - 0.5) * 2.8,
          1.5 + pose.driftIntensity * 1.3,
          1.35 + Math.random() * 0.6,
          0.45
        );
      }
    }

    // B2) Framerate-independent 140-puff volumetric center smoke vortex (indices 0..139):
    // Swirls inward from the 20 circling cars in 4.7-6.5s to fill the entire middle with a thick cloud,
    // then gets pushed radially outward by uShockwave at 6.5s when "APEX DRIFT" punches through!
    const vortexCount = CinematicIntroScene.VORTEX_PUFF_COUNT;
    const cloudFade =
      t < 4.55 ? 0 : Math.min(1, (t - 4.55) / 1.35) * (t > 7.4 ? Math.max(0, 1 - (t - 7.4) / 0.6) : 1);
    for (let i = 0; i < vortexCount; i++) {
      if (cloudFade <= 0.005) {
        this.smokeAlphas[i] = 0;
        this.smokePositions[i * 3 + 1] = -50;
        continue;
      }
      const goldenAng = i * 2.3999632;
      const layer = i / vortexCount; // 0 = inner core, 1 = outer ring feeding from cars
      // As density rises, puffs spiral inward from R=17.8m toward the center (0, 0)
      const baseRadius = Math.pow(layer, 0.72) * (16.5 - cloudFade * 4.5);
      const swirlAngle = goldenAng + t * (1.25 - layer * 0.55) + (1 - cloudFade) * 1.4;
      const sx = Math.cos(swirlAngle) * baseRadius;
      const sz = Math.sin(swirlAngle) * baseRadius;
      const sy = 0.9 + (1 - layer) * 3.8 * cloudFade + Math.sin(t * 2.2 + i * 1.3) * 0.55;

      this.smokePositions[i * 3] = sx;
      this.smokePositions[i * 3 + 1] = sy;
      this.smokePositions[i * 3 + 2] = sz;
      this.smokeSizes[i] = (6.2 + (1 - layer) * 5.8 + (i % 5) * 0.85) * (0.65 + 0.55 * cloudFade);
      this.smokeAlphas[i] = cloudFade * (0.48 + (1 - layer) * 0.34);
      this.smokeSeeds[i] = (i * 0.6180339) % 1;
      this.smokeHeats[i] = 0.28 + layer * 0.48;
    }

    // Integrate dynamic GPU tire-smoke buffers (indices 140..smokeCapacity-1)
    for (let i = vortexCount; i < this.smokeCapacity; i++) {
      const slot = this.smokeSlots[i];
      if (!slot.active) {
        this.smokeAlphas[i] = 0;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        this.smokeAlphas[i] = 0;
        continue;
      }
      const life = slot.age / slot.maxAge;
      const drag = Math.exp(-1.15 * dt);
      slot.vx *= drag;
      slot.vz *= drag;
      slot.x += slot.vx * dt;
      slot.y += slot.vy * dt;
      slot.z += slot.vz * dt;

      this.smokePositions[i * 3] = slot.x;
      this.smokePositions[i * 3 + 1] = slot.y;
      this.smokePositions[i * 3 + 2] = slot.z;
      this.smokeSizes[i] = slot.baseSize * (1 + life * 2.6);
      const fadeIn = Math.min(1, life / 0.12);
      const fadeOut = Math.pow(1 - life, 1.25);
      this.smokeAlphas[i] = fadeIn * fadeOut * (0.52 + state.smokeCloudDensity * 0.34);
      this.smokeSeeds[i] = slot.seed;
      this.smokeHeats[i] = slot.heat;
    }

    this.smokeMat.uniforms.uShockwave.value = state.smokeShockwave;
    this.smokeGeo.attributes.position.needsUpdate = true;
    this.smokeGeo.attributes.aSize.needsUpdate = true;
    this.smokeGeo.attributes.aAlpha.needsUpdate = true;
    this.smokeGeo.attributes.aSeed.needsUpdate = true;
    this.smokeGeo.attributes.aHeat.needsUpdate = true;

    // C) Bright orange drift chassis / rim sparks during S-curve & spiral tandem (2.0..6.6s)
    if (t >= 1.95 && t <= 6.8) {
      this.sparkAccum += dt * (this.isSoftwareGl ? 55 : 150);
      while (this.sparkAccum >= 1) {
        this.sparkAccum -= 1;
        // Favor cars near the front/middle of the train so sparks shine brightly in the tracking & crane shots
        const carIdx = Math.floor(Math.random() * Math.min(INTRO_CAR_COUNT, 14));
        const pose = this.poses[carIdx];
        if (!pose || pose.driftIntensity < 0.35) continue;

        const sinH = Math.sin(pose.headingRad);
        const cosH = Math.cos(pose.headingRad);
        const fwdX = -sinH;
        const fwdZ = -cosH;
        const rightX = cosH;
        const rightZ = -sinH;
        const outerSide = pose.driftAngleRad >= 0 ? 1 : -1;

        const sx = pose.x - fwdX * 1.65 + rightX * (outerSide * 0.88);
        const sz = pose.z - fwdZ * 1.65 + rightZ * (outerSide * 0.88);
        this.spawnSpark(
          sx,
          0.18 + Math.random() * 0.14,
          sz,
          -fwdX * (10 + Math.random() * 9) + rightX * outerSide * (3 + Math.random() * 5),
          2.2 + Math.random() * 4.5,
          -fwdZ * (10 + Math.random() * 9) + rightZ * outerSide * (3 + Math.random() * 5)
        );
      }
    }

    for (let i = 0; i < this.sparkCapacity; i++) {
      const s = this.sparkSlots[i];
      if (!s.active) {
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      s.vy -= 14.5 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.04, s.y + s.vy * dt);
      s.z += s.vz * dt;
      if (s.y <= 0.045 && s.vy < 0) s.vy = -s.vy * 0.42;

      const life = 1 - s.age / s.maxAge;
      _sparkDir.set(s.vx, s.vy, s.vz).normalize();
      _sparkQuat.setFromUnitVectors(_sparkUp, _sparkDir);
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.quaternion.copy(_sparkQuat);
      _dummy.scale.set(life * 0.9, 0.55 + life * 1.25, life * 0.9);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // Suppress unused helper warning
    void _axisZ;
  }

  public dispose(): void {
    this.disposed = true;
    for (const h of this.heroSlots) {
      h.rig.dispose();
    }
    this.heroSlots = [];
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.renderTarget?.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
