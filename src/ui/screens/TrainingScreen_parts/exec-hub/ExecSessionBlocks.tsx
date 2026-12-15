/**
 * ExecSessionBlocks.tsx — три честных состояния проведения: «Сейчас»,
 * «Пропущено», «Далее».
 *
 * Почему отдельный memo-компонент: блоки стоят в самой верхней части экрана и
 * раньше пересчитывались при каждом таймере/раскрытии. Данные приходят готовыми
 * (классификация дней — в useMemo родителя), колбэки — стабильные useCallback,
 * поэтому перерисовка случается только при смене плана/факта/живой сессии.
 *
 * Честность: нет плана — текст, а не нули; пустой день отдыха — «Сегодня отдых»,
 * а не «выполнено 0».
 */
import React from 'react';
import type { PlanSessionInfo, SessionBuckets } from '../../../../engines/training-heat.engine';
import type { ActiveSessionSummary } from '../../../../engines/workout-logger.engine';
import { estimateMinutes, humanDate } from './exec-data';
import { EXEC_ACCENT, EXEC_FAINT, EXEC_MUTED, EXEC_TEXT } from './exec-styles';

const cardBase: React.CSSProperties = {
  // 104px × 3 + зазоры = 324px: три карточки встают в строку уже на 360px,
  // на узком экране переносятся, а не сжимаются ниже тап-нормы.
  flex: '1 1 104px',
  minWidth: 104,
  padding: '8px 10px',
  borderRadius: 12,
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.08)',
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  minHeight: 64,
};

const caption: React.CSSProperties = {
  fontSize: 9,
  fontWeight: 800,
  letterSpacing: 0.4,
  textTransform: 'uppercase',
  color: EXEC_FAINT,
};

const value: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 800,
  color: EXEC_TEXT,
  lineHeight: 1.25,
  wordBreak: 'break-word',
};

const meta: React.CSSProperties = {
  fontSize: 9,
  color: EXEC_MUTED,
  lineHeight: 1.35,
  fontVariantNumeric: 'tabular-nums',
};

const resetButton: React.CSSProperties = {
  display: 'block',
  width: '100%',
  minHeight: 44,
  padding: 0,
  textAlign: 'left',
  background: 'transparent',
  border: 'none',
  color: EXEC_TEXT,
  cursor: 'pointer',
};

const missedItem: React.CSSProperties = {
  display: 'block',
  width: '100%',
  minHeight: 44,
  marginTop: 4,
  padding: '6px 8px',
  borderRadius: 9,
  textAlign: 'left',
  background: 'rgba(239,68,68,0.08)',
  border: '1px solid rgba(239,68,68,0.22)',
  color: EXEC_TEXT,
  fontSize: 9,
  fontWeight: 700,
  cursor: 'pointer',
};

export interface ExecSessionBlocksProps {
  buckets: SessionBuckets;
  /** Живая сессия: «Идёт · X подх. · Y %», а не «сегодня отдых». */
  live: ActiveSessionSummary | null;
  /** Есть ли план ПЛ/ББ — от этого зависит честный текст пустых состояний. */
  hasPlan: boolean;
  missedOpen: boolean;
  onToggleMissed: () => void;
  onPickSession: (session: PlanSessionInfo) => void;
  /**
   * Подпись окна пропущенных («за 4 недели»). Список ограничен окном, и это
   * должно быть видно, а не выглядеть как «пропущено всего 3 за всю историю».
   */
  missedWindowLabel?: string;
  /** Список ещё ограничен окном — можно догрузить всю историю плана. */
  missedLimited?: boolean;
  onShowAllMissed?: () => void;
}

/**
 * Сводка дня для блока «Сейчас»: без выдуманной длительности.
 * `estimateMinutes(0)` давал «~5 мин» у дня без подходов — обещание работы,
 * которой в плане нет.
 */
function sessionMeta(session: PlanSessionInfo): string {
  if (session.actual?.manual) return '✓ отмечено вручную';
  const parts = [`${session.exerciseCount} упр.`, `${session.sets} подх.`];
  if (session.durationMin) parts.push(`${session.durationMin} мин`);
  else if (session.sets > 0) parts.push(`~${estimateMinutes(session.sets)} мин`);
  return parts.join(' · ');
}

