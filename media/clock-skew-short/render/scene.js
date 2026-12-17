/* Clock Skew — "TIMELINE CORRUPTED"
 * Deterministic, frame-indexed procedural renderer (1080x1920, 30 fps, 6.0 s).
 * window.renderFrame(i) draws frame i and returns a PNG data URL.
 *
 * Look: 40mm anamorphic @ T2.0 emulation — thin focal plane, vertical-oval bokeh,
 * horizontal cyan flares, Vision3 500T-style grain + red halation, 180° shutter
 * (sub-frame accumulation on moving shots).
 */
'use strict';

const W = 1080, H = 1920, FPS = 30, NF = 180;
const FONT = '"JetBrains Mono","DejaVu Sans Mono",monospace';
const OB = '#0A0D12';
const CYA = [0, 240, 255], RED = [255, 42, 60], AMB = [255, 176, 46], GRN = [70, 255, 130];
const WHT = [242, 250, 255], YEL = [240, 196, 60];

const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(0, Math.min(1, a))})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const eOut3 = t => 1 - Math.pow(1 - clamp(t), 3);
const eIO3 = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const eOutBack = (t, s = 1.7) => { t = clamp(t); const c = s + 1; return 1 + c * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); };
function rnd(a, b = 0, c = 0) {
  let h = (Math.floor(a) * 374761393 + Math.floor(b) * 668265263 + Math.floor(c) * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  h = Math.imul(h, -1252372727); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/* ---------------------------------------------------------------- canvases */
function mk(w = W, h = H) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const OUT = document.getElementById('c'), O = OUT.getContext('2d');
const CV = {}, G = {};
for (const k of ['far', 'hero', 'hud', 'emis', 'bok', 'vol', 'fg', 'logs', 'hi', 'sub', 'tmp', 'rot', 'ban', 'frame'])
  { CV[k] = mk(); G[k] = CV[k].getContext('2d'); }
function clearLayers(keys) { for (const k of keys) { const g = G[k]; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.shadowBlur = 0; g.clearRect(0, 0, W, H); } }

/* ---------------------------------------------------------------- textures */
function hexPath(g, cx, cy, r) { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); }
const MESH = (() => {               // perforated hexagonal intake mesh, tile = 24 x 42 units, drawn at 3x
  const S = 3, c = mk(24 * S, 42 * S), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 42 * S); gr.addColorStop(0, '#323b47'); gr.addColorStop(1, '#212833');
  g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
  const R = 14 * S * 0.70, pts = [[0, 0], [24, 0], [12, 21], [0, 42], [24, 42]];
  for (const [x, y] of pts) { hexPath(g, x * S, y * S - 1.4 * S, R + 0.9 * S); g.fillStyle = 'rgba(150,170,190,0.30)'; g.fill(); }
  g.globalCompositeOperation = 'destination-out';
  for (const [x, y] of pts) { hexPath(g, x * S, y * S, R); g.fill(); }
  return c;
})();
const BRUSH = (() => {              // brushed anodized aluminium streaks
  const c = mk(512, 128), g = c.getContext('2d');
  for (let i = 0; i < 900; i++) {
    const y = rnd(i, 1) * 128, x = rnd(i, 2) * 512, l = 40 + rnd(i, 3) * 260, a = 0.03 + rnd(i, 4) * 0.08;
    g.fillStyle = rnd(i, 5) < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.4})`;
    g.fillRect(x, y, l, 0.6 + rnd(i, 6)); g.fillRect(x - 512, y, l, 1);
  }
  return c;
})();
const SCAN = (() => { const c = mk(4, 2), g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(0, 1, 4, 1); return c; })();
const patCache = new Map();
function pat(g, img) { const k = img; if (!patCache.has(g)) patCache.set(g, new Map()); const m = patCache.get(g); if (!m.has(k)) m.set(k, g.createPattern(img, 'repeat')); return m.get(k); }

/* ---------------------------------------------------------------- 3D camera */
const cam = { x: 0, y: 4.2, z: 7, f: 1100, cx: 540, cy: 960 };
function P(x, y, z) { const d = Math.max(0.05, cam.z - z); return [cam.cx + cam.f * (x - cam.x) / d, cam.cy - cam.f * (y - cam.y) / d, d]; }
const scaleAt = z => cam.f / Math.max(0.05, cam.z - z);
const coc = (d, dF) => Math.min(150, 44 * Math.abs(1 - dF / d));          // circle-of-confusion radius, px
function poly(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
function line3(g, a, b, col, lw) { const p = P(...a), q = P(...b); g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
function hull(ps) {
  const p = ps.map(v => [v[0], v[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop(); return lo.concat(up);
}

/* ---------------------------------------------------------------- optics */
function bokeh(g, x, y, r, col, a) {          // anamorphic: vertically-oval discs with a faint bright rim
  if (a < 0.004) return;
  if (r < 1.6) { g.fillStyle = rgba(col, a); g.fillRect(x - 0.8, y - 1, 1.6, 2); return; }
  g.save(); g.translate(x, y); g.scale(0.66, 1);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
  gr.addColorStop(0, rgba(col, a * 0.55)); gr.addColorStop(0.78, rgba(col, a * 0.62));
  gr.addColorStop(0.92, rgba(col, a * 0.85)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 6.2832); g.fill(); g.restore();
}
function flare(g, x, y, len, a, col = CYA) {  // horizontal anamorphic streak
  if (a < 0.004) return;
  g.save(); g.globalCompositeOperation = 'lighter';
  let gr = g.createLinearGradient(x - len, 0, x + len, 0);
  gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(0.5, rgba(mix(col, WHT, 0.4), a)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.fillRect(x - len, y - 0.9, 2 * len, 1.8);
  g.translate(x, y); g.scale(len / 14, 1);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 14); rg.addColorStop(0, rgba(col, a * 0.32)); rg.addColorStop(1, rgba(col, 0));
  g.fillStyle = rg; g.fillRect(-14, -14, 28, 28);
  g.restore();
  g.save(); g.globalCompositeOperation = 'lighter';
  const cg = g.createRadialGradient(x, y, 0, x, y, 18); cg.addColorStop(0, rgba(WHT, a * 0.5)); cg.addColorStop(1, rgba(col, 0));
  g.fillStyle = cg; g.fillRect(x - 18, y - 18, 36, 36); g.restore();
}

/* ---------------------------------------------------------------- hardware */
const PY = [5.64, 4.775, 3.96];               // blade / HUD centre heights (ft) — lands HUD at 20% / 38% / 55% of frame
const U = 0.1458, RBASE = 0.35;
function buildRack(seed, blades) {
  const devs = [], occ = blades ? PY.map((y, i) => ({ y0: y - U, y1: y + U, type: 'blade', idx: i, seed: 900 + i })) : [];
  let y = RBASE, k = 0; const top = RBASE + 42 * U;
  const fill = (a, b) => {
    let yy = a;
    while (b - yy > 0.01) {
      const r = rnd(seed, k++, 7); let type = r < 0.38 ? 'switch' : r < 0.80 ? 'server' : 'blank';
      let hh = (type === 'server' ? 2 : 1) * U;
      if (yy + hh > b + 1e-3) { hh = b - yy; type = hh > U * 0.95 ? 'switch' : 'blank'; }
      devs.push({ y0: yy, y1: yy + hh, type, seed: seed * 1000 + k }); yy += hh;
    }
  };
  for (const b of occ) { fill(y, b.y0); devs.push(b); y = b.y1; }
  fill(y, top); return devs;
}
const HERO = buildRack(11, true), NEIGH_L = buildRack(23, false), NEIGH_R = buildRack(37, false);
let LEDS = [];                                // emitters collected while drawing (x, y, col, a, r)

function torx(g, x, y, r, gl, gc) {
  if (r < 0.9) return;
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  gr.addColorStop(0, '#3c4652'); gr.addColorStop(1, '#10151b');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
  g.fillStyle = '#04060a'; g.beginPath();
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, rr = (i % 2 ? 0.27 : 0.56) * r; const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a); i ? g.lineTo(px, py) : g.moveTo(px, py); }
  g.closePath(); g.fill();
  if (gl > 0.01) { g.fillStyle = rgba(gc || WHT, gl); g.beginPath(); g.arc(x - r * 0.4, y - r * 0.42, Math.max(0.7, r * 0.2), 0, 6.2832); g.fill(); }
}
function meshFill(g, x0, y0, x1, y1, s) {
  const p = pat(g, MESH), k = (s * 0.05 / 24) / 3;
  p.setTransform(new DOMMatrix([k, 0, 0, k, x0, y0]));
  g.fillStyle = p; g.fillRect(x0, y0, x1 - x0, y1 - y0);
}
function led(g, x, y, r, col, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(mix(col, WHT, 0.5), a)); gr.addColorStop(0.35, rgba(col, a * 0.7)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function drawDevice(g, x0, y0, x1, y1, d, s, T, lit, bounce) {
  const w = x1 - x0, h = y1 - y0; if (h < 0.8) return;
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, '#1b222b'); gr.addColorStop(0.1, '#11161d'); gr.addColorStop(1, '#0a0d12');
  g.fillStyle = gr; g.fillRect(x0, y0, w, h);
  const bp = pat(g, BRUSH); bp.setTransform(new DOMMatrix([s / 900, 0, 0, s / 900, x0, y0]));
  g.globalAlpha = 0.55 * lit; g.fillStyle = bp; g.fillRect(x0, y0, w, h); g.globalAlpha = 1;
  const lw = Math.max(1, 0.004 * s);
  g.fillStyle = 'rgba(0,0,0,0.9)'; g.fillRect(x0, y1 - lw, w, lw);
  g.fillStyle = rgba(CYA, 0.20 * lit); g.fillRect(x0, y0, w, Math.max(1, 0.0028 * s));   // cold cyan rim on the top edge
  const ear = 0.075 * s, sr = Math.min(0.011 * s, h * 0.16);
  const bI = bounce ? bounce.I : 0, bC = bounce ? bounce.c : WHT;
  g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x0, y0, ear, h); g.fillRect(x1 - ear, y0, ear, h);
  if (d.type !== 'blank') { torx(g, x0 + ear * 0.5, y0 + h * 0.5, sr, 0.18 * lit, WHT); torx(g, x1 - ear * 0.5, y0 + h * 0.5, sr, 0.18 * lit, WHT); }

  if (d.type === 'blank') {
    g.fillStyle = 'rgba(0,0,0,0.55)';
    const n = Math.max(1, Math.floor(h / (0.035 * s)));
    for (let i = 0; i < n; i++) { const yy = y0 + h * (i + 0.5) / n; g.fillRect(x0 + ear + 0.06 * s, yy - 0.004 * s, w - 2 * ear - 0.12 * s, Math.max(1, 0.008 * s)); }
    return;
  }
  if (d.type === 'switch') {
    const n = 24, px0 = x0 + ear + 0.10 * s, px1 = x1 - ear - 0.28 * s, pw = (px1 - px0) / n;
    for (let i = 0; i < n; i++) {
      const xx = px0 + i * pw, yy = y0 + h * 0.42;
      g.fillStyle = '#030406'; g.fillRect(xx + pw * 0.12, yy, pw * 0.76, h * 0.42);
      if (rnd(d.seed, i, 3) < 0.35) { g.fillStyle = rgba(YEL, 0.75); g.fillRect(xx + pw * 0.22, yy + h * 0.06, pw * 0.56, h * 0.30); }
      const rate = 8 + rnd(d.seed, i, 4) * 34, on = rnd(d.seed, i, Math.floor(T * rate) + 5) > 0.45;
      if (on) { const c = rnd(d.seed, i, 6) < 0.8 ? GRN : AMB; const lx = xx + pw * 0.5, ly = y0 + h * 0.26;
        g.fillStyle = rgba(mix(c, WHT, 0.3), 0.95 * lit); g.fillRect(lx - pw * 0.12, ly - 0.004 * s, pw * 0.24, Math.max(1, 0.008 * s));
        LEDS.push([lx, ly, c, 0.55 * lit, 0.012 * s]); }
    }
    return;
  }
  // server / blade: dark backplate, LEDs behind perforated mesh, then the mesh
  const blade = d.type === 'blade';
  const mx0 = x0 + ear + (blade ? 0.16 : 0.10) * s, mx1 = x1 - ear - (blade ? 0.16 : 0.30) * s;
  const my0 = y0 + h * 0.13, my1 = y1 - h * 0.13;
  g.fillStyle = '#030507'; g.fillRect(mx0, my0, mx1 - mx0, my1 - my0);
  const nl = blade ? 7 : 4;
  for (let i = 0; i < nl; i++) {
    const rate = 10 + rnd(d.seed, i, 9) * 38, on = rnd(d.seed, i, Math.floor(T * rate) + 11) > 0.38;
    if (!on) continue;
    const c = rnd(d.seed, i, 12) < 0.62 ? GRN : AMB;
    const lx = lerp(mx0, mx1, 0.06 + 0.88 * rnd(d.seed, i, 13)), ly = lerp(my0, my1, 0.25 + 0.5 * rnd(d.seed, i, 14));
    led(g, lx, ly, 0.035 * s, c, 0.9 * lit);
    LEDS.push([lx, ly, c, 0.45 * lit, 0.02 * s]);
  }
  meshFill(g, mx0, my0, mx1, my1, s);
  // mesh insert frame + corner torx screws
  g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = Math.max(1, 0.006 * s); g.strokeRect(mx0, my0, mx1 - mx0, my1 - my0);
  g.fillStyle = rgba(CYA, 0.16 * lit); g.fillRect(mx0, my0 - Math.max(1, 0.003 * s), mx1 - mx0, Math.max(1, 0.0025 * s));
  if (blade) {
    const tr = Math.min(0.0095 * s, h * 0.1), glA = 0.12 + 0.85 * bI;
    for (const [tx, ty] of [[mx0 - 0.05 * s, my0 + h * 0.06], [mx1 + 0.05 * s, my0 + h * 0.06], [mx0 - 0.05 * s, my1 - h * 0.06], [mx1 + 0.05 * s, my1 - h * 0.06]]) {
      torx(g, tx, ty, tr, glA, mix(bC, WHT, 0.45));
      if (bI > 0.05) LEDS.push([tx - tr * 0.4, ty - tr * 0.42, bC, 0.35 * bI, tr * 0.6, 'glint']);
    }
    // brushed rack handle on the left ear
    const hx = x0 + ear * 0.5, hw = Math.max(2, 0.02 * s), hy0 = y0 + h * 0.18, hy1 = y1 - h * 0.18;
    const hg = g.createLinearGradient(hx - hw, 0, hx + hw, 0);
    hg.addColorStop(0, '#59636f'); hg.addColorStop(0.45, '#2a3139'); hg.addColorStop(1, '#14191f');
    g.fillStyle = hg; g.fillRect(hx - hw / 2, hy0, hw, hy1 - hy0);
    g.fillStyle = rgba(mix(CYA, bC, bI), 0.25 + 0.6 * bI); g.fillRect(hx - hw / 2, hy0, Math.max(1, hw * 0.18), hy1 - hy0);
  }
}
function drawRack(g, X, Y, s, T, o) {
  const { x0, x1 } = o, w = x1 - x0, ex0 = x0 + w * 0.105, ex1 = x1 - w * 0.105;
  const top = Y(7), bot = Y(0);
  if (bot < -10 || top > H + 10) return;
  g.fillStyle = '#06080b'; g.fillRect(X(x0), top, X(x1) - X(x0), bot - top);
  for (const [a, b, rimLeft] of [[x0, x0 + 0.08, false], [x1 - 0.08, x1, true]]) {
    const pg = g.createLinearGradient(X(a), 0, X(b), 0);
    pg.addColorStop(0, '#0d1117'); pg.addColorStop(0.5, '#151b23'); pg.addColorStop(1, '#0a0d12');
    g.fillStyle = pg; g.fillRect(X(a), top, X(b) - X(a), bot - top);
    g.fillStyle = rgba(CYA, 0.22 * o.lit); g.fillRect(rimLeft ? X(a) : X(b) - Math.max(1, 0.003 * s), top, Math.max(1, 0.003 * s), bot - top);
  }
  g.fillStyle = '#0f141a'; g.fillRect(X(x0), top, X(x1) - X(x0), Math.max(2, 0.05 * s));
  g.fillStyle = rgba(CYA, 0.18 * o.lit); g.fillRect(X(x0), top, X(x1) - X(x0), Math.max(1, 0.003 * s));
  // vertical cable management: braided black Cat6a bundles + translucent yellow fibre cords
  for (const [a, b] of [[x0 + 0.08, ex0 - 0.012], [ex1 + 0.012, x1 - 0.08]]) {
    const ca = X(a), cb = X(b), cwid = cb - ca;
    g.fillStyle = '#040507'; g.fillRect(ca, Y(6.6), cwid, Y(0.3) - Y(6.6));
    for (let i = 0; i < 4; i++) {
      const cx = ca + cwid * (0.2 + 0.2 * i), lw = Math.max(1, 0.016 * s);
      g.strokeStyle = '#0c1015'; g.lineWidth = lw; g.beginPath(); g.moveTo(cx, Y(6.6)); g.lineTo(cx + Math.sin(i) * lw, Y(0.3)); g.stroke();
      g.strokeStyle = rgba(CYA, 0.07 * o.lit); g.lineWidth = Math.max(0.6, lw * 0.15); g.beginPath(); g.moveTo(cx - lw * 0.3, Y(6.6)); g.lineTo(cx - lw * 0.3 + Math.sin(i) * lw, Y(0.3)); g.stroke();
    }
    for (let j = 0; j < 2; j++) {
      g.strokeStyle = rgba(YEL, 0.42 * o.lit); g.lineWidth = Math.max(0.8, 0.006 * s); g.beginPath();
      for (let k = 0; k <= 24; k++) { const yy = lerp(6.5, 0.4, k / 24); const xx = ca + cwid * (0.35 + 0.3 * j + 0.22 * Math.sin(yy * 2.1 + j * 2 + o.x0)); k ? g.lineTo(xx, Y(yy)) : g.moveTo(xx, Y(yy)); }
      g.stroke();
    }
  }
  for (const d of o.devs) {
    const yt = Y(d.y1), yb = Y(d.y0);
    if (yb < -40 || yt > H + 40) continue;
    const bounce = (d.type === 'blade' && o.pans) ? o.pans[d.idx] : null;
    drawDevice(g, X(ex0), yt, X(ex1), yb, d, s, T, o.lit, bounce);
    if (bounce && bounce.I > 0.01) {          // coloured bounce light from the HUD glass 3" in front
      g.save(); g.globalCompositeOperation = 'lighter';
      const cx = X(0), cy = (yt + yb) / 2, rx = (X(ex1) - X(ex0)) * 0.62, ry = (yb - yt) * 1.9;
      g.translate(cx, cy); g.scale(rx / ry, 1);
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, ry);
      rg.addColorStop(0, rgba(bounce.c, 0.30 * bounce.I)); rg.addColorStop(0.55, rgba(bounce.c, 0.10 * bounce.I)); rg.addColorStop(1, rgba(bounce.c, 0));
      g.fillStyle = rg; g.fillRect(-ry, -ry, 2 * ry, 2 * ry); g.restore();
    }
  }
}

/* ---------------------------------------------------------------- corridor */
const SCRATCH = [...Array(70)].map((_, i) => [(rnd(i, 31) - 0.5) * 5, 0.2 + rnd(i, 32) * 11, (rnd(i, 33) - 0.5) * 0.9, (rnd(i, 34) - 0.5) * 0.25]);
const DUST = [...Array(420)].map((_, i) => ({ x: (rnd(i, 41) - 0.5) * 4.8, y0: rnd(i, 42) * 8.6, z: -0.3 + rnd(i, 43) * 10, ph: rnd(i, 44) * 6.28, sp: 0.07 + rnd(i, 45) * 0.12, b: 0.25 + rnd(i, 46) * 0.75 }));
let STRIP_PTS = [];
function drawCorridor(g, bk, vol, e, T, dF) {
  const zmax = cam.z - 0.7;
  g.fillStyle = '#040508'; poly(g, [P(-2.6, 8.6, 0), P(2.6, 8.6, 0), P(2.6, 8.6, zmax), P(-2.6, 8.6, zmax)]); g.fill();
  g.fillStyle = '#05070a'; poly(g, [P(-2.6, 7, 0), P(2.6, 7, 0), P(2.6, 8.6, 0), P(-2.6, 8.6, 0)]); g.fill();
  // cable ladder tray above the end row
  for (const yy of [7.45, 7.7]) line3(g, [-2.6, yy, 0.6], [2.6, yy, 0.6], 'rgba(90,110,130,0.22)', 2);
  for (let x = -2.4; x <= 2.4; x += 0.4) line3(g, [x, 7.45, 0.6], [x, 7.7, 0.6], 'rgba(90,110,130,0.14)', 1.5);
  // anti-static epoxy floor
  const fp = [P(-2.6, 0, 0), P(2.6, 0, 0), P(2.6, 0, zmax), P(-2.6, 0, zmax)];
  const fg = g.createLinearGradient(0, fp[0][1], 0, H); fg.addColorStop(0, '#0f1318'); fg.addColorStop(1, '#07090c');
  g.fillStyle = fg; poly(g, fp); g.fill();
  for (let z = 0; z < zmax; z += 2) line3(g, [-2.6, 0, z], [2.6, 0, z], 'rgba(120,160,180,0.05)', 1);
  for (const x of [-2, 0, 2]) line3(g, [x, 0, 0], [x, 0, zmax], 'rgba(120,160,180,0.05)', 1);
  for (const [x, z, dx, dz] of SCRATCH) if (z + dz < zmax && z < zmax) line3(g, [x, 0, z], [x + dx, 0, z + dz], 'rgba(170,200,215,0.05)', 0.8);
  // flanking 42U racks
  for (const sd of [-1, 1]) for (let r = 0; r < 7; r++) {
    const z0 = r * 2; if (z0 > zmax) break; const z1 = Math.min(z0 + 2, zmax), x = sd * 2.6;
    g.fillStyle = '#0a0d12'; poly(g, [P(x, 0, z0), P(x, 7, z0), P(x, 7, z1), P(x, 0, z1)]); g.fill();
    for (let u = 0; u <= 42; u += 2) { const y = RBASE + u * U; line3(g, [x, y, z0], [x, y, z1], u % 6 === 0 ? rgba(CYA, 0.07) : 'rgba(255,255,255,0.028)', 1); }
    line3(g, [x, 0, z0 + 0.04], [x, 7, z0 + 0.04], rgba(CYA, 0.16), 1.6);
    line3(g, [x, 7, z0], [x, 7, z1], rgba(CYA, 0.12), 1.2);
    for (let u = 0; u < 42; u++) for (let j = 0; j < 2; j++) {
      const id = (sd + 2) * 10000 + r * 200 + u * 2 + j; if (rnd(id, 11) < 0.38) continue;
      const z = z0 + 0.2 + rnd(id, 12) * 1.55; if (z > zmax) continue;
      const rate = 6 + rnd(id, 13) * 30; if (rnd(id, 14, Math.floor(T * rate)) < 0.35) continue;
      const q = rnd(id, 15), col = q < 0.6 ? GRN : q < 0.85 ? AMB : CYA;
      const [sx, sy, d] = P(x, RBASE + (u + 0.5) * U, z);
      if (sx < -80 || sx > W + 80 || sy < -80 || sy > H + 80) continue;
      const r0 = Math.max(1.2, coc(d, dF)); bokeh(bk, sx, sy, r0, col, Math.min(0.7, 0.5 * 5 / Math.max(5, r0)) + 0.05);
    }
  }
  // recessed linear LED strips + volumetric shafts
  STRIP_PTS = [];
  const zs = cam.z - 2.6;
  for (const sx0 of [-1.25, 1.25]) for (let za = -0.5; za < zs; za += 4) {
    const zb = Math.min(za + 3.2, zs);
    const a = P(sx0, 8.55, za), b = P(sx0, 8.55, zb), lw = Math.min(5, Math.max(1.5, 0.09 * cam.f / ((a[2] + b[2]) / 2)));
    g.strokeStyle = 'rgba(205,252,255,0.95)'; g.lineWidth = lw; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    e.strokeStyle = rgba(CYA, 0.85); e.lineWidth = lw * 3; e.beginPath(); e.moveTo(a[0], a[1]); e.lineTo(b[0], b[1]); e.stroke();
    STRIP_PTS.push(a);
    const pts = []; for (const [x, y] of [[sx0 - 0.1, 8.5], [sx0 + 0.1, 8.5], [sx0 - 0.6, 0.3], [sx0 + 0.6, 0.3]]) for (const z of [za, zb]) pts.push(P(x, y, z));
    const hp = hull(pts), ty = Math.min(a[1], b[1]), by = Math.max(...pts.map(p => p[1]));
    const sg = vol.createLinearGradient(0, ty, 0, by);
    sg.addColorStop(0, rgba(CYA, 0.20)); sg.addColorStop(0.35, rgba(CYA, 0.07)); sg.addColorStop(1, rgba(CYA, 0));
    vol.fillStyle = sg; poly(vol, hp); vol.fill();
  }
}
function drawDust3D(g, t, dF) {
  for (const p of DUST) {
    const y = ((p.y0 + p.sp * t + 0.05 * Math.sin(t * 1.1 + p.ph)) % 8.6 + 8.6) % 8.6;
    const x = p.x + 0.04 * Math.sin(t * 0.7 + p.ph * 2), d = cam.z - p.z;
    if (d < 0.35) continue;
    const [sx, sy] = P(x, y, p.z); if (sx < -160 || sx > W + 160 || sy < -160 || sy > H + 160) continue;
    const shaft = Math.exp(-Math.pow((Math.abs(x) - 1.25) / 0.42, 2));
    const r = Math.max(0.9, coc(d, dF) * 0.6 + 0.5);
    const a = p.b * (0.06 + 0.94 * shaft) * 0.6 * Math.min(1, 5 / r);
    bokeh(g, sx, sy, r, mix(CYA, WHT, 0.4), a);
  }
}

/* ---------------------------------------------------------------- HUD glass panels */
const LABELS = ['SRV-01 | ', 'SRV-02 | ', 'SRV-03 | '];
const DIGITS = ['14:04:12', '14:01:09', '13:57:44'];
function msOf(i, T) {                                       // independent, out-of-cadence millisecond counters
  let v;
  if (i === 0) v = 118 + (T - 1.2) * 1000;
  else if (i === 2) v = 512 + (T - 1.2) * 470;
  else { const k = Math.floor((T - 1.2) * 30); let acc = 0; for (let j = 0; j < k; j++) acc += rnd(j, 77) < 0.3 ? 0 : 4 + rnd(j, 78) * 16; v = 41 + acc; }
  v = clamp(Math.floor(v), 0, 999); return '.' + String(v).padStart(3, '0');
}
function textRGB(g, txt, x, y, col, a, split) {
  if (split > 0.05) {
    g.save(); g.globalCompositeOperation = 'lighter'; g.shadowBlur = 0;
    g.fillStyle = `rgba(255,0,30,${0.55 * a})`; g.fillText(txt, x + split, y);
    g.fillStyle = `rgba(0,90,255,${0.55 * a})`; g.fillText(txt, x - split, y);
    g.restore();
  }
  g.fillStyle = rgba(col, a); g.fillText(txt, x, y);
}
function measurePanel(g, fs) {
  g.font = `500 ${fs}px ${FONT}`; const wl = g.measureText('SRV-02 | ').width;
  g.font = `600 ${fs}px ${FONT}`; const wd = g.measureText('14:01:09').width;
  g.font = `500 ${fs * 0.58}px ${FONT}`; const wm = g.measureText('.000').width;
  return { wl, wd, wm, gap: fs * 0.06, total: wl + wd + fs * 0.06 + wm };
}
/* st: {reveal, border, borderA, i, ms, red, split, glitch, dx, fs, labelBlur, alpha, textCol} */
function drawPanel(g, e, cx, cy, s, st) {
  const w = 1.85 * s, h = 0.36 * s, x0 = cx - w / 2, y0 = cy - h / 2, a = st.alpha ?? 1;
  if (st.reveal <= 0 || a <= 0) return;
  const fs = st.fs || 0.135 * s, m = measurePanel(g, fs);
  const ry = y0 + h * (1 - st.reveal);
  for (const c of [g, e]) { c.save(); c.beginPath(); c.rect(x0 - 40, ry - 3, w + 80, h * st.reveal + 46); c.clip(); }
  // smoked glass slab
  const gg = g.createLinearGradient(0, y0, 0, y0 + h);
  gg.addColorStop(0, `rgba(16,26,34,${0.70 * a})`); gg.addColorStop(1, `rgba(5,9,13,${0.66 * a})`);
  g.fillStyle = gg; g.fillRect(x0, y0, w, h);
  g.fillStyle = `rgba(255,255,255,${0.10 * a})`; g.fillRect(x0, y0 + 1, w, Math.max(1, h * 0.006));
  // border + corner brackets
  const bA = st.borderA * a, bw = Math.max(1.5, s * 0.0035);
  g.strokeStyle = rgba(st.border, bA * 0.75); g.lineWidth = bw; g.strokeRect(x0, y0, w, h);
  e.strokeStyle = rgba(st.border, bA * 0.9); e.lineWidth = bw * 2.5; e.strokeRect(x0, y0, w, h);
  const cl = s * 0.08; g.strokeStyle = rgba(mix(st.border, WHT, 0.3), Math.min(1, bA * 1.2)); g.lineWidth = bw * 1.8;
  for (const [px, py, sx, sy] of [[x0, y0, 1, 1], [x0 + w, y0, -1, 1], [x0, y0 + h, 1, -1], [x0 + w, y0 + h, -1, -1]]) {
    g.beginPath(); g.moveTo(px + sx * cl, py); g.lineTo(px, py); g.lineTo(px, py + sy * cl * 0.6); g.stroke();
  }
  // typography
  const tx = cx - m.total / 2 + (st.dx || 0), base = cy + fs * 0.36;
  const tc = st.textCol || WHT, glowC = st.red ? RED : CYA;
  g.textBaseline = 'alphabetic';
  g.shadowColor = rgba(glowC, 0.9); g.shadowBlur = 4;
  g.font = `500 ${fs}px ${FONT}`;
  if (st.labelBlur) g.filter = `blur(${st.labelBlur}px)`;
  textRGB(g, LABELS[st.i], tx, base, WHT, 0.92 * a, st.red ? (st.split || 0) : 0);
  g.filter = 'none';
  const dxg = st.glitchDx || 0, dX = tx + m.wl + dxg;
  g.font = `600 ${fs}px ${FONT}`;
  if (st.glitch > 0) {                                     // horizontal slice tear + RGB trails
    const n = 6, th = fs * 1.05, top = base - fs * 0.82;
    for (let k = 0; k < n; k++) {
      g.save(); g.beginPath(); g.rect(dX - 60, top + th * k / n, m.wd + 200, th / n + 0.5); g.clip();
      const off = (rnd(k, 51, st.gseed) - 0.5) * 26 * st.glitch;
      g.save(); g.globalCompositeOperation = 'lighter'; g.shadowBlur = 0;
      g.fillStyle = `rgba(255,0,30,${0.7 * a})`; g.fillText(DIGITS[st.i], dX + off + 9 * st.glitch, base);
      g.fillStyle = `rgba(0,90,255,${0.7 * a})`; g.fillText(DIGITS[st.i], dX + off - 7 * st.glitch, base);
      g.restore();
      g.fillStyle = rgba(tc, a); g.fillText(DIGITS[st.i], dX + off, base);
      g.restore();
    }
  } else textRGB(g, DIGITS[st.i], dX, base, tc, a, st.red ? (st.split || 0) : 0);
  g.font = `500 ${fs * 0.58}px ${FONT}`;
  textRGB(g, st.ms, tx + m.wl + m.wd + m.gap + dxg, base, mix(tc, WHT, 0.25), 0.85 * a, st.red ? (st.split || 0) * 0.7 : 0);
  g.shadowBlur = 0;
  // glow copy for bloom
  e.font = `600 ${fs}px ${FONT}`; e.fillStyle = rgba(st.red ? RED : CYA, 0.55 * a); e.fillText(DIGITS[st.i], dX, base);
  // 1px CRT scanlines over the glass
  const sp = pat(g, SCAN); sp.setTransform(new DOMMatrix([1, 0, 0, 1, 0, 0]));
  g.fillStyle = sp; g.globalAlpha = 0.55; g.fillRect(x0, y0, w, h); g.globalAlpha = 1;
  // vertical scan-reveal edge
  if (st.reveal < 1) { g.fillStyle = rgba(mix(CYA, WHT, 0.5), 0.9 * (1 - st.reveal)); g.fillRect(x0, ry - 1, w, 2.5); e.fillStyle = rgba(CYA, 1 - st.reveal); e.fillRect(x0, ry - 3, w, 6); }
  g.restore(); e.restore();
  return { x0, y0, w, h };
}

/* ---------------------------------------------------------------- compositing helpers */
function bloomInto(S, src, k = 1) {
  S.save(); S.globalCompositeOperation = 'lighter';
  S.filter = 'blur(2px)'; S.globalAlpha = 0.9 * k; S.drawImage(src, 0, 0);
  S.filter = 'blur(12px)'; S.globalAlpha = 0.55 * k; S.drawImage(src, 0, 0);
  S.restore();
  const t = G.tmp; t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, H);
  t.filter = 'blur(28px)'; t.drawImage(src, 0, 0); t.filter = 'none';
  t.globalCompositeOperation = 'source-atop'; t.fillStyle = 'rgb(255,80,45)'; t.fillRect(0, 0, W, H);   // red-orange halation
  t.globalCompositeOperation = 'source-over';
  S.save(); S.globalCompositeOperation = 'screen'; S.globalAlpha = 0.30 * k; S.drawImage(CV.tmp, 0, 0); S.restore();
}

/* ================================================================ SHOT 1 + SHOT 3 (3D corridor) */
function panelState1(i, t, T) {
  const tI = 1.2 + i * 0.07, rev = clamp((t - tI) / 0.16);
  let border = CYA, bA = 0.55;
  if (i === 1) { const k = sstep(1.3, 1.9, T); border = mix(AMB, RED, k); bA = rnd(Math.floor(T * 30), 61) < 0.22 ? 0.25 : 0.95; }
  return { reveal: rev, border, borderA: bA * (1 + 1.5 * (1 - rev) * (rev > 0)), i, ms: msOf(i, T), red: false, I: rev * (0.75 + 0.25 * (i === 1 ? bA : 1)), c: CYA };
}
function render3D(t, T, o) {
  clearLayers(['far', 'hero', 'hud', 'emis', 'bok', 'vol', 'fg', 'sub']);
  G.vol.globalCompositeOperation = 'lighter';
  LEDS = [];
  cam.z = o.camZ; cam.x = o.camX || 0; cam.y = o.camY || 4.2;
  const dF = cam.z;
  drawCorridor(G.far, G.bok, G.vol, G.emis, T, dF);
  const pans = [0, 1, 2].map(i => o.panel(i));
  const s = scaleAt(0), X = x => cam.cx + s * (x - cam.x), Y = y => cam.cy - s * (y - cam.y);
  drawRack(G.hero, X, Y, s, T, { x0: -2.6, x1: -1.0, devs: NEIGH_L, lit: 0.55 });
  drawRack(G.hero, X, Y, s, T, { x0: 1.0, x1: 2.6, devs: NEIGH_R, lit: 0.55 });
  drawRack(G.hero, X, Y, s, T, { x0: -1.0, x1: 1.0, devs: HERO, lit: 1, pans: pans.map(p => ({ I: p.I, c: p.c })) });
  for (const [x, y, c, a, r] of LEDS) led(G.emis, x, y, Math.max(2, r * 2), c, a * 0.7);
  drawDust3D(G.fg, t, dF);
  // HUD glass panels, 3" in front of the chassis
  const sp = scaleAt(0.25), pos = [];
  for (let i = 0; i < 3; i++) {
    const cx = cam.cx + sp * (0 - cam.x), cy = cam.cy - sp * (PY[i] - cam.y); pos.push([cx, cy, sp]);
    if (o.drawPanels !== false) drawPanel(G.hud, G.emis, cx, cy, sp, pans[i]);
  }
  if (o.hud) o.hud(G.hud, G.emis, pos, pans);

  // ---- composite
  const S = G.sub;
  S.fillStyle = OB; S.fillRect(0, 0, W, H);
  S.filter = `blur(${o.farBlur ?? 5}px)`; S.drawImage(CV.far, 0, 0); S.filter = 'none';
  S.save(); S.globalCompositeOperation = 'lighter'; S.filter = 'blur(22px)'; S.drawImage(CV.vol, 0, 0); S.restore();
  S.save(); S.globalCompositeOperation = 'lighter'; S.drawImage(CV.bok, 0, 0); S.restore();
  if ((o.heroBlur || 0) > 0.3) S.filter = `blur(${o.heroBlur}px)`;
  S.drawImage(CV.hero, 0, 0); S.filter = 'none';
  // diffuse mirror-like floor reflection of the racks
  const floorY = cam.cy + cam.f * cam.y / cam.z;
  if (floorY < H) {
    S.save(); S.beginPath(); S.rect(0, floorY, W, H - floorY); S.clip();
    S.translate(0, 2 * floorY); S.scale(1, -1); S.filter = 'blur(7px)';
    S.globalAlpha = 0.13; S.drawImage(CV.hero, 0, 0);
    S.globalCompositeOperation = 'lighter'; S.globalAlpha = 0.25; S.drawImage(CV.emis, 0, 0);
    S.restore();
  }
  // warm-to-cold top wash from the overhead strips (keeps 90/10 shadow ratio)
  const wash = S.createLinearGradient(0, 0, 0, H * 0.6); wash.addColorStop(0, rgba(CYA, 0.035)); wash.addColorStop(1, rgba(CYA, 0));
  S.save(); S.globalCompositeOperation = 'lighter'; S.fillStyle = wash; S.fillRect(0, 0, W, H); S.restore();
  S.drawImage(CV.hud, 0, 0);
  bloomInto(S, CV.emis, 1);
  S.save(); S.globalCompositeOperation = 'lighter'; S.drawImage(CV.fg, 0, 0); S.restore();
  if (o.flares) o.flares(S, pos);
  return { canvas: CV.sub, pos };
}

/* ================================================================ SHOT 2 (100mm macro on SRV-02) */
const LOGS = [
  '[14:03:58] sshd[2214]: session opened for svc_backup',
  '[14:02:41] kernel: nf_conntrack: table full',
  '[14:00:58] chronyd: System clock wrong by 183.4 s',
  '[13:58:30] auditd: USER_AUTH res=success uid=1003',
  '[14:04:07] firewalld: REJECT TCP 10.20.4.17:51122',
  '[14:00:12] sudo: svc_backup : COMMAND=/usr/bin/tar',
  '[13:59:47] rsyslogd: action suspended, retrying',
  '[14:03:19] ntpd: no servers reachable',
  '[14:02:05] smbd: connection from 10.20.4.17 closed',
  '[13:57:51] systemd: Started Daily Cleanup',
  '[14:03:40] nginx: POST /api/export 200 10.20.4.17',
  '[14:01:33] dns: query cdn-sync.example.net A',
  '[14:02:27] postgres: checkpoint complete',
  '[13:58:44] chronyd: no selectable sources',
  '[14:04:02] kernel: eth0: link up, 10 Gbps full duplex',
  '[14:00:36] sshd[2190]: Accepted publickey for ops',
];
const HL = ['[14:04:12] AUTH_LOGIN_SUCCESS', '[14:01:09] DATA_EXFIL_COMPLETE'];
const MDUST = [...Array(110)].map((_, i) => ({ x: rnd(i, 81) * W, y: rnd(i, 82) * 1400, z: rnd(i, 83), ph: rnd(i, 84) * 6.28, b: 0.3 + rnd(i, 85) * 0.7 }));
const BEAM = [[150, -200], [1180, 470], [-120, 470]];
function inTri(p, a, b, c) { const s = (a, b, c) => (a[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (a[1] - c[1]); const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a); return !(((d1 < 0) || (d2 < 0) || (d3 < 0)) && ((d1 > 0) || (d2 > 0) || (d3 > 0))); }

function renderMacro(t, T) {
  clearLayers(['hero', 'hud', 'emis', 'bok', 'fg', 'logs', 'hi', 'sub', 'tmp']);
  LEDS = [];
  const PX = 540, PYm = 600;
  const zoom = t < 3.2 ? 1 + 0.015 * clamp((t - 2.0) / 1.2) : 1.015 + 0.10 * eIO3((t - 3.2) / 0.8);
  const red = T >= 2.333, gl = (T >= 2.30 && T < 2.44);
  const flood = red ? 0.62 + 0.38 * Math.exp(-(t - 2.333) * 5) : 0.55;
  const bc = red ? RED : CYA;
  const s = 780, X = x => PX + x * s, Y = y => PYm - (y - PY[1]) * s;
  const pans = [{ I: 0.35, c: CYA }, { I: flood * 1.35, c: bc }, { I: 0.35, c: CYA }];
  drawRack(G.hero, X, Y, s, T, { x0: -1.0, x1: 1.0, devs: HERO, lit: 1, pans });
  // red/cyan flood over the whole steel bezel
  { const g = G.hero; g.save(); g.globalCompositeOperation = 'lighter';
    g.translate(PX, PYm); g.scale(2.6, 1); const rg = g.createRadialGradient(0, 0, 0, 0, 0, 330);
    rg.addColorStop(0, rgba(bc, 0.30 * flood)); rg.addColorStop(1, rgba(bc, 0)); g.fillStyle = rg; g.fillRect(-330, -330, 660, 660); g.restore(); }

  const S = G.sub, zb = 1 + (zoom - 1) * 0.75;
  const Z = (g, z) => g.setTransform(z, 0, 0, z, PX * (1 - z), PYm * (1 - z));
  S.setTransform(1, 0, 0, 1, 0, 0); S.fillStyle = OB; S.fillRect(0, 0, W, H);
  // everything off the focal plane melts away
  Z(S, zb); S.filter = 'blur(13px)'; S.drawImage(CV.hero, 0, 0); S.filter = 'none';
  // razor-thin sharp band: digits plane + the hex mesh 3" behind them
  { const g = G.tmp; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(CV.hero, 0, 0); g.globalCompositeOperation = 'destination-in';
    const mg = g.createLinearGradient(0, PYm - 190, 0, PYm + 190);
    mg.addColorStop(0, 'rgba(0,0,0,0)'); mg.addColorStop(0.22, 'rgba(0,0,0,1)'); mg.addColorStop(0.78, 'rgba(0,0,0,1)'); mg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mg; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  S.drawImage(CV.tmp, 0, 0);
  // LED bokeh off the focal plane, glow on it
  for (const [x, y, c, a, r, kind] of LEDS) {
    const dy = Math.abs(y - PYm);
    if (dy > 150) { const q = rnd(x * 7, y * 3, 5); if (q < 0.5) continue; bokeh(G.bok, x, y, (7 + dy * 0.04) * (0.7 + 0.8 * rnd(x, y, 6)), c, Math.min(0.38, a * 0.75) * (0.5 + q * 0.5)); }
    else led(G.emis, x, y, Math.max(3, r * (kind === 'glint' ? 2.5 : 1.6)), c, a * (kind === 'glint' ? 1.4 : 0.8));
  }
  S.save(); S.globalCompositeOperation = 'lighter'; S.drawImage(CV.bok, 0, 0); S.restore();
  // out-of-focus SRV-03 glass far below: soft cyan glow only
  { S.save(); S.globalCompositeOperation = 'lighter'; S.filter = 'blur(26px)'; S.fillStyle = rgba(CYA, 0.10);
    S.fillRect(-60, Y(PY[2]) + 40, W + 120, 0.36 * 860); S.restore(); }

  // ---- SIEM syslog waterfall behind the glass (shot 2B)
  const lt = t - 3.2;
  if (lt > -0.001) {
    const L = G.logs, fin = sstep(0, 0.12, lt);
    L.textBaseline = 'alphabetic';
    const layers = [{ fs: 20, a: 0.17, sp: 33, v: 520, x: 130, col: [110, 205, 222], blur: 2.6, off: 5 },
                    { fs: 27, a: 0.62, sp: 41, v: 940, x: 58, col: [178, 232, 242], blur: 0, off: 0 }];
    for (const ly of layers) {
      L.font = `400 ${ly.fs}px ${FONT}`; L.filter = ly.blur ? `blur(${ly.blur}px)` : 'none';
      const scroll = lt * ly.v, first = Math.floor(scroll / ly.sp), frac = scroll - first * ly.sp;
      for (let idx = 0; idx < Math.ceil(1150 / ly.sp) + 2; idx++) {
        const y = 120 + idx * ly.sp - frac, k = idx + first;
        if (y < 110 || y > 1260) continue;
        const txt = LOGS[((k + ly.off) % LOGS.length + LOGS.length) % LOGS.length];
        L.fillStyle = rgba(ly.col, ly.a * fin); L.fillText(txt, ly.x, y);
      }
    }
    L.filter = 'none'; L.globalCompositeOperation = 'destination-in';
    const lg = L.createLinearGradient(0, 120, 0, 1250);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.12, 'rgba(0,0,0,1)'); lg.addColorStop(0.85, 'rgba(0,0,0,1)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
    L.fillStyle = lg; L.fillRect(0, 0, W, H); L.globalCompositeOperation = 'source-over';
    Z(S, 1 + (zoom - 1) * 0.9); S.drawImage(CV.logs, 0, 0);
  }

  // ---- the SRV-02 glass HUD
  const sp = 860, m100 = measurePanel(G.hud, 100);
  const fs = Math.min(0.135 * sp, 100 * 1025 / 1.115 / m100.total);
  const k = Math.floor(T * 30);
  let jit = 0; if (T >= 2.44) jit = (rnd(k, 71) < 0.35 ? (rnd(k, 72) - 0.5) * 4 : 0);
  const st = {
    reveal: 1, i: 1, ms: msOf(1, T), fs, labelBlur: 1.5, alpha: 1,
    border: red ? RED : mix(AMB, RED, 0.8), borderA: red ? 0.95 : (rnd(k, 61) < 0.22 ? 0.3 : 0.95),
    red, split: red ? 2 : 0, textCol: red ? RED : WHT,
    glitch: gl ? (T < 2.40 ? 1 : 0.45) : 0, gseed: k, glitchDx: T >= 2.30 ? 5 + jit : 0,
  };
  drawPanel(G.hud, G.emis, PX, PYm, sp, st);
  Z(S, zoom); S.drawImage(CV.hud, 0, 0);

  // ---- two entries jump out of the stream: EXFIL (14:01:09) slides ABOVE AUTH (14:04:12)
  if (lt > 0) {
    const g = G.hi, pop = sstep(0.12, 0.22, lt), swap = eIO3((lt - 0.27) / 0.32);
    const fsH = 37, rowA = 880, rowB = 960;
    g.font = `700 ${fsH}px ${FONT}`; g.textBaseline = 'middle';
    for (let j = 0; j < 2; j++) {
      // j=0 AUTH starts above, j=1 EXFIL starts below; then they trade places
      const y0 = j === 0 ? rowA : rowB, y1 = j === 0 ? rowB : rowA;
      const arc = Math.sin(swap * Math.PI) * (j === 1 ? 70 : -40);
      const wT = g.measureText(HL[j]).width, y = lerp(y0, y1, swap) + (1 - pop) * 60, x = 540 - (wT + 30) / 2 + arc;
      const sc = lerp(0.82, 1, pop);
      const flash = lt > 0.12 && lt < 0.2 ? 1 : (rnd(k, 90 + j) < 0.12 ? 0.55 : 0);
      const wTxt = g.measureText(HL[j]).width;
      g.save(); g.translate(x, y); g.scale(sc, sc);
      g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
      g.fillStyle = `rgba(4,6,9,${0.97 * pop})`; g.fillRect(-26, -34, wTxt + 56, 68);
      g.shadowBlur = 0; g.shadowOffsetY = 0;
      g.fillStyle = rgba(RED, 0.95 * pop); g.fillRect(-26, -34, 7, 68);
      g.strokeStyle = rgba(RED, (0.45 + 0.5 * flash) * pop); g.lineWidth = 2; g.strokeRect(-26, -34, wTxt + 56, 68);
      g.shadowColor = rgba(RED, 0.9); g.shadowBlur = 5;
      textRGB(g, HL[j], 0, 2, mix(RED, WHT, 0.18 + 0.5 * flash), pop, 2);
      g.restore();
      G.emis.save(); G.emis.translate(x, y); G.emis.scale(sc, sc); G.emis.fillStyle = rgba(RED, 0.35 * pop * (1 + flash)); G.emis.fillRect(-26, -34, 7, 68);
      G.emis.font = g.font; G.emis.textBaseline = 'middle'; G.emis.fillStyle = rgba(RED, 0.35 * pop); G.emis.fillText(HL[j], 0, 2); G.emis.restore();
    }
    // out-of-order marker between the rows
    if (swap > 0.98) { const wx = 540 - (g.measureText(HL[1]).width + 30) / 2 - 62; g.fillStyle = rgba(RED, 0.9); g.font = `700 26px ${FONT}`; g.textBaseline = 'middle'; g.fillText('▲', wx, rowA); g.fillText('▼', wx, rowB); }
    Z(S, zoom * 1.02); S.drawImage(CV.hi, 0, 0);
  }

  // ---- foreground projection beam + dust motes passing through it
  { const f = G.fg; f.globalCompositeOperation = 'lighter';
    const bg = f.createLinearGradient(0, -200, 0, 470); bg.addColorStop(0, rgba(bc, 0.0)); bg.addColorStop(1, rgba(bc, 0.07));
    f.fillStyle = bg; poly(f, BEAM); f.fill();
    for (const p of MDUST) {
      const x = (p.x + t * (18 + 30 * p.z) + 20 * Math.sin(t + p.ph)) % (W + 100) - 50, y = p.y - t * (25 + 40 * p.z);
      const inB = inTri([x, y], ...BEAM) ? 1 : 0.12, r = 2 + p.z * p.z * 46;
      bokeh(f, x, y, r, mix(bc, WHT, 0.35), p.b * inB * 0.55 * Math.min(1, 7 / r) * (red ? 1 : 0.7));
    } }
  S.setTransform(1, 0, 0, 1, 0, 0);
  S.save(); S.filter = 'blur(10px)'; S.globalCompositeOperation = 'lighter'; S.drawImage(CV.fg, 0, 0); S.restore();
  Z(S, zoom); bloomInto(S, CV.emis, red ? 1.15 : 1); S.setTransform(1, 0, 0, 1, 0, 0);
  // flares: glints off the torx screws + the panel edge
  flare(S, 540, PYm - 0.36 * 860 / 2 * zoom, 620, red ? 0.18 : 0.12, CYA);
  if (red) flare(S, 540, PYm + 6, 760, 0.35 * Math.exp(-(t - 2.333) * 6), CYA);
  if (gl) { S.save(); S.globalCompositeOperation = 'lighter'; S.fillStyle = rgba(T < 2.333 ? WHT : RED, 0.06); S.fillRect(0, 0, W, H); S.restore(); }
  return CV.sub;
}

/* ================================================================ SHOT 3 overlays */
const BAR_TGT = [104, -136, -232], BAR_BURST = [-300, 330, -420];
function drawBars(g, e, t, T, pos, dim) {
  const ys = pos.map(p => p[1]), ax = 540, k = Math.floor(T * 30);
  const ay0 = ys[0] - 120, ay1 = ys[2] + 95, axA = sstep(4.05, 4.2, t) * dim;
  if (axA > 0) {
    const mid = (ay0 + ay1) / 2, half = (ay1 - ay0) / 2 * sstep(4.05, 4.2, t);
    g.save(); g.shadowColor = rgba(WHT, 0.9); g.shadowBlur = 10; g.fillStyle = rgba(WHT, 0.95 * axA); g.fillRect(ax - 1.5, mid - half, 3, half * 2); g.restore();
    for (let yy = ay0; yy <= ay1; yy += 38) { g.fillStyle = rgba(WHT, 0.45 * axA); g.fillRect(ax - 9, yy, 18, 1.5); }
    g.font = `600 26px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = `rgba(4,6,9,${0.85 * axA})`; g.fillRect(ax - 82, ay1 + 20, 164, 40);
    g.letterSpacing = '4px'; g.fillStyle = rgba(WHT, 0.9 * axA); g.fillText('UTC REF', ax + 2, ay1 + 41); g.letterSpacing = '0px'; g.textAlign = 'left';
  }
  for (let i = 0; i < 3; i++) {
    const tf = 4.12 + i * 0.03; if (t < tf) continue;
    const form = sstep(tf, tf + 0.2, t);
    const tA = 4.34 + i * 0.04;
    let off = t < tA ? lerp(0, BAR_BURST[i], eOut3((t - tf) / (tA - tf))) : lerp(BAR_BURST[i], BAR_TGT[i], eOutBack((t - tA) / 0.42, 2.4));
    let jy = 0;
    if (T > 4.78) { off += (rnd(i, 99, k) - 0.5) * 6 + (rnd(i, 98, k) < 0.14 ? (rnd(i, 97, k) - 0.5) * 16 : 0); jy = (rnd(i, 96, k) - 0.5) * 2.5; }
    const mx = ax + off, y = ys[i] + jy, hl = 250 * form, a = form * dim;
    // fractured crimson timeline bar with jagged ends
    g.beginPath(); const tooth = 9;
    g.moveTo(mx - hl, y - 9);
    for (let q = 0; q <= 4; q++) g.lineTo(mx - hl - (q % 2 ? tooth : 0), y - 9 + q * 4.5);
    g.lineTo(mx + hl, y + 9);
    for (let q = 0; q <= 4; q++) g.lineTo(mx + hl + (q % 2 ? tooth : 0), y + 9 - q * 4.5);
    g.closePath();
    g.fillStyle = rgba(RED, 0.92 * a); g.fill();
    e.fillStyle = rgba(RED, 0.8 * a); e.fillRect(mx - hl, y - 10, 2 * hl, 20);
    g.fillStyle = 'rgba(5,6,9,0.9)';
    for (let q = 0; q < 3; q++) { const cx = mx - hl + (0.22 + 0.27 * q + 0.05 * rnd(i, q, 5)) * 2 * hl; g.fillRect(cx, y - 9, 2, 18); }
    // event marker
    g.fillStyle = rgba(WHT, a); g.fillRect(mx - 2, y - 30, 4, 60);
    g.beginPath(); g.moveTo(mx - 10, y - 42); g.lineTo(mx + 10, y - 42); g.lineTo(mx, y - 31); g.closePath(); g.fill();
    e.fillStyle = rgba(WHT, 0.5 * a); e.fillRect(mx - 3, y - 30, 6, 60);
    // miss gap: marker -> axis
    if (t > tA + 0.3) {
      const ga = sstep(tA + 0.3, tA + 0.45, t) * a;
      g.strokeStyle = rgba(RED, 0.95 * ga); g.lineWidth = 2; g.setLineDash([7, 6]);
      g.beginPath(); g.moveTo(mx, y + 26); g.lineTo(ax, y + 26); g.stroke(); g.setLineDash([]);
      g.fillStyle = rgba(RED, ga); g.fillRect(mx - 1, y + 19, 2, 14); g.fillRect(ax - 1, y + 19, 2, 14);
    }
    // label chip
    g.font = `600 33px ${FONT}`; g.textBaseline = 'middle';
    const lab = LABELS[i] + DIGITS[i], lw = g.measureText(lab).width, lx = mx - lw / 2, lyy = y - 70;
    g.fillStyle = `rgba(4,6,9,${0.85 * a})`; g.fillRect(lx - 14, lyy - 24, lw + 28, 48);
    g.strokeStyle = rgba(RED, 0.6 * a); g.lineWidth = 1.5; g.strokeRect(lx - 14, lyy - 24, lw + 28, 48);
    g.shadowColor = rgba(RED, 0.8); g.shadowBlur = 4; textRGB(g, lab, lx, lyy + 1, WHT, a, 2); g.shadowBlur = 0;
  }
}
function fracturePanels(g, e, t, T, pos) {
  // 4.00–4.30: the crimson panels tear into horizontal shards that feed the bars
  const p = sstep(4.08, 4.30, t); if (p >= 1) return;
  const c = G.tmp; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
  const k = Math.floor(T * 30);
  for (let i = 0; i < 3; i++) drawPanel(c, e, pos[i][0], pos[i][1], pos[i][2], { reveal: 1, i, ms: msOf(i, 2.0), border: RED, borderA: 0.95, red: true, split: 2, textCol: WHT, alpha: 1 });
  const n = 7;
  for (let i = 0; i < 3; i++) {
    const h = 0.36 * pos[i][2], y0 = pos[i][1] - h / 2 - 6;
    for (let q = 0; q < n; q++) {
      const sy = y0 + (h + 12) * q / n, sh = (h + 12) / n;
      const dx = (rnd(i, q, 3) - 0.5) * 520 * eOut3(p) + (p > 0 ? (rnd(i, q, k) - 0.5) * 10 : 0);
      g.globalAlpha = 1 - p; g.drawImage(CV.tmp, 0, sy, W, sh, dx, sy + (rnd(i, q, 4) - 0.5) * 18 * p, W, sh);
    }
  }
  g.globalAlpha = 1;
}
function drawBanner(g, t, T) {
  if (t < 5.2) return 0;
  const p = eOut3((t - 5.2) / 0.11), cx = 540, cy = 330, w = 950, h = 240;
  const y0 = cy - h / 2 - (1 - p) * 70, x0 = cx - w / 2;
  const lock = T >= 5.3 && T < 5.37 ? 1 : 0, pulse = t >= 5.5 ? Math.exp(-(t - 5.5) * 6.5) : 0;
  g.save(); g.globalAlpha = p;
  g.translate(cx, y0 + h / 2); g.scale(1 + (1 - p) * 0.05, 1 + (1 - p) * 0.05); g.translate(-cx, -(y0 + h / 2));
  g.fillStyle = 'rgba(6,7,10,0.93)'; g.fillRect(x0, y0, w, h);
  // hazard stripe band
  g.save(); g.beginPath(); g.rect(x0 + 12, y0 + 12, w - 24, 16); g.clip();
  for (let x = x0 - 40; x < x0 + w + 40; x += 34) { g.fillStyle = rgba(RED, 0.95); g.beginPath(); g.moveTo(x, y0 + 28); g.lineTo(x + 16, y0 + 12); g.lineTo(x + 32, y0 + 12); g.lineTo(x + 16, y0 + 28); g.closePath(); g.fill(); }
  g.restore();
  g.strokeStyle = rgba(RED, 1); g.lineWidth = 3.5; g.strokeRect(x0, y0, w, h);
  if (lock) { g.strokeStyle = rgba(WHT, 0.9); g.lineWidth = 2; g.strokeRect(x0 - 3, y0 - 3, w + 6, h + 6); }
  // corner brackets snap in
  const cb = 34, out = (1 - sstep(5.22, 5.3, t)) * 40;
  g.strokeStyle = rgba(WHT, 0.95); g.lineWidth = 4;
  for (const [px, py, sx, sy] of [[x0, y0, -1, -1], [x0 + w, y0, 1, -1], [x0, y0 + h, -1, 1], [x0 + w, y0 + h, 1, 1]]) {
    const bx = px + sx * (12 + out), by = py + sy * (12 + out);
    g.beginPath(); g.moveTo(bx - sx * cb, by); g.lineTo(bx, by); g.lineTo(bx, by - sy * cb); g.stroke();
  }
  // typography
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  let fs = 76; g.font = `800 ${fs}px ${FONT}`; while (g.measureText('TIMELINE CORRUPTED').width > w - 90) { fs -= 2; g.font = `800 ${fs}px ${FONT}`; }
  g.shadowColor = rgba(RED, 0.9); g.shadowBlur = 6 + 18 * pulse;
  textRGB(g, 'TIMELINE CORRUPTED', cx, y0 + 128, RED, 1, 2);
  g.shadowBlur = 0;
  g.font = `600 26px ${FONT}`; g.letterSpacing = '4px';
  g.fillStyle = rgba(WHT, 0.96); g.fillText('CLOCK SKEW > 5 MIN | LOGS INADMISSIBLE', cx + 2, y0 + 196);
  g.letterSpacing = '0px'; g.textAlign = 'left';
  g.restore();
  return pulse;
}
function tiltAt(t) {
  if (t < 5.2) return 4;
  if (t < 5.29) return lerp(4, -0.35, eIO3((t - 5.2) / 0.09));
  if (t < 5.37) return -0.35 * (1 - eIO3((t - 5.29) / 0.08));
  return 0;
}
function renderShot3(t, T) {
  const whip = eOut3((t - 4.0) / 0.28);
  const camZ = lerp(4.55, 5.2, whip), camX = lerp(0.32, 0, whip);
  const red3 = p => ({ reveal: 1, i: p, ms: msOf(p, 2.0), border: RED, borderA: 0.95, red: true, split: 2, textCol: WHT, I: 0.75, c: RED });
  const r = render3D(t, T, {
    camZ, camX, heroBlur: 0, farBlur: 6, drawPanels: false,
    panel: i => red3(i),
    hud: (g, e, pos) => {
      if (t < 4.08) for (let i = 0; i < 3; i++) drawPanel(g, e, pos[i][0], pos[i][1], pos[i][2], red3(i));
      else fracturePanels(g, e, t, T, pos);
      drawBars(g, e, t, T, pos, t >= 5.2 ? 0.8 : 1);
    },
    flares: (S, pos) => { if (t < 4.2) flare(S, pos[1][0], pos[1][1], 700, 0.3 * (1 - (t - 4) / 0.2), CYA); },
  });
  // Dutch tilt (rotate the whole camera), snaps level at 5.2
  const R = G.rot; R.setTransform(1, 0, 0, 1, 0, 0); R.globalCompositeOperation = 'source-over'; R.globalAlpha = 1;
  R.fillStyle = OB; R.fillRect(0, 0, W, H);
  const ang = tiltAt(t) * Math.PI / 180, sc = 1.125, pvx = 540, pvy = 820;
  R.translate(pvx, pvy); R.rotate(ang); R.scale(sc, sc); R.translate(-pvx, -pvy);
  R.drawImage(r.canvas, 0, 0); R.setTransform(1, 0, 0, 1, 0, 0);
  // alert banner locks into the upper third
  clearLayers(['ban']);
  const pulse = drawBanner(G.ban, t, T);
  if (t >= 5.2) {
    if (pulse > 0.01) {                           // one heavy pulse: red wash over the upper racks
      const wg = R.createRadialGradient(540, 300, 50, 540, 360, 1000);
      wg.addColorStop(0, rgba(RED, 0.34 * pulse)); wg.addColorStop(1, rgba(RED, 0));
      R.save(); R.globalCompositeOperation = 'screen'; R.fillStyle = wg; R.fillRect(0, 0, W, 1300); R.restore();
    }
    R.save(); R.globalCompositeOperation = 'lighter'; R.filter = 'blur(14px)'; R.globalAlpha = 0.55 + 1.2 * pulse; R.drawImage(CV.ban, 0, 0);
    R.filter = 'blur(40px)'; R.globalAlpha = 0.25 + 0.9 * pulse; R.drawImage(CV.ban, 0, 0); R.restore();
    R.drawImage(CV.ban, 0, 0);
    const lockF = clamp(1 - (t - 5.3) / 0.25); if (t >= 5.3) flare(R, 540, 330 - 120, 640, 0.45 * lockF, CYA);
    if (pulse > 0.02) flare(R, 540, 330 + 120, 760, 0.4 * pulse, CYA);
  }
  return CV.rot;
}

