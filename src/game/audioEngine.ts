import {
  computeAudioBusGains,
  computeEngineAudioParams,
  computeMusicStepParams,
  type AudioMixSettings,
} from './audioModel';
import type { VehicleTelemetry } from './types';

function createSoftClipCurve(drive = 1.65): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

/**
 * Generates warm pink-ish noise (1/f rolloff) so intake roar, tyre asphalt scrub,
 * and exhaust pops sound organic and full-bodied rather than harsh white-noise static.
 */
function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 2.5): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const out = buf.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return buf;
}

const DEFAULT_MIX: AudioMixSettings = {
  audioMuted: false,
  musicEnabled: true,
  masterVolume: 0.78,
  engineVolume: 0.88,
  sfxVolume: 0.84,
  musicVolume: 0.46,
};

/**
 * Studio-grade procedural Web Audio motorsport engine & multi-bus mixer.
 * - Independent mix buses: Engine (inline-6 harmonics, intake, shift thumps, BOV, burbles),
 *   SFX (asphalt tyre scrub/howl, wall impacts, prop smashes), and Music (toggleable procedural
 *   nocturnal motorsport synth soundtrack that responds subtly to speed & drift combos).
 * - Master dynamics compressor + warm ceiling filter prevent harsh peaks or clipping.
 */
