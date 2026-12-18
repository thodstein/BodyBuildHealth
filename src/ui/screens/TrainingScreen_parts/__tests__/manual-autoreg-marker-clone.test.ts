/**
 * manual-autoreg-marker-clone.test.ts — маркер autoregApplied не наследуется
 * новыми/склонированными неделями и снимается с «грязной» целевой недели.
 */
import { describe, expect, it } from 'vitest';
import { cloneWeekDeep, copySessionToWeek } from '../program-block-ops';
import { resizeProgramWeeks } from '../program-editor-logic';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { UserBlock, UserSession, UserWeek } from '../../../../engines/user-program/user-program.types';
import { applyAutoregToManualProgram } from '../../../../engines/manual-constructor/manual-autoreg.engine';
import type { AutoRegOutput } from '../../../../engines/pro/autoregulation-pro.engine';

function makeSets(n = 5, weight = 100): UserBlock['sets'] {
  return Array.from({ length: n }, () => ({ reps: 8, rir: 2, weight }));
}

function makeBlock(id = 'blk_1', sets = makeSets()): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: 'Жим штанги лёжа',
    muscle: 'chest',
    role: 'primary',
    sets,
  };
}

function makeSession(id = 'ses_1', blocks: UserBlock[] = [makeBlock()]): UserSession {
  return { id, name: `День ${id}`, focus: '', blocks };
}

function makeWeek(
  week: number,
  sessions: UserSession[] = [makeSession(`ses_${week}`)],
  extra: Partial<UserWeek> = {},
): UserWeek {
  return { week, phase: 'accumulation', deload: false, sessions, ...extra };
}

describe('cloneWeekDeep — маркер autoReg не наследуется', () => {
  it('вырезает autoregApplied, но сохраняет остальные поля недели', () => {
    const week = makeWeek(2, undefined, {
      note: 'заметка недели',
      taperApplied: true,
      deloadApplied: false,
      autoregApplied: 'sig-abc',
      armMetadata: { block: 'A' },
    });

    const copy = cloneWeekDeep(week, { weekNumber: 7 });

    expect('autoregApplied' in copy).toBe(false);
    expect(copy.autoregApplied).toBeUndefined();
    expect(copy.week).toBe(7);
    expect(copy.phase).toBe('accumulation');
    expect(copy.deload).toBe(false);
    expect(copy.note).toBe('заметка недели');
    expect(copy.taperApplied).toBe(true);
    expect(copy.deloadApplied).toBe(false);
    expect(copy.armMetadata).toEqual({ block: 'A' });
    expect(copy.sessions[0].blocks[0].sets).not.toBe(week.sessions[0].blocks[0].sets);
    // Исходная неделя не мутирована.
    expect(week.autoregApplied).toBe('sig-abc');

    const scaled = cloneWeekDeep(week, { weekNumber: 8, weightFactor: 1.025 });
    expect('autoregApplied' in scaled).toBe(false);
    expect(scaled.sessions[0].blocks[0].sets[0].weight).toBe(102.5);
  });
});

describe('copySessionToWeek — снимает маркер с изменённой целевой недели', () => {
  it('очищает autoregApplied у целевой недели, не мутируя вход и другие недели', () => {
    const weeks = [
      makeWeek(1, [makeSession('ses_1')], { autoregApplied: 'sig-1' }),
      makeWeek(2, [makeSession('ses_2')], { autoregApplied: 'sig-2' }),
      makeWeek(3, [makeSession('ses_3')], { autoregApplied: 'sig-3' }),
    ];
    const snapshot = JSON.stringify(weeks);

    const out = copySessionToWeek(weeks, 0, 0, 1);

    expect(out).not.toBe(weeks);
    expect('autoregApplied' in out[1]).toBe(false);
    expect(out[1].autoregApplied).toBeUndefined();
    expect(out[1].sessions).toHaveLength(2);
    expect(out[0].autoregApplied).toBe('sig-1');
    expect(out[2].autoregApplied).toBe('sig-3');
    expect(JSON.stringify(weeks)).toBe(snapshot);
  });

  it('ранний возврат (та же неделя) не трогает маркер и возвращает исходный массив', () => {
    const weeks = [
      makeWeek(1, [makeSession('ses_1')], { autoregApplied: 'sig-1' }),
      makeWeek(2, [makeSession('ses_2')], { autoregApplied: 'sig-2' }),
    ];

    const out = copySessionToWeek(weeks, 0, 0, 0);

    expect(out).toBe(weeks);
    expect(out[1].autoregApplied).toBe('sig-2');
  });
});

describe('resizeProgramWeeks + applyAutoregToManualProgram — новые недели без маркера', () => {
  const autoreg: AutoRegOutput = {
    topSetPctMultiplier: 0.95,
    volumeMultiplier: 0.8,
    rirShift: 1,
    deload: false,
    decisions: ['fatigue'],
  };
  const sig1 = JSON.stringify([0.95, 0.8, 1, false]);

  it('добавленные недели без autoregApplied, исходная с маркером; повторный apply меняет только новые', () => {
    const base = createBlank('bb');
    base.meta.weeks = 1;
    base.bb!.weeks = [makeWeek(1, [makeSession('ses_1', [makeBlock('blk_1')])])];

    // Авторегуляция исходной недели: маркер + вес/сеты изменены.
    const applied = applyAutoregToManualProgram(base, 1, 1, autoreg);
    const appliedWeek = applied.bb!.weeks[0];
    expect(appliedWeek.autoregApplied).toBe(sig1);
    expect(appliedWeek.sessions[0].blocks[0].sets).toHaveLength(4); // round(5 × 0.8)
    expect(appliedWeek.sessions[0].blocks[0].sets[0].weight).toBe(95);

    const resized = resizeProgramWeeks(applied, 4);
    const weeks = resized.bb!.weeks;
    expect(weeks).toHaveLength(4);
    expect(resized.meta.weeks).toBe(4);
    expect(weeks[0].autoregApplied).toBe(sig1);
    for (const idx of [1, 2, 3]) {
      expect('autoregApplied' in weeks[idx]).toBe(false);
      expect(weeks[idx].autoregApplied).toBeUndefined();
    }

    // Новая неделя 2 склонирована с обработанного шаблона (+прогрессия веса ×1.025).
    const newWeekBefore = weeks[1];
    const newSetsBefore = newWeekBefore.sessions[0].blocks[0].sets;
    expect(newSetsBefore).toHaveLength(4);
    expect(newSetsBefore[0].weight).toBeGreaterThan(95);

    // Повторный apply тем же выводом: исходная неделя-маркер не тронута,
    // новая неделя 2 получает вывод, делод-неделя 4 пропущена.
    const repeated = applyAutoregToManualProgram(resized, 1, 4, autoreg);
    const after = repeated.bb!.weeks;

    expect(after[0]).toEqual(weeks[0]);
    expect(after[0].autoregApplied).toBe(sig1);
    expect(after[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(after[0].sessions[0].blocks[0].sets[0].weight).toBe(95);

    expect(after[1].autoregApplied).toBe(sig1);
    const newSetsAfter = after[1].sessions[0].blocks[0].sets;
    expect(newSetsAfter).toHaveLength(3); // round(4 × 0.8)
    expect(newSetsAfter[0].weight).toBeLessThan(Number(newSetsBefore[0].weight));

    expect('autoregApplied' in after[3]).toBe(false);
    expect(after[3]).toEqual(weeks[3]);
  });
});
