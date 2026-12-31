/**
 * desktop-keybindings.test.ts — переназначение renderer-команд Windows-версии:
 * нормализация комбинаций, резерв ОС, конфликты, персистентность и сброс.
 */
import { describe, expect, it } from 'vitest';
import {
  KEYBINDINGS_STORAGE_KEY,
  REBINDABLE_KEYBINDINGS,
  effectiveKey,
  findConflict,
  loadKeybindings,
  normalizeCombo,
  resetAllKeybindings,
  resetKeybinding,
  saveKeybindings,
  setKeybinding,
  type KeybindingOverrides,
  type KeybindingStorage,
} from '../desktop-keybindings';

function memoryStorage(initial: Record<string, string> = {}): KeybindingStorage & {
  dump: () => Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

const throwingStorage: KeybindingStorage = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('quota');
  },
};

describe('desktop-keybindings: реестр команд', () => {
  it('1. дефолты покрывают все группы, id и клавиши уникальны, ключи каноничны', () => {
    const ids = REBINDABLE_KEYBINDINGS.map((def) => def.id);
    const keys = REBINDABLE_KEYBINDINGS.map((def) => def.keys);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(REBINDABLE_KEYBINDINGS.map((def) => def.group))).toEqual(
      new Set(['navigation', 'tabs', 'view', 'system']),
    );
    for (const def of REBINDABLE_KEYBINDINGS) {
      expect(def.labelRu.trim().length).toBeGreaterThan(0);
      expect(def.labelEn.trim().length).toBeGreaterThan(0);
      expect(normalizeCombo(def.keys)).toBe(def.keys);
    }
    const byId = Object.fromEntries(REBINDABLE_KEYBINDINGS.map((def) => [def.id, def]));
    expect(byId.palette.keys).toBe('Ctrl+K');
    expect(byId['new-tab'].keys).toBe('Ctrl+T');
    expect(byId['close-tab'].keys).toBe('Ctrl+W');
    expect(byId['reopen-tab'].keys).toBe('Ctrl+Shift+T');
    expect(byId['next-tab'].keys).toBe('Ctrl+Tab');
    expect(byId['prev-tab'].keys).toBe('Ctrl+Shift+Tab');
    expect(byId['last-tab'].keys).toBe('Ctrl+9');
    expect(byId.split.keys).toBe('Ctrl+\\');
    expect(byId['close-split'].keys).toBe('Ctrl+Shift+W');
    expect(byId['focus-pane'].keys).toBe('F6');
    expect(byId['quick-add'].keys).toBe('Ctrl+Shift+N');
    expect(byId['quick-add'].labelRu).toBe('Быстрый ввод');
    expect(byId['quick-add'].labelEn).toBe('Quick capture');
    expect(byId['focus-mode'].keys).toBe('Ctrl+Shift+F');
    expect(byId['find-in-page'].keys).toBe('Ctrl+F');
    expect(byId.settings.keys).toBe('Ctrl+,');
    expect(byId['shortcuts-help'].keys).toBe('F1');
    for (let index = 1; index <= 7; index += 1) {
      expect(byId[`hub-${index}`].keys).toBe(`Ctrl+${index}`);
    }
  });
});

