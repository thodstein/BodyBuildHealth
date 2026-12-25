#!/usr/bin/env node
/**
 * render-exercise-videos.mjs — локальная сборка производных медиа упражнений ТА/стронга (motion-видео и постеры).
 *
 * Что делает по assets-src/exercise-media/manifest.json:
 *   1) motion (kind === 'motion'): из кадров LibreFit assets-src/exercise-media/librefit/<Ref>/<i>.webp
 *      собирает assets-src/exercise-media/motion/<id>.mp4:
 *        - 2 кадра (старт → финиш → старт): 3.3 с цикл, плавный зум 1.00→1.04 и слайд-переход без «призраков»;
 *        - 1 кадр: 4 с плавный зум туда-обратно;
 *        - сохраняет пропорции источника (высота 476, ширина чётная по аспекту кадра LibreFit);
 *          для стандартных 848×560 это 720×476;
 *        - 30 fps, H.264 (libx264 CRF 26), yuv420p, faststart, без звука, метаданные версии рендера.
 *      Это НЕ съёмка реального выполнения — подпись в UI обязана это указывать.
 *   2) --posters: постеры posters/<id>.webp (480 px, WebP q72, кадр ~0.4 с) для kind === 'namnq'.
 *
 * Требуются ffmpeg (libx264, libwebp) и ffprobe.
 * Путь: --ffmpeg <path> / --ffprobe <path> | env FFMPEG_PATH / FFPROBE_PATH | PATH.
 * После пересборки: node scripts/build-exercise-media-data.mjs --refresh (обновит manifest/SHA/TS).
 *
 * Пример: node scripts/render-exercise-videos.mjs --ffmpeg C:\ffmpeg\bin\ffmpeg.exe --ffprobe C:\ffmpeg\bin\ffprobe.exe --force
 * Флаги: --only id1,id2  --force  --dry-run  --list  --posters  --concurrency N
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src', 'exercise-media');
const MANIFEST = path.join(SRC, 'manifest.json');

const RENDERER_TAG = 'render-exercise-videos/v2';
const H = 476; // высота выходного видео (чётная)
const FPS = 30;
const CRF = 26;
const HOLD_FRAMES = 40; // 1.333 c
const TRANSITION_SEC = 0.35;
const HOLD_SEC = HOLD_FRAMES / FPS;
const OFFSET_1 = HOLD_SEC - TRANSITION_SEC;
const OFFSET_2 = OFFSET_1 + HOLD_SEC - TRANSITION_SEC; // начало второго перехода внутри [x1]
const ZOOM = 0.04;
const POSTER_W = 480;
const POSTER_Q = 72;
const POSTER_AT = '0.4';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const only = (opt('--only') || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const force = flag('--force');
const dryRun = flag('--dry-run');
const listOnly = flag('--list');
const withPosters = flag('--posters');
const concRaw = opt('--concurrency');
const concurrency = concRaw === undefined ? 4 : Number(concRaw);
if (!Number.isInteger(concurrency) || concurrency < 1) {
  console.error(`[render-exercise-videos] --concurrency должен быть целым >= 1 (получено: ${concRaw})`);
  process.exit(1);
}
for (const a of argv) {
  if (
    a.startsWith('--') &&
    !['--only', '--force', '--dry-run', '--list', '--posters', '--concurrency', '--ffmpeg', '--ffprobe'].includes(a)
  ) {
    console.error(`[render-exercise-videos] неизвестный флаг: ${a}`);
    process.exit(1);
  }
}

function resolveTool(optName, envName, name, versionRe) {
  const candidates = [opt(optName), process.env[envName], name];
  if (envName === 'FFPROBE_PATH' && process.env.FFMPEG_PATH) {
    candidates.push(process.env.FFMPEG_PATH.replace(/ffmpeg(\.exe)?$/i, `${name}$1`));
  }
  for (const bin of candidates.filter(Boolean)) {
    try {
      const r = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 15000 });
      if (r.status === 0 && versionRe.test(r.stdout || '')) return bin;
    } catch {
      /* next */
    }
  }
  return null;
}

function framesFor(ref) {
  const out = [];
  for (let i = 0; i < 8; i++) {
    const rel = `librefit/${ref}/${i}.webp`;
    if (!fs.existsSync(path.join(SRC, rel))) break;
    out.push(path.join(SRC, rel));
  }
  return out;
}

