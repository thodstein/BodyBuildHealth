/**
 * arm-platform.engine.ts — армлифтинг-помост (эпик J PRO-плана).
 *
 * Правила/форматы (сверено 2026-12-19): живой сайт Armlifting USA на 2026-12-19
 * недоступен (зависает ~14.9KB); страницы — Wayback 2026-09-05 + официальные
 * Google Docs / Drive PDF / Sheets live 2026-12-19, плюс IronMind live (RT/Axle/Hub/Block).
 * General LMS: 60с после вызова имени, без лимита попыток в минуту, промах =
 * попыток больше нет; Super Series: «all for max weight in one minute», промах =
 * закончил / ниже нельзя. Симулятор приложения: 3 попытки на снаряд, выбор веса,
 * итог + % от ориентира/WR (числа PLATFORM_WR сверены 2026-12-19; скоринг прежний).
 * Даты журнала — канон core/local-date (26.10.2026 было→стало: UTC-«сегодня»).
 *
 * Источники чисел PLATFORM_WR:
 *  - Rolling Thunder: IronMind WR (live 2026-12-19) M 130.5 (Тюкалов 30.06.2013) /
 *    F 77.2 (Гайдученко 22.09.2012); AUSA Rolling Thunder leaderboard официально
 *    даёт W80+ Hafsa Mason 80.0 (классовый лидерборд, не абсолютный WR) — в
 *    каноне 77.2 (шкала % WR — от IronMind WR); подпись показывает оба факта.
 *  - Apollon Axle: IronMind WR M 237.5 Carl Myerscough 16.12.2022 / F 137.9
 *    Lyudmila Gaiduchenko 02.03.2019; AUSA Axle leaderboard W80+ top 132.5 /
 *    M125+ 237.5 (классовый). Worlds 2026 — отдельный Axle 60мм (2 3/8"):
 *    60с на завершение подъёма после вызова, без пункта miss=eliminate.
 *  - Hub: IronMind WR M 44.80 Harri Tolonen 10.02.2019 / F 28.51 Anzhela Kulagina
 *    20.12.2021; AUSA Traditional Hub leaderboard top 40.8 / 23.0 (классовый).
 *  - IronMind Block (отдельный имплемент `ironmind_block`): IronMind WR
 *    51.40 Harri Tolonen 09.06.2018 / Ж 31.55 Rebecca Roberts 13.05.2017
 *    (live 2026-12-19); обобщённый `pinch_block` 80/45 остаётся внутренним
 *    ориентиром хаба (блоки разной ширины/высоты к одному % не сводятся).
 *  - CoC-ступени — официальная poundage-таблица IronMind (No.3 = 280 lb =
 *    127.0 кг = плоскость сертификации), гриппер в кг не меряется напрямую.
 *  - ВНУТРЕННИЕ ориентиры хаба (`platformIsInternal`, НЕ WR; UI/экспорт
 *    называют их «% ориентира»/«ориентир», не «%WR»):
 *    Saxon 133/70 (AUSA 3"×4" leaderboard top 142.5/83; 2"×5" top 140.6/78 —
 *      классовые; единого абсолютного WR нет);
 *    Grandfather Clock 90/50 (AUSA Rogue GFC leaderboard top 137.2/100.2);
 *    Anvil 30/16 (SSE (Staniewicz) Anvil ≠ Rogue Anvil: AUSA Rogue Anvil
 *      leaderboard top 117.9/90.7; лидерборда SSE Anvil не найдено);
 *    Country Crush 100/55 (AUSA 2" Country Crush leaderboard top 220.4/132.5,
 *      мастер; Myerscough 220.0 — старое «~198» устарело);
 *    CoC 127.0/127.0 (poundage No.3, не WR); Pinch Block 80/45 (см. выше).
 *  - Fat Gripz DOH — официальное событие Super Series Stage 2, но в PLATFORM_WR
 *    его нет: лидерборда/рекордов не найдено (только кг).
 */

import { localIsoDate } from '../../core/local-date';
import { armConsentGranted } from './arm-consent';

export interface PlatformAttempt {
  attempt: number; // 1-3
  weightKg: number;
  success: boolean; // ввод факта
}

export interface PlatformResult {
  implement: string;
  bestKg: number;
  attemptsUsed: number;
  totalScore: number; // сумма лучших по снарядам (для многоборья считает вызывающий)
  worldRecordKg: number;
  wrPct: number; // best/ориентир*100 (WR или внутренний ориентир хаба)
  note: string;
}

