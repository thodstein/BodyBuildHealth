/**
 * arm-finalize.engine.ts — 12 пассов финализации арм-плана.
 * Зеркало bb-finalize.engine.ts.
 */
import type { ArmPlan, ArmExercise, ArmReturnToLoadApply } from './arm-types';
import { ARM_MUSCLES } from './arm-types';
import { ruCount, RU_EXERCISES, RU_SETS } from '../ru-plural';
import { getArmLandmarks } from './arm-volume-landmarks.engine';
import { perExerciseCap, aggregateArmVolume, sessionLimitsForArm, armWeeklyVolumeFor } from './arm-volume.engine';
import { fitCycleToWeeks, getArmCycle } from './arm-cycle-library.engine';
import { resolveArmInput } from './arm-input-contract';
import { estimateArmSessionDuration } from './arm-duration.engine';
import { buildArmTaperCurve, applyArmTaperToWeeks, type ArmTaperMode } from './arm-taper.engine';
import { buildArmWarmupSets } from './arm-periodization.engine';
import {
  armInjuryRepsCap,
  armInjuryVolumeFactor,
  armInjuryWeightFactor,
  findArmInjury,
  mobilityBlockReason,
} from './arm-injury-guard.engine';
import { isArmTendonMuscle } from './arm-tendon-sets.engine';
import { applyArmTradeoffToPlan } from './arm-tradeoff.engine';
import { ARM_MUSCLE_SG } from './arm-day-types';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { armEquipmentAllows, applyArmReturnToLoadCapsToPlan, armMevCalibrationOverrides } from './arm-builder.engine';
import { hookVolumeOf, isHookVolumeExercise } from './arm-pro5-safety.engine';
import { injectArmTestWeek } from './arm-test-week.engine';
import { trimArmPlanToSessionBudget } from './arm-schedule-solver';
import { applyArmTechniqueCurriculum } from './arm-technique-curriculum.engine';
import { armTendonBudgetFor } from './arm-tendon-budget.engine';
import { validateArmPlan } from './arm-validator.engine';
import { rebalanceArmIndirectOverflow } from './arm-indirect-rebalance.engine';

/** Последняя НЕ-тестовая сессия недели: баланс-пассы не должны доукомплектовывать
 *  калибровочную Test-сессию обычными упражнениями (review 2026-11). */
function lastWorkSession(wk: { sessions: Array<{ sessionTag: string; exercises: unknown[] }> }): any {
  // LegsCore/Test — не арм-сессии: баланс-пассы не должны их доукомплектовывать.
  const list = (wk.sessions || []).filter((s) => s.sessionTag !== 'Test' && s.sessionTag !== 'LegsCore');
  return list[list.length - 1];
}

/** Лимиты сессии с восстановлением из плана: без recoveryMult финализатор
 *  игнорировал «−1 упражнение/−4 сета» при сне/стрессе (review 2026-12). */
function sessionLimitsForPlan(
  plan: ArmPlan,
  level: string | undefined,
  sess: any,
  extra: Record<string, any> = {},
): { maxExercises: number; maxSets: number } {
  return sessionLimitsForArm({
    level: level || String((plan as any).level || 'intermediate'),
    discipline: plan.discipline,
    sessionTag: sess?.sessionTag,
    coveragePriority: !!(plan.inputSnapshot as any)?.coveragePriority,
    recoveryMult: Number((plan as any).recoveryMult) || undefined,
    ...extra,
  });
}

/** Есть ли место в сессии по канону уровня (а не хардкод 6 из аудита). */
function hasSessionRoom(plan: ArmPlan, level: string, sess: any): boolean {
  if (!sess) return false;
  const lim = sessionLimitsForPlan(plan, level, sess);
  return (sess.exercises?.length || 0) < lim.maxExercises;
}

function ensurePronSupBalance(plan: ArmPlan, level: string): void {
  for (const wk of plan.weeks) {
    let pron = 0,
      sup = 0;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'pronators') pron += ex.sets;
        if (ex.muscle === 'supinators') sup += ex.sets;
      }
    if (pron > 0 && sup === 0) {
      // добавить супинацию в последнюю сессию
      const last = lastWorkSession(wk);
      if (hasSessionRoom(plan, level, last)) {
        last.exercises.push({
          muscle: 'supinators' as any,
          name: 'Супинация молотком',
          role: 'accessory',
          character: 'памп' as any,
          sets: 2,
          repsRange: [10, 15],
          rir: 2,
          workSets: [
            { reps: 12, rir: 2, weight: 0, restSeconds: 90 },
            { reps: 12, rir: 2, weight: 0, restSeconds: 90 },
          ],
          movementPattern: 'supination' as any,
          substitutionGroup: 'supination',
          loadMode: 'tool',
          provenance: 'finalizer',
          provenanceSource: 'arm-finalize:pron-sup-balance',
        });
      }
    } else if (sup > 0 && pron === 0) {
      const last = lastWorkSession(wk);
      if (hasSessionRoom(plan, level, last)) {
        last.exercises.push({
          muscle: 'pronators' as any,
          name: 'Пронация на блоке (90)',
          role: 'accessory',
          character: 'памп' as any,
          sets: 2,
          repsRange: [8, 12],
          rir: 2,
          workSets: [
            { reps: 10, rir: 2, weight: 0, restSeconds: 90 },
            { reps: 10, rir: 2, weight: 0, restSeconds: 90 },
          ],
          movementPattern: 'pronation' as any,
          substitutionGroup: 'pronation',
          loadMode: 'tool',
          provenance: 'finalizer',
          provenanceSource: 'arm-finalize:pron-sup-balance',
        });
      }
    }
    // баланс ≤1.5×
    if (pron > 0 && sup > 0 && Math.max(pron, sup) / Math.max(1, Math.min(pron, sup)) > 1.5) {
      // 26.10.2026: строка раньше утверждала «добавлен антагонист», хотя в этой
      // ветке ничего не добавлялось (антагонист ставится только при sup===0/pron===0).
      plan.rationale.push(
        `Н${wk.week}: баланс pron/sup ${pron}/${sup} >1.5× — проверьте распределение (добавление не выполнялось)`,
      );
    }
  }
}

function ensureFlexExtBalance(plan: ArmPlan, level: string): void {
  for (const wk of plan.weeks) {
    let flex = 0,
      ext = 0;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'wrist_flexors') flex += ex.sets;
        if (ex.muscle === 'wrist_extensors') ext += ex.sets;
      }
    if (flex > 0 && ext === 0 && flex >= 6) {
      const last = lastWorkSession(wk);
      if (last && hasSessionRoom(plan, level, last)) {
        last.exercises.push({
          muscle: 'wrist_extensors' as any,
          // Резина/свой вес, а не «штанга»: в билдере bodyweight всегда 0 кг,
          // иначе печать обещала штангу без килограммов (аудит 2026-12).
          name: 'Разгибание кисти (резина/свой вес)',
          role: 'accessory',
          character: 'памп' as any,
          sets: 2,
          repsRange: [12, 20],
          rir: 2,
          workSets: [
            { reps: 15, rir: 2, weight: 0, restSeconds: 60 },
            { reps: 15, rir: 2, weight: 0, restSeconds: 60 },
          ],
          movementPattern: 'wrist_extension' as any,
          substitutionGroup: 'wrist_ext',
          loadMode: 'bodyweight',
          provenance: 'finalizer',
          provenanceSource: 'arm-finalize:flex-ext-balance',
          comment: 'Разгибатели: 2–3×15–20 до/после хват-дней (практика; ArmProgress 2026).',
        });
      }
    }
  }
}

function ensureSidePressureGuard(plan: ArmPlan): void {
  for (const wk of plan.weeks) {
    if (wk.week <= 4) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          if (ex.muscle === 'side_pressure' && ex.sets > 3) {
            ex.sets = 3;
            ex.workSets = ex.workSets.slice(0, 3);
            ex.rir = Math.max(ex.rir, 2);
            ex.workSets.forEach((ws) => {
              ws.rir = Math.max(Number(ws.rir) || 0, 2);
            });
          }
        }
      }
    }
    // RIR≥2 на side (синхронизируем ex.rir и workSets[].rir)
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'side_pressure') {
          if (ex.rir < 2) ex.rir = 2;
          if (Array.isArray(ex.workSets)) {
            ex.workSets.forEach((ws) => {
              if ((Number(ws.rir) || 0) < 2) ws.rir = 2;
            });
          }
        }
      }
  }
}

function effectiveEquipmentForPlan(plan: ArmPlan): string[] {
  const snap: any = plan.inputSnapshot || {};
  if (Array.isArray(snap.equipment) && snap.equipment.length > 0) return snap.equipment;
  try {
    return resolveArmInput(snap).effectiveEquipment || [];
  } catch {
    return [];
  }
}

