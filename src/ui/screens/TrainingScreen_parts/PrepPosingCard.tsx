/**
 * PrepPosingCard.tsx — позирование Prep-цикла: профиль категории (poses/minutesPerDay/note),
 * статистика за 7 дней и дневные чек-ины (he_prep_posing_v1 через bb-prep-cycle.engine).
 *
 * Принципы:
 *   - свёрнута по умолчанию; на mount только ЧТЕНИЕ чек-инов, запись — только по кнопке;
 *   - пустой/некорректный ввод → role="alert" без записи;
 *   - ошибка хранилища (savePosingCheckin молча глотает Quota) ловится проверкой persist → честный alert;
 *   - без <select>/checkbox, тач-цели ≥44px, 390px без overflow.
 */
import React, { useMemo, useState } from 'react';
import { ACCENT, DIM, IN } from './training-ui';
import {
  getPosingCheckins,
  posingPlanForCategory,
  posingWeekStats,
  savePosingCheckin,
  type PosingCheckin,
} from '../../../engines/bb/bb-prep-cycle.engine';
import { isoToday, type BBContestCategory } from '../../../engines/bb/bb-contest-prep.engine';

export interface PrepPosingCardProps {
  category: BBContestCategory;
}

const fieldStyle: React.CSSProperties = {
  ...IN,
  minHeight: 44,
  width: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

const toggleStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
  padding: '8px 10px',
  borderRadius: 10,
  background: 'transparent',
  border: '1px solid var(--border, rgba(255,255,255,0.1))',
  color: 'var(--text, #fff)',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 11,
  textAlign: 'left',
  boxSizing: 'border-box',
};

const saveBtnStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  minWidth: 0,
  padding: '8px 12px',
  borderRadius: 12,
  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
  color: ACCENT,
  fontFamily: 'inherit',
  fontSize: 11.5,
  fontWeight: 800,
  cursor: 'pointer',
  boxSizing: 'border-box',
  overflowWrap: 'anywhere',
};

