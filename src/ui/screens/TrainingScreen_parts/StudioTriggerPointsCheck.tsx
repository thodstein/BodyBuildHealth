/**
 * StudioTriggerPointsCheck.tsx — вкладка «Проверка» (JT W4): 4 шага.
 *
 *  1) где болит — 1–3 области из 16;
 *  2) характер / что усиливает / длительность (чипы);
 *  3) red-flag скрин двух уровней («срочно сегодня» / «к врачу в течение дней»);
 *  4) результат: мышцы-кандидаты + «обсудите с врачом/тренером» + ссылки; при
 *     любом отмеченном red flag — стоп-экран, мышцы не показываются.
 *
 * Расчёты — `trigger-point-screening.engine.ts`; UI — только представление.
 */
import React, { useMemo, useState } from 'react';
import type { BodyPainRegionId, LocatorData, TriggerMuscleDef } from '../../../data/myofascial/types';
import { painRegionLabel } from '../../../data/myofascial/mapping';
import {
  EMPTY_SCREENING_ANSWERS,
  TP_AGGRAVATOR_OPTIONS,
  TP_DURATION_OPTIONS,
  TP_FEELING_OPTIONS,
  TP_RED_FLAGS,
  TP_SCREENING_DISCLAIMER_RU,
  evaluateTriggerScreening,
  isStep1Valid,
  redFlagsByLevel,
  screeningOutcomeNote,
  type TpScreeningAnswers,
} from '../../../engines/studios/trigger-point-screening.engine';
import { Note, StatusTag, Worksheet } from './StudioKit';
import { useTpI18n } from './trigger-points-i18n';

export interface TpCheckPanelProps {
  locator: LocatorData;
  musclesById: Map<string, TriggerMuscleDef>;
  onOpenMuscle: (id: string) => void;
  onOpenStudio?: (tab: string) => void;
  onGoDiary: (areas?: BodyPainRegionId[]) => void;
  onOpenGuide?: (slug: string) => void;
}

