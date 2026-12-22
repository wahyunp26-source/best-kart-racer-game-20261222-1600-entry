// items.js — item boxes, comeback weighting and item effects.
//
// The further back you are, the stronger the item you pull: leaders get
// defence, last place gets the race-changing toys. Every hit spins a kart
// exactly once — a shield eats the hit, and a kart already spinning
// cannot be re-spun. Pure logic: no DOM.

import { SEG_LEN } from "./track.js";
import { grantBoost } from "./kart.js";

export const ITEMS = {
  turbo: {
    id: "turbo", name: "TURBO", icon: "▲", color: "#ff8a3d",
    blurb: "Instant orange boost",
  },
  shield: {
    id: "shield", name: "BUBBLE SHIELD", icon: "◎", color: "#3ad6ff",
    blurb: "Blocks one hit for 8s",
  },
  oil: {
    id: "oil", name: "OIL SLICK", icon: "●", color: "#b18cff",
    blurb: "Dropped behind you — spins whoever touches it",
  },
  gull: {
    id: "gull", name: "SEEKER GULL", icon: "➤", color: "#ffe45e",
    blurb: "A very determined seagull homes in on the kart ahead",
  },
  triple: {
    id: "triple", name: "TRIPLE TURBO", icon: "▲▲", color: "#ff5347",
    blurb: "Three boosts in a row — the comeback special",
  },
};

/**
 * Comeback table: weights per race position (1st .. 8th).
 * Front-runners mostly defend; the back of the field gets the weapons.
 */
export const ITEM_WEIGHTS = [
  { turbo: 2, shield: 6, oil: 5, gull: 0, triple: 0 }, // 1st
  { turbo: 3, shield: 4, oil: 4, gull: 2, triple: 0 }, // 2nd
  { turbo: 4, shield: 3, oil: 3, gull: 4, triple: 0 }, // 3rd
  { turbo: 4, shield: 2, oil: 2, gull: 5, triple: 1 }, // 4th
  { turbo: 4, shield: 2, oil: 2, gull: 5, triple: 2 }, // 5th
  { turbo: 3, shield: 1, oil: 1, gull: 5, triple: 4 }, // 6th
  { turbo: 2, shield: 1, oil: 1, gull: 4, triple: 6 }, // 7th
  { turbo: 1, shield: 1, oil: 0, gull: 4, triple: 8 }, // 8th
];

export function rollItem(position, rand = Math.random) {
  const weights = ITEM_WEIGHTS[Math.max(1, Math.min(8, position)) - 1];
  let total = 0;
  for (const id of Object.keys(weights)) total += weights[id];
  let pick = rand() * total;
  for (const [id, weight] of Object.entries(weights)) {
    pick -= weight;
    if (pick <= 0 && weight > 0) return id;
  }
  return "turbo";
}

/**
 * Try to spin a kart. Returns "spun", "blocked" (shield ate it) or
 * "immune" (already spinning — one hit, one spin, never a chain).
 */
export function hitKart(kart, spinSeconds = 1.25) {
  if (kart.spinT > 0) return "immune";
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    return "blocked";
  }
  kart.spinT = spinSeconds;
  kart.boostT = 0;
  kart.boostTier = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
  return "spun";
}

/**
 * Use the held item. World effects (oil, gull) are returned as entity
 * descriptors for the caller to spawn; instant effects apply directly.
 */
export function useItem(kart) {
  const id = kart.item;
  if (!id || kart.itemRollT > 0) return null;
  kart.item = null;
  switch (id) {
    case "turbo":
      grantBoost(kart, 2, 1.5);
      return { kind: "boost", tier: 2 };
    case "triple":
      kart.tripleLeft = 2; // two more boosts queued behind this one
      kart.tripleT = 1.45;
      grantBoost(kart, 2, 1.5);
      return { kind: "boost", tier: 2 };
    case "shield":
      kart.shieldT = 8;
      return { kind: "shield" };
    case "oil":
      return { kind: "oil", z: kart.z - SEG_LEN * 1.4, offset: kart.offset, owner: kart.name };
    case "gull":
      return {
        kind: "gull", z: kart.z + SEG_LEN * 1.2, offset: kart.offset,
        speed: 0, owner: kart.name, life: 6,
      };
    default:
      return null;
  }
}

/** Queued triple-turbo boosts tick down inside the kart step loop. */
export function stepTriple(kart, dt) {
  if (!kart.tripleLeft) return false;
  kart.tripleT -= dt;
  if (kart.tripleT <= 0) {
    kart.tripleLeft -= 1;
    kart.tripleT = 1.45;
    grantBoost(kart, 2, 1.5);
    return true;
  }
  return false;
}

/**
 * Advance a seeker gull: it accelerates past kart speed and steers its
 * offset toward the nearest kart ahead of it. Returns the kart it hit,
 * or null. The owner can never be targeted.
 */
export function stepGull(gull, karts, dt) {
  gull.life -= dt;
  gull.speed = Math.min(SEG_LEN * 58, gull.speed + SEG_LEN * 110 * dt);
  let target = null;
  let bestGap = Infinity;
  for (const kart of karts) {
    if (kart.name === gull.owner || kart.finished) continue;
    const gap = kart.z - gull.z;
    if (gap > -SEG_LEN && gap < SEG_LEN * 90 && gap < bestGap) {
      bestGap = gap;
      target = kart;
    }
  }
  if (target) {
    const want = target.offset;
    gull.offset += Math.max(-dt * 2.6, Math.min(dt * 2.6, want - gull.offset));
    if (Math.abs(target.z - gull.z) < SEG_LEN * 0.9 &&
        Math.abs(target.offset - gull.offset) < 0.34) {
      return target;
    }
  }
  gull.z += gull.speed * dt;
  return null;
}

/** Oil slicks live for a while, then evaporate in the harbour sun. */
export function stepOil(oil, dt) {
  oil.life -= dt;
  return oil.life > 0;
}

export function oilHitsKart(oil, kart) {
  return (
    kart.name !== oil.owner &&
    Math.abs(kart.z - oil.z) < SEG_LEN * 0.8 &&
    Math.abs(kart.offset - oil.offset) < 0.3
  );
}
