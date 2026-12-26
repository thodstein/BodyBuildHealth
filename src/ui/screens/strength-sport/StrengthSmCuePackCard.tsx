/**
 * StrengthSmCuePackCard.tsx — Cue/Drill Pack стронга (волны 7–8).
 * 18 тегов ошибок: ошибка → причина → cue → дриллы/коррекции + 16 фазовых
 * гайдов (все SM_BIOMECH) и conditioning-блок. Контент из SM_CORRECTIVES/SM_BIOMECH (без новых чисел/PMID),
 * образовательный методический ориентир, не медицинская рекомендация.
 */
import React from 'react';
import {
  SM_CUE_PACK,
  SM_CUE_PACK_CONDITIONING,
  SM_CUE_PACK_DISCLAIMER,
  SM_CUE_PACK_EVENT_GUIDES,
  SM_CUE_PACK_EVIDENCE_RU,
  searchSmCuePack,
  searchSmCuePackConditioning,
  searchSmCuePackEventGuides,
  smCuePackAsText,
  smCuePackConditioningAsText,
  smCuePackConditioningGoalAsText,
  smCuePackEventGuideAsText,
  type SmCuePackEntry,
} from '../../../engines/strength-sport/strength-sport-sm-cue-pack.engine';
import { SM_WEAKPOINT_LABELS } from '../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import { Badge, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

const entryStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'var(--surface-2, #181d26)',
};

const lineStyle: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.5,
};

const listStyle: React.CSSProperties = {
  margin: '4px 0 0',
  paddingLeft: 18,
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
};

const badgeStyle: React.CSSProperties = {
  fontSize: 10,
  padding: '3px 8px',
  lineHeight: 1.3,
};

const subHeadingStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.3,
};

export interface StrengthSmCuePackCardProps {
  /** Открыта ли карточка по умолчанию (её можно свернуть/развернуть). */
  defaultOpen?: boolean;
}

