// kart.js — kart state and driving physics for Sunset Harbor GP.
//
// One step function drives both the player and the AI rivals, so a rival
// obeys exactly the same acceleration, drift and spin rules as you do.
// Pure logic: no DOM. Node tests import this file directly.

import { SEG_LEN, onShortcut } from "./track.js";

export const MAX_SPEED = SEG_LEN * 40; // world units per second, flat out (~19s laps)
export const BOOST_SPEED = MAX_SPEED * 1.32;
export const OFFROAD_LIMIT = MAX_SPEED * 0.34;
export const ACCEL = MAX_SPEED / 3.4; // 0 to top speed in ~3.4 s
export const BRAKE = -MAX_SPEED * 0.9;
export const COAST = -MAX_SPEED / 6;
export const CENTRIFUGAL = 0.31; // how hard bends throw you outward
export const DRIFT_MIN_SPEED = MAX_SPEED * 0.42;
export const DRIFT_BLUE_AT = 0.65; // seconds of drift for a blue boost
export const DRIFT_ORANGE_AT = 1.35; // seconds of drift for an orange boost

export const KART_COLORS = [
  { id: "coral", name: "Coral", body: "#ff5347", dark: "#c22e24", helmet: "#ffd23f" },
  { id: "teal", name: "Teal", body: "#12c2b8", dark: "#0a7d78", helmet: "#ffffff" },
  { id: "violet", name: "Violet", body: "#8b5cf6", dark: "#5b34b8", helmet: "#ffe45e" },
  { id: "lime", name: "Lime", body: "#8fe03a", dark: "#57971c", helmet: "#173a5e" },
  { id: "pink", name: "Pink", body: "#ff6fb5", dark: "#c73d82", helmet: "#ffffff" },
  { id: "sky", name: "Sky", body: "#3aa0ff", dark: "#1c62b8", helmet: "#ff8a3d" },
  { id: "gold", name: "Gold", body: "#ffb62e", dark: "#c77f0a", helmet: "#7a2ea0" },
  { id: "mint", name: "Mint", body: "#3fe0a8", dark: "#1c9a6e", helmet: "#ff5347" },
];

export function createKart({ name, color, isPlayer = false, skill = 0.9 }) {
  return {
    name,
    color,
    isPlayer,
    skill, // AI pace factor 0..1 (unused for the player)
    z: 0, // total race distance in world units (grid is negative)
    offset: 0, // lateral position: -1..1 is road, beyond is off-road
    speed: 0,
    steerVis: 0, // smoothed steering for the sprite lean
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    boostT: 0, // seconds of boost remaining
    boostTier: 0, // 1 = blue, 2 = orange / turbo item
    shieldT: 0,
    spinT: 0, // seconds of spin-out remaining
    spinAngle: 0,
    item: null, // held item id
    itemRollT: 0, // roulette timer after a pickup
    finished: false,
    finishTime: null,
    checkpoint: 0, // last quarter-track checkpoint passed this lap
    lap: 1,
    position: 8,
    offroad: false,
    onDock: false,
    bumpT: 0,
  };
}

export const speedPercent = (kart) => kart.speed / MAX_SPEED;
export const displayKmh = (kart) => Math.round(speedPercent(kart) * 118);

/** Which drift tier a charge time has reached: 0 none, 1 blue, 2 orange. */
export function driftTier(charge) {
  if (charge >= DRIFT_ORANGE_AT) return 2;
  if (charge >= DRIFT_BLUE_AT) return 1;
  return 0;
}

/** Grant a boost. A stronger boost replaces, a weaker one only extends. */
export function grantBoost(kart, tier, seconds) {
  if (tier >= kart.boostTier || kart.boostT <= 0) kart.boostTier = tier;
  kart.boostT = Math.max(kart.boostT, seconds);
}

/**
 * Advance one kart by dt seconds.
 * input: { steer: -1..1, gas: bool, brake: bool, drift: bool }
 * seg:   the track segment under the kart (for curve + shortcut checks)
 * Returns event flags the caller turns into sound / particles / banners.
 */
