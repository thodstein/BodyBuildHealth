import {
  type CalculatorState,
  type CalculatorResult,
  type RiskSystemId,
  type SystemRisk,
  type MechanismDetail,
  type LabDelta,
  type ScheduleItem,
  type TimeBlock,
  type SynergyId,
  type PowerLevel,
  type LabSlice,
  type TimelineWeekData,
  type UlWarning as UlWarningShape,
  SYNERGY_ID_SUBSTANCES,
  TITRATION_RULES,
  SYNERGY_ID_LABELS,
  NUTRIENT_UL,
  NUTRIENT_UL_ALIAS,
  NUTRIENT_LIMIT_INFO,
  PLAN_DOSED_NUTRIENTS,
  DEPLETION_CASCADES,
  SUBSTANCE_HALF_LIFE,
  FORM_BIOAVAIL_MULT,
  MINERAL_SEPARATION_HOURS,
  MEAL_CONTEXT_RULES,
} from './types';
import {
  SUB_ALIAS,
  canonId,
  TZ_AUTO_BLACKLIST,
  SAME_CLASS_GROUPS,
  ID_TO_CLASS,
  sameClassIds,
  PHASE_BLOCKLIST,
} from './shared-constants';
export { SUB_ALIAS, canonId, TZ_AUTO_BLACKLIST, SAME_CLASS_GROUPS, ID_TO_CLASS, sameClassIds, PHASE_BLOCKLIST };
import { evaluateRecommendations } from '../recommendation-engine';
import {
  calculateTzSpecRisk,
  calculateTzSpecRiskTimeline,
  riskLabCoverage,
  type TzSpecInput,
  type DrugInput,
  type TzSpecResult,
  type TzSpecMechanismResult,
  type TzDrugClass,
} from '../risk-engine-tz-spec';
import { DRUG_DB } from '../../data/support-db';
import { formatDose, formatDefaultDose, doseUnitLabel, vitaminDMcgFromIu } from '../../data/dose-units';
import { resolveNutrient, type LimitKind } from '../support-limits';
import { resolvePedAlias } from '../../data/ped-alias-map';
import { SUPPLEMENTS_DB } from '../../data/support-db/supplements';
import { PHARMACY_DB } from '../../data/support-db/pharmacy-db';
import { SUPPORT_CATALOG_DATA } from '../../data/support-database';
import { readLabValue } from '../../core/constants';
import { SYNERGY_NETWORK } from '../../data/support-synergy-network';
import { PHASE_PROTOCOL, type PhaseKey } from '../tz-bridge-phase';
import { planDoseWithTitration, resolvePlanDose, titrationFactorOf } from './substances';
import { currentLabSlice } from './lab-slice';
import { labFieldEntry } from './lab-field-number';
import { LAB_PANEL_KEYS, labMarkerCanon } from './lab-marker-name';
import { labValuesForEngine } from './mapper-ctx';
import { getLabEntry } from '../../data/lab-tier-ranges';
// Проход 156: динамика сравнивает только то, что записи доказывают. Знак границы
// едет в строку вместе с числом (`labFieldEntry`), направление доказывает
// `boundsOrder`, а разность/процент — только два точных числа (`boundsComparable`).
import { boundsComparable, boundsOrder, type LabBound } from '../../core/lab-bound';
import { labValueLabel } from '../../core/lab-value-label';

//  НУТРИЦИОЛОГИЧЕСКИЕ ФУНКЦИИ (body-weight dosing, depletion, UL, t½)
// ═══════════════════════════════════════════════════════════════

/** Нормализация дозы по весу тела (мг → мг с учётом кг).
 *  weightNormalized = baseDose × (bodyWeight / referenceWeight)^0.75
 *  Показатель 0.75 — аллометрическое масштабирование Клейбера.
 *  Граничный гард: NaN/отрицательный/нулевой вес → референсная доза без масштабирования
 *  (иначе NaN^0.75 = NaN протекал в дозу и дальше в UI). */
export function normalizeDoseByWeight(baseDoseMg: number, bodyWeightKg: number, refWeightKg = 80): number {
  if (!Number.isFinite(bodyWeightKg) || bodyWeightKg <= 0) return Math.round(baseDoseMg);
  const bmiFactor = Math.pow(bodyWeightKg / refWeightKg, 0.75);
  return Math.round(baseDoseMg * bmiFactor);
}

/** Проверка каскадов истощения: если вещество X > порога → флаг истощения Y.
 *  Возвращает массив предупреждений. */
interface DepletionWarning {
  depleter: string;
  depleted: string;
  mechanism: string;
  severity: string;
  recommendation: string;
}
export function checkDepletionCascade(substances: string[], doses: Record<string, number>): DepletionWarning[] {
  const warnings: DepletionWarning[] = [];
  for (const cascade of DEPLETION_CASCADES) {
    const doseMg = doses[cascade.depleter] || 0;
    if (doseMg >= cascade.threshold && substances.includes(cascade.depleter)) {
      const depletedInPlan = substances.includes(cascade.depleted);
      warnings.push({
        depleter: cascade.depleter,
        depleted: cascade.depleted,
        mechanism: cascade.mechanism,
        severity: cascade.severity,
        recommendation: depletedInPlan
          ? `Принимать ${cascade.depleter} и ${cascade.depleted} раздельно (≥${MINERAL_SEPARATION_HOURS[`${cascade.depleter}||${cascade.depleted}`] || 2}ч).`
          : `Рассмотреть добавление ${cascade.depleted} для профилактики дефицита.`,
      });
    }
  }
  return warnings;
}

/**
 * Форма предупреждения живёт в `types.ts` (`UlWarning`), чтобы движок,
 * `PlanResult` и сохранённые планы не расходились. Псевдоним оставлен для
 * существующих импортов/тестов.
 */
export type ULWarning = UlWarningShape;

/**
 * Ключ реестра пределов для вещества.
 *
 * `NUTRIENT_UL` индексирован id ВЕЩЕСТВ, поэтому алиасы (`selenium_yeast`,
 * `methylfolate`) нужно канонизировать, иначе проверка молча пропускает дозу.
 * `p5p` — активная форма B6 (см. `NUTRIENT_UL_ALIAS`).
 */
export function ulLimitKeyOf(subId: string): string | undefined {
  const c = canonId(subId);
  const key = NUTRIENT_UL_ALIAS[c] || NUTRIENT_UL_ALIAS[subId] || c;
  return NUTRIENT_UL[key] !== undefined ? key : undefined;
}

/** Тип предела для ключа реестра (UL / SafeLevel / ClinicalGuidance). */
function ulLimitKindOf(key: string): LimitKind {
  const canon = resolveNutrient(key);
  const info = canon ? NUTRIENT_LIMIT_INFO[canon] : undefined;
  return info?.kind || 'UL';
}

/**
 * Проверка UL по дозам В ЕДИНИЦЕ РЕЕСТРА (мг/мкг).
 *
 * ⚠️ Клинические ориентиры (`ClinicalGuidance`: NAC, CoQ10, B12, K2…) сюда
 * НЕ попадают: это не пределы, и «превышение UL» по ним — ложь. SafeLevel
 * (железо) попадает, но с честной подписью «НЕ порог токсичности».
 */
export function checkUpperLimits(
  substances: string[],
  doses: Record<string, number>,
  /** Дозы ДО UL-капа (см. applyTitration) — иначе превышение уже обрезано и не видно. */
  rawDoses?: Record<string, number>,
  /** Дозы, реально попавшие в приём после UL-капа (в единице реестра). */
  opts?: { appliedDoses?: Record<string, number> },
): ULWarning[] {
  const warnings: ULWarning[] = [];
  for (const subId of substances) {
    const key = ulLimitKeyOf(subId);
    if (!key) continue;
    const ul = NUTRIENT_UL[key];
    if (!ul) continue;
    const kind = ulLimitKindOf(key);
    if (kind === 'ClinicalGuidance' || kind === 'NotEstablished') continue;
    const raw = rawDoses?.[subId];
    const doseMg = raw !== undefined && raw > 0 ? raw : doses[subId] || 0;
    if (doseMg > ul) {
      const pct = Math.round((doseMg / ul) * 100);
      const appliedRaw = opts?.appliedDoses?.[subId] ?? opts?.appliedDoses?.[key] ?? doses[subId];
      const applied = appliedRaw !== undefined && appliedRaw > 0 && appliedRaw < doseMg ? appliedRaw : undefined;
      // До капа и после капа — в одной строке. Раньше при >150 % рекомендовалось
      // «≤1.5×UL», хотя план капал дозу до UL — совет противоречил собственному плану.
      const appliedTxt = applied !== undefined ? ` В плане ограничено до ${formatDose(subId, applied)}.` : '';
      const risk =
        kind === 'SafeLevel'
          ? 'Выше safe level — это НЕ порог токсичности'
          : pct > 200
            ? 'Высокий риск токсичности'
            : pct > 150
              ? 'Значительное превышение UL'
              : 'Превышение UL';
      const recommendation =
        kind === 'SafeLevel'
          ? `Расчётная доза ${formatDose(subId, Math.round(doseMg))} — ${pct}% от safe level (${formatDose(subId, ul)}). ` +
            `Это НЕ порог токсичности: UL для этого нутриента не установлен, оценивайте по лаборатории.${appliedTxt}`
          : pct > 150
            ? `Расчётная доза ${formatDose(subId, Math.round(doseMg))} — ${pct}% от UL (${formatDose(subId, ul)}): значительное превышение, снизить до ≤${formatDose(subId, ul)} под контролем врача.${appliedTxt}`
            : `Расчётная доза ${formatDose(subId, Math.round(doseMg))} — ${pct}% от UL (${formatDose(subId, ul)}): рассмотреть снижение до ≤${formatDose(subId, ul)}.${appliedTxt}`;
      warnings.push({
        substanceId: subId,
        currentDoseMg: doseMg,
        ulMg: ul,
        percentUL: pct,
        risk,
        recommendation,
        limitKind: kind,
        ...(applied !== undefined ? { appliedDoseMg: applied } : {}),
      });
    }
  }
  return warnings;
}

/**
 * Дозы плана (натуральная единица) → единица реестра UL.
 *
 * Единственный пересчёт для ВСЕХ потребителей доз плана: UL-проверка
 * (`checkPlanUpperLimits`) и «Суммарная нагрузка» (`aggregateDailyLoad`).
 * Сейчас отличается только витамин D: в плане он в МЕ (`DEFAULT_DOSAGES`),
 * реестр UL — в мкг (1 мкг = 40 МЕ).
 */
export function planDosesInUlScale(planDoses: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, dose] of Object.entries(planDoses)) {
    if (!Number.isFinite(dose) || dose <= 0) continue;
    const c = canonId(id);
    out[id] = c === 'vitamin_d3' || c === 'vitamin_d' ? vitaminDMcgFromIu(dose) : dose;
  }
  return out;
}

