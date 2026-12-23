import React, { useMemo } from 'react';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { fiberTargetG } from '../../../core/fiber-target';

interface Props {
  diaryData: Record<string, any>;
  selectedDate: string;
  targets?: { kcal: number; protein: number; fats: number; carbs: number };
}

const cardStyle: React.CSSProperties = { padding: 10, borderRadius: 14, background: 'var(--surface-1, #12161d)', border: '1px solid rgba(255,255,255,0.06)' };

function readWaterByDate(): Map<string, number> {
  const map = new Map<string, number>();
  try {
    const raw = JSON.parse(localStorage.getItem('he_water_log') || '[]');
    if (Array.isArray(raw)) {
      for (const row of raw) {
        if (!row || typeof row !== 'object') continue;
        const d = typeof row.date === 'string' ? row.date : '';
        const ml = Number(row.amountMl);
        if (d && Number.isFinite(ml) && ml > 0) map.set(d, (map.get(d) || 0) + ml);
      }
    } else if (raw && typeof raw === 'object') {
      for (const [d, val] of Object.entries(raw as Record<string, unknown>)) {
        const ml = Number(val);
        if (d && Number.isFinite(ml) && ml > 0) map.set(d, ml);
      }
    }
  } catch {}
  return map;
}

function getWeekRange(dateStr: string): string[] {
  const d = parseLocalIsoDate(dateStr) ?? new Date();
  const day = d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  const result: string[] = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    result.push(localIsoDate(date));
  }
  return result;
}

function getWeekTotals(
  diaryData: Record<string, any>,
  week: string[],
  tg: { kcal: number; protein: number },
  waterMap: Map<string, number>,
) {
  let kcal = 0;
  let p = 0;
  let f = 0;
  let c = 0;
  let fiber = 0;
  let days = 0;
  let waterSum = 0;
  let waterDays = 0;
  let kcalInTargetDays = 0;
  let proteinOkDays = 0;

  week.forEach((date) => {
    const wMl = waterMap.get(date) || 0;
    if (wMl > 0) {
      waterSum += wMl;
      waterDays++;
    }
    const day = diaryData[date];
    if (!day?.meals) return;
    let dayHas = false;
    let dKcal = 0;
    let dP = 0;
    Object.values(day.meals).forEach((items: any) => {
      (items || []).forEach((item: any) => {
        const itemKcal = Number(item.kcal) || 0;
        const itemP = Number(item.p) || 0;
        const itemF = Number(item.f) || 0;
        const itemC = Number(item.c) || 0;
        const qty = Number(item.qty ?? item.amount);
        const grams = Number.isFinite(qty) && qty > 0 ? qty : 100;
        const mFib = Number(item?.micros?.fiber_g);
        const topFib = Number(item?.fiber);
        const itemFib =
          Number.isFinite(mFib) && mFib > 0
            ? mFib
            : Number.isFinite(topFib) && topFib > 0
              ? (topFib * grams) / 100
              : 0;
        kcal += itemKcal;
        p += itemP;
        f += itemF;
        c += itemC;
        fiber += itemFib;
        dKcal += itemKcal;
        dP += itemP;
        dayHas = true;
      });
    });
    if (dayHas) {
      days++;
      if (tg.kcal > 0 && dKcal >= tg.kcal * 0.85 && dKcal <= tg.kcal * 1.15) kcalInTargetDays++;
      if (tg.protein > 0 && dP >= tg.protein * 0.85) proteinOkDays++;
    }
  });
  return {
    kcal: Math.round(kcal),
    p: Math.round(p),
    f: Math.round(f),
    c: Math.round(c),
    fiber: Math.round(fiber * 10) / 10,
    days,
    waterMl: waterDays > 0 ? Math.round(waterSum / waterDays) : 0,
    waterDays,
    kcalInTargetDays,
    proteinOkDays,
  };
}

function getDayAvg(
  diaryData: Record<string, any>,
  week: string[],
  tg: { kcal: number; protein: number },
  waterMap: Map<string, number>,
) {
  const totals = getWeekTotals(diaryData, week, tg, waterMap);
  const d = totals.days || 1;
  return {
    kcal: Math.round(totals.kcal / d),
    p: Math.round((totals.p / d) * 10) / 10,
    f: Math.round((totals.f / d) * 10) / 10,
    c: Math.round((totals.c / d) * 10) / 10,
    fiber: Math.round((totals.fiber / d) * 10) / 10,
    waterMl: totals.waterMl,
    days: totals.days,
    kcalInTargetDays: totals.kcalInTargetDays,
    proteinOkDays: totals.proteinOkDays,
  };
}

