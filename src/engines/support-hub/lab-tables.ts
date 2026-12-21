/**
 * support-hub/lab-tables.ts — единый резолвер лабораторных таблиц хаба.
 *
 * Сводит три исторические таблицы в один ответ:
 *  - LAB_MONITOR_DB (мониторинг по веществам + блок AAS '' ) — engines/support-hub/lab-monitor-db.ts;
 *  - LAB_TOP20 (топ-вещества) — engines/support-hub-labs.engine.ts;
 *  - LAB_MARKERS (окна/классы: цинк, магний, железо, D3, B12, омега-3, …) — engines/support-hub/lab-window-markers.ts.
 * Резолв id: exact → lowercase → alias (LAB_ID_ALIASES); дедупликация по
 * каноническому ключу маркера (убирает дрейф «Цинк сывороточный» vs «Цинк (Zn)»).
 * Новых чисел/норм здесь нет — только слияние существующих записей.
 */
import { LAB_MONITOR_DB, type LabMon } from './lab-monitor-db';
import { LAB_TOP20, resolveLabMonitor } from '../support-hub-labs.engine';
import { LAB_MARKERS } from './lab-window-markers';

export interface HubLabEntry extends LabMon {
  source: 'monitor' | 'window' | 'aas';
}

export interface ResolveHubLabOptions {
  /** windowKey из био-каталога (zn/mg/fe/ca/d3/b12/se/omega3/coq10/liver/kidney). */
  windowKey?: string;
  /** Добавить общий AAS-блок (HDL/HCT/HGB/LDL/E2/PRL) из LAB_MONITOR_DB['']. */
  isAAS?: boolean;
}

const HUB_WINDOW_KEY_BY_ID: Record<string, string> = {
  zinc: 'zn',
  zinc_sup: 'zn',
  zinc_supplement: 'zn',
  iron: 'fe',
  iron_supplement: 'fe',
  iron_bisglycinate: 'fe',
  iron_lipofer: 'fe',
  magnesium: 'mg',
  magnesium_l_threonate: 'mg',
  calcium: 'ca',
  vitamin_d3: 'd3',
  d3: 'd3',
  vitamin_b12: 'b12',
  b12: 'b12',
  methylcobalamin: 'b12',
  cobalamin: 'b12',
  selenium: 'se',
  selenium_sup: 'se',
  selenium_yeast: 'se',
  omega3: 'omega3',
  fish_oil: 'omega3',
  coq10: 'coq10',
  nac: 'liver',
  ala: 'liver',
  alpha_lipoic: 'liver',
  milk_thistle: 'liver',
  tudca: 'liver',
};

const MARKER_KEY_ALIASES: Record<string, string> = {
  zn: 'zinc',
  цинк: 'zinc',
  mg: 'magnesium',
  магний: 'magnesium',
  'витамин b12': 'b12',
};

/** Канонический ключ маркера для дедупликации разных подписей одной строки. */
export function hubLabMarkerKey(markerRu: string, markerEn?: string): string {
  const raw = String(markerRu || markerEn || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim()
    .replace(/\bсывороточн\w*/g, '')
    .trim();
  return MARKER_KEY_ALIASES[raw] || raw;
}

export function hubWindowKeyFor(id: string, explicit?: string): string {
  if (explicit && LAB_MARKERS[explicit]) return explicit;
  const low = String(id || '')
    .trim()
    .toLowerCase();
  const mapped = HUB_WINDOW_KEY_BY_ID[low];
  if (mapped && LAB_MARKERS[mapped]) return mapped;
  const alias = Object.keys(HUB_WINDOW_KEY_BY_ID).find((k) => k.toLowerCase() === low);
  return alias ? HUB_WINDOW_KEY_BY_ID[alias] : '';
}

/**
 * Единый ответ для вещества: monitor/TOP20 → LAB_MARKERS окна → AAS-блок.
 * Дубликаты по каноническому ключу маркера схлопываются (первая запись
 * богаче по system/tier/condition).
 */
export function resolveHubLabEntries(id: string, opts: ResolveHubLabOptions = {}): HubLabEntry[] {
  const out: HubLabEntry[] = [];
  const seen = new Set<string>();
  const add = (entry: HubLabEntry) => {
    const key = hubLabMarkerKey(entry.markerRu, entry.markerEn);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(entry);
  };

  let db: Record<string, LabMon[]> = LAB_MONITOR_DB;
  try {
    db = { ...LAB_MONITOR_DB, ...(LAB_TOP20 as unknown as Record<string, LabMon[]>) };
  } catch {
    db = LAB_MONITOR_DB;
  }
  for (const item of resolveLabMonitor(db, id)) {
    add({ ...item, source: 'monitor' });
  }

  const windowKey = hubWindowKeyFor(id, opts.windowKey);
  if (windowKey) {
    for (const w of LAB_MARKERS[windowKey] || []) {
      add({
        markerRu: w.marker,
        markerEn: '',
        system: '',
        when: w.when,
        target: w.target,
        condition: w.what,
        note: w.note,
        source: 'window',
      });
    }
  }

  if (opts.isAAS) {
    for (const item of LAB_MONITOR_DB[''] || []) {
      add({ ...item, source: 'aas' });
    }
  }
  return out;
}
