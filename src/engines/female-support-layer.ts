/**
 * female-support-layer.ts — женский слой подбора поддержки (этап «женский слой», B).
 *
 * Принципы:
 *  - Активируется ТОЛЬКО при ctx.sex === 'female' И активном курсе (ctx.onCourse).
 *  - УСИЛИВАЕТ мужской набор: добавляет женские позиции поверх, ничего не удаляя
 *    и не понижая. Дедуп по canonId — если позицию уже взяла мужская ветка, не дублируем.
 *    ЕДИНСТВЕННОЕ исключение: жёсткий гейт HCT ≥48% вычищает ЖЕЛЕЗО (если lab-tier
 *    добавил его по низкому ферритину) — safety-правило плана FEMALE-ONCYCLE-PRO.
 *  - Уважает TOTAL_LIMIT и CATEGORY_LIMITS уровня (не раздувает план сверх лимита).
 *  - НИКОГДА не мутирует входной rec — кэш resolvePlan хранит базовую рекомендацию,
 *    поэтому возвращается новый объект (мужской путь возвращается тем же объектом).
 *  - Контур: общее усиление (vitex/инозитол) + BONE-набор (Ca/D3/K2/Mg, ACOG/Triad-2025)
 *    + лаб-гейтед позиции (железо — только ферритин <30 И HCT <48; без анализов тихо).
 *
 * Источник позиций: docs/FEMALE_AAS_PROTOCOLS.md (§5) + docs/FEMALE-ONCYCLE-PRO-PLAN.md
 * (железо: AAFP 2025 / Stoffel-Moretti / BJSM 2025; кости: Triad-2025 update, ACOG).
 */
import type { MapperCtx, SupportRecommendation, RecommendedSub } from './tz-mapper-engine';
import type { TzCategory } from './tz-bridge-mechanism';
import { TOTAL_LIMIT, CATEGORY_LIMITS } from './tz-bridge-mechanism';
import type { TzMechId } from './tz-bridge-marker';
import { canonId } from './support-plan/shared-constants';
import { PHARMA_DB } from '../core/constants';

export interface FemaleLayerSub {
  substanceId: string;
  nameRu: string;
  category: TzCategory;
  k: number;
  q: 'A' | 'B' | 'C';
  reason: string;
  mechsCovered: TzMechId[];
  priority: 1 | 2 | 3 | 4;
  /** Лаб-гейт условных позиций: без подтверждённого показания — тихо пропускается. */
  labGate?: (labs: Record<string, number> | undefined) => boolean;
}

/**
 * ГЕЙТ ЖЕЛЕЗА (жёсткий): железо добавляется ТОЛЬКО когда подтверждён дефицит
 * (ферритин <30 нг/мл) И нет риска гипервязкости (HCT <48%). Без анализов —
 * тихо ничего (мужской путь не затрагивается: слой активен только sex=female).
 * Источники: AAFP 2025 (ферритин <30 у атлеток), BJSM 2025 (в/в при <20),
 * плановый гейт курса — HCT ≥48% стоп (ААС стимулируют эритропоэз).
 */
export function femaleIronGate(labs: Record<string, number> | undefined): boolean {
  if (!labs || typeof labs !== 'object') return false;
  const ferritin = labs['FERRITIN'];
  const rawHct = labs['HEMATOCRIT'] ?? labs['HCT'];
  const hct = typeof rawHct === 'number' && Number.isFinite(rawHct)
    ? (rawHct > 0 && rawHct < 1 ? rawHct * 100 : rawHct)
    : undefined;
  const hgb = labs['HEMOGLOBIN'] ?? labs['HGB'];
  return (
    typeof ferritin === 'number' && Number.isFinite(ferritin) && ferritin > 0 && ferritin < 30 &&
    typeof hct === 'number' && Number.isFinite(hct) && hct > 0 && hct < 48 &&
    (typeof hgb !== 'number' || !Number.isFinite(hgb) || hgb < 150)
  );
}

