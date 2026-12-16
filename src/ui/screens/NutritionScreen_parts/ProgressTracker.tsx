import React, { useState, useEffect } from 'react';
import { getProfile } from '../../../core/profile-manager';
import { getWeightLog } from '../../../engines/profile-store';
import { localIsoDate } from '../../../core/local-date';
import { ModernHero } from './nutrition-modern-kit';

interface WeightEntry {
  date: string;
  weight: number;
  fatPct?: number;
}

const N = 12;

function readMergedWeightEntries(): WeightEntry[] {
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
  return Array.from(map.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-N);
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
  const [entries, setEntries] = useState<WeightEntry[]>(() => readMergedWeightEntries());
  const [weightInput, setWeightInput] = useState('');
  const [fatInput, setFatInput] = useState('');

  useEffect(() => {
    const sync = () => setEntries(readMergedWeightEntries());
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
    const today = localIsoDate();
    const copy = [...entries];
    const existing = copy.findIndex((e) => e.date === today);
    if (existing >= 0)
      copy[existing] = { date: today, weight, fatPct: validFat ?? copy[existing].fatPct };
    else copy.push({ date: today, weight, fatPct: validFat });
    copy.sort((a, b) => a.date.localeCompare(b.date));
    const latest = copy.slice(-N);
    setEntries(latest);
    try {
      localStorage.setItem('he_progress_entries', JSON.stringify(latest));
    } catch {}
    writeWeightLog(today, weight, validFat);
    setWeightInput('');
    setFatInput('');
  };

  const profile = getProfile();
  const startWeight = Number((profile?.settings as any)?.personal?.weight || profile?.settings?.weight) || 80;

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
        <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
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
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 13,
              background: '#202023',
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
              background: '#202023',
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
              background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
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
                <div
                  title={`${e.date}: ${e.weight} кг`}
                  style={{
                    width: '100%',
                    maxWidth: 30,
                    height: `${barH(e.weight)}%`,
                    borderRadius: '4px 4px 0 0',
                    background: e.weight > entries[Math.max(0, i - 1)].weight ? '#ef4444' : '#22c55e',
                    opacity: 0.8,
                    transition: 'height 0.2s',
                  }}
                />
                <span
                  style={{
                    fontSize: 10,
                    color: 'rgba(255,255,255,0.9)',
                    marginTop: 2,
                    writingMode: 'vertical-lr' as any,
                  }}
                >
                  {e.weight}
                </span>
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
              <b style={{ color: entries[entries.length - 1].weight <= entries[0].weight ? '#22c55e' : '#ef4444' }}>
                {entries[entries.length - 1].weight} кг
              </b>
            </span>
            <span>
              Δ:{' '}
              <b style={{ color: entries[entries.length - 1].weight - entries[0].weight <= 0 ? '#22c55e' : '#ef4444' }}>
                {(entries[entries.length - 1].weight - entries[0].weight).toFixed(1)} кг
              </b>
            </span>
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