/**
 * UL по ФАКТИЧЕСКИМ дозам плана (`PlanSubstance.doseMg`, натуральная единица).
 *
 * Проблема, которую закрывает: `checkUpperLimits` вызывался с картой титрации
 * (`applyTitration`), а в ней есть только Mg/Zn/D3/Se/VitC/NAC/… — B6, витамин A,
 * K2, фолат, бор, медь и железо туда не попадают, поэтому их дозы (25 мг B6 при
 * UL 12 мг, P5P 25 мг) не проверялись ВООБЩЕ, хотя UI обещал «проверено по UL».
 *
 * @param planDoses — дозы плана в натуральной единице вещества.
 * @param appliedDoses — дозы-приёма после капа (в единице реестра, из `applyTitration`).
 */
/**
 * Противопоказания по конкретным веществам плана (E3).
 *
 * `checkContraindications` возвращает список для экрана; карточка вещества о нём
 * не знала. Абсолютное — `⛔`, относительное — `⚠`; состав плана не меняется.
 */
export function contraindicationFlagsForPlan(
  alerts: Array<{ substanceId: string; severity: string; message: string; action: string }>,
  substances: string[],
): Record<string, string[]> {
  const flags: Record<string, string[]> = {};
  const present = new Set(substances.map((s) => canonId(s)));
  for (const a of alerts) {
    const id = canonId(a.substanceId);
    if (!present.has(id)) continue;
    const mark = a.severity === 'absolute' ? '⛔' : '⚠';
    (flags[id] ||= []).push(`${mark} ${a.message.replace(/^[⛔⚠]\s*/, '')} — ${a.action}`);
  }
  return flags;
}

/**
 * Замечания `block`-DDI по конкретным веществам плана (E3).
 *
 * `checkInteractions` возвращает пары, где один конец может быть классом
 * (`@anticoagulant`) или препаратом профиля. В карточку плана попадают только
 * концы, которые реально стоят в плане: иначе «⛔» повис бы на веществе,
 * которого в плане нет. Состав плана функция не меняет.
 */
export function blockFlagsForPlan(
  alerts: Array<{ a: string; b: string; severity: string; reason: string }>,
  substances: string[],
): Record<string, string[]> {
  const flags: Record<string, string[]> = {};
  const present = new Set(substances.map((s) => canonId(s)));
  for (const i of alerts) {
    if (i.severity !== 'block') continue;
    const msg = `⛔ ${i.a} + ${i.b}: ${i.reason}`;
    for (const end of [i.a, i.b]) {
      const id = canonId(end);
      if (present.has(id)) (flags[id] ||= []).push(msg);
    }
  }
  return flags;
}

/**
 * Категория ХБП по СКФ — для противопоказаний, а не для лечения.
 * Границы — определение KDIGO: G3 30–59, G4 15–29 мл/мин/1.73 м².
 * Нет СКФ — пустой список («нет записи» ≠ «почки в норме»).
 */
export function ckdStagesFromEgfr(egfr: number | undefined | null): Array<'ckd_stage3' | 'ckd_stage4_5'> {
  if (egfr === undefined || egfr === null || !Number.isFinite(egfr)) return [];
  if (egfr < 30) return ['ckd_stage4_5'];
  if (egfr < 60) return ['ckd_stage3'];
  return [];
}

export function checkPlanUpperLimits(
  substances: string[],
  planDoses: Record<string, number>,
  appliedDoses?: Record<string, number>,
): ULWarning[] {
  return checkUpperLimits(substances, planDosesInUlScale(planDoses), undefined, { appliedDoses });
}

/** Агрегация суммарной суточной нагрузки минералов/витаминов по всем веществам в плане.
 *  Учитывает, что несколько веществ могут содержать один и тот же нутриент,
 *  а также алиасы активных форм (`selenium_yeast` → `selenium`, `p5p` → `vitamin_b6`).
 *
 *  До этого прохода агрегатор считался по карте ТИТРАЦИИ: B6, витамин A, K2,
 *  фолат, бор, медь и железо туда не попадают, поэтому блок «Суммарная нагрузка»
 *  молчал про 25 мг B6 при UL 12 мг — при том что UL-блок рядом уже предупреждал.
 *  Теперь источник доз — тот же `planDoses`, что и у UL-проверки; если доза
 *  капнута титрацией (`appliedDoses`), в нагрузку идёт фактический приём.
 *
 *  Учитываются только истинные UL: `ClinicalGuidance` (NAC, CoQ10, B12, K2, хром)
 *  и `SafeLevel` (железо) — не пороги токсичности, в этой сводке их нет.
 */
export function aggregateDailyLoad(
  substances: string[],
  doses: Record<string, number>,
  appliedDoses?: Record<string, number>,
): Record<string, { totalMg: number; contributors: string[]; hasUL: boolean; ulMg?: number }> {
  const inUlScale = planDosesInUlScale(doses);
  const agg: Record<string, { totalMg: number; contributors: string[]; hasUL: boolean; ulMg?: number }> = {};
  for (const subId of substances) {
    const planned = inUlScale[subId];
    if (!(planned > 0)) continue;
    const key = ulLimitKeyOf(subId);
    // `NUTRIENT_UL` индексирован id ВЕЩЕСТВ (`vitamin_d3`), а тип предела лежит
    // в реестре по id НУТРИЕНТА (`vitamin_d`) — сопоставляем через `resolveNutrient`.
    if (!key || ulLimitKindOf(key) !== 'UL') continue;
    const ul = NUTRIENT_UL[key];
    if (!(ul > 0)) continue;
    // Фактический приём: капнутая титрацией доза, иначе — плановая.
    const applied = appliedDoses?.[subId] ?? appliedDoses?.[canonId(subId)];
    const doseMg = applied && applied > 0 ? applied : planned;
    if (!agg[key]) agg[key] = { totalMg: 0, contributors: [], hasUL: true, ulMg: ul };
    agg[key].totalMg += doseMg;
    agg[key].contributors.push(subId);
  }
  return agg;
}

/** Кратность приёма по периоду полувыведения.
 *  ultra_short → 3-4×/день, short → 2-3×, medium → 1-2×, long → 1× */
function halfLifeMultiplicity(id: string): number {
  const cat = SUBSTANCE_HALF_LIFE[id];
  if (!cat) return 1;
  switch (cat) {
    case 'ultra_short':
      return 3;
    case 'short':
      return 2;
    case 'medium':
      return 1;
    case 'long':
      return 1;
    case 'ultra_long':
      return 1;
  }
}

/** Корректировка дозы по биодоступности формы (если известна форма из каталога). */
function adjustForBioavailability(subId: string, baseDoseMg: number): { adjustedMg: number; formInfo: string } {
  // Вещества без титрованной дозы (doses[id] = 0) — нечего корректировать:
  // раньше в инструкции появлялось «доза скорректирована: —» (шум, а не факт).
  if (!(baseDoseMg > 0)) return { adjustedMg: baseDoseMg, formInfo: '' };
  const entry = SUPPORT_CATALOG_DATA[subId] || SUPPORT_CATALOG_DATA[subId.toUpperCase()];
  if (!entry) return { adjustedMg: baseDoseMg, formInfo: '' };
  const forms = entry.forms;
  if (!forms || !Array.isArray(forms) || forms.length === 0) return { adjustedMg: baseDoseMg, formInfo: '' };
  const bestForm = forms.find((f: any) => f.best) || forms[0];
  const formKey = (subId + '_' + (bestForm.nameRu || bestForm.name || '')).toLowerCase();
  // Ищем коэффициент биодоступности
  let baCoeff = 0.65; // стандартный fallback
  let formName = bestForm.nameRu || bestForm.name || '';
  for (const [key, coeff] of Object.entries(FORM_BIOAVAIL_MULT)) {
    if (formKey.includes(key)) {
      baCoeff = coeff;
      break;
    }
  }
  // Нормализуем к стандартной биодоступности 0.40 (reference).
  // `baseDoseMg` приходит из titration-карты — это НАТУРАЛЬНАЯ единица, причём
  // для витамина D она в МКГ (как в `NUTRIENT_UL`), а не в МЕ из DEFAULT_DOSAGES.
  // Поэтому подпись — `formatDose` (он переводит мкг→МЕ), а не
  // `formatDefaultDose`: иначе «34 мкг» печатались как «34 МЕ» (40× ниже).
  const adjusted = baseDoseMg * (0.4 / Math.max(0.02, baCoeff));
  const finalDose = Math.max(baseDoseMg * 0.3, adjusted); // не меньше 30% от базовой дозы
  // мг округляем до целого (витринная точность), мкг/МЕ — как есть (2 знака в форматере).
  const shownDose = doseUnitLabel(subId) === 'мг' ? Math.round(finalDose) : finalDose;
  return {
    adjustedMg: finalDose,
    formInfo: `Биодоступность формы "${formName}": ${Math.round(baCoeff * 100)}% → доза скорректирована: ${formatDose(subId, shownDose)}`,
  };
}

/** Оптимизация времени приёма с учётом полувыведения.
 *  Возвращает рекомендацию по кратности для schedule. */
function getHalfLifeInstructions(subId: string): string {
  const mult = halfLifeMultiplicity(subId);
  if (mult >= 3) return 'Разделить на 3-4 приёма в течение дня для поддержания концентрации';
  if (mult === 2) return 'Разделить на 2 приёма (утро + вечер) для стабильного эффекта';
  return '1 раз в день';
}

// ── Synergy helpers ──
// Ищет все синергии кандидата с уже выбранными веществами
export function synergyScoreWithPlan(candidateId: string, planIds: string[]): number {
  let total = 0;
  for (const entry of SYNERGY_NETWORK) {
    if (entry.type !== 'synergy') continue;
    const partners = [
      entry.a,
      entry.b,
      entry.c,
      entry.d,
      entry.e,
      entry.f,
      entry.g,
      ...(entry.substances || []),
    ].filter(Boolean) as string[];
    if (!partners.includes(candidateId)) continue;
    for (const pid of planIds) {
      if (partners.includes(pid)) {
        total += entry.score;
      }
    }
  }
  return total;
}

// Ищет все конфликты кандидата с выбранными веществами
export function conflictScoreWithPlan(candidateId: string, planIds: string[]): number {
  let total = 0;
  for (const entry of SYNERGY_NETWORK) {
    if (entry.type !== 'conflict' && entry.type !== 'caution') continue;
    const partners = [
      entry.a,
      entry.b,
      entry.c,
      entry.d,
      entry.e,
      entry.f,
      entry.g,
      ...(entry.substances || []),
    ].filter(Boolean) as string[];
    if (!partners.includes(candidateId)) continue;
    for (const pid of planIds) {
      if (partners.includes(pid)) {
        total += entry.score;
      }
    }
  }
  return total;
}

// Генерирует what-if рекомендации синергии для уже выбранного плана
export interface SynergyRecommendation {
  candidateId: string;
  candidateName: string;
  synergiesWith: string[]; // ID веществ в плане, с которыми есть синергия
  synergyScore: number; // Суммарный score синергии
  newSystemCoverage: number; // Сколько НОВЫХ систем покроет
  totalSystemCoverage: number; // Всего систем после добавления
  reason: string; // Текстовое описание пользы
  effect: string; // Эффект синергии
  severity: string; // HIGH / MEDIUM / LOW
}