describe('desktop-keybindings: normalizeCombo', () => {
  it('2. приводит модификаторы к порядку Ctrl, Alt, Shift и регистру', () => {
    expect(normalizeCombo('ctrl+shift+t')).toBe('Ctrl+Shift+T');
    expect(normalizeCombo('shift+ctrl+t')).toBe('Ctrl+Shift+T');
    expect(normalizeCombo('CTRL + ALT + K')).toBe('Ctrl+Alt+K');
    expect(normalizeCombo('alt+ctrl+k')).toBe('Ctrl+Alt+K');
    expect(normalizeCombo('shift+alt+ctrl+z')).toBe('Ctrl+Alt+Shift+Z');
    expect(normalizeCombo('control+shift+p')).toBe('Ctrl+Shift+P');
    expect(normalizeCombo('f6')).toBe('F6');
    expect(normalizeCombo('f12')).toBe('F12');
    expect(normalizeCombo('ctrl+1')).toBe('Ctrl+1');
    expect(normalizeCombo('ctrl+9')).toBe('Ctrl+9');
  });

  it('3. нормализует именованные клавиши, стрелки и пунктуацию', () => {
    expect(normalizeCombo('ctrl+tab')).toBe('Ctrl+Tab');
    expect(normalizeCombo('shift+enter')).toBe('Shift+Enter');
    expect(normalizeCombo('esc')).toBe('Escape');
    expect(normalizeCombo('ctrl+space')).toBe('Ctrl+Space');
    expect(normalizeCombo('alt+backspace')).toBe('Alt+Backspace');
    expect(normalizeCombo('Alt+ArrowLeft')).toBe('Alt+←');
    expect(normalizeCombo('alt+arrowright')).toBe('Alt+→');
    expect(normalizeCombo('arrowup')).toBe('↑');
    expect(normalizeCombo('down')).toBe('↓');
    expect(normalizeCombo('ctrl+,')).toBe('Ctrl+,');
    expect(normalizeCombo('ctrl+comma')).toBe('Ctrl+,');
    expect(normalizeCombo('ctrl+slash')).toBe('Ctrl+/');
    expect(normalizeCombo('ctrl+\\')).toBe('Ctrl+\\');
    expect(normalizeCombo('ctrl+backslash')).toBe('Ctrl+\\');
    expect(normalizeCombo('ctrl+minus')).toBe('Ctrl+-');
    expect(normalizeCombo('ctrl+=')).toBe('Ctrl+=');
    expect(normalizeCombo('ctrl+[')).toBe('Ctrl+[');
    expect(normalizeCombo('ctrl+]')).toBe('Ctrl+]');
    expect(normalizeCombo('ctrl+.')).toBe('Ctrl+.');
  });

  it('4. отклоняет пустой ввод, одни модификаторы, дубли, лишние клавиши и неизвестные', () => {
    expect(normalizeCombo('')).toBeNull();
    expect(normalizeCombo('   ')).toBeNull();
    expect(normalizeCombo('Ctrl')).toBeNull();
    expect(normalizeCombo('Ctrl+Shift')).toBeNull();
    expect(normalizeCombo('Ctrl+Ctrl+K')).toBeNull();
    expect(normalizeCombo('Ctrl+K+T')).toBeNull();
    expect(normalizeCombo('Ctrl+Foo')).toBeNull();
    expect(normalizeCombo('F13')).toBeNull();
    expect(normalizeCombo('Ctrl++')).toBeNull();
  });

  it('5. отклоняет Win/Meta и зарезервированные ОС-сочетания, но не Ctrl+W', () => {
    expect(normalizeCombo('Win+K')).toBeNull();
    expect(normalizeCombo('Meta+K')).toBeNull();
    expect(normalizeCombo('Cmd+K')).toBeNull();
    expect(normalizeCombo('Alt+F4')).toBeNull();
    expect(normalizeCombo('Alt+Tab')).toBeNull();
    expect(normalizeCombo('Ctrl+Alt+Delete')).toBeNull();
    expect(normalizeCombo('Ctrl+Shift+Escape')).toBeNull();
    expect(normalizeCombo('F11')).toBeNull();
    expect(normalizeCombo('Ctrl+W')).toBe('Ctrl+W');
  });
});