const REGION_IDS: BodyPainRegionId[] = [
  'head',
  'neck',
  'shoulder',
  'upper_arm',
  'forearm',
  'hand',
  'chest',
  'upper_back',
  'mid_back',
  'lower_back',
  'abdomen',
  'hip',
  'thigh',
  'knee',
  'lower_leg',
  'foot',
];

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export const TpCheckPanel: React.FC<TpCheckPanelProps> = ({
  locator,
  musclesById,
  onOpenMuscle,
  onOpenStudio,
  onGoDiary,
  onOpenGuide,
}) => {
  const { t, locale } = useTpI18n();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [answers, setAnswers] = useState<TpScreeningAnswers>(EMPTY_SCREENING_ANSWERS);

  const urgentFlags = useMemo(() => redFlagsByLevel('urgent'), []);
  const clinicianFlags = useMemo(() => redFlagsByLevel('clinician'), []);
  const result = useMemo(
    () => (step === 4 ? evaluateTriggerScreening(answers, locator, musclesById, 12) : null),
    [step, answers, locator, musclesById],
  );

  const stepTitle = (n: 1 | 2 | 3 | 4) =>
    n === 1
      ? t('Шаг 1 · Где болит', 'Step 1 · Where it hurts')
      : n === 2
        ? t('Шаг 2 · Как ощущается', 'Step 2 · How it feels')
        : n === 3
          ? t('Шаг 3 · Вопросы', 'Step 3 · Questions')
          : t('Шаг 4 · Результат', 'Step 4 · Result');

  const reset = () => {
    setAnswers(EMPTY_SCREENING_ANSWERS);
    setStep(1);
  };

  const areaLabel = (id: string) => painRegionLabel(id, locale);
  const labelOfFlag = (it: (typeof TP_RED_FLAGS)[number]) => (locale === 'en' ? it.textEn : it.textRu);

  return (
    <div className="tp-check" data-tp-check-step={step}>
      <ol className="tp-steps" aria-label={t('Шаги проверки', 'Check steps')}>
        {([1, 2, 3, 4] as const).map((n) => (
          <li
            key={n}
            data-state={step === n ? 'current' : step > n ? 'done' : 'todo'}
            aria-current={step === n ? 'step' : undefined}
          >
            <span>{stepTitle(n)}</span>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <Worksheet
          label={stepTitle(1)}
          desc={t('Выберите 1–3 области, где боль сильнее всего.', 'Pick 1–3 areas where pain is strongest.')}
        >
          <div className="tp-areas" role="group" aria-label={t('Области боли', 'Pain areas')}>
            {REGION_IDS.map((rid) => {
              const pressed = answers.areas.includes(rid);
              const disable = !pressed && answers.areas.length >= 3;
              return (
                <button
                  key={rid}
                  type="button"
                  className="tp-area-btn"
                  data-tp-check-area={rid}
                  aria-pressed={pressed}
                  disabled={disable}
                  onClick={() => setAnswers((a) => ({ ...a, areas: toggle(a.areas, rid) }))}
                >
                  {areaLabel(rid)}
                </button>
              );
            })}
          </div>
          <p className="tp-count" role="status">
            {t(`Выбрано: ${answers.areas.length} из 3`, `Selected: ${answers.areas.length} of 3`)}
          </p>
          <div className="tp-actions">
            <button type="button" className="tp-btn" disabled={!isStep1Valid(answers)} onClick={() => setStep(2)}>
              {t('Далее', 'Next')} →
            </button>
          </div>
        </Worksheet>
      ) : null}

      {step === 2 ? (
        <Worksheet
          label={stepTitle(2)}
          desc={t(
            'Отметьте всё, что подходит; это не влияет на диагноз — только на подсказки.',
            'Select whatever fits; this does not set a diagnosis.',
          )}
        >
          <div className="tp-check-group">
            <p className="tp-check-sub">{t('Как ощущается?', 'How does it feel?')}</p>
            <div className="tp-chiprow">
              {TP_FEELING_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="tp-chip"
                  aria-pressed={answers.feelings.includes(o.id)}
                  onClick={() => setAnswers((a) => ({ ...a, feelings: toggle(a.feelings, o.id) }))}
                >
                  {locale === 'en' ? o.en : o.ru}
                </button>
              ))}
            </div>
          </div>
          <div className="tp-check-group">
            <p className="tp-check-sub">{t('Что усиливает?', 'What makes it worse?')}</p>
            <div className="tp-chiprow">
              {TP_AGGRAVATOR_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="tp-chip"
                  aria-pressed={answers.aggravators.includes(o.id)}
                  onClick={() => setAnswers((a) => ({ ...a, aggravators: toggle(a.aggravators, o.id) }))}
                >
                  {locale === 'en' ? o.en : o.ru}
                </button>
              ))}
            </div>
          </div>
          <div className="tp-check-group">
            <p className="tp-check-sub">{t('Сколько длится?', 'How long?')}</p>
            <div className="tp-chiprow">
              {TP_DURATION_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="tp-chip"
                  aria-pressed={answers.duration === o.id}
                  onClick={() => setAnswers((a) => ({ ...a, duration: a.duration === o.id ? undefined : o.id }))}
                >
                  {locale === 'en' ? o.en : o.ru}
                </button>
              ))}
            </div>
          </div>
          <div className="tp-actions">
            <button type="button" className="tp-linkbtn" onClick={() => setStep(1)}>
              ← {t('Назад', 'Back')}
            </button>
            <button type="button" className="tp-btn" onClick={() => setStep(3)}>
              {t('Далее', 'Next')} →
            </button>
          </div>
        </Worksheet>
      ) : null}

      {step === 3 ? (
        <Worksheet
          label={stepTitle(3)}
          desc={t(
            'Сначала — самое важное: отметьте признаки, при которых нужен врач. Это не диагноз.',
            'First things first: mark any sign that calls for a doctor. This is not a diagnosis.',
          )}
        >
          <Note tone="danger">
            {t('Срочно сегодня — обратитесь за медицинской помощью сейчас.', 'Urgent today — seek medical care now.')}
          </Note>
          <div className="tp-chiprow" role="group" aria-label={t('Срочно сегодня', 'Urgent today')}>
            {urgentFlags.map((f) => (
              <button
                key={f.id}
                type="button"
                className="tp-chip tp-chip-danger"
                data-tp-flag={f.id}
                aria-pressed={answers.redFlags.includes(f.id)}
                onClick={() => setAnswers((a) => ({ ...a, redFlags: toggle(a.redFlags, f.id) }))}
              >
                {labelOfFlag(f)}
              </button>
            ))}
          </div>
          <Note tone="warn">
            {t('К врачу в течение дней — плановый осмотр.', 'See a doctor within days — planned assessment.')}
          </Note>
          <div className="tp-chiprow" role="group" aria-label={t('К врачу в течение дней', 'See a doctor within days')}>
            {clinicianFlags.map((f) => (
              <button
                key={f.id}
                type="button"
                className="tp-chip tp-chip-warn"
                data-tp-flag={f.id}
                aria-pressed={answers.redFlags.includes(f.id)}
                onClick={() => setAnswers((a) => ({ ...a, redFlags: toggle(a.redFlags, f.id) }))}
              >
                {labelOfFlag(f)}
              </button>
            ))}
          </div>
          <div className="tp-actions">
            <button type="button" className="tp-linkbtn" onClick={() => setStep(2)}>
              ← {t('Назад', 'Back')}
            </button>
            <button type="button" className="tp-btn" onClick={() => setStep(4)}>
              {t('Показать результат', 'Show result')}
            </button>
          </div>
        </Worksheet>
      ) : null}

      {step === 4 && result ? (
        result.stop ? (
          <div className="tp-stop" data-tp-stop={result.level} role="alert" aria-live="assertive">
            <p className="tp-stop-title">
              {result.level === 'urgent'
                ? t('Обратитесь за медицинской помощью сегодня', 'Seek medical care today')
                : t('Обратитесь к врачу в ближайшие дни', 'See a doctor within the next few days')}
            </p>
            <p className="tp-stop-text">
              {t(
                'Вы отметили признак, при котором самопомощь не заменяет осмотр. Мышцы-кандидаты в этом случае не показываются.',
                'You marked a sign where self-care does not replace an examination. Candidate muscles are not shown in this case.',
              )}
            </p>
            <ul className="tp-stop-list">
              {[...result.urgent, ...result.clinician].map((f) => (
                <li key={f.id}>{labelOfFlag(f)}</li>
              ))}
            </ul>
            <div className="tp-actions">
              <button type="button" className="tp-btn" onClick={reset}>
                {t('Пройти заново', 'Start over')}
              </button>
              {onOpenGuide ? (
                <>
                  <button type="button" className="tp-linkbtn" onClick={() => onOpenGuide('red-flags-urgent')}>
                    {t('Красные флаги (гайд)', 'Red flags (guide)')}
                  </button>
                  <button type="button" className="tp-linkbtn" onClick={() => onOpenGuide('when-to-see-doctor')}>
                    {t('Когда идти к врачу (гайд)', 'When to see a doctor (guide)')}
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ) : (
          <Worksheet label={stepTitle(4)} desc={screeningOutcomeNote(false)}>
            {result.candidates.length === 0 ? (
              <p className="tp-dim">{t('Для выбранных областей нет данных.', 'No data for the selected areas.')}</p>
            ) : (
              <ul className="tp-cand-list">
                {result.candidates.map(({ muscle, areas }) => (
                  <li key={muscle.id} className="tp-cand">
                    <div className="tp-cand-head">
                      <strong className="tp-cand-name">
                        {locale === 'en' ? muscle.name : muscle.nameRu || muscle.name}
                      </strong>
                      <span className="tp-cand-tps">
                        {areas.map((a) => (
                          <StatusTag key={a} tone="signal">
                            {areaLabel(a)}
                          </StatusTag>
                        ))}
                      </span>
                    </div>
                    <p className="tp-cand-pattern">{muscle.triggerPoints[0]?.referralText || ''}</p>
                    <div className="tp-cand-foot">
                      <span className="tp-dim">
                        {muscle.trpCount} {t('ТТ', 'TrPs')}
                      </span>
                      <button type="button" className="tp-linkbtn" onClick={() => onOpenMuscle(muscle.id)}>
                        {t('Открыть досье', 'Open dossier')} →
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="tp-actions tp-actions-wrap">
              <button type="button" className="tp-btn" onClick={() => onGoDiary(answers.areas)}>
                {t('Записать в дневник', 'Save to diary')}
              </button>
              <button type="button" className="tp-linkbtn" onClick={reset}>
                {t('Пройти заново', 'Start over')}
              </button>
              {onOpenStudio ? (
                <>
                  <button type="button" className="tp-linkbtn" onClick={() => onOpenStudio('diagnostic_studio')}>
                    {t('Открыть в Студии диагностики', 'Open in Diagnostics studio')}
                  </button>
                  <button type="button" className="tp-linkbtn" onClick={() => onOpenStudio('biomechanics_lab')}>
                    {t('Биомеханика → Анатомия', 'Biomechanics → Anatomy')}
                  </button>
                </>
              ) : null}
            </div>
          </Worksheet>
        )
      ) : null}

      <Note tone="neutral">
        {t(
          TP_SCREENING_DISCLAIMER_RU,
          'This check is for reference and is not a diagnosis: it suggests muscles that may refer pain to the selected areas and when to see a doctor.',
        )}
      </Note>
    </div>
  );
};
