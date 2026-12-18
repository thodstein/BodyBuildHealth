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

const LIFTS: Array<{ id: CueLift | 'all'; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'snatch', label: 'Рывок' },
  { id: 'clean', label: 'Взятие' },
  { id: 'jerk', label: 'Толчок' },
  { id: 'squat', label: 'Присед' },
  { id: 'pull', label: 'Тяга' },
  { id: 'strongman', label: 'Стронг' },
];

export const StrengthCueLibraryCard: React.FC = () => {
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
        title="Техника: ошибка → причина → cue → дрилл"
        subtitle="методическая библиотека ТА/стронг · источник у каждой записи"
        collapsible
        lazyBody
        defaultOpen={false}
        summary={`${CUE_LIBRARY.length} ошибок · поиск и фильтр по движениям`}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Фильтр по движению">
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
                {l.label}
              </button>
            );
          })}
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
          Поиск по ошибке/cue/дриллу
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="напр. «ранний отрыв» или «грудь»"
            aria-label="Поиск по библиотеке техники"
            style={{
              minHeight: 44,
              borderRadius: 10,
              border: '0.5px solid rgba(84,84,88,0.40)',
              background: 'rgba(255,255,255,0.06)',
              color: '#fff',
              padding: '8px 10px',
              fontSize: 14,
            }}
          />
        </label>
        <InfoBanner tone="info">{CUE_LIBRARY_SOURCE_NOTE}</InfoBanner>
        {list.length === 0 && <div style={{ fontSize: 11, color: TEXT_3 }}>Ничего не найдено — измените запрос.</div>}
        {list.map((e) => (
          <div
            key={e.id}
            data-cue-id={e.id}
            style={{
              border: '0.5px solid rgba(84,84,88,0.34)',
              borderRadius: 12,
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              background: 'rgba(58,58,60,0.30)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>
              <Highlight>{e.label}</Highlight>
            </div>
            <div style={{ fontSize: 11, color: '#fff' }}>
              <b>Причина:</b> {e.cause}
            </div>
            <div style={{ fontSize: 11, color: '#fff' }}>
              <b>Cue:</b> {e.cue}
            </div>
            <div style={{ fontSize: 11, color: '#fff' }}>
              <b>Дриллы:</b> {e.drills.join('; ')}
            </div>
            <div style={{ fontSize: 10, color: TEXT_3 }}>
              {evidenceTagText(e.evidence)} · {e.source}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <Badge>{e.lifts.join(' / ')}</Badge>
              <button
                type="button"
                onClick={() => void handleCopy(e.id, cuesAsText(e))}
                style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)', color: '#fff', minHeight: 44 }}
              >
                {copyStatus?.id === e.id && copyStatus.ok ? 'Скопировано' : 'Копировать cue'}
              </button>
              {copyStatus?.id === e.id && (
                <span
                  data-copy-status={copyStatus.ok ? 'ok' : 'fail'}
                  role="status"
                  aria-live="polite"
                  style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
                >
                  {copyStatus.ok ? 'Скопировано' : 'Не удалось скопировать'}
                </span>
              )}
            </div>
          </div>
        ))}
      </SectionCard>
    </div>
  );
};
