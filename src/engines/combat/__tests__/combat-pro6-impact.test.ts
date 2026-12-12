/**
 * combat-pro6-impact.test.ts — PRO-6: режим «меньше ударной нагрузки» и
 * честная сводка ударной нагрузки БЕЗ порогов и гейтов.
 *
 * В литературе нет валидированной кумулятивной метрики ударной нагрузки для
 * единоборств (инструментальные капы мерят peak acceleration на снаряде, а не
 * план). Поэтому здесь проверяется только факт: при lowImpactMode в плане нет
 * прыжкового плио/медбол-слэма, сводка impactLoad считается по факту и не
 * выдаёт себя за лимит.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { inCombatGroup } from '../combat-groups';
import type { CombatInput } from '../combat.types';

const DISCIPLINES = ['boxing', 'mma', 'wrestling', 'kickboxing', 'general'] as const;
const STYLES = ['striker', 'hybrid', 'grappler'] as const;
const LEVELS = ['intermediate', 'advanced'] as const;
const BANNED_LOW_IMPACT = ['box_jump', 'depth_jump', 'broad_jump', 'med_ball_slam'];

const makeInput = (over: Partial<CombatInput> = {}): CombatInput =>
  ({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    ...over,
  }) as CombatInput;

const build = (over: Partial<CombatInput> = {}) => finalizeCombatPlan(buildCombatPlan(makeInput(over)));
const allExercises = (p: ReturnType<typeof build>) =>
  p.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
const tagOf = (discipline: string, style: string, level: string) => `${discipline}/${style}/${level}`;

describe('PRO-6: lowImpactMode — без прыжков и слэма на всех дисциплинах/стилях/уровнях', () => {
  it('5 дисциплин × 3 стиля × 2 уровня: запрещённых id нет, jumpSets=0', () => {
    for (const discipline of DISCIPLINES)
      for (const style of STYLES)
        for (const level of LEVELS) {
          const tag = tagOf(discipline, style, level);
          const plan = build({ discipline, fightStyle: style, level, lowImpactMode: true });
          for (const ex of allExercises(plan))
            expect(BANNED_LOW_IMPACT, `${tag}: ${ex.id} в сессии`).not.toContain(ex.id);
          expect(plan.impactLoad, `${tag}: нет impactLoad`).toBeTruthy();
          expect(plan.impactLoad!.jumpSets, `${tag}: jumpSets`).toBe(0);
          expect(plan.impactLoad!.plyoSets, `${tag}: plyoSets`).toBeGreaterThanOrEqual(0);
        }
  });

  it('lowImpactMode не задан: прежнее поведение — у ударника есть плио, jumpSets > 0', () => {
    for (const discipline of DISCIPLINES)
      for (const level of LEVELS) {
        const tag = tagOf(discipline, 'striker', level);
        const plan = build({ discipline, fightStyle: 'striker', level });
        expect(plan.impactLoad!.jumpSets, `${tag}: jumpSets`).toBeGreaterThan(0);
        expect(
          allExercises(plan).some((e) => inCombatGroup(e.id, 'plyo')),
          `${tag}: нет плио у ударника`,
        ).toBe(true);
      }
  });

  it('lowImpactMode:false не меняет план относительно undefined (id и сессии)', () => {
    const input = makeInput({ fightStyle: 'striker' });
    const withFalse = buildCombatPlan({ ...input, lowImpactMode: false });
    const withUndefined = buildCombatPlan(input);
    expect(withFalse.id).toBe(withUndefined.id);
    expect(JSON.stringify(withFalse.weeksData)).toBe(JSON.stringify(withUndefined.weeksData));
  });

  it('impactLoad.perWeek — по неделям плана; hardSparSessions совпадает с входом (0 и 3)', () => {
    for (const hardSparSessions of [0, 3]) {
      const plan = build({
        lowImpactMode: true,
        sparringLoad: {
          hardSparSessions,
          techSparSessions: 1,
          wrestlingSessions: 0,
        },
      });
      expect(plan.impactLoad!.perWeek.length, `hardSpar ${hardSparSessions}: perWeek`).toBe(plan.weeks);
      expect(plan.impactLoad!.hardSparSessions, `hardSpar ${hardSparSessions}`).toBe(hardSparSessions);
      expect(plan.impactLoad!.perWeek.every((n) => n >= 0)).toBe(true);
    }
  });

  it('инварианты: sets === workSets.length, сессии непустые, дубликатов нет', () => {
    for (const discipline of DISCIPLINES)
      for (const style of STYLES)
        for (const level of LEVELS) {
          const tag = tagOf(discipline, style, level);
          const plan = build({ discipline, fightStyle: style, level, lowImpactMode: true });
          for (const wk of plan.weeksData) {
            expect(wk.sessions.length, `${tag} нед ${wk.week}: нет сессий`).toBeGreaterThan(0);
            for (const sess of wk.sessions) {
              expect(sess.exercises.length, `${tag} нед ${wk.week} ${sess.sessionTag}: пустая сессия`).toBeGreaterThan(
                0,
              );
              const ids = sess.exercises.map((e) => e.id);
              expect(new Set(ids).size, `${tag} нед ${wk.week} ${sess.sessionTag}: дубликат id`).toBe(ids.length);
              for (const ex of sess.exercises)
                expect(ex.workSets.length, `${tag} нед ${wk.week} ${sess.sessionTag} ${ex.id}: sets≠workSets`).toBe(
                  ex.sets,
                );
            }
          }
        }
  });
});

describe('PRO-6: source-guard конструктора', () => {
  const ROOT = resolve(__dirname, '../../../..');
  const CONSTRUCTOR = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');

  it('тумблер lowImpactMode есть и описан через CbSwitch', () => {
    expect(CONSTRUCTOR).toContain('lowImpactMode');
    expect(CONSTRUCTOR).toContain('Меньше ударной нагрузки (без прыжков)');
    expect(CONSTRUCTOR).toContain('<CbSwitch');
    expect(CONSTRUCTOR).toContain('Плио заменяется на безударные броски/ротацию');
  });
});
