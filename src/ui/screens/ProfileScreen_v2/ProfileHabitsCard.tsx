/**
 * ProfileHabitsCard.tsx — привычки дня в профиле (he_habits):
 * отметка на сегодня, серия/лучшая серия, % за 30 дней, неделя из 7 точек,
 * добавление своей привычки и удаление в два шага. Пишем только через
 * checked-функции движка с read-back: при квоте показываем ошибку и не врём.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { colors, withAlpha } from './ui';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import {
  HABIT_CATEGORIES,
  HABIT_NAME_MAX,
  HABIT_TARGET_MAX,
  addCustomHabitChecked,
  getHabitStats,
  loadHabits,
  removeHabitChecked,
  toggleHabitChecked,
  type DailyHabit,
} from '../../../engines/periodization-designer.engine';

const CATEGORY_LABELS: Record<DailyHabit['category'], string> = {
  nutrition: 'Питание',
  training: 'Тренировки',
  recovery: 'Восстановление',
  mindset: 'Настрой',
  health: 'Здоровье',
};

const ERROR_TEXT: Record<string, string> = {
  name: 'Название привычки пустое или слишком длинное.',
  target: 'Цель слишком длинная.',
  duplicate: 'Такая привычка уже есть — отметьте её в списке.',
  limit: 'Достигнут лимит 30 привычек — удалите лишнюю.',
  not_found: 'Привычка не найдена — обновите список.',
  quota: 'Не удалось сохранить привычку — проверьте свободное место в хранилище.',
};

function shiftIso(iso: string, days: number): string {
  const d = parseLocalIsoDate(iso);
  if (!d) return iso;
  d.setDate(d.getDate() + days);
  return localIsoDate(d);
}

function isDoneOn(habit: DailyHabit, iso: string): boolean {
  return habit.completions.some((c) => c.date === iso && c.done);
}

const hit = (extra: React.CSSProperties = {}): React.CSSProperties => ({
  minHeight: 44,
  minWidth: 44,
  cursor: 'pointer',
  ...extra,
});

export const ProfileHabitsCard: React.FC = () => {
  const [habits, setHabits] = useState<DailyHabit[]>(() => loadHabits());
  const [today, setToday] = useState<string>(() => localIsoDate());
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [category, setCategory] = useState<DailyHabit['category']>('health');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = () => {
    setToday(localIsoDate());
    setHabits(loadHabits());
  };

  useEffect(() => {
    const onFocus = () => reload();
    const onStorage = () => reload();
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const stats = useMemo(() => getHabitStats(), [habits, today]);
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftIso(today, i - 6)), [today]);
  const bestStreak = useMemo(() => habits.reduce((m, h) => Math.max(m, h.bestStreak), 0), [habits]);

  const toggle = (habitId: string) => {
    setNotice(null);
    setError(null);
    setConfirmDeleteId(null);
    const res = toggleHabitChecked(habitId);
    if (!res.ok) {
      setError('Не удалось сохранить отметку привычки — проверьте свободное место в хранилище.');
      return;
    }
    setHabits(res.habits);
    const h = res.habits.find((x) => x.id === habitId);
    if (h) setNotice(`«${h.name}»: ${isDoneOn(h, today) ? 'отмечено на сегодня' : 'отметка снята'}.`);
  };

  const addHabit = () => {
    setNotice(null);
    setError(null);
    const res = addCustomHabitChecked(name, category, target);
    if (!res.ok) {
      setError(ERROR_TEXT[res.error ?? 'name'] ?? ERROR_TEXT.name);
      return;
    }
    setHabits(res.habits);
    setName('');
    setTarget('');
    setCategory('health');
    setAdding(false);
    setNotice('Привычка добавлена — отмечайте её каждый день.');
  };

  const removeHabit = (habitId: string) => {
    setNotice(null);
    setError(null);
    const res = removeHabitChecked(habitId);
    if (!res.ok) {
      setError(ERROR_TEXT[res.error ?? 'quota'] ?? ERROR_TEXT.quota);
      return;
    }
    setHabits(res.habits);
    setConfirmDeleteId(null);
    setNotice('Привычка удалена.');
  };

  return (
    <section
      className="pf-habits"
      data-habits="card"
      aria-label="Привычки дня"
      style={{
        borderRadius: 16,
        padding: 14,
        background: `linear-gradient(135deg, ${withAlpha(colors.primary, '0d')}, rgba(96,165,250,0.05))`,
        border: `1px solid ${withAlpha(colors.primary, '2e')}`,
        marginBottom: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 180px', minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 900, color: '#fff' }}>🔥 Привычки дня</div>
          <div data-habits="summary" style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
            Сегодня {stats.todayCompleted} из {stats.todayTotal} · за 7 дней {stats.weekCompletionRate}% · лучшая серия{' '}
            {bestStreak}
          </div>
        </div>
        <button
          type="button"
          data-habits="add-toggle"
          onClick={() => {
            setAdding((v) => !v);
            setError(null);
            setNotice(null);
          }}
          aria-expanded={adding}
          aria-label={adding ? 'Скрыть форму новой привычки' : 'Добавить свою привычку'}
          style={hit({
            padding: '8px 12px',
            borderRadius: 12,
            border: `1px solid ${withAlpha(colors.primary, '55')}`,
            background: adding ? withAlpha(colors.primary, '24') : 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontSize: 12,
            fontWeight: 800,
          })}
        >
          {adding ? 'Скрыть' : '+ Привычка'}
        </button>
      </div>

      {adding && (
        <div
          data-habits="add-form"
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 12,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <input
            className="pf-input"
            data-habits="new-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Например: Растяжка 10 минут"
            aria-label="Название новой привычки"
            maxLength={HABIT_NAME_MAX}
            style={{
              minHeight: 44,
              fontSize: 16,
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.05)',
              color: '#fff',
              width: '100%',
              boxSizing: 'border-box',
            }}
          />
          <input
            className="pf-input"
            data-habits="new-target"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Цель (необязательно): 10 минут, 2 литра…"
            aria-label="Цель новой привычки"
            maxLength={HABIT_TARGET_MAX}
            style={{
              minHeight: 44,
              fontSize: 16,
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.05)',
              color: '#fff',
              width: '100%',
              boxSizing: 'border-box',
            }}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Категория привычки">
            {HABIT_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-habits="category"
                  data-category={cat}
                  data-active={active}
                  aria-pressed={active}
                  onClick={() => setCategory(cat)}
                  style={hit({
                    padding: '6px 10px',
                    borderRadius: 999,
                    border: `1px solid ${active ? withAlpha(colors.primary, '99') : 'rgba(255,255,255,0.14)'}`,
                    background: active ? withAlpha(colors.primary, '26') : 'rgba(255,255,255,0.03)',
                    color: active ? '#fff' : colors.textMuted,
                    fontSize: 11.5,
                    fontWeight: 800,
                  })}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            data-habits="add-save"
            onClick={addHabit}
            style={hit({
              padding: '10px 14px',
              borderRadius: 12,
              border: 'none',
              background: colors.primary,
              color: 'var(--accent-contrast, #04120c)',
              fontSize: 12.5,
              fontWeight: 900,
            })}
          >
            Добавить привычку
          </button>
        </div>
      )}

      {(notice || error) && (
        <div
          data-habits="notice"
          role="status"
          aria-live="polite"
          style={{
            marginTop: 8,
            fontSize: 11.5,
            lineHeight: 1.45,
            color: error ? '#fecaca' : '#bbf7d0',
          }}
        >
          {error ?? notice}
        </div>
      )}

      {habits.length === 0 ? (
        <div data-habits="empty" style={{ marginTop: 10, fontSize: 12, color: colors.textMuted }}>
          Привычек нет. Добавьте свою — отметки попадут в повестку дня.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          {habits.map((h) => {
            const doneToday = isDoneOn(h, today);
            const confirming = confirmDeleteId === h.id;
            return (
              <div
                key={h.id}
                data-habits="row"
                data-habit-id={h.id}
                data-done={doneToday}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 12,
                  background: doneToday ? withAlpha(colors.primary, '12') : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${doneToday ? withAlpha(colors.primary, '3d') : 'rgba(255,255,255,0.07)'}`,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  data-habits="toggle"
                  onClick={() => toggle(h.id)}
                  aria-pressed={doneToday}
                  aria-label={`${doneToday ? 'Снять отметку' : 'Отметить'} привычку «${h.name}» на сегодня`}
                  style={hit({
                    borderRadius: 12,
                    border: `1px solid ${doneToday ? colors.primary : 'rgba(255,255,255,0.22)'}`,
                    background: doneToday ? withAlpha(colors.primary, '2e') : 'rgba(255,255,255,0.04)',
                    color: doneToday ? colors.primary : colors.textMuted,
                    fontSize: 18,
                    fontWeight: 900,
                    flex: '0 0 auto',
                  })}
                >
                  {doneToday ? '✓' : '○'}
                </button>
                <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', overflowWrap: 'anywhere' }}>
                    {h.name}
                  </div>
                  <div style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 1 }}>
                    {CATEGORY_LABELS[h.category]}
                    {h.target ? ` · ${h.target}` : ''} · 🔥 {h.streak} · рек. {h.bestStreak} · {h.completionRate}% за
                    30д
                  </div>
                  <div
                    data-habits="week-dots"
                    aria-hidden="true"
                    style={{ display: 'flex', gap: 4, marginTop: 5, alignItems: 'center' }}
                  >
                    {last7.map((iso) => (
                      <span
                        key={iso}
                        title={iso}
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: isDoneOn(h, iso) ? colors.primary : 'rgba(255,255,255,0.14)',
                        }}
                      />
                    ))}
                  </div>
                </div>
                {confirming ? (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      data-habits="delete-confirm"
                      onClick={() => removeHabit(h.id)}
                      aria-label={`Подтвердить удаление привычки «${h.name}»`}
                      style={hit({
                        padding: '6px 10px',
                        borderRadius: 10,
                        border: '1px solid rgba(239,68,68,0.55)',
                        background: 'rgba(239,68,68,0.16)',
                        color: '#fecaca',
                        fontSize: 11.5,
                        fontWeight: 800,
                      })}
                    >
                      Удалить
                    </button>
                    <button
                      type="button"
                      data-habits="delete-cancel"
                      onClick={() => setConfirmDeleteId(null)}
                      aria-label={`Отменить удаление привычки «${h.name}»`}
                      style={hit({
                        padding: '6px 10px',
                        borderRadius: 10,
                        border: '1px solid rgba(255,255,255,0.16)',
                        background: 'rgba(255,255,255,0.04)',
                        color: colors.textMuted,
                        fontSize: 11.5,
                        fontWeight: 800,
                      })}
                    >
                      Отмена
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-habits="delete"
                    onClick={() => setConfirmDeleteId(h.id)}
                    aria-label={`Удалить привычку «${h.name}»`}
                    style={hit({
                      padding: '6px 10px',
                      borderRadius: 10,
                      border: '1px solid rgba(255,255,255,0.12)',
                      background: 'rgba(255,255,255,0.03)',
                      color: colors.textSubtle,
                      fontSize: 12,
                      fontWeight: 800,
                      flex: '0 0 auto',
                    })}
                  >
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: 8, fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.4 }}>
        Серия считается по дням подряд и жива до конца сегодняшнего дня; «лучшая» — по всей истории. Отметки хранятся в
        этом профиле и видны в повестке планировщика.
      </div>
    </section>
  );
};
