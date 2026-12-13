import * as THREE from 'three';
import type { QualityPreset, TimeOfDayPreset } from './graphicsPresets';
import type { CarPhysicsSpec, VehicleTelemetry } from './types';

export interface SculptedCarRig {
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
  updateVisuals: (telemetry: VehicleTelemetry, dt: number) => void;
  dispose: () => void;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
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
  ctx.fillStyle = '#15181e';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#222732';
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
  tex.repeat.set(8, 8);
  return tex;
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);

  // Soft feathered elliptical light throw (zero hard polygon edges!)
  ctx.save();
  ctx.translate(64, 152);
  ctx.scale(0.95, 1.55);
  const grad = ctx.createRadialGradient(0, 52, 4, 0, 0, 62);
  grad.addColorStop(0, 'rgba(225, 240, 255, 0.34)');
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
  grad.addColorStop(0, 'rgba(255, 59, 48, 0.55)');
  grad.addColorStop(0.45, 'rgba(255, 36, 26, 0.18)');
  grad.addColorStop(1, 'rgba(255, 24, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNumberPlateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e1117';
  ctx.fillRect(0, 0, 256, 72);
  ctx.fillStyle = '#FF3B30';
  ctx.fillRect(0, 0, 28, 72);
  ctx.strokeStyle = 'rgba(242,244,248,0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 68);
  ctx.fillStyle = '#F2F4F8';
  ctx.font = '700 36px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX-01', 142, 38);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the hero Kuroda RS-7 widebody drift coupe as a 14+ part sculpted Three.js Group.
 * Includes beveled side-profile hull, fastback greenhouse, tinted glass, visible interior
 * with roll cage & bucket seats, carbon aero splitter/diffuser/GT wing, LED headlights,
 * dynamic Signal Vermilion brake bar, titanium exhausts, and articulated 6-spoke wheels
 * with slotted brake rotors and calipers.
 */
