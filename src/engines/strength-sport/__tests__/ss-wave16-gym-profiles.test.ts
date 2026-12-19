/**
 * ss-wave16-gym-profiles.test.ts — волна 16 (WS-W3): профили зала/поездки ТА/стронг.
 *  - встроенные пресеты валидны (значения чипов конструктора), пользовательские — поверх;
 *  - sanitize/normalize детерминированы, вход не мутируется;
 *  - upsert/delete: валидация имени/оборудования, дубли, builtin-защита, лимит, детерминированные id;
 *  - load/save: валидный JSON, битые данные, квота/недоступное хранилище, лимит 20;
 *  - matches/equipmentForGymProfile: нормализованное сравнение наборов;
 *  - сборка планов с оборудованием профилей (включая «Только штанга» и «В поездке / минимум»)
 *    даёт непустые сессии.
 */
import { describe, it, expect } from 'vitest';
import {
  SS_GYM_PROFILES_KEY,
  SS_GYM_PROFILES_MAX,
  SS_GYM_PROFILE_NAME_MAX,
  SS_EQUIPMENT_VALUES,
  BUILTIN_GYM_PROFILES,
  sanitizeGymProfileName,
  normalizeGymEquipment,
  upsertGymProfile,
  deleteGymProfile,
  loadGymProfiles,
  saveGymProfiles,
  gymProfilesForDisplay,
  gymProfileMatchesEquipment,
  equipmentForGymProfile,
  type SSGymProfile,
} from '../strength-sport-gym-profiles.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { isStrong, hasSpecialtyEquipment } from '../strength-sport-pool.engine';

function memStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  const storage = {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => {
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
    clear: () => data.clear(),
    key: (i: number) => Array.from(data.keys())[i] ?? null,
    get length() {
      return data.size;
    },
  };
  return storage as Storage & { data: Map<string, string> };
}

function quotaStorage(): Storage {
  const err = () => {
    const e: any = new Error('QuotaExceededError');
    e.name = 'QuotaExceededError';
    return e;
  };
  return {
    getItem: () => {
      throw err();
    },
    setItem: () => {
      throw err();
    },
    removeItem: () => {
      throw err();
    },
    clear: () => {
      throw err();
    },
    key: () => null,
    get length() {
      return 0;
    },
  } as Storage;
}

const WM = {
  backSquat: 160,
  frontSquat: 135,
  deadlift: 190,
  snatch: 90,
  cleanJerk: 110,
  overheadPress: 70,
  yokeWalk: 250,
  farmersWalk: 150,
  atlasStone: 110,
};

