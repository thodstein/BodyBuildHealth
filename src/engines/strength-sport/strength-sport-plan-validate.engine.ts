/**
 * strength-sport-plan-validate.engine.ts — живая валидация плана ТА/стронга (волна 15, P1).
 *
 * ЗАЧЕМ: `plan.validation` — снимок, который builder/finalize/цикл записали в момент сборки.
 * После ручной правки сета/упражнения/веса ПМ/пересборки остатка он устаревал: UI и коуч
 * показывали «ошибок 0» на плане с нечисловым весом или sets ≠ workSets.length (или наоборот
 * старые ошибки на уже исправленном плане).
 *
 * Контракт:
 * - чистая функция: вход не мутируется (недельные суммы пересчитываются на поверхностной
 *   копии недели), без Date/random, порядок ошибок/предупреждений детерминирован;
 * - НЕ читает снимок `plan.validation` — только текущее содержимое плана;
 * - новых медицинских чисел/порогов нет: коридор pct — существующие PCT_MIN/PCT_MAX
 *   (strength-sport-load-edit.engine.ts), placeholder-ПМ — usedPlaceholderKeysForPlan
 *   (strength-sport-pool.engine.ts), суммы — recomputeWeekTotals (strength-sport-aggregates.ts);
 * - pct === 0 — существующий сентинел «% не задан» (legacyWorkSets/bodyweight/циклы без pct),
 *   не ошибка; отсутствие pct тоже допустимо;
 * - pct < 0 или pct > PCT_MAX — ошибка; 0 < pct < PCT_MIN — в тейпер/делод-неделе тихо
 *   (множители тейпера честно опускают pct), в обычной неделе предупреждение, не ошибка:
 *   в каталоге циклов (ss-sm-base-12, ss-sm-trio-12 и др.) аксессуары заданы 15–25% ПМ
 *   и переносятся в план как есть, такой план легитимен;
 * - bodyweight-упражнение с весом/pct > 0 — предупреждение (модель нагрузки: 0 кг / pct 0;
 *   план остаётся исполняемым, но цифры расходятся с каталогом);
 * - при структурных ошибках недели по sessions/exercises/workSets недельные суммы не пересчитываются;
 * - Волна 21 (F-7): группы суперсетов (`supersetGroup`) — нестроковое поле → warning
 *   «supersetGroup не строка» (null/undefined/пустая/пробельная строка игнорируются);
 *   для каждой непустой группы после trim в сессии: < 2 участников → warning
 *   «…содержит менее 2 упражнений», > 4 → warning «…больше 4 упражнений» (UX-лимиты
 *   SUPERSET_MIN_MEMBERS/SUPERSET_MAX_MEMBERS, не медчисла; метка группы A/B/… по
 *   порядку первых вхождений). Существующие warnings/errors не меняются; ok по-прежнему
 *   зависит только от errors;
 * - ok === (errors.length === 0).
 */
import type { StrengthSportPlan, StrengthSportWeek } from './strength-sport.types';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { PCT_MAX, PCT_MIN, isSanePct } from './strength-sport-load-edit.engine';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { usedPlaceholderKeysForPlan } from './strength-sport-pool.engine';

export interface LivePlanValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  live: true;
}

// Волна 21 (F-7): UX-лимит участников суперсета (синхронно SUPERSET_MIN/MAX_MEMBERS
// в strength-sport-supersets.engine.ts; не медицинское число — импорт движка создал бы цикл).
const SUPERSET_MIN_MEMBERS_SS = 2;
const SUPERSET_MAX_MEMBERS_SS = 4;

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function rawText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v === undefined || v === null) return String(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try {
    const j = JSON.stringify(v);
    return j === undefined ? String(v) : j;
  } catch {
    return String(v);
  }
}

