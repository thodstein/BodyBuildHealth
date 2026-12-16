import React, { useState } from "react";
import type { UserProfile, LabPoint } from "../../../../core/types";
import type { LabCompositeResult } from "../../../../engines/lab-analysis.engine";
import { IndividualPlanProvider } from "./IndividualPlanContext";
import { IndividualPlanSettings } from "./IndividualPlanSettings";
import { IndividualPlanResults } from "./IndividualPlanResults";
import { MealComposer } from "./MealComposer";
import { PeriWorkoutCard } from "../PeriWorkoutCard";
import { OrganLoadCalculator } from "./OrganLoadCalculator";
import { PeakWeekTab } from "./PeakWeekTab";
import { usePlanCtx } from "./IndividualPlanContext";
import type { PlannerMode } from "./types";
import { NutritionPeriodizationCard } from "./NutritionPeriodizationCard";
import { NutritionProCards } from "./NutritionProCards";
import { RefeedCalendarCard } from "./RefeedCalendarCard";
import { ReverseDietCard } from "./ReverseDietCard";
import { WeeklyReviewCard } from "./WeeklyReviewCard";
import { shareOrCopyText, printPlanHtml, downloadCoachFile } from "./planner-day-print";
import { readDiaryV2 } from "../diary-storage-v2";
import { buildTrainSchedule, isTrainingDayFor } from "./planner-training-schedule";
import { localIsoDate } from "./planner-date-utils";
import { getWeightLog } from "../../../../engines/profile-store";

type PlanTab = 'settings' | 'plan' | 'composer' | 'peri' | 'report' | 'organload' | 'peak';

// ─── Эпик E1: глобальный toast-канал ─────────────────────────────────
// window.showToast НИГДЕ не определялся: 7+ уведомлений планировщика («Рецепт применён»,
// «Файл тренеру скачан»…) и профильных модалок умирали молча, 2 вызова падали в alert().
// Определяем один раз (idempotent) + DOM-контейнер ниже в PlannerToastHost.
export interface PlannerToast { id: number; msg: string; type: 'success' | 'warning' | 'error' | 'info' }
type ToastListener = (t: PlannerToast) => void;
const _toastListeners = new Set<ToastListener>();
let _toastSeq = 1;
if (typeof window !== 'undefined' && typeof (window as any).showToast !== 'function') {
  (window as any).showToast = (msg: string, type: string = 'success') => {
    const t: PlannerToast = { id: _toastSeq++, msg: String(msg || ''), type: (['success', 'warning', 'error', 'info'].includes(type) ? type : 'success') as PlannerToast['type'] };
    _toastListeners.forEach(fn => { try { fn(t); } catch {} });
  };
}
const subscribeToasts = (fn: ToastListener): (() => void) => {
  _toastListeners.add(fn);
  return () => _toastListeners.delete(fn);
};

const TOAST_COLORS: Record<PlannerToast['type'], { bg: string; border: string; text: string }> = {
  success: { bg: 'rgba(16,185,129,0.14)', border: 'rgba(16,185,129,0.35)', text: '#6ee7b7' },
  warning: { bg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.35)', text: '#fcd34d' },
  error: { bg: 'rgba(239,68,68,0.14)', border: 'rgba(239,68,68,0.35)', text: '#fca5a5' },
  info: { bg: 'rgba(59,130,246,0.14)', border: 'rgba(59,130,246,0.35)', text: '#93c5fd' },
};

/** Плавающие уведомления планировщика (забирают window.showToast из шины). */
const PlannerToastHost: React.FC = () => {
  const [toasts, setToasts] = useState<PlannerToast[]>([]);
  React.useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const unsub = subscribeToasts((t) => {
      setToasts(prev => [...prev.slice(-3), t]);
      const id = setTimeout(() => {
        timers.delete(id);
        setToasts(prev => prev.filter(x => x.id !== t.id));
      }, 3200);
      timers.add(id);
    });
    return () => {
      unsub();
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    };
  }, []);
  if (toasts.length === 0) return null;
  return (
    <div style={{ position: 'fixed', bottom: 84, left: '50%', transform: 'translateX(-50%)', zIndex: 2200, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', pointerEvents: 'none', width: 'min(92vw, 420px)' }}>
      {toasts.map(t => {
        const c = TOAST_COLORS[t.type] || TOAST_COLORS.success;
        return (
          <div key={t.id} role="status" style={{ width: '100%', padding: '10px 14px', borderRadius: 12, background: c.bg, border: `1px solid ${c.border}`, color: c.text, fontSize: 11, fontWeight: 700, boxShadow: '0 8px 24px rgba(0,0,0,0.35)', backdropFilter: 'blur(10px)', textAlign: 'center', wordBreak: 'break-word' }}>
            {t.msg}
          </div>
        );
      })}
    </div>
  );
};

type PlannerBoundaryState = { error: Error | null };

class PlannerErrorBoundary extends React.Component<React.PropsWithChildren, PlannerBoundaryState> {
  state: PlannerBoundaryState = { error: null };
  // B4-fix (2026-10-18): ключи he_planner_last_error / he_planner_last_render_error
  // больше не write-only — при монтировании читаем ошибку прошлой сессии (read-once,
  // ключ очищается) и показываем баннер «что случилось в прошлый раз».
  lastStored: { message: string; at: string; key: string } | null = null;

  constructor(props: React.PropsWithChildren) {
    super(props);
    for (const key of ['he_planner_last_render_error', 'he_planner_last_error']) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        localStorage.removeItem(key);
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.message === 'string' && parsed.message) {
          this.lastStored = { message: parsed.message.slice(0, 400), at: typeof parsed.at === 'string' ? parsed.at : '', key };
        }
        if (this.lastStored) break;
      } catch {}
    }
  }

  static getDerivedStateFromError(error: Error): PlannerBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const payload = { message: error.message, stack: error.stack, componentStack: info.componentStack, at: new Date().toISOString() };
    try { console.error('[PlannerBoundary] Render error:', error, info); } catch {}
    try { localStorage.setItem('he_planner_last_render_error', JSON.stringify(payload)); } catch {}
  }

  render() {
    if (!this.state.error) return (
      <>
        {this.lastStored && (
          <div style={{ margin: 8, padding: 10, borderRadius: 12, background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', color: '#fff', fontSize: 9, lineHeight: 1.5 }}>
            <span style={{ fontWeight: 800, color: '#f59e0b' }}>⚠️ Прошлая сессия упала с ошибкой</span>
            {this.lastStored.at ? ` (${new Date(this.lastStored.at).toLocaleString()})` : ''}
            {': '}<span style={{ color: 'rgba(255,255,255,0.75)', wordBreak: 'break-word' }}>{this.lastStored.message}</span>
          </div>
        )}
        {this.props.children}
      </>
    );
    return (
      <div style={{ margin: 8, padding: 14, borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: '#fff' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: '#ef4444', marginBottom: 6 }}>Ошибка отображения планировщика</div>
        <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5, wordBreak: 'break-word' }}>{this.state.error.message || 'Неизвестная ошибка'}</div>
        <div style={{ marginTop: 6, fontSize: 10, color: 'rgba(255,255,255,0.45)', lineHeight: 1.4 }}>Код: he_planner_last_render_error. Ошибка сохранена автоматически.</div>
        <button onClick={() => this.setState({ error: null })} style={{ marginTop: 10, padding: '7px 12px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer', fontSize: 9, fontWeight: 700 }}>Повторить отображение</button>
      </div>
    );
  }
}