export function stepKart(kart, input, seg, dt) {
  const events = { driftReleased: 0, enteredDock: false, leftDock: false };
  const pct = speedPercent(kart);
  const dx = dt * 2.1 * Math.min(1, pct + 0.25); // steering authority
  const wasDock = kart.onDock;
  kart.onDock = onShortcut(seg, kart.offset);
  kart.offroad = Math.abs(kart.offset) > 1 && !kart.onDock;
  if (kart.onDock && !wasDock) events.enteredDock = true;
  if (!kart.onDock && wasDock) events.leftDock = true;

  // --- spin-out: no control, speed bleeds away, kart rotates ----------
  if (kart.spinT > 0) {
    kart.spinT = Math.max(0, kart.spinT - dt);
    kart.spinAngle += dt * 14;
    kart.speed = Math.max(0, kart.speed + COAST * 3.4 * dt);
    kart.drifting = false;
    kart.driftCharge = 0;
    kart.z += kart.speed * dt;
    return events;
  }
  kart.spinAngle = 0;

  // --- drift state ------------------------------------------------------
  const wantDrift =
    input.drift && input.steer !== 0 && kart.speed > DRIFT_MIN_SPEED && !kart.offroad;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = Math.sign(input.steer);
    kart.driftCharge = 0;
  }
  if (kart.drifting) {
    if (!input.drift || kart.speed <= DRIFT_MIN_SPEED * 0.7) {
      const tier = driftTier(kart.driftCharge);
      if (tier > 0) {
        grantBoost(kart, tier, tier === 2 ? 1.15 : 0.65);
        events.driftReleased = tier;
      }
      kart.drifting = false;
      kart.driftCharge = 0;
    } else {
      // Holding the drift direction charges faster; counter-steering
      // keeps the slide alive but charges slowly.
      const aligned = Math.sign(input.steer) === kart.driftDir;
      kart.driftCharge += dt * (aligned ? 1 : 0.45);
    }
  }

  // --- steering ---------------------------------------------------------
  const steerPower = kart.drifting ? 1.45 : 1;
  kart.offset += input.steer * dx * steerPower;
  // Centrifugal force pushes the kart to the outside of the bend.
  kart.offset -= dx * pct * seg.curve * CENTRIFUGAL * (kart.drifting ? 0.55 : 1);
  kart.offset = Math.max(-2.4, Math.min(2.4, kart.offset));
  kart.steerVis += ((kart.drifting ? kart.driftDir : input.steer) - kart.steerVis) * Math.min(1, dt * 10);

  // --- longitudinal speed ----------------------------------------------
  const topSpeed = kart.boostT > 0 ? BOOST_SPEED : MAX_SPEED;
  if (input.gas) kart.speed += ACCEL * dt * (kart.boostT > 0 ? 1.7 : 1);
  else if (input.brake) kart.speed += BRAKE * dt;
  else kart.speed += COAST * dt;
  if (kart.drifting) kart.speed -= MAX_SPEED * 0.045 * dt; // scrub
  if (kart.offroad && kart.speed > OFFROAD_LIMIT) {
    // Waterlogged pier boards: speed is dragged down to the off-road cap
    // faster than the engine can fight it.
    kart.speed = Math.max(OFFROAD_LIMIT, kart.speed - MAX_SPEED * 0.8 * dt);
  }
  kart.speed = Math.max(0, Math.min(topSpeed, kart.speed));

  // --- timers + advance --------------------------------------------------
  if (kart.boostT > 0) {
    kart.boostT = Math.max(0, kart.boostT - dt);
    if (kart.boostT === 0) kart.boostTier = 0;
  }
  if (kart.shieldT > 0) kart.shieldT = Math.max(0, kart.shieldT - dt);
  if (kart.bumpT > 0) kart.bumpT = Math.max(0, kart.bumpT - dt);

  // The dock is a genuine cut across the hairpin: while you hold the
  // narrow plank line you cover ground 22% faster than the road route.
  const dockBonus = kart.onDock ? 1.22 : 1;
  kart.z += kart.speed * dt * dockBonus;
  return events;
}
