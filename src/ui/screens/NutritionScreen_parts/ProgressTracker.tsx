import React, { useState, useEffect, useMemo } from 'react';
import { getProfile } from '../../../core/profile-manager';
import { getWeightLog } from '../../../engines/profile-store';
import { localIsoDate } from '../../../core/local-date';
import { derivePAL } from '../../../core/data-link';
import { calcNutrition } from '../../../engines/nutrition.engine';
import { readDiaryV2 } from './diary-storage-v2';
import { computeEwmaWeightTrend, estimateAdaptiveTdee } from './IndividualPlan/planner-adaptive-tdee.engine';
import { ModernHero } from './nutrition-modern-kit';

interface WeightEntry {
  date: string;
  weight: number;
  fatPct?: number;
}

const N = 12;

function readAllWeightEntries(): WeightEntry[] {
  const map = new Map<string, WeightEntry>();
  try {
    const rawLog = getWeightLog();
    if (Array.isArray(rawLog)) {
      for (const row of rawLog as any[]) {
        const w = Number(row?.weight);
        if (typeof row?.date === 'string' && row.date && Number.isFinite(w) && w > 0) {
          const bf = Number(row?.bodyFat);
          map.set(row.date, {
            date: row.date,
            weight: w,
            ...(Number.isFinite(bf) && bf > 0 ? { fatPct: bf } : {}),
          });
        }
      }
    }
  } catch {}
  try {
    const rawProg = JSON.parse(localStorage.getItem('he_progress_entries') || '[]');
    if (Array.isArray(rawProg)) {
      for (const row of rawProg) {
        const w = Number(row?.weight);
        if (typeof row?.date === 'string' && row.date && Number.isFinite(w) && w > 0) {
          const prev = map.get(row.date);
          const fp = Number(row?.fatPct);
          map.set(row.date, {
            date: row.date,
            weight: w,
            fatPct: Number.isFinite(fp) && fp > 0 ? fp : prev?.fatPct,
          });
        }
      }
    }
  } catch {}
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/** Канонический журнал веса: `he_weight_log` = { date, weight }[] (его читают график и планировщик). */
const WEIGHT_LOG_KEY = 'he_weight_log';

/**
 * Дублирует запись в канонический `he_weight_log`: та же дата заменяется,
 * новая дописывается, затем сортировка по дате по возрастанию.
 */
const writeWeightLog = (date: string, weight: number, bodyFat?: number) => {
  try {
    let log: any[] = [];
    try {
      const raw = JSON.parse(localStorage.getItem(WEIGHT_LOG_KEY) || '[]');
      log = Array.isArray(raw) ? raw : [];
    } catch {
      log = [];
    }
    // FIX button-audit (ревью-2): квоты/битый JSON не должны валить обработчик клика —
    // UI уже обновился, поэтому сбой записи просто не роняет экран.
    const patch = bodyFat !== undefined && Number.isFinite(bodyFat) ? { weight, bodyFat } : { weight };
    const next = log.some((r: any) => r?.date === date)
      ? log.map((r: any) => (r?.date === date ? { ...r, ...patch } : r))
      : [...log, { date, ...patch }];
    next.sort((a: any, b: any) => String(a?.date || '').localeCompare(String(b?.date || '')));
    localStorage.setItem(WEIGHT_LOG_KEY, JSON.stringify(next));
    // График читает лог в useMemo по [range] — событие даёт ему шанс обновиться.
    try {
      window.dispatchEvent(new Event('he-weight-updated'));
    } catch {}
  } catch {}
};

export const ProgressTracker: React.FC = () => {
  const [allEntries, setAllEntries] = useState<WeightEntry[]>(() => readAllWeightEntries());
  const entries = useMemo(() => allEntries.slice(-N), [allEntries]);
  const [weightInput, setWeightInput] = useState('');
  const [fatInput, setFatInput] = useState('');
  const [dateInput, setDateInput] = useState(() => localIsoDate());

  useEffect(() => {
    const sync = () => setAllEntries(readAllWeightEntries());
    window.addEventListener('he-weight-updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('he-weight-updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const addEntry = () => {
    if (!weightInput) return;
    const weight = parseFloat(weightInput);
    if (!Number.isFinite(weight) || weight <= 0) return;
    const parsedFat = fatInput ? parseFloat(fatInput) : NaN;
    const validFat = Number.isFinite(parsedFat) && parsedFat > 0 && parsedFat < 80 ? parsedFat : undefined;
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : localIsoDate();
    const copy = [...allEntries];
    const existing = copy.findIndex((e) => e.date === targetDate);
    if (existing >= 0)
      copy[existing] = { date: targetDate, weight, fatPct: validFat ?? copy[existing].fatPct };
    else copy.push({ date: targetDate, weight, fatPct: validFat });
    copy.sort((a, b) => a.date.localeCompare(b.date));
    setAllEntries(copy);
    try {
      localStorage.setItem('he_progress_entries', JSON.stringify(copy.slice(-N)));
    } catch {}
    writeWeightLog(targetDate, weight, validFat);
    setWeightInput('');
    setFatInput('');
  };

  const deleteEntry = (date: string) => {
    const copy = allEntries.filter((e) => e.date !== date);
    setAllEntries(copy);
    try {
      localStorage.setItem('he_progress_entries', JSON.stringify(copy.slice(-N)));
    } catch {}
    try {
      const raw = JSON.parse(localStorage.getItem(WEIGHT_LOG_KEY) || '[]');
      const next = Array.isArray(raw) ? raw.filter((r: any) => r?.date !== date) : [];
      localStorage.setItem(WEIGHT_LOG_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('he-weight-updated'));
    } catch {}
  };

  const profile = getProfile();
  const profSettings: any = profile?.settings || {};
  const pers: any = profSettings.personal || {};
  const tr: any = profSettings.training || {};
  const startWeight = Number(pers.weight ?? profSettings.weight) || 80;
  const rawGoal = String(
    profSettings?.goals?.primaryGoal ?? profSettings?.lifestyle?.goal ?? tr?.primaryGoal ?? profSettings?.goal ?? 'maintenance',
  ).toLowerCase();
  const isBulkGoal = ['bulk', 'mass', 'lean_bulk', 'hypertrophy', 'strength', 'surplus'].includes(rawGoal);
  const isCutGoal = ['cut', 'cutting', 'fat_loss', 'mini_cut', 'deficit'].includes(rawGoal);

  const deltaColor = (deltaKg: number): string => {
    if (Math.abs(deltaKg) < 0.05) return 'rgba(255,255,255,0.75)';
    if (isBulkGoal) return deltaKg > 0 ? '#22c55e' : '#f59e0b';
    if (isCutGoal) return deltaKg < 0 ? '#22c55e' : '#f59e0b';
    return Math.abs(deltaKg) <= 0.5 ? '#22c55e' : '#60a5fa';
  };

  const adaptiveSummary = useMemo(() => {
    try {
      const weightLog = allEntries.map((e) => ({ date: e.date, weightKg: e.weight }));
      const ewma = computeEwmaWeightTrend(weightLog);
      const diary = readDiaryV2();
      const intakeDays: { date: string; kcal: number }[] = [];
      for (const [date, day] of Object.entries(diary || {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(day as any)?.meals) continue;
        let kcal = 0;
        for (const items of Object.values((day as any).meals) as any[]) {
          if (!Array.isArray(items)) continue;
          for (const it of items) kcal += Number(it?.kcal) || 0;
        }
        if (kcal > 0) intakeDays.push({ date, kcal: Math.round(kcal) });
      }
      intakeDays.sort((a, b) => a.date.localeCompare(b.date));
      const pal = derivePAL(tr?.daysPerWeek ?? profSettings?.workoutsPerWeek, tr?.minutesPerSession ?? profSettings?.avgWorkoutMinutes);
      let priorTdee = 2400;
      let expectedTargetKcal = 2400;
      try {
        const calc = calcNutrition({
          weightKg: Number(pers.weight ?? profSettings.weight) || 80,
          heightCm: Number(pers.height ?? profSettings.height) || 175,
          age: Number(pers.age ?? profSettings.age) || 30,
          sex: pers.sex ?? profSettings.sex ?? 'male',
          pal,
          goal: rawGoal,
          bodyFatPercent: pers.bodyFat ?? profSettings.bodyFat,
        });
        priorTdee = calc.tdee;
        expectedTargetKcal = calc.kcal;
      } catch {}
      const adaptive = estimateAdaptiveTdee({
        weightLog,
        intakeDays: intakeDays.slice(-28),
        expectedTargetKcal,
        formulaPriorTdee: priorTdee,
        goal: rawGoal,
      });
      const lastEwma = ewma[ewma.length - 1] ?? null;
      return { adaptive, lastEwma };
    } catch {
      return null;
    }
  }, [allEntries, pers.weight, pers.height, pers.age, pers.sex, pers.bodyFat, profSettings, tr, rawGoal]);

  const validWeights = entries.map((e) => e.weight).filter((w) => Number.isFinite(w));
  const maxW = Math.max(...validWeights, startWeight);
  const minW = Math.min(...validWeights, startWeight);
  const range = maxW - minW || 1;

  const barH = (w: number): number => {
    const pct = ((w - minW + 0.5) / (range + 1)) * 80;
    return Number.isFinite(pct) ? Math.max(10, Math.min(100, pct)) : 10;
  };

  return (
    <div className="nut-progress" style={{ paddingBottom: 12 }}>
      <ModernHero icon="📈" title="Прогресс" subtitle="Отслеживание динамики веса, измерений и достижений." />
      <div style={{ fontSize: 12, fontWeight: 700, color: '#8b5cf6', marginBottom: 8 }}>📈 Трекер прогресса</div>

      {/* Input */}
      <div
        style={{
          padding: '10px 12px',
          borderRadius: 12,
          background: 'rgba(24,24,27,0.6)',
          border: '1px solid rgba(255,255,255,0.04)',
          marginBottom: 8,
        }}
      >
        <div style={{ display: 'flex', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
          <input
            value={dateInput}
            onChange={(e) => setDateInput(e.target.value)}
            type="date"
            aria-label="Дата измерения веса"
            style={{
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 12,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(255,255,255,0.06)',
              color: '#fff',
              outline: 'none',
            }}
          />
          <input
            value={weightInput}
            onChange={(e) => setWeightInput(e.target.value)}
            type="number"
            inputMode="decimal"
            step="0.1"
            placeholder="Вес (кг)"
            aria-label="Вес в кг"
            style={{
              flex: 1,
              minWidth: 96,
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 13,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(255,255,255,0.06)',
              color: '#fff',
              outline: 'none',
            }}
          />
          <input
            value={fatInput}
            onChange={(e) => setFatInput(e.target.value)}
            type="number"
            inputMode="decimal"
            step="0.1"
            placeholder="%жира"
            aria-label="Процент жира"
            style={{
              width: 82,
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 13,
              background: 'var(--surface-2, #181d26)',
              border: '1px solid rgba(255,255,255,0.06)',
              color: '#fff',
              outline: 'none',
            }}
          />
          <button
            onClick={addEntry}
            aria-label="Сохранить измерение веса"
            style={{
              minWidth: 44,
              minHeight: 44,
              padding: '8px 14px',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              border: 'none',
              color: '#000',
            }}
          >
            ✓
          </button>
        </div>
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)' }}>
          {entries.length > 0
            ? `Последняя запись: ${entries[entries.length - 1].date} — ${entries[entries.length - 1].weight} кг`
            : 'Нет записей'}
        </div>
      </div>

      {/* Recent entries history with delete */}
      {entries.length > 0 && (
        <div
          className="nut-progress-history"
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: 'rgba(24,24,27,0.6)',
            border: '1px solid rgba(255,255,255,0.04)',
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.75)', marginBottom: 6 }}>
            🗓️ Последние замеры
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {[...entries].slice(-5).reverse().map((e) => (
              <div
                key={e.date}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '4px 8px',
                  borderRadius: 8,
                  background: 'var(--surface-2, #181d26)',
                  fontSize: 11,
                }}
              >
                <span style={{ color: 'rgba(255,255,255,0.7)' }}>{e.date}</span>
                <span style={{ fontWeight: 700, color: '#fff', flex: 1 }}>
                  {e.weight} кг{e.fatPct != null ? ` · ${e.fatPct}% жира` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => deleteEntry(e.date)}
                  aria-label={`Удалить замер ${e.date}`}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 8,
                    border: '1px solid rgba(239,68,68,0.22)',
                    background: 'rgba(239,68,68,0.08)',
                    color: '#f87171',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Weight chart */}
      {entries.length > 1 && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: 'rgba(24,24,27,0.6)',
            border: '1px solid rgba(255,255,255,0.04)',
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 600, color: '#00e68a', marginBottom: 4 }}>📊 Динамика веса</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 100, padding: '4px 0' }}>
            {entries.map((e, i) => (
              <div
                key={e.date}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  height: '100%',
                  justifyContent: 'flex-end',
                }}
              >
                <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div
                    title={`${e.date}: ${e.weight} кг`}
                    style={{
                      width: '100%',
                      maxWidth: 30,
                      height: `${barH(e.weight)}%`,
                      borderRadius: '4px 4px 0 0',
                      background: deltaColor(i === 0 ? 0 : e.weight - entries[i - 1].weight),
                      opacity: 0.85,
                      transition: 'height 0.2s',
                    }}
                  />
                </div>
                {entries.length <= 6 && (
                  <span
                    title={`${e.date}: ${e.weight} кг`}
                    style={{
                      fontSize: 9,
                      lineHeight: '11px',
                      color: 'rgba(255,255,255,0.9)',
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {e.weight}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              color: 'rgba(255,255,255,0.45)',
              marginTop: 4,
            }}
          >
            <span>{entries[0].date.slice(5)}</span>
            <span>{entries[entries.length - 1].date.slice(5)}</span>
          </div>
          <div style={{ marginTop: 4, display: 'flex', gap: 8, fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>
            <span>
              Старт: <b>{entries[0].weight} кг</b>
            </span>
            <span>
              Текущий:{' '}
              <b style={{ color: deltaColor(entries[entries.length - 1].weight - entries[0].weight) }}>
                {entries[entries.length - 1].weight} кг
              </b>
            </span>
            <span>
              Δ:{' '}
              <b style={{ color: deltaColor(entries[entries.length - 1].weight - entries[0].weight) }}>
                {entries[entries.length - 1].weight - entries[0].weight > 0 ? '+' : ''}
                {(entries[entries.length - 1].weight - entries[0].weight).toFixed(1)} кг
              </b>
            </span>
          </div>
        </div>
      )}

      {/* Adaptive TDEE & EWMA Weight Trend (MacroFactor / Carbon style) */}
      {adaptiveSummary && (adaptiveSummary.lastEwma || adaptiveSummary.adaptive.validLogDays > 0) && (
        <div
          className="nut-adaptive-tdee"
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: 'rgba(24,24,27,0.6)',
            border: '1px solid rgba(0,230,138,0.18)',
            marginBottom: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#00e68a' }}>
              🧠 Адаптивный TDEE и EWMA-тренд
            </span>
            <span
              style={{
                fontSize: 10,
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(0,230,138,0.12)',
                color: '#00e68a',
                fontWeight: 700,
              }}
            >
              Точность {Math.round(adaptiveSummary.adaptive.confidence * 100)}%
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 6 }}>
            <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 8, padding: '6px 8px' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>EWMA-тренд</div>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>
                {adaptiveSummary.lastEwma ? `${adaptiveSummary.lastEwma.trendKg.toFixed(1)} кг` : '—'}
              </div>
              {adaptiveSummary.adaptive.dampenedSpikeCount > 0 && (
                <div style={{ fontSize: 10, color: '#60a5fa' }}>
                  сглажено скачков: {adaptiveSummary.adaptive.dampenedSpikeCount}
                </div>
              )}
            </div>
            <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 8, padding: '6px 8px' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>Адапт. TDEE</div>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#00e68a' }}>
                {adaptiveSummary.adaptive.estimatedTdee} ккал
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>
                формула {adaptiveSummary.adaptive.formulaPriorTdee}
              </div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 8, padding: '6px 8px' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>Темп / нед</div>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#a78bfa' }}>
                {adaptiveSummary.adaptive.actualRatePctPerWeek != null
                  ? `${adaptiveSummary.adaptive.actualRatePctPerWeek > 0 ? '+' : ''}${adaptiveSummary.adaptive.actualRatePctPerWeek}%`
                  : '—'}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>
                цель {adaptiveSummary.adaptive.targetRatePctPerWeek > 0 ? '+' : ''}
                {adaptiveSummary.adaptive.targetRatePctPerWeek}%
              </div>
            </div>
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.78)', lineHeight: 1.45 }}>
            {adaptiveSummary.adaptive.rationale}
          </div>
        </div>
      )}

      {/* Smart metrics */}
      <div
        style={{
          padding: '10px 12px',
          borderRadius: 12,
          background: 'rgba(24,24,27,0.6)',
          border: '1px solid rgba(255,255,255,0.04)',
        }}
      >
        <div style={{ fontSize: 10, fontWeight: 600, color: '#8b5cf6', marginBottom: 4 }}>🎯 Умные показатели</div>
        {(() => {
          try {
            const report = JSON.parse(localStorage.getItem('he_nutrition_report_current') || 'null');
            if (report && report.riskAnalysis) {
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {report.riskAnalysis.map((r: any, i: number) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        padding: '3px 6px',
                        borderRadius: 4,
                        background: 'rgba(255,255,255,0.02)',
                      }}
                    >
                      <span style={{ color: 'rgba(255,255,255,0.75)' }}>{r.system}</span>
                      <span
                        style={{
                          fontWeight: 600,
                          color:
                            r.score / r.maxScore > 0.7 ? '#ef4444' : r.score / r.maxScore > 0.4 ? '#f59e0b' : '#22c55e',
                        }}
                      >
                        {Math.round((r.score / r.maxScore) * 100)}% ({r.score}/{r.maxScore})
                      </span>
                    </div>
                  ))}
                  {report.foodQualityScore && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        padding: '3px 6px',
                        borderRadius: 4,
                        background: 'rgba(255,255,255,0.02)',
                      }}
                    >
                      <span style={{ color: 'rgba(255,255,255,0.75)' }}>⭐ Качество продуктов</span>
                      <span style={{ fontWeight: 600, color: '#00e68a' }}>{report.foodQualityScore.toFixed(1)}</span>
                    </div>
                  )}
                  {report.microDeficiencies?.length > 0 && (
                    <div style={{ fontSize: 10, color: '#f59e0b' }}>
                      ⚠️ Дефициты: {report.microDeficiencies.join(', ')}
                    </div>
                  )}
                </div>
              );
            }
          } catch {}
          return (
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.9)', textAlign: 'center', padding: 8 }}>
              Нет данных. Сгенерируйте отчёт в Планировщике питания → Отчёт
            </div>
          );
        })()}
      </div>
    </div>
  );
};