/* ================================================================ SHOT 1 */
function renderShot1(t, T) {
  const camZ = 7 - 4 * eOut3(t / 2.0);
  const sway = 0.012 * Math.sin(t * 2.1);
  const r = render3D(t, T, {
    camZ, camX: sway, camY: 4.2 + 0.006 * Math.sin(t * 1.7), heroBlur: 3.5 * (1 - sstep(0.0, 0.55, t)), farBlur: 5,
    panel: i => panelState1(i, t, T),
    flares: (S, pos) => {
      for (const a of STRIP_PTS) if (a[1] > -20 && a[1] < 700 && a[0] > -50 && a[0] < W + 50) flare(S, a[0], a[1], 260, 0.10, CYA);
      for (let i = 0; i < 3; i++) {
        const tI = 1.2 + i * 0.07, rv = clamp((t - tI) / 0.16);
        if (rv > 0 && rv < 1) flare(S, pos[i][0], pos[i][1] - 0.36 * pos[i][2] / 2 + 0.36 * pos[i][2] * (1 - rv), 560, 0.55 * (1 - rv), CYA);
        if (rv >= 1) flare(S, pos[i][0] - 0.925 * pos[i][2], pos[i][1] - 0.18 * pos[i][2], 180, 0.07, CYA);
      }
    },
  });
  return r.canvas;
}