export function generateSynergyRecommendations(
  planIds: string[],
  activeSystems: string[],
  allDb: Record<string, any[]>,
  planSystemCoverage: Set<string>,
): SynergyRecommendation[] {
  const recommendations: SynergyRecommendation[] = [];
  const used = new Set(planIds);
  for (const [id, entries] of Object.entries(allDb)) {
    if (used.has(id) || !entries || entries.length === 0) continue;
    // Синергия с веществами в плане
    const synScore = synergyScoreWithPlan(id, planIds);
    const confScore = conflictScoreWithPlan(id, planIds);
    if (synScore <= 0 || confScore > 0) continue; // нет синергии или есть конфликт
    // Какие системы покроет новое вещество
    const newSystems = new Set<string>();
    for (const e of entries) {
      const sys = e.organId === 'cns' ? 'neuro' : e.organId;
      if (!planSystemCoverage.has(sys) && activeSystems.includes(sys)) {
        newSystems.add(sys);
      }
    }
    // Хотя бы 1 синергия с планом ИЛИ покрывает новую активную систему
    if (synScore < 4 && newSystems.size === 0) continue;
    // Имена синергистов в плане
    const synergiesWith: string[] = [];
    let bestEffect = '';
    let bestSeverity = 'MEDIUM';
    for (const entry of SYNERGY_NETWORK) {
      if (entry.type !== 'synergy') continue;
      const partners = [
        entry.a,
        entry.b,
        entry.c,
        entry.d,
        entry.e,
        entry.f,
        entry.g,
        ...(entry.substances || []),
      ].filter(Boolean) as string[];
      if (!partners.includes(id)) continue;
      for (const pid of planIds) {
        if (partners.includes(pid) && !synergiesWith.includes(pid)) {
          synergiesWith.push(pid);
          if (entry.severity === 'HIGH' || bestSeverity !== 'HIGH') {
            bestEffect = entry.effect;
            bestSeverity = entry.severity;
          }
        }
      }
    }
    const catalogEntry = SUPPORT_CATALOG_DATA[id];
    const candidateName = catalogEntry?.name || id;
    const totalSys = new Set([
      ...planSystemCoverage,
      ...[...entries].map((e) => (e.organId === 'cns' ? 'neuro' : e.organId)),
    ]).size;
    recommendations.push({
      candidateId: id,
      candidateName,
      synergiesWith,
      synergyScore: synScore,
      newSystemCoverage: newSystems.size,
      totalSystemCoverage: totalSys,
      reason:
        newSystems.size > 0
          ? `Покрывает ${newSystems.size} новых систем + синергия со ${synergiesWith.length} веществами плана`
          : `Синергия со ${synergiesWith.length} веществами плана (score ${synScore})`,
      effect: bestEffect,
      severity: bestSeverity,
    });
  }
  recommendations.sort((a, b) => b.newSystemCoverage - a.newSystemCoverage || b.synergyScore - a.synergyScore);
  return recommendations.slice(0, 5);
}

export const SYS_META: Record<RiskSystemId, { label: string; icon: string }> = {
  cardio: { label: 'Сердечно-сосудистая', icon: '❤️' },
  hepatic: { label: 'Печень', icon: '🫁' },
  renal: { label: 'Почки', icon: '💧' },
  neuro: { label: 'Нервная система', icon: '🧠' },
  endocrine: { label: 'Эндокринная', icon: '⚖️' },
  hematologic: { label: 'Кроветворная', icon: '🩸' },
  reproductive: { label: 'Репродуктивная', icon: '💪' },
  musculoskeletal: { label: 'ОДА/Мышцы', icon: '🦴' },
};

export const MECH_NAMES: Record<RiskSystemId, string[]> = {
  cardio: [
    'Дислипидемия',
    'Артериальная гипертензия',
    'Гипертрофия ЛЖ',
    'Тромбогенный потенциал',
    'Окислительный стресс',
    'Фиброз',
    'Аритмогенность',
  ],
  hepatic: [
    'Холестаз',
    'Цитолиз',
    'Окислительный стресс',
    'Митохондриальная дисфункция',
    'Активация звёздчатых клеток',
    'Нагрузка CYP450',
    'Химическая токсичность',
  ],
  renal: [
    'Гломерулярная гипертензия',
    'Тубулоинтерстициальный фиброз',
    'Протеинурия',
    'Электролитный дисбаланс',
    'Ишемия',
    'Нефролитиаз',
    'Токсичность метаболитов',
  ],
  neuro: [
    'Дофаминовый дисбаланс',
    'Глутаматная эксайтотоксичность',
    'ГАМК-дисрегуляция',
    'Нейровоспаление',
    'Окислительный стресс',
    'Проницаемость ГЭБ',
    'Серотониновый дисбаланс',
  ],
  endocrine: [
    'Подавление ГГЯ',
    'Ароматизация',
    'Пролактиновый всплеск',
    'Инсулинорезистентность',
    'Дисфункция ЩЖ',
    'Дисбаланс кортизола',
    'Десенситизация рецепторов',
  ],
  hematologic: [
    'Эритроцитоз',
    'Тромбоцитоз',
    'Лейкоцитоз',
    'Изменение реологии',
    'Дефицит железа',
    'Активация свёртывания',
    'Гемолиз',
  ],
  reproductive: [
    'Атрофия тестикул',
    'Олигоспермия',
    'Морфология',
    'Подвижность',
    'Гиперплазия простаты',
    'Риск онкологии простаты',
    'ЭД',
  ],
  musculoskeletal: [
    'Мышечный катаболизм',
    'Воспаление суставов',
    'Тендинопатия',
    'Остеопения',
    'Фиброз мышц',
    'Нарушение восстановления',
    'Нервно-мышечная блокада',
  ],
};

function sev(s: string): number {
  return s === 'severe' ? 30 : s === 'moderate' ? 15 : s === 'mild' ? 5 : 0;
}

function clamp(v: number, lo = 0, hi = 100): number {
  return Math.min(hi, Math.max(lo, v));
}

// ─── Block 1: Profile ───
function rProfile(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const p = s.profile;
  const ageF = clamp(p.age / 40, 0.5, 1.5);
  r.cardio = (r.cardio || 0) + (p.workoutsPerWeek < 2 ? 10 : p.workoutsPerWeek < 4 ? 5 : 0);
  r.cardio! += p.sleepHours < 6 ? 10 : p.sleepHours < 7 ? 5 : 0;
  r.cardio! += p.stressLevel > 7 ? 10 : p.stressLevel > 5 ? 5 : 0;
  r.cardio = Math.round(r.cardio! * ageF);
  if (p.smoker) {
    r.cardio! += 15;
    r.neuro = (r.neuro || 0) + 5;
  }
  if (p.alcohol === 'regular') {
    r.hepatic = (r.hepatic || 0) + 20;
  } else if (p.alcohol === 'sometimes') {
    r.hepatic = (r.hepatic || 0) + 8;
  }
  if (p.caffeineMg > 400) {
    r.neuro = (r.neuro || 0) + 8;
    r.cardio! += 5;
  }
  if (p.bodyfat !== undefined && p.bodyfat > 25) {
    r.cardio! += 8;
    r.hepatic = (r.hepatic || 0) + 5;
  }
  if (p.height !== undefined && p.weight !== undefined) {
    const bmi = p.weight / (p.height / 100) ** 2;
    if (bmi > 30) {
      r.cardio! += 10;
      r.hepatic = (r.hepatic || 0) + 5;
    }
  }
  return r;
}

// ─── Block 2: Neuro ───
function rNeuro(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const n = s.neuro;
  let score = n.dopamineScore * 4 + n.serotoninScore * 3 + n.aggressionScore * 3;
  if (n.gabaBalance === 'overexcited') score += 10;
  else if (n.gabaBalance === 'inhibited') score += 5;
  if (n.memoryIssues) score += 5;
  if (n.focusIssues) score += 5;
  if (n.slowThinking) score += 5;
  if (n.coordinationIssues) score += 5;
  if (n.headaches) score += 5;
  if (n.weatherDependent) score += 3;
  r.neuro = clamp(score);
  if (n.sleepQuality === 'poor') r.neuro += 15;
  else if (n.sleepQuality === 'fair') r.neuro += 5;
  return r;
}

// ─── Block 3: Pharma Stack ───
function rPharma(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const p = s.pharma;
  if (p.aas.length > 0) {
    const totalDose = p.aas.reduce((a, b) => a + b.doseMgWeek, 0);
    const hasOral = p.aas.some((a) =>
      [
        'methandienone',
        'oxandrolone',
        'stanozolol',
        'dianabol',
        'anadrol',
        'oxymetholone',
        'winstrol',
        'anavar',
        'turinabol',
        'oral_turinabol',
        'superdrol',
        'methasterone',
        'm1t',
        'halodrol',
        'halotestin',
        'fluoxymesterone',
        'methyltestosterone',
        'methyl_1_test',
      ].some((n) => a.id?.toLowerCase().includes(n)),
    );
    const hasTren = p.aas.some((a) => a.id.includes('tren'));
    const hasNand = p.aas.some((a) => a.id.includes('nand') || a.id.includes('deca'));
    const has19nor = p.aas.some(
      (a) =>
        a.id.includes('tren') ||
        a.id.includes('nand') ||
        a.id.includes('deca') ||
        a.id.includes('npp') ||
        a.id.includes('ment') ||
        a.id.includes('trest'),
    );
    r.endocrine = clamp(totalDose * 0.02, 0, 50);
    r.reproductive = clamp(totalDose * 0.015, 0, 40);
    r.hepatic = hasOral ? 30 : 5;
    r.cardio = clamp(totalDose * 0.015, 0, 40);
    if (hasTren) {
      r.neuro = 35;
      r.cardio! += 10;
    }
    if (has19nor) {
      r.neuro = (r.neuro || 0) + 10;
    }
    if (hasNand) {
      r.reproductive = clamp((r.reproductive || 0) + 10, 0, 50);
    }
    r.hematologic = clamp(totalDose * 0.01, 0, 35);
    if (totalDose > 1000) {
      r.cardio = clamp((r.cardio || 0) + 10, 0, 50);
    }
  }
  if (p.hasGH) {
    r.endocrine = (r.endocrine || 0) + 15;
    r.cardio = (r.cardio || 0) + 5;
  }
  if (p.hasIGF) {
    r.endocrine = (r.endocrine || 0) + 8;
  }
  if (p.hasInsulin) {
    r.cardio = (r.cardio || 0) + 10;
    r.neuro = (r.neuro || 0) + 5;
  }
  return r;
}

