/**
 * WidgetsSetupCard.tsx — виджеты APK на рабочий стол. ТОЛЬКО native.
 * Telegram/web этот компонент не импортируют.
 */

import React, { useEffect, useState } from 'react';
import { NativeIcon, type NativeIconName } from './NativeIcons';
import {
  requestPinWidget,
  setWidgetOpacity,
  widgetOpacity,
  WIDGET_OPACITIES,
  type WidgetKind,
} from '../../core/widget-bridge';
import { getLocale } from '../../data/interactions-labels';
import { getProfileUnits } from '../../core/profile-units';
import { syncAllWidgets } from './widget-sync';
import {
  WidgetStudioPreview,
  buildWidgetPreviewContent,
  collectWidgetPreviewData,
  emptyWidgetPreviewData,
  type WidgetPreviewData,
} from './WidgetStudioPreview';

const WIDGETS_RU: { kind: WidgetKind; icon: NativeIconName; name: string; desc: string }[] = [
  {
    kind: 'workout',
    icon: 'dumbbell',
    name: 'Проведение',
    desc: 'Тренировка прямо в виджете: упражнения дня, ввод подхода (вес/повторы/RIR) без открытия приложения, настраиваемый таймер',
  },
  { kind: 'training', icon: 'dumbbell', name: 'Тренировка', desc: 'Последняя сессия и переход в план в один тап' },
  {
    kind: 'timer',
    icon: 'clock',
    name: 'Таймер отдыха',
    desc: 'Пресеты 0:30–3:00, старт/пауза без открытия приложения',
  },
  { kind: 'compliance', icon: 'chart', name: 'Комплаенс', desc: 'Процент выполнения плана за неделю' },
  {
    kind: 'summary',
    icon: 'chart',
    name: 'Итоги',
    desc: 'Неделя и период: 7 дней, тренировки, тоннаж/подходы, серия и PR; метрика и период настраиваются',
  },
  {
    kind: 'streak',
    icon: 'chart',
    name: 'Серия',
    desc: 'Серия недель с целью, прогресс недели и дни отдыха',
  },
  {
    kind: 'record',
    icon: 'dumbbell',
    name: 'Рекорд',
    desc: 'Выбранное упражнение: лучший e1RM, лучший и последний подход, дельта за 4 недели',
  },
  {
    kind: 'nutrition',
    icon: 'bowl',
    name: 'Питание',
    desc: 'Адаптивный 4×1 / 2×2 / 4×2 / 3×5: КБЖУ, чипы «как обычно», вода, отмена и ＋ Еда без открытия приложения',
  },
  {
    kind: 'nutrition_panel',
    icon: 'chart',
    name: 'Аналитика питания',
    desc: 'Две половины: в каждой своя метрика (ккал / Б / Ж / У / вода) и свой период',
  },
  { kind: 'water', icon: 'droplet', name: 'Вода', desc: 'Прогресс воды дня и +250 мл в один тап' },
  {
    kind: 'calendar',
    icon: 'clock',
    name: 'Календарь',
    desc: 'День / неделя / месяц и новая задача прямо с рабочего стола',
  },
  {
    kind: 'notes',
    icon: 'notebook',
    name: 'Заметки',
    desc: 'Закреплённые и свежие заметки; новая заметка — без открытия приложения',
  },
];

const WIDGETS_EN: { kind: WidgetKind; icon: NativeIconName; name: string; desc: string }[] = [
  {
    kind: 'workout',
    icon: 'dumbbell',
    name: 'Workout run',
    desc: 'Workout right in the widget: exercises, inline set entry (weight/reps/RIR) without opening the app, configurable timer',
  },
  { kind: 'training', icon: 'dumbbell', name: 'Workout', desc: 'Last session and one-tap jump to the plan' },
  { kind: 'timer', icon: 'clock', name: 'Rest timer', desc: 'Presets 0:30–3:00, start/pause without opening the app' },
  { kind: 'compliance', icon: 'chart', name: 'Compliance', desc: 'Weekly plan completion percent' },
  {
    kind: 'summary',
    icon: 'chart',
    name: 'Totals',
    desc: 'Week and period: 7 days, workouts, volume/sets, streak and PR; metric and period are configurable',
  },
  { kind: 'streak', icon: 'chart', name: 'Streak', desc: 'Weekly goal streak, week progress and rest days' },
  {
    kind: 'record',
    icon: 'dumbbell',
    name: 'Record',
    desc: 'Chosen exercise: best e1RM, best and latest set, 4-week delta',
  },
  {
    kind: 'nutrition',
    icon: 'bowl',
    name: 'Nutrition',
    desc: 'Adaptive 4×1 / 2×2 / 4×2 / 3×5: macros, usual-meal chips, water, undo and + Food without opening the app',
  },
  {
    kind: 'nutrition_panel',
    icon: 'chart',
    name: 'Nutrition analytics',
    desc: 'Two halves: each with its own metric (kcal / P / F / C / water) and period',
  },
  { kind: 'water', icon: 'droplet', name: 'Water', desc: 'Daily water progress and +250 ml in one tap' },
  {
    kind: 'calendar',
    icon: 'clock',
    name: 'Calendar',
    desc: 'Day / week / month and a new task right from the home screen',
  },
  {
    kind: 'notes',
    icon: 'notebook',
    name: 'Notes',
    desc: 'Pinned and recent notes; add a note without opening the app',
  },
];

