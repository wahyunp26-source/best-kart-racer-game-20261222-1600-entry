// Race logic tests: grid, checkpoint lap gate, positions, AI sanity,
// and a full simulated race to prove the loop completes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createKart, stepKart, KART_COLORS } from "../game/src/kart.js";
import { buildTrack, TRACKS, segmentAt } from "../game/src/track.js";
import {
  RIVAL_NAMES, placeOnGrid, updateLapGate, updatePositions,
  quarterAt, formatTime, ordinal,
} from "../game/src/race.js";
import { aiInput, rivalSkill } from "../game/src/ai.js";

const track = buildTrack(TRACKS[0]);

test("grid: 8 karts, player last, staggered behind the line", () => {
  const karts = RIVAL_NAMES.map((name, i) =>
    createKart({ name, color: KART_COLORS[i + 1], skill: rivalSkill(i) }));
  karts.push(createKart({ name: "YOU", color: KART_COLORS[0], isPlayer: true }));
  placeOnGrid(karts);
  assert.equal(karts.length, 8);
  assert.ok(karts.every((k) => k.z < 0));
  assert.ok(karts[7].z < karts[0].z);
  assert.equal(new Set(karts.map((k) => k.offset)).size, 2); // two columns
});

test("lap gate needs checkpoints in order; 3 laps finishes", () => {
  const kart = createKart({ name: "T", color: {} });
  const L = track.length;
  const drive = (z) => { kart.z = z; return updateLapGate(kart, L); };
  // Teleporting straight to the line must not count a lap.
  assert.equal(drive(L * 0.99), null);
  assert.equal(kart.lap, 1);
  kart.z = 0; kart.checkpoint = 0;
  assert.equal(drive(L * 0.3), null); // checkpoint 1
  assert.equal(drive(L * 0.55), null); // checkpoint 2
  assert.equal(drive(L * 0.8), null); // checkpoint 3
  assert.equal(drive(L * 1.01), "lap");
  assert.equal(kart.lap, 2);
  drive(L * 1.3); drive(L * 1.55); drive(L * 1.8);
  assert.equal(drive(L * 2.01), "lap");
  drive(L * 2.3); drive(L * 2.55); drive(L * 2.8);
  assert.equal(drive(L * 3.01), "finish");
  assert.equal(kart.finished, true);
});

test("positions follow race distance; finished karts rank by time", () => {
  const a = createKart({ name: "A", color: {} });
  const b = createKart({ name: "B", color: {} });
  const c = createKart({ name: "C", color: {} });
  a.z = 500; b.z = 900; c.z = 100;
  updatePositions([a, b, c]);
  assert.deepEqual([a.position, b.position, c.position], [2, 1, 3]);
  c.finished = true; c.finishTime = 90;
  a.finished = true; a.finishTime = 95;
  updatePositions([a, b, c]);
  assert.deepEqual([c.position, a.position, b.position], [1, 2, 3]);
});

test("quarterAt and formatting helpers", () => {
  const L = track.length;
  assert.equal(quarterAt(0, L), 0);
  assert.equal(quarterAt(L * 0.26, L), 1);
  assert.equal(quarterAt(L * 0.76, L), 3);
  assert.equal(quarterAt(-10, L), 3);
  assert.equal(formatTime(67.42), "1:07.420");
  assert.equal(formatTime(null), "--:--.---");
  assert.equal(ordinal(1), "1st");
  assert.equal(ordinal(8), "8th");
});

test("both circuits build with a shortcut and item rows", () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    assert.ok(t.totalSegs > 500, `${def.name} segments ${t.totalSegs}`);
    assert.ok(t.shortcutRange, `${def.name} has a dock shortcut`);
    assert.ok(t.itemRows.length >= 6, `${def.name} item rows ${t.itemRows.length}`);
    assert.equal(t.segments[0].arch, true);
  }
});

test("AI rivals complete a full 3-lap race without getting stuck", () => {
  const karts = RIVAL_NAMES.map((name, i) =>
    createKart({ name, color: KART_COLORS[i + 1], skill: rivalSkill(i) }));
  const player = createKart({ name: "YOU", color: KART_COLORS[0], isPlayer: true });
  karts.push(player);
  placeOnGrid(karts);
  const dt = 1 / 60;
  let time = 0;
  // Player drives a simple competent line: gas, steer to inside of bend.
  while (time < 240 && !karts.every((k) => k.finished)) {
    time += dt;
    for (const kart of karts) {
      let drive;
      if (kart.isPlayer) {
        const seg = segmentAt(track, kart.z + 200 * 12);
        drive = {
          steer: Math.max(-1, Math.min(1, (Math.sign(seg.curve) * 0.5 - kart.offset) * 2.2)),
          gas: true, brake: Math.abs(seg.curve) > 3.6 && kart.speed > 5200,
          drift: Math.abs(seg.curve) > 2.4,
        };
      } else {
        drive = aiInput(kart, { track, playerZ: player.z, oils: [], time });
      }
      stepKart(kart, drive, segmentAt(track, kart.z), dt);
      if (updateLapGate(kart, track.length) === "finish") kart.finishTime = time;
    }
    updatePositions(karts);
  }
  assert.ok(karts.every((k) => k.finished), `finished: ${karts.map((k) => k.finished).join(",")}`);
  assert.ok(time > 45 && time < 200, `race time ${time.toFixed(1)}s`);
  const times = karts.map((k) => k.finishTime);
  assert.ok(Math.max(...times) - Math.min(...times) < 45, "field stays a race, not a parade");
});
