/**
 * ActivityHeatmap.tsx — «🔥 Тепловая карта (12 нед)»: объём по дням за последние
 * 84 дня (12 недель), как в «Истории» дневника. Данные — только из реальных
 * тренировок; пустые дни без выдуманных значений. Тоннаж в подсказках —
 * в единицах профиля (кг / lb). Используется в полном отчёте
 * (WorkoutSummaryReport) и может переиспользоваться другими экранами дневника.
 */
import React from 'react';
import type { WorkoutLog } from '../../../core/types';
import { formatWeight, getProfileUnits, type ProfileUnits } from '../../../core/profile-units';
import { localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../../core/local-date';

export interface ActivityHeatmapCell {
  date: string;
  vol: number;
  pad: boolean;
}

export interface ActivityHeatmapData {
  weeks: ActivityHeatmapCell[][];
  maxVol: number;
  monthLabels: { week: number; label: string }[];
}

const MONTHS_SHORT_RU = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

function dayVolume(w: WorkoutLog): number {
  const exercises = Array.isArray((w as { exercises?: unknown }).exercises)
    ? ((w as { exercises?: Array<{ totalVolume?: unknown }> }).exercises as Array<{ totalVolume?: unknown }>)
    : [];
  return exercises.reduce((sum, e) => {
    const v = Number(e?.totalVolume);
    return sum + (Number.isFinite(v) ? v : 0);
  }, 0);
}

/**
 * 84 дня (12 недель) по локальному календарю, выровнено на понедельник.
 * Ячейки-пады (`pad: true`) — выравнивание колонок и хвост после сегодня;
 * они не считаются в `maxVol`.
 */
export function buildActivityHeatmap(workouts: WorkoutLog[], todayIso?: string, days = 84): ActivityHeatmapData {
  const safeDays = Math.max(7, Math.min(365, Math.round(Number(days) || 84)));
  const today = todayIso && parseLocalIsoDate(todayIso) ? todayIso : localIsoDate();
  const byDay: Record<string, number> = {};
  for (const w of Array.isArray(workouts) ? workouts : []) {
    if (!w || typeof w !== 'object') continue;
    const date = String((w as { date?: unknown }).date ?? '').slice(0, 10);
    if (!parseLocalIsoDate(date)) continue;
    byDay[date] = (byDay[date] || 0) + dayVolume(w);
  }
  const startIso = shiftIsoDate(today, -(safeDays - 1));
  const startDate = parseLocalIsoDate(startIso);
  const leadPad = startDate ? (startDate.getDay() + 6) % 7 : 0;
  const cells: ActivityHeatmapCell[] = [];
  for (let i = 0; i < leadPad; i += 1) cells.push({ date: '', vol: -1, pad: true });
  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const iso = shiftIsoDate(today, -i);
    cells.push({ date: iso, vol: byDay[iso] || 0, pad: false });
  }
  while (cells.length % 7 !== 0) cells.push({ date: '', vol: -1, pad: true });
  const allWeeks: ActivityHeatmapCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) allWeeks.push(cells.slice(i, i + 7));
  const weekCount = Math.max(1, Math.ceil(safeDays / 7));
  const weeks = allWeeks.slice(-weekCount);
  const maxVol = Math.max(1, ...weeks.flat().map((c) => (c.pad ? 0 : c.vol)));
  const monthLabels: { week: number; label: string }[] = [];
  let lastMonth = -1;
  weeks.forEach((wk, wi) => {
    const first = wk.find((c) => !c.pad);
    if (!first) return;
    const d = parseLocalIsoDate(first.date);
    if (!d) return;
    const m = d.getMonth();
    if (m !== lastMonth) {
      monthLabels.push({ week: wi, label: MONTHS_SHORT_RU[m] || '' });
      lastMonth = m;
    }
  });
  return { weeks, maxVol, monthLabels };
}

function heatColor(c: ActivityHeatmapCell, maxVol: number): string {
  if (c.pad) return 'transparent';
  const v = c.vol;
  if (!(v > 0)) return 'rgba(255,255,255,0.04)';
  const t = v / maxVol;
  if (t < 0.25) return 'rgba(0,230,138,0.2)';
  if (t < 0.5) return 'rgba(0,230,138,0.4)';
  if (t < 0.75) return 'rgba(0,230,138,0.65)';
  return 'rgba(0,230,138,0.9)';
}

export const ActivityHeatmap: React.FC<{
  workouts: WorkoutLog[];
  units?: ProfileUnits;
  title?: string;
  testId?: string;
  style?: React.CSSProperties;
}> = ({ workouts, units: unitsProp, title = '🔥 Тепловая карта (12 нед)', testId = 'activity-heatmap', style }) => {
  const units = unitsProp ?? getProfileUnits();
  const { weeks, maxVol, monthLabels } = React.useMemo(() => buildActivityHeatmap(workouts), [workouts]);
  return (
    <div
      className="th-heatmap"
      data-testid={testId}
      style={{
        marginBottom: 8,
        padding: 10,
        borderRadius: 10,
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.05)',
        ...style,
      }}
    >
      <div style={{ fontSize: 10, color: '#fff', fontWeight: 700, marginBottom: 6 }}>{title}</div>
      <div style={{ display: 'flex', gap: 3, marginBottom: 2 }}>
        {weeks.map((_, wi) => {
          const ml = monthLabels.find((m) => m.week === wi);
          return (
            <div
              key={wi}
              style={{
                flex: 1,
                fontSize: 9,
                color: ml ? '#fff' : 'transparent',
                fontWeight: ml ? 600 : 400,
                textAlign: 'center',
              }}
            >
              {ml?.label || ''}
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 3 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginRight: 2 }}>
          {['Пн', '', 'Ср', '', 'Пт', '', 'Вс'].map((d, i) => (
            <div key={i} style={{ fontSize: 9, color: '#fff', height: 12, display: 'flex', alignItems: 'center' }}>
              {d}
            </div>
          ))}
        </div>
        {weeks.map((wk, wi) => (
          <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
            {wk.map((c, di) => {
              const label = c.pad ? undefined : `${c.date}: ${c.vol > 0 ? formatWeight(c.vol, units) : 'отдых'}`;
              return (
                <div
                  key={di}
                  role={c.pad ? undefined : 'img'}
                  aria-label={label}
                  title={label}
                  style={{
                    height: 12,
                    borderRadius: 2,
                    background: heatColor(c, maxVol),
                    transition: 'background 0.2s',
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          justifyContent: 'flex-end',
          marginTop: 6,
          fontSize: 8,
          color: '#fff',
        }}
      >
        <span>меньше</span>
        {[0.1, 0.3, 0.5, 0.8].map((t, i) => (
          <div
            key={i}
            style={{
              width: 10,
              height: 10,
              borderRadius: 2,
              background: heatColor({ date: '', vol: maxVol * t, pad: false }, maxVol),
            }}
          />
        ))}
        <span>больше</span>
      </div>
    </div>
  );
};

export default ActivityHeatmap;
