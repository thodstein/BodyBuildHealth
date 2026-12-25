/**
 * combat-finalize.engine.ts — финальные проверки для единоборств.
 * Отдельно от ББ/ПЛ, не трогает их логику.
 */
import type { CombatInput, CombatPlan } from './combat.types';
import { ruCount, RU_SESSIONS, RU_SETS } from '../ru-plural';
import { isDayConflictWithOutside } from '../outside-load.engine';
import { getCombat } from './combat-volume';
import { inCombatGroup, weekGroupSets } from './combat-groups';
import { sessionLimitsForCombat, validateSyncCombat } from './combat-limits';
import {
  cbRuInterference,
  cbTechniqueFor,
  combatInSeasonRationaleLine,
  combatPedContext,
  combatWeeklySetBudget,
  enforceCombatSessionDuration,
  MINOR_PED_ERROR,
} from './combat-builder.engine';
import { IN_SEASON_SET_SHARE } from './combat-periodization.engine';
import { admitCombatExercise, HIGH_IMPACT_IDS } from './combat-selection';
import { buildMealSchedule } from './combat-meal-schedule';
import { weightCutNutritionForWeek } from './combat-weight-cut.engine';
import { annotateCombatPct } from './combat-pct';
import { snapCombatPlanWeights } from './combat-inventory';
import { injectCombatTestWeek } from './combat-test-week';
import { applyCombatReadiness } from './combat-readiness.engine';
import { buildCombatWarmup } from './combat-warmup.engine';
import { buildCombatFightSim } from './combat-fight-sim.engine';

// Сессионный бюджет и приоритеты удаления вынесены в combat-trim (один канон
// с недельным срезом тапера); старый импорт из finalize сохраняется ре-экспортом.
import {
  enforceSessionBudget,
  taperFactLine,
  recomputeSessionDuration,
  recomputeWeekAggregates,
  trimWeekToSets,
} from './combat-trim';
import { fightWeekIndex } from './combat-taper.engine';
import { COMBAT_PATTERNS } from './combat-split-patterns';
export { enforceSessionBudget } from './combat-trim';

/** PRO-6: сводка ударной нагрузки по ФАКТИЧЕСКИМ сетам плана. Экспортируется,
 * чтобы конструктор пересчитывал её после правок (иначе сводка остаётся от сборки).
 * PRO-7: `plyoSets` — только прыжковое плио (группа plyo, 3 id), `jumpSets` —
 * ВСЕ высокоударные сеты (HIGH_IMPACT_IDS: 3 прыжка + med_ball_slam): слэм
 * запрещён lowImpactMode и обязан попадать в «ударные сеты», а не исчезать из сводки.
 * Легаси-план без `impactLoad` получает объект с нуля (иначе после правок он
 * навсегда остался бы без сводки); hard spar — из входа, недельные сессии его не несут. */
export function recomputeImpactLoad(plan: CombatPlan): void {
  if (!plan?.weeksData?.length) return;
  const impactIds = new Set<string>(HIGH_IMPACT_IDS);
  const perWeek = plan.weeksData.map((w) => weekGroupSets(w.sessions, 'plyo'));
  const plyoSets = perWeek.reduce((s, n) => s + n, 0);
  const jumpSets = plan.weeksData.reduce(
    (s, w) =>
      s +
      w.sessions.reduce(
        (a, sess) => a + sess.exercises.filter((e) => impactIds.has(e.id)).reduce((x, e) => x + e.sets, 0),
        0,
      ),
    0,
  );
  plan.impactLoad = {
    plyoSets,
    jumpSets,
    hardSparSessions: plan.impactLoad?.hardSparSessions ?? plan.inputSnapshot?.sparringLoad?.hardSparSessions ?? 0,
    perWeek,
  };
}

