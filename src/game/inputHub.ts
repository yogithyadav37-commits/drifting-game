import type { ControlInput } from './types';

export interface KeyBindings {
  throttle: string[];
  brake: string[];
  steerLeft: string[];
  steerRight: string[];
  handbrake: string[];
  clutchKick: string[];
  shiftUp: string[];
  shiftDown: string[];
  reset: string[];
  camera: string[];
  pause: string[];
  assistToggle: string[];
  timeOfDay: string[];
  repair: string[];
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  steerLeft: ['KeyA', 'ArrowLeft'],
  steerRight: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  clutchKick: ['ShiftLeft', 'ShiftRight'],
  shiftUp: ['KeyE'],
  shiftDown: ['KeyQ'],
  reset: ['KeyR'],
  camera: ['KeyC'],
  pause: ['Escape', 'KeyP'],
  assistToggle: ['KeyT'],
  timeOfDay: ['KeyN'],
  repair: ['KeyF'],
};

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export class InputHub {
  private heldCodes = new Set<string>();
  private justPressedCodes = new Set<string>();
  private prevGamepadButtons: boolean[] = [];
  private smoothedSteer = 0;
  private bindings: KeyBindings;
  private activeSource: 'keyboard' | 'gamepad' = 'keyboard';
  private enabled = true;

  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private readonly onKeyUp: (e: KeyboardEvent) => void;
  private readonly onBlur: () => void;
  private readonly onVisibilityChange: () => void;

  constructor(bindings: KeyBindings = DEFAULT_KEY_BINDINGS) {
    this.bindings = bindings;

    this.onKeyDown = (e: KeyboardEvent) => {
      // Ignore keyboard driving when typing in an input element
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (PREVENT_DEFAULT_CODES.has(e.code)) {
        e.preventDefault();
      }

      if (!this.heldCodes.has(e.code)) {
        this.justPressedCodes.add(e.code);
      }
      this.heldCodes.add(e.code);
      this.activeSource = 'keyboard';
    };

    this.onKeyUp = (e: KeyboardEvent) => {
      this.heldCodes.delete(e.code);
    };

    this.onBlur = () => {
      this.clearAll();
    };

    this.onVisibilityChange = () => {
      if (document.hidden) {
        this.clearAll();
      }
    };

    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearAll();
    }
  }

  public clearAll(): void {
    this.heldCodes.clear();
    this.justPressedCodes.clear();
    this.smoothedSteer = 0;
  }

  private isAnyHeld(codes: string[]): boolean {
    for (let i = 0; i < codes.length; i++) {
      if (this.heldCodes.has(codes[i])) return true;
    }
    return false;
  }

  private isAnyJustPressed(codes: string[]): boolean {
    for (let i = 0; i < codes.length; i++) {
      if (this.justPressedCodes.has(codes[i])) return true;
    }
    return false;
  }

  public poll(dt: number, steerSensitivity = 1.0): ControlInput {
    const pauseJustPressed = this.isAnyJustPressed(this.bindings.pause);

    if (!this.enabled) {
      this.justPressedCodes.clear();
      return {
        throttle: 0,
        brake: 0,
        steer: 0,
        handbrake: false,
        clutchKick: false,
        shiftUpJustPressed: false,
        shiftDownJustPressed: false,
        clutchKickJustPressed: false,
        resetJustPressed: false,
        cameraJustPressed: false,
        pauseJustPressed,
        assistToggleJustPressed: false,
        timeOfDayJustPressed: false,
        repairJustPressed: false,
        source: this.activeSource,
      };
    }

    // Keyboard state
    let throttle = this.isAnyHeld(this.bindings.throttle) ? 1 : 0;
    let brake = this.isAnyHeld(this.bindings.brake) ? 1 : 0;
    const left = this.isAnyHeld(this.bindings.steerLeft) ? 1 : 0;
    const right = this.isAnyHeld(this.bindings.steerRight) ? 1 : 0;
    const rawKeySteer = right - left;

    // Progressive keyboard steering ramp: short taps trim angle gently, longer holds commit proportionally
    const entryRate = 3.8 * steerSensitivity;
    const centerReturnRate = 11.5;
    if (rawKeySteer !== 0) {
      const target = rawKeySteer;
      if (Math.sign(target) !== Math.sign(this.smoothedSteer) && Math.abs(this.smoothedSteer) > 0.02) {
        // Controlled cross-center ramp so tapping countersteer never snaps straight to 100% lock
        const reverseRate = 7.5 * steerSensitivity;
        this.smoothedSteer += Math.sign(target) * Math.min(Math.abs(target - this.smoothedSteer), reverseRate * dt);
      } else {
        this.smoothedSteer += Math.sign(target - this.smoothedSteer) * Math.min(Math.abs(target - this.smoothedSteer), entryRate * dt);
      }
    } else {
      const decay = Math.min(Math.abs(this.smoothedSteer), centerReturnRate * dt);
      this.smoothedSteer -= Math.sign(this.smoothedSteer) * decay;
    }

    let steer = this.smoothedSteer;
    let handbrake = this.isAnyHeld(this.bindings.handbrake);
    let clutchKick = this.isAnyHeld(this.bindings.clutchKick);
    let shiftUpJustPressed = this.isAnyJustPressed(this.bindings.shiftUp);
    let shiftDownJustPressed = this.isAnyJustPressed(this.bindings.shiftDown);
    let clutchKickJustPressed = this.isAnyJustPressed(this.bindings.clutchKick);
    let resetJustPressed = this.isAnyJustPressed(this.bindings.reset);
    let cameraJustPressed = this.isAnyJustPressed(this.bindings.camera);
    let assistToggleJustPressed = this.isAnyJustPressed(this.bindings.assistToggle);
    const timeOfDayJustPressed = this.isAnyJustPressed(this.bindings.timeOfDay);
    const repairJustPressed = this.isAnyJustPressed(this.bindings.repair);
    let pauseEdge = pauseJustPressed;

    // Gamepad API polling (standard Xbox/DualSense mapping; guarded against strict iframe Permissions-Policy)
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      pad = pads[0] ?? null;
    } catch {
      pad = null;
    }
    if (pad && pad.connected) {
      const deadzone = 0.08;
      const axisX = Math.abs(pad.axes[0] ?? 0) > deadzone ? (pad.axes[0] ?? 0) : 0;
      const rt = pad.buttons[7]?.value ?? 0; // Right Trigger = Throttle
      const lt = pad.buttons[6]?.value ?? 0; // Left Trigger = Brake
      const btnA = pad.buttons[0]?.pressed ?? false; // A / Cross = Handbrake
      const btnB = pad.buttons[1]?.pressed ?? false; // B / Circle = Handbrake alt
      const btnLB = pad.buttons[4]?.pressed ?? false; // LB = Shift Down
      const btnRB = pad.buttons[5]?.pressed ?? false; // RB = Shift Up
      const btnX = pad.buttons[2]?.pressed ?? false; // X / Square = Clutch Kick
      const btnY = pad.buttons[3]?.pressed ?? false; // Y / Triangle = Camera
      const btnStart = pad.buttons[9]?.pressed ?? false; // Start = Pause
      const btnSelect = pad.buttons[8]?.pressed ?? false; // Select = Reset

      const padActive =
        Math.abs(axisX) > 0.09 || rt > 0.05 || lt > 0.05 || btnA || btnB || btnX || btnLB || btnRB || btnY;

      if (padActive) {
        this.activeSource = 'gamepad';
      }

      if (this.activeSource === 'gamepad') {
        // Apply slight nonlinear steering curve for precise center control
        const signedNorm = Math.sign(axisX) * Math.pow((Math.abs(axisX) - deadzone) / (1 - deadzone), 1.35);
        steer = axisX === 0 ? 0 : Math.max(-1, Math.min(1, signedNorm * steerSensitivity));
        throttle = Math.max(throttle, rt);
        brake = Math.max(brake, lt);
        handbrake = handbrake || btnA || btnB;
        clutchKick = clutchKick || btnX;
      }

      const wasPressed = (idx: number) => this.prevGamepadButtons[idx] ?? false;
      if (btnRB && !wasPressed(5)) shiftUpJustPressed = true;
      if (btnLB && !wasPressed(4)) shiftDownJustPressed = true;
      if (btnX && !wasPressed(2)) clutchKickJustPressed = true;
      if (btnY && !wasPressed(3)) cameraJustPressed = true;
      if (btnStart && !wasPressed(9)) pauseEdge = true;
      if (btnSelect && !wasPressed(8)) resetJustPressed = true;

      this.prevGamepadButtons = pad.buttons.map((b) => b.pressed);
    }

    // Consume single-frame keyboard edges
    this.justPressedCodes.clear();

    return {
      throttle,
      brake,
      steer,
      handbrake,
      clutchKick,
      shiftUpJustPressed,
      shiftDownJustPressed,
      clutchKickJustPressed,
      resetJustPressed,
      cameraJustPressed,
      pauseJustPressed: pauseEdge,
      assistToggleJustPressed,
      timeOfDayJustPressed,
      repairJustPressed,
      source: this.activeSource,
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