describe('Волна 16: встроенные профили зала', () => {
  it('BUILTIN_GYM_PROFILES валидны: уникальные id/имена, непустое оборудование из чипов', () => {
    expect(BUILTIN_GYM_PROFILES.length).toBeGreaterThanOrEqual(3);
    expect(SS_EQUIPMENT_VALUES).toEqual(['barbell', 'dumbbell', 'machine', 'cable', 'other']);
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const p of BUILTIN_GYM_PROFILES) {
      expect(p.builtin, p.id).toBe(true);
      expect(typeof p.id).toBe('string');
      expect(p.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(p.id), p.id).toBe(false);
      ids.add(p.id);
      const name = sanitizeGymProfileName(p.name);
      expect(name, p.id).toBe(p.name);
      expect(names.has(name.toLowerCase()), p.id).toBe(false);
      names.add(name.toLowerCase());
      expect(Array.isArray(p.equipment), p.id).toBe(true);
      expect(p.equipment.length, p.id).toBeGreaterThan(0);
      expect(p.equipment, p.id).toEqual(normalizeGymEquipment(p.equipment));
      for (const eq of p.equipment) expect(SS_EQUIPMENT_VALUES).toContain(eq);
    }
    expect(names).toContain('полный зал');
    expect(names).toContain('только штанга');
    expect(names).toContain('в поездке / минимум');
    const full = BUILTIN_GYM_PROFILES.find((p) => p.name === 'Полный зал')!;
    expect(full.equipment).toEqual([...SS_EQUIPMENT_VALUES]);
    const barbell = BUILTIN_GYM_PROFILES.find((p) => p.name === 'Только штанга')!;
    expect(barbell.equipment).toEqual(['barbell']);
    const travel = BUILTIN_GYM_PROFILES.find((p) => p.name === 'В поездке / минимум')!;
    expect(travel.equipment.length).toBeGreaterThan(0);
    expect(travel.equipment.length).toBeLessThan(SS_EQUIPMENT_VALUES.length);
    for (const eq of travel.equipment) expect(SS_EQUIPMENT_VALUES).toContain(eq);
    // Волна 17: «минимум» — честный минимум без спецснарядов ('other' = йок/камни/лог…).
    expect(travel.equipment).not.toContain('other');
    expect(hasSpecialtyEquipment(travel.equipment)).toBe(false);
  });

  it('gymProfilesForDisplay: builtin + user, возвращает копии (мутация не меняет константу/вход)', () => {
    const user: SSGymProfile = { id: 'gp_u_1', name: 'Мой зал', equipment: ['dumbbell'] };
    const display = gymProfilesForDisplay([user]);
    expect(display.length).toBe(BUILTIN_GYM_PROFILES.length + 1);
    expect(display.slice(0, BUILTIN_GYM_PROFILES.length).every((p) => p.builtin === true)).toBe(true);
    const last = display[display.length - 1];
    expect(last).toMatchObject({ id: 'gp_u_1', name: 'Мой зал', equipment: ['dumbbell'] });
    expect(last.builtin).toBeFalsy();

    const beforeConst = JSON.stringify(BUILTIN_GYM_PROFILES);
    const beforeUser = JSON.stringify(user);
    display[0].name = 'Испорчено';
    display[0].equipment.push('machine');
    last.equipment.push('barbell');
    expect(JSON.stringify(BUILTIN_GYM_PROFILES)).toBe(beforeConst);
    expect(JSON.stringify(user)).toBe(beforeUser);
    expect(gymProfilesForDisplay([]).length).toBe(BUILTIN_GYM_PROFILES.length);
  });
});

describe('Волна 16: sanitize/normalize/equipment/matches', () => {
  it('sanitizeGymProfileName: trim, пробелы, контрольные символы, длина, пустое → ""', () => {
    expect(sanitizeGymProfileName('  Мой   зал  ')).toBe('Мой зал');
    expect(sanitizeGymProfileName('Мой\u0000\tзал')).toBe('Мой зал');
    expect(sanitizeGymProfileName('')).toBe('');
    expect(sanitizeGymProfileName('   \t\n ')).toBe('');
    expect(sanitizeGymProfileName(null)).toBe('');
    expect(sanitizeGymProfileName(undefined)).toBe('');
    expect(sanitizeGymProfileName(42)).toBe('');
    expect(sanitizeGymProfileName('а'.repeat(SS_GYM_PROFILE_NAME_MAX + 30))).toHaveLength(SS_GYM_PROFILE_NAME_MAX);
    // Пробелы после обрезки не остаются в хвосте.
    expect(sanitizeGymProfileName(`${'а'.repeat(40)}   б`).endsWith(' ')).toBe(false);
  });

  it('normalizeGymEquipment: фильтр по значениям чипов, дедуп, стабильный порядок, без мутации', () => {
    const input = ['other', 'barbell', 'bogus', 'barbell', ' CABLE ', 42, null];
    const before = [...input];
    expect(normalizeGymEquipment(input)).toEqual(['barbell', 'cable', 'other']);
    expect(input).toEqual(before);

    const all = ['other', 'cable', 'machine', 'dumbbell', 'barbell'];
    expect(normalizeGymEquipment(all)).toEqual([...SS_EQUIPMENT_VALUES]);

    // Волна 17: legacy-алиасы спецснарядов сводятся к канону 'other' (не теряются молча).
    expect(normalizeGymEquipment(['kettlebell', 'sled', 'specialty'])).toEqual(['other']);
    expect(normalizeGymEquipment(['bodyweight', 'unknown'])).toEqual([]);
    expect(normalizeGymEquipment([])).toEqual([]);
    expect(normalizeGymEquipment(null)).toEqual([]);
    expect(normalizeGymEquipment(undefined)).toEqual([]);
    expect(normalizeGymEquipment('barbell')).toEqual([]);
    expect(normalizeGymEquipment({ 0: 'barbell' })).toEqual([]);
  });

  it('equipmentForGymProfile: нормализованная копия, безопасно для null/undefined/мусора', () => {
    const profile: SSGymProfile = { id: 'p', name: 'Зал', equipment: ['dumbbell', 'barbell', 'unknown'] };
    const eq = equipmentForGymProfile(profile);
    expect(eq).toEqual(['barbell', 'dumbbell']);
    eq.push('cable');
    expect(profile.equipment).toEqual(['dumbbell', 'barbell', 'unknown']);
    expect(equipmentForGymProfile(null)).toEqual([]);
    expect(equipmentForGymProfile(undefined)).toEqual([]);
    expect(equipmentForGymProfile({})).toEqual([]);
    expect(equipmentForGymProfile({ equipment: 'machine' })).toEqual([]);
  });

  it('gymProfileMatchesEquipment: нормализованное сравнение наборов (порядок/дубли/мусор не важны)', () => {
    const p = { equipment: ['dumbbell', 'barbell'] };
    expect(gymProfileMatchesEquipment(p, ['barbell', 'dumbbell'])).toBe(true);
    expect(gymProfileMatchesEquipment(p, ['barbell', 'barbell', 'dumbbell', 'unknown'])).toBe(true);
    // kettlebell = спецснаряд ('other') — это уже другой набор.
    expect(gymProfileMatchesEquipment(p, ['barbell', 'barbell', 'dumbbell', 'kettlebell'])).toBe(false);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell'] }, ['barbell', 'specialty'])).toBe(false);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell', 'specialty'] }, ['barbell', 'other'])).toBe(true);
    expect(gymProfileMatchesEquipment(p, ['barbell'])).toBe(false);
    expect(gymProfileMatchesEquipment(p, ['barbell', 'dumbbell', 'cable'])).toBe(false);
    expect(gymProfileMatchesEquipment(p, [])).toBe(false);
    expect(gymProfileMatchesEquipment({ equipment: ['barbell'] }, ['machine'])).toBe(false);
    expect(gymProfileMatchesEquipment(null, ['barbell'])).toBe(false);
  });
});

