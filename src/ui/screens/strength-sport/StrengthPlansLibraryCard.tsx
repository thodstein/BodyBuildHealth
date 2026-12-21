/**
 * StrengthPlansLibraryCard.tsx — менеджер сохранённых планов ТА/стронг (P2-6):
 * список / загрузка / переименование / удаление.
 * Только kit-контролы (без голых select/checkbox), кнопки ≥44px (BTN_SMALL).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  compareSSPlans,
  deleteSavedSSPlan,
  formatSSPlanSummary,
  listSavedSSPlans,
  renameSavedSSPlan,
  type SSPlanCompareResult,
  type SavedSSPlanView,
} from '../../../engines/strength-sport/strength-sport-plan-library.engine';
import { loadStrengthSportPlans } from '../../../engines/strength-sport/strength-sport-storage';
import { ACCENT, ACCENT_BORDER, ACCENT_SOFT, Badge, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';

export interface StrengthPlansLibraryCardProps {
  /** true/void — план загружен; false — загружен, но не сохранён (квота/хранилище). */
  onLoad?: (plan: StrengthSportPlan) => boolean | void;
  /** id плана после успешного удаления из хранилища (обратная совместимость: колбэк опционален). */
  onDeleted?: (id: string) => void;
  /** Открыть список сразу (вид «Мои планы»); по умолчанию карточка свёрнута. */
  defaultOpen?: boolean;
}

function formatSavedAt(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('ru-RU');
  } catch {
    return '';
  }
}

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',');
}

function fmtDelta(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '0';
  const abs = Math.abs(r);
  const txt = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace('.', ',');
  return `${r > 0 ? '+' : '−'}${txt}`;
}

