import { useState } from 'react';
import { ChevronDown, ChevronUp, Home, Play, RotateCcw } from 'lucide-react';
import { ASSET_LEDGER } from '../game/assetLedger';
import { CAR_REPLICA_ORDER, CAR_REPLICA_PROFILES } from '../game/carBodySculptor';
import {
  GRAPHICS_QUALITY_ORDER,
  QUALITY_PRESETS,
  TIME_OF_DAY_ORDER,
  TIME_OF_DAY_PRESETS,
} from '../game/graphicsPresets';
import { TRACK_CATALOG, TRACK_ORDER } from '../game/trackCatalog';
import type { CameraMode, DrivingSettings, VehicleTelemetry } from '../game/types';

interface PauseModalProps {
  telemetry: VehicleTelemetry;
  settings: DrivingSettings;
  onResume: () => void;
  onRestart: () => void;
  onReturnToTitle: () => void;
  onUpdateSettings: (partial: Partial<DrivingSettings>) => void;
}

const CAMERA_MODES: CameraMode[] = ['drift', 'chase', 'hood', 'orbit'];

interface MixSliderProps {
  label: string;
  value: number;
  disabled?: boolean;
  testId: string;
  onChange: (value: number) => void;
}

function MixSlider({ label, value, disabled, testId, onChange }: MixSliderProps) {
  const pct = Math.round(value * 100);
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#B8C0CE] w-24 shrink-0">
        {label}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="flex-1 h-1.5 accent-[#FF3B30] bg-[#1B2028] cursor-pointer disabled:opacity-40"
      />
      <span className="text-[11px] font-mono text-[#F2F4F8] tabular-nums w-9 text-right">
        {pct}%
      </span>
    </label>
  );
}

