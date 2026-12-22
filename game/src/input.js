// input.js — keyboard + mouse controls for Sunset Harbor GP.
//
// Drive: arrows / WASD. Drift: Shift or Space. Item: E or Ctrl.
// Mouse: hold to accelerate, move left/right of centre to steer.
// Pause: P or Esc. Mute: M. Restart after finish: Enter.

export class Input {
  constructor(target = window) {
    this.keys = new Set();
    this.mouseDown = false;
    this.mouseX = 0.5; // 0..1 across the window
    this.pressed = new Set(); // edge-triggered, cleared each frame
    this.onFirstGesture = null;

    target.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
        e.preventDefault();
      }
      if (!this.keys.has(key)) this.pressed.add(key);
      this.keys.add(key);
      this.gesture();
    });
    target.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    target.addEventListener("mousedown", (e) => {
      this.mouseDown = true;
      this.mouseX = e.clientX / Math.max(1, target.innerWidth);
      this.gesture();
    });
    target.addEventListener("mouseup", () => {
      this.mouseDown = false;
    });
    target.addEventListener("mousemove", (e) => {
      this.mouseX = e.clientX / Math.max(1, target.innerWidth);
    });
    target.addEventListener("blur", () => {
      this.keys.clear();
      this.mouseDown = false;
    });
  }

  gesture() {
    if (this.onFirstGesture) {
      const fn = this.onFirstGesture;
      this.onFirstGesture = null;
      fn();
    }
  }

  has(...keys) {
    return keys.some((k) => this.keys.has(k));
  }

  wasPressed(...keys) {
    return keys.some((k) => this.pressed.has(k));
  }

  /** Driving input for the player kart this frame. */
  drive() {
    let steer = 0;
    if (this.has("arrowleft", "a")) steer -= 1;
    if (this.has("arrowright", "d")) steer += 1;
    if (steer === 0 && this.mouseDown) {
      // Mouse steering: distance from centre, with a small dead zone.
      const off = (this.mouseX - 0.5) * 2;
      if (Math.abs(off) > 0.08) steer = Math.max(-1, Math.min(1, off * 1.6));
    }
    return {
      steer,
      gas: this.has("arrowup", "w") || this.mouseDown,
      brake: this.has("arrowdown", "s"),
      drift: this.has("shift", " "),
      useItem: this.wasPressed("e", "control"),
    };
  }

  endFrame() {
    this.pressed.clear();
  }
}
