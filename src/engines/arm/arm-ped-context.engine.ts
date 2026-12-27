/**
 * arm-ped-context.engine.ts — безопасный ПЭД/фарма-контекст ARM-планировщика.
 *
 * Что делает:
 *  - собирает `ArmPedContext` из ручного ввода/снимка фарма-курса (read-only,
 *    через `arm-pharma-bridge.ts`) с возрастным гейтом 18+, женской
 *    безопасностью (существующий `assessFemalePedSafety`) и медицинскими флагами;
 *  - `applyArmPedContext` по матрице фаз (`off/on_course/cruise/trt/pct/unknown`)
 *    либо не даёт PED-буста (×1.00), либо передаёт дальше только существующие
 *    дозы/идентификаторы в существующие эвристики (`adaptForPEDs`/капы ARM-билдера);
 *  - не назначает препараты, не рассчитывает дозы/схемы, не вводит новых порогов;
 *  - не отменяет injury/pain/return-to-load/сухожильные/возрастные гейты;
 *  - детерминирован: без системного времени и случайности; `updatedAt` приходит входом.
 *
 * Источники (проверены 2026-12-21, см. `docs/ARM-PLANNER-PED-2026-12-21.md`):
 *  - WAF Anti-Doping / WADA Prohibited List (URL);
 *  - Baranov PS et al., J Clin Med 2026, PMID 42881983;
 *  - Paasch R, Mau G, Harm Reduct J 2026, PMID 42823728.
 */
import type { CourseEntry } from '../../core/types';
import { assessFemalePedSafety } from '../bb/bb-ped-adaptation.engine';
import { getDrugDrugConflicts } from '../pharma-interactions.engine';
import {
  buildArmPedContextFromPharma,
  matchPharmaSubstance,
  normalizeArmCourseIntensity,
  migrateLegacyArmPedDoses,
  type ArmCourseIntensity,
  type ArmFemaleSafety,
  type ArmLabContext,
  type ArmMedicalFlag,
  type ArmPedContext,
  type ArmPedContextOptions,
  type ArmPedRawInput,
  type ArmPedStatus,
  type ArmPedSubstance,
  type ArmPedSubstanceClass,
  type ArmPharmaPhase,
  type ArmSourceRef,
} from './arm-pharma-bridge';

export {
  buildArmPedContextFromPharma,
  linkPharmaCourseSnapshot,
  matchPharmaSubstance,
  migrateLegacyArmPedDoses,
  normalizeArmCourseIntensity,
  normalizeArmPharmaPhase,
  normalizePedSubstanceName,
} from './arm-pharma-bridge';
export type {
  ArmCourseIntensity,
  ArmFemaleSafety,
  ArmLabContext,
  ArmMedicalFlag,
  ArmPedContext,
  ArmPedContextOptions,
  ArmPedRawInput,
  ArmPedSource,
  ArmPedStatus,
  ArmPedSubstance,
  ArmPedSubstanceClass,
  ArmPharmaPhase,
  ArmSourceRef,
  ArmSupportStackItem,
} from './arm-pharma-bridge';

export const ARM_PED_CHECKED_AT = '2026-12-21';

export const ARM_PED_SOURCES: readonly ArmSourceRef[] = Object.freeze([
  {
    id: 'waf_anti_doping',
    title: 'WAF Anti-Doping — запрещённые субстанции (WAF ссылается на актуальный WADA Prohibited List)',
    url: 'https://www.waf-armwrestling.com/anti-doping/forbiden-substances/',
    checkedAt: ARM_PED_CHECKED_AT,
    level: 'official',
  },
  {
    id: 'wada_prohibited_list',
    title: 'WADA Prohibited List',
    url: 'https://www.wada-ama.org/en/content/what-is-prohibited',
    checkedAt: ARM_PED_CHECKED_AT,
    level: 'official',
  },
  {
    id: 'baranov_2026',
    title:
      'Baranov PS et al. Regression of Anabolic-Androgenic Steroid-Associated Cardiomyopathy Eight Years After Cessation of Anabolic-Androgenic Steroid Abuse: A Case Report and Literature Review. J Clin Med. 2026',
    pmid: '42881983',
    doi: '10.3390/jcm15197521',
    url: 'https://pubmed.ncbi.nlm.nih.gov/42881983/',
    checkedAt: ARM_PED_CHECKED_AT,
    level: 'Level 5',
  },
  {
    id: 'paasch_2026',
    title:
      'Paasch R, Mau G. Replicating motivational and cognitive-motivational typologies of doping attitudes among recreational fitness athletes: implications for harm reduction and risk communication. Harm Reduct J. 2026',
    pmid: '42823728',
    doi: '10.1186/s12954-026-01546-3',
    url: 'https://pubmed.ncbi.nlm.nih.gov/42823728/',
    checkedAt: ARM_PED_CHECKED_AT,
    level: 'Level 4',
  },
]);

