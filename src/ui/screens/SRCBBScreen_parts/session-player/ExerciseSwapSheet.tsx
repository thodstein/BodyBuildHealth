/**
 * ExerciseSwapSheet.tsx — компактный лист замены упражнения в живой тренировке.
 *
 * Зачем: в зале тренажёр занят, пользователь жмёт «⇄» у упражнения и берёт
 * замену из каталога. План не переписывается — замена живёт в сессии.
 *
 * Без библиотек и без модала поверх всего: карточка внутри блока упражнения,
 * список со своим скроллом (maxHeight 55vh), строки по 44 px под палец.
 * Сначала идут прямые замены из `EXERCISE_CATALOG.canReplace`, затем упражнения
 * той же группы; само упражнение и уже присутствующие в дне имена не предлагаем.
 */
import React, { useMemo, useState } from 'react';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';
import type { Exercise } from '../../../../core/types';

/** Сколько строк рисуем: длинный каталог в зале только мешает. */
const MAX_SWAP_ROWS = 40;

const norm = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export interface ExerciseSwapPick {
  id: string;
  name: string;
  /** Группа мышц каталога (`chest`, `back`, …): уходит в живой сессии. */
  muscleGroup: string;
}

export interface ExerciseSwapSheetProps {
  /** Плановое имя упражнения — его возвращает «Вернуть исходное». */
  original: string;
  /** Группа мышц плана, если упражнения нет в каталоге. */
  group?: string;
  /** Имена, уже присутствующие в дне: их не предлагаем (дубли в сессии не нужны). */
  taken?: string[];
  /** Текущая замена (если есть) — по ней показываем «Вернуть исходное». */
  swappedTo?: string;
  /** На замене уже есть подходы: возврат заблокирован (нельзя переатрибутировать). */
  revertLocked?: boolean;
  onPick: (pick: ExerciseSwapPick) => void;
  onRevert: () => void;
  onCancel: () => void;
}

/** Кандидаты на замену в порядке приоритета: canReplace → та же группа мышц. */
function swapCandidates(original: string, group: string | undefined, taken: string[]): Exercise[] {
  const selfKey = norm(original);
  const self = EXERCISE_CATALOG.find((c) => norm(c.name) === selfKey);
  const groupKey = norm(self?.group || group || '');
  const replaceIds = new Set((self?.canReplace || []).map((id) => String(id)));
  const skip = new Set(taken.map(norm));
  const seen = new Set<string>();
  const out: Exercise[] = [];
  const push = (c: Exercise) => {
    const key = norm(c.name);
    if (!key || key === selfKey || skip.has(key) || seen.has(key)) return;
    seen.add(key);
    out.push(c);
  };
  // Прямые замены: id каталога → запись (в canReplace лежат id, не имена).
  if (replaceIds.size > 0) EXERCISE_CATALOG.filter((c) => replaceIds.has(c.id)).forEach(push);
  // Остальной пул группы — чтобы выбор был, даже если canReplace пуст.
  if (groupKey) EXERCISE_CATALOG.filter((c) => norm(c.group) === groupKey).forEach(push);
  return out;
}

const rowStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  marginTop: 4,
  borderRadius: 8,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
  fontWeight: 600,
  textAlign: 'left',
  cursor: 'pointer',
};

export const ExerciseSwapSheet: React.FC<ExerciseSwapSheetProps> = ({
  original,
  group,
  taken,
  swappedTo,
  revertLocked,
  onPick,
  onRevert,
  onCancel,
}) => {
  const [query, setQuery] = useState('');
  const candidates = useMemo(
    () => swapCandidates(original, group, Array.isArray(taken) ? taken : []),
    [original, group, taken],
  );
  const q = norm(query);
  const filtered = q ? candidates.filter((c) => norm(c.name).includes(q)) : candidates;
  const rows = filtered.slice(0, MAX_SWAP_ROWS);

  return (
    <div
      data-sheet="exercise-swap"
      style={{
        marginTop: 8,
        padding: 10,
        borderRadius: 'var(--ath-radius, 14px)',
        background: 'var(--surface-2, #181d26)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            color: 'var(--text, #f8fafc)',
            fontSize: 12,
            fontWeight: 700,
            lineHeight: 1.3,
          }}
        >
          Заменить упражнение: {original}
        </div>
        <button
          type="button"
          data-act="swap-cancel"
          aria-label="Отмена"
          onClick={onCancel}
          style={{
            minWidth: 44,
            minHeight: 44,
            padding: '0 10px',
            borderRadius: 8,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'transparent',
            color: 'var(--text, #f8fafc)',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Отмена
        </button>
      </div>

      <input
        type="text"
        value={query}
        aria-label="Поиск замены"
        placeholder="Поиск упражнения…"
        onChange={(e) => setQuery(e.target.value)}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          minHeight: 44,
          marginTop: 8,
          padding: '10px 12px',
          borderRadius: 8,
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          background: 'var(--surface-2, #181d26)',
          color: 'var(--text, #f8fafc)',
          fontSize: 12,
        }}
      />

      {swappedTo && (
        <button
          type="button"
          data-act="swap-revert"
          onClick={onRevert}
          disabled={revertLocked}
          title={revertLocked ? 'На замене уже есть подходы — вернуть имя нельзя' : undefined}
          style={{
            ...rowStyle,
            marginTop: 8,
            minHeight: 44,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            color: 'var(--accent, #00e68a)',
            fontWeight: 700,
            opacity: revertLocked ? 0.45 : 1,
            cursor: revertLocked ? 'not-allowed' : 'pointer',
          }}
        >
          ↩ Вернуть исходное: {original}
        </button>
      )}

      <div style={{ maxHeight: '55vh', overflowY: 'auto', marginTop: 6 }} data-sheet="exercise-swap-list">
        {rows.map((c) => (
          <button
            type="button"
            key={c.id}
            data-act="swap-option"
            aria-label={c.name}
            onClick={() => onPick({ id: c.id, name: c.name, muscleGroup: c.group })}
            style={{ ...rowStyle, minHeight: 44 }}
          >
            {c.name}
          </button>
        ))}
        {rows.length === 0 && (
          <div style={{ padding: '10px 4px', color: 'var(--text-dim, rgba(248,250,252,0.68))', fontSize: 11 }}>
            {q ? 'Ничего не найдено' : 'Нет доступных замен — выберите «Отмена»'}
          </div>
        )}
      </div>
    </div>
  );
};
