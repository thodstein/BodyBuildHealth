/**
 * e2e/manual-planner-smoke.mjs — standalone Playwright E2E smoke для ручного планировщика.
 *
 * Запускает dev-сервер `vite` (по умолчанию) либо preview поверх собранного `dist/` при `E2E_USE_DIST=1`
 * (так CI проверяет свежую сборку), открывает приложение на мобильном viewport 390×844 и проходит путь:
 *   Тренинг → Планировщик → Ручной → хаб/быстрый старт (поиск шаблона PHUL, счётчик «Найдено», сброс) →
 *   new-bb → редактор → панель экспорта (≥7 кнопок 44px, Escape закрывает и возвращает фокус) →
 *   шаг «Недели» → карточка «🎯 Личный MEV» (stateless: `he_bb_mev_calibration` = null; состояние
 *   «популяционные», 0 бейджей, reset disabled, обе кнопки ≥44px, текст «Популяционные MEV/MAV/MRV») →
 *   карточки волны 22 (недельный MEV, Prep-цикл, PRO-инструменты: тогглы 44px, раскрытие/сворачивание
 *   stateless, без записей в localStorage) →
 *   quick-add (группа «Грудь», первое упражнение) → поиск по неделям + jump
 *   (блок раскрыт) → таблица плана (табы недель, aria-selected, переключение недели, возврат в редактор) →
 *   выход в хаб («Выйти без сохранения» / автосейв) → импорт CSV: превью (1 программа, 3 подхода) →
 *   «Отмена» (статус, программы не созданы) → APK-симуляция (`styles-native.css` + `app-native`):
 *   экспорт-панель — input 16px/44px/12px, кнопка 44px/12px, без горизонтального переполнения →
 *   0 pageerror / фатальных console-ошибок.
 *
 * Переменные: BASE_URL (не поднимать свой сервер), E2E_PORT (default 4182), E2E_USE_DIST=1 (preview вместо dev).
 */
import { spawn, spawnSync } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4182);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const USE_DIST = process.env.E2E_USE_DIST === '1';
/** Тач-цель ≥44px: допускаем субпиксельную погрешность замера (transform-анимация экрана даёт 43.9999). */
const tapOk = (value, min = 44) => typeof value === 'number' && Number.isFinite(value) && value >= min - 0.05;

