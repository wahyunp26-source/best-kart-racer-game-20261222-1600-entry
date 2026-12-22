// render.js — pseudo-3D chase-camera renderer for Sunset Harbor GP.
//
// The circuit is a pier road over harbour water: segment polygons for the
// road, kerbs and dock shortcut, vector-drawn scenery (lighthouse, cranes,
// palms, boats) and big readable karts. Two palettes: golden-hour sunset
// and neon night. Everything is canvas vector art, no external assets.

import { SEG_LEN, ROAD_W, DRAW_DIST, CAM_H, CAM_DEPTH, PLAYER_Z, segmentAt } from "./track.js";
import { driftTier } from "./kart.js";

export const THEMES = {
  sunset: {
    sky: ["#33135e", "#8e2a6b", "#e85d75", "#ffb36b"],
    sun: "#ffd23f", sunCore: "#fff3b0",
    sea: ["#0e7d8c", "#0c7584"],
    pier: ["#8a5a34", "#7c4f2c"],
    road: ["#454556", "#3e3e4e"],
    kerb: ["#f4f1ea", "#e63b2e"],
    lane: "#ffe9a8",
    fog: "255,158,123",
    silhouette: "#2a1245",
    cloud: "rgba(255,183,165,0.34)",
  },
  night: {
    sky: ["#03031a", "#150a38", "#34155e", "#5e2060"],
    sun: "#f4f1ff", sunCore: "#ffffff",
    sea: ["#0a2e52", "#072544"],
    pier: ["#4a3560", "#3f2c52"],
    road: ["#2b2b3a", "#252534"],
    kerb: ["#22e6ff", "#ff3df2"],
    lane: "#b8f6ff",
    fog: "36,18,67",
    silhouette: "#0a0620",
    cloud: "rgba(120,90,200,0.35)",
  },
};

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function project(p, camX, camY, camZ, W, H) {
  p.camera.z = p.world.z - camZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(W / 2 + (p.screen.scale * (p.world.x - camX) * W) / 2);
  p.screen.y = Math.round(H / 2 - (p.screen.scale * (p.world.y - camY) * H) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_W * W) / 2);
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function drawScene(ctx, W, H, state) {
  const { track, player, time } = state;
  const theme = THEMES[track.def.theme];
  drawSky(ctx, W, H, theme, state);

  // Render position wraps inside the lap; total race distance (player.z)
  // keeps counting across laps for positions and timing.
  const L = track.length;
  const cameraZ = (((player.z - PLAYER_Z) % L) + L) % L;
  const baseSeg = segmentAt(track, cameraZ);
  const basePct = (cameraZ % SEG_LEN) / SEG_LEN;
  const playerSeg = segmentAt(track, player.z);
  const playerPct = (((player.z % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const playerY = playerSeg.p1.y + (playerSeg.p2.y - playerSeg.p1.y) * playerPct;
  const camY = CAM_H + playerY;

  let x = 0;
  let dx = -(baseSeg.curve * basePct);
  let maxY = H;

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = track.segments[(baseSeg.index + n) % track.totalSegs];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = clamp01(Math.pow(n / DRAW_DIST, 2) * 1.15);
    seg.clip = maxY;
    const camZ = cameraZ - (seg.looped ? track.length : 0);
    seg.p1.world = { x, y: seg.p1.y, z: seg.p1.z };
    seg.p2.world = { x: x + dx, y: seg.p2.y, z: seg.p2.z };
    seg.p1.camera = {}; seg.p1.screen = {};
    seg.p2.camera = {}; seg.p2.screen = {};
    project(seg.p1, player.offset * ROAD_W - x, camY, camZ, W, H);
    project(seg.p2, player.offset * ROAD_W - x - dx, camY, camZ, W, H);
    x += dx;
    dx += seg.curve;

    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) {
      seg.hidden = true;
      continue;
    }
    seg.hidden = false;
    drawSegment(ctx, W, seg, theme);
    maxY = seg.p1.screen.y;
  }

  // Scenery, boxes, hazards and rival karts, far to near.
  for (let n = DRAW_DIST - 1; n >= 0; n--) {
    const seg = track.segments[(baseSeg.index + n) % track.totalSegs];
    if (seg.hidden) continue;
    drawSegmentObjects(ctx, W, H, seg, state, theme);
  }

  drawParticles(ctx, state.particles);
  drawPlayerKart(ctx, W, H, state, time);
  if (player.boostT > 0) drawSpeedLines(ctx, W, H, time);
}

function drawSegment(ctx, W, seg, theme) {
  const p1 = seg.p1.screen;
  const p2 = seg.p2.screen;
  const band = seg.band === "light" ? 0 : 1;

  // Harbour water either side of the pier.
  ctx.fillStyle = theme.sea[band];
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);

  // Wooden pier deck the road sits on.
  polygon(ctx,
    p1.x - p1.w * 1.34, p1.y, p1.x + p1.w * 1.34, p1.y,
    p2.x + p2.w * 1.34, p2.y, p2.x - p2.w * 1.34, p2.y,
    theme.pier[band]);

  // Kerbs, then asphalt.
  polygon(ctx,
    p1.x - p1.w * 1.14, p1.y, p1.x + p1.w * 1.14, p1.y,
    p2.x + p2.w * 1.14, p2.y, p2.x - p2.w * 1.14, p2.y,
    theme.kerb[band]);
  polygon(ctx,
    p1.x - p1.w, p1.y, p1.x + p1.w, p1.y,
    p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    theme.road[band]);

  // Dock shortcut: pale planks slicing across the inside of the hairpin.
  if (seg.shortcut !== 0) {
    const s = seg.shortcut;
    const inner1 = p1.x + s * p1.w * 1.04;
    const outer1 = p1.x + s * p1.w * 1.66;
    const inner2 = p2.x + s * p2.w * 1.04;
    const outer2 = p2.x + s * p2.w * 1.66;
    polygon(ctx, inner1, p1.y, outer1, p1.y, outer2, p2.y, inner2, p2.y,
      band ? "#c98d4e" : "#dda55c");
    ctx.strokeStyle = "rgba(90,50,20,0.55)";
    ctx.lineWidth = Math.max(1, p1.w * 0.012);
    ctx.beginPath();
    ctx.moveTo(inner1, p1.y);
    ctx.lineTo(outer1, p1.y);
    ctx.stroke();
  }

  // Start / finish checker strip.
  if (seg.index === 0) {
    const cells = 8;
    for (let i = 0; i < cells; i++) {
      const a1 = p1.x - p1.w + (2 * p1.w * i) / cells;
      const b1 = p1.x - p1.w + (2 * p1.w * (i + 1)) / cells;
      const a2 = p2.x - p2.w + (2 * p2.w * i) / cells;
      const b2 = p2.x - p2.w + (2 * p2.w * (i + 1)) / cells;
      polygon(ctx, a1, p1.y, b1, p1.y, b2, p2.y, a2, p2.y, i % 2 ? "#14141c" : "#f4f1ea");
    }
  } else if (band === 0) {
    // Lane dashes.
    for (const laneX of [-1 / 3, 1 / 3]) {
      const lw1 = p1.w * 0.035;
      const lw2 = p2.w * 0.035;
      polygon(ctx,
        p1.x + laneX * p1.w - lw1, p1.y, p1.x + laneX * p1.w + lw1, p1.y,
        p2.x + laneX * p2.w + lw2, p2.y, p2.x + laneX * p2.w - lw2, p2.y,
        theme.lane);
    }
  }

  if (seg.fog > 0.02) {
    ctx.fillStyle = `rgba(${theme.fog},${(seg.fog * 0.85).toFixed(3)})`;
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  }
}

