/**
 * desktop-onboarding.test.ts — статус онбординг-тура и «Что нового»
 * Windows-версии (ключи, шаги, одноразовость, битое хранилище).
 */
import { describe, expect, it } from 'vitest';
import {
  ONBOARDING_STEPS,
  ONBOARDING_STORAGE_KEY,
  isOnboardingDone,
  loadOnboardingState,
  markOnboardingDone,
  resetOnboarding,
  saveOnboardingState,
} from '../desktop-onboarding';
import {
  WHATS_NEW_ITEMS,
  WHATS_NEW_STORAGE_KEY,
  WHATS_NEW_VERSION,
  loadWhatsNewSeen,
  markWhatsNewSeen,
  shouldShowWhatsNew,
} from '../desktop-whats-new';

interface MemoryStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function memoryStorage(initial: Record<string, string> = {}): MemoryStorage & {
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

const throwingStorage: MemoryStorage = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('quota');
  },
};

describe('desktop-onboarding', () => {
  it('1. шаги: 6 шагов, уникальные id, RU/EN тексты, цели spotlight', () => {
    expect(ONBOARDING_STORAGE_KEY).toBe('he_desktop_onboarding_v1');
    expect(ONBOARDING_STEPS).toHaveLength(6);
    const ids = ONBOARDING_STEPS.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ONBOARDING_STEPS.map((step) => step.target)).toEqual([
      '.d-titlebar',
      '.d-tab-rail',
      '.d-sidebar',
      '.d-command-trigger',
      null,
      '.d-titlebar-add',
    ]);
    for (const step of ONBOARDING_STEPS) {
      expect(step.titleRu.trim().length).toBeGreaterThan(0);
      expect(step.titleEn.trim().length).toBeGreaterThan(0);
      expect(step.textRu.trim().length).toBeGreaterThan(0);
      expect(step.textEn.trim().length).toBeGreaterThan(0);
    }
  });

  it('2. пустое хранилище → не пройден; markOnboardingDone сохраняет doneAt', () => {
    const storage = memoryStorage();
    expect(loadOnboardingState(storage)).toEqual({ version: 1, doneAt: null });
    expect(isOnboardingDone(storage)).toBe(false);

    const done = markOnboardingDone(storage, 1700000000000);
    expect(done).toEqual({ version: 1, doneAt: 1700000000000 });
    expect(isOnboardingDone(storage)).toBe(true);
    expect(loadOnboardingState(storage)).toEqual({ version: 1, doneAt: 1700000000000 });
    expect(JSON.parse(storage.dump()[ONBOARDING_STORAGE_KEY])).toEqual({
      version: 1,
      doneAt: 1700000000000,
    });
  });

  it('3. resetOnboarding сбрасывает doneAt, тур снова не пройден', () => {
    const storage = memoryStorage();
    markOnboardingDone(storage, 12345);
    const reset = resetOnboarding(storage);
    expect(reset).toEqual({ version: 1, doneAt: null });
    expect(isOnboardingDone(storage)).toBe(false);
    expect(JSON.parse(storage.dump()[ONBOARDING_STORAGE_KEY])).toEqual({
      version: 1,
      doneAt: null,
    });
  });

  it('4. saveOnboardingState нормализует некорректный doneAt', () => {
    const storage = memoryStorage();
    expect(saveOnboardingState({ version: 1, doneAt: Number.NaN }, storage)).toEqual({
      version: 1,
      doneAt: null,
    });
    expect(saveOnboardingState({ version: 1, doneAt: -5 }, storage)).toEqual({
      version: 1,
      doneAt: null,
    });
    expect(saveOnboardingState({ version: 1, doneAt: '123' as unknown as number }, storage)).toEqual({
      version: 1,
      doneAt: null,
    });
    expect(saveOnboardingState({ version: 1, doneAt: 555.9 }, storage)).toEqual({
      version: 1,
      doneAt: 555,
    });
  });

  it('5. битое/чужое хранилище трактуется как «не пройден»', () => {
    const cases = [
      '{oops',
      '[]',
      'null',
      JSON.stringify({ version: 2, doneAt: 100 }),
      JSON.stringify({ version: 1, doneAt: '100' }),
      JSON.stringify({ version: 1, doneAt: null }),
    ];
    for (const raw of cases) {
      expect(loadOnboardingState(memoryStorage({ [ONBOARDING_STORAGE_KEY]: raw }))).toEqual({
        version: 1,
        doneAt: null,
      });
    }
    expect(loadOnboardingState(throwingStorage)).toEqual({ version: 1, doneAt: null });
    expect(() => markOnboardingDone(throwingStorage, 100)).not.toThrow();
  });

  it('6. markOnboardingDone по умолчанию ставит текущее время', () => {
    const storage = memoryStorage();
    const before = Date.now();
    const state = markOnboardingDone(storage);
    const after = Date.now();
    expect(state.doneAt).not.toBeNull();
    expect(state.doneAt as number).toBeGreaterThanOrEqual(before);
    expect(state.doneAt as number).toBeLessThanOrEqual(after);
  });
});

