/**
 * armlifting-diagnostics.engine.ts — диагностика армлифтинга (PRO-3 W-AL + PRO-4).
 * Отдельный дом снарядов: раньше жили гостем в табе «Хват» арм-хаба.
 * PRO-4: честные WR (A1), pinch кг+сек (A2), Silver Bullet (A3), L/R (A7),
 * новые снаряды фактом без % (A6), раздельный avg (A9), тренд/рецепт (A10).
 * Без выдуманных чисел: WR — существующий PLATFORM_WR (`arm-platform`, сверено 2026-12-19
 * с IronMind live: RT Тюкалов 130.5/2013 и Гайдученко 77.2/2012, Apollon Майерско
 * 237.5/Гайдученко 137.9, Hub Толонен 44.80/Кулагина 28.51, IronMind Block
 * 51.40/31.55 — отдельный имплемент ironmind_block), pinch-сек/CoC/Silver —
 * внутренние ориентиры, несверенные снаряды — факт без %.
 * Оговорка: женский RT — IronMind WR 77.2 (Гайдученко 22.09.2012); AUSA W80+
 * Hafsa Mason 80.0 (21.08.2024) — классовый лидерборд, не абсолютный WR;
 * подпись показывает оба факта.
 */
import { platformWrFor, platformWrRef, planAttempts, COC_ORDINAL_KG } from './arm-platform.engine';

/** Женский RT: IronMind WR 77.2 (Гайдученко 22.09.2012, live 2026-12-19);
 * AUSA W80+ Hafsa Mason 80.0 (21.08.2024) — классовый лидерборд, не WR. */
function wrHolderNote(sex: ArmliftSex): string {
  return sex === 'female'
    ? 'Ж Гайдученко 77.2, 22.09.2012 (AUSA W80+ Hafsa Mason 80.0, 21.08.2024 — классовый лидерборд, не WR)'
    : 'Тюкалов 130.5, 30.06.2013';
}
export type ArmliftSex = 'male' | 'female';

export interface ArmliftInput {
  rtKg?: number;
  /** PRO-4 A7: по-рукам (приоритетнее общего rtKg). */
  rtL?: number;
  rtR?: number;
  axleKg?: number;
  axleImpl?: string; // 'saxon' | 'apollon'
  pinchSec?: number;
  /** PRO-4 A2: силовой щипок в кг (турнирный), отдельно от удержания. */
  pinchKg?: number;
  /** D13: щипок по рукам (приоритетнее общего pinchKg). */
  pinchL?: number;
  pinchR?: number;
  cocLevel?: number; // 0 Trainer, 1 №1 140lb, 1.5, 2, 2.5, 3 280lb
  /** PRO-4 A3: удержание Silver Bullet (с) + гриппер. */
  silverSec?: number;
  silverGripper?: string; // '2' | '3' | '4'
  excalKg?: number;
  hubKg?: number;
  /** PRO-4 A7: хаб по-рукам. */
  hubL?: number;
  hubR?: number;
  /** PRO-4 A6: хиты 2025–2026 — факт без % до сверки с лидербордами. */
  raptorKg?: number;
  crushKg?: number;
  clockKg?: number;
  anvilKg?: number;
  saxonMedleyKg?: number;
  sex?: string;
}

export interface ArmliftRow {
  implement: string;
  label: string;
  display: string;
  /** % от WR/ориентира или null (Excalibur/несверенные/Silver — нет числа). */
  scorePct: number | null;
  /** true → внутренний ориентир хаба, не норма федерации. */
  internal: boolean;
  level: 'none' | 'base' | 'comp' | 'elite';
  attempts: number[];
  note: string;
}

export interface ArmliftingReport {
  rows: ArmliftRow[];
  filled: number;
  /** Худший снаряд среди ВСЕХ оценённых (совместимость; включает ориентиры). */
  weakest: string | null;
  /** PRO-4 A9: худший среди %WR (без ориентиров). */
  weakestWr: string | null;
  /** Среднее % по оценённым снарядам (legacy: все scored; = avgWr+internal вперемешку). */
  avgPct: number | null;
  /** PRO-4 A9: среднее только по %WR (без ориентиров). */
  avgWrPct: number | null;
  /** PRO-4 A9: среднее только по внутренним ориентирам. */
  avgInternalPct: number | null;
  /** PRO-4 A7: асимметрия RT/Hub в % (|R−L|/max), null — нет пары. */
  rtAsymPct: number | null;
  hubAsymPct: number | null;
  /** D13: асимметрия щипка L/R в %. */
  pinchAsymPct: number | null;
  totalKg: number;
  verdict: string;
  /** PRO-4 A10: рецепт по слабейшему (строки CoC FAQ / pinch-протокола, без новой математики). */
  prescription: string;
  /** Источник нормативной базы (честная подпись, без выдуманных перцентилей). */
  normSource: string;
}

