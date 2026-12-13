import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { computeMotionBlurAmount, type QualityPreset } from './graphicsPresets';
import type { TimeOfDay } from './types';

const CinematicSpeedShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurStrength: { value: 0.0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.45) },
    uDriftShift: { value: 0.0 },
    uVignette: { value: 0.22 },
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
    uniform vec2 uCenter;
    uniform float uDriftShift;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 center = uCenter + vec2(uDriftShift * 0.055, 0.0);
      vec2 toEdge = vUv - center;
      float dist = length(toEdge);

      vec4 col;
      if (uBlurStrength <= 0.002) {
        col = texture2D(tDiffuse, vUv);
      } else {
        // Keep the hero car and upcoming apex razor-sharp; streak the peripheral speed zone
        float edgeMask = smoothstep(0.20, 0.72, dist);
        float strength = uBlurStrength * edgeMask * 0.024;

        // Subtle motorsport lens chromatic split only on high-speed outer edges
        float caOffset = strength * 0.22;
        vec4 baseSample = texture2D(tDiffuse, vUv);
        float rEdge = texture2D(tDiffuse, vUv + toEdge * caOffset).r;
        float bEdge = texture2D(tDiffuse, vUv - toEdge * caOffset).b;
        baseSample.r = mix(baseSample.r, rEdge, 0.45);
        baseSample.b = mix(baseSample.b, bEdge, 0.45);

        col = baseSample * 0.28;
        col += texture2D(tDiffuse, vUv - toEdge * strength * 0.35) * 0.20;
        col += texture2D(tDiffuse, vUv - toEdge * strength * 0.72) * 0.16;
        col += texture2D(tDiffuse, vUv - toEdge * strength * 1.10) * 0.12;
        col += texture2D(tDiffuse, vUv + toEdge * strength * 0.35) * 0.12;
        col += texture2D(tDiffuse, vUv + toEdge * strength * 0.72) * 0.07;
        col += texture2D(tDiffuse, vUv + toEdge * strength * 1.10) * 0.05;
      }

      // Subtle cinema lens vignette framing the 3D scene without darkening HUD corners harshly
      float vig = 1.0 - smoothstep(0.54, 1.18, dist) * uVignette;
      col.rgb *= vig;

      gl_FragColor = col;
    }
  `,
};

/**
 * 4x MSAA HDR EffectComposer with Selective Bloom, Peripheral Speed Motion Blur,
 * subtle lens framing vignette, and ACES Filmic OutputPass.
 * Automatically bypassed on software WebGL (SwiftShader) or Low quality preset.
 */
export class PostProcessingPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private speedBlurPass: ShaderPass | null = null;

  private bloomActive = false;
  private motionBlurActive = false;
  private baseBloomStrength = 0.46;
  private maxMotionBlur = 0.5;
  private currentBlurAmount = 0;
  private timeOfDay: TimeOfDay = 'dusk';

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    isSoftwareGl: boolean
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;

    if (!isSoftwareGl) {
      const pr = renderer.getPixelRatio();
      const rt = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(width * pr)),
        Math.max(1, Math.floor(height * pr)),
        {
          type: THREE.HalfFloatType,
          samples: 4, // Preserve crisp hardware 4x MSAA inside EffectComposer!
        }
      );
      this.renderTarget = rt;

      const composer = new EffectComposer(renderer, rt);
      composer.setSize(width, height);
      composer.setPixelRatio(pr);

      const renderPass = new RenderPass(scene, camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
        0.46,
        0.45,
        0.92
      );
      const speedBlurPass = new ShaderPass(CinematicSpeedShader);
      const outputPass = new OutputPass();

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(speedBlurPass);
      composer.addPass(outputPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.speedBlurPass = speedBlurPass;
    }
  }

  public setTimeOfDay(mode: TimeOfDay): void {
    this.timeOfDay = mode;
    this.syncBloomMood();
  }

  private syncBloomMood(): void {
    if (!this.bloomPass || !this.speedBlurPass) return;
    // Keep selective bloom strictly on real lamps/tail-lights/sparks — zero bloom haze on walls or asphalt
    const moodScale = this.timeOfDay === 'night' ? 1.15 : this.timeOfDay === 'day' ? 0.55 : 0.85;
    this.bloomPass.strength = this.baseBloomStrength * moodScale;
    this.bloomPass.threshold = this.timeOfDay === 'day' ? 1.2 : this.timeOfDay === 'night' ? 1.02 : 1.1;
    this.speedBlurPass.uniforms.uVignette.value =
      this.timeOfDay === 'night' ? 0.16 : this.timeOfDay === 'dusk' ? 0.1 : 0.06;
  }

  public applySettings(
    quality: QualityPreset,
    bloomToggle: boolean,
    motionBlurToggle: boolean
  ): void {
    this.bloomActive = !this.isSoftwareGl && quality.bloomAllowed && bloomToggle;
    this.motionBlurActive = !this.isSoftwareGl && quality.motionBlurAllowed && motionBlurToggle;
    this.baseBloomStrength = quality.bloomStrength;
    this.maxMotionBlur = quality.motionBlurMax;

    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomActive;
      this.bloomPass.radius = quality.bloomRadius;
    }
    if (this.speedBlurPass) {
      this.speedBlurPass.enabled = this.motionBlurActive || this.bloomActive;
      if (!this.motionBlurActive) {
        this.currentBlurAmount = 0;
        this.speedBlurPass.uniforms.uBlurStrength.value = 0;
      }
    }
    this.syncBloomMood();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
    }
  }

  public updateMotion(speedKmh: number, slipAngleDeg: number, dt: number, active: boolean): void {
    if (!this.speedBlurPass || !this.motionBlurActive) return;

    const target = active
      ? computeMotionBlurAmount(speedKmh, Math.abs(slipAngleDeg), true, this.maxMotionBlur)
      : 0;
    const blend = 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
    this.currentBlurAmount += (target - this.currentBlurAmount) * blend;

    this.speedBlurPass.uniforms.uBlurStrength.value =
      this.currentBlurAmount < 0.002 ? 0 : this.currentBlurAmount;
    const shift = active ? THREE.MathUtils.clamp(slipAngleDeg / 55, -1, 1) : 0;
    this.speedBlurPass.uniforms.uDriftShift.value = shift;
  }

  public resize(width: number, height: number): void {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(Math.max(1, width), Math.max(1, height));
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, width), Math.max(1, height));
    }
  }

  public render(): void {
    if (!this.composer || (!this.bloomActive && !this.motionBlurActive)) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.renderTarget?.dispose();
    this.renderTarget = null;
    this.composer = null;
    this.bloomPass = null;
    this.speedBlurPass = null;
  }
}
