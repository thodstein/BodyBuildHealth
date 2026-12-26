#!/usr/bin/env node
/**
 * render-arm-exercise-videos.mjs — технические анимации (motion graphics) для
 * ARM-упражнений каталога, у которых нет точного лицензированного демо.
 *
 * Что делает:
 *   - парсит ARM-каталог (`src/core/exercise-catalog-arm.ts` + `src/engines/arm/arm-exercise-expansion.ts`)
 *     и EN-имена (`src/engines/arm/arm-exercises-en.ts`) brace-парсером, без импорта TS;
 *   - исключает 20 упражнений с точными лицензированными демо (EXACT_IDS);
 *   - для остальных 147 рисует по 72 кадра 640×640 (@napi-rs/canvas) и кодирует
 *     H.264 (libx264, yuv420p, CRF 23, faststart, без звука); пишет
 *       public/exercise-arm-media/tech/<id>.mp4
 *       public/exercise-arm-media/tech/<id>-0.webp  (кадр ~0.12 c)
 *       public/exercise-arm-media/tech/<id>-1.webp  (кадр ~0.72 c)
 *   - картинка детерминирована (одинаковые кадры при повторном рендере);
 *   - подпись «Техническая анимация · схема движения, не видео-съёмка и не норматив».
 *
 * Запуск:
 *   node scripts/render-arm-exercise-videos.mjs                 — все 147 (существующие валидные пропускаются)
 *   node scripts/render-arm-exercise-videos.mjs --force         — перерендерить всё
 *   node scripts/render-arm-exercise-videos.mjs --only id1,id2 — только выбранные
 *   node scripts/render-arm-exercise-videos.mjs --list          — список упражнений/семейств
 *   node scripts/render-arm-exercise-videos.mjs --verify        — ffprobe-проверка всех выходов
 *   node scripts/render-arm-exercise-videos.mjs --frames 12 --only wrist_curl_bb  — отладка (короткий клип в temp)
 *   Опции: --ffmpeg <path> --ffprobe <path> --concurrency N (1..3) --out <dir>
 *
 * ffmpeg: --ffmpeg | env FFMPEG_PATH | C:/Users/thods/AppData/Local/Temp/opencode/tools/ffmpeg/bin/ffmpeg.exe | ffmpeg
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { W, H, FPS, FRAMES, DURATION, describeExercise, renderFrame } from './lib/arm-animation-draw.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'exercise-arm-media', 'tech');
const FFMPEG_LOCAL = 'C:/Users/thods/AppData/Local/Temp/opencode/tools/ffmpeg/bin/ffmpeg.exe';
const CRF = 23;
const POSTER_AT = [0.12, 0.72];
const MIN_MP4_BYTES = 2000;
const MIN_WEBP_BYTES = 300;

/** 20 упражнений с точными лицензированными демо — их технические видео НЕ рендерим. */
export const EXACT_IDS = [
  'wrist_curl_bb',
  'wrist_curl_db',
  'wrist_ext_bb',
  'wrist_ext_db',
  'preacher_hammer',
  'hammer_cross_body_db',
  'hammer_rope_cable',
  'reverse_curl_cable',
  'incline_curl_db',
  'concentration_curl_db',
  'biceps_curl_barbell',
  'biceps_curl_cable',
  'biceps_curl_band',
  'shoulder_er_cable_90',
  'shoulder_face_pull_band',
  'hanging_knee_raise',
  'pallof_press_cable',
  'bodyweight_dead_hang',
  'legs_anchor_goblet_squat',
  'legs_anchor_deadlift_barbell',
];

