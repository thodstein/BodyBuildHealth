import { afterEach, describe, it, expect } from 'vitest';
import { buildAiSummaryJson, buildTrainerMarkdownReport } from '../../ui/screens/TrainingScreen_parts/trainer-report';
import { _resetProfileModuleStateForTests } from '../../core/profile-manager';
import type { WorkoutLog } from '../../core/types';

function seedProfile(units: 'metric' | 'imperial'): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        system: { preferredUnits: units },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

afterEach(() => {
  localStorage.removeItem('he_profile_v2');
  _resetProfileModuleStateForTests();
});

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

  it('метрика по умолчанию: units kg и кг-подписи без lb', () => {
    const workouts = [mk('2026-12-15', 80, 8), mk('2026-12-17', 85, 6)];
    const json = buildAiSummaryJson(workouts);
    expect(json.units).toBe('kg');
    expect(json.weightUnit).toBe('kg');
    expect((json.totals as any).tonnageDisplay).toBe('1.2 т');
    const md = buildTrainerMarkdownReport(workouts);
    expect(md).toContain('Единицы: веса и e1RM — кг; тоннаж — кг / т; units: kg');
    expect(md).toContain('85 кг');
    expect(md).not.toContain('lb');
  });

  it('империал: lb-подписи и конвертация в JSON/Markdown, канон *Kg остаётся кг', () => {
    seedProfile('imperial');
    const workouts = [mk('2026-12-15', 80, 8, 0), mk('2026-12-17', 85, 6, 50)];
    const json = buildAiSummaryJson(workouts, {
      periodLabel: '14.12–20.12',
      exportedAt: '2026-12-20T10:00:00.000Z',
    });
    expect(json.units).toBe('lb');
    expect(json.weightUnit).toBe('lb');
    expect(json.canonicalWeightUnit).toBe('kg');
    const totals = json.totals as any;
    // Канонические числовые поля остаются килограммами, отображаемые строки — в lb.
    expect(totals.tonnageKg).toBe(80 * 8 + 85 * 6);
    expect(totals.tonnageDisplay).toBe('2 535 lb');
    const exercises = json.exercises as any[];
    expect(exercises[0].bestWeightKg).toBe(85);
    expect(exercises[0].bestWeightDisplay).toBe('187.4 lb');
    expect(exercises[0].topSet).toBe('187.4x6');
    expect(exercises[0].bestE1RMDisplay).toMatch(/ lb$/);
    const weeks = json.weeks as any[];
    expect(weeks[0].tonnageKg).toBe(80 * 8 + 85 * 6);
    expect(weeks[0].tonnageDisplay).toBe('2 535 lb');
    const prs = json.prs as any[];
    expect(prs.length).toBe(1);
    expect(prs[0].weightKg).toBe(85);
    expect(prs[0].weightDisplay).toBe('187.4 lb');
    expect(prs[0].e1rmDisplay).toMatch(/ lb$/);
    expect(JSON.stringify(json)).not.toMatch(/NaN|Infinity/);
    expect((json.notes as string[]).join(' ')).toContain('lb');

    const md = buildTrainerMarkdownReport(workouts, {
      periodLabel: '14.12–20.12',
      athleteLevel: 'intermediate',
      goal: 'bulk',
    });
    expect(md).toContain('Единицы: веса и e1RM — lb; тоннаж — lb; units: lb');
    expect(md).toContain('- Тоннаж: 2 535 lb');
    expect(md).toContain('| e1RM, lb |');
    expect(md).toContain('187.4×6');
    expect(md).toContain('187.4 lb × 6 (e1RM 224.9 lb');
    expect(md).toContain('| 2 535 lb |');
    expect(md).not.toContain('кг');
    expect(md).not.toContain('Тоннаж, кг');
    expect(md).toContain('## Пробелы данных');
    expect(md).not.toMatch(/NaN|Infinity|undefined/);
  });
});