const IMPLEMENT_LABEL: Record<string, string> = {
  rolling_thunder: 'Rolling Thunder',
  rolling_thunder_L: 'RT левая',
  rolling_thunder_R: 'RT правая',
  apollon_axle: 'Apollon Axle',
  saxon_bar: 'Saxon Bar',
  pinch_block: 'Pinch-блок кг',
  pinch_block_L: 'Pinch левая',
  pinch_block_R: 'Pinch правая',
  ironmind_block: 'IronMind Block',
  pinch_hold: 'Pinch-удержание',
  coc_gripper: 'CoC гриппер',
  silver_bullet: 'Silver Bullet',
  excalibur: 'Excalibur 50мм',
  hub: 'IronMind Hub',
  hub_L: 'Hub левая',
  hub_R: 'Hub правая',
  raptor_175: 'Raptor 1.75"',
  country_crush: 'Country Crush 2"',
  grandfather_clock: 'Grandfather Clock',
  anvil: 'Anvil (SSE)',
  saxon_medley: 'Saxon 2×5 medley',
};

/** Русские подписи уровня и пола для HTML/CSV-экспорта (значения полей не меняем). */
const ARMLIFT_ROW_LEVEL_RU: Record<string, string> = {
  none: 'факт',
  base: 'базовый',
  comp: 'соревновательный',
  elite: 'элита',
};
const ARMLIFT_SEX_RU: Record<string, string> = { male: 'мужской', female: 'женский' };

function lvlOf(pct: number | null): ArmliftRow['level'] {
  if (pct == null) return 'none';
  if (pct >= 90) return 'elite';
  if (pct >= 70) return 'comp';
  return 'base';
}

/**
 * CoC-уровень → % от плоскости сертификации (IronMind No.3 = 280 lb).
 * Проценты считаются от официальной poundage-лестницы `COC_ORDINAL_KG`
 * (IronMind/Wikipedia) — это ЕДИНСТВЕННАЯ опубликованная шкала, близость
 * ступеней в кг видна пользователю, «эквивалент 55 кг» выдуман.
 * Аудит 2026-10 было→стало: ступени ≥3 все давали 100%, т.е. закрывший CoC №4
 * (сделали это единицы) получал ту же оценку, что и закрывший №3.
 */
export function cocLevelToPct(level: number): number | null {
  if (!Number.isFinite(level) || level < 0) return null;
  // Уровень 0 = Trainer (см. ArmliftInput.cocLevel): в COC_ORDINAL_KG ключ —
  // 'trainer', а не '0'; берём существующую константу, вес не дублируем.
  const key = level === 0 ? 'trainer' : String(level);
  const kg = COC_ORDINAL_KG[key];
  if (kg == null) {
    // Нецелая ступень между опубликованными — честная оценка интерполяцией.
    if (level > 0 && level < 4) {
      const lo = Math.floor(level * 2) / 2;
      const hi = Math.ceil(level * 2) / 2;
      const a = COC_ORDINAL_KG[String(lo)];
      const b = COC_ORDINAL_KG[String(hi)];
      if (a != null && b != null) {
        const t = (level - lo) / (hi - lo || 1);
        return Math.round(((a + (b - a) * t) / COC_ORDINAL_KG['3']) * 1000) / 10;
      }
    }
    return null;
  }
  return Math.round((kg / COC_ORDINAL_KG['3']) * 1000) / 10;
}

function pctOf(valueKg: number, wrKg: number): number {
  // 14.10.2026: знаменатель 0 (неизвестный снаряд) больше не даёт Infinity/NaN.
  if (!(wrKg > 0) || !Number.isFinite(valueKg) || valueKg <= 0) return 0;
  return Math.round((valueKg / wrKg) * 1000) / 10;
}

/** Note-строка знаменателя из канона (было: три шаблона с числами, продублированными
 * из PLATFORM_WR вручную — правка таблицы молча расходилась с текстом). */
