/**
 * JointMasterCard.tsx — ЕДИНЫЙ МАСТЕР СУСТАВНО-СВЯЗОЧНОГО АППАРАТА.
 *
 * 9 блоков на один сустав/движение (опасные зоны: поясница L4-S1 выделена):
 *  0 ИСИ теплокарта → 1 анатомия риска → 2 текущая нагрузка → 3 геометрия → сустав →
 *  4 недельный план → 5 прехаб/мобильность → 6 мониторинг (ФМС-6 + подвижность) →
 *  7 рекомендации (замены + подсказки) → 8 техника и безопасность упражнения → + видео-гид ракурса.
 */
import React, { useMemo, useState, useRef, useEffect } from 'react';
import { ruCount, RU_PATTERNS, RU_TESTS, RU_BLOCKS } from '../../../engines/ru-plural';
import { JOINTS, jointLoadDiagnosis, type JointId } from '../../../engines/pro/joint-load-master.engine';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { getProfile } from '../../../core/profile-manager';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import { distributeWeeklyLoad } from '../../../engines/orthopedic-load-engines';
import { applyToPlanner } from './planner-bridge';
import { JointJsiCalculatorCard } from './JointJsiCalculatorCard';
import { ExerciseSafetyPanel } from '../SRCBBScreen_parts/ExerciseSafetyPanel';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import { localIsoDate } from '../../../core/local-date';
import { JointDiarySheet, JointReportActions, ProtocolCard, TestBatteryTable } from './StudioJointsExtras';
import { PainResponseCard } from './StudioPainResponseCard';
import { StudioGymSummaryCard } from './StudioGymSummaryCard';
import { ActionRow, Worksheet } from './StudioKit';
import {
  buildPainLogMapFromSymptoms,
  detectJointRedFlags,
  jointSymptomTrend,
  loadJointSymptomLog,
  migrateLegacyJointPainLog,
  saveJointSymptomEntry,
  type JointSymptomEntry,
} from '../../../engines/studios/joint-symptom-log.engine';
import {
  PROTOCOL_LIBRARY,
  buildWeeklyProtocolPlan,
  getProtocolsForJoint,
  loadProtocolJournal,
  protocolAdherence,
  saveProtocolCompletion,
} from '../../../engines/studios/protocol-scheduler.engine';
import { TEST_BATTERY, loadTestResults, saveTestResult } from '../../../engines/studios/test-battery.engine';
import { buildJointReportJson, buildJointReportText } from '../../../engines/studios/joint-report.engine';

const PAIN_LOG_KEY = 'he_joint_pain_log_v1';

const JointPainTrendCard: React.FC<{ joint: JointId; jointLabel: string; tick?: number; onHighPain?: () => void }> = ({
  joint,
  jointLabel,
  tick = 0,
  onHighPain,
}) => {
  // Единое хранилище симптомов — he_joint_symptom_log_v1 (дневник/отчёт/тренд);
  // легаси-ключ he_joint_pain_log_v1 держим только как обратную проекцию.
  const [symptomLog, setSymptomLog] = useState<JointSymptomEntry[]>(() => loadJointSymptomLog());
  const [draftPain, setDraftPain] = useState<number>(2);
  useEffect(() => {
    setSymptomLog(loadJointSymptomLog());
  }, [tick]);
  const entries = useMemo(() => {
    return symptomLog
      .filter((e) => e.joint === joint)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((e) => ({ date: e.date, pain: e.pain }));
  }, [symptomLog, joint]);

  const handleSavePain = () => {
    const today = localIsoDate();
    const pain = Math.max(0, Math.min(10, Math.round(draftPain)));
    const existing = symptomLog.find((e) => e.joint === joint && e.date === today);
    const next = saveJointSymptomEntry({
      ...(existing || {}),
      date: today,
      joint,
      pain,
    });
    setSymptomLog(next);
    try {
      localStorage.setItem(PAIN_LOG_KEY, JSON.stringify(buildPainLogMapFromSymptoms(next)));
      notifyIntelUpdated();
    } catch {
      /* private mode */
    }
    if (pain >= 6 && onHighPain) onHighPain();
  };

  const latest = entries[entries.length - 1] ?? null;
  const weekRef = entries.length >= 2 ? entries[Math.max(0, entries.length - 7)] : null;
  const delta7 = latest && weekRef ? latest.pain - weekRef.pain : 0;
  const alertHigh = (latest !== null && latest.pain >= 6) || delta7 >= 2;
  const painColor = (p: number) =>
    p >= 6 ? 'var(--danger, #ff4757)' : p >= 3 ? 'var(--warning, #ffa502)' : 'var(--success, #2ed573)';

  const W = 240;
  const H = 56;
  const PAD = 8;
  const pts = entries.map((e, i) => {
    const x = entries.length <= 1 ? W / 2 : PAD + (i / (entries.length - 1)) * (W - PAD * 2);
    const y = H - PAD - (Math.max(0, Math.min(10, e.pain)) / 10) * (H - PAD * 2);
    return { x, y, ...e };
  });
  const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div
      style={{
        padding: 12,
        borderRadius: 'var(--ath-radius, 14px)',
        background: 'var(--surface-1, #12161d)',
        border: `1px solid ${alertHigh ? 'var(--danger, #ff4757)' : 'var(--border-subtle, rgba(255, 255, 255, 0.08))'}`,
        borderLeft: `3px solid ${alertHigh ? 'var(--danger, #ff4757)' : 'var(--info, #1e90ff)'}`,
        marginTop: 8,
        boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
      }}
      data-testid="joint-pain-trend"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: alertHigh ? 'var(--danger, #ff4757)' : 'var(--info, #1e90ff)',
          }}
        >
          📈 Тренд боли за 14 дней (0–10) — {jointLabel}
        </div>
        {latest && (
          <span style={{ fontSize: 10, fontWeight: 800, color: painColor(latest.pain) }}>
            {latest.pain}/10{weekRef && entries.length >= 2 ? ` (${delta7 > 0 ? '+' : ''}${delta7})` : ''}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        {[0, 2, 4, 6, 8].map((val) => {
          const on = draftPain === val;
          const col = painColor(val);
          return (
            <button
              key={val}
              type="button"
              aria-pressed={on}
              onClick={() => setDraftPain(val)}
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: '6px 10px',
                borderRadius: 8,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 800,
                border: on ? `1px solid ${col}` : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                background: on ? 'var(--surface-2, #181d26)' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                color: on ? col : 'var(--text, #f8fafc)',
              }}
            >
              {val}
            </button>
          );
        })}
        <button
          type="button"
          onClick={handleSavePain}
          style={{
            minHeight: 44,
            padding: '6px 12px',
            borderRadius: 8,
            cursor: 'pointer',
            fontSize: 10,
            fontWeight: 800,
            border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))',
            background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))',
            color: 'var(--accent, #00e68a)',
            marginLeft: 'auto',
          }}
        >
          ＋ Записать сегодня
        </button>
      </div>
      {entries.length > 0 ? (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          style={{
            display: 'block',
            background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
          }}
        >
          <line
            x1={PAD}
            y1={H - PAD - (6 / 10) * (H - PAD * 2)}
            x2={W - PAD}
            y2={H - PAD - (6 / 10) * (H - PAD * 2)}
            stroke="var(--danger, #ff4757)"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
          {pts.length >= 2 && (
            <polyline
              points={line}
              fill="none"
              stroke="var(--info, #1e90ff)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {pts.map((p) => (
            <circle
              key={p.date}
              cx={p.x}
              cy={p.y}
              r={3.5}
              fill={painColor(p.pain)}
              stroke="var(--surface-canvas, #090b0f)"
              strokeWidth={1}
            />
          ))}
        </svg>
      ) : (
        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.7, padding: '6px 0' }}>
          Отметьте уровень боли (0–10) и нажмите «Записать сегодня», чтобы отслеживать динамику за 14 дней.
        </div>
      )}
      {alertHigh && (
        <div
          role="alert"
          style={{
            marginTop: 8,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--danger-soft, rgba(255, 71, 87, 0.14))',
            border: '1px solid var(--danger, #ff4757)',
            fontSize: 10,
            fontWeight: 700,
            color: 'var(--danger, #ff4757)',
            lineHeight: 1.4,
          }}
        >
          🚨 Рост боли: переключитесь на фазу 1 «Разгрузка» и −40% объёма
        </div>
      )}
    </div>
  );
};

