/**
 * ProgramHistoryCard.tsx — видимая история изменений программы с восстановлением.
 *
 * Undo-история (`he_editor_history:<id>`) хранит полные снапшоты, а `meta.revisions`
 * — только заметки. Поэтому восстанавливаем именно снапшот: он содержит все недели,
 * сессии, блоки и подходы на момент правки. Восстановление идёт через onChange
 * (а не onReplace), чтобы само восстановление тоже можно было отменить.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { isUserProgramShape } from '../../../engines/user-program/program-store';
import { historyKeyFor } from './hooks/useProgramUndo';
import { EDITOR_HISTORY_EVENT, MAX_HISTORY, loadHistoryWithTimes } from './hooks/program-undo-history';
import {
  MAX_CHECKPOINT_TITLE,
  loadCheckpointsWithMeta,
  parseCheckpoint,
  removeCheckpoint,
  saveCheckpoint,
  type ProgramCheckpoint,
} from './checkpoints';
import { programCounts } from './program-counts';
import { useConfirmDialog } from './ConfirmDialog';
import { ACCENT, BTN_GHOST, CARD, DIM } from './training-ui';

export interface ProgramHistoryItem {
  /** Индекс снапшота в past (для стабильного key). */
  index: number;
  title: string;
  /** Реальное время правки (ISO-метка пуша снапшота в undo-историю);
   *  null — легаси-запись без метки, тогда UI падает на updatedAt. */
  at: string | null;
  updatedAt: string;
  weeks: number;
  sessions: number;
  json: string;
}

