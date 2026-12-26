/**
 * combat-day-card.engine.ts — P2-5: PNG-карточка дня и QR-текст для печати/шеринга.
 *
 * Чистая модель + детерминированная отрисовка на CanvasRenderingContext2D
 * (без внешних ресурсов и без сети), плюс локальный QR через `qrcode`
 * (динамический импорт; нет библиотеки/канваса — честно пустая строка).
 * Карточка строится только по реальным полям сессии: нет недели/дня — null.
 */
import type { CombatPlan, CombatSession, CombatWeek } from './combat.types';
import { cbDisciplineName, cbSessionTagName, combatCue } from './combat-builder.engine';
import { formatCombatWarmup } from './combat-warmup.engine';
import { combatSetLines } from './combat-print.engine';

export interface CombatDayCardRow {
  name: string;
  /** По-сетовые строки (`combatSetLines`): вес×повторы RIR / sets×reps. */
  sets: string[];
  /** Компактная строка: вес/RIR для легаси-планов без workSets, темп, отдых, техника. */
  meta: string;
}

export interface CombatDayCardModel {
  width: number;
  height: number;
  palette: { bg: string; card: string; accent: string; text: string; dim: string; border: string };
  brand: string;
  title: string;
  subtitle: string;
  warmup: string;
  rows: CombatDayCardRow[];
  /** «+ ещё N упражнений» — когда строки не влезли в лимит карточки. */
  moreRows: string;
  footer: string;
  qrPayload: string;
}

/** Максимум строк упражнений на PNG-карточке (остальные — строкой «+ ещё N»). */
export const COMBAT_DAY_CARD_MAX_ROWS = 12;
/** Потолок длины QR-текста: короче — плотность QR ниже, сканируется надёжнее. */
export const COMBAT_DAY_CARD_QR_MAX = 220;

const CARD_W = 1080;
const PAD = 64;
const ROW_H = 84;
const ROW_GAP = 10;
const HEADER_H = 330;
const FOOTER_H = 110;

const PALETTE: CombatDayCardModel['palette'] = {
  bg: '#0b1020',
  card: '#151c33',
  accent: '#60a5fa',
  text: '#f8fafc',
  dim: '#94a3b8',
  border: '#26314f',
};

function findSession(plan: CombatPlan, week: number, day: number): { wk: CombatWeek; sess: CombatSession } | null {
  const wk = (plan?.weeksData || []).find((w) => Number(w.week) === Number(week));
  const sess = (wk?.sessions || []).find((s) => Number(s.day) === Number(day));
  if (!wk || !sess) return null;
  return { wk, sess };
}

/** Бейджи недели — те же, что у печатной карточки (только существующие поля). */
function weekBadges(wk: CombatWeek): string[] {
  return [
    wk.deload ? 'делод' : '',
    wk.taper ? 'тапер' : '',
    wk.postFight ? 'пост-бой' : '',
    wk.inSeason ? 'в сезоне' : '',
  ].filter(Boolean);
}

function compactMeta(e: CombatSession['exercises'][number]): string {
  const parts: string[] = [];
  const hasSets = (e.workSets || []).length > 0;
  if (!hasSets) {
    const w = Number(e.weight);
    if (Number.isFinite(w) && w > 0) parts.push(`${w} кг`);
    const rir = Number(e.rir);
    if (Number.isFinite(rir)) parts.push(`RIR ${rir}`);
  }
  if (e.tempo) parts.push(`темп ${e.tempo}`);
  if (e.restSeconds) parts.push(`отдых ${e.restSeconds}с`);
  const cue = combatCue(e);
  if (cue) parts.push(cue);
  return parts.join(' · ');
}

/**
 * P2-5: компактный QR-текст карточки дня — обычный читаемый текст (дисциплина,
 * неделя/день, тег, характер, первые упражнения). Без выдуманных ссылок/доменов:
 * сканируется любым сканером как текст; нет сессии — null.
 */