function drawSegmentObjects(ctx, W, H, seg, state, theme) {
  const p1 = seg.p1.screen;
  const scale = p1.scale;
  const segIndexOf = (z) => {
    const n = state.track.totalSegs;
    return ((Math.floor(z / SEG_LEN) % n) + n) % n;
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, seg.clip);
  ctx.clip();

  for (const sprite of seg.sprites) {
    const sx = p1.x + scale * sprite.offset * ROAD_W * (W / 2);
    drawSprite(ctx, sprite.type, sx, p1.y, scale * (W / 2) * sprite.scale, theme, state);
  }
  if (seg.index === 0) {
    drawArch(ctx, p1.x, p1.y, scale * (W / 2), state, true);
  }

  // Item boxes: glowing rotating cubes with a bold "?".
  seg.boxes.forEach((offset, i) => {
    if (state.boxTaken(seg.index, i)) return;
    const bx = p1.x + scale * offset * ROAD_W * (W / 2);
    const size = scale * 500 * (W / 2);
    if (size < 3) return;
    const bob = Math.sin(state.time * 3.4 + seg.index) * size * 0.08;
    drawItemBox(ctx, bx, p1.y - size * 0.62 + bob, size, state.time);
  });

  // Oil slicks on this segment.
  for (const oil of state.oils) {
    if (segIndexOf(oil.z) !== seg.index) continue;
    const ox = p1.x + scale * oil.offset * ROAD_W * (W / 2);
    const ow = scale * 640 * (W / 2);
    if (ow < 2) continue;
    ctx.fillStyle = "rgba(16,10,34,0.88)";
    ctx.beginPath();
    ctx.ellipse(ox, p1.y, ow / 2, ow * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(150,110,255,0.5)";
    ctx.beginPath();
    ctx.ellipse(ox - ow * 0.14, p1.y - ow * 0.03, ow * 0.2, ow * 0.045, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Seeker gulls flying through this segment.
  for (const gull of state.gulls) {
    if (segIndexOf(gull.z) !== seg.index) continue;
    const gx = p1.x + scale * gull.offset * ROAD_W * (W / 2);
    const gw = scale * 560 * (W / 2);
    if (gw > 4) drawGull(ctx, gx, p1.y - gw * 0.55, gw, state.time);
  }

  // Rival karts whose distance falls in this segment.
  const rivals = state.karts
    .filter((k) => !k.isPlayer && segIndexOf(k.z) === seg.index)
    .sort((a, b) => b.z - a.z);
  for (const kart of rivals) {
    const pct = ((kart.z % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
    const kx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * pct +
      scale * kart.offset * ROAD_W * (W / 2);
    const ky = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
    const kw = scale * 800 * (W / 2);
    if (kw < 4) continue;
    drawKart(ctx, kx, ky, kw, kart, state.time, false);
  }

  ctx.restore();
}

// ---------------------------------------------------------------- scenery
function drawSprite(ctx, type, x, groundY, unit, theme, state) {
  // unit ≈ pixels per world-unit-ish; sizes below are tuned by eye.
  const s = unit;
  if (s < 0.004) return;
  switch (type) {
    case "palm": {
      const h = 1150 * s;
      ctx.strokeStyle = "#6e4525";
      ctx.lineWidth = Math.max(1, 90 * s);
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.quadraticCurveTo(x + 120 * s, groundY - h * 0.6, x + 260 * s, groundY - h);
      ctx.stroke();
      ctx.strokeStyle = theme === THEMES.night ? "#0f6b4f" : "#1d9e63";
      ctx.lineWidth = Math.max(1, 55 * s);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI - 0.15;
        ctx.beginPath();
        ctx.moveTo(x + 260 * s, groundY - h);
        ctx.quadraticCurveTo(
          x + 260 * s + Math.cos(a) * 520 * s, groundY - h - Math.sin(a) * 330 * s,
          x + 260 * s + Math.cos(a) * 760 * s, groundY - h - Math.sin(a) * 120 * s + 190 * s);
        ctx.stroke();
      }
      break;
    }
    case "crate": {
      const w = 430 * s;
      ctx.fillStyle = "#a06a35";
      ctx.fillRect(x - w / 2, groundY - w, w, w);
      ctx.strokeStyle = "#6e4525";
      ctx.lineWidth = Math.max(1, 42 * s);
      ctx.strokeRect(x - w / 2, groundY - w, w, w);
      ctx.beginPath();
      ctx.moveTo(x - w / 2, groundY - w);
      ctx.lineTo(x + w / 2, groundY);
      ctx.moveTo(x + w / 2, groundY - w);
      ctx.lineTo(x - w / 2, groundY);
      ctx.stroke();
      break;
    }
    case "barrel": {
      const w = 320 * s;
      ctx.fillStyle = "#c7432f";
      ctx.beginPath();
      ctx.ellipse(x, groundY - w * 0.55, w / 2, w * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillRect(x - w / 2, groundY - w * 0.72, w, w * 0.16);
      break;
    }
    case "lamp": {
      const h = 1050 * s;
      ctx.strokeStyle = "#23232e";
      ctx.lineWidth = Math.max(1, 60 * s);
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x, groundY - h);
      ctx.stroke();
      const glow = ctx.createRadialGradient(x, groundY - h, 0, x, groundY - h, 420 * s);
      glow.addColorStop(0, "rgba(255,214,120,0.95)");
      glow.addColorStop(1, "rgba(255,214,120,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, groundY - h, 420 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffe9a8";
      ctx.beginPath();
      ctx.arc(x, groundY - h, 95 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "flag": {
      const h = 950 * s;
      ctx.strokeStyle = "#f4f1ea";
      ctx.lineWidth = Math.max(1, 45 * s);
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x, groundY - h);
      ctx.stroke();
      const wave = Math.sin(state.time * 6 + x * 0.01) * 60 * s;
      ctx.fillStyle = "#ff5347";
      ctx.beginPath();
      ctx.moveTo(x, groundY - h);
      ctx.lineTo(x + 560 * s, groundY - h + 150 * s + wave);
      ctx.lineTo(x, groundY - h + 320 * s);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "boat": {
      const w = 1150 * s;
      ctx.fillStyle = "#7a2ea0";
      ctx.beginPath();
      ctx.moveTo(x - w / 2, groundY);
      ctx.lineTo(x + w / 2, groundY);
      ctx.lineTo(x + w * 0.34, groundY + w * 0.16);
      ctx.lineTo(x - w * 0.34, groundY + w * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#3a2415";
      ctx.lineWidth = Math.max(1, 50 * s);
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x, groundY - w * 0.85);
      ctx.stroke();
      ctx.fillStyle = "#fff7e6";
      ctx.beginPath();
      ctx.moveTo(x + 40 * s, groundY - w * 0.82);
      ctx.lineTo(x + 40 * s, groundY - w * 0.08);
      ctx.lineTo(x + w * 0.4, groundY - w * 0.08);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "lighthouse": {
      const h = 2600 * s;
      const w = 760 * s;
      for (let i = 0; i < 5; i++) {
        const y1 = groundY - (h * i) / 5;
        const y2 = groundY - (h * (i + 1)) / 5;
        const w1 = w * (1 - i * 0.09);
        const w2 = w * (1 - (i + 1) * 0.09);
        polygon(ctx, x - w1 / 2, y1, x + w1 / 2, y1, x + w2 / 2, y2, x - w2 / 2, y2,
          i % 2 ? "#e63b2e" : "#f4f1ea");
      }
      ctx.fillStyle = "#23232e";
      ctx.fillRect(x - w * 0.34, groundY - h - 300 * s, w * 0.68, 300 * s);
      const beam = ctx.createRadialGradient(x, groundY - h - 150 * s, 0, x, groundY - h - 150 * s, 1500 * s);
      beam.addColorStop(0, "rgba(255,233,168,0.9)");
      beam.addColorStop(1, "rgba(255,233,168,0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.arc(x, groundY - h - 150 * s, 1500 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "crane": {
      const h = 2300 * s;
      ctx.strokeStyle = "#f2a03d";
      ctx.lineWidth = Math.max(1, 130 * s);
      ctx.beginPath();
      ctx.moveTo(x - 500 * s, groundY);
      ctx.lineTo(x - 500 * s, groundY - h);
      ctx.lineTo(x + 1500 * s, groundY - h);
      ctx.moveTo(x - 500 * s, groundY - h);
      ctx.lineTo(x + 700 * s, groundY - h * 0.55);
      ctx.stroke();
      ctx.strokeStyle = "#23232e";
      ctx.lineWidth = Math.max(1, 36 * s);
      ctx.beginPath();
      ctx.moveTo(x + 1200 * s, groundY - h);
      ctx.lineTo(x + 1200 * s, groundY - h * 0.52);
      ctx.stroke();
      ctx.fillStyle = "#12c2b8";
      ctx.fillRect(x + 820 * s, groundY - h * 0.52, 760 * s, 420 * s);
      break;
    }
    case "banner": {
      drawArch(ctx, x, groundY, s, state, false);
      break;
    }
    default:
      break;
  }
}

/** Start/finish gantry (and smaller mid-track banners). */
export function drawArch(ctx, cx, groundY, s, state, isStart) {
  const halfW = ROAD_W * 1.25 * s;
  const topY = groundY - 1500 * s;
  ctx.fillStyle = "#23232e";
  ctx.fillRect(cx - halfW - 90 * s, topY, 180 * s, groundY - topY);
  ctx.fillRect(cx + halfW - 90 * s, topY, 180 * s, groundY - topY);
  const grad = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
  grad.addColorStop(0, "#ff5347");
  grad.addColorStop(0.5, "#ff8a3d");
  grad.addColorStop(1, "#ffb62e");
  ctx.fillStyle = grad;
  ctx.fillRect(cx - halfW, topY, halfW * 2, 560 * s);
  // checker trim
  const cells = 16;
  for (let i = 0; i < cells; i++) {
    ctx.fillStyle = i % 2 ? "#14141c" : "#f4f1ea";
    ctx.fillRect(cx - halfW + (halfW * 2 * i) / cells, topY + 560 * s, (halfW * 2) / cells, 120 * s);
  }
  if (560 * s > 16) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(340 * s)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isStart ? "SUNSET HARBOR GP" : "★ HARBOR GP ★", cx, topY + 290 * s);
  }
}

function drawItemBox(ctx, x, y, size, time) {
  const wob = Math.sin(time * 4 + x * 0.02) * 0.06;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(wob);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.95);
  glow.addColorStop(0, "rgba(255,214,64,0.55)");
  glow.addColorStop(1, "rgba(255,214,64,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.95, 0, Math.PI * 2);
  ctx.fill();
  const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  grad.addColorStop(0, "#ffe45e");
  grad.addColorStop(0.55, "#ffb62e");
  grad.addColorStop(1, "#ff7a2e");
  ctx.fillStyle = grad;
  const r = size * 0.16;
  ctx.beginPath();
  ctx.roundRect(-size / 2, -size / 2, size, size, r);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(1.5, size * 0.07);
  ctx.stroke();
  ctx.fillStyle = "#7a2ea0";
  ctx.font = `900 ${Math.round(size * 0.78)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 0, size * 0.04);
  ctx.restore();
}

function drawGull(ctx, x, y, w, time) {
  const flap = Math.sin(time * 16) * w * 0.34;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); // wings
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-w * 0.55, -flap - w * 0.1, -w * 0.95, -flap * 0.4);
  ctx.quadraticCurveTo(-w * 0.45, w * 0.12, 0, w * 0.1);
  ctx.quadraticCurveTo(w * 0.45, w * 0.12, w * 0.95, -flap * 0.4);
  ctx.quadraticCurveTo(w * 0.55, -flap - w * 0.1, 0, 0);
  ctx.fill();
  ctx.beginPath(); // body
  ctx.ellipse(0, w * 0.05, w * 0.2, w * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff8a3d"; // beak, pointed at the target
  ctx.beginPath();
  ctx.moveTo(-w * 0.09, -w * 0.24);
  ctx.lineTo(w * 0.09, -w * 0.24);
  ctx.lineTo(0, -w * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#14141c";
  ctx.beginPath();
  ctx.arc(-w * 0.08, -w * 0.16, w * 0.035, 0, Math.PI * 2);
  ctx.arc(w * 0.08, -w * 0.16, w * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------- karts
/**
 * Rear-view vector kart. (x, groundY) is the contact patch centre,
 * w the kart width in pixels.
 */
export function drawKart(ctx, x, groundY, w, kart, time, isPlayer) {
  const c = kart.color;
  const h = w * 0.72;
  ctx.save();
  ctx.translate(x, groundY);
  if (kart.spinT > 0) ctx.rotate(Math.sin(kart.spinAngle) * 0.5);
  else if (kart.drifting) ctx.rotate(kart.driftDir * -0.14);
  else ctx.rotate(kart.steerVis * -0.045);

  // shadow
  ctx.fillStyle = "rgba(10,6,24,0.4)";
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.02, w * 0.56, h * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // boost flames
  if (kart.boostT > 0) {
    const flame = kart.boostTier >= 2 ? "#ff7a2e" : "#3ad6ff";
    const core = kart.boostTier >= 2 ? "#ffe45e" : "#d8fbff";
    for (const side of [-1, 1]) {
      const fx = side * w * 0.17;
      const len = h * (0.42 + Math.sin(time * 40 + side) * 0.1);
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.07, -h * 0.16);
      ctx.lineTo(fx + w * 0.07, -h * 0.16);
      ctx.lineTo(fx, -h * 0.16 + len);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.035, -h * 0.16);
      ctx.lineTo(fx + w * 0.035, -h * 0.16);
      ctx.lineTo(fx, -h * 0.16 + len * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  // rear wheels (big, chunky) + front wheels peeking out
  const wheel = (wx, wy, ww, wh) => {
    ctx.fillStyle = "#17171f";
    ctx.beginPath();
    ctx.roundRect(wx - ww / 2, wy - wh, ww, wh, ww * 0.32);
    ctx.fill();
    ctx.fillStyle = "#3c3c4c";
    ctx.beginPath();
    ctx.roundRect(wx - ww * 0.3, wy - wh * 0.82, ww * 0.6, wh * 0.64, ww * 0.2);
    ctx.fill();
    ctx.fillStyle = "#cfd6e4";
    ctx.beginPath();
    ctx.arc(wx, wy - wh * 0.5, ww * 0.17, 0, Math.PI * 2);
    ctx.fill();
  };
  wheel(-w * 0.44, 0, w * 0.24, h * 0.42);
  wheel(w * 0.44, 0, w * 0.24, h * 0.42);
  wheel(-w * 0.4, -h * 0.3, w * 0.15, h * 0.26);
  wheel(w * 0.4, -h * 0.3, w * 0.15, h * 0.26);

  // body shell
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.08);
  bodyGrad.addColorStop(0, c.body);
  bodyGrad.addColorStop(1, c.dark);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -h * 0.1);
  ctx.quadraticCurveTo(-w * 0.5, -h * 0.44, -w * 0.3, -h * 0.52);
  ctx.lineTo(-w * 0.2, -h * 0.66);
  ctx.lineTo(w * 0.2, -h * 0.66);
  ctx.lineTo(w * 0.3, -h * 0.52);
  ctx.quadraticCurveTo(w * 0.5, -h * 0.44, w * 0.46, -h * 0.1);
  ctx.quadraticCurveTo(0, h * 0.02, -w * 0.46, -h * 0.1);
  ctx.fill();
  // racing stripe
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(-w * 0.055, -h * 0.64, w * 0.11, h * 0.5);
  // number plate
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(-w * 0.13, -h * 0.34, w * 0.26, h * 0.2, w * 0.04);
  ctx.fill();
  ctx.fillStyle = "#14141c";
  ctx.font = `900 ${Math.round(h * 0.17)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(kart.position || ""), 0, -h * 0.235);
  // exhausts
  ctx.fillStyle = "#8b93a7";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * w * 0.17, -h * 0.15, w * 0.055, h * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // spoiler
  ctx.fillStyle = c.dark;
  ctx.fillRect(-w * 0.34, -h * 0.62, w * 0.07, h * 0.2);
  ctx.fillRect(w * 0.27, -h * 0.62, w * 0.07, h * 0.2);
  ctx.beginPath();
  ctx.roundRect(-w * 0.48, -h * 0.7, w * 0.96, h * 0.11, h * 0.05);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(-w * 0.48, -h * 0.7, w * 0.96, h * 0.035);

  // driver: suit, arms to the wheel, helmet with stripe + visor hint
  ctx.fillStyle = c.dark;
  ctx.beginPath();
  ctx.roundRect(-w * 0.15, -h * 0.8, w * 0.3, h * 0.32, w * 0.11);
  ctx.fill();
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = w * 0.09;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-w * 0.15, -h * 0.74);
  ctx.lineTo(-w * 0.3, -h * 0.58);
  ctx.moveTo(w * 0.15, -h * 0.74);
  ctx.lineTo(w * 0.3, -h * 0.58);
  ctx.stroke();
  const helmetR = w * 0.152;
  ctx.fillStyle = c.helmet;
  ctx.beginPath();
  ctx.arc(0, -h * 0.92, helmetR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c.body;
  ctx.beginPath();
  ctx.arc(0, -h * 0.92, helmetR, Math.PI * 1.18, Math.PI * 1.82);
  ctx.lineTo(0, -h * 0.92);
  ctx.fill();
  // centre stripe down the back of the helmet (we see the driver from behind)
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.roundRect(-helmetR * 0.22, -h * 0.92 - helmetR * 0.96, helmetR * 0.44, helmetR * 1.5, helmetR * 0.2);
  ctx.fill();

  // drift sparks at the rear wheels, colour = charge tier
  if (kart.drifting) {
    const tier = driftTier(kart.driftCharge);
    const spark = tier >= 2 ? "#ff9a2e" : tier === 1 ? "#3ad6ff" : "#cfd6e4";
    ctx.fillStyle = spark;
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? -1 : 1;
      const px = side * w * (0.44 + ((i * 37 + Math.floor(time * 30)) % 10) / 42);
      const py = -h * 0.05 - ((i * 53 + Math.floor(time * 40)) % 10) / 10 * h * 0.22;
      ctx.beginPath();
      ctx.arc(px, py, w * 0.016 + (i % 3) * w * 0.006, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // bubble shield
  if (kart.shieldT > 0) {
    const pulse = 1 + Math.sin(time * 5) * 0.03;
    ctx.strokeStyle = "rgba(58,214,255,0.9)";
    ctx.lineWidth = Math.max(2, w * 0.018);
    ctx.fillStyle = "rgba(58,214,255,0.13)";
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.48, w * 0.62 * pulse, h * 0.62 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  // rival name tag
  if (!isPlayer && w > 64) {
    ctx.font = `800 ${Math.max(11, Math.round(w * 0.085))}px system-ui, sans-serif`;
    const tw = ctx.measureText(kart.name).width;
    const ty = groundY - h * 1.32;
    ctx.fillStyle = "rgba(16,10,34,0.72)";
    ctx.beginPath();
    ctx.roundRect(x - tw / 2 - 8, ty - w * 0.062, tw + 16, w * 0.124, w * 0.05);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(kart.name, x, ty);
  }
}

function drawPlayerKart(ctx, W, H, state, time) {
  const { player } = state;
  const bounce = Math.abs(player.speed) > 100
    ? Math.sin(time * 26) * (player.offroad ? 5 : 1.6)
    : 0;
  const x = W / 2 + player.steerVis * W * 0.035;
  const groundY = H - 26 + bounce;
  const w = Math.min(W * 0.27, 348);
  drawKart(ctx, x, groundY, w, player, time, true);
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.color;
    if (p.rect) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawSpeedLines(ctx, W, H, time) {
  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.sin(time * 7 + i) * 0.12;
    const r1 = Math.min(W, H) * 0.47;
    const r2 = r1 + 42 + ((i * 47 + Math.floor(time * 24)) % 36);
    ctx.beginPath();
    ctx.moveTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1);
    ctx.lineTo(W / 2 + Math.cos(a) * r2, H / 2 + Math.sin(a) * r2);
    ctx.stroke();
  }
}

// --------------------------------------------------------------------- sky
function drawSky(ctx, W, H, theme, state) {
  const horizon = H / 2;
  const grad = ctx.createLinearGradient(0, 0, 0, horizon * 1.25);
  theme.sky.forEach((color, i) => grad.addColorStop(i / (theme.sky.length - 1), color));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const drift = (state.skyOffset || 0) % W;
  const sunX = W * 0.72 - drift * 0.25;
  const sunY = horizon - H * 0.16;
  const sunR = H * 0.115;
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 3.2);
  glow.addColorStop(0, theme === THEMES.night ? "rgba(220,220,255,0.5)" : "rgba(255,180,84,0.65)");
  glow.addColorStop(1, "rgba(255,180,84,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.sunCore;
  ctx.beginPath();
  ctx.arc(sunX, sunY - sunR * 0.18, sunR * 0.72, 0, Math.PI * 2);
  ctx.fill();
  if (theme !== THEMES.night) {
    // synthwave slits across the lower sun
    ctx.fillStyle = theme.sky[2];
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(sunX - sunR, sunY + sunR * (0.25 + i * 0.24), sunR * 2, sunR * 0.07);
    }
  }

  // clouds
  ctx.fillStyle = theme.cloud;
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 263 - drift * (0.4 + i * 0.07)) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = H * (0.06 + (i % 3) * 0.06);
    const cw = 74 + (i % 4) * 30;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, cw * 0.17, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.4, cy + 6, cw * 0.6, cw * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // distant harbour skyline silhouette with crane arms
  ctx.fillStyle = theme.silhouette;
  const base = horizon + 4;
  for (let i = 0; i < 14; i++) {
    const bx = ((i * 173 - drift * 0.8) % (W + 240) + W + 240) % (W + 240) - 120;
    const bw = 62 + (i % 4) * 30;
    const bh = 24 + ((i * 53) % 52);
    ctx.fillRect(bx, base - bh, bw, bh);
    if (i % 4 === 1) {
      ctx.fillRect(bx + bw * 0.4, base - bh - 52, 6, 52);
      ctx.fillRect(bx + bw * 0.4, base - bh - 52, 74, 6);
    }
  }
  // lit windows at night / glinting at sunset
  ctx.fillStyle = theme === THEMES.night ? "rgba(255,214,120,0.9)" : "rgba(255,214,150,0.55)";
  for (let i = 0; i < 46; i++) {
    const wx = ((i * 97 - drift * 0.8) % (W + 60) + W + 60) % (W + 60) - 30;
    const wy = base - 14 - ((i * 37) % 66);
    ctx.fillRect(wx, wy, 4, 5);
  }

  // birds
  ctx.strokeStyle = "rgba(30,14,50,0.8)";
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 5; i++) {
    const bx = ((i * 311 + state.time * 14 - drift) % (W + 120) + W + 120) % (W + 120) - 60;
    const by = H * (0.12 + (i % 3) * 0.05) + Math.sin(state.time * 2 + i) * 5;
    const flap = Math.sin(state.time * 7 + i * 1.7) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap);
    ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap);
    ctx.stroke();
  }
}
