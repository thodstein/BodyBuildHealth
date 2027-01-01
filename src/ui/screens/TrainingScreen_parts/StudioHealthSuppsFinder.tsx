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

const CONDITION_OPTIONS: Array<{ id: HealthCondition; label: string }> = [
  { id: 'liver', label: 'Печень' },
  { id: 'kidney', label: 'Почки' },
  { id: 'heart', label: 'Сердце' },
  { id: 'thyroid', label: 'Щитовидная железа' },
  { id: 'stomach', label: 'Желудок' },
  { id: 'pressure_high', label: 'Высокое давление' },
  { id: 'pressure_low', label: 'Низкое давление' },
  { id: 'diabetes', label: 'Диабет' },
  { id: 'autoimmune', label: 'Аутоиммунное' },
];

const AAS_OPTIONS: Array<{ id: AASStatus; label: string }> = [
  { id: 'none', label: 'Не принимаю' },
  { id: 'trt', label: 'ТРТ' },
  { id: 'course', label: 'Курс' },
  { id: 'pct', label: 'ПКТ' },
  { id: 'bridge', label: 'Мост' },
  { id: 'fertility', label: 'Фертильность' },
];

const BUDGET_OPTIONS: Array<{ id: BudgetLevel; label: string }> = [
  { id: 'economy', label: 'Эконом' },
  { id: 'medium', label: 'Средний' },
  { id: 'premium', label: 'Премиум' },
];

const EXPERIENCE_OPTIONS: Array<{ id: ExperienceLevel; label: string }> = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Опытный' },
];

const OPTIMIZER_GOALS: Array<{ id: StackInput['goal']; label: string }> = [
  { id: 'maintenance', label: 'Поддержание' },
  { id: 'bulk', label: 'Набор' },
  { id: 'cut', label: 'Сушка' },
  { id: 'strength', label: 'Сила' },
];

const OPTIMIZER_RISK_LABELS: Array<{ key: keyof StackInput['riskLevels']; label: string }> = [
  { key: 'hepatic', label: 'печень' },
  { key: 'renal', label: 'почки' },
  { key: 'cardiac', label: 'сердце' },
  { key: 'lipids', label: 'липиды' },
  { key: 'bp', label: 'давление' },
  { key: 'prostate', label: 'простата' },
  { key: 'cns', label: 'ЦНС' },
  { key: 'blood', label: 'кровь' },
  { key: 'joints', label: 'суставы' },
];

const RISK_LEVEL_RU: Record<'low' | 'medium' | 'high', string> = {
  low: 'низкий',
  medium: 'средний',
  high: 'высокий',
};

