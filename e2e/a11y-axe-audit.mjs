/**
 * e2e/a11y-axe-audit.mjs — D-23 (волна 31): реальный аудит доступности через
 * axe-core (WCAG 2.1 A/AA) на ключевых экранах приложения в Playwright chromium.
 *
 * Дополняет структурный `e2e/support-a11y-audit.mjs` (хаб «БАДы»): здесь
 * подключается сам axe-core (`require.resolve('axe-core/axe.min.js')` +
 * `page.addScriptTag`) и прогоняется по экранам: главная («Сегодня»),
 * тренировка, питание, анализы и поддержка (через хаб «Здоровье»).
 *
 * Запуск:
 *   npm run qa:a11y
 *   npm run qa:a11y -- --base http://127.0.0.1:4173
 *   QA_URL=http://127.0.0.1:4173 QA_OUT=.tmp/qa/a11y.json node e2e/a11y-axe-audit.mjs
 *
 * Env/аргументы: QA_URL (база, по умолчанию http://127.0.0.1:4300), QA_OUT
 * (путь отчёта, по умолчанию a11y-axe-report.json), QA_SCREENS (список id
 * экранов через запятую), QA_SETTLE_MS (пауза после открытия экрана).
 *
 * Код выхода 1 — есть violations уровня serious/critical, ошибка навигации
 * или недоступный сервер; иначе 0. Ошибки отдельных экранов попадают в отчёт
 * как `error` и тоже валят гейт.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const DEFAULT_BASE_URL = 'http://127.0.0.1:4300';
const DEFAULT_OUT = 'a11y-axe-report.json';
const VIEWPORT = { width: 390, height: 844 };
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const GATING_IMPACTS = new Set(['serious', 'critical']);
/**
 * Отключённые правила axe (id -> опции). `label-content-name-mismatch` даёт
 * ложное срабатывание на кнопке поиска в AppBar: на мобильном видимая подпись
 * «Ctrl K» (aria-hidden) входит в aria-label «Поиск (Ctrl K)» — WCAG 2.5.3
 * выполнено, но axe вырезает содержимое скобок из accessible name и сравнивает
 * «ctrl k» с «поиск». Остальные правила (включая moderate meta-viewport)
 * остаются в отчёте; гейт реагирует только на serious/critical.
 */
