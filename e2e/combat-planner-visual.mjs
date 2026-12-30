/**
 * e2e/combat-planner-visual.mjs — визуальный QA планировщика единоборств (25.12.2026).
 * 390×844 и 1440×900 × темы dark/light/amoled: главная, упражнения, методика,
 * готовые программы, план. Ловит горизонтальный overflow, ошибки консоли и мелкие тапы.
 * Запуск: node e2e/combat-planner-visual.mjs (Vite dev; BASE_URL — внешний сервер).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4198);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const USE_DIST = process.env.E2E_USE_DIST === '1' && fs.existsSync('dist/index.html');
const OUT_DIR = process.env.COMBAT_VISUAL_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'combat-visual-2026-12-25-'));

/** Запуск Chromium: сначала bundled Playwright, иначе установленный Chrome. */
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

async function waitForServer(url, timeoutMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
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
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость', 'Пропустить']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(100);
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

async function openCombat(page) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(900);
  await dismissIntro(page);
  await page.locator('nav[data-lx-nav] [data-tab="training"]:visible').first().click({ timeout: 15000 });
  await page.waitForTimeout(350);
  await page.locator('button[data-zone="planner"]').first().click({ timeout: 10000 });
  await page.waitForTimeout(250);
  await page.locator('button[data-track="combat"]').first().click({ timeout: 10000 });
  await page.locator('.combat-constructor').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(250);
}

async function main() {
  const { chromium } = await import('playwright');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const viteArgs = USE_DIST
    ? ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
  const server = process.env.BASE_URL
    ? null
    : spawn(process.execPath, viteArgs, { stdio: 'ignore', env: { ...process.env, BROWSER: 'none' } });
  const issues = [];
  const shots = [];
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await launchChromium(chromium);
    for (const vp of VIEWPORTS) {
      for (const theme of THEMES) {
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
        const tag = `${vp.name}-${theme.name}`;
        page.on('pageerror', (e) => issues.push(`${tag}: pageerror ${e.message}`));
        page.on('console', (m) => {
          if (m.type() === 'error' && !/supabase|realtime|402|Failed to load resource|WebSocket/i.test(m.text())) {
            issues.push(`${tag}: console ${m.text()}`);
          }
        });
        await openCombat(page);
        await page.addStyleTag({
          content:
            '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}',
        });
        await page.evaluate((v) => {
          const el = document.documentElement;
          if (v) el.setAttribute('data-theme', v);
          else el.removeAttribute('data-theme');
        }, theme.value);
        await page.waitForTimeout(150);

        const check = async (label) => {
          const res = await page.evaluate(() => {
            const overflow = document.documentElement.scrollWidth - window.innerWidth;
            const offenders = [];
            for (const el of Array.from(document.querySelectorAll('.combat-constructor *'))) {
              const r = el.getBoundingClientRect();
              if (r.width <= 0 || r.height <= 0) continue;
              if (r.right <= window.innerWidth + 2) continue;
              let insideScroll = false;
              let p = el.parentElement;
              while (p) {
                const ox = getComputedStyle(p).overflowX;
                if (ox === 'auto' || ox === 'scroll') {
                  insideScroll = true;
                  break;
                }
                p = p.parentElement;
              }
              if (insideScroll) continue;
              offenders.push(`${el.tagName}.${String(el.className || '').slice(0, 30)}`);
              if (offenders.length >= 3) break;
            }
            const small = [...document.querySelectorAll('.combat-constructor button')].filter((b) => {
              const r = b.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && (r.height < 24 || r.width < 24);
            }).length;
            return { overflow, offenders, small };
          });
          if (res.overflow > 2) issues.push(`${tag}/${label}: horizontal overflow ${res.overflow}px`);
          if (res.offenders.length) issues.push(`${tag}/${label}: offenders ${res.offenders.join(', ')}`);
          if (res.small > 0) issues.push(`${tag}/${label}: buttons <24px (${res.small})`);
        };
        const shot = async (label, fullPage = false) => {
          await check(label);
          const file = path.join(OUT_DIR, `${tag}-${label}.png`);
          await page.screenshot({ path: file, fullPage });
          shots.push(file);
        };

        await shot('01-home', true);
        await page.locator('[data-cb="home-exercises"]').click();
        await page.locator('[data-cb="exercise-library"]').waitFor({ state: 'visible', timeout: 10000 });
        await page.waitForTimeout(150);
        await shot('02-exercises');
        await page.locator('[data-cb="exercise-more"]').first().click();
        await page.waitForTimeout(150);
        await shot('03-exercise-detail');
        await page.locator('[data-cb="exercise-back"]').click();
        await page.locator('[data-cb="top-home"]').waitFor({ state: 'visible', timeout: 10000 });
        await page.locator('[data-cb="home-knowledge"]').click();
        await page.locator('[data-cb="knowledge-hub"]').waitFor({ state: 'visible', timeout: 10000 });
        await page.waitForTimeout(150);
        await shot('04-knowledge');
        await page.locator('[data-cb="knowledge-tab"][data-tab="glossary"]').click();
        await page.waitForTimeout(150);
        await shot('05-glossary');
        await page.locator('[data-cb="knowledge-back"]').click();
        await page.locator('[data-cb="top-home"]').waitFor({ state: 'visible', timeout: 10000 });
        await page.locator('[data-cb="home-ready"]').click();
        await page.locator('[data-cb="ready-library"]').waitFor({ state: 'visible', timeout: 15000 });
        await page.waitForTimeout(150);
        await shot('06-ready-library');
        await page.locator('.cb-ready-card').first().getByRole('button', { name: 'Подробнее' }).click();
        await page.waitForTimeout(200);
        await shot('07-ready-detail');
        await page
          .locator('.cb-ready-card')
          .first()
          .getByRole('button', { name: /Собрать план по программе/ })
          .click();
        await page.getByText('Сводка плана').first().waitFor({ state: 'visible', timeout: 30000 });
        await page.waitForTimeout(300);
        await shot('08-plan');
        await page.locator('.cb-plan-summary').screenshot({ path: path.join(OUT_DIR, `${tag}-09-plan-summary.png`) });
        await page.locator('[data-cb="plan-analytics"] > summary').first().click();
        await page.waitForTimeout(200);
        await shot('10-plan-analytics');
        await context.close();
      }
    }
    const summaryFile = path.join(OUT_DIR, 'summary.json');
    fs.writeFileSync(summaryFile, JSON.stringify({ issues, shots, outDir: OUT_DIR }, null, 2));
    console.log(`[e2e:combat:visual] screenshots: ${OUT_DIR} (${shots.length})`);
    if (issues.length) {
      console.error('[e2e:combat:visual] ISSUES:\n' + issues.slice(0, 40).join('\n'));
      if (issues.length > 40) console.error(`... and ${issues.length - 40} more`);
      process.exitCode = 1;
    } else {
      console.log('[e2e:combat:visual] PASS: overflow/console/tap checks OK');
    }
  } finally {
    await browser?.close().catch(() => {});
    server?.kill();
  }
}

main().catch((e) => {
  console.error('[e2e:combat:visual] FAIL:', e?.message || e);
  process.exit(1);
});
