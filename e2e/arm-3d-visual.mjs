/**
 * e2e/arm-3d-visual.mjs — визуальный QA «3D-анатомии руки» во вкладке «Армрестлинг»
 * (Биомеханика-лаборатория → Армрестлинг → сегмент «3D-анатомия»): 390×844 и 1440×900,
 * темы dark/light/amoled, headless Chromium + SwiftShader.
 *
 * Проверяет: WebGL-сцена реально отрисована (canvas не пустой, fallback отсутствует),
 * переключение техник hook/toproll/press меняет список групп (press → пометка про торс),
 * сторона/пол переключаются, нет горизонтального overflow и ошибок консоли.
 *
 * Запуск: node e2e/arm-3d-visual.mjs
 *   ARM3D_QA_USE_DEV=1 — принудительно Vite dev вместо dist-preview (если dist устарел).
 * Скриншоты: %TEMP%\arm-3d-visual-* (или ARM3D_VISUAL_OUT).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4193);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const OUT_DIR = process.env.ARM3D_VISUAL_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'arm-3d-visual-'));

async function waitForServer(url, timeoutMs = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not respond: ${url}`);
}

async function dismissIntro(page) {
  for (const label of ['Начать', 'Понятно', 'Пропустить', 'Продолжить', 'Готово', 'Закрыть', 'Принять', 'Гость']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(150);
    }
  }
}

/**
 * DOM-клик вместо Playwright click: на 1440×900 с SwiftShader главный поток занят
 * отрисовкой тяжёлой HQ-сцены Motion Studio в секции `sim`, и обычный click/actionability
 * таймаутится. `el.click()` выполняется, как только поток освободится.
 */
async function domClick(page, selector) {
  await page.waitForFunction((s) => !!document.querySelector(s), selector, { timeout: 30000 });
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (el instanceof HTMLElement) el.click();
  }, selector);
}

async function openArm3D(page) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(1200);
  await dismissIntro(page);
  const trainingTab = page.locator('nav[data-lx-nav] [data-tab="training"]:visible').first();
  if (await trainingTab.isVisible().catch(() => false)) {
    await trainingTab.click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(600);
  }
  await dismissIntro(page);

  // Deep-link в «Биомеханику» через контракт training-open-tab (как виджеты); повторяем на случай позднего монтирования.
  const hub = page.locator('[data-testid="biomechanics-lab-hub"]').first();
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.evaluate(() => {
      try {
        window.dispatchEvent(new CustomEvent('training-open-tab', { detail: 'biomechanics_lab' }));
      } catch {
        /* ignore */
      }
    });
    try {
      await hub.waitFor({ state: 'visible', timeout: 4000 });
      break;
    } catch {
      await page.waitForTimeout(500);
    }
  }
  await hub.waitFor({ state: 'visible', timeout: 10000 });

  // Сразу уходим из тяжёлой секции `sim` (HQ Motion Studio) в «Армрестлинг».
  await domClick(page, '[data-biomech-section="wrestling"]');
  await page
    .locator('[data-testid="biomech-armwrestling-panel"]')
    .first()
    .waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(300);

  await domClick(page, '[data-testid="biomech-armwrestling-mode-3d"]');
  await page.locator('[data-arm="arm-anatomy-3d"]').first().waitFor({ state: 'visible', timeout: 60000 });
}

async function waitSceneReady(page, tag, issues) {
  const canvas = page.locator('[data-arm="arm-anatomy-3d"] canvas').first();
  try {
    await canvas.waitFor({ state: 'visible', timeout: 45000 });
  } catch {
    const fallback = await page
      .locator('[data-arm="arm-anatomy-3d"] [data-testid="open-anatomy-fallback"]')
      .innerText()
      .catch(() => '');
    issues.push(`${tag}: WebGL canvas не появился (fallback: ${fallback.replace(/\s+/g, ' ').slice(0, 160)})`);
    return false;
  }
  // Сначала дожидаемся конца загрузки (GLB может упасть уже после появления canvas),
  // и только потом проверяем fallback.
  await page
    .waitForFunction(() => !document.querySelector('[data-testid="open-anatomy-loading"]'), null, { timeout: 45000 })
    .catch(() => issues.push(`${tag}: загрузка 3D-модели не завершилась`));
  if (await page.locator('[data-arm="arm-anatomy-3d"] [data-testid="open-anatomy-fallback"]').count()) {
    issues.push(`${tag}: 3D ушло в fallback вместо сцены`);
    return false;
  }
  await page.waitForTimeout(900);
  return true;
}

