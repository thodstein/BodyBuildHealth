/**
 * e2e/risk-3d-visual.mjs — визуальный QA вкладки «Риски → Механизм-ориентированная →
 * 3D модель» (25.12.2026): бодибилдер + объёмные органы (включая мозг), выбор органа
 * кнопками, «Все органы», светлая/тёмная/AMOLED темы, 390×844 и 1440×900.
 *
 * Запуск: node e2e/risk-3d-visual.mjs
 * Скриншоты кладутся в TEMP (RISK_VISUAL_OUT или mkdtemp). Проверяет: WebGL-сцена
 * реально отрисована (не пустой canvas), нет горизонтального overflow, кнопки
 * органов работают, панель «Все органы» показывает 6 систем.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4191);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const OUT_DIR = process.env.RISK_VISUAL_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'risk-3d-visual-'));

async function waitForServer(url, timeoutMs = 60000) {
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
  for (const label of ['Начать', 'Понятно', 'Пропустить', 'Продолжить', 'Готово', 'Закрыть']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(120);
    }
  }
}

const LABS = [
  ['HCT', 53, '%'],
  ['HGB', 178, 'g/L'],
  ['RBC', 5.9, '10^12/L'],
  ['ALT', 65, 'U/L'],
  ['AST', 48, 'U/L'],
  ['GGT', 52, 'U/L'],
  ['LDL', 4.2, 'mmol/L'],
  ['HDL', 0.85, 'mmol/L'],
  ['TG', 2.2, 'mmol/L'],
  ['PRL', 28, 'ng/mL'],
  ['E2', 45, 'pg/mL'],
  ['TT', 32, 'nmol/L'],
  ['LH', 1.2, 'IU/L'],
  ['FSH', 1.0, 'IU/L'],
  ['EGFR', 88, 'mL/min'],
  ['CREATININE', 95, 'umol/L'],
  ['UACR', 38, 'mg/g'],
  ['CRP', 3.2, 'mg/L'],
  ['GLU', 5.3, 'mmol/L'],
  ['K', 4.1, 'mmol/L'],
  ['NA', 140, 'mmol/L'],
];

async function seedData(page) {
  await page.evaluate(async (labs) => {
    // Профиль
    let p = {};
    try {
      p = JSON.parse(localStorage.getItem('he_profile_v2') || 'null') || {};
    } catch {
      p = {};
    }
    p.id = p.id || 'playwright-risk-qa';
    p.name = p.name || 'QA';
    p.settings = p.settings || {};
    p.settings.personal = { ...(p.settings.personal || {}), sex: 'male', age: 30, height: 180, weight: 85 };
    p.settings.genetics = p.settings.genetics || {};
    localStorage.setItem('he_profile_v2', JSON.stringify(p));

    // IndexedDB: курс + анализы (db.init создаёт хранилища при загрузке приложения)
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('HealthEngineDB_v3', 7);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        for (const s of ['course_log', 'labs_log']) {
          if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise((resolve, reject) => {
      const stores = ['course_log', 'labs_log'].filter((s) => db.objectStoreNames.contains(s));
      if (stores.length < 2) {
        reject(new Error('нет хранилищ course_log/labs_log: ' + Array.from(db.objectStoreNames).join(',')));
        return;
      }
      const tx = db.transaction(stores, 'readwrite');
      for (const s of stores) tx.objectStore(s).clear();
      tx.objectStore('course_log').put({
        id: 'qa-course-1',
        substanceId: 'test_enan',
        doseValue: 500,
        doseUnit: 'mg',
        frequency: '2x/wk',
        startWeek: 1,
        endWeek: 12,
        createdAt: Date.now(),
      });
      const date = '2026-12-20';
      labs.forEach(([code, value, unit], i) => {
        tx.objectStore('labs_log').put({
          id: `qa-lab-${i}`,
          code,
          value,
          unit,
          date,
          patientId: p.id,
        });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, LABS);
}

async function openRisk3D(page) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(900);
  await dismissIntro(page);
  // Навигация по data-tab (стабильнее текста); ждём, пока оболочка приложения
  // отрисует вкладки (dev-сервер может перезагрузиться из-за HMR/чужой правки).
  await page.locator('nav[data-lx-nav] [data-tab="health"]:visible').first().click({ timeout: 30000 });
  await page.locator('[data-screen="health"] [data-tab="risks"]:visible').first().click({ timeout: 15000 });
  await page.waitForTimeout(500);
  const specCard = page.locator('[data-id="tz_spec"]').first();
  if (await specCard.isVisible().catch(() => false)) {
    await specCard.click();
  } else {
    await page
      .getByText(/Механизм-ориентированная/)
      .first()
      .click();
  }
  await page.waitForTimeout(500);
  // Кнопка «3D модель»: повторяем клик при перезагрузке страницы (dev HMR),
  // иначе одиночный click падал по 15-секундному таймауту.
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const btn = page.getByRole('button', { name: /3D модель/i }).first();
      await btn.waitFor({ state: 'visible', timeout: 20000 });
      await btn.click({ timeout: 15000 });
      await page.locator('[data-risk3d="root"]').waitFor({ state: 'visible', timeout: 20000 });
      return;
    } catch (e) {
      lastErr = e;
      await page.waitForTimeout(800);
      // После перезагрузки/HMR снова добираемся до вкладки рисков.
      const healthDock = page.locator('nav[data-lx-nav] [data-tab="health"]:visible').first();
      if (await healthDock.isVisible().catch(() => false)) {
        await healthDock.click({ timeout: 10000 }).catch(() => {});
        const riskCard = page.locator('[data-screen="health"] [data-tab="risks"]:visible').first();
        await riskCard.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
        await riskCard.click({ timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(400);
        const sc = page.locator('[data-id="tz_spec"]').first();
        if (await sc.isVisible().catch(() => false)) await sc.click({ timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(400);
      }
    }
  }
  throw lastErr;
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
    const bg = [0x12, 0x1a, 0x2a];
    for (let i = 0; i < d.length; i += 4 * 37) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > 24) nonBg++;
      buckets.add(`${r >> 4},${g >> 4},${b >> 4}`);
    }
    return { colors: buckets.size, nonBg };
  } catch {
    return { colors: 0, nonBg: 0 };
  }
}

async function main() {
  const { chromium } = await import('playwright');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const hasDist = process.env.RISK_QA_USE_DEV === '1' ? false : fs.existsSync('dist/index.html');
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

      // Первый заход: приложение инициализирует IndexedDB и профиль
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1200);
      await dismissIntro(page);
      await seedData(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(900);
      await dismissIntro(page);

      for (const theme of themes) {
        if (vp.name === '1440x900' && theme.name === 'amoled') continue; // AMOLED — мобильная тема
        await openRisk3D(page);
        await page.addStyleTag({
          content:
            '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}',
        });
        await page.evaluate((v) => {
          const el = document.documentElement;
          if (v) el.setAttribute('data-theme', v);
          else el.removeAttribute('data-theme');
        }, theme.value);
        await page.waitForTimeout(300);

        const tag = `${vp.name}-${theme.name}`;
        // Ждём загрузку WebGL-сцены (canvas + пропажа оверлея загрузки)
        await page.locator('[data-risk3d="stage"] canvas').waitFor({ state: 'visible', timeout: 25000 });
        await page
          .waitForFunction(() => !document.body.innerText.includes('Загрузка 3D-модели…'), null, { timeout: 25000 })
          .catch(() => issues.push(`${tag}: загрузка 3D не завершилась`));
        await page.waitForTimeout(900);
        const organButtons = await page.locator('[data-organ-buttons="grid"] [data-organ-button]').count();
        if (organButtons !== 6) issues.push(`${tag}: кнопок органов ${organButtons} вместо 6`);
        const hotspots = await page.locator('[data-organ-hotspot]').count();
        if (hotspots !== 6) issues.push(`${tag}: выносок-кнопок на органах ${hotspots} вместо 6`);
        if (await page.locator('[data-risk3d="fallback"]').count()) {
          issues.push(`${tag}: 3D ушло в fallback (WebGL не поднялся)`);
        }
        const fallbackText = await page.locator('[data-risk3d="fallback"]').count();
        if (fallbackText) issues.push(`${tag}: fallback вместо 3D`);

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 2) issues.push(`${tag}: горизонтальный overflow ${overflow}px`);

        // Скриншот именно WebGL-canvas + проверка, что он не пустой
        const stagePath = path.join(OUT_DIR, `${tag}-canvas.png`);
        await page.locator('[data-risk3d="stage"] canvas').screenshot({ path: stagePath });
        const stageStats = await nonUniformStage(stagePath);
        if (stageStats.colors < 12 || stageStats.nonBg < 20) {
          issues.push(`${tag}: 3D-сцена похожа на пустую (colors=${stageStats.colors}, nonBg=${stageStats.nonBg})`);
        }
        await page.screenshot({ path: path.join(OUT_DIR, `${tag}-full.png`), fullPage: true });

        // Слои (Мышцы/Скелет/Органы), ракурсы и зум — проверяем, что сцена живая и управление работает.
        const badgeText = await page
          .locator('[data-risk3d-badge]')
          .innerText()
          .catch(() => '');
        if (!/орг\./.test(badgeText) || !/мышц/.test(badgeText))
          issues.push(`${tag}: бейдж модели пуст (${badgeText})`);
        for (const mode of ['muscles', 'skeleton']) {
          const modeBtn = page.locator(`[data-layer-mode="${mode}"]`);
          await modeBtn.scrollIntoViewIfNeeded().catch(() => {});
          await modeBtn.click({ timeout: 10000 });
          await page.waitForTimeout(700);
          const stageCanvas = page.locator('[data-risk3d="stage"] canvas');
          await stageCanvas.scrollIntoViewIfNeeded().catch(() => {});
          await page.waitForTimeout(250);
          const modePath = path.join(OUT_DIR, `${tag}-${mode}.png`);
          await stageCanvas.screenshot({ path: modePath });
          const modeStats = await nonUniformStage(modePath);
          if (modeStats.colors < 12 || modeStats.nonBg < 20) {
            issues.push(`${tag}: слой ${mode} пуст (colors=${modeStats.colors}, nonBg=${modeStats.nonBg})`);
          }
          const hotspotsHidden = await page.evaluate(() => {
            const hs = Array.from(document.querySelectorAll('[data-organ-hotspot]'));
            return (
              hs.length > 0 && hs.every((el) => getComputedStyle(el).visibility === 'hidden' && el.tabIndex === -1)
            );
          });
          if (!hotspotsHidden) issues.push(`${tag}: в слое ${mode} выноски органов не скрыты/доступны с клавиатуры`);
          console.log(`[${tag}] layer=${mode} colors=${modeStats.colors} nonBg=${modeStats.nonBg}`);
        }
        await page.locator('[data-layer-mode="organs"]').click({ timeout: 10000 });
        await page.waitForTimeout(500);
        const hotspotsShown = await page.evaluate(() => {
          const hs = Array.from(document.querySelectorAll('[data-organ-hotspot]'));
          return hs.length >= 6 && hs.every((el) => getComputedStyle(el).visibility === 'visible' && el.tabIndex === 0);
        });
        if (!hotspotsShown) issues.push(`${tag}: после возврата к «Органы» выноски не показаны`);
        for (const v of ['front', 'side', 'back', 'oblique']) {
          const vb = page.locator(`[data-risk3d-view="${v}"]`);
          await vb.scrollIntoViewIfNeeded().catch(() => {});
          await vb.click({ timeout: 10000 });
          await page.waitForTimeout(200);
          if ((await vb.getAttribute('aria-pressed')) !== 'true') issues.push(`${tag}: ракурс ${v} не активен`);
          if (vp.name === '1440x900' && theme.name === 'dark' && v !== 'oblique') {
            const viewPath = path.join(OUT_DIR, `${tag}-view-${v}.png`);
            await page.locator('[data-risk3d="stage"] canvas').screenshot({ path: viewPath });
          }
        }
        const zoomIn = page.locator('[data-risk3d-zoom="in"]');
        await zoomIn.scrollIntoViewIfNeeded().catch(() => {});
        await zoomIn.click({ timeout: 10000 });
        await page.locator('[data-risk3d-zoom="out"]').click({ timeout: 10000 });
        await page.locator('[data-risk3d-zoom="fit"]').click({ timeout: 10000 });
        await page.waitForTimeout(300);
        await page.evaluate(() => document.querySelector('[data-risk3d="stage"]')?.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(200);
        const hotspotText = await page.locator('[data-organ-hotspot="cardio"]').innerText();
        if (!/Сердце/.test(hotspotText) || !/%/.test(hotspotText)) {
          issues.push(`${tag}: выноска сердца без названия/процента (${hotspotText})`);
        }
        const hotspotLabels = await page.locator('[data-hotspot-label]').allInnerTexts();
        if (hotspotLabels.length !== 6 || hotspotLabels.some((x) => x.trim().length < 2)) {
          issues.push(`${tag}: подписи выносок неполные (${hotspotLabels.join('|')})`);
        }

        // Взаимодействие: выбор органа кнопкой-выноской на модели + кнопкой списка + «Все органы»
        // Выноска выбранного органа не выходит за границы сцены (мозг у верхней
        // грани раньше обрезался): проверяем сердце и CNS после выбора кнопкой.
        const calloutInsideStage = async (label) => {
          const box = await page.evaluate(() => {
            const st = document.querySelector('[data-risk3d="stage"]');
            const co = document.querySelector('[data-risk3d-callout]');
            if (!st || !co) return null;
            const sr = st.getBoundingClientRect();
            const cr = co.getBoundingClientRect();
            return {
              opacity: parseFloat(getComputedStyle(co).opacity || '0'),
              inside:
                cr.left >= sr.left - 1 &&
                cr.right <= sr.right + 1 &&
                cr.top >= sr.top - 1 &&
                cr.bottom <= sr.bottom + 1,
              sr: [sr.left, sr.top, sr.right, sr.bottom],
              cr: [cr.left, cr.top, cr.right, cr.bottom],
            };
          });
          if (!box) return issues.push(`${tag}: выноска ${label} не найдена`);
          if (box.opacity < 0.5) issues.push(`${tag}: выноска ${label} не показана (opacity=${box.opacity})`);
          if (!box.inside) issues.push(`${tag}: выноска ${label} обрезана границами сцены (${JSON.stringify(box)})`);
        };
        await page.locator('[data-organ-hotspot="cardio"]').click();
        await page.locator('[data-risk3d-panel="cardio"]').waitFor({ state: 'visible', timeout: 5000 });
        const cardioText = await page.locator('[data-risk3d-panel="cardio"]').innerText();
        if (!/%/.test(cardioText)) issues.push(`${tag}: в панели сердца нет процента риска`);
        await page.waitForTimeout(250);
        await calloutInsideStage('сердца');
        await page.screenshot({ path: path.join(OUT_DIR, `${tag}-selected-heart.png`), fullPage: true });

        await page.locator('[data-organ-button="hepatic"]').click();
        await page.locator('[data-risk3d-panel="hepatic"]').waitFor({ state: 'visible', timeout: 5000 });
        const hepText = await page.locator('[data-risk3d-panel="hepatic"]').innerText();
        if (!/%/.test(hepText)) issues.push(`${tag}: в панели печени нет процента риска`);
        await page.waitForTimeout(250);
        await calloutInsideStage('печени');
        await page.screenshot({ path: path.join(OUT_DIR, `${tag}-selected-liver.png`), fullPage: true });

        await page.locator('[data-organ-button="cns"]').click();
        await page.locator('[data-risk3d-panel="cns"]').waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForTimeout(250);
        await calloutInsideStage('мозга (CNS)');
        await page.screenshot({ path: path.join(OUT_DIR, `${tag}-selected-brain.png`), fullPage: true });

        await page.locator('[data-organ-button="all"]').click();
        await page.locator('[data-risk3d-panel="all"]').waitFor({ state: 'visible', timeout: 5000 });
        const rows = await page.locator('[data-risk3d-panel="all"] [data-organ-row]').count();
        if (rows !== 6) issues.push(`${tag}: в сводке «Все органы» ${rows} строк вместо 6`);
        await page.screenshot({ path: path.join(OUT_DIR, `${tag}-all.png`), fullPage: true });
        console.log(
          `[${tag}] organs=${organButtons} hotspots=${hotspots} rows=${rows} stageColors=${stageStats.colors} nonBg=${stageStats.nonBg}`,
        );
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
  console.log('OK: risk 3D visual QA passed');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
