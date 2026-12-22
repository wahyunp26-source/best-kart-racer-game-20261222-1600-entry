// main.js — game orchestration for Sunset Harbor GP.
//
// Menu (pick circuit + kart colour) -> countdown -> 3-lap race against
// seven AI rivals -> finish podium. Fixed-timestep simulation, canvas
// rendering, oscillator audio. A ?shot=cover|grid|drift|finish query
// stages deterministic scenes used for the entry screenshots.

import { TRACKS, buildTrack, segmentAt, SEG_LEN } from "./track.js";
import { createKart, stepKart, KART_COLORS, MAX_SPEED, speedPercent } from "./kart.js";
import { rollItem, useItem, hitKart, stepGull, stepOil, oilHitsKart, stepTriple, ITEMS } from "./items.js";
import { RIVAL_NAMES, placeOnGrid, updateLapGate, updatePositions, ordinal } from "./race.js";
import { aiInput, rivalSkill } from "./ai.js";
import { drawScene } from "./render.js";
import { drawHUD, drawResults } from "./hud.js";
import { GameAudio } from "./audio.js";
import { Input } from "./input.js";

const W = 1280;
const H = 800;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const audio = new GameAudio();
const input = new Input(window);
input.onFirstGesture = () => audio.ensure();

const params = new URLSearchParams(location.search);
const shot = params.get("shot");

const state = {
  phase: "menu", // menu | countdown | race | finished
  paused: false,
  frozen: false,
  track: null,
  karts: [],
  player: null,
  oils: [],
  gulls: [],
  particles: [],
  takenBoxes: new Map(), // "seg:box" -> respawn time
  time: 0,
  raceTime: 0,
  lapStart: 0,
  bestLap: null,
  lapTime: null,
  countdown: null,
  countdownT: 0,
  banner: null,
  skyOffset: 0,
  trackIndex: 0,
  colorIndex: 0,
  boxTaken(seg, i) {
    return this.takenBoxes.has(`${seg}:${i}`);
  },
};

function showBanner(text, sub = "", color = "#ffd23f", seconds = 2.1) {
  state.banner = { text, sub, color, t: seconds, age: 0 };
}

function buildRace(trackIndex, colorIndex) {
  const track = buildTrack(TRACKS[trackIndex]);
  const playerColor = KART_COLORS[colorIndex];
  const rivalColors = KART_COLORS.filter((c) => c !== playerColor);
  const karts = RIVAL_NAMES.map((name, i) =>
    createKart({ name, color: rivalColors[i], skill: rivalSkill(i) }));
  const player = createKart({ name: "YOU", color: playerColor, isPlayer: true });
  karts.push(player);
  placeOnGrid(karts);

  state.track = track;
  state.karts = karts;
  state.player = player;
  state.oils = [];
  state.gulls = [];
  state.particles = [];
  state.takenBoxes.clear();
  state.raceTime = 0;
  state.lapStart = 0;
  state.bestLap = null;
  state.lapTime = null;
  state.banner = null;
  state.skyOffset = 0;
  updatePositions(karts);
  return state;
}

function startCountdown() {
  buildRace(state.trackIndex, state.colorIndex);
  state.phase = "countdown";
  state.countdownT = 0;
  state.countdown = 3;
  state.paused = false;
  document.getElementById("menu").classList.add("hidden");
  document.getElementById("pause").classList.add("hidden");
  audio.ensure();
}

// ------------------------------------------------------------ simulation
function stepRace(dt) {
  const { track, player, karts } = state;
  state.raceTime += dt;
  state.lapTime = state.raceTime - state.lapStart;

  for (const kart of karts) {
    let drive;
    if (kart.isPlayer && state.phase === "race") {
      drive = input.drive();
      if (drive.useItem) fireItem(kart);
    } else if (kart.isPlayer) {
      // Victory cruise after finishing: gentle auto-drive for the backdrop.
      drive = { steer: -kart.offset * 0.8, gas: kart.speed < MAX_SPEED * 0.55, brake: false, drift: false };
    } else {
      drive = aiInput(kart, {
        track, playerZ: player.z, oils: state.oils, time: state.time,
      });
      if (drive.useItem && state.phase === "race") fireItem(kart);
    }

    const seg = segmentAt(track, kart.z);
    const events = stepKart(kart, drive, seg, dt);
    if (stepTriple(kart, dt) && kart.isPlayer) audio.useItem("boost");

    if (kart.isPlayer) {
      if (events.driftReleased) {
        audio.driftBoost(events.driftReleased);
        showBanner("DRIFT BOOST!", events.driftReleased >= 2 ? "orange tier — full send" : "blue tier",
          events.driftReleased >= 2 ? "#ff9a2e" : "#3ad6ff", 1.2);
      }
      if (events.enteredDock) showBanner("DOCK SHORTCUT!", "hold the planks…", "#7dffb0", 1.4);
      state.skyOffset += seg.curve * speedPercent(kart) * dt * 26;
    }

    if (kart.itemRollT > 0) kart.itemRollT = Math.max(0, kart.itemRollT - dt);
    pickupBoxes(kart);
    lapGate(kart);
  }

  collideKarts();
  stepEntities(dt);
  updatePositions(karts);

  // respawn item boxes
  for (const [key, at] of state.takenBoxes) {
    if (state.time >= at) state.takenBoxes.delete(key);
  }
  if (state.banner) {
    state.banner.t -= dt;
    state.banner.age += dt;
    if (state.banner.t <= 0) state.banner = null;
  }
  stepParticles(dt);
}

