/**
 * NativeFab.tsx — FAB speed-dial быстрой записи.
 *
 * Тап по «＋» раскрывает мини-действия:
 *  • вода +250 мл (APK — в очередь виджета, разберётся при входе на Главную;
 *    web/TG — сразу в канонический дневник воды `he_water_log`);
 *  • быстрая запись тренировки (дневник тренинга);
 *  • приём пищи (дневник питания сразу на добавлении еды);
 *  • Календарь (планировщик);
 *  • Заметки;
 *  • Журнал (журнал атлета).
 *
 * Свайпы хук useSwipeTabs игнорирует (кнопка — fixed-оверлей).
 */

import React, { useEffect, useState } from 'react';
import { NativeIcon } from './NativeIcons';
import { haptics } from '../../core/native-bridge';
import { toastStore } from '../../core/toast';
import { getLocale } from '../../data/interactions-labels';
import { isNativeApp } from '../../core/app-platform';
import { localIsoDate } from '../../core/local-date';

interface Props {
  /** Быстрый переход в дневник тренинга. */
  onQuickLog?: () => void;
  /** Быстрое добавление приёма пищи (дневник питания → добавить еду). */
  onQuickMeal?: () => void;
  /** Быстрый переход в Календарь (планировщик). */
  onQuickCalendar?: () => void;
  /** Быстрый переход в Заметки. */
  onQuickNotes?: () => void;
  /** Быстрый переход в Журнал. */
  onQuickJournal?: () => void;
  /** Скрыть (экран блокировки, незавершённый boot). */
  hidden?: boolean;
  /** Доступная подпись для TalkBack. */
  label?: string;
}

const WATER_ML = 250;
const WATER_LOG_KEY = 'he_water_log';
const WATER_LOG_DAMAGED_KEY = 'he_water_log_damaged';
const WATER_DAY_CAP_ML = 10000;
const WATER_LOG_CAP_DAYS = 90;

interface WaterSaveResult {
  ok: boolean;
  totalMl: number;
}

/**
 * Записать воду за сегодня в канонический дневник воды (`he_water_log`).
 *
 * Формат и лимиты — как у nutrition-tracker.engine.addWater / NutritionOverview:
 * массив `{ date: 'YYYY-MM-DD', amountMl }` по локальной дате, кап 10000 мл/день
 * и последние 90 записей. Ошибку записи (квота/запрет хранилища) не глотаем:
 * возвращаем `ok:false` и откатываем ключ к прежнему значению, чтобы вызывающий
 * не показывал ложный успех.
 */
