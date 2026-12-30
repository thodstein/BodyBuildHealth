import React, { useMemo, useState } from 'react';
import { applyToPlanner } from './planner-bridge';
import {
  TEMPO_PRESETS,
  formatTempo,
  calculateRepDuration,
  type TempoPhase,
  type TempoPreset,
} from '../../../engines/rep-tempo.engine';
import { type RepPattern } from '../../../engines/rep-tempo-engine';
import {
  tutSecsForTempo,
  tutZoneForSecs,
  tempoForExerciseName,
  parseTempoCanon,
  goalPreviewFor,
} from '../../../engines/tempo-canon.engine';
import { loadTempoPrevSnapshot } from './planner-bridge-handlers';
import { EditorPopupSelect } from './EditorPopup';
import type { TempoApplyMode } from './planner-bridge';
import { useDataLink } from '../../../core/data-link';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import {
  readTempoDefaults,
  saveExerciseDefaultTempo,
  recordRecentTempo,
  getExerciseDefaultTempo,
  type TempoDefaultsState,
} from '../../../engines/studios/tempo-defaults.engine';
import TempoPacerV2 from './TempoPacerV2';

const ACCENT = 'var(--ts-signal, var(--accent, #00e68a))';
const CARD: React.CSSProperties = {
  background: 'var(--ts-surface, var(--surface-1, #12161d))',
  borderRadius: 12,
  border: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
  padding: '12px',
  margin: '6px 0',
};

const PHASE_COLORS = {
  eccentric: 'var(--accent-purple, #a855f7)',
  bottomPause: 'var(--info, #3b82f6)',
  concentric: 'var(--success, #22c55e)',
  topPause: 'var(--warning, #f59e0b)',
};

const PHASE_NAMES: Record<string, string> = {
  eccentric: 'Эксцентрика',
  bottomPause: 'Пауза внизу',
  concentric: 'Концентрика',
  topPause: 'Пауза вверху',
};

const REP_PATTERNS: { id: RepPattern; nameRu: string; desc: string }[] = [
  { id: 'normal', nameRu: 'Стандартный', desc: 'Полная амплитуда, контролируемые повторения' },
  { id: 'pause', nameRu: 'С паузой', desc: 'Пауза 1-2с в растянутой позиции' },
  { id: 'tempo', nameRu: 'Темповый', desc: 'Медленный эксцентрик, контроль на всём движении' },
  { id: 'explosive', nameRu: 'Взрывной', desc: 'Макс. скорость концентрики, быстрый подъём' },
  { id: 'cluster', nameRu: 'Кластерный', desc: 'Мини-отдых между повторениями внутри сета' },
  { id: 'rest_pause', nameRu: 'Rest-Pause', desc: 'Короткие паузы между подходами до отказа' },
  { id: 'partial', nameRu: 'Частичные', desc: 'Ограниченная амплитуда для перегрузки/реабилитации' },
  { id: 'slow', nameRu: 'Медленный', desc: '4-5с эксцентрика, 2-3с концентрика, TUL макс' },
];

const ALL_TEMPOS: TempoPreset[] = Object.values(TEMPO_PRESETS);

const MANUAL_TEMPOS: TempoPreset[] = [
  ...ALL_TEMPOS,
  {
    id: 'rehab',
    nameRu: 'Реабилитационный',
    tempo: { eccentric: 5, bottomPause: 2, concentric: 2, topPause: 1 },
    description: 'Максимальный контроль. Для пост-травматического восстановления и обучения движению.',
    goal: 'technique',
  },
  {
    id: 'tut_max',
    nameRu: 'TUL-максимум',
    tempo: { eccentric: 4, bottomPause: 2, concentric: 1, topPause: 1 },
    description: 'Максимальное время под нагрузкой. Акцент на метаболический стресс и саркоплазматическую гипертрофию.',
    goal: 'hypertrophy',
  },
  // 'speed' 1-0-0-0 удалён: дубль канона power 1-0-X-0 (взрывное намерение, не «0с»).
  // Плюс сумма 1с — вне рабочего диапазона 2–8с (S1). CAT — пресет 'power' из ALL_TEMPOS.
  {
    id: 'iso_stretch',
    nameRu: 'Изометрия в растяжении',
    tempo: { eccentric: 2, bottomPause: 3, concentric: 1, topPause: 0 },
    description: 'Удлинённая пауза в растянутой позиции для стимуляции саркомерогенеза и фасциального растяжения.',
    goal: 'hypertrophy',
  },
];

const GOALS = ['strength', 'hypertrophy', 'power', 'technique'] as const;
type TempoGoal = (typeof GOALS)[number];