/**
 * Женские усилители (OTC, не рецептурные): гормональный баланс и яичниковая функция.
 * Рецептурные женские позиции (спиронолактон/каберголин) НЕ добавляются автоматически —
 * остаются флагами «только врач» (см. femaleFlags протокола «Женщины и ААС»).
 */
export const FEMALE_LAYER_SUBS: FemaleLayerSub[] = [
  {
    substanceId: 'vitex',
    nameRu: 'Витекс (прутняк)',
    category: 'hormonal',
    k: 0.1,
    q: 'B',
    reason: '♀ Женский слой: гормональный баланс, D2-агонист (пролактин↓), поддержка цикла (усиление поверх мужского набора)',
    mechsCovered: ['cns4' as TzMechId],
    priority: 2,
  },
  {
    substanceId: 'inositol',
    nameRu: 'Инозитол (мио)',
    category: 'neuroprotector',
    k: 0.05,
    q: 'C',
    reason: '♀ Женский слой: яичниковая функция и чувствительность к инсулину (доказан при СПКЯ); успокоение ЦНС',
    mechsCovered: ['cns1' as TzMechId],
    priority: 3,
  },
  {
    substanceId: 'folate',
    nameRu: 'Фолиевая кислота (метилфолат)',
    category: 'vitamin',
    k: 0.08,
    q: 'A',
    reason: '♀ Критична при планировании беременности; профилактика дефектов нервной трубки (400-800 мкг/сут)',
    mechsCovered: ['hem1' as TzMechId],
    priority: 2,
  },
  {
    substanceId: 'vitamin_b6',
    nameRu: 'Витамин B6 (пиридоксин)',
    category: 'vitamin',
    k: 0.06,
    q: 'B',
    reason: '♀ Предменструальные симптомы, синтез серотонина/ГАМК; 10-25 мг/сут (не более 100 мг — нейротоксичность)',
    mechsCovered: ['cns1' as TzMechId],
    priority: 3,
  },
  {
    substanceId: 'astaxanthin',
    nameRu: 'Астаксантин',
    category: 'cardioprotector',
    k: 0.12,
    q: 'A',
    reason: '♀ Воспаление, эндотелий и защита мембран/липидов (вместо слепой Омега-3)',
    mechsCovered: ['cv1' as TzMechId, 'cns1' as TzMechId],
    priority: 2,
  },
  {
    substanceId: 'probiotics',
    nameRu: 'Пробиотики (Lactobacillus/Bifidobacterium)',
    category: 'antiinflam',
    k: 0.04,
    q: 'B',
    reason: '♀ Микрофлора, иммунитет, синтез витаминов; 10-50 млрд КОЕ/сут',
    mechsCovered: ['immune1' as TzMechId],
    priority: 4,
  },
];

/**
 * BONE-набор (ACOG / Triad-2025): профилактика потери BMD при ААС + дефиците E2.
 * Добавляется всем женщинам на курсе (дедуп с мужским набором); решение — врач.
 */
export const FEMALE_BONE_SUBS: FemaleLayerSub[] = [
  {
    substanceId: 'calcium',
    nameRu: 'Кальций',
    category: 'mineral',
    k: 0.05,
    q: 'A',
    reason: '♀ Костная защита: Ca 1000–1500 мг/сут при ААС-дефиците E2/аменорее (с D3+K2, ≤500 мг за приём)',
    mechsCovered: ['hem5' as TzMechId],
    priority: 2,
  },
  {
    substanceId: 'vitamin_d3',
    nameRu: 'Витамин D3',
    category: 'vitamin',
    k: 0.1,
    q: 'A',
    reason: '♀ Костная защита: 25-OH D 30–50 нг/мл, всасывание кальция (титрация при дефиците — врач)',
    mechsCovered: ['ren2' as TzMechId],
    priority: 2,
  },
  {
    substanceId: 'vitamin_k2',
    nameRu: 'Витамин K2 (MK-7)',
    category: 'vitamin',
    k: 0.08,
    q: 'B',
    reason: '♀ Костная защита: γ-карбоксилирование остеокальцина — направляет Ca в кость, не в сосуды',
    mechsCovered: ['cv2' as TzMechId],
    priority: 3,
  },
  {
    substanceId: 'magnesium',
    nameRu: 'Магний (бисглицинат)',
    category: 'mineral',
    k: 0.35,
    q: 'A',
    reason: '♀ Костная защита: минерализация кости + сон/ГАМК при подготовке (кросс-кап 800 мг/сут)',
    mechsCovered: ['cv5' as TzMechId],
    priority: 2,
  },
];

