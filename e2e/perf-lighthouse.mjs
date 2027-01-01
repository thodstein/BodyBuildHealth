/**
 * e2e/perf-lighthouse.mjs — D-23 (волна 31): замер Web Vitals через Playwright
 * (FCP, LCP, CLS, TBT-прокси по long tasks) и опциональный прогон Lighthouse CLI.
 *
 * Запуск:
 *   npm run qa:perf
 *   npm run qa:perf -- --base http://127.0.0.1:4173
 *   QA_URL=http://127.0.0.1:4173 QA_PERF_OUT=.tmp/qa/perf.json node e2e/perf-lighthouse.mjs
 *
 * Env/аргументы: QA_URL (база, по умолчанию http://127.0.0.1:4300), QA_PERF_OUT
 * (путь отчёта, по умолчанию perf-lighthouse-report.json), QA_PERF_URLS
 * (список URL через запятую; относительные пути резолвятся от базы),
 * QA_PERF_SETTLE_MS (окно наблюдения после загрузки, по умолчанию 4000).
 *
 * Гейт (Web Vitals «poor»-пороги, https://web.dev/articles/vitals):
 *   LCP > 4000 мс -> poor; CLS > 0.25 -> poor. При превышении exit 1.
 * TBT-прокси = сумма (duration - 50 мс) по long tasks за окно наблюдения:
 * это приближение TBT (без выделения периода загрузки), в гейт не входит.
 *
 * Lighthouse: если пакет `lighthouse` резолвится (или доступен
 * `npx --no-install lighthouse --version`), для каждого URL запускается
 * Lighthouse CLI (--only-categories=performance,accessibility,best-practices
 * --output=json) и в отчёт добавляются scores. Если недоступен — в отчёте
 * честная строка `lighthouse: "unavailable (npx lighthouse)"`, скрипт не падает.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);

const DEFAULT_BASE_URL = 'http://127.0.0.1:4300';
const DEFAULT_OUT = 'perf-lighthouse-report.json';
const VIEWPORT = { width: 390, height: 844 };
const DEFAULT_SETTLE_MS = 4000;
/** Пороги Web Vitals «poor» (web.dev/articles/vitals): гейт только по ним. */
const LCP_POOR_MS = 4000;
const CLS_POOR = 0.25;
const LIGHTHOUSE_CATEGORIES = 'performance,accessibility,best-practices';
const EXTERNAL_BLOCK_RE = /^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--base' || token === '--out' || token === '--urls') {
      const value = argv[++i];
      if (!value) throw new Error(`Не указано значение для ${token}`);
      args[token.slice(2)] = value;
    } else if (token.startsWith('--base=')) {
      args.base = token.slice('--base='.length);
    } else if (token.startsWith('--out=')) {
      args.out = token.slice('--out='.length);
    } else if (token.startsWith('--urls=')) {
      args.urls = token.slice('--urls='.length);
    } else {
      throw new Error(`Неизвестный аргумент: ${token}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(
    [
      'Usage: node e2e/perf-lighthouse.mjs [--base URL] [--out FILE] [--urls url1,url2]',
      `  --base   база приложения (env QA_URL, по умолчанию ${DEFAULT_BASE_URL})`,
      `  --out    путь отчёта (env QA_PERF_OUT, по умолчанию ${DEFAULT_OUT})`,
      '  --urls   список URL/путей через запятую (env QA_PERF_URLS; по умолчанию база)',
    ].join('\n'),
  );
}

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || '').trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function round(value, digits = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(baseUrl, { method: 'GET' });
      if (res.ok) return;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(
    `Сервер недоступен по ${baseUrl} за ${timeoutMs} мс (${lastError?.message || 'нет ответа'}). ` +
      'Поднимите dev/preview-сервер (например, `npx vite preview --host 127.0.0.1 --port 4173`) или задайте QA_URL.',
  );
}

/** Устанавливается через page.addInitScript до загрузки документа. */
function initVitalsObservers() {
  const state = {
    fcp: 0,
    lcp: 0,
    lcpElement: '',
    cls: 0,
    clsSessionValue: 0,
    clsSessionStart: 0,
    clsSessionLast: 0,
    longTasks: 0,
    tbtProxy: 0,
  };
  window.__qaPerf = state;

  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last && typeof last.startTime === 'number') {
        state.lcp = last.startTime;
        const el = last.element;
        if (el && el.tagName) {
          const id = el.id ? `#${el.id}` : '';
          const cls =
            typeof el.className === 'string' && el.className.trim()
              ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
              : '';
          state.lcpElement = `${String(el.tagName).toLowerCase()}${id}${cls}`;
        }
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    /* LCP observer недоступен в этом движке — останется null */
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint' && !state.fcp) state.fcp = entry.startTime;
      }
    }).observe({ type: 'paint', buffered: true });
  } catch {
    /* fallback — performance.getEntriesByType('paint') при чтении */
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        const value = Number(entry.value) || 0;
        const t = entry.startTime;
        // Сессионные окна CLS (web-vitals): разрыв < 1 c и окно < 5 c.
        if (state.clsSessionValue > 0 && t - state.clsSessionLast < 1000 && t - state.clsSessionStart < 5000) {
          state.clsSessionValue += value;
        } else {
          state.clsSessionValue = value;
          state.clsSessionStart = t;
        }
        state.clsSessionLast = t;
        if (state.clsSessionValue > state.cls) state.cls = state.clsSessionValue;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {
    /* layout-shift недоступен — CLS останется 0 */
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.longTasks += 1;
        state.tbtProxy += Math.max(0, entry.duration - 50);
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    /* longtask недоступен — TBT-прокси останется 0 */
  }
}