/** Честное превью паттерна: каждому — свой темп канона (раньше все 8 показывали один). */
const PATTERN_PREVIEW: Record<RepPattern, { tempo: string; note?: string }> = {
  normal: { tempo: '3-1-1-0' },
  pause: { tempo: '3-2-1-0' },
  tempo: { tempo: '4-1-2-0' },
  explosive: { tempo: '2-0-X-0' },
  cluster: { tempo: '2-0-1-0', note: '+15–20с между повторами' },
  rest_pause: { tempo: '2-0-1-0', note: '+20–30с между мини-сетами' },
  partial: { tempo: '3-1-1-0', note: 'только длинная часть амплитуды' },
  slow: { tempo: '4-2-2-1' },
};

const TEMPO_HUB_KEY = 'he_tempo_hub_v1';

interface TempoHubPersist {
  customTempo: TempoPhase;
  explosive?: boolean;
  filterGoal: TempoGoal | 'all';
  tutReps: number;
  tutSets: number;
  mode: TempoApplyMode;
}

function loadTempoHubPersist(): TempoHubPersist | null {
  try {
    const raw = localStorage.getItem(TEMPO_HUB_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<TempoHubPersist>;
    if (!v || typeof v.customTempo !== 'object') return null;
    return v as TempoHubPersist;
  } catch {
    return null;
  }
}

function mapLinkedGoal(raw: unknown): TempoGoal {
  const s = String(raw || '').toLowerCase();
  if (s.includes('strength') || s.includes('сил')) return 'strength';
  if (s.includes('power') || s.includes('мощ') || s.includes('взрыв')) return 'power';
  if (s.includes('tech') || s.includes('техн') || s.includes('rehab')) return 'technique';
  return 'hypertrophy';
}

export const TempoTab: React.FC = () => {
  const linked = useDataLink();
  const [selectedGoal, setSelectedGoal] = useState<TempoGoal>(() =>
    mapLinkedGoal(
      (linked as unknown as { goal?: string; trainingGoal?: string })?.trainingGoal ??
        (linked as unknown as { goal?: string })?.goal,
    ),
  );
  const [persisted] = useState<TempoHubPersist | null>(() => loadTempoHubPersist());
  const [customTempo, setCustomTempo] = useState<TempoPhase>(
    persisted?.customTempo ?? { eccentric: 3, bottomPause: 1, concentric: 1, topPause: 0 },
  );
  const [explosive, setExplosive] = useState<boolean>(persisted?.explosive ?? false);
  const [filterGoal, setFilterGoal] = useState<TempoGoal | 'all'>(persisted?.filterGoal ?? 'all');
  const [tutReps, setTutReps] = useState<number>(persisted?.tutReps ?? 10);
  const [tutSets, setTutSets] = useState<number>(persisted?.tutSets ?? 3);
  const [exName, setExName] = useState<string>('');
  const [bridgeMode, setBridgeMode] = useState<TempoApplyMode>(persisted?.mode ?? 'all');
  const [snapInfo, setSnapInfo] = useState(loadTempoPrevSnapshot);
  const [tempoDefaults, setTempoDefaults] = useState<TempoDefaultsState>(() => readTempoDefaults());

  // Живой темпо-метроном (pacer) + аудио/вибро сигнал + таймер отдыха
  const [pacerRunning, setPacerRunning] = useState(false);
  const [pacerSec, setPacerSec] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const [restLeft, setRestLeft] = useState(0);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const lastPhaseKeyRef = React.useRef<string>('');

  React.useEffect(() => {
    if (restLeft <= 0) return;
    const id = window.setInterval(() => setRestLeft((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearInterval(id);
  }, [restLeft]);

  React.useEffect(() => {
    return () => {
      try {
        audioCtxRef.current?.close();
      } catch {
        /* ignore */
      }
    };
  }, []);

  React.useEffect(() => {
    try {
      localStorage.setItem(
        TEMPO_HUB_KEY,
        JSON.stringify({
          customTempo,
          explosive,
          filterGoal,
          tutReps,
          tutSets,
          mode: bridgeMode,
        } satisfies TempoHubPersist),
      );
      notifyIntelUpdated();
    } catch {
      /* ignore */
    }
  }, [customTempo, explosive, filterGoal, tutReps, tutSets, bridgeMode]);

  const totalRepTime = calculateRepDuration(customTempo);

  React.useEffect(() => {
    if (!pacerRunning || totalRepTime <= 0) return;
    const id = window.setInterval(() => {
      setPacerSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [pacerRunning, totalRepTime]);

  React.useEffect(() => {
    if (pacerRunning && totalRepTime <= 0) {
      setPacerRunning(false);
      setPacerSec(0);
    }
  }, [pacerRunning, totalRepTime]);

  const pacerState = useMemo(() => {
    if (totalRepTime <= 0) return null;
    const repIndex = Math.floor(pacerSec / totalRepTime) + 1;
    const inRep = pacerSec % totalRepTime;
    const order: { key: keyof TempoPhase; dur: number }[] = [
      { key: 'eccentric', dur: customTempo.eccentric },
      { key: 'bottomPause', dur: customTempo.bottomPause },
      { key: 'concentric', dur: customTempo.concentric },
      { key: 'topPause', dur: customTempo.topPause },
    ];
    let acc = 0;
    for (const seg of order) {
      if (seg.dur <= 0) continue;
      if (inRep < acc + seg.dur) {
        const rem = acc + seg.dur - inRep;
        return { rep: repIndex, phase: seg.key, left: rem, total: seg.dur, inRep };
      }
      acc += seg.dur;
    }
    return { rep: repIndex, phase: 'eccentric' as keyof TempoPhase, left: 1, total: 1, inRep };
  }, [pacerSec, totalRepTime, customTempo]);

  // Аудио + вибро сигнал при смене фазы темпа
  React.useEffect(() => {
    if (!pacerRunning || !pacerState) {
      lastPhaseKeyRef.current = '';
      return;
    }
    const key = `${pacerState.rep}-${pacerState.phase}`;
    if (key === lastPhaseKeyRef.current) return;
    lastPhaseKeyRef.current = key;
    if (soundOn) {
      try {
        const AudioCtor = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AudioCtor) {
          if (!audioCtxRef.current) audioCtxRef.current = new AudioCtor();
          const ctx = audioCtxRef.current!;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const freq =
            pacerState.phase === 'concentric'
              ? explosive
                ? 660
                : 587
              : pacerState.phase === 'eccentric'
                ? 330
                : pacerState.phase === 'bottomPause'
                  ? 262
                  : 440;
          osc.frequency.value = freq;
          gain.gain.value = 0.08;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.12);
        }
      } catch {
        /* ignore */
      }
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pacerState.phase === 'concentric' && explosive ? 60 : 30);
        }
      } catch {
        /* ignore */
      }
    }
  }, [pacerRunning, pacerState, soundOn, explosive]);

  const tutCalc = useMemo(() => {
    if (totalRepTime <= 0) return null;
    const parsed = parseTempoCanon(formatTempo(customTempo));
    if (!parsed) return null;
    const r = tutSecsForTempo(parsed, tutReps, tutSets);
    if (!r) return null;
    return { ...r, zone: tutZoneForSecs(r.perSet, r.perRep) };
  }, [customTempo, tutReps, tutSets, totalRepTime]);

  const savedDefault = useMemo(
    () => (exName.trim() ? getExerciseDefaultTempo(tempoDefaults, exName) : null),
    [exName, tempoDefaults],
  );
  const exPick = useMemo(() => {
    if (!exName.trim()) return null;
    if (savedDefault) {
      return { notation: savedDefault, estimated: false, reason: 'Ваш темп по умолчанию для упражнения' };
    }
    return tempoForExerciseName(exName.trim(), selectedGoal);
  }, [exName, selectedGoal, savedDefault]);

  const filteredPresets = MANUAL_TEMPOS.filter((p) => filterGoal === 'all' || p.goal === filterGoal);

  const maxPhase = Math.max(
    customTempo.eccentric,
    customTempo.bottomPause,
    customTempo.concentric,
    customTempo.topPause,
    1,
  );

  // Превью — строго из канона (раньше generateRepTempo давал 3-2-1-0 вместо 3-1-1-0).
  const goalTempos = useMemo(() => {
    const base: Record<string, { compound: string; isolation: string }> = {};
    GOALS.forEach((g) => {
      base[g] = goalPreviewFor(g);
    });
    return base;
  }, []);

  const applyNotation = (notation: string): boolean => {
    const t = parseTempoCanon(notation);
    if (!t) return false;
    setCustomTempo({ eccentric: t.ecc, bottomPause: t.bot, concentric: t.conc, topPause: t.top });
    setExplosive(t.explosive);
    setPacerSec(0);
    return true;
  };

  const rememberTempo = (notation: string) => {
    const next = recordRecentTempo(notation);
    setTempoDefaults(next);
    notifyIntelUpdated();
  };

  const applyGoalTempo = (g: TempoGoal) => {
    setSelectedGoal(g);
    const preview = goalPreviewFor(g);
    const parsed = parseTempoCanon(preview.compound);
    if (parsed) {
      setCustomTempo({ eccentric: parsed.ecc, bottomPause: parsed.bot, concentric: parsed.conc, topPause: parsed.top });
      setExplosive(parsed.explosive);
      setPacerSec(0);
      rememberTempo(parsed.notation);
    }
  };

  const displayTempoNotation = explosive
    ? `${customTempo.eccentric}-${customTempo.bottomPause}-X-${customTempo.topPause}`
    : formatTempo(customTempo);

  const handleExerciseNameChange = (value: string) => {
    setExName(value);
    const saved = getExerciseDefaultTempo(tempoDefaults, value);
    if (saved) applyNotation(saved);
  };

  const saveCurrentAsDefault = () => {
    const name = exName.trim();
    if (!name || totalRepTime <= 0) return;
    const next = saveExerciseDefaultTempo(name, displayTempoNotation);
    if (next) {
      setTempoDefaults(next);
      notifyIntelUpdated();
    }
  };

  const applyRecentTempo = (notation: string) => {
    if (!applyNotation(notation)) return;
    rememberTempo(notation);
  };

  const notationFor = (t: TempoPhase, isExplosive: boolean) =>
    isExplosive ? `${t.eccentric}-${t.bottomPause}-X-${t.topPause}` : formatTempo(t);

  return (
    <div
      className="train-tempo tstudio"
      data-studio="exercise"
      style={{
        maxWidth: 820,
        margin: '0 auto',
        padding: '4px 0 18px',
        color: 'var(--ts-text, var(--text, #f8fafc))',
      }}
    >
      <div style={{ fontSize: 16, fontWeight: 800, color: ACCENT, marginBottom: 4 }}>⏱️ Темп повторений</div>
      <div style={{ fontSize: 10, color: '#fff', marginBottom: 12, lineHeight: 1.5 }}>
        Управление скоростью повторений. Формат <b>Эксцентрика–Пауза внизу–Концентрика–Пауза вверху</b> (сек). Каждая
        фаза определяет стимул: эксцентрика — микротравмы, пауза внизу — растяжение, концентрика — сила.
      </div>

      {/* Цель → авто-темп */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>🎯 Авто-темп по цели</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
          {GOALS.map((g) => (
            <button
              key={g}
              type="button"
              data-testid={`goal-${g}`}
              onClick={() => applyGoalTempo(g)}
              style={{
                padding: '6px 4px',
                minHeight: 44,
                borderRadius: 8,
                border: '1px solid ' + (selectedGoal === g ? ACCENT : 'rgba(255,255,255,0.08)'),
                background: selectedGoal === g ? 'rgba(0,230,138,0.1)' : 'rgba(255,255,255,0.03)',
                color: selectedGoal === g ? ACCENT : '#fff',
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
                textAlign: 'center' as const,
                transition: 'all 0.2s',
              }}
            >
              <div style={{ fontSize: 10, textTransform: 'uppercase', opacity: 0.6, marginBottom: 2 }}>
                {g === 'strength'
                  ? 'Сила'
                  : g === 'hypertrophy'
                    ? 'Гипертрофия'
                    : g === 'power'
                      ? 'Мощность'
                      : 'Техника'}
              </div>
              <div style={{ fontSize: 10, color: '#a855f7' }}>сост: {goalTempos[g]?.compound || '-'}</div>
              <div style={{ fontSize: 10, color: '#60a5fa' }}>изол: {goalTempos[g]?.isolation || '-'}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Визуальная схема темпа */}
      <div style={CARD}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>
            🎨 Визуальная схема темпа:{' '}
            <span style={{ color: ACCENT, fontFamily: 'monospace', fontSize: 15 }}>{formatTempo(customTempo)}</span>
            {explosive && (
              <span
                data-testid="tempo-explosive-badge"
                style={{
                  marginLeft: 6,
                  padding: '2px 6px',
                  borderRadius: 6,
                  fontSize: 10,
                  fontWeight: 800,
                  background: 'rgba(34,197,94,0.16)',
                  color: '#4ade80',
                  border: '1px solid rgba(34,197,94,0.35)',
                }}
              >
                ⚡ X
              </span>
            )}
            <span style={{ fontSize: 10, color: '#fff', marginLeft: 8 }}>TUT: {totalRepTime}с</span>
          </div>
          <button
            type="button"
            aria-pressed={explosive}
            onClick={() => setExplosive((v) => !v)}
            style={{
              padding: '6px 10px',
              minHeight: 44,
              borderRadius: 8,
              border: '1px solid ' + (explosive ? '#4ade80' : 'rgba(255,255,255,0.12)'),
              background: explosive ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.04)',
              color: explosive ? '#4ade80' : '#fff',
              cursor: 'pointer',
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            ⚡ Взрывная X
          </button>
        </div>

        <div style={{ display: 'flex', gap: 1, height: 40, marginBottom: 8, borderRadius: 8, overflow: 'hidden' }}>
          {customTempo.eccentric > 0 && (
            <div
              style={{
                flex: (customTempo.eccentric / maxPhase) * 100,
                background: PHASE_COLORS.eccentric,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
              }}
            >
              <span style={{ fontSize: 10, fontWeight: 800, color: '#000' }}>↓{customTempo.eccentric}с</span>
            </div>
          )}
          {customTempo.bottomPause > 0 && (
            <div
              style={{
                flex: (customTempo.bottomPause / maxPhase) * 100,
                background: PHASE_COLORS.bottomPause,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ fontSize: 10, fontWeight: 800, color: '#000' }}>⊡{customTempo.bottomPause}с</span>
            </div>
          )}
          {customTempo.concentric > 0 && (
            <div
              style={{
                flex: (customTempo.concentric / maxPhase) * 100,
                background: PHASE_COLORS.concentric,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ fontSize: 10, fontWeight: 800, color: '#000' }}>
                ↑{explosive ? 'X' : `${customTempo.concentric}с`}
              </span>
            </div>
          )}
          {customTempo.topPause > 0 && (
            <div
              style={{
                flex: (customTempo.topPause / maxPhase) * 100,
                background: PHASE_COLORS.topPause,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ fontSize: 10, fontWeight: 800, color: '#000' }}>⊤{customTempo.topPause}с</span>
            </div>
          )}
          {totalRepTime === 0 && (
            <div
              style={{
                flex: 1,
                background: 'rgba(245,158,11,0.16)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fbbf24',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              Темп 0-0-0-0 невалиден
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6, marginBottom: 4 }}>
          {(['eccentric', 'bottomPause', 'concentric', 'topPause'] as const).map((phase) => (
            <div key={phase} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 10, color: PHASE_COLORS[phase], fontWeight: 700, marginBottom: 2 }}>
                {PHASE_NAMES[phase]}
              </div>
              <input
                type="range"
                aria-label={PHASE_NAMES[phase]}
                min={0}
                max={5}
                step={1}
                value={customTempo[phase]}
                onChange={(e) => {
                  const val = +e.target.value;
                  setCustomTempo((prev) => ({ ...prev, [phase]: val }));
                  if (phase === 'concentric' && val !== 1) setExplosive(false);
                }}
                style={{ width: '100%', accentColor: PHASE_COLORS[phase] }}
              />
              <div style={{ fontSize: 10, color: '#fff' }}>
                {phase === 'concentric' && explosive ? 'X (~1с)' : `${customTempo[phase]}с`}
              </div>
            </div>
          ))}
        </div>

        {/* Живой темпо-метроном */}
        <div
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 10,
            background: 'rgba(255,255,255,0.03)',
            border:
              '1px solid ' + (pacerRunning && pacerState ? PHASE_COLORS[pacerState.phase] : 'rgba(255,255,255,0.06)'),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', marginBottom: 2 }}>
              🎼 Метроном темпа {displayTempoNotation}
            </div>
            {pacerRunning && pacerState ? (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: PHASE_COLORS[pacerState.phase] }}>
                  {pacerState.phase === 'concentric' && explosive ? 'Взрыв вверх' : PHASE_NAMES[pacerState.phase]}
                </span>
                <span style={{ fontSize: 18, fontWeight: 900, fontFamily: 'monospace', color: '#fff' }}>
                  {pacerState.left}с
                </span>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)' }}>
                  повтор {pacerState.rep}/{tutReps}
                </span>
              </div>
            ) : (
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
                {totalRepTime === 0
                  ? 'Задайте хотя бы 1 секунду в любой фазе.'
                  : `Повтор ${totalRepTime}с · нажмите «Старт» для отсчёта фаз.`}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              aria-pressed={soundOn}
              aria-label="Звуковой и вибро-сигнал фаз"
              onClick={() => setSoundOn((v) => !v)}
              style={{
                padding: '8px 10px',
                minHeight: 44,
                borderRadius: 8,
                border: '1px solid ' + (soundOn ? '#38bdf8' : 'rgba(255,255,255,0.14)'),
                background: soundOn ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.04)',
                color: soundOn ? '#7dd3fc' : '#fff',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {soundOn ? '🔊 Звук' : '🔇 Тихо'}
            </button>
            <button
              type="button"
              data-testid="tempo-pacer-toggle"
              disabled={totalRepTime === 0}
              onClick={() => {
                if (pacerRunning) {
                  setPacerRunning(false);
                } else {
                  setPacerSec(0);
                  setPacerRunning(true);
                }
              }}
              style={{
                padding: '8px 14px',
                minHeight: 44,
                borderRadius: 8,
                border: 'none',
                cursor: totalRepTime === 0 ? 'default' : 'pointer',
                background:
                  totalRepTime === 0
                    ? 'rgba(255,255,255,0.08)'
                    : pacerRunning
                      ? 'rgba(239,68,68,0.2)'
                      : 'rgba(0,230,138,0.16)',
                color: totalRepTime === 0 ? 'rgba(255,255,255,0.4)' : pacerRunning ? '#f87171' : ACCENT,
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              {pacerRunning ? '⏹ Стоп' : '▶ Старт'}
            </button>
          </div>
        </div>
        {/* Быстрый таймер отдыха между сетами */}
        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', fontWeight: 700 }}>
            ⏳ Отдых{restLeft > 0 ? `: ${Math.floor(restLeft / 60)}:${String(restLeft % 60).padStart(2, '0')}` : ':'}
          </span>
          {[60, 90, 120, 180].map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => setRestLeft(sec)}
              style={{
                minHeight: 44,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.12)',
                background: restLeft > 0 ? 'rgba(245,158,11,0.08)' : 'rgba(255,255,255,0.04)',
                color: '#fff',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {sec}с
            </button>
          ))}
          {restLeft > 0 && (
            <button
              type="button"
              onClick={() => setRestLeft(0)}
              style={{
                minHeight: 44,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid rgba(239,68,68,0.35)',
                background: 'rgba(239,68,68,0.14)',
                color: '#f87171',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Сброс
            </button>
          )}
        </div>
      </div>

      {/* TUT-доза сета */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>⏳ TUT-доза сета</div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <label style={{ flex: 1, fontSize: 10, color: '#fff' }}>
            Повторы
            <input
              data-testid="tut-reps"
              type="number"
              min={1}
              max={100}
              value={tutReps}
              onChange={(e) => setTutReps(Math.max(1, Math.min(100, +e.target.value || 1)))}
              style={{
                width: '100%',
                marginTop: 2,
                padding: 8,
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.05)',
                color: '#fff',
                fontSize: 14,
              }}
            />
          </label>
          <label style={{ flex: 1, fontSize: 10, color: '#fff' }}>
            Сеты
            <input
              data-testid="tut-sets"
              type="number"
              min={1}
              max={30}
              value={tutSets}
              onChange={(e) => setTutSets(Math.max(1, Math.min(30, +e.target.value || 1)))}
              style={{
                width: '100%',
                marginTop: 2,
                padding: 8,
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.05)',
                color: '#fff',
                fontSize: 14,
              }}
            />
          </label>
        </div>
        {totalRepTime === 0 ? (
          <div style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700 }}>
            ⚠ Темп 0-0-0-0 не имеет длительности повтора — увеличьте любую фазу минимум до 1с.
          </div>
        ) : tutCalc ? (
          <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.6 }}>
            <div>
              Повтор: <b style={{ color: ACCENT }}>{tutCalc.perRep}с</b> · TUT сета:{' '}
              <b style={{ color: ACCENT }}>{tutCalc.perSet}с</b> · Сессия ({ruCount(tutSets, RU_SETS)}):{' '}
              <b style={{ color: ACCENT }}>{tutCalc.total}с</b>
            </div>
            <div style={{ marginTop: 2 }}>📊 {tutCalc.zone.label}</div>
            {tutCalc.zone.warn && <div style={{ marginTop: 2, color: '#f59e0b' }}>⚠ {tutCalc.zone.warn}</div>}
          </div>
        ) : (
          <div style={{ fontSize: 11, color: '#fff' }}>Введите повторы и сеты — посчитаем TUT.</div>
        )}
        <div style={{ fontSize: 10, color: '#fff', marginTop: 6, lineHeight: 1.5, opacity: 0.8 }}>
          TUT — доза, а не прогноз: рост решают объём + близость к отказу. Рабочий диапазон повтора 2–8с (Schoenfeld
          2015).
        </div>
      </div>

      {/* Темп по упражнению */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>🎯 Темп по упражнению</div>
        <input
          data-testid="tempo-exercise-input"
          value={exName}
          onChange={(e) => handleExerciseNameChange(e.target.value)}
          placeholder="Например: румынская тяга…"
          style={{
            width: '100%',
            padding: 10,
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.1)',
            background: 'rgba(255,255,255,0.05)',
            color: '#fff',
            fontSize: 14,
            marginBottom: 6,
          }}
        />
        {exPick && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              data-testid="tempo-exercise-pick"
              style={{ fontSize: 13, fontWeight: 800, color: ACCENT, fontFamily: 'monospace' }}
            >
              {exPick.notation}
            </span>
            <span style={{ fontSize: 10, color: '#fff' }}>
              {exPick.reason}
              {exPick.estimated ? ' (ориентир)' : ''}
            </span>
            <button
              type="button"
              data-testid="tempo-exercise-take"
              onClick={() => {
                if (applyNotation(exPick.notation)) rememberTempo(exPick.notation);
              }}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
                background: 'rgba(0,230,138,0.15)',
                color: ACCENT,
                fontWeight: 800,
                fontSize: 11,
                minHeight: 44,
              }}
            >
              Взять темп
            </button>
          </div>
        )}
        {exName.trim() ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button
              type="button"
              data-testid="tempo-default-save"
              disabled={totalRepTime === 0}
              onClick={saveCurrentAsDefault}
              style={{
                padding: '8px 12px',
                minHeight: 44,
                borderRadius: 8,
                border: '1px solid ' + (savedDefault ? ACCENT : 'rgba(255,255,255,0.12)'),
                background: savedDefault ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                color: totalRepTime === 0 ? 'rgba(255,255,255,0.4)' : savedDefault ? ACCENT : '#fff',
                cursor: totalRepTime === 0 ? 'default' : 'pointer',
                fontWeight: 700,
                fontSize: 11,
              }}
            >
              ⭐ Сделать темпом по умолчанию
            </button>
            {savedDefault ? (
              <span data-testid="tempo-default-current" style={{ fontSize: 10, color: ACCENT }}>
                По умолчанию для «{exName.trim()}»: <b style={{ fontFamily: 'monospace' }}>{savedDefault}</b>
              </span>
            ) : null}
          </div>
        ) : null}
        {tempoDefaults.recentTempos.length > 0 ? (
          <div
            data-testid="tempo-recent"
            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
          >
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', fontWeight: 700 }}>Недавние:</span>
            {tempoDefaults.recentTempos.map((notation) => (
              <button
                key={notation}
                type="button"
                data-testid="tempo-recent-chip"
                onClick={() => applyRecentTempo(notation)}
                style={{
                  padding: '6px 10px',
                  minHeight: 44,
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255,255,255,0.04)',
                  color: ACCENT,
                  cursor: 'pointer',
                  fontFamily: 'monospace',
                  fontWeight: 700,
                  fontSize: 11,
                }}
              >
                {notation}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Библиотека пресетов */}
      <div style={CARD}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>
            📚 Библиотека темпов ({filteredPresets.length})
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setFilterGoal('all')}
              style={{
                padding: '6px 10px',
                minHeight: 44,
                borderRadius: 6,
                border: '1px solid ' + (filterGoal === 'all' ? ACCENT : 'rgba(255,255,255,0.1)'),
                background: filterGoal === 'all' ? 'rgba(0,230,138,0.1)' : 'transparent',
                color: filterGoal === 'all' ? ACCENT : '#fff',
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              Все
            </button>
            {GOALS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setFilterGoal(g)}
                style={{
                  padding: '6px 10px',
                  minHeight: 44,
                  borderRadius: 6,
                  border: '1px solid ' + (filterGoal === g ? ACCENT : 'rgba(255,255,255,0.1)'),
                  background: filterGoal === g ? 'rgba(0,230,138,0.1)' : 'transparent',
                  color: filterGoal === g ? ACCENT : '#fff',
                  cursor: 'pointer',
                  fontSize: 10,
                  fontWeight: 700,
                }}
              >
                {g === 'strength' ? 'Сила' : g === 'hypertrophy' ? 'Гипер' : g === 'power' ? 'Мощь' : 'Техн'}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filteredPresets.map((preset) => {
            const t = preset.tempo;
            const repTime = t.eccentric + t.bottomPause + t.concentric + t.topPause;
            const isExact =
              customTempo.eccentric === t.eccentric &&
              customTempo.bottomPause === t.bottomPause &&
              customTempo.concentric === t.concentric &&
              customTempo.topPause === t.topPause;
            const phases: { key: keyof TempoPhase; val: number }[] = (
              [
                { key: 'eccentric' as const, val: t.eccentric },
                { key: 'bottomPause' as const, val: t.bottomPause },
                { key: 'concentric' as const, val: t.concentric },
                { key: 'topPause' as const, val: t.topPause },
              ] as { key: keyof TempoPhase; val: number }[]
            ).filter((p) => p.val > 0);
            const maxV = Math.max(...phases.map((p) => p.val), 1);

            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isExact}
                onClick={() => {
                  const isExplosive = preset.goal === 'power' || preset.goal === 'strength';
                  setCustomTempo({
                    eccentric: t.eccentric,
                    bottomPause: t.bottomPause,
                    concentric: t.concentric,
                    topPause: t.topPause,
                  });
                  setExplosive(isExplosive);
                  setPacerSec(0);
                  rememberTempo(notationFor(t, isExplosive));
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  minHeight: 44,
                  padding: '10px',
                  borderRadius: 8,
                  border: '1px solid ' + (isExact ? ACCENT : 'rgba(255,255,255,0.08)'),
                  background: isExact ? 'rgba(0,230,138,0.06)' : 'rgba(255,255,255,0.03)',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}
                >
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>{preset.nameRu}</span>
                  <span style={{ fontSize: 10, color: ACCENT, fontFamily: 'monospace', fontWeight: 700 }}>
                    {formatTempo(t)}
                    <span style={{ color: '#fff', marginLeft: 4 }}>TUT {repTime}с</span>
                  </span>
                </div>
                <div
                  style={{ display: 'flex', gap: 1, height: 14, borderRadius: 4, overflow: 'hidden', marginBottom: 4 }}
                >
                  {phases.map((p, i) => (
                    <div
                      key={i}
                      style={{
                        flex: (p.val / maxV) * 100,
                        background: PHASE_COLORS[p.key],
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span style={{ fontSize: 10, fontWeight: 800, color: '#000' }}>{p.val}с</span>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.3 }}>{preset.description}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Реп-паттерны */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>🔄 Паттерны повторений</div>
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 8, lineHeight: 1.4 }}>
          Реп-паттерн определяет способ выполнения серии повторений: обычный, с паузой, кластерный, взрывной и др.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {REP_PATTERNS.map((rp) => {
            const preview = PATTERN_PREVIEW[rp.id];
            return (
              <div
                key={rp.id}
                style={{
                  padding: 8,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 700, color: '#fff', marginBottom: 2 }}>{rp.nameRu}</div>
                <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.3, marginBottom: 3 }}>{rp.desc}</div>
                <div
                  data-testid="pattern-tempo"
                  style={{
                    fontSize: 10,
                    color: '#a855f7',
                    fontFamily: 'monospace',
                    background: 'rgba(168,85,247,0.1)',
                    padding: '1px 5px',
                    borderRadius: 4,
                    display: 'inline-block',
                  }}
                >
                  {preview.tempo}
                  {preview.note ? ` · ${preview.note}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Как использовать */}
      <div style={{ ...CARD, background: 'rgba(96,165,250,0.04)', border: '1px solid rgba(96,165,250,0.15)' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa', marginBottom: 4 }}>
          💡 Как применять темп в плане
        </div>
        <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.6 }}>
          • <b>Сила (2-0-X-0):</b> контролируй эксцентрику, снимай инерцию внизу, концентрика — взрывно (X ≈ 1с в TUT).
          <br />• <b>Гипертрофия (3-1-1-0 / 3-2-1-0):</b> медленный негатив + пауза в растяжении = макс. стимул.
          <br />• <b>Мощность (1-0-X-0):</b> компенсаторное ускорение (CAT), никаких пауз, макс. скорость.
          <br />• <b>Техника (4-2-2-1):</b> медленно во всех фазах. Идеально для обучения новому движению.
          <br />• Нажми на чип темпа в ручном конструкторе, чтобы сменить темп упражнения.
        </div>
      </div>
      <div
        style={{
          marginTop: 6,
          padding: 12,
          borderRadius: 12,
          background: 'rgba(0,230,138,0.06)',
          border: '1px solid rgba(0,230,138,0.2)',
        }}
      >
        <div style={{ fontSize: 10, color: '#fff', marginBottom: 8 }}>
          🔗 Применить темп <b style={{ color: '#00e68a' }}>{displayTempoNotation}</b> к активному планировщику —
          упражнения плана получат этот темп (эксцентрика/пауза/концентрика/пауза).
        </div>
        <div style={{ display: 'block', fontSize: 10, color: '#fff', marginBottom: 8 }}>
          Режим применения
          <EditorPopupSelect
            value={bridgeMode}
            options={[
              { id: 'all', label: 'Все упражнения' },
              { id: 'compound', label: 'Только база' },
              { id: 'isolation', label: 'Только изоляция' },
              { id: 'skip_deload', label: 'Кроме делоада' },
            ]}
            onChange={(v) => setBridgeMode(v as TempoApplyMode)}
            ariaLabel="Режим применения темпа"
            title="Режим применения темпа"
            buttonStyle={{
              width: '100%',
              marginTop: 4,
              padding: 10,
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.05)',
              fontSize: 13,
            }}
          />
        </div>
        <button
          type="button"
          disabled={totalRepTime === 0}
          onClick={() => {
            applyToPlanner({
              kind: 'tempo',
              label: 'Темп ' + displayTempoNotation,
              data: { ...customTempo, explosive, label: displayTempoNotation, mode: bridgeMode },
            });
            setSnapInfo(loadTempoPrevSnapshot());
          }}
          style={{
            width: '100%',
            padding: 12,
            borderRadius: 10,
            border: 'none',
            cursor: totalRepTime === 0 ? 'default' : 'pointer',
            background: totalRepTime === 0 ? 'rgba(255,255,255,0.1)' : 'var(--ts-signal, var(--accent))',
            color: totalRepTime === 0 ? 'rgba(255,255,255,0.4)' : '#000',
            fontWeight: 800,
            fontSize: 13,
            minHeight: 44,
          }}
        >
          🛠 Применить темп к планировщику
        </button>
        <div style={{ marginTop: 8, fontSize: 10, color: '#fff' }}>
          {snapInfo ? (
            <span>
              📸 Снимок: {ruCount(snapInfo.count, RU_SETS)} · {new Date(snapInfo.ts).toLocaleString('ru-RU')}{' '}
            </span>
          ) : (
            <span>📸 Снимка пока нет — появится после применения темпа. </span>
          )}
          <button
            type="button"
            data-testid="tempo-rollback"
            onClick={() => {
              applyToPlanner({ kind: 'tempo_rollback', label: 'Откат темпа', data: {} });
              setSnapInfo(loadTempoPrevSnapshot());
            }}
            disabled={!snapInfo}
            style={{
              marginLeft: 6,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.12)',
              background: snapInfo ? 'rgba(255,255,255,0.06)' : 'transparent',
              color: snapInfo ? '#fff' : 'rgba(255,255,255,0.4)',
              cursor: snapInfo ? 'pointer' : 'default',
              fontWeight: 800,
              fontSize: 11,
              minHeight: 44,
            }}
          >
            ↩ Откатить темп
          </button>
        </div>
      </div>
      <TempoPacerV2 phases={customTempo} reps={tutReps} />
    </div>
  );
};

export default TempoTab;
