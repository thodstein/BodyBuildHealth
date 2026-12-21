/**
 * periodization-habits.test.ts — привычки профиля (he_habits):
 * checked-мутации с read-back, честная квота, стрики по локальным датам,
 * лучшая серия, % за 30 дней, валидация своей привычки, неизменность дефолтов.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HABITS_KEY,
  HABITS_MAX,
  addCustomHabitChecked,
  getHabitStats,
  loadHabits,
  readHabitsResult,
  removeHabitChecked,
  toggleHabitChecked,
  writeHabitsChecked,
} from '../periodization-designer.engine';

function quotaStorage(initial: string | null = null): Storage {
  let value = initial;
  return {
    get length() {
      return value ? 1 : 0;
    },
    clear() {
      value = null;
    },
    getItem() {
      return value;
    },
    key() {
      return null;
    },
    removeItem() {
      value = null;
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
}

function memoryStorage(): Storage {
  let value: string | null = null;
  return {
    get length() {
      return value ? 1 : 0;
    },
    clear() {
      value = null;
    },
    getItem() {
      return value;
    },
    key() {
      return null;
    },
    removeItem() {
      value = null;
    },
    setItem(_key: string, v: string) {
      value = v;
    },
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

// Фиксируем «сегодня» для сценариев с зашитыми датами (локальный полдень — без TZ/полуночных сдвигов).
function freezeToday(iso: { y: number; m: number; d: number }): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso.y, iso.m - 1, iso.d, 12, 0, 0));
}

describe('привычки — движок he_habits', () => {
  it('дефолты не мутируются между чтениями; без ключа persisted=false', () => {
    const a = loadHabits();
    expect(a.length).toBeGreaterThanOrEqual(8);
    a[0].completions.push({ date: '2026-12-20', done: true, notes: '' });
    const b = loadHabits();
    expect(b[0].completions).toEqual([]);
    const r = readHabitsResult(localStorage);
    expect(r.persisted).toBe(false);
    expect(r.damaged).toBe(false);
  });

  it('toggleHabitChecked пишет с read-back и считает серию/лучшую серию/% за 30 дней', () => {
    freezeToday({ y: 2026, m: 12, d: 20 });
    const st = memoryStorage();
    for (const date of ['2026-12-18', '2026-12-19', '2026-12-20']) {
      const res = toggleHabitChecked('water', { date, storage: st });
      expect(res.ok).toBe(true);
    }
    const h = loadHabits(st).find((x) => x.id === 'water')!;
    expect(h.completions.map((c) => c.date)).toEqual(['2026-12-18', '2026-12-19', '2026-12-20']);
    expect(h.streak).toBe(3);
    expect(h.bestStreak).toBe(3);
    expect(h.completionRate).toBe(100);

    // Снятие отметки сегодня — серия всё ещё жива до конца дня (2 дня до вчера).
    const off = toggleHabitChecked('water', { date: '2026-12-20', storage: st });
    expect(off.ok).toBe(true);
    const h2 = loadHabits(st).find((x) => x.id === 'water')!;
    expect(h2.completions.find((c) => c.date === '2026-12-20')?.done).toBe(false);
    expect(h2.streak).toBe(2);
    expect(h2.bestStreak).toBe(3);
  });

  it('серия рвётся при пропуске дня, а лучшая сохраняется по истории', () => {
    freezeToday({ y: 2026, m: 12, d: 20 });
    const st = memoryStorage();
    for (const date of ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-20']) {
      toggleHabitChecked('sleep', { date, storage: st });
    }
    const h = loadHabits(st).find((x) => x.id === 'sleep')!;
    expect(h.streak).toBe(1);
    expect(h.bestStreak).toBe(3);
    // Окно 30 дней: 4 выполнения из 11 дней (10..20) = 36%.
    expect(h.completionRate).toBe(36);
  });

  it('addCustomHabitChecked: валидация имени/дубля/лимита и read-back', () => {
    const st = memoryStorage();
    expect(addCustomHabitChecked('   ', 'health', '', { storage: st, now: 1 })).toMatchObject({
      ok: false,
      error: 'name',
    });
    expect(addCustomHabitChecked('Вода 3л+', 'health', '', { storage: st, now: 1 })).toMatchObject({
      ok: false,
      error: 'duplicate',
    });
    expect(addCustomHabitChecked('Цель', 'health', 'x'.repeat(41), { storage: st, now: 1 })).toMatchObject({
      ok: false,
      error: 'target',
    });
    const ok = addCustomHabitChecked('Прогулка 20 минут', 'recovery', '20 минут', { storage: st, now: 123 });
    expect(ok.ok).toBe(true);
    expect(ok.habits.find((h) => h.name === 'Прогулка 20 минут')).toMatchObject({
      category: 'recovery',
      target: '20 минут',
      streak: 0,
    });
    expect(readHabitsResult(st).habits.some((h) => h.name === 'Прогулка 20 минут')).toBe(true);

    // Лимит: 30 привычек уже есть — новая отклоняется.
    let full = readHabitsResult(st).habits;
    while (full.length < HABITS_MAX) {
      const n = addCustomHabitChecked(`Привычка ${full.length}`, 'health', '', {
        storage: st,
        now: 1000 + full.length,
      });
      expect(n.ok).toBe(true);
      full = n.habits;
    }
    expect(addCustomHabitChecked('Ещё одна', 'health', '', { storage: st, now: 9999 })).toMatchObject({
      ok: false,
      error: 'limit',
    });
  });

  it('квота/сбой записи: ok=false, error=quota, прежние привычки не подменяются', () => {
    const st = quotaStorage();
    const toggle = toggleHabitChecked('water', { date: '2026-12-20', storage: st });
    expect(toggle).toMatchObject({ ok: false, error: 'quota' });
    expect(toggle.habits.find((h) => h.id === 'water')?.completions).toEqual([]);

    const add = addCustomHabitChecked('Новая', 'health', '', { storage: st, now: 1 });
    expect(add).toMatchObject({ ok: false, error: 'quota' });
    expect(add.habits.some((h) => h.name === 'Новая')).toBe(false);

    const addExisting = addCustomHabitChecked('Новая', 'health', '', {
      storage: memoryStorage(),
      now: 1,
    });
    expect(addExisting.ok).toBe(true);
    const quotaWithData = quotaStorage(JSON.stringify(addExisting.habits));
    const remove = removeHabitChecked(addExisting.habits[addExisting.habits.length - 1].id, {
      storage: quotaWithData,
    });
    expect(remove).toMatchObject({ ok: false, error: 'quota' });
  });

  it('removeHabitChecked удаляет и пишет; writeHabitsChecked валидирует массив; битый JSON — damaged', () => {
    const st = memoryStorage();
    const added = addCustomHabitChecked('Удаляемая', 'mindset', '', { storage: st, now: 5 });
    const id = added.habits.find((h) => h.name === 'Удаляемая')!.id;
    const rem = removeHabitChecked(id, { storage: st });
    expect(rem.ok).toBe(true);
    expect(loadHabits(st).some((h) => h.id === id)).toBe(false);
    expect(writeHabitsChecked(null as never, st)).toBe(false);
    expect(writeHabitsChecked('bad' as never, st)).toBe(false);

    st.setItem(HABITS_KEY, '{broken');
    const bad = readHabitsResult(st);
    expect(bad.damaged).toBe(true);
    expect(bad.habits.length).toBeGreaterThanOrEqual(8);
  });

  it('getHabitStats считает сегодняшние отметки и 7-дневную ставку', () => {
    const today = new Date();
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayIso = iso(today);
    toggleHabitChecked('water', { date: todayIso, storage: localStorage });
    const stats = getHabitStats();
    expect(stats.todayCompleted).toBe(1);
    expect(stats.todayTotal).toBe(loadHabits().length);
    expect(stats.weekCompletionRate).toBeGreaterThan(0);
    expect(stats.bestHabit.name).toBe('Вода 3л+');
  });
});