const PED_CLASS_SET: ReadonlySet<string> = new Set(['AAS', 'insulin', 'MGF', 'IGF1', 'GH']);
const MEDICAL_FLAG_ORDER: readonly ArmMedicalFlag[] = [
  'age_gate',
  'unknown_substance',
  'pct_recovery',
  'cardio_warning',
  'female_risk',
  'interaction',
];

const ARM_PED_HARM_REDUCTION_WARNING =
  'Harm reduction (нейтрально): препараты вне инструкции (off-label); не начинайте, не меняйте и не прекращайте приём без врача; проверяйте актуальный WADA Prohibited List и правила WAF/WADA (WAF Anti-Doping) перед стартом (приложение не проверяет статус вещества автоматически).';

const ARM_PED_CARDIO_WARNING =
  'ААС/ПЭД связаны с сердечно-сосудистыми рисками (гипертрофия миокарда, фиброз, аритмии, риск внезапной сердечной смерти; Baranov 2026, PMID 42881983). При одышке, боли в груди, перебоях — прекратить нагрузку и обратиться к врачу.';

const ARM_PED_PCT_WARNING =
  'Фаза ПКТ (восстановление): тренировочный объём не повышаем; ориентир — самочувствие, сон, боль и рекомендации врача. Планировщик не назначает ПКТ-препараты и схемы.';

const ARM_PED_FEMALE_WARNING =
  'Женский профиль и ПЭД: риск вирилизации и других побочных эффектов — обсудите с врачом; существующий модуль женской безопасности не даёт разрешения на препараты.';

const ARM_PED_INTERACTION_WARNING =
  'Возможное взаимодействие между веществами фарма-контекста (модуль pharma-interactions) — обсудите с врачом; это не фармацевтическая проверка и не назначение.';

const ARM_PED_AGE_GATE_WARNING =
  'Возраст до 18 лет: ПЭД-контекст недоступен; план строится без ПЭД-допущений. Обсудите с тренером/врачом.';

/* EN-зеркала предупреждений (RU-дефолт выше не меняется). */
const ARM_PED_CARDIO_WARNING_EN =
  'AAS/PEDs are associated with cardiovascular risks (myocardial hypertrophy, fibrosis, arrhythmias, risk of sudden cardiac death; Baranov 2026, PMID 42881983). If you experience shortness of breath, chest pain or palpitations, stop training and consult a doctor.';

const ARM_PED_PCT_WARNING_EN =
  'PCT phase (recovery): do not increase training volume; focus on how you feel, sleep, pain and your doctor recommendations. The planner does not prescribe PCT drugs or protocols.';

const ARM_PED_FEMALE_WARNING_EN =
  'Female profile and PEDs: risk of virilization and other side effects — discuss with a doctor; the existing female safety module does not authorize drug use.';

const ARM_PED_INTERACTION_WARNING_EN =
  'Possible interaction between substances in the pharma context (pharma-interactions module) — discuss with a doctor; this is not a pharmaceutical check or a prescription.';

const ARM_PED_AGE_GATE_WARNING_EN =
  'Under 18: PED context is unavailable; the plan is built without PED assumptions. Discuss with a coach/doctor.';

const ARM_PED_UNKNOWN_SUBSTANCE_WARNING_EN =
  'Unrecognized/unsupported substances present — PED multipliers are not applied (×1.00); check the name and class in the pharma database.';

const ARM_PED_FEMALE_RISK_FALLBACK_EN =
  'Female-specific risks flagged — discuss with a doctor; details are shown in the Russian locale.';

const ARM_PED_HONESTY_BASE_EN =
  'This is information and training context (a heuristic), not medical advice: the ARM planner does not prescribe drugs or calculate dosages; do not start, change or stop use without a doctor; AAS and other PEDs are off-label and carry risks, including cardiovascular ones (Baranov 2026, PMID 42881983); check the current WADA Prohibited List and WAF/WADA rules (WAF Anti-Doping) before starting (harm reduction, off-label).';

const CYRILLIC_RE = /[А-Яа-яЁё]/;

/** Склеивает строки, только если в них нет кириллицы (иначе пусто). */
function cyrillicFreeJoined(parts: string[]): string {
  const clean = parts.map((p) => (typeof p === 'string' ? p.trim() : '')).filter((p) => p.length > 0);
  if (clean.length === 0) return '';
  return clean.some((p) => CYRILLIC_RE.test(p)) ? '' : clean.join(' ');
}

function isPedClass(cls: unknown): cls is 'AAS' | 'insulin' | 'MGF' | 'IGF1' | 'GH' {
  return typeof cls === 'string' && PED_CLASS_SET.has(cls);
}

