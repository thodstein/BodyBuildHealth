'use strict';

/**
 * windows-shell.cjs — интеграция Windows-версии с оболочкой ОС (desktop/main.cjs).
 *
 * Чистый CommonJS без внешних зависимостей: цветовая палитра кнопок окна
 * (`titleBarOverlay` Electron), список задач Jump List (панель задач Windows,
 * `app.setUserTasks`), кнопки панели задач Windows (thumbar, ≤ 4 кнопки,
 * `win.setThumbarButtons`), overlay-значок на кнопке панели задач
 * (`win.setOverlayIcon`: «обновление готово» / «ошибка обновления») и прогресс
 * обновления на кнопке панели задач (`win.setProgressBar`). Ошибки оболочки не
 * выбрасываются наружу: функции применения возвращают boolean и молча
 * деградируют на других платформах.
 *
 * Цели Jump List сверены с `desktop/deep-links.cjs` (ALLOWED_TARGETS) и
 * `src/core/desktop-deep-link-target.ts`: формат `healthengine://open?target=…`
 * поддерживают `training`, `nutrition_add` (открывает «Питание» → «Добавить
 * еду»), `labs` (дневник анализов) и `notes`.
 *
 * Цели thumbar-кнопок (`training_run`, `nutrition_add`, `quick`, `notes`) —
 * тоже из `ALLOWED_TARGETS` `desktop/deep-links.cjs`: main-процесс передаёт их
 * в `onClick(target)` и навигирует renderer по маршруту (как deep link).
 */

const TITLEBAR_HEIGHT = 48;

const TITLEBAR_COLORS = Object.freeze({
  dark: Object.freeze({ color: '#080d16', symbolColor: '#e8eff8' }),
  light: Object.freeze({ color: '#f3f5f8', symbolColor: '#1b2430' }),
});

// Поля объекта Task для Electron `app.setUserTasks`: program/arguments/iconPath/
// iconIndex/title/description. Цели arguments — см. комментарий в шапке файла.
const JUMP_LIST_ENTRIES = Object.freeze([
  Object.freeze({
    title: 'Тренировка',
    description: 'Открыть тренировки',
    arguments: 'healthengine://open?target=training',
  }),
  Object.freeze({
    title: 'Записать приём пищи',
    description: 'Открыть дневник питания',
    arguments: 'healthengine://open?target=nutrition_add',
  }),
  Object.freeze({
    title: 'Анализы',
    description: 'Открыть дневник анализов',
    arguments: 'healthengine://open?target=labs',
  }),
  Object.freeze({
    title: 'Заметки',
    description: 'Открыть заметки',
    arguments: 'healthengine://open?target=notes',
  }),
]);

// Кнопки панели задач Windows (thumbar, `win.setThumbarButtons`): не больше 4.
// `target` — цель навигации renderer'а (`ALLOWED_TARGETS` в deep-links.cjs);
// иконку и обработчик клика задаёт вызывающая сторона (`buildThumbarButtons`).
const THUMBAR_ENTRIES = Object.freeze([
  Object.freeze({
    id: 'workout',
    target: 'training_run',
    tooltipRu: 'Новая тренировка',
    tooltipEn: 'New workout',
  }),
  Object.freeze({
    id: 'meal',
    target: 'nutrition_add',
    tooltipRu: 'Записать приём пищи',
    tooltipEn: 'Log a meal',
  }),
  Object.freeze({
    id: 'quick',
    target: 'quick',
    tooltipRu: 'Быстрый ввод',
    tooltipEn: 'Quick capture',
  }),
  Object.freeze({
    id: 'notes',
    target: 'notes',
    tooltipRu: 'Заметки',
    tooltipEn: 'Notes',
  }),
]);

// Подписи overlay-значка на кнопке панели задач (`win.setOverlayIcon`).
// Используются только «обновление готово» и «ошибка обновления»; блокировка
// (lock) имеет собственный экран блокировки и overlay не показывает.
const OVERLAY_DESCRIPTIONS = Object.freeze({
  'update-error': Object.freeze({ ru: 'Ошибка обновления', en: 'Update error' }),
  'update-ready': Object.freeze({ ru: 'Обновление готово', en: 'Update ready' }),
});

function normalizeLocale(locale) {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('en') ? 'en' : 'ru';
}

/**
 * Палитра `titleBarOverlay` для темы окна. Светлая — только при `theme === 'light'`;
 * тёмная/неизвестная/пустая тема дают тёмную палитру (та же, что фон окна `#080d16`).
 */
function titleBarOverlayForTheme(theme) {
  const palette = theme === 'light' ? TITLEBAR_COLORS.light : TITLEBAR_COLORS.dark;
  return { color: palette.color, symbolColor: palette.symbolColor, height: TITLEBAR_HEIGHT };
}

// Фон окна Electron (`win.setBackgroundColor`) под тему приложения: совпадает
// с цветом полосы titleBarOverlay, чтобы при ресайзе/загрузке не мигал чужой фон.
const WINDOW_BACKGROUNDS = Object.freeze({
  dark: '#080d16',
  light: '#f3f5f8',
  amoled: '#000000',
});

