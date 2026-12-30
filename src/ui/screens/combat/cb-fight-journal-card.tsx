/**
 * cb-fight-journal-card.tsx — C-P2-6: журнал боёв, напоминания и синхронизация
 * с годовым планом.
 *
 * Тонкая презентационная оболочка над `combat-fight-journal`: движок хранит
 * записи, считает напоминания и сливает бои в год (ручные соревнования не
 * трогает). Здесь только форма, список и честные сообщения. Никаких нативных
 * контролов, подтверждений и выдуманных чисел.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import {
  COMBAT_FIGHT_VALIDATION_ERROR,
  addCombatFightDetailed,
  loadCombatFights,
  removeCombatFight,
  syncCombatFightsToAnnual,
  upcomingCombatReminders,
} from '../../../engines/combat/combat-fight-journal';
import { loadAnnualCB, saveAnnualCB } from '../../../engines/combat/combat-annual';
import {
  buildCombatRemindersIcs,
  combatRemindersIcsFilename,
  loadCombatReminderSchedule,
  loadCombatReminderSettings,
  planCombatReminders,
  saveCombatReminderSettings,
  syncCombatReminders,
  type CombatReminderSchedule,
  type CombatReminderSettings,
} from '../../../engines/combat/combat-reminders';
import { saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { isDesktopApp } from '../../../core/app-platform';
import { localIsoDate } from '../../../core/local-date';
import { SectionCard, Highlight, BTN_SMALL, INPUT, TEXT_3 } from './CombatUI';
import { useCombatI18n } from './combat-i18n';

const fieldStyle: React.CSSProperties = {
  ...INPUT,
  fontSize: 16,
  minHeight: 44,
  padding: '8px 10px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
};
const actionStyle: React.CSSProperties = {
  ...BTN_SMALL,
  minHeight: 44,
};
const reminderWindows: ReadonlyArray<{ days: number; ru: string; en: string }> = [
  { days: 7, ru: 'За 7 дн.', en: '7 days before' },
  { days: 3, ru: 'За 3 дн.', en: '3 days before' },
  { days: 1, ru: 'За 1 дн.', en: '1 day before' },
  { days: 0, ru: 'В день', en: 'On the day' },
];
const chipStyle = (active: boolean): React.CSSProperties => ({
  ...actionStyle,
  minHeight: 44,
  minWidth: 44,
  padding: '8px 12px',
  fontSize: 12,
  background: active ? 'rgba(167,139,250,0.22)' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
  border: active ? '1px solid rgba(167,139,250,0.5)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: 'var(--text, #f8fafc)',
});

export const CbFightJournalCard: React.FC<{ plan: CombatPlan; onSynced?: () => void }> = ({ plan, onSynced }) => {
  const { L, locale } = useCombatI18n();
  const desktop = isDesktopApp();
  const [fights, setFights] = useState(() => loadCombatFights());
  const [msg, setMsg] = useState<string | null>(null);
  const [date, setDate] = useState(() => localIsoDate());
  const [name, setName] = useState('');
  const [result, setResult] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [notes, setNotes] = useState('');
  const [reminderSettings, setReminderSettings] = useState<CombatReminderSettings>(() => loadCombatReminderSettings());
  const [reminderSchedule, setReminderSchedule] = useState<CombatReminderSchedule | null>(() =>
    loadCombatReminderSchedule(),
  );
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [reminderBusy, setReminderBusy] = useState(false);
  // Тик раз в минуту: превью и .ics отсекают прошедшие сегодняшние слоты, поэтому
  // план пересчитывается по актуальному now, а не остаётся замороженным с монтажа.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const reminders = useMemo(() => upcomingCombatReminders(plan, fights, localIsoDate()), [plan, fights]);
  const plannedReminders = useMemo(
    () => planCombatReminders(plan, fights, { todayIso: localIsoDate(), settings: reminderSettings, now: nowTick }),
    [plan, fights, reminderSettings, nowTick],
  );
  const sorted = useMemo(
    () =>
      [...fights].sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.name < b.name ? 1 : a.name > b.name ? -1 : 0;
      }),
    [fights],
  );

  const onAdd = () => {
    const d = date.trim();
    const n = name.trim();
    if (!d) {
      setMsg('⚠ ' + L(COMBAT_FIGHT_VALIDATION_ERROR, 'check the date (YYYY-MM-DD) and name'));
      return;
    }
    if (!n) {
      setMsg(
        '⚠ ' +
          L(
            `Укажите дату и название боя — ${COMBAT_FIGHT_VALIDATION_ERROR}`,
            'Specify the fight date and name — check the date (YYYY-MM-DD) and name',
          ),
      );
      return;
    }
    const wRaw = weightKg.trim().replace(',', '.');
    let weight: number | undefined;
    if (wRaw) {
      const w = Number(wRaw);
      if (!Number.isFinite(w) || w <= 0 || w > 500) {
        setMsg(L('⚠ Вес должен быть числом 1–500 кг', '⚠ Weight must be a number from 1 to 500 kg'));
        return;
      }
      weight = w;
    }
    const added = addCombatFightDetailed({
      date: d,
      name: n,
      discipline: plan.discipline,
      result: result.trim() || undefined,
      weightKg: weight,
      notes: notes.trim() || undefined,
    });
    if (!added.ok) {
      setMsg(
        '⚠ ' +
          (added.error === COMBAT_FIGHT_VALIDATION_ERROR
            ? L(COMBAT_FIGHT_VALIDATION_ERROR, 'check the date (YYYY-MM-DD) and name')
            : L(added.error, 'failed to save the journal (storage unavailable/full)')),
      );
      return;
    }
    setFights(loadCombatFights());
    setName('');
    setResult('');
    setWeightKg('');
    setNotes('');
    setMsg(L('✅ Бой добавлен в журнал', '✅ Fight added to the journal'));
  };

  const onRemove = (id: string) => {
    const ok = removeCombatFight(id);
    setFights(loadCombatFights());
    setMsg(ok ? L('Запись удалена', 'Entry deleted') : L('⚠ Не удалось удалить запись', '⚠ Failed to delete entry'));
  };

  const applyReminderSettings = (next: CombatReminderSettings) => {
    setReminderSettings(next);
    if (!saveCombatReminderSettings(next)) {
      setReminderStatus(
        L(
          '⚠ Не удалось сохранить настройки напоминаний (хранилище недоступно)',
          '⚠ Failed to save reminder settings (storage unavailable)',
        ),
      );
      return;
    }
    setReminderStatus(
      reminderSchedule
        ? L(
            'Настройки изменены — нажмите «Обновить», чтобы пересобрать расписание',
            'Settings changed — press “Update” to rebuild the schedule',
          )
        : null,
    );
  };

  const onToggleReminderWindow = (days: number) => {
    const leadDays = !reminderSettings.enabled
      ? [days]
      : reminderSettings.leadDays.includes(days)
        ? reminderSettings.leadDays.filter((d) => d !== days)
        : [...reminderSettings.leadDays, days];
    leadDays.sort((a, b) => b - a);
    applyReminderSettings({ enabled: leadDays.length > 0, leadDays, hour: reminderSettings.hour });
  };

  const onDisableReminderWindows = () => {
    applyReminderSettings({ enabled: false, leadDays: [], hour: reminderSettings.hour });
  };

  const onScheduleReminders = async () => {
    if (reminderBusy) return;
    setReminderBusy(true);
    try {
      const res = await syncCombatReminders({
        plan,
        fights,
        todayIso: localIsoDate(),
        settings: reminderSettings,
        now: Date.now(),
      });
      setReminderSchedule(loadCombatReminderSchedule());
      const warn =
        res.status === 'error' ||
        res.status === 'denied' ||
        res.status === 'unsupported' ||
        res.status === 'master-off';
      setReminderStatus((res.status === 'scheduled' ? '✅ ' : warn ? '⚠ ' : '') + res.note);
    } catch {
      setReminderStatus(
        L('⚠ Не удалось пересобрать расписание напоминаний', '⚠ Failed to rebuild the reminder schedule'),
      );
    } finally {
      setReminderBusy(false);
    }
  };

  const onDownloadRemindersIcs = async () => {
    if (reminderBusy) return;
    const todayIso = localIsoDate();
    const list = planCombatReminders(plan, fights, {
      todayIso,
      settings: reminderSettings,
      now: Date.now(),
    });
    if (list.length === 0) {
      setReminderStatus(L('Нет будущих напоминаний для .ics', 'No upcoming reminders for .ics'));
      return;
    }
    setReminderBusy(true);
    try {
      const filename = combatRemindersIcsFilename(todayIso);
      const outcome = await saveTextFileApk(filename, buildCombatRemindersIcs(list, { todayIso }), 'text/calendar');
      if (outcome === 'failed') {
        setReminderStatus(
          L(
            `⚠ .ics не сохранён — ${shareOutcomeLabel(outcome, locale)}`,
            `⚠ .ics not saved — ${shareOutcomeLabel(outcome, locale)}`,
          ),
        );
      } else {
        setReminderStatus(
          L(
            `📅 .ics сохранён: ${filename} (напоминаний: ${list.length})`,
            `📅 .ics saved: ${filename} (reminders: ${list.length})`,
          ),
        );
      }
    } catch {
      setReminderStatus(L('⚠ Не удалось сохранить .ics', '⚠ Failed to save .ics'));
    } finally {
      setReminderBusy(false);
    }
  };

  const onSync = () => {
    if (fights.length === 0) {
      setMsg(L('Журнал пуст — синхронизировать нечего', 'The journal is empty — nothing to sync'));
      return;
    }
    try {
      const merged = syncCombatFightsToAnnual(loadAnnualCB(), fights, plan.discipline);
      saveAnnualCB(merged);
      // saveAnnualCB глотает ошибку квоты — проверяем фактическую запись.
      const persisted = loadAnnualCB();
      const comps = Array.isArray(persisted?.competitions) ? persisted!.competitions : [];
      const ids = new Set(comps.map((c) => String(c?.id)));
      const saved =
        !!persisted &&
        fights.every((f) => ids.has(`fight_${f.id}`)) &&
        JSON.stringify(persisted) === JSON.stringify(merged);
      if (!saved) {
        setMsg(
          L(
            '⚠ Не удалось сохранить бои в годовой план — проверьте хранилище',
            '⚠ Failed to save fights to the annual plan — check storage',
          ),
        );
        return;
      }
      setMsg(
        L(
          'Бои добавлены в годовой план (ручные соревнования сохранены)',
          'Fights added to the annual plan (manual competitions preserved)',
        ),
      );
      onSynced?.();
    } catch {
      setMsg(L('⚠ Не удалось синхронизировать с годовым планом', '⚠ Failed to sync with the annual plan'));
    }
  };

  return (
    <SectionCard
      icon="🥊"
      title={L('Журнал боёв и напоминания', 'Fight journal & reminders')}
      subtitle={L(
        'ближайшие бои/тест/тапер и синхронизация с годовым планом',
        'upcoming fights/test/taper and sync with the annual plan',
      )}
    >
      <div data-cb="fight-journal" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {msg && (
          <div
            data-cb="fight-journal-msg"
            role="status"
            aria-live="polite"
            style={{
              fontSize: 11,
              color: 'var(--text, #f8fafc)',
              background: 'rgba(167,139,250,0.14)',
              padding: '6px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '0.5px solid rgba(167,139,250,0.24)',
              lineHeight: 1.4,
            }}
          >
            {msg}
          </div>
        )}

        <div data-cb="fight-journal-reminders" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
            {L('Ближайшие события', 'Upcoming events')}
          </div>
          {reminders.length === 0 ? (
            <div style={{ fontSize: 11, color: TEXT_3 }}>{L('Ближайших событий нет', 'No upcoming events')}</div>
          ) : (
            reminders.map((r) => (
              <div
                key={r.id}
                data-cb="fight-reminder"
                data-kind={r.kind}
                style={{
                  display: 'flex',
                  gap: 8,
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  fontSize: 11,
                  color: 'var(--text, #f8fafc)',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  padding: '6px 10px',
                  lineHeight: 1.4,
                }}
              >
                <span>{r.text}</span>
                {r.daysLeft != null && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: 'var(--accent-purple, #a78bfa)',
                    }}
                  >
                    {r.daysLeft === 0 ? L('сегодня', 'today') : L(`через ${r.daysLeft} дн.`, `in ${r.daysLeft} days`)}
                  </span>
                )}
              </div>
            ))
          )}
        </div>

        <div data-cb="fight-reminder-settings" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
            {L('Напоминания и календарь', 'Reminders & calendar')}
          </div>
          <div
            role="group"
            aria-label={L('Окно напоминаний', 'Reminder window')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {reminderWindows.map((w) => {
              const active = reminderSettings.enabled && reminderSettings.leadDays.includes(w.days);
              return (
                <button
                  key={w.days}
                  type="button"
                  data-cb="fight-reminder-window"
                  data-window={String(w.days)}
                  aria-pressed={active}
                  onClick={() => onToggleReminderWindow(w.days)}
                  style={chipStyle(active)}
                >
                  {L(w.ru, w.en)}
                </button>
              );
            })}
            <button
              type="button"
              data-cb="fight-reminder-off"
              data-window="off"
              aria-pressed={!reminderSettings.enabled}
              onClick={onDisableReminderWindows}
              style={chipStyle(!reminderSettings.enabled)}
            >
              {L('Выкл', 'Off')}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-cb="fight-reminder-schedule"
              onClick={onScheduleReminders}
              disabled={reminderBusy}
              style={{ ...actionStyle, opacity: reminderBusy ? 0.6 : 1 }}
            >
              {reminderSchedule && reminderSchedule.reminders.length > 0
                ? L('Обновить', 'Update')
                : L('Запланировать напоминания', 'Schedule reminders')}
            </button>
            <button
              type="button"
              data-cb="fight-reminder-ics"
              onClick={onDownloadRemindersIcs}
              disabled={reminderBusy || plannedReminders.length === 0}
              style={{ ...actionStyle, opacity: reminderBusy || plannedReminders.length === 0 ? 0.6 : 1 }}
            >
              {L('Скачать напоминания .ics', 'Download reminders .ics')}
            </button>
          </div>
          <div data-cb="fight-reminder-hint" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
            {reminderSettings.enabled && reminderSettings.leadDays.length > 0
              ? L(
                  `Активные окна: ${reminderSettings.leadDays
                    .map((d) => (d === 0 ? 'в день события' : `за ${d} дн.`))
                    .join(', ')}.`,
                  `Active windows: ${reminderSettings.leadDays
                    .map((d) => (d === 0 ? 'on the event day' : `${d} days before`))
                    .join(', ')}.`,
                )
              : L('Напоминания выключены.', 'Reminders are off.')}{' '}
            {desktop
              ? L(
                  `Будущих напоминаний: ${plannedReminders.length}. На Windows — локальные уведомления через планировщик Windows (приходят в фоне, в т.ч. при закрытом приложении).`,
                  `Upcoming reminders: ${plannedReminders.length}. On Windows — local notifications via the Windows Task Scheduler (in the background, also when the app is closed).`,
                )
              : L(
                  `Будущих напоминаний: ${plannedReminders.length}. В APK — локальные уведомления (нужно разрешение); в вебе — только расписание и .ics.`,
                  `Upcoming reminders: ${plannedReminders.length}. In APK — local notifications (permission required); on the web — schedule and .ics only.`,
                )}
          </div>
          {reminderSchedule && (
            <div data-cb="fight-reminder-saved" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
              {L(
                `Сохранённое расписание: ${reminderSchedule.reminders.length} напоминаний (от ${reminderSchedule.todayIso})`,
                `Saved schedule: ${reminderSchedule.reminders.length} ${
                  reminderSchedule.reminders.length === 1 ? 'reminder' : 'reminders'
                } (from ${reminderSchedule.todayIso})`,
              )}
            </div>
          )}
          {plannedReminders.length > 0 && (
            <div data-cb="fight-reminder-next" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
              {L(
                `Ближайшее: ${plannedReminders[0].date} · ${plannedReminders[0].title}`,
                `Next: ${plannedReminders[0].date} · ${plannedReminders[0].title}`,
              )}
            </div>
          )}
          {reminderStatus && (
            <div
              data-cb="fight-reminder-status"
              role="status"
              aria-live="polite"
              style={{
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
                background: 'rgba(167,139,250,0.14)',
                padding: '6px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '0.5px solid rgba(167,139,250,0.24)',
                lineHeight: 1.4,
              }}
            >
              {reminderStatus}
            </div>
          )}
        </div>

        <div data-cb="fight-journal-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
            {L('Журнал боёв', 'Fight journal')}
          </div>
          {sorted.length === 0 ? (
            <div style={{ fontSize: 11, color: TEXT_3 }}>
              {L('Записей пока нет — добавьте бой ниже', 'No entries yet — add a fight below')}
            </div>
          ) : (
            sorted.map((f) => (
              <div
                key={f.id}
                data-cb="fight-entry"
                data-id={f.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  padding: '8px 10px',
                }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Highlight color="var(--accent-purple, #a78bfa)">{f.date}</Highlight>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{f.name}</span>
                  {f.result && (
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text, #f8fafc)', opacity: 0.85 }}>
                      {L('Результат', 'Result')}: {f.result}
                    </span>
                  )}
                  {f.weightKg != null && (
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text, #f8fafc)', opacity: 0.85 }}>
                      {f.weightKg} {L('кг', 'kg')}
                    </span>
                  )}
                  <button
                    type="button"
                    data-cb="fight-journal-remove"
                    aria-label={L(`Удалить бой ${f.name}`, `Delete fight ${f.name}`)}
                    onClick={() => onRemove(f.id)}
                    style={{
                      ...actionStyle,
                      minHeight: 44,
                      marginLeft: 'auto',
                      fontSize: 12,
                      padding: '8px 10px',
                      background: 'rgba(239,68,68,0.10)',
                      border: '0.5px solid rgba(239,68,68,0.24)',
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    {L('✕ Удалить', '✕ Delete')}
                  </button>
                </div>
                {f.notes && <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>{f.notes}</div>}
              </div>
            ))
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
            {L('Добавить бой', 'Add fight')}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))', gap: 6 }}>
            <input
              aria-label={L('Дата боя', 'Fight date')}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={fieldStyle}
            />
            <input
              aria-label={L('Название боя', 'Fight name')}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={L('Название боя', 'Fight name')}
              style={fieldStyle}
            />
            <input
              aria-label={L('Результат', 'Result')}
              type="text"
              value={result}
              onChange={(e) => setResult(e.target.value)}
              placeholder={L('Результат', 'Result')}
              style={fieldStyle}
            />
            <input
              aria-label={L('Вес, кг', 'Weight, kg')}
              type="number"
              inputMode="decimal"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder={L('Вес, кг', 'Weight, kg')}
              style={fieldStyle}
            />
            <input
              aria-label={L('Заметки', 'Notes')}
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={L('Заметки', 'Notes')}
              style={fieldStyle}
            />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" data-cb="fight-journal-add" onClick={onAdd} style={actionStyle}>
              {L('Добавить бой', 'Add fight')}
            </button>
            <button type="button" data-cb="fight-journal-sync" onClick={onSync} style={actionStyle}>
              {L('Синхронизировать с годом', 'Sync with annual plan')}
            </button>
          </div>
          <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
            {L(
              'Синхронизация добавляет бои в годовой план как второстепенные соревнования; ручные соревнования сохраняются.',
              'Sync adds fights to the annual plan as secondary competitions; manual competitions are preserved.',
            )}
          </div>
        </div>
      </div>
    </SectionCard>
  );
};
