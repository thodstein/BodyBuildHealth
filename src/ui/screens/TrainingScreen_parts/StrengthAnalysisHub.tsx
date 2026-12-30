/** StrengthAnalysisHub.tsx — ЕДИНЫЙ полированный хаб «Анализ силы» без дублей.
 * Объединяет: 1RM (7 формул, консенсус) + VBT (скорость) + Отн. сила (×BW) + Нормативы (DOTS/Wilks/IPF GL) + Аналитика (процентили/соотношения/MEV).
 * Один входной снапшот (пол/вес/присед/жим/тяга/жим стоя) питает все секции — без повтора ввода. Белый текст, стекло, градиенты.
 */
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { OneRmCalcTab } from './OneRmCalcTab';
import { VBTCalcTab } from './VBTCalcTab';
import { PlNormsCalcTab } from './PlNormsCalcTab';
import { StrengthAnalyticsCard } from './StrengthAnalyticsCard';
import { RelStrengthTab } from './RelStrengthTab';
import { PopupNumber, PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { getProfile } from '../../../core/profile-manager';
import { isCapacitorNative } from '../../../core/app-platform';
import { saveTextFile } from '../../../core/native-bridge';
import { copyOrShareText, printHtmlApk, shareOutcomeLabel, type ApkShareOutcome } from '../../../core/apk-share';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import {
  relativeStrengthFullReport,
  dotsScore,
  wilksScore,
  ipfGLPoints,
} from '../../../engines/pro/relative-strength.engine';
import {
  buildStrengthReportText,
  buildStrengthPrintHtml,
  buildStrengthHistoryCsv,
  buildStrengthCoachJson,
  buildStrengthTestDayIcs,
} from '../../../engines/pro/strength-export.engine';
import type { Sex } from '../../../engines/pro/relative-strength.engine';
import { ActionRow, MetricRow, Note, Worksheet } from './StudioKit';
import { ExplainButton, ExplainSheet } from './StudioExplainSheet';
import {
  StrengthForecastCard,
  StrengthHistoryCard,
  StrengthProfileCard,
  buildStrengthScorecardText,
} from './StudioStrengthExtras';
import { exportStrengthScorecardJson, exportStrengthScorecardPng } from './strength-scorecard-png';
import { OplHistoryCard } from './StudioOplCard';
import { StudioGymSummaryCard } from './StudioGymSummaryCard';
import { buildStrengthProfile, resolveExtraLiftId } from '../../../engines/studios/strength-profile.engine';
import { loadStrengthHistoryFromStorage } from '../../../engines/studios/strength-history.engine';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { sessionToWorkoutLog } from '../../../engines/strength-diary.engine';
import type { WorkoutLog } from '../../../core/types';

function notifyToast(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

function downloadFile(name: string, content: string, mime: string) {
  if (isCapacitorNative()) {
    saveTextFile(name, content)
      .then((ok) =>
        notifyToast(
          ok ? `📥 ${name} сохранён / открыт Share` : '⚠️ Не удалось сохранить файл',
          ok ? 'success' : 'warning',
        ),
      )
      .catch(() => notifyToast('⚠️ Не удалось сохранить файл', 'warning'));
    return;
  }
  try {
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    notifyToast('⚠️ Не удалось скачать файл', 'warning');
  }
}

const ACCENT = 'var(--ts-signal, var(--accent))';
const CARD: React.CSSProperties = {
  background: 'var(--ts-surface, var(--surface-1, #12161d))',
  border: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
  borderRadius: 12,
  padding: 12,
  marginBottom: 10,
  transition: 'border-color 0.14s ease',
};

type StrengthAnalysisHubMode = '1rm' | 'vbt' | 'relstrength' | 'norms' | 'analytics';

export interface HubSnapshot {
  sex: Sex;
  bw: number;
  squat: number;
  bench: number;
  dead: number;
  ohp: number;
}
const MODE_DEFS: Array<{ m: StrengthAnalysisHubMode; label: string; icon: string; desc: string; accent: string }> = [
  { m: '1rm', label: '1RM', icon: '1rm', desc: '7 формул, консенсус', accent: 'var(--ts-signal, var(--accent))' },
  { m: 'vbt', label: 'VBT', icon: 'vbt', desc: 'скорость штанги', accent: 'var(--info, #1e90ff)' },
  {
    m: 'relstrength',
    label: 'Отн. сила',
    icon: 'rel',
    desc: 'DOTS/Wilks/IPF GL графически',
    accent: 'var(--accent-purple, #a78bfa)',
  },
  {
    m: 'norms',
    label: 'Нормативы',
    icon: 'norms',
    desc: 'разряды + очки + попытки',
    accent: 'var(--warning, #ffa502)',
  },
  {
    m: 'analytics',
    label: 'Аналитика',
    icon: 'analytics',
    desc: 'процентили, соотношения, MEV',
    accent: 'var(--success, #2ed573)',
  },
];

const SNAP_KEY = 'he_strength_hub_snapshot_v1';

function readInitialSnapshot(): HubSnapshot {
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return {
        sex: s?.sex === 'female' ? 'female' : 'male',
        bw: typeof s?.bw === 'number' && s.bw > 0 ? s.bw : 83,
        squat: typeof s?.squat === 'number' && s.squat >= 0 ? s.squat : 180,
        bench: typeof s?.bench === 'number' && s.bench >= 0 ? s.bench : 120,
        dead: typeof s?.dead === 'number' && s.dead >= 0 ? s.dead : 220,
        ohp: typeof s?.ohp === 'number' && s.ohp >= 0 ? s.ohp : 60,
      };
    }
  } catch {
    /* ignore */
  }
  try {
    const p: any = getProfile()?.settings;
    return {
      sex: p?.personal?.sex === 'female' ? 'female' : 'male',
      bw: Number(p?.personal?.weight) || 83,
      squat: Number(p?.strengthBaselines?.squat) || 180,
      bench: Number(p?.strengthBaselines?.bench) || 120,
      dead: Number(p?.strengthBaselines?.dead) || 220,
      ohp: Number(p?.strengthBaselines?.ohp) || 60,
    };
  } catch {
    return { sex: 'male', bw: 83, squat: 180, bench: 120, dead: 220, ohp: 60 };
  }
}

