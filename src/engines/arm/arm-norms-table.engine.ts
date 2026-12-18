/**
 * arm-norms-table.engine.ts — нормы по классу (PRO-3 P3).
 * Без выдуманных чисел: только WAF-сетка из канона `arm-waf.engine.ts` (Senior М/Ж)
 * + существующие WR-ориентиры (`arm-platform`, `arm-force-capture`).
 * Side/Back %bw и бенчмарки — внутренние ориентиры хаба, маркируются как `internal:true`.
 */
import { platformWrFor } from './arm-platform.engine';
import { getRtWorldClass } from './arm-force-capture.engine';
import { wafClassesFor, wafNormalizeBodyWeightKg } from './arm-waf.engine';

/**
 * Wave-1 Э1.5: было `WafClassInfo` / `wafClassFor(bw, sex?)`.
 * Имя СТОЛКНУЛОСЬ с каноном `wafClassFor` в arm-waf.engine.ts — тремя полями против
 * этого (`cls/limit/toNext/label` против `label/ceilingKg/deltaKg/fits`), т.е. импортёр
 * мог взять не тот и получить `undefined`. Здесь оставлен возрастно-слепой Senior-хелпер
 * для таблицы норм (его док честно пишет: Masters/Junior/Youth здесь НЕ учитываются).
 * Сетка классов больше не дублируется: списки/открытая граница берутся из
 * `wafClassesFor(sex, 'senior')`, вес нормализуется каноном (25–250 кг, иначе 80 кг).
 */
export interface WafSeniorClassInfo {
  /** '85' или '110+' / '90+'. */
  cls: string;
  /** Верхняя граница класса (кг) или null для открытой. */
  limit: number | null;
  /** Кг до следующей границы (сгонка/набор) или null в открытой. */
  toNext: number | null;
  /** Полная строка класса: 'М-85' / 'Ж-65'. */
  label: string;
}

function isFemale(sex?: string): boolean {
  return (sex || '').toLowerCase() === 'female';
}

/** Класс WAF по весу и полу (Senior; Masters/Junior/Youth — те же границы, свой зачёт). */
export function wafSeniorClassFor(bwKg: number, sex?: string): WafSeniorClassInfo {
  const bw = wafNormalizeBodyWeightKg(bwKg);
  const fem = isFemale(sex);
  const classes = wafClassesFor(fem ? 'female' : 'male', 'senior');
  const tag = fem ? 'Ж' : 'М';
  let lastClosed: number | null = null;
  for (const c of classes) {
    if (c === 'open') break;
    lastClosed = c;
    if (bw <= c) {
      const toNext = Math.round((c - bw) * 10) / 10;
      return { cls: String(c), limit: c, toNext: toNext > 0 ? toNext : 0, label: `${tag}-${c}` };
    }
  }
  // Открытая категория: контракт норм-таблицы — '110+'/'90+' (в каноне подпись '+110'/'+90').
  const open = lastClosed != null ? `${lastClosed}+` : 'Open';
  return { cls: open, limit: null, toNext: null, label: `${tag}-${open}` };
}

export interface ArmliftNorm {
  implement: string;
  /** Мировой ориентир (кг) или null (Excalibur — классовая таблица SAR, к числу не сводится). */
  wrKg: number | null;
  /** Подпись-источник для UI. */
  source: string;
  /** true → внутренний ориентир хаба, не норма федерации. */
  internal: boolean;
}

/** Нормы снарядов армлифтинга по полу (через существующий PLATFORM_WR + RT-канон). */
export function armliftNormsFor(sex?: string): ArmliftNorm[] {
  const sx = isFemale(sex) ? 'female' : 'male';
  return [
    { implement: 'rolling_thunder', wrKg: getRtWorldClass(sx), source: 'IronMind WR', internal: false },
    { implement: 'apollon_axle', wrKg: platformWrFor('apollon_axle', sx), source: 'Apollon WR', internal: false },
    { implement: 'saxon_bar', wrKg: platformWrFor('saxon_bar', sx), source: 'Saxon-ориентир', internal: true },
    { implement: 'pinch_block', wrKg: null, source: 'норма 10 с (внутренний ориентир)', internal: true },
    { implement: 'excalibur', wrKg: null, source: 'норматив SAR по весовой (ред. 01.07.2025)', internal: false },
  ];
}

/** % от WR (null — нет числового ориентира). */
export function normPct(valueKg: number, wrKg: number | null): number | null {
  if (!Number.isFinite(valueKg) || valueKg <= 0 || wrKg == null || wrKg <= 0) return null;
  return Math.round((valueKg / wrKg) * 1000) / 10;
}
