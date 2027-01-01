/**
 * supplement-timeline.engine.ts — R-07: таймлайн добавок по слотам
 * (утро / до / во время / после / вечер / сон), суммарный кофеин и
 * предупреждения безопасности.
 *
 * Дозы и источники — из mix-evidence-doses.engine (EVIDENCE_DOSES, referenceMg);
 * пороги кофеина/цинка/витамина C/омеги/мелатонина — из mix-safety-gates.engine.
 * Новые числа здесь не вводятся: нет эталонной дозы — «по инструкции».
 */
import { evidenceFor, referenceMg, type EvidenceDose } from '../mix-evidence-doses.engine';
import { mixSafetyGates } from '../mix-safety-gates.engine';

export type TimelineSlotId = 'morning' | 'pre' | 'intra' | 'post' | 'evening' | 'sleep';

export interface TimelineSlot {
  id: 'morning' | 'pre' | 'intra' | 'post' | 'evening' | 'sleep';
  label: string;
  items: {
    id: string;
    name: string;
    dose: string;
    note: string;
    source?: string;
    caffeineMg?: number;
  }[];
}

export interface SupplementTimelineResult {
  slots: TimelineSlot[];
  totalCaffeineMg: number;
  caffeineWarning: string | null;
  notes: string[];
}

const SLOT_ORDER: TimelineSlotId[] = ['morning', 'pre', 'intra', 'post', 'evening', 'sleep'];

const SLOT_LABEL: Record<TimelineSlotId, string> = {
  morning: 'Утро',
  pre: 'До тренировки',
  intra: 'Во время тренировки',
  post: 'После тренировки',
  evening: 'Вечер',
  sleep: 'Перед сном',
};

const DISCLAIMER = 'Не медицинская рекомендация; учитывайте инструкции и противопоказания.';
const EMPTY_MESSAGE = 'Выберите добавки/микс — таймлайн появится';

interface KnownSupplement {
  name: string;
  slot: TimelineSlotId;
  timing: string;
}

/**
 * Названия и слоты для известных добавок. Сами дозы берутся только из
 * EVIDENCE_DOSES; здесь нет числовых доз (кроме текстовых подсказок тайминга).
 */
