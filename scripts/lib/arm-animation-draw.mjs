/**
 * arm-animation-draw.mjs — procedural motion-graphics renderer for ARM exercise
 * technique animations (640×640, 24 fps, 72 frames). Pure 2D canvas drawing on
 * @napi-rs/canvas — deterministic: frame output depends only on (exercise, frame).
 *
 * No randomness / clock calls inside drawing: every "random" decoration is
 * seeded from the exercise id.
 */

export const W = 640;
export const H = 640;
export const FPS = 24;
export const FRAMES = 72;
export const DURATION = FRAMES / FPS;
export const TAU = Math.PI * 2;

/* ────────────────────────────── math / utils ────────────────────────────── */
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rad = (d) => (d * Math.PI) / 180;
export const deg = (r) => (r * 180) / Math.PI;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
export const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function rgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h,
    16,
  );
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* ────────────────────────────── palette ────────────────────────────── */
export const C = {
  ink: '#f3f7ff',
  sub: '#a8bad6',
  mute: '#7a8eae',
  accent: '#ff8a2a',
  accentHi: '#ffc24a',
  accentLo: '#e2620f',
  cyan: '#45d2ff',
  cyanDim: '#2a8fc4',
  good: '#4fe08c',
  warn: '#ffd166',
  bad: '#ff5f6d',
  violet: '#a78bfa',
  skinHi: '#ffd9b8',
  skin: '#efb086',
  skinMid: '#d48f66',
  skinLo: '#ae6e4c',
  skinDeep: '#7e4b35',
  skinLine: 'rgba(38,18,8,0.55)',
  steelHi: '#eef4fb',
  steel: '#a8b9cd',
  steelMid: '#6e8099',
  steelLo: '#3d4c62',
  steelDeep: '#222c3b',
  rubber: '#1b222d',
  rubberHi: '#46556a',
  wood: '#c08a52',
  woodHi: '#e7b987',
  woodLo: '#7d5229',
  pad: '#1b335a',
  padHi: '#3564a8',
  padLo: '#0e1d36',
  padLine: 'rgba(140,190,255,0.22)',
  band: '#2ed39a',
  bandHi: '#8bf2cf',
  bandLo: '#0f8a63',
  cable: '#6c7c93',
  cableHi: '#c3d1e4',
  strap: '#c67d3e',
  strapHi: '#eeae6f',
  strapLo: '#7e4a20',
  table: '#152540',
  tableHi: '#2a4269',
  tableLo: '#0a1424',
  orange: '#ff8a2a',
};

export const FONT = '"Segoe UI", Arial, sans-serif';
export const f = (weight, px) => `${weight} ${px}px ${FONT}`;

/* ────────────────────────────── motion profiles ────────────────────────────── */
/**
 * Returns { u, phase, dir, strain, glow }.
 *  u      0..1 contraction/rep progress (0 = start pose, 1 = peak)
 *  phase  0 start hold, 1 concentric/press, 2 peak fixation, 3 eccentric/return
 *  dir    +1 while moving to peak, -1 while returning, 0 in holds
 *  strain 0..1 effort envelope for glow / tension
 */
export function motion(kind, t) {
  const tt = ((t % 1) + 1) % 1;
  if (kind === 'iso') {
    // ramp into isometric hold, hold with subtle strain, release
    let u;
    if (tt < 0.08) u = 0;
    else if (tt < 0.24) u = easeInOutCubic((tt - 0.08) / 0.16);
    else if (tt < 0.86) u = 1;
    else u = 1 - easeInOutCubic((tt - 0.86) / 0.14);
    const phase = tt < 0.08 ? 0 : tt < 0.24 ? 1 : tt < 0.86 ? 2 : 3;
    const dir = phase === 1 ? 1 : phase === 3 ? -1 : 0;
    const hold = phase === 2 ? 1 : 0;
    const glow = phase === 2 ? 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(tt * TAU * 7)) : Math.min(1, u * 1.15);
    return { u, phase, dir, strain: hold, glow };
  }
  if (kind === 'pulse') {
    // oscillating pulses around mid/high range (tendon work)
    const osc = 0.5 - 0.5 * Math.cos(tt * TAU * 3);
    const env =
      tt < 0.08
        ? 0
        : tt < 0.16
          ? easeOutCubic((tt - 0.08) / 0.08)
          : tt < 0.9
            ? 1
            : 1 - easeInOutCubic((tt - 0.9) / 0.1);
    const u = lerp(0.42, 0.42 + 0.58 * 0.92, osc * env);
    const phase = tt < 0.1 ? 0 : tt < 0.9 ? 1 : 3;
    const dir = Math.sin(tt * TAU * 3) > 0 ? 1 : -1;
    return { u, phase, dir, strain: env * osc, glow: 0.35 + 0.65 * env * osc };
  }
  if (kind === 'slow') {
    // slow controlled rep (longer concentric + short top hold)
    let u;
    let phase;
    if (tt < 0.06) ((u = 0), (phase = 0));
    else if (tt < 0.62) ((u = easeInOutSine((tt - 0.06) / 0.56)), (phase = 1));
    else if (tt < 0.76) ((u = 1), (phase = 2));
    else ((u = 1 - easeInOutSine((tt - 0.76) / 0.24)), (phase = 3));
    const dir = phase === 1 ? 1 : phase === 3 ? -1 : 0;
    return { u, phase, dir, strain: phase === 2 ? 1 : 0, glow: phase === 2 ? 1 : 0.3 + 0.7 * u };
  }
  if (kind === 'alternate') {
    // full back-and-forth cycle: 0 → 1 → 0 (sinusoidal), used for alternating pron/sup
    const u = 0.5 - 0.5 * Math.cos(tt * TAU);
    const phase = tt < 0.5 ? 1 : 3;
    const dir = tt < 0.5 ? 1 : -1;
    return { u, phase, dir, strain: Math.abs(Math.cos(tt * TAU)) * 0.5, glow: 0.45 + 0.55 * u };
  }
  if (kind === 'sway') {
    // gentle standing hold sway (farmer walk / carry) — u unused, 0..1 slow sine
    const u = 0.5 - 0.5 * Math.cos(tt * TAU);
    const phase = tt < 0.12 ? 0 : tt < 0.88 ? 1 : 2;
    return { u, phase, dir: tt < 0.5 ? 1 : -1, strain: 0.5, glow: 0.7 + 0.3 * Math.sin(tt * TAU * 2) };
  }
  // default 'rep': start hold → concentric → peak fixation → eccentric
  let u;
  let phase;
  if (tt < 0.08) ((u = 0), (phase = 0));
  else if (tt < 0.52) ((u = easeInOutCubic((tt - 0.08) / 0.44)), (phase = 1));
  else if (tt < 0.72) ((u = 1), (phase = 2));
  else ((u = 1 - easeInOutCubic((tt - 0.72) / 0.28)), (phase = 3));
  const dir = phase === 1 ? 1 : phase === 3 ? -1 : 0;
  const strain = phase === 2 ? 1 : 0;
  const glow = phase === 2 ? 0.9 + 0.1 * (0.5 + 0.5 * Math.sin(tt * TAU * 8)) : 0.3 + 0.7 * u;
  return { u, phase, dir, strain, glow };
}

/* ────────────────────────────── text cache ────────────────────────────── */
const _fitCache = new Map();
/** Wrap text inside maxWidth/maxLines; ellipsize on word boundary. Cached. */
export function fitLines(ctx, text, maxWidth, maxLines, font) {
  const src = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  const key = `${font}|${Math.round(maxWidth)}|${maxLines}|${src}`;
  const hit = _fitCache.get(key);
  if (hit) return hit;
  const prevFont = ctx.font;
  if (font) ctx.font = font;
  const wrap = (str) => {
    const words = str.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (!cur || ctx.measureText(test).width <= maxWidth) cur = test;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };
  let lines = wrap(src);
  if (lines.length > maxLines) {
    const words = src.split(' ');
    let n = words.length;
    while (n > 1) {
      n--;
      lines = wrap(`${words.slice(0, n).join(' ')}…`);
      if (lines.length <= maxLines && ctx.measureText(lines[lines.length - 1]).width <= maxWidth) break;
    }
    if (lines.length > maxLines) lines = lines.slice(0, maxLines);
  }
  ctx.font = prevFont;
  _fitCache.set(key, lines);
  return lines;
}

/** Truncate a Russian cue nicely to <= maxChars on a word boundary. */
export function cueText(text, maxChars = 90) {
  const s = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= maxChars) return s;
  const cut = s.slice(0, maxChars - 1);
  const sp = cut.lastIndexOf(' ');
  const base = sp > maxChars * 0.55 ? cut.slice(0, sp) : cut;
  return base.replace(/[\s,;:.—–-]+$/, '') + '…';
}

