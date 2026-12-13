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

  aCtx.fillStyle = '#1b1f27';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  let seed = 48271;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle longitudinal worn rubber tire-groove shading
  for (let i = 0; i < 6; i++) {
    const gx = (i / 6) * size + nextRand() * 32;
    const grad = aCtx.createLinearGradient(gx - 28, 0, gx + 28, 0);
    grad.addColorStop(0, 'rgba(10,12,16,0)');
    grad.addColorStop(0.5, 'rgba(10,12,16,0.22)');
    grad.addColorStop(1, 'rgba(10,12,16,0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(gx - 28, 0, 56, size);
  }

  for (let i = 0; i < 19000; i++) {
    const x = nextRand() * size;
    const y = nextRand() * size;
    const v = Math.floor(20 + nextRand() * 26);
    const sz = nextRand() > 0.84 ? 2 : 1;
    aCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    aCtx.fillRect(x, y, sz, sz);

    const bv = Math.floor(92 + nextRand() * 82);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, sz, sz);
  }

  aCtx.strokeStyle = 'rgba(8, 10, 14, 0.36)';
  aCtx.lineWidth = 2;
  aCtx.beginPath();
  aCtx.moveTo(0, size * 0.5);
  aCtx.lineTo(size, size * 0.5);
  aCtx.moveTo(size * 0.5, 0);
  aCtx.lineTo(size * 0.5, size);
  aCtx.stroke();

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

  return { albedo, bump };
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

        // Velvety atmospheric solar/lunar halo & crisp disc
        float sunHalo = pow(sunDot, 56.0) * 0.26 + pow(sunDot, 14.0) * 0.08;
        float sunDisc = smoothstep(0.9992, 0.99975, sunDot) * 1.05;
        sky += uSunCoreColor * (sunHalo + sunDisc);

        // Organic layered high-altitude wispy cirrus clouds (no vertical grid banding)
        vec2 cUv = dir.xz / (h + 0.22);
        float c1 = sin(cUv.x * 1.35 + cUv.y * 0.65) * 0.5 + 0.5;
        float c2 = sin(cUv.x * 2.9 - cUv.y * 1.8 + 1.4) * 0.5 + 0.5;
        float c3 = cos(cUv.x * 0.75 - cUv.y * 2.4 + 2.7) * 0.5 + 0.5;
        float cloudDensity = c1 * 0.48 + c2 * 0.32 + c3 * 0.20;
        float cloudMask = smoothstep(0.06, 0.22, h) * (1.0 - smoothstep(0.32, 0.72, h));
        float cloudAlpha = smoothstep(0.56, 0.88, cloudDensity) * cloudMask * uCloudStrength;
        vec3 cloudTint = mix(uCloudTint, uSunCoreColor, pow(sunDot, 2.2) * 0.55);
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

    const vIdx = i * 2;
    // Bottom skirt slightly below ground
    positions[vIdx * 3] = x;
    positions[vIdx * 3 + 1] = -3;
    positions[vIdx * 3 + 2] = z;

    // Ridge crest
    positions[(vIdx + 1) * 3] = x * 1.03;
    positions[(vIdx + 1) * 3 + 1] = peakY;
    positions[(vIdx + 1) * 3 + 2] = z * 1.03;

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

  const outerGroundMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x131720,
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  const outerGroundGeo = track(new THREE.PlaneGeometry(1400, 1400));
  outerGroundGeo.rotateX(-Math.PI / 2);
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.position.y = -0.06;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Far twilight mountain ridge ring + closer silhouette ridge band for authentic depth parallax
  const farRidgeGeo = track(buildMountainRidgeRingGeometry(520, 128, 22, 82, 0.9));
  const farRidgeMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x171b2d,
      side: THREE.DoubleSide,
    })
  );
  const farRidgeMesh = new THREE.Mesh(farRidgeGeo, farRidgeMat);
  group.add(farRidgeMesh);

  const nearRidgeGeo = track(buildMountainRidgeRingGeometry(385, 112, 10, 44, 3.4));
  const nearRidgeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x121622,
      roughness: 0.96,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  group.add(new THREE.Mesh(nearRidgeGeo, nearRidgeMat));

  // Distant motorsport complex tower lights along the horizon for atmospheric scale
  const beaconMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff5238,
      fog: false,
    })
  );
  const beaconGeo = track(new THREE.BoxGeometry(1.1, 1.1, 1.1));
  const beaconCount = 24;
  const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, beaconCount);
  for (let i = 0; i < beaconCount; i++) {
    const a = (i / beaconCount) * Math.PI * 2 + 0.12;
    const r = 368 + (i % 3) * 18;
    const h = 24 + ((i * 19) % 18);
    dummy.position.set(Math.cos(a) * r, h, Math.sin(a) * r);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    beaconInst.setMatrixAt(i, dummy.matrix);
  }
  beaconInst.computeBoundingSphere();
  group.add(beaconInst);

  // --- 2. Central Weathered Asphalt Proving Ground Pad + Shared Materials ---
  const { albedo, bump } = createAsphaltTextures(maxAnisotropy, 22, 22);
  track(albedo);
  track(bump);

  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: albedo,
      bumpMap: bump,
      bumpScale: 0.04,
      roughness: 0.62,
      metalness: 0.14,
    })
  );

  const padRadius = 80;
  const padGeo = track(new THREE.CylinderGeometry(padRadius, padRadius, 0.1, 32));
  const padMesh = new THREE.Mesh(padGeo, asphaltMat);
  padMesh.position.y = -0.05;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  const barrierMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b404c,
      roughness: 0.85,
      metalness: 0.08,
    })
  );
  const redStripMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      roughness: 0.42,
      metalness: 0.12,
    })
  );
  const whiteStripMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6eaf0,
      roughness: 0.45,
      metalness: 0.08,
    })
  );
  const trussMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262b35,
      metalness: 0.65,
      roughness: 0.42,
    })
  );
  const gantryGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff3b30,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );

  // --- 3. Central Arena Perimeter Ring with Open 29m North & South Circuit Portals! ---
  const barrierRadius = 76;
  const wallSegments = 16;
  const boundaryPts: Array<[number, number]> = [];
  const wallLen = 2 * barrierRadius * Math.sin(Math.PI / wallSegments) + 0.6;
  const wallGeo = track(new THREE.BoxGeometry(wallLen, 1.35, 1.4));
  const topStripGeo = track(new THREE.BoxGeometry(wallLen * 0.48, 0.22, 1.46));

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
    strip.position.set(wx, 1.29, wz);
    strip.rotation.y = rotY;
    group.add(strip);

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
    new THREE.MeshBasicMaterial({
      color: 0xd8dee8,
      transparent: true,
      opacity: 0.66,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const clipZoneMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const gridAccentMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xe0241a,
      transparent: true,
      opacity: 0.9,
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
  const { albedo: circuitAlbedo, bump: circuitBump } = createAsphaltTextures(maxAnisotropy, 3, 1);
  track(circuitAlbedo);
  track(circuitBump);

  const circuitAsphaltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: circuitAlbedo,
      bumpMap: circuitBump,
      bumpScale: 0.04,
      roughness: 0.58,
      metalness: 0.15,
    })
  );
  const shoulderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x20242d,
      roughness: 0.9,
      metalness: 0.04,
    })
  );

  // Paved shoulder apron + main 26m-wide drift tarmac ribbon
  const apronGeo = track(
    buildClosedRibbonGeometry(circuit.samples, -circuit.wallOffsetM, circuit.wallOffsetM, -0.025, 0.06)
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

  // Instanced Circuit Guardrails + Top Accent Rail + Exact Rapier Wall Colliders
  const cWallGeo = track(new THREE.BoxGeometry(1, 1.35, 1.2));
  const cRailGeo = track(new THREE.BoxGeometry(1, 0.22, 1.28));
  const circuitWallInst = new THREE.InstancedMesh(cWallGeo, barrierMat, circuit.walls.length);
  const redRails: THREE.Matrix4[] = [];
  const whiteRails: THREE.Matrix4[] = [];

  circuit.walls.forEach((w, idx) => {
    dummy.position.set(w.x, 0.675, w.z);
    dummy.rotation.set(0, w.rotY, 0);
    dummy.scale.set(w.length, 1, 1);
    dummy.updateMatrix();
    circuitWallInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(w.x, 1.29, w.z);
    dummy.updateMatrix();
    if (idx % 2 === 0) {
      redRails.push(dummy.matrix.clone());
    } else {
      whiteRails.push(dummy.matrix.clone());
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
    createGlowHaloTexture('rgba(255, 240, 212, 0.78)', 'rgba(255, 198, 134, 0.24)')
  );
  const floodHaloMat = track(
    new THREE.SpriteMaterial({
      map: floodHaloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.72,
    })
  );

  const floodHalos: THREE.Sprite[] = [];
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

    // Soft glowing twilight/night stadium floodlight halo bloom
    const halo = new THREE.Sprite(floodHaloMat);
    halo.position.set(0, 21.55, 1.2);
    halo.scale.set(12.5, 9.2, 1);
    mast.add(halo);
    floodHalos.push(halo);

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