export function finalizeCombatPlan(plan: CombatPlan): CombatPlan {
  const warnings = [...(plan.validation?.warnings || [])];
  const errors = [...(plan.validation?.errors || [])];

  const pedCtx = combatPedContext(plan.inputSnapshot as any);
  const onCourse = pedCtx.activePeds.length > 0;
  // C-P1-2: минорный гейт — сырой PED-контекст недоступен <18 (блок плана,
  // независимо от подавления фазы pct/off).
  if (
    typeof plan.inputSnapshot?.age === 'number' &&
    Number.isFinite(plan.inputSnapshot.age) &&
    plan.inputSnapshot.age < 18 &&
    pedCtx.rawPeds.length > 0 &&
    !errors.includes(MINOR_PED_ERROR)
  ) {
    errors.push(MINOR_PED_ERROR);
  }
  const lim = sessionLimitsForCombat(plan.level, onCourse);
  for (const wk of plan.weeksData) {
    for (const sess of wk.sessions) {
      let totalSets = 0;
      for (const ex of sess.exercises) {
        if (ex.sets > lim.perExerciseCap) {
          warnings.push(
            `Нед ${wk.week} ${sess.sessionTag} ${ex.name}: ${ex.sets} > cap ${lim.perExerciseCap} — срезано.`,
          );
          ex.sets = lim.perExerciseCap;
          ex.workSets = ex.workSets.slice(0, lim.perExerciseCap);
        }
        if (ex.workSets.length !== ex.sets) {
          warnings.push(`Нед ${wk.week} ${ex.name}: workSets ${ex.workSets.length} != sets ${ex.sets}`);
          ex.workSets = ex.workSets.slice(0, ex.sets);
          while (ex.workSets.length < ex.sets) ex.workSets.push({ reps: 5, rir: 2, weight: ex.weight } as any);
        }
        totalSets += ex.sets;
      }
      // Бюджет сессии ПРИМЕНЯЕТСЯ: лишние упражнения удаляются, а не только
      // предупреждаются. Порядок удаления — необязательные и мелкие первыми,
      // базу (lead/compound) и последний стимул мышцы не трогаем.
      let removed = enforceSessionBudget(sess, lim, totalSets, (msg) =>
        warnings.push(`Нед ${wk.week} ${sess.sessionTag}: ${msg}`),
      );
      // P1-7: пересчитываем ВСЕГДА — set-флор тоже меняет сеты (removed=0), иначе
      // warning «N сетов > лимита» врал после фактического среза
      totalSets = sess.exercises.reduce((s, e) => s + e.sets, 0);
      if (totalSets > lim.maxSets)
        warnings.push(`Нед ${wk.week} ${sess.sessionTag}: ${totalSets} сетов > лимита ${lim.maxSets}`);
      if (sess.exercises.length > lim.maxExercises)
        warnings.push(`Нед ${wk.week} ${sess.sessionTag}: ${sess.exercises.length} упр > лимита ${lim.maxExercises}`);
    }
  }
  for (const e of validateSyncCombat(plan)) warnings.push(e);

  // Группы vs landmarks + кап + auto-trim до MRV (единый классификатор combat-groups)
  for (const wk of plan.weeksData) {
    // Делод/тапер — ЗАПЛАНИРОВАННОЕ снижение объёма: MEV-недобор тут не дефект,
    // и «доберите шею/хват» противоречило бы самому смыслу недели. Одна честная
    // строка вместо двух ложных советов; остальные проверки структуры остаются.
    // G11: в сезоне (1–2 сессии) и в переходной неделе после боя объём тоже
    // намеренно низкий — это не делод/тапер, поэтому и строка своя.
    const lowWeek = !!wk.deload || !!wk.taper || !!wk.inSeason || !!wk.postFight;
    if (lowWeek) {
      warnings.push(
        wk.inSeason
          ? `Нед ${wk.week}: режим в сезоне — объём ниже MEV намеренно (1–2 сессии), не добирайте.`
          : wk.postFight
            ? `Нед ${wk.week}: переходная неделя после боя — объём ниже MEV намеренно, не добирайте.`
            : `Нед ${wk.week}: делод/тапер — объём ниже MEV намеренно, не добирайте.`,
      );
      if (wk.deload) continue;
    }
    const neckSets = weekGroupSets(wk.sessions, 'neck');
    const gripSets = weekGroupSets(wk.sessions, 'grip');
    const rotSets = weekGroupSets(wk.sessions, 'rotational');
    const plyoSets = weekGroupSets(wk.sessions, 'plyo');
    const uniSets = weekGroupSets(wk.sessions, 'unilateral');
    const coreAnti =
      weekGroupSets(wk.sessions, 'core_anti') +
      wk.sessions.reduce(
        (a, s) => a + s.exercises.filter((e) => e.id === 'suitcase_carry').reduce((x, e) => x + e.sets, 0),
        0,
      );
    const lmN = getCombat(plan.level, 'neck');
    const lmG = getCombat(plan.level, 'grip');
    const lmR = getCombat(plan.level, 'rotational');
    const lmP = getCombat(plan.level, 'plyo');
    const lmU = getCombat(plan.level, 'unilateral');

    /**
     * Мягкий авто-трим группы до MRV. Упражнения берутся «самые объёмные первыми»
     * в пределах своей сессии, поэтому сет не срезается у сессии, уже стоящей
     * на своём maxSets. Пол — 2 сета (ниже не режем: ниже 2 упражнение не работает).
     * Границ прохода нет: каждое упражнение уменьшается максимум до 2, суммарно
     * конечное число итераций = Σ(sets−2), что всегда конечно.
     */
    const trimToMRV = (group: string, mrv: number) => {
      let total = weekGroupSets(wk.sessions, group);
      if (total <= mrv) return total;
      for (const sess of wk.sessions) {
        const exs = sess.exercises.filter((e) => inCombatGroup(e.id, group)).sort((a, b) => b.sets - a.sets);
        for (const ex of exs) {
          while (ex.sets > 2 && total > mrv) {
            ex.sets -= 1;
            ex.workSets = ex.workSets.slice(0, ex.sets);
            while (ex.workSets.length < ex.sets) ex.workSets.push({ reps: 5, rir: 2, weight: ex.weight } as any);
            total -= 1;
          }
        }
      }
      return total;
    };

    if (lmN && neckSets > lmN.mrv) {
      const after = trimToMRV('neck', lmN.mrv);
      if (after > lmN.mrv)
        warnings.push(
          `Нед ${wk.week}: шея ${after} > MRV ${lmN.mrv} — снизьте вручную (все упражнения на полу 2 сета).`,
        );
      else warnings.push(`Нед ${wk.week}: шея срезана ${neckSets}→${after} до MRV ${lmN.mrv}.`);
    }
    if (lmG && gripSets > lmG.mrv) {
      const after = trimToMRV('grip', lmG.mrv);
      if (after > lmG.mrv) warnings.push(`Нед ${wk.week}: хват ${after} > MRV ${lmG.mrv} — снизьте вручную.`);
    }
    if (lmR && rotSets > lmR.mrv) {
      const after = trimToMRV('rotational', lmR.mrv);
      if (after > lmR.mrv) warnings.push(`Нед ${wk.week}: ротация ${after} > MRV ${lmR.mrv} — снизьте вручную.`);
    }
    if (lmP && plyoSets > lmP.mrv) {
      const after = trimToMRV('plyo', lmP.mrv);
      if (after > lmP.mrv) warnings.push(`Нед ${wk.week}: плиометрика ${after} > MRV ${lmP.mrv} — снизьте вручную.`);
      else warnings.push(`Нед ${wk.week}: плиометрика срезана ${plyoSets}→${after} до MRV ${lmP.mrv}.`);
    }
    if (lmU && uniSets > lmU.mrv) {
      const after = trimToMRV('unilateral', lmU.mrv);
      if (after > lmU.mrv) warnings.push(`Нед ${wk.week}: унилатераль ${after} > MRV ${lmU.mrv} — снизьте вручную.`);
      else warnings.push(`Нед ${wk.week}: унилатераль срезана ${uniSets}→${after} до MRV ${lmU.mrv}.`);
    }
    // пересчёт totalSets/tonnage после trim (для не-деload; деload/тапер — в финальном проходе ниже)
    recomputeWeekAggregates(wk);
    const neckAfter = weekGroupSets(wk.sessions, 'neck');
    const gripAfter = weekGroupSets(wk.sessions, 'grip');
    if (!lowWeek && lmN && neckAfter < lmN.mev)
      warnings.push(`Нед ${wk.week}: шея ${neckAfter} < MEV ${lmN.mev} — недобор (Collins: +0.45кг шеи = −5% сотряс).`);
    if (!lowWeek && lmG && gripAfter < (lmG.mev || 4))
      warnings.push(`Нед ${wk.week}: хват ${gripAfter} < MEV ${lmG.mev} — добавьте хват.`);
    if (neckAfter > 14)
      warnings.push(`Нед ${wk.week}: шея ${neckAfter} сетов >14 — риск перегруза, оставьте изометрию.`);
    // шея 4 плоскости: флексия/экстензия/латераль/ротация — проверка мультипланарности (BJSM Delphi)
    const neckIds = wk.sessions.flatMap((s) => s.exercises.filter((e) => inCombatGroup(e.id, 'neck')).map((e) => e.id));
    const hasFlex = neckIds.some((id) =>
      ['neck_flexion', 'neck_isometric_front', 'neck_eccentric_flexion'].includes(id),
    );
    const hasExt = neckIds.some((id) =>
      ['neck_harness_ext', 'neck_bridge_wrestler', 'neck_isometric_back'].includes(id),
    );
    const hasLat = neckIds.some((id) => ['neck_lateral_flex', 'neck_isometric_side'].includes(id));
    const hasRot = neckIds.some((id) =>
      ['neck_rotation', 'neck_harness_rotation', 'neck_band_rotation_isometric'].includes(id),
    );
    // PRO-4 review: в делод/тапере объём снижен намеренно — советы «добавьте» там
    // противоречат самой неделе (как и MEV-недоборы выше). Факт мультипланарности
    // на обычных неделях сохранён полностью.
    if (!lowWeek && (!hasFlex || !hasExt || !hasLat || !hasRot))
      warnings.push(
        `Нед ${wk.week}: шея не мультипланарна (flex:${hasFlex ? '✓' : '✗'} ext:${hasExt ? '✓' : '✗'} lat:${hasLat ? '✓' : '✗'} rot:${hasRot ? '✓' : '✗'}) — добавьте изометрию 4 плоскости (Iron Neck).`,
      );
    if (!lowWeek && coreAnti < 4)
      warnings.push(`Нед ${wk.week}: core anti <4 сетов (${coreAnti}) — добавьте deadbug/side plank/pallof.`);
    // prehab: auto-добавка если <3 сетов на upper — вставляем face_pull 3×15 в первую upper/full сессию (изолировано, не ломает бюджет)
    const hasUpper = wk.sessions.some((s) => s.sessionTag.includes('upper') || s.sessionTag.includes('full_power'));
    if (hasUpper) {
      const prehab = weekGroupSets(wk.sessions, 'prehab');
      if (prehab < 3) {
        const target =
          wk.sessions.find((s) => s.sessionTag.includes('upper_power')) ||
          wk.sessions.find((s) => s.sessionTag.includes('full_power'));
        // №1: face_pull уже в целевой сессии (напр. 2 сета из пула) — второй экземпляр дал бы
        // дубль key={ex.id} в рендере; не пушим, а честно просим добить вручную
        if (target && target.exercises.some((e) => e.id === 'face_pull')) {
          warnings.push(
            `Нед ${wk.week}: prehab <3 сетов (${prehab}), face_pull уже в плане — добейте его до 3×15 вручную (дубль не вставляем).`,
          );
        } else {
          // P1-4: prehab проходит единый admit-гейт (оборудование/травма/исключение/
          // мобильность) — раньше face_pull вставлялся в зал без кабеля и при травме плеча
          const snap: any = plan.inputSnapshot || {};
          const prehabAllowed = admitCombatExercise('face_pull', {
            excludedExercises: snap.excludedExercises,
            age: snap.age,
            injuries: snap.injuries,
            mobilityRestrictions: snap.mobilityRestrictions,
            avoidAxialLoad: snap.avoidAxialLoad,
            equipment: snap.equipment,
          });
          if (!prehabAllowed) {
            warnings.push(
              `Нед ${wk.week}: prehab <3 сетов (${prehab}) — face_pull недоступен (оборудование/травма/исключение), добейте вручную`,
            );
          } else {
            if (
              target &&
              target.exercises.length < lim.maxExercises &&
              target.exercises.reduce((a, e) => a + e.sets, 0) + 3 <= lim.maxSets
            ) {
              warnings.push(`Нед ${wk.week}: prehab <3 сетов (${prehab}) — авто-добавлен face_pull 3×15 для плеча.`);
              const prePerEx = Math.min(3, lim.perExerciseCap);
              target.exercises.push({
                id: 'face_pull',
                name: 'Тяга к лицу',
                group: 'shoulders',
                pattern: 'isolation',
                role: 'accessory',
                character: 'памп',
                sets: prePerEx,
                reps: '12-15',
                rir: 3,
                weight: 15,
                workSets: Array.from({ length: prePerEx }, () => ({
                  reps: 13,
                  rir: 3,
                  weight: 15,
                  tempo: '2-0-1-0',
                  restSeconds: 60,
                })),
                tempo: '2-0-1-0',
                restSeconds: 60,
                comment: 'Prehab: скапула/ротаторы — авто',
              } as any);
            } else {
              warnings.push(
                `Нед ${wk.week}: prehab <3 сетов (${prehab}) — в сессии нет места под face_pull, добейте вручную`,
              );
            }
          }
        }
      }
    }
    // баланс push/pull общий
    const push = wk.sessions
      .flatMap((s) => s.exercises.filter((e) => ['bench_bar', 'ohp', 'push_press', 'landmine_press'].includes(e.id)))
      .reduce((a, e) => a + e.sets, 0);
    const pull = wk.sessions
      .flatMap((s) =>
        s.exercises.filter((e) =>
          [
            'row_bar',
            'pullup',
            'gi_grip_pullup',
            'fat_bar_row',
            'single_arm_row',
            'towel_pullup',
            'rope_climb',
            'high_pull',
          ].includes(e.id),
        ),
      )
      .reduce((a, e) => a + e.sets, 0);
    if (push > 0 && pull > 0) {
      const r = push / Math.max(1, pull);
      if (r > 1.8 || r < 0.55)
        warnings.push(`Нед ${wk.week}: дисбаланс push ${push} / pull ${pull} = ${r.toFixed(2)} — выровняйте.`);
    }
    // горизонт vs вертикаль
    const pushH = wk.sessions
      .flatMap((s) => s.exercises.filter((e) => ['bench_bar'].includes(e.id)))
      .reduce((a, e) => a + e.sets, 0);
    const pullH = wk.sessions
      .flatMap((s) => s.exercises.filter((e) => ['row_bar', 'fat_bar_row', 'single_arm_row'].includes(e.id)))
      .reduce((a, e) => a + e.sets, 0);
    if (pushH > 0 && pullH > 0) {
      const rh = pushH / Math.max(1, pullH);
      if (rh > 1.8 || rh < 0.55)
        warnings.push(`Нед ${wk.week}: дисбаланс horiz push ${pushH}/pull ${pullH}=${rh.toFixed(2)}`);
    }
    const pushV = wk.sessions
      .flatMap((s) => s.exercises.filter((e) => ['ohp', 'push_press', 'landmine_press'].includes(e.id)))
      .reduce((a, e) => a + e.sets, 0);
    const pullV = wk.sessions
      .flatMap((s) =>
        s.exercises.filter((e) =>
          ['pullup', 'gi_grip_pullup', 'towel_pullup', 'rope_climb', 'high_pull'].includes(e.id),
        ),
      )
      .reduce((a, e) => a + e.sets, 0);
    if (pushV > 0 && pullV > 0) {
      const rv = pushV / Math.max(1, pullV);
      if (rv > 1.8 || rv < 0.55)
        warnings.push(`Нед ${wk.week}: дисбаланс vert push ${pushV}/pull ${pullV}=${rv.toFixed(2)}`);
    }
    // унилатеральные ноги vs билатеральные
    const uni = wk.sessions
      .flatMap((s) =>
        s.exercises.filter((e) =>
          ['bulgarian_split_heavy', 'single_leg_rdl_combat', 'cossack_squat', 'step_up'].includes(e.id),
        ),
      )
      .reduce((a, e) => a + e.sets, 0);
    const bi = wk.sessions
      .flatMap((s) =>
        s.exercises.filter((e) => ['squat', 'front_squat', 'trap_bar_dead', 'zercher_squat'].includes(e.id)),
      )
      .reduce((a, e) => a + e.sets, 0);
    if (wk.sessions.some((s) => s.sessionTag === 'lower_power' || s.sessionTag === 'full_power')) {
      if (uni === 0)
        warnings.push(`Нед ${wk.week}: нет унилатеральных ног — добавьте болгарский/казачий/step-up для баланса.`);
      // avoidAxialLoad — осевые (присед/тяга) сняты ГЕЙТОМ, и совет «добавьте присед/тягу»
      // противоречил бы входному ограничению: говорим факт и куда переложен баланс.
      if (bi === 0 && uni > 0) {
        if (plan.inputSnapshot?.avoidAxialLoad === true)
          warnings.push(
            `Нед ${wk.week}: билатеральные ноги отключены гейтом осевой нагрузки — баланс ног на унилатерали.`,
          );
        else warnings.push(`Нед ${wk.week}: нет билатеральных ног — добавьте присед/тягу.`);
      }
    }
  }

  // G2: тестовая неделя — ТОЛЬКО при явном testWeekEvery > 0: без опции план
  // остаётся прежним (никакой инъекции, никаких новых строк). Вставляем ДО
  // пересчёта агрегатов/длительностей, чтобы totalSets и печать видели тест.
  // Заметка идёт в rationale, а не в warnings: это не дефект плана.
  const testEvery = Number(plan.inputSnapshot?.testWeekEvery);
  if (Number.isFinite(testEvery) && testEvery > 0) {
    const inj = injectCombatTestWeek(plan, testEvery, Number(plan.inputSnapshot?.testWeekOffset) || 0);
    for (const note of inj.notes) if (!plan.rationale.includes(note)) plan.rationale.push(note);
  }

  // G3: ежедневный чек-ин готовности применяется к рабочей части плана ДО
  // пересчёта агрегатов/длительностей. Финализатор остаётся чистым: чек-ин
  // приходит из снимка входа, localStorage здесь не читается. Вчерашняя дата
  // не действует (проверка внутри apply), меняется только ближайшая неделя,
  // делод/тапер не трогаются.
  // Строка в rationale — только при реальной коррекции (зелёная зона = identity,
  // делод/тапер = skip без appliedWeek). `readinessApplied` ставит сам apply;
  // повторная финализация видит флаг и не режет план второй раз.
  const readiness = plan.inputSnapshot?.readiness;
  if (readiness && plan.readinessApplied !== true) {
    const verdict = applyCombatReadiness(plan, readiness);
    if (
      verdict &&
      verdict.level !== 'green' &&
      typeof verdict.appliedWeek === 'number' &&
      Number.isFinite(verdict.appliedWeek)
    ) {
      plan.rationale.push(
        `Готовность: ${verdict.level} (${verdict.score}) — неделя ${verdict.appliedWeek}, RIR+${verdict.rirShift}, объём ×${verdict.volumeMultiplier}, вес ×${verdict.loadMultiplier}`,
      );
    }
  }

  // G11-review: prehab-добавка и чек-ин могли изменить сеты недели «в сезоне».
  // Обещанный ≤40% бюджета держим по ФАКТУ (тот же trimWeekToSets, что в сборке),
  // а факт-строку пересчитываем: чек-ин может поднять RIR выше 2, и «RIR 1-2»
  // стало бы ложью. Идемпотентно: повторный finalize не срежет ниже структуры.
  const seasonLineIdx = plan.rationale.findIndex((r) => r.startsWith('Режим в сезоне:'));
  const hasInSeason = (plan.weeksData || []).some((w) => w.inSeason === true);
  if (hasInSeason) {
    const seasonBudget = combatWeeklySetBudget((plan.inputSnapshot ?? {}) as CombatInput);
    const seasonTarget = Math.round(seasonBudget * IN_SEASON_SET_SHARE);
    for (const wk of plan.weeksData || []) {
      if (!wk.inSeason) continue;
      const before = wk.totalSets || 0;
      const res = trimWeekToSets(wk, seasonTarget);
      if (res.shortfall > 0) {
        warnings.push(
          `Нед ${wk.week}: режим в сезоне после финализации ${before}→${res.achieved} сетов (цель ${seasonTarget}, минимум структуры)`,
        );
      }
    }
    const seasonFact = combatInSeasonRationaleLine(plan.weeksData, seasonBudget);
    if (seasonFact && seasonLineIdx >= 0) plan.rationale[seasonLineIdx] = seasonFact;
  }

  // G5/G6: разминка сессии и техника упражнений — один проход ПОСЛЕ тестовой
  // недели/чек-ина и ДО пересчёта агрегатов/длительностей. Разминка не входит
  // в exercises, поэтому totalSets/tonnage/durationMin не меняются; повторная
  // финализация видит готовые поля и ничего не дублирует.
  for (const wk of plan.weeksData || []) {
    for (const sess of wk?.sessions || []) {
      for (const ex of sess?.exercises || []) {
        // G6: канон техники. Легаси-план мог держать подсказку и в `technique`,
        // и в начале `comment` — comment чистим даже если technique уже стоит.
        const catalogCue = cbTechniqueFor(ex.id);
        if (!ex.technique && catalogCue) ex.technique = catalogCue;
        // G6-review: известные куски — каталожный cue и техника из самого плана
        // (id мог прийти из замены/каталога без подсказки). Чистим только ТОЧНЫЙ
        // префикс; без известного cue comment не трогаем (иначе съедим статус).
        const cues = [catalogCue, ex.technique].filter((c): c is string => !!c);
        for (const cue of cues) {
          const comment = ex.comment;
          if (!comment?.startsWith(cue)) continue;
          const rest = comment
            .slice(cue.length)
            .replace(/^\s*[|·]\s*/, '')
            .trim();
          ex.comment = rest || undefined;
          break;
        }
      }
      if (!sess.warmup && (sess.exercises?.length || 0) > 0) {
        sess.warmup = buildCombatWarmup(sess, plan.inputSnapshot);
      }
    }
  }

  // G14: структурный блок «раунды/EMOM» в кондиции — ПОСЛЕ тапера/делода и
  // чек-ина, по ФАКТИЧЕСКОЙ длительности сессии. Только lactic/mixed и только
  // при явном `fightSim === true` во входе; без флага сессии не получают поля
  // (старые планы байт-в-байт). Повторная финализация пересчитывает то же самое.
  for (const week of plan.conditioning?.sessions || []) {
    for (const condSession of week || []) {
      const fightSim = buildCombatFightSim(plan.inputSnapshot, condSession);
      if (fightSim) condSession.fightSim = fightSim;
    }
  }

  // C-P1-4: лимит длительности сессии — после prehab/тестовой недели/чек-ина,
  // до финальных агрегатов; тест-сессия не режется (это протокол замера).
  {
    const maxLimitRaw = Number(plan.inputSnapshot?.maxSessionMinutes);
    const maxLimit = Number.isFinite(maxLimitRaw) && maxLimitRaw > 0 ? maxLimitRaw : null;
    if (maxLimit != null) {
      for (const wk of plan.weeksData || []) {
        for (const sess of wk.sessions || []) {
          if ((sess.exercises || []).some((e) => e.provenanceSource === 'combat-test-week')) continue;
          const res = enforceCombatSessionDuration(sess, maxLimit);
          if (res.shortfall) {
            warnings.push(
              `Нед ${wk.week} ${sess.sessionTag}: длительность ${res.duration} мин > лимита ${maxLimit} мин (минимум 2 сета/упр)`,
            );
          }
        }
      }
    }
  }

  // Фактические агрегаты и длительности для КАЖДОЙ недели (в т.ч. деload/тапер) —
  // честные числа для UI/печати/XLSX/года. Срезы per-exercise cap, MRV-трим и
  // prehab-добавка уже применены выше; durationMin пересчитывается тем же проходом,
  // иначе после тримов остаётся «упражнений×10+10» из builder.
  for (const wk of plan.weeksData) {
    for (const sess of wk.sessions) recomputeSessionDuration(sess);
    recomputeWeekAggregates(wk);
  }

  // PRO-6: сводка ударной нагрузки — по ФИНАЛЬНЫМ сетам: бюджет сессии и MRV-трим
  // могли срезать прыжки/плио уже после того, как билдер её посчитал.
  recomputeImpactLoad(plan);

  // Тапер-факт: пересчёт по ФИНАЛЬНЫМ числам. MRV-трим групп (шея/хват) может
  // изменить и бой-неделю, и пик уже ПОСЛЕ сборки — строка обязана называть факт,
  // а не план. Обновляем только существующую строку (её ставит builder при тапере).
  const factIdx = plan.rationale.findIndex((r: string) => r.startsWith('Тапер-факт:'));
  const fightDate = plan.inputSnapshot?.fightDate;
  if (factIdx >= 0 && fightDate) {
    const fw = fightWeekIndex(fightDate, plan.inputSnapshot?.startDate ?? null, plan.weeks);
    const fact = taperFactLine(plan.weeksData, fw);
    if (fact) plan.rationale[factIdx] = fact;
  }

  // outside конфликт — уже в builder, дублируем проверку
  const out = plan.inputSnapshot?.outsideLoad;
  if (out?.highIntensityDays?.length) {
    for (const wk of plan.weeksData) {
      for (const sess of wk.sessions) {
        const isLeg = sess.sessionTag === 'lower_power' || sess.sessionTag === 'full_power';
        if (isLeg && sess.character === 'тяж' && isDayConflictWithOutside(sess.day - 1, out as any)) {
          // уже помечено в builder, но добавим warning если не помечено
          if (!sess.exercises.some((e) => e.comment?.includes('внезальная'))) {
            warnings.push(`Нед ${wk.week} день ${sess.day}: тяж ноги накануне высокой внезальной.`);
          }
        }
      }
    }
  }

  // HRV — из СНИМКА плана (UI кладёт hrvGrade при истории ≥7). Финализатор чистый:
  // localStorage больше не читается (числа HRV живут на экране мониторинга).
  const hrvGrade = (plan.inputSnapshot as any)?.hrvGrade;
  if (hrvGrade && hrvGrade !== 'optimal') {
    // PRO-3: строка обязана называть ФАКТИЧЕСКИЙ множитель. computeRecoveryMultiplier
    // даёт caution ×0.95 (−5%) и dangerous ×0.85 (−15%) — старое «−10-15%» врало
    // про внимание и было правдой только для опасной зоны.
    const mult = hrvGrade === 'dangerous' ? 0.85 : 0.95;
    const pct = Math.round((1 - mult) * 100);
    warnings.push(
      `HRV: ${hrvGrade === 'dangerous' ? 'недовосстановление' : 'внимание'} (${hrvGrade}) — RIR+1, объём −${pct}%`,
    );
  }

  // Весогонка: проверка дефицита
  if (plan.inputSnapshot?.weightCutKg && plan.inputSnapshot.weightCutKg > 0 && plan.goal !== 'weight_cut') {
    warnings.push('Весогонка задана, но цель не weight_cut — объём зала не снижен должным образом.');
  }

  // rationale строится из ДЕДУПленных предупреждений (иначе каждое нарушение
  // видно дважды — в rationale и в validation.warnings, т.к. buildCombatReport
  // читает оба источника). Повторная финализация не дублирует строки.
  const uniq = [...new Set(warnings)];
  plan.validation = { ok: errors.length === 0, warnings: uniq, errors };
  const already = new Set(plan.rationale.map((r) => r.replace(/^[⚠•]\s*/, '')));
  plan.rationale = [...plan.rationale, ...uniq.filter((w) => !already.has(w)).map((w) => `⚠ ${w}`)];
  // G8: финальный снап всех весов (бэкоффы/DUP/readiness/пост-правки) под
  // инвентарь — ДО %1RM, иначе pct/скорость считаются от недостижимого веса.
  snapCombatPlanWeights(plan, plan.inputSnapshot?.equipmentInventory ?? null);
  // G2: %1RM от реального якоря — в самом конце, после инъекции теста и всех
  // правок веса. Старые планы без workMax/workMaxByExercise остаются в кг.
  annotateCombatPct(plan);
  return plan;
}