const STATUS_STYLE: Record<'ok' | 'error', React.CSSProperties> = {
  ok: { color: '#4ade80', background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

function readPosingCheckinsSafe(): PosingCheckin[] {
  try {
    return getPosingCheckins();
  } catch {
    return [];
  }
}

export const PrepPosingCard: React.FC<PrepPosingCardProps> = ({ category }) => {
  const profile = useMemo(() => {
    try {
      return posingPlanForCategory(category);
    } catch {
      return null;
    }
  }, [category]);

  const [open, setOpen] = useState(false);
  const [checkins, setCheckins] = useState<PosingCheckin[]>(() => readPosingCheckinsSafe());
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const stats = useMemo(() => {
    try {
      return posingWeekStats(checkins, 7);
    } catch {
      return { totalMin: 0, days: 0, avgMin: 0 };
    }
  }, [checkins]);

  const recent = useMemo(
    () =>
      [...checkins]
        .filter((e) => e && typeof e.date === 'string' && e.date)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7),
    [checkins],
  );

  const handleSave = () => {
    const raw = minutes.trim().replace(',', '.');
    const n = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(n) || n < 1 || n > 360) {
      setStatus({
        tone: 'error',
        text: 'Укажите минуты позирования числом от 1 до 360 (например, 20) — запись не выполнена.',
      });
      return;
    }
    const rounded = Math.round(n);
    const date = isoToday();
    const existed = checkins.some((e) => e.date === date);
    try {
      const entry: PosingCheckin = {
        date,
        minutes: rounded,
        ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}),
      };
      savePosingCheckin(entry);
      // savePosingCheckin глотает ошибку записи (try/catch внутри) — проверяем persist честно.
      const persisted = readPosingCheckinsSafe();
      const ok = persisted.some((e) => e.date === date && Math.round(Number(e.minutes) || 0) === rounded);
      if (!ok) {
        setStatus({
          tone: 'error',
          text: 'Не удалось сохранить чек-ин позирования: хранилище недоступно (запись не подтверждена).',
        });
        return;
      }
      setCheckins(persisted);
      setMinutes('');
      setNote('');
      setStatus({
        tone: 'ok',
        text: existed
          ? `Чек-ин позирования за ${date} обновлён: ${rounded} мин.`
          : `Чек-ин позирования за ${date} сохранён: ${rounded} мин.`,
      });
    } catch (e) {
      setStatus({
        tone: 'error',
        text: `Не удалось сохранить чек-ин позирования: ${
          e instanceof Error && e.message ? e.message : 'ошибка хранилища'
        }`,
      });
    }
  };

  return (
    <section
      data-manual-bb-prep-posing
      style={{
        padding: '8px 10px',
        borderRadius: 12,
        border: '1px solid var(--border, rgba(255,255,255,0.1))',
        background: 'rgba(255,255,255,0.03)',
        display: 'flex',
        flexDirection: 'column',
        gap: open ? 8 : 0,
        minWidth: 0,
        boxSizing: 'border-box',
        overflowWrap: 'anywhere',
      }}
    >
      <button
        type="button"
        data-manual-bb-prep-posing-toggle
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={toggleStyle}
      >
        <span aria-hidden style={{ fontSize: 13 }}>
          🎭
        </span>
        <span style={{ fontSize: 11.5, fontWeight: 800, color: ACCENT, minWidth: 0, overflowWrap: 'anywhere' }}>
          Позирование и чек-ины
        </span>
        <span style={{ fontSize: 10, color: DIM, minWidth: 0, overflowWrap: 'anywhere' }}>
          за 7д: {stats.days} дн · {stats.totalMin} мин
        </span>
        <span aria-hidden style={{ marginLeft: 'auto', fontSize: 11, color: DIM }}>
          {open ? '▾' : '▸'}
        </span>
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          {profile && (
            <div
              data-manual-bb-prep-posing-profile
              style={{ fontSize: 10.5, lineHeight: 1.45, color: 'var(--text, #fff)', overflowWrap: 'anywhere' }}
            >
              <div style={{ fontWeight: 800 }}>Позы категории: {profile.poses.join(' · ')}</div>
              <div style={{ color: DIM, marginTop: 2 }}>
                Рекомендуется ~{profile.minutesPerDay} мин/день. {profile.note}
              </div>
            </div>
          )}

          <div
            data-manual-bb-prep-posing-stats
            style={{ fontSize: 10.5, color: DIM, lineHeight: 1.4, overflowWrap: 'anywhere' }}
          >
            За 7 дней: {stats.days} дн с чек-ином · {stats.totalMin} мин · в среднем {stats.avgMin} мин/день записи
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
            <div style={{ flex: '1 1 110px', minWidth: 0 }}>
              <label
                htmlFor="manual-prep-posing-minutes"
                style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
              >
                Минуты за сегодня (1–360)
              </label>
              <input
                id="manual-prep-posing-minutes"
                data-manual-bb-prep-posing-minutes
                type="text"
                inputMode="decimal"
                aria-label="Минуты позирования за сегодня"
                placeholder={profile ? `напр. ${profile.minutesPerDay}` : 'напр. 20'}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                style={fieldStyle}
              />
            </div>
            <div style={{ flex: '1 1 140px', minWidth: 0 }}>
              <label
                htmlFor="manual-prep-posing-note"
                style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
              >
                Заметка (необязательно)
              </label>
              <input
                id="manual-prep-posing-note"
                data-manual-bb-prep-posing-note
                type="text"
                aria-label="Заметка к чек-ину позирования"
                placeholder="что отрабатывали"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                style={fieldStyle}
              />
            </div>
          </div>

          <button type="button" data-manual-bb-prep-posing-save onClick={handleSave} style={saveBtnStyle}>
            🎭 Записать чек-ин позирования
          </button>

          {status && (
            <div
              role={status.tone === 'error' ? 'alert' : 'status'}
              data-manual-bb-prep-posing-status={status.tone}
              style={{
                ...STATUS_STYLE[status.tone],
                padding: '8px 10px',
                borderRadius: 10,
                fontSize: 10.5,
                overflowWrap: 'anywhere',
              }}
            >
              {status.text}
            </div>
          )}

          {recent.length > 0 ? (
            <div
              data-manual-bb-prep-posing-list
              style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10.5, minWidth: 0 }}
            >
              {recent.map((e) => (
                <div
                  key={e.date}
                  style={{
                    color: 'var(--text, #fff)',
                    lineHeight: 1.4,
                    overflowWrap: 'anywhere',
                    minWidth: 0,
                  }}
                >
                  📅 {e.date}: {Math.round(Number(e.minutes) || 0)} мин
                  {e.note ? ` — ${e.note}` : ''}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 10.5, color: DIM, overflowWrap: 'anywhere' }}>
              Чек-инов позирования пока нет — запишите первый за сегодня.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
