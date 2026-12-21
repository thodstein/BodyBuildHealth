import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useCalcT } from '../support-calc-i18n';
import { SUPPORT_CATALOG_DATA, ALL_INTERACTIONS } from '../../../data/support-database';
import {
  ruAdjCount,
  ruCount,
  RU_ADJ_CRITICAL_M,
  RU_CONFLICTS,
  RU_DEPLETIONS,
  RU_MARKERS,
} from '../../../engines/ru-plural';
import { buildConflicts, buildCautions, buildSpecialInstructions } from '../../../engines/support-plan/display';
import { calcStackSynergyScore, suggestSynergyAdditions } from '../../../engines/support-plan/display';
import { SynergyEngine } from '../../../engines/synergy-score.engine';
import type { SubstanceEntry, MasterDB } from '../../../core/types';
import { INTERACTION_ENRICHMENT } from '../../../data/support-interaction-enrichment';
import { stackOverlap, stackScore as calcHubStackScore } from '../../../engines/support-hub-stack.engine';
import { checkDepletionCascade } from '../../../engines/support-plan/engine-helpers';
import { evidenceGradeExFor } from '../../../engines/support-hub-evidence.engine';
import { getMaxDose, getDosingRecord } from '../../../data/support-dosing';
import { IU_PER_MCG_VITAMIN_D } from '../../../data/dose-units';
import {
  stackLimitVerdicts,
  resolveNutrient,
  NUTRIENT_LIMITS_V2,
  type StackItem,
} from '../../../engines/support-limits';
import { isAASHonest } from '../../../engines/support-hub-aas.engine';
import { resolveHubLabEntries } from '../../../engines/support-hub/lab-tables';
import type { LabMon } from '../../../engines/support-hub/lab-monitor-db';
export { LAB_MONITOR_DB } from '../../../engines/support-hub/lab-monitor-db';
export type { LabMon };
import { HGB_THRESHOLDS, lftUlnText, labUlnText, FEMALE_HORMONE_BANDS } from '../../../engines/lab-norms.engine';
import { UCUM_MAP } from '../../../core/constants';

/* ──────────────── DEPLETION DB ──────────────── */
const DEPLETION_DB: Array<{
  depleter: string;
  depleted: string;
  mechanism: string;
  severity: string;
  recommendation: string;
}> = [
  {
    depleter: 'ZINC',
    depleted: 'COPPER',
    mechanism: 'Индукция металлотионеина → связывание Cu в энтероцитах → ↓ всасывания Cu',
    severity: 'HIGH',
    recommendation: 'Соотношение Zn:Cu = 10:1. При 50 мг Zn + 5 мг Cu. Контроль Cu в крови каждые 3 мес.',
  },
  {
    depleter: 'IRON',
    depleted: 'ZINC',
    mechanism: 'Конкуренция за DMT1-транспортёр в дуоденальных энтероцитах',
    severity: 'MEDIUM',
    recommendation: 'Интервал приёма ≥2 ч. Fe утром, Zn вечером.',
  },
  {
    depleter: 'ZINC',
    depleted: 'IRON',
    mechanism: 'Конкуренция за DMT1-транспортёр',
    severity: 'MEDIUM',
    recommendation: 'Интервал приёма ≥2 ч. Zn вечером, Fe утром.',
  },
  {
    depleter: 'CALCIUM',
    depleted: 'IRON',
    mechanism: 'Ca блокирует DMT1-транспортёр Fe → ↓ всасывания Fe на 40-60%',
    severity: 'MEDIUM',
    recommendation: 'Интервал ≥2 ч. Ca вечером, Fe утром.',
  },
  {
    depleter: 'CALCIUM',
    depleted: 'MAGNESIUM',
    mechanism: 'Конкуренция за TRPV6/TRPM6 каналы в толстом кишечнике',
    severity: 'LOW',
    recommendation: 'Ca <500 мг + Mg <300 мг вместе, или раздельно Ca утром/Mg вечером.',
  },
  {
    depleter: 'MAGNESIUM',
    depleted: 'CALCIUM',
    mechanism: 'Конкуренция за парацеллюлярный транспорт',
    severity: 'LOW',
    recommendation: 'Раздельный приём ≥1 ч.',
  },
  {
    depleter: 'METFORMIN',
    depleted: 'VITAMIN_B12',
    mechanism: 'Метформин ингибирует IF-B12 рецептор в подвздошной кишке → ↓ всасывания B12',
    severity: 'MEDIUM',
    recommendation: 'B12 500-1000 мкг/сут. Контроль B12 каждые 6 мес.',
  },
  {
    depleter: 'OMEGA3',
    depleted: 'VITAMIN_E',
    mechanism: 'Полиненасыщенные ЖК увеличивают потребность в вит.E для защиты от перекисного окисления',
    severity: 'LOW',
    recommendation: 'Добавить вит.E 100-200 МЕ/сут при Омега-3 >3 г/сут.',
  },
  {
    depleter: 'CAFFEINE',
    depleted: 'MAGNESIUM',
    mechanism: 'Кофеин ↑ экскрецию Mg через почки на 30-40%',
    severity: 'LOW',
    recommendation: 'Mg 200-400 мг/сут дополнительно при регулярном приёме кофеина.',
  },
  {
    depleter: 'CAFFEINE',
    depleted: 'POTASSIUM',
    mechanism: 'Кофеин ↑ экскрецию K+ через почки (диуретический эффект)',
    severity: 'LOW',
    recommendation: 'Контроль K+ при высоких дозах кофеина (>400 мг/сут).',
  },
  {
    depleter: 'ASHWAGANDHA',
    depleted: 'IODINE',
    mechanism: 'Ашваганда может ↓ конверсию T4→T3, ↑ потребность щитовидной железы',
    severity: 'LOW',
    recommendation: 'Контроль ТТГ/T4 при длительном приёме >3 мес.',
  },
  {
    depleter: 'BERBERINE',
    depleted: 'VITAMIN_B12',
    mechanism: 'Берберин ↓ перистальтику → ↓ время контакта B12 со слизистой',
    severity: 'LOW',
    recommendation: 'Контроль B12 при длительном (>6 мес) приёме берберина.',
  },
  {
    depleter: 'BETA_ALANINE',
    depleted: 'TAURINE',
    mechanism: 'Конкуренция за TauT-транспортёр в кишечнике',
    severity: 'LOW',
    recommendation: 'Интервал ≥2 ч между β-аланином и таурином.',
  },
  {
    depleter: 'CURCUMIN',
    depleted: 'IRON',
    mechanism: 'Хелация Fe³⁺ куркумином → ↓ всасывания негемового Fe',
    severity: 'MEDIUM',
    recommendation: 'Интервал ≥2 ч. При анемии — раздельный приём.',
  },
  {
    depleter: 'VITAMIN_D',
    depleted: 'MAGNESIUM',
    mechanism: 'Активация D (гидроксилирование) потребляет Mg → ↓ запасов Mg',
    severity: 'LOW',
    recommendation: 'D3:Mg = 1:100 (2000 МЕ D3 + 200 мг Mg).',
  },
  {
    depleter: 'VITAMIN_A',
    depleted: 'VITAMIN_D',
    mechanism: 'Конкуренция за RXR → ↓ VDR-опосредованной транскрипции',
    severity: 'MEDIUM',
    recommendation: 'A <3000 МЕ/сут. Соотношение A:D = 1:1.',
  },
  {
    depleter: 'PROBIOTICS',
    depleted: 'VITAMIN_K2',
    mechanism: 'Пробиотики (Bifidobacterium, Lactobacillus) синтезируют K2 → ↑ потребности',
    severity: 'LOW',
    recommendation: 'Добавить K2 (MK-7) 90-180 мкг/сут.',
  },
  {
    depleter: 'COLOSTRUM',
    depleted: 'CALCIUM',
    mechanism: 'Высокое содержание Ca в колоструме → конкуренция с Mg/Zn за всасывание',
    severity: 'LOW',
    recommendation: 'Интервал ≥1 ч с Mg/Zn.',
  },
  {
    depleter: 'CURCUMIN',
    depleted: 'IRON',
    mechanism: 'Хелация Fe³⁺ куркумином → ↓ всасывания негемового железа',
    severity: 'MEDIUM',
    recommendation: 'Интервал ≥2 ч. Куркумин с едой, Fe отдельно.',
  },
  {
    depleter: 'EGCG',
    depleted: 'FOLATE',
    mechanism: 'EGCG ингибирует DHFR → ↓ синтеза активного фолата',
    severity: 'MEDIUM',
    recommendation: 'EGCG >500 мг/сут → добавить 5-МТГФ 400 мкг. Интервал ≥2 ч.',
  },
  {
    depleter: 'GREEN_TEA_EGCG',
    depleted: 'IRON',
    mechanism: 'Танины EGCG связывают Fe³⁺ → ↓ всасывания на 60-70%',
    severity: 'HIGH',
    recommendation: 'Зелёный чай за 1 ч до или через 2 ч после еды с Fe.',
  },
  {
    depleter: 'OMEGA3',
    depleted: 'VITAMIN_E',
    mechanism: 'ПНЖК омега-3 ↑ потребность в вит.E для защиты от перекисного окисления',
    severity: 'LOW',
    recommendation: 'Вит.E 100-200 МЕ/сут при омега-3 >3 г/сут.',
  },
  {
    depleter: 'GARLIC',
    depleted: 'IODINE',
    mechanism: 'Чеснок ↓ захват йода щитовидной железой',
    severity: 'LOW',
    recommendation: 'Контроль ТТГ при длительном приёме чеснока >500 мг/сут.',
  },
  {
    depleter: 'CAFFEINE',
    depleted: 'VITAMIN_C',
    mechanism: 'Кофеин ↑ экскрецию C (осмотический диурез)',
    severity: 'LOW',
    recommendation: 'Интервал ≥1 ч между кофеином и вит.C.',
  },
  {
    depleter: 'CAFFEINE',
    depleted: 'B_VITAMINS',
    mechanism: 'Кофеин ↓ всасывание B1 и B6 в кишечнике',
    severity: 'LOW',
    recommendation: 'B-комплекс утром, кофеин через 30 мин.',
  },
  {
    depleter: 'GINSENG',
    depleted: 'POTASSIUM',
    mechanism: 'Женьшень ↑ калийурез через ↑ Na/K-АТФазы в почках',
    severity: 'LOW',
    recommendation: 'Контроль K+ при длительном приёме (>3 мес).',
  },
  {
    depleter: 'LICORICE',
    depleted: 'POTASSIUM',
    mechanism: 'Глицирризиновая кислота ↓ 11β-HSD2 → ↓ K+ (псевдоальдостеронизм)',
    severity: 'HIGH',
    recommendation: 'Солодка >3 г/сут → гипокалиемия. Контроль K+, STOP за 2 нед до соревнований.',
  },
  {
    depleter: 'ALPHA_LIPOIC',
    depleted: 'BIOTIN',
    mechanism: 'АЛЬК конкурирует с биотином за SMVT-транспортёр',
    severity: 'MEDIUM',
    recommendation: 'Интервал ≥2 ч. При дозе АЛЬК >600 мг → биотин 500 мкг.',
  },
  {
    depleter: 'NAC',
    depleted: 'COPPER',
    mechanism: 'NAC хелатирует Cu²⁺ → ↓ всасывания при дозе >1200 мг/сут',
    severity: 'LOW',
    recommendation: 'Интервал ≥2 ч. Длительно NAC >1200 мг → контроль Cu.',
  },
  {
    depleter: 'TUDCA',
    depleted: 'FAT_SOLUBLE_VITAMINS',
    mechanism: 'TUDCA ↑ объём желчи → ↓ абсорбции жирорастворимых витаминов',
    severity: 'LOW',
    recommendation: 'При TUDCA >1000 мг/сут → добавить K2+доп.D3.',
  },
  {
    depleter: 'PSYLLIUM',
    depleted: 'CALCIUM',
    mechanism: 'Клетчатка связывает Ca в кишечнике → ↓ всасывания',
    severity: 'MEDIUM',
    recommendation: 'Интервал ≥1 ч между клетчаткой и Ca/Mg/Zn.',
  },
  {
    depleter: 'BETAINE',
    depleted: 'B_VITAMINS',
    mechanism: 'Высокие дозы бетаина (TMG) ↑ потребность в B12+фолат для реметилирования Hcy',
    severity: 'LOW',
    recommendation: 'Бетаин + B12 + фолат + B6 — полный цикл метилирования.',
  },
  {
    depleter: 'RESVERATROL',
    depleted: 'IRON',
    mechanism: 'Ресвератрол хелатирует Fe²⁺ → ↓ всасывания',
    severity: 'LOW',
    recommendation: 'Интервал ≥2 ч. При анемии — не совмещать.',
  },
  {
    depleter: 'NARINGIN',
    depleted: 'IRON',
    mechanism: 'Грейпфрут ↓ всасывание Fe через ингибицию DMT1',
    severity: 'MEDIUM',
    recommendation: 'Не пить грейпфрутовый сок с едой, содержащей Fe.',
  },
  {
    depleter: 'CHITOSAN',
    depleted: 'CALCIUM',
    mechanism: 'Хитозан связывает Ca, Mg, Zn в кишечнике',
    severity: 'MEDIUM',
    recommendation: 'Интервал ≥3 ч. Хитозан вечером, минералы утром.',
  },
  {
    depleter: 'CHITOSAN',
    depleted: 'VITAMIN_E',
    mechanism: 'Хитозан ↓ всасывание жирорастворимых витаминов',
    severity: 'MEDIUM',
    recommendation: 'Вит.E в другое время дня.',
  },
];
// 26 сен 2026 (E0.1/E0.4): локальный UL_DB УДАЛЁН.
// Он был вторым источником правды по пределам (14 нутриентов, все значения — легаси
// IOM), и его значения расходились с каноническим реестром `support-limits`
// (B6 100 мг вместо EFSA 12, селен 400 вместо 255, бор 20, железо 45 как UL
// вместо SafeLevel). Единый источник — `src/engines/support-limits.ts`.

