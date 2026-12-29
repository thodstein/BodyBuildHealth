/**
 * desktop-shortcuts.test.ts — список горячих клавиш Windows-версии,
 * сопоставление событий клавиатуры и определение редактируемых целей.
 */
import { describe, expect, it } from 'vitest';
import { DESKTOP_SHORTCUTS, isEditableTarget, matchDesktopShortcut } from '../desktop-shortcuts';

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
      'back',
      'forward',
      'toggle-sidebar',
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
      back: 'Alt+←',
      forward: 'Alt+→',
      'toggle-sidebar': 'Ctrl+B',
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