const PIN_REASON_RU: Record<string, string> = {
  'not-native': 'Доступно только в APK-версии',
  'not-supported': 'Лаунчер не поддерживает закрепление — добавьте вручную (инструкция ниже)',
  'api<26': 'Нужен Android 8.0+ — добавьте вручную (инструкция ниже)',
  'unknown-kind': 'Неизвестный виджет',
  error: 'Не получилось открыть диалог — добавьте вручную',
};

const PIN_REASON_EN: Record<string, string> = {
  'not-native': 'Available in the APK version only',
  'not-supported': 'Launcher does not support pinning — add manually (guide below)',
  'api<26': 'Android 8.0+ required — add manually (guide below)',
  'unknown-kind': 'Unknown widget',
  error: 'Could not open the dialog — add manually',
};

function strings() {
  if (getLocale() === 'en') {
    return {
      widgets: WIDGETS_EN,
      reasons: PIN_REASON_EN,
      cardLabel: 'Home screen widgets',
      title: 'Home screen widgets',
      sub: 'APK only · 12 widgets · work without opening the app',
      pin: (name: string) => `Pin the ${name} widget`,
      pinCta: '📌 To home',
      hintCta: '⚙ Customize',
      hintAria: (name: string) => `Customize the ${name} widget`,
      hintBody:
        'Per-instance setup lives on the home screen: when adding or on long-press → gear/Customize; theme and opacity are in the profile or on the widget itself.',
      refreshBusy: 'Updating…',
      refreshCta: '🔄 Refresh widget data',
      refreshed: '✅ Data sent to widgets',
      refreshWater: (ml: number) => `widget water: +${ml} ml`,
      refreshFoods: (n: number) => `widget dishes: ${n}`,
      refreshTasks: (n: number) => `widget tasks: ${n}`,
      refreshTasksAdded: (n: number) => `new tasks: ${n}`,
      refreshNotesAdded: (n: number) => `new notes: ${n}`,
      refreshSets: (n: number) => `widget sets: ${n}`,
      refreshWorkouts: (started: number, finished: number) => `workouts: started ${started}, saved ${finished}`,
      refreshPending: (n: number) => `sets waiting to be saved: ${n}`,
      refreshTasksPending: (n: number) => `tasks waiting to be saved: ${n}`,
      refreshRetryWriteFailed: 'could not save the retry queue — refresh again',
      refreshSnoozeClearFailed: 'could not clear snoozes of completed tasks',
      opacityTitle: 'Widget background opacity',
      opacityHint: 'One setting for every widget — applied immediately, no app restart.',
      opacityApplied: (n: number) => `widget background: ${n}%`,
      refreshFail: 'Could not refresh widgets',
      manualTitle: 'How to add manually',
      manual: (
        <>
          1. Long-press an empty spot on the home screen
          <br />
          2. Choose “Widgets”
          <br />
          3. Find “Health Engine” (HE · Workout run / Workout / Timer / Compliance / Totals / Streak / Record /
          Nutrition / Nutrition analytics / Water / Calendar / Notes)
          <br />
          4. Drag the widget onto the screen
          <br />
          Data is pulled from the app every time you open Home.
        </>
      ),
      dialogOpened: '📌 System dialog opened — confirm adding to the home screen',
    };
  }
  return {
    widgets: WIDGETS_RU,
    reasons: PIN_REASON_RU,
    cardLabel: 'Виджеты рабочего стола',
    title: 'Виджеты на рабочий стол',
    sub: 'Только APK · 12 виджетов · работают без открытия приложения',
    pin: (name: string) => `Закрепить виджет ${name}`,
    pinCta: '📌 На стол',
    hintCta: '⚙ Настроить',
    hintAria: (name: string) => `Настроить виджет ${name}`,
    hintBody:
      'Настройка экземпляра — на рабочем столе: при добавлении или долгом тапе → шестерёнка/Настроить; тема и прозрачность — в профиле или на самом виджете.',
    refreshBusy: 'Обновление…',
    refreshCta: '🔄 Обновить данные виджетов',
    refreshed: '✅ Данные отправлены на виджеты',
    refreshWater: (ml: number) => `вода из виджета: +${ml} мл`,
    refreshFoods: (n: number) => `блюд из виджета: ${n}`,
    refreshTasks: (n: number) => `задач с виджета: ${n}`,
    refreshTasksAdded: (n: number) => `новых задач: ${n}`,
    refreshNotesAdded: (n: number) => `новых заметок: ${n}`,
    refreshSets: (n: number) => `подходов с виджета: ${n}`,
    refreshWorkouts: (started: number, finished: number) => `тренировок: начато ${started}, записано ${finished}`,
    refreshPending: (n: number) => `подходов ждут сохранения: ${n}`,
    refreshTasksPending: (n: number) => `задач ждут сохранения: ${n}`,
    refreshRetryWriteFailed: 'не удалось сохранить очередь повторов — обновите ещё раз',
    refreshSnoozeClearFailed: 'не удалось снять отложенные напоминания закрытых задач',
    opacityTitle: 'Прозрачность фона виджетов',
    opacityHint: 'Одна настройка на все виджеты — применяется сразу, без перезапуска.',
    opacityApplied: (n: number) => `фон виджетов: ${n}%`,
    refreshFail: 'Не удалось обновить виджеты',
    manualTitle: 'Как добавить вручную',
    manual: (
      <>
        1. Задержите палец на пустом месте рабочего стола
        <br />
        2. Выберите «Виджеты»
        <br />
        3. Найдите «Health Engine» (HE · Проведение / Тренировка / Таймер / Комплаенс / Итоги / Серия / Рекорд / Питание
        / Аналитика питания / Вода / Календарь / Заметки)
        <br />
        4. Перетащите виджет на стол
        <br />
        Данные подтягиваются из приложения при каждом открытии Главной.
      </>
    ),
    dialogOpened: '📌 Системный диалог открыт — подтвердите добавление на рабочий стол',
  };
}