/**
 * Лаб-гейтед позиции: добавляются ТОЛЬКО при подтверждённом анализе.
 * Железо — никогда при HCT ≥48% (риск гипервязкости на ААС-курсе).
 */
export const FEMALE_LAB_GATED_SUBS: FemaleLayerSub[] = [
  {
    substanceId: 'iron_bisglycinate',
    nameRu: 'Железо бисглицинат (по анализам)',
    category: 'hematologic',
    k: 0.1,
    q: 'B',
    reason: '♀ Железо по анализам: ферритин <30 и HCT <48 — дефицит подтверждён, гипервязкости нет. Без анализов не добавляется',
    mechsCovered: ['hem1' as TzMechId],
    priority: 3,
    labGate: femaleIronGate,
  },
];

/** Полный контур женского слоя (общее усиление + кости + лаб-гейтед) — единый источник для тестов. */
export const FEMALE_ALL_LAYER_SUBS: FemaleLayerSub[] = [
  ...FEMALE_LAYER_SUBS,
  ...FEMALE_BONE_SUBS,
  ...FEMALE_LAB_GATED_SUBS,
];

/**
 * Фазовый учё менструального цикла: в лютеиновой фазе усиливаются Ca/Mg (ПМС),
 * в фолликулярной — омега-3/адаптогены. Возвращает модификаторы приоритета.
 */
export interface FemaleCyclePhase {
  phase: 'follicular' | 'ovulation' | 'luteal' | 'menstrual';
  weekOfCycle: number;
  note: string;
  boostSubs: string[];
}

export function detectFemaleCyclePhase(cycleDay?: number): FemaleCyclePhase {
  if (typeof cycleDay !== 'number' || !Number.isFinite(cycleDay) || cycleDay < 1) {
    return { phase: 'follicular', weekOfCycle: 1, note: 'Фаза цикла не указана — базовая поддержка', boostSubs: [] };
  }
  if (cycleDay <= 7) return { phase: 'menstrual', weekOfCycle: 1, note: 'Менструация: железо (строго по ферритину <30 и HCT <48%), астаксантин, магний', boostSubs: ['magnesium', 'astaxanthin'] };
  if (cycleDay <= 14) return { phase: 'follicular', weekOfCycle: 2, note: 'Фолликулярная фаза: астаксантин, адаптогены', boostSubs: ['astaxanthin', 'vitex'] };
  if (cycleDay <= 21) return { phase: 'luteal', weekOfCycle: 3, note: 'Лютеиновая фаза: Ca/Mg (ПМС), B6, вода', boostSubs: ['calcium', 'magnesium', 'vitamin_b6'] };
  return { phase: 'luteal', weekOfCycle: 4, note: 'Поздняя лютеиновая: Ca/Mg, сон', boostSubs: ['calcium', 'magnesium'] };
}

/** Предупреждения о вирилизации — активные при наличии курса. */
export function femaleVirilizationWarnings(activeDrugs: string[]): string[] {
  const warnings: string[] = [];
  const hasAAS = activeDrugs.some(d => {
    const entry = PHARMA_DB[d];
    if (!entry) return false;
    const cls = (entry.class || '').toLowerCase();
    return cls.includes('aas') || cls.includes('testosterone') || cls.includes('trenbolone') ||
           cls.includes('nandrolone') || cls.includes('oxandrolone') || cls.includes('stanozolol') ||
           cls.includes('anabolic') || ((entry.pd?.AR_affinity ?? 0) > 0);
  });
  if (!hasAAS) return warnings;
  warnings.push('⚠️ Вирилизация: при изменении голоса/росте волос на лице — отмена ААС, консультация эндокринолога.');
  warnings.push('⚠️ Контрацепция обязательна на курсе — риск тератогенности.');
  warnings.push('⚠️ Тест на беременность перед началом курса (ACOG).');
  return warnings;
}