function tryTableSwap(plan: ArmPlan, wkIdx: number, why: string, level: string): boolean {
  const wk = plan.weeks[wkIdx];
  const supportIdx = wk.sessions.findIndex((s) => !s.tableTime && s.sessionTag === 'Support');
  if (supportIdx >= 0 && hasSessionRoom(plan, level, wk.sessions[supportIdx])) {
    const equipment = effectiveEquipmentForPlan(plan);
    const snap: any = plan.inputSnapshot || {};
    const restrictions: string[] = Array.isArray(snap.mobilityRestrictions) ? snap.mobilityRestrictions : [];
    const injuries = snap.injuries;
    const tpl =
      ARM_EXERCISES.find(
        (e) =>
          String(e.substitutionGroup || '').includes('pronation') &&
          armEquipmentAllows(String(e.equipment || ''), equipment) &&
          !mobilityBlockReason(e, restrictions) &&
          !(findArmInjury(injuries, 'pronators')?.exclude),
      ) ||
      ARM_EXERCISES.find(
        (e) =>
          armEquipmentAllows(String(e.equipment || ''), equipment) &&
          !mobilityBlockReason(e, restrictions) &&
          /pron|cup|ris/i.test(String(e.substitutionGroup || '')),
      );
    if (!tpl) {
      plan.rationale.push(`Н${wk.week}: ${why} — нет подходящего упражнения под оборудование/ограничения`);
      return false;
    }
    const maxKg = Number((snap.workMax || {})['pronators']) || 0;
    const estWeight = maxKg > 0 && tpl.equipment !== 'band' && tpl.equipment !== 'bodyweight' ? Math.round(maxKg * 0.6 * 2) / 2 : 0;
    wk.sessions[supportIdx].tableTime = true;
    wk.sessions[supportIdx].sessionTag = 'TableTech';
    wk.sessions[supportIdx].exercises.unshift({
      muscle: 'pronators' as any,
      name: tpl.name,
      exerciseId: tpl.id,
      equipment: tpl.equipment,
      role: 'primary',
      character: 'техника' as any,
      sets: 2,
      repsRange: [8, 12],
      rir: 3,
      workSets: [
        { reps: 10, rir: 3, weight: estWeight, restSeconds: 90 },
        { reps: 10, rir: 3, weight: estWeight, restSeconds: 90 },
      ],
      movementPattern: tpl.movementPattern as any,
      substitutionGroup: tpl.substitutionGroup,
      isTable: true,
      loadMode: tpl.equipment === 'band' ? 'band' : tpl.equipment === 'bodyweight' ? 'bodyweight' : 'tool',
      provenance: 'finalizer',
      provenanceSource: 'arm-finalize:table-time',
    });
    plan.rationale.push(`Н${wk.week}: ${why} — автозамена Support→TableTech (Кузнецов VIII ≥50%)`);
    return true;
  }
  plan.rationale.push(`Н${wk.week}: ${why} — нет места под TableTech, добавьте стол вручную`);
  return false;
}

/** Волна 21 (review): цикл реально применён билдером только при exact-fit или
 *  явном согласии; иначе finalize не должен применять пресет/столовый floor. */
function cycleAppliedToPlan(plan: ArmPlan): boolean {
  try {
    const snap: any = plan.inputSnapshot;
    const cid = String(snap?.cycleId || '');
    if (!cid) return false;
    const weeks = Number(snap?.weeks) || plan.weeks.length || 1;
    const fit = fitCycleToWeeks(cid, weeks);
    return fit.fit === 'exact' || snap?.cycleConsent === true;
  } catch {
    return false;
  }
}

function ensureTableTime(plan: ArmPlan, targetRatio: number): void {
  // R8: минимум столовых сессий из именного цикла — только с cycleId и кроме
  // чистого армлифтинга (там стол другой природы; маппинг мутный — см. R7).
  // Без цикла — поведение байт-в-байт как раньше.
  let cycleTableFloor = 0;
  let cycleName = '';
  try {
    const cid = String((plan.inputSnapshot as any)?.cycleId || '');
    const c = cid ? getArmCycle(cid) : undefined;
    if (c && c.tablePerWeek > 0 && plan.discipline !== 'armlifting' && cycleAppliedToPlan(plan)) {
      cycleTableFloor = c.tablePerWeek;
      cycleName = c.name;
    }
  } catch {
    cycleTableFloor = 0;
  }
  for (const wk of plan.weeks) {
    const tableSess = wk.sessions.filter((s) => s.tableTime).length;
    const ratio = tableSess / Math.max(1, wk.sessions.length);
    if (ratio < 0.3 && targetRatio >= 0.5) {
      // PRO: не только warning, но и swap одной Support сессии на TableTech если есть место
      tryTableSwap(
        plan,
        plan.weeks.indexOf(wk),
        `table time ${(ratio * 100).toFixed(0)}% <30% при цели 50%`,
        String((plan as any).level || 'intermediate'),
      );
    } else if (tableSess < cycleTableFloor) {
      tryTableSwap(
        plan,
        plan.weeks.indexOf(wk),
        `цикл ${cycleName} просит стол ${cycleTableFloor}×/нед, в плане ${tableSess}`,
        String((plan as any).level || 'intermediate'),
      );
    }
  }
}

function capEnforcement(plan: ArmPlan, level: string): void {
  for (const wk of plan.weeks) {
    const weekly: Record<string, number> = {};
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        weekly[ex.muscle] = (weekly[ex.muscle] || 0) + ex.sets;
      }
    for (const [mus, sets] of Object.entries(weekly)) {
      const mrv = plan.mrvByMuscle?.[mus] || getArmLandmarks(level, mus).mrv;
      if (sets > mrv) {
        // режем accessory первым
        let over = sets - mrv;
        for (const sess of wk.sessions) {
          for (const ex of sess.exercises) {
            if (over <= 0) break;
            if (ex.muscle !== mus) continue;
            if (ex.role === 'accessory' && ex.sets > 1) {
              const cut = Math.min(over, ex.sets - 1);
              ex.sets -= cut;
              ex.workSets = ex.workSets.slice(0, ex.sets);
              over -= cut;
            }
          }
        }
        // если still over — режем primary до cap, затем при остатке — до мин. 1 сета (чтобы не оставлять MRV-overflow/blocked)
        if (over > 0) {
          for (const sess of wk.sessions)
            for (const ex of sess.exercises) {
              if (over <= 0) break;
              if (ex.muscle !== mus) continue;
              const cap = perExerciseCap(mus, level);
              if (ex.sets > cap) {
                const cut = Math.min(over, ex.sets - cap);
                ex.sets -= cut;
                ex.workSets = ex.workSets.slice(0, ex.sets);
                over -= cut;
              }
            }
        }
        if (over > 0) {
          for (const sess of wk.sessions)
            for (const ex of sess.exercises) {
              if (over <= 0) break;
              if (ex.muscle !== mus) continue;
              if (ex.sets > 1) {
                const cut = Math.min(over, ex.sets - 1);
                ex.sets -= cut;
                ex.workSets = ex.workSets.slice(0, ex.sets);
                over -= cut;
              }
            }
        }
      }
    }
  }
}

function enforceSessionLimits(plan: ArmPlan, level: string): void {
  // 26.10.2026 было→стало: кап сессии был хардкодом 6 (enhanced 8) — он отменял
  // исключение билдера sessionLimitsForArm (TableTech armwrestling = 7, armlifting 5/6,
  // recoveryMult<0.8 −1) и резал сессию слепым splice без гарда «не удалять
  // единственное упражнение мышцы». Теперь единый источник + тот же гард, что в билдере.
  for (const wk of plan.weeks)
    for (const sess of wk.sessions) {
      const limits = sessionLimitsForPlan(plan, level, sess);
      if (sess.exercises.length > limits.maxExercises) {
        const toRemove = sess.exercises.length - limits.maxExercises;
        const priCount = sess.exercises.filter((e) => e.role !== 'accessory').length;
        let removed = 0;
        for (let i = sess.exercises.length - 1; i >= 0 && removed < toRemove; i--) {
          const ex = sess.exercises[i];
          if (
            ex.role === 'accessory' ||
            priCount + (sess.exercises.length - removed - priCount) > limits.maxExercises
          ) {
            const othersSameMus = sess.exercises.filter((e, idx) => e.muscle === ex.muscle && idx !== i).length;
            if (ex.role !== 'accessory' && othersSameMus === 0) continue;
            sess.exercises.splice(i, 1);
            removed++;
          }
        }
        if (sess.exercises.length > limits.maxExercises) {
          const dropped = Array.from(new Set(sess.exercises.slice(limits.maxExercises).map((e) => e.muscle)));
          sess.exercises.splice(limits.maxExercises);
          plan.rationale.push(
            `Н${wk.week} ${sess.sessionTag}: канон ${limits.maxExercises} упражнений — сняты ${dropped.join(', ')} (все оставшиеся primary, без замены).`,
          );
        }
      }
      // Потолок по времени сессии: режем сеты (accessory → самый объёмный),
      // не ниже 1 сета на упражнение. Объём мышцы и так ограничен MRV.
      let totalSets = sess.exercises.reduce((a, e) => a + (Number(e.sets) || 0), 0);
      if (totalSets > limits.maxSets) {
        const order = [...sess.exercises].sort((a, b) => {
          const ra = a.role === 'accessory' ? 0 : 1;
          const rb = b.role === 'accessory' ? 0 : 1;
          if (ra !== rb) return ra - rb;
          return (Number(b.sets) || 0) - (Number(a.sets) || 0);
        });
        for (const ex of order) {
          if (totalSets <= limits.maxSets) break;
          const canCut = Math.max(0, Number(ex.sets) - 1);
          if (canCut <= 0) continue;
          const cut = Math.min(canCut, totalSets - limits.maxSets);
          ex.sets = Number(ex.sets) - cut;
          ex.workSets = ex.workSets.slice(0, ex.sets);
          totalSets -= cut;
        }
      }
    }
}