describe('desktop-keybindings: storage', () => {
  it('6. loadKeybindings: пустое/битое хранилище → пустые overrides', () => {
    expect(loadKeybindings(memoryStorage())).toEqual({ version: 1, overrides: {} });
    expect(loadKeybindings(memoryStorage({ [KEYBINDINGS_STORAGE_KEY]: '{oops' }))).toEqual({
      version: 1,
      overrides: {},
    });
    expect(loadKeybindings(memoryStorage({ [KEYBINDINGS_STORAGE_KEY]: '[]' }))).toEqual({
      version: 1,
      overrides: {},
    });
    expect(loadKeybindings(memoryStorage({ [KEYBINDINGS_STORAGE_KEY]: 'null' }))).toEqual({
      version: 1,
      overrides: {},
    });
    expect(
      loadKeybindings(memoryStorage({ [KEYBINDINGS_STORAGE_KEY]: JSON.stringify({ version: 2, overrides: {} }) })),
    ).toEqual({ version: 1, overrides: {} });
    expect(
      loadKeybindings(memoryStorage({ [KEYBINDINGS_STORAGE_KEY]: JSON.stringify({ version: 1, overrides: [] }) })),
    ).toEqual({ version: 1, overrides: {} });
    expect(loadKeybindings(throwingStorage)).toEqual({ version: 1, overrides: {} });
  });

  it('7. loadKeybindings: валидные id/комбинации нормализуются, неизвестные и резерв отбрасываются', () => {
    const raw = JSON.stringify({
      version: 1,
      overrides: {
        'new-tab': 'ctrl+shift+y',
        palette: 'ctrl+alt+p',
        'close-tab': 'Alt+F4',
        split: 'bogus',
        unknown: 'Ctrl+Q',
        'hub-1': 42,
        'last-tab': 'Ctrl+Shift+9',
      },
    });
    expect(loadKeybindings(memoryStorage({ [KEYBINDINGS_STORAGE_KEY]: raw }))).toEqual({
      version: 1,
      overrides: {
        'new-tab': 'Ctrl+Shift+Y',
        palette: 'Ctrl+Alt+P',
        'last-tab': 'Ctrl+Shift+9',
      },
    });
  });

  it('8. saveKeybindings сохраняет канонический JSON, возвращает очищенные overrides, round-trip', () => {
    const storage = memoryStorage();
    const saved = saveKeybindings(
      { 'new-tab': 'ctrl+shift+y', 'close-tab': 'Alt+F4', unknown: 'Ctrl+Q', split: 'nope' },
      storage,
    );
    expect(saved).toEqual({ 'new-tab': 'Ctrl+Shift+Y' });
    expect(JSON.parse(storage.dump()[KEYBINDINGS_STORAGE_KEY])).toEqual({
      version: 1,
      overrides: { 'new-tab': 'Ctrl+Shift+Y' },
    });
    expect(loadKeybindings(storage)).toEqual({
      version: 1,
      overrides: { 'new-tab': 'Ctrl+Shift+Y' },
    });
    expect(() => saveKeybindings({ 'new-tab': 'Ctrl+Shift+Y' }, throwingStorage)).not.toThrow();
  });
});

