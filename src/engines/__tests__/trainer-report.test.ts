import { describe, it, expect } from 'vitest';
import { buildAiSummaryJson, buildTrainerMarkdownReport } from '../../ui/screens/TrainingScreen_parts/trainer-report';
import type { WorkoutLog } from '../../core/types';

function mk(date: string, weight: number, reps: number, duration = 60): WorkoutLog {
  return {
    id: date,
    date,
    duration,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: `${date}_ex`,
        date,
        exerciseId: 'bench',
        exerciseName: 'Жим штанги лёжа',
        sets: [{ weight, reps, rir: 2 }],
        totalVolume: weight * reps,
        estimated1RM: 100,
        isCompound: true,
      },
    ] as any,
  };
}

describe('trainer-report', () => {
  it('AI JSON: реальные цифры, пробелы данных и отсутствие NaN', () => {
    const json = buildAiSummaryJson([mk('2026-12-15', 80, 8, 0), mk('2026-12-17', 85, 6, 50)], {
      periodLabel: '14.12–20.12',
      exportedAt: '2026-12-20T10:00:00.000Z',
    });
    const t = json.totals as any;
    expect(t.workouts).toBe(2);
    expect(t.sets).toBe(2);
    expect(t.tonnageKg).toBe(80 * 8 + 85 * 6);
    expect(t.durationMin).toBe(50);
    const gaps = json.dataGaps as string[];
    expect(gaps.join(' ')).toContain('длительность не записана у 1 из 2');
    expect(JSON.stringify(json)).not.toMatch(/NaN|Infinity/);
    expect(json.schema).toBe('he.training.ai-summary');
  });

  it('Markdown: содержит итоги, упражнения, рекорды и оговорку', () => {
    const md = buildTrainerMarkdownReport([mk('2026-12-08', 80, 8), mk('2026-12-15', 90, 6)], {
      periodLabel: '14.12–20.12',
      athleteLevel: 'intermediate',
      goal: 'bulk',
    });
    expect(md).toContain('# Отчёт по тренировкам для тренера');
    expect(md).toContain('Период: 14.12–20.12');
    expect(md).toContain('| Жим штанги лёжа | 2 |');
    expect(md).toContain('## Рекорды периода');
    expect(md).toContain('## Пробелы данных');
    expect(md).toContain('медицинским заключением');
    expect(md).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('пустой период — честный отчёт без выдуманных нулей-достижений', () => {
    const md = buildTrainerMarkdownReport([]);
    expect(md).toContain('Тренировок: 0');
    expect(md).toContain('Время: нет данных');
    expect(md).toContain('Средний RIR: нет данных');
    expect(md).toContain('нет тренировок за период');
    const json = buildAiSummaryJson([]);
    expect((json.dataGaps as string[])[0]).toBe('нет тренировок за период');
    expect((json.totals as any).durationMin).toBeNull();
  });
});
