import { useEffect, useState } from 'react';
import { ChevronRight, Film, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { ASSET_LEDGER } from '../game/assetLedger';
import { CAR_REPLICA_ORDER, CAR_REPLICA_PROFILES } from '../game/carBodySculptor';
import type { IntroMode } from '../game/cinematicChoreography';
import {
  GRAPHICS_QUALITY_ORDER,
  QUALITY_PRESETS,
  TIME_OF_DAY_PRESETS,
  nextTimeOfDay,
} from '../game/graphicsPresets';
import { TRACK_CATALOG, TRACK_ORDER } from '../game/trackCatalog';
import type { DrivingSettings } from '../game/types';

interface TitleOverlayProps {
  settings: DrivingSettings;
  onStart: () => void;
  onUpdateSettings: (partial: Partial<DrivingSettings>) => void;
  onReplayIntro?: (mode?: IntroMode) => void;
}

export function TitleOverlay({
  settings,
  onStart,
  onUpdateSettings,
  onReplayIntro,
}: TitleOverlayProps) {
  const [showLedger, setShowLedger] = useState(false);
  const activeCar = CAR_REPLICA_PROFILES[settings.carModel] ?? CAR_REPLICA_PROFILES.r34;
  const activeTrack = TRACK_CATALOG[settings.trackId] ?? TRACK_CATALOG.free_roam;
  const isCircuit = settings.trackId !== 'free_roam';

  // Enter / Space starts immediately on the Title screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showLedger) {
        if (e.code === 'Escape') {
          setShowLedger(false);
        }
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart, showLedger]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Subtle left-side dark vignette scrim for typography contrast without covering the car */}
      <div
        className="fixed inset-y-0 left-0 w-full md:w-[46%] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(10,11,14,0.88) 0%, rgba(10,11,14,0.58) 62%, rgba(10,11,14,0) 100%)',
        }}
      />

      {/* Top-left subtle chassis readout */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-3 text-[11px] font-mono tracking-[0.22em] uppercase text-[#7E8796]">
          <span className="inline-block w-2 h-2 bg-[#FF3B30]" />
          <span>PHASE 03 · 5 CIRCUITS, FREE ROAM & TIME TRIAL GHOSTS</span>
        </div>
      </div>

      {/* Left-third negative-space title lockup & primary start CTA */}
      <div className="relative z-10 max-w-md my-auto pointer-events-auto">
        {/* Bespoke inline SVG Motorsport Wordmark Emblem */}
        <svg
          viewBox="0 0 420 112"
          className="w-[260px] sm:w-[320px] h-auto mb-3.5"
          role="img"
          aria-label="Apex Drift"
        >
          {/* Signal Vermilion motorsport apex chevron mark */}
          <polygon points="0,18 28,18 12,94 0,94" fill="#FF3B30" />
          <polygon points="36,18 50,18 34,94 20,94" fill="#FF3B30" fillOpacity="0.45" />
          {/* Sharp geometric wordmark */}
          <text
            x="64"
            y="60"
            fill="#F2F4F8"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontStyle="italic"
            fontSize="54"
            letterSpacing="4"
          >
            APEX
          </text>
          <text
            x="64"
            y="98"
            fill="#FF3B30"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontStyle="italic"
            fontSize="36"
            letterSpacing="12"
          >
            DRIFT
          </text>
          <rect x="64" y="106" width="220" height="2" fill="#F2F4F8" fillOpacity="0.22" />
        </svg>

        <div className="mb-3.5 space-y-0.5">
          <p className="font-display text-sm tracking-[0.18em] uppercase text-[#F2F4F8]">
            {activeCar.displayName} · <span className="text-[#FF3B30]">{activeTrack.shortName}</span>
          </p>
          <p className="font-mono text-[11px] text-[#9AA3B2] tabular-nums">
            {activeTrack.surface.label} · {Math.round(activeTrack.surface.gripScale * 100)}% GRIP · {activeTrack.location}
          </p>
        </div>

        {/* Circuit / Free Roam Selector (6 Maps) */}
        <div className="mb-3 max-w-sm">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-[#7E8796] mb-1">
            <span>SELECT TRACK</span>
            <span className="text-[#B8C0CE]">{isCircuit ? `PAR ${activeTrack.parLapSec}s` : 'OPEN PAD + LOOP'}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {TRACK_ORDER.map((trackId) => {
              const t = TRACK_CATALOG[trackId];
              const active = settings.trackId === trackId;
              return (
                <button
                  key={trackId}
                  type="button"
                  data-testid={`title-track-${trackId}`}
                  onClick={() => onUpdateSettings({ trackId })}
                  className={`px-2 py-1.5 border font-mono text-[10px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FF3B30] border-[#FF3B30] text-[#0A0B0E] font-bold'
                      : 'bg-[#13161C]/90 border-white/12 text-[#B8C0CE] hover:bg-[#1B2028] hover:text-[#F2F4F8]'
                  }`}
                >
                  {t.shortName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Session Mode Toggle on Circuits (Drift vs Time Trial Ghost) */}
        {isCircuit && (
          <div className="mb-3 max-w-sm">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="title-mode-drift"
                onClick={() => onUpdateSettings({ sessionMode: 'drift' })}
                className={`px-2.5 py-1.5 border font-mono text-[10px] uppercase tracking-[0.14em] transition-colors cursor-pointer ${
                  settings.sessionMode === 'drift'
                    ? 'bg-[#F2F4F8] border-[#F2F4F8] text-[#0A0B0E] font-bold'
                    : 'bg-[#13161C]/90 border-white/12 text-[#B8C0CE] hover:bg-[#1B2028]'
                }`}
              >
                DRIFT SESSION
              </button>
              <button
                type="button"
                data-testid="title-mode-time_trial"
                onClick={() => onUpdateSettings({ sessionMode: 'time_trial', ghostEnabled: true })}
                className={`px-2.5 py-1.5 border font-mono text-[10px] uppercase tracking-[0.14em] transition-colors cursor-pointer ${
                  settings.sessionMode === 'time_trial'
                    ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0A0B0E] font-bold'
                    : 'bg-[#13161C]/90 border-white/12 text-[#B8C0CE] hover:bg-[#1B2028]'
                }`}
              >
                TIME TRIAL + GHOST
              </button>
            </div>
          </div>
        )}

        {/* Exact Replica JDM Car Selector */}
        <div className="mb-3.5 max-w-sm">
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#7E8796] mb-1">
            SELECT DRIFT REPLICA
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {CAR_REPLICA_ORDER.map((carId) => {
              const c = CAR_REPLICA_PROFILES[carId];
              const active = settings.carModel === carId;
              return (
                <button
                  key={carId}
                  type="button"
                  data-testid={`title-car-${carId}`}
                  onClick={() => onUpdateSettings({ carModel: carId })}
                  className={`px-2 py-1.5 border font-mono text-[11px] uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FF3B30] border-[#FF3B30] text-[#0A0B0E] font-bold'
                      : 'bg-[#13161C]/90 border-white/12 text-[#B8C0CE] hover:bg-[#1B2028] hover:text-[#F2F4F8]'
                  }`}
                >
                  {c.badgeText}
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA */}
        <div className="flex flex-col gap-2.5 max-w-sm">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="group flex items-center justify-between px-6 py-3.5 bg-[#FF3B30] hover:bg-[#ff5147] active:translate-y-[1px] text-[#0A0B0E] font-display font-bold text-base tracking-[0.18em] uppercase transition-transform duration-150 cursor-pointer"
          >
            <span>
              {isCircuit && settings.sessionMode === 'time_trial'
                ? 'START TIME TRIAL'
                : 'START DRIVE'}
            </span>
            <ChevronRight className="w-5 h-5 transition-transform duration-150 group-hover:translate-x-1" />
          </button>

          {/* Compact Handling, Lighting & Quality Quick-Toggles */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ countersteerAssist: !settings.countersteerAssist })
              }
              className="flex items-center justify-between px-3 py-2.5 bg-[#13161C]/90 hover:bg-[#1B2028] border border-white/12 text-left cursor-pointer"
            >
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#7E8796]">
                COUNTERSTEER
              </span>
              <span
                className={`text-xs font-mono font-bold ${
                  settings.countersteerAssist ? 'text-[#FF3B30]' : 'text-[#F2F4F8]'
                }`}
              >
                {settings.countersteerAssist ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  transmission: settings.transmission === 'auto' ? 'manual' : 'auto',
                })
              }
              className="flex items-center justify-between px-3 py-2.5 bg-[#13161C]/90 hover:bg-[#1B2028] border border-white/12 text-left cursor-pointer"
            >
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#7E8796]">
                GEARBOX
              </span>
              <span className="text-xs font-mono font-bold text-[#F2F4F8] uppercase">
                {settings.transmission}
              </span>
            </button>

            <button
              type="button"
              data-testid="title-lighting-toggle"
              onClick={() =>
                onUpdateSettings({ timeOfDay: nextTimeOfDay(settings.timeOfDay) })
              }
              className="flex items-center justify-between px-3 py-2.5 bg-[#13161C]/90 hover:bg-[#1B2028] border border-white/12 text-left cursor-pointer"
            >
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#7E8796]">
                LIGHTING
              </span>
              <span className="text-xs font-mono font-bold text-[#FF3B30] uppercase">
                {TIME_OF_DAY_PRESETS[settings.timeOfDay].label}
              </span>
            </button>

            <button
              type="button"
              data-testid="title-quality-toggle"
              onClick={() => {
                const idx = GRAPHICS_QUALITY_ORDER.indexOf(settings.graphicsQuality);
                const next = GRAPHICS_QUALITY_ORDER[(idx + 1) % GRAPHICS_QUALITY_ORDER.length];
                onUpdateSettings({ graphicsQuality: next });
              }}
              className="flex items-center justify-between px-3 py-2.5 bg-[#13161C]/90 hover:bg-[#1B2028] border border-white/12 text-left cursor-pointer"
            >
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#7E8796]">
                QUALITY
              </span>
              <span className="text-xs font-mono font-bold text-[#F2F4F8] uppercase">
                {QUALITY_PRESETS[settings.graphicsQuality].label}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-4 pt-1">
            {onReplayIntro && (
              <button
                type="button"
                data-testid="title-replay-intro"
                onClick={() => onReplayIntro('full')}
                className="flex items-center gap-2 py-2 text-[11px] font-mono uppercase tracking-[0.16em] text-[#B8C0CE] hover:text-[#F2F4F8] transition-colors cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-[#FF3B30]" />
                <span>Replay Intro</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLedger(true)}
              className="flex items-center gap-2 py-2 text-[11px] font-mono uppercase tracking-[0.16em] text-[#7E8796] hover:text-[#F2F4F8] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#FF3B30]" />
              <span>Asset Sources</span>
            </button>
          </div>
        </div>
      </div>

      {/* Single flat borderless bottom control-hint bar */}
      <div className="relative z-10 flex items-center justify-between text-[11px] font-mono tracking-[0.12em] uppercase text-[#B8C0CE] hud-text-shadow">
        <span>
          WASD / Arrows Drive · Space Handbrake · Shift Clutch Kick · F Repair · Q/E Gear · C Camera · N Lighting · R Reset · Esc Pause
        </span>
        <span className="hidden md:inline-flex items-center gap-1.5 text-[#7E8796]">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Keyboard & Gamepad Ready
        </span>
      </div>

      {/* Asset Source & Licence Ledger Modal */}
      {showLedger && (
        <div className="fixed inset-0 z-40 pointer-events-auto bg-[#0A0B0E]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-[#13161C] border border-white/15 p-6 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div>
                <h2 className="font-display text-lg font-bold tracking-[0.14em] uppercase text-[#F2F4F8]">
                  Asset Sources & Licences
                </h2>
                <p className="font-mono text-[11px] text-[#7E8796] mt-0.5">
                  PHASE 03 LEDGER — ZERO EXTERNAL UNVERIFIED ASSETS
                </p>
              </div>
              <button
                type="button"
                aria-label="Close asset ledger"
                onClick={() => setShowLedger(false)}
                className="p-2 text-[#7E8796] hover:text-[#F2F4F8] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto mt-4 space-y-2.5 pr-1">
              {ASSET_LEDGER.map((entry) => (
                <div
                  key={entry.asset}
                  className="p-3 bg-[#0A0B0E] border border-white/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F2F4F8]">{entry.asset}</div>
                    <div className="text-[11px] font-mono text-[#7E8796] mt-0.5">
                      {entry.source}
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-2">
                    <span className="px-2 py-0.5 text-[10px] font-mono uppercase bg-[#1B2028] text-[#B8C0CE]">
                      {entry.category}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-mono uppercase bg-[#FF3B30]/15 text-[#FF3B30]">
                      {entry.licence}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
