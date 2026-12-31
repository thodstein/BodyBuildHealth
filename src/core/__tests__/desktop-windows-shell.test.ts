/**
 * desktop-windows-shell.test.ts — интеграция Windows-версии с оболочкой ОС
 * (desktop/windows-shell.cjs): палитра titleBarOverlay, Jump List задачи
 * (`app.setUserTasks`), thumbar-кнопки панели задач (`win.setThumbarButtons`),
 * overlay-значок (`win.setOverlayIcon`) и прогресс обновления на кнопке панели
 * задач (`win.setProgressBar`). Аргументы Jump List и цели thumbar проверяются
 * реальным парсером/allowlist `desktop/deep-links.cjs`, а проценты — в
 * фактической шкале статуса updater (доля 0..1, а не 0..100).
 */
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

interface TitleBarOverlay {
  color: string;
  symbolColor: string;
  height: number;
}

interface JumpListTask {
  program: string;
  arguments: string;
  iconPath: string;
  iconIndex: number;
  title: string;
  description: string;
}

interface TaskbarProgress {
  value: number;
  mode?: 'normal' | 'indeterminate' | 'error' | 'paused';
}

interface ThumbarEntry {
  id: string;
  target: string;
  tooltip: string;
}

interface ThumbarButton {
  tooltip: string;
  icon: unknown;
  click: () => void;
}

interface ThumbarOptions {
  locale?: unknown;
  icon?: unknown;
  onClick?: (target: string) => void;
  platform?: string;
}

interface OverlayDescriptor {
  key: 'update-error' | 'update-ready' | null;
  description: string;
}

interface WindowsShellModule {
  TITLEBAR_HEIGHT: number;
  titleBarOverlayForTheme: (theme?: unknown) => TitleBarOverlay;
  buildJumpListTasks: (options?: { execPath?: string; iconPath?: string }) => JumpListTask[];
  applyJumpList: (app: unknown, options?: { execPath?: string; iconPath?: string }) => boolean;
  buildThumbarEntries: (locale?: unknown) => ThumbarEntry[];
  buildThumbarButtons: (options?: ThumbarOptions) => ThumbarButton[];
  applyThumbarButtons: (win: unknown, options?: ThumbarOptions) => boolean;
  overlayDescriptorForState: (state?: unknown, locale?: unknown) => OverlayDescriptor;
  applyOverlayIcon: (win: unknown, state?: unknown, icons?: Record<string, unknown>) => boolean;
  taskbarProgressForUpdate: (status?: unknown) => TaskbarProgress | null;
  applyTaskbarProgress: (win: unknown, status?: unknown) => boolean;
}

interface DeepLinksModule {
  ALLOWED_TARGETS: string[];
  parseDeepLinkUrl: (rawUrl: unknown) => { target: string } | null;
}

const shell = require('../../../desktop/windows-shell.cjs') as WindowsShellModule;
const deepLinks = require('../../../desktop/deep-links.cjs') as DeepLinksModule;

const {
  TITLEBAR_HEIGHT,
  titleBarOverlayForTheme,
  buildJumpListTasks,
  applyJumpList,
  buildThumbarEntries,
  buildThumbarButtons,
  applyThumbarButtons,
  overlayDescriptorForState,
  applyOverlayIcon,
  taskbarProgressForUpdate,
  applyTaskbarProgress,
} = shell;

const THUMBAR_TARGETS = ['training_run', 'nutrition_add', 'quick', 'notes'];

const DARK_OVERLAY: TitleBarOverlay = { color: '#080d16', symbolColor: '#e8eff8', height: 48 };
const LIGHT_OVERLAY: TitleBarOverlay = { color: '#f3f5f8', symbolColor: '#1b2430', height: 48 };

const ORIGINAL_PLATFORM = process.platform;

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', {
    value: platform,
    configurable: true,
    enumerable: true,
    writable: false,
  });
}

afterEach(() => {
  Object.defineProperty(process, 'platform', {
    value: ORIGINAL_PLATFORM,
    configurable: true,
    enumerable: true,
    writable: false,
  });
});

