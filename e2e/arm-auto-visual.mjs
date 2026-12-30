/**
 * e2e/arm-auto-visual.mjs — визуальный QA ARM-планировщика (25.12.2026).
 * Проверяет 390×844 и 1440×900 в темах dark/light/amoled: Home, библиотека, упражнения,
 * база знаний, план-вьюер. Ловит горизонтальный overflow, ошибки консоли и мелкие тапы.
 * Запуск: node e2e/arm-auto-visual.mjs (использует dist, если есть; иначе Vite dev).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4182);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const OUT_DIR = process.env.ARM_VISUAL_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'arm-auto-visual-'));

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

async function openArm(page) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(900);
  await dismissIntro(page);
  await page.locator('nav[data-lx-nav] [data-tab="training"]:visible').first().click({ timeout: 15000 });
  await page.waitForTimeout(400);
  await page.locator('button[data-zone="planner"]').first().click({ timeout: 10000 });
  await page.waitForTimeout(300);
  await page.locator('button[data-track="arm"]').first().click({ timeout: 10000 });
  await page.locator('[data-arm="v2-app"]').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(300);
}

async function main() {
  const { chromium } = await import('playwright');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const hasDist = fs.existsSync('dist/index.html');
  const viteArgs = hasDist
    ? ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
  const server = process.env.BASE_URL
    ? null
    : spawn(process.execPath, viteArgs, { stdio: 'ignore', env: { ...process.env, BROWSER: 'none' } });
  const issues = [];
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });
    for (const vp of VIEWPORTS) {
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
      page.on('pageerror', (e) => issues.push(`${vp.name}: pageerror ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error' && !/supabase|realtime|402|Failed to load resource|WebSocket/i.test(m.text())) {
          issues.push(`${vp.name}: console ${m.text()}`);
        }
      });
      for (const theme of THEMES) {
        // Чистим локальный состав клуба между темами, чтобы на скриншотах не копились участники.
        await page
          .evaluate(() => {
            try {
              localStorage.removeItem('he_arm_club_roster_v1');
            } catch {
              /* ignore */
            }
          })
          .catch(() => {});
        await openArm(page);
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
        const tag = `${vp.name}-${theme.name}`;
        const check = async (label) => {
          const res = await page.evaluate(() => {
            const overflow = document.documentElement.scrollWidth - window.innerWidth;
            const small = [...document.querySelectorAll('button')].filter((b) => {
              const r = b.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && (r.height < 24 || r.width < 24);
            }).length;
            return { overflow, small };
          });
          if (res.overflow > 2) issues.push(`${tag}/${label}: horizontal overflow ${res.overflow}px`);
          if (res.small > 0) issues.push(`${tag}/${label}: buttons <24px (${res.small})`);
        };
        const shot = async (label, fullPage = false) => {
          await check(label);
          await page.screenshot({ path: path.join(OUT_DIR, `${tag}-${label}.png`), fullPage });
        };

        {
          await shot('home', true);
          // Библиотека
          if (
            await page
              .locator('[data-arm="v2-path-ready"]')
              .isVisible()
              .catch(() => false)
          ) {
            await page.locator('[data-arm="v2-path-ready"]').click();
            await page.locator('[data-arm="v2-library"]').waitFor({ state: 'visible', timeout: 10000 });
            await page.waitForTimeout(200);
            await shot('library');
            await page.getByRole('button', { name: 'Подробнее' }).first().click();
            await page.locator('[data-arm="v2-program-detail"]').waitFor({ state: 'visible' });
            await page.waitForTimeout(200);
            await shot('library-detail');
            await page.getByRole('button', { name: '← К списку' }).click();
            await page.getByRole('button', { name: '← На главную' }).click();
            await page.locator('[data-arm="v2-home"]').waitFor({ state: 'visible' });
          }
          // Упражнения
          await page.locator('[data-arm="v2-open-exercises"]').click();
          await page.locator('[data-arm="v2-exercise-library"]').waitFor({ state: 'visible' });
          await page.waitForTimeout(200);
          await shot('exercises');
          await page.locator('[data-arm="v2-exercise-card"]').first().click();
          await page.getByRole('dialog').waitFor({ state: 'visible' });
          await page.waitForTimeout(200);
          await shot('exercise-detail');
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: '← На главную' }).first().click();
          await page.locator('[data-arm="v2-home"]').waitFor({ state: 'visible' });
          // База знаний
          await page.locator('[data-arm="v2-open-knowledge"]').click();
          await page.getByRole('dialog').waitFor({ state: 'visible' });
          await page.waitForTimeout(200);
          await shot('knowledge');
          await page.getByRole('tab', { name: /Глоссарий/ }).click();
          await page.waitForTimeout(150);
          await shot('knowledge-glossary');
          await page.locator('[data-arm="knowledge-tab-recovery"]').click();
          await page.locator('[data-arm="recovery-panel"]').waitFor({ state: 'visible', timeout: 10000 });
          await page.waitForTimeout(150);
          await shot('knowledge-recovery');
          await page.keyboard.press('Escape');
          // Обычный мастер: шаг 2 — слабые/сильные зоны и подсказка техники (P2 feature)
          await page.locator('[data-arm="v2-mode-switch"] button', { hasText: 'Обычный' }).click();
          await page.locator('[data-arm="v2-path-data"]').click();
          await page.locator('[data-arm="v2-standard"]').waitFor({ state: 'visible', timeout: 10000 });
          await page.getByRole('button', { name: 'Далее', exact: true }).click();
          await page.locator('[data-arm="technique-advisor"]').waitFor({ state: 'visible', timeout: 10000 });
          await page.locator('[data-arm="rule-strong-chip"][data-muscle="pronators"]').click();
          await page.locator('[data-arm="rule-strong-chip"][data-muscle="risers"]').click();
          const advisorRec = await page.locator('[data-arm="technique-advisor"]').getAttribute('data-recommended');
          if (advisorRec !== 'toproll') {
            issues.push(`${tag}/standard-advisor: expected data-recommended=toproll, got ${advisorRec}`);
          }
          await shot('standard-zones-advisor', true);
          await page.getByRole('button', { name: '← На главную' }).first().click();
          await page.locator('[data-arm="v2-home"]').waitFor({ state: 'visible' });
          // План
          await page.locator('[data-arm="v2-mode-switch"] button', { hasText: 'Быстрый' }).click();
          await page.locator('[data-arm="v2-path-data"]').click();
          await page.locator('[data-arm="v2-fast"]').waitFor({ state: 'visible' });
          await shot('fast');
          await page.getByRole('button', { name: 'Собрать план' }).click();
          await page.locator('[data-arm="v2-plan-viewer"]').waitFor({ state: 'visible', timeout: 30000 });
          await page.waitForTimeout(400);
          await shot('plan', true);
          await page.getByRole('tab', { name: 'Объём и графики' }).click();
          await page.waitForTimeout(200);
          await shot('plan-analysis');
          await page.getByRole('tab', { name: 'План', exact: true }).click();
          await page.waitForTimeout(150);
          await page.locator('.av2-why-btn').first().click();
          await page.getByRole('dialog').waitFor({ state: 'visible' });
          await page.waitForTimeout(200);
          await shot('why-sheet');
          await page.keyboard.press('Escape');
          // PRO → Тренер: локальный состав клуба (P2-2) + ПЭД-сводка
          await page.getByRole('button', { name: /Назад/i }).first().click();
          await page
            .getByRole('button', { name: /На главную/i })
            .first()
            .click();
          await page.locator('[data-arm="v2-mode-switch"] button', { hasText: 'Про' }).click();
          await page.locator('[data-arm="v2-path-data"]').click();
          await page.locator('[data-arm="v2-pro"]').waitFor({ state: 'visible', timeout: 10000 });
          await page.locator('[data-arm="v2-pro"]').getByRole('tab', { name: 'Тренер' }).click();
          await page.locator('[data-arm="v3-club-roster"]').waitFor({ state: 'visible', timeout: 10000 });
          await page.locator('[data-arm="v3-club-roster"] input[aria-label="Имя участника"]').fill('Участник');
          await page.locator('[data-arm="v3-club-add-role"][data-role="coach"]').click();
          await page.locator('[data-arm="v3-club-add"]').click();
          await page.locator('[data-arm="v3-club-member"]').first().waitFor({ state: 'visible', timeout: 10000 });
          await page.waitForTimeout(200);
          await shot('pro-coach-club', true);
        }
      }
      await context.close();
    }
    const summaryFile = path.join(OUT_DIR, 'summary.json');
    fs.writeFileSync(summaryFile, JSON.stringify({ issues, outDir: OUT_DIR }, null, 2));
    console.log(`[e2e:arm:visual] screenshots: ${OUT_DIR}`);
    if (issues.length) {
      console.error('[e2e:arm:visual] ISSUES:\n' + issues.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('[e2e:arm:visual] PASS: overflow/console/tap checks OK');
    }
  } finally {
    await browser?.close().catch(() => {});
    server?.kill();
  }
}

main().catch((e) => {
  console.error('[e2e:arm:visual] FAIL:', e?.message || e);
  process.exit(1);
});
