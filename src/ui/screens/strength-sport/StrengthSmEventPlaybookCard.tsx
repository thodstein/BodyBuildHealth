/**
 * StrengthSmEventPlaybookCard.tsx — справочник стронг-ивентов (Strongman Event Playbook).
 *
 * Показывает все ивенты из SM_EVENT_PLAYBOOK: сетап, шаги, cue, типичные ошибки,
 * прогрессию, безопасность, регламентную оговорку и источник/уровень доказательности.
 * Только kit-контролы и обычный input[type=search] ≥44px; без нативных селектов,
 * чекбоксов, браузерных диалогов, скачиваний и прямой записи в буфер
 * (копирование — через clipboard.ts).
 */
import React from 'react';
import {
  SM_EVENT_PLAYBOOK,
  formatSmEventPlaybook,
  searchSmEventPlaybook,
  smEventPlaybookEvidenceTag,
  type SmEventPlaybookEntry,
} from '../../../engines/strength-sport/strength-sport-sm-event-playbook.engine';
import { evidenceTagText } from '../../../engines/strength-sport/strength-sport-evidence';
import { Badge, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';

export interface StrengthSmEventPlaybookCardProps {
  /** Открыта ли карточка по умолчанию (справочник всегда можно свернуть/развернуть). */
  defaultOpen?: boolean;
}

const SOURCE_COUNT = (() => {
  const set = new Set<string>();
  for (const entry of SM_EVENT_PLAYBOOK) {
    for (const part of entry.source.split(';')) {
      const chunk = part.trim();
      if (chunk) set.add(chunk);
    }
  }
  return set.size;
})();

function normalizeQuery(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

const entryStyle: React.CSSProperties = {
  border: '1px solid rgba(245,158,11,0.22)',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  background: 'var(--surface-2, #181d26)',
};

const SECTION_LABEL_STYLE: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
  color: 'var(--text, #f8fafc)',
};

const LIST_STYLE: React.CSSProperties = {
  margin: 0,
  paddingLeft: 18,
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
};

const ITEM_STYLE: React.CSSProperties = { fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 };

const DISCLAIMER_TEXT =
  'Образовательный методический ориентир, не регламент конкретных соревнований и не медицинская рекомендация; регламент (вес/дистанция/лимит/разворот) задаёт контест.';

function EventEntry({
  entry,
  onCopy,
}: {
  entry: SmEventPlaybookEntry;
  onCopy: (id: string, label: string, text: string) => void;
}) {
  const { L } = useSsT();
  return (
    <article data-sm-event-id={entry.id} data-sm-event-kind={entry.eventClass} style={entryStyle}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>{entry.label}</span>
        <Badge>{entry.eventClass}</Badge>
        <Badge>{entry.format}</Badge>
      </div>
      {entry.implements.length > 0 && (
        <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
          {L('Инвентарь:', 'Equipment:')} {entry.implements.join('; ')}
        </div>
      )}

      <div data-sm-event-section="setup" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={SECTION_LABEL_STYLE}>{L('Сетап', 'Setup')}</div>
        <ol style={LIST_STYLE}>
          {entry.setup.map((item, i) => (
            <li key={i} style={ITEM_STYLE}>
              {item}
            </li>
          ))}
        </ol>
      </div>

      <div data-sm-event-section="steps" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={SECTION_LABEL_STYLE}>{L('Шаги', 'Steps')}</div>
        <ol style={LIST_STYLE}>
          {entry.steps.map((item, i) => (
            <li key={i} style={ITEM_STYLE}>
              {item}
            </li>
          ))}
        </ol>
      </div>

      <div data-sm-event-section="cues" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={SECTION_LABEL_STYLE}>Cue</div>
        {entry.cues.map((item, i) => (
          <div key={i} style={ITEM_STYLE}>
            → {item}
          </div>
        ))}
      </div>

      <div data-sm-event-section="mistakes" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={SECTION_LABEL_STYLE}>{L('Типичные ошибки', 'Common mistakes')}</div>
        {entry.mistakes.map((item, i) => (
          <div key={i} style={ITEM_STYLE}>
            ⚠ {item}
          </div>
        ))}
      </div>

      <div data-sm-event-section="progression" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={SECTION_LABEL_STYLE}>{L('Прогрессия', 'Progression')}</div>
        <div style={ITEM_STYLE}>{entry.progression}</div>
      </div>

      <div data-sm-event-section="safety" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={SECTION_LABEL_STYLE}>{L('Безопасность', 'Safety')}</div>
        {entry.safety.map((item, i) => (
          <div key={i} style={ITEM_STYLE}>
            • {item}
          </div>
        ))}
      </div>

      <div data-sm-event-section="rules" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={SECTION_LABEL_STYLE}>{L('Регламент', 'Rules')}</div>
        <div style={ITEM_STYLE}>{entry.rulesLine}</div>
      </div>

      <div data-sm-event-source style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.45 }}>
        {L('источник:', 'source:')} {evidenceTagText(smEventPlaybookEvidenceTag(entry))}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          data-ss="sm-event-book-copy"
          data-copy-id={entry.id}
          aria-label={L(`Скопировать: ${entry.label}`, `Copy: ${entry.label}`)}
          onClick={() => onCopy(entry.id, entry.label, formatSmEventPlaybook(entry))}
          style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)' }}
        >
          {L('📋 Копировать', '📋 Copy')}
        </button>
      </div>
    </article>
  );
}