/** Мировые ориентиры/внутренние ориентиры хаба: источники и оговорки — в шапке
 *  файла выше (сверка 2026-12-19: IronMind live + Wayback 2026-09-05 + официальные
 *  Docs/PDF/Sheets Armlifting USA). Числовые значения не менялись; `wrRef`
 *  показывает, что именно является WR, а что — ориентиром приложения. */
export const PLATFORM_WR: Record<string, { maleKg: number; femaleKg: number; name: string; wrRef?: string }> = {
  rolling_thunder: {
    maleKg: 130.5,
    femaleKg: 77.2,
    name: 'Rolling Thunder',
    wrRef:
      'IronMind WR: Тюкалов 130.5, 30.06.2013 · Ж Гайдученко 77.2, 22.09.2012 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR)',
  },
  apollon_axle: {
    maleKg: 237.5,
    femaleKg: 137.9,
    name: 'Apollon Axle',
    wrRef:
      'IronMind WR: Майерско 237.5, 16.12.2022 · Ж Гайдученко 137.9, 02.03.2019 (AUSA Axle W80+ top 132.5, M125+ 237.5); Worlds 2026 — отдельный 60мм Axle',
  },
  // внутренний ориентир хаба, НЕ WR: AUSA 3"×4" top 142.5/83, 2"×5" top 140.6/78 (классовые)
  saxon_bar: {
    maleKg: 133,
    femaleKg: 70,
    name: 'Saxon Bar (ориентир)',
    wrRef: 'внутренний ориентир хаба, не WR · AUSA 3"×4" leaderboard top 142.5/83; 2"×5" top 140.6/78 (классовые)',
  },
  hub: {
    maleKg: 44.8,
    femaleKg: 28.51,
    name: 'IronMind Hub',
    wrRef:
      'IronMind WR: Толонен 44.80, 10.02.2019 · Ж Кулагина 28.51, 20.12.2021; AUSA Traditional Hub leaderboard top 40.8/23.0',
  },
  // 80/45 — внутренний ориентир хаба для щипковых блоков РАЗНОЙ ширины/высоты
  // (к % не сводятся). Действующий WR канонического IronMind Block: М 51.40 / Ж 31.55.
  pinch_block: {
    maleKg: 80,
    femaleKg: 45,
    name: 'Pinch Block',
    wrRef:
      'внутренний ориентир хаба, не WR · WR IronMind Block 51.40/31.55 (Толонен 09.06.2018 / Робертс 13.05.2017; отдельный имплемент IronMind Block)',
  },
  // Отдельный имплемент IronMind Block (Blockbuster Pinch Grip Block) — НЕ обобщённый pinch_block 80/45.
  // IronMind live 2026-12-19: WR M 51.40 Harri Tolonen 09.06.2018 / F 31.55 Rebecca Roberts 13.05.2017;
  // AUSA IronMind Block leaderboard top 46.49 Tanner Merkle / 21.1 Christina Petit — ниже WR, классовый.
  ironmind_block: {
    maleKg: 51.4,
    femaleKg: 31.55,
    name: 'IronMind Block',
    wrRef:
      'IronMind WR: Толонен 51.40, 09.06.2018 · Ж Робертс 31.55, 13.05.2017 (live 2026-12-19; AUSA IronMind Block leaderboard top 46.49 Т. Меркл / 21.1 К. Пети — классовый, ниже WR; AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ)',
  },
  // Гриппер в кг не меряется: знаменатель — официальная poundage-оценка No.3 (280 lb),
  // на которой стоит программа сертификации IronMind.
  coc_gripper: {
    maleKg: 127.0,
    femaleKg: 127.0,
    name: 'CoC (No.3 = 280 lb)',
    wrRef: 'внутренний ориентир хаба, не WR · IronMind poundage No.3 = 280 lb ≈ 127.0 кг (оценка, не замер)',
  },
  // AUSA Rogue GFC leaderboard top 137.2/100.2 (классовый) — внутренний ориентир, не WR
  grandfather_clock: {
    maleKg: 90,
    femaleKg: 50,
    name: 'Grandfather Clock (ориентир)',
    wrRef: 'внутренний ориентир хаба, не WR · AUSA Rogue GFC leaderboard top 137.2/100.2 (классовый)',
  },
  // SSE (Staniewicz) Anvil ≠ Rogue Anvil (AUSA Rogue Anvil top 117.9/90.7; SSE Anvil лидерборда нет)
  anvil: {
    maleKg: 30,
    femaleKg: 16,
    name: 'SSE Anvil (ориентир)',
    wrRef:
      'внутренний ориентир хаба, не WR · SSE (Staniewicz) Anvil ≠ Rogue Anvil; AUSA Rogue Anvil leaderboard top 117.9/90.7 (лидерборда SSE Anvil не найдено)',
  },
  // AUSA 2" Country Crush leaderboard top 220.4/132.5 (мастер; Myerscough 220.0) — не WR
  country_crush: {
    maleKg: 100,
    femaleKg: 55,
    name: 'Country Crush 2" (ориентир)',
    wrRef:
      'внутренний ориентир хаба, не WR · AUSA 2" Country Crush leaderboard top 220.4/132.5 (мастер; Myerscough 220.0; старое ~198 устарело)',
  },
};

