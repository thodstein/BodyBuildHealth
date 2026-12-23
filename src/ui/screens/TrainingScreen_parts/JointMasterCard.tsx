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
import { VideoCaptureCard } from './VideoCaptureCard';
import { distributeWeeklyLoad } from '../../../engines/orthopedic-load-engines';
import { applyToPlanner } from './planner-bridge';
import { JointJsiCalculatorCard } from './JointJsiCalculatorCard';
import { ExerciseSafetyPanel } from '../SRCBBScreen_parts/ExerciseSafetyPanel';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import { localIsoDate } from '../../../core/local-date';

const PAIN_LOG_KEY = 'he_joint_pain_log_v1';
type PainLogEntry = { date: string; pain: number };
function readPainLog(): Record<string, PainLogEntry[]> {
  try {
    const raw = localStorage.getItem(PAIN_LOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, PainLogEntry[]>;
    }
  } catch { /* ignore */ }
  return {};
}

const JointPainTrendCard: React.FC<{ joint: JointId; jointLabel: string; onHighPain?: () => void }> = ({ joint, jointLabel, onHighPain }) => {
  const [logMap, setLogMap] = useState<Record<string, PainLogEntry[]>>(() => readPainLog());
  const [draftPain, setDraftPain] = useState<number>(2);
  const entries = useMemo(() => {
    const arr = Array.isArray(logMap[joint]) ? logMap[joint] : [];
    return [...arr].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  }, [logMap, joint]);

  const handleSavePain = () => {
    const today = localIsoDate();
    const prev = Array.isArray(logMap[joint]) ? logMap[joint] : [];
    const filtered = prev.filter((e) => e.date !== today);
    const nextArr = [...filtered, { date: today, pain: draftPain }]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
    const nextMap = { ...logMap, [joint]: nextArr };
    setLogMap(nextMap);
    try {
      localStorage.setItem(PAIN_LOG_KEY, JSON.stringify(nextMap));
      notifyIntelUpdated();
    } catch { /* ignore */ }
    if (draftPain >= 6 && onHighPain) onHighPain();
  };

  const latest = entries[entries.length - 1] ?? null;
  const weekRef = entries.length >= 2 ? entries[Math.max(0, entries.length - 7)] : null;
  const delta7 = latest && weekRef ? latest.pain - weekRef.pain : 0;
  const alertHigh = (latest !== null && latest.pain >= 6) || delta7 >= 2;
  const painColor = (p: number) => (p >= 6 ? '#f43f5e' : p >= 3 ? '#f59e0b' : '#4ade80');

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
    <div style={{ padding: 12, borderRadius: 14, background: 'rgba(24,24,27,0.42)', border: `1px solid ${alertHigh ? 'rgba(244,63,94,0.4)' : 'rgba(255,255,255,0.07)'}`, borderLeft: `3px solid ${alertHigh ? '#f43f5e' : '#38bdf8'}`, marginTop: 8, backdropFilter: 'blur(12px)' as any }} data-testid="joint-pain-trend">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: alertHigh ? '#fda4af' : '#38bdf8' }}>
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
                minHeight: 44, minWidth: 44, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: 800,
                border: on ? `1px solid ${col}` : '1px solid rgba(255,255,255,0.12)',
                background: on ? `${col}26` : 'rgba(255,255,255,0.04)',
                color: on ? col : '#fff',
              }}
            >
              {val}
            </button>
          );
        })}
        <button
          type="button"
          onClick={handleSavePain}
          style={{ minHeight: 44, padding: '6px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 800, border: '1px solid rgba(0,230,138,0.45)', background: 'rgba(0,230,138,0.16)', color: '#00e68a', marginLeft: 'auto' }}
        >
          ＋ Записать сегодня
        </button>
      </div>
      {entries.length > 0 ? (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: 'block', background: 'rgba(255,255,255,0.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
          <line x1={PAD} y1={H - PAD - (6 / 10) * (H - PAD * 2)} x2={W - PAD} y2={H - PAD - (6 / 10) * (H - PAD * 2)} stroke="rgba(244,63,94,0.35)" strokeDasharray="3 3" strokeWidth={1} />
          {pts.length >= 2 && <polyline points={line} fill="none" stroke="#38bdf8" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {pts.map((p) => (
            <circle key={p.date} cx={p.x} cy={p.y} r={3.5} fill={painColor(p.pain)} stroke="#09090b" strokeWidth={1} />
          ))}
        </svg>
      ) : (
        <div style={{ fontSize: 10, color: '#fff', opacity: 0.7, padding: '6px 0' }}>
          Отметьте уровень боли (0–10) и нажмите «Записать сегодня», чтобы отслеживать динамику за 14 дней.
        </div>
      )}
      {alertHigh && (
        <div role="alert" style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'rgba(244,63,94,0.14)', border: '1px solid rgba(244,63,94,0.35)', fontSize: 10, fontWeight: 700, color: '#fda4af', lineHeight: 1.4 }}>
          🚨 Рост боли: переключитесь на фазу 1 «Разгрузка» и −40% объёма
        </div>
      )}
    </div>
  );
};