export function buildHeroDriftCar(spec: CarPhysicsSpec, isSoftwareGl: boolean): SculptedCarRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const chassisTiltGroup = new THREE.Group();
  // Set bodywork at realistic lowered drift coilover ride height so wheel arches sit concentric with hubs
  chassisTiltGroup.position.y = -0.38;
  root.add(chassisTiltGroup);

  const carbonTex = track(createCarbonWeaveTexture());

  // --- PBR Material Palette (distinct roughness/metalness contrast across parts) ---
  const paintMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x161b24, // Deep Satin Midnight Graphite
      metalness: 0.78,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );

  const accentPaintMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd91e16, // ACES-calibrated Signal Vermilion motorsport trim
      metalness: 0.28,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );

  const carbonMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: carbonTex,
      metalness: 0.28,
      roughness: 0.56,
    })
  );

  const interiorMatteMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x101216,
      metalness: 0.05,
      roughness: 0.9,
    })
  );

  const glassMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b131e,
      metalness: 0.1,
      roughness: 0.06,
      clearcoat: 1.0,
      ior: 1.52,
      transmission: isSoftwareGl ? 0 : 0.78,
      transparent: true,
      opacity: isSoftwareGl ? 0.52 : 0.92,
      depthWrite: false,
    })
  );

  const headlightLeftMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xeaf4ff,
      emissive: 0xdceeff,
      emissiveIntensity: 2.6,
      roughness: 0.12,
      metalness: 0.1,
    })
  );

  const headlightRightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xeaf4ff,
      emissive: 0xdceeff,
      emissiveIntensity: 2.6,
      roughness: 0.12,
      metalness: 0.1,
    })
  );

  const brakeLightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xc8120c,
      emissive: 0xe6140c,
      emissiveIntensity: 1.4,
      roughness: 0.16,
      metalness: 0.1,
    })
  );

  const reverseLightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x262a32,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      roughness: 0.2,
    })
  );

  const chromeMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe2ec,
      metalness: 0.94,
      roughness: 0.16,
    })
  );

  const tyreMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x14161a,
      metalness: 0.04,
      roughness: 0.88,
    })
  );

  const rimMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xc8cfd9,
      metalness: 0.88,
      roughness: 0.22,
    })
  );

  const caliperMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      metalness: 0.45,
      roughness: 0.32,
    })
  );

  const rotorMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x8e96a3,
      emissive: 0xff4414,
      emissiveIntensity: 0.0,
      metalness: 0.85,
      roughness: 0.34,
    })
  );

  // --- 1. Sculpted Lower Main Body (Beveled ExtrudeGeometry along side profile) ---
  // Shape coordinates: X = longitudinal (-2.25 front .. +2.15 rear), Y = height above axle center
  const lowerProfile = new THREE.Shape();
  lowerProfile.moveTo(-2.18, 0.04); // front splitter lip
  lowerProfile.lineTo(-2.14, 0.27); // front bumper nose
  lowerProfile.quadraticCurveTo(-1.92, 0.44, -1.42, 0.48); // low aero hood
  lowerProfile.lineTo(-0.76, 0.54); // cowl base of windshield
  lowerProfile.lineTo(0.88, 0.58); // beltline shoulder
  lowerProfile.quadraticCurveTo(1.62, 0.62, 2.06, 0.56); // muscular rear quarter & ducktail
  lowerProfile.lineTo(2.14, 0.38); // rear fascia top
  lowerProfile.lineTo(2.08, 0.06); // rear diffuser exit
  lowerProfile.lineTo(1.76, 0.04);
  lowerProfile.lineTo(1.70, 0.22); // rear wheel arch cutout
  lowerProfile.lineTo(0.92, 0.22);
  lowerProfile.lineTo(0.84, 0.03); // side sill
  lowerProfile.lineTo(-0.84, 0.03);
  lowerProfile.lineTo(-0.92, 0.22); // front wheel arch cutout
  lowerProfile.lineTo(-1.70, 0.22);
  lowerProfile.lineTo(-1.76, 0.04);
  lowerProfile.closePath();

  const lowerGeo = track(
    new THREE.ExtrudeGeometry(lowerProfile, {
      depth: 1.66,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
      curveSegments: 12,
    })
  );
  // Center extrusion along Z, then rotate so profile X maps to car Z (-Z front, +Z rear)
  lowerGeo.translate(0, 0, -0.83);
  lowerGeo.rotateY(-Math.PI / 2);

  // Snapshot pristine vertex positions for real-time localized collision denting & factory repair
  const lowerPosAttr = lowerGeo.attributes.position as THREE.BufferAttribute;
  const lowerBasePositions = new Float32Array(lowerPosAttr.array);

  const lowerBodyMesh = new THREE.Mesh(lowerGeo, paintMaterial);
  lowerBodyMesh.castShadow = true;
  lowerBodyMesh.receiveShadow = true;
  chassisTiltGroup.add(lowerBodyMesh);

  // --- 2. Widebody Overfender Flares (4 sculpted blister arches) ---
  const archShape = new THREE.Shape();
  archShape.absarc(0, 0, 0.44, 0, Math.PI, false);
  archShape.absarc(0, 0, 0.35, Math.PI, 0, true);
  archShape.closePath();

  const archGeo = track(
    new THREE.ExtrudeGeometry(archShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 16,
    })
  );
  archGeo.translate(0, 0, -0.07);
  archGeo.rotateY(Math.PI / 2);

  const halfBase = spec.wheelbaseM * 0.5;
  const fenderPositions: Array<[number, number, number]> = [
    [-0.88, 0.1, -halfBase],
    [0.88, 0.1, -halfBase],
    [-0.9, 0.11, halfBase],
    [0.9, 0.11, halfBase],
  ];
  for (const [fx, fy, fz] of fenderPositions) {
    const fender = new THREE.Mesh(archGeo, paintMaterial);
    fender.position.set(fx, fy, fz);
    fender.castShadow = true;
    fender.receiveShadow = true;
    chassisTiltGroup.add(fender);
  }

  // --- 3. Sculpted Roof Shell & C-Pillar Fastback Deck ---
  const roofProfile = new THREE.Shape();
  roofProfile.moveTo(-0.34, 0.94); // windshield header
  roofProfile.quadraticCurveTo(0.18, 1.0, 0.72, 0.93); // sleek coupe crown
  roofProfile.lineTo(1.52, 0.57); // fastback rear haunch
  roofProfile.lineTo(1.32, 0.54);
  roofProfile.lineTo(0.64, 0.87);
  roofProfile.lineTo(-0.32, 0.88);
  roofProfile.closePath();

  const roofGeo = track(
    new THREE.ExtrudeGeometry(roofProfile, {
      depth: 1.26,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 10,
    })
  );
  roofGeo.translate(0, 0, -0.63);
  roofGeo.rotateY(-Math.PI / 2);
  const roofMesh = new THREE.Mesh(roofGeo, carbonMaterial);
  roofMesh.castShadow = true;
  chassisTiltGroup.add(roofMesh);

  // Slim A-pillars & B-pillars framing the glasshouse (sloped cleanly backward toward roof header)
  const pillarGeo = track(new THREE.BoxGeometry(0.055, 0.56, 0.065));
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(pillarGeo, interiorMatteMaterial);
    aPillar.position.set(side * 0.62, 0.72, -0.57);
    aPillar.rotation.x = 0.82;
    aPillar.rotation.z = side * 0.12;
    chassisTiltGroup.add(aPillar);

    const bPillar = new THREE.Mesh(pillarGeo, interiorMatteMaterial);
    bPillar.position.set(side * 0.63, 0.72, 0.34);
    bPillar.scale.set(0.85, 0.74, 1.05);
    bPillar.rotation.z = side * 0.14;
    chassisTiltGroup.add(bPillar);
  }

  // --- 4. Recessed Interior Cabin (Seats, Dash, Steering Wheel, Vermilion Roll Cage) ---
  const cabinTubGeo = track(new THREE.BoxGeometry(1.3, 0.36, 1.75));
  const cabinTub = new THREE.Mesh(cabinTubGeo, interiorMatteMaterial);
  cabinTub.position.set(0, 0.44, 0.18);
  chassisTiltGroup.add(cabinTub);

  const seatBackGeo = track(new THREE.BoxGeometry(0.42, 0.52, 0.1));
  const seatBaseGeo = track(new THREE.BoxGeometry(0.42, 0.1, 0.44));
  const harnessGeo = track(new THREE.BoxGeometry(0.05, 0.42, 0.12));

  for (const side of [-0.34, 0.34]) {
    const seatBack = new THREE.Mesh(seatBackGeo, interiorMatteMaterial);
    seatBack.position.set(side, 0.66, 0.36);
    seatBack.rotation.x = -0.22;
    chassisTiltGroup.add(seatBack);

    const seatBase = new THREE.Mesh(seatBaseGeo, interiorMatteMaterial);
    seatBase.position.set(side, 0.42, 0.16);
    chassisTiltGroup.add(seatBase);

    // Signal Vermilion harness accents
    const hLeft = new THREE.Mesh(harnessGeo, accentPaintMaterial);
    hLeft.position.set(side - 0.09, 0.66, 0.35);
    hLeft.rotation.x = -0.22;
    chassisTiltGroup.add(hLeft);

    const hRight = new THREE.Mesh(harnessGeo, accentPaintMaterial);
    hRight.position.set(side + 0.09, 0.66, 0.35);
    hRight.rotation.x = -0.22;
    chassisTiltGroup.add(hRight);
  }

  // Dashboard + tilted steering wheel (left-hand drive)
  const dashGeo = track(new THREE.BoxGeometry(1.26, 0.2, 0.34));
  const dash = new THREE.Mesh(dashGeo, interiorMatteMaterial);
  dash.position.set(0, 0.62, -0.52);
  chassisTiltGroup.add(dash);

  const steerWheelGeo = track(new THREE.TorusGeometry(0.14, 0.02, 8, 18));
  const steerWheel = new THREE.Mesh(steerWheelGeo, accentPaintMaterial);
  steerWheel.position.set(-0.34, 0.68, -0.32);
  steerWheel.rotation.x = -0.35;
  chassisTiltGroup.add(steerWheel);

  // Tubular Signal Vermilion Roll Cage visible inside cabin
  const cageCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.54, 0.42, 0.68),
    new THREE.Vector3(-0.52, 0.86, 0.52),
    new THREE.Vector3(0.52, 0.86, 0.52),
    new THREE.Vector3(0.54, 0.42, 0.68),
  ]);
  const cageGeo = track(new THREE.TubeGeometry(cageCurve, 18, 0.025, 8, false));
  const rollCage = new THREE.Mesh(cageGeo, accentPaintMaterial);
  chassisTiltGroup.add(rollCage);

  const diagCurve = new THREE.LineCurve3(
    new THREE.Vector3(-0.5, 0.84, 0.52),
    new THREE.Vector3(0.5, 0.45, 0.66)
  );
  const diagGeo = track(new THREE.TubeGeometry(diagCurve, 4, 0.022, 6, false));
  chassisTiltGroup.add(new THREE.Mesh(diagGeo, accentPaintMaterial));

  // --- 5. Tinted Glass Canopy (Windshield, Side Windows, Rear Fastback Glass) ---
  const canopyProfile = new THREE.Shape();
  canopyProfile.moveTo(-0.82, 0.52);
  canopyProfile.lineTo(-0.32, 0.91);
  canopyProfile.lineTo(0.68, 0.90);
  canopyProfile.lineTo(1.44, 0.57);
  canopyProfile.closePath();

  const canopyGeo = track(
    new THREE.ExtrudeGeometry(canopyProfile, {
      depth: 1.24,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 2,
    })
  );
  canopyGeo.translate(0, 0, -0.62);
  canopyGeo.rotateY(-Math.PI / 2);
  const glassCanopy = new THREE.Mesh(canopyGeo, glassMaterial);
  glassCanopy.renderOrder = 5;
  chassisTiltGroup.add(glassCanopy);

  // --- 6. Carbon Aero Kit: Front Splitter, Side Skirts, Rear Diffuser & GT Wing ---
  const frontSplitterGroup = new THREE.Group();
  chassisTiltGroup.add(frontSplitterGroup);

  const splitterGeo = track(new THREE.BoxGeometry(1.94, 0.05, 0.46));
  const splitter = new THREE.Mesh(splitterGeo, carbonMaterial);
  splitter.position.set(0, 0.04, -2.08);
  splitter.castShadow = true;
  frontSplitterGroup.add(splitter);

  // Signal Vermilion splitter lip accent & side skirt blades
  const lipStripeGeo = track(new THREE.BoxGeometry(1.95, 0.022, 0.04));
  const lipStripe = new THREE.Mesh(lipStripeGeo, accentPaintMaterial);
  lipStripe.position.set(0, 0.055, -2.31);
  frontSplitterGroup.add(lipStripe);

  const skirtGeo = track(new THREE.BoxGeometry(0.14, 0.06, 2.02));
  const skirtStripeGeo = track(new THREE.BoxGeometry(0.025, 0.025, 2.02));
  const skirtLeftGroup = new THREE.Group();
  const skirtRightGroup = new THREE.Group();
  chassisTiltGroup.add(skirtLeftGroup, skirtRightGroup);

  for (const side of [-1, 1]) {
    const targetGroup = side < 0 ? skirtLeftGroup : skirtRightGroup;
    const skirt = new THREE.Mesh(skirtGeo, carbonMaterial);
    skirt.position.set(side * 0.9, 0.04, 0);
    targetGroup.add(skirt);

    const stripe = new THREE.Mesh(skirtStripeGeo, accentPaintMaterial);
    stripe.position.set(side * 0.97, 0.055, 0);
    targetGroup.add(stripe);
  }

  // Hood vents & livery center pinstripe sloped flush with the downward hood contour
  const hoodVentGeo = track(new THREE.BoxGeometry(0.68, 0.024, 0.42));
  const hoodVent = new THREE.Mesh(hoodVentGeo, carbonMaterial);
  hoodVent.position.set(0, 0.505, -1.26);
  hoodVent.rotation.x = -0.075;
  chassisTiltGroup.add(hoodVent);

  const racingStripeGeo = track(new THREE.BoxGeometry(0.14, 0.012, 1.18));
  const racingStripe = new THREE.Mesh(racingStripeGeo, accentPaintMaterial);
  racingStripe.position.set(-0.36, 0.505, -1.36);
  racingStripe.rotation.x = -0.075;
  chassisTiltGroup.add(racingStripe);

  // Rear diffuser with vertical strakes
  const diffuserBaseGeo = track(new THREE.BoxGeometry(1.68, 0.14, 0.34));
  const diffuserBase = new THREE.Mesh(diffuserBaseGeo, carbonMaterial);
  diffuserBase.position.set(0, 0.09, 2.04);
  chassisTiltGroup.add(diffuserBase);

  const strakeGeo = track(new THREE.BoxGeometry(0.03, 0.16, 0.36));
  for (const sx of [-0.55, -0.22, 0.22, 0.55]) {
    const strake = new THREE.Mesh(strakeGeo, carbonMaterial);
    strake.position.set(sx, 0.08, 2.06);
    chassisTiltGroup.add(strake);
  }

  // Twin titanium exhaust tips + dynamic backfire flame cones (shift pops, downshift blips & overrun)
  const exhaustGeo = track(new THREE.CylinderGeometry(0.054, 0.058, 0.24, 12));
  exhaustGeo.rotateX(Math.PI / 2);

  const flameOuterGeo = track(new THREE.ConeGeometry(0.085, 0.62, 10, 1, true));
  flameOuterGeo.rotateX(Math.PI / 2);
  flameOuterGeo.translate(0, 0, 0.31);
  const flameOuterMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff6222,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const flameCoreGeo = track(new THREE.ConeGeometry(0.048, 0.42, 8, 1, true));
  flameCoreGeo.rotateX(Math.PI / 2);
  flameCoreGeo.translate(0, 0, 0.21);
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

  const exhaustFlameGroups: THREE.Group[] = [];
  for (const ex of [-0.42, 0.42]) {
    const exhaust = new THREE.Mesh(exhaustGeo, chromeMaterial);
    exhaust.position.set(ex, 0.11, 2.18);
    chassisTiltGroup.add(exhaust);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(ex, 0.11, 2.28);
    flameGroup.visible = false;
    flameGroup.add(new THREE.Mesh(flameOuterGeo, flameOuterMat));
    flameGroup.add(new THREE.Mesh(flameCoreGeo, flameCoreMat));
    chassisTiltGroup.add(flameGroup);
    exhaustFlameGroups.push(flameGroup);
  }

  // Fastback carbon rear window louver slats mounted flush above fastback rear glass
  const louverGeo = track(new THREE.BoxGeometry(1.12, 0.022, 0.095));
  for (let i = 0; i < 4; i++) {
    const louver = new THREE.Mesh(louverGeo, carbonMaterial);
    louver.position.set(0, 0.905 - i * 0.078, 0.8 + i * 0.17);
    louver.rotation.x = 0.32;
    chassisTiltGroup.add(louver);
  }

  // Swan-Neck GT Rear Wing (grouped so heavy rear impacts visibly bend or shear it off!)
  const wingGroup = new THREE.Group();
  wingGroup.position.set(0, 0.62, 1.98);
  chassisTiltGroup.add(wingGroup);

  const wingBladeGeo = track(new THREE.BoxGeometry(1.88, 0.045, 0.28));
  const wingBlade = new THREE.Mesh(wingBladeGeo, carbonMaterial);
  wingBlade.position.set(0, 0.32, 0.08);
  wingBlade.rotation.x = 0.12;
  wingBlade.castShadow = true;
  wingGroup.add(wingBlade);

  const wingEndplateGeo = track(new THREE.BoxGeometry(0.03, 0.22, 0.36));
  const wingPylonGeo = track(new THREE.BoxGeometry(0.04, 0.38, 0.16));
  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(wingEndplateGeo, accentPaintMaterial);
    endplate.position.set(side * 0.94, 0.3, 0.09);
    endplate.castShadow = true;
    wingGroup.add(endplate);

    const pylon = new THREE.Mesh(wingPylonGeo, carbonMaterial);
    pylon.position.set(side * 0.48, 0.12, 0);
    pylon.rotation.x = -0.18;
    wingGroup.add(pylon);
  }

  // Side Mirrors (individually detachable on hard side wall slaps)
  const mirrorHousingGeo = track(new THREE.BoxGeometry(0.18, 0.09, 0.12));
  const mirrorLeft = new THREE.Mesh(mirrorHousingGeo, accentPaintMaterial);
  mirrorLeft.position.set(-0.88, 0.64, -0.58);
  mirrorLeft.rotation.y = 0.18;
  chassisTiltGroup.add(mirrorLeft);

  const mirrorRight = new THREE.Mesh(mirrorHousingGeo, accentPaintMaterial);
  mirrorRight.position.set(0.88, 0.64, -0.58);
  mirrorRight.rotation.y = -0.18;
  chassisTiltGroup.add(mirrorRight);

  // --- 7. Front Grille, LED Headlight Blades & Full-Width Signal Vermilion Tail Bar ---
  const grilleGeo = track(new THREE.BoxGeometry(1.18, 0.22, 0.06));
  const grille = new THREE.Mesh(grilleGeo, interiorMatteMaterial);
  grille.position.set(0, 0.19, -2.19);
  chassisTiltGroup.add(grille);

  const headlightGeo = track(new THREE.BoxGeometry(0.42, 0.055, 0.1));
  const hlLeft = new THREE.Mesh(headlightGeo, headlightLeftMaterial);
  hlLeft.position.set(-0.64, 0.34, -2.14);
  hlLeft.rotation.y = 0.22;
  hlLeft.rotation.z = 0.06;
  chassisTiltGroup.add(hlLeft);

  const hlRight = new THREE.Mesh(headlightGeo, headlightRightMaterial);
  hlRight.position.set(0.64, 0.34, -2.14);
  hlRight.rotation.y = -0.22;
  hlRight.rotation.z = -0.06;
  chassisTiltGroup.add(hlRight);

  // Soft additive road headlight beam cones (individually disabled when headlights break!)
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
  const beamGeo = track(new THREE.PlaneGeometry(3.2, 10.5));
  beamGeo.rotateX(-Math.PI / 2);
  const beamLeft = new THREE.Mesh(beamGeo, beamLeftMat);
  beamLeft.position.set(-0.74, -0.04, -7.25);
  beamLeft.renderOrder = 2;
  chassisTiltGroup.add(beamLeft);

  const beamRight = new THREE.Mesh(beamGeo, beamRightMat);
  beamRight.position.set(0.74, -0.04, -7.25);
  beamRight.renderOrder = 2;
  chassisTiltGroup.add(beamRight);

  // Real dynamic headlight SpotLight throwing forward onto tarmac, props & barriers at Dusk/Night (GPU Medium/High)
  const headlightSpot = new THREE.SpotLight(0xdceeff, 0, 52, Math.PI * 0.24, 0.55, 1.35);
  headlightSpot.position.set(0, 0.42, -2.08);
  headlightSpot.castShadow = false;
  const headlightSpotTarget = new THREE.Object3D();
  headlightSpotTarget.position.set(0, -0.3, -24);
  chassisTiltGroup.add(headlightSpot);
  chassisTiltGroup.add(headlightSpotTarget);
  headlightSpot.target = headlightSpotTarget;

  // Smoked rear light housing + full-width Signal Vermilion brake bar + twin outer LED wing blades
  const rearHousingGeo = track(new THREE.BoxGeometry(1.68, 0.16, 0.06));
  const rearHousing = new THREE.Mesh(rearHousingGeo, interiorMatteMaterial);
  rearHousing.position.set(0, 0.43, 2.16);
  chassisTiltGroup.add(rearHousing);

  const tailBarGeo = track(new THREE.BoxGeometry(1.6, 0.048, 0.07));
  const tailBar = new THREE.Mesh(tailBarGeo, brakeLightMaterial);
  tailBar.position.set(0, 0.45, 2.17);
  chassisTiltGroup.add(tailBar);

  const tailWingGeo = track(new THREE.BoxGeometry(0.28, 0.045, 0.072));
  for (const sx of [-0.66, 0.66]) {
    const tailWing = new THREE.Mesh(tailWingGeo, brakeLightMaterial);
    tailWing.position.set(sx, 0.39, 2.17);
    chassisTiltGroup.add(tailWing);
  }

  const revLightGeo = track(new THREE.BoxGeometry(0.32, 0.032, 0.07));
  const revLight = new THREE.Mesh(revLightGeo, reverseLightMaterial);
  revLight.position.set(0, 0.38, 2.17);
  chassisTiltGroup.add(revLight);

  // Crisp APEX-01 rear motorsport plate mounted flush on rear fascia
  const plateTex = track(createNumberPlateTexture());
  const plateMat = track(
    new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.35,
      metalness: 0.2,
    })
  );
  const plateMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.14, 0.028)), plateMat);
  plateMesh.position.set(0, 0.26, 2.21);
  chassisTiltGroup.add(plateMesh);

  // Dynamic rear asphalt crimson taillight / brake glow bloom
  const rearGlowTex = track(createRearGlowTexture());
  const rearGlowMat = track(
    new THREE.MeshBasicMaterial({
      map: rearGlowTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const rearGlowGeo = track(new THREE.PlaneGeometry(3.4, 3.2));
  rearGlowGeo.rotateX(-Math.PI / 2);
  const rearGlowMesh = new THREE.Mesh(rearGlowGeo, rearGlowMat);
  rearGlowMesh.position.set(0, -0.05, 3.1);
  rearGlowMesh.renderOrder = 2;
  chassisTiltGroup.add(rearGlowMesh);

  // --- 8. Four Articulated Multi-Spoke Wheels with Brake Discs & Vermilion Calipers ---
  const wheelRadius = spec.wheelRadiusM;
  const tyreWidth = 0.28;

  const tyreGeo = track(new THREE.CylinderGeometry(wheelRadius, wheelRadius, tyreWidth, 24));
  tyreGeo.rotateZ(Math.PI / 2);

  const sidewallLipGeo = track(new THREE.TorusGeometry(wheelRadius * 0.72, 0.025, 8, 24));
  sidewallLipGeo.rotateY(Math.PI / 2);

  const hubGeo = track(new THREE.CylinderGeometry(wheelRadius * 0.66, wheelRadius * 0.68, tyreWidth * 0.72, 18));
  hubGeo.rotateZ(Math.PI / 2);

  const spokeGeo = track(new THREE.BoxGeometry(0.035, wheelRadius * 1.24, 0.055));
  const rotorGeo = track(new THREE.CylinderGeometry(wheelRadius * 0.56, wheelRadius * 0.56, 0.04, 18));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.08, 0.16, 0.11));

  const buildWheelAssembly = (isLeft: boolean) => {
    const steerGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);

    const tyre = new THREE.Mesh(tyreGeo, tyreMaterial);
    tyre.castShadow = true;
    tyre.receiveShadow = true;
    spinGroup.add(tyre);

    const hub = new THREE.Mesh(hubGeo, interiorMatteMaterial);
    spinGroup.add(hub);

    const lip = new THREE.Mesh(sidewallLipGeo, rimMaterial);
    lip.position.x = isLeft ? -tyreWidth * 0.42 : tyreWidth * 0.42;
    spinGroup.add(lip);

    // 6-spoke motorsport forged alloy pattern
    const spokeX = isLeft ? -tyreWidth * 0.38 : tyreWidth * 0.38;
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMaterial);
      spoke.position.x = spokeX;
      spoke.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(spoke);
    }

    // Brake rotor spins with wheel
    const rotor = new THREE.Mesh(rotorGeo, rotorMaterial);
    rotor.position.x = isLeft ? -tyreWidth * 0.12 : tyreWidth * 0.12;
    spinGroup.add(rotor);

    // Non-spinning brake caliper attached to steering knuckle
    const caliper = new THREE.Mesh(caliperGeo, caliperMaterial);
    caliper.position.set(isLeft ? -tyreWidth * 0.16 : tyreWidth * 0.16, 0.05, 0.12);
    steerGroup.add(caliper);

    return { steer: steerGroup, spin: spinGroup };
  };

  const halfTrack = spec.trackWidthM * 0.5 + 0.04;
  const restY = -0.24;

  const flAsm = buildWheelAssembly(true);
  flAsm.steer.position.set(-halfTrack, restY, -halfBase);
  root.add(flAsm.steer);

  const frAsm = buildWheelAssembly(false);
  frAsm.steer.position.set(halfTrack, restY, -halfBase);
  root.add(frAsm.steer);

  const rlAsm = buildWheelAssembly(true);
  rlAsm.steer.position.set(-halfTrack - 0.02, restY, halfBase);
  root.add(rlAsm.steer);

  const rrAsm = buildWheelAssembly(false);
  rrAsm.steer.position.set(halfTrack + 0.02, restY, halfBase);
  root.add(rrAsm.steer);

  // --- 9. Soft Radial Contact Shadow Plane ---
  const shadowTex = track(createRadialShadowTexture());
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const shadowGeo = track(new THREE.PlaneGeometry(3.1, 5.4));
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

  // Second-order coilover spring physics for expressive body lean & rapid counter-lean snap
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

  // Dynamic Day/Dusk/Night lighting & quality LOD state
  let headlightBaseEmissive = 2.6;
  let headlightBaseBeamOpacity = 0.68;
  let headlightBaseSpotIntensity = 14.0;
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
    wingBlade.castShadow = cast;
  };

  const applyChassisMeshDeformation = (dmg: VehicleTelemetry['damage']) => {
    const arr = lowerPosAttr.array as Float32Array;
    const count = lowerPosAttr.count;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      let x = lowerBasePositions[idx];
      let y = lowerBasePositions[idx + 1];
      let z = lowerBasePositions[idx + 2];

      // Deterministic ripple grain so crumples look like real bent sheet metal instead of uniform scaling
      const grain = Math.sin(x * 11.3 + z * 7.7) * 0.5 + 0.5;

      // Front crumple zone (z < -1.18)
      if (dmg.front > 0.02 && z < -1.18) {
        const w = THREE.MathUtils.clamp((-1.18 - z) / 1.05, 0, 1) * dmg.front;
        z += w * (0.26 + grain * 0.08);
        y += w * (y > 0.32 ? 0.095 * grain : -0.035);
        x *= 1 - w * 0.08;
      }

      // Rear crumple zone (z > 1.18)
      if (dmg.rear > 0.02 && z > 1.18) {
        const w = THREE.MathUtils.clamp((z - 1.18) / 1.0, 0, 1) * dmg.rear;
        z -= w * (0.24 + grain * 0.07);
        y += w * (y > 0.34 ? 0.075 * grain : -0.025);
        x *= 1 - w * 0.07;
      }

      // Left door/fender dent (x < -0.52)
      if (dmg.left > 0.02 && x < -0.52) {
        const w = THREE.MathUtils.clamp((-0.52 - x) / 0.42, 0, 1) * dmg.left;
        x += w * (0.14 + grain * 0.06);
        y += w * (grain - 0.5) * 0.04;
      }

      // Right door/fender dent (x > 0.52)
      if (dmg.right > 0.02 && x > 0.52) {
        const w = THREE.MathUtils.clamp((x - 0.52) / 0.42, 0, 1) * dmg.right;
        x -= w * (0.14 + grain * 0.06);
        y += w * (grain - 0.5) * 0.04;
      }

      arr[idx] = x;
      arr[idx + 1] = y;
      arr[idx + 2] = z;
    }
    lowerPosAttr.needsUpdate = true;
    lowerGeo.computeVertexNormals();

    // Scuff paint gloss slightly as car accumulates battle scars
    paintMaterial.roughness = 0.24 + dmg.overall * 0.2;
    paintMaterial.clearcoat = Math.max(0.35, 1.0 - dmg.overall * 0.6);

    // Bend or detach aero parts & mirrors
    frontSplitterGroup.visible = !dmg.splitterDetached;
    frontSplitterGroup.position.set(0, -dmg.front * 0.045, dmg.front * 0.16);
    frontSplitterGroup.rotation.set(dmg.front * 0.14, 0, (dmg.left - dmg.right) * 0.09);

    hoodVent.position.set(0, 0.505 + dmg.front * 0.075, -1.26 + dmg.front * 0.08);
    hoodVent.rotation.set(-0.075 + dmg.front * 0.22, 0, (dmg.right - dmg.left) * 0.08);

    wingGroup.visible = !dmg.wingDetached;
    wingGroup.rotation.set(-dmg.rear * 0.22, (dmg.right - dmg.left) * 0.12, dmg.rear * 0.19);
    wingGroup.position.set(0, 0.62 - dmg.rear * 0.04, 1.98 - dmg.rear * 0.1);

    skirtLeftGroup.position.set(dmg.left * 0.075, -dmg.left * 0.015, 0);
    skirtLeftGroup.rotation.z = dmg.left * 0.14;
    skirtRightGroup.position.set(-dmg.right * 0.075, -dmg.right * 0.015, 0);
    skirtRightGroup.rotation.z = -dmg.right * 0.14;

    mirrorLeft.visible = !dmg.mirrorLeftDetached;
    mirrorRight.visible = !dmg.mirrorRightDetached;
  };

  const updateVisuals = (telemetry: VehicleTelemetry, dt: number) => {
    const safeDt = Math.min(dt, 0.05);
    flickerClock += safeDt;

    const dmg = telemetry.damage;
    if (dmg && dmg.impactCount !== lastDamageImpactCount) {
      lastDamageImpactCount = dmg.impactCount;
      applyChassisMeshDeformation(dmg);
    }

    // Dynamic headlight & road beam response (with electrical flicker / blackout when damaged!)
    const flickerPulse = Math.sin(flickerClock * 42) > 0.35 ? 1 : 0.08;
    const rightFlicker = Math.sin(flickerClock * 35 + 1.4) > 0.2 ? 1 : 0.12;
    let leftBeamFactor = 1;
    let rightBeamFactor = 1;
    if (dmg) {
      leftBeamFactor = dmg.headlightLeftBroken ? 0 : dmg.front > 0.24 ? flickerPulse : 1;
      rightBeamFactor = dmg.headlightRightBroken ? 0 : dmg.front > 0.28 ? rightFlicker : 1;
    }
    headlightLeftMaterial.emissiveIntensity = headlightBaseEmissive * leftBeamFactor;
    headlightRightMaterial.emissiveIntensity = headlightBaseEmissive * rightBeamFactor;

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
    const baseBrakeGlow = braking ? 5.6 : 1.5;
    const tailFactor = dmg && dmg.taillightDamaged ? 0.25 + 0.75 * flickerPulse : 1;
    brakeLightMaterial.emissiveIntensity = baseBrakeGlow * tailFactor;
    rearGlowMat.opacity = Math.min(0.95, (braking ? 0.74 : 0.34) * rearGlowTimeScale * tailFactor);
    rearGlowMesh.visible = rearGlowMat.opacity > 0.03;
    reverseLightMaterial.emissiveIntensity = telemetry.gear === -1 ? 3.5 : 0.0;

    // Glowing heated brake rotors under hard braking at speed
    const heatInput =
      telemetry.brake > 0.18 && telemetry.speedKmh > 22
        ? telemetry.brake * Math.min(1, telemetry.speedKmh / 90) * 2.4
        : -0.55;
    rotorHeat = THREE.MathUtils.clamp(rotorHeat + heatInput * safeDt, 0, 1);
    rotorMaterial.emissiveIntensity = rotorHeat * rotorHeat * 2.6;

    // Dynamic twin exhaust backfire flames on shift cuts, downshift blips, clutch kicks & high-RPM lift-off!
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
    for (let i = 0; i < exhaustFlameGroups.length; i++) {
      const fg = exhaustFlameGroups[i];
      fg.visible = flameActive;
      if (flameActive) {
        const pulse = 0.65 + 0.55 * Math.abs(Math.sin(flickerClock * 68 + i * 2.1));
        const lenScale = pulse * (0.7 + (backfireTimer / 0.18) * 0.75);
        fg.scale.set(0.85 + pulse * 0.35, 0.85 + pulse * 0.35, lenScale);
        fg.rotation.z = flickerClock * 18 + i;
      }
    }

    // Crisp motorsport squat under acceleration & dive under braking (tight coilover range)
    const targetPitch = THREE.MathUtils.clamp(
      telemetry.longitudinalG * 0.024 + (telemetry.clutchKickActive ? 0.016 : 0),
      -0.032,
      0.032
    );

    // Expressive athletic body roll into turns combining lateral G, active drift slip, and steering weight shift
    const speedFactor = THREE.MathUtils.clamp(telemetry.speedKmh / 30, 0, 1);
    const slipContribution = THREE.MathUtils.clamp(telemetry.slipAngleDeg / 38, -1, 1) * 0.048;
    const steerContribution = telemetry.steerInput * 0.042 * speedFactor;
    const latGContribution = telemetry.lateralG * 0.038;
    const targetRoll = THREE.MathUtils.clamp(
      latGContribution + steerContribution - slipContribution * 0.5,
      -0.095,
      0.095
    );

    // Boost roll spring stiffness 2.5x when reversing lean direction / counter-steering for crisp counter-lean snap!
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
    // Lowered coilover squat pulls bodywork down over the tyres during body roll so arches stay flush
    chassisTiltGroup.position.y = baseBodyY - Math.abs(visualRoll) * 0.34;

    // Articulated suspension travel, steering knuckles, and wheel spin (stiff drift coilover travel)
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
    root,
    chassisTiltGroup,
    wheelPivots,
    brakeLightMaterial,
    reverseLightMaterial,
    contactShadow,
    applyLightingPreset,
    applyQualityLod,
    updateVisuals,
    dispose,
  };
}