describe('desktop windows-shell: константы и titleBarOverlayForTheme', () => {
  it('TITLEBAR_HEIGHT = 48', () => {
    expect(TITLEBAR_HEIGHT).toBe(48);
  });

  it('тёмная палитра по умолчанию: без темы, dark, пустая и неизвестная тема', () => {
    for (const theme of [undefined, null, '', 'dark', 'amoled', 'system', 'auto', 'unknown']) {
      expect(titleBarOverlayForTheme(theme), String(theme)).toEqual(DARK_OVERLAY);
    }
    expect(titleBarOverlayForTheme()).toEqual(DARK_OVERLAY);
  });

  it('светлая палитра только для theme === "light"', () => {
    expect(titleBarOverlayForTheme('light')).toEqual(LIGHT_OVERLAY);
  });

  it('возвращает новый объект — мутация результата не влияет на следующие вызовы', () => {
    const first = titleBarOverlayForTheme('light');
    first.color = '#000000';
    first.height = 10;
    expect(titleBarOverlayForTheme('light')).toEqual(LIGHT_OVERLAY);
    expect(titleBarOverlayForTheme('dark')).toEqual(DARK_OVERLAY);
  });
});

describe('desktop windows-shell: buildJumpListTasks', () => {
  it('ровно 4 задачи с русскими заголовками, описаниями и поддерживаемыми deep-link аргументами', () => {
    const tasks = buildJumpListTasks();
    expect(tasks).toHaveLength(4);
    expect(tasks.map((task) => task.title)).toEqual(['Тренировка', 'Записать приём пищи', 'Анализы', 'Заметки']);
    expect(tasks.map((task) => task.description)).toEqual([
      'Открыть тренировки',
      'Открыть дневник питания',
      'Открыть дневник анализов',
      'Открыть заметки',
    ]);
    expect(tasks.map((task) => task.arguments)).toEqual([
      'healthengine://open?target=training',
      'healthengine://open?target=nutrition_add',
      'healthengine://open?target=labs',
      'healthengine://open?target=notes',
    ]);
    for (const task of tasks) {
      expect(task.program).toBe(process.execPath);
      expect(task.iconPath).toBe(process.execPath);
      expect(task.iconIndex).toBe(0);
    }
  });

  it('каждый arguments разбирается реальным парсером deep-links.cjs в разрешённую цель', () => {
    const expectedTargets = ['training', 'nutrition_add', 'labs', 'notes'];
    const tasks = buildJumpListTasks();
    const parsedTargets = tasks.map((task) => deepLinks.parseDeepLinkUrl(task.arguments)?.target);
    expect(parsedTargets).toEqual(expectedTargets);
    for (const target of parsedTargets) {
      expect(target, String(target)).toBeDefined();
      expect(deepLinks.ALLOWED_TARGETS, String(target)).toContain(target);
    }
  });

  it('кастомные execPath и iconPath подставляются во все задачи', () => {
    const execPath = 'C:\\Program Files\\Health Engine\\Health Engine.exe';
    const iconPath = 'C:\\Program Files\\Health Engine\\resources\\app.ico';
    const tasks = buildJumpListTasks({ execPath, iconPath });
    expect(tasks).toHaveLength(4);
    for (const task of tasks) {
      expect(task.program).toBe(execPath);
      expect(task.iconPath).toBe(iconPath);
      expect(task.iconIndex).toBe(0);
    }
  });

  it('только execPath: program кастомный, iconPath по умолчанию — process.execPath', () => {
    const execPath = 'D:\\Apps\\Health Engine\\Health Engine.exe';
    const tasks = buildJumpListTasks({ execPath });
    for (const task of tasks) {
      expect(task.program).toBe(execPath);
      expect(task.iconPath).toBe(process.execPath);
    }
  });

  it('пустые/нестроковые пути откатываются к process.execPath', () => {
    for (const options of [
      { execPath: '', iconPath: '' },
      { execPath: '   ', iconPath: '   ' },
    ]) {
      for (const task of buildJumpListTasks(options)) {
        expect(task.program).toBe(process.execPath);
        expect(task.iconPath).toBe(process.execPath);
      }
    }
  });
});

