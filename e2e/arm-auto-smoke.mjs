/**
 * e2e/arm-auto-smoke.mjs — Playwright E2E smoke for ARM Planner v2 (2026-12-22).
 * Checks: Training -> Планирование -> Арм -> ARM v2 Home (two paths/modes),
 * ready library (64) + detail, Fast build -> PlanViewer, WhySheet, PRO workspace + PED.
 * Uses `vite preview` if dist exists, else Vite dev server. Run: node e2e/arm-auto-smoke.mjs
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4181);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;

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
  throw new Error(`Server did not respond at ${url}`);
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

async function run() {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.error('[e2e:arm] playwright not installed');
    process.exit(1);
  }
  const ownServer = !process.env.BASE_URL;
  const hasDist = fs.existsSync('dist/index.html');
  const viteArgs = hasDist
    ? ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
  const server = ownServer
    ? spawn(process.execPath, viteArgs, { stdio: 'ignore', env: { ...process.env, BROWSER: 'none' } })
    : null;
  let browser;
  const errors = [];
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      const text = m.text();
      // Внешние Supabase/realtime ошибки (402) не относятся к ARM-планировщику и бывают без сети.
      if (m.type() === 'error' && !/supabase|realtime|status of 402|Failed to load resource|WebSocket/i.test(text)) {
        errors.push(`console: ${text}`);
      }
    });
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(1200);
    await dismissIntro(page);
    // Переход в Тренинг → Планировщик → Арм
    await page.waitForTimeout(600);
    await page.getByText('Тренинг', { exact: true }).first().click({ timeout: 15000 });
    await page.waitForTimeout(500);
    const plannerZone = page.locator('button[data-zone="planner"]').first();
    await plannerZone.waitFor({ state: 'visible', timeout: 15000 });
    await plannerZone.click({ timeout: 10000 });
    await page.waitForTimeout(400);
    await page.locator('button[data-track="arm"]').first().click({ timeout: 10000 });
    await page.locator('[data-arm="v2-app"]').waitFor({ state: 'visible', timeout: 20000 });
    const overflow0 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow0 > 1) throw new Error(`horizontal overflow on Home: ${overflow0}px`);

    // Home: два пути + режимы
    await page.locator('[data-arm="v2-path-ready"]').waitFor({ state: 'visible' });
    await page.locator('[data-arm="v2-path-data"]').waitFor({ state: 'visible' });
    await page.locator('[data-arm="v2-path-ready"]').click();
    await page.locator('[data-arm="v2-library"]').waitFor({ state: 'visible', timeout: 15000 });
    const libText = await page.locator('[data-arm="v2-library"]').innerText();
    if (!/64/.test(libText)) throw new Error('library: expected 64 programs count');
    await page.getByRole('button', { name: 'Подробнее' }).first().click();
    await page.locator('[data-arm="v2-program-detail"]').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: '← К списку' }).click();
    await page.getByRole('button', { name: '← На главную' }).click();
    await page.locator('[data-arm="v2-home"]').waitFor({ state: 'visible' });

    // Fast build -> PlanViewer -> WhySheet
    await page.locator('[data-arm="v2-mode-switch"] button', { hasText: 'Быстрый' }).click();
    await page.locator('[data-arm="v2-path-data"]').click();
    await page.locator('[data-arm="v2-fast"]').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Собрать план' }).click();
    await page.locator('[data-arm="v2-plan-viewer"]').waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('.av2-why-btn').first().click();
    await page.getByRole('dialog').waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });

    // PlanViewer анализа/экспорт
    await page.getByRole('tab', { name: 'Объём и графики' }).click();
    await page.getByText('Heatmap v2').waitFor({ state: 'visible' });
    await page.getByRole('tab', { name: 'Экспорт' }).click();
    await page.locator('textarea[aria-label="Предпросмотр экспорта"]').waitFor({ state: 'visible' });

    // PRO workspace + PED
    await page.getByRole('button', { name: /Назад/i }).first().click();
    await page
      .getByRole('button', { name: /На главную/i })
      .first()
      .click();
    await page.locator('[data-arm="v2-mode-switch"] button', { hasText: 'Про' }).click();
    await page.locator('[data-arm="v2-path-data"]').click();
    await page.locator('[data-arm="v2-pro"]').waitFor({ state: 'visible' });
    await page.getByRole('tab', { name: 'ПЭД' }).click();
    await page.locator('[data-arm="v2-ped-console"]').waitFor({ state: 'visible' });
    const pedText = await page.locator('[data-arm="v2-ped-console"]').innerText();
    if (!/не медицинская рекомендация/i.test(pedText)) throw new Error('PED console missing disclaimer');

    const overflow1 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow1 > 1) throw new Error(`horizontal overflow in PRO: ${overflow1}px`);
    if (errors.length) throw new Error(`console/page errors:\n${errors.slice(0, 8).join('\n')}`);
    console.log('[e2e:arm] PASS: home/library/detail/fast/plan/why/analysis/export/pro/ped');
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
  console.error('[e2e:arm] FAIL:', e?.message || e);
  process.exit(1);
});