describe('desktop-whats-new', () => {
  it('7. версия и список изменений: 5–7 пунктов с уникальными id и RU/EN текстами', () => {
    expect(WHATS_NEW_VERSION).toBe('3.1');
    expect(WHATS_NEW_STORAGE_KEY).toBe('he_desktop_whats_new_seen_v1');
    expect(WHATS_NEW_ITEMS.length).toBeGreaterThanOrEqual(5);
    expect(WHATS_NEW_ITEMS.length).toBeLessThanOrEqual(7);
    const ids = WHATS_NEW_ITEMS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of WHATS_NEW_ITEMS) {
      expect(item.textRu.trim().length).toBeGreaterThan(0);
      expect(item.textEn.trim().length).toBeGreaterThan(0);
    }
  });

  it('8. shouldShowWhatsNew: показывается, пока текущая версия не отмечена', () => {
    expect(shouldShowWhatsNew(null)).toBe(true);
    expect(shouldShowWhatsNew(undefined)).toBe(true);
    expect(shouldShowWhatsNew('')).toBe(true);
    expect(shouldShowWhatsNew('3.0')).toBe(true);
    expect(shouldShowWhatsNew('3.1')).toBe(false);
    expect(shouldShowWhatsNew(' 3.1 ')).toBe(false);
    expect(shouldShowWhatsNew('3.1', '3.2')).toBe(true);
    expect(shouldShowWhatsNew('3.2', '3.2')).toBe(false);
  });

  it('9. markWhatsNewSeen/loadWhatsNewSeen: голая версия в storage и чтение форматов', () => {
    const storage = memoryStorage();
    expect(loadWhatsNewSeen(storage)).toBeNull();
    expect(markWhatsNewSeen(storage)).toBe('3.1');
    expect(storage.dump()[WHATS_NEW_STORAGE_KEY]).toBe('3.1');
    expect(loadWhatsNewSeen(storage)).toBe('3.1');
    expect(shouldShowWhatsNew(loadWhatsNewSeen(storage))).toBe(false);

    expect(markWhatsNewSeen(storage, '3.2')).toBe('3.2');
    expect(loadWhatsNewSeen(storage)).toBe('3.2');
    expect(markWhatsNewSeen(storage, '   ')).toBe('3.1');

    expect(loadWhatsNewSeen(memoryStorage({ [WHATS_NEW_STORAGE_KEY]: '"3.0"' }))).toBe('3.0');
    expect(loadWhatsNewSeen(memoryStorage({ [WHATS_NEW_STORAGE_KEY]: JSON.stringify({ version: '2.9' }) }))).toBe(
      '2.9',
    );
    expect(loadWhatsNewSeen(memoryStorage({ [WHATS_NEW_STORAGE_KEY]: '   ' }))).toBeNull();
    expect(loadWhatsNewSeen(throwingStorage)).toBeNull();
    expect(() => markWhatsNewSeen(throwingStorage)).not.toThrow();
  });
});