describe('desktop windows-shell: applyJumpList', () => {
  beforeEach(() => {
    setPlatform('win32');
  });

  it('win32 + рабочий app.setUserTasks → true и задачи переданы', () => {
    const setUserTasks = vi.fn(() => true);
    const app = { setUserTasks };
    expect(applyJumpList(app)).toBe(true);
    expect(setUserTasks).toHaveBeenCalledTimes(1);
    expect(setUserTasks).toHaveBeenCalledWith(buildJumpListTasks());
  });

  it('кастомные execPath/iconPath пробрасываются в setUserTasks', () => {
    const setUserTasks = vi.fn(() => true);
    const options = {
      execPath: 'C:\\Apps\\Health Engine.exe',
      iconPath: 'C:\\Apps\\icon.ico',
    };
    expect(applyJumpList({ setUserTasks }, options)).toBe(true);
    expect(setUserTasks).toHaveBeenCalledWith(buildJumpListTasks(options));
  });

  it('setUserTasks вернул false → false', () => {
    const setUserTasks = vi.fn(() => false);
    expect(applyJumpList({ setUserTasks })).toBe(false);
  });

  it('setUserTasks бросил исключение → false, без выброса наружу', () => {
    const setUserTasks = vi.fn(() => {
      throw new Error('shell failed');
    });
    expect(applyJumpList({ setUserTasks })).toBe(false);
  });

  it('не-win32 (linux/darwin) → false и setUserTasks не вызывается', () => {
    for (const platform of ['linux', 'darwin'] as const) {
      setPlatform(platform);
      const setUserTasks = vi.fn(() => true);
      expect(applyJumpList({ setUserTasks }), platform).toBe(false);
      expect(setUserTasks).not.toHaveBeenCalled();
    }
  });

  it('нет app или app.setUserTasks → false', () => {
    for (const app of [undefined, null, {}, { setUserTasks: null }, { setUserTasks: 'yes' }]) {
      expect(applyJumpList(app), String(app)).toBe(false);
    }
  });
});

describe('desktop windows-shell: taskbarProgressForUpdate', () => {
  it('downloading: доля 0..1 в обычном режиме', () => {
    expect(taskbarProgressForUpdate({ phase: 'downloading', percent: 0 })).toEqual({ value: 0, mode: 'normal' });
    expect(taskbarProgressForUpdate({ phase: 'downloading', percent: 0.5 })).toEqual({ value: 0.5, mode: 'normal' });
    expect(taskbarProgressForUpdate({ phase: 'downloading', percent: 0.999 })).toEqual({
      value: 0.999,
      mode: 'normal',
    });
    expect(taskbarProgressForUpdate({ phase: 'downloading', percent: 1 })).toEqual({ value: 1, mode: 'normal' });
  });

  it('downloading: отрицательные и сверх 1 значения ограничиваются диапазоном 0..1', () => {
    for (const [percent, expected] of [
      [-1, 0],
      [-0.4, 0],
      [1.5, 1],
      [100, 1],
    ] as const) {
      expect(taskbarProgressForUpdate({ phase: 'downloading', percent })).toEqual({ value: expected, mode: 'normal' });
    }
  });

  it('downloading без конечного percent → бесконечный (indeterminate) прогресс', () => {
    for (const percent of [Number.NaN, Infinity, -Infinity, undefined, null, '0.5', {}, []]) {
      expect(taskbarProgressForUpdate({ phase: 'downloading', percent }), String(percent)).toEqual({
        value: 2,
        mode: 'indeterminate',
      });
    }
    expect(taskbarProgressForUpdate({ phase: 'downloading' })).toEqual({ value: 2, mode: 'indeterminate' });
  });

  it('verifying/installing → полная шкала normal', () => {
    expect(taskbarProgressForUpdate({ phase: 'verifying', percent: 1 })).toEqual({ value: 1, mode: 'normal' });
    expect(taskbarProgressForUpdate({ phase: 'installing' })).toEqual({ value: 1, mode: 'normal' });
  });

  it('ready → paused, error → error', () => {
    expect(taskbarProgressForUpdate({ phase: 'ready', percent: 1 })).toEqual({ value: 1, mode: 'paused' });
    expect(taskbarProgressForUpdate({ phase: 'error', percent: 0 })).toEqual({ value: 1, mode: 'error' });
  });

  it('idle/checking/available/up-to-date/неизвестные фазы → null', () => {
    for (const phase of [
      'idle',
      'checking',
      'available',
      'up-to-date',
      'not-available',
      'unknown',
      '',
      undefined,
      null,
      42,
    ]) {
      expect(taskbarProgressForUpdate({ phase, percent: 0.5 }), String(phase)).toBeNull();
    }
  });

  it('не объект/пустой статус → null, никогда не бросает', () => {
    for (const status of [undefined, null, 0, 42, 'downloading', true, []]) {
      expect(taskbarProgressForUpdate(status), String(status)).toBeNull();
    }
  });
});