function roundTonnage(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function checkStrengthSportPlanLive(plan: StrengthSportPlan): LivePlanValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenWarnings = new Set<string>();
  const addWarning = (msg: string): void => {
    if (!msg || seenWarnings.has(msg)) return;
    seenWarnings.add(msg);
    warnings.push(msg);
  };

  const p: any = plan as any;
  if (!p || typeof p !== 'object' || Array.isArray(p)) {
    errors.push('План отсутствует или не является объектом');
    return { ok: false, errors, warnings, live: true };
  }

  const rawWeeks = p.weeksData;
  const weeks: any[] | null = Array.isArray(rawWeeks) ? rawWeeks : null;
  if (!weeks) {
    errors.push('weeksData отсутствует или не является массивом');
  } else if (weeks.length === 0) {
    errors.push('weeksData пуст — в плане нет ни одной недели');
  }

  // Число недель плана vs фактическое weeksData — мягкая несогласованность.
  if (weeks) {
    const declared = p.weeks;
    if (!isFiniteNum(declared) || !Number.isInteger(declared) || declared <= 0) {
      addWarning(
        `plan.weeks не задан или некорректен (${rawText(declared)}); фактически недель weeksData: ${weeks.length}`,
      );
    } else if (declared !== weeks.length) {
      addWarning(`plan.weeks=${declared} не совпадает с числом недель weeksData=${weeks.length}`);
    }
  }

  if (!Array.isArray(p.rationale)) {
    addWarning('rationale не является массивом');
  } else if (p.rationale.some((r: unknown) => typeof r !== 'string')) {
    addWarning('rationale содержит нестроковые записи');
  }

  const seenWeekNumbers = new Set<number>();
  if (weeks) {
    for (let wi = 0; wi < weeks.length; wi++) {
      const wk = weeks[wi];
      if (!wk || typeof wk !== 'object' || Array.isArray(wk)) {
        errors.push(`weeksData[${wi}]: неделя не является объектом`);
        continue;
      }

      const weekRaw = wk.week;
      const weekNo = isFiniteNum(weekRaw) && Number.isInteger(weekRaw) && weekRaw >= 1 ? weekRaw : null;
      const taperOrDeloadWeek = !!(wk as { taper?: unknown }).taper || !!(wk as { deload?: unknown }).deload;
      if (weekNo === null) {
        errors.push(`weeksData[${wi}]: некорректный номер недели (${rawText(weekRaw)})`);
      } else if (seenWeekNumbers.has(weekNo)) {
        errors.push(`weeksData[${wi}]: дубль номера недели ${weekNo}`);
      } else {
        seenWeekNumbers.add(weekNo);
      }
      const wLabel = weekNo !== null ? `Нед ${weekNo}` : `weeksData[${wi}]`;

      // Волна 21 (F-8): пользовательское название блока/фазы — только строка ≤60 символов;
      // пустая/пробельная строка допустима (игнор, UI покажет обычный заголовок).
      if (wk.phaseTitle !== undefined) {
        if (typeof wk.phaseTitle !== 'string') addWarning(`${wLabel}: phaseTitle не строка`);
        else if (wk.phaseTitle.length > 60) addWarning(`${wLabel}: phaseTitle длиннее 60 символов`);
      }

      const sessionsRaw = wk.sessions;
      let sessions: any[] | null = null;
      // Структурные ошибки sessions/exercises/workSets: пересчёт недельных сумм для такой
      // недели пропускаем (recomputeWeekTotals ожидает валидные массивы).
      let weekStructureBroken = false;
      if (!Array.isArray(sessionsRaw)) {
        weekStructureBroken = true;
        errors.push(`${wLabel}: sessions отсутствует или не является массивом`);
      } else {
        sessions = sessionsRaw;
        if (sessions.length === 0) {
          addWarning(`${wLabel}: нет ни одной сессии (sessions пуст)`);
        }
      }

      if (sessions) {
        for (let si = 0; si < sessions.length; si++) {
          const sess = sessions[si];
          if (!sess || typeof sess !== 'object' || Array.isArray(sess)) {
            weekStructureBroken = true;
            errors.push(`${wLabel}: сессия #${si + 1} не является объектом`);
            continue;
          }
          const dayRaw = sess.day;
          const dayLabel = isFiniteNum(dayRaw) ? `день ${dayRaw}` : `сессия #${si + 1}`;
          const sPrefix = `${wLabel}, ${dayLabel}`;
          const exsRaw = sess.exercises;
          if (!Array.isArray(exsRaw)) {
            weekStructureBroken = true;
            errors.push(`${sPrefix}: exercises отсутствует или не является массивом`);
            continue;
          }
          if (exsRaw.length === 0) {
            addWarning(`${sPrefix}: нет ни одного упражнения`);
          }

          const seenExerciseIds = new Set<string>();
          for (let ei = 0; ei < exsRaw.length; ei++) {
            const ex = exsRaw[ei];
            if (!ex || typeof ex !== 'object' || Array.isArray(ex)) {
              weekStructureBroken = true;
              errors.push(`${sPrefix}: упражнение #${ei + 1} не является объектом`);
              continue;
            }
            const idRaw = ex.id;
            const id = typeof idRaw === 'string' ? idRaw.trim() : '';
            const exPrefix = id ? `${sPrefix}, ${id}` : `${sPrefix}, упражнение #${ei + 1}`;
            if (!id) {
              errors.push(`${sPrefix}: упражнение #${ei + 1}: пустой id`);
            } else if (seenExerciseIds.has(id)) {
              addWarning(`${sPrefix}: упражнение ${id} встречается в сессии повторно`);
            } else {
              seenExerciseIds.add(id);
            }

            const setsRaw = ex.sets;
            let setsNum: number | null = null;
            if (!isFiniteNum(setsRaw)) {
              errors.push(`${exPrefix}: sets не число (${rawText(setsRaw)})`);
            } else if (setsRaw < 0) {
              errors.push(`${exPrefix}: sets отрицательный (${setsRaw})`);
            } else if (!Number.isInteger(setsRaw)) {
              errors.push(`${exPrefix}: sets не целое число (${setsRaw})`);
            } else {
              setsNum = setsRaw;
            }

            const exWeight = ex.weight;
            let maxExtWeight = 0;
            if (!isFiniteNum(exWeight)) {
              errors.push(`${exPrefix}: вес упражнения не число (${rawText(exWeight)})`);
            } else if (exWeight < 0) {
              errors.push(`${exPrefix}: вес упражнения отрицательный (${exWeight})`);
            } else {
              maxExtWeight = Math.max(maxExtWeight, exWeight);
            }
            const exRir = ex.rir;
            if (!isFiniteNum(exRir)) {
              errors.push(`${exPrefix}: RIR упражнения не число (${rawText(exRir)})`);
            } else if (exRir < 0) {
              errors.push(`${exPrefix}: RIR упражнения отрицательный (${exRir})`);
            }
            const exReps = ex.reps;
            if (typeof exReps === 'string') {
              if (!exReps.trim()) errors.push(`${exPrefix}: reps упражнения пусто`);
            } else if (isFiniteNum(exReps)) {
              if (exReps < 0) errors.push(`${exPrefix}: reps упражнения отрицательные (${exReps})`);
            } else {
              errors.push(`${exPrefix}: reps упражнения не задано (${rawText(exReps)})`);
            }

            let maxExtPct = 0;
            const wsRaw = ex.workSets;
            if (wsRaw === undefined) {
              addWarning(`${exPrefix}: нет workSets (legacy-формат) — проверка подходов пропущена`);
            } else if (!Array.isArray(wsRaw)) {
              weekStructureBroken = true;
              errors.push(`${exPrefix}: workSets не является массивом`);
            } else {
              if (wsRaw.length === 0) {
                addWarning(`${exPrefix}: workSets пуст (legacy-формат) — проверка подходов пропущена`);
              }
              if (setsNum !== null && setsNum !== wsRaw.length) {
                errors.push(`${exPrefix}: sets=${setsNum} ≠ workSets.length=${wsRaw.length}`);
              }
              for (let si2 = 0; si2 < wsRaw.length; si2++) {
                const ws = wsRaw[si2];
                if (!ws || typeof ws !== 'object' || Array.isArray(ws)) {
                  weekStructureBroken = true;
                  errors.push(`${exPrefix}: workSets[${si2}] не является объектом`);
                  continue;
                }
                const w = ws.weight;
                if (!isFiniteNum(w)) {
                  errors.push(`${exPrefix}: workSets[${si2}]: вес не число (${rawText(w)})`);
                } else if (w < 0) {
                  errors.push(`${exPrefix}: workSets[${si2}]: вес отрицательный (${w})`);
                } else if (w > 0) {
                  maxExtWeight = Math.max(maxExtWeight, w);
                }
                const r = ws.reps;
                if (!isFiniteNum(r)) {
                  errors.push(`${exPrefix}: workSets[${si2}]: повторы не число (${rawText(r)})`);
                } else if (r < 0) {
                  errors.push(`${exPrefix}: workSets[${si2}]: повторы отрицательные (${r})`);
                }
                const rir = ws.rir;
                if (!isFiniteNum(rir)) {
                  errors.push(`${exPrefix}: workSets[${si2}]: RIR не число (${rawText(rir)})`);
                } else if (rir < 0) {
                  errors.push(`${exPrefix}: workSets[${si2}]: RIR отрицательный (${rir})`);
                }
                const pct = ws.pct;
                if (pct !== undefined && pct !== null) {
                  if (!isFiniteNum(pct)) {
                    errors.push(`${exPrefix}: workSets[${si2}]: pct не число (${rawText(pct)})`);
                  } else if (pct < 0 || pct > PCT_MAX) {
                    errors.push(`${exPrefix}: workSets[${si2}]: pct=${pct} вне коридора ${PCT_MIN}–${PCT_MAX}`);
                  } else if (pct > 0) {
                    if (pct < PCT_MIN && !taperOrDeloadWeek) {
                      // В тейпер/делод-неделе множители тейпера могут честно опускать pct ниже PCT_MIN
                      // (builder/cycle-peaking, ~29.4–29.8%) — тихо. В обычной неделе это
                      // предупреждение: аксессуары каталога циклов заданы 15–25% ПМ и переносятся
                      // в план как есть, такой план легитимен (не error).
                      addWarning(
                        `${exPrefix}: workSets[${si2}]: pct=${pct} ниже PCT_MIN=${PCT_MIN} (коридор ${PCT_MIN}–${PCT_MAX}) — допустимо для аксессуаров из циклов`,
                      );
                    }
                    maxExtPct = Math.max(maxExtPct, pct);
                  }
                }
              }
            }

            if (id && isBodyweightExerciseSS(id) && (maxExtWeight > 0 || maxExtPct > 0)) {
              const parts: string[] = [];
              if (maxExtWeight > 0) parts.push(`вес ${maxExtWeight} кг`);
              if (maxExtPct > 0) parts.push(`pct ${maxExtPct}%`);
              addWarning(
                `${sPrefix}: bodyweight-упражнение ${id} задано с внешней нагрузкой (${parts.join(', ')}) — в модели нагрузки bodyweight вес не назначается (0 кг / pct 0)`,
              );
            }
          }

          // Волна 21 (F-7): группы суперсетов сессии — метки A/B/… по порядку первых
          // вхождений (тот же алгоритм, что supersetGroupLabel в supersets-движке;
          // импорт движка здесь не нужен, чтобы не замыкать граф derived → validate).
          const supersetOrder: string[] = [];
          const supersetCounts = new Map<string, number>();
          let nonStringSupersetReported = false;
          for (const rawEx of exsRaw) {
            if (!rawEx || typeof rawEx !== 'object' || Array.isArray(rawEx)) continue;
            const rawGroup = (rawEx as { supersetGroup?: unknown }).supersetGroup;
            if (rawGroup === undefined || rawGroup === null) continue;
            if (typeof rawGroup !== 'string') {
              if (!nonStringSupersetReported) {
                addWarning(`${sPrefix}: supersetGroup не строка`);
                nonStringSupersetReported = true;
              }
              continue;
            }
            const g = rawGroup.trim();
            if (!g) continue;
            if (!supersetCounts.has(g)) {
              supersetOrder.push(g);
              supersetCounts.set(g, 0);
            }
            supersetCounts.set(g, (supersetCounts.get(g) || 0) + 1);
          }
          for (let gi = 0; gi < supersetOrder.length; gi++) {
            const g = supersetOrder[gi];
            const count = supersetCounts.get(g) || 0;
            const label =
              gi < 26 ? String.fromCharCode(65 + gi) : `${String.fromCharCode(65 + (gi % 26))}${Math.floor(gi / 26)}`;
            if (count < SUPERSET_MIN_MEMBERS_SS) {
              addWarning(`${sPrefix}: суперсет ${label} («${g}») содержит менее 2 упражнений — минимум 2`);
            } else if (count > SUPERSET_MAX_MEMBERS_SS) {
              addWarning(`${sPrefix}: суперсет ${label} («${g}») содержит больше 4 упражнений — максимум 4`);
            }
          }
        }
      }

      // Недельные суммы — пересчёт на поверхностной копии недели (вход не мутируется).
      // Структурно битую неделю (null/не-массив в sessions/exercises/workSets) не пересчитываем:
      // ошибки уже записаны выше, а recomputeWeekTotals не должен падать/давать ложные сверки.
      if (sessions && !weekStructureBroken) {
        const clone: StrengthSportWeek = {
          ...(wk as StrengthSportWeek),
          sessions: sessions as StrengthSportWeek['sessions'],
        };
        recomputeWeekTotals(clone);
        const origSets = wk.totalSets;
        const origTonnage = wk.totalTonnage;
        const expSets = Number(clone.totalSets) || 0;
        const expTonnage = Number(clone.totalTonnage) || 0;
        // Отсутствие поля — legacy-формат (не считаем расхождением); если поле
        // задано (числом/строкой/NaN) и не сходится с пересчётом — warn.
        if (origSets !== undefined && origSets !== null && (!isFiniteNum(origSets) || origSets !== expSets)) {
          addWarning(`${wLabel}: totalSets=${rawText(origSets)} ≠ пересчёт ${expSets} (агрегаты недели устарели)`);
        }
        if (
          origTonnage !== undefined &&
          origTonnage !== null &&
          (!isFiniteNum(origTonnage) || Math.abs(origTonnage - expTonnage) > 1e-6)
        ) {
          addWarning(
            `${wLabel}: totalTonnage=${rawText(origTonnage)} ≠ пересчёт ${roundTonnage(expTonnage)} (агрегаты недели устарели)`,
          );
        }
      }
    }
  }

  // Placeholder-ПМ: тот же список/текст, что у builder (демо-веса 60/80/100/120).
  if (weeks && weeks.length > 0) {
    let placeholderKeys: string[] = [];
    try {
      placeholderKeys = usedPlaceholderKeysForPlan(weeks as StrengthSportWeek[], p.workMax || {});
    } catch {
      placeholderKeys = [];
    }
    if (placeholderKeys.length > 0) {
      addWarning(
        `ПМ не заданы/некорректны (${placeholderKeys.join(', ')}) — веса считаются от placeholder-базы 60/80/100/120, а не от ваших максимумов; план не персональный.`,
      );
    }
  }

  return { ok: errors.length === 0, errors, warnings, live: true };
}