/**
 * Официальная poundage-лестница CoC (IronMind/Wikipedia): ступень → кг-эквивалент.
 * Рейтинги приблизительные (IronMind сам просит не злоупотреблять ими), но это
 * единственная опубликованная шкала — на ней строится ordinal-оценка.
 */
export const COC_ORDINAL_KG: Record<string, number> = {
  guide: 27.2,
  sport: 36.3,
  trainer: 45.4,
  '0.5': 54.4,
  1: 63.5,
  '1.5': 76.0,
  2: 88.5,
  '2.5': 107.7,
  3: 127.0,
  '3.5': 146.3,
  4: 165.6,
};

/** Плоскость сертификации IronMind — No.3 (280 lb). */
export const COC_CERT_LEVEL = 3;

/** true → снаряд есть в таблице выше (иначе % не считается — без молчаливой подмены). */
export function platformWrKnown(implement: string): boolean {
  return !!PLATFORM_WR[String(implement || '')];
}

/**
 * WR/ориентир в кг. Неизвестный снаряд → 0 (вызывающие обязаны дать «нет %»):
 * раньше молча подставлялся Rolling Thunder, и % чужого снаряда выдавался за RT.
 */
export function platformWrFor(implement: string, sex: string): number {
  const rec = PLATFORM_WR[String(implement || '')];
  if (!rec) return 0;
  return (sex || '').toLowerCase() === 'female' ? rec.femaleKg : rec.maleKg;
}

/** Подпись источника знаменателя (для честных note-строк; пусто — внутренний). */
export function platformWrRef(implement: string): string {
  return PLATFORM_WR[String(implement || '')]?.wrRef || '';
}

/** PRO-4 добивка-3: какие знаменатели — внутренние ориентиры, а не WR (см. шапку). */
const PLATFORM_INTERNAL: Record<string, true> = {
  saxon_bar: true,
  pinch_block: true,
  coc_gripper: true,
  grandfather_clock: true,
  anvil: true,
  country_crush: true,
};

/** true → % считается от внутреннего ориентира хаба, не от мирового рекорда. */
export function platformIsInternal(implement: string): boolean {
  return !!PLATFORM_INTERNAL[String(implement || '')];
}

/** Подпись шкалы для UI/экспорта: «WR» — только для мировых рекордов, внутренние — «ориентир». */
export function platformRefLabel(implement: string): 'WR' | 'ориентир' {
  return platformIsInternal(implement) ? 'ориентир' : 'WR';
}

/** Единица процента для UI/экспорта: «% WR» или «% ориентира» (внутренние шкалы не называем WR). */
export function platformPctUnit(implement: string): '% WR' | '% ориентира' {
  return platformIsInternal(implement) ? '% ориентира' : '% WR';
}

/**
 * Канон лесенницы попыток помоста: opener / вторая / третья в долях лучшего
 * результата. Один источник для хаба, конструктора и плана попыток — раньше
 * хаб считал 92/98/102, а строчки отчёта 90/96/102 (две цифры у одного спортсмена).
 */
export const ATTEMPT_LADDER_PCT = [0.9, 0.96, 1.02] as const;

/** План попыток: opener 90%, second 96%, third 102% от цели (лесенка для зала). */
export function planAttempts(targetKg: number): number[] {
  const t = Number(targetKg);
  if (!Number.isFinite(t) || t <= 0) return [];
  const r = (v: number) => Math.round(v * 2) / 2;
  return ATTEMPT_LADDER_PCT.map((p) => r(t * p));
}

/**
 * PRO-4 A4: лесенка last-man-standing — эвристика приложения:
 * только вверх шагом 2.5/5 кг до цели, вниз нельзя, промах = выбыл.
 * Правила LMS (General Rules, 2026) шаг не фиксируют: 60с после вызова имени,
 * без лимита попыток в минуту, промах = попыток больше нет; Super Series —
 * минимального увеличения нет (хост обязан объявить лимиты, если они есть).
 */
