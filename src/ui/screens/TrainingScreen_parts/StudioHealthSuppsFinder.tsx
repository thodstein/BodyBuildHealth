/**
 * StudioHealthSuppsFinder.tsx — S1 «Подбор БАД» студии «Здоровье» (R-SUPPS, HS-2).
 *
 * Форма `FinderQuery` → готовый `findSupplements` (карточки `FinderMatch`),
 * `buildStack` + `explainStack` (`StackExplanation`) и `optimizeStack`
 * (`SupplementRec`). Все дозы/формы/предупреждения — из движков, без выдуманных
 * значений. В подбор попадают только БАДы (`spaceOf`): ААС/рецептурные/пептиды
 * не показываются и не дозируются. Кнопка «Добавить в мой стек» пишет в
 * `he_health_stack_v1` через родителя (`onAddToStack`).
 */
import React, { useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import { PHARMA_DB } from '../../../core/pharma-database';
import type { RiskCalculationResult } from '../../../core/types';
import {
  buildStack,
  findSupplements,
  type AASStatus,
  type BudgetLevel,
  type ExperienceLevel,
  type FinderMatch,
  type FinderProfile,
  type GoalType,
  type HealthCondition,
  type StackEntry,
  type StackExplanation,
} from '../../../engines/supplement-finder.engine';
import {
  optimizeStack,
  type StackInput,
  type StackOutput,
  type SupplementRec,
} from '../../../engines/supplement-optimizer.engine';
import { spaceOf } from '../../../engines/support-hub/spaces';
import { MECHANISM_LABELS } from '../../../data/support-meta';
import { ORGAN_LABELS } from '../../../data/support-catalog-data';
import {
  resolveCatalogIdByName,
  stackCatalogEntry,
  stackSubstanceName,
} from '../../../engines/studios/supp-interactions.engine';
import { type NewStackItemInput, type StackTimingSlot } from '../../../engines/studios/supp-stack-view';
import { ActionRow, EmptyState, Field, MetricFigure, Note, StatusTag } from './StudioKit';
import { useHealthT } from './health-studio-i18n';

export interface StudioHealthSuppsFinderProps {
  /** `false` — позиция уже в стеке или запись не удалась. */
  onAddToStack: (input: NewStackItemInput) => boolean;
}

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

export const FINDER_GOAL_ORDER: GoalType[] = [
  'sleep',
  'energy',
  'concentration',
  'muscle_gain',
  'fat_loss',
  'endurance',
  'recovery',
  'immunity',
  'liver_health',
  'cardio_health',
  'joints',
  'skin',
  'hair',
  'hormones',
  'stress',
  'longevity',
  'detox',
  'libido',
  'mood',
  'brain',
  'digestion',
  'kidney',
];

const GOAL_LABELS: Record<GoalType, string> = {
  sleep: 'Сон',
  energy: 'Энергия',
  concentration: 'Концентрация',
  muscle_gain: 'Мышцы и масса',
  fat_loss: 'Жиросжигание',
  endurance: 'Выносливость',
  recovery: 'Восстановление',
  immunity: 'Иммунитет',
  liver_health: 'Печень',
  cardio_health: 'Сердце и сосуды',
  joints: 'Суставы',
  skin: 'Кожа',
  hair: 'Волосы',
  hormones: 'Гормоны',
  stress: 'Стресс',
  longevity: 'Долголетие',
  detox: 'Детокс',
  libido: 'Либидо',
  mood: 'Настроение',
  brain: 'Мозг',
  digestion: 'Пищеварение',
  kidney: 'Почки',
};

const GOAL_LABELS_EN: Record<GoalType, string> = {
  sleep: 'Sleep',
  energy: 'Energy',
  concentration: 'Concentration',
  muscle_gain: 'Muscle & mass',
  fat_loss: 'Fat loss',
  endurance: 'Endurance',
  recovery: 'Recovery',
  immunity: 'Immunity',
  liver_health: 'Liver',
  cardio_health: 'Heart & vessels',
  joints: 'Joints',
  skin: 'Skin',
  hair: 'Hair',
  hormones: 'Hormones',
  stress: 'Stress',
  longevity: 'Longevity',
  detox: 'Detox',
  libido: 'Libido',
  mood: 'Mood',
  brain: 'Brain',
  digestion: 'Digestion',
  kidney: 'Kidneys',
};

const CONDITION_OPTIONS: Array<{ id: HealthCondition; label: string; labelEn: string }> = [
  { id: 'liver', label: 'Печень', labelEn: 'Liver' },
  { id: 'kidney', label: 'Почки', labelEn: 'Kidneys' },
  { id: 'heart', label: 'Сердце', labelEn: 'Heart' },
  { id: 'thyroid', label: 'Щитовидная железа', labelEn: 'Thyroid' },
  { id: 'stomach', label: 'Желудок', labelEn: 'Stomach' },
  { id: 'pressure_high', label: 'Высокое давление', labelEn: 'High blood pressure' },
  { id: 'pressure_low', label: 'Низкое давление', labelEn: 'Low blood pressure' },
  { id: 'diabetes', label: 'Диабет', labelEn: 'Diabetes' },
  { id: 'autoimmune', label: 'Аутоиммунное', labelEn: 'Autoimmune' },
];

const AAS_OPTIONS: Array<{ id: AASStatus; label: string; labelEn: string }> = [
  { id: 'none', label: 'Не принимаю', labelEn: 'None' },
  { id: 'trt', label: 'ТРТ', labelEn: 'TRT' },
  { id: 'course', label: 'Курс', labelEn: 'Cycle' },
  { id: 'pct', label: 'ПКТ', labelEn: 'PCT' },
  { id: 'bridge', label: 'Мост', labelEn: 'Bridge' },
  { id: 'fertility', label: 'Фертильность', labelEn: 'Fertility' },
];

const BUDGET_OPTIONS: Array<{ id: BudgetLevel; label: string; labelEn: string }> = [
  { id: 'economy', label: 'Эконом', labelEn: 'Budget' },
  { id: 'medium', label: 'Средний', labelEn: 'Mid' },
  { id: 'premium', label: 'Премиум', labelEn: 'Premium' },
];

const EXPERIENCE_OPTIONS: Array<{ id: ExperienceLevel; label: string; labelEn: string }> = [
  { id: 'beginner', label: 'Новичок', labelEn: 'Beginner' },
  { id: 'intermediate', label: 'Средний', labelEn: 'Intermediate' },
  { id: 'advanced', label: 'Опытный', labelEn: 'Advanced' },
];

const OPTIMIZER_GOALS: Array<{ id: StackInput['goal']; label: string; labelEn: string }> = [
  { id: 'maintenance', label: 'Поддержание', labelEn: 'Maintenance' },
  { id: 'bulk', label: 'Набор', labelEn: 'Bulk' },
  { id: 'cut', label: 'Сушка', labelEn: 'Cut' },
  { id: 'strength', label: 'Сила', labelEn: 'Strength' },
];

const OPTIMIZER_RISK_LABELS: Array<{ key: keyof StackInput['riskLevels']; label: string; labelEn: string }> = [
  { key: 'hepatic', label: 'печень', labelEn: 'liver' },
  { key: 'renal', label: 'почки', labelEn: 'kidneys' },
  { key: 'cardiac', label: 'сердце', labelEn: 'heart' },
  { key: 'lipids', label: 'липиды', labelEn: 'lipids' },
  { key: 'bp', label: 'давление', labelEn: 'blood pressure' },
  { key: 'prostate', label: 'простата', labelEn: 'prostate' },
  { key: 'cns', label: 'ЦНС', labelEn: 'CNS' },
  { key: 'blood', label: 'кровь', labelEn: 'blood' },
  { key: 'joints', label: 'суставы', labelEn: 'joints' },
];

const RISK_LEVEL_RU: Record<'low' | 'medium' | 'high', string> = {
  low: 'низкий',
  medium: 'средний',
  high: 'высокий',
};

const RISK_LEVEL_EN: Record<'low' | 'medium' | 'high', string> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
};

