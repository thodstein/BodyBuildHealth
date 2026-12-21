/**
 * Тёмная палитра «Метаболика Pro» и «Белок/почки».
 *
 * Значения CSS-переменных `--mh-*` объявлены в `src/styles.css` для
 * `.nut-metabolic`, `.pk-panel`, `.mh-popupoverlay`, `.pl-popupoverlay`
 * (порталы попапов живут вне корня экрана и наследуют токены от оверлея).
 *
 * Единственный TS-хелпер — `mhAlpha`: inline-стили не умеют складывать
 * hex-цвет и альфу; для токена вида `var(--mh-danger, #ef4444)` и для
 * «сырого» hex из движка он возвращает `rgba(r, g, b, α)` (визуально
 * совпадает с прежним `#rrggbbaa`).
 */
const VAR_HEX_RE = /^var\([^,]+,\s*(#[0-9a-fA-F]{3,6})\)$/;
const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function mhAlpha(color: string, alphaHex: string): string {
  const raw = String(color ?? '').trim();
  const varMatch = VAR_HEX_RE.exec(raw);
  const hex = (varMatch ? varMatch[1]! : raw).trim();
  const hexMatch = HEX_RE.exec(hex);
  if (!hexMatch) return `${raw}${alphaHex}`;
  const body = hexMatch[1]!;
  const full = body.length === 3 ? `#${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}` : `#${body}`;
  const r = Number.parseInt(full.slice(1, 3), 16);
  const g = Number.parseInt(full.slice(3, 5), 16);
  const b = Number.parseInt(full.slice(5, 7), 16);
  const aHex = Number.parseInt(alphaHex, 16);
  if (![r, g, b, aHex].every(Number.isFinite)) return `${raw}${alphaHex}`;
  const alpha = Math.round((aHex / 255) * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