/**
 * Канон «заблокированности» плана: один источник для гейтов UI (кнопки экспорта)
 * и прямых вызовов (exportToUserProgram). UI дублировать проверку inline запрещено.
 */
export function isCombatPlanBlocked(plan: CombatPlan | null | undefined): boolean {
  if (!plan) return false;
  return (plan.validation?.errors?.length || 0) > 0;
}

const REPORT_DISC_RU: Record<string, string> = {
  boxing: 'Бокс',
  mma: 'ММА',
  wrestling: 'Борьба',
  kickboxing: 'Кикбоксинг',
  general: 'Общая',
};
const REPORT_GOAL_RU: Record<string, string> = {
  power: 'Взрывная сила',
  endurance: 'Выносливость',
  maintenance: 'Поддержание',
  camp: 'Кэмп к бою',
  weight_cut: 'Весогонка',
};
const REPORT_LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};
const REPORT_METHOD_RU: Record<string, string> = {
  compound_first: 'База первой',
  pre_exhaust: 'Предутомление',
  post_exhaust: 'Постутомление',
};
const REPORT_DUP_RU: Record<string, string> = {
  off: 'Выкл',
  power_endurance: 'Сила/выносливость',
  heavy_light: 'Тяж/лёгк',
  conjugate: 'Сопряжённая',
};
const REPORT_TECH_RU: Record<string, string> = {
  none: 'Нет',
  rest_pause: 'Rest-pause',
  myo_reps: 'Myo-reps',
  cluster: 'Cluster',
  contrast: 'Contrast',
};
const REPORT_PHASE_RU: Record<string, string> = {
  accumulation: 'Накопление',
  transmutation: 'Трансформация',
  realization: 'Реализация',
  gpp: 'ОФП',
  power: 'Сила',
  taper: 'Тапер',
  deload: 'Разгрузка',
  conjugate: 'Сопряжённая',
  transition: 'Переход',
  intensification: 'Интенсификация',
  peaking: 'Пик',
};