const PRIORITY_LABELS: Record<SupplementRec['priority'], string> = {
  essential: 'обязательные',
  recommended: 'рекомендуемые',
  optional: 'опциональные',
};

const PRIORITY_LABELS_EN: Record<SupplementRec['priority'], string> = {
  essential: 'essential',
  recommended: 'recommended',
  optional: 'optional',
};

const CATEGORY_LABELS: Record<SupplementRec['category'], string> = {
  liver: 'Печень',
  kidney: 'Почки',
  heart: 'Сердце',
  blood: 'Кровь',
  lipids: 'Липиды',
  bp: 'Давление',
  cns: 'ЦНС и сон',
  joints: 'Суставы',
  prostate: 'Простата',
  general: 'Общее',
  sleep: 'Сон',
};

const CATEGORY_LABELS_EN: Record<SupplementRec['category'], string> = {
  liver: 'Liver',
  kidney: 'Kidneys',
  heart: 'Heart',
  blood: 'Blood',
  lipids: 'Lipids',
  bp: 'Blood pressure',
  cns: 'CNS & sleep',
  joints: 'Joints',
  prostate: 'Prostate',
  general: 'General',
  sleep: 'Sleep',
};

const TIER_LABELS: Record<string, string> = {
  core: 'Ядро',
  standard: 'Стандарт',
  advanced: 'Продвинутый',
  specialty: 'Специальный',
  unknown: 'тир не указан',
};

const TIER_LABELS_EN: Record<string, string> = {
  core: 'Core',
  standard: 'Standard',
  advanced: 'Advanced',
  specialty: 'Specialty',
  unknown: 'tier not set',
};

const PRICE_LABELS: Record<FinderMatch['priceEstimate'], string> = {
  low: 'эконом',
  medium: 'средний',
  high: 'премиум',
};

const PRICE_LABELS_EN: Record<FinderMatch['priceEstimate'], string> = {
  low: 'budget',
  medium: 'mid',
  high: 'premium',
};

