import { useState } from 'react';
import { ChevronDown, ChevronUp, Home, Play, RotateCcw } from 'lucide-react';
import { ASSET_LEDGER } from '../game/assetLedger';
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

export function PauseModal({
  telemetry,
  settings,
  onResume,
  onRestart,
  onReturnToTitle,
  onUpdateSettings,
}: PauseModalProps) {
  const [ledgerExpanded, setLedgerExpanded] = useState(false);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Session Paused"
      className="fixed inset-0 z-30 bg-[#0A0B0E]/82 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-[#13161C] border border-white/15 p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#FF3B30]">
              SESSION PAUSED
            </div>
            <h2 className="font-display text-2xl font-bold tracking-[0.12em] uppercase text-[#F2F4F8] mt-0.5">
              KURODA RS-7 · {telemetry.activeZone === 'circuit' ? 'OUTER CIRCUIT' : 'PAD 01'}
            </h2>
          </div>
        </div>

        {/* Session Telemetry Snapshot */}
        <div className="grid grid-cols-2 gap-3 mt-4">
          <div className="bg-[#0A0B0E] border border-white/10 p-3">
            <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#7E8796]">
              TOTAL DRIFT SCORE
            </div>
            <div className="font-mono font-bold text-xl text-[#F2F4F8] tabular-nums mt-0.5">
              {Math.round(telemetry.drift.totalScore).toLocaleString()}
            </div>
          </div>
          <div className="bg-[#0A0B0E] border border-white/10 p-3">
            <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#7E8796]">
              BEST SINGLE DRIFT
            </div>
            <div className="font-mono font-bold text-xl text-[#FF3B30] tabular-nums mt-0.5">
              {Math.round(telemetry.drift.bestSingleDrift).toLocaleString()}
            </div>
          </div>
        </div>

        {/* Handling & Camera Tuning */}
        <div className="mt-5 space-y-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#7E8796]">
            HANDLING & TELEMETRY
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-[#F2F4F8]">Countersteer Assist</div>
              <div className="text-[11px] text-[#7E8796]">
                Blends velocity-aligned steering aid during slides
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ countersteerAssist: !settings.countersteerAssist })
              }
              className={`px-3 py-1.5 font-mono text-xs font-bold uppercase cursor-pointer ${
                settings.countersteerAssist
                  ? 'bg-[#FF3B30] text-[#0A0B0E]'
                  : 'bg-[#1B2028] text-[#B8C0CE]'
              }`}
            >
              {settings.countersteerAssist ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-[#F2F4F8]">Transmission</div>
              <div className="text-[11px] text-[#7E8796]">
                Auto shifting or manual Q / E paddle shifts
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  transmission: settings.transmission === 'auto' ? 'manual' : 'auto',
                })
              }
              className="px-3 py-1.5 bg-[#1B2028] hover:bg-[#252b36] font-mono text-xs font-bold uppercase text-[#F2F4F8] cursor-pointer"
            >
              {settings.transmission}
            </button>
          </div>

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
            <div className="text-xs font-medium text-[#F2F4F8]">Camera Angle</div>
            <div className="flex items-center gap-1">
              {CAMERA_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSettings({ cameraMode: mode })}
                  className={`px-2.5 py-1 font-mono text-[11px] uppercase cursor-pointer ${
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

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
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

          <div className="flex items-center justify-between bg-[#0A0B0E] border border-white/10 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-[#F2F4F8]">Engine & Tyre Audio</div>
              <div className="text-[11px] text-[#7E8796]">
                Procedural RPM exhaust, turbo flutter & tyre screech
              </div>
            </div>
            <button
              type="button"
              data-testid="pause-audio-toggle"
              onClick={() => onUpdateSettings({ audioMuted: !settings.audioMuted })}
              className={`px-3 py-1.5 font-mono text-xs font-bold uppercase cursor-pointer ${
                !settings.audioMuted
                  ? 'bg-[#FF3B30] text-[#0A0B0E]'
                  : 'bg-[#1B2028] text-[#B8C0CE]'
              }`}
            >
              {settings.audioMuted ? 'MUTED' : 'ON'}
            </button>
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
        <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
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
