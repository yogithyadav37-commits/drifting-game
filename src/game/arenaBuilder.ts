import * as THREE from 'three';
import { buildOuterCircuitData, type CircuitSample } from './circuitGeometry';
import type {
  ArenaMapData,
  DestructiblePropKind,
  DestructiblePropSpec,
  MinimapSegment,
  RampMapMarker,
  UnderpassZone,
} from './types';
import type { RampColliderWedge, WallColliderBox } from './rapierVehicle';
import type { QualityPreset, TimeOfDayPreset } from './graphicsPresets';

export interface ArenaBuildResult {
  group: THREE.Group;
  walls: WallColliderBox[];
  ramps: RampColliderWedge[];
  overheadBoxes: WallColliderBox[];
  destructibleProps: DestructiblePropSpec[];
  syncDestructibleProp: (
    index: number,
    pos: { x: number; y: number; z: number },
    quat: { x: number; y: number; z: number; w: number }
  ) => void;
  flushDestructibleProps: () => void;
  applyLightingPreset: (preset: TimeOfDayPreset) => void;
  applyQualityLod: (quality: QualityPreset) => void;
  mapData: ArenaMapData;
  dispose: () => void;
}

function createAsphaltTextures(
  maxAnisotropy: number,
  repeatX = 22,
  repeatY = 22
): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Authentic dry, weathered motorsport charcoal-grey tarmac (no wet mirror look!)
  aCtx.fillStyle = '#2d3138';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  // Strictly coarse matte asphalt roughness (0.90..0.97) so road never glares or blinds driver
  rCtx.fillStyle = '#ebebeb';
  rCtx.fillRect(0, 0, size, size);

  let seed = 48271;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle organic tonal weathering patches (sun-bleached aggregate vs fresher resurfaced patches)
  for (let i = 0; i < 16; i++) {
    const px = nextRand() * size;
    const py = nextRand() * size;
    const rad = 42 + nextRand() * 82;
    const lighter = nextRand() > 0.45;
    const aGrad = aCtx.createRadialGradient(px, py, rad * 0.1, px, py, rad);
    aGrad.addColorStop(0, lighter ? 'rgba(64, 69, 76, 0.24)' : 'rgba(26, 29, 34, 0.28)');
    aGrad.addColorStop(1, 'rgba(45, 49, 56, 0)');
    aCtx.fillStyle = aGrad;
    aCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);

    // Keep roughness variations subtle and strictly matte (0.86..0.96)
    const rGrad = rCtx.createRadialGradient(px, py, rad * 0.12, px, py, rad);
    rGrad.addColorStop(0, 'rgba(218, 218, 218, 0.45)');
    rGrad.addColorStop(1, 'rgba(235, 235, 235, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Subtle dark rubbered-in tire lanes (matte rubber marbling, never shiny!)
  for (let i = 0; i < 5; i++) {
    const gx = (i / 5) * size + nextRand() * 34;
    const grad = aCtx.createLinearGradient(gx - 30, 0, gx + 30, 0);
    grad.addColorStop(0, 'rgba(20, 22, 26, 0)');
    grad.addColorStop(0.5, 'rgba(20, 22, 26, 0.26)');
    grad.addColorStop(1, 'rgba(20, 22, 26, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(gx - 30, 0, 60, size);
  }

  // Fine crushed-stone aggregate & mineral grain for realistic close-up tarmac texture
  for (let i = 0; i < 28000; i++) {
    const x = nextRand() * size;
    const y = nextRand() * size;
    const stone = nextRand();
    const v =
      stone > 0.9
        ? Math.floor(66 + nextRand() * 26)
        : stone < 0.25
          ? Math.floor(28 + nextRand() * 14)
          : Math.floor(40 + nextRand() * 20);
    const sz = nextRand() > 0.84 ? 2 : 1;
    aCtx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    aCtx.fillRect(x, y, sz, sz);

    const bv = Math.floor(78 + nextRand() * 108);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, sz, sz);
  }

  // Authentic weathered tar-sealed hairline cracks
  aCtx.strokeStyle = 'rgba(18, 20, 24, 0.36)';
  aCtx.lineWidth = 1.6;
  for (let c = 0; c < 4; c++) {
    let cx = nextRand() * size;
    let cy = nextRand() * size;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 6; seg++) {
      cx += (nextRand() - 0.5) * 32;
      cy += 14 + nextRand() * 22;
      aCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(repeatX, repeatY);
  albedo.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(repeatX, repeatY);
  bump.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(repeatX, repeatY);
  roughness.anisotropy = maxAnisotropy;

  return { albedo, bump, roughness };
}

function createGrassTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Neutral-bright mowed turf base (tinted dynamically by Day/Dusk/Night preset color)
  ctx.fillStyle = '#aeb89a';
  ctx.fillRect(0, 0, size, size);

  // Subtle motorsport infield mowing bands
  for (let x = 0; x < size; x += 64) {
    ctx.fillStyle = x % 128 === 0 ? 'rgba(255, 255, 245, 0.06)' : 'rgba(20, 32, 16, 0.07)';
    ctx.fillRect(x, 0, 64, size);
  }

  let seed = 91823;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Dry earth & clover turf patches
  for (let i = 0; i < 24; i++) {
    const px = rnd() * size;
    const py = rnd() * size;
    const rad = 28 + rnd() * 64;
    const grad = ctx.createRadialGradient(px, py, rad * 0.1, px, py, rad);
    grad.addColorStop(
      0,
      rnd() > 0.45 ? 'rgba(130, 122, 92, 0.24)' : 'rgba(64, 86, 52, 0.22)'
    );
    grad.addColorStop(1, 'rgba(120, 128, 100, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Fine organic grass/soil grain
  for (let i = 0; i < 18000; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const shade = 138 + Math.floor(rnd() * 58);
    ctx.fillStyle = `rgb(${shade - 6},${shade + 6},${shade - 20})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(44, 44);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createGravelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Tan-grey motorsport pea-gravel runoff trap base
  ctx.fillStyle = '#8b8476';
  ctx.fillRect(0, 0, size, size);

  // Subtle parallel raked gravel trap grooves
  for (let x = 0; x < size; x += 14) {
    ctx.fillStyle = 'rgba(40, 36, 30, 0.14)';
    ctx.fillRect(x, 0, 5, size);
    ctx.fillStyle = 'rgba(220, 212, 198, 0.08)';
    ctx.fillRect(x + 5, 0, 4, size);
  }

  let seed = 31337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 11000; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const v = 96 + Math.floor(rnd() * 76);
    ctx.fillStyle = `rgb(${v + 4},${v},${v - 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createConcreteBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // High-visibility weathered light poured concrete (reads crisply against dark asphalt!)
  ctx.fillStyle = '#aeb4bc';
  ctx.fillRect(0, 0, w, h);

  // Subtle lower curb grime & top weathered highlight
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, 'rgba(245, 248, 252, 0.2)');
  baseGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
  baseGrad.addColorStop(1, 'rgba(35, 38, 44, 0.42)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Bold high-contrast red/white FIA motorsport safety fascia band along upper face
  const stripeY = 14;
  const stripeH = 24;
  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = (x / 64) % 2 === 0 ? '#c9342c' : '#e8ecf2';
    ctx.fillRect(x, stripeY, 64, stripeH);
  }

  // Vertical concrete Jersey-barrier panel joints
  ctx.fillStyle = 'rgba(28, 32, 38, 0.45)';
  for (let x = 0; x < w; x += 128) {
    ctx.fillRect(x, 0, 3, h);
  }

  // Authentic black rubber tire-rub scuff streaks at bumper height
  let seed = 7711;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 18; i++) {
    const sx = rnd() * w;
    const sy = 56 + rnd() * 34;
    const len = 26 + rnd() * 72;
    ctx.fillStyle = `rgba(22, 24, 28, ${0.14 + rnd() * 0.24})`;
    ctx.fillRect(sx, sy, len, 4 + rnd() * 6);
  }
  // Fine concrete surface speckles
  for (let i = 0; i < 3200; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const v = 135 + Math.floor(rnd() * 60);
    ctx.fillStyle = `rgba(${v},${v},${v + 4},0.22)`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCatchFenceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Horizontal steel tension cables
  ctx.strokeStyle = 'rgba(185, 195, 208, 0.72)';
  ctx.lineWidth = 2.2;
  for (const y of [16, 48, 80, 112]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Fine chain-link diamond wire mesh
  ctx.strokeStyle = 'rgba(160, 170, 184, 0.36)';
  ctx.lineWidth = 1.1;
  for (let i = -size; i < size * 2; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createDistanceBoardTexture(maxAnisotropy: number, metersLabel: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#eceff3';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#181c24';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 244, 180);
  ctx.fillStyle = '#141820';
  ctx.font = '800 96px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(metersLabel, 128, 102);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSponsorBoardTexture(
  maxAnisotropy: number,
  brand: string,
  sub: string,
  bgHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 24, 128);
  ctx.fillRect(0, 114, 512, 14);
  ctx.fillStyle = '#f0f3f7';
  ctx.font = '800 50px "Chakra Petch", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(brand, 44, 54);
  ctx.fillStyle = 'rgba(240,243,247,0.75)';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText(sub, 46, 94);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createGlowHaloTexture(innerRgba: string, midRgba: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.28, midRgba);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTwilightSkyDome(): {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
} {
  const geometry = new THREE.SphereGeometry(720, 36, 22);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.38, 0.11, -0.92).normalize() },
      uZenithColor: { value: new THREE.Color(0x111a34) },
      uMidSkyColor: { value: new THREE.Color(0x253258) },
      uHorizonColor: { value: new THREE.Color(0x5c3c5a) },
      uSunsetColor: { value: new THREE.Color(0xe8693c) },
      uSunCoreColor: { value: new THREE.Color(0xffd7a8) },
      uCloudTint: { value: new THREE.Color(0x5c4a7a) },
      uCloudStrength: { value: 0.18 },
      uSunsetSpreadStrength: { value: 0.85 },
      uStarsStrength: { value: 0.16 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunsetColor;
      uniform vec3 uSunCoreColor;
      uniform vec3 uCloudTint;
      uniform float uCloudStrength;
      uniform float uSunsetSpreadStrength;
      uniform float uStarsStrength;
      varying vec3 vWorldDir;

      float hashStar(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Layered sky dome gradient (adapts seamlessly across Day, Dusk & Night)
        vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uZenithColor, smoothstep(0.22, 0.78, h));

        // Warm horizon atmospheric scatter / sunset glow band
        float sunDot = max(dot(dir, uSunDir), 0.0);
        float horizonBand = exp(-abs(dir.y - 0.04) * 6.2);
        float sunsetSpread = pow(sunDot, 2.0) * horizonBand;
        sky += uSunsetColor * sunsetSpread * uSunsetSpreadStrength;

        // Crisp natural solar disc + soft Mie atmospheric halo
        float sunHalo = pow(sunDot, 96.0) * 0.22 + pow(sunDot, 16.0) * 0.075;
        float sunDisc = smoothstep(0.99968, 0.99992, sunDot) * 0.95;
        sky += uSunCoreColor * (sunHalo + sunDisc);

        // Organic layered high-altitude clouds with subtle sunlit silver/gold rims
        vec2 cUv = dir.xz / (h + 0.24);
        float c1 = sin(cUv.x * 1.25 + cUv.y * 0.6) * 0.5 + 0.5;
        float c2 = sin(cUv.x * 2.7 - cUv.y * 1.7 + 1.4) * 0.5 + 0.5;
        float c3 = cos(cUv.x * 0.72 - cUv.y * 2.3 + 2.7) * 0.5 + 0.5;
        float c4 = sin(cUv.x * 4.8 + cUv.y * 3.1 - 0.8) * 0.5 + 0.5;
        float cloudDensity = c1 * 0.42 + c2 * 0.28 + c3 * 0.18 + c4 * 0.12;
        float cloudMask = smoothstep(0.05, 0.2, h) * (1.0 - smoothstep(0.36, 0.78, h));
        float cloudAlpha = smoothstep(0.54, 0.86, cloudDensity) * cloudMask * uCloudStrength;
        vec3 cloudBase = mix(uCloudTint * 0.88, uCloudTint * 1.12, smoothstep(0.54, 0.82, cloudDensity));
        vec3 cloudTint = mix(cloudBase, uSunCoreColor, pow(sunDot, 2.4) * 0.52);
        sky = mix(sky, cloudTint, cloudAlpha);

        // Crisp procedural night starfield in the upper dome hemisphere
        if (uStarsStrength > 0.01 && h > 0.14) {
          vec2 starUv = vec2(atan(dir.z, dir.x) * 44.0, asin(clamp(dir.y, -1.0, 1.0)) * 88.0);
          vec2 cell = floor(starUv);
          vec2 f = fract(starUv) - 0.5;
          float rnd = hashStar(cell);
          if (rnd > 0.968) {
            float d = length(f);
            float brightness = smoothstep(0.24, 0.02, d) * smoothstep(0.14, 0.42, h);
            sky += vec3(0.84, 0.90, 1.0) * brightness * uStarsStrength * (0.55 + 0.45 * fract(rnd * 91.7));
          }
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, geometry, material };
}

function buildMountainRidgeRingGeometry(
  radius: number,
  segments: number,
  minHeight: number,
  maxHeight: number,
  seedOffset: number
): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const colors = new Float32Array((segments + 1) * 2 * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const x = Math.cos(theta) * radius;
    const z = Math.sin(theta) * radius;

    // Smooth layered ridge harmonics (realistic coastal mountain silhouette, zero spiky cones)
    const ridge =
      0.46 * Math.sin(theta * 3.0 + seedOffset) +
      0.28 * Math.sin(theta * 7.0 - seedOffset * 1.7) +
      0.16 * Math.cos(theta * 13.0 + seedOffset * 2.3) +
      0.1 * Math.sin(theta * 23.0 + seedOffset * 0.9);
    const normH = THREE.MathUtils.clamp(ridge * 0.5 + 0.5, 0, 1);
    const peakY = minHeight + normH * normH * (maxHeight - minHeight);
    const ridgeFaceShade = 0.5 + 0.5 * Math.cos(theta * 7.0 - seedOffset * 1.7);

    const vIdx = i * 2;
    // Bottom skirt slightly below ground — misty atmospheric horizon base
    positions[vIdx * 3] = x;
    positions[vIdx * 3 + 1] = -3;
    positions[vIdx * 3 + 2] = z;
    colors[vIdx * 3] = 0.96;
    colors[vIdx * 3 + 1] = 0.94;
    colors[vIdx * 3 + 2] = 1.0;

    // Sculpted ridge crest with subtle facet & altitude shading
    positions[(vIdx + 1) * 3] = x * 1.03;
    positions[(vIdx + 1) * 3 + 1] = peakY;
    positions[(vIdx + 1) * 3 + 2] = z * 1.03;
    const crestTone = 0.54 + normH * 0.24 + ridgeFaceShade * 0.14;
    colors[(vIdx + 1) * 3] = crestTone * 0.94;
    colors[(vIdx + 1) * 3 + 1] = crestTone * 0.97;
    colors[(vIdx + 1) * 3 + 2] = Math.min(1.0, crestTone * 1.08);

    if (i < segments) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      // Inward-facing winding toward arena center
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createGantryBannerTexture(
  maxAnisotropy: number,
  headline = 'APEX DRIFT · PAD 01'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e1015';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#FF3B30';
  ctx.fillRect(0, 0, canvas.width, 14);
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);

  ctx.fillStyle = '#FF3B30';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(36 + i * 32, 34);
    ctx.lineTo(56 + i * 32, 34);
    ctx.lineTo(38 + i * 32, 154);
    ctx.lineTo(18 + i * 32, 154);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(canvas.width - 36 - i * 32, 34);
    ctx.lineTo(canvas.width - 56 - i * 32, 34);
    ctx.lineTo(canvas.width - 38 - i * 32, 154);
    ctx.lineTo(canvas.width - 18 - i * 32, 154);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#F2F4F8';
  ctx.font = '700 58px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headline, canvas.width / 2, canvas.height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCheckeredStartTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#E8ECF2' : '#12151C';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCornerChevronBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#FF3B30';
  for (let i = 0; i < 4; i++) {
    const ox = 28 + i * 120;
    ctx.beginPath();
    ctx.moveTo(ox, 16);
    ctx.lineTo(ox + 56, 16);
    ctx.lineTo(ox + 92, 64);
    ctx.lineTo(ox + 56, 112);
    ctx.lineTo(ox, 112);
    ctx.lineTo(ox + 36, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRampDeckTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#262b34';
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 0; y < 512; y += 16) {
    ctx.fillRect(0, y, 512, 4);
  }

  ctx.fillStyle = '#E6EAF0';
  ctx.fillRect(24, 0, 14, 512);
  ctx.fillRect(512 - 38, 0, 14, 512);

  ctx.fillStyle = '#FF3B30';
  for (let row = 0; row < 4; row++) {
    const cy = 92 + row * 112;
    ctx.beginPath();
    ctx.moveTo(256, cy - 38);
    ctx.lineTo(392, cy + 16);
    ctx.lineTo(392, cy + 48);
    ctx.lineTo(256, cy - 6);
    ctx.lineTo(120, cy + 48);
    ctx.lineTo(120, cy + 16);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#FF3B30';
  ctx.fillRect(0, 0, 512, 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContainerWallTexture(maxAnisotropy: number, baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let x = 24; x < canvas.width - 24; x += 28) {
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(x, 18, 10, canvas.height - 36);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 10, 18, 6, canvas.height - 36);
  }

  ctx.fillStyle = 'rgba(10,12,16,0.48)';
  ctx.fillRect(0, 0, canvas.width, 20);
  ctx.fillRect(0, canvas.height - 20, canvas.width, 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContainerPlacardTexture(
  maxAnisotropy: number,
  codeLabel: string,
  subLabel = 'DRIFT UNDERPASS · CLEARANCE 2.5M'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 200;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#FF3B30';
  ctx.fillRect(0, 0, 22, canvas.height);
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);

  ctx.fillStyle = '#F2F4F8';
  ctx.font = '700 66px "Chakra Petch", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(codeLabel, 54, 78);

  ctx.fillStyle = 'rgba(242,244,248,0.82)';
  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.fillText(subLabel, 56, 148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHazardChevronTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14171e';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#FF3B30';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i - 100, 256);
    ctx.lineTo(i - 124, 256);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds an upward-facing flat ribbon BufferGeometry along a closed circuit loop.
 */
function buildClosedRibbonGeometry(
  samples: CircuitSample[],
  innerOffsetM: number,
  outerOffsetM: number,
  yHeight: number,
  uvLengthScale = 0.08
): THREE.BufferGeometry {
  const n = samples.length;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const normals = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const vCoord = i === n ? (samples[n - 1].s + 9) * uvLengthScale : s.s * uvLengthScale;

    const ix = s.x + s.nx * innerOffsetM;
    const iz = s.z + s.nz * innerOffsetM;
    const ox = s.x + s.nx * outerOffsetM;
    const oz = s.z + s.nz * outerOffsetM;

    const vIdx = i * 2;
    positions[vIdx * 3] = ix;
    positions[vIdx * 3 + 1] = yHeight;
    positions[vIdx * 3 + 2] = iz;

    positions[(vIdx + 1) * 3] = ox;
    positions[(vIdx + 1) * 3 + 1] = yHeight;
    positions[(vIdx + 1) * 3 + 2] = oz;

    normals[vIdx * 3 + 1] = 1;
    normals[(vIdx + 1) * 3 + 1] = 1;

    uvs[vIdx * 2] = 0;
    uvs[vIdx * 2 + 1] = vCoord;
    uvs[(vIdx + 1) * 2] = 1;
    uvs[(vIdx + 1) * 2 + 1] = vCoord;

    if (i < n) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      // Verified upward (+Y) winding for clockwise XZ loop
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the Phase 1 Drift Proving Ground + Connected ~1.35 km Outer Drift Circuit!
 * Central Stunt & Skidpad Arena opens seamlessly via North & South 29m Motorsport Portals
 * directly onto a wide 26m flowing drift circuit with 3D apex kerbs, corner chevron boards,
 * start/finish gantry, 6 outer clipping zones, 5 drift-under containers, and 6 jump ramps.
 */
export function buildProvingGroundArena(maxAnisotropy: number): ArenaBuildResult {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const walls: WallColliderBox[] = [];
  const ramps: RampColliderWedge[] = [];
  const overheadBoxes: WallColliderBox[] = [];
  const underpassZones: UnderpassZone[] = [];
  const rampMarkers: RampMapMarker[] = [];
  const minimapSegments: MinimapSegment[] = [];

  const circuit = buildOuterCircuitData(144);
  const dummy = new THREE.Object3D();

  // --- 1. Twilight Sunset Sky Dome, Layered Mountain Ridges & Dusk Terrain ---
  const skyDome = createTwilightSkyDome();
  track(skyDome.geometry);
  track(skyDome.material);
  group.add(skyDome.mesh);

  const grassTex = track(createGrassTerrainTexture(maxAnisotropy));
  const outerGroundMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x46523d,
      map: grassTex,
      roughness: 0.97,
      metalness: 0.0,
      envMapIntensity: 0.06,
    })
  );
  const outerGroundGeo = track(new THREE.PlaneGeometry(1400, 1400));
  outerGroundGeo.rotateX(-Math.PI / 2);
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.position.y = -0.06;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Far coastal mountain ridge ring + closer forested foothills for authentic circuit depth
  const farRidgeGeo = track(buildMountainRidgeRingGeometry(520, 128, 22, 82, 0.9));
  const farRidgeMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x4c5870,
      vertexColors: true,
      side: THREE.DoubleSide,
    })
  );
  const farRidgeMesh = new THREE.Mesh(farRidgeGeo, farRidgeMat);
  group.add(farRidgeMesh);

  const nearRidgeGeo = track(buildMountainRidgeRingGeometry(385, 112, 10, 44, 3.4));
  const nearRidgeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x37433c,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.08,
      side: THREE.DoubleSide,
    })
  );
  group.add(new THREE.Mesh(nearRidgeGeo, nearRidgeMat));

  // Distant aviation warning beacons (visible at Night only)
  const beaconMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff5238,
      fog: false,
    })
  );
  const beaconGeo = track(new THREE.BoxGeometry(0.85, 0.85, 0.85));
  const beaconCount = 16;
  const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, beaconCount);
  for (let i = 0; i < beaconCount; i++) {
    const a = (i / beaconCount) * Math.PI * 2 + 0.12;
    const r = 374 + (i % 3) * 18;
    const h = 24 + ((i * 19) % 18);
    dummy.position.set(Math.cos(a) * r, h, Math.sin(a) * r);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    beaconInst.setMatrixAt(i, dummy.matrix);
  }
  beaconInst.computeBoundingSphere();
  group.add(beaconInst);

  // --- 2. Central Weathered Dry Asphalt Proving Ground Pad + Realistic Matte Materials ---
  const { albedo, bump, roughness: asphaltRough } = createAsphaltTextures(maxAnisotropy, 22, 22);
  track(albedo);
  track(bump);
  track(asphaltRough);

  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: albedo,
      bumpMap: bump,
      bumpScale: 0.055,
      roughnessMap: asphaltRough,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14,
    })
  );

  const padRadius = 80;
  const padGeo = track(new THREE.CylinderGeometry(padRadius, padRadius, 0.1, 32));
  const padMesh = new THREE.Mesh(padGeo, asphaltMat);
  padMesh.position.y = -0.05;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  // High-visibility weathered light concrete Jersey barrier material with FIA fascia & tire rubs
  const concreteBarrierTex = track(createConcreteBarrierTexture(maxAnisotropy));
  concreteBarrierTex.repeat.set(3, 1);
  const barrierMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteBarrierTex,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.12,
    })
  );
  const concreteSolidMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa4aab3,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.12,
    })
  );
  const redStripMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcf322a,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.15,
    })
  );
  const whiteStripMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e6ec,
      roughness: 0.8,
      metalness: 0.0,
      envMapIntensity: 0.15,
    })
  );
  const trussMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      metalness: 0.45,
      roughness: 0.62,
      envMapIntensity: 0.3,
    })
  );
  const galvanizedPostMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7b838e,
      metalness: 0.45,
      roughness: 0.58,
      envMapIntensity: 0.25,
    })
  );
  const catchFenceTex = track(createCatchFenceTexture(maxAnisotropy));
  catchFenceTex.repeat.set(6, 2);
  const catchFenceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2cad4,
      map: catchFenceTex,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0.2,
      envMapIntensity: 0.15,
      depthWrite: false,
    })
  );
  const gantryGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc342b,
      emissive: 0xdc342b,
      emissiveIntensity: 0.95,
      roughness: 0.4,
    })
  );

  // --- 3. Central Arena Perimeter Concrete Jersey Walls + Catch-Fence with Open North/South Portals ---
  const barrierRadius = 76;
  const wallSegments = 16;
  const boundaryPts: Array<[number, number]> = [];
  const wallLen = 2 * barrierRadius * Math.sin(Math.PI / wallSegments) + 0.6;
  const wallGeo = track(new THREE.BoxGeometry(wallLen, 1.35, 1.4));
  const topStripGeo = track(new THREE.BoxGeometry(wallLen * 0.48, 0.2, 1.44));
  const arenaFenceGeo = track(new THREE.PlaneGeometry(wallLen, 1.85));
  const fencePostGeo = track(new THREE.CylinderGeometry(0.06, 0.07, 1.95, 6));

  // Rotate segment layout by PI/16 so segment midpoints align flush with exact North (-Z) and South (+Z)
  const angleShift = Math.PI / wallSegments;
  for (let i = 0; i < wallSegments; i++) {
    const a0 = (i / wallSegments) * Math.PI * 2 - angleShift;
    const a1 = ((i + 1) / wallSegments) * Math.PI * 2 - angleShift;
    const mid = (a0 + a1) * 0.5;
    boundaryPts.push([Math.cos(a0) * barrierRadius, Math.sin(a0) * barrierRadius]);

    const wx = Math.cos(mid) * barrierRadius;
    const wz = Math.sin(mid) * barrierRadius;

    // Open flush North (x≈0, z<0) and South (x≈0, z>0) portals into the Outer Drift Circuit!
    if (Math.abs(wx) < 12 && Math.abs(wz) > 65) {
      continue;
    }

    const rotY = -mid + Math.PI / 2;
    const wallMesh = new THREE.Mesh(wallGeo, barrierMat);
    wallMesh.position.set(wx, 0.675, wz);
    wallMesh.rotation.y = rotY;
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    group.add(wallMesh);

    const strip = new THREE.Mesh(topStripGeo, i % 2 === 0 ? redStripMat : whiteStripMat);
    strip.position.set(wx, 1.32, wz);
    strip.rotation.y = rotY;
    group.add(strip);

    // Motorsport steel catch-fence rising cleanly above the concrete barrier
    const fenceMesh = new THREE.Mesh(arenaFenceGeo, catchFenceMat);
    fenceMesh.position.set(wx, 2.28, wz);
    fenceMesh.rotation.y = rotY;
    group.add(fenceMesh);

    const postX0 = Math.cos(a0) * barrierRadius;
    const postZ0 = Math.sin(a0) * barrierRadius;
    const postMesh = new THREE.Mesh(fencePostGeo, galvanizedPostMat);
    postMesh.position.set(postX0, 2.3, postZ0);
    group.add(postMesh);

    walls.push({
      x: wx,
      y: 5.5,
      z: wz,
      halfX: wallLen * 0.5,
      halfY: 5.5,
      halfZ: 0.72,
      rotY,
    });
  }
  minimapSegments.push({ points: boundaryPts, closed: true, kind: 'boundary' });

  // Paved North & South Connector Runways + Overhead Portal Archways linking Arena <-> Outer Circuit
  const connectorAsphaltGeo = track(new THREE.PlaneGeometry(circuit.portalHalfWidthM * 2 + 1.2, 74));
  connectorAsphaltGeo.rotateX(-Math.PI / 2);
  const paintLineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdce1e8,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.1,
      transparent: true,
      opacity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const clipZoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc8382e,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.1,
      transparent: true,
      opacity: 0.38,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const gridAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc93028,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.1,
      transparent: true,
      opacity: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  for (const endSign of [-1, 1]) {
    const runway = new THREE.Mesh(connectorAsphaltGeo, asphaltMat);
    runway.position.set(0, -0.008, endSign * 107);
    runway.receiveShadow = true;
    group.add(runway);

    // Connector lane dashes leading smoothly out to the Outer Circuit
    const dashGeo = track(new THREE.PlaneGeometry(0.32, 3.6));
    dashGeo.rotateX(-Math.PI / 2);
    for (let zOff = 82; zOff <= 126; zOff += 8) {
      const dash = new THREE.Mesh(dashGeo, paintLineMat);
      dash.position.set(0, 0.022, endSign * zOff);
      group.add(dash);
    }

    // Overhead Portal Archway ("OUTER CIRCUIT · NORTH GATE" & "SOUTH GATE")
    const gateTex = track(
      createGantryBannerTexture(
        maxAnisotropy,
        endSign < 0 ? 'OUTER CIRCUIT · NORTH GATE' : 'OUTER CIRCUIT · SOUTH GATE'
      )
    );
    const gateMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: gateTex,
        emissive: 0x220806,
        emissiveIntensity: 0.35,
        roughness: 0.4,
        metalness: 0.15,
      })
    );
    const portalGroup = new THREE.Group();
    portalGroup.position.set(0, 0, endSign * 76);

    const pLegGeo = track(new THREE.BoxGeometry(1.0, 9.6, 1.0));
    for (const sx of [-1, 1]) {
      const pLeg = new THREE.Mesh(pLegGeo, trussMat);
      pLeg.position.set(sx * (circuit.portalHalfWidthM + 0.5), 4.8, 0);
      portalGroup.add(pLeg);
    }
    const pBeam = new THREE.Mesh(
      track(new THREE.BoxGeometry(circuit.portalHalfWidthM * 2 + 2.2, 2.2, 1.1)),
      gateMat
    );
    pBeam.position.set(0, 8.6, 0);
    portalGroup.add(pBeam);

    const pLight = new THREE.Mesh(
      track(new THREE.BoxGeometry(circuit.portalHalfWidthM * 2 - 1.5, 0.16, 1.2)),
      gantryGlowMat
    );
    pLight.position.set(0, 7.45, 0);
    portalGroup.add(pLight);

    group.add(portalGroup);

    minimapSegments.push({
      points: [
        [0, endSign * 74],
        [0, endSign * 142],
      ],
      closed: false,
      kind: 'circuit_road',
    });
  }

  // Connector corridor side guardrails (visual + Rapier colliders)
  for (const cw of circuit.connectorWalls) {
    const cGeo = track(new THREE.BoxGeometry(cw.length, 1.35, 1.3));
    const cMesh = new THREE.Mesh(cGeo, barrierMat);
    cMesh.position.set(cw.x, 0.675, cw.z);
    cMesh.rotation.y = cw.rotY;
    cMesh.receiveShadow = true;
    group.add(cMesh);

    const cStrip = new THREE.Mesh(
      track(new THREE.BoxGeometry(cw.length, 0.2, 1.36)),
      redStripMat
    );
    cStrip.position.set(cw.x, 1.29, cw.z);
    cStrip.rotation.y = cw.rotY;
    group.add(cStrip);

    walls.push({
      x: cw.x,
      y: 5.5,
      z: cw.z,
      halfX: cw.length * 0.5,
      halfY: 5.5,
      halfZ: 0.7,
      rotY: cw.rotY,
    });
  }

  // --- 4. Full ~1.35 km Outer Drift Circuit (Asphalt, Shoulders, Edge Lines, 3D Kerbs, Chevrons, Walls) ---
  const {
    albedo: circuitAlbedo,
    bump: circuitBump,
    roughness: circuitRough,
  } = createAsphaltTextures(maxAnisotropy, 3, 1);
  track(circuitAlbedo);
  track(circuitBump);
  track(circuitRough);

  const circuitAsphaltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: circuitAlbedo,
      bumpMap: circuitBump,
      bumpScale: 0.055,
      roughnessMap: circuitRough,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.14,
    })
  );
  // Raked tan-grey pea-gravel runoff traps bordering the entire Outer Drift Circuit!
  const gravelTex = track(createGravelTexture(maxAnisotropy));
  const shoulderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gravelTex,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.08,
    })
  );

  // Raked gravel trap apron + main 26m-wide matte dry drift tarmac ribbon
  const apronGeo = track(
    buildClosedRibbonGeometry(circuit.samples, -circuit.wallOffsetM, circuit.wallOffsetM, -0.022, 0.08)
  );
  const apronMesh = new THREE.Mesh(apronGeo, shoulderMat);
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  const roadGeo = track(
    buildClosedRibbonGeometry(
      circuit.samples,
      -circuit.roadHalfWidthM,
      circuit.roadHalfWidthM,
      0.0,
      0.08
    )
  );
  const roadMesh = new THREE.Mesh(roadGeo, circuitAsphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Crisp outer & inner white track edge stripes
  const outerEdgeGeo = track(
    buildClosedRibbonGeometry(
      circuit.samples,
      circuit.roadHalfWidthM - 0.36,
      circuit.roadHalfWidthM,
      0.018,
      0.1
    )
  );
  const innerEdgeGeo = track(
    buildClosedRibbonGeometry(
      circuit.samples,
      -circuit.roadHalfWidthM,
      -circuit.roadHalfWidthM + 0.36,
      0.018,
      0.1
    )
  );
  group.add(new THREE.Mesh(outerEdgeGeo, paintLineMat));
  group.add(new THREE.Mesh(innerEdgeGeo, paintLineMat));

  // Instanced center racing dashes around the entire outer loop
  const centerDashGeo = track(new THREE.PlaneGeometry(0.28, 3.8));
  centerDashGeo.rotateX(-Math.PI / 2);
  const centerDashCount = Math.floor(circuit.samples.length / 2);
  const centerDashes = new THREE.InstancedMesh(centerDashGeo, paintLineMat, centerDashCount);
  for (let i = 0; i < centerDashCount; i++) {
    const s = circuit.samples[i * 2];
    dummy.position.set(s.x, 0.02, s.z);
    dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    centerDashes.setMatrixAt(i, dummy.matrix);
  }
  centerDashes.computeBoundingSphere();
  group.add(centerDashes);

  // Instanced 3D Alternating Red & White Apex Kerbs along curved corners!
  const redKerbs: THREE.Matrix4[] = [];
  const whiteKerbs: THREE.Matrix4[] = [];
  const chevronBoards: Array<{ x: number; z: number; rotY: number }> = [];

  for (let i = 0; i < circuit.samples.length; i++) {
    const s = circuit.samples[i];
    const absCurv = Math.abs(s.curvature);
    if (absCurv > 0.0048) {
      // Place 3D apex kerbs on BOTH edges of high-curvature corners
      const apexSide = s.curvature > 0 ? -1 : 1;
      for (const sideSign of [apexSide, -apexSide]) {
        const kx = s.x + s.nx * (circuit.roadHalfWidthM + 0.8) * sideSign;
        const kz = s.z + s.nz * (circuit.roadHalfWidthM + 0.8) * sideSign;
        // Skip kerb right across North/South open portal mouths
        if (sideSign < 0 && Math.abs(kx) < circuit.portalHalfWidthM + 3 && Math.abs(kz) > 95) {
          continue;
        }
        dummy.position.set(kx, 0.09, kz);
        dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        if (i % 2 === 0) {
          redKerbs.push(dummy.matrix.clone());
        } else {
          whiteKerbs.push(dummy.matrix.clone());
        }
      }

      // Place high-contrast glowing corner chevron boards on the outer apex barrier every 3rd sample
      if (i % 3 === 0 && absCurv > 0.0068) {
        const outerCornerSide = s.curvature > 0 ? 1 : -1;
        const bx = s.x + s.nx * (circuit.wallOffsetM - 0.5) * outerCornerSide;
        const bz = s.z + s.nz * (circuit.wallOffsetM - 0.5) * outerCornerSide;
        if (!(outerCornerSide < 0 && Math.abs(bx) < circuit.portalHalfWidthM + 4 && Math.abs(bz) > 95)) {
          // Face inward toward oncoming cars
          const rotY = Math.atan2(-s.nx * outerCornerSide, -s.nz * outerCornerSide);
          chevronBoards.push({ x: bx, z: bz, rotY });
        }
      }
    }
  }

  const kerbGeo = track(new THREE.BoxGeometry(1.5, 0.16, 4.6));
  if (redKerbs.length > 0) {
    const rkMesh = new THREE.InstancedMesh(kerbGeo, redStripMat, redKerbs.length);
    redKerbs.forEach((m, idx) => rkMesh.setMatrixAt(idx, m));
    rkMesh.computeBoundingSphere();
    group.add(rkMesh);
  }
  if (whiteKerbs.length > 0) {
    const wkMesh = new THREE.InstancedMesh(kerbGeo, whiteStripMat, whiteKerbs.length);
    whiteKerbs.forEach((m, idx) => wkMesh.setMatrixAt(idx, m));
    wkMesh.computeBoundingSphere();
    group.add(wkMesh);
  }

  // Baked Matte Rubber Drift-Line Grooves through every Outer Circuit corner (zero glare, authentic rubber marbling)
  const grooveMatrices: THREE.Matrix4[] = [];
  const tireWallMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < circuit.samples.length; i++) {
    const s = circuit.samples[i];
    const absCurv = Math.abs(s.curvature);
    if (absCurv > 0.0044) {
      const outerSide = s.curvature > 0 ? 1 : -1;
      const yaw = Math.atan2(s.tx, s.tz);
      // Twin rear-tire scrubbed rubber drift arcs near the outer clipping line
      for (const trackOff of [-0.95, 0.95]) {
        const latOff = outerSide * (circuit.roadHalfWidthM * 0.46) + trackOff;
        dummy.position.set(s.x + s.nx * latOff, 0.014, s.z + s.nz * latOff);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        grooveMatrices.push(dummy.matrix.clone());
      }

      // Protective stacked rubber tire-wall cushions lining outer hairpin concrete barriers
      if (absCurv > 0.0068) {
        const twX = s.x + s.nx * (circuit.wallOffsetM - 1.35) * outerSide;
        const twZ = s.z + s.nz * (circuit.wallOffsetM - 1.35) * outerSide;
        if (!(outerSide < 0 && Math.abs(twX) < circuit.portalHalfWidthM + 4 && Math.abs(twZ) > 95)) {
          for (const stepAlong of [-1.8, 0, 1.8]) {
            dummy.position.set(twX + s.tx * stepAlong, 0.56, twZ + s.tz * stepAlong);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            tireWallMatrices.push(dummy.matrix.clone());
          }
        }
      }
    }
  }

  if (grooveMatrices.length > 0) {
    const grooveGeo = track(new THREE.PlaneGeometry(0.68, 9.4));
    grooveGeo.rotateX(-Math.PI / 2);
    const grooveMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x15171b,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.05,
        transparent: true,
        opacity: 0.34,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const grooveInst = new THREE.InstancedMesh(grooveGeo, grooveMat, grooveMatrices.length);
    grooveMatrices.forEach((m, idx) => grooveInst.setMatrixAt(idx, m));
    grooveInst.computeBoundingSphere();
    group.add(grooveInst);
  }

  if (tireWallMatrices.length > 0) {
    const tireWallGeo = track(new THREE.CylinderGeometry(0.56, 0.58, 1.12, 12));
    const tireWallMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1c1f24,
        roughness: 0.92,
        metalness: 0.04,
        envMapIntensity: 0.08,
      })
    );
    const tireWallInst = new THREE.InstancedMesh(tireWallGeo, tireWallMat, tireWallMatrices.length);
    tireWallMatrices.forEach((m, idx) => tireWallInst.setMatrixAt(idx, m));
    tireWallInst.computeBoundingSphere();
    group.add(tireWallInst);
  }

  if (chevronBoards.length > 0) {
    const chevronTex = track(createCornerChevronBoardTexture(maxAnisotropy));
    const chevronMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: chevronTex,
        emissive: 0x380c09,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      })
    );
    const chevronGeo = track(new THREE.BoxGeometry(6.8, 1.55, 0.22));
    const chevMesh = new THREE.InstancedMesh(chevronGeo, chevronMat, chevronBoards.length);
    chevronBoards.forEach((b, idx) => {
      dummy.position.set(b.x, 2.05, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chevMesh.setMatrixAt(idx, dummy.matrix);
    });
    chevMesh.computeBoundingSphere();
    group.add(chevMesh);
  }

  // Instanced Circuit Concrete Jersey Walls + Catch-Fence + Top Accent Rail + Exact Rapier Wall Colliders
  const cWallGeo = track(new THREE.BoxGeometry(1, 1.35, 1.2));
  const cRailGeo = track(new THREE.BoxGeometry(1, 0.18, 1.26));
  const cFenceGeo = track(new THREE.PlaneGeometry(1, 1.75));
  const cFenceTex = track(createCatchFenceTexture(maxAnisotropy));
  cFenceTex.repeat.set(2, 1.5);
  const cFenceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2cad4,
      map: cFenceTex,
      transparent: true,
      opacity: 0.64,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.2,
      envMapIntensity: 0.14,
      depthWrite: false,
    })
  );
  const circuitWallInst = new THREE.InstancedMesh(cWallGeo, barrierMat, circuit.walls.length);
  circuitWallInst.receiveShadow = true;
  const redRails: THREE.Matrix4[] = [];
  const whiteRails: THREE.Matrix4[] = [];
  const outerFenceMats: THREE.Matrix4[] = [];
  const fencePostMats: THREE.Matrix4[] = [];

  circuit.walls.forEach((w, idx) => {
    dummy.position.set(w.x, 0.675, w.z);
    dummy.rotation.set(0, w.rotY, 0);
    dummy.scale.set(w.length, 1, 1);
    dummy.updateMatrix();
    circuitWallInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(w.x, 1.32, w.z);
    dummy.updateMatrix();
    if (idx % 2 === 0) {
      redRails.push(dummy.matrix.clone());
    } else {
      whiteRails.push(dummy.matrix.clone());
    }

    if (w.side === 'outer') {
      dummy.position.set(w.x, 2.24, w.z);
      dummy.rotation.set(0, w.rotY, 0);
      dummy.scale.set(w.length, 1, 1);
      dummy.updateMatrix();
      outerFenceMats.push(dummy.matrix.clone());

      if (idx % 2 === 0) {
        dummy.position.set(w.x, 2.26, w.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fencePostMats.push(dummy.matrix.clone());
      }
    }

    walls.push({
      x: w.x,
      y: w.side === 'outer' ? 5.5 : 4.0,
      z: w.z,
      halfX: w.length * 0.5,
      halfY: w.side === 'outer' ? 5.5 : 4.0,
      halfZ: 0.65,
      rotY: w.rotY,
    });
  });
  circuitWallInst.computeBoundingSphere();
  group.add(circuitWallInst);

  if (redRails.length > 0) {
    const rMesh = new THREE.InstancedMesh(cRailGeo, redStripMat, redRails.length);
    redRails.forEach((m, idx) => rMesh.setMatrixAt(idx, m));
    rMesh.computeBoundingSphere();
    group.add(rMesh);
  }
  if (whiteRails.length > 0) {
    const wMesh = new THREE.InstancedMesh(cRailGeo, whiteStripMat, whiteRails.length);
    whiteRails.forEach((m, idx) => wMesh.setMatrixAt(idx, m));
    wMesh.computeBoundingSphere();
    group.add(wMesh);
  }
  if (outerFenceMats.length > 0) {
    const fMesh = new THREE.InstancedMesh(cFenceGeo, cFenceMat, outerFenceMats.length);
    outerFenceMats.forEach((m, idx) => fMesh.setMatrixAt(idx, m));
    fMesh.computeBoundingSphere();
    group.add(fMesh);
  }
  if (fencePostMats.length > 0) {
    const fpMesh = new THREE.InstancedMesh(fencePostGeo, galvanizedPostMat, fencePostMats.length);
    fencePostMats.forEach((m, idx) => fpMesh.setMatrixAt(idx, m));
    fpMesh.computeBoundingSphere();
    group.add(fpMesh);
  }

  // Real-world braking / drift-initiation distance marker boards (150m, 100m, 50m) approaching key turns
  const distLabels = ['150', '100', '50'];
  const distMats = distLabels.map((lbl) => {
    const t = track(createDistanceBoardTexture(maxAnisotropy, lbl));
    return track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: t,
        roughness: 0.82,
        metalness: 0.0,
        envMapIntensity: 0.12,
      })
    );
  });
  const distBoardGeo = track(new THREE.BoxGeometry(1.5, 1.1, 0.12));
  const distPostGeo = track(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6));
  const cornerApproachStarts = [6, 36, 72, 110];
  for (const startIdx of cornerApproachStarts) {
    for (let d = 0; d < 3; d++) {
      const s = circuit.samples[(startIdx + d * 3) % circuit.samples.length];
      const bx = s.x + s.nx * (circuit.roadHalfWidthM + 2.4);
      const bz = s.z + s.nz * (circuit.roadHalfWidthM + 2.4);
      const rotY = Math.atan2(-s.tx, -s.tz);
      const board = new THREE.Mesh(distBoardGeo, distMats[d]);
      board.position.set(bx, 1.35, bz);
      board.rotation.y = rotY;
      group.add(board);
      const post = new THREE.Mesh(distPostGeo, galvanizedPostMat);
      post.position.set(bx, 0.72, bz);
      group.add(post);
    }
  }

  // Trackside matte vinyl motorsport sponsor boards along outer straight barriers
  const sponsorConfigs: Array<[string, string, string, string]> = [
    ['APEX TIRES', 'SEMI-SLICK COMPOUND', '#161b24', '#c9342c'],
    ['TOUGE SPEC', 'COILOVER SUSPENSION', '#1c2432', '#d89b28'],
    ['FORGED LAB', 'MONOBLOCK WHEELS', '#181c22', '#3574c4'],
    ['DRIFT GP', 'PRO CHAMPIONSHIP', '#1a1d24', '#c9342c'],
  ];
  const sponsorMats = sponsorConfigs.map(([b, s, bg, ac]) => {
    const tex = track(createSponsorBoardTexture(maxAnisotropy, b, s, bg, ac));
    return track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        roughness: 0.84,
        metalness: 0.0,
        envMapIntensity: 0.1,
      })
    );
  });
  const sponsorGeo = track(new THREE.BoxGeometry(7.2, 1.3, 0.16));
  for (let i = 0; i < 16; i++) {
    const idx = Math.floor((i / 16) * circuit.samples.length);
    const s = circuit.samples[idx];
    if (Math.abs(s.curvature) > 0.0062) continue; // Keep chevrons on tight turns, sponsors on straights/sweepers
    const sx = s.x + s.nx * (circuit.wallOffsetM - 0.65);
    const sz = s.z + s.nz * (circuit.wallOffsetM - 0.65);
    const rotY = Math.atan2(-s.nx, -s.nz);
    const sm = new THREE.Mesh(sponsorGeo, sponsorMats[i % sponsorMats.length]);
    sm.position.set(sx, 1.92, sz);
    sm.rotation.y = rotY;
    group.add(sm);
  }

  // Minimap centerline ribbon for the Outer Drift Circuit
  const circuitMapPts: Array<[number, number]> = [];
  for (let i = 0; i < circuit.samples.length; i += 2) {
    circuitMapPts.push([circuit.samples[i].x, circuit.samples[i].z]);
  }
  minimapSegments.push({ points: circuitMapPts, closed: true, kind: 'circuit_road' });

  // Outer Circuit Start/Finish Gantry + Checkered Timing Line at (0, -142) spanning North-South across Eastbound straight
  const circuitStartTex = track(
    createGantryBannerTexture(maxAnisotropy, 'APEX CIRCUIT · START - FINISH')
  );
  const circuitStartMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: circuitStartTex,
      emissive: 0x220806,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      metalness: 0.15,
    })
  );
  const startGantry = new THREE.Group();
  startGantry.position.set(0, 0, -142);
  startGantry.rotation.y = Math.PI / 2;

  const sLegGeo = track(new THREE.BoxGeometry(1.0, 11.2, 1.0));
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(sLegGeo, trussMat);
    leg.position.set(sx * 17.6, 5.6, 0);
    startGantry.add(leg);
  }
  const sBeam = new THREE.Mesh(track(new THREE.BoxGeometry(36.6, 2.5, 1.2)), circuitStartMat);
  sBeam.position.set(0, 9.8, 0);
  startGantry.add(sBeam);
  const sLight = new THREE.Mesh(track(new THREE.BoxGeometry(33.2, 0.18, 1.32)), gantryGlowMat);
  sLight.position.set(0, 8.45, 0);
  startGantry.add(sLight);
  group.add(startGantry);

  // Checkered Start/Finish line painted cleanly on asphalt at x=0, z=-142
  const checkTex = track(createCheckeredStartTexture(maxAnisotropy));
  const checkMat = track(
    new THREE.MeshBasicMaterial({
      map: checkTex,
      transparent: true,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const checkGeo = track(new THREE.PlaneGeometry(25.6, 4.2));
  checkGeo.rotateX(-Math.PI / 2);
  checkGeo.rotateY(Math.PI / 2);
  const checkLine = new THREE.Mesh(checkGeo, checkMat);
  checkLine.position.set(0, 0.024, -142);
  group.add(checkLine);

  // --- 5. Central Arena Painted Drift Rings, Skidpad Figure-8 & 10 Total Clipping Zones ---
  const outerRingGeo = track(new THREE.RingGeometry(57.4, 58.2, 64));
  outerRingGeo.rotateX(-Math.PI / 2);
  const outerRing = new THREE.Mesh(outerRingGeo, paintLineMat);
  outerRing.position.y = 0.022;
  group.add(outerRing);

  const outerLanePts: Array<[number, number]> = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    outerLanePts.push([Math.cos(a) * 57.8, Math.sin(a) * 57.8]);
  }
  minimapSegments.push({ points: outerLanePts, closed: true, kind: 'lane' });

  const skidpadCenters: Array<[number, number]> = [
    [-24, -10],
    [24, -10],
  ];
  const skidRingGeo = track(new THREE.RingGeometry(19.2, 19.8, 48));
  skidRingGeo.rotateX(-Math.PI / 2);
  const centerCurbGeo = track(new THREE.CylinderGeometry(5.2, 5.6, 0.24, 24));
  const centerCapGeo = track(new THREE.CylinderGeometry(4.4, 4.4, 0.28, 24));

  for (const [cx, cz] of skidpadCenters) {
    const ring = new THREE.Mesh(skidRingGeo, paintLineMat);
    ring.position.set(cx, 0.022, cz);
    group.add(ring);

    const island = new THREE.Mesh(centerCurbGeo, whiteStripMat);
    island.position.set(cx, 0.12, cz);
    island.receiveShadow = true;
    group.add(island);

    const islandCap = new THREE.Mesh(centerCapGeo, redStripMat);
    islandCap.position.set(cx, 0.14, cz);
    islandCap.castShadow = true;
    group.add(islandCap);

    walls.push({
      x: cx,
      y: 0.45,
      z: cz,
      halfX: 3.8,
      halfY: 0.45,
      halfZ: 3.8,
    });

    const ringPts: Array<[number, number]> = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ringPts.push([cx + Math.cos(a) * 19.5, cz + Math.sin(a) * 19.5]);
    }
    minimapSegments.push({ points: ringPts, closed: true, kind: 'lane' });
  }

  // 4 Central Arena Clipping Zones + 6 Flowing Outer Circuit Clipping Zones (1.5x Multiplier)
  const clippingZones = [
    { x: 0, z: -56, radius: 12.5, label: 'NORTH SWEEPER' },
    { x: 56, z: -4, radius: 12.5, label: 'EAST HAIRPIN' },
    { x: -56, z: -4, radius: 12.5, label: 'WEST APEX' },
    { x: 0, z: 54, radius: 12, label: 'SOUTH PAD' },
    // Outer Circuit Clipping Zones
    { x: 168, z: -120, radius: 15.5, label: 'NE CIRCUIT SWEEPER' },
    { x: 208, z: -48, radius: 15.5, label: 'EAST APEX ZONE' },
    { x: 164, z: 158, radius: 16, label: 'SE CAROUSEL APEX' },
    { x: -168, z: 132, radius: 15.5, label: 'SW HAIRPIN ZONE' },
    { x: -182, z: -12, radius: 15, label: 'WEST ESSES CLIP' },
    { x: -152, z: -148, radius: 15.5, label: 'NW EXIT SWEEPER' },
  ];

  const zoneRingGeo = track(new THREE.RingGeometry(10.2, 12.6, 36));
  zoneRingGeo.rotateX(-Math.PI / 2);
  for (const z of clippingZones) {
    const zm = new THREE.Mesh(zoneRingGeo, clipZoneMat);
    const sc = z.radius / 12.6;
    zm.scale.set(sc, 1, sc);
    zm.position.set(z.x, 0.024, z.z);
    group.add(zm);
  }

  // Start-grid bracket lines around Central Arena spawn (x=0, z=34)
  const gridLineMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xe6eaf0,
      transparent: true,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const frontBarGeo = track(new THREE.PlaneGeometry(3.4, 0.24));
  frontBarGeo.rotateX(-Math.PI / 2);
  const frontBar = new THREE.Mesh(frontBarGeo, gridAccentMat);
  frontBar.position.set(0, 0.024, 30.8);
  group.add(frontBar);

  const sideBarGeo = track(new THREE.PlaneGeometry(0.18, 2.2));
  sideBarGeo.rotateX(-Math.PI / 2);
  for (const side of [-1.61, 1.61]) {
    const sideBar = new THREE.Mesh(sideBarGeo, gridLineMat);
    sideBar.position.set(side, 0.024, 31.8);
    group.add(sideBar);
  }

  // --- 6. Central Start/Timing Gantry Landmark ---
  const gantryBannerTex = track(createGantryBannerTexture(maxAnisotropy, 'APEX DRIFT · PAD 01'));
  const gantryBannerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gantryBannerTex,
      emissive: 0x220806,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      metalness: 0.15,
    })
  );
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(0, 0, -24);

  const legGeo = track(new THREE.BoxGeometry(0.9, 10.5, 0.9));
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, trussMat);
    leg.position.set(side * 11.5, 5.25, 0);
    leg.castShadow = true;
    gantryGroup.add(leg);

    const footing = new THREE.Mesh(track(new THREE.BoxGeometry(1.7, 0.9, 1.7)), barrierMat);
    footing.position.set(side * 11.5, 0.45, 0);
    gantryGroup.add(footing);

    walls.push({
      x: side * 11.5,
      y: 2.0,
      z: -24,
      halfX: 0.95,
      halfY: 2.0,
      halfZ: 0.95,
    });
  }
  const beam = new THREE.Mesh(track(new THREE.BoxGeometry(24.2, 2.4, 1.2)), gantryBannerMat);
  beam.position.set(0, 9.2, 0);
  beam.castShadow = true;
  gantryGroup.add(beam);
  const gantryLightBar = new THREE.Mesh(track(new THREE.BoxGeometry(21.5, 0.18, 1.32)), gantryGlowMat);
  gantryLightBar.position.set(0, 7.9, 0);
  gantryGroup.add(gantryLightBar);
  group.add(gantryGroup);

  // --- 7. Stadium Floodlight Masts (6 Arena + 12 Outer Circuit) ---
  const mastPoleGeo = track(new THREE.CylinderGeometry(0.24, 0.42, 22, 8));
  const mastHeadGeo = track(new THREE.BoxGeometry(3.8, 1.1, 0.7));
  const floodLampMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff5e4,
      emissive: 0xffe6c2,
      emissiveIntensity: 3.0,
      roughness: 0.15,
    })
  );
  const floodLampGeo = track(new THREE.BoxGeometry(3.4, 0.72, 0.2));

  const floodHaloTex = track(
    createGlowHaloTexture('rgba(255, 240, 212, 0.52)', 'rgba(255, 206, 152, 0.14)')
  );
  const floodHaloMat = track(
    new THREE.SpriteMaterial({
      map: floodHaloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.24,
    })
  );

  // Subtle Night-only stadium overhead light wash (NormalBlending, ZERO Day/Dusk ground glare!)
  const floodPoolTex = track(
    createGlowHaloTexture('rgba(255, 232, 198, 0.28)', 'rgba(255, 210, 160, 0.08)')
  );
  const floodPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: floodPoolTex,
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      opacity: 0.0,
    })
  );
  const floodPoolGeo = track(new THREE.PlaneGeometry(36, 36));
  floodPoolGeo.rotateX(-Math.PI / 2);

  const floodHalos: THREE.Sprite[] = [];
  const floodGroundPools: THREE.Mesh[] = [];
  const addFloodMast = (mx: number, mz: number, lookX: number, lookZ: number) => {
    const mast = new THREE.Group();
    mast.position.set(mx, 0, mz);
    mast.lookAt(lookX, 0, lookZ);
    const pole = new THREE.Mesh(mastPoleGeo, trussMat);
    pole.position.y = 11;
    mast.add(pole);
    const head = new THREE.Mesh(mastHeadGeo, trussMat);
    head.position.set(0, 21.8, 0.4);
    head.rotation.x = 0.32;
    mast.add(head);
    const lamp = new THREE.Mesh(floodLampGeo, floodLampMat);
    lamp.position.set(0, 21.65, 0.78);
    lamp.rotation.x = 0.32;
    mast.add(lamp);

    // Subtle realistic halide lamp glow (Night & Dusk only)
    const halo = new THREE.Sprite(floodHaloMat);
    halo.position.set(0, 21.55, 1.1);
    halo.scale.set(7.4, 5.2, 1);
    mast.add(halo);
    floodHalos.push(halo);

    // Subtle warm tarmac illumination beneath masts at Night only
    const dx = lookX - mx;
    const dz = lookZ - mz;
    const dist = Math.hypot(dx, dz) || 1;
    const poolOffset = Math.min(18, dist * 0.34);
    const pool = new THREE.Mesh(floodPoolGeo, floodPoolMat);
    pool.position.set(mx + (dx / dist) * poolOffset, 0.015, mz + (dz / dist) * poolOffset);
    pool.renderOrder = 1;
    group.add(pool);
    floodGroundPools.push(pool);

    group.add(mast);
  };

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    addFloodMast(Math.cos(a) * 85, Math.sin(a) * 85, 0, 0);
  }
  for (let i = 0; i < 12; i++) {
    const s = circuit.samples[Math.floor((i / 12) * circuit.samples.length)];
    addFloodMast(
      s.x + s.nx * (circuit.wallOffsetM + 6),
      s.z + s.nz * (circuit.wallOffsetM + 6),
      s.x,
      s.z
    );
  }

  // --- 7B. Real Motorsport Facility Architecture (Pit Garage, Race Control Tower, Grandstands & Trackside Pines) ---
  const buildingWallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2c7ce,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.14,
    })
  );
  const darkRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c323b,
      roughness: 0.78,
      metalness: 0.22,
      envMapIntensity: 0.18,
    })
  );
  const bayInteriorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.94,
      metalness: 0.05,
      envMapIntensity: 0.08,
    })
  );
  const towerGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x28384a,
      roughness: 0.35,
      metalness: 0.25,
      envMapIntensity: 0.45,
    })
  );

  // West Paddock Pit Garage Building + Elevated Race Control Tower (safely outside Arena wall at x=-95)
  const pitComplex = new THREE.Group();
  pitComplex.position.set(-96, 0, -10);
  pitComplex.rotation.y = Math.PI / 2;

  const pitMainBody = new THREE.Mesh(track(new THREE.BoxGeometry(42, 6.4, 12)), buildingWallMat);
  pitMainBody.position.set(0, 3.2, 0);
  pitMainBody.castShadow = true;
  pitMainBody.receiveShadow = true;
  pitComplex.add(pitMainBody);

  const pitFascia = new THREE.Mesh(track(new THREE.BoxGeometry(42.4, 1.1, 12.6)), redStripMat);
  pitFascia.position.set(0, 6.2, 0.2);
  pitComplex.add(pitFascia);

  const pitAwning = new THREE.Mesh(track(new THREE.BoxGeometry(42.8, 0.36, 4.6)), darkRoofMat);
  pitAwning.position.set(0, 5.2, 7.8);
  pitComplex.add(pitAwning);

  const pitBayGeo = track(new THREE.BoxGeometry(5.6, 3.8, 0.4));
  for (let b = 0; b < 5; b++) {
    const bay = new THREE.Mesh(pitBayGeo, bayInteriorMat);
    bay.position.set(-14.4 + b * 7.2, 1.9, 5.92);
    pitComplex.add(bay);
  }

  // Race Control Observation Tower above the pit complex
  const towerBase = new THREE.Mesh(track(new THREE.BoxGeometry(10.5, 6.2, 8.2)), concreteSolidMat);
  towerBase.position.set(12, 9.5, -0.5);
  pitComplex.add(towerBase);
  const towerGlass = new THREE.Mesh(track(new THREE.BoxGeometry(10.8, 2.4, 8.5)), towerGlassMat);
  towerGlass.position.set(12, 10.6, -0.5);
  pitComplex.add(towerGlass);
  const towerRoof = new THREE.Mesh(track(new THREE.BoxGeometry(12.2, 0.48, 9.6)), darkRoofMat);
  towerRoof.position.set(12, 12.8, -0.5);
  pitComplex.add(towerRoof);

  const pitBannerTex = track(createGantryBannerTexture(maxAnisotropy, 'APEX MOTORSPORT · PADDOCK'));
  const pitBannerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pitBannerTex,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.1,
    })
  );
  const pitSign = new THREE.Mesh(track(new THREE.BoxGeometry(22, 2.1, 0.22)), pitBannerMat);
  pitSign.position.set(-4, 7.6, 6.1);
  pitComplex.add(pitSign);
  group.add(pitComplex);

  // Reusable Covered Spectator Grandstand Builder (East Arena + North Start/Finish Straight)
  const seatRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb8352d,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.1,
    })
  );
  const seatBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x35537a,
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.1,
    })
  );
  const buildGrandstand = (gx: number, gz: number, rotY: number, width: number) => {
    const gs = new THREE.Group();
    gs.position.set(gx, 0, gz);
    gs.rotation.y = rotY;
    const tiers = 7;
    for (let t = 0; t < tiers; t++) {
      const step = new THREE.Mesh(
        track(new THREE.BoxGeometry(width, 0.85, 1.35)),
        t % 2 === 0 ? concreteSolidMat : buildingWallMat
      );
      step.position.set(0, 0.42 + t * 0.82, -t * 1.15);
      step.receiveShadow = true;
      gs.add(step);

      const bench = new THREE.Mesh(
        track(new THREE.BoxGeometry(width - 0.6, 0.24, 0.5)),
        t % 3 === 0 ? seatRedMat : seatBlueMat
      );
      bench.position.set(0, 0.96 + t * 0.82, -t * 1.15 + 0.1);
      gs.add(bench);
    }
    // Back concrete support wall & cantilevered canopy roof
    const backWall = new THREE.Mesh(
      track(new THREE.BoxGeometry(width, 7.4, 0.55)),
      concreteSolidMat
    );
    backWall.position.set(0, 3.7, -tiers * 1.15);
    gs.add(backWall);

    const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(width + 1.2, 0.34, 10.6)), darkRoofMat);
    canopy.position.set(0, 8.6, -tiers * 0.55);
    canopy.rotation.x = 0.09;
    gs.add(canopy);

    const colGeo = track(new THREE.BoxGeometry(0.45, 8.6, 0.45));
    for (let c = -2; c <= 2; c++) {
      const col = new THREE.Mesh(colGeo, trussMat);
      col.position.set((c / 2) * (width * 0.44), 4.3, -tiers * 1.15);
      gs.add(col);
    }
    group.add(gs);
  };

  buildGrandstand(96, -12, -Math.PI / 2, 40); // East Arena Grandstand facing West onto central pad
  buildGrandstand(24, -171, 0, 48); // North Start/Finish Main Grandstand facing South onto start line
  buildGrandstand(-28, 172, Math.PI, 42); // South Back-Straight Grandstand facing North

  // Instanced Realistic Trackside Evergreen Pines & Cedar Trees (Infield + Outer Foothills)
  const treePositions: Array<{ x: number; z: number; scale: number; rotY: number }> = [];
  let treeSeed = 54321;
  const tRand = () => {
    treeSeed = (treeSeed * 16807) % 2147483647;
    return (treeSeed - 1) / 2147483646;
  };
  const isClearForTree = (tx: number, tz: number): boolean => {
    const r = Math.hypot(tx, tz);
    // Keep clear of Central Arena pad, Pit Complex, East Grandstand & North/South Connectors
    if (r < 88) return false;
    if (Math.abs(tx) < 26 && Math.abs(tz) < 168) return false;
    if (Math.abs(tx + 96) < 24 && Math.abs(tz + 10) < 30) return false;
    if (Math.abs(tx - 96) < 20 && Math.abs(tz + 12) < 28) return false;
    if (Math.abs(tx - 24) < 32 && Math.abs(tz + 171) < 16) return false;
    if (Math.abs(tx + 28) < 28 && Math.abs(tz - 172) < 16) return false;
    // Keep strictly outside the entire Outer Drift Circuit corridor (road + gravel + walls + margin)
    const minCircuitClearance = circuit.wallOffsetM + 9.5;
    for (let i = 0; i < circuit.samples.length; i += 2) {
      const s = circuit.samples[i];
      if (Math.hypot(tx - s.x, tz - s.z) < minCircuitClearance) return false;
    }
    return true;
  };

  for (let attempt = 0; attempt < 950 && treePositions.length < 155; attempt++) {
    const angle = tRand() * Math.PI * 2;
    // Mix of infield trees (r = 92..135) and outer perimeter forest clusters (r = 180..310)
    const inInfield = attempt % 3 === 0;
    const radius = inInfield ? 92 + tRand() * 44 : 182 + tRand() * 128;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    if (isClearForTree(tx, tz)) {
      treePositions.push({
        x: tx,
        z: tz,
        scale: 0.75 + tRand() * 0.72,
        rotY: tRand() * Math.PI * 2,
      });
    }
  }

  const trunkGeo = track(new THREE.CylinderGeometry(0.24, 0.42, 3.8, 7));
  const trunkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4c3b2c,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.06,
    })
  );

  // Sculpted organic rounded canopy lobes (zero sharp low-poly triangles!)
  const makeOrganicCrown = (radius: number, sx: number, sy: number, sz: number, seed: number) => {
    const geo = new THREE.DodecahedronGeometry(radius, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const wobble = 1 + 0.14 * Math.sin(vx * 1.9 + seed) * Math.cos(vz * 1.7 - vy * 1.4);
      pos.setXYZ(i, vx * sx * wobble, vy * sy * wobble, vz * sz * wobble);
    }
    geo.computeVertexNormals();
    return track(geo);
  };

  const crownBaseGeo = makeOrganicCrown(2.45, 1.16, 0.78, 1.12, 1.3);
  const crownMidGeo = makeOrganicCrown(1.95, 1.08, 0.84, 1.04, 3.7);
  const crownTopGeo = makeOrganicCrown(1.42, 1.0, 0.88, 1.0, 6.1);

  const foliageBaseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.06,
    })
  );
  const foliageTopMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.07,
    })
  );

  const treeCount = Math.max(1, treePositions.length);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopyBaseInst = new THREE.InstancedMesh(crownBaseGeo, foliageBaseMat, treeCount);
  const canopyMidInst = new THREE.InstancedMesh(crownMidGeo, foliageBaseMat, treeCount);
  const canopyTopInst = new THREE.InstancedMesh(crownTopGeo, foliageTopMat, treeCount);

  // Natural Japanese hillside palette: deep cedar, olive oak, moss pine & warm autumn cypress accents
  const foliagePalette = [
    new THREE.Color(0x2d442a),
    new THREE.Color(0x364f31),
    new THREE.Color(0x3f5835),
    new THREE.Color(0x475e38),
    new THREE.Color(0x304734),
    new THREE.Color(0x4f5c35),
  ];
  const crownColor = new THREE.Color();

  treePositions.forEach((tr, idx) => {
    const s = tr.scale;
    const baseHue = foliagePalette[idx % foliagePalette.length];

    dummy.position.set(tr.x, 1.8 * s, tr.z);
    dummy.rotation.set(0, tr.rotY, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    // Lower wide organic foliage cluster
    dummy.position.set(tr.x + Math.cos(tr.rotY) * 0.35 * s, 4.35 * s, tr.z + Math.sin(tr.rotY) * 0.35 * s);
    dummy.rotation.set(0.08, tr.rotY, 0.05);
    dummy.scale.set(s * 1.06, s * 0.96, s * 1.02);
    dummy.updateMatrix();
    canopyBaseInst.setMatrixAt(idx, dummy.matrix);
    crownColor.copy(baseHue).multiplyScalar(0.92);
    canopyBaseInst.setColorAt(idx, crownColor);

    // Mid offset canopy cluster for natural asymmetric silhouette
    dummy.position.set(
      tr.x - Math.cos(tr.rotY + 1.1) * 0.52 * s,
      5.85 * s,
      tr.z - Math.sin(tr.rotY + 1.1) * 0.52 * s
    );
    dummy.rotation.set(-0.06, tr.rotY + 1.8, -0.04);
    dummy.scale.set(s * 1.0, s * 1.02, s * 0.98);
    dummy.updateMatrix();
    canopyMidInst.setMatrixAt(idx, dummy.matrix);
    crownColor.copy(baseHue).multiplyScalar(1.04);
    canopyMidInst.setColorAt(idx, crownColor);

    // Sunlit upper crown tuft
    dummy.position.set(
      tr.x + Math.sin(tr.rotY) * 0.25 * s,
      7.15 * s,
      tr.z + Math.cos(tr.rotY) * 0.25 * s
    );
    dummy.rotation.set(0.04, tr.rotY + 3.2, 0.06);
    dummy.scale.set(s * 0.95, s * 1.05, s * 0.95);
    dummy.updateMatrix();
    canopyTopInst.setMatrixAt(idx, dummy.matrix);
    crownColor.copy(baseHue).multiplyScalar(1.16);
    canopyTopInst.setColorAt(idx, crownColor);
  });
  if (canopyBaseInst.instanceColor) canopyBaseInst.instanceColor.needsUpdate = true;
  if (canopyMidInst.instanceColor) canopyMidInst.instanceColor.needsUpdate = true;
  if (canopyTopInst.instanceColor) canopyTopInst.instanceColor.needsUpdate = true;

  trunkInst.computeBoundingSphere();
  canopyBaseInst.computeBoundingSphere();
  canopyMidInst.computeBoundingSphere();
  canopyTopInst.computeBoundingSphere();
  group.add(trunkInst, canopyBaseInst, canopyMidInst, canopyTopInst);

  // --- 8. Live Physics-Destructible Map Props (Cones, Drift Barrels, Tyre Stacks & Trackside Bollards) ---
  const destructibleProps: DestructiblePropSpec[] = [];
  const propSlotLookup: Array<{ kind: DestructiblePropKind; instanceIdx: number }> = [];

  const coneSpecs: DestructiblePropSpec[] = [];
  const barrelSpecs: DestructiblePropSpec[] = [];
  const tyreSpecs: DestructiblePropSpec[] = [];
  const bollardSpecs: DestructiblePropSpec[] = [];

  const registerProp = (kind: DestructiblePropKind, x: number, y: number, z: number, rotY = 0) => {
    const id = destructibleProps.length;
    const spec: DestructiblePropSpec = { id, kind, x, y, z, rotY };
    destructibleProps.push(spec);
    if (kind === 'cone') {
      propSlotLookup.push({ kind, instanceIdx: coneSpecs.length });
      coneSpecs.push(spec);
    } else if (kind === 'barrel') {
      propSlotLookup.push({ kind, instanceIdx: barrelSpecs.length });
      barrelSpecs.push(spec);
    } else if (kind === 'tyre_stack') {
      propSlotLookup.push({ kind, instanceIdx: tyreSpecs.length });
      tyreSpecs.push(spec);
    } else {
      propSlotLookup.push({ kind, instanceIdx: bollardSpecs.length });
      bollardSpecs.push(spec);
    }
  };

  // 24 Knockable Apex Cones around the 4 central clipping circles
  for (const z of clippingZones.slice(0, 4)) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      registerProp('cone', z.x + Math.cos(a) * 13.5, 0.34, z.z + Math.sin(a) * 13.5, 0);
    }
  }

  // 16 Smashable Red/White Drift Water Barrels in Arena & Outer Circuit corner shoulders
  const barrelPlacements: Array<[number, number]> = [
    [-15, 22], [-15.9, 21.1], [15, 22], [15.9, 21.1],
    [-26, -30], [-25.1, -30.9], [26, -30], [25.1, -30.9],
    [136, -138], [137.2, -137.4],
    [188, 128], [186.8, 129.2],
    [-132, 146], [-133.2, 145.2],
    [-178, -96], [-176.8, -97.1],
  ];
  for (const [bx, bz] of barrelPlacements) {
    registerProp('barrel', bx, 0.46, bz, 0);
  }

  // 14 Heavy Bouncy Rubber Tyre Stacks near Arena & Outer Circuit clipping walls
  const tyrePlacements: Array<[number, number]> = [
    [-9.5, 14.5], [9.5, 14.5],
    [-54.5, 14.5], [54.5, 14.5],
    [-20, -68], [20, -68],
    [-20, 68], [20, 68],
    [104, -129], [205, -62],
    [146, 152], [-66, 150],
    [-190, 42], [-120, -132],
  ];
  for (const [tx, tz] of tyrePlacements) {
    registerProp('tyre_stack', tx, 0.42, tz, 0);
  }

  // 12 Breakable Trackside Marker Bollards along Outer Circuit shoulders
  for (let i = 0; i < 12; i++) {
    const sample = circuit.samples[Math.floor(((i + 0.5) / 12) * circuit.samples.length)];
    const side = i % 2 === 0 ? 1 : -1;
    const offset = circuit.roadHalfWidthM + 1.1;
    registerProp(
      'bollard',
      sample.x + sample.nx * side * offset,
      0.56,
      sample.z + sample.nz * side * offset,
      Math.atan2(sample.tx, sample.tz)
    );
  }

  // Instanced Mesh 1: Apex Cones
  const coneGeo = track(new THREE.ConeGeometry(0.26, 0.68, 8));
  const coneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      roughness: 0.42,
      metalness: 0.08,
    })
  );
  const coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, Math.max(1, coneSpecs.length));
  coneMesh.frustumCulled = false;
  coneMesh.castShadow = true;
  coneSpecs.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    coneMesh.setMatrixAt(idx, dummy.matrix);
  });
  group.add(coneMesh);

  // Instanced Mesh 2: Striped Motorsport Drift Barrels
  const barrelCanvas = document.createElement('canvas');
  barrelCanvas.width = 128;
  barrelCanvas.height = 128;
  const bCtx = barrelCanvas.getContext('2d')!;
  bCtx.fillStyle = '#e02920';
  bCtx.fillRect(0, 0, 128, 128);
  bCtx.fillStyle = '#eef2f8';
  bCtx.fillRect(0, 34, 128, 24);
  bCtx.fillRect(0, 78, 128, 18);
  const barrelTex = track(new THREE.CanvasTexture(barrelCanvas));
  barrelTex.colorSpace = THREE.SRGBColorSpace;
  const barrelGeo = track(new THREE.CylinderGeometry(0.34, 0.36, 0.92, 12));
  const barrelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barrelTex,
      roughness: 0.48,
      metalness: 0.12,
    })
  );
  const barrelMesh = new THREE.InstancedMesh(barrelGeo, barrelMat, Math.max(1, barrelSpecs.length));
  barrelMesh.frustumCulled = false;
  barrelMesh.castShadow = true;
  barrelSpecs.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    barrelMesh.setMatrixAt(idx, dummy.matrix);
  });
  group.add(barrelMesh);

  // Instanced Mesh 3: Stacked Rubber Tyre Barriers
  const tyreStackGeo = track(new THREE.CylinderGeometry(0.46, 0.48, 0.84, 14));
  const tyreStackMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x16181e,
      roughness: 0.88,
      metalness: 0.06,
    })
  );
  const tyreStackMesh = new THREE.InstancedMesh(tyreStackGeo, tyreStackMat, Math.max(1, tyreSpecs.length));
  tyreStackMesh.frustumCulled = false;
  tyreStackMesh.castShadow = true;
  tyreSpecs.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tyreStackMesh.setMatrixAt(idx, dummy.matrix);
  });
  group.add(tyreStackMesh);

  // Instanced Mesh 4: Breakable Trackside Bollards
  const bollardGeo = track(new THREE.BoxGeometry(0.18, 1.12, 0.18));
  const bollardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barrelTex,
      roughness: 0.4,
      metalness: 0.1,
    })
  );
  const bollardMesh = new THREE.InstancedMesh(bollardGeo, bollardMat, Math.max(1, bollardSpecs.length));
  bollardMesh.frustumCulled = false;
  bollardMesh.castShadow = true;
  bollardSpecs.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollardMesh.setMatrixAt(idx, dummy.matrix);
  });
  group.add(bollardMesh);

  const propDummy = new THREE.Object3D();
  let conesDirty = false;
  let barrelsDirty = false;
  let tyresDirty = false;
  let bollardsDirty = false;

  const syncDestructibleProp = (
    index: number,
    pos: { x: number; y: number; z: number },
    quat: { x: number; y: number; z: number; w: number }
  ) => {
    const slot = propSlotLookup[index];
    if (!slot) return;
    propDummy.position.set(pos.x, pos.y, pos.z);
    propDummy.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    propDummy.scale.set(1, 1, 1);
    propDummy.updateMatrix();
    if (slot.kind === 'cone') {
      coneMesh.setMatrixAt(slot.instanceIdx, propDummy.matrix);
      conesDirty = true;
    } else if (slot.kind === 'barrel') {
      barrelMesh.setMatrixAt(slot.instanceIdx, propDummy.matrix);
      barrelsDirty = true;
    } else if (slot.kind === 'tyre_stack') {
      tyreStackMesh.setMatrixAt(slot.instanceIdx, propDummy.matrix);
      tyresDirty = true;
    } else {
      bollardMesh.setMatrixAt(slot.instanceIdx, propDummy.matrix);
      bollardsDirty = true;
    }
  };

  const flushDestructibleProps = () => {
    if (conesDirty) {
      coneMesh.instanceMatrix.needsUpdate = true;
      conesDirty = false;
    }
    if (barrelsDirty) {
      barrelMesh.instanceMatrix.needsUpdate = true;
      barrelsDirty = false;
    }
    if (tyresDirty) {
      tyreStackMesh.instanceMatrix.needsUpdate = true;
      tyresDirty = false;
    }
    if (bollardsDirty) {
      bollardMesh.instanceMatrix.needsUpdate = true;
      bollardsDirty = false;
    }
  };

  // --- 9. Six Sculpted Steel Stunt Jump Ramps (4 Arena + 2 Optional Outer Circuit Kickers) ---
  const rampDeckTex = track(createRampDeckTexture(maxAnisotropy));
  const rampDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rampDeckTex,
      roughness: 0.52,
      metalness: 0.38,
    })
  );
  const rampBodyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x20252f,
      roughness: 0.65,
      metalness: 0.55,
    })
  );

  const rampSpecs: Array<RampColliderWedge> = [
    // Offset slightly left so central runway leads straight through Container #1 & out North Circuit Gate!
    { x: -16, z: -42, width: 6.4, length: 11.2, height: 2.35, rotY: 0 },
    { x: -46, z: -22, width: 6.4, length: 10.8, height: 2.4, rotY: 0.24 },
    { x: 46, z: -22, width: 6.4, length: 10.8, height: 2.4, rotY: -0.24 },
    { x: 24, z: 44, width: 6.2, length: 10.2, height: 2.2, rotY: Math.PI * 0.5 },
    // Optional Outer Circuit side kickers (plenty of room to drift cleanly past them!)
    { x: 26, z: 152, width: 6.0, length: 10.8, height: 2.2, rotY: Math.PI * 0.5 },
    { x: 204, z: 42, width: 6.0, length: 10.8, height: 2.2, rotY: Math.PI },
  ];

  for (const r of rampSpecs) {
    ramps.push(r);
    rampMarkers.push({ x: r.x, z: r.z, width: r.width, length: r.length, rotY: r.rotY });

    const rampGroup = new THREE.Group();
    rampGroup.position.set(r.x, 0, r.z);
    rampGroup.rotation.y = r.rotY;

    const hl = r.length * 0.5;
    const hw = r.width * 0.5;
    const slopeAngle = Math.atan2(r.height, r.length);
    const slopeLen = Math.hypot(r.length, r.height);

    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-hl, 0);
    wedgeShape.lineTo(hl, 0);
    wedgeShape.lineTo(-hl, r.height);
    wedgeShape.closePath();
    const wedgeGeo = track(
      new THREE.ExtrudeGeometry(wedgeShape, {
        depth: r.width,
        bevelEnabled: false,
      })
    );
    wedgeGeo.translate(0, 0, -hw);
    wedgeGeo.rotateY(-Math.PI / 2);

    const wedgeMesh = new THREE.Mesh(wedgeGeo, rampBodyMat);
    wedgeMesh.castShadow = true;
    wedgeMesh.receiveShadow = true;
    rampGroup.add(wedgeMesh);

    const deckGeo = track(new THREE.PlaneGeometry(r.width - 0.16, slopeLen));
    const deckMesh = new THREE.Mesh(deckGeo, rampDeckMat);
    deckMesh.position.set(0, r.height * 0.5 + 0.018, 0);
    deckMesh.rotation.x = -Math.PI / 2 + slopeAngle;
    deckMesh.receiveShadow = true;
    rampGroup.add(deckMesh);

    const railGeo = track(new THREE.BoxGeometry(0.16, 0.2, slopeLen));
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, redStripMat);
      rail.position.set(side * (hw - 0.08), r.height * 0.5 + 0.08, 0);
      rail.rotation.x = slopeAngle;
      rampGroup.add(rail);
    }

    const lipBar = new THREE.Mesh(
      track(new THREE.BoxGeometry(r.width + 0.08, 0.12, 0.18)),
      gantryGlowMat
    );
    lipBar.position.set(0, r.height - 0.02, -hl);
    rampGroup.add(lipBar);

    const backPostGeo = track(new THREE.BoxGeometry(0.28, r.height, 0.28));
    for (const px of [-hw + 0.35, 0, hw - 0.35]) {
      const post = new THREE.Mesh(backPostGeo, trussMat);
      post.position.set(px, r.height * 0.5, -hl - 0.06);
      rampGroup.add(post);
    }

    group.add(rampGroup);
  }

  // --- 10. Five Elevated 40ft Shipping Containers to Drift Underneath (3 Arena + 2 Outer Circuit!) ---
  const hazardTex = track(createHazardChevronTexture(maxAnisotropy));
  const hazardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hazardTex,
      roughness: 0.58,
      metalness: 0.18,
    })
  );
  const underGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe8d6,
      emissive: 0xffd2a8,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );
  const underPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: floodPoolTex,
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      opacity: 0.0,
    })
  );
  const underPoolGeo = track(new THREE.PlaneGeometry(13.2, 7.6));
  underPoolGeo.rotateX(-Math.PI / 2);
  const underGroundPools: THREE.Mesh[] = [];
  const containerCornerGeo = track(new THREE.BoxGeometry(0.32, 0.32, 0.32));
  const containerRibGeo = track(new THREE.BoxGeometry(0.16, 2.22, 0.08));

  const containerGates: Array<{
    x: number;
    z: number;
    rotY: number;
    baseHex: string;
    roofHex: number;
    code: string;
    label: string;
    stacked?: boolean;
  }> = [
    {
      x: 0,
      z: 12,
      rotY: 0,
      baseHex: '#9c201b',
      roofHex: 0x7d1a16,
      code: 'APEX CARGO · 01',
      label: 'CENTER UNDERPASS',
    },
    {
      x: -45,
      z: 18,
      rotY: 0.68,
      baseHex: '#252c38',
      roofHex: 0x1e242e,
      code: 'APEX CARGO · 02',
      label: 'WEST UNDERPASS',
    },
    {
      x: 45,
      z: 18,
      rotY: -0.68,
      baseHex: '#28384a',
      roofHex: 0x202d3c,
      code: 'APEX CARGO · 03',
      label: 'EAST TWIN-STACK',
      stacked: true,
    },
    {
      // Outer Circuit East straight underpass
      x: 196,
      z: -14,
      rotY: 0.14,
      baseHex: '#9c201b',
      roofHex: 0x7d1a16,
      code: 'CIRCUIT CARGO · 04',
      label: 'EAST CIRCUIT GATE',
    },
    {
      // Outer Circuit West Esses underpass
      x: -180,
      z: -10,
      rotY: -0.22,
      baseHex: '#28384a',
      roofHex: 0x202d3c,
      code: 'CIRCUIT CARGO · 05',
      label: 'WEST ESSES GATE',
      stacked: true,
    },
  ];

  const containerLen = 12.2;
  const containerHeight = 2.58;
  const containerDepth = 2.55;
  const clearanceY = 2.55;
  const stanchionOffset = 6.45;
  const placardGeo = track(new THREE.BoxGeometry(7.2, 1.32, 0.08));

  for (const gate of containerGates) {
    const gateGroup = new THREE.Group();
    gateGroup.position.set(gate.x, 0, gate.z);
    gateGroup.rotation.y = gate.rotY;

    const wallTex = track(createContainerWallTexture(maxAnisotropy, gate.baseHex));
    const sideMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: wallTex,
        roughness: 0.56,
        metalness: 0.36,
      })
    );
    const shellMat = track(
      new THREE.MeshStandardMaterial({
        color: gate.roofHex,
        roughness: 0.62,
        metalness: 0.42,
      })
    );
    const placardTex = track(createContainerPlacardTexture(maxAnisotropy, gate.code));
    const placardFaceMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: placardTex,
        roughness: 0.44,
        metalness: 0.22,
      })
    );
    const placardMaterials = [
      trussMat,
      trussMat,
      trussMat,
      trussMat,
      placardFaceMat,
      placardFaceMat,
    ];
    const containerMaterials = [
      shellMat,
      shellMat,
      shellMat,
      trussMat,
      sideMat,
      sideMat,
    ];

    const bodyGeo = track(new THREE.BoxGeometry(containerLen, containerHeight, containerDepth));
    const bodyMesh = new THREE.Mesh(bodyGeo, containerMaterials);
    bodyMesh.position.set(0, clearanceY + containerHeight * 0.5, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    gateGroup.add(bodyMesh);

    for (let rx = -5.4; rx <= 5.4; rx += 0.9) {
      for (const sz of [-1, 1]) {
        const rib = new THREE.Mesh(containerRibGeo, shellMat);
        rib.position.set(rx, clearanceY + containerHeight * 0.5, sz * (containerDepth * 0.5 + 0.03));
        gateGroup.add(rib);
      }
    }
    for (const sz of [-1, 1]) {
      const placard = new THREE.Mesh(placardGeo, placardMaterials);
      placard.position.set(0, clearanceY + containerHeight * 0.52, sz * (containerDepth * 0.5 + 0.1));
      gateGroup.add(placard);
    }

    for (const cx of [-containerLen * 0.5, containerLen * 0.5]) {
      for (const cy of [clearanceY + 0.14, clearanceY + containerHeight - 0.14]) {
        for (const cz of [-containerDepth * 0.5, containerDepth * 0.5]) {
          const corner = new THREE.Mesh(containerCornerGeo, trussMat);
          corner.position.set(cx, cy, cz);
          gateGroup.add(corner);
        }
      }
    }

    if (gate.stacked) {
      const upperTex = track(createContainerWallTexture(maxAnisotropy, '#9c201b'));
      const upperSideMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: upperTex,
          roughness: 0.56,
          metalness: 0.34,
        })
      );
      const upperShellMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x7d1a16,
          roughness: 0.6,
          metalness: 0.4,
        })
      );
      const upperPlacardTex = track(
        createContainerPlacardTexture(maxAnisotropy, 'APEX // DOCKS', 'TWIN-STACK DRIFT GATE')
      );
      const upperPlacardMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: upperPlacardTex,
          roughness: 0.44,
          metalness: 0.22,
        })
      );
      const upperGroup = new THREE.Group();
      upperGroup.position.set(0.35, clearanceY + containerHeight * 1.5 + 0.04, 0.1);
      upperGroup.rotation.y = 0.05;

      const upperMesh = new THREE.Mesh(bodyGeo, [
        upperShellMat,
        upperShellMat,
        upperShellMat,
        trussMat,
        upperSideMat,
        upperSideMat,
      ]);
      upperMesh.castShadow = true;
      upperGroup.add(upperMesh);

      for (const sz of [-1, 1]) {
        const upPlacard = new THREE.Mesh(placardGeo, [
          trussMat,
          trussMat,
          trussMat,
          trussMat,
          upperPlacardMat,
          upperPlacardMat,
        ]);
        upPlacard.position.set(0, 0.04, sz * (containerDepth * 0.5 + 0.08));
        upperGroup.add(upPlacard);
      }
      gateGroup.add(upperGroup);
    }

    const tunnelLamp = new THREE.Mesh(
      track(new THREE.BoxGeometry(9.6, 0.08, 0.24)),
      underGlowMat
    );
    tunnelLamp.position.set(0, clearanceY - 0.04, 0);
    gateGroup.add(tunnelLamp);

    // Warm overhead underpass light pool illuminating the drift lane beneath the container
    const underPool = new THREE.Mesh(underPoolGeo, underPoolMat);
    underPool.position.set(0, 0.017, 0);
    underPool.renderOrder = 1;
    gateGroup.add(underPool);
    underGroundPools.push(underPool);

    for (const sz of [-1, 1]) {
      const clearanceTrim = new THREE.Mesh(
        track(new THREE.BoxGeometry(11.6, 0.1, 0.12)),
        gantryGlowMat
      );
      clearanceTrim.position.set(0, clearanceY + 0.06, sz * (containerDepth * 0.5 + 0.04));
      gateGroup.add(clearanceTrim);
    }

    const pillarGeo = track(new THREE.BoxGeometry(0.76, clearanceY + 0.35, 2.35));
    const bumperGeo = track(new THREE.BoxGeometry(0.96, 0.92, 2.65));
    const cosR = Math.cos(gate.rotY);
    const sinR = Math.sin(gate.rotY);

    for (const side of [-1, 1]) {
      const localX = side * stanchionOffset;

      const pillar = new THREE.Mesh(pillarGeo, trussMat);
      pillar.position.set(localX, (clearanceY + 0.35) * 0.5, 0);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      gateGroup.add(pillar);

      const bumper = new THREE.Mesh(bumperGeo, hazardMat);
      bumper.position.set(localX, 0.46, 0);
      bumper.castShadow = true;
      gateGroup.add(bumper);

      walls.push({
        x: gate.x + localX * cosR,
        y: 1.4,
        z: gate.z - localX * sinR,
        halfX: 0.52,
        halfY: 1.4,
        halfZ: 1.38,
        rotY: gate.rotY,
      });
    }

    overheadBoxes.push({
      x: gate.x,
      y: clearanceY + containerHeight * 0.5,
      z: gate.z,
      halfX: containerLen * 0.5,
      halfY: containerHeight * 0.5,
      halfZ: containerDepth * 0.5,
      rotY: gate.rotY,
    });

    const laneMarkGeo = track(new THREE.PlaneGeometry(10.8, 0.22));
    laneMarkGeo.rotateX(-Math.PI / 2);
    for (const lz of [-2.2, 2.2]) {
      const strip = new THREE.Mesh(laneMarkGeo, gridAccentMat);
      strip.position.set(0, 0.024, lz);
      gateGroup.add(strip);
    }

    underpassZones.push({
      x: gate.x,
      z: gate.z,
      rotY: gate.rotY,
      halfWidth: 5.7,
      halfDepth: 2.8,
      label: gate.label,
    });

    group.add(gateGroup);
  }

  let beaconsAllowedByTime = true;
  let secondaryDetailsAllowed = true;

  const applyLightingPreset = (preset: TimeOfDayPreset) => {
    const u = skyDome.material.uniforms;
    u.uZenithColor.value.setHex(preset.zenithHex);
    u.uMidSkyColor.value.setHex(preset.midSkyHex);
    u.uHorizonColor.value.setHex(preset.horizonHex);
    u.uSunsetColor.value.setHex(preset.sunsetHex);
    u.uSunCoreColor.value.setHex(preset.sunCoreHex);
    u.uSunDir.value.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]).normalize();
    u.uCloudTint.value.setHex(preset.cloudTintHex);
    u.uCloudStrength.value = preset.cloudStrength;
    u.uSunsetSpreadStrength.value = preset.sunsetSpreadStrength;
    u.uStarsStrength.value = preset.starsStrength;

    outerGroundMat.color.setHex(preset.outerGroundHex);
    farRidgeMat.color.setHex(preset.farRidgeHex);
    nearRidgeMat.color.setHex(preset.nearRidgeHex);

    floodLampMat.emissiveIntensity = preset.floodLampEmissive;
    floodHaloMat.opacity = preset.floodHaloOpacity;
    const halosVisible = preset.floodHaloOpacity > 0.02;
    for (let i = 0; i < floodHalos.length; i++) {
      floodHalos[i].visible = halosVisible;
    }

    // Gentle Night-only ground light pools (completely off in Day & Dusk so tarmac stays glare-free!)
    const floodPoolOpacity = preset.id === 'night' ? 0.22 : 0.0;
    floodPoolMat.opacity = floodPoolOpacity;
    const poolsVisible = floodPoolOpacity > 0.02;
    for (let i = 0; i < floodGroundPools.length; i++) {
      floodGroundPools[i].visible = poolsVisible;
    }

    const underPoolOpacity = preset.id === 'night' ? 0.2 : 0.0;
    underPoolMat.opacity = underPoolOpacity;
    const underPoolsVisible = underPoolOpacity > 0.02;
    for (let i = 0; i < underGroundPools.length; i++) {
      underGroundPools[i].visible = underPoolsVisible;
    }

    underGlowMat.emissiveIntensity = preset.underGlowEmissive;
    gantryGlowMat.emissiveIntensity = preset.gantryGlowEmissive;

    beaconsAllowedByTime = preset.beaconVisible;
    beaconInst.visible = beaconsAllowedByTime && secondaryDetailsAllowed;
  };

  const applyQualityLod = (quality: QualityPreset) => {
    secondaryDetailsAllowed = quality.secondaryDetailsVisible;
    farRidgeMesh.visible = quality.secondaryDetailsVisible;
    beaconInst.visible = beaconsAllowedByTime && secondaryDetailsAllowed;

    const castPropShadows = quality.shadowsEnabled && quality.propShadows;
    coneMesh.castShadow = castPropShadows;
    barrelMesh.castShadow = castPropShadows;
    tyreStackMesh.castShadow = castPropShadows;
    bollardMesh.castShadow = castPropShadows;
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    group,
    walls,
    ramps,
    overheadBoxes,
    destructibleProps,
    syncDestructibleProp,
    flushDestructibleProps,
    applyLightingPreset,
    applyQualityLod,
    mapData: {
      radiusM: circuit.maxExtentM,
      segments: minimapSegments,
      clippingZones,
      underpassZones,
      ramps: rampMarkers,
    },
    dispose,
  };
}