async function measureUrl(playwrightMod, url, settleMs) {
  const browser = await playwrightMod.chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    locale: 'ru-RU',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  try {
    await context.route(EXTERNAL_BLOCK_RE, (route) => route.abort().catch(() => {}));
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err?.message || err)));
    await page.addInitScript(initVitalsObservers);
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page
      .locator('#app')
      .waitFor({ state: 'attached', timeout: 15000 })
      .catch(() => {});
    // Ждём, пока исчезнет стартовый экран «Загрузка Health Engine...», чтобы LCP
    // отразил реальный контент, а не заглушку; затем — окно наблюдения.
    await page
      .waitForFunction(
        () => {
          const app = document.querySelector('#app');
          if (!app) return true;
          const text = app.textContent ? app.textContent.trim() : '';
          return text.length > 0 && !/^Загрузка Health Engine/.test(text);
        },
        null,
        { timeout: 15000 },
      )
      .catch(() => {});
    await page.waitForTimeout(settleMs);
    const raw = await page.evaluate(() => {
      const s = window.__qaPerf || {};
      const paint = performance.getEntriesByType('paint') || [];
      const fcpEntry = paint.find((p) => p.name === 'first-contentful-paint');
      const nav = (performance.getEntriesByType('navigation') || [])[0];
      const app = document.querySelector('#app') || document.body;
      const appText = app && app.textContent ? app.textContent.trim() : '';
      return {
        fcp: Number(s.fcp || (fcpEntry ? fcpEntry.startTime : 0)),
        lcp: Number(s.lcp || 0),
        lcpElement: s.lcpElement || '',
        cls: Number(s.cls || 0),
        longTasks: Number(s.longTasks || 0),
        tbtProxy: Number(s.tbtProxy || 0),
        ttfb: nav ? Number(nav.responseStart || 0) : 0,
        domContentLoaded: nav ? Number(nav.domContentLoadedEventEnd || 0) : 0,
        load: nav ? Number(nav.loadEventEnd || 0) : 0,
        appRendered: appText.length > 0 && !/^Загрузка Health Engine/.test(appText),
      };
    });
    const metrics = {
      fcpMs: raw.fcp > 0 ? round(raw.fcp) : null,
      lcpMs: raw.lcp > 0 ? round(raw.lcp) : null,
      lcpElement: raw.lcpElement || null,
      cls: round(raw.cls, 4),
      tbtProxyMs: round(raw.tbtProxy),
      longTasks: raw.longTasks,
      ttfbMs: raw.ttfb > 0 ? round(raw.ttfb) : null,
      domContentLoadedMs: raw.domContentLoaded > 0 ? round(raw.domContentLoaded) : null,
      loadMs: raw.load > 0 ? round(raw.load) : null,
    };
    const failures = [];
    if (metrics.lcpMs === null) failures.push('lcp-unavailable');
    else if (metrics.lcpMs > LCP_POOR_MS) failures.push(`lcp>${LCP_POOR_MS}ms`);
    if (metrics.cls === null) failures.push('cls-unavailable');
    else if (metrics.cls > CLS_POOR) failures.push(`cls>${CLS_POOR}`);
    return {
      url,
      metrics,
      appRendered: raw.appRendered,
      pageErrors,
      gate: { ok: failures.length === 0, failures },
    };
  } catch (err) {
    return {
      url,
      metrics: null,
      appRendered: false,
      pageErrors: [],
      error: String(err?.message || err),
      gate: { ok: false, failures: [`navigation-error: ${String(err?.message || err)}`] },
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

function runProcess(exe, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(exe, args, {
      cwd: options.cwd,
      env: options.env || process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: Boolean(options.shell),
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        /* уже завершился */
      }
      resolve({ ok: false, code: null, stdout, stderr: `${stderr}\n[timeout ${options.timeoutMs}ms]` });
    }, options.timeoutMs || 60000);
    child.stdout.on('data', (d) => {
      stdout += String(d);
    });
    child.stderr.on('data', (d) => {
      stderr += String(d);
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, code: null, stdout, stderr: `${stderr}${String(err?.message || err)}` });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, code, stdout, stderr });
    });
  });
}

