/**
 * arm-implement-ladder.engine.ts — TOP T3: лестница инвентаря + нормы.
 *
 * Источники (сверено 2026-12-19): живой сайт Armlifting USA на 2026-12-19
 * недоступен (зависает ~14.9KB); страницы — Wayback-снимки 2026-09-05 +
 * прилинкованные официальные Google Docs / Drive PDF / Sheets live 2026-12-19;
 * IronMind live 2026-12-19: RT WR M 130.5 / F 77.2 (Гайдученко 22.09.2012);
 * AUSA Rolling Thunder leaderboard официально даёт W80+ Hafsa Mason 80.0
 * (классовый лидерборд, не абсолютный WR) — в каноне LADDER_WR 77.2 (как в
 * PLATFORM_WR); Apollon Axle WR 237.5/137.9, Hub WR 44.80/28.51; IronMind
 * Block WR 51.40/31.55 — отдельный имплемент, не ступень лестницы; Fat Gripz
 * DOH — официальное событие Super Series Stage 2, но рекордов/лидерборда нет.
 * ВАЖНО: кроме RT, ступени LADDER_WR — пороговые ориентиры приложения, а не WR
 * (Apollon 210 — устаревший порог, не WR; Saxon и Hub — внутренние ориентиры).
 *
 * Лестница: fat_gripz → rolling_thunder → apollon_axle → saxon_bar/pinch_block
 * → hub → coc_bullet (support → pinch → crush).
 */

export type LadderRung =
  'fat_gripz' | 'rolling_thunder' | 'apollon_axle' | 'saxon_bar' | 'pinch_block' | 'hub' | 'coc_bullet';

export const IMPLEMENT_LADDER: LadderRung[] = [
  'fat_gripz',
  'rolling_thunder',
  'apollon_axle',
  'saxon_bar',
  'pinch_block',
  'hub',
  'coc_bullet',
];

export const LADDER_RU: Record<LadderRung, string> = {
  fat_gripz: 'Fat Gripz (стартер)',
  rolling_thunder: 'Rolling Thunder 60мм',
  apollon_axle: 'Apollon Axle 2″ (51 мм)',
  saxon_bar: 'Saxon Bar 3"×4"',
  pinch_block: 'Pinch Block',
  hub: 'IronMind Hub',
  coc_bullet: 'CoC Silver Bullet (сек)',
};

export const LADDER_GRIP: Record<LadderRung, 'support' | 'pinch' | 'crush' | 'hub'> = {
  fat_gripz: 'support',
  rolling_thunder: 'support',
  apollon_axle: 'support',
  saxon_bar: 'pinch',
  pinch_block: 'pinch',
  hub: 'hub',
  coc_bullet: 'crush',
};

/**
 * Опорные ориентиры лестницы (муж/жен, кг; Silver Bullet — секунды).
 *
 * ВНИМАНИЕ (честность шкал, P2-13): это НЕ единая WR-таблица помоста.
 *  - `rolling_thunder` — IronMind WR: M 130.5 (Тюкалов 2013) / F 77.2 (Гайдученко 2012);
 *    в LADDER_WR F 77.2 (как в PLATFORM_WR); AUSA Rolling Thunder leaderboard официально
 *    даёт W80+ Hafsa Mason 80.0 (классовый лидерборд, не абсолютный WR; см. PLATFORM_WR);
 *  - `apollon_axle` 210/110 — устаревший порог приложения, НЕ WR: действующий
 *    IronMind WR 237.5 (M) / 137.9 (F);
 *  - `saxon_bar` 100/55 и `hub` 25/14 — внутренние пороги приложения, НЕ WR:
 *    AUSA 3"×4" Saxon leaderboard top 142.5/83, 2"×5" top 140.6/78 (классовые),
 *    IronMind Hub WR 44.80/28.51;
 *  - `pinch_block`, `coc_bullet` — пороговые/исторические ориентиры приложения
 *    (другие снаряды и ширина, чем в PLATFORM_WR). Для процентов помоста
 *    сверяйтесь с PLATFORM_WR.
 */
export const LADDER_SCALE_NOTE =
  'Лестница: RT — IronMind WR M 130.5 / F 77.2 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR; в LADDER_WR F 77.2); остальные ступени — пороговые ориентиры приложения, а не WR (Apollon 210 — устаревший порог; действующий IronMind WR 237.5/137.9; Saxon и Hub — внутренние ориентиры).';

export const LADDER_WR: Record<LadderRung, { male: number; female: number; unit: 'kg' | 'sec' }> = {
  fat_gripz: { male: 0, female: 0, unit: 'kg' }, // стартер без WR/лидерборда
  // IronMind WR M 130.5 / F 77.2 (Гайдученко 22.09.2012, live 2026-12-19);
  // AUSA W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR
  rolling_thunder: { male: 130.5, female: 77.2, unit: 'kg' },
  // устаревший порог приложения, НЕ WR; IronMind WR 237.5 / 137.9
  apollon_axle: { male: 210, female: 110, unit: 'kg' },
  // внутренний ориентир приложения, НЕ WR; AUSA 3"×4" 142.5/83, 2"×5" 140.6/78 (классовые)
  saxon_bar: { male: 100, female: 55, unit: 'kg' },
  // порог приложения; канонический IronMind Block WR 51.40/31.55 — отдельный имплемент ironmind_block (см. PLATFORM_WR)
  pinch_block: { male: 60, female: 32, unit: 'kg' },
  // внутренний ориентир приложения, НЕ WR; IronMind Hub WR 44.80 / 28.51
  hub: { male: 25, female: 14, unit: 'kg' },
  // порог приложения по секундам, НЕ WR
  coc_bullet: { male: 60, female: 30, unit: 'sec' },
};