const AXE_RULES = { 'label-content-name-mismatch': { enabled: false } };
const DISABLED_RULES = Object.entries(AXE_RULES)
  .filter(([, options]) => options && options.enabled === false)
  .map(([id]) => id);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--base' || token === '--out' || token === '--screens') {
      const value = argv[++i];
      if (!value) throw new Error(`Не указано значение для ${token}`);
      args[token.slice(2)] = value;
    } else if (token.startsWith('--base=')) {
      args.base = token.slice('--base='.length);
    } else if (token.startsWith('--out=')) {
      args.out = token.slice('--out='.length);
    } else if (token.startsWith('--screens=')) {
      args.screens = token.slice('--screens='.length);
    } else {
      throw new Error(`Неизвестный аргумент: ${token}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(
    [
      'Usage: node e2e/a11y-axe-audit.mjs [--base URL] [--out FILE] [--screens id,id,...]',
      `  --base     база приложения (env QA_URL, по умолчанию ${DEFAULT_BASE_URL})`,
      `  --out      путь отчёта (env QA_OUT, по умолчанию ${DEFAULT_OUT})`,
      '  --screens  подмножество экранов: home,training,nutrition,labs,support,raw',
    ].join('\n'),
  );
}

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || '').trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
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

async function dismissIntroIfPresent(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(400);
    }
  }
}

async function clickVisible(page, selector, timeout = 15000) {
  const loc = page.locator(selector).first();
  await loc.waitFor({ state: 'visible', timeout });
  await loc.click({ timeout });
}

/**
 * Экраны приложения. Навигация повторяет конвенцию `e2e/*`:
 * нижний док `nav[data-lx-nav] [data-tab=...]`, хаб «Здоровье» —
 * `[data-screen="health"] [data-tab="labs"|"support"]`.
 * Служебный экран `raw` аудитит базовую страницу как есть (без навигации
 * по оболочке) — удобно для произвольной HTML-страницы/стенда.
 */
const SCREENS = [
  {
    id: 'raw',
    title: 'Страница как есть (без навигации по оболочке)',
    raw: true,
    ready: 'body',
    async open() {},
  },
  {
    id: 'home',
    title: 'Сегодня (главная)',
    ready: '[data-screen="home"]',
    async open(page) {
      await clickVisible(page, 'nav[data-lx-nav] [data-tab="home"]:visible');
    },
  },
  {
    id: 'training',
    title: 'Тренировка',
    ready: '.training-screen',
    async open(page) {
      await clickVisible(page, 'nav[data-lx-nav] [data-tab="training"]:visible');
    },
  },
  {
    id: 'nutrition',
    title: 'Питание',
    // Лендинг раздела — .nutrition-hero, вкладки внутри раздела — .nutrition-screen.
    ready: '.nutrition-hero, .nutrition-screen',
    async open(page) {
      await clickVisible(page, 'nav[data-lx-nav] [data-tab="nutrition"]:visible');
    },
  },
  {
    id: 'labs',
    title: 'Анализы (Здоровье → Анализы)',
    ready: '.labs',
    async open(page) {
      await clickVisible(page, 'nav[data-lx-nav] [data-tab="health"]:visible');
      await page.locator('[data-screen="health"]').first().waitFor({ state: 'visible', timeout: 15000 });
      await clickVisible(page, '[data-screen="health"] [data-tab="labs"]:visible');
    },
  },
  {
    id: 'support',
    title: 'БАДы / поддержка (Здоровье → БАДы)',
    ready: '.support-screen',
    async open(page) {
      await clickVisible(page, 'nav[data-lx-nav] [data-tab="health"]:visible');
      await page.locator('[data-screen="health"]').first().waitFor({ state: 'visible', timeout: 15000 });
      await clickVisible(page, '[data-screen="health"] [data-tab="support"]:visible');
    },
  },
];

function selectScreens(raw) {
  const defaults = SCREENS.filter((screen) => !screen.raw);
  if (!raw) return defaults;
  const requested = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (requested.length === 0) return defaults;
  const byId = new Map(SCREENS.map((s) => [s.id, s]));
  const unknown = requested.filter((id) => !byId.has(id));
  if (unknown.length > 0) {
    throw new Error(`Неизвестные экраны: ${unknown.join(', ')} (доступны: ${SCREENS.map((s) => s.id).join(', ')})`);
  }
  return requested.map((id) => byId.get(id));
}

function resolveAxe() {
  let scriptPath = null;
  let version = null;
  try {
    scriptPath = require.resolve('axe-core/axe.min.js');
    const pkgPath = require.resolve('axe-core/package.json');
    version = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version;
  } catch {
    throw new Error('Пакет `axe-core` не установлен. Выполните: npm install -D axe-core');
  }
  return { scriptPath, version };
}

async function runAxe(page, axePath) {
  const hasAxe = await page.evaluate(() => typeof window.axe !== 'undefined');
  if (!hasAxe) await page.addScriptTag({ path: axePath });
  return page.evaluate(
    async (config) => {
      const result = await window.axe.run(document, {
        runOnly: { type: 'tag', values: config.tags },
        rules: config.rules,
      });
      return {
        violations: result.violations.map((v) => ({
          id: v.id,
          impact: v.impact || null,
          help: v.help,
          description: v.description,
          helpUrl: v.helpUrl,
          tags: v.tags,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            html: String(n.html || '').slice(0, 300),
            failureSummary: String(n.failureSummary || '').slice(0, 400),
          })),
        })),
        counts: {
          violations: result.violations.length,
          passes: result.passes.length,
          incomplete: result.incomplete.length,
          inapplicable: result.inapplicable.length,
        },
      };
    },
    { tags: WCAG_TAGS, rules: AXE_RULES },
  );
}

