/** DiagnosticsHub.tsx — ДИАГНОСТИКА ДВИЖЕНИЯ.
 *  Анализ техники по 12 движениям: углы суставов, траектория штанги, скорость (VBT), видео (BlazePose) и подбор коррекций.
 *  Шапка — лабораторный hero «Blackline Lab»; ниже — единый инструмент LiftMasterCard. */
import React, { useEffect, useMemo, useState } from 'react';
import { LiftMasterCard } from './LiftMasterCard';
import type { WorkoutLog } from '../../../core/types';
import type { TrainingProfile } from './training-profile';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { dispatchTrainingOpenTab } from './training-open-tab';
import './movement-diag-lab.css';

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
    <div className="dl-hub hub-diag ath-scope">
      <header className="dl-hero" data-diag="movement-hero">
        <div className="dl-hero-top">
          <div className="dl-hero-icon" aria-hidden="true">
            🔬
          </div>
          <div className="dl-hero-copy">
            <div className="dl-eyebrow">ДИАГНОСТИКА ДВИЖЕНИЯ</div>
            <h2 className="dl-title">Диагностика движения</h2>
            <p className="dl-desc">
              Выбери движение — получи углы, траекторию, скорость и точечные коррекции. Видео — по желанию.
            </p>
            <div className="dl-chips" aria-label="Сводка модуля">
              <span className="dl-chip dl-chip--accent">12 движений</span>
              <span className="dl-chip">углы · траектория · VBT</span>
              <span className="dl-chip">срывы · RIR · мезо</span>
            </div>
          </div>
        </div>
        <div className="dl-callout" role="note">
          <span aria-hidden="true">📐</span>
          <span>
            <strong>Правило работы:</strong> заголовок блока — кнопка, скрыть/раскрыть по клику. Протокол берётся из
            цикла, видео считает скорость автоматически.
          </span>
        </div>
        <button
          type="button"
          className="dl-btn dl-btn--soft dl-btn--block"
          data-diag="open-vbt"
          onClick={() => dispatchTrainingOpenTab('calc_vbt')}
        >
          ⚡ Скорость — полный разбор: Анализ силы → VBT (LVP один, без дубля)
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