export function buildCombatDayCardQrPayload(plan: CombatPlan, week: number, day: number): string | null {
  const found = findSession(plan, week, day);
  if (!found) return null;
  const { wk, sess } = found;
  const parts = [
    'BodyBuildHealth',
    'Единоборства',
    cbDisciplineName(plan.discipline),
    `нед ${wk.week} дн ${sess.day}`,
    cbSessionTagName(sess.sessionTag),
    sess.character,
  ].filter(Boolean);
  const names = (sess.exercises || []).map((e) => String(e.name || '').trim()).filter(Boolean);
  const shown = names.slice(0, 4);
  if (shown.length) {
    parts.push(`${shown.join(', ')}${names.length > shown.length ? ` +${names.length - shown.length}` : ''}`);
  }
  const text = parts.join(' · ').replace(/\s+/g, ' ').trim();
  return text.length > COMBAT_DAY_CARD_QR_MAX ? `${text.slice(0, COMBAT_DAY_CARD_QR_MAX - 1)}…` : text;
}

/** P2-5: имя файла PNG-карточки (только безопасные символы). */
export function buildCombatDayCardFilename(plan: CombatPlan, week: number, day: number): string {
  const disc = String(plan?.discipline || 'combat')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 16);
  const w = Math.max(1, Math.round(Number(week) || 1));
  const d = Math.max(1, Math.round(Number(day) || 1));
  return `combat-card-${disc || 'combat'}-w${w}d${d}.png`;
}

/** P2-5: модель PNG-карточки дня. Нет такой сессии — null (пустую карточку не рисуем). */
export function buildCombatDayCardModel(plan: CombatPlan, week: number, day: number): CombatDayCardModel | null {
  const found = findSession(plan, week, day);
  if (!found) return null;
  const { wk, sess } = found;
  const headParts = [`День ${sess.day}`];
  if (sess.sessionTag) headParts.push(cbSessionTagName(sess.sessionTag));
  if (sess.character) headParts.push(String(sess.character));
  if (sess.durationMin != null && Number.isFinite(Number(sess.durationMin))) headParts.push(`${sess.durationMin} мин`);
  const badges = weekBadges(wk);
  const subtitle = `Неделя ${wk.week}${badges.length ? ` · ${badges.join(' · ')}` : ''}`;
  const warm = formatCombatWarmup(sess.warmup);
  const all = sess.exercises || [];
  const shown = all.slice(0, COMBAT_DAY_CARD_MAX_ROWS);
  const rows: CombatDayCardRow[] = shown.map((e) => ({
    name: String(e.name || '').trim() || '—',
    sets: combatSetLines(e),
    meta: compactMeta(e),
  }));
  const rest = all.length - shown.length;
  const moreRows = rest > 0 ? `+ ещё ${rest} упр. — смотрите план` : '';
  const height = HEADER_H + rows.length * (ROW_H + ROW_GAP) + (moreRows ? 40 : 0) + FOOTER_H;
  return {
    width: CARD_W,
    height: Math.max(720, height),
    palette: PALETTE,
    brand: 'BODYBUILDHEALTH · ЕДИНОБОРСТВА',
    title: headParts.join(' · '),
    subtitle,
    warmup: warm?.text || '',
    rows,
    moreRows,
    footer: `#combat-session · ${cbDisciplineName(plan.discipline)} · нед ${wk.week} дн ${sess.day}`,
    qrPayload: buildCombatDayCardQrPayload(plan, week, day) || '',
  };
}

/** Обрезать строку по ширине ctx (с многоточием), детерминированно. */
function fitLine(ctx: any, text: string, maxWidth: number): string {
  const s = String(text ?? '');
  const measure =
    typeof ctx?.measureText === 'function' ? (t: string) => Number(ctx.measureText(t)?.width || 0) : () => 0;
  if (measure(s) <= maxWidth) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${s.slice(0, mid)}…`) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${s.slice(0, lo)}…` : '…';
}

