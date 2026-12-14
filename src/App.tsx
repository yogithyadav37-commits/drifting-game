import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CinematicIntroOverlay,
  type IntroUiSnapshot,
} from './components/CinematicIntroOverlay';
import { DrivingHud } from './components/DrivingHud';
import { PauseModal } from './components/PauseModal';
import { TitleOverlay } from './components/TitleOverlay';
import { resolveInitialIntroMode, type IntroMode } from './game/cinematicChoreography';
import { createInitialDamageState } from './game/damageModel';
import { createInitialDriftState } from './game/driftScoring';
import { ApexDriftEngine } from './game/engine';
import { loadDrivingSettings, saveDrivingSettings } from './game/graphicsPresets';
import { HERO_CAR_SPEC } from './game/tyrePhysics';
import type {
  ArenaMapData,
  DrivingSettings,
  GameScreenState,
  SpawnZone,
  VehicleTelemetry,
} from './game/types';

function createInitialTelemetry(): VehicleTelemetry {
  return {
    speedKmh: 0,
    speedMps: 0,
    rpm: HERO_CAR_SPEC.idleRpm,
    redlineRpm: HERO_CAR_SPEC.redlineRpm,
    maxRpm: HERO_CAR_SPEC.maxRpm,
    gear: 1,
    isShifting: false,
    shiftDirection: 0,
    revLimiterActive: false,
    throttle: 0,
    brake: 0,
    handbrake: false,
    clutchKickActive: false,
    steerInput: 0,
    assistedSteerRad: 0,
    slipAngleDeg: 0,
    yawRateRad: 0,
    lateralG: 0,
    longitudinalG: 0,
    posX: 0,
    posY: 0.58,
    posZ: 34,
    velX: 0,
    velZ: 0,
    headingRad: 0,
    isCounterSteering: false,
    isAirborne: false,
    wallImpactStrength: 0,
    inputSource: 'keyboard',
    activeZone: 'arena',
    trackId: 'free_roam',
    sessionMode: 'free_roam',
    lapCount: 0,
    currentLapSec: 0,
    lastLapSec: null,
    bestLapSec: null,
    checkpointIndex: 0,
    totalCheckpoints: 0,
    ghostDeltaSec: null,
    ghostActive: false,
    ghostIsPar: false,
    ghostPosX: null,
    ghostPosZ: null,
    ghostHeadingRad: 0,
    drift: createInitialDriftState(),
    damage: createInitialDamageState(),
    repairProgress: 0,
    propsSmashed: 0,
    wheels: [],
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexDriftEngine | null>(null);
  const initialSettingsRef = useRef<DrivingSettings | null>(null);
  if (!initialSettingsRef.current) {
    initialSettingsRef.current = loadDrivingSettings();
  }

  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const initialIntroModeRef = useRef<IntroMode | 'skip'>(
    typeof window !== 'undefined' ? resolveInitialIntroMode(window.location.search) : 'skip'
  );
  const initialIntroMode = initialIntroModeRef.current;

  const [screenState, setScreenState] = useState<GameScreenState>(
    autostart ? 'playing' : initialIntroMode !== 'skip' ? 'intro_loading' : 'title'
  );
  const [introUi, setIntroUi] = useState<IntroUiSnapshot>({
    stage: 'loading',
    loadProgress: 0.04,
    loadLabel: 'PRELOADING ASSETS',
    mode: initialIntroMode === 'short' ? 'short' : 'full',
    timeline: null,
  });
  const [settings, setSettings] = useState<DrivingSettings>(initialSettingsRef.current);
  const [telemetry, setTelemetry] = useState<VehicleTelemetry>(createInitialTelemetry);
  const [mapData, setMapData] = useState<ArenaMapData | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  useEffect(() => {
    const host = canvasMountRef.current;
    if (!host) return;

    let cancelled = false;
    const bootSettings = initialSettingsRef.current ?? loadDrivingSettings();
    const engine = new ApexDriftEngine(host, bootSettings, {
      onTelemetry: (snap) => {
        if (!cancelled) {
          setTelemetry({
            ...snap,
            drift: { ...snap.drift },
            damage: { ...snap.damage },
          });
        }
      },
      onScreenStateChange: (next) => {
        if (!cancelled) setScreenState(next);
      },
      onSettingsChange: (next) => {
        saveDrivingSettings(next);
        if (!cancelled) setSettings({ ...next });
      },
      onReady: (data) => {
        if (!cancelled) setMapData(data);
      },
      onIntroUpdate: (snap) => {
        if (!cancelled) setIntroUi(snap);
      },
    });
    engineRef.current = engine;

    engine
      .init(autostart ? 'playing' : 'title', initialIntroModeRef.current)
      .catch((err) => {
        console.error('Apex Drift initialization error:', err);
        if (!cancelled) {
          setEngineError(
            err instanceof Error ? err.message : 'Unable to initialize 3D physics engine.'
          );
        }
      });

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, [autostart]);

  const handleStart = useCallback(() => {
    engineRef.current?.startDriving();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resume();
  }, []);

  const handleResetCar = useCallback(() => {
    engineRef.current?.resetCarPosition();
  }, []);

  const handleRepairCar = useCallback(() => {
    engineRef.current?.repairCar();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartSession();
  }, []);

  const handleReturnToTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<DrivingSettings>) => {
    engineRef.current?.updateSettings(partial);
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCameraMode();
  }, []);

  const handleCycleTimeOfDay = useCallback(() => {
    engineRef.current?.cycleTimeOfDay();
  }, []);

  const handleToggleAssist = useCallback(() => {
    setSettings((prev) => {
      const next = !prev.countersteerAssist;
      engineRef.current?.updateSettings({ countersteerAssist: next });
      return { ...prev, countersteerAssist: next };
    });
  }, []);

  const handleTeleportZone = useCallback((zone: SpawnZone) => {
    engineRef.current?.teleportToZone(zone);
  }, []);

  const handlePressStartIntro = useCallback(() => {
    engineRef.current?.startIntroPlayback();
  }, []);

  const handleSkipIntro = useCallback(() => {
    engineRef.current?.skipIntro();
  }, []);

  const handleReplayIntro = useCallback((mode: IntroMode = 'full') => {
    void engineRef.current?.replayIntro(mode);
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const nextMuted = !prev.audioMuted;
      engineRef.current?.updateSettings({ audioMuted: nextMuted });
      return { ...prev, audioMuted: nextMuted };
    });
  }, []);

  const handleToggleGhost = useCallback(() => {
    setSettings((prev) => {
      const nextGhost = !prev.ghostEnabled;
      engineRef.current?.updateSettings({ ghostEnabled: nextGhost });
      return { ...prev, ghostEnabled: nextGhost };
    });
  }, []);

  const isIntroActive =
    screenState === 'intro_loading' ||
    screenState === 'intro_prompt' ||
    screenState === 'intro_playing';

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0A0B0E]">
      <div
        ref={canvasMountRef}
        data-testid="game-canvas-host"
        className="fixed inset-0 w-full h-full"
      />

      {engineError && (
        <div className="fixed inset-0 z-50 bg-[#0A0B0E] flex items-center justify-center p-6">
          <div className="max-w-md bg-[#13161C] border border-[#FF3B30] p-6">
            <h1 className="font-display text-lg font-bold uppercase text-[#FF3B30]">
              Engine Initialization Error
            </h1>
            <p className="text-sm text-[#B8C0CE] mt-2">{engineError}</p>
          </div>
        </div>
      )}

      {!engineError && isIntroActive && (
        <CinematicIntroOverlay
          intro={introUi}
          onPressStart={handlePressStartIntro}
          onSkip={handleSkipIntro}
        />
      )}

      {!engineError && screenState === 'title' && (
        <TitleOverlay
          settings={settings}
          onStart={handleStart}
          onUpdateSettings={handleUpdateSettings}
          onReplayIntro={handleReplayIntro}
        />
      )}

      {!engineError && (screenState === 'playing' || screenState === 'paused') && (
        <DrivingHud
          telemetry={telemetry}
          settings={settings}
          mapData={mapData}
          onPause={handlePause}
          onReset={handleResetCar}
          onRepair={handleRepairCar}
          onCycleCamera={handleCycleCamera}
          onCycleTimeOfDay={handleCycleTimeOfDay}
          onToggleAssist={handleToggleAssist}
          onTeleportZone={handleTeleportZone}
          onToggleGhost={handleToggleGhost}
          onToggleMute={handleToggleMute}
        />
      )}

      {!engineError && screenState === 'paused' && (
        <PauseModal
          telemetry={telemetry}
          settings={settings}
          onResume={handleResume}
          onRestart={handleRestart}
          onReturnToTitle={handleReturnToTitle}
          onUpdateSettings={handleUpdateSettings}
        />
      )}
    </main>
  );
}
