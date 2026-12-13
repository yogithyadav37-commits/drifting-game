import type { IntroTimelineState } from './cinematicChoreography';

/**
 * Real-time Web Audio synthesizer for the Apex Drift cinematic intro:
 * - 0-2s: Dark nocturnal rumble + rising twin-turbo 20-car engine swell
 * - 2-5s: Layered inline-6 / rotary tandem drift chorus, tire screech & exhaust pops
 * - 5-6.5s: Rising sub-harmonic spiral tension riser
 * - 6.5s: Massive cinematic bass drop + metallic shimmer sweep for the logo punch-out
 */
export class CinematicIntroAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineOscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;

  private riserOsc: OscillatorNode | null = null;
  private riserGain: GainNode | null = null;

  private unlocked = false;
  private muted = false;
  private bassHitFired = false;
  private popCooldown = 0;

  public unlock(muted = false): void {
    this.muted = muted;
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;

      const ctx = new AudioCtor();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.72;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Soft waveshaper for rich motorsport exhaust growl
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 256 - 1;
        curve[i] = Math.tanh(x * 2.6);
      }
      shaper.curve = curve;

      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineFilter.Q.value = 2.4;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0001;

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 68;

      const oscB = ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.value = 102; // Fifth harmony (20-car RB26 + 13B chorus)

      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 34;

      oscA.connect(shaper);
      oscB.connect(shaper);
      oscSub.connect(engineFilter);
      shaper.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      oscA.start();
      oscB.start();
      oscSub.start();

      // Stereo tire screech + wet asphalt spray noise bed
      const noiseLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1320;
      screechFilter.Q.value = 5.5;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0.0001;

      noiseSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(master);
      noiseSrc.start();

      // Cinematic tension riser for spiral circle smoke buildup (5.0-6.5s)
      const riserOsc = ctx.createOscillator();
      riserOsc.type = 'sine';
      riserOsc.frequency.value = 85;
      const riserGain = ctx.createGain();
      riserGain.gain.value = 0.0001;
      riserOsc.connect(riserGain);
      riserGain.connect(master);
      riserOsc.start();

      this.engineOscA = oscA;
      this.engineOscB = oscB;
      this.engineOscSub = oscSub;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.screechFilter = screechFilter;
      this.screechGain = screechGain;
      this.noiseSource = noiseSrc;
      this.riserOsc = riserOsc;
      this.riserGain = riserGain;
      this.unlocked = true;

      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // AudioContext unavailable in restricted headless contexts
    }
  }

  public reset(): void {
    this.bassHitFired = false;
    this.popCooldown = 0;
  }

  public update(state: IntroTimelineState, dt: number): void {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const t = state.storyTime;

    if (this.masterGain) {
      const fadeOut = 1 - state.fadeToMenu;
      this.masterGain.gain.setTargetAtTime(0.72 * fadeOut, now, 0.04);
    }

    // Engine chorus pitch & filter curve across the 4 story beats
    const rpmNorm =
      t < 2.0
        ? 0.18 + (t / 2.0) * 0.52
        : t < 5.0
          ? 0.72 + Math.sin(t * 3.4) * 0.12
          : t < 6.5
            ? 0.84 + ((t - 5.0) / 1.5) * 0.14
            : Math.max(0.25, 0.96 - (t - 6.5) * 0.48);

    if (this.engineOscA && this.engineOscB && this.engineOscSub && this.engineFilter && this.engineGain) {
      const baseHz = 56 + rpmNorm * 142;
      this.engineOscA.frequency.setTargetAtTime(baseHz, now, 0.04);
      this.engineOscB.frequency.setTargetAtTime(baseHz * 1.498, now, 0.04);
      this.engineOscSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.04);
      this.engineFilter.frequency.setTargetAtTime(240 + rpmNorm * 1650, now, 0.05);
      const gainTarget =
        t >= 6.5
          ? Math.max(0.02, 0.24 * (1 - (t - 6.5) / 1.2))
          : 0.06 + state.engineSwell * 0.24;
      this.engineGain.gain.setTargetAtTime(gainTarget, now, 0.05);
    }

    // Tire screech during S-curve tandem & spiral circle (1.9s..6.55s)
    if (this.screechGain && this.screechFilter) {
      const screechActive = t > 1.85 && t < 6.65;
      const screechLevel = screechActive
        ? 0.11 * Math.min(1, (t - 1.85) / 0.6) * (t > 6.35 ? Math.max(0, 1 - (t - 6.35) / 0.35) : 1)
        : 0.0001;
      this.screechGain.gain.setTargetAtTime(screechLevel, now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(
        1180 + Math.sin(t * 5.2) * 240 + (t > 5.0 ? 220 : 0),
        now,
        0.04
      );
    }

    // Rising sub-harmonic tension during 5.0-6.5s spiral smoke buildup
    if (this.riserOsc && this.riserGain) {
      if (t >= 4.9 && t < 6.52) {
        const u = Math.min(1, Math.max(0, (t - 4.9) / 1.6));
        this.riserOsc.frequency.setTargetAtTime(70 + u * 210, now, 0.04);
        this.riserGain.gain.setTargetAtTime(0.03 + u * 0.14, now, 0.04);
      } else {
        this.riserGain.gain.setTargetAtTime(0.0001, now, 0.04);
      }
    }

    // Periodic crisp titanium exhaust backfire pops during tandem S-curve drift
    this.popCooldown -= dt;
    if (t > 2.2 && t < 6.1 && this.popCooldown <= 0) {
      this.popCooldown = 0.55 + Math.random() * 0.65;
      this.triggerExhaustPop();
    }

    // 6.5s: Massive cinematic bass drop + metallic light sweep whoosh!
    if (t >= 6.5 && !this.bassHitFired) {
      this.bassHitFired = true;
      this.triggerLogoBassHit();
    }
  }

  private triggerExhaustPop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160 + Math.random() * 80, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.085);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private triggerLogoBassHit(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // 1) Deep cinematic sub-bass drop (110Hz -> 30Hz)
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(112, now);
    subOsc.frequency.exponentialRampToValueAtTime(30, now + 0.55);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.82, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 1.3);

    // 2) Crisp transient punch click
    const punchOsc = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punchOsc.type = 'sawtooth';
    punchOsc.frequency.setValueAtTime(240, now);
    punchOsc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    punchGain.gain.setValueAtTime(0.32, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    punchOsc.connect(punchGain);
    punchGain.connect(this.masterGain);
    punchOsc.start(now);
    punchOsc.stop(now + 0.18);

    // 3) Metallic high-pass shimmer sweep synced to the logo light glint
    const shimmerLen = Math.floor(this.ctx.sampleRate * 0.9);
    const buf = this.ctx.createBuffer(1, shimmerLen, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < shimmerLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.35));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3.2;
    bp.frequency.setValueAtTime(650, now);
    bp.frequency.exponentialRampToValueAtTime(4200, now + 0.45);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.85);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.24, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
    src.connect(bp);
    bp.connect(sGain);
    sGain.connect(this.masterGain);
    src.start(now);
  }

  public fadeOutAndStop(durationSec = 0.28): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, Math.max(0.03, durationSec * 0.3));
    } catch {
      // Ignore if context already closed
    }
  }

  public dispose(): void {
    try {
      this.engineOscA?.stop();
      this.engineOscB?.stop();
      this.engineOscSub?.stop();
      this.noiseSource?.stop();
      this.riserOsc?.stop();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Safe cleanup
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
