/**
 * desktop-windows-shell.test.ts — интеграция Windows-версии с оболочкой ОС
 * (desktop/windows-shell.cjs): палитра titleBarOverlay, Jump List задачи
 * (`app.setUserTasks`) и прогресс обновления на кнопке панели задач
 * (`win.setProgressBar`). Аргументы Jump List проверяются реальным парсером
 * `desktop/deep-links.cjs`, а проценты — в фактической шкале статуса updater
 * (доля 0..1, а не 0..100).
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

interface WindowsShellModule {
  TITLEBAR_HEIGHT: number;
  titleBarOverlayForTheme: (theme?: unknown) => TitleBarOverlay;
  buildJumpListTasks: (options?: { execPath?: string; iconPath?: string }) => JumpListTask[];
  applyJumpList: (app: unknown, options?: { execPath?: string; iconPath?: string }) => boolean;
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
  taskbarProgressForUpdate,
  applyTaskbarProgress,
} = shell;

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