describe('Волна 16: upsertGymProfile', () => {
  it('создаёт профиль с детерминированным id, не мутирует вход', () => {
    const profiles: SSGymProfile[] = [];
    const equipment = Object.freeze(['dumbbell', 'barbell', 'dumbbell']) as unknown as string[];
    const res = upsertGymProfile(profiles, { name: '  Мой   зал  ', equipment });
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.profile).toBeTruthy();
    expect(res.profile!.name).toBe('Мой зал');
    expect(res.profile!.equipment).toEqual(['barbell', 'dumbbell']);
    expect(res.profile!.builtin).toBeFalsy();
    expect(res.profile!.id).toMatch(/^gp_[a-z0-9]+_1$/);
    expect(res.profiles).toEqual([res.profile]);
    expect(profiles).toEqual([]);

    // Тот же вход в чистом списке → тот же id (детерминизм, без Date/random).
    const again = upsertGymProfile([], { name: 'Мой зал', equipment: ['barbell', 'dumbbell'] });
    expect(again.ok).toBe(true);
    expect(again.profile!.id).toBe(res.profile!.id);
    expect(JSON.stringify(again.profile)).toBe(JSON.stringify(res.profile));
  });

  it('коллизия id из имени/счётчика: занятый id → следующий суффикс _2', () => {
    const first = upsertGymProfile([], { name: 'Зал А', equipment: ['barbell'] });
    expect(first.ok).toBe(true);
    const clashId = first.profile!.id;
    // Другой профиль с тем же id (напр., после ручной правки/старого формата), но другим именем.
    const existing: SSGymProfile[] = [{ id: clashId, name: 'Другое имя', equipment: ['dumbbell'] }];
    const second = upsertGymProfile(existing, { name: 'Зал А', equipment: ['barbell'] });
    expect(second.ok).toBe(true);
    expect(second.profile!.id).not.toBe(clashId);
    expect(second.profile!.id).toMatch(/_2$/);
    expect(second.profiles.map((p) => p.id)).toEqual([clashId, second.profile!.id]);
    // Существующий профиль не перезаписан.
    expect(second.profiles[0]).toMatchObject({ id: clashId, name: 'Другое имя', equipment: ['dumbbell'] });
  });

  it('обновляет существующий по id (id и позиция сохраняются), себя по имени не считает дублем', () => {
    const start: SSGymProfile[] = [
      { id: 'gp_a_1', name: 'Первый', equipment: ['barbell'] },
      { id: 'gp_b_1', name: 'Второй', equipment: ['dumbbell'] },
    ];
    const before = JSON.stringify(start);
    const res = upsertGymProfile(start, { id: 'gp_b_1', name: 'Второй', equipment: ['cable', 'machine', 'cable'] });
    expect(res.ok).toBe(true);
    expect(res.profile).toMatchObject({ id: 'gp_b_1', name: 'Второй', equipment: ['machine', 'cable'] });
    expect(res.profiles.map((p) => p.id)).toEqual(['gp_a_1', 'gp_b_1']);
    expect(res.profiles[1].equipment).toEqual(['machine', 'cable']);
    expect(JSON.stringify(start)).toBe(before);

    const renamed = upsertGymProfile(res.profiles, { id: 'gp_b_1', name: '  Второй   новый ', equipment: ['other'] });
    expect(renamed.ok).toBe(true);
    expect(renamed.profile).toMatchObject({ id: 'gp_b_1', name: 'Второй новый', equipment: ['other'] });
    expect(renamed.profiles).toHaveLength(2);
  });

  it('валидация: пустое имя / пустое оборудование / дубль имени / имя builtin / id builtin', () => {
    const base: SSGymProfile[] = [{ id: 'gp_a_1', name: 'Мой зал', equipment: ['barbell'] }];

    const emptyName = upsertGymProfile(base, { name: '   ', equipment: ['barbell'] });
    expect(emptyName.ok).toBe(false);
    expect(emptyName.error || '').toMatch(/название/i);
    expect(emptyName.profiles).toEqual(base);

    const badEquip = upsertGymProfile(base, { name: 'Новый', equipment: ['unknown', 'bodyweight'] });
    expect(badEquip.ok).toBe(false);
    expect(badEquip.error || '').toMatch(/снаряд/i);
    expect(badEquip.profiles).toEqual(base);

    const dup = upsertGymProfile(base, { name: 'мой зал', equipment: ['dumbbell'] });
    expect(dup.ok).toBe(false);
    expect(dup.error || '').toMatch(/уже есть/i);
    expect(dup.profiles).toEqual(base);

    const dupBuiltin = upsertGymProfile(base, { name: 'Только штанга', equipment: ['barbell'] });
    expect(dupBuiltin.ok).toBe(false);
    expect(dupBuiltin.error || '').toMatch(/встроен/i);
    expect(dupBuiltin.profiles).toEqual(base);

    const builtinId = upsertGymProfile(base, {
      id: BUILTIN_GYM_PROFILES[0].id,
      name: 'Свой',
      equipment: ['barbell'],
    });
    expect(builtinId.ok).toBe(false);
    expect(builtinId.error || '').toMatch(/встроен/i);
    expect(builtinId.profiles).toEqual(base);

    // Ошибки не мутируют вход.
    expect(base).toEqual([{ id: 'gp_a_1', name: 'Мой зал', equipment: ['barbell'] }]);
  });

  it('existing (доп. существующие профили): учитываются в дублях и в результате', () => {
    const existing: SSGymProfile[] = [{ id: 'gp_old_1', name: 'Из хранилища', equipment: ['dumbbell'] }];
    const dup = upsertGymProfile([], { name: 'из хранилища', equipment: ['barbell'] }, existing);
    expect(dup.ok).toBe(false);
    expect(dup.error || '').toMatch(/уже есть/i);
    expect(dup.profiles).toEqual(existing);

    const add = upsertGymProfile([], { name: 'Новый', equipment: ['barbell'] }, existing);
    expect(add.ok).toBe(true);
    expect(add.profiles.map((p) => p.name)).toEqual(['Из хранилища', 'Новый']);
    // existing не мутирован.
    expect(existing).toEqual([{ id: 'gp_old_1', name: 'Из хранилища', equipment: ['dumbbell'] }]);
  });

  it(`лимит ${SS_GYM_PROFILES_MAX}: создание сверх лимита отклоняется, обновление — разрешено`, () => {
    let list: SSGymProfile[] = [];
    for (let i = 0; i < SS_GYM_PROFILES_MAX; i++) {
      const r = upsertGymProfile(list, { name: `Зал ${i}`, equipment: ['barbell'] });
      expect(r.ok, `создание ${i}`).toBe(true);
      list = r.profiles;
    }
    expect(list).toHaveLength(SS_GYM_PROFILES_MAX);

    const over = upsertGymProfile(list, { name: 'Лишний', equipment: ['barbell'] });
    expect(over.ok).toBe(false);
    expect(over.error || '').toMatch(/лимит/i);
    expect(over.profiles).toHaveLength(SS_GYM_PROFILES_MAX);

    const update = upsertGymProfile(list, { id: list[0].id, name: 'Зал 0 обновлён', equipment: ['cable'] });
    expect(update.ok).toBe(true);
    expect(update.profiles).toHaveLength(SS_GYM_PROFILES_MAX);
    expect(update.profiles[0]).toMatchObject({ id: list[0].id, name: 'Зал 0 обновлён', equipment: ['cable'] });
  });
});