function wrNoteFor(impl: string, wrKg: number, internal: boolean): string {
  const ref = platformWrRef(impl);
  if (!internal && ref) return `WR ${wrKg} кг (${ref})`;
  return internal ? `внутренний ориентир ${wrKg} кг (${ref || 'шкала хаба'})` : `WR ${wrKg} кг`;
}

/**
 * Опорные времена CoC Silver Bullet (IronMind live, сверено 2026-12-19:
 * https://ironmind.com/product-info/certification/coc-silver-bullet/rules-and-world-records/):
 * М №3 — Dmitriy Suhovarov 58.53 с, 14.05.2016 (действующий WR);
 * М №4 — Tanner Merkle 30.98 с, 27.01.2019 (действующий WR);
 * Ж №2 — Lyudmila Gaiduchenko 47.17 с, 17.11.2026 (действующий WR; прошлый WR —
 * Amy Wattles 45.42 с, 26.01.2014, и 45.42 остаётся лидербордом AUSA Women #2).
 * Аудит 2026-10 было→стало: стояли «№3 ~55.6с (Суховаров 2017)» и
 * «№4 ~7.2с (Суховаров 2017)» — ни число, ни год, ни атлет №4 не сходились
 * с официальной таблицей; пользователю показывали неверные рекорды.
 */
export function silverRefNote(gripper: string): string {
  const g = String(gripper || '3');
  if (g === '4') return 'WR М №4 30.98 с (Таннер Меркл, 27.01.2019) — ориентир, лидерборд IronMind';
  if (g === '2')
    return 'WR Ж №2 47.17 с (Людмила Гайдученко, 17.11.2026) — ориентир, лидерборд IronMind (прошлый WR — Эми Уоттлз 45.42, 26.01.2014; AUSA — 45.42)';
  return 'WR М №3 58.53 с (Дмитрий Суховаров, 14.05.2016) — ориентир, лидерборд IronMind';
}

function asymPct(l: number | null, r: number | null): number | null {
  if (l == null || r == null) return null;
  const m = Math.max(l, r);
  if (!(m > 0)) return null;
  return Math.round((Math.abs(r - l) / m) * 1000) / 10;
}

/** PRO-4 A10: рецепт по слабейшему снаряду (только строки, без математики). */
export function prescriptionForWeakest(weakest: string | null): string {
  if (!weakest) return '';
  if (weakest.startsWith('rolling_thunder') || weakest === 'apollon_axle') {
    return 'Support отстаёт: толстый гриф/RT-объём первым в неделе, crush и pinch после (приоритет IronMind).';
  }
  if (
    weakest === 'saxon_bar' ||
    weakest === 'pinch_block' ||
    weakest === 'ironmind_block' ||
    weakest.startsWith('ironmind_block_') ||
    weakest === 'pinch_hold' ||
    weakest === 'hub' ||
    weakest.startsWith('hub_') ||
    weakest === 'raptor_175' ||
    weakest === 'country_crush' ||
    weakest === 'grandfather_clock' ||
    weakest === 'anvil' ||
    weakest === 'saxon_medley'
  ) {
    return 'Pinch отстаёт: plate pinch 3×20–30 с, 2–3×/нед, шаг +2.5–5% в 1–2 нед (ожидание +15–30% за 8–12 нед).';
  }
  if (weakest === 'coc_gripper' || weakest === 'silver_bullet') {
    return 'Crush отстаёт: warm 10–12 → work 5–7 до отказа 1–3 сета → challenge частички/негативы/холды, 2–3×/нед (CoC FAQ).';
  }
  if (weakest === 'excalibur') {
    return 'Excalibur — факт без %: сверься с классовой таблицей SAR своей весовой, добивка support+pinch.';
  }
  return '';
}

/** PRO-4 A8: чек-лист «замер по правилам» (5 чеков IronMind). */
export function assessLiftRules(checks: Array<boolean | undefined>): { official: boolean; note: string } {
  const arr = Array.isArray(checks) ? checks.slice(0, 5) : [];
  while (arr.length < 5) arr.push(undefined);
  if (arr.some((c) => c === false)) {
    return { official: false, note: 'замер тренировочный, не зачётный (есть «нет» в чек-листе правил)' };
  }
  if (arr.every((c) => c === true)) {
    return { official: true, note: 'замер по правилам (оригинал, DOH, без лямок/hook, мел+протирка, калибровка)' };
  }
  return { official: false, note: 'чек-лист правил не заполнен — замер тренировочный' };
}

