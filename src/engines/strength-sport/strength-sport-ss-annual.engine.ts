/**
 * strength-sport-ss-annual.engine.ts — годовой план из интернет-циклов.
 * Каждый id собирается своим шаблоном (buildSSCyclePlan, дословно/adapt),
 * ПМ прогрессируют между блоками (applyMesocycleProgression — следующий блок
 * стартует с максимумов предыдущего, а не с тех же), блоки компонуются через
 * buildAnnualWithTaper: дата старта якорится на последний блок.
 * Ядро annual (strength-sport-annual) не меняется — только композиция.
 */
import { getSSCycleById } from './strength-sport-registry';
import { buildSSCyclePlan, type SSCycleMode } from './strength-sport-ss-cycle-to-plan.engine';
import { finalizeStrengthSportPlan } from './strength-sport-finalize.engine';
import { applyMesocycleProgression } from './strength-sport-mesocycle';
import { addDaysIso } from './strength-sport-ta-dates.engine';
import { buildAnnualWithTaper, validateAnnualSS, type AnnualSS } from './strength-sport-annual';
import type { StrengthSportInput, StrengthSportMode, StrengthSportPlan } from './strength-sport.types';

export interface SSAnnualBuildOpts {
  cycleMode?: SSCycleMode; // дефолт faithful
  /**
   * Спортивный режим года (weightlifting/strongman/hybrid). Дефолт — baseInput.mode.
   * Цикл чужого режима запрещён (кроме гибридных циклов); hybrid-год может комбинировать все.
   */
  mode?: StrengthSportMode;
  competitionDate?: string;
  taperWeeks?: number;
  /** false = каждый блок со стартовыми ПМ (legacy); true (дефолт) = прогрессия между блоками */
  progressBetweenBlocks?: boolean;
}

export function buildAnnualFromSSCycles(
  cycleIds: string[],
  baseInput: StrengthSportInput,
  opts?: SSAnnualBuildOpts,
): AnnualSS {
  if (!cycleIds.length) throw new Error('Нет циклов для годового плана');
  const mode = opts?.cycleMode || 'faithful';
  const progress = opts?.progressBetweenBlocks ?? true;
  const intended = (opts?.mode ?? baseInput.mode) as StrengthSportMode;
  // Сначала проверяем весь список (наличие/режим), потом собираем блоки: иначе
  // первые блоки уже построены, а ошибка про чужой режим всплывает на N-м цикле.
  const templates = cycleIds.map((id) => {
    const t = getSSCycleById(id);
    if (!t) throw new Error(`SS-цикл не найден: ${id}`);
    // Гейт режима: год ТА не может содержать стронг-блок и наоборот. Гибридный
    // цикл допустим в любом году, hybrid-год комбинирует все три режима.
    if (intended !== 'hybrid' && t.meta.mode !== intended && t.meta.mode !== 'hybrid') {
      throw new Error(`Кросс-режимный год: цикл ${t.meta.id} (${t.meta.mode}) несовместим с режимом ${intended}`);
    }
    return t;
  });
  const plans: StrengthSportPlan[] = [];
  let carryInput: StrengthSportInput = baseInput;
  let blockStart = (baseInput as any).startDate as string | undefined;
  templates.forEach((t, idx) => {
    const last = idx === cycleIds.length - 1;
    const days = Math.min(t.meta.sessionsPerWeekMax ?? t.meta.sessionsPerWeek, 6);
    const blockInput = {
      ...carryInput,
      weeks: t.meta.weeks,
      daysPerWeek: days,
      startDate: blockStart,
      competitionDate: last ? opts?.competitionDate || baseInput.competitionDate : undefined,
    } as StrengthSportInput;
    const built = buildSSCyclePlan(t, blockInput, {
      cycleMode: mode,
      bodyweight: (baseInput as any).bodyweight,
      sex: (baseInput as any).sex,
    });
    // Блок года проходит тот же финализатор, что автономный план: иначе «год»
    // и отдельный блок расходятся по капам/MRV/валидации. finalize мутирует —
    // финализируем клон, а решение о прогрессии принимаем по исходному built.
    const block = finalizeStrengthSportPlan(structuredClone(built), { faithfulCycle: mode === 'faithful' } as any);
    plans.push(block);
    // Следующий блок стартует после предыдущего: иначе даты сессий и дат-тейпер
    // последнего блока считаются от начала года.
    blockStart = addDaysIso(blockStart, t.meta.weeks * 7) || blockStart;
    // Следующий блок — с прогрессией от построенного (ПМ растут, а не стоят)
    if (progress) {
      try {
        const before = JSON.stringify(carryInput.workMax || {});
        carryInput = applyMesocycleProgression(built, {
          ...carryInput,
          workMax: { ...(carryInput.workMax || {}) },
        }) as StrengthSportInput;
        if (JSON.stringify(carryInput.workMax || {}) === before) {
          block.rationale.push(
            'Год: блок без прогрессии ПМ — предыдущий мезоцикл перегружен (warnings/ACWR), следующий стартует с тех же максимумов',
          );
        } else {
          block.rationale.push('Год: ПМ прогрессируют в следующий блок (кросс-мезоцикл)');
        }
      } catch {
        /* прогрессия недоступна — следующий блок со стартовыми ПМ */
      }
    }
  });
  const annual = buildAnnualWithTaper(plans, {
    competitionDate: opts?.competitionDate || baseInput.competitionDate,
    taperWeeks: opts?.taperWeeks ?? 1,
  });
  return annual;
}

export function validateSSAnnual(annual: AnnualSS): { ok: boolean; warnings: string[]; errors: string[] } {
  const base = validateAnnualSS(annual);
  const warnings = [...base.warnings];
  if (annual.totalWeeks > 52) {
    warnings.push(`Год длиннее 52 недель: ${annual.totalWeeks} нед — урежьте блоки или разбейте на сезоны`);
  }
  return { ok: base.ok, warnings, errors: base.errors };
}
