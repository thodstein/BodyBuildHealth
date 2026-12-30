import { beforeEach, describe, expect, it } from 'vitest';
import {
  getProgramsV2,
  getProgramsV2ByDays,
  getProgramsV2ByGoal,
  getProgramsV2ByLevel,
  PROGRAM_LIBRARY_V2,
} from '../program-library-v2.engine';
import { getAllPrograms } from '../../complete-program-library.engine';
import {
  cloneFromLibrary,
  isUserProgramShape,
  loadUserPrograms,
  trySaveUserProgram,
} from '../../user-program/program-store';
import { serializeProgramExport } from '../program-export.engine';

const ALLOWED_GOALS = ['strength', 'hypertrophy', 'powerlifting', 'bodybuilding', 'athletic', 'rehab', 'peaking'];
const ALLOWED_LEVELS = ['beginner', 'intermediate', 'advanced'];

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('program-library-v2: шаблоны библиотеки v2', () => {
  it('минимум 5 шаблонов: GZCLP, nSuns 5/3/1 LP, PPL 6, Upper/Lower 4, RP-стиль', () => {
    const list = getProgramsV2();
    expect(list.length).toBeGreaterThanOrEqual(5);
    const names = list.map((p) => p.name.toLowerCase()).join(' | ');
    expect(names).toContain('gzclp');
    expect(names).toContain('nsuns');
    expect(names).toContain('ppl');
    expect(names).toContain('upper/lower');
    expect(names).toContain('rp');
    // id v2 имеют префикс lib2_ и не конфликтуют с базовой библиотекой
    const baseIds = new Set(getAllPrograms().map((p) => p.id));
    for (const p of list) {
      expect(p.id.startsWith('lib2_')).toBe(true);
      expect(baseIds.has(p.id)).toBe(false);
    }
  });

  it('все шаблоны валидны: уникальные id, 1..7 дней, упражнения с подходами/повторами, непустые имена и sourceNote', () => {
    const list = getProgramsV2();
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
    expect(new Set(list.map((p) => p.name)).size).toBe(list.length);

    for (const p of list) {
      expect(p.name.trim().length).toBeGreaterThan(0);
      expect(p.description.trim().length).toBeGreaterThan(0);
      expect(p.sourceNote.trim().length).toBeGreaterThan(0);
      expect(p.sourceNote).toMatch(/не официальн|по мотивам/i);
      expect(ALLOWED_GOALS).toContain(p.goal);
      expect(ALLOWED_LEVELS).toContain(p.level);
      expect(p.daysPerWeek).toBeGreaterThanOrEqual(1);
      expect(p.daysPerWeek).toBeLessThanOrEqual(7);
      expect(p.durationWeeks).toBeGreaterThanOrEqual(1);
      expect(p.weeks).toHaveLength(p.durationWeeks);

      for (const week of p.weeks) {
        expect(week.days.length).toBeGreaterThanOrEqual(1);
        expect(week.days.length).toBeLessThanOrEqual(7);
        expect(week.days).toHaveLength(p.daysPerWeek);
        week.days.forEach((day, di) => {
          expect(day.day).toBe(di + 1);
          expect(day.name.trim().length).toBeGreaterThan(0);
          expect(day.focus.trim().length).toBeGreaterThan(0);
          expect(day.exercises.length).toBeGreaterThanOrEqual(1);
          for (const ex of day.exercises) {
            expect(ex.name.trim().length).toBeGreaterThan(0);
            expect(ex.sets).toBeGreaterThanOrEqual(1);
            expect(String(ex.reps).trim().length).toBeGreaterThan(0);
            // RPE/RIR — только из существующих диапазонов библиотеки (RPE 6–9.5, RIR 0–5).
            expect(ex.rpe).toBeGreaterThanOrEqual(6);
            expect(ex.rpe).toBeLessThanOrEqual(9.5);
            expect(ex.rir).toBeGreaterThanOrEqual(0);
            expect(ex.rir).toBeLessThanOrEqual(5);
            expect(ex.restSec).toBeGreaterThan(0);
            expect(ex.notes.trim().length).toBeGreaterThan(0);
            expect(ex.progression.trim().length).toBeGreaterThan(0);
          }
        });
      }
    }
  });

  it('GZCLP: 4 дня, в первом дне есть T1/T2/T3-схема; RP-стиль: 3–5 дней и делод на последней неделе', () => {
    const gzclp = getProgramsV2().find((p) => p.id === 'lib2_gzclp')!;
    expect(gzclp.daysPerWeek).toBe(4);
    expect(gzclp.goal).toBe('strength');
    expect(gzclp.level).toBe('beginner');
    const day1 = gzclp.weeks[0].days[0];
    const day1Text = day1.exercises.map((e) => `${e.name} ${e.notes} ${e.progression}`).join(' ');
    expect(day1Text).toContain('T1');
    expect(day1Text).toContain('T2');
    expect(day1Text).toContain('T3');

    const rp = getProgramsV2().find((p) => p.id === 'lib2_rp_hypertrophy')!;
    expect(rp.daysPerWeek).toBeGreaterThanOrEqual(3);
    expect(rp.daysPerWeek).toBeLessThanOrEqual(5);
    expect(rp.durationWeeks).toBeGreaterThanOrEqual(4);
    expect(rp.durationWeeks).toBeLessThanOrEqual(6);
    expect(rp.weeks[rp.weeks.length - 1].deload).toBe(true);
    // Объёмная прогрессия: объём растёт от первой недели к последней до делода.
    expect(rp.weeks[3].volumeMultiplier).toBeGreaterThan(rp.weeks[0].volumeMultiplier);
    expect(rp.weeks[4].volumeMultiplier).toBeLessThan(rp.weeks[3].volumeMultiplier);
  });

  it('фильтры по цели, уровню и дням работают', () => {
    expect(getProgramsV2ByGoal('strength').map((p) => p.id)).toEqual(
      expect.arrayContaining(['lib2_gzclp', 'lib2_nsuns_531_4d']),
    );
    expect(getProgramsV2ByGoal('hypertrophy').map((p) => p.id)).toEqual(
      expect.arrayContaining(['lib2_ppl6_hypertrophy', 'lib2_ul4_strength_hypertrophy', 'lib2_rp_hypertrophy']),
    );
    expect(getProgramsV2ByGoal('nonexistent')).toEqual([]);

    expect(getProgramsV2ByLevel('beginner').map((p) => p.id)).toEqual(['lib2_gzclp']);
    expect(getProgramsV2ByLevel('advanced').map((p) => p.id)).toEqual(['lib2_ppl6_hypertrophy']);
    expect(getProgramsV2ByLevel('intermediate').length).toBeGreaterThanOrEqual(3);
    expect(getProgramsV2ByLevel('unknown')).toEqual([]);

    expect(getProgramsV2ByDays(4).map((p) => p.id)).toEqual(
      expect.arrayContaining([
        'lib2_gzclp',
        'lib2_nsuns_531_4d',
        'lib2_ul4_strength_hypertrophy',
        'lib2_rp_hypertrophy',
      ]),
    );
    expect(getProgramsV2ByDays(4).map((p) => p.id)).not.toContain('lib2_ppl6_hypertrophy');
    expect(getProgramsV2ByDays(6).map((p) => p.id)).toEqual(['lib2_ppl6_hypertrophy']);
    expect(getProgramsV2ByDays(2)).toEqual([]);
    expect(PROGRAM_LIBRARY_V2).toBe(getProgramsV2());
  });

  it('клон RP v2 сохраняет объёмную прогрессию недель (заметки) и provenance sourceNote в meta/экспорте', () => {
    const rp = getProgramsV2().find((p) => p.id === 'lib2_rp_hypertrophy')!;
    const cloned = cloneFromLibrary(rp);
    const weeks = cloned.bb!.weeks;
    expect(weeks).toHaveLength(5);
    // Недели 1–4 больше не «схлопываются»: заметки с множителями объёма различаются.
    expect(weeks[0].note).toContain('объём ×1');
    expect(weeks[1].note).toContain('объём ×1.1');
    expect(weeks[2].note).toContain('объём ×1.2');
    expect(weeks[3].note).toContain('объём ×1.3');
    expect(new Set(weeks.slice(0, 4).map((w) => w.note)).size).toBe(4);
    // Заметка прогрессии видна и в первой рабочей сессии недели.
    expect(weeks[1].sessions[0].note).toContain('объём ×1.1');
    // Делодная неделя 5 отмечена.
    expect(weeks[4].deload).toBe(true);
    expect(weeks[4].note).toContain('делод');
    // Provenance: sourceNote и модель прогрессии в meta.notes, тег v2.
    expect(cloned.meta.notes).toContain(rp.sourceNote);
    expect(cloned.meta.notes).toContain('Прогрессия:');
    expect(cloned.meta.tags).toContain('библиотека v2');
    // Экспорт программы содержит provenance.
    const exported = serializeProgramExport(cloned, '2026-12-30T00:00:00.000Z');
    expect(exported).toContain('Шаблон по мотивам RP-стиля');
    // Клон валиден и сохраняется.
    expect(isUserProgramShape(cloned)).toBe(true);
    expect(trySaveUserProgram(cloned, 'Клонировано из библиотеки v2').ok).toBe(true);
  });

  it('clone → edit → apply: шаблон v2 клонируется в UserProgram, редактируется и сохраняется', () => {
    const gzclp = getProgramsV2().find((p) => p.id === 'lib2_gzclp')!;
    const cloned = cloneFromLibrary(gzclp);
    expect(isUserProgramShape(cloned)).toBe(true);
    expect(cloned.meta.source).toBe('cloned_library');
    expect(cloned.meta.parentId).toBe('lib2_gzclp');
    expect(cloned.meta.title).toContain('GZCLP');
    expect(cloned.bb?.weeks).toHaveLength(gzclp.durationWeeks);
    expect(cloned.bb?.weeks[0].sessions).toHaveLength(gzclp.daysPerWeek);
    expect(cloned.bb?.weeks[0].sessions[0].blocks.length).toBeGreaterThan(0);

    // edit: меняем название, повторы/вес первого подхода
    cloned.meta.title = 'GZCLP — моя правка';
    const firstSet = cloned.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    firstSet.reps = 5;
    firstSet.weight = 60;

    const saved = trySaveUserProgram(cloned, 'Клонировано из библиотеки v2');
    expect(saved.ok).toBe(true);
    const stored = loadUserPrograms().find((p) => p.meta.id === cloned.meta.id);
    expect(stored).toBeTruthy();
    expect(stored!.meta.title).toBe('GZCLP — моя правка');
    expect(stored!.bb!.weeks[0].sessions[0].blocks[0].sets[0].reps).toBe(5);
    expect(stored!.bb!.weeks[0].sessions[0].blocks[0].sets[0].weight).toBe(60);
  });
});