/* ================================================================ frame assembly + post */
const VIG = (() => { const c = mk(), g = c.getContext('2d'); const rg = g.createRadialGradient(540, 820, 420, 540, 900, 1350);
  rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,0.6)'); g.fillStyle = rg; g.fillRect(0, 0, W, H); return c; })();
const MASK = (() => {                     // safe zones: dark low-contrast caption strip + obsidian PiP quadrant
  const c = mk(), g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 1110, 0, H);
  lg.addColorStop(0, 'rgba(10,13,18,0)'); lg.addColorStop(0.28, 'rgba(10,13,18,0.80)'); lg.addColorStop(0.55, 'rgba(10,13,18,0.93)'); lg.addColorStop(1, 'rgba(10,13,18,0.97)');
  g.fillStyle = lg; g.fillRect(0, 1110, W, H - 1110);
  const rg = g.createRadialGradient(1080, 1920, 0, 1080, 1920, 900);
  rg.addColorStop(0, 'rgba(10,13,18,1)'); rg.addColorStop(0.62, 'rgba(10,13,18,0.96)'); rg.addColorStop(1, 'rgba(10,13,18,0)');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  return c;
})();
const GRAIN = mk(540, 960), GGc = GRAIN.getContext('2d'), GID = GGc.createImageData(540, 960), G32 = new Uint32Array(GID.data.buffer);
function makeGrain(seed) {
  let s = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
  for (let i = 0; i < G32.length; i++) {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    const v = (((s & 255) + ((s >>> 8) & 255) + ((s >>> 16) & 255)) / 3) | 0;
    G32[i] = 0xff000000 | (v << 16) | (v << 8) | v;
  }
  GGc.putImageData(GID, 0, 0);
}
function post(F, fi, t) {
  F.globalCompositeOperation = 'source-over'; F.globalAlpha = 1;
  F.drawImage(VIG, 0, 0);
  F.drawImage(MASK, 0, 0);
  // barely-there dark bokeh inside the PiP landing zone
  for (let i = 0; i < 4; i++) bokeh(F, 640 + i * 110 + 20 * Math.sin(t * 0.6 + i), 1560 + (i % 2) * 140 - t * 6, 40 + i * 9, CYA, 0.03);
  makeGrain(fi);
  F.imageSmoothingEnabled = true;
  F.globalCompositeOperation = 'overlay'; F.globalAlpha = 0.20; F.drawImage(GRAIN, 0, 0, W, H);
  F.globalCompositeOperation = 'screen'; F.globalAlpha = 0.03; F.drawImage(GRAIN, 0, 0, W, H);
  F.globalCompositeOperation = 'source-over'; F.globalAlpha = 1;
}
function renderSub(t, T) {
  if (T < 2.0) return renderShot1(t, T);
  if (T < 4.0) return renderMacro(t, T);
  return renderShot3(t, T);
}
function shutterOffsets(T) {               // 180° shutter: average 3 samples across the open half of the frame on moving shots
  const moving = T < 1.3 || (T >= 3.2 && T < 4.0) || (T >= 4.0 && T < 4.5) || (T >= 5.15 && T < 5.42);
  return moving ? [1 / 12, 1 / 4, 5 / 12] : [1 / 4];
}
window.renderFrame = function (fi) {
  const T = fi / FPS, F = G.frame;
  F.setTransform(1, 0, 0, 1, 0, 0); F.globalCompositeOperation = 'source-over'; F.globalAlpha = 1; F.filter = 'none';
  F.fillStyle = OB; F.fillRect(0, 0, W, H);
  const offs = shutterOffsets(T);
  offs.forEach((o, k) => { const t = T + o / FPS, c = renderSub(t, T); F.globalAlpha = 1 / (k + 1); F.drawImage(c, 0, 0); });
  F.globalAlpha = 1;
  post(F, fi, T);
  O.drawImage(CV.frame, 0, 0);
  return OUT.toDataURL('image/png');
};
window.READY = Promise.all([
  document.fonts.load(`500 40px "JetBrains Mono"`), document.fonts.load(`600 40px "JetBrains Mono"`),
  document.fonts.load(`700 40px "JetBrains Mono"`), document.fonts.load(`800 40px "JetBrains Mono"`),
]).then(() => true);