export const StrengthSmCuePackCard: React.FC<StrengthSmCuePackCardProps> = ({ defaultOpen = true }) => {
  const { L } = useSsT();
  const [query, setQuery] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState<{
    id: string;
    label: string;
    ok: boolean;
    reason?: 'empty' | 'copy';
  } | null>(null);
  const copySeqRef = React.useRef(0);
  const trimmed = query.trim();

  const handleCopy = async (id: string, label: string, text: string) => {
    const seq = ++copySeqRef.current;
    if (!text) {
      setCopyStatus({ id, label, ok: false, reason: 'empty' });
      return;
    }
    const ok = await copyText(text);
    // Устаревший ответ (быстрый клик A→B) не перетирает свежий статус.
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ id, label, ok, reason: ok ? undefined : 'copy' });
  };

  const entries = React.useMemo<readonly SmCuePackEntry[]>(
    () => (trimmed ? searchSmCuePack(query) : SM_CUE_PACK),
    [query, trimmed],
  );
  const guides = React.useMemo(
    () => (trimmed ? searchSmCuePackEventGuides(query) : SM_CUE_PACK_EVENT_GUIDES),
    [query, trimmed],
  );
  const condPack = React.useMemo(() => {
    if (!trimmed) return SM_CUE_PACK_CONDITIONING;
    return searchSmCuePackConditioning(query)[0] ?? null;
  }, [query, trimmed]);
  const isEmpty = entries.length === 0 && guides.length === 0 && !condPack;

  return (
    <div data-ss="sm-cue-pack">
      <SectionCard
        icon="🧭"
        title={L(
          'Cue-пак стронга: ошибка → причина → cue → дрилл',
          'Strongman cue pack: mistake → cause → cue → drill',
        )}
        subtitle={L(
          '18 тегов ошибок · 16 фазовых гайдов · кондиция',
          '18 mistake tags · 16 phase guides · conditioning',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={L(
          `${SM_CUE_PACK.length} тегов · ${SM_CUE_PACK_EVENT_GUIDES.length} фазовых гайдов`,
          `${SM_CUE_PACK.length} tags · ${SM_CUE_PACK_EVENT_GUIDES.length} phase guides`,
        )}
      >
        <div style={cardStyle}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
            {L('Поиск по ошибкам и cue', 'Search mistakes and cues')}
            <input
              type="search"
              data-ss="sm-cue-pack-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L('напр. «йок», «камень» или «brace»', 'e.g. “yoke”, “stone” or “brace”')}
              aria-label={L('Поиск по ошибкам и cue стронга', 'Search strongman mistakes and cues')}
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div
            data-ss="sm-cue-pack-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {L(
              `Показано ${entries.length} из ${SM_CUE_PACK.length} записей`,
              `Showing ${entries.length} of ${SM_CUE_PACK.length} entries`,
            )}
          </div>

          <div
            data-ss="sm-cue-pack-guides-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {L(
              `Гайдов: ${guides.length} из ${SM_CUE_PACK_EVENT_GUIDES.length}`,
              `Guides: ${guides.length} of ${SM_CUE_PACK_EVENT_GUIDES.length}`,
            )}
          </div>

          <div
            data-ss="sm-cue-pack-cond-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {L(
              `Кондиция: ${condPack ? condPack.goals.length : 0} из ${SM_CUE_PACK_CONDITIONING.goals.length} целей`,
              `Conditioning: ${condPack ? condPack.goals.length : 0} of ${SM_CUE_PACK_CONDITIONING.goals.length} goals`,
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="sm-cue-pack-copy-conditioning"
              aria-label={L('Скопировать кондицию целиком', 'Copy all conditioning')}
              onClick={() =>
                void handleCopy(
                  'conditioning-all',
                  L('кондиция целиком', 'all conditioning'),
                  condPack ? smCuePackConditioningAsText(condPack) : '',
                )
              }
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                background: 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
              }}
            >
              {L('📋 Копировать кондицию', '📋 Copy conditioning')}
            </button>
          </div>

          {copyStatus && (
            <span
              data-ss="sm-cue-pack-copy-status"
              data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {copyStatus.ok
                ? L(`Скопировано: ${copyStatus.label}`, `Copied: ${copyStatus.label}`)
                : copyStatus.reason === 'empty'
                  ? L(
                      'Кондиция недоступна по текущему запросу поиска',
                      'Conditioning unavailable for the current search query',
                    )
                  : L('Не удалось скопировать — буфер недоступен', 'Copy failed — clipboard unavailable')}
            </span>
          )}

          {isEmpty && (
            <div data-ss="sm-cue-pack-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              {L(
                'Ничего не найдено — измените запрос или очистите поиск.',
                'Nothing found — change the query or clear the search.',
              )}
            </div>
          )}

          <div data-ss="sm-cue-pack-tags" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={subHeadingStyle}>{L('Теги ошибок', 'Mistake tags')}</div>
            {entries.map((entry) => (
              <div key={entry.id} data-sm-cue-tag={entry.tag} data-sm-cue-evidence={entry.evidence} style={entryStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                    {entry.label}
                  </span>
                  {entry.events.map((ev) => (
                    <span key={`ev-${ev}`} data-sm-cue-event={ev}>
                      <Badge style={badgeStyle}>{ev}</Badge>
                    </span>
                  ))}
                  {entry.phases.map((ph) => (
                    <span key={`ph-${ph}`} data-sm-cue-phase={ph}>
                      <Badge style={badgeStyle}>
                        {SM_WEAKPOINT_LABELS[ph as keyof typeof SM_WEAKPOINT_LABELS] ?? ph}
                      </Badge>
                    </span>
                  ))}
                </div>

                <div style={lineStyle}>
                  <b>{L('Причина:', 'Cause:')}</b> {entry.cause}
                </div>

                <div style={lineStyle}>
                  <b>Cue:</b> {entry.cue}
                </div>

                <div style={lineStyle}>
                  <b>{L('Дриллы:', 'Drills:')}</b>
                  <ul style={listStyle}>
                    {entry.drills.map((drill, i) => (
                      <li key={i}>{drill}</li>
                    ))}
                  </ul>
                </div>

                <div data-sm-cue-correctives style={lineStyle}>
                  <b>{L('Коррекции:', 'Corrections:')}</b>
                  <ul style={listStyle}>
                    {entry.correctiveIds.map((id) => (
                      <li key={id}>{id}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                  <b>{L('Источник:', 'Source:')}</b> {entry.source} · <b>{L('Уровень:', 'Level:')}</b>{' '}
                  {SM_CUE_PACK_EVIDENCE_RU[entry.evidence] ?? entry.evidence}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    data-ss="sm-cue-pack-copy"
                    data-copy-id={entry.tag}
                    aria-label={L(`Скопировать: ${entry.label}`, `Copy: ${entry.label}`)}
                    onClick={() => void handleCopy(entry.tag, entry.label, smCuePackAsText(entry))}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    {L('📋 Копировать', '📋 Copy')}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div data-ss="sm-cue-pack-event-guides" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={subHeadingStyle}>{L('Фазовые гайды ивентов', 'Event phase guides')}</div>
            {guides.map((guide) => (
              <div
                key={guide.id}
                data-sm-event-guide-id={guide.id}
                data-sm-event-guide-phase={guide.phase}
                style={entryStyle}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                    {guide.title}
                  </span>
                  <Badge style={badgeStyle}>{guide.event}</Badge>
                </div>

                <div style={lineStyle}>
                  <b>{L('Биомеханика:', 'Biomechanics:')}</b> {guide.why}
                </div>

                <div style={lineStyle}>
                  <b>Cue:</b>
                  <ul style={listStyle}>
                    {guide.cues.map((cue, i) => (
                      <li key={i}>{cue}</li>
                    ))}
                  </ul>
                </div>

                <div style={lineStyle}>
                  <b>{L('Ошибки:', 'Mistakes:')}</b>
                  <ul style={listStyle}>
                    {guide.mistakes.map((mistake, i) => (
                      <li key={i}>{mistake}</li>
                    ))}
                  </ul>
                </div>

                <div style={lineStyle}>
                  <b>{L('Дриллы:', 'Drills:')}</b>
                  <ul style={listStyle}>
                    {guide.drills.map((drill, i) => (
                      <li key={i}>{drill}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                  <b>{L('Источник:', 'Source:')}</b> {guide.source}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    data-ss="sm-cue-pack-copy"
                    data-copy-id={guide.id}
                    aria-label={L(`Скопировать: ${guide.title}`, `Copy: ${guide.title}`)}
                    onClick={() => void handleCopy(guide.id, guide.title, smCuePackEventGuideAsText(guide))}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    {L('📋 Копировать', '📋 Copy')}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {condPack && (
            <div data-ss="sm-cue-pack-conditioning" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={subHeadingStyle}>{condPack.title}</div>
              <div data-ss="sm-cue-pack-cond-goals" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {condPack.goals.map((g) => (
                  <div key={g.id} data-sm-cue-cond={g.id} style={entryStyle}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                      {g.label}
                    </div>
                    <div style={lineStyle}>
                      <b>{L('Модальность:', 'Modality:')}</b> {g.modality}
                    </div>
                    <div style={lineStyle}>
                      <b>{L('Протокол:', 'Protocol:')}</b> {g.protocol} · <b>{L('Зона:', 'Zone:')}</b> {g.hrZone}
                    </div>
                    <div style={lineStyle}>{g.note}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        data-ss="sm-cue-pack-copy"
                        data-copy-id={g.id}
                        aria-label={L(`Скопировать: ${g.label}`, `Copy: ${g.label}`)}
                        onClick={() => void handleCopy(g.id, g.label, smCuePackConditioningGoalAsText(condPack, g.id))}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                        }}
                      >
                        {L('📋 Копировать', '📋 Copy')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div style={lineStyle}>
                <b>Cue:</b>
                <ul style={listStyle}>
                  {condPack.cues.map((cue, i) => (
                    <li key={i}>{cue}</li>
                  ))}
                </ul>
              </div>
              <div style={lineStyle}>
                <b>{L('Ошибки:', 'Mistakes:')}</b>
                <ul style={listStyle}>
                  {condPack.mistakes.map((mistake, i) => (
                    <li key={i}>{mistake}</li>
                  ))}
                </ul>
              </div>
              <div style={lineStyle}>
                <b>{L('Дриллы:', 'Drills:')}</b>
                <ul style={listStyle}>
                  {condPack.drills.map((drill, i) => (
                    <li key={i}>{drill}</li>
                  ))}
                </ul>
              </div>
              <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                <b>{L('Источник:', 'Source:')}</b> {condPack.source}
              </div>
            </div>
          )}

          <div
            data-ss="sm-cue-pack-disclaimer"
            style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}
          >
            {SM_CUE_PACK_DISCLAIMER}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