// ─── Block 4: Goals ───
function rGoals(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const g = s.goals;
  if (g.trainingCycle === 'mass') {
    r.cardio = 5;
    r.hepatic = 5;
  }
  if (g.cycleWeeks > 16) {
    r.hepatic = (r.hepatic || 0) + 10;
    r.cardio = (r.cardio || 0) + 10;
    r.neuro = (r.neuro || 0) + 5;
  } else if (g.cycleWeeks > 12) {
    r.hepatic = (r.hepatic || 0) + 5;
    r.cardio = (r.cardio || 0) + 5;
  }
  if (g.previousCycles > 5) {
    r.endocrine = 10;
    r.reproductive = 10;
  }
  if (g.previousCycles > 10) {
    r.endocrine = (r.endocrine || 0) + 5;
    r.reproductive = (r.reproductive || 0) + 5;
  }
  // Канон профиля — '1-3mo' (unified-profile), легаси '<3mo' тоже считается свежим курсом.
  if (g.timeSinceLastCycle === '1-3mo' || g.timeSinceLastCycle === '<3mo' || g.timeSinceLastCycle === 'none') {
    r.endocrine = (r.endocrine || 0) + 10;
  }
  return r;
}

// ─── Block 5: Hepatobiliary ───
function rHepatic(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const h = s.hepatobiliary;
  r.hepatic = sev(h.altAstElevation) + sev(h.ggtElevation) + sev(h.bilirubinElevation);
  if (h.fattyLiver) r.hepatic += 20;
  if (h.cholecystitis) r.hepatic += 10;
  if (h.alcoholHistory === 'current') r.hepatic += 25;
  else if (h.alcoholHistory === 'past') r.hepatic += 5;
  return r;
}

// ─── Block 6: Urinary ───
function rRenal(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const u = s.urinary;
  r.renal = sev(u.creatinineElevation) + sev(u.ureaElevation);
  if (u.proteinuria) r.renal += 20;
  if (u.nephrotoxicDrugs) r.renal += 15;
  if (u.hypertension) r.renal += 15;
  if (u.diabetes) r.renal += 20;
  return r;
}

// ─── Block 7: Cardiovascular ───
function rCardio(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const c = s.cardio;
  const bpMap: Record<string, number> = { normal: 0, prehypertension: 10, hypertension1: 25, hypertension2: 40 };
  r.cardio = (r.cardio || 0) + (bpMap[c.bpStage] || 0);
  if (c.heartRate > 90) r.cardio += 15;
  else if (c.heartRate > 80) r.cardio += 5;
  r.cardio += sev(c.ldlElevation);
  if (c.hdlLow) r.cardio += 10;
  if (c.triglycerides === 'elevated') r.cardio += 10;
  else if (c.triglycerides === 'high') r.cardio += 20;
  r.cardio += sev(c.hctElevation);
  if (c.previousCVD) r.cardio += 25;
  if (c.familyCVD) r.cardio += 10;
  return r;
}

// ─── Block 8: ODA ───
function rODA(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const o = s.oda;
  r.musculoskeletal = sev(o.jointPain) + o.injuries.length * 5;
  if (o.ligamentIssues) r.musculoskeletal += 15;
  if (o.backPain) r.musculoskeletal += 10;
  return r;
}

// ─── Block 11: Nutrition ───
function rNutrition(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const n = s.nutrition;
  if (n.calories > 4000) {
    r.cardio = 5;
    r.hepatic = 5;
  }
  if (n.proteinG > 3.5 * (s.profile.weight || 80)) {
    r.renal = 10;
  }
  if (n.fatG < 40) {
    r.endocrine = 5;
  }
  if (n.waterL < 1.5) {
    r.renal = 10;
    r.hematologic = 5;
  }
  if (n.saltIntake === 'high') {
    r.cardio = (r.cardio || 0) + 8;
    r.renal = (r.renal || 0) + 5;
  }
  if (n.fiberG < 20) {
    r.cardio = (r.cardio || 0) + 3;
  }
  if (n.omega3) {
    r.cardio = Math.max(0, (r.cardio || 0) - 5);
  }
  return r;
}

// ─── Block 12: Medical Contraindications ───
function rContraind(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const c = s.contraindications;
  if (c.hasCVD) r.cardio = 20;
  if (c.hasThrombophilia) r.hematologic = 25;
  if (c.hasDiabetes) {
    r.cardio = 10;
    r.renal = 10;
  }
  if (c.hasLiverDisease) r.hepatic = 20;
  if (c.hasKidneyDisease) r.renal = 20;
  if (c.hasEpilepsy) r.neuro = 15;
  if (c.hasMentalIllness) r.neuro = (r.neuro || 0) + 10;
  if (c.hasGI) {
    r.musculoskeletal = 5;
    r.hepatic = (r.hepatic || 0) + 5;
  }
  return r;
}

// ─── Epicrisis ───
function rEpicrisis(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const e = s.epicrisis;
  if (e.pastGyno) r.reproductive = 15;
  if (e.pastLibidoDrop) r.reproductive = (r.reproductive || 0) + 10;
  if (e.pastHctSpike) r.hematologic = 15;
  if (e.pastLiverIssues) r.hepatic = 15;
  if (e.pastKidneyIssues) r.renal = 15;
  return r;
}

// ─── Toxic Load ───
function rToxic(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const t = s.toxicLoad;
  if (t.hazardousWork) {
    r.hepatic = 5;
    r.renal = 5;
    r.hematologic = 5;
  }
  if (t.regularNSAIDs) {
    r.hepatic = 10;
    r.renal = 10;
  }
  if (t.otherHeavyDrugs) {
    r.hepatic = 15;
    r.renal = 10;
  }
  if (t.bowelFrequency === 'constipation') {
    r.hepatic = 5;
  }
  return r;
}

// ─── Dental / Mineral ───
function rDental(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const d = s.dental;
  if (d.bleedingGums) r.hematologic = 8;
  if (d.looseTeeth) r.musculoskeletal = 10;
  if (d.nightGrinding) r.neuro = (r.neuro || 0) + 5;
  if (d.boneFractures) r.musculoskeletal = (r.musculoskeletal || 0) + 10;
  if (d.cramps) r.neuro = (r.neuro || 0) + 5;
  return r;
}

// ─── Genetics ───
function rGenetics(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const g = s.genetics;
  if (g.cyp19a1 === 'high') {
    r.endocrine = 10;
    r.reproductive = 5;
  }
  if (g.srd5a2 === 'hypersensitive') {
    r.reproductive = 10;
  }
  if (g.arSensitivity === 'high') {
    r.endocrine = 10;
    r.cardio = 5;
    r.hematologic = 5;
  }
  if (g.mthfr === 'c677t') {
    r.neuro = 5;
    r.cardio = (r.cardio || 0) + 5;
    r.hematologic = (r.hematologic || 0) + 5;
  }
  return r;
}

// ─── GI ───
function rGI(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const g = s.gi;
  if (g.bloating || g.heartburn || g.diarrhea || g.constipation) {
    r.hepatic = (r.hepatic || 0) + 5;
    r.neuro = (r.neuro || 0) + 3;
  }
  if (g.diagnosedIBS) {
    r.hepatic = (r.hepatic || 0) + 5;
    r.musculoskeletal = 5;
  }
  return r;
}

// ─── Psych ───
function rPsych(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const p = s.psych;
  let neuroAdd = p.fearOfLoss * 3 + p.mirrorObsession * 3 + p.apathyOffCycle * 3;
  r.neuro = clamp(neuroAdd);
  return r;
}

// ─── Injection ───
function rInjection(s: CalculatorState): Partial<Record<RiskSystemId, number>> {
  const r: Record<string, number> = {};
  const inj = s.injection;
  const hasProblem = Object.values(inj).some((v) => v !== '' && v !== 'ok');
  if (hasProblem) r.musculoskeletal = 10;
  return r;
}

// ─── Calculates risk from ALL blocks ───
export function calcAllRisks(state: CalculatorState): Record<RiskSystemId, number> {
  const fns = [
    rProfile,
    rNeuro,
    rPharma,
    rGoals,
    rHepatic,
    rRenal,
    rCardio,
    rODA,
    rNutrition,
    rContraind,
    rEpicrisis,
    rToxic,
    rDental,
    rGenetics,
    rGI,
    rPsych,
    rInjection,
  ];
  const scores: Record<string, number> = {
    cardio: 0,
    hepatic: 0,
    renal: 0,
    neuro: 0,
    endocrine: 0,
    hematologic: 0,
    reproductive: 0,
    musculoskeletal: 0,
  };
  for (const fn of fns) {
    const part = fn(state);
    for (const [k, v] of Object.entries(part)) {
      if (v !== undefined) scores[k] = (scores[k] || 0) + v;
    }
  }
  for (const k of Object.keys(scores)) scores[k] = clamp(scores[k]);
  return scores as Record<RiskSystemId, number>;
}

export function toSystemRisks(scores: Record<RiskSystemId, number>, result: CalculatorResult): SystemRisk[] {
  return (Object.keys(SYS_META) as RiskSystemId[]).map((id) => {
    const raw = scores[id];
    const mechs: MechanismDetail[] = MECH_NAMES[id].slice(0, 7).map((name, i) => {
      const contribution = raw > 0 ? clamp(Math.round((raw / 7) * (i + 1))) : 0;
      return { id: i + 1, name, contribution, active: contribution > 10, triggers: [] };
    });
    const protection = 0.3 + result.synergyIdsUsed.length * 0.02;
    const afterSupport = Math.max(0, raw - Math.round(raw * Math.min(protection, 0.7)));
    return { id, label: SYS_META[id].label, icon: SYS_META[id].icon, rawScore: raw, afterSupport, mechanisms: mechs };
  });
}

function selectSynergyGroups(state: CalculatorState): SynergyId[] {
  const sel: SynergyId[] = [];
  const scores = calcAllRisks(state);
  const s = scores;
  const cw = state.courseWeek ?? 1;
  const isLatePhase = cw > 6;
  const isMidPhase = cw > 3 && cw <= 6;
  const threshold = isLatePhase ? 15 : isMidPhase ? 18 : 20;
  const midThreshold = threshold + (isLatePhase ? 10 : 15);
  if (s.hepatic >= threshold) {
    sel.push('HEPATIC_GSH');
    if (s.hepatic >= midThreshold) sel.push('HEPATIC_BILE');
  }
  if (s.hepatic >= threshold + 10) sel.push('LIVER_DETOX');
  if (s.cardio >= threshold) {
    sel.push('CARDIO_LIPID');
    if (s.cardio >= midThreshold) sel.push('CARDIO_ANTIAGG');
  }
  if (s.cardio >= threshold + 5) sel.push('CARDIO_BP');
  if (s.renal >= threshold) sel.push('RENAL_PROTECT');
  if (s.neuro >= threshold) {
    sel.push('NEURO_DOPAMINE');
    if (s.neuro >= midThreshold) sel.push('NEURO_GABA');
  }
  if (s.endocrine >= threshold || state.pharma.phase === 'pct') sel.push('ENDOCRINE');
  if (s.reproductive >= threshold) sel.push('ENDOCRINE');
  if (s.musculoskeletal >= threshold) sel.push('BONE_JOINT');
  if (s.hematologic >= threshold) sel.push('CARDIO_ANTIAGG');
  const pl = state.powerLevel;
  if (isLatePhase) {
    if (!sel.includes('ANTIOXIDANT')) sel.push('ANTIOXIDANT');
    if (!sel.includes('IMMUNE')) sel.push('IMMUNE');
    if (!sel.includes('OMEGA3') && s.cardio >= 10) sel.push('OMEGA3');
    if (!sel.includes('MAGNESIUM')) sel.push('MAGNESIUM');
  }
  if (pl === 'max' || pl === 'boost' || isLatePhase) {
    if (!sel.includes('ANTIOXIDANT')) sel.push('ANTIOXIDANT');
    if (!sel.includes('IMMUNE')) sel.push('IMMUNE');
    if (!sel.includes('METHYLATION') && s.neuro >= 10) sel.push('METHYLATION');
    if (!sel.includes('MAGNESIUM')) sel.push('MAGNESIUM');
    if (!sel.includes('ZINC')) sel.push('ZINC');
    if (!sel.includes('OMEGA3') && s.cardio >= 10) sel.push('OMEGA3');
  }
  if (pl === 'boost' || (isLatePhase && pl !== 'basic')) {
    if (!sel.includes('NEURO_SEROTONIN') && s.neuro >= 15) sel.push('NEURO_SEROTONIN');
    if (!sel.includes('CARDIO_BP')) sel.push('CARDIO_BP');
    if (!sel.includes('VITAMIN_D')) sel.push('VITAMIN_D');
    if (!sel.includes('VITAMIN_B')) sel.push('VITAMIN_B');
  }
  const dedup: [SynergyId, SynergyId][] = [
    ['LIVER_DETOX', 'HEPATIC_GSH'],
    ['ANTIOXIDANT', 'HEPATIC_GSH'],
    ['CARDIO_ANTIAGG', 'CARDIO_LIPID'],
  ];
  for (const [sub, parent] of dedup) {
    const idx = sel.indexOf(sub);
    if (idx >= 0 && sel.includes(parent)) sel.splice(idx, 1);
  }
  return [...new Set(sel)];
}