const TAB_META: { key: PlanTab; label: string; icon: string }[] = [
  { key: 'settings', label: 'Настройки', icon: '⚙️' },
  { key: 'plan', label: 'План', icon: '🥗' },
  { key: 'composer', label: 'Компоновщик', icon: '🍳' },
  { key: 'peri', label: 'Пери-воркаут', icon: '🥤' },
  { key: 'report', label: 'Отчёт', icon: '📊' },
  { key: 'organload', label: 'Нагрузка БЖУ', icon: '🧬' },
  { key: 'peak', label: 'Тапер ББ', icon: '🏁' },
];

// Вкладки по режиму: pro — все; simple — только базовые (без Отчёта/Нагрузки/Тапера);
// minimal (быстрый) — Настройки + План (иначе план не видно и кажется что не генерируется).
const isTabAllowed = (key: PlanTab, mode: PlannerMode): boolean => {
  if (mode === 'pro') return true;
  if (mode === 'simple')
    return key === 'settings' || key === 'plan' || key === 'composer' || key === 'peri';
  return key === 'settings' || key === 'plan';
};

const IndividualPlanInner: React.FC<{ embedded?: boolean }> = ({ embedded }) => {
  const { planTab, setPlanTab, plannerMode } = usePlanCtx();
  const tab = planTab as PlanTab;
  const setTab = (t: PlanTab) => setPlanTab(t);

  // embedded (внутри NutritionScreen): Отчёт/Нагрузка/Тапер живут топ-табами
  // верхнего уровня — во внутренней ленте только ядро рациона.
  // Стендалон (тесты/изоляция): все 6 как было.
  const visibleTabs = TAB_META.filter(t => isTabAllowed(t.key, plannerMode)).filter(t => !embedded || t.key === 'settings' || t.key === 'plan' || t.key === 'composer' || t.key === 'peri');
  // Если активная вкладка скрыта в текущем режиме — рендерим Настройки
  const activeTab: PlanTab = visibleTabs.some(t => t.key === tab) ? tab : 'settings';

  return (
    <>
      <div className="plan-root" style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 12, maxWidth: 560, margin: '0 auto', paddingLeft: 2, paddingRight: 2 }}>
        <div className="plan-tabbar plan-tabbar-sticky" style={{
          display:'flex', gap:4, padding:4, overflowX:'auto', scrollbarWidth:'none',
          background:'linear-gradient(180deg, rgba(32,32,36,0.92), rgba(18,18,20,0.96))',
          border:'1px solid rgba(255,255,255,0.07)', borderRadius:16,
          boxShadow:'0 8px 28px rgba(0,0,0,0.32), inset 0 1px 0 rgba(255,255,255,0.06)',
          backdropFilter:'blur(14px)', WebkitBackdropFilter:'blur(14px)',
          position: 'static', top: 0, zIndex: 20,
        }}>
          {visibleTabs.map(t => {
            const active = activeTab === t.key;
            return (
              <button key={t.key} onClick={() => setTab(t.key)} className="plan-tab" data-active={active} style={{
                flexShrink:0, padding:'9px 14px', borderRadius:12, cursor:'pointer', minHeight: 38,
                fontSize: 12, fontWeight: active ? 800 : 600, letterSpacing:'-0.2px',
                border: active ? '1px solid rgba(0,230,138,0.38)' : '1px solid transparent',
                background: active ? 'linear-gradient(135deg,#00e68a 0%, #00c8a0 46%, #00b894 100%)' : 'transparent',
                color: active ? '#0A0A0A' : '#fff',
                boxShadow: active ? '0 4px 16px rgba(0,230,138,0.32), inset 0 1px 0 rgba(255,255,255,0.22)' : 'none',
                transform: active ? 'translateY(-0.5px)' : 'none',
                transition:'all 0.22s cubic-bezier(0.16,1,0.3,1)',
                display:'inline-flex', alignItems:'center', gap:6,
              }}>
                <span style={{ fontSize: 13, lineHeight: 1, filter: active ? 'none' : 'grayscale(0.12)' }}>{t.icon}</span>{t.label}
              </button>
            );
          })}
        </div>
        {activeTab === 'settings' && <IndividualPlanSettings />}
        {activeTab === 'plan' && <IndividualPlanResults />}
        {activeTab === 'composer' && <MealComposer />}
        {activeTab === 'peri' && <PeriWorkoutCard />}
        {activeTab === 'report' && <ReportTab />}
        {activeTab === 'organload' && <OrganLoadCalculator />}
        {activeTab === 'peak' && <PeakWeekTab />}
      </div>
    </>
  );
};

/**
 * NutritionPlanScope — поднятый провайдер планировщика для NutritionScreen:
 * один контекст на все топ-табы (рацион/кухня/анализ), состояние плана
 * переживает переключение верхних вкладок. Тост-хост и error-boundary едут вместе.
 */
export const NutritionPlanScope: React.FC<{
  profile: UserProfile | null; course?: any[]; labs?: LabPoint[]; labAnalysis?: LabCompositeResult | null;
  children: React.ReactNode;
}> = ({ profile, course, labs, labAnalysis, children }) => {
  return (
    <PlannerErrorBoundary>
      <IndividualPlanProvider profile={profile} course={course} labs={labs} labAnalysis={labAnalysis}>
        {children}
        <PlannerToastHost />
      </IndividualPlanProvider>
    </PlannerErrorBoundary>
  );
};

