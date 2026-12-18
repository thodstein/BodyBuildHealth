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

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.45,
};

const entryStyle: React.CSSProperties = {
  border: '0.5px solid rgba(84,84,88,0.34)',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'rgba(58,58,60,0.30)',
};

const lineStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#fff',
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
  color: '#fff',
  lineHeight: 1.3,
};

export interface StrengthSmCuePackCardProps {
  /** Открыта ли карточка по умолчанию (её можно свернуть/развернуть). */
  defaultOpen?: boolean;
}

export const StrengthSmCuePackCard: React.FC<StrengthSmCuePackCardProps> = ({ defaultOpen = true }) => {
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
        title="Cue-пак стронга: ошибка → причина → cue → дрилл"
        subtitle="18 тегов ошибок · 16 фазовых гайдов · кондиция"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={`${SM_CUE_PACK.length} тегов · ${SM_CUE_PACK_EVENT_GUIDES.length} фазовых гайдов`}
      >
        <div style={cardStyle}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
            Поиск по ошибкам и cue
            <input
              type="search"
              data-ss="sm-cue-pack-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="напр. «йок», «камень» или «brace»"
              aria-label="Поиск по ошибкам и cue стронга"
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div
            data-ss="sm-cue-pack-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            Показано {entries.length} из {SM_CUE_PACK.length} записей
          </div>

          <div
            data-ss="sm-cue-pack-guides-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            Гайдов: {guides.length} из {SM_CUE_PACK_EVENT_GUIDES.length}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="sm-cue-pack-copy-conditioning"
              aria-label="Скопировать кондицию целиком"
              onClick={() =>
                void handleCopy(
                  'conditioning-all',
                  'кондиция целиком',
                  condPack ? smCuePackConditioningAsText(condPack) : '',
                )
              }
              style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,255,255,0.06)', color: '#fff' }}
            >
              📋 Копировать кондицию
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
                ? `Скопировано: ${copyStatus.label}`
                : copyStatus.reason === 'empty'
                  ? 'Кондиция недоступна по текущему запросу поиска'
                  : 'Не удалось скопировать — буфер недоступен'}
            </span>
          )}

          {isEmpty && (
            <div data-ss="sm-cue-pack-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              Ничего не найдено — измените запрос или очистите поиск.
            </div>
          )}

          <div data-ss="sm-cue-pack-tags" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={subHeadingStyle}>Теги ошибок</div>
            {entries.map((entry) => (
              <div key={entry.id} data-sm-cue-tag={entry.tag} data-sm-cue-evidence={entry.evidence} style={entryStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>{entry.label}</span>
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
                  <b>Причина:</b> {entry.cause}
                </div>

                <div style={lineStyle}>
                  <b>Cue:</b> {entry.cue}
                </div>

                <div style={lineStyle}>
                  <b>Дриллы:</b>
                  <ul style={listStyle}>
                    {entry.drills.map((drill, i) => (
                      <li key={i}>{drill}</li>
                    ))}
                  </ul>
                </div>

                <div data-sm-cue-correctives style={lineStyle}>
                  <b>Коррекции:</b>
                  <ul style={listStyle}>
                    {entry.correctiveIds.map((id) => (
                      <li key={id}>{id}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                  <b>Источник:</b> {entry.source} · <b>Уровень:</b>{' '}
                  {SM_CUE_PACK_EVIDENCE_RU[entry.evidence] ?? entry.evidence}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    data-ss="sm-cue-pack-copy"
                    data-copy-id={entry.tag}
                    aria-label={`Скопировать: ${entry.label}`}
                    onClick={() => void handleCopy(entry.tag, entry.label, smCuePackAsText(entry))}
                    style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,255,255,0.06)', color: '#fff' }}
                  >
                    📋 Копировать
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div data-ss="sm-cue-pack-event-guides" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={subHeadingStyle}>Фазовые гайды ивентов</div>
            {guides.map((guide) => (
              <div
                key={guide.id}
                data-sm-event-guide-id={guide.id}
                data-sm-event-guide-phase={guide.phase}
                style={entryStyle}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>{guide.title}</span>
                  <Badge style={badgeStyle}>{guide.event}</Badge>
                </div>

                <div style={lineStyle}>
                  <b>Биомеханика:</b> {guide.why}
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
                  <b>Ошибки:</b>
                  <ul style={listStyle}>
                    {guide.mistakes.map((mistake, i) => (
                      <li key={i}>{mistake}</li>
                    ))}
                  </ul>
                </div>

                <div style={lineStyle}>
                  <b>Дриллы:</b>
                  <ul style={listStyle}>
                    {guide.drills.map((drill, i) => (
                      <li key={i}>{drill}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                  <b>Источник:</b> {guide.source}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    data-ss="sm-cue-pack-copy"
                    data-copy-id={guide.id}
                    aria-label={`Скопировать: ${guide.title}`}
                    onClick={() => void handleCopy(guide.id, guide.title, smCuePackEventGuideAsText(guide))}
                    style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,255,255,0.06)', color: '#fff' }}
                  >
                    📋 Копировать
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
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>{g.label}</div>
                    <div style={lineStyle}>
                      <b>Модальность:</b> {g.modality}
                    </div>
                    <div style={lineStyle}>
                      <b>Протокол:</b> {g.protocol} · <b>Зона:</b> {g.hrZone}
                    </div>
                    <div style={lineStyle}>{g.note}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        data-ss="sm-cue-pack-copy"
                        data-copy-id={g.id}
                        aria-label={`Скопировать: ${g.label}`}
                        onClick={() => void handleCopy(g.id, g.label, smCuePackConditioningGoalAsText(condPack, g.id))}
                        style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,255,255,0.06)', color: '#fff' }}
                      >
                        📋 Копировать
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
                <b>Ошибки:</b>
                <ul style={listStyle}>
                  {condPack.mistakes.map((mistake, i) => (
                    <li key={i}>{mistake}</li>
                  ))}
                </ul>
              </div>
              <div style={lineStyle}>
                <b>Дриллы:</b>
                <ul style={listStyle}>
                  {condPack.drills.map((drill, i) => (
                    <li key={i}>{drill}</li>
                  ))}
                </ul>
              </div>
              <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                <b>Источник:</b> {condPack.source}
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