export function planLastManStanding(targetKg: number): number[] {
  const t = Number(targetKg);
  if (!Number.isFinite(t) || t <= 0) return [];
  const step = t >= 100 ? 5 : 2.5;
  const out: number[] = [];
  let w = Math.round(t * 0.85 * 2) / 2;
  if (w < 2.5) w = 2.5;
  let guard = 0;
  while (w < t && guard < 12) {
    out.push(w);
    w = Math.round((w + step) * 2) / 2;
    guard++;
  }
  out.push(Math.round(t * 2) / 2);
  return out;
}

export function scorePlatform(input: {
  implement?: string;
  sex?: string;
  attempts: PlatformAttempt[];
}): PlatformResult {
  const implement = input.implement || 'rolling_thunder';
  const wr = platformWrFor(implement, input.sex || 'male');
  const ok = (input.attempts || []).filter((a) => a.success && Number.isFinite(Number(a.weightKg)));
  const bestKg = ok.length ? Math.max(...ok.map((a) => Number(a.weightKg))) : 0;
  const wrPct = wr > 0 ? Math.round((bestKg / wr) * 1000) / 10 : 0;
  const internal = platformIsInternal(implement);
  const pctUnit = platformPctUnit(implement);
  const suffix = internal ? ' (внутренний ориентир, не WR)' : '';
  return {
    implement,
    bestKg,
    attemptsUsed: (input.attempts || []).length,
    totalScore: bestKg,
    worldRecordKg: wr,
    wrPct,
    note:
      (ok.length === 0
        ? 'Все попытки сорваны — занизить opener до 85%.'
        : wrPct >= 90
          ? `Элита: ${wrPct}${pctUnit}.`
          : wrPct >= 70
            ? `Соревновательный уровень: ${wrPct}${pctUnit}.`
            : `База: ${wrPct}${pctUnit} — работать opener.`) + suffix,
  };
}

/** Ротация снарядов по неделям: support → pinch → crush (цикл 3). */
export function platformRotationForWeek(week: number): 'support' | 'pinch' | 'crush' {
  const pos = (((Math.max(1, Math.round(week)) - 1) % 3) + 3) % 3;
  return pos === 0 ? 'support' : pos === 1 ? 'pinch' : 'crush';
}

const PLATFORM_LOG_KEY = 'he_arm_platform_log';

export interface PlatformLogEntry {
  date: string;
  implement: string;
  weightKg: number;
  success: boolean;
  wrPct: number;
}

/** Журнал попыток помоста (D4): кап 52, устойчив к битому JSON. */
export function loadPlatformLog(): PlatformLogEntry[] {
  if (!armConsentGranted()) return [];
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PLATFORM_LOG_KEY) : null;
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr.filter((e: any) => e && typeof e.date === 'string' && Number.isFinite(Number(e.weightKg))).slice(-52);
  } catch {
    return [];
  }
}

export function savePlatformLogEntryResult(input: {
  implement?: string;
  sex?: string;
  weightKg: number;
  success: boolean;
  dateIso?: string;
}): { log: PlatformLogEntry[]; saved: boolean } {
  if (!armConsentGranted()) return { log: [], saved: false };
  const w = Number(input.weightKg);
  if (!Number.isFinite(w) || w <= 0) return { log: loadPlatformLog(), saved: false };
  const implement = input.implement || 'rolling_thunder';
  const wr = platformWrFor(implement, input.sex || 'male');
  const entry: PlatformLogEntry = {
    date: input.dateIso || localIsoDate(),
    implement,
    weightKg: Math.round(w * 10) / 10,
    success: !!input.success,
    wrPct: wr > 0 ? Math.round((w / wr) * 1000) / 10 : 0,
  };
  const next = [...loadPlatformLog(), entry].slice(-52);
  try {
    localStorage.setItem(PLATFORM_LOG_KEY, JSON.stringify(next));
  } catch {
    // Запись не удалась (квота/приватный режим): возвращаем фактически сохранённый
    // журнал и saved:false — вызывающий видит, что запись не persistнулась.
    return { log: loadPlatformLog(), saved: false };
  }
  return { log: next, saved: true };
}

export function savePlatformLogEntry(input: {
  implement?: string;
  sex?: string;
  weightKg: number;
  success: boolean;
  dateIso?: string;
}): PlatformLogEntry[] {
  return savePlatformLogEntryResult(input).log;
}
