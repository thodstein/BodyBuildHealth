/**
 * bb-step-weights.tsx — шаг «⚖️ Реальные веса по упражнениям», вынесен из
 * god-component `BbAutoConstructor.tsx` (§4.3, этап 3). Перенос 1-в-1:
 * логика/тексты/стили не менялись, все state-ссылки переданы явными props.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { collectPlanExercises, recalibratePlanWeights, groupWeightEntries, type PlanWeightEntry } from '../../../engines/bb/bb-weight-calibration.engine';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { ruCount, RU_OCCURRENCES } from '../../../engines/ru-plural';
import type { BBPlan } from '../../../engines/bb/bb-builder.engine';
import { getProfile, updateProfile } from '../../../core/profile-manager';
import { BTN, BTN_GHOST } from './training-ui';
import { muscleLabel } from './bb-labels';

export interface BbWeightsStepProps {
  builtPlan: BBPlan | null;
  setBuiltPlan: React.Dispatch<React.SetStateAction<BBPlan | null>>;
  weightEntries: PlanWeightEntry[];
  setWeightEntries: React.Dispatch<React.SetStateAction<PlanWeightEntry[]>>;
  weightsApplied: number;
  setWeightsApplied: React.Dispatch<React.SetStateAction<number>>;
  weightsCollapsed: Record<string, boolean>;
  setWeightsCollapsed: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  /** «Далее: отчёт качества →». */
  onGoQuality: () => void;
  /** «← Назад» (шаг «План»). */
  onBack: () => void;
  /** Синхронизировать пересчитанный план в `he_bb_plan_saved` / `he_pl_runtime`. */
  onSyncPlan?: (plan: BBPlan) => void;
}