function orderSessionExercises(plan: ArmPlan): void {
  for (const wk of plan.weeks)
    for (const sess of wk.sessions) {
      sess.exercises.sort((a, b) => {
        const aScore = a.isTable ? 0 : a.muscle === 'pronators' ? 1 : a.muscle === 'supinators' ? 1 : 2;
        const bScore = b.isTable ? 0 : b.muscle === 'pronators' ? 1 : b.muscle === 'supinators' ? 1 : 2;
        return aScore - bScore;
      });
    }
}

function assignHoldsAndStatics(plan: ArmPlan): void {
  for (const wk of plan.weeks)
    for (const sess of wk.sessions) {
      if (sess.character === 'техника' || sess.character === 'лёг') {
        for (const ex of sess.exercises) {
          // Тестовые замеры не превращаем в холды/изометрию — иначе тест врёт.
          if (ex.provenanceSource === 'arm-test-week') continue;
          if (['grip_support', 'grip_pinch', 'grip_crush'].includes(ex.muscle)) {
            const isIsoGrip =
              ex.isStatic ||
              /hold|iso|удержан|статик|hang|вис|silver_bullet/i.test(`${ex.exerciseId || ''} ${ex.name || ''}`);
            if (isIsoGrip) {
              ex.holdSeconds = 10;
              ex.workSets.forEach((ws) => (ws.holdSeconds = 10));
            }
          }
          if (ex.muscle === 'wrist_flexors' && sess.character === 'техника') {
            const isIsoWrist =
              ex.isStatic || /hold|iso|удержан|статик|пауз/i.test(`${ex.exerciseId || ''} ${ex.name || ''}`);
            if (isIsoWrist) {
              ex.isStatic = true;
              // Изометрия не может печататься как «10–15 повторов»: reps=1 + hold,
              // иначе ICS/печать обещают динамику (аудит 2026-12).
              ex.repsRange = [1, 1];
              ex.workSets.forEach((ws) => {
                ws.reps = 1;
                ws.technique = 'isometric';
                ws.holdSeconds = 10;
              });
            }
          }
        }
      }
    }
}

function dedupeAngles(plan: ArmPlan): void {
  // Не повторять один workingAngle два дня подряд — помечаем, но не ломаем.
  // Сет `seen` сбрасывается на каждой неделе: раньше он жил на весь план, и
  // проверка внутри недели 2 была слепой к повторам первой недели.
  for (const wk of plan.weeks) {
    const seen = new Set<string>();
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (!ex.workingAngle) continue;
        const key = `${ex.muscle}-${ex.workingAngle.elbowDeg}-${ex.workingAngle.direction}`;
        if (seen.has(key)) {
          // rotate direction
          const dirs: Array<'to_little' | 'to_middle' | 'to_thumb'> = ['to_little', 'to_middle', 'to_thumb'];
          const curIdx = dirs.indexOf(ex.workingAngle.direction);
          ex.workingAngle.direction = dirs[(curIdx + 1) % 3];
        }
        seen.add(key);
      }
  }
}

function injectTendonConditioning(plan: ArmPlan, level: string): void {
  // PRO: tendon conditioning для всех уровней первые 2 недели (beginner — обязательно 3с eccentric)
  const isBeginner = level === 'beginner';
  const limitWeek = isBeginner ? 4 : 2;
  for (const wk of plan.weeks) {
    if (wk.week > limitWeek) continue;
    for (const sess of wk.sessions) {
      const hasTendon = sess.exercises.some((e) => isArmTendonMuscle(e.muscle));
      if (!hasTendon) continue;
      for (const ex of sess.exercises) {
        // Тестовые/калибровочные замеры не переписываем в tendon-режим:
        // «5ПМ» должен остаться 5 повторами, иначе калибровка врёт (review 2026-11).
        if (ex.provenanceSource === 'arm-test-week') continue;
        if (isArmTendonMuscle(ex.muscle)) {
          // GripStrength F1: 3с negative для tendon, high-rep 15-20, RPE 5-6
          // (практика; RPE 5-6 ≈ RIR 3-4 — ставим RIR≥3, иначе комментарий врёт).
          // Тяжёлые сеты НЕ переписываем в 15 повторов: вес остался бы прежним
          // (~0.82 workMax), и 4×15 с ним физически невыполнимы/опасны (аудит 2026-12).
          // Изометрию тоже не трогаем: иначе печать обещает «15–20 повт · hold 10с».
          const isIso =
            !!(ex as any).isStatic ||
            /iso|hold/i.test(String(ex.name || '')) ||
            (ex.workSets || []).some((ws) => ws.technique === 'isometric');
          if (!isIso && ex.sets <= 4 && String((ex as any).character || '') !== 'тяж') {
            ex.repsRange = [15, 20];
            ex.rir = Math.max(3, Number(ex.rir) || 0);
            ex.workSets.forEach((ws) => {
              ws.reps = 15;
              ws.rir = Math.max(3, Number(ws.rir) || 0);
              if (isBeginner) ws.tempo = '3-1-1-0';
            });
          }
          // extensor band — обязателен как антагонист (3×20-25)
          if (ex.muscle === 'wrist_flexors' && isBeginner) {
            ex.comment = (ex.comment || '') + ' | 3с эксцентрик — tendon remodeling (GripStrength F1)';
          }
        }
      }
    }
  }
  // Новички: 3 месяца без 100% спарринга — предупреждение если side_pressure в первые 4н >0
  if (isBeginner) {
    for (const wk of plan.weeks.slice(0, 4)) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) {
          if (ex.muscle === 'side_pressure' && ex.sets > 2) {
            plan.rationale.push(`Н${wk.week}: новичкам side_pressure ≤2 первые 4н (humerus, 3 мес без 100% спарринга)`);
          }
        }
      }
    }
  }
}

function ensureGripCoverage(plan: ArmPlan, level: string): void {
  // если grip специализация — обеспечить support+pinch
  const hasGripSpec = plan.specializationSchedule?.blocks.some((b) => b.targets.some((t) => t.includes('grip')));
  if (!hasGripSpec) return;
  for (const wk of plan.weeks) {
    let hasSupport = false,
      hasPinch = false;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'grip_support') hasSupport = true;
        if (ex.muscle === 'grip_pinch') hasPinch = true;
      }
    if (!hasSupport) {
      const last = lastWorkSession(wk);
      // Лимит сессии: без проверки упражнение добавлялось в полную сессию и тут же
      // вылетало в enforceSessionLimits (работа впустую + мусор в rationale).
      const supportLimit = last ? sessionLimitsForPlan(plan, String(plan.level || 'intermediate'), last) : null;
      if (last && (!supportLimit || last.exercises.length < supportLimit.maxExercises))
        last.exercises.push({
          muscle: 'grip_support' as any,
          name: 'Rolling Thunder (вращающаяся ручка)',
          role: 'accessory',
          character: 'памп' as any,
          sets: 2,
          repsRange: [5, 8],
          rir: 2,
          workSets: [
            { reps: 5, rir: 2, weight: 0 },
            { reps: 5, rir: 2, weight: 0 },
          ],
          movementPattern: 'grip_support' as any,
          substitutionGroup: 'grip_support',
          loadMode: 'tool',
          provenance: 'finalizer',
          provenanceSource: 'arm-finalize:grip-coverage',
        });
    }
    if (!hasPinch) {
      const last = lastWorkSession(wk);
      if (hasSessionRoom(plan, level, last))
        last.exercises.push({
          muscle: 'grip_pinch' as any,
          name: 'Щипок блинов (удержание)',
          role: 'accessory',
          character: 'памп' as any,
          sets: 2,
          repsRange: [1, 1],
          rir: 2,
          workSets: [
            { reps: 1, rir: 2, weight: 0, holdSeconds: 10 },
            { reps: 1, rir: 2, weight: 0, holdSeconds: 10 },
          ],
          movementPattern: 'grip_pinch' as any,
          substitutionGroup: 'grip_pinch',
          loadMode: 'tool',
          provenance: 'finalizer',
          provenanceSource: 'arm-finalize:grip-coverage',
        });
    }
  }
}