function getSubstancesFromSynergies(synergies: SynergyId[], powerLevel: PowerLevel, blacklist: string[]): string[] {
  const all = new Set<string>();
  for (const sid of synergies) {
    for (const sub of SYNERGY_ID_SUBSTANCES[sid]) all.add(sub);
  }
  // Critical bypass: telmisartan/nebivolol всегда оставляются при гипертензии 2 ст. (critical),
  // даже при basic/mid уровне — иначе пользователь не получит НИЧЕГО для АД >160/100
  if (powerLevel === 'basic') {
    for (const e of [
      'telmisartan',
      'nebivolol',
      'l_dopa',
      'gaba',
      'bile_acids',
      'artichoke',
      'bergamot',
      'red_yeast',
      'probiotics',
    ]) {
      // telmisartan/nebivolol удаляются только если нет критической гипертензии
      // (вызов getSubstancesFromSynergies не имеет доступа к state, поэтому оставляем их —
      // движок в engine.ts сам решит через scoresPre/sysCoverageCount)
      if (e === 'telmisartan' || e === 'nebivolol') continue;
      all.delete(e);
    }
  }
  if (powerLevel === 'mid') {
    // telmisartan/nebivolol оставляются при mid (не удаляются)
  }
  for (const b of blacklist) all.delete(b);
  return [...all];
}

export function applyTitration(
  substances: string[],
  state: CalculatorState,
  /** Сюда вернутся дозы ДО UL-капа — нужны для честных UL-предупреждений. */
  rawDosesOut?: Record<string, number>,
  /** Множители лаб-ступеней: доза приёма должна совпадать с карточкой плана. */
  titrationFactors?: Map<string, number>,
): Record<string, number> {
  const d: Record<string, number> = {};
  const c = state.cardio;
  const p = state.pharma;
  const cw = state.courseWeek ?? 1;
  const bw = state.profile?.weight || 80;
  // Week scaling: early = 0.5x, mid = 0.75x, late = 1.0x
  const weekScale = cw <= 2 ? 0.5 : cw <= 4 ? 0.75 : cw <= 6 ? 0.9 : 1.0;
  if (substances.includes('telmisartan')) {
    const baseDose = c.bpStage === 'hypertension2' ? 80 : c.bpStage === 'hypertension1' ? 40 : 40;
    const scale = c.bpStage === 'hypertension2' ? Math.max(0.75, weekScale) : weekScale;
    d.telmisartan = Math.min(80, Math.round((baseDose * scale) / 10) * 10);
  }
  if (substances.includes('nebivolol')) {
    const baseDose = c.heartRate > 95 ? 7.5 : c.heartRate > 85 ? 5 : 2.5;
    const scale = c.heartRate > 85 ? Math.max(0.75, weekScale) : weekScale;
    d.nebivolol = Math.round(baseDose * scale * 2) / 2;
  }
  if (p.hasAI && substances.includes('anastrozole')) {
    const lv = labValuesForEngine(currentLabSlice(state.labs), state.profile?.sex, state.profile?.age);
    const e2Pg = lv['ESTRADIOL'] ?? lv['E2'];
    const baseDose = e2Pg !== undefined && e2Pg > 80 ? 1.0 : e2Pg !== undefined && e2Pg > 60 ? 0.5 : 0.25;
    d.anastrozole = Math.min(1.0, Math.round(baseDose * Math.max(0.75, weekScale) * 4) / 4);
  }
  if (p.hasCaber && substances.includes('cabergoline')) {
    const lv = labValuesForEngine(currentLabSlice(state.labs), state.profile?.sex, state.profile?.age);
    const prl = lv['PRL'] ?? lv['PROLACTIN'];
    d.cabergoline = typeof prl === 'number' && prl > 40 ? 0.5 : 0.25;
  }
  // ── Дозы нутриентов: ОДНА модель с карточкой плана ──
  // Здесь жила вторая модель (`normalizeDoseByWeight(200, bw)` с ^0.75), а карточка
  // считала вес-дозу линейно (магний 2.5 мг/кг, цинк 0.5 мг/кг). При 140 кг это
  // давало 350 мг в карточке и 293 мг в приёме — два числа для одной дозы.
  // Теперь обе стороны берут `resolvePlanDose` (WEIGHT_BASED_DOSING + потолки UL),
  // а `applyTitration` только переводит натуральную единицу в единицу реестра
  // (витамин D: МЕ → мкг) и накладывает UL-кап ниже.
  for (const id of PLAN_DOSED_NUTRIENTS) {
    if (!substances.includes(id)) continue;
    const natural = resolvePlanDose(id, bw);
    if (!(natural > 0)) continue;
    const c = canonId(id);
    d[id] = c === 'vitamin_d3' || c === 'vitamin_d' ? vitaminDMcgFromIu(natural) : natural;
  }
  // NAC / TUDCA: наращивание от дозы ПЛАНА, а не отдельные абсолютные числа
  // (иначе расписание уезжало выше карточки: план 1200, приём 1800).
  if (substances.includes('nac')) {
    const target = resolvePlanDose('nac', bw);
    d.nac = cw <= 2 ? Math.round((target * 2) / 3) : target;
  }
  if (substances.includes('tudca')) {
    const target = resolvePlanDose('tudca', bw);
    d.tudca = cw <= 2 ? Math.round(target / 2) : target;
  }
  // Лаб-титрация: множитель ступени (например, TUDCA ×2 по ALT) применяется к
  // дозе приёма здесь и только здесь. До этого он жил в тексте причины, а
  // карточка показывала базовую дозу — два числа для одного назначения.
  if (titrationFactors) {
    for (const id of Object.keys(d)) {
      d[id] = planDoseWithTitration(d[id], titrationFactorOf(titrationFactors, id));
    }
  }
  // UL-cap: гарантия, что нормализация по весу не превысит верхний допустимый уровень (NUTRIENT_UL).
  // Единицы доз в `d` совпадают с единицами NUTRIENT_UL (мг для макро, мкг для микродоз).
  // ВАЖНО: сырые (до капа) значения сохраняем, иначе `checkUpperLimits` их уже
  // никогда не увидит — превышение обрезано, предупреждений нет (P1 аудита).
  if (rawDosesOut) {
    for (const id of Object.keys(d)) rawDosesOut[id] = d[id];
  }
  for (const id of Object.keys(d)) {
    const ul = NUTRIENT_UL[id] ?? NUTRIENT_UL[canonId(id)];
    if (ul !== undefined && d[id] > ul) d[id] = ul;
  }
  return d;
}

export const SUB_NAMES: Record<string, string> = {
  nac: 'NAC',
  alpha_lipoic: 'Альфа-липоевая к-та',
  tudca: 'TUDCA',
  milk_thistle: 'Силимарин',
  omega3: 'Омега-3',
  coq10: 'CoQ10',
  bergamot: 'Бергамот',
  red_yeast: 'Красный рис',
  telmisartan: 'Телмисартан',
  nebivolol: 'Небиволол',
  magnesium: 'Магний',
  aspirin: 'Аспирин',
  nattokinase: 'Наттокиназа',
  bromelain: 'Бромелайн',
  astragalus: 'Астрагал',
  celery_extract: 'Сельдерей',
  potassium: 'Калий',
  tyrosine: 'L-Тирозин',
  l_dopa: 'L-ДОФА',
  vitamin_b6: 'B6',
  glycine: 'Глицин',
  theanine: 'L-Теанин',
  gaba: 'GABA',
  x5htp: '5-HTP',
  vitamin_c: 'Витамин C',
  zinc: 'Цинк',
  vitamin_d3: 'D3',
  probiotics: 'Пробиотики',
  vitamin_e: 'Витамин E',
  glutathione: 'Глутатион',
  betaine: 'TMG',
  folate: '5-МТГФ',
  vitamin_b12: 'B12',
  calcium: 'Кальций',
  boron: 'Бор',
  vitamin_k2: 'K2',
  ashwagandha: 'Ашваганда',
  selenium: 'Селен',
  artichoke: 'Артишок',
  bile_acids: 'Жёлчные к-ты',
  berberine: 'Берберин',
  anastrozole: 'Анастрозол',
  cabergoline: 'Каберголин',
  hcg: 'ХГЧ',
  tamoxifen: 'Тамоксифен',
  curcumin: 'Куркумин',
  piperine: 'Пиперин',
  reishi: 'Рейши',
  maitake: 'Майтаке',
  shilajit: 'Шиладжит',
  chaga: 'Чага',
  cordyceps: 'Кордицепс',
  lions_mane: 'Ежовик',
  saw_palmetto: 'Пальма сереноа',
  pygeum: 'Слива африканская',
  taurine: 'Таурин',
  inositol: 'Инозитол',
  nac_acetyl: 'N-ацетилтаурин',
  dhea: 'DHEA',
  pregnenolone: 'Прегненолон',
  collagen: 'Коллаген',
  glucosamine: 'Глюкозамин',
  msm: 'МСМ',
  boswellia: 'Босвеллия',
  chondroitin_sulfate: 'Хондроитин',
  hyaluronic_acid: 'Гиалуроновая к-та',
  bpc157: 'BPC-157',
  tb500: 'TB-500',
  melatonin: 'Мелатонин',
  '5htp': '5-HTP',
  stjohns_wort: 'Зверобой',
  grape_seed: 'Экстракт косточек винограда',
  pine_bark: 'Экстракт коры сосны',
  DIM: 'DIM',
  indole_3_carbinol: 'I3C',
  calcium_d_glucarate: 'Кальция D-глюкарат',
  selenium_yeast: 'Селен (дрожжи)',
  methylfolate: '5-МТГФ',
  niacin: 'Ниацин',
  pantethine: 'Пантетин',
  red_yeast_rice: 'Красный дрожжевой рис',
  celadrin: 'Целадрин',
  emu_oil: 'Эму масло',
  cissus: 'Циссус',
  l_citrulline: 'L-Цитруллин',
  beet_root: 'Свёкла',
  tadalafil: 'Тадалафил',
  agmatine: 'Агматин',
  pycnogenol: 'Пикногенол',
  astaxanthin: 'Астаксантин',
  hesperidin: 'Гесперидин',
  dandelion: 'Одуванчик',
  serrapeptase: 'Серрапептаза',
  garlic: 'Чеснок',
  metformin: 'Метформин',
  chromium: 'Хром',
};

