/**
 * e2e/bb-auto-smoke.mjs — Standalone Playwright E2E smoke script for BB-Auto PRO Evolution.
 *
 * Запускает Vite dev server на 127.0.0.1:4179 (или подключается к BASE_URL),
 * проверяет полный пользовательский путь:
 *   Тренинг → Планировщик → ББ-авто → Базовый режим Wearable Sync →
 *   Сборка плана (Шаг 4) → Contest Prep (Визуальный чек-ин + BlazePose кнопка) →
 *   отсутствие pageerror / `Maximum update depth exceeded`.
 */
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4179);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* waiting for server */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Dev server did not respond at ${url} within ${timeoutMs}ms`);
}

async function run() {
  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    console.error('[e2e:bb-auto] Пакет `playwright` не установлен. Установите: `npm i -D playwright && npx playwright install chromium`.');
    process.exit(1);
  }

  const ownServer = !process.env.BASE_URL;
  const server = ownServer
    ? spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT)], {
        stdio: 'ignore',
        detached: false,
      })
    : null;

  try {
    await waitForServer(BASE_URL);
    const browser = await playwrightMod.chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

    const pageErrors = [];
    const fatalConsole = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      const text = msg.text();
      if (/Maximum update depth exceeded|does not recognize the `fetchPriority`/i.test(text)) {
        fatalConsole.push(text);
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.getByText('Тренинг', { exact: false }).first().click();
    await page.getByText('Планировщик', { exact: false }).first().click();
    await page.getByText('ББ-авто', { exact: false }).first().click();

    // Базовый режим: Wearable Sync Bar должен быть виден сразу без переключения PRO
    await page.locator('[data-bb="wearable-sync-bar"]').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-bb="wearable-import-toggle"]').first().click();
    await page.locator('[data-bb="wearable-import-textarea"]').first().fill('date,hrv,rhr,sleep,steps\n2026-12-12,70,54,8.0,9100');
    await page.locator('[data-bb="wearable-import-apply"]').first().click();

    // Сборка плана → Шаг 4
    await page.getByText('Собрать план', { exact: false }).first().click();
    await page.getByText('Шаг 4: План', { exact: false }).first().waitFor({ state: 'visible', timeout: 15000 });

    // Contest Prep → Визуальный чек-ин и кнопка BlazePose
    await page.getByText('Contest prep', { exact: false }).first().click();
    const buildPrepBtn = page.getByText('Собрать contest prep', { exact: false }).first();
    if (await buildPrepBtn.isVisible()) await buildPrepBtn.click();
    await page.locator('[data-bb="prep-visual-checkin-card"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-bb="prep-visual-pose-toggle"]').waitFor({ state: 'visible' });

    await browser.close();

    if (pageErrors.length || fatalConsole.length) {
      throw new Error(`Errors detected: pageErrors=${JSON.stringify(pageErrors)}, console=${JSON.stringify(fatalConsole)}`);
    }
    console.log('[e2e:bb-auto] OK: full BB-Auto flow passed with 0 page/React errors.');
  } finally {
    if (server) server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('[e2e:bb-auto] FAILED:', err);
  process.exit(1);
});