function ensureCocCoverage(plan: ArmPlan, level: string): void {
  // CoC-режим (cocWorking задан): crush-эспандер обязан быть в каждой неделе.
  // IronMind: crush без work-сетов не растёт; extensor-баланс уже закрыт гардами.
  const coc = String((plan.inputSnapshot as any)?.cocWorking || '');
  if (!coc) return;
  for (const wk of plan.weeks) {
    let hasCrush = false;
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) {
        if (ex.muscle === 'grip_crush') {
          hasCrush = true;
          break;
        }
      }
    if (hasCrush) continue;
    const last = lastWorkSession(wk);
    if (hasSessionRoom(plan, level, last)) {
      last.exercises.push({
        muscle: 'grip_crush' as any,
        name: 'Эспандер CoC (дробление)',
        role: 'accessory',
        character: 'памп' as any,
        sets: 2,
        repsRange: [5, 7],
        rir: 2,
        workSets: [
          { reps: 6, rir: 2, weight: 0 },
          { reps: 6, rir: 2, weight: 0 },
        ],
        movementPattern: 'grip_crush' as any,
        substitutionGroup: 'grip_crush',
        comment: 'CoC work 1–3×5–7 в отказ (тройка warm/work/challenge — см. rationale)',
        loadMode: 'tool',
        provenance: 'finalizer',
        provenanceSource: 'arm-finalize:coc-coverage',
      });
      plan.rationale.push(`Н${wk.week}: CoC — добавлен work-эспандер 2×5–7 (режим ${coc})`);
    }
  }
}

function enforceInputSafety(plan: ArmPlan): void {
  const snap = (plan.inputSnapshot as any) || {};
  const injuries = Array.isArray(snap.injuries) ? snap.injuries : [];
  const restrictions = Array.isArray(snap.mobilityRestrictions) ? snap.mobilityRestrictions : [];
  for (const wk of plan.weeks) {
    for (const sess of wk.sessions) {
      const before = sess.exercises.length;
      sess.exercises = sess.exercises.filter((ex) => {
        if (armInjuryVolumeFactor(injuries, ex.muscle) <= 0) return false;
        if (mobilityBlockReason(ex, restrictions)) return false;
        return true;
      });
      for (const ex of sess.exercises) {
        // Билдер уже применил травму к 'catalog'; добавленное пассами
        // (finalizer/diagnostic/manual) масштабируем здесь ОДИН раз.
        // MEV-floor уже учёл травму в дозе и весе — повторно не трогаем.
        const alreadyDosed =
          ex.provenance === 'catalog' ||
          ex.provenanceSource === 'arm-finalize:mev-floor' ||
          ex.provenanceSource === 'arm-finalize:frequency-split' ||
          // Замеры тестовой недели не масштабируем травмой: 5ПМ/3×20 — это
          // измерение, а не тренировочная доза (review 2026-11).
          ex.provenanceSource === 'arm-test-week';
        const factor = alreadyDosed ? 1 : armInjuryVolumeFactor(injuries, ex.muscle);
        const weightFactor = alreadyDosed ? 1 : armInjuryWeightFactor(injuries, ex.muscle);
        const repsCap = armInjuryRepsCap(injuries, ex.muscle);
        ex.sets = Math.max(1, Math.round(ex.sets * factor));
        ex.workSets = ex.workSets.slice(0, ex.sets).map((ws) => ({
          ...ws,
          weight: Math.round(ws.weight * weightFactor * 2) / 2,
          reps: repsCap == null || ws.reps === 'AMRAP' ? ws.reps : Math.min(Number(ws.reps) || 1, repsCap),
        }));
        if (repsCap != null) ex.repsRange = [Math.min(ex.repsRange[0], repsCap), Math.min(ex.repsRange[1], repsCap)];
      }
      if (sess.exercises.length !== before) {
        plan.rationale.push(
          `Н${wk.week} ${sess.sessionTag}: safety-фильтр снял ${ruCount(before - sess.exercises.length, RU_EXERCISES)} по травме/мобильности.`,
        );
      }
    }
  }
}

function applyCycleTaperPreset(plan: ArmPlan): void {
  // Единственный тейпер-путь для non-classic пресетов: кривая библиотеки на
  // хвостовые делоад/пик-недели. Билдер их заранее не резал (weekMult 1.0).
  // applyArmTaperToWeeks идемпотентен по маркеру [arm-taper:].
  const cid = String((plan.inputSnapshot as any)?.cycleId || '');
  if (!cid) return;
  // Не-applied цикл (non-exact без согласия) строит generic-план — пресет не наш.
  if (!cycleAppliedToPlan(plan)) return;
  const preset = getArmCycle(cid)?.taperPreset;
  if (!preset || preset === 'classic' || preset === 'none') return;
  // Хвост = непрерывный run делоад/пик с конца (паритет с билдером).
  const tailRev: typeof plan.weeks = [];
  for (let i = plan.weeks.length - 1; i >= 0; i--) {
    const wk = plan.weeks[i];
    if ((wk as any).deload || (wk as any).taper || wk.phase === 'peaking') tailRev.unshift(wk);
    else break;
  }
  if (tailRev.length === 0) return;
  const curve = buildArmTaperCurve({ taperWeeks: Math.min(4, tailRev.length), mode: preset as ArmTaperMode });
  if (curve.length === 0) return;
  // Передаём ссылки хвоста: движок режет последние N переданного массива.
  applyArmTaperToWeeks(tailRev as any, curve);
  plan.rationale.push(
    `Тейпер-пресет ${preset}: кривая ${curve.map((p) => `${p.volumePct}`).join('/')} на ${curve.length} нед хвоста.`,
  );
}

/**
 * P1-6: косвенный объём в MRV-контроле — эффективные (прямые+косвенные) сеты
 * больше MRV×1.15 → честный warning (не срез; поведение плана не меняется).
 */
export function armIndirectOverflowWarnings(plan: ArmPlan, level: string): string[] {
  // Одна строка на мышцу (пиковая неделя), а не 8–12 дублей — иначе отчёт
  // утопает в повторах и пользователь учится игнорировать предупреждения.
  const worst: Record<string, { week: number; effective: number; mrv: number }> = {};
  for (const wk of plan.weeks) {
    const agg = aggregateArmVolume([wk as any]);
    for (const [muscle, v] of Object.entries(agg)) {
      const mrv = plan.mrvByMuscle?.[muscle] ?? getArmLandmarks(level, muscle).mrv;
      if (!Number.isFinite(mrv) || mrv <= 0) continue;
      if (v.effectiveSets > mrv * 1.15 + 0.001) {
        if (!worst[muscle] || v.effectiveSets > worst[muscle].effective) {
          worst[muscle] = { week: wk.week, effective: v.effectiveSets, mrv };
        }
      }
    }
  }
  return Object.entries(worst).map(
    ([muscle, w]) =>
      `Н${w.week}: ${muscle} эффективный объём ${Math.round(w.effective * 10) / 10} > MRV ${w.mrv}×1.15 (косвенная нагрузка учтена) — проверьте баланс.`,
  );
}

/**
 * MEV-floor: недельный объём мышцы не должен оставаться ниже её же MEV.
 *
 * 26.10.2026 — новый пасс. Билдер выдаёт один слот на мышцу за сессию, а
 * per-exercise cap (5, для side 3) физически меньше MEV у 7–8 мышц: brachialis,
 * brachioradialis, risers, supinators, grip_support, core_anchor, extensors
 * НИКОГДА не добирали свой MEV ни в одном плане (проверено дампом 5 профилей:
 * brachialis 5 при MEV 8, grip_support 5 при MEV 6, ext 2 при MEV 6). Валидатор
 * честно печатал «мало стимула» каждую неделю — 100–200 предупреждений на план,
 * которые пользователь учится игнорировать.
 *
 * Пасс добирает дефицит до min(MEV, targetSets, MRV): сначала расширяет уже
 * стоящее упражнение до cap, затем добавляет ВТОРОЕ упражнение той же группы
 * замены в сессию, где есть место по лимиту. Делод/тейпер/пик не трогаются
 * (низкий объём там — цель, а не дефицит).
 */
