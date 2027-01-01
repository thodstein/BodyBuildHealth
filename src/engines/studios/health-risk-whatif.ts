/**
 * health-risk-whatif.ts — Pr6 «Что если: риск ССЗ» студии «Здоровье» (HS-волна 23).
 *
 * What-if поверх существующих популяционных уравнений:
 *  - PREVENT (AHA 2023/2024) — `computePrevent` из `prevent-equations.ts`;
 *  - SCORE2 / SCORE2-OP (ESC 2021) — `computeScore2` из `clinical-risk-scores.ts`.
 * Собственных коэффициентов и порогов здесь нет: движок только собирает
 * baseline из профиля/анализов (канонические значения через `readFlatLabs` +
 * `canonicalLabValues`; eGFR — измеренный или CKD-EPI 2021 по креатинину),
 * меняет те входы, что реально есть в модели, и снова вызывает те же уравнения.
 *
 * Правила честности:
 *  - меняются только существующие входы:
 *      · `ldlDeltaPct` → ОХС меняется на ту же абсолютную величину, что и ЛПНП
 *        (ОХС' = ОХС − ЛПНП + ЛПНП·(1+X/100)); остальные фракции неизменны;
 *      · `sbpDelta` → САД + Δ (мм рт. ст.);
 *      · `hba1c` → целевое HbA1c, % (NGSP), только если HbA1c есть в baseline
 *        (иначе PREVENT остаётся в базовой модели без HbA1c);
 *      · `weightDeltaKg` → ИМТ пропорционально массе тела при том же росте;
 *      · `quitSmoking` → курение «нет», только если baseline.smoking === true;
 *  - если обязательный вход модели отсутствует — `beforePct: null`, а `missing`
 *    перечисляет недостающие поля (подписи из `computePrevent`/`computeScore2`);
 *  - оба сравнения — 10-летний риск, %; `deltaPp` — разница в процентных пунктах.
 *
 * Дисклеймер обязателен в UI: `RISK_WHATIF_DISCLAIMER`.
 */
import type { LabPoint } from '../../core/types';
import { PREVENT_MODEL_LABEL, computePrevent, type PreventInput, type PreventResult } from '../prevent-equations';
import { computeScore2, type Score2Input, type Score2Region, type Score2Result } from '../clinical-risk-scores';
import { ckdEpi2021 } from '../protein-kidney-tolerance.engine';
import { readFlatLabs } from '../lab-flat';
import { canonicalLabValues } from '../lab-code-bridge';
import { mapToUcumCode } from '../../core/labs-mapping';

export const RISK_WHATIF_DISCLAIMER =
  'Модель, не прогноз: оценка по популяционным уравнениям, не индивидуальный прогноз и не назначение.';

/** Существующий ключ настроек SCORE2/PREVENT (тот же, что у блока «Клинические скор-скоры»). */
export const RISK_WHATIF_PREFS_KEY = 'he_score2_prefs_v1';

const SCORE2_REGION_VALUES: readonly Score2Region[] = ['low', 'moderate', 'high', 'very_high'];

export type WhatIfModelId = 'prevent' | 'score2';
export type WhatIfSex = 'male' | 'female';

export interface RiskWhatIfPrefs {
  region?: Score2Region;
  /** `null` — пользователь явно указал «не указано»; undefined — не задано. */
  smoker?: boolean | null;
  bpTx?: boolean | null;
  statin?: boolean | null;
}

export interface RiskWhatIfLabLike {
  code?: string;
  name?: string;
  value?: number;
  unit?: string;
  date?: string;
  archived?: boolean;
}

export interface RiskWhatIfProfileLike {
  settings?: {
    personal?: { age?: number; sex?: string; height?: number; weight?: number } | null;
    lifestyle?: { smoke?: boolean } | null;
    health?: {
      contraindications?: { diabetes?: boolean; cvd?: boolean } | null;
      previousCVD?: boolean;
    } | null;
  } | null;
}