export const NutritionWeeklyComparison: React.FC<Props> = ({ diaryData, selectedDate, targets }) => {
  const comparison = useMemo(() => {
    const currentWeek = getWeekRange(selectedDate);
    const prevStart = parseLocalIsoDate(currentWeek[0]) ?? new Date();
    prevStart.setDate(prevStart.getDate() - 7);
    const prevWeekDates: string[] = [];
    for (let i = 0; i < 7; i++) {
      const date = new Date(prevStart);
      date.setDate(prevStart.getDate() + i);
      prevWeekDates.push(localIsoDate(date));
    }

    const tg = targets || { kcal: 2500, protein: 160, fats: 70, carbs: 300 };
    const waterMap = readWaterByDate();
    const curAvg = getDayAvg(diaryData, currentWeek, tg, waterMap);
    const prevAvg = getDayAvg(diaryData, prevWeekDates, tg, waterMap);

    return { current: curAvg, previous: prevAvg, currentWeek, prevWeekDates, targets: tg };
  }, [diaryData, selectedDate, targets]);

  const { current, previous, targets: tg } = comparison;

  if (current.days === 0 && previous.days === 0) {
    return (
      <div className="nut-weekcomp" style={{ ...cardStyle, textAlign: 'center', padding: 16 }}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', marginBottom: 4 }}>📊 Сравнение недель</div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Недостаточно данных — заполняйте дневник</div>
      </div>
    );
  }

  const fibGoal = fiberTargetG(tg.kcal);
  const metrics: { label: string; key: string; unit: string; color: string; target: number; higherBetter?: boolean }[] = [
    { label: 'Ккал/день', key: 'kcal', unit: '', color: '#22c55e', target: tg.kcal },
    { label: 'Белок', key: 'p', unit: 'г', color: '#3b82f6', target: tg.protein, higherBetter: true },
    { label: 'Жиры', key: 'f', unit: 'г', color: '#f59e0b', target: tg.fats },
    { label: 'Углеводы', key: 'c', unit: 'г', color: '#f97316', target: tg.carbs },
    { label: 'Клетчатка', key: 'fiber', unit: 'г', color: '#10b981', target: fibGoal, higherBetter: true },
    { label: 'Вода', key: 'waterMl', unit: 'мл', color: '#38bdf8', target: 2500, higherBetter: true },
  ];

  return (
    <div className="nut-weekcomp" style={cardStyle}>
      <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>📊 Сравнение: эта неделя vs прошлая</div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
        {metrics.map(m => {
          const curVal = (current as any)[m.key] || 0;
          const prevVal = (previous as any)[m.key] || 0;
          const delta = prevVal > 0 ? Math.round((curVal - prevVal) / prevVal * 100) : 0;
          const deltaColor =
            m.higherBetter
              ? delta > 0
                ? '#22c55e'
                : delta < -10
                  ? '#f59e0b'
                  : 'rgba(255,255,255,0.55)'
              : Math.abs(curVal - m.target) < Math.abs(prevVal - m.target)
                ? '#22c55e'
                : Math.abs(curVal - m.target) > Math.abs(prevVal - m.target)
                  ? '#f59e0b'
                  : 'rgba(255,255,255,0.55)';

          return (
            <div key={m.key} style={{ padding: 8, borderRadius: 8, background: 'rgba(32,32,35,0.6)', border: '1px solid rgba(255,255,255,0.04)' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', marginBottom: 2 }}>{m.label}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <span style={{ fontSize: 16, fontWeight: 800, color: m.color }}>
                  {curVal}{m.unit}
                </span>
                {prevVal > 0 && (
                  <span style={{
                    fontSize: 10, fontWeight: 600,
                    color: deltaColor,
                  }}>
                    {delta > 0 ? '↑' : delta < 0 ? '↓' : '→'}{Math.abs(delta)}%
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                <div style={{ flex: 1, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${Math.min(100, curVal / Math.max(m.target, 1) * 100)}%`, borderRadius: 2, background: m.color, minWidth: 1, transition: 'width 0.4s' }} />
                </div>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', minWidth: 26, textAlign: 'right' }}>
                  {Math.round(curVal / Math.max(m.target, 1) * 100)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div
        className="nut-weekcomp-adherence"
        style={{
          fontSize: 10,
          color: '#00e68a',
          fontWeight: 600,
          padding: '6px 8px',
          borderRadius: 8,
          background: 'rgba(0,230,138,0.07)',
          border: '1px solid rgba(0,230,138,0.16)',
          marginBottom: 6,
        }}
      >
        В цели (±15% ккал): {current.kcalInTargetDays}/{current.days} дн (прошл. {previous.kcalInTargetDays}/{previous.days}) · Белок ≥85%: {current.proteinOkDays}/{current.days}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'rgba(255,255,255,0.6)', padding: '6px 0', borderTop: '1px solid rgba(255,255,255,0.04)' }}>
        <span>Эта нед: {current.days}/7 дн ({currentWeekLabel(comparison.currentWeek[0])})</span>
        <span>Прошлая: {previous.days}/7 дн ({currentWeekLabel(comparison.prevWeekDates[0])})</span>
      </div>

      {current.days < 3 && (
        <div style={{ fontSize: 10, color: '#f59e0b', marginTop: 4, padding: '6px 8px', borderRadius: 6, background: 'rgba(245,158,11,0.08)' }}>
          ⚠️ Мало данных за текущую неделю ({current.days}/7 дней). Продолжайте заполнять дневник.
        </div>
      )}
    </div>
  );
};

function currentWeekLabel(startDate: string): string {
  const d = parseLocalIsoDate(startDate) ?? new Date();
  const end = new Date(d);
  end.setDate(end.getDate() + 6);
  const format = (dt: Date) => `${dt.getDate()}.${dt.getMonth() + 1}`;
  return `${format(d)}-${format(end)}`;
}