export const StrengthSmEventPlaybookCard: React.FC<StrengthSmEventPlaybookCardProps> = ({ defaultOpen = true }) => {
  const { L } = useSsT();
  const [query, setQuery] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState<{ id: string; label: string; ok: boolean } | null>(null);
  const copySeqRef = React.useRef(0);
  const normalizedQuery = normalizeQuery(query);

  const handleCopy = async (id: string, label: string, text: string) => {
    const seq = ++copySeqRef.current;
    const ok = text ? await copyText(text) : false;
    // Устаревший ответ (быстрый клик A→B) не перетирает свежий статус.
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ id, label, ok });
  };

  const entries: readonly SmEventPlaybookEntry[] = React.useMemo(
    () => (normalizedQuery ? searchSmEventPlaybook(query, { limit: SM_EVENT_PLAYBOOK.length }) : SM_EVENT_PLAYBOOK),
    [query, normalizedQuery],
  );

  return (
    <div data-ss="sm-event-book">
      <SectionCard
        icon="🪨"
        title={L('Справочник стронг-ивентов', 'Strongman event playbook')}
        subtitle={L(
          'техника · сетап · ошибки · прогрессия · безопасность',
          'technique · setup · mistakes · progression · safety',
        )}
        strong
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={L(
          `${SM_EVENT_PLAYBOOK.length} ивентов · ${SOURCE_COUNT} источников/фаз`,
          `${SM_EVENT_PLAYBOOK.length} events · ${SOURCE_COUNT} sources/phases`,
        )}
      >
        <div style={cardStyle}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
            {L('Поиск по ивентам', 'Search events')}
            <input
              type="search"
              data-ss="sm-event-book-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L('Поиск: йок, фермер, камень…', 'Search: yoke, farmer, stone…')}
              aria-label={L('Поиск по ивентам стронга', 'Search strongman events')}
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div
            data-ss="sm-event-book-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {L(
              `Показано ${entries.length} из ${SM_EVENT_PLAYBOOK.length} ивентов`,
              `Showing ${entries.length} of ${SM_EVENT_PLAYBOOK.length} events`,
            )}
          </div>

          {copyStatus && (
            <span
              data-ss="sm-event-book-copy-status"
              data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {copyStatus.ok
                ? L(`Скопировано: ${copyStatus.label}`, `Copied: ${copyStatus.label}`)
                : L('Не удалось скопировать — буфер недоступен', 'Copy failed — clipboard unavailable')}
            </span>
          )}

          {entries.length === 0 && (
            <div data-ss="sm-event-book-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              {L('Ничего не найдено — попробуйте другое название ивента.', 'Nothing found — try another event name.')}
            </div>
          )}

          {entries.map((entry) => (
            <EventEntry key={entry.id} entry={entry} onCopy={(id, label, text) => void handleCopy(id, label, text)} />
          ))}

          <div
            data-ss="sm-event-book-disclaimer"
            style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}
          >
            {L(
              DISCLAIMER_TEXT,
              'Educational coaching guide, not the rules of specific competitions and not medical advice; the contest sets the rules (weight/distance/limit/turn).',
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
