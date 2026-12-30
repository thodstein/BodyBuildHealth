/**
 * e2e/combat-planner-smoke.mjs — Playwright E2E smoke for Combat Planner top-tier (2026-12-25).
 * Path: app → Тренинг → Планировщик → Единоборства → Home hero/пресеты →
 * упражнения (86) → методика/глоссарий → готовые программы → план (RU-сводка, HUD,
 * недели раньше аналитики) → пресет за 1 клик. Проверяет 0 pageerror/console-ошибок.
 * Run: node e2e/combat-planner-smoke.mjs  (Vite dev по умолчанию; BASE_URL — внешний сервер).
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4197);

/** Запуск Chromium: сначала bundled Playwright, иначе установленный Chrome (стабильнее на машинах без скачанного браузера). */
async function launchChromium(chromium) {
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    const candidates = [
      process.env.CHROME_PATH,
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    ].filter(Boolean);
    for (const p of candidates) {
      if (fs.existsSync(p)) return chromium.launch({ headless: true, executablePath: p });
    }
    try {
      return await chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
      throw err;
    }
  }
}
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const USE_DIST = process.env.E2E_USE_DIST === '1' && fs.existsSync('dist/index.html');

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not respond at ${url} within ${timeoutMs}ms`);
}

async function dismissIntro(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость', 'Пропустить']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(120);
    }
  }
}

async function openCombat(page) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(1000);
  await dismissIntro(page);
  await page.locator('nav[data-lx-nav] [data-tab="training"]:visible').first().click({ timeout: 15000 });
  await page.waitForTimeout(450);
  await page.locator('button[data-zone="planner"]').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('button[data-zone="planner"]').first().click({ timeout: 10000 });
  await page.waitForTimeout(350);
  await page.locator('button[data-track="combat"]').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('button[data-track="combat"]').first().click({ timeout: 10000 });
  await page.locator('.combat-constructor').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(350);
}

async function run() {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.error('[e2e:combat] playwright not installed');
    process.exit(1);
  }
  const ownServer = !process.env.BASE_URL;
  const viteArgs = USE_DIST
    ? ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
  const server = ownServer
    ? spawn(process.execPath, viteArgs, { stdio: 'ignore', env: { ...process.env, BROWSER: 'none' } })
    : null;
  let browser;
  const errors = [];
  try {
    await waitForServer(BASE_URL);
    browser = await launchChromium(chromium);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    await context.route(/^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i, (r) =>
      r.abort().catch(() => {}),
    );
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      const text = m.text();
      if (m.type() === 'error' && !/supabase|realtime|402|Failed to load resource|WebSocket/i.test(text)) {
        errors.push(`console: ${text}`);
      }
    });

    await openCombat(page);
    const home = page.locator('[data-cb="top-home"]').first();
    await home.waitFor({ state: 'visible', timeout: 15000 });
    const homeText = await home.innerText();
    for (const needle of [
      'Быстрый старт и обзор',
      'ТОП-уровень',
      'С чего начать',
      'Быстрый старт по пресетам',
      'Сегодня',
    ]) {
      if (!homeText.includes(needle)) throw new Error(`home missing: ${needle}`);
    }
    const todayBlock = page.locator('[data-cb="home-today"]').first();
    await todayBlock.waitFor({ state: 'visible', timeout: 5000 });
    if (!/План ещё не выбран|Сегодня|Следующая|План завершён/.test(await todayBlock.innerText())) {
      throw new Error('home-today block has no meaningful state');
    }
    const presetCount = await page.locator('[data-cb="home-preset"]').count();
    if (presetCount !== 8) throw new Error(`expected 8 home presets, got ${presetCount}`);
    if ((await page.locator('[data-cb="home-exercises"]').first().getAttribute('style'))?.indexOf('44px') === -1) {
      throw new Error('home-exercises button must be 44px');
    }

    // Упражнения: 86, поиск, подробности, возврат
    await page.locator('[data-cb="home-exercises"]').click();
    const lib = page.locator('[data-cb="exercise-library"]').first();
    await lib.waitFor({ state: 'visible', timeout: 10000 });
    const libText = await lib.innerText();
    if (!/120/.test(libText)) throw new Error('exercise library: expected 120 exercises');
    const totalBefore = await page.locator('[data-cb="exercise-card"]').count();
    if (totalBefore !== 120) throw new Error(`expected 120 cards, got ${totalBefore}`);
    await page.locator('[data-cb="exercise-search"]').fill('жим');
    await page.waitForTimeout(150);
    const filtered = await page.locator('[data-cb="exercise-card"]').count();
    if (!(filtered > 0 && filtered < 120)) throw new Error(`search did not filter exercises: ${filtered}`);
    await page.locator('[data-cb="exercise-more"]').first().click();
    const detail = page.locator('[data-cb="exercise-detail"]').first();
    await detail.waitFor({ state: 'visible', timeout: 5000 });
    const detailText = await detail.innerText();
    if (!/Мышцы/.test(detailText) || !/Доказательность/.test(detailText)) throw new Error('exercise detail incomplete');
    await page.locator('[data-cb="exercise-back"]').click();
    await page.locator('[data-cb="top-home"]').waitFor({ state: 'visible', timeout: 10000 });

    // Методика и источники + глоссарий
    await page.locator('[data-cb="home-knowledge"]').click();
    const hub = page.locator('[data-cb="knowledge-hub"]').first();
    await hub.waitFor({ state: 'visible', timeout: 10000 });
    const pCount = await page.locator('[data-cb="principle-card"]').count();
    if (pCount < 18) throw new Error(`expected >=18 principles, got ${pCount}`);
    if ((await page.locator('[data-cb="principle-card"] a[href^="https://pubmed.ncbi.nlm.nih.gov/"]').count()) === 0) {
      throw new Error('principles missing PubMed source links');
    }
    await page.locator('[data-cb="knowledge-tab"][data-tab="glossary"]').click();
    await page.locator('[data-cb="knowledge-search"]').fill('RIR');
    await page.waitForTimeout(150);
    const gText = await page.locator('[data-cb="knowledge-hub"]').innerText();
    if (!/RIR/.test(gText)) throw new Error('glossary search RIR failed');
    await page.locator('[data-cb="knowledge-back"]').click();
    await page.locator('[data-cb="top-home"]').waitFor({ state: 'visible', timeout: 10000 });

    // Готовые программы: библиотека, деталь, сборка по программе
    await page.locator('[data-cb="home-ready"]').click();
    const ready = page.locator('[data-cb="ready-library"]').first();
    await ready.waitFor({ state: 'visible', timeout: 15000 });
    const readyText = await ready.innerText();
    if (!/из 60/.test(readyText)) throw new Error('ready library: expected 60 programs count');
    const firstCard = page.locator('.cb-ready-card').first();
    await firstCard.getByRole('button', { name: 'Подробнее' }).click();
    await firstCard.locator('[data-cb="ready-detail"]').first().waitFor({ state: 'visible', timeout: 5000 });
    await firstCard.getByRole('button', { name: /Собрать план по программе/ }).click();
    await page.getByText('Сводка плана').first().waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('.cb-plan-actions').first().waitFor({ state: 'visible', timeout: 5000 });
    const summaryText = await page.locator('.cb-plan-summary').first().innerText();
    if (/boxing|intermediate|\bpower\b/.test(summaryText)) throw new Error('raw EN enums leaked into plan summary');
    if (!/Бокс/.test(summaryText)) throw new Error('RU discipline label missing in plan summary');
    await page.locator('[data-cb="plan-hud"]').first().waitFor({ state: 'visible', timeout: 5000 });
    const weeks = await page.locator('.cb-plan-week').count();
    if (weeks < 1) throw new Error('plan weeks not rendered');
    if ((await page.locator('[data-cb="plan-analytics"]').first().getAttribute('open')) !== null) {
      throw new Error('analytics should be collapsed by default');
    }
    const order = await page.evaluate(() => {
      const w = document.querySelector('.cb-plan-week');
      const a = document.querySelector('[data-cb="plan-analytics"]');
      return !!(w && a && w.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    if (!order) throw new Error('weeks must precede analytics');
    await page.locator('[data-cb="plan-analytics"] > summary').first().click();
    await page.locator('[data-cb="plan-fact"]').first().waitFor({ state: 'visible', timeout: 5000 });

    // Пресет с главной за 1 клик (свежая страница, чистое хранилище)
    await page.evaluate(() => {
      try {
        localStorage.removeItem('he_combat_ui_mode_v1');
        localStorage.removeItem('he_combat_ui_path_v1');
        localStorage.removeItem('he_combat_plan_v1');
        localStorage.removeItem('he_combat_plans_v1');
      } catch {}
    });
    await openCombat(page);
    await page.locator('[data-cb="home-preset"][data-preset-id="mma-camp-8"]').click();
    await page.getByText('Сводка плана').first().waitFor({ state: 'visible', timeout: 30000 });
    const presetSummary = await page.locator('.cb-plan-summary').first().innerText();
    if (!/ММА/.test(presetSummary) || !/Кэмп к бою/.test(presetSummary)) {
      throw new Error('preset mma-camp-8 plan summary missing RU labels');
    }
    if (await page.locator('.cb-plan-errors').count()) throw new Error('preset plan unexpectedly blocked');

    if (errors.length) throw new Error(`console/page errors:\n${errors.slice(0, 8).join('\n')}`);
    console.log('[e2e:combat] PASS: home/exercises/knowledge/ready/plan-analytics/preset');
  } finally {
    await browser?.close().catch(() => {});
    if (server) {
      try {
        server.kill();
      } catch {
        /* ignore */
      }
    }
  }
}

run().catch((e) => {
  console.error('[e2e:combat] FAIL:', e?.message || e);
  process.exit(1);
});
