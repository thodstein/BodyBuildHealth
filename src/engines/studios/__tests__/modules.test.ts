import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  FROZEN_MODULE_IDS,
  MODULES_EVENT,
  MODULES_KEY,
  filterVisibleStudios,
  getDisabledModules,
  isModuleDisabled,
  isSectionHidden,
  isStudioHidden,
  resetDisabledModules,
  resetDisabledModulesChecked,
  sectionModuleId,
  setModuleDisabled,
  setModuleDisabledChecked,
  setModuleEnabled,
  setModuleEnabledChecked,
  subscribeModules,
  type ModuleId,
} from '../modules';
import { studioCardsModel } from '../../../ui/screens/TrainingScreen_parts/training-studios';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('modules — X-06 «Модули вкл/выкл»', () => {
  it('по умолчанию список пуст; битый JSON и неверная форма → []', () => {
    expect(getDisabledModules()).toEqual([]);
    localStorage.setItem(MODULES_KEY, '{broken');
    expect(getDisabledModules()).toEqual([]);
    localStorage.setItem(MODULES_KEY, JSON.stringify(['tempo']));
    expect(getDisabledModules()).toEqual([]);
    localStorage.setItem(MODULES_KEY, JSON.stringify({ version: 1, disabled: 'tempo' }));
    expect(getDisabledModules()).toEqual([]);
    localStorage.setItem(MODULES_KEY, JSON.stringify({ version: 1 }));
    expect(getDisabledModules()).toEqual([]);
  });

  it('setModuleDisabled сохраняет форму {version:1,disabled}, читается свежим чтением', () => {
    const next = setModuleDisabled('exercise:tempo', true);
    expect(next).toEqual(['exercise:tempo']);
    expect(JSON.parse(localStorage.getItem(MODULES_KEY) || '{}')).toEqual({
      version: 1,
      disabled: ['exercise:tempo'],
    });
    expect(getDisabledModules()).toEqual(['exercise:tempo']);
    expect(isModuleDisabled('exercise:tempo')).toBe(true);
    expect(isModuleDisabled('recovery:mix')).toBe(false);
    // повторное скрытие не дублирует
    expect(setModuleDisabled('exercise:tempo', true)).toEqual(['exercise:tempo']);
    expect(getDisabledModules()).toEqual(['exercise:tempo']);
    // снятие
    expect(setModuleDisabled('exercise:tempo', false)).toEqual([]);
    expect(isModuleDisabled('exercise:tempo')).toBe(false);
    expect(JSON.parse(localStorage.getItem(MODULES_KEY) || '{}')).toEqual({ version: 1, disabled: [] });
  });

  it('неизвестные, пустые, «голые» id разделов и замороженные id игнорируются и не попадают в storage', () => {
    for (const id of ['', '   ', 'nope', 'unknown_section', 'tempo']) {
      expect(setModuleDisabled(id, true)).toEqual([]);
    }
    for (const id of FROZEN_MODULE_IDS) {
      expect(setModuleDisabled(id, true)).toEqual([]);
      expect(isModuleDisabled(id)).toBe(false);
    }
    expect(localStorage.getItem(MODULES_KEY)).toBeNull();
    expect(getDisabledModules()).toEqual([]);
    // а если мусор уже лежит в storage — чтение его отбрасывает
    localStorage.setItem(
      MODULES_KEY,
      JSON.stringify({
        version: 1,
        disabled: [
          'exercise:tempo',
          'diagnostic',
          'biomechanics',
          'nope',
          '',
          'exercise:tempo',
          'recovery:mix',
          'tempo',
        ],
      }),
    );
    expect(getDisabledModules()).toEqual(['exercise:tempo', 'recovery:mix']);
  });

  it('id раздела и студии не конфликтуют: скрытие exercise:exercise не прячет студию exercise', () => {
    setModuleDisabled(sectionModuleId('exercise', 'exercise'), true);
    expect(isStudioHidden('exercise')).toBe(false);
    expect(isModuleDisabled('exercise')).toBe(false);
    expect(isModuleDisabled('exercise:exercise')).toBe(true);
    // а скрытие студии не трогает ключи разделов
    setModuleDisabled('exercise', true);
    expect(isStudioHidden('exercise')).toBe(true);
    expect(isModuleDisabled('exercise:exercise')).toBe(true);
    expect(isModuleDisabled('joints')).toBe(false);
    expect(setModuleDisabled('joints:joints', true)).toContain('joints:joints');
    expect(isStudioHidden('joints')).toBe(false);
  });

  it('скрытая студия по id скрывает все её разделы в isSectionHidden; frozen и чужие студии не задеты', () => {
    expect(isSectionHidden('recovery:metabolic', ['recovery'])).toBe(true);
    expect(isSectionHidden('recovery:mix', ['recovery'])).toBe(true);
    expect(isSectionHidden('recovery:metabolic', ['recovery:peri'])).toBe(false);
    expect(isSectionHidden('load:strength', ['recovery'])).toBe(false);
    // замороженную студию скрыть нельзя — её «разделы» тоже не считаются скрытыми
    expect(isSectionHidden('diagnostic:overview', ['diagnostic'])).toBe(false);
    expect(isSectionHidden('biomechanics:video', ['biomechanics'])).toBe(false);
    // скрытие студии не разворачивается в ключи разделов — формат хранения прежний
    setModuleDisabled('recovery', true);
    expect(getDisabledModules()).toEqual(['recovery']);
    expect(isStudioHidden('recovery')).toBe(true);
    expect(isSectionHidden('recovery:metabolic')).toBe(true);
    expect(isSectionHidden('recovery:peri')).toBe(true);
    expect(isStudioHidden('load')).toBe(false);
    expect(isSectionHidden('load:strength')).toBe(false);
    // frozen id по-прежнему игнорируется при записи
    expect(setModuleDisabled('diagnostic', true)).toEqual(['recovery']);
    expect(isSectionHidden('diagnostic:overview')).toBe(false);
    // скрытие раздела не прячет студию целиком
    setModuleDisabled('load:strength', true);
    expect(isStudioHidden('load')).toBe(false);
    expect(isSectionHidden('load:strength')).toBe(true);
    expect(isSectionHidden('load:volume')).toBe(false);
  });

  it('setModuleDisabled рассылает CustomEvent he-modules-updated; подписка отписывается', () => {
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener(MODULES_EVENT, listener);
    try {
      setModuleDisabled('recovery:mix', true);
      setModuleDisabled('recovery:mix', false);
      resetDisabledModules();
      expect(events).toHaveLength(3);
      expect(events[0]).toBeInstanceOf(Event);
    } finally {
      window.removeEventListener(MODULES_EVENT, listener);
    }

    const cb = vi.fn();
    const off = subscribeModules(cb);
    setModuleDisabled('recovery', true);
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    setModuleDisabled('recovery', false);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('subscribeModules реагирует на storage с нашим ключом/полной очисткой и на focus', () => {
    const cb = vi.fn();
    const off = subscribeModules(cb);
    try {
      window.dispatchEvent(Object.assign(new Event('storage'), { key: 'other_key' }));
      expect(cb).toHaveBeenCalledTimes(0);
      window.dispatchEvent(Object.assign(new Event('storage'), { key: MODULES_KEY }));
      expect(cb).toHaveBeenCalledTimes(1);
      window.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
      expect(cb).toHaveBeenCalledTimes(2);
      window.dispatchEvent(new Event('focus'));
      expect(cb).toHaveBeenCalledTimes(3);
    } finally {
      off();
    }
    window.dispatchEvent(new Event('focus'));
    expect(cb).toHaveBeenCalledTimes(3);
  });

  it('setModuleEnabled — инверсия: false скрывает, true возвращает', () => {
    expect(setModuleEnabled('recovery:peri', false)).toEqual(['recovery:peri']);
    expect(isModuleDisabled('recovery:peri')).toBe(true);
    expect(setModuleEnabled('recovery:peri', true)).toEqual([]);
    expect(isModuleDisabled('recovery:peri')).toBe(false);
  });

  it('resetDisabledModules очищает ключ и возвращает []', () => {
    setModuleDisabled('load', true);
    setModuleDisabled('exercise:tempo', true);
    expect(getDisabledModules()).toEqual(['load', 'exercise:tempo']);
    const cb = vi.fn();
    const off = subscribeModules(cb);
    try {
      expect(resetDisabledModules()).toEqual([]);
    } finally {
      off();
    }
    expect(cb).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(MODULES_KEY)).toBeNull();
    expect(getDisabledModules()).toEqual([]);
  });

  it('filterVisibleStudios: скрывает студии/разделы, студию без разделов прячет, frozen оставляет', () => {
    const entries = studioCardsModel().map((studio) => ({
      studio,
      sections: studio.sections.filter((s) => s.id !== undefined),
    }));
    expect(filterVisibleStudios(entries, []).map((e) => e.studio.id)).toEqual([
      'diagnostic',
      'biomechanics',
      'load',
      'exercise',
      'joints',
      'recovery',
      'health',
    ]);

    const noRecovery = filterVisibleStudios(entries, ['recovery']);
    expect(noRecovery.map((e) => e.studio.id)).toEqual([
      'diagnostic',
      'biomechanics',
      'load',
      'exercise',
      'joints',
      'health',
    ]);
    // frozen нельзя скрыть даже если id попал в список
    const frozenAttempt = filterVisibleStudios(entries, ['diagnostic', 'biomechanics']);
    expect(frozenAttempt.map((e) => e.studio.id)).toEqual([
      'diagnostic',
      'biomechanics',
      'load',
      'exercise',
      'joints',
      'recovery',
      'health',
    ]);
    // скрытый раздел убирается из студии
    const noTempo = filterVisibleStudios(entries, ['exercise:tempo']);
    const ex = noTempo.find((e) => e.studio.id === 'exercise');
    expect(ex?.sections.map((s) => s.id)).toEqual(['exercise']);
    // все разделы скрыты → студия исчезает
    const noLoad = filterVisibleStudios(entries, [
      'load:intelligence',
      'load:strength',
      'load:volume',
      'load:quality',
      'load:periodization',
    ]);
    expect(noLoad.some((e) => e.studio.id === 'load')).toBe(false);
    expect(noLoad.map((e) => e.studio.id)).toEqual([
      'diagnostic',
      'biomechanics',
      'exercise',
      'joints',
      'recovery',
      'health',
    ]);
    // isStudioHidden/isSectionHidden
    expect(isStudioHidden('diagnostic', ['diagnostic'])).toBe(false);
    expect(isStudioHidden('recovery', ['recovery'])).toBe(true);
    expect(isSectionHidden('exercise:tempo', ['exercise:tempo'])).toBe(true);
    expect(isSectionHidden('', [''])).toBe(false);
  });

  it('read-back: setModuleDisabledChecked подтверждает запись и шлёт событие; setModuleEnabledChecked — инверсия', () => {
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener(MODULES_EVENT, listener);
    try {
      const res = setModuleDisabledChecked('exercise:tempo', true);
      expect(res).toEqual({ list: ['exercise:tempo'], persisted: true });
      expect(events).toHaveLength(1);
      const enabled = setModuleEnabledChecked('exercise:tempo', false);
      expect(enabled).toEqual({ list: ['exercise:tempo'], persisted: true });
      expect(events).toHaveLength(2);
      expect(getDisabledModules()).toEqual(['exercise:tempo']);
      // неизвестный/замороженный id: ничего не пишем, состояние совпадает со storage
      expect(setModuleDisabledChecked('nope', true)).toEqual({ list: ['exercise:tempo'], persisted: true });
      expect(setModuleDisabledChecked('diagnostic', true)).toEqual({ list: ['exercise:tempo'], persisted: true });
      expect(events).toHaveLength(2);
    } finally {
      window.removeEventListener(MODULES_EVENT, listener);
    }
  });

  it('setItem бросает (квота): persisted=false, возвращается прежний список из storage, событие не шлётся', () => {
    setModuleDisabled('load', true);
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener(MODULES_EVENT, listener);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      expect(setModuleDisabledChecked('recovery', true)).toEqual({ list: ['load'], persisted: false });
      expect(getDisabledModules()).toEqual(['load']);
      expect(events).toHaveLength(0);
      // legacy-обёртки возвращают фактически сохранённый список, а не желаемый
      expect(setModuleDisabled('exercise:tempo', true)).toEqual(['load']);
      expect(setModuleEnabled('exercise:tempo', false)).toEqual(['load']);
      expect(isModuleDisabled('exercise:tempo')).toBe(false);
      expect(events).toHaveLength(0);
    } finally {
      spy.mockRestore();
      window.removeEventListener(MODULES_EVENT, listener);
    }
    expect(getDisabledModules()).toEqual(['load']);
  });

  it('setItem молча проигнорирован: read-back ловит расхождение → persisted=false', () => {
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener(MODULES_EVENT, listener);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {});
    try {
      expect(setModuleDisabledChecked('exercise:tempo', true)).toEqual({ list: [], persisted: false });
      expect(localStorage.getItem(MODULES_KEY)).toBeNull();
      // legacy-обёртка возвращает фактический список (пусто), а не ['exercise:tempo']
      expect(setModuleDisabled('exercise:tempo', true)).toEqual([]);
      expect(setModuleEnabled('exercise:tempo', false)).toEqual([]);
      expect(isModuleDisabled('exercise:tempo')).toBe(false);
      expect(events).toHaveLength(0);
    } finally {
      spy.mockRestore();
      window.removeEventListener(MODULES_EVENT, listener);
    }
  });

  it('resetDisabledModulesChecked: ошибка/молчаливый removeItem → persisted=false и прежний список', () => {
    setModuleDisabled('load', true);
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener(MODULES_EVENT, listener);
    const throwing = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(resetDisabledModulesChecked()).toEqual({ list: ['load'], persisted: false });
      expect(resetDisabledModules()).toEqual(['load']);
      expect(getDisabledModules()).toEqual(['load']);
      expect(events).toHaveLength(0);
    } finally {
      throwing.mockRestore();
    }
    const silent = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {});
    try {
      expect(resetDisabledModulesChecked()).toEqual({ list: ['load'], persisted: false });
      expect(events).toHaveLength(0);
    } finally {
      silent.mockRestore();
    }
    try {
      // после восстановления хранилища сброс проходит с read-back и событием
      expect(resetDisabledModulesChecked()).toEqual({ list: [], persisted: true });
      expect(localStorage.getItem(MODULES_KEY)).toBeNull();
      expect(events).toHaveLength(1);
    } finally {
      window.removeEventListener(MODULES_EVENT, listener);
    }
  });

  it('ids модулей совпадают с реестром training-studios (5 новых студий и 17 разделов)', () => {
    const cards = studioCardsModel();
    const toggleable = cards.filter((s) => !s.frozen);
    expect(toggleable.map((s) => s.id)).toEqual(['load', 'exercise', 'joints', 'recovery', 'health']);
    const sectionKeys = toggleable.flatMap((s) => s.sections.map((x) => sectionModuleId(s.id, x.id)));
    expect(sectionKeys).toHaveLength(17);
    for (const id of [...toggleable.map((s) => s.id), ...sectionKeys] as ModuleId[]) {
      expect(setModuleDisabled(id, true)).toContain(id);
    }
    expect(new Set(getDisabledModules()).size).toBe(new Set([...toggleable.map((s) => s.id), ...sectionKeys]).size);
  });
});
