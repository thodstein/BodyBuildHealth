/**
 * StrengthCueLibraryCard.tsx — библиотека «ошибка → причина → cue → дрилл» (P1-8).
 * Только методические/экспертные подсказки (не РКИ); источник у каждой записи.
 */
import React from 'react';
import {
  CUE_LIBRARY,
  CUE_LIBRARY_SOURCE_NOTE,
  cuesAsText,
  searchCues,
  type CueLift,
} from '../../../engines/strength-sport/strength-sport-cue-library.engine';
import { evidenceTagText } from '../../../engines/strength-sport/strength-sport-evidence';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3, CHIP, CHIP_ACTIVE, BTN_SMALL } from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';

const LIFTS: Array<{ id: CueLift | 'all'; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'snatch', label: 'Рывок' },
  { id: 'clean', label: 'Взятие' },
  { id: 'jerk', label: 'Толчок' },
  { id: 'squat', label: 'Присед' },
  { id: 'pull', label: 'Тяга' },
  { id: 'strongman', label: 'Стронг' },
];

const LIFT_EN: Record<CueLift | 'all', string> = {
  all: 'All',
  snatch: 'Snatch',
  clean: 'Clean',
  jerk: 'Jerk',
  squat: 'Squat',
  pull: 'Pull',
  strongman: 'Strongman',
};

export const StrengthCueLibraryCard: React.FC = () => {
  const { L } = useSsT();
  const [lift, setLift] = React.useState<CueLift | 'all'>('all');
  const [query, setQuery] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState<{ id: string; ok: boolean } | null>(null);

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyText(text);
    setCopyStatus({ id, ok });
  };

  const q = query.trim();
  const list = (q.length >= 2 ? searchCues(q) : CUE_LIBRARY).filter((e) => lift === 'all' || e.lifts.includes(lift));

  return (
    <div data-ss="cue-library">
      <SectionCard
        icon="🎯"
        title={L('Техника: ошибка → причина → cue → дрилл', 'Technique: mistake → cause → cue → drill')}
        subtitle={L(
          'методическая библиотека ТА/стронг · источник у каждой записи',
          'weightlifting/strongman method library · source for every entry',
        )}
        collapsible
        lazyBody
        defaultOpen={false}
        summary={L(
          `${CUE_LIBRARY.length} ошибок · поиск и фильтр по движениям`,
          `${CUE_LIBRARY.length} mistakes · search and filter by lift`,
        )}
      >
        <div
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          role="group"
          aria-label={L('Фильтр по движению', 'Filter by lift')}
        >
          {LIFTS.map((l) => {
            const active = lift === l.id;
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={active}
                data-cue-lift={l.id}
                onClick={() => setLift(l.id)}
                style={active ? CHIP_ACTIVE : CHIP}
              >
                {L(l.label, LIFT_EN[l.id])}
              </button>
            );
          })}
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
          {L('Поиск по ошибке/cue/дриллу', 'Search by mistake/cue/drill')}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L('напр. «ранний отрыв» или «грудь»', 'e.g. “early pull” or “chest”')}
            aria-label={L('Поиск по библиотеке техники', 'Search the technique library')}
            style={{
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              padding: '8px 10px',
              fontSize: 14,
            }}
          />
        </label>
        <InfoBanner tone="info">{CUE_LIBRARY_SOURCE_NOTE}</InfoBanner>
        {list.length === 0 && (
          <div style={{ fontSize: 11, color: TEXT_3 }}>
            {L('Ничего не найдено — измените запрос.', 'Nothing found — change your query.')}
          </div>
        )}
        {list.map((e) => (
          <div
            key={e.id}
            data-cue-id={e.id}
            style={{
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              borderRadius: 12,
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              background: 'var(--surface-2, #181d26)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
              <Highlight>{e.label}</Highlight>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              <b>{L('Причина:', 'Cause:')}</b> {e.cause}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              <b>Cue:</b> {e.cue}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              <b>{L('Дриллы:', 'Drills:')}</b> {e.drills.join('; ')}
            </div>
            <div style={{ fontSize: 10, color: TEXT_3 }}>
              {evidenceTagText(e.evidence)} · {e.source}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <Badge>{e.lifts.join(' / ')}</Badge>
              <button
                type="button"
                onClick={() => void handleCopy(e.id, cuesAsText(e))}
                style={{ ...BTN_SMALL, background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', minHeight: 44 }}
              >
                {copyStatus?.id === e.id && copyStatus.ok
                  ? L('Скопировано', 'Copied')
                  : L('Копировать cue', 'Copy cue')}
              </button>
              {copyStatus?.id === e.id && (
                <span
                  data-copy-status={copyStatus.ok ? 'ok' : 'fail'}
                  role="status"
                  aria-live="polite"
                  style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
                >
                  {copyStatus.ok ? L('Скопировано', 'Copied') : L('Не удалось скопировать', 'Copy failed')}
                </span>
              )}
            </div>
          </div>
        ))}
      </SectionCard>
    </div>
  );
};