export interface LiftTrendPoint {
  implement: string;
  deltaKg: number;
  deltaPct: number;
  firstKg: number;
  lastKg: number;
  n: number;
}

/** PRO-4 A10: тренд по журналу (первые ≤3 успеха vs последние ≤3). Чистая функция. */
export function liftTrendFromLog(
  log: Array<{ implement?: string; weightKg?: number; success?: boolean }>,
): LiftTrendPoint[] {
  const by: Record<string, number[]> = {};
  for (const e of log || []) {
    if (!e || e.success !== true) continue;
    const w = Number(e.weightKg);
    if (!Number.isFinite(w) || w <= 0) continue;
    const k = String(e.implement || 'rolling_thunder');
    (by[k] ||= []).push(w);
  }
  const out: LiftTrendPoint[] = [];
  for (const [implement, arr] of Object.entries(by)) {
    if (arr.length < 2) continue;
    const head = arr.slice(0, 3);
    const tail = arr.slice(-3);
    const first = head.reduce((s, v) => s + v, 0) / head.length;
    const last = tail.reduce((s, v) => s + v, 0) / tail.length;
    const deltaKg = Math.round((last - first) * 10) / 10;
    const deltaPct = first > 0 ? Math.round(((last - first) / first) * 1000) / 10 : 0;
    out.push({
      implement,
      deltaKg,
      deltaPct,
      firstKg: Math.round(first * 10) / 10,
      lastKg: Math.round(last * 10) / 10,
      n: arr.length,
    });
  }
  return out;
}