const KNOWN: Record<string, KnownSupplement> = {
  caffeine: { name: 'Кофеин', slot: 'pre', timing: 'За 30–60 мин до тренировки; не позднее 8 ч до сна.' },
  creatine: {
    name: 'Креатин',
    slot: 'morning',
    timing: 'Ежедневно; время приёма не критично (главное — регулярность).',
  },
  citrulline: { name: 'Цитруллин', slot: 'pre', timing: 'За 30–60 мин до тренировки.' },
  beta_alanine: {
    name: 'Бета-аланин',
    slot: 'pre',
    timing: 'Курсом; разово не работает (время приёма не критично).',
  },
  protein: { name: 'Белок (сыворотка)', slot: 'post', timing: 'После тренировки (0–2 ч).' },
  eaa: { name: 'EAA', slot: 'post', timing: 'После тренировки.' },
  hbcd: { name: 'HBCD (углеводы)', slot: 'intra', timing: 'Во время длительной тренировки.' },
  dextrose: { name: 'Декстроза', slot: 'intra', timing: 'Во время/после тренировки (быстрые углеводы).' },
  electrolyte: { name: 'Электролиты', slot: 'intra', timing: 'Во время длительной/потной тренировки.' },
  collagen: { name: 'Коллаген', slot: 'pre', timing: 'За 40–60 мин до нагрузки (с витамином C).' },
  vitamin_c: {
    name: 'Витамин C',
    slot: 'morning',
    timing: 'Утром; при коллагене — за 40–60 мин до нагрузки.',
  },
  omega3: { name: 'Омега-3', slot: 'morning', timing: 'С приёмом пищи, содержащим жир.' },
  vitamin_d: { name: 'Витамин D', slot: 'morning', timing: 'С приёмом пищи, содержащим жир.' },
  magnesium: { name: 'Магний', slot: 'sleep', timing: 'На ночь (сон/восстановление).' },
  zinc: { name: 'Цинк', slot: 'evening', timing: 'Вечером с едой.' },
  melatonin: { name: 'Мелатонин', slot: 'sleep', timing: 'Перед сном.' },
  glycine: { name: 'Глицин', slot: 'sleep', timing: 'Перед сном.' },
  l_theanine: { name: 'L-теанин', slot: 'evening', timing: 'Вечером.' },
  ashwagandha: { name: 'Ашваганда', slot: 'evening', timing: 'Вечером.' },
  rhodiola: { name: 'Родиола', slot: 'morning', timing: 'Утром/днём.' },
  cordyceps: { name: 'Кордицепс', slot: 'morning', timing: 'Утром.' },
  tyrosine: { name: 'Тирозин', slot: 'morning', timing: 'Утром/до тренировки.' },
  alcar: { name: 'ALCAR', slot: 'morning', timing: 'Утром.' },
  l_carnitine: { name: 'L-карнитин', slot: 'morning', timing: 'Утром.' },
  curcumin: { name: 'Куркумин', slot: 'morning', timing: 'С едой, содержащей жир.' },
  nac: { name: 'NAC', slot: 'morning', timing: 'Утром.' },
  glutamine: { name: 'Глутамин', slot: 'post', timing: 'После тренировки.' },
  glycerol: {
    name: 'Глицерол',
    slot: 'pre',
    timing: 'За 60–90 мин до нагрузки с водой (гипергидратация).',
  },
  taurine: { name: 'Таурин', slot: 'pre', timing: 'До/во время тренировки.' },
  ecdysterone: { name: 'Экдистерон', slot: 'morning', timing: 'Утром.' },
  tongkat_ali: { name: 'Тонгкат Али', slot: 'morning', timing: 'Утром.' },
  iron: { name: 'Железо', slot: 'morning', timing: 'Утром, вдали от кальция и кофе/чая.' },
  pre_workout: {
    name: 'Предтренировочный микс',
    slot: 'pre',
    timing: 'За 30–60 мин до тренировки (доза по этикетке).',
  },
};

const ALIAS_MAP: Record<string, string> = {
  'beta-alanine': 'beta_alanine',
  'beta alanine': 'beta_alanine',
  'vitamin-c': 'vitamin_c',
  'vitamin c': 'vitamin_c',
  vitaminc: 'vitamin_c',
  'omega-3': 'omega3',
  omega_3: 'omega3',
  'fish-oil': 'omega3',
  'fish oil': 'omega3',
  'l-carnitine': 'l_carnitine',
  'acetyl-l-carnitine': 'alcar',
  acetyl_l_carnitine: 'alcar',
  'vitamin-d': 'vitamin_d',
  'vitamin d': 'vitamin_d',
  vitamin_d3: 'vitamin_d',
  d3: 'vitamin_d',
  cholecalciferol: 'vitamin_d',
  'l-theanine': 'l_theanine',
  theanine: 'l_theanine',
  'tongkat ali': 'tongkat_ali',
  tongkat: 'tongkat_ali',
  mag: 'magnesium',
  preworkout: 'pre_workout',
};

function normalizeId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const lower = raw.trim().toLowerCase();
  if (!lower) return '';
  const direct = ALIAS_MAP[lower];
  if (direct) return direct;
  const key = lower.replace(/\s+/g, '_');
  const aliased = ALIAS_MAP[key];
  if (aliased) return aliased;
  return key;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

function formatMg(mg: number): string {
  if (!Number.isFinite(mg) || mg <= 0) return 'по инструкции';
  if (mg >= 1000) return `${round1(mg / 1000)} г`;
  return `${Math.round(mg)} мг`;
}

function timeOfDayFromSession(sessionTime?: string): 'morning' | 'afternoon' | 'evening' | undefined {
  if (typeof sessionTime !== 'string') return undefined;
  const m = /^(\d{1,2}):(\d{2})$/.exec(sessionTime.trim());
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) return undefined;
  if (h >= 18) return 'evening';
  if (h >= 12) return 'afternoon';
  return 'morning';
}