const SNAP_KEY = 'he_joint_master_snap_v1';
const CARD: React.CSSProperties = {
  padding: 12,
  borderRadius: 12,
  background: 'var(--ts-surface, var(--surface-1, #12161d))',
  border: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
  marginTop: 8,
};
const DIM = 'var(--text, #f8fafc)';
const ACCENT = 'var(--danger, #ff4757)';
const SECTIONS: Array<{ id: string; label: string; icon: string; accent: string }> = [
  { id: 'sec-joint', label: 'Сустав', icon: '🦴', accent: 'var(--danger, #ff4757)' },
  { id: 'sec-anatomy', label: '1 Анатомия', icon: '🧬', accent: 'var(--danger, #ff4757)' },
  { id: 'sec-load', label: '2 Нагрузка', icon: '📊', accent: 'var(--danger, #ff4757)' },
  { id: 'sec-geo', label: '3 Геометрия', icon: '📐', accent: 'var(--info, #1e90ff)' },
  { id: 'sec-prehab', label: '4 Прехаб', icon: '🧘', accent: 'var(--accent-purple, #a78bfa)' },
  { id: 'sec-week', label: '4b Неделя', icon: '📅', accent: 'var(--accent, #00e68a)' },
  { id: 'sec-video', label: '5 Видео', icon: '🎥', accent: 'var(--warning, #ffa502)' },
  { id: 'sec-jsi', label: '0 JSI', icon: '🔥', accent: 'var(--danger, #ff4757)' },
];
const JOINT_COLOR: Record<JointId, string> = {
  shoulder: 'var(--danger, #ff4757)',
  elbow: 'var(--warning, #ffa502)',
  wrist: 'var(--warning, #ffa502)',
  spine: 'var(--danger, #ff4757)',
  hip: 'var(--accent-purple, #a78bfa)',
  knee: 'var(--info, #1e90ff)',
  ankle: 'var(--success, #2ed573)',
  neck: 'var(--accent-pink, #f472b6)',
};
const LEVEL_RU: Record<string, string> = {
  critical: 'Критично',
  high: 'Высокий',
  moderate: 'Средний',
  medium: 'Средний',
  low: 'Низкий',
  none: 'Нет',
};
const PHASE_RU: Record<string, string> = {
  acute: 'Острая',
  subacute: 'Подострая',
  chronic: 'Хроническая',
  normal: 'Норма',
  stable: 'Стабильная',
};
const DIFF_RU: Record<string, string> = { hard: 'Тяжёлая', medium: 'Средняя', light: 'Лёгкая', off: 'Отдых' };
const LIFT_RU_ALL: Record<string, string> = {
  squat: 'Присед',
  deadlift: 'Становая (классика)',
  bench: 'Жим лёжа',
  ohp: 'Жим стоя',
  row: 'Тяга в наклоне',
  pulldown: 'Тяга блока',
  incline_press: 'Жим наклонный',
  sumo: 'Сумо',
  biceps: 'Бицепс',
};
const PATTERN_RU: Record<string, string> = {
  squat: 'Присед',
  hinge: 'Наклон',
  horizontal_push: 'Жим горизонтально',
  horizontal_pull: 'Тяга горизонтально',
  vertical_push: 'Жим вертикально',
  vertical_pull: 'Тяга вертикально',
  lunge: 'Выпад',
  carry: 'Перенос',
  rotation: 'Ротация',
  anti_rotation: 'Антиротация',
  accessory: 'Изоляция',
};

const JOINT_GROUP_MATCH: Record<JointId, string[]> = {
  knee: ['legs', 'quads', 'hamstrings'],
  spine: ['back', 'lower_back', 'legs'],
  shoulder: ['chest', 'shoulders', 'delts'],
  elbow: ['arms', 'triceps', 'biceps', 'chest'],
  wrist: ['arms', 'forearms', 'chest'],
  hip: ['legs', 'glutes', 'hamstrings'],
  ankle: ['legs', 'calves'],
  neck: ['shoulders', 'traps', 'back'],
};

function exNames(items: unknown[]): string[] {
  return (items || []).map((e: any) => (typeof e === 'string' ? e : e?.name || String(e || ''))).filter(Boolean);
}

function readInitialSnap(): { joint: JointId; lift: Lift; phasePain: string; weeklySessions: number } {
  let profileDays = 4;
  try {
    const d = Number((getProfile()?.settings as any)?.training?.daysPerWeek);
    if (d >= 2 && d <= 6) profileDays = Math.round(d);
  } catch {
    /* ignore */
  }
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return {
        joint: (s?.joint && s.joint in JOINT_COLOR ? s.joint : 'spine') as JointId,
        lift: (s?.lift || 'squat') as Lift,
        phasePain: typeof s?.phasePain === 'string' ? s.phasePain : '',
        weeklySessions:
          typeof s?.weeklySessions === 'number' && s.weeklySessions >= 2 && s.weeklySessions <= 6
            ? s.weeklySessions
            : profileDays,
      };
    }
  } catch {
    /* ignore */
  }
  return { joint: 'spine', lift: 'squat', phasePain: '', weeklySessions: profileDays };
}

