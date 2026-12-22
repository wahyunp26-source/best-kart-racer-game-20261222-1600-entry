// race.js — laps, checkpoints, positions and finish order.
//
// Position is pure race distance, but a lap only counts when the kart has
// passed the three quarter-track checkpoints in order, so cutting across
// the infield (or being spun backwards over the line) can never fake a
// lap. Pure logic: no DOM.

import { SEG_LEN } from "./track.js";

export const TOTAL_LAPS = 3;
export const FIELD_SIZE = 8;

export const RIVAL_NAMES = ["MARINA", "CAPTAIN", "PEARL", "DIESEL", "CORAL", "ANCHOR", "BREEZE"];

/** Grid slots: two columns, staggered. Player starts 8th, dead last. */
export function gridSlot(position) {
  const row = Math.floor((position - 1) / 2); // 0 = front row
  const col = (position - 1) % 2;
  return {
    z: -(row * SEG_LEN * 4.2 + SEG_LEN * 2.4),
    offset: col === 0 ? -0.42 : 0.42,
  };
}

export function placeOnGrid(karts) {
  karts.forEach((kart, i) => {
    const slot = gridSlot(i + 1);
    kart.z = slot.z;
    kart.offset = slot.offset;
    kart.speed = 0;
    kart.position = i + 1;
    kart.lap = 1;
    kart.checkpoint = 0;
  });
}

/** Which quarter of the circuit a distance falls in: 0, 1, 2 or 3. */
export function quarterAt(z, trackLength) {
  const within = ((z % trackLength) + trackLength) % trackLength;
  return Math.floor((within / trackLength) * 4) % 4;
}

/**
 * Feed a kart's current distance through the checkpoint gate.
 * Returns "lap" when a full lap completes, "finish" on the final lap,
 * or null. Checkpoints must be visited 1 -> 2 -> 3 -> line, in order.
 */
export function updateLapGate(kart, trackLength, totalLaps = TOTAL_LAPS) {
  if (kart.finished) return null;
  const quarter = quarterAt(kart.z, trackLength);
  if (quarter === (kart.checkpoint + 1) % 4) {
    kart.checkpoint = quarter;
    if (quarter === 0 && kart.z > 0) {
      // Crossed the line with every checkpoint visited.
      if (kart.lap >= totalLaps) {
        kart.finished = true;
        return "finish";
      }
      kart.lap += 1;
      return "lap";
    }
  }
  return null;
}

/** Sort by race distance and stamp 1..8 positions. Finished karts keep
 *  their finish order ahead of everyone still racing. */
export function updatePositions(karts) {
  const ordered = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.z - a.z;
  });
  ordered.forEach((kart, i) => {
    kart.position = i + 1;
  });
  return ordered;
}

export function ordinal(n) {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}

/** m:ss.mmm race clock, e.g. 1:07.420 */
export function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return "--:--.---";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  const whole = Math.floor(s);
  const ms = Math.floor((s - whole) * 1000);
  return `${m}:${String(whole).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

/** Gap in metres between two karts, for the standings tower. */
export function gapMetres(ahead, behind) {
  return Math.max(0, Math.round((ahead.z - behind.z) / SEG_LEN) * 4);
}