// Экспортируется для паспорта вещества (единый источник, без дублей таблицы).
/**
 * Проход 32: доза из базы веществ → ЕДИНИЦА РЕЕСТРА пределов.
 *
 * `doseRange` витамина D — МЕ (до 10000), витамина E — МЕ (до 400), селена —
 * мкг (200). Реестр для D держит МЕ, для E — мг α-токоферола, для Se — мкг.
 * Поэтому конвертируем только там, где единица базы ОТЛИЧАЕТСЯ от единицы
 * реестра: E 400 МЕ сравнивалось напрямую с UL 300 мг → ложное «превышение»
 * (реально ~268 мг α-токоферола).
 */
export function toRegistryAmount(id: string, value: number): number | undefined {
  if (!Number.isFinite(value) || value <= 0) return undefined;
  const unit = String(getDosingRecord(id)?.doseRange.unit || '').toLowerCase();
  const norm = resolveNutrient(id);
  if (!norm) return undefined; // не нутриент (hCG и т.п.) — в сумму по нутриентам не идёт
  const registryUnit = NUTRIENT_LIMITS_V2[norm]?.unit ?? unit;
  const toMg = (v: number) => Math.round(v * 100) / 100;
  if (unit === 'iu') {
    if (registryUnit === 'iu') return value; // витамин D: база и реестр в МЕ
    // 1 МЕ d-α-токоферола = 0.67 мг α-токоферола (1 мг = 1.49 МЕ).
    if (registryUnit === 'mg' && norm === 'vitamin_e') return toMg(value * 0.67);
    if (registryUnit === 'mcg') return toMg(value / IU_PER_MCG_VITAMIN_D);
    return undefined; // МЕ без нутриентной шкалы (hCG и т.п.) в сумму не идут
  }
  if (unit === 'mcg' && registryUnit === 'mg') return toMg(value / 1000);
  if (unit === 'mg' && registryUnit === 'mcg') return toMg(value * 1000);
  return value; // единицы совпадают
}


const SYSTEM_ORDER = ['hepatic', 'renal', 'cardio', 'hematologic', 'coagulation', 'metabolic', 'hormonal', 'mineral'];
const SYSTEM_LABELS: Record<string, string> = {
  hepatic: 'Печень',
  renal: 'Почки',
  cardio: 'ССС',
  hematologic: 'Кровь',
  coagulation: 'Гемостаз',
  metabolic: 'Метаболизм',
  hormonal: 'Гормоны',
  mineral: 'Минералы/Витамины',
};
const SYSTEM_ICONS: Record<string, string> = {
  hepatic: '\uD83C\uDF4E',
  renal: '\uD83D\uDCA7',
  cardio: '\u2764\uFE0F',
  hematologic: '\uD83D\uDD0C',
  coagulation: '\uD83E\uDE78',
  metabolic: '\u2697\uFE0F',
  hormonal: '\uD83C\uDF1F',
  mineral: '\uD83D\uDC8A',
};

/* ──────────────── HELPERS ──────────────── */
const ORGANS_H: Record<string, { label: string; systems: string[]; kw: string[] }> = {
  hepatic: {
    label: 'Печень',
    systems: ['hepatic'],
    kw: ['hepatotox', 'liver', 'печень', 'ALT', 'AST', 'ГГТ', 'трансаминазы', 'желчеотток'],
  },
  renal: {
    label: 'Почки',
    systems: ['renal'],
    kw: ['nephrotox', 'kidney', 'почк', 'creatinine', 'креатинин', 'мочев'],
  },
  cardio: {
    label: 'ССС',
    systems: ['cardio'],
    kw: ['cardiotox', 'blood pressure', 'heart', 'pressure', 'давление', 'ЧСС', 'тромб', 'аритм'],
  },
  cns: { label: 'ЦНС', systems: ['cns'], kw: ['neuro', 'nervous', 'мозг', 'голов', 'cns', 'седат', 'стимул'] },
  gi: { label: 'ЖКТ', systems: ['gi'], kw: ['gastric', 'stomach', 'желуд', 'кишеч', 'гит', 'гастр', 'язв'] },
};
function calcOrganLoad(ids: string[]) {
  const r: Record<string, { score: number; items: string[] }> = {};
  Object.entries(ORGANS_H).forEach(([k, o]) => {
    const items: string[] = [];
    ids.forEach((id) => {
      const e = SUPPORT_CATALOG_DATA[id];
      if (!e) return;
      const txt = [
        e.description || '',
        ...(e.specialInstructions || []),
        ...(e.contraindications || []),
        ...(e.sideEffects || []),
      ]
        .join(' ')
        .toLowerCase();
      if (o.kw.some((w) => txt.includes(w))) items.push(e.nameRu || e.name || id);
    });
    r[k] = { score: Math.min(items.length, 5), items };
  });
  return r;
}

function resolveSubName(id: string): string {
  const e = SUPPORT_CATALOG_DATA[id] || SUPPORT_CATALOG_DATA[id.toUpperCase()];
  return e?.nameRu || e?.name || id;
}
function shortN(id: string, maxLen: number = 8): string {
  const n = resolveSubName(id);
  return n.length > maxLen ? n.substring(0, maxLen - 1) + '...' : n;
}

/* ──────────────── PAIR DB ──────────────── */
function buildGlobalPairDB() {
  const subs: SubstanceEntry[] = [];
  const idList: { id: string; name: string }[] = [];
  for (const k of Object.keys(SUPPORT_CATALOG_DATA)) {
    const e: any = (SUPPORT_CATALOG_DATA as any)[k];
    if (!e || !e.id) continue;
    subs.push({
      id: e.id,
      name: e.nameRu || e.name || e.id,
      category: Array.isArray(e.category) ? e.category.join('/') : e.category || '',
      mechanisms: e.mechanisms || [],
      risks: [],
    });
    idList.push({ id: e.id, name: e.nameRu || e.name || e.id });
  }
  const db: MasterDB = {
    effects: [],
    substances: subs,
    interactions: [],
    goals: [],
    stackTemplates: [],
    stacks: [],
    analyses: [],
    organs: [],
    systems: [],
    mechanisms: [],
    axes: [],
    risks: [],
    recommendations: [],
    tags: [],
    bands: [],
    brands: [],
    aliases: {},
    substanceGroups: {},
    effectGroups: {},
    synergyMatrix: {},
    conflictMatrix: {},
  };
  return { db, substances: subs, idList: idList.sort((a, b) => a.name.localeCompare(b.name)) };
}
const GLOBAL_PAIR_DB = buildGlobalPairDB();
const pairSubById: Record<string, SubstanceEntry> = {};
GLOBAL_PAIR_DB.substances.forEach((s) => {
  pairSubById[s.id] = s;
});
const PAIR_LEVEL_RU: Record<string, string> = {
  STRONG_SYNERGY: 'Сильная синергия',
  GOOD_SYNERGY: 'Хорошая синергия',
  NEUTRAL: 'Нейтрально',
  WEAK_CONFLICT: 'Слабый конфликт',
  DANGEROUS_CONFLICT: 'Опасный конфликт',
};
const LEVEL_COLORS: Record<string, string> = {
  excellent: '#22c55e',
  good: '#4ade80',
  moderate: '#f59e0b',
  poor: '#ef4444',
  risky: '#dc2626',
};
const LEVEL_LABELS: Record<string, string> = {
  excellent: 'Отлично',
  good: 'Хорошо',
  moderate: 'Умеренно',
  poor: 'Плохо',
  risky: 'Опасно',
};
const CELL_COLOR = (t: string) =>
  t === 'synergy' ? '#22c55e' : t === 'conflict' ? '#ef4444' : t === 'caution' ? '#f59e0b' : 'rgba(255,255,255,0.15)';
const CELL_EMOJI = (t: string) =>
  t === 'synergy' ? '\u2295' : t === 'conflict' ? '\u2296' : t === 'caution' ? '\u26a0' : '\u00b7';
const sevW: Record<string, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

const cardStyle: React.CSSProperties = {
  background: 'rgba(24,24,27,0.6)',
  borderRadius: 12,
  padding: 14,
  border: '1px solid rgba(255,255,255,0.06)',
  marginBottom: 8,
};
const pillStyle = (a: boolean, c?: string): React.CSSProperties => ({
  padding: '5px 12px',
  borderRadius: 16,
  fontSize: 9,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  flexShrink: 0,
  background: a ? c || 'var(--accent)' : 'var(--bg-secondary)',
  color: a ? '#000' : 'var(--text-dim)',
  border: '1px solid ' + (a ? c || 'var(--accent)' : 'var(--border)'),
  transition: 'all 0.15s',
});
const inputBase: React.CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.08)',
  background: 'rgba(0,0,0,0.3)',
  color: '#fff',
  fontSize: 10,
  boxSizing: 'border-box',
};

