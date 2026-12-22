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
import { injectTAWeakPoints } from './strength-sport-ta-injection.engine';
import type { TAAnnualSync } from './strength-sport-ta-annual-bridge.engine';
import type { SMAnnualSync } from './strength-sport-sm-annual-bridge.engine';
import { injectSMWeakPoints } from './strength-sport-sm-injection.engine';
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
  /**
   * Годовой overlay ТА из хаба спец-блока (he_ta_annual_sync_v1). Раньше хаб
   * только писал его, а планировщик не читал. Дефолт — чтение storage; null —
   * не применять. Недели overlay (1-индекс года) проецируются на блоки года.
   */
  annualOverlay?: TAAnnualSync | null;
  /** Годовой overlay стронга (he_sm_annual_sync_v1) — тот же контракт, что у ТА. */
  annualOverlaySM?: SMAnnualSync | null;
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
  const usedPlanIds = new Set<string>();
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
    const built = (() => {
      try {
        return buildSSCyclePlan(t, blockInput, {
          cycleMode: mode,
          bodyweight: (baseInput as any).bodyweight,
          sex: (baseInput as any).sex,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`Год: блок ${t.meta.id} «${t.meta.title}» несовместим с профилем: ${msg}`);
      }
    })();
    // Блок года проходит тот же финализатор, что автономный план: иначе «год»
    // и отдельный блок расходятся по капам/MRV/валидации. finalize мутирует —
    // финализируем клон, а решение о прогрессии принимаем по исходному built.
    const block = finalizeStrengthSportPlan(structuredClone(built), { faithfulCycle: mode === 'faithful' } as any);
    // plan.id = ss_catalog_<hash входа блока>: два одинаковых цикла без даты старта и
    // без прогрессии ПМ дают тот же hash → тот же id. Блоки года обязаны иметь разные
    // plan.id (id блока в annual = plan.id), поэтому коллизию разводим суффиксом по
    // позиции блока — детерминированно, без Date/random. source/hash не трогаем.
    if (usedPlanIds.has(block.id)) {
      const baseId = block.id;
      let n = idx + 1;
      let uniqueId = `${baseId}_b${n}`;
      while (usedPlanIds.has(uniqueId)) {
        n += 1;
        uniqueId = `${baseId}_b${n}`;
      }
      block.id = uniqueId;
    }
    usedPlanIds.add(block.id);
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
  // Годовые overlay ТА/стронга: фокусы спец-блока из хаба → коррекции в те
  // недели года, которые он покрывает. Вызывающий передаёт overlay явно (storage
  // читает UI) — иначе одинаковый вход давал бы разные годы в зависимости от localStorage.
  // Без overlay — план байт-в-байт прежний.
  try {
    const overlayTA = opts?.annualOverlay ?? null;
    const overlaySM = opts?.annualOverlaySM ?? null;
    // Стронг-коррекции — снаряды (йок/камень/мешок): без спец-снарядов overlay
    // не применяем, иначе в зал без снарядов попадёт «камень 120 кг».
    const eq = (((baseInput as any).equipment || []) as string[]).map((e) => String(e).toLowerCase());
    const hasSpecialty = eq.length === 0 || eq.includes('other') || eq.includes('specialty');
    let blockStartWeek = 1;
    plans.forEach((plan, idx) => {
      const blockWeeks = plan.weeks;
      const applyOverlay = (
        overlay: { weeks?: Array<{ week: number; focus?: string[] }> } | null | undefined,
        mode: StrengthSportMode,
        label: string,
        inject: (focus: string[], weekIdxs: number[]) => { plan: StrengthSportPlan; injected: number },
        allowed = true,
      ) => {
        const modeOk = plan.mode === mode || plan.mode === 'hybrid';
        if (!allowed || !modeOk || !overlay || !Array.isArray(overlay.weeks) || !overlay.weeks.length) return;
        const relFocus = overlay.weeks
          .map((w) => ({ ...w, rel: w.week - blockStartWeek }))
          .filter((w) => w.rel >= 0 && w.rel < blockWeeks && Array.isArray(w.focus) && w.focus.length);
        if (!relFocus.length) return;
        // Per-week: у overlay свой фокус на неделю. Раньше фокусы склеивались в union
        // и вставлялись во все недели сразу, а rationale печатался даже при injected=0.
        let applied = 0;
        const appliedWeeks: number[] = [];
        const skippedWeeks: number[] = [];
        for (const w of relFocus) {
          const r = inject(w.focus as string[], [w.rel]);
          if (r.injected > 0) {
            plans[idx] = r.plan;
            applied += r.injected;
            appliedWeeks.push(blockStartWeek + w.rel);
          } else {
            skippedWeeks.push(blockStartWeek + w.rel);
          }
        }
        if (applied > 0) {
          plans[idx].rationale.push(
            'Годовой overlay ' + label + ': фокус применён в нед ' + appliedWeeks.join(', ') + ' (из хаба спец-блока)',
          );
        } else if (skippedWeeks.length) {
          plans[idx].rationale.push(
            'Годовой overlay ' + label + ': не применён в нед ' + skippedWeeks.join(', ') + ' (дубли/бюджет/делод)',
          );
        }
      };
      applyOverlay(overlayTA, 'weightlifting', 'ТА', (focus, weekIdxs) =>
        injectTAWeakPoints(plans[idx], focus as any, { weekIdxs }),
      );
      applyOverlay(
        overlaySM,
        'strongman',
        'стронга',
        (focus, weekIdxs) => injectSMWeakPoints(plans[idx], focus as any, { weekIdxs }),
        hasSpecialty,
      );
      blockStartWeek += blockWeeks;
    });
  } catch {
    /* overlay повреждён/недоступен — год строится без него */
  }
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