export const IndividualPlan: React.FC<{
  profile: UserProfile | null; course?: any[]; labs?: LabPoint[]; labAnalysis?: LabCompositeResult | null;
  /** embedded: рендер внутри NutritionPlanScope — без своего провайдера, лента ужата до ядра. */
  embedded?: boolean;
}> = ({ profile, course, labs, labAnalysis, embedded }) => {
  if (embedded) return <IndividualPlanInner embedded />;
  return (
    <PlannerErrorBoundary>
      <IndividualPlanProvider profile={profile} course={course} labs={labs} labAnalysis={labAnalysis}>
        <IndividualPlanInner />
        <PlannerToastHost />
      </IndividualPlanProvider>
    </PlannerErrorBoundary>
  );
};

const buildDiaryAvgSyntheticDay = (daysWindow = 7) => {
  try {
    const diary = readDiaryV2();
    const days: Array<{ date: string; entries: any[] }> = [];
    for (let i = daysWindow - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = localIsoDate(d);
      const entries = Array.isArray(diary)
        ? diary.filter((x: any) => String(x?.date || x?.createdAt || '').startsWith(iso))
        : Object.values(diary?.[iso]?.meals || {}).flatMap((m: any) => (Array.isArray(m) ? m : []));
      if (entries.length > 0) days.push({ date: iso, entries });
    }
    if (days.length === 0) return null;
    const invDays = 1 / days.length;
    const itemMap = new Map<string, { name: string; id: string; amount: number; kcal: number; p: number; f: number; c: number; fiber: number }>();
    for (const { entries } of days) {
      for (const e of entries) {
        const key = String(e.id || e.name || 'food');
        const prev = itemMap.get(key) || { name: e.name || key, id: e.id || '', amount: 0, kcal: 0, p: 0, f: 0, c: 0, fiber: 0 };
        prev.amount += (Number(e.grams ?? e.amount) || 100) * invDays;
        prev.kcal += (Number(e.kcal) || 0) * invDays;
        prev.p += (Number(e.p ?? e.protein) || 0) * invDays;
        prev.f += (Number(e.f ?? e.fat) || 0) * invDays;
        prev.c += (Number(e.c ?? e.carbs) || 0) * invDays;
        prev.fiber += (Number(e.fiber) || 0) * invDays;
        itemMap.set(key, prev);
      }
    }
    const items = Array.from(itemMap.values());
    const totals = items.reduce(
      (s, it) => ({ kcal: s.kcal + it.kcal, p: s.p + it.p, f: s.f + it.f, c: s.c + it.c, fiber: s.fiber + it.fiber }),
      { kcal: 0, p: 0, f: 0, c: 0, fiber: 0 },
    );
    return {
      daysCount: days.length,
      day: {
        meals: [{ label: `Дневник (среднее за ${days.length} дн.)`, time: '12:00', items, totals }],
        totals,
      },
    };
  } catch {
    return null;
  }
};

const safeFmt = (v: unknown, digits = 0, fallback = '—'): string =>
  typeof v === 'number' && Number.isFinite(v) ? (digits > 0 ? v.toFixed(digits) : String(Math.round(v))) : fallback;

