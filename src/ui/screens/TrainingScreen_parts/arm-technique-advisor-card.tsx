/**
 * arm-technique-advisor-card.tsx — карточка «Подсказка техники» в ARM-планировщике.
 *
 * Показывает рекомендацию hook / toproll / press по профилю атлета (слабые и сильные
 * зоны, диагностированные мёртвые точки, профиль силы по хватам, травмы, текущая
 * техника) с прозрачными причинами и честными границами (модель проекта, не РКИ).
 * Кнопка «Применить» вызывает onApply(technique) — планировщик ставит технику в форму.
 */
import { useMemo } from 'react';
import { ARM_ES, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import {
  armTechniqueRecommendationApplyLabel,
  recommendArmTechnique,
  type ArmTechniqueAdvisorConfidence,
  type ArmTechniqueFitInput,
} from '../../../engines/arm/arm-technique-advisor.engine';
import type { ArmForceGrip } from '../../../engines/arm/arm-force-profile.engine';
import type { ArmWrestlingTechniqueId } from '../../../data/arm-biomechanics-wrestling';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ARM_MUSCLE_EN } from '../../../data/arm-programs-en';
import { ArmBadge } from './arm-ui-states';

export interface ArmTechniqueAdvisorCardProps {
  currentTechnique?: string | null;
  weakPoints?: readonly string[] | null;
  strongPoints?: readonly string[] | null;
  injuries?: ArmTechniqueFitInput['injuries'];
  deadPoints?: readonly string[] | null;
  forceProfile?: Partial<Record<ArmForceGrip, number>> | null;
  /** Вызывается при нажатии «Применить»: планировщик выставляет технику в форму. */
  onApply?: (technique: 'hook' | 'toproll' | 'press') => void;
  compact?: boolean;
}

const CONFIDENCE_RU: Record<ArmTechniqueAdvisorConfidence, string> = {
  low: 'мало данных',
  medium: 'средняя уверенность',
  high: 'высокая уверенность',
};

const CONFIDENCE_EN: Record<ArmTechniqueAdvisorConfidence, string> = {
  low: 'low data',
  medium: 'medium confidence',
  high: 'high confidence',
};