describe('Волна 16: deleteGymProfile', () => {
  it('удаляет пользовательский профиль, не мутирует вход', () => {
    const list: SSGymProfile[] = [
      { id: 'gp_a_1', name: 'Первый', equipment: ['barbell'] },
      { id: 'gp_b_1', name: 'Второй', equipment: ['dumbbell'] },
    ];
    const before = JSON.stringify(list);
    const res = deleteGymProfile(list, 'gp_a_1');
    expect(res.ok).toBe(true);
    expect(res.profiles).toEqual([{ id: 'gp_b_1', name: 'Второй', equipment: ['dumbbell'] }]);
    expect(JSON.stringify(list)).toBe(before);
  });

  it('встроенный удалить нельзя; неизвестный/пустой id → ошибка', () => {
    const list: SSGymProfile[] = [{ id: 'gp_a_1', name: 'Первый', equipment: ['barbell'] }];
    const builtin = deleteGymProfile(list, BUILTIN_GYM_PROFILES[1].id);
    expect(builtin.ok).toBe(false);
    expect(builtin.error || '').toMatch(/встроен/i);
    expect(builtin.profiles).toEqual(list);

    const unknown = deleteGymProfile(list, 'gp_nope_1');
    expect(unknown.ok).toBe(false);
    expect(unknown.error || '').toMatch(/не найден/i);
    expect(unknown.profiles).toEqual(list);

    const empty = deleteGymProfile(list, '  ');
    expect(empty.ok).toBe(false);
    expect(empty.profiles).toEqual(list);
  });

  it('комбинированный список (builtin + user): удаляется только пользовательский, builtin не попадают в результат', () => {
    const user: SSGymProfile = { id: 'gp_a_1', name: 'Первый', equipment: ['barbell'] };
    const display = gymProfilesForDisplay([user]);
    const res = deleteGymProfile(display, 'gp_a_1');
    expect(res.ok).toBe(true);
    expect(res.profiles).toEqual([]);
  });
});