const DecimalWeightInput: React.FC<{
  value: number | null | undefined;
  placeholder: string;
  onCommit: (v: number | null) => void;
}> = ({ value, placeholder, onCommit }) => {
  const formatVal = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? String(v) : '');
  const [draft, setDraft] = useState(formatVal(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(formatVal(value));
  }, [value, focused]);
  const commit = (rawStr: string) => {
    const cleaned = rawStr.trim().replace(',', '.');
    if (!cleaned) {
      setDraft('');
      onCommit(null);
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraft(formatVal(value));
      return;
    }
    setDraft(String(parsed));
    onCommit(parsed);
  };
  const hasVal = value != null && value > 0;
  return (
    <input
      type="text"
      inputMode="decimal"
      value={focused ? draft : formatVal(value)}
      placeholder={placeholder}
      onFocus={() => {
        setFocused(true);
        setDraft(formatVal(value));
      }}
      onChange={ev => {
        const next = ev.target.value;
        setDraft(next);
        const norm = next.trim().replace(',', '.');
        if (!norm) {
          onCommit(null);
        } else if (/^(?:\d+|\d*\.\d+)$/.test(norm)) {
          const parsed = Number(norm);
          if (Number.isFinite(parsed) && parsed >= 0) onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onKeyDown={ev => {
        if (ev.key === 'Enter') {
          commit(draft);
          (ev.currentTarget as HTMLInputElement).blur();
        } else if (ev.key === 'Escape') {
          setDraft(formatVal(value));
          setFocused(false);
        }
      }}
      style={{
        width: 84,
        minHeight: 48,
        textAlign: 'center',
        flexShrink: 0,
        background: hasVal ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
        color: 'var(--text, #f8fafc)',
        border: hasVal ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        padding: '6px 8px',
        fontSize: 13,
      }}
    />
  );
};

export const BbWeightsStep: React.FC<BbWeightsStepProps> = ({
  builtPlan, setBuiltPlan, weightEntries, setWeightEntries, weightsApplied, setWeightsApplied,
  weightsCollapsed, setWeightsCollapsed, onGoQuality, onBack, onSyncPlan,
}) => {
  const [applyMsg, setApplyMsg] = useState<string | null>(null);
  // P1-23 + Фаза 2.3: оцениваем e1RM / рабочий вес (5-10 ПМ) из дневника, а не только сырой weightKg.
  // Хук вызывается ДО раннего `if (!builtPlan) return null;` (Rules of Hooks).
  const diaryTopWeights = useMemo(() => {
    const map: Record<string, number> = {};
    if (!builtPlan) return map;
    try {
      const sessions = loadSessions();
      for (const s of (sessions || []).slice(-30)) {
        for (const ex of s?.exercises || []) {
          const key = String(ex?.exerciseName || '').toLowerCase().trim();
          if (!key) continue;
          for (const st of ex?.sets || []) {
            const w = Number(st?.weightKg ?? 0);
            const r = Number(st?.reps ?? 0);
            if (w > 0) {
              const estWork = r > 1 ? Math.round((w * (1 + r / 30) * 0.80) * 2) / 2 : Math.round(w * 2) / 2;
              const best = Math.max(w, estWork);
              if (best > (map[key] || 0)) map[key] = Math.round(best * 2) / 2;
            }
          }
        }
      }
    } catch { /* ignore */ }
    return map;
  }, [builtPlan]);
  if (!builtPlan) return null;
  const entries = weightEntries.length ? weightEntries : collectPlanExercises(builtPlan);
  const diaryMatchesCount = entries.filter(e => {
    const k = String(e.name || '').toLowerCase().trim();
    return diaryTopWeights[k] > 0 && (e.actualWeight == null || e.actualWeight <= 0);
  }).length;
  const seedFromDiary = () => {
    const next = entries.map(e => {
      const k = String(e.name || '').toLowerCase().trim();
      const dw = diaryTopWeights[k];
      if (dw > 0 && (e.actualWeight == null || e.actualWeight <= 0)) {
        return { ...e, actualWeight: dw };
      }
      return e;
    });
    setWeightEntries(next);
  };
  const filled = entries.filter(e => e.actualWeight != null && e.actualWeight > 0).length;
  // Фаза 0: группировка по группам мышц (порядок — по появлению в плане).
  const groups = groupWeightEntries(entries);
  // 26.09.2026 (аудит): прежний setEntry(i) использовал индекс ВНУТРИ группы против
  // ГЛОБАЛЬНОГО массива entries — ввод веса во 2-й+ группе писал в упражнение первой
  // группы (вес «уезжал» на чужое упражнение, поле оставалось пустым). Матчим по id/имени.
  const setEntry = (entry: PlanWeightEntry, v: number | null) =>
    setWeightEntries(prev => {
      const base = prev.length ? prev : collectPlanExercises(builtPlan);
      const key = entry.id || entry.name;
      return base.map(x => ((x.id || x.name) === key ? { ...x, actualWeight: v } : x));
    });
  const apply = () => {
    if (!builtPlan) return;
    const res = recalibratePlanWeights(builtPlan, entries);
    if (res.applied <= 0) {
      setWeightsApplied(0);
      setApplyMsg('Веса не применены: для указанных упражнений нет весовых подходов или введено 0 кг.');
      return;
    }
    const updatedPlan: BBPlan = {
      ...res.plan,
      rationale: [...res.plan.rationale, `⚖️ Реальные веса: применено к упражнениям — ${ruCount(res.applied, RU_OCCURRENCES)} (${filled} заполнено).`],
    };
    setApplyMsg(null);
    setBuiltPlan(updatedPlan);
    setWeightsApplied(res.applied);
    if (onSyncPlan) {
      onSyncPlan(updatedPlan);
    }
    // Персистентность в training.workMaxByExercise (ключ = id упражнения)
    try {
      const saved: Record<string, number> = {};
      for (const e of entries) if (e.id && e.actualWeight != null && e.actualWeight > 0) saved[e.id] = e.actualWeight;
      if (Object.keys(saved).length) {
        const cur = getProfile();
        const next: any = JSON.parse(JSON.stringify(cur.settings || {}));
        if (!next.training) next.training = {};
        next.training.workMaxByExercise = { ...(next.training.workMaxByExercise || {}), ...saved };
        updateProfile({ settings: next });
      }
    } catch { /* ignore */ }
  };
  return (
    <div>
      <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 4 }}>⚖️ Реальные веса по упражнениям</div>
      <div style={{ fontSize: 12, color: 'var(--text, #fff)', opacity: 0.85, marginBottom: 12, lineHeight: 1.5 }}>
        Введите <b style={{ color: 'var(--accent, #00e68a)' }}>фактические рабочие веса</b> (кг) для упражнений плана, сгруппированных по группам мышц.
        Движок пересчитает сеты и тоннаж от реальных значений вместо формульной экстраполяции от рабочего максимума по группе.
        Сохранённые веса применятся и при следующей пересборке.
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button style={{ ...BTN, flex: 1 }} onClick={apply} disabled={filled === 0}>
          {weightsApplied > 0 ? `✓ Применено к ${ruCount(weightsApplied, RU_OCCURRENCES)}` : '⚖️ Применить реальные веса'}
        </button>
        {diaryMatchesCount > 0 && (
          <button style={BTN_GHOST} onClick={seedFromDiary}>⚡ Из дневника ({diaryMatchesCount})</button>
        )}
        <button style={BTN_GHOST} onClick={() => { setWeightEntries(collectPlanExercises(builtPlan)); setWeightsApplied(0); setApplyMsg(null); }}>⟲ Сбросить</button>
        <button style={BTN_GHOST} onClick={() => { const anyCollapsed = groups.some(g => !!weightsCollapsed[g.muscle]); const next: Record<string, boolean> = {}; for (const g of groups) next[g.muscle] = !anyCollapsed; setWeightsCollapsed(next); }}>{groups.some(g => !!weightsCollapsed[g.muscle]) ? 'Развернуть все' : 'Свернуть все'}</button>
      </div>
      {filled === 0 && <div style={{ fontSize: 11, color: 'var(--warning, #fbbf24)', marginBottom: 8 }}>Введите хотя бы один фактический вес, чтобы пересчитать нагрузку.</div>}
      {applyMsg && <div style={{ fontSize: 11, color: 'var(--warning, #fbbf24)', marginBottom: 8, padding: '6px 10px', borderRadius: 8, background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))' }}>⚠ {applyMsg}</div>}
      {entries.length === 0
        ? <div style={{ fontSize: 12, color: 'var(--text, #fff)', opacity: 0.7, padding: 20, textAlign: 'center' }}>План пуст — сначала соберите план.</div>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {groups.map(g => {
              const collapsed = !!weightsCollapsed[g.muscle];
              const gFilled = g.items.filter(e => e.actualWeight != null && e.actualWeight > 0).length;
              return (
                <div key={g.muscle} style={{ borderRadius: 'var(--ath-radius, 14px)', overflow: 'hidden', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-1, #12161d)', boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))' }}>
                  <button
                    type="button"
                    aria-expanded={!collapsed}
                    onClick={() => setWeightsCollapsed(p => ({ ...p, [g.muscle]: !collapsed }))}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 12px', cursor: 'pointer', border: 'none', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontWeight: 800, fontSize: 12, minHeight: 44 }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 28, height: 28, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--accent-soft, rgba(0,230,138,0.14))', color: 'var(--accent, #00e68a)', fontSize: 14 }}>💪</span>
                      {muscleLabel(g.muscle)}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600 }}>
                      <span style={{ padding: '2px 8px', borderRadius: 12, background: gFilled === g.items.length ? 'var(--accent-soft, rgba(0,230,138,0.14))' : gFilled > 0 ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--border-subtle, rgba(255,255,255,0.08))', color: gFilled === g.items.length ? 'var(--success, #4ade80)' : gFilled > 0 ? 'var(--warning, #fbbf24)' : 'var(--text-dim, rgba(255,255,255,0.6))' }}>{gFilled}/{g.items.length}</span>
                      <span style={{ color: 'var(--text-dim, rgba(255,255,255,0.6))' }}>{collapsed ? '▸ показать' : '▾ скрыть'}</span>
                    </span>
                  </button>
                  {!collapsed && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8 }}>
                      {g.items.map((e) => (
                        <div key={e.id || e.name} style={{ background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 8, boxSizing: 'border-box' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #fff)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</div>
                            <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.55 }}>
                              {e.role === 'primary' ? 'Основное' : 'Добивка'} · план {e.referenceWeight} кг
                              {e.actualWeight != null && e.actualWeight > 0 ? ` · введено ${e.actualWeight} кг` : ''}
                            </div>
                          </div>
                          <label style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.6, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            Вес (кг)
                            <input
                              type="number" inputMode="decimal" min={0} step={0.5}
                              value={e.actualWeight ?? ''}
                              placeholder={String(e.referenceWeight)}
                              onChange={ev => setEntry(e, ev.target.value === '' ? null : Number(ev.target.value))}
                              style={{ width: 84, minHeight: 48, textAlign: 'center', flexShrink: 0, background: e.actualWeight != null && e.actualWeight > 0 ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', border: e.actualWeight != null && e.actualWeight > 0 ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '6px 8px', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}
                            />
                          </label>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button style={{ ...BTN, flex: 1 }} onClick={onGoQuality}>Далее: отчёт качества →</button>
        <button style={BTN_GHOST} onClick={onBack}>← Назад</button>
      </div>
    </div>
  );
};
