export type GameScreenState =
  | 'intro_loading'
  | 'intro_prompt'
  | 'intro_playing'
  | 'title'
  | 'playing'
  | 'paused'
  | 'gameover';

export type TransmissionMode = 'auto' | 'manual';

export type CameraMode = 'drift' | 'chase' | 'hood' | 'orbit';

export type SpeedUnit = 'kmh' | 'mph';

export type SpawnZone = 'arena' | 'circuit';

export type TimeOfDay = 'day' | 'dusk' | 'night';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type RendererBackend = 'webgpu' | 'webgl2';

export type CarModelId = 'r34' | 'rx7' | 's15';

export type TrackId =
  | 'free_roam'
  | 'city_night'
  | 'mountain_pass'
  | 'docks'
  | 'desert'
  | 'snow';

export type SessionMode = 'free_roam' | 'drift' | 'time_trial';

export interface CarPhysicsSpec {
  id: string;
  name: string;
  classLabel: 'Street' | 'Sport' | 'Drift Pro' | 'Apex GT';
  massKg: number;
  wheelbaseM: number;
  trackWidthM: number;
  cgHeightM: number;
  wheelRadiusM: number;
  suspensionRestM: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  maxSteerRad: number;
  maxEngineTorqueNm: number;
  maxRpm: number;
  idleRpm: number;
  redlineRpm: number;
  gearRatios: number[];
  finalDrive: number;
  brakeForceN: number;
  handbrakeRearGripScale: number;
  frontGripPeak: number;
  rearGripPeak: number;
  driftSlipBias: number;
  topSpeedKmh: number;
  dragCoeff: number;
  downforceCoeff: number;
}

export interface DrivingSettings {
  countersteerAssist: boolean;
  transmission: TransmissionMode;
  cameraMode: CameraMode;
  speedUnit: SpeedUnit;
  steerSensitivity: number;
  audioMuted?: boolean;
  timeOfDay: TimeOfDay;
  graphicsQuality: GraphicsQuality;
  bloomEnabled: boolean;
  motionBlurEnabled: boolean;
  musicEnabled: boolean;
  masterVolume: number;
  engineVolume: number;
  sfxVolume: number;
  musicVolume: number;
  carModel: CarModelId;
  trackId: TrackId;
  sessionMode: SessionMode;
  ghostEnabled: boolean;
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  clutchKick: boolean;
  shiftUpJustPressed: boolean;
  shiftDownJustPressed: boolean;
  clutchKickJustPressed: boolean;
  resetJustPressed: boolean;
  cameraJustPressed: boolean;
  pauseJustPressed: boolean;
  assistToggleJustPressed: boolean;
  timeOfDayJustPressed: boolean;
  repairJustPressed: boolean;
  source: 'keyboard' | 'gamepad';
}

export interface WheelTelemetry {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  grounded: boolean;
  compression: number; // 0..1
  steerAngle: number;
  spinAngle: number;
  slipAngleRad: number;
  slipRatio: number;
  normalLoadN: number;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export type DriftFeedbackEvent = 'none' | 'banked' | 'wall_hit';

export interface DriftScoreState {
  isDrifting: boolean;
  currentScore: number;
  totalScore: number;
  bestSingleDrift: number;
  comboMultiplier: number; // 1..5
  comboProgress: number; // 0..1 toward next tier
  driftDurationSec: number;
  graceTimerSec: number;
  slipAngleDeg: number;
  lastEvent: DriftFeedbackEvent;
  lastEventPoints: number;
  lastEventTimerSec: number;
  driftZoneMultiplier: number;
  activeZoneTag: 'none' | 'clipping' | 'underpass' | 'airtime';
  bonusCalloutText: string;
  bonusCalloutTimerSec: number;
}

export interface CarDamageState {
  front: number; // 0..1
  rear: number; // 0..1
  left: number; // 0..1
  right: number; // 0..1
  overall: number; // 0..1
  engineHealth: number; // 1..0
  alignmentPull: number; // -1..+1 subtle steering pull from side impact
  headlightLeftBroken: boolean;
  headlightRightBroken: boolean;
  taillightDamaged: boolean;
  wingDetached: boolean;
  splitterDetached: boolean;
  mirrorLeftDetached: boolean;
  mirrorRightDetached: boolean;
  impactCount: number;
  lastHitLocalX: number;
  lastHitLocalZ: number;
  lastHitWorldX: number;
  lastHitWorldY: number;
  lastHitWorldZ: number;
  lastHitStrength: number;
}

export type DestructiblePropKind = 'cone' | 'barrel' | 'tyre_stack' | 'bollard';

export interface DestructiblePropSpec {
  id: number;
  kind: DestructiblePropKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface VehicleTelemetry {
  speedKmh: number;
  speedMps: number;
  rpm: number;
  redlineRpm: number;
  maxRpm: number;
  gear: number; // -1 = R, 0 = N, 1..6
  isShifting: boolean;
  shiftDirection: -1 | 0 | 1;
  revLimiterActive: boolean;
  throttle: number;
  brake: number;
  handbrake: boolean;
  clutchKickActive: boolean;
  steerInput: number;
  assistedSteerRad: number;
  slipAngleDeg: number;
  yawRateRad: number;
  lateralG: number;
  longitudinalG: number;
  posX: number;
  posY: number;
  posZ: number;
  velX: number;
  velZ: number;
  headingRad: number;
  isCounterSteering: boolean;
  isAirborne: boolean;
  wallImpactStrength: number;
  inputSource: 'keyboard' | 'gamepad';
  activeZone: SpawnZone;
  trackId: TrackId;
  sessionMode: SessionMode;
  lapCount: number;
  currentLapSec: number;
  lastLapSec: number | null;
  bestLapSec: number | null;
  checkpointIndex: number;
  totalCheckpoints: number;
  ghostDeltaSec: number | null;
  ghostActive: boolean;
  ghostIsPar: boolean;
  ghostPosX: number | null;
  ghostPosZ: number | null;
  ghostHeadingRad: number;
  drift: DriftScoreState;
  damage: CarDamageState;
  repairProgress: number; // 0 = idle, 0.01..1 = active animated repair sweep
  propsSmashed: number;
  wheels: WheelTelemetry[];
}

export interface MinimapSegment {
  points: Array<[number, number]>;
  closed?: boolean;
  kind: 'boundary' | 'lane' | 'clipping_zone' | 'circuit_road';
}

export interface UnderpassZone {
  x: number;
  z: number;
  rotY: number;
  halfWidth: number;
  halfDepth: number;
  label: string;
}

export interface RampMapMarker {
  x: number;
  z: number;
  width: number;
  length: number;
  rotY: number;
}

export interface ArenaMapData {
  radiusM: number;
  segments: MinimapSegment[];
  clippingZones: Array<{ x: number; z: number; radius: number; label: string }>;
  underpassZones: UnderpassZone[];
  ramps: RampMapMarker[];
  checkpoints?: Array<{ index: number; x: number; z: number; isStartFinish: boolean }>;
}

export interface AssetLedgerEntry {
  asset: string;
  category: '3D Model' | 'Texture' | 'Physics / Engine' | 'Audio' | 'Typography' | 'UI Icons';
  source: string;
  licence: string;
  phase: number;
}