const PRIORITY_LABELS: Record<SupplementRec['priority'], string> = {
  essential: 'обязательные',
  recommended: 'рекомендуемые',
  optional: 'опциональные',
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

const TIER_LABELS: Record<string, string> = {
  core: 'Ядро',
  standard: 'Стандарт',
  advanced: 'Продвинутый',
  specialty: 'Специальный',
  unknown: 'тир не указан',
};

const PRICE_LABELS: Record<FinderMatch['priceEstimate'], string> = {
  low: 'эконом',
  medium: 'средний',
  high: 'премиум',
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
    setFinderMsg(found.length > 0 ? `Найдено позиций: ${found.length}` : 'По этим параметрам БАД не подобраны');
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
      name: `Стек из ${safeSubstances.length} компонентов`,
      substances: safeSubstances,
      pairwiseSynergies: result.explanation.pairwiseSynergies.filter((p) => safeIds.has(p.a) && safeIds.has(p.b)),
      totalDoseCount: safeSubstances.filter((s) => s.dose).length,
    };
    setExplanation(safeExplanation);
    setMatches(null);
    setFinderMsg(
      safeSubstances.length > 0
        ? `Собрано позиций: ${safeSubstances.length}`
        : 'Движок не собрал стек под эту цель — смените цель или ограничения',
    );
  };

  const runOptimize = () => {
    if (!linked.risk) {
      setOptResult(null);
      setOptMsg('Нет данных расчёта риска — оптимизация по рискам недоступна');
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
      ok ? `Добавлено в стек: ${match.name}` : `Не добавлено (уже в стеке или ошибка записи): ${match.name}`,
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
      ok ? `Добавлено в стек: ${entry.name}` : `Не добавлено (уже в стеке или ошибка записи): ${entry.name}`,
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
        ? `Стек отправлен в «Мой стек»: ${added} из ${explanation.substances.length} поз.`
        : 'Стек уже в «Моём стеке» или не сохранился',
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
    setFinderMsg(ok ? `Добавлено в стек: ${rec.name}` : `Не добавлено (уже в стеке или ошибка записи): ${rec.name}`);
  };

  const riskSummary = OPTIMIZER_RISK_LABELS.map((d) => `${d.label}: ${RISK_LEVEL_RU[riskLevels[d.key]]}`).join(' · ');

  const coverageOrgans = explanation ? explanation.coverage.organs.map((o) => ORGAN_LABELS[o] || o) : [];
  const coverageMechs = explanation
    ? explanation.coverage.mechanisms
        .slice(0, 8)
        .map((m) => MECHANISM_LABELS[m] || MECHANISM_LABELS[String(m).toUpperCase()] || m)
    : [];

  return (
    <div className="health-supps-finder">
      <div className="health-supps-finder-form" role="group" aria-label="Параметры подбора БАД">
        <div className="health-supps-group" role="group" aria-label="Цель подбора">
          <div className="tstudio-field-label">Цель</div>
          <div className="health-supps-chips">
            {FINDER_GOAL_ORDER.map((g) => (
              <button
                key={g}
                type="button"
                className="health-supps-chip"
                aria-pressed={goal === g}
                aria-label={`Цель: ${GOAL_LABELS[g]}`}
                onClick={() => setGoal(g)}
              >
                {GOAL_LABELS[g]}
              </button>
            ))}
          </div>
        </div>

        <div className="health-supps-group" role="group" aria-label="Состояние здоровья">
          <div className="tstudio-field-label">Состояние здоровья (учитывать противопоказания)</div>
          <div className="health-supps-chips">
            {CONDITION_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                className="health-supps-chip"
                aria-pressed={conditions.includes(c.id)}
                aria-label={`Состояние: ${c.label}`}
                onClick={() => toggleCondition(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="health-supps-form-row">
          <div className="health-supps-group" role="group" aria-label="Статус ААС">
            <div className="tstudio-field-label">Статус ААС</div>
            <div className="health-supps-chips">
              {AAS_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="health-supps-chip"
                  aria-pressed={aasStatus === o.id}
                  aria-label={`Статус ААС: ${o.label}`}
                  onClick={() => setAasStatus(o.id)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div className="health-supps-group" role="group" aria-label="Бюджет">
            <div className="tstudio-field-label">Бюджет</div>
            <div className="health-supps-chips">
              {BUDGET_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="health-supps-chip"
                  aria-pressed={budget === o.id}
                  aria-label={`Бюджет: ${o.label}`}
                  onClick={() => setBudget(o.id)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div className="health-supps-group" role="group" aria-label="Опыт">
            <div className="tstudio-field-label">Опыт</div>
            <div className="health-supps-chips">
              {EXPERIENCE_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="health-supps-chip"
                  aria-pressed={experience === o.id}
                  aria-label={`Опыт: ${o.label}`}
                  onClick={() => setExperience(o.id)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Field
          label="Исключить из подбора (названия или id через запятую)"
          hint="Например: железо, цинк — движок исключит эти позиции и подскажет замену"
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
          Подобрать БАД
        </button>
        <button type="button" className="tstudio-btn" disabled={!goal} onClick={runBuildStack}>
          Собрать стек под цель
        </button>
      </ActionRow>
      {!goal ? <p className="health-supps-finder-hint">Выберите цель — подбор и сбор стека станут доступны.</p> : null}
      {finderMsg ? (
        <p className="health-supps-finder-msg" role="status">
          {finderMsg}
        </p>
      ) : null}

      <Note tone="neutral" source="supplement-finder.engine.ts · spaceOf (support-hub/spaces)">
        В подбор попадают только БАДы: рецептурные препараты, пептиды и ААС исключены из выдачи и не дозируются. Дозы,
        формы и предупреждения показываются как есть из движка.
      </Note>

      {matches !== null ? (
        matches.length === 0 ? (
          <EmptyState
            title="Ничего не подобрано"
            hint="Смягчите ограничения, уберите исключения или выберите другую цель."
          />
        ) : (
          <ul className="health-supps-finder-list" aria-label="Результаты подбора БАД">
            {matches.map((m) => (
              <li key={m.id} className="health-supps-finder-card">
                <div className="health-supps-finder-card-head">
                  <strong className="health-supps-finder-name">{m.name}</strong>
                  <span className="health-supps-finder-tags">
                    <StatusTag tone={tierTone(m.tier)}>{TIER_LABELS[m.tier] || m.tier}</StatusTag>
                    <StatusTag tone="neutral">{PRICE_LABELS[m.priceEstimate] || m.priceEstimate}</StatusTag>
                  </span>
                </div>
                <p className="health-supps-finder-why">
                  {m.clinicalEffect || m.mechanismOfAction || m.matchReasons.join('; ') || 'Описание не указано'}
                </p>
                {m.estimatedDose || m.bestForm ? (
                  <p className="health-supps-finder-dose">
                    <strong>Доза и форма (движок):</strong> {m.estimatedDose || m.bestForm}
                  </p>
                ) : null}
                {m.matchReasons.length > 0 ? (
                  <p className="health-supps-finder-reasons">Почему: {m.matchReasons.slice(0, 3).join('; ')}</p>
                ) : null}
                {m.contraindicationWarnings.length > 0 ? (
                  <ul className="health-supps-finder-warn" aria-label={`Предупреждения: ${m.name}`}>
                    {m.contraindicationWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                ) : null}
                {m.personalNotes.length > 0 ? (
                  <p className="health-supps-finder-notes">Профиль: {m.personalNotes.join('; ')}</p>
                ) : null}
                <ActionRow>
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="primary"
                    aria-label={`Добавить в мой стек: ${m.name}`}
                    onClick={() => addMatch(m)}
                  >
                    Добавить в мой стек
                  </button>
                </ActionRow>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {explanation ? (
        <section className="health-supps-stack-result" aria-label="Собранный стек под цель">
          <div className="health-supps-stack-head">
            <strong>{explanation.name}</strong>
            <StatusTag tone="signal">buildStack + explainStack</StatusTag>
          </div>
          {explanation.substances.length === 0 ? (
            <EmptyState
              title="Стек не собран"
              hint="Движок не нашёл подходящих БАД под выбранную цель и ограничения."
            />
          ) : (
            <>
              <div className="health-supps-stack-metrics">
                <MetricFigure value={explanation.totalDoseCount} label="позиций с дозой" />
                <MetricFigure value={`${explanation.completeness}%`} label="полнота пар" />
                <MetricFigure value={explanation.totalSynergyScore} label="балл синергий" />
              </div>
              <ul className="health-supps-stack-list" aria-label="Состав собранного стека">
                {explanation.substances.map((s) => (
                  <li key={s.id} className="health-supps-stack-item">
                    <div className="health-supps-stack-item-head">
                      <strong>{s.name}</strong>
                      <StatusTag tone="neutral">{s.role}</StatusTag>
                    </div>
                    <div className="health-supps-finder-dose">{s.dose || 'доза не указана движком'}</div>
                    {s.mechanism ? <div className="health-supps-finder-reasons">{s.mechanism}</div> : null}
                    {s.synergiesWith.length > 0 ? (
                      <div className="health-supps-finder-notes">
                        Синергии: {s.synergiesWith.map((x) => `${stackSubstanceName(x.with)} — ${x.effect}`).join('; ')}
                      </div>
                    ) : null}
                    <ActionRow>
                      <button
                        type="button"
                        className="tstudio-btn"
                        aria-label={`Добавить в мой стек: ${s.name}`}
                        onClick={() => addStackEntry(s)}
                      >
                        Добавить в мой стек
                      </button>
                    </ActionRow>
                  </li>
                ))}
              </ul>
              {explanation.warnings.length > 0 ? (
                <ul className="health-supps-finder-warn" aria-label="Предупреждения собранного стека">
                  {explanation.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              ) : null}
              {explanation.pairwiseSynergies.length > 0 ? (
                <p className="health-supps-finder-reasons">
                  Пары:{' '}
                  {explanation.pairwiseSynergies
                    .map((p) => `${stackSubstanceName(p.a)} + ${stackSubstanceName(p.b)} — ${p.effect} (${p.severity})`)
                    .join('; ')}
                </p>
              ) : null}
              {explanation.timingNotes && explanation.timingNotes.length > 0 ? (
                <p className="health-supps-finder-notes">
                  Тайминг: {explanation.timingNotes.map((t) => t.note).join('; ')}
                </p>
              ) : null}
              <p className="health-supps-finder-reasons">
                Покрытие: органы — {coverageOrgans.length > 0 ? coverageOrgans.join(', ') : '—'}; механизмы —{' '}
                {coverageMechs.length > 0 ? coverageMechs.join(', ') : '—'}
              </p>
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={addAllExplanation}>
                  Добавить весь стек в мой стек
                </button>
              </ActionRow>
            </>
          )}
        </section>
      ) : null}

      <section className="health-supps-opt" aria-label="Оптимизация стека по рискам">
        <div className="health-supps-stack-head">
          <strong>Оптимизация по рискам</strong>
          <StatusTag tone="signal">optimizeStack</StatusTag>
        </div>
        <div className="health-supps-group" role="group" aria-label="Цель оптимизации">
          <div className="tstudio-field-label">Цель оптимизации</div>
          <div className="health-supps-chips">
            {OPTIMIZER_GOALS.map((o) => (
              <button
                key={o.id}
                type="button"
                className="health-supps-chip"
                aria-pressed={optGoal === o.id}
                aria-label={`Цель оптимизации: ${o.label}`}
                onClick={() => setOptGoal(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <p className="health-supps-risk-levels">
          Риски из расчёта приложения: {riskSummary}. Порог интерпретации — 25/50 из шкалы риска.
        </p>
        <ActionRow>
          <button type="button" className="tstudio-btn" disabled={!linked.risk} onClick={runOptimize}>
            Оптимизировать по рискам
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
                label="обязательные"
                tone={optResult.essential.length > 0 ? 'danger' : 'neutral'}
              />
              <MetricFigure value={optResult.recommended.length} label="рекомендуемые" tone="warn" />
              <MetricFigure value={optResult.optional.length} label="опциональные" />
              <MetricFigure value={optResult.totalMonthlyCost} label="ориентир стоимости движка" />
            </div>
            {(['essential', 'recommended', 'optional'] as const).map((level) => {
              const list = optResult[level];
              if (list.length === 0) return null;
              return (
                <div key={level} className="health-supps-opt-group">
                  <div className="health-supps-opt-group-title">
                    <strong>{PRIORITY_LABELS[level]}</strong>
                  </div>
                  <ul className="health-supps-opt-list">
                    {list.map((rec) => (
                      <li key={`${level}-${rec.id}`} className="health-supps-opt-item">
                        <div className="health-supps-stack-item-head">
                          <strong>{rec.name}</strong>
                          <StatusTag tone={priorityTone(rec.priority)}>{PRIORITY_LABELS[rec.priority]}</StatusTag>
                          <StatusTag tone="neutral">{CATEGORY_LABELS[rec.category] || rec.category}</StatusTag>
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
                            aria-label={`Добавить в мой стек: ${rec.name}`}
                            onClick={() => addRec(rec)}
                          >
                            Добавить в мой стек
                          </button>
                        </ActionRow>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            <Note tone="neutral" source="supplement-optimizer.engine.ts · optimizeStack">
              Ориентир по рискам из данных приложения; не назначение. Дозы и формулировки — из движка, обсудите с
              врачом.
            </Note>
          </div>
        ) : null}
      </section>
    </div>
  );
};

export default StudioHealthSuppsFinder;