function pickupBoxes(kart) {
  if (kart.item || kart.itemRollT > 0 || state.phase !== "race") return;
  const seg = segmentAt(state.track, kart.z);
  seg.boxes.forEach((offset, i) => {
    if (state.boxTaken(seg.index, i)) return;
    if (Math.abs(kart.offset - offset) < 0.34) {
      state.takenBoxes.set(`${seg.index}:${i}`, state.time + 6);
      kart.item = rollItem(kart.position);
      kart.itemRollT = 0.9;
      if (kart.isPlayer) {
        audio.pickup();
        sparkle(W / 2, H - 180, ITEMS[kart.item].color);
      }
    }
  });
}

function fireItem(kart) {
  const effect = useItem(kart);
  if (!effect) return;
  if (effect.kind === "oil") {
    state.oils.push({ z: effect.z, offset: effect.offset, owner: effect.owner, life: 14 });
  } else if (effect.kind === "gull") {
    state.gulls.push(effect);
  }
  if (kart.isPlayer) {
    audio.useItem(effect.kind);
    const label = { boost: "TURBO!", shield: "BUBBLE SHIELD!", oil: "OIL AWAY!", gull: "SEEKER GULL AWAY!" }[effect.kind];
    if (label) showBanner(label, "", "#ffffff", 1.1);
  }
}

function stepEntities(dt) {
  state.oils = state.oils.filter((oil) => stepOil(oil, dt));
  for (const oil of state.oils) {
    for (const kart of state.karts) {
      if (oilHitsKart(oil, kart)) {
        applyHit(kart, "oil slick");
        oil.life = 0;
      }
    }
  }
  state.oils = state.oils.filter((oil) => oil.life > 0);

  state.gulls = state.gulls.filter((gull) => {
    const hit = stepGull(gull, state.karts, dt);
    if (hit) {
      applyHit(hit, "seeker gull");
      return false;
    }
    return gull.life > 0;
  });
}

function applyHit(kart, cause) {
  const result = hitKart(kart);
  if (kart.isPlayer) {
    if (result === "spun") {
      audio.spin();
      showBanner("SPUN OUT!", `hit by ${cause}`, "#ff6b5e", 1.5);
    } else if (result === "blocked") {
      showBanner("SHIELD BLOCKED IT!", "", "#3ad6ff", 1.3);
      audio.useItem("shield");
    }
  } else if (result === "spun" && state.player.position > kart.position) {
    showBanner(`${kart.name} SPUN!`, cause, "#7dffb0", 1.2);
  }
}

function collideKarts() {
  const karts = state.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dz = a.z - b.z;
      if (Math.abs(dz) > SEG_LEN * 0.95) continue;
      const doff = a.offset - b.offset;
      if (Math.abs(doff) > 0.36) continue;
      const push = (0.36 - Math.abs(doff)) / 2 * Math.sign(doff || 1);
      a.offset += push;
      b.offset -= push;
      const slower = a.speed < b.speed ? a : b;
      const faster = slower === a ? b : a;
      if (faster.speed > slower.speed * 1.05) {
        faster.speed = slower.speed * 1.02;
        if ((a.isPlayer || b.isPlayer) && state.player.bumpT <= 0) {
          audio.bump();
          state.player.bumpT = 0.5;
        }
      }
    }
  }
}

function lapGate(kart) {
  const event = updateLapGate(kart, state.track.length);
  if (!event) return;
  if (event === "finish") {
    kart.finishTime = state.raceTime;
    if (kart.isPlayer) {
      state.phase = "finished";
      audio.finish();
      confetti();
      showBanner("FINISH!", `${ordinal(kart.position)} place`, "#ffd23f", 3.2);
    }
    return;
  }
  if (kart.isPlayer) {
    const lapSeconds = state.raceTime - state.lapStart;
    state.lapStart = state.raceTime;
    if (state.bestLap == null || lapSeconds < state.bestLap) state.bestLap = lapSeconds;
    const final = kart.lap === 3;
    audio.lap(final);
    showBanner(final ? "FINAL LAP!" : `LAP ${kart.lap}`,
      `last lap ${lapSeconds.toFixed(2)}s`, final ? "#ff6b5e" : "#ffffff", 1.8);
  }
}