/** Разобрать снапшот истории: null — битый JSON или не UserProgram. */
export function parseHistorySnapshot(json: string): UserProgram | null {
  try {
    const parsed: unknown = JSON.parse(json);
    return isUserProgramShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

interface HistorySnapshotSummary {
  title: string;
  updatedAt: string;
  weeks: number;
  sessions: number;
}

/** Кэш разбора снапшотов по их JSON-строке: на каждое событие истории карточка
 *  перечитывает past, но 50 полных снапшотов 52-недельной программы каждый раз
 *  JSON.parse'ить нельзя. Ключ — сам json, он иммутабелен. */
const MAX_SNAPSHOT_CACHE = 120;
const snapshotSummaryCache = new Map<string, HistorySnapshotSummary | null>();

/** Сброс кэша снапшотов (тесты). */
export function clearHistorySnapshotCacheForTests(): void {
  snapshotSummaryCache.clear();
}

function summarizeHistorySnapshot(json: string): HistorySnapshotSummary | null {
  if (snapshotSummaryCache.has(json)) {
    const cached = snapshotSummaryCache.get(json) ?? null;
    // LRU: свежеиспользованная запись уходит в конец Map.
    snapshotSummaryCache.delete(json);
    snapshotSummaryCache.set(json, cached);
    return cached;
  }
  const saved = parseHistorySnapshot(json);
  let summary: HistorySnapshotSummary | null = null;
  if (saved) {
    const counts = programCounts(saved);
    summary = {
      title: saved.meta?.title || '—',
      updatedAt: saved.meta?.updatedAt || '',
      weeks: counts.weeks,
      sessions: counts.sessions,
    };
  }
  snapshotSummaryCache.set(json, summary);
  if (snapshotSummaryCache.size > MAX_SNAPSHOT_CACHE) {
    const oldest = snapshotSummaryCache.keys().next().value;
    if (oldest !== undefined) snapshotSummaryCache.delete(oldest);
  }
  return summary;
}

/** Последние снапшоты программы (свежие первыми), максимум `limit` (по умолчанию MAX_HISTORY). */
export function readProgramHistory(program: UserProgram, limit = MAX_HISTORY): ProgramHistoryItem[] {
  let storage: Storage | null = null;
  try {
    storage = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    storage = null;
  }
  if (!storage) return [];
  const { history: hist, pastAt: times } = loadHistoryWithTimes(storage, historyKeyFor(program));
  const items: ProgramHistoryItem[] = [];
  for (let index = hist.past.length - 1; index >= 0 && items.length < limit; index -= 1) {
    const json = hist.past[index];
    const summary = summarizeHistorySnapshot(json);
    if (!summary) continue; // битый снапшот — пропускаем
    items.push({
      index,
      title: summary.title,
      at: times[index] ?? null,
      updatedAt: summary.updatedAt,
      weeks: summary.weeks,
      sessions: summary.sessions,
      json,
    });
  }
  return items;
}

/** История правок отличается от контрольной точки наличием updatedAt. */
function isHistoryItem(item: ProgramHistoryItem | ProgramCheckpoint): item is ProgramHistoryItem {
  return 'updatedAt' in item;
}

/** Время правки; для легаси-истории без метки — updatedAt снапшота. */
function historyItemDate(item: ProgramHistoryItem): string {
  return item.at || item.updatedAt;
}

function historyDate(iso: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export const ProgramHistoryCard: React.FC<{
  program: UserProgram;
  onRestore: (program: UserProgram) => void;
}> = ({ program, onRestore }) => {
  const { confirm } = useConfirmDialog();
  const [historyNonce, setHistoryNonce] = useState(0);
  const [pointsNonce, setPointsNonce] = useState(0);
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const items = useMemo(
    () => readProgramHistory(program),
    // updatedAt меняется после каждого сохранения/восстановления.
    [program.meta.id, program.meta.updatedAt, historyNonce],
  );
  const pointsState = useMemo(
    () => loadCheckpointsWithMeta(program.meta.id),
    // Точки не меняются от правок/undo — только от операций с точками и смены программы.
    [program.meta.id, pointsNonce],
  );
  const points = pointsState.points;
  // История пишется из useProgramUndo (в т.ч. Ctrl+Z в другом инстансе) —
  // без события список оставался снимком на момент монтирования.
  useEffect(() => {
    const bumpHistory = () => setHistoryNonce((value) => value + 1);
    window.addEventListener(EDITOR_HISTORY_EVENT, bumpHistory);
    return () => window.removeEventListener(EDITOR_HISTORY_EVENT, bumpHistory);
  }, []);

  const restore = async (item: ProgramHistoryItem | ProgramCheckpoint) => {
    const date = isHistoryItem(item) ? historyDate(historyItemDate(item)) : historyDate(item.at);
    const ok = await confirm({
      title: 'Восстановить версию?',
      message: `${date} · ${item.weeks} нед · ${item.sessions} тренировок. Текущая версия останется в истории.`,
      confirmLabel: 'Восстановить',
    });
    if (!ok) return;
    const snapshot = isHistoryItem(item) ? parseHistorySnapshot(item.json) : parseCheckpoint(item);
    if (!snapshot) {
      setMsg('Снапшот повреждён — восстановление отменено.');
      return;
    }
    onRestore(snapshot);
    setHistoryNonce((value) => value + 1);
    // Восстановление точки — операция с точками; историю тоже перечитываем.
    if (!isHistoryItem(item)) setPointsNonce((value) => value + 1);
  };

  const addPoint = () => {
    const result = saveCheckpoint(program, title);
    if (!result.ok) {
      setMsg(
        result.error === 'empty'
          ? 'Введите имя контрольной точки.'
          : result.error === 'oversize'
            ? 'Снапшот программы больше лимита 1 МБ — точка не сохранена.'
            : 'Нет места: удалите старые точки.',
      );
      return;
    }
    setTitle('');
    setMsg(
      result.dropped
        ? `Контрольная точка сохранена; старых точек удалено из-за лимита 20/1 МБ: ${result.dropped}.`
        : 'Контрольная точка сохранена.',
    );
    setPointsNonce((value) => value + 1);
  };

  const deletePoint = async (point: ProgramCheckpoint) => {
    const ok = await confirm({
      title: 'Удалить контрольную точку?',
      message: `«${point.title}» будет удалена без возможности восстановления.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    if (removeCheckpoint(point.id)) setPointsNonce((value) => value + 1);
    else setMsg('Не удалось удалить точку: хранилище недоступно.');
  };

  return (
    <div style={{ ...CARD, padding: 10, borderLeft: '3px solid rgba(96,165,250,0.6)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>🕘 История изменений</span>
        <span style={{ fontSize: 10, color: DIM }}>({items.length})</span>
      </div>

      {/* Контрольная точка: полный снапшот с именем, живёт независимо от undo. */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
        <input
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            setMsg(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addPoint();
          }}
          placeholder="Имя контрольной точки"
          aria-label="Имя контрольной точки"
          maxLength={MAX_CHECKPOINT_TITLE}
          style={{
            flex: '1 1 140px',
            minWidth: 0,
            minHeight: 44,
            padding: '6px 10px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(0,0,0,0.25)',
            color: '#fff',
            fontSize: 12,
          }}
        />
        <button
          type="button"
          onClick={addPoint}
          title="Сохранить текущую версию как контрольную точку"
          style={{ ...BTN_GHOST, minHeight: 44, padding: '6px 10px', fontSize: 12, color: ACCENT }}
        >
          ＋ Точка
        </button>
      </div>
      {msg && (
        <div
          role="status"
          aria-live="polite"
          style={{ fontSize: 10, color: msg.includes('сохранена') ? '#22c55e' : '#f59e0b', marginBottom: 6 }}
        >
          {msg}
        </div>
      )}

      {points.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
          {points.map((point) => (
            <div
              key={point.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 6px',
                borderRadius: 8,
                background: 'rgba(96,165,250,0.06)',
              }}
            >
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.75)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                ⭐ {point.title} · {historyDate(point.at)}
              </span>
              <button
                type="button"
                aria-label={`Восстановить точку ${point.title}`}
                title="Восстановить эту точку"
                onClick={() => void restore(point)}
                style={{
                  ...BTN_GHOST,
                  minHeight: 44,
                  minWidth: 44,
                  padding: '4px 8px',
                  fontSize: 12,
                  color: '#60a5fa',
                  borderColor: 'rgba(96,165,250,0.3)',
                }}
              >
                ↺
              </button>
              <button
                type="button"
                aria-label={`Удалить точку ${point.title}`}
                title="Удалить точку"
                onClick={() => void deletePoint(point)}
                style={{
                  ...BTN_GHOST,
                  minHeight: 44,
                  minWidth: 44,
                  padding: '4px 8px',
                  fontSize: 12,
                  color: '#ef4444',
                  borderColor: 'rgba(239,68,68,0.3)',
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {pointsState.dropped > 0 && (
        <div role="status" aria-live="polite" style={{ fontSize: 10, color: '#f59e0b', marginBottom: 8 }}>
          Скрыто точек: {pointsState.dropped} — лимит 20 на программу и 1 МБ.
        </div>
      )}

      {items.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
          {items.map((item) => (
            <div
              key={`${item.index}:${item.updatedAt}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 6px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.02)',
              }}
            >
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.65)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {historyDate(historyItemDate(item))} · {item.weeks} нед · {item.sessions} дн
              </span>
              <button
                type="button"
                aria-label={`Восстановить версию от ${historyDate(historyItemDate(item))}`}
                title="Восстановить эту версию"
                onClick={() => void restore(item)}
                style={{
                  ...BTN_GHOST,
                  minHeight: 44,
                  minWidth: 44,
                  padding: '4px 8px',
                  fontSize: 12,
                  color: '#60a5fa',
                  borderColor: 'rgba(96,165,250,0.3)',
                }}
              >
                ↺
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)' }}>
          Пока нет правок — история появится после первого изменения.
        </div>
      )}
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', marginTop: 6 }}>
        Восстановление — обычная правка: его тоже можно отменить (↩).
      </div>
    </div>
  );
};