export interface FemaleLayerResult {
  /** Добавленные женским слоем позиции (id) */
  added: string[];
  /** Человекочитаемые имена добавленного (для баннера UI; fallback — added) */
  labels?: string[];
  /** Женские флаги риска (вирилизация/противопоказания) */
  flags: string[];
  /** Исключённые жёстким гейтом позиции (железо при HCT ≥48) — для честного UI */
  removed?: string[];
}

/** Семейство железа (все формы/алиасы lab-tier и скирм-путей). */
export const IRON_FAMILY_IDS = new Set<string>([
  'iron', 'iron_bisglycinate', 'iron_sulfate', 'iron_fumarate', 'iron_lipofer', 'iron_supplement',
]);

/** Подтверждённый HCT ≥48% (в % или долях 0.48+) — гейт: железо нельзя. */
export function hctAtOrAbove48(labs: Record<string, number> | undefined): boolean {
  if (!labs || typeof labs !== 'object') return false;
  const raw = labs['HEMATOCRIT'] ?? labs['HCT'];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return false;
  const hct = raw > 0 && raw < 1 ? raw * 100 : raw;
  return hct >= 48;
}

const MALE_ONLY_FOR_FEMALE = new Set([
  'hcg', 'anastrozole', 'letrozole', 'exemestane', 'tadalafil',
  'saw_palmetto', 'finasteride', 'dutasteride', 'clomiphene', 'enclomiphene',
]);

/** Базовые предупреждения для женщин (показываются всегда при sex=female). */
export function femaleBaseWarnings(): string[] {
  return [
    '⚠️ Контрацепция обязательна на курсе — риск тератогенности.',
    '⚠️ Тест на беременность перед началом курса (ACOG).',
  ];
}

/**
 * Применяет женский слой к рекомендации на ЛЮБОЙ фазе (если ctx.sex === 'female').
 */