function probeDims(ffprobe, file) {
  const out = execFileSync(
    ffprobe,
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', file],
    { encoding: 'utf8' },
  );
  const s = JSON.parse(out).streams?.[0] || {};
  if (!s.width || !s.height) throw new Error(`ffprobe не вернул размеры: ${file}`);
  return { width: Number(s.width), height: Number(s.height) };
}

function probeTag(ffprobe, file) {
  try {
    const out = execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format_tags=comment', '-of', 'json', file], {
      encoding: 'utf8',
    });
    return JSON.parse(out).format?.tags?.comment || '';
  } catch {
    return '';
  }
}

function targetSize(srcW, srcH) {
  const w = Math.max(2, 2 * Math.round((srcW * H) / srcH / 2));
  return { W: w, H };
}

function zoompanSegment(idx, W, durationFrames, zoomIn) {
  const last = durationFrames - 1;
  const z = zoomIn ? `1+${ZOOM}*on/${last}` : `${1 + ZOOM}-${ZOOM}*on/${last}`;
  return `[${idx}:v]scale=${W * 2}:-2,zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${durationFrames}:s=${W}x${H}:fps=${FPS},setsar=1,format=yuv420p`;
}

function buildTwoFrameArgs(frames, W, outFile) {
  const [f0, f1] = frames;
  const D = HOLD_FRAMES;
  const graph = [
    zoompanSegment(0, W, D, true) + '[a]',
    zoompanSegment(1, W, D, true) + '[b]',
    zoompanSegment(2, W, D, false) + '[c]',
    `[a][b]xfade=transition=slideleft:duration=${TRANSITION_SEC}:offset=${OFFSET_1.toFixed(4)}[x1]`,
    `[x1][c]xfade=transition=slideleft:duration=${TRANSITION_SEC}:offset=${OFFSET_2.toFixed(4)}[v]`,
  ].join(';');
  return [
    '-y',
    '-v',
    'error',
    '-i',
    f0,
    '-i',
    f1,
    '-i',
    f0,
    '-filter_complex',
    graph,
    '-map',
    '[v]',
    ...encodeArgs(),
    outFile,
  ];
}

function buildOneFrameArgs(frames, W, outFile) {
  const [f0] = frames;
  const D = FPS * 4;
  const half = D / 2;
  const z = `1+0.05*(if(lte(on,${half}),on/${half},(${D - 1}-on)/${D - 1 - half}))`;
  const graph = `[0:v]scale=${W * 2}:-2,zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${D}:s=${W}x${H}:fps=${FPS},setsar=1,format=yuv420p[v]`;
  return ['-y', '-v', 'error', '-i', f0, '-filter_complex', graph, '-map', '[v]', ...encodeArgs(), outFile];
}

function encodeArgs() {
  return [
    '-an',
    '-r',
    String(FPS),
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    String(CRF),
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-metadata',
    `comment=${RENDERER_TAG}`,
    '-threads',
    '2',
  ];
}

function run(bin, args) {
  return new Promise((resolve, reject) => {
    const ch = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ch.stderr.on('data', (d) => (err += d.toString()));
    ch.on('error', reject);
    ch.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.slice(-600) || `ffmpeg exit ${code}`))));
  });
}

