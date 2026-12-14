import * as THREE from 'three';
import type { ArenaBuildResult } from './arenaBuilder';
import { buildHeroDriftCar, type SculptedCarRig } from './carBuilder';
import type { QualityPreset, TimeOfDayPreset } from './graphicsPresets';
import type { SampledGhostPose } from './ghostReplay';
import type { GeneratedTrackGeometry, TrackId } from './trackCatalog';
import { HERO_CAR_SPEC } from './tyrePhysics';
import type { CarModelId } from './types';

type CircuitTrackId = Exclude<TrackId, 'free_roam'>;

interface BiomePalette {
  groundHex: number;
  groundDetailHex: number;
  shoulderHex: number;
  roadBaseHex: string;
  roadLaneHex: string;
  roadEdgeHex: string;
  roadNoiseDelta: number;
  roadRoughness: number;
  kerbPrimaryHex: number;
  kerbSecondaryHex: number;
  barrierMainHex: number;
  barrierAccentHex: number;
  gantryAccentHex: number;
  skyTintHex: number;
  ridgeFarHex: number;
  ridgeNearHex: number;
}

const BIOME_PALETTES: Record<CircuitTrackId, BiomePalette> = {
  city_night: {
    groundHex: 0x161a24,
    groundDetailHex: 0x202634,
    shoulderHex: 0x2a2f3a,
    roadBaseHex: '#252932',
    roadLaneHex: '#dce3ee',
    roadEdgeHex: '#f5b038',
    roadNoiseDelta: 14,
    roadRoughness: 0.90,
    kerbPrimaryHex: 0xd9383a,
    kerbSecondaryHex: 0xe6ebf2,
    barrierMainHex: 0x525a68,
    barrierAccentHex: 0xf59e0b,
    gantryAccentHex: 0x38bdf8,
    skyTintHex: 0x0e182e,
    ridgeFarHex: 0x131a2c,
    ridgeNearHex: 0x1c2538,
  },
  mountain_pass: {
    groundHex: 0x2d3a2c,
    groundDetailHex: 0x3c4a38,
    shoulderHex: 0x4b4c46,
    roadBaseHex: '#2f3238',
    roadLaneHex: '#e8a838',
    roadEdgeHex: '#d5dce4',
    roadNoiseDelta: 18,
    roadRoughness: 0.92,
    kerbPrimaryHex: 0xc93535,
    kerbSecondaryHex: 0xe8edf2,
    barrierMainHex: 0x8d959e,
    barrierAccentHex: 0xea580c,
    gantryAccentHex: 0xf97316,
    skyTintHex: 0x304258,
    ridgeFarHex: 0x334555,
    ridgeNearHex: 0x243628,
  },
  docks: {
    groundHex: 0x39404a,
    groundDetailHex: 0x2a313b,
    shoulderHex: 0x4c535d,
    roadBaseHex: '#4b5058',
    roadLaneHex: '#e6b834',
    roadEdgeHex: '#cfd6de',
    roadNoiseDelta: 20,
    roadRoughness: 0.93,
    kerbPrimaryHex: 0xeab308,
    kerbSecondaryHex: 0x1e242c,
    barrierMainHex: 0x5f6772,
    barrierAccentHex: 0xef4444,
    gantryAccentHex: 0xfacc15,
    skyTintHex: 0x283a52,
    ridgeFarHex: 0x283648,
    ridgeNearHex: 0x1e2b3a,
  },
  desert: {
    groundHex: 0xb97c52,
    groundDetailHex: 0x9b5d3b,
    shoulderHex: 0xa97652,
    roadBaseHex: '#3f3834',
    roadLaneHex: '#ecc468',
    roadEdgeHex: '#dfd3be',
    roadNoiseDelta: 22,
    roadRoughness: 0.94,
    kerbPrimaryHex: 0xc25934,
    kerbSecondaryHex: 0xede2ce,
    barrierMainHex: 0x9c7b62,
    barrierAccentHex: 0xd97706,
    gantryAccentHex: 0xf59e0b,
    skyTintHex: 0xc7926a,
    ridgeFarHex: 0x9e6346,
    ridgeNearHex: 0x80472f,
  },
  snow: {
    groundHex: 0xdce6f0,
    groundDetailHex: 0xc4d4e4,
    shoulderHex: 0xcad8e6,
    roadBaseHex: '#92a3b4',
    roadLaneHex: '#f1f6fc',
    roadEdgeHex: '#38bdf8',
    roadNoiseDelta: 18,
    roadRoughness: 0.89,
    kerbPrimaryHex: 0x0284c7,
    kerbSecondaryHex: 0xf0f6fc,
    barrierMainHex: 0xd8e4f0,
    barrierAccentHex: 0xe11d48,
    gantryAccentHex: 0x38bdf8,
    skyTintHex: 0xa8c6e4,
    ridgeFarHex: 0x8da6c2,
    ridgeNearHex: 0x6f8ba6,
  },
};