interface Draft {
  normId: string;
  id: string;
  name: string;
  dose: string;
  note: string;
  source?: string;
  caffeineMg?: number;
  slot: TimelineSlotId;
  mg: number | null;
}

export function buildSupplementTimeline(input: {
  selectedIds?: string[];
  weightKg?: number;
  sessionTime?: string;
  sleepTime?: string;
  preWorkoutMix?: { id?: string; caffeineMg?: number }[];
  healthPresets?: { id?: string; name?: string }[];
}): SupplementTimelineResult {
  const emptySlots = (): TimelineSlot[] => SLOT_ORDER.map((id) => ({ id, label: SLOT_LABEL[id], items: [] }));

  const presetNames = new Map<string, string>();
  if (Array.isArray(input.healthPresets)) {
    for (const p of input.healthPresets) {
      if (!p || typeof p !== 'object') continue;
      const key = normalizeId(p.id);
      if (key && typeof p.name === 'string' && p.name.trim()) presetNames.set(key, p.name.trim());
    }
  }

  const hasWeight = typeof input.weightKg === 'number' && Number.isFinite(input.weightKg) && input.weightKg > 0;
  const bw = hasWeight ? (input.weightKg as number) : 80;

  // Выбранные добавки: стабильный порядок, без дублей.
  const entries: Array<{ key: string; rawId: string }> = [];
  const seen = new Set<string>();
  if (Array.isArray(input.selectedIds)) {
    for (const raw of input.selectedIds) {
      if (typeof raw !== 'string') continue;
      const key = normalizeId(raw);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      entries.push({ key, rawId: raw.trim() });
    }
  }

  // preWorkoutMix: явный кофеин по id и/или синтетическая позиция без id.
  const mix = Array.isArray(input.preWorkoutMix) ? input.preWorkoutMix : [];
  const explicitCaffeineById = new Map<string, number>();
  let syntheticCaffeineMg = 0;
  for (const m of mix) {
    if (!m || typeof m !== 'object') continue;
    const rawId = typeof m.id === 'string' ? m.id.trim() : '';
    const mg =
      typeof m.caffeineMg === 'number' && Number.isFinite(m.caffeineMg) && m.caffeineMg > 0
        ? Math.round(m.caffeineMg)
        : null;
    if (rawId) {
      const key = normalizeId(rawId);
      if (!key) continue;
      if (mg != null) explicitCaffeineById.set(key, (explicitCaffeineById.get(key) ?? 0) + mg);
      if (!seen.has(key)) {
        seen.add(key);
        entries.push({ key, rawId });
      }
    } else if (mg != null) {
      syntheticCaffeineMg += mg;
    }
  }

  const drafts: Draft[] = [];
  for (const { key, rawId } of entries) {
    const ev: EvidenceDose | null = evidenceFor(key);
    const known = KNOWN[key];
    const slot: TimelineSlotId = known?.slot ?? (/(pre.?workout|предтрен)/.test(key) ? 'pre' : 'morning');
    const name = known?.name ?? presetNames.get(key) ?? rawId;
    const explicitCaffeine = explicitCaffeineById.get(key);
    const noteParts: string[] = [];
    if (known?.timing) noteParts.push(known.timing);

    let mg: number | null = null;
    let dose = 'по инструкции';
    let source: string | undefined;
    if (ev) {
      const rawMg = ev.perKg ? ev.stdMg * bw : ev.stdMg;
      mg = ev.capMg != null ? Math.min(rawMg, ev.capMg) : rawMg;
      dose = formatMg(mg);
      noteParts.push(ev.note);
      if (ev.perKg && !hasWeight) noteParts.push('Вес не указан — расчёт для 80 кг (значение движка по умолчанию).');
      source = `mix-evidence-doses.engine (грейд ${ev.grade})`;
    } else {
      noteParts.push('Нет эталонной дозы в движке — сверьтесь с инструкцией/назначением врача.');
    }

    let caffeineMg: number | undefined;
    if (key === 'caffeine') {
      const eff = explicitCaffeine ?? (ev ? (referenceMg('caffeine', bw) ?? mg) : null);
      if (eff != null && eff > 0) {
        mg = eff;
        dose = formatMg(eff);
        caffeineMg = eff;
      }
    } else if (explicitCaffeine != null && explicitCaffeine > 0) {
      caffeineMg = explicitCaffeine;
    }

    drafts.push({
      normId: key,
      id: rawId,
      name,
      dose,
      note: noteParts.join(' '),
      source,
      caffeineMg,
      slot,
      mg,
    });
  }

  if (syntheticCaffeineMg > 0) {
    const mg = Math.round(syntheticCaffeineMg);
    drafts.push({
      normId: 'caffeine',
      id: 'preworkout_caffeine',
      name: 'Кофеин в миксе',
      dose: formatMg(mg),
      note: `Суммарно из preWorkoutMix (${mg} мг).`,
      caffeineMg: mg,
      slot: 'pre',
      mg: null,
    });
  }

  if (drafts.length === 0) {
    return {
      slots: emptySlots(),
      totalCaffeineMg: 0,
      caffeineWarning: null,
      notes: [EMPTY_MESSAGE, DISCLAIMER],
    };
  }

  const totalCaffeineMg = Math.round(
    drafts.reduce((sum, d) => sum + (d.caffeineMg != null && d.caffeineMg > 0 ? d.caffeineMg : 0), 0),
  );

  const stack: Array<{ id: string; mg: number }> = [];
  for (const d of drafts) {
    if (d.normId !== 'caffeine' && d.mg != null && d.mg > 0) stack.push({ id: d.normId, mg: d.mg });
  }
  const timeOfDay = timeOfDayFromSession(input.sessionTime);
  const gates = mixSafetyGates(stack, {
    caffeineMg: totalCaffeineMg,
    bwKg: bw,
    hasInsulin: drafts.some((d) => d.normId === 'insulin'),
    ...(timeOfDay ? { timeOfDay } : {}),
  });

  const caffeineGates = gates.filter((g) => g.code.startsWith('caffeine'));
  const otherGates = gates.filter((g) => !g.code.startsWith('caffeine'));
  let caffeineWarning: string | null = null;
  if (caffeineGates.length > 0) {
    const overCap = caffeineGates.find((g) => g.code === 'caffeine_over_cap');
    if (overCap) {
      caffeineWarning = `Суммарный кофеин > 400 мг/сут — проверьте переносимость и источники. ${overCap.text}`;
    } else {
      caffeineWarning = caffeineGates.map((g) => g.text).join(' ');
    }
  }

  const notes: string[] = [];
  for (const g of otherGates) notes.push(g.text);
  notes.push(DISCLAIMER);

  const slots: TimelineSlot[] = SLOT_ORDER.map((slotId) => ({
    id: slotId,
    label: SLOT_LABEL[slotId],
    items: drafts
      .filter((d) => d.slot === slotId)
      .map((d) => {
        const item: TimelineSlot['items'][number] = { id: d.id, name: d.name, dose: d.dose, note: d.note };
        if (d.source !== undefined) item.source = d.source;
        if (d.caffeineMg !== undefined) item.caffeineMg = d.caffeineMg;
        return item;
      }),
  }));

  return {
    slots,
    totalCaffeineMg,
    caffeineWarning,
    notes,
  };
}

