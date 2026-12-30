/** StudioRemindersCard.tsx — R13 «Напоминания и тихие часы» для студий.
 *
 * Карточка на дашборде «Интеллект тренировки»: недельный чек-ин, тренировка,
 * отдых и пересдача анализов. Настройки сохраняются по кнопке «Применить и
 * запланировать» (локальные уведомления — APK/desktop; в web честный отказ).
 * Тихие часы берутся из общих префов уведомлений (Профиль → Настройки →
 * Напоминания); движок переносит срабатывания на конец окна.
 *
 * Только представление: расчёты и планирование — в studio-reminders.engine.
 * Токены/`.tstudio-*`, 44px-цели, без нативных select/checkbox.
 */
import React, { useId, useState } from 'react';
import { ActionRow, Field, Note, Worksheet } from './StudioKit';
import './TrainingStudio.css';
import './StudioRemindersCard.css';
import { loadFeatureNotifyPrefs } from '../../../core/notifications';
import { loadUserPrograms } from '../../../engines/user-program/program-store';
import {
  STUDIO_LAB_RETEST_LABEL_MAX,
  STUDIO_WEEKDAY_LABELS_RU,
  cancelStudioReminders,
  hasEnabledStudioReminders,
  loadStudioReminderPrefs,
  sanitizeStudioReminderPrefs,
  saveStudioReminderPrefsChecked,
  syncStudioReminders,
  validateStudioReminderPrefs,
  type StudioReminderPrefs,
} from '../../../engines/studios/studio-reminders.engine';

type StatusTone = 'neutral' | 'warn' | 'danger' | 'signal';

interface CardStatus {
  tone: StatusTone;
  text: string;
}

/** Дни тренировок из последней программы (UserSession.dayOfWeek / PL schedule), 0=Пн…6=Вс. */
function readProgramTrainingDays(): number[] {
  try {
    for (const program of loadUserPrograms()) {
      const days = new Set<number>();
      const add = (value: unknown): void => {
        if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6) days.add(value);
      };
      const firstWeek = program.bb?.weeks?.[0] ?? program.arm?.weeks?.[0] ?? program.combat?.weeks?.[0];
      if (firstWeek) {
        for (const session of firstWeek.sessions ?? []) add(session.dayOfWeek);
      }
      if (program.pl) {
        for (const day of program.pl.customWeeks?.[0]?.days ?? []) add(day.dayOfWeek);
        for (const slot of program.pl.schedule ?? []) add(slot?.dayOfWeek);
      }
      if (days.size > 0) return [...days].sort((a, b) => a - b);
    }
  } catch {
    /* битое хранилище программ — подсказка недоступна, пользователь выбирает дни сам */
  }
  return [];
}

const ToggleButton: React.FC<{
  label: string;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}> = ({ label, on, onToggle, disabled }) => (
  <button
    type="button"
    className="tstudio-rem-toggle"
    aria-pressed={on}
    aria-label={label}
    disabled={disabled}
    onClick={onToggle}
  >
    <span className="tstudio-rem-switch" aria-hidden="true" />
    <span className="tstudio-rem-toggle-state">{on ? 'Вкл' : 'Выкл'}</span>
  </button>
);

const DayChips: React.FC<{
  ariaLabel: string;
  selected: readonly number[];
  onPick: (day: number) => void;
}> = ({ ariaLabel, selected, onPick }) => (
  <div className="tstudio-rem-days" role="group" aria-label={ariaLabel}>
    {STUDIO_WEEKDAY_LABELS_RU.map((label, day) => (
      <button
        key={label}
        type="button"
        className="tstudio-rem-day"
        aria-pressed={selected.includes(day)}
        onClick={() => onPick(day)}
      >
        {label}
      </button>
    ))}
  </div>
);

