import { useEffect, useRef } from 'react';
import type { IntroMode, IntroTimelineState } from '../game/cinematicChoreography';

export interface IntroUiSnapshot {
  stage: 'loading' | 'press_to_start' | 'playing';
  loadProgress: number; // 0..1
  loadLabel: string;
  mode: IntroMode;
  timeline: IntroTimelineState | null;
}

interface CinematicIntroOverlayProps {
  intro: IntroUiSnapshot;
  onPressStart: () => void;
  onSkip: () => void;
}

/**
 * Minimal motorsport preloader bar, "Press to Start" audio-unlock screen,
 * skip listener (keyboard / click / gamepad), and the 6.5-8.0s "APEX DRIFT"
 * logo punch-out with elastic scale overshoot, metallic light sweep, and smooth fade to main menu.
 */
export function CinematicIntroOverlay({
  intro,
  onPressStart,
  onSkip,
}: CinematicIntroOverlayProps) {
  const skipArmedAtRef = useRef<number>(0);

  // Arm skip slightly after starting playback so the Press-to-Start click/key never immediately skips the intro!
  useEffect(() => {
    if (intro.stage === 'playing') {
      skipArmedAtRef.current = performance.now() + 260;
    }
  }, [intro.stage]);

  // Global keyboard & gamepad listeners for Press-to-Start AND Skip during playback
  useEffect(() => {
    if (intro.stage === 'loading') return;

    const triggerAction = () => {
      if (intro.stage === 'press_to_start') {
        onPressStart();
      } else if (intro.stage === 'playing') {
        if (performance.now() >= skipArmedAtRef.current) {
          onSkip();
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Ignore pure modifier keys so pressing Shift/Alt alone doesn't accidentally fire
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
      e.preventDefault();
      triggerAction();
    };

    window.addEventListener('keydown', onKeyDown);

    // Poll gamepad buttons cleanly so any controller button unlocks audio or skips intro
    let rafId = 0;
    let prevAnyDown = true; // Require a fresh press edge
    const pollPad = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let anyDown = false;
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        for (let b = 0; b < pad.buttons.length; b++) {
          if (pad.buttons[b]?.pressed) {
            anyDown = true;
            break;
          }
        }
        if (anyDown) break;
      }
      if (anyDown && !prevAnyDown) {
        triggerAction();
      }
      prevAnyDown = anyDown;
      rafId = requestAnimationFrame(pollPad);
    };
    rafId = requestAnimationFrame(pollPad);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      cancelAnimationFrame(rafId);
    };
  }, [intro.stage, onPressStart, onSkip]);

  // --- STAGE 1: Minimal Preload Bar (zero pop-in!) ---
  if (intro.stage === 'loading') {
    const pct = Math.round(Math.min(1, Math.max(0, intro.loadProgress)) * 100);
    return (
      <div
        data-testid="intro-loading-screen"
        className="fixed inset-0 z-40 bg-[#05070C] flex flex-col items-center justify-center p-8 select-none"
      >
        <div className="w-full max-w-sm flex flex-col items-center">
          {/* Minimalist Apex Drift twin chevron mark */}
          <svg
            viewBox="0 0 88 52"
            className="w-16 h-auto mb-7 opacity-95"
            role="img"
            aria-label="Apex Drift"
          >
            <polygon points="8,6 38,6 22,46 0,46" fill="#FF3B30" />
            <polygon points="48,6 70,6 54,46 32,46" fill="#F2F4F8" fillOpacity="0.85" />
          </svg>

          <div className="w-full flex items-center justify-between text-[10px] font-mono tracking-[0.22em] uppercase text-[#7E8796] mb-2.5">
            <span>{intro.loadLabel || 'PRELOADING ASSETS'}</span>
            <span className="tabular-nums text-[#F2F4F8]">{pct}%</span>
          </div>

          <div className="w-full h-[2px] bg-white/12 overflow-hidden">
            <div
              className="h-full bg-[#FF3B30] transition-[width] duration-150 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  // --- STAGE 2: "Press to Start" Audio Unlock Gate ---
  if (intro.stage === 'press_to_start') {
    return (
      <div
        data-testid="intro-press-to-start"
        className="fixed inset-0 z-40 flex flex-col items-center justify-between p-8 md:p-12 select-none"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(5,8,14,0.34) 0%, rgba(5,7,12,0.86) 72%, rgba(4,6,10,0.96) 100%)',
        }}
      >
        <div className="w-full flex items-center justify-between text-[10px] font-mono tracking-[0.26em] uppercase text-[#7E8796]">
          <span className="inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 bg-[#FF3B30]" />
            NIGHT CIRCUIT · 20-CAR TANDEM INTRO
          </span>
          <span>{intro.mode === 'full' ? '8S FULL CUT' : '3S EXPRESS CUT'}</span>
        </div>

        <div className="flex flex-col items-center text-center my-auto">
          <div className="text-[11px] font-mono tracking-[0.36em] uppercase text-[#B8C0CE] mb-4">
            SOUND ON · REAL-TIME 3D
          </div>
          <button
            type="button"
            data-testid="press-to-start-btn"
            onClick={onPressStart}
            className="group relative overflow-hidden px-12 py-4 bg-[#FF3B30] hover:bg-[#ff5147] active:scale-[0.985] text-[#0A0B0E] font-display font-bold text-lg md:text-xl tracking-[0.26em] uppercase transition-all duration-150 cursor-pointer shadow-[0_0_48px_rgba(255,59,48,0.38)]"
          >
            <span className="relative z-10">PRESS TO START</span>
          </button>
          <p className="mt-5 text-[11px] font-mono tracking-[0.22em] uppercase text-[#7E8796]">
            CLICK · PRESS ANY KEY · GAMEPAD BUTTON
          </p>
        </div>

        <div className="w-full flex items-center justify-center text-[10px] font-mono tracking-[0.2em] uppercase text-[#5E6776]">
          AUDIO UNLOCKS ON INTERACTION
        </div>
      </div>
    );
  }

  // --- STAGE 3: Live 3D Intro Playing + 6.5-8.0s "APEX DRIFT" Logo Punch-Out & Smooth Fade ---
  const tl = intro.timeline;
  const logoOpacity = tl?.logoOpacity ?? 0;
  const logoScale = tl?.logoScale ?? 0.26;
  const sweep = tl?.lightSweepProgress ?? -0.25;
  const fadeToMenu = tl?.fadeToMenu ?? 0;
  const showSkipHint = (tl?.rawTime ?? 0) > 0.45 && fadeToMenu < 0.7;

  return (
    <div
      data-testid="intro-playing-overlay"
      onClick={() => {
        if (performance.now() >= skipArmedAtRef.current) {
          onSkip();
        }
      }}
      className="fixed inset-0 z-40 select-none cursor-pointer"
    >
      {/* Subtle cinematic letterbox framing bars (fade cleanly as menu reveals) */}
      <div
        className="fixed top-0 inset-x-0 h-[5.5vh] bg-[#04060A] pointer-events-none transition-opacity duration-300"
        style={{ opacity: Math.max(0, 1 - fadeToMenu * 1.4) }}
      />
      <div
        className="fixed bottom-0 inset-x-0 h-[5.5vh] bg-[#04060A] pointer-events-none transition-opacity duration-300"
        style={{ opacity: Math.max(0, 1 - fadeToMenu * 1.4) }}
      />

      {/* 6.5-8.0s: "APEX DRIFT" Metallic Logo Punch-Out with Scale Overshoot & Diagonal Light Sweep */}
      {logoOpacity > 0.004 && (
        <div
          data-testid="intro-logo-reveal"
          className="fixed inset-0 flex items-center justify-center pointer-events-none px-6"
          style={{ opacity: logoOpacity }}
        >
          <div
            className="relative flex flex-col items-center"
            style={{
              transform: `scale(${logoScale.toFixed(4)})`,
              willChange: 'transform, opacity',
            }}
          >
            {/* Subtle backlit red-white bloom aura directly behind punching emblem */}
            <div
              className="absolute -inset-x-16 -inset-y-10 pointer-events-none blur-3xl"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255,59,48,0.34) 0%, rgba(240,246,255,0.12) 45%, rgba(0,0,0,0) 74%)',
              }}
            />

            <svg
              viewBox="0 0 680 185"
              className="relative z-10 w-[min(86vw,640px)] h-auto drop-shadow-[0_14px_38px_rgba(0,0,0,0.85)]"
              role="img"
              aria-label="Apex Drift"
            >
              <defs>
                {/* Brushed titanium-chrome vertical gradient */}
                <linearGradient id="apexMetal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="38%" stopColor="#DCE4F0" />
                  <stop offset="56%" stopColor="#8E9AB0" />
                  <stop offset="100%" stopColor="#F4F8FF" />
                </linearGradient>

                {/* Signal Vermilion motorsport enamel gradient */}
                <linearGradient id="driftRed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF6B5C" />
                  <stop offset="48%" stopColor="#FF3B30" />
                  <stop offset="100%" stopColor="#B81610" />
                </linearGradient>

                {/* Animated diagonal metallic specular light sweep */}
                <linearGradient
                  id="metallicSweep"
                  x1={`${(sweep - 0.24) * 100}%`}
                  y1="0%"
                  x2={`${(sweep + 0.14) * 100}%`}
                  y2="100%"
                >
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                  <stop offset="44%" stopColor="#FFFFFF" stopOpacity="0" />
                  <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.96" />
                  <stop offset="56%" stopColor="#D8ECFF" stopOpacity="0" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </linearGradient>

                <clipPath id="logoSweepClip">
                  <polygon points="18,22 66,22 38,158 0,158" />
                  <polygon points="82,22 108,22 80,158 54,158" />
                  <text
                    x="130"
                    y="102"
                    fontFamily="Chakra Petch, sans-serif"
                    fontWeight="700"
                    fontStyle="italic"
                    fontSize="102"
                    letterSpacing="8"
                  >
                    APEX
                  </text>
                  <text
                    x="132"
                    y="162"
                    fontFamily="Chakra Petch, sans-serif"
                    fontWeight="700"
                    fontStyle="italic"
                    fontSize="58"
                    letterSpacing="22"
                  >
                    DRIFT
                  </text>
                </clipPath>
              </defs>

              {/* Twin motorsport apex chevrons */}
              <polygon points="18,22 66,22 38,158 0,158" fill="url(#driftRed)" />
              <polygon points="82,22 108,22 80,158 54,158" fill="url(#driftRed)" fillOpacity="0.55" />

              {/* Bold metallic APEX wordmark */}
              <text
                x="130"
                y="102"
                fill="url(#apexMetal)"
                fontFamily="Chakra Petch, sans-serif"
                fontWeight="700"
                fontStyle="italic"
                fontSize="102"
                letterSpacing="8"
              >
                APEX
              </text>

              {/* Signal Vermilion DRIFT subtitle */}
              <text
                x="132"
                y="162"
                fill="url(#driftRed)"
                fontFamily="Chakra Petch, sans-serif"
                fontWeight="700"
                fontStyle="italic"
                fontSize="58"
                letterSpacing="22"
              >
                DRIFT
              </text>

              {/* Crisp razor accent rule */}
              <rect x="132" y="176" width="470" height="3" fill="#F2F4F8" fillOpacity="0.35" />

              {/* Specular metallic light sweep clipped cleanly to the logo silhouette */}
              <rect
                x="0"
                y="0"
                width="680"
                height="185"
                fill="url(#metallicSweep)"
                clipPath="url(#logoSweepClip)"
              />
            </svg>
          </div>
        </div>
      )}

      {/* Subtle skip button / prompt in bottom-right */}
      {showSkipHint && (
        <button
          type="button"
          data-testid="intro-skip-btn"
          onClick={(e) => {
            e.stopPropagation();
            onSkip();
          }}
          className="fixed bottom-[7.2vh] right-6 md:right-10 z-20 px-3 py-1.5 bg-[#0A0B0E]/60 hover:bg-[#13161C]/90 border border-white/15 text-[10px] font-mono tracking-[0.2em] uppercase text-[#B8C0CE] hover:text-[#F2F4F8] transition-colors cursor-pointer"
        >
          SKIP INTRO · ANY KEY
        </button>
      )}

      {/* Smooth dark cross-fade veil into the main menu at 7.35-8.0s */}
      {fadeToMenu > 0.005 && (
        <div
          className="fixed inset-0 bg-[#0A0B0E] pointer-events-none"
          style={{ opacity: fadeToMenu }}
        />
      )}
    </div>
  );
}
