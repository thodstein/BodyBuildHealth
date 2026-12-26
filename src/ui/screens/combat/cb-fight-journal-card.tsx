/**
 * cb-fight-journal-card.tsx — C-P2-6: журнал боёв, напоминания и синхронизация
 * с годовым планом.
 *
 * Тонкая презентационная оболочка над `combat-fight-journal`: движок хранит
 * записи, считает напоминания и сливает бои в год (ручные соревнования не
 * трогает). Здесь только форма, список и честные сообщения. Никаких нативных
 * контролов, подтверждений и выдуманных чисел.
 */
import React, { useMemo, useState } from 'react';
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
import { localIsoDate } from '../../../core/local-date';
import { SectionCard, Highlight, BTN_SMALL, INPUT, TEXT_3 } from './CombatUI';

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
const reminderWindows: ReadonlyArray<{ days: number; label: string }> = [
  { days: 7, label: 'За 7 дн.' },
  { days: 3, label: 'За 3 дн.' },
  { days: 1, label: 'За 1 дн.' },
  { days: 0, label: 'В день' },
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

  const reminders = useMemo(() => upcomingCombatReminders(plan, fights, localIsoDate()), [plan, fights]);
  const plannedReminders = useMemo(
    () => planCombatReminders(plan, fights, { todayIso: localIsoDate(), settings: reminderSettings }),
    [plan, fights, reminderSettings],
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
      setMsg('⚠ ' + COMBAT_FIGHT_VALIDATION_ERROR);
      return;
    }
    if (!n) {
      setMsg('⚠ Укажите дату и название боя — ' + COMBAT_FIGHT_VALIDATION_ERROR);
      return;
    }
    const wRaw = weightKg.trim().replace(',', '.');
    let weight: number | undefined;
    if (wRaw) {
      const w = Number(wRaw);
      if (!Number.isFinite(w) || w <= 0 || w > 500) {
        setMsg('⚠ Вес должен быть числом 1–500 кг');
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
      setMsg('⚠ ' + added.error);
      return;
    }
    setFights(loadCombatFights());
    setName('');
    setResult('');
    setWeightKg('');
    setNotes('');
    setMsg('✅ Бой добавлен в журнал');
  };

  const onRemove = (id: string) => {
    const ok = removeCombatFight(id);
    setFights(loadCombatFights());
    setMsg(ok ? 'Запись удалена' : '⚠ Не удалось удалить запись');
  };

  const applyReminderSettings = (next: CombatReminderSettings) => {
    setReminderSettings(next);
    if (!saveCombatReminderSettings(next)) {
      setReminderStatus('⚠ Не удалось сохранить настройки напоминаний (хранилище недоступно)');
      return;
    }
    setReminderStatus(
      reminderSchedule ? 'Настройки изменены — нажмите «Обновить», чтобы пересобрать расписание' : null,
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
      });
      setReminderSchedule(loadCombatReminderSchedule());
      const warn = res.status === 'error' || res.status === 'denied' || res.status === 'unsupported';
      setReminderStatus((res.status === 'scheduled' ? '✅ ' : warn ? '⚠ ' : '') + res.note);
    } catch {
      setReminderStatus('⚠ Не удалось пересобрать расписание напоминаний');
    } finally {
      setReminderBusy(false);
    }
  };

  const onDownloadRemindersIcs = async () => {
    if (reminderBusy) return;
    const todayIso = localIsoDate();
    const list = planCombatReminders(plan, fights, { todayIso, settings: reminderSettings });
    if (list.length === 0) {
      setReminderStatus('Нет будущих напоминаний для .ics');
      return;
    }
    setReminderBusy(true);
    try {
      const filename = combatRemindersIcsFilename(todayIso);
      const outcome = await saveTextFileApk(filename, buildCombatRemindersIcs(list, { todayIso }), 'text/calendar');
      if (outcome === 'failed') {
        setReminderStatus(`⚠ .ics не сохранён — ${shareOutcomeLabel(outcome)}`);
      } else {
        setReminderStatus(`📅 .ics сохранён: ${filename} (напоминаний: ${list.length})`);
      }
    } catch {
      setReminderStatus('⚠ Не удалось сохранить .ics');
    } finally {
      setReminderBusy(false);
    }
  };

  const onSync = () => {
    if (fights.length === 0) {
      setMsg('Журнал пуст — синхронизировать нечего');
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
        setMsg('⚠ Не удалось сохранить бои в годовой план — проверьте хранилище');
        return;
      }
      setMsg('Бои добавлены в годовой план (ручные соревнования сохранены)');
      onSynced?.();
    } catch {
      setMsg('⚠ Не удалось синхронизировать с годовым планом');
    }
  };

  return (
    <SectionCard
      icon="🥊"
      title="Журнал боёв и напоминания"
      subtitle="ближайшие бои/тест/тапер и синхронизация с годовым планом"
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
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>Ближайшие события</div>
          {reminders.length === 0 ? (
            <div style={{ fontSize: 11, color: TEXT_3 }}>Ближайших событий нет</div>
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
                    {r.daysLeft === 0 ? 'сегодня' : `через ${r.daysLeft} дн.`}
                  </span>
                )}
              </div>
            ))
          )}
        </div>

        <div data-cb="fight-reminder-settings" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
            Напоминания и календарь
          </div>
          <div role="group" aria-label="Окно напоминаний" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
                  {w.label}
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
              Выкл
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
              {reminderSchedule && reminderSchedule.reminders.length > 0 ? 'Обновить' : 'Запланировать напоминания'}
            </button>
            <button
              type="button"
              data-cb="fight-reminder-ics"
              onClick={onDownloadRemindersIcs}
              disabled={reminderBusy || plannedReminders.length === 0}
              style={{ ...actionStyle, opacity: reminderBusy || plannedReminders.length === 0 ? 0.6 : 1 }}
            >
              Скачать напоминания .ics
            </button>
          </div>
          <div data-cb="fight-reminder-hint" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
            {reminderSettings.enabled && reminderSettings.leadDays.length > 0
              ? `Активные окна: ${reminderSettings.leadDays
                  .map((d) => (d === 0 ? 'в день события' : `за ${d} дн.`))
                  .join(', ')}.`
              : 'Напоминания выключены.'}{' '}
            Будущих напоминаний: {plannedReminders.length}. В APK — локальные уведомления (нужно разрешение); в вебе —
            только расписание и .ics.
          </div>
          {reminderSchedule && (
            <div data-cb="fight-reminder-saved" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
              Сохранённое расписание: {reminderSchedule.reminders.length} напоминаний (от {reminderSchedule.todayIso})
            </div>
          )}
          {plannedReminders.length > 0 && (
            <div data-cb="fight-reminder-next" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
              Ближайшее: {plannedReminders[0].date} · {plannedReminders[0].title}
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
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>Журнал боёв</div>
          {sorted.length === 0 ? (
            <div style={{ fontSize: 11, color: TEXT_3 }}>Записей пока нет — добавьте бой ниже</div>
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
                      Результат: {f.result}
                    </span>
                  )}
                  {f.weightKg != null && (
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text, #f8fafc)', opacity: 0.85 }}>
                      {f.weightKg} кг
                    </span>
                  )}
                  <button
                    type="button"
                    data-cb="fight-journal-remove"
                    aria-label={`Удалить бой ${f.name}`}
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
                    ✕ Удалить
                  </button>
                </div>
                {f.notes && <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>{f.notes}</div>}
              </div>
            ))
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>Добавить бой</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))', gap: 6 }}>
            <input
              aria-label="Дата боя"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={fieldStyle}
            />
            <input
              aria-label="Название боя"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Название боя"
              style={fieldStyle}
            />
            <input
              aria-label="Результат"
              type="text"
              value={result}
              onChange={(e) => setResult(e.target.value)}
              placeholder="Результат"
              style={fieldStyle}
            />
            <input
              aria-label="Вес, кг"
              type="number"
              inputMode="decimal"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="Вес, кг"
              style={fieldStyle}
            />
            <input
              aria-label="Заметки"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Заметки"
              style={fieldStyle}
            />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" data-cb="fight-journal-add" onClick={onAdd} style={actionStyle}>
              Добавить бой
            </button>
            <button type="button" data-cb="fight-journal-sync" onClick={onSync} style={actionStyle}>
              Синхронизировать с годом
            </button>
          </div>
          <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
            Синхронизация добавляет бои в годовой план как второстепенные соревнования; ручные соревнования сохраняются.
          </div>
        </div>
      </div>
    </SectionCard>
  );
};
