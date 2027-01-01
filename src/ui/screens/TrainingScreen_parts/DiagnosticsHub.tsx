/** DiagnosticsHub.tsx — ДИАГНОСТИКА ДВИЖЕНИЯ.
 *  Анализ техники по 12 движениям: углы суставов, траектория штанги, скорость (VBT), видео (BlazePose) и подбор коррекций.
 *  Обложка — Training Ledger v2 (серифный заголовок, линейка показаний, спокойные поверхности); ниже — единый инструмент LiftMasterCard. */
import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../kit/Icon';
import { LiftMasterCard } from './LiftMasterCard';
import type { WorkoutLog } from '../../../core/types';
import type { TrainingProfile } from './training-profile';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { dispatchTrainingOpenTab } from './training-open-tab';
import './movement-diag-lab.css';
import { useDiagT } from './diagnostic-studio-i18n';

export interface DiagnosticsHubProps {
  sessions: WorkoutLog[];
  tprofile: TrainingProfile;
  readinessRecovery: number;
  readinessFatigue: number;
  mesoWeeks: number;
  missedSessions: number;
  currentVolume: number;
  /** Средний измеренный RIR; null — измерений RIR в истории нет. */
  currentRir: number | null;
  /** Реальный ACWR из SRPE-логов (раньше хаб получал только константу). */
  acwr?: number;
  /** Реальная монотонность недели (>2 — риск). */
  monotony?: number;
  /** Топ-упражнения e1RM до/после мезоцикла для коррекции. */
  exercises?: Array<{ name: string; e1rmBefore: number; e1rmAfter: number }>;
}

export const DiagnosticsHub: React.FC<DiagnosticsHubProps> = ({
  sessions,
  tprofile,
  readinessRecovery,
  readinessFatigue,
  mesoWeeks,
  missedSessions,
  currentVolume,
  currentRir,
  acwr,
  monotony,
  exercises,
}) => {
  const { t } = useDiagT();
  const [sessionRev, setSessionRev] = useState(0);
  useEffect(() => {
    const bump = () => setSessionRev((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'he_pl_session') bump();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('he-pl-runtime-saved', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('he-pl-runtime-saved', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);

  const template = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_pl_session');
      if (raw) {
        const j = JSON.parse(raw);
        const id = j?.selectedCycleId || j?.plSelectedCycleId || j?.cycleId;
        if (id) {
          const t = getCycleById(id);
          if (t) return t;
        }
      }
    } catch {}
    return null;
  }, [sessionRev]);
  const dayCount = useMemo(() => {
    try {
      const t: any = template as any;
      return t?.week1?.length || t?.weeks?.[0]?.length || t?.meta?.sessionsPerWeek || 4;
    } catch {
      return 4;
    }
  }, [template]);

  return (
    <div className="lm-hub hub-diag ath-scope">
      <header className="lm-mast" data-diag="movement-hero">
        <div className="lm-mast__top">
          <div className="lm-mast__icon" aria-hidden="true">
            <Icon name="flask" size={22} aria-hidden />
          </div>
          <div className="lm-mast__copy">
            <div className="lm-eyebrow">{t('ДИАГНОСТИКА ДВИЖЕНИЯ', 'MOVEMENT DIAGNOSTICS')}</div>
            <div className="lm-mast__title" role="heading" aria-level={2}>{t('Диагностика движения', 'Movement diagnostics')}</div>
            <p className="lm-mast__desc">
              {t('Выбери движение — получи углы, траекторию, скорость и точечные коррекции. Видео — по желанию.', 'Pick a lift — get angles, bar path, speed and targeted corrections. Video is optional.')}
            </p>
            <div className="lm-chips" aria-label={t('Сводка модуля', 'Module summary')}>
              <span className="lm-chip lm-chip--accent">{t('12 движений', '12 lifts')}</span>
              <span className="lm-chip">{t('углы · траектория · VBT', 'angles · bar path · VBT')}</span>
              <span className="lm-chip">{t('срывы · RIR · мезо', 'faults · RIR · meso')}</span>
            </div>
          </div>
        </div>
        <div className="lm-callout" role="note">
          <Icon name="ruler" size={16} aria-hidden />
          <span>
            <strong>Правило работы:</strong> заголовок блока — кнопка, скрыть/раскрыть по клику. Протокол берётся из
            цикла, видео считает скорость автоматически.
          </span>
        </div>
        <button
          type="button"
          className="lm-btn lm-btn--soft lm-btn--block"
          data-diag="open-vbt"
          onClick={() => dispatchTrainingOpenTab('calc_vbt')}
        >
          <Icon name="zap" size={16} aria-hidden />
          Скорость — полный разбор: Анализ силы → VBT (LVP один, без дубля)
        </button>
      </header>
      <LiftMasterCard
        dayCount={dayCount}
        template={template as any}
        sessions={sessions as any}
        profile={tprofile as any}
        readinessRecovery={readinessRecovery}
        readinessFatigue={readinessFatigue}
        mesoWeeks={mesoWeeks}
        missedSessions={missedSessions}
        currentVolume={currentVolume}
        currentRir={currentRir}
        acwr={acwr}
        monotony={monotony}
        exercises={exercises}
      />
    </div>
  );
};

export default DiagnosticsHub;