function resolveLighthouseCli() {
  try {
    const pkgPath = require.resolve('lighthouse/package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const binRel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.lighthouse;
    if (!binRel) return null;
    const cli = path.resolve(path.dirname(pkgPath), binRel);
    if (!fs.existsSync(cli)) return null;
    return { mode: 'node', exe: process.execPath, baseArgs: [cli], version: String(pkg.version || 'unknown') };
  } catch {
    return null;
  }
}

function findNpxCli() {
  const candidate = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  return fs.existsSync(candidate) ? candidate : null;
}

async function detectLighthouse() {
  const direct = resolveLighthouseCli();
  if (direct) return direct;
  const npxCli = findNpxCli();
  const useShell = !npxCli && process.platform === 'win32';
  const probe = npxCli
    ? await runProcess(process.execPath, [npxCli, '--no-install', 'lighthouse', '--version'], { timeoutMs: 20000 })
    : await runProcess('npx', ['--no-install', 'lighthouse', '--version'], { timeoutMs: 20000, shell: useShell });
  if (!probe.ok) return null;
  const versionLine = probe.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .pop();
  if (!versionLine) return null;
  return npxCli
    ? { mode: 'npx', exe: process.execPath, baseArgs: [npxCli, '--no-install', 'lighthouse'], version: versionLine }
    : { mode: 'npx', exe: 'npx', baseArgs: ['--no-install', 'lighthouse'], version: versionLine, shell: useShell };
}

async function runLighthouse(lh, url, tmpDir, index, chromePath) {
  const outFile = path.join(tmpDir, `lighthouse-${index}.json`);
  const args = [
    ...lh.baseArgs,
    url,
    `--only-categories=${LIGHTHOUSE_CATEGORIES}`,
    '--output=json',
    `--output-path=${outFile}`,
    '--quiet',
    '--chrome-flags=--headless=new --no-sandbox --disable-gpu',
  ];
  const env = { ...process.env };
  if (chromePath) env.CHROME_PATH = chromePath;
  try {
    const res = await runProcess(lh.exe, args, { timeoutMs: 180000, env, shell: Boolean(lh.shell) });
    if (!res.ok || !fs.existsSync(outFile)) {
      return {
        url,
        ok: false,
        error: String(res.stderr || res.stdout || `exit ${res.code}`)
          .trim()
          .slice(0, 600),
      };
    }
    const json = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    const score = (category) => {
      const value = json.categories?.[category]?.score;
      return typeof value === 'number' ? Math.round(value * 100) : null;
    };
    const auditValue = (auditId, digits = 1) => {
      const value = json.audits?.[auditId]?.numericValue;
      return typeof value === 'number' ? round(value, digits) : null;
    };
    return {
      url,
      ok: true,
      scores: {
        performance: score('performance'),
        accessibility: score('accessibility'),
        bestPractices: score('best-practices'),
      },
      metrics: {
        lcpMs: auditValue('largest-contentful-paint'),
        cls: auditValue('cumulative-layout-shift', 4),
        tbtMs: auditValue('total-blocking-time'),
      },
    };
  } catch (err) {
    return { url, ok: false, error: String(err?.message || err).slice(0, 600) };
  } finally {
    fs.rmSync(outFile, { force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const baseUrl = normalizeBaseUrl(args.base || process.env.QA_URL || DEFAULT_BASE_URL);
  const outPath = path.resolve(process.cwd(), args.out || process.env.QA_PERF_OUT || DEFAULT_OUT);
  const rawUrls = String(args.urls || process.env.QA_PERF_URLS || '').trim();
  const explicitUrls = rawUrls
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawUrls && explicitUrls.length === 0) {
    throw new Error(`QA_PERF_URLS/--urls не содержит ни одного URL: ${rawUrls}`);
  }
  const urlList =
    explicitUrls.length > 0 ? explicitUrls.map((item) => new URL(item, `${baseUrl}/`).href) : [`${baseUrl}/`];
  const settleMs = Number(process.env.QA_PERF_SETTLE_MS || DEFAULT_SETTLE_MS);
  if (!Number.isFinite(settleMs) || settleMs < 0) {
    throw new Error(`QA_PERF_SETTLE_MS должен быть неотрицательным числом, получено: ${process.env.QA_PERF_SETTLE_MS}`);
  }

  await waitForServer(baseUrl);

  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    throw new Error(
      'Пакет `playwright` не установлен. Установите: npm i -D playwright && npx playwright install chromium',
    );
  }

  let chromePath = null;
  try {
    chromePath = playwrightMod.chromium.executablePath();
  } catch {
    chromePath = null;
  }

  const results = [];
  for (const url of urlList) {
    results.push(await measureUrl(playwrightMod, url, settleMs));
  }

  let lighthouse = null;
  const lh = await detectLighthouse();
  if (!lh) {
    lighthouse = 'unavailable (npx lighthouse)';
  } else {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-lighthouse-'));
    try {
      const runs = [];
      for (let i = 0; i < urlList.length; i++) {
        runs.push(await runLighthouse(lh, urlList[i], tmpDir, i, chromePath));
      }
      lighthouse = { available: true, version: lh.version, mode: lh.mode, runs };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  const failures = [];
  for (const result of results) {
    for (const failure of result.gate.failures) failures.push(`${result.url}: ${failure}`);
  }

  const report = {
    tool: 'playwright-web-vitals',
    generatedAt: new Date().toISOString(),
    baseUrl,
    viewport: `${VIEWPORT.width}x${VIEWPORT.height}`,
    settleMs,
    blockedExternalHosts: ['telegram.org', 'supabase.co', 'fonts.googleapis.com', 'fonts.gstatic.com'],
    thresholds: { lcpPoorMs: LCP_POOR_MS, clsPoor: CLS_POOR },
    urls: results,
    lighthouse,
    summary: {
      urls: results.length,
      failures,
      ok: failures.length === 0,
    },
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(`[qa:perf] Playwright Web Vitals | viewport ${report.viewport} | settle ${settleMs}ms | base ${baseUrl}`);
  for (const result of results) {
    if (result.error) {
      console.log(`[qa:perf] ${result.url}: ERROR ${result.error}`);
      continue;
    }
    const m = result.metrics;
    console.log(
      `[qa:perf] ${result.url}: FCP=${m.fcpMs ?? 'n/a'}ms LCP=${m.lcpMs ?? 'n/a'}ms CLS=${m.cls} ` +
        `TBT-proxy=${m.tbtProxyMs}ms longTasks=${m.longTasks} -> ${result.gate.ok ? 'OK' : `FAIL (${result.gate.failures.join(', ')})`}`,
    );
  }
  if (typeof lighthouse === 'string') {
    console.log(`[qa:perf] lighthouse: ${lighthouse}`);
  } else {
    for (const run of lighthouse.runs) {
      if (run.ok) {
        console.log(
          `[qa:perf] lighthouse ${run.url}: perf=${run.scores.performance} a11y=${run.scores.accessibility} best=${run.scores.bestPractices}`,
        );
      } else {
        console.log(`[qa:perf] lighthouse ${run.url}: ERROR ${run.error}`);
      }
    }
  }
  console.log(`[qa:perf] report: ${outPath}`);
  if (failures.length > 0) {
    console.error(`[qa:perf] FAIL: ${failures.length} нарушений порогов Web Vitals`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exitCode = 1;
  } else {
    console.log(`[qa:perf] OK: LCP <= ${LCP_POOR_MS}ms и CLS <= ${CLS_POOR} на всех URL`);
  }
}

main().catch((err) => {
  console.error(`[qa:perf] FAIL: ${err?.message || err}`);
  process.exit(1);
});