/* ────────────────────────────── background ────────────────────────────── */
export function drawBackground(ctx, env) {
  // base vertical gradient
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0c1729');
  g.addColorStop(0.42, '#0a1322');
  g.addColorStop(1, '#060b13');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // cool light top-right
  g = ctx.createRadialGradient(545, 54, 0, 545, 54, 460);
  g.addColorStop(0, 'rgba(56,120,220,0.36)');
  g.addColorStop(0.45, 'rgba(30,72,150,0.15)');
  g.addColorStop(1, 'rgba(12,22,44,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // warm light low-left
  g = ctx.createRadialGradient(40, 430, 0, 40, 430, 420);
  g.addColorStop(0, 'rgba(255,120,30,0.17)');
  g.addColorStop(0.55, 'rgba(160,70,20,0.06)');
  g.addColorStop(1, 'rgba(40,20,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // teal glow bottom-right
  g = ctx.createRadialGradient(600, 560, 0, 600, 560, 300);
  g.addColorStop(0, 'rgba(40,190,230,0.10)');
  g.addColorStop(1, 'rgba(20,80,110,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // blueprint grid
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(120,160,225,0.055)';
  ctx.beginPath();
  for (let x = 40; x < W; x += 40) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
  }
  for (let y = 40; y < H; y += 40) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(130,175,240,0.075)';
  ctx.beginPath();
  for (let x = 160; x < W; x += 160) {
    ctx.moveTo(x + 0.5, 100);
    ctx.lineTo(x + 0.5, 512);
  }
  for (let y = 160; y < 512; y += 160) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
  }
  ctx.stroke();

  // faint technical rings / arcs (static, decorative)
  ctx.strokeStyle = 'rgba(120,170,235,0.07)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(320, 318, 236, 0.12, 1.42);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(320, 318, 236, 3.26, 4.56);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,170,235,0.05)';
  ctx.beginPath();
  ctx.arc(320, 318, 272, 0, TAU);
  ctx.stroke();

  // crosshair ticks on stage axes
  ctx.strokeStyle = 'rgba(150,190,245,0.18)';
  ctx.lineWidth = 1;
  const tick = (x, y, dx, dy) => {
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  };
  tick(20, 307, 7, 0);
  tick(620, 307, 7, 0);
  tick(320, 124, 0, 7);
  tick(320, 496, 0, 7);

  // seeded dust / bokeh dots
  const rnd = mulberry32(env.seed || 7);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W;
    const y = 96 + rnd() * 412;
    const r = 0.7 + rnd() * 1.9;
    const a = 0.04 + rnd() * 0.13;
    ctx.fillStyle = rnd() > 0.7 ? `rgba(255,175,110,${a})` : `rgba(150,195,255,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // vignette
  ctx.restore();
  g = ctx.createRadialGradient(320, 315, 170, 320, 315, 440);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.62, 'rgba(0,0,0,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0.64)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/* ────────────────────────────── low-level primitives ────────────────────────────── */
export function rr(ctx, x, y, w, h, r) {
  const rr2 = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr2);
}

export function panel(ctx, x, y, w, h, r, opts = {}) {
  ctx.save();
  if (opts.shadow !== false) {
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = opts.shadowBlur ?? 16;
    ctx.shadowOffsetY = opts.shadowY ?? 6;
  }
  rr(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, opts.fillTop || 'rgba(18,31,54,0.92)');
  g.addColorStop(1, opts.fillBottom || 'rgba(9,17,31,0.94)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = opts.lineWidth ?? 1;
  ctx.strokeStyle = opts.stroke || 'rgba(130,170,230,0.22)';
  ctx.stroke();
  if (opts.highlight !== false) {
    // top glass highlight
    ctx.save();
    rr(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1));
    ctx.clip();
    const hg = ctx.createLinearGradient(0, y, 0, y + Math.min(26, h * 0.5));
    hg.addColorStop(0, 'rgba(180,215,255,0.14)');
    hg.addColorStop(1, 'rgba(180,215,255,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(x, y, w, Math.min(26, h * 0.5));
    ctx.restore();
  }
  ctx.restore();
}

export function pill(ctx, x, y, w, h, opts = {}) {
  ctx.save();
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = opts.fill || 'rgba(12,22,40,0.88)';
  ctx.fill();
  if (opts.stroke !== null) {
    ctx.lineWidth = opts.lineWidth ?? 1;
    ctx.strokeStyle = opts.stroke || 'rgba(140,180,240,0.28)';
    ctx.stroke();
  }
  if (opts.text) {
    ctx.fillStyle = opts.color || C.ink;
    ctx.font = opts.font || f(700, 11);
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = 'middle';
    const tx = opts.align === 'left' ? x + (opts.padX ?? 12) : x + w / 2;
    ctx.fillText(opts.text, tx, y + h / 2 + 0.5);
  }
  ctx.restore();
}

export function softShadow(ctx, x, y, rx, ry, alpha = 0.5) {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(0.6, `rgba(0,0,0,${alpha * 0.55})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.translate(x, y);
  ctx.scale(1, ry / Math.max(rx, ry));
  ctx.translate(-x, -y);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(rx, ry), 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Glowing radial light (additive). */
export function glow(ctx, x, y, rx, ry, color, alpha = 0.6, rot = 0) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.45, rgba(color, alpha * 0.45));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function line(ctx, x0, y0, x1, y1, color = C.ink, lw = 2, dash = null) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

/** Tapered limb outline path (capsule with bulge). */
export function limbPath(ctx, ax, ay, bx, by, r0, r1, bulge = 0) {
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  const nx = -uy;
  const ny = ux;
  const ang = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.moveTo(ax + nx * r0, ay + ny * r0);
  ctx.bezierCurveTo(
    ax + dx * 0.28 + nx * (r0 + bulge * 0.5),
    ay + dy * 0.28 + ny * (r0 + bulge * 0.5),
    ax + dx * 0.7 + nx * (r1 + bulge),
    ay + dy * 0.7 + ny * (r1 + bulge),
    bx + nx * r1,
    by + ny * r1,
  );
  ctx.arc(bx, by, r1, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.bezierCurveTo(
    ax + dx * 0.7 - nx * (r1 + bulge),
    ay + dy * 0.7 - ny * (r1 + bulge),
    ax + dx * 0.28 - nx * (r0 + bulge * 0.5),
    ay + dy * 0.28 - ny * (r0 + bulge * 0.5),
    ax - nx * r0,
    ay - ny * r0,
  );
  ctx.arc(ax, ay, r0, ang - Math.PI / 2, ang + Math.PI / 2, true);
  ctx.closePath();
}

/** Skin gradient perpendicular to the limb (lit from top-left). */
export function limbGradient(ctx, ax, ay, bx, by, rMax) {
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  // global light direction (towards light): top-left
  const lx = -0.58;
  const ly = -0.81;
  const s = nx * lx + ny * ly >= 0 ? 1 : -1;
  const g = ctx.createLinearGradient(mx + nx * s * rMax, my + ny * s * rMax, mx - nx * s * rMax, my - ny * s * rMax);
  g.addColorStop(0, '#ffe2c6');
  g.addColorStop(0.2, '#f6bd95');
  g.addColorStop(0.5, '#e2a077');
  g.addColorStop(0.78, '#bb7953');
  g.addColorStop(1, '#8f573c');
  return g;
}

/** Draws a skin-tone limb segment with highlight/shadow and subtle rim light. */
export function drawLimb(ctx, ax, ay, bx, by, r0, r1, opts = {}) {
  const bulge = opts.bulge ?? 0;
  ctx.save();
  // drop shadow
  ctx.save();
  ctx.translate(0, 4);
  limbPath(ctx, ax, ay, bx, by, r0, r1, bulge);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.filter = 'blur(6px)';
  ctx.fill();
  ctx.restore();

  limbPath(ctx, ax, ay, bx, by, r0, r1, bulge);
  const g = limbGradient(ctx, ax, ay, bx, by, Math.max(r0, r1) + Math.abs(bulge) + 4);
  ctx.fillStyle = opts.tint ? opts.tint(ctx, g) : g;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(44,22,12,0.5)';
  ctx.stroke();

  // soft inner shading on the shadow edge
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const s = nx * -0.58 + ny * -0.81 >= 0 ? -1 : 1; // shadow side
  ctx.save();
  limbPath(ctx, ax, ay, bx, by, r0, r1, bulge);
  ctx.clip();
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const sg = ctx.createLinearGradient(
    mx + nx * s * r0 * 0.2,
    my + ny * s * r0 * 0.2,
    mx + nx * s * (Math.max(r0, r1) + 4),
    my + ny * s * (Math.max(r0, r1) + 4),
  );
  sg.addColorStop(0, 'rgba(60,26,12,0)');
  sg.addColorStop(1, 'rgba(60,26,12,0.34)');
  ctx.fillStyle = sg;
  ctx.fillRect(mx - 300, my - 300, 600, 600);
  ctx.restore();
  ctx.restore();
}

/** Soft muscle activation spindle overlay (additive glow + contour). */
export function muscleGlow(ctx, x, y, len, width, ang, color = C.accent, intensity = 1) {
  if (intensity <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, len * 0.62);
  g.addColorStop(0, rgba(color, 0.42 * intensity));
  g.addColorStop(0.5, rgba(color, 0.2 * intensity));
  g.addColorStop(1, rgba(color, 0));
  ctx.save();
  ctx.scale(1, width / len);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, len * 0.62, 0, TAU);
  ctx.fill();
  ctx.restore();

  // spindle contour (muscle belly)
  ctx.globalCompositeOperation = 'source-over';
  ctx.beginPath();
  ctx.moveTo(-len * 0.5, 0);
  ctx.bezierCurveTo(-len * 0.26, -width * 0.62, len * 0.24, -width * 0.58, len * 0.5, 0);
  ctx.bezierCurveTo(len * 0.24, width * 0.58, -len * 0.26, width * 0.62, -len * 0.5, 0);
  ctx.closePath();
  const fg = ctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
  fg.addColorStop(0, rgba(color, 0.05 * intensity));
  fg.addColorStop(0.5, rgba(color, 0.34 * intensity));
  fg.addColorStop(1, rgba(color, 0.05 * intensity));
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = rgba(color, 0.55 * intensity);
  ctx.stroke();
  // belly striations
  ctx.strokeStyle = rgba('#ffffff', 0.28 * intensity);
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    const oy = i * width * 0.26;
    ctx.beginPath();
    ctx.moveTo(-len * 0.3, oy * 0.5);
    ctx.quadraticCurveTo(0, oy * 1.25, len * 0.3, oy * 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/* ────────────────────────────── arrows / arcs / callouts ────────────────────────────── */
export function arrowHead(ctx, x, y, ang, size, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.55);
  ctx.lineTo(-size * 0.72, 0);
  ctx.lineTo(-size, size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Big bold motion-direction arrow (straight, with glow + stroke). */
export function motionArrow(ctx, x0, y0, x1, y1, opts = {}) {
  const color = opts.color || C.accent;
  const lw = opts.lw || 9;
  const head = opts.head || 19;
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (L < 6) return;
  const ex = x1 - Math.cos(ang) * head * 0.72;
  const ey = y1 - Math.sin(ang) * head * 0.72;
  ctx.save();
  ctx.lineCap = 'round';
  // glow
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(color, 0.32);
  ctx.lineWidth = lw + 9;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.restore();
  // shaft gradient
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, rgba(color, 0.35));
  g.addColorStop(0.35, rgba(color, 0.95));
  g.addColorStop(1, opts.colorEnd || '#ffd36b');
  ctx.strokeStyle = g;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  // head
  const hg = ctx.createLinearGradient(x0, y0, x1, y1);
  hg.addColorStop(0, color);
  hg.addColorStop(1, opts.colorEnd || '#ffd36b');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - Math.cos(ang - 0.48) * head, y1 - Math.sin(ang - 0.48) * head);
  ctx.lineTo(x1 - Math.cos(ang) * head * 0.78, y1 - Math.sin(ang) * head * 0.78);
  ctx.lineTo(x1 - Math.cos(ang + 0.48) * head, y1 - Math.sin(ang + 0.48) * head);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Curved arrow that follows an arc (a0 → a1, radians). */
export function arcArrow(ctx, cx, cy, r, a0, a1, opts = {}) {
  const color = opts.color || C.accent;
  const lw = opts.lw || 5;
  const head = opts.head || 13;
  const d = a1 - a0;
  const ad = Math.abs(d);
  if (ad < 0.03) return;
  ctx.save();
  ctx.lineCap = 'round';
  // glow
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(color, 0.26);
  ctx.lineWidth = lw + 8;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.min(a0, a1), Math.max(a0, a1));
  ctx.stroke();
  ctx.restore();
  // arc shaft (stop short of head)
  const stop = (Math.sign(d) * (head * 0.62)) / r;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(cx, cy, r, a0, a1 - stop, d < 0);
  ctx.stroke();
  // arrow head tangent at end
  const hx = cx + Math.cos(a1) * r;
  const hy = cy + Math.sin(a1) * r;
  const tang = a1 + (Math.sign(d) * Math.PI) / 2;
  ctx.translate(hx, hy);
  ctx.rotate(tang);
  ctx.fillStyle = opts.headColor || '#ffd36b';
  ctx.beginPath();
  ctx.moveTo(head * 0.75, 0);
  ctx.lineTo(-head * 0.45, -head * 0.52);
  ctx.lineTo(-head * 0.12, 0);
  ctx.lineTo(-head * 0.45, head * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Joint angle arc with ticks + live value pill. Angles in radians, screen coords. */
export function drawAngleArc(ctx, cx, cy, r, a0, a1, valueText, opts = {}) {
  const color = opts.color || C.accent;
  const lw = opts.lw || 4;
  // normalize so we draw the short way between a0 and a1
  let d = a1 - a0;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  const start = a0;
  const end = a0 + d;
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  ctx.save();
  // reference ray
  ctx.strokeStyle = rgba(color, 0.5);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(a0) * (opts.ray0 ?? 16), cy + Math.sin(a0) * (opts.ray0 ?? 16));
  ctx.lineTo(cx + Math.cos(a0) * (r + 12), cy + Math.sin(a0) * (r + 12));
  ctx.stroke();
  ctx.setLineDash([]);
  // arc
  ctx.strokeStyle = rgba(color, 0.95);
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.shadowColor = rgba(color, 0.7);
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, r, lo, hi);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // end ticks
  for (const a of [lo, hi]) {
    const x0 = cx + Math.cos(a) * (r - 6);
    const y0 = cy + Math.sin(a) * (r - 6);
    const x1 = cx + Math.cos(a) * (r + 6);
    const y1 = cy + Math.sin(a) * (r + 6);
    ctx.strokeStyle = rgba(color, 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  // arrow head at moving end (towards a1)
  const ah = 8;
  const hx = cx + Math.cos(end) * r;
  const hy = cy + Math.sin(end) * r;
  const tang = end + (d >= 0 ? Math.PI / 2 : -Math.PI / 2);
  ctx.translate(hx, hy);
  ctx.rotate(tang);
  ctx.fillStyle = opts.headColor || color;
  ctx.beginPath();
  ctx.moveTo(ah, 0);
  ctx.lineTo(-ah * 0.62, -ah * 0.56);
  ctx.lineTo(-ah * 0.2, 0);
  ctx.lineTo(-ah * 0.62, ah * 0.56);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (valueText) {
    const mid = start + d * 0.5;
    const lx = cx + Math.cos(mid) * (r + (opts.labelOff ?? 22));
    const ly = cy + Math.sin(mid) * (r + (opts.labelOff ?? 22));
    valueTag(ctx, lx, ly, valueText, { accent: color, size: opts.size || 13 });
  }
}

/** Small dark pill with the live degree value. */
export function valueTag(ctx, x, y, text, opts = {}) {
  ctx.save();
  ctx.font = f(800, opts.size || 13);
  const tw = ctx.measureText(text).width;
  const w = tw + 16;
  const h = (opts.size || 13) + 10;
  const bx = clamp(x - w / 2, 8, W - w - 8);
  const by = clamp(y - h / 2, 112, 506 - h);
  rr(ctx, bx, by, w, h, h / 2);
  ctx.fillStyle = 'rgba(7,13,24,0.92)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = rgba(opts.accent || C.accent, 0.75);
  ctx.stroke();
  ctx.fillStyle = opts.color || '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, by + h / 2 + 0.5);
  ctx.restore();
}

/** Annotation callout: small pill with optional leader dot. */
export function callout(ctx, x, y, text, opts = {}) {
  ctx.save();
  const font = f(opts.weight || 700, opts.size || 11);
  ctx.font = font;
  const tw = ctx.measureText(text).width;
  const padX = opts.padX ?? 9;
  const h = (opts.size || 11) + 10;
  const w = tw + padX * 2 + (opts.dot ? 12 : 0);
  let bx = x - w / 2;
  let by = y - h / 2;
  if (opts.align === 'left') bx = x;
  if (opts.align === 'right') bx = x - w;
  bx = clamp(bx, 8, W - w - 8);
  by = clamp(by, 112, 506 - h);
  if (opts.leader) {
    ctx.strokeStyle = rgba(opts.accent || C.cyan, 0.6);
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(opts.leader.x, opts.leader.y);
    ctx.lineTo(opts.align === 'left' ? bx : opts.align === 'right' ? bx + w : clamp(x, bx, bx + w), by + h / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.fillStyle = opts.accent || C.cyan;
    ctx.arc(opts.leader.x, opts.leader.y, 3, 0, TAU);
    ctx.fill();
  }
  rr(ctx, bx, by, w, h, h / 2);
  ctx.fillStyle = opts.fill || 'rgba(8,15,27,0.9)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(opts.accent || C.cyan, 0.62);
  ctx.stroke();
  let tx = bx + padX;
  if (opts.dot) {
    ctx.fillStyle = opts.accent || C.cyan;
    ctx.beginPath();
    ctx.arc(bx + padX + 3, by + h / 2, 3, 0, TAU);
    ctx.fill();
    tx += 12;
  }
  ctx.fillStyle = opts.color || '#e9f1ff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, tx, by + h / 2 + 0.5);
  ctx.restore();
}

/* ────────────────────────────── HUD ────────────────────────────── */
export function drawHeader(ctx, env) {
  const { ex, desc } = env;
  // scrim
  let g = ctx.createLinearGradient(0, 0, 0, 124);
  g.addColorStop(0, 'rgba(5,9,17,0.94)');
  g.addColorStop(0.72, 'rgba(5,9,17,0.78)');
  g.addColorStop(1, 'rgba(5,9,17,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 124);

  // accent kicker bar + text
  ctx.save();
  rr(ctx, 22, 17, 4, 12, 2);
  ctx.fillStyle = C.accent;
  ctx.fill();
  ctx.font = f(700, 11);
  ctx.fillStyle = C.accent;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const kicker = `ARM  ·  ${desc.kicker}`;
  ctx.fillText(kicker, 34, 27.5);
  ctx.font = f(600, 10);
  ctx.fillStyle = 'rgba(150,180,220,0.62)';
  const rightTag = 'ТЕХНИКА';
  const rw = ctx.measureText(rightTag).width;
  ctx.textAlign = 'right';
  ctx.fillText(rightTag, W - 22, 27.5);
  ctx.fillRect(W - 22 - rw - 10, 22, 3, 8);
  ctx.restore();

  // RU title (fit up to 2 lines, shrink 27→20)
  let size = 27;
  let lines = [];
  while (size >= 20) {
    lines = fitLines(ctx, ex.name, 596, 2, f(800, size));
    const tooWide = lines.some((l) => ctx.measureText(l).width > 596);
    const isCut = lines.length === 2 && lines[1].endsWith('…');
    if (lines.length <= 2 && !tooWide && !(isCut && size > 20)) break;
    size -= 1;
  }
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = f(800, size);
  ctx.fillStyle = '#f6f9ff';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  const lh = size * 1.17;
  let baseY = 56;
  if (lines.length === 2) baseY = 52;
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], 22, baseY + i * lh);
  ctx.restore();

  // EN name
  if (ex.enName) {
    ctx.save();
    const enY = lines.length === 2 ? 104 : 82;
    ctx.font = f(500, 12.5);
    const en = fitLines(ctx, ex.enName, 596, 1, f(500, 12.5))[0] || '';
    ctx.fillStyle = 'rgba(155,178,210,0.92)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(en, 22, enY);
    ctx.restore();
  }
}

export function drawPhaseBar(ctx, env) {
  const { t, m, desc } = env;
  const labels = desc.phaseLabels || ['Исходное', 'Движение', 'Фиксация'];
  const active = m.phase === 0 ? 0 : m.phase === 2 ? 2 : 1; // return (3) highlights Движение
  ctx.save();
  ctx.font = f(700, 11.5);
  const chipH = 26;
  const gap = 26;
  const padX = 13;
  const widths = labels.map((l) => ctx.measureText(l).width + padX * 2);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (labels.length - 1);
  let x = (W - total) / 2;
  const y = 503;
  for (let i = 0; i < labels.length; i++) {
    const w = widths[i];
    const on = i === active;
    if (on) {
      ctx.save();
      ctx.shadowColor = rgba(C.accent, 0.7);
      ctx.shadowBlur = 14;
      rr(ctx, x, y, w, chipH, chipH / 2);
      const g = ctx.createLinearGradient(x, y, x + w, y + chipH);
      g.addColorStop(0, '#ffa544');
      g.addColorStop(1, '#ff7a1a');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    } else {
      rr(ctx, x, y, w, chipH, chipH / 2);
      ctx.fillStyle = 'rgba(13,24,42,0.86)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(135,170,225,0.24)';
      ctx.stroke();
    }
    ctx.font = f(700, 11.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = on ? '#1b0f05' : '#93a8c6';
    let label = labels[i];
    if (i === 1 && m.phase === 3) label = `${label} ↩`;
    if (i === 1 && m.phase === 1 && m.dir === 1 && desc.upGlyph) label = `${label} ${desc.upGlyph}`;
    ctx.fillText(label, x + w / 2, y + chipH / 2 + 0.6);
    x += w;
    if (i < labels.length - 1) {
      // chevron
      const cx = x + gap / 2;
      const cy = y + chipH / 2;
      ctx.strokeStyle = 'rgba(125,150,190,0.55)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy - 5);
      ctx.lineTo(cx + 3, cy);
      ctx.lineTo(cx - 3, cy + 5);
      ctx.stroke();
      x += gap;
    }
  }

  // progress line
  const px = 22;
  const pw = W - 44;
  const py = 535;
  rr(ctx, px, py, pw, 3, 1.5);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  const fw = Math.max(3, pw * ((Math.floor((t % 1) * FRAMES) + 0.5) / FRAMES));
  rr(ctx, px, py, fw, 3, 1.5);
  const pg = ctx.createLinearGradient(px, 0, px + pw, 0);
  pg.addColorStop(0, '#ff7a1a');
  pg.addColorStop(1, '#ffc24a');
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.fillStyle = '#ffe3b3';
  ctx.beginPath();
  ctx.arc(px + fw, py + 1.5, 3.2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawBottomPanel(ctx, env) {
  const { ex, desc } = env;
  // scrim behind bottom
  ctx.save();
  let g = ctx.createLinearGradient(0, 494, 0, H);
  g.addColorStop(0, 'rgba(4,8,15,0)');
  g.addColorStop(0.28, 'rgba(4,8,15,0.72)');
  g.addColorStop(1, 'rgba(4,8,15,0.96)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 494, W, H - 494);

  panel(ctx, 16, 542, W - 32, 88, 15, { fillTop: 'rgba(16,28,49,0.94)', fillBottom: 'rgba(8,15,28,0.96)' });

  // technique cue (max 2 lines)
  const cue = cueText(ex.tech || ex.name, 92);
  const cueFont = f(600, 12.8);
  const lines = fitLines(ctx, cue, 576, 2, cueFont);
  ctx.font = cueFont;
  ctx.fillStyle = '#e8f0fd';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (lines.length >= 1) ctx.fillText(lines[0], 32, 563);
  if (lines.length >= 2) ctx.fillText(lines[1], 32, 579);

  // disclaimer
  ctx.font = f(500, 10.4);
  ctx.fillStyle = 'rgba(128,148,180,0.92)';
  ctx.fillText('Техническая анимация · схема движения, не видео-съёмка и не норматив', 32, 598);

  // equipment / grip line
  ctx.font = f(700, 10.6);
  const segs = [
    { k: 'СНАРЯД', v: desc.equipLabel },
    { k: 'ХВАТ', v: desc.gripLabel },
  ];
  let x = 32;
  const y = 617;
  for (let i = 0; i < segs.length; i++) {
    ctx.font = f(800, 10.4);
    ctx.fillStyle = C.accent;
    ctx.fillText(segs[i].k, x, y);
    x += ctx.measureText(segs[i].k).width + 6;
    ctx.font = f(700, 10.6);
    ctx.fillStyle = '#d5e3f8';
    let v = segs[i].v;
    const avail = W - 32 - x - (i < segs.length - 1 ? 34 : 0);
    while (ctx.measureText(v).width > avail && v.length > 6) v = v.slice(0, -2);
    ctx.fillText(v, x, y);
    x += ctx.measureText(v).width + 8;
    if (i < segs.length - 1) {
      ctx.fillStyle = 'rgba(140,165,200,0.6)';
      ctx.fillText('·', x + 4, y);
      x += 20;
    }
  }
  ctx.restore();
}

export function drawAngleBadge(ctx, env) {
  const badge = env.badge;
  if (!badge) return;
  const { label, value, unit = '°', sub } = badge;
  ctx.save();
  ctx.font = f(800, 10);
  const lw = ctx.measureText(label).width;
  ctx.font = f(800, 27);
  const valStr = `${Math.round(value)}${unit}`;
  const vw = ctx.measureText(valStr).width;
  const subFont = f(600, 9.5);
  let sw = 0;
  if (sub) {
    ctx.font = subFont;
    sw = ctx.measureText(sub).width;
  }
  const w = Math.max(122, lw + 28, vw + (sub ? sw + 18 : 0) + 24);
  const h = 58;
  const x = 20;
  const y = 116;
  panel(ctx, x, y, w, h, 14, { fillTop: 'rgba(15,28,50,0.93)', fillBottom: 'rgba(8,16,30,0.95)', shadowBlur: 14 });
  // accent side bar
  ctx.save();
  rr(ctx, x + 1, y + 10, 3, h - 20, 1.5);
  ctx.fillStyle = C.accent;
  ctx.fill();
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = f(800, 10);
  ctx.fillStyle = 'rgba(152,176,210,0.95)';
  ctx.fillText(label, x + 16, y + 20);
  ctx.font = f(800, 27);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(valStr, x + 14, y + 47);
  if (sub) {
    ctx.font = subFont;
    ctx.fillStyle = 'rgba(255,194,74,0.92)';
    ctx.fillText(sub, x + 14 + vw + 8, y + 45);
  }
  ctx.restore();
}

export function drawMuscleTag(ctx, env, text, x, y, opts = {}) {
  if (!text) return;
  callout(ctx, x, y, text, {
    size: 10.2,
    accent: opts.accent || C.accent,
    color: '#ffe9d2',
    fill: 'rgba(10,16,28,0.86)',
    weight: 700,
    dot: true,
    align: opts.align || 'center',
    padX: 8,
  });
}

/* ────────────────────────────── skin helpers ────────────────────────────── */
const SKIN_STOPS = [
  [0, '#ffe2c6'],
  [0.22, '#f7bd96'],
  [0.52, '#e3a077'],
  [0.8, '#bd7b55'],
  [1, '#90593d'],
];

function localLight(ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const gx = -0.58;
  const gy = -0.81;
  return [c * gx + s * gy, -s * gx + c * gy];
}

function skinGrad(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [s, c] of SKIN_STOPS) g.addColorStop(s, c);
  return g;
}

function steelGradV(ctx, x, w) {
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, '#f0f5fb');
  g.addColorStop(0.25, '#b9c7d9');
  g.addColorStop(0.55, '#7b8ca3');
  g.addColorStop(0.82, '#465468');
  g.addColorStop(1, '#252f3e');
  return g;
}

/** Local-frame tapered capsule with cylindrical skin shading. */
function localLimb(ctx, x0, y0, x1, y1, r0, r1, ang, opts = {}) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L;
  const ny = dx / L;
  const a = Math.atan2(dy, dx);
  // path
  ctx.beginPath();
  ctx.moveTo(x0 + nx * r0, y0 + ny * r0);
  ctx.lineTo(x1 + nx * r1, y1 + ny * r1);
  ctx.arc(x1, y1, r1, a + Math.PI / 2, a - Math.PI / 2, true);
  ctx.lineTo(x0 - nx * r0, y0 - ny * r0);
  ctx.arc(x0, y0, r0, a - Math.PI / 2, a + Math.PI / 2, true);
  ctx.closePath();
  // gradient along local light perpendicular to segment
  const [lx, ly] = localLight(ang);
  const s = nx * lx + ny * ly >= 0 ? 1 : -1;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const rM = Math.max(r0, r1) + 3;
  ctx.fillStyle = opts.flat || skinGrad(ctx, mx + nx * s * rM, my + ny * s * rM, mx - nx * s * rM, my - ny * s * rM);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(40,20,10,0.5)';
  ctx.stroke();
}

/**
 * Closed fist / gripping hand centred at (gx, gy).
 * Hand points along ang (wrist → knuckles). Local +x = fingers, -y = thumb side (up).
 * opts: { scale, thumb: 'wrap'|'out'|'up'|'none', palm: 'up'|'down'|'neutral', highlight }
 */
export function drawFist(ctx, gx, gy, ang, opts = {}) {
  const sc = opts.scale ?? 1;
  const [lx, ly] = localLight(ang);
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(ang);
  ctx.scale(sc, sc);

  const palm = opts.palm || 'neutral';

  // soft contact shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;

  // wrist cuff / base
  rr(ctx, -31, -21, 22, 42, 12);
  ctx.fillStyle = skinGrad(ctx, -30 + lx * 26, ly * 26, -30 - lx * 26, -ly * 26);
  ctx.fill();
  ctx.restore();

  // palm-down / palm-up tint cue
  if (palm === 'up') {
    rr(ctx, -28, -22, 52, 20, 12);
    ctx.fillStyle = 'rgba(255,225,196,0.35)';
    ctx.fill();
  } else if (palm === 'down') {
    rr(ctx, -28, -22, 52, 20, 12);
    ctx.fillStyle = 'rgba(70,36,20,0.28)';
    ctx.fill();
  }

  // main fist body
  rr(ctx, -27, -23, 55, 46, 16);
  ctx.fillStyle = skinGrad(ctx, lx * 42, ly * 42, -lx * 42, -ly * 42);
  ctx.fill();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = 'rgba(40,20,10,0.58)';
  ctx.stroke();

  // curled finger ridges on the knuckle side
  const rows = [-16.2, -5.4, 5.4, 16.2];
  for (let i = 0; i < rows.length; i++) {
    const y = rows[i];
    rr(ctx, 5, y - 5.3, 23.5 - (i === 0 || i === 3 ? 2 : 0), 10.6, 5.2);
    const rg = ctx.createLinearGradient(5, y - 6, 5, y + 6);
    rg.addColorStop(0, 'rgba(255,230,208,0.42)');
    rg.addColorStop(0.5, 'rgba(255,220,190,0.06)');
    rg.addColorStop(1, 'rgba(80,40,22,0.32)');
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(52,26,12,0.42)';
    ctx.stroke();
  }
  // knuckle highlights
  for (const y of rows) {
    ctx.beginPath();
    ctx.arc(24.5, y, 3.1, 0, TAU);
    ctx.fillStyle = 'rgba(255,232,212,0.42)';
    ctx.fill();
  }
  // palm crease hint
  if (palm === 'up') {
    ctx.strokeStyle = 'rgba(120,66,40,0.4)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-16, -12);
    ctx.quadraticCurveTo(2, -17, 10, -6);
    ctx.stroke();
  }

  // thumb
  const thumb = opts.thumb || 'wrap';
  if (thumb === 'wrap') {
    localLimb(ctx, -6, -21, 16, -12.5, 8.6, 7.4, ang);
    // thumbnail
    rr(ctx, 12.5, -17.2, 8, 6.2, 3);
    ctx.fillStyle = 'rgba(255,236,220,0.75)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,16,0.35)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  } else if (thumb === 'up') {
    localLimb(ctx, -4, -21, 15, -30, 8.4, 7.2, ang);
  } else if (thumb === 'out') {
    localLimb(ctx, -8, -21, -20, -44, 8.6, 7.2, ang);
    rr(ctx, -24, -47, 8, 6, 3);
    ctx.fillStyle = 'rgba(255,236,220,0.7)';
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Open / semi-open hand anchored at wrist (wx, wy), pointing along ang.
 * opts: { scale, spread 0..1, curl 0..1 (or curls [c1,c2,c3]), thumb (rad, relative), thumbCurl 0..1,
 *         palmUp, fingerSpreadPx }
 */
export function drawOpenHand(ctx, wx, wy, ang, opts = {}) {
  const sc = opts.scale ?? 1;
  const [lx, ly] = localLight(ang);
  const spread = opts.spread ?? 0.35;
  const curls = opts.curls || [opts.curl ?? 0.15, opts.curl ?? 0.15, opts.curl ?? 0.15];
  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(ang);
  ctx.scale(sc, sc);

  const baseAngles = [-0.24, -0.08, 0.08, 0.24];
  const lens = [
    [30, 22, 17],
    [33, 24, 18],
    [31, 23, 17],
    [25, 18, 14],
  ];
  const radii = [
    [7.4, 6.8, 5.8],
    [7.8, 7.0, 6.0],
    [7.4, 6.8, 5.8],
    [6.6, 6.0, 5.2],
  ];
  // fingers (behind palm)
  for (let i = 0; i < 4; i++) {
    let a = baseAngles[i] * (0.35 + spread * 1.15);
    let x = 43 + (i === 1 || i === 2 ? 3 : 0);
    let y = [-15, -5, 5, 15][i];
    for (let s = 0; s < 3; s++) {
      const bend = (curls[s] ?? 0.15) * (0.62 + 0.1 * s);
      const na = a + bend;
      const x2 = x + Math.cos(na) * lens[i][s];
      const y2 = y + Math.sin(na) * lens[i][s];
      localLimb(ctx, x, y, x2, y2, radii[i][s], radii[i][s + 1], ang);
      x = x2;
      y = y2;
      a = na;
    }
  }
  // thumb
  if (opts.thumb !== false) {
    const ta = -0.78 - (opts.thumb ?? 0); // negative = thumb side (-y)
    let tx = 14;
    let ty = -17;
    const tlen = [24, 20];
    const tr = [9.2, 7.8];
    let a = ta;
    for (let s = 0; s < 2; s++) {
      a += s === 0 ? 0 : (opts.thumbCurl ?? 0.2) * 0.7;
      const tx2 = tx + Math.cos(a) * tlen[s];
      const ty2 = ty + Math.sin(a) * tlen[s];
      localLimb(ctx, tx, ty, tx2, ty2, tr[s], tr[s] - 1, ang);
      tx = tx2;
      ty = ty2;
    }
    // nail
    rr(ctx, tx - 4, ty - 4, 7, 6, 2.5);
    ctx.fillStyle = 'rgba(255,236,220,0.75)';
    ctx.fill();
  }
  // palm
  const palmPath = () => {
    ctx.beginPath();
    ctx.moveTo(-4, -21);
    ctx.bezierCurveTo(16, -26, 40, -24, 47, -18);
    ctx.lineTo(47, 18);
    ctx.bezierCurveTo(38, 25, 14, 24, -4, 21);
    ctx.closePath();
  };
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  palmPath();
  ctx.fillStyle = skinGrad(ctx, lx * 40, ly * 40, -lx * 40, -ly * 40);
  ctx.fill();
  ctx.restore();
  palmPath();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = 'rgba(40,20,10,0.56)';
  ctx.stroke();
  // palm cues
  if (opts.palmUp !== false) {
    ctx.save();
    palmPath();
    ctx.clip();
    const pg = ctx.createLinearGradient(0, -24, 0, 24);
    pg.addColorStop(0, 'rgba(255,230,205,0.42)');
    pg.addColorStop(0.55, 'rgba(255,220,195,0.05)');
    pg.addColorStop(1, 'rgba(80,40,22,0.3)');
    ctx.fillStyle = pg;
    ctx.fillRect(-10, -30, 70, 60);
    ctx.strokeStyle = 'rgba(120,66,40,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(6, -14);
    ctx.quadraticCurveTo(26, -6, 24, 8);
    ctx.moveTo(12, 14);
    ctx.quadraticCurveTo(26, 8, 40, 10);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/* ────────────────────────────── equipment ────────────────────────────── */
/** Dumbbell centred at (cx, cy); handle axis perpendicular to ang (plates up/down). */
export function drawDumbbell(ctx, cx, cy, ang, opts = {}) {
  const L = opts.len ?? 58;
  const thick = opts.thick ?? false;
  const heavy = opts.heavy ?? false;
  const pw = opts.plateW ?? (heavy ? 50 : 44);
  const pth = opts.plateT ?? (heavy ? 19 : 16);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;

  // handle
  const hw = thick ? 15 : 9;
  rr(ctx, -hw, -L + 6, hw * 2, (L - 6) * 2, hw);
  ctx.fillStyle = steelGradV(ctx, 0, hw * 2);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(8,12,18,0.75)';
  rr(ctx, -hw, -L + 6, hw * 2, (L - 6) * 2, hw);
  ctx.stroke();

  if (thick) {
    // Fat Gripz sleeve
    rr(ctx, -13.5, -22, 27, 44, 8);
    const tg = ctx.createLinearGradient(-13, 0, 13, 0);
    tg.addColorStop(0, '#5a6578');
    tg.addColorStop(0.35, '#333c4b');
    tg.addColorStop(1, '#12161d');
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(5,8,12,0.9)';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(170,190,215,0.3)';
    ctx.lineWidth = 1.2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-11, i * 10 - 2);
      ctx.lineTo(11, i * 10 - 2);
      ctx.stroke();
    }
  } else {
    // knurl hatch on grip
    ctx.strokeStyle = 'rgba(30,40,55,0.45)';
    ctx.lineWidth = 1;
    for (let y = -19; y <= 19; y += 5) {
      ctx.beginPath();
      ctx.moveTo(-6, y);
      ctx.lineTo(6, y + 2.5);
      ctx.stroke();
    }
  }

  // plates at both ends
  for (const s of [-1, 1]) {
    const yC = s * (L - 2);
    // inner collar
    rr(ctx, -17, yC - s * 26 - 6, 34, 12, 4);
    ctx.fillStyle = steelGradV(ctx, 0, 34);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,12,18,0.8)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // main plate (side view: wide across local x, thick along handle axis)
    const py = yC - pth / 2;
    const pg = ctx.createLinearGradient(0, py, 0, py + pth);
    pg.addColorStop(0, '#56657d');
    pg.addColorStop(0.28, '#364356');
    pg.addColorStop(0.65, '#222c3b');
    pg.addColorStop(1, '#10161f');
    rr(ctx, -pw / 2, py, pw, pth, 7.5);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(6,9,14,0.9)';
    ctx.stroke();
    // top bevel highlight
    rr(ctx, -pw / 2 + 4, py + 2.6, pw - 8, 3.1, 1.5);
    ctx.fillStyle = 'rgba(215,232,255,0.38)';
    ctx.fill();
    // accent ring
    if (heavy || opts.accent !== false) {
      rr(ctx, -pw / 2 + 6, py + pth / 2 - 1.6, pw - 12, 3.2, 1.6);
      ctx.fillStyle = heavy ? 'rgba(255,138,42,0.88)' : 'rgba(255,138,42,0.55)';
      ctx.fill();
    }
    // hex hint lines
    ctx.strokeStyle = 'rgba(190,210,235,0.16)';
    ctx.lineWidth = 1;
    for (const dx of [-pw * 0.28, 0, pw * 0.28]) {
      ctx.beginPath();
      ctx.moveTo(dx, py + 4);
      ctx.lineTo(dx, py + pth - 4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Barbell / EZ bar centred at (cx, cy); bar axis perpendicular to ang.
 * opts: { len, thick (fat bar diameter px), ez, plateW, plateT, plates=true, barOnly, accent }
 */
export function drawBarbell(ctx, cx, cy, ang, opts = {}) {
  const L = opts.len ?? 84;
  const barD = opts.thick ?? 13;
  const pw = opts.plateW ?? 70;
  const pth = opts.plateT ?? 19;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);

  // inner collars + sleeves
  if (!opts.barOnly) {
    for (const s of [-1, 1]) {
      const y0 = s * (L - 4);
      // sleeve
      rr(ctx, -9, y0 - s * 26 - 9, 18, 26, 4);
      ctx.fillStyle = steelGradV(ctx, 0, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(8,12,18,0.8)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // big plate
      const py = y0 - pth / 2;
      const pg = ctx.createLinearGradient(0, py, 0, py + pth);
      pg.addColorStop(0, '#5b6b84');
      pg.addColorStop(0.3, '#3a485c');
      pg.addColorStop(0.68, '#232d3d');
      pg.addColorStop(1, '#0f151e');
      rr(ctx, -pw / 2, py, pw, pth, 9);
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(6,9,14,0.92)';
      ctx.stroke();
      rr(ctx, -pw / 2 + 5, py + 3, pw - 10, 3.4, 1.7);
      ctx.fillStyle = 'rgba(215,232,255,0.36)';
      ctx.fill();
      rr(ctx, -pw / 2 + 8, py + pth - 5.5, pw - 16, 3, 1.5);
      ctx.fillStyle = opts.accent || 'rgba(255,138,42,0.8)';
      ctx.fill();
      // plate hub lines
      ctx.strokeStyle = 'rgba(200,218,242,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-pw * 0.22, py + 6);
      ctx.lineTo(-pw * 0.22, py + pth - 6);
      ctx.moveTo(pw * 0.22, py + 6);
      ctx.lineTo(pw * 0.22, py + pth - 6);
      ctx.stroke();
      // outer cap
      rr(ctx, -6, y0 + s * 4 - 5, 12, 10, 3);
      ctx.fillStyle = steelGradV(ctx, 0, 12);
      ctx.fill();
    }
  }

  // bar
  const drawBar = (y0, y1) => {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    ctx.strokeStyle = steelGradV(ctx, 0, barD + 4);
    ctx.lineWidth = barD;
    ctx.beginPath();
    const N = opts.ez ? 16 : 1;
    for (let i = 0; i <= N; i++) {
      const yy = lerp(y0, y1, i / N);
      const xx = opts.ez ? Math.sin(yy * 0.115) * 5.5 : 0;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    ctx.restore();
    // highlight line
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1.2, barD * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const N2 = opts.ez ? 16 : 1;
    for (let i = 0; i <= N2; i++) {
      const yy = lerp(y0, y1, i / N2);
      const xx = (opts.ez ? Math.sin(yy * 0.115) * 5.5 : 0) - barD * 0.24;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    ctx.restore();
  };
  drawBar(-(L - (opts.barOnly ? 4 : 24)), L - (opts.barOnly ? 4 : 24));

  // knurl bands at grip zone ±22..44
  if (!opts.ez) {
    ctx.strokeStyle = 'rgba(20,28,40,0.4)';
    ctx.lineWidth = 1;
    for (let y = -42; y <= 42; y += 4.5) {
      if (Math.abs(y) < 12) continue;
      ctx.beginPath();
      ctx.moveTo(-barD * 0.32, y);
      ctx.lineTo(barD * 0.32, y + 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Front-facing weight plate (circle) used for landmine, stacks, pinch, hubs. */
export function drawPlateFace(ctx, cx, cy, r, opts = {}) {
  const tone = opts.tone || 'iron';
  const hole = r * (opts.hole ?? 0.16);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(opts.rot ?? -0.35);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  const g = ctx.createLinearGradient(-r * 0.8, -r * 0.8, r * 0.8, r * 0.8);
  if (tone === 'bumper') {
    g.addColorStop(0, '#3a6fd0');
    g.addColorStop(0.45, '#244a98');
    g.addColorStop(1, '#0f2148');
  } else if (tone === 'steel') {
    g.addColorStop(0, '#f2f6fb');
    g.addColorStop(0.35, '#b5c3d6');
    g.addColorStop(0.72, '#6b7c94');
    g.addColorStop(1, '#36445a');
  } else if (tone === 'wood') {
    g.addColorStop(0, '#e7b987');
    g.addColorStop(0.5, '#b98553');
    g.addColorStop(1, '#6f4a26');
  } else {
    g.addColorStop(0, '#697a94');
    g.addColorStop(0.4, '#3b4a61');
    g.addColorStop(1, '#131b27');
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();

  // outer rim bevel highlight
  ctx.strokeStyle = 'rgba(230,242,255,0.42)';
  ctx.lineWidth = Math.max(1.5, r * 0.05);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.9, -2.5, -1.15);
  ctx.stroke();
  // inner recessed disc
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.7, 0, TAU);
  ctx.fillStyle = 'rgba(6,10,18,0.28)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(180,205,235,0.2)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // grip cut-outs (arcs) unless plain
  if (opts.slots !== false) {
    ctx.strokeStyle = 'rgba(6,10,16,0.66)';
    ctx.lineWidth = Math.max(3, r * 0.1);
    ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const a = opts.slotPhase ?? 0.5;
      const aa = (k * TAU) / 3 + (opts.slotRot ?? 0);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.47, aa - 0.3, aa + 0.3);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(200,220,245,0.12)';
      ctx.lineWidth = Math.max(1, r * 0.025);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.47 + r * 0.06, aa - 0.26, aa + 0.26);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(6,10,16,0.66)';
      ctx.lineWidth = Math.max(3, r * 0.1);
    }
  }
  // center hole / hub
  ctx.beginPath();
  ctx.arc(0, 0, hole, 0, TAU);
  ctx.fillStyle = opts.holeFill || 'rgba(3,6,11,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,212,240,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (opts.label) {
    ctx.font = f(800, Math.max(10, r * 0.3));
    ctx.fillStyle = 'rgba(235,243,255,0.75)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.label, 0, r * 0.34);
  }
  ctx.restore();
}

/** Kettlebell hanging from grip point (gx, gy); +local y points to bell body. */
export function drawKettlebell(ctx, gx, gy, ang, opts = {}) {
  const r = opts.r ?? 38;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(ang);
  // handle arch (behind body)
  ctx.save();
  ctx.lineCap = 'round';
  const hg = ctx.createLinearGradient(-r * 0.5, 0, r * 0.5, 0);
  hg.addColorStop(0, '#56657b');
  hg.addColorStop(0.35, '#2b3647');
  hg.addColorStop(0.7, '#151c27');
  hg.addColorStop(1, '#0c1119');
  ctx.strokeStyle = hg;
  ctx.lineWidth = r * 0.27;
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, r * 0.86);
  ctx.bezierCurveTo(-r * 0.62, r * 0.2, -r * 0.34, -r * 0.12, 0, -r * 0.12);
  ctx.bezierCurveTo(r * 0.34, -r * 0.12, r * 0.62, r * 0.2, r * 0.42, r * 0.86);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(225,238,255,0.35)';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(-r * 0.36, r * 0.74);
  ctx.bezierCurveTo(-r * 0.52, r * 0.2, -r * 0.26, -r * 0.04, 0, -r * 0.045);
  ctx.stroke();
  ctx.restore();

  // bell body
  const cy = r * 1.34;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 7;
  const bg = ctx.createRadialGradient(-r * 0.34, cy - r * 0.42, r * 0.1, 0, cy, r * 1.3);
  bg.addColorStop(0, '#7387a3');
  bg.addColorStop(0.32, '#3f5069');
  bg.addColorStop(0.72, '#1d2736');
  bg.addColorStop(1, '#0b111a');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-r * 0.62, cy - r * 0.72);
  ctx.bezierCurveTo(-r * 1.08, cy - r * 0.5, -r * 1.06, cy + r * 0.42, -r * 0.78, cy + r * 0.8);
  ctx.lineTo(r * 0.78, cy + r * 0.8);
  ctx.bezierCurveTo(r * 1.06, cy + r * 0.42, r * 1.08, cy - r * 0.5, r * 0.62, cy - r * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  ctx.stroke();
  // base flat
  rr(ctx, -r * 0.7, cy + r * 0.74, r * 1.4, r * 0.22, r * 0.1);
  ctx.fillStyle = '#0d131d';
  ctx.fill();
  // highlight arc
  ctx.strokeStyle = 'rgba(220,236,255,0.38)';
  ctx.lineWidth = r * 0.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, cy, r * 0.78, -2.55, -1.55);
  ctx.stroke();
  // painted ring + weight text
  ctx.strokeStyle = rgba(C.accent, 0.75);
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.arc(0, cy, r * 0.5, 0.35, 1.25);
  ctx.stroke();
  if (opts.label) {
    ctx.font = f(800, r * 0.34);
    ctx.fillStyle = 'rgba(235,243,255,0.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.label, 0, cy + r * 0.08);
  }
  ctx.restore();
}

/** Cable curve through points with metallic rope look. */
export function drawCable(ctx, pts, opts = {}) {
  if (!pts || pts.length < 2) return;
  const lw = opts.lw ?? 4.6;
  const color = opts.color || '#75869d';
  const hl = opts.highlight || '#cfdcec';
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (opts.glow) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(opts.glowColor || C.cyan, 0.22 * opts.glow);
    ctx.lineWidth = lw + 9;
    path();
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = lw + 3;
  path();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  path();
  ctx.stroke();
  ctx.strokeStyle = rgba(hl, 0.75);
  ctx.lineWidth = Math.max(1.2, lw * 0.34);
  path();
  ctx.stroke();
  // twisted steel hint
  if (opts.twist !== false) {
    ctx.strokeStyle = 'rgba(20,30,44,0.45)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([2, 6]);
    path();
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** Elastic resistance band ribbon. */
export function drawBand(ctx, pts, opts = {}) {
  if (!pts || pts.length < 2) return;
  const lw = opts.lw ?? 11;
  const color = opts.color || C.band;
  const hl = opts.highlight || C.bandHi;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (opts.glow) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(color, 0.26 * opts.glow);
    ctx.lineWidth = lw + 10;
    path();
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = lw + 3.5;
  path();
  ctx.stroke();
  ctx.strokeStyle = opts.dark || C.bandLo;
  ctx.lineWidth = lw;
  path();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw - 3.5;
  path();
  ctx.stroke();
  ctx.strokeStyle = rgba(hl, 0.85);
  ctx.lineWidth = Math.max(1.4, lw * 0.22);
  path();
  ctx.stroke();
  ctx.restore();
}

/** Leather lifting strap / belt ribbon. */
export function drawStrap(ctx, pts, opts = {}) {
  if (!pts || pts.length < 2) return;
  const lw = opts.lw ?? 12;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = lw + 3;
  path();
  ctx.stroke();
  ctx.strokeStyle = C.strapLo;
  ctx.lineWidth = lw;
  path();
  ctx.stroke();
  ctx.strokeStyle = C.strap;
  ctx.lineWidth = lw - 4;
  path();
  ctx.stroke();
  ctx.strokeStyle = rgba(C.strapHi, 0.88);
  ctx.lineWidth = Math.max(1.4, lw * 0.2);
  path();
  ctx.stroke();
  // stitching
  ctx.strokeStyle = 'rgba(255,225,180,0.55)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2.5, 4.5]);
  path();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Braided rope. */
export function drawRope(ctx, pts, opts = {}) {
  if (!pts || pts.length < 2) return;
  const lw = opts.lw ?? 10;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.48)';
  ctx.lineWidth = lw + 3;
  path();
  ctx.stroke();
  ctx.strokeStyle = '#8a6338';
  ctx.lineWidth = lw;
  path();
  ctx.stroke();
  ctx.strokeStyle = '#d9b279';
  ctx.lineWidth = lw - 4.5;
  path();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(90,60,28,0.75)';
  ctx.lineWidth = lw - 3;
  ctx.setLineDash([2.5, 5]);
  path();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Pulley wheel (cable turns around it). */
export function drawPulley(ctx, x, y, r = 16, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  // bracket
  ctx.strokeStyle = '#2a3648';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r - 2);
  ctx.lineTo(0, -r - 14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190,212,240,0.3)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-1, -r - 2);
  ctx.lineTo(-1, -r - 13);
  ctx.stroke();
  // wheel
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#8fa2bc');
  g.addColorStop(0.55, '#46566d');
  g.addColorStop(1, '#1b2432');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(6,10,16,0.85)';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(220,235,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r - 2.5, -2.5, -1.3);
  ctx.stroke();
  // hub
  ctx.fillStyle = '#d7e2f0';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#2a3648';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.13, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Small mounting ring / floor anchor. */
export function drawAnchor(ctx, x, y, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  const s = opts.scale ?? 1;
  ctx.fillStyle = '#233046';
  rr(ctx, -13 * s, 0, 26 * s, 9 * s, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,215,245,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = '#8fa2bc';
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.arc(0, -2 * s, 7 * s, Math.PI, 0);
  ctx.stroke();
  ctx.restore();
}

/* ────────────────────────────── furniture / pads ────────────────────────────── */
/** Rounded cushion (bench pad / arm pad) in blue vinyl. */
export function drawPad(ctx, x, y, w, h, r = 16, opts = {}) {
  ctx.save();
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = opts.shadowBlur ?? 18;
  ctx.shadowOffsetY = opts.shadowY ?? 8;
  rr(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, opts.top || '#3a6bb4');
  g.addColorStop(0.28, opts.mid || '#274b85');
  g.addColorStop(0.75, opts.low || '#18325d');
  g.addColorStop(1, opts.bottom || '#0f2142');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  // outline
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(6,12,24,0.85)';
  rr(ctx, x, y, w, h, r);
  ctx.stroke();
  // top sheen
  ctx.save();
  rr(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(1, r - 2));
  ctx.clip();
  const sh = ctx.createLinearGradient(0, y, 0, y + h * 0.42);
  sh.addColorStop(0, 'rgba(170,215,255,0.36)');
  sh.addColorStop(1, 'rgba(170,215,255,0)');
  ctx.fillStyle = sh;
  ctx.fillRect(x, y, w, h * 0.42);
  // seam stitching
  ctx.strokeStyle = 'rgba(10,22,44,0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  rr(ctx, x + 6, y + 6, w - 12, h - 12, Math.max(1, r - 6));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  ctx.restore();
}

/** Floor shadow ellipse. */
export function floorShadow(ctx, x, y, rx, ry, alpha = 0.55) {
  softShadow(ctx, x, y, rx, ry, alpha);
}

/** Soft contact shadow under an object (ellipse gradient). */
export function contactShadow(ctx, x, y, rx, ry, alpha = 0.5) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(0.6, `rgba(0,0,0,${alpha * 0.55})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Arm-wrestling table (3/4 top view). Standard anchors exported as TABLE_GEO. */
export const TABLE_GEO = {
  pad: { x: 132, y: 320, w: 196, h: 86 },
  elbow: { x: 232, y: 363 },
  pegA: { x: 520, y: 342 },
  pegB: { x: 552, y: 392 },
};

export function drawArmTable(ctx, opts = {}) {
  const yShift = opts.yShift ?? 0;
  const alpha = opts.alpha ?? 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, yShift);

  // soft shadow under table
  contactShadow(ctx, 330, 466, 260, 26, 0.5);

  // back legs
  ctx.fillStyle = '#0d1728';
  rr(ctx, 118, 420, 26, 62, 6);
  ctx.fill();
  rr(ctx, 524, 420, 26, 62, 6);
  ctx.fill();

  // table top surface (trapezoid)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(112, 296);
  ctx.lineTo(548, 296);
  ctx.quadraticCurveTo(562, 296, 566, 310);
  ctx.lineTo(598, 438);
  ctx.quadraticCurveTo(601, 451, 586, 452);
  ctx.lineTo(74, 456);
  ctx.quadraticCurveTo(58, 456, 62, 442);
  ctx.lineTo(96, 310);
  ctx.quadraticCurveTo(100, 296, 112, 296);
  ctx.closePath();
  const tg = ctx.createLinearGradient(0, 296, 0, 456);
  tg.addColorStop(0, '#1f3759');
  tg.addColorStop(0.5, '#152a47');
  tg.addColorStop(1, '#0c1a30');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // surface sheen
  const sg = ctx.createLinearGradient(80, 296, 420, 456);
  sg.addColorStop(0, 'rgba(120,180,255,0.20)');
  sg.addColorStop(0.45, 'rgba(120,180,255,0.04)');
  sg.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = sg;
  ctx.fillRect(40, 290, 580, 170);
  // subtle grid lines on table top
  ctx.strokeStyle = 'rgba(130,175,235,0.10)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const y = 312 + i * 22;
    ctx.beginPath();
    ctx.moveTo(80 + i * 4, y);
    ctx.lineTo(580 - i * 3, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // table edge thickness
  ctx.beginPath();
  ctx.moveTo(66, 452);
  ctx.lineTo(594, 448);
  ctx.lineTo(592, 466);
  ctx.quadraticCurveTo(590, 470, 582, 470);
  ctx.lineTo(78, 473);
  ctx.quadraticCurveTo(68, 473, 68, 466);
  ctx.closePath();
  const eg = ctx.createLinearGradient(0, 448, 0, 474);
  eg.addColorStop(0, '#2c4a77');
  eg.addColorStop(0.35, '#18304f');
  eg.addColorStop(1, '#0a1526');
  ctx.fillStyle = eg;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(5,9,16,0.8)';
  ctx.stroke();
  // top edge highlight line
  ctx.strokeStyle = 'rgba(165,205,255,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(72, 453);
  ctx.lineTo(588, 449);
  ctx.stroke();

  // wall pegs on right
  for (const p of [TABLE_GEO.pegA, TABLE_GEO.pegB]) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-0.24);
    ctx.fillStyle = '#0c1421';
    rr(ctx, -9, -28, 18, 56, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,195,240,0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = C.accent;
    rr(ctx, -9, -32, 18, 10, 4);
    ctx.fill();
    ctx.restore();
  }

  // cushion pad on the left
  const P = TABLE_GEO.pad;
  // pad riser
  ctx.fillStyle = '#0b1524';
  rr(ctx, P.x + P.w / 2 - 26, P.y + P.h - 8, 52, 20, 5);
  ctx.fill();
  drawPad(ctx, P.x, P.y, P.w, P.h, 20, { shadowBlur: 14, shadowY: 6 });
  // pad pressure ring where the elbow sits
  ctx.strokeStyle = 'rgba(150,200,255,0.2)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(TABLE_GEO.elbow.x, TABLE_GEO.elbow.y + 4, 32, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();
}

/** Draw simple bench legs/frame under a pad. */
export function drawBenchFrame(ctx, x, y, w, h, opts = {}) {
  const legH = opts.legH ?? 70;
  ctx.save();
  ctx.fillStyle = '#141f30';
  rr(ctx, x + 16, y + h - 4, 22, legH, 6);
  ctx.fill();
  rr(ctx, x + w - 38, y + h - 4, 22, legH, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(180,210,245,0.22)';
  ctx.lineWidth = 1.4;
  rr(ctx, x + 16, y + h - 4, 22, legH, 6);
  ctx.stroke();
  rr(ctx, x + w - 38, y + h - 4, 22, legH, 6);
  ctx.stroke();
  ctx.strokeStyle = '#1b2a40';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 27, y + h + legH - 8);
  ctx.lineTo(x + w - 27, y + h + legH - 8);
  ctx.stroke();
  ctx.restore();
}

/* ────────────────────────────── body parts ────────────────────────────── */
/** Stylised head (side/3-quarter) with hair cap. */
export function drawHead(ctx, x, y, r, opts = {}) {
  const face = opts.face ?? 1; // +1 faces right
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);
  // neck
  ctx.fillStyle = '#c98560';
  rr(ctx, -r * 0.42, r * 0.55, r * 0.76, r * 0.75, r * 0.3);
  ctx.fill();
  // skull / skin
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  const g = ctx.createLinearGradient(-r, -r, r * 0.6, r);
  g.addColorStop(0, '#ffd9b8');
  g.addColorStop(0.45, '#eab08a');
  g.addColorStop(1, '#a86b4b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.9, r, 0, 0, TAU);
  ctx.fill();
  // jaw / chin
  ctx.beginPath();
  ctx.moveTo(r * 0.2, r * 0.32);
  ctx.quadraticCurveTo(r * 0.98, r * 0.26, r * 0.8, r * 0.72);
  ctx.quadraticCurveTo(r * 0.5, r * 1.04, r * 0.04, r * 0.86);
  ctx.quadraticCurveTo(-r * 0.2, r * 0.6, r * 0.2, r * 0.32);
  ctx.fillStyle = '#d99a74';
  ctx.fill();
  ctx.restore();
  // hair cap (short athletic crop)
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, r * 0.1);
  ctx.bezierCurveTo(-r * 1.04, -r * 0.72, -r * 0.36, -r * 1.16, r * 0.18, -r * 1.02);
  ctx.bezierCurveTo(r * 0.7, -r * 0.94, r * 0.92, -r * 0.54, r * 0.88, -r * 0.28);
  ctx.bezierCurveTo(r * 0.5, -r * 0.52, r * 0.2, -r * 0.36, r * 0.08, -r * 0.02);
  ctx.bezierCurveTo(-r * 0.12, -r * 0.2, -r * 0.42, -r * 0.12, -r * 0.5, r * 0.24);
  ctx.closePath();
  const hg = ctx.createLinearGradient(-r, -r, r, r * 0.4);
  hg.addColorStop(0, '#33415a');
  hg.addColorStop(0.5, '#1c2637');
  hg.addColorStop(1, '#0c111b');
  ctx.fillStyle = hg;
  ctx.fill();
  // ear
  ctx.beginPath();
  ctx.ellipse(-r * 0.18, r * 0.08, r * 0.17, r * 0.24, -0.15, 0, TAU);
  ctx.fillStyle = '#d18e68';
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,36,20,0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

/** Side-view athletic torso + shorts; shoulder anchor at (sx, sy). Faces right. */
export function drawStandingBody(ctx, sx, sy, opts = {}) {
  const alpha = opts.alpha ?? 1;
  ctx.save();
  ctx.globalAlpha *= alpha;
  // torso jersey silhouette
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.moveTo(sx - 22, sy - 30);
  ctx.quadraticCurveTo(sx + 6, sy - 44, sx + 26, sy - 26);
  ctx.bezierCurveTo(sx + 46, sy - 8, sx + 44, sy + 30, sx + 38, sy + 62);
  ctx.bezierCurveTo(sx + 34, sy + 92, sx + 24, sy + 118, sx + 26, sy + 146);
  ctx.lineTo(sx + 30, sy + 178);
  ctx.quadraticCurveTo(sx - 4, sy + 190, sx - 34, sy + 178);
  ctx.bezierCurveTo(sx - 40, sy + 140, sx - 46, sy + 98, sx - 46, sy + 58);
  ctx.bezierCurveTo(sx - 46, sy + 22, sx - 46, sy - 12, sx - 22, sy - 30);
  ctx.closePath();
  const g = ctx.createLinearGradient(sx - 48, sy - 30, sx + 44, sy + 170);
  g.addColorStop(0, '#3b5d8f');
  g.addColorStop(0.35, '#294772');
  g.addColorStop(0.72, '#1a3054');
  g.addColorStop(1, '#0f1d35');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  // jersey outline + details
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(6,12,22,0.8)';
  ctx.stroke();
  // chest contour highlight
  ctx.strokeStyle = 'rgba(170,210,255,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx + 30, sy - 10);
  ctx.quadraticCurveTo(sx + 38, sy + 18, sx + 30, sy + 48);
  ctx.stroke();
  // side accent stripe
  ctx.strokeStyle = rgba(C.accent, 0.85);
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - 34, sy + 16);
  ctx.quadraticCurveTo(sx - 40, sy + 72, sx - 30, sy + 128);
  ctx.stroke();
  // sleeve shoulder seam
  ctx.strokeStyle = 'rgba(8,14,26,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx - 2, sy - 2, 30, -0.8, 0.9);
  ctx.stroke();
  // waistband / shorts
  ctx.beginPath();
  ctx.moveTo(sx - 35, sy + 165);
  ctx.quadraticCurveTo(sx, sy + 180, sx + 30, sy + 167);
  ctx.lineTo(sx + 36, sy + 200);
  ctx.quadraticCurveTo(sx, sy + 214, sx - 40, sy + 200);
  ctx.closePath();
  ctx.fillStyle = '#111b2d';
  ctx.fill();
  ctx.strokeStyle = 'rgba(4,8,14,0.8)';
  ctx.stroke();
  ctx.strokeStyle = rgba(C.accent, 0.8);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(sx - 34, sy + 170);
  ctx.quadraticCurveTo(sx, sy + 183, sx + 30, sy + 171);
  ctx.stroke();
  if (opts.legs) {
    // near leg
    drawLimb(ctx, sx + 2, sy + 200, sx + 14, sy + 288, 30, 22, { bulge: 4 });
    drawLimb(ctx, sx + 14, sy + 288, sx + 6, sy + 368, 21, 14, { bulge: 2 });
    // far leg (darker, slightly behind)
    ctx.save();
    ctx.globalAlpha *= 0.82;
    drawLimb(ctx, sx - 16, sy + 200, sx - 24, sy + 284, 28, 20, { bulge: 3 });
    drawLimb(ctx, sx - 24, sy + 284, sx - 26, sy + 360, 19, 13, { bulge: 2 });
    ctx.restore();
    // shoe hint
    ctx.fillStyle = '#e9eef6';
    rr(ctx, sx - 12, sy + 362, 42, 16, 8);
    ctx.fill();
    ctx.fillStyle = '#1c2636';
    rr(ctx, sx - 14, sy + 374, 46, 9, 4);
    ctx.fill();
  }
  // head + neck
  drawHead(ctx, sx - 8, sy - 66, 25, {});
  ctx.restore();
}

/* ────────────────────────────── special equipment ────────────────────────────── */
/** Sledgehammer / lever: grip at (gx, gy), shaft to (gx+cos*len, gy+sin*len). */
export function drawSledge(ctx, gx, gy, ang, len, opts = {}) {
  const hs = opts.headScale ?? 1;
  const x1 = gx + Math.cos(ang) * len;
  const y1 = gy + Math.sin(ang) * len;
  ctx.save();
  // shaft (wood)
  ctx.lineCap = 'round';
  const sg = ctx.createLinearGradient(0, 0, 0, 0);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = '#b9834c';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,224,180,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(gx - 1, gy - 3);
  ctx.lineTo(x1 - 1, y1 - 3);
  ctx.stroke();
  // grip wrap
  ctx.strokeStyle = '#1a212c';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + Math.cos(ang) * Math.min(34, len * 0.32), gy + Math.sin(ang) * Math.min(34, len * 0.32));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,185,220,0.3)';
  ctx.lineWidth = 1.2;
  for (let i = 1; i <= 4; i++) {
    const d = i * 7;
    const px = gx + Math.cos(ang) * d;
    const py = gy + Math.sin(ang) * d;
    ctx.beginPath();
    ctx.moveTo(px - Math.sin(ang) * 6, py + Math.cos(ang) * 6);
    ctx.lineTo(px + Math.sin(ang) * 6, py - Math.cos(ang) * 6);
    ctx.stroke();
  }
  // steel head (perpendicular at end)
  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(ang);
  const hw = 56 * hs;
  const hh = 24 * hs;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  const hg = ctx.createLinearGradient(0, -hh, 0, hh);
  hg.addColorStop(0, '#f2f6fb');
  hg.addColorStop(0.28, '#b9c7d9');
  hg.addColorStop(0.62, '#6c7d95');
  hg.addColorStop(1, '#2a3545');
  rr(ctx, -10, -hw / 2, hh, hw, 7);
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  ctx.stroke();
  // highlight bevel
  rr(ctx, -4, -hw / 2 + 5, 4, hw - 10, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fill();
  // head wear bands
  ctx.strokeStyle = 'rgba(20,28,40,0.45)';
  ctx.lineWidth = 1.2;
  for (const xx of [2, 7]) {
    ctx.beginPath();
    ctx.moveTo(xx, -hw / 2 + 6);
    ctx.lineTo(xx, hw / 2 - 6);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

/** Indian club: grip at (gx, gy), extends along ang. */
export function drawClub(ctx, gx, gy, ang, len = 92, opts = {}) {
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(ang);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;
  // handle
  const hg = ctx.createLinearGradient(0, -8, 0, 8);
  hg.addColorStop(0, '#e8bd8b');
  hg.addColorStop(0.5, '#b8824d');
  hg.addColorStop(1, '#6e4724');
  rr(ctx, -14, -6, len * 0.56, 12, 6);
  ctx.fillStyle = hg;
  ctx.fill();
  // bulb
  const bx = len * 0.44;
  const bg = ctx.createRadialGradient(bx + len * 0.14, -8, 2, bx + len * 0.2, 0, len * 0.34);
  bg.addColorStop(0, '#f2c896');
  bg.addColorStop(0.4, '#c58f58');
  bg.addColorStop(0.8, '#84562c');
  bg.addColorStop(1, '#4c2e14');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(bx - 2, -8);
  ctx.bezierCurveTo(bx + len * 0.14, -len * 0.2, bx + len * 0.46, -len * 0.14, bx + len * 0.5, 0);
  ctx.bezierCurveTo(bx + len * 0.46, len * 0.14, bx + len * 0.14, len * 0.2, bx - 2, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(30,16,6,0.65)';
  rr(ctx, -14, -6, len * 0.56, 12, 6);
  ctx.stroke();
  // grip ring stripe
  ctx.fillStyle = rgba(C.accent, 0.85);
  rr(ctx, 2, -6.5, 9, 13, 3);
  ctx.fill();
  // sheen
  ctx.strokeStyle = 'rgba(255,238,210,0.45)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bx + len * 0.16, -len * 0.08);
  ctx.quadraticCurveTo(bx + len * 0.28, -len * 0.11, bx + len * 0.36, -len * 0.06);
  ctx.stroke();
  ctx.restore();
}

/** Cloth towel ribbon. */
export function drawTowel(ctx, pts, opts = {}) {
  if (!pts || pts.length < 2) return;
  const lw = opts.lw ?? 15;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = lw + 4;
  path();
  ctx.stroke();
  ctx.strokeStyle = '#a9b8cc';
  ctx.lineWidth = lw;
  path();
  ctx.stroke();
  ctx.strokeStyle = '#eef2f8';
  ctx.lineWidth = lw - 4.5;
  path();
  ctx.stroke();
  // fold creases
  ctx.strokeStyle = 'rgba(96,118,146,0.55)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([7, 5]);
  path();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Wooden pinch block / rubber block (front face rounded rect with grain). */
export function drawBlock(ctx, cx, cy, w, h, opts = {}) {
  const kind = opts.kind || 'wood';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(opts.rot || 0);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 8;
  if (kind === 'wood') {
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#ecc191');
    g.addColorStop(0.45, '#bd8a58');
    g.addColorStop(1, '#7b5129');
    rr(ctx, -w / 2, -h / 2, w, h, opts.r ?? 10);
    ctx.fillStyle = g;
    ctx.fill();
  } else {
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#5a6a82');
    g.addColorStop(0.45, '#2c394c');
    g.addColorStop(1, '#121924');
    rr(ctx, -w / 2, -h / 2, w, h, opts.r ?? 10);
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = kind === 'wood' ? 'rgba(46,26,10,0.75)' : 'rgba(4,8,14,0.85)';
  rr(ctx, -w / 2, -h / 2, w, h, opts.r ?? 10);
  ctx.stroke();
  // top bevel highlight
  rr(ctx, -w / 2 + 5, -h / 2 + 4, w - 10, 4, 2);
  ctx.fillStyle = kind === 'wood' ? 'rgba(255,232,200,0.55)' : 'rgba(200,222,250,0.3)';
  ctx.fill();
  // grain / texture lines
  ctx.strokeStyle = kind === 'wood' ? 'rgba(96,58,24,0.36)' : 'rgba(170,195,230,0.14)';
  ctx.lineWidth = 1.2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 7, i * (h / 6.4));
    ctx.bezierCurveTo(-w / 6, i * (h / 6.4) - 4, w / 6, i * (h / 6.4) + 4, w / 2 - 7, i * (h / 6.4));
    ctx.stroke();
  }
  ctx.restore();
}

/** Iron hub (plate face + raised cylindrical hub). */
export function drawHubImplement(ctx, cx, cy, r, opts = {}) {
  ctx.save();
  drawPlateFace(ctx, cx, cy, r, { slots: false, label: opts.label });
  // raised hub cylinder (front/top-ish)
  const hr = r * 0.34;
  const hh = r * 0.34;
  const hx = cx;
  const hy = cy - r * 0.12;
  const sg = ctx.createLinearGradient(hx - hr, 0, hx + hr, 0);
  sg.addColorStop(0, '#f4f8fc');
  sg.addColorStop(0.3, '#b6c5d8');
  sg.addColorStop(0.68, '#63758d');
  sg.addColorStop(1, '#2b3647');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(hx, hy - hh / 2, hr, hr * 0.42, 0, Math.PI, 0, true);
  ctx.lineTo(hx + hr, hy + hh / 2);
  ctx.ellipse(hx, hy + hh / 2, hr, hr * 0.42, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // top face
  ctx.beginPath();
  ctx.ellipse(hx, hy - hh / 2, hr, hr * 0.42, 0, 0, TAU);
  const tg = ctx.createLinearGradient(hx - hr, hy - hh / 2 - hr * 0.4, hx + hr, hy - hh / 2 + hr * 0.4);
  tg.addColorStop(0, '#e6eef8');
  tg.addColorStop(0.5, '#98abc2');
  tg.addColorStop(1, '#526479');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.stroke();
  // knurl hint on hub side
  ctx.strokeStyle = 'rgba(20,30,44,0.35)';
  ctx.lineWidth = 1;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(hx + i * hr * 0.32, hy - hh * 0.1);
    ctx.lineTo(hx + i * hr * 0.32, hy + hh * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

/** Frustum cone (Little Big Horn). Grip near top. */
export function drawCone(ctx, cx, cy, topW, botW, h, opts = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(opts.rot || 0);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 8;
  const g = ctx.createLinearGradient(-botW / 2, 0, botW / 2, 0);
  g.addColorStop(0, '#6a5a48');
  g.addColorStop(0.28, '#3f352a');
  g.addColorStop(0.62, '#221c16');
  g.addColorStop(1, '#0d0a08');
  ctx.beginPath();
  ctx.moveTo(-topW / 2, -h / 2);
  ctx.lineTo(topW / 2, -h / 2);
  ctx.lineTo(botW / 2, h / 2);
  ctx.ellipse(0, h / 2, botW / 2, botW * 0.1, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(3,2,1,0.9)';
  ctx.stroke();
  // top ellipse
  ctx.beginPath();
  ctx.ellipse(0, -h / 2, topW / 2, topW * 0.1, 0, 0, TAU);
  ctx.fillStyle = '#8a7862';
  ctx.fill();
  ctx.stroke();
  // highlight strip + rings
  ctx.strokeStyle = 'rgba(235,220,200,0.3)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-topW * 0.26, -h * 0.28);
  ctx.lineTo(-botW * 0.32, h * 0.3);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(200,170,130,0.2)';
  ctx.lineWidth = 1.3;
  for (const yy of [-h * 0.12, h * 0.1, h * 0.3]) {
    const ww = lerp(topW, botW, (yy + h / 2) / h) * 0.56;
    ctx.beginPath();
    ctx.ellipse(0, yy, ww, ww * 0.12, 0, 0.15, Math.PI - 0.15);
    ctx.stroke();
  }
  ctx.restore();
}

/** Spiral coil spring for grippers. */
export function drawCoil(ctx, x, y, r, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(opts.rot || 0);
  ctx.lineCap = 'round';
  const turns = opts.turns ?? 3.2;
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.55)' : opts.color || '#c93a2e';
    ctx.lineWidth = pass === 0 ? 11 : 7;
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * TAU * turns;
      const rr2 = r * (0.42 + 0.58 * (i / 64));
      const px = Math.cos(a) * rr2;
      const py = Math.sin(a) * rr2 * 0.86;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  // highlight
  ctx.strokeStyle = 'rgba(255,190,170,0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 64) * TAU * turns;
    const rr2 = r * (0.46 + 0.58 * (i / 64));
    const px = Math.cos(a) * rr2 - 1.5;
    const py = Math.sin(a) * rr2 * 0.86 - 1.5;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * CoC-style gripper. Pivot (spring) at (cx, cy); handles extend along ang.
 * open: 1 = fully open, 0 = closed (tips touching). Returns handle-B geometry.
 */
export function drawGripper(ctx, cx, cy, ang, open, opts = {}) {
  const L = opts.len ?? 128;
  const thB = lerp(0.075, 0.6, clamp(open));
  const thA = -0.065;
  const handle = (th, color) => {
    ctx.save();
    ctx.rotate(th);
    // aluminum handle
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    rr(ctx, 2, -8.5, L, 17, 8);
    const g = ctx.createLinearGradient(0, -8, 0, 8);
    g.addColorStop(0, '#f2f6fb');
    g.addColorStop(0.35, '#bccadc');
    g.addColorStop(0.7, '#71839b');
    g.addColorStop(1, '#334053');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(5,9,15,0.85)';
    rr(ctx, 2, -8.5, L, 17, 8);
    ctx.stroke();
    // knurled grip end
    ctx.fillStyle = 'rgba(18,26,38,0.55)';
    rr(ctx, L - 46, -8.5, 44, 17, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(225,238,255,0.32)';
    ctx.lineWidth = 1;
    for (let x = L - 42; x < L - 6; x += 4.5) {
      ctx.beginPath();
      ctx.moveTo(x, -6.5);
      ctx.lineTo(x + 3, 6.5);
      ctx.stroke();
    }
    // collar ring near spring
    ctx.fillStyle = color || '#d7e2f0';
    rr(ctx, 12, -9.5, 7, 19, 2.5);
    ctx.fill();
    ctx.restore();
  };
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  // spring at pivot
  drawCoil(ctx, 4, 0, 21, { turns: 2.6 });
  handle(thA, opts.accentA || '#ffb04a');
  handle(thB, opts.accentB || '#d7e2f0');
  ctx.restore();
  // world geometry of handle B grip point (mid-knurl)
  const ga = ang + thB;
  const gripR = L * 0.72;
  return {
    pivot: { x: cx, y: cy },
    angB: ang + thB,
    gripB: { x: cx + Math.cos(ga) * gripR + Math.cos(ga + Math.PI / 2) * 0, y: cy + Math.sin(ga) * gripR },
    gripA: { x: cx + Math.cos(ang + thA) * gripR, y: cy + Math.sin(ang + thA) * gripR },
    thA,
    thB,
  };
}

/** Small hanging weight plate with loading pin (for cable stacks / belts). */
export function drawHangingWeight(ctx, x, y, r, opts = {}) {
  const label = opts.label || '';
  drawPlateFace(ctx, x, y, r, { slots: opts.slots ?? true, label, tone: opts.tone });
  // pin
  ctx.save();
  ctx.fillStyle = '#b9c7d9';
  rr(ctx, x - 4, y - r - 12, 8, 18, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,9,15,0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

/** Gym machine weight-stack column; returns top-plate y. */
export function drawWeightStack(ctx, x, y, w, h, opts = {}) {
  const lift = opts.lift ?? 0;
  ctx.save();
  // frame
  ctx.fillStyle = '#101b2d';
  rr(ctx, x - 8, y - 14, w + 16, h + 26, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,195,240,0.28)';
  ctx.lineWidth = 1.5;
  rr(ctx, x - 8, y - 14, w + 16, h + 26, 10);
  ctx.stroke();
  // guide rods
  ctx.strokeStyle = '#93a6bf';
  ctx.lineWidth = 4;
  for (const gx of [x + 8, x + w - 8]) {
    ctx.beginPath();
    ctx.moveTo(gx, y + 4);
    ctx.lineTo(gx, y + h + 4);
    ctx.stroke();
  }
  // plates
  const n = opts.plates ?? 7;
  const ph = (h - 18) / n;
  for (let i = 0; i < n; i++) {
    const py = y + h - (i + 1) * ph - (i === n - 1 ? 0 : 0);
    const yy = i >= n - 1 ? py - lift : py;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#6b7d96');
    g.addColorStop(0.3, '#3b4a60');
    g.addColorStop(0.75, '#232e3f');
    g.addColorStop(1, '#131b27');
    ctx.fillStyle = g;
    rr(ctx, x + 2, yy, w - 4, ph - 3, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(5,9,15,0.8)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(210,228,250,0.3)';
    rr(ctx, x + 6, yy + 2, w - 12, 2, 1);
    ctx.fill();
  }
  // top plate + selector pin
  const topY = y + h - n * ph - lift;
  const tg = ctx.createLinearGradient(x, 0, x + w, 0);
  tg.addColorStop(0, '#f1f5fb');
  tg.addColorStop(0.3, '#b6c4d7');
  tg.addColorStop(1, '#5b6c84');
  ctx.fillStyle = tg;
  rr(ctx, x - 2, topY - 8, w + 4, 12, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // cable eye on top
  ctx.fillStyle = '#d7e2f0';
  rr(ctx, x + w / 2 - 4, topY - 18, 8, 12, 3);
  ctx.fill();
  ctx.restore();
  return { topY: topY - 18, cx: x + w / 2 };
}

/** Generic machine upright / pillar. */
export function drawMachinePillar(ctx, x, y, w, h, opts = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, '#4a5d79');
  g.addColorStop(0.35, '#2a3a54');
  g.addColorStop(1, '#0f1929');
  ctx.fillStyle = g;
  rr(ctx, x, y, w, h, 9);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(4,8,15,0.85)';
  rr(ctx, x, y, w, h, 9);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(200,222,250,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 5, y + 10);
  ctx.lineTo(x + 5, y + h - 10);
  ctx.stroke();
  if (opts.accent !== false) {
    ctx.fillStyle = rgba(C.accent, 0.85);
    rr(ctx, x + w - 7, y + 14, 3, Math.min(44, h - 28), 1.5);
    ctx.fill();
  }
}

/** Cable handle (bar / D-handle / strap loop) centred at fist. */
export function drawHandle(ctx, cx, cy, ang, opts = {}) {
  const kind = opts.kind || 'bar';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  if (kind === 'bar') {
    const L = opts.len ?? 26;
    rr(ctx, -7, -L, 14, L * 2, 7);
    ctx.fillStyle = steelGradV(ctx, 0, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,10,16,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    rr(ctx, -9, -7, 18, 14, 5);
    ctx.fillStyle = '#1b2432';
    ctx.fill();
  } else if (kind === 'dhandle') {
    ctx.strokeStyle = 'rgba(5,9,15,0.8)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.quadraticCurveTo(26, -22, 26, 0);
    ctx.quadraticCurveTo(26, 22, 0, 34);
    ctx.stroke();
    ctx.strokeStyle = '#c8d4e4';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.quadraticCurveTo(26, -22, 26, 0);
    ctx.quadraticCurveTo(26, 22, 0, 34);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(2, -31);
    ctx.quadraticCurveTo(23, -20, 23, 0);
    ctx.stroke();
  }
  ctx.restore();
}

/** Small wooden target / fixed stop block (for iso table exercises). */
export function drawStopBlock(ctx, x, y, w, h, opts = {}) {
  drawBlock(ctx, x, y, w, h, { kind: opts.kind || 'rubber', r: 8 });
  ctx.save();
  ctx.font = f(800, 10);
  ctx.fillStyle = 'rgba(230,242,255,0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (opts.label) ctx.fillText(opts.label, x, y + 1);
  ctx.restore();
}

/* ────────────────────────────── shared scene helpers ────────────────────────────── */
export const SCENES = {};
export const SKIN_ARM = { rElbow: 23, rWrist: 17.5 };

/** Standard forearm-on-bench stage; returns STAGE anchors { S, E, W }. */
export function STAGE() {
  return {
    S: { x: 92, y: 452 },
    E: { x: 214, y: 336 },
    W: { x: 412, y: 330 },
    pad: { x: 176, y: 350, w: 308, h: 42 },
  };
}

export function drawPosterFrame(ctx, ex, frame, opts = {}) {
  const desc = ex.desc || describeExercise(ex);
  const exd = { ...ex, desc };
  return renderFrame(ctx, exd, frame, opts);
}

export function renderFrame(ctx, ex, frame, opts = {}) {
  const desc = ex.desc || (ex.desc = describeExercise(ex));
  const t = frame / FRAMES;
  const m = motion(desc.motionKind || 'rep', t);
  const env = {
    ex,
    desc,
    frame,
    t,
    m,
    seed: hashStr(ex.id),
    badge: null,
    notes: [],
  };
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, W, H);
  drawBackground(ctx, env);
  const sceneFn = SCENES[desc.family];
  if (sceneFn) {
    ctx.save();
    try {
      sceneFn(ctx, env);
    } finally {
      ctx.restore();
    }
  }
  if (!env.badge) env.badge = { label: desc.angleLabel || 'УГОЛ', value: 0 };
  drawHeader(ctx, env);
  drawAngleBadge(ctx, env);
  drawPhaseBar(ctx, env);
  drawBottomPanel(ctx, env);
  if (opts && opts.debugOverlay) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,0,80,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    ctx.strokeStyle = 'rgba(0,255,120,0.5)';
    ctx.strokeRect(16.5, 112.5, W - 33, 388);
    ctx.restore();
  }
  ctx.restore();
  return env;
}

function drawSleeveOnUpperArm(ctx, S, E, frac = 0.34) {
  const dx = E.x - S.x;
  const dy = E.y - S.y;
  const L = Math.hypot(dx, dy) || 1;
  const S0 = { x: S.x - (dx / L) * 10, y: S.y - (dy / L) * 10 };
  const P = { x: S.x + (dx / L) * L * frac, y: S.y + (dy / L) * L * frac };
  ctx.save();
  limbPath(ctx, S0.x, S0.y, P.x, P.y, 30, 29.5, 2);
  const g = ctx.createLinearGradient(S0.x - 30, S0.y - 30, P.x + 20, P.y + 20);
  g.addColorStop(0, '#3d6192');
  g.addColorStop(0.5, '#28466f');
  g.addColorStop(1, '#172b49');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(5,10,18,0.65)';
  ctx.stroke();
  // accent trim ring at sleeve end
  const nx = -dy / L;
  const ny = dx / L;
  ctx.strokeStyle = rgba(C.accent, 0.95);
  ctx.lineWidth = 5;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(P.x + nx * 29, P.y + ny * 29);
  ctx.lineTo(P.x - nx * 29, P.y - ny * 29);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(6,12,22,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(P.x - (dx / L) * 4 + nx * 30, P.y - (dy / L) * 4 + ny * 30);
  ctx.lineTo(P.x - (dx / L) * 4 - nx * 30, P.y - (dy / L) * 4 - ny * 30);
  ctx.stroke();
  ctx.restore();
}

/** Bench + upper arm + sleeve ready for forearm/hand drawing; returns STAGE anchors. */
export function drawForearmBench(ctx, opts = {}) {
  const g = STAGE();
  const { S, E, pad } = g;
  // floor contact shadow
  contactShadow(ctx, 326, 492, 262, 18, 0.55);
  // bench frame
  ctx.save();
  ctx.fillStyle = '#0d1727';
  rr(ctx, 200, 392, 22, 86, 6);
  ctx.fill();
  rr(ctx, 450, 392, 22, 86, 6);
  ctx.fill();
  rr(ctx, 184, 472, 54, 12, 5);
  ctx.fill();
  rr(ctx, 434, 472, 54, 12, 5);
  ctx.fill();
  const fg = ctx.createLinearGradient(0, 388, 0, 406);
  fg.addColorStop(0, '#20324c');
  fg.addColorStop(1, '#0d1727');
  rr(ctx, 166, 388, 328, 17, 7);
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(175,208,250,0.26)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // pad
  drawPad(ctx, pad.x, pad.y, pad.w, pad.h, 13, { shadowBlur: 16, shadowY: 7 });

  // upper arm + sleeve
  drawLimb(ctx, S.x, S.y, E.x, E.y, 27, 24, { bulge: 6 });
  drawSleeveOnUpperArm(ctx, S, E, 0.34);
  // wrist rest / end of pad highlight
  return g;
}

/** Slight wrist/limb connector from forearm end W to fist centre FC. */
export function drawWristBridge(ctx, W, FC, r0 = 16.5, r1 = 17.5) {
  drawLimb(ctx, W.x, W.y, FC.x, FC.y, r0, r1, {});
}

/** Wrist joint marker dot. */
export function jointMarker(ctx, x, y, color = C.cyan, r = 4.2) {
  ctx.save();
  ctx.fillStyle = '#0a1322';
  ctx.beginPath();
  ctx.arc(x, y, r + 2.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(color, 0.9);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r + 2.4, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Draw a low/high cable pulley with anchor bracket at (x,y). */
export function drawPulleyRig(ctx, x, y, r, opts = {}) {
  // wall/floor bracket towards edge
  ctx.save();
  if (opts.anchor === 'bottom') {
    ctx.fillStyle = '#101c2e';
    rr(ctx, x - 34, y + r - 2, 68, 10, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(170,205,250,0.22)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  } else if (opts.anchor === 'top') {
    ctx.fillStyle = '#101c2e';
    rr(ctx, x - 34, y - r - 8, 68, 10, 5);
    ctx.fill();
  } else if (opts.anchor === 'right') {
    ctx.fillStyle = '#101c2e';
    rr(ctx, x + r - 2, y - 32, 12, 64, 5);
    ctx.fill();
  }
  drawPulley(ctx, x, y, r, {});
  ctx.restore();
}

/** Draw a tension arrow near a cable/band end. */
export function tensionArrows(ctx, x, y, ang, len = 34, color = C.accent, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = rgba(color, 0.9);
  ctx.fillStyle = color;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const ox = -i * 11;
    ctx.beginPath();
    ctx.moveTo(ox, -9);
    ctx.lineTo(ox + 9, 0);
    ctx.lineTo(ox, 9);
    ctx.stroke();
  }
  ctx.restore();
}

/* ────────────────────────────── CUP (wrist flexion) ────────────────────────────── */
/** Shared helper: attach strap / rope / band loops over the fist. */
function drawGripOverlays(ctx, kind, FC, ang, m) {
  const dir = { x: Math.cos(ang), y: Math.sin(ang) };
  const px = -dir.y;
  const py = dir.x;
  if (kind === 'strap') {
    const loop = [];
    for (let i = 0; i <= 12; i++) {
      const a = -0.35 + (i / 12) * (Math.PI + 0.7);
      loop.push([
        FC.x + dir.x * 8 + px * Math.cos(a) * 27 + dir.x * Math.sin(a) * 7,
        FC.y + dir.y * 8 + py * Math.cos(a) * 27 + dir.y * Math.sin(a) * 7,
      ]);
    }
    drawStrap(ctx, loop, { lw: 11 });
    const bx = FC.x + dir.x * 8 - px * 26;
    const by = FC.y + dir.y * 8 - py * 26;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(ang);
    rr(ctx, -7, -9, 14, 18, 4);
    ctx.fillStyle = '#e2ebf5';
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,16,26,0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    rr(ctx, -3, -5, 6, 10, 2);
    ctx.fillStyle = '#28364a';
    ctx.fill();
    ctx.restore();
  } else if (kind === 'rope') {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const a = 0.35 + (i / 14) * (TAU - 0.7);
      pts.push([
        FC.x + px * Math.cos(a) * 26 + dir.x * Math.sin(a) * 9,
        FC.y + py * Math.cos(a) * 26 + dir.y * Math.sin(a) * 9,
      ]);
    }
    drawRope(ctx, pts, { lw: 9 });
  } else if (kind === 'band') {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const a = -0.5 + (i / 10) * (Math.PI + 1.0);
      pts.push([
        FC.x + px * Math.cos(a) * 26 + dir.x * Math.sin(a) * 6,
        FC.y + py * Math.cos(a) * 26 + dir.y * Math.sin(a) * 6,
      ]);
    }
    drawBand(ctx, pts, { lw: 10, glow: 0.4 + 0.4 * m.glow });
  }
}

export function drawCupScene(ctx, env) {
  const { ex, desc, m } = env;
  const { S, E, W } = STAGE();
  const v = desc.variant || 'std';
  if (v === 'behind') return drawCupBehind(ctx, env);

  drawForearmBench(ctx, env);

  // kinematics: palm-up wrist flexion from mild extension to ~60-70°
  const rel0 = desc.startDeg ?? -18;
  const rel1 = desc.endDeg ?? 64;
  const rel = lerp(rel0, rel1, m.u);
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const handAng = foreAng + rad(rel);
  const dir = { x: Math.cos(handAng), y: Math.sin(handAng) };
  const FC = { x: W.x + dir.x * 30, y: W.y + dir.y * 30 };

  // forearm
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  // flexor highlight (palm-up side = upper side of forearm)
  muscleGlow(ctx, lerp(E.x, W.x, 0.56), lerp(E.y, W.y, 0.56) - 7, 132, 30, foreAng, C.accent, 0.35 + 0.65 * m.glow);

  // resistance rig behind the hand
  const pulley = { x: 598, y: 448 };
  const isIso = desc.motionKind === 'iso';
  const overlay = v === 'strap' ? 'strap' : v === 'rope' ? 'rope' : v === 'band' || isIso ? 'band' : null;

  if (overlay === 'band') {
    drawShoeAnchor(ctx, 322, 482, 'foot');
    const bx = 344;
    const by = 478;
    const midX = lerp(FC.x, bx, 0.5) + 14;
    const midY = lerp(FC.y, by, 0.52) + 12 + 5 * m.u;
    drawBand(
      ctx,
      [
        [FC.x + dir.x * 4, FC.y + dir.y * 4 + 6],
        [midX, midY],
        [bx, by],
      ],
      { glow: 0.5 + 0.5 * m.glow, lw: 11 },
    );
  } else if (v === 'machine') {
    drawMachineCup(ctx, FC, handAng, m, env);
  } else {
    drawPulleyRig(ctx, pulley.x, pulley.y, 15, { anchor: 'bottom' });
    const startP = overlay
      ? { x: FC.x + dir.x * 12 + dir.y * 14, y: FC.y + dir.y * 12 - dir.x * 14 }
      : { x: FC.x + dir.x * 14, y: FC.y + dir.y * 14 };
    drawCable(
      ctx,
      [
        [startP.x, startP.y],
        [lerp(startP.x, pulley.x, 0.5), lerp(startP.y, pulley.y, 0.5) + 16],
        [pulley.x - 7, pulley.y - 10],
      ],
      {
        glow: 0.3 + 0.6 * m.glow,
        glowColor: C.accent,
        lw: 4.4,
      },
    );
  }

  // equipment in hand (behind the fist)
  if (v === 'fat' || desc.equipKind === 'dumbbell') {
    drawDumbbell(ctx, FC.x, FC.y, handAng, { thick: v === 'fat', heavy: false, len: 60, plateW: 50, plateT: 18 });
  } else if (desc.equipKind === 'barbell') {
    drawBarbell(ctx, FC.x, FC.y, handAng, { len: 78, plateW: 62 });
  } else if (v === 'rope') {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'bar', len: 22 });
  } else if (v === 'strap') {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'bar', len: 20 });
  } else {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: desc.handleKind || 'bar', len: 22 });
  }

  // wrist bridge + fist
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, handAng, { palm: 'up', thumb: 'wrap' });
  if (overlay) drawGripOverlays(ctx, overlay, FC, handAng, m);

  // joint marker + angle arc (over the hand)
  jointMarker(ctx, W.x, W.y, C.cyan, 4);
  drawAngleArc(ctx, W.x, W.y, 68, foreAng, handAng, `${Math.round(rel)}°`, {
    color: C.accent,
    labelOff: 22,
    size: 13,
    lw: 4.5,
  });

  env.badge = {
    label: desc.angleLabel || 'СГИБАНИЕ КИСТИ',
    value: rel,
    unit: '°',
    sub: desc.badgeSub || 'ROM −18…64°',
  };

  // directional callouts
  if (desc.bias === 'little') {
    callout(ctx, 442, 218, 'к мизинцу · ulnar bias', { accent: C.accent, size: 10.5 });
    arcArrow(ctx, W.x, W.y, 88, rad(48), rad(78), { color: C.accentHi, lw: 4, head: 11 });
  } else if (desc.bias === 'thumb') {
    callout(ctx, 430, 218, 'к большому · radial bias', { accent: C.accent, size: 10.5 });
    arcArrow(ctx, W.x, W.y, 88, rad(-86), rad(-56), { color: C.accentHi, lw: 4, head: 11 });
  }
  if (v === 'fat') callout(ctx, 534, 430, 'Fat Gripz · толстый хват', { accent: C.cyan, size: 10.5 });
  if (v === 'rope') callout(ctx, 448, 236, 'канат · rope', { accent: C.cyan, size: 10.5 });
  if (v === 'strap') callout(ctx, 448, 236, 'ремень на фалангу', { accent: C.cyan, size: 10.5 });
  if (isIso) {
    callout(ctx, 124, 208, desc.tag || 'изометрия · удержание', { accent: C.warn, size: 10.5, dot: true });
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = rgba(C.warn, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W.x, W.y, 24 + 5 * (0.5 + 0.5 * Math.sin(env.t * TAU * 4)), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  if (desc.bias === 'middle') callout(ctx, 430, 218, 'к центру · cable', { accent: C.cyan, size: 10.5 });
  if (desc.tag === 'одна рука') callout(ctx, 430, 218, 'односторонний · одна рука', { accent: C.cyan, size: 10.5 });
  drawMuscleTag(ctx, env, 'сгибатели кисти', 280, 296);
}

function drawBandWrap(ctx, FC, handAng, color) {
  const px = -Math.sin(handAng);
  const py = Math.cos(handAng);
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(FC.x, FC.y, 27, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(FC.x, FC.y, 27, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** Simple sneaker / foot anchor for bands. */
export function drawShoeAnchor(ctx, x, y, kind = 'foot') {
  if (kind === 'table') {
    drawAnchor(ctx, x, y - 6, { scale: 1.2 });
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  // sneaker side profile
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.moveTo(-48, 2);
  ctx.quadraticCurveTo(-52, -18, -30, -22);
  ctx.lineTo(-4, -24);
  ctx.quadraticCurveTo(14, -12, 44, -6);
  ctx.quadraticCurveTo(62, -2, 58, 8);
  ctx.quadraticCurveTo(56, 14, 44, 14);
  ctx.lineTo(-36, 14);
  ctx.quadraticCurveTo(-48, 12, -48, 2);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -24, 0, 16);
  g.addColorStop(0, '#eef2f8');
  g.addColorStop(0.55, '#b9c4d4');
  g.addColorStop(1, '#5d6a7e');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(6,10,18,0.8)';
  ctx.stroke();
  // sole
  ctx.fillStyle = '#1b2330';
  rr(ctx, -48, 10, 106, 8, 4);
  ctx.fill();
  // laces / stripes
  ctx.strokeStyle = rgba(C.accent, 0.85);
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-8 + i * 9, -16);
    ctx.lineTo(4 + i * 9, -4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMachineCup(ctx, FC, handAng, m, env) {
  // machine column + weight stack at right
  drawMachinePillar(ctx, 566, 178, 34, 296, {});
  const st = drawWeightStack(ctx, 540, 250, 54, 190, { lift: 14 * m.u, plates: 8 });
  drawPulley(ctx, 526, 318, 13, {});
  drawCable(
    ctx,
    [
      [FC.x + 8, FC.y + 6],
      [FC.x + 36, FC.y + 30],
      [526, 330],
      [st.cx, st.topY + 4],
    ],
    { lw: 4.4, glow: 0.3 + 0.5 * m.glow, glowColor: C.accent },
  );
}

/* wrist curl behind the back (standing, barbell) */
function drawCupBehind(ctx, env) {
  const { m, desc } = env;
  const t = env.t;
  // standing torso from behind (3/4 back view)
  contactShadow(ctx, 320, 492, 210, 16, 0.55);
  // legs
  drawLimb(ctx, 292, 400, 284, 490, 34, 24, { bulge: 4 });
  drawLimb(ctx, 356, 400, 362, 490, 34, 24, { bulge: 4 });
  // torso (back view)
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.moveTo(242, 208);
  ctx.quadraticCurveTo(322, 190, 404, 208);
  ctx.bezierCurveTo(432, 218, 434, 262, 420, 300);
  ctx.bezierCurveTo(408, 336, 396, 366, 394, 402);
  ctx.quadraticCurveTo(322, 418, 250, 402);
  ctx.bezierCurveTo(248, 366, 236, 336, 224, 300);
  ctx.bezierCurveTo(210, 262, 212, 218, 242, 208);
  ctx.closePath();
  const g = ctx.createLinearGradient(214, 200, 430, 410);
  g.addColorStop(0, '#3c608f');
  g.addColorStop(0.45, '#274570');
  g.addColorStop(1, '#12223c');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(5,10,20,0.8)';
  ctx.stroke();
  // back muscle contour (lats) + spine
  ctx.strokeStyle = 'rgba(170,210,255,0.22)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(322, 222);
  ctx.lineTo(322, 386);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(252, 250);
  ctx.quadraticCurveTo(286, 286, 290, 336);
  ctx.moveTo(392, 250);
  ctx.quadraticCurveTo(358, 286, 354, 336);
  ctx.stroke();
  // shorts
  ctx.beginPath();
  ctx.moveTo(252, 392);
  ctx.quadraticCurveTo(322, 408, 392, 392);
  ctx.lineTo(398, 432);
  ctx.quadraticCurveTo(322, 446, 246, 432);
  ctx.closePath();
  ctx.fillStyle = '#121c2e';
  ctx.fill();
  ctx.strokeStyle = rgba(C.accent, 0.8);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(252, 396);
  ctx.quadraticCurveTo(322, 411, 392, 396);
  ctx.stroke();
  // head (back view)
  ctx.save();
  const hg = ctx.createLinearGradient(300, 92, 352, 160);
  hg.addColorStop(0, '#e8b089');
  hg.addColorStop(1, '#9c6448');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(322, 148, 30, 36, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1a2435';
  ctx.beginPath();
  ctx.ellipse(322, 138, 31, 34, 0, Math.PI * 0.92, Math.PI * 2.08);
  ctx.quadraticCurveTo(346, 158, 322, 158);
  ctx.quadraticCurveTo(298, 158, 291, 140);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,9,16,0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(322, 148, 30, 36, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // both arms going behind the back (viewed from back): shoulders at (232,238) and (412,238)
  const rel = lerp(-18, 62, m.u);
  // shoulder → elbow: down/outside behind the back
  const S1 = { x: 226, y: 246 };
  const E1 = { x: 248, y: 352 };
  const W1 = { x: 300, y: 358 };
  drawLimb(ctx, S1.x, S1.y, E1.x, E1.y, 24, 21, { bulge: 4 });
  drawSleeveOnUpperArm(ctx, S1, E1, 0.38);
  drawLimb(ctx, E1.x, E1.y, W1.x, W1.y, 20, 15, { bulge: 2 });
  // forearm going behind back to bar (right side mirrored)
  const S2 = { x: 418, y: 246 };
  const E2 = { x: 396, y: 352 };
  const W2 = { x: 344, y: 358 };
  drawLimb(ctx, S2.x, S2.y, E2.x, E2.y, 24, 21, { bulge: 4 });
  drawSleeveOnUpperArm(ctx, S2, E2, 0.38);
  drawLimb(ctx, E2.x, E2.y, W2.x, W2.y, 20, 15, { bulge: 2 });

  // bar behind the back (horizontal), rotating around wrists as wrists flex up
  // wrist flexion lifts bar up toward the back
  const lift = m.u * 26;
  const barY = 352 - lift + 4 * Math.sin(env.t * TAU);
  const barAng = 0.02;
  // hands at bar ends: wrist at W1/W2, fist just inward
  const FC1 = { x: 314, y: barY - 2 };
  const FC2 = { x: 330, y: barY - 2 };
  // draw bar across behind torso
  ctx.save();
  ctx.translate(322, barY);
  ctx.rotate(barAng);
  // barbell (short view) with plates at both ends
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-164, 0);
  ctx.lineTo(164, 0);
  ctx.stroke();
  const bg = ctx.createLinearGradient(0, -8, 0, 8);
  bg.addColorStop(0, '#e8eef7');
  bg.addColorStop(0.4, '#9fb0c6');
  bg.addColorStop(1, '#3c4b60');
  ctx.strokeStyle = bg;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-164, 0);
  ctx.lineTo(164, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-160, -3.4);
  ctx.lineTo(160, -3.4);
  ctx.stroke();
  for (const sx of [-1, 1]) {
    const px = sx * 150;
    const pg = ctx.createLinearGradient(0, -40, 0, 40);
    pg.addColorStop(0, '#5b6b84');
    pg.addColorStop(0.4, '#38465a');
    pg.addColorStop(1, '#131b27');
    ctx.fillStyle = pg;
    rr(ctx, px - 12, -42, 24, 84, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(5,9,15,0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    rr(ctx, px - 9, -30, 4, 60, 2);
    ctx.fillStyle = 'rgba(215,232,255,0.35)';
    ctx.fill();
    rr(ctx, px - 9, 26, 18, 4, 2);
    ctx.fillStyle = rgba(C.accent, 0.85);
    ctx.fill();
  }
  ctx.restore();

  // hands wrapped on bar (back view) + wrist bridges
  const drawBackHand = (Wp, FCp, side) => {
    drawWristBridge(ctx, Wp, FCp, 15, 16);
    drawFist(ctx, FCp.x, FCp.y, -0.35 * side, { palm: 'down', thumb: 'wrap', scale: 0.93 });
  };
  drawBackHand(W1, { x: 300, y: barY - 1 }, 1);
  drawBackHand(W2, { x: 344, y: barY - 1 }, -1);

  // highlight flexors on both forearms
  muscleGlow(ctx, 274, 356, 86, 24, 0, C.accent, 0.4 + 0.6 * m.glow);
  muscleGlow(ctx, 370, 356, 86, 24, Math.PI, C.accent, 0.4 + 0.6 * m.glow);

  // motion arrow upward behind the back + angle at right wrist
  motionArrow(ctx, 430, 386, 430, 344, { lw: 7, head: 16, color: C.accent });
  // angle arc near right wrist
  drawAngleArc(ctx, 344, 358, 40, Math.PI, Math.PI + rad(lerp(rel, 0, 1)), `${Math.round(rel)}°`, {
    color: C.accent,
    labelOff: 26,
    size: 12,
  });
  env.badge = { label: 'СГИБАНИЕ КИСТИ', value: rel, unit: '°', sub: 'за спиной · barbell' };
  callout(ctx, 322, 476, 'стоя · штанга за спиной', { accent: C.cyan, size: 10.5 });
  drawMuscleTag(ctx, env, 'сгибатели кисти', 322, 276);
}

/** Bent-arm bottom-up kettlebell hold (wrist extension / pronation stabilisation). */
export function drawKbBottomUp(ctx, env) {
  const { desc, m } = env;
  const isRot = desc.family === 'rotation';
  const wob = Math.sin(env.t * TAU * 2) * 0.028;
  const S = { x: 132, y: 338 };
  const E = { x: 198, y: 462 };
  const W = { x: 366, y: 448 };
  contactShadow(ctx, 330, 492, 210, 16, 0.5);
  // upper arm + sleeve
  drawLimb(ctx, S.x, S.y, E.x, E.y, 27, 24, { bulge: 5 });
  drawSleeveOnUpperArm(ctx, S, E, 0.36);
  // forearm
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const handAng = -0.1 + wob * 0.6;
  const dir = { x: Math.cos(handAng), y: Math.sin(handAng) };
  const FC = { x: W.x + dir.x * 30, y: W.y + dir.y * 30 };
  // highlight
  muscleGlow(
    ctx,
    lerp(E.x, W.x, 0.55),
    lerp(E.y, W.y, 0.55) - 5,
    130,
    28,
    foreAng,
    isRot ? C.accent : C.cyan,
    0.45 + 0.55 * m.glow,
  );
  // kettlebell upside down above the fist (base up)
  drawKettlebell(ctx, FC.x, FC.y, Math.PI + wob, { r: 40, label: 'KB' });
  // wrist bridge + fist gripping the handle
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, handAng, { palm: isRot ? 'down' : 'down', thumb: 'wrap' });
  // stabilising wobble arc / indicators
  jointMarker(ctx, W.x, W.y, C.cyan, 4);
  const val = isRot ? 42 + 2.4 * Math.sin(env.t * TAU * 2) : 16 + 1.8 * Math.sin(env.t * TAU * 2);
  drawAngleArc(ctx, W.x, W.y, 60, foreAng, handAng, `${Math.round(val)}°`, {
    color: isRot ? C.accent : C.cyan,
    labelOff: 22,
    size: 13,
  });
  // balance crosshair above bell
  const bx = FC.x + Math.cos(Math.PI + wob) * 0 + 0;
  const by = FC.y - 118;
  ctx.save();
  ctx.strokeStyle = rgba(isRot ? C.accent : C.cyan, 0.7);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(bx - 16, by);
  ctx.lineTo(bx + 16, by);
  ctx.moveTo(bx, by - 12);
  ctx.lineTo(bx, by + 12);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  motionArrow(ctx, FC.x + 86, FC.y - 28, FC.x + 86, FC.y - 66, { lw: 6, head: 14, color: isRot ? C.accent : C.cyan });
  callout(ctx, 150, 206, (desc.tag || 'bottom-up · удержание').slice(0, 40), {
    accent: isRot ? C.accent : C.cyan,
    size: 10.5,
    dot: true,
    align: 'left',
  });
  callout(ctx, FC.x + 20, FC.y + 104, 'дно вверх · стабилизация', { accent: C.cyan, size: 10.5 });
  drawMuscleTag(ctx, env, isRot ? 'пронаторы + стабилизаторы' : 'разгибатели кисти', 250, 292);
  env.badge = {
    label: desc.angleLabel || 'УГОЛ КИСТИ',
    value: val,
    unit: '°',
    sub: isRot ? 'bottom-up' : 'удержание',
  };
}

/* ── WRIST EXTENSION (palm down, flexed → extended) ────────────────────── */
export function drawWristExtScene(ctx, env) {
  const { desc, m } = env;
  const { E, W } = STAGE();
  const v = desc.variant || 'band';
  if (v === 'kb_bottomup') return drawKbBottomUp(ctx, env);
  drawForearmBench(ctx, env);

  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const isKings = v === 'kingsmove' || v === 'kingsmove_iso';
  const ext0 = isKings ? 6 : -36;
  const ext1 = isKings ? 34 : 46;
  const ext = lerp(ext0, ext1, m.u);
  const handAng = foreAng - rad(ext);
  const dir = { x: Math.cos(handAng), y: Math.sin(handAng) };
  const FC = { x: W.x + dir.x * 30, y: W.y + dir.y * 30 };

  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  muscleGlow(ctx, lerp(E.x, W.x, 0.56), lerp(E.y, W.y, 0.56) - 4, 130, 28, foreAng, C.cyan, 0.35 + 0.65 * m.glow);

  const pulley = { x: 598, y: 448 };
  const isIso = desc.motionKind === 'iso';
  const overlay = v === 'band' || v === 'kingsmove_iso' ? 'band' : isKings ? 'strap' : v === 'rope' ? 'rope' : null;

  if (overlay === 'band') {
    drawShoeAnchor(ctx, 322, 482, 'foot');
    const bx = 344;
    const by = 478;
    drawBand(
      ctx,
      [
        [FC.x + dir.x * 2, FC.y + dir.y * 2 + 4],
        [lerp(FC.x, bx, 0.5) + 14, lerp(FC.y, by, 0.5) + 14 + 4 * m.u],
        [bx, by],
      ],
      {
        glow: 0.5 + 0.5 * m.glow,
        lw: 11,
      },
    );
  } else if (v === 'machine') {
    drawMachineCup(ctx, FC, handAng, m, env);
  } else {
    drawPulleyRig(ctx, pulley.x, pulley.y, 15, { anchor: 'bottom' });
    const startP = overlay
      ? { x: FC.x + dir.x * 10 - dir.y * 16, y: FC.y + dir.y * 10 + dir.x * 16 }
      : { x: FC.x + dir.x * 12, y: FC.y + dir.y * 12 };
    drawCable(
      ctx,
      [
        [startP.x, startP.y],
        [lerp(startP.x, pulley.x, 0.5), lerp(startP.y, pulley.y, 0.5) + 18],
        [pulley.x - 7, pulley.y - 10],
      ],
      {
        glow: 0.3 + 0.6 * m.glow,
        glowColor: C.cyan,
        lw: 4.4,
      },
    );
  }

  // equipment behind fist
  if (v === 'plate') {
    // weight plate held by its edge (edge-on bar in the hand)
    ctx.save();
    ctx.translate(FC.x, FC.y);
    ctx.rotate(handAng);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 6;
    const pg = ctx.createLinearGradient(0, -34, 0, 34);
    pg.addColorStop(0, '#5b6b84');
    pg.addColorStop(0.35, '#3a485c');
    pg.addColorStop(0.7, '#222c3c');
    pg.addColorStop(1, '#0f151e');
    rr(ctx, 10, -36, 19, 72, 9);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = 'rgba(5,9,15,0.9)';
    rr(ctx, 10, -36, 19, 72, 9);
    ctx.stroke();
    rr(ctx, 13, -30, 4, 60, 2);
    ctx.fillStyle = 'rgba(215,232,255,0.38)';
    ctx.fill();
    rr(ctx, 12, 24, 15, 4, 2);
    ctx.fillStyle = rgba(C.cyan, 0.85);
    ctx.fill();
    ctx.restore();
  } else if (v === 'rope') {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'bar', len: 22 });
  } else {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'bar', len: 22 });
  }

  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, handAng, { palm: 'down', thumb: 'wrap' });
  if (overlay) drawGripOverlays(ctx, overlay, FC, handAng, m);

  jointMarker(ctx, W.x, W.y, C.cyan, 4);
  drawAngleArc(ctx, W.x, W.y, 66, foreAng, handAng, `${Math.round(ext)}°`, {
    color: C.cyan,
    labelOff: 22,
    size: 13,
    lw: 4.5,
  });

  env.badge = { label: desc.angleLabel || 'РАЗГИБАНИЕ КИСТИ', value: ext, unit: '°', sub: 'ROM −36…46°' };

  if (isKings) {
    callout(ctx, 446, 232, 'kingsmove · кисть назад', { accent: C.warn, size: 10.5, dot: true });
    arcArrow(ctx, W.x, W.y, 86, rad(-56), rad(-26), { color: C.accentHi, lw: 4, head: 11 });
  }
  if (v === 'band') callout(ctx, 446, 232, 'резина · контроль 2 с', { accent: C.cyan, size: 10.5 });
  if (v === 'rope') callout(ctx, 446, 232, 'канат · pronated', { accent: C.cyan, size: 10.5 });
  if (v === 'plate') callout(ctx, 520, 424, 'блин за край', { accent: C.cyan, size: 10.5 });
  if (isIso) {
    callout(ctx, 126, 208, desc.tag || 'изометрия', { accent: C.warn, size: 10.5, dot: true });
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = rgba(C.warn, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W.x, W.y, 24 + 5 * (0.5 + 0.5 * Math.sin(env.t * TAU * 4)), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  drawMuscleTag(ctx, env, 'разгибатели кисти', 280, 296);
}

/* ── WRIST DEVIATION (ulnar / radial, hammer grip dumbbell) ────────────── */
export function drawWristDevScene(ctx, env) {
  const { desc, m } = env;
  const { E, W } = STAGE();
  const dirName = desc.variant === 'radial' ? 'radial' : 'ulnar';
  const heavy = !!desc.heavy;
  drawForearmBench(ctx, env);
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const dev0 = -5;
  const dev1 = heavy ? 30 : 27;
  const dev = lerp(dev0, dev1, m.u);
  const sign = dirName === 'ulnar' ? 1 : -1;
  const handAng = foreAng + sign * rad(dev);
  const dir = { x: Math.cos(handAng), y: Math.sin(handAng) };
  const FC = { x: W.x + dir.x * 30, y: W.y + dir.y * 30 };

  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  const accent = dirName === 'ulnar' ? C.cyan : C.accent;
  muscleGlow(ctx, lerp(E.x, W.x, 0.56), lerp(E.y, W.y, 0.56) - 3, 128, 27, foreAng, accent, 0.35 + 0.65 * m.glow);

  // hammer-grip dumbbell (vertical at neutral)
  drawDumbbell(ctx, FC.x, FC.y, handAng, {
    heavy,
    thick: thickGripFor(env.ex.id),
    len: heavy ? 64 : 58,
    plateW: heavy ? 52 : 44,
  });
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, handAng, { palm: 'neutral', thumb: 'up' });

  jointMarker(ctx, W.x, W.y, accent, 4);
  drawAngleArc(ctx, W.x, W.y, 64, foreAng, handAng, `${Math.round(dev)}°`, {
    color: accent,
    labelOff: 24,
    size: 13,
    lw: 4.5,
  });
  env.badge = {
    label: desc.angleLabel || 'УГОЛ ОТВЕДЕНИЯ',
    value: dev,
    unit: '°',
    sub: dirName === 'ulnar' ? 'к мизинцу' : 'к большому',
  };

  if (dirName === 'ulnar') {
    callout(ctx, 446, 224, 'к мизинцу · ulnar deviation', { accent: C.cyan, size: 10.5 });
    motionArrow(ctx, FC.x + 64, FC.y + 6, FC.x + 64, FC.y + 58, {
      lw: 6,
      head: 14,
      color: C.cyan,
      colorEnd: '#c9f4ff',
    });
  } else {
    callout(ctx, 446, 224, 'к большому · radial deviation', { accent: C.accent, size: 10.5 });
    motionArrow(ctx, FC.x + 64, FC.y + 10, FC.x + 64, FC.y - 42, { lw: 6, head: 14, color: C.accent });
  }
  if (heavy) callout(ctx, 128, 208, 'тяжёлая гантель · 6–8 повт.', { accent: C.warn, size: 10.5, dot: true });
  drawMuscleTag(ctx, env, dirName === 'ulnar' ? 'локтевые девиаторы' : 'лучевые девиаторы', 280, 292);
}

function thickGripFor() {
  return false;
}

/* ── WRIST ROLLER ──────────────────────────────────────────────────────── */
export function drawRollScene(ctx, env) {
  const { desc, m } = env;
  const { E, W } = STAGE();
  drawForearmBench(ctx, env);
  const isDb = desc.variant === 'db';
  const barX = 486;
  const barTop = 262;
  const barBot = 392;
  const rot = m.u * TAU * 1.35;

  // near forearm (runs to the bar)
  drawLimb(ctx, E.x, E.y, W.x, W.y - 1, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  // far forearm slightly behind/up
  ctx.save();
  ctx.globalAlpha = 0.94;
  drawLimb(ctx, E.x + 4, E.y - 18, W.x + 2, W.y - 24, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  ctx.restore();
  muscleGlow(ctx, lerp(E.x, W.x, 0.55), lerp(E.y, W.y, 0.55) - 5, 128, 28, 0, C.accent, 0.35 + 0.65 * m.glow);

  // hanging weight (moves up with winding)
  const wy = lerp(446, 392, m.u);
  // rope from bar centre down to weight
  drawRope(
    ctx,
    [
      [barX, 332],
      [barX + 4, 372],
      [barX + 2, wy - 24],
    ],
    { lw: 8 },
  );
  if (isDb) {
    drawDumbbell(ctx, barX + 2, wy + 18, 0, { len: 34, plateW: 44, plateT: 16, accent: true });
  } else {
    drawHangingWeight(ctx, barX + 2, wy + 14, 27, { slots: true });
  }

  // roller bar (vertical cylinder slightly in front of hands)
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  const bg = ctx.createLinearGradient(barX - 14, 0, barX + 14, 0);
  bg.addColorStop(0, '#f1f6fb');
  bg.addColorStop(0.3, '#b3c2d6');
  bg.addColorStop(0.65, '#64758d');
  bg.addColorStop(1, '#2a3546');
  rr(ctx, barX - 13, barTop, 26, barBot - barTop, 12);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  rr(ctx, barX - 13, barTop, 26, barBot - barTop, 12);
  ctx.stroke();
  // rubber collars
  for (const yy of [barTop + 6, barBot - 28]) {
    const rg = ctx.createLinearGradient(barX - 15, 0, barX + 15, 0);
    rg.addColorStop(0, '#55627a');
    rg.addColorStop(0.4, '#232c3a');
    rg.addColorStop(1, '#0e131b');
    rr(ctx, barX - 15, yy, 30, 22, 7);
    ctx.fillStyle = rg;
    ctx.fill();
  }
  // rotating tick marks on the sleeve
  ctx.save();
  ctx.beginPath();
  ctx.rect(barX - 12, barTop + 32, 24, barBot - barTop - 62);
  ctx.clip();
  ctx.strokeStyle = 'rgba(20,30,44,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const yy = barTop + 38 + i * 11;
    const w = Math.cos(rot + i * 0.7) * 12;
    ctx.beginPath();
    ctx.moveTo(barX - 12, yy);
    ctx.lineTo(barX + w, yy + 3);
    ctx.stroke();
  }
  ctx.restore();
  // rope coils around the bar
  for (let i = 0; i < 5; i++) {
    const yy = 306 + i * 9;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(barX, yy, 16, 5.5, -0.1, 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = '#d4ad76';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(barX, yy, 16, 5.5, -0.1, 0, Math.PI);
    ctx.stroke();
  }
  // rotation arrows around the bar
  arcArrow(ctx, barX, barTop + 15, 31, -1.15, 1.15, { color: C.accent, lw: 4.5, head: 12 });
  arcArrow(ctx, barX, barBot - 13, 31, Math.PI - 1.15, Math.PI + 1.15, { color: C.accent, lw: 4.5, head: 12 });

  // fists gripping the bar
  const FCn = { x: barX - 4, y: 336 };
  const FCf = { x: barX - 2, y: 306 };
  drawWristBridge(ctx, { x: W.x, y: W.y - 1 }, FCn, 16, 17);
  drawFist(ctx, FCn.x, FCn.y, -0.05, { palm: 'up', thumb: 'wrap' });
  drawWristBridge(ctx, { x: W.x + 2, y: W.y - 24 }, FCf, 15, 16);
  drawFist(ctx, FCf.x, FCf.y, -0.05, { palm: 'up', thumb: 'wrap', scale: 0.94 });

  // upward motion arrow beside the weight
  motionArrow(ctx, barX - 62, 438, barX - 62, 384, { lw: 7, head: 16, color: C.accent });
  // weight direction tag
  callout(ctx, barX - 96, 466, 'груз вверх', { accent: C.accent, size: 10 });

  env.badge = { label: 'ПОВОРОТ РУЧКИ', value: m.u * 360, unit: '°', sub: isDb ? 'ремень + гантель' : 'трос + груз' };
  callout(ctx, 448, 230, isDb ? 'ремень на перекладине + гантель' : 'трос наматывается на ролик', {
    accent: C.cyan,
    size: 10.5,
  });
  callout(ctx, 136, 208, 'вверх-вниз = 1 подход', { accent: C.warn, size: 10.5, dot: true });
  drawMuscleTag(ctx, env, 'сгибатели / разгибатели', 280, 292);
}

/* ── RISING ────────────────────────────────────────────────────────────── */
export function drawRisingScene(ctx, env) {
  const { desc, m } = env;
  const v = desc.variant || 'pin';
  if (v === 'containment' || v === 'containment_iso') return drawContainmentScene(ctx, env);
  const { E } = STAGE();
  const W = { x: 404, y: 338 };
  drawForearmBench(ctx, env);

  // elbow level dashed reference
  ctx.save();
  ctx.strokeStyle = 'rgba(120,210,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(E.x - 30, E.y);
  ctx.lineTo(596, E.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  const lift = m.u;
  const wy = W.y - 22 * lift;
  const Wp = { x: W.x + 4 * lift, y: wy };
  const handAng = -0.08 - rad(30) * lift;
  const dir = { x: Math.cos(handAng), y: Math.sin(handAng) };
  const FC = { x: Wp.x + dir.x * 30, y: Wp.y + dir.y * 30 };
  const foreAng = Math.atan2(Wp.y - E.y, Wp.x - E.x);

  // start-position ghost of the hand
  ctx.save();
  ctx.strokeStyle = 'rgba(150,200,255,0.28)';
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(404 + 30, 340 - 4, 24, 0, TAU);
  ctx.stroke();
  ctx.restore();

  const isIso = desc.motionKind === 'iso' || v === 'lock_iso';
  const isBand = isIso || v === 'iso' || v === 'lock_iso';
  const pulley = { x: 598, y: 450 };

  // resistance behind hand
  if (isBand) {
    drawShoeAnchor(ctx, 322, 482, 'foot');
    drawBand(
      ctx,
      [
        [FC.x, FC.y + 16],
        [lerp(FC.x, 344, 0.45) + 12, lerp(FC.y, 480, 0.5) + 12],
        [344, 480],
      ],
      { glow: 0.5 + 0.5 * m.glow, lw: 11 },
    );
  } else if (v === 'kb') {
    // kettlebell hanging below fingers (drawn before hand)
    drawKettlebell(ctx, FC.x + 2, FC.y + 22, 0.04, { r: 36, label: 'KB' });
  } else if (v === 'db') {
    // dumbbell hung by its top head
    drawDumbbell(ctx, FC.x + 8, FC.y + 40, 0.02, { len: 46, plateW: 46, plateT: 17 });
  } else if (v === 'rope') {
    drawRopeLoopAt(ctx, FC, handAng, 25, 8);
  } else {
    // vertical pin / handle
    drawPinHandle(ctx, FC.x + 2, FC.y - 4, 84, {});
    if (v === 'pin') {
      // strap loop around the pin + cable
      drawStrap(
        ctx,
        [
          [FC.x - 12, FC.y - 34],
          [FC.x + 20, FC.y - 22],
          [FC.x + 20, FC.y + 22],
          [FC.x - 12, FC.y + 36],
        ],
        { lw: 9 },
      );
    }
  }
  if (!isBand && v !== 'kb' && v !== 'db') {
    drawPulleyRig(ctx, pulley.x, pulley.y, 15, { anchor: 'bottom' });
    const sp = v === 'rope' ? { x: FC.x + 8, y: FC.y + 26 } : { x: FC.x + 4, y: FC.y + 40 };
    drawCable(
      ctx,
      [
        [sp.x, sp.y],
        [lerp(sp.x, pulley.x, 0.5), lerp(sp.y, pulley.y, 0.5) + 16],
        [pulley.x - 7, pulley.y - 10],
      ],
      { glow: 0.3 + 0.6 * m.glow, glowColor: C.accent, lw: 4.2 },
    );
  }

  // forearm
  drawLimb(ctx, E.x, E.y, Wp.x, Wp.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  muscleGlow(ctx, lerp(E.x, Wp.x, 0.56), lerp(E.y, Wp.y, 0.56) - 4, 128, 27, foreAng, C.cyan, 0.35 + 0.65 * m.glow);

  // hand
  drawWristBridge(ctx, Wp, FC);
  drawFist(ctx, FC.x, FC.y, handAng, {
    palm: v === 'pin' || v === 'db' || v === 'kb' ? 'up' : 'neutral',
    thumb: v === 'pin' ? 'wrap' : 'up',
  });
  if (v === 'rope') drawRopeLoopAt(ctx, FC, handAng, 26, 8, true);

  jointMarker(ctx, Wp.x, Wp.y, C.cyan, 4);
  const riseDeg = lerp(4, 36, m.u);
  drawAngleArc(ctx, Wp.x, Wp.y, 60, foreAng, handAng, `${Math.round(riseDeg)}°`, {
    color: C.cyan,
    labelOff: 22,
    size: 13,
  });
  env.badge = { label: desc.angleLabel || 'ПОДЪЁМ КИСТИ', value: riseDeg, unit: '°', sub: 'rising · выше локтя' };

  // up arrow + elbow line label
  motionArrow(ctx, FC.x + 64, FC.y + 34, FC.x + 64, FC.y - 20, { lw: 7, head: 16, color: C.accent });
  callout(ctx, 512, E.y + 22, 'уровень локтя', { accent: C.cyan, size: 10, align: 'center' });
  if (v === 'pin') callout(ctx, 446, 232, 'вертикальная ручка + ремень', { accent: C.cyan, size: 10.5 });
  if (v === 'db') callout(ctx, 446, 232, 'гантель за головку · пальцы', { accent: C.cyan, size: 10.5 });
  if (v === 'rope') callout(ctx, 446, 232, 'трос в петле за пальцы', { accent: C.cyan, size: 10.5 });
  if (v === 'kb') callout(ctx, 446, 232, 'гиря: хват 1-й фалангой', { accent: C.cyan, size: 10.5 });
  if (isBand) {
    callout(ctx, 128, 208, desc.tag || 'изометрия · удержание', { accent: C.warn, size: 10.5, dot: true });
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = rgba(C.warn, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(Wp.x, Wp.y, 24 + 5 * (0.5 + 0.5 * Math.sin(env.t * TAU * 4)), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  drawMuscleTag(ctx, env, 'rising · разгибатели пальцев', 276, 290);
}

export function drawPinHandle(ctx, x, y, len, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(opts.rot || 0);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;
  const g = ctx.createLinearGradient(-13, 0, 13, 0);
  g.addColorStop(0, '#f1f6fb');
  g.addColorStop(0.3, '#b6c4d7');
  g.addColorStop(0.65, '#64758d');
  g.addColorStop(1, '#283344');
  rr(ctx, -12, -len / 2, 24, len, 10);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  rr(ctx, -12, -len / 2, 24, len, 10);
  ctx.stroke();
  // knurl bands
  ctx.strokeStyle = 'rgba(20,30,44,0.4)';
  ctx.lineWidth = 1.2;
  for (const yy of [-len * 0.3, -len * 0.2, len * 0.2, len * 0.3]) {
    ctx.beginPath();
    ctx.moveTo(-10, yy);
    ctx.lineTo(10, yy + 2);
    ctx.stroke();
  }
  // caps
  ctx.fillStyle = rgba(C.accent, 0.9);
  rr(ctx, -13, -len / 2 - 4, 26, 8, 4);
  ctx.fill();
  rr(ctx, -13, len / 2 - 4, 26, 8, 4);
  ctx.fill();
  ctx.restore();
}

function drawRopeLoopAt(ctx, FC, handAng, r, lw, over = false) {
  if (!over) return;
  const px = -Math.sin(handAng);
  const py = Math.cos(handAng);
  const dx = Math.cos(handAng);
  const dy = Math.sin(handAng);
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const a = 0.3 + (i / 14) * (TAU - 0.6);
    pts.push([FC.x + px * Math.cos(a) * r + dx * Math.sin(a) * 9, FC.y + py * Math.cos(a) * r + dy * Math.sin(a) * 9]);
  }
  drawRope(ctx, pts, { lw });
}

/* finger containment: band tries to splay fingers, athlete keeps them closed */
function drawContainmentScene(ctx, env) {
  const { desc, m } = env;
  const { E } = STAGE();
  const W = { x: 318, y: 336 };
  drawForearmBench(ctx, env);
  const isIso = desc.motionKind === 'iso';
  // forearm to W (shorter)
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, 18, { bulge: 2 });
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const handAng = foreAng + 0.02;
  // spread kept small (contained); tiny pulse
  const spread = 0.16 + 0.05 * Math.sin(env.t * TAU * (isIso ? 3 : 1.5)) * (0.4 + 0.6 * m.strain);
  const curl = 0.2;
  const dir = { x: Math.cos(handAng), y: Math.sin(handAng) };

  // band loop around fingertips (drawn behind/around hand)
  const tipX = W.x + dir.x * 88;
  const tipY = W.y + dir.y * 88;
  const bandMid = { x: lerp(tipX, 344, 0.3), y: lerp(tipY, 482, 0.55) + 6 };
  drawBand(
    ctx,
    [
      [tipX + 6, tipY + 30],
      [tipX + 26, tipY + 36],
      [tipX + 40, tipY + 8],
      [tipX + 26, tipY - 28],
    ],
    { lw: 9, glow: 0.4 + 0.5 * m.glow },
  );
  drawBand(ctx, [[tipX + 26, tipY + 30], bandMid, [344, 480]], { lw: 10, glow: 0.5 + 0.5 * m.glow });
  drawShoeAnchor(ctx, 322, 482, 'foot');

  // fingers (drawn behind palm via open hand), highlight finger extensors
  muscleGlow(ctx, lerp(E.x, W.x, 0.56), lerp(E.y, W.y, 0.56) - 5, 120, 26, foreAng, C.cyan, 0.35 + 0.65 * m.glow);
  drawOpenHand(ctx, W.x, W.y, handAng, { thumb: 0.2, thumbCurl: 0.25, spread, curl, scale: 1.04, palmUp: true });
  // inward containment arrows over finger tips (pressing fingers together)
  const now = performanceSafeNow();
  drawSplitArrows(ctx, tipX + 44, tipY - 14, -1);
  drawSplitArrows(ctx, tipX + 44, tipY + 14, 1);
  // elbow level line
  ctx.save();
  ctx.strokeStyle = 'rgba(120,210,255,0.5)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(E.x - 30, E.y);
  ctx.lineTo(596, E.y);
  ctx.stroke();
  ctx.restore();
  jointMarker(ctx, W.x, W.y, C.cyan, 4);
  const spreadDeg = lerp(5, 14, spread) + (isIso ? 0 : 2 * m.u);
  drawAngleArc(ctx, W.x, W.y, 54, foreAng, handAng - rad(spreadDeg * 0.3), `${Math.round(spreadDeg)}°`, {
    color: C.cyan,
    labelOff: 22,
    size: 13,
  });
  env.badge = {
    label: desc.angleLabel || 'РАСКРЫТИЕ ПАЛЬЦЕВ',
    value: spreadDeg,
    unit: '°',
    sub: 'containment · удержание',
  };
  motionArrow(ctx, 486, 420, 486, 356, { lw: 7, head: 16, color: C.band, colorEnd: '#c9ffe8' });
  callout(ctx, 448, 224, 'containment · пальцы вместе', { accent: C.band, size: 10.5 });
  callout(ctx, 128, 208, isIso ? 'изометрия · 15–25 с' : 'резина раскрывает пальцы', {
    accent: C.warn,
    size: 10.5,
    dot: true,
  });
  callout(ctx, 512, E.y + 22, 'уровень локтя', { accent: C.cyan, size: 10 });
  drawMuscleTag(ctx, env, 'пальцы против резины', 272, 290);
}

function performanceSafeNow() {
  return 0;
}

function drawSplitArrows(ctx, x, y, dir) {
  ctx.save();
  ctx.strokeStyle = rgba(C.warn, 0.9);
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 12 * dir, y - 6);
  ctx.lineTo(x + 4 * dir, y);
  ctx.lineTo(x - 12 * dir, y + 6);
  ctx.stroke();
  ctx.restore();
}

SCENES.wristExt = drawWristExtScene;
SCENES.wristDev = drawWristDevScene;
SCENES.roll = drawRollScene;
SCENES.rising = drawRisingScene;

/* ── ROTATION (pronation / supination / pron-sup / hook drag) ───────────── */
export function drawRotationScene(ctx, env) {
  const { ex, desc, m } = env;
  const v = desc.variant || 'cable';
  if (v === 'kb_iso') return drawKbBottomUp(ctx, env);
  if (v === 'clubs') return drawClubsScene(ctx, env);
  if (v === 'sledge_iso') return drawSledgeChokeScene(ctx, env);
  if (v === 'lever_iso') return drawLeverTopScene(ctx, env);
  const dirMode = desc.dir || 'pron';
  const rng = desc.range || [0, 78];
  const isDrag = v === 'cable_drag' || (dirMode === 'sup' && (v === 'cable' || v === 'band_drag'));

  // kinematic rotation angle (degrees, -90 up/supinated … +90 down/pronated)
  let thetaDeg;
  let mag; // displayed value
  if (dirMode === 'sup') {
    mag = lerp(rng[0], rng[1], m.u);
    thetaDeg = 64 - (mag + 6) * 1.7;
  } else if (dirMode === 'alt') {
    mag = lerp(rng[0], rng[1], m.u);
    thetaDeg = mag;
  } else {
    mag = lerp(rng[0], rng[1], m.u);
    thetaDeg = -64 + (mag + 6) * 1.7;
  }
  const theta = rad(thetaDeg);

  // stage
  drawForearmBench(ctx, env);
  const drag = isDrag ? 13 * m.u : 0;
  const E = { x: 214 - drag, y: 336 + drag * 0.25 };
  const W = { x: 410 - drag * 1.1, y: 330 + drag * 0.25 };
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const FC = { x: W.x + 31, y: W.y - 1 };
  const cx = FC.x + 4;
  const cy = FC.y;
  const rx = 22;
  const ry = 66;
  const P = { x: cx + Math.cos(theta) * rx, y: cy + Math.sin(theta) * ry };

  // forearm
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  // pronator / supinator highlight near proximal forearm
  muscleGlow(
    ctx,
    lerp(E.x, W.x, 0.32),
    lerp(E.y, W.y, 0.32) - 4,
    104,
    27,
    foreAng,
    dirMode === 'sup' ? C.violet : C.accent,
    0.35 + 0.65 * m.glow,
  );

  // orbit guide (dashed ellipse around the forearm axis / hand)
  ctx.save();
  ctx.strokeStyle = 'rgba(150,195,255,0.24)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // progress arc along the orbit from start angle to current angle
  const th0 =
    dirMode === 'alt' ? rad(rng[0]) : dirMode === 'sup' ? rad(64 - (rng[0] + 6) * 1.7) : rad(-64 + (rng[0] + 6) * 1.7);
  const accent = dirMode === 'sup' ? C.violet : dirMode === 'alt' ? C.cyan : C.accent;
  if (Math.abs(theta - th0) > 0.03) {
    ctx.save();
    ctx.strokeStyle = rgba(accent, 0.9);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.shadowColor = rgba(accent, 0.7);
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, th0, theta, theta < th0);
    ctx.stroke();
    ctx.restore();
  }
  // orbiting marker at P (direction orb)
  glow(ctx, P.x, P.y, 34, 34, accent, 0.5 + 0.3 * m.glow);
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(P.x, P.y, 5.2, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(P.x, P.y, 8.4, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // ── cable / band / machine rigs (behind implement) ──
  const pulleyPos = { x: 598, y: 446 };
  if (v === 'band' || v === 'band_drag' || v === 'band_iso' || v === 'band_alt') {
    drawAnchor(ctx, 572, 470, { scale: 1.1 });
    drawBand(
      ctx,
      [
        [P.x, P.y + 2],
        [lerp(P.x, 572, 0.45) + 16, lerp(P.y, 468, 0.5) + 22],
        [572, 466],
      ],
      { glow: 0.45 + 0.5 * m.glow, lw: 11 },
    );
  } else if (v === 'machine') {
    drawMachinePillar(ctx, 568, 184, 34, 290, {});
    const st = drawWeightStack(ctx, 540, 256, 54, 186, { lift: 12 * m.u, plates: 8 });
    drawPulley(ctx, 528, 322, 13, {});
    drawCable(
      ctx,
      [
        [P.x, P.y],
        [P.x + 44, P.y + 10],
        [528, 334],
        [st.cx, st.topY + 4],
      ],
      { lw: 4.2, glow: 0.3 + 0.4 * m.glow, glowColor: accent },
    );
  } else if (v === 'strap' || v === 'strap_cable') {
    drawPulleyRig(ctx, pulleyPos.x, pulleyPos.y, 15, { anchor: 'bottom' });
    drawCable(
      ctx,
      [
        [P.x + 6, P.y + 6],
        [lerp(P.x, pulleyPos.x, 0.5), lerp(P.y, pulleyPos.y, 0.5) + 20],
        [pulleyPos.x - 7, pulleyPos.y - 10],
      ],
      { glow: 0.3 + 0.5 * m.glow, glowColor: accent, lw: 4.2 },
    );
  } else if (v === 'cable' || v === 'cable_drag') {
    drawPulleyRig(ctx, pulleyPos.x, pulleyPos.y, 15, { anchor: 'bottom' });
    drawCable(
      ctx,
      [
        [P.x + 6, P.y + 8],
        [lerp(P.x, pulleyPos.x, 0.5), lerp(P.y, pulleyPos.y, 0.5) + 20],
        [pulleyPos.x - 7, pulleyPos.y - 10],
      ],
      { glow: 0.3 + 0.55 * m.glow, glowColor: accent, lw: 4.4 },
    );
  }

  // ── implement / attachment (behind the fist) ──
  const shaftAng = Math.atan2(P.y - FC.y, P.x - FC.x);
  const shaftLen = Math.hypot(P.x - FC.x, P.y - FC.y);
  if (v === 'sledge') {
    drawSledge(ctx, FC.x, FC.y, shaftAng, shaftLen, { headScale: 0.95 });
  } else if (v === 'db') {
    // shaft from fist to grasped head; free body drawn after the fist
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(FC.x, FC.y);
    ctx.lineTo(P.x, P.y);
    ctx.stroke();
    ctx.strokeStyle = '#b7c5d7';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(FC.x, FC.y);
    ctx.lineTo(P.x, P.y);
    ctx.stroke();
    ctx.restore();
    drawMiniHead(ctx, P.x, P.y, 19, accent);
  } else if (
    v === 'strap' ||
    v === 'strap_cable' ||
    v === 'band' ||
    v === 'band_drag' ||
    v === 'band_iso' ||
    v === 'band_alt'
  ) {
    // handle / wrist loop at P
    ctx.save();
    ctx.translate(P.x, P.y);
    ctx.rotate(shaftAng + Math.PI / 2);
    rr(ctx, -22, -7, 44, 14, 7);
    ctx.fillStyle = steelGradV(ctx, 0, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,10,16,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#1b2432';
    rr(ctx, -7, -9, 14, 18, 5);
    ctx.fill();
    ctx.restore();
    // strap loop from the handle back to the hand
    drawStrap(
      ctx,
      [
        [P.x, P.y],
        [lerp(P.x, FC.x, 0.5), lerp(P.y, FC.y, 0.5) + 8],
        [FC.x, FC.y],
      ],
      { lw: 10 },
    );
  } else if (v === 'machine' || v === 'cable' || v === 'cable_drag') {
    // cable handle (bar / D-handle) in hand, oriented tangential to orbit
    ctx.save();
    ctx.translate(P.x, P.y);
    ctx.rotate(shaftAng + Math.PI / 2);
    rr(ctx, -20, -7, 40, 14, 7);
    ctx.fillStyle = steelGradV(ctx, 0, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,10,16,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#1b2432';
    rr(ctx, -7, -9, 14, 18, 5);
    ctx.fill();
    ctx.restore();
    // short connector from fist to P
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(FC.x, FC.y);
    ctx.lineTo(P.x, P.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(200,220,245,0.55)';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(FC.x, FC.y);
    ctx.lineTo(P.x, P.y);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(FC.x, FC.y);
    ctx.lineTo(P.x, P.y);
    ctx.stroke();
    ctx.restore();
  }

  // wrist bridge + fist
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, foreAng - 0.05, { palm: dirMode === 'sup' ? 'up' : 'down', thumb: 'wrap' });

  if (v === 'db') {
    // free hanging body below the grasped head
    const hx = P.x;
    const hy = P.y;
    const sway = Math.sin(theta) * 10;
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + sway * 0.4, hy + 44);
    ctx.stroke();
    ctx.strokeStyle = '#aebdd0';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + sway * 0.4, hy + 44);
    ctx.stroke();
    ctx.restore();
    drawMiniHead(ctx, hx + sway * 0.4, hy + 48, 21, accent);
  }

  // supination / pronation markers at orbit poles
  ctx.save();
  ctx.font = f(700, 9.6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const topA = dirMode === 'sup' ? 0.9 : 0.45;
  const botA = dirMode === 'sup' ? 0.45 : 0.9;
  ctx.fillStyle = rgba(C.violet, topA);
  ctx.fillText('супинация ↑', cx, cy - ry - 16);
  ctx.fillStyle = rgba(C.accent, botA);
  ctx.fillText('пронация ↓', cx, cy + ry + 15);
  ctx.restore();

  // value tag near P
  valueTag(
    ctx,
    clamp(P.x + 48, 30, W - 30),
    clamp(P.y - 22, 128, 492),
    `${mag < 0 ? '−' : ''}${Math.abs(Math.round(mag))}°`,
    { accent, size: 13 },
  );

  // drag arrow for supination drag variants
  if (isDrag) {
    motionArrow(ctx, 340, 466, 286, 466, { lw: 6.5, head: 15, color: C.violet, colorEnd: '#e6dcff' });
    callout(ctx, 414, 466, 'drag: локоть к бедру', { accent: C.violet, size: 10 });
  }
  // iso pulse
  if (desc.motionKind === 'iso') {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = rgba(C.warn, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W.x, W.y, 24 + 5 * (0.5 + 0.5 * Math.sin(env.t * TAU * 4)), 0, TAU);
    ctx.stroke();
    ctx.restore();
    callout(ctx, 132, 208, desc.tag || 'изометрия · удержание', { accent: C.warn, size: 10.5, dot: true });
  } else if (desc.tag) {
    const txt = desc.tag.length > 36 ? desc.tag.slice(0, 35) + '…' : desc.tag;
    callout(ctx, 446, 230, txt, { accent: C.cyan, size: 10.5 });
  }
  if (dirMode === 'alt') {
    arcArrow(ctx, cx, cy, ry + 18, Math.PI * 0.5 - 0.5, Math.PI * 0.5 + 0.5, { color: C.cyan, lw: 4, head: 11 });
    arcArrow(ctx, cx, cy, ry + 18, -Math.PI * 0.5 - 0.5, -Math.PI * 0.5 + 0.5, { color: C.cyan, lw: 4, head: 11 });
  }

  env.badge = {
    label: desc.angleLabel || 'РОТАЦИЯ',
    value: mag,
    unit: '°',
    sub: dirMode === 'sup' ? 'супинация' : dirMode === 'alt' ? 'pron ↔ sup' : 'пронация',
  };
  drawMuscleTag(
    ctx,
    env,
    dirMode === 'sup' ? 'супинаторы' : dirMode === 'alt' ? 'пронаторы / супинаторы' : 'пронаторы',
    262,
    290,
  );
}

/** Small circular weight head (dumbbell head / knob). */
function drawMiniHead(ctx, x, y, r, accent = C.accent) {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, '#e9eff7');
  g.addColorStop(0.35, '#93a4bb');
  g.addColorStop(0.75, '#3f4d63');
  g.addColorStop(1, '#1b2432');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(5,9,15,0.85)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(235,244,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.74, -2.6, -1.3);
  ctx.stroke();
  ctx.fillStyle = rgba(accent, 0.9);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.24, 0, TAU);
  ctx.fill();
}

/* Indian clubs: full circle wrist rotation */
function drawClubsScene(ctx, env) {
  const { desc, m } = env;
  // body
  drawStandingBody(ctx, 190, 300, {});
  const S = { x: 200, y: 304 };
  const E = { x: 236, y: 392 };
  const W = { x: 356, y: 292 };
  drawLimb(ctx, S.x, S.y, E.x, E.y, 26, 23, { bulge: 5 });
  drawSleeveOnUpperArm(ctx, S, E, 0.34);
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const FC = { x: W.x + Math.cos(foreAng) * 28, y: W.y + Math.sin(foreAng) * 28 };
  muscleGlow(ctx, lerp(E.x, W.x, 0.42), lerp(E.y, W.y, 0.42) - 3, 112, 27, foreAng, C.accent, 0.45 + 0.55 * m.glow);

  const phi = -Math.PI / 2 + env.t * TAU; // full circle per loop (start=end)
  const R = 92;
  // orbit guide
  ctx.save();
  ctx.strokeStyle = 'rgba(150,195,255,0.25)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(FC.x, FC.y, R, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  arcArrow(ctx, FC.x, FC.y, R + 16, phi - 0.9, phi - 0.2, { color: C.accent, lw: 4, head: 12 });
  glow(ctx, FC.x + Math.cos(phi) * R, FC.y + Math.sin(phi) * R, 36, 36, C.accent, 0.35);

  // ghost club opposite phase
  ctx.save();
  ctx.globalAlpha = 0.22;
  drawClub(ctx, FC.x, FC.y, phi + Math.PI, R, {});
  ctx.restore();
  drawClub(ctx, FC.x, FC.y, phi, R, {});
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, phi + Math.PI, { palm: 'neutral', thumb: 'up' });

  env.badge = { label: 'ВРАЩЕНИЕ', value: (env.t * 360) % 360, unit: '°', sub: 'pron ↔ sup' };
  callout(ctx, 446, 230, 'булавы 5 lb · high-rep', { accent: C.cyan, size: 10.5 });
  callout(ctx, 128, 208, 'круговое вращение кистью', { accent: C.warn, size: 10.5, dot: true });
  drawMuscleTag(ctx, env, 'пронаторы / супинаторы', 274, 420);
}

/* Sledgehammer choke hold (horizontal hold at arm table) */
function drawSledgeChokeScene(ctx, env) {
  const { desc, m } = env;
  drawForearmBench(ctx, env);
  const { E, W } = STAGE();
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const sway = Math.sin(env.t * TAU * 5) * 0.012;
  const FC = { x: W.x + 30, y: W.y - 2 };
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  muscleGlow(ctx, lerp(E.x, W.x, 0.34), lerp(E.y, W.y, 0.34) - 4, 106, 27, foreAng, C.accent, 0.55 + 0.45 * m.glow);
  // sledge horizontal (choke grip near the end)
  drawSledge(ctx, FC.x - 10, FC.y + 2, -0.05 + sway, 148, { headScale: 1 });
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, foreAng + 0.02, { palm: 'down', thumb: 'wrap' });
  // rotational strain arrows (hold horizontal)
  arcArrow(ctx, FC.x + 8, FC.y, 58, -0.55 + sway * 6, 0.25 + sway * 6, { color: C.accent, lw: 4.5, head: 12 });
  arcArrow(ctx, FC.x + 8, FC.y, 58, Math.PI - 0.25 + sway * 6, Math.PI + 0.55 + sway * 6, {
    color: C.accent,
    lw: 4.5,
    head: 12,
  });
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = rgba(C.warn, 0.6);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W.x, W.y, 24 + 5 * (0.5 + 0.5 * Math.sin(env.t * TAU * 4)), 0, TAU);
  ctx.stroke();
  ctx.restore();
  const val = 58 + 2 * Math.sin(env.t * TAU * 5);
  env.badge = { label: 'ПРОНАЦИЯ', value: val, unit: '°', sub: 'choke hold' };
  callout(ctx, 446, 230, 'sledge choke · удержание горизонта', { accent: C.warn, size: 10.5, dot: true });
  drawMuscleTag(ctx, env, 'пронаторы', 268, 290);
}

/* Levertop static hold */
function drawLeverTopScene(ctx, env) {
  const { m } = env;
  drawForearmBench(ctx, env);
  const { E, W } = STAGE();
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  const sway = Math.sin(env.t * TAU * 5) * 0.016;
  const FC = { x: W.x + 30, y: W.y - 2 };
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 2 });
  muscleGlow(ctx, lerp(E.x, W.x, 0.34), lerp(E.y, W.y, 0.34) - 4, 106, 27, foreAng, C.accent, 0.55 + 0.45 * m.glow);
  // horizontal steel lever with weight at the far end
  const ang = 0.03 + sway;
  const x1 = FC.x - 12 + Math.cos(ang) * 150;
  const y1 = FC.y + 2 + Math.sin(ang) * 150;
  drawLimb(ctx, FC.x - 12, FC.y + 2, x1, y1, 7, 6, {});
  // recolor lever as steel
  ctx.save();
  ctx.strokeStyle = steelGradV(ctx, 0, 14);
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(FC.x - 10, FC.y + 2);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(FC.x - 8, FC.y - 1.6);
  ctx.lineTo(x1 - 1, y1 - 3.6);
  ctx.stroke();
  ctx.restore();
  // end knob
  drawMiniHead(ctx, x1, y1, 20, C.accent);
  // grip sleeve
  ctx.save();
  ctx.translate(FC.x + 6, FC.y + 2);
  rr(ctx, -20, -10, 40, 20, 8);
  ctx.fillStyle = '#1c2533';
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,190,230,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, foreAng, { palm: 'down', thumb: 'wrap' });
  // wobble arcs
  arcArrow(ctx, FC.x + 6, FC.y, 60, -0.35 + sway * 5, 0.3 + sway * 5, { color: C.accent, lw: 4.5, head: 12 });
  arcArrow(ctx, FC.x + 6, FC.y, 60, Math.PI - 0.3 + sway * 5, Math.PI + 0.35 + sway * 5, {
    color: C.accent,
    lw: 4.5,
    head: 12,
  });
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = rgba(C.warn, 0.6);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W.x, W.y, 24 + 5 * (0.5 + 0.5 * Math.sin(env.t * TAU * 4)), 0, TAU);
  ctx.stroke();
  ctx.restore();
  const val = 58 + 2 * Math.sin(env.t * TAU * 5);
  env.badge = { label: 'ПРОНАЦИЯ', value: val, unit: '°', sub: 'static hold' };
  callout(ctx, 446, 230, 'levertop · удержание горизонта', { accent: C.warn, size: 10.5, dot: true });
  drawMuscleTag(ctx, env, 'пронаторы / супинаторы', 268, 290);
}

SCENES.rotation = drawRotationScene;

/* ── CURLS (hammer / reverse / bicep / preacher / spider / machine) ─────── */
function drawInclineBenchBody(ctx, cfg) {
  // cfg: { hip:{x,y}, shoulder:{x,y}, padSide: -1 back | +1 chest, headOff }
  const { hip, shoulder, padSide } = cfg;
  const ang = Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x);
  const L = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
  // bench pad (in rotated local frame)
  ctx.save();
  ctx.translate(hip.x, hip.y);
  ctx.rotate(ang);
  const padY = padSide < 0 ? -70 : 38;
  // frame legs
  ctx.fillStyle = '#0d1727';
  rr(ctx, 20, padY + 40, 22, 86, 6);
  ctx.fill();
  rr(ctx, L - 46, padY + 40, 22, 86, 6);
  ctx.fill();
  const fg = ctx.createLinearGradient(0, padY + 34, 0, padY + 54);
  fg.addColorStop(0, '#20324c');
  fg.addColorStop(1, '#0d1727');
  rr(ctx, -4, padY + 34, L + 30, 18, 7);
  ctx.fillStyle = fg;
  ctx.fill();
  drawPad(ctx, -24, padY, L + 46, 42, 14, { shadowBlur: 14, shadowY: 6 });
  ctx.restore();

  // torso (jersey) using a capsule
  ctx.save();
  limbPath(ctx, hip.x, hip.y, shoulder.x, shoulder.y, 45, 43, 6);
  const g = ctx.createLinearGradient(hip.x - 30, hip.y - 30, shoulder.x + 40, shoulder.y + 60);
  g.addColorStop(0, '#3b5d8f');
  g.addColorStop(0.4, '#294772');
  g.addColorStop(0.78, '#1a3054');
  g.addColorStop(1, '#0f1d35');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(6,12,22,0.8)';
  ctx.stroke();
  ctx.restore();
  // accent stripe along torso
  const nx = Math.cos(ang + Math.PI / 2);
  const ny = Math.sin(ang + Math.PI / 2);
  ctx.save();
  ctx.strokeStyle = rgba(C.accent, 0.85);
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hip.x - nx * 26 * -padSide, hip.y - ny * 26 * -padSide);
  ctx.lineTo(shoulder.x - nx * 24 * -padSide, shoulder.y - ny * 24 * -padSide);
  ctx.stroke();
  ctx.restore();
  // thigh stub
  drawLimb(ctx, hip.x, hip.y, hip.x - 44, hip.y + 96, 30, 23, { bulge: 3 });
  // head
  const hx = shoulder.x + Math.cos(ang) * 34 + (cfg.headDx || 0);
  const hy = shoulder.y + Math.sin(ang) * 34 + (cfg.headDy || 0);
  drawHead(ctx, hx, hy, 25, {});
  return { ang, L };
}

export function drawCurlScene(ctx, env) {
  const { ex, desc, m } = env;
  const v = desc.variant || 'standing';
  const gripType = desc.gripType || 'supinated';
  const maxFlex =
    desc.maxDeg ||
    (gripType === 'hammer' ? 126 : v === 'spider' ? 116 : v === 'preacher' ? 122 : gripType === 'pronated' ? 122 : 128);
  const startFlex = v === 'preacher' ? 24 : v === 'incline' ? 4 : v === 'spider' ? 8 : 8;

  // motion: default uses env.m; zottman uses custom pronation schedule
  let u = m.u;
  let zPron = 0; // 0 supinated … 1 pronated
  if (desc.customMotion === 'zottman') {
    const t = env.t;
    if (t < 0.08) {
      u = 0;
      zPron = 0;
    } else if (t < 0.5) {
      u = easeInOutCubic((t - 0.08) / 0.42);
      zPron = 0;
    } else if (t < 0.58) {
      u = 1;
      zPron = easeInOutCubic((t - 0.5) / 0.08);
    } else if (t < 0.72) {
      u = 1;
      zPron = 1;
    } else if (t < 0.9) {
      u = 1 - easeInOutCubic((t - 0.72) / 0.18);
      zPron = 1;
    } else if (t < 0.97) {
      u = 0;
      zPron = 1 - easeInOutCubic((t - 0.9) / 0.07);
    } else {
      u = 0;
      zPron = 0;
    }
  }
  const flex = lerp(startFlex, maxFlex, u);

  // geometry per variant
  let S,
    E,
    ua,
    Lf,
    bodyKind = v;
  if (v === 'incline') {
    drawInclineBenchBody(ctx, {
      hip: { x: 162, y: 376 },
      shoulder: { x: 300, y: 250 },
      padSide: -1,
      headDx: 10,
      headDy: -34,
    });
    S = { x: 314, y: 258 };
    E = { x: 324, y: 382 };
    Lf = 142;
  } else if (v === 'spider') {
    drawInclineBenchBody(ctx, {
      hip: { x: 152, y: 390 },
      shoulder: { x: 286, y: 262 },
      padSide: 1,
      headDx: 22,
      headDy: -34,
    });
    S = { x: 290, y: 266 };
    E = { x: 294, y: 388 };
    Lf = 140;
  } else if (v === 'preacher') {
    drawStandingBody(ctx, 186, 268, {});
    S = { x: 228, y: 276 };
    E = { x: 330, y: 374 };
    Lf = 138;
    // scott pad under the upper arm
    ua = Math.atan2(E.y - S.y, E.x - S.x);
    ctx.save();
    ctx.translate(S.x, S.y);
    ctx.rotate(ua);
    ctx.fillStyle = '#0d1727';
    rr(ctx, 24, 74, 26, 92, 7);
    ctx.fill();
    rr(ctx, 128, 74, 26, 92, 7);
    ctx.fill();
    const fg = ctx.createLinearGradient(0, 64, 0, 86);
    fg.addColorStop(0, '#20324c');
    fg.addColorStop(1, '#0d1727');
    rr(ctx, 6, 64, 166, 18, 7);
    ctx.fillStyle = fg;
    ctx.fill();
    drawPad(ctx, -8, 24, 186, 44, 15, { shadowBlur: 14, shadowY: 6 });
    ctx.restore();
  } else if (v === 'machine') {
    drawStandingBody(ctx, 168, 272, {});
    // elbow pad + machine frame
    drawPad(ctx, 198, 390, 128, 24, 10, {});
    drawMachinePillar(ctx, 568, 178, 34, 296, {});
    S = { x: 192, y: 276 };
    E = { x: 246, y: 380 };
    Lf = 140;
  } else {
    drawStandingBody(ctx, 190, 264, {});
    S = { x: 199, y: 268 };
    E = { x: 208, y: 388 };
    Lf = 146;
  }
  ua = Math.atan2(E.y - S.y, E.x - S.x);
  const foreAng = ua - rad(flex);
  const dir = { x: Math.cos(foreAng), y: Math.sin(foreAng) };
  const W = { x: E.x + dir.x * Lf, y: E.y + dir.y * Lf };
  const FC = { x: W.x + dir.x * 29, y: W.y + dir.y * 29 };
  const handAng = foreAng;

  // palm cue for hands
  let palm = 'up';
  let thumb = 'wrap';
  if (gripType === 'hammer') {
    palm = 'neutral';
    thumb = 'up';
  } else if (gripType === 'pronated') {
    palm = 'down';
    thumb = 'wrap';
  } else if (gripType === 'zottman') {
    palm = zPron > 0.5 ? 'down' : 'up';
    thumb = zPron > 0.5 ? 'wrap' : 'wrap';
  }

  // resistance rigs that sit behind the arm
  let bandCurve = null;
  let pulleyPos = null;
  let machineStack = null;
  if (v === 'machine') {
    machineStack = { x: 542, y: 250, w: 54, h: 184 };
  } else if (ex.equipment === 'band') {
    drawShoeAnchor(ctx, 246, 484, 'foot');
    bandCurve = [
      [FC.x, FC.y + 12],
      [lerp(FC.x, 246, 0.5) + 16, lerp(FC.y, 480, 0.55) + 10 + 4 * u],
      [250, 478],
    ];
  } else if (
    gripType !== 'pronated' &&
    desc.equipKind !== 'strap' &&
    desc.equipKind !== 'dumbbell' &&
    desc.equipKind !== 'barbell' &&
    desc.equipKind !== 'kettlebell'
  ) {
    pulleyPos = { x: 566, y: 448 };
  }
  if (pulleyPos) {
    drawPulleyRig(ctx, pulleyPos.x, pulleyPos.y, 15, { anchor: 'bottom' });
    drawCable(
      ctx,
      [
        [FC.x + dir.x * 10, FC.y + dir.y * 10 + 6],
        [lerp(FC.x, pulleyPos.x, 0.55), lerp(FC.y, pulleyPos.y, 0.55) + 18],
        [pulleyPos.x - 7, pulleyPos.y - 10],
      ],
      {
        glow: 0.3 + 0.55 * m.glow,
        glowColor: C.accent,
        lw: 4.4,
      },
    );
  }
  if (bandCurve && !(v === 'preacher')) drawBand(ctx, bandCurve, { glow: 0.5 + 0.5 * m.glow, lw: 11 });
  if (machineStack) {
    const st = drawWeightStack(ctx, machineStack.x, machineStack.y, machineStack.w, machineStack.h, {
      lift: 14 * u,
      plates: 8,
    });
    drawPulley(ctx, 528, 322, 13, {});
    drawCable(
      ctx,
      [
        [FC.x + dir.x * 8, FC.y + dir.y * 8],
        [FC.x + 54, FC.y + 14],
        [528, 334],
        [st.cx, st.topY + 4],
      ],
      { lw: 4.2, glow: 0.3 + 0.45 * m.glow, glowColor: C.accent },
    );
  }

  // elbow pad (drawn behind forearm/upper arm for machine)
  if (v === 'machine') {
    drawPad(ctx, E.x - 46, E.y + 6, 112, 20, 9, {});
  }

  // upper arm + sleeve
  drawLimb(ctx, S.x, S.y, E.x, E.y, 27, 24, { bulge: 6 });
  drawSleeveOnUpperArm(ctx, S, E, 0.32);
  // muscle highlight
  const ux = (E.x - S.x) / Math.hypot(E.x - S.x, E.y - S.y);
  const uy = (E.y - S.y) / Math.hypot(E.x - S.x, E.y - S.y);
  const nx = -uy;
  const ny = ux;
  // front side = -n (toward chest/flexor side)
  const mx = lerp(S.x, E.x, 0.5) - nx * 6;
  const my = lerp(S.y, E.y, 0.5) - ny * 6;
  const uaLen = Math.hypot(E.x - S.x, E.y - S.y);
  // forearm
  drawLimb(ctx, E.x, E.y, W.x, W.y, SKIN_ARM.rElbow, SKIN_ARM.rWrist, { bulge: 3 });

  if (gripType === 'hammer') {
    muscleGlow(
      ctx,
      lerp(S.x, E.x, 0.62) - nx * 5,
      lerp(S.y, E.y, 0.62) - ny * 5,
      uaLen * 0.52,
      27,
      ua,
      C.accent,
      0.4 + 0.6 * m.glow,
    );
  } else if (gripType === 'pronated') {
    muscleGlow(
      ctx,
      lerp(S.x, E.x, 0.64) - nx * 4,
      lerp(S.y, E.y, 0.64) - ny * 4,
      uaLen * 0.5,
      26,
      ua,
      C.accent,
      0.35 + 0.55 * m.glow,
    );
    muscleGlow(ctx, lerp(E.x, W.x, 0.24), lerp(E.y, W.y, 0.24), 92, 26, foreAng, C.cyan, 0.45 + 0.55 * m.glow);
  } else if (gripType === 'zottman') {
    muscleGlow(ctx, mx, my, uaLen * 0.58, 31, ua, C.accent, 0.35 + 0.6 * m.glow);
    muscleGlow(
      ctx,
      lerp(E.x, W.x, 0.24),
      lerp(E.y, W.y, 0.24),
      92,
      26,
      foreAng,
      C.cyan,
      0.2 + 0.5 * (1 - Math.abs(zPron - 0.5) * 2) * m.glow,
    );
  } else {
    muscleGlow(ctx, mx, my, uaLen * 0.6, 32, ua, C.accent, 0.4 + 0.6 * m.glow);
  }

  // equipment behind fist
  const thick = !!desc.thick;
  if (ex.equipment === 'dumbbell' || desc.equipKind === 'dumbbell') {
    drawDumbbell(ctx, FC.x, FC.y, handAng, { thick, len: 58, plateW: thick ? 48 : 45, plateT: 17 });
  } else if (ex.equipment === 'barbell' || desc.equipKind === 'barbell') {
    drawBarbell(ctx, FC.x, FC.y, handAng, { len: 82, ez: !!desc.ez, plateW: desc.ez ? 58 : 66, plateT: 18 });
  } else if (ex.equipment === 'kettlebell' || desc.equipKind === 'kettlebell') {
    const kbAng = Math.PI / 2 - dir.x * 0.22;
    drawKettlebell(ctx, FC.x, FC.y, kbAng, { r: 35, label: 'KB' });
  } else if (machineStack) {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'bar', len: 22 });
  } else if (bandCurve) {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'bar', len: 20 });
  } else {
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'bar', len: 22 });
  }

  // wrist bridge + fist
  drawWristBridge(ctx, W, FC);
  drawFist(ctx, FC.x, FC.y, handAng, { palm, thumb });
  if (desc.equipKind === 'strap' || ex.id === 'hammer_belt') drawGripOverlays(ctx, 'strap', FC, handAng, m);
  if (bandCurve) drawGripOverlays(ctx, 'band', FC, handAng, m);

  // elbow angle arc: arc of flexion from straight-arm reference to forearm
  jointMarker(ctx, E.x, E.y, C.cyan, 4);
  const arcR = v === 'preacher' ? 42 : 48;
  drawAngleArc(ctx, E.x, E.y, arcR, ua, foreAng, `${Math.round(flex)}°`, {
    color: C.accent,
    labelOff: 22,
    size: 13,
    lw: 4.5,
  });
  // straight-arm dashed reference ray
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(E.x, E.y);
  ctx.lineTo(E.x + Math.cos(ua) * (arcR + 14), E.y + Math.sin(ua) * (arcR + 14));
  ctx.stroke();
  ctx.restore();

  env.badge = {
    label: desc.angleLabel || 'УГОЛ ЛОКТЯ',
    value: flex,
    unit: '°',
    sub: desc.angleSub || `ROM ${startFlex}…${maxFlex}°`,
  };

  // callouts
  if (ex.id === 'zottman_curl') {
    const phaseLabel = zPron > 0.5 ? 'вниз: пронация (ладонь вниз)' : 'вверх: супинация (ладонь вверх)';
    callout(ctx, 448, 228, phaseLabel, { accent: zPron > 0.5 ? C.cyan : C.accent, size: 10.5, dot: true });
  } else if (desc.tag) {
    callout(ctx, 448, 228, desc.tag, { accent: C.cyan, size: 10.5 });
  }
  if (ex.id === 'hammer_belt') {
    const capY = 196;
    callout(ctx, 138, 208, 'локоть ≤120° · кисть фиксирована', { accent: C.warn, size: 10.5, dot: true });
  }
  if (ex.id === 'hammer_curl_thick' || ex.id === 'fat_gripz_curl')
    callout(ctx, FC.x + 78, FC.y + 62, 'Fat Gripz', { accent: C.cyan, size: 10.5 });
  if (v === 'preacher' && ex.id !== 'scott_hook_curl')
    callout(ctx, 470, 200, 'скамья Скотта · короткая головка', { accent: C.cyan, size: 10.5 });
  if (v === 'incline') callout(ctx, 430, 210, 'наклонная · растянутая позиция', { accent: C.cyan, size: 10.5 });
  if (v === 'spider') callout(ctx, 430, 200, 'грудь на скамье · строго', { accent: C.cyan, size: 10.5 });
  if (v === 'preacher' && ex.id === 'scott_hook_curl')
    callout(ctx, 448, 196, 'hook-хват · супинация + тяга', { accent: C.cyan, size: 10.5 });

  const muscleText =
    gripType === 'hammer'
      ? 'брахиалис'
      : gripType === 'pronated'
        ? 'брахиорадиалис + разгибатели'
        : gripType === 'zottman'
          ? 'бицепс + брахиорадиалис'
          : ex.id === 'scott_hook_curl'
            ? 'бицепс + супинаторы (hook)'
            : v === 'preacher'
              ? 'бицепс · короткая головка'
              : v === 'spider'
                ? 'бицепс · длинная головка'
                : 'бицепс';
  drawMuscleTag(ctx, env, muscleText, 276, 220);
}

SCENES.curl = drawCurlScene;

/* placeholder for families not yet drawn */
function drawPlaceholder(ctx, env) {
  const { desc, m } = env;
  ctx.save();
  const x = 300,
    y = 300;
  glow(ctx, 320, 320, 150, 150, C.accent, 0.25 + 0.2 * m.glow);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = f(700, 14);
  ctx.textAlign = 'center';
  ctx.fillText(`family: ${desc.family} / ${desc.variant || 'std'}`, 320, 320);
  ctx.restore();
  env.badge = { label: desc.angleLabel || 'УГОЛ', value: lerp(20, 80, m.u), unit: '°' };
}

SCENES.cup = drawCupScene;
SCENES._placeholder = drawPlaceholder;

/* == MORE_SCENES == */
/* == DESCRIBE == */
export function describeExercise(ex) {
  const id = ex.id;
  const sub = ex.sub || '';
  const eq = ex.equipment || '';
  const kit = EQUIP_LABEL[eq] || String(eq).toUpperCase();
  const cue = cueText(ex.tech || ex.name, 92);
  const base = {
    family: '_placeholder',
    variant: 'std',
    kicker: 'ARM',
    equipLabel: kit,
    gripLabel: '',
    motionKind: 'rep',
    angleLabel: 'УГОЛ',
    cue,
  };
  const D = (o) => ({ ...base, ...o });

  /* ── CUP (wrist flexion) ─────────────────────────────────────────────── */
  if (sub === 'wrist_ext') {
    const d = D({
      family: 'wristExt',
      kicker: 'РАЗГИБАНИЕ КИСТИ · WRIST EXTENSION',
      angleLabel: 'РАЗГИБАНИЕ КИСТИ',
      gripLabel: 'ладонь вниз (пронация)',
      variant: 'band',
      tag: '',
    });
    const V = {
      wrist_ext_band: { variant: 'band', motionKind: 'slow', tag: 'резина под стопой · контроль 2 с' },
      kingsmove_wrist_back: {
        variant: 'kingsmove',
        motionKind: 'slow',
        tag: 'kingsmove · кисть назад',
        gripLabel: 'ладонь вниз · ремень',
      },
      kingsmove_hold_iso: { variant: 'kingsmove_iso', motionKind: 'iso', tag: 'kingsmove-изометрия 20–30 с' },
      wrist_ext_rope_cable: { variant: 'rope', tag: 'канат · локоть на скамье' },
      wrist_ext_plate_db: { variant: 'plate', tag: 'блин за край · 15–20 повт.' },
      wrist_ext_kettlebell_bottom_up: {
        variant: 'kb_bottomup',
        motionKind: 'iso',
        tag: 'bottom-up · удержание 10–20 с',
        gripLabel: 'гиря дном вверх',
      },
      wrist_ext_machine: { variant: 'machine', tag: 'тренажёр · упор предплечья' },
    };
    if (V[id]) Object.assign(d, V[id]);
    return d;
  }

  if (sub === 'cup_iso') {
    const d = D({
      family: 'cup',
      kicker: 'СГИБАНИЕ КИСТИ · CUP',
      angleLabel: 'СГИБАНИЕ КИСТИ',
      gripLabel: 'ладонь вверх (супинация)',
    });
    if (id === 'wrist_curl_belt')
      Object.assign(d, { variant: 'strap', tag: 'ремень на фалангу', gripLabel: 'ладонь вверх · ремень' });
    else if (id === 'wrist_curl_behind') Object.assign(d, { variant: 'behind', gripLabel: 'ладонь назад (за спиной)' });
    else if (id === 'cup_to_little') Object.assign(d, { bias: 'little', endDeg: 46, tag: 'bias к мизинцу' });
    else if (id === 'cup_to_thumb') Object.assign(d, { bias: 'thumb', endDeg: 76, tag: 'bias к большому' });
    else if (id === 'machine_wrist_curl') Object.assign(d, { variant: 'machine' });
    else if (id === 'hook_wrist_lock_iso_band')
      Object.assign(d, { variant: 'iso', motionKind: 'iso', tag: 'hook-замок · изометрия', endDeg: 58 });
    else if (id === 'cup_hold_iso_table')
      Object.assign(d, { variant: 'iso', motionKind: 'iso', tag: 'изометрия · удержание', endDeg: 56 });
    else if (id === 'wrist_curl_rope_cable') Object.assign(d, { variant: 'rope', gripLabel: 'ладонь вверх · канат' });
    else if (id === 'wrist_curl_band') Object.assign(d, { variant: 'band', gripLabel: 'ладонь вверх · резина' });
    else if (id === 'wrist_flex_fat_grip_db')
      Object.assign(d, { variant: 'fat', equipKind: 'dumbbell', gripLabel: 'ладонь вверх · Fat Gripz' });
    else if (id === 'cup_to_middle_cable') Object.assign(d, { bias: 'middle', endDeg: 62 });
    else if (id === 'cup_single_arm_cable') Object.assign(d, { endDeg: 66, tag: 'одна рука' });
    if (eq === 'dumbbell') d.equipKind = 'dumbbell';
    return d;
  }

  /* ── RISING (fingers / riser lift) ───────────────────────────────────── */
  if (sub === 'rising') {
    const d = D({
      family: 'rising',
      kicker: 'RISING · ПОДЪЁМ ПАЛЬЦАМИ/КИСТЬЮ',
      angleLabel: 'ПОДЪЁМ КИСТИ',
      gripLabel: 'хват пальцами · rising',
    });
    if (id === 'riser_lift') Object.assign(d, { variant: 'pin', tag: 'вертикальная ручка + ремень' });
    else if (id === 'riser_lift_db')
      Object.assign(d, { variant: 'db', tag: 'гантель за головку', gripLabel: 'хват за головку гантели' });
    else if (id === 'rising_rope_cable')
      Object.assign(d, { variant: 'rope', tag: 'трос в петле за пальцы', gripLabel: 'петля за пальцы' });
    else if (id === 'rising_kettlebell_fingers')
      Object.assign(d, { variant: 'kb', tag: 'гиря за ручку · 1-я фаланга', gripLabel: 'хват первой фалангой' });
    else if (id === 'finger_containment_band')
      Object.assign(d, {
        variant: 'containment',
        tag: 'containment · пальцы вместе',
        angleLabel: 'РАСКРЫТИЕ ПАЛЬЦЕВ',
        gripLabel: 'пальцы против резины',
      });
    else if (id === 'finger_containment_hold')
      Object.assign(d, {
        variant: 'containment_iso',
        motionKind: 'iso',
        tag: 'containment · удержание',
        angleLabel: 'РАСКРЫТИЕ ПАЛЬЦЕВ',
        gripLabel: 'пальцы против резины',
      });
    else if (id === 'rising_hold_iso')
      Object.assign(d, { variant: 'iso', motionKind: 'iso', tag: 'изометрия 20–30 с' });
    else if (id === 'toproll_rising_lock_band')
      Object.assign(d, { variant: 'lock_iso', motionKind: 'iso', tag: 'toproll-замок · удержание' });
    return d;
  }

  /* ── WRIST ROLLER ────────────────────────────────────────────────────── */
  if (sub === 'wrist_roll') {
    const d = D({
      family: 'roll',
      kicker: 'РОЛИК ДЛЯ ЗАПЯСТЬЯ · WRIST ROLLER',
      angleLabel: 'НАМОТКА',
      gripLabel: 'хват сверху · две кисти',
      angle: 'roll',
    });
    if (id === 'wrist_roller_db') Object.assign(d, { variant: 'db', tag: 'перекладина + гантель на ремне' });
    else Object.assign(d, { variant: 'cable', tag: 'перекладина + груз на тросе' });
    return d;
  }

  /* ── WRIST DEVIATION (ulnar / radial) ────────────────────────────────── */
  if (sub === 'ulnar_iso' || sub === 'radial_iso') {
    const dir = sub === 'ulnar_iso' ? 'ulnar' : 'radial';
    const heavy = id.endsWith('_heavy');
    return D({
      family: 'wristDev',
      variant: dir,
      heavy,
      motionKind: heavy ? 'slow' : 'rep',
      kicker: dir === 'ulnar' ? 'ЛОКТЕВОЕ ОТВЕДЕНИЕ · ULNAR' : 'ЛУЧЕВОЕ ОТВЕДЕНИЕ · RADIAL',
      angleLabel: 'УГОЛ ОТВЕДЕНИЯ',
      gripLabel: 'нейтральный (hammer)',
      tag: heavy ? 'тяжёлая гантель · 6–8 повт.' : 'гантель · контроль',
    });
  }

  /* ── ROTATION (pronation / supination / pron-sup / hook drag) ────────── */
  if (['pronation', 'supination', 'pron_sup', 'hook_drag'].includes(sub)) {
    const d = D({
      family: 'rotation',
      kicker: 'РОТАЦИЯ ПРЕДПЛЕЧЬЯ · PRONATION / SUPINATION',
      angleLabel: 'РОТАЦИЯ',
      gripLabel: 'нейтральный хват',
      dir: sub === 'supination' || sub === 'hook_drag' ? 'sup' : sub === 'pron_sup' ? 'alt' : 'pron',
      range: [0, 74],
      tag: '',
    });
    const R = {
      pronation_cable: {
        variant: 'cable',
        range: [0, 78],
        tag: 'toproll · локоть 90°',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'нейтральный → пронация',
      },
      pronation_sledge: {
        variant: 'sledge',
        range: [-26, 42],
        motionKind: 'slow',
        tag: 'кувалда · микро-амплитуда',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'хват кувалды · пронация',
      },
      pronation_pulses: {
        variant: 'cable',
        range: [26, 70],
        motionKind: 'pulse',
        tag: 'пульсы · tendon',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'нейтральный → пронация',
      },
      pronation_strap: {
        variant: 'strap',
        range: [0, 70],
        tag: 'ремень к столу · table',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'ремень через кисть',
      },
      pron_high_strap: {
        variant: 'strap_cable',
        range: [0, 88],
        motionKind: 'slow',
        tag: 'high-torque · 5×5',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'ремень через кисть',
      },
      sledge_choke: {
        variant: 'sledge_iso',
        motionKind: 'iso',
        range: [0, 66],
        tag: 'choke · удержание горизонта',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'хват у конца · choke',
      },
      toproll_start_pull_cable: {
        variant: 'cable',
        range: [10, 82],
        tag: 'toproll-старт · тяга',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'нейтральный → пронация',
      },
      pronation_db_rotations: {
        variant: 'db',
        range: [0, 70],
        tag: 'гантель за головку',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'гантель за головку',
      },
      pronation_machine_wrist: {
        variant: 'machine',
        range: [0, 72],
        tag: 'тренажёр · контроль возврата',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'рукоять тренажёра',
      },
      pronation_kettlebell_bottom_up: {
        variant: 'kb_iso',
        motionKind: 'iso',
        range: [0, 58],
        tag: 'bottom-up · удержание',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'гиря дном вверх',
      },
      supination_cable: {
        variant: 'cable',
        dir: 'sup',
        range: [0, 78],
        tag: 'drag к бедру + супинация',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'пронация → супинация',
      },
      supination_hammer: {
        variant: 'db',
        dir: 'sup',
        range: [0, 74],
        tag: 'молот · вращение наружу',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'гантель за головку',
      },
      sup_high_strap: {
        variant: 'strap_cable',
        dir: 'sup',
        range: [0, 88],
        motionKind: 'slow',
        tag: 'high-torque · hook',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'ремень через кисть',
      },
      hook_hold_iso: {
        variant: 'band_iso',
        dir: 'sup',
        motionKind: 'iso',
        range: [30, 76],
        tag: 'hook-изометрия · 15–20 с',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'hook · супинация',
        equipLabel: 'BAND',
      },
      hook_table_drag_band: {
        variant: 'band_drag',
        dir: 'sup',
        range: [0, 78],
        tag: 'drag к бедру · hook',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'hook · супинация',
        equipLabel: 'BAND',
      },
      supination_band_elbow: {
        variant: 'band',
        dir: 'sup',
        range: [0, 76],
        tag: 'локоть 90° у корпуса',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'пронация → супинация',
        equipLabel: 'BAND',
      },
      supination_machine_handle: {
        variant: 'machine',
        dir: 'sup',
        range: [0, 74],
        tag: 'тренажёр · контроль возврата',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'рукоять тренажёра',
      },
      indian_clubs: {
        variant: 'clubs',
        dir: 'alt',
        range: [0, 360],
        motionKind: 'alternate',
        tag: 'булавы 5 lb · high-rep',
        angleLabel: 'ВРАЩЕНИЕ',
        gripLabel: 'хват булавы',
        equipLabel: 'DUMBBELL',
      },
      lever_top: {
        variant: 'lever_iso',
        motionKind: 'iso',
        range: [0, 62],
        tag: 'рычаг · удержание',
        angleLabel: 'ПРОНАЦИЯ',
        gripLabel: 'хват рычага',
        equipLabel: 'GRIP TOOL',
      },
      pron_sup_band_roll: {
        variant: 'band_alt',
        dir: 'alt',
        motionKind: 'alternate',
        range: [-58, 58],
        tag: 'попеременно внутрь/наружу',
        angleLabel: 'РОТАЦИЯ',
        gripLabel: 'резина в кисти',
        equipLabel: 'BAND',
      },
      hook_drag_cable: {
        variant: 'cable_drag',
        dir: 'sup',
        range: [0, 78],
        tag: 'hook drag · супинация + тяга',
        angleLabel: 'СУПИНАЦИЯ',
        gripLabel: 'hook · супинация',
      },
    };
    if (R[id]) Object.assign(d, R[id]);
    if (
      id.startsWith('pronation_') ||
      id.startsWith('pron_') ||
      id === 'toproll_start_pull_cable' ||
      id === 'sledge_choke'
    )
      d.dir = 'pron';
    if (id === 'sledge_choke' || id === 'lever_top') d.equipLabel = 'GRIP TOOL';
    return d;
  }

  /* ── CURLS (hammer / reverse / bicep / preacher / spider) ─────────────── */
  if (
    ['hammer', 'reverse_curl', 'bicep_curl', 'bicep_curl_short', 'bicep_curl_long'].includes(sub) ||
    id === 'scott_hook_curl'
  ) {
    const d = D({
      family: 'curl',
      kicker: 'СГИБАНИЕ ЛОКТЯ · CURL',
      angleLabel: 'УГОЛ ЛОКТЯ',
      gripLabel: 'супинация (ладонь вверх)',
    });
    const G = {
      hammer_curl_thick: {
        variant: 'standing',
        gripType: 'hammer',
        thick: true,
        equipKind: 'dumbbell',
        tag: 'Fat Gripz · нейтральный хват',
        gripLabel: 'нейтральный (hammer) · Fat Gripz',
        kicker: 'МОЛОТ · HAMMER CURL',
      },
      hammer_belt: {
        variant: 'standing',
        gripType: 'hammer',
        equipKind: 'strap',
        tag: 'ремень на фалангу · локоть ≤120°',
        gripLabel: 'нейтральный · ремень',
        kicker: 'МОЛОТ · HAMMER CURL',
        maxDeg: 120,
      },
      incline_hammer: {
        variant: 'incline',
        gripType: 'hammer',
        equipKind: 'dumbbell',
        tag: 'наклонная скамья · растяжение',
        gripLabel: 'нейтральный (hammer)',
        kicker: 'МОЛОТ · HAMMER CURL',
      },
      hammer_curl_kettlebell: {
        variant: 'standing',
        gripType: 'hammer',
        equipKind: 'kettlebell',
        gripLabel: 'нейтральный (hammer)',
        kicker: 'МОЛОТ · HAMMER CURL',
      },
      hammer_machine_curl: {
        variant: 'machine',
        gripType: 'hammer',
        equipKind: 'machine',
        tag: 'нейтральные ручки · подушки под локти',
        gripLabel: 'нейтральный (hammer)',
        kicker: 'МОЛОТ · HAMMER CURL',
      },
      hammer_band_curl: {
        variant: 'standing',
        gripType: 'hammer',
        equipKind: 'band',
        gripLabel: 'нейтральный (hammer) · резина',
        kicker: 'МОЛОТ · HAMMER CURL',
        equipLabel: 'BAND',
      },
      reverse_ez_curl: {
        variant: 'standing',
        gripType: 'pronated',
        equipKind: 'barbell',
        ez: true,
        gripLabel: 'пронация (ладонь вниз) · EZ',
        kicker: 'ОБРАТНЫЕ СГИБАНИЯ · REVERSE',
      },
      machine_reverse_curl: {
        variant: 'machine',
        gripType: 'pronated',
        equipKind: 'machine',
        gripLabel: 'пронация (ладонь вниз)',
        kicker: 'ОБРАТНЫЕ СГИБАНИЯ · REVERSE',
      },
      reverse_curl_db: {
        variant: 'standing',
        gripType: 'pronated',
        equipKind: 'dumbbell',
        gripLabel: 'пронация (ладонь вниз)',
        kicker: 'ОБРАТНЫЕ СГИБАНИЯ · REVERSE',
      },
      reverse_curl_band: {
        variant: 'standing',
        gripType: 'pronated',
        equipKind: 'band',
        gripLabel: 'пронация (ладонь вниз) · резина',
        kicker: 'ОБРАТНЫЕ СГИБАНИЯ · REVERSE',
        equipLabel: 'BAND',
      },
      preacher_curl_db: {
        variant: 'preacher',
        gripType: 'supinated',
        equipKind: 'dumbbell',
        tag: 'скамья Скотта · пиковое сокращение',
        gripLabel: 'супинация (ладонь вверх)',
        kicker: 'СКАМЬЯ СКОТТА · PREACHER',
      },
      zottman_curl: {
        variant: 'standing',
        gripType: 'zottman',
        equipKind: 'dumbbell',
        customMotion: 'zottman',
        tag: 'вверх — супинация, вниз — пронация',
        gripLabel: 'супинация ↔ пронация',
        kicker: 'СГИБАНИЯ ЗОТТМАНА · ZOTTMAN',
      },
      biceps_curl_ez_barbell: {
        variant: 'standing',
        gripType: 'supinated',
        equipKind: 'barbell',
        ez: true,
        gripLabel: 'супинация (ладонь вверх) · EZ',
      },
      spider_curl_db: {
        variant: 'spider',
        gripType: 'supinated',
        equipKind: 'dumbbell',
        tag: 'грудь на наклонной · руки свисают',
        kicker: 'SPIDER CURL · ДЛИННАЯ ГОЛОВКА',
      },
      scott_hook_curl: {
        variant: 'preacher',
        gripType: 'supinated',
        equipKind: 'barbell',
        ez: true,
        tag: 'hook-хват · угол как на столе',
        gripLabel: 'супинация (hook)',
        kicker: 'СКАМЬЯ СКОТТА · HOOK CURL',
      },
    };
    if (G[id]) Object.assign(d, G[id]);
    if (id === 'scott_hook_curl') d.equipLabel = 'BARBELL';
    return d;
  }

  /* ── SIDE PRESS ──────────────────────────────────────────────────────── */
  if (sub === 'side_press') {
    const d = D({
      family: 'sidePress',
      kicker: 'БОКОВОЕ ДАВЛЕНИЕ · SIDE PRESSURE',
      angleLabel: 'УГОЛ ДАВЛЕНИЯ',
      gripLabel: 'замок (hook) · кисть',
      variant: 'table',
      tag: '',
    });
    const V = {
      side_press_cable: { variant: 'table', motionKind: 'slow', tag: 'медленно · humerus-risk' },
      side_press_table: { variant: 'table_iso', motionKind: 'iso', tag: 'изометрия 10 с · упор', equipLabel: 'BAND' },
      table_pushdown_iso: {
        variant: 'table_iso',
        motionKind: 'iso',
        tag: 'изометрия 10 с · макс.',
        equipLabel: 'BAND',
      },
      side_belt_table: { variant: 'table', tag: 'ремень на столе · safe', equipLabel: 'BAND' },
      side_press_db_bench: { variant: 'table_db', motionKind: 'slow', tag: 'гантель · RIR ≥ 2' },
      side_hold_iso_pulley: { variant: 'table_iso', motionKind: 'iso', tag: 'изо-удержание 8–12 с' },
      press_chain_pushdown: { variant: 'press', tag: 'press-цепь · трицепс', angleLabel: 'УГОЛ ЛОКТЯ' },
      press_lock_barbell: { variant: 'press_lock', tag: 'замок локтя · пауза 2 с', angleLabel: 'УГОЛ ЛОКТЯ' },
      press_chain_band_pushdown: {
        variant: 'press',
        tag: 'press-цепь · резина',
        angleLabel: 'УГОЛ ЛОКТЯ',
        equipLabel: 'BAND',
      },
      side_press_landmine_barbell: { variant: 'landmine', motionKind: 'slow', tag: 'лэндмайн · RIR ≥ 2' },
      side_press_band_slow: { variant: 'table', motionKind: 'slow', tag: 'медленный темп 3 с', equipLabel: 'BAND' },
      side_press_machine: { variant: 'table_machine', motionKind: 'slow', tag: 'тренажёр · ось давления' },
    };
    if (V[id]) Object.assign(d, V[id]);
    return d;
  }

  /* ── BACK DRAG ───────────────────────────────────────────────────────── */
  if (sub === 'back_drag') {
    const d = D({
      family: 'backDrag',
      kicker: 'ТЯГА · BACK PRESSURE',
      angleLabel: 'УГОЛ ТЯГИ',
      gripLabel: 'супинация · ремень/хват',
      variant: 'table_belt',
      tag: '',
    });
    const V = {
      lat_drag_belt: { variant: 'table_belt', tag: 'ремень на запястье' },
      row_strap_hip: { variant: 'table_belt', tag: 'локоть прижат · к карману' },
      landmine_row_under: { variant: 'landmine', tag: 'лэндмайн · супинация', gripLabel: 'супинация (ладонь вверх)' },
      back_pressure_low_row: {
        variant: 'seated_cable',
        tag: 'низкий блок · тяга к бедру',
        gripLabel: 'супинация · ремень',
      },
      back_hold_table_iso: {
        variant: 'table_band_iso',
        motionKind: 'iso',
        tag: 'изометрия 15–25 с',
        equipLabel: 'BAND',
      },
      balanced_back_band_row: { variant: 'table_band', tag: 'корпус квадрат · пауза 1 с', equipLabel: 'BAND' },
      seated_back_pressure_cable: {
        variant: 'seated_cable',
        tag: 'сидя · колени в упор',
        gripLabel: 'супинация · рукоять',
      },
      chest_supported_row_db_underhand: {
        variant: 'bench_db',
        tag: 'грудь на скамье · супинация',
        gripLabel: 'супинация (ладонь вверх)',
      },
      back_pressure_kettlebell_row: { variant: 'table_kb', tag: 'гиря · пауза 1 с', gripLabel: 'супинация · гиря' },
    };
    if (V[id]) Object.assign(d, V[id]);
    return d;
  }

  /* ── SHOULDER ROTATION ───────────────────────────────────────────────── */
  if (sub === 'shoulder_int' || sub === 'shoulder_ext') {
    const dir = sub === 'shoulder_ext' ? 'er' : 'ir';
    const lying = id.includes('side_lying');
    return D({
      family: 'shoulder',
      variant: lying ? 'side_lying' : 'standing',
      dir,
      motionKind: 'rep',
      kicker: dir === 'ir' ? 'ВНУТРЕННЯЯ РОТАЦИЯ ПЛЕЧА · IR' : 'НАРУЖНАЯ РОТАЦИЯ ПЛЕЧА · ER',
      angleLabel: 'РОТАЦИЯ ПЛЕЧА',
      gripLabel: lying ? 'нейтральный · гантель' : 'нейтральный (локоть 90°)',
      tag: lying ? 'лёжа на боку · локоть 90°' : eq === 'band' ? 'резина · локоть 90°' : 'блок · локоть 90°',
      range: dir === 'ir' ? [0, 86] : [0, 88],
    });
  }

  /* ── CORE ANTI-ROTATION ──────────────────────────────────────────────── */
  if (sub === 'core_anti') {
    const d = D({
      family: 'core',
      kicker: 'АНТИРОТАЦИЯ · КОР',
      angleLabel: 'РАЗВОРОТ КОРПУСА',
      gripLabel: 'две руки у груди',
      motionKind: 'iso',
      variant: id === 'anti_rotation_hold' ? 'cable' : 'band',
      tag:
        id === 'anti_rotation_hold'
          ? 'split-stance · трос вбок'
          : id === 'balanced_start_iso_band'
            ? 'balanced-старт · ось'
            : 'резина сбоку · стоя',
    });
    return d;
  }

  /* ── GRIP SUPPORT ────────────────────────────────────────────────────── */
  if (sub === 'grip_support') {
    const d = D({
      family: 'gripSupport',
      kicker: 'ХВАТ · ПОДДЕРЖКА (SUPPORT)',
      angleLabel: 'УГОЛ КИСТИ',
      gripLabel: 'DOH · обхват сверху',
      variant: 'thick_handle_pull',
      tag: '',
    });
    const V = {
      rolling_thunder: {
        variant: 'rolling_pull',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        tag: '60 мм · вращение',
        gripLabel: 'DOH · без лямок',
      },
      rolling_thunder_thumbless: {
        variant: 'rolling_pull',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        thumbless: true,
        tag: 'thumbless · 4 пальца',
        gripLabel: 'DOH · без большого пальца',
      },
      excalibur_handle: {
        variant: 'rolling_pull',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        tag: '50 мм · вращение',
        gripLabel: 'DOH · одна рука',
      },
      wrist_wrench_60: {
        variant: 'rolling_pull',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        tag: '60 мм · вращение',
        gripLabel: 'DOH · одна рука',
      },
      flask_1h: {
        variant: 'rolling_pull',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        tag: 'Flask 1H · вращение',
        gripLabel: 'DOH · одна рука',
      },
      napalm_handle_60: {
        variant: 'rolling_pull',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        tag: '60 мм · rolling',
        gripLabel: 'DOH · thumbless опц.',
      },
      rolling_thunder_deadlift: {
        variant: 'rolling_pull_2h',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        tag: 'две руки · вращение',
        gripLabel: 'DOH · две руки',
      },
      excalibur_double_pull: {
        variant: 'rolling_pull_2h',
        angleLabel: 'ПОВОРОТ РУЧКИ',
        tag: 'две руки · 50 мм',
        gripLabel: 'DOH · две руки',
      },
      apollon_axle: { variant: 'thick_bar', tag: '51 мм (2″) · DOH', gripLabel: 'DOH · без разнохвата' },
      apollon_axle_fat_gripz: {
        variant: 'fat_gripz_bar',
        tag: 'Fat Gripz на грифе · DOH',
        gripLabel: 'DOH · Fat Gripz',
      },
      apollon_axle_paused_pull: {
        variant: 'thick_bar',
        motionKind: 'slow',
        tag: '51 мм · пауза 2 с вверху',
        gripLabel: 'DOH · пауза вверху',
      },
      fat_bar_deadlift: { variant: 'thick_bar', tag: '50 мм Fat Bar · DOH', gripLabel: 'DOH · без лямок' },
      double_overhand_barbell_dl: { variant: 'std_bar', tag: 'обычный гриф · DOH', gripLabel: 'DOH · без лямок' },
      farmer_walk_fat: {
        variant: 'farmer_walk',
        motionKind: 'sway',
        tag: 'ходьба 20–30 м · Fat Gripz',
        gripLabel: 'нейтральный · Fat Gripz',
        kicker: 'ФЕРМЕРСКАЯ ХОДЬБА · CARRY',
      },
      fat_gripz_curl: {
        variant: 'fat_curl',
        tag: 'Fat Gripz · сгибания',
        gripLabel: 'супинация · Fat Gripz',
        kicker: 'СГИБАНИЯ С FAT GRIPZ',
      },
      inch_dumbbell: { variant: 'inch', tag: '78 кг · 2 3/8″ · 1 с контроль', gripLabel: 'DOH · одна рука' },
      kettlebell_hold: {
        variant: 'kb_hold',
        motionKind: 'iso',
        tag: 'удержание 30–60 с',
        gripLabel: 'хват за ручку гири',
        kicker: 'УДЕРЖАНИЕ ГИРИ · HOLD',
      },
      grandfather_clock: {
        variant: 'vertical_pipe',
        motionKind: 'iso',
        tag: 'вертикальная труба · без вращения',
        gripLabel: 'DOH · труба',
      },
      towel_pullup: {
        variant: 'towel_pullup',
        tag: 'полотенце на перекладине · DOH',
        gripLabel: 'DOH · полотенце',
        equipLabel: 'BODYWEIGHT',
        kicker: 'ПОДТЯГИВАНИЯ НА ПОЛОТЕНЦЕ',
      },
      towel_hang_one_arm: {
        variant: 'towel_hang',
        motionKind: 'iso',
        tag: 'вис одной рукой · 10–20 с',
        gripLabel: 'одна рука · полотенце',
        equipLabel: 'BODYWEIGHT',
        kicker: 'ВИС НА ПОЛОТЕНЦЕ',
      },
      raptor_3: { variant: 'thick_handle_pull', tag: '3″ (76 мм) · толстый хват', gripLabel: 'DOH · 3″' },
      raptor_3_thumbless: {
        variant: 'thick_handle_pull',
        thumbless: true,
        tag: '3″ · thumbless',
        gripLabel: 'DOH · без большого пальца',
      },
    };
    if (V[id]) Object.assign(d, V[id]);
    if (d.variant === 'rolling_pull' || d.variant === 'rolling_pull_2h') d.rolling = true;
    return d;
  }

  /* ── GRIP PINCH ──────────────────────────────────────────────────────── */
  if (sub === 'grip_pinch') {
    const d = D({
      family: 'gripPinch',
      kicker: 'ХВАТ · ЩИПОК (PINCH)',
      angleLabel: 'УГОЛ КИСТИ',
      gripLabel: 'щипок · большой против пальцев',
      variant: 'block2h',
      tag: '',
    });
    const V = {
      saxon_bar: { variant: 'saxon2h', tag: 'Saxon Bar 3″ · прямоугольник' },
      saxon_bar_1h: { variant: 'saxon1h', tag: 'Saxon Bar · одна рука' },
      pinch_block_80: { variant: 'block2h', blockKind: 'wood', tag: 'блок 80 мм · дерево' },
      pinch_block_60: { variant: 'block2h', blockKind: 'wood', tag: 'блок 60 мм · дерево' },
      country_crush_2: { variant: 'block2h', blockKind: 'rubber', tag: 'Country Crush 2″' },
      country_crush_3: { variant: 'block2h', blockKind: 'rubber', tag: 'Monster Crush 3″' },
      country_crush_1h: { variant: 'block1h', blockKind: 'rubber', tag: 'Country Crush 2″ · одна рука' },
      blockbuster_pinch: { variant: 'block1h', blockKind: 'rubber', tag: 'Blockbuster 2 3/8″' },
      ironmind_block_pinch: {
        variant: 'block2h',
        blockKind: 'wood',
        motionKind: 'iso',
        tag: 'IronMind Block · удержание 5–10 с',
      },
      hub_pinch: { variant: 'hub', motionKind: 'iso', tag: 'IronMind Hub · удержание' },
      anvil_hub: { variant: 'hub', motionKind: 'iso', tag: 'Anvil Hub · hub-вариант' },
      little_big_horn: { variant: 'cone', tag: 'конус 76→50 мм · щипок' },
      plate_pinch_hold: { variant: 'plates2h', motionKind: 'iso', tag: 'два блина гладкими наружу · 10–20 с' },
      plate_pinch_1h: { variant: 'plate1h', motionKind: 'iso', tag: 'блин за ребро · одна рука' },
      euro_pinch_2h: { variant: 'plates2h', tag: 'Euro Pinch 2H · две руки' },
    };
    if (V[id]) Object.assign(d, V[id]);
    return d;
  }

  /* ── GRIP CRUSH ──────────────────────────────────────────────────────── */
  if (sub === 'grip_crush') {
    const d = D({
      family: 'gripCrush',
      kicker: 'ХВАТ · СЖАТИЕ (CRUSH)',
      angleLabel: 'УГОЛ РУЧЕК',
      gripLabel: 'закрытие · 4 пальца + большой',
      variant: 'coc',
      tag: '',
    });
    const V = {
      coc_gripper: { tag: 'сжатие до касания ручек' },
      coc_trainer: { level: '100 lb', tag: 'Trainer 100 lb · закрытие' },
      coc_no1: { level: '140 lb', tag: 'No.1 140 lb · закрытие' },
      coc_no1_5: { level: '167.5 lb', tag: 'No.1.5 167.5 lb · закрытие' },
      coc_no2: { level: '195 lb', tag: 'No.2 195 lb · закрытие' },
      coc_no2_5: { level: '237.5 lb', tag: 'No.2.5 237.5 lb · фиксация 1 с' },
      coc_no3: { level: '280 lb', tag: 'No.3 280 lb · полное закрытие' },
      silver_bullet_hold: { variant: 'silver', motionKind: 'iso', tag: 'Silver Bullet · удержание' },
      silver_bullet_no2: { variant: 'silver', level: '195 lb', tag: 'Silver Bullet в CoC No.2 · сжатия 2–3 с' },
    };
    if (V[id]) Object.assign(d, V[id]);
    return d;
  }

  /* ── THUMB ───────────────────────────────────────────────────────────── */
  if (sub === 'thumb_iso') {
    if (id === 'thumb_opposition_band')
      return D({
        family: 'thumb',
        variant: 'opposition',
        kicker: 'БОЛЬШОЙ ПАЛЕЦ · OPPOSITION',
        angleLabel: 'УГОЛ БОЛЬШОГО ПАЛЬЦА',
        gripLabel: 'резина на большой палец',
        equipLabel: 'BAND',
        tag: 'оппозиция · мягкое отведение',
      });
    return D({
      family: 'thumb',
      variant: 'pinch_block',
      motionKind: 'iso',
      kicker: 'БОЛЬШОЙ ПАЛЕЦ · THUMB PAD',
      angleLabel: 'УГОЛ БОЛЬШОГО ПАЛЬЦА',
      gripLabel: 'большой палец + ладонь',
      tag: 'щипок большим · удержание 10 с',
    });
  }

  /* ── LEGS ANCHOR ─────────────────────────────────────────────────────── */
  if (sub === 'legs_anchor') {
    return D({
      family: 'legs',
      variant: 'split_squat',
      kicker: 'НОГИ-ЯКОРЬ · SPLIT SQUAT',
      angleLabel: 'УГОЛ КОЛЕНА',
      gripLabel: 'гантели в опущенных руках',
      tag: 'спина нейтральна · заднее колено вниз',
    });
  }

  return base;
}

export const EQUIP_LABEL = {
  cable: 'CABLE',
  band: 'BAND',
  dumbbell: 'DUMBBELL',
  barbell: 'BARBELL',
  machine: 'MACHINE',
  kettlebell: 'KETTLEBELL',
  grip_tool: 'GRIP TOOL',
  bodyweight: 'BODYWEIGHT',
};

/* ══════════════════════ EXTRA SCENES (grip / table / shoulder / core / thumb / legs) ══════════════════════ */

function mxCall(ctx, x, y, text, accent, leader) {
  callout(ctx, x, y, text, { accent: accent || C.cyan, size: 11, dot: true, ...(leader ? { leader } : {}) });
}
function mxArrow(ctx, x0, y0, x1, y1, color) {
  motionArrow(ctx, x0, y0, x1, y1, { color: color || C.accent, lw: 7, head: 17 });
}
function mxArc(ctx, cx, cy, r, a0, a1, text, color) {
  drawAngleArc(ctx, cx, cy, r, a0, a1, text, { color: color || C.accent, lw: 4, size: 12 });
}
function mxSetBadge(env, label, value) {
  env.badge = { label, value: Math.round(value) };
}

/** Draw thick vertical knurled handle (Rolling Thunder / Flask / Napalm etc.). */
function mxThickHandle(ctx, cx, cy, r, len, opts = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  const g = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
  g.addColorStop(0, '#39475c');
  g.addColorStop(0.22, '#e7eff8');
  g.addColorStop(0.5, '#9db0c6');
  g.addColorStop(0.78, '#4e6078');
  g.addColorStop(1, '#19222f');
  rr(ctx, cx - r, cy - len / 2, r * 2, len, r * 0.5);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(5,9,15,0.9)';
  ctx.lineWidth = 1.8;
  rr(ctx, cx - r, cy - len / 2, r * 2, len, r * 0.5);
  ctx.stroke();
  // knurl pattern
  ctx.strokeStyle = 'rgba(24,34,48,0.42)';
  ctx.lineWidth = 1;
  for (let yy = cy - len / 2 + 12; yy < cy + len / 2 - 8; yy += 6) {
    ctx.beginPath();
    ctx.moveTo(cx - r + 4, yy);
    ctx.lineTo(cx + r - 4, yy + 2.5);
    ctx.stroke();
  }
  // end caps
  for (const s of [-1, 1]) {
    rr(ctx, cx - r * 0.92, cy + (s * len) / 2 - 6, r * 1.84, 12, 5);
    ctx.fillStyle = steelGradV(ctx, cx - r, r * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(5,9,15,0.85)';
    ctx.stroke();
  }
  // rotation indicator
  arcArrow(ctx, cx, cy, r + 20, -0.9 + (opts.spin ?? 0) * 0.8, 1.3 + (opts.spin ?? 0) * 0.8, {
    color: C.cyan,
    lw: 4.5,
    head: 12,
  });
  ctx.restore();
}

/** Draw straight arm from shoulder S down to wrist W; returns elbow E. */
function mxHangArm(ctx, S, W, color) {
  const E = { x: lerp(S.x, W.x, 0.52) + 4, y: lerp(S.y, W.y, 0.52) };
  drawLimb(ctx, S.x, S.y, E.x, E.y, 26, 22, { bulge: 5 });
  drawLimb(ctx, E.x, E.y, W.x, W.y, 22, 17, { bulge: 3 });
  if (color)
    muscleGlow(ctx, lerp(E.x, W.x, 0.45), lerp(E.y, W.y, 0.45), 90, 24, Math.atan2(W.y - E.y, W.x - E.x), color, 0.55);
  return E;
}

/* ── GRIP SUPPORT (22) ─────────────────────────────────────────────────── */
function drawMxTowelScene(ctx, env) {
  const { ex, desc, m } = env;
  const pullup = desc.variant === 'towel_pullup';
  // top bar
  ctx.save();
  ctx.strokeStyle = '#101b2c';
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(104, 170);
  ctx.lineTo(560, 170);
  ctx.stroke();
  ctx.strokeStyle = '#a8bbd2';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(104, 170);
  ctx.lineTo(560, 170);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(112, 165);
  ctx.lineTo(552, 165);
  ctx.stroke();
  // uprights
  for (const x of [104, 560]) {
    rr(ctx, x - 8, 170, 16, 292, 6);
    ctx.fillStyle = '#16243a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(170,200,240,0.3)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
  if (pullup) {
    const rise = 34 * m.u;
    const cy = 392 - rise * 0.35;
    drawStandingBody(ctx, 292, cy - 64, {});
    const S1 = { x: 262, y: cy - 52 };
    const S2 = { x: 328, y: cy - 52 };
    const W1 = { x: 224, y: 198 };
    const W2 = { x: 362, y: 198 };
    drawTowel(
      ctx,
      [
        [226, 178],
        [214, 214],
        [230, 246],
        [274, 230],
        [300, 192],
        [326, 230],
        [370, 246],
        [384, 214],
        [360, 178],
      ],
      { lw: 17 },
    );
    drawLimb(ctx, S1.x, S1.y, 228, 262, 24, 19, { bulge: 5 });
    drawLimb(ctx, 228, 262, W1.x, W1.y + 26, 19, 16, { bulge: 3 });
    drawLimb(ctx, S2.x, S2.y, 358, 262, 24, 19, { bulge: 5 });
    drawLimb(ctx, 358, 262, W2.x, W2.y + 26, 19, 16, { bulge: 3 });
    drawFist(ctx, 226, 198, -Math.PI / 2, { palm: 'down', thumb: 'wrap' });
    drawFist(ctx, 360, 198, -Math.PI / 2, { palm: 'down', thumb: 'wrap' });
    muscleGlow(ctx, 250, 256, 58, 22, -1.1, C.accent, 0.55 + 0.35 * m.glow);
    muscleGlow(ctx, 338, 256, 58, 22, -2.04, C.accent, 0.55 + 0.35 * m.glow);
    mxArrow(ctx, 452, 268, 452, 268 - 50 * m.u - 8, C.accent);
    mxCall(ctx, 470, 240, 'DOH · полотенце');
    mxCall(ctx, 166, 300, 'подтягивание', C.cyan);
    mxSetBadge(env, 'ПОДЪЁМ', 36 * m.u);
  } else {
    // one-arm towel hang
    const stretch = 5 * m.u;
    drawTowel(
      ctx,
      [
        [286, 176],
        [282, 220],
        [296, 252],
        [324, 248],
        [336, 214],
        [330, 176],
      ],
      { lw: 18 },
    );
    const grip = { x: 308, y: 206 };
    drawFist(ctx, grip.x, grip.y, -Math.PI / 2, { palm: 'down', thumb: 'wrap', scale: 1.06 });
    const S = { x: 312, y: 266 };
    const E = { x: 306, y: 352 };
    drawLimb(ctx, S.x, S.y, E.x, E.y, 24, 21, { bulge: 5 });
    drawLimb(ctx, E.x, E.y, grip.x, grip.y + 44, 21, 17, { bulge: 3 });
    // hanging body silhouette
    drawStandingBody(ctx, 306, 368 + stretch, {});
    muscleGlow(ctx, 302, 318, 96, 24, -1.57, C.accent, 0.6 + 0.3 * m.glow);
    mxArrow(ctx, 426, 300, 426, 300 + 12 + stretch, C.cyan);
    mxCall(ctx, 418, 262, 'вис · одна рука');
    mxSetBadge(env, 'УГОЛ КИСТИ', 4 + stretch);
  }
  floorShadow(ctx, 304, 492, 118, 14, 0.45);
}

function drawMxGripSupport(ctx, env) {
  const { ex, desc, m } = env;
  const v = desc.variant || 'thick_handle_pull';
  if (v === 'towel_pullup' || v === 'towel_hang') return drawMxTowelScene(ctx, env);
  const lift = 24 * m.u;
  const sway = v === 'farmer_walk' ? Math.sin(env.t * TAU) * 5 : 0;
  if (v === 'fat_curl') {
    // standing curl with Fat Gripz dumbbell
    drawStandingBody(ctx, 186, 262, {});
    const S = { x: 200, y: 272 };
    const E = { x: 208, y: 384 };
    const flex = lerp(10, 118, m.u);
    const foreAng = -Math.PI / 2 - rad(flex);
    const W = { x: E.x + Math.cos(foreAng) * 138, y: E.y + Math.sin(foreAng) * 138 };
    const FC = { x: W.x + Math.cos(foreAng) * 28, y: W.y + Math.sin(foreAng) * 28 };
    drawLimb(ctx, S.x, S.y, E.x, E.y, 26, 23, { bulge: 5 });
    drawSleeveOnUpperArm(ctx, S, E, 0.34);
    drawLimb(ctx, E.x, E.y, W.x, W.y, 21, 16, { bulge: 3 });
    muscleGlow(
      ctx,
      lerp(S.x, E.x, 0.68),
      lerp(S.y, E.y, 0.68),
      72,
      24,
      Math.atan2(E.y - S.y, E.x - S.x),
      C.accent,
      0.5 + 0.45 * m.glow,
    );
    drawDumbbell(ctx, FC.x, FC.y + 26, foreAng + Math.PI / 2, { thick: true, len: 58 });
    drawFist(ctx, FC.x, FC.y, foreAng, { palm: 'up', thumb: 'wrap' });
    mxArc(ctx, E.x, E.y, 62, -Math.PI / 2, foreAng, `${Math.round(flex)}°`, C.accent);
    mxCall(ctx, 350, 236, 'Fat Gripz · супинация');
    floorShadow(ctx, 214, 492, 110, 13, 0.45);
    mxSetBadge(env, desc.angleLabel, flex);
    return;
  }
  if (v === 'farmer_walk' || v === 'inch' || v === 'kb_hold') {
    drawStandingBody(ctx, v === 'farmer_walk' ? 318 : 256, 258, {});
    floorShadow(ctx, 318, 492, v === 'farmer_walk' ? 190 : 120, 14, 0.46);
    if (v === 'farmer_walk') {
      const y = 456 - 4 * m.u;
      drawLimb(ctx, 258, 268, 218 + sway, 372, 24, 20, { bulge: 4 });
      drawLimb(ctx, 218 + sway, 372, 196 + sway, y - 8, 20, 16, { bulge: 2 });
      drawLimb(ctx, 380, 268, 422 - sway, 372, 24, 20, { bulge: 4 });
      drawLimb(ctx, 422 - sway, 372, 444 - sway, y - 8, 20, 16, { bulge: 2 });
      drawDumbbell(ctx, 194 + sway, y + 44, 0, { thick: true, heavy: true, len: 64, plateW: 62, plateT: 22 });
      drawDumbbell(ctx, 446 - sway, y + 44, 0, { thick: true, heavy: true, len: 64, plateW: 62, plateT: 22 });
      drawFist(ctx, 196 + sway, y, Math.PI, { palm: 'neutral', thumb: 'up' });
      drawFist(ctx, 444 - sway, y, Math.PI, { palm: 'neutral', thumb: 'up' });
      muscleGlow(ctx, 214 + sway, 334, 78, 22, 1.8, C.accent, 0.55 + 0.3 * m.glow);
      muscleGlow(ctx, 426 - sway, 334, 78, 22, 1.34, C.accent, 0.55 + 0.3 * m.glow);
      mxArrow(ctx, 530, 432, 530 + 8, 488, C.accent);
      mxCall(ctx, 508, 404, 'ходьба · Fat Gripz');
      mxSetBadge(env, desc.angleLabel, 6 + 4 * m.u);
    } else if (v === 'kb_hold') {
      const W = { x: 292, y: 448 - 6 * m.u };
      mxHangArm(ctx, { x: 268, y: 270 }, W, C.accent);
      drawKettlebell(ctx, W.x + 4, W.y + 38, Math.PI / 2, {});
      drawFist(ctx, W.x + 4, W.y + 10, 0, { palm: 'neutral', thumb: 'up' });
      mxCall(ctx, 430, 420, 'удержание · гиря');
      mxSetBadge(env, desc.angleLabel, 5 + 2 * m.u);
    } else {
      // Inch thick dumbbell hold
      const W = { x: 292, y: 446 - 8 * m.u };
      mxHangArm(ctx, { x: 268, y: 270 }, W, C.accent);
      drawDumbbell(ctx, W.x + 4, W.y + 96, 0, { thick: true, heavy: true, len: 88, plateW: 86, plateT: 26 });
      drawFist(ctx, W.x + 4, W.y + 16, 0, { palm: 'neutral', thumb: 'wrap' });
      mxCall(ctx, 468, 392, '78 кг · 2 3/8″');
      mxCall(ctx, 150, 420, 'DOH · одна рука', C.cyan);
      mxSetBadge(env, desc.angleLabel, 4 + 2 * m.u);
    }
    return;
  }
  // Standing deadlift/hold/bar/handle variants
  const isBar =
    v === 'thick_bar' ||
    v === 'fat_gripz_bar' ||
    v === 'std_bar' ||
    v === 'apollon_axle' ||
    v === 'apollon_axle_fat_gripz' ||
    v === 'apollon_axle_paused_pull' ||
    v === 'fat_bar_deadlift' ||
    v === 'double_overhand_barbell_dl';
  const isTwoHand =
    isBar ||
    v === 'rolling_pull_2h' ||
    v === 'apollon_axle_fat_gripz' ||
    v === 'apollon_axle_paused_pull' ||
    v === 'fat_gripz_bar' ||
    v === 'std_bar' ||
    v === 'fat_bar_deadlift' ||
    v === 'double_overhand_barbell_dl';
  drawStandingBody(ctx, isBar ? 286 : 236, 254, {});
  floorShadow(ctx, 286, 492, 190, 16, 0.46);
  if (isBar) {
    const barY = 428 - lift;
    const S1 = { x: 260, y: 266 };
    const S2 = { x: 312, y: 266 };
    const W1 = { x: 206, y: barY - 8 };
    const W2 = { x: 366, y: barY - 8 };
    drawLimb(ctx, S1.x, S1.y, 240, 344, 25, 21, { bulge: 4 });
    drawLimb(ctx, 240, 344, W1.x, W1.y, 21, 16, { bulge: 2 });
    drawLimb(ctx, S2.x, S2.y, 332, 344, 25, 21, { bulge: 4 });
    drawLimb(ctx, 332, 344, W2.x, W2.y, 21, 16, { bulge: 2 });
    drawBarbell(ctx, 286, barY + 12, Math.PI / 2, {
      len: 146,
      thick:
        v === 'std_bar' || v === 'double_overhand_barbell_dl'
          ? 13
          : v === 'fat_bar_deadlift' || v === 'apollon_axle_fat_gripz'
            ? 30
            : 24,
      plateW: 92,
      plateT: 23,
    });
    drawFist(ctx, W1.x, W1.y + 2, 0, { palm: 'down', thumb: 'wrap' });
    drawFist(ctx, W2.x, W2.y + 2, 0, { palm: 'down', thumb: 'wrap' });
    muscleGlow(ctx, lerp(W1.x, 240, 0.5), lerp(W1.y, 344, 0.5), 94, 22, 1.12, C.accent, 0.5 + 0.4 * m.glow);
    muscleGlow(ctx, lerp(W2.x, 332, 0.5), lerp(W2.y, 344, 0.5), 94, 22, 1.92, C.accent, 0.5 + 0.4 * m.glow);
    mxArrow(ctx, 486, barY + 40, 486, barY + 40 - 38 * m.u - 6, C.accent);
    mxCall(ctx, 486, barY + 66, v === 'apollon_axle_paused_pull' ? 'пауза 2 с вверху' : 'DOH · без лямок');
    mxCall(
      ctx,
      146,
      300,
      v === 'apollon_axle'
        ? '51 мм (2″)'
        : v === 'fat_bar_deadlift'
          ? '50 мм Fat Bar'
          : v === 'fat_gripz_bar' || v === 'apollon_axle_fat_gripz'
            ? 'Fat Gripz'
            : 'DOH · гриф',
      C.cyan,
    );
    mxSetBadge(env, desc.angleLabel, 6 + lift * 0.5);
    return;
  }
  // rolling handle / thick handle / vertical pipe
  const S = { x: 244, y: 268 };
  const W = { x: 254, y: 448 - lift };
  drawLimb(ctx, S.x, S.y, 240, 344, 25, 22, { bulge: 4 });
  drawSleeveOnUpperArm(ctx, S, { x: 240, y: 344 }, 0.34);
  drawLimb(ctx, 240, 344, W.x, W.y, 22, 17, { bulge: 3 });
  if (v === 'vertical_pipe') {
    mxThickHandle(ctx, W.x + 4, 336, 20, 320, { spin: 0 });
    drawFist(ctx, W.x + 4, W.y + 6, 0, { palm: 'down', thumb: 'wrap' });
    mxCall(ctx, 470, 372, 'труба · без вращения');
  } else if (v === 'rolling_pull' || v === 'rolling_pull_2h') {
    const hx = W.x + 4;
    const hy = W.y + 30;
    mxThickHandle(ctx, hx, hy, 24, 112, { spin: m.dir >= 0 ? m.u : 1 - m.u });
    drawFist(ctx, hx, hy - 14, 0, { palm: 'down', thumb: desc.thumbless ? 'out' : 'wrap' });
    if (isTwoHand) drawFist(ctx, hx, hy + 26, 0, { palm: 'down', thumb: 'wrap' });
    // weight plate to the side (visible above the bottom HUD)
    const plateX = hx + 86;
    const plateY = hy + 2;
    drawStrap(
      ctx,
      [
        [hx + 20, hy + 10],
        [plateX - 18, plateY + 22],
        [plateX - 6, plateY - 2],
      ],
      { lw: 6, color: C.strap },
    );
    drawHangingWeight(ctx, plateX + 8, plateY, 28, { label: '' });
    mxCall(ctx, 454, hy - 18, desc.thumbless ? 'thumbless · 4 пальца' : 'DOH · вращение ручки');
    mxArrow(ctx, 344, hy + 94, 344, hy + 94 - 26 * m.u - 4, C.cyan);
  } else {
    // thick handle pull (raptor / generic)
    const hx = W.x + 4;
    const hy = W.y + 30;
    mxThickHandle(ctx, hx, hy, 26, 104, { spin: 0 });
    drawFist(ctx, hx, hy - 8, 0, { palm: 'down', thumb: desc.thumbless ? 'out' : 'wrap' });
    drawHangingWeight(ctx, hx, hy + 102, 32, { label: '' });
    mxCall(ctx, 456, hy - 14, desc.tag || 'толстый хват');
  }
  muscleGlow(ctx, lerp(240, W.x, 0.55), lerp(344, W.y, 0.55), 104, 24, 1.55, C.accent, 0.5 + 0.42 * m.glow);
  mxSetBadge(env, desc.angleLabel, v.includes('rolling') ? (m.u * 90) % 91 : 6 + lift * 0.5);
}

/* ── GRIP PINCH (15) ───────────────────────────────────────────────────── */
function drawMxGripPinch(ctx, env) {
  const { desc, m } = env;
  const v = desc.variant || 'block2h';
  const lift = 12 * m.u;
  drawStandingBody(ctx, 124, 262, {});
  floorShadow(ctx, 300, 492, 200, 14, 0.42);
  // arm reaching to the implement
  const S = { x: 142, y: 270 };
  const E = { x: 186, y: 384 };
  const targetX =
    v === 'block2h' || v === 'saxon2h' || v === 'plates2h' ? 396 : v === 'hub' || v === 'cone' ? 390 : 372;
  const targetY =
    v === 'plate1h' || v === 'plates2h' ? 330 - lift : v === 'hub' || v === 'cone' ? 338 - lift : 338 - lift;
  const W = { x: targetX - 62, y: targetY - 22 };
  const foreAng = Math.atan2(W.y - E.y, W.x - E.x);
  drawLimb(ctx, S.x, S.y, E.x, E.y, 25, 22, { bulge: 5 });
  drawLimb(ctx, E.x, E.y, W.x, W.y, 22, 18, { bulge: 3 });
  const handAng = 0.06;
  const FC = { x: W.x + 34, y: W.y + 2 };
  const isBlock = v === 'block2h' || v === 'block1h';
  const isPlates = v === 'plate1h' || v === 'plates2h';
  const isSaxon = v === 'saxon1h' || v === 'saxon2h';
  if (isPlates) {
    drawPlateFace(ctx, targetX + 18, targetY + 26, 72, { slots: true, label: '' });
    drawPlateFace(ctx, targetX + 36, targetY + 22, 66, { slots: true, label: '' });
  } else if (isBlock) {
    drawBlock(ctx, targetX + 16, targetY + 26, 92, 104, { kind: desc.blockKind || 'wood', r: 12 });
  } else if (isSaxon) {
    // thick steel Saxon bar held by pinch on vertical faces
    drawBlock(ctx, targetX + 16, targetY + 26, 168, 46, { kind: 'rubber', r: 10 });
    ctx.save();
    ctx.fillStyle = rgba(C.accent, 0.85);
    ctx.font = f(800, 10);
    ctx.textAlign = 'center';
    ctx.fillText('SAXON 3″', targetX + 16, targetY + 30);
    ctx.restore();
  } else if (v === 'hub') {
    drawHubImplement(ctx, targetX + 12, targetY + 28, 74, { label: 'HUB' });
  } else if (v === 'cone') {
    drawCone(ctx, targetX + 12, targetY + 26, 44, 84, 118, {});
  }
  // pinching hand: fingers on far side, thumb on near side
  drawFist(ctx, FC.x, FC.y, handAng, { palm: 'neutral', thumb: 'out' });
  // thumb pad overlay (front) + fingertips (behind)
  ctx.save();
  glow(ctx, FC.x + 42, FC.y - 16, 20, 16, C.accent, 0.45 + 0.3 * m.glow);
  ctx.fillStyle = 'rgba(255,217,184,0.92)';
  rr(ctx, FC.x + 32, FC.y - 24, 22, 13, 6.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(50,24,10,0.6)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
  if (v === 'block2h' || v === 'saxon2h' || v === 'plates2h') {
    // second hand (behind, slightly elevated)
    drawFist(ctx, FC.x + 30, FC.y - 40, handAng - 0.04, { palm: 'neutral', thumb: 'wrap', scale: 0.92 });
  }
  // pinch compression arrows
  const aY = FC.y;
  mxArrow(ctx, targetX - 18, aY - 66, targetX + 24, aY - 62, C.cyan);
  mxArrow(ctx, targetX - 18, aY + 74, targetX + 24, aY + 70, C.cyan);
  mxCall(ctx, targetX + 2, 200, 'большой палец ↔ 4 пальца');
  mxCall(ctx, 452, 430 - lift, desc.tag || 'щипок', C.accent);
  muscleGlow(ctx, lerp(E.x, W.x, 0.5), lerp(E.y, W.y, 0.5), 86, 22, foreAng, C.accent, 0.52 + 0.4 * m.glow);
  mxArrow(ctx, 524, 378, 524, 378 - 26 * m.u - 4, C.accent);
  mxSetBadge(env, desc.angleLabel, 24 - 12 * m.u);
}

/* ── GRIP CRUSH (9) ────────────────────────────────────────────────────── */
function drawMxGripCrush(ctx, env) {
  const { desc, m } = env;
  const v = desc.variant || 'coc';
  drawForearmBench(ctx, env);
  const st = STAGE();
  const E = { x: st.E.x, y: st.E.y + 4 };
  const W = { x: st.W.x - 8, y: st.W.y + 2 };
  drawLimb(ctx, E.x, E.y, W.x, W.y, 21, 16, { bulge: 3 });
  const handAng = 0.04;
  const FC = { x: W.x + 34, y: W.y + 2 };
  const still = Math.max(0.04, 1 - m.u); // 1 = fully open, 0 = closed
  const open = v === 'silver' ? Math.min(0.5, 0.24 + 0.22 * (1 - m.u)) : still;
  const gx = FC.x + 30;
  const gy = FC.y + 8;
  const geo = drawGripper(ctx, gx, gy, -0.06, open, { len: 132 });
  // hand wraps one handle (fingers around lower/upper grip)
  drawFist(ctx, geo.gripA.x + 2, geo.gripA.y, -0.06, { palm: 'neutral', thumb: 'wrap' });
  // thumb/finger pressure glow
  glow(ctx, geo.gripA.x + 8, geo.gripA.y, 20, 18, C.accent, 0.35 + 0.45 * m.u);
  if (v === 'silver') {
    // Silver Bullet: small weight hung from spring by pin/strap
    const pin = { x: gx + 8, y: gy + 8 };
    drawStrap(
      ctx,
      [
        [pin.x, pin.y],
        [pin.x + 10, pin.y + 30],
        [pin.x + 4, pin.y + 58],
      ],
      { lw: 5, color: C.strap },
    );
    drawHangingWeight(ctx, pin.x + 4, pin.y + 92, 24, { label: 'SB' });
    mxCall(ctx, 500, 262, 'Silver Bullet · удержание');
  } else {
    mxCall(ctx, 506, 250, desc.level ? `CoC ${desc.level}` : 'эспандер · закрытие');
  }
  // closing arc between handles
  const a0 = -0.06 + geo.thA;
  const a1 = -0.06 + geo.thB;
  mxArc(ctx, gx, gy, 58, a0, a1, `${Math.round(open * 32)}°`, C.cyan);
  mxArrow(ctx, gx + 74, gy - 66, gx + 74 + 26 * m.dir, gy - 66 + 8 * m.dir, C.accent);
  muscleGlow(ctx, lerp(E.x, W.x, 0.5), lerp(E.y, W.y, 0.5) - 4, 100, 24, -0.05, C.accent, 0.45 + 0.5 * m.glow);
  mxCall(ctx, 188, 286, 'сжатие пальцев', C.cyan);
  mxSetBadge(env, desc.angleLabel, open * 32);
}

/* ── SIDE PRESS (12) ───────────────────────────────────────────────────── */
function mxTableArm(ctx, E, foreAng, opts = {}) {
  const Lf = opts.Lf ?? 196;
  const W = { x: E.x + Math.cos(foreAng) * Lf, y: E.y + Math.sin(foreAng) * Lf };
  const S = opts.S || { x: 128, y: 398 };
  drawLimb(ctx, S.x, S.y, E.x, E.y, 26, 23, { bulge: 5 });
  drawSleeveOnUpperArm(ctx, S, E, 0.28);
  drawLimb(ctx, E.x, E.y, W.x, W.y, 23, 18, { bulge: 3 });
  const handAng = foreAng;
  const FC = { x: W.x + Math.cos(handAng) * 29, y: W.y + Math.sin(handAng) * 29 };
  return { S, W, FC, handAng, foreAng, Lf };
}

function drawMxSidePress(ctx, env) {
  const { desc, m } = env;
  const v = desc.variant || 'table';
  const isPress = v === 'press' || v === 'press_lock';
  const isLandmine = v === 'landmine';
  const isMachine = v === 'table_machine';
  drawStandingBody(ctx, 84, 304, {});
  drawArmTable(ctx);
  const pad = TABLE_GEO.pad;
  const E = { x: TABLE_GEO.elbow.x - (isPress ? 0 : 6 * m.u), y: TABLE_GEO.elbow.y + (isPress ? 0 : 2) };
  let foreAng;
  let degVal;
  if (isPress) {
    // triceps press chain: elbow extends from flexed to locked
    const elbowDeg = lerp(112, 28, m.u);
    degVal = elbowDeg;
    foreAng = -rad(elbowDeg);
  } else {
    // side pressure: forearm leans outward from upright over pad
    const pressDeg = lerp(0, 38, m.u);
    degVal = pressDeg;
    foreAng = -rad(84 - pressDeg);
  }
  const geom = mxTableArm(ctx, E, foreAng, { S: { x: 132, y: 402 }, Lf: isPress ? 178 : 188 });
  const { W, FC, handAng } = geom;
  // implement at hand
  if (isPress && v === 'press_lock') {
    drawBarbell(ctx, FC.x, FC.y, Math.PI / 2, { len: 58, thick: 18, plateW: 50, plateT: 16 });
  } else if (v === 'table_db') {
    drawDumbbell(ctx, FC.x, FC.y + 34, handAng + Math.PI / 2, { len: 52, heavy: true });
    mxCall(ctx, 520, 240, 'гантель · RIR ≥ 2');
  } else if (isLandmine) {
    // landmine bar anchored bottom-left to hand
    const anchor = { x: 118, y: 474 };
    const d = Math.hypot(anchor.x - FC.x, anchor.y - FC.y);
    const a = Math.atan2(anchor.y - FC.y, anchor.x - FC.x);
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(FC.x, FC.y);
    ctx.stroke();
    ctx.strokeStyle = steelGradV(ctx, 0, 11);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(FC.x, FC.y);
    ctx.stroke();
    ctx.restore();
    drawPlateFace(ctx, anchor.x - Math.cos(a) * 16, anchor.y - Math.sin(a) * 16, 34, {});
    mxCall(ctx, 518, 250, 'лэндмайн · RIR ≥ 2');
  } else {
    // strap/cable/band around hand + table pressure
    drawHandle(ctx, FC.x + 6, FC.y, handAng, { kind: 'bar', len: 24 });
    if (v === 'table_band' || v === 'table_iso') {
      drawBand(
        ctx,
        [
          [FC.x + 14, FC.y + 6],
          [360, 452],
          [548, 468],
        ],
        { glow: 0.4 + 0.4 * m.glow, lw: 10 },
      );
      drawAnchor(ctx, 560, 470, {});
    } else if (v === 'table' || v === 'side_belt_table') {
      drawStrap(
        ctx,
        [
          [FC.x, FC.y],
          [310, 404],
          [pad.x + pad.w + 2, 398],
        ],
        { lw: 8, color: C.strap },
      );
    }
    if (v === 'table_machine') {
      drawMachinePillar(ctx, 560, 176, 30, 286, {});
      drawCable(
        ctx,
        [
          [FC.x + 18, FC.y],
          [468, 330],
          [560, 340],
        ],
        { lw: 4.4, glow: 0.3 },
      );
    }
  }
  // fist (hook/press lock)
  drawFist(ctx, FC.x, FC.y, handAng, { palm: 'down', thumb: 'wrap' });
  if (v === 'table_db' || isPress || isLandmine) {
    // hand already on implement; no extra rig
  } else if (
    v === 'table' ||
    v === 'table_iso' ||
    v === 'table_band' ||
    v === 'side_belt_table' ||
    v === 'table_machine'
  ) {
    // pressure vector sideways toward peg/pin side
    mxArrow(ctx, W.x + 20, W.y - 48, W.x + 62 + 16 * m.u, W.y - 66, C.accent);
    mxCall(ctx, 486, 314, 'давление вбок');
  }
  // elbow/pressure angle arc
  if (isPress) {
    mxArc(ctx, E.x, E.y, 62, -Math.PI, foreAng, `${Math.round(degVal)}°`, C.cyan);
  } else {
    mxArc(ctx, E.x, E.y, 66, -Math.PI / 2, foreAng, `${Math.round(degVal)}°`, C.accent);
    mxCall(ctx, 176, 300, 'локоть на подушке', C.cyan);
  }
  muscleGlow(ctx, lerp(E.x, W.x, 0.42), lerp(E.y, W.y, 0.42), 104, 26, foreAng, C.accent, 0.48 + 0.28 * m.glow);
  if (isPress) {
    muscleGlow(
      ctx,
      lerp(132, E.x, 0.62),
      lerp(402, E.y, 0.62),
      84,
      28,
      Math.atan2(E.y - 402, E.x - 132),
      C.violet,
      0.5 + 0.4 * m.glow,
    );
  }
  mxSetBadge(env, desc.angleLabel, degVal);
}

/* ── BACK DRAG (8) ─────────────────────────────────────────────────────── */
function drawMxBenchRow(ctx, env) {
  const { desc, m } = env;
  const elbowDeg = lerp(162, 58, m.u);
  // incline bench (pad tilted), chest supported
  ctx.save();
  ctx.translate(286, 372);
  ctx.rotate(-0.62);
  drawPad(ctx, -120, -28, 240, 56, 22, { shadowBlur: 16, shadowY: 8 });
  ctx.restore();
  drawBenchFrame(ctx, 168, 392, 244, 30, { legH: 62 });
  // torso lying on pad (jersey + head)
  ctx.save();
  ctx.translate(284, 356);
  ctx.rotate(-0.62);
  rr(ctx, -92, -42, 196, 70, 30);
  const tg = ctx.createLinearGradient(0, -42, 0, 28);
  tg.addColorStop(0, '#3b5d8f');
  tg.addColorStop(0.5, '#294772');
  tg.addColorStop(1, '#12233c');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(5,10,18,0.8)';
  ctx.stroke();
  ctx.restore();
  drawHead(ctx, 396, 280, 22, {});
  // hanging/rowing arm
  const S = { x: 340, y: 322 };
  const a1 = lerp(rad(84), rad(10), m.u * 0.65);
  const a2 = lerp(rad(88), rad(-52), m.u); // upper arm swings back
  const E = { x: S.x + Math.cos(a1) * 86, y: S.y + Math.sin(a1) * 86 };
  const foreAng = Math.atan2(S.y + 156 - E.y + lerp(40, -64, m.u), S.x + 66 - S.x - lerp(12, 22, m.u));
  // simpler explicit: forearm ends from straight down to rowed to hip
  const W = {
    x: E.x + Math.cos(lerp(rad(78), rad(-108), m.u)) * 96,
    y: E.y + Math.sin(lerp(rad(78), rad(-108), m.u)) * 96,
  };
  const fa = Math.atan2(W.y - E.y, W.x - E.x);
  drawLimb(ctx, S.x, S.y, E.x, E.y, 23, 21, { bulge: 4 });
  drawLimb(ctx, E.x, E.y, W.x, W.y, 21, 16, { bulge: 3 });
  const FC = { x: W.x + Math.cos(fa) * 26, y: W.y + Math.sin(fa) * 26 };
  drawDumbbell(ctx, FC.x, FC.y + 34, fa + Math.PI / 2, { len: 50 });
  drawFist(ctx, FC.x, FC.y, fa, { palm: 'up', thumb: 'wrap' });
  muscleGlow(ctx, 322, 344, 100, 26, 0.25, C.accent, 0.5 + 0.4 * m.glow);
  mxArc(ctx, E.x, E.y, 44, Math.PI / 2, fa + (fa < -Math.PI / 2 ? TAU : 0), `${Math.round(elbowDeg)}°`, C.cyan);
  mxArrow(ctx, 470, 398, 470 - 34 * m.u, 398 - 16 * m.u, C.accent);
  mxCall(ctx, 506, 286, 'грудь на скамье · супинация');
  mxSetBadge(env, desc.angleLabel, elbowDeg);
}

function drawMxBackDrag(ctx, env) {
  const { desc, m } = env;
  const v = desc.variant || 'table_belt';
  if (v === 'bench_db') return drawMxBenchRow(ctx, env);
  const isLandmine = v === 'landmine';
  const isSeated = v === 'seated_cable';
  const isKb = v === 'table_kb';
  drawStandingBody(ctx, 84, 304, {});
  drawArmTable(ctx);
  const drag = 16 * m.u;
  const E = { x: TABLE_GEO.elbow.x - drag * 0.7, y: TABLE_GEO.elbow.y - drag * 0.15 };
  // forearm from forward to pulled back toward hip/shoulder
  const foreAng = lerp(rad(-24), rad(-98), m.u);
  const geom = mxTableArm(ctx, E, foreAng, { S: { x: 128 - drag * 0.3, y: 402 }, Lf: 184 });
  const { W, FC, handAng } = geom;
  // implement / rig
  if (isLandmine) {
    const anchor = { x: 132, y: 480 };
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(FC.x, FC.y);
    ctx.stroke();
    ctx.strokeStyle = steelGradV(ctx, 0, 11);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(FC.x, FC.y);
    ctx.stroke();
    ctx.restore();
    drawPlateFace(ctx, anchor.x - 4, anchor.y - 4, 32, {});
    mxCall(ctx, 516, 250, 'лэндмайн · супинация');
  } else if (isSeated) {
    // seated row: low pulley + weight stack at right
    drawMachinePillar(ctx, 560, 190, 30, 280, {});
    const st = drawWeightStack(ctx, 536, 286, 46, 160, { lift: 12 * m.u, plates: 6 });
    drawPulley(ctx, 546, 386, 14, {});
    drawCable(
      ctx,
      [
        [FC.x + 6, FC.y + 4],
        [466, 398],
        [546, 388],
      ],
      { lw: 4.4, glow: 0.35 },
    );
    drawHandle(ctx, FC.x, FC.y, handAng, { kind: 'dhandle' });
    mxCall(ctx, 500, 232, 'нижний блок · к бедру');
  } else if (isKb) {
    drawKettlebell(ctx, FC.x + 6, FC.y + 44, handAng + Math.PI / 2, {});
    mxCall(ctx, 514, 250, 'гиря · супинация');
  } else if (v === 'table_band' || v === 'table_band_iso') {
    drawBand(
      ctx,
      [
        [FC.x + 6, FC.y + 4],
        [lerp(FC.x, 560, 0.5) + 10, 440],
        [556, 468],
      ],
      { glow: 0.4 + 0.45 * m.glow, lw: 10 },
    );
    drawAnchor(ctx, 560, 470, {});
  } else {
    // strap around wrist + cable/weight (back pressure)
    drawStrap(
      ctx,
      [
        [FC.x, FC.y],
        [FC.x + 22, FC.y + 8],
        [W.x + 6, W.y + 10],
      ],
      { lw: 7, color: C.strap },
    );
    drawPulleyRig(ctx, 592, 420, 14, { anchor: 'bottom' });
    drawCable(
      ctx,
      [
        [FC.x + 10, FC.y + 8],
        [498, 408],
        [592, 424],
      ],
      { lw: 4.2, glow: 0.3 },
    );
    drawHangingWeight(ctx, 592, 478, 22, { label: '' });
    mxCall(ctx, 512, 252, desc.tag || 'ремень · тяга к бедру');
  }
  drawFist(ctx, FC.x, FC.y, handAng, { palm: 'up', thumb: 'wrap' });
  // pull direction arrow toward hip/self (left-down)
  mxArrow(ctx, FC.x + 38, FC.y + 44, FC.x + 38 - 46 * m.u - 8, FC.y + 44 + 12 * m.u, C.accent);
  mxCall(ctx, 164, 292, 'тяга к бедру', C.cyan);
  // lat / back highlight on torso
  glow(ctx, 118, 348, 54, 62, C.accent, 0.28 + 0.32 * m.glow);
  muscleGlow(ctx, lerp(E.x, W.x, 0.5), lerp(E.y, W.y, 0.5), 92, 24, foreAng, C.accent, 0.46 + 0.32 * m.glow);
  if (v === 'table_band_iso') mxCall(ctx, 520, 290, 'изометрия 15–25 с', C.cyan);
  mxSetBadge(env, desc.angleLabel, lerp(0, 78, m.u));
}

/* ── SHOULDER ROTATION (5) ─────────────────────────────────────────────── */
function drawMxShoulder(ctx, env) {
  const { desc, m } = env;
  const isER = desc.dir === 'er';
  const lying = desc.variant === 'side_lying';
  let S, E, foreAng;
  if (lying) {
    // lying on side on bench: torso horizontal, elbow at side, forearm rotates around shoulder
    drawPad(ctx, 96, 352, 256, 74, 24, {});
    ctx.save();
    ctx.translate(214, 344);
    ctx.rotate(-0.06);
    rr(ctx, -98, -36, 196, 62, 28);
    const tg = ctx.createLinearGradient(0, -36, 0, 26);
    tg.addColorStop(0, '#3b5d8f');
    tg.addColorStop(0.55, '#294772');
    tg.addColorStop(1, '#12233c');
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(5,10,18,0.8)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
    drawHead(ctx, 106, 310, 22, { face: 1 });
    S = { x: 262, y: 330 };
    E = { x: 276, y: 414 };
    const sweep = lerp(0, 1, m.u);
    foreAng = isER ? lerp(rad(45), rad(-33), sweep) : lerp(rad(-33), rad(45), sweep);
    const W = { x: E.x + Math.cos(foreAng) * 108, y: E.y + Math.sin(foreAng) * 108 };
    drawLimb(ctx, S.x, S.y, E.x, E.y, 25, 22, { bulge: 5 });
    drawSleeveOnUpperArm(ctx, S, E, 0.3);
    drawLimb(ctx, E.x, E.y, W.x, W.y, 21, 16, { bulge: 3 });
    const FC = { x: W.x + Math.cos(foreAng) * 26, y: W.y + Math.sin(foreAng) * 26 };
    drawDumbbell(ctx, FC.x, FC.y + 24, foreAng + Math.PI / 2, { len: 46 });
    drawFist(ctx, FC.x, FC.y, foreAng, { palm: 'neutral', thumb: 'up' });
    mxArc(ctx, E.x, E.y, 48, rad(isER ? 45 : -33), foreAng, `${Math.round(78 * sweep)}°`, C.cyan);
    mxCall(ctx, 460, 250, isER ? 'наружная ротация' : 'внутренняя ротация');
    mxCall(ctx, 470, 438, 'лёжа на боку · локоть 90°');
    muscleGlow(ctx, 250, 350, 72, 28, 0.2, C.accent, 0.5 + 0.35 * m.glow);
    floorShadow(ctx, 224, 492, 150, 12, 0.35);
    mxSetBadge(env, desc.angleLabel, 78 * m.u);
    return;
  }
  // standing elbow 90° at side
  drawStandingBody(ctx, 240, 268, {});
  floorShadow(ctx, 240, 492, 120, 13, 0.42);
  S = { x: 256, y: 280 };
  E = { x: 268, y: 382 };
  // forearm starts forward (right) and rotates out (up) or in (down/in)
  const sweep = lerp(0, 1, m.u);
  foreAng = isER ? lerp(rad(-6), rad(-62), sweep) : lerp(rad(-6), rad(56), sweep);
  const Lf = 132;
  const W = { x: E.x + Math.cos(foreAng) * Lf, y: E.y + Math.sin(foreAng) * Lf };
  const FC = { x: W.x + Math.cos(foreAng) * 28, y: W.y + Math.sin(foreAng) * 28 };
  drawLimb(ctx, S.x, S.y, E.x, E.y, 25, 22, { bulge: 5 });
  drawSleeveOnUpperArm(ctx, S, E, 0.32);
  drawLimb(ctx, E.x, E.y, W.x, W.y, 21, 17, { bulge: 3 });
  // rig behind hand
  if (env.ex.equipment === 'band') {
    drawBand(
      ctx,
      [
        [FC.x + 4, FC.y + 4],
        [478, 430],
        [556, 468],
      ],
      { glow: 0.42 + 0.4 * m.glow, lw: 10 },
    );
    drawAnchor(ctx, 560, 470, {});
  } else {
    drawMachinePillar(ctx, 556, 186, 34, 286, {});
    const st = drawWeightStack(ctx, 528, 272, 52, 170, { lift: 12 * m.u, plates: 7 });
    drawPulley(ctx, 522, 372, 14, {});
    drawCable(
      ctx,
      [
        [FC.x + 4, FC.y + 4],
        [452, 406],
        [520, 374],
        [st.cx, st.topY + 4],
      ],
      { lw: 4.2, glow: 0.3 },
    );
  }
  drawHandle(ctx, FC.x, FC.y, foreAng + Math.PI / 2, { kind: 'dhandle' });
  drawFist(ctx, FC.x, FC.y, foreAng, { palm: 'neutral', thumb: 'up' });
  // rotation guide arc around elbow
  mxArc(ctx, E.x, E.y, 58, rad(-6), foreAng, `${Math.round(deg(foreAng) - -6)}°`, C.cyan);
  mxArrow(ctx, E.x + 150, E.y - 4, E.x + 150 + (isER ? 0 : 0), E.y - 4 + (isER ? -22 : 22) * m.dir, C.accent);
  mxCall(ctx, 170, 320, 'локоть 90° у корпуса', C.cyan);
  mxCall(ctx, 464, 286, isER ? 'наружу · ER' : 'внутрь · IR');
  glow(ctx, 246, 300, 38, 34, isER ? C.accent : C.violet, 0.35 + 0.35 * m.glow);
  mxSetBadge(env, desc.angleLabel, Math.abs(deg(foreAng) + 6));
}

/* ── CORE / ANTI-ROTATION (3) ──────────────────────────────────────────── */
function drawMxHangingKneeRaise(ctx, env) {
  const { m } = env;
  // pull-up bar
  ctx.save();
  ctx.strokeStyle = '#101b2c';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(92, 168);
  ctx.lineTo(572, 168);
  ctx.stroke();
  ctx.strokeStyle = '#a8bbd2';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(92, 168);
  ctx.lineTo(572, 168);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(100, 163);
  ctx.lineTo(564, 163);
  ctx.stroke();
  ctx.restore();
  const lift = 120 * m.u; // knees rise
  const hip = { x: 330, y: 342 };
  // torso + head hanging
  drawLimb(ctx, 330, 252, 330, 336, 31, 27, { bulge: 4 });
  drawHead(ctx, 326, 210, 23, {});
  // arms up to bar
  drawLimb(ctx, 304, 258, 280, 192, 22, 18, { bulge: 4 });
  drawLimb(ctx, 280, 192, 294, 172, 18, 16, { bulge: 2 });
  drawLimb(ctx, 356, 258, 380, 192, 22, 18, { bulge: 4 });
  drawLimb(ctx, 380, 192, 366, 172, 18, 16, { bulge: 2 });
  drawFist(ctx, 296, 170, -Math.PI / 2, { palm: 'down', thumb: 'wrap' });
  drawFist(ctx, 364, 170, -Math.PI / 2, { palm: 'down', thumb: 'wrap' });
  // legs: knees bend & rise toward 90°
  const thighAng = lerp(rad(74), rad(-12), m.u);
  const shinAng = lerp(rad(86), rad(26), m.u);
  const K = { x: hip.x + Math.cos(thighAng) * 92, y: hip.y + Math.sin(thighAng) * 92 };
  const A = { x: K.x + Math.cos(shinAng) * 86, y: K.y + Math.sin(shinAng) * 86 };
  drawLimb(ctx, hip.x, hip.y, K.x, K.y, 28, 22, { bulge: 4 });
  drawLimb(ctx, K.x, K.y, A.x, A.y, 21, 15, { bulge: 2 });
  jointMarker(ctx, K.x, K.y, C.cyan);
  // abs glow
  muscleGlow(ctx, 330, 300, 90, 30, -1.57, C.accent, 0.42 + 0.5 * m.glow);
  mxArrow(ctx, 450, 344, 450 - 2, 344 - 64 * m.u - 8, C.accent);
  mxCall(ctx, 466, 288, 'подъём коленей в висе');
  mxArc(ctx, K.x, K.y, 40, 0, rad(lerp(86, 12, m.u)), `${Math.round(lerp(86, 12, m.u))}°`, C.cyan);
  floorShadow(ctx, 330, 500, 120, 12, 0.3);
  mxSetBadge(env, 'ПОДЪЁМ КОЛЕНЕЙ', 96 * m.u);
}

function drawMxCore(ctx, env) {
  const { ex, desc, m } = env;
  if (ex.id === 'hanging_knee_raise') return drawMxHangingKneeRaise(ctx, env);
  const band = desc.variant === 'band';
  drawStandingBody(ctx, 250, 258, {});
  floorShadow(ctx, 250, 492, 132, 14, 0.42);
  // arms pressing out in front, holding cable/band handle
  const S1 = { x: 236, y: 272 };
  const S2 = { x: 264, y: 272 };
  const out = 8 * m.u;
  const hand = { x: 360 + out, y: 330 };
  drawLimb(ctx, S1.x, S1.y, 282, 302, 23, 20, { bulge: 3 });
  drawLimb(ctx, 282, 302, hand.x - 10, hand.y - 8, 20, 16, { bulge: 2 });
  drawLimb(ctx, S2.x, S2.y, 306, 314, 23, 20, { bulge: 3 });
  drawLimb(ctx, 306, 314, hand.x - 4, hand.y + 4, 20, 16, { bulge: 2 });
  if (band) {
    drawBand(
      ctx,
      [
        [hand.x + 12, hand.y],
        [440, 404],
        [540, 466],
      ],
      { glow: 0.42 + 0.45 * m.glow, lw: 10, color: C.band },
    );
    drawAnchor(ctx, 552, 470, {});
  } else {
    drawMachinePillar(ctx, 558, 190, 32, 282, {});
    const st = drawWeightStack(ctx, 532, 280, 50, 162, { lift: 10 * m.u, plates: 7 });
    drawPulley(ctx, 524, 356, 14, {});
    drawCable(
      ctx,
      [
        [hand.x + 14, hand.y],
        [458, 372],
        [520, 360],
        [st.cx, st.topY + 4],
      ],
      { lw: 4.2, glow: 0.3 },
    );
  }
  drawHandle(ctx, hand.x, hand.y + 2, -0.28, { kind: 'dhandle' });
  drawFist(ctx, hand.x - 2, hand.y - 2, -0.2, { palm: 'down', thumb: 'wrap' });
  // side pull arrow + anti-rotation counter arrow
  mxArrow(ctx, 490, 366, 490 - 26 * m.u - 6, 366, C.accent);
  mxArrow(ctx, 206, 310, 206 + 8, 310 - 38, C.cyan);
  // stable torso indicator: vertical axis line + slight anti-rotation arc (≈2°)
  ctx.save();
  ctx.strokeStyle = rgba(C.cyan, 0.7);
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(250, 256);
  ctx.lineTo(250, 432);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  mxArc(ctx, 250, 428, 40, rad(-98), rad(-94 + 2 * m.u), `${(2 * m.u).toFixed(1)}°`, C.cyan);
  mxCall(ctx, 144, 348, 'корпус не вращается', C.cyan);
  mxCall(ctx, 450, 240, desc.tag || 'антиротация');
  muscleGlow(ctx, 250, 352, 110, 38, -1.57, C.accent, 0.34 + 0.3 * m.glow);
  mxSetBadge(env, desc.angleLabel, 2.4 * m.u);
}

/* ── THUMB (2) ─────────────────────────────────────────────────────────── */
function drawMxThumb(ctx, env) {
  const { desc, m } = env;
  const opposition = desc.variant === 'opposition';
  drawForearmBench(ctx, env);
  const st = STAGE();
  const E = { x: st.E.x, y: st.E.y + 4 };
  const W = { x: st.W.x - 6, y: st.W.y + 2 };
  drawLimb(ctx, E.x, E.y, W.x, W.y, 21, 16, { bulge: 3 });
  const foreAng = -0.04;
  const spread = 0.22 + 0.26 * m.u;
  drawOpenHand(ctx, W.x, W.y, foreAng, {
    spread: opposition ? spread : 0.16,
    curls: opposition ? [0.32, 0.36, 0.42] : [0.62, 0.68, 0.74],
    thumb: opposition ? -0.28 + 0.34 * m.u : 0.05 + 0.24 * m.u,
    thumbCurl: opposition ? 0.35 : 0.58,
    scale: 1.12,
  });
  const tipX = W.x + Math.cos(foreAng) * 104 + 18;
  const tipY = W.y + Math.sin(foreAng) * 104 - 44;
  if (opposition) {
    drawBand(
      ctx,
      [
        [tipX, tipY],
        [470, 420],
        [548, 466],
      ],
      { glow: 0.42 + 0.42 * m.glow, lw: 9, color: C.band },
    );
    drawAnchor(ctx, 556, 470, {});
    mxArrow(ctx, tipX + 6, tipY - 8, tipX + 6 + 18 * m.u, tipY - 34, C.accent);
    mxCall(ctx, 490, 254, 'резина на большой палец');
    mxCall(ctx, 174, 286, 'оппозиция большого пальца', C.cyan);
  } else {
    drawBlock(ctx, W.x + 116, W.y + 4, 82, 86, { kind: 'rubber', r: 12 });
    // thumb pad pressed on the block face
    ctx.save();
    glow(ctx, W.x + 96, W.y - 26, 22, 18, C.accent, 0.45 + 0.35 * m.glow);
    ctx.fillStyle = 'rgba(255,217,184,0.95)';
    rr(ctx, W.x + 84, W.y - 34, 24, 15, 7.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(50,24,10,0.62)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    mxArrow(ctx, W.x + 150, W.y - 62, W.x + 150, W.y - 62 - 18 * m.u - 4, C.accent);
    mxCall(ctx, 486, 252, 'щипок большим · удержание 10 с');
    mxCall(ctx, 176, 286, 'большой палец сверху', C.cyan);
  }
  // highlight thumb with ring marker
  ctx.save();
  ctx.strokeStyle = rgba(C.cyan, 0.85);
  ctx.lineWidth = 2.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(tipX - 6, tipY + 10, 26, 0, TAU);
  ctx.stroke();
  ctx.restore();
  muscleGlow(ctx, lerp(E.x, W.x, 0.5), lerp(E.y, W.y, 0.5) - 2, 92, 22, foreAng, C.accent, 0.42 + 0.4 * m.glow);
  mxSetBadge(env, desc.angleLabel, lerp(10, 44, m.u));
}

/* ── LEGS ANCHOR: SPLIT SQUAT (1) ──────────────────────────────────────── */
function drawMxLegs(ctx, env) {
  const { desc, m } = env;
  const drop = 44 * m.u;
  const kneeDeg = lerp(170, 92, m.u);
  floorShadow(ctx, 320, 498, 220, 14, 0.45);
  // floor line
  ctx.save();
  ctx.strokeStyle = 'rgba(150,190,235,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 496);
  ctx.lineTo(584, 496);
  ctx.stroke();
  ctx.restore();
  const hip = { x: 306, y: 330 + drop };
  const kneeF = { x: 404, y: 386 + drop * 0.45 };
  const ankleF = { x: 414, y: 492 };
  const kneeB = { x: 230, y: 446 + drop * 0.2 };
  const toeB = { x: 190, y: 494 };
  // back leg (far, darker)
  ctx.save();
  ctx.globalAlpha *= 0.8;
  drawLimb(ctx, hip.x - 10, hip.y + 4, kneeB.x, kneeB.y, 30, 23, { bulge: 5 });
  drawLimb(ctx, kneeB.x, kneeB.y, toeB.x, toeB.y, 22, 15, { bulge: 3 });
  drawShoeAnchor(ctx, toeB.x - 8, toeB.y - 4, 'foot');
  ctx.restore();
  // front leg
  drawLimb(ctx, hip.x + 2, hip.y + 2, kneeF.x, kneeF.y, 32, 24, { bulge: 6 });
  drawLimb(ctx, kneeF.x, kneeF.y, ankleF.x, ankleF.y, 23, 15, { bulge: 3 });
  drawShoeAnchor(ctx, ankleF.x + 2, ankleF.y - 4, 'foot');
  jointMarker(ctx, kneeF.x, kneeF.y, C.cyan);
  // shorts / hip cap
  ctx.save();
  ctx.translate(hip.x - 2, hip.y);
  ctx.rotate(0.05);
  rr(ctx, -38, -28, 78, 54, 20);
  ctx.fillStyle = '#111b2d';
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,9,15,0.82)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  // torso jersey
  const ty = hip.y - 108;
  ctx.save();
  ctx.translate(hip.x - 4, ty);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 7;
  ctx.beginPath();
  ctx.moveTo(-34, 6);
  ctx.quadraticCurveTo(-44, 48, -36, 102);
  ctx.lineTo(36, 104);
  ctx.quadraticCurveTo(46, 50, 34, 4);
  ctx.quadraticCurveTo(0, -10, -34, 6);
  ctx.closePath();
  const tg = ctx.createLinearGradient(-40, 0, 40, 104);
  tg.addColorStop(0, '#3b5d8f');
  tg.addColorStop(0.5, '#294772');
  tg.addColorStop(1, '#10203a');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(5,10,18,0.82)';
  ctx.stroke();
  ctx.strokeStyle = rgba(C.accent, 0.85);
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-28, 16);
  ctx.quadraticCurveTo(-36, 56, -28, 94);
  ctx.stroke();
  ctx.restore();
  drawHead(ctx, hip.x - 2, ty - 30, 24, {});
  // arms holding dumbbells at the sides
  const shL = { x: hip.x - 44, y: ty + 18 };
  const elL = { x: hip.x - 60, y: ty + 82 };
  const haL = { x: hip.x - 58, y: hip.y - 6 };
  const shR = { x: hip.x + 40, y: ty + 18 };
  const elR = { x: hip.x + 54, y: ty + 82 };
  const haR = { x: hip.x + 52, y: hip.y - 6 };
  drawLimb(ctx, shL.x, shL.y, elL.x, elL.y, 23, 20, { bulge: 4 });
  drawLimb(ctx, elL.x, elL.y, haL.x, haL.y - 10, 20, 16, { bulge: 2 });
  drawLimb(ctx, shR.x, shR.y, elR.x, elR.y, 23, 20, { bulge: 4 });
  drawLimb(ctx, elR.x, elR.y, haR.x, haR.y - 10, 20, 16, { bulge: 2 });
  drawDumbbell(ctx, haL.x, haL.y + 40, 0, { len: 46, plateW: 42, plateT: 15 });
  drawDumbbell(ctx, haR.x, haR.y + 40, 0, { len: 46, plateW: 42, plateT: 15 });
  drawFist(ctx, haL.x, haL.y - 2, Math.PI, { palm: 'neutral', thumb: 'up' });
  drawFist(ctx, haR.x, haR.y - 2, Math.PI, { palm: 'neutral', thumb: 'up' });
  // highlights + cues
  muscleGlow(
    ctx,
    lerp(hip.x + 2, kneeF.x, 0.55),
    lerp(hip.y + 2, kneeF.y, 0.55),
    112,
    34,
    Math.atan2(kneeF.y - hip.y, kneeF.x - hip.x),
    C.accent,
    0.42 + 0.4 * m.glow,
  );
  glow(ctx, hip.x + 26, hip.y + 4, 34, 30, C.accent, 0.3 + 0.3 * m.glow);
  const down = m.phase === 1 ? 1 : m.phase === 3 ? -1 : 0;
  mxArrow(ctx, 500, 340, 500, 340 + 44 * (down || 1) * (m.phase === 2 ? 0.35 : 1), C.accent);
  mxArc(ctx, kneeF.x, kneeF.y, 46, rad(-160), rad(-96 + (170 - kneeDeg) * 0.6), `${Math.round(kneeDeg)}°`, C.cyan);
  mxCall(ctx, 502, 236, 'спина нейтральна');
  mxCall(ctx, 132, 300, 'заднее колено вниз', C.cyan);
  mxCall(ctx, 486, 456, desc.tag || 'сплит-присед с гантелями');
  mxSetBadge(env, desc.angleLabel, kneeDeg);
}

/* register extra scenes */
SCENES.gripSupport = drawMxGripSupport;
SCENES.gripPinch = drawMxGripPinch;
SCENES.gripCrush = drawMxGripCrush;
SCENES.sidePress = drawMxSidePress;
SCENES.backDrag = drawMxBackDrag;
SCENES.bench_db = drawMxBackDrag;
SCENES.shoulder = drawMxShoulder;
SCENES.core = drawMxCore;
SCENES.thumb = drawMxThumb;
SCENES.legs = drawMxLegs;

/* == END == */