/* ── Рейтинг важности стека (1–5) ──────────────────────────────────────────
 * Хранилище `he_supp_stack_importance_v1`: Record<нормализованный id, 1..5>.
 * Это пользовательская отметка приоритета («что важнее в стеке»), не медицинская
 * оценка. Чтение/запись guarded (SSR/приватный режим/квота), мусор игнорируется.
 */

export const STACK_IMPORTANCE_KEY = 'he_supp_stack_importance_v1';

export type StackImportanceLevel = 1 | 2 | 3 | 4 | 5;
export type StackImportanceMap = Record<string, StackImportanceLevel>;

export interface StackImportanceRankable {
  id: string;
  name?: string;
}

export interface StackImportanceTopItem {
  id: string;
  name: string;
  level: StackImportanceLevel;
}

export interface StackImportanceSummary {
  total: number;
  rated: number;
  unrated: number;
  average: number | null;
  top: StackImportanceTopItem | null;
}

function normalizeStackItemId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return normalizeId(trimmed);
}

function clampImportance(raw: unknown): StackImportanceLevel | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const rounded = Math.round(raw);
  if (rounded < 1) return 1;
  if (rounded > 5) return 5;
  return rounded as StackImportanceLevel;
}

function readStackImportanceMap(): StackImportanceMap {
  if (typeof localStorage === 'undefined') return {};
  let raw: string | null;
  try {
    raw = localStorage.getItem(STACK_IMPORTANCE_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: StackImportanceMap = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const normKey = normalizeStackItemId(key);
    if (!normKey) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const rounded = Math.round(value);
    if (rounded < 1 || rounded > 5) continue;
    out[normKey] = rounded as StackImportanceLevel;
  }
  return out;
}

function writeStackImportanceMap(map: StackImportanceMap): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STACK_IMPORTANCE_KEY, JSON.stringify(map));
  } catch {
    /* квота/приватный режим — оценка просто не сохранится */
  }
}