describe('Волна 16: loadGymProfiles / saveGymProfiles', () => {
  it('save → load roundtrip через mock Storage; ключ he_ss_gym_profiles_v1', () => {
    const storage = memStorage();
    const list: SSGymProfile[] = [
      { id: 'gp_a_1', name: 'Мой зал', equipment: ['barbell', 'dumbbell'] },
      { id: 'gp_b_1', name: 'Поездка', equipment: ['dumbbell', 'other'] },
    ];
    expect(SS_GYM_PROFILES_KEY).toBe('he_ss_gym_profiles_v1');
    expect(saveGymProfiles(list, storage)).toBe(true);
    expect(storage.data.has(SS_GYM_PROFILES_KEY)).toBe(true);
    expect(JSON.parse(storage.data.get(SS_GYM_PROFILES_KEY)!)).toEqual(list);
    expect(loadGymProfiles(storage)).toEqual(list);
  });

  it('save не пишет builtin (только пользовательские) и ограничивает список лимитом', () => {
    const storage = memStorage();
    const user: SSGymProfile = { id: 'gp_u_1', name: 'Свой', equipment: ['cable'] };
    expect(saveGymProfiles(gymProfilesForDisplay([user]), storage)).toBe(true);
    const stored = JSON.parse(storage.data.get(SS_GYM_PROFILES_KEY)!);
    expect(stored).toEqual([user]);

    const many: SSGymProfile[] = Array.from({ length: SS_GYM_PROFILES_MAX + 5 }, (_, i) => ({
      id: `gp_m_${i + 1}`,
      name: `Зал ${i + 1}`,
      equipment: ['barbell'],
    }));
    expect(saveGymProfiles(many, storage)).toBe(true);
    const capped = JSON.parse(storage.data.get(SS_GYM_PROFILES_KEY)!);
    expect(capped).toHaveLength(SS_GYM_PROFILES_MAX);
    expect(capped[0].id).toBe('gp_m_1');
  });

  it('load: битый JSON / не-массив / пусто / недоступное хранилище → []', () => {
    expect(loadGymProfiles(memStorage())).toEqual([]);
    expect(loadGymProfiles(memStorage({ [SS_GYM_PROFILES_KEY]: '{битое' }))).toEqual([]);
    expect(loadGymProfiles(memStorage({ [SS_GYM_PROFILES_KEY]: '{"a":1}' }))).toEqual([]);
    expect(loadGymProfiles(memStorage({ [SS_GYM_PROFILES_KEY]: '"строка"' }))).toEqual([]);
    expect(loadGymProfiles(memStorage({ [SS_GYM_PROFILES_KEY]: 'null' }))).toEqual([]);
    expect(loadGymProfiles(quotaStorage())).toEqual([]);
    expect(loadGymProfiles(null as any)).toEqual([]);
  });

  it('load: фильтрует невалидные/builtin/дубли, генерирует отсутствующий id, режет по лимиту', () => {
    const raw = [
      null,
      'строка',
      { id: 'no-name', name: '   ', equipment: ['barbell'] },
      { id: 'no-eq', name: 'Без снарядов', equipment: [] },
      { id: 'bad-eq', name: 'Чужой снаряд', equipment: ['unknown'] },
      { id: BUILTIN_GYM_PROFILES[0].id, name: 'Подмена builtin', equipment: ['barbell'] },
      { id: 'builtin-flag', name: 'Флаг builtin', equipment: ['barbell'], builtin: true },
      { id: 'builtin-name', name: 'только штанга', equipment: ['barbell'] },
      { id: 'gp_ok_1', name: '  Мой   зал ', equipment: ['other', 'barbell', 'мусор', 'barbell'] },
      { id: 'gp_ok_1', name: 'Дубль id', equipment: ['dumbbell'] },
      { id: 'gp_ok_2', name: 'мой зал', equipment: ['dumbbell'] },
      { name: 'Без id', equipment: ['cable'] },
    ];
    const storage = memStorage({ [SS_GYM_PROFILES_KEY]: JSON.stringify(raw) });
    const loaded = loadGymProfiles(storage);
    expect(loaded.map((p) => p.name)).toEqual(['Мой зал', 'Без id']);
    expect(loaded[0]).toEqual({ id: 'gp_ok_1', name: 'Мой зал', equipment: ['barbell', 'other'] });
    expect(loaded[1].id).toMatch(/^gp_[a-z0-9]+_1$/);
    expect(loaded[1].equipment).toEqual(['cable']);
    expect(loaded.every((p) => p.builtin === undefined)).toBe(true);

    // Отсутствующий id генерируется детерминированно.
    const again = loadGymProfiles(
      memStorage({ [SS_GYM_PROFILES_KEY]: JSON.stringify([{ name: 'Без id', equipment: ['cable'] }]) }),
    );
    expect(again[0].id).toBe(loaded[1].id);

    const many = Array.from({ length: SS_GYM_PROFILES_MAX + 7 }, (_, i) => ({
      id: `gp_x_${i + 1}`,
      name: `Профиль ${i + 1}`,
      equipment: ['barbell'],
    }));
    const capped = loadGymProfiles(memStorage({ [SS_GYM_PROFILES_KEY]: JSON.stringify(many) }));
    expect(capped).toHaveLength(SS_GYM_PROFILES_MAX);
    expect(capped[0].id).toBe('gp_x_1');
    expect(capped[capped.length - 1].id).toBe(`gp_x_${SS_GYM_PROFILES_MAX}`);
  });

  it('save: квота/недоступное хранилище/не-массив → false без throw', () => {
    const list: SSGymProfile[] = [{ id: 'gp_a_1', name: 'Мой зал', equipment: ['barbell'] }];
    expect(saveGymProfiles(list, quotaStorage())).toBe(false);
    expect(saveGymProfiles(list, null as any)).toBe(false);
    expect(saveGymProfiles(null as any, memStorage())).toBe(false);
    // После отказа квота-хранилища ничего не «наполовину» записано.
    const storage = memStorage();
    expect(saveGymProfiles(list, storage)).toBe(true);
    expect(loadGymProfiles(storage)).toEqual(list);
  });

  it('работает с глобальным localStorage по умолчанию', () => {
    localStorage.clear();
    const list: SSGymProfile[] = [{ id: 'gp_a_1', name: 'Мой зал', equipment: ['barbell'] }];
    expect(saveGymProfiles(list)).toBe(true);
    expect(localStorage.getItem(SS_GYM_PROFILES_KEY)).toBeTruthy();
    expect(loadGymProfiles()).toEqual(list);
    localStorage.clear();
  });
});