describe('desktop windows-shell: applyTaskbarProgress', () => {
  function makeWin(options: { destroyed?: boolean } = {}) {
    const setProgressBar = vi.fn();
    const win = {
      isDestroyed: vi.fn(() => options.destroyed === true),
      setProgressBar,
    };
    return { win, setProgressBar };
  }

  it('downloading 0.5 → setProgressBar(0.5, undefined)', () => {
    const { win, setProgressBar } = makeWin();
    expect(applyTaskbarProgress(win, { phase: 'downloading', percent: 0.5 })).toBe(true);
    expect(setProgressBar).toHaveBeenCalledTimes(1);
    const [value, options] = setProgressBar.mock.calls[0];
    expect(value).toBe(0.5);
    expect(options).toBeUndefined();
  });

  it('downloading с NaN → setProgressBar(2, { mode: "indeterminate" })', () => {
    const { win, setProgressBar } = makeWin();
    expect(applyTaskbarProgress(win, { phase: 'downloading', percent: Number.NaN })).toBe(true);
    expect(setProgressBar.mock.calls[0][0]).toBe(2);
    expect(setProgressBar.mock.calls[0][1]).toEqual({ mode: 'indeterminate' });
  });

  it('ready → режим paused, error → режим error, verifying → normal без опций', () => {
    const ready = makeWin();
    expect(applyTaskbarProgress(ready.win, { phase: 'ready', percent: 1 })).toBe(true);
    expect(ready.setProgressBar.mock.calls[0][0]).toBe(1);
    expect(ready.setProgressBar.mock.calls[0][1]).toEqual({ mode: 'paused' });

    const error = makeWin();
    expect(applyTaskbarProgress(error.win, { phase: 'error' })).toBe(true);
    expect(error.setProgressBar.mock.calls[0][0]).toBe(1);
    expect(error.setProgressBar.mock.calls[0][1]).toEqual({ mode: 'error' });

    const verifying = makeWin();
    expect(applyTaskbarProgress(verifying.win, { phase: 'verifying', percent: 1 })).toBe(true);
    expect(verifying.setProgressBar.mock.calls[0][0]).toBe(1);
    expect(verifying.setProgressBar.mock.calls[0][1]).toBeUndefined();
  });

  it('idle/проверка/неизвестный статус → снимает прогресс: setProgressBar(-1)', () => {
    for (const status of [{ phase: 'idle' }, { phase: 'checking' }, { phase: 'available' }, null, undefined]) {
      const { win, setProgressBar } = makeWin();
      expect(applyTaskbarProgress(win, status)).toBe(true);
      expect(setProgressBar).toHaveBeenCalledTimes(1);
      expect(setProgressBar.mock.calls[0][0]).toBe(-1);
      expect(setProgressBar.mock.calls[0][1]).toBeUndefined();
    }
  });

  it('разрушенное окно → false и setProgressBar не вызывается', () => {
    const { win, setProgressBar } = makeWin({ destroyed: true });
    expect(applyTaskbarProgress(win, { phase: 'downloading', percent: 0.5 })).toBe(false);
    expect(setProgressBar).not.toHaveBeenCalled();
  });

  it('окно без isDestroyed считается живым (необязательный метод)', () => {
    const setProgressBar = vi.fn();
    expect(applyTaskbarProgress({ setProgressBar }, { phase: 'ready', percent: 1 })).toBe(true);
    expect(setProgressBar).toHaveBeenCalledTimes(1);
    expect(setProgressBar.mock.calls[0][1]).toEqual({ mode: 'paused' });
  });

  it('нет окна → false', () => {
    expect(applyTaskbarProgress(null, { phase: 'ready' })).toBe(false);
    expect(applyTaskbarProgress(undefined, { phase: 'ready' })).toBe(false);
  });

  it('окно без setProgressBar / бросающий вызов / бросающий isDestroyed → false', () => {
    expect(applyTaskbarProgress({ isDestroyed: () => false }, { phase: 'ready' })).toBe(false);

    const throwingWin = makeWin();
    throwingWin.setProgressBar.mockImplementation(() => {
      throw new Error('progress failed');
    });
    expect(applyTaskbarProgress(throwingWin.win, { phase: 'downloading', percent: 0.5 })).toBe(false);

    const destroyedThrow = {
      isDestroyed: () => {
        throw new Error('destroyed check failed');
      },
      setProgressBar: vi.fn(),
    };
    expect(applyTaskbarProgress(destroyedThrow, { phase: 'ready' })).toBe(false);
    expect(destroyedThrow.setProgressBar).not.toHaveBeenCalled();
  });
});