export function buildArmliftingReport(input: ArmliftInput): ArmliftingReport {
  const sex: ArmliftSex = (input.sex || '').toLowerCase() === 'female' ? 'female' : 'male';
  const rows: ArmliftRow[] = [];
  const num = (v: number | undefined): number | null => (v != null && Number.isFinite(v) && v > 0 ? v : null);

  // RT: по-рукам приоритетнее общего (A7)
  const rtL = num(input.rtL);
  const rtR = num(input.rtR);
  const rtAsymPct = asymPct(rtL, rtR);
  if (rtL != null || rtR != null) {
    const wr = platformWrFor('rolling_thunder', sex);
    const push = (v: number | null, impl: string) => {
      if (v == null) return;
      const p = pctOf(v, wr);
      rows.push({
        implement: impl,
        label: IMPLEMENT_LABEL[impl] || impl,
        display: `${v} кг`,
        scorePct: p,
        internal: false,
        level: lvlOf(p),
        attempts: planAttempts(v),
        note: wrNoteFor(impl, wr, false) + (impl.startsWith('rolling_thunder') ? ` · ${wrHolderNote(sex)}` : ''),
      });
    };
    push(rtL, 'rolling_thunder_L');
    push(rtR, 'rolling_thunder_R');
  } else {
    const rt = num(input.rtKg);
    if (rt != null) {
      const wr = platformWrFor('rolling_thunder', sex);
      const p = pctOf(rt, wr);
      rows.push({
        implement: 'rolling_thunder',
        label: IMPLEMENT_LABEL.rolling_thunder,
        display: `${rt} кг`,
        scorePct: p,
        internal: false,
        level: lvlOf(p),
        attempts: planAttempts(rt),
        note: wrNoteFor('rolling_thunder', wr, false) + ` · ${wrHolderNote(sex)}`,
      });
    }
  }
  const ax = num(input.axleKg);
  if (ax != null) {
    const apollon = (input.axleImpl || 'saxon') === 'apollon';
    const impl = apollon ? 'apollon_axle' : 'saxon_bar';
    const wr = platformWrFor(impl, sex);
    const p = pctOf(ax, wr);
    rows.push({
      implement: impl,
      label: IMPLEMENT_LABEL[impl],
      display: `${ax} кг`,
      scorePct: p,
      internal: !apollon,
      level: lvlOf(p),
      attempts: planAttempts(ax),
      note: apollon
        ? wrNoteFor('apollon_axle', wr, false)
        : `${wrNoteFor('saxon_bar', wr, true)} (сверяется с Saxon 3"×4" лидербордом)`,
    });
  }
  // Pinch кг отдельно от удержания (A2 + добивка): щипковые блоки различаются
  // шириной/высотой/1H-2H и по федерациям (Gods of Grip 2024–2025), поэтому 80/45 —
  // внутренний ориентир хаба, в avgWR не входит. Действующий WR канонического
  // IronMind Block (live 2026-12-19): М 51.40 Толонен 09.06.2018 /
  // Ж 31.55 Робертс 13.05.2017 — отдельный имплемент ironmind_block (идёт в
  // note-строку, чтобы «80» не выглядело рекордом).
  // Pinch: по-рукам приоритетнее общего (D13, прецедент RT/Hub A7)
  const pinchL = num(input.pinchL);
  const pinchR = num(input.pinchR);
  const pinchAsymPct = asymPct(pinchL, pinchR);
  const pinchNote = (wr: number): string => wrNoteFor('pinch_block', wr, true);
  if (pinchL != null || pinchR != null) {
    const wr = platformWrFor('pinch_block', sex);
    const push = (v: number | null, impl: string) => {
      if (v == null) return;
      const p = pctOf(v, wr);
      rows.push({
        implement: impl,
        label: IMPLEMENT_LABEL[impl] || impl,
        display: `${v} кг`,
        scorePct: p,
        internal: true,
        level: lvlOf(p),
        attempts: planAttempts(v),
        note: pinchNote(wr),
      });
    };
    push(pinchL, 'pinch_block_L');
    push(pinchR, 'pinch_block_R');
  } else {
    const pinchKg = num(input.pinchKg);
    if (pinchKg != null) {
      const wr = platformWrFor('pinch_block', sex);
      const p = pctOf(pinchKg, wr);
      rows.push({
        implement: 'pinch_block',
        label: IMPLEMENT_LABEL.pinch_block,
        display: `${pinchKg} кг`,
        scorePct: p,
        internal: true,
        level: lvlOf(p),
        attempts: planAttempts(pinchKg),
        note: pinchNote(wr),
      });
    }
  }
  const pin = num(input.pinchSec);
  if (pin != null) {
    const pct = Math.round((pin / 15) * 1000) / 10;
    rows.push({
      implement: 'pinch_hold',
      label: IMPLEMENT_LABEL.pinch_hold,
      display: `${pin} с`,
      scorePct: pct,
      internal: true,
      level: lvlOf(pct),
      attempts: [],
      note: 'норма 15 с (внутренний ориентир, в avgWR не входит)',
    });
  }
  // cocLevel: 0 — валидный Trainer (см. ArmliftInput), поэтому не num() (>0 отбросил бы).
  const cocRaw = input.cocLevel;
  const coc = cocRaw != null && Number.isFinite(Number(cocRaw)) && Number(cocRaw) >= 0 ? Number(cocRaw) : null;
  if (coc != null) {
    const pct = cocLevelToPct(coc);
    rows.push({
      implement: 'coc_gripper',
      label: IMPLEMENT_LABEL.coc_gripper,
      display: coc === 0 ? 'Trainer (0)' : `№${coc}`,
      scorePct: pct,
      internal: true,
      level: lvlOf(pct),
      attempts: [],
      note: `ступени IronMind (0 = Trainer · No.3 = 280 lb ≈ 127 кг — плоскость сертификации); poundage-оценка, не замер`,
    });
  }
  // Silver Bullet — время отдельно (A3 + добивка: опорные времена IronMoney/APL)
  const sil = num(input.silverSec);
  if (sil != null) {
    const grip = String(input.silverGripper || '3');
    rows.push({
      implement: 'silver_bullet',
      label: IMPLEMENT_LABEL.silver_bullet,
      display: `${sil} с (№${grip})`,
      scorePct: null,
      internal: true,
      level: 'none',
      attempts: [],
      note: `Silver Bullet: ${silverRefNote(grip)}`,
    });
  }
  // Hub: по-рукам приоритетнее (A7)
  const hubL = num(input.hubL);
  const hubR = num(input.hubR);
  const hubAsymPct = asymPct(hubL, hubR);
  if (hubL != null || hubR != null) {
    const wr = platformWrFor('hub', sex);
    const push = (v: number | null, impl: string) => {
      if (v == null) return;
      const p = pctOf(v, wr);
      rows.push({
        implement: impl,
        label: IMPLEMENT_LABEL[impl] || impl,
        display: `${v} кг`,
        scorePct: p,
        internal: false,
        level: lvlOf(p),
        attempts: planAttempts(v),
        note: wrNoteFor(impl, wr, false),
      });
    };
    push(hubL, 'hub_L');
    push(hubR, 'hub_R');
  } else {
    const hub = num(input.hubKg);
    if (hub != null) {
      const wr = platformWrFor('hub', sex);
      const p = pctOf(hub, wr);
      rows.push({
        implement: 'hub',
        label: IMPLEMENT_LABEL.hub,
        display: `${hub} кг`,
        scorePct: p,
        internal: false,
        level: lvlOf(p),
        attempts: planAttempts(hub),
        note: wrNoteFor('hub', wr, false),
      });
    }
  }
  const ex = num(input.excalKg);
  if (ex != null) {
    rows.push({
      implement: 'excalibur',
      label: IMPLEMENT_LABEL.excalibur,
      display: `${ex} кг`,
      scorePct: null,
      internal: false,
      level: 'none',
      attempts: planAttempts(ex),
      note: 'открытый класс ЧМ APL 2017: М125/Ж83; норматив SAR по весовой (ред. 01.07.2025) — к % не сводится',
    });
  }
  // PRO-4 A6: новые снаряды — факт без % (честно, без выдуманных WR)
  const factNoPct = (v: number | null, impl: string, note: string) => {
    if (v == null) return;
    rows.push({
      implement: impl,
      label: IMPLEMENT_LABEL[impl] || impl,
      display: `${v} кг`,
      scorePct: null,
      internal: false,
      level: 'none',
      attempts: planAttempts(v),
      note,
    });
  };
  factNoPct(num(input.raptorKg), 'raptor_175', 'Raptor 1.75": лидерборд Armlifting USA — к % не сводим (факт)');
  factNoPct(num(input.crushKg), 'country_crush', 'Country Crush 2": лидерборд Armlifting USA — к % не сводим (факт)');
  factNoPct(
    num(input.clockKg),
    'grandfather_clock',
    'Grandfather Clock: лидерборд Armlifting USA — к % не сводим (факт)',
  );
  factNoPct(num(input.anvilKg), 'anvil', 'Anvil SSE: лидерборд Armlifting USA — к % не сводим (факт)');
  factNoPct(
    num(input.saxonMedleyKg),
    'saxon_medley',
    'Saxon 2×5 medley: лидерборд Armlifting USA — к % не сводим (факт)',
  );

  const scored = rows.filter((r) => r.scorePct != null);
  const wrScored = scored.filter((r) => !r.internal);
  const intScored = scored.filter((r) => r.internal);
  const avg = (arr: ArmliftRow[]): number | null =>
    arr.length ? Math.round((arr.reduce((s, r) => s + (r.scorePct as number), 0) / arr.length) * 10) / 10 : null;
  let weakest: string | null = null;
  let weakestWr: string | null = null;
  let avgPct: number | null = null;
  let avgWrPct: number | null = null;
  let avgInternalPct: number | null = null;
  if (scored.length) {
    const w = scored.reduce((a, b) => ((b.scorePct as number) < (a.scorePct as number) ? b : a));
    weakest = w.implement;
    avgPct = avg(scored);
  }
  if (wrScored.length) {
    const w = wrScored.reduce((a, b) => ((b.scorePct as number) < (a.scorePct as number) ? b : a));
    weakestWr = w.implement;
    avgWrPct = avg(wrScored);
  }
  avgInternalPct = avg(intScored);
  // PRO-4 A9: тотал — только кг одной природы (секунды/CoC-уровни не суммируем).
  // 14.10.2026 было→стало: при одновременном вводе «RT кг» и «RT левая/правая»
  // в тотал уходили ВСЕ три числа (85+90+95=285), хотя строка снаряда стротся по
  // L/R и общий ввод игнорируется. Теперь тотал считает ту же альтернативу, что и
  // строки: пара рук вытесняет общий замер своего снаряда.
  const kgParts: Array<number | null> = [
    ...(rtL != null || rtR != null ? [rtL, rtR] : [num(input.rtKg)]),
    ax,
    ...(pinchL != null || pinchR != null ? [pinchL, pinchR] : [num(input.pinchKg)]),
    ...(hubL != null || hubR != null ? [hubL, hubR] : [num(input.hubKg)]),
    ex,
    num(input.raptorKg),
    num(input.crushKg),
    num(input.clockKg),
    num(input.anvilKg),
    num(input.saxonMedleyKg),
  ];
  const totalKg = Math.round(kgParts.reduce<number>((s, v) => s + (v || 0), 0) * 10) / 10;
  const prescription = prescriptionForWeakest(weakestWr || weakest);
  let verdict: string;
  if (!rows.length) {
    verdict = 'Введи замеры снарядов — посчитаем %WR и слабейший снаряд';
  } else if (weakest) {
    const w = rows.find((r) => r.implement === weakest)!;
    const wrPart = avgWrPct != null ? ` · WR-среднее ${avgWrPct}% по ${wrScored.length} сн.` : '';
    const intPart = avgInternalPct != null ? ` · ориентиры ${avgInternalPct}%` : '';
    const asymPart = rtAsymPct != null ? ` · RT-асимметрия ${rtAsymPct}%` : '';
    const pinchPart = pinchAsymPct != null ? ` · Pinch-асимметрия ${pinchAsymPct}%` : '';
    verdict = `Отстаёт: ${w.label} (${w.scorePct}%) — бить его. Многоборье: среднее ${avgPct}% по ${scored.length} сн.${wrPart}${intPart}${asymPart}${pinchPart}`;
  } else {
    verdict = `Только факты без % (${rows.map((r) => r.label).join(', ')}) — добавь RT/Hub/Pinch-кг для %WR`;
  }
  return {
    rows,
    filled: rows.length,
    weakest,
    weakestWr,
    avgPct,
    avgWrPct,
    avgInternalPct,
    rtAsymPct,
    hubAsymPct,
    pinchAsymPct,
    totalKg,
    verdict,
    prescription,
    normSource:
      'Нормы: % от WR IronMind/Armlifting USA; уровни base/comp/elite по шкале (WR или ориентира); внутренние ориентиры — хаб',
  };
}

