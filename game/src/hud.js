// hud.js — race HUD for Sunset Harbor GP.
//
// Built to be read at thumbnail size: a giant position number, a giant
// lap counter, a chunky item slot, a speedometer arc and a live minimap.
// Everything else stays small and translucent so the racing stays centre
// stage. Canvas-drawn, no DOM, no assets.

import { ITEMS } from "./items.js";
import { formatTime, ordinal, TOTAL_LAPS } from "./race.js";
import { displayKmh, driftTier, MAX_SPEED } from "./kart.js";

const FONT = "system-ui, sans-serif";

function panel(ctx, x, y, w, h, radius = 16) {
  ctx.fillStyle = "rgba(14,8,32,0.58)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = "#ffffff", align = "left", weight = 900) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

export function drawHUD(ctx, W, H, state) {
  const { player, karts, raceTime, bestLap, lapTime } = state;

  // ---- position, top-left, enormous ------------------------------------
  panel(ctx, 22, 20, 196, 118);
  text(ctx, "POSITION", 40, 44, 17, "#ffd23f", "left", 800);
  text(ctx, String(player.position), 38, 98, 76, "#ffffff");
  text(ctx, "/8", 118, 106, 40, "rgba(255,255,255,0.75)");

  // ---- standings tower under the position ------------------------------
  panel(ctx, 22, 150, 196, 196, 14);
  const ordered = [...karts].sort((a, b) => a.position - b.position);
  ordered.forEach((kart, i) => {
    const y = 172 + i * 22.5;
    if (kart.isPlayer) {
      ctx.fillStyle = "rgba(255,210,63,0.28)";
      ctx.beginPath();
      ctx.roundRect(30, y - 10, 180, 20, 6);
      ctx.fill();
    }
    ctx.fillStyle = kart.color.body;
    ctx.beginPath();
    ctx.arc(46, y, 6, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, `${kart.position}`, 62, y, 15, "#ffffff", "center", 800);
    text(ctx, kart.isPlayer ? "YOU" : kart.name, 78, y, 15,
      kart.isPlayer ? "#ffd23f" : "rgba(255,255,255,0.88)", "left", 700);
    if (kart.finished) text(ctx, "🏁", 196, y, 14, "#ffffff", "center");
  });

  // ---- lap + clocks, top-right ------------------------------------------
  panel(ctx, W - 252, 20, 230, 178);
  text(ctx, "LAP", W - 234, 44, 17, "#ffd23f", "left", 800);
  text(ctx, `${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, W - 40, 72, 54, "#ffffff", "right");
  text(ctx, `⏱ ${formatTime(raceTime)}`, W - 234, 108, 21, "#ffffff", "left", 800);
  text(ctx, `BEST LAP ${formatTime(bestLap)}`, W - 40, 142, 16, "rgba(255,255,255,0.85)", "right", 700);
  if (lapTime != null && state.phase === "race") {
    text(ctx, `LAP TIME ${formatTime(lapTime)}`, W - 40, 170, 16, "rgba(255,255,255,0.8)", "right", 700);
  }

  drawMinimap(ctx, W, state);
  drawItemSlot(ctx, H, state);
  drawSpeedo(ctx, W, H, player);
  if (player.drifting) drawDriftBar(ctx, W, H, player);
  if (state.banner) drawBanner(ctx, W, H, state.banner);
  if (state.countdown != null) drawCountdown(ctx, W, H, state.countdown);
}

function drawMinimap(ctx, W, state) {
  const { track, karts } = state;
  const boxW = 204;
  const boxH = 142;
  const x = W / 2 - boxW / 2;
  const y = 18;
  panel(ctx, x, y, boxW, boxH, 16);
  text(ctx, track.def.name, W / 2, y + 17, 14, "#ffd23f", "center", 800);

  const path = track.mapPath;
  const pad = 16;
  const innerW = boxW - pad * 2;
  const innerH = boxH - 44;
  const scale = Math.min(innerW / (path.maxX - path.minX || 1), innerH / (path.maxZ - path.minZ || 1));
  const ox = x + boxW / 2 - ((path.minX + path.maxX) / 2) * scale;
  const oy = y + 34 + innerH / 2 - ((path.minZ + path.maxZ) / 2) * scale;
  const px = (p) => ox + p.x * scale;
  const py = (p) => oy + p.z * scale;

  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 7;
  ctx.lineJoin = "round";
  ctx.beginPath();
  path.points.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p), py(p)) : ctx.lineTo(px(p), py(p))));
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // start tick
  const start = path.points[0];
  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(px(start) - 5, py(start) - 2, 10, 4);

  // kart dots: rivals coloured, player a ringed white dot on top
  const pointAt = (z) => {
    const segFloat = (((z / 200) % track.totalSegs) + track.totalSegs) % track.totalSegs;
    const idx = Math.floor(segFloat / 4) % path.points.length;
    return path.points[idx];
  };
  for (const kart of karts) {
    if (kart.isPlayer) continue;
    const p = pointAt(kart.z);
    ctx.fillStyle = kart.color.body;
    ctx.beginPath();
    ctx.arc(px(p), py(p), 4.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const pp = pointAt(state.player.z);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#14141c";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px(pp), py(pp), 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawItemSlot(ctx, H, state) {
  const { player, time } = state;
  const x = 22;
  const y = H - 150;
  const size = 112;
  panel(ctx, x, y, size, size, 18);
  text(ctx, "ITEM  [E]", x + size / 2, y + 18, 15, "#ffd23f", "center", 800);

  let shown = null;
  if (player.itemRollT > 0) {
    const ids = Object.keys(ITEMS);
    shown = ITEMS[ids[Math.floor(time * 14) % ids.length]];
  } else if (player.item) {
    shown = ITEMS[player.item];
  }

  if (shown) {
    const pulse = 1 + Math.sin(time * 6) * 0.05;
    ctx.save();
    ctx.translate(x + size / 2, y + 58);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = shown.color;
    ctx.beginPath();
    ctx.roundRect(-27, -27, 54, 54, 13);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, shown.icon, 0, 2, shown.icon.length > 1 ? 24 : 34, "#14141c", "center");
    ctx.restore();
    text(ctx, shown.name, x + size / 2, y + 98, 14, "#ffffff", "center", 800);
  } else {
    text(ctx, "?", x + size / 2, y + 60, 44, "rgba(255,255,255,0.35)", "center");
    text(ctx, "GRAB A BOX", x + size / 2, y + 98, 13, "rgba(255,255,255,0.55)", "center", 700);
  }
}

function drawSpeedo(ctx, W, H, player) {
  const cx = W - 118;
  const cy = H - 104;
  const r = 78;
  panel(ctx, cx - 96, cy - 88, 192, 152, 18);
  const pct = Math.min(1.25, player.speed / MAX_SPEED);
  const startA = Math.PI * 0.78;
  const sweep = Math.PI * 1.44;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(cx, cy, r, startA, startA + sweep);
  ctx.stroke();
  const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grad.addColorStop(0, "#12c2b8");
  grad.addColorStop(0.6, "#ffd23f");
  grad.addColorStop(1, "#ff5347");
  ctx.strokeStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, startA, startA + sweep * Math.min(1, pct));
  ctx.stroke();
  text(ctx, String(displayKmh(player)), cx, cy - 8, 52, "#ffffff", "center");
  text(ctx, "km/h", cx, cy + 26, 17, "rgba(255,255,255,0.75)", "center", 700);
  if (player.boostT > 0) {
    text(ctx, player.boostTier >= 2 ? "🔥 BOOST!" : "💨 BOOST!", cx, cy + 52, 18,
      player.boostTier >= 2 ? "#ff9a2e" : "#3ad6ff", "center", 900);
  }
}

function drawDriftBar(ctx, W, H, player) {
  const tier = driftTier(player.driftCharge);
  const w = 280;
  const x = W / 2 - w / 2;
  const y = H - 296;
  panel(ctx, x - 12, y - 26, w + 24, 58, 14);
  text(ctx, tier >= 2 ? "DRIFT BOOST READY!" : tier === 1 ? "DRIFT BOOST…" : "DRIFTING…",
    W / 2, y - 8, 19, tier >= 2 ? "#ff9a2e" : tier === 1 ? "#3ad6ff" : "#ffffff", "center");
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.beginPath();
  ctx.roundRect(x, y + 8, w, 13, 7);
  ctx.fill();
  const fill = Math.min(1, player.driftCharge / 1.35);
  ctx.fillStyle = tier >= 2 ? "#ff9a2e" : tier === 1 ? "#3ad6ff" : "#cfd6e4";
  ctx.beginPath();
  ctx.roundRect(x, y + 8, w * fill, 13, 7);
  ctx.fill();
}

function drawBanner(ctx, W, H, banner) {
  const age = banner.age || 0;
  const pop = age < 0.18 ? 0.6 + (age / 0.18) * 0.4 : 1;
  const alpha = banner.t < 0.35 ? banner.t / 0.35 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(W / 2, H * 0.3);
  ctx.scale(pop, pop);
  ctx.font = `900 64px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(14,8,32,0.85)";
  ctx.strokeText(banner.text, 0, 0);
  ctx.fillStyle = banner.color || "#ffd23f";
  ctx.fillText(banner.text, 0, 0);
  if (banner.sub) {
    ctx.font = `800 26px ${FONT}`;
    ctx.lineWidth = 6;
    ctx.strokeText(banner.sub, 0, 52);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(banner.sub, 0, 52);
  }
  ctx.restore();
}

function drawCountdown(ctx, W, H, value) {
  const isGo = value === "GO!";
  ctx.save();
  ctx.translate(W / 2, H * 0.38);
  ctx.fillStyle = "rgba(14,8,32,0.45)";
  ctx.beginPath();
  ctx.arc(0, 0, isGo ? 118 : 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isGo ? "#3fe0a8" : "#ffd23f";
  ctx.lineWidth = 7;
  ctx.stroke();
  text(ctx, String(value), 0, 4, isGo ? 84 : 104, isGo ? "#3fe0a8" : "#ffffff", "center");
  ctx.restore();
}

/** Finish panel: podium + full standings, action still visible behind. */
export function drawResults(ctx, W, H, state) {
  const ordered = [...state.karts].sort((a, b) => a.position - b.position);
  const player = state.player;
  const pw = 430;
  const ph = 512;
  const x = W - pw - 36;
  const y = H / 2 - ph / 2;
  panel(ctx, x, y, pw, ph, 22);
  text(ctx, player.position === 1 ? "🏆 YOU WIN!" : `FINISH — ${ordinal(player.position)}`,
    x + pw / 2, y + 44, 40, player.position === 1 ? "#ffd23f" : "#ffffff", "center");
  text(ctx, `${state.track.def.name} • ${formatTime(state.raceTime)} • BEST LAP ${formatTime(state.bestLap)}`,
    x + pw / 2, y + 82, 16, "rgba(255,255,255,0.8)", "center", 700);

  // podium blocks for the top three
  const podium = [ordered[1], ordered[0], ordered[2]].filter(Boolean);
  const heights = [64, 92, 46];
  const labels = ["2nd", "1st", "3rd"];
  podium.forEach((kart, i) => {
    const bx = x + 58 + i * 112;
    const by = y + 158 + (92 - heights[i]);
    ctx.fillStyle = kart.color.body;
    ctx.beginPath();
    ctx.arc(bx + 44, by - 24, 21, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, kart.isPlayer ? "YOU" : kart.name, bx + 44, by - 56, 16, "#ffffff", "center", 800);
    ctx.fillStyle = i === 1 ? "#ffd23f" : i === 0 ? "#cfd6e4" : "#e09a5a";
    ctx.beginPath();
    ctx.roundRect(bx, by, 88, heights[i], 8);
    ctx.fill();
    text(ctx, labels[i], bx + 44, by + heights[i] / 2, 26, "#14141c", "center");
  });

  ordered.forEach((kart, i) => {
    const ry = y + 282 + i * 25;
    if (kart.isPlayer) {
      ctx.fillStyle = "rgba(255,210,63,0.25)";
      ctx.beginPath();
      ctx.roundRect(x + 22, ry - 12, pw - 44, 24, 7);
      ctx.fill();
    }
    ctx.fillStyle = kart.color.body;
    ctx.beginPath();
    ctx.arc(x + 48, ry, 7, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, ordinal(kart.position), x + 66, ry, 17, "#ffffff", "left", 800);
    text(ctx, kart.isPlayer ? "YOU" : kart.name, x + 116, ry, 17,
      kart.isPlayer ? "#ffd23f" : "#ffffff", "left", 700);
    text(ctx, kart.finishTime != null ? formatTime(kart.finishTime) : "racing…",
      x + pw - 34, ry, 16, "rgba(255,255,255,0.8)", "right", 700);
  });
  text(ctx, "ENTER — race again      ESC — menu", x + pw / 2, y + ph - 24, 16,
    "rgba(255,255,255,0.75)", "center", 700);
}
