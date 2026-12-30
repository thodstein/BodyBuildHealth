/**
 * e2e/support-hub-smoke.mjs — H8: контракт «точечный хаб → главный калькулятор → сценарий».
 *
 * Предпочитает `vite preview` поверх собранного `dist/` (или BASE_URL, либо запускает
 * `vite` dev server). Путь пользователя (viewport 390×844):
 *   БАДы → Общая информация → пилюля «🧮 Расчёты» → хаб «Точечные расчёты» →
 *   кнопка «Калькулятор поддержки» (handoff) → главный калькулятор →
 *   «💾 Сохранить текущий расчёт» → сценарий в списке → «Δ Сравнить» → блок Δ.
 * Проверяет отсутствие pageerror/фатального console и горизонтального overflow.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4182);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;

function assert(cond, msg) {
  if (!cond) throw new Error(`[e2e:support-hub] ${msg}`);
}

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`[e2e:support-hub] Server did not respond at ${url} within ${timeoutMs}ms`);
}

async function dismissIntroIfPresent(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(120);
    }
  }
}

async function run() {
  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    console.error(
      '[e2e:support-hub] Пакет `playwright` не установлен. Установите: `npm i -D playwright && npx playwright install chromium`.',
    );
    process.exit(1);
  }

  const ownServer = !process.env.BASE_URL;
  const hasDist = !process.env.E2E_NO_DIST && fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'));
  const viteBin = path.join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
  const viteArgs = hasDist
    ? [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];

  const server = ownServer
    ? spawn(process.execPath, viteArgs, {
        stdio: 'ignore',
        detached: false,
        env: { ...process.env, BROWSER: 'none' },
      })
    : null;

  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await playwrightMod.chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'ru-RU',
      serviceWorkers: 'block',
    });
    await context.route(
      /^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i,
      (route) => route.abort().catch(() => {}),
    );
    const page = await context.newPage();
    const pageErrors = [];
    const fatalConsole = [];
    page.on('pageerror', (err) => pageErrors.push(String(err?.stack || err)));
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (/Maximum update depth exceeded|does not recognize the `fetchPriority`|Minified React error/i.test(text)) {
        fatalConsole.push(text);
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.locator('#app').waitFor({ state: 'attached', timeout: 20000 });
    await page
      .getByText(/Здоровье|БАДы|Понятно|Принять|Продолжить|Гость/i)
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await dismissIntroIfPresent(page);

    // 1. Раздел «БАДы» → hero «Общая информация»
    await page.locator('nav[data-lx-nav] [data-tab="health"]:visible').first().click({ timeout: 15000 });
    await page.locator('[data-screen="health"] [data-tab="support"]:visible').first().click({ timeout: 15000 });
    const infoCard = page.locator('.support-hero-card[data-key="info"]').first();
    await infoCard.waitFor({ state: 'visible', timeout: 15000 });
    await infoCard.click();

    // 2. Пилюля «🧮 Расчёты» → точечный хаб
    const toolsPill = page.locator('.support-pills .support-pill', { hasText: 'Расчёты' }).first();
    await toolsPill.waitFor({ state: 'visible', timeout: 15000 });
    await toolsPill.click();
    const hub = page.locator('[data-hub="point"]').first();
    await hub.waitFor({ state: 'visible', timeout: 15000 });
    const hubText = await hub.innerText();
    assert(/Точечные расчёты/.test(hubText), 'hub header not rendered');
    assert(/6 инструментов/.test(hubText), 'hub must state «6 инструментов»');
    const pills = hub.locator('.support-pill');
    assert((await pills.count()) >= 6, `expected >=6 mode pills, got ${await pills.count()}`);
    const handoff = hub.locator('[data-main-calc-handoff="1"]').first();
    const handoffBox = await handoff.boundingBox();
    assert(handoffBox && handoffBox.height >= 44, `handoff touch target too small: ${handoffBox?.height}`);

    // 3. Handoff в главный калькулятор поддержки
    await handoff.click();
    const calc = page.locator('.sup-autocalc').first();
    await calc.waitFor({ state: 'visible', timeout: 20000 });
    const modeSwitch = page.locator('[data-calc="view-mode"]').first();
    await modeSwitch.waitFor({ state: 'visible', timeout: 15000 });

    // 4. Сценарий: сохранить → сравнить → Δ
    const scenarios = page.locator('[data-calc="scenarios"]').first();
    await scenarios.waitFor({ state: 'visible', timeout: 15000 });
    await scenarios.locator('[data-scenario-action="save"]').first().click();
    await page.waitForFunction(
      () => /1 \/ 5/.test(document.querySelector('[data-scenario-count]')?.textContent || ''),
      null,
      { timeout: 15000 },
    );
    const scenarioItem = scenarios.locator('[data-scenario-id]').first();
    await scenarioItem.waitFor({ state: 'visible', timeout: 10000 });
    await scenarioItem.locator('[data-scenario-action="compare"]').first().click();
    const diff = scenarios.locator('[data-scenario-diff]').first();
    await diff.waitFor({ state: 'visible', timeout: 20000 });
    const diffText = await diff.innerText();
    assert(/Δ «/.test(diffText), 'diff header missing');
    assert(/Риск до поддержки/.test(diffText), 'diff risk line missing');
    assert(/не медицинская рекомендация/i.test(diffText), 'medical disclaimer missing in diff');

    // 5. Нет горизонтального overflow на 390px
    const overflow = await page.evaluate(() => ({
      docScroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    assert(
      overflow.docScroll <= overflow.inner + 1,
      `horizontal overflow: doc ${overflow.docScroll} > viewport ${overflow.inner}`,
    );

    assert(pageErrors.length === 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert(fatalConsole.length === 0, `Fatal React console errors: ${fatalConsole.join(' | ')}`);
    console.log(
      `[e2e:support-hub] OK (${process.env.BASE_URL ? 'external' : hasDist ? 'vite preview' : 'vite dev'}, 390×844): hub → calculator → scenario save → Δ, docScroll=${overflow.docScroll}/${overflow.inner}`,
    );
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) {
      try {
        server.kill();
      } catch {
        /* already exited */
      }
    }
  }
}

run().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
