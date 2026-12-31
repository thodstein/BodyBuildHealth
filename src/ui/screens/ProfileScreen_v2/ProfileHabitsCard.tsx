/**
 * ProfileHabitsCard.tsx — привычки дня в профиле (he_habits):
 * отметка на сегодня, серия/лучшая серия, % за 30 дней, неделя из 7 точек,
 * добавление своей привычки и удаление в два шага. Пишем только через
 * checked-функции движка с read-back: при квоте показываем ошибку и не врём.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { colors, withAlpha } from './ui';
import { pick, tr, useLocale } from './profile-i18n';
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

type HabitMsg = { ru: string; en: string };

const ERROR_TEXT: Record<string, HabitMsg> = {
  name: {
    ru: 'Название привычки пустое или слишком длинное.',
    en: 'Habit name is empty or too long.',
  },
  target: { ru: 'Цель слишком длинная.', en: 'Target is too long.' },
  duplicate: {
    ru: 'Такая привычка уже есть — отметьте её в списке.',
    en: 'This habit already exists — check it in the list.',
  },
  limit: {
    ru: 'Достигнут лимит 30 привычек — удалите лишнюю.',
    en: 'Limit of 30 habits reached — delete one.',
  },
  not_found: {
    ru: 'Привычка не найдена — обновите список.',
    en: 'Habit not found — refresh the list.',
  },
  quota: {
    ru: 'Не удалось сохранить привычку — проверьте свободное место в хранилище.',
    en: 'Could not save the habit — check available storage space.',
  },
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
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const [habits, setHabits] = useState<DailyHabit[]>(() => loadHabits());
  const [today, setToday] = useState<string>(() => localIsoDate());
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [category, setCategory] = useState<DailyHabit['category']>('health');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<HabitMsg | null>(null);
  const [error, setError] = useState<HabitMsg | null>(null);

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
      setError({
        ru: 'Не удалось сохранить отметку привычки — проверьте свободное место в хранилище.',
        en: 'Could not save the habit check-in — check available storage space.',
      });
      return;
    }
    setHabits(res.habits);
    const h = res.habits.find((x) => x.id === habitId);
    if (h) {
      const done = isDoneOn(h, today);
      setNotice({
        ru: `«${h.name}»: ${done ? 'отмечено на сегодня' : 'отметка снята'}.`,
        en: `«${h.name}»: ${done ? 'checked for today' : 'check removed'}.`,
      });
    }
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
    setNotice({ ru: 'Привычка добавлена — отмечайте её каждый день.', en: 'Habit added — check it off every day.' });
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
    setNotice({ ru: 'Привычка удалена.', en: 'Habit deleted.' });
  };

  return (
    <section
      className="pf-habits"
      data-habits="card"
      aria-label={L('Привычки дня')}
      style={{
        borderRadius: 'var(--ath-radius, 14px)',
        padding: 14,
        background: 'var(--surface-1, #12161d)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        boxShadow: 'var(--ath-shadow-card)',
        marginBottom: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 180px', minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 900, color: 'var(--text, #f8fafc)' }}>{L('Привычки дня')}</div>
          <div data-habits="summary" style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
            {pick(
              locale,
              `Сегодня ${stats.todayCompleted} из ${stats.todayTotal} · за 7 дней ${stats.weekCompletionRate}% · лучшая серия ${bestStreak}`,
              `Today ${stats.todayCompleted} of ${stats.todayTotal} · 7 days ${stats.weekCompletionRate}% · best streak ${bestStreak}`,
            )}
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
          aria-label={L(adding ? 'Скрыть форму новой привычки' : 'Добавить свою привычку')}
          style={hit({
            padding: '8px 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: `1px solid ${withAlpha(colors.primary, '55')}`,
            background: adding ? withAlpha(colors.primary, '24') : 'var(--surface-2, #181d26)',
            color: 'var(--text, #f8fafc)',
            fontSize: 12,
            fontWeight: 800,
          })}
        >
          {L(adding ? 'Скрыть' : '+ Привычка')}
        </button>
      </div>

      {adding && (
        <div
          data-habits="add-form"
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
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
            placeholder={L('Например: Растяжка 10 минут')}
            aria-label={L('Название новой привычки')}
            maxLength={HABIT_NAME_MAX}
            style={{
              minHeight: 48,
              fontSize: 16,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              width: '100%',
              boxSizing: 'border-box',
            }}
          />
          <input
            className="pf-input"
            data-habits="new-target"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={L('Цель (необязательно): 10 минут, 2 литра…')}
            aria-label={L('Цель новой привычки')}
            maxLength={HABIT_TARGET_MAX}
            style={{
              minHeight: 48,
              fontSize: 16,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              width: '100%',
              boxSizing: 'border-box',
            }}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label={L('Категория привычки')}>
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
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${active ? withAlpha(colors.primary, '99') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                    background: active ? withAlpha(colors.primary, '26') : 'var(--surface-2, #181d26)',
                    color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                    fontSize: 11.5,
                    fontWeight: 800,
                  })}
                >
                  {L(CATEGORY_LABELS[cat])}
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
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: 'none',
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: 'var(--accent-contrast, #04120c)',
              fontSize: 12.5,
              fontWeight: 900,
            })}
          >
            {L('Добавить привычку')}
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
          {pick(locale, (error ?? notice)?.ru ?? '', (error ?? notice)?.en ?? '')}
        </div>
      )}

      {habits.length === 0 ? (
        <div data-habits="empty" style={{ marginTop: 10, fontSize: 12, color: colors.textMuted }}>
          {L('Привычек нет. Добавьте свою — отметки попадут в повестку дня.')}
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
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: doneToday ? withAlpha(colors.primary, '12') : 'var(--surface-2, #181d26)',
                  border: `1px solid ${doneToday ? withAlpha(colors.primary, '3d') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  data-habits="toggle"
                  onClick={() => toggle(h.id)}
                  aria-pressed={doneToday}
                  aria-label={pick(
                    locale,
                    `${doneToday ? 'Снять отметку' : 'Отметить'} привычку «${h.name}» на сегодня`,
                    `${doneToday ? 'Uncheck' : 'Check'} habit «${h.name}» for today`,
                  )}
                  style={hit({
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: `1px solid ${doneToday ? colors.primary : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                    background: doneToday ? withAlpha(colors.primary, '2e') : 'var(--surface-2, #181d26)',
                    color: doneToday ? colors.primary : colors.textMuted,
                    fontSize: 18,
                    fontWeight: 900,
                    flex: '0 0 auto',
                  })}
                >
                  {doneToday ? '✓' : '○'}
                </button>
                <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                  <div
                    style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text, #f8fafc)', overflowWrap: 'anywhere' }}
                  >
                    {h.name}
                  </div>
                  <div style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 1 }}>
                    {pick(
                      locale,
                      `${CATEGORY_LABELS[h.category]}${h.target ? ` · ${h.target}` : ''} · ${h.streak} · рек. ${h.bestStreak} · ${h.completionRate}% за 30д`,
                      `${L(CATEGORY_LABELS[h.category])}${h.target ? ` · ${h.target}` : ''} · ${h.streak} · best ${h.bestStreak} · ${h.completionRate}% in 30d`,
                    )}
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
                          background: isDoneOn(h, iso)
                            ? colors.primary
                            : 'var(--border-strong, rgba(255,255,255,0.16))',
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
                      aria-label={pick(
                        locale,
                        `Подтвердить удаление привычки «${h.name}»`,
                        `Confirm deleting habit «${h.name}»`,
                      )}
                      style={hit({
                        padding: '6px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid rgba(239,68,68,0.55)',
                        background: 'rgba(239,68,68,0.16)',
                        color: '#fecaca',
                        fontSize: 11.5,
                        fontWeight: 800,
                      })}
                    >
                      {L('Удалить')}
                    </button>
                    <button
                      type="button"
                      data-habits="delete-cancel"
                      onClick={() => setConfirmDeleteId(null)}
                      aria-label={pick(
                        locale,
                        `Отменить удаление привычки «${h.name}»`,
                        `Cancel deleting habit «${h.name}»`,
                      )}
                      style={hit({
                        padding: '6px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                        background: 'var(--surface-2, #181d26)',
                        color: colors.textMuted,
                        fontSize: 11.5,
                        fontWeight: 800,
                      })}
                    >
                      {L('Отмена')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-habits="delete"
                    onClick={() => setConfirmDeleteId(h.id)}
                    aria-label={pick(locale, `Удалить привычку «${h.name}»`, `Delete habit «${h.name}»`)}
                    style={hit({
                      padding: '6px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: 'var(--surface-2, #181d26)',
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
        {L(
          'Серия считается по дням подряд и жива до конца сегодняшнего дня; «лучшая» — по всей истории. Отметки хранятся в этом профиле и видны в повестке планировщика.',
        )}
      </div>
    </section>
  );
};