function seededRng(seedStart: number): () => number {
  let seed = seedStart % 2147483647;
  if (seed <= 0) seed += 2147483646;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function createBiomeRoadTexture(
  trackId: CircuitTrackId,
  palette: BiomePalette,
  maxAnisotropy: number
): { albedo: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = palette.roadBaseHex;
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  const rand = seededRng(trackId.length * 19381 + 4219);

  // Subtle longitudinal tire lanes (darker asphalt wear, or exposed slate tyre ruts on snow)
  if (trackId === 'snow') {
    const laneOffsets = [0.27, 0.42, 0.58, 0.73];
    for (const frac of laneOffsets) {
      const gx = frac * w;
      const grad = ctx.createLinearGradient(gx - 38, 0, gx + 38, 0);
      grad.addColorStop(0, 'rgba(62, 74, 88, 0)');
      grad.addColorStop(0.5, 'rgba(58, 70, 84, 0.55)');
      grad.addColorStop(1, 'rgba(62, 74, 88, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - 38, 0, 76, h);
    }
  } else if (trackId === 'docks') {
    // Concrete expansion joint grid
    ctx.strokeStyle = 'rgba(26, 30, 36, 0.42)';
    ctx.lineWidth = 3;
    for (let y = 0; y < h; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 128; x < w; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  } else if (trackId === 'desert') {
    // Windblown warm sand dust encroaching gently near road edges
    const leftGrad = ctx.createLinearGradient(0, 0, 110, 0);
    leftGrad.addColorStop(0, 'rgba(182, 126, 84, 0.62)');
    leftGrad.addColorStop(1, 'rgba(182, 126, 84, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, 110, h);

    const rightGrad = ctx.createLinearGradient(w - 110, 0, w, 0);
    rightGrad.addColorStop(0, 'rgba(182, 126, 84, 0)');
    rightGrad.addColorStop(1, 'rgba(182, 126, 84, 0.62)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(w - 110, 0, 110, h);
  } else {
    // Matte rubber wear bands
    const laneOffsets = [0.28, 0.72];
    for (const frac of laneOffsets) {
      const gx = frac * w;
      const grad = ctx.createLinearGradient(gx - 42, 0, gx + 42, 0);
      grad.addColorStop(0, 'rgba(14, 16, 20, 0)');
      grad.addColorStop(0.5, 'rgba(14, 16, 20, 0.25)');
      grad.addColorStop(1, 'rgba(14, 16, 20, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - 42, 0, 84, h);
    }
  }

  // Crushed mineral grain / snow sparkle texture
  const grainCount = 16000;
  for (let i = 0; i < grainCount; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const bright = rand() > 0.5;
    const alpha = 0.08 + rand() * 0.14;
    ctx.fillStyle = bright
      ? `rgba(255, 255, 255, ${alpha * (trackId === 'snow' ? 1.5 : 0.65)})`
      : `rgba(12, 14, 18, ${alpha})`;
    ctx.fillRect(x, y, 2, 2);

    const bv = Math.floor(96 + rand() * 64);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Crisp edge lines (left & right road edges)
  ctx.fillStyle = palette.roadEdgeHex;
  ctx.globalAlpha = trackId === 'snow' ? 0.55 : 0.85;
  ctx.fillRect(16, 0, 10, h);
  ctx.fillRect(w - 26, 0, 10, h);

  // Center lane markings (double solid amber for mountain_pass, dashed white/gold for others)
  ctx.fillStyle = palette.roadLaneHex;
  if (trackId === 'mountain_pass') {
    ctx.globalAlpha = 0.85;
    ctx.fillRect(w * 0.5 - 9, 0, 5, h);
    ctx.fillRect(w * 0.5 + 4, 0, 5, h);
  } else {
    ctx.globalAlpha = trackId === 'snow' ? 0.52 : 0.78;
    for (let y = 24; y < h; y += 128) {
      ctx.fillRect(w * 0.5 - 4, y, 8, 68);
    }
  }
  ctx.globalAlpha = 1.0;

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = Math.min(8, maxAnisotropy);

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = Math.min(4, maxAnisotropy);

  return { albedo, bump };
}

function createBiomeGroundTexture(
  trackId: CircuitTrackId,
  palette: BiomePalette,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const baseCol = new THREE.Color(palette.groundHex);
  const detCol = new THREE.Color(palette.groundDetailHex);
  ctx.fillStyle = `#${baseCol.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  const rand = seededRng(trackId.length * 8821 + 311);
  for (let i = 0; i < 48; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = 18 + rand() * 44;
    const grad = ctx.createRadialGradient(px, py, 2, px, py, r);
    grad.addColorStop(
      0,
      `rgba(${Math.round(detCol.r * 255)}, ${Math.round(detCol.g * 255)}, ${Math.round(detCol.b * 255)}, 0.42)`
    );
    grad.addColorStop(
      1,
      `rgba(${Math.round(detCol.r * 255)}, ${Math.round(detCol.g * 255)}, ${Math.round(detCol.b * 255)}, 0)`
    );
    ctx.fillStyle = grad;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }

  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createCheckeredStartTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const cell = 16;
  for (let y = 0; y < 64; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      ctx.fillStyle = ((x / cell + y / cell) & 1) === 0 ? '#f4f7fb' : '#11161e';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBannerTexture(title: string, subtitle: string, accentHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0d131d';
  ctx.fillRect(0, 0, 1024, 128);

  const acc = `#${new THREE.Color(accentHex).getHexString()}`;
  ctx.fillStyle = acc;
  ctx.fillRect(0, 0, 1024, 10);
  ctx.fillRect(0, 118, 1024, 10);

  // Subtle motorsport chevron accents on left & right ends
  ctx.fillStyle = acc;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(28, 22, 14, 84);
  ctx.fillRect(982, 22, 14, 84);
  ctx.globalAlpha = 1.0;

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 48);

  ctx.fillStyle = acc;
  ctx.font = 'bold 22px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 512, 95);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyscraperWindowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#121826';
  ctx.fillRect(0, 0, 128, 256);

  const rand = seededRng(7719);
  for (let y = 8; y < 248; y += 14) {
    for (let x = 6; x < 122; x += 14) {
      const r = rand();
      if (r > 0.36) {
        const warm = r > 0.72;
        ctx.fillStyle = warm
          ? `rgba(255, 224, 152, ${0.42 + rand() * 0.48})`
          : `rgba(148, 214, 255, ${0.35 + rand() * 0.45})`;
        ctx.fillRect(x, y, 8, 8);
      } else {
        ctx.fillStyle = 'rgba(26, 34, 52, 0.7)';
        ctx.fillRect(x, y, 8, 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildSplineRibbonGeometry(
  track: GeneratedTrackGeometry,
  innerOffset: number,
  outerOffset: number,
  yHeight: number,
  uvRepeatPerMeter = 0.065
): THREE.BufferGeometry {
  const { samples, totalLengthM } = track;
  const n = samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const sm = samples[i % n];
    const sDist = i === n ? totalLengthM : sm.s;
    const vCoord = sDist * uvRepeatPerMeter;

    const ix = sm.x + sm.nx * innerOffset;
    const iz = sm.z + sm.nz * innerOffset;
    const ox = sm.x + sm.nx * outerOffset;
    const oz = sm.z + sm.nz * outerOffset;

    positions.push(ix, yHeight, iz, ox, yHeight, oz);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, vCoord, 1, vCoord);

    if (i < n) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createSkyDomeShader(): {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
} {
  const uniforms: Record<string, THREE.IUniform> = {
    uZenithColor: { value: new THREE.Color(0x1c3562) },
    uMidColor: { value: new THREE.Color(0x4c6896) },
    uHorizonColor: { value: new THREE.Color(0xbd8874) },
    uSunsetColor: { value: new THREE.Color(0xe68b52) },
    uSunCoreColor: { value: new THREE.Color(0xffe0b2) },
    uSunDir: { value: new THREE.Vector3(0.42, 0.19, -0.88).normalize() },
    uSunsetStrength: { value: 0.62 },
    uStarsStrength: { value: 0.08 },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunsetColor;
      uniform vec3 uSunCoreColor;
      uniform vec3 uSunDir;
      uniform float uSunsetStrength;
      uniform float uStarsStrength;
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uZenithColor, smoothstep(0.24, 0.85, h));

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float horizonGlow = pow(sunDot, 5.0) * (1.0 - smoothstep(0.0, 0.45, h)) * uSunsetStrength;
        sky += uSunsetColor * horizonGlow * 0.72;

        float sunDisc = smoothstep(0.9975, 0.9994, sunDot);
        float sunHalo = pow(sunDot, 48.0) * 0.35;
        sky += uSunCoreColor * (sunDisc * 1.15 + sunHalo);

        if (uStarsStrength > 0.02 && h > 0.12) {
          vec3 grid = floor(dir * 260.0);
          float s = hash31(grid);
          float star = step(0.9965, s) * smoothstep(0.12, 0.45, h) * uStarsStrength;
          sky += vec3(0.85, 0.91, 1.0) * star;
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(780, 28, 18), mat);
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

function minDistanceToTrack(
  track: GeneratedTrackGeometry,
  x: number,
  z: number
): number {
  let bestSq = Infinity;
  const samples = track.samples;
  for (let i = 0; i < samples.length; i += 2) {
    const dx = samples[i].x - x;
    const dz = samples[i].z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

/**
 * Builds any of the 5 themed procedural circuits with spline road, apex kerbs,
 * checkpoints, biome-specific instanced 3D landmarks, and dynamic Day/Dusk/Night support.
 */
export function buildThemedCircuitTrack(
  track: GeneratedTrackGeometry,
  maxAnisotropy: number
): ArenaBuildResult {
  const trackId = track.definition.id as CircuitTrackId;
  const palette = BIOME_PALETTES[trackId];
  const group = new THREE.Group();
  group.name = `Track_${trackId}`;

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTex.push(t);
    return t;
  };

  // 1. Dynamic atmospheric sky dome
  const sky = createSkyDomeShader();
  trackGeo(sky.mesh.geometry);
  trackMat(sky.mesh.material as THREE.Material);
  group.add(sky.mesh);

  // 2. Biome ground plane (or Harbor water + concrete port deck for Docks)
  const groundTex = trackTex(createBiomeGroundTexture(trackId, palette, maxAnisotropy));
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.96,
      metalness: 0.02,
    })
  );
  const groundGeo = trackGeo(new THREE.PlaneGeometry(1300, 1300));
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = -0.04;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  if (trackId === 'docks') {
    // Calm dark harbor water surrounding the industrial port peninsula
    const waterGeo = trackGeo(new THREE.RingGeometry(270, 680, 48));
    const waterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x10253a,
        roughness: 0.34,
        metalness: 0.18,
      })
    );
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -0.02;
    group.add(waterMesh);
  }

  // 3. Distant horizon mountain / skyline silhouette ring
  const ridgeMatFar = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.ridgeFarHex,
      roughness: 0.98,
      metalness: 0.0,
    })
  );
  const ridgeSegs = 64;
  const ridgePos: number[] = [];
  const ridgeIdx: number[] = [];
  const randRidge = seededRng(trackId.length * 919 + 41);
  for (let i = 0; i <= ridgeSegs; i++) {
    const ang = (i / ridgeSegs) * Math.PI * 2;
    const r = 560;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const peakBase =
      trackId === 'mountain_pass' || trackId === 'snow'
        ? 68 + Math.sin(ang * 5) * 28 + Math.cos(ang * 11) * 18 + randRidge() * 14
        : trackId === 'desert'
          ? 44 + (Math.sin(ang * 6) > 0.15 ? 24 : 4) + randRidge() * 6
          : trackId === 'city_night'
            ? 38 + Math.floor(randRidge() * 4) * 16
            : 26 + Math.sin(ang * 4) * 10 + randRidge() * 8;
    ridgePos.push(x, -4, z, x, peakBase, z);
    if (i < ridgeSegs) {
      const b = i * 2;
      ridgeIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const ridgeGeo = trackGeo(new THREE.BufferGeometry());
  ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ridgePos, 3));
  ridgeGeo.setIndex(ridgeIdx);
  ridgeGeo.computeVertexNormals();
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMatFar);
  group.add(ridgeMesh);

  // 4. Lofted shoulders & matte road ribbon
  const { roadHalfWidthM, wallOffsetM } = track;
  const shoulderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.shoulderHex,
      roughness: 0.95,
      metalness: 0.02,
    })
  );
  const shoulderGeo = trackGeo(
    buildSplineRibbonGeometry(track, -wallOffsetM, wallOffsetM, 0.004, 0.05)
  );
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;
  group.add(shoulderMesh);

  const roadTextures = createBiomeRoadTexture(trackId, palette, maxAnisotropy);
  trackTex(roadTextures.albedo);
  trackTex(roadTextures.bump);
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: roadTextures.albedo,
      bumpMap: roadTextures.bump,
      bumpScale: 0.04,
      roughness: palette.roadRoughness,
      metalness: 0.03,
    })
  );
  const roadGeo = trackGeo(
    buildSplineRibbonGeometry(track, -roadHalfWidthM, roadHalfWidthM, 0.015, 0.045)
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // 5. Instanced 3D apex kerbs on corners with notable curvature
  const kerbInstancesA: THREE.Matrix4[] = [];
  const kerbInstancesB: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < track.samples.length; i++) {
    const sm = track.samples[i];
    const next = track.samples[(i + 1) % track.samples.length];
    if (Math.abs(sm.curvature) < 0.006) continue;
    const innerSign = sm.curvature > 0 ? -1 : 1;
    const mx = (sm.x + next.x) * 0.5 + sm.nx * (roadHalfWidthM + 0.55) * innerSign;
    const mz = (sm.z + next.z) * 0.5 + sm.nz * (roadHalfWidthM + 0.55) * innerSign;
    const segLen = Math.hypot(next.x - sm.x, next.z - sm.z) + 0.25;
    const rotY = -Math.atan2(next.z - sm.z, next.x - sm.x);

    dummy.position.set(mx, 0.055, mz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(segLen, 1, 1);
    dummy.updateMatrix();
    if ((i & 1) === 0) {
      kerbInstancesA.push(dummy.matrix.clone());
    } else {
      kerbInstancesB.push(dummy.matrix.clone());
    }
  }

  const kerbBoxGeo = trackGeo(new THREE.BoxGeometry(1, 0.11, 1.15));
  const kerbMatA = trackMat(
    new THREE.MeshStandardMaterial({ color: palette.kerbPrimaryHex, roughness: 0.85, metalness: 0.05 })
  );
  const kerbMatB = trackMat(
    new THREE.MeshStandardMaterial({ color: palette.kerbSecondaryHex, roughness: 0.85, metalness: 0.05 })
  );
  if (kerbInstancesA.length > 0) {
    const instA = new THREE.InstancedMesh(kerbBoxGeo, kerbMatA, kerbInstancesA.length);
    kerbInstancesA.forEach((m, idx) => instA.setMatrixAt(idx, m));
    instA.receiveShadow = true;
    group.add(instA);
  }
  if (kerbInstancesB.length > 0) {
    const instB = new THREE.InstancedMesh(kerbBoxGeo, kerbMatB, kerbInstancesB.length);
    kerbInstancesB.forEach((m, idx) => instB.setMatrixAt(idx, m));
    instB.receiveShadow = true;
    group.add(instB);
  }

  // 6. Instanced inner & outer safety barriers (biome-styled walls/guardrails/snowbanks)
  const barrierHeight = trackId === 'snow' ? 1.15 : trackId === 'city_night' ? 1.3 : 1.05;
  const barrierDepth = trackId === 'snow' ? 1.75 : 0.72;
  const barrierGeo = trackGeo(new THREE.BoxGeometry(1, barrierHeight, barrierDepth));
  const barrierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.barrierMainHex,
      roughness: trackId === 'snow' ? 0.92 : 0.84,
      metalness: trackId === 'mountain_pass' ? 0.32 : 0.08,
    })
  );
  const barrierAccentGeo = trackGeo(new THREE.BoxGeometry(1, 0.16, barrierDepth + 0.06));
  const barrierAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.barrierAccentHex,
      emissive: new THREE.Color(palette.barrierAccentHex),
      emissiveIntensity: 0.25,
      roughness: 0.65,
      metalness: 0.1,
    })
  );

  const wallCount = track.walls.length;
  const barrierInst = new THREE.InstancedMesh(barrierGeo, barrierMat, wallCount);
  const accentInst = new THREE.InstancedMesh(barrierAccentGeo, barrierAccentMat, wallCount);
  barrierInst.receiveShadow = true;
  for (let i = 0; i < wallCount; i++) {
    const w = track.walls[i];
    dummy.position.set(w.x, barrierHeight * 0.5, w.z);
    dummy.rotation.set(0, w.rotY, 0);
    dummy.scale.set(w.length, 1, 1);
    dummy.updateMatrix();
    barrierInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(w.x, barrierHeight - 0.18, w.z);
    dummy.updateMatrix();
    accentInst.setMatrixAt(i, dummy.matrix);
  }
  group.add(barrierInst, accentInst);

  // 7. Start/Finish checkered line + overhead gantry + sleek Checkpoint timing arches
  const startCp = track.checkpoints[0];
  const startRotY = Math.atan2(-startCp.tx, -startCp.tz);

  const checkeredTex = trackTex(createCheckeredStartTexture());
  const startLineMat = trackMat(
    new THREE.MeshStandardMaterial({ map: checkeredTex, roughness: 0.88, metalness: 0.04 })
  );
  const startLineGeo = trackGeo(new THREE.PlaneGeometry(roadHalfWidthM * 2, 4.2));
  const startLine = new THREE.Mesh(startLineGeo, startLineMat);
  startLine.rotation.x = -Math.PI / 2;
  startLine.rotation.z = startRotY;
  startLine.position.set(startCp.x, 0.03, startCp.z);
  group.add(startLine);

  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startCp.x, 0, startCp.z);
  gantryGroup.rotation.y = startRotY;

  const spanW = wallOffsetM * 2 + 1.2;
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.9, 8.6, 0.9));
  const gantrySteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.62, metalness: 0.45 })
  );
  const leftPillar = new THREE.Mesh(pillarGeo, gantrySteelMat);
  leftPillar.position.set(-spanW * 0.5, 4.3, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, gantrySteelMat);
  rightPillar.position.set(spanW * 0.5, 4.3, 0);

  const beamGeo = trackGeo(new THREE.BoxGeometry(spanW + 1.2, 2.2, 1.1));
  const bannerTex = trackTex(
    createBannerTexture(
      track.definition.shortName,
      `${track.definition.location} · START / FINISH`,
      palette.gantryAccentHex
    )
  );
  const bannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissive: new THREE.Color(palette.gantryAccentHex),
      emissiveMap: bannerTex,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      metalness: 0.1,
    })
  );
  const beamMesh = new THREE.Mesh(beamGeo, [
    gantrySteelMat,
    gantrySteelMat,
    gantrySteelMat,
    gantrySteelMat,
    bannerMat,
    bannerMat,
  ]);
  beamMesh.position.set(0, 7.6, 0);
  gantryGroup.add(leftPillar, rightPillar, beamMesh);
  group.add(gantryGroup);

  // Checkpoint pylons & overhead timing strip for CP 1..5
  const cpPylonGeo = trackGeo(new THREE.BoxGeometry(0.48, 6.2, 0.48));
  const cpStripGeo = trackGeo(new THREE.BoxGeometry(spanW, 0.42, 0.35));
  const cpAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.gantryAccentHex,
      emissive: new THREE.Color(palette.gantryAccentHex),
      emissiveIntensity: 0.85,
      roughness: 0.35,
      metalness: 0.2,
    })
  );
  for (let c = 1; c < track.checkpoints.length; c++) {
    const cp = track.checkpoints[c];
    const cpGroup = new THREE.Group();
    cpGroup.position.set(cp.x, 0, cp.z);
    cpGroup.rotation.y = Math.atan2(-cp.tx, -cp.tz);

    const pL = new THREE.Mesh(cpPylonGeo, gantrySteelMat);
    pL.position.set(-spanW * 0.5, 3.1, 0);
    const pR = new THREE.Mesh(cpPylonGeo, gantrySteelMat);
    pR.position.set(spanW * 0.5, 3.1, 0);
    const strip = new THREE.Mesh(cpStripGeo, cpAccentMat);
    strip.position.set(0, 6.0, 0);
    cpGroup.add(pL, pR, strip);
    group.add(cpGroup);
  }

  // Painted drift clipping zone rings on outer corner apexes
  const clipGeo = trackGeo(new THREE.RingGeometry(4.2, 5.1, 24));
  const clipMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    })
  );
  for (const cz of track.clippingZones) {
    const ring = new THREE.Mesh(clipGeo, clipMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cz.x, 0.032, cz.z);
    group.add(ring);
  }

  // 8. Roadside lighting / marker poles (instanced along outer edge)
  const lampHeadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3dc,
      emissive: new THREE.Color(trackId === 'city_night' ? 0xffe4b0 : 0xffffff),
      emissiveIntensity: 1.2,
      roughness: 0.3,
    })
  );
  const poleMatrices: THREE.Matrix4[] = [];
  const headMatrices: THREE.Matrix4[] = [];
  const poleStep = trackId === 'city_night' ? 4 : trackId === 'snow' ? 6 : 8;
  for (let i = 0; i < track.samples.length; i += poleStep) {
    const sm = track.samples[i];
    const px = sm.x + sm.nx * (wallOffsetM + 1.6);
    const pz = sm.z + sm.nz * (wallOffsetM + 1.6);
    const rotY = Math.atan2(sm.nx, sm.nz);
    const poleH = trackId === 'snow' ? 3.2 : 8.5;

    dummy.position.set(px, poleH * 0.5, pz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, poleH, 1);
    dummy.updateMatrix();
    poleMatrices.push(dummy.matrix.clone());

    dummy.position.set(px - sm.nx * 1.4, poleH - 0.1, pz - sm.nz * 1.4);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    headMatrices.push(dummy.matrix.clone());
  }

  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 1, 8));
  const poleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: trackId === 'snow' ? 0xdc2626 : 0x3b4454,
      roughness: 0.6,
      metalness: 0.45,
    })
  );
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, poleMatrices.length);
  poleMatrices.forEach((m, i) => poleInst.setMatrixAt(i, m));
  group.add(poleInst);

  const headGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.24, 1.4));
  const headInst = new THREE.InstancedMesh(headGeo, lampHeadMat, headMatrices.length);
  headMatrices.forEach((m, i) => headInst.setMatrixAt(i, m));
  group.add(headInst);

  // 9. Distinctive Instanced 3D Biome Landmarks (strictly outside road corridor!)
  const secondaryGroup = new THREE.Group();
  group.add(secondaryGroup);
  const rand = seededRng(trackId.length * 4409 + 997);
  const clearanceM = wallOffsetM + 16;

  if (trackId === 'city_night') {
    const winTex = trackTex(createSkyscraperWindowTexture());
    const towerMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: winTex,
        emissive: new THREE.Color(0x88b4e8),
        emissiveMap: winTex,
        emissiveIntensity: 0.72,
        roughness: 0.72,
        metalness: 0.22,
      })
    );
    const towerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const towerMats: THREE.Matrix4[] = [];
    const roofBeaconMats: THREE.Matrix4[] = [];

    for (let i = 0; i < 150; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = i < 40 ? 25 + rand() * 115 : 230 + rand() * 195;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM + 10) continue;

      const w = 14 + rand() * 24;
      const d = 14 + rand() * 24;
      const h = 34 + rand() * 98;
      dummy.position.set(x, h * 0.5, z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      towerMats.push(dummy.matrix.clone());

      dummy.position.set(x, h + 1.2, z);
      dummy.scale.set(w * 0.7, 0.8, d * 0.7);
      dummy.updateMatrix();
      roofBeaconMats.push(dummy.matrix.clone());
    }
    if (towerMats.length > 0) {
      const inst = new THREE.InstancedMesh(towerGeo, towerMat, towerMats.length);
      towerMats.forEach((m, idx) => inst.setMatrixAt(idx, m));
      secondaryGroup.add(inst);

      const capMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: new THREE.Color(0x0ea5e9),
          emissiveIntensity: 1.0,
          roughness: 0.4,
        })
      );
      const capInst = new THREE.InstancedMesh(towerGeo, capMat, roofBeaconMats.length);
      roofBeaconMats.forEach((m, idx) => capInst.setMatrixAt(idx, m));
      secondaryGroup.add(capInst);
    }
  } else if (trackId === 'mountain_pass') {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.4, 0.65, 4.5, 6));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.94 }));
    const foliageGeo = trackGeo(new THREE.ConeGeometry(4.2, 12.5, 7));
    const foliageMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x22402b, roughness: 0.92, metalness: 0.02 })
    );
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));
    const rockMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x585d63, roughness: 0.95, metalness: 0.04 })
    );

    const trunks: THREE.Matrix4[] = [];
    const cones: THREE.Matrix4[] = [];
    const rocks: THREE.Matrix4[] = [];

    for (let i = 0; i < 240; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = i < 60 ? 15 + rand() * 110 : 210 + rand() * 210;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM - 2) continue;

      const s = 0.8 + rand() * 1.1;
      dummy.position.set(x, 2.2 * s, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.push(dummy.matrix.clone());

      dummy.position.set(x, 8.6 * s, z);
      dummy.updateMatrix();
      cones.push(dummy.matrix.clone());
    }

    for (let i = 0; i < 42; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = i < 14 ? 20 + rand() * 90 : 235 + rand() * 150;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM + 12) continue;
      const rx = 12 + rand() * 24;
      const ry = 14 + rand() * 34;
      const rz = 12 + rand() * 24;
      dummy.position.set(x, ry * 0.42, z);
      dummy.rotation.set(rand() * 0.3, rand() * Math.PI, rand() * 0.3);
      dummy.scale.set(rx, ry, rz);
      dummy.updateMatrix();
      rocks.push(dummy.matrix.clone());
    }

    if (trunks.length > 0) {
      const tInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trunks.length);
      const fInst = new THREE.InstancedMesh(foliageGeo, foliageMat, cones.length);
      trunks.forEach((m, i) => tInst.setMatrixAt(i, m));
      cones.forEach((m, i) => fInst.setMatrixAt(i, m));
      secondaryGroup.add(tInst, fInst);
    }
    if (rocks.length > 0) {
      const rInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
      rocks.forEach((m, i) => rInst.setMatrixAt(i, m));
      secondaryGroup.add(rInst);
    }
  } else if (trackId === 'docks') {
    // Multi-colored stacked 40ft shipping containers + giant harbor gantry cranes
    const containerGeo = trackGeo(new THREE.BoxGeometry(12.2, 2.9, 2.6));
    const containerPalette = [0xb91c1c, 0x1d4ed8, 0xd97706, 0x0f766e, 0x475569];
    const containerMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.18 })
    );
    const cMatrices: THREE.Matrix4[] = [];
    const cColors: THREE.Color[] = [];

    for (let i = 0; i < 120; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = i < 42 ? 12 + rand() * 105 : 210 + rand() * 90;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM + 4) continue;

      const rotY = Math.round(rand() * 3) * (Math.PI * 0.5);
      const stackH = 1 + Math.floor(rand() * 3);
      for (let s = 0; s < stackH; s++) {
        dummy.position.set(x, 1.45 + s * 2.94, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cMatrices.push(dummy.matrix.clone());
        cColors.push(new THREE.Color(containerPalette[Math.floor(rand() * containerPalette.length)]));
      }
    }
    if (cMatrices.length > 0) {
      const cInst = new THREE.InstancedMesh(containerGeo, containerMat, cMatrices.length);
      cMatrices.forEach((m, i) => {
        cInst.setMatrixAt(i, m);
        cInst.setColorAt(i, cColors[i]);
      });
      if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
      secondaryGroup.add(cInst);
    }

    // 8 towering yellow/red steel port gantry cranes overlooking the harbor
    const craneSteelMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55, metalness: 0.42 })
    );
    const craneAccentMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55, metalness: 0.35 })
    );
    const legGeo = trackGeo(new THREE.BoxGeometry(1.8, 34, 1.8));
    const boomGeo = trackGeo(new THREE.BoxGeometry(46, 2.4, 3.2));
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + 0.25;
      const cx = Math.cos(ang) * 265;
      const cz = Math.sin(ang) * 265;
      const crane = new THREE.Group();
      crane.position.set(cx, 0, cz);
      crane.rotation.y = -ang + Math.PI * 0.5;
      for (const lx of [-6, 6]) {
        for (const lz of [-4, 4]) {
          const leg = new THREE.Mesh(legGeo, craneSteelMat);
          leg.position.set(lx, 17, lz);
          crane.add(leg);
        }
      }
      const boom = new THREE.Mesh(boomGeo, craneAccentMat);
      boom.position.set(0, 32, 0);
      crane.add(boom);
      secondaryGroup.add(crane);
    }
  } else if (trackId === 'desert') {
    // Layered terracotta red-rock mesas/buttes + scattered canyon boulders
    const mesaGeo = trackGeo(new THREE.CylinderGeometry(0.68, 1.0, 1.0, 7));
    const mesaMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x9c4d32, roughness: 0.96, metalness: 0.02 })
    );
    const capMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb86643, roughness: 0.95, metalness: 0.02 })
    );
    const boulderGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));

    const mesaBase: THREE.Matrix4[] = [];
    const mesaCaps: THREE.Matrix4[] = [];
    const boulders: THREE.Matrix4[] = [];

    for (let i = 0; i < 42; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = i < 10 ? 20 + rand() * 95 : 265 + rand() * 195;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM + 14) continue;

      const rad = 18 + rand() * 34;
      const h = 18 + rand() * 44;
      dummy.position.set(x, h * 0.5, z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(rad, h, rad * (0.75 + rand() * 0.45));
      dummy.updateMatrix();
      mesaBase.push(dummy.matrix.clone());

      dummy.position.set(x, h + 3.5, z);
      dummy.scale.set(rad * 0.65, 7.5, rad * 0.65);
      dummy.updateMatrix();
      mesaCaps.push(dummy.matrix.clone());
    }

    for (let i = 0; i < 130; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 20 + rand() * 360;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM - 3) continue;
      const s = 1.4 + rand() * 4.2;
      dummy.position.set(x, s * 0.42, z);
      dummy.rotation.set(rand(), rand() * Math.PI, rand());
      dummy.scale.set(s * 1.2, s * 0.72, s);
      dummy.updateMatrix();
      boulders.push(dummy.matrix.clone());
    }

    if (mesaBase.length > 0) {
      const mInst = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaBase.length);
      const cInst = new THREE.InstancedMesh(mesaGeo, capMat, mesaCaps.length);
      mesaBase.forEach((m, i) => mInst.setMatrixAt(i, m));
      mesaCaps.forEach((m, i) => cInst.setMatrixAt(i, m));
      secondaryGroup.add(mInst, cInst);
    }
    if (boulders.length > 0) {
      const bInst = new THREE.InstancedMesh(boulderGeo, capMat, boulders.length);
      boulders.forEach((m, i) => bInst.setMatrixAt(i, m));
      secondaryGroup.add(bInst);
    }
  } else if (trackId === 'snow') {
    // 3-tier snow-frosted alpine spruce trees with timber trunks + snow mounds + alpine lodges
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.48, 3.2, 6));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x453224, roughness: 0.94 }));
    const spruceLowGeo = trackGeo(new THREE.ConeGeometry(3.6, 6.2, 8));
    const spruceMidGeo = trackGeo(new THREE.ConeGeometry(2.7, 5.2, 8));
    const spruceBaseMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1b3830, roughness: 0.92 })
    );
    const snowCapGeo = trackGeo(new THREE.ConeGeometry(1.9, 4.2, 8));
    const snowCapMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.90 })
    );
    const driftGeo = trackGeo(new THREE.SphereGeometry(1, 10, 7));

    const trunks: THREE.Matrix4[] = [];
    const lowTiers: THREE.Matrix4[] = [];
    const midTiers: THREE.Matrix4[] = [];
    const caps: THREE.Matrix4[] = [];
    const drifts: THREE.Matrix4[] = [];

    for (let i = 0; i < 230; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = i < 56 ? 14 + rand() * 105 : 210 + rand() * 200;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM - 2) continue;

      const s = 0.72 + rand() * 1.1;
      const rot = rand() * Math.PI * 2;
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(s, s, s);

      dummy.position.set(x, 1.6 * s, z);
      dummy.updateMatrix();
      trunks.push(dummy.matrix.clone());

      dummy.position.set(x, 4.8 * s, z);
      dummy.updateMatrix();
      lowTiers.push(dummy.matrix.clone());

      dummy.position.set(x, 7.6 * s, z);
      dummy.updateMatrix();
      midTiers.push(dummy.matrix.clone());

      dummy.position.set(x, 10.1 * s, z);
      dummy.updateMatrix();
      caps.push(dummy.matrix.clone());
    }

    for (let i = 0; i < 70; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 20 + rand() * 320;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (minDistanceToTrack(track, x, z) < clearanceM) continue;
      const sx = 9 + rand() * 16;
      const sy = 2.5 + rand() * 4.5;
      const sz = 9 + rand() * 16;
      dummy.position.set(x, sy * 0.25, z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      drifts.push(dummy.matrix.clone());
    }

    if (trunks.length > 0) {
      const trInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trunks.length);
      const lInst = new THREE.InstancedMesh(spruceLowGeo, spruceBaseMat, lowTiers.length);
      const mInst = new THREE.InstancedMesh(spruceMidGeo, spruceBaseMat, midTiers.length);
      const cInst = new THREE.InstancedMesh(snowCapGeo, snowCapMat, caps.length);
      trunks.forEach((m, i) => trInst.setMatrixAt(i, m));
      lowTiers.forEach((m, i) => lInst.setMatrixAt(i, m));
      midTiers.forEach((m, i) => mInst.setMatrixAt(i, m));
      caps.forEach((m, i) => cInst.setMatrixAt(i, m));
      secondaryGroup.add(trInst, lInst, mInst, cInst);
    }
    if (drifts.length > 0) {
      const dInst = new THREE.InstancedMesh(driftGeo, snowCapMat, drifts.length);
      drifts.forEach((m, i) => dInst.setMatrixAt(i, m));
      secondaryGroup.add(dInst);
    }

    // 4 cozy timber alpine timing chalets with warm glowing windows near infield
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.9 }));
    const winGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd58a,
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: 1.15,
        roughness: 0.35,
      })
    );
    const chaletBodyGeo = trackGeo(new THREE.BoxGeometry(14, 6.2, 10));
    const chaletRoofGeo = trackGeo(new THREE.ConeGeometry(11.5, 5.2, 4));
    const chaletWinGeo = trackGeo(new THREE.BoxGeometry(10.5, 1.8, 10.2));
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + 0.6;
      const x = Math.cos(ang) * 76;
      const z = Math.sin(ang) * 76;
      if (minDistanceToTrack(track, x, z) < clearanceM + 4) continue;
      const chalet = new THREE.Group();
      chalet.position.set(x, 0, z);
      chalet.rotation.y = ang;
      const body = new THREE.Mesh(chaletBodyGeo, woodMat);
      body.position.y = 3.1;
      const win = new THREE.Mesh(chaletWinGeo, winGlowMat);
      win.position.y = 3.2;
      const roof = new THREE.Mesh(chaletRoofGeo, snowCapMat);
      roof.position.y = 8.4;
      roof.rotation.y = Math.PI * 0.25;
      chalet.add(body, win, roof);
      secondaryGroup.add(chalet);
    }
  }

  const applyLightingPreset = (preset: TimeOfDayPreset) => {
    const skyTint = new THREE.Color(palette.skyTintHex);
    const mixStrength = preset.id === 'night' ? 0.28 : 0.18;

    sky.uniforms.uZenithColor.value.setHex(preset.zenithHex).lerp(skyTint, mixStrength);
    sky.uniforms.uMidColor.value.setHex(preset.midSkyHex).lerp(skyTint, mixStrength);
    sky.uniforms.uHorizonColor.value.setHex(preset.horizonHex).lerp(skyTint, mixStrength * 0.8);
    sky.uniforms.uSunsetColor.value.setHex(preset.sunsetHex);
    sky.uniforms.uSunCoreColor.value.setHex(preset.sunCoreHex);
    sky.uniforms.uSunDir.value.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]).normalize();
    sky.uniforms.uSunsetStrength.value = preset.sunsetSpreadStrength;
    sky.uniforms.uStarsStrength.value = preset.starsStrength;

    lampHeadMat.emissiveIntensity =
      preset.id === 'night' ? 2.4 : preset.id === 'dusk' ? 1.4 : 0.22;
    bannerMat.emissiveIntensity =
      preset.id === 'night' ? 0.95 : preset.id === 'dusk' ? 0.65 : 0.25;
    cpAccentMat.emissiveIntensity =
      preset.id === 'night' ? 1.35 : preset.id === 'dusk' ? 0.95 : 0.45;
  };

  const applyQualityLod = (quality: QualityPreset) => {
    secondaryGroup.visible = quality.secondaryDetailsVisible || quality.lodTier >= 1;
  };

  return {
    group,
    walls: track.wallColliders,
    ramps: [],
    overheadBoxes: [],
    destructibleProps: [],
    syncDestructibleProp: () => {},
    flushDestructibleProps: () => {},
    applyLightingPreset,
    applyQualityLod,
    mapData: track.mapData,
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTex) t.dispose();
    },
  };
}

