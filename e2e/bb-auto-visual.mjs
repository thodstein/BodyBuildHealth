/**
 * e2e/bb-auto-visual.mjs — D-07/D-10 (2026-12-21): визуальный QA ББ-авто на 390×844 и 1440×900
 * в светлой/тёмной/AMOLED-теме. Проверяет отсутствие горизонтального overflow и page/React
 * ошибок; скриншоты сравниваются с пиксельными baseline в `e2e/baselines/bb-auto/`
 * (обновление: `UPDATE_BB_VISUAL_BASELINE=1`). Временные снимки — в TEMP.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4181);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const BASELINE_DIR = path.resolve('e2e', 'baselines', 'bb-auto');
const UPDATE_BASELINE = process.env.UPDATE_BB_VISUAL_BASELINE === '1';
const MAX_DIFF_RATIO = Number(process.env.BB_VISUAL_MAX_DIFF || 0.2);
const MAX_GRID_RATIO = Number(process.env.BB_VISUAL_MAX_GRID_DIFF || 0.12);
const PIXEL_DELTA = 32;
const GRID = 48;
const GRID_CELL_DELTA = 20;

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not respond: ${url}`);
}

async function dismissIntro(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(120);
    }
  }
}

async function comparePngPixels(canvasMod, baselineFile, currentFile) {
  const { loadImage, createCanvas } = canvasMod;
  const [base, cur] = await Promise.all([loadImage(baselineFile), loadImage(currentFile)]);
  if (base.width !== cur.width || base.height !== cur.height) {
    return { ok: false, ratio: 1, reason: `dims ${base.width}x${base.height} != ${cur.width}x${cur.height}` };
  }
  const w = cur.width;
  const h = cur.height;
  const c1 = createCanvas(w, h);
  const c2 = createCanvas(w, h);
  const x1 = c1.getContext('2d');
  const x2 = c2.getContext('2d');
  x1.drawImage(base, 0, 0, w, h);
  x2.drawImage(cur, 0, 0, w, h);
  const d1 = x1.getImageData(0, 0, w, h).data;
  const d2 = x2.getImageData(0, 0, w, h).data;
  let changed = 0;
  const cellCount = new Uint32Array(GRID * GRID);
  const s1 = new Float64Array(GRID * GRID * 3);
  const s2 = new Float64Array(GRID * GRID * 3);
  for (let i = 0, p = 0; i < d1.length; i += 4, p++) {
    const x = p % w;
    const y = (p / w) | 0;
    const dm = Math.max(Math.abs(d1[i] - d2[i]), Math.abs(d1[i + 1] - d2[i + 1]), Math.abs(d1[i + 2] - d2[i + 2]));
    if (dm > PIXEL_DELTA) changed++;
    const cell = Math.min(GRID - 1, ((y * GRID) / h) | 0) * GRID + Math.min(GRID - 1, ((x * GRID) / w) | 0);
    cellCount[cell]++;
    s1[cell * 3] += d1[i];
    s1[cell * 3 + 1] += d1[i + 1];
    s1[cell * 3 + 2] += d1[i + 2];
    s2[cell * 3] += d2[i];
    s2[cell * 3 + 1] += d2[i + 1];
    s2[cell * 3 + 2] += d2[i + 2];
  }
  let badCells = 0;
  for (let c = 0; c < cellCount.length; c++) {
    const n = cellCount[c];
    if (!n) continue;
    const dm = Math.max(
      Math.abs(s1[c * 3] / n - s2[c * 3] / n),
      Math.abs(s1[c * 3 + 1] / n - s2[c * 3 + 1] / n),
      Math.abs(s1[c * 3 + 2] / n - s2[c * 3 + 2] / n),
    );
    if (dm > GRID_CELL_DELTA) badCells++;
  }
  const ratio = changed / (w * h);
  const gridRatio = badCells / (GRID * GRID);
  const ok = ratio <= MAX_DIFF_RATIO && gridRatio <= MAX_GRID_RATIO;
  return {
    ok,
    ratio,
    gridRatio,
    reason: ok ? '' : `diff ${(ratio * 100).toFixed(2)}% / grid ${(gridRatio * 100).toFixed(2)}%`,
  };
}

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '1440x900', width: 1440, height: 900 },
];
const THEMES = [
  { name: 'dark', value: null },
  { name: 'light', value: 'light' },
  { name: 'amoled', value: 'amoled' },
];

async function run() {
  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    console.error('[e2e:bb-auto:visual] playwright не установлен');
    process.exit(1);
  }
  const hasDist = fs.existsSync('dist/index.html');
  const viteArgs = hasDist
    ? ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
  const server = spawn(process.execPath, viteArgs, {
    stdio: 'ignore',
    detached: false,
    env: { ...process.env, BROWSER: 'none' },
  });
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-auto-visual-'));
  const issues = [];
  let canvasMod = null;
  let compared = 0;
  let maxRatio = 0;
  let maxGridRatio = 0;
  try {
    if (!UPDATE_BASELINE) {
      try {
        canvasMod = await import('@napi-rs/canvas');
      } catch {
        issues.push('@napi-rs/canvas недоступен — пиксельное сравнение baseline невозможно');
      }
    }
    await waitForServer(BASE_URL);
    const browser = await playwrightMod.chromium.launch({ headless: true });
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
      });
      await context.route(
        /^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i,
        (r) => r.abort().catch(() => {}),
      );
      const page = await context.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      page.on('console', (m) => {
        if (/Maximum update depth exceeded|does not recognize the `fetchPriority`/i.test(m.text())) errs.push(m.text());
      });
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.locator('#app').waitFor({ state: 'attached', timeout: 20000 });
      await page
        .getByText(/Тренировка|Тренинг|Понятно|Принять|Продолжить|Гость/i)
        .first()
        .waitFor({ state: 'visible', timeout: 30000 });
      await dismissIntro(page);
      await page.locator('nav[data-lx-nav] [data-tab="training"]:visible').first().click({ timeout: 15000 });
      await page.getByText('Планировщик', { exact: false }).first().click();
      await page.getByText('ББ-авто', { exact: false }).first().click();
      const quickBtn = page.locator('[data-bb="workmode-quick"]').first();
      if (await quickBtn.isVisible().catch(() => false)) await quickBtn.click();
      await page.addStyleTag({
        content:
          '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}',
      });
      // Кросс-платформенная детерминированность шрифта: на Windows стек --font-main
      // резолвится в Segoe UI, на Linux (CI) — в DejaVu Sans, из-за чего один и тот же
      // baseline даёт разный layout. Для visual QA фиксируем метрически совместимую
      // пару Arial / Liberation Sans (Liberation Sans есть на ubuntu-latest).
      await page.addStyleTag({
        content: "html{--font-main:Arial,'Liberation Sans',sans-serif!important}",
      });
      await page.waitForTimeout(500);
      for (const theme of THEMES) {
        await page.evaluate((v) => {
          const el = document.documentElement;
          if (v) el.setAttribute('data-theme', v);
          else el.removeAttribute('data-theme');
        }, theme.value);
        await page.waitForTimeout(250);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
        if (overflow) issues.push(`${vp.name}/${theme.name}: horizontal overflow`);
        const file = path.join(outDir, `bb-auto-${vp.name}-${theme.name}.png`);
        await page.screenshot({ path: file, fullPage: false });
        const baselineFile = path.join(BASELINE_DIR, `bb-auto-${vp.name}-${theme.name}.png`);
        if (UPDATE_BASELINE) {
          fs.mkdirSync(BASELINE_DIR, { recursive: true });
          fs.copyFileSync(file, baselineFile);
        } else if (canvasMod) {
          if (!fs.existsSync(baselineFile)) {
            issues.push(
              `${vp.name}/${theme.name}: нет baseline ${path.relative(process.cwd(), baselineFile)} (обновите UPDATE_BB_VISUAL_BASELINE=1)`,
            );
          } else {
            const cmp = await comparePngPixels(canvasMod, baselineFile, file);
            compared++;
            maxRatio = Math.max(maxRatio, cmp.ratio);
            maxGridRatio = Math.max(maxGridRatio, cmp.gridRatio || 0);
            if (!cmp.ok) {
              issues.push(`${vp.name}/${theme.name}: visual baseline ${cmp.reason}`);
              const diffFile = path.join(outDir, `diff-${vp.name}-${theme.name}.png`);
              try {
                fs.copyFileSync(file, diffFile);
              } catch {
                /* ignore */
              }
            }
          }
        }
      }
      if (errs.length) issues.push(`${vp.name}: errors ${JSON.stringify(errs)}`);
      await context.close();
    }
    await browser.close();
    console.log(`[e2e:bb-auto:visual] screenshots: ${outDir}`);
    if (issues.length) {
      console.error('[e2e:bb-auto:visual] ISSUES:', issues.join('; '));
      process.exit(1);
    }
    if (UPDATE_BASELINE) {
      console.log(
        `[e2e:bb-auto:visual] OK: baselines updated in ${path.relative(process.cwd(), BASELINE_DIR)} (6 images)`,
      );
    } else {
      console.log(
        `[e2e:bb-auto:visual] OK: 390×844 & 1440×900 × dark/light/amoled, 0 overflow/console errors; ${compared} pixel baselines matched (max pixel diff ${(maxRatio * 100).toFixed(2)}%, max grid diff ${(maxGridRatio * 100).toFixed(2)}%)`,
      );
    }
  } finally {
    if (server && server.pid) {
      if (process.platform === 'win32')
        spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      else server.kill('SIGTERM');
    }
  }
}

run().catch((e) => {
  console.error('[e2e:bb-auto:visual] FAILED:', e.message);
  process.exit(1);
});
