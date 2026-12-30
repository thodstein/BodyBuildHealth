/**
 * strength-scorecard-png.ts — PNG и JSON «карточки силы» (X-07 / L-S5).
 *
 * Модель — те же цифры и формулировки, что в текстовой карточке
 * (`buildStrengthScorecardText` в StudioStrengthExtras): пустые значения честно
 * показываются прочерком «—», дисклеймер берётся из профиля или дефолтный.
 * Рендер — Canvas 2D офлайн (1080×1350), только fillRect/fillText, без внешних
 * изображений, шрифтов и сети. Выдача — через core/apk-share (Documents+Share
 * на APK, download на web), без исключений наружу.
 */
import { localIsoDate } from '../../../core/local-date';
import { saveBlobApk, saveTextFileApk, type ApkShareOutcome } from '../../../core/apk-share';
import type { StrengthProfileLike } from './StudioStrengthExtras';

export interface StrengthScorecardModel {
  title: 'Профиль силы';
  date: string;
  score: string;
  classLabel: string;
  symmetry: string;
  total: string;
  dots: string;
  wilks: string;
  ipfgl: string;
  parts: Array<{ name: string; line: string }>;
  patternsLine: string;
  weakPoints: string[];
  disclaimer: string;
  footnote: string;
}

const DASH = '—';
const DEFAULT_DISCLAIMER = 'Ориентационная оценка, не диагноз';
const NO_STANDARD_TEXT = 'нет норматива — не входит в счёт';
const FOOTNOTE = 'Health Engine · профиль силы · дневник тренировок';
export const STRENGTH_SCORECARD_SCHEMA = 'he.strength.scorecard';

const BG = '#0f1115';
const PANEL = '#171b22';
const FG = '#f8fafc';
const DIM = 'rgba(248,250,252,0.66)';
const MUTED = 'rgba(248,250,252,0.44)';
const RULE = 'rgba(248,250,252,0.12)';
const GOLD = '#e7c787';
const SERIF = 'georgia, serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function parseIsoDate(iso: string | null | undefined): [string, string, string] | null {
  if (typeof iso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return [m[1], m[2], m[3]];
}

function fmtDateFull(iso: string | null | undefined): string {
  const p = parseIsoDate(iso);
  if (!p) return typeof iso === 'string' && iso.trim() ? iso.trim() : DASH;
  return `${p[2]}.${p[1]}.${p[0]}`;
}

function patternScoreText(score: number | null | undefined): string {
  return score != null && typeof score === 'number' && Number.isFinite(score)
    ? `${fmtNum(score, 0)} / 100`
    : NO_STANDARD_TEXT;
}

/** Модель карточки силы: детерминированная, без обращения к текущему времени. */
export function buildStrengthScorecardModel(profile: StrengthProfileLike, dateISO: string): StrengthScorecardModel {
  const hasData = !!profile?.hasData;
  const score = hasData && profile.score != null ? fmtNum(profile.score, 0) : DASH;
  const rawClass = typeof profile.classLabel === 'string' ? profile.classLabel.trim() : '';
  const classLabel = hasData && rawClass && rawClass !== '-' ? rawClass : DASH;
  const symmetry = hasData && profile.symmetry != null ? `${fmtNum(profile.symmetry, 1)}%` : DASH;
  const total = hasData ? fmtNum(profile.total, 0) : DASH;
  const dots = hasData ? fmtNum(profile.dots, 1) : DASH;
  const wilks = hasData ? fmtNum(profile.wilks, 1) : DASH;
  const ipfgl = hasData ? fmtNum(profile.ipfgl, 1) : DASH;

  const rawParts = Array.isArray(profile.parts) ? profile.parts : [];
  const parts = rawParts.map((p) => ({
    name: p.exercise || DASH,
    line: `1ПМ ${fmtNum(p.oneRM, 1)} кг · перцентиль ${fmtNum(p.percentile, 0)} · ${p.level || DASH}`,
  }));

  const patterns = hasData && Array.isArray(profile.patternScores) ? profile.patternScores : [];
  const patternsLine =
    patterns.length > 0
      ? patterns
          .map((p) => {
            const name = p.label || p.pattern || DASH;
            const lifts =
              Array.isArray(p.lifts) && p.lifts.length > 0
                ? p.lifts.map((l) => l.label || l.exercise).join(', ')
                : DASH;
            const rel =
              p.relativeStrength != null && Number.isFinite(p.relativeStrength)
                ? `, ${fmtNum(p.relativeStrength, 2)}×BW`
                : '';
            return `${name}: ${patternScoreText(p.score)} (${lifts}${rel})`;
          })
          .join(' · ')
      : DASH;

  const rawWeak = hasData && Array.isArray(profile.weakPoints) ? profile.weakPoints : [];
  const weakPoints = !hasData
    ? ['Нет данных для профиля']
    : rawWeak.length === 0
      ? ['Слабых точек по порогам нет']
      : rawWeak
          .slice(0, 3)
          .map((w) => `${w.exercise || DASH}: ${w.reason || DASH} (дефицит ${fmtNum(w.deficitPct, 1)}%)`);

  const rawDisclaimer = typeof profile.disclaimer === 'string' ? profile.disclaimer.trim() : '';
  const disclaimer = rawDisclaimer || DEFAULT_DISCLAIMER;

  return {
    title: 'Профиль силы',
    date: fmtDateFull(dateISO),
    score,
    classLabel,
    symmetry,
    total,
    dots,
    wilks,
    ipfgl,
    parts,
    patternsLine,
    weakPoints,
    disclaimer,
    footnote: FOOTNOTE,
  };
}

