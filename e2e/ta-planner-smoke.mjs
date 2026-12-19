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

/**
 * Волна 15 (F-14/B-27): мобильная ширина 390px — реальное переполнение контента
 * (не только html scrollWidth, который скрыт overflow:hidden у main). Ищем видимые
 * элементы плана, выходящие за viewport, и scrollWidth контейнера [data-ss="root"];
 * намеренные горизонтальные скроллеры (overflow-x: auto/scroll) не считаются ошибкой.
 */
async function assertNoMobileOverflow(page, label) {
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
    throw new Error(`Горизонтальное переполнение на 390px (${label}): ${JSON.stringify(mobileOverflow)}`);
  }
}

/** Чтение сохранённого плана из localStorage. */
async function readStoredPlan(page) {
  return page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || 'null');
    } catch {
      return null;
    }
  });
}

/** Отпечаток содержимого недели (без номера недели у сессий) для проверки перестановки. */
function weekFingerprint(w, weekOverride) {
  if (!w || typeof w !== 'object') return '';
  const week = weekOverride !== undefined ? weekOverride : Number(w.week);
  return JSON.stringify({
    week,
    phase: w.phase,
    deload: w.deload === true,
    phaseTitle: typeof w.phaseTitle === 'string' ? w.phaseTitle : null,
    sessions: (Array.isArray(w.sessions) ? w.sessions : []).map((s) => ({
      day: s.day,
      sessionTag: s.sessionTag,
      character: s.character,
      exercises: (Array.isArray(s.exercises) ? s.exercises : []).map((e) => [e.id, e.sets, e.reps, e.weight]),
    })),
  });
}

/** Дождаться, пока weeksData в localStorage совпадёт с ожидаемыми отпечатками (тот же формат, что weekFingerprint). */
async function waitPlanWeeksFingerprints(page, expected, timeoutMs = 15000) {
  await page.waitForFunction(
    (expectedList) => {
      try {
        const p = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || 'null');
        if (!p || !Array.isArray(p.weeksData) || p.weeksData.length !== expectedList.length) return false;
        for (let i = 0; i < expectedList.length; i += 1) {
          const w = p.weeksData[i];
          if (!w || typeof w !== 'object') return false;
          const fp = JSON.stringify({
            week: Number(w.week),
            phase: w.phase,
            deload: w.deload === true,
            phaseTitle: typeof w.phaseTitle === 'string' ? w.phaseTitle : null,
            sessions: (Array.isArray(w.sessions) ? w.sessions : []).map((s) => ({
              day: s.day,
              sessionTag: s.sessionTag,
              character: s.character,
              exercises: (Array.isArray(s.exercises) ? s.exercises : []).map((e) => [e.id, e.sets, e.reps, e.weight]),
            })),
          });
          if (fp !== expectedList[i]) return false;
        }
        return true;
      } catch {
        return false;
      }
    },
    expected,
    { timeout: timeoutMs },
  );
}

/** Открыта ли неделя с данным номером (по aria-label кнопки phase-title-open открытой недели). */
async function openWeekNumber(page) {
  const btn = page.locator('[data-ss="phase-title-open"]').first();
  if ((await btn.count()) === 0) return null;
  const aria = (await btn.getAttribute('aria-label')) || '';
  const m = aria.match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
}

/**
 * Дождаться, пока открытая неделя станет targetWeek (тот же DOM-маркер, что openWeekNumber:
 * aria-label кнопки phase-title-open открытой недели заканчивается на номер недели).
 * true — дождались, false — таймаут (решение о повторе/ошибке принимает ensureWeekOpen).
 */
async function waitForWeekOpen(page, targetWeek, timeoutMs = 8000) {
  try {
    await page.waitForFunction(
      (week) => {
        const btn = document.querySelector('[data-ss="phase-title-open"]');
        if (!btn) return false;
        const aria = btn.getAttribute('aria-label') || '';
        const m = aria.match(/(\d+)\s*$/);
        return !!m && Number(m[1]) === week;
      },
      targetWeek,
      { timeout: timeoutMs },
    );
    return true;
  } catch {
    return false;
  }
}