export function buildCombatReport(plan: CombatPlan): string {
  const lines: string[] = [];
  const patternName = COMBAT_PATTERNS.find((p) => p.id === plan.patternId)?.name || plan.patternId;
  lines.push(
    `Единоборства: ${REPORT_DISC_RU[plan.discipline] || plan.discipline} · ${REPORT_GOAL_RU[plan.goal] || plan.goal} · ${REPORT_LEVEL_RU[plan.level] || plan.level} · ${plan.weeks} нед · ${patternName}`,
  );
  if (plan.inputSnapshot?.methodology || plan.inputSnapshot?.dupMode || plan.inputSnapshot?.intensityTech)
    lines.push(
      `Методика: ${REPORT_METHOD_RU[plan.inputSnapshot.methodology || 'compound_first'] || plan.inputSnapshot.methodology || 'База первой'} · DUP: ${REPORT_DUP_RU[plan.inputSnapshot.dupMode || 'off'] || plan.inputSnapshot.dupMode || 'Выкл'} · Техника: ${REPORT_TECH_RU[plan.inputSnapshot.intensityTech || 'none'] || plan.inputSnapshot.intensityTech || 'Нет'}`,
    );
  lines.push(
    `Сеты/нед: ${plan.weeksData.map((w) => `Н${w.week}:${w.totalSets}${w.deload ? ' (делод)' : ''}`).join(' | ')}`,
  );
  for (const wk of plan.weeksData) {
    // P1-5: единый канон групп (в отчёте видел farmer_carry, не двоил шею)
    const neck = weekGroupSets(wk.sessions, 'neck');
    const grip = weekGroupSets(wk.sessions, 'grip');
    lines.push(
      `Нед ${wk.week} ${REPORT_PHASE_RU[wk.phase] || wk.phase}: шея ${ruCount(neck, RU_SETS)}, хват ${grip}, ${ruCount(wk.sessions.length, RU_SESSIONS)}`,
    );
  }
  if (plan.outsideMetrics)
    lines.push(
      `Вне зала: ${plan.outsideMetrics.weeklyLoad} load → ×${plan.outsideMetrics.volumeMultiplier} (${cbRuInterference(plan.outsideMetrics.interference)}) ${plan.outsideMetrics.rationale.join(' | ')}`,
    );
  lines.push(`Rationale: ${plan.rationale.slice(0, 5).join(' | ')}`);
  if (plan.validation?.warnings.length)
    lines.push(
      `Предупреждения (${plan.validation.warnings.length}): ${plan.validation.warnings.slice(0, 5).join(' | ')}`,
    );
  if (plan.validation && !plan.validation.ok) lines.push(`Ошибки: ${plan.validation.errors.join(' | ')}`);
  // PRO-7: текстовый отчёт несёт сводку PRO-6 — только при наличии данных.
  // 1) Ударная нагрузка: jumpSets — все высокоударные сеты (прыжки + слэм),
  //    plyoSets — только прыжковое плио; hard spar — вход, не недельные сессии.
  const impact = plan.impactLoad;
  if (impact && Number.isFinite(impact.jumpSets) && Number.isFinite(impact.plyoSets))
    lines.push(
      `Ударная нагрузка: ударных сетов ${impact.jumpSets} (прыжки ${impact.plyoSets}) · hard spar ${impact.hardSparSessions ?? 0}/нед (из входа) · без порога`,
    );
  if (plan.inputSnapshot?.lowImpactMode === true) lines.push('Режим: меньше ударной нагрузки');
  // 2) Раскладка КБЖУ недели 1 — из протокола весогонки плана, не «типичные» граммы:
  //    нет КБЖУ во входе → строки нет. Жир — остаток калорий (движок его не возвращает).
  const snap: any = plan.inputSnapshot || {};
  const bw = typeof snap.bodyweightKg === 'number' ? snap.bodyweightKg : snap.bodyweight;
  const nut = weightCutNutritionForWeek(1, plan.weeks, snap.weightCutProtocol ?? null, bw, snap.sex);
  if (nut.kcal != null && nut.proteinG != null && nut.carbsG != null) {
    const fatG = Math.round((nut.kcal - nut.proteinG * 4 - nut.carbsG * 4) / 9);
    const schedule =
      fatG > 0 ? buildMealSchedule({ kcal: nut.kcal, proteinG: nut.proteinG, carbsG: nut.carbsG, fatG }) : null;
    if (schedule)
      lines.push(
        `Раскладка КБЖУ (неделя 1, пример): ${schedule.slots
          .map((s) => `${s.title} ${s.time} — ${s.kcal} ккал Б${s.proteinG} Ж${s.fatG} У${s.carbsG}`)
          .join('; ')}`,
      );
  }
  return lines.join('\n');
}