/** Порог перехода на следующую ступень (доля от WR/норматива, консервативно). */
const PROMOTE_PCT: Record<LadderRung, number> = {
  fat_gripz: 0, // переход по технике, не по весу
  rolling_thunder: 0.55,
  apollon_axle: 0.5,
  saxon_bar: 0.5,
  pinch_block: 0.5,
  hub: 0.5,
  coc_bullet: 0.6,
};

function normRung(v: unknown): LadderRung | null {
  const s = String(v || '').toLowerCase();
  return (IMPLEMENT_LADDER as string[]).includes(s) ? (s as LadderRung) : null;
}

/** Метка опорной шкалы ступени: RT — WR, остальные — ориентир приложения (не WR). */
export function ladderRefLabel(rung: string): string {
  const r = normRung(rung);
  if (!r || r === 'fat_gripz') return '';
  return r === 'rolling_thunder' ? 'WR' : 'ориентира';
}

/** % от опорного значения ступени (0–100+, null для стартера без ориентира). */
export function ladderWrPct(rung: string, value: number, sex: string): number | null {
  const r = normRung(rung);
  const v = Number(value);
  if (!r || !Number.isFinite(v) || v <= 0) return null;
  const wr = LADDER_WR[r];
  if (!wr || wr.male <= 0) return null;
  const ref = String(sex || 'male').toLowerCase() === 'female' ? wr.female : wr.male;
  if (!(ref > 0)) return null;
  return Math.round((v / ref) * 1000) / 10;
}

/** Следующая ступень + условие промоушена. */
export function nextImplement(
  current: string,
  value: number,
  sex: string,
): { next: LadderRung | null; ready: boolean; note: string } {
  const r = normRung(current);
  if (!r)
    return {
      next: 'fat_gripz',
      ready: true,
      note: 'Старт лестницы: Two Hand DOH Blue Fat Gripz DL — официальное событие Super Series Stage 2 (в зале: тяги/шраги/сгибания DOH).',
    };
  const idx = IMPLEMENT_LADDER.indexOf(r);
  if (r === 'fat_gripz')
    return {
      next: 'rolling_thunder',
      ready: true,
      note: 'Техника DOH чистая 4 недели → Rolling Thunder (аренда/зал с имплементом).',
    };
  const pct = ladderWrPct(r, value, sex);
  const need = PROMOTE_PCT[r] * 100;
  const next = idx + 1 < IMPLEMENT_LADDER.length ? IMPLEMENT_LADDER[idx + 1] : null;
  if (pct == null || !next) return { next, ready: false, note: `${LADDER_RU[r]}: держите базу, тест раз в мезоцикл.` };
  const refLabel = ladderRefLabel(r) || 'ориентира';
  if (pct >= need)
    return {
      next,
      ready: true,
      note: `${LADDER_RU[r]} ${pct}% ${refLabel} (порог ${need}%) → готов к ${LADDER_RU[next]}.`,
    };
  return {
    next,
    ready: false,
    note: `${LADDER_RU[r]} ${pct}% ${refLabel} — до порога ${need}% оставайтесь, добор объёмом RPE7.`,
  };
}

/** Коэффициент переноса между имплементами (оценка для планирования попыток). */
export function transferFactor(from: string, to: string): number {
  const f = normRung(from);
  const t = normRung(to);
  if (!f || !t) return 1;
  if (f === t) return 1;
  const key = `${f}→${t}`;
  const map: Record<string, number> = {
    'rolling_thunder→apollon_axle': 1.35, // Axle не вращается — выше абсолют
    'apollon_axle→rolling_thunder': 0.7,
    'rolling_thunder→saxon_bar': 0.55,
    'saxon_bar→pinch_block': 0.9,
    'pinch_block→hub': 0.45,
    'fat_gripz→rolling_thunder': 0.8,
  };
  return map[key] ?? 0.8;
}

/** CoC-тройка IronMind (warm/work/challenge) — аддитивно к лестнице имплементов. */
export function cocTripleFor(working: string): {
  warm: string[];
  work: string;
  challenge: string | null;
  note: string;
} {
  const order = ['guide', 'sport', 'trainer', 'pointfive', 'no1', 'no1_5', 'no2', 'no2_5', 'no3', 'no3_5', 'no4'];
  const norm = String(working || 'trainer')
    .toLowerCase()
    .replace(/[\s._-]/g, '');
  const alias: Record<string, string> = {
    guide: 'guide',
    sport: 'sport',
    trainer: 'trainer',
    pointfive: 'pointfive',
    '05': 'pointfive',
    no1: 'no1',
    '1': 'no1',
    no15: 'no1_5',
    '15': 'no1_5',
    no2: 'no2',
    '2': 'no2',
    no25: 'no2_5',
    '25': 'no2_5',
    no3: 'no3',
    '3': 'no3',
    no35: 'no3_5',
    '35': 'no3_5',
    no4: 'no4',
    '4': 'no4',
  };
  const w = alias[norm] || 'trainer';
  const idx = order.indexOf(w);
  const warm = order.slice(Math.max(0, idx - 2), idx);
  const challenge = idx + 1 < order.length ? order[idx + 1] : null;
  return {
    warm,
    work: w,
    challenge,
    note: `CoC: разминка ${warm.join('→') || 'мяч/резина'} 1–2×10–12 → рабочий ${w} 1–3×5–7 в отказ → вызов ${challenge || '—'} партиалы/негативы + эспандеры.`,
  };
}

/** Совет лестницы одной строкой для rationale. */
export function ladderAdvice(current: string, value: number, sex: string): string {
  const n = nextImplement(current, value, sex);
  if (!n.next) return 'Лестница пройдена до CoC Silver Bullet — удержание + специализация.';
  return n.ready ? `Лестница: ${n.note}` : `Лестница: ${n.note}`;
}
