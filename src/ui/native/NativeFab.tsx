/**
 * NativeFab.tsx — FAB speed-dial быстрой записи.
 *
 * Тап по «＋» раскрывает мини-действия:
 *  • вода +250 мл (в очередь виджета — разберётся при входе на Главную);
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
      // Ленивый импорт: TG/web-бандл виджет-мост статически не тянет.
      const { queueWaterMl } = await import('../../core/widget-bridge');
      const queued = await queueWaterMl(WATER_ML);
      // -1 — native не принял запись (ok:false): успех не показываем.
      if (queued < 0) throw new Error('water queue rejected');
      toastStore.success(T.waterOk(WATER_ML));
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