export const JointMasterCard: React.FC = () => {
  const init = useMemo(() => readInitialSnap(), []);
  const [sub, setSub] = useState<'ortho' | 'safety'>('ortho');
  const [joint, setJoint] = useState<JointId>(init.joint);
  const [lift, setLift] = useState<Lift>(init.lift);
  const [phasePain, setPhasePain] = useState<string>(init.phasePain);
  const [videoNote, setVideoNote] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [weekGoal, setWeekGoal] = useState<'strength' | 'hypertrophy' | 'rehab'>('strength');
  const [weeklySessions, setWeeklySessions] = useState<number>(init.weeklySessions);
  const [activeSec, setActiveSec] = useState<string>('sec-joint');
  const [diaryOpen, setDiaryOpen] = useState(false);
  const [jointTick, setJointTick] = useState(0);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({} as any);

  // J-01/J-02/J-03/J-06: миграция legacy-дневника и данные новых виджетов.
  useEffect(() => {
    try {
      migrateLegacyJointPainLog();
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      // Снапшот для Intel-сигналов: кроме выбора «Боль сейчас» (phasePain) кладём
      // числовую боль и сустав из дневника симптомов — иначе читатель
      // `he_joint_master_snap_v1` не видел ни pain, ни painByJoint и бейдж «Боль»
      // в студиях оставался пустым.
      const painJoint = phasePain || joint;
      const entries = loadJointSymptomLog()
        .filter((e) => e.joint === painJoint)
        .sort((a, b) => a.date.localeCompare(b.date));
      const latestPain = entries.length > 0 ? entries[entries.length - 1].pain : undefined;
      localStorage.setItem(
        SNAP_KEY,
        JSON.stringify({
          joint,
          lift,
          phasePain,
          painJoint: phasePain || undefined,
          pain: latestPain,
          weeklySessions,
        }),
      );
      notifyIntelUpdated();
    } catch {
      /* ignore */
    }
  }, [joint, lift, phasePain, weeklySessions, jointTick]);

  // Сбрасываем выбранные коррекции при смене сустава/движения, чтобы не отправить пустой map
  useEffect(() => {
    setSelected({});
  }, [joint, lift]);

  useEffect(() => {
    if (sub !== 'ortho' || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (vis?.target?.id) setActiveSec(vis.target.id);
      },
      { rootMargin: '-18% 0px -68% 0px', threshold: [0, 0.2, 0.6, 1] },
    );
    SECTIONS.forEach((s) => {
      const el = sectionRefs.current[s.id];
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [sub]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    try {
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      /* ignore */
    }
  };

  const diag = useMemo(
    () => jointLoadDiagnosis({ joint, lifts: [lift], currentPain: phasePain ? [phasePain] : [] }),
    [joint, lift, phasePain],
  );
  const opts = diag.options;
  const weekPlan = useMemo(
    () =>
      distributeWeeklyLoad({
        weeklySessions,
        goal: weekGoal,
        volumeCapacity: 1,
        intensityCapacity: 1,
        priScore: 0.5,
        riskLevel: diag.phase === 'acute' ? 'high' : diag.phase === 'subacute' ? 'medium' : 'low',
      }),
    [weeklySessions, weekGoal, diag.phase],
  );

  const highStressList = useMemo(() => {
    const groups = JOINT_GROUP_MATCH[joint] || [];
    return EXERCISE_CATALOG.filter((e) => e.jointStress === 'high' && groups.includes(e.group))
      .slice(0, 3)
      .map((e) => e.name);
  }, [joint]);

  return (
    <div
      className="train-joint tstudio"
      data-studio="joints"
      style={{
        padding: '4px 0 18px',
        color: 'var(--ts-text, var(--text, #f8fafc))',
        maxWidth: 840,
        margin: '0 auto',
      }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Ортопедия и суставы
        </h2>
        <p className="tstudio-stage-sub">
          9 блоков в одном скролле: тепловая карта → анатомия → нагрузка → геометрия → план → прехаб → видео → JSI. Без
          дублей.
        </p>
        <div className="tstudio-row">
          <span
            className="tstudio-status-tag"
            data-tone={diag.phase === 'acute' ? 'danger' : diag.phase === 'subacute' ? 'warn' : 'ok'}
          >
            {diag.phase === 'acute' ? 'острая' : diag.phase === 'subacute' ? 'подострая' : 'норма'}
          </span>
          <span className="tstudio-small tstudio-muted">
            JSI внизу — независимый калькулятор износа (вес×объём×темп×анатомия×фарма). Не диагноз — при острых
            симптомах обратитесь к врачу.
          </span>
        </div>
      </header>

      {/* подвкладки */}
      <div className="tstudio-seg" aria-label="Режим ортопедии" style={{ marginTop: 12 }}>
        {(
          [
            ['ortho', 'Режим детализации'],
            ['safety', 'Быстрый режим'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSub(id)}
            aria-pressed={sub === id}
            className="tstudio-seg-tab"
          >
            {label}
          </button>
        ))}
      </div>

      {sub === 'safety' && (
        <>
          <div
            style={{
              marginTop: 4,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))',
              border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))',
              fontSize: 10,
              color: 'var(--text, #f8fafc)',
              lineHeight: 1.4,
            }}
          >
            Быстрая оценка техники и противопоказаний для выбранного движения. Детальный разбор каждого сустава — во
            вкладке <b style={{ color: ACCENT }}>«Режим детализации»</b> выше.
          </div>
          <ExerciseSafetyPanel />
        </>
      )}

      {sub === 'ortho' && (
        <>
          <section
            id="sec-joint"
            ref={(el) => {
              sectionRefs.current['sec-joint'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div
              style={{
                ...CARD,
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
                borderLeft: `3px solid ${JOINT_COLOR[joint]}`,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: JOINT_COLOR[joint], marginRight: 4 }}>
                Сустав/зона:
              </div>
              {JOINTS.map((j) => {
                const on = joint === j.id;
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setJoint(j.id)}
                    style={{
                      minHeight: 44,
                      padding: '6px 12px',
                      borderRadius: 14,
                      cursor: 'pointer',
                      border: on
                        ? `1px solid ${JOINT_COLOR[j.id]}`
                        : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                      background: on ? 'var(--surface-2, #181d26)' : 'transparent',
                      color: on ? JOINT_COLOR[j.id] : DIM,
                      fontWeight: 700,
                      fontSize: 11,
                      transition: 'all 0.15s',
                    }}
                  >
                    {j.icon} {j.label}
                    {on ? ' ✓' : ''}
                  </button>
                );
              })}
            </div>
            <div
              style={{
                ...CARD,
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
                borderLeft: '3px solid var(--info, #1e90ff)',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--info, #1e90ff)', marginRight: 4 }}>
                Движение:
              </div>
              {(
                ['squat', 'deadlift', 'bench', 'ohp', 'row', 'pulldown', 'incline_press', 'sumo', 'biceps'] as Lift[]
              ).map((l) => {
                const on = lift === l;
                return (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLift(l)}
                    style={{
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      fontSize: 10,
                      border: on
                        ? '1px solid var(--info, #1e90ff)'
                        : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                      background: on ? 'var(--info-soft, rgba(56, 189, 248, 0.14))' : 'transparent',
                      color: on ? 'var(--info, #1e90ff)' : DIM,
                      fontWeight: 700,
                      transition: 'all 0.15s',
                    }}
                  >
                    {LIFT_RU_ALL[l] || l}
                  </button>
                );
              })}
              <div style={{ marginLeft: 4, minWidth: 160 }}>
                <PopupSelect
                  label="Боль сейчас"
                  value={phasePain}
                  options={[
                    { id: '', label: 'Нет боли' },
                    { id: 'spine', label: 'Поясница / спина' },
                    { id: 'shoulder', label: 'Плечо' },
                    { id: 'knee', label: 'Колено' },
                    { id: 'elbow', label: 'Локоть' },
                    { id: 'wrist', label: 'Запястье' },
                    { id: 'hip', label: 'Таз / бедро' },
                    { id: 'ankle', label: 'Голеностоп' },
                    { id: 'neck', label: 'Шея' },
                  ]}
                  onChange={setPhasePain}
                />
              </div>
            </div>
          </section>

          <div className="tstudio-seg" aria-label="Блоки ортопедии">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => scrollTo(s.id)}
                style={{
                  flex: '0 0 auto',
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '6px 12px',
                  borderRadius: 20,
                  cursor: 'pointer',
                  fontSize: 10,
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  border:
                    activeSec === s.id
                      ? `1px solid ${s.accent}`
                      : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  background:
                    activeSec === s.id
                      ? 'var(--surface-2, #181d26)'
                      : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                  color: activeSec === s.id ? s.accent : 'var(--text, #f8fafc)',
                  transition: 'all 0.16s',
                }}
              >
                <span>{s.icon}</span> {s.label}
              </button>
            ))}
          </div>

          <div
            style={{
              ...CARD,
              padding: '10px 12px',
              background: 'var(--surface-2, #181d26)',
              border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
              📑 Оглавление детального режима — 8 блоков, один скролл
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollTo(s.id)}
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    fontSize: 10,
                    fontWeight: 700,
                    border:
                      activeSec === s.id
                        ? `1px solid ${s.accent}`
                        : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                    background:
                      activeSec === s.id
                        ? 'var(--surface-2, #181d26)'
                        : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    color: activeSec === s.id ? s.accent : 'var(--text, #f8fafc)',
                  }}
                >
                  {s.icon} {s.label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.4 }}>
              Нажми на пункт — плавный скролл к блоку. Активный подсвечивается (IntersectionObserver). Сустав/движение
              вверху — единый источник для всех блоков ниже.
            </div>
          </div>

          {/* 1 анатомия */}
          <section
            id="sec-anatomy"
            ref={(el) => {
              sectionRefs.current['sec-anatomy'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div style={{ ...CARD, borderLeft: `3px solid ${JOINT_COLOR[joint]}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: JOINT_COLOR[joint] }}>
                1 · Анатомия риска — {diag.joint.label} {diag.joint.icon}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 4, lineHeight: 1.5 }}>
                {diag.joint.description}
              </div>
              <div style={{ fontSize: 10, color: 'var(--warning, #ffa502)', marginTop: 4 }}>
                Опасные структуры: {diag.joint.dangerous.join(' · ')}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                Связанные движения: {diag.joint.relatedLifts.join(', ')}
              </div>
              {joint === 'spine' && (
                <div
                  style={{
                    marginTop: 6,
                    padding: '6px 8px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--danger-soft, rgba(255, 71, 87, 0.14))',
                    border: '1px solid var(--danger, #ff4757)',
                    color: 'var(--danger, #ff4757)',
                    fontSize: 10,
                  }}
                >
                  🦴 Поясница выделена: диск L4-S1 не терпит округления + сдвиг. Нейтраль + брейсинг + ограничение
                  глубины — база.
                </div>
              )}
              <div
                style={{
                  marginTop: 8,
                  padding: '8px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  fontSize: 10,
                  color: 'var(--text-dim, rgba(248, 250, 252, 0.68))',
                  lineHeight: 1.4,
                }}
              >
                <div style={{ fontWeight: 700, color: JOINT_COLOR[joint] }}>Что добавится при нажатии:</div>
                {(() => {
                  const flow = diag.flows[0];
                  if (flow) {
                    const names = exNames(flow.exercises as unknown[]);
                    return (
                      <>
                        <div>
                          📋 Поток: <b style={{ color: 'var(--text, #f8fafc)' }}>{flow.name}</b> → Упражнения:{' '}
                          <span style={{ color: ACCENT }}>
                            {names.slice(0, 3).join(', ') ||
                              diag.mobilityTests
                                .map((t) => t.title)
                                .slice(0, 2)
                                .join(', ')}
                          </span>
                        </div>
                        <div style={{ marginTop: 4, color: 'var(--text, #f8fafc)' }}>
                          📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → мобильность</b> · Канал{' '}
                          <span style={{ color: ACCENT }}>limiterExerciseMap</span> (`{diag.joint.id}|mobility|{flow.id}
                          `)
                        </div>
                      </>
                    );
                  }
                  return (
                    <>
                      <div>
                        📋 Тесты:{' '}
                        <span style={{ color: ACCENT }}>
                          {diag.mobilityTests
                            .map((t) => t.title)
                            .slice(0, 3)
                            .join(', ') || '—'}
                        </span>
                      </div>
                      <div style={{ marginTop: 4, color: 'var(--text, #f8fafc)' }}>
                        📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → прехаб</b> · Канал{' '}
                        <span style={{ color: ACCENT }}>limiterExerciseMap</span>
                      </div>
                    </>
                  );
                })()}
                <div style={{ marginTop: 4, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                  После нажатия открой ПЛ-авто — блок появится в плане как коррекция подвижности.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const flow = diag.flows[0];
                  if (flow)
                    applyToPlanner({
                      kind: 'limiter',
                      label: `Мобильность ${diag.joint.label}: ${flow.name}`,
                      data: {
                        limiterExerciseMap: {
                          [diag.joint.id + '|mobility|' + flow.id]: exNames(flow.exercises as unknown[]),
                        },
                        limiterProtocolMap: {},
                        limiterDayMap: {},
                      } as any,
                    });
                  else
                    applyToPlanner({
                      kind: 'limiter',
                      label: `Анатомия ${diag.joint.label}: прехаб`,
                      data: {
                        limiterExerciseMap: {
                          [diag.joint.id + '|prehab|anat']: diag.mobilityTests.map((t) => t.title),
                        },
                        limiterProtocolMap: {},
                        limiterDayMap: {},
                      } as any,
                    });
                }}
                style={{
                  marginTop: 8,
                  width: '100%',
                  minHeight: 44,
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  background: JOINT_COLOR[joint],
                  color: 'var(--text, #f8fafc)',
                  fontWeight: 800,
                  fontSize: 11,
                }}
              >
                🛠 Добавить прехаб для {diag.joint.label}
              </button>
            </div>
          </section>

          {/* 2 нагрузка */}
          <section
            id="sec-load"
            ref={(el) => {
              sectionRefs.current['sec-load'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div style={{ ...CARD, borderLeft: `3px solid ${ACCENT}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>
                2 · Текущая нагрузка из плана (нагрузка на сустав)
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                Фаза ортопедии: <b style={{ color: ACCENT }}>{PHASE_RU[diag.phase] || diag.phase}</b> · Разрешено:{' '}
                {diag.allowedPatterns.map((p) => PATTERN_RU[p] || p).join(', ') || '—'} · Заблокировано:{' '}
                <span style={{ color: 'var(--danger, #ff4757)' }}>
                  {diag.blockedPatterns.map((p) => PATTERN_RU[p] || p).join(', ') || 'нет'}
                </span>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                Лимиты амплитуды:{' '}
                {Object.keys(diag.romLimits).length
                  ? Object.entries(diag.romLimits)
                      .map(([k, v]) => `${k} ${v.min}-${v.max}°`)
                      .join(', ')
                  : 'нет'}{' '}
                · Стресс-лимиты:{' '}
                {Object.entries(diag.stressLimits)
                  .slice(0, 3)
                  .map(([k, v]) => `${k}:${v}`)
                  .join(', ')}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                Пример упражнений с высокой нагрузкой на сустав:
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>{highStressList.join(' · ') || '—'}</div>
              <div
                style={{
                  marginTop: 8,
                  padding: '8px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  fontSize: 10,
                  color: 'var(--text-dim, rgba(248, 250, 252, 0.68))',
                  lineHeight: 1.4,
                }}
              >
                <div style={{ fontWeight: 700, color: ACCENT }}>Что добавится при нажатии:</div>
                {diag.blockedPatterns.length ? (
                  <>
                    <div>
                      📋 Паттерны:{' '}
                      <span style={{ color: 'var(--danger, #ff4757)' }}>
                        {diag.blockedPatterns.map((p) => PATTERN_RU[p] || p).join(', ')}
                      </span>{' '}
                      → будут исключены
                    </div>
                    <div style={{ marginTop: 4 }}>
                      📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → блокировка</b> · Канал{' '}
                      <span style={{ color: ACCENT }}>limiterExerciseMap</span> (`{diag.joint.id}|blocked|паттерн`)
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      📋 Ограничений нет — применится <span style={{ color: ACCENT }}>норма объёма ×1.0</span>
                    </div>
                    <div style={{ marginTop: 4 }}>
                      📍 Куда: <b>ПЛ-авто → План → объём</b> · Канал <span style={{ color: ACCENT }}>pri</span>
                    </div>
                  </>
                )}
                <div style={{ marginTop: 4, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                  После нажатия открой ПЛ-авто — изменения отразятся в плане.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (diag.blockedPatterns.length) {
                    const map: Record<string, string[]> = {};
                    diag.blockedPatterns.forEach((p) => {
                      map[diag.joint.id + '|blocked|' + p] = [PATTERN_RU[p] || p];
                    });
                    applyToPlanner({
                      kind: 'limiter',
                      label: `Разгрузка ${diag.joint.label}: ${ruCount(diag.blockedPatterns.length, RU_PATTERNS)}`,
                      data: { limiterExerciseMap: map, limiterProtocolMap: {}, limiterDayMap: {} } as any,
                    });
                  } else {
                    applyToPlanner({
                      kind: 'pri',
                      label: `Статус ${diag.joint.label}: норма`,
                      data: { volumeMult: 1, rirShift: 0 } as any,
                    });
                  }
                }}
                style={{
                  marginTop: 8,
                  width: '100%',
                  minHeight: 44,
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  background: ACCENT,
                  color: 'var(--accent-contrast, #06281c)',
                  fontWeight: 800,
                  fontSize: 11,
                }}
              >
                {diag.blockedPatterns.length
                  ? `🛠 Разгрузить ${diag.joint.label} — исключить ${ruCount(diag.blockedPatterns.length, RU_PATTERNS)}`
                  : `✓ ${diag.joint.label}: ограничений нет — применить норму`}
              </button>
            </div>
          </section>

          {/* 3 геометрия → сустав */}
          <section
            id="sec-geo"
            ref={(el) => {
              sectionRefs.current['sec-geo'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div style={{ ...CARD, borderLeft: `3px solid ${JOINT_COLOR[joint]}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: JOINT_COLOR[joint] }}>
                3 · Геометрия → нагрузка на {diag.joint.label}
              </div>
              {opts.length === 0 ? (
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                  Нет специфичных опций — используйте технику из JointMaster жима/приседа.
                </div>
              ) : (
                opts.map((o) => {
                  const sel = selected[o.id] ?? [];
                  return (
                    <div
                      key={o.id}
                      style={{
                        marginTop: 8,
                        padding: 8,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                        border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                      }}
                    >
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                        {o.label}{' '}
                        <span
                          style={{
                            fontSize: 10,
                            color:
                              o.level === 'critical'
                                ? 'var(--danger, #ff4757)'
                                : o.level === 'high'
                                  ? 'var(--warning, #ffa502)'
                                  : DIM,
                            border: `1px solid ${o.level === 'critical' ? 'var(--danger, #ff4757)' : 'var(--border-subtle, rgba(255, 255, 255, 0.08))'}`,
                            padding: '1px 5px',
                            borderRadius: 4,
                            marginLeft: 6,
                          }}
                        >
                          {LEVEL_RU[o.level] || o.level}
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>{o.description}</div>
                      <div style={{ fontSize: 10, color: JOINT_COLOR[joint], marginTop: 3 }}>📋 {o.method}</div>
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>🧠 {o.rationale}</div>
                      <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {o.assistance.map((name) => {
                          const on = sel.includes(name);
                          return (
                            <button
                              key={name}
                              type="button"
                              onClick={() => {
                                setSelected((cur) => {
                                  const curSel = cur[o.id] ?? [];
                                  const next = on ? curSel.filter((x) => x !== name) : [...curSel, name];
                                  return { ...cur, [o.id]: next };
                                });
                              }}
                              style={{
                                minHeight: 44,
                                padding: '6px 10px',
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                cursor: 'pointer',
                                fontSize: 10,
                                border: on
                                  ? `1px solid ${JOINT_COLOR[joint]}`
                                  : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                                background: on ? 'var(--surface-2, #181d26)' : 'transparent',
                                color: on ? JOINT_COLOR[joint] : DIM,
                              }}
                            >
                              {name}
                              {on ? ' ✓' : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
              <button
                type="button"
                disabled={opts.length === 0}
                onClick={() => {
                  if (opts.length === 0) return;
                  const map: Record<string, string[]> = {};
                  let total = 0;
                  for (const o of opts) {
                    const picked = selected[o.id];
                    if (picked && picked.length > 0) {
                      map[o.id] = picked;
                      total += picked.length;
                    }
                  }
                  if (total === 0) {
                    for (const o of opts) {
                      if (o.assistance?.length > 0) {
                        map[o.id] = [o.assistance[0]];
                        total += 1;
                      }
                    }
                  }
                  if (total === 0) return;
                  const limiterExerciseMap: Record<string, string[]> = {};
                  const limiterProtocolMap: Record<string, { protocol: any; category: string }> = {};
                  for (const o of opts) {
                    if (map[o.id]?.length) {
                      const k = `${o.joint}|joint|${o.id}`;
                      limiterExerciseMap[k] = map[o.id];
                      limiterProtocolMap[k] = { protocol: o.protocol as any, category: 'joint' };
                    }
                  }
                  applyToPlanner({
                    kind: 'limiter',
                    label: `Сустав ${diag.joint.label}: ${total} корр.`,
                    data: { limiterExerciseMap, limiterProtocolMap, limiterDayMap: {} } as any,
                  });
                }}
                style={{
                  marginTop: 8,
                  width: '100%',
                  minHeight: 44,
                  border: 'none',
                  borderRadius: 8,
                  cursor: opts.length === 0 ? 'not-allowed' : 'pointer',
                  background: opts.length === 0 ? 'var(--surface-2, #181d26)' : ACCENT,
                  color:
                    opts.length === 0
                      ? 'var(--text-muted, rgba(248, 250, 252, 0.58))'
                      : 'var(--accent-contrast, #06281c)',
                  fontWeight: 800,
                  fontSize: 11,
                }}
              >
                🛠 Добавить коррекции в PL-авто (
                {Object.values(selected).reduce((a, b) => a + b.length, 0) || opts.length} авт.)
              </button>
            </div>
          </section>

          {/* 4 прехаб */}
          <section
            id="sec-prehab"
            ref={(el) => {
              sectionRefs.current['sec-prehab'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div style={{ ...CARD, borderLeft: '3px solid var(--accent-purple, #a78bfa)' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                4 · Прехаб / мобильность для {diag.joint.label}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.4 }}>
                Выбери тесты и потоки — добавятся в ПЛ-авто как прехаб.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
                {diag.mobilityTests.slice(0, 4).map((t) => (
                  <div
                    key={t.id}
                    style={{
                      padding: '8px',
                      borderRadius: 8,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--accent-purple, #a78bfa)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 10, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}>
                      {t.title}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>тест мобильности</div>
                  </div>
                ))}
              </div>
              {diag.weakest.length > 0 && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px',
                    borderRadius: 8,
                    background: 'var(--danger-soft, rgba(255, 71, 87, 0.14))',
                    border: '1px solid var(--danger, #ff4757)',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--danger, #ff4757)' }}>
                    Слабые зоны (последняя оценка):
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                    {diag.weakest.map((w) => `${w.test.title} ${w.score}/2`).join(' · ')}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const map: Record<string, string[]> = {};
                      diag.weakest.forEach((w) => {
                        map[diag.joint.id + '|weak|' + w.test.id] = [w.test.title];
                      });
                      applyToPlanner({
                        kind: 'limiter',
                        label: `Прехаб слабых ${diag.joint.label}: ${ruCount(diag.weakest.length, RU_TESTS)}`,
                        data: { limiterExerciseMap: map, limiterProtocolMap: {}, limiterDayMap: {} } as any,
                      });
                    }}
                    style={{
                      marginTop: 6,
                      width: '100%',
                      minHeight: 44,
                      border: 'none',
                      borderRadius: 6,
                      cursor: 'pointer',
                      background: 'var(--danger, #ff4757)',
                      color: 'var(--text, #f8fafc)',
                      fontWeight: 700,
                      fontSize: 11,
                    }}
                  >
                    🛠 Добавить прехаб для слабых
                  </button>
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6, marginTop: 8 }}>
                {diag.flows.slice(0, 2).map((f) => {
                  const names = exNames(f.exercises as unknown[]);
                  return (
                    <div
                      key={f.id}
                      style={{
                        padding: '8px',
                        borderRadius: 8,
                        background: 'var(--info-soft, rgba(56, 189, 248, 0.14))',
                        border: '1px solid var(--info, #1e90ff)',
                      }}
                    >
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--info, #1e90ff)' }}>{f.name}</div>
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                        {names.slice(0, 2).join(' · ') || 'поток мобильности'}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          applyToPlanner({
                            kind: 'limiter',
                            label: `Поток ${f.name} для ${diag.joint.label}`,
                            data: {
                              limiterExerciseMap: {
                                [diag.joint.id + '|flow|' + f.id]: names.length ? names : [f.name],
                              },
                              limiterProtocolMap: {},
                              limiterDayMap: {},
                            } as any,
                          })
                        }
                        style={{
                          marginTop: 6,
                          width: '100%',
                          minHeight: 44,
                          border: 'none',
                          borderRadius: 6,
                          cursor: 'pointer',
                          background: 'var(--info, #1e90ff)',
                          color: 'var(--accent-contrast, #06281c)',
                          fontWeight: 700,
                          fontSize: 11,
                        }}
                      >
                        + Добавить поток
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  const map: Record<string, string[]> = {};
                  diag.mobilityTests.forEach((t) => {
                    map[diag.joint.id + '|mobility|' + t.id] = [t.title];
                  });
                  diag.flows.forEach((f) => {
                    const names = exNames(f.exercises as unknown[]);
                    map[diag.joint.id + '|flow|' + f.id] = names.length ? names : [f.name];
                  });
                  applyToPlanner({
                    kind: 'limiter',
                    label: `Весь прехаб ${diag.joint.label}: ${ruCount(diag.mobilityTests.length + diag.flows.length, RU_BLOCKS)}`,
                    data: { limiterExerciseMap: map, limiterProtocolMap: {}, limiterDayMap: {} } as any,
                  });
                }}
                style={{
                  marginTop: 8,
                  width: '100%',
                  minHeight: 44,
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  background: 'var(--accent-purple, #a78bfa)',
                  color: 'var(--text, #f8fafc)',
                  fontWeight: 800,
                  fontSize: 11,
                }}
              >
                🛠 Добавить весь прехаб для {diag.joint.label}
              </button>
              <div
                style={{
                  marginTop: 6,
                  padding: '6px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                  fontSize: 10,
                  color: 'var(--text-dim, rgba(248, 250, 252, 0.68))',
                  lineHeight: 1.3,
                }}
              >
                📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → прехаб/мобильность</b>.
              </div>
            </div>
          </section>

          {/* 4b недельный план нагрузки */}
          <section
            id="sec-week"
            ref={(el) => {
              sectionRefs.current['sec-week'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div style={{ ...CARD, borderLeft: '3px solid var(--accent, #00e68a)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>4b · Недельный план (нагрузка)</div>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                  {(['strength', 'hypertrophy', 'rehab'] as const).map((g) => {
                    const on = weekGoal === g;
                    const ru = g === 'strength' ? 'Сила' : g === 'hypertrophy' ? 'Масса' : 'Реабилитация';
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setWeekGoal(g)}
                        style={{
                          minHeight: 44,
                          padding: '6px 10px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          fontSize: 10,
                          fontWeight: 700,
                          border: on
                            ? '1px solid var(--accent, #00e68a)'
                            : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                          background: on ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'transparent',
                          color: on ? 'var(--accent, #00e68a)' : DIM,
                        }}
                      >
                        {ru}
                      </button>
                    );
                  })}
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginLeft: 4 }}>Сессий:</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[2, 3, 4, 5, 6].map((n) => {
                      const on = weeklySessions === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setWeeklySessions(n)}
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            padding: '6px',
                            borderRadius: 8,
                            cursor: 'pointer',
                            fontSize: 11,
                            fontWeight: 700,
                            border: on
                              ? '1px solid var(--accent, #00e68a)'
                              : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                            background: on ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'transparent',
                            color: on ? 'var(--accent, #00e68a)' : DIM,
                          }}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
                Фаза: <b style={{ color: ACCENT }}>{PHASE_RU[diag.phase] || diag.phase}</b> · Риск:{' '}
                {weekPlan.warnings.join(' · ') || 'нет'} · Тяжёлых дней: {weekPlan.hardDays} · Сессий: {weeklySessions}{' '}
                · Синхр. с движком ✓
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                Равномерное распределение — тренировки разнесены по неделе, без 4-дневного блока подряд. Объём
                синхронизирован с риском (acute −40%).
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4, marginTop: 6 }}>
                {weekPlan.weekPlan.map((d) => (
                  <div
                    key={d.day}
                    style={{
                      padding: '6px 3px',
                      borderRadius: 6,
                      background:
                        d.difficulty === 'hard'
                          ? 'var(--danger-soft, rgba(255, 71, 87, 0.14))'
                          : d.difficulty === 'medium'
                            ? 'var(--warn-soft, rgba(255, 165, 2, 0.14))'
                            : d.difficulty === 'light'
                              ? 'var(--info-soft, rgba(56, 189, 248, 0.14))'
                              : d.difficulty === 'rehab'
                                ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))'
                                : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                      border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>Д{d.day}</div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                      {d.difficulty === 'off' ? '—' : `О${d.volumeTarget}`}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                      {DIFF_RU[d.difficulty] || d.focus}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                      {d.intensityTarget ? `${Math.round(d.intensityTarget * 100)}%` : ''}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const hard = weekPlan.hardDays;
                  const volMult = diag.phase === 'acute' ? 0.6 : hard >= 4 ? 0.85 : 0.9;
                  applyToPlanner({
                    kind: 'pri',
                    label: `Ортопедия неделя: ${weeklySessions} сесс., ${hard} тяж. (×${volMult})`,
                    data: { volumeMult: volMult, rirShift: diag.phase === 'acute' ? 2 : 0 } as any,
                  });
                }}
                style={{
                  marginTop: 8,
                  width: '100%',
                  minHeight: 44,
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  background: 'var(--accent, #00e68a)',
                  color: 'var(--accent-contrast, #06281c)',
                  fontWeight: 800,
                  fontSize: 11,
                }}
              >
                🛠 Применить недельный план к планировщику
              </button>
            </div>
          </section>

          {/* 4c Таймлайн возврата к нагрузке (Return-to-Load, 4 фазы) */}
          <div style={{ ...CARD, borderLeft: '3px solid var(--info, #1e90ff)' }} data-testid="joint-rtl-timeline">
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--info, #1e90ff)', marginBottom: 6 }}>
              🧭 Возврат к нагрузке (4 фазы)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {[
                { key: 'acute', label: '1. Разгрузка', desc: 'Боль ≥6 · −40% объёма, стоп триггеров' },
                { key: 'subacute', label: '2. Изометрия', desc: 'Боль 3–5 · 30–45с удержания' },
                { key: 'chronic', label: '3. Контроль', desc: 'Боль ≤2 · медленный темп 3-1-1-0' },
                { key: 'maintenance', label: '4. Возврат', desc: 'Боль 0–1 · полная нагрузка' },
              ].map((ph) => {
                const active = diag.phase === ph.key;
                return (
                  <div
                    key={ph.key}
                    style={{
                      padding: '6px 6px',
                      borderRadius: 8,
                      border: `1px solid ${active ? 'var(--info, #1e90ff)' : 'var(--border-subtle, rgba(255, 255, 255, 0.08))'}`,
                      background: active
                        ? 'var(--info-soft, rgba(56, 189, 248, 0.14))'
                        : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: active ? 'var(--info, #1e90ff)' : 'var(--text, #f8fafc)',
                      }}
                    >
                      {active ? '● ' : ''}
                      {ph.label}
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: 'var(--text, #f8fafc)',
                        opacity: 0.85,
                        lineHeight: 1.25,
                        marginTop: 2,
                      }}
                    >
                      {ph.desc}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4d Тренд боли за 14 дней (0–10) */}
          <JointPainTrendCard
            joint={joint}
            jointLabel={diag.joint.label}
            tick={jointTick}
            onHighPain={() => setPhasePain(joint)}
          />

          {/* J-01/J-02/J-03/J-06: дневник симптомов, протоколы, тесты, отчёт */}
          <section
            id="sec-diary"
            ref={(el) => {
              sectionRefs.current['sec-diary'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <Worksheet label="Дневник симптомов" desc="Боль, отёк, ROM L/R, заметка · не диагноз">
              <div className="tstudio-row">
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => setDiaryOpen(true)}>
                  Записать симптом
                </button>
                {(() => {
                  const trend = jointSymptomTrend(joint, 14);
                  return (
                    <span className="tstudio-small tstudio-muted">
                      {trend.entries.length
                        ? `Записей: ${trend.entries.length} · боль ${trend.latestPain ?? '—'}/10${
                            trend.delta7 != null ? ` (Δ7 ${trend.delta7 > 0 ? '+' : ''}${trend.delta7})` : ''
                          } · тренд: ${
                            trend.trend === 'improving'
                              ? 'улучшение'
                              : trend.trend === 'worsening'
                                ? 'ухудшение'
                                : trend.trend === 'stable'
                                  ? 'стабильно'
                                  : 'нет данных'
                          }`
                        : 'Записей пока нет — добавьте первый чек-ин'}
                    </span>
                  );
                })()}
              </div>
            </Worksheet>
            <Worksheet
              label="Авторегуляция по боли"
              desc="J-04: регрессия, замена, делод и смену фазы — применить в план; красные флаги не скрываются"
            >
              <PainResponseCard tick={jointTick} onChanged={() => setJointTick((t) => t + 1)} />
            </Worksheet>
            <StudioGymSummaryCard />
            <Worksheet label="Протоколы" desc="Прехаб и мобильность: отметить выполнение или добавить в план">
              {getProtocolsForJoint(joint)
                .slice(0, 2)
                .map((p) => {
                  const adh = protocolAdherence(p.id);
                  const today = localIsoDate();
                  return (
                    <ProtocolCard
                      key={p.id}
                      protocol={p}
                      adherence={adh}
                      doneToday={adh.lastDone === today}
                      onMarkDone={(id) => {
                        saveProtocolCompletion({ date: today, protocolId: id, done: true });
                        setJointTick((t) => t + 1);
                      }}
                      onSchedule={(id) => {
                        const days = buildWeeklyProtocolPlan([id]);
                        const map: Record<string, string[]> = {};
                        days.forEach((d) => {
                          const def = PROTOCOL_LIBRARY.find((x) => x.id === id);
                          if (def) map[`${joint}|protocol|${id}|${d.date}`] = def.exercises.map((e) => e.name);
                        });
                        try {
                          applyToPlanner({
                            kind: 'limiter',
                            label: `Протокол ${p.title}`,
                            data: { limiterExerciseMap: map, limiterProtocolMap: {}, limiterDayMap: {} } as any,
                          });
                        } catch {
                          /* ignore */
                        }
                      }}
                    />
                  );
                })}
            </Worksheet>
            <Worksheet label="Тесты и ретесты" desc="Батарея тестов по суставам, ROM L/R и динамика">
              <TestBatteryTable
                tests={TEST_BATTERY}
                results={loadTestResults()}
                onSaveResult={(r) => {
                  saveTestResult(r);
                  setJointTick((t) => t + 1);
                }}
                onExplain={() => scrollTo('sec-jsi')}
              />
            </Worksheet>
            <Worksheet label="Отчёт врачу / тренеру" desc="Текст или JSON: симптомы, тесты, протоколы">
              <JointReportActions
                onCopyText={() => {
                  const text = buildJointReportText({
                    symptoms: loadJointSymptomLog(),
                    tests: loadTestResults(),
                    protocols: { journal: loadProtocolJournal(), protocols: PROTOCOL_LIBRARY },
                  });
                  try {
                    void navigator.clipboard?.writeText(text);
                  } catch {
                    /* clipboard может быть недоступен */
                  }
                  try {
                    (window as any).showToast?.('Отчёт скопирован', 'success');
                  } catch {
                    /* ignore */
                  }
                }}
                onDownloadJson={() => {
                  const json = buildJointReportJson({
                    symptoms: loadJointSymptomLog(),
                    tests: loadTestResults(),
                    protocols: { journal: loadProtocolJournal(), protocols: PROTOCOL_LIBRARY },
                  });
                  try {
                    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `joint-report-${localIsoDate()}.json`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  } catch {
                    /* ignore */
                  }
                }}
                onDownloadText={() => {
                  const text = buildJointReportText({
                    symptoms: loadJointSymptomLog(),
                    tests: loadTestResults(),
                    protocols: { journal: loadProtocolJournal(), protocols: PROTOCOL_LIBRARY },
                  });
                  try {
                    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    a.download = `joint-report-${localIsoDate()}.txt`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                  } catch {
                    /* ignore */
                  }
                }}
                onPrint={() => {
                  try {
                    const text = buildJointReportText({
                      symptoms: loadJointSymptomLog(),
                      tests: loadTestResults(),
                      protocols: { journal: loadProtocolJournal(), protocols: PROTOCOL_LIBRARY },
                    });
                    const w = window.open('', '_blank');
                    if (w) {
                      // Текст отчёта содержит пользовательские заметки — экранируем
                      // HTML-спецсимволы, чтобы print-окно не интерпретировало их как разметку.
                      const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                      w.document.write(`<pre style="white-space:pre-wrap;font:14px/1.5 monospace">${escaped}</pre>`);
                      w.document.close();
                      w.print();
                    }
                  } catch {
                    /* ignore */
                  }
                }}
              />
            </Worksheet>
          </section>
          <JointDiarySheet
            open={diaryOpen}
            onClose={() => setDiaryOpen(false)}
            initial={{ date: localIsoDate(), joint, pain: 2 }}
            joints={JOINTS.map((j) => ({ id: j.id, label: j.label }))}
            redFlags={(() => {
              const latest = loadJointSymptomLog()
                .filter((e) => e.joint === joint)
                .sort((a, b) => a.date.localeCompare(b.date))
                .slice(-1)[0];
              return latest ? detectJointRedFlags(latest) : [];
            })()}
            onSave={(draft) => {
              const entry: JointSymptomEntry = {
                date: draft.date,
                joint: draft.joint,
                pain: draft.pain,
                swelling: draft.swelling,
                stiffness: draft.stiffness,
                romLeft: draft.romLeft,
                romRight: draft.romRight,
                morningPain: draft.morningPain,
                note: draft.note,
              };
              saveJointSymptomEntry(entry);
              try {
                const map = buildPainLogMapFromSymptoms(loadJointSymptomLog());
                localStorage.setItem('he_joint_pain_log_v1', JSON.stringify(map));
              } catch {
                /* ignore */
              }
              setJointTick((t) => t + 1);
              setDiaryOpen(false);
              notifyIntelUpdated();
            }}
          />

          {/* 5 видео гид */}
          <section
            id="sec-video"
            ref={(el) => {
              sectionRefs.current['sec-video'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div style={{ ...CARD, borderLeft: '3px solid var(--warning, #ffa502)' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--warning, #ffa502)', marginBottom: 6 }}>
                5 · Видео-гид ракурса
              </div>
              <VideoHubLinkCard
                sport="ortho"
                lift={lift}
                returnTab="joints_ortho"
                returnLabel="Суставы и ортопедию"
                onSyncResult={(r) => {
                  if (r.measured) {
                    const parts = [
                      r.barVelocity != null ? `${r.barVelocity.toFixed(2)} м/с` : '',
                      r.barXLoopCm != null ? `xLoop ${r.barXLoopCm} см` : '',
                      r.elbowAvgDeg != null && r.elbowAvgDeg > 0 ? `локти ${r.elbowAvgDeg}°` : '',
                      r.stickingPhase ? `срыв: ${r.stickingPhase}` : '',
                    ].filter(Boolean);
                    setVideoNote(`🎥 Видео разобрано: ${parts.join(' · ')}`);
                  }
                }}
              />
              {videoNote && (
                <div style={{ marginTop: 6, fontSize: 11, color: 'var(--success, #2ed573)', fontWeight: 700 }}>
                  {videoNote}
                </div>
              )}
            </div>
          </section>

          {/* 0 ИСИ */}
          <section
            id="sec-jsi"
            ref={(el) => {
              sectionRefs.current['sec-jsi'] = el;
            }}
            style={{ scrollMarginTop: 56 }}
          >
            <div
              style={{
                padding: 8,
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--danger-soft, rgba(255, 71, 87, 0.14))',
                border: '1px solid var(--danger-soft, rgba(255, 71, 87, 0.14))',
                marginTop: 8,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--danger, #ff4757)' }}>
                0 · ИСИ — тепловая карта износа сустава (ввод → карта)
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                Вес × объём × темп × геометрия × фарма × боль → персональный индекс по каждому суставу + тюнинг +
                нутрицевтики.
              </div>
            </div>
            <JointJsiCalculatorCard />
          </section>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
            <button
              type="button"
              onClick={() => scrollTo('sec-joint')}
              style={{
                minHeight: 44,
                padding: '8px 16px',
                borderRadius: 20,
                border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
                background: 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ↑ К началу
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default JointMasterCard;