export const StudioRemindersCard: React.FC = () => {
  const uid = useId();
  const [prefs, setPrefs] = useState<StudioReminderPrefs>(() => loadStudioReminderPrefs());
  const [programDays] = useState<number[]>(() => readProgramTrainingDays());
  const [status, setStatus] = useState<CardStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const quiet = loadFeatureNotifyPrefs();
  const quietLine = `Сейчас: ${
    quiet.quietEnabled ? `${quiet.quietStart ?? '22:00'}–${quiet.quietEnd ?? '08:00'}` : 'выключены'
  } (Профиль → Настройки → Напоминания)`;

  const patchWeekly = (patch: Partial<StudioReminderPrefs['weeklyCheckin']>) =>
    setPrefs((prev) => ({ ...prev, weeklyCheckin: { ...prev.weeklyCheckin, ...patch } }));
  const patchTraining = (patch: Partial<StudioReminderPrefs['training']>) =>
    setPrefs((prev) => ({ ...prev, training: { ...prev.training, ...patch } }));
  const patchRest = (patch: Partial<StudioReminderPrefs['rest']>) =>
    setPrefs((prev) => ({ ...prev, rest: { ...prev.rest, ...patch } }));
  const patchLab = (patch: Partial<StudioReminderPrefs['labRetest']>) =>
    setPrefs((prev) => ({ ...prev, labRetest: { ...prev.labRetest, ...patch } }));

  const toggleTrainingDay = (day: number) => {
    setPrefs((prev) => {
      const days = prev.training.days.includes(day)
        ? prev.training.days.filter((d) => d !== day)
        : [...prev.training.days, day].sort((a, b) => a - b);
      return { ...prev, training: { ...prev.training, days } };
    });
  };

  const apply = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const clean = sanitizeStudioReminderPrefs(prefs);
      const error = validateStudioReminderPrefs(clean, new Date());
      if (error) {
        setStatus({ tone: 'warn', text: error });
        return;
      }
      if (!saveStudioReminderPrefsChecked(clean)) {
        setStatus({
          tone: 'danger',
          text: 'Не удалось сохранить настройки напоминаний — проверьте память устройства или приватный режим',
        });
        return;
      }
      setPrefs(clean);
      const res = await syncStudioReminders(clean, { quietPrefs: loadFeatureNotifyPrefs() });
      if (res.scheduled > 0) {
        setStatus({
          tone: 'signal',
          text: `Запланировано: ${res.scheduled} · сдвинуто из тихих часов: ${res.shifted}`,
        });
      } else if (!hasEnabledStudioReminders(clean)) {
        setStatus({
          tone: 'neutral',
          text: res.cancelled > 0 ? `Напоминания выключены · отменено: ${res.cancelled}` : 'Напоминания выключены',
        });
      } else {
        setStatus({
          tone: 'warn',
          text: 'Локальные напоминания недоступны в браузере — работают в APK/desktop (или разрешите уведомления)',
        });
      }
    } catch {
      setStatus({ tone: 'danger', text: 'Не удалось применить настройки напоминаний' });
    } finally {
      setBusy(false);
    }
  };

  const disableAll = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const clean = sanitizeStudioReminderPrefs({
        ...prefs,
        weeklyCheckin: { ...prefs.weeklyCheckin, enabled: false },
        training: { ...prefs.training, enabled: false },
        rest: { ...prefs.rest, enabled: false },
        labRetest: { ...prefs.labRetest, enabled: false },
      });
      const saved = saveStudioReminderPrefsChecked(clean);
      if (!saved) {
        // Хранилище не приняло префы: не врём переключателями и не снимаем будильники,
        // которые остались бы включёнными в профиле.
        setStatus({
          tone: 'danger',
          text: 'Не удалось сохранить настройки напоминаний — проверьте память устройства или приватный режим',
        });
        return;
      }
      setPrefs(clean);
      const res = await cancelStudioReminders();
      if (res.cancelled > 0) {
        setStatus({ tone: 'neutral', text: `Все напоминания отключены · отменено: ${res.cancelled}` });
      } else {
        setStatus({ tone: 'neutral', text: 'Все напоминания отключены' });
      }
    } catch {
      setStatus({ tone: 'danger', text: 'Не удалось отключить напоминания' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Worksheet
      label="Напоминания студий"
      desc="Недельный чек-ин, тренировка/отдых и пересдача анализов — с учётом тихих часов; локальные уведомления работают в APK/desktop"
    >
      <div className="tstudio-rem" data-testid="studio-reminders">
        {/* Недельный чек-ин */}
        <div className="tstudio-rem-group">
          <div className="tstudio-rem-head">
            <div className="tstudio-rem-title">Недельный чек-ин</div>
            <ToggleButton
              label="Недельный чек-ин"
              on={prefs.weeklyCheckin.enabled}
              onToggle={() => patchWeekly({ enabled: !prefs.weeklyCheckin.enabled })}
            />
          </div>
          <Field label="День недели">
            <DayChips
              ariaLabel="День недели чек-ина"
              selected={[prefs.weeklyCheckin.weekday]}
              onPick={(day) => patchWeekly({ weekday: day })}
            />
          </Field>
          <Field label="Время" htmlFor={`${uid}-wc-time`}>
            <input
              id={`${uid}-wc-time`}
              type="time"
              className="tstudio-input tstudio-rem-time"
              aria-label="Время чек-ина"
              value={prefs.weeklyCheckin.time}
              onChange={(e) => patchWeekly({ time: e.target.value })}
            />
          </Field>
        </div>

        {/* Тренировка */}
        <div className="tstudio-rem-group">
          <div className="tstudio-rem-head">
            <div className="tstudio-rem-title">Тренировка</div>
            <ToggleButton
              label="Тренировка"
              on={prefs.training.enabled}
              onToggle={() => patchTraining({ enabled: !prefs.training.enabled })}
            />
          </div>
          <Field label="Дни тренировок">
            <DayChips ariaLabel="Дни тренировок" selected={prefs.training.days} onPick={toggleTrainingDay} />
          </Field>
          {prefs.training.days.length === 0 && programDays.length > 0 ? (
            <div className="tstudio-rem-hint">
              <span>В программе: {programDays.map((d) => STUDIO_WEEKDAY_LABELS_RU[d]).join(', ')}</span>
              <button
                type="button"
                className="tstudio-btn"
                data-kind="ghost"
                onClick={() => patchTraining({ days: [...programDays] })}
              >
                Взять дни из плана
              </button>
            </div>
          ) : null}
          <Field label="Время" htmlFor={`${uid}-tr-time`}>
            <input
              id={`${uid}-tr-time`}
              type="time"
              className="tstudio-input tstudio-rem-time"
              aria-label="Время тренировки"
              value={prefs.training.time}
              onChange={(e) => patchTraining({ time: e.target.value })}
            />
          </Field>
        </div>

        {/* Отдых */}
        <div className="tstudio-rem-group">
          <div className="tstudio-rem-head">
            <div className="tstudio-rem-title">Отдых и восстановление</div>
            <ToggleButton
              label="Отдых"
              on={prefs.rest.enabled}
              onToggle={() => patchRest({ enabled: !prefs.rest.enabled })}
            />
          </div>
          <Field label="Время" htmlFor={`${uid}-rest-time`} hint="Напоминания в дни без тренировки">
            <input
              id={`${uid}-rest-time`}
              type="time"
              className="tstudio-input tstudio-rem-time"
              aria-label="Время отдыха"
              value={prefs.rest.time}
              onChange={(e) => patchRest({ time: e.target.value })}
            />
          </Field>
        </div>

        {/* Пересдача анализов */}
        <div className="tstudio-rem-group">
          <div className="tstudio-rem-head">
            <div className="tstudio-rem-title">Пересдача анализов</div>
            <ToggleButton
              label="Пересдача анализов"
              on={prefs.labRetest.enabled}
              onToggle={() => patchLab({ enabled: !prefs.labRetest.enabled })}
            />
          </div>
          <div className="tstudio-rem-row">
            <Field label="Дата" htmlFor={`${uid}-lab-date`}>
              <input
                id={`${uid}-lab-date`}
                type="date"
                className="tstudio-input"
                aria-label="Дата пересдачи анализов"
                value={prefs.labRetest.date}
                onChange={(e) => patchLab({ date: e.target.value })}
              />
            </Field>
            <Field label="Время" htmlFor={`${uid}-lab-time`}>
              <input
                id={`${uid}-lab-time`}
                type="time"
                className="tstudio-input tstudio-rem-time"
                aria-label="Время пересдачи анализов"
                value={prefs.labRetest.time}
                onChange={(e) => patchLab({ time: e.target.value })}
              />
            </Field>
            <Field label="Что пересдать" htmlFor={`${uid}-lab-label`}>
              <input
                id={`${uid}-lab-label`}
                type="text"
                className="tstudio-input"
                aria-label="Что пересдать"
                placeholder="Например: ферритин, витамин D"
                maxLength={STUDIO_LAB_RETEST_LABEL_MAX}
                value={prefs.labRetest.label}
                onChange={(e) => patchLab({ label: e.target.value })}
              />
            </Field>
          </div>
        </div>

        {/* Тихие часы */}
        <div className="tstudio-rem-group">
          <div className="tstudio-rem-head">
            <div className="tstudio-rem-title">Тихие часы</div>
            <ToggleButton
              label="Тихие часы"
              on={prefs.quietAware}
              onToggle={() => setPrefs((prev) => ({ ...prev, quietAware: !prev.quietAware }))}
            />
          </div>
          <p className="tstudio-rem-quiet">{quietLine}</p>
        </div>

        <ActionRow align="between">
          <button
            type="button"
            className="tstudio-btn"
            data-kind="primary"
            disabled={busy}
            onClick={() => void apply()}
          >
            Применить и запланировать
          </button>
          <button type="button" className="tstudio-btn" disabled={busy} onClick={() => void disableAll()}>
            Отключить все
          </button>
        </ActionRow>

        <div className="tstudio-rem-status" role="status" aria-live="polite">
          {status ? <Note tone={status.tone}>{status.text}</Note> : null}
        </div>
      </div>
    </Worksheet>
  );
};

export default StudioRemindersCard;
