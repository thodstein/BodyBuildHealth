/**
 * desktop-shortcuts.test.ts — список горячих клавиш Windows-версии,
 * сопоставление событий клавиатуры и определение редактируемых целей.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DESKTOP_SHORTCUTS,
  SHORTCUT_TO_BINDING,
  comboFromShortcutEvent,
  isEditableTarget,
  matchDesktopShortcut,
} from '../desktop-shortcuts';
import { KEYBINDINGS_STORAGE_KEY, REBINDABLE_KEYBINDINGS, saveKeybindings } from '../desktop-keybindings';

describe('desktop-shortcuts — список горячих клавиш', () => {
  it('1. содержит все ожидаемые id, клавиши, подписи и группы', () => {
    expect(DESKTOP_SHORTCUTS.map((item) => item.id)).toEqual([
      'palette',
      'hub-1',
      'hub-2',
      'hub-3',
      'hub-4',
      'hub-5',
      'hub-6',
      'hub-7',
      'new-tab',
      'close-tab',
      'reopen-tab',
      'next-tab',
      'prev-tab',
      'last-tab',
      'split',
      'close-split',
      'focus-pane',
      'back',
      'forward',
      'toggle-sidebar',
      'quick-add',
      'focus-mode',
      'find-in-page',
      'settings',
      'shortcuts-help',
    ]);

    const expectedKeys: Record<string, string> = {
      palette: 'Ctrl+K',
      'hub-1': 'Ctrl+1',
      'hub-2': 'Ctrl+2',
      'hub-3': 'Ctrl+3',
      'hub-4': 'Ctrl+4',
      'hub-5': 'Ctrl+5',
      'hub-6': 'Ctrl+6',
      'hub-7': 'Ctrl+7',
      'new-tab': 'Ctrl+T',
      'close-tab': 'Ctrl+W',
      'reopen-tab': 'Ctrl+Shift+T',
      'next-tab': 'Ctrl+Tab',
      'prev-tab': 'Ctrl+Shift+Tab',
      'last-tab': 'Ctrl+9',
      split: 'Ctrl+\\',
      'close-split': 'Ctrl+Shift+W',
      'focus-pane': 'F6',
      back: 'Alt+←',
      forward: 'Alt+→',
      'toggle-sidebar': 'Ctrl+B',
      'quick-add': 'Ctrl+Shift+N',
      'focus-mode': 'Ctrl+Shift+F',
      'find-in-page': 'Ctrl+F',
      settings: 'Ctrl+,',
      'shortcuts-help': 'F1',
    };

    expect(new Set(DESKTOP_SHORTCUTS.map((item) => item.id)).size).toBe(DESKTOP_SHORTCUTS.length);
    for (const item of DESKTOP_SHORTCUTS) {
      expect(item.keys).toBe(expectedKeys[item.id]);
      expect(item.labelRu.trim().length).toBeGreaterThan(0);
      expect(item.labelEn.trim().length).toBeGreaterThan(0);
      expect(item.labelRu).toMatch(/[А-Яа-яЁё]/);
      expect(['navigation', 'system']).toContain(item.group);
    }
  });

  it('1b. карта SHORTCUT_TO_BINDING покрывает все переназначаемые id; фиксированные — без override', () => {
    const rebindableIds = new Set(REBINDABLE_KEYBINDINGS.map((def) => def.id));
    const shortcutIds = new Set(DESKTOP_SHORTCUTS.map((item) => item.id));
    for (const [shortcutId, bindingId] of Object.entries(SHORTCUT_TO_BINDING)) {
      expect(bindingId).toBe(shortcutId);
      expect(rebindableIds.has(bindingId)).toBe(true);
      expect(shortcutIds.has(shortcutId)).toBe(true);
    }
    for (const def of REBINDABLE_KEYBINDINGS) {
      expect(SHORTCUT_TO_BINDING[def.id]).toBe(def.id);
    }
    const fixedIds = DESKTOP_SHORTCUTS.map((item) => item.id).filter((id) => !(id in SHORTCUT_TO_BINDING));
    expect(fixedIds).toEqual(['back', 'forward', 'toggle-sidebar']);
  });
});

describe('desktop-shortcuts — сопоставление событий', () => {
  it('2. палитра: Ctrl+K, Ctrl+P и meta-вариант; лишние модификаторы отклоняются', () => {
    expect(matchDesktopShortcut({ key: 'k', ctrlKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'K', ctrlKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'p', ctrlKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'P', metaKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'л', code: 'KeyK', ctrlKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'k', ctrlKey: true, shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'p', ctrlKey: true, shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'k', ctrlKey: true, altKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'k' })).toBeNull();
  });

  it('3. hub-1..hub-7: Ctrl/Meta + 1..7, включая код Digit', () => {
    for (let index = 1; index <= 7; index += 1) {
      expect(matchDesktopShortcut({ key: String(index), ctrlKey: true })).toBe(`hub-${index}`);
      expect(matchDesktopShortcut({ key: '', code: `Digit${index}`, metaKey: true })).toBe(`hub-${index}`);
    }
    expect(matchDesktopShortcut({ key: '8', ctrlKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: '0', ctrlKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: '1', ctrlKey: true, shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: '1', altKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'ArrowLeft', ctrlKey: true })).toBeNull();
  });

  it('4. Alt+←/→: только Alt без Ctrl/Meta/Shift', () => {
    expect(matchDesktopShortcut({ key: 'ArrowLeft', altKey: true })).toBe('back');
    expect(matchDesktopShortcut({ key: 'arrowleft', altKey: true })).toBe('back');
    expect(matchDesktopShortcut({ key: 'ArrowRight', altKey: true })).toBe('forward');
    expect(matchDesktopShortcut({ key: 'ArrowRight', altKey: true, metaKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'ArrowLeft', altKey: true, shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'ArrowLeft' })).toBeNull();
    expect(matchDesktopShortcut({ key: 'ArrowRight', ctrlKey: true })).toBeNull();
  });

  it('5. Ctrl+B и Ctrl+, (включая code)', () => {
    expect(matchDesktopShortcut({ key: 'b', ctrlKey: true })).toBe('toggle-sidebar');
    expect(matchDesktopShortcut({ key: 'B', metaKey: true })).toBe('toggle-sidebar');
    expect(matchDesktopShortcut({ key: ',', ctrlKey: true })).toBe('settings');
    expect(matchDesktopShortcut({ key: '', code: 'Comma', ctrlKey: true })).toBe('settings');
    expect(matchDesktopShortcut({ key: 'б', code: 'Comma', ctrlKey: true })).toBe('settings');
    expect(matchDesktopShortcut({ key: 'b', ctrlKey: true, shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: ',', ctrlKey: true, altKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'b' })).toBeNull();
    expect(matchDesktopShortcut({ key: 'b', altKey: true })).toBeNull();
  });

  it('6. F1 и необязательный Ctrl+/: без лишних модификаторов; F1 с модификаторами отклоняется', () => {
    expect(matchDesktopShortcut({ key: 'F1' })).toBe('shortcuts-help');
    expect(matchDesktopShortcut({ key: 'f1', code: 'F1' })).toBe('shortcuts-help');
    expect(matchDesktopShortcut({ key: '/', ctrlKey: true })).toBe('shortcuts-help');
    expect(matchDesktopShortcut({ key: '?', ctrlKey: true, shiftKey: true })).toBe('shortcuts-help');
    expect(matchDesktopShortcut({ key: 'F1', ctrlKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'F1', altKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'F1', shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: '/', ctrlKey: true, shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'ArrowLeft', altKey: true, ctrlKey: true })).toBeNull();
  });

  it('8. вкладки и сплит: Ctrl+T/W/9/Tab, Ctrl+Shift+T/W/Tab/N/F, Ctrl+\\, F6, Ctrl+F', () => {
    expect(matchDesktopShortcut({ key: 't', ctrlKey: true })).toBe('new-tab');
    expect(matchDesktopShortcut({ key: 'T', metaKey: true })).toBe('new-tab');
    expect(matchDesktopShortcut({ key: 'w', ctrlKey: true })).toBe('close-tab');
    expect(matchDesktopShortcut({ key: '9', ctrlKey: true })).toBe('last-tab');
    expect(matchDesktopShortcut({ key: '', code: 'Digit9', ctrlKey: true })).toBe('last-tab');
    expect(matchDesktopShortcut({ key: 'Tab', ctrlKey: true })).toBe('next-tab');
    expect(matchDesktopShortcut({ key: 't', ctrlKey: true, shiftKey: true })).toBe('reopen-tab');
    expect(matchDesktopShortcut({ key: 'w', ctrlKey: true, shiftKey: true })).toBe('close-split');
    expect(matchDesktopShortcut({ key: 'Tab', ctrlKey: true, shiftKey: true })).toBe('prev-tab');
    expect(matchDesktopShortcut({ key: 'n', ctrlKey: true, shiftKey: true })).toBe('quick-add');
    expect(matchDesktopShortcut({ key: 'f', ctrlKey: true, shiftKey: true })).toBe('focus-mode');
    expect(matchDesktopShortcut({ key: '\\', ctrlKey: true })).toBe('split');
    expect(matchDesktopShortcut({ key: '', code: 'Backslash', ctrlKey: true })).toBe('split');
    expect(matchDesktopShortcut({ key: 'F6' })).toBe('focus-pane');
    expect(matchDesktopShortcut({ key: 'f', ctrlKey: true })).toBe('find-in-page');
    expect(matchDesktopShortcut({ key: 't', ctrlKey: true, altKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'w', altKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'Tab', altKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'F6', ctrlKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'F6', shiftKey: true })).toBeNull();
  });
});

describe('desktop-shortcuts — редактируемые цели', () => {
  it('7. определяет input/textarea/select и contenteditable, включая duck-typing', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true);
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    expect(isEditableTarget(document.createElement('select'))).toBe(true);
    expect(isEditableTarget(document.createElement('button'))).toBe(false);
    expect(isEditableTarget(document.createElement('div'))).toBe(false);
    expect(isEditableTarget(document.body)).toBe(false);

    const editableDiv = document.createElement('div');
    editableDiv.contentEditable = 'true';
    expect(isEditableTarget(editableDiv)).toBe(true);

    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'textarea' })).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', contentEditable: 'true' })).toBe(true);
    expect(isEditableTarget({ contentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV' })).toBe(false);
    expect(isEditableTarget({ tagName: 'DIV', contentEditable: 'false' })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(undefined)).toBe(false);
    expect(isEditableTarget('INPUT')).toBe(false);
    expect(isEditableTarget(123)).toBe(false);
  });
});

describe('desktop-shortcuts — переназначение клавиш (he_desktop_keybindings_v1)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('9. override Ctrl+K → Alt+K: Alt+K матчит палитру, Ctrl+K и алиас Ctrl+P — нет', () => {
    saveKeybindings({ palette: 'Alt+K' });
    expect(matchDesktopShortcut({ key: 'k', code: 'KeyK', altKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'K', altKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'k', code: 'KeyK', ctrlKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 'p', ctrlKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: 't', ctrlKey: true })).toBe('new-tab');
    expect(matchDesktopShortcut({ key: 'F1' })).toBe('shortcuts-help');
  });

  it('10. сброс возвращает дефолт Ctrl+K и алиас Ctrl+P', () => {
    saveKeybindings({ palette: 'Alt+K' });
    expect(matchDesktopShortcut({ key: 'k', ctrlKey: true })).toBeNull();
    saveKeybindings({});
    expect(matchDesktopShortcut({ key: 'k', ctrlKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'p', ctrlKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: 'k', altKey: true })).toBeNull();
  });

  it('11. невалидный/зарезервированный/неизвестный override игнорируется', () => {
    localStorage.setItem(
      KEYBINDINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        overrides: { palette: 'Win+Q', 'hub-1': 'nope', 'new-tab': 'Alt+F4', unknown: 'Ctrl+Q' },
      }),
    );
    expect(matchDesktopShortcut({ key: 'k', ctrlKey: true })).toBe('palette');
    expect(matchDesktopShortcut({ key: '1', ctrlKey: true })).toBe('hub-1');
    expect(matchDesktopShortcut({ key: 't', ctrlKey: true })).toBe('new-tab');
    expect(matchDesktopShortcut({ key: 'q', metaKey: true })).toBeNull();

    localStorage.setItem(KEYBINDINGS_STORAGE_KEY, '{"version":1,"overrides":');
    expect(matchDesktopShortcut({ key: 'k', ctrlKey: true })).toBe('palette');
  });

  it('12. override действует сразу после повторного сохранения без reload, остальные команды не задеты', () => {
    saveKeybindings({ 'hub-2': 'Ctrl+Shift+2' });
    expect(matchDesktopShortcut({ key: '2', ctrlKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: '2', ctrlKey: true, shiftKey: true })).toBe('hub-2');
    expect(matchDesktopShortcut({ key: '3', ctrlKey: true })).toBe('hub-3');
    saveKeybindings({ 'hub-2': 'Alt+2' });
    expect(matchDesktopShortcut({ key: '2', ctrlKey: true, shiftKey: true })).toBeNull();
    expect(matchDesktopShortcut({ key: '2', code: 'Digit2', altKey: true })).toBe('hub-2');

    // Переназначение непереназначаемой команды не принимается, дефолт остаётся.
    saveKeybindings({ 'toggle-sidebar': 'Alt+B' });
    expect(matchDesktopShortcut({ key: 'b', ctrlKey: true })).toBe('toggle-sidebar');
    expect(matchDesktopShortcut({ key: 'b', altKey: true })).toBeNull();
  });

  it('13. comboFromShortcutEvent: буквы/цифры/F-клавиши/стрелки/пунктуация, раскладка и Win/Meta', () => {
    expect(comboFromShortcutEvent({ key: 'k', code: 'KeyK', ctrlKey: true })).toBe('Ctrl+K');
    expect(comboFromShortcutEvent({ key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+K');
    expect(comboFromShortcutEvent({ key: '2', code: 'Digit2', altKey: true })).toBe('Alt+2');
    expect(comboFromShortcutEvent({ key: 'F6' })).toBe('F6');
    expect(comboFromShortcutEvent({ key: 'f12', code: 'F12' })).toBe('F12');
    expect(comboFromShortcutEvent({ key: 'ArrowLeft', code: 'ArrowLeft', altKey: true })).toBe('Alt+←');
    expect(comboFromShortcutEvent({ key: '\\', code: 'Backslash', ctrlKey: true })).toBe('Ctrl+\\');
    expect(comboFromShortcutEvent({ key: ',', code: 'Comma', ctrlKey: true })).toBe('Ctrl+,');
    expect(comboFromShortcutEvent({ key: 'л', code: 'KeyK', ctrlKey: true })).toBe('Ctrl+K');
    expect(comboFromShortcutEvent({ key: 'k', metaKey: true })).toBe('Win+K');
    expect(comboFromShortcutEvent({ key: 'k', metaKey: true }, { metaAsCtrl: true })).toBe('Ctrl+K');
    expect(comboFromShortcutEvent({ key: 'Control', code: 'ControlLeft', ctrlKey: true })).toBe('');
    expect(comboFromShortcutEvent({ key: '?' })).toBe('');
  });
});