describe('desktop windows-shell: buildThumbarEntries', () => {
  it('ru по умолчанию (без локали, ru, ru-RU, пустая/неизвестная): 4 записи с русскими подсказками', () => {
    const ids = ['workout', 'meal', 'quick', 'notes'];
    const tooltips = ['Новая тренировка', 'Записать приём пищи', 'Быстрый ввод', 'Заметки'];
    for (const locale of [undefined, null, '', 'ru', 'ru-RU', 'RU', 'unknown', 42]) {
      const entries = buildThumbarEntries(locale);
      expect(entries, String(locale)).toHaveLength(4);
      expect(
        entries.map((entry) => entry.id),
        String(locale),
      ).toEqual(ids);
      expect(
        entries.map((entry) => entry.target),
        String(locale),
      ).toEqual(THUMBAR_TARGETS);
      expect(
        entries.map((entry) => entry.tooltip),
        String(locale),
      ).toEqual(tooltips);
    }
  });

  it('en / en-US → английские подсказки, цели и порядок те же', () => {
    for (const locale of ['en', 'en-US', 'EN']) {
      expect(buildThumbarEntries(locale), locale).toEqual([
        { id: 'workout', target: 'training_run', tooltip: 'New workout' },
        { id: 'meal', target: 'nutrition_add', tooltip: 'Log a meal' },
        { id: 'quick', target: 'quick', tooltip: 'Quick capture' },
        { id: 'notes', target: 'notes', tooltip: 'Notes' },
      ]);
    }
  });

  it('ровно 4 кнопки (лимит Windows Thumbar ≤ 4) и все target разрешены deep-links allowlist', () => {
    const entries = buildThumbarEntries('ru');
    expect(entries.length).toBeLessThanOrEqual(4);
    expect(entries).toHaveLength(4);
    for (const entry of entries) {
      expect(deepLinks.ALLOWED_TARGETS, entry.target).toContain(entry.target);
    }
  });

  it('возвращает новые объекты — мутация результата не влияет на следующие вызовы', () => {
    const first = buildThumbarEntries('ru');
    first[0].tooltip = 'изменено';
    first[0].target = 'hacked';
    first.pop();
    expect(buildThumbarEntries('ru')).toEqual([
      { id: 'workout', target: 'training_run', tooltip: 'Новая тренировка' },
      { id: 'meal', target: 'nutrition_add', tooltip: 'Записать приём пищи' },
      { id: 'quick', target: 'quick', tooltip: 'Быстрый ввод' },
      { id: 'notes', target: 'notes', tooltip: 'Заметки' },
    ]);
  });
});