// -------------------------------------------------------------- particles
function sparkle(x, y, color) {
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 60 + Math.random() * 190;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70,
      life: 0.7, size: 2.5 + Math.random() * 3.5, color,
    });
  }
}

function confetti() {
  const colors = ["#ff5347", "#ffd23f", "#12c2b8", "#8b5cf6", "#ff6fb5", "#3fe0a8"];
  for (let i = 0; i < 150; i++) {
    state.particles.push({
      x: Math.random() * W, y: -20 - Math.random() * H * 0.5,
      vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 150,
      life: 3.4, size: 7 + Math.random() * 7, color: colors[i % colors.length],
      rect: true, rot: Math.random() * Math.PI,
    });
  }
}

function stepParticles(dt) {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (!p.rect) p.vy += 260 * dt;
    else p.rot += dt * 4;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0 && p.y < H + 40);
}

// ------------------------------------------------------------------ loop
let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  handleKeys();
  if (!state.frozen && !state.paused) {
    accumulator += dt;
    while (accumulator >= STEP) {
      state.time += STEP;
      tick(STEP);
      accumulator -= STEP;
    }
  }
  draw();
  input.endFrame();
}

function tick(dt) {
  if (state.phase === "countdown") {
    state.countdownT += dt;
    const stage = Math.floor(state.countdownT / 0.85);
    const value = stage >= 3 ? "GO!" : 3 - stage;
    if (value !== state.countdown) {
      state.countdown = value;
      audio.countdownBeep(value === "GO!");
    }
    if (state.countdownT >= 3 * 0.85) {
      state.phase = "race";
      state.lapStart = 0;
      setTimeout(() => { if (state.phase === "race") state.countdown = null; }, 650);
    }
    stepParticles(dt);
  } else if (state.phase === "race" || state.phase === "finished") {
    stepRace(dt);
  }
}

function handleKeys() {
  if (input.wasPressed("m")) {
    const muted = audio.toggleMute();
    document.getElementById("muteBtn").textContent = muted ? "🔇 SOUND OFF" : "🔊 SOUND ON";
  }
  if (state.phase === "race" || state.phase === "countdown") {
    if (input.wasPressed("p", "escape")) {
      state.paused = !state.paused;
      document.getElementById("pause").classList.toggle("hidden", !state.paused);
    }
  } else if (state.phase === "finished") {
    if (input.wasPressed("enter")) startCountdown();
    if (input.wasPressed("escape")) toMenu();
  }
}

function toMenu() {
  state.phase = "menu";
  state.paused = false;
  buildRace(state.trackIndex, state.colorIndex);
  document.getElementById("menu").classList.remove("hidden");
  document.getElementById("pause").classList.add("hidden");
}

function draw() {
  drawScene(ctx, W, H, state);
  if (state.phase !== "menu") {
    drawHUD(ctx, W, H, state);
    if (state.phase === "finished") drawResults(ctx, W, H, state);
  }
  const racing = state.phase === "race" && !state.paused;
  audio.update(speedPercent(state.player), state.player.drifting, racing);
}

// ------------------------------------------------------------------ menu
function wireMenu() {
  const trackCards = document.querySelectorAll(".track-card");
  trackCards.forEach((card) => {
    card.addEventListener("click", () => {
      state.trackIndex = Number(card.dataset.track);
      trackCards.forEach((c) => c.classList.toggle("selected", c === card));
      buildRace(state.trackIndex, state.colorIndex);
      audio.ensure();
    });
  });
  const swatches = document.querySelectorAll(".swatch");
  swatches.forEach((sw) => {
    sw.addEventListener("click", () => {
      state.colorIndex = Number(sw.dataset.color);
      swatches.forEach((s) => s.classList.toggle("selected", s === sw));
      buildRace(state.trackIndex, state.colorIndex);
      audio.ensure();
    });
  });
  document.getElementById("startBtn").addEventListener("click", startCountdown);
  document.getElementById("resumeBtn").addEventListener("click", () => {
    state.paused = false;
    document.getElementById("pause").classList.add("hidden");
  });
  document.getElementById("quitBtn").addEventListener("click", toMenu);
  document.getElementById("muteBtn").addEventListener("click", (e) => {
    audio.ensure();
    const muted = audio.toggleMute();
    e.target.textContent = muted ? "🔇 SOUND OFF" : "🔊 SOUND ON";
  });
}

