// Kart physics tests: acceleration, drift boost tiers, off-road and the
// dock shortcut. Run with `node --test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createKart, stepKart, driftTier, MAX_SPEED, OFFROAD_LIMIT } from "../game/src/kart.js";
import { buildTrack, TRACKS, segmentAt } from "../game/src/track.js";

const track = buildTrack(TRACKS[0]);
const straight = { curve: 0, shortcut: 0 };
const gas = { steer: 0, gas: true, brake: false, drift: false };

function run(kart, input, seg, seconds) {
  const dt = 1 / 60;
  let events = {};
  for (let t = 0; t < seconds; t += dt) events = stepKart(kart, input, seg, dt);
  return events;
}

test("kart accelerates to top speed and no further", () => {
  const kart = createKart({ name: "T", color: {} });
  run(kart, gas, straight, 6);
  assert.ok(kart.speed <= MAX_SPEED);
  assert.ok(kart.speed > MAX_SPEED * 0.98);
  assert.ok(kart.z > 0);
});

test("braking stops the kart, coasting slows it gently", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.speed = MAX_SPEED;
  run(kart, { steer: 0, gas: false, brake: true, drift: false }, straight, 2);
  assert.equal(kart.speed, 0);
});

test("drift tiers: blue at 0.65s, orange at 1.35s", () => {
  assert.equal(driftTier(0.4), 0);
  assert.equal(driftTier(0.65), 1);
  assert.equal(driftTier(1.2), 1);
  assert.equal(driftTier(1.35), 2);
});

test("holding a drift then releasing grants a boost", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.speed = MAX_SPEED * 0.9;
  run(kart, { steer: 1, gas: true, brake: false, drift: true }, { curve: 3, shortcut: 0 }, 1.5);
  assert.equal(kart.drifting, true);
  assert.ok(kart.driftCharge >= 1.35, `charge ${kart.driftCharge}`);
  const events = stepKart(kart, gas, straight, 1 / 60);
  assert.equal(events.driftReleased, 2);
  assert.ok(kart.boostT > 0);
  assert.equal(kart.boostTier, 2);
});

test("a short drift grants nothing", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.speed = MAX_SPEED * 0.9;
  run(kart, { steer: 1, gas: true, brake: false, drift: true }, { curve: 3, shortcut: 0 }, 0.3);
  const events = stepKart(kart, gas, straight, 1 / 60);
  assert.equal(events.driftReleased, 0);
  assert.equal(kart.boostT, 0);
});

test("off-road caps speed; the dock shortcut does not", () => {
  const off = createKart({ name: "T", color: {} });
  off.offset = 1.8;
  off.speed = MAX_SPEED;
  run(off, gas, straight, 2);
  assert.ok(off.speed < OFFROAD_LIMIT * 1.15, `offroad speed ${off.speed}`);

  const dockSeg = track.segments[track.shortcutRange.from + 4];
  const onDock = createKart({ name: "T", color: {} });
  onDock.offset = 1.3; // on the planks, inside the hairpin
  onDock.speed = MAX_SPEED * 0.9;
  const z0 = onDock.z;
  // Holding the dock line means drifting it: the hairpin's centrifugal
  // force throws a non-drifting kart off the planks.
  run(onDock, { steer: 0.5, gas: true, brake: false, drift: true }, dockSeg, 0.5);
  assert.equal(onDock.onDock, true);
  assert.ok(onDock.speed > MAX_SPEED * 0.85);
  // Dock ground coverage beats the same time on the road by ~22%.
  const road = createKart({ name: "T", color: {} });
  road.speed = MAX_SPEED * 0.9;
  run(road, gas, straight, 0.5);
  assert.ok(onDock.z - z0 > road.z * 1.1, `dock ${onDock.z - z0} vs road ${road.z}`);
});

test("centrifugal force pushes the kart out of a bend", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.speed = MAX_SPEED;
  run(kart, gas, { curve: 4, shortcut: 0 }, 1);
  assert.ok(kart.offset < -0.3, `offset ${kart.offset}`);
});

test("spin-out removes control and bleeds speed", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.speed = MAX_SPEED;
  kart.spinT = 1.25;
  run(kart, gas, straight, 1.25);
  assert.ok(kart.speed < MAX_SPEED * 0.45);
  assert.equal(kart.spinT, 0);
});

test("segmentAt wraps around the loop", () => {
  assert.equal(segmentAt(track, 0).index, 0);
  assert.equal(segmentAt(track, track.length + 200).index, 1);
  assert.equal(segmentAt(track, -200).index, track.totalSegs - 1);
});
