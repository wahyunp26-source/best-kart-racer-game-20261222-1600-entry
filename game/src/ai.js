// ai.js — rival drivers for Sunset Harbor GP.
//
// Each rival picks a racing line through the bend ahead, brakes for the
// hairpin, drifts when the curve is strong, dodges oil it can see, and
// rubber-bands gently toward the player so the pack stays a race instead
// of a parade — capped, so a clean lap still pulls away. Pure logic.

import { SEG_LEN, curveAhead } from "./track.js";
import { MAX_SPEED } from "./kart.js";

/**
 * Decide one rival's input for this tick.
 * ctx: { track, playerZ, oils, time }
 * Returns { steer, gas, brake, drift, useItem }
 */
export function aiInput(kart, ctx) {
  const { track, playerZ, oils, time } = ctx;
  const curve = curveAhead(track, kart.z, 16);
  const bend = Math.abs(curve);

  // --- racing line: hug the inside of the bend, wander on straights ---
  let targetOffset = bend > 0.6 ? Math.sign(curve) * 0.55 : Math.sin(time * 0.35 + kart.skill * 17) * 0.45;

  // --- dodge a visible oil slick ---------------------------------------
  for (const oil of oils) {
    const gap = oil.z - kart.z;
    if (gap > 0 && gap < SEG_LEN * 22 && Math.abs(oil.offset - kart.offset) < 0.45) {
      targetOffset = oil.offset + (kart.offset >= oil.offset ? 0.85 : -0.85);
    }
  }
  targetOffset = Math.max(-0.92, Math.min(0.92, targetOffset));
  const steer = Math.max(-1, Math.min(1, (targetOffset - kart.offset) * 2.4));

  // --- pace: skill, bend braking and a capped rubber band --------------
  let pace = 0.86 + kart.skill * 0.13; // 0.86 .. 0.99 of top speed
  const gapToPlayer = playerZ - kart.z; // positive = rival behind player
  if (gapToPlayer > SEG_LEN * 60) pace += Math.min(0.045, gapToPlayer / (SEG_LEN * 4000));
  if (gapToPlayer < -SEG_LEN * 60) pace -= Math.min(0.04, -gapToPlayer / (SEG_LEN * 4500));

  const bendLimit = bend > 3.4 ? 0.58 : bend > 2.2 ? 0.72 : bend > 1.2 ? 0.86 : 1;
  const targetSpeed = MAX_SPEED * pace * bendLimit;
  const gas = kart.speed < targetSpeed;
  const brake = kart.speed > targetSpeed * 1.12 && bend > 2.2;

  // --- drift the strong bends, release into the straight ---------------
  const drift = bend > 2.0 && kart.speed > MAX_SPEED * 0.5 && Math.abs(steer) > 0.25;

  // --- items: use them after a human-ish delay --------------------------
  let useItem = false;
  if (kart.item && kart.itemRollT <= 0) {
    kart.aiItemT = (kart.aiItemT || 0) + 1 / 60;
    const delay = kart.item === "shield" ? 0.4 : 1.6 + kart.skill * 2.2;
    if (kart.aiItemT > delay) {
      useItem = true;
      kart.aiItemT = 0;
    }
  } else {
    kart.aiItemT = 0;
  }

  return { steer, gas, brake, drift, useItem };
}

/** Skill spread for the seven rivals: front of grid is quickest. */
export function rivalSkill(gridIndex) {
  // gridIndex 0..6 (player is index 7). Best rival ~0.97, tail ~0.78.
  return 0.97 - gridIndex * 0.032;
}