const SNAP_KEY = 'he_joint_master_snap_v1';
const CARD: React.CSSProperties = { padding: 12, borderRadius: 14, background: 'rgba(24,24,27,0.42)', border: '1px solid rgba(255,255,255,0.07)', marginTop: 8, backdropFilter: 'blur(12px)' as any };
const DIM = '#ffffff';
const ACCENT = '#f43f5e';
const SECTIONS: Array<{ id: string; label: string; icon: string; accent: string }> = [
  { id: 'sec-joint', label: 'Сустав', icon: '🦴', accent: '#f43f5e' },
  { id: 'sec-anatomy', label: '1 Анатомия', icon: '🧬', accent: '#f43f5e' },
  { id: 'sec-load', label: '2 Нагрузка', icon: '📊', accent: '#f43f5e' },
  { id: 'sec-geo', label: '3 Геометрия', icon: '📐', accent: '#38bdf8' },
  { id: 'sec-prehab', label: '4 Прехаб', icon: '🧘', accent: '#a78bfa' },
  { id: 'sec-week', label: '4b Неделя', icon: '📅', accent: '#00e68a' },
  { id: 'sec-video', label: '5 Видео', icon: '🎥', accent: '#f59e0b' },
  { id: 'sec-jsi', label: '0 JSI', icon: '🔥', accent: '#f43f5e' },
];
const JOINT_COLOR: Record<JointId, string> = { shoulder: '#f43f5e', elbow: '#fb923c', wrist: '#facc15', spine: '#ef4444', hip: '#a78bfa', knee: '#38bdf8', ankle: '#4ade80', neck: '#f472b6' };
const LEVEL_RU: Record<string, string> = { critical: 'Критично', high: 'Высокий', moderate: 'Средний', medium: 'Средний', low: 'Низкий', none: 'Нет' };
const PHASE_RU: Record<string, string> = { acute: 'Острая', subacute: 'Подострая', chronic: 'Хроническая', normal: 'Норма', stable: 'Стабильная' };
const DIFF_RU: Record<string, string> = { hard: 'Тяжёлая', medium: 'Средняя', light: 'Лёгкая', off: 'Отдых' };
const LIFT_RU_ALL: Record<string, string> = { squat: 'Присед', deadlift: 'Становая (классика)', bench: 'Жим лёжа', ohp: 'Жим стоя', row: 'Тяга в наклоне', pulldown: 'Тяга блока', incline_press: 'Жим наклонный', sumo: 'Сумо', biceps: 'Бицепс' };
const PATTERN_RU: Record<string, string> = { squat: 'Присед', hinge: 'Наклон', horizontal_push: 'Жим горизонтально', horizontal_pull: 'Тяга горизонтально', vertical_push: 'Жим вертикально', vertical_pull: 'Тяга вертикально', lunge: 'Выпад', carry: 'Перенос', rotation: 'Ротация', anti_rotation: 'Антиротация', accessory: 'Изоляция' };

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
  return (items || [])
    .map((e: any) => (typeof e === 'string' ? e : e?.name || String(e || '')))
    .filter(Boolean);
}