// ------------------------------------------------- screenshot staging
// Deterministic scenes for the entry screenshots: real game state, real
// renderer, frozen simulation. ?shot=cover|grid|drift|finish
function stageShot(name) {
  state.frozen = true;
  state.time = 12.34;
  document.getElementById("menu").classList.add("hidden");
  buildRace(params.get("track") === "1" ? 1 : 0, 0);
  const { track, player, karts } = state;
  const rivals = karts.filter((k) => !k.isPlayer);
  const L = track.length;
  const segZ = (lap, seg) => (lap - 1) * L + seg * SEG_LEN;

  if (name === "grid") {
    state.phase = "countdown";
    state.countdown = "GO!";
    state.raceTime = 0;
    player.offset = 0.02; // centre the camera so both grid columns show
    player.speed = MAX_SPEED * 0.12;
    rivals.forEach((k) => { k.speed = MAX_SPEED * 0.1; });
  } else if (name === "cover") {
    state.phase = "race";
    state.raceTime = 21.2;
    state.bestLap = 18.94;
    state.lapTime = 2.26;
    player.z = segZ(2, 312);
    player.offset = 0.12;
    player.lap = 2;
    player.speed = MAX_SPEED * 0.94;
    player.item = "gull";
    player.steerVis = 0.5;
    const spots = [
      [7.5, -0.38], [13, 0.34], [-6, -0.5], [-12, 0.45],
      [-19, -0.2], [-27, 0.55], [-38, -0.45],
    ];
    rivals.forEach((k, i) => {
      k.z = player.z + spots[i][0] * SEG_LEN;
      k.offset = spots[i][1];
      k.lap = 2;
      k.speed = MAX_SPEED * 0.9;
    });
  } else if (name === "drift") {
    state.phase = "race";
    state.raceTime = 33.7;
    state.bestLap = 18.94;
    state.lapTime = 14.76;
    player.z = segZ(2, 410);
    player.offset = -0.18;
    player.lap = 2;
    player.speed = MAX_SPEED * 1.04;
    player.drifting = true;
    player.driftDir = 1;
    player.driftCharge = 1.5;
    player.boostT = 0.8;
    player.boostTier = 2;
    player.shieldT = 5;
    player.steerVis = 1;
    player.item = "turbo";
    const spots = [
      [5.5, 0.42], [-2.5, -0.62], [-9, 0.3], [-15, -0.4],
      [-22, 0.5], [-31, -0.3], [-42, 0.15],
    ];
    rivals.forEach((k, i) => {
      k.z = player.z + spots[i][0] * SEG_LEN;
      k.offset = spots[i][1];
      k.lap = 2;
      k.speed = MAX_SPEED * 0.92;
    });
    state.gulls.push({
      z: player.z + SEG_LEN * 8.5, offset: 0.3, speed: SEG_LEN * 80,
      owner: "YOU", life: 5,
    });
    state.oils.push({ z: player.z + SEG_LEN * 17, offset: -0.42, owner: "MARINA", life: 12 });
    showBanner("DRIFT BOOST!", "orange tier — full send", "#ff9a2e", 2);
    state.banner.age = 0.5;
  } else if (name === "finish") {
    state.phase = "finished";
    state.raceTime = 58.42;
    state.bestLap = 17.86;
    state.lapTime = 19.1;
    player.z = segZ(4, 0) - SEG_LEN * 7;
    player.offset = -0.05;
    player.lap = 3;
    player.finished = true;
    player.finishTime = 58.42;
    player.speed = MAX_SPEED * 0.96;
    player.boostT = 0.7;
    player.boostTier = 2;
    const spots = [
      [-6, 0.44], [-10.5, -0.5], [-16, 0.2], [-23, -0.35],
      [-31, 0.5], [-40, -0.15], [-52, 0.4],
    ];
    rivals.forEach((k, i) => {
      k.z = player.z + spots[i][0] * SEG_LEN;
      k.offset = spots[i][1];
      k.lap = 3;
      k.speed = MAX_SPEED * 0.9;
    });
    rivals[0].finished = true;
    rivals[0].finishTime = 59.87;
    rivals[1].finished = true;
    rivals[1].finishTime = 61.03;
    showBanner("FINISH!", "1st place", "#ffd23f", 3);
    state.banner.age = 0.5;
    const colors = ["#ff5347", "#ffd23f", "#12c2b8", "#8b5cf6", "#ff6fb5", "#3fe0a8"];
    for (let i = 0; i < 130; i++) {
      state.particles.push({
        x: (i * 173) % W, y: (i * 97) % (H * 0.62),
        vx: 0, vy: 0, life: 3, size: 7 + (i % 5) * 2,
        color: colors[i % colors.length], rect: true, rot: (i * 0.7) % Math.PI,
      });
    }
  }
  updatePositions(karts);
}

buildRace(0, 0);
wireMenu();
if (shot) stageShot(shot);
requestAnimationFrame(frame);
