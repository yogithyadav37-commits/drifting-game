import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { computeMotionBlurAmount, type QualityPreset } from './graphicsPresets';

const RadialSpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurStrength: { value: 0.0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.46) },
    uDriftShift: { value: 0.0 },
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
    varying vec2 vUv;

    void main() {
      if (uBlurStrength <= 0.002) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 center = uCenter + vec2(uDriftShift * 0.06, 0.0);
      vec2 toEdge = vUv - center;
      float dist = length(toEdge);

      // Keep the center car & apex ahead razor-sharp; streak only the outer peripheral speed zone
      float edgeMask = smoothstep(0.19, 0.72, dist);
      float strength = uBlurStrength * edgeMask * 0.022;

      vec4 accum = texture2D(tDiffuse, vUv) * 0.28;
      accum += texture2D(tDiffuse, vUv - toEdge * strength * 0.35) * 0.20;
      accum += texture2D(tDiffuse, vUv - toEdge * strength * 0.70) * 0.16;
      accum += texture2D(tDiffuse, vUv - toEdge * strength * 1.05) * 0.12;
      accum += texture2D(tDiffuse, vUv + toEdge * strength * 0.35) * 0.12;
      accum += texture2D(tDiffuse, vUv + toEdge * strength * 0.70) * 0.07;
      accum += texture2D(tDiffuse, vUv + toEdge * strength * 1.05) * 0.05;

      gl_FragColor = accum;
    }
  `,
};

/**
 * Selective Bloom + Peripheral Speed Motion Blur post-processing pipeline.
 * Automatically bypassed on software WebGL (SwiftShader) or Low quality preset
 * so rendering always matches native ACES Filmic color output at full smoothness.
 */
export class PostProcessingPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private speedBlurPass: ShaderPass | null = null;

  private bloomActive = false;
  private motionBlurActive = false;
  private maxMotionBlur = 0.5;
  private currentBlurAmount = 0;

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
      const composer = new EffectComposer(renderer);
      composer.setSize(width, height);
      composer.setPixelRatio(renderer.getPixelRatio());

      const renderPass = new RenderPass(scene, camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
        0.46,
        0.42,
        0.9
      );
      const speedBlurPass = new ShaderPass(RadialSpeedBlurShader);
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

  public applySettings(
    quality: QualityPreset,
    bloomToggle: boolean,
    motionBlurToggle: boolean
  ): void {
    this.bloomActive = !this.isSoftwareGl && quality.bloomAllowed && bloomToggle;
    this.motionBlurActive = !this.isSoftwareGl && quality.motionBlurAllowed && motionBlurToggle;
    this.maxMotionBlur = quality.motionBlurMax;

    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomActive;
      this.bloomPass.strength = quality.bloomStrength;
      this.bloomPass.threshold = quality.bloomThreshold;
      this.bloomPass.radius = quality.bloomRadius;
    }
    if (this.speedBlurPass) {
      this.speedBlurPass.enabled = this.motionBlurActive;
      if (!this.motionBlurActive) {
        this.currentBlurAmount = 0;
        this.speedBlurPass.uniforms.uBlurStrength.value = 0;
      }
    }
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
    this.composer = null;
    this.bloomPass = null;
    this.speedBlurPass = null;
  }
}