// Спец-ивенты/снаряды, которым нужны йок/камни/лог/сани/мешок/покрышка и т.п.
const HARD_SPECIALTY_IDS = new Set([
  'log_press',
  'axle_press',
  'viking_press',
  'circus_db_press',
  'circus_db_medley',
  'yoke_walk',
  'frame_carry',
  'husafell_carry',
  'conan_wheel',
  'shield_carry',
  'duck_walk',
  'atlas_stone_load',
  'atlas_stone_over_bar',
  'natural_stone_shoulder',
  'stone_lift',
  'sandbag_load',
  'sandbag_over_bar',
  'sandbag_shoulder',
  'sandbag_carry',
  'keg_toss',
  'keg_over_bar',
  'keg_load',
  'tire_flip',
  'truck_pull',
  'arm_over_arm',
  'car_deadlift_18',
  'car_deadlift_side',
  'sled_push_sprint',
  'sled_drag',
  'sled_push',
]);

describe('Волна 16: сборка планов с оборудованием профилей', () => {
  it('все встроенные профили (включая «Только штанга» и «В поездке / минимум») дают непустые сессии; без спецснарядов ивенты заменяются/помечаются', () => {
    for (const profile of BUILTIN_GYM_PROFILES) {
      const equipment = equipmentForGymProfile(profile);
      expect(equipment.length, profile.name).toBeGreaterThan(0);
      for (const mode of ['weightlifting', 'strongman', 'hybrid'] as const) {
        const plan = buildStrengthSportPlan({
          mode,
          goal: 'strength',
          level: 'intermediate',
          weeks: 2,
          daysPerWeek: 3,
          workMax: { ...WM },
          equipment,
        } as any);
        const sessions = plan.weeksData.flatMap((w) => w.sessions);
        expect(sessions.length, `${profile.name}/${mode}: нет сессий`).toBeGreaterThan(0);
        for (const s of sessions) {
          expect(
            s.exercises.length,
            `${profile.name}/${mode}: пустая сессия ${s.sessionTag || ''} нед ${s.week}`,
          ).toBeGreaterThan(0);
        }
        expect(plan.inputSnapshot?.equipment, `${profile.name}/${mode}`).toEqual(equipment);

        // Волна 17: профиль без спецснарядов не оставляет молча йок/камни/лог/сани.
        if (!hasSpecialtyEquipment(equipment) && mode !== 'weightlifting') {
          const exs = sessions.flatMap((s) => s.exercises);
          const hard = exs.filter((e) => HARD_SPECIALTY_IDS.has(e.id));
          expect(
            hard.map((e) => e.id),
            `${profile.name}/${mode}: спец-ивенты без замены`,
          ).toEqual([]);
          for (const e of exs.filter((x) => isStrong(x.id))) {
            // Заменитель — канонический фолбэк-перенос «фермер», штанговые strong-упражнения
            // (deadlift_max/zercher_carry) или явная пометка в комментарии.
            const fallbackCarry = e.id === 'farmers_walk_heavy';
            const barbellOnly = e.id === 'deadlift_max' || e.id === 'zercher_carry';
            const marked = /замена|без снаряда/i.test(e.comment || '');
            expect(fallbackCarry || barbellOnly || marked, `${profile.name}/${mode}: ${e.id} без замены/пометки`).toBe(
              true,
            );
          }
          expect(
            plan.buildWarnings || [],
            `${profile.name}/${mode}: нет предупреждения о замене спецснарядов`,
          ).toContain('Нет спец-снарядов (лог/йок/камни) — стронг-ивенты заменены на штангу/фермер.');
        }
      }
    }
  }, 30000);
});
