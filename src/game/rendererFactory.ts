import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { QualityPreset } from './graphicsPresets';
import type { RendererBackend } from './types';

export interface RendererBundle {
  renderer: THREE.WebGLRenderer;
  backend: RendererBackend;
  webGpuHardwareAvailable: boolean;
  isSoftwareGl: boolean;
  envRenderTarget: THREE.WebGLRenderTarget;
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
 * WebGPU-probing renderer factory with seamless WebGL2 + ACES + HDR PMREM pipeline
 * and built-in software-WebGL guard.
 *
 * Uses WebGL2 with full EffectComposer compatibility for our custom GLSL sky dome,
 * selective UnrealBloomPass, and radial speed motion blur shader while exposing
 * WebGPU hardware capability cleanly.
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

  // Studio HDR reflection probe via PMREM RoomEnvironment for metallic car clearcoat & wet asphalt sheen
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmrem.dispose();

  return {
    renderer,
    backend: 'webgl2',
    webGpuHardwareAvailable,
    isSoftwareGl,
    envRenderTarget,
    dispose: () => {
      envRenderTarget.dispose();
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
