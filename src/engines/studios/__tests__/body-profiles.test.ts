/**
 * body-profiles.test.ts — D-17 (BodyTrack): мультипрофиль замеров тела.
 * Дефолт «Я» без записи в хранилище, детерминированные id, лимит 5, валидация
 * имени 1–30 символов, активный профиль и переключение при удалении, устойчивость
 * к мусору в localStorage, фильтр замеров по опциональному profileId (legacy —
 * первый профиль) и привязка новых записей.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BODY_PROFILE_COLORS,
  BODY_PROFILE_NAME_MAX,
  BODY_PROFILES_ACTIVE_KEY,
  BODY_PROFILES_KEY,
  BODY_PROFILES_MAX,
  DEFAULT_BODY_PROFILE_ID,
  createBodyProfile,
  deleteBodyProfile,
  getActiveBodyProfile,
  isBodyProfileColor,
  listBodyProfiles,
  measurementsForProfile,
  renameBodyProfile,
  setActiveBodyProfile,
  tagMeasurementWithProfile,
  type BodyProfile,
} from '../body-profiles';

function noStorage(): void {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
}

beforeEach(noStorage);
afterEach(noStorage);

describe('body-profiles — ленивый дефолт без записи', () => {
  it('без хранилища возвращает профиль «Я» (p_1) и ничего не пишет до первого действия', () => {
    const list = listBodyProfiles();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: DEFAULT_BODY_PROFILE_ID, name: 'Я', color: 'accent' });
    expect(isBodyProfileColor(list[0].color)).toBe(true);
    expect(list[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(list[0].updatedAt).toBe(list[0].createdAt);
    expect(getActiveBodyProfile().id).toBe('p_1');
    expect(getActiveBodyProfile().name).toBe('Я');
    expect(localStorage.getItem(BODY_PROFILES_KEY)).toBeNull();
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBeNull();
  });
});

describe('body-profiles — create: детерминированные id, trim, валидация, лимит', () => {
  it('create возвращает профиль с p_2, тримит имя, цвет — токен из палитры (не hex)', () => {
    const created = createBodyProfile('  Зал  ');
    expect(created).toMatchObject({ id: 'p_2', name: 'Зал', color: 'info' });
    expect(isBodyProfileColor(created.color)).toBe(true);
    expect(created.color.startsWith('#')).toBe(false);
    expect(created.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(created.updatedAt).toBe(created.createdAt);
    expect(listBodyProfiles().map((profile) => profile.name)).toEqual(['Я', 'Зал']);
    expect(JSON.parse(localStorage.getItem(BODY_PROFILES_KEY) || '[]')).toHaveLength(2);
    // Активный не меняется: по-прежнему первый (дефолтный).
    expect(getActiveBodyProfile().id).toBe('p_1');
  });

  it('id детерминированы: после сброса тот же порядок даёт те же id', () => {
    expect(createBodyProfile('A').id).toBe('p_2');
    expect(createBodyProfile('B').id).toBe('p_3');
    noStorage();
    expect(createBodyProfile('A').id).toBe('p_2');
    expect(createBodyProfile('B').id).toBe('p_3');
  });

  it('валидирует имя: пустое/пробельное/длиннее 30 символов — ошибка, хранилище не меняется', () => {
    expect(() => createBodyProfile('')).toThrow(/пуст/);
    expect(() => createBodyProfile('   ')).toThrow(/пуст/);
    expect(() => createBodyProfile('x'.repeat(BODY_PROFILE_NAME_MAX + 1))).toThrow(/30/);
    expect(localStorage.getItem(BODY_PROFILES_KEY)).toBeNull();

    const maxName = 'x'.repeat(BODY_PROFILE_NAME_MAX);
    const created = createBodyProfile(`  ${maxName}  `);
    expect(created.name).toBe(maxName);
    expect(() => createBodyProfile('   ')).toThrow(/пуст/);
    expect(listBodyProfiles()).toHaveLength(2);
  });

  it('лимит — 5 профилей, шестой отклоняется ошибкой', () => {
    expect(BODY_PROFILES_MAX).toBe(5);
    createBodyProfile('A');
    createBodyProfile('B');
    createBodyProfile('C');
    createBodyProfile('D');
    const list = listBodyProfiles();
    expect(list).toHaveLength(5);
    expect(list.map((profile) => profile.id)).toEqual(['p_1', 'p_2', 'p_3', 'p_4', 'p_5']);
    expect(new Set(list.map((profile) => profile.color)).size).toBe(5);
    for (const profile of list) {
      expect(BODY_PROFILE_COLORS).toContain(profile.color);
    }
    expect(() => createBodyProfile('E')).toThrow(/5/);
    expect(listBodyProfiles()).toHaveLength(5);
  });
});

describe('body-profiles — rename / active / delete', () => {
  it('rename тримит имя, обновляет updatedAt и сохраняет; ошибки валидации не портят данные', () => {
    const created = createBodyProfile('Зал');
    const renamed = renameBodyProfile(created.id, '  Основной  ');
    expect(renamed).toMatchObject({ id: 'p_2', name: 'Основной' });
    expect(renamed.updatedAt >= created.updatedAt).toBe(true);
    expect(listBodyProfiles().find((profile) => profile.id === 'p_2')?.name).toBe('Основной');

    expect(() => renameBodyProfile('p_2', '')).toThrow(/пуст/);
    expect(() => renameBodyProfile('p_2', 'x'.repeat(BODY_PROFILE_NAME_MAX + 1))).toThrow(/30/);
    expect(() => renameBodyProfile('nope', 'Имя')).toThrow(/не найден/);
    expect(listBodyProfiles().find((profile) => profile.id === 'p_2')?.name).toBe('Основной');
  });

  it('setActive/getActive переключают и сохраняют активный профиль; неизвестный id → false', () => {
    createBodyProfile('Зал');
    expect(setActiveBodyProfile('p_2')).toBe(true);
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_2');
    expect(getActiveBodyProfile().id).toBe('p_2');
    expect(getActiveBodyProfile().name).toBe('Зал');

    expect(setActiveBodyProfile('nope')).toBe(false);
    expect(getActiveBodyProfile().id).toBe('p_2');

    localStorage.setItem(BODY_PROFILES_ACTIVE_KEY, 'ghost');
    expect(getActiveBodyProfile().id).toBe('p_1');
  });

  it('удаление активного переключает активный на первый оставшийся; неактивный не трогает активный', () => {
    createBodyProfile('Зал');
    createBodyProfile('Дом');
    setActiveBodyProfile('p_2');

    const afterActiveDelete = deleteBodyProfile('p_2');
    expect(afterActiveDelete.map((profile) => profile.id)).toEqual(['p_1', 'p_3']);
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_1');
    expect(getActiveBodyProfile().id).toBe('p_1');
    expect(JSON.parse(localStorage.getItem(BODY_PROFILES_KEY) || '[]')).toHaveLength(2);

    setActiveBodyProfile('p_3');
    const afterNonActiveDelete = deleteBodyProfile('p_1');
    expect(afterNonActiveDelete.map((profile) => profile.id)).toEqual(['p_3']);
    expect(getActiveBodyProfile().id).toBe('p_3');
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_3');
  });

  it('последний профиль удалить нельзя; неизвестный id — no-op', () => {
    createBodyProfile('Зал');
    deleteBodyProfile('p_2');
    expect(listBodyProfiles().map((profile) => profile.id)).toEqual(['p_1']);
    const before = localStorage.getItem(BODY_PROFILES_KEY);
    const afterLast = deleteBodyProfile('p_1');
    expect(afterLast.map((profile) => profile.id)).toEqual(['p_1']);
    expect(localStorage.getItem(BODY_PROFILES_KEY)).toBe(before);
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBe('p_1');

    const afterUnknown = deleteBodyProfile('ghost');
    expect(afterUnknown.map((profile) => profile.id)).toEqual(['p_1']);
  });
});

describe('body-profiles — устойчивость к мусору в хранилище', () => {
  it('битый JSON и не-массив → ленивый дефолт без перезаписи', () => {
    localStorage.setItem(BODY_PROFILES_KEY, '{oops');
    expect(listBodyProfiles().map((profile) => profile.id)).toEqual(['p_1']);
    expect(localStorage.getItem(BODY_PROFILES_KEY)).toBe('{oops');

    localStorage.setItem(BODY_PROFILES_KEY, JSON.stringify({ profiles: [] }));
    expect(listBodyProfiles().map((profile) => profile.id)).toEqual(['p_1']);

    localStorage.setItem(BODY_PROFILES_KEY, JSON.stringify([]));
    expect(listBodyProfiles().map((profile) => profile.id)).toEqual(['p_1']);
  });

  it('невалидные записи отбрасываются, дубли id схлопываются, hex-цвет заменяется токеном', () => {
    localStorage.setItem(
      BODY_PROFILES_KEY,
      JSON.stringify([
        null,
        'str',
        { id: '', name: 'Без id' },
        { id: 'p_7', name: '   ' },
        { id: 'p_a', name: '  Зал  ', color: '#ff0000', createdAt: '2027-01-01T00:00:00.000Z' },
        { id: 'p_a', name: 'Дубль' },
        { id: 'p_b', name: 'Дом', color: 'info' },
      ]),
    );
    const list = listBodyProfiles();
    expect(list.map((profile) => [profile.id, profile.name])).toEqual([
      ['p_a', 'Зал'],
      ['p_b', 'Дом'],
    ]);
    expect(isBodyProfileColor(list[0].color)).toBe(true);
    expect(list[0].color.startsWith('#')).toBe(false);
    expect(list[0].updatedAt).toBe('2027-01-01T00:00:00.000Z');
    expect(list[1].color).toBe('info');
  });

  it('слишком длинный список обрезается до 5 профилей', () => {
    const many: BodyProfile[] = Array.from({ length: 8 }, (_, i) => ({
      id: `p_${i + 1}`,
      name: `Профиль ${i + 1}`,
      color: BODY_PROFILE_COLORS[i % BODY_PROFILE_COLORS.length],
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
    }));
    localStorage.setItem(BODY_PROFILES_KEY, JSON.stringify(many));
    expect(listBodyProfiles()).toHaveLength(5);
  });
});

describe('body-profiles — привязка замеров и фильтр по профилю', () => {
  interface Entry {
    date: string;
    weightKg?: number;
    profileId?: string;
  }

  const MEASUREMENTS: Entry[] = [
    { date: '2027-01-01', weightKg: 80 },
    { date: '2027-01-02', weightKg: 81, profileId: 'p_1' },
    { date: '2027-01-03', weightKg: 82, profileId: 'p_2' },
    { date: '2027-01-04', weightKg: 83, profileId: '   ' },
  ];

  it('legacy-записи без profileId относятся к первому профилю; фильтр ничего не пишет и не мутирует', () => {
    expect(measurementsForProfile('p_1', MEASUREMENTS).map((entry) => entry.date)).toEqual([
      '2027-01-01',
      '2027-01-02',
      '2027-01-04',
    ]);
    expect(measurementsForProfile('p_2', MEASUREMENTS).map((entry) => entry.date)).toEqual(['2027-01-03']);
    expect(measurementsForProfile('p_3', MEASUREMENTS)).toEqual([]);
    expect(measurementsForProfile('', MEASUREMENTS)).toEqual([]);
    expect(MEASUREMENTS).toHaveLength(4);
    expect(localStorage.getItem(BODY_PROFILES_KEY)).toBeNull();
    expect(localStorage.getItem(BODY_PROFILES_ACTIVE_KEY)).toBeNull();
  });

  it('после создания второго профиля записи p_2 видны только ему, legacy остаётся у первого', () => {
    createBodyProfile('Зал');
    expect(measurementsForProfile('p_1', MEASUREMENTS).map((entry) => entry.date)).toEqual([
      '2027-01-01',
      '2027-01-02',
      '2027-01-04',
    ]);
    expect(measurementsForProfile('p_2', MEASUREMENTS).map((entry) => entry.date)).toEqual(['2027-01-03']);
  });

  it('tagMeasurementWithProfile возвращает копию с profileId, пустой id → активный профиль', () => {
    const original: Entry = { date: '2027-01-05', weightKg: 79 };
    const tagged = tagMeasurementWithProfile(original, '  p_2  ');
    expect(tagged).toEqual({ date: '2027-01-05', weightKg: 79, profileId: 'p_2' });
    expect(tagged).not.toBe(original);
    expect('profileId' in original).toBe(false);

    createBodyProfile('Зал');
    setActiveBodyProfile('p_2');
    expect(tagMeasurementWithProfile(original, '').profileId).toBe('p_2');
    expect(tagMeasurementWithProfile(original, '   ').profileId).toBe('p_2');
  });
});
