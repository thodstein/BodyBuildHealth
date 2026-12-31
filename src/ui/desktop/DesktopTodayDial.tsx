/**
 * DesktopTodayDial.tsx — «Today Dial» «Пульта 3.0» (W5-30): радиальное кольцо
 * дня на реальных данных. 4 сегмента-дуги (ккал, белок, вода, тренировки)
 * занимают по четверти окружности r=46 (`pathLength=100`), каждый сегмент —
 * доля pct = goal > 0 ? clamp(value / goal, 0, 1) : 0. Без цели сегмент пустой
 * (честный 0); в центре — факт дня (ккал) и приверженность, без выдуманных
 * целей. Цвета/толщины — из CSS (`.d-dial-*`); `aria-label` — полная сводка.
 */
import React from 'react';
import { pick, useLocale, type Locale } from '../../data/interactions-labels';

export interface DesktopTodayDialGoals {
  kcal?: number | null;
  protein?: number | null;
  water?: number | null;
  workouts?: number | null;
}

export interface DesktopTodayDialProps {
  kcal: number;
  protein: number;
  water: number;
  workouts: number;
  adherence: number;
  goals?: DesktopTodayDialGoals;
  locale?: Locale;
}

const VIEW = 120;
const CENTER = 60;
const RADIUS = 46;
/** Четверть окружности в единицах pathLength=100. */
const SEG_SPAN = 25;
/** Зазор между сегментами (в тех же единицах). */
const SEG_GAP = 3;
/** Длина дуги сегмента при 100% цели. */
const SEG_ARC = SEG_SPAN - SEG_GAP;
/** Отступ начала сегмента от границы четверти (центрирует зазор). */
const SEG_PAD = SEG_GAP / 2;

type DialSegmentKey = 'kcal' | 'protein' | 'water' | 'workouts';

const SEGMENTS: readonly DialSegmentKey[] = ['kcal', 'protein', 'water', 'workouts'];

function safeNum(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Доля 0..1; без положительной цели — 0 (сегмент пустой, не выдумываем цель). */
function shareOf(value: number, goal: number | null | undefined): number {
  const target = safeNum(goal);
  if (!(target > 0)) return 0;
  return Math.min(1, Math.max(0, safeNum(value) / target));
}

function ariaNumber(value: number): string {
  return String(Math.round(safeNum(value)));
}

export const DesktopTodayDial: React.FC<DesktopTodayDialProps> = ({
  kcal,
  protein,
  water,
  workouts,
  adherence,
  goals,
  locale,
}) => {
  const detected = useLocale();
  const loc: Locale = locale ?? detected;

  const values: Record<DialSegmentKey, number> = {
    kcal: safeNum(kcal),
    protein: safeNum(protein),
    water: safeNum(water),
    workouts: safeNum(workouts),
  };
  const adherencePct = Math.min(100, Math.max(0, Math.round(safeNum(adherence))));
  const goalsSafe: DesktopTodayDialGoals = goals && typeof goals === 'object' ? goals : {};
  const aria = pick(
    loc,
    `Итоги дня: ${ariaNumber(values.kcal)} ккал · белок ${ariaNumber(values.protein)} г · вода ${ariaNumber(values.water)} мл · тренировки ${ariaNumber(values.workouts)} · приверженность ${adherencePct}%`,
    `Today: ${ariaNumber(values.kcal)} kcal · protein ${ariaNumber(values.protein)} g · water ${ariaNumber(values.water)} mL · workouts ${ariaNumber(values.workouts)} · adherence ${adherencePct}%`,
  );
  const caption = pick(loc, 'ккал', 'kcal');

  return (
    <div className="d-home-dial">
      <svg
        className="d-home-dial-ring"
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        role="img"
        aria-label={aria}
        xmlns="http://www.w3.org/2000/svg"
      >
        <g transform={`rotate(-90 ${CENTER} ${CENTER})`}>
          {SEGMENTS.map((key, index) => {
            const start = index * SEG_SPAN + SEG_PAD;
            const pct = shareOf(values[key], goalsSafe[key]);
            const arc = round2(pct * SEG_ARC);
            return (
              <g key={key}>
                <circle
                  className="d-dial-track"
                  data-track={key}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={4}
                  strokeLinecap="butt"
                  pathLength={100}
                  strokeDasharray={`${SEG_ARC} 100`}
                  strokeDashoffset={-start}
                />
                <circle
                  className="d-dial-seg"
                  data-seg={key}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={4}
                  strokeLinecap="butt"
                  pathLength={100}
                  strokeDasharray={`${arc} 100`}
                  strokeDashoffset={-start}
                />
              </g>
            );
          })}
        </g>
        <text className="d-dial-value d-home-dial-value" x={CENTER} y={61} textAnchor="middle">
          {ariaNumber(values.kcal)}
        </text>
        <text className="d-dial-caption d-home-dial-caption" x={CENTER} y={77} textAnchor="middle">
          {caption}
        </text>
        <text className="d-dial-sub d-home-dial-sub" x={CENTER} y={92} textAnchor="middle">
          {`${adherencePct}%`}
        </text>
      </svg>
    </div>
  );
};

export default DesktopTodayDial;
