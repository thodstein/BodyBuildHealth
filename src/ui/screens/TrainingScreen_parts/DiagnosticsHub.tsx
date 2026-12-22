/** DiagnosticsHub.tsx — ДИАГНОСТИКА ДВИЖЕНИЯ.
 *  Анализ техники по 12 движениям: углы суставов, траектория штанги, скорость (VBT), видео (BlazePose) и подбор коррекций.
 *  Заголовки — кнопки-карточки, скрыть/раскрыть по клику. */
import React, { useEffect, useMemo, useState } from 'react';
import { LiftMasterCard } from './LiftMasterCard';
import type { WorkoutLog } from '../../../core/types';
import type { TrainingProfile } from './training-profile';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { dispatchTrainingOpenTab } from './training-open-tab';

const CARD: React.CSSProperties = { background: 'rgba(24,24,27,0.42)', border: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', borderRadius:14, padding:12, marginBottom:10 } as any;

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
  sessions, tprofile, readinessRecovery, readinessFatigue, mesoWeeks, missedSessions, currentVolume, currentRir,
  acwr, monotony, exercises,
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
    } catch { return 4; }
  }, [template]);

  return (
    <div className="hub-diag" style={{ padding: '10px 8px 18px', color: '#fff', maxWidth: 760, margin: '0 auto' }}>
      <div style={{ ...CARD, padding:'14px 14px 12px', background:'linear-gradient(135deg,rgba(96,165,250,0.10),rgba(0,230,138,0.07))', border:'1px solid rgba(96,165,250,0.18)', position:'relative', overflow:'hidden' }}>
        <div style={{ position:'absolute', top:-18, right:-18, width:110, height:110, borderRadius:110, background:'radial-gradient(circle,rgba(96,165,250,0.14),transparent 70%)', pointerEvents:'none' }} />
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
          <div style={{ width:34, height:34, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,#60a5fa,#a78bfa)', color:'#fff', fontWeight:900, fontSize:16 }}>🔬</div>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:15, fontWeight:900, color:'#fff', lineHeight:1 }}>Диагностика движения</div>
            <div style={{ fontSize:10, color:'#fff', lineHeight:1.3, opacity:0.9 }}>Выбери движение — получи углы, траекторию, скорость и точечные коррекции. Видео — по желанию.</div>
          </div>
          <span style={{ fontSize:10, padding:'4px 8px', borderRadius:20, background:'rgba(96,165,250,0.12)', border:'1px solid rgba(96,165,250,0.22)', color:'#60a5fa', fontWeight:800, whiteSpace:'nowrap' }}>12 движений</span>
        </div>
        <div style={{ fontSize:10, color:'#fff', background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.06)', borderRadius:10, padding:'8px 10px', lineHeight:1.45 }}>
          Нажми на заголовок карточки — скрыть/раскрыть блок. Протокол берётся из цикла, видео считает скорость автоматически.
          <button
            type="button"
            onClick={() => dispatchTrainingOpenTab('calc_vbt')}
            style={{ display: 'block', width: '100%', minHeight: 44, marginTop: 6, padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(59,130,246,0.25)', background: 'rgba(59,130,246,0.08)', color: '#60a5fa', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}
          >
            ⚡ Скорость — полный разбор: Анализ силы → VBT (LVP один, без дубля)
          </button>
        </div>
      </div>
      <LiftMasterCard dayCount={dayCount} template={template as any} sessions={sessions as any} profile={tprofile as any} readinessRecovery={readinessRecovery} readinessFatigue={readinessFatigue} mesoWeeks={mesoWeeks} missedSessions={missedSessions} currentVolume={currentVolume} currentRir={currentRir} acwr={acwr} monotony={monotony} exercises={exercises} />
    </div>
  );
};

export default DiagnosticsHub;
