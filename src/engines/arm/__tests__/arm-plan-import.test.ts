import { describe, expect, it } from 'vitest';
import { normalizeArmImportedPlan, parseArmPlanImportJson } from '../arm-plan-import';
import { buildArmPlan } from '../arm-builder.engine';

const INPUT: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 2,
  daysPerWeek: 4,
  mode: 'standard',
  workMax: { wrist_flexors: 30, pronators: 22 },
};

function makePlan() {
  return buildArmPlan(INPUT);
}

describe('arm-plan-import — безопасный импорт плана/варианта', () => {
  it('импортирует экспорт {version, plan, annotations} с объяснениями и заметками', () => {
    const raw = JSON.stringify({
      version: 2,
      plan: makePlan(),
      annotations: [
        { id: 'a1', week: 1, sessionIndex: 0, exerciseName: 'X', kind: 'note', text: 'тест' },
        { id: 'bad' },
      ],
    });
    const res = parseArmPlanImportJson(raw);
    expect(res.ok).toBe(true);
    expect(res.kind).toBe('plan');
    expect(res.plan?.weeks.length).toBe(2);
    expect((res.plan as any).explanations?.length || 0).toBeGreaterThan(0);
    expect((res.plan as any).planSnapshotId).toBeTruthy();
    expect(res.annotations).toHaveLength(1);
    expect(res.warnings.join(' ')).toContain('Некорректные заметки пропущены: 1');
  });

  it('импортирует legacy-вариант, сохраняет роли/holdSec и защищает лимиты', () => {
    const raw = JSON.stringify({
      name: 'Из файла',
      dateIso: '2026-12-20',
      plan: {
        weeks: [
          {
            week: 1,
            sessions: [
              {
                day: 1,
                exercises: [
                  { name: 'Планка', role: 'table', sets: 999, repsRange: { holdSec: 20 }, rir: 99 },
                  { name: 'Без повторов', role: 'неизвестно', sets: 2 },
                ],
              },
            ],
          },
        ],
      },
    });
    const res = parseArmPlanImportJson(raw);
    expect(res.ok).toBe(true);
    expect(res.kind).toBe('variant');
    expect(res.variant?.name).toBe('Из файла');
    expect(res.variant?.id).toMatch(/^v-import-/);
    const exs = res.plan!.weeks[0].sessions[0].exercises as any[];
    expect(exs[0].role).toBe('table');
    expect(exs[0].sets).toBe(200);
    expect(exs[0].repsRange).toEqual({ holdSec: 20 });
    expect(exs[0].rir).toBe(10);
    expect(exs[1].role).toBe('primary');
    expect(exs[1].repsRange).toBeUndefined();
    expect(res.warnings.join(' ')).toContain('Число сетов ограничено 200');
    expect((res.plan as any).explanations?.length || 0).toBeGreaterThan(0);
  });

  it('отклоняет битый JSON/пустые недели и чистит __proto__', () => {
    expect(parseArmPlanImportJson('').ok).toBe(false);
    expect(parseArmPlanImportJson('{oops').ok).toBe(false);
    expect(parseArmPlanImportJson('{"weeks":[]}').ok).toBe(false);
    expect(normalizeArmImportedPlan({ weeks: 'nope' }).ok).toBe(false);
    const res = parseArmPlanImportJson(
      JSON.stringify({
        __proto__: { polluted: true },
        weeks: [{ week: 1, sessions: [{ exercises: [{ name: 'A', sets: 3, workSets: [] }] }] }],
      }),
    );
    expect(res.ok).toBe(true);
    expect(({} as any).polluted).toBeUndefined();
  });
});
