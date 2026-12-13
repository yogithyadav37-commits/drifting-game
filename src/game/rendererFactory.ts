import * as THREE from 'three';
import type { QualityPreset } from './graphicsPresets';
import type { RendererBackend, TimeOfDay } from './types';

export interface RendererBundle {
  renderer: THREE.WebGLRenderer;
  backend: RendererBackend;
  webGpuHardwareAvailable: boolean;
  isSoftwareGl: boolean;
  envMaps: Record<TimeOfDay, THREE.Texture>;
  dispose: () => void;
}

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, softpipe, Microsoft Basic Render)
 * so headless browsers and CPU-fallback machines automatically skip multi-pass post-processing
 * and shadow maps while preserving identical gameplay, scene composition, and lighting.
 */
export function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

/**
 * Probes for a hardware WebGPU adapter first before selecting the active rendering backend.
 * Safely returns false in browsers without WebGPU or with software fallback adapters.
 */
export async function probeWebGpuHardwareAdapter(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as {
      gpu?: {
        requestAdapter?: (options?: {
          powerPreference?: 'high-performance' | 'low-power';
        }) => Promise<{ isFallbackAdapter?: boolean } | null>;
      };
    }).gpu;
    if (!gpu || typeof gpu.requestAdapter !== 'function') {
      return false;
    }
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter || adapter.isFallbackAdapter) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Generates a bespoke HDR PMREM reflection environment tailored to Day, Dusk, or Night.
 * Replaces generic white indoor studio boxes so the car's clearcoat metallic paint,
 * glass canopy, chrome exhausts, and satin asphalt reflect authentic sky gradients,
 * warm sunset horizon ribbons, or sleek overhead stadium floodlight strips.
 */
function buildMotorsportEnvScene(mode: TimeOfDay): {
  scene: THREE.Scene;
  dispose: () => void;
} {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // Gradient sky sphere inside the virtual reflection probe
  const skyGeo = track(new THREE.SphereGeometry(40, 24, 16));
  const colors =
    mode === 'day'
      ? {
          top: 0x3b76c8,
          mid: 0x8dbce8,
          horizon: 0xdce6f0,
          ground: 0x3b4438,
          keyStrip: 0xfff8ea,
          keyIntensity: 1.45,
          rimStrip: 0xc2d8f0,
          rimIntensity: 0.62,
        }
      : mode === 'dusk'
        ? {
            top: 0x264474,
            mid: 0x5c729c,
            horizon: 0xdba072,
            ground: 0x2a2e2a,
            keyStrip: 0xffd2a4,
            keyIntensity: 1.35,
            rimStrip: 0x8eb2dc,
            rimIntensity: 0.58,
          }
        : {
            top: 0x070d1c,
            mid: 0x111b30,
            horizon: 0x1f2a42,
            ground: 0x0c1016,
            keyStrip: 0xffeacc,
            keyIntensity: 1.25,
            rimStrip: 0x7ca2d4,
            rimIntensity: 0.52,
          };

  const skyMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color(colors.top) },
        uMid: { value: new THREE.Color(colors.mid) },
        uHorizon: { value: new THREE.Color(colors.horizon) },
        uGround: { value: new THREE.Color(colors.ground) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        varying vec3 vPos;
        void main() {
          float y = vPos.y;
          vec3 col = y >= 0.0
            ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.35, y)), uTop, smoothstep(0.28, 0.85, y))
            : mix(uHorizon * 0.38, uGround, smoothstep(0.0, -0.30, y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Subtle overhead sky/stadium soft highlight strips so car clearcoat catches realistic contours
  // without creating harsh glare or washed-out reflections on track surfaces.
  const stripGeo = track(new THREE.PlaneGeometry(12, 1.1));
  const keyMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(colors.keyStrip).multiplyScalar(colors.keyIntensity),
      side: THREE.DoubleSide,
    })
  );
  const rimMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(colors.rimStrip).multiplyScalar(colors.rimIntensity),
      side: THREE.DoubleSide,
    })
  );

  const keyPositions: Array<[number, number, number]> =
    mode === 'night'
      ? [
          [-18, 16, -20],
          [20, 16, -16],
          [-20, 14, 18],
          [18, 14, 20],
        ]
      : [
          [-16, 18, -20],
          [20, 15, -16],
        ];

  for (const [x, y, z] of keyPositions) {
    const strip = new THREE.Mesh(stripGeo, keyMat);
    strip.position.set(x, y, z);
    strip.lookAt(0, 0, 0);
    envScene.add(strip);
  }

  const rimPositions: Array<[number, number, number]> = [
    [22, 12, 16],
    [-22, 11, 14],
  ];
  for (const [x, y, z] of rimPositions) {
    const strip = new THREE.Mesh(stripGeo, rimMat);
    strip.position.set(x, y, z);
    strip.lookAt(0, 0, 0);
    envScene.add(strip);
  }

  return {
    scene: envScene,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * WebGPU-probing renderer factory with seamless WebGL2 + ACES + bespoke Day/Dusk/Night
 * HDR PMREM reflection environments and built-in software-WebGL guard.
 */
export async function createRendererBundle(
  width: number,
  height: number,
  quality: QualityPreset,
  exposure: number
): Promise<RendererBundle> {
  const isSoftwareGl = detectSoftwareGl();
  const webGpuHardwareAvailable = isSoftwareGl ? false : await probeWebGpuHardwareAdapter();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.setSize(width, height);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  applyQualityToRenderer(renderer, quality, isSoftwareGl);

  // Pre-bake bespoke HDR reflection probes for Day, Dusk, and Night
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const targets: THREE.WebGLRenderTarget[] = [];
  const bake = (mode: TimeOfDay): THREE.Texture => {
    const env = buildMotorsportEnvScene(mode);
    const rt = pmrem.fromScene(env.scene, 0.035);
    env.dispose();
    targets.push(rt);
    return rt.texture;
  };

  const envMaps: Record<TimeOfDay, THREE.Texture> = {
    day: bake('day'),
    dusk: bake('dusk'),
    night: bake('night'),
  };
  pmrem.dispose();

  return {
    renderer,
    backend: 'webgl2',
    webGpuHardwareAvailable,
    isSoftwareGl,
    envMaps,
    dispose: () => {
      for (const rt of targets) rt.dispose();
      renderer.dispose();
    },
  };
}

export function applyQualityToRenderer(
  renderer: THREE.WebGLRenderer,
  quality: QualityPreset,
  isSoftwareGl: boolean
): void {
  const targetPixelRatio = isSoftwareGl
    ? 1
    : Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
  renderer.setPixelRatio(targetPixelRatio);
  renderer.shadowMap.enabled = !isSoftwareGl && quality.shadowsEnabled;
  renderer.shadowMap.needsUpdate = true;
}
