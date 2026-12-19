/**
 * e2e/ta-planner-smoke.mjs — standalone Playwright E2E smoke for Strength Planner (ТА/стронг, волны P0–P3).
 *
 * Запускает dev-сервер `vite` (по умолчанию) либо preview поверх собранного `dist/` при `E2E_USE_DIST=1`
 * (так CI проверяет свежую сборку), открывает приложение и проходит пользовательский путь:
 *   Тренинг → Планировщик → Стронг+ТА → 4 Сплит → «Собрать план» (async Worker-путь/fallback) →
 *   план с честными карточками (demo-баннер при пустых ПМ, календарь/напоминания/техника/тренды,
 *   волны 7–8: сравнение недель, прогресс по журналу, тренер плана, правила ТА) →
 *   интерактивные проверки волны 9: раскрытие «Правила соревнований ТА — PRO» и честное копирование
 *   в буфер (статус «Скопировано:» + непустой буфер), раскрытие «Прогресс по журналу» с честным
 *   пустым состоянием («Журнал сессий пуст»), честная заметка сравнения недель при пустом журнале
 *   («За эти недели записей в журнале нет»); волна 10: раскрытие карточки «Профиль интенсивности
 *   плана» (строки недель с data-week, чипы зон data-band, непустой итог, заметка «Ориентир методики») →
 *   Экспорт (мультистарт, пакет тренеру, библиотека сохранённых планов, подсказка сезона) →
 *   6 Качество (PED-честность, глоссарий PRO / методология / циклы) → 0 pageerror / React-ошибок.
 *
 * Переменные: BASE_URL (не поднимать свой сервер), E2E_PORT (default 4181), E2E_USE_DIST=1 (preview вместо dev).
 */
import { spawn, spawnSync } from 'node:child_process';