describe('desktop windows-shell: buildThumbarButtons', () => {
  const ICON = { symbol: 'icon' };

  it('без icon (falsy) → пустой массив: Windows требует иконку у каждой кнопки', () => {
    for (const icon of [undefined, null, '', false, 0]) {
      expect(buildThumbarButtons({ icon }), String(icon)).toEqual([]);
    }
    expect(buildThumbarButtons()).toEqual([]);
    expect(buildThumbarButtons(null as never)).toEqual([]);
    expect(buildThumbarButtons({ icon: null, locale: 'en' })).toEqual([]);
  });

  it('с icon → Electron-совместимые кнопки: tooltip, icon, click; не больше 4', () => {
    const buttons = buildThumbarButtons({ icon: ICON });
    expect(buttons.length).toBeLessThanOrEqual(4);
    expect(buttons).toHaveLength(4);
    expect(buttons.map((button) => button.tooltip)).toEqual([
      'Новая тренировка',
      'Записать приём пищи',
      'Быстрый ввод',
      'Заметки',
    ]);
    for (const button of buttons) {
      expect(button.icon).toBe(ICON);
      expect(typeof button.click).toBe('function');
      expect(Object.keys(button).sort()).toEqual(['click', 'icon', 'tooltip']);
    }
  });

  it('locale "en" → английские tooltip', () => {
    const buttons = buildThumbarButtons({ icon: ICON, locale: 'en' });
    expect(buttons.map((button) => button.tooltip)).toEqual(['New workout', 'Log a meal', 'Quick capture', 'Notes']);
  });

  it('click вызывает onClick(target) с целью соответствующей кнопки', () => {
    const onClick = vi.fn();
    const buttons = buildThumbarButtons({ icon: ICON, onClick });
    buttons.forEach((button) => button.click());
    expect(onClick.mock.calls.map((call) => call[0])).toEqual(THUMBAR_TARGETS);
  });

  it('click без onClick и с бросающим onClick не выбрасывает исключение', () => {
    const silent = buildThumbarButtons({ icon: ICON });
    for (const button of silent) {
      expect(() => button.click()).not.toThrow();
    }
    const onClick = vi.fn(() => {
      throw new Error('click failed');
    });
    const throwing = buildThumbarButtons({ icon: ICON, onClick });
    expect(() => throwing[0].click()).not.toThrow();
    expect(onClick).toHaveBeenCalledWith('training_run');
  });
});

describe('desktop windows-shell: applyThumbarButtons', () => {
  const ICON = { symbol: 'icon' };

  it('win32 (platform override) + рабочий setThumbarButtons → true и кнопки переданы', () => {
    const setThumbarButtons = vi.fn(() => true);
    const onClick = vi.fn();
    const options: ThumbarOptions = { icon: ICON, onClick, platform: 'win32' };
    expect(applyThumbarButtons({ setThumbarButtons }, options)).toBe(true);
    expect(setThumbarButtons).toHaveBeenCalledTimes(1);
    const buttons = setThumbarButtons.mock.calls[0][0] as ThumbarButton[];
    expect(buttons.map((button) => button.tooltip)).toEqual(buildThumbarButtons(options).map((b) => b.tooltip));
    expect(buttons[1].icon).toBe(ICON);
    buttons[1].click();
    expect(onClick).toHaveBeenCalledWith('nutrition_add');
  });

  it('без platform override: win32 из process.platform → вызывает setThumbarButtons', () => {
    setPlatform('win32');
    const setThumbarButtons = vi.fn(() => true);
    expect(applyThumbarButtons({ setThumbarButtons }, { icon: ICON })).toBe(true);
    expect(setThumbarButtons).toHaveBeenCalledTimes(1);
  });

  it('не-win32 (platform override linux/darwin/aix) → false и setThumbarButtons не вызывается', () => {
    for (const platform of ['linux', 'darwin', 'aix']) {
      const setThumbarButtons = vi.fn(() => true);
      expect(applyThumbarButtons({ setThumbarButtons }, { icon: ICON, platform }), platform).toBe(false);
      expect(setThumbarButtons).not.toHaveBeenCalled();
    }
  });

  it('не-win32 (process.platform) → false и setThumbarButtons не вызывается', () => {
    setPlatform('linux');
    const setThumbarButtons = vi.fn(() => true);
    expect(applyThumbarButtons({ setThumbarButtons }, { icon: ICON })).toBe(false);
    expect(setThumbarButtons).not.toHaveBeenCalled();
  });

  it('нет icon на win32 → передаётся пустой массив (снятие кнопок)', () => {
    const setThumbarButtons = vi.fn(() => true);
    expect(applyThumbarButtons({ setThumbarButtons }, { platform: 'win32' })).toBe(true);
    expect(setThumbarButtons).toHaveBeenCalledWith([]);
  });

  it('setThumbarButtons вернул false → false; бросил исключение → false', () => {
    expect(applyThumbarButtons({ setThumbarButtons: vi.fn(() => false) }, { icon: ICON, platform: 'win32' })).toBe(
      false,
    );
    const throwing = vi.fn(() => {
      throw new Error('thumbar failed');
    });
    expect(applyThumbarButtons({ setThumbarButtons: throwing }, { icon: ICON, platform: 'win32' })).toBe(false);
  });

  it('нет окна / нет setThumbarButtons / разрушенное окно / бросающий isDestroyed → false', () => {
    for (const win of [undefined, null, {}, { setThumbarButtons: null }, { setThumbarButtons: 'yes' }]) {
      expect(applyThumbarButtons(win, { icon: ICON, platform: 'win32' }), String(win)).toBe(false);
    }

    const destroyed = { isDestroyed: () => true, setThumbarButtons: vi.fn(() => true) };
    expect(applyThumbarButtons(destroyed, { icon: ICON, platform: 'win32' })).toBe(false);
    expect(destroyed.setThumbarButtons).not.toHaveBeenCalled();

    const destroyedThrow = {
      isDestroyed: () => {
        throw new Error('destroyed check failed');
      },
      setThumbarButtons: vi.fn(() => true),
    };
    expect(applyThumbarButtons(destroyedThrow, { icon: ICON, platform: 'win32' })).toBe(false);
    expect(destroyedThrow.setThumbarButtons).not.toHaveBeenCalled();
  });
});

