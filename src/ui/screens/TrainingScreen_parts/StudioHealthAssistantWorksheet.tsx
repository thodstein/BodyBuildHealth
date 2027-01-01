/**
 * StudioHealthAssistantWorksheet.tsx — X4 «Ассистент по вашим данным» студии «Здоровье».
 *
 * Локальные детерминированные ответы на вопросы строго по данным пользователя
 * (без сети, работают всегда) + опциональный AI-коуч (BYOK): лист `AiCoachSheet`
 * открывается только по явному нажатию, ключ и endpoint остаются на устройстве.
 * Расчёты и формулировки — в `health-assistant.engine`; здесь только представление
 * на примитивах StudioKit, классы `.health-assistant*`, токены темы.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import { WEARABLE_UPDATED_EVENT } from '../../../core/health-telemetry-bridge';
import {
  HEALTH_ASSISTANT_DISCLAIMER,
  HEALTH_ASSISTANT_QUESTIONS,
  answerHealthQuestion,
  buildHealthAssistantReport,
  buildHealthAssistantSummary,
  collectHealthAssistantData,
  type HealthAssistantAnswer,
} from '../../../engines/studios/health-assistant.engine';
import { AiCoachSheet } from './AiCoachSheet';
import { useHealthT } from './health-studio-i18n';
import { Field, Note, StatusTag, Worksheet } from './StudioKit';
import './StudioHealthAssistant.css';

export interface HealthAssistantWorksheetProps {
  onOpenSection?: (section: string) => void;
}

export const HealthAssistantWorksheet: React.FC<HealthAssistantWorksheetProps> = () => {
  const { t } = useHealthT();
  const linked = useDataLink();
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<HealthAssistantAnswer | null>(null);
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((value) => value + 1);
    if (typeof window === 'undefined') return;
    window.addEventListener(WEARABLE_UPDATED_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(WEARABLE_UPDATED_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  // Снимок входов: storage / he-wearable-updated сбрасывают кэш, следующий вопрос
  // пересчитывается по свежим данным (сам answerHealthQuestion читает их заново).
  const input = useMemo(
    () => ({ labs: linked.labs, labAnalysis: linked.labAnalysis, profile: linked.profile }),
    [linked.labs, linked.labAnalysis, linked.profile, tick],
  );

  // Отчёт для AI-коуча считается только при открытии листа (useMemo по open).
  const report = useMemo(() => {
    if (!open) return '';
    return buildHealthAssistantReport({
      labs: linked.labs,
      labAnalysis: linked.labAnalysis,
      profile: linked.profile,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const summary = useMemo(() => {
    if (!open) return '';
    return buildHealthAssistantSummary(
      collectHealthAssistantData({
        labs: linked.labs,
        labAnalysis: linked.labAnalysis,
        profile: linked.profile,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const ask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setAnswer(answerHealthQuestion(trimmed, input));
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    ask(query);
  };

  const onChip = (question: string) => {
    setQuery(question);
    ask(question);
  };

  return (
    <>
      <Worksheet
        label={t('Ассистент по вашим данным', 'Assistant on your data')}
        desc={t(
          'Локальные ответы по вашим данным без сети + опционально AI-коуч (BYOK, только по вашему нажатию)',
          'Local answers from your data without network + optional AI coach (BYOK, only on your tap)',
        )}
      >
        <div
          className="health-assistant"
          role="region"
          aria-label={t('Ассистент по вашим данным', 'Assistant on your data')}
        >
          <Note tone="neutral">{HEALTH_ASSISTANT_DISCLAIMER}</Note>

          <div className="health-assistant-chips" role="group" aria-label={t('Быстрые вопросы', 'Quick questions')}>
            {HEALTH_ASSISTANT_QUESTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="health-assistant-chip"
                data-question-id={item.id}
                onClick={() => onChip(item.question)}
              >
                {item.question}
              </button>
            ))}
          </div>

          <form className="health-assistant-form" onSubmit={onSubmit}>
            <Field label={t('Вопрос по вашим данным', 'Question about your data')} htmlFor="health-assistant-question">
              <input
                id="health-assistant-question"
                className="tstudio-input health-assistant-input"
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('Например: что с анализами?', 'For example: what do my labs show?')}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <button
              type="submit"
              className="tstudio-btn health-assistant-submit"
              data-kind="primary"
              disabled={!query.trim()}
            >
              {t('Ответить', 'Answer')}
            </button>
          </form>

          {answer ? (
            <div className="health-assistant-answer" role="status" aria-live="polite">
              <div className="health-assistant-answer-head">
                <strong className="health-assistant-answer-title">{t('Ответ', 'Answer')}</strong>
                <StatusTag tone={answer.matched ? 'ok' : 'neutral'}>
                  {t('Локальный ответ (без сети)', 'Local answer (offline)')}
                </StatusTag>
              </div>
              <output className="health-assistant-output" aria-label={t('Ответ ассистента', 'Assistant answer')}>
                {answer.answer}
              </output>
              {answer.sources.length > 0 ? (
                <p className="health-assistant-sources">
                  {t('Источники:', 'Sources:')} {answer.sources.join(', ')}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="health-assistant-ai">
            <button
              type="button"
              className="tstudio-btn health-assistant-ai-btn"
              data-kind="primary"
              onClick={() => setOpen(true)}
            >
              {t('Спросить AI-коуча (BYOK)', 'Ask the AI coach (BYOK)')}
            </button>
            <p className="health-assistant-ai-note">
              {t(
                'AI-коуч выключен по умолчанию; ключ хранится только на этом устройстве и уходит лишь на указанный endpoint при нажатии «Спросить». Без ключа работает детерминированный отчёт.',
                'AI coach is off by default; the key is stored on this device only and is sent only to the endpoint you specify when you tap “Ask”. Without a key, a deterministic report works.',
              )}
            </p>
          </div>
        </div>
      </Worksheet>

      <AiCoachSheet open={open} onClose={() => setOpen(false)} reportText={report} summary={summary} />
    </>
  );
};

export default HealthAssistantWorksheet;