/** Цвет фона окна для темы приложения ('amoled' — чёрный, неизвестная — тёмная). */
function windowBackgroundForTheme(theme) {
  const key = typeof theme === 'string' ? theme.toLowerCase() : '';
  return WINDOW_BACKGROUNDS[key] || WINDOW_BACKGROUNDS.dark;
}

/**
 * Тема окна для системного режима (D-20): только при mode === 'system'
 * возвращает 'dark'/'light' по nativeTheme.shouldUseDarkColors; иначе null
 * (ручной выбор темы main-процесс не переопределяет).
 */
function resolveSystemWindowTheme(mode, shouldUseDarkColors) {
  if (mode !== 'system') return null;
  return shouldUseDarkColors === false ? 'light' : 'dark';
}

/** Живое (не уничтоженное) окно Electron или duck-typed объект в тестах. */
function isWindowAlive(win) {
  if (!win || typeof win !== 'object') return false;
  try {
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false;
  } catch {
    return false;
  }
  return true;
}

/**
 * Реестр окон для рассылки событий (D-13): главное окно + все вторичные
 * (`contentWindows`), без дублей и уничтоженных окон.
 */
function liveWindows(primary, secondary) {
  const out = [];
  const seen = new Set();
  const add = (win) => {
    if (!isWindowAlive(win) || seen.has(win)) return;
    seen.add(win);
    out.push(win);
  };
  add(primary);
  if (secondary && typeof secondary[Symbol.iterator] === 'function') {
    for (const win of secondary) add(win);
  } else if (Array.isArray(secondary)) {
    for (const win of secondary) add(win);
  }
  return out;
}