export function generateSchedule(
  substances: string[],
  synergyIds: SynergyId[],
  doses: Record<string, number>,
  state: CalculatorState,
  /** Дозы плана в натуральной единице — приоритетнее локального `defs`. */
  planDoses?: Record<string, number>,
): ScheduleItem[] {
  const schedule: ScheduleItem[] = [];
  const used = new Set<string>();
  const morningGroup = [
    'vitamin_c',
    'vitamin_d3',
    'vitamin_e',
    'coq10',
    'alpha_lipoic',
    'selenium',
    'boron',
    'zinc',
    'telmisartan',
    'nebivolol',
    'ashwagandha',
    'calcium',
    'vitamin_k2',
    'probiotics',
    'anastrozole',
    'cabergoline',
    'hcg',
    'curcumin',
    'dhea',
    'pregnenolone',
    'collagen',
    'l_citrulline',
    'DIM',
    'saw_palmetto',
    'tyrosine',
    'tadalafil',
    'pycnogenol',
    'astaxanthin',
    'agmatine',
    'chromium',
    'serrapeptase',
    'garlic',
    'dandelion',
  ];
  const afternoonGroup = [
    'berberine',
    'bromelain',
    'nattokinase',
    'betaine',
    'folate',
    'vitamin_b12',
    'magnesium',
    'potassium',
    'artichoke',
    'bile_acids',
    'omega3',
    'glucosamine',
    'msm',
    'boswellia',
    'chondroitin_sulfate',
    'taurine',
    'inositol',
    'piperine',
    'reishi',
    'maitake',
    'shilajit',
    'chaga',
    'cordyceps',
    'lions_mane',
    'hesperidin',
    'metformin',
  ];
  const eveningGroup = [
    'nac',
    'tudca',
    'milk_thistle',
    'glycine',
    'theanine',
    'gaba',
    'x5htp',
    'vitamin_b6',
    'astragalus',
    'celery_extract',
    'glutathione',
    'bergamot',
    'red_yeast',
    'aspirin',
    'tamoxifen',
    '5htp',
    'hyaluronic_acid',
    'bpc157',
    'tb500',
    'melatonin',
  ];
  const timeOf = (id: string): TimeBlock =>
    morningGroup.includes(id) ? 'morning' : afternoonGroup.includes(id) ? 'afternoon' : 'evening';
  const bw = state.profile?.weight || 80;

  const doseStr = (id: string): string => {
    if (doses[id]) {
      // Единая таблица единиц: мкг/МЕ/Ед/ФЕ/мг — вместо локальных списков,
      // из-за которых селен в мкг подписывался как «мг» (1000× ошибка).
      return formatDose(id, doses[id]);
    }
    const planDose = planDoses?.[id];
    if (planDose !== undefined && planDose > 0) {
      // Доза карточки плана (натуральная единица) — расписание не должно
      // расходиться с ней («100 мг» в списке приёма против «200 мг» в карточке).
      return formatDefaultDose(id, planDose);
    }
    const defs: Record<string, string> = {
      nac: '1200 мг',
      alpha_lipoic: '300 мг',
      tudca: '500 мг',
      milk_thistle: '280 мг',
      omega3: '2000 мг',
      coq10: '100 мг',
      magnesium: '200 мг',
      telmisartan: '40 мг',
      // Наттокиназа дозируется в мг (100 мг ≈ 2000 ФЕ) — единица «мг», не «ФЕ».
      nebivolol: '5 мг',
      aspirin: '100 мг',
      nattokinase: '100 мг',
      bromelain: '500 мг',
      astragalus: '500 мг',
      celery_extract: '500 мг',
      potassium: '200 мг',
      tyrosine: '500 мг',
      l_dopa: '250 мг',
      vitamin_b6: '25 мг',
      glycine: '2000 мг',
      theanine: '100 мг',
      gaba: '500 мг',
      x5htp: '50 мг',
      vitamin_c: '500 мг',
      zinc: '15 мг',
      vitamin_d3: '2000 МЕ',
      probiotics: '1 капс',
      vitamin_e: '200 мг',
      glutathione: '100 мг',
      betaine: '1000 мг',
      folate: '200 мкг',
      vitamin_b12: '500 мкг',
      calcium: '250 мг',
      boron: '2 мг',
      vitamin_k2: '100 мкг',
      ashwagandha: '300 мг',
      selenium: '50 мкг',
      artichoke: '250 мг',
      bile_acids: '250 мг',
      bergamot: '500 мг',
      red_yeast: '600 мг',
      berberine: '500 мг',
      anastrozole: '0.5 мг',
      cabergoline: '0.25 мг',
      hcg: '500 МЕ',
      tamoxifen: '10 мг',
      curcumin: '500 мг',
      piperine: '5 мг',
      reishi: '500 мг',
      maitake: '500 мг',
      shilajit: '250 мг',
      chaga: '500 мг',
      cordyceps: '500 мг',
      lions_mane: '500 мг',
      saw_palmetto: '320 мг',
      taurine: '1000 мг',
      inositol: '1000 мг',
      dhea: '25 мг',
      pregnenolone: '50 мг',
      collagen: '5000 мг',
      glucosamine: '1500 мг',
      msm: '1000 мг',
      boswellia: '300 мг',
      chondroitin_sulfate: '1200 мг',
      hyaluronic_acid: '200 мг',
      bpc157: '250 мкг',
      tb500: '5 мг',
      melatonin: '3 мг',
      '5htp': '100 мг',
      DIM: '100 мг',
      l_citrulline: '3000 мг',
      tadalafil: '5 мг',
      agmatine: '1000 мг',
      pycnogenol: '150 мг',
      astaxanthin: '4 мг',
      hesperidin: '500 мг',
      dandelion: '500 мг',
      serrapeptase: '10 мг',
      garlic: '1200 мг',
      metformin: '500 мг',
      chromium: '200 мкг',
    };
    return defs[id] || 'по инструкции';
  };

  /** Контекст приёма пищи для вещества. */
  const mealCtxFor = (id: string): string => {
    const rule = MEAL_CONTEXT_RULES.find((r) => r.substanceId === id);
    if (!rule) return 'С едой';
    if (rule.emptyStomach) return 'Натощак (за 30-60 мин до еды)';
    if (rule.requireFat) return 'С пищей, содержащей жиры (для усвоения)';
    if (rule.requireWithFood) return 'С едой';
    return 'С едой';
  };

  /** Half-life-aware инструкция. */
  const hlInst = (id: string): string => {
    const mult = halfLifeMultiplicity(id);
    if (mult >= 3) return `Разделить на 3-4 приёма (t½ < 2ч). ${mealCtxFor(id)}`;
    if (mult === 2) return `Разделить на 2 приёма (t½ 2-6ч). ${mealCtxFor(id)}`;
    return mealCtxFor(id);
  };

  for (const sub of substances) {
    if (used.has(sub)) continue;
    used.add(sub);
    const block = timeOf(sub);
    const catEntry = SUPPORT_CATALOG_DATA[sub] || SUPPORT_CATALOG_DATA[sub.toUpperCase()];
    const name = SUB_NAMES[sub] || catEntry?.nameRu || catEntry?.name || sub;
    // Bioavailability-adjusted dose display
    const { formInfo } = adjustForBioavailability(sub, doses[sub] || 0);
    schedule.push({
      substanceId: sub,
      name,
      dose: doseStr(sub),
      timeBlock: block,
      instructions: hlInst(sub) + (formInfo ? `. ${formInfo}` : ''),
      synergyGroup: synergyIds.find((sid) => SYNERGY_ID_SUBSTANCES[sid]?.includes(sub)),
    });
  }
  const order: Record<TimeBlock, number> = { morning: 0, afternoon: 1, evening: 2 };
  schedule.sort((a, b) => order[a.timeBlock] - order[b.timeBlock] || a.name.localeCompare(b.name));
  return schedule;
}

export function getBlacklist(state: CalculatorState): string[] {
  return state.journal.negative.map((n) => n.substanceId);
}

/**
 * Динамика анализов: до курса → середина курса → после ПКТ.
 *
 * Проход 137. Раньше здесь было три дефекта одного класса — «сравниваем то, что
 * не сравнивается»:
 *  - маркеры искались только в четырёх панелях (`panelSex`, `panelBiochem`,
 *    `panelHematology`, `panelThyroid`), поэтому липиды, железо, витамины, коагуляция
 *    и моча в динамику не попадали вовсе;
 *  - значения брались сырыми строками: `Number('>1000')` = NaN, `Number('5,4')` = NaN,
 *    а разные единицы одного анализа (тестостерон нмоль/л и нг/дл) сравнивались
 *    напрямую (550 против 20 — «рост», хотя это одно и то же);
 *  - тренд решался по абсолютной разнице (`|Δ| > 20`), то есть порог 20 был
 *    бессмысленным для любых единиц, а рост любого маркера назывался «ухудшением» —
 *    даже рост тестостерона, витамина D, ферритина, где хуже как раз снижение.
 *
 * Теперь число читает тот же `readLabValue` (единица бланка главнее), имя — та же
 * таблица `labMarkerCanon`, а направление «хуже/лучше» — из шкалы ступеней
 * (`getLabEntry(...).direction`), то есть из единственного источника порогов.
 * Если шкалы у маркера нет, динамика честно называется «изменился» (`changed`), а
 * не «ухудшение»; при первом значении 0 процент не вычисляется — тогда изменение
 * тоже не эскалируется до критического.
 *
 * Проход 139: имя берётся с панелью (у мочи свои каноны), и строка несёт панель —
 * иначе глюкоза мочи и глюкоза крови были одной строкой динамики.
 *
 * Проход 156: граница бланка — часть записи. «>1000 → 2000» больше не «ухудшение»:
 * прошлое значение неизвестно (может быть 5000), поэтому сторона берётся из
 * `boundsOrder` (пересекаются ли интервалы), а разность и «критическое» — только
 * у двух точных чисел (`boundsComparable`). Не доказано — `unproven`, а не «стабильно».
 */