function pedKeyForClass(cls: ArmPedSubstanceClass): string {
  switch (cls) {
    case 'AAS':
      return 'AAS';
    case 'insulin':
      return 'insulin';
    case 'MGF':
      return 'MGF';
    case 'IGF1':
      return 'IGF1';
    case 'GH':
      return 'GH';
    case 'PCT':
      return 'PCT';
    case 'support':
      return 'support';
    default:
      return 'unknown';
  }
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function copySources(): ArmSourceRef[] {
  return ARM_PED_SOURCES.map((s) => ({ ...s }));
}

/* ─────────────────────────── buildArmPedContext ─────────────────────────── */

/**
 * Собрать безопасный `ArmPedContext`.
 * - `<18` → `ageGatePassed:false`, `status` none/declined (как передано), `phase:'off'`,
 *   вещества очищены, `medicalFlags:['age_gate']`; не бросает.
 * - `female` + ААС → существующий `assessFemalePedSafety` (try/catch, без новых порогов).
 * - Никаких записей в фарма-модуль/storage; все источники — из `ARM_PED_SOURCES`.
 */
export function buildArmPedContext(raw?: ArmPedRawInput | null, opts?: ArmPedContextOptions | null): ArmPedContext {
  const draft = buildArmPedContextFromPharma(raw ?? undefined, opts ?? undefined);
  const updatedAt = draft.updatedAt && draft.updatedAt.trim() ? draft.updatedAt.trim() : ARM_PED_CHECKED_AT;
  const sources = copySources();

  const ageYears = draft.ageYears;
  if (ageYears != null && ageYears < 18) {
    return {
      status: draft.status === 'declined' ? 'declined' : 'none',
      ageGatePassed: false,
      phase: 'off',
      phaseSource: 'default',
      substances: [],
      medicalFlags: ['age_gate'],
      sources,
      updatedAt,
    };
  }

  const status = draft.status;
  const phase = draft.phase;
  const substanceList =
    status === 'none' || status === 'declined' ? [] : Array.isArray(draft.substances) ? draft.substances : [];
  const activePhase = phase === 'on_course' || phase === 'cruise' || phase === 'trt';
  const hasAas = substanceList.some((s) => s && s.class === 'AAS');
  const hasMatchedPed = substanceList.some((s) => s && s.matched && isPedClass(s.class));
  const hasUnknown = substanceList.some((s) => !s || !s.matched || !s.class || s.class === 'unknown');

  const flags: ArmMedicalFlag[] = [];
  const pushFlag = (f: ArmMedicalFlag): void => {
    if (!flags.includes(f)) flags.push(f);
  };

  if (status === 'declared' && hasUnknown) pushFlag('unknown_substance');
  if (status === 'declared' && phase === 'pct') pushFlag('pct_recovery');
  if (status === 'declared' && (hasAas || (activePhase && hasMatchedPed))) pushFlag('cardio_warning');

  // Женская безопасность — через существующий модуль; <18 сюда не доходит (гейт выше).
  let femaleSafety: ArmFemaleSafety | undefined;
  if (status === 'declared' && draft.female && hasAas) {
    try {
      const pedsForSafety: string[] = substanceList
        .filter((s) => s && (s.class === 'AAS' || (s.matched && isPedClass(s.class))))
        .map((s) => s.id || s.rawName || s.displayName)
        .filter((s) => typeof s === 'string' && s.length > 0);
      const dieDoses: Record<string, number> = {};
      for (const s of substanceList) {
        if (!s || !s.matched || !isPedClass(s.class)) continue;
        const dose = typeof s.dose === 'number' ? s.dose : Number(s.dose);
        if (!Number.isFinite(dose) || dose <= 0) continue;
        const key = s.id || pedKeyForClass(s.class);
        dieDoses[key] = (dieDoses[key] ?? 0) + dose;
      }
      const res = assessFemalePedSafety({
        sex: 'female',
        peds: pedsForSafety,
        pedDoses: dieDoses,
      });
      const safetyFlags = [
        ...(Array.isArray(res.warnings) ? res.warnings : []),
        ...(Array.isArray(res.redFlags) ? res.redFlags : []),
      ];
      femaleSafety = {
        applicable: true,
        flags: safetyFlags,
        redFlags: Array.isArray(res.redFlags) ? [...res.redFlags] : [],
        virilizationRisk: res.virilizationRisk,
        note: 'Оценка существующего модуля женской безопасности (female-aas-risk/bb-ped-adaptation); не медицинское заключение — обсудите с врачом.',
      };
      if (femaleSafety.applicable) pushFlag('female_risk');
    } catch {
      femaleSafety = {
        applicable: true,
        flags: ['Женский профиль и ПЭД: модуль оценки недоступен — обсудите с врачом.'],
        note: 'Модуль женской безопасности недоступен; новых порогов не вводится.',
      };
      pushFlag('female_risk');
    }
  }

  // Взаимодействия — через существующий pharma-interactions (только факт, без
  // копирования дозовых рекомендаций из чужих текстов).
  if (status === 'declared' && substanceList.length >= 2) {
    const courseEntries: CourseEntry[] = [];
    for (const s of substanceList) {
      if (!s || !s.matched || !s.id) continue;
      const dose = typeof s.dose === 'number' && Number.isFinite(s.dose) ? s.dose : 0;
      courseEntries.push({
        id: s.id,
        substanceId: s.id,
        doseValue: dose,
        doseUnit: s.unit ?? '',
        frequency: s.frequency ?? '',
        startWeek: 0,
        endWeek: 0,
      });
    }
    if (courseEntries.length >= 2) {
      try {
        const conflicts = getDrugDrugConflicts(courseEntries);
        if (Array.isArray(conflicts) && conflicts.length > 0) pushFlag('interaction');
      } catch {
        /* модуль взаимодействий недоступен — флаг не выставляем, план не ломаем */
      }
    }
  }

  const orderedFlags = MEDICAL_FLAG_ORDER.filter((f) => flags.includes(f));

  const ctx: ArmPedContext = {
    status,
    ageGatePassed: true,
    phase,
    phaseSource: draft.phaseSource,
    substances: substanceList.map((s) => ({ ...s })),
    medicalFlags: orderedFlags,
    sources,
    updatedAt,
  };
  if (draft.courseIntensity) ctx.courseIntensity = draft.courseIntensity;
  if (draft.supportStack && draft.supportStack.length > 0) {
    ctx.supportStack = draft.supportStack.map((x) => ({ ...x }));
  }
  if (draft.labContext) {
    const lab: ArmLabContext = { ...draft.labContext };
    if (Array.isArray(draft.labContext.warnings)) lab.warnings = [...draft.labContext.warnings];
    if (Array.isArray(draft.labContext.redFlags)) lab.redFlags = [...draft.labContext.redFlags];
    ctx.labContext = lab;
  }
  if (femaleSafety) ctx.femaleSafety = femaleSafety;
  return ctx;
}

/* ─────────────────────────── applyArmPedContext ─────────────────────────── */

export interface ArmPedApplyInput {
  pedDoses?: Record<string, number> | null;
  courseIntensity?: string | null;
  [key: string]: unknown;
}

export interface ArmPedEffective {
  pedDoses?: Record<string, number>;
  courseIntensity?: ArmCourseIntensity;
  armPedPhase: ArmPharmaPhase;
  pedBoostAllowed: boolean;
}

export interface ArmPedApplyResult {
  effective: ArmPedEffective;
  appliedRules: string[];
  warnings: string[];
  explanations: string[];
}

interface LegacyDoseScan {
  doses?: Record<string, number>;
  blockedMessage?: string;
  warnings: string[];
}

function scanLegacyPedDoses(raw: unknown): LegacyDoseScan {
  const warnings: string[] = [];
  const rec = asRecord(raw);
  if (!rec || Object.keys(rec).length === 0) return { warnings };
  const out: Record<string, number> = {};
  const unknownKeys: string[] = [];
  const nonPedKeys: string[] = [];
  let positive = 0;
  for (const [rawKey, rawVal] of Object.entries(rec)) {
    const key = String(rawKey ?? '').trim();
    if (!key) continue;
    const m = matchPharmaSubstance(key);
    if (!m.matched || m.class === 'unknown') {
      unknownKeys.push(key);
      continue;
    }
    if (!isPedClass(m.class)) {
      nonPedKeys.push(key);
      continue;
    }
    const n = typeof rawVal === 'number' ? rawVal : Number(rawVal);
    if (!Number.isFinite(n) || n < 0) {
      warnings.push(`Доза «${key}» не число/отрицательная — не передана в PED-эвристику.`);
      continue;
    }
    if (n > 0) {
      out[key] = n;
      positive += 1;
    }
  }
  if (unknownKeys.length > 0) {
    return {
      warnings,
      blockedMessage: `Вещество не распознано в фарма-базе (pedDoses): ${unknownKeys.join(', ')} — PED-множитель отключён (×1.00); проверьте название/класс.`,
    };
  }
  if (nonPedKeys.length > 0) {
    return {
      warnings,
      blockedMessage: `В pedDoses есть вещества вне PED-классов адаптации: ${nonPedKeys.join(', ')} — PED-множитель отключён (×1.00).`,
    };
  }
  return positive > 0 ? { doses: out, warnings } : { warnings };
}

/**
 * Применить ПЭД-контекст к тренировочным допущениям (без назначений).
 * Матрица: none/declined/off/pct/unknown → без буста (pedDoses не передаются);
 * on_course/cruise/trt + распознанные классы ААС/инсулин/MGF/IGF1/ГР + 18+ →
 * существующие дозы передаются как есть в существующие adaptForPEDs/капы.
 * Никогда не сбрасывает injury/pain/прочие гейты (их здесь просто нет).
 */
export function applyArmPedContext(input?: ArmPedApplyInput | null, ctx?: ArmPedContext | null): ArmPedApplyResult {
  const inp = asRecord(input) ?? {};
  const safeCtx: ArmPedContext | null = ctx && typeof ctx === 'object' ? ctx : null;

  const status: ArmPedStatus = safeCtx?.status ?? 'none';
  const phase: ArmPharmaPhase = safeCtx?.phase ?? 'unknown';
  const flags = new Set<ArmMedicalFlag>(Array.isArray(safeCtx?.medicalFlags) ? safeCtx!.medicalFlags : []);
  const substances: ArmPedSubstance[] = Array.isArray(safeCtx?.substances) ? safeCtx!.substances : [];

  const appliedRules: string[] = [];
  const warnings: string[] = [];
  const explanations: string[] = [];

  const rule = (r: string): void => {
    if (!appliedRules.includes(r)) appliedRules.push(r);
  };
  const warn = (w: string): void => {
    const t = String(w ?? '').trim();
    if (t && !warnings.includes(t)) warnings.push(t);
  };
  const explain = (e: string): void => {
    if (e && !explanations.includes(e)) explanations.push(e);
  };

  const effective: ArmPedEffective = {
    armPedPhase: phase,
    pedBoostAllowed: false,
  };
  const ci = normalizeArmCourseIntensity(inp.courseIntensity) ?? normalizeArmCourseIntensity(safeCtx?.courseIntensity);
  if (ci) effective.courseIntensity = ci;

  const finish = (): ArmPedApplyResult => ({
    effective,
    appliedRules,
    warnings,
    explanations,
  });

  const addActiveWarnings = (): void => {
    warn(ARM_PED_HARM_REDUCTION_WARNING);
    if (flags.has('cardio_warning')) warn(ARM_PED_CARDIO_WARNING);
    if (flags.has('pct_recovery')) warn(ARM_PED_PCT_WARNING);
    if (flags.has('female_risk')) {
      const f = safeCtx?.femaleSafety;
      const parts = [
        ...(Array.isArray(f?.flags) ? f!.flags : []),
        ...(Array.isArray(f?.redFlags) ? f!.redFlags : []),
      ].filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      if (parts.length > 0) for (const p of parts) warn(p);
      else warn(ARM_PED_FEMALE_WARNING);
    }
    if (flags.has('interaction')) warn(ARM_PED_INTERACTION_WARNING);
  };

  // 1) Возрастной гейт — PED-контекст недоступен.
  if (safeCtx && safeCtx.ageGatePassed === false) {
    rule('arm_ped:no_boost');
    rule('arm_ped:age_gate');
    warn(ARM_PED_AGE_GATE_WARNING);
    explain('Возрастной гейт 18+: ПЭД-контекст не применяется, план без ПЭД-допущений; вещества не вводятся.');
    explain(armPedHonestyLine(safeCtx));
    return finish();
  }

  // 2) none / declined — без буста; нейтральная строка без PED-предупреждений.
  if (status === 'none' || status === 'declined') {
    rule('arm_ped:no_boost');
    rule(`arm_ped:status:${status}`);
    explain(
      status === 'none'
        ? 'ПЭД-контекст: препараты не принимаются — план строится без ПЭД-допущений (множители ×1.00).'
        : 'Контекст ПЭД не указан (отказ отвечать) — план построен без ПЭД-допущений; изменить ответ можно в профиле.',
    );
    explain(armPedHonestyLine(safeCtx));
    return finish();
  }

  const activePhase = phase === 'on_course' || phase === 'cruise' || phase === 'trt';

  // 3) Фазы без PED-буста: off / pct / unknown (и любые не-активные).
  if (!activePhase) {
    rule('arm_ped:no_boost');
    rule(`arm_ped:phase:${phase}`);
    if (phase === 'pct') {
      warn(ARM_PED_PCT_WARNING);
      warn(ARM_PED_HARM_REDUCTION_WARNING);
      explain(
        'Фаза ПКТ — восстановление после курса: PED-множители не применяются (×1.00), без «догоняющих» нагрузок; это тренировочная эвристика, не медицинская рекомендация.',
      );
      if (flags.has('unknown_substance')) {
        warn('В контексте есть нераспознанные вещества — они не влияют на план и не дают множителей.');
      }
    } else if (phase === 'off') {
      explain('Фаза off (вне курса): PED-множители не применяются (×1.00); план по общим правилам.');
      if (flags.has('unknown_substance')) {
        warn('В контексте есть нераспознанные вещества — они не влияют на план и не дают множителей.');
      }
    } else {
      explain('Фаза ПЭД не указана или не распознана: PED-множители не применяются (×1.00); план по общим правилам.');
      if (flags.has('unknown_substance')) {
        warn('В контексте есть нераспознанные вещества — они не влияют на план и не дают множителей.');
      }
    }
    explain(armPedHonestyLine(safeCtx));
    return finish();
  }

  // 4) Активная фаза: on_course / cruise / trt.
  const unknownSubs = substances.filter((s) => !s || !s.matched || !s.class || s.class === 'unknown');
  if (unknownSubs.length > 0 || flags.has('unknown_substance')) {
    const names = Array.from(
      new Set(
        unknownSubs
          .map((s) => (s && (s.rawName || s.displayName)) || '')
          .filter((x): x is string => x.trim().length > 0),
      ),
    );
    rule('arm_ped:no_boost');
    rule(`arm_ped:phase:${phase}`);
    rule('arm_ped:unknown_substance:blocked');
    warn(
      names.length > 0
        ? `Вещество не распознано в фарма-базе: ${names.join(', ')} — PED-множитель отключён (×1.00); проверьте название/класс.`
        : 'В контексте отмечены нераспознанные вещества — PED-множитель отключён (×1.00); проверьте название/класс.',
    );
    explain(
      'Неизвестное вещество: множитель отключён (×1.00), класс по подстроке не угадывается; проверьте канон фарма-базы.',
    );
    addActiveWarnings();
    explain(armPedHonestyLine(safeCtx));
    return finish();
  }

  const matchedPeds = substances.filter((s) => s && s.matched && isPedClass(s.class));
  if (matchedPeds.length === 0) {
    rule('arm_ped:no_boost');
    rule(`arm_ped:phase:${phase}`);
    warn(
      'В ПЭД-контексте нет распознанных веществ классов ААС/инсулин/MGF/IGF1/ГР — PED-множитель не применяется (×1.00).',
    );
    explain('Вещества поддержки/ПКТ не дают PED-множителя; план по общим правилам.');
    addActiveWarnings();
    explain(armPedHonestyLine(safeCtx));
    return finish();
  }

  // Дозы: legacy pedDoses (как есть) ИЛИ числовые дозы из веществ контекста.
  const legacy = scanLegacyPedDoses(inp.pedDoses);
  for (const w of legacy.warnings) warn(w);
  if (legacy.blockedMessage) {
    rule('arm_ped:no_boost');
    rule(`arm_ped:phase:${phase}`);
    rule('arm_ped:unknown_substance:blocked');
    warn(legacy.blockedMessage);
    explain(
      'Нераспознанное/неподдерживаемое вещество в pedDoses отключает множитель (×1.00), как в текущей pedHonestyNote.',
    );
    addActiveWarnings();
    explain(armPedHonestyLine(safeCtx));
    return finish();
  }

  let doses: Record<string, number> | undefined = legacy.doses;
  if (!doses) {
    const fromCtx: Record<string, number> = {};
    let count = 0;
    for (const s of matchedPeds) {
      const n = typeof s.dose === 'number' ? s.dose : Number(s.dose);
      if (!Number.isFinite(n) || n <= 0) continue;
      const key = (s.id && s.id.trim()) || pedKeyForClass(s.class ?? 'unknown');
      fromCtx[key] = (fromCtx[key] ?? 0) + n;
      count += 1;
    }
    if (count > 0) doses = fromCtx;
  }

  if (!doses || Object.keys(doses).length === 0) {
    rule('arm_ped:no_boost');
    rule(`arm_ped:phase:${phase}`);
    warn('Числовые дозы PED не переданы из фарма-контекста — PED-множитель не рассчитывается (ARM не назначает дозы).');
    explain('Без переданной из фарма-модуля дозы множитель не выдумывается; план по общим правилам.');
    addActiveWarnings();
    explain(armPedHonestyLine(safeCtx));
    return finish();
  }

  // Буст разрешён: передаём существующие дозы/ключи дальше без пересчёта.
  effective.pedDoses = { ...doses };
  effective.pedBoostAllowed = true;
  rule('arm_ped:boost');
  rule(`arm_ped:phase:${phase}`);
  rule('arm_ped:heuristic:adaptForPEDs');
  if (ci) rule(`arm_ped:course_intensity:${ci}`);

  explain(
    'ПЭД-контекст учтён как тренировочная эвристика (heuristic, не медицинская рекомендация): используются только существующие adaptForPEDs/капы ARM-билдера; ARM не рассчитывает и не назначает дозы.',
  );
  explain(
    'Потолки безопасности (травмы, боль, сухожилия, возврат к нагрузке, лимиты сессий, возраст) остаются жёсткими и не повышаются.',
  );
  if (phase === 'on_course') {
    explain('Фаза on_course: PED-множители — существующая эвристика; травмы/боль/сухожильные лимиты не отменяются.');
  } else if (phase === 'cruise') {
    explain('Фаза cruise/мост: PED-множители — существующая эвристика; объём не выше базовых капов.');
  } else {
    explain(
      'Фаза ТЗТ (trt): контекст учтён как эвристика; ТЗТ не отменяет медицинских ограничений и наблюдения врача.',
    );
  }
  if (flags.has('cardio_warning')) {
    explain(
      'Сердечно-сосудистые риски отмечены предупреждением (Baranov 2026, PMID 42881983); индивидуальный риск не рассчитывается.',
    );
  }
  if (flags.has('female_risk')) {
    explain('Женская безопасность: использован существующий модуль оценки без новых порогов; обсудите с врачом.');
  }
  if (flags.has('interaction')) {
    explain(
      'Возможное взаимодействие отмечено существующим модулем pharma-interactions; это не назначение и не фармацевтическая проверка.',
    );
  }
  addActiveWarnings();
  explain(armPedHonestyLine(safeCtx));
  return finish();
}

/* ─────────────────────────── тексты/флаги ─────────────────────────── */

/** Единая строка честности/дисклеймер (RU), без доз и схем. */
export function armPedHonestyLine(ctx?: ArmPedContext | null): string {
  const base =
    'Это информация и тренировочный контекст (эвристика), а не медицинская рекомендация: ARM-планировщик не назначает препараты и не рассчитывает дозировки; не начинайте, не меняйте и не прекращайте приём без врача; ААС и другие ПЭД — вне инструкции (off-label) и связаны с рисками, включая сердечно-сосудистые (Baranov 2026, PMID 42881983); проверяйте актуальный WADA Prohibited List и правила WAF/WADA (WAF Anti-Doping) перед стартом (harm reduction, off-label).';
  if (ctx && ctx.ageGatePassed === false) {
    return `Возраст до 18 лет: ПЭД-контекст недоступен; обсудите со специалистом. ${base}`;
  }
  return base;
}

export interface ArmPedSafetyFlag {
  id: ArmMedicalFlag;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  sourceIds: string[];
}

/** Метаданные флагов/предупреждений безопасности по контексту (без доз). */
export function armPedSafetyFlags(ctx?: ArmPedContext | null, locale: 'ru' | 'en' = 'ru'): ArmPedSafetyFlag[] {
  if (!ctx || typeof ctx !== 'object') return [];
  const en = locale === 'en';
  const set = new Set<ArmMedicalFlag>();
  if (Array.isArray(ctx.medicalFlags)) {
    for (const f of ctx.medicalFlags) if (MEDICAL_FLAG_ORDER.includes(f)) set.add(f);
  }
  if (ctx.ageGatePassed === false) set.add('age_gate');
  if (ctx.phase === 'pct') set.add('pct_recovery');

  const subs = Array.isArray(ctx.substances) ? ctx.substances : [];
  if (subs.some((s) => !s || !s.matched || !s.class || s.class === 'unknown')) {
    set.add('unknown_substance');
  }
  const activePhase = ctx.phase === 'on_course' || ctx.phase === 'cruise' || ctx.phase === 'trt';
  const hasAas = subs.some((s) => s && s.class === 'AAS');
  const hasMatchedPed = subs.some((s) => s && s.matched && isPedClass(s.class));
  if (ctx.status === 'declared' && ctx.ageGatePassed !== false && (hasAas || (activePhase && hasMatchedPed))) {
    set.add('cardio_warning');
  }
  if (ctx.femaleSafety && (ctx.femaleSafety.applicable || (ctx.femaleSafety.flags?.length ?? 0) > 0)) {
    set.add('female_risk');
  }

  const out: ArmPedSafetyFlag[] = [];
  for (const id of MEDICAL_FLAG_ORDER) {
    if (!set.has(id)) continue;
    if (id === 'age_gate') {
      out.push({
        id,
        severity: 'warning',
        message: en ? ARM_PED_AGE_GATE_WARNING_EN : ARM_PED_AGE_GATE_WARNING,
        sourceIds: [],
      });
    } else if (id === 'unknown_substance') {
      out.push({
        id,
        severity: 'warning',
        message: en
          ? ARM_PED_UNKNOWN_SUBSTANCE_WARNING_EN
          : 'Есть нераспознанные/неподдерживаемые вещества — PED-множители не применяются (×1.00); проверьте название и класс в фарма-базе.',
        sourceIds: [],
      });
    } else if (id === 'pct_recovery') {
      out.push({
        id,
        severity: 'warning',
        message: en ? ARM_PED_PCT_WARNING_EN : ARM_PED_PCT_WARNING,
        sourceIds: [],
      });
    } else if (id === 'cardio_warning') {
      out.push({
        id,
        severity: 'critical',
        message: en ? ARM_PED_CARDIO_WARNING_EN : ARM_PED_CARDIO_WARNING,
        sourceIds: ['baranov_2026'],
      });
    } else if (id === 'female_risk') {
      const f = ctx.femaleSafety;
      const parts = [
        ...(Array.isArray(f?.flags) ? f!.flags : []),
        ...(Array.isArray(f?.redFlags) ? f!.redFlags : []),
      ].filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      // В EN-режиме не выводим сырой русский текст движка femaleSafety:
      // используем строки, только если они уже без кириллицы, иначе честный EN-фолбэк.
      const joined = cyrillicFreeJoined(parts);
      const message = en
        ? joined || (parts.length === 0 ? ARM_PED_FEMALE_WARNING_EN : ARM_PED_FEMALE_RISK_FALLBACK_EN)
        : parts.length > 0
          ? parts.join(' ')
          : ARM_PED_FEMALE_WARNING;
      out.push({
        id,
        severity: f?.virilizationRisk === 'high' ? 'critical' : 'warning',
        message,
        sourceIds: [],
      });
    } else if (id === 'interaction') {
      out.push({
        id,
        severity: 'warning',
        message: en ? ARM_PED_INTERACTION_WARNING_EN : ARM_PED_INTERACTION_WARNING,
        sourceIds: [],
      });
    }
  }
  return out;
}

/** Короткая сводка контекста (RU, без доз). */
export function armPedSummaryRu(ctx?: ArmPedContext | null): string {
  if (!ctx || typeof ctx !== 'object') {
    return 'ПЭД-контекст не передан — план без ПЭД-допущений.';
  }
  if (ctx.ageGatePassed === false) {
    return 'Возраст до 18 лет — ПЭД-контекст недоступен; план без ПЭД-допущений.';
  }
  if (ctx.status === 'none') {
    return 'ПЭД-контекст: препараты не принимаются — план без ПЭД-допущений.';
  }
  if (ctx.status === 'declined') {
    return 'ПЭД-контекст не указан (отказ отвечать) — план без ПЭД-допущений; изменить ответ можно в профиле.';
  }
  const phaseRu: Record<ArmPharmaPhase, string> = {
    off: 'вне курса',
    on_course: 'курс',
    cruise: 'круиз/мост',
    trt: 'ТЗТ',
    pct: 'ПКТ (восстановление)',
    unknown: 'не указана',
  };
  const flagRu: Record<string, string> = {
    age_gate: 'возраст 18+',
    unknown_substance: 'неизвестное вещество',
    pct_recovery: 'восстановление ПКТ',
    cardio_warning: 'кардио-риск',
    female_risk: 'женский риск',
    interaction: 'взаимодействия',
  };
  const subs = Array.isArray(ctx.substances) ? ctx.substances : [];
  const matched = subs.filter((s) => s && s.matched).length;
  const flags =
    Array.isArray(ctx.medicalFlags) && ctx.medicalFlags.length > 0
      ? `; флаги: ${ctx.medicalFlags.map((f) => flagRu[String(f)] || 'медицинский флаг').join(', ')}`
      : '';
  return `ПЭД-контекст: фаза ${phaseRu[ctx.phase] ?? 'не указана'}; веществ: ${subs.length} (распознано ${matched})${flags}.`;
}

/** Единая строка честности/дисклеймер (EN-зеркало `armPedHonestyLine`, без кириллицы). */
export function armPedHonestyLineEn(ctx?: ArmPedContext | null): string {
  if (ctx && ctx.ageGatePassed === false) {
    return `Under 18: PED context is unavailable; discuss with a specialist. ${ARM_PED_HONESTY_BASE_EN}`;
  }
  return ARM_PED_HONESTY_BASE_EN;
}

/** Короткая сводка контекста (EN-зеркало `armPedSummaryRu`, без доз). */
export function armPedSummaryEn(ctx?: ArmPedContext | null): string {
  if (!ctx || typeof ctx !== 'object') {
    return 'PED context not provided — plan without PED assumptions.';
  }
  if (ctx.ageGatePassed === false) {
    return 'Under 18 — PED context is unavailable; plan without PED assumptions.';
  }
  if (ctx.status === 'none') {
    return 'PED context: no drugs taken — plan without PED assumptions.';
  }
  if (ctx.status === 'declined') {
    return 'PED context not provided (prefers not to answer) — plan without PED assumptions; you can change the answer in the profile.';
  }
  const phaseEn: Record<ArmPharmaPhase, string> = {
    off: 'off-cycle',
    on_course: 'on cycle',
    cruise: 'cruise/bridge',
    trt: 'TRT',
    pct: 'PCT (recovery)',
    unknown: 'not specified',
  };
  const flagEn: Record<string, string> = {
    age_gate: '18+ age',
    unknown_substance: 'unknown substance',
    pct_recovery: 'PCT recovery',
    cardio_warning: 'cardio risk',
    female_risk: 'female risk',
    interaction: 'interactions',
  };
  const subs = Array.isArray(ctx.substances) ? ctx.substances : [];
  const matched = subs.filter((s) => s && s.matched).length;
  const flags =
    Array.isArray(ctx.medicalFlags) && ctx.medicalFlags.length > 0
      ? `; flags: ${ctx.medicalFlags.map((f) => flagEn[String(f)] || 'medical flag').join(', ')}`
      : '';
  return `PED context: phase ${phaseEn[ctx.phase] ?? 'not specified'}; substances: ${subs.length} (recognized ${matched})${flags}.`;
}