async function pool(jobs, worker) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, jobs.length || 1) }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        await worker(job);
      }
    }),
  );
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const targets = Object.entries(manifest.exercises).filter(([id, ex]) => {
    if (only.length && !only.includes(id)) return false;
    if (withPosters && (ex.kind === 'namnq' || ex.kind === 'motion')) return true;
    return ex.kind === 'motion' || ex.kind === 'librefit';
  });
  if (listOnly) {
    for (const [id, ex] of Object.entries(manifest.exercises)) {
      if (ex.kind === 'motion' || ex.kind === 'librefit') console.log(`${id} <- ${ex.ref}`);
    }
    console.log(
      `motion exercises: ${Object.values(manifest.exercises).filter((e) => e.kind === 'motion' || e.kind === 'librefit').length}`,
    );
    return;
  }
  const ffmpeg = resolveTool('--ffmpeg', 'FFMPEG_PATH', 'ffmpeg', /ffmpeg version/i);
  const ffprobe = resolveTool('--ffprobe', 'FFPROBE_PATH', 'ffprobe', /ffprobe version/i);
  if (!dryRun && (!ffmpeg || !ffprobe)) {
    throw new Error(
      'нужны ffmpeg и ffprobe (libx264/libwebp): укажите --ffmpeg/--ffprobe или FFMPEG_PATH/FFPROBE_PATH/PATH',
    );
  }
  if (ffmpeg) console.log(`[render-exercise-videos] ffmpeg: ${ffmpeg}`);
  const outDir = path.join(SRC, 'motion');

  const jobs = [];
  let skipped = 0;
  if (withPosters) {
    for (const [id, ex] of targets) {
      if (ex.kind !== 'namnq') continue;
      const video = path.join(SRC, ex.video);
      const outFile = path.join(SRC, ex.poster);
      const fresh = fs.existsSync(outFile) && fs.statSync(outFile).mtimeMs >= fs.statSync(video).mtimeMs;
      if (!force && fresh) {
        skipped++;
        continue;
      }
      jobs.push({ type: 'poster', id, inp: video, outFile });
    }
  }
  for (const [id, ex] of targets) {
    if (ex.kind !== 'motion' && ex.kind !== 'librefit') continue;
    const frames = framesFor(ex.ref);
    if (!frames.length) throw new Error(`${id}: нет кадров librefit/${ex.ref}/*.webp`);
    if (ex.frames && ex.frames !== Math.min(frames.length, 2)) {
      throw new Error(`${id}: manifest frames=${ex.frames}, а кадров на диске ${frames.length}`);
    }
    const outFile = path.join(outDir, `${id}.mp4`);
    const newestInput = Math.max(...frames.map((f) => fs.statSync(f).mtimeMs));
    if (!force && fs.existsSync(outFile) && fs.statSync(outFile).mtimeMs >= newestInput) {
      if (dryRun || probeTag(ffprobe, outFile) === RENDERER_TAG) {
        skipped++;
        continue;
      }
    }
    jobs.push({ type: 'motion', id, frames, outFile });
  }
  console.log(`[render-exercise-videos] целей ${targets.length}, к сборке ${jobs.length}, пропуск (свежие) ${skipped}`);
  if (dryRun) {
    for (const j of jobs) console.log(`  [dry-run] ${j.type} ${j.id}`);
    return;
  }
  if (jobs.length) fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.join(SRC, 'posters'), { recursive: true });

  let done = 0;
  let failed = 0;
  await pool(jobs, async (job) => {
    const tmp = job.outFile.replace(/\.(mp4|webp)$/i, `.tmp.$1`);
    try {
      if (job.type === 'poster') {
        await run(ffmpeg, [
          '-y',
          '-v',
          'error',
          '-ss',
          POSTER_AT,
          '-i',
          job.inp,
          '-frames:v',
          '1',
          '-vf',
          `scale=${POSTER_W}:-2:flags=lanczos`,
          '-c:v',
          'libwebp',
          '-quality',
          String(POSTER_Q),
          tmp,
        ]);
      } else {
        const src = probeDims(ffprobe, job.frames[0]);
        const { W } = targetSize(src.width, src.height);
        const args =
          job.frames.length >= 2 ? buildTwoFrameArgs(job.frames, W, tmp) : buildOneFrameArgs(job.frames, W, tmp);
        await run(ffmpeg, args);
      }
      fs.rmSync(job.outFile, { force: true });
      fs.renameSync(tmp, job.outFile);
      done++;
      if (done % 10 === 0 || done === jobs.length) console.log(`  готово ${done}/${jobs.length}`);
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      failed++;
      console.error(`  ОШИБКА ${job.type} ${job.id}: ${e.message}`);
    }
  });
  const bytes = jobs.reduce((a, j) => a + (fs.existsSync(j.outFile) ? fs.statSync(j.outFile).size : 0), 0);
  console.log(
    `[render-exercise-videos] собрано ${done}, ошибок ${failed}, ${(bytes / 1048576).toFixed(2)} MiB → ${path.relative(ROOT, SRC)}`,
  );
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`[render-exercise-videos] FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