export function calcLabDeltas(state: CalculatorState): LabDelta[] {
  const slices = [state.labs.preCourse, state.labs.midCourse, state.labs.postPCT];
  const sex: 'male' | 'female' = state.profile?.sex === 'female' ? 'female' : 'male';

  interface Row {
    label: string;
    panel: string;
    canon: string;
    num: (number | undefined)[];
    /** Знак границы бланка («>1000» → `'>'`) — часть записи, а не украшение. */
    bound: (LabBound | undefined)[];
  }
  const rows = new Map<string, Row>();

  slices.forEach((slice, i) => {
    if (!slice) return;
    for (const pk of LAB_PANEL_KEYS) {
      const panel = (slice as any)[pk] as Record<string, string> | undefined;
      if (!panel) continue;
      for (const [label, raw] of Object.entries(panel)) {
        if (raw === undefined || raw === null || raw === '') continue;
        // Проход 139: канон с панелью — иначе глюкоза мочи и глюкоза крови
        // становились одной строкой динамики.
        const canon = labMarkerCanon(label, pk);
        let row = rows.get(canon);
        if (!row) {
          row = {
            label,
            panel: pk,
            canon,
            num: [undefined, undefined, undefined],
            bound: [undefined, undefined, undefined],
          };
          rows.set(canon, row);
        }
        // Проход 156: число и знак — из одного чтения (`labFieldEntry`), как и в
        // ручном вводе. Свой разбор знака здесь читал «>1000» одним путём, а
        // расчёт другим, и они могли разойтись.
        const field = labFieldEntry(raw);
        row.bound[i] = field?.bound;
        row.num[i] =
          field === undefined ? undefined : readLabValue(label, field.value, slice.units?.[pk]?.[label], sex).value;
      }
    }
  });

  const res: LabDelta[] = [];
  for (const row of rows.values()) {
    // Если ни в одном бланке нет числа (человек написал «следы», «отр.»), строку не
    // показываем: «—→—» выглядит как данные, а данных нет.
    if (row.num.every((v) => v === undefined)) continue;
    const entry = getLabEntry(row.canon);
    const defined = row.num.map((v, i) => (v === undefined ? -1 : i)).filter((i) => i >= 0);
    let trend: LabDelta['trend'] = 'stable';

    if (defined.length >= 2) {
      const firstI = defined[0];
      const lastI = defined[defined.length - 1];
      const first = row.num[firstI]!;
      const last = row.num[lastI]!;
      const firstBound = row.bound[firstI];
      const lastBound = row.bound[lastI];
      // Проход 156: сторону изменения доказывают обе записи (`boundsOrder`), а
      // величину — только два точных числа (`boundsComparable`). «>1000 → 2000»
      // — не «+1000»: прошлое могло быть и 5000.
      const order = boundsOrder({ value: first, bound: firstBound }, { value: last, bound: lastBound });
      const dist = (v: number) =>
        v < entry!.normal[0] ? entry!.normal[0] - v : v > entry!.normal[1] ? v - entry!.normal[1] : 0;
      // Минимальное и максимальное расстояние до нормы, которое запись доказывает:
      // «>1000» при норме до 400 — не меньше 600, но может быть и сколько угодно.
      const minDist = (v: number, bound?: LabBound) => {
        if (!entry) return 0;
        if (bound === '>') return Math.max(0, v - entry.normal[1]);
        if (bound === '<') return Math.max(0, entry.normal[0] - v);
        return dist(v);
      };
      const maxDist = (v: number, bound?: LabBound) => {
        if (!entry) return 0;
        return bound ? Number.POSITIVE_INFINITY : dist(v);
      };

      if (boundsComparable(firstBound, lastBound)) {
        const bothNormal =
          !!entry &&
          first >= entry.normal[0] &&
          first <= entry.normal[1] &&
          last >= entry.normal[0] &&
          last <= entry.normal[1];

        if (!bothNormal) {
          const pct = first === 0 ? null : ((last - first) / Math.abs(first)) * 100;
          const dir = entry?.direction;
          let worse: boolean | null = null;
          if (dir === 'high') worse = last > first;
          else if (dir === 'low') worse = last < first;
          else if (dir === 'both' && entry) worse = dist(last) > dist(first);

          // При первом значении 0 процент не определён: изменение видно, но «критическим»
          // его не называем (это была бы выдуманная величина), максимум — ухудшение.
          const magnitude = pct === null ? (last === first ? 0 : 20) : Math.abs(pct);
          if (worse === null) trend = magnitude >= 20 ? 'changed' : 'stable';
          else if (worse) trend = magnitude >= 50 ? 'critical' : magnitude >= 20 ? 'worsening' : 'stable';
          else trend = magnitude >= 20 ? 'improving' : 'stable';
        }
      } else if (!entry) {
        // Шкалы нет — направление можно утверждать только как «изменился», и лишь
        // когда его доказывают сами записи. Иначе — «не доказано».
        trend = order ? 'changed' : 'unproven';
      } else {
        const dir = entry.direction;
        let worse: boolean | null = null;
        if (dir === 'high') worse = order === 'up' ? true : order === 'down' ? false : null;
        else if (dir === 'low') worse = order === 'down' ? true : order === 'up' ? false : null;
        else {
          // Весь интервал нынешней записи ближе к норме — улучшение доказано; весь
          // интервал прошлой ближе — ухудшение. Пересечение — доказательства нет.
          worse =
            maxDist(last, lastBound) < minDist(first, firstBound)
              ? false
              : minDist(last, lastBound) > maxDist(first, firstBound)
                ? true
                : null;
        }
        // Величина не доказана — «критическим» изменение не называем.
        if (worse === null) trend = order ? 'changed' : 'unproven';
        else trend = worse ? 'worsening' : 'improving';
      }
    }

    // В карточке показываем числа в каноне (в той же единице, что и стрелка), а знак
    // границы («>1000») сохраняем: выдать «≥» за точное значение нельзя.
    const shown = row.num.map((v, i) =>
      v === undefined ? undefined : labValueLabel(Math.round(v * 100) / 100, row.bound[i]),
    );

    res.push({
      marker: row.label,
      panel: row.panel,
      sliceValues: shown,
      unit: entry?.unit || undefined,
      trend,
    });
  }
  return res;
}

export function getContraindicationAlerts(state: CalculatorState): string[] {
  const alerts: string[] = [];
  const c = state.contraindications;
  if (c.hasCVD) alerts.push('⚠ ССЗ: избегать высоких доз стимуляторов, контролировать АД/ЧСС');
  if (c.hasThrombophilia) alerts.push('⚠ Тромбофилия: избегать высоких доз андрогенов, контролировать гематокрит');
  if (c.hasLiverDisease) alerts.push('⚠ Заболевания печени: минимизировать оральные ААС, поддержка гепатопротекторов');
  if (c.hasKidneyDisease) alerts.push('⚠ Заболевания почек: избегать НПВС, контролировать креатинин');
  if (c.allergies) alerts.push(`⚠ Аллергии: ${c.allergies}`);
  return alerts;
}

