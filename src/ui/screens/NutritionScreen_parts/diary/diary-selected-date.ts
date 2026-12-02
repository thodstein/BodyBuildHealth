/**
 * diary-selected-date.ts — общая «выбранная дата» дневника.
 *
 * FIX (аудит NUT-37): раньше дата жила только в состоянии `useDiaryDay`, а
 * «Кухня»/«Избранное» добавляли рецепт в `localIsoDate()`. Пользователь
 * открывал, скажем, 12-е число в дневнике, шёл в «Кухню» и блюдо падало в
 * сегодня — при этом дневник выглядел пустым. Теперь дата запоминается здесь
 * и читается всеми точками добавления.
 *
 * Хранилище — `sessionStorage`: дата переживает переключение вкладок и
 * перемонтирование дневника, но новый запуск приложения начинается с
 * «сегодня» (иначе еда по привычке писалась бы в старую дату).
 *
 * Контракт: только ISO-дата YYYY-MM-DD; мусор в ключе игнорируется.
 */
import { localIsoDate } from '../../../../core/local-date';

export const DIARY_SELECTED_DATE_KEY = 'he_diary_selected_date';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function storage(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

/** Дата, выбранная пользователем в дневнике (по умолчанию — сегодня). */
export function readSelectedDiaryDate(): string {
  const today = localIsoDate();
  try {
    const raw = storage()?.getItem(DIARY_SELECTED_DATE_KEY);
    if (!raw) return today;
    // Текущий формат: {date, asOf}. Если пользователь стоял на «сегодня»,
    // а приложение пережило полночь (sessionStorage WebView), отдаём новый
    // сегодняшний день, а не вчерашний (ревью).
    try {
      const parsed = JSON.parse(raw);
      if (parsed && ISO_DATE_RE.test(String(parsed.date || ''))) {
        const date = String(parsed.date);
        const asOf = ISO_DATE_RE.test(String(parsed.asOf || '')) ? String(parsed.asOf) : '';
        if (asOf && date === asOf && asOf < today) return today;
        return date;
      }
    } catch {
      /* старый формат — просто ISO-строка */
    }
    if (ISO_DATE_RE.test(raw)) return raw;
  } catch {
    /* приватный режим / нет storage */
  }
  return today;
}

/** Запомнить выбранную дату (вызывает дневник при каждом переключении). */
export function setSelectedDiaryDate(date: string): void {
  if (!ISO_DATE_RE.test(String(date || ''))) return;
  try {
    storage()?.setItem(DIARY_SELECTED_DATE_KEY, JSON.stringify({ date, asOf: localIsoDate() }));
  } catch {
    /* дата не критична: дневник продолжит работать с датой в состоянии */
  }
}

/** Человеческая подпись даты для тоста: «12.12.2026». */
export function selectedDateLabel(date: string): string {
  const m = ISO_DATE_RE.exec(date);
  if (!m) return date;
  return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}