function toText(value: unknown): string {
  if (value == null) return DASH;
  const s = String(value);
  return s.trim() ? s : DASH;
}

function clip(text: unknown, maxChars: number): string {
  const s = toText(text);
  if (maxChars <= 0) return '';
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

function wrapText(text: unknown, maxChars: number, maxLines: number): string[] {
  const src = toText(text).replace(/\s+/g, ' ').trim();
  const lines: string[] = [];
  let current = '';
  let truncated = false;
  for (const word of src.split(' ')) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      current = '';
      if (lines.length >= maxLines) {
        truncated = true;
        break;
      }
    }
    if (word.length > maxChars) {
      lines.push(clip(word, maxChars));
      if (lines.length >= maxLines) {
        truncated = true;
        break;
      }
    } else {
      current = word;
    }
  }
  if (!truncated && current) {
    if (lines.length < maxLines) lines.push(current);
    else truncated = true;
  }
  if (truncated && lines.length > 0) {
    lines[lines.length - 1] = clip(`${lines[lines.length - 1]} …`, maxChars);
  }
  return lines.length > 0 ? lines : [DASH];
}

/** Рисует карточку 1080×1350 на переданном 2D-контексте (офлайн, без картинок). */
export function drawStrengthScorecard(
  ctx: CanvasRenderingContext2D,
  model: StrengthScorecardModel,
  width = 1080,
  height = 1350,
): void {
  const w = Number.isFinite(width) && width > 0 ? width : 1080;
  const h = Number.isFinite(height) && height > 0 ? height : 1350;
  const pad = 64;
  const contentW = w - pad * 2;
  const titleText = toText(model?.title);
  const dateText = toText(model?.date);
  const scoreText = toText(model?.score);
  const classText = toText(model?.classLabel);
  const allParts = Array.isArray(model?.parts) ? model.parts : [];
  const patternsLine = toText(model?.patternsLine);
  const allWeak = Array.isArray(model?.weakPoints) ? model.weakPoints : [];
  const disclaimerText = toText(model?.disclaimer);
  const footnoteText = toText(model?.footnote);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);

  // Шапка: серифный заголовок, дата справа, золотая рубрика.
  ctx.fillStyle = GOLD;
  ctx.font = `700 24px ${SANS}`;
  ctx.fillText('HEALTH ENGINE · СИЛА', pad, 92);
  ctx.textAlign = 'right';
  ctx.fillStyle = DIM;
  ctx.font = `500 24px ${SANS}`;
  ctx.fillText(`Дата: ${dateText}`, w - pad, 92);
  ctx.textAlign = 'left';

  ctx.fillStyle = FG;
  ctx.font = `700 68px ${SERIF}`;
  ctx.fillText(clip(titleText, 28), pad, 176);

  // Крупная оценка 0–100 и класс справа.
  ctx.fillStyle = DIM;
  ctx.font = `600 22px ${SANS}`;
  ctx.fillText('ОЦЕНКА СИЛЫ', pad, 240);
  ctx.fillStyle = FG;
  ctx.font = `700 132px ${SERIF}`;
  ctx.fillText(scoreText, pad, 356);
  const scoreW = scoreText === DASH ? 96 : Math.max(80, scoreText.length * 76 + 14);
  ctx.fillStyle = DIM;
  ctx.font = `500 38px ${SANS}`;
  ctx.fillText('/ 100', pad + scoreW, 356);

  ctx.textAlign = 'right';
  ctx.fillStyle = DIM;
  ctx.font = `600 22px ${SANS}`;
  ctx.fillText('КЛАСС СИЛЫ', w - pad, 262);
  ctx.fillStyle = FG;
  ctx.font = `600 40px ${SANS}`;
  ctx.fillText(clip(classText, 20), w - pad, 322);
  ctx.textAlign = 'left';

  ctx.fillStyle = RULE;
  ctx.fillRect(pad, 404, contentW, 2);

  // 5 плиток показателей: симметрия, тотал, DOTS, Wilks, IPF GL.
  const metrics: Array<{ label: string; value: string; unit?: string }> = [
    { label: 'СИММЕТРИЯ', value: toText(model?.symmetry) },
    { label: 'ТОТАЛ', value: toText(model?.total), unit: 'кг' },
    { label: 'DOTS', value: toText(model?.dots) },
    { label: 'WILKS', value: toText(model?.wilks) },
    { label: 'IPF GL', value: toText(model?.ipfgl) },
  ];
  const gap = 12;
  const tileW = Math.floor((contentW - gap * (metrics.length - 1)) / metrics.length);
  const tileY = 436;
  const tileH = 108;
  metrics.forEach((m, i) => {
    const x = pad + i * (tileW + gap);
    ctx.fillStyle = PANEL;
    ctx.fillRect(x, tileY, tileW, tileH);
    ctx.fillStyle = DIM;
    ctx.font = `600 18px ${SANS}`;
    ctx.fillText(m.label, x + 14, tileY + 36);
    ctx.fillStyle = FG;
    ctx.font = `700 32px ${SANS}`;
    const value = m.unit && m.value !== DASH ? `${m.value} ${m.unit}` : m.value;
    ctx.fillText(clip(value, 12), x + 14, tileY + 82);
  });

  let y = 612;

  // Силовые показатели (до 4 базовых лифтов + честная строка «ещё N»).
  ctx.fillStyle = GOLD;
  ctx.font = `700 20px ${SANS}`;
  ctx.fillText('СИЛОВЫЕ ПОКАЗАТЕЛИ', pad, y);
  y += 42;
  const parts = allParts.slice(0, 4);
  if (parts.length === 0) {
    ctx.fillStyle = DIM;
    ctx.font = `500 28px ${SANS}`;
    ctx.fillText(DASH, pad, y);
    y += 42;
  } else {
    ctx.font = `500 28px ${SANS}`;
    for (const part of parts) {
      ctx.fillStyle = FG;
      ctx.fillText(clip(`${toText(part.name)}: ${toText(part.line)}`, 62), pad, y);
      y += 42;
    }
    const rest = allParts.length - parts.length;
    if (rest > 0) {
      ctx.fillStyle = DIM;
      ctx.font = `500 24px ${SANS}`;
      ctx.fillText(`… ещё ${rest}`, pad, y);
      y += 34;
    }
  }

  y += 6;
  ctx.fillStyle = RULE;
  ctx.fillRect(pad, y, contentW, 2);
  y += 44;

  // Паттерны: до 2 строк с переносом по словам.
  ctx.fillStyle = GOLD;
  ctx.font = `700 20px ${SANS}`;
  ctx.fillText('ПАТТЕРНЫ', pad, y);
  y += 36;
  ctx.fillStyle = FG;
  ctx.font = `500 24px ${SANS}`;
  for (const line of wrapText(patternsLine, 78, 2)) {
    ctx.fillText(line, pad, y);
    y += 32;
  }

  y += 8;
  ctx.fillStyle = RULE;
  ctx.fillRect(pad, y, contentW, 2);
  y += 44;

  // Слабые точки: до 3 строк (причина + дефицит), лишнее — многоточие.
  ctx.fillStyle = GOLD;
  ctx.font = `700 20px ${SANS}`;
  ctx.fillText('СЛАБЫЕ ТОЧКИ', pad, y);
  y += 36;
  ctx.font = `500 24px ${SANS}`;
  const weak = allWeak.slice(0, 3);
  if (weak.length === 0) {
    ctx.fillStyle = DIM;
    ctx.fillText(DASH, pad, y);
    y += 34;
  } else {
    for (const wp of weak) {
      ctx.fillStyle = FG;
      ctx.fillText(clip(`• ${toText(wp)}`, 76), pad, y);
      y += 34;
    }
  }

  // Дисклеймер и футер — от нижнего края, чтобы не налезать на контент.
  ctx.fillStyle = DIM;
  ctx.font = `500 21px ${SANS}`;
  let dy = h - 96;
  for (const line of wrapText(disclaimerText, 84, 2)) {
    ctx.fillText(line, pad, dy);
    dy += 28;
  }
  ctx.fillStyle = RULE;
  ctx.fillRect(pad, h - 52, contentW, 2);
  ctx.fillStyle = MUTED;
  ctx.font = `500 19px ${SANS}`;
  ctx.fillText(clip(footnoteText, 90), pad, h - 24);

  ctx.restore();
}