function summarizeScreen(violations) {
  const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0, unknown: 0 };
  let nodes = 0;
  for (const v of violations) {
    const impact = v.impact && Object.prototype.hasOwnProperty.call(byImpact, v.impact) ? v.impact : 'unknown';
    byImpact[impact] += 1;
    nodes += v.nodes.length;
  }
  return { rules: violations.length, nodes, byImpact };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const baseUrl = normalizeBaseUrl(args.base || process.env.QA_URL || DEFAULT_BASE_URL);
  const outPath = path.resolve(process.cwd(), args.out || process.env.QA_OUT || DEFAULT_OUT);
  const screens = selectScreens(args.screens || process.env.QA_SCREENS);
  const settleMs = Number(process.env.QA_SETTLE_MS || 1000);
  if (!Number.isFinite(settleMs) || settleMs < 0) {
    throw new Error(`QA_SETTLE_MS должен быть неотрицательным числом, получено: ${process.env.QA_SETTLE_MS}`);
  }
  const axe = resolveAxe();

  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    throw new Error(
      'Пакет `playwright` не установлен. Установите: npm i -D playwright && npx playwright install chromium',
    );
  }

  await waitForServer(baseUrl);

  const generatedAt = new Date().toISOString();
  const screensOut = [];
  let browser;
  try {
    browser = await playwrightMod.chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'ru-RU',
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    await context.route(
      /^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i,
      (route) => route.abort().catch(() => {}),
    );
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err?.stack || err)));

    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const rawOnly = screens.every((screen) => screen.raw);
    if (!rawOnly) {
      await page.locator('#app').waitFor({ state: 'attached', timeout: 20000 });
      await page.locator('nav[data-lx-nav]').first().waitFor({ state: 'visible', timeout: 45000 });
      await dismissIntroIfPresent(page);
    }

    for (const screen of screens) {
      const errorsBefore = pageErrors.length;
      try {
        await screen.open(page);
        await page.locator(screen.ready).first().waitFor({ state: 'visible', timeout: 30000 });
        await dismissIntroIfPresent(page);
        if (settleMs > 0) await page.waitForTimeout(settleMs);
        const result = await runAxe(page, axe.scriptPath);
        screensOut.push({
          id: screen.id,
          title: screen.title,
          url: `${baseUrl}/`,
          violations: result.violations,
          counts: result.counts,
          summary: summarizeScreen(result.violations),
          pageErrors: pageErrors.slice(errorsBefore),
        });
      } catch (err) {
        screensOut.push({
          id: screen.id,
          title: screen.title,
          url: `${baseUrl}/`,
          error: String(err?.message || err),
          violations: [],
          counts: { violations: 0, passes: 0, incomplete: 0, inapplicable: 0 },
          summary: summarizeScreen([]),
          pageErrors: pageErrors.slice(errorsBefore),
        });
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
  }

  const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0, unknown: 0 };
  const byRule = {};
  const gateFailures = [];
  let totalNodes = 0;
  for (const screen of screensOut) {
    if (screen.error) {
      gateFailures.push(`${screen.id}: ошибка открытия экрана (${screen.error})`);
      continue;
    }
    for (const v of screen.violations) {
      const impact = v.impact && Object.prototype.hasOwnProperty.call(byImpact, v.impact) ? v.impact : 'unknown';
      byImpact[impact] += 1;
      byRule[v.id] = (byRule[v.id] || 0) + 1;
      totalNodes += v.nodes.length;
      if (GATING_IMPACTS.has(v.impact)) {
        gateFailures.push(`${screen.id}: ${v.id} (${v.impact}, nodes=${v.nodes.length})`);
      }
    }
  }

  const report = {
    tool: 'axe-core',
    axeVersion: axe.version,
    generatedAt,
    baseUrl,
    viewport: `${VIEWPORT.width}x${VIEWPORT.height}`,
    reducedMotion: true,
    wcagTags: WCAG_TAGS,
    disabledRules: DISABLED_RULES,
    screens: screensOut,
    summary: {
      screens: screensOut.length,
      screensFailed: screensOut.filter((s) => s.error).length,
      totalViolations: Object.values(byImpact).reduce((a, b) => a + b, 0),
      totalNodes,
      byImpact,
      byRule,
      gateFailures,
      ok: gateFailures.length === 0,
    },
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(
    `[qa:a11y] axe-core ${axe.version} | WCAG 2.1 A/AA | viewport ${report.viewport} | base ${baseUrl}` +
      (DISABLED_RULES.length > 0 ? ` | disabled rules: ${DISABLED_RULES.join(', ')}` : ''),
  );
  for (const screen of screensOut) {
    if (screen.error) {
      console.log(`[qa:a11y] ${screen.id} (${screen.title}): ERROR ${screen.error}`);
      continue;
    }
    const s = screen.summary;
    console.log(
      `[qa:a11y] ${screen.id} (${screen.title}): violations=${s.rules} nodes=${s.nodes} ` +
        `(critical=${s.byImpact.critical} serious=${s.byImpact.serious} moderate=${s.byImpact.moderate} minor=${s.byImpact.minor})`,
    );
  }
  console.log(`[qa:a11y] report: ${outPath}`);
  if (gateFailures.length > 0) {
    console.error(`[qa:a11y] FAIL: ${gateFailures.length} serious/critical нарушений или ошибок экранов`);
    for (const failure of gateFailures) console.error(`  - ${failure}`);
    process.exitCode = 1;
  } else {
    console.log('[qa:a11y] OK: серьёзных (serious/critical) нарушений доступности не найдено');
  }
}

main().catch((err) => {
  console.error(`[qa:a11y] FAIL: ${err?.message || err}`);
  process.exit(1);
});