export interface RiskWhatIfBaselineInput {
  profile?: RiskWhatIfProfileLike | null;
  labs?: ReadonlyArray<RiskWhatIfLabLike | LabPoint> | null;
  /** Среднее САД (мм рт. ст.) из дневника АД/устройств. */
  sbp?: number;
  /** Предпочтения блока скор-скоров (`he_score2_prefs_v1`); нет — читаются из localStorage. */
  prefs?: RiskWhatIfPrefs | null;
}

export interface RiskWhatIfBaseline {
  age?: number;
  sex?: WhatIfSex;
  sbp?: number;
  totalCholMmol?: number;
  hdlMmol?: number;
  ldlMmol?: number;
  hba1cPct?: number;
  egfr?: number;
  uacrMgG?: number;
  bmi?: number;
  weightKg?: number;
  heightCm?: number;
  smoking?: boolean;
  diabetes?: boolean;
  establishedCvd?: boolean;
  bpTreat?: boolean;
  statin?: boolean;
  score2Region?: Score2Region;
}

export interface RiskWhatIfTweaks {
  /** Изменение ЛПНП, % (например −20 = ЛПНП ниже на 20%). */
  ldlDeltaPct?: number;
  /** Изменение САД, мм рт. ст. (например −10). */
  sbpDelta?: number;
  /** Целевое HbA1c, % (NGSP); применяется только если HbA1c есть в baseline. */
  hba1c?: number;
  /** Изменение веса, кг. */
  weightDeltaKg?: number;
  /** Бросить курить (только если baseline.smoking === true). */
  quitSmoking?: boolean;
}

export interface RiskWhatIfModelResult {
  id: WhatIfModelId;
  label: string;
  beforePct: number | null;
  afterPct: number | null;
  /** after − before, процентные пункты; null — если один из расчётов недоступен. */
  deltaPp: number | null;
  note: string;
}