export interface GhostCarRig {
  root: THREE.Group;
  modelId: CarModelId;
  setVisible: (visible: boolean) => void;
  updatePose: (pose: SampledGhostPose, dt: number) => void;
  dispose: () => void;
}

/**
 * Wraps the exact sculpted non-blocky car model in a translucent cyan holographic telemetry
 * material for smooth, zero-physics Time Trial ghost playback!
 */
export function buildGhostCarRig(
  modelId: CarModelId,
  isSoftwareGl = false
): GhostCarRig {
  const baseRig: SculptedCarRig = buildHeroDriftCar(HERO_CAR_SPEC, isSoftwareGl, modelId);

  const ghostBodyMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 0.65,
    roughness: 0.24,
    metalness: 0.15,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const ghostWheelMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: new THREE.Color(0x38bdf8),
    emissiveIntensity: 0.42,
    roughness: 0.4,
    metalness: 0.1,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  baseRig.contactShadow.visible = false;

  const wheelMeshes = new Set<THREE.Object3D>();
  for (const pivot of Object.values(baseRig.wheelPivots)) {
    pivot.spin.traverse((obj) => wheelMeshes.add(obj));
  }

  baseRig.root.traverse((obj) => {
    if (obj instanceof THREE.Light) {
      obj.visible = false;
      return;
    }
    if (obj instanceof THREE.Mesh) {
      if (obj === baseRig.contactShadow) {
        obj.visible = false;
        return;
      }
      // Hide additive/beam/flame/repair-laser FX quads so the holographic ghost car is a clean 3D silhouette
      const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (
        origMat &&
        (origMat.blending === THREE.AdditiveBlending ||
          (origMat.transparent && origMat.depthWrite === false))
      ) {
        obj.visible = false;
        return;
      }
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.renderOrder = 14;
      obj.material = wheelMeshes.has(obj) ? ghostWheelMat : ghostBodyMat;
    }
  });

  baseRig.root.visible = false;
  let wheelSpinRad = 0;

  return {
    root: baseRig.root,
    modelId,
    setVisible: (visible: boolean) => {
      baseRig.root.visible = visible;
    },
    updatePose: (pose: SampledGhostPose, dt: number) => {
      if (!pose.active) {
        baseRig.root.visible = false;
        return;
      }
      baseRig.root.visible = true;
      baseRig.root.position.set(pose.x, pose.y, pose.z);
      baseRig.root.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ');

      wheelSpinRad -= (pose.speedMps / HERO_CAR_SPEC.wheelRadiusM) * dt;
      baseRig.wheelPivots.fl.steer.rotation.y = pose.steer;
      baseRig.wheelPivots.fr.steer.rotation.y = pose.steer;
      baseRig.wheelPivots.fl.spin.rotation.x = wheelSpinRad;
      baseRig.wheelPivots.fr.spin.rotation.x = wheelSpinRad;
      baseRig.wheelPivots.rl.spin.rotation.x = wheelSpinRad;
      baseRig.wheelPivots.rr.spin.rotation.x = wheelSpinRad;
    },
    dispose: () => {
      ghostBodyMat.dispose();
      ghostWheelMat.dispose();
      baseRig.dispose();
    },
  };
}
