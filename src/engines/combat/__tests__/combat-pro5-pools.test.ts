/**
 * combat-pro5-pools.test.ts — E1.7/PRO-5: силовые дни реально закрывают
 * ротацию и плиометрику, а не только обещают их в лендмарках.
 *
 * ДЕФЕКТ (закрыт): `POOL_BY_TAG` не содержал ротацию/плио для upper/lower/
 * full_power, `CB_ANGLE_CLASSES` не имел для них классов rotation/plyo, а
 * `weekGroupSets('rotational'|'plyo')` в готовом плане всегда был 0 при любом
 * fightStyle. Теперь классы/пул добавлены, а билдер гарантирует группы
 * ЗАМЕНОЙ самого дешёвого аксессуара (не вставкой сверх лимита сессии).
 *
 * Проверяем ФАКТ после `finalizeCombatPlan`: бюджетный срез (enforceSessionBudget)
 * и MRV-трим групп не должны срезать их обратно в ноль.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { inCombatGroup, weekGroupSets } from '../combat-groups';
import { CB_ANGLE_CLASSES } from '../combat-selection';
import type { CombatInput, CombatPlan } from '../combat.types';

const DISCIPLINES = ['boxing', 'mma', 'wrestling', 'kickboxing', 'general'] as const;
const STYLES = ['striker', 'hybrid', 'grappler'] as const;
const LEVELS = ['intermediate', 'advanced'] as const;
const POWER_TAGS = ['upper_power', 'lower_power', 'full_power'] as const;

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

const normalWeeks = (p: CombatPlan) => p.weeksData.filter((w) => !w.deload && !w.taper);
const allExercises = (p: CombatPlan) => p.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
const tagOf = (discipline: string, style: string, level: string) => `${discipline}/${style}/${level}`;

/**
 * «План без правки»: временно убираем классы ротации/плио у силовых тегов —
 * покрытие STRICT для них уже не работает (билдер владеет этими группами),
 * т.е. силовые дни ведут себя как до E1.7; full_conditioning не трогаем.
 * Классы возвращаются в finally (модульное состояние не течёт между тестами).
 */
function withoutPowerCoverage<T>(fn: () => T): T {
  const saved = POWER_TAGS.map((tag) => ({
    tag,
    rotation: CB_ANGLE_CLASSES[tag].rotation,
    plyo: CB_ANGLE_CLASSES[tag].plyo,
  }));
  try {
    for (const tag of POWER_TAGS) {
      delete CB_ANGLE_CLASSES[tag].rotation;
      delete CB_ANGLE_CLASSES[tag].plyo;
    }
    return fn();
  } finally {
    for (const s of saved) {
      if (s.rotation) CB_ANGLE_CLASSES[s.tag].rotation = s.rotation;
      if (s.plyo) CB_ANGLE_CLASSES[s.tag].plyo = s.plyo;
    }
  }
}

describe('E1.7: 5 дисциплин × 3 стиля × 2 уровня — группы закрыты по факту', () => {
  it('striker: rotational>0 && plyo>0; hybrid/grappler: rotational>0 (обычные недели)', () => {
    for (const discipline of DISCIPLINES)
      for (const style of STYLES)
        for (const level of LEVELS) {
          const tag = tagOf(discipline, style, level);
          const plan = build({ discipline, fightStyle: style, level });
          const weeks = normalWeeks(plan);
          expect(weeks.length, `${tag}: нет обычных недель`).toBeGreaterThan(0);
          for (const wk of weeks) {
            expect(weekGroupSets(wk.sessions, 'rotational'), `${tag} нед ${wk.week}: ротация`).toBeGreaterThan(0);
            if (style === 'striker')
              expect(weekGroupSets(wk.sessions, 'plyo'), `${tag} нед ${wk.week}: плио`).toBeGreaterThan(0);
          }
        }
  });

  it('инварианты не сломаны: sets=workSets, без дублей id, сессии не пустые, totalSets=факт', () => {
    for (const discipline of DISCIPLINES)
      for (const style of STYLES)
        for (const level of LEVELS) {
          const tag = tagOf(discipline, style, level);
          const plan = build({ discipline, fightStyle: style, level });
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
            const fact = wk.sessions.reduce((sum, sess) => sum + sess.exercises.reduce((a, e) => a + e.sets, 0), 0);
            expect(wk.totalSets, `${tag} нед ${wk.week}: totalSets≠факту`).toBe(fact);
          }
        }
  });

  it('бюджет: замена не растит неделю больше чем на 2 сета (не вставка)', () => {
    for (const discipline of DISCIPLINES)
      for (const style of STYLES)
        for (const level of LEVELS) {
          const tag = tagOf(discipline, style, level);
          const input = makeInput({ discipline, fightStyle: style, level });
          const real = finalizeCombatPlan(buildCombatPlan(input));
          const before = withoutPowerCoverage(() => finalizeCombatPlan(buildCombatPlan(input)));
          for (let i = 0; i < real.weeksData.length; i++) {
            const realWk = real.weeksData[i];
            const baseWk = before.weeksData[i];
            const delta = (realWk.totalSets || 0) - (baseWk.totalSets || 0);
            expect(delta, `${tag} нед ${realWk.week}: +${delta} сетов`).toBeLessThanOrEqual(2);
          }
        }
  });
});

describe('E1.7: травма и уровень — гейты держатся', () => {
  it('avoidAxialLoad + graded колено: прыжковое плио не форсится, ротация остаётся', () => {
    const plan = build({
      daysPerWeek: 4,
      fightStyle: 'striker',
      avoidAxialLoad: true,
      injuries: [{ location: 'knee', severity: 'medium', mode: 'graded' }],
    } as Partial<CombatInput>);
    for (const ex of allExercises(plan)) {
      if (!inCombatGroup(ex.id, 'plyo')) continue;
      // гейт: высокоударные прыжки не добавляются при graded травме колена
      expect(['box_jump', 'depth_jump']).not.toContain(ex.id);
    }
    // ротация при этом доступна: травма не должна выключать всю стилевую гарантию
    expect(allExercises(plan).some((e) => inCombatGroup(e.id, 'rotational'))).toBe(true);
  });

  it('beginner: плио только безопасные box_jump/broad_jump (tier-политика)', () => {
    const plan = build({ level: 'beginner', fightStyle: 'striker' });
    const plyoIds = allExercises(plan)
      .filter((e) => inCombatGroup(e.id, 'plyo'))
      .map((e) => e.id);
    expect(plyoIds.length).toBeGreaterThan(0);
    for (const id of plyoIds) expect(['box_jump', 'broad_jump']).toContain(id);
  });
});
