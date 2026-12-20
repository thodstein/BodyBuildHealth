/**
 * workout-share-card.ts — шарируемые PNG-карточки тренировки/периода (D8/S3).
 * Данные — из workout-summary.engine (те же цифры, что в «Итогах»), рендер —
 * Canvas 2D офлайн, сохранение — apk-share (Documents+Share на APK, download на web).
 */
import type { WorkoutLog } from '../../../core/types';
import { buildWorkoutSummary } from '../../../engines/workout-summary.engine';
import { formatTonnage as formatMetricTonnage, buildWeeklyDigest } from '../../../engines/weekly-digest.engine';
import {
  formatTonnage,
  formatWeight,
  formatWeightDelta,
  getProfileUnits,
  weightNumber,
  weightUnitLabel,
  type ProfileUnits,
} from '../../../core/profile-units';
import { saveBlobApk, type ApkShareOutcome } from '../../../core/apk-share';
import { ACCENT } from './diary-tokens';

export interface ShareCardStat {
  label: string;
  value: string;
}

export interface ShareCardData {
  title: string;
  subtitle: string;
  badge?: string;
  stats: ShareCardStat[];
  lines: string[];
  footnote?: string;
  theme?: 'dark' | 'light';
}

const fmtDay = (iso: string): string => {
  const d = new Date(`${String(iso || '').slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(iso || '—');
  return d.toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: 'long', year: 'numeric' });
};

/** Тоннаж: метрика — прежний формат карточки («1,3 т»), империал — lb из profile-units. */
function tonnageLabel(kg: number, units: ProfileUnits): string {
  return units === 'imperial' ? formatTonnage(kg, units) : formatMetricTonnage(kg);
}

const topSetLabel = (e: any, units: ProfileUnits): string => {
  const w = Math.max(0, Number(e?.topSetWeight ?? e?.bestWeight) || 0);
  const r = Math.max(0, Number(e?.topSetReps ?? e?.bestReps) || 0);
  if (w > 0 && r > 0) {
    const wText = units === 'imperial' ? weightNumber(w, units) : w.toLocaleString('ru-RU');
    return `${wText} ${weightUnitLabel(units)} × ${r}`;
  }
  if (r > 0) return `свой вес × ${r}`;
  return '—';
};

/** Карточка одной тренировки. Только реальные подходы, без средних по пустоте. */
export function buildWorkoutShareData(workout: WorkoutLog): ShareCardData {
  const units = getProfileUnits();
  const s = buildWorkoutSummary([workout]);
  const t = s.totals;
  const stats: ShareCardStat[] = [
    { label: 'Тоннаж', value: tonnageLabel(t.tonnageKg, units) },
    { label: 'Подходы', value: String(t.sets) },
    { label: 'Время', value: Number(workout?.duration) > 0 ? `${Math.round(Number(workout.duration))} мин` : '—' },
    { label: 'Упражнения', value: String(t.uniqueExercises) },
  ];
  const lines = [...s.exercises]
    .sort((a, b) => b.sets - a.sets || b.tonnageKg - a.tonnageKg)
    .slice(0, 4)
    .map((e) => `${e.name}: ${topSetLabel(e, units)} · ${e.sets} подх.`);
  const prCount = s.prs.length || t.prs || 0;
  return {
    title: String(workout?.split || 'Тренировка'),
    subtitle: fmtDay(String(workout?.date || '')),
    badge: prCount > 0 ? `🏆 PR ×${prCount}` : undefined,
    stats,
    lines: lines.length > 0 ? lines : ['В этой записи нет подходов'],
    footnote: 'Health Engine · дневник тренировок',
    theme: 'dark',
  };
}

/** Карточка периода (неделя/месяц/произвольный диапазон). */
export function buildPeriodShareData(
  workouts: WorkoutLog[],
  periodLabel: string,
  opts?: { title?: string; goalSessionsPerWeek?: number; refIso?: string },
): ShareCardData {
  const units = getProfileUnits();
  const s = buildWorkoutSummary(Array.isArray(workouts) ? workouts : []);
  const t = s.totals;
  const stats: ShareCardStat[] = [
    { label: 'Тренировки', value: String(t.sessions) },
    { label: 'Тоннаж', value: tonnageLabel(t.tonnageKg, units) },
    { label: 'Подходы', value: String(t.sets) },
    { label: 'Время', value: t.durationMin > 0 ? `${Math.round(t.durationMin)} мин` : '—' },
  ];
  const topMuscles = [...s.muscles].sort((a, b) => b.sets - a.sets).slice(0, 3);
  const lines: string[] = [];
  if (topMuscles.length > 0) {
    lines.push(`Мышцы: ${topMuscles.map((m) => `${m.label} ${m.sets} подх.`).join(' · ')}`);
  }
  for (const e of [...s.exercises].sort((a, b) => b.tonnageKg - a.tonnageKg).slice(0, 3)) {
    lines.push(`${e.name}: ${topSetLabel(e, units)} · e1RM ${e.bestE1RM > 0 ? formatWeight(e.bestE1RM, units) : '—'}`);
  }
  const prs = s.prs.length || t.prs || 0;
  let badge: string | undefined = prs > 0 ? `🏆 PR ×${prs}` : undefined;
  if (!badge && opts?.refIso && opts?.goalSessionsPerWeek) {
    const d = buildWeeklyDigest(workouts, opts.refIso, opts.goalSessionsPerWeek);
    if (d.topExercise) badge = `📈 ${d.topExercise.name}: ${formatWeightDelta(d.topExercise.deltaKg, units)}`;
  }
  return {
    title: opts?.title || 'Итоги периода',
    subtitle: periodLabel || `${s.dateFrom || '—'} — ${s.dateTo || '—'}`,
    badge,
    stats,
    lines: lines.length > 0 ? lines : ['Пока нет данных за период'],
    footnote: 'Health Engine · итоги тренировок',
    theme: 'dark',
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Рисует карточку 1080×1350 на переданном 2D-контексте (экспорт для тестов/превью). */
export function drawShareCard(ctx: CanvasRenderingContext2D, data: ShareCardData, width = 1080, height = 1350): void {
  const dark = (data.theme || 'dark') !== 'light';
  const bg = dark ? '#0b1016' : '#f4f7fb';
  const fg = dark ? '#ffffff' : '#0f172a';
  const dim = dark ? 'rgba(255,255,255,0.68)' : 'rgba(15,23,42,0.62)';
  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Мягкий световой акцент (офлайн-градиент, без картинок).
  const glow = ctx.createRadialGradient(width * 0.78, height * 0.12, 20, width * 0.78, height * 0.12, width * 0.72);
  glow.addColorStop(0, dark ? 'rgba(0,230,138,0.22)' : 'rgba(0,180,110,0.16)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const pad = 64;
  ctx.fillStyle = ACCENT;
  ctx.font = '700 28px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  ctx.fillText('HEALTH ENGINE · ТРЕНИРОВКИ', pad, 88);

  ctx.fillStyle = fg;
  ctx.font = '800 64px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  ctx.fillText(String(data.title || 'Тренировка').slice(0, 34), pad, 178);
  ctx.fillStyle = dim;
  ctx.font = '500 30px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  ctx.fillText(String(data.subtitle || '').slice(0, 60), pad, 228);

  if (data.badge) {
    ctx.font = '700 28px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
    const tw = Math.min(width - pad * 2, ctx.measureText(data.badge).width + 40);
    ctx.fillStyle = dark ? 'rgba(245,158,11,0.18)' : 'rgba(245,158,11,0.16)';
    roundRect(ctx, pad, 262, tw, 54, 27);
    ctx.fill();
    ctx.fillStyle = dark ? '#fbbf24' : '#b45309';
    ctx.fillText(data.badge, pad + 20, 298);
  }

  // KPI-плитки 2×2.
  const tileY = 360;
  const gap = 24;
  const tileW = (width - pad * 2 - gap) / 2;
  const tileH = 176;
  data.stats.slice(0, 4).forEach((st, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = pad + col * (tileW + gap);
    const y = tileY + row * (tileH + gap);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.055)' : 'rgba(15,23,42,0.05)';
    roundRect(ctx, x, y, tileW, tileH, 28);
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = dim;
    ctx.font = '600 26px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
    ctx.fillText(st.label, x + 28, y + 58);
    ctx.fillStyle = i === 0 ? ACCENT : fg;
    ctx.font = '800 54px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
    ctx.fillText(String(st.value).slice(0, 16), x + 28, y + 128);
  });

  // Топ-строки.
  let y = tileY + tileH * 2 + gap + 78;
  ctx.fillStyle = ACCENT;
  ctx.font = '700 28px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  ctx.fillText('ГЛАВНОЕ', pad, y);
  y += 52;
  ctx.fillStyle = fg;
  ctx.font = '600 32px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  for (const line of data.lines.slice(0, 5)) {
    ctx.fillStyle = fg;
    ctx.fillText(String(line).slice(0, 48), pad, y);
    y += 54;
  }

  ctx.fillStyle = dim;
  ctx.font = '500 24px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';
  ctx.fillText(String(data.footnote || '').slice(0, 70), pad, height - 52);
  ctx.restore();
}

/** Создать PNG-карточку и отдать через apk-share (native: Documents+Share, web: download). */
export async function exportShareCardPng(data: ShareCardData, filename = 'workout_card.png'): Promise<ApkShareOutcome> {
  if (typeof document === 'undefined') return 'failed';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'failed';
    drawShareCard(ctx, data);
    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } catch {
        resolve(null);
      }
    });
    if (!blob) return 'failed';
    const name = /\.png$/i.test(filename) ? filename : `${filename}.png`;
    return await saveBlobApk(name, blob);
  } catch {
    return 'failed';
  }
}
