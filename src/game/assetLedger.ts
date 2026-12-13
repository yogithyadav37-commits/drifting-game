import type { AssetLedgerEntry } from './types';

export const ASSET_LEDGER: AssetLedgerEntry[] = [
  {
    asset: 'Kuroda RS-7 Hero Drift Coupe (14-part procedural sculpted mesh, interior, glass, wheels, calipers)',
    category: '3D Model',
    source: 'Original in-project Three.js procedural geometry (carBuilder)',
    licence: 'CC0 / Project Original',
    phase: 1,
  },
  {
    asset: 'Proving Ground Pad 01 & Connected ~1.35 km Outer Drift Circuit (26m asphalt loop, North/South open portals, 3D red/white apex kerbs, corner chevron boards, 10 clipping arcs, 6 steel jump ramps, 5 elevated 40ft drift-under shipping containers, barriers, start/finish gantries, 18 floodlight masts)',
    category: '3D Model',
    source: 'Original in-project Three.js procedural geometry (arenaBuilder + circuitGeometry)',
    licence: 'CC0 / Project Original',
    phase: 1,
  },
  {
    asset: 'Weathered Asphalt Albedo, Micro-Relief Bump, Checkered Start Line, Corner Chevron Boards, Ramp Launch Chevrons, Corrugated Shipping Container Stencils, Persistent Rubber Skid Marks & Radial Contact Shadow Maps',
    category: 'Texture',
    source: 'Procedural HTML5 Canvas2D CanvasTexture & Three.js InstancedMesh generated at runtime',
    licence: 'CC0 / Project Original',
    phase: 1,
  },
  {
    asset: 'Procedural RPM Engine Synthesizer, Turbo Spool/Blow-Off Chirp, Slip-Driven Tyre Screech & Wall Impact Audio',
    category: 'Audio',
    source: 'Original Web Audio API procedural synthesis (audioEngine)',
    licence: 'CC0 / Project Original',
    phase: 1,
  },
  {
    asset: 'Studio HDR Environment Reflection Map (RoomEnvironment PMREM)',
    category: 'Texture',
    source: 'Three.js addons RoomEnvironment',
    licence: 'MIT License (Three.js)',
    phase: 1,
  },
  {
    asset: 'Three.js 3D Rendering Engine',
    category: 'Physics / Engine',
    source: 'npm: three',
    licence: 'MIT License',
    phase: 1,
  },
  {
    asset: 'Rapier 3D Rigid-Body & Raycast Physics Engine',
    category: 'Physics / Engine',
    source: 'npm: @dimforge/rapier3d-compat',
    licence: 'Apache-2.0 License',
    phase: 1,
  },
  {
    asset: 'Chakra Petch, Inter & JetBrains Mono Typography',
    category: 'Typography',
    source: 'Google Fonts CDN',
    licence: 'SIL Open Font License 1.1',
    phase: 1,
  },
  {
    asset: 'Motorsport HUD & Pause Controls Icons',
    category: 'UI Icons',
    source: 'Custom inline SVG + npm: lucide-react',
    licence: 'CC0 (inline SVG) / ISC License (Lucide)',
    phase: 1,
  },
];
