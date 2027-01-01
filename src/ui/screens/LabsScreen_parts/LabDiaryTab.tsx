import React, { useState, useMemo, useEffect, useCallback } from 'react';
import type { LabPoint } from '../../../core/types';
import {
  getLabDiary,
  getLabDiaryStats,
  getMarkerChartData,
  getTopTestedMarkers,
  getRecentAbnormalMarkers,
  getLabDiarySummary,
  syncLabsToDiary,
  addLabDiaryDay,
  removeLabDiaryDay,
  LabDiaryEntry,
  LabDiaryMarker,
} from '../../../engines/lab-diary.engine';
import { LABS_ACCENT, LABS_CARD, LABS_CARD_FLAT, LabsFluctuationsCard } from './LabsUI';
import { NativeIcon } from '../../native/NativeIcons';
import { FEMALE_LABS_TAB_NOTE } from '../../../engines/lab-norms.engine';
import { labValueLabel } from '../../../core/lab-value-label';
import { boundProvesSide } from '../../../core/lab-bound';
import { detectStrongFluctuations } from '../../../engines/lab-trend.engine';
// Проход 160: окно графика — местный календарь (UTC-срез вечером сдвигал окно на день).
import { localIsoDateOffset } from '../../../core/local-date';
import { ruCount, RU_DAYS, RU_MARKERS, RU_ENTRIES, RU_ANOMALIES } from '../../../engines/ru-plural';
import { db } from '../../../core/db';
import { notifyDataChange } from '../../../core/data-link';
import { LabArchivePanel } from './LabArchivePanel';

const GLASS: React.CSSProperties = {
  ...LABS_CARD,
  background: 'var(--surface-1, #12161d)',
};