/** Пары «RU-строка движка → EN»: ES берёт точный ключ словаря, без рискованного шаблонного матчинга. */
function pickEngine(locale: ArmLang, ru: string, en: string): string {
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

export function ArmTechniqueAdvisorCard(props: ArmTechniqueAdvisorCardProps) {
  const locale = useArmLang();
  const en = locale !== 'ru';
  const t = (ru: string, en: string) => armPick(locale, ru, en);

  const rec = useMemo(
    () =>
      recommendArmTechnique({
        currentTechnique: props.currentTechnique,
        weakMuscles: props.weakPoints,
        strongMuscles: props.strongPoints,
        injuries: props.injuries,
        deadPoints: props.deadPoints,
        forceProfile: props.forceProfile,
      }),
    [
      props.currentTechnique,
      props.weakPoints,
      props.strongPoints,
      props.injuries,
      props.deadPoints,
      props.forceProfile,
    ],
  );

  const selected = String(props.currentTechnique || '').toLowerCase();
  const alreadyApplied = !!rec.recommended && selected === rec.recommended;
  const confidenceLabel = armPick(locale, CONFIDENCE_RU[rec.confidence], CONFIDENCE_EN[rec.confidence]);
  const tone = rec.confidence === 'low' ? 'muted' : rec.confidence === 'medium' ? 'info' : 'ok';

  return (
    <div
      className="av2-card av2-card-tight"
      data-arm="technique-advisor"
      data-confidence={rec.confidence}
      data-recommended={rec.recommended || ''}
    >
      <div className="av2-row av2-row-between">
        <span className="av2-label">
          {t('Подсказка техники (модель проекта)', 'Technique advisor (project model)')}
        </span>
        <ArmBadge tone={tone}>{confidenceLabel}</ArmBadge>
      </div>
      <p className="av2-sub" data-arm="technique-advisor-summary" style={{ marginTop: 4 }}>
        {pickEngine(locale, rec.summaryRu, rec.summaryEn)}
      </p>
      {rec.recommended && props.onApply ? (
        <div className="av2-row" style={{ marginBottom: 6 }}>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            data-arm="technique-advisor-apply"
            disabled={alreadyApplied}
            onClick={() => rec.recommended && props.onApply?.(rec.recommended)}
          >
            {alreadyApplied
              ? t('Техника уже выбрана', 'Technique already selected')
              : armTechniqueRecommendationApplyLabel(rec, en ? 'en' : 'ru')}
          </button>
        </div>
      ) : null}
      <div className="av2-stack">
        {rec.entries.map((e) => {
          const isRec = rec.recommended === e.technique;
          const isCur = selected === e.technique;
          const reasons = armPick(locale, e.reasonsRu, e.reasonsEn);
          const cautions = armPick(locale, e.cautionsRu, e.cautionsEn);
          return (
            <div
              key={e.technique}
              className="av2-card av2-card-tight"
              data-arm="technique-advisor-row"
              data-technique={e.technique}
              data-score={e.score}
            >
              <div className="av2-row av2-row-between">
                <strong>
                  {pickEngine(locale, e.labelRu, e.labelEn)}
                  {isCur ? ` · ${t('текущая', 'current')}` : ''}
                </strong>
                <span className="av2-row" style={{ gap: 6 }}>
                  {isRec ? <ArmBadge tone="ok">{t('совет', 'suggested')}</ArmBadge> : null}
                  <span className="av2-hint" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {e.score}/100
                  </span>
                </span>
              </div>
              <div className="av2-bar-track" style={{ marginTop: 4 }} aria-hidden="true">
                <div className="av2-bar-fill" style={{ width: `${e.score}%` }} />
              </div>
              {reasons.map((line, i) => (
                <p key={`r${i}`} className="av2-hint" style={{ margin: '4px 0 0' }}>
                  + {line}
                </p>
              ))}
              {cautions.map((line, i) => (
                <p key={`c${i}`} className="av2-hint" style={{ margin: '4px 0 0' }}>
                  − {line}
                </p>
              ))}
            </div>
          );
        })}
      </div>
      {!props.compact ? (
        <details style={{ marginTop: 6 }}>
          <summary className="av2-cap">{t('Границы модели', 'Model boundaries')}</summary>
          <p className="av2-hint" style={{ marginBottom: 0 }}>
            {pickEngine(locale, rec.boundariesRu, rec.boundariesEn)}
          </p>
        </details>
      ) : null}
    </div>
  );
}

/**
 * Редактор зон + подсказка техники для формы планировщика:
 * чипы «Слабые зоны» (до 2) и «Сильные стороны» (до 2; слабая зона приоритетнее и
 * блокирует выбор сильной) + карточка подсказки техники с кнопкой «Применить».
 */
export function ArmRuleZonesAndAdvisor(props: {
  weakPoints?: readonly string[] | null;
  strongPoints?: readonly string[] | null;
  onChangeZones: (next: { weakPoints: string[]; strongPoints: string[] }) => void;
  currentTechnique?: string | null;
  injuries?: ArmTechniqueFitInput['injuries'];
  deadPoints?: readonly string[] | null;
  forceProfile?: Partial<Record<ArmForceGrip, number>> | null;
  onApplyTechnique?: (technique: ArmWrestlingTechniqueId) => void;
  /** Только чипы зон, без карточки подсказки. */
  zonesOnly?: boolean;
}) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const weak = Array.isArray(props.weakPoints) ? props.weakPoints : [];
  const strong = Array.isArray(props.strongPoints) ? props.strongPoints : [];

  const toggleWeak = (m: string) => {
    const active = weak.includes(m);
    const nextWeak = active ? weak.filter((x) => x !== m) : [...weak, m].slice(0, 2);
    const nextStrong = active ? strong : strong.filter((x) => x !== m);
    props.onChangeZones({ weakPoints: nextWeak, strongPoints: nextStrong });
  };
  const toggleStrong = (m: string) => {
    if (weak.includes(m)) return;
    const active = strong.includes(m);
    const nextStrong = active ? strong.filter((x) => x !== m) : [...strong, m].slice(0, 2);
    props.onChangeZones({ weakPoints: [...weak], strongPoints: nextStrong });
  };

  return (
    <>
      <div data-arm="rule-weak-zones">
        <span className="av2-label">{t('Слабые зоны (нажмите, чтобы выбрать)', 'Weak points (tap to select)')}</span>
        <div className="av2-row" style={{ marginTop: 4 }}>
          {ARM_MUSCLES.map((m) => {
            const active = weak.includes(m);
            return (
              <button
                key={m}
                type="button"
                className="av2-chip"
                aria-pressed={active}
                data-arm="rule-weak-chip"
                data-muscle={m}
                onClick={() => toggleWeak(m)}
              >
                {pickEngine(locale, ARM_MUSCLE_RU[m] || m, ARM_MUSCLE_EN[m] || ARM_MUSCLE_RU[m] || m)}
              </button>
            );
          })}
        </div>
      </div>
      <div data-arm="rule-strong-zones" style={{ marginTop: 12 }}>
        <span className="av2-label">
          {t('Сильные стороны (нажмите, чтобы выбрать)', 'Strong points (tap to select)')}
        </span>
        <div className="av2-row" style={{ marginTop: 4 }}>
          {ARM_MUSCLES.map((m) => {
            const active = strong.includes(m);
            const blocked = weak.includes(m);
            return (
              <button
                key={m}
                type="button"
                className="av2-chip"
                aria-pressed={active}
                disabled={blocked}
                data-arm="rule-strong-chip"
                data-muscle={m}
                onClick={() => toggleStrong(m)}
              >
                {pickEngine(locale, ARM_MUSCLE_RU[m] || m, ARM_MUSCLE_EN[m] || ARM_MUSCLE_RU[m] || m)}
              </button>
            );
          })}
        </div>
        <p className="av2-hint" style={{ marginTop: 4 }}>
          {t(
            'До 2 мышц: сильные зоны получают поддерживающий объём ×0.9, приоритет — слабым зонам.',
            'Up to 2 muscles: strong points get maintenance volume ×0.9; weak points keep priority.',
          )}
        </p>
      </div>
      {!props.zonesOnly ? (
        <div style={{ marginTop: 12 }}>
          <ArmTechniqueAdvisorCard
            currentTechnique={props.currentTechnique}
            weakPoints={props.weakPoints}
            strongPoints={props.strongPoints}
            injuries={props.injuries}
            deadPoints={props.deadPoints}
            forceProfile={props.forceProfile}
            onApply={props.onApplyTechnique}
          />
        </div>
      ) : null}
    </>
  );
}

export default ArmTechniqueAdvisorCard;