/** Отправить событие в одно окно; true — сообщение реально отправлено. */
function sendToWindow(win, channel, payload) {
  if (!isWindowAlive(win) || typeof channel !== 'string' || !channel) return false;
  try {
    const wc = win.webContents;
    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return false;
    if (typeof wc.send !== 'function') return false;
    wc.send(channel, payload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Рассылка события во все окна приложения (main + вторичные). Возвращает
 * число окон, куда сообщение доставлено; ошибки отдельных окон не прерывают
 * рассылку (D-13: lock/visibility/update/desktop-command).
 */
function broadcastToWindows(primary, secondary, channel, payload) {
  let sent = 0;
  for (const win of liveWindows(primary, secondary)) {
    if (sendToWindow(win, channel, payload)) sent += 1;
  }
  return sent;
}

/**
 * 4 задачи Jump List для `app.setUserTasks`. `program`/`iconPath` по умолчанию —
 * текущий исполняемый файл (`process.execPath`); пути можно переопределить.
 */
function buildJumpListTasks(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const execPath = typeof opts.execPath === 'string' && opts.execPath.trim() ? opts.execPath : process.execPath;
  const iconPath = typeof opts.iconPath === 'string' && opts.iconPath.trim() ? opts.iconPath : process.execPath;
  return JUMP_LIST_ENTRIES.map((entry) => ({
    program: execPath,
    arguments: entry.arguments,
    iconPath,
    iconIndex: 0,
    title: entry.title,
    description: entry.description,
  }));
}

/**
 * Применяет Jump List в Windows. Возвращает true только при успешной записи
 * задач; на не-win32, без `app.setUserTasks` и при ошибке — false.
 */
function applyJumpList(app, options = {}) {
  try {
    if (process.platform !== 'win32') return false;
    if (!app || typeof app.setUserTasks !== 'function') return false;
    return Boolean(app.setUserTasks(buildJumpListTasks(options)));
  } catch {
    return false;
  }
}

/**
 * 4 записи thumbar-кнопок с подсказками по локали (`'ru'` по умолчанию,
 * `'en'` — английские; `'en-US'` и т.п. тоже дают английский). Возвращает
 * новые объекты `{ id, target, tooltip }`.
 */
function buildThumbarEntries(locale) {
  const lang = normalizeLocale(locale);
  return THUMBAR_ENTRIES.map((entry) => ({
    id: entry.id,
    target: entry.target,
    tooltip: lang === 'en' ? entry.tooltipEn : entry.tooltipRu,
  }));
}

/**
 * Массив ThumbarButton для `win.setThumbarButtons` (≤ 4 кнопки). Windows
 * требует иконку у каждой кнопки, поэтому без `options.icon` возвращается
 * пустой массив. `onClick(target)` вызывается с целью записи; исключение
 * обработчика не должно ронять main-процесс.
 */
function buildThumbarButtons(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  if (!opts.icon) return [];
  return buildThumbarEntries(opts.locale).map((entry) => ({
    tooltip: entry.tooltip,
    icon: opts.icon,
    click: () => {
      try {
        if (typeof opts.onClick === 'function') opts.onClick(entry.target);
      } catch {
        // клик с панели задач не должен выбрасывать исключение в main-процесс
      }
    },
  }));
}

/**
 * Применяет thumbar-кнопки к окну (`win.setThumbarButtons`). Только Windows:
 * платформа берётся из `options.platform` (для тестов) или `process.platform`.
 * true — кнопки приняты окном; не-win32, нет API, разрушенное окно или
 * исключение → false.
 */
function applyThumbarButtons(win, options = {}) {
  try {
    const opts = options && typeof options === 'object' ? options : {};
    const platform = typeof opts.platform === 'string' && opts.platform ? opts.platform : process.platform;
    if (platform !== 'win32') return false;
    if (!win || typeof win.setThumbarButtons !== 'function') return false;
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false;
    return Boolean(win.setThumbarButtons(buildThumbarButtons(opts)));
  } catch {
    return false;
  }
}

/**
 * Описание overlay-значка по состоянию приложения. Приоритет:
 * `updateError` > `updateReady`; `lock` игнорируется (у блокировки свой экран).
 * Локаль — второй аргумент или `state.locale` (`'ru'` по умолчанию, `'en'` —
 * английский). Нет активного состояния → `{ key: null, description: '' }`.
 */
function overlayDescriptorForState(state, locale) {
  const s = state && typeof state === 'object' ? state : {};
  const lang = normalizeLocale(locale !== undefined ? locale : s.locale);
  if (s.updateError) return { key: 'update-error', description: OVERLAY_DESCRIPTIONS['update-error'][lang] };
  if (s.updateReady) return { key: 'update-ready', description: OVERLAY_DESCRIPTIONS['update-ready'][lang] };
  return { key: null, description: '' };
}

/**
 * Применяет overlay-значок к кнопке панели задач (`win.setOverlayIcon`).
 * Нет активного состояния → снимает значок (`setOverlayIcon(null, '')`).
 * `icons` — карта `{ 'update-ready'?: NativeImage, 'update-error'?: NativeImage }`;
 * отсутствующая иконка передаётся как null, описание остаётся. Разрушенное
 * окно, отсутствие API или исключение → false.
 */
function applyOverlayIcon(win, state, icons = {}) {
  if (!win) return false;
  try {
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false;
    if (typeof win.setOverlayIcon !== 'function') return false;
    const descriptor = overlayDescriptorForState(state);
    if (descriptor.key === null) {
      win.setOverlayIcon(null, '');
      return true;
    }
    const map = icons && typeof icons === 'object' ? icons : {};
    win.setOverlayIcon(map[descriptor.key] || null, descriptor.description);
    return true;
  } catch {
    return false;
  }
}

function clampUnit(value) {
  return Math.min(1, Math.max(0, value));
}

/**
 * Прогресс обновления для панели задач по статусу main.cjs.
 *
 * `status.phase` принимает значения updater.cjs PUBLIC_PHASES: idle, checking,
 * up-to-date, available, downloading, verifying, ready, installing, error
 * (отдельной фазы `not-available` нет — «обновлений нет» это `up-to-date`).
 * `status.percent` — доля 0..1 (updater.publicStatus и onProgress в main.cjs
 * уже ограничивают её диапазоном 0..1), поэтому значение передаётся в
 * `setProgressBar` как есть, с защитным клампом.
 *
 * null — прогресс не показывать (снять панель, `setProgressBar(-1)`).
 */
function taskbarProgressForUpdate(status) {
  if (!status || typeof status !== 'object') return null;
  const phase = typeof status.phase === 'string' ? status.phase : '';
  if (phase === 'downloading') {
    if (!Number.isFinite(status.percent)) return { value: 2, mode: 'indeterminate' };
    return { value: clampUnit(status.percent), mode: 'normal' };
  }
  if (phase === 'verifying' || phase === 'installing') return { value: 1, mode: 'normal' };
  if (phase === 'ready') return { value: 1, mode: 'paused' };
  if (phase === 'error') return { value: 1, mode: 'error' };
  return null;
}

/**
 * Применяет прогресс обновления к окну (`win.setProgressBar`). Разрушенное или
 * отсутствующее окно, а также ошибка вызова → false. Опции режима передаются
 * только когда режим задан и не равен 'normal' (Electron принимает `mode` в
 * объекте опций); для `normal` второй аргумент — undefined.
 */
function applyTaskbarProgress(win, status) {
  if (!win) return false;
  try {
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false;
    const progress = taskbarProgressForUpdate(status);
    if (progress === null) {
      win.setProgressBar(-1);
      return true;
    }
    const options = progress.mode && progress.mode !== 'normal' ? { mode: progress.mode } : undefined;
    win.setProgressBar(progress.value, options);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  TITLEBAR_HEIGHT,
  titleBarOverlayForTheme,
  windowBackgroundForTheme,
  resolveSystemWindowTheme,
  isWindowAlive,
  liveWindows,
  sendToWindow,
  broadcastToWindows,
  buildJumpListTasks,
  applyJumpList,
  buildThumbarEntries,
  buildThumbarButtons,
  applyThumbarButtons,
  overlayDescriptorForState,
  applyOverlayIcon,
  taskbarProgressForUpdate,
  applyTaskbarProgress,
};