export const StrengthPlansLibraryCard: React.FC<StrengthPlansLibraryCardProps> = ({
  onLoad,
  onDeleted,
  defaultOpen = false,
}) => {
  const [items, setItems] = React.useState<SavedSSPlanView[]>(() => listSavedSSPlans());
  const [plans, setPlans] = React.useState<StrengthSportPlan[]>(() => loadStrengthSportPlans());
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState('');
  const [confirmId, setConfirmId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState('');
  // Сравнение до 2 планов: выбор переключателями (без select/checkbox).
  const [pickedIds, setPickedIds] = React.useState<string[]>([]);
  const [compareMsg, setCompareMsg] = React.useState('');

  const refresh = React.useCallback(() => {
    setItems(listSavedSSPlans());
    setPlans(loadStrengthSportPlans());
  }, []);

  React.useEffect(() => {
    const onSaved = () => refresh();
    try {
      window.addEventListener('he-strength-sport-plan-saved', onSaved);
    } catch {
      return;
    }
    return () => {
      try {
        window.removeEventListener('he-strength-sport-plan-saved', onSaved);
      } catch {
        /* noop */
      }
    };
  }, [refresh]);

  const handleLoad = (item: SavedSSPlanView) => {
    try {
      const plan = loadStrengthSportPlans().find((p) => p && p.id === item.id);
      if (!plan) {
        setStatus('План не найден в хранилище');
      } else if (onLoad) {
        const res = onLoad(plan);
        setStatus(res === false ? 'План загружен, но не сохранён (квота)' : 'План загружен');
      } else {
        setStatus('Загрузка плана доступна из конструктора');
      }
    } catch {
      setStatus('Не удалось загрузить план');
    }
    refresh();
  };

  const startRename = (item: SavedSSPlanView) => {
    setConfirmId(null);
    setEditingId(item.id);
    setEditName(item.name);
    setStatus('');
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditName('');
    setStatus('');
  };

  const saveRename = (item: SavedSSPlanView) => {
    const ok = renameSavedSSPlan(item.id, editName);
    refresh();
    if (ok) {
      setEditingId(null);
      setStatus('Имя сохранено');
    } else {
      setStatus('Имя не сохранено (пустое или хранилище недоступно)');
    }
  };

  const handleDelete = (item: SavedSSPlanView) => {
    setConfirmId(null);
    const ok = deleteSavedSSPlan(item.id);
    const stillThere = listSavedSSPlans().some((v) => v.id === item.id);
    const deletedOk = ok && !stillThere;
    refresh();
    if (!deletedOk) setStatus('Не удалось удалить план');
    else if (item.isCurrent) setStatus('Текущий план удалён из списка');
    else setStatus('План удалён');
    if (editingId === item.id) setEditingId(null);
    if (pickedIds.includes(item.id)) {
      setPickedIds(pickedIds.filter((x) => x !== item.id));
      setCompareMsg('');
    }
    if (deletedOk && onDeleted) {
      try {
        onDeleted(item.id);
      } catch {
        /* колбэк родителя не должен ломать карточку */
      }
    }
  };

  const togglePick = (item: SavedSSPlanView) => {
    const id = item.id;
    if (pickedIds.includes(id)) {
      setPickedIds(pickedIds.filter((x) => x !== id));
      setCompareMsg('');
      return;
    }
    if (pickedIds.length >= 2) {
      const dropped = items.find((it) => it.id === pickedIds[0]);
      setPickedIds([pickedIds[1], id]);
      setCompareMsg(`В сравнении не больше 2 планов — «${dropped?.name || pickedIds[0]}» заменён на «${item.name}»`);
      return;
    }
    setPickedIds([...pickedIds, id]);
    setCompareMsg('');
  };

  const clearPicked = () => {
    setPickedIds([]);
    setCompareMsg('');
  };

  // Полные планы для сравнения читаем из хранилища по id выбранных; нет плана → честный статус.
  let compareView: SSPlanCompareResult | null = null;
  let compareMissing = false;
  if (pickedIds.length === 2) {
    try {
      const all = loadStrengthSportPlans();
      const pa = all.find((p) => p && p.id === pickedIds[0]);
      const pb = all.find((p) => p && p.id === pickedIds[1]);
      if (pa && pb) compareView = compareSSPlans(pa, pb);
      else compareMissing = true;
    } catch {
      compareMissing = true;
    }
  }
  const compareStatusText = compareMissing ? 'План не найден в хранилище' : compareMsg;
  const compareRows: Array<{ metric: string; label: string; a: string; b: string; d: string }> = [];
  if (compareView) {
    const { a, b, delta } = compareView;
    const pm = (side: typeof a, key: 'snatch' | 'cleanJerk' | 'backSquat' | 'deadlift') =>
      side.keyPm[key] != null ? fmtNum(side.keyPm[key] as number) : '—';
    compareRows.push(
      { metric: 'weeks', label: 'Недели', a: fmtNum(a.weeks), b: fmtNum(b.weeks), d: fmtDelta(delta.weeks) },
      { metric: 'sets', label: 'Сеты', a: fmtNum(a.totalSets), b: fmtNum(b.totalSets), d: fmtDelta(delta.totalSets) },
      {
        metric: 'tonnage',
        label: 'Тоннаж, кг',
        a: fmtNum(a.totalTonnageKg),
        b: fmtNum(b.totalTonnageKg),
        d: fmtDelta(delta.totalTonnageKg),
      },
      {
        metric: 'top',
        label: 'Топ вес, кг',
        a: fmtNum(a.topWeightKg),
        b: fmtNum(b.topWeightKg),
        d: fmtDelta(delta.topWeightKg),
      },
      {
        metric: 'snatch',
        label: 'ПМ · рывок',
        a: pm(a, 'snatch'),
        b: pm(b, 'snatch'),
        d: delta.snatch != null ? fmtDelta(delta.snatch) : '—',
      },
      {
        metric: 'cleanJerk',
        label: 'ПМ · толчок',
        a: pm(a, 'cleanJerk'),
        b: pm(b, 'cleanJerk'),
        d: delta.cleanJerk != null ? fmtDelta(delta.cleanJerk) : '—',
      },
      {
        metric: 'backSquat',
        label: 'ПМ · присед',
        a: pm(a, 'backSquat'),
        b: pm(b, 'backSquat'),
        d: delta.backSquat != null ? fmtDelta(delta.backSquat) : '—',
      },
      {
        metric: 'deadlift',
        label: 'ПМ · тяга',
        a: pm(a, 'deadlift'),
        b: pm(b, 'deadlift'),
        d: delta.deadlift != null ? fmtDelta(delta.deadlift) : '—',
      },
    );
  }

  return (
    <div data-ss="plans-library">
      <SectionCard
        icon="📋"
        title="Сохранённые планы"
        subtitle="список / загрузка / переименование / удаление"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={`${items.length} сохранённых`}
      >
        {status && (
          <div
            data-ss="library-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 13, fontWeight: 600, color: '#fff', lineHeight: 1.45 }}
          >
            {status}
          </div>
        )}
        {items.length === 0 && (
          <div data-ss="library-empty" style={{ fontSize: 13, color: TEXT_3, lineHeight: 1.45 }}>
            Сохранённых планов нет — соберите план в конструкторе
          </div>
        )}
        {items.map((item) => {
          const full = plans.find((p) => p && p.id === item.id);
          const summary = full ? formatSSPlanSummary(full) : '';
          const dateText = formatSavedAt(item.savedAt);
          const editing = editingId === item.id;
          const picked = pickedIds.includes(item.id);
          return (
            <div
              key={item.id}
              data-ss="library-item"
              data-plan-id={item.id}
              style={{
                border: '0.5px solid rgba(84,84,88,0.34)',
                borderRadius: 12,
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                background: 'rgba(58,58,60,0.30)',
              }}
            >
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <Badge
                  style={{
                    maxWidth: '100%',
                    whiteSpace: 'normal',
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                  }}
                >
                  {item.name}
                </Badge>
                {item.isCurrent && (
                  <Badge color={ACCENT} bg={ACCENT_SOFT} border={ACCENT_BORDER}>
                    Текущий
                  </Badge>
                )}
              </div>
              <div style={{ fontSize: 12, color: '#fff', lineHeight: 1.4 }}>{item.autoName}</div>
              {summary && <div style={{ fontSize: 12, color: '#fff', lineHeight: 1.4 }}>{summary}</div>}
              {dateText && <div style={{ fontSize: 11, color: TEXT_3 }}>Сохранён: {dateText}</div>}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  data-ss="library-pick"
                  aria-pressed={picked}
                  onClick={() => togglePick(item)}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    ...(picked
                      ? { border: `1px solid ${ACCENT}`, color: ACCENT, background: 'rgba(255,255,255,0.06)' }
                      : { background: 'rgba(255,255,255,0.06)' }),
                  }}
                >
                  {picked ? 'Убрать из сравнения' : 'В сравнение'}
                </button>
              </div>
              {editing ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    value={editName}
                    maxLength={80}
                    aria-label="Название плана"
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        saveRename(item);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelRename();
                      }
                    }}
                    style={{
                      ...INPUT,
                      minHeight: 44,
                      padding: '10px 12px',
                      fontSize: 15,
                      flex: '1 1 160px',
                      width: 'auto',
                    }}
                  />
                  <button
                    type="button"
                    data-ss="library-rename-save"
                    onClick={() => saveRename(item)}
                    style={BTN_SMALL}
                  >
                    Сохранить имя
                  </button>
                  <button
                    type="button"
                    data-ss="library-rename-cancel"
                    onClick={cancelRename}
                    style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)' }}
                  >
                    Отмена
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="button" onClick={() => handleLoad(item)} style={BTN_SMALL}>
                    Загрузить
                  </button>
                  <button
                    type="button"
                    onClick={() => startRename(item)}
                    style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)' }}
                  >
                    Переименовать
                  </button>
                  <button
                    type="button"
                    data-ss="library-delete"
                    aria-expanded={confirmId === item.id}
                    onClick={() => setConfirmId(confirmId === item.id ? null : item.id)}
                    style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)' }}
                  >
                    Удалить
                  </button>
                </div>
              )}
              {!editing && confirmId === item.id && (
                <div
                  data-ss="library-delete-confirm"
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
                >
                  <span style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
                    Удалить план «{item.name}» без возможности отмены?
                  </span>
                  <button
                    type="button"
                    data-ss="library-delete-confirm-yes"
                    onClick={() => handleDelete(item)}
                    style={{ ...BTN_SMALL, border: '0.5px solid rgba(255,59,48,0.45)', color: '#FF3B30' }}
                  >
                    Подтвердить
                  </button>
                  <button
                    type="button"
                    data-ss="library-delete-confirm-cancel"
                    onClick={() => setConfirmId(null)}
                    style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)' }}
                  >
                    Отмена
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {pickedIds.length > 0 && (
          <div
            data-ss="library-compare"
            style={{
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 12,
              border: '0.5px solid rgba(84,84,88,0.34)',
              background: 'rgba(58,58,60,0.30)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.4 }}>
                Сравнение планов: выбрано {pickedIds.length}/2
              </div>
              <button
                type="button"
                data-ss="library-compare-clear"
                aria-label="Очистить выбор планов для сравнения"
                onClick={clearPicked}
                style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,255,255,0.06)' }}
              >
                Очистить выбор
              </button>
            </div>
            {pickedIds.length < 2 && (
              <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
                Выберите второй план, чтобы сравнить недели, сеты, тоннаж, топ-вес и ПМ.
              </div>
            )}
            {compareStatusText && (
              <div
                data-ss="library-compare-msg"
                role="status"
                aria-live="polite"
                style={{ fontSize: 12, fontWeight: 600, color: '#fff', lineHeight: 1.45 }}
              >
                {compareStatusText}
              </div>
            )}
            {compareView && (
              <div data-ss="library-compare-result" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.45 }}>
                  A: {compareView.a.name} · B: {compareView.b.name}
                </div>
                <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
                  Сравнение параметров, не рекомендация
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(86px, 1.2fr) repeat(3, minmax(56px, 1fr))',
                    gap: 6,
                    fontSize: 11,
                    color: TEXT_3,
                    lineHeight: 1.4,
                  }}
                >
                  <span>Показатель</span>
                  <span>A</span>
                  <span>B</span>
                  <span>Δ (B−A)</span>
                </div>
                {compareRows.map((r) => (
                  <div
                    key={r.metric}
                    data-ss="compare-row"
                    data-metric={r.metric}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(86px, 1.2fr) repeat(3, minmax(56px, 1fr))',
                      gap: 6,
                      fontSize: 12,
                      color: '#fff',
                      lineHeight: 1.45,
                      padding: '4px 0',
                      borderTop: '0.5px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span>{r.label}</span>
                    <span data-ss="compare-a">{r.a}</span>
                    <span data-ss="compare-b">{r.b}</span>
                    <span data-ss="compare-delta">{r.d}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