/** Дефолтный диапазон повторов для MEV-floor без донора в неделе — как repsFor
 *  билдера для характера 'памп' (session character без донора = 'памп'). */
function defaultArmMevRepsRange(muscle: string): [number, number] {
  if (muscle === 'shoulder_stab') return [12, 20];
  if (muscle === 'side_pressure') return [8, 12];
  if (['grip_support', 'grip_pinch', 'grip_crush'].includes(muscle)) return [8, 12];
  if (['wrist_flexors', 'pronators', 'supinators', 'risers'].includes(muscle)) return [12, 20];
  return [10, 15];
}

function ensureMevFloor(plan: ArmPlan, level: string): void {
  if ((plan as any)._mevFloorApplied) return;
  (plan as any)._mevFloorApplied = true;
  const snap: any = plan.inputSnapshot || {};
  // Волна 20: калибровка MEV по факту подходов (`arm-mev-calibration`) меняет
  // нижний порог добора MEV-floor (в пределах [0; MRV]); без неё — как раньше.
  const mevOverrides = armMevCalibrationOverrides(snap.mevCalibration, level);
  const restrictions: string[] = Array.isArray(snap.mobilityRestrictions) ? snap.mobilityRestrictions : [];
  const equipment: string[] = effectiveEquipmentForPlan(plan);
  const excludedExercises = new Set<string>(
    (Array.isArray(snap.excludedExercises) ? snap.excludedExercises : [])
      .map((id: any) =>
        String(id ?? '')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean),
  );
  const injuries = snap.injuries;
  // Opt-in allowlist 0-сетовых мышц (канонические ARM-мышцы): без поля — старое
  // поведение (cur<=0 → skip), с полем — добиваем floor через фазу 2.
  const zeroFloorAllow = new Set<string>(
    Array.isArray(snap.mevFloorZeroMuscles)
      ? snap.mevFloorZeroMuscles
          .map((m: any) =>
            String(m ?? '')
              .trim()
              .toLowerCase(),
          )
          .filter((m: string) => (ARM_MUSCLES as readonly string[]).includes(m))
      : [],
  );
  let addedSets = 0;
  const zeroFloorAddedMuscles = new Set<string>();
  let zeroFloorAddedSets = 0;
  // Мышцы, которым даже второй слот/расширение не дали добрать floor: честная
  // строка считается ПОСЛЕ всех объёмо-меняющих пассов (см. финал finalizeArmPlan),
  // иначе причина «канон сессии» врёт, когда срез сделал hook-кап/rebalance.

  for (const wk of plan.weeks) {
    if (wk.deload || wk.taper || wk.phase === 'deload' || wk.phase === 'peaking') continue;
    // Stress-неделя (0.55) намеренно ниже MEV — добивка «до минимума» вернула бы
    // её к MEV и стёрла волну 3/2/1 (нашёл аудит: floor брался без weekMult).
    const weekScale = Number((wk as any).weekMult);
    const scale = Number.isFinite(weekScale) && weekScale > 0 ? weekScale : 1;
    if (scale < 0.7) continue;
    const totals: Record<string, number> = {};
    for (const sess of wk.sessions)
      for (const ex of sess.exercises) totals[ex.muscle] = (totals[ex.muscle] || 0) + ex.sets;
    // Доноры, снятые tradeoff-режимом из-за косвенной нагрузки: не добиваем
    // их прямые сеты обратно до MEV (иначе режим «снять до MEV» был no-op).
    const tradeoffIndirect = new Set<string>(
      Array.isArray((wk as any).__armTradeoffIndirectDonors) ? (wk as any).__armTradeoffIndirectDonors : [],
    );
    // Сухожильный бюджет недели — та же модель, что в arm-tendon-budget:
    // лимит уровня применяется ТОЛЬКО к кондиционированию (изометрия/холды/HSR),
    // а спортивные сеты (стол/пронация/кисть) в него не входят. Старый гард
    // суммировал все tendon-сеты и при ≥18 блокировал добор даже при
    // conditioning 0: спортивная работа глушила MEV-floor (баг 2026-11).
    const weekExercises = wk.sessions.flatMap((s) => s.exercises);
    const tendonBudget = armTendonBudgetFor(weekExercises as any, level);
    const tendonBudgetExceeded = tendonBudget.conditioningSets >= tendonBudget.limit;
    // Фаза 1 — расширяем существующие упражнения мышцы до per-exercise cap.
    // Кандидатов на второе упражнение собираем отдельно: слотов сессии мало
    // (канон 6 упражнений), поэтому в фазу 2 они пойдут по величине остатка.
    const pendingSecond: Array<{ mus: string; need: number; zeroStart: boolean }> = [];
    for (const mus of ARM_MUSCLES) {
      if (tendonBudgetExceeded && isArmTendonMuscle(mus)) continue;
      if (tradeoffIndirect.has(mus)) continue;
      const lm = getArmLandmarks(level, mus);
      const target = Number(plan.volumeTargets?.[mus]?.targetSets ?? 0);
      const mrv = Number(plan.mrvByMuscle?.[mus] ?? lm.mrv);
      // Волна 20 (review): калиброванный MEV клампится эффективным MRV плана.
      const mevEff = Math.min(mevOverrides[mus] ?? lm.mev, mrv);
      const floor = Math.round(Math.min(mevEff, target > 0 ? target : mevEff, mrv) * scale);
      const cur = totals[mus] || 0;
      const zeroOptIn = cur === 0 && zeroFloorAllow.has(mus);
      if (floor <= 0 || cur >= floor) continue;
      if (cur <= 0 && !zeroOptIn) continue;
      if (armInjuryVolumeFactor(injuries, mus) <= 0) continue;
      // Травма — тот же множитель, что в enforceInputSafety: иначе «добивка до
      // MEV» возвращала бы травмированной мышце полный минимум.
      const injuryFloor = armInjuryVolumeFactor(injuries, mus);
      let need = Math.round(floor * injuryFloor) - cur;
      if (need <= 0) continue;
      // 1) расширяем существующие упражнения мышцы до per-exercise cap
      for (const sess of wk.sessions) {
        const limits = sessionLimitsForPlan(plan, level, sess);
        let sessionSets = sess.exercises.reduce((a, e) => a + (Number(e.sets) || 0), 0);
        for (const ex of sess.exercises) {
          if (need <= 0) break;
          if (ex.muscle !== mus) continue;
          const cap = perExerciseCap(mus, level);
          if (ex.sets >= cap) continue;
          // Тестовый/калибровочный замер не добиваем до MEV — он должен остаться замером.
          if (ex.provenanceSource === 'arm-test-week') continue;
          const add = Math.min(need, cap - ex.sets, Math.max(0, limits.maxSets - sessionSets));
          if (add <= 0) continue;
          const last = ex.workSets[ex.workSets.length - 1];
          for (let i = 0; i < add; i++) {
            ex.workSets.push(
              last
                ? { ...last, rir: Math.min(5, (Number(last.rir) || 0) + 1) }
                : { reps: ex.repsRange[0], rir: 3, weight: 0 },
            );
          }
          ex.sets += add;
          totals[mus] += add;
          addedSets += add;
          sessionSets += add;
          need -= add;
        }
        if (need <= 0) break;
      }
      if (need > 0) pendingSecond.push({ mus, need, zeroStart: zeroOptIn });
    }
    // 2) второе упражнение той же группы замены — в самую короткую сессию с местом.
    // Сначала мышцы с наибольшим остатком: слот упражнения — дефицитный ресурс,
    // и 1-сетовая добивка не должна забирать его у мышцы с бо́льшим дефицитом
    // (аудит 2026-11: снятый tendon-гард заполнял слоты и brachialis в Н7 падал
    // до 5/8). При равенстве — порядок ARM_MUSCLES (детерминизм).
    pendingSecond.sort(
      (a, b) => b.need - a.need || ARM_MUSCLES.indexOf(a.mus as any) - ARM_MUSCLES.indexOf(b.mus as any),
    );
    for (const { mus, need: pendingNeed, zeroStart } of pendingSecond) {
      let need = pendingNeed;
      const groups = ARM_MUSCLE_SG[mus] || [];
      // Частота ≥2 (аудит 2026-11, P0-3): сначала пробуем сессию, где мышцы ещё НЕТ —
      // это поднимает частоту стимула, а не кучу сетов в один день.
      const hasMus = (s: any) => s.exercises.some((e: any) => e.muscle === mus);
      for (const sess of [...wk.sessions]
        // LegsCore/Test — не арм-сессии: не добиваем туда арм-изоляцию (review 2026-11).
        .filter((s) => s.sessionTag !== 'LegsCore' && s.sessionTag !== 'Test')
        .sort((a, b) => {
          const ha = hasMus(a) ? 1 : 0;
          const hb = hasMus(b) ? 1 : 0;
          if (ha !== hb) return ha - hb;
          return a.exercises.length - b.exercises.length;
        })) {
        if (need <= 0) break;
        const limits = sessionLimitsForPlan(plan, level, sess);
        if (sess.exercises.length >= limits.maxExercises) continue;
        const sessionSets = sess.exercises.reduce((a, e) => a + (Number(e.sets) || 0), 0);
        if (sessionSets >= limits.maxSets) continue;
        const usedHere = new Set(sess.exercises.map((e) => e.exerciseId).filter(Boolean) as string[]);
        // Стабильный выбор внутри недели: не первый попавшийся, а позиция по
        // номеру недели — иначе одна и та же мышца получала НОВОЕ упражнение
        // каждую неделю (12 недель → 7 разных молотов).
        const pool = ARM_EXERCISES.filter((e) => {
          if (usedHere.has(e.id)) return false;
          if (excludedExercises.has(String(e.id || '').toLowerCase())) return false;
          const sg = String(e.substitutionGroup || '').toLowerCase();
          const mp = String(e.movementPattern || '').toLowerCase();
          if (!groups.some((g) => sg === g || sg.includes(g) || mp.includes(g))) return false;
          if (mobilityBlockReason(e, restrictions)) return false;
          if (!armEquipmentAllows(String(e.equipment || ''), equipment)) return false;
          return true;
        });
        const tpl = pool[wk.week % Math.max(1, pool.length)];
        if (!tpl) continue;
        const cap = perExerciseCap(mus, level);
        const sets = Math.max(1, Math.min(need, cap, limits.maxSets - sessionSets));
        const donor = wk.sessions.flatMap((s) => s.exercises).find((e) => e.muscle === mus);
        const baseSet = donor?.workSets?.[0];
        const character = (donor?.character || 'памп') as any;
        const tplIsIso =
          /iso|hold/i.test(String(tpl.id || '')) ||
          String(tpl.movementPattern || '')
            .toLowerCase()
            .includes('isometric');
        const mode: ArmExercise['loadMode'] =
          tpl.equipment === 'bodyweight'
            ? 'bodyweight'
            : tpl.equipment === 'band'
              ? 'band'
              : tplIsIso
                ? 'isometric'
                : 'tool';
        const external = mode === 'tool' || mode === 'isometric';
        const setsCount = sets;
        // Без донора в неделе (0-сетовая мышца из opt-in allowlist) — безопасный
        // шаблон: характер 'памп', reps по builder-практике этой мышцы, вес 0.
        const repsRange: [number, number] = tplIsIso ? [1, 1] : donor?.repsRange || defaultArmMevRepsRange(mus);
        const repsValue = tplIsIso ? 1 : repsRange[0];
        const holdSec = tplIsIso ? Number((donor as any)?.holdSeconds) || 10 : undefined;
        const workSets = Array.from({ length: setsCount }, () =>
          baseSet
            ? {
                ...baseSet,
                rir: Math.min(5, (Number(baseSet.rir) || 0) + 1),
                weight: external ? baseSet.weight : 0,
                ...(tplIsIso ? { reps: repsValue, holdSeconds: holdSec, technique: 'isometric' as const } : {}),
              }
            : {
                reps: repsValue,
                rir: 3,
                weight: 0,
                ...(tplIsIso ? { holdSeconds: holdSec, technique: 'isometric' as const } : {}),
              },
        );
        // Тяжёлое упражнение с весом получает такую же разминочную рампу, как в
        // билдере: иначе добавка MEV ломает контракт «у всех тяжёлых есть разминка».
        const topW = Math.max(0, ...workSets.map((x) => Number(x.weight) || 0));
        const warmup = character === 'тяж' && topW > 0 && !tplIsIso ? buildArmWarmupSets(topW) : [];
        sess.exercises.push({
          muscle: mus as any,
          name: tpl.name,
          role: 'accessory',
          character,
          sets: setsCount,
          repsRange,
          rir: Math.max(2, donor?.rir ?? 3),
          workSets,
          ...(tplIsIso ? { isStatic: true, holdSeconds: holdSec } : {}),
          ...(warmup.length ? { warmupSets: warmup } : {}),
          movementPattern: tpl.movementPattern as any,
          substitutionGroup: tpl.substitutionGroup,
          exerciseId: tpl.id,
          equipment: tpl.equipment,
          loadMode: mode,
          provenance: 'finalizer',
          provenanceSource: 'arm-finalize:mev-floor',
          comment: 'добивка до MEV (второе упражнение группы)',
        });
        totals[mus] += sets;
        addedSets += sets;
        if (zeroStart) {
          zeroFloorAddedMuscles.add(mus);
          zeroFloorAddedSets += sets;
        }
        need -= sets;
      }
    }
  }
  if (addedSets > 0) {
    plan.rationale.push(
      `MEV-floor: +${ruCount(addedSets, RU_EXERCISES)} — добор мышц, которым per-exercise cap не давал дойти до минимума (не в делоде/тейпере).`,
    );
  }
  if (zeroFloorAddedSets > 0) {
    plan.rationale.push(
      `MEV-floor (opt-in 0-сетовые мышцы): ${Array.from(zeroFloorAddedMuscles).join(', ')} — +${ruCount(zeroFloorAddedSets, RU_SETS)} по явному allowlist mevFloorZeroMuscles (практика/эвристика, капы слота/сессии учтены).`,
    );
  }
}

