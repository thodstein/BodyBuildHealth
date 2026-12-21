/**
 * Тёмная и светлая палитра «Метаболика Pro» и «Белок/почки».
 *
 * Значения CSS-переменных `--mh-*` объявлены в `src/styles.css` для
 * `.nut-metabolic`, `.pk-panel`, `.mh-popupoverlay`, `.pl-popupoverlay`
 * (порталы попапов живут вне корня экрана и наследуют токены от оверлея).
 * В светлой теме (`[data-theme='light']` / `[data-apk-theme='light']`) токены
 * переопределяются на светлую палитру с AA-контрастом.
 */

/** Hex из палитры/движков → CSS-токен с прежним значением как fallback. */
const HEX_TO_TOKEN: Record<string, string> = {
  '#fff': 'var(--mh-text, #fff)',
  '#ffffff': 'var(--mh-text, #fff)',
  '#000': 'var(--mh-on-accent, #000)',
  '#000000': 'var(--mh-on-accent, #000)',
  '#22c55e': 'var(--mh-success, #22c55e)',
  '#4ade80': 'var(--mh-success-bright, #4ade80)',
  '#16a34a': 'var(--mh-success-deep, #16a34a)',
  '#f59e0b': 'var(--mh-warning, #f59e0b)',
  '#fbbf24': 'var(--mh-warning-bright, #fbbf24)',
  '#facc15': 'var(--mh-yellow-bright, #facc15)',
  '#eab308': 'var(--mh-yellow, #eab308)',
  '#ef4444': 'var(--mh-danger, #ef4444)',
  '#f87171': 'var(--mh-danger-bright, #f87171)',
  '#dc2626': 'var(--mh-danger-deep, #dc2626)',
  '#60a5fa': 'var(--mh-info, #60a5fa)',
  '#3b82f6': 'var(--mh-info-strong, #3b82f6)',
  '#38bdf8': 'var(--mh-sky, #38bdf8)',
  '#7dd3fc': 'var(--mh-sky-light, #7dd3fc)',
  '#93c5fd': 'var(--mh-blue-light, #93c5fd)',
  '#a78bfa': 'var(--mh-violet, #a78bfa)',
  '#8b5cf6': 'var(--mh-violet-strong, #8b5cf6)',
  '#06b6d4': 'var(--mh-cyan, #06b6d4)',
  '#14b8a6': 'var(--mh-teal, #14b8a6)',
  '#f97316': 'var(--mh-orange, #f97316)',
  '#fb923c': 'var(--mh-orange-light, #fb923c)',
  '#d97706': 'var(--mh-amber-deep, #d97706)',
  '#f43f5e': 'var(--mh-rose, #f43f5e)',
  '#f472b6': 'var(--mh-pink, #f472b6)',
  '#f9a8d4': 'var(--mh-pink-light, #f9a8d4)',
  '#84cc16': 'var(--mh-lime, #84cc16)',
  '#94a3b8': 'var(--mh-slate, #94a3b8)',
  '#cbd5e1': 'var(--mh-slate-light, #cbd5e1)',
  '#18181b': 'var(--mh-popup, #18181b)',
  '#00e68a': 'var(--mh-accent, #00e68a)',
  '#00c853': 'var(--mh-accent-deep, #00c853)',
};

/** Токены, для которых в styles.css объявлена RGB-тройка `--mh-<name>-rgb`. */
const TOKEN_WITH_RGB =
  /^--mh-(text|black|card|sticky|accent|success|warning|danger|info|orange|cyan|violet|violet-strong|yellow|sky|sky-alt|rose|lime|teal|slate)-rgb$/;

/** Цвет из движка/статуса → токен палитры (идемпотентно для уже токенизированных). */
export function mhColor(color: string): string {
  const raw = String(color ?? '').trim();
  if (!raw) return raw;
  if (raw.startsWith('var(--mh-')) return raw;
  return HEX_TO_TOKEN[raw.toLowerCase()] ?? raw;
}

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * Полупрозрачная подложка/рамка для цвета-токена или hex из движка.
 * Для токена возвращает CSS-выражение `rgba(var(--mh-<name>-rgb), α)` — оно
 * следует теме (dark/light); для сырого hex считает `rgba(r, g, b, α)`
 * (визуально равно прежнему `#rrggbbaa`).
 */
export function mhAlpha(color: string, alphaHex: string): string {
  const raw = String(color ?? '').trim();
  const alphaNum = Math.round((Number.parseInt(alphaHex, 16) / 255) * 1000) / 1000;
  if (!Number.isFinite(alphaNum)) return raw;
  const tokenMatch = /^var\((--mh-[a-z0-9-]+),/.exec(raw);
  if (tokenMatch) {
    const token = tokenMatch[1]!;
    const rgbToken = `${token}-rgb`;
    if (TOKEN_WITH_RGB.test(rgbToken)) {
      // fallback-тройка из #hex внутри var(...): нужна вне наших экранов,
      // где --mh-*-rgb ещё не объявлены (TrainingPopups используется и в других).
      const hexInRaw = /#[0-9a-fA-F]{3,6}\b/.exec(raw)?.[0] ?? '';
      const rgb = hexToRgbTriplet(hexInRaw);
      return rgb ? `rgba(var(${rgbToken}, ${rgb}), ${alphaNum})` : `rgba(var(${rgbToken}), ${alphaNum})`;
    }
    const hexMatch = /,\s*(#[0-9a-fA-F]{3,6})\)$/.exec(raw);
    return hexToRgba(hexMatch?.[1] ?? '', alphaNum) ?? `${raw}${alphaHex}`;
  }
  return hexToRgba(raw, alphaNum) ?? `${raw}${alphaHex}`;
}

function hexToRgbTriplet(hex: string): string | null {
  const m = HEX_RE.exec(hex);
  if (!m) return null;
  const body = m[1]!;
  const full = body.length === 3 ? `#${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}` : `#${body}`;
  const r = Number.parseInt(full.slice(1, 3), 16);
  const g = Number.parseInt(full.slice(3, 5), 16);
  const b = Number.parseInt(full.slice(5, 7), 16);
  if (![r, g, b].every(Number.isFinite)) return null;
  return `${r}, ${g}, ${b}`;
}

function hexToRgba(hex: string, alpha: number): string | null {
  const m = HEX_RE.exec(hex);
  if (!m) return null;
  const body = m[1]!;
  const full = body.length === 3 ? `#${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}` : `#${body}`;
  const r = Number.parseInt(full.slice(1, 3), 16);
  const g = Number.parseInt(full.slice(3, 5), 16);
  const b = Number.parseInt(full.slice(5, 7), 16);
  if (![r, g, b].every(Number.isFinite)) return null;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