export const ExecSessionBlocks = React.memo(function ExecSessionBlocks({
  buckets,
  live,
  hasPlan,
  missedOpen,
  onToggleMissed,
  onPickSession,
  missedWindowLabel,
  missedLimited,
  onShowAllMissed,
}: ExecSessionBlocksProps) {
  const current = buckets.current;
  const next = buckets.next;
  const missed = buckets.missed;
  const nearestMissed = missed[0] ?? null;

  return (
    <section data-bucket-group aria-label="Состояние тренировок" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {/* ── Сейчас ── */}
      <div data-bucket="current" style={cardBase}>
        <span style={caption}>Сейчас</span>
        {live ? (
          <>
            <span style={{ ...value, color: EXEC_ACCENT }}>
              ● Идёт · {live.setsDone} подх. · {live.progressPct} %
            </span>
            <span style={meta}>{live.focus || 'Тренировка'}</span>
          </>
        ) : current ? (
          <button
            type="button"
            data-act="bucket-current-open"
            aria-label={`Открыть сегодняшний день: ${current.label}`}
            onClick={() => onPickSession(current)}
            style={resetButton}
          >
            <span style={{ ...value, display: 'block' }}>{current.label}</span>
            <span style={{ ...meta, display: 'block' }}>{sessionMeta(current)}</span>
          </button>
        ) : (
          <span style={{ ...meta, display: 'block' }}>
            {hasPlan ? 'Сегодня отдых' : 'Плана нет — выберите день микроцикла'}
          </span>
        )}
      </div>

      {/* ── Пропущено ── */}
      <div data-bucket="missed" style={cardBase}>
        <button
          type="button"
          data-act="bucket-missed-toggle"
          aria-expanded={missedOpen}
          aria-label={
            missed.length > 0
              ? `Показать пропущенные: ${missed.length}${missedWindowLabel ? `, ${missedWindowLabel}` : ''}`
              : 'Пропущенных нет'
          }
          disabled={missed.length === 0}
          onClick={onToggleMissed}
          style={{ ...resetButton, cursor: missed.length > 0 ? 'pointer' : 'default' }}
        >
          <span style={{ ...caption, display: 'block' }}>Пропущено</span>
          <span style={{ ...(missed.length > 0 ? value : meta), display: 'block' }}>
            {missed.length > 0 ? `${missed.length} · ${humanDate(nearestMissed?.date ?? null)}` : 'Пропущенных нет'}
          </span>
          {missed.length > 0 ? (
            <span data-bucket-window style={{ ...meta, display: 'block' }}>
              {missedWindowLabel ?? 'за последние недели'}
            </span>
          ) : null}
        </button>
        {missedOpen && missed.length > 0 ? (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} data-bucket-list>
            {missed.map((session) => (
              <li key={`${session.dayIndex}-${session.date}`}>
                <button
                  type="button"
                  data-bucket-item={session.date ?? ''}
                  aria-label={`Открыть пропущенный день: ${session.label}`}
                  onClick={() => onPickSession(session)}
                  style={missedItem}
                >
                  {humanDate(session.date)} · {session.label} · {session.sets} подх.
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {missedLimited && onShowAllMissed && missed.length > 0 ? (
          <button
            type="button"
            data-act="bucket-missed-all"
            onClick={onShowAllMissed}
            style={{ ...missedItem, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.10)' }}
          >
            Показать всю историю плана
          </button>
        ) : null}
      </div>

      {/* ── Далее ── */}
      <div data-bucket="next" style={cardBase}>
        <span style={caption}>Далее</span>
        {next ? (
          <button
            type="button"
            data-act="bucket-next-open"
            aria-label={`Открыть следующий день: ${next.label}`}
            onClick={() => onPickSession(next)}
            style={resetButton}
          >
            <span style={{ ...value, display: 'block' }}>{humanDate(next.date)}</span>
            <span style={{ ...meta, display: 'block' }}>
              {next.label} · {next.exerciseCount} упр.
            </span>
          </button>
        ) : (
          <span style={{ ...meta, display: 'block' }}>
            {hasPlan ? 'Дальше не запланировано' : 'Следующая — по плану'}
          </span>
        )}
      </div>
    </section>
  );
});
