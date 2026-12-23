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
import { copyOrShareText } from '../../../core/apk-share';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import { relativeStrengthFullReport, dotsScore, wilksScore, ipfGLPoints } from '../../../engines/pro/relative-strength.engine';
import { buildStrengthReportText, buildStrengthPrintHtml, buildStrengthHistoryCsv, buildStrengthCoachJson, buildStrengthTestDayIcs } from '../../../engines/pro/strength-export.engine';
import type { Sex } from '../../../engines/pro/relative-strength.engine';

function notifyToast(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch { /* ignore */ }
}

function downloadFile(name: string, content: string, mime: string) {
  if (isCapacitorNative()) {
    saveTextFile(name, content)
      .then((ok) => notifyToast(ok ? `📥 ${name} сохранён / открыт Share` : '⚠️ Не удалось сохранить файл', ok ? 'success' : 'warning'))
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

const ACCENT = 'var(--accent, #00e68a)';
const CARD: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  padding: 12,
  marginBottom: 10,
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
  transition: 'border-color 0.18s ease, background-color 0.18s ease',
};

type StrengthAnalysisHubMode = '1rm' | 'vbt' | 'relstrength' | 'norms' | 'analytics';

export interface HubSnapshot { sex: Sex; bw: number; squat: number; bench: number; dead: number; ohp: number }
const MODE_DEFS: Array<{ m: StrengthAnalysisHubMode; label: string; icon: string; desc: string; accent: string }> = [
  { m: '1rm', label: '1RM', icon: '🎯', desc: '7 формул, консенсус', accent: 'var(--accent, #00e68a)' },
  { m: 'vbt', label: 'VBT', icon: '⚡', desc: 'Скорость штанги', accent: 'var(--info, #1e90ff)' },
  { m: 'relstrength', label: 'Отн. сила', icon: '⚖️', desc: 'DOTS/Wilks/IPF GL сравнение', accent: 'var(--accent-purple, #a78bfa)' },
  { m: 'norms', label: 'Нормативы', icon: '🏆', desc: 'Разряды + очки + попытки', accent: 'var(--warning, #ffa502)' },
  { m: 'analytics', label: 'Аналитика', icon: '📊', desc: 'Процентили, соотношения, MEV', accent: 'var(--success, #2ed573)' },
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
  } catch { /* ignore */ }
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
    } catch { /* ignore */ }
  }, [sex, bw, squat, bench, dead, ohp]);

  const autofillFromDiaryAndProfile = useCallback(() => {
    const updated: string[] = [];
    try {
      const p: any = getProfile()?.settings;
      if (p?.personal?.sex) { setSex(p.personal.sex === 'female' ? 'female' : 'male'); updated.push('пол'); }
      if (Number(p?.personal?.weight) > 0) { setBw(Number(p.personal.weight)); updated.push('вес'); }
      if (Number(p?.strengthBaselines?.squat) > 0) { setSquat(Number(p.strengthBaselines.squat)); updated.push('присед'); }
      if (Number(p?.strengthBaselines?.bench) > 0) { setBench(Number(p.strengthBaselines.bench)); updated.push('жим'); }
      if (Number(p?.strengthBaselines?.dead) > 0) { setDead(Number(p.strengthBaselines.dead)); updated.push('тяга'); }
      if (Number(p?.strengthBaselines?.ohp) > 0) { setOhp(Number(p.strengthBaselines.ohp)); updated.push('жим стоя'); }
    } catch { /* ignore */ }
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
        if (sq > 0) { setSquat(Math.round(sq)); updated.push('присед (1RM)'); }
        if (bn > 0) { setBench(Math.round(bn)); updated.push('жим (1RM)'); }
        if (dl > 0) { setDead(Math.round(dl)); updated.push('тяга (1RM)'); }
        if (op > 0) { setOhp(Math.round(op)); updated.push('жим стоя (1RM)'); }
      }
    } catch { /* ignore */ }
    notifyToast(
      updated.length ? `📥 Подтянуто: ${Array.from(new Set(updated)).join(', ')}` : '📥 В профиле и истории 1RM нет данных',
      updated.length ? 'success' : 'info',
    );
  }, []);

  const total = squat + bench + dead;
  const snapshot: HubSnapshot = useMemo(() => ({ sex, bw, squat, bench, dead, ohp }), [sex, bw, squat, bench, dead, ohp]);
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

  const ratioAlert = useMemo(() => {
    if (squat <= 0 || bench <= 0 || dead <= 0) return null;
    const benchToSquat = bench / squat;
    const squatToDead = squat / dead;
    const hints: string[] = [];
    if (benchToSquat > 0.85) hints.push(`жим высокий к приседу (${Math.round(benchToSquat * 100)}%) — акцент на ноги`);
    else if (benchToSquat < 0.55) hints.push(`жим отстаёт от приседа (${Math.round(benchToSquat * 100)}%)`);
    if (squatToDead > 0.95) hints.push(`тяга близка/ниже приседа (${Math.round(squatToDead * 100)}%)`);
    else if (squatToDead < 0.68) hints.push(`присед отстаёт от тяги (${Math.round(squatToDead * 100)}%)`);
    return hints.length ? hints.join(' · ') : 'Баланс присед : жим : тяга в рабочем диапазоне';
  }, [squat, bench, dead]);

  const exportPayload = () => ({
    sex, bw, squat, bench, dead, ohp, total, dots, wilks, ipfgl,
    relative: report.relative,
    levelLabel: report.classification.label,
    lifts: {
      squat: { rs: report.lifts.squat.rs, label: report.lifts.squat.label },
      bench: { rs: report.lifts.bench.rs, label: report.lifts.bench.label },
      deadlift: { rs: report.lifts.deadlift.rs, label: report.lifts.deadlift.label },
    },
  });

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
    <div className="train-strength ath-scope" style={{ padding: '10px 8px 18px', color: 'var(--text, #f8fafc)', maxWidth: 760, margin: '0 auto' }}>
      {/* header */}
      <div style={{ ...CARD, padding: '14px 14px 12px', border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))', position: 'relative', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <div style={{ width: 34, height: 34, borderRadius: 'var(--ath-radius-sm, 10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))', border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))', color: ACCENT, fontWeight: 900, fontSize: 16 }}>🏋️</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text, #f8fafc)', lineHeight: 1.1 }}>Анализ силы — единый центр</div>
            <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248, 250, 252, 0.68))', lineHeight: 1.35 }}>Один снапшот (пол/вес/присед/жим/тяга) → 1RM + VBT + отн. сила + нормативы + аналитика. Без дублей.</div>
          </div>
          <span style={{ fontSize: 10, padding: '4px 10px', borderRadius: 999, background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))', border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))', color: ACCENT, fontWeight: 800, whiteSpace: 'nowrap' }}>без дублей</span>
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248, 250, 252, 0.68))', background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))', border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px 10px', lineHeight: 1.45 }}>
          <b style={{ color: 'var(--text, #f8fafc)' }}>Как работает:</b> вверху — единый ввод (пол/вес/3 движения). Он один раз питает все 5 секций ниже. <span style={{ color: ACCENT }}>1RM</span> — 7 формул + консенсус, <span style={{ color: 'var(--info, #1e90ff)' }}>VBT</span> — скорость, <span style={{ color: 'var(--accent-purple, #a78bfa)' }}>отн. сила</span> — DOTS/Wilks/IPF GL, <span style={{ color: 'var(--warning, #ffa502)' }}>нормативы</span> — разряды + попытки, <span style={{ color: 'var(--success, #2ed573)' }}>аналитика</span> — процентили. Переключение вкладок не сбрасывает ввод.
        </div>
      </div>

      {/* единый снапшот */}
      <div style={{ ...CARD, border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: ACCENT }}>🎛 Единый снапшот — ваши данные</div>
          <button
            type="button"
            onClick={autofillFromDiaryAndProfile}
            style={{
              minHeight: 44,
              padding: '6px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--info, #1e90ff)',
              background: 'var(--info-soft, rgba(56, 189, 248, 0.14))',
              color: 'var(--info, #1e90ff)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            📥 Из дневника / профиля
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))', gap: 6 }}>
          <PopupSelect label="Пол" value={sex} options={[{ id: 'male', label: '♂ Мужчина' }, { id: 'female', label: '♀ Женщина' }]} onChange={(v) => setSex(v as Sex)} />
          <PopupNumber label="Вес тела, кг" value={bw} min={30} max={250} suffix=" кг" onChange={setBw} />
          <div style={{ display: 'flex', alignItems: 'end', justifyContent: 'center', paddingBottom: 2 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>Тотал</div>
              <div style={{ fontSize: 18, fontWeight: 900, color: ACCENT }}>{total} <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>кг</span></div>
            </div>
          </div>
          <PopupNumber label="Присед, кг" value={squat} min={0} suffix=" кг" onChange={setSquat} />
          <PopupNumber label="Жим, кг" value={bench} min={0} suffix=" кг" onChange={setBench} />
          <PopupNumber label="Тяга, кг" value={dead} min={0} suffix=" кг" onChange={setDead} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 6, marginTop: 8 }}>
          <PopupNumber label="Жим стоя, кг" value={ohp} min={0} suffix=" кг" onChange={setOhp} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 6, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))', border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))' }}>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>DOTS</span><b style={{ color: ACCENT }}>{dots}</b>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>· Wilks</span><b style={{ color: 'var(--text, #f8fafc)' }}>{wilks}</b>
            <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>· IPF GL</span><b style={{ color: 'var(--text, #f8fafc)' }}>{ipfgl}</b>
          </div>
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248, 250, 252, 0.68))', marginTop: 8, padding: '7px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', background: 'var(--surface-subtle, rgba(255, 255, 255, 0.045))', border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))', textAlign: 'center' }}>
          Отн. сила: <b style={{ color: 'var(--accent-purple, #a78bfa)' }}>{report.relative}×BW</b> · класс <b style={{ color: ACCENT }}>{report.classification.label}</b> · {sex === 'male' ? '♂ мужские' : '♀ женские'} коэф. · Тотал {total} кг при {bw} кг
        </div>
        {ratioAlert && (
          <div style={{ fontSize: 10.5, color: 'var(--warning, #ffa502)', marginTop: 6, padding: '6px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', background: 'var(--warn-soft, rgba(255, 165, 2, 0.14))', border: '1px solid var(--warn-soft, rgba(255, 165, 2, 0.14))', textAlign: 'center' }}>
            ⚖️ {ratioAlert}
          </div>
        )}
      </div>

      {/* summary strip — адаптивная сетка для 320px+ */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6, marginBottom: 10 }}>
        <div style={{ ...CARD, marginBottom: 0, padding: 10, borderLeft: `3px solid ${ACCENT}`, minHeight: 68 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: ACCENT, letterSpacing: 0.4, textTransform: 'uppercase' }}>🎯 Тотал</div>
          <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text, #f8fafc)' }}>{total} <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>кг</span></div>
          <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>{report.relative}×BW</div>
        </div>
        <div style={{ ...CARD, marginBottom: 0, padding: 10, borderLeft: '3px solid var(--info, #1e90ff)', minHeight: 68 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--info, #1e90ff)', letterSpacing: 0.4, textTransform: 'uppercase' }}>🏆 DOTS / Wilks</div>
          <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text, #f8fafc)' }}>{dots} <span style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>/ {wilks}</span></div>
          <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>IPF GL {ipfgl}</div>
        </div>
        <div style={{ ...CARD, marginBottom: 0, padding: 10, borderLeft: '3px solid var(--accent-purple, #a78bfa)', minHeight: 68 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)', letterSpacing: 0.4, textTransform: 'uppercase' }}>📊 Уровень</div>
          <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text, #f8fafc)' }}>{report.classification.label}</div>
          <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>{report.lifts.squat.class} / {report.lifts.bench.class} / {report.lifts.deadlift.class}</div>
        </div>
        <div style={{ ...CARD, marginBottom: 0, padding: 10, borderLeft: '3px solid var(--warning, #ffa502)', minHeight: 68 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--warning, #ffa502)', letterSpacing: 0.4, textTransform: 'uppercase' }}>⚖️ Присед / Жим / Тяга</div>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{squat} / {bench} / {dead}</div>
          <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>{ohp} стоя</div>
        </div>
      </div>

      {/* экспорт (Capacitor-safe) */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => {
            const text = buildStrengthReportText(exportPayload());
            void copyOrShareText('Сводка силы', text).then((res) => {
              notifyToast(
                res === 'copied' ? '📋 Сводка скопирована тренеру' : res === 'shared' ? '📤 Сводка отправлена' : '⚠️ Не удалось скопировать сводку',
                res === 'failed' ? 'warning' : 'success',
              );
            });
          }}
          style={{ ...btnStyle, flex: '1 1 160px', border: '1px solid var(--accent-line, rgba(0, 230, 138, 0.45))', background: 'var(--accent-soft, rgba(0, 230, 138, 0.14))', color: ACCENT, fontWeight: 800 }}
        >
          📋 Копировать сводку тренеру
        </button>
        <button
          type="button"
          onClick={() => {
            const html = buildStrengthPrintHtml(exportPayload());
            if (isCapacitorNative()) {
              downloadFile('strength-report.html', html, 'text/html');
              return;
            }
            const w = window.open('', '_blank');
            if (!w) { notifyToast('⚠️ Разрешите всплывающие окна для печати', 'warning'); return; }
            w.document.write(html);
            w.document.close();
          }}
          style={btnStyle}
        >
          🖨 Печать / PDF
        </button>
        <button
          type="button"
          onClick={() => {
            try {
              const raw = localStorage.getItem('he_onerm_history_v1') || '[]';
              const hist = JSON.parse(raw);
              downloadFile('strength-e1rm-history.csv', buildStrengthHistoryCsv(Array.isArray(hist) ? hist : []), 'text/csv');
            } catch {
              notifyToast('⚠️ Нет истории e1RM', 'warning');
            }
          }}
          style={btnStyle}
        >
          📥 e1RM-история (CSV)
        </button>
        <button
          type="button"
          onClick={() => {
            downloadFile('strength-coach.json', buildStrengthCoachJson(exportPayload()), 'application/json');
            notifyToast('📥 JSON тренеру подготовлен', 'success');
          }}
          style={btnStyle}
        >
          📥 JSON тренеру
        </button>
        <button
          type="button"
          onClick={() => {
            const payload = { sex, bw, squat, bench, dead, ohp, total, dots, wilks, ipfgl, relative: report.relative, levelLabel: report.classification.label };
            downloadFile('strength-test-day.ics', buildStrengthTestDayIcs(payload), 'text/calendar');
            notifyToast('📅 Прикидка — ближайшая суббота', 'success');
          }}
          style={btnStyle}
        >
          📅 Прикидка (.ics)
        </button>
        <button
          type="button"
          onClick={() => {
            const fn = (window as any).__navigateToTrainingTab;
            if (typeof fn === 'function') fn('calc_plates');
            else notifyToast('🧮 Блины: Тренировки → Объём-хаб → Блины', 'info');
          }}
          style={{ ...btnStyle, border: '1px solid var(--info, #1e90ff)', background: 'var(--info-soft, rgba(56, 189, 248, 0.14))', color: 'var(--info, #1e90ff)' }}
        >
          🧮 Раскладка блинов →
        </button>
      </div>

      {/* навигация по блокам */}
      <div style={{ position: 'static', margin: '-2px -8px 10px', padding: '8px', background: 'var(--surface-1, #12161d)', borderBottom: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))', display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {MODE_DEFS.map(({ m, label, icon, desc, accent }) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            title={desc}
            style={{
              flex: '0 0 auto', minHeight: 44, display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 20, cursor: 'pointer', fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap',
              border: mode === m ? `1px solid ${accent}` : '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
              background: mode === m ? 'var(--surface-2, #181d26)' : 'var(--surface-subtle, rgba(255, 255, 255, 0.045))',
              color: mode === m ? accent : 'var(--text, #f8fafc)', transition: 'all 0.16s',
            }}
          >
            <span>{icon}</span> {label}
          </button>
        ))}
      </div>

      {/* content */}
      <div style={{ ...CARD, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 26, height: 26, borderRadius: 'var(--ath-radius-sm, 10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))', fontSize: 14 }}>{MODE_DEFS.find((x) => x.m === mode)!.icon}</span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 900, color: MODE_DEFS.find((x) => x.m === mode)!.accent }}>{MODE_DEFS.find((x) => x.m === mode)!.label} · {MODE_DEFS.find((x) => x.m === mode)!.desc}</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))' }}>{mode === '1rm' ? 'Вес×повторы → 1RM' : mode === 'vbt' ? 'Скорость штанги → %1RM/вес' : mode === 'relstrength' ? 'DOTS/Wilks/IPF GL вне категорий' : mode === 'norms' ? 'Разряды + очки + попытки' : 'Процентили и объём'}</div>
          </div>
        </div>
        <div style={{ padding: 10 }}>
          {mode === '1rm' && <OneRmCalcTab snapshot={snapshot} onHubPatch={patchHub} />}
          {mode === 'vbt' && <VBTCalcTab snapshot={snapshot} onHubPatch={patchHub} />}
          {mode === 'relstrength' && <RelStrengthTab snapshot={snapshot} onHubPatch={patchHub} />}
          {mode === 'norms' && <PlNormsCalcTab snapshot={snapshot} onSnapshotChange={patchHub} />}
          {mode === 'analytics' && <StrengthAnalyticsCard snapshot={snapshot} onHubPatch={patchHub} />}
        </div>
      </div>

      <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248, 250, 252, 0.58))', textAlign: 'center', marginTop: 10, lineHeight: 1.45 }}>
        Единый хаб без дублей — ввод пол/вес/тотал один раз, все секции читают один снапшот. Формулы: Epley/Brzycki/Lander/Lombardi/Mayhew/O'Conner/Wathen (1RM), Gonzalez-Badillo VBT, DOTS (BVDK 2019)/Wilks (1994)/IPF GL (2020, classic/equipped/total/bench), Rippetoe/Kilgore + Israetel MEV/MAV/MRV.
      </div>
    </div>
  );
};

export default StrengthAnalysisHub;