function appendWaterToday(ml: number): WaterSaveResult {
  const clean = Math.max(1, Math.min(2000, Math.round(Number.isFinite(ml) ? ml : WATER_ML)));
  let prevRaw: string | null = null;
  let hadPrev = false;
  let corruptPrev = false;
  try {
    prevRaw = localStorage.getItem(WATER_LOG_KEY);
    hadPrev = prevRaw !== null;
    let entries: Record<string, unknown>[] = [];
    if (prevRaw) {
      let parsed: unknown = null;
      let parsedOk = true;
      try {
        parsed = JSON.parse(prevRaw);
      } catch {
        parsedOk = false;
      }
      const legacySingle =
        !!parsed && typeof parsed === 'object' && typeof (parsed as { date?: unknown }).date === 'string';
      if (!parsedOk || (!Array.isArray(parsed) && !legacySingle)) {
        // Битый JSON/неожиданный формат раньше навсегда блокировал запись воды:
        // каждое нажатие падало на parse и откатывало битый ключ обратно.
        // Сырьё сохраняем в резервный ключ (best-effort), лог начинаем с нуля.
        try {
          localStorage.setItem(WATER_LOG_DAMAGED_KEY, prevRaw);
        } catch {
          /* квота/приватный режим — резервная копия не должна мешать новой записи */
        }
        corruptPrev = true;
        entries = [];
      } else if (Array.isArray(parsed)) {
        entries = parsed.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object');
      } else {
        // Старый/одиночный формат — переносим в массив, не теряя запись.
        entries = [parsed as Record<string, unknown>];
      }
    }
    const today = localIsoDate();
    const idx = entries.findIndex((e) => e.date === today);
    let totalMl: number;
    let next: Record<string, unknown>[];
    if (idx >= 0) {
      const current = Math.max(0, Math.round(Number(entries[idx].amountMl) || 0));
      totalMl = Math.min(WATER_DAY_CAP_ML, current + clean);
      next = entries.map((e, i) => (i === idx ? { ...e, date: today, amountMl: totalMl } : e));
    } else {
      totalMl = Math.min(WATER_DAY_CAP_ML, clean);
      next = [...entries, { date: today, amountMl: totalMl }];
    }
    localStorage.setItem(WATER_LOG_KEY, JSON.stringify(next.slice(-WATER_LOG_CAP_DAYS)));
    // Проверяем, что запись действительно легла (некоторые WebView молча
    // игнорируют setItem) — иначе нельзя показывать «записано».
    const savedRaw = localStorage.getItem(WATER_LOG_KEY);
    let saved = false;
    if (savedRaw) {
      try {
        const parsed = JSON.parse(savedRaw) as unknown;
        if (Array.isArray(parsed)) {
          const row = parsed.find((e) => e && typeof e === 'object' && (e as { date?: unknown }).date === today);
          saved = Math.round(Number((row as { amountMl?: unknown } | undefined)?.amountMl) || 0) === totalMl;
        }
      } catch {
        saved = false;
      }
    }
    if (!saved) throw new Error('water write not persisted');
    try {
      window.dispatchEvent(new Event('he-water-updated'));
    } catch {
      /* событие — удобство живого UI, запись уже в localStorage */
    }
    return { ok: true, totalMl };
  } catch {
    // Откат: восстановить прежнее валидное значение ключа (или убрать новый ключ).
    // Битый JSON обратно не возвращаем: его сырьё уже пытались сохранить в
    // he_water_log_damaged, а сам ключ при ошибке записи не менялся.
    if (!corruptPrev) {
      try {
        if (hadPrev && prevRaw !== null) localStorage.setItem(WATER_LOG_KEY, prevRaw);
        else localStorage.removeItem(WATER_LOG_KEY);
      } catch {
        /* хранилище недоступно — откат невозможен */
      }
    }
    return { ok: false, totalMl: 0 };
  }
}

function strings() {
  if (getLocale() === 'en') {
    return {
      quickActions: 'Quick actions',
      logWater: 'Log 250 ml of water',
      logTraining: 'Quick training log',
      logMeal: 'Log a meal',
      openCalendar: 'Calendar and planner',
      openNotes: 'Notes',
      openJournal: 'Athlete journal',
      waterOk: (ml: number) => `💧 +${ml} ml — will count on Home`,
      waterSaved: (ml: number, total: number) => `💧 +${ml} ml — saved to water diary (today ${total} ml)`,
      waterFail: 'Could not log water',
    };
  }
  return {
    quickActions: 'Быстрые действия',
    logWater: 'Записать 250 мл воды',
    logTraining: 'Быстрая запись тренировки',
    logMeal: 'Записать приём пищи',
    openCalendar: 'Календарь и планировщик',
    openNotes: 'Заметки',
    openJournal: 'Журнал атлета',
    waterOk: (ml: number) => `💧 +${ml} мл — учтём при входе на Главную`,
    waterSaved: (ml: number, total: number) => `💧 +${ml} мл — записано в дневник воды (сегодня ${total} мл)`,
    waterFail: 'Не получилось записать воду',
  };
}

