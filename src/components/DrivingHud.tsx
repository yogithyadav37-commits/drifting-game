import {
  Camera,
  Ghost,
  MapPin,
  Moon,
  Pause,
  RotateCcw,
  Sliders,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { TIME_OF_DAY_PRESETS } from '../game/graphicsPresets';
import { TRACK_CATALOG } from '../game/trackCatalog';
import type { ArenaMapData, DrivingSettings, SpawnZone, VehicleTelemetry } from '../game/types';

interface DrivingHudProps {
  telemetry: VehicleTelemetry;
  settings: DrivingSettings;
  mapData: ArenaMapData | null;
  onPause: () => void;
  onReset: () => void;
  onRepair?: () => void;
  onCycleCamera: () => void;
  onCycleTimeOfDay: () => void;
  onToggleAssist: () => void;
  onTeleportZone: (zone: SpawnZone) => void;
  onToggleGhost?: () => void;
  onToggleMute: () => void;
}

function formatGear(gear: number): string {
  if (gear === -1) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

function formatLapTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${mins}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export function DrivingHud({
  telemetry,
  settings,
  mapData,
  onPause,
  onReset,
  onRepair,
  onCycleCamera,
  onCycleTimeOfDay,
  onToggleAssist,
  onTeleportZone,
  onToggleGhost,
  onToggleMute,
}: DrivingHudProps) {
  const displaySpeed =
    settings.speedUnit === 'mph'
      ? Math.round(telemetry.speedKmh * 0.621371)
      : Math.round(telemetry.speedKmh);
  const unitLabel = settings.speedUnit === 'mph' ? 'MPH' : 'KM/H';

  const rpmRatio = Math.min(1, Math.max(0, telemetry.rpm / telemetry.maxRpm));
  const isRedline = telemetry.rpm >= telemetry.redlineRpm;

  const radius = 64;
  const cx = 82;
  const cy = 82;
  const startAngleDeg = 140;
  const sweepDeg = 225;
  const circumference = 2 * Math.PI * radius;
  const arcLen = (sweepDeg / 360) * circumference;
  const filledLen = arcLen * rpmRatio;
  const redlineStartRatio = telemetry.redlineRpm / telemetry.maxRpm;
  const redlineLen = arcLen * (1 - redlineStartRatio);

  const { drift } = telemetry;
  const absSlip = Math.round(Math.abs(drift.slipAngleDeg));
  const signedSlipClamped = Math.max(-65, Math.min(65, drift.slipAngleDeg));
  const showBonusCallout = drift.bonusCalloutTimerSec > 0 && drift.bonusCalloutText.length > 0;
  const showDriftBanner =
    drift.isDrifting || drift.lastEvent !== 'none' || drift.currentScore > 0 || showBonusCallout;

  // 8-segment motorsport shift light thresholds (54% .. 92% max RPM)
  const shiftLedColors = [
    '#22C55E',
    '#22C55E',
    '#22C55E',
    '#F59E0B',
    '#F59E0B',
    '#FF3B30',
    '#FF3B30',
    '#FF3B30',
  ];
  const steerPct = Math.round(Math.min(1, Math.abs(telemetry.steerInput)) * 50);
  const steerLeftOffset = telemetry.steerInput < 0 ? 50 - steerPct : 50;
  const styleCallout =
    telemetry.isAirborne
      ? 'BIG AIR'
      : absSlip >= 40
        ? 'DEEP ANGLE'
        : absSlip >= 22
          ? 'CLEAN SLIDE'
          : '';

  // Expanded minimap covering both Outer Drift Circuit (~245m radius) and Central Arena
  const mapSize = 148;
  const mapScale = (mapSize - 18) / ((mapData?.radiusM ?? 245) * 2);
  const toMapX = (wx: number) => mapSize / 2 + wx * mapScale;
  const toMapY = (wz: number) => mapSize / 2 + wz * mapScale;
  const carHeadingDeg = (telemetry.headingRad * 180) / Math.PI;
  const ghostHeadingDeg = (telemetry.ghostHeadingRad * 180) / Math.PI;
  const nextZone: SpawnZone = telemetry.activeZone === 'circuit' ? 'arena' : 'circuit';
  const activeTrackDef = TRACK_CATALOG[telemetry.trackId] ?? TRACK_CATALOG.free_roam;
  const isThemedCircuit = telemetry.trackId !== 'free_roam';
  const isTimeTrial = telemetry.sessionMode === 'time_trial' && isThemedCircuit;
  const { damage } = telemetry;
  const repairProgress = telemetry.repairProgress ?? 0;
  const isRepairing = repairProgress > 0.005;
  const repairPct = Math.min(100, Math.round(repairProgress * 100));
  const integrityPct = Math.max(0, Math.round((1 - damage.overall) * 100));
  const showDamageCard = damage.overall > 0.01 || telemetry.propsSmashed > 0 || isRepairing;
  const zoneColor = (val: number) =>
    val > 0.65 ? '#FF3B30' : val > 0.25 ? '#FF9F0A' : 'rgba(242,244,248,0.22)';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Expanded Arena + Outer Circuit Minimap + Session Drift & Lap Totals */}
        <div className="flex items-start gap-3">
          <div
            className="bg-[#0A0B0E]/82 border border-white/12 p-1.5 relative"
            aria-label="Proving ground and outer circuit minimap"
          >
            <svg width={mapSize} height={mapSize} viewBox={`0 0 ${mapSize} ${mapSize}`}>
              {mapData?.segments.map((seg, idx) => {
                const d =
                  seg.points
                    .map(([x, z], i) => `${i === 0 ? 'M' : 'L'}${toMapX(x).toFixed(1)},${toMapY(z).toFixed(1)}`)
                    .join(' ') + (seg.closed ? ' Z' : '');
                if (seg.kind === 'circuit_road') {
                  return (
                    <path
                      key={idx}
                      d={d}
                      fill="none"
                      stroke="rgba(226,232,240,0.44)"
                      strokeWidth={6.5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  );
                }
                return (
                  <path
                    key={idx}
                    d={d}
                    fill={seg.kind === 'boundary' ? 'rgba(26,30,38,0.72)' : 'none'}
                    stroke={seg.kind === 'boundary' ? 'rgba(242,244,248,0.52)' : 'rgba(126,135,150,0.4)'}
                    strokeWidth={seg.kind === 'boundary' ? 1.4 : 0.9}
                  />
                );
              })}

              {/* Clipping zones */}
              {mapData?.clippingZones.map((z) => (
                <circle
                  key={z.label}
                  cx={toMapX(z.x)}
                  cy={toMapY(z.z)}
                  r={Math.max(2.6, z.radius * mapScale)}
                  fill="rgba(255,59,48,0.22)"
                  stroke="#FF3B30"
                  strokeWidth="0.9"
                  strokeOpacity="0.75"
                />
              ))}

              {/* Stunt Jump Ramps */}
              {mapData?.ramps.map((r, idx) => (
                <g
                  key={`ramp-${idx}`}
                  transform={`translate(${toMapX(r.x).toFixed(1)}, ${toMapY(r.z).toFixed(1)}) rotate(${((-r.rotY * 180) / Math.PI).toFixed(1)})`}
                >
                  <rect
                    x={-Math.max(1.8, (r.width * mapScale) * 0.5)}
                    y={-Math.max(2.4, (r.length * mapScale) * 0.5)}
                    width={Math.max(3.6, r.width * mapScale)}
                    height={Math.max(4.8, r.length * mapScale)}
                    fill="rgba(255,59,48,0.65)"
                    stroke="#F2F4F8"
                    strokeWidth="0.6"
                  />
                </g>
              ))}

              {/* Drift-Under Containers */}
              {mapData?.underpassZones.map((u) => (
                <g
                  key={u.label}
                  transform={`translate(${toMapX(u.x).toFixed(1)}, ${toMapY(u.z).toFixed(1)}) rotate(${((-u.rotY * 180) / Math.PI).toFixed(1)})`}
                >
                  <rect
                    x={-Math.max(2.2, u.halfWidth * mapScale)}
                    y={-Math.max(1.4, u.halfDepth * mapScale * 0.7)}
                    width={Math.max(4.4, u.halfWidth * 2 * mapScale)}
                    height={Math.max(2.8, u.halfDepth * 1.4 * mapScale)}
                    fill="rgba(242,244,248,0.32)"
                    stroke="#F2F4F8"
                    strokeWidth="0.8"
                  />
                </g>
              ))}

              {/* Circuit Checkpoints */}
              {mapData?.checkpoints?.map((cp) => {
                const cleared = !cp.isStartFinish && cp.index <= telemetry.checkpointIndex;
                return (
                  <circle
                    key={`cp-${cp.index}`}
                    cx={toMapX(cp.x)}
                    cy={toMapY(cp.z)}
                    r={cp.isStartFinish ? 3.5 : 2.3}
                    fill={cp.isStartFinish ? '#F2F4F8' : cleared ? '#22C55E' : '#38BDF8'}
                    stroke="#0A0B0E"
                    strokeWidth="0.9"
                  />
                );
              })}

              {/* Translucent Cyan Ghost Car Directional Marker */}
              {telemetry.ghostActive &&
                telemetry.ghostPosX !== null &&
                telemetry.ghostPosZ !== null && (
                  <g
                    transform={`translate(${toMapX(telemetry.ghostPosX).toFixed(1)}, ${toMapY(telemetry.ghostPosZ).toFixed(1)}) rotate(${ghostHeadingDeg.toFixed(1)})`}
                  >
                    <polygon
                      points="0,-5 3.6,4 0,2 -3.6,4"
                      fill="#38BDF8"
                      fillOpacity="0.88"
                      stroke="#E0F2FE"
                      strokeWidth="0.75"
                    />
                  </g>
                )}

              {/* Player directional chevron */}
              <g
                transform={`translate(${toMapX(telemetry.posX).toFixed(1)}, ${toMapY(telemetry.posZ).toFixed(1)}) rotate(${carHeadingDeg.toFixed(1)})`}
              >
                <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#FF3B30" stroke="#F2F4F8" strokeWidth="0.9" />
              </g>
            </svg>
            <div
              data-testid="hud-active-zone"
              className="absolute bottom-1 left-1.5 text-[9px] font-mono uppercase tracking-[0.14em] text-[#B8C0CE]"
            >
              {isThemedCircuit
                ? activeTrackDef.shortName
                : telemetry.activeZone === 'circuit'
                  ? 'CIRCUIT'
                  : 'ARENA'}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {isTimeTrial ? (
              <div
                data-testid="hud-timetrial-card"
                className="bg-[#0A0B0E]/86 border border-[#38BDF8]/40 px-3.5 py-2.5 min-w-[168px]"
              >
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em]">
                  <span className="text-[#38BDF8] font-bold">TIME TRIAL</span>
                  <span className="text-[#B8C0CE] tabular-nums">
                    CP {telemetry.checkpointIndex}/{Math.max(1, telemetry.totalCheckpoints)}
                  </span>
                </div>
                <div
                  data-testid="hud-lap-time"
                  className="font-mono font-bold text-2xl text-[#F2F4F8] tabular-nums leading-tight mt-0.5"
                >
                  {formatLapTime(telemetry.currentLapSec)}
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#7E8796] mt-1.5 pt-1.5 border-t border-white/10">
                  <span>{telemetry.ghostIsPar ? 'PAR GHOST' : 'PB GHOST'}</span>
                  <span
                    data-testid="hud-ghost-delta"
                    className={`font-bold tabular-nums ${
                      telemetry.ghostDeltaSec === null
                        ? 'text-[#7E8796]'
                        : telemetry.ghostDeltaSec <= 0
                          ? 'text-[#22C55E]'
                          : 'text-[#FF3B30]'
                    }`}
                  >
                    {telemetry.ghostDeltaSec === null
                      ? '--.-s'
                      : `${telemetry.ghostDeltaSec > 0 ? '+' : ''}${telemetry.ghostDeltaSec.toFixed(2)}s`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#7E8796] mt-1 pt-1 border-t border-white/10">
                  <span>BEST LAP</span>
                  <span className="text-[#F2F4F8] tabular-nums">
                    {telemetry.bestLapSec !== null
                      ? formatLapTime(telemetry.bestLapSec)
                      : `PAR ${formatLapTime(activeTrackDef.parLapSec)}`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#7E8796] mt-1 pt-1 border-t border-white/10">
                  <span>DRIFT PTS</span>
                  <span data-testid="hud-total-score" className="text-[#B8C0CE] tabular-nums">
                    {Math.round(drift.totalScore).toLocaleString()}
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-[#0A0B0E]/82 border border-white/12 px-3.5 py-2.5 min-w-[154px]">
                <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#7E8796]">
                  TOTAL DRIFT
                </div>
                <div
                  data-testid="hud-total-score"
                  className="font-mono font-bold text-xl text-[#F2F4F8] tabular-nums leading-tight mt-0.5"
                >
                  {Math.round(drift.totalScore).toLocaleString()}
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-[#7E8796] mt-1.5 pt-1.5 border-t border-white/10">
                  <span>BEST</span>
                  <span className="text-[#F2F4F8] tabular-nums">
                    {Math.round(drift.bestSingleDrift).toLocaleString()}
                  </span>
                </div>
                {(telemetry.activeZone === 'circuit' || isThemedCircuit) && (
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#7E8796] mt-1 pt-1 border-t border-white/10">
                    <span>
                      LAP {telemetry.lapCount + 1}
                      {isThemedCircuit ? ` · CP ${telemetry.checkpointIndex}/${telemetry.totalCheckpoints}` : ''}
                    </span>
                    <span data-testid="hud-lap-time" className="text-[#FF3B30] tabular-nums">
                      {formatLapTime(telemetry.currentLapSec)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {showDamageCard && (
              <div
                data-testid="hud-damage-card"
                className={`bg-[#0A0B0E]/84 border px-3 py-2 min-w-[152px] pointer-events-auto transition-colors ${
                  isRepairing ? 'border-[#22E6A8]/70' : 'border-white/12'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em]">
                  <span className={isRepairing ? 'text-[#22E6A8]' : 'text-[#7E8796]'}>
                    {isRepairing ? 'REPAIRING' : 'CHASSIS'}
                  </span>
                  <span
                    data-testid="hud-integrity-pct"
                    className={`font-bold tabular-nums ${
                      isRepairing
                        ? 'text-[#22E6A8]'
                        : integrityPct < 60
                          ? 'text-[#FF3B30]'
                          : 'text-[#F2F4F8]'
                    }`}
                  >
                    {isRepairing ? `${repairPct}%` : `${integrityPct}%`}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-white/10 mt-1 overflow-hidden">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${isRepairing ? repairPct : integrityPct}%`,
                      backgroundColor: isRepairing
                        ? '#22E6A8'
                        : integrityPct < 60
                          ? '#FF3B30'
                          : '#F2F4F8',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between mt-1.5 text-[9px] font-mono text-[#7E8796]">
                  <div className="flex items-center gap-1" title="Front / Rear / Left / Right chassis zones">
                    <span
                      className="inline-block w-2 h-2"
                      style={{ backgroundColor: isRepairing ? '#22E6A8' : zoneColor(damage.front) }}
                    />
                    <span
                      className="inline-block w-2 h-2"
                      style={{ backgroundColor: isRepairing ? '#22E6A8' : zoneColor(damage.rear) }}
                    />
                    <span
                      className="inline-block w-2 h-2"
                      style={{ backgroundColor: isRepairing ? '#22E6A8' : zoneColor(damage.left) }}
                    />
                    <span
                      className="inline-block w-2 h-2"
                      style={{ backgroundColor: isRepairing ? '#22E6A8' : zoneColor(damage.right) }}
                    />
                  </div>
                  {telemetry.propsSmashed > 0 && (
                    <span data-testid="hud-props-smashed" className="text-[#B8C0CE] tabular-nums">
                      {telemetry.propsSmashed} HIT
                    </span>
                  )}
                </div>
                {damage.overall > 0.01 && !isRepairing && onRepair && (
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="hud-repair-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRepair();
                    }}
                    className="mt-1.5 w-full py-1 bg-[#1B2028] hover:bg-[#22E6A8] hover:text-[#0A0B0E] border border-white/15 flex items-center justify-center gap-1 text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#F2F4F8] transition-colors cursor-pointer"
                  >
                    <Wrench className="w-3 h-3" />
                    <span>[F] REPAIR</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Top-Center: Dynamic Drift Angle Arc Gauge, Unbanked Score, Combo, Repair & Smash Callouts */}
        <div className="flex flex-col items-center gap-2 min-w-[236px]">
          {isRepairing && (
            <div
              data-testid="hud-repair-banner"
              className="bg-[#0A0B0E]/88 border-t-2 border-[#22E6A8] px-4 py-2 min-w-[236px]"
            >
              <div className="flex items-center justify-between gap-3 text-[10px] font-mono font-bold uppercase tracking-[0.16em]">
                <span className="flex items-center gap-1.5 text-[#22E6A8]">
                  <Wrench className="w-3 h-3" />
                  <span>PIT REPAIR SCAN</span>
                </span>
                <span className="text-[#F2F4F8] tabular-nums">{repairPct}%</span>
              </div>
              <div className="w-full h-1.5 bg-white/12 mt-1.5 overflow-hidden">
                <div
                  className="h-full bg-[#22E6A8] transition-all duration-75"
                  style={{ width: `${repairPct}%` }}
                />
              </div>
            </div>
          )}
          {showDriftBanner && (
            <div className="flex flex-col items-center gap-1.5">
              {drift.isDrifting ? (
                <div className="bg-[#0A0B0E]/86 border-t-2 border-[#FF3B30] px-5 py-2.5 text-center min-w-[236px]">
                  {/* Live Semicircular Drift Angle Arc Gauge (-65° .. 0° .. +65°) */}
                  <div className="flex justify-center -mt-0.5 mb-0.5">
                    <svg width="132" height="24" viewBox="0 0 132 24" aria-hidden="true">
                      <line x1="12" y1="14" x2="120" y2="14" stroke="rgba(242,244,248,0.14)" strokeWidth="3" />
                      <line x1="66" y1="7" x2="66" y2="20" stroke="rgba(242,244,248,0.45)" strokeWidth="1.5" />
                      {Math.abs(signedSlipClamped) > 1 && (
                        <line
                          x1="66"
                          y1="14"
                          x2={66 + (signedSlipClamped / 65) * 54}
                          y2="14"
                          stroke={absSlip >= 22 ? '#FF3B30' : '#F2F4F8'}
                          strokeWidth="4"
                        />
                      )}
                      <circle
                        cx={66 + (signedSlipClamped / 65) * 54}
                        cy="14"
                        r="3"
                        fill="#F2F4F8"
                      />
                    </svg>
                  </div>

                  <div className="flex items-center justify-center gap-2.5">
                    <span
                      data-testid="hud-drift-angle"
                      className="font-mono text-xs uppercase tracking-[0.16em] text-[#B8C0CE] tabular-nums"
                    >
                      {telemetry.isAirborne ? 'AIRTIME' : `${absSlip}° ANGLE`}
                    </span>
                    <span className="px-1.5 py-0.5 bg-[#FF3B30] text-[#0A0B0E] font-mono font-bold text-xs tabular-nums">
                      {drift.comboMultiplier}X
                    </span>
                    {drift.activeZoneTag === 'underpass' ? (
                      <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[#FF3B30]">
                        2.0× UNDERPASS
                      </span>
                    ) : drift.activeZoneTag === 'clipping' ? (
                      <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[#FF3B30]">
                        1.5× ZONE
                      </span>
                    ) : drift.activeZoneTag === 'airtime' ? (
                      <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[#FF3B30]">
                        1.5× JUMP
                      </span>
                    ) : styleCallout ? (
                      <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#F2F4F8]/80">
                        {styleCallout}
                      </span>
                    ) : null}
                  </div>
                  <div
                    data-testid="hud-active-drift"
                    className="font-display font-bold text-3xl text-[#F2F4F8] tabular-nums tracking-wider mt-0.5 hud-text-shadow"
                  >
                    +{Math.round(drift.currentScore).toLocaleString()}
                  </div>
                  <div className="w-full h-1 bg-white/12 mt-1.5 overflow-hidden">
                    <div
                      className="h-full bg-[#FF3B30]"
                      style={{ width: `${Math.round(drift.comboProgress * 100)}%` }}
                    />
                  </div>
                </div>
              ) : drift.lastEvent === 'banked' ? (
                <div className="bg-[#0A0B0E]/86 border border-white/15 px-5 py-2 text-center">
                  <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-[#7E8796]">
                    DRIFT BANKED
                  </div>
                  <div className="font-display font-bold text-2xl text-[#F2F4F8] tabular-nums">
                    +{drift.lastEventPoints.toLocaleString()}
                  </div>
                </div>
              ) : drift.lastEvent === 'wall_hit' ? (
                <div className="bg-[#0A0B0E]/90 border border-[#FF3B30] px-5 py-2 text-center">
                  <div className="font-mono text-[11px] font-bold tracking-[0.2em] uppercase text-[#FF3B30]">
                    WALL IMPACT · COMBO RESET
                  </div>
                  {drift.lastEventPoints > 0 && (
                    <div className="font-mono text-xs text-[#7E8796] line-through tabular-nums mt-0.5">
                      {drift.lastEventPoints.toLocaleString()} PTS LOST
                    </div>
                  )}
                </div>
              ) : null}

              {showBonusCallout && (
                <div
                  data-testid="hud-smash-callout"
                  className="bg-[#0A0B0E]/88 border-l-2 border-[#FF3B30] px-3 py-1 font-mono text-[11px] font-bold tracking-[0.16em] uppercase text-[#F2F4F8] tabular-nums"
                >
                  {drift.bonusCalloutText}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: Compact Utility Buttons (Zone/Ghost, Lighting, Audio, Camera, Assist, Reset, Pause) */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {isThemedCircuit ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-ghost-toggle"
              aria-label={settings.ghostEnabled ? 'Hide Time Trial Ghost' : 'Show Time Trial Ghost'}
              title="Toggle Holographic Pace Ghost"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGhost?.();
              }}
              className={`h-9 px-2.5 bg-[#0A0B0E]/86 hover:bg-[#1B2028] border flex items-center gap-1.5 text-[11px] font-mono uppercase cursor-pointer ${
                settings.ghostEnabled
                  ? 'border-[#38BDF8]/80 text-[#F2F4F8]'
                  : 'border-white/12 text-[#7E8796]'
              }`}
            >
              <Ghost className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>GHOST {settings.ghostEnabled ? 'ON' : 'OFF'}</span>
            </button>
          ) : (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-zone-switch"
              aria-label={
                nextZone === 'circuit'
                  ? 'Teleport to Outer Drift Circuit'
                  : 'Return to Central Arena'
              }
              title={
                nextZone === 'circuit'
                  ? 'Jump straight to Outer Drift Circuit'
                  : 'Return to Central Stunt Arena'
              }
              onClick={(e) => {
                e.currentTarget.blur();
                onTeleportZone(nextZone);
              }}
              className="h-9 px-2.5 bg-[#0A0B0E]/86 hover:bg-[#1B2028] border border-[#FF3B30]/75 flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#F2F4F8] cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#FF3B30]" />
              <span>{nextZone === 'circuit' ? 'CIRCUIT' : 'ARENA'}</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-lighting-btn"
            aria-label={`Cycle Lighting (${settings.timeOfDay})`}
            title="Cycle Day / Dusk / Night [N]"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleTimeOfDay();
            }}
            className="h-9 px-2.5 bg-[#0A0B0E]/82 hover:bg-[#1B2028] border border-white/12 flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#F2F4F8] cursor-pointer"
          >
            {settings.timeOfDay === 'day' ? (
              <Sun className="w-3.5 h-3.5 text-[#F59E0B]" />
            ) : settings.timeOfDay === 'night' ? (
              <Moon className="w-3.5 h-3.5 text-[#8AB4F8]" />
            ) : (
              <Sunset className="w-3.5 h-3.5 text-[#FF3B30]" />
            )}
            <span className="hidden sm:inline">{TIME_OF_DAY_PRESETS[settings.timeOfDay].label}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={settings.audioMuted ? 'Unmute Engine Audio' : 'Mute Engine Audio'}
            title={settings.audioMuted ? 'Unmute Audio' : 'Mute Audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 bg-[#0A0B0E]/82 hover:bg-[#1B2028] border border-white/12 flex items-center justify-center text-[#F2F4F8] cursor-pointer"
          >
            {settings.audioMuted ? (
              <VolumeX className="w-4 h-4 text-[#7E8796]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#F2F4F8]" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={`Cycle Camera (${settings.cameraMode})`}
            title="Cycle Camera [C]"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="h-9 px-2.5 bg-[#0A0B0E]/82 hover:bg-[#1B2028] border border-white/12 flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#F2F4F8] cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-[#7E8796]" />
            <span className="hidden sm:inline">{settings.cameraMode}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle Countersteer Assist"
            title="Toggle Countersteer Assist [T]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAssist();
            }}
            className={`h-9 px-2.5 bg-[#0A0B0E]/82 hover:bg-[#1B2028] border flex items-center gap-1.5 text-[11px] font-mono uppercase cursor-pointer ${
              settings.countersteerAssist
                ? 'border-[#FF3B30]/70 text-[#F2F4F8]'
                : 'border-white/12 text-[#7E8796]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-[#FF3B30]" />
            <span className="hidden sm:inline">
              AST {settings.countersteerAssist ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Reset Car Position"
            title="Reset Car [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onReset();
            }}
            className="w-9 h-9 bg-[#0A0B0E]/82 hover:bg-[#1B2028] border border-white/12 flex items-center justify-center text-[#F2F4F8] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game"
            title="Pause [Esc]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 bg-[#0A0B0E]/82 hover:bg-[#1B2028] border border-white/12 flex items-center justify-center text-[#F2F4F8] cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM BAR */}
      <div className="flex items-end justify-between gap-4">
        <div className="hidden sm:flex items-center gap-3 text-[10px] font-mono tracking-[0.16em] uppercase text-[#9AA3B2] hud-text-shadow">
          <span>SPACE HANDBRAKE</span>
          <span>·</span>
          <span>SHIFT CLUTCH KICK</span>
          <span>·</span>
          <span>F REPAIR</span>
          <span>·</span>
          <span>Q/E GEAR ({settings.transmission.toUpperCase()})</span>
          <span>·</span>
          <span>{telemetry.inputSource.toUpperCase()}</span>
        </div>

        {/* Bottom-Right: Precision Motorsport Instrument Cluster */}
        <div className="ml-auto flex flex-col gap-2 bg-[#0A0B0E]/86 border border-white/12 px-4 py-3">
          {/* 8-Segment Motorsport Shift-Light LED Strip */}
          <div className="flex items-center justify-between gap-1" aria-label="RPM Shift Lights">
            {shiftLedColors.map((hex, i) => {
              const threshold = 0.54 + (i / (shiftLedColors.length - 1)) * 0.37;
              const lit = rpmRatio >= threshold;
              return (
                <div
                  key={i}
                  className="h-1.5 flex-1 transition-opacity duration-75"
                  style={{
                    backgroundColor: lit ? hex : 'rgba(242,244,248,0.1)',
                    boxShadow: lit ? `0 0 8px ${hex}` : 'none',
                  }}
                />
              );
            })}
          </div>

          <div className="flex items-end gap-3">
            <div className="flex flex-col items-end justify-between self-stretch py-1 gap-2 min-w-[54px]">
              <div className="flex items-center gap-1 min-h-[18px]">
                {telemetry.handbrake && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#FF3B30] text-[#0A0B0E]">
                    HB
                  </span>
                )}
                {telemetry.clutchKickActive && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#F2F4F8] text-[#0A0B0E]">
                    CLK
                  </span>
                )}
              </div>

              <div className="flex items-end gap-1.5 h-14">
                <div className="flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-2 h-10 bg-white/10 flex flex-col justify-end">
                    <div
                      className="w-full bg-[#FF3B30]"
                      style={{ height: `${Math.round(telemetry.brake * 100)}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-[#7E8796]">BRK</span>
                </div>

                <div className="flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-2 h-10 bg-white/10 flex flex-col justify-end">
                    <div
                      className="w-full bg-[#F2F4F8]"
                      style={{ height: `${Math.round(telemetry.throttle * 100)}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-[#7E8796]">THR</span>
                </div>
              </div>

              {/* Live Steering / Countersteer Trim Indicator */}
              <div className="w-full flex flex-col gap-0.5">
                <div className="relative w-full h-1.5 bg-white/10 overflow-hidden">
                  <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-white/35" />
                  {steerPct > 0 && (
                    <div
                      className="absolute top-0 bottom-0"
                      style={{
                        left: `${steerLeftOffset}%`,
                        width: `${steerPct}%`,
                        backgroundColor: telemetry.isCounterSteering ? '#FF3B30' : '#F2F4F8',
                      }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[8px] font-mono tracking-[0.12em] text-[#7E8796]">
                  <span>STR</span>
                  <span className={telemetry.isCounterSteering ? 'text-[#FF3B30]' : ''}>
                    {telemetry.isCounterSteering ? 'CS' : 'IN'}
                  </span>
                </div>
              </div>
            </div>

            <div className="relative w-[164px] h-[142px] flex items-center justify-center">
              <svg width="164" height="148" viewBox="0 0 164 148" className="overflow-visible">
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke="rgba(242,244,248,0.12)"
                  strokeWidth="8"
                  strokeDasharray={`${arcLen} ${circumference}`}
                  transform={`rotate(${startAngleDeg} ${cx} ${cy})`}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke="rgba(255,59,48,0.35)"
                  strokeWidth="8"
                  strokeDasharray={`${redlineLen} ${circumference}`}
                  strokeDashoffset={-(arcLen - redlineLen)}
                  transform={`rotate(${startAngleDeg} ${cx} ${cy})`}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={isRedline ? '#FF3B30' : '#F2F4F8'}
                  strokeWidth="8"
                  strokeDasharray={`${filledLen} ${circumference}`}
                  transform={`rotate(${startAngleDeg} ${cx} ${cy})`}
                />
                {Array.from({ length: 9 }).map((_, i) => {
                  const angle = ((startAngleDeg + (i / 8.5) * sweepDeg) * Math.PI) / 180;
                  const x1 = cx + Math.cos(angle) * (radius - 10);
                  const y1 = cy + Math.sin(angle) * (radius - 10);
                  const x2 = cx + Math.cos(angle) * (radius - 4);
                  const y2 = cy + Math.sin(angle) * (radius - 4);
                  const hot = i >= 8;
                  return (
                    <line
                      key={i}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={hot ? '#FF3B30' : 'rgba(242,244,248,0.55)'}
                      strokeWidth={hot ? 2 : 1.3}
                    />
                  );
                })}
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center pt-3">
                <div className={`w-10 h-1 mb-1 ${isRedline ? 'bg-[#FF3B30]' : 'bg-white/10'}`} />
                <div
                  data-testid="hud-gear"
                  className="font-display font-bold text-2xl leading-none text-[#FF3B30] tabular-nums"
                >
                  {formatGear(telemetry.gear)}
                </div>
                <div
                  data-testid="hud-speed"
                  className="font-mono font-bold text-3xl leading-none text-[#F2F4F8] tabular-nums mt-1"
                >
                  {displaySpeed}
                </div>
                <div className="text-[10px] font-mono tracking-[0.2em] uppercase text-[#7E8796] mt-0.5">
                  {unitLabel}
                </div>
              </div>

              <div className="absolute bottom-0.5 inset-x-0 flex items-center justify-between px-3 text-[10px] font-mono text-[#7E8796] tabular-nums">
                <span>{Math.round(telemetry.rpm)} RPM</span>
                <span>{Math.abs(telemetry.lateralG).toFixed(1)}G</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