/**
 * Hook-кап как ИСПОЛНЯЕМЫЙ гейт (аудит 2026-11, P0-2).
 *
 * Мельконян 2026 (PMID 42741895, n=46): hook-техника ассоциирована с травмой
 * локтя (OR 2.5, 95% CI 1.1–5.8, exploratory); Marotta 2026
 * (doi:10.3390/app16020713, ЭМГ hook) — flexor-pronator нагрузка; кап 12 —
 * практика (эвристика клуба, не РКИ), а не измеренный порог. Раньше кап был только предупреждением:
 * hook-план давал 18–24 сета при капе 12. Теперь excess срезается с supinators
 * (драйвер hook) и, если есть место, переносится в pronation/rising того же
 * сеанса (toproll-вектор).
 */
function enforceHookCap(plan: ArmPlan, level: string): void {
  const snap: any = plan.inputSnapshot || {};
  const technique = String(plan.technique || 'balanced');
  const explicit = snap.hookCapSets != null;
  if (technique !== 'hook' && !explicit) return;
  const cap = Number(snap.hookCapSets) > 0 ? Number(snap.hookCapSets) : 12;
  for (const wk of plan.weeks) {
    if (wk.deload || wk.taper || wk.phase === 'deload' || wk.phase === 'peaking') continue;
    const vol = hookVolumeOf(wk as any);
    if (vol <= cap) continue;
    let toCut = vol - cap;
    let moved = 0;
    const donors = wk.sessions
      .flatMap((s) => s.exercises)
      .filter((e) => isHookVolumeExercise(e as any) && e.sets > 1)
      .sort((a, b) => {
        const sa = a.muscle === 'supinators' ? 0 : 1;
        const sb = b.muscle === 'supinators' ? 0 : 1;
        if (sa !== sb) return sa - sb;
        const ra = a.role === 'accessory' ? 0 : 1;
        const rb = b.role === 'accessory' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        return b.sets - a.sets;
      });
    // Недельные итоги для MRV-проверки переноса.
    const weekTotals: Record<string, number> = {};
    for (const s of wk.sessions)
      for (const e of s.exercises) weekTotals[e.muscle] = (weekTotals[e.muscle] || 0) + e.sets;
    for (const ex of donors) {
      if (toCut <= 0) break;
      const cut = Math.min(toCut, Math.max(0, ex.sets - 1));
      if (cut <= 0) continue;
      ex.sets -= cut;
      ex.workSets = ex.workSets.slice(0, ex.sets);
      weekTotals[ex.muscle] = Math.max(0, (weekTotals[ex.muscle] || 0) - cut);
      toCut -= cut;
      const sess = wk.sessions.find((s) => s.exercises.includes(ex));
      let toAdd = cut;
      if (sess) {
        for (const t of sess.exercises) {
          if (toAdd <= 0) break;
          if (t.muscle !== 'pronators' && t.muscle !== 'risers') continue;
          // Перенос не должен выводить целевую мышцу за MRV (review 2026-11).
          const mrv = Number(plan.mrvByMuscle?.[t.muscle] ?? 99);
          const mrvRoom = Number.isFinite(mrv) ? Math.max(0, mrv - (weekTotals[t.muscle] || 0)) : 99;
          const room = Math.min(Math.max(0, perExerciseCap(t.muscle, level) - t.sets), mrvRoom);
          const add = Math.min(toAdd, room);
          if (add <= 0) continue;
          const last = t.workSets[t.workSets.length - 1];
          for (let i = 0; i < add; i++) {
            t.workSets.push(
              last
                ? { ...last, rir: Math.min(5, (Number(last.rir) || 0) + 1) }
                : { reps: t.repsRange[0], rir: 3, weight: 0 },
            );
          }
          t.sets += add;
          weekTotals[t.muscle] = (weekTotals[t.muscle] || 0) + add;
          toAdd -= add;
          moved += add;
        }
      }
    }
    const after = hookVolumeOf(wk as any);
    const residual = after > cap ? ` остаток ${after} > ${cap} (упражнения нельзя резать ниже 1 сета)` : '';
    plan.rationale.push(
      moved > 0
        ? `Н${wk.week}: hook-объём ${vol} > капа ${cap} — срезано и перенесено в pronation/rising ${moved} сетов (flexor-pronator: Melkonyan 2026 PMID 42741895 + Marotta 2026 doi:10.3390/app16020713; кап — практика); баланс ниже может срезать часть переноса.${residual}`
        : `Н${wk.week}: hook-объём ${vol} > капа ${cap} — срезано ${vol - cap}, перенести некуда (нет pronation/rising в том же сеансе).${residual}`,
    );
  }
}

