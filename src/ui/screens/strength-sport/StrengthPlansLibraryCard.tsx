/**
 * StrengthPlansLibraryCard.tsx — менеджер сохранённых планов ТА/стронг (P2-6):
 * список / загрузка / переименование / удаление.
 * Только kit-контролы (без голых select/checkbox), кнопки ≥44px (BTN_SMALL).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  deleteSavedSSPlan,
  formatSSPlanSummary,
  listSavedSSPlans,
  renameSavedSSPlan,
  type SavedSSPlanView,
} from '../../../engines/strength-sport/strength-sport-plan-library.engine';
import { loadStrengthSportPlans } from '../../../engines/strength-sport/strength-sport-storage';
import { ACCENT, ACCENT_BORDER, ACCENT_SOFT, Badge, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';

export interface StrengthPlansLibraryCardProps {
  /** true/void — план загружен; false — загружен, но не сохранён (квота/хранилище). */
  onLoad?: (plan: StrengthSportPlan) => boolean | void;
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

export const StrengthPlansLibraryCard: React.FC<StrengthPlansLibraryCardProps> = ({ onLoad }) => {
  const [items, setItems] = React.useState<SavedSSPlanView[]>(() => listSavedSSPlans());
  const [plans, setPlans] = React.useState<StrengthSportPlan[]>(() => loadStrengthSportPlans());
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState('');
  const [status, setStatus] = React.useState('');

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
    setEditingId(item.id);
    setEditName(item.name);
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
    const ok = deleteSavedSSPlan(item.id);
    const stillThere = listSavedSSPlans().some((v) => v.id === item.id);
    refresh();
    if (!ok || stillThere) setStatus('Не удалось удалить план');
    else if (item.isCurrent) setStatus('Текущий план удалён из списка');
    else setStatus('План удалён');
    if (editingId === item.id) setEditingId(null);
  };

  return (
    <div data-ss="plans-library">
      <SectionCard
        icon="📋"
        title="Сохранённые планы"
        subtitle="список / загрузка / переименование / удаление"
        collapsible
        defaultOpen={false}
        summary={`${items.length} сохранённых`}
      >
        {status && (
          <div
            data-ss="library-status"
            role="status"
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
              {editing ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    value={editName}
                    maxLength={80}
                    aria-label="Название плана"
                    onChange={(e) => setEditName(e.target.value)}
                    style={{
                      ...INPUT,
                      minHeight: 44,
                      padding: '10px 12px',
                      fontSize: 15,
                      flex: '1 1 160px',
                      width: 'auto',
                    }}
                  />
                  <button type="button" onClick={() => saveRename(item)} style={BTN_SMALL}>
                    Сохранить имя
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
                    onClick={() => handleDelete(item)}
                    style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)' }}
                  >
                    Удалить
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </SectionCard>
    </div>
  );
};
