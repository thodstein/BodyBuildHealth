/**
 * arm-recovery-card.tsx — P2-4: вкладка «Восстановление» в базе знаний ARM.
 *
 * Сон, энергодиступность/REDs, состав тела, белок и риски плеча в армрестлинге:
 * только проверенные источники (PMID/DOI) и честные границы. Приложение не
 * назначает калории/граммы/добавки и не ставит диагноз. RU/EN/ES через ARM-язык.
 */
import { useMemo, useState } from 'react';
import { ARM_ES, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import {
  ARM_RECOVERY_DISCLAIMER,
  ARM_RECOVERY_DISCLAIMER_EN,
  ARM_RECOVERY_LEVEL_EN,
  ARM_RECOVERY_LEVEL_RU,
  ARM_RECOVERY_SOURCES,
  ARM_RECOVERY_TOPICS,
  armRecoverySourcesFor,
  countArmRecoverySourcesWithDoi,
  searchArmRecovery,
  type ArmRecoverySource,
  type ArmRecoveryTopicId,
} from '../../../engines/arm/arm-recovery-evidence.engine';
import { ArmBadge } from './arm-ui-states';

const SOURCE_BY_ID = new Map<string, ArmRecoverySource>(ARM_RECOVERY_SOURCES.map((s) => [s.id, s]));

/** Пары «RU-строка движка → EN»: ES берёт точный ключ словаря, без рискованного шаблонного матчинга. */
function pickEngine(locale: ArmLang, ru: string, en: string): string {
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

export function ArmRecoveryEvidencePanel() {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<ArmRecoveryTopicId | null>('sleep');
  const hits = useMemo(() => searchArmRecovery(q), [q]);
  const topicIds = useMemo(() => new Set(hits.filter((h) => h.kind === 'topic').map((h) => h.id)), [hits]);
  const sourceIds = useMemo(() => hits.filter((h) => h.kind === 'source').map((h) => h.id), [hits]);
  const topics = ARM_RECOVERY_TOPICS.filter((topic) => topicIds.has(topic.id));
  const matchedSources = sourceIds.map((id) => SOURCE_BY_ID.get(id)).filter((s): s is ArmRecoverySource => !!s);
  const withDoi = countArmRecoverySourcesWithDoi();

  return (
    <div data-arm="recovery-panel">
      <p className="av2-sub">
        {t(
          `${ARM_RECOVERY_TOPICS.length} тем о восстановлении и ${ARM_RECOVERY_SOURCES.length} проверенных источников (${withDoi} с PMID и DOI). Это не медицинская рекомендация и не персональный план питания: приложение не считает калории, граммы белка и не назначает добавки.`,
          `${ARM_RECOVERY_TOPICS.length} recovery topics and ${ARM_RECOVERY_SOURCES.length} verified sources (${withDoi} with PMID and DOI). This is not medical advice or a personal nutrition plan: the app does not calculate calories or protein grams and does not prescribe supplements.`,
        )}
      </p>

      <label className="av2-field" style={{ marginBottom: 10 }}>
        <span className="av2-label">{t('Поиск по темам и источникам', 'Search topics and sources')}</span>
        <input
          className="av2-input"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Например: сон, REDs, белок, PMID…', 'e.g. sleep, REDs, protein, PMID…')}
          aria-label={t('Поиск по восстановлению и источникам', 'Search recovery and sources')}
          data-arm="recovery-search"
        />
      </label>

      {topics.length === 0 && matchedSources.length === 0 ? (
        <div className="av2-card av2-card-tight">
          <p className="av2-sub">{t('Ничего не найдено — измените запрос.', 'Nothing found — try another query.')}</p>
        </div>
      ) : null}

      {topics.length > 0 ? (
        <div className="av2-stack">
          {topics.map((topic) => {
            const expanded = openId === topic.id;
            const sources = armRecoverySourcesFor(topic.id);
            const levelLabel = pickEngine(
              locale,
              ARM_RECOVERY_LEVEL_RU[topic.level],
              ARM_RECOVERY_LEVEL_EN[topic.level],
            );
            const actions = locale === 'ru' ? topic.actions : topic.actionsEn;
            return (
              <div key={topic.id} className="av2-card av2-card-tight" data-arm="recovery-topic" data-topic={topic.id}>
                <button
                  type="button"
                  className="av2-accordion-head"
                  aria-expanded={expanded}
                  onClick={() => setOpenId(expanded ? null : topic.id)}
                >
                  <span className="av2-accordion-title">{pickEngine(locale, topic.title, topic.titleEn)}</span>
                  <span className="av2-row" style={{ gap: 6 }}>
                    <ArmBadge tone={topic.level === 'observational' ? 'warn' : 'info'}>{levelLabel}</ArmBadge>
                    <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                  </span>
                </button>
                {expanded ? (
                  <div className="av2-principle-body">
                    <p>{pickEngine(locale, topic.summary, topic.summaryEn)}</p>
                    <ul className="av2-list">
                      {actions.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                    <p className="av2-cap">
                      {t(`Источники темы (${sources.length}):`, `Topic sources (${sources.length}):`)}
                    </p>
                    <ul className="av2-list">
                      {sources.map((s) => (
                        <li key={s.id} className="av2-hint" data-arm="recovery-topic-source" data-source={s.id}>
                          <strong>{pickEngine(locale, s.label, s.labelEn)}</strong> —{' '}
                          {pickEngine(locale, s.value, s.valueEn)}
                          <br />
                          <span className="av2-cap">
                            {pickEngine(locale, s.citation, s.citationEn)}. {pickEngine(locale, s.note, s.noteEn)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="av2-sub" style={{ marginTop: 4 }}>
                    {pickEngine(locale, topic.summary, topic.summaryEn)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {matchedSources.length > 0 ? (
        <div className="av2-stack" style={{ marginTop: 10 }}>
          <p className="av2-label" style={{ marginBottom: 0 }}>
            {t(`Найденные источники (${matchedSources.length})`, `Matching sources (${matchedSources.length})`)}
          </p>
          {matchedSources.map((s) => (
            <details key={s.id} className="av2-card av2-card-tight" data-arm="recovery-source" data-source={s.id}>
              <summary className="av2-term-summary">
                <strong>{pickEngine(locale, s.label, s.labelEn)}</strong>
                <span className="av2-cap">{pickEngine(locale, s.citation, s.citationEn)}</span>
              </summary>
              <p style={{ margin: '8px 0 4px' }}>{pickEngine(locale, s.value, s.valueEn)}</p>
              <p className="av2-cap" style={{ marginBottom: 0 }}>
                {pickEngine(locale, s.note, s.noteEn)}
              </p>
            </details>
          ))}
        </div>
      ) : null}

      <div className="av2-notice av2-notice-warn" role="note" data-arm="recovery-disclaimer" style={{ marginTop: 10 }}>
        {pickEngine(locale, ARM_RECOVERY_DISCLAIMER, ARM_RECOVERY_DISCLAIMER_EN)}
      </div>
    </div>
  );
}

export default ArmRecoveryEvidencePanel;