export class ProceduralDriftAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;

  private engineGain: GainNode | null = null;
  private engineFilter1: BiquadFilterNode | null = null;
  private engineFilter2: BiquadFilterNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscCore: OscillatorNode | null = null;
  private oscGrowl: OscillatorNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;
  private scrubFilter: BiquadFilterNode | null = null;
  private scrubGain: GainNode | null = null;
  private howlFilter: BiquadFilterNode | null = null;
  private howlGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private turboSpoolFilter: BiquadFilterNode | null = null;
  private turboSpoolGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private mix: AudioMixSettings = { ...DEFAULT_MIX };
  private unlocked = false;
  private prevThrottle = 0;
  private prevGear = 1;
  private boostPressure = 0;
  private burbleCooldown = 0;
  private revLimiterClock = 0;

  // Procedural motorsport dark-synth sequencer state (122 BPM -> 16th note = 0.12295s)
  private musicStepAccum = 0;
  private musicStepIndex = 0;
  private readonly stepDurationSec = 60 / 122 / 4;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master dynamics compressor + warm ceiling filter
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.14;

      const warmCeiling = ctx.createBiquadFilter();
      warmCeiling.type = 'lowpass';
      warmCeiling.frequency.value = 2600;
      warmCeiling.Q.value = 0.65;

      const gains = computeAudioBusGains(this.mix, false);

      const master = ctx.createGain();
      master.gain.value = gains.masterGain;
      master.connect(warmCeiling);
      warmCeiling.connect(compressor);
      compressor.connect(ctx.destination);
      this.masterGain = master;

      // Independent mix buses
      const engineBus = ctx.createGain();
      engineBus.gain.value = gains.engineBusGain;
      engineBus.connect(master);
      this.engineBus = engineBus;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = gains.sfxBusGain;
      sfxBus.connect(master);
      this.sfxBus = sfxBus;

      const musicFilter = ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 620;
      musicFilter.Q.value = 0.85;
      const musicBus = ctx.createGain();
      musicBus.gain.value = gains.musicBusGain;
      musicFilter.connect(musicBus);
      musicBus.connect(master);
      this.musicFilter = musicFilter;
      this.musicBus = musicBus;

      // Custom warm inline-6 exhaust PeriodicWave (rich fundamental + 2nd/3rd/4th, smoothly rolled off highs)
      const coreReal = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0]);
      const coreImag = new Float32Array([0, 1.0, 0.62, 0.34, 0.16, 0.075, 0.03, 0.012]);
      const coreWave = ctx.createPeriodicWave(coreReal, coreImag, { disableNormalization: false });

      const growlReal = new Float32Array([0, 0, 0, 0, 0, 0]);
      const growlImag = new Float32Array([0, 0.85, 0.44, 0.18, 0.06, 0.02]);
      const growlWave = ctx.createPeriodicWave(growlReal, growlImag, { disableNormalization: false });

      const subReal = new Float32Array([0, 0, 0, 0]);
      const subImag = new Float32Array([0, 1.0, 0.28, 0.06]);
      const subWave = ctx.createPeriodicWave(subReal, subImag, { disableNormalization: false });

      // Engine chain -> engineBus
      const shaper = ctx.createWaveShaper();
      shaper.curve = createSoftClipCurve(1.65);
      shaper.oversample = '2x';

      const bassShelf = ctx.createBiquadFilter();
      bassShelf.type = 'lowshelf';
      bassShelf.frequency.value = 115;
      bassShelf.gain.value = 4.5;

      const engFilter1 = ctx.createBiquadFilter();
      engFilter1.type = 'lowpass';
      engFilter1.frequency.value = 280;
      engFilter1.Q.value = 0.72;

      const engFilter2 = ctx.createBiquadFilter();
      engFilter2.type = 'lowpass';
      engFilter2.frequency.value = 460;
      engFilter2.Q.value = 0.65;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.001;

      shaper.connect(bassShelf);
      bassShelf.connect(engFilter1);
      engFilter1.connect(engFilter2);
      engFilter2.connect(engGain);
      engGain.connect(engineBus);

      this.engineFilter1 = engFilter1;
      this.engineFilter2 = engFilter2;
      this.engineGain = engGain;

      const oscSub = ctx.createOscillator();
      oscSub.setPeriodicWave(subWave);
      oscSub.frequency.value = 28;
      const gSub = ctx.createGain();
      gSub.gain.value = 0.56;
      oscSub.connect(gSub);
      gSub.connect(shaper);

      const oscCore = ctx.createOscillator();
      oscCore.setPeriodicWave(coreWave);
      oscCore.frequency.value = 56;
      const gCore = ctx.createGain();
      gCore.gain.value = 0.44;
      oscCore.connect(gCore);
      gCore.connect(shaper);

      const oscGrowl = ctx.createOscillator();
      oscGrowl.setPeriodicWave(growlWave);
      oscGrowl.frequency.value = 84;
      const gGrowl = ctx.createGain();
      gGrowl.gain.value = 0.24;
      oscGrowl.connect(gGrowl);
      gGrowl.connect(shaper);

      oscSub.start();
      oscCore.start();
      oscGrowl.start();
      this.oscSub = oscSub;
      this.oscCore = oscCore;
      this.oscGrowl = oscGrowl;

      // Shared looping warm pink-noise source for intake air rush + dual-layer asphalt tyre scrub
      const pinkBuf = createPinkNoiseBuffer(ctx, 2.5);
      this.pinkNoiseBuffer = pinkBuf;
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = pinkBuf;
      noiseSrc.loop = true;

      // Intake induction roar -> engineBus
      const intakeFilter = ctx.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.value = 280;
      intakeFilter.Q.value = 1.1;
      const intakeGain = ctx.createGain();
      intakeGain.gain.value = 0;
      noiseSrc.connect(intakeFilter);
      intakeFilter.connect(intakeGain);
      intakeGain.connect(engineBus);
      this.intakeFilter = intakeFilter;
      this.intakeGain = intakeGain;

      // Primary asphalt rubber scrub -> sfxBus
      const scrubFilter = ctx.createBiquadFilter();
      scrubFilter.type = 'bandpass';
      scrubFilter.frequency.value = 460;
      scrubFilter.Q.value = 1.05;
      const scrubGain = ctx.createGain();
      scrubGain.gain.value = 0;
      noiseSrc.connect(scrubFilter);
      scrubFilter.connect(scrubGain);
      scrubGain.connect(sfxBus);
      this.scrubFilter = scrubFilter;
      this.scrubGain = scrubGain;

      // Secondary gentle tyre howl -> sfxBus
      const howlFilter = ctx.createBiquadFilter();
      howlFilter.type = 'bandpass';
      howlFilter.frequency.value = 820;
      howlFilter.Q.value = 1.85;
      const howlGain = ctx.createGain();
      howlGain.gain.value = 0;
      noiseSrc.connect(howlFilter);
      howlFilter.connect(howlGain);
      howlGain.connect(sfxBus);
      this.howlFilter = howlFilter;
      this.howlGain = howlGain;

      // Warm aerodynamic wind rush at speed -> sfxBus
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 0.7;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      noiseSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(sfxBus);
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Subtle warm air-turbine spool breath (bandpass pink noise <= 860 Hz) -> engineBus
      const turboSpoolFilter = ctx.createBiquadFilter();
      turboSpoolFilter.type = 'bandpass';
      turboSpoolFilter.frequency.value = 620;
      turboSpoolFilter.Q.value = 2.2;
      const turboSpoolGain = ctx.createGain();
      turboSpoolGain.gain.value = 0;
      noiseSrc.connect(turboSpoolFilter);
      turboSpoolFilter.connect(turboSpoolGain);
      turboSpoolGain.connect(engineBus);
      this.turboSpoolFilter = turboSpoolFilter;
      this.turboSpoolGain = turboSpoolGain;

      noiseSrc.start();
      this.noiseSource = noiseSrc;

      this.unlocked = true;
    } catch {
      // Ignore Web Audio restriction errors in headless/sandbox environments
    }
  }

  public applyMix(next: Partial<AudioMixSettings>): void {
    this.mix = { ...this.mix, ...next };
    if (!this.ctx || !this.masterGain || !this.engineBus || !this.sfxBus || !this.musicBus) {
      return;
    }
    const now = this.ctx.currentTime;
    const g = computeAudioBusGains(this.mix, false);
    this.masterGain.gain.setTargetAtTime(g.masterGain, now, 0.04);
    this.engineBus.gain.setTargetAtTime(g.engineBusGain, now, 0.04);
    this.sfxBus.gain.setTargetAtTime(g.sfxBusGain, now, 0.04);
    this.musicBus.gain.setTargetAtTime(g.musicBusGain, now, 0.05);
  }

  public setMuted(muted: boolean): void {
    this.applyMix({ audioMuted: muted });
  }

  private scheduleMusicStep(tel: VehicleTelemetry): void {
    if (!this.ctx || !this.musicFilter || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const step = computeMusicStepParams(
      this.musicStepIndex,
      tel.speedKmh,
      tel.drift.isDrifting,
      tel.drift.comboMultiplier
    );
    this.musicStepIndex = (this.musicStepIndex + 1) % 64;

    this.musicFilter.frequency.setTargetAtTime(step.filterCutoffHz, now, 0.08);

    // 1. Warm muffled sub-kick on quarter notes
    if (step.kickHit) {
      const kick = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(118, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.095);
      kg.gain.setValueAtTime(0.32, now);
      kg.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
      kick.connect(kg);
      kg.connect(this.musicFilter);
      kick.start(now);
      kick.stop(now + 0.15);
    }

    // 2. Driving nocturnal analog-triangle bass pulse
    const bass = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bass.type = 'triangle';
    bass.frequency.setValueAtTime(step.bassFreqHz, now);
    bg.gain.setValueAtTime(0.001, now);
    bg.gain.linearRampToValueAtTime(0.18, now + 0.012);
    bg.gain.exponentialRampToValueAtTime(0.001, now + this.stepDurationSec * 0.92);
    bass.connect(bg);
    bg.connect(this.musicFilter);
    bass.start(now);
    bass.stop(now + this.stepDurationSec);

    // 3. Punchy gated synth snare/clap on beats 2 & 4
    if (step.snareHit) {
      const snareNoise = this.ctx.createBufferSource();
      snareNoise.buffer = this.pinkNoiseBuffer;
      const sf = this.ctx.createBiquadFilter();
      sf.type = 'bandpass';
      sf.frequency.setValueAtTime(1180, now);
      sf.Q.value = 1.25;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.14, now);
      sg.gain.exponentialRampToValueAtTime(0.0006, now + 0.12);
      snareNoise.connect(sf);
      sf.connect(sg);
      sg.connect(this.musicFilter);
      snareNoise.start(now, Math.random() * 1.4, 0.13);

      const snareBody = this.ctx.createOscillator();
      const sbg = this.ctx.createGain();
      snareBody.type = 'triangle';
      snareBody.frequency.setValueAtTime(195, now);
      snareBody.frequency.exponentialRampToValueAtTime(115, now + 0.065);
      sbg.gain.setValueAtTime(0.11, now);
      sbg.gain.exponentialRampToValueAtTime(0.0006, now + 0.075);
      snareBody.connect(sbg);
      sbg.connect(this.musicFilter);
      snareBody.start(now);
      snareBody.stop(now + 0.08);
    }

    // 4. Soft filtered hi-hat pulse
    if (step.hatHit) {
      const hat = this.ctx.createBufferSource();
      hat.buffer = this.pinkNoiseBuffer;
      const hf = this.ctx.createBiquadFilter();
      hf.type = 'bandpass';
      hf.frequency.setValueAtTime(1950, now);
      hf.Q.value = 2.2;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(step.hatAccent ? 0.08 : 0.045, now);
      hg.gain.exponentialRampToValueAtTime(0.0005, now + 0.042);
      hat.connect(hf);
      hf.connect(hg);
      hg.connect(this.musicFilter);
      hat.start(now, Math.random() * 1.4, 0.05);
    }

    // 5. Warm sustained D-minor analog synth pad chord on bar downbeats
    if (step.padChordHz !== null) {
      const padDur = this.stepDurationSec * 15.2;
      for (let i = 0; i < step.padChordHz.length; i++) {
        const padOsc = this.ctx.createOscillator();
        const pg = this.ctx.createGain();
        padOsc.type = i === 0 ? 'triangle' : 'sine';
        padOsc.frequency.setValueAtTime(step.padChordHz[i], now);
        pg.gain.setValueAtTime(0.0005, now);
        pg.gain.linearRampToValueAtTime(0.052, now + 0.24);
        pg.gain.exponentialRampToValueAtTime(0.0008, now + padDur);
        padOsc.connect(pg);
        pg.connect(this.musicFilter);
        padOsc.start(now);
        padOsc.stop(now + padDur + 0.04);
      }
    }

    // 6. Atmospheric minor-key synth arpeggio pluck
    if (step.arpFreqHz !== null) {
      const arp = this.ctx.createOscillator();
      const ag = this.ctx.createGain();
      arp.type = 'sine';
      arp.frequency.setValueAtTime(step.arpFreqHz, now);
      ag.gain.setValueAtTime(0.001, now);
      ag.gain.linearRampToValueAtTime(0.11, now + 0.014);
      ag.gain.exponentialRampToValueAtTime(0.0008, now + this.stepDurationSec * 1.45);
      arp.connect(ag);
      ag.connect(this.musicFilter);
      arp.start(now);
      arp.stop(now + this.stepDurationSec * 1.5);
    }
  }

  /**
   * Deep sequential/manual upshift exhaust thump + subtle crackle pop.
   */
  private triggerShiftThump(strength: number, isDownshift = false): void {
    if (!this.ctx || !this.engineBus || !this.pinkNoiseBuffer || this.mix.audioMuted) return;
    const now = this.ctx.currentTime;

    const thumpOsc = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thumpOsc.type = 'sine';
    thumpOsc.frequency.setValueAtTime(isDownshift ? 105 : 88, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(36, now + 0.095);
    thumpGain.gain.setValueAtTime(0.14 * strength, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.11);
    thumpOsc.connect(thumpGain);
    thumpGain.connect(this.engineBus);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.12);

    const puff = this.ctx.createBufferSource();
    puff.buffer = this.pinkNoiseBuffer;
    const puffFilter = this.ctx.createBiquadFilter();
    puffFilter.type = 'bandpass';
    puffFilter.frequency.setValueAtTime(isDownshift ? 260 : 210, now);
    puffFilter.Q.value = 1.4;
    const puffGain = this.ctx.createGain();
    puffGain.gain.setValueAtTime(0.18 * strength, now);
    puffGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.085);
    puff.connect(puffFilter);
    puffFilter.connect(puffGain);
    puffGain.connect(this.engineBus);
    puff.start(now, Math.random() * 1.4, 0.1);
  }

  /**
   * Soft air-whoosh waste-gate flutter (filtered pink noise pulses, zero piercing sine beep).
   */
  private triggerAirFlutter(strength: number): void {
    if (!this.ctx || !this.engineBus || !this.pinkNoiseBuffer || this.mix.audioMuted) return;
    const now = this.ctx.currentTime;
    const pulses = strength > 0.65 ? 3 : 2;

    for (let i = 0; i < pulses; i++) {
      const t0 = now + i * 0.058;
      const decay = Math.pow(0.68, i);
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(760 - i * 110, t0);
      filter.frequency.exponentialRampToValueAtTime(380, t0 + 0.055);
      filter.Q.value = 1.65;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.065 * strength * decay, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.056);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.engineBus);
      src.start(t0, Math.random() * 1.5, 0.065);
    }
  }

  /**
   * Subtle low-end exhaust overrun burbles on throttle lift from high RPM.
   */
  private triggerOverrunBurble(intensity: number): void {
    if (!this.ctx || !this.engineBus || !this.pinkNoiseBuffer || this.mix.audioMuted) return;
    const now = this.ctx.currentTime;
    const count = 2 + (intensity > 0.65 ? 1 : 0);

    for (let i = 0; i < count; i++) {
      const t0 = now + 0.04 + i * (0.075 + Math.random() * 0.035);
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(145 + Math.random() * 75, t0);
      f.Q.value = 1.8;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.095 * intensity * (1 - i * 0.22), t0);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.055);

      src.connect(f);
      f.connect(g);
      g.connect(this.engineBus);
      src.start(t0, Math.random() * 1.5, 0.065);
    }
  }

  public triggerImpact(strength: number): void {
    if (!this.ctx || !this.sfxBus || this.mix.audioMuted) return;
    const now = this.ctx.currentTime;
    const s = Math.max(0.2, Math.min(1, strength));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.22);
    g.gain.setValueAtTime(Math.min(0.46, 0.28 * s), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.25);

    if (this.pinkNoiseBuffer) {
      const crunch = this.ctx.createBufferSource();
      crunch.buffer = this.pinkNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520 + s * 420, now);
      bp.frequency.exponentialRampToValueAtTime(220, now + 0.22);
      bp.Q.value = 1.6;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.32 * s, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      crunch.connect(bp);
      bp.connect(cg);
      cg.connect(this.sfxBus);
      crunch.start(now, Math.random() * 1.2, 0.26);

      if (s > 0.45) {
        for (let i = 0; i < 3; i++) {
          const t0 = now + 0.02 + i * 0.04;
          const clatter = this.ctx.createBufferSource();
          clatter.buffer = this.pinkNoiseBuffer;
          const hf = this.ctx.createBiquadFilter();
          hf.type = 'bandpass';
          hf.frequency.setValueAtTime(1450 + i * 240, t0);
          hf.Q.value = 2.4;
          const hgain = this.ctx.createGain();
          hgain.gain.setValueAtTime(0.075 * s * (1 - i * 0.22), t0);
          hgain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.055);
          clatter.connect(hf);
          hf.connect(hgain);
          hgain.connect(this.sfxBus);
          clatter.start(t0, Math.random() * 1.2, 0.065);
        }
      }
    }
  }

  public triggerPropSmash(kind: 'cone' | 'barrel' | 'tyre_stack' | 'bollard', speedRatio: number): void {
    if (!this.ctx || !this.sfxBus || this.mix.audioMuted) return;
    const now = this.ctx.currentTime;
    const s = Math.max(0.25, Math.min(1, speedRatio));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const startHz = kind === 'cone' ? 210 : kind === 'tyre_stack' ? 125 : 175;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    g.gain.setValueAtTime(0.14 * s, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.13);

    if (this.pinkNoiseBuffer) {
      const pop = this.ctx.createBufferSource();
      pop.buffer = this.pinkNoiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(kind === 'cone' ? 680 : 390, now);
      f.Q.value = 1.4;
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.12 * s, now);
      pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
      pop.connect(f);
      f.connect(pg);
      pg.connect(this.sfxBus);
      pop.start(now, Math.random() * 1.2, 0.1);
    }
  }

  public update(tel: VehicleTelemetry, dt: number, paused: boolean): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || !this.engineBus || !this.sfxBus || !this.musicBus) {
      return;
    }
    const now = this.ctx.currentTime;
    const gains = computeAudioBusGains(this.mix, paused);

    this.masterGain.gain.setTargetAtTime(gains.masterGain, now, 0.045);
    this.engineBus.gain.setTargetAtTime(gains.engineBusGain, now, 0.045);
    this.sfxBus.gain.setTargetAtTime(gains.sfxBusGain, now, 0.045);
    this.musicBus.gain.setTargetAtTime(gains.musicBusGain, now, 0.06);

    if (paused || this.mix.audioMuted || gains.masterGain <= 0.0005) {
      return;
    }

    // Procedural motorsport soundtrack pulse sequencer
    if (gains.musicBusGain > 0.001) {
      this.musicStepAccum += Math.min(dt, 0.1);
      if (this.musicStepAccum >= this.stepDurationSec) {
        this.musicStepAccum %= this.stepDurationSec;
        this.scheduleMusicStep(tel);
      }
    }

    this.burbleCooldown = Math.max(0, this.burbleCooldown - dt);

    const params = computeEngineAudioParams(tel);

    // Rhythmic ECU rev-limiter fuel-cut stutter when pegged at redline
    let limiterGainScale = 1.0;
    if (tel.revLimiterActive) {
      this.revLimiterClock = (this.revLimiterClock + dt * 11.5) % 1;
      limiterGainScale = this.revLimiterClock < 0.42 ? 0.28 : 1.0;
    } else {
      this.revLimiterClock = 0;
    }

    const pitchTau = tel.isShifting ? 0.022 : 0.036;
    this.oscSub?.frequency.setTargetAtTime(params.subFreqHz, now, pitchTau);
    this.oscCore?.frequency.setTargetAtTime(params.coreFreqHz, now, pitchTau);
    this.oscGrowl?.frequency.setTargetAtTime(params.growlFreqHz, now, pitchTau);

    this.engineFilter1?.frequency.setTargetAtTime(params.filterCutoffHz, now, 0.035);
    this.engineFilter2?.frequency.setTargetAtTime(params.filterCutoffHz * 1.38, now, 0.035);
    this.engineGain?.gain.setTargetAtTime(params.engineGain * limiterGainScale, now, 0.026);

    // Warm intake air roar
    this.intakeFilter?.frequency.setTargetAtTime(params.intakeFreqHz, now, 0.045);
    this.intakeGain?.gain.setTargetAtTime(params.intakeGain * limiterGainScale, now, 0.045);

    // Boost pressure tracking for shift exhaust thump, soft air flutter & overrun burble
    const rpmNorm = Math.max(0, Math.min(1, (tel.rpm - 950) / 7550));
    const targetBoost = tel.throttle > 0.35 ? rpmNorm * tel.throttle : 0;
    this.boostPressure += (targetBoost - this.boostPressure) * Math.min(1, dt * 4.0);

    const upshifted = tel.gear > this.prevGear && this.prevGear >= 1;
    const downshifted = tel.gear < this.prevGear && tel.gear >= 1 && tel.speedKmh > 12;
    const liftedOff =
      this.prevThrottle > 0.5 && tel.throttle < 0.14 && rpmNorm > 0.44 && this.burbleCooldown <= 0;

    if (upshifted) {
      const shiftStrength = Math.max(0.4, Math.min(1, 0.45 + this.boostPressure * 0.55));
      this.triggerShiftThump(shiftStrength, false);
      if (this.boostPressure > 0.42) {
        this.triggerAirFlutter(this.boostPressure);
      }
      this.boostPressure *= 0.25;
    } else if (downshifted) {
      this.triggerShiftThump(0.65, true);
    } else if (liftedOff) {
      if (this.boostPressure > 0.45) {
        this.triggerAirFlutter(this.boostPressure * 0.85);
      }
      this.triggerOverrunBurble(Math.min(1, rpmNorm));
      this.burbleCooldown = 0.65;
      this.boostPressure *= 0.28;
    }

    this.prevThrottle = tel.throttle;
    this.prevGear = tel.gear;

    // Dual-layer asphalt rubber scrub + soft warm tyre howl + speed wind & turbo air-spool
    this.scrubFilter?.frequency.setTargetAtTime(params.scrubFreqHz, now, 0.045);
    this.scrubGain?.gain.setTargetAtTime(params.scrubGain, now, 0.045);
    this.howlFilter?.frequency.setTargetAtTime(params.howlFreqHz, now, 0.05);
    this.howlGain?.gain.setTargetAtTime(params.howlGain, now, 0.05);
    this.windFilter?.frequency.setTargetAtTime(params.windFreqHz, now, 0.08);
    this.windGain?.gain.setTargetAtTime(params.windGain, now, 0.08);
    this.turboSpoolFilter?.frequency.setTargetAtTime(params.turboSpoolFreqHz, now, 0.05);
    this.turboSpoolGain?.gain.setTargetAtTime(params.turboSpoolGain * limiterGainScale, now, 0.05);
  }

  public triggerRepairSound(): void {
    if (!this.ctx || !this.sfxBus || !this.pinkNoiseBuffer || this.mix.audioMuted) return;
    const now = this.ctx.currentTime;

    // 1. Two crisp pneumatic pit-crew ratchet pulses (warm band-passed bursts, never harsh)
    for (const offset of [0.0, 0.24]) {
      const t0 = now + offset;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.pinkNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(540, t0);
      bp.frequency.exponentialRampToValueAtTime(860, t0 + 0.14);
      bp.Q.value = 2.4;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.16);
      noise.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      noise.start(t0, Math.random() * 1.2, 0.17);
    }

    // 2. Smooth rising precision scan sweep + warm restored chime
    const scanOsc = this.ctx.createOscillator();
    const scanGain = this.ctx.createGain();
    scanOsc.type = 'triangle';
    scanOsc.frequency.setValueAtTime(220, now + 0.04);
    scanOsc.frequency.exponentialRampToValueAtTime(480, now + 0.85);
    scanGain.gain.setValueAtTime(0.001, now + 0.04);
    scanGain.gain.linearRampToValueAtTime(0.075, now + 0.16);
    scanGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.92);
    scanOsc.connect(scanGain);
    scanGain.connect(this.sfxBus);
    scanOsc.start(now + 0.04);
    scanOsc.stop(now + 0.95);

    const chime = this.ctx.createOscillator();
    const chimeGain = this.ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(523.25, now + 0.9); // Clean C5 confirmation note
    chimeGain.gain.setValueAtTime(0.001, now + 0.9);
    chimeGain.gain.linearRampToValueAtTime(0.09, now + 0.93);
    chimeGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.26);
    chime.connect(chimeGain);
    chimeGain.connect(this.sfxBus);
    chime.start(now + 0.9);
    chime.stop(now + 1.28);
  }

  public dispose(): void {
    try {
      this.oscSub?.stop();
      this.oscCore?.stop();
      this.oscGrowl?.stop();
      this.noiseSource?.stop();
      this.ctx?.close();
    } catch {
      // Ignore already-stopped nodes
    }
    this.ctx = null;
    this.pinkNoiseBuffer = null;
    this.unlocked = false;
  }
}