export const WidgetsSetupCard: React.FC = () => {
  const [busy, setBusy] = useState<WidgetKind | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [opacity, setOpacity] = useState(100);
  const [opacityBusy, setOpacityBusy] = useState(false);
  const [hintOpen, setHintOpen] = useState<WidgetKind | null>(null);
  const [previewData, setPreviewData] = useState<WidgetPreviewData>(() => emptyWidgetPreviewData());
  const T = strings();
  const reasons = T.reasons;
  const units = getProfileUnits();
  const locale = getLocale();

  useEffect(() => {
    let alive = true;
    void widgetOpacity().then((v) => {
      if (alive) setOpacity(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Живые превью собираем после монтирования: SSR не трогает localStorage/журнал.
  // units в зависимостях: смена единиц профиля пересобирает снапшот в новых units
  // (строки bestSet/lastSet в summary_json форматируются в units снапшота).
  useEffect(() => {
    let alive = true;
    try {
      const next = collectWidgetPreviewData();
      if (alive) setPreviewData(next);
    } catch {
      /* превью — необязательный слой, честно остаётся «нет данных» */
    }
    return () => {
      alive = false;
    };
  }, [units]);

  // Возврат в приложение/вкладку после смены единиц в профиле — обновляем превью.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const refreshOnReturn = () => {
      try {
        setPreviewData(collectWidgetPreviewData());
      } catch {
        /* превью — необязательный слой */
      }
    };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, []);

  const toggleHint = (kind: WidgetKind) => {
    setHintOpen((prev) => (prev === kind ? null : kind));
  };

  const refreshPreview = () => {
    try {
      setPreviewData(collectWidgetPreviewData());
    } catch {
      /* превью — необязательный слой */
    }
  };

  const applyOpacity = async (value: number) => {
    setOpacityBusy(true);
    setOpacity(value);
    setMsg(null);
    try {
      const applied = await setWidgetOpacity(value);
      setOpacity(applied);
      setMsg(T.opacityApplied(applied));
    } catch {
      setMsg(T.refreshFail);
    } finally {
      setOpacityBusy(false);
    }
  };

  const pin = async (kind: WidgetKind) => {
    setBusy(kind);
    setMsg(null);
    try {
      const r = await requestPinWidget(kind);
      if (r.requested) setMsg(T.dialogOpened);
      else setMsg(reasons[r.reason ?? 'error'] ?? reasons.error);
    } catch {
      setMsg(reasons.error);
    } finally {
      setBusy(null);
    }
  };

  const refresh = async () => {
    setSyncing(true);
    setMsg(null);
    try {
      const r = await syncAllWidgets();
      const parts: string[] = [T.refreshed];
      if (r.drainedWaterMl > 0) parts.push(T.refreshWater(r.drainedWaterMl));
      if (r.drainedFoods > 0) parts.push(T.refreshFoods(r.drainedFoods));
      if (r.tasksToggled > 0) parts.push(T.refreshTasks(r.tasksToggled));
      if (r.tasksAdded > 0) parts.push(T.refreshTasksAdded(r.tasksAdded));
      if (r.notesAdded > 0) parts.push(T.refreshNotesAdded(r.notesAdded));
      if (r.setsAdded > 0) parts.push(T.refreshSets(r.setsAdded));
      if (r.workoutsStarted > 0 || r.workoutsFinished > 0) {
        parts.push(T.refreshWorkouts(r.workoutsStarted, r.workoutsFinished));
      }
      if (r.setsPending > 0) parts.push(T.refreshPending(r.setsPending));
      if ((r.tasksPending ?? 0) > 0) parts.push(T.refreshTasksPending(r.tasksPending ?? 0));
      if (r.retryWriteFailed) parts.push(T.refreshRetryWriteFailed);
      if (r.snoozeClearFailed) parts.push(T.refreshSnoozeClearFailed);
      setMsg(parts.join(' · '));
    } catch {
      setMsg(T.refreshFail);
    } finally {
      refreshPreview();
      setSyncing(false);
    }
  };

  return (
    <div className="native-feature-card" data-testid="widgets-setup-card" aria-label={T.cardLabel}>
      <div className="native-feature-head">
        <span className="native-feature-icon" style={{ color: 'var(--accent-contrast)' }}>
          <NativeIcon name="grid" size={20} />
        </span>
        <div>
          <div className="native-feature-title">{T.title}</div>
          <div className="native-feature-sub">{T.sub}</div>
        </div>
      </div>
      <div className="native-feature-list">
        {T.widgets.map((w) => {
          const preview = buildWidgetPreviewContent(w.kind, previewData, units, locale);
          const hintVisible = hintOpen === w.kind;
          return (
            <div
              key={w.kind}
              className="native-feature-row"
              data-testid={`widget-card-${w.kind}`}
              style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}
            >
              <span className="native-feature-row-icon">
                <NativeIcon name={w.icon} size={15} />
              </span>
              <div className="native-feature-row-body">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                    <div className="native-feature-row-name">{w.name}</div>
                    <div className="native-feature-row-desc">{w.desc}</div>
                  </div>
                  <button
                    type="button"
                    className="native-feature-btn"
                    disabled={busy === w.kind}
                    onClick={() => pin(w.kind)}
                    aria-label={T.pin(w.name)}
                    data-testid={`widget-pin-${w.kind}`}
                    style={{ minHeight: 44, minWidth: 44 }}
                  >
                    {busy === w.kind ? '…' : T.pinCta}
                  </button>
                </div>
                <WidgetStudioPreview kind={w.kind} name={w.name} content={preview} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  <button
                    type="button"
                    className="native-feature-btn"
                    aria-expanded={hintVisible}
                    aria-label={T.hintAria(w.name)}
                    onClick={() => toggleHint(w.kind)}
                    data-testid={`widget-hint-${w.kind}`}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      background: 'rgba(255,255,255,0.06)',
                      color: 'var(--accent)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      boxShadow: 'none',
                    }}
                  >
                    {T.hintCta}
                  </button>
                </div>
                {hintVisible && (
                  <div
                    role="note"
                    data-testid={`widget-hint-body-${w.kind}`}
                    style={{
                      marginTop: 6,
                      padding: '8px 10px',
                      borderRadius: 10,
                      fontSize: 10,
                      lineHeight: 1.45,
                      color: 'rgba(226,236,255,0.78)',
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(140,190,255,0.1)',
                    }}
                  >
                    {T.hintBody}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {/* Иконка без класса строк виджетов: тест фиксирует ровно 7 видов. */}
      <div className="native-feature-row" style={{ marginTop: 10 }} role="group" aria-label={T.opacityTitle}>
        <span style={{ display: 'inline-flex', flexShrink: 0, color: 'var(--accent)' }}>
          <NativeIcon name="grid" size={15} />
        </span>
        <div className="native-feature-row-body">
          <div className="native-feature-row-name">{T.opacityTitle}</div>
          <div className="native-feature-row-desc">{T.opacityHint}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            {WIDGET_OPACITIES.map((o) => (
              <button
                key={o}
                className="native-feature-btn"
                disabled={opacityBusy}
                aria-pressed={opacity === o}
                data-active={opacity === o}
                onClick={() => applyOpacity(o)}
                style={{ flex: 1, minHeight: 44 }}
              >
                {o}%
              </button>
            ))}
          </div>
        </div>
      </div>
      <button className="native-feature-wide" disabled={syncing} onClick={refresh}>
        {syncing ? T.refreshBusy : T.refreshCta}
      </button>
      {msg && (
        <div className="native-feature-msg" role="status">
          {msg}
        </div>
      )}
      <details className="native-feature-details">
        <summary>{T.manualTitle}</summary>
        <div className="native-feature-how">{T.manual}</div>
      </details>
    </div>
  );
};