/* ──────────────── LAB MARKER MAPPING ──────────────── */
// Russian name tokens → English marker code (for catalog fallback resolution)
const RU_MARKER_TO_EN: Record<string, string> = {
  алт: 'ALT',
  аст: 'AST',
  ггт: 'GGT',
  билирубин: 'BILIRUBIN',
  щелочная: 'ALP',
  креатинин: 'CREATININE',
  мочевин: 'UREA',
  'мочевая кислота': 'URIC_ACID',
  кфк: 'CK',
  глюкоз: 'GLUCOSE',
  инсулин: 'INSULIN',
  гомоцистеин: 'HOMOCYSTEINE',
  нba1c: 'HBA1C',
  гликирован: 'HBA1C',
  триглицерид: 'TRIGLYCERIDES',
  ldl: 'LDL',
  hdl: 'HDL',
  холестерин: 'CHOLESTEROL_TOTAL',
  'общий холестерин': 'CHOLESTEROL_TOTAL',
  давление: 'BP_SYSTOLIC',
  чсс: 'HR',
  артериальн: 'BP_SYSTOLIC',
  гематокр: 'HEMATOCRIT',
  гемоглобин: 'HEMOGLOBIN',
  ферритин: 'FERRITIN',
  тромбоцит: 'THROMBOCYTES',
  эритроцит: 'ERYTHROCYTES',
  калий: 'POTASSIUM',
  натрий: 'SODIUM',
  кальций: 'CALCIUM',
  магний: 'MAGNESIUM',
  'витамин d': 'VITAMIN_D',
  'витамин b12': 'B12',
  железо: 'IRON',
  эстрадиол: 'ESTRADIOL',
  пролактин: 'PROLACTIN',
  ттг: 'TSH',
  'т3 свободный': 'T3',
  'т4 свободный': 'T4',
  кортизол: 'CORTISOL',
  тестостерон: 'TESTOSTERONE_TOTAL',
  лг: 'LH',
  фсг: 'FSH',
  прогестерон: 'PROGESTERONE',
  дгт: 'DHT',
  срб: 'CRP',
  'hs-срб': 'CRP',
  инр: 'INR',
  фибриноген: 'FIBRINOGEN',
  'd-димер': 'D_DIMER',
  'тм:': 'TM',
  протеин: 'PROTEIN',
};
// Canonical marker code → system (mirrors LAB_MECHANISM_MAP from lab-analysis.engine.ts)
const MARKER_SYSTEM: Record<string, string> = {
  TESTOSTERONE_TOTAL: 'hormonal',
  TESTOSTERONE_FREE: 'hormonal',
  ESTRADIOL: 'hormonal',
  PROLACTIN: 'hormonal',
  LH: 'hormonal',
  FSH: 'hormonal',
  PROGESTERONE: 'hormonal',
  DHT: 'hormonal',
  TSH: 'hormonal',
  T3: 'hormonal',
  T4: 'hormonal',
  CORTISOL: 'hormonal',
  ALT: 'hepatic',
  AST: 'hepatic',
  GGT: 'hepatic',
  BILIRUBIN: 'hepatic',
  ALP: 'hepatic',
  CREATININE: 'renal',
  UREA: 'renal',
  URIC_ACID: 'renal',
  GLUCOSE: 'metabolic',
  INSULIN: 'metabolic',
  HOMOCYSTEINE: 'metabolic',
  HBA1C: 'metabolic',
  LDL: 'cardio',
  HDL: 'cardio',
  TRIGLYCERIDES: 'cardio',
  CHOLESTEROL_TOTAL: 'cardio',
  BP_SYSTOLIC: 'cardio',
  BP_DIASTOLIC: 'cardio',
  HR: 'cardio',
  CRP: 'cardio',
  APOB: 'cardio',
  APO_B: 'cardio',
  HEMATOCRIT: 'hematologic',
  HEMOGLOBIN: 'hematologic',
  FERRITIN: 'hematologic',
  ERYTHROCYTES: 'hematologic',
  THROMBOCYTES: 'hematologic',
  LEUKOCYTES: 'hematologic',
  INR: 'coagulation',
  FIBRINOGEN: 'coagulation',
  D_DIMER: 'coagulation',
  POTASSIUM: 'mineral',
  SODIUM: 'mineral',
  CALCIUM: 'mineral',
  MAGNESIUM: 'mineral',
  IRON: 'mineral',
  VITAMIN_D: 'mineral',
  B12: 'mineral',
  ZINC: 'mineral',
  COPPER: 'mineral',
};

const CYP_ENZYMES: Record<string, string[]> = {
  CYP3A4: [
    'BERBERINE',
    'QUERCETIN',
    'ST_JOHNS_WORT',
    'GREEN_TEA_EGCG',
    'GINSENG',
    'ASHWAGANDHA',
    'GINKGO',
    'RESVERATROL',
    'SILYMARIN',
    'NARINGIN',
    'CURCUMIN',
    'TUDCA',
    'GLYCYRRHIZINIC',
    'PIROXICAM',
    'TELMISARTAN',
    'NEBIVOLOL',
    'NADOLOL',
  ],
  CYP2D6: [
    'BERBERINE',
    'ST_JOHNS_WORT',
    'RESVERATROL',
    'GREEN_TEA_EGCG',
    'GINKGO',
    'CURCUMIN',
    'BETA_ALANINE',
    'ASHWAGANDHA',
    'GINSENG',
    'NEBIVOLOL',
    'METOPROLOL',
    'CARVEDILOL',
  ],
  CYP2C9: [
    'BERBERINE',
    'RESVERATROL',
    'GINKGO',
    'ST_JOHNS_WORT',
    'ASHWAGANDHA',
    'CURCUMIN',
    'TELMISARTAN',
    'IBUPROFEN',
    'PIROXICAM',
    'VITAMIN_E',
    'OMEGA3',
    'NATTOKINASE',
  ],
  CYP2C19: [
    'BERBERINE',
    'ST_JOHNS_WORT',
    'CURCUMIN',
    'RESVERATROL',
    'GREEN_TEA_EGCG',
    'GINKGO',
    'ASHWAGANDHA',
    'OMEGA3',
    'MELATONIN',
  ],
  CYP1A2: [
    'CURCUMIN',
    'CAFFEINE',
    'QUERCETIN',
    'GREEN_TEA_EGCG',
    'GINKGO',
    'ST_JOHNS_WORT',
    'NARINGIN',
    'MELATONIN',
    'BETA_ALANINE',
    'GRAPE_SEED',
    'GINSENG',
  ],
  CYP2E1: ['NAC', 'RESVERATROL', 'QUERCETIN', 'CURCUMIN', 'GREEN_TEA_EGCG', 'GINGER', 'GARLIC', 'OMEGA3', 'GINSENG'],
  CYP3A5: ['BERBERINE', 'CURCUMIN', 'ASHWAGANDHA', 'TELMISARTAN', 'NEBIVOLOL', 'GREEN_TEA_EGCG'],
};

function findCYPForSubstance(id: string): string[] {
  const upper = id.toUpperCase();
  const found: string[] = [];
  for (const [enz, subs] of Object.entries(CYP_ENZYMES)) {
    if (subs.some((s) => upper.includes(s) || s.includes(upper))) found.push(enz);
  }
  return found;
}