async function waitForServer(url, state, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (state.exited !== null) {
      throw new Error(`Server exited with code ${state.exited} before becoming ready: ${state.log.slice(-800)}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* waiting for server */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not respond at ${url} within ${timeoutMs}ms: ${state.log.slice(-800)}`);
}

async function dismissIntroIfPresent(page) {
  for (const label of ['Понятно', 'Принять', 'Закрыть', 'Продолжить', 'Гость', 'Пропустить']) {
    const btn = page.getByRole('button', { name: new RegExp(label, 'i') }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(150);
    }
  }
}

async function waitForTextContains(page, selector, needle, timeout = 15000) {
  await page.waitForFunction(
    ({ sel, text }) => {
      const el = document.querySelector(sel);
      return !!el && (el.textContent || '').includes(text);
    },
    { sel: selector, text: needle },
    { timeout },
  );
}

async function run() {
  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    console.error(
      '[e2e:manual] Пакет `playwright` не установлен (npm i -D playwright && npx playwright install chromium).',
    );
    process.exit(1);
  }

  const ownServer = !process.env.BASE_URL;
  const viteArgs = USE_DIST
    ? ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
    : ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
  const serverState = { exited: null, log: '' };
  const server = ownServer
    ? spawn(process.execPath, viteArgs, {
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: false,
        env: { ...process.env, BROWSER: 'none' },
      })
    : null;
  if (server) {
    const append = (chunk) => {
      serverState.log = (serverState.log + String(chunk)).slice(-4000);
    };
    server.stdout?.on('data', append);
    server.stderr?.on('data', append);
    server.on('exit', (code) => {
      serverState.exited = code == null ? -1 : code;
    });
    server.on('error', (err) => {
      serverState.log = `${serverState.log}\nspawn error: ${err.message}`.slice(-4000);
      serverState.exited = serverState.exited == null ? -1 : serverState.exited;
    });
  }

  let browser = null;
  let context = null;
  try {
    await waitForServer(BASE_URL, serverState);
    browser = await playwrightMod.chromium.launch({ headless: true });
    context = await browser.newContext({
      viewport: { width: 390, height: 844 },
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
      if (
        /Maximum update depth exceeded|does not recognize the `fetchPriority`|Objects are not valid as a React child|The above error occurred in|Cannot update a component|Rendered (more|fewer) hooks|Invalid hook call/i.test(
          text,
        )
      ) {
        fatalConsole.push(text);
      }
    });

    // 1. Вход: Тренинг → Планировщик → Ручной → хаб.
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('#app').waitFor({ state: 'attached', timeout: 25000 });
    const mevKeyAtStart = await page.evaluate(() => localStorage.getItem('he_bb_mev_calibration'));
    if (mevKeyAtStart !== null) {
      throw new Error(`MEV-карточка: свежий контекст не stateless — he_bb_mev_calibration=${mevKeyAtStart}`);
    }
    await page
      .getByText(/Тренировка|Тренинг|Понятно|Принять|Продолжить|Гость|Создать профиль/i)
      .first()
      .waitFor({ state: 'visible', timeout: 45000 });
    await dismissIntroIfPresent(page);

    await page.locator('nav[data-lx-nav] [data-tab="training"]:visible').first().click({ timeout: 15000 });
    const plannerZone = page.locator('[data-zone="planner"]').first();
    if ((await plannerZone.count()) > 0) {
      await plannerZone.waitFor({ state: 'visible', timeout: 20000 });
      await plannerZone.click();
    } else {
      await page.getByText('Планировщик', { exact: false }).first().click();
    }
    const manualTrack = page.locator('[data-track="manual"]').first();
    if ((await manualTrack.count()) > 0) {
      await manualTrack.waitFor({ state: 'visible', timeout: 20000 });
      await manualTrack.click();
    } else {
      await page.getByText('Ручной', { exact: false }).first().click();
    }
    await page.locator('.manual-constructor').first().waitFor({ state: 'attached', timeout: 45000 });
    await page.locator('[data-manual-action="new-bb"]').first().waitFor({ state: 'visible', timeout: 45000 });
    const onboardDismiss = page.locator('[data-manual-onboard-dismiss]').first();
    if (await onboardDismiss.isVisible().catch(() => false)) {
      await onboardDismiss.click();
    }

    // 2. Хаб/шаблоны: поиск PHUL даёт плитку mass4_phul и счётчик «Найдено», сброс возвращает плитки.
    if ((await page.locator('[data-manual-quick="empty"]').count()) < 1) {
      throw new Error('Хаб ручного планировщика: ожидался пустой хаб data-manual-quick="empty"');
    }
    const quickSearch = page.locator('[data-quick-search]').first();
    await quickSearch.waitFor({ state: 'visible', timeout: 20000 });
    await quickSearch.fill('PHUL');
    const phulTile = page.locator('[data-quick-tpl="mass4_phul"]').first();
    await phulTile.waitFor({ state: 'visible', timeout: 15000 });
    await waitForTextContains(page, '[data-quick-count]', 'Найдено');
    if ((await page.locator('[data-quick-tpl]').count()) < 1) {
      throw new Error('Поиск шаблона PHUL: нет плиток шаблонов');
    }
    await quickSearch.fill('');
    await page.locator('[data-quick-tpl]').first().waitFor({ state: 'visible', timeout: 15000 });
    const tilesAfterReset = await page.locator('[data-quick-tpl]').count();
    if (tilesAfterReset < 1) {
      throw new Error('Сброс поиска шаблонов: плитки не вернулись');
    }
    if ((await page.locator('[data-quick-count]').count()) > 0) {
      throw new Error('Сброс поиска шаблонов: счётчик «Найдено» не исчез');
    }

    // 3. new-bb → редактор.
    await page.locator('[data-manual-action="new-bb"]').first().click();
    await page.locator('.manual-constructor--editor').first().waitFor({ state: 'visible', timeout: 30000 });

    // 4. Панель экспорта: ≥7 кнопок высотой ≥40px (minHeight 44); Escape закрывает и возвращает фокус.
    await page.locator('[data-editor-export-toggle]').first().click();
    const exportPanel = page.locator('[data-editor-export-panel="open"]').first();
    await exportPanel.waitFor({ state: 'visible', timeout: 15000 });
    const exportButtons = await page.evaluate(() => {
      const panel = document.querySelector('[data-editor-export-panel="open"]');
      if (!panel) return null;
      return Array.from(panel.querySelectorAll('button')).map((btn) => {
        const rect = btn.getBoundingClientRect();
        const cs = getComputedStyle(btn);
        return {
          text: (btn.textContent || '').trim(),
          height: rect.height,
          minHeight: Number.parseFloat(cs.minHeight || '0') || 0,
        };
      });
    });
    if (!exportButtons) throw new Error('Панель экспорта: контейнер исчез при замере');
    if (exportButtons.length < 7) {
      throw new Error(`Панель экспорта: кнопок ${exportButtons.length}, ожидалось ≥7`);
    }
    for (const btn of exportButtons) {
      if (!(btn.height >= 40 || tapOk(btn.minHeight))) {
        throw new Error(
          `Панель экспорта: кнопка «${btn.text}» ниже тач-нормы (height=${btn.height}, minHeight=${btn.minHeight})`,
        );
      }
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-editor-export-panel]'), null, { timeout: 10000 });
    await page.waitForFunction(
      () => {
        const el = document.activeElement;
        return !!(el && typeof el.hasAttribute === 'function' && el.hasAttribute('data-editor-export-toggle'));
      },
      null,
      { timeout: 5000 },
    );

    // 5. Шаг «Недели».
    const nextParams = page.getByRole('button', { name: /Далее: Параметры/ }).first();
    if (await nextParams.isVisible().catch(() => false)) {
      await nextParams.click();
    }
    const nextWeeks = page.getByRole('button', { name: /Далее: Недели/ }).first();
    try {
      await nextWeeks.waitFor({ state: 'visible', timeout: 8000 });
      await nextWeeks.click();
    } catch {
      const weeksStep = page.locator('.manual-stepper button').filter({ hasText: 'Недели' }).first();
      await weeksStep.waitFor({ state: 'visible', timeout: 10000 });
      await weeksStep.click();
    }
    await page.locator('[data-week-ex-search]').first().waitFor({ state: 'visible', timeout: 30000 });

    // 5b. Карточка «🎯 Личный MEV» на шаге «Недели»: stateless-состояние «популяционные», кнопки ≥44px.
    const mevCard = page.locator('[data-manual-mev-calibration]').first();
    await mevCard.waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(350);
    const mevCardInfo = await page.evaluate(() => {
      const card = document.querySelector('[data-manual-mev-calibration]');
      if (!card) return null;
      const calibrate = card.querySelector('[data-manual-mev-calibrate]');
      const reset = card.querySelector('[data-manual-mev-reset]');
      const state = card.querySelector('[data-manual-mev-state]');
      const height = (el) => (el ? el.getBoundingClientRect().height : null);
      return {
        text: card.textContent || '',
        state: state ? state.getAttribute('data-manual-mev-state') : null,
        badges: card.querySelectorAll('[data-manual-mev-badge]').length,
        hasCalibrate: !!calibrate,
        hasReset: !!reset,
        calibrateHeight: height(calibrate),
        resetHeight: height(reset),
        resetDisabled: reset ? !!reset.disabled : null,
      };
    });
    if (!mevCardInfo) throw new Error('MEV-карточка: контейнер [data-manual-mev-calibration] исчез при замере');
    if (!mevCardInfo.hasCalibrate || !mevCardInfo.hasReset) {
      throw new Error(
        `MEV-карточка: нет кнопок (calibrate=${mevCardInfo.hasCalibrate}, reset=${mevCardInfo.hasReset})`,
      );
    }
    if (mevCardInfo.state !== 'population') {
      throw new Error(`MEV-карточка: state=${mevCardInfo.state}, ожидалось "population" (без калибровки)`);
    }
    if (mevCardInfo.badges !== 0) {
      throw new Error(`MEV-карточка: бейджей ${mevCardInfo.badges}, ожидалось 0 без калибровки`);
    }
    if (mevCardInfo.resetDisabled !== true) {
      throw new Error(`MEV-карточка: reset disabled=${mevCardInfo.resetDisabled}, ожидалось true`);
    }
    if (!mevCardInfo.text.includes('Популяционные MEV/MAV/MRV')) {
      throw new Error(`MEV-карточка: нет текста «Популяционные MEV/MAV/MRV»: ${mevCardInfo.text.slice(0, 200)}`);
    }
    if (!tapOk(mevCardInfo.calibrateHeight)) {
      throw new Error(`MEV-карточка: кнопка «Калибровать» height=${mevCardInfo.calibrateHeight}, ожидалось ≥44`);
    }
    if (!tapOk(mevCardInfo.resetHeight)) {
      throw new Error(`MEV-карточка: кнопка «Сбросить» height=${mevCardInfo.resetHeight}, ожидалось ≥44`);
    }
    const mevKeyAfterCard = await page.evaluate(() => localStorage.getItem('he_bb_mev_calibration'));
    if (mevKeyAfterCard !== null) {
      throw new Error(`MEV-карточка: проверка изменила he_bb_mev_calibration=${mevKeyAfterCard} (stateless)`);
    }

    // 5c. Волна 22: сворачиваемые карточки шага «Недели» (недельный MEV, Prep, PRO-инструменты).
    // Раскрываем/сворачиваем только заголовки: никаких старта/сборки/применения — карточки stateless.
    const wave22Keys = () =>
      page.evaluate(() => {
        const get = (k) => localStorage.getItem(k);
        return {
          mev: get('he_bb_mev_calibration'),
          prepVariants: get('he_manual_prep_variants_v1'),
          prepPosing: get('he_prep_posing_v1'),
          prepCheckins: get('he_prep_week_checkins_v1'),
          profile: get('he_profile_v2'),
          programs: get('he_user_programs'),
        };
      });
    const keysBeforeWave22 = await wave22Keys();
    const boxHeight = (locator) =>
      locator.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.height;
      });
    const expandCard = async (card, toggleSel, label) => {
      const toggle = card.locator(toggleSel).first();
      await toggle.scrollIntoViewIfNeeded();
      await toggle.waitFor({ state: 'visible', timeout: 15000 });
      const h = await boxHeight(toggle);
      if (!tapOk(h)) {
        throw new Error(`${label}: тоггл ${toggleSel} height=${h}, ожидалось ≥44`);
      }
      await toggle.click();
      await page.waitForFunction(
        (sel) => document.querySelector(sel)?.getAttribute('aria-expanded') === 'true',
        toggleSel,
        { timeout: 5000 },
      );
      return toggle;
    };
    const collapseCard = async (toggle, toggleSel) => {
      await toggle.click();
      await page.waitForFunction(
        (sel) => document.querySelector(sel)?.getAttribute('aria-expanded') === 'false',
        toggleSel,
        { timeout: 5000 },
      );
    };

    // 5c-1. Недельный протокол личного MEV: population, тоггл 44px, раскрытие → старт 44px → сворачивание.
    const weeklyCard = page.locator('[data-manual-mev-weekly]').first();
    await weeklyCard.scrollIntoViewIfNeeded();
    await weeklyCard.waitFor({ state: 'visible', timeout: 15000 });
    const weeklyState = await weeklyCard
      .locator('[data-manual-mev-weekly-state]')
      .first()
      .getAttribute('data-manual-mev-weekly-state');
    if (weeklyState !== 'population') {
      throw new Error(`Карточка недельного MEV: state=${weeklyState}, ожидалось "population"`);
    }
    const weeklyToggle = await expandCard(weeklyCard, '[data-manual-mev-weekly-toggle]', 'Карточка недельного MEV');
    const weeklyStart = weeklyCard.locator('[data-manual-mev-weekly-start]').first();
    await weeklyStart.waitFor({ state: 'visible', timeout: 5000 });
    const weeklyStartH = await boxHeight(weeklyStart);
    if (!tapOk(weeklyStartH)) {
      throw new Error(`Карточка недельного MEV: кнопка старта height=${weeklyStartH}, ожидалось ≥44`);
    }
    // Старт/финиш/сброс не нажимаем — карточка остаётся stateless.
    await collapseCard(weeklyToggle, '[data-manual-mev-weekly-toggle]');

    // 5c-2. Prep-цикл: тоггл 44px, раскрытие → кнопка сборки 44px и поля формы, без запуска сборки.
    const prepCard = page.locator('[data-manual-bb-prep]').first();
    await prepCard.scrollIntoViewIfNeeded();
    await prepCard.waitFor({ state: 'visible', timeout: 15000 });
    const prepToggle = await expandCard(prepCard, '[data-manual-bb-prep-toggle]', 'Prep-цикл');
    const prepBuild = prepCard.locator('[data-manual-bb-prep-build]').first();
    await prepBuild.waitFor({ state: 'visible', timeout: 5000 });
    const prepBuildH = await boxHeight(prepBuild);
    if (!tapOk(prepBuildH)) {
      throw new Error(`Prep-цикл: кнопка сборки height=${prepBuildH}, ожидалось ≥44`);
    }
    const prepFields = await prepCard.locator('input, textarea').count();
    if (prepFields < 1) {
      throw new Error('Prep-цикл: в раскрытой карточке нет полей формы/пресетов');
    }
    await collapseCard(prepToggle, '[data-manual-bb-prep-toggle]');

    // 5c-3. PRO-инструменты BB: три сворачиваемые секции — тогглы 44px, aria-expanded, чипы/кнопки
    // внутри; применение не нажимаем (программа не меняется).
    const proTools = page.locator('[data-manual-bb-pro-tools]').first();
    await proTools.scrollIntoViewIfNeeded();
    await proTools.waitFor({ state: 'visible', timeout: 15000 });

    const travelToggle = await expandCard(proTools, '[data-manual-bb-travel-toggle]', 'Командировка');
    const travelChips = await proTools.locator('[data-manual-bb-travel-profile]').count();
    if (travelChips < 1) {
      throw new Error('Командировка: нет чипов профиля инвентаря ([data-manual-bb-travel-profile])');
    }
    const travelAdapt = proTools.locator('[data-manual-bb-travel-adapt]').first();
    if ((await travelAdapt.count()) > 0 && (await travelAdapt.isVisible().catch(() => false))) {
      const h = await boxHeight(travelAdapt);
      if (!tapOk(h)) throw new Error(`Командировка: кнопка адаптации height=${h}, ожидалось ≥44`);
    }
    await collapseCard(travelToggle, '[data-manual-bb-travel-toggle]');

    const correctionToggle = await expandCard(proTools, '[data-manual-bb-correction-toggle]', 'Коррекции выполнения');
    const correctionChips = await proTools.locator('[data-manual-bb-correction-type]').count();
    if (correctionChips < 1) {
      throw new Error('Коррекции выполнения: нет чипов типа коррекции ([data-manual-bb-correction-type])');
    }
    const correctionApply = proTools.locator('[data-manual-bb-correction-apply]').first();
    if ((await correctionApply.count()) > 0 && (await correctionApply.isVisible().catch(() => false))) {
      const h = await boxHeight(correctionApply);
      if (!tapOk(h)) throw new Error(`Коррекции выполнения: кнопка применения height=${h}, ожидалось ≥44`);
    }
    await collapseCard(correctionToggle, '[data-manual-bb-correction-toggle]');

    const weightsToggle = await expandCard(proTools, '[data-manual-bb-weights-toggle]', 'Калибровка весов');
    const weightsApply = proTools.locator('[data-manual-bb-weights-apply]').first();
    await weightsApply.waitFor({ state: 'visible', timeout: 5000 });
    const weightsApplyH = await boxHeight(weightsApply);
    if (!tapOk(weightsApplyH)) {
      throw new Error(`Калибровка весов: кнопка применения height=${weightsApplyH}, ожидалось ≥44`);
    }
    await collapseCard(weightsToggle, '[data-manual-bb-weights-toggle]');

    const keysAfterWave22 = await wave22Keys();
    if (keysAfterWave22.mev !== null) {
      throw new Error(`Карточки волны 22: he_bb_mev_calibration=${keysAfterWave22.mev} (stateless нарушен)`);
    }
    if (
      keysAfterWave22.prepVariants !== null ||
      keysAfterWave22.prepPosing !== null ||
      keysAfterWave22.prepCheckins !== null
    ) {
      throw new Error(
        `Prep-цикл: раскрытие создало ключи (variants=${keysAfterWave22.prepVariants}, posing=${keysAfterWave22.prepPosing}, checkins=${keysAfterWave22.prepCheckins})`,
      );
    }
    if (
      keysAfterWave22.profile !== keysBeforeWave22.profile ||
      keysAfterWave22.programs !== keysBeforeWave22.programs
    ) {
      throw new Error('Карточки волны 22: раскрытие изменило he_profile_v2/he_user_programs');
    }

    // 6. Quick-add: группа «Грудь» → первое упражнение → блок добавлен.
    const blocksBeforeQuick = await page.locator('[data-block-id]').count();
    const chestGroup = page.locator('[data-quick-group="chest"]').first();
    await chestGroup.scrollIntoViewIfNeeded();
    await chestGroup.click();
    const firstQuick = page.locator('[data-quick-ex]').first();
    await firstQuick.waitFor({ state: 'visible', timeout: 15000 });
    const quickTitle = (await firstQuick.getAttribute('title')) || '';
    const quickText = ((await firstQuick.textContent()) || '').trim();
    let addedName = (/Добавить «([^»]+)»/.exec(quickTitle) || [])[1] || '';
    if (!addedName) {
      addedName = quickText
        .replace(/^[^A-Za-zА-Яа-яЁё]+/, '')
        .split('\n')[0]
        .trim();
    }
    if (!addedName) throw new Error('Quick-add: не удалось определить имя первого упражнения');
    const nameWords = addedName.match(/[A-Za-zА-Яа-яЁё]{4,}/g) || [];
    const searchWord = nameWords[0] || addedName.slice(0, 8);
    await firstQuick.click();
    await page.waitForFunction(
      (prev) => document.querySelectorAll('[data-block-id]').length > prev,
      blocksBeforeQuick,
      { timeout: 15000 },
    );
    const addedRowText = await page
      .locator('[data-block-id]')
      .filter({ hasText: addedName })
      .first()
      .textContent()
      .catch(() => '');
    if (!addedRowText || !addedRowText.includes(addedName)) {
      throw new Error(`Quick-add: упражнение «${addedName}» не появилось в блоке`);
    }

    // 7. Поиск по неделям + jump: «Найдено», хит, клик → блок раскрыт.
    const weekSearch = page.locator('[data-week-ex-search]').first();
    await weekSearch.fill(searchWord);
    await waitForTextContains(page, '[data-week-ex-status]', 'Найдено');
    const firstHit = page.locator('[data-week-ex-hit]').first();
    await firstHit.waitFor({ state: 'visible', timeout: 15000 });
    await firstHit.click();
    await page.waitForFunction(
      () => {
        const rows = Array.from(document.querySelectorAll('.bb-block-row.is-expanded'));
        return rows.some((row) => row.querySelector('[aria-expanded="true"]'));
      },
      null,
      { timeout: 15000 },
    );
    const expandedRows = await page.locator('.bb-block-row.is-expanded').count();
    if (expandedRows < 1) {
      throw new Error('Поиск по неделям: после клика по хиту нет раскрытого блока (.bb-block-row.is-expanded)');
    }
    await weekSearch.fill('');
    await page.waitForFunction(() => document.querySelectorAll('[data-week-ex-hit]').length === 0, null, {
      timeout: 10000,
    });

    // 8. Таблица плана: табы недель, aria-selected, переключение недели, возврат в редактор.
    const tableBtn = page.locator('.editor-topbar-shell button').filter({ hasText: 'Таблица' }).first();
    if ((await tableBtn.count()) > 0) {
      await tableBtn.click();
    } else {
      await page.locator('button[title="Показать таблицу плана"]').first().click();
    }
    const tablist = page.locator('[role="tablist"][aria-label="Недели плана"]').first();
    await tablist.waitFor({ state: 'visible', timeout: 15000 });
    const tabCount = await tablist.locator('[role="tab"]').count();
    if (tabCount < 2) {
      throw new Error(`Таблица плана: табов недель ${tabCount}, ожидалось ≥2 (скелет new-bb — 8 недель)`);
    }
    const selectedTabs = await page.locator('[role="tab"][aria-selected="true"]').count();
    if (selectedTabs !== 1) {
      throw new Error(`Таблица плана: выбрано табов ${selectedTabs}, ожидался ровно 1`);
    }
    const tab2 = page.locator('#plan-summary-tab-2');
    if ((await tab2.count()) === 0) {
      throw new Error('Таблица плана: нет таба #plan-summary-tab-2');
    }
    await tab2.click();
    await page.waitForFunction(
      () => {
        const t2 = document.getElementById('plan-summary-tab-2');
        const panel = document.getElementById('plan-summary-panel');
        return (
          !!t2 &&
          t2.getAttribute('aria-selected') === 'true' &&
          !!panel &&
          panel.getAttribute('aria-labelledby') === 'plan-summary-tab-2' &&
          document.querySelectorAll('[role="tab"][aria-selected="true"]').length === 1
        );
      },
      null,
      { timeout: 10000 },
    );
    const tab1 = page.locator('#plan-summary-tab-1').first();
    await tab1.click();
    await page.waitForFunction(
      () => {
        const t1 = document.getElementById('plan-summary-tab-1');
        const panel = document.getElementById('plan-summary-panel');
        return (
          !!t1 &&
          t1.getAttribute('aria-selected') === 'true' &&
          !!panel &&
          panel.getAttribute('aria-labelledby') === 'plan-summary-tab-1' &&
          document.querySelectorAll('[role="tab"][aria-selected="true"]').length === 1
        );
      },
      null,
      { timeout: 10000 },
    );
    const summaryPanel = page.locator('#plan-summary-panel').first();
    await summaryPanel.waitFor({ state: 'visible', timeout: 10000 });
    const summaryText = (await summaryPanel.textContent()) || '';
    if (!summaryText.trim()) throw new Error('Таблица плана: панель недели пуста');
    if (!summaryText.includes(addedName)) {
      throw new Error(`Таблица плана: в панели недели 1 нет добавленного упражнения «${addedName}»`);
    }
    await page.locator('button[title="Переключить в редактор"]').first().click();
    await page.locator('button[title="Показать таблицу плана"]').first().waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('[data-week-ex-search]').first().waitFor({ state: 'visible', timeout: 15000 });

    // 9. Назад в хаб: диалог «Несохранённые изменения» → «Выйти без сохранения» (или автосейв уже прошёл).
    await page.locator('.editor-compactbar__back').first().click();
    const exitNoSave = page.getByRole('button', { name: /Выйти без сохранения/i }).first();
    const hubNewBb = page.locator('[data-manual-action="new-bb"]').first();
    const backDeadline = Date.now() + 8000;
    while (Date.now() < backDeadline) {
      if (await exitNoSave.isVisible().catch(() => false)) {
        await exitNoSave.click();
        break;
      }
      if (await hubNewBb.isVisible().catch(() => false)) break;
      await page.waitForTimeout(150);
    }
    await hubNewBb.waitFor({ state: 'visible', timeout: 30000 });
    const countPrograms = () =>
      page.evaluate(() => {
        try {
          const raw = localStorage.getItem('he_user_programs');
          const arr = raw ? JSON.parse(raw) : [];
          return Array.isArray(arr) ? arr.length : 0;
        } catch {
          return 0;
        }
      });
    const programsBeforeImport = await countPrograms();

    // 10. Импорт CSV: превью → «Отмена» → статус, программы не созданы.
    const importCard = page.locator('[data-manual-import]').first();
    await importCard.waitFor({ state: 'visible', timeout: 15000 });
    const importAttr = await importCard.getAttribute('data-manual-import');
    if (importAttr !== 'open') {
      await page.locator('[data-manual-import-toggle]').first().click();
      await page.waitForFunction(
        () => document.querySelector('[data-manual-import]')?.getAttribute('data-manual-import') === 'open',
        null,
        { timeout: 10000 },
      );
    }
    const csv = [
      'Неделя,Фаза,День,Упражнение,Группа,Сеты,Повт,RIR,кг,%1RM,Скорость м/с,Темп,Отдых с,Суперсет,Техника,Комментарий',
      '1,accumulation,День 1,Жим штанги лёжа,chest,3,8,2,80,,,2-0-1-0,90,,,',
    ].join('\n');
    await page
      .locator('input[data-manual-import-input]')
      .first()
      .setInputFiles({ name: 'smoke.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    const importPreview = page.locator('[data-manual-import-preview="open"]').first();
    await importPreview.waitFor({ state: 'visible', timeout: 15000 });
    const previewText = (await importPreview.textContent()) || '';
    if (!previewText.includes('1 программа')) {
      throw new Error(`Импорт CSV: в превью нет «1 программа»: ${previewText.slice(0, 200)}`);
    }
    if (!previewText.includes('3 подхода')) {
      throw new Error(`Импорт CSV: в превью нет «3 подхода»: ${previewText.slice(0, 200)}`);
    }
    await page.locator('[data-manual-import-cancel]').first().click();
    await page.locator('[data-manual-import-preview="open"]').waitFor({ state: 'detached', timeout: 10000 });
    await waitForTextContains(page, '[data-import-status="info"]', 'Импорт отменён — программа не создана.');
    const programsAfterImport = await countPrograms();
    if (programsAfterImport !== programsBeforeImport) {
      throw new Error(
        `Импорт CSV: после отмены число программ изменилось (${programsBeforeImport} → ${programsAfterImport})`,
      );
    }

    // 11. APK-симуляция панели экспорта: styles-native.css + html.app-native.
    await page.locator('[data-manual-action="new-bb"]').first().click();
    await page.locator('.manual-constructor--editor').first().waitFor({ state: 'visible', timeout: 30000 });
    await page.addStyleTag({ path: 'src/styles-native.css' });
    await page.evaluate(() => document.documentElement.classList.add('app-native'));
    await page.locator('[data-editor-export-toggle]').first().click();
    await page.locator('[data-editor-export-panel="open"]').first().waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(350);
    const apkMetrics = await page.evaluate(() => {
      const panel = document.querySelector('[data-editor-export-panel="open"]');
      if (!panel) return null;
      const input = panel.querySelector('input');
      const button = panel.querySelector('button');
      const ancestorTransforms = (el) => {
        const chain = [];
        let p = el?.parentElement;
        while (p) {
          const cs = getComputedStyle(p);
          if (cs.transform !== 'none' || cs.zoom !== 'normal' || cs.scale !== 'none') {
            chain.push({
              cls: String(p.className || '').slice(0, 60),
              transform: cs.transform,
              zoom: cs.zoom,
              scale: cs.scale,
            });
          }
          p = p.parentElement;
        }
        return chain;
      };
      const measure = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          width: r.width,
          height: r.height,
          offsetHeight: el.offsetHeight,
          fontSize: cs.fontSize,
          borderRadius: cs.borderRadius,
          minHeight: cs.minHeight,
          transform: cs.transform,
          ancestors: ancestorTransforms(el),
        };
      };
      return {
        input: measure(input),
        button: measure(button),
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      };
    });
    if (!apkMetrics) throw new Error('APK-симуляция: панель экспорта не найдена');
    if (!apkMetrics.input) throw new Error('APK-симуляция: в панели экспорта нет input');
    if (!apkMetrics.button) throw new Error('APK-симуляция: в панели экспорта нет button');
    if (apkMetrics.input.fontSize !== '16px') {
      throw new Error(`APK-симуляция: input fontSize=${apkMetrics.input.fontSize}, ожидалось 16px`);
    }
    if (!tapOk(apkMetrics.input.height)) {
      throw new Error(
        `APK-симуляция: input height=${apkMetrics.input.height}, ожидалось ≥44 (${JSON.stringify(apkMetrics.input)})`,
      );
    }
    if (apkMetrics.input.borderRadius !== '12px') {
      throw new Error(`APK-симуляция: input borderRadius=${apkMetrics.input.borderRadius}, ожидалось 12px`);
    }
    if (!tapOk(apkMetrics.button.height) || !tapOk(apkMetrics.button.width)) {
      throw new Error(`APK-симуляция: button ${apkMetrics.button.width}×${apkMetrics.button.height}, ожидалось ≥44×44`);
    }
    if (apkMetrics.button.borderRadius !== '12px') {
      throw new Error(`APK-симуляция: button borderRadius=${apkMetrics.button.borderRadius}, ожидалось 12px`);
    }
    if (apkMetrics.overflow > 2) {
      throw new Error(`APK-симуляция: горизонтальное переполнение ${apkMetrics.overflow}px (>2)`);
    }

    // 12. Итог: смоук остался stateless по MEV-калибровке, без pageerror и фатальных console-ошибок.
    const mevKeyAtEnd = await page.evaluate(() => localStorage.getItem('he_bb_mev_calibration'));
    if (mevKeyAtEnd !== null) {
      throw new Error(`MEV-карточка: в конце сценария he_bb_mev_calibration=${mevKeyAtEnd} (смоук не stateless)`);
    }
    if (pageErrors.length || fatalConsole.length) {
      throw new Error(
        `Errors detected: pageErrors=${JSON.stringify(pageErrors)}, console=${JSON.stringify(fatalConsole)}`,
      );
    }
    console.log(
      `[e2e:manual] OK (${USE_DIST ? 'vite preview' : 'vite dev'}): hub/search → editor/export-escape → MEV card (population, 0 badges, buttons ${Math.round(mevCardInfo.calibrateHeight)}/${Math.round(mevCardInfo.resetHeight)}px) → wave22 cards (weekly/prep/pro-tools 44px, stateless) → weeks quick-add («${addedName}») → week-search jump → plan table tabs → back/CSV preview+cancel (programs ${programsBeforeImport}→${programsAfterImport}) → APK export panel (input ${apkMetrics.input.height}px/${apkMetrics.input.fontSize}, button ${Math.round(apkMetrics.button.width)}×${Math.round(apkMetrics.button.height)}, overflow ${apkMetrics.overflow}px), 0 page/React errors.`,
    );
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    if (server && server.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        server.kill('SIGTERM');
      }
    }
  }
}

run().catch((err) => {
  console.error('[e2e:manual] FAILED:', err);
  process.exit(1);
});