export function applyFemaleSupport(rec: SupportRecommendation, ctx: MapperCtx): SupportRecommendation {
  if (!rec) return rec;
  if (ctx?.sex !== 'female') return rec;

  // 0. Жёсткая женская фильтрация:
  //    - мужские препараты (hCG, AI, tadalafil, saw_palmetto, финастерид/дутастерид, SERMs)
  //    - омега-3 без гипертриглицеридемии >1.7
  //    - железо при HCT ≥48%, Hb ≥150 или ферритине ≥30
  const removed: string[] = [];
  const tgVal = ctx.labs?.['TG'] ?? ctx.labs?.['TRIGLYCERIDES'];
  const allowEpaForTg = typeof tgVal === 'number' && tgVal > 1.7;
  const hgbVal = ctx.labs?.['HEMOGLOBIN'] ?? ctx.labs?.['HGB'];
  const ferritinVal = ctx.labs?.['FERRITIN'];
  const blockIron =
    hctAtOrAbove48(ctx.labs) ||
    (typeof hgbVal === 'number' && Number.isFinite(hgbVal) && hgbVal >= 150) ||
    (typeof ferritinVal === 'number' && Number.isFinite(ferritinVal) && ferritinVal >= 30);

  const baseSubs = rec.subs.filter((s) => {
    const c = canonId(s.substanceId);
    if (MALE_ONLY_FOR_FEMALE.has(c)) {
      removed.push(c);
      return false;
    }
    if (c === 'omega3' && !allowEpaForTg) {
      removed.push(c);
      return false;
    }
    if (IRON_FAMILY_IDS.has(c) && blockIron) {
      removed.push(c);
      return false;
    }
    return true;
  });

  // Натуральный женский профиль (вне курса): если опасные позиции не удалялись,
  // не навязываем курсовой слой и сохраняем исходный объект без мутации.
  if (!ctx?.onCourse && removed.length === 0) {
    return rec;
  }

  const existing = new Set(baseSubs.map((s) => canonId(s.substanceId)));
  const subs: RecommendedSub[] = [...baseSubs];
  const added: string[] = [];

  const categoryCount = new Map<string, number>();
  for (const s of baseSubs) categoryCount.set(s.category, (categoryCount.get(s.category) || 0) + 1);

  const SUPPORT_LEVELS: ReadonlyArray<string> = ['base', 'medium', 'max', 'manual'];
  const lvl = SUPPORT_LEVELS.includes(String(ctx.level)) ? (ctx.level as 'base' | 'medium' | 'max' | 'manual') : 'medium';

  const pool = ctx?.onCourse
    ? FEMALE_ALL_LAYER_SUBS
    : [...FEMALE_LAYER_SUBS, ...FEMALE_LAB_GATED_SUBS];

  for (const layer of pool) {
    if (layer.labGate && !layer.labGate(ctx.labs)) continue;
    if (existing.has(canonId(layer.substanceId))) continue;
    const totalLimit = TOTAL_LIMIT[lvl] ?? 20;
    if (subs.length >= totalLimit) break;
    const catLimit = CATEGORY_LIMITS[lvl]?.[layer.category] ?? 0;
    if ((categoryCount.get(layer.category) || 0) >= catLimit) continue;
    subs.push({
      substanceId: layer.substanceId,
      category: layer.category,
      k: layer.k,
      q: layer.q,
      reason: layer.reason,
      mechsCovered: [...layer.mechsCovered],
      priority: layer.priority,
    });
    existing.add(canonId(layer.substanceId));
    categoryCount.set(layer.category, (categoryCount.get(layer.category) || 0) + 1);
    added.push(layer.substanceId);
  }

  const femaleFlags = rec.pedRisk?.femaleFlags || [];

  const warnings = [...(rec.protocolWarnings || [])];
  for (const f of femaleFlags) {
    if (!warnings.includes(f)) warnings.push(f);
  }
  const removedIron = removed.filter(id => IRON_FAMILY_IDS.has(id));
  const blockedFemaleIronPrecheck =
    removedIron.length === 0 &&
    (hctAtOrAbove48(ctx.labs) || (typeof hgbVal === 'number' && Number.isFinite(hgbVal) && hgbVal >= 150)) &&
    typeof ferritinVal === 'number' && Number.isFinite(ferritinVal) && ferritinVal > 0 && ferritinVal < 30;
  if (blockedFemaleIronPrecheck) {
    removed.push('iron_bisglycinate');
  }
  if (removedIron.length > 0 || blockedFemaleIronPrecheck) {
    const w = '♀ ЖЁСТКИЙ ГЕЙТ: железо исключено (ферритин ≥30 или HCT ≥48% / Hb ≥150 г/л — риск гипервязкости и перегрузки).';
    if (!warnings.includes(w)) warnings.push(w);
  }

  const namesRu = FEMALE_ALL_LAYER_SUBS.filter((l) => added.includes(l.substanceId)).map((l) => l.nameRu);
  const rationaleParts: string[] = [];
  if (added.length > 0) rationaleParts.push(`♀ Женский слой: +${namesRu.join(', ')}`);
  if (removedIron.length > 0 || blockedFemaleIronPrecheck) {
    rationaleParts.push('♀ ЖЁСТКИЙ ГЕЙТ: железо исключено (ферритин ≥30 или HCT ≥48% / Hb ≥150 г/л)');
  } else if (removed.length > 0) {
    rationaleParts.push(`♀ Исключено для женского профиля: ${removed.join(', ')}`);
  }
  const rationale = rationaleParts.length > 0 ? `${rec.rationale}\n${rationaleParts.join('\n')}` : rec.rationale;

  const femaleLayer: FemaleLayerResult = { added, labels: namesRu, flags: femaleFlags, removed };

  return {
    ...rec,
    subs,
    protocolWarnings: warnings.length > 0 ? warnings : rec.protocolWarnings,
    rationale,
    femaleLayer,
  };
}