export const StrengthAnalysisHub: React.FC<{ initialMode?: StrengthAnalysisHubMode }> = ({ initialMode }) => {
  const [mode, setMode] = useState<StrengthAnalysisHubMode>(initialMode ?? '1rm');
  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  const initialSnap = useMemo(() => readInitialSnapshot(), []);
  const [sex, setSex] = useState<Sex>(initialSnap.sex);
  const [bw, setBw] = useState<number>(initialSnap.bw);
  const [squat, setSquat] = useState<number>(initialSnap.squat);
  const [bench, setBench] = useState<number>(initialSnap.bench);
  const [dead, setDead] = useState<number>(initialSnap.dead);
  const [ohp, setOhp] = useState<number>(initialSnap.ohp);

  useEffect(() => {
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify({ sex, bw, squat, bench, dead, ohp }));
      notifyIntelUpdated();
    } catch {
      /* ignore */
    }
  }, [sex, bw, squat, bench, dead, ohp]);

  const autofillFromDiaryAndProfile = useCallback(() => {
    const updated: string[] = [];
    try {
      const p: any = getProfile()?.settings;
      if (p?.personal?.sex) {
        setSex(p.personal.sex === 'female' ? 'female' : 'male');
        updated.push('пол');
      }
      if (Number(p?.personal?.weight) > 0) {
        setBw(Number(p.personal.weight));
        updated.push('вес');
      }
      if (Number(p?.strengthBaselines?.squat) > 0) {
        setSquat(Number(p.strengthBaselines.squat));
        updated.push('присед');
      }
      if (Number(p?.strengthBaselines?.bench) > 0) {
        setBench(Number(p.strengthBaselines.bench));
        updated.push('жим');
      }
      if (Number(p?.strengthBaselines?.dead) > 0) {
        setDead(Number(p.strengthBaselines.dead));
        updated.push('тяга');
      }
      if (Number(p?.strengthBaselines?.ohp) > 0) {
        setOhp(Number(p.strengthBaselines.ohp));
        updated.push('жим стоя');
      }
    } catch {
      /* ignore */
    }
    try {
      const histRaw = JSON.parse(localStorage.getItem('he_onerm_history_v1') || '[]');
      if (Array.isArray(histRaw)) {
        const bestBy = (re: RegExp) =>
          histRaw
            .filter((h: any) => re.test(String(h?.lift || h?.exercise || '')))
            .reduce((mx: number, h: any) => Math.max(mx, Number(h?.e1rm || h?.value || 0)), 0);
        const sq = bestBy(/squat|присед/i);
        const bn = bestBy(/bench|жим\s*л[её]ж/i);
        const dl = bestBy(/dead|станов|тяга/i);
        const op = bestBy(/ohp|жим\s*стоя|армейск/i);
        if (sq > 0) {
          setSquat(Math.round(sq));
          updated.push('присед (1RM)');
        }
        if (bn > 0) {
          setBench(Math.round(bn));
          updated.push('жим (1RM)');
        }
        if (dl > 0) {
          setDead(Math.round(dl));
          updated.push('тяга (1RM)');
        }
        if (op > 0) {
          setOhp(Math.round(op));
          updated.push('жим стоя (1RM)');
        }
      }
    } catch {
      /* ignore */
    }
    notifyToast(
      updated.length
        ? `📥 Подтянуто: ${Array.from(new Set(updated)).join(', ')}`
        : '📥 В профиле и истории 1RM нет данных',
      updated.length ? 'success' : 'info',
    );
  }, []);

  const total = squat + bench + dead;
  const snapshot: HubSnapshot = useMemo(
    () => ({ sex, bw, squat, bench, dead, ohp }),
    [sex, bw, squat, bench, dead, ohp],
  );
  const patchHub = useCallback((patch: Partial<HubSnapshot>) => {
    if (patch.sex) setSex(patch.sex);
    if (typeof patch.bw === 'number') setBw(patch.bw);
    if (typeof patch.squat === 'number') setSquat(patch.squat);
    if (typeof patch.bench === 'number') setBench(patch.bench);
    if (typeof patch.dead === 'number') setDead(patch.dead);
    if (typeof patch.ohp === 'number') setOhp(patch.ohp);
  }, []);
  const report = useMemo(() => relativeStrengthFullReport(squat, bench, dead, bw, sex), [squat, bench, dead, bw, sex]);
  const dots = useMemo(() => dotsScore(total, bw, sex), [total, bw, sex]);
  const wilks = useMemo(() => wilksScore(total, bw, sex), [total, bw, sex]);
  const ipfgl = useMemo(() => ipfGLPoints(total, bw, sex), [total, bw, sex]);
  // L-S2/L-S4: история e1RM/PR/вехи из дневника (пусто → честное состояние).
  // Перечитываем при изменении дневника (storage/события Intel), а не только на маунте.
  const [histTick, setHistTick] = useState(0);
  useEffect(() => {
    const bump = () => setHistTick((t) => t + 1);
    const events = ['storage', 'he-intel-updated', 'he-strength-sport-plan-saved'];
    for (const ev of events) window.addEventListener(ev, bump);
    return () => {
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, []);
  const strengthHistory = useMemo(() => loadStrengthHistoryFromStorage(), [histTick]);
  // L-S1: доп. лифты (до 14 всего) из истории дневника — только справочно, без норматива в Score.
  const extraLifts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const ex of strengthHistory.exercises) {
      const best = ex.bestE1rm;
      if (best == null || !Number.isFinite(best) || best <= 0) continue;
      const id = resolveExtraLiftId(ex.exerciseId) ?? resolveExtraLiftId(ex.exerciseName);
      if (!id) continue;
      out[id] = Math.max(out[id] ?? 0, best);
    }
    return out;
  }, [strengthHistory]);
  // L-S1/L-S6: Strength Score + Symmetry + Weak Points + паттерны + структурные соотношения.
  const strengthProfile = useMemo(
    () => buildStrengthProfile({ sex, bw, squat, bench, dead, ohp, extras: extraLifts }),
    [sex, bw, squat, bench, dead, ohp, extraLifts],
  );
  // L-S2: прогноз достижения нормативов (StandardForecastCard) по сессиям дневника.
  const forecastSessions = useMemo<WorkoutLog[]>(() => {
    try {
      return loadSessions().map(sessionToWorkoutLog);
    } catch {
      return [];
    }
  }, [histTick]);
  const [explainTopic, setExplainTopic] = useState<string | null>(null);
  const [scorecardOutcome, setScorecardOutcome] = useState<{
    kind: 'png' | 'json';
    outcome: ApkShareOutcome;
  } | null>(null);

  // Предупреждение о дисбалансе — из того же analyzeRatios (через профиль силы),
  // без дублирующих порогов: единый источник истины для экрана и движка.
  const ratioAlert = useMemo(() => {
    const ratios = strengthProfile.ratios;
    if (!ratios.length) return null;
    const off = ratios.filter((r) => r.status !== 'ok');
    if (!off.length) return 'Баланс присед : жим : тяга в целевом диапазоне';
    return off
      .map(
        (r) =>
          `${r.label} ${r.valuePct}% — ${r.status === 'low' ? 'ниже' : 'выше'} диапазона ${r.targetRange[0]}–${r.targetRange[1]}%`,
      )
      .join(' · ');
  }, [strengthProfile]);

  const exportPayload = () => ({
    sex,
    bw,
    squat,
    bench,
    dead,
    ohp,
    total,
    dots,
    wilks,
    ipfgl,
    relative: report.relative,
    levelLabel: report.classification.label,
    lifts: {
      squat: { rs: report.lifts.squat.rs, label: report.lifts.squat.label },
      bench: { rs: report.lifts.bench.rs, label: report.lifts.bench.label },
      deadlift: { rs: report.lifts.deadlift.rs, label: report.lifts.deadlift.label },
    },
  });

  const shareScorecard = async (kind: 'png' | 'json') => {
    if (!strengthProfile.hasData) return;
    let outcome: ApkShareOutcome = 'failed';
    try {
      outcome =
        kind === 'png'
          ? await exportStrengthScorecardPng(strengthProfile)
          : await exportStrengthScorecardJson(strengthProfile);
    } catch {
      outcome = 'failed';
    }
    setScorecardOutcome({ kind, outcome });
    const what = kind === 'png' ? 'PNG-карточка' : 'JSON-карточка';
    notifyToast(
      outcome === 'failed' ? `Не удалось сохранить ${what}` : `${what}: ${shareOutcomeLabel(outcome)}`,
      outcome === 'failed' ? 'warning' : 'success',
    );
  };

  const btnStyle: React.CSSProperties = {
    flex: '1 1 140px',
    minHeight: 44,
    padding: '8px 10px',
    borderRadius: 10,
    border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
    background: 'var(--surface-2, #181d26)',
    color: 'var(--text, #f8fafc)',
    fontWeight: 700,
    fontSize: 11,
    cursor: 'pointer',
  };

  return (
    <div
      className="train-strength tstudio"
      data-studio="load"
      style={{ padding: '4px 0 18px', color: 'var(--ts-text, var(--text, #f8fafc))', maxWidth: 820, margin: '0 auto' }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Анализ силы — единый центр
        </h2>
        <p className="tstudio-stage-sub">
          Один снапшот (пол/вес/присед/жим/тяга) → 1RM + VBT + отн. сила + нормативы + аналитика. Без дублей.
        </p>
        <MetricRow
          ariaLabel="Сводка силы"
          items={[
            { label: 'Тотал', value: total, unit: 'кг', hint: `${report.relative}×BW` },
            { label: 'DOTS / Wilks', value: dots, hint: `Wilks ${wilks} · IPF GL ${ipfgl}` },
            {
              label: 'Уровень',
              value: report.classification.label,
              hint: `${report.lifts.squat.class} / ${report.lifts.bench.class} / ${report.lifts.deadlift.class}`,
            },
            { label: 'Присед / Жим / Тяга', value: `${squat} / ${bench} / ${dead}`, hint: `${ohp} стоя` },
          ]}
        />
      </header>

      {/* единый снапшот */}
      <div
        style={{
          ...CARD,
          borderTop: '1px solid var(--ts-rule-strong, var(--border-strong, rgba(255, 255, 255, 0.16)))',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--ts-display, Georgia, serif)' }}>
            Единый снапшот — ваши данные
          </div>
          <button type="button" className="tstudio-btn" onClick={autofillFromDiaryAndProfile}>
            📥 Из дневника / профиля
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
          <PopupSelect
            label="Пол"
            value={sex}
            options={[
              { id: 'male', label: '♂ Мужчина' },
              { id: 'female', label: '♀ Женщина' },
            ]}
            onChange={(v) => setSex(v as Sex)}
          />
          <PopupNumber label="Вес тела, кг" value={bw} min={30} max={250} suffix=" кг" onChange={setBw} />
          <PopupNumber label="Присед, кг" value={squat} min={0} suffix=" кг" onChange={setSquat} />
          <PopupNumber label="Жим, кг" value={bench} min={0} suffix=" кг" onChange={setBench} />
          <PopupNumber label="Тяга, кг" value={dead} min={0} suffix=" кг" onChange={setDead} />
          <PopupNumber label="Жим стоя, кг" value={ohp} min={0} suffix=" кг" onChange={setOhp} />
        </div>
        <div
          style={{
            fontSize: 12.5,
            color: 'var(--ts-dim, var(--text-dim, rgba(248, 250, 252, 0.68)))',
            marginTop: 10,
            textAlign: 'center',
          }}
        >
          Отн. сила: <b style={{ color: 'var(--accent-purple, #a78bfa)' }}>{report.relative}×BW</b> · класс{' '}
          <b style={{ color: ACCENT }}>{report.classification.label}</b> · {sex === 'male' ? 'мужские' : 'женские'}{' '}
          коэф. · Тотал {total} кг при {bw} кг
        </div>
        {ratioAlert && <Note tone="warn">{ratioAlert}</Note>}
      </div>

      {/* экспорт (Capacitor-safe) */}
      <ActionRow>
        <button
          type="button"
          className="tstudio-btn"
          data-kind="primary"
          onClick={() => {
            const text = buildStrengthReportText(exportPayload());
            void copyOrShareText('Сводка силы', text).then((res) => {
              notifyToast(
                res === 'copied'
                  ? 'Сводка скопирована тренеру'
                  : res === 'shared'
                    ? 'Сводка отправлена'
                    : 'Не удалось скопировать сводку',
                res === 'failed' ? 'warning' : 'success',
              );
            });
          }}
        >
          Копировать сводку тренеру
        </button>
        <button
          type="button"
          className="tstudio-btn"
          onClick={() => {
            const html = buildStrengthPrintHtml(exportPayload());
            void printHtmlApk(html, 'strength-report.html').then((outcome) => {
              if (outcome === 'failed')
                notifyToast('Не удалось открыть печать — разрешите всплывающие окна', 'warning');
            });
          }}
        >
          Печать / PDF
        </button>
        <button
          type="button"
          className="tstudio-btn"
          onClick={() => {
            try {
              const raw = localStorage.getItem('he_onerm_history_v1') || '[]';
              const hist = JSON.parse(raw);
              downloadFile(
                'strength-e1rm-history.csv',
                buildStrengthHistoryCsv(Array.isArray(hist) ? hist : []),
                'text/csv',
              );
            } catch {
              notifyToast('Нет истории e1RM', 'warning');
            }
          }}
        >
          e1RM-история (CSV)
        </button>
        <button
          type="button"
          className="tstudio-btn"
          onClick={() => {
            downloadFile('strength-coach.json', buildStrengthCoachJson(exportPayload()), 'application/json');
            notifyToast('JSON тренеру подготовлен', 'success');
          }}
        >
          JSON тренеру
        </button>
        <button
          type="button"
          className="tstudio-btn"
          data-export="scorecard-png"
          disabled={!strengthProfile.hasData}
          title="PNG-карточка профиля силы 1080×1350 (офлайн)"
          onClick={() => void shareScorecard('png')}
        >
          PNG-карточка
        </button>
        <button
          type="button"
          className="tstudio-btn"
          data-export="scorecard-json"
          disabled={!strengthProfile.hasData}
          title="JSON-карточка профиля силы (he.strength.scorecard)"
          onClick={() => void shareScorecard('json')}
        >
          JSON-карточка
        </button>
        <button
          type="button"
          className="tstudio-btn"
          onClick={() => {
            const payload = {
              sex,
              bw,
              squat,
              bench,
              dead,
              ohp,
              total,
              dots,
              wilks,
              ipfgl,
              relative: report.relative,
              levelLabel: report.classification.label,
            };
            downloadFile('strength-test-day.ics', buildStrengthTestDayIcs(payload), 'text/calendar');
            notifyToast('Прикидка — ближайшая суббота', 'success');
          }}
        >
          Прикидка (.ics)
        </button>
        <button
          type="button"
          className="tstudio-btn"
          data-kind="ghost"
          onClick={() => {
            const fn = (window as any).__navigateToTrainingTab;
            if (typeof fn === 'function') fn('calc_plates');
            else notifyToast('Блины: Тренировки → Объём-хаб → Блины', 'info');
          }}
        >
          Раскладка блинов →
        </button>
        <ExplainButton topic="e1rm" label="Как считается 1RM" />
        <ExplainButton topic="dots" label="Как считается DOTS" />
      </ActionRow>
      {scorecardOutcome ? (
        <p className="tstudio-small tstudio-muted" role="status" data-scorecard-status={scorecardOutcome.kind}>
          {scorecardOutcome.kind === 'png' ? 'PNG-карточка' : 'JSON-карточка'}:{' '}
          {shareOutcomeLabel(scorecardOutcome.outcome)}
        </p>
      ) : null}
      <ExplainSheet open={explainTopic !== null} topic={explainTopic || ''} onClose={() => setExplainTopic(null)} />

      {/* навигация по блокам */}
      <div className="tstudio-seg" aria-label="Режимы анализа силы" style={{ marginTop: 14 }}>
        {MODE_DEFS.map(({ m, label, desc }) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            title={desc}
            aria-pressed={mode === m}
            className="tstudio-seg-tab"
          >
            {label}
          </button>
        ))}
      </div>

      {/* content */}
      <div>
        <Worksheet label={MODE_DEFS.find((x) => x.m === mode)!.label} desc={MODE_DEFS.find((x) => x.m === mode)!.desc}>
          {mode === '1rm' && <OneRmCalcTab snapshot={snapshot} onHubPatch={patchHub} />}
          {mode === 'vbt' && <VBTCalcTab snapshot={snapshot} onHubPatch={patchHub} />}
          {mode === 'relstrength' && <RelStrengthTab snapshot={snapshot} onHubPatch={patchHub} />}
          {mode === 'norms' && <PlNormsCalcTab snapshot={snapshot} onSnapshotChange={patchHub} />}
          {mode === 'analytics' && (
            <>
              <StrengthProfileCard
                profile={strengthProfile}
                onExplain={(topic) => setExplainTopic(topic)}
                onShare={() => {
                  const text = buildStrengthScorecardText(strengthProfile);
                  void copyOrShareText('Карточка силы', text).then((res) => {
                    notifyToast(
                      res === 'copied'
                        ? 'Карточка силы скопирована'
                        : res === 'shared'
                          ? 'Карточка силы отправлена'
                          : 'Не удалось скопировать карточку',
                      res === 'failed' ? 'warning' : 'success',
                    );
                  });
                }}
              />
              <StrengthHistoryCard history={strengthHistory} />
              {/* L-S2: прогноз достижения нормативов по дневнику (StandardForecastCard) */}
              <StrengthForecastCard sessions={forecastSessions} />
              {/* L-S3: кэш OpenPowerlifting и DOTS-история (сеть только по кнопке) */}
              <OplHistoryCard />
              <StrengthAnalyticsCard snapshot={snapshot} onHubPatch={patchHub} />
            </>
          )}
        </Worksheet>
        {mode === 'analytics' && <StudioGymSummaryCard />}
      </div>

      <p
        style={{
          fontSize: 12,
          color: 'var(--ts-dim, var(--text-dim, rgba(248, 250, 252, 0.68)))',
          marginTop: 12,
          lineHeight: 1.45,
          maxWidth: '64ch',
        }}
      >
        Единый хаб без дублей — ввод пол/вес/тотал один раз, все секции читают один снапшот. Формулы:
        Epley/Brzycki/Lander/Lombardi/Mayhew/O'Conner/Wathen (1RM), Gonzalez-Badillo VBT, DOTS (BVDK 2019)/Wilks
        (1994)/IPF GL (2020, classic/equipped/total/bench), Rippetoe/Kilgore + Israetel MEV/MAV/MRV.
      </p>
    </div>
  );
};

export default StrengthAnalysisHub;