/**
 * Перенос частоты (roadmap P0-3): если мышца стоит в ОДНОЙ сессии и держит 4+
 * сета, часть переносится во вторую сессию — частота 2×/нед при том же объёме.
 * Порог 4 сета / 40% — эвристика (практика тренеров), не измеренная величина.
 */
function splitMuscleFrequency(plan: ArmPlan, level: string, only?: readonly string[]): void {
  const scope = only && only.length ? new Set(only) : null;
  for (const wk of plan.weeks) {
    if (wk.deload || wk.taper || wk.phase === 'deload' || wk.phase === 'peaking') continue;
    const noted = new Set<string>();
    for (const mus of ARM_MUSCLES) {
      if (scope && !scope.has(mus)) continue;
      const holding = wk.sessions.filter(
        (s) => s.sessionTag !== 'LegsCore' && s.sessionTag !== 'Test' && s.exercises.some((e) => e.muscle === mus),
      );
      if (holding.length !== 1) continue;
      const donorSess = holding[0];
      const donor = donorSess.exercises
        .filter((e) => e.muscle === mus && e.provenanceSource !== 'arm-test-week')
        .sort((a, b) => b.sets - a.sets)[0];
      // Приоритет покрытия разрешает донора с 3 сетами (иначе 4): это даёт
      // вторую сессию side_pressure/grip_support/biceps_long без роста объёма.
      const minDonor = (plan.inputSnapshot as any)?.coveragePriority ? 3 : 4;
      if (!donor || donor.sets < minDonor) continue;
      const cap = perExerciseCap(mus, level);
      const weekly = donor.sets;
      const move = Math.max(2, Math.min(cap - 1, Math.floor(weekly * 0.4), weekly - 2));
      if (move < 2) continue;
      // Целевая сессия: без этой мышцы, есть место по упражнениям и сетам, не LegsCore/Test.
      const targetSess = wk.sessions.find((s) => {
        if (s === donorSess || s.sessionTag === 'LegsCore' || s.sessionTag === 'Test') return false;
        if (s.exercises.some((e) => e.muscle === mus)) return false;
        const lim = sessionLimitsForPlan(plan, level, s);
        if (s.exercises.length >= lim.maxExercises) return false;
        const sets = s.exercises.reduce((a, e) => a + (Number(e.sets) || 0), 0);
        return sets + move <= lim.maxSets;
      });
      if (!targetSess) continue;
      const groups = ARM_MUSCLE_SG[mus] || [];
      const usedHere = new Set(targetSess.exercises.map((e) => e.exerciseId).filter(Boolean) as string[]);
      const pool = ARM_EXERCISES.filter((e) => {
        if (usedHere.has(e.id)) return false;
        const sg = String(e.substitutionGroup || '').toLowerCase();
        const mp = String(e.movementPattern || '').toLowerCase();
        if (!groups.some((g) => sg === g || sg.includes(g) || mp.includes(g))) return false;
        if (
          mobilityBlockReason(
            e,
            Array.isArray((plan.inputSnapshot as any)?.mobilityRestrictions)
              ? (plan.inputSnapshot as any).mobilityRestrictions
              : [],
          )
        )
          return false;
        if (
          !armEquipmentAllows(
            String(e.equipment || ''),
            effectiveEquipmentForPlan(plan),
          )
        )
          return false;
        return true;
      });
      const tpl = pool[wk.week % Math.max(1, pool.length)];
      if (!tpl) continue;
      // Снимаем сеты с донора и создаём второе упражнение в целевой сессии.
      donor.sets -= move;
      donor.workSets = donor.workSets.slice(0, donor.sets);
      const baseSet = donor.workSets[0];
      // Режим нагрузки — от шаблона, а не от донора: резина/свой вес не получают
      // килограммы донора (иначе «≈5 кг · резина», review 2026-11).
      const tplMp = String(tpl.movementPattern || '').toLowerCase();
      const mode: ArmExercise['loadMode'] =
        tpl.equipment === 'bodyweight'
          ? 'bodyweight'
          : tpl.equipment === 'band'
            ? 'band'
            : String(tpl.id || '')
                  .toLowerCase()
                  .includes('iso') || tplMp.includes('isometric')
              ? 'isometric'
              : 'tool';
      const external = mode === 'tool' || mode === 'isometric';
      const splitSets = Array.from({ length: move }, () =>
        baseSet
          ? { ...baseSet, weight: external ? baseSet.weight : 0 }
          : { reps: donor.repsRange[0], rir: 3, weight: 0 },
      );
      // Тяжёлое упражнение с весом получает такую же разминочную рампу, как в билдере.
      const splitTop = Math.max(0, ...splitSets.map((x) => Number(x.weight) || 0));
      const splitWarmup = donor.character === 'тяж' && splitTop > 0 ? buildArmWarmupSets(splitTop) : [];
      targetSess.exercises.push({
        muscle: mus as any,
        name: tpl.name,
        role: 'accessory',
        character: donor.character,
        sets: move,
        repsRange: donor.repsRange,
        rir: Math.max(2, donor.rir),
        workSets: splitSets,
        ...(splitWarmup.length ? { warmupSets: splitWarmup } : {}),
        movementPattern: tpl.movementPattern as any,
        substitutionGroup: tpl.substitutionGroup,
        exerciseId: tpl.id,
        equipment: tpl.equipment,
        loadMode: mode,
        provenance: 'finalizer',
        provenanceSource: 'arm-finalize:frequency-split',
        comment: 'перенос частоты: вторая сессия мышцы (объём тот же)',
      });
      if (!noted.has(mus)) {
        noted.add(mus);
        plan.rationale.push(
          `Н${wk.week}: ${mus} — частота 2×/нед (${move} сетов перенесены во вторую сессию, объём тот же).`,
        );
      }
    }
  }
}

