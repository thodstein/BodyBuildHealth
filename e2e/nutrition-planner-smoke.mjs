import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.E2E_PORT || 4180);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Nutrition E2E assertion failed: ${msg}`);
  }
}

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // ignore until server responds
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

async function dismissIntroIfPresent(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
    }
  }
}

async function main() {
  const cwd = process.cwd();
  const hasDist = fs.existsSync(path.join(cwd, 'dist', 'index.html'));
  const viteBin = path.join(cwd, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteArgs = hasDist
    ? [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1']
    : [viteBin, '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'];

  const server = spawn(process.execPath, viteArgs, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0' },
  });

  const pageErrors = [];
  const fatalConsole = [];

  let browser;
  try {
    await waitForServer(BASE_URL, 30000);
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: 'ru-RU',
    });

    await context.route(
      /^https?:\/\/([^/]*telegram\.org|[^/]*supabase\.co|fonts\.(googleapis|gstatic)\.com)\b/i,
      (route) => route.abort(),
    );

    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(String(err && err.stack ? err.stack : err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (/Maximum update depth exceeded|does not recognize the `fetchPriority`/i.test(text)) {
          fatalConsole.push(text);
        }
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.locator('#app').waitFor({ state: 'attached', timeout: 20000 });
    await page
      .getByText(/Питание|Тренировка|Тренинг|Понятно|Принять|Продолжить|Гость/i)
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await dismissIntroIfPresent(page);

    // 1. Переключаемся на экран «Питание» и открываем «Мой рацион»
    await page.locator('nav[data-lx-nav] [data-tab="nutrition"]:visible').first().click({ timeout: 15000 });
    await dismissIntroIfPresent(page);

    const rationCard = page.getByText('Мой рацион', { exact: false }).first();
    await rationCard.waitFor({ state: 'visible', timeout: 15000 });
    await rationCard.click();

    // 2. Генерация индивидуального плана питания
    const genBtn = page.getByRole('button', { name: /Сгенерировать план питания|Перегенерировать/i }).first();
    await genBtn.waitFor({ state: 'visible', timeout: 15000 });
    await genBtn.click();

    await page.waitForFunction(
      () =>
        /Завтрак/.test(document.body.innerText) &&
        (/Обед/.test(document.body.innerText) || /Ужин/.test(document.body.innerText)),
      { timeout: 30000 },
    );

    const bodyTextAfterGen = await page.locator('body').innerText();
    assert(!/\bNaN\b/.test(bodyTextAfterGen), 'Found NaN in rendered Nutrition Planner text');
    assert(!/\bundefined\b/.test(bodyTextAfterGen), 'Found literal undefined in rendered Nutrition Planner text');
    assert(/\d+\s*ккал/i.test(bodyTextAfterGen), 'Expected finite kcal value in generated plan');

    // 3. Проверка открытия режима БУЧ
    const carbCycleBtn = page.getByRole('button', { name: /БУЧ/i }).first();
    await carbCycleBtn.scrollIntoViewIfNeeded().catch(() => {});
    await carbCycleBtn.waitFor({ state: 'visible', timeout: 10000 });
    await carbCycleBtn.click();
    await page
      .getByText('Белково-углеводное чередование', { exact: false })
      .first()
      .waitFor({ state: 'visible', timeout: 10000 });

    // 4. Возврат к меню раздела и открытие «Дневник и аналитика»
    await page.getByRole('button', { name: 'Назад' }).first().click();
    const diaryCard = page.getByText('Дневник и аналитика', { exact: false }).first();
    await diaryCard.waitFor({ state: 'visible', timeout: 10000 });
    await diaryCard.click();
    await page.getByText('📝 Дневник', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    const diaryBodyText = await page.locator('body').innerText();
    assert(!/\bNaN\b/.test(diaryBodyText), 'Found NaN after switching to Дневник');

    assert(pageErrors.length === 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert(fatalConsole.length === 0, `Fatal React console errors: ${fatalConsole.join(' | ')}`);

    console.log('Nutrition Planner Playwright E2E smoke passed.');
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (server && server.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f'], { stdio: 'ignore' });
      } else {
        server.kill('SIGTERM');
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