function readInitialSnap(): { joint: JointId; lift: Lift; phasePain: string; weeklySessions: number } {
  let profileDays = 4;
  try {
    const d = Number((getProfile()?.settings as any)?.training?.daysPerWeek);
    if (d >= 2 && d <= 6) profileDays = Math.round(d);
  } catch { /* ignore */ }
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return {
        joint: (s?.joint && s.joint in JOINT_COLOR ? s.joint : 'spine') as JointId,
        lift: (s?.lift || 'squat') as Lift,
        phasePain: typeof s?.phasePain === 'string' ? s.phasePain : '',
        weeklySessions: typeof s?.weeklySessions === 'number' && s.weeklySessions >= 2 && s.weeklySessions <= 6 ? s.weeklySessions : profileDays,
      };
    }
  } catch { /* ignore */ }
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
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({} as any);

  useEffect(() => {
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify({ joint, lift, phasePain, weeklySessions }));
      notifyIntelUpdated();
    } catch { /* ignore */ }
  }, [joint, lift, phasePain, weeklySessions]);

  // Сбрасываем выбранные коррекции при смене сустава/движения, чтобы не отправить пустой map
  useEffect(() => {
    setSelected({});
  }, [joint, lift]);

  useEffect(() => {
    if (sub !== 'ortho' || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (vis?.target?.id) setActiveSec(vis.target.id);
    }, { rootMargin: '-18% 0px -68% 0px', threshold: [0, 0.2, 0.6, 1] });
    SECTIONS.forEach((s) => { const el = sectionRefs.current[s.id]; if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [sub]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    try {
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch { /* ignore */ }
  };

  const diag = useMemo(() => jointLoadDiagnosis({ joint, lifts: [lift], currentPain: phasePain ? [phasePain] : [] }), [joint, lift, phasePain]);
  const opts = diag.options;
  const weekPlan = useMemo(
    () => distributeWeeklyLoad({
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
    return EXERCISE_CATALOG
      .filter((e) => e.jointStress === 'high' && groups.includes(e.group))
      .slice(0, 3)
      .map((e) => e.name);
  }, [joint]);

  return (
    <div className="train-joint" style={{ padding: '10px 8px 18px', color: '#fff', maxWidth: 760, margin: '0 auto' }}>
      <div style={{ ...CARD, padding: '14px 14px 12px', background: 'linear-gradient(135deg,rgba(244,63,94,0.10),rgba(168,85,247,0.07))', border: '1px solid rgba(244,63,94,0.18)', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: -18, right: -18, width: 110, height: 110, borderRadius: 110, background: 'radial-gradient(circle,rgba(244,63,94,0.14),transparent 70%)', pointerEvents: 'none' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#f43f5e,#e11d48)', color: '#fff', fontWeight: 900, fontSize: 16 }}>🦴</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#fff', lineHeight: 1 }}>Ортопедия и суставы</div>
            <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.3 }}>9 блоков в одном скролле: тепловая карта → анатомия → нагрузка → геометрия → план → прехаб → видео → JSI. Без дублей.</div>
          </div>
          <span style={{ fontSize: 10, padding: '4px 8px', borderRadius: 20, background: 'rgba(244,63,94,0.12)', border: '1px solid rgba(244,63,94,0.22)', color: ACCENT, fontWeight: 800, whiteSpace: 'nowrap' }}>{diag.phase === 'acute' ? 'острая' : diag.phase === 'subacute' ? 'подострая' : 'норма'}</span>
        </div>
        <div style={{ fontSize: 10, color: '#fff', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: '8px 10px', lineHeight: 1.45 }}>
          <b style={{ color: '#fff' }}>Как работает:</b> выбери сустав/движение/боль — все 9 блоков ниже пересчитаются от одного диагноза. <span style={{ color: ACCENT }}>JSI</span> внизу — независимый калькулятор износа (вес×объём×темп×анатомия×фарма).
        </div>
      </div>

      {/* подвкладки */}
      <div style={{ display: 'flex', gap: 6, marginTop: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        {([['ortho', '📋 Режим детализации'], ['safety', '⚡ Быстрый режим']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSub(id)}
            aria-pressed={sub === id}
            style={{
              minHeight: 44, padding: '8px 14px', borderRadius: 10, cursor: 'pointer', fontSize: 11, fontWeight: 800,
              border: sub === id ? `1px solid ${ACCENT}` : '1px solid rgba(255,255,255,0.08)',
              background: sub === id ? 'rgba(244,63,94,0.14)' : 'rgba(255,255,255,0.02)',
              color: sub === id ? ACCENT : DIM, transition: 'all 0.16s',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {sub === 'safety' && (
        <>
          <div style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, background: 'rgba(0,230,138,0.05)', border: '1px solid rgba(0,230,138,0.14)', fontSize: 10, color: '#fff', lineHeight: 1.4 }}>
            Быстрая оценка техники и противопоказаний для выбранного движения. Детальный разбор каждого сустава — во вкладке <b style={{ color: ACCENT }}>«Режим детализации»</b> выше.
          </div>
          <ExerciseSafetyPanel />
        </>
      )}

      {sub === 'ortho' && (
        <>
          <section id="sec-joint" ref={(el) => { sectionRefs.current['sec-joint'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ ...CARD, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', borderLeft: `3px solid ${JOINT_COLOR[joint]}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: JOINT_COLOR[joint], marginRight: 4 }}>Сустав/зона:</div>
              {JOINTS.map((j) => {
                const on = joint === j.id;
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setJoint(j.id)}
                    style={{
                      minHeight: 44, padding: '6px 12px', borderRadius: 14, cursor: 'pointer',
                      border: on ? `1px solid ${JOINT_COLOR[j.id]}` : '1px solid rgba(255,255,255,0.1)',
                      background: on ? `${JOINT_COLOR[j.id]}22` : 'transparent',
                      color: on ? JOINT_COLOR[j.id] : DIM, fontWeight: 700, fontSize: 11, transition: 'all 0.15s',
                    }}
                  >
                    {j.icon} {j.label}{on ? ' ✓' : ''}
                  </button>
                );
              })}
            </div>
            <div style={{ ...CARD, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', borderLeft: '3px solid #38bdf8' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', marginRight: 4 }}>Движение:</div>
              {(['squat', 'deadlift', 'bench', 'ohp', 'row', 'pulldown', 'incline_press', 'sumo', 'biceps'] as Lift[]).map((l) => {
                const on = lift === l;
                return (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLift(l)}
                    style={{
                      minHeight: 44, padding: '6px 10px', borderRadius: 10, cursor: 'pointer', fontSize: 10,
                      border: on ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                      background: on ? 'rgba(56,189,248,0.15)' : 'transparent',
                      color: on ? '#38bdf8' : DIM, fontWeight: 700, transition: 'all 0.15s',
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

          <div style={{ position: 'static', margin: '-2px -8px 10px', padding: '8px', background: 'rgba(10,10,12,0.72)', backdropFilter: 'blur(10px)', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => scrollTo(s.id)}
                style={{
                  flex: '0 0 auto', minHeight: 44, display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 20, cursor: 'pointer', fontSize: 10, fontWeight: 800, whiteSpace: 'nowrap',
                  border: activeSec === s.id ? `1px solid ${s.accent}` : '1px solid rgba(255,255,255,0.08)',
                  background: activeSec === s.id ? `${s.accent}18` : 'rgba(255,255,255,0.04)',
                  color: activeSec === s.id ? s.accent : '#fff', transition: 'all 0.16s',
                }}
              >
                <span>{s.icon}</span> {s.label}
              </button>
            ))}
          </div>

          <div style={{ ...CARD, padding: '10px 12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: '#fff', marginBottom: 6 }}>📑 Оглавление детального режима — 8 блоков, один скролл</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollTo(s.id)}
                  style={{ minHeight: 44, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 700, border: activeSec === s.id ? `1px solid ${s.accent}` : '1px solid rgba(255,255,255,0.07)', background: activeSec === s.id ? `${s.accent}14` : 'rgba(255,255,255,0.02)', color: activeSec === s.id ? s.accent : '#fff' }}
                >
                  {s.icon} {s.label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 10, color: '#fff', marginTop: 6, lineHeight: 1.4 }}>Нажми на пункт — плавный скролл к блоку. Активный подсвечивается (IntersectionObserver). Сустав/движение вверху — единый источник для всех блоков ниже.</div>
          </div>

          {/* 1 анатомия */}
          <section id="sec-anatomy" ref={(el) => { sectionRefs.current['sec-anatomy'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ ...CARD, borderLeft: `3px solid ${JOINT_COLOR[joint]}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: JOINT_COLOR[joint] }}>1 · Анатомия риска — {diag.joint.label} {diag.joint.icon}</div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 4, lineHeight: 1.5 }}>{diag.joint.description}</div>
              <div style={{ fontSize: 10, color: '#fbbf24', marginTop: 4 }}>Опасные структуры: {diag.joint.dangerous.join(' · ')}</div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 4 }}>Связанные движения: {diag.joint.relatedLifts.join(', ')}</div>
              {joint === 'spine' && <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#f87171', fontSize: 10 }}>🦴 Поясница выделена: диск L4-S1 не терпит округления + сдвиг. Нейтраль + брейсинг + ограничение глубины — база.</div>}
              <div style={{ marginTop: 8, padding: '8px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 10, color: '#fff', lineHeight: 1.4 }}>
                <div style={{ fontWeight: 700, color: JOINT_COLOR[joint] }}>Что добавится при нажатии:</div>
                {(() => {
                  const flow = diag.flows[0];
                  if (flow) {
                    const names = exNames(flow.exercises as unknown[]);
                    return (
                      <>
                        <div>📋 Поток: <b style={{ color: '#fff' }}>{flow.name}</b> → Упражнения: <span style={{ color: ACCENT }}>{names.slice(0, 3).join(', ') || diag.mobilityTests.map((t) => t.title).slice(0, 2).join(', ')}</span></div>
                        <div style={{ marginTop: 4, color: '#fff' }}>📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → мобильность</b> · Канал <span style={{ color: ACCENT }}>limiterExerciseMap</span> (`{diag.joint.id}|mobility|{flow.id}`)</div>
                      </>
                    );
                  }
                  return (
                    <>
                      <div>📋 Тесты: <span style={{ color: ACCENT }}>{diag.mobilityTests.map((t) => t.title).slice(0, 3).join(', ') || '—'}</span></div>
                      <div style={{ marginTop: 4, color: '#fff' }}>📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → прехаб</b> · Канал <span style={{ color: ACCENT }}>limiterExerciseMap</span></div>
                    </>
                  );
                })()}
                <div style={{ marginTop: 4, fontSize: 10, color: '#fff' }}>После нажатия открой ПЛ-авто — блок появится в плане как коррекция подвижности.</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const flow = diag.flows[0];
                  if (flow) applyToPlanner({ kind: 'limiter', label: `Мобильность ${diag.joint.label}: ${flow.name}`, data: { limiterExerciseMap: { [diag.joint.id + '|mobility|' + flow.id]: exNames(flow.exercises as unknown[]) }, limiterProtocolMap: {}, limiterDayMap: {} } as any });
                  else applyToPlanner({ kind: 'limiter', label: `Анатомия ${diag.joint.label}: прехаб`, data: { limiterExerciseMap: { [diag.joint.id + '|prehab|anat']: diag.mobilityTests.map((t) => t.title) }, limiterProtocolMap: {}, limiterDayMap: {} } as any });
                }}
                style={{ marginTop: 8, width: '100%', minHeight: 44, border: 'none', borderRadius: 8, cursor: 'pointer', background: JOINT_COLOR[joint], color: '#fff', fontWeight: 800, fontSize: 11 }}
              >
                🛠 Добавить прехаб для {diag.joint.label}
              </button>
            </div>
          </section>

          {/* 2 нагрузка */}
          <section id="sec-load" ref={(el) => { sectionRefs.current['sec-load'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ ...CARD, borderLeft: `3px solid ${ACCENT}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>2 · Текущая нагрузка из плана (нагрузка на сустав)</div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>Фаза ортопедии: <b style={{ color: ACCENT }}>{PHASE_RU[diag.phase] || diag.phase}</b> · Разрешено: {diag.allowedPatterns.map((p) => PATTERN_RU[p] || p).join(', ') || '—'} · Заблокировано: <span style={{ color: '#f87171' }}>{diag.blockedPatterns.map((p) => PATTERN_RU[p] || p).join(', ') || 'нет'}</span></div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 4 }}>Лимиты амплитуды: {Object.keys(diag.romLimits).length ? Object.entries(diag.romLimits).map(([k, v]) => `${k} ${v.min}-${v.max}°`).join(', ') : 'нет'} · Стресс-лимиты: {Object.entries(diag.stressLimits).slice(0, 3).map(([k, v]) => `${k}:${v}`).join(', ')}</div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 4 }}>Пример упражнений с высокой нагрузкой на сустав:</div>
              <div style={{ fontSize: 10, color: '#fff' }}>{highStressList.join(' · ') || '—'}</div>
              <div style={{ marginTop: 8, padding: '8px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 10, color: '#fff', lineHeight: 1.4 }}>
                <div style={{ fontWeight: 700, color: ACCENT }}>Что добавится при нажатии:</div>
                {diag.blockedPatterns.length ? (
                  <>
                    <div>📋 Паттерны: <span style={{ color: '#f87171' }}>{diag.blockedPatterns.map((p) => PATTERN_RU[p] || p).join(', ')}</span> → будут исключены</div>
                    <div style={{ marginTop: 4 }}>📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → блокировка</b> · Канал <span style={{ color: ACCENT }}>limiterExerciseMap</span> (`{diag.joint.id}|blocked|паттерн`)</div>
                  </>
                ) : (
                  <>
                    <div>📋 Ограничений нет — применится <span style={{ color: ACCENT }}>норма объёма ×1.0</span></div>
                    <div style={{ marginTop: 4 }}>📍 Куда: <b>ПЛ-авто → План → объём</b> · Канал <span style={{ color: ACCENT }}>pri</span></div>
                  </>
                )}
                <div style={{ marginTop: 4, fontSize: 10, color: '#fff' }}>После нажатия открой ПЛ-авто — изменения отразятся в плане.</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (diag.blockedPatterns.length) {
                    const map: Record<string, string[]> = {};
                    diag.blockedPatterns.forEach((p) => { map[diag.joint.id + '|blocked|' + p] = [PATTERN_RU[p] || p]; });
                    applyToPlanner({ kind: 'limiter', label: `Разгрузка ${diag.joint.label}: ${ruCount(diag.blockedPatterns.length, RU_PATTERNS)}`, data: { limiterExerciseMap: map, limiterProtocolMap: {}, limiterDayMap: {} } as any });
                  } else {
                    applyToPlanner({ kind: 'pri', label: `Статус ${diag.joint.label}: норма`, data: { volumeMult: 1, rirShift: 0 } as any });
                  }
                }}
                style={{ marginTop: 8, width: '100%', minHeight: 44, border: 'none', borderRadius: 8, cursor: 'pointer', background: ACCENT, color: '#000', fontWeight: 800, fontSize: 11 }}
              >
                {diag.blockedPatterns.length ? `🛠 Разгрузить ${diag.joint.label} — исключить ${ruCount(diag.blockedPatterns.length, RU_PATTERNS)}` : `✓ ${diag.joint.label}: ограничений нет — применить норму`}
              </button>
            </div>
          </section>

          {/* 3 геометрия → сустав */}
          <section id="sec-geo" ref={(el) => { sectionRefs.current['sec-geo'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ ...CARD, borderLeft: `3px solid ${JOINT_COLOR[joint]}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: JOINT_COLOR[joint] }}>3 · Геометрия → нагрузка на {diag.joint.label}</div>
              {opts.length === 0 ? (
                <div style={{ fontSize: 10, color: '#fff', marginTop: 4 }}>Нет специфичных опций — используйте технику из JointMaster жима/приседа.</div>
              ) : (
                opts.map((o) => {
                  const sel = selected[o.id] ?? [];
                  return (
                    <div key={o.id} style={{ marginTop: 8, padding: 8, borderRadius: 7, background: 'rgba(255,255,255,0.02)', border: `1px solid ${JOINT_COLOR[joint]}18` }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#fff' }}>
                        {o.label}{' '}
                        <span style={{ fontSize: 10, color: o.level === 'critical' ? '#ef4444' : o.level === 'high' ? '#f97316' : DIM, border: `1px solid ${o.level === 'critical' ? '#ef4444' : 'rgba(255,255,255,0.1)'}`, padding: '1px 5px', borderRadius: 4, marginLeft: 6 }}>
                          {LEVEL_RU[o.level] || o.level}
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>{o.description}</div>
                      <div style={{ fontSize: 10, color: JOINT_COLOR[joint], marginTop: 3 }}>📋 {o.method}</div>
                      <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>🧠 {o.rationale}</div>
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
                              style={{ minHeight: 44, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 10, border: on ? `1px solid ${JOINT_COLOR[joint]}` : '1px solid rgba(255,255,255,0.1)', background: on ? `${JOINT_COLOR[joint]}22` : 'transparent', color: on ? JOINT_COLOR[joint] : DIM }}
                            >
                              {name}{on ? ' ✓' : ''}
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
                  applyToPlanner({ kind: 'limiter', label: `Сустав ${diag.joint.label}: ${total} корр.`, data: { limiterExerciseMap, limiterProtocolMap, limiterDayMap: {} } as any });
                }}
                style={{ marginTop: 8, width: '100%', minHeight: 44, border: 'none', borderRadius: 8, cursor: opts.length === 0 ? 'not-allowed' : 'pointer', background: opts.length === 0 ? 'rgba(255,255,255,0.08)' : ACCENT, color: opts.length === 0 ? 'rgba(255,255,255,0.5)' : '#000', fontWeight: 800, fontSize: 11 }}
              >
                🛠 Добавить коррекции в PL-авто ({Object.values(selected).reduce((a, b) => a + b.length, 0) || opts.length} авт.)
              </button>
            </div>
          </section>

          {/* 4 прехаб */}
          <section id="sec-prehab" ref={(el) => { sectionRefs.current['sec-prehab'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ ...CARD, borderLeft: '3px solid #a78bfa' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#a78bfa' }}>4 · Прехаб / мобильность для {diag.joint.label}</div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 6, lineHeight: 1.4 }}>Выбери тесты и потоки — добавятся в ПЛ-авто как прехаб.</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
                {diag.mobilityTests.slice(0, 4).map((t) => (
                  <div key={t.id} style={{ padding: '8px', borderRadius: 8, background: 'rgba(167,139,250,0.12)', border: '1px solid rgba(167,139,250,0.25)', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, color: '#a78bfa', fontWeight: 700 }}>{t.title}</div>
                    <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>тест мобильности</div>
                  </div>
                ))}
              </div>
              {diag.weakest.length > 0 && (
                <div style={{ marginTop: 8, padding: '8px', borderRadius: 8, background: 'rgba(244,63,94,0.08)', border: '1px solid rgba(244,63,94,0.15)' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#f43f5e' }}>Слабые зоны (последняя оценка):</div>
                  <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>{diag.weakest.map((w) => `${w.test.title} ${w.score}/2`).join(' · ')}</div>
                  <button
                    type="button"
                    onClick={() => {
                      const map: Record<string, string[]> = {};
                      diag.weakest.forEach((w) => { map[diag.joint.id + '|weak|' + w.test.id] = [w.test.title]; });
                      applyToPlanner({ kind: 'limiter', label: `Прехаб слабых ${diag.joint.label}: ${ruCount(diag.weakest.length, RU_TESTS)}`, data: { limiterExerciseMap: map, limiterProtocolMap: {}, limiterDayMap: {} } as any });
                    }}
                    style={{ marginTop: 6, width: '100%', minHeight: 44, border: 'none', borderRadius: 6, cursor: 'pointer', background: '#f43f5e', color: '#fff', fontWeight: 700, fontSize: 11 }}
                  >
                    🛠 Добавить прехаб для слабых
                  </button>
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6, marginTop: 8 }}>
                {diag.flows.slice(0, 2).map((f) => {
                  const names = exNames(f.exercises as unknown[]);
                  return (
                    <div key={f.id} style={{ padding: '8px', borderRadius: 8, background: 'rgba(56,189,248,0.08)', border: '1px solid rgba(56,189,248,0.15)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8' }}>{f.name}</div>
                      <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>{names.slice(0, 2).join(' · ') || 'поток мобильности'}</div>
                      <button
                        type="button"
                        onClick={() => applyToPlanner({ kind: 'limiter', label: `Поток ${f.name} для ${diag.joint.label}`, data: { limiterExerciseMap: { [diag.joint.id + '|flow|' + f.id]: names.length ? names : [f.name] }, limiterProtocolMap: {}, limiterDayMap: {} } as any })}
                        style={{ marginTop: 6, width: '100%', minHeight: 44, border: 'none', borderRadius: 6, cursor: 'pointer', background: '#38bdf8', color: '#000', fontWeight: 700, fontSize: 11 }}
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
                  diag.mobilityTests.forEach((t) => { map[diag.joint.id + '|mobility|' + t.id] = [t.title]; });
                  diag.flows.forEach((f) => {
                    const names = exNames(f.exercises as unknown[]);
                    map[diag.joint.id + '|flow|' + f.id] = names.length ? names : [f.name];
                  });
                  applyToPlanner({ kind: 'limiter', label: `Весь прехаб ${diag.joint.label}: ${ruCount(diag.mobilityTests.length + diag.flows.length, RU_BLOCKS)}`, data: { limiterExerciseMap: map, limiterProtocolMap: {}, limiterDayMap: {} } as any });
                }}
                style={{ marginTop: 8, width: '100%', minHeight: 44, border: 'none', borderRadius: 8, cursor: 'pointer', background: '#a78bfa', color: '#fff', fontWeight: 800, fontSize: 11 }}
              >
                🛠 Добавить весь прехаб для {diag.joint.label}
              </button>
              <div style={{ marginTop: 6, padding: '6px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)', fontSize: 10, color: '#fff', lineHeight: 1.3 }}>
                📍 Куда: <b>ПЛ-авто → Лимитеры → {diag.joint.label} → прехаб/мобильность</b>.
              </div>
            </div>
          </section>

          {/* 4b недельный план нагрузки */}
          <section id="sec-week" ref={(el) => { sectionRefs.current['sec-week'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ ...CARD, borderLeft: '3px solid #00e68a' }}>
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
                        style={{ minHeight: 44, padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 10, fontWeight: 700, border: on ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.1)', background: on ? 'rgba(0,230,138,0.15)' : 'transparent', color: on ? '#00e68a' : DIM }}
                      >
                        {ru}
                      </button>
                    );
                  })}
                  <span style={{ fontSize: 10, color: '#fff', marginLeft: 4 }}>Сессий:</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[2, 3, 4, 5, 6].map((n) => {
                      const on = weeklySessions === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setWeeklySessions(n)}
                          style={{ minWidth: 44, minHeight: 44, padding: '6px', borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: 700, border: on ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.1)', background: on ? 'rgba(0,230,138,0.15)' : 'transparent', color: on ? '#00e68a' : DIM }}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 6 }}>Фаза: <b style={{ color: ACCENT }}>{PHASE_RU[diag.phase] || diag.phase}</b> · Риск: {weekPlan.warnings.join(' · ') || 'нет'} · Тяжёлых дней: {weekPlan.hardDays} · Сессий: {weeklySessions} · Синхр. с движком ✓</div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>Равномерное распределение — тренировки разнесены по неделе, без 4-дневного блока подряд. Объём синхронизирован с риском (acute −40%).</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4, marginTop: 6 }}>
                {weekPlan.weekPlan.map((d) => (
                  <div key={d.day} style={{ padding: '6px 3px', borderRadius: 6, background: d.difficulty === 'hard' ? 'rgba(239,68,68,0.12)' : d.difficulty === 'medium' ? 'rgba(251,191,36,0.12)' : d.difficulty === 'light' ? 'rgba(56,189,248,0.12)' : d.difficulty === 'rehab' ? 'rgba(167,139,250,0.12)' : 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, color: '#fff' }}>Д{d.day}</div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#fff' }}>{d.difficulty === 'off' ? '—' : `О${d.volumeTarget}`}</div>
                    <div style={{ fontSize: 10, color: '#fff' }}>{DIFF_RU[d.difficulty] || d.focus}</div>
                    <div style={{ fontSize: 10, color: '#fff' }}>{d.intensityTarget ? `${Math.round(d.intensityTarget * 100)}%` : ''}</div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const hard = weekPlan.hardDays;
                  const volMult = diag.phase === 'acute' ? 0.6 : hard >= 4 ? 0.85 : 0.9;
                  applyToPlanner({ kind: 'pri', label: `Ортопедия неделя: ${weeklySessions} сесс., ${hard} тяж. (×${volMult})`, data: { volumeMult: volMult, rirShift: diag.phase === 'acute' ? 2 : 0 } as any });
                }}
                style={{ marginTop: 8, width: '100%', minHeight: 44, border: 'none', borderRadius: 8, cursor: 'pointer', background: '#00e68a', color: '#000', fontWeight: 800, fontSize: 11 }}
              >
                🛠 Применить недельный план к планировщику
              </button>
            </div>
          </section>

          {/* 4c Таймлайн возврата к нагрузке (Return-to-Load, 4 фазы) */}
          <div style={{ ...CARD, borderLeft: '3px solid #38bdf8' }} data-testid="joint-rtl-timeline">
            <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', marginBottom: 6 }}>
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
                      border: `1px solid ${active ? '#38bdf8' : 'rgba(255,255,255,0.08)'}`,
                      background: active ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.03)',
                    }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 800, color: active ? '#7dd3fc' : '#fff' }}>
                      {active ? '● ' : ''}{ph.label}
                    </div>
                    <div style={{ fontSize: 10, color: '#fff', opacity: 0.85, lineHeight: 1.25, marginTop: 2 }}>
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
            onHighPain={() => setPhasePain(joint)}
          />

          {/* 5 видео гид */}
          <section id="sec-video" ref={(el) => { sectionRefs.current['sec-video'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ ...CARD, borderLeft: '3px solid #f59e0b' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#f59e0b', marginBottom: 6 }}>5 · Видео-гид ракурса</div>
              <VideoCaptureCard
                lift={lift as Lift}
                onResult={(r) => {
                  if (r.measured) {
                    setVideoNote(
                      `🎥 Видео разобрано: ${r.barVelocity != null ? `${r.barVelocity.toFixed(2)} м/с` : ''}${r.barXLoopCm != null ? ` · xLoop ${r.barXLoopCm} см` : ''}`,
                    );
                  }
                }}
              />
              {videoNote && <div style={{ marginTop: 6, fontSize: 11, color: '#22c55e', fontWeight: 700 }}>{videoNote}</div>}
            </div>
          </section>

          {/* 0 ИСИ */}
          <section id="sec-jsi" ref={(el) => { sectionRefs.current['sec-jsi'] = el; }} style={{ scrollMarginTop: 56 }}>
            <div style={{ padding: 8, borderRadius: 14, background: 'rgba(244,63,94,0.06)', border: '1px solid rgba(244,63,94,0.18)', marginTop: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#f43f5e' }}>0 · ИСИ — тепловая карта износа сустава (ввод → карта)</div>
              <div style={{ fontSize: 10, color: '#fff', marginTop: 2 }}>Вес × объём × темп × геометрия × фарма × боль → персональный индекс по каждому суставу + тюнинг + нутрицевтики.</div>
            </div>
            <JointJsiCalculatorCard />
          </section>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
            <button
              type="button"
              onClick={() => scrollTo('sec-joint')}
              style={{ minHeight: 44, padding: '8px 16px', borderRadius: 20, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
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