describe('desktop-keybindings: effectiveKey / conflict / set / reset', () => {
  it('9. effectiveKey: дефолт, override, неизвестная команда', () => {
    expect(effectiveKey('new-tab')).toBe('Ctrl+T');
    expect(effectiveKey('new-tab', { 'new-tab': 'Ctrl+Shift+Y' })).toBe('Ctrl+Shift+Y');
    expect(effectiveKey('missing', {})).toBe('');
    expect(effectiveKey('new-tab', { 'new-tab': '' })).toBe('Ctrl+T');
  });

  it('10. findConflict: находит другую команду с той же комбинацией и не считает свою', () => {
    expect(findConflict({}, 'new-tab', 'Ctrl+K')).toBe('palette');
    expect(findConflict({}, 'new-tab', 'ctrl+k')).toBe('palette');
    expect(findConflict({}, 'new-tab', 'Ctrl+T')).toBeNull();
    expect(findConflict({}, 'palette', 'Ctrl+K')).toBeNull();
    expect(findConflict({ palette: 'Ctrl+P' }, 'new-tab', 'Ctrl+P')).toBe('palette');
    expect(findConflict({ palette: 'Ctrl+P' }, 'new-tab', 'Ctrl+K')).toBeNull();
    expect(findConflict({ 'new-tab': 'Ctrl+Shift+Y' }, 'palette', 'Ctrl+Shift+Y')).toBe('new-tab');
    expect(findConflict({}, 'new-tab', 'not a combo')).toBeNull();
    expect(findConflict({}, 'new-tab', 'F11')).toBeNull();
  });

  it('11. setKeybinding: неизвестная команда, невалидная и зарезервированная комбинации', () => {
    const base: KeybindingOverrides = {};
    expect(setKeybinding(base, 'nope', 'Ctrl+Q')).toEqual({ ok: false, reason: 'unknown' });
    expect(setKeybinding(base, 'new-tab', '')).toEqual({ ok: false, reason: 'invalid' });
    expect(setKeybinding(base, 'new-tab', 'Ctrl+Shift')).toEqual({ ok: false, reason: 'invalid' });
    expect(setKeybinding(base, 'new-tab', 'Ctrl+Foo')).toEqual({ ok: false, reason: 'invalid' });
    expect(setKeybinding(base, 'new-tab', 'Alt+F4')).toEqual({ ok: false, reason: 'reserved' });
    expect(setKeybinding(base, 'new-tab', 'Win+K')).toEqual({ ok: false, reason: 'reserved' });
    expect(setKeybinding(base, 'new-tab', 'Ctrl+Alt+Delete')).toEqual({
      ok: false,
      reason: 'reserved',
    });
    expect(setKeybinding(base, 'new-tab', 'F11')).toEqual({ ok: false, reason: 'reserved' });
  });

  it('12. setKeybinding: конфликт с другой командой, своя комбинация — ok без изменений', () => {
    const base: KeybindingOverrides = {};
    const conflict = setKeybinding(base, 'new-tab', 'Ctrl+K');
    expect(conflict).toEqual({ ok: false, reason: 'conflict', conflictWith: 'palette' });

    const same = setKeybinding(base, 'new-tab', 'ctrl+t');
    expect(same).toEqual({ ok: true, overrides: {} });

    const withOverride: KeybindingOverrides = { 'new-tab': 'Ctrl+Shift+Y' };
    expect(setKeybinding(withOverride, 'new-tab', 'ctrl+shift+y')).toEqual({
      ok: true,
      overrides: withOverride,
    });

    const blockedByOverride = setKeybinding({ palette: 'Ctrl+P' }, 'new-tab', 'Ctrl+P');
    expect(blockedByOverride).toEqual({
      ok: false,
      reason: 'conflict',
      conflictWith: 'palette',
    });
    // Освобождённый Ctrl+K больше не конфликтует с palette.
    const freed = setKeybinding({ palette: 'Ctrl+P' }, 'new-tab', 'Ctrl+K');
    expect(freed.ok).toBe(true);
  });

  it('13. setKeybinding: успешное назначение, возврат к дефолту убирает override, reset', () => {
    const first = setKeybinding({}, 'new-tab', 'ctrl+shift+y');
    expect(first).toEqual({ ok: true, overrides: { 'new-tab': 'Ctrl+Shift+Y' } });
    if (!first.ok) throw new Error('expected ok');
    expect(effectiveKey('new-tab', first.overrides)).toBe('Ctrl+Shift+Y');

    const backToDefault = setKeybinding(first.overrides, 'new-tab', 'Ctrl+T');
    expect(backToDefault).toEqual({ ok: true, overrides: {} });
    if (!backToDefault.ok) throw new Error('expected ok');
    expect('new-tab' in backToDefault.overrides).toBe(false);

    const overrides: KeybindingOverrides = {
      'new-tab': 'Ctrl+Shift+Y',
      palette: 'Ctrl+P',
    };
    const afterReset = resetKeybinding(overrides, 'new-tab');
    expect(afterReset).toEqual({ palette: 'Ctrl+P' });
    expect(overrides).toEqual({ 'new-tab': 'Ctrl+Shift+Y', palette: 'Ctrl+P' });
    expect(resetKeybinding(overrides, 'missing')).toEqual(overrides);
    expect(resetKeybinding(overrides, 'missing')).not.toBe(overrides);
    expect(resetAllKeybindings()).toEqual({});
  });
});
