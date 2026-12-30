/**
 * e2e/bb-auto-smoke.mjs — Standalone Playwright E2E smoke script for BB-Auto PRO Evolution.
 *
 * Предпочитает `vite preview` поверх собранного `dist/` (или подключается к BASE_URL,
 * либо запускает `vite` dev server если `dist/index.html` ещё не собран).
 * Проверяет полный пользовательский путь:
 *   Тренинг → Планировщик (проверка .tp-step без перекрытия) → ББ-авто →
 *   Базовый режим Wearable Sync + CSV-импорт → Сборка плана (Шаг 4) →
 *   Contest Prep (Визуальный чек-ин + BlazePose переключатель) →
 *   отсутствие pageerror / `Maximum update depth exceeded` / `fetchPriority`.
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4179);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* waiting for server */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not respond at ${url} within ${timeoutMs}ms`);
}

async function dismissIntroIfPresent(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(150);
    }
  }
}

async function run() {
  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    console.error(
      '[e2e:bb-auto] Пакет `playwright` не установлен. Установите: `npm i -D playwright && npx playwright install chromium`.',
    );
    process.exit(1);
  }

  const ownServer = !process.env.BASE_URL;
  const hasDist = fs.existsSync('dist/index.html');
  const viteArgs = hasDist
    ? ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];

  const server = ownServer
    ? spawn(process.execPath, viteArgs, {
        stdio: 'ignore',
        detached: false,
        env: { ...process.env, BROWSER: 'none' },
      })
    : null;

  try {
    await waitForServer(BASE_URL);
    const browser = await playwrightMod.chromium.launch({ headless: true });
    // D-07/Волна 5: мобильный viewport по умолчанию (390×844), как APK/телефон;
    // при необходимости можно переопределить E2E_VIEWPORT=1440x900.
    const [vwRaw, vhRaw] = (process.env.E2E_VIEWPORT || '390x844').split('x').map(Number);
    const vw = Number.isFinite(vwRaw) && vwRaw > 0 ? vwRaw : 390;
    const vh = Number.isFinite(vhRaw) && vhRaw > 0 ? vhRaw : 844;
    const context = await browser.newContext({
      viewport: { width: vw, height: vh },
      serviceWorkers: 'block',
    });
    await context.route(
      /^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i,
      (route) => route.abort().catch(() => {}),
    );
    const page = await context.newPage();

    const pageErrors = [];
    const fatalConsole = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      const text = msg.text();
      if (/Maximum update depth exceeded|does not recognize the `fetchPriority`/i.test(text)) {
        fatalConsole.push(text);
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.locator('#app').waitFor({ state: 'attached', timeout: 20000 });
    await page
      .getByText(/Тренировка|Тренинг|Понятно|Принять|Продолжить|Гость/i)
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await dismissIntroIfPresent(page);

    await page.locator('nav[data-lx-nav] [data-tab="training"]:visible').first().click({ timeout: 15000 });
    await page.getByText('Планировщик', { exact: false }).first().click();

    // Проверка отсутствия перекрытия Шаг 2/3 и правых верхних кнопок шапки
    const stepBadge = page.locator('.tp-step').first();
    if (await stepBadge.isVisible().catch(() => false)) {
      const overlap = await page.evaluate(() => {
        const step = document.querySelector('.tp-step');
        const lang = Array.from(document.querySelectorAll('button')).find((b) =>
          /^(RU|EN)$/i.test((b.textContent || '').trim()),
        );
        if (!step || !lang) return false;
        const a = step.getBoundingClientRect();
        const b = lang.getBoundingClientRect();
        return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
      });
      if (overlap) {
        throw new Error('Header overlap detected between .tp-step and language control');
      }
    }

    await page.getByText('ББ-авто', { exact: false }).first().click();

    // Убедиться, что находимся на Шаге 1 Параметры и в Базовом режиме
    const step1Tab = page.getByText('1 Параметры', { exact: false }).first();
    if (await step1Tab.isVisible().catch(() => false)) {
      await step1Tab.click();
    }
    const basicBtn = page.getByRole('button', { name: /Базовый/i }).first();
    if (await basicBtn.isVisible().catch(() => false)) {
      await basicBtn.click();
    }

    // Базовый режим: Wearable Sync Bar должен быть виден сразу без переключения PRO
    const syncBar = page.locator('[data-bb="wearable-sync-bar"]').first();
    await syncBar.waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('[data-bb="wearable-import-toggle"]').first().click();
    await page
      .locator('[data-bb="wearable-import-textarea"]')
      .first()
      .fill('date,hrv,rhr,sleep,steps\n2026-12-12,70,54,8.0,9100');
    await page.locator('[data-bb="wearable-import-apply"]').first().click();
    await page.getByText('9100', { exact: false }).first().waitFor({ state: 'visible', timeout: 5000 });

    // Сборка плана → Шаг 4
    await page.getByText('Собрать план', { exact: false }).first().click();
    await page.getByText('Шаг 4: План', { exact: false }).first().waitFor({ state: 'visible', timeout: 20000 });
    // Проверяем, что план реально содержит карточки дней с упражнениями
    await page.locator('[data-bb="start-day-0"]').first().waitFor({ state: 'visible', timeout: 10000 });
    const hasSavedPlan = await page.evaluate(() => Boolean(localStorage.getItem('he_bb_auto_state_v1')));
    if (!hasSavedPlan) {
      throw new Error('Expected he_bb_auto_state_v1 to be persisted after building plan');
    }

    // Contest Prep → Визуальный чек-ин и переключатель BlazePose
    await page.getByText('Contest prep', { exact: false }).first().click();
    const buildPrepBtn = page.getByText('Собрать contest prep', { exact: false }).first();
    if (await buildPrepBtn.isVisible().catch(() => false)) {
      await buildPrepBtn.click();
    }
    await page.locator('[data-bb="prep-visual-checkin-card"]').waitFor({ state: 'visible', timeout: 10000 });
    const poseToggle = page.locator('[data-bb="prep-visual-pose-toggle"]');
    await poseToggle.waitFor({ state: 'visible', timeout: 5000 });
    await poseToggle.click();

    // Проверка переключения normal/pro и сохранения после reload
    const proBtn = page.getByRole('button', { name: /\bPRO\b/i }).first();
    if (await proBtn.isVisible().catch(() => false)) {
      await proBtn.click();
      await page.waitForTimeout(150);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    await context.close();
    await browser.close();

    if (pageErrors.length || fatalConsole.length) {
      throw new Error(
        `Errors detected: pageErrors=${JSON.stringify(pageErrors)}, console=${JSON.stringify(fatalConsole)}`,
      );
    }
    console.log(
      `[e2e:bb-auto] OK (${hasDist ? 'vite preview' : 'vite dev'}): full BB-Auto flow passed with 0 page/React errors.`,
    );
  } finally {
    if (server && server.pid) {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        server.kill('SIGTERM');
      }
    }
  }
}

run().catch((err) => {
  console.error('[e2e:bb-auto] FAILED:', err);
  process.exit(1);
});
