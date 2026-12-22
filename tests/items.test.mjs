// Item tests: comeback weighting, one-hit-one-spin, shield, seeker gull.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createKart } from "../game/src/kart.js";
import { rollItem, useItem, hitKart, stepGull, oilHitsKart, ITEM_WEIGHTS } from "../game/src/items.js";
import { mulberry32, SEG_LEN } from "../game/src/track.js";

test("leaders never pull weapons; last place pulls the big toys", () => {
  assert.equal(ITEM_WEIGHTS[0].gull, 0);
  assert.equal(ITEM_WEIGHTS[0].triple, 0);
  const rng = mulberry32(42);
  const firstPulls = new Set();
  for (let i = 0; i < 400; i++) firstPulls.add(rollItem(1, rng));
  assert.ok(!firstPulls.has("gull") && !firstPulls.has("triple"));

  let triples = 0;
  for (let i = 0; i < 400; i++) if (rollItem(8, rng) === "triple") triples++;
  assert.ok(triples > 120, `last place triple-turbo rate ${triples}/400`);
});

test("one hit spins exactly once; shield eats a hit", () => {
  const kart = createKart({ name: "T", color: {} });
  assert.equal(hitKart(kart), "spun");
  assert.ok(kart.spinT > 0);
  assert.equal(hitKart(kart), "immune"); // no chain-spinning
  kart.spinT = 0;
  kart.shieldT = 8;
  assert.equal(hitKart(kart), "blocked");
  assert.equal(kart.spinT, 0);
  assert.equal(kart.shieldT, 0); // shield consumed
});

test("turbo and triple turbo grant boosts, triple queues two more", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.item = "turbo";
  assert.equal(useItem(kart).kind, "boost");
  assert.ok(kart.boostT > 0);
  assert.equal(kart.item, null);

  kart.item = "triple";
  useItem(kart);
  assert.equal(kart.tripleLeft, 2);
});

test("oil drops behind, gull launches ahead", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.z = 10000;
  kart.item = "oil";
  const oil = useItem(kart);
  assert.ok(oil.z < kart.z);
  kart.item = "gull";
  const gull = useItem(kart);
  assert.ok(gull.z > kart.z);
  assert.equal(gull.owner, "T");
});

test("seeker gull homes onto the kart ahead and hits it", () => {
  const owner = createKart({ name: "YOU", color: {} });
  const target = createKart({ name: "MARINA", color: {} });
  target.z = SEG_LEN * 30;
  target.offset = 0.6;
  const gull = { z: 0, offset: -0.6, speed: 0, owner: "YOU", life: 6 };
  let hit = null;
  for (let t = 0; t < 6 && !hit; t += 1 / 60) {
    hit = stepGull(gull, [owner, target], 1 / 60);
  }
  assert.equal(hit, target);
});

test("oil hits others, never its owner", () => {
  const oil = { z: 5000, offset: 0.2, owner: "YOU", life: 10 };
  const me = createKart({ name: "YOU", color: {} });
  me.z = 5000; me.offset = 0.2;
  const rival = createKart({ name: "PEARL", color: {} });
  rival.z = 5050; rival.offset = 0.25;
  assert.equal(oilHitsKart(oil, me), false);
  assert.equal(oilHitsKart(oil, rival), true);
});

test("roulette blocks item use until it settles", () => {
  const kart = createKart({ name: "T", color: {} });
  kart.item = "turbo";
  kart.itemRollT = 0.9;
  assert.equal(useItem(kart), null);
  assert.equal(kart.item, "turbo");
});
