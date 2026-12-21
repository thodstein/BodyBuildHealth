/**
 * bb-share-image.engine.ts — D-10 (2026-12-21): картинка-сводка ББ-плана (PNG 1080×1350).
 *
 * Чистая модель + отрисовка на 2D canvas (без внешних ассетов и шрифтов).
 * Использует только реальные поля плана: недели/сессии/упражнения, ID и провенанс.
 * Никаких медицинских обещаний; «почему и источники» остаются в приложении.
 */
import { isIsoDate } from '../../core/local-date';

export interface BBShareImageModel {
  width: number;
  height: number;
  palette: { bg: string; card: string; accent: string; text: string; dim: string; border: string };
  brand: string;
  title: string;
  subtitle: string;
  planIdLine: string;
  stats: Array<{ label: string; value: string }>;
  weeks: Array<{ title: string; detail: string }>;
  moreWeeks: string;
  footer: string;
}

const LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'PRO-уровень',
  novice: 'Новичок',
  начинающий: 'Новичок',
  средний: 'Средний',
  продвинутый: 'Продвинутый',
};

const GOAL_RU: Record<string, string> = {
  mass: 'Масса',
  muscle: 'Масса',
  hypertrophy: 'Гипертрофия',
  strength: 'Сила',
  cut: 'Сушка',
  cutting: 'Сушка',
  fat_loss: 'Жиросжигание',
  recomposition: 'Рекомпозиция',
  recomp: 'Рекомпозиция',
  endurance: 'Выносливость',
};

const PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  realization: 'реализация',
  deload: 'разгрузка',
  resensitization: 'ресенситизация',
  metabolite: 'метаболитная',
  taper: 'вывод на пик',
  peak: 'пик',
  prep: 'подготовка',
  base: 'база',
  strength: 'сила',
  hypertrophy: 'гипертрофия',
};

function humanLabel(map: Record<string, string>, raw: unknown): string {
  const key = String(raw ?? '').trim();
  if (!key) return '—';
  return map[key.toLowerCase()] || map[key] || key;
}

function sessionsOfWeek(wk: any): any[] {
  return wk && Array.isArray(wk.sessions) ? wk.sessions : [];
}

function countWeekExercises(wk: any): number {
  let n = 0;
  for (const s of sessionsOfWeek(wk)) {
    for (const ex of Array.isArray(s?.exercises) ? s.exercises : []) {
      if ((ex as any)?.warmupActivator) continue;
      n++;
    }
  }
  return n;
}

/** Собрать детерминированную модель картинки из ББ-плана (или источника напоминаний). */
export function buildBBShareImageModel(plan: any): BBShareImageModel {
  const p = plan && typeof plan === 'object' ? plan : {};
  const weeksRaw: any[] = Array.isArray(p.weeks) ? p.weeks : [];
  const patternName = p.pattern && typeof p.pattern === 'object' ? String(p.pattern.name || '').trim() : '';
  const snap: any = p.inputSnapshot && typeof p.inputSnapshot === 'object' ? p.inputSnapshot : {};
  const levelRaw = snap.level ?? p.level;
  const goalRaw = snap.goal;
  const startRaw = p.planStartWeek ?? snap.planStartWeek;
  const startISO = typeof startRaw === 'string' && isIsoDate(startRaw) ? startRaw : '';
  const title = patternName || 'ББ-план';
  const subtitleParts = [humanLabel(LEVEL_RU, levelRaw), humanLabel(GOAL_RU, goalRaw)];
  if (startISO) subtitleParts.push(`старт ${startISO}`);
  const firstWeek = weeksRaw[0];
  const sessionsPerWeek = sessionsOfWeek(firstWeek).length;
  const exercisesPerWeek = firstWeek ? countWeekExercises(firstWeek) : 0;
  const stats: Array<{ label: string; value: string }> = [
    { label: 'недель', value: String(weeksRaw.length) },
    { label: 'тренировок/нед', value: String(sessionsPerWeek) },
    { label: 'упражнений/нед', value: String(exercisesPerWeek) },
  ];
  const weeks: Array<{ title: string; detail: string }> = [];
  const visibleWeeks = weeksRaw.slice(0, 6);
  for (let i = 0; i < visibleWeeks.length; i++) {
    const wk: any = visibleWeeks[i];
    const num = Number.isFinite(Number(wk?.week)) ? Number(wk.week) : i + 1;
    const flags: string[] = [];
    if (wk?.phase) flags.push(humanLabel(PHASE_RU, wk.phase));
    if (wk?.deload === true || wk?.isDeloadLike === true) flags.push('разгрузка');
    if (wk?.taper === true) flags.push('вывод на пик');
    const uniqueFlags = [...new Set(flags)];
    const detailParts: string[] = [];
    for (const s of sessionsOfWeek(wk)) {
      const tag = String(s?.sessionTag || s?.character || 'сессия').trim();
      const exCount = Array.isArray(s?.exercises) ? s.exercises.filter((e: any) => !e?.warmupActivator).length : 0;
      detailParts.push(exCount > 0 ? `${tag} (${exCount})` : tag);
    }
    weeks.push({
      title: `Неделя ${num}${uniqueFlags.length ? ` · ${uniqueFlags.join(' · ')}` : ''}`,
      detail: detailParts.length ? detailParts.join(' · ') : 'нет данных: сессии не записаны',
    });
  }
  const moreCount = Math.max(0, weeksRaw.length - visibleWeeks.length);
  const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : '';
  const hash = String(p.provenance?.inputSnapshotHash || p.provenance?.inputHash || '').trim();
  const planIdLine = id
    ? `ID плана: ${id}${hash ? ` · хеш входа: ${hash.slice(0, 16)}` : ''}`
    : 'ID плана: не записан (legacy-план) · провенанс не записан';
  return {
    width: 1080,
    height: 1350,
    palette: {
      bg: '#07110c',
      card: '#0f1b14',
      accent: '#00e68a',
      text: '#ffffff',
      dim: '#b8c7bd',
      border: 'rgba(255,255,255,0.14)',
    },
    brand: 'ББ-АВТО · ПЛАН ТРЕНИРОВОК',
    title,
    subtitle: subtitleParts.join(' · '),
    planIdLine,
    stats,
    weeks,
    moreWeeks: moreCount > 0 ? `+ ещё ${moreCount} нед. — полный план в приложении` : '',
    footer: 'Почему и источники — в ББ-авто · план — помощник, не медицинское назначение',
  };
}

