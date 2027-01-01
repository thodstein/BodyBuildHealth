/**
 * desktop-quick-capture-apply.test.ts — запись разобранного Quick Capture в
 * те же ключи/структуры, что читают экраны (вес, АД, сон, вода, еда, заметки,
 * напоминания, журнал тренировок), undo и честные ошибки (storage/invalid).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseQuickCapture } from '../desktop-quick-capture';
import {
  QUICK_CAPTURE_STORAGE_KEYS,
  applyQuickCapture,
  type QuickCaptureStorage,
} from '../desktop-quick-capture-apply';
import { localIsoDate } from '../local-date';
import { getBpEntries } from '../bp-hr-data';
import { getWeightLog } from '../../engines/profile-store';
import { readCoachNotes } from '../../engines/coach/coach-notes.engine';
import {
  addExerciseToSession,
  getISOWeekNumber,
  getWorkoutStats,
  loadActiveSession,
  loadSessions,
  logSet,
  saveSessions,
  startSession,
} from '../../engines/workout-logger.engine';
import { loadDesktopHomeData } from '../desktop-home-data';
import { getDayV2 } from '../../ui/screens/NutritionScreen_parts/diary-storage-v2';

const NOW = new Date(2027, 0, 15, 9, 30, 0).getTime();
const TODAY = localIsoDate(new Date(NOW));

function memoryStorage(initial: Record<string, string> = {}): QuickCaptureStorage & {
  raw: (key: string) => string | null;
  dump: () => Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    raw: (key) => (map.has(key) ? (map.get(key) as string) : null),
    dump: () => Object.fromEntries(map.entries()),
  };
}

function apply(text: string, storage: QuickCaptureStorage, now: number = NOW) {
  return applyQuickCapture(parseQuickCapture(text), { now, storage });
}

beforeEach(() => {
  localStorage.clear();
});

describe('desktop-quick-capture-apply: shared contract', () => {
  it('1. ошибки разбора пробрасываются как ошибки apply, storage не трогается', () => {
    const storage = memoryStorage();
    expect(applyQuickCapture(parseQuickCapture('   '), { storage })).toEqual({
      ok: false,
      error: 'empty',
    });
    expect(applyQuickCapture(parseQuickCapture('просто текст'), { storage })).toEqual({
      ok: false,
      error: 'unknown',
    });
    expect(applyQuickCapture(parseQuickCapture('вес 500'), { storage })).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(applyQuickCapture({ ok: false, kind: 'weight', raw: 'x', error: 'invalid' }, { storage })).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(storage.dump()).toEqual({});
  });

  it('1b. D-31: все 8 видов сохраняются; неизвестный kind → invalid (ветки unsupported нет)', () => {
    const samples: Array<[string, string]> = [
      ['вес 82,5', 'weight'],
      ['давление 120/80 пульс 64', 'bp'],
      ['сон 7.5', 'sleep'],
      ['вода 300', 'water'],
      ['еда 300 ккал', 'meal'],
      ['заметка: идея для тренировки', 'note'],
      ['напомнить позвонить тренеру', 'reminder'],
      ['тренировка: жим лёжа 5x5', 'workout'],
    ];
    for (const [text, kind] of samples) {
      const res = applyQuickCapture(parseQuickCapture(text), { now: NOW, storage: memoryStorage() });
      expect(res.ok, `${kind}: ${text}`).toBe(true);
      if (res.ok) expect(res.kind).toBe(kind);
    }
    const bad = applyQuickCapture(
      { ok: true, kind: 'weight', raw: 'x', payload: { kind: 'mystery' } } as unknown as Parameters<
        typeof applyQuickCapture
      >[0],
      { now: NOW, storage: memoryStorage() },
    );
    expect(bad).toEqual({ ok: false, error: 'invalid' });
  });
});

describe('desktop-quick-capture-apply: тренировка', () => {
  afterEach(() => {
    localStorage.removeItem(QUICK_CAPTURE_STORAGE_KEYS.workout);
    localStorage.removeItem('he_workout_active_v1');
    localStorage.removeItem('he_workout_log_trimmed');
  });

  it('2. создаёт сессию в he_workout_log_v2: focus = текст, дата = сегодня, 0 упражнений/подходов', () => {
    const result = apply('тренировка: жим лёжа 5x5', localStorage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.kind).toBe('workout');
    expect(result.summaryRu).toContain('Тренировка: жим лёжа 5x5');
    expect(result.summaryEn).toContain('Workout: жим лёжа 5x5');

    const raw = JSON.parse(localStorage.getItem(QUICK_CAPTURE_STORAGE_KEYS.workout) || 'null');
    expect(Array.isArray(raw)).toBe(true);
    expect(raw).toHaveLength(1);

    const sessions = loadSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      focus: 'жим лёжа 5x5',
      date: TODAY,
      startTime: '09:30',
      exercises: [],
      totalVolume: 0,
      totalSets: 0,
      totalReps: 0,
      avgIntensity: 0,
      prCount: 0,
      durationMin: 0,
      weekNumber: getISOWeekNumber(TODAY),
    });
    expect(sessions[0].sessionId).toMatch(/^sess_/);
    expect(loadActiveSession()).toBeNull();
    expect(localStorage.getItem('he_workout_active_v1')).toBeNull();

    const stats = getWorkoutStats();
    expect(stats).toMatchObject({
      totalSessions: 1,
      totalVolume: 0,
      totalSets: 0,
      totalReps: 0,
      prCount: 0,
      bestLifts: {},
      exerciseFrequency: {},
    });
    const home = loadDesktopHomeData(new Date(NOW));
    expect(home.workout).toEqual({
      weekSessions: 1,
      weekVolumeKg: 0,
      trainedToday: true,
      lastSession: { date: TODAY, focus: 'жим лёжа 5x5', totalVolume: 0, durationMin: 0 },
    });
  });

  it('2b. не теряет прежние сессии и объём/1RM; undo возвращает прежний список', () => {
    let old = startSession('Силовая', 1);
    old = addExerciseToSession(old, { id: 'bench', name: 'Жим лёжа', pattern: 'push', muscleGroup: 'chest' });
    old = logSet(old, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
    old = { ...old, sessionId: 'sess_old', date: '2027-01-14', startTime: '18:00', endTime: '19:00', durationMin: 60 };
    saveSessions([old]);
    const beforeSessions = loadSessions();
    const beforeStats = getWorkoutStats();
    const activeRaw = JSON.stringify({ ...old, sessionId: 'sess_live' });
    localStorage.setItem('he_workout_active_v1', activeRaw);

    const result = apply('тренировка: кардио 30 мин', localStorage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');

    const after = loadSessions();
    expect(after).toHaveLength(2);
    expect(after.some((session) => session.sessionId === 'sess_old')).toBe(true);
    const added = after.find((session) => session.sessionId !== 'sess_old');
    expect(added).toMatchObject({ focus: 'кардио 30 мин', date: TODAY, exercises: [], totalVolume: 0 });
    expect(after[0].sessionId).toBe(added?.sessionId);

    const afterStats = getWorkoutStats();
    expect(afterStats.totalSessions).toBe(beforeStats.totalSessions + 1);
    expect(afterStats.totalVolume).toBe(beforeStats.totalVolume);
    expect(afterStats.totalSets).toBe(beforeStats.totalSets);
    expect(afterStats.totalReps).toBe(beforeStats.totalReps);
    expect(afterStats.bestLifts).toEqual(beforeStats.bestLifts);
    expect(afterStats.prCount).toBe(beforeStats.prCount);

    // Живая (незавершённая) тренировка пользователя не тронута.
    expect(localStorage.getItem('he_workout_active_v1')).toBe(activeRaw);
    expect(loadActiveSession()?.sessionId).toBe('sess_live');

    result.undo();
    expect(loadSessions()).toEqual(beforeSessions);
    expect(localStorage.getItem('he_workout_active_v1')).toBe(activeRaw);
  });

  it('2c. undo без прежних сессий оставляет журнал пустым', () => {
    const result = apply('тренировка: растяжка', localStorage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(loadSessions()).toHaveLength(1);
    result.undo();
    expect(loadSessions()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(QUICK_CAPTURE_STORAGE_KEYS.workout) || '[]')).toEqual([]);
    expect(localStorage.getItem('he_workout_active_v1')).toBeNull();
  });

  it('2d. пустой текст → invalid и журнал не создаётся; длинный текст обрезается до 500', () => {
    const empty = applyQuickCapture(
      { ok: true, kind: 'workout', raw: 'тренировка:', payload: { kind: 'workout', text: '   ' } },
      { now: NOW, storage: localStorage },
    );
    expect(empty).toEqual({ ok: false, error: 'invalid' });
    expect(localStorage.getItem(QUICK_CAPTURE_STORAGE_KEYS.workout)).toBeNull();

    const parsed = parseQuickCapture(`тренировка: ${'А'.repeat(650)}`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('expected parse ok');
    const result = applyQuickCapture(parsed, { now: NOW, storage: localStorage });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(loadSessions()[0].focus).toHaveLength(500);
    expect(result.summaryRu).toContain('…');
  });

  it('2e. две записи в один timestamp получают разные sessionId', () => {
    const first = apply('тренировка: первая', localStorage);
    const second = apply('тренировка: вторая', localStorage);
    expect(first.ok && second.ok).toBe(true);
    const ids = loadSessions().map((session) => session.sessionId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(ids).toEqual([`sess_${NOW}_2`, `sess_${NOW}`]);
  });

  it('2f. отказ записи журнала (quota) → storage, прежние сессии целы', () => {
    const previous = { ...startSession('Старая', 1), sessionId: 'sess_keep', date: '2027-01-14', startTime: '18:00' };
    saveSessions([previous]);
    const before = loadSessions();
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      expect(apply('тренировка: не запишется', localStorage)).toEqual({ ok: false, error: 'storage' });
    } finally {
      spy.mockRestore();
    }
    expect(loadSessions()).toEqual(before);
    expect(localStorage.getItem('he_workout_active_v1')).toBeNull();
  });
});

describe('desktop-quick-capture-apply: вес', () => {
  it('3. пишет в he_weight_log и читается getWeightLog; новые даты сортируются по возрастанию', () => {
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2027-01-10', weight: 81.2 },
        { date: TODAY, weight: 80, timeOfDay: 'morning', notes: 'замер' },
      ]),
    );
    const result = apply('вес 82,5', localStorage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.kind).toBe('weight');
    expect(result.summaryRu).toContain('82,5');
    expect(result.summaryEn).toContain('82.5');

    const rows = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
    expect(rows).toEqual([
      { date: '2027-01-10', weight: 81.2 },
      { date: TODAY, weight: 82.5, timeOfDay: 'morning', notes: 'замер' },
    ]);
    expect(getWeightLog().find((entry) => entry.date === TODAY)?.weight).toBe(82.5);

    const beforeUndo = localStorage.getItem('he_weight_log');
    result.undo();
    expect(localStorage.getItem('he_weight_log')).not.toBe(beforeUndo);
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')[1].weight).toBe(80);
  });

  it('4. undo возвращает отсутствие ключа, если записи веса не было', () => {
    const storage = memoryStorage();
    const result = apply('weight 91.2 kg', storage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(JSON.parse(storage.raw(QUICK_CAPTURE_STORAGE_KEYS.weight) || '[]')).toEqual([{ date: TODAY, weight: 91.2 }]);
    result.undo();
    expect(storage.raw(QUICK_CAPTURE_STORAGE_KEYS.weight)).toBeNull();
  });
});

describe('desktop-quick-capture-apply: давление', () => {
  it('5. пишет BPEntry в he_bp_diary (с пульсом и без), читается getBpEntries', () => {
    const first = apply('давление 120/80 пульс 64', localStorage);
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error('expected ok');
    expect(first.kind).toBe('bp');
    expect(first.summaryRu).toContain('120/80');
    const entries = getBpEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      date: TODAY,
      timestamp: NOW,
      systolic: 120,
      diastolic: 80,
      hr: 64,
      symptoms: [],
    });
    expect(typeof entries[0].id).toBe('string');
    expect((entries[0].id as string).length).toBeGreaterThan(0);

    const withoutPulse = apply('bp 135-85', localStorage, NOW + 60000);
    expect(withoutPulse.ok).toBe(true);
    const all = getBpEntries();
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ systolic: 135, diastolic: 85, hr: 0, timestamp: NOW + 60000 });

    // undo снимка второй записи возвращает состояние после первой
    if (!withoutPulse.ok) throw new Error('expected ok');
    withoutPulse.undo();
    expect(getBpEntries()).toHaveLength(1);
    expect(getBpEntries()[0].systolic).toBe(120);
    // undo первой возвращает отсутствие ключа (снимок до неё)
    first.undo();
    expect(getBpEntries()).toHaveLength(0);
  });

  it('6. undo восстанавливает прежнее сырое значение he_bp_diary (включая битый JSON)', () => {
    const storage = memoryStorage({ [QUICK_CAPTURE_STORAGE_KEYS.bp]: '{broken' });
    const result = apply('давление 130/85 пульс 70', storage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(JSON.parse(storage.raw(QUICK_CAPTURE_STORAGE_KEYS.bp) || '[]')).toHaveLength(1);
    result.undo();
    expect(storage.raw(QUICK_CAPTURE_STORAGE_KEYS.bp)).toBe('{broken');
  });
});

describe('desktop-quick-capture-apply: сон', () => {
  it('7. пишет {date, hours} в he_sleep_diary; существующая запись дня сохраняет остальные поля', () => {
    const storage = memoryStorage({
      he_sleep_diary: JSON.stringify([
        { date: TODAY, hours: 6, quality: 5, bedtime: '22:30', notes: 'хорошо' },
        { date: '2027-01-14', hours: 7, quality: 4 },
      ]),
    });
    const result = apply('сон 7.5', storage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.kind).toBe('sleep');
    expect(result.summaryRu).toContain('7,5');
    expect(result.summaryEn).toContain('7.5');
    expect(JSON.parse(storage.raw('he_sleep_diary') || '[]')).toEqual([
      { date: TODAY, hours: 7.5, quality: 5, bedtime: '22:30', notes: 'хорошо' },
      { date: '2027-01-14', hours: 7, quality: 4 },
    ]);
    result.undo();
    expect(JSON.parse(storage.raw('he_sleep_diary') || '[]')[0].hours).toBe(6);
  });

  it('8. новая запись дня — только дата и часы (остальное достраивает экран)', () => {
    const storage = memoryStorage();
    const result = apply('sleep 6 h', storage);
    expect(result.ok).toBe(true);
    expect(JSON.parse(storage.raw('he_sleep_diary') || '[]')).toEqual([{ date: TODAY, hours: 6 }]);
  });
});

describe('desktop-quick-capture-apply: вода', () => {
  it('9. добавляет мл в he_water_log за сегодня, кап 10000 мл/день, событие he-water-updated', () => {
    const storage = memoryStorage({
      he_water_log: JSON.stringify([
        { date: '2027-01-14', amountMl: 2000 },
        { date: TODAY, amountMl: 200 },
      ]),
    });
    let events = 0;
    const listener = () => {
      events += 1;
    };
    window.addEventListener('he-water-updated', listener);
    try {
      const result = apply('вода 300', storage);
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.kind).toBe('water');
      expect(result.summaryRu).toContain('300');
      expect(result.summaryEn).toContain('300');
      expect(JSON.parse(storage.raw('he_water_log') || '[]')).toEqual([
        { date: '2027-01-14', amountMl: 2000 },
        { date: TODAY, amountMl: 500 },
      ]);
      expect(events).toBe(1);
      result.undo();
      expect(JSON.parse(storage.raw('he_water_log') || '[]')[1].amountMl).toBe(200);
    } finally {
      window.removeEventListener('he-water-updated', listener);
    }
  });

  it('10. новый день/полулитры/кап: legacy-объект переносится в массив, кап не превышается', () => {
    const legacy = memoryStorage({ he_water_log: JSON.stringify({ date: '2027-01-14', amountMl: 900 }) });
    const first = apply('0,5 л', legacy);
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error('expected ok');
    expect(JSON.parse(legacy.raw('he_water_log') || '[]')).toEqual([
      { date: '2027-01-14', amountMl: 900 },
      { date: TODAY, amountMl: 500 },
    ]);

    const capped = memoryStorage({ he_water_log: JSON.stringify([{ date: TODAY, amountMl: 9900 }]) });
    const result = apply('вода 300', capped);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(JSON.parse(capped.raw('he_water_log') || '[]')[0].amountMl).toBe(10000);
    expect(result.summaryRu).toContain('100');
    expect(result.summaryEn).toContain('100');

    const full = memoryStorage({ he_water_log: JSON.stringify([{ date: TODAY, amountMl: 10000 }]) });
    expect(apply('вода 300', full)).toEqual({ ok: false, error: 'invalid' });
  });
});

describe('desktop-quick-capture-apply: приём пищи', () => {
  it('11. пишет DiaryMealItem в nutrition_diary_v2 (канон экрана), читается getDayV2, undo возвращает сырьё', () => {
    const before = JSON.stringify({
      '2027-01-14': { meals: { Обед: [{ name: 'Рис', kcal: 200, p: 4, f: 1, c: 43, qty: 150 }] } },
      [TODAY]: {
        meals: { Завтрак: [{ name: 'Яйца', kcal: 100, p: 9, f: 7, c: 1, qty: 100 }] },
        mealNotes: { Завтрак: 'надо' },
      },
      __version: 2,
    });
    localStorage.setItem('nutrition_diary_v2', before);
    const result = apply('еда 450 ккал 40 б 20 ж 55 у', localStorage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.kind).toBe('meal');
    expect(result.summaryRu).toContain('450');
    expect(result.summaryRu).toContain('Б 40');
    expect(result.summaryEn).toContain('P 40 g');

    const raw = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    expect(raw.__version).toBe(2);
    expect(raw['2027-01-14']).toEqual({
      meals: { Обед: [{ name: 'Рис', kcal: 200, p: 4, f: 1, c: 43, qty: 150 }] },
    });
    expect(raw[TODAY].mealNotes).toEqual({ Завтрак: 'надо' });
    expect(raw[TODAY].meals['Завтрак']).toHaveLength(2);
    expect(raw[TODAY].meals['Завтрак'][1]).toMatchObject({
      name: 'Быстрые макросы (450 ккал)',
      qty: 100,
      kcal: 450,
      p: 40,
      f: 20,
      c: 55,
      category: 'quick_macros',
      time: '09:30',
      source: 'manual',
    });

    // Экранный ридер diary-storage-v2 видит запись в том же дне
    const day = getDayV2(TODAY);
    expect(day?.meals['Завтрак']).toHaveLength(2);
    expect(day?.meals['Завтрак'][1].name).toBe('Быстрые макросы (450 ккал)');

    result.undo();
    expect(localStorage.getItem('nutrition_diary_v2')).toBe(before);
  });

  it('12. именованный приём пищи сохраняет имя; приём по времени суток; отсутствующие макросы → 0', () => {
    const storage = memoryStorage();
    const evening = new Date(2027, 0, 15, 20, 0, 0).getTime();
    const named = apply('meal 520 kcal chicken protein 45 fat 12 carbs 30', storage, evening);
    expect(named.ok).toBe(true);
    let data = JSON.parse(storage.raw('nutrition_diary_v2') || '{}');
    expect(data[TODAY].meals['Ужин'][0]).toMatchObject({
      name: 'chicken',
      qty: 100,
      kcal: 520,
      p: 45,
      f: 12,
      c: 30,
      time: '20:00',
    });

    const onlyKcal = apply('еда 300 ккал', storage, NOW);
    expect(onlyKcal.ok).toBe(true);
    data = JSON.parse(storage.raw('nutrition_diary_v2') || '{}');
    expect(data[TODAY].meals['Завтрак'][0]).toMatchObject({
      name: 'Быстрые макросы (300 ккал)',
      kcal: 300,
      p: 0,
      f: 0,
      c: 0,
      time: '09:30',
    });
  });

  it('12b. если nutrition_diary_v2 ещё нет, база берётся из legacy nutrition_diary (без его удаления)', () => {
    const legacy = JSON.stringify({
      '2027-01-14': { meals: { Обед: [{ name: 'Рис', kcal: 200, p: 4, f: 1, c: 43 }] } },
    });
    const storage = memoryStorage({ nutrition_diary: legacy });
    const result = apply('еда 300 ккал', storage);
    expect(result.ok).toBe(true);
    const data = JSON.parse(storage.raw('nutrition_diary_v2') || '{}');
    expect(data.__version).toBe(2);
    expect(data['2027-01-14'].meals['Обед']).toHaveLength(1);
    expect(data[TODAY].meals['Завтрак'][0].kcal).toBe(300);
    expect(storage.raw('nutrition_diary')).toBe(legacy);
    result.undo();
    expect(storage.raw('nutrition_diary_v2')).toBeNull();
    expect(storage.raw('nutrition_diary')).toBe(legacy);
  });
});

describe('desktop-quick-capture-apply: заметки и напоминания', () => {
  it('13. заметка пишется в he_coach_notes через движок (title/body), undo возвращает прежнее', () => {
    const storage = memoryStorage();
    const result = apply('заметка: идея для тренировки', storage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.kind).toBe('note');
    expect(result.summaryRu).toContain('идея для тренировки');
    expect(result.summaryEn).toContain('идея для тренировки');

    const raw = storage.raw('he_coach_notes') as string;
    const doc = JSON.parse(raw);
    expect(doc.version).toBe(1);
    expect(doc.items).toHaveLength(1);
    expect(doc.items[0]).toMatchObject({ title: 'идея для тренировки', body: '', dueAt: null });
    const store = readCoachNotes(storage);
    expect(store.items).toHaveLength(1);
    expect(store.items[0].title).toBe('идея для тренировки');

    result.undo();
    expect(storage.raw('he_coach_notes')).toBeNull();
  });

  it('14. длинная заметка (>120 символов) сохраняет полный текст в теле, существующие заметки не теряются', () => {
    const longText = 'О'.repeat(150);
    const storage = memoryStorage({
      he_coach_notes: JSON.stringify({
        version: 1,
        items: [
          {
            id: 'n_old',
            title: 'Старая',
            body: 'B',
            athleteId: null,
            week: null,
            pinned: false,
            dueAt: null,
            priority: 'normal',
            createdAt: '2027-01-01T10:00:00.000Z',
            updatedAt: '2027-01-01T10:00:00.000Z',
          },
        ],
      }),
    });
    const result = apply(`заметка: ${longText}`, storage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const store = readCoachNotes(storage);
    expect(store.items).toHaveLength(2);
    const added = store.items.find((note) => note.id !== 'n_old');
    expect(added?.title).toBe('О'.repeat(120));
    expect(added?.body).toBe(longText);
    result.undo();
    expect(readCoachNotes(storage).items).toHaveLength(1);
  });

  it('15. напоминание → заметка со сроком dueAt = сегодня (время по глобальному noteTime)', () => {
    const storage = memoryStorage();
    const result = apply('напомнить позвонить тренеру', storage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.kind).toBe('reminder');
    expect(result.summaryRu).toContain('позвонить тренеру');
    const store = readCoachNotes(storage);
    expect(store.items).toHaveLength(1);
    expect(store.items[0]).toMatchObject({
      title: 'позвонить тренеру',
      body: '',
      dueAt: TODAY,
    });
    expect(store.items[0].remindTime ?? null).toBeNull();
    result.undo();
    expect(storage.raw('he_coach_notes')).toBeNull();
  });
});

describe('desktop-quick-capture-apply: честные ошибки хранилища', () => {
  it('16. quota/запрет записи → ok:false storage, прежнее значение цело', () => {
    const base = memoryStorage({
      [QUICK_CAPTURE_STORAGE_KEYS.weight]: JSON.stringify([{ date: '2027-01-10', weight: 80 }]),
    });
    const failing: QuickCaptureStorage = {
      getItem: (key) => base.getItem(key),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const before = base.raw(QUICK_CAPTURE_STORAGE_KEYS.weight);
    expect(applyQuickCapture(parseQuickCapture('вес 82,5'), { now: NOW, storage: failing })).toEqual({
      ok: false,
      error: 'storage',
    });
    expect(base.raw(QUICK_CAPTURE_STORAGE_KEYS.weight)).toBe(before);
  });

  it('17. молчаливый setItem (read-back не совпал) → storage, прежнее значение восстановлено', () => {
    const base = memoryStorage();
    const silent: QuickCaptureStorage = {
      getItem: (key) => base.getItem(key),
      setItem: () => {
        /* WebView молча проигнорировал запись */
      },
    };
    expect(applyQuickCapture(parseQuickCapture('вода 300'), { now: NOW, storage: silent })).toEqual({
      ok: false,
      error: 'storage',
    });
    expect(base.dump()).toEqual({});
  });

  it('18. заметки при переполненном хранилище → storage, прежние заметки целы', () => {
    const store = memoryStorage();
    const result = apply('заметка: первая', store);
    expect(result.ok).toBe(true);
    const before = store.raw('he_coach_notes');
    const failing: QuickCaptureStorage = {
      getItem: (key) => store.getItem(key),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(applyQuickCapture(parseQuickCapture('заметка: вторая'), { now: NOW, storage: failing })).toEqual({
      ok: false,
      error: 'storage',
    });
    expect(store.raw('he_coach_notes')).toBe(before);
  });
});