const ReportTab: React.FC = () => {
  const { generateFullNutritionReport, nutritionReport, plannerMode, dayPlan } = usePlanCtx();
  const [generated, setGenerated] = useState(false);
  const [reportSource, setReportSource] = useState<'plan' | 'diary7'>('plan');
  const [microSearch, setMicroSearch] = useState('');
  const r = nutritionReport;
  const diaryAvg = React.useMemo(() => buildDiaryAvgSyntheticDay(7), [generated, reportSource]);
  const card: React.CSSProperties = { padding:'10px 12px', borderRadius:10, background:'rgba(24,24,27,0.6)', border:'1px solid rgba(255,255,255,0.06)', marginBottom:8 };
  const gradeColor: Record<string,string> = { A:'#00e68a', B:'#8b5cf6', C:'#f59e0b', D:'#ef4444' };
  const pctColor = (pct: number): string => pct >= 85 && pct <= 115 ? '#22c55e' : pct >= 70 && pct <= 130 ? '#f59e0b' : '#ef4444';
  const barStyle = (pct: number): React.CSSProperties => ({
    height:4, borderRadius:2, background:'rgba(255,255,255,0.06)', overflow:'hidden', marginTop:1,
  });
  const fillStyle = (pct: number): React.CSSProperties => ({
    width:`${Math.min(100, Math.max(0, pct))}%`, height:'100%', borderRadius:2, background: pctColor(pct),
    transition:'width 0.3s',
  });
  const statusStyle = (ok: boolean): React.CSSProperties => ({
    fontSize:10, padding:'2px 6px', borderRadius:4, display:'inline-block',
    background: ok ? 'rgba(0,230,138,0.06)' : 'rgba(239,68,68,0.06)',
    color: ok ? '#22c55e' : '#ef4444',
  });
  const runReport = (src: 'plan' | 'diary7') => {
    setReportSource(src);
    if (src === 'diary7') {
      const avg = buildDiaryAvgSyntheticDay(7);
      if (avg) generateFullNutritionReport?.(avg.day, false);
    } else {
      generateFullNutritionReport?.(dayPlan || undefined, true);
    }
    setGenerated(true);
  };
  const copyReportText = () => {
    if (!r) return;
    const lines = [
      `📊 Отчёт рациона · Оценка ${r.overallGrade} (${r.overallGradeLabel})`,
      ...(r.kbjuPerMeal || []).map((m: any) => `• ${m.label}: ${safeFmt(m.kcal)} ккал · Б${safeFmt(m.p)} Ж${safeFmt(m.f)} У${safeFmt(m.c)}`),
      r.pral ? `PRAL: ${safeFmt(r.pral.mEq, 1)} мэкв/день` : '',
      r.recommendations?.length ? `Рекомендации:\n${r.recommendations.slice(0, 6).map((x: string) => `- ${x}`).join('\n')}` : '',
    ].filter(Boolean);
    void shareOrCopyText('Отчёт рациона', lines.join('\n')).then((ok) =>
      (window as any).showToast?.(ok ? '📋 Отчёт скопирован' : '⚠ Буфер обмена недоступен', ok ? 'success' : 'error'),
    );
  };
  const printReportPdf = () => {
    if (!r) return;
    const rows = (r.kbjuPerMeal || []).map((m: any) => `<tr><td>${m.label}</td><td>${safeFmt(m.kcal)}</td><td>${safeFmt(m.p)}/${safeFmt(m.f)}/${safeFmt(m.c)}</td></tr>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Отчёт рациона</title><style>body{font-family:system-ui;padding:24px;color:#111}h1{font-size:18px}table{border-collapse:collapse;width:100%;margin-top:8px}td,th{border:1px solid #ddd;padding:6px 8px;font-size:12px}th{background:#f5f5f5;text-align:left}</style></head><body><h1>📊 Отчёт рациона — ${r.overallGrade} (${r.overallGradeLabel})</h1><table><tr><th>Приём</th><th>Ккал</th><th>Б/Ж/У</th></tr>${rows}</table>${r.recommendations?.length ? `<h3>Рекомендации</h3><ul>${r.recommendations.map((x: string) => `<li>${x}</li>`).join('')}</ul>` : ''}</body></html>`;
    void printPlanHtml('Отчёт рациона', html);
  };
  const exportReportJson = () => {
    if (!r) return;
    void downloadCoachFile(JSON.stringify(r, null, 2), `nutrition-report-${localIsoDate(new Date())}.json`).then((ok) =>
      (window as any).showToast?.(ok ? '⬇ JSON отчёта выгружен' : '⚠ Не удалось выгрузить JSON', ok ? 'success' : 'error'),
    );
  };
  return (
    <div style={{ paddingBottom: 24 }}>
      <div style={{ display:'flex', gap:6, marginBottom:8, flexWrap:'wrap' }}>
        <button type="button" onClick={() => runReport('plan')} style={{
          flex:1, minHeight:44, padding:'8px 12px', borderRadius:10, cursor:'pointer', fontSize:11, fontWeight:700,
          background: reportSource === 'plan' ? 'rgba(0,230,138,0.18)' : 'rgba(255,255,255,0.05)',
          border: reportSource === 'plan' ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.1)',
          color: reportSource === 'plan' ? '#00e68a' : '#fff',
        }}>📋 План на день</button>
        <button type="button" onClick={() => runReport('diary7')} disabled={!diaryAvg} style={{
          flex:1, minHeight:44, padding:'8px 12px', borderRadius:10, cursor: diaryAvg ? 'pointer' : 'not-allowed', fontSize:11, fontWeight:700,
          background: reportSource === 'diary7' ? 'rgba(96,165,250,0.18)' : 'rgba(255,255,255,0.05)',
          border: reportSource === 'diary7' ? '1px solid #60a5fa' : '1px solid rgba(255,255,255,0.1)',
          color: reportSource === 'diary7' ? '#60a5fa' : 'rgba(255,255,255,0.45)',
        }}>📓 Дневник 7д {diaryAvg ? `(${diaryAvg.daysCount}д)` : '(пусто)'}</button>
      </div>
      {/* E7-фикс: явная передача dayPlan (раньше вызов без аргументов молча падал на ctx.dayPlan,
          а при пустом плане архивировал пустоту); явный флаг archive=true — пользовательское действие */}
      <div style={{ display:'flex', gap:6, marginBottom:8, flexWrap:'wrap' }}>
        <button type="button" onClick={() => runReport(reportSource)} style={{
          flex:1, minHeight:44, padding:'10px 16px', borderRadius:10, cursor:'pointer', fontSize:11, fontWeight:800,
          background:'linear-gradient(135deg,#00e68a,#00c8a0)', border:'none', color:'#000',
        }}>📊 Сгенерировать отчёт</button>
        {r && (
          <>
            <button type="button" onClick={copyReportText} style={{ minHeight:44, padding:'8px 12px', borderRadius:10, cursor:'pointer', fontSize:11, fontWeight:700, background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.12)', color:'#fff' }}>📋</button>
            <button type="button" onClick={printReportPdf} style={{ minHeight:44, padding:'8px 12px', borderRadius:10, cursor:'pointer', fontSize:11, fontWeight:700, background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.12)', color:'#fff' }}>🖨 PDF</button>
            <button type="button" onClick={exportReportJson} style={{ minHeight:44, padding:'8px 12px', borderRadius:10, cursor:'pointer', fontSize:11, fontWeight:700, background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.12)', color:'#fff' }}>⬇ JSON</button>
          </>
        )}
      </div>
      {!r && generated && <div style={{ fontSize:10, color:'rgba(255,255,255,0.85)' }}>⚠️ Сначала создайте план на день или заполните дневник за последние 7 дней.</div>}
      {r && <>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
          <div style={{ width:40, height:40, borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center',
            background:`${(gradeColor[r.overallGrade] || '#fff')}18`, border:`2px solid ${gradeColor[r.overallGrade] || '#fff'}` }}>
            <span style={{ fontSize:18, fontWeight:800, color: gradeColor[r.overallGrade] || '#fff' }}>{r.overallGrade}</span>
          </div>
          <div>
            <div style={{ fontSize:11, fontWeight:700, color: gradeColor[r.overallGrade] || '#fff' }}>{r.overallGradeLabel}</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)' }}>Общая оценка рациона · {reportSource === 'diary7' ? 'среднее дневника 7д' : 'план на день'}</div>
          </div>
        </div>

        {/* KBJU per meal */}
        {r.kbjuPerMeal && r.kbjuPerMeal.length > 0 && <div style={card}>
          <div style={{ fontSize:10, fontWeight:700, color:'#60a5fa', marginBottom:4 }}>🥗 КБЖУ по приёмам</div>
          {r.kbjuPerMeal.map((m: any, i: number) => (
            <div key={i} style={{ display:'flex', justifyContent:'space-between', fontSize:10, padding:'2px 0', borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
              <span style={{ fontWeight:600, color:'#fff' }}>{m.label}</span>
              <span>{safeFmt(m.kcal)} ккал · Б{safeFmt(m.p)} Ж{safeFmt(m.f)} У{safeFmt(m.c)}</span>
            </div>
          ))}
          <div style={{ fontSize:10, marginTop:4 }}>
            <div style={{ marginBottom:4 }}>
              {[
                { label:'Ккал', key:'kcal', pct: r.kbjuPct.kcal },
                { label:'Белки', key:'p', pct: r.kbjuPct.p },
                { label:'Жиры', key:'f', pct: r.kbjuPct.f },
                { label:'Углеводы', key:'c', pct: r.kbjuPct.c },
              ].map(item => (
                <div key={item.key} style={{ display:'flex', alignItems:'center', gap:4, marginBottom:2 }}>
                  <span style={{ fontSize:10, color:'rgba(255,255,255,0.8)', minWidth:48 }}>{item.label}</span>
                  <div style={{ flex:1, height:5, borderRadius:3, background:'rgba(255,255,255,0.06)', overflow:'hidden' }}>
                    <div style={{ width:`${Math.min(100, Math.max(0, item.pct))}%`, height:'100%', borderRadius:3,
                      background: pctColor(item.pct) }} />
                  </div>
                  <span style={{ fontSize:10, fontWeight:600, color: pctColor(item.pct), minWidth:32, textAlign:'right' }}>{Math.round(item.pct)}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>}

        {/* Micros grid */}
        {plannerMode !== 'pro' && <div style={{ ...card, color:'rgba(255,255,255,0.7)', fontSize:9 }}>📊 В простом режиме доступны базовые КБЖУ. Перейдите в Pro для микроанализа и расширенного отчёта.</div>}
        {r.micros && Object.keys(r.micros).length > 0 && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#a78bfa', marginBottom:4 }}>
            💊 Микронутриенты
            {Object.values(r.micros).filter((v: any) => v.status === 'low' || v.status === 'critical').length > 0 && (
              <span style={{ marginLeft:6, fontSize:10, padding:'1px 5px', borderRadius:3,
                background:'rgba(239,68,68,0.1)', color:'#ef4444', fontWeight:600 }}>
                {Object.values(r.micros).filter((v: any) => v.status === 'low' || v.status === 'critical').length} дефицитов
              </span>
            )}
          </div>
          <input value={microSearch} onChange={e => setMicroSearch(e.target.value)}
            placeholder="🔍 Поиск микронутриента..." style={{
              width:'100%', padding:'8px 10px', minHeight:44, borderRadius:8, border:'1px solid rgba(255,255,255,0.08)',
              background:'rgba(255,255,255,0.03)', color:'#fff', fontSize:11, marginBottom:4, outline:'none',
            }} />
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:2, fontSize:10, maxHeight:200, overflowY:'auto' }}>
            {Object.entries(r.micros)
              .filter(([k]) => !microSearch || k.toLowerCase().includes(microSearch.toLowerCase()))
              .map(([k, v]: [string, any]) => (
              <div key={k} style={{ display:'flex', justifyContent:'space-between', padding:'2px 4px', borderRadius:3,
                background: v.status === 'ok' ? 'rgba(0,230,138,0.04)' : v.status === 'low' ? 'rgba(245,158,11,0.04)' : 'rgba(239,68,68,0.04)' }}>
                <span style={{ color: v.status === 'ok' ? '#22c55e' : v.status === 'low' ? '#f59e0b' : '#ef4444' }}>{k}</span>
                <span style={{ color:'rgba(255,255,255,0.7)' }}>{v.actual}/{v.target} ({v.pct}%)</span>
              </div>
            ))}
          </div>
          {microSearch && Object.entries(r.micros).filter(([k]) => k.toLowerCase().includes(microSearch.toLowerCase())).length === 0 && (
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.3)', marginTop:2 }}>Ничего не найдено</div>
          )}
        </div>}

        {/* Water + Electrolytes grid */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6, marginBottom:6 }}>
          {r.waterBalance && <div style={card}>
            <div style={{ fontSize:9, fontWeight:600, color:'#60a5fa', marginBottom:4 }}>💧 Вода</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.75)' }}>
              {r.waterBalance.intakeMl} / {r.waterBalance.targetMl} мл ({r.waterBalance.intakePerKg} мл/кг)
            </div>
            <div style={{ fontSize:10, marginTop:2 }}>
              {r.waterBalance.deficitMl > 0 ? (
                <span style={{ color:'#ef4444' }}>⚠️ Дефицит {r.waterBalance.deficitMl} мл ({Math.round(r.waterBalance.deficitMl / r.waterBalance.targetMl * 100)}%)</span>
              ) : (
                <span style={{ color:'#22c55e' }}>✅ Норма воды</span>
              )}
            </div>
            {r.waterBalance.recommendation && (
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.waterBalance.recommendation}</div>
            )}
          </div>}
          {r.sodiumPotassium && <div style={card}>
            <div style={{ fontSize:9, fontWeight:600, color:'#f59e0b', marginBottom:4 }}>🧂 Na/K</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              Na {r.sodiumPotassium.naMg}мг / K {r.sodiumPotassium.kMg}мг
            </div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              Соотношение {r.sodiumPotassium.ratio.toFixed(1)}:1 (норма {r.sodiumPotassium.targetRatio})
            </div>
            <div style={{ marginTop:2 }}>
              <span style={statusStyle(r.sodiumPotassium.status === 'ok')}>
                {r.sodiumPotassium.status === 'ok' ? '✅ Норма' : r.sodiumPotassium.status === 'high' ? '🔴 Избыток Na' : '🟡 Недостаток K'}
              </span>
            </div>
            {r.sodiumPotassium.recommendation && (
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.sodiumPotassium.recommendation}</div>
            )}
          </div>}
        </div>

        {/* Protein timing + GL + Fat quality grid */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6, marginBottom:6 }}>
          {r.proteinTiming && <div style={card}>
            <div style={{ fontSize:9, fontWeight:600, color:'#8b5cf6', marginBottom:4 }}>⏱ Белок</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              Равн.: {r.proteinTiming.evennessScore.toFixed(0)}% · Перерыв: {r.proteinTiming.maxGapHours}ч
            </div>
            <div style={{ ...barStyle(0), marginTop:2, height:4 }}>
              <div style={{ width:`${Math.min(100, r.proteinTiming.evennessScore)}%`, height:'100%', borderRadius:2,
                background: r.proteinTiming.evennessScore >= 70 ? '#8b5cf6' : '#f59e0b' }} />
            </div>
            {r.proteinTiming.recommendation && (
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.proteinTiming.recommendation}</div>
            )}
          </div>}
          {r.glycemicLoad && <div style={card}>
            <div style={{ fontSize:9, fontWeight:600, color:'#f97316', marginBottom:4 }}>🍬 ГН</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              ГН {r.glycemicLoad.totalGL.toFixed(0)} · ср.ГИ {r.glycemicLoad.avgGI.toFixed(0)}
              · Приёмов с выс.ГИ: {r.glycemicLoad.mealsHighGI || 0}
            </div>
            <div style={{ marginTop:2 }}>
              <span style={statusStyle(r.glycemicLoad.status !== 'high')}>
                {r.glycemicLoad.status === 'high' ? '🔴 Высокая гликемическая нагрузка' : r.glycemicLoad.status === 'low' ? '🟡 Низкая ГН' : '✅ Норма'}
              </span>
            </div>
            {r.glycemicLoad.recommendation && (
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.glycemicLoad.recommendation}</div>
            )}
          </div>}
        </div>

        {/* Fat quality + Fiber + Ca/Mg grid */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:6, marginBottom:6 }}>
          {r.fatQuality && <div style={card}>
            <div style={{ fontSize:9, fontWeight:600, color:'#f59e0b', marginBottom:4 }}>🧈 Жиры</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              Ω3 {r.fatQuality.omega3G.toFixed(2)}г · Ω6/Ω3 {(r.fatQuality.omega6to3ratio ?? 0).toFixed(1)}:1
            </div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              Нас.{r.fatQuality.satG.toFixed(0)}г ({r.fatQuality.satPct.toFixed(0)}%) · Ненас.{r.fatQuality.unsatG.toFixed(0)}г
            </div>
            <div style={{ marginTop:2, display:'flex', gap:2, height:4, borderRadius:2, overflow:'hidden' }}>
              <div style={{ flex: r.fatQuality.satPct, background:'#f97316' }} />
              <div style={{ flex: 100 - r.fatQuality.satPct, background:'#22c55e' }} />
            </div>
            <div style={{ fontSize:10, display:'flex', justifyContent:'space-between', marginTop:1, color:'rgba(255,255,255,0.4)' }}>
              <span>🧈 Нас.{r.fatQuality.satPct.toFixed(0)}%</span>
              <span>🥑 Ненас.{(100 - r.fatQuality.satPct).toFixed(0)}%</span>
            </div>
            {r.fatQuality.recommendation && (
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.fatQuality.recommendation}</div>
            )}
          </div>}
          {r.fiberAnalysis && <div style={card}>
            <div style={{ fontSize:9, fontWeight:600, color:'#22c55e', marginBottom:4 }}>🌿 Клетч.</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              {r.fiberAnalysis.totalG.toFixed(0)}/{r.fiberAnalysis.targetG}г ({Math.round(r.fiberAnalysis.pct)}%)
            </div>
            <div style={{ ...barStyle(0), marginTop:2 }}>
              <div style={fillStyle(r.fiberAnalysis.pct)} />
            </div>
            <div style={{ marginTop:2 }}>
              <span style={statusStyle(r.fiberAnalysis.status !== 'critical')}>
                {r.fiberAnalysis.status === 'critical' ? '🔴 Критический дефицит' : r.fiberAnalysis.status === 'low' ? '🟡 Недостаточно' : '✅ Норма'}
              </span>
            </div>
            {r.fiberAnalysis.recommendation && (
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.fiberAnalysis.recommendation}</div>
            )}
          </div>}
          {r.calciumMagnesium && <div style={card}>
            <div style={{ fontSize:9, fontWeight:600, color:'#a78bfa', marginBottom:4 }}>🦴 Ca/Mg</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              Ca {r.calciumMagnesium.caMg}мг / Mg {r.calciumMagnesium.mgMg}мг
            </div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
              Соотношение {r.calciumMagnesium.ratio.toFixed(1)}:1 (норма {r.calciumMagnesium.targetRatio})
            </div>
            <div style={{ marginTop:2 }}>
              <span style={statusStyle(r.calciumMagnesium.status === 'ok')}>
                {r.calciumMagnesium.status === 'ok' ? '✅ Норма' : r.calciumMagnesium.status === 'high' ? '🔴 Избыток Ca' : '🟡 Нарушение'}
              </span>
            </div>
            {r.calciumMagnesium.recommendation && (
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.calciumMagnesium.recommendation}</div>
            )}
          </div>}
        </div>

        {/* PRAL — кислотная нагрузка (Remer & Manz). Ключевая метрика для высокобелковых диет. */}
        {r.pral && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#06b6d4', marginBottom:4 }}>🦴 PRAL — кислотная нагрузка</div>
          <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
            {r.pral.mEq} мэкв/день (цель: ≤0, ощелачивающий)
          </div>
          <div style={{ ...barStyle(0), marginTop:2 }}>
            <div style={{ width:`${Math.min(100, Math.max(0, r.pral.mEq / 100 * 100))}%`, height:'100%', borderRadius:2,
              background: r.pral.status === 'high' ? '#ef4444' : r.pral.status === 'moderate' ? '#f59e0b' : r.pral.status === 'mild' ? '#22c55e' : '#06b6d4' }} />
          </div>
          <div style={{ marginTop:2 }}>
            <span style={statusStyle(r.pral.status === 'ok' || r.pral.status === 'mild')}>
              {r.pral.status === 'high' ? '🔴 Сильное закисление' : r.pral.status === 'moderate' ? '🟠 Умеренное закисление' : r.pral.status === 'mild' ? '✅ Слабое (норма для силового)' : '✅ Ощелачивающий'}
            </span>
          </div>
          {r.pral.recommendation && (
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', marginTop:2 }}>💡 {r.pral.recommendation}</div>
          )}
        </div>}

        {/* Weight dynamics */}
        <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#06b6d4', marginBottom:4 }}>
            ⚖️ Динамика веса
            <span style={{ marginLeft:6, fontSize:10 }}>
              {r.weightDynamicsBasic.direction === 'loss' ? '📉' : r.weightDynamicsBasic.direction === 'gain' ? '📈' : '➡️'}
            </span>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:4, fontSize:10, color:'rgba(255,255,255,0.7)' }}>
            <div>Базовая: {r.weightDynamicsBasic.weeklyKg} кг/нед ({r.weightDynamicsBasic.direction === 'loss' ? '🔥 дефицит' : r.weightDynamicsBasic.direction === 'gain' ? '💪 профицит' : '⚖️ баланс'})</div>
            <div>Уточнённая: {r.weightDynamicsEnhanced.weeklyKg} кг/нед (достоверность: {r.weightDynamicsEnhanced.confidence})</div>
            <div style={{ gridColumn:'1/-1', color:'rgba(255,255,255,0.85)' }}>{r.weightDynamicsEnhanced.explanation}</div>
            {r.weightDynamicsEnhanced.factors.length > 0 && (
              <div style={{ gridColumn:'1/-1' }}>
                {r.weightDynamicsEnhanced.factors.map((f: string, i: number) => (
                  <div key={i} style={{ fontSize:10, color:'#f59e0b', marginBottom:1 }}>• {f}</div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Meal timing */}
        {r.mealTiming && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#60a5fa', marginBottom:4 }}>⏰ Тайминг приёмов</div>
          <div style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>
            {r.mealTiming.mealCount} приёмов, макс.перерыв {r.mealTiming.longestGapHours}ч
            {r.mealTiming.hasPreWorkout && ' · 🔥 Pre'}
            {r.mealTiming.hasPostWorkout && ' · 💪 Post'}
            {!r.mealTiming.eveningCarbOk && ' · 🌙 Углеводы вечером ⚠️'}
          </div>
          {r.kbjuPerMeal && r.kbjuPerMeal.length > 0 && (
            <div style={{ marginTop:2, display:'flex', flexDirection:'column', gap:1 }}>
              {r.kbjuPerMeal.map((m: any, i: number) => (
                <div key={i} style={{ fontSize:10, display:'flex', alignItems:'center', gap:3, padding:'1px 0' }}>
                  <span style={{ color:'rgba(255,255,255,0.8)' }}>🍽</span>
                  <span style={{ color:'#fff', fontWeight:600 }}>{m.label}</span>
                  <span style={{ color:'rgba(255,255,255,0.5)', marginLeft:'auto' }}>
                    ~{m.kcal} ккал
                  </span>
                </div>
              ))}
            </div>
          )}
          {r.mealTiming.longestGapHours > 5 && (
            <div style={{ fontSize:10, padding:'2px 5px', borderRadius:4, background:'rgba(245,158,11,0.06)', color:'#f59e0b', marginTop:2, display:'inline-block' }}>
              ⚠️ Перерыв {r.mealTiming.longestGapHours}ч {`>`} 5ч — риск катаболизма
            </div>
          )}
          {r.mealTiming.gaps.length > 0 && (
            <div style={{ fontSize:10, color:'#f59e0b', marginTop:2 }}>Пропуски: {r.mealTiming.gaps.join(', ')}</div>
          )}
          <div style={{ fontSize:10, color:'rgba(255,255,255,0.85)', marginTop:2 }}>{r.mealTiming.recommendation}</div>
        </div>}

        {/* Risk analysis */}
        {r.riskAnalysis.length > 0 && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#f97316', marginBottom:4 }}>
            ⚠️ Анализ рисков
            {(() => {
              const total = r.riskAnalysis.reduce((s: number, risk: any) => s + (risk.score / risk.maxScore), 0);
              const avg = r.riskAnalysis.length > 0 ? total / r.riskAnalysis.length : 0;
              const riskColor = avg > 0.6 ? '#ef4444' : avg > 0.3 ? '#f59e0b' : '#22c55e';
              return <span style={{ marginLeft:6, fontSize:10, fontWeight:600, color: riskColor }}>· ср.риск {(avg * 100).toFixed(0)}%</span>;
            })()}
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:2 }}>
            {r.riskAnalysis.map((risk: { system: string; score: number; maxScore: number; impact: string; recommendation: string }, i: number) => {
              const pct = risk.maxScore > 0 ? risk.score / risk.maxScore : 0;
              const badge = pct > 0.6 ? '🔴' : pct > 0.3 ? '🟡' : '🟢';
              return (
                <div key={i} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', fontSize:10, padding:'2px 5px', borderRadius:4,
                  background: pct > 0.6 ? 'rgba(239,68,68,0.04)' : pct > 0.3 ? 'rgba(245,158,11,0.04)' : 'rgba(0,230,138,0.04)' }}>
                  <span style={{ color: pct > 0.6 ? '#ef4444' : pct > 0.3 ? '#f59e0b' : '#22c55e' }}>
                    {badge} {risk.system}: {risk.score}/{risk.maxScore}
                  </span>
                  <span style={{ color:'rgba(255,255,255,0.6)' }}>{risk.recommendation}</span>
                </div>
              );
            })}
          </div>
        </div>}

        {/* Food quality */}
        <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#00e68a', marginBottom:4 }}>⭐ Качество продуктов: {r.foodQualityScore.toFixed(1)}/10</div>
          {r.foodQualityDetails && <>
            {r.foodQualityDetails.bestItems.length > 0 && <div style={{ fontSize:10, color:'#00e68a' }}>✅ Лучшие: {r.foodQualityDetails.bestItems.join(', ')}</div>}
            {r.foodQualityDetails.weakItems.length > 0 && <div style={{ fontSize:10, color:'#f59e0b', marginTop:2 }}>⚠️ Слабые: {r.foodQualityDetails.weakItems.join(', ')}</div>}
            <div style={{ fontSize:10, marginTop:2 }}>
              <span style={{ color:'rgba(255,255,255,0.4)' }}>Средний тир: {r.foodQualityDetails.avgTier}</span>
              {r.foodQualityDetails.bestItems.length > 0 && r.foodQualityDetails.weakItems.length > 0 && (
                <span style={{ color:'rgba(255,255,255,0.3)', marginLeft:6 }}>
                  · Разрыв: {((r.foodQualityDetails.bestItems.length / (r.foodQualityDetails.bestItems.length + r.foodQualityDetails.weakItems.length)) * 100).toFixed(0)}% качественных
                </span>
              )}
            </div>
          </>}
        </div>

        {/* Allergen warnings */}
        {r.allergenWarnings && r.allergenWarnings.length > 0 && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#ef4444', marginBottom:4 }}>⚠️ Аллергены</div>
          {r.allergenWarnings.map((w: { food: string; allergens: string[] } | string, i: number) => (
            <div key={i} style={{ fontSize:10, color:'rgba(255,255,255,0.7)', marginBottom:2 }}>
              {typeof w === 'string' ? w : `${w.food}: ${w.allergens.join(', ')}`}
            </div>
          ))}
        </div>}

        {/* Plan decisions */}
        {r.planDecisions && r.planDecisions.length > 0 && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#8b5cf6', marginBottom:4 }}>📝 Параметры плана</div>
          {r.planDecisions.map((d: { param: string; value: string; impact: string }, i: number) => (
            <div key={i} style={{ fontSize:10, padding:'2px 0', borderBottom:'1px solid rgba(255,255,255,0.03)', color:'rgba(255,255,255,0.7)' }}>
              <span style={{ fontWeight:600, color:'#fff' }}>{d.param}</span>: {d.value} — {d.impact}
            </div>
          ))}
        </div>}

        {/* Micro deficiencies */}
        {r.microDeficiencies.length > 0 && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#ef4444', marginBottom:4 }}>💊 Дефициты микронутриентов ({r.microDeficiencies.length})</div>
          <div style={{ display:'flex', flexWrap:'wrap', gap:2 }}>
            {r.microDeficiencies.map((m: string) => {
              const criticalDefs = ['Железо','B12','Витамин D','Кальций','B9','C','Фолат','B6'];
              const isCrit = criticalDefs.some(c => m.toLowerCase().includes(c.toLowerCase()));
              return (
                <span key={m} style={{ fontSize:10, padding:'1px 5px', borderRadius:3,
                  background: isCrit ? 'rgba(239,68,68,0.1)' : 'rgba(245,158,11,0.08)',
                  color: isCrit ? '#ef4444' : '#f59e0b' }}>
                  {isCrit ? '🔴' : '🟡'} {m}
                </span>
              );
            })}
          </div>
        </div>}

        {/* Recommendations */}
        {r.recommendations.length > 0 && <div style={card}>
          <div style={{ fontSize:9, fontWeight:600, color:'#8b5cf6', marginBottom:4 }}>📋 Рекомендации</div>
          {(() => {
            const macroRecs: string[] = [];
            const microRecs: string[] = [];
            const timingRecs: string[] = [];
            const qualityRecs: string[] = [];
            r.recommendations.forEach((rec: string) => {
              if (/белк|жир|углевод|калори|ккал|БЖУ|макро/i.test(rec)) macroRecs.push(rec);
              else if (/витамин|микро|дефицит|цинк|магний|кальций|железо|B12|D3|омега/i.test(rec)) microRecs.push(rec);
              else if (/врем|приём|тайминг|перерыв|график|утро|вечер|ночь/i.test(rec)) timingRecs.push(rec);
              else qualityRecs.push(rec);
            });
            const sections = [
              { title:'🥩 Макронутриенты', items: macroRecs },
              { title:'💊 Микронутриенты', items: microRecs },
              { title:'⏰ Тайминг', items: timingRecs },
              { title:'✨ Прочее', items: qualityRecs },
            ].filter(s => s.items.length > 0);
            return sections.map((sec, si) => (
              <div key={si}>
                <div style={{ fontSize:10, fontWeight:600, color:'rgba(255,255,255,0.85)', marginBottom:2, marginTop: si > 0 ? 4 : 0 }}>{sec.title}</div>
                {sec.items.map((rec: string, ri: number) => (
                  <div key={ri} style={{ fontSize:10, color:'rgba(255,255,255,0.7)', marginBottom:1, lineHeight:1.3, marginLeft:6 }}>• {rec}</div>
                ))}
              </div>
            ));
          })()}
        </div>}
      </>}
      <NutritionProCards />
    </div>
  );
};

