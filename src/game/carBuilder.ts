import * as THREE from 'three';
import {
  CAR_REPLICA_PROFILES,
  buildAirfoilWingBladeGeometry,
  buildConformingNosePatch,
  buildCurvedPillarRails,
  buildForgedWheelGeometries,
  buildSculptedBodyShell,
  buildSculptedGlassCanopy,
  buildSculptedHoodOverlay,
  buildSculptedRoofPanel,
  buildWheelArchFlareGeometry,
  evaluateBodyStation,
  evaluateNoseSurfacePoint,
  type CarModelId,
} from './carBodySculptor';
import type { QualityPreset, TimeOfDayPreset } from './graphicsPresets';
import type { CarDamageState, CarPhysicsSpec, VehicleTelemetry } from './types';

export interface SculptedCarRig {
  modelId: CarModelId;
  root: THREE.Group;
  chassisTiltGroup: THREE.Group;
  wheelPivots: {
    fl: { steer: THREE.Group; spin: THREE.Group; restY: number };
    fr: { steer: THREE.Group; spin: THREE.Group; restY: number };
    rl: { steer: THREE.Group; spin: THREE.Group; restY: number };
    rr: { steer: THREE.Group; spin: THREE.Group; restY: number };
  };
  brakeLightMaterial: THREE.MeshStandardMaterial;
  reverseLightMaterial: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
  applyLightingPreset: (preset: TimeOfDayPreset) => void;
  applyQualityLod: (quality: QualityPreset) => void;
  triggerRepairAnimation: (prevDamage: CarDamageState, durationSec: number) => void;
  updateVisuals: (telemetry: VehicleTelemetry, dt: number) => void;
  dispose: () => void;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.14,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.44)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCarbonWeaveTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#12151b';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#242a36';
  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      const offset = (y / 8) % 2 === 0 ? 0 : 4;
      ctx.fillRect((x + offset) % size, y, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

function createHoneycombGrilleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090b0f';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#262d38';
  ctx.lineWidth = 2;
  const step = 12;
  for (let y = -step; y < size + step; y += step) {
    for (let x = -step; x < size + step; x += step) {
      const ox = ((y / step) % 2) * (step * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + ox, y + 2);
      ctx.lineTo(x + ox + step * 0.5, y + step * 0.5);
      ctx.lineTo(x + ox, y + step - 2);
      ctx.lineTo(x + ox - step * 0.5, y + step * 0.5);
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  return tex;
}

function createIntercoolerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, 256, 128);
  // Horizontal brushed aluminum cooling tubes & vertical fin louvers
  for (let y = 8; y < 120; y += 10) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 6);
    grad.addColorStop(0, '#cfd8e4');
    grad.addColorStop(0.5, '#9aa6b8');
    grad.addColorStop(1, '#586474');
    ctx.fillStyle = grad;
    ctx.fillRect(14, y, 228, 6);
  }
  ctx.fillStyle = 'rgba(12, 16, 22, 0.36)';
  for (let x = 18; x < 240; x += 8) {
    ctx.fillRect(x, 8, 2, 112);
  }
  // Brushed cast-aluminum end tanks
  ctx.fillStyle = '#8b97a8';
  ctx.fillRect(0, 4, 14, 120);
  ctx.fillRect(242, 4, 14, 120);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBodyPanelShutlineBump(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);

  // Subtle recessed door seams, hood shutlines & trunk lid lines mapped to lofted U(length) x V(ring)
  ctx.strokeStyle = '#3c3c3c';
  ctx.lineWidth = 2.5;

  // Front bumper / hood seam (u ≈ 0.085)
  ctx.beginPath();
  ctx.moveTo(w * 0.085, h * 0.08);
  ctx.lineTo(w * 0.085, h * 0.92);
  ctx.stroke();

  // Hood side seams (u = 0.085..0.33, v = 0.35 and 0.65)
  ctx.beginPath();
  ctx.moveTo(w * 0.085, h * 0.35);
  ctx.lineTo(w * 0.33, h * 0.35);
  ctx.moveTo(w * 0.085, h * 0.65);
  ctx.lineTo(w * 0.33, h * 0.65);
  ctx.stroke();

  // Left & Right door vertical shutlines (u ≈ 0.36 and u ≈ 0.64)
  for (const [v0, v1] of [
    [0.03, 0.31],
    [0.69, 0.97],
  ]) {
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * v0);
    ctx.lineTo(w * 0.36, h * v1);
    ctx.moveTo(w * 0.64, h * v0);
    ctx.lineTo(w * 0.64, h * v1);
    ctx.stroke();
  }

  // Rear bumper & trunk seam (u ≈ 0.91)
  ctx.beginPath();
  ctx.moveTo(w * 0.91, h * 0.08);
  ctx.lineTo(w * 0.91, h * 0.92);
  ctx.stroke();

  // Trunk deck side shutlines (u = 0.78..0.96)
  ctx.beginPath();
  ctx.moveTo(w * 0.78, h * 0.36);
  ctx.lineTo(w * 0.96, h * 0.36);
  ctx.moveTo(w * 0.78, h * 0.64);
  ctx.lineTo(w * 0.96, h * 0.64);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);

  ctx.save();
  ctx.translate(64, 152);
  ctx.scale(0.95, 1.55);
  const grad = ctx.createRadialGradient(0, 52, 4, 0, 0, 62);
  grad.addColorStop(0, 'rgba(225, 240, 255, 0.36)');
  grad.addColorStop(0.32, 'rgba(210, 232, 255, 0.16)');
  grad.addColorStop(0.68, 'rgba(195, 220, 255, 0.05)');
  grad.addColorStop(1, 'rgba(190, 215, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRearGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 48, 38, 0.62)');
  grad.addColorStop(0.45, 'rgba(255, 28, 20, 0.22)');
  grad.addColorStop(1, 'rgba(255, 20, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNumberPlateTexture(plateText: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 88;
  const ctx = canvas.getContext('2d')!;
  // Authentic Japanese JDM white & forest-green motorsport plate styling
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, 256, 88);
  ctx.strokeStyle = '#1b2632';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 82);
  ctx.fillStyle = '#124a2f';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('YOKOHAMA 330', 128, 22);
  ctx.font = '700 38px "JetBrains Mono", monospace';
  ctx.fillText(plateText, 128, 58);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrilleBadgeTexture(badgeText: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#101318';
  ctx.fillRect(0, 0, 128, 48);
  ctx.strokeStyle = '#dce3ec';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 124, 44);
  ctx.fillStyle = '#ff3b30';
  ctx.font = '700 28px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 64, 25);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrakeRotorTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#8b95a4';
  ctx.fillRect(0, 0, size, size);

  // Brushed metallic rotor rings
  for (let r = 22; r < 60; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(235, 242, 250, 0.35)' : 'rgba(34, 40, 48, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Motorsport J-hook / slotted cooling grooves
  ctx.strokeStyle = 'rgba(18, 22, 28, 0.72)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
    ctx.lineTo(cx + Math.cos(a + 0.26) * 56, cy + Math.sin(a + 0.26) * 56);
    ctx.stroke();
  }
  // Dark center hat
  ctx.fillStyle = '#242932';
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRepairScanCurtainTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Glowing emerald-cyan motorsport laser scan grid & frame halo
  const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.14, w / 2, h / 2, w * 0.56);
  grad.addColorStop(0, 'rgba(34, 230, 168, 0.12)');
  grad.addColorStop(0.68, 'rgba(34, 230, 168, 0.34)');
  grad.addColorStop(0.92, 'rgba(130, 255, 220, 0.62)');
  grad.addColorStop(1, 'rgba(34, 230, 168, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal telemetry scan lines
  ctx.fillStyle = 'rgba(180, 255, 235, 0.22)';
  for (let y = 4; y < h; y += 8) {
    ctx.fillRect(4, y, w - 8, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a sleek curved fascia strip along X following a gentle parabolic Z arc
 * (used for curved front grilles, curved full-width FD3S taillight bar, and curved R34 tail fascia).
 */
function buildCurvedFasciaStripGeometry(
  width: number,
  height: number,
  depth: number,
  zArcBow: number,
  segsX = 16
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth, segsX, 2, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const halfW = Math.max(0.001, width * 0.5);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / halfW; // -1 .. 1
    // Parabolic curve: center sits at +zArcBow (or -zArcBow), edges curve smoothly back into fenders
    pos.setZ(i, pos.getZ(i) + zArcBow * (1 - nx * nx));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a curved beveled automotive aero side-skirt blade with subtle rear flick winglet.
 */
function buildSculptedSideSkirtGeometry(length: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const halfL = length * 0.5;
  shape.moveTo(-halfL, 0.0);
  shape.lineTo(-halfL + 0.08, 0.042);
  shape.lineTo(halfL - 0.14, 0.045);
  shape.quadraticCurveTo(halfL - 0.04, 0.052, halfL, 0.088);
  shape.lineTo(halfL, 0.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.095,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.0475);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a curved motorsport Brembo 6-piston brake caliper wrapping cleanly around the brake disc.
 */
function buildCurvedCaliperGeometry(rotorRadius: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const rIn = rotorRadius * 0.66;
  const rOut = rotorRadius * 1.04;
  const a0 = -0.48;
  const a1 = 0.52;
  shape.absarc(0, 0, rOut, a0, a1, false);
  shape.absarc(0, 0, rIn, a1, a0, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.translate(0, 0, -0.036);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an authentic Class-A curved JDM replica drift car
 * (Nissan Skyline GT-R R34, Mazda RX-7 FD3S Spirit R, or Nissan Silvia S15 Spec-R)
 * with high-resolution monotone-cubic sculpted bodywork, widebody wheel-arch flares,
 * solid contoured sheet-metal pillars & greenhouse, 100% body-conforming flush curved headlights,
 * authentic sculpted taillights, cambered NACA airfoil rear wings, recessed exposed FMIC,
 * concave 6-spoke forged wheels, and real-time brake, backfire & mid-drift repair animations.
 */
export function buildHeroDriftCar(
  spec: CarPhysicsSpec,
  isSoftwareGl: boolean,
  modelId: CarModelId = 'r34'
): SculptedCarRig {
  const profile = CAR_REPLICA_PROFILES[modelId] ?? CAR_REPLICA_PROFILES.r34;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const chassisTiltGroup = new THREE.Group();
  chassisTiltGroup.position.y = -0.38;
  root.add(chassisTiltGroup);

  const halfBase = spec.wheelbaseM * 0.5;
  const carbonTex = track(createCarbonWeaveTexture());
  const intercoolerTex = track(createIntercoolerTexture());
  const honeycombTex = track(createHoneycombGrilleTexture());
  const panelShutlineBump = track(createBodyPanelShutlineBump());

  // --- Realistic Automotive PBR Material Palette (Balanced Clearcoat, Zero Blinding Glare) ---
  const paintMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: profile.paintHex,
      metalness: profile.paintMetalness,
      roughness: profile.paintRoughness,
      clearcoat: 0.82,
      clearcoatRoughness: 0.1,
      bumpMap: panelShutlineBump,
      bumpScale: 0.007,
      envMapIntensity: 0.85,
    })
  );

  const smoothPaintMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: profile.paintHex,
      metalness: profile.paintMetalness,
      roughness: profile.paintRoughness,
      clearcoat: 0.82,
      clearcoatRoughness: 0.1,
      envMapIntensity: 0.85,
    })
  );

  const pillarPaintMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: profile.paintHex,
      metalness: profile.paintMetalness,
      roughness: profile.paintRoughness,
      clearcoat: 0.82,
      clearcoatRoughness: 0.1,
      envMapIntensity: 0.85,
      side: THREE.DoubleSide,
    })
  );

  const carbonMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: carbonTex,
      metalness: 0.24,
      roughness: 0.42,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.65,
    })
  );

  const darkTrimMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x101318,
      metalness: 0.08,
      roughness: 0.84,
      envMapIntensity: 0.22,
    })
  );

  const pillarTrimMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x0d1015,
      metalness: 0.12,
      roughness: 0.44,
      envMapIntensity: 0.35,
      side: THREE.DoubleSide,
    })
  );

  const honeycombMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: honeycombTex,
      metalness: 0.18,
      roughness: 0.72,
      envMapIntensity: 0.25,
    })
  );

  const smokedLensMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0d1016,
      metalness: 0.16,
      roughness: 0.14,
      clearcoat: 0.78,
      clearcoatRoughness: 0.08,
      envMapIntensity: 0.75,
      side: THREE.DoubleSide,
    })
  );

  const glassMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0c141f,
      metalness: 0.1,
      roughness: 0.08,
      clearcoat: 0.82,
      clearcoatRoughness: 0.08,
      ior: 1.52,
      transmission: isSoftwareGl ? 0 : 0.72,
      transparent: true,
      opacity: isSoftwareGl ? 0.64 : 0.9,
      depthWrite: false,
      envMapIntensity: 0.9,
    })
  );

  const clearCoverMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdce8f8,
      metalness: 0.06,
      roughness: 0.04,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      envMapIntensity: 1.45,
      side: THREE.DoubleSide,
    })
  );

  const headlightLeftMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      emissive: 0xd8ecff,
      emissiveIntensity: 3.0,
      roughness: 0.1,
      metalness: 0.1,
    })
  );

  const headlightRightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      emissive: 0xd8ecff,
      emissiveIntensity: 3.0,
      roughness: 0.1,
      metalness: 0.1,
    })
  );

  const amberMarkerMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xff8c1a,
      emissive: 0xff6e0a,
      emissiveIntensity: 1.45,
      roughness: 0.18,
      side: THREE.DoubleSide,
    })
  );

  const brakeLightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xd6140c,
      emissive: 0xff1c12,
      emissiveIntensity: 1.75,
      roughness: 0.14,
      metalness: 0.12,
    })
  );

  const reverseLightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe2ec,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      roughness: 0.16,
    })
  );

  const chromeMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f2,
      metalness: 0.95,
      roughness: 0.14,
      envMapIntensity: 1.25,
    })
  );

  const reflectorChromeMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xdce4f0,
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 1.2,
      side: THREE.DoubleSide,
    })
  );

  const intercoolerMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: intercoolerTex,
      metalness: 0.78,
      roughness: 0.28,
      envMapIntensity: 1.0,
    })
  );

  const tyreMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x15171c,
      metalness: 0.04,
      roughness: 0.86,
    })
  );

  const rimSpokeMaterial = track(
    new THREE.MeshStandardMaterial({
      color: profile.rimHex,
      metalness: 0.86,
      roughness: 0.22,
      envMapIntensity: 1.2,
    })
  );

  const rimLipMaterial = track(
    new THREE.MeshStandardMaterial({
      color: profile.rimLipHex,
      metalness: 0.94,
      roughness: 0.12,
      envMapIntensity: 1.35,
    })
  );

  const caliperMaterial = track(
    new THREE.MeshStandardMaterial({
      color: profile.caliperHex,
      metalness: 0.55,
      roughness: 0.26,
    })
  );

  const rotorTex = track(createBrakeRotorTexture());
  const rotorMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xb6c0cf,
      map: rotorTex,
      emissive: 0xff4414,
      emissiveIntensity: 0.0,
      metalness: 0.86,
      roughness: 0.28,
    })
  );

  const couplerBlueMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x1668d8,
      metalness: 0.15,
      roughness: 0.36,
    })
  );

  const accentRedMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xe62218,
      metalness: 0.25,
      roughness: 0.28,
    })
  );

  // --- 1. Class-A High-Resolution Sculpted Lower Body Shell & Widebody Wheel-Arch Flares ---
  const lowerGeo = track(buildSculptedBodyShell(profile, halfBase));
  const lowerPosAttr = lowerGeo.attributes.position as THREE.BufferAttribute;
  const lowerBasePositions = new Float32Array(lowerPosAttr.array);

  const lowerBodyMesh = new THREE.Mesh(lowerGeo, paintMaterial);
  lowerBodyMesh.castShadow = true;
  lowerBodyMesh.receiveShadow = true;
  chassisTiltGroup.add(lowerBodyMesh);

  // Sculpted widebody wheel-arch fender lip flares hugging all 4 circular wheel arches
  for (const isFront of [true, false]) {
    for (const side of [-1, 1] as const) {
      const flareGeo = track(buildWheelArchFlareGeometry(profile, halfBase, isFront, side));
      const flareMesh = new THREE.Mesh(flareGeo, pillarPaintMaterial);
      flareMesh.castShadow = true;
      flareMesh.receiveShadow = true;
      chassisTiltGroup.add(flareMesh);
    }
  }

  // Optional gloss-carbon hood skin (authentic JDM Silvia S15 drift build)
  if (profile.hoodCarbon) {
    const hoodGeo = track(buildSculptedHoodOverlay(profile, halfBase));
    const hoodMesh = new THREE.Mesh(hoodGeo, carbonMaterial);
    hoodMesh.castShadow = true;
    chassisTiltGroup.add(hoodMesh);
  }

  // Dark recessed inner wheel-well liners tucked strictly INSIDE the fender cavities
  const wheelWellGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 24));
  wheelWellGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-0.64, -halfBase],
    [0.64, -halfBase],
    [-0.66, halfBase],
    [0.66, halfBase],
  ]) {
    const liner = new THREE.Mesh(wheelWellGeo, darkTrimMaterial);
    liner.position.set(wx, 0.09, wz);
    chassisTiltGroup.add(liner);
  }

  // --- 2. Authentic Coupe Greenhouse: Curved Tinted Glass, Crowned/Double-Bubble Roof & Solid Sheet-Metal Pillars ---
  const glassCanopyGeo = track(buildSculptedGlassCanopy(profile, halfBase));
  const glassCanopy = new THREE.Mesh(glassCanopyGeo, glassMaterial);
  glassCanopy.renderOrder = 5;
  chassisTiltGroup.add(glassCanopy);

  const roofGeo = track(buildSculptedRoofPanel(profile, halfBase));
  const roofMesh = new THREE.Mesh(
    roofGeo,
    profile.roofCarbon ? carbonMaterial : smoothPaintMaterial
  );
  roofMesh.castShadow = true;
  chassisTiltGroup.add(roofMesh);

  // Solid contoured sheet-metal pillars per side: [0: A-pillar, 1: C-pillar sail, 2: gloss-black B-pillar, 3: roof rail]
  const pillarGeos = buildCurvedPillarRails(profile, halfBase);
  for (let i = 0; i < pillarGeos.length; i++) {
    const pGeo = track(pillarGeos[i]);
    const isBPillar = i % 4 === 2;
    const pMesh = new THREE.Mesh(pGeo, isBPillar ? pillarTrimMaterial : pillarPaintMaterial);
    pMesh.castShadow = !isBPillar;
    chassisTiltGroup.add(pMesh);
  }

  // --- 3. Detailed Interior Cabin (Tucked cleanly inside curved tinted glass) ---
  const cabinTub = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.12, 0.28, 1.44)),
    darkTrimMaterial
  );
  cabinTub.position.set(0, 0.38, 0.16);
  chassisTiltGroup.add(cabinTub);

  const seatBackGeo = track(new THREE.CapsuleGeometry(0.14, 0.26, 6, 12));
  seatBackGeo.scale(1.25, 1.0, 0.42);
  const seatBolsterGeo = track(new THREE.CapsuleGeometry(0.042, 0.28, 6, 10));
  for (const side of [-0.31, 0.31]) {
    const sb = new THREE.Mesh(seatBackGeo, darkTrimMaterial);
    sb.position.set(side, 0.6, 0.34);
    sb.rotation.x = -0.24;
    chassisTiltGroup.add(sb);
    for (const bs of [-0.17, 0.17]) {
      const bolster = new THREE.Mesh(seatBolsterGeo, accentRedMaterial);
      bolster.position.set(side + bs, 0.6, 0.31);
      bolster.rotation.x = -0.24;
      chassisTiltGroup.add(bolster);
    }
  }

  const dash = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.12, 0.15, 1.08, 12)),
    darkTrimMaterial
  );
  dash.rotation.z = Math.PI / 2;
  dash.position.set(0, 0.48, -0.34);
  chassisTiltGroup.add(dash);

  // Authentic JDM Right-Hand-Drive drift steering wheel
  const steerWheel = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.125, 0.018, 10, 22)),
    darkTrimMaterial
  );
  steerWheel.position.set(0.3, 0.62, -0.24);
  steerWheel.rotation.x = -0.34;
  chassisTiltGroup.add(steerWheel);

  // Subtle tubular roll cage hoop visible through rear glass
  const cageCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.48, 0.42, 0.62),
    new THREE.Vector3(-0.46, profile.roofHeightPeak - 0.1, 0.48),
    new THREE.Vector3(0.46, profile.roofHeightPeak - 0.1, 0.48),
    new THREE.Vector3(0.48, 0.42, 0.62),
  ]);
  const rollCage = new THREE.Mesh(
    track(new THREE.TubeGeometry(cageCurve, 18, 0.022, 8, false)),
    profile.id === 'r34' ? chromeMaterial : accentRedMaterial
  );
  chassisTiltGroup.add(rollCage);

  // --- 4. Front Aero Splitter, Recessed FMIC Intercooler, Curved Upper Grille & 100% Flush Curved Headlights ---
  const frontEval = evaluateBodyStation(profile.zFront + 0.12, profile, halfBase);
  const frontSplitterGroup = new THREE.Group();
  chassisTiltGroup.add(frontSplitterGroup);

  // Contoured curved front carbon lip splitter with beveled leading edge
  const splitterShape = new THREE.Shape();
  const sw = frontEval.wBot * 1.02;
  splitterShape.moveTo(-sw, 0.26);
  splitterShape.lineTo(-sw * 0.93, -0.14);
  splitterShape.quadraticCurveTo(0, -0.31, sw * 0.93, -0.14);
  splitterShape.lineTo(sw, 0.26);
  splitterShape.closePath();
  const splitterGeo = track(
    new THREE.ExtrudeGeometry(splitterShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 18,
    })
  );
  splitterGeo.rotateX(Math.PI / 2);
  const splitterMesh = new THREE.Mesh(splitterGeo, carbonMaterial);
  splitterMesh.position.set(0, -0.044, profile.zFront + 0.12);
  splitterMesh.castShadow = true;
  frontSplitterGroup.add(splitterMesh);

  // Sculpted swept triangular carbon aero dive-plane canards on S15 & RX-7
  if (profile.id !== 'r34') {
    const canardShape = new THREE.Shape();
    canardShape.moveTo(0, 0);
    canardShape.quadraticCurveTo(0.06, -0.05, 0.15, -0.09);
    canardShape.lineTo(0.05, -0.25);
    canardShape.quadraticCurveTo(0.01, -0.16, 0, 0);
    const canardGeo = track(
      new THREE.ExtrudeGeometry(canardShape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 2,
      })
    );
    canardGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const canard = new THREE.Mesh(canardGeo, carbonMaterial);
      canard.position.set(side * (frontEval.wBot * 0.93), 0.075, profile.zFront + 0.34);
      canard.scale.x = side;
      canard.rotation.z = side * 0.24;
      canard.rotation.y = side * -0.14;
      frontSplitterGroup.add(canard);
    }
  }

  // Sculpted Recessed Front Bumper Air-Dam Mouth + Exposed Brushed-Aluminum FMIC Intercooler
  const fmicWidth = profile.id === 'rx7' ? 0.88 : 0.82;
  const fmicHeight = profile.id === 'rx7' ? 0.145 : 0.165;
  // Curved dark honeycomb air-dam surround tucked neatly inside sculpted nose cavity
  const fmicBacking = new THREE.Mesh(
    track(buildCurvedFasciaStripGeometry(fmicWidth + 0.12, fmicHeight + 0.04, 0.04, -0.025, 14)),
    honeycombMaterial
  );
  fmicBacking.position.set(0, 0.118, profile.zFront - 0.012);
  chassisTiltGroup.add(fmicBacking);

  const fmicCore = new THREE.Mesh(
    track(buildCurvedFasciaStripGeometry(fmicWidth, fmicHeight, 0.036, -0.016, 12)),
    intercoolerMaterial
  );
  fmicCore.position.set(0, 0.118, profile.zFront - 0.036);
  chassisTiltGroup.add(fmicCore);

  // Curved tubular alloy FMIC charge pipes & cobalt silicone couplers curving into side bumper ducts
  for (const side of [-1, 1] as const) {
    const pipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * (fmicWidth * 0.5 - 0.02), 0.116, profile.zFront - 0.032),
      new THREE.Vector3(side * (fmicWidth * 0.5 + 0.06), 0.116, profile.zFront - 0.016),
      new THREE.Vector3(side * (fmicWidth * 0.5 + 0.12), 0.122, profile.zFront + 0.042),
    ]);
    const pipe = new THREE.Mesh(
      track(new THREE.TubeGeometry(pipeCurve, 10, 0.028, 10, false)),
      chromeMaterial
    );
    chassisTiltGroup.add(pipe);

    const couplerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * (fmicWidth * 0.5 - 0.025), 0.116, profile.zFront - 0.033),
      new THREE.Vector3(side * (fmicWidth * 0.5 + 0.035), 0.116, profile.zFront - 0.023),
    ]);
    const coupler = new THREE.Mesh(
      track(new THREE.TubeGeometry(couplerCurve, 6, 0.034, 10, false)),
      couplerBlueMaterial
    );
    chassisTiltGroup.add(coupler);

    // Sculpted conforming side bumper brake-cooling ducts (zero boxy slabs!)
    const ductPatch = track(
      buildConformingNosePatch(
        profile,
        halfBase,
        side,
        profile.zFront + 0.015,
        profile.zFront + 0.16,
        0.13,
        0.31,
        0.008,
        6,
        5
      )
    );
    const ductMesh = new THREE.Mesh(ductPatch, pillarTrimMaterial);
    chassisTiltGroup.add(ductMesh);
  }

  // Motorsport anodized Vermilion front tow ring tucked neatly along chin lip
  const towRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.03, 0.0085, 8, 18)),
    accentRedMaterial
  );
  towRing.rotation.x = Math.PI / 2;
  towRing.position.set(0.36, 0.044, profile.zFront - 0.072);
  frontSplitterGroup.add(towRing);

  // Curved Body-Conforming Signature Upper Grille & Emblem Badge
  const badgeTex = track(createGrilleBadgeTexture(profile.badgeText));
  const badgeMat = track(
    new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.28, metalness: 0.35 })
  );
  if (profile.headlightStyle === 'r34_xenon') {
    const upperGrille = new THREE.Mesh(
      track(buildCurvedFasciaStripGeometry(0.66, 0.088, 0.036, -0.028, 14)),
      honeycombMaterial
    );
    upperGrille.position.set(0, 0.292, profile.zFront - 0.044);
    chassisTiltGroup.add(upperGrille);

    // Classic R34 body-color curved center horizontal grille bar
    const grilleBar = new THREE.Mesh(
      track(buildCurvedFasciaStripGeometry(0.64, 0.02, 0.02, -0.028, 14)),
      smoothPaintMaterial
    );
    grilleBar.position.set(0, 0.292, profile.zFront - 0.062);
    chassisTiltGroup.add(grilleBar);

    const gtrBadge = new THREE.Mesh(track(new THREE.BoxGeometry(0.135, 0.05, 0.014)), badgeMat);
    gtrBadge.position.set(-0.19, 0.292, profile.zFront - 0.086);
    gtrBadge.rotation.y = 0.09;
    chassisTiltGroup.add(gtrBadge);
  } else if (profile.headlightStyle === 's15_cateye') {
    // Sleek Silvia S15 slim curved mesh upper grille slot + Spec-R emblem
    const s15Grille = new THREE.Mesh(
      track(buildCurvedFasciaStripGeometry(0.54, 0.056, 0.032, -0.024, 14)),
      honeycombMaterial
    );
    s15Grille.position.set(0, 0.268, profile.zFront - 0.045);
    chassisTiltGroup.add(s15Grille);

    const s15Badge = new THREE.Mesh(track(new THREE.BoxGeometry(0.115, 0.042, 0.014)), badgeMat);
    s15Badge.position.set(0, 0.268, profile.zFront - 0.082);
    chassisTiltGroup.add(s15Badge);
  } else {
    // Iconic RX-7 FD3S clean sculpted nose emblem right above air dam
    const fdBadge = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.04, 0.014)), badgeMat);
    fdBadge.position.set(0, 0.268, profile.zFront - 0.068);
    fdBadge.rotation.x = -0.28;
    chassisTiltGroup.add(fdBadge);
  }

  // Contoured Multi-Louver Hood Heat Extractor Vent (Group for smooth damage/repair animation!)
  const hoodVentZ = profile.zFront + 0.88;
  const hoodVentEval = evaluateBodyStation(hoodVentZ, profile, halfBase);
  const hoodVent = new THREE.Group();
  hoodVent.position.set(0, hoodVentEval.yCenter + 0.005, hoodVentZ);
  hoodVent.rotation.x = -0.09;
  chassisTiltGroup.add(hoodVent);

  const ventSurroundShape = new THREE.Shape();
  ventSurroundShape.moveTo(-0.24, -0.12);
  ventSurroundShape.lineTo(0.24, -0.12);
  ventSurroundShape.lineTo(0.2, 0.13);
  ventSurroundShape.lineTo(-0.2, 0.13);
  ventSurroundShape.closePath();
  const ventSurroundGeo = track(
    new THREE.ExtrudeGeometry(ventSurroundShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.005,
      bevelSegments: 2,
    })
  );
  ventSurroundGeo.rotateX(Math.PI / 2);
  hoodVent.add(new THREE.Mesh(ventSurroundGeo, darkTrimMaterial));

  const louverGeo = track(new THREE.BoxGeometry(0.38, 0.012, 0.042));
  for (const lz of [-0.075, -0.01, 0.055]) {
    const louver = new THREE.Mesh(louverGeo, profile.hoodCarbon ? carbonMaterial : smoothPaintMaterial);
    louver.position.set(0, 0.006, lz);
    louver.rotation.x = 0.26;
    hoodVent.add(louver);
  }

  // Flush Aero Hood Latch Pins
  const hoodPinZ = profile.zFront + 0.34;
  const hoodPinEval = evaluateBodyStation(hoodPinZ, profile, halfBase);
  const hoodPinGeo = track(new THREE.CylinderGeometry(0.02, 0.022, 0.008, 12));
  for (const side of [-1, 1]) {
    const pin = new THREE.Mesh(hoodPinGeo, chromeMaterial);
    pin.position.set(side * 0.42, hoodPinEval.yCenter - 0.004, hoodPinZ);
    pin.rotation.x = -0.14;
    chassisTiltGroup.add(pin);
  }

  // Sleek Curved Windshield Wiper Blades seated cleanly along lower windshield cowl
  const cowlEval = evaluateBodyStation(profile.zWsBase + 0.04, profile, halfBase);
  for (const wx of [-0.26, 0.24]) {
    const wiperCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(wx - 0.21, cowlEval.yCenter + 0.016, profile.zWsBase + 0.055),
      new THREE.Vector3(wx, cowlEval.yCenter + 0.024, profile.zWsBase + 0.032),
      new THREE.Vector3(wx + 0.21, cowlEval.yCenter + 0.018, profile.zWsBase + 0.048),
    ]);
    const wiper = new THREE.Mesh(
      track(new THREE.TubeGeometry(wiperCurve, 8, 0.009, 6, false)),
      darkTrimMaterial
    );
    chassisTiltGroup.add(wiper);
  }

  // Sculpted Aerodynamic Roof Shark-Fin Antenna (ExtrudeGeometry, not a box!)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.quadraticCurveTo(0.06, 0.052, 0.135, 0.058);
  finShape.lineTo(0.145, 0);
  finShape.closePath();
  const finGeo = track(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  finGeo.translate(-0.07, 0, -0.008);
  finGeo.rotateY(Math.PI / 2);
  const antenna = new THREE.Mesh(
    finGeo,
    profile.roofCarbon ? carbonMaterial : smoothPaintMaterial
  );
  antenna.position.set(0, profile.roofHeightPeak - 0.015, profile.zRoofRear - 0.14);
  chassisTiltGroup.add(antenna);

  // Side Fender Heat-Extractor Vents behind front wheel arches
  const fenderVentZ = -halfBase + 0.48;
  const fenderVentEval = evaluateBodyStation(fenderVentZ, profile, halfBase);
  const fVentShape = new THREE.Shape();
  fVentShape.moveTo(-0.045, -0.085);
  fVentShape.lineTo(0.055, -0.065);
  fVentShape.lineTo(0.04, 0.085);
  fVentShape.lineTo(-0.055, 0.065);
  fVentShape.closePath();
  const fVentGeo = track(
    new THREE.ExtrudeGeometry(fVentShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  fVentGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const fVent = new THREE.Mesh(fVentGeo, darkTrimMaterial);
    fVent.position.set(side * (fenderVentEval.wMid * 0.992), 0.28, fenderVentZ);
    chassisTiltGroup.add(fVent);
  }

  // --- 100% BODY-CONFORMING CURVED FLUSH REPLICA HEADLIGHTS (ZERO PROTRUDING CUBES!) ---
  const projectorGeo = track(new THREE.SphereGeometry(0.028, 16, 12));
  const shroudRingGeo = track(new THREE.TorusGeometry(0.033, 0.006, 10, 22));

  const placeSurfaceProjector = (
    z: number,
    uSec: number,
    side: -1 | 1,
    hlMat: THREE.Material,
    scale = 1.0
  ) => {
    const pos = evaluateNoseSurfacePoint(z, uSec, side, profile, halfBase, 0.009);
    const lookTarget = evaluateNoseSurfacePoint(z - 0.14, uSec, side, profile, halfBase, 0.22);
    const pod = new THREE.Group();
    pod.position.copy(pos);
    pod.lookAt(lookTarget);

    const proj = new THREE.Mesh(projectorGeo, hlMat);
    proj.scale.set(scale, scale * 0.9, scale * 0.34);
    pod.add(proj);

    const ring = new THREE.Mesh(shroudRingGeo, chromeMaterial);
    ring.position.z = 0.003;
    ring.scale.setScalar(scale * 0.92);
    pod.add(ring);

    chassisTiltGroup.add(pod);
  };

  for (const side of [-1, 1] as const) {
    const hlMat = side < 0 ? headlightLeftMaterial : headlightRightMaterial;

    if (profile.headlightStyle === 'r34_xenon') {
      // Iconic Skyline GT-R R34 crisp flush wrap-around twin-projector Xenon headlights
      const z0 = profile.zFront + 0.004;
      const z1 = profile.zFront + 0.21;
      const u0 = 0.41;
      const u1 = 0.635;

      const housingPatch = track(
        buildConformingNosePatch(profile, halfBase, side, z0, z1, u0, u1, 0.005, 12, 8)
      );
      chassisTiltGroup.add(new THREE.Mesh(housingPatch, smokedLensMaterial));

      const reflectorPatch = track(
        buildConformingNosePatch(
          profile,
          halfBase,
          side,
          z0 + 0.015,
          z1 - 0.06,
          u0 + 0.028,
          u1 - 0.028,
          0.008,
          8,
          6
        )
      );
      chassisTiltGroup.add(new THREE.Mesh(reflectorPatch, reflectorChromeMaterial));

      // Twin Xenon spherical projectors + machined chrome shroud rings tucked cleanly inside lens
      placeSurfaceProjector(z0 + 0.055, 0.525, side, hlMat, 0.96);
      placeSurfaceProjector(z0 + 0.118, 0.515, side, hlMat, 0.9);

      // Flush curved amber outboard corner turn marker
      const amberPatch = track(
        buildConformingNosePatch(
          profile,
          halfBase,
          side,
          z1 - 0.056,
          z1 - 0.008,
          u0 + 0.025,
          u1 - 0.05,
          0.011,
          5,
          4
        )
      );
      chassisTiltGroup.add(new THREE.Mesh(amberPatch, amberMarkerMaterial));

      // Sleek flush curved clear polycarbonate outer cover
      const clearPatch = track(
        buildConformingNosePatch(profile, halfBase, side, z0 - 0.002, z1 + 0.003, u0 - 0.005, u1 + 0.005, 0.017, 12, 8)
      );
      const cover = new THREE.Mesh(clearPatch, clearCoverMaterial);
      cover.renderOrder = 6;
      chassisTiltGroup.add(cover);
    } else if (profile.headlightStyle === 'rx7_sleek') {
      // Iconic Mazda RX-7 FD3S RE-Amemiya / Spirit R low-profile flush aero twin-projector headlights
      const z0 = profile.zFront + 0.045;
      const z1 = profile.zFront + 0.275;
      const u0 = 0.48;
      const u1 = 0.675;

      const housingPatch = track(
        buildConformingNosePatch(profile, halfBase, side, z0, z1, u0, u1, 0.005, 12, 8)
      );
      chassisTiltGroup.add(new THREE.Mesh(housingPatch, smokedLensMaterial));

      placeSurfaceProjector(z0 + 0.075, 0.585, side, hlMat, 0.88);
      placeSurfaceProjector(z0 + 0.148, 0.565, side, hlMat, 0.84);

      const clearPatch = track(
        buildConformingNosePatch(profile, halfBase, side, z0 - 0.002, z1 + 0.003, u0 - 0.005, u1 + 0.005, 0.017, 12, 8)
      );
      const cover = new THREE.Mesh(clearPatch, clearCoverMaterial);
      cover.renderOrder = 6;
      chassisTiltGroup.add(cover);

      // Iconic FD3S curved flush lower bumper amber/clear combo signal strips
      const comboPatch = track(
        buildConformingNosePatch(
          profile,
          halfBase,
          side,
          profile.zFront + 0.012,
          profile.zFront + 0.145,
          0.27,
          0.36,
          0.01,
          8,
          4
        )
      );
      chassisTiltGroup.add(new THREE.Mesh(comboPatch, amberMarkerMaterial));
    } else {
      // Iconic Nissan Silvia S15 aggressive swept-back curved cat-eye crystal headlights + curved LED DRL
      const z0 = profile.zFront + 0.008;
      const z1 = profile.zFront + 0.285;
      const u0 = 0.43;
      const u1 = 0.655;

      const housingPatch = track(
        buildConformingNosePatch(profile, halfBase, side, z0, z1, u0, u1, 0.005, 14, 8)
      );
      chassisTiltGroup.add(new THREE.Mesh(housingPatch, smokedLensMaterial));

      const reflectorPatch = track(
        buildConformingNosePatch(
          profile,
          halfBase,
          side,
          z0 + 0.018,
          z1 - 0.075,
          u0 + 0.03,
          u1 - 0.03,
          0.008,
          10,
          6
        )
      );
      chassisTiltGroup.add(new THREE.Mesh(reflectorPatch, reflectorChromeMaterial));

      placeSurfaceProjector(z0 + 0.064, 0.55, side, hlMat, 0.92);
      placeSurfaceProjector(z0 + 0.136, 0.53, side, hlMat, 0.86);

      // Curved glowing LED DRL accent tube sweeping smoothly along lower headlight silhouette
      const drlPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 6; k++) {
        const tk = k / 6;
        const zz = THREE.MathUtils.lerp(z0 + 0.016, z1 - 0.04, tk);
        const uu = THREE.MathUtils.lerp(u0 + 0.042, u0 + 0.022, tk);
        drlPts.push(evaluateNoseSurfacePoint(zz, uu, side, profile, halfBase, 0.012));
      }
      const drlTube = new THREE.Mesh(
        track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(drlPts), 12, 0.007, 8, false)),
        hlMat
      );
      chassisTiltGroup.add(drlTube);

      // Swept amber outer cat-eye wing corner marker
      const amberPatch = track(
        buildConformingNosePatch(
          profile,
          halfBase,
          side,
          z1 - 0.072,
          z1 - 0.01,
          u0 + 0.025,
          u1 - 0.065,
          0.011,
          5,
          4
        )
      );
      chassisTiltGroup.add(new THREE.Mesh(amberPatch, amberMarkerMaterial));

      // Flush curved clear polycarbonate cover
      const clearPatch = track(
        buildConformingNosePatch(profile, halfBase, side, z0 - 0.002, z1 + 0.003, u0 - 0.005, u1 + 0.005, 0.017, 14, 8)
      );
      const cover = new THREE.Mesh(clearPatch, clearCoverMaterial);
      cover.renderOrder = 6;
      chassisTiltGroup.add(cover);
    }
  }

  // Soft additive road headlight beam cones
  const beamTex = track(createHeadlightBeamTexture());
  const beamLeftMat = track(
    new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const beamRightMat = track(
    new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const beamGeo = track(new THREE.PlaneGeometry(3.4, 11.2));
  beamGeo.rotateX(-Math.PI / 2);
  const beamLeft = new THREE.Mesh(beamGeo, beamLeftMat);
  beamLeft.position.set(-0.72, -0.04, -7.5);
  beamLeft.renderOrder = 2;
  chassisTiltGroup.add(beamLeft);

  const beamRight = new THREE.Mesh(beamGeo, beamRightMat);
  beamRight.position.set(0.72, -0.04, -7.5);
  beamRight.renderOrder = 2;
  chassisTiltGroup.add(beamRight);

  // Real dynamic headlight SpotLight throwing forward onto tarmac & barriers at Dusk/Night
  const headlightSpot = new THREE.SpotLight(0xdceeff, 0, 56, Math.PI * 0.25, 0.55, 1.3);
  headlightSpot.position.set(0, 0.42, profile.zFront + 0.15);
  headlightSpot.castShadow = false;
  const headlightSpotTarget = new THREE.Object3D();
  headlightSpotTarget.position.set(0, -0.32, -26);
  chassisTiltGroup.add(headlightSpot);
  chassisTiltGroup.add(headlightSpotTarget);
  headlightSpot.target = headlightSpotTarget;

  // --- 5. Sculpted Aero Side Skirts, Rounded Flush Door Handles & Curved Teardrop Mirrors ---
  const skirtLeftGroup = new THREE.Group();
  const skirtRightGroup = new THREE.Group();
  chassisTiltGroup.add(skirtLeftGroup, skirtRightGroup);

  const skirtGeo = track(buildSculptedSideSkirtGeometry(1.86));
  const handleGeo = track(new THREE.CapsuleGeometry(0.015, 0.11, 6, 10));
  handleGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const targetGroup = side < 0 ? skirtLeftGroup : skirtRightGroup;
    const midEval = evaluateBodyStation(0, profile, halfBase);
    const skirt = new THREE.Mesh(skirtGeo, carbonMaterial);
    skirt.position.set(side * (midEval.wBot + 0.008), -0.05, 0);
    skirt.castShadow = true;
    targetGroup.add(skirt);

    // Rounded flush door handle
    const handle = new THREE.Mesh(handleGeo, darkTrimMaterial);
    handle.position.set(side * (midEval.wShoulder * 1.005), midEval.yShoulder - 0.1, 0.36);
    chassisTiltGroup.add(handle);
  }

  // Sculpted Curved Teardrop Aero Side Mirrors (Ganador / OEM JDM aero mirrors)
  const mirrorShellGeo = track(new THREE.SphereGeometry(0.068, 16, 12));
  mirrorShellGeo.scale(1.32, 0.64, 0.88);
  const mirrorStalkGeo = track(new THREE.CylinderGeometry(0.013, 0.02, 0.105, 10));
  const buildAeroMirror = (side: -1 | 1) => {
    const mGroup = new THREE.Group();
    const mEval = evaluateBodyStation(profile.zWsBase + 0.24, profile, halfBase);
    mGroup.position.set(
      side * (mEval.wShoulder * 0.92),
      mEval.yShoulder + 0.038,
      profile.zWsBase + 0.24
    );
    const stalk = new THREE.Mesh(mirrorStalkGeo, darkTrimMaterial);
    stalk.position.set(side * 0.036, 0.02, 0);
    stalk.rotation.z = side * -0.92;
    mGroup.add(stalk);

    const shell = new THREE.Mesh(mirrorShellGeo, smoothPaintMaterial);
    shell.position.set(side * 0.098, 0.048, 0.02);
    shell.rotation.y = side * -0.22;
    shell.castShadow = true;
    mGroup.add(shell);

    chassisTiltGroup.add(mGroup);
    return mGroup;
  };
  const mirrorLeft = buildAeroMirror(-1);
  const mirrorRight = buildAeroMirror(1);

  // --- 6. Signature Curved Rear Fascia, Authentic Replica Taillights, Sculpted Diffuser, NACA Wing & Titanium Exhaust ---
  const rearEval = evaluateBodyStation(profile.zRear - 0.12, profile, halfBase);
  const rearZ = profile.zRear + 0.018;

  if (profile.taillightStyle === 'r34_quad') {
    // ICONIC SKYLINE GT-R R34 CURVED REAR FASCIA + QUAD RECESSED ROUND STOVEBURNER TAILLIGHTS!
    const tailPanel = new THREE.Mesh(
      track(buildCurvedFasciaStripGeometry(1.46, 0.21, 0.038, 0.036, 18)),
      smoothPaintMaterial
    );
    tailPanel.position.set(0, rearEval.yShoulder - 0.12, rearZ - 0.012);
    chassisTiltGroup.add(tailPanel);

    const outerRingGeo = track(new THREE.TorusGeometry(0.068, 0.016, 12, 28));
    const innerRingGeo = track(new THREE.TorusGeometry(0.054, 0.014, 12, 24));
    const outerBezelGeo = track(new THREE.TorusGeometry(0.078, 0.007, 8, 28));
    const innerBezelGeo = track(new THREE.TorusGeometry(0.062, 0.006, 8, 24));
    const outerDiscGeo = track(new THREE.CylinderGeometry(0.076, 0.076, 0.022, 24));
    outerDiscGeo.rotateX(Math.PI / 2);
    const innerDiscGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.022, 22));
    innerDiscGeo.rotateX(Math.PI / 2);

    const tailArcZ = (xPos: number) => {
      const nx = xPos / 0.73;
      return rearZ + 0.036 * (1 - nx * nx);
    };

    for (const side of [-1, 1] as const) {
      // Large outer R34 stoveburner ring
      const ox = side * 0.545;
      const oz = tailArcZ(ox);
      const oy = rearEval.yShoulder - 0.11;
      const od = new THREE.Mesh(outerDiscGeo, smokedLensMaterial);
      od.position.set(ox, oy, oz + 0.004);
      od.rotation.y = side * 0.08;
      chassisTiltGroup.add(od);
      const oBezel = new THREE.Mesh(outerBezelGeo, chromeMaterial);
      oBezel.position.set(ox, oy, oz + 0.015);
      oBezel.rotation.y = side * 0.08;
      chassisTiltGroup.add(oBezel);
      const oring = new THREE.Mesh(outerRingGeo, brakeLightMaterial);
      oring.position.set(ox, oy, oz + 0.017);
      oring.rotation.y = side * 0.08;
      chassisTiltGroup.add(oring);

      // Slightly smaller inner R34 stoveburner ring
      const ix = side * 0.36;
      const iz = tailArcZ(ix);
      const id = new THREE.Mesh(innerDiscGeo, smokedLensMaterial);
      id.position.set(ix, oy, iz + 0.004);
      id.rotation.y = side * 0.05;
      chassisTiltGroup.add(id);
      const iBezel = new THREE.Mesh(innerBezelGeo, chromeMaterial);
      iBezel.position.set(ix, oy, iz + 0.015);
      iBezel.rotation.y = side * 0.05;
      chassisTiltGroup.add(iBezel);
      const iring = new THREE.Mesh(innerRingGeo, brakeLightMaterial);
      iring.position.set(ix, oy, iz + 0.017);
      iring.rotation.y = side * 0.05;
      chassisTiltGroup.add(iring);

      // Crisp rectangular white reverse light nestled neatly below inner ring
      const rx = side * 0.23;
      const rev = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.105, 0.032, 0.016)),
        reverseLightMaterial
      );
      rev.position.set(rx, rearEval.yShoulder - 0.18, tailArcZ(rx) + 0.008);
      chassisTiltGroup.add(rev);
    }

    // Center GT-R rear badge
    const rearBadge = new THREE.Mesh(track(new THREE.BoxGeometry(0.125, 0.048, 0.016)), badgeMat);
    rearBadge.position.set(0, rearEval.yShoulder - 0.095, tailArcZ(0) + 0.012);
    chassisTiltGroup.add(rearBadge);
  } else if (profile.taillightStyle === 'rx7_bar') {
    // ICONIC MAZDA RX-7 FD3S CURVED FULL-WIDTH SMOKED ACRYLIC BAR + 6 SPIRIT-R CIRCULAR JEWEL PODS!
    const fdBar = new THREE.Mesh(
      track(buildCurvedFasciaStripGeometry(1.44, 0.14, 0.046, 0.042, 20)),
      smokedLensMaterial
    );
    fdBar.position.set(0, rearEval.yShoulder - 0.11, rearZ - 0.006);
    chassisTiltGroup.add(fdBar);

    const podRingGeo = track(new THREE.TorusGeometry(0.036, 0.011, 10, 22));
    const podBezelGeo = track(new THREE.TorusGeometry(0.043, 0.0045, 8, 22));
    const podCoreGeo = track(new THREE.CylinderGeometry(0.032, 0.032, 0.014, 18));
    podCoreGeo.rotateX(Math.PI / 2);

    const fdArcZ = (xPos: number) => {
      const nx = xPos / 0.72;
      return rearZ + 0.018 + 0.042 * (1 - nx * nx);
    };

    for (const side of [-1, 1] as const) {
      for (const offset of [0.27, 0.42, 0.56]) {
        const px = side * offset;
        const pz = fdArcZ(px);
        const py = rearEval.yShoulder - 0.11;
        const rotY = side * (offset * 0.16);

        const bezel = new THREE.Mesh(podBezelGeo, chromeMaterial);
        bezel.position.set(px, py, pz + 0.003);
        bezel.rotation.y = rotY;
        chassisTiltGroup.add(bezel);

        const ring = new THREE.Mesh(podRingGeo, brakeLightMaterial);
        ring.position.set(px, py, pz + 0.005);
        ring.rotation.y = rotY;
        chassisTiltGroup.add(ring);

        const core = new THREE.Mesh(podCoreGeo, brakeLightMaterial);
        core.position.set(px, py, pz);
        core.rotation.y = rotY;
        chassisTiltGroup.add(core);
      }
    }

    const revCenter = new THREE.Mesh(
      track(buildCurvedFasciaStripGeometry(0.24, 0.03, 0.018, 0.008, 8)),
      reverseLightMaterial
    );
    revCenter.position.set(0, rearEval.yShoulder - 0.145, fdArcZ(0) + 0.002);
    chassisTiltGroup.add(revCenter);
  } else {
    // ICONIC SILVIA S15 CURVED WRAP-AROUND DUAL-TIER CRYSTAL/CRIMSON TAILLIGHTS!
    for (const side of [-1, 1] as const) {
      const s15Group = new THREE.Group();
      s15Group.position.set(side * 0.47, rearEval.yShoulder - 0.11, rearZ + 0.008);
      s15Group.rotation.y = side * 0.19;

      const house = new THREE.Mesh(
        track(buildCurvedFasciaStripGeometry(0.45, 0.132, 0.044, 0.018, 12)),
        smokedLensMaterial
      );
      s15Group.add(house);

      // Lower glowing crimson curved LED blade
      const redLower = new THREE.Mesh(
        track(buildCurvedFasciaStripGeometry(0.41, 0.052, 0.022, 0.016, 12)),
        brakeLightMaterial
      );
      redLower.position.set(0, -0.026, 0.02);
      s15Group.add(redLower);

      // Upper crystal-clear curved reverse strip
      const upperClear = new THREE.Mesh(
        track(buildCurvedFasciaStripGeometry(0.32, 0.034, 0.02, 0.014, 10)),
        reverseLightMaterial
      );
      upperClear.position.set(side * -0.035, 0.03, 0.02);
      s15Group.add(upperClear);

      // Outer crimson curved wrap blade
      const redOuter = new THREE.Mesh(
        track(buildCurvedFasciaStripGeometry(0.088, 0.046, 0.022, 0.006, 6)),
        brakeLightMaterial
      );
      redOuter.position.set(side * 0.162, 0.028, 0.012);
      s15Group.add(redOuter);

      // Flush clear acrylic lens cover
      const lensCover = new THREE.Mesh(
        track(buildCurvedFasciaStripGeometry(0.46, 0.138, 0.01, 0.018, 12)),
        clearCoverMaterial
      );
      lensCover.position.set(0, 0, 0.032);
      lensCover.renderOrder = 6;
      s15Group.add(lensCover);

      chassisTiltGroup.add(s15Group);
    }
  }

  // Authentic JDM Rear Number Plate tucked flush inside curved rear bumper bay
  const plateTex = track(createNumberPlateTexture(profile.plateText));
  const plateMat = track(
    new THREE.MeshStandardMaterial({
      map: plateTex,
      emissive: 0x303844,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.15,
    })
  );
  const plateMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.125, 0.016)), plateMat);
  plateMesh.position.set(0, 0.255, rearZ + 0.036);
  chassisTiltGroup.add(plateMesh);

  // Sculpted Contoured Carbon Multi-Fin Rear Diffuser Tunnel (Zero flat boxes!)
  const diffuserBase = new THREE.Mesh(
    track(buildCurvedFasciaStripGeometry(1.38, 0.11, 0.26, 0.034, 16)),
    carbonMaterial
  );
  diffuserBase.position.set(0, 0.058, profile.zRear - 0.1);
  chassisTiltGroup.add(diffuserBase);

  const finStrakeShape = new THREE.Shape();
  finStrakeShape.moveTo(-0.16, -0.055);
  finStrakeShape.lineTo(0.14, -0.065);
  finStrakeShape.quadraticCurveTo(0.17, 0.0, 0.13, 0.065);
  finStrakeShape.lineTo(-0.14, 0.045);
  finStrakeShape.closePath();
  const strakeGeo = track(
    new THREE.ExtrudeGeometry(finStrakeShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  strakeGeo.translate(0, 0, -0.009);
  strakeGeo.rotateY(Math.PI / 2);
  for (const sx of [-0.46, -0.18, 0.18, 0.46]) {
    const strake = new THREE.Mesh(strakeGeo, carbonMaterial);
    strake.position.set(sx, 0.056, profile.zRear - 0.07);
    chassisTiltGroup.add(strake);
  }

  // --- Signature Cambered NACA Airfoil Rear Wings (Zero Flat Planks!) ---
  const wingGroup = new THREE.Group();
  const wingBaseZ = profile.zRear - 0.2;
  const wingBaseY = evaluateBodyStation(wingBaseZ, profile, halfBase).yCenter;
  wingGroup.position.set(0, wingBaseY, wingBaseZ);
  chassisTiltGroup.add(wingGroup);

  if (profile.wingStyle === 'r34_dual') {
    // Iconic R34 GT-R Tall Dual-Plane Wing with cambered NACA airfoils & sculpted swept stanchions
    const upperBlade = new THREE.Mesh(
      track(buildAirfoilWingBladeGeometry(1.64, 0.25, 0.042)),
      carbonMaterial
    );
    upperBlade.position.set(0, 0.295, 0.055);
    upperBlade.rotation.x = 0.07;
    upperBlade.castShadow = true;
    wingGroup.add(upperBlade);

    const lowerPlane = new THREE.Mesh(
      track(buildAirfoilWingBladeGeometry(1.58, 0.165, 0.03)),
      smoothPaintMaterial
    );
    lowerPlane.position.set(0, 0.19, 0.032);
    lowerPlane.rotation.x = 0.04;
    wingGroup.add(lowerPlane);

    // Sculpted swept R34 OEM upright stanchions
    const r34StandShape = new THREE.Shape();
    r34StandShape.moveTo(-0.14, 0);
    r34StandShape.lineTo(0.11, 0);
    r34StandShape.quadraticCurveTo(0.16, 0.16, 0.18, 0.315);
    r34StandShape.lineTo(-0.08, 0.315);
    r34StandShape.quadraticCurveTo(-0.11, 0.15, -0.14, 0);
    const r34StandGeo = track(
      new THREE.ExtrudeGeometry(r34StandShape, {
        depth: 0.036,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.006,
        bevelSegments: 2,
      })
    );
    r34StandGeo.translate(0, 0, -0.018);
    r34StandGeo.rotateY(-Math.PI / 2);

    for (const side of [-1, 1]) {
      const stand = new THREE.Mesh(r34StandGeo, smoothPaintMaterial);
      stand.position.set(side * 0.785, -0.008, 0.03);
      stand.castShadow = true;
      wingGroup.add(stand);
    }
  } else {
    // Cambered Carbon NACA Airfoil GT Drift Wing + Sculpted Swan-Neck Pylons & Beveled Endplates
    const wingBlade = new THREE.Mesh(
      track(buildAirfoilWingBladeGeometry(1.76, 0.27, 0.044)),
      carbonMaterial
    );
    wingBlade.position.set(0, 0.315, 0.085);
    wingBlade.rotation.x = 0.09;
    wingBlade.castShadow = true;
    wingGroup.add(wingBlade);

    // Beveled motorsport trapezoidal carbon endplates
    const epShape = new THREE.Shape();
    epShape.moveTo(-0.16, -0.075);
    epShape.lineTo(0.17, -0.105);
    epShape.quadraticCurveTo(0.19, 0.0, 0.16, 0.095);
    epShape.lineTo(-0.14, 0.068);
    epShape.closePath();
    const endplateGeo = track(
      new THREE.ExtrudeGeometry(epShape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 2,
      })
    );
    endplateGeo.translate(0, 0, -0.007);
    endplateGeo.rotateY(-Math.PI / 2);

    // Curved CNC aluminum swan-neck wing pylons
    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(-0.07, 0);
    pylonShape.lineTo(0.05, 0);
    pylonShape.quadraticCurveTo(0.12, 0.16, 0.07, 0.33);
    pylonShape.lineTo(-0.01, 0.33);
    pylonShape.quadraticCurveTo(0.04, 0.17, -0.07, 0);
    const pylonGeo = track(
      new THREE.ExtrudeGeometry(pylonShape, {
        depth: 0.02,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 2,
      })
    );
    pylonGeo.translate(0, 0, -0.01);
    pylonGeo.rotateY(-Math.PI / 2);

    for (const side of [-1, 1]) {
      const endplate = new THREE.Mesh(endplateGeo, carbonMaterial);
      endplate.position.set(side * 0.885, 0.3, 0.09);
      endplate.castShadow = true;
      wingGroup.add(endplate);

      const pylon = new THREE.Mesh(pylonGeo, darkTrimMaterial);
      pylon.position.set(side * 0.43, -0.008, 0.015);
      pylon.castShadow = true;
      wingGroup.add(pylon);
    }

    if (profile.wingStyle === 's15_drift') {
      // Sculpted curved tapered trunk ducktail lip spoiler on S15
      const ducktail = new THREE.Mesh(
        track(buildCurvedFasciaStripGeometry(1.4, 0.062, 0.11, 0.032, 16)),
        smoothPaintMaterial
      );
      ducktail.position.set(0, 0.022, 0.13);
      ducktail.rotation.x = 0.34;
      wingGroup.add(ducktail);
    }
  }

  // Titanium Burnt-Tip Exhaust(s) + Dynamic Backfire Flame Cones
  const exhaustGeo = track(
    new THREE.CylinderGeometry(
      profile.exhaustStyle === 'single_cannon' ? 0.066 : 0.046,
      profile.exhaustStyle === 'single_cannon' ? 0.07 : 0.05,
      0.26,
      20
    )
  );
  exhaustGeo.rotateX(Math.PI / 2);

  const exhaustRimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6280c8, // Subtle heat-blued titanium tip
      metalness: 0.94,
      roughness: 0.14,
    })
  );

  const flameOuterGeo = track(new THREE.ConeGeometry(0.09, 0.68, 12, 1, true));
  flameOuterGeo.rotateX(Math.PI / 2);
  flameOuterGeo.translate(0, 0, 0.34);
  const flameOuterMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff6220,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const flameCoreGeo = track(new THREE.ConeGeometry(0.048, 0.44, 10, 1, true));
  flameCoreGeo.rotateX(Math.PI / 2);
  flameCoreGeo.translate(0, 0, 0.22);
  const flameCoreMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x7fd4ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const exhaustPositions =
    profile.exhaustStyle === 'single_cannon' ? [-0.48] : [-0.46, 0.46];
  const exhaustFlameGroups: THREE.Group[] = [];

  for (const ex of exhaustPositions) {
    const pipe = new THREE.Mesh(exhaustGeo, chromeMaterial);
    pipe.position.set(ex, 0.08, profile.zRear + 0.02);
    if (profile.exhaustStyle === 'single_cannon') {
      pipe.rotation.y = -0.12;
      pipe.rotation.x = 0.06;
    }
    chassisTiltGroup.add(pipe);

    const tipRing = new THREE.Mesh(
      track(
        new THREE.TorusGeometry(
          profile.exhaustStyle === 'single_cannon' ? 0.062 : 0.044,
          0.008,
          10,
          20
        )
      ),
      exhaustRimMat
    );
    tipRing.position.set(ex, 0.08, profile.zRear + 0.15);
    chassisTiltGroup.add(tipRing);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(ex, 0.08, profile.zRear + 0.15);
    flameGroup.visible = false;
    flameGroup.add(new THREE.Mesh(flameOuterGeo, flameOuterMat));
    flameGroup.add(new THREE.Mesh(flameCoreGeo, flameCoreMat));
    chassisTiltGroup.add(flameGroup);
    exhaustFlameGroups.push(flameGroup);
  }

  // Dynamic rear asphalt crimson taillight glow + Real-Time Brake & Exhaust Backfire PointLights
  const rearGlowTex = track(createRearGlowTexture());
  const rearGlowMat = track(
    new THREE.MeshBasicMaterial({
      map: rearGlowTex,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const rearGlowGeo = track(new THREE.PlaneGeometry(3.6, 3.4));
  rearGlowGeo.rotateX(-Math.PI / 2);
  const rearGlowMesh = new THREE.Mesh(rearGlowGeo, rearGlowMat);
  rearGlowMesh.position.set(0, -0.05, profile.zRear + 1.05);
  rearGlowMesh.renderOrder = 2;
  chassisTiltGroup.add(rearGlowMesh);

  const brakePointLight = new THREE.PointLight(0xff2218, 0, 12, 1.8);
  brakePointLight.position.set(0, 0.42, profile.zRear + 0.45);
  chassisTiltGroup.add(brakePointLight);

  const backfirePointLight = new THREE.PointLight(0xff6e24, 0, 10, 2.0);
  backfirePointLight.position.set(exhaustPositions[0], 0.14, profile.zRear + 0.55);
  chassisTiltGroup.add(backfirePointLight);

  // --- 7. Four Articulated Concave Deep-Dish Forged 6-Spoke Drift Wheels ---
  const wheelRadius = spec.wheelRadiusM;
  const tyreWidth = 0.295;
  const { tyreGeo, barrelLipGeo, innerBarrelGeo, hubCapGeo, forgedSpokeGeo } =
    buildForgedWheelGeometries(wheelRadius, tyreWidth);
  track(tyreGeo);
  track(barrelLipGeo);
  track(innerBarrelGeo);
  track(hubCapGeo);
  track(forgedSpokeGeo);

  const lugGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.022, 8));
  lugGeo.rotateZ(Math.PI / 2);
  const rotorRadius = wheelRadius * 0.56;
  const rotorGeo = track(new THREE.CylinderGeometry(rotorRadius, rotorRadius, 0.036, 26));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(buildCurvedCaliperGeometry(rotorRadius));

  const buildWheelAssembly = (isLeft: boolean) => {
    const steerGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);

    // High-resolution curved semi-slick rubber tire
    const tyre = new THREE.Mesh(tyreGeo, tyreMaterial);
    tyre.castShadow = true;
    tyre.receiveShadow = true;
    spinGroup.add(tyre);

    // Inner dark barrel
    const innerBarrel = new THREE.Mesh(innerBarrelGeo, darkTrimMaterial);
    spinGroup.add(innerBarrel);

    // Stepped polished deep-dish outer rim lip + concave tapered forged spokes
    const faceGroup = new THREE.Group();
    if (isLeft) {
      faceGroup.rotation.y = Math.PI; // Mirror +X outer face cleanly to -X left side
    }
    spinGroup.add(faceGroup);

    const lip = new THREE.Mesh(barrelLipGeo, rimLipMaterial);
    faceGroup.add(lip);

    const hub = new THREE.Mesh(hubCapGeo, rimSpokeMaterial);
    faceGroup.add(hub);

    // 6 concave beveled tapered forged TE37-style spokes sloping crisply into hub
    const rRim = wheelRadius * 0.69;
    const hw = tyreWidth * 0.5;
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2;
      const spokePivot = new THREE.Group();
      spokePivot.rotation.x = ang;
      const spoke = new THREE.Mesh(forgedSpokeGeo, rimSpokeMaterial);
      spoke.position.set(hw * 0.42, rRim * 0.5, 0);
      spoke.rotation.z = -0.28;
      spokePivot.add(spoke);
      faceGroup.add(spokePivot);
    }

    // 5 chrome lug nuts around recessed hub center
    for (let l = 0; l < 5; l++) {
      const a = (l / 5) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, chromeMaterial);
      lug.position.set(hw * 0.25, Math.cos(a) * 0.042, Math.sin(a) * 0.042);
      faceGroup.add(lug);
    }

    // Metallic slotted brake disc rotor spinning cleanly behind the forged spokes
    const rotor = new THREE.Mesh(rotorGeo, rotorMaterial);
    rotor.position.x = isLeft ? -hw * 0.14 : hw * 0.14;
    spinGroup.add(rotor);

    // Non-spinning curved Brembo 6-piston brake caliper wrapping cleanly around the rotor
    const caliper = new THREE.Mesh(caliperGeo, caliperMaterial);
    caliper.position.set(isLeft ? -hw * 0.2 : hw * 0.2, 0, 0);
    steerGroup.add(caliper);

    return { steer: steerGroup, spin: spinGroup };
  };

  const halfTrack = spec.trackWidthM * 0.5 + 0.055;
  const restY = -0.24;

  const flAsm = buildWheelAssembly(true);
  flAsm.steer.position.set(-halfTrack, restY, -halfBase);
  root.add(flAsm.steer);

  const frAsm = buildWheelAssembly(false);
  frAsm.steer.position.set(halfTrack, restY, -halfBase);
  root.add(frAsm.steer);

  const rlAsm = buildWheelAssembly(true);
  rlAsm.steer.position.set(-halfTrack - 0.025, restY, halfBase);
  root.add(rlAsm.steer);

  const rrAsm = buildWheelAssembly(false);
  rrAsm.steer.position.set(halfTrack + 0.025, restY, halfBase);
  root.add(rrAsm.steer);

  // --- 8. Soft Radial Contact Shadow Plane ---
  const shadowTex = track(createRadialShadowTexture());
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    })
  );
  const shadowGeo = track(new THREE.PlaneGeometry(3.2, 5.5));
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.025;
  contactShadow.renderOrder = 1;

  const wheelPivots = {
    fl: { ...flAsm, restY },
    fr: { ...frAsm, restY },
    rl: { ...rlAsm, restY },
    rr: { ...rrAsm, restY },
  };

  // --- 9. Live 3D Pit-Tech Laser Repair Scan Arch (Sweeps Front-to-Back Mid-Drift!) ---
  const repairRigGroup = new THREE.Group();
  repairRigGroup.visible = false;
  chassisTiltGroup.add(repairRigGroup);

  const repairArchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.14, -0.05, 0),
    new THREE.Vector3(-1.16, 0.52, 0),
    new THREE.Vector3(-0.86, 1.12, 0),
    new THREE.Vector3(0, 1.24, 0),
    new THREE.Vector3(0.86, 1.12, 0),
    new THREE.Vector3(1.16, 0.52, 0),
    new THREE.Vector3(1.14, -0.05, 0),
  ]);
  const repairCoreMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xa6ffea,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const repairHaloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x22e6a8,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const repairCurtainTex = track(createRepairScanCurtainTexture());
  const repairCurtainMat = track(
    new THREE.MeshBasicMaterial({
      map: repairCurtainTex,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  const repairArchCore = new THREE.Mesh(
    track(new THREE.TubeGeometry(repairArchCurve, 28, 0.028, 8, false)),
    repairCoreMat
  );
  repairArchCore.renderOrder = 8;
  repairRigGroup.add(repairArchCore);

  const repairArchHalo = new THREE.Mesh(
    track(new THREE.TubeGeometry(repairArchCurve, 28, 0.072, 8, false)),
    repairHaloMat
  );
  repairArchHalo.renderOrder = 7;
  repairRigGroup.add(repairArchHalo);

  const repairCurtain = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.26, 1.28)),
    repairCurtainMat
  );
  repairCurtain.position.set(0, 0.58, 0);
  repairCurtain.renderOrder = 6;
  repairRigGroup.add(repairCurtain);

  const repairGroundGeo = track(new THREE.PlaneGeometry(2.45, 0.44));
  repairGroundGeo.rotateX(-Math.PI / 2);
  const repairGroundBar = new THREE.Mesh(repairGroundGeo, repairHaloMat);
  repairGroundBar.position.set(0, -0.02, 0);
  repairGroundBar.renderOrder = 6;
  repairRigGroup.add(repairGroundBar);

  const repairPointLight = new THREE.PointLight(0x22e6a8, 0, 11, 1.7);
  repairPointLight.position.set(0, 0.92, 0);
  repairRigGroup.add(repairPointLight);

  // Second-order coilover spring physics for expressive body lean & counter-lean snap
  let visualPitch = 0;
  let pitchVel = 0;
  let visualRoll = 0;
  let rollVel = 0;
  let lastDamageImpactCount = -1;
  let flickerClock = 0;
  let rotorHeat = 0;
  let backfireTimer = 0;
  let prevThrottle = 0;
  let wasShifting = false;
  const baseBodyY = chassisTiltGroup.position.y;

  // Live 3D repair animation state
  let repairAnimActive = false;
  let repairFlashTimer = 0;
  let repairStartDamage: CarDamageState | null = null;

  // Dynamic Day/Dusk/Night lighting & quality LOD state
  let headlightBaseEmissive = 3.0;
  let headlightBaseBeamOpacity = 0.68;
  let headlightBaseSpotIntensity = 15.0;
  let rearGlowTimeScale = 1.0;
  let spotLightAllowedByQuality = !isSoftwareGl;

  const secondaryDetailObjects: THREE.Object3D[] = [
    rollCage,
    steerWheel,
    diffuserBase,
    plateMesh,
  ];

  const applyLightingPreset = (preset: TimeOfDayPreset) => {
    headlightBaseEmissive = preset.headlightEmissive;
    headlightBaseBeamOpacity = preset.headlightBeamOpacity;
    headlightBaseSpotIntensity = preset.headlightSpotIntensity;
    rearGlowTimeScale = preset.rearGlowScale;
  };

  const applyQualityLod = (quality: QualityPreset) => {
    spotLightAllowedByQuality = !isSoftwareGl && quality.headlightSpotEnabled;
    const showFineDetails = quality.lodTier >= 1;
    for (let i = 0; i < secondaryDetailObjects.length; i++) {
      secondaryDetailObjects[i].visible = showFineDetails;
    }
    const cast = !isSoftwareGl && quality.shadowsEnabled;
    lowerBodyMesh.castShadow = cast;
    roofMesh.castShadow = cast;
  };

  const applyChassisMeshDeformation = (
    dmg: CarDamageState,
    healWaveZ?: number
  ) => {
    const arr = lowerPosAttr.array as Float32Array;
    const count = lowerPosAttr.count;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const bx = lowerBasePositions[idx];
      const by = lowerBasePositions[idx + 1];
      const bz = lowerBasePositions[idx + 2];

      let x = bx;
      let y = by;
      let z = bz;

      // When healWaveZ is active, vertices behind the sweeping laser scan (bz < healWaveZ) smoothly spring back to 0!
      let localScale = 1;
      if (healWaveZ !== undefined) {
        localScale = THREE.MathUtils.smoothstep(bz, healWaveZ - 0.35, healWaveZ + 0.35);
      }

      if (localScale > 0.001) {
        const grain = Math.sin(x * 11.3 + z * 7.7) * 0.5 + 0.5;

        if (dmg.front > 0.02 && z < -1.18) {
          const w = THREE.MathUtils.clamp((-1.18 - z) / 1.08, 0, 1) * dmg.front * localScale;
          z += w * (0.26 + grain * 0.08);
          y += w * (y > 0.3 ? 0.095 * grain : -0.03);
          x *= 1 - w * 0.08;
        }

        if (dmg.rear > 0.02 && z > 1.18) {
          const w = THREE.MathUtils.clamp((z - 1.18) / 1.02, 0, 1) * dmg.rear * localScale;
          z -= w * (0.24 + grain * 0.07);
          y += w * (y > 0.34 ? 0.075 * grain : -0.025);
          x *= 1 - w * 0.07;
        }

        if (dmg.left > 0.02 && x < -0.52) {
          const w = THREE.MathUtils.clamp((-0.52 - x) / 0.45, 0, 1) * dmg.left * localScale;
          x += w * (0.14 + grain * 0.06);
          y += w * (grain - 0.5) * 0.04;
        }

        if (dmg.right > 0.02 && x > 0.52) {
          const w = THREE.MathUtils.clamp((x - 0.52) / 0.45, 0, 1) * dmg.right * localScale;
          x -= w * (0.14 + grain * 0.06);
          y += w * (grain - 0.5) * 0.04;
        }
      }

      arr[idx] = x;
      arr[idx + 1] = y;
      arr[idx + 2] = z;
    }
    lowerPosAttr.needsUpdate = true;
    lowerGeo.computeVertexNormals();

    const overallRem =
      healWaveZ !== undefined
        ? dmg.overall *
          THREE.MathUtils.clamp(
            1 - (healWaveZ - (profile.zFront - 0.35)) / (profile.zRear - profile.zFront + 0.7),
            0,
            1
          )
        : dmg.overall;

    paintMaterial.roughness = profile.paintRoughness + overallRem * 0.22;
    paintMaterial.clearcoat = Math.max(0.35, 0.85 - overallRem * 0.5);

    if (healWaveZ === undefined) {
      frontSplitterGroup.visible = !dmg.splitterDetached;
      frontSplitterGroup.scale.setScalar(1);
      frontSplitterGroup.position.set(0, -dmg.front * 0.04, dmg.front * 0.15);
      frontSplitterGroup.rotation.set(dmg.front * 0.14, 0, (dmg.left - dmg.right) * 0.09);

      hoodVent.position.set(
        0,
        hoodVentEval.yCenter + 0.005 + dmg.front * 0.07,
        hoodVentZ + dmg.front * 0.08
      );
      hoodVent.rotation.set(-0.09 + dmg.front * 0.2, 0, (dmg.right - dmg.left) * 0.08);

      wingGroup.visible = !dmg.wingDetached;
      wingGroup.scale.setScalar(1);
      wingGroup.rotation.set(-dmg.rear * 0.22, (dmg.right - dmg.left) * 0.12, dmg.rear * 0.19);
      wingGroup.position.set(0, wingBaseY - dmg.rear * 0.04, wingBaseZ - dmg.rear * 0.1);

      skirtLeftGroup.position.set(dmg.left * 0.075, -dmg.left * 0.015, 0);
      skirtLeftGroup.rotation.z = dmg.left * 0.14;
      skirtRightGroup.position.set(-dmg.right * 0.075, -dmg.right * 0.015, 0);
      skirtRightGroup.rotation.z = -dmg.right * 0.14;

      mirrorLeft.visible = !dmg.mirrorLeftDetached;
      mirrorLeft.scale.setScalar(1);
      mirrorRight.visible = !dmg.mirrorRightDetached;
      mirrorRight.scale.setScalar(1);
    } else {
      const elasticPop = (partZ: number) => {
        const u = THREE.MathUtils.clamp((healWaveZ - partZ) / 0.42, 0, 1);
        if (u <= 0) return 0;
        // Crisp spring overshoot (1.0 -> 1.07 -> 1.0)
        return u < 0.7 ? (u / 0.7) * 1.07 : 1.07 - ((u - 0.7) / 0.3) * 0.07;
      };

      const frontFactor = THREE.MathUtils.smoothstep(
        profile.zFront + 0.1,
        healWaveZ - 0.35,
        healWaveZ + 0.35
      );
      if (dmg.splitterDetached) {
        const sc = elasticPop(profile.zFront + 0.05);
        frontSplitterGroup.visible = sc > 0.02;
        frontSplitterGroup.scale.setScalar(Math.max(0.01, sc));
      } else {
        frontSplitterGroup.visible = true;
        frontSplitterGroup.scale.setScalar(1);
      }
      frontSplitterGroup.position.set(
        0,
        -dmg.front * 0.04 * frontFactor,
        dmg.front * 0.15 * frontFactor
      );
      frontSplitterGroup.rotation.set(
        dmg.front * 0.14 * frontFactor,
        0,
        (dmg.left - dmg.right) * 0.09 * frontFactor
      );

      const hoodFactor = THREE.MathUtils.smoothstep(hoodVentZ, healWaveZ - 0.35, healWaveZ + 0.35);
      hoodVent.position.set(
        0,
        hoodVentEval.yCenter + 0.005 + dmg.front * 0.07 * hoodFactor,
        hoodVentZ + dmg.front * 0.08 * hoodFactor
      );
      hoodVent.rotation.set(
        -0.09 + dmg.front * 0.2 * hoodFactor,
        0,
        (dmg.right - dmg.left) * 0.08 * hoodFactor
      );

      const midFactor = THREE.MathUtils.smoothstep(0, healWaveZ - 0.45, healWaveZ + 0.45);
      skirtLeftGroup.position.set(dmg.left * 0.075 * midFactor, -dmg.left * 0.015 * midFactor, 0);
      skirtLeftGroup.rotation.z = dmg.left * 0.14 * midFactor;
      skirtRightGroup.position.set(
        -dmg.right * 0.075 * midFactor,
        -dmg.right * 0.015 * midFactor,
        0
      );
      skirtRightGroup.rotation.z = -dmg.right * 0.14 * midFactor;

      const mirrorZ = profile.zWsBase + 0.24;
      if (dmg.mirrorLeftDetached) {
        const sc = elasticPop(mirrorZ);
        mirrorLeft.visible = sc > 0.02;
        mirrorLeft.scale.setScalar(Math.max(0.01, sc));
      }
      if (dmg.mirrorRightDetached) {
        const sc = elasticPop(mirrorZ);
        mirrorRight.visible = sc > 0.02;
        mirrorRight.scale.setScalar(Math.max(0.01, sc));
      }

      const rearFactor = THREE.MathUtils.smoothstep(wingBaseZ, healWaveZ - 0.35, healWaveZ + 0.35);
      if (dmg.wingDetached) {
        const sc = elasticPop(wingBaseZ);
        wingGroup.visible = sc > 0.02;
        wingGroup.scale.setScalar(Math.max(0.01, sc));
      } else {
        wingGroup.visible = true;
        wingGroup.scale.setScalar(1);
      }
      wingGroup.rotation.set(
        -dmg.rear * 0.22 * rearFactor,
        (dmg.right - dmg.left) * 0.12 * rearFactor,
        dmg.rear * 0.19 * rearFactor
      );
      wingGroup.position.set(
        0,
        wingBaseY - dmg.rear * 0.04 * rearFactor,
        wingBaseZ - dmg.rear * 0.1 * rearFactor
      );
    }
  };

  const triggerRepairAnimation = (prevDamage: CarDamageState, _durationSec: number) => {
    repairStartDamage = { ...prevDamage };
    repairAnimActive = true;
    repairFlashTimer = 0;
    repairRigGroup.visible = true;
    repairRigGroup.position.z = profile.zFront - 0.35;
  };

  const updateVisuals = (telemetry: VehicleTelemetry, dt: number) => {
    const safeDt = Math.min(dt, 0.05);
    flickerClock += safeDt;

    const dmg = telemetry.damage;
    let repairBounceY = 0;
    const repairProgress = telemetry.repairProgress ?? 0;

    if (repairProgress > 0.001) {
      repairAnimActive = true;
      const p = THREE.MathUtils.clamp(repairProgress, 0, 1);
      const zStart = profile.zFront - 0.35;
      const zEnd = profile.zRear + 0.35;
      const scanZ = zStart + p * (zEnd - zStart);

      repairRigGroup.visible = true;
      repairRigGroup.position.z = scanZ;

      const env =
        THREE.MathUtils.smoothstep(p, 0, 0.1) *
        (1 - THREE.MathUtils.smoothstep(p, 0.86, 1.0));
      const shimmer = 0.86 + 0.14 * Math.sin(flickerClock * 42);
      repairCoreMat.opacity = 0.96 * env * shimmer;
      repairHaloMat.opacity = 0.56 * env * shimmer;
      repairCurtainMat.opacity = 0.64 * env * shimmer;
      repairPointLight.intensity = spotLightAllowedByQuality ? 12.0 * env * shimmer : 0;

      // Subtle hydraulic micro-settle pulse as the chassis restores mid-drift
      repairBounceY = Math.sin(p * Math.PI * 2) * 0.022 * env;

      if (repairStartDamage && repairStartDamage.overall > 0.005) {
        applyChassisMeshDeformation(repairStartDamage, scanZ);
      }
    } else {
      if (repairAnimActive) {
        repairAnimActive = false;
        repairRigGroup.visible = false;
        repairPointLight.intensity = 0;
        repairFlashTimer = 0.28;
        repairStartDamage = null;
        if (dmg) {
          lastDamageImpactCount = dmg.impactCount;
          applyChassisMeshDeformation(dmg);
        }
      } else {
        if (repairFlashTimer > 0) {
          repairFlashTimer = Math.max(0, repairFlashTimer - safeDt);
        }
        if (dmg && dmg.impactCount !== lastDamageImpactCount) {
          lastDamageImpactCount = dmg.impactCount;
          applyChassisMeshDeformation(dmg);
        }
      }
    }

    const repairFlashBoost = repairFlashTimer > 0 ? 1 + (repairFlashTimer / 0.28) * 1.4 : 1;

    const flickerPulse = Math.sin(flickerClock * 42) > 0.35 ? 1 : 0.08;
    const rightFlicker = Math.sin(flickerClock * 35 + 1.4) > 0.2 ? 1 : 0.12;
    let leftBeamFactor = 1;
    let rightBeamFactor = 1;
    if (dmg && !repairAnimActive) {
      leftBeamFactor = dmg.headlightLeftBroken ? 0 : dmg.front > 0.24 ? flickerPulse : 1;
      rightBeamFactor = dmg.headlightRightBroken ? 0 : dmg.front > 0.28 ? rightFlicker : 1;
    }
    headlightLeftMaterial.emissiveIntensity =
      headlightBaseEmissive * leftBeamFactor * repairFlashBoost;
    headlightRightMaterial.emissiveIntensity =
      headlightBaseEmissive * rightBeamFactor * repairFlashBoost;

    const beamVisibleThreshold = headlightBaseBeamOpacity > 0.02;
    beamLeft.visible = beamVisibleThreshold && leftBeamFactor > 0.05;
    beamRight.visible = beamVisibleThreshold && rightBeamFactor > 0.05;
    beamLeftMat.opacity = headlightBaseBeamOpacity * leftBeamFactor;
    beamRightMat.opacity = headlightBaseBeamOpacity * rightBeamFactor;

    const combinedHeadlightHealth = (leftBeamFactor + rightBeamFactor) * 0.5;
    headlightSpot.intensity =
      spotLightAllowedByQuality && headlightBaseSpotIntensity > 0.1
        ? headlightBaseSpotIntensity * combinedHeadlightHealth
        : 0;

    const braking = telemetry.brake > 0.08 || telemetry.handbrake;
    const baseBrakeGlow = braking ? 6.2 : 1.75;
    const tailFactor =
      dmg && !repairAnimActive && dmg.taillightDamaged ? 0.25 + 0.75 * flickerPulse : 1;
    brakeLightMaterial.emissiveIntensity = baseBrakeGlow * tailFactor * repairFlashBoost;
    rearGlowMat.opacity = Math.min(0.95, (braking ? 0.78 : 0.36) * rearGlowTimeScale * tailFactor);
    rearGlowMesh.visible = rearGlowMat.opacity > 0.03;
    reverseLightMaterial.emissiveIntensity = telemetry.gear === -1 ? 3.8 : 0.0;

    // Real-time crimson taillight PointLight illuminating tarmac & smoke behind the car at Dusk/Night
    brakePointLight.intensity =
      spotLightAllowedByQuality && rearGlowTimeScale > 0.15
        ? (braking ? 8.5 : 2.2) * rearGlowTimeScale * tailFactor
        : 0;

    // Glowing heated brake rotors under hard braking at speed
    const heatInput =
      telemetry.brake > 0.18 && telemetry.speedKmh > 22
        ? telemetry.brake * Math.min(1, telemetry.speedKmh / 90) * 2.4
        : -0.55;
    rotorHeat = THREE.MathUtils.clamp(rotorHeat + heatInput * safeDt, 0, 1);
    rotorMaterial.emissiveIntensity = rotorHeat * rotorHeat * 2.8;

    // Dynamic titanium exhaust backfire flames & fiery PointLight flash
    const justStartedShift = telemetry.isShifting && !wasShifting && telemetry.rpm > 3400;
    wasShifting = telemetry.isShifting;
    const liftOffPop = prevThrottle > 0.55 && telemetry.throttle < 0.12 && telemetry.rpm > 5200;
    prevThrottle = telemetry.throttle;

    if (justStartedShift || liftOffPop || telemetry.clutchKickActive) {
      backfireTimer = Math.max(backfireTimer, telemetry.clutchKickActive ? 0.18 : 0.14);
    } else if (telemetry.revLimiterActive) {
      backfireTimer = Math.max(backfireTimer, 0.07);
    } else if (backfireTimer > 0) {
      backfireTimer = Math.max(0, backfireTimer - safeDt);
    }

    const flameActive = backfireTimer > 0.005;
    let flamePulse = 0;
    for (let i = 0; i < exhaustFlameGroups.length; i++) {
      const fg = exhaustFlameGroups[i];
      fg.visible = flameActive;
      if (flameActive) {
        const pulse = 0.65 + 0.55 * Math.abs(Math.sin(flickerClock * 68 + i * 2.1));
        flamePulse = Math.max(flamePulse, pulse);
        const lenScale = pulse * (0.7 + (backfireTimer / 0.18) * 0.75);
        fg.scale.set(0.85 + pulse * 0.35, 0.85 + pulse * 0.35, lenScale);
        fg.rotation.z = flickerClock * 18 + i;
      }
    }
    backfirePointLight.intensity =
      spotLightAllowedByQuality && flameActive ? flamePulse * 14.0 : 0;

    // Crisp motorsport squat under acceleration & dive under braking
    const targetPitch = THREE.MathUtils.clamp(
      telemetry.longitudinalG * 0.024 + (telemetry.clutchKickActive ? 0.016 : 0),
      -0.032,
      0.032
    );

    const speedFactor = THREE.MathUtils.clamp(telemetry.speedKmh / 30, 0, 1);
    const slipContribution = THREE.MathUtils.clamp(telemetry.slipAngleDeg / 38, -1, 1) * 0.048;
    const steerContribution = telemetry.steerInput * 0.042 * speedFactor;
    const latGContribution = telemetry.lateralG * 0.038;
    const targetRoll = THREE.MathUtils.clamp(
      latGContribution + steerContribution - slipContribution * 0.5,
      -0.095,
      0.095
    );

    const reversingLean =
      telemetry.isCounterSteering ||
      (Math.abs(visualRoll) > 0.01 &&
        Math.sign(targetRoll - visualRoll) !== Math.sign(visualRoll));
    const rollStiffness = reversingLean ? 330 : 140;
    const rollDamping = reversingLean ? 26 : 17.5;

    const rollAccel = (targetRoll - visualRoll) * rollStiffness - rollVel * rollDamping;
    rollVel += rollAccel * safeDt;
    visualRoll = THREE.MathUtils.clamp(visualRoll + rollVel * safeDt, -0.105, 0.105);

    const pitchAccel = (targetPitch - visualPitch) * 160 - pitchVel * 20;
    pitchVel += pitchAccel * safeDt;
    visualPitch = THREE.MathUtils.clamp(visualPitch + pitchVel * safeDt, -0.038, 0.038);

    chassisTiltGroup.rotation.x = visualPitch;
    chassisTiltGroup.rotation.z = visualRoll;
    chassisTiltGroup.position.y = baseBodyY - Math.abs(visualRoll) * 0.34 + repairBounceY;

    for (const w of telemetry.wheels) {
      const pivot = wheelPivots[w.id];
      const travelOffset = THREE.MathUtils.clamp((w.compression - 0.35) * 0.055, -0.032, 0.042);
      pivot.steer.position.y = pivot.restY + travelOffset;
      pivot.steer.rotation.y = -w.steerAngle;
      pivot.spin.rotation.x = -w.spinAngle;
    }
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    modelId: profile.id,
    root,
    chassisTiltGroup,
    wheelPivots,
    brakeLightMaterial,
    reverseLightMaterial,
    contactShadow,
    applyLightingPreset,
    applyQualityLod,
    triggerRepairAnimation,
    updateVisuals,
    dispose,
  };
}