function timingFromText(text: string): StackTimingSlot[] {
  const t = String(text || '').toLowerCase();
  const out: StackTimingSlot[] = [];
  if (t.includes('утр') || t.includes('morning')) out.push('morning');
  if (
    t.includes('днём') ||
    t.includes('днем') ||
    t.includes('обед') ||
    t.includes('день') ||
    t.includes('afternoon') ||
    t.includes('noon')
  ) {
    out.push('day');
  }
  if (t.includes('веч') || t.includes('evening')) out.push('evening');
  if (t.includes('ноч') || t.includes('сон') || t.includes('night')) out.push('night');
  if (t.includes('натощ') || t.includes('голод') || t.includes('fasted')) out.push('fasted');
  if (t.includes('до трениров') || t.includes('предтрен') || t.includes('pre_workout')) out.push('pre_workout');
  if (t.includes('после трениров') || t.includes('post_workout')) out.push('post_workout');
  return out;
}

function timingForSubstance(id: string, extraText = ''): StackTimingSlot[] {
  const entry = stackCatalogEntry(id);
  const timingText = entry?.dosage?.timing || '';
  const found = timingFromText(`${timingText} ${extraText}`);
  return found.length > 0 ? found : ['day'];
}

function withFoodFromText(text: string): boolean {
  return /с едой|с пищей|с жирн|во время еды|после еды/i.test(text);
}

function isSupplementSpace(id: string, name: string, categories: string[]): boolean {
  return spaceOf({ id, nameRu: name, nameEn: name, categories }) === 'supplement';
}

function matchIsSupplement(match: FinderMatch): boolean {
  return isSupplementSpace(match.id, match.name, match.categories);
}

function stackEntryIsSupplement(entry: StackEntry): boolean {
  const cat = stackCatalogEntry(entry.id);
  return isSupplementSpace(entry.id, cat?.nameRu || entry.name, cat?.category || []);
}