const PORT = Number(process.env.E2E_PORT || 4181);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}/`;
const USE_DIST = process.env.E2E_USE_DIST === '1';

async function waitForServer(url, state, timeoutMs = 60000) {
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

async function clickStep(page, re) {
  const btn = page.getByRole('button', { name: re }).first();
  await btn.waitFor({ state: 'visible', timeout: 30000 });
  await btn.click();
}

async function requireSelector(page, sel, state = 'attached') {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state, timeout: 45000 });
  return loc;
}

async function run() {
  let playwrightMod;
  try {
    playwrightMod = await import('playwright');
  } catch {
    console.error(
      '[e2e:ta-planner] Пакет `playwright` не установлен (npm i -D playwright && npx playwright install chromium).',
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
      viewport: { width: 430, height: 932 },
      serviceWorkers: 'block',
      permissions: ['clipboard-read', 'clipboard-write'],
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

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('#app').waitFor({ state: 'attached', timeout: 25000 });
    await page
      .getByText(/Тренинг|Понятно|Принять|Продолжить|Гость|Создать профиль/i)
      .first()
      .waitFor({ state: 'visible', timeout: 45000 });
    await dismissIntroIfPresent(page);

    await page.getByText('Тренинг', { exact: false }).first().click();
    await page.getByText('Планировщик', { exact: false }).first().click();
    await page.getByText('Стронг+ТА', { exact: false }).first().click();
    await requireSelector(page, '[data-ss="root"]', 'visible');
    // Дефолт — тяжёлая атлетика (ТА); заголовок PRO-режима.
    await page
      .getByText(/Тяжёлая атлетика — PRO/)
      .first()
      .waitFor({ state: 'visible', timeout: 30000 });

    // Шаг 4 «Сплит» → собрать план (async Worker-путь, в headless — sync-fallback).
    await clickStep(page, /4 Сплит/);
    const buildBtn = page.locator('[data-ss="build"]').first();
    await buildBtn.waitFor({ state: 'visible', timeout: 30000 });
    await buildBtn.click();

    // План построен: шаг «5 План» и карточки волны 3. Demo-баннер обязан ровно соответствовать
    // фактическому полю плана usedPlaceholderWorkMax (есть placeholder-ПМ → баннер с «Демо-веса»; нет → баннера нет).
    await requireSelector(page, '[data-ss="exports"]', 'attached');
    const savedPlan = await page.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || 'null');
      } catch {
        return null;
      }
    });
    if (!savedPlan || !Array.isArray(savedPlan.weeksData) || !savedPlan.weeksData.length) {
      throw new Error('План не сохранён в he_strength_sport_plan_v1');
    }
    const phKeys = Array.isArray(savedPlan.usedPlaceholderWorkMax) ? savedPlan.usedPlaceholderWorkMax : [];
    if (phKeys.length) {
      const demoBanner = page.locator('[data-ss="demo-banner"]').first();
      await demoBanner.waitFor({ state: 'attached', timeout: 30000 });
      const demoText = (await demoBanner.textContent()) || '';
      if (!/Демо-веса/.test(demoText)) throw new Error(`Demo-баннер без текста «Демо-веса»: ${demoText.slice(0, 120)}`);
      for (const key of phKeys) {
        if (!demoText.includes(String(key))) throw new Error(`Demo-баннер не перечисляет placeholder-ключ ${key}`);
      }
    } else if ((await page.locator('[data-ss="demo-banner"]').count()) > 0) {
      throw new Error('Demo-баннер показан, хотя usedPlaceholderWorkMax пуст');
    }
    for (const sel of [
      '[data-ss="calendar-card"]',
      '[data-ss="reminders-card"]',
      '[data-ss="technique-card"]',
      '[data-ss="trends-card"]',
      // Волны 7–8: сравнение недель, прогресс по журналу, тренер плана, правила ТА.
      '[data-ss="weeks-compare"]',
      '[data-ss="log-progress"]',
      '[data-ss="plan-coach-host"]',
      '[data-ss="plan-coach"]',
      '[data-ss="plan-intensity-host"]',
      '[data-ss="plan-intensity"]',
      '[data-ss="ta-rules-pro-host"]',
      // Волна 17: добавление упражнения из каталога в сессию (кнопка в открытой неделе/дне).
      '[data-ss="add-exercise"]',
      // Волна 18: дублирование недели/дня и копирование упражнения в другую сессию.
      '[data-ss="duplicate-week"]',
      '[data-ss="duplicate-day"]',
      '[data-ss="copy-exercise"]',
    ]) {
      await requireSelector(page, sel, 'attached');
    }

    // Волна 17: панель «＋ Упражнение» — открытие, поиск по каталогу, закрытие без правки плана.
    {
      const addExBtn = page.locator('[data-ss="add-exercise"]').first();
      await addExBtn.waitFor({ state: 'visible', timeout: 45000 });
      await addExBtn.click();
      const addPanel = page.locator('[data-ss="add-exercise-panel"]').first();
      await addPanel.waitFor({ state: 'visible', timeout: 30000 });
      const addSearch = addPanel.locator('[data-ss="add-exercise-search"]').first();
      await addSearch.fill('присед');
      const addOpts = addPanel.locator('[data-ss="add-exercise-option"]');
      await addOpts.first().waitFor({ state: 'visible', timeout: 30000 });
      if ((await addOpts.count()) < 1) {
        throw new Error('Добавление упражнения: поиск «присед» не дал вариантов каталога');
      }
      await addPanel.locator('[data-ss="add-exercise-close"]').first().click();
      await addPanel.waitFor({ state: 'detached', timeout: 15000 });
    }

    // Волна 9: интерактивные проверки честности — Rules Pro (копирование в буфер),
    // Log Progress (пустое состояние на чистом профиле), сравнение недель (честная заметка о пустом журнале).
    // 1) «Правила соревнований ТА — PRO»: карточка свёрнута (lazyBody) — раскрываем её head-кнопкой.
    const rulesRoot = page.locator('[data-ss="ta-rules-pro"]').first();
    await rulesRoot.locator('.ss-sec-head').first().click();
    const rulesCopyBtn = rulesRoot.locator('[data-ss="ta-rules-pro-copy"]').first();
    await rulesCopyBtn.waitFor({ state: 'visible', timeout: 45000 });
    const copyLabel = (await rulesCopyBtn.getAttribute('aria-label')) || '';
    const expectedRuleTitle = copyLabel.replace(/^Скопировать:\s*/, '').trim();
    await rulesCopyBtn.click();
    const rulesCopyStatus = rulesRoot.locator('[data-ss="ta-rules-pro-copy-status"]').first();
    await rulesCopyStatus.waitFor({ state: 'visible', timeout: 45000 });
    const rulesCopyStatusText = ((await rulesCopyStatus.textContent()) || '').trim();
    if (/Не удалось скопировать/.test(rulesCopyStatusText)) {
      throw new Error(`Rules Pro: копирование не удалось — статус «${rulesCopyStatusText}»`);
    }
    if (!rulesCopyStatusText.includes('Скопировано:')) {
      throw new Error(`Rules Pro: статус копирования без «Скопировано:» — «${rulesCopyStatusText.slice(0, 160)}»`);
    }
    const clipboardProbe = await page.evaluate(async () => {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        return { available: false, text: '' };
      }
      try {
        return { available: true, text: await navigator.clipboard.readText() };
      } catch (err) {
        return { available: true, text: '', error: String(err) };
      }
    });
    if (!clipboardProbe.available) {
      throw new Error('Rules Pro: navigator.clipboard.readText недоступен — нельзя подтвердить содержимое буфера');
    }
    {
      if (!clipboardProbe.text) {
        throw new Error(
          `Rules Pro: статус «Скопировано:», но буфер обмена пуст${clipboardProbe.error ? ` (${clipboardProbe.error})` : ''}`,
        );
      }
      if (expectedRuleTitle && !clipboardProbe.text.includes(expectedRuleTitle)) {
        throw new Error(
          `Rules Pro: в буфере не текст скопированного правила «${expectedRuleTitle}»: «${clipboardProbe.text.slice(0, 120)}»`,
        );
      }
    }

    // 2) «Прогресс по журналу»: карточка свёрнута (lazyBody) — раскрываем и ждём честное пустое состояние
    // (в сценарии раннер не запускался — журнал на чистом профиле обязан быть пуст).
    const logProgressRoot = page.locator('[data-ss="log-progress"]').first();
    await logProgressRoot.locator('.ss-sec-head').first().click();
    await logProgressRoot
      .locator('[data-ss="log-progress-empty"]')
      .first()
      .waitFor({ state: 'attached', timeout: 45000 });
    if ((await logProgressRoot.locator('[data-ss="log-progress-total"]').count()) > 0) {
      throw new Error('Log Progress: на чистом профиле показан log-progress-total — журнал должен быть пуст');
    }
    const logEmpty = logProgressRoot.locator('[data-ss="log-progress-empty"]').first();
    const logEmptyRole = await logEmpty.getAttribute('role');
    if (logEmptyRole !== 'status') {
      throw new Error(`Log Progress: пустое состояние без role="status" (role=${logEmptyRole})`);
    }
    const logEmptyText = (await logEmpty.textContent()) || '';
    if (!logEmptyText.includes('Журнал сессий пуст')) {
      throw new Error(`Log Progress: пустое состояние без текста «Журнал сессий пуст»: ${logEmptyText.slice(0, 160)}`);
    }

    // Волна 18: экспорт «план vs факт» на пустом журнале — кнопки есть и честно disabled (нет факта).
    for (const expSel of ['[data-ss="log-progress-csv"]', '[data-ss="log-progress-print"]']) {
      const expBtn = logProgressRoot.locator(expSel).first();
      await expBtn.waitFor({ state: 'attached', timeout: 30000 });
      if (!(await expBtn.isDisabled())) {
        throw new Error(`Log Progress: ${expSel} должна быть disabled при пустом журнале`);
      }
    }

    // Волна 12: копирование отчёта прогресса на чистом профиле — честный текст «Журнал сессий пуст».
    const logProgressCopyBtn = logProgressRoot.locator('[data-ss="log-progress-copy"]').first();
    await logProgressCopyBtn.waitFor({ state: 'visible', timeout: 45000 });
    await logProgressCopyBtn.click();
    const logProgressCopyStatus = logProgressRoot.locator('[data-ss="log-progress-copy-status"]').first();
    await logProgressCopyStatus.waitFor({ state: 'visible', timeout: 45000 });
    const logCopyStatusText = ((await logProgressCopyStatus.textContent()) || '').trim();
    if (!logCopyStatusText.includes('Скопировано:')) {
      throw new Error(`Log Progress: статус копирования без «Скопировано:» — «${logCopyStatusText.slice(0, 160)}»`);
    }
    const logCopyProbe = await page.evaluate(async () => {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') return null;
      try {
        return await navigator.clipboard.readText();
      } catch {
        return null;
      }
    });
    if (logCopyProbe === null || !logCopyProbe.includes('Журнал сессий пуст')) {
      throw new Error(`Log Progress: буфер без «Журнал сессий пуст»: «${String(logCopyProbe ?? '').slice(0, 120)}»`);
    }

    // 3) «Сравнение недель» (карточка открыта defaultOpen): при пустом журнале — честная заметка
    // «За эти недели записей в журнале нет», а не выдуманный факт.
    const compareRoot = page.locator('[data-ss="weeks-compare"]').first();
    const compareEmpty = compareRoot.locator('[data-ss="compare-actual-empty"]').first();
    await compareEmpty.waitFor({ state: 'attached', timeout: 45000 });
    const compareEmptyText = (await compareEmpty.textContent()) || '';
    if (!compareEmptyText.includes('За эти недели записей в журнале нет')) {
      throw new Error(`Сравнение недель: нет заметки о пустом журнале: ${compareEmptyText.slice(0, 160)}`);
    }

    // 4) Волна 10 — «Профиль интенсивности плана»: карточка свёрнута (collapsible/lazyBody) — раскрываем
    // head-кнопкой и проверяем строки недель, чипы зон, итог и честную заметку методики.
    const intensityRoot = page.locator('[data-ss="plan-intensity"]').first();
    await intensityRoot.locator('.ss-sec-head').first().click();
    const intensityWeek = intensityRoot.locator('[data-ss="plan-intensity-week"]').first();
    await intensityWeek.waitFor({ state: 'visible', timeout: 45000 });
    const intensityWeekCount = await intensityRoot.locator('[data-ss="plan-intensity-week"]').count();
    if (intensityWeekCount < 1) {
      throw new Error(`Профиль интенсивности: строк недель ${intensityWeekCount} (ожидалось >= 1)`);
    }
    const firstWeekAttr = await intensityWeek.getAttribute('data-week');
    if (!firstWeekAttr) {
      throw new Error('Профиль интенсивности: у первой строки недели отсутствует data-week');
    }
    const intensityBands = intensityRoot.locator('[data-ss="plan-intensity-band"]');
    const intensityBandCount = await intensityBands.count();
    let hasNonEmptyBand = false;
    for (let i = 0; i < intensityBandCount; i += 1) {
      const bandValue = await intensityBands.nth(i).getAttribute('data-band');
      if (bandValue && bandValue.trim()) {
        hasNonEmptyBand = true;
        break;
      }
    }
    if (!hasNonEmptyBand) {
      throw new Error(
        `Профиль интенсивности: нет чипа plan-intensity-band с непустым data-band (найдено ${intensityBandCount})`,
      );
    }
    const intensityTotal = intensityRoot.locator('[data-ss="plan-intensity-total"]').first();
    await intensityTotal.waitFor({ state: 'attached', timeout: 45000 });
    const intensityTotalText = ((await intensityTotal.textContent()) || '').trim();
    if (!intensityTotalText) {
      throw new Error('Профиль интенсивности: plan-intensity-total пуст');
    }
    const intensityNote = intensityRoot.locator('[data-ss="plan-intensity-note"]').first();
    await intensityNote.waitFor({ state: 'attached', timeout: 45000 });
    const intensityNoteText = (await intensityNote.textContent()) || '';
    if (!intensityNoteText.includes('Ориентир методики')) {
      throw new Error(`Профиль интенсивности: заметка без «Ориентир методики»: ${intensityNoteText.slice(0, 160)}`);
    }
    // Волна 12: копирование профиля интенсивности — честный статус и текст в буфере.
    const intensityCopyBtn = intensityRoot.locator('[data-ss="plan-intensity-copy"]').first();
    await intensityCopyBtn.waitFor({ state: 'visible', timeout: 45000 });
    await intensityCopyBtn.click();
    const intensityCopyStatus = intensityRoot.locator('[data-ss="plan-intensity-copy-status"]').first();
    await intensityCopyStatus.waitFor({ state: 'visible', timeout: 45000 });
    const intensityCopyStatusText = ((await intensityCopyStatus.textContent()) || '').trim();
    if (!intensityCopyStatusText.includes('Скопировано:')) {
      throw new Error(
        `Профиль интенсивности: статус копирования без «Скопировано:» — «${intensityCopyStatusText.slice(0, 160)}»`,
      );
    }
    const intensityCopyProbe = await page.evaluate(async () => {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') return null;
      try {
        return await navigator.clipboard.readText();
      } catch {
        return null;
      }
    });
    if (intensityCopyProbe === null || !intensityCopyProbe.includes('Профиль интенсивности плана')) {
      throw new Error(
        `Профиль интенсивности: буфер без «Профиль интенсивности плана»: «${String(intensityCopyProbe ?? '').slice(0, 120)}»`,
      );
    }
    // Волна 11: на чистом профиле факт по зонам честно «нет записей», факт-заметки нет.
    const intensityFactTotal = intensityRoot.locator('[data-ss="plan-intensity-fact-total"]').first();
    await intensityFactTotal.waitFor({ state: 'attached', timeout: 45000 });
    const intensityFactTotalText = (await intensityFactTotal.textContent()) || '';
    if (!intensityFactTotalText.includes('нет записей в журнале')) {
      throw new Error(
        `Профиль интенсивности: факт на чистом профиле без «нет записей в журнале»: ${intensityFactTotalText.slice(0, 160)}`,
      );
    }
    const intensityWeekFact = intensityRoot.locator('[data-ss="plan-intensity-week-fact"]').first();
    await intensityWeekFact.waitFor({ state: 'attached', timeout: 45000 });
    if (!((await intensityWeekFact.textContent()) || '').includes('нет записей')) {
      throw new Error('Профиль интенсивности: недельный факт на чистом профиле без «нет записей»');
    }
    if ((await intensityRoot.locator('[data-ss="plan-intensity-fact-note"]').count()) > 0) {
      throw new Error('Профиль интенсивности: факт-заметка показана без записей журнала');
    }

    // Волна 15: мобильная ширина 390px — реальное переполнение контента (не только html scrollWidth,
    // который скрыт overflow:hidden у main). Ищем видимые элементы плана, выходящие за viewport,
    // и scrollWidth контейнера [data-ss="root"]; намеренные горизонтальные скроллеры
    // (overflow-x: auto/scroll) не считаются ошибкой.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const mobileOverflow = await page.evaluate(() => {
      const vw = window.innerWidth;
      const root = document.querySelector('[data-ss="root"]');
      const offenders = [];
      if (root) {
        for (const el of Array.from(root.querySelectorAll('*'))) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.right <= vw + 2) continue;
          let insideScroll = false;
          let p = el.parentElement;
          while (p && p !== document.body) {
            const ox = getComputedStyle(p).overflowX;
            if (ox === 'auto' || ox === 'scroll') {
              insideScroll = true;
              break;
            }
            p = p.parentElement;
          }
          if (insideScroll) continue;
          offenders.push({
            tag: el.tagName,
            cls: String(el.className || '').slice(0, 48),
            right: Math.round(r.right),
          });
          if (offenders.length >= 3) break;
        }
      }
      return {
        vw,
        offenders,
        rootScrollWidth: root ? root.scrollWidth : 0,
        rootClientWidth: root ? root.clientWidth : 0,
      };
    });
    if (
      mobileOverflow.offenders.length > 0 ||
      (mobileOverflow.rootClientWidth > 0 && mobileOverflow.rootScrollWidth > mobileOverflow.rootClientWidth + 2)
    ) {
      throw new Error(`Горизонтальное переполнение на 390px: ${JSON.stringify(mobileOverflow)}`);
    }
    await page.setViewportSize({ width: 430, height: 932 });
    // Шаг «Экспорт»: мультистарт, пакет тренеру, библиотека сохранённых планов, подсказка сезона.
    await clickStep(page, /Экспорт/);
    for (const sel of [
      '[data-ss="multi-meet"]',
      '[data-ss="export-coach"]',
      '[data-ss="plans-library"]',
      '[data-ss="season-hint-flow"]',
    ]) {
      await requireSelector(page, sel, sel === '[data-ss="multi-meet"]' ? 'visible' : 'attached');
    }
    // Волна 13: библиотека планов — тяжёлая свёрнутая карточка с lazyBody; раскрываем перед списком.
    const plansLibRoot = page.locator('[data-ss="plans-library"]').first();
    if ((await plansLibRoot.locator('[data-ss="library-item"]').count()) === 0) {
      await plansLibRoot.locator('.ss-sec-head').first().click();
    }
    await requireSelector(page, '[data-ss="library-item"]', 'attached');
    const libText = await page.locator('[data-ss="plans-library"]').first().textContent();
    if (!/Сохранённые планы/.test(libText || ''))
      throw new Error('Библиотека планов: нет заголовка «Сохранённые планы»');

    // Качество: честная пометка PED (MRV-множитель, дозы не назначаются) + карточки волн 7–8.
    await clickStep(page, /6 Качество/);
    for (const sel of [
      '[data-ss="ped-honesty-note"]',
      '[data-ss="glossary-pro-host"]',
      '[data-ss="glossary-pro"]',
      '[data-ss="methodology-guide-host"]',
      '[data-ss="cycles-guide-host"]',
    ]) {
      await requireSelector(page, sel, 'attached');
    }

    if (pageErrors.length || fatalConsole.length) {
      throw new Error(
        `Errors detected: pageErrors=${JSON.stringify(pageErrors)}, console=${JSON.stringify(fatalConsole)}`,
      );
    }
    console.log(
      `[e2e:ta-planner] OK (${USE_DIST ? 'vite preview' : 'vite dev'}): TA plan flow (build → plan cards → export/library → quality) passed, 0 page/React errors.`,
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
  console.error('[e2e:ta-planner] FAILED:', err);
  process.exit(1);
});