/* ────────────────────────────── data parsing (no TS import) ────────────────────────────── */
function parseObjects(src) {
  const out = [];
  let i = 0;
  while (true) {
    const start = src.indexOf('{', i);
    if (start < 0) break;
    let depth = 0;
    let end = -1;
    let q = null;
    for (let j = start; j < src.length; j++) {
      const ch = src[j];
      if (q) {
        if (ch === q && src[j - 1] !== '\\') q = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') q = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    if (end < 0) break;
    const block = src.slice(start, end + 1);
    const id = /(?:^|[\s{])id:\s*'([^']+)'/.exec(block);
    const name = /(?:^|[\s{])name:\s*'([^']+)'/.exec(block);
    if (id && name) {
      const pick = (k) => {
        const m = new RegExp(`${k}:\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(block);
        return m ? m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\') : '';
      };
      out.push({
        id: id[1],
        name: name[1].replace(/\\'/g, "'"),
        equipment: pick('equipment'),
        sub: pick('substitutionGroup'),
        target: pick('targetMuscle'),
        technique: pick('technique'),
        comments: pick('comments'),
        pattern: pick('movementPattern'),
      });
    }
    i = end + 1;
  }
  return out;
}

function parseEnNames(src) {
  const map = {};
  const re = /^ {2}([A-Za-z0-9_]+):\s*\{\s*\n\s*name:\s*'((?:[^'\\]|\\.)*)'/gm;
  let m;
  while ((m = re.exec(src))) map[m[1]] = m[2].replace(/\\'/g, "'");
  return map;
}

/** Загружает 167 ARM-упражнений (RU + EN имена). */
export function loadArmExercises(root = ROOT) {
  const baseSrc = fs.readFileSync(path.join(root, 'src', 'core', 'exercise-catalog-arm.ts'), 'utf8');
  const expSrc = fs.readFileSync(path.join(root, 'src', 'engines', 'arm', 'arm-exercise-expansion.ts'), 'utf8');
  const enSrc = fs.readFileSync(path.join(root, 'src', 'engines', 'arm', 'arm-exercises-en.ts'), 'utf8');
  const en = parseEnNames(enSrc);
  const uniq = new Map();
  for (const ex of [...parseObjects(baseSrc), ...parseObjects(expSrc)]) {
    if (!uniq.has(ex.id)) uniq.set(ex.id, ex);
  }
  return [...uniq.values()].map((ex) => {
    const full = { ...ex, enName: en[ex.id] || '' };
    full.desc = describeExercise(full);
    return full;
  });
}

/* ────────────────────────────── CLI args ────────────────────────────── */
const KNOWN_FLAGS = new Set(['--force', '--list', '--verify', '--help', '-h']);
const KNOWN_OPTS = new Set(['--only', '--ffmpeg', '--ffprobe', '--concurrency', '--frames', '--out']);

function parseArgs(argv) {
  const o = {
    force: false,
    list: false,
    verify: false,
    help: false,
    only: null,
    ffmpeg: '',
    ffprobe: '',
    concurrency: 2,
    frames: null,
    out: '',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (KNOWN_FLAGS.has(a)) {
      if (a === '-h' || a === '--help') o.help = true;
      else o[a.slice(2)] = true;
    } else if (KNOWN_OPTS.has(a)) {
      const v = argv[++i];
      if (v === undefined) throw new Error(`флаг ${a} требует значение`);
      if (a === '--only')
        o.only = v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      else if (a === '--ffmpeg') o.ffmpeg = v;
      else if (a === '--ffprobe') o.ffprobe = v;
      else if (a === '--concurrency') o.concurrency = Number(v);
      else if (a === '--frames') o.frames = Number(v);
      else if (a === '--out') o.out = v;
    } else {
      throw new Error(`неизвестный аргумент: ${a} (см. --help)`);
    }
  }
  if (!Number.isInteger(o.concurrency) || o.concurrency < 1 || o.concurrency > 4)
    throw new Error(`--concurrency: целое 1..4 (получено ${o.concurrency})`);
  if (o.frames !== null && (!Number.isInteger(o.frames) || o.frames < 1 || o.frames > FRAMES))
    throw new Error(`--frames: целое 1..${FRAMES}`);
  return o;
}

function printHelp() {
  console.log(`render-arm-exercise-videos.mjs — технические анимации ARM-упражнений (147 без точных демо)

Использование:
  node scripts/render-arm-exercise-videos.mjs [опции]

Флаги:
  --force              перерендерить даже существующие валидные файлы
  --list               показать список упражнений (id, семейство, снаряд, EN-имя)
  --verify             проверить все выходы ffprobe (640×640, 24 fps, 3.0 c, h264)
  --help               эта справка

Опции:
  --only id1,id2       только выбранные упражнения
  --ffmpeg <path>      путь к ffmpeg (иначе FFMPEG_PATH → локальный путь → ffmpeg)
  --ffprobe <path>     путь к ffprobe (для --verify)
  --concurrency N      параллельных рендеров, 1..4 (по умолчанию 2)
  --frames N           отладка: N кадров (1..72), по умолчанию вывод в temp-папку
  --out <dir>          переопределить папку вывода

Выход: public/exercise-arm-media/tech/<id>.mp4 + <id>-0.webp + <id>-1.webp
`);
}

/* ────────────────────────────── tool resolution ────────────────────────────── */
function resolveFfmpeg(cliPath) {
  const cands = [];
  if (cliPath) cands.push(cliPath);
  if (process.env.FFMPEG_PATH) cands.push(process.env.FFMPEG_PATH);
  if (fs.existsSync(FFMPEG_LOCAL)) cands.push(FFMPEG_LOCAL);
  cands.push('ffmpeg');
  const tried = [];
  for (const bin of cands) {
    try {
      const r = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
      tried.push(bin);
      if (r.status === 0 && /ffmpeg version/i.test(r.stdout || '')) {
        const enc = spawnSync(bin, ['-hide_banner', '-encoders'], {
          encoding: 'utf8',
          timeout: 15000,
          windowsHide: true,
        });
        if (!/libx264/.test(enc.stdout || '')) throw new Error(`ffmpeg ${bin} собран без libx264`);
        return bin;
      }
    } catch (e) {
      if (/libx264/.test(String(e && e.message))) throw e;
    }
  }
  throw new Error(
    `ffmpeg не найден (пробовали: ${tried.join(', ') || cands.join(', ')}). Укажите --ffmpeg <path> или FFMPEG_PATH.`,
  );
}

function resolveFfprobe(cliPath, ffmpegPath) {
  const cands = [];
  if (cliPath) cands.push(cliPath);
  if (process.env.FFPROBE_PATH) cands.push(process.env.FFPROBE_PATH);
  if (ffmpegPath) {
    const sib = ffmpegPath.replace(/ffmpeg(\.exe)?$/i, (m, ext) => `ffprobe${ext || ''}`);
    if (sib !== ffmpegPath && fs.existsSync(sib)) cands.push(sib);
  }
  cands.push('ffprobe');
  for (const bin of cands) {
    try {
      const r = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
      if (r.status === 0 && /ffprobe version/i.test(r.stdout || '')) return bin;
    } catch {
      /* next */
    }
  }
  return null;
}

/* ────────────────────────────── output validation ────────────────────────────── */
export function isValidMp4(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size < MIN_MP4_BYTES) return false;
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(64);
    const n = fs.readSync(fd, buf, 0, 64, 0);
    fs.closeSync(fd);
    return n >= 12 && buf.subarray(0, 64).includes('ftyp');
  } catch {
    return false;
  }
}

export function isValidWebp(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size < MIN_WEBP_BYTES) return false;
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(16);
    const n = fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    return n >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  } catch {
    return false;
  }
}

export function outputPaths(id, outDir = OUT_DIR) {
  return {
    mp4: path.join(outDir, `${id}.mp4`),
    w0: path.join(outDir, `${id}-0.webp`),
    w1: path.join(outDir, `${id}-1.webp`),
  };
}

export function outputsValid(id, outDir = OUT_DIR) {
  const p = outputPaths(id, outDir);
  return isValidMp4(p.mp4) && isValidWebp(p.w0) && isValidWebp(p.w1);
}

/* ────────────────────────────── rendering ────────────────────────────── */
function writeWithBackpressure(stream, buf) {
  return new Promise((resolve) => {
    if (stream.destroyed || stream.writableEnded) return resolve(false);
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      stream.off('drain', onDrain);
      stream.off('close', onFail);
      stream.off('error', onFail);
      resolve(ok);
    };
    const onDrain = () => finish(true);
    const onFail = () => finish(false);
    stream.once('drain', onDrain);
    stream.once('close', onFail);
    stream.once('error', onFail);
    let ok = false;
    try {
      ok = stream.write(buf);
    } catch {
      return finish(false);
    }
    if (ok) finish(true);
  });
}

/**
 * Рендерит одно упражнение: 72 кадра → PNG-буферы → stdin ffmpeg → mp4 + 2 webp.
 * Возвращает { id, ms, mp4Bytes, webpBytes, frames }.
 */
export async function renderExercise(ex, cfg) {
  const t0 = Date.now();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const totalFrames = cfg.frames ?? FRAMES;
  const pFrames = POSTER_AT.map((p) => Math.min(totalFrames - 1, Math.round(p * FRAMES)));
  const out = outputPaths(ex.id, cfg.outDir);
  fs.mkdirSync(cfg.outDir, { recursive: true });
  const mp4Tmp = `${out.mp4}.tmp.mp4`;
  const args = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-vcodec',
    'png',
    '-framerate',
    String(FPS),
    '-i',
    '-',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(cfg.crf ?? CRF),
    '-preset',
    cfg.preset || 'medium',
    '-movflags',
    '+faststart',
    '-an',
    '-r',
    String(FPS),
    '-f',
    'mp4',
    mp4Tmp,
  ];
  const ff = spawn(cfg.ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '';
  ff.stderr.setEncoding('utf8');
  ff.stderr.on('data', (d) => {
    stderr = (stderr + d).slice(-6000);
  });
  let spawnErr = null;
  ff.on('error', (e) => {
    spawnErr = e;
  });
  const exitP = new Promise((resolve) => ff.on('close', (code, signal) => resolve({ code, signal })));
  let webp0 = null;
  let webp1 = null;
  let framesWritten = 0;
  try {
    for (let f = 0; f < totalFrames; f++) {
      renderFrame(ctx, ex, f);
      if (f === pFrames[0]) webp0 = canvas.toBuffer('image/webp', 78);
      if (f === pFrames[1]) webp1 = canvas.toBuffer('image/webp', 78);
      const png = canvas.toBuffer('image/png');
      const ok = await writeWithBackpressure(ff.stdin, png);
      if (!ok) break;
      framesWritten++;
    }
    try {
      ff.stdin.end();
    } catch {
      /* ignore */
    }
  } catch (e) {
    try {
      ff.kill();
    } catch {
      /* ignore */
    }
    fs.rmSync(mp4Tmp, { force: true });
    throw e;
  }
  const { code } = await exitP;
  if (spawnErr) {
    fs.rmSync(mp4Tmp, { force: true });
    throw new Error(`не удалось запустить ffmpeg (${cfg.ffmpeg}): ${spawnErr.message}`);
  }
  if (code !== 0 || framesWritten !== totalFrames) {
    fs.rmSync(mp4Tmp, { force: true });
    throw new Error(
      `ffmpeg завершился с кодом ${code} (кадров ${framesWritten}/${totalFrames}): ${stderr.trim().slice(-500) || 'без stderr'}`,
    );
  }
  if (!webp0) webp0 = canvas.toBuffer('image/webp', 78);
  if (!webp1) webp1 = canvas.toBuffer('image/webp', 78);
  if (!fs.existsSync(mp4Tmp) || fs.statSync(mp4Tmp).size < 200) {
    fs.rmSync(mp4Tmp, { force: true });
    throw new Error(`ffmpeg не создал mp4 (${mp4Tmp})`);
  }
  fs.mkdirSync(cfg.outDir, { recursive: true });
  fs.rmSync(out.mp4, { force: true });
  fs.renameSync(mp4Tmp, out.mp4);
  const w0t = `${out.w0}.tmp`;
  const w1t = `${out.w1}.tmp`;
  fs.writeFileSync(w0t, webp0);
  fs.writeFileSync(w1t, webp1);
  fs.rmSync(out.w0, { force: true });
  fs.rmSync(out.w1, { force: true });
  fs.renameSync(w0t, out.w0);
  fs.renameSync(w1t, out.w1);
  const mp4Bytes = fs.statSync(out.mp4).size;
  const webpBytes = fs.statSync(out.w0).size + fs.statSync(out.w1).size;
  return { id: ex.id, ms: Date.now() - t0, mp4Bytes, webpBytes, frames: totalFrames };
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = [];
  for (let k = 0; k < Math.min(concurrency, items.length); k++) {
    runners.push(
      (async () => {
        while (true) {
          const i = next++;
          if (i >= items.length) break;
          results[i] = await worker(items[i], i);
        }
      })(),
    );
  }
  await Promise.all(runners);
  return results;
}

/* ────────────────────────────── verify (ffprobe) ────────────────────────────── */
export async function probeOne(ffprobe, file) {
  const args = [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_frames,duration',
    '-show_entries',
    'format=duration,size',
    '-of',
    'json',
    file,
  ];
  return new Promise((resolve) => {
    const p = spawn(ffprobe, args, { windowsHide: true });
    let out = '';
    let err = '';
    p.stdout.setEncoding('utf8');
    p.stderr.setEncoding('utf8');
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => resolve({ ok: false, error: e.message }));
    p.on('close', (code) => {
      if (code !== 0) return resolve({ ok: false, error: err.trim() || `ffprobe exit ${code}` });
      try {
        const j = JSON.parse(out);
        const s = (j.streams && j.streams[0]) || {};
        const fm = j.format || {};
        resolve({ ok: true, stream: s, format: fm });
      } catch (e) {
        resolve({ ok: false, error: `bad json: ${e.message}` });
      }
    });
  });
}

function parseRate(r) {
  if (!r || typeof r !== 'string') return 0;
  const [a, b] = r.split('/').map(Number);
  if (b) return a / b;
  return Number(r) || 0;
}

async function verifyAll(list, cfg) {
  const ffprobe = resolveFfprobe(cfg.ffprobe, cfg.ffmpeg);
  if (!ffprobe) throw new Error('ffprobe не найден (нужен для --verify): укажите --ffprobe <path>');
  const problems = [];
  let totalBytes = 0;
  let checked = 0;
  for (const ex of list) {
    const p = outputPaths(ex.id, cfg.outDir);
    if (!isValidMp4(p.mp4)) {
      problems.push(`${ex.id}: нет/битый mp4`);
      continue;
    }
    if (!isValidWebp(p.w0) || !isValidWebp(p.w1)) {
      problems.push(`${ex.id}: нет/битый webp`);
      continue;
    }
    const r = await probeOne(ffprobe, p.mp4);
    if (!r.ok) {
      problems.push(`${ex.id}: ffprobe ${r.error}`);
      continue;
    }
    const s = r.stream;
    const dur = Number(r.format.duration || s.duration || 0);
    const fps = parseRate(s.r_frame_rate);
    if (s.codec_name !== 'h264') problems.push(`${ex.id}: codec=${s.codec_name}`);
    if (Number(s.width) !== W || Number(s.height) !== H) problems.push(`${ex.id}: ${s.width}×${s.height}`);
    if (s.pix_fmt !== 'yuv420p') problems.push(`${ex.id}: pix_fmt=${s.pix_fmt}`);
    if (Math.abs(fps - FPS) > 0.01) problems.push(`${ex.id}: fps=${s.r_frame_rate}`);
    if (Math.abs(dur - DURATION) > 0.06) problems.push(`${ex.id}: duration=${dur}`);
    totalBytes += fs.statSync(p.mp4).size + fs.statSync(p.w0).size + fs.statSync(p.w1).size;
    checked++;
  }
  console.log(
    `[arm-tech] verify: ok=${checked}/${list.length}, bytes=${totalBytes} (${(totalBytes / 1048576).toFixed(1)} MB), problems=${problems.length}`,
  );
  if (problems.length) {
    for (const p of problems.slice(0, 40)) console.log(`  ! ${p}`);
    if (problems.length > 40) console.log(`  … ещё ${problems.length - 40}`);
  }
  return problems.length === 0;
}

/* ────────────────────────────── main ────────────────────────────── */
async function main() {
  let cfg;
  try {
    cfg = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`[arm-tech] ${e.message}`);
    process.exit(2);
  }
  if (cfg.help) {
    printHelp();
    return;
  }

  const all = loadArmExercises();
  const exactSet = new Set(EXACT_IDS);
  const exactFound = all.filter((ex) => exactSet.has(ex.id)).length;
  const todo = all.filter((ex) => !exactSet.has(ex.id));
  if (all.length !== 167) console.warn(`[arm-tech] внимание: ARM-каталог ${all.length} упражнений (ожидается 167)`);
  if (exactFound !== EXACT_IDS.length) {
    console.error(`[arm-tech] в каталоге найдено ${exactFound}/${EXACT_IDS.length} exact-id; проверьте парсер/каталог`);
    process.exit(2);
  }
  if (todo.length !== 147) console.warn(`[arm-tech] внимание: к рендеру ${todo.length} упражнений (ожидается 147)`);

  const debugFrames = cfg.frames !== null && cfg.frames !== FRAMES;
  cfg.outDir = cfg.out ? path.resolve(cfg.out) : debugFrames ? path.join(os.tmpdir(), 'arm-tech-debug') : OUT_DIR;
  cfg.frames = cfg.frames ?? FRAMES;
  cfg.ffmpeg = resolveFfmpeg(cfg.ffmpeg);

  // filter --only
  let selected = todo;
  if (cfg.only && cfg.only.length) {
    const byId = new Map(all.map((ex) => [ex.id, ex]));
    const bad = cfg.only.filter((id) => !byId.has(id));
    if (bad.length) {
      console.error(`[arm-tech] неизвестные id: ${bad.join(', ')}`);
      process.exit(2);
    }
    const exactSel = cfg.only.filter((id) => exactSet.has(id));
    if (exactSel.length)
      console.warn(`[arm-tech] пропускаю exact-упражнения (у них лицензированные демо): ${exactSel.join(', ')}`);
    const want = new Set(cfg.only.filter((id) => !exactSet.has(id)));
    selected = todo.filter((ex) => want.has(ex.id));
  }

  if (cfg.list) {
    console.log(
      `[arm-tech] ARM=${all.length}, exact=${EXACT_IDS.length}, tech(todo)=${todo.length}, selected=${selected.length}`,
    );
    console.log('  #  id                              family        variant            equip        EN');
    selected.forEach((ex, i) => {
      const d = ex.desc;
      console.log(
        `${String(i + 1).padStart(3)}  ${ex.id.padEnd(32)}${String(d.family).padEnd(14)}${String(d.variant || 'std').padEnd(19)}${String(ex.equipment).padEnd(13)}${ex.enName}`,
      );
    });
    return;
  }

  if (cfg.verify) {
    const ok = await verifyAll(selected, cfg);
    if (!ok) process.exit(1);
    return;
  }

  // skip existing valid unless --force / debug
  const tasks = [];
  let skipped = 0;
  for (const ex of selected) {
    if (!cfg.force && !debugFrames && outputsValid(ex.id, cfg.outDir)) {
      skipped++;
      continue;
    }
    tasks.push(ex);
  }

  console.log(
    `[arm-tech] start: total=${all.length} exact=${EXACT_IDS.length} tech=${todo.length} selected=${selected.length} toRender=${tasks.length} skipped=${skipped} frames=${cfg.frames} concurrency=${cfg.concurrency} crf=${CRF}`,
  );
  console.log(`[arm-tech] out: ${cfg.outDir}`);
  console.log(`[arm-tech] ffmpeg: ${cfg.ffmpeg}`);
  if (debugFrames) console.log('[arm-tech] DEBUG: неполный клип (--frames), существующие файлы не пропускаются');

  const t0 = Date.now();
  const failures = [];
  const sizes = [];
  let done = 0;
  let bytes = 0;
  const total = tasks.length;
  const logEvery = total <= 14 ? 1 : 10;

  if (total > 0) {
    await runPool(tasks, cfg.concurrency, async (ex) => {
      try {
        const r = await renderExercise(ex, cfg);
        done++;
        bytes += r.mp4Bytes + r.webpBytes;
        sizes.push({ id: ex.id, mp4: r.mp4Bytes, all: r.mp4Bytes + r.webpBytes, ms: r.ms });
        if (done % logEvery === 0 || done === total) {
          const el = ((Date.now() - t0) / 1000).toFixed(1);
          console.log(
            `[arm-tech] ${String(done).padStart(3)}/${total} ${ex.id.padEnd(32)} ${(r.mp4Bytes / 1024).toFixed(0)} KB mp4 + ${(r.webpBytes / 1024).toFixed(0)} KB webp  ${(r.ms / 1000).toFixed(1)}s  (elapsed ${el}s)`,
          );
        }
      } catch (e) {
        done++;
        failures.push({ id: ex.id, error: String((e && e.message) || e) });
        console.error(`[arm-tech] FAIL ${ex.id}: ${(e && e.message) || e}`);
      }
      return null;
    });
  }

  const elapsed = (Date.now() - t0) / 1000;
  const doneOk = sizes.length;
  const totalAll = bytes + (total - doneOk - failures.length < 0 ? 0 : 0);
  const maxMp4 = sizes.reduce((a, b) => Math.max(a, b.mp4), 0);
  const minMp4 = sizes.reduce((a, b) => Math.min(a, b.mp4), Infinity);
  console.log(
    `[arm-tech] done: rendered=${doneOk} skipped=${skipped} failed=${failures.length} | mp4+webp=${(bytes / 1048576).toFixed(2)} MB, avg=${doneOk ? (bytes / doneOk / 1024).toFixed(0) : 0} KB/clip, mp4 min=${doneOk ? (minMp4 / 1024).toFixed(0) : 0} KB, max=${(maxMp4 / 1024).toFixed(0)} KB | ${elapsed.toFixed(1)}s`,
  );
  if (failures.length) {
    for (const f of failures) console.error(`  ! ${f.id}: ${f.error}`);
    process.exit(1);
  }
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  main().catch((e) => {
    console.error(`[arm-tech] FATAL: ${(e && e.stack) || e}`);
    process.exit(1);
  });
}