/* ──────────────── MAIN COMPONENT ──────────────── */
export const UnifiedSynergyCalculator: React.FC<{ s?: Record<string, any> }> = ({ s }) => {
  const { t, tf } = useCalcT();
  const [interactIds, setInteractIds] = useState<string[]>(() => {
    try {
      const p = JSON.parse(localStorage.getItem('he_unified_ids') || 'null');
      return Array.isArray(p) && p.length > 0 ? p : ['', '', ''];
    } catch {
      return ['', '', ''];
    }
  });
  const [interactSearch, setInteractSearch] = useState('');
  const [interactSearchIdx, setInteractSearchIdx] = useState(-1);
  useEffect(() => {
    localStorage.setItem('he_unified_ids', JSON.stringify(interactIds));
  }, [interactIds]);

  // Deep-dive pair state
  const [deepPair, setDeepPair] = useState<{ a: string; b: string } | null>(null);

  const allSubstances = useMemo(
    () =>
      Object.entries(SUPPORT_CATALOG_DATA)
        .map(([id, e]) => ({ id, name: e.nameRu || e.name || id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  );

  const addSlot = () => {
    if (interactIds.length < 10) setInteractIds([...interactIds, '']);
  };
  const updateSlot = (idx: number, v: string) => {
    const n = [...interactIds];
    n[idx] = v;
    setInteractIds(n);
    setInteractSearch('');
    setInteractSearchIdx(-1);
  };
  const validIds = interactIds.filter(Boolean);

  // ── Stack analysis ──
  const stackScore = useMemo(() => (validIds.length >= 2 ? calcStackSynergyScore(validIds) : null), [validIds]);

  // Extra catalog pairs (for enrichment beyond ALL_INTERACTIONS)
  const catalogPairs = useMemo(() => {
    if (validIds.length < 2) return [];
    const pairs: Array<{
      a: string;
      b: string;
      aName: string;
      bName: string;
      type: string;
      severity: string;
      effect: string;
      mechanism?: string;
    }> = [];
    const seen = new Set<string>();
    for (const id of validIds) {
      const entry = SUPPORT_CATALOG_DATA[id] || SUPPORT_CATALOG_DATA[id.toUpperCase()];
      if (!entry) continue;
      const aName = entry.nameRu || entry.name || id;
      const checkPairs = (
        arr: Array<{ with: string; effect?: string; severity?: string; mechanism?: string }> | undefined,
        pType: string,
      ) => {
        for (const p of arr || []) {
          const wId = (p.with || '').toLowerCase();
          if (!wId) continue;
          const mId = validIds.find(
            (sid) => sid.toLowerCase() === wId || sid.toLowerCase().replace(/_/g, '') === wId.replace(/_/g, ''),
          );
          if (!mId) continue;
          const pk = [aName, mId].sort().join('||');
          if (seen.has(pk)) continue;
          seen.add(pk);
          const bEntry = SUPPORT_CATALOG_DATA[mId] || SUPPORT_CATALOG_DATA[mId.toUpperCase()];
          pairs.push({
            a: id,
            b: mId,
            aName,
            bName: bEntry?.nameRu || bEntry?.name || mId,
            type: pType,
            severity: (p as any).severity || 'MEDIUM',
            effect: (p as any).effect || '',
            mechanism: (p as any).mechanism || '',
          });
        }
      };
      checkPairs(entry.synergies || [], 'synergy');
      checkPairs(entry.conflicts || [], 'conflict');
      if ((entry as any).cautions) checkPairs((entry as any).cautions, 'caution');
    }
    return pairs;
  }, [validIds]);

  // Реальные пары: ALL_INTERACTIONS + курируемые synergies/conflicts/cautions каталога.
  // Никаких «нет данных → caution» и «общий механизм → synergy»: отсутствие данных
  // не штрафует и не награждает (аудит P1-17).
  const enriched = useMemo(() => {
    if (!stackScore)
      return {
        matrix: [] as any[],
        score: null as null | {
          score: number;
          level: string;
          synergies: number;
          conflicts: number;
          cautions: number;
          totalPairs: number;
          knownPairs: number;
          unknownPairs: number;
        },
      };
    const pairKey = (a: string, b: string) => [a.toLowerCase(), b.toLowerCase()].sort().join('||');
    const existingKeys = new Set(stackScore.matrix.map((m: any) => pairKey(m.a, m.b)));
    const merged = [...stackScore.matrix];
    for (const cp of catalogPairs) {
      const key = pairKey(cp.a, cp.b);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      merged.push(cp);
    }
    merged.sort((x: any, y: any) => (sevW[y.severity] || 1) - (sevW[x.severity] || 1));

    let synW = 0,
      confW = 0,
      cautW = 0;
    let synCount = 0,
      confCount = 0,
      cautCount = 0;
    for (const m of merged as any[]) {
      const w = sevW[m.severity] || 1;
      if (m.type === 'synergy') {
        synW += w;
        synCount++;
      } else if (m.type === 'conflict') {
        confW += w;
        confCount++;
      } else if (m.type === 'caution') {
        cautW += w * 0.5;
        cautCount++;
      }
    }
    const n = validIds.length;
    const totalPairs = (n * (n - 1)) / 2;
    const knownPairs = merged.length;
    const unknownPairs = Math.max(0, totalPairs - knownPairs);
    const maxPossible = totalPairs * 3;
    let score = 50;
    if (maxPossible > 0 && knownPairs > 0) {
      score = 50 + (synW * 50) / maxPossible - (confW * 40) / maxPossible - (cautW * 15) / maxPossible;
    }
    score = Math.max(0, Math.min(100, Math.round(score)));
    let level = 'moderate';
    if (confCount > 0 && confW >= synW) level = 'risky';
    else if (score >= 80) level = 'excellent';
    else if (score >= 65) level = 'good';
    else if (score >= 45) level = 'moderate';
    else if (score >= 30) level = 'poor';
    else level = 'risky';
    return {
      matrix: merged,
      score: {
        score,
        level,
        synergies: synCount,
        conflicts: confCount,
        cautions: cautCount,
        totalPairs,
        knownPairs,
        unknownPairs,
      },
    };
  }, [stackScore, catalogPairs, validIds]);
  const enrichedMatrix = enriched.matrix;

  // ── Clinical data from display.ts ──
  const conflictData = useMemo(() => (validIds.length >= 2 ? buildConflicts(validIds) : []), [validIds]);
  const cautionData = useMemo(() => (validIds.length >= 2 ? buildCautions(validIds) : []), [validIds]);
  const specialInstr = useMemo(() => (validIds.length >= 2 ? buildSpecialInstructions(validIds) : []), [validIds]);

  // ── Depletion warnings ──
  // P1-20: каскад по дозе из движка плана (порог), а не «оба вещества выбраны».
  // Поэтому цинк 50 мг без меди даёт предупреждение, а не «безопасно».
  const depletionData = useMemo(() => {
    if (validIds.length === 0) return [];
    const doses: Record<string, number> = {};
    for (const id of validIds) {
      const d = getMaxDose(id);
      if (Number.isFinite(d) && d > 0) doses[id] = d;
    }
    return checkDepletionCascade(validIds, doses);
  }, [validIds]);

  // ── P4: overlap дублей + Stack Score 0–100 (аддитивно, enrichedScore не трогаем) ──
  const overlapData = useMemo(() => {
    if (validIds.length < 2) return [];
    return stackOverlap(
      validIds,
      (id) => (SUPPORT_CATALOG_DATA[id] as any)?.nameRu || (SUPPORT_CATALOG_DATA[id] as any)?.name || id,
    );
  }, [validIds]);
  const hubStackScore = useMemo(() => {
    if (validIds.length < 2 || !stackScore) return null;
    const sev = (enrichedMatrix as any[]).filter((m: any) => m.severity === 'HIGH' && m.type === 'conflict').length;
    const conf = (enrichedMatrix as any[]).filter((m: any) => m.type === 'conflict').length;
    const syn = (enrichedMatrix as any[]).filter((m: any) => m.type === 'synergy').length;
    const grades = validIds.map((id) => evidenceGradeExFor(id));
    return calcHubStackScore({
      total: validIds.length,
      conflictCount: conf,
      severeCount: sev,
      synergyCount: syn,
      depletionCount: depletionData.length,
      overlapCount: overlapData.length,
      evidenceA: grades.filter((g) => g === 'A').length,
      evidenceD: grades.filter((g) => g === 'D').length,
    });
  }, [validIds, stackScore, enrichedMatrix, depletionData, overlapData]);

  // ── Cumulative load (E0.4) ──
  //
  // БЫЛО (декоративный расчёт, который в UI выглядел как настоящий):
  //   loads[nutr].total += 1;                 // ← СЧИТАЛ КОЛИЧЕСТВО ВЕЩЕСТВ, не дозу
  //   isOverUL: v.total > v.ul                // ← сравнивал 1..3 с UL в МГ → ВСЕГДА false
  //   матчинг — substring по свободному тексту описания ('ca' ловил что угодно)
  // Итог: блок НИКОГДА не мог показать перебор. Это ровно тот класс дефектов, что
  // и был предметом аудита.
  //
  // СТАЛО: сумма считается по РЕАЛЬНЫМ миллиграммам из `support-dosing` (max-доза
  // каждого вещества) через канонический резолв нутриента, а вердикт — из
  // `support-limits.evaluateLimit` (UL / SafeLevel / «не установлен» — разные
  // сообщения, а не одно «перебор»).
  //
  // ЧЕСТНАЯ ГРАНИЦА: у хаба НЕТ пользовательских доз стека (в проекте их хранит
  // только карточка сравнения `he_bio_dose_v1`, максимум 2 вещества). Поэтому сумма
  // считается по дозам ИЗ БАЗЫ (верхняя граница диапазона), и это подписано явно.
  // Молча выдавать это за «вашу дозу» было бы тем же враньём, что и `+= 1`.
  //
  // `doseRange` в `support-dosing` — СУТОЧНАЯ доза, а `frequency` — способ дробления
  // приёма (bid → 2 приёма по половине), а не множитель. Поэтому `timesPerDay: 1`:
  // умножать суточный максимум на «bid» значило бы удвоить NAC/витамин C и ложно
  // поймать UL. Проверка — по суточной верхней границе, как и подписано в UI.
  /* ──────────────── CUMULATIVE LOAD ──────────────── */
  const cumulativeLoad = useMemo(() => {
    const items: StackItem[] = [];
    for (const id of validIds) {
      const entry = SUPPORT_CATALOG_DATA[id];
      if (!entry) continue;
      const ru = entry.nameRu || entry.name || id;
      const amount = toRegistryAmount(id, getMaxDose(id));
      if (amount == null) continue;
      items.push({ id, nameRu: ru, doseMg: amount, timesPerDay: 1 });
    }
    return stackLimitVerdicts(items).map((c) => ({
      nutrient: c.nutrient,
      amountPerDay: c.amountPerDay,
      sources: c.sources,
      verdict: c.verdict,
      isOverUL: c.verdict.over,
    }));
  }, [validIds]);

  // ── Pill burden ──
  const pillBurden = useMemo(() => {
    const n = validIds.length;
    if (n === 0) return null;
    let f: 'optimal' | 'acceptable' | 'high' | 'excessive' = 'optimal';
    let msg = '';
    if (n <= 6) {
      f = 'optimal';
      msg = 'Компактный план. Высокая приверженность.';
    } else if (n <= 12) {
      f = 'acceptable';
      msg = 'Средняя нагрузка. Рекомендуется разделить на 3-4 временных блока.';
    } else if (n <= 20) {
      f = 'high';
      msg = 'Высокая нагрузка. Рассмотрите приоритезацию ключевых веществ.';
    } else {
      f = 'excessive';
      msg = 'Чрезмерная нагрузка (>20 веществ). Сократите до 10-12 ключевых.';
    }
    return { total: n, feasibility: f, message: msg };
  }, [validIds]);

  // ── Lab monitoring ──
  const labMonitor: LabMon[] = useMemo(() => {
    if (validIds.length === 0) return [];
    const collected: LabMon[] = [];
    const seen = new Set<string>();
    const pushUnique = (item: LabMon) => {
      const key = item.markerEn + '|' + (item.condition || '');
      if (!seen.has(key)) {
        seen.add(key);
        collected.push(item);
      }
    };
    for (const id of validIds) {
      const cat = SUPPORT_CATALOG_DATA[id] || SUPPORT_CATALOG_DATA[id.toUpperCase()];
      const isAasId = !!(cat && isAASHonest(cat.category || [], cat.nameRu || '', cat.name || '').isAAS);
      // H3: единый резолвер LAB_MONITOR_DB + LAB_TOP20 + LAB_MARKERS + AAS-блок ''
      const dbEntry = resolveHubLabEntries(id, { isAAS: isAasId });
      for (const item of dbEntry) pushUnique(item);
      // Fallback to catalog monitoring
      if (cat?.monitoring?.length > 0) {
        for (const m of cat.monitoring) {
          const what = (m.what || '').toLowerCase().trim();
          if (!what) continue;
          const key = 'cat|' + what;
          if (seen.has(key)) continue;
          seen.add(key);
          // Determine system from marker name (via RU_MARKER_TO_EN + MARKER_SYSTEM)
          let resolvedEn = '';
          for (const [ruToken, enCode] of Object.entries(RU_MARKER_TO_EN)) {
            if (what.includes(ruToken)) {
              resolvedEn = enCode;
              break;
            }
          }
          const sys = MARKER_SYSTEM[resolvedEn] || 'metabolic';
          const organNote = resolvedEn ? `Маркер: ${resolvedEn}. ` : '';
          collected.push({
            markerRu: m.what || '',
            markerEn: resolvedEn,
            system: sys,
            when: m.when || '',
            target: m.targetRange || '',
            condition: organNote ? `Контроль по каталогу (${resolvedEn})` : 'По каталогу',
            note:
              organNote +
              'Контроль ' +
              (m.what || '') +
              '. ' +
              (m.targetRange ? 'Цель: ' + m.targetRange + '. ' : '') +
              'Регулярность: ' +
              (m.when || ''),
          });
        }
      }
    }
    return collected;
  }, [validIds]);

  // ── CYP450 map ──
  const cypMap = useMemo(() => {
    if (validIds.length === 0) return [];
    const map: Record<string, string[]> = {};
    for (const id of validIds) {
      const enz = findCYPForSubstance(id);
      if (enz.length > 0) map[id] = enz;
    }
    return Object.entries(map).map(([id, enz]) => ({ id, name: resolveSubName(id), enzymes: enz }));
  }, [validIds]);

  // ── Pair deep analysis helper ──
  const getPairDetail = useCallback(
    (aId: string, bId: string) => {
      const a = pairSubById[aId];
      const b = pairSubById[bId];
      if (!a || !b) return null;

      // Try to find interaction in ALL_INTERACTIONS / enrich
      const norm = (s: string) => s.toLowerCase().replace(/[_\-\s]/g, '');
      const aNorm = norm(aId);
      const bNorm = norm(bId);
      let interId = '';
      for (const inter of ALL_INTERACTIONS) {
        const iA = norm(inter.substanceA);
        const iB = norm(inter.substanceB);
        if ((iA === aNorm && iB === bNorm) || (iA === bNorm && iB === aNorm)) {
          interId = inter.interactionId || '';
          break;
        }
      }

      const pairRes = SynergyEngine.calculatePair(a, b, GLOBAL_PAIR_DB.db);
      const sharedMechs = (a.mechanisms || []).filter((m) => (b.mechanisms || []).includes(m));
      const enrich = interId ? (INTERACTION_ENRICHMENT as any)[interId] : null;

      // Find conflict data from display
      const confData = conflictData.find(
        (c) => (norm(c.a) === aNorm && norm(c.b) === bNorm) || (norm(c.a) === bNorm && norm(c.b) === aNorm),
      );
      const cautData = cautionData.find(
        (c) => (norm(c.a) === aNorm && norm(c.b) === bNorm) || (norm(c.a) === bNorm && norm(c.b) === aNorm),
      );

      // Find pair in matrix
      const matrixEntry = enrichedMatrix.find(
        (m: any) => (norm(m.a) === aNorm && norm(m.b) === bNorm) || (norm(m.a) === bNorm && norm(m.b) === aNorm),
      );

      // Collect catalog data from entries
      const aEntry = SUPPORT_CATALOG_DATA[aId] || SUPPORT_CATALOG_DATA[aId.toUpperCase()];
      const bEntry = SUPPORT_CATALOG_DATA[bId] || SUPPORT_CATALOG_DATA[bId.toUpperCase()];
      const aSyn = (aEntry?.synergies || []).filter((x: any) => {
        const wn = norm(x.with || '');
        return wn === bNorm || wn === aNorm;
      });
      const bSyn = (bEntry?.synergies || []).filter((x: any) => {
        const wn = norm(x.with || '');
        return wn === aNorm || wn === bNorm;
      });
      const allPairSyn = [...aSyn, ...bSyn];
      const aConf = (aEntry?.conflicts || []).filter((x: any) => {
        const wn = norm(x.with || '');
        return wn === bNorm || wn === aNorm;
      });
      const bConf = (bEntry?.conflicts || []).filter((x: any) => {
        const wn = norm(x.with || '');
        return wn === aNorm || wn === bNorm;
      });
      const allPairConf = [...aConf, ...bConf];

      return { interId, pairRes, sharedMechs, enrich, confData, cautData, matrixEntry, allPairSyn, allPairConf };
    },
    [conflictData, cautionData, enrichedMatrix],
  );

  const suggestions = useMemo(() => (validIds.length >= 2 ? suggestSynergyAdditions(validIds, 5) : []), [validIds]);

  const pairCell = useCallback(
    (a: string, b: string) => {
      if (a === b || !stackScore) return null;
      return (
        enrichedMatrix.find(
          (m: any) =>
            (m.a === a && m.b === b) ||
            (m.a === b && m.b === a) ||
            (m.a.toLowerCase() === a.toLowerCase() && m.b.toLowerCase() === b.toLowerCase()) ||
            (m.a.toLowerCase() === b.toLowerCase() && m.b.toLowerCase() === a.toLowerCase()),
        ) || null
      );
    },
    [enrichedMatrix, stackScore],
  );

  // Total enriched score — уже посчитан по severity в `enriched` (P1-17).
  const enrichedScore = enriched.score;

  // ── Drug check state ──
  // ── Interactions browser ──
  const [browseOpen, setBrowseOpen] = useState(false);
  const [browseSearch, setBrowseSearch] = useState('');
  const [browseSeverity, setBrowseSeverity] = useState('all');
  const mergedInteractions: any[] = s?.mergedInteractions || [];
  const browseFiltered = useMemo(() => {
    let list = mergedInteractions;
    if (browseSeverity !== 'all') list = list.filter((i: any) => i.severity === browseSeverity);
    if (browseSearch) {
      const q = browseSearch.toLowerCase();
      list = list.filter(
        (i: any) =>
          (i.effect || '').toLowerCase().includes(q) ||
          (i.substanceA || '').toLowerCase().includes(q) ||
          (i.substanceB || '').toLowerCase().includes(q) ||
          (i.notes || '').toLowerCase().includes(q) ||
          (resolveSubName(i.substanceA || '') || '').toLowerCase().includes(q) ||
          (resolveSubName(i.substanceB || '') || '').toLowerCase().includes(q),
      );
    }
    if (validIds.length > 0) {
      const idSet = new Set(validIds.map((id) => id.toLowerCase()));
      list = list.filter(
        (i: any) => idSet.has((i.substanceA || '').toLowerCase()) || idSet.has((i.substanceB || '').toLowerCase()),
      );
    }
    return list;
  }, [mergedInteractions, browseSearch, browseSeverity, validIds]);
  const enrichmentData = useMemo(() => {
    try {
      return INTERACTION_ENRICHMENT;
    } catch {
      return {} as Record<string, any>;
    }
  }, []);

  /* ──────────────── RENDER ──────────────── */
  return (
    <div className="sup-synergy" style={{ padding: '4px 0 100px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Header */}
      <div style={{ marginBottom: 2 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: '#00e68a', letterSpacing: '-0.3px' }}>
          Калькулятор синергии и взаимодействий
        </div>
        <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 2, lineHeight: 1.3 }}>
          Полный клинический анализ: совместимость, механизмы взаимодействий, органная нагрузка, истощения, CYP450,
          лекарственные риски
        </div>
      </div>

      {/* P4: Stack Score + дубли (аддитивно) */}
      {hubStackScore && (
        <div style={{ ...cardStyle, border: '1px solid rgba(167,139,250,0.25)', background: 'rgba(167,139,250,0.05)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#a78bfa' }}>{hubStackScore.score}</div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fff' }}>
                Stack Score хаба · {hubStackScore.grade}
              </div>
              <div style={{ fontSize: 9, color: 'var(--text-dim)' }}>
                Дубли + истощения + грейды + нагрузка. Парная совместимость — в карточке «Совместимость стека» выше.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 6 }}>
            {hubStackScore.breakdown.map((b, i) => (
              <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)' }}>
                • {b}
              </div>
            ))}
          </div>
          {overlapData.length > 0 && (
            <div
              style={{
                marginTop: 6,
                padding: '6px 8px',
                borderRadius: 6,
                background: 'rgba(245,158,11,0.08)',
                border: '1px solid rgba(245,158,11,0.2)',
              }}
            >
              <div style={{ fontSize: 9, fontWeight: 800, color: '#f59e0b', marginBottom: 3 }}>
                {tf('🔁 Дубли нутриента в стеке ({n})', { n: overlapData.length })}
              </div>
              {overlapData.map((o, i) => (
                <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>
                  • {o.note}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── SECTION 1: SUBSTANCE SELECTOR ─── */}
      <div style={cardStyle}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 4 }}>{t('Выберите вещества (до 10)')}</div>
        <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginBottom: 8, lineHeight: 1.3 }}>
          {t('Выберите БАДы/препараты из каталога. При выборе 2+ появляется полный анализ стека: совместимость, конфликты, истощения, нагрузка.')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {interactIds.map((id, idx) => {
            const entry = id ? SUPPORT_CATALOG_DATA[id] || SUPPORT_CATALOG_DATA[id.toUpperCase()] : null;
            const selectedName = entry?.nameRu || entry?.name || id || '';
            return (
              <div
                key={idx}
                style={{
                  background: 'rgba(12,12,14,0.6)',
                  borderRadius: 10,
                  padding: '8px 10px',
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                  <span
                    style={{
                      fontSize: 9,
                      color: 'rgba(255,255,255,0.72)',
                      fontWeight: 600,
                      background: 'rgba(255,255,255,0.04)',
                      padding: '1px 5px',
                      borderRadius: 3,
                    }}
                  >
                    #{idx + 1}
                  </span>
                  <span style={{ flex: 1, fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>
                    {id ? selectedName : t('Вещество')}
                  </span>
                  {id && (
                    <button
                      onClick={() => updateSlot(idx, '')}
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        fontSize: 9,
                        cursor: 'pointer',
                        background: 'rgba(239,68,68,0.1)',
                        border: '1px solid rgba(239,68,68,0.2)',
                        color: '#fca5a5',
                      }}
                    >
                      x
                    </button>
                  )}
                </div>
                <div style={{ position: 'relative' }}>
                  {id ? (
                    <div
                      style={{
                        padding: '7px 8px',
                        borderRadius: 6,
                        background: 'rgba(0,230,138,0.06)',
                        border: '1px solid rgba(0,230,138,0.15)',
                        color: '#00e68a',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {selectedName}
                    </div>
                  ) : (
                    <>
                      <input
                        value={interactSearchIdx === idx ? interactSearch : ''}
                        placeholder={t('Поиск по названию...')}
                        onFocus={() => {
                          setInteractSearchIdx(idx);
                          setInteractSearch('');
                        }}
                        onChange={(e) => {
                          setInteractSearchIdx(idx);
                          setInteractSearch(e.target.value);
                        }}
                        style={{ ...inputBase, padding: '7px 8px' }}
                      />
                      {interactSearch && interactSearchIdx === idx && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            zIndex: 10,
                            background: '#18181b',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: 6,
                            maxHeight: 160,
                            overflowY: 'auto',
                            marginTop: 1,
                          }}
                        >
                          {allSubstances
                            .filter((s) => s.name.toLowerCase().includes(interactSearch.toLowerCase()))
                            .slice(0, 12)
                            .map((s) => (
                              <div
                                key={s.id}
                                onClick={() => updateSlot(idx, s.id)}
                                style={{
                                  padding: '8px 10px',
                                  cursor: 'pointer',
                                  fontSize: 10,
                                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                                  color: '#fff',
                                }}
                              >
                                <span style={{ fontWeight: 600 }}>{s.name}</span>
                                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginLeft: 6 }}>
                                  {s.id}
                                </span>
                              </div>
                            ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <button
              onClick={addSlot}
              disabled={interactIds.length >= 10}
              style={{
                flex: 1,
                padding: '9px',
                borderRadius: 8,
                fontSize: 10,
                fontWeight: 600,
                cursor: interactIds.length >= 10 ? 'not-allowed' : 'pointer',
                background: 'rgba(0,230,138,0.06)',
                border: '1px dashed rgba(0,230,138,0.3)',
                color: interactIds.length >= 10 ? '#666' : '#00e68a',
                opacity: interactIds.length >= 10 ? 0.5 : 1,
              }}
            >
              + Добавить вещество
            </button>
            <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>{interactIds.length}/10</span>
          </div>
        </div>
      </div>

      {/* ─── NO SELECTION ─── */}
      {validIds.length < 2 && interactIds.length > 0 && (
        <div
          style={{
            textAlign: 'center',
            padding: '24px 12px',
            background: 'rgba(24,24,27,0.6)',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div style={{ fontSize: 24, marginBottom: 6 }}>+</div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)' }}>Выберите минимум 2 вещества для анализа</div>
        </div>
      )}
      {validIds.length < 2 && interactIds.length === 0 && (
        <div
          style={{
            textAlign: 'center',
            padding: '24px 12px',
            background: 'rgba(24,24,27,0.6)',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div style={{ fontSize: 24, marginBottom: 6 }}>+</div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)' }}>Добавьте вещества для начала анализа</div>
        </div>
      )}

      {/* ════════════════ STACK ANALYSIS ════════════════ */}
      {enrichedScore && validIds.length >= 2 && (
        <>
          {/* ─── Score + Quick stats ─── */}
          <div
            style={{
              background: 'rgba(24,24,27,0.8)',
              borderRadius: 12,
              padding: 14,
              border: `2px solid ${LEVEL_COLORS[enrichedScore.level]}44`,
              marginBottom: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
                marginBottom: 8,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: LEVEL_COLORS[enrichedScore.level], minWidth: 0 }}>
                Совместимость стека
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 22, fontWeight: 800, color: LEVEL_COLORS[enrichedScore.level] }}>
                  {enrichedScore.score}
                </span>
                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>/ 100</span>
                <span
                  style={{
                    fontSize: 9,
                    padding: '2px 10px',
                    borderRadius: 6,
                    background: LEVEL_COLORS[enrichedScore.level] + '22',
                    color: LEVEL_COLORS[enrichedScore.level],
                    fontWeight: 700,
                  }}
                >
                  {LEVEL_LABELS[enrichedScore.level]}
                </span>
              </div>
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 3,
                background: 'rgba(255,255,255,0.06)',
                overflow: 'hidden',
                marginBottom: 8,
              }}
            >
              <div
                style={{
                  width: enrichedScore.score + '%',
                  height: '100%',
                  background: LEVEL_COLORS[enrichedScore.level],
                  borderRadius: 3,
                  transition: 'width 0.3s',
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 10, fontSize: 9, color: 'rgba(255,255,255,0.72)', flexWrap: 'wrap' }}>
              <span style={{ color: '#22c55e' }}>{enrichedScore.synergies} синергий</span>
              <span style={{ color: '#fca5a5' }}>{enrichedScore.conflicts} конфликтов</span>
              <span style={{ color: '#f59e0b' }}>{enrichedScore.cautions} осторожностей</span>
              <span style={{ color: 'rgba(255,255,255,0.72)' }}>
                {enrichedScore.knownPairs}/{enrichedScore.totalPairs} пар известны
              </span>
              {enrichedScore.unknownPairs > 0 && (
                <span style={{ color: 'rgba(255,255,255,0.72)' }}>· {enrichedScore.unknownPairs} неизвестно</span>
              )}
            </div>
            {enrichedScore.unknownPairs > 0 && (
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 4, lineHeight: 1.4 }}>
                Неизвестные пары не штрафуют и не награждают — данных нет.
              </div>
            )}
          </div>

          {/* ─── Interaction matrix (clickable for deep-dive) ─── */}
          {validIds.length <= 8 && (
            <div style={{ ...cardStyle, overflowX: 'auto' }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.72)', marginBottom: 4 }}>
                Матрица совместимости (кликните ячейку для деталей)
              </div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginBottom: 6, lineHeight: 1.3 }}>
                Нажмите на ячейку, чтобы увидеть клинический механизм, дозировки, предупреждения и рекомендации по
                разделению.
              </div>
              <div style={{ display: 'inline-block' }}>
                <div style={{ display: 'grid', gridTemplateColumns: `40px repeat(${validIds.length}, 36px)`, gap: 0 }}>
                  <div style={{ padding: '2px', background: 'rgba(0,0,0,0.2)' }} />
                  {validIds.map((id, ci) => (
                    <div
                      key={ci}
                      style={{
                        padding: '2px',
                        background: 'rgba(0,0,0,0.2)',
                        fontSize: 9,
                        color: 'rgba(255,255,255,0.72)',
                        textAlign: 'center',
                        writingMode: validIds.length > 5 ? 'vertical-rl' : 'horizontal-tb',
                        transform: validIds.length > 5 ? 'rotate(180deg)' : 'none',
                        lineHeight: 1.1,
                        overflow: 'hidden',
                      }}
                    >
                      {shortN(id)}
                    </div>
                  ))}
                  {validIds.map((rowId, ri) => (
                    <React.Fragment key={ri}>
                      <div
                        style={{
                          padding: '2px 4px',
                          background: 'rgba(0,0,0,0.2)',
                          fontSize: 9,
                          color: 'rgba(255,255,255,0.72)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          overflow: 'hidden',
                        }}
                      >
                        {shortN(rowId)}
                      </div>
                      {validIds.map((colId, ci) => {
                        const cell = pairCell(rowId, colId);
                        const isDeep =
                          deepPair &&
                          ((deepPair.a === rowId && deepPair.b === colId) ||
                            (deepPair.a === colId && deepPair.b === rowId));
                        return (
                          <div
                            key={ci}
                            style={{
                              width: 36,
                              height: 36,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: cell ? CELL_COLOR(cell.type) + '15' : 'rgba(255,255,255,0.02)',
                              border: isDeep
                                ? `2px solid ${CELL_COLOR(cell?.type || '') || '#a855f7'}`
                                : '1px solid rgba(255,255,255,0.04)',
                              fontSize: 9,
                              color: cell ? CELL_COLOR(cell.type) : 'rgba(255,255,255,0.15)',
                              fontWeight: 700,
                              cursor: rowId !== colId ? 'pointer' : 'default',
                              boxShadow: isDeep ? `0 0 8px ${CELL_COLOR(cell?.type || '') || '#a855f7'}44` : 'none',
                            }}
                            onClick={() => {
                              if (rowId !== colId) {
                                setDeepPair(isDeep ? null : { a: rowId, b: colId });
                              }
                            }}
                            title={cell ? `${cell.aName}+${cell.bName}: ${cell.effect || ''}` : ''}
                          >
                            {cell ? CELL_EMOJI(cell.type) : '\u00b7'}
                          </div>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 4, fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>
                <span>
                  <span style={{ color: '#22c55e', fontWeight: 700 }}>{CELL_EMOJI('synergy')}</span> {t('синергия')}
                </span>
                <span>
                  <span style={{ color: '#fca5a5', fontWeight: 700 }}>{CELL_EMOJI('conflict')}</span> {t('конфликт')}
                </span>
                <span>
                  <span style={{ color: '#f59e0b', fontWeight: 700 }}>{CELL_EMOJI('caution')}</span> {t('осторожность')}
                </span>
                <span>
                  <span style={{ color: 'rgba(255,255,255,0.72)' }}>{'\u00b7'}</span> {t('неизвестно')}
                </span>
              </div>
            </div>
          )}

          {/* ─── DEEP-DIVE PAIR PANEL ─── */}
          {deepPair &&
            (() => {
              const detail = getPairDetail(deepPair.a, deepPair.b);
              if (!detail) return null;
              const {
                interId,
                pairRes,
                sharedMechs,
                enrich,
                confData,
                cautData,
                matrixEntry,
                allPairSyn,
                allPairConf,
              } = detail;
              const aName = resolveSubName(deepPair.a);
              const bName = resolveSubName(deepPair.b);
              // P1-17: цвет и подпись — из КУРИРУЕМОЙ пары матрицы, а не из
              // механизменного SynergyEngine (он не знает interactions: []).
              const matrixType = (matrixEntry as any)?.type as string | undefined;
              const matrixSeverity = (matrixEntry as any)?.severity as string | undefined;
              const isSyn = matrixType === 'synergy';
              const isConf = matrixType === 'conflict';
              const typeColor = isSyn
                ? '#22c55e'
                : isConf
                  ? '#ef4444'
                  : matrixType === 'caution'
                    ? '#f59e0b'
                    : '#94a3b8';
              const pairLabel = isSyn
                ? 'Синергия'
                : isConf
                  ? 'Конфликт'
                  : matrixType === 'caution'
                    ? 'Осторожно'
                    : 'Неизвестная пара';
              return (
                <div
                  style={{
                    background: typeColor + '08',
                    borderRadius: 12,
                    padding: 14,
                    border: `1px solid ${typeColor}25`,
                    marginBottom: 8,
                  }}
                >
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: typeColor }}>
                      {aName} + {bName}
                    </div>
                    <button
                      onClick={() => setDeepPair(null)}
                      style={{
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        color: 'rgba(255,255,255,0.72)',
                        borderRadius: 4,
                        padding: '2px 10px',
                        fontSize: 9,
                        cursor: 'pointer',
                      }}
                    >
                      Закрыть
                    </button>
                  </div>

                  {/* Score + level */}
                  <div style={{ display: 'flex', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: typeColor }}>
                      {pairLabel}
                      {matrixSeverity ? ` · ${matrixSeverity}` : ''}
                    </span>
                    {!matrixType && (
                      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)' }}>
                        данных о взаимодействии нет — не штраф и не бонус
                      </span>
                    )}
                    {matrixType && pairRes && (
                      <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>механизмы: {pairRes.score}</span>
                    )}
                    {interId && (
                      <span
                        style={{
                          fontSize: 9,
                          color: 'rgba(255,255,255,0.72)',
                          background: 'rgba(255,255,255,0.04)',
                          padding: '1px 5px',
                          borderRadius: 3,
                        }}
                      >
                        ID: {interId}
                      </span>
                    )}
                  </div>

                  {/* Enrichment data (clinical) */}
                  {enrich && (
                    <div style={{ marginBottom: 6 }}>
                      {enrich.riskDescription && (
                        <div
                          style={{
                            fontSize: 9,
                            color: isConf ? '#ef4444' : 'rgba(255,255,255,0.6)',
                            lineHeight: 1.4,
                            marginBottom: 4,
                            padding: '6px 8px',
                            borderRadius: 6,
                            background: 'rgba(239,68,68,0.04)',
                            border: '1px solid rgba(239,68,68,0.08)',
                          }}
                        >
                          {enrich.riskDescription}
                        </div>
                      )}
                      {enrich.parameters && (
                        <div
                          style={{
                            fontSize: 9,
                            color: '#60a5fa',
                            lineHeight: 1.4,
                            marginBottom: 4,
                            padding: '6px 8px',
                            borderRadius: 6,
                            background: 'rgba(96,165,250,0.04)',
                            border: '1px solid rgba(96,165,250,0.08)',
                          }}
                        >
                          {enrich.parameters}
                        </div>
                      )}
                      {enrich.mechanismRu?.length > 0 && (
                        <div
                          style={{
                            fontSize: 9,
                            color: '#a78bfa',
                            lineHeight: 1.3,
                            marginBottom: 4,
                            padding: '6px 8px',
                            borderRadius: 6,
                            background: 'rgba(168,85,247,0.04)',
                            border: '1px solid rgba(168,85,247,0.08)',
                          }}
                        >
                          <div style={{ fontWeight: 600, marginBottom: 2, fontSize: 9 }}>Клинические механизмы:</div>
                          {enrich.mechanismRu.map((m: string, i: number) => (
                            <div key={i} style={{ marginBottom: i < enrich.mechanismRu.length - 1 ? 2 : 0 }}>
                              {i + 1}. {m}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Shared mechanisms */}
                  {sharedMechs.length > 0 && !enrich && (
                    <div style={{ marginBottom: 6 }}>
                      <span style={{ fontSize: 9, color: '#a78bfa', fontWeight: 600 }}>Общие механизмы: </span>
                      <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>{sharedMechs.join(', ')}</span>
                    </div>
                  )}

                  {/* Conflict-specific data from display.ts */}
                  {confData && (
                    <div
                      style={{
                        marginBottom: 6,
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: 'rgba(239,68,68,0.04)',
                        border: '1px solid rgba(239,68,68,0.1)',
                      }}
                    >
                      <div style={{ fontSize: 9, fontWeight: 600, color: '#fca5a5', marginBottom: 2 }}>
                        Клинический механизм конфликта:
                      </div>
                      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>
                        {confData.mechanism}
                      </div>
                      {confData.separationAdvice && (
                        <div style={{ fontSize: 9, color: '#fbbf24', marginTop: 2, lineHeight: 1.3 }}>
                          {confData.separationAdvice}
                        </div>
                      )}
                    </div>
                  )}
                  {cautData && (
                    <div
                      style={{
                        marginBottom: 6,
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: 'rgba(245,158,11,0.04)',
                        border: '1px solid rgba(245,158,11,0.1)',
                      }}
                    >
                      <div style={{ fontSize: 9, fontWeight: 600, color: '#f59e0b', marginBottom: 2 }}>
                        Осторожность при комбинации:
                      </div>
                      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>
                        {cautData.effect}
                      </div>
                    </div>
                  )}

                  {/* Catalog-sourced synergy/conflict detail */}
                  {allPairSyn.length > 0 &&
                    !enrich &&
                    allPairSyn.map((s: any, i: number) => (
                      <div
                        key={i}
                        style={{
                          fontSize: 9,
                          color: '#22c55e',
                          padding: '4px 6px',
                          background: 'rgba(34,197,94,0.04)',
                          borderRadius: 4,
                          marginBottom: 4,
                        }}
                      >
                        <b>Синергия:</b> {s.effect || ''}
                        {s.mechanism ? ` — ${s.mechanism}` : ''}
                      </div>
                    ))}
                  {allPairConf.length > 0 &&
                    !confData &&
                    allPairConf.map((c: any, i: number) => (
                      <div
                        key={i}
                        style={{
                          fontSize: 9,
                          color: '#fca5a5',
                          padding: '4px 6px',
                          background: 'rgba(239,68,68,0.04)',
                          borderRadius: 4,
                          marginBottom: 4,
                        }}
                      >
                        <b>Конфликт:</b> {c.effect || ''}
                        {c.mechanism ? ` — ${c.mechanism}` : ''}
                      </div>
                    ))}

                  {/* Effect from matrix */}
                  {matrixEntry?.effect && !enrich && !confData && (
                    <div
                      style={{
                        fontSize: 9,
                        color: 'rgba(255,255,255,0.72)',
                        lineHeight: 1.3,
                        marginBottom: 4,
                        padding: '4px 6px',
                        background: 'rgba(255,255,255,0.02)',
                        borderRadius: 4,
                      }}
                    >
                      {matrixEntry.effect}
                    </div>
                  )}

                  {/* All Interactions data as fallback */}
                  {!enrich && !confData && !cautData && allPairSyn.length === 0 && allPairConf.length === 0 && (
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>
                      Подробных клинических данных по этой паре в каталоге нет. Используйте общую матрицу совместимости
                      выше.
                    </div>
                  )}
                </div>
              );
            })()}

          {/* ─── Conflicts & Cautions summary chip (inline, not duplicate of matrix) ─── */}
          {(conflictData.length > 0 || cautionData.length > 0) && (
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 0 }}>
              {conflictData.length > 0 && (
                <span
                  style={{
                    fontSize: 9,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: 'rgba(239,68,68,0.12)',
                    color: '#fca5a5',
                    fontWeight: 600,
                  }}
                >
                  {conflictData.length} конфликтов — см. матрицу выше
                </span>
              )}
              {cautionData.length > 0 && (
                <span
                  style={{
                    fontSize: 9,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: 'rgba(245,158,11,0.12)',
                    color: '#f59e0b',
                    fontWeight: 600,
                  }}
                >
                  {cautionData.length} осторожностей — см. матрицу выше
                </span>
              )}
            </div>
          )}

          {/* ─── Depletion warnings ─── */}
          <div style={{ ...cardStyle, borderColor: 'rgba(168,85,247,0.15)' }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#a855f7', marginBottom: 6 }}>
              Истощения и антагонизмы {depletionData.length > 0 ? `(${depletionData.length})` : ''}
            </div>
            {depletionData.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {depletionData.map((d, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'rgba(168,85,247,0.04)',
                      border: '1px solid rgba(168,85,247,0.1)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                      <span style={{ fontSize: 9, fontWeight: 600, color: '#fff' }}>
                        {resolveSubName(d.depleter)} → {resolveSubName(d.depleted)}
                      </span>
                      <span
                        style={{
                          fontSize: 9,
                          padding: '1px 5px',
                          borderRadius: 3,
                          background: d.severity === 'HIGH' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)',
                          color: d.severity === 'HIGH' ? '#ef4444' : '#f59e0b',
                          fontWeight: 600,
                        }}
                      >
                        {d.severity}
                      </span>
                    </div>
                    <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>{d.mechanism}</div>
                    <div style={{ fontSize: 9, color: '#60a5fa', lineHeight: 1.3, marginTop: 2 }}>
                      {d.recommendation}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
                Каскадов истощения по дозам из базы не найдено. Это не значит «безопасно»: проверяются только выбранные
                вещества и известные каскады.
              </div>
            )}
          </div>

          {/* ─── Cumulative load (E0.4: реальные мг + тип предела) ─── */}
          <div style={{ ...cardStyle, borderColor: 'rgba(96,165,250,0.15)' }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#60a5fa', marginBottom: 6 }}>
              Совокупная суточная нагрузка по нутриентам
            </div>
            <div style={{ fontSize: 9, color: '#fff', marginBottom: 6, lineHeight: 1.3 }}>
              Сумма по верхней границе дозы из базы. Твои фактические дозы хаб не знает — сумма честно подписана как «по
              базе», а не выдана за твою.
            </div>
            {cumulativeLoad.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {cumulativeLoad.map((l, i) => {
                  const lim = l.verdict.limit;
                  const denom = lim && lim.value > 0 ? lim.value : null;
                  const pct = denom ? Math.round((l.amountPerDay / denom) * 100) : 0;
                  const over = l.isOverUL;
                  const warn = l.verdict.color === 'warn';
                  const na = l.verdict.limitNotApplicable || l.verdict.kind === 'NotEstablished';
                  const accent = over ? '#ef4444' : warn ? '#f59e0b' : na ? '#a1a1aa' : '#60a5fa';
                  // Проход 32: единица — из предела, а не всегда «мг» (D3 и Se живут в мкг).
                  const unitRu = lim?.unit === 'mcg' ? 'мкг' : lim?.unit === 'iu' ? 'МЕ' : 'мг';
                  return (
                    <div
                      key={i}
                      style={{
                        padding: '5px 8px',
                        borderRadius: 6,
                        background: over ? 'rgba(239,68,68,0.04)' : 'rgba(96,165,250,0.02)',
                        border: `1px solid ${over ? 'rgba(239,68,68,0.1)' : 'rgba(96,165,250,0.06)'}`,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span style={{ fontSize: 9, fontWeight: 600, color: accent }}>{l.nutrient.toUpperCase()}</span>
                        <span style={{ fontSize: 9, color: accent, fontWeight: 600 }}>
                          {l.amountPerDay} {unitRu}
                          {denom ? ` / ${denom} ${unitRu}` : ''}
                          {over
                            ? ` — превышение UL`
                            : warn
                              ? ' — выше ориентира'
                              : na
                                ? l.verdict.limitNotApplicable
                                  ? ' — предел неприменим'
                                  : ' — UL не установлен'
                                : ` (${pct}%)`}
                        </span>
                      </div>
                      {denom != null && (
                        <div style={{ height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.04)', marginTop: 3 }}>
                          <div
                            style={{
                              width: Math.min(pct, 100) + '%',
                              height: '100%',
                              borderRadius: 2,
                              background: accent,
                            }}
                          />
                        </div>
                      )}
                      <div style={{ fontSize: 9, color: '#fff', marginTop: 2, lineHeight: 1.3 }}>
                        {l.verdict.message}
                      </div>
                      <div style={{ fontSize: 9, color: '#fff', marginTop: 2 }}>Источники: {l.sources.join(', ')}</div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: 9, color: '#fff', lineHeight: 1.3 }}>
                Нутриенты с известным пределом в выбранных веществах не найдены. Это НЕ значит «всё в норме» — вещества
                без идентифицированного нутриента (аминокислоты, ферменты, ботаники) здесь не оцениваются.
              </div>
            )}
          </div>

          {/* ─── CYP450 interactions ─── */}
          <div style={{ ...cardStyle, borderColor: 'rgba(139,92,246,0.15)' }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#8b5cf6', marginBottom: 6 }}>
              CYP450: карта ферментов
            </div>
            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginBottom: 6, lineHeight: 1.4 }}>
              Справочная карта «вещество → фермент». Направление (ингибитор / индуктор / субстрат) здесь не указано,
              поэтому это <b>не доказанное взаимодействие</b> — решения по лейблам/врачу.
            </div>
            {cypMap.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {cypMap.map((c, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 6,
                      background: 'rgba(139,92,246,0.04)',
                      border: '1px solid rgba(139,92,246,0.08)',
                    }}
                  >
                    <span style={{ fontSize: 9, fontWeight: 600, color: '#fff' }}>{c.name}</span>
                    <div style={{ display: 'flex', gap: 3, marginTop: 2, flexWrap: 'wrap' }}>
                      {c.enzymes.map((enz) => (
                        <span
                          key={enz}
                          style={{
                            fontSize: 9,
                            padding: '1px 6px',
                            borderRadius: 3,
                            background: 'rgba(139,92,246,0.15)',
                            color: '#a78bfa',
                            fontWeight: 600,
                          }}
                        >
                          {enz}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
                Совпадений в карте нет — это не значит, что взаимодействий нет: карта неполная.
              </div>
            )}
          </div>

          {/* ─── Pill burden ─── */}
          {pillBurden && (
            <div style={cardStyle}>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.72)', marginBottom: 4 }}>
                Таблеточная нагрузка (pill burden)
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                <span style={{ fontSize: 9, color: '#fff' }}>{pillBurden.total} веществ</span>
                <span
                  style={{
                    fontSize: 9,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background:
                      pillBurden.feasibility === 'optimal'
                        ? 'rgba(34,197,94,0.15)'
                        : pillBurden.feasibility === 'acceptable'
                          ? 'rgba(96,165,250,0.15)'
                          : pillBurden.feasibility === 'high'
                            ? 'rgba(245,158,11,0.15)'
                            : 'rgba(239,68,68,0.15)',
                    color:
                      pillBurden.feasibility === 'optimal'
                        ? '#22c55e'
                        : pillBurden.feasibility === 'acceptable'
                          ? '#60a5fa'
                          : pillBurden.feasibility === 'high'
                            ? '#f59e0b'
                            : '#ef4444',
                    fontWeight: 600,
                  }}
                >
                  {pillBurden.feasibility === 'optimal'
                    ? 'Оптимально'
                    : pillBurden.feasibility === 'acceptable'
                      ? 'Приемлемо'
                      : pillBurden.feasibility === 'high'
                        ? 'Высокая'
                        : 'Чрезмерная'}
                </span>
              </div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>{pillBurden.message}</div>
            </div>
          )}

          {/* ─── Organ load ─── */}
          <div style={cardStyle}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.72)', marginBottom: 6 }}>
              Органная нагрузка
            </div>
            {(() => {
              const ol = calcOrganLoad(validIds);
              return (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                  {(['hepatic', 'renal', 'cardio', 'cns', 'gi'] as const).map((k) => {
                    const o = ol[k];
                    if (!o) return null;
                    const c = o.score >= 3 ? '#ef4444' : o.score >= 2 ? '#f59e0b' : '#22c55e';
                    return (
                      <div
                        key={k}
                        style={{
                          padding: '8px 4px',
                          borderRadius: 10,
                          background: c + '08',
                          border: `1px solid ${c}18`,
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginBottom: 2 }}>
                          {ORGANS_H[k].label}
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: c }}>{o.score}/5</div>
                        <div style={{ height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.04)', marginTop: 4 }}>
                          <div
                            style={{ width: (o.score / 5) * 100 + '%', height: '100%', borderRadius: 2, background: c }}
                          />
                        </div>
                        {o.items.length > 0 && (
                          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 4, lineHeight: 1.2 }}>
                            {o.items.join(', ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* ─── Timing recommendations (from display.ts) ─── */}
          {specialInstr.length > 0 ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(96,165,250,0.04)',
                border: '1px solid rgba(96,165,250,0.1)',
                marginBottom: 8,
              }}
            >
              <div style={{ fontSize: 9, fontWeight: 700, color: '#60a5fa', marginBottom: 4 }}>{t('Режим приёма')}</div>
              {specialInstr.map((t, i) => (
                <div key={i} style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4, marginBottom: 2 }}>
                  {t}
                </div>
              ))}
            </div>
          ) : (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(96,165,250,0.02)',
                border: '1px solid rgba(96,165,250,0.04)',
                marginBottom: 8,
              }}
            >
              <div style={{ fontSize: 9, fontWeight: 700, color: '#60a5fa', marginBottom: 4 }}>{t('Режим приёма')}</div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
                Специальных инструкций по режиму приёма для выбранной комбинации не требуется. Соблюдайте стандартные
                правила: с едой, запивая водой.
              </div>
            </div>
          )}

          {/* ─── Synergy suggestions ─── */}
          {suggestions.length > 0 ? (
            <div style={cardStyle}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#a855f7', marginBottom: 6 }}>
                Рекомендации для усиления синергии
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {suggestions.map((sug: any, si: number) => (
                  <div
                    key={si}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'rgba(168,85,247,0.06)',
                      border: '1px solid rgba(168,85,247,0.15)',
                    }}
                  >
                    <button
                      onClick={() => {
                        if (!interactIds.includes(sug.id) && interactIds.length < 10) {
                          const ei = interactIds.findIndex((x) => !x);
                          if (ei >= 0) updateSlot(ei, sug.id);
                          else setInteractIds([...interactIds, sug.id]);
                        }
                      }}
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        fontSize: 9,
                        cursor: 'pointer',
                        background: 'rgba(168,85,247,0.15)',
                        border: '1px solid rgba(168,85,247,0.3)',
                        color: '#a855f7',
                        fontWeight: 700,
                      }}
                    >
                      + Добавить
                    </button>
                    <span style={{ fontSize: 9, fontWeight: 600, color: '#fff', minWidth: 50 }}>{sug.name}</span>
                    <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', flex: 1 }}>
                      {sug.synergiesWith.length} синергий:{' '}
                      {sug.synergiesWith
                        .slice(0, 3)
                        .map((x: string) => resolveSubName(x))
                        .join(', ')}
                    </span>
                    <span
                      style={{
                        fontSize: 9,
                        padding: '1px 5px',
                        borderRadius: 3,
                        background: 'rgba(168,85,247,0.15)',
                        color: '#a855f7',
                        fontWeight: 700,
                      }}
                    >
                      {sug.score}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ ...cardStyle, borderColor: 'rgba(168,85,247,0.06)' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#a855f7', marginBottom: 6 }}>
                Рекомендации для усиления синергии
              </div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>
                Для выбранной комбинации не найдено дополнительных веществ, существенно усиливающих синергию. Текущий
                набор сбалансирован.
              </div>
            </div>
          )}

          {/* ─── Conclusion (summary only, refer to sections above) ─── */}
          {(() => {
            const criticalCount = enrichedMatrix.filter(
              (m: any) => m.type === 'conflict' && m.severity === 'HIGH',
            ).length;
            const isScore = enrichedScore.score >= 60;
            const lines: string[] = [
              enrichedScore.score >= 80
                ? 'Совместимость высокая'
                : enrichedScore.score >= 60
                  ? 'Совместимость умеренная'
                  : enrichedScore.score >= 45
                    ? 'Совместимость низкая — пересмотр'
                    : 'Рискованная комбинация — замена компонентов',
            ];
            if (criticalCount > 0)
              lines.push(
                `⛔ ${ruAdjCount(criticalCount, RU_ADJ_CRITICAL_M, RU_CONFLICTS)} — разделить приём ≥4 ч или заменить`,
              );
            if (depletionData.length > 0)
              lines.push(`${ruCount(depletionData.length, RU_DEPLETIONS)} — см. карточку выше`);
            if (cypMap.length > 0) lines.push(`${cypMap.length} веществ влияют на CYP450 — см. карточку выше`);
            if (labMonitor.length > 0)
              lines.push(`${ruCount(labMonitor.length, RU_MARKERS)} к мониторингу — см. карточку ниже`);
            if (lines.length < 2) lines.push('Дополнительных мер не требуется');
            return (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: isScore ? 'rgba(34,197,94,0.03)' : 'rgba(239,68,68,0.03)',
                  border: `1px solid ${isScore ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)'}`,
                  marginBottom: 8,
                }}
              >
                <div style={{ fontSize: 9, fontWeight: 700, color: isScore ? '#22c55e' : '#ef4444', marginBottom: 2 }}>
                  Заключение
                </div>
                {lines.map((l, i) => (
                  <div key={i} style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.5 }}>
                    {l}
                  </div>
                ))}
              </div>
            );
          })()}

          {/* ─── Lab Monitoring ─── */}
          <div
            style={{
              ...cardStyle,
              borderColor: labMonitor.length > 0 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)',
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.72)', marginBottom: 8 }}>
              Мониторинг анализов
            </div>
            {labMonitor.length > 0 ? (
              <>
                <div style={{ marginBottom: 6, fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>
                  На основе выбранных веществ определены следующие маркеры для лабораторного контроля. При отклонениях —
                  смотреть тиер-рекомендации и раздел конфликтов выше.
                </div>
                {(() => {
                  const groups: Record<string, LabMon[]> = {};
                  for (const item of labMonitor) {
                    const sys = item.system || 'metabolic';
                    if (!groups[sys]) groups[sys] = [];
                    groups[sys].push(item);
                  }
                  return SYSTEM_ORDER.filter((sys) => groups[sys]).map((sys) => {
                    const items = groups[sys];
                    const critical = items.filter((i) => i.tier3).length;
                    const hasTiers = items.some((i) => i.tier1 || i.tier2 || i.tier3);
                    return (
                      <div key={sys} style={{ marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                          <span style={{ fontSize: 12 }}>{SYSTEM_ICONS[sys] || ''}</span>
                          <span style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.7)' }}>
                            {SYSTEM_LABELS[sys] || sys}
                          </span>
                          <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginLeft: 4 }}>
                            {items.length} маркеров
                          </span>
                          {critical > 0 && (
                            <span
                              style={{
                                fontSize: 9,
                                padding: '1px 5px',
                                borderRadius: 4,
                                background: 'rgba(239,68,68,0.2)',
                                color: '#fca5a5',
                              }}
                            >
                              ⛔ {critical}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {items.map((item, ii) => (
                            <div
                              key={ii}
                              style={{
                                padding: '5px 7px',
                                borderRadius: 6,
                                background: 'rgba(255,255,255,0.02)',
                                border: '1px solid rgba(255,255,255,0.04)',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  marginBottom: 1,
                                }}
                              >
                                <span style={{ fontSize: 9, fontWeight: 600, color: '#fff' }}>{item.markerRu}</span>
                                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                  <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', whiteSpace: 'nowrap' }}>
                                    {item.when}
                                  </span>
                                  {item.target && (
                                    <span
                                      style={{
                                        fontSize: 9,
                                        padding: '1px 4px',
                                        borderRadius: 3,
                                        background: 'rgba(34,197,94,0.12)',
                                        color: '#4ade80',
                                      }}
                                    >
                                      {item.target}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div
                                style={{
                                  fontSize: 9,
                                  color: item.condition.includes('↑')
                                    ? '#f59e0b'
                                    : item.condition.includes('↓')
                                      ? '#22c55e'
                                      : 'rgba(255,255,255,0.5)',
                                  lineHeight: 1.3,
                                }}
                              >
                                {item.condition}
                              </div>
                              <div
                                style={{
                                  fontSize: 9,
                                  color: 'rgba(255,255,255,0.72)',
                                  lineHeight: 1.3,
                                  marginTop: 1,
                                }}
                              >
                                {item.note}
                              </div>
                              {hasTiers && (item.tier1 || item.tier2 || item.tier3) && (
                                <div style={{ display: 'flex', gap: 3, marginTop: 2, flexWrap: 'wrap' }}>
                                  {item.tier1 && (
                                    <span
                                      style={{
                                        fontSize: 9,
                                        padding: '1px 4px',
                                        borderRadius: 3,
                                        background: 'rgba(251,191,36,0.1)',
                                        color: '#fbbf24',
                                        border: '1px solid rgba(251,191,36,0.15)',
                                      }}
                                    >
                                      &#9650; {item.tier1}
                                    </span>
                                  )}
                                  {item.tier2 && (
                                    <span
                                      style={{
                                        fontSize: 9,
                                        padding: '1px 4px',
                                        borderRadius: 3,
                                        background: 'rgba(239,68,68,0.1)',
                                        color: '#fca5a5',
                                        border: '1px solid rgba(239,68,68,0.15)',
                                      }}
                                    >
                                      &#9650;&#9650; {item.tier2}
                                    </span>
                                  )}
                                  {item.tier3 && (
                                    <span
                                      style={{
                                        fontSize: 9,
                                        padding: '1px 4px',
                                        borderRadius: 3,
                                        background: 'rgba(239,68,68,0.2)',
                                        color: '#fff',
                                        border: '1px solid #ef4444',
                                      }}
                                    >
                                      ⛔ {item.tier3}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  });
                })()}
              </>
            ) : (
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.3 }}>
                Для выбранных веществ нет специализированных маркеров мониторинга. Рекомендуется стандартный контроль:
                АЛТ, АСТ, ГГТ, креатинин, липидограмма, HCT — каждые 4-8 нед.
              </div>
            )}
          </div>

          {/* ─── Monographs ─── */}
          <div style={cardStyle}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.72)', marginBottom: 8 }}>
              Монографии веществ
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {validIds.map((id) => (
                <MonographCard key={id} id={id} />
              ))}
            </div>
          </div>
        </>
      )}

      {/* ════════════════ INTERACTIONS BROWSER ════════════════ */}
      {mergedInteractions.length > 0 && (
        <div style={cardStyle}>
          <button
            onClick={() => setBrowseOpen(!browseOpen)}
            style={{
              width: '100%',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: 0,
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: '#fff',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b' }}>{t('Справочник взаимодействий')}</span>
              <span
                style={{
                  fontSize: 9,
                  color: 'rgba(255,255,255,0.72)',
                  background: 'rgba(255,255,255,0.04)',
                  padding: '1px 6px',
                  borderRadius: 4,
                }}
              >
                {validIds.length > 0
                  ? `${browseFiltered.length} из ${mergedInteractions.length}`
                  : mergedInteractions.length}
              </span>
            </div>
            <span
              style={{
                fontSize: 10,
                color: '#f59e0b',
                transition: 'transform 0.2s',
                transform: browseOpen ? 'rotate(180deg)' : 'none',
              }}
            >
              v
            </span>
          </button>
          {browseOpen && (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <div style={{ flex: 1 }}>
                  <input
                    value={browseSearch}
                    onChange={(e) => setBrowseSearch(e.target.value)}
                    placeholder={t('Поиск по веществу или эффекту...')}
                    style={{ ...inputBase, padding: '6px 8px', fontSize: 9 }}
                  />
                </div>
                <select
                  value={browseSeverity}
                  onChange={(e) => setBrowseSeverity(e.target.value)}
                  style={{ ...inputBase, width: 100, padding: '6px 8px', fontSize: 9, appearance: 'none' }}
                >
                  <option value="all">{t('Все')}</option>
                  <option value="HIGH">{t('Высокая')}</option>
                  <option value="MEDIUM">{t('Средняя')}</option>
                  <option value="LOW">{t('Низкая')}</option>
                </select>
              </div>
              <div style={{ maxHeight: 400, overflowY: 'auto', paddingRight: 2 }}>
                {browseFiltered.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255,255,255,0.72)', fontSize: 9 }}>
                    Ничего не найдено
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {browseFiltered.slice(0, 100).map((item: any, idx: number) => {
                      const aName = resolveSubName(item.substanceA) || item.substanceA || '?';
                      const bName = resolveSubName(item.substanceB) || item.substanceB || '?';
                      const typeColor =
                        item.type === 'synergy' ? '#22c55e' : item.type === 'conflict' ? '#ef4444' : '#f59e0b';
                      const sevColor =
                        item.severity === 'HIGH' ? '#ef4444' : item.severity === 'MEDIUM' ? '#f59e0b' : '#22c55e';
                      const enrich = enrichmentData[item.interactionId];
                      return (
                        <div
                          key={item.interactionId || idx}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 8,
                            background: typeColor + '08',
                            border: '1px solid ' + typeColor + '15',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginBottom: 2,
                            }}
                          >
                            <span style={{ fontSize: 9, fontWeight: 700, color: '#fff' }}>
                              {aName} + {bName}
                            </span>
                            <span
                              style={{
                                fontSize: 9,
                                padding: '1px 5px',
                                borderRadius: 3,
                                background: sevColor + '22',
                                color: sevColor,
                                fontWeight: 600,
                              }}
                            >
                              {item.severity}
                            </span>
                          </div>
                          {item.effect && (
                            <div style={{ fontSize: 9, color: typeColor, lineHeight: 1.3, marginBottom: 2 }}>
                              {item.effect}
                            </div>
                          )}
                          {enrich?.mechanismRu?.length > 0 && (
                            <div style={{ fontSize: 9, color: '#a78bfa', lineHeight: 1.2 }}>
                              {enrich.mechanismRu.slice(0, 2).join('; ')}
                            </div>
                          )}
                          {enrich?.riskDescription && (
                            <div
                              style={{
                                fontSize: 9,
                                color: '#fca5a5',
                                lineHeight: 1.2,
                                marginTop: 2,
                                background: 'rgba(239,68,68,0.06)',
                                padding: '3px 6px',
                                borderRadius: 4,
                              }}
                            >
                              {enrich.riskDescription}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {browseFiltered.length > 100 && (
                      <div style={{ textAlign: 'center', padding: 8, color: 'rgba(255,255,255,0.72)', fontSize: 9 }}>
                        Показано первые 100 из {browseFiltered.length}. Уточните поиск.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ──────────────── MONOGRAPH CARD ──────────────── */
const MonographCard: React.FC<{ id: string }> = ({ id }) => {
  const [open, setOpen] = useState(false);
  const entry = SUPPORT_CATALOG_DATA[id] || SUPPORT_CATALOG_DATA[id.toUpperCase()];
  if (!entry) return null;
  const name = entry.nameRu || entry.name || id;
  const tierColor: Record<string, string> = {
    core: '#00e68a',
    standard: '#60a5fa',
    advanced: '#a78bfa',
    specialty: '#f59e0b',
  };
  return (
    <div
      style={{
        borderRadius: 8,
        background: 'rgba(255,255,255,0.012)',
        border: '1px solid rgba(255,255,255,0.04)',
        overflow: 'hidden',
      }}
    >
      <div
        onClick={() => setOpen(!open)}
        style={{ padding: '6px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
      >
        <span style={{ fontSize: 9, fontWeight: 700, color: '#00e68a' }}>{name}</span>
        {entry.tier && (
          <span
            style={{
              fontSize: 9,
              padding: '1px 5px',
              borderRadius: 3,
              background: (tierColor[entry.tier] || 'rgba(255,255,255,0.4)') + '22',
              color: tierColor[entry.tier] || 'rgba(255,255,255,0.4)',
              fontWeight: 600,
            }}
          >
            {entry.tier}
          </span>
        )}
        <span style={{ marginLeft: 'auto', fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>
          {open ? '\u25b2' : '\u25bc'}
        </span>
      </div>
      {open && (
        <div style={{ padding: '0 8px 8px', fontSize: 9, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
          {entry.description && <div style={{ marginBottom: 3 }}>{entry.description}</div>}
          {entry.mechanisms?.length > 0 && (
            <div style={{ marginBottom: 2 }}>
              <span style={{ color: '#a78bfa', fontWeight: 600 }}>Механизмы: </span>
              {entry.mechanisms.join(', ')}
            </div>
          )}
          {entry.contraindications?.length > 0 && (
            <div style={{ marginBottom: 2 }}>
              <span style={{ color: '#fca5a5', fontWeight: 600 }}>Противопоказания: </span>
              {entry.contraindications.join('; ')}
            </div>
          )}
          {entry.sideEffects?.length > 0 && (
            <div style={{ marginBottom: 2 }}>
              <span style={{ color: '#f59e0b', fontWeight: 600 }}>Побочные: </span>
              {entry.sideEffects.join(', ')}
            </div>
          )}
          {(entry.specialInstructions?.length ?? 0) > 0 && (
            <div style={{ marginBottom: 2 }}>
              <span style={{ color: '#60a5fa', fontWeight: 600 }}>Указания: </span>
              {(entry.specialInstructions || []).join(' - ')}
            </div>
          )}
          {entry.monitoring?.length > 0 && (
            <div>
              <span style={{ color: '#22c55e', fontWeight: 600 }}>Мониторинг: </span>
              {(entry.monitoring || [])
                .map((m: any) => (typeof m === 'string' ? m : `${m.what || ''} (${m.when || ''})`))
                .join('; ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