function canonicalize(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null) return null;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value as number) ? value : null;
  if (t === 'bigint') return String(value);
  if (t === 'undefined' || t === 'function' || t === 'symbol') return undefined;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? value.toISOString() : null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      const c = canonicalize(item, seen);
      return c === undefined ? null : c;
    });
  }
  if (t === 'object') {
    const obj = value as Record<string, unknown>;
    if (seen.has(obj)) return null;
    seen.add(obj);
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const c = canonicalize(obj[key], seen);
      if (c !== undefined) out[key] = c;
    }
    seen.delete(obj);
    return out;
  }
  return undefined;
}

/** Стабильный JSON карточки силы: ключи отсортированы, лишние поля не ломают экспорт. */
export function serializeStrengthScorecardJson(profile: StrengthProfileLike, opts?: { exportedAt?: string }): string {
  const exportedAt = opts?.exportedAt || new Date().toISOString();
  try {
    const payload = canonicalize(
      {
        schema: STRENGTH_SCORECARD_SCHEMA,
        version: 1,
        exportedAt,
        profile,
      },
      new WeakSet<object>(),
    );
    return JSON.stringify(payload, null, 2);
  } catch {
    return JSON.stringify(
      {
        exportedAt,
        profile: null,
        schema: STRENGTH_SCORECARD_SCHEMA,
        version: 1,
      },
      null,
      2,
    );
  }
}