describe('desktop windows-shell: overlayDescriptorForState', () => {
  it('updateReady → update-ready с русским описанием', () => {
    expect(overlayDescriptorForState({ updateReady: true })).toEqual({
      key: 'update-ready',
      description: 'Обновление готово',
    });
  });

  it('updateError → update-error с русским описанием', () => {
    expect(overlayDescriptorForState({ updateError: true })).toEqual({
      key: 'update-error',
      description: 'Ошибка обновления',
    });
  });

  it('приоритет updateError > updateReady', () => {
    expect(overlayDescriptorForState({ updateReady: true, updateError: true })).toEqual({
      key: 'update-error',
      description: 'Ошибка обновления',
    });
  });

  it('lock игнорируется (у блокировки свой экран): один lock → null, с ready/error побеждает обновление', () => {
    expect(overlayDescriptorForState({ lock: true })).toEqual({ key: null, description: '' });
    expect(overlayDescriptorForState({ lock: true, updateReady: true })).toEqual({
      key: 'update-ready',
      description: 'Обновление готово',
    });
    expect(overlayDescriptorForState({ lock: true, updateReady: true, updateError: true })).toEqual({
      key: 'update-error',
      description: 'Ошибка обновления',
    });
  });

  it('нет активного состояния / не объект → { key: null, description: "" }', () => {
    for (const state of [
      undefined,
      null,
      {},
      { updateReady: false, updateError: false, lock: false },
      { updateReady: false, updateError: false },
      0,
      42,
      'updateReady',
      [],
    ]) {
      expect(overlayDescriptorForState(state), String(state)).toEqual({ key: null, description: '' });
    }
  });

  it('английские описания: второй аргумент locale или state.locale = "en"', () => {
    expect(overlayDescriptorForState({ updateReady: true }, 'en')).toEqual({
      key: 'update-ready',
      description: 'Update ready',
    });
    expect(overlayDescriptorForState({ updateError: true }, 'en-US')).toEqual({
      key: 'update-error',
      description: 'Update error',
    });
    expect(overlayDescriptorForState({ updateReady: true, locale: 'en' })).toEqual({
      key: 'update-ready',
      description: 'Update ready',
    });
    expect(overlayDescriptorForState({ updateError: true, locale: 'en' }, 'ru')).toEqual({
      key: 'update-error',
      description: 'Ошибка обновления',
    });
  });

  it('возвращает новые объекты — мутация результата не влияет на следующие вызовы', () => {
    const first = overlayDescriptorForState({ updateReady: true });
    first.key = 'update-error';
    first.description = 'изменено';
    expect(overlayDescriptorForState({ updateReady: true })).toEqual({
      key: 'update-ready',
      description: 'Обновление готово',
    });
  });
});