function drawRoundRect(
  ctx: any,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function wrapLines(ctx: any, text: string, maxWidth: number, maxLines: number): string[] {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    let width = 0;
    try {
      width = Number(ctx.measureText(next)?.width) || 0;
    } catch {
      width = next.length * 10;
    }
    if (cur && width > maxWidth) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = next;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines) {
    const consumed = lines.join(' ').length;
    if (consumed < String(text).trim().length) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = last.length > 1 ? `${last.slice(0, Math.max(1, last.length - 1))}…` : '…';
    }
  }
  return lines;
}

/** Нарисовать модель на CanvasRenderingContext2D (детерминированно, без внешних ресурсов). */
export function drawBBShareImage(ctx: any, model: BBShareImageModel): void {
  if (!ctx) return;
  const { width, height, palette } = model;
  const pad = 72;
  const contentW = width - pad * 2;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, width, 14);

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 24px sans-serif';
  ctx.fillText(model.brand, pad, 72);

  ctx.fillStyle = palette.text;
  ctx.font = '800 54px sans-serif';
  const titleLines = wrapLines(ctx, model.title, contentW, 2);
  let y = 122;
  for (const line of titleLines) {
    ctx.fillText(line, pad, y);
    y += 64;
  }

  ctx.fillStyle = palette.dim;
  ctx.font = '400 25px sans-serif';
  const subLines = wrapLines(ctx, model.subtitle, contentW, 2);
  for (const line of subLines) {
    ctx.fillText(line, pad, y);
    y += 34;
  }

  // Статистика: 3 плитки.
  const statsTop = Math.max(y + 26, 380);
  const gap = 20;
  const tileW = Math.floor((contentW - gap * 2) / 3);
  const tileH = 126;
  for (let i = 0; i < model.stats.length && i < 3; i++) {
    const x = pad + i * (tileW + gap);
    drawRoundRect(ctx, x, statsTop, tileW, tileH, 20, palette.card, palette.border);
    ctx.fillStyle = palette.accent;
    ctx.font = '800 44px sans-serif';
    ctx.fillText(String(model.stats[i].value), x + 22, statsTop + 22);
    ctx.fillStyle = palette.dim;
    ctx.font = '400 21px sans-serif';
    ctx.fillText(String(model.stats[i].label), x + 22, statsTop + 82);
  }

  let cursorY = statsTop + tileH + 24;
  ctx.fillStyle = palette.dim;
  ctx.font = '400 20px sans-serif';
  for (const line of wrapLines(ctx, model.planIdLine, contentW, 2)) {
    ctx.fillText(line, pad, cursorY);
    cursorY += 28;
  }

  cursorY += 14;
  ctx.fillStyle = palette.accent;
  ctx.font = '800 22px sans-serif';
  ctx.fillText('НЕДЕЛИ ПЛАНА', pad, cursorY);
  cursorY += 36;

  const footerTop = height - 112;
  const rowH = 88;
  for (let i = 0; i < model.weeks.length; i++) {
    if (cursorY + rowH > footerTop) break;
    const wk = model.weeks[i];
    drawRoundRect(ctx, pad, cursorY, contentW, rowH - 10, 16, palette.card, palette.border);
    ctx.fillStyle = palette.text;
    ctx.font = '700 24px sans-serif';
    ctx.fillText(wk.title, pad + 22, cursorY + 12);
    ctx.fillStyle = palette.dim;
    ctx.font = '400 19px sans-serif';
    const detailLines = wrapLines(ctx, wk.detail, contentW - 44, 2);
    let dy = cursorY + 44;
    for (const line of detailLines) {
      ctx.fillText(line, pad + 22, dy);
      dy += 23;
    }
    cursorY += rowH;
  }
  if (model.moreWeeks && cursorY + 26 <= footerTop) {
    ctx.fillStyle = palette.dim;
    ctx.font = '400 19px sans-serif';
    ctx.fillText(model.moreWeeks, pad, cursorY + 2);
  }

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, footerTop);
  ctx.lineTo(width - pad, footerTop);
  ctx.stroke();
  ctx.fillStyle = palette.dim;
  ctx.font = '400 19px sans-serif';
  ctx.fillText(model.footer, pad, footerTop + 26);
}

/** Отрисовать PNG-картинку плана в браузере/WebView (null вне DOM или без 2D canvas). */
export function renderBBShareImageToDataUrl(plan: any): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const model = buildBBShareImageModel(plan);
    const canvas = document.createElement('canvas');
    canvas.width = model.width;
    canvas.height = model.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawBBShareImage(ctx, model);
    const url = canvas.toDataURL('image/png');
    return typeof url === 'string' && url.startsWith('data:image/png') ? url : null;
  } catch {
    return null;
  }
}