function parseAvoidIds(text: string): string[] {
  const out: string[] = [];
  for (const part of String(text || '').split(/[,;\n]+/)) {
    const q = part.trim();
    if (!q) continue;
    const id = resolveCatalogIdByName(q) || q;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function levelFromRisk(value: number): 'low' | 'medium' | 'high' {
  // Пороги интерпретации риска приложения (RiskOverview: <25 низкий, <50 умеренный).
  if (value >= 50) return 'high';
  if (value >= 25) return 'medium';
  return 'low';
}

/**
 * Уровни рисков для `optimizeStack` из `linked.risk.systemBreakdown`.
 * Системы, которых нет в breakdown, берутся из ближайшей существующей системы
 * приложения (lipids ← metabolic, bp ← vessels/cardio, joints ← musculoskeletal).
 * Если данных нет — 0 (низкий), а UI отдельно помечает отсутствие risk.
 */
export function deriveOptimizerRiskLevels(risk: RiskCalculationResult | null | undefined): StackInput['riskLevels'] {
  const sb = (risk?.systemBreakdown || {}) as Record<string, { raw?: number; net?: number } | undefined>;
  const byNet = (key: string): number | undefined => {
    const v = sb[key]?.net;
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  };
  const direct = (risk as { lipids?: number } | null | undefined)?.lipids;
  const pick = (...values: Array<number | undefined>): number => {
    for (const v of values) {
      if (typeof v === 'number' && Number.isFinite(v)) return v;
    }
    return 0;
  };
  return {
    hepatic: levelFromRisk(pick(byNet('hepatic'))),
    renal: levelFromRisk(pick(byNet('renal'))),
    cardiac: levelFromRisk(pick(byNet('cardio'))),
    lipids: levelFromRisk(pick(typeof direct === 'number' ? direct : undefined, byNet('lipids'), byNet('metabolic'))),
    bp: levelFromRisk(pick(byNet('bp'), byNet('vessels'), byNet('cardio'))),
    prostate: levelFromRisk(pick(byNet('prostate'))),
    cns: levelFromRisk(pick(byNet('cns'), byNet('neuro'), byNet('neuro_toxicity'))),
    blood: levelFromRisk(pick(byNet('blood'), byNet('hematologic'))),
    joints: levelFromRisk(pick(byNet('joints'), byNet('musculoskeletal'))),
  };
}

/** Флаги `StackInput` из классов PHARMA_DB для активных веществ курса. */
export function deriveOptimizerFlags(
  compounds: string[],
): Pick<StackInput, 'hasOrals' | 'has19nor' | 'hasTren' | 'hasGH' | 'hasInsulin'> {
  const classes = new Set<string>();
  for (const id of compounds) {
    const meta = (PHARMA_DB as Record<string, { class?: string } | undefined>)[id];
    if (meta?.class) classes.add(meta.class);
  }
  return {
    hasOrals: classes.has('oral_17aa'),
    has19nor: classes.has('nandrolone') || classes.has('trenbolone'),
    hasTren: classes.has('trenbolone'),
    hasGH: classes.has('gh'),
    hasInsulin: classes.has('insulin'),
  };
}

function tierTone(tier: string): Tone {
  if (tier === 'core') return 'ok';
  if (tier === 'standard') return 'signal';
  if (tier === 'advanced') return 'warn';
  if (tier === 'specialty') return 'danger';
  return 'neutral';
}

function priorityTone(priority: SupplementRec['priority']): Tone {
  if (priority === 'essential') return 'danger';
  if (priority === 'recommended') return 'warn';
  return 'neutral';
}

export const StudioHealthSuppsFinder: React.FC<StudioHealthSuppsFinderProps> = ({ onAddToStack }) => {
  const { t } = useHealthT();
  const linked = useDataLink();
  const personal: Record<string, unknown> =
    (linked.profile?.settings as { personal?: Record<string, unknown> } | undefined)?.personal || {};
  const pharma: Record<string, unknown> =
    (linked.profile?.settings as { pharma?: Record<string, unknown> } | undefined)?.pharma || {};

  const [goal, setGoal] = useState<GoalType | ''>('');
  const [conditions, setConditions] = useState<HealthCondition[]>([]);
  const [aasStatus, setAasStatus] = useState<AASStatus>('none');
  const [budget, setBudget] = useState<BudgetLevel>('medium');
  const [experience, setExperience] = useState<ExperienceLevel>('intermediate');
  const [avoidText, setAvoidText] = useState('');

  const [matches, setMatches] = useState<FinderMatch[] | null>(null);
  const [explanation, setExplanation] = useState<StackExplanation | null>(null);
  const [finderMsg, setFinderMsg] = useState<string>('');

  const [optGoal, setOptGoal] = useState<StackInput['goal']>('maintenance');
  const [optResult, setOptResult] = useState<StackOutput | null>(null);
  const [optMsg, setOptMsg] = useState<string>('');

  const riskLevels = useMemo(() => deriveOptimizerRiskLevels(linked.risk), [linked.risk]);

  const buildProfile = (): FinderProfile => {
    const ageNum = Number(personal.age);
    const weightNum = Number(personal.weight);
    const heightNum = Number(personal.height);
    const sex: 'male' | 'female' = personal.sex === 'female' ? 'female' : 'male';
    return {
      age: Number.isFinite(ageNum) && ageNum > 0 ? ageNum : 30,
      weight: Number.isFinite(weightNum) && weightNum > 0 ? weightNum : 80,
      height: Number.isFinite(heightNum) && heightNum > 0 ? heightNum : 175,
      sex,
      experience,
      goals: goal ? [goal] : [],
      aasStatus,
      healthConditions: conditions,
      budget,
      avoidIds: parseAvoidIds(avoidText),
      maxStackSize: 8,
    };
  };

  const toggleCondition = (id: HealthCondition) => {
    setConditions((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runFinder = () => {
    if (!goal) return;
    const profile = buildProfile();
    const query = {
      goal,
      profile,
      excludeIds: profile.avoidIds,
      maxResults: 40,
    };
    const found = findSupplements(query).filter(matchIsSupplement).slice(0, 12);
    setMatches(found);
    setExplanation(null);
    setFinderMsg(
      found.length > 0
        ? t(`Найдено позиций: ${found.length}`, `Items found: ${found.length}`)
        : t('По этим параметрам БАД не подобраны', 'No supplements matched these parameters'),
    );
  };

  const runBuildStack = () => {
    if (!goal) return;
    const profile = buildProfile();
    const result = buildStack({
      baseIds: [],
      targetSize: 5,
      goal,
      profile,
      avoidIds: profile.avoidIds,
      autoFill: true,
    });
    const safeSubstances = result.explanation.substances.filter(stackEntryIsSupplement);
    const safeIds = new Set(safeSubstances.map((s) => s.id));
    const safeExplanation: StackExplanation = {
      ...result.explanation,
      name: t(`Стек из ${safeSubstances.length} компонентов`, `Stack of ${safeSubstances.length} components`),
      substances: safeSubstances,
      pairwiseSynergies: result.explanation.pairwiseSynergies.filter((p) => safeIds.has(p.a) && safeIds.has(p.b)),
      totalDoseCount: safeSubstances.filter((s) => s.dose).length,
    };
    setExplanation(safeExplanation);
    setMatches(null);
    setFinderMsg(
      safeSubstances.length > 0
        ? t(`Собрано позиций: ${safeSubstances.length}`, `Items assembled: ${safeSubstances.length}`)
        : t(
            'Движок не собрал стек под эту цель — смените цель или ограничения',
            'The engine could not build a stack for this goal — change the goal or constraints',
          ),
    );
  };

  const runOptimize = () => {
    if (!linked.risk) {
      setOptResult(null);
      setOptMsg(
        t(
          'Нет данных расчёта риска — оптимизация по рискам недоступна',
          'No risk calculation data — risk-based optimization is unavailable',
        ),
      );
      return;
    }
    const compounds = Object.keys(linked.activeDrugs || {}).filter(Boolean);
    const flags = deriveOptimizerFlags(compounds);
    if (pharma.hasGH === true) flags.hasGH = true;
    if (pharma.hasInsulin === true) flags.hasInsulin = true;
    const input: StackInput = {
      compounds,
      riskLevels: deriveOptimizerRiskLevels(linked.risk),
      ...flags,
      goal: optGoal,
    };
    const output = optimizeStack(input);
    setOptResult(output);
    setOptMsg('');
  };

  const addMatch = (match: FinderMatch) => {
    const cat = stackCatalogEntry(match.id);
    const timingText = `${cat?.dosage?.timing || ''} ${match.estimatedDose || ''}`;
    const ok = onAddToStack({
      substanceId: match.id,
      name: match.name,
      doseText: match.estimatedDose || '',
      form: match.bestForm || undefined,
      timing: timingForSubstance(match.id, match.estimatedDose),
      withFood: withFoodFromText(timingText),
    });
    setFinderMsg(
      ok
        ? t(`Добавлено в стек: ${match.name}`, `Added to stack: ${match.name}`)
        : t(
            `Не добавлено (уже в стеке или ошибка записи): ${match.name}`,
            `Not added (already in stack or write error): ${match.name}`,
          ),
    );
  };

  const addStackEntry = (entry: StackEntry): boolean => {
    const cat = stackCatalogEntry(entry.id);
    const ok = onAddToStack({
      substanceId: entry.id,
      name: entry.name,
      doseText: entry.dose || '',
      form: cat?.bestForm || undefined,
      timing: timingForSubstance(entry.id, entry.dose),
      withFood: withFoodFromText(cat?.dosage?.timing || ''),
    });
    setFinderMsg(
      ok
        ? t(`Добавлено в стек: ${entry.name}`, `Added to stack: ${entry.name}`)
        : t(
            `Не добавлено (уже в стеке или ошибка записи): ${entry.name}`,
            `Not added (already in stack or write error): ${entry.name}`,
          ),
    );
    return ok;
  };

  const addAllExplanation = () => {
    if (!explanation) return;
    let added = 0;
    for (const entry of explanation.substances) {
      if (addStackEntry(entry)) added += 1;
    }
    setFinderMsg(
      added > 0
        ? t(
            `Стек отправлен в «Мой стек»: ${added} из ${explanation.substances.length} поз.`,
            `Stack sent to “My stack”: ${added} of ${explanation.substances.length} items.`,
          )
        : t('Стек уже в «Моём стеке» или не сохранился', 'The stack is already in “My stack” or was not saved'),
    );
  };

  const addRec = (rec: SupplementRec) => {
    const ok = onAddToStack({
      substanceId: rec.id,
      name: rec.name,
      doseText: rec.dosage,
      timing: timingForSubstance(rec.id, rec.timing),
      withFood: withFoodFromText(rec.timing),
      note: rec.reason ? rec.reason.slice(0, 160) : undefined,
    });
    setFinderMsg(
      ok
        ? t(`Добавлено в стек: ${rec.name}`, `Added to stack: ${rec.name}`)
        : t(
            `Не добавлено (уже в стеке или ошибка записи): ${rec.name}`,
            `Not added (already in stack or write error): ${rec.name}`,
          ),
    );
  };

  const riskSummary = OPTIMIZER_RISK_LABELS.map(
    (d) => `${t(d.label, d.labelEn)}: ${t(RISK_LEVEL_RU[riskLevels[d.key]], RISK_LEVEL_EN[riskLevels[d.key]])}`,
  ).join(' · ');

  const coverageOrgans = explanation ? explanation.coverage.organs.map((o) => ORGAN_LABELS[o] || o) : [];
  const coverageMechs = explanation
    ? explanation.coverage.mechanisms
        .slice(0, 8)
        .map((m) => MECHANISM_LABELS[m] || MECHANISM_LABELS[String(m).toUpperCase()] || m)
    : [];

  return (
    <div className="health-supps-finder">
      <div
        className="health-supps-finder-form"
        role="group"
        aria-label={t('Параметры подбора БАД', 'Supplement finder parameters')}
      >
        <div className="health-supps-group" role="group" aria-label={t('Цель подбора', 'Selection goal')}>
          <div className="tstudio-field-label">{t('Цель', 'Goal')}</div>
          <div className="health-supps-chips">
            {FINDER_GOAL_ORDER.map((g) => (
              <button
                key={g}
                type="button"
                className="health-supps-chip"
                aria-pressed={goal === g}
                aria-label={t(`Цель: ${GOAL_LABELS[g]}`, `Goal: ${GOAL_LABELS_EN[g]}`)}
                onClick={() => setGoal(g)}
              >
                {t(GOAL_LABELS[g], GOAL_LABELS_EN[g])}
              </button>
            ))}
          </div>
        </div>

        <div className="health-supps-group" role="group" aria-label={t('Состояние здоровья', 'Health conditions')}>
          <div className="tstudio-field-label">
            {t('Состояние здоровья (учитывать противопоказания)', 'Health conditions (consider contraindications)')}
          </div>
          <div className="health-supps-chips">
            {CONDITION_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                className="health-supps-chip"
                aria-pressed={conditions.includes(c.id)}
                aria-label={t(`Состояние: ${c.label}`, `Condition: ${c.labelEn}`)}
                onClick={() => toggleCondition(c.id)}
              >
                {t(c.label, c.labelEn)}
              </button>
            ))}
          </div>
        </div>

        <div className="health-supps-form-row">
          <div className="health-supps-group" role="group" aria-label={t('Статус ААС', 'AAS status')}>
            <div className="tstudio-field-label">{t('Статус ААС', 'AAS status')}</div>
            <div className="health-supps-chips">
              {AAS_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="health-supps-chip"
                  aria-pressed={aasStatus === o.id}
                  aria-label={t(`Статус ААС: ${o.label}`, `AAS status: ${o.labelEn}`)}
                  onClick={() => setAasStatus(o.id)}
                >
                  {t(o.label, o.labelEn)}
                </button>
              ))}
            </div>
          </div>

          <div className="health-supps-group" role="group" aria-label={t('Бюджет', 'Budget')}>
            <div className="tstudio-field-label">{t('Бюджет', 'Budget')}</div>
            <div className="health-supps-chips">
              {BUDGET_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="health-supps-chip"
                  aria-pressed={budget === o.id}
                  aria-label={t(`Бюджет: ${o.label}`, `Budget: ${o.labelEn}`)}
                  onClick={() => setBudget(o.id)}
                >
                  {t(o.label, o.labelEn)}
                </button>
              ))}
            </div>
          </div>

          <div className="health-supps-group" role="group" aria-label={t('Опыт', 'Experience')}>
            <div className="tstudio-field-label">{t('Опыт', 'Experience')}</div>
            <div className="health-supps-chips">
              {EXPERIENCE_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="health-supps-chip"
                  aria-pressed={experience === o.id}
                  aria-label={t(`Опыт: ${o.label}`, `Experience: ${o.labelEn}`)}
                  onClick={() => setExperience(o.id)}
                >
                  {t(o.label, o.labelEn)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Field
          label={t(
            'Исключить из подбора (названия или id через запятую)',
            'Exclude from selection (names or ids, comma-separated)',
          )}
          hint={t(
            'Например: железо, цинк — движок исключит эти позиции и подскажет замену',
            'For example: iron, zinc — the engine will exclude these items and suggest a replacement',
          )}
          htmlFor="health-supps-avoid"
        >
          <input
            id="health-supps-avoid"
            className="tstudio-input"
            value={avoidText}
            onChange={(e) => setAvoidText(e.target.value)}
            placeholder="iron, zinc"
          />
        </Field>
      </div>

      <ActionRow>
        <button type="button" className="tstudio-btn" data-kind="primary" disabled={!goal} onClick={runFinder}>
          {t('Подобрать БАД', 'Find supplements')}
        </button>
        <button type="button" className="tstudio-btn" disabled={!goal} onClick={runBuildStack}>
          {t('Собрать стек под цель', 'Build a stack for the goal')}
        </button>
      </ActionRow>
      {!goal ? (
        <p className="health-supps-finder-hint">
          {t(
            'Выберите цель — подбор и сбор стека станут доступны.',
            'Choose a goal — selection and stack building will become available.',
          )}
        </p>
      ) : null}
      {finderMsg ? (
        <p className="health-supps-finder-msg" role="status">
          {finderMsg}
        </p>
      ) : null}

      <Note tone="neutral" source="supplement-finder.engine.ts · spaceOf (support-hub/spaces)">
        {t(
          'В подбор попадают только БАДы: рецептурные препараты, пептиды и ААС исключены из выдачи и не дозируются. Дозы, формы и предупреждения показываются как есть из движка.',
          'Only supplements are included: prescription drugs, peptides and AAS are excluded from results and are not dosed. Doses, forms and warnings are shown as-is from the engine.',
        )}
      </Note>

      {matches !== null ? (
        matches.length === 0 ? (
          <EmptyState
            title={t('Ничего не подобрано', 'Nothing matched')}
            hint={t(
              'Смягчите ограничения, уберите исключения или выберите другую цель.',
              'Loosen the constraints, remove exclusions or choose another goal.',
            )}
          />
        ) : (
          <ul
            className="health-supps-finder-list"
            aria-label={t('Результаты подбора БАД', 'Supplement finder results')}
          >
            {matches.map((m) => (
              <li key={m.id} className="health-supps-finder-card">
                <div className="health-supps-finder-card-head">
                  <strong className="health-supps-finder-name">{m.name}</strong>
                  <span className="health-supps-finder-tags">
                    <StatusTag tone={tierTone(m.tier)}>
                      {t(TIER_LABELS[m.tier] || m.tier, TIER_LABELS_EN[m.tier] || m.tier)}
                    </StatusTag>
                    <StatusTag tone="neutral">
                      {t(
                        PRICE_LABELS[m.priceEstimate] || m.priceEstimate,
                        PRICE_LABELS_EN[m.priceEstimate] || m.priceEstimate,
                      )}
                    </StatusTag>
                  </span>
                </div>
                <p className="health-supps-finder-why">
                  {m.clinicalEffect ||
                    m.mechanismOfAction ||
                    m.matchReasons.join('; ') ||
                    t('Описание не указано', 'No description provided')}
                </p>
                {m.estimatedDose || m.bestForm ? (
                  <p className="health-supps-finder-dose">
                    <strong>{t('Доза и форма (движок):', 'Dose and form (engine):')}</strong>{' '}
                    {m.estimatedDose || m.bestForm}
                  </p>
                ) : null}
                {m.matchReasons.length > 0 ? (
                  <p className="health-supps-finder-reasons">
                    {t('Почему:', 'Why:')} {m.matchReasons.slice(0, 3).join('; ')}
                  </p>
                ) : null}
                {m.contraindicationWarnings.length > 0 ? (
                  <ul
                    className="health-supps-finder-warn"
                    aria-label={t(`Предупреждения: ${m.name}`, `Warnings: ${m.name}`)}
                  >
                    {m.contraindicationWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                ) : null}
                {m.personalNotes.length > 0 ? (
                  <p className="health-supps-finder-notes">
                    {t('Профиль:', 'Profile:')} {m.personalNotes.join('; ')}
                  </p>
                ) : null}
                <ActionRow>
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="primary"
                    aria-label={t(`Добавить в мой стек: ${m.name}`, `Add to my stack: ${m.name}`)}
                    onClick={() => addMatch(m)}
                  >
                    {t('Добавить в мой стек', 'Add to my stack')}
                  </button>
                </ActionRow>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {explanation ? (
        <section
          className="health-supps-stack-result"
          aria-label={t('Собранный стек под цель', 'Stack built for the goal')}
        >
          <div className="health-supps-stack-head">
            <strong>{explanation.name}</strong>
            <StatusTag tone="signal">buildStack + explainStack</StatusTag>
          </div>
          {explanation.substances.length === 0 ? (
            <EmptyState
              title={t('Стек не собран', 'Stack not built')}
              hint={t(
                'Движок не нашёл подходящих БАД под выбранную цель и ограничения.',
                'The engine found no suitable supplements for the selected goal and constraints.',
              )}
            />
          ) : (
            <>
              <div className="health-supps-stack-metrics">
                <MetricFigure value={explanation.totalDoseCount} label={t('позиций с дозой', 'items with dose')} />
                <MetricFigure value={`${explanation.completeness}%`} label={t('полнота пар', 'pair completeness')} />
                <MetricFigure value={explanation.totalSynergyScore} label={t('балл синергий', 'synergy score')} />
              </div>
              <ul className="health-supps-stack-list" aria-label={t('Состав собранного стека', 'Built stack contents')}>
                {explanation.substances.map((s) => (
                  <li key={s.id} className="health-supps-stack-item">
                    <div className="health-supps-stack-item-head">
                      <strong>{s.name}</strong>
                      <StatusTag tone="neutral">{s.role}</StatusTag>
                    </div>
                    <div className="health-supps-finder-dose">
                      {s.dose || t('доза не указана движком', 'dose not set by engine')}
                    </div>
                    {s.mechanism ? <div className="health-supps-finder-reasons">{s.mechanism}</div> : null}
                    {s.synergiesWith.length > 0 ? (
                      <div className="health-supps-finder-notes">
                        {t('Синергии:', 'Synergies:')}{' '}
                        {s.synergiesWith.map((x) => `${stackSubstanceName(x.with)} — ${x.effect}`).join('; ')}
                      </div>
                    ) : null}
                    <ActionRow>
                      <button
                        type="button"
                        className="tstudio-btn"
                        aria-label={t(`Добавить в мой стек: ${s.name}`, `Add to my stack: ${s.name}`)}
                        onClick={() => addStackEntry(s)}
                      >
                        {t('Добавить в мой стек', 'Add to my stack')}
                      </button>
                    </ActionRow>
                  </li>
                ))}
              </ul>
              {explanation.warnings.length > 0 ? (
                <ul
                  className="health-supps-finder-warn"
                  aria-label={t('Предупреждения собранного стека', 'Built stack warnings')}
                >
                  {explanation.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              ) : null}
              {explanation.pairwiseSynergies.length > 0 ? (
                <p className="health-supps-finder-reasons">
                  {t('Пары:', 'Pairs:')}{' '}
                  {explanation.pairwiseSynergies
                    .map((p) => `${stackSubstanceName(p.a)} + ${stackSubstanceName(p.b)} — ${p.effect} (${p.severity})`)
                    .join('; ')}
                </p>
              ) : null}
              {explanation.timingNotes && explanation.timingNotes.length > 0 ? (
                <p className="health-supps-finder-notes">
                  {t('Тайминг:', 'Timing:')} {explanation.timingNotes.map((n) => n.note).join('; ')}
                </p>
              ) : null}
              <p className="health-supps-finder-reasons">
                {t('Покрытие:', 'Coverage:')} {t('органы —', 'organs —')}{' '}
                {coverageOrgans.length > 0 ? coverageOrgans.join(', ') : '—'}; {t('механизмы —', 'mechanisms —')}{' '}
                {coverageMechs.length > 0 ? coverageMechs.join(', ') : '—'}
              </p>
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={addAllExplanation}>
                  {t('Добавить весь стек в мой стек', 'Add whole stack to my stack')}
                </button>
              </ActionRow>
            </>
          )}
        </section>
      ) : null}

      <section
        className="health-supps-opt"
        aria-label={t('Оптимизация стека по рискам', 'Stack optimization by risks')}
      >
        <div className="health-supps-stack-head">
          <strong>{t('Оптимизация по рискам', 'Optimization by risks')}</strong>
          <StatusTag tone="signal">optimizeStack</StatusTag>
        </div>
        <div className="health-supps-group" role="group" aria-label={t('Цель оптимизации', 'Optimization goal')}>
          <div className="tstudio-field-label">{t('Цель оптимизации', 'Optimization goal')}</div>
          <div className="health-supps-chips">
            {OPTIMIZER_GOALS.map((o) => (
              <button
                key={o.id}
                type="button"
                className="health-supps-chip"
                aria-pressed={optGoal === o.id}
                aria-label={t(`Цель оптимизации: ${o.label}`, `Optimization goal: ${o.labelEn}`)}
                onClick={() => setOptGoal(o.id)}
              >
                {t(o.label, o.labelEn)}
              </button>
            ))}
          </div>
        </div>
        <p className="health-supps-risk-levels">
          {t('Риски из расчёта приложения:', 'Risks from the app calculation:')} {riskSummary}.{' '}
          {t('Порог интерпретации — 25/50 из шкалы риска.', 'Interpretation threshold — 25/50 of the risk scale.')}
        </p>
        <ActionRow>
          <button type="button" className="tstudio-btn" disabled={!linked.risk} onClick={runOptimize}>
            {t('Оптимизировать по рискам', 'Optimize by risks')}
          </button>
        </ActionRow>
        {optMsg ? (
          <p className="health-supps-finder-msg" role="status">
            {optMsg}
          </p>
        ) : null}
        {optResult ? (
          <div className="health-supps-opt-result">
            <p className="health-supps-opt-summary">{optResult.summary}</p>
            <div className="health-supps-stack-metrics">
              <MetricFigure
                value={optResult.essential.length}
                label={t('обязательные', 'essential')}
                tone={optResult.essential.length > 0 ? 'danger' : 'neutral'}
              />
              <MetricFigure
                value={optResult.recommended.length}
                label={t('рекомендуемые', 'recommended')}
                tone="warn"
              />
              <MetricFigure value={optResult.optional.length} label={t('опциональные', 'optional')} />
              <MetricFigure
                value={optResult.totalMonthlyCost}
                label={t('ориентир стоимости движка', 'engine cost estimate')}
              />
            </div>
            {(['essential', 'recommended', 'optional'] as const).map((level) => {
              const list = optResult[level];
              if (list.length === 0) return null;
              return (
                <div key={level} className="health-supps-opt-group">
                  <div className="health-supps-opt-group-title">
                    <strong>{t(PRIORITY_LABELS[level], PRIORITY_LABELS_EN[level])}</strong>
                  </div>
                  <ul className="health-supps-opt-list">
                    {list.map((rec) => (
                      <li key={`${level}-${rec.id}`} className="health-supps-opt-item">
                        <div className="health-supps-stack-item-head">
                          <strong>{rec.name}</strong>
                          <StatusTag tone={priorityTone(rec.priority)}>
                            {t(PRIORITY_LABELS[rec.priority], PRIORITY_LABELS_EN[rec.priority])}
                          </StatusTag>
                          <StatusTag tone="neutral">
                            {t(
                              CATEGORY_LABELS[rec.category] || rec.category,
                              CATEGORY_LABELS_EN[rec.category] || rec.category,
                            )}
                          </StatusTag>
                        </div>
                        <div className="health-supps-finder-dose">
                          {rec.dosage} · {rec.timing}
                        </div>
                        <div className="health-supps-finder-reasons">{rec.reason}</div>
                        <div className="health-supps-finder-notes">
                          {rec.evidence} {rec.risks}
                        </div>
                        <ActionRow>
                          <button
                            type="button"
                            className="tstudio-btn"
                            aria-label={t(`Добавить в мой стек: ${rec.name}`, `Add to my stack: ${rec.name}`)}
                            onClick={() => addRec(rec)}
                          >
                            {t('Добавить в мой стек', 'Add to my stack')}
                          </button>
                        </ActionRow>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            <Note tone="neutral" source="supplement-optimizer.engine.ts · optimizeStack">
              {t(
                'Ориентир по рискам из данных приложения; не назначение. Дозы и формулировки — из движка, обсудите с врачом.',
                'Risk estimate from app data; not a prescription. Doses and wording come from the engine — discuss with a doctor.',
              )}
            </Note>
          </div>
        ) : null}
      </section>
    </div>
  );
};

export default StudioHealthSuppsFinder;