// ── PRO-3 W5c + PRO-4: экспорт вердикта (HTML/CSV) ─────────────────────────

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function csvCell(s: unknown): string {
  const v = String(s ?? '');
  // 26.10.2026: защита от формульной инъекции Excel (паритет с остальными
  // экспортами проекта) — пользовательский текст (failDetail/lmsLabel) начинался
  // с «=…» и выполнялся как формула.
  const safe = /^[=+\-@]/.test(v) ? "'" + v : v;
  return /[",\n;]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

/** BOM для Excel (явный код, без невидимых литералов — прецедент arm-diagnostics-export). */
const EXCEL_BOM = String.fromCharCode(65279);

export interface ArmliftExportData {
  date: string;
  sex: string;
  report: ArmliftingReport;
  /** PRO-4: лесенка last-man-standing по слабейшему кг-снаряду (опционально). */
  lmsAttempts?: number[];
  lmsLabel?: string;
  /** PRO-5: диагноз движений + коррекция (опционально, старые вызовы целы). */
  diagTitle?: string;
  diagCorrections?: string[];
  diagSpec?: string[];
  /** PRO-6 M9: строки движения (фаза/попытки/рука/кривая/условия/видео/боль). */
  diagExtra?: string[];
}

export function buildArmliftingHtml(data: ArmliftExportData): string {
  const r = data.report;
  const rows = r.rows
    .map(
      (x) =>
        '<tr><td>' +
        esc(x.label) +
        '</td><td>' +
        esc(x.display) +
        '</td><td>' +
        esc(x.scorePct != null ? x.scorePct + '%' : '—') +
        '</td><td>' +
        esc(ARMLIFT_ROW_LEVEL_RU[x.level] || x.level) +
        '</td><td>' +
        esc(x.attempts.length ? x.attempts.join('/') : '—') +
        '</td><td>' +
        esc(x.note) +
        '</td></tr>',
    )
    .join('');
  const body = rows || '<tr><td colspan="6">Замеров нет</td></tr>';
  const head =
    '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Армлифтинг-диагностика ' +
    esc(data.date) +
    '</title><style>body{font-family:system-ui,sans-serif;max-width:960px;margin:0 auto;padding:24px;color:#0f172a}table{border-collapse:collapse;width:100%;font-size:12px}th{background:#0f172a;color:#fff;text-align:left;padding:8px 10px}td{border:1px solid #e2e8f0;padding:7px 10px}.meta{font-size:12px;color:#334155;margin:8px 0}</style></head><body>';
  const avgLine =
    (r.avgWrPct != null ? ' · WR-среднее ' + esc(r.avgWrPct) + '%' : '') +
    (r.avgInternalPct != null ? ' · ориентиры ' + esc(r.avgInternalPct) + '%' : '');
  const meta =
    '<h1>Армлифтинг-диагностика — ' +
    esc(data.date) +
    '</h1><div class="meta">Пол: ' +
    esc(ARMLIFT_SEX_RU[String(data.sex || '').toLowerCase()] || data.sex) +
    ' · снарядов: ' +
    r.filled +
    (r.avgPct != null ? ' · среднее ' + esc(r.avgPct) + '%' : '') +
    avgLine +
    ' · тотал ' +
    esc(r.totalKg) +
    ' кг</div><div class="meta"><b>' +
    esc(r.verdict) +
    '</b></div>' +
    (r.prescription ? '<div class="meta">Рецепт: ' + esc(r.prescription) + '</div>' : '') +
    (data.lmsAttempts && data.lmsAttempts.length
      ? '<div class="meta">Last-man-standing' +
        (data.lmsLabel ? ' (' + esc(data.lmsLabel) + ')' : '') +
        ': ' +
        esc(data.lmsAttempts.join(' → ')) +
        ' (эвристика приложения: шаг 2.5/5 кг; формат события — LMS / Super Series / Worlds medley — уточняйте у организатора)</div>'
      : '') +
    (data.diagTitle ? '<div class="meta"><b>Диагноз движений:</b> ' + esc(data.diagTitle) + '</div>' : '') +
    (data.diagCorrections && data.diagCorrections.length
      ? '<div class="meta">Коррекция: ' + esc(data.diagCorrections.join(' · ')) + '</div>'
      : '') +
    (data.diagSpec && data.diagSpec.length
      ? '<div class="meta">Спец-блок: ' + esc(data.diagSpec.join(' · ')) + '</div>'
      : '') +
    (data.diagExtra && data.diagExtra.length
      ? '<div class="meta">Движение: ' + esc(data.diagExtra.join(' · ')) + '</div>'
      : '');
  const foot =
    '<p class="meta">Скрининг, не диагноз. WR-ориентиры: IronMind/Armlifting USA; pinch-сек/CoC/Silver — внутренние ориентиры хаба; несверенные снаряды — факт без %.</p></body></html>';
  return (
    head +
    meta +
    '<table><thead><tr><th>Снаряд</th><th>Замер</th><th>% WR/ориентира</th><th>Уровень</th><th>Попытки</th><th>Норма</th></tr></thead><tbody>' +
    body +
    '</tbody></table>' +
    foot
  );
}

export function buildArmliftingCsv(data: ArmliftExportData): string {
  const head = 'implement;label;value;wr_pct;level;attempts';
  const lines = data.report.rows.map((x) =>
    [
      IMPLEMENT_LABEL[x.implement] || x.implement,
      x.label,
      x.display,
      x.scorePct ?? '',
      ARMLIFT_ROW_LEVEL_RU[x.level] || x.level,
      x.attempts.join('/'),
    ]
      .map(csvCell)
      .join(';'),
  );
  const verdict = 'verdict;' + csvCell(data.report.verdict);
  const recipe = data.report.prescription ? '\nprescription;' + csvCell(data.report.prescription) : '';
  const lms =
    data.lmsAttempts && data.lmsAttempts.length ? '\nlast_man_standing;' + csvCell(data.lmsAttempts.join('>')) : '';
  const diag = data.diagTitle ? '\ndiagnosis;' + csvCell(data.diagTitle) : '';
  const corr =
    data.diagCorrections && data.diagCorrections.length
      ? '\ncorrections;' + csvCell(data.diagCorrections.join(' | '))
      : '';
  const spec = data.diagSpec && data.diagSpec.length ? '\nspec_block;' + csvCell(data.diagSpec.join(' | ')) : '';
  const movement = data.diagExtra && data.diagExtra.length ? '\nmovement;' + csvCell(data.diagExtra.join(' | ')) : '';
  return (
    EXCEL_BOM + head + '\n' + lines.join('\n') + '\n' + verdict + recipe + lms + diag + corr + spec + movement + '\n'
  );
}