// ── TZ Risk Engine helpers ──
// Проход 206: своего разбора бланка здесь больше нет. Карту для движка риска и
// моста механизмов строит тот же читатель, что и всё остальное
// (`mapper-ctx.labValuesForEngine`): канон формы → мост написаний → производные
// (HOMA-IR, СКФ по креатинину, худший из СРБ/вчСРБ). Пока разбор был вторым,
// новый анализ (ЩФ, цистатин C, инсулин) доходил до модели риска только после
// правки во втором списке панелей — то есть мог молчать годами.
export function buildTzInput(state: CalculatorState, supportSubs: string[]): TzSpecInput | null {
  const drugs: DrugInput[] = [];
  const aasList = state.pharma.aas;
  const pharma: any = state.pharma;

  const classOf = (dbClass?: string): TzDrugClass => {
    switch (dbClass) {
      case 'gh':
        return 'gh';
      case 'insulin':
        return 'insulin';
      case 'thermo':
        return 'thermo';
      case 'thyroid':
        return 'thyroid';
      case 'glp1':
        return 'glp1';
      case 'sarm':
        return 'sarm';
      case 'pct':
        return 'pct';
      default:
        return 'aas';
    }
  };
  const addDrug = (
    drugName: string,
    dose: number,
    fallbackClass: TzDrugClass,
    startWeek?: number,
    endWeek?: number,
  ) => {
    if (!Number.isFinite(dose) || dose <= 0) return;
    const canon = resolvePedAlias(drugName);
    const existing = drugs.find((d) => resolvePedAlias(d.drugName) === canon);
    if (existing) {
      // Разбитый курс и дубли строк одного вещества склеиваются в одну запись, как в
      // `courseToTzDrugs`: доза — максимум (не занижаем риск), старт — min определённых,
      // конец — max определённых; открытый конец (`undefined`) поглощает явный.
      existing.dose = Math.max(existing.dose, dose);
      if (existing.startWeek == null) existing.startWeek = startWeek;
      else if (startWeek != null) existing.startWeek = Math.min(existing.startWeek, startWeek);
      if (existing.endWeek != null) {
        existing.endWeek = endWeek == null ? undefined : Math.max(existing.endWeek, endWeek);
      }
      return;
    }
    const dbEntry = DRUG_DB[canon];
    const form = dbEntry?.form === 'oral' ? ('oral' as const) : ('inject' as const);
    drugs.push({
      drugClass: classOf(dbEntry?.class) || fallbackClass,
      drugName: canon,
      dose,
      form,
      startWeek,
      endWeek,
    });
  };

  // 1. Всё, что пользователь ввёл в списке препаратов курса (включая GH/клен/T3,
  //    если они добавлены как отдельные позиции, а не только флажком).
  for (const a of aasList) {
    const rawId = String(a.id || '');
    const canon = resolvePedAlias(rawId);
    const dbEntry = DRUG_DB[canon];
    const isSarmId = /ostarine|mk2866|lgd|rad140|yk11|s23|s4|andarine|cardarine|gw501516|sr9009|ac262/i.test(rawId);
    const isMgfId = /mgf|peg_mgf|igf/i.test(rawId);
    const fallback: TzDrugClass = /clen/i.test(rawId)
      ? 'thermo'
      : /(^|_)t[34]($|_)|thyro|liothyro|levothyro/i.test(rawId)
        ? 'thyroid'
        : /hgh|somatrop|gh_|growth/i.test(rawId) || isMgfId
          ? 'gh'
          : /insulin|ins_/i.test(rawId)
            ? 'insulin'
            : isSarmId
              ? 'sarm'
              : dbEntry?.class
                ? classOf(dbEntry.class)
                : 'aas';
    addDrug(rawId, Number(a.doseMgWeek), fallback, a.startWeek, a.endWeek);
  }

  // 2. Флаги PED-карточки. Доза — РЕАЛЬНАЯ из попапа (ghIU/insulinIU/igfMcg/
  //    clenMcg/t3Mcg), а дефолт — только если пользователь её не задал.
  //    Раньше здесь был хардкод (cjc1295 300, igf1_lr3 100, ins_short 10), и
  //    препарат попадал в риск как «пептид», а не как GH/IGF/инсулин.
  if (pharma.hasGH) {
    addDrug('hgh', Number(pharma.ghIU) > 0 ? Number(pharma.ghIU) : 4, 'gh');
  }
  if (pharma.hasIGF || Number(pharma.igfMcg) > 0) {
    addDrug('igf1_lr3', Number(pharma.igfMcg) > 0 ? Number(pharma.igfMcg) : 100, 'gh');
  }
  if (pharma.hasInsulin) {
    addDrug('ins_short', Number(pharma.insulinIU) > 0 ? Number(pharma.insulinIU) : 10, 'insulin');
  }
  if (Number(pharma.clenMcg) > 0 || pharma.hasClen) {
    addDrug('clenbuterol', Number(pharma.clenMcg) > 0 ? Number(pharma.clenMcg) : 80, 'thermo');
  }
  if (Number(pharma.t3Mcg) > 0 || pharma.hasT3) {
    addDrug('t3', Number(pharma.t3Mcg) > 0 ? Number(pharma.t3Mcg) : 50, 'thyroid');
  }
  if (pharma.hasGLP1) {
    addDrug('semaglutide', Number(pharma.semaMg) > 0 ? Number(pharma.semaMg) : 1, 'glp1');
  }

  if (drugs.length === 0) return null;

  // Длительность = самый длинный препарат курса (не искусственные 12 недель).
  const allWeeks = aasList.map((a) => Number(a.weeks) || 0).filter((w) => w > 0);
  const duration = allWeeks.length > 0 ? Math.max(...allWeeks) : 12;
  const fp = currentLabSlice(state.labs);
  const labValues = labValuesForEngine(fp, state.profile?.sex, state.profile?.age);
  const firstDrug = drugs[0];
  // Genetics: канонические ключи TZ (+ необязательные comt/agtr1/nos3/esr1 из профиля)
  const g: any = state.genetics;
  const genetics = state.genetics
    ? {
        cyp19a1: g.cyp19a1,
        srd5a2: g.srd5a2,
        mthfr: g.mthfr,
        ar: g.arSensitivity,
        ...(g.comt ? { comt: g.comt } : {}),
        ...(g.agtr1 ? { agtr1: g.agtr1 } : {}),
        ...(g.nos3 ? { nos3: g.nos3 } : {}),
        ...(g.esr1 ? { esr1: g.esr1 } : {}),
      }
    : undefined;
  // Nutrition: канонические поля UnifiedSettings главнее легаси-полей; без них —
  // прежний легаси-фолбэк. Флаг `omega3: false` — явный отказ, без него и без
  // omega3G штраф +5% не начисляем (дефолт профиля 1.5, а не 0.5).
  const num = (v: unknown): number | undefined => {
    if (v === null || v === undefined) return undefined;
    if (typeof v === 'string' && v.trim() === '') return undefined;
    const x = Number(v);
    return Number.isFinite(x) ? x : undefined;
  };
  const n = state.nutrition as any;
  const weight = num(state.profile?.weight);
  const nutrition = n
    ? (() => {
        const proteinG = num(n.proteinG);
        const proteinLegacy = num(n.proteinGPerKg)
          ?? (proteinG !== undefined && weight && weight > 0 ? proteinG / weight : undefined);
        const sodiumMg = num(n.sodiumMg);
        const potassiumMg = num(n.potassiumMg);
        return {
          proteinPerKg: num(n.proteinPerKg) ?? proteinLegacy ?? 1.8,
          fiberG: num(n.fiberG) ?? 25,
          omega3G: num(n.omega3G) ?? (n.omega3 === false ? 0.5 : 1.5),
          sodiumG: num(n.sodiumG) ?? (sodiumMg !== undefined && sodiumMg > 0 ? sodiumMg / 1000 : 3.5),
          potassiumG: num(n.potassiumG) ?? (potassiumMg !== undefined && potassiumMg > 0 ? potassiumMg / 1000 : 3.0),
          waterL: num(n.waterL) ?? 2,
          calories: num(n.calories) ?? 2500,
        };
      })()
    : undefined;
  // Training: канон settings.training.* главнее легаси-полей профиля.
  const p: any = state.profile;
  const phaseMap: Record<string, PhaseKey> = {
    course: 'course',
    bridge: 'bridge',
    pct: 'pct',
    fertility: 'fertility',
    trt: 'trt',
    base: 'trt',
  };
  const phaseKey = phaseMap[state.pharma?.phase || 'course'] || 'course';
  const days = num(p?.daysPerWeek) ?? num(p?.workoutsPerWeek);
  const minutes = num(p?.minutesPerSession) ?? num(p?.avgWorkoutMinutes);
  const training = p
    ? {
        hasHIIT: (days ?? 3) >= 4,
        weeklyMinutes: (days ?? 3) * (minutes ?? 60),
        volumeTonnes: 8000,
        lissMinutesPerWeek: 60,
      }
    : undefined;
  return {
    drugClass: firstDrug.drugClass,
    drugName: firstDrug.drugName,
    dose: firstDrug.dose,
    duration,
    form: firstDrug.form,
    combinations: Math.max(1, drugs.length),
    // Проход 206: покрытие считает маркеры модели (`riskLabCoverage`), а не строки
    // бланка: мост синонимов (205) дал бы одному анализу два ключа, производные
    // (HOMA, СКФ) — балл за число, которого человек не вводил, а ЦЕА или
    // нейтрофилы — балл за анализ, которого модель не читает.
    labCoverage: riskLabCoverage(labValues),
    labValues,
    supportSubstances: supportSubs,
    drugs,
    genetics,
    nutrition,
    training,
    courseWeek: state.courseWeek,
    phaseDoseMultiplier: PHASE_PROTOCOL[phaseKey].doseTier,
    // Женский слой: пол ставим только для female — мужской вход байт-в-байт прежний.
    ...(state.profile?.sex === 'female' ? { sex: 'female' as const } : {}),
  };
}

// ════════════════════════════════════════════════════════════════════
//  ЕДИНЫЙ строитель TzSpecInput — используется и калькулятором поддержки,
//  и вкладкой «Риски» (механизм-модель), чтобы цифры были ИДЕНТИЧНЫ
//  до механизма. Модель рисков (органы/механизмы) не меняется —
//  меняется только влияние поддержки/образа жизни через одни и те же входы.
// ════════════════════════════════════════════════════════════════════
export interface TzInputCoreParams {
  drugs: DrugInput[];
  duration: number;
  labs: Record<string, number>;
  phaseKey?: PhaseKey;
  courseWeek?: number;
  genetics?: TzSpecInput['genetics'];
  nutrition?: TzSpecInput['nutrition'];
  training?: TzSpecInput['training'];
  /** Женский слой (опционально): female включает женские лабораторные пороги движка риска. */
  sex?: 'male' | 'female';
}

export function buildTzInputCore(params: TzInputCoreParams, supportSubs: string[]): TzSpecInput {
  const firstDrug = params.drugs[0];
  return {
    drugClass: firstDrug.drugClass,
    drugName: firstDrug.drugName,
    dose: firstDrug.dose,
    duration: params.duration,
    form: firstDrug.form,
    combinations: Math.max(1, params.drugs.length),
    // Проход 206: тот же счётчик, что и в `buildTzInput` (`riskLabCoverage`) —
    // второй формулы покрытия на приложение больше нет.
    labCoverage: riskLabCoverage(params.labs),
    labValues: params.labs,
    supportSubstances: supportSubs,
    drugs: params.drugs,
    genetics: params.genetics,
    nutrition: params.nutrition,
    training: params.training,
    courseWeek: params.courseWeek,
    phaseDoseMultiplier: params.phaseKey ? PHASE_PROTOCOL[params.phaseKey].doseTier : 1,
    // Женский слой: только для female — мужской вход байт-в-байт прежний.
    ...(params.sex === 'female' ? { sex: 'female' as const } : {}),
  };
}

// Проход 194: «плоский мир» (числа анализов в единицах расчёта) вынесен в
// `engines/lab-flat.ts` — его читают индексы здоровья и разбор, которым не нужен
// весь каталог поддержки. Здесь остались прежние импорты (`flatLabUnit`,
// `readFlatLabs`, `normalizeFlatLabs`), чтобы вызовы не менялись.
export { flatLabUnit, readFlatLabs, normalizeFlatLabs, type FlatLabsRead } from '../lab-flat';

export function tzToScores(
  tzResult: TzSpecResult,
  oldScores: Record<RiskSystemId, number>,
): Record<RiskSystemId, number> {
  const scores: Record<string, number> = {
    cardio: 0,
    hepatic: 0,
    renal: 0,
    neuro: 0,
    endocrine: 0,
    hematologic: 0,
    reproductive: 0,
    musculoskeletal: 0,
  };
  for (const organ of tzResult.organs) {
    const mappedId = organ.id === 'cns' ? 'neuro' : organ.id;
    scores[mappedId] = organ.rawPercent;
  }
  scores['endocrine'] = oldScores['endocrine'] || 0;
  scores['musculoskeletal'] = oldScores['musculoskeletal'] || 0;
  return scores as Record<RiskSystemId, number>;
}

export function toSystemRisksFromTz(
  tzResult: TzSpecResult,
  oldScores: Record<RiskSystemId, number>,
  synergyCount: number,
): SystemRisk[] {
  const tzMechMap = new Map<string, TzSpecMechanismResult[]>();
  const tzAfterMap = new Map<string, number>();
  for (const organ of tzResult.organs) {
    tzMechMap.set(organ.id, organ.mechanisms);
    tzAfterMap.set(organ.id, organ.afterPercent);
  }
  return (Object.keys(SYS_META) as RiskSystemId[]).map((id) => {
    const tzId = id === 'neuro' ? 'cns' : id;
    const tzMechs = tzMechMap.get(tzId) || [];
    const raw = oldScores[id] || 0;
    const afterSupport =
      tzAfterMap.get(tzId) ?? Math.max(0, raw - Math.round(raw * Math.min(0.7, 0.3 + synergyCount * 0.02)));
    const mechs: MechanismDetail[] =
      tzMechs.length > 0
        ? tzMechs.map((m, i) => ({
            id: i + 1,
            name: m.name,
            contribution: Math.round(m.raw),
            active: m.raw > 5,
            triggers: [],
            mechId: m.id,
            weight: m.weight,
            m_i: m.m_i,
            E_i: m.E_i,
            k_used: m.k_used,
            q_label: m.q_label,
          }))
        : MECH_NAMES[id].slice(0, 7).map((name, i) => ({
            id: i + 1,
            name,
            contribution: raw > 0 ? Math.round((raw / 7) * (i + 1)) : 0,
            active: false,
            triggers: [],
          }));
    return { id, label: SYS_META[id].label, icon: SYS_META[id].icon, rawScore: raw, afterSupport, mechanisms: mechs };
  });
}

// Константы SUB_ALIAS, canonId, TZ_AUTO_BLACKLIST, SAME_CLASS_GROUPS,
// ID_TO_CLASS, sameClassIds — перенесены в ./shared-constants.ts
// (разрыв circular dependency с recommendation-engine.ts).
// Ре-экспорт через `export { ... }` в шапке файла.
