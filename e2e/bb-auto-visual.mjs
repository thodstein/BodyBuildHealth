/**
 * e2e/bb-auto-visual.mjs — D-07 (2026-12-21): визуальный QA ББ-авто на 390×844 и 1440×900
 * в светлой/тёмной/AMOLED-теме. Проверяет отсутствие горизонтального overflow и page/React
 * ошибок; скриншоты сохраняются в TEMP (не в репозиторий).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4181);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;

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
  try {
    await waitForServer(BASE_URL);
    const browser = await playwrightMod.chromium.launch({ headless: true });
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        serviceWorkers: 'block',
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
        .getByText(/Тренинг|Понятно|Принять|Продолжить|Гость/i)
        .first()
        .waitFor({ state: 'visible', timeout: 30000 });
      await dismissIntro(page);
      await page.getByText('Тренинг', { exact: false }).first().click();
      await page.getByText('Планировщик', { exact: false }).first().click();
      await page.getByText('ББ-авто', { exact: false }).first().click();
      const quickBtn = page.locator('[data-bb="workmode-quick"]').first();
      if (await quickBtn.isVisible().catch(() => false)) await quickBtn.click();
      await page.waitForTimeout(400);
      for (const theme of THEMES) {
        await page.evaluate((v) => {
          const el = document.documentElement;
          if (v) el.setAttribute('data-theme', v);
          else el.removeAttribute('data-theme');
        }, theme.value);
        await page.waitForTimeout(150);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
        if (overflow) issues.push(`${vp.name}/${theme.name}: horizontal overflow`);
        const file = path.join(outDir, `bb-auto-${vp.name}-${theme.name}.png`);
        await page.screenshot({ path: file, fullPage: false });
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
    console.log('[e2e:bb-auto:visual] OK: 390×844 & 1440×900 × dark/light/amoled, 0 overflow/console errors');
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