export const LabDiaryTab: React.FC<{ labs: LabPoint[]; sex?: 'male' | 'female' }> = ({ labs, sex }) => {
  const [diary, setDiary] = useState<LabDiaryEntry[]>(getLabDiary);
  const [mode, setMode] = useState<'overview' | 'chart' | 'abnormal' | 'timeline'>('overview');
  const [selectedMarker, setSelectedMarker] = useState<string>('');
  const [chartDays, setChartDays] = useState<7 | 30 | 90>(90);

  const refresh = useCallback(() => setDiary(getLabDiary()), []);

  // auto-import — P0 fix: [] deps не импортил при асинхронной загрузке labs (mount labs=[] → никогда)
  useEffect(() => {
    if (!labs || labs.length === 0) return;
    // Проход 161: нормы и запись зеркала — одно правило (`syncLabsToDiary`);
    // его же зовёт `data-link`, чтобы отчёт видел бланки без открытия дневника.
    const before = getLabDiary();
    syncLabsToDiary(labs, sex);
    const updated = getLabDiary();
    // Проход 160: сравниваем содержимое, а не число дней. Правка значения или
    // маркера в пределах той же даты не меняла длину дневника, и экран до
    // перемонтирования показывал старые числа — «сохранено» было, а на экране нет.
    if (JSON.stringify(updated) !== JSON.stringify(before)) setDiary(updated);
  }, [labs, sex]);

  const stats = useMemo(() => getLabDiaryStats(diary), [diary]);
  const topMarkers = useMemo(() => getTopTestedMarkers(diary, 20), [diary]);
  const abnormalMarkers = useMemo(() => getRecentAbnormalMarkers(diary, 365), [diary]);
  const summary = useMemo(() => getLabDiarySummary(diary, 90), [diary]);
  const visibleSummary = summary.slice(-30);

  const fluctuations = useMemo(() => {
    const points = diary.flatMap((day) =>
      (Array.isArray(day.markers) ? day.markers : []).map((m) => ({
        code: m.code,
        date: day.date,
        value: m.value,
        refLow: m.lln,
        refHigh: m.uln,
        bound: m.bound,
      })),
    );
    return detectStrongFluctuations(points);
  }, [diary]);
  const hasFluctuationPairs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const day of diary) {
      for (const m of Array.isArray(day.markers) ? day.markers : []) {
        const code = String(m.code || '')
          .trim()
          .toUpperCase();
        counts.set(code, (counts.get(code) || 0) + 1);
      }
    }
    return [...counts.values()].some((count) => count >= 2);
  }, [diary]);
  const fluctuationNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const day of diary) {
      for (const m of Array.isArray(day.markers) ? day.markers : []) {
        const code = String(m.code || '')
          .trim()
          .toUpperCase();
        if (code && !(code in names)) names[code] = m.name || m.code;
      }
    }
    return names;
  }, [diary]);

  const chartData = useMemo(() => {
    if (!selectedMarker) return null;
    const data = getMarkerChartData(diary, selectedMarker);
    if (data.labels.length === 0) return null;
    // filter by days
    const cutoff = localIsoDateOffset(-chartDays);
    const idx = data.labels.findIndex((l) => l >= cutoff);
    const start = idx >= 0 ? idx : 0;
    return {
      labels: data.labels.slice(start),
      values: data.values.slice(start),
      bounds: data.bounds.slice(start),
      inRange: data.inRange.slice(start),
      unit: data.unit,
      lln: data.lln,
      uln: data.uln,
    };
  }, [selectedMarker, diary, chartDays]);

  const chartLabelTicks = useMemo(() => {
    if (!chartData || chartData.labels.length === 0) return [];
    const labels = chartData.labels;
    const short = (s: string) => s.slice(-5);
    if (labels.length === 1) return [short(labels[0])];
    if (labels.length === 2) return [short(labels[0]), short(labels[1])];
    return [short(labels[0]), short(labels[Math.floor((labels.length - 1) / 2)]), short(labels[labels.length - 1])];
  }, [chartData]);

  const handleImportNow = () => {
    syncLabsToDiary(labs, sex);
    refresh();
  };

  // P0 fix: удаление из дневника удаляло только localStorage, лабы в IndexedDB оставались → на след. mount импорт пересоздавал запись
  const handleDeleteEntry = useCallback(
    async (date: string) => {
      removeLabDiaryDay(date);
      refresh();
      try {
        await db.init();
        const labsForDate = await db.getByIndex<any>('labs_log', 'date', date);
        for (const lab of labsForDate) {
          try {
            await db.delete('labs_log', lab.id);
          } catch {}
        }
        notifyDataChange();
      } catch {}
    },
    [refresh],
  );

  const markerOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: { code: string; name: string }[] = [];
    for (const day of diary) {
      for (const m of day.markers) {
        if (!seen.has(m.code)) {
          seen.add(m.code);
          opts.push({ code: m.code, name: m.name });
        }
      }
    }
    return opts.sort((a, b) => a.name.localeCompare(b.name));
  }, [diary]);

  const timeAgo = (dateStr: string): string => {
    const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
    if (days === 0) return 'сегодня';
    if (days === 1) return 'вчера';
    if (days < 7) return `${days} дн. назад`;
    if (days < 30) return `${Math.floor(days / 7)} нед. назад`;
    return `${Math.floor(days / 30)} мес. назад`;
  };

  return (
    <div className="labs-labdiary" style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 80 }}>
      {/* Header stats — premium */}
      <div style={{ ...GLASS, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 11,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)',
              border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.18)',
              color: LABS_ACCENT,
            }}
          >
            <NativeIcon name="notebook" size={17} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>Дневник анализов</div>
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 2, lineHeight: 1.4 }}>
              {ruCount(stats.totalDays, RU_DAYS)} • {ruCount(stats.totalMarkers, RU_MARKERS)} •{' '}
              {ruCount(abnormalMarkers.length, RU_ANOMALIES)}
            </div>
          </div>
          {stats.firstDate && (
            <span
              style={{
                fontSize: 11,
                padding: '6px 10px',
                borderRadius: 999,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #f8fafc)',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              📅 {stats.firstDate} → {stats.lastDate}
            </span>
          )}
        </div>
        {/* Л10: пометка женских порогов (только sex=female) */}
        {sex === 'female' && (
          <div
            data-female-labs-note
            style={{
              marginBottom: 10,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(244,114,182,0.06)',
              border: '1px solid rgba(244,114,182,0.18)',
              fontSize: 11,
              color: 'var(--text, #f8fafc)',
              lineHeight: 1.45,
            }}
          >
            {FEMALE_LABS_TAB_NOTE}
          </div>
        )}
        <div
          className="labs-kpi-grid"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}
        >
          <MiniStat label="Дней" value={`${stats.totalDays}`} color="#3b82f6" />
          <MiniStat label="Маркеров" value={`${stats.totalMarkers}`} color={LABS_ACCENT} />
          <MiniStat
            label="Аномалий"
            value={`${abnormalMarkers.length}`}
            color={abnormalMarkers.length > 0 ? '#ef4444' : LABS_ACCENT}
          />
        </div>
      </div>

      {/* Mode pills — TOP APK: 44px, скролл-лента */}
      <div
        className="labs-filter-row"
        style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 2px 6px', scrollbarWidth: 'none' }}
      >
        {[
          ['overview', '📊 Обзор'],
          ['chart', '📈 Графики'],
          ['abnormal', '⚠ Аномалии'],
          ['timeline', '📋 История'],
        ].map(([id, label]) => {
          const active = mode === id;
          return (
            <button
              key={id}
              onClick={() => setMode(id as any)}
              aria-pressed={active}
              style={{
                padding: '10px 16px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                minHeight: 48,
                background: active
                  ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))`
                  : 'var(--surface-2, #181d26)',
                color: active ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                border: active ? '1px solid transparent' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                boxShadow: active ? 'none' : 'none',
              }}
            >
              {label}{' '}
              {id === 'abnormal' && abnormalMarkers.length > 0 && (
                <span
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: active ? 'var(--accent-contrast, #06281c)' : '#ef4444',
                    color: 'var(--text, #f8fafc)',
                    fontWeight: 800,
                  }}
                >
                  {abnormalMarkers.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ═══ OVERVIEW — TOP APK ═══ */}
      {mode === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {diary.length > 0 && (
            <LabsFluctuationsCard fluctuations={fluctuations} hasPairs={hasFluctuationPairs} names={fluctuationNames} />
          )}
          {/* Top tested markers */}
          <div style={{ ...GLASS, padding: 14 }}>
            <div
              style={{
                fontSize: 15,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                marginBottom: 8,
                borderLeft: `3px solid ${LABS_ACCENT}`,
                paddingLeft: 10,
              }}
            >
              🔬 Чаще всего измеряемые
            </div>
            {topMarkers.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24 }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>🔬</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                  Нет данных
                </div>
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                  Импортируйте результаты анализов, чтобы увидеть статистику
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {topMarkers.map((m, i) => (
                  <div
                    key={m.code}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 12,
                      minHeight: 52,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setSelectedMarker(m.code);
                      setMode('chart');
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        fontSize: 12,
                        fontWeight: 800,
                        color: 'var(--text, #f8fafc)',
                        flexShrink: 0,
                      }}
                    >
                      {i + 1}
                    </span>
                    <span
                      style={{ flex: 1, fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', minWidth: 0 }}
                    >
                      {m.name}
                    </span>
                    <span
                      style={{ fontSize: 12, color: '#3b82f6', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}
                    >
                      {m.count}×
                    </span>
                    <span style={{ fontSize: 13, color: 'var(--text, #f8fafc)' }}>→</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Abnormal pie-like summary */}
          {summary.length > 0 && (
            <div style={{ ...GLASS, padding: 14 }}>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  color: 'var(--text, #f8fafc)',
                  marginBottom: 8,
                  borderLeft: `3px solid ${LABS_ACCENT}`,
                  paddingLeft: 10,
                }}
              >
                📊 Аномалии по дням
              </div>
              <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', minHeight: 56, padding: '6px 0' }}>
                {visibleSummary.map((d) => {
                  const h = Math.max(4, d.pct);
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}: ${d.pct}%`}
                      style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
                    >
                      <div
                        style={{
                          width: '100%',
                          borderRadius: '3px 3px 0 0',
                          height: h,
                          background: d.pct > 30 ? '#ef4444' : d.pct > 10 ? '#f59e0b' : 'var(--accent, #00e68a)',
                          opacity: 0.85,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 9,
                  color: 'var(--text-dim, rgba(248,250,252,0.68))',
                  fontWeight: 700,
                  marginTop: 2,
                }}
              >
                <span>{visibleSummary[0].date.slice(5)}</span>
                <span>{visibleSummary[visibleSummary.length - 1].date.slice(5)}</span>
              </div>
            </div>
          )}

          {/* Import button — TOP APK 52px */}
          {labs.length > 0 && (
            <button
              onClick={handleImportNow}
              style={{
                width: '100%',
                padding: '14px',
                borderRadius: 'var(--ath-radius, 14px)',
                cursor: 'pointer',
                fontFamily: 'inherit',
                minHeight: 52,
                border: '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.30)',
                borderLeft: `3px solid ${LABS_ACCENT}`,
                background: 'var(--surface-1, #12161d)',
                color: 'var(--text, #f8fafc)',
                fontWeight: 800,
                fontSize: 13,
                boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
              }}
            >
              🔄 Импортировать результаты из лаборатории ({ruCount(labs.length, RU_ENTRIES)})
            </button>
          )}
        </div>
      )}

      {/* ═══ CHART ═══ */}
      {mode === 'chart' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* Marker selector — TOP APK чипы 40px */}
          <div style={{ ...GLASS, padding: 14 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                marginBottom: 8,
                borderLeft: `3px solid ${LABS_ACCENT}`,
                paddingLeft: 10,
              }}
            >
              Выберите маркер
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
              {markerOptions.slice(0, 30).map((m) => {
                const active = selectedMarker === m.code;
                return (
                  <button
                    key={m.code}
                    onClick={() => setSelectedMarker(m.code)}
                    aria-pressed={active}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 999,
                      fontSize: 12,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      minHeight: 48,
                      border: active
                        ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: active ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.12)' : 'var(--surface-2, #181d26)',
                      color: active ? LABS_ACCENT : 'var(--text, #f8fafc)',
                      fontWeight: active ? 800 : 600,
                      boxShadow: active ? 'none' : 'none',
                    }}
                  >
                    {m.name}
                  </button>
                );
              })}
            </div>
            {markerOptions.length > 30 && (
              <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 600 }}>
                + ещё {markerOptions.length - 30} маркеров
              </div>
            )}
          </div>

          {/* Period selector — TOP APK 44px */}
          {selectedMarker && chartData && (
            <div
              className="labs-filter-row"
              style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 2px 4px', scrollbarWidth: 'none' }}
            >
              {[7, 30, 90].map((d) => {
                const active = chartDays === d;
                return (
                  <button
                    key={d}
                    onClick={() => setChartDays(d as any)}
                    aria-pressed={active}
                    style={{
                      padding: '10px 16px',
                      borderRadius: 999,
                      fontSize: 12,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      minHeight: 48,
                      flexShrink: 0,
                      border: active
                        ? '1px solid transparent'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: active
                        ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))`
                        : 'var(--surface-2, #181d26)',
                      color: active ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                      fontWeight: 800,
                      boxShadow: active ? 'none' : 'none',
                    }}
                  >
                    {d} дн.
                  </button>
                );
              })}
            </div>
          )}

          {/* Chart */}
          {selectedMarker && chartData && chartData.values.length > 0 ? (
            <div style={GLASS}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                📈 {topMarkers.find((m) => m.code === selectedMarker)?.name || selectedMarker}
                <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginLeft: 6, fontWeight: 700 }}>
                  {chartData.unit}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, minHeight: 80, padding: '8px 0 4px' }}>
                {chartData.values.map((v, i) => {
                  const maxVal = Math.max(...chartData.values, chartData.uln || 0, chartData.lln || 0, 1);
                  const h = Math.max(3, (v / maxVal) * 72);
                  // Проход 142: вердикт берём у дневника, а не сравниваем обрезанное
                  // число с нормой — «undefined» значит «сторона не доказана».
                  const inRange = chartData.inRange[i];
                  const tone = inRange === true ? 'var(--accent, #00e68a)' : inRange === false ? '#ef4444' : '#94a3b8';
                  return (
                    <div
                      key={i}
                      data-range={inRange === true ? 'in' : inRange === false ? 'out' : 'unknown'}
                      style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}
                    >
                      <div
                        title={`${chartData.labels[i]}: ${labValueLabel(v, chartData.bounds[i])}${chartData.unit ? ' ' + chartData.unit : ''}`}
                        style={{
                          width: '100%',
                          borderRadius: '4px 4px 0 0',
                          height: h,
                          background: tone,
                          opacity: 0.85,
                          position: 'relative',
                        }}
                      >
                        <span
                          style={{
                            position: 'absolute',
                            top: -16,
                            left: '50%',
                            transform: 'translateX(-50%)',
                            fontSize: 10,
                            color: tone,
                            fontWeight: 800,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {labValueLabel(v, chartData.bounds[i])}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              {chartLabelTicks.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10,
                    color: 'var(--text, #f8fafc)',
                    fontWeight: 700,
                    marginTop: 2,
                  }}
                >
                  {chartLabelTicks.map((tick, i) => (
                    <span key={i}>{tick}</span>
                  ))}
                </div>
              )}
              {/* ULN/LLN references */}
              {(chartData.uln || chartData.lln) && (
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    marginTop: 6,
                    display: 'flex',
                    gap: 12,
                    fontWeight: 600,
                  }}
                >
                  {chartData.lln !== undefined && <span>▼ Низ: {chartData.lln}</span>}
                  {chartData.uln !== undefined && <span>▲ Верх: {chartData.uln}</span>}
                </div>
              )}
            </div>
          ) : selectedMarker ? (
            <div style={{ ...GLASS, textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📈</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                Нет данных за период
              </div>
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
                Смените период 7/30/90 или выберите другой маркер
              </div>
            </div>
          ) : (
            <div style={{ ...GLASS, textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🔬</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                Выберите маркер
              </div>
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
                Нажмите на маркер выше, чтобы увидеть график
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ ABNORMAL — TOP APK 64px с кромкой ═══ */}
      {mode === 'abnormal' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {abnormalMarkers.length === 0 ? (
            <div style={{ ...GLASS, textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 28, marginBottom: 6 }}>✅</div>
              <div style={{ fontSize: 14, color: 'var(--accent, #00e68a)', fontWeight: 800 }}>
                Нет аномальных маркеров
              </div>
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                Все показатели в пределах нормы
              </div>
            </div>
          ) : (
            abnormalMarkers.map((m, i) => {
              // Проход 142: сторону называет то же правило, что решало «в норме»
              // (в карточку попадают только доказанные отклонения) — «>400» при
              // верхней границе 400 низким не подписывается.
              const isHigh = boundProvesSide(m.bound, m.value, m.lln, m.uln) === 'high';
              const accent = isHigh ? '#ef4444' : '#f59e0b';
              return (
                <div
                  key={`${m.date}-${m.code}`}
                  style={{
                    padding: '12px 12px',
                    borderRadius: 14,
                    minHeight: 64,
                    background: isHigh ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.08)',
                    border: '1px solid ' + (isHigh ? 'rgba(239,68,68,0.30)' : 'rgba(245,158,11,0.30)'),
                    borderLeft: `3px solid ${accent}`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{m.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                        {m.date} · {timeAgo(m.date)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div
                        style={{
                          fontSize: 18,
                          fontWeight: 900,
                          color: isHigh ? '#ef4444' : '#f59e0b',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {labValueLabel(m.value, m.bound)}{' '}
                        <span style={{ fontSize: 10, fontWeight: 700 }}>{m.unit}</span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                        {m.lln !== undefined ? `норма: ${m.lln}` : ''}
                        {m.lln !== undefined && m.uln !== undefined ? '-' : ''}
                        {m.uln !== undefined ? `${m.uln}` : ''}
                        {m.refSource === 'lab_preset' ? ' (пресет)' : m.normSource === 'blank' ? ' (бланк)' : ''}
                      </div>
                      {m.rawUnit &&
                        m.rawValue !== undefined &&
                        m.rawUnit.trim().toLowerCase() !== m.unit.trim().toLowerCase() &&
                        Math.abs(m.rawValue - m.value) > 0.01 && (
                          <div style={{ fontSize: 9, color: '#93c5fd', marginTop: 1 }}>
                            бланк: {m.rawValue} {m.rawUnit}
                          </div>
                        )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ═══ TIMELINE — TOP APK 52px ═══ */}
      {mode === 'timeline' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {diary.length === 0 ? (
            <div style={{ ...GLASS, textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 28, marginBottom: 6 }}>📓</div>
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>Дневник пуст</div>
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                Импортируйте результаты анализов.
              </div>
            </div>
          ) : (
            [...diary]
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 30)
              .map((day) => (
                <div
                  key={day.date}
                  style={{
                    padding: '12px 12px',
                    borderRadius: 14,
                    minHeight: 64,
                    background: 'var(--surface-1, #12161d)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderLeft: `3px solid ${day.abnormalCount > 0 ? '#ef4444' : LABS_ACCENT}`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{day.date}</span>
                      <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginLeft: 8 }}>
                        {timeAgo(day.date)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                      <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
                        {ruCount(day.totalMarkers, RU_MARKERS)}
                      </span>
                      {day.abnormalCount > 0 && (
                        <span style={{ fontSize: 11, color: '#ef4444', fontWeight: 800 }}>⚠ {day.abnormalCount}</span>
                      )}
                      <button
                        onClick={() => handleDeleteEntry(day.date)}
                        aria-label={`Удалить ${day.date}`}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          fontSize: 12,
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          border: '1px solid rgba(239,68,68,0.25)',
                          background: 'rgba(239,68,68,0.10)',
                          color: '#ef4444',
                          minHeight: 48,
                          minWidth: 44,
                          fontWeight: 800,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  {/* Markers chips */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {day.markers.slice(0, 10).map((m) => {
                      const converted =
                        m.rawUnit &&
                        m.rawValue !== undefined &&
                        m.rawUnit.trim().toLowerCase() !== m.unit.trim().toLowerCase() &&
                        Math.abs(m.rawValue - m.value) > 0.01;
                      const srcTitle =
                        m.refSource === 'lab_preset'
                          ? 'пресет лаборатории'
                          : m.normSource === 'blank'
                            ? 'бланк'
                            : 'норма приложения';
                      const chipTitle = converted
                        ? `Норма: ${srcTitle}; на бланке: ${m.rawValue} ${m.rawUnit}`
                        : `Норма: ${srcTitle}`;
                      return (
                        <span
                          key={m.code}
                          title={chipTitle}
                          data-range={m.inRange === true ? 'in' : m.inRange === false ? 'out' : 'unknown'}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background:
                              m.inRange === false
                                ? 'rgba(239,68,68,0.10)'
                                : m.inRange === true
                                  ? 'rgba(0,230,138,0.08)'
                                  : 'rgba(148,163,184,0.12)',
                            color:
                              m.inRange === false
                                ? '#ef4444'
                                : m.inRange === true
                                  ? 'var(--accent, #00e68a)'
                                  : '#cbd5e1',
                            border:
                              '1px solid ' +
                              (m.inRange === false
                                ? 'rgba(239,68,68,0.20)'
                                : m.inRange === true
                                  ? 'rgba(0,230,138,0.18)'
                                  : 'rgba(148,163,184,0.24)'),
                          }}
                        >
                          {m.name} {labValueLabel(m.value, m.bound)}
                          {m.unit}
                        </span>
                      );
                    })}
                    {day.markers.length > 10 && (
                      <span
                        style={{ fontSize: 11, color: 'var(--text, #f8fafc)', padding: '6px 8px', fontWeight: 700 }}
                      >
                        +{day.markers.length - 10}
                      </span>
                    )}
                  </div>
                  {day.note && (
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--text, #f8fafc)',
                        marginTop: 6,
                        fontStyle: 'italic',
                        lineHeight: 1.5,
                      }}
                    >
                      {day.note}
                    </div>
                  )}
                </div>
              ))
          )}
        </div>
      )}

      {/* Локальный архив бланков (OCR-текст): поиск, фильтры, экспорт/импорт JSON. */}
      <LabArchivePanel />
    </div>
  );
};

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div
      style={{
        background: color + '10',
        border: `1px solid ${color}18`,
        borderRadius: 12,
        padding: '10px 6px',
        textAlign: 'center',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: -8,
          right: -8,
          width: 28,
          height: 28,
          borderRadius: '50%',
          background: color + '12',
        }}
      />
      <div style={{ fontSize: 18, fontWeight: 900, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 800, letterSpacing: 0.4, marginTop: 3 }}>
        {label}
      </div>
    </div>
  );
}