async function nonUniformStage(shotPath) {
  try {
    const { loadImage, createCanvas } = await import('@napi-rs/canvas');
    const img = await loadImage(shotPath);
    const c = createCanvas(img.width, img.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data;
    const buckets = new Set();
    let nonBg = 0;
    const bg = [0x05, 0x0b, 0x16];
    for (let i = 0; i < d.length; i += 4 * 37) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > 24) nonBg++;
      buckets.add(`${r >> 4},${g >> 4},${b >> 4}`);
    }
    return { colors: buckets.size, nonBg, error: '' };
  } catch (e) {
    // Не глотаем ошибку импорта/чтения PNG: иначе пустая сцена будет выглядеть как «валидная».
    return { colors: 0, nonBg: 0, error: String(e?.message || e) };
  }
}

async function main() {
  const { chromium } = await import('playwright');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const hasDist = process.env.ARM3D_QA_USE_DEV === '1' ? false : fs.existsSync('dist/index.html');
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
    const systemChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    browser = await chromium.launch({
      headless: true,
      ...(fs.existsSync(systemChrome) ? { channel: 'chrome' } : {}),
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const viewports = [
      { name: '390x844', width: 390, height: 844 },
      { name: '1440x900', width: 1440, height: 900 },
    ];
    const themes = [
      { name: 'dark', value: null },
      { name: 'light', value: 'light' },
      { name: 'amoled', value: 'amoled' },
    ];

    for (const vp of viewports) {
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
        if (
          m.type() === 'error' &&
          !/supabase|realtime|402|Failed to load resource|WebSocket|favicon/i.test(m.text())
        ) {
          issues.push(`${vp.name}: console ${m.text()}`);
        }
      });

      for (const theme of themes) {
        if (vp.name === '1440x900' && theme.name === 'amoled') continue; // AMOLED — мобильная тема
        const tag = `${vp.name}-${theme.name}`;
        let opened = false;
        for (let attempt = 0; attempt < 2 && !opened; attempt++) {
          try {
            await openArm3D(page);
            opened = true;
          } catch (e) {
            await page.waitForTimeout(700);
            if (attempt === 1) issues.push(`${tag}: навигация до 3D-анатомии руки не удалась (${e.message})`);
          }
        }
        if (!opened) continue;

        await page.addStyleTag({
          content:
            '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}',
        });
        await page.evaluate((v) => {
          const el = document.documentElement;
          if (v) el.setAttribute('data-theme', v);
          else el.removeAttribute('data-theme');
        }, theme.value);
        await page.waitForTimeout(250);

        const ready = await waitSceneReady(page, tag, issues);
        if (!ready) {
          await page.screenshot({ path: path.join(OUT_DIR, `${tag}-no-scene.png`), fullPage: true });
          if (
            await page
              .locator('[data-testid="biomech-armwrestling-mode-guide"]')
              .isVisible()
              .catch(() => false)
          ) {
            await page
              .locator('[data-testid="biomech-armwrestling-mode-guide"]')
              .click()
              .catch(() => {});
          }
          continue;
        }

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 2) issues.push(`${tag}: горизонтальный overflow ${overflow}px`);

        const sceneCanvas = page.locator('[data-arm="arm-anatomy-3d"] canvas').first();
        await sceneCanvas.scrollIntoViewIfNeeded().catch(() => {});
        await page.waitForTimeout(300);
        const shotPath = path.join(OUT_DIR, `${tag}-hook-canvas.png`);
        try {
          await sceneCanvas.screenshot({ path: shotPath });
        } catch (e) {
          issues.push(`${tag}: не удалось снять скриншот canvas (${e.message})`);
          continue;
        }
        const stats = await nonUniformStage(shotPath);
        if (stats.error) {
          issues.push(`${tag}: не удалось проверить canvas-скриншот (${stats.error})`);
        } else if (stats.colors < 12 || stats.nonBg < 20) {
          issues.push(`${tag}: 3D-сцена похожа на пустую (colors=${stats.colors}, nonBg=${stats.nonBg})`);
        }
        await page.screenshot({ path: path.join(OUT_DIR, `${tag}-full.png`), fullPage: true });

        // Техника: hook → toproll (кисть) → press (плечо + пометка про торс).
        const groups = page.locator('[data-arm="arm-anatomy-3d-groups"]').first();
        const hookText = (await groups.innerText()).replace(/\s+/g, ' ');
        if (!/предплечья/i.test(hookText) || !/бицепс\/трицепс/i.test(hookText)) {
          issues.push(`${tag}: hook-группы неполные (${hookText.slice(0, 140)})`);
        }
        await domClick(page, '[data-arm="arm-anatomy-3d-technique"] [data-technique="toproll"]');
        await page.waitForTimeout(300);
        const topText = (await groups.innerText()).replace(/\s+/g, ' ');
        if (!/кисти/i.test(topText))
          issues.push(`${tag}: toproll не показывает группу кисти (${topText.slice(0, 140)})`);
        await domClick(page, '[data-arm="arm-anatomy-3d-technique"] [data-technique="press"]');
        await page.waitForTimeout(300);
        const pressText = (await groups.innerText()).replace(/\s+/g, ' ');
        if (!/дельтовидные/i.test(pressText)) issues.push(`${tag}: press не показывает дельтовидные`);
        const torsoVisible = await page
          .locator('[data-arm="arm-anatomy-3d-torso"]')
          .isVisible()
          .catch(() => false);
        if (!torsoVisible) issues.push(`${tag}: press без честной пометки про торс (core_anchor)`);
        if (await sceneCanvas.count()) {
          await page.waitForTimeout(300);
          try {
            await sceneCanvas.screenshot({ path: path.join(OUT_DIR, `${tag}-press-canvas.png`) });
          } catch (e) {
            issues.push(`${tag}: не удалось снять press-canvas (${e.message})`);
          }
        }

        // Сторона/пол.
        await domClick(page, '[data-arm="arm-anatomy-3d-side"] [data-side="l"]');
        await page.waitForTimeout(300);
        const leftText = (await groups.innerText()).replace(/\s+/g, ' ');
        if (!/слева/i.test(leftText) || /справа/i.test(leftText)) {
          issues.push(`${tag}: сторона «левая» не обновила группы (${leftText.slice(0, 140)})`);
        }
        await domClick(page, '[data-arm="arm-anatomy-3d-sex"] [data-sex="female"]');
        await page.waitForTimeout(600);
        await page
          .waitForFunction(() => !document.querySelector('[data-testid="open-anatomy-loading"]'), null, {
            timeout: 45000,
          })
          .catch(() => issues.push(`${tag}: женская модель не догрузилась`));
        await page.waitForTimeout(900);
        const sexAttr = await page
          .locator('[data-testid="open-anatomy-3d"]')
          .first()
          .getAttribute('data-sex')
          .catch(() => '');
        if (sexAttr !== 'female') issues.push(`${tag}: data-sex=${sexAttr} вместо female`);
        const femaleShot = path.join(OUT_DIR, `${tag}-female-canvas.png`);
        let femaleStats = { colors: 0, nonBg: 0, error: 'screenshot failed' };
        try {
          await sceneCanvas.screenshot({ path: femaleShot });
          femaleStats = await nonUniformStage(femaleShot);
        } catch (e) {
          femaleStats.error = String(e?.message || e);
        }
        if (femaleStats.error) {
          issues.push(`${tag}: не удалось проверить женскую сцену (${femaleStats.error})`);
        } else if (femaleStats.colors < 12 || femaleStats.nonBg < 20) {
          issues.push(`${tag}: женская сцена пуста (colors=${femaleStats.colors}, nonBg=${femaleStats.nonBg})`);
        }

        // Детальный режим мышц (arm-muscles.glb): отдельные мышцы вместо групп open-anatomy.
        await domClick(page, '[data-arm="arm-anatomy-3d-mode"] [data-mode="muscles"]');
        const muscleCanvas = page.locator('[data-arm="arm-muscles-3d"] canvas').first();
        try {
          await muscleCanvas.waitFor({ state: 'visible', timeout: 45000 });
        } catch {
          const fb = await page
            .locator('[data-arm="arm-muscles-3d"] [data-testid="arm-muscles-fallback"]')
            .innerText()
            .catch(() => '');
          issues.push(`${tag}: canvas детальных мышц не появился (fallback: ${fb.replace(/\s+/g, ' ').slice(0, 160)})`);
        }
        await page
          .waitForFunction(
            () =>
              !document.querySelector('[data-testid="arm-muscles-loading"]') ||
              !!document.querySelector('[data-testid="arm-muscles-fallback"]'),
            null,
            { timeout: 45000 },
          )
          .catch(() => issues.push(`${tag}: загрузка arm-muscles не завершилась`));
        if (await page.locator('[data-arm="arm-muscles-3d"] [data-testid="arm-muscles-fallback"]').count()) {
          issues.push(`${tag}: детальные мышцы ушли в fallback вместо сцены`);
        } else {
          await page.waitForTimeout(700);
          const pressMuscles = (await page.locator('[data-arm="arm-anatomy-3d-muscles"]').innerText()).replace(
            /\s+/g,
            ' ',
          );
          if (!/Дельтовидная/i.test(pressMuscles)) issues.push(`${tag}: press в режиме мышц без дельтовидной`);
          await domClick(page, '[data-arm="arm-anatomy-3d-technique"] [data-technique="hook"]');
          await page.waitForTimeout(350);
          const hookMuscles = (await page.locator('[data-arm="arm-anatomy-3d-muscles"]').innerText()).replace(
            /\s+/g,
            ' ',
          );
          if (!/Двуглавая/i.test(hookMuscles) || !/Плечевая мышца/i.test(hookMuscles)) {
            issues.push(`${tag}: hook в режиме мышц неполный (${hookMuscles.slice(0, 140)})`);
          }
          const mShot = path.join(OUT_DIR, `${tag}-muscles-canvas.png`);
          let muscleStats = { colors: 0, nonBg: 0, error: 'no canvas' };
          try {
            await muscleCanvas.screenshot({ path: mShot });
            muscleStats = await nonUniformStage(mShot);
          } catch (e) {
            muscleStats.error = String(e?.message || e);
          }
          if (muscleStats.error) issues.push(`${tag}: не удалось проверить сцену мышц (${muscleStats.error})`);
          else if (muscleStats.colors < 12 || muscleStats.nonBg < 20) {
            issues.push(
              `${tag}: сцена мышц похожа на пустую (colors=${muscleStats.colors}, nonBg=${muscleStats.nonBg})`,
            );
          }
          await page.screenshot({ path: path.join(OUT_DIR, `${tag}-muscles-full.png`), fullPage: true });
        }
        // Возврат в групповой режим перед дальнейшими проверками.
        await domClick(page, '[data-arm="arm-anatomy-3d-mode"] [data-mode="groups"]').catch(() => {});
        await page.waitForTimeout(300);

        // Вкладка «Борьба за столом»: 3D-симуляция поединка + нагрузки слабых точек.
        await domClick(page, '[data-testid="biomech-armwrestling-mode-match"]');
        await page.locator('[data-testid="armw-match"]').first().waitFor({ state: 'visible', timeout: 60000 });
        const matchCanvas = page.locator('[data-testid="armw-match-canvas"]').first();
        try {
          await matchCanvas.waitFor({ state: 'visible', timeout: 45000 });
        } catch {
          const fb = await page
            .locator('[data-testid="armw-match-fallback"]')
            .innerText()
            .catch(() => '');
          issues.push(`${tag}: canvas борьбы не появился (fallback: ${fb.replace(/\s+/g, ' ').slice(0, 160)})`);
        }
        await page
          .waitForFunction(
            () =>
              !document.querySelector('[data-testid="armw-match-loading"]') ||
              !!document.querySelector('[data-testid="armw-match-fallback"]'),
            null,
            { timeout: 45000 },
          )
          .catch(() => issues.push(`${tag}: загрузка сцены борьбы не завершилась`));
        if (await page.locator('[data-testid="armw-match-fallback"]').count()) {
          issues.push(`${tag}: борьба ушла в fallback вместо сцены`);
        } else {
          await page.waitForTimeout(600);
          const loadLevel = await page
            .locator('[data-testid="armw-match-load-cup_start"]')
            .getAttribute('data-level')
            .catch(() => '');
          if (loadLevel !== 'ok') issues.push(`${tag}: cup_start при 10° должен быть ok, получено ${loadLevel}`);
          await domClick(page, '[data-testid="armw-match-toggle"]');
          await page.waitForTimeout(900);
          const phase = await page
            .locator('[data-testid="armw-match-status"]')
            .getAttribute('data-phase')
            .catch(() => '');
          const prog = await page
            .locator('[data-testid="armw-match-status"]')
            .getAttribute('data-progress')
            .catch(() => '0');
          if (phase === 'ready' || Number(prog) === 0) {
            issues.push(`${tag}: симуляция борьбы не запустилась (phase=${phase}, progress=${prog})`);
          }
          const mShot = path.join(OUT_DIR, `${tag}-match-canvas.png`);
          let matchStats = { colors: 0, nonBg: 0, error: 'no canvas' };
          try {
            await matchCanvas.screenshot({ path: mShot });
            matchStats = await nonUniformStage(mShot);
          } catch (e) {
            matchStats.error = String(e?.message || e);
          }
          if (matchStats.error) issues.push(`${tag}: не удалось проверить сцену борьбы (${matchStats.error})`);
          else if (matchStats.colors < 12 || matchStats.nonBg < 20) {
            issues.push(
              `${tag}: сцена борьбы похожа на пустую (colors=${matchStats.colors}, nonBg=${matchStats.nonBg})`,
            );
          }
          await page.screenshot({ path: path.join(OUT_DIR, `${tag}-match-full.png`), fullPage: true });
          await domClick(page, '[data-testid="armw-match-tech-toproll"]');
          await page.waitForTimeout(300);
          if (!(await page.locator('[data-testid="armw-match-load-pron_open"]').count())) {
            issues.push(`${tag}: toproll в матче без pron_open`);
          }
          await domClick(page, '[data-testid="armw-match-toggle"]').catch(() => {});
        }

        // Горизонтальный overflow после всех переключений.
        const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow2 > 2) issues.push(`${tag}: overflow после переключений ${overflow2}px`);

        console.log(
          `[${tag}] colors=${stats.colors} nonBg=${stats.nonBg} femaleColors=${femaleStats.colors} femaleNonBg=${femaleStats.nonBg}`,
        );

        // Возврат на «Справочник» перед сменой темы/следующим заходом.
        await domClick(page, '[data-testid="biomech-armwrestling-mode-guide"]').catch(() => {});
        await page.waitForTimeout(200);
      }
      await context.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
  }
  console.log(`SCREENSHOTS: ${OUT_DIR}`);
  if (issues.length) {
    console.error('ISSUES:\n' + issues.join('\n'));
    process.exit(1);
  }
  console.log('OK: arm 3D visual QA passed');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