/** Отчёт рациона как топ-таб (экспорт для NutritionScreen; внутри — тот же ReportTab). */
export const PlanReportTab: React.FC = ReportTab;

/** Периодизация питания как топ-таб (экспорт для NutritionScreen) — тот же движок, что в табе «План». */
export const NutritionPeriodizationTab: React.FC = () => {
  const {
    generated, dayPlan, bbPrepPlan, effectiveKcal, effectiveP, effectiveF, effectiveC, waterCalc,
    goal, weight, bodyFatPct, sex, applyKcalAdjust, planTargets,
    carbPeriodization, linkToTraining, trainStart, trainEnd, trainingDays,
    trainScheduleType, trainPattern, heavyTrainDay, DAY_LABELS,
  } = usePlanCtx();
  const specialMeals = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem('he_special_meals') || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((m: any) => m && typeof m.date === 'string' && ['refeed', 'cheat_meal', 'fast', 'diet_break'].includes(m.type))
        .map((m: any) => ({ date: m.date, type: m.type as 'refeed' | 'cheat_meal' | 'fast' | 'diet_break' }));
    } catch { return []; }
  })();
  const weightLog = (() => { try { return getWeightLog().map(e => ({ date: e.date, weightKg: e.weight })); } catch { return []; } })();
  const weeklyDays = (() => {
    try {
      const diary = readDiaryV2();
      const out: { date: string; kcal: number; proteinG: number }[] = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const date = localIsoDate(d);
        const entries = Array.isArray(diary)
          ? diary.filter((x: any) => String(x?.date || x?.createdAt || '').startsWith(date))
          : Object.values(diary?.[date]?.meals || {}).flatMap((m: any) => (Array.isArray(m) ? m : []));
        const kcal = Math.round(entries.reduce((s: number, x: any) => s + (x.kcal || 0), 0));
        const proteinG = Math.round(entries.reduce((s: number, x: any) => s + (x.p || x.protein || 0), 0));
        if (kcal > 0) out.push({ date, kcal, proteinG });
      }
      return out;
    } catch { return []; }
  })();
  return (
    <div style={{ paddingBottom: 24, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {(!effectiveKcal || effectiveKcal <= 0) && (
        <div style={{ fontSize: 11, color: '#fff', marginBottom: 4 }}>⚠️ Сначала создайте план — тогда появится периодизация вперёд.</div>
      )}
      <NutritionPeriodizationCard
        prepPlan={bbPrepPlan}
        base={{
          kcal: effectiveKcal || 0,
          proteinG: effectiveP || 0,
          fatG: effectiveF || 0,
          carbsG: effectiveC || 0,
          waterMl: waterCalc?.total ? Math.round(waterCalc.total * 1000) : 3000,
          sodiumMg: waterCalc?.electrolytes?.sodiumMg || 3500,
        }}
        goal={goal}
        carbPeriodization={carbPeriodization}
        isTrainingDayForOffset={(offset) => isTrainingDayFor(buildTrainSchedule(linkToTraining, trainStart, trainEnd, trainingDays, trainScheduleType, trainPattern), offset)}
        heavyTrainDay={heavyTrainDay}
        dayLabels={DAY_LABELS}
        todayIso={localIsoDate(new Date())}
        maintenanceKcal={(planTargets as any)?.tdee || undefined}
        specialMeals={specialMeals}
        weightLog={weightLog}
      />
      <RefeedCalendarCard goal={goal} startDate={localIsoDate(new Date())} bodyFatPct={bodyFatPct} sex={sex} />
      <ReverseDietCard
        currentKcal={Math.round(effectiveKcal || (planTargets as any)?.kcal || 1800)}
        maintenanceKcal={Math.round((planTargets as any)?.tdee || Math.max((effectiveKcal || 1800) + 400, 2300))}
        weightKg={weight || 80}
        bodyFatPct={bodyFatPct}
        sex={sex}
      />
      {generated && dayPlan && weeklyDays.length > 0 && (
        <WeeklyReviewCard
          days={weeklyDays}
          targetKcal={Math.round((planTargets as any)?.kcal || effectiveKcal || 0)}
          targetProteinG={Math.round((planTargets as any)?.protein || effectiveP || 0)}
          weightLog={weightLog}
          goal={goal}
          formulaPriorTdee={(planTargets as any)?.tdee || undefined}
          windowDays={14}
          onApplyKcalAdjust={applyKcalAdjust}
        />
      )}
    </div>
  );
};