export function PauseModal({
  telemetry,
  settings,
  onResume,
  onRestart,
  onReturnToTitle,
  onUpdateSettings,
}: PauseModalProps) {
  const [ledgerExpanded, setLedgerExpanded] = useState(false);
  const lowPreset = settings.graphicsQuality === 'low';
  const activeCar = CAR_REPLICA_PROFILES[settings.carModel] ?? CAR_REPLICA_PROFILES.r34;
  const activeTrack = TRACK_CATALOG[settings.trackId] ?? TRACK_CATALOG.free_roam;
  const isCircuit = settings.trackId !== 'free_roam';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Session Paused"
      className="fixed inset-0 z-30 bg-[#0A0B0E]/84 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl bg-[#13161C] border border-white/15 p-5 sm:p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#FF3B30]">
              SESSION PAUSED · {activeTrack.surface.label}
            </div>
            <h2 className="font-display text-2xl font-bold tracking-[0.12em] uppercase text-[#F2F4F8] mt-0.5">
              {activeCar.displayName} · {activeTrack.shortName}
            </h2>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#7E8796]">
              TOTAL DRIFT
            </div>
            <div className="font-mono font-bold text-lg text-[#F2F4F8] tabular-nums">
              {Math.round(telemetry.drift.totalScore).toLocaleString()}
            </div>
          </div>
        </div>

        {/* Circuit & Mode Switching */}
        <div className="mt-4 space-y-2">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#7E8796]">
            CIRCUIT & SESSION MODE
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {TRACK_ORDER.map((trackId) => (
              <button
                key={trackId}
                type="button"
                data-testid={`pause-track-${trackId}`}
                onClick={() => onUpdateSettings({ trackId })}
                className={`px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer ${
                  settings.trackId === trackId
                    ? 'bg-[#FF3B30] text-[#0A0B0E] font-bold'
                    : 'bg-[#0A0B0E] border border-white/10 text-[#B8C0CE] hover:text-[#F2F4F8]'
                }`}
              >
                {TRACK_CATALOG[trackId].shortName}
              </button>
            ))}
          </div>

          {isCircuit && (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
                <div className="text-xs font-medium text-[#F2F4F8]">Mode</div>
                <button
                  type="button"
                  data-testid="pause-mode-toggle"
                  onClick={() =>
                    onUpdateSettings({
                      sessionMode: settings.sessionMode === 'time_trial' ? 'drift' : 'time_trial',
                    })
                  }
                  className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer ${
                    settings.sessionMode === 'time_trial'
                      ? 'bg-[#38BDF8] text-[#0A0B0E]'
                      : 'bg-[#1B2028] text-[#F2F4F8]'
                  }`}
                >
                  {settings.sessionMode === 'time_trial' ? 'TIME TRIAL' : 'DRIFT'}
                </button>
              </div>
              <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
                <div className="text-xs font-medium text-[#F2F4F8]">Pace Ghost</div>
                <button
                  type="button"
                  data-testid="pause-ghost-toggle"
                  onClick={() => onUpdateSettings({ ghostEnabled: !settings.ghostEnabled })}
                  className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer ${
                    settings.ghostEnabled
                      ? 'bg-[#38BDF8] text-[#0A0B0E]'
                      : 'bg-[#1B2028] text-[#B8C0CE]'
                  }`}
                >
                  {settings.ghostEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Replica Car, Graphics, Lighting & Post-Processing */}
        <div className="mt-4 space-y-2.5">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#7E8796]">
            DRIFT REPLICA & GRAPHICS
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-[#F2F4F8]">Drift Car Replica</div>
              <div className="text-[11px] text-[#7E8796]">
                Switch JDM chassis live on track
              </div>
            </div>
            <div className="flex items-center gap-1">
              {CAR_REPLICA_ORDER.map((carId) => (
                <button
                  key={carId}
                  type="button"
                  data-testid={`pause-car-${carId}`}
                  onClick={() => onUpdateSettings({ carModel: carId })}
                  className={`px-2.5 py-1 font-mono text-[11px] uppercase cursor-pointer ${
                    settings.carModel === carId
                      ? 'bg-[#FF3B30] text-[#0A0B0E] font-bold'
                      : 'bg-[#1B2028] text-[#B8C0CE] hover:text-[#F2F4F8]'
                  }`}
                >
                  {CAR_REPLICA_PROFILES[carId].badgeText}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-[#F2F4F8]">Time of Day</div>
              <div className="text-[11px] text-[#7E8796]">
                Sky dome, shadows, floodlights & headlights [N]
              </div>
            </div>
            <div className="flex items-center gap-1">
              {TIME_OF_DAY_ORDER.map((tod) => (
                <button
                  key={tod}
                  type="button"
                  data-testid={`pause-tod-${tod}`}
                  onClick={() => onUpdateSettings({ timeOfDay: tod })}
                  className={`px-2.5 py-1 font-mono text-[11px] uppercase cursor-pointer ${
                    settings.timeOfDay === tod
                      ? 'bg-[#FF3B30] text-[#0A0B0E] font-bold'
                      : 'bg-[#1B2028] text-[#B8C0CE] hover:text-[#F2F4F8]'
                  }`}
                >
                  {TIME_OF_DAY_PRESETS[tod].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-[#F2F4F8]">Graphics Quality & LOD</div>
              <div className="text-[11px] text-[#7E8796]">
                Shadow resolution, pixel density, smoke & detail LOD
              </div>
            </div>
            <div className="flex items-center gap-1">
              {GRAPHICS_QUALITY_ORDER.map((q) => (
                <button
                  key={q}
                  type="button"
                  data-testid={`pause-quality-${q}`}
                  onClick={() => onUpdateSettings({ graphicsQuality: q })}
                  className={`px-2.5 py-1 font-mono text-[11px] uppercase cursor-pointer ${
                    settings.graphicsQuality === q
                      ? 'bg-[#FF3B30] text-[#0A0B0E] font-bold'
                      : 'bg-[#1B2028] text-[#B8C0CE] hover:text-[#F2F4F8]'
                  }`}
                >
                  {QUALITY_PRESETS[q].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
              <div className="text-xs font-medium text-[#F2F4F8]">Selective Bloom</div>
              <button
                type="button"
                data-testid="pause-bloom-toggle"
                disabled={lowPreset}
                onClick={() => onUpdateSettings({ bloomEnabled: !settings.bloomEnabled })}
                className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer disabled:opacity-45 ${
                  !lowPreset && settings.bloomEnabled
                    ? 'bg-[#FF3B30] text-[#0A0B0E]'
                    : 'bg-[#1B2028] text-[#B8C0CE]'
                }`}
              >
                {lowPreset ? 'LOW' : settings.bloomEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
              <div className="text-xs font-medium text-[#F2F4F8]">Speed Blur</div>
              <button
                type="button"
                data-testid="pause-blur-toggle"
                disabled={lowPreset}
                onClick={() => onUpdateSettings({ motionBlurEnabled: !settings.motionBlurEnabled })}
                className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer disabled:opacity-45 ${
                  !lowPreset && settings.motionBlurEnabled
                    ? 'bg-[#FF3B30] text-[#0A0B0E]'
                    : 'bg-[#1B2028] text-[#B8C0CE]'
                }`}
              >
                {lowPreset ? 'LOW' : settings.motionBlurEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>

        {/* Multi-Bus Procedural Audio Mixer */}
        <div className="mt-4 space-y-2.5">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#7E8796]">
            AUDIO MIX & SOUNDTRACK
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
              <div className="text-xs font-medium text-[#F2F4F8]">Master Audio</div>
              <button
                type="button"
                data-testid="pause-audio-toggle"
                onClick={() => onUpdateSettings({ audioMuted: !settings.audioMuted })}
                className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer ${
                  !settings.audioMuted
                    ? 'bg-[#FF3B30] text-[#0A0B0E]'
                    : 'bg-[#1B2028] text-[#B8C0CE]'
                }`}
              >
                {settings.audioMuted ? 'MUTED' : 'ON'}
              </button>
            </div>

            <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
              <div className="text-xs font-medium text-[#F2F4F8]">Synth Music</div>
              <button
                type="button"
                data-testid="pause-music-toggle"
                onClick={() => onUpdateSettings({ musicEnabled: !settings.musicEnabled })}
                className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer ${
                  settings.musicEnabled
                    ? 'bg-[#FF3B30] text-[#0A0B0E]'
                    : 'bg-[#1B2028] text-[#B8C0CE]'
                }`}
              >
                {settings.musicEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="bg-[#0A0B0E] border border-white/10 px-3.5 py-3 space-y-2.5">
            <MixSlider
              label="Master"
              value={settings.masterVolume}
              disabled={Boolean(settings.audioMuted)}
              testId="slider-master-vol"
              onChange={(masterVolume) => onUpdateSettings({ masterVolume })}
            />
            <MixSlider
              label="Engine"
              value={settings.engineVolume}
              disabled={Boolean(settings.audioMuted)}
              testId="slider-engine-vol"
              onChange={(engineVolume) => onUpdateSettings({ engineVolume })}
            />
            <MixSlider
              label="Tyres / FX"
              value={settings.sfxVolume}
              disabled={Boolean(settings.audioMuted)}
              testId="slider-sfx-vol"
              onChange={(sfxVolume) => onUpdateSettings({ sfxVolume })}
            />
            <MixSlider
              label="Music"
              value={settings.musicVolume}
              disabled={Boolean(settings.audioMuted) || !settings.musicEnabled}
              testId="slider-music-vol"
              onChange={(musicVolume) => onUpdateSettings({ musicVolume })}
            />
          </div>
        </div>

        {/* Handling & Camera Tuning */}
        <div className="mt-4 space-y-2">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#7E8796]">
            HANDLING & TELEMETRY
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
              <div className="text-xs font-medium text-[#F2F4F8]">Countersteer</div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ countersteerAssist: !settings.countersteerAssist })
                }
                className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase cursor-pointer ${
                  settings.countersteerAssist
                    ? 'bg-[#FF3B30] text-[#0A0B0E]'
                    : 'bg-[#1B2028] text-[#B8C0CE]'
                }`}
              >
                {settings.countersteerAssist ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3 py-2">
              <div className="text-xs font-medium text-[#F2F4F8]">Gearbox</div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    transmission: settings.transmission === 'auto' ? 'manual' : 'auto',
                  })
                }
                className="px-2.5 py-1 bg-[#1B2028] hover:bg-[#252b36] font-mono text-[11px] font-bold uppercase text-[#F2F4F8] cursor-pointer"
              >
                {settings.transmission}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2">
            <div className="text-xs font-medium text-[#F2F4F8]">Camera Angle</div>
            <div className="flex items-center gap-1">
              {CAMERA_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSettings({ cameraMode: mode })}
                  className={`px-2 py-1 font-mono text-[11px] uppercase cursor-pointer ${
                    settings.cameraMode === mode
                      ? 'bg-[#FF3B30] text-[#0A0B0E] font-bold'
                      : 'bg-[#1B2028] text-[#B8C0CE] hover:text-[#F2F4F8]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2">
            <div className="text-xs font-medium text-[#F2F4F8]">Speed Units</div>
            <div className="flex items-center gap-1">
              {(['kmh', 'mph'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => onUpdateSettings({ speedUnit: unit })}
                  className={`px-2.5 py-1 font-mono text-[11px] uppercase cursor-pointer ${
                    settings.speedUnit === unit
                      ? 'bg-[#FF3B30] text-[#0A0B0E] font-bold'
                      : 'bg-[#1B2028] text-[#B8C0CE]'
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Collapsible Asset Ledger */}
        <div className="mt-4 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={() => setLedgerExpanded((v) => !v)}
            className="w-full flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.16em] text-[#7E8796] hover:text-[#F2F4F8] cursor-pointer"
          >
            <span>Asset Sources & Licences ({ASSET_LEDGER.length})</span>
            {ledgerExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {ledgerExpanded && (
            <div className="mt-2.5 space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {ASSET_LEDGER.map((item) => (
                <div
                  key={item.asset}
                  className="text-[11px] bg-[#0A0B0E] border border-white/8 px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <span className="text-[#F2F4F8] truncate">{item.asset}</span>
                  <span className="font-mono text-[10px] text-[#FF3B30] shrink-0">
                    {item.licence}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Action CTAs */}
        <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex-1 flex items-center justify-center gap-2 py-3 bg-[#FF3B30] hover:bg-[#ff5147] text-[#0A0B0E] font-display font-bold text-sm tracking-[0.16em] uppercase cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-[#1B2028] hover:bg-[#242b36] text-[#F2F4F8] font-display font-semibold text-sm tracking-[0.12em] uppercase cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-[#0A0B0E] hover:bg-[#1B2028] border border-white/12 text-[#B8C0CE] font-display font-semibold text-sm tracking-[0.12em] uppercase cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Title</span>
          </button>
        </div>
      </div>
    </div>
  );
}
