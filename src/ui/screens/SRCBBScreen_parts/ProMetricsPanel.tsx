/**
 * ProMetricsPanel.tsx — P12: UI-интеграция проф-движков.
 * REUSE P1/P3/P4/P6/P9. Калькулятор относительной силы + монитор тренировочной нагрузки (sRPE/ACWR/fitness-fatigue)
 * + панель проф-авторегуляции (readiness/ACWR/velocity-loss → корректировка плана).
 *
 * @deprecated Сам `ProMetricsPanel` не смонтирован ни в одном экране (аудит P2, Sep 22 2026):
 * относительная сила/DOTS живут в `PLToolsCard` (Sheiko Gate + DOTS), нагрузка — в «Интеллекте».
 * Файл НЕ удаляем: `FFChart` из него — живой (импортируется `bb-step-adjust`).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { relativeStrengthReport } from '../../../engines/pro/relative-strength.engine';
import { trainingLoadReport, toDailyLoads, acuteChronicRatio } from '../../../engines/pro/training-load.engine';
import { autoRegulate } from '../../../engines/pro/autoregulation-pro.engine';
import { listSchemes, generateProgression } from '../../../engines/pro/progression-pro.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { PL_NORM_TABLES, classifyTotal, findCategory, findCategoryByLabel, classifyTotalForCategory, getNormTable, RANK_ORDER, RANK_LABELS, NORM_EXPLANATIONS, CATEGORY_EXPLANATION, type ClassificationResult, type NormTable, type Federation, type Discipline, type Sex } from '../../../engines/pl-norms.engine';
import { getProfile } from '../../../core/profile-manager';
import { localIsoDate } from '../../../core/local-date';

const CARD: React.CSSProperties = { background: 'var(--surface-1, #12161d)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius, 14px)', padding: 12, margin: '6px 0', boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' };
const ACCENT = 'var(--accent, #00e68a)';
const H: React.CSSProperties = { color: 'var(--text, #f8fafc)', fontSize: 14, fontWeight: 700, margin: '4px 0 6px' };
const SMALL: React.CSSProperties = { color: 'var(--text-secondary, rgba(248,250,252,0.82))', fontSize: 12, lineHeight: 1.4 };
const LABEL: React.CSSProperties = { color: 'var(--text-muted, rgba(248,250,252,0.58))', fontSize: 11, margin: '4px 0 2px', textTransform: 'uppercase', letterSpacing: '0.04em' };
const IN: React.CSSProperties = { background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px', minHeight: 48, width: '100%', boxSizing: 'border-box' as const };
const ROW: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: 'var(--text, #f8fafc)' };
const zoneColor = (z: string) => z === 'dangerous' ? 'var(--danger, #ff4757)' : z === 'caution' ? 'var(--warning, #ffa502)' : z === 'undertrained' ? 'var(--info, #1e90ff)' : ACCENT;

const SEC: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 'var(--ath-radius-sm, 10px)', marginBottom: 8, fontWeight: 700, fontSize: 13, color: 'var(--text, #f8fafc)', background: 'var(--surface-2, #181d26)', borderLeft: '3px solid var(--accent, #00e68a)' };
const Badge: React.FC<{ color: string; children: React.ReactNode }> = ({ color, children }) => (
  <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 'var(--ath-radius-sm, 10px)', fontSize: 10, fontWeight: 700, color, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-strong, rgba(255,255,255,0.16))' }}>{children}</span>
);


// Canvas-график fitness-fatigue (performance кривая) + ACWR-зона (P12 wire #3)
export const FFChart: React.FC<{ series: { date: string; fitness: number; fatigue: number; performance: number }[] }> = ({ series }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const dpr = window.devicePixelRatio || 1; const rect = cv.getBoundingClientRect();
    cv.width = rect.width * dpr; cv.height = 130 * dpr; ctx.scale(dpr, dpr);
    const w = rect.width, h = 130; const pad = { top: 14, right: 8, bottom: 16, left: 8 };
    const drawW = w - pad.left - pad.right, drawH = h - pad.top - pad.bottom;
    ctx.fillStyle = '#2c2c2e'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8e8e93'; ctx.font = '10px sans-serif'; ctx.fillText('Fitness-Fatigue (performance)', pad.left, 11);
    if (!series || series.length < 2) { ctx.fillStyle = '#666'; ctx.fillText('нужно ≥2 сессии', w/2-40, h/2); return; }
    const perf = series.map(p => p.performance);
    const min = Math.min(...perf), max = Math.max(...perf);
    const span = max - min || 1;
    const xStep = drawW / (series.length - 1);
    const y = (v: number) => pad.top + drawH - ((v - min) / span) * drawH;
    ctx.strokeStyle = '#3a3a3c'; ctx.beginPath(); ctx.moveTo(pad.left, pad.top + drawH/2); ctx.lineTo(w-pad.right, pad.top+drawH/2); ctx.stroke();
    ctx.strokeStyle = '#00e68a'; ctx.lineWidth = 2; ctx.beginPath();
    perf.forEach((v, i) => { const x = pad.left + i * xStep; i === 0 ? ctx.moveTo(x, y(v)) : ctx.lineTo(x, y(v)); });
    ctx.stroke();
  }, [series]);
  return <canvas ref={ref} style={{ width: '100%', height: 130, display: 'block', marginTop: 8 }} />;
};

export const ProMetricsPanel: React.FC = () => {
  // ── Относительная сила ──
  const [squat, setSquat] = useState<number>(200);
  const [bench, setBench] = useState<number>(140);
  const [deadlift, setDeadlift] = useState<number>(260);
  const [bw, setBw] = useState<number>(90);
  const [sex, setSex] = useState<'male' | 'female'>(() => { try { return (getProfile().settings as any)?.personal?.sex === 'female' ? 'female' : 'male'; } catch { return 'male'; } });
  const total = squat + bench + deadlift;
  const rs = useMemo(() => relativeStrengthReport(total, bw, sex), [total, bw, sex]);

  // ── Нормативы по весовой категории ──
  const [federation, setFederation] = useState<Federation>('wrpf_untested');
  const [discipline, setDiscipline] = useState<Discipline>('total');
  const [manualCat, setManualCat] = useState<string>(''); // пусто = авто по весу
  const disciplineOptions = useMemo(() => {
    const all = PL_NORM_TABLES.filter(t => t.federation === federation && t.sex === sex);
    const labels: Record<Discipline, string> = { total: 'Троеборье', bench: 'Жим лёжа', deadlift: 'Становая тяга', squat: 'Присед' };
    if (federation === 'fpr_ipf' && sex === 'male') return [{ value: 'total' as Discipline, label: 'Троеборье' }];
    if (federation === 'fpr_ipf' && sex === 'female') return [{ value: 'total' as Discipline, label: 'Троеборье' }, { value: 'bench' as Discipline, label: 'Жим лёжа' }]
      .filter(o => all.some(t => t.discipline === o.value));
    return all.map(t => ({ value: t.discipline, label: labels[t.discipline] || t.discipline }));
  }, [federation, sex]);
  const normTable = useMemo(() => getNormTable(federation, discipline, sex) || PL_NORM_TABLES.find(t => t.sex === sex) || PL_NORM_TABLES[0], [federation, discipline, sex]);
  const autoCat = useMemo(() => findCategory(normTable, bw), [normTable, bw]);
  const effectiveCat = useMemo(() => {
    if (manualCat) {
      const f = findCategoryByLabel(normTable, manualCat);
      if (f) return f;
    }
    return autoCat;
  }, [normTable, manualCat, autoCat]);
  const liftValue = discipline === 'bench' ? bench : discipline === 'deadlift' ? deadlift : discipline === 'squat' ? squat : total;
  const classif = useMemo(() => classifyTotalForCategory(normTable, effectiveCat, liftValue), [normTable, effectiveCat, liftValue]);

  // Per-lift relative strength
  const liftRel = useMemo(() => ({
    squat: bw > 0 ? +(squat / bw).toFixed(2) : 0,
    bench: bw > 0 ? +(bench / bw).toFixed(2) : 0,
    deadlift: bw > 0 ? +(deadlift / bw).toFixed(2) : 0,
  }), [squat, bench, deadlift, bw]);

  // Per-lift classification (WRPF only, с учётом пола)
  const liftClassifs = useMemo(() => {
    const lifts: { key: Discipline; value: number; label: string }[] = [
      { key: 'squat', value: squat, label: 'Присед' },
      { key: 'bench', value: bench, label: 'Жим' },
      { key: 'deadlift', value: deadlift, label: 'Тяга' },
    ];
    return lifts.map(l => {
      const t = getNormTable(federation, l.key, sex);
      return t ? { ...l, classif: classifyTotal(t, bw, l.value) } : null;
    }).filter(Boolean) as { key: Discipline; value: number; label: string; classif: ClassificationResult }[];
  }, [federation, bw, squat, bench, deadlift, sex]);

  // ── Монитор нагрузки (sRPE × длительность) ──
  // P12 wire: реальные sRPE-сессии из дневника (srpe-store); демо-массив как fallback, если <2 реальных.
  const realSRPE = React.useMemo(() => loadSRPESessions(), []);
  const [sessions, setSessions] = useState<{ sRPE: number; duration: number }[]>(
    realSRPE.length >= 2
      ? realSRPE.map(r => ({ sRPE: r.sRPE, duration: r.durationMin }))
      : [
        { sRPE: 8, duration: 70 }, { sRPE: 7, duration: 60 }, { sRPE: 8, duration: 75 },
        { sRPE: 9, duration: 80 }, { sRPE: 7, duration: 65 }, { sRPE: 8, duration: 70 },
        { sRPE: 8, duration: 75 }, { sRPE: 9, duration: 85 },
      ]
  );
  const realCount = realSRPE.length;
  const tlReport = useMemo(() => {
    const today = new Date();
    const mapped = sessions.map((s, i) => { const d = new Date(today); d.setDate(d.getDate() - (sessions.length - 1 - i)); return { date: localIsoDate(d), sRPE: s.sRPE, durationMin: s.duration }; });
    return trainingLoadReport(mapped);
  }, [sessions]);

  // ── Проф-авторегуляция ──
  const [readiness, setReadiness] = useState<number>(75);
  const [fatigue, setFatigue] = useState<number>(40);
  const [hrvRatio, setHrvRatio] = useState<number>(1.0);
  const [sleepScore, setSleepScore] = useState<number>(70);
  const [lastRPE, setLastRPE] = useState<number>(8);
  const [vlPct, setVlPct] = useState<number>(15);
  const ar = useMemo(() => autoRegulate({
    readiness, acwr: { ratio: tlReport.acwr.ratio, zone: tlReport.acwr.zone },
    fatigue, hrvRatio, sleepScore, lastSessionRPE: lastRPE, lastVelocityLossPct: vlPct,
    plannedTopSetPct: 0.85, plannedRIR: 2, plannedVolumeMult: 1,
  }), [readiness, fatigue, hrvRatio, sleepScore, lastRPE, vlPct, tlReport.acwr]);

  // ── Прогрессии (список схем) ──
  const schemes = useMemo(() => listSchemes(), []);
  const [schemeId, setSchemeId] = useState<string>('531');
  const [e1rm, setE1rm] = useState<number>(120);
  const prog = useMemo(() => generateProgression(schemeId as any, e1rm), [schemeId, e1rm]);

  return (
    <div className="pl-prometrics">
      <div style={{ ...H, fontSize: 16, margin: "0 0 8px" }}>🧮 Pro-метрики <span style={{ fontSize: 10, color: "var(--text, #f8fafc)", fontWeight: 400 }}>проф-движки: e1RM · нагрузка · VBT · авторегуляция · относ. сила · прогрессии</span></div>

      {/* Относительная сила */}
      <div style={CARD}>
        <div style={{ ...SEC, borderLeftColor: 'var(--accent-purple, #a78bfa)' }}>🏋️ Калькулятор «сила / масса»</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
          <div><div style={LABEL}>Присед, кг</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={squat} onChange={e => setSquat(+e.target.value || 0)} /></div>
          <div><div style={LABEL}>Жим лёжа, кг</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={bench} onChange={e => setBench(+e.target.value || 0)} /></div>
          <div><div style={LABEL}>Тяга, кг</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={deadlift} onChange={e => setDeadlift(+e.target.value || 0)} /></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 8 }}>
          <div><div style={LABEL}>Вес тела, кг</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={bw} onChange={e => setBw(+e.target.value || 1)} /></div>
          <div><div style={LABEL}>Пол</div><select style={IN} value={sex} onChange={e => setSex(e.target.value as any)}><option value="male">М</option><option value="female">Ж</option></select></div>
          <div style={{ textAlign: 'center' }}>
            <div style={LABEL}>Тотал</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: ACCENT, lineHeight: '38px' }}>{total} <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', fontWeight: 400 }}>кг</span></div>
          </div>
        </div>

        {/* Per-lift relative strength bars */}
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>Относительная сила по движениям (× веса тела)</div>
          {[
            { label: 'Присед', value: liftRel.squat, color: 'var(--danger, #ff4757)' },
            { label: 'Жим', value: liftRel.bench, color: 'var(--info, #1e90ff)' },
            { label: 'Тяга', value: liftRel.deadlift, color: 'var(--warning, #ffa502)' },
          ].map(l => {
            const pct = Math.min(100, (l.value / 4) * 100);
            const level = l.value >= 2.5 ? 'Элита' : l.value >= 2.0 ? 'Опытный' : l.value >= 1.5 ? 'Средний' : 'Новичок';
            const lvlColor = l.value >= 2.5 ? ACCENT : l.value >= 2.0 ? 'var(--info, #1e90ff)' : l.value >= 1.5 ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)';
            return (
              <div key={l.label} style={{ marginBottom: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--text, #f8fafc)', marginBottom: 1 }}>
                  <span>{l.label}</span>
                  <span>{l.value}× <span style={{ color: lvlColor }}>({level})</span></span>
                </div>
                <div style={{ height: 4, borderRadius: 2, background: 'var(--surface-2, #181d26)' }}>
                  <div style={{ height: '100%', width: `${pct}%`, borderRadius: 2, background: l.color, opacity: 0.7 }} />
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 8, background: 'var(--danger-soft, rgba(255,71,87,0.14))', border: '1px solid var(--danger, #ff4757)', fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
          <b style={{ color: 'var(--text, #f8fafc)' }}>Как читать график по движениям:</b> длина полосы — килограммы движения ÷ вес тела (×BW). Пороги для мужчин: присед 1.5/2.0/2.5, жим 1.0/1.3/1.6, тяга 2.0/2.5/3.0; для женщин — на ~30% ниже. Самая короткая полоса = отстающее движение (слабейшая группа). Переключатель пола выше меняет пороги и расчёт очков.
        </div>

        <div style={{ marginTop: 8, borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', paddingTop: 8 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>Коэффициенты (тотал) — DOTS/Wilks/IPF GL + относительная</div>
          <div style={ROW}><span>Wilks</span><b style={{ color: 'var(--text, #f8fafc)' }}>{rs.wilks}</b></div>
          <div style={ROW}><span>DOTS</span><b style={{ color: ACCENT }}>{rs.dots} — {rs.classification.label}</b></div>
          <div style={ROW}><span>IPF GLI</span><b style={{ color: 'var(--text, #f8fafc)' }}>{rs.ipfGL}</b></div>
          <div style={ROW}><span>Allometric (×bw<sup>⅔</sup>)</span><b style={{ color: 'var(--text, #f8fafc)' }}>{rs.allometric}</b></div>
          <div style={ROW}><span>Относит. (тотал/вес)</span><b style={{ color: 'var(--text, #f8fafc)' }}>{rs.relative}×</b></div>
        </div>
        <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 8, background: 'var(--info-soft, rgba(56,189,248,0.14))', border: '1px solid var(--info, #1e90ff)', fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
          <b style={{ color: 'var(--text, #f8fafc)' }}>Что это:</b> {NORM_EXPLANATIONS.points}<br />
          <b style={{ color: 'var(--text, #f8fafc)' }}>Как читать:</b> DOTS/Wilks — полиномиальная компенсация веса (чем тяжелее, тем меньше очков за кг). IPF GL — 0-120 (100+ элита). Относительная — тотал/вес (простая, но игнорирует аллометрию). Все уже с учётом пола ({sex === 'female' ? 'женские коэффициенты' : 'мужские'}).
        </div>
      </div>

      {/* ── Нормативы по весовой категории ── */}
      <div style={CARD}>
        <div style={{ ...SEC, borderLeftColor: 'var(--warning, #ffa502)' }}>📋 Разрядные нормативы (весовая категория)</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <div>
            <div style={LABEL}>Федерация</div>
            <select style={IN} value={federation} onChange={e => { setFederation(e.target.value as Federation); setDiscipline('total'); setManualCat(''); }}>
              {(['fpr_ipf', 'wrpf_untested', 'wrpf_tested'] as Federation[]).map(f => {
                const t = PL_NORM_TABLES.find(x => x.federation === f);
                return <option key={f} value={f}>{t?.federationLabel || f}</option>;
              })}
            </select>
          </div>
          <div>
            <div style={LABEL}>Дисциплина</div>
            <select style={IN} value={discipline} onChange={e => { setDiscipline(e.target.value as Discipline); setManualCat(''); }}>
              {disciplineOptions.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </div>
        </div>
        <div style={{ marginBottom: 8 }}>
          <div style={LABEL}>Весовая категория (просмотр)</div>
          <select style={IN} value={manualCat || '__auto'} onChange={e => setManualCat(e.target.value === '__auto' ? '' : e.target.value)}>
            <option value="__auto">Авто: {autoCat.label} (по {bw} кг)</option>
            {normTable.categories.map(c => <option key={c.label} value={c.label}>{c.label}</option>)}
          </select>
          <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 3, lineHeight: 1.3 }}>Авто — по вашему весу ({bw} кг → {autoCat.label}). Выберите любую для просмотра «что если» без смены веса. Подробный просмотр всех категорий — в «Анализ силы → Единый».</div>
          {manualCat && manualCat !== autoCat.label && (
            <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid var(--warning, #ffa502)', fontSize: 10, color: 'var(--warning, #ffa502)' }}>Просмотр «{manualCat}» ≠ авто «{autoCat.label}». На помосте зачёт по фактической категории взвешивания.</div>
          )}
        </div>
        <div style={ROW}>
          <span>{discipline === 'total' ? 'Тотал' : disciplineOptions.find(d => d.value === discipline)?.label || discipline}</span>
          <b style={{ color: ACCENT }}>{liftValue} кг</b>
        </div>
        <div style={ROW}><span>Достигнут разряд</span><b style={{ color: classif.achievedRank ? ACCENT : 'var(--text, #f8fafc)' }}>{classif.achievedLabel}</b></div>
        {classif.kgToNext > 0 && classif.nextRank && (
          <div style={{ marginTop: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>До {classif.nextLabel}: <b style={{ color: 'var(--warning, #ffa502)' }}>+{classif.kgToNext} кг</b></span>
              <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>{liftValue} / {classif.allRanks.find(r => r.key === classif.nextRank)?.threshold || '?'} кг</span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: 'var(--surface-3, #202733)', overflow: 'hidden' }}>
              {(() => {
                const prevThr = classif.allRanks.find(r => r.key === classif.achievedRank)?.threshold || 0;
                const nextThr = classif.allRanks.find(r => r.key === classif.nextRank)?.threshold || 300;
                const pct = Math.min(100, Math.max(0, ((liftValue - prevThr) / (nextThr - prevThr)) * 100));
                return <div style={{ height: '100%', width: `${pct}%`, borderRadius: 3, background: 'var(--surface-2, #181d26)' }} />;
              })()}
            </div>
          </div>
        )}
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: classif.allRanks.length <= 4 ? '1fr 1fr 1fr 1fr' : '1fr 1fr 1fr', gap: 4 }}>
            {classif.allRanks.map(r => (
              <div key={r.key} style={{ padding: '4px 6px', borderRadius: 6, textAlign: 'center', fontSize: 9, fontWeight: 700, background: r.achieved ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', border: r.achieved ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: r.achieved ? ACCENT : 'var(--text, #f8fafc)' }}>
                <div style={{ fontSize: 11 }}>{r.achieved ? '✓' : ''} {r.label}</div>
                <div style={{ fontSize: 9, marginTop: 2 }}>{r.threshold} кг</div>
              </div>
            ))}
          </div>
        </div>

        {/* Per-lift mini cards (when total is selected and WRPF has individual norms) */}
        {discipline === 'total' && liftClassifs.length > 0 && (
          <div style={{ marginTop: 10, borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', paddingTop: 8 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>По движениям ({federation === 'wrpf_untested' ? 'WRPF без ДК' : federation === 'wrpf_tested' ? 'WRPF с ДК' : 'ФПР/IPF'} · {sex === 'female' ? '♀ женщины' : '♂ мужчины'}):</div>
            {liftClassifs.map(lc => (
              <div key={lc.key} style={{ marginBottom: 6, padding: 6, borderRadius: 6, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{lc.label}</span>
                  <span style={{ fontSize: 10, color: ACCENT }}>{lc.value} кг</span>
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {lc.classif.allRanks.map(r => (
                    <span key={r.key} style={{ padding: '2px 6px', borderRadius: 4, fontSize: 8, fontWeight: 700, background: r.achieved ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', color: r.achieved ? ACCENT : 'var(--text, #f8fafc)', border: r.achieved ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                      {r.achieved ? '✓' : ''} {r.label} {r.threshold}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <div style={{ marginTop: 8, padding: '6px 8px', borderRadius: 8, background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid var(--warning, #ffa502)', fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
          <b style={{ color: 'var(--text, #f8fafc)' }}>Как читать нормативы:</b> {NORM_EXPLANATIONS.howRank} {CATEGORY_EXPLANATION} Полоса прогресса — доля пути от текущего разряда к следующему. Ручной выбор категории (в «Едином» калькуляторе вкладки «Анализ силы») позволяет посмотреть «что если» без смены веса.
        </div>
      </div>

      {/* Монитор нагрузки */}
      <div style={CARD}>
        <div style={{ ...SEC, borderLeftColor: 'var(--info, #1e90ff)' }}>📊 Монитор нагрузки (sRPE × длительность)</div>
        <div style={SMALL}>ACWR (7/28д EWMA), monotony/strain, fitness-fatigue (Banister)</div>
        <div style={{ ...SMALL, color: realCount >= 2 ? ACCENT : 'var(--warning, #ffa502)' }}>{realCount >= 2 ? '✓ данные из дневника (' + realCount + ' сессий с sRPE)' : 'демо-данные — завершайте тренировки с указанием sRPE во вкладке «Выполнение»'}</div>
        <div style={ROW}><span>ACWR (острая/хроническая)</span><Badge color={zoneColor(tlReport.acwr.zone)}>{tlReport.acwr.ratio} · {tlReport.acwr.zone}</Badge></div>
        <div style={ROW}><span>Острая / хроническая (AU)</span><b style={{ color: 'var(--text, #f8fafc)' }}>{Math.round(tlReport.acwr.acute)} / {Math.round(tlReport.acwr.chronic)}</b></div>
        <div style={ROW}><span>Monotony / Strain</span><b style={{ color: 'var(--text, #f8fafc)' }}>{tlReport.monotony.monotony} / {tlReport.monotony.strain}</b></div>
        {tlReport.banister.current && <div style={ROW}><span>Fitness − Fatigue (perf.)</span><b style={{ color: tlReport.banister.current.performance > 0 ? ACCENT : 'var(--danger, #ff4757)' }}>{tlReport.banister.current.fitness} − {tlReport.banister.current.fatigue} = {tlReport.banister.current.performance}</b></div>}
        {tlReport.recommendations.map((r, i) => <div key={i} style={{ ...SMALL, marginTop: 4, color: 'var(--text, #f8fafc)' }}>• {r}</div>)}
        <FFChart series={tlReport.banister.series} />
      </div>

      {/* Проф-авторегуляция */}
      <div style={CARD}>
        <div style={{ ...SEC, borderLeftColor: ACCENT }}>🧠 Проф-авторегуляция (HRV + готовность → веса)</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          <div><div style={LABEL}>Готовность</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={readiness} onChange={e => setReadiness(+e.target.value)} /></div>
          <div><div style={LABEL}>Усталость</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={fatigue} onChange={e => setFatigue(+e.target.value)} /></div>
          <div><div style={LABEL}>HRV-ratio</div><input style={{ ...(IN), minHeight: 48 }} type="number" step="0.01" min="0.5" max="1.5" value={hrvRatio} onChange={e => setHrvRatio(+e.target.value)} /></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginTop: 6 }}>
          <div><div style={LABEL}>Сон (0-100)</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={sleepScore} onChange={e => setSleepScore(+e.target.value)} /></div>
          <div><div style={LABEL}>Посл. RPE</div><input style={{ ...(IN), minHeight: 48 }} type="number" step="0.5" value={lastRPE} onChange={e => setLastRPE(+e.target.value)} /></div>
          <div><div style={LABEL}>VLoss %</div><input style={{ ...(IN), minHeight: 48 }} type="number" value={vlPct} onChange={e => setVlPct(+e.target.value)} /></div>
        </div>
        <div style={{ ...SMALL, marginTop: 6 }}>На входе: готовность {readiness}, ACWR {tlReport.acwr.ratio} ({tlReport.acwr.zone}), HRV ×{hrvRatio.toFixed(2)}</div>
        {ar.intensityNote && <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, background: ar.intensityNote === 'силовая' ? 'var(--danger-soft, rgba(255,71,87,0.14))' : ar.intensityNote === 'восстановительная' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--warn-soft, rgba(255,165,2,0.14))', color: ar.intensityNote === 'силовая' ? 'var(--danger, #ff4757)' : ar.intensityNote === 'восстановительная' ? 'var(--accent, #00e68a)' : 'var(--warning, #ffa502)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>🎯 Рекомендация: {ar.intensityNote === 'силовая' ? 'Силовая сессия (пуш)' : ar.intensityNote === 'восстановительная' ? 'Восстановительная сессия' : ar.intensityNote === 'лёгкая' ? 'Лёгкая сессия' : ar.intensityNote}</div>}
        <div style={ROW}><span>Топ-сет множитель</span><b style={{ color: ar.topSetPctMultiplier >= 1 ? ACCENT : 'var(--warning, #ffa502)' }}>×{ar.topSetPctMultiplier}</b></div>
        <div style={ROW}><span>Объём множитель</span><b style={{ color: ar.volumeMultiplier >= 1 ? ACCENT : 'var(--warning, #ffa502)' }}>×{ar.volumeMultiplier}</b></div>
        <div style={ROW}><span>RIR-сдвиг</span><b style={{ color: 'var(--text, #f8fafc)' }}>+{ar.rirShift}</b></div>
        <div style={ROW}><span>Deload-триггер</span><b style={{ color: ar.deload ? 'var(--danger, #ff4757)' : ACCENT }}>{ar.deload ? 'да' : 'нет'}</b></div>
        {ar.decisions.map((d, i) => <div key={i} style={{ ...SMALL, marginTop: 3, color: 'var(--text, #f8fafc)' }}>• {d}</div>)}
      </div>

      {/* Прогрессии */}
      <div style={CARD}>
        <div style={{ ...SEC, borderLeftColor: 'var(--warning, #ffa502)' }}>📈 Прогрессии ({schemes.length} схем)</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6, marginBottom: 6 }}>
          {schemes.map(sc => <button key={sc.id} onClick={() => setSchemeId(sc.id)} style={{  minHeight: 44,padding: '5px 8px', borderRadius: 6, fontSize: 10, cursor: 'pointer', border: schemeId===sc.id?'1px solid var(--accent-line, rgba(0,230,138,0.45))':'1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: schemeId===sc.id?'var(--accent-soft, rgba(0,230,138,0.14))':'var(--surface-subtle, rgba(255,255,255,0.045))', color: schemeId===sc.id?'var(--accent, #00e68a)':'var(--text, #f8fafc)' }}>{sc.name}</button>)}
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}><div style={LABEL}>e1RM:</div><input style={{  minHeight: 48,...IN, width: 80 }} type="number" value={e1rm} onChange={e => setE1rm(+e.target.value)} /></div>
        {prog && <div style={SMALL}>TM = {prog[0].trainingMax} кг · {prog.length} нед</div>}
        {prog && prog.slice(0, 3).map(wk => <div key={wk.week} style={{ ...SMALL, marginTop: 4 }}><b>Нед {wk.week}:</b> {wk.days[0].sets.map(s => `${s.sets}×${s.reps}×${s.weight}кг`).join(' · ')}</div>)}
      </div>
    </div>
  );
};
export default ProMetricsPanel;
