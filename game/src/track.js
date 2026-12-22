// track.js — circuit definitions and segment building for Sunset Harbor GP.
//
// A track is a loop of fixed-length segments. Each segment carries a curve
// value (how hard the road bends), a world height for hills, roadside
// scenery, item-box positions and, on one hairpin per circuit, a wooden
// dock shortcut that cuts the corner if you dare to take it.
//
// Pure logic only: no DOM, no canvas. Node tests import this file directly.

export const SEG_LEN = 200; // world units per segment
export const RUMBLE = 3; // segments per colour band (kerb / lane rhythm)
export const ROAD_W = 2100; // half-width of the road in world units
export const DRAW_DIST = 120; // segments rendered ahead of the camera
export const CAM_H = 1150; // camera height above the road
export const CAM_DEPTH = 0.84; // 1 / tan(fov/2), pseudo-3D projection
export const PLAYER_Z = CAM_H * CAM_DEPTH; // camera-to-kart distance

/** Deterministic RNG so scenery is identical on every load. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);

/**
 * Circuit blueprints. Each section is [segments, curve, hill] where curve
 * is signed bend strength (positive bends right) and hill is the total
 * height change across the section. `shortcut: 1` marks the dock that
 * slices across the inside of that hairpin.
 */
export const TRACKS = [
  {
    id: "harbor",
    name: "SUNSET HARBOR",
    tagline: "Tropical port at golden hour — lighthouse, cranes and one very risky dock.",
    seed: 20261222,
    theme: "sunset",
    sections: [
      { n: 46, curve: 0, hill: 0 }, // start / finish straight under the arch
      { n: 40, curve: 1.6, hill: 14 }, // gentle right past the moored boats
      { n: 34, curve: 0, hill: -10 },
      { n: 52, curve: -2.6, hill: 22 }, // long left sweep up the breakwater
      { n: 30, curve: 0, hill: 6 },
      { n: 58, curve: 4.6, hill: -18, shortcut: 1 }, // dock hairpin (right)
      { n: 36, curve: -1.8, hill: 0 },
      { n: 44, curve: 2.4, hill: 30 }, // climb toward the crane yard
      { n: 44, curve: -3.2, hill: -8 }, // esses, first flick
      { n: 44, curve: 3.2, hill: -14 }, // esses, second flick
      { n: 38, curve: 0, hill: -26 }, // downhill plunge to the sea wall
      { n: 50, curve: -2.0, hill: 4 }, // final left onto the pier
      { n: 40, curve: 0.8, hill: 0 },
      { n: 44, curve: 0, hill: 0 }, // run to the line
    ],
  },
  {
    id: "neon",
    name: "NEON PIER NIGHT",
    tagline: "The same harbour after dark — tighter bends, neon kerbs, no mercy.",
    seed: 777001,
    theme: "night",
    sections: [
      { n: 42, curve: 0, hill: 0 },
      { n: 46, curve: -3.0, hill: 10 },
      { n: 30, curve: 1.2, hill: -16 },
      { n: 54, curve: 3.8, hill: 18 },
      { n: 34, curve: 0, hill: 0 },
      { n: 56, curve: -4.8, hill: -12, shortcut: -1 }, // dock hairpin (left)
      { n: 40, curve: 2.2, hill: 24 },
      { n: 40, curve: -2.8, hill: -20 },
      { n: 46, curve: 3.4, hill: 6 },
      { n: 46, curve: -3.4, hill: 6 },
      { n: 36, curve: 0, hill: -18 },
      { n: 48, curve: 2.6, hill: 0 },
      { n: 40, curve: -1.0, hill: 0 },
      { n: 42, curve: 0, hill: 0 },
    ],
  },
];

const SCENERY = ["palm", "crate", "lamp", "flag", "barrel", "palm", "lamp", "crate"];

/**
 * Build the segment loop for a track definition.
 * Returns { def, segments, length, totalSegs, itemRows, shortcutRange, mapPath }
 */