/** PNG 1080×1350 через Canvas 2D → apk-share (native: Documents+Share, web: download). */
export async function exportStrengthScorecardPng(
  profile: StrengthProfileLike,
  filename?: string,
): Promise<ApkShareOutcome> {
  if (typeof document === 'undefined') return 'failed';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'failed';
    const model = buildStrengthScorecardModel(profile, localIsoDate());
    drawStrengthScorecard(ctx, model, 1080, 1350);
    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } catch {
        resolve(null);
      }
    });
    if (!blob) return 'failed';
    const requested = typeof filename === 'string' ? filename.trim() : '';
    const base = requested || `strength_scorecard_${localIsoDate()}.png`;
    const name = /\.png$/i.test(base) ? base : `${base}.png`;
    return await saveBlobApk(name, blob);
  } catch {
    return 'failed';
  }
}

/** JSON-карточка силы через apk-share (файл strength_scorecard_<дата>.json). */
export async function exportStrengthScorecardJson(profile: StrengthProfileLike): Promise<ApkShareOutcome> {
  try {
    const json = serializeStrengthScorecardJson(profile, { exportedAt: new Date().toISOString() });
    return await saveTextFileApk(`strength_scorecard_${localIsoDate()}.json`, json, 'application/json;charset=utf-8');
  } catch {
    return 'failed';
  }
}