describe('desktop windows-shell: applyOverlayIcon', () => {
  const READY_ICON = { name: 'ready' };
  const ERROR_ICON = { name: 'error' };

  function makeWin(options: { destroyed?: boolean } = {}) {
    const setOverlayIcon = vi.fn();
    const win = {
      isDestroyed: vi.fn(() => options.destroyed === true),
      setOverlayIcon,
    };
    return { win, setOverlayIcon };
  }

  it('updateReady → setOverlayIcon(icon, "Обновление готово") и true', () => {
    const { win, setOverlayIcon } = makeWin();
    expect(applyOverlayIcon(win, { updateReady: true }, { 'update-ready': READY_ICON })).toBe(true);
    expect(setOverlayIcon).toHaveBeenCalledTimes(1);
    expect(setOverlayIcon).toHaveBeenCalledWith(READY_ICON, 'Обновление готово');
  });

  it('updateError важнее updateReady → значок и описание ошибки', () => {
    const { win, setOverlayIcon } = makeWin();
    expect(
      applyOverlayIcon(
        win,
        { updateReady: true, updateError: true },
        { 'update-ready': READY_ICON, 'update-error': ERROR_ICON },
      ),
    ).toBe(true);
    expect(setOverlayIcon).toHaveBeenCalledWith(ERROR_ICON, 'Ошибка обновления');
  });

  it('нет активного состояния / только lock → снимает значок: setOverlayIcon(null, "")', () => {
    for (const state of [undefined, null, {}, { lock: true }, { updateReady: false, updateError: false, lock: true }]) {
      const { win, setOverlayIcon } = makeWin();
      expect(applyOverlayIcon(win, state, { 'update-ready': READY_ICON }), String(state)).toBe(true);
      expect(setOverlayIcon).toHaveBeenCalledTimes(1);
      expect(setOverlayIcon).toHaveBeenCalledWith(null, '');
    }
  });

  it('нет иконки для активного состояния → setOverlayIcon(null, description)', () => {
    const { win, setOverlayIcon } = makeWin();
    expect(applyOverlayIcon(win, { updateError: true }, { 'update-ready': READY_ICON })).toBe(true);
    expect(setOverlayIcon).toHaveBeenCalledWith(null, 'Ошибка обновления');

    const noIcons = makeWin();
    expect(applyOverlayIcon(noIcons.win, { updateReady: true })).toBe(true);
    expect(noIcons.setOverlayIcon).toHaveBeenCalledWith(null, 'Обновление готово');

    const nullIcons = makeWin();
    expect(applyOverlayIcon(nullIcons.win, { updateReady: true }, null as never)).toBe(true);
    expect(nullIcons.setOverlayIcon).toHaveBeenCalledWith(null, 'Обновление готово');
  });

  it('английское описание через state.locale', () => {
    const { win, setOverlayIcon } = makeWin();
    expect(applyOverlayIcon(win, { updateReady: true, locale: 'en' }, { 'update-ready': READY_ICON })).toBe(true);
    expect(setOverlayIcon).toHaveBeenCalledWith(READY_ICON, 'Update ready');
  });

  it('разрушенное окно → false и setOverlayIcon не вызывается', () => {
    const { win, setOverlayIcon } = makeWin({ destroyed: true });
    expect(applyOverlayIcon(win, { updateReady: true }, { 'update-ready': READY_ICON })).toBe(false);
    expect(setOverlayIcon).not.toHaveBeenCalled();
  });

  it('окно без isDestroyed считается живым (необязательный метод)', () => {
    const setOverlayIcon = vi.fn();
    expect(applyOverlayIcon({ setOverlayIcon }, { updateError: true }, { 'update-error': ERROR_ICON })).toBe(true);
    expect(setOverlayIcon).toHaveBeenCalledWith(ERROR_ICON, 'Ошибка обновления');
  });

  it('нет окна / нет setOverlayIcon → false', () => {
    for (const win of [undefined, null, {}, { setOverlayIcon: null }, { setOverlayIcon: 'yes' }]) {
      expect(applyOverlayIcon(win, { updateReady: true }), String(win)).toBe(false);
    }
  });

  it('бросающий setOverlayIcon / бросающий isDestroyed → false', () => {
    const throwing = makeWin();
    throwing.setOverlayIcon.mockImplementation(() => {
      throw new Error('overlay failed');
    });
    expect(applyOverlayIcon(throwing.win, { updateReady: true }, { 'update-ready': READY_ICON })).toBe(false);

    const destroyedThrow = {
      isDestroyed: () => {
        throw new Error('destroyed check failed');
      },
      setOverlayIcon: vi.fn(),
    };
    expect(applyOverlayIcon(destroyedThrow, { updateReady: true }, { 'update-ready': READY_ICON })).toBe(false);
    expect(destroyedThrow.setOverlayIcon).not.toHaveBeenCalled();
  });
});