export interface RiskWhatIfResult {
  ok: boolean;
  missing: string[];
  models: RiskWhatIfModelResult[];
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function positive(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function finiteOrUndefined(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function isScore2Region(v: unknown): v is Score2Region {
  return typeof v === 'string' && (SCORE2_REGION_VALUES as readonly string[]).includes(v);
}

function parsePrefs(raw: unknown): RiskWhatIfPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const prefs: RiskWhatIfPrefs = {};
  if (isScore2Region(r.region)) prefs.region = r.region;
  if (typeof r.smoker === 'boolean' || r.smoker === null) prefs.smoker = r.smoker;
  if (typeof r.bpTx === 'boolean' || r.bpTx === null) prefs.bpTx = r.bpTx;
  if (typeof r.statin === 'boolean' || r.statin === null) prefs.statin = r.statin;
  return prefs;
}

/** Прочитать предпочтения SCORE2/PREVENT из существующего ключа (только чтение). */
export function readRiskWhatIfPrefs(): RiskWhatIfPrefs {
  try {
    const raw = localStorage.getItem(RISK_WHATIF_PREFS_KEY);
    if (!raw) return {};
    return parsePrefs(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

/**
 * Последние значения анализов по каноническим кодам склада (как в
 * `clinical-risk-scores`: свежая неархивная запись, единицы бланка главнее
 * догадки, непереводимые записи не идут в расчёт).
 */
function readCanonicalValues(labs: ReadonlyArray<RiskWhatIfLabLike> | null | undefined): Record<string, number> {
  if (!Array.isArray(labs) || labs.length === 0) return {};
  const latest = new Map<string, { code: string; value: number; unit?: string; date: string }>();
  for (const raw of labs) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.archived === true) continue;
    const sourceCode = String(raw.code ?? raw.name ?? '').trim();
    if (!sourceCode) continue;
    const code = mapToUcumCode(sourceCode).trim().toUpperCase();
    if (!code) continue;
    const value = finiteOrUndefined(raw.value);
    if (value === undefined) continue;
    const date = typeof raw.date === 'string' ? raw.date : '';
    const prev = latest.get(code);
    if (!prev || date >= prev.date) {
      latest.set(code, { code, value, unit: raw.unit == null ? undefined : String(raw.unit), date });
    }
  }
  if (latest.size === 0) return {};
  const flat = readFlatLabs(
    Array.from(latest.values()).map((entry) => ({ code: entry.code, value: entry.value, unit: entry.unit })),
  );
  return canonicalLabValues(flat.values);
}

function positiveFrom(values: Record<string, number>, code: string): number | undefined {
  const v = values[code];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
}

/**
 * Собрать baseline what-if из профиля (возраст/пол/рост/вес/курение/диабет/ССЗ)
 * и анализов (ОХС, ЛПВП, ЛПНП, HbA1c, eGFR или креатинин → CKD-EPI 2021, UACR).
 * Предпочтения региона/терапии АГ/статинов/курения — из `prefs` или
 * существующего ключа `he_score2_prefs_v1`; САД — из `input.sbp` (среднее за 7 дней).
 */
export function buildRiskWhatIfBaseline(input: RiskWhatIfBaselineInput = {}): RiskWhatIfBaseline {
  const data = input && typeof input === 'object' ? input : {};
  const settings = data.profile?.settings;
  const personal = settings?.personal;
  const age = positive(personal?.age);
  const sex: WhatIfSex | undefined =
    personal?.sex === 'female' ? 'female' : personal?.sex === 'male' ? 'male' : undefined;
  const heightCm = positive(personal?.height);
  const weightKg = positive(personal?.weight);
  const bmi = heightCm !== undefined && weightKg !== undefined ? round1(weightKg / (heightCm / 100) ** 2) : undefined;

  const values = readCanonicalValues(data.labs);
  const totalCholMmol = positiveFrom(values, 'CHOL');
  const hdlMmol = positiveFrom(values, 'HDL');
  const ldlMmol = positiveFrom(values, 'LDL');
  const hba1cPct = positiveFrom(values, 'HBA1C');
  const uacrMgG = positiveFrom(values, 'UACR');
  let egfr = positiveFrom(values, 'EGFR');
  if (egfr === undefined) {
    const creatinine = positiveFrom(values, 'CREATININE');
    if (creatinine !== undefined && age !== undefined) {
      const computed = ckdEpi2021(creatinine, age, sex === 'female' ? 'female' : 'male');
      if (Number.isFinite(computed) && computed > 0) egfr = Math.round(computed * 10) / 10;
    }
  }

  const prefs = parsePrefs(data.prefs === undefined ? readRiskWhatIfPrefs() : data.prefs);
  const profileSmoke = settings?.lifestyle?.smoke === true;
  const smoking =
    prefs.smoker === null
      ? undefined
      : typeof prefs.smoker === 'boolean'
        ? prefs.smoker
        : profileSmoke
          ? true
          : undefined;

  const diabetes = settings?.health?.contraindications?.diabetes === true;
  const establishedCvd = settings?.health?.contraindications?.cvd === true || settings?.health?.previousCVD === true;
  const sbp = positive(data.sbp);

  return {
    ...(age !== undefined ? { age } : {}),
    ...(sex !== undefined ? { sex } : {}),
    ...(sbp !== undefined ? { sbp } : {}),
    ...(totalCholMmol !== undefined ? { totalCholMmol } : {}),
    ...(hdlMmol !== undefined ? { hdlMmol } : {}),
    ...(ldlMmol !== undefined ? { ldlMmol } : {}),
    ...(hba1cPct !== undefined ? { hba1cPct } : {}),
    ...(egfr !== undefined ? { egfr } : {}),
    ...(uacrMgG !== undefined ? { uacrMgG } : {}),
    ...(bmi !== undefined ? { bmi } : {}),
    ...(weightKg !== undefined ? { weightKg } : {}),
    ...(heightCm !== undefined ? { heightCm } : {}),
    ...(smoking !== undefined ? { smoking } : {}),
    diabetes,
    establishedCvd,
    ...(typeof prefs.bpTx === 'boolean' ? { bpTreat: prefs.bpTx } : {}),
    ...(typeof prefs.statin === 'boolean' ? { statin: prefs.statin } : {}),
    ...(prefs.region !== undefined ? { score2Region: prefs.region } : {}),
  };
}

interface AdjustedInputs {
  sbp?: number;
  smoking?: boolean;
  totalCholMmol?: number;
  bmi?: number;
  hba1cPct?: number;
}

function adjustedInputs(base: RiskWhatIfBaseline, tweaks: RiskWhatIfTweaks): AdjustedInputs {
  const sbpDelta = finiteOrUndefined(tweaks.sbpDelta);
  const sbp = sbpDelta !== undefined && base.sbp !== undefined ? round1(base.sbp + sbpDelta) : base.sbp;

  const smoking = tweaks.quitSmoking === true && base.smoking === true ? false : base.smoking;

  let totalCholMmol = base.totalCholMmol;
  const ldlDeltaPct = finiteOrUndefined(tweaks.ldlDeltaPct);
  if (
    ldlDeltaPct !== undefined &&
    ldlDeltaPct !== 0 &&
    base.ldlMmol !== undefined &&
    base.totalCholMmol !== undefined
  ) {
    const newLdl = base.ldlMmol * (1 + ldlDeltaPct / 100);
    const nonLdl = base.totalCholMmol - base.ldlMmol;
    if (Number.isFinite(newLdl) && newLdl > 0 && nonLdl >= 0) {
      totalCholMmol = Math.round((nonLdl + newLdl) * 100) / 100;
    }
  }

  let bmi = base.bmi;
  const weightDeltaKg = finiteOrUndefined(tweaks.weightDeltaKg);
  if (weightDeltaKg !== undefined && weightDeltaKg !== 0 && base.bmi !== undefined) {
    let weight = base.weightKg;
    if (weight === undefined && base.heightCm !== undefined) {
      const h = base.heightCm / 100;
      if (h > 0) weight = base.bmi * h * h;
    }
    if (weight !== undefined && weight > 0 && weight + weightDeltaKg > 0) {
      const nextBmi = round1(base.bmi * ((weight + weightDeltaKg) / weight));
      if (Number.isFinite(nextBmi) && nextBmi > 0) bmi = nextBmi;
    }
  }

  let hba1cPct = base.hba1cPct;
  const nextHb = positive(tweaks.hba1c);
  if (nextHb !== undefined && base.hba1cPct !== undefined) hba1cPct = nextHb;

  return { sbp, smoking, totalCholMmol, bmi, hba1cPct };
}

function preventInputOf(base: RiskWhatIfBaseline, adj: AdjustedInputs): PreventInput {
  return {
    age: base.age,
    sex: base.sex,
    sbp: adj.sbp,
    bpTreat: base.bpTreat,
    totalCholMmol: adj.totalCholMmol,
    hdlMmol: base.hdlMmol,
    statin: base.statin,
    diabetes: base.diabetes,
    smoking: adj.smoking,
    egfr: base.egfr,
    bmi: adj.bmi,
    hba1cPct: adj.hba1cPct,
    uacrMgG: base.uacrMgG,
    establishedCvd: base.establishedCvd === true,
  };
}

function score2InputOf(base: RiskWhatIfBaseline, adj: AdjustedInputs): Score2Input {
  return {
    age: base.age,
    sex: base.sex,
    smoker: adj.smoking,
    sbp: adj.sbp,
    totalChol: adj.totalCholMmol,
    hdl: base.hdlMmol,
    region: base.score2Region,
    diabetes: base.diabetes,
    establishedCvd: base.establishedCvd === true,
  };
}

function buildPreventModel(before: PreventResult, after: PreventResult): RiskWhatIfModelResult {
  const beforePct = before.status === 'ok' ? before.risk10Pct : null;
  const afterPct = after.status === 'ok' ? after.risk10Pct : null;
  const deltaPp = beforePct != null && afterPct != null ? Math.round((afterPct - beforePct) * 10) / 10 : null;
  let note: string;
  if (before.status === 'ok' && after.status === 'ok') {
    const beforeLabel = PREVENT_MODEL_LABEL[before.model];
    const afterLabel = PREVENT_MODEL_LABEL[after.model];
    note = `10-летний риск общего ССЗ (PREVENT, модель: ${beforeLabel}${
      afterLabel !== beforeLabel ? ` → ${afterLabel}` : ''
    }).`;
  } else {
    const reason =
      before.status === 'unavailable' ? before.reason : after.status === 'unavailable' ? after.reason : 'нет данных';
    note = `10-летний риск общего ССЗ: ${reason}.`;
  }
  return { id: 'prevent', label: 'PREVENT (AHA 2023/2024)', beforePct, afterPct, deltaPp, note };
}

function buildScore2Model(base: RiskWhatIfBaseline, before: Score2Result, after: Score2Result): RiskWhatIfModelResult {
  const beforePct = before.status === 'ok' ? before.riskPct : null;
  const afterPct = after.status === 'ok' ? after.riskPct : null;
  const deltaPp = beforePct != null && afterPct != null ? Math.round((afterPct - beforePct) * 10) / 10 : null;
  let note: string;
  if (before.status === 'ok' && after.status === 'ok') {
    const variant = base.age != null && base.age >= 70 ? 'SCORE2-OP' : 'SCORE2';
    note = `10-летний риск ССЗ (${variant}, ESC 2021).`;
  } else {
    const reason =
      before.status === 'unavailable' ? before.reason : after.status === 'unavailable' ? after.reason : 'нет данных';
    note = `10-летний риск ССЗ: ${reason}.`;
  }
  return { id: 'score2', label: 'SCORE2 (ESC 2021)', beforePct, afterPct, deltaPp, note };
}

/**
 * What-if риска ССЗ: считает PREVENT и SCORE2 «до» и «после» правок через
 * существующие уравнения. Ничего не изобретает: если входа модели нет —
 * `beforePct: null`, а `missing` перечисляет, чего не хватает.
 */
export function computeRiskWhatIf(
  baseline: RiskWhatIfBaseline | null | undefined,
  tweaks: RiskWhatIfTweaks | null | undefined = {},
): RiskWhatIfResult {
  const base: RiskWhatIfBaseline = baseline && typeof baseline === 'object' ? baseline : {};
  const tw: RiskWhatIfTweaks = tweaks && typeof tweaks === 'object' ? tweaks : {};

  const beforeAdj = adjustedInputs(base, {});
  const afterAdj = adjustedInputs(base, tw);

  const preventBefore = computePrevent(preventInputOf(base, beforeAdj));
  const preventAfter = computePrevent(preventInputOf(base, afterAdj));
  const score2Before = computeScore2(score2InputOf(base, beforeAdj));
  const score2After = computeScore2(score2InputOf(base, afterAdj));

  const models: RiskWhatIfModelResult[] = [
    buildPreventModel(preventBefore, preventAfter),
    buildScore2Model(base, score2Before, score2After),
  ];

  const missing: string[] = [];
  const pushMissing = (list: string[] | undefined): void => {
    for (const item of list || []) {
      if (item && !missing.includes(item)) missing.push(item);
    }
  };
  if (preventBefore.status === 'unavailable') pushMissing(preventBefore.missing);
  if (preventAfter.status === 'unavailable') pushMissing(preventAfter.missing);
  if (score2Before.status === 'unavailable') pushMissing(score2Before.missing);
  if (score2After.status === 'unavailable') pushMissing(score2After.missing);

  const ok = models.some((m) => m.beforePct != null && m.afterPct != null);
  return { ok, missing, models };
}

/** Человекочитаемая подпись разницы в процентных пунктах (для UI/тестов). */
export function formatDeltaPp(deltaPp: number | null | undefined): string {
  if (deltaPp == null || !Number.isFinite(deltaPp)) return '—';
  const rounded = Math.round(deltaPp * 10) / 10;
  if (rounded === 0) return '0 п.п.';
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${String(rounded).replace('.', ',')} п.п.`;
}
