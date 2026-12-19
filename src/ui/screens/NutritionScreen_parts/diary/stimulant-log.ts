/**
 * stimulant-log — дневной учёт кофеина (мг) и алкоголя (г этанола) дневника питания.
 * Хранение — по образцу воды: localStorage 'he_stimulant_log', строки
 * { date, caffeineMg, alcoholG }; правки шлют событие 'he-stimulant-updated'.
 * Правила-ориентиры (справочник дневника, ISSN/EFSA): кофеин ~≤400 мг/день;
 * алкоголь бьёт по сну и MPS — в карточке это предупреждение, а не запрет.
 */

export interface StimulantDay {
  date: string;
  caffeineMg: number;
  alcoholG: number;
}

export const CAFFEINE_LIMIT_MG = 400;
const STIMULANT_KEY = 'he_stimulant_log';
const MAX_CAFFEINE_MG = 5000;
const MAX_ALCOHOL_G = 1000;

const clampMg = (v: unknown, max: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.round(n));
};

export function normalizeStimulantDay(row: unknown, date: string): StimulantDay {
  const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
  return {
    date,
    caffeineMg: clampMg(r.caffeineMg, MAX_CAFFEINE_MG),
    alcoholG: clampMg(r.alcoholG, MAX_ALCOHOL_G),
  };
}

function readAllRows(): unknown[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STIMULANT_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

/** День из хранилища; нет строки — честный ноль (не выдуманные значения). */
export function readStimulantDay(date: string): StimulantDay {
  const row = readAllRows().find((r) => r && typeof r === 'object' && (r as Record<string, unknown>).date === date);
  return normalizeStimulantDay(row, date);
}

/** Изменить день на дельты (мг/г), зажать в [0, max], записать и оповестить подписчиков. */
export function addStimulant(date: string, delta: { caffeineMg?: number; alcoholG?: number }): StimulantDay {
  const cur = readStimulantDay(date);
  const next: StimulantDay = {
    date,
    caffeineMg: clampMg(cur.caffeineMg + (Number(delta.caffeineMg) || 0), MAX_CAFFEINE_MG),
    alcoholG: clampMg(cur.alcoholG + (Number(delta.alcoholG) || 0), MAX_ALCOHOL_G),
  };
  try {
    const rows = readAllRows();
    const idx = rows.findIndex((r) => r && typeof r === 'object' && (r as Record<string, unknown>).date === date);
    const updated = idx >= 0 ? rows.map((r, i) => (i === idx ? next : r)) : [...rows, next];
    localStorage.setItem(STIMULANT_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('he-stimulant-updated'));
  } catch {
    /* квота/приватный режим: UI покажет локальное значение, запись честно не обещаем */
  }
  return next;
}