/** Раскрыть неделю по индексу в weeksData (onToggleWeek: одновременно открыта только одна неделя). */
async function ensureWeekOpen(page, index) {
  const plan = await readStoredPlan(page);
  if (!plan || !Array.isArray(plan.weeksData) || !plan.weeksData[index]) {
    throw new Error(`ensureWeekOpen: неделя с индексом ${index} не найдена в сохранённом плане`);
  }
  const targetWeek = Number(plan.weeksData[index].week);
  if ((await openWeekNumber(page)) === targetWeek) return targetWeek;
  const header = page.locator('[data-ss="week"] > button').nth(index).first();
  await header.waitFor({ state: 'visible', timeout: 30000 });
  await header.click();
  // Ждём фактического открытия targetWeek (waitForFunction, не фиксированную паузу):
  // иначе на медленном CI повторный клик мог прийти по уже открытой неделе и закрыть её.
  if (!(await waitForWeekOpen(page, targetWeek, 8000))) {
    // Неделя уже открыта (просто не успели увидеть в окне ожидания)? Второй клик не делаем.
    if ((await openWeekNumber(page)) !== targetWeek) {
      // Одна повторная попытка клика с тем же ожиданием; затем — явная ошибка.
      await header.click();
      await waitForWeekOpen(page, targetWeek, 8000);
    }
  }
  const openWeek = await openWeekNumber(page);
  if (openWeek !== targetWeek) {
    throw new Error(`ensureWeekOpen: не удалось открыть неделю ${targetWeek} (открыта ${openWeek})`);
  }
  return targetWeek;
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
      // Волна 21 (T-2/F-14): перестановка недель/дней и название блока недели в открытой неделе.
      '[data-ss="move-week-up"]',
      '[data-ss="move-week-down"]',
      '[data-ss="move-day-up"]',
      '[data-ss="move-day-down"]',
      '[data-ss="phase-title-open"]',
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
    // который скрыт overflow:hidden у main). Критерий вынесен в assertNoMobileOverflow.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await assertNoMobileOverflow(page, 'план, закрытые панели');
    await page.setViewportSize({ width: 430, height: 932 });

    // === Волна 21c (F-14 + B-27): интеракции новых контролов (перестановка/undo, phaseTitle,
    // copy-exercise, 390px с открытыми панелями, импорт журнала). Всё — внутри шага «План» до
    // перехода на «Экспорт»/«Качество», чтобы не менять условия уже пройденных проверок. ===

    // F-14 (F-1): перестановка недели (move-week-down) + undo через plan-undo.
    {
      await ensureWeekOpen(page, 0);
      const beforePlan = await readStoredPlan(page);
      if (!beforePlan || !Array.isArray(beforePlan.weeksData) || beforePlan.weeksData.length < 2) {
        throw new Error('F-14 reorder: в плане меньше 2 недель');
      }
      const beforeWeeks = beforePlan.weeksData;
      const beforeFps = beforeWeeks.map((w) => weekFingerprint(w));
      const sortedNumbers = beforeWeeks.map((w) => Number(w.week)).sort((a, b) => a - b);
      // moveWeekInPlan: контент недель 0 и 1 меняется местами, номера недель по позициям остаются
      // прежним отсортированным набором (для 1..N — 1..N).
      const expectedAfterMove = beforeFps.slice();
      expectedAfterMove[0] = weekFingerprint(beforeWeeks[1], sortedNumbers[0]);
      expectedAfterMove[1] = weekFingerprint(beforeWeeks[0], sortedNumbers[1]);

      const moveUp = page.locator('[data-ss="move-week-up"]').first();
      const moveDown = page.locator('[data-ss="move-week-down"]').first();
      await moveUp.waitFor({ state: 'visible', timeout: 30000 });
      await moveDown.waitFor({ state: 'visible', timeout: 30000 });
      if (!(await moveUp.isDisabled())) {
        throw new Error('F-14 reorder: move-week-up у первой недели должна быть disabled');
      }
      if (await moveDown.isDisabled()) {
        throw new Error('F-14 reorder: move-week-down у первой недели должна быть enabled');
      }
      await moveDown.click();
      await waitPlanWeeksFingerprints(page, expectedAfterMove);
      const afterMovePlan = await readStoredPlan(page);
      if (
        afterMovePlan.weeksData[0].week !== sortedNumbers[0] ||
        afterMovePlan.weeksData[1].week !== sortedNumbers[1]
      ) {
        throw new Error(
          `F-14 reorder: номера недель после переноса не 1..N: ${afterMovePlan.weeksData
            .map((w) => w.week)
            .slice(0, 3)
            .join(',')}`,
        );
      }
      // UI не упал: неделя осталась отрисована, карточка плана на месте.
      await requireSelector(page, '[data-ss="week"]', 'attached');

      const undoBtn = page.locator('[data-ss="plan-undo"]').first();
      await undoBtn.waitFor({ state: 'visible', timeout: 30000 });
      await page.waitForFunction(() => {
        const b = document.querySelector('[data-ss="plan-undo"]');
        return !!b && !b.disabled;
      });
      await undoBtn.click();
      await waitPlanWeeksFingerprints(page, beforeFps);
      await page.waitForFunction(
        () => {
          const b = document.querySelector('[data-ss="plan-undo"]');
          return !!b && b.disabled;
        },
        null,
        { timeout: 10000 },
      );
    }

    // F-8: пользовательское название блока недели (phase-title-*): сохранить → показать → очистить.
    {
      const targetWeek = await ensureWeekOpen(page, 0);
      const title = 'E2E блок';
      const phaseOpen = page.locator('[data-ss="phase-title-open"]').first();
      await phaseOpen.waitFor({ state: 'visible', timeout: 30000 });
      await phaseOpen.click();
      const phaseInput = page.locator('[data-ss="phase-title-input"]').first();
      await phaseInput.waitFor({ state: 'visible', timeout: 15000 });
      await phaseInput.fill(title);
      await page.locator('[data-ss="phase-title-save"]').first().click();
      await page.waitForFunction(
        ({ week, text }) => {
          try {
            const p = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || 'null');
            const w = p && Array.isArray(p.weeksData) ? p.weeksData.find((x) => Number(x.week) === week) : null;
            return !!w && w.phaseTitle === text;
          } catch {
            return false;
          }
        },
        { week: targetWeek, text: title },
      );
      const phaseTitleEl = page.locator('[data-ss="week-phase-title"]').first();
      await phaseTitleEl.waitFor({ state: 'visible', timeout: 15000 });
      const phaseTitleText = ((await phaseTitleEl.textContent()) || '').trim();
      if (phaseTitleText !== title) {
        throw new Error(`F-8 phaseTitle: в DOM «${phaseTitleText}» вместо «${title}»`);
      }
      // Редактор закрылся после сохранения.
      await page.locator('[data-ss="phase-title-editor"]').first().waitFor({ state: 'detached', timeout: 15000 });
      // Очистка: открыть редактор → «Очистить» → поле снято из плана и из DOM.
      await page.locator('[data-ss="phase-title-open"]').first().click();
      await page.locator('[data-ss="phase-title-input"]').first().waitFor({ state: 'visible', timeout: 15000 });
      await page.locator('[data-ss="phase-title-clear"]').first().click();
      await page.waitForFunction((week) => {
        try {
          const p = JSON.parse(localStorage.getItem('he_strength_sport_plan_v1') || 'null');
          const w = p && Array.isArray(p.weeksData) ? p.weeksData.find((x) => Number(x.week) === week) : null;
          return !!w && (w.phaseTitle === undefined || w.phaseTitle === null || w.phaseTitle === '');
        } catch {
          return false;
        }
      }, targetWeek);
      await page.waitForFunction(() => document.querySelectorAll('[data-ss="week-phase-title"]').length === 0);
      await page.locator('[data-ss="phase-title-editor"]').first().waitFor({ state: 'detached', timeout: 15000 });
    }

    // F-12 / B-17: панель copy-exercise — фильтр (пусто/сброс), выбор источника из другой сессии,
    // закрытие без копирования (план не меняется).
    {
      const copyBtn = page.locator('[data-ss="copy-exercise"]').first();
      await copyBtn.waitFor({ state: 'visible', timeout: 30000 });
      await copyBtn.click();
      const copyPanel = page.locator('[data-ss="copy-exercise-panel"]').first();
      await copyPanel.waitFor({ state: 'visible', timeout: 15000 });
      await copyPanel.locator('[data-ss="copy-exercise-target"]').first().waitFor({ state: 'visible', timeout: 15000 });
      const copyFilter = copyPanel.locator('[data-ss="copy-exercise-filter"]').first();
      await copyFilter.waitFor({ state: 'visible', timeout: 15000 });
      await copyFilter.fill('zzzz');
      await copyPanel.locator('[data-ss="copy-exercise-empty"]').first().waitFor({ state: 'visible', timeout: 15000 });
      await copyFilter.fill('');
      await copyPanel.locator('[data-ss="copy-exercise-target"]').first().waitFor({ state: 'visible', timeout: 15000 });
      if ((await copyPanel.locator('[data-ss="copy-exercise-week"]').count()) < 1) {
        throw new Error('B-17 copy-exercise: после сброса фильтра нет заголовков недель copy-exercise-week');
      }
      await copyPanel.locator('[data-ss="copy-exercise-source-open"]').first().click();
      await copyPanel
        .locator('[data-ss="copy-exercise-source-session"]')
        .first()
        .waitFor({ state: 'visible', timeout: 15000 });
      await copyPanel.locator('[data-ss="copy-exercise-close"]').first().click();
      await copyPanel.waitFor({ state: 'detached', timeout: 15000 });
    }

    // B-27: 390px с ОТКРЫТЫМИ панелями (add-exercise, copy-exercise + источник, импорт журнала,
    // редактор phase-title) — без горизонтального переполнения и падений.
    {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      await ensureWeekOpen(page, 0);

      // 1) Панель «＋ Упражнение».
      await page.locator('[data-ss="add-exercise"]').first().click();
      const addPanel = page.locator('[data-ss="add-exercise-panel"]').first();
      await addPanel.waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(200);
      await assertNoMobileOverflow(page, 'add-exercise-panel');
      await addPanel.locator('[data-ss="add-exercise-close"]').first().click();
      await addPanel.waitFor({ state: 'detached', timeout: 15000 });

      // 2) Панель copy-exercise (список целей) и режим выбора источника (список сессий).
      await page.locator('[data-ss="copy-exercise"]').first().click();
      const copyPanel = page.locator('[data-ss="copy-exercise-panel"]').first();
      await copyPanel.waitFor({ state: 'visible', timeout: 15000 });
      await copyPanel.locator('[data-ss="copy-exercise-target"]').first().waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(200);
      await assertNoMobileOverflow(page, 'copy-exercise-panel');
      await copyPanel.locator('[data-ss="copy-exercise-source-open"]').first().click();
      await copyPanel
        .locator('[data-ss="copy-exercise-source-session"]')
        .first()
        .waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(200);
      await assertNoMobileOverflow(page, 'copy-exercise-panel (источник)');
      await copyPanel.locator('[data-ss="copy-exercise-close"]').first().click();
      await copyPanel.waitFor({ state: 'detached', timeout: 15000 });

      // 3) Панель импорта истории в log-progress (карточка уже раскрыта выше; lazyBody).
      const logRoot390 = page.locator('[data-ss="log-progress"]').first();
      if ((await logRoot390.locator('[data-ss="log-progress-import-open"]').count()) === 0) {
        await logRoot390.locator('.ss-sec-head').first().click();
      }
      const importOpenBtn = logRoot390.locator('[data-ss="log-progress-import-open"]').first();
      await importOpenBtn.waitFor({ state: 'visible', timeout: 15000 });
      await importOpenBtn.click();
      const importPanel = logRoot390.locator('[data-ss="log-progress-import-panel"]').first();
      await importPanel.waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(200);
      await assertNoMobileOverflow(page, 'log-progress-import-panel');
      await logRoot390.locator('[data-ss="log-progress-import-cancel"]').first().click();
      await importPanel.waitFor({ state: 'detached', timeout: 15000 });

      // 4) Inline-редактор названия блока недели.
      await page.locator('[data-ss="phase-title-open"]').first().click();
      const phaseEditor = page.locator('[data-ss="phase-title-editor"]').first();
      await phaseEditor.waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(200);
      await assertNoMobileOverflow(page, 'phase-title-editor');
      await phaseEditor.locator('[data-ss="phase-title-cancel"]').first().click();
      await phaseEditor.waitFor({ state: 'detached', timeout: 15000 });

      await page.setViewportSize({ width: 430, height: 932 });
      await page.waitForTimeout(300);
    }

    // F-14 (F-4): импорт JSON-журнала через UI в самом конце шага «План» (после всех проверок
    // пустого журнала) — проверяет запись в localStorage, статус «Импортировано» и интеграцию
    // W20 (событие he-ss-session-log-updated → PlanView перечитывает журнал → кнопки CSV/печать
    // становятся enabled, пустое состояние исчезает).
    {
      const logRootImport = page.locator('[data-ss="log-progress"]').first();
      if ((await logRootImport.locator('[data-ss="log-progress-import-open"]').count()) === 0) {
        await logRootImport.locator('.ss-sec-head').first().click();
      }
      const storedBefore = await page.evaluate(() => {
        try {
          const raw = localStorage.getItem('he_ss_session_log_v1');
          const arr = raw ? JSON.parse(raw) : [];
          return Array.isArray(arr) ? arr.length : -1;
        } catch {
          return -1;
        }
      });
      if (storedBefore !== 0) {
        throw new Error(`Log Progress import: журнал до импорта не пуст (${storedBefore})`);
      }
      const planForLog = await readStoredPlan(page);
      if (!planForLog || !planForLog.id) throw new Error('Log Progress import: у плана нет id');
      const wk1 = planForLog.weeksData[0];
      const sess1 = wk1 && wk1.sessions && wk1.sessions[0];
      const ex1 = sess1 && sess1.exercises && sess1.exercises[0];
      if (!wk1 || !sess1 || !ex1) throw new Error('Log Progress import: в плане нет недели/дня/упражнения');
      const ws1 = (Array.isArray(ex1.workSets) && ex1.workSets[0]) || {};
      const weightNum = Number(ws1.weight);
      const weightKg = Number.isFinite(weightNum) && weightNum >= 0 ? weightNum : Math.max(0, Number(ex1.weight) || 0);
      const repsNumRaw = Number(ws1.reps);
      const repsNum = Number.isFinite(repsNumRaw) && repsNumRaw >= 0 && Number.isInteger(repsNumRaw) ? repsNumRaw : 5;
      const logEntry = {
        planId: String(planForLog.id),
        date: '2026-01-01',
        week: Number(wk1.week),
        day: Number(sess1.day),
        sessionTag: String(sess1.sessionTag || ''),
        exerciseId: String(ex1.id),
        exerciseName: String(ex1.name || ex1.id),
        setIndex: 0,
        targetWeightKg: weightKg,
        targetReps: repsNum,
        actualWeightKg: weightKg,
        actualReps: repsNum,
        missedReps: 0,
        made: true,
        ts: 1700000000000,
      };
      const payload = {
        version: 1,
        kind: 'he_ss_session_log_backup',
        exportedCount: 1,
        logs: [logEntry],
      };
      // До импорта кнопки экспорта «план vs факт» честно disabled (пустой журнал).
      for (const expSel of ['[data-ss="log-progress-csv"]', '[data-ss="log-progress-print"]']) {
        const expBtn = logRootImport.locator(expSel).first();
        await expBtn.waitFor({ state: 'attached', timeout: 15000 });
        if (!(await expBtn.isDisabled())) {
          throw new Error(`Log Progress import: ${expSel} должна быть disabled до импорта`);
        }
      }
      await logRootImport.locator('[data-ss="log-progress-import-open"]').first().click();
      const importText = logRootImport.locator('[data-ss="log-progress-import-text"]').first();
      await importText.waitFor({ state: 'visible', timeout: 15000 });
      await importText.fill(JSON.stringify(payload));
      await logRootImport.locator('[data-ss="log-progress-import-apply"]').first().click();
      const historyStatus = logRootImport.locator('[data-ss="log-progress-history-status"]').first();
      await historyStatus.waitFor({ state: 'visible', timeout: 15000 });
      const historyStatusText = ((await historyStatus.textContent()) || '').trim();
      if (!historyStatusText.includes('Импортировано')) {
        throw new Error(`Log Progress import: статус без «Импортировано»: «${historyStatusText.slice(0, 160)}»`);
      }
      const historyOk = await historyStatus.getAttribute('data-history-ok');
      if (historyOk !== 'ok') {
        throw new Error(`Log Progress import: data-history-ok=${historyOk} (ожидалось ok)`);
      }
      const storedAfter = await page.evaluate(() => {
        try {
          const arr = JSON.parse(localStorage.getItem('he_ss_session_log_v1') || '[]');
          return Array.isArray(arr) ? arr : [];
        } catch {
          return [];
        }
      });
      if (
        !storedAfter.some(
          (l) => l && String(l.exerciseId) === String(logEntry.exerciseId) && Number(l.week) === logEntry.week,
        )
      ) {
        throw new Error('Log Progress import: запись не попала в localStorage he_ss_session_log_v1');
      }
      // W20-интеграция: событие he-ss-session-log-updated → PlanView перечитывает журнал →
      // отчёт не пуст, CSV/печать и экспорт истории становятся enabled.
      await page.waitForFunction(
        () => {
          const card = document.querySelector('[data-ss="log-progress"]');
          if (!card) return false;
          const csv = card.querySelector('[data-ss="log-progress-csv"]');
          const pr = card.querySelector('[data-ss="log-progress-print"]');
          const empty = card.querySelector('[data-ss="log-progress-empty"]');
          return !!csv && !!pr && !csv.disabled && !pr.disabled && !empty;
        },
        null,
        { timeout: 15000 },
      );
      await page.waitForFunction(
        () => {
          const card = document.querySelector('[data-ss="log-progress"]');
          if (!card) return false;
          const hCsv = card.querySelector('[data-ss="log-progress-history-csv"]');
          const hJson = card.querySelector('[data-ss="log-progress-history-json"]');
          return !!hCsv && !!hJson && !hCsv.disabled && !hJson.disabled;
        },
        null,
        { timeout: 15000 },
      );
      await requireSelector(page, '[data-ss="log-progress-total"]', 'attached');
    }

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
