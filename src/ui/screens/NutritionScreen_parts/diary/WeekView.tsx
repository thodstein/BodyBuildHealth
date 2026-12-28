import React, { useMemo } from 'react';
import { formatDate, parseDateOnly } from '../../../../core/utils/date-utils';
import { buildPeriodGoal } from '../period-targets';

interface WeekViewProps {
  diaryData: Record<string, any>;
  targets: { kcal: number; protein: number; fats: number; carbs: number };
  /** Цель конкретной даты (день плана: тренировка/отдых/рефид) — иначе берётся `targets`. */
  resolveTargets?: (date: string) => { kcal: number; protein: number; fats: number; carbs: number } | null;
  selectedDate: string;
  onSelectDate?: (date: string) => void;
  /**
   * FIX button-audit: сдвиг недели без переключения вкладки. Родительский
   * onSelectDate уводит на «День», поэтому «‹ Пред / След › / Сегодня» должны
   * идти сюда; если проп не передан — fallback на onSelectDate (старое поведение).
   */
  onShiftWeek?: (d: Date) => void;
}

export const WeekView: React.FC<WeekViewProps> = ({
  diaryData,
  targets,
  resolveTargets,
  selectedDate,
  onSelectDate,
  onShiftWeek,
}) => {
  const weekStart = useMemo(() => {
    const d = parseDateOnly(selectedDate);
    const day = d.getDay();
    d.setDate(d.getDate() - day + (day === 0 ? -6 : 1));
    return d;
  }, [selectedDate]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      return formatDate(d);
    });
  }, [weekStart]);

  const daysData = useMemo(() => {
    return weekDays.map((date) => {
      const day = diaryData[date];
      if (!day?.meals) return { date, kcal: 0, p: 0, f: 0, c: 0, meals: 0, items: 0 };
      const items = Object.values(day.meals).filter(Array.isArray).flat();
      const kcal = items.reduce((s: number, i: any) => s + (i.kcal || 0), 0);
      const p = items.reduce((s: number, i: any) => s + (i.p || 0), 0);
      const f = items.reduce((s: number, i: any) => s + (i.f || 0), 0);
      const c = items.reduce((s: number, i: any) => s + (i.c || 0), 0);
      return { date, kcal, p, f, c, meals: Object.keys(day.meals).length, items: items.length };
    });
  }, [diaryData, weekDays]);

  /** Цель каждого из 7 дней недели (день плана/профиль), а не одна цифра на все. */
  const dayTargets = useMemo(
    () => weekDays.map((date) => resolveTargets?.(date) ?? targets),
    [weekDays, resolveTargets, targets],
  );

  const weeklyTotals = useMemo(() => {
    return daysData.reduce(
      (acc, d) => ({
        kcal: acc.kcal + d.kcal,
        p: acc.p + d.p,
        f: acc.f + d.f,
        c: acc.c + d.c,
        meals: acc.meals + d.meals,
        days: acc.days + (d.items > 0 ? 1 : 0),
      }),
      { kcal: 0, p: 0, f: 0, c: 0, meals: 0, days: 0 },
    );
  }, [daysData]);

  /** Средняя дневная цель недели: по дням с записями (или по всем 7, если записей нет). */
  const weekTargets = useMemo(() => {
    const loggedTargets = daysData.map((d, i) => (d.items > 0 ? dayTargets[i] : null)).filter(Boolean) as Array<{
      kcal: number;
      protein: number;
      fats: number;
      carbs: number;
    }>;
    const list = loggedTargets.length > 0 ? loggedTargets : dayTargets;
    const n = Math.max(1, list.length);
    return {
      kcal: Math.round(list.reduce((s, t) => s + t.kcal, 0) / n),
      protein: Math.round(list.reduce((s, t) => s + t.protein, 0) / n),
      fats: Math.round(list.reduce((s, t) => s + t.fats, 0) / n),
      carbs: Math.round(list.reduce((s, t) => s + t.carbs, 0) / n),
    };
  }, [daysData, dayTargets]);

  const avgKcal = weeklyTotals.days > 0 ? Math.round(weeklyTotals.kcal / weeklyTotals.days) : 0;
  const avgP = weeklyTotals.days > 0 ? Math.round((weeklyTotals.p / weeklyTotals.days) * 10) / 10 : 0;
  const avgF = weeklyTotals.days > 0 ? Math.round((weeklyTotals.f / weeklyTotals.days) * 10) / 10 : 0;
  const avgC = weeklyTotals.days > 0 ? Math.round((weeklyTotals.c / weeklyTotals.days) * 10) / 10 : 0;
  // Норма за неделю — сумма целей дней с записями (у рефида/отдыха свои цели, не средняя × N).
  const loggedDayGoals = daysData.map((d, i) => (d.items > 0 ? dayTargets[i] : null)).filter(Boolean) as Array<{
    kcal: number;
    protein: number;
    fats: number;
    carbs: number;
  }>;
  const periodGoal = buildPeriodGoal(
    { kcal: weeklyTotals.kcal, protein: weeklyTotals.p, fats: weeklyTotals.f, carbs: weeklyTotals.c },
    weekTargets,
    weeklyTotals.days,
    7,
    loggedDayGoals,
    dayTargets,
  );

  const today = formatDate(new Date());
  // FIX button-audit: «Пред/След/Сегодня» звали onSelectDate, а родитель на
  // него переключает вкладку на «День» — неделя визуально не сдвигалась.
  // С onShiftWeek двигаем неделю, не меняя вкладку; без него — прежний fallback.
  const shiftToDate = (d: Date) => {
    if (onShiftWeek) onShiftWeek(d);
    else onSelectDate?.(formatDate(d));
  };
  const shiftWeek = (dir: number) => {
    const d = parseDateOnly(selectedDate);
    d.setDate(d.getDate() + dir * 7);
    shiftToDate(d);
  };
  const isThisWeek = weekDays.includes(today);
  const weekRangeLabel = (() => {
    try {
      const a = parseDateOnly(weekDays[0]);
      const b = parseDateOnly(weekDays[6]);
      const sameMonth = a.getMonth() === b.getMonth();
      const fmt = (d: Date) =>
        d.toLocaleDateString('ru-RU', { day: 'numeric', month: sameMonth ? undefined : 'short' });
      return `${fmt(a)} — ${fmt(b)} ${b.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}`;
    } catch {
      return '';
    }
  })();

  return (
    <div className="nut-weekview nd-weekview" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Weekly summary — enhanced */}
      <div
        className="nd-weeksum"
        style={{
          padding: 16,
          borderRadius: 18,
          background: 'var(--surface-1, #12161d)',
          border: '1px solid rgba(255,255,255,0.06)',
          boxShadow: '0 6px 24px rgba(0,0,0,0.18)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
              boxShadow: '0 2px 8px rgba(0,230,138,0.25)',
            }}
          >
            📊
          </span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: -0.2 }}>Итоги недели</div>
            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>
              {weekRangeLabel} • {weeklyTotals.days}/7 дн заполнено
            </div>
          </div>
          <span
            style={{
              marginLeft: 'auto',
              fontSize: 9,
              fontWeight: 700,
              padding: '4px 8px',
              borderRadius: 999,
              background: 'rgba(0,230,138,0.10)',
              color: '#00e68a',
              border: '1px solid rgba(0,230,138,0.18)',
            }}
          >
            {weeklyTotals.days ? `${Math.round((weeklyTotals.days / 7) * 100)}%` : '0%'}
          </span>
        </div>
        <div className="nd-weeknav" style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
          <button
            onClick={() => shiftWeek(-1)}
            aria-label="Пред. неделя"
            className="nd-week-nav"
            style={{
              flex: 1,
              height: 44,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            ‹ <span style={{ fontSize: 10, fontWeight: 600 }}>Пред</span>
          </button>
          <button
            onClick={() => shiftToDate(parseDateOnly(today))}
            aria-label="Эта неделя"
            className="nd-week-nav"
            disabled={isThisWeek}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 12,
              cursor: isThisWeek ? 'default' : 'pointer',
              fontSize: 10,
              fontWeight: 800,
              border: isThisWeek ? '1.5px solid #00e68a' : '1px solid rgba(0,230,138,0.18)',
              background: isThisWeek
                ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                : 'rgba(0,230,138,0.08)',
              color: isThisWeek ? '#000' : '#00e68a',
              opacity: isThisWeek ? 1 : 0.9,
            }}
          >
            Сегодня
          </button>
          <button
            onClick={() => shiftWeek(1)}
            aria-label="След. неделя"
            className="nd-week-nav"
            style={{
              flex: 1,
              height: 44,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 10, fontWeight: 600 }}>След</span> ›
          </button>
        </div>
        <div className="nd-weekstats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          {[
            { l: 'Ккал/день', v: avgKcal, t: weekTargets.kcal, c: '#00e68a', bg: 'rgba(0,230,138,0.08)', icon: '🔥' },
            {
              l: 'Белки/день',
              v: avgP,
              t: weekTargets.protein,
              c: '#3b82f6',
              bg: 'rgba(59,130,246,0.08)',
              u: 'г',
              icon: '🥩',
            },
            {
              l: 'Жиры/день',
              v: avgF,
              t: weekTargets.fats,
              c: '#f59e0b',
              bg: 'rgba(245,158,11,0.08)',
              u: 'г',
              icon: '🧈',
            },
            {
              l: 'Угл./день',
              v: avgC,
              t: weekTargets.carbs,
              c: '#a78bfa',
              bg: 'rgba(167,139,250,0.08)',
              u: 'г',
              icon: '🍞',
            },
          ].map((m) => {
            // Перебор цели не маскируем: раньше `Math.min(100, …)` делал 125 % «зелёными 100 %».
            const rawPct = m.t > 0 ? Math.round(((m.v || 0) / m.t) * 100) : 0;
            const pct = Math.min(100, rawPct); // только для ширины полосы
            const isOver = rawPct > 115;
            const isLow = rawPct < 70;
            const isGood = rawPct >= 85 && rawPct <= 115;
            return (
              <div
                key={m.l}
                className="nd-weekstat"
                style={{
                  textAlign: 'center',
                  padding: '12px 6px',
                  borderRadius: 14,
                  background: m.bg,
                  border: `1px solid ${isOver ? 'rgba(239,68,68,0.35)' : isGood ? m.c + '30' : isLow ? 'rgba(245,158,11,0.20)' : 'rgba(255,255,255,0.06)'}`,
                  boxShadow: isGood ? `0 4px 12px ${m.c}15` : '0 2px 8px rgba(0,0,0,0.08)',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: -10,
                    right: -10,
                    width: 36,
                    height: 36,
                    background: `radial-gradient(circle, ${m.c}12 0%, transparent 70%)`,
                    borderRadius: '50%',
                  }}
                />
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', fontWeight: 600, letterSpacing: 0.3 }}>
                  {m.icon} {m.l}
                </div>
                <div
                  style={{
                    fontSize: 17,
                    fontWeight: 900,
                    color: m.c,
                    lineHeight: 1,
                    marginTop: 4,
                    letterSpacing: -0.5,
                  }}
                >
                  {m.v}
                  {m.u || ''}
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: isOver ? '#ef4444' : isGood ? m.c : isLow ? '#f59e0b' : 'rgba(255,255,255,0.4)',
                    fontWeight: 700,
                    marginTop: 2,
                  }}
                >
                  {rawPct}% от цели
                </div>
                <div
                  style={{
                    height: 4,
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.07)',
                    marginTop: 6,
                    overflow: 'hidden',
                    padding: 1,
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, pct)}%`,
                      background: isOver ? '#ef4444' : isGood ? m.c : isLow ? '#f59e0b' : 'rgba(255,255,255,0.25)',
                      borderRadius: 999,
                      transition: 'width 0.5s cubic-bezier(0.22,1,0.36,1)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 12,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--surface-1, #12161d)',
            border: '1px solid rgba(255,255,255,0.04)',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 6, height: 6, borderRadius: 4, background: '#00e68a' }} />
            {weeklyTotals.days}/7 дней
          </span>
          <span style={{ width: 1, height: 12, background: 'rgba(255,255,255,0.06)' }} />
          <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.6)' }}>🍽 {weeklyTotals.meals} приёмов</span>
          <span style={{ marginLeft: 'auto', fontSize: 11, color: '#00e68a', fontWeight: 800 }}>
            ∑ {Math.round(weeklyTotals.kcal)} ккал
          </span>
          <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>• ср {avgKcal}</span>
        </div>
        {/* «Сколько должно быть»: сумма vs норма за N дней с записями */}
        <div
          className="nd-weekgoal"
          style={{
            marginTop: 8,
            padding: '8px 12px',
            borderRadius: 12,
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.05)',
            fontSize: 9,
            color: 'rgba(255,255,255,0.7)',
            lineHeight: 1.5,
          }}
        >
          Норма за {periodGoal.daysWithRecords} дн. ={' '}
          {periodGoal.daysWithRecords > 0
            ? `сумма целей этих дней (ср. ${Math.round(weekTargets.kcal)} ккал/дн)`
            : `${Math.round(weekTargets.kcal)} × 0`}{' '}
          = {periodGoal.goalPerLoggedDays.kcal} ккал · набрано {Math.round(periodGoal.total.kcal)} (
          {periodGoal.pctOfPeriod.kcal}%)
          {!periodGoal.enoughData && (
            <div style={{ marginTop: 4, color: '#f59e0b' }}>
              ⚠ Мало данных для вывода: {periodGoal.daysWithRecords} из 7 дн. с записями (нужно от 3).
            </div>
          )}
        </div>
        {weeklyTotals.days === 0 && (
          <div
            className="nd-weekempty"
            style={{
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(0,230,138,0.05)',
              border: '1px dashed rgba(0,230,138,0.18)',
              fontSize: 11,
              color: 'rgba(255,255,255,0.55)',
              textAlign: 'center',
              lineHeight: 1.5,
            }}
          >
            📭 Неделя пуста — записывай приёмы во вкладке ➕, итоги соберутся сами
          </div>
        )}
      </div>

      {/* Weekly Calorie Banking & Protein Adherence */}
      {(() => {
        const weeklyTargetKcal = Math.round(dayTargets.reduce((s, t) => s + (t.kcal || 0), 0));
        const remainingBankKcal = Math.round(weeklyTargetKcal - weeklyTotals.kcal);
        const unfilledDays = Math.max(0, 7 - weeklyTotals.days);
        const perRemainingDayKcal = unfilledDays > 0 ? Math.round(remainingBankKcal / unfilledDays) : remainingBankKcal;
        const proteinAdherenceDays = daysData.filter((d, i) => {
          const t = dayTargets[i] || targets;
          return d.items > 0 && t.protein > 0 && d.p >= t.protein * 0.85;
        }).length;
        const kcalInRangeDays = daysData.filter((d, i) => {
          const t = dayTargets[i] || targets;
          return d.items > 0 && t.kcal > 0 && Math.abs(d.kcal - t.kcal) <= t.kcal * 0.15;
        }).length;
        let weekWaterAvgMl = 0;
        let waterLoggedDays = 0;
        try {
          const raw = JSON.parse(localStorage.getItem('he_water_log') || '[]');
          if (Array.isArray(raw)) {
            const matched = raw.filter((r: any) => weekDays.includes(String(r?.date || '')) && Number(r?.amountMl) > 0);
            waterLoggedDays = matched.length;
            if (waterLoggedDays > 0) {
              const totalWater = matched.reduce((s: number, r: any) => s + Number(r.amountMl || 0), 0);
              weekWaterAvgMl = Math.round(totalWater / waterLoggedDays);
            }
          }
        } catch {
          /* ignore */
        }
        const overBank = remainingBankKcal < 0;
        return (
          <div
            className="nd-week-banking"
            style={{
              padding: 14,
              borderRadius: 18,
              background: 'linear-gradient(135deg, rgba(16,185,129,0.08), rgba(24,24,27,0.95))',
              border: `1px solid ${overBank ? 'rgba(239,68,68,0.25)' : 'rgba(0,230,138,0.18)'}`,
              boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>🏦 Недельный бюджет</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: overBank ? 'rgba(239,68,68,0.14)' : 'rgba(0,230,138,0.14)',
                  color: overBank ? '#f87171' : '#00e68a',
                }}
              >
                {overBank ? `Перебор ${Math.abs(remainingBankKcal)} ккал` : `Запас ${remainingBankKcal} ккал`}
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', marginBottom: 10, lineHeight: 1.45 }}>
              {weeklyTargetKcal > 0 ? (
                unfilledDays > 0 ? (
                  <>
                    Факт <strong style={{ color: '#fff' }}>{Math.round(weeklyTotals.kcal)}</strong> из{' '}
                    <strong style={{ color: '#fff' }}>{weeklyTargetKcal}</strong> ккал · на оставшиеся {unfilledDays}{' '}
                    дн. по{' '}
                    <strong style={{ color: overBank ? '#f87171' : '#00e68a' }}>
                      {Math.max(0, perRemainingDayKcal)} ккал/день
                    </strong>
                  </>
                ) : (
                  <>
                    Итог за 7 дн.: <strong style={{ color: '#fff' }}>{Math.round(weeklyTotals.kcal)}</strong> из{' '}
                    <strong style={{ color: '#fff' }}>{weeklyTargetKcal}</strong> ккал
                  </>
                )
              ) : (
                'Задайте целевую калорийность для расчёта недельного бюджета'
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 12,
                  background: 'rgba(59,130,246,0.08)',
                  border: '1px solid rgba(59,130,246,0.18)',
                }}
              >
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Белок ≥85%</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#60a5fa' }}>
                  {proteinAdherenceDays}/{weeklyTotals.days || 0} дн
                </div>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 12,
                  background: 'rgba(0,230,138,0.08)',
                  border: '1px solid rgba(0,230,138,0.18)',
                }}
              >
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Ккал ±15%</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#00e68a' }}>
                  {kcalInRangeDays}/{weeklyTotals.days || 0} дн
                </div>
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 12,
                  background: 'rgba(56,189,248,0.08)',
                  border: '1px solid rgba(56,189,248,0.18)',
                }}
              >
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Вода средн.</div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#38bdf8' }}>
                  {waterLoggedDays > 0 ? `${weekWaterAvgMl} мл` : '—'}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Day-by-day breakdown — enhanced */}
      <div
        style={{
          padding: 14,
          borderRadius: 18,
          background: 'var(--surface-1, #12161d)',
          border: '1px solid rgba(255,255,255,0.06)',
          boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 8,
              background: 'var(--accent-purple, #a78bfa)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 12,
            }}
          >
            📅
          </span>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: -0.2 }}>По дням</div>
          <span
            style={{
              fontSize: 9,
              color: 'rgba(255,255,255,0.35)',
              fontWeight: 500,
              marginLeft: 6,
              padding: '3px 7px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            тап → открыть
          </span>
          <span style={{ marginLeft: 'auto', fontSize: 9, color: 'rgba(255,255,255,0.4)' }}>
            {weeklyTotals.days}/7 дн
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {daysData.map((d, di) => {
            const isToday = d.date === today;
            const isEmpty = d.meals === 0;
            const rowTarget = dayTargets[di] || targets;
            // rawPct — фактический процент без обрезки: иначе 3000 ккал при цели 2400
            // давали pct=100 и «перебор» (>105%) не срабатывал никогда.
            const rawPct = rowTarget.kcal > 0 ? Math.round((d.kcal / rowTarget.kcal) * 100) : 0;
            const pct = Math.min(100, rawPct);
            const isOver = rawPct > 105;
            const isGood = rawPct >= 85 && rawPct <= 105;
            const isSelected = d.date === selectedDate;
            return (
              <div
                key={d.date}
                onClick={() => onSelectDate?.(d.date)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onSelectDate?.(d.date);
                }}
                data-selected={isSelected}
                data-today={isToday}
                className="nd-dayrow"
                aria-pressed={isSelected}
                style={{
                  padding: '12px',
                  borderRadius: 14,
                  cursor: onSelectDate ? 'pointer' : 'default',
                  background: isSelected
                    ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                    : isToday
                      ? 'linear-gradient(135deg, rgba(0,230,138,0.08), rgba(0,230,138,0.02))'
                      : isEmpty
                        ? 'rgba(255,255,255,0.015)'
                        : 'rgba(255,255,255,0.02)',
                  border: `1px solid ${isSelected ? 'rgba(0,230,138,0.30)' : isToday ? 'rgba(0,230,138,0.18)' : isEmpty ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.05)'}`,
                  borderLeft: isSelected
                    ? '3px solid #00e68a'
                    : isToday
                      ? '3px solid #00e68a'
                      : isEmpty
                        ? '3px solid transparent'
                        : '3px solid rgba(255,255,255,0.06)',
                  opacity: isEmpty ? 0.6 : 1,
                  transition: 'all 0.18s cubic-bezier(0.22,1,0.36,1)',
                  boxShadow: isSelected
                    ? '0 4px 16px rgba(0,230,138,0.12)'
                    : isToday
                      ? '0 2px 10px rgba(0,230,138,0.08)'
                      : 'none',
                }}
                onMouseEnter={(e) => {
                  if (!isEmpty) e.currentTarget.style.transform = 'translateY(-1px)';
                  e.currentTarget.style.borderColor = isSelected ? 'rgba(0,230,138,0.40)' : 'rgba(255,255,255,0.08)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.borderColor = isSelected
                    ? 'rgba(0,230,138,0.30)'
                    : isToday
                      ? 'rgba(0,230,138,0.18)'
                      : 'rgba(255,255,255,0.05)';
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: isToday || isSelected ? '#00e68a' : '#fff',
                        letterSpacing: -0.2,
                      }}
                    >
                      {parseDateOnly(d.date).toLocaleDateString('ru-RU', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    {isToday && (
                      <span
                        style={{
                          fontSize: 10,
                          color: '#00e68a',
                          background: 'rgba(0,230,138,0.12)',
                          padding: '2px 6px',
                          borderRadius: 999,
                          border: '1px solid rgba(0,230,138,0.18)',
                          fontWeight: 700,
                        }}
                      >
                        Сегодня
                      </span>
                    )}
                    {isSelected && !isToday && (
                      <span
                        style={{
                          fontSize: 10,
                          color: '#a78bfa',
                          background: 'rgba(167,139,250,0.12)',
                          padding: '2px 6px',
                          borderRadius: 999,
                          border: '1px solid rgba(167,139,250,0.18)',
                          fontWeight: 700,
                        }}
                      >
                        Выбран
                      </span>
                    )}
                    {d.meals === 0 && (
                      <span
                        style={{
                          fontSize: 10,
                          color: 'rgba(255,255,255,0.35)',
                          background: 'rgba(255,255,255,0.04)',
                          padding: '2px 6px',
                          borderRadius: 999,
                        }}
                      >
                        Нет данных
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12,
                        color: isOver ? '#f87171' : isGood ? '#00e68a' : 'rgba(255,255,255,0.75)',
                        fontWeight: 800,
                      }}
                    >
                      {d.kcal > 0 ? `${Math.round(d.kcal)} ккал` : '—'}
                    </span>
                    {d.kcal > 0 && (
                      <span
                        style={{
                          fontSize: 10,
                          color: isOver ? '#ef4444' : isGood ? '#00e68a' : 'rgba(255,255,255,0.45)',
                          fontWeight: 700,
                          minWidth: 36,
                          textAlign: 'right',
                          padding: '2px 6px',
                          borderRadius: 999,
                          background: isOver
                            ? 'rgba(239,68,68,0.10)'
                            : isGood
                              ? 'rgba(0,230,138,0.10)'
                              : 'rgba(255,255,255,0.04)',
                          border: `1px solid ${isOver ? 'rgba(239,68,68,0.15)' : isGood ? 'rgba(0,230,138,0.15)' : 'rgba(255,255,255,0.06)'}`,
                        }}
                      >
                        {rawPct}%
                      </span>
                    )}
                    {onSelectDate && (
                      <span
                        aria-hidden
                        className="nd-daychev"
                        style={{
                          fontSize: 16,
                          color: isSelected ? '#00e68a' : 'rgba(255,255,255,0.25)',
                          fontWeight: 700,
                          lineHeight: 1,
                        }}
                      >
                        ›
                      </span>
                    )}
                  </div>
                </div>
                {d.kcal > 0 && (
                  <div
                    style={{
                      height: 6,
                      borderRadius: 999,
                      background: 'rgba(255,255,255,0.06)',
                      overflow: 'hidden',
                      padding: 1,
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, pct)}%`,
                        borderRadius: 999,
                        background: isOver
                          ? 'linear-gradient(90deg,#ef4444,#f87171)'
                          : isGood
                            ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                            : 'linear-gradient(90deg,#f59e0b,#fbbf24)',
                        transition: 'width 0.5s cubic-bezier(0.22,1,0.36,1)',
                        boxShadow: isGood
                          ? '0 0 6px rgba(0,230,138,0.35)'
                          : isOver
                            ? '0 0 6px rgba(239,68,68,0.35)'
                            : 'none',
                      }}
                    />
                  </div>
                )}
                {d.items > 0 && (
                  <div
                    className="nd-daybju"
                    style={{ display: 'flex', gap: 6, marginTop: 6, fontSize: 10, flexWrap: 'wrap' }}
                  >
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 6,
                        background: 'rgba(59,130,246,0.08)',
                        border: '1px solid rgba(59,130,246,0.12)',
                        color: '#60a5fa',
                        fontWeight: 600,
                      }}
                    >
                      Б {Math.round(d.p)}г
                    </span>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 6,
                        background: 'rgba(245,158,11,0.08)',
                        border: '1px solid rgba(245,158,11,0.12)',
                        color: '#fbbf24',
                        fontWeight: 600,
                      }}
                    >
                      Ж {Math.round(d.f)}г
                    </span>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 6,
                        background: 'rgba(167,139,250,0.08)',
                        border: '1px solid rgba(167,139,250,0.12)',
                        color: '#a78bfa',
                        fontWeight: 600,
                      }}
                    >
                      У {Math.round(d.c)}г
                    </span>
                    <span
                      style={{
                        marginLeft: 'auto',
                        color: 'rgba(255,255,255,0.35)',
                        fontWeight: 500,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      🍽 {d.meals} приёмов • {d.items} поз.
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