export function buildTrack(def) {
  const rng = mulberry32(def.seed);
  const segments = [];
  let y = 0;

  const pushSegment = (curve, y1, y2, shortcutSide) => {
    const index = segments.length;
    segments.push({
      index,
      curve,
      shortcut: shortcutSide || 0,
      p1: { y: y1, z: index * SEG_LEN },
      p2: { y: y2, z: (index + 1) * SEG_LEN },
      band: Math.floor(index / RUMBLE) % 2 === 0 ? "light" : "dark",
      sprites: [],
      boxes: [],
      arch: index === 0,
    });
  };

  for (const section of def.sections) {
    const enter = Math.floor(section.n * 0.3);
    const leave = Math.floor(section.n * 0.3);
    const hold = section.n - enter - leave;
    const startY = y;
    const endY = y + section.hill * 60;
    const total = enter + hold + leave;
    let done = 0;
    const add = (curveNow, shortcutSide) => {
      const y1 = easeInOut(startY, endY, done / total);
      const y2 = easeInOut(startY, endY, (done + 1) / total);
      pushSegment(curveNow, y1, y2, shortcutSide);
      done += 1;
    };
    for (let i = 0; i < enter; i++) add(easeIn(0, section.curve, i / enter), 0);
    for (let i = 0; i < hold; i++) add(section.curve, section.shortcut || 0);
    for (let i = 0; i < leave; i++) add(easeInOut(section.curve, 0, i / leave), 0);
    y = endY;
  }

  const totalSegs = segments.length;

  // Roadside scenery: deterministic, denser on straights so bends stay
  // readable, with a few landmark pieces placed by hand.
  for (let i = 8; i < totalSegs; i++) {
    const seg = segments[i];
    const roll = rng();
    if (roll < 0.34) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({
        type: SCENERY[Math.floor(rng() * SCENERY.length)],
        offset: side * (1.7 + rng() * 1.5),
        scale: 0.85 + rng() * 0.5,
      });
    }
    if (roll > 0.93) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({ type: "boat", offset: side * (4.2 + rng() * 2.4), scale: 1.1 + rng() });
    }
  }
  const landmark = (at, type, offset, scale) => {
    const seg = segments[((at % totalSegs) + totalSegs) % totalSegs];
    seg.sprites.push({ type, offset, scale });
  };
  landmark(38, "lighthouse", -3.4, 2.6);
  landmark(Math.floor(totalSegs * 0.42), "crane", 3.6, 2.4);
  landmark(Math.floor(totalSegs * 0.68), "crane", -3.8, 2.2);
  landmark(Math.floor(totalSegs * 0.86), "lighthouse", 3.6, 2.2);
  for (let i = 0; i < totalSegs; i += 150) landmark(i + 75, "banner", 0, 1);

  // Item-box rows: four boxes across the road, roughly every 85 segments.
  const itemRows = [];
  for (let i = 64; i < totalSegs - 20; i += 85) {
    segments[i].boxes = [-0.66, -0.22, 0.22, 0.66];
    itemRows.push(i);
  }

  // The shortcut range, for HUD hints and tests.
  let shortcutRange = null;
  for (const seg of segments) {
    if (seg.shortcut !== 0) {
      if (!shortcutRange) shortcutRange = { from: seg.index, to: seg.index, side: seg.shortcut };
      shortcutRange.to = seg.index;
    }
  }

  return {
    def,
    segments,
    totalSegs,
    length: totalSegs * SEG_LEN,
    itemRows,
    shortcutRange,
    mapPath: buildMapPath(segments),
  };
}

/** Integrate the curve values into a 2D outline for the minimap. */
export function buildMapPath(segments) {
  const points = [];
  let heading = -Math.PI / 2;
  let x = 0;
  let z = 0;
  for (let i = 0; i < segments.length; i++) {
    if (i % 4 === 0) points.push({ x, z, seg: i });
    heading += segments[i].curve * 0.014;
    x += Math.cos(heading);
    z += Math.sin(heading);
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  return { points, minX, maxX, minZ, maxZ };
}

/** Segment containing world distance z (wraps around the loop). */
export function segmentAt(track, z) {
  const n = track.totalSegs;
  const idx = ((Math.floor(z / SEG_LEN) % n) + n) % n;
  return track.segments[idx];
}

/** Curve strength a few segments ahead — AI braking and drift hints. */
export function curveAhead(track, z, lookSegs = 14) {
  let worst = 0;
  for (let i = 0; i < lookSegs; i++) {
    const seg = segmentAt(track, z + i * SEG_LEN);
    if (Math.abs(seg.curve) > Math.abs(worst)) worst = seg.curve;
  }
  return worst;
}

/** True when offset sits on the wooden dock shortcut of this segment. */
export function onShortcut(seg, offset) {
  if (!seg || seg.shortcut === 0) return false;
  // The dock is a narrow plank strip just outside the kerb on the inside
  // of the hairpin: faster than the road, far less forgiving.
  return seg.shortcut > 0
    ? offset > 1.02 && offset < 1.62
    : offset < -1.02 && offset > -1.62;
}