export const NativeFab: React.FC<Props> = ({
  onQuickLog,
  onQuickMeal,
  onQuickCalendar,
  onQuickNotes,
  onQuickJournal,
  hidden = false,
  label,
}) => {
  const [open, setOpen] = useState(false);
  const [busyWater, setBusyWater] = useState(false);
  // Escape закрывает меню (a11y): слушатель живёт только пока раскрыто.
  useEffect(() => {
    if (!open || hidden) return;
    const onKey = (e: KeyboardEvent) => {
      try {
        if (e.key === 'Escape') setOpen(false);
      } catch {
        /* ignore */
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      try {
        document.removeEventListener('keydown', onKey);
      } catch {
        /* ignore */
      }
    };
  }, [open, hidden]);
  /**
   * Раскрытый speed-dial не должен «переживать» скрытие: иначе после возврата
   * на экран меню снова открыто и мини-кнопки накрывают карточку.
   */
  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);
  if (hidden) return null;
  const T = strings();
  const mainLabel = label ?? T.quickActions;

  const toggle = () => {
    try {
      void haptics('light');
    } catch {
      /* ignore */
    }
    setOpen((v) => !v);
  };

  const runMini = (fn?: () => void) => {
    try {
      void haptics('medium');
    } catch {
      /* ignore */
    }
    setOpen(false);
    try {
      fn?.();
    } catch {
      /* ignore */
    }
  };

  const quickWater = async () => {
    try {
      void haptics('medium');
    } catch {
      /* ignore */
    }
    if (busyWater) return;
    setBusyWater(true);
    try {
      if (isNativeApp()) {
        // APK: очередь виджета, при входе на Главную её разберёт widget-sync.
        // Ленивый импорт: TG/web-бандл виджет-мост статически не тянет.
        const { queueWaterMl } = await import('../../core/widget-bridge');
        const queued = await queueWaterMl(WATER_ML);
        // -1 — native не принял запись (ok:false): успех не показываем.
        if (queued < 0) throw new Error('water queue rejected');
        toastStore.success(T.waterOk(WATER_ML));
      } else {
        // Web/TG: пишем в реальный дневник воды (`he_water_log`), а не в
        // мёртвую очередь виджета, которую web не вычитывает.
        const saved = appendWaterToday(WATER_ML);
        if (!saved.ok) throw new Error('water write failed');
        toastStore.success(T.waterSaved(WATER_ML, saved.totalMl));
      }
    } catch {
      toastStore.error(T.waterFail);
    } finally {
      setBusyWater(false);
      setOpen(false);
    }
  };

  return (
    <div className={'native-fab-wrap' + (open ? ' open' : '')}>
      {open && (
        <>
          <button
            type="button"
            className="native-fab-mini"
            aria-label={T.logWater}
            title="+250 мл"
            disabled={busyWater}
            onClick={() => void quickWater()}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex' }}>
              <NativeIcon name="droplet" size={20} />
            </span>
          </button>
          <button
            type="button"
            className="native-fab-mini"
            aria-label={T.logTraining}
            title={T.logTraining}
            onClick={() => runMini(onQuickLog)}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex' }}>
              <NativeIcon name="dumbbell" size={20} />
            </span>
          </button>
          <button
            type="button"
            className="native-fab-mini"
            data-fab="meal"
            aria-label={T.logMeal}
            title={T.logMeal}
            onClick={() => runMini(onQuickMeal)}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex' }}>
              <NativeIcon name="bowl" size={20} />
            </span>
          </button>
          <button
            type="button"
            className="native-fab-mini"
            data-fab="calendar"
            aria-label={T.openCalendar}
            title={T.openCalendar}
            onClick={() => runMini(onQuickCalendar)}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex' }}>
              <NativeIcon name="clock" size={20} />
            </span>
          </button>
          <button
            type="button"
            className="native-fab-mini"
            data-fab="notes"
            aria-label={T.openNotes}
            title={T.openNotes}
            onClick={() => runMini(onQuickNotes)}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex' }}>
              <NativeIcon name="file" size={20} />
            </span>
          </button>
          <button
            type="button"
            className="native-fab-mini"
            data-fab="journal"
            aria-label={T.openJournal}
            title={T.openJournal}
            onClick={() => runMini(onQuickJournal)}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex' }}>
              <NativeIcon name="activity" size={20} />
            </span>
          </button>
        </>
      )}
      <button
        type="button"
        className="native-fab"
        aria-label={mainLabel}
        aria-expanded={open}
        title={mainLabel}
        onClick={toggle}
      >
        <span aria-hidden="true" className="native-fab-plus">
          ＋
        </span>
      </button>
    </div>
  );
};