function drawRoundRect(ctx: any, x: number, y: number, w: number, h: number, r: number, fill: string, stroke: string) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** P2-5: детерминированная отрисовка карточки дня на 2D-канвасе. */
export function drawCombatDayCard(ctx: any, model: CombatDayCardModel): void {
  if (!ctx || !model) return;
  const { width, height, palette } = model;
  const contentW = width - PAD * 2;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, width, 14);

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.accent;
  ctx.font = '700 22px sans-serif';
  ctx.fillText(model.brand, PAD, 58);

  ctx.fillStyle = palette.text;
  ctx.font = '800 40px sans-serif';
  ctx.fillText(fitLine(ctx, model.title, contentW), PAD, 98);

  ctx.fillStyle = palette.dim;
  ctx.font = '400 22px sans-serif';
  ctx.fillText(fitLine(ctx, model.subtitle, contentW), PAD, 152);

  let y = 196;
  if (model.warmup) {
    drawRoundRect(ctx, PAD, y, contentW, 64, 14, palette.card, palette.border);
    ctx.fillStyle = palette.text;
    ctx.font = '500 19px sans-serif';
    ctx.fillText(fitLine(ctx, model.warmup, contentW - 32), PAD + 16, y + 22);
    y += 78;
  }
  y = Math.max(y + 12, HEADER_H - 26);

  for (let i = 0; i < model.rows.length; i++) {
    const row = model.rows[i];
    drawRoundRect(ctx, PAD, y, contentW, ROW_H, 16, palette.card, palette.border);
    ctx.fillStyle = palette.accent;
    ctx.font = '800 22px sans-serif';
    ctx.fillText(String(i + 1), PAD + 20, y + 12);
    ctx.fillStyle = palette.text;
    ctx.font = '700 23px sans-serif';
    ctx.fillText(fitLine(ctx, row.name, contentW - 110), PAD + 62, y + 10);
    ctx.fillStyle = palette.accent;
    ctx.font = '500 18px sans-serif';
    ctx.fillText(fitLine(ctx, row.sets.join(' · '), contentW - 110), PAD + 62, y + 40);
    if (row.meta) {
      ctx.fillStyle = palette.dim;
      ctx.font = '400 16px sans-serif';
      ctx.fillText(fitLine(ctx, row.meta, contentW - 110), PAD + 62, y + 62);
    }
    y += ROW_H + ROW_GAP;
  }
  if (model.moreRows) {
    ctx.fillStyle = palette.dim;
    ctx.font = '500 18px sans-serif';
    ctx.fillText(fitLine(ctx, model.moreRows, contentW), PAD, y + 2);
    y += 40;
  }

  const footerTop = height - FOOTER_H + 8;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, footerTop);
  ctx.lineTo(width - PAD, footerTop);
  ctx.stroke();
  ctx.fillStyle = palette.dim;
  ctx.font = '400 18px sans-serif';
  ctx.fillText(fitLine(ctx, model.footer, contentW), PAD, footerTop + 22);
  ctx.fillText(fitLine(ctx, 'План тренировок · не медицинская рекомендация', contentW), PAD, footerTop + 50);
}

/** P2-5: отрисовать PNG-карточку дня в браузере/WebView (null вне DOM или без 2D canvas). */
export function renderCombatDayCardToDataUrl(plan: CombatPlan, week: number, day: number): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const model = buildCombatDayCardModel(plan, week, day);
    if (!model) return null;
    const canvas = document.createElement('canvas');
    canvas.width = model.width;
    canvas.height = model.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawCombatDayCard(ctx, model);
    const url = canvas.toDataURL('image/png');
    return typeof url === 'string' && url.startsWith('data:image/png') ? url : null;
  } catch {
    return null;
  }
}

/**
 * P2-5: локальный QR (data URL PNG) для текста карточки через `qrcode`.
 * Динамический импорт: библиотека не тянется в основной чанк. Нет библиотеки/
 * канваса или пустой payload — честно пустая строка (UI покажет текст).
 */
export async function buildCombatDayCardQrDataUrl(payload: string): Promise<string> {
  const text = String(payload || '').trim();
  if (!text) return '';
  try {
    const mod: any = await import('qrcode');
    const qr: any = mod?.default ?? mod;
    if (!qr || typeof qr.toDataURL !== 'function') return '';
    const url = await qr.toDataURL(text, { width: 320, margin: 1, errorCorrectionLevel: 'M' });
    return typeof url === 'string' && url.startsWith('data:image/png') ? url : '';
  } catch {
    return '';
  }
}