export function finalizeArmPlan(plan: ArmPlan, opts?: { level?: string; tableRatio?: number }): ArmPlan {
  const level = opts?.level || plan.level || 'intermediate';
  // 26.10.2026: ratio брался хардкодом 0.55 — для армлифтинга билдер ставит 0.2,
  // но финализатор снова требовал стол и мог добавить TableTech с пронацией.
  const snapRatio = Number((plan.inputSnapshot as any)?.tableTimeRatio);
  const tableRatio =
    opts?.tableRatio ??
    (Number.isFinite(snapRatio) && snapRatio > 0 ? snapRatio : plan.discipline === 'armlifting' ? 0.2 : 0.55);

  ensurePronSupBalance(plan, level);
  ensureFlexExtBalance(plan, level);
  ensureSidePressureGuard(plan);
  ensureGripCoverage(plan, level);
  ensureCocCoverage(plan, level);
  // Стол — ДО кривой тейпера: иначе добавка 2 сетов пронации ложится
  // в уже срезанную хвостовую неделю мимо кривой (нашёл аудит).
  ensureTableTime(plan, tableRatio);
  applyCycleTaperPreset(plan);
  // PRO-PLAN P0-3: донорское перераспределение явных блоков специализации
  // (legacy-блоки без tradeoff — no-op; повторная финализация защищена флагом).
  try {
    const sched = plan.specializationSchedule;
    const hasTradeoff = !!(sched?.active && sched.blocks?.some((b: any) => b.tradeoff));
    if (hasTradeoff && !(plan as any)._tradeoffRationaleAdded) {
      applyArmTradeoffToPlan(plan, sched as any, level);
      // Флаг _tradeoffApplied выставляет движок только при реальном снятии;
      // строка rationale — один раз на план (контракт существующих тестов).
      (plan as any)._tradeoffRationaleAdded = true;
      plan.rationale.push(
        `Донорское перераспределение: снятие прямых изоляций доноров до MEV в блоке(ах) специализации.`,
      );
    }
  } catch {
    plan.rationale.push('⚠ Донорское перераспределение недоступно — специализация без снятия доноров.');
  }
  capEnforcement(plan, level);
  // side_pressure/grip_pinch/core_anchor — ДО MEV-floor: floor забирает последний
  // свободный слот, и эти мышцы остаются 1×. Остальные разносим после floor.
  const covPriority = !!(plan.inputSnapshot as any)?.coveragePriority;
  splitMuscleFrequency(
    plan,
    level,
    covPriority ? ['side_pressure', 'grip_pinch', 'core_anchor', 'brachioradialis'] : ['side_pressure'],
  );
  ensureMevFloor(plan, level);
  // Hook-кап — ПОСЛЕ floor: иначе добор MEV возвращал срезанные supinators/risers
  // и объём снова уходил за кап (проверено дампом: 23 при капе 12).
  enforceHookCap(plan, level);
  // Тестовая неделя — ДО rebalance/frequency: её сеты должны попасть в effective-MRV,
  // иначе гард видит только direct и пропускает перегруз (review 2026-11).
  try {
    const every = Number((plan.inputSnapshot as any)?.testWeekEvery);
    if (Number.isFinite(every) && every > 0) {
      const inj = injectArmTestWeek(plan, { every, level, goal: String((plan as any).goal || '') });
      plan.weeks = inj.plan.weeks;
      (plan as any)._testWeekApplied = true;
      for (const line of inj.notes) plan.rationale.push(line);
    }
  } catch {
    plan.rationale.push('⚠ Тестовая неделя недоступна — замеры не вставлены.');
  }
  // Частота 2×/нед — после floor, но ДО rebalance: баланс срезает сеты, и донор
  // перестаёт дотягивать до порога переноса. side уже разнесён выше.
  splitMuscleFrequency(plan, level); // Технический курикулум (roadmap §5 п.8): 1 дрилл/нед, низкая усталость.
  // После split (не отнимает слот у частоты), до rebalance (его сеты входят в MRV).
  try {
    const tech = applyArmTechniqueCurriculum(plan, { level, goal: String((plan as any).goal || 'strength') });
    plan.weeks = tech.plan.weeks;
    (plan as any).techniqueCurriculum = (tech.plan as any).techniqueCurriculum;
    (plan as any)._techniqueApplied = true;
  } catch {
    plan.rationale.push('⚠ Технический курикулум недоступен — дриллы не добавлены.');
  }
  rebalanceArmIndirectOverflow(plan, level);
  enforceSessionLimits(plan, level);
  orderSessionExercises(plan);
  assignHoldsAndStatics(plan);
  dedupeAngles(plan);
  injectTendonConditioning(plan, level);
  enforceInputSafety(plan);
  // Возврат к нагрузке: финализатор добавляет упражнения (flex/ext, MEV-floor,
  // тест-неделя) и переставляет холды — caps переприменяем идемпотентно, чтобы
  // финальный план не нарушал вес/RIR/холд (без returnToLoad — no-op).
  try {
    const snapRt = (plan.inputSnapshot as any)?.returnToLoad as ArmReturnToLoadApply | undefined;
    if (snapRt && typeof snapRt === 'object') {
      applyArmReturnToLoadCapsToPlan(plan, snapRt);
    }
  } catch {
    /* caps возврата уже применены билдером; финализатор не должен падать */
  }
  // P1-6: эффективный объём (прямой+косвенный) в MRV-контроле — warning (идемпотентно).
  try {
    if (!(plan as any)._indirectChecked) {
      const lines = armIndirectOverflowWarnings(plan, level);
      if (lines.length) {
        if (!plan.safetyWarnings) plan.safetyWarnings = [];
        const seen = new Set(plan.safetyWarnings);
        for (const l of lines)
          if (!seen.has(l)) {
            plan.safetyWarnings.push(l);
            seen.add(l);
          }
      }
      (plan as any)._indirectChecked = true;
    }
  } catch {
    /* опционально */
  }

  // Финальная honest-строка: ниже MEV после ВСЕХ объёмо-меняющих пассов
  // (floor → hook-кап → rebalance). Раньше причина «канон сессии» писалась до
  // этих пассов и врала, когда сет срезал rebalance (review 2026-11).
  try {
    // Волна 20: эффективный MEV с учётом калибровки MEV по факту (иначе диагностика
    // ругалась бы на объём ниже калиброванного порога/выше сниженного).
    const mevOverrides = armMevCalibrationOverrides((plan.inputSnapshot as any)?.mevCalibration, level);
    const below: Record<string, number[]> = {};
    for (const wk of plan.weeks) {
      if (wk.deload || wk.taper || wk.phase === 'deload' || wk.phase === 'peaking') continue;
      const scale = Number((wk as any).weekMult);
      if (Number.isFinite(scale) && scale > 0 && scale < 0.7) continue;
      const wkScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
      const agg = aggregateArmVolume([wk as any]);
      for (const m of ARM_MUSCLES) {
        const sets = agg[m]?.directSets || 0;
        const lmDiag = getArmLandmarks(level, m);
        const mrvDiag = Number(plan.mrvByMuscle?.[m] ?? lmDiag.mrv);
        const mevEff = Math.min(mevOverrides[m] ?? lmDiag.mev, mrvDiag);
        const mev = Math.round(mevEff * wkScale);
        if (sets > 0 && sets < mev) (below[m] ||= []).push(wk.week);
      }
    }
    for (const [m, weeks] of Object.entries(below)) {
      plan.rationale.push(
        `${m}: Н${weeks.join(', Н')} ниже MEV после floor/капа/rebalance — канон сессии/кап упражнения (слоты и капы не поднимаются).`,
      );
    }
  } catch {
    /* диагностика опциональна */
  }

  // ARM-R02: лимит времени сессии (идемпотентная подрезка) после добавлений финализатора.
  try {
    const maxMin = Number((plan.inputSnapshot as any)?.maxSessionMinutes);
    if (Number.isFinite(maxMin) && maxMin > 0) trimArmPlanToSessionBudget(plan, maxMin);
  } catch {
    /* лимит времени не применён — не блокируем финализацию */
  }
  // Итоговый пересчёт weeklyVolume, durationMin и tableRatio
  const weeklyVolume: Record<number, any> = {};
  for (const wk of plan.weeks) {
    for (const s of wk.sessions || []) {
      try {
        s.durationMin = estimateArmSessionDuration(s).durationMin;
      } catch {
        /* опционально */
      }
    }
    const tableSess = (wk.sessions || []).filter((s) => s.tableTime).length;
    (wk as any).tableRatio = wk.sessions?.length ? Math.round((tableSess / wk.sessions.length) * 100) / 100 : 0;
    weeklyVolume[wk.week] = armWeeklyVolumeFor([wk as any]);
  }
  plan.weeklyVolume = weeklyVolume;

  // Tendon-бюджет как модель (roadmap §5 п.10): кондиционирование отдельно от
  // спортивной работы. Лимит уровня применяется только к кондиционированию;
  // спортивные сеты показываются без выдуманного капа.
  try {
    const tendonBudget: Record<number, any> = {};
    for (const wk of plan.weeks) {
      const exercises = wk.sessions.flatMap((s) => s.exercises);
      const budget = armTendonBudgetFor(exercises as any, level);
      tendonBudget[wk.week] = budget;
      if (budget.overConditioning && !wk.deload && !wk.taper && wk.phase !== 'peaking') {
        if (!plan.safetyWarnings) plan.safetyWarnings = [];
        const line = `Н${wk.week}: ${budget.note}`;
        if (!plan.safetyWarnings.includes(line)) plan.safetyWarnings.push(line);
      }
    }
    (plan as any).tendonBudget = tendonBudget;
  } catch {
    /* бюджет опционален */
  }
  // Валидация — часть плана, а не только UI-refresh: API-потребители не должны
  // получать план без validation (раньше её считал только refreshArmPlanSnapshot).
  try {
    plan.validation = validateArmPlan(plan, level);
  } catch {
    /* валидатор не должен ломать сборку */
  }
  return plan;
}