function levelForItem(item: StackImportanceRankable, map: StackImportanceMap): StackImportanceLevel | 0 {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string') return 0;
  const key = normalizeStackItemId(item.id);
  if (!key) return 0;
  return map[key] ?? 0;
}

/** Оценка важности добавки в стеке (1–5); null — не оценена. */
export function getStackImportance(id: unknown): StackImportanceLevel | null {
  const key = normalizeStackItemId(id);
  if (!key) return null;
  return readStackImportanceMap()[key] ?? null;
}

/**
 * Сохранить важность добавки (1–5). Число округляется и клэмпится к 1..5;
 * нечисловой/бесконечный уровень и пустой id игнорируются (→ null).
 */
export function setStackImportance(id: unknown, level: unknown): StackImportanceLevel | null {
  const key = normalizeStackItemId(id);
  const clamped = clampImportance(level);
  if (!key || clamped == null) return null;
  const map = readStackImportanceMap();
  map[key] = clamped;
  writeStackImportanceMap(map);
  return clamped;
}

/**
 * Копия списка, отсортированная по важности: выше — важнее, без оценки — в конце.
 * При равной важности сохраняется исходный порядок (стабильный tie-break).
 */
export function rankStack<T extends StackImportanceRankable>(items: readonly T[]): T[] {
  if (!Array.isArray(items)) return [];
  const map = readStackImportanceMap();
  return items
    .map((item, index) => ({ item, index, level: levelForItem(item, map) }))
    .sort((a, b) => (b.level !== a.level ? b.level - a.level : a.index - b.index))
    .map((entry) => entry.item);
}

/** Сводка по важности стека: сколько оценено, средняя оценка и верхняя позиция. */
export function stackImportanceSummary(items: readonly StackImportanceRankable[]): StackImportanceSummary {
  const list: readonly StackImportanceRankable[] = Array.isArray(items) ? items : [];
  const map = readStackImportanceMap();
  let total = 0;
  let rated = 0;
  let sum = 0;
  let top: StackImportanceTopItem | null = null;
  for (const item of list) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue;
    total += 1;
    const level = levelForItem(item, map);
    if (level === 0) continue;
    rated += 1;
    sum += level;
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : item.id;
    if (top == null || level > top.level) top = { id: item.id, name, level };
  }
  return {
    total,
    rated,
    unrated: total - rated,
    average: rated > 0 ? Math.round((sum / rated) * 100) / 100 : null,
    top,
  };
}
