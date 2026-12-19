/**
 * Periodization Designer + Visual Macrocycle Builder
 *
 * Visual designer: drag-drop phase blocks onto a timeline canvas (1-52 weeks)
 * Goal Tracker: SMART goals with milestones, progress tracking, streak counting
 * Habit Builder: daily habit tracking with streaks and completion rates
 *
 * @module periodization-designer
 */
import { localIsoDate, parseLocalIsoDate } from '../core/local-date';

// ═══════════════════════════════════════════════════════════════════════════
// Types — Visual Designer
// ═══════════════════════════════════════════════════════════════════════════

export type PhaseKey =
  | 'accumulation_hypertrophy'
  | 'accumulation_strength'
  | 'intensification'
  | 'peaking'
  | 'deload'
  | 'technique'
  | 'conditioning'
  | 'power'
  | 'gpp'
  | 'transition';

export const PHASE_COLORS: Record<PhaseKey, string> = {
  accumulation_hypertrophy: '#3b82f6',
  accumulation_strength: '#2563eb',
  intensification: '#ef4444',
  peaking: '#f59e0b',
  deload: '#00e68a',
  technique: '#a855f7',
  conditioning: '#ec4899',
  power: '#f97316',
  gpp: '#6366f1',
  transition: '#6b7280',
};

export const PHASE_ICONS: Record<PhaseKey, string> = {
  accumulation_hypertrophy: '💪',
  accumulation_strength: '🏋️',
  intensification: '🔥',
  peaking: '⚡',
  deload: '🧘',
  technique: '🎯',
  conditioning: '🏃',
  power: '💥',
  gpp: '🔄',
  transition: '⏸',
};

export const PHASE_LABELS_RU: Record<PhaseKey, string> = {
  accumulation_hypertrophy: 'Накопление (гипертрофия)',
  accumulation_strength: 'Накопление (сила)',
  intensification: 'Интенсификация',
  peaking: 'Пик',
  deload: 'Разгрузка',
  technique: 'Технический блок',
  conditioning: 'Кондиционный блок',
  power: 'Мощностной блок',
  gpp: 'GPP (общая подготовка)',
  transition: 'Переходный период',
};

// ── ПЛ vs ББ: разные наборы фаз (пользователь требует разделение) ────────
// ПЛ (пауэрлифтинг): упор на силу/технику/взрыв — гипертрофия как подсобка исключена,
// зато есть техника и мощностной (DE/Speed) блоки.  Источники: Bompa, Issurin,
// Westside (DE), Helms.
// ББ (бодибилдинг): упор на гипертрофию/качество формы — техника спецухи и
// мощностной блок паурлифтера исключены, зато есть кондиционный/памп и
// гипертрофийное накопление.
export const PL_PHASE_KEYS: PhaseKey[] = [
  'gpp',
  'accumulation_strength',
  'intensification',
  'peaking',
  'deload',
  'power',
  'technique',
  'transition',
];
export const BB_PHASE_KEYS: PhaseKey[] = [
  'gpp',
  'accumulation_hypertrophy',
  'accumulation_strength',
  'intensification',
  'peaking',
  'deload',
  'conditioning',
  'transition',
];
/** ПЛ/ББ дисциплина для UI (упрощает sport → набор фаз). */
export type DesignerDiscipline = 'pl' | 'bb';
export function sportToDiscipline(sport: MacrocycleDesign['sport']): DesignerDiscipline {
  if (sport === 'powerlifting' || sport === 'weightlifting') return 'pl';
  if (sport === 'bodybuilding') return 'bb';
  return 'bb';
}
export function getAllowedPhaseKeysForSport(sport: MacrocycleDesign['sport']): PhaseKey[] {
  return sportToDiscipline(sport) === 'pl' ? PL_PHASE_KEYS : BB_PHASE_KEYS;
}
export function getAllowedPhaseKeysForDiscipline(discipline: DesignerDiscipline): PhaseKey[] {
  return discipline === 'pl' ? PL_PHASE_KEYS : BB_PHASE_KEYS;
}
export function isPhaseAllowedForSport(phase: PhaseKey, sport: MacrocycleDesign['sport']): boolean {
  return getAllowedPhaseKeysForSport(sport).includes(phase);
}
export function isPhaseAllowedForDiscipline(phase: PhaseKey, discipline: DesignerDiscipline): boolean {
  return getAllowedPhaseKeysForDiscipline(discipline).includes(phase);
}
/** Человекочитаемая сводка, какие фазы исключены из данного режима (для баннера). */
export function excludedPhasesForSport(sport: MacrocycleDesign['sport']): PhaseKey[] {
  const allowed = new Set(getAllowedPhaseKeysForSport(sport));
  return (Object.keys(PHASE_COLORS) as PhaseKey[]).filter((k) => !allowed.has(k));
}

export interface DesignerPhaseBlock {
  id: string;
  phaseKey: PhaseKey;
  startWeek: number; // 1-based
  endWeek: number; // inclusive
  notes: string;
  /** Флаг перекрытия с соседним блоком — транзитный, не пачкает notes. */
  overlapping?: boolean;
}

export interface MacrocycleDesign {
  id: string;
  name: string;
  totalWeeks: number;
  blocks: DesignerPhaseBlock[];
  sport: 'powerlifting' | 'bodybuilding' | 'general' | 'weightlifting' | 'crossfit';
  goal: 'strength' | 'hypertrophy' | 'peaking' | 'conditioning';
  createdAt: string;
  updatedAt: string;
}

export interface DesignStats {
  totalWeeks: number;
  usedWeeks: number;
  freeWeeks: number;
  blockCount: number;
  phaseCount: Record<string, number>;
  overlapWeeks: number;
  gapRanges: string[];
}

// ═══════════════════════════════════════════════════════════════════════════
// Existing types (unchanged)
// ═══════════════════════════════════════════════════════════════════════════

export interface PeriodizationBlock {
  name: string;
  weeks: number;
  volumeLevel: 'very_low' | 'low' | 'medium' | 'high' | 'very_high';
  intensityLevel: 'low' | 'medium' | 'high' | 'very_high';
  frequencyDays: number;
  rpeTarget: number;
  rirTarget: number;
  focus: 'hypertrophy' | 'strength' | 'power' | 'peaking' | 'deload' | 'technique' | 'conditioning';
  description: string;
}

export interface MesocycleDesign {
  name: string;
  totalWeeks: number;
  blocks: PeriodizationBlock[];
  progressionModel: 'linear' | 'undulating' | 'block' | 'conjugate' | 'gpp_spp_peak';
  created: string;
}

export interface TrainingGoal {
  id: string;
  title: string;
  category: 'strength' | 'hypertrophy' | 'body_comp' | 'performance' | 'health' | 'habit';
  targetValue: number;
  currentValue: number;
  unit: string;
  startDate: string;
  targetDate: string;
  status: 'not_started' | 'in_progress' | 'achieved' | 'failed' | 'abandoned';
  progress: number; // 0-100%
  milestones: { value: number; date: string; achieved: boolean }[];
  notes: string;
}

export interface DailyHabit {
  id: string;
  name: string;
  category: 'nutrition' | 'training' | 'recovery' | 'mindset' | 'health';
  target: string;
  completions: { date: string; done: boolean; notes: string }[];
  streak: number;
  bestStreak: number;
  completionRate: number; // % last 30 days
}

export interface HabitStats {
  totalHabits: number;
  activeHabits: number;
  todayCompleted: number;
  todayTotal: number;
  weekCompletionRate: number;
  bestHabit: { name: string; streak: number };
  worstHabit: { name: string; streak: number };
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Visual Designer — timeline functions
// ═══════════════════════════════════════════════════════════════════════════

const STORAGE_KEY = 'he_macrocycle_designs';

export function createEmptyDesign(name?: string, sport?: MacrocycleDesign['sport']): MacrocycleDesign {
  return {
    id: 'design_' + Date.now(),
    name: name || 'Новый макроцикл',
    totalWeeks: 52,
    blocks: [],
    sport: sport || 'general',
    goal: sport === 'bodybuilding' ? 'hypertrophy' : 'strength',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
export function createEmptyDesignForDiscipline(discipline: DesignerDiscipline, name?: string): MacrocycleDesign {
  const sport: MacrocycleDesign['sport'] = discipline === 'pl' ? 'powerlifting' : 'bodybuilding';
  const goal: MacrocycleDesign['goal'] = discipline === 'pl' ? 'strength' : 'hypertrophy';
  return {
    id: 'design_' + Date.now(),
    name: name || (discipline === 'pl' ? 'Новый ПЛ-макроцикл' : 'Новый ББ-макроцикл'),
    totalWeeks: discipline === 'pl' ? 16 : 16,
    blocks: [],
    sport,
    goal,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function loadDesigns(): MacrocycleDesign[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const filtered = parsed.filter((value): value is MacrocycleDesign => {
      if (!value || typeof value !== 'object') return false;
      const design = value as Partial<MacrocycleDesign>;
      return (
        typeof design.id === 'string' &&
        typeof design.name === 'string' &&
        Number.isInteger(design.totalWeeks) &&
        (design.totalWeeks ?? 0) >= 1 &&
        Array.isArray(design.blocks) &&
        design.blocks.every(
          (block) =>
            Boolean(block) &&
            typeof block.id === 'string' &&
            typeof block.phaseKey === 'string' &&
            Object.prototype.hasOwnProperty.call(PHASE_COLORS, block.phaseKey) &&
            Number.isInteger(block.startWeek) &&
            Number.isInteger(block.endWeek) &&
            block.startWeek >= 1 &&
            block.endWeek >= block.startWeek,
        )
      );
    }) as MacrocycleDesign[];
    // Миграция: чистим легаси [OVERLAP:...] из notes, приводим overlapping к boolean
    return filtered.map((d) => ({
      ...d,
      blocks: d.blocks.map((b) => {
        const cleanNotes = (b.notes || '').replace(/\s*\[OVERLAP:[^\]]*\]/g, '').trim();
        const overlapping = typeof b.overlapping === 'boolean' ? b.overlapping : undefined;
        // Пересчитывать флаг не нужно — он транзитный, оставляем чистые notes
        if (cleanNotes === b.notes && overlapping === b.overlapping) return b;
        return { ...b, notes: cleanNotes, ...(overlapping !== undefined ? { overlapping } : {}) } as DesignerPhaseBlock;
      }),
    }));
  } catch {
    return [];
  }
}

export function saveDesign(design: MacrocycleDesign): MacrocycleDesign[] {
  const list = loadDesigns();
  const idx = list.findIndex((d) => d.id === design.id);
  design.updatedAt = new Date().toISOString();
  if (idx >= 0) list[idx] = design;
  else list.push(design);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  return list;
}

export function deleteDesign(id: string): MacrocycleDesign[] {
  const list = loadDesigns().filter((d) => d.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  return list;
}

/** Check if a new block would overlap existing blocks. */
function checkBlockOverlap(
  blocks: DesignerPhaseBlock[],
  startWeek: number,
  endWeek: number,
  excludeId?: string,
): DesignerPhaseBlock[] {
  return blocks.filter((b) => b.id !== excludeId && startWeek <= b.endWeek && endWeek >= b.startWeek);
}

function setOverlapFlag(block: DesignerPhaseBlock, overlaps: DesignerPhaseBlock[]): DesignerPhaseBlock {
  const cleanNotes = block.notes.replace(/\s*\[OVERLAP:[^\]]*\]/g, '').trim();
  return { ...block, notes: cleanNotes, overlapping: overlaps.length > 0 };
}
/** Alias для обратной совместимости тестов — теперь не пачкает notes. */
function setOverlapNotes(block: DesignerPhaseBlock, overlaps: DesignerPhaseBlock[]): DesignerPhaseBlock {
  return setOverlapFlag(block, overlaps);
}

export function addBlockToDesign(design: MacrocycleDesign, phaseKey: PhaseKey, startWeek: number): MacrocycleDesign {
  const block = getPhaseTemplate(phaseKey);
  if (!block) return design;
  const safeStart = Math.max(1, Math.min(design.totalWeeks, Math.round(startWeek)));
  const endWeek = Math.min(safeStart + block.weeks - 1, design.totalWeeks);
  const newBlock: DesignerPhaseBlock = {
    id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    phaseKey,
    startWeek: safeStart,
    endWeek,
    notes: '',
  };
  // P0-2: warn if overlapping existing blocks (UI should prevent this, but engine enforces)
  const overlaps = checkBlockOverlap(design.blocks, newBlock.startWeek, newBlock.endWeek);
  const markedBlock = setOverlapNotes(newBlock, overlaps);
  return {
    ...design,
    blocks: [...design.blocks, markedBlock].sort((a, b) => a.startWeek - b.startWeek),
    updatedAt: new Date().toISOString(),
  };
}

export function removeBlockFromDesign(design: MacrocycleDesign, blockId: string): MacrocycleDesign {
  return { ...design, blocks: design.blocks.filter((b) => b.id !== blockId), updatedAt: new Date().toISOString() };
}

export function moveBlockInDesign(design: MacrocycleDesign, blockId: string, newStart: number): MacrocycleDesign {
  const idx = design.blocks.findIndex((b) => b.id === blockId);
  if (idx < 0) return design;
  const block = design.blocks[idx];
  const dur = block.endWeek - block.startWeek + 1;
  const safeStart = Number.isFinite(newStart) ? Math.round(newStart) : block.startWeek;
  const endWeek = Math.min(safeStart + dur - 1, design.totalWeeks);
  const updated: DesignerPhaseBlock = { ...block, startWeek: Math.max(1, safeStart), endWeek };
  const blocks = [...design.blocks];
  const moveOverlaps = checkBlockOverlap(
    blocks.filter((b) => b.id !== blockId),
    updated.startWeek,
    updated.endWeek,
  );
  blocks[idx] = setOverlapNotes(updated, moveOverlaps);
  return { ...design, blocks: blocks.sort((a, b) => a.startWeek - b.startWeek), updatedAt: new Date().toISOString() };
}

/** Сдвинуть пересекающиеся блоки вправо, сохранив их исходный порядок и длительность. */
export function resolveDesignOverlaps(design: MacrocycleDesign): MacrocycleDesign {
  const sorted = [...design.blocks].sort((a, b) => a.startWeek - b.startWeek || a.endWeek - b.endWeek);
  const resolved: DesignerPhaseBlock[] = [];
  let previousEnd = 0;
  for (const block of sorted) {
    const duration = Math.max(1, block.endWeek - block.startWeek + 1);
    const startWeek = Math.max(1, previousEnd + 1, block.startWeek);
    const endWeek = Math.min(design.totalWeeks, startWeek + duration - 1);
    const overlaps = checkBlockOverlap(resolved, startWeek, endWeek);
    const next = setOverlapFlag({ ...block, startWeek, endWeek }, overlaps);
    resolved.push(next);
    previousEnd = endWeek;
  }
  return { ...design, blocks: resolved, updatedAt: new Date().toISOString() };
}

export function resizeBlockInDesign(design: MacrocycleDesign, blockId: string, newEndWeek: number): MacrocycleDesign {
  const idx = design.blocks.findIndex((b) => b.id === blockId);
  if (idx < 0) return design;
  const block = design.blocks[idx];
  const safeEnd = Number.isFinite(newEndWeek) ? Math.round(newEndWeek) : block.endWeek;
  const endWeek = Math.max(block.startWeek, Math.min(safeEnd, design.totalWeeks));
  const updated: DesignerPhaseBlock = { ...block, endWeek };
  const blocks = [...design.blocks];
  blocks[idx] = setOverlapNotes(
    updated,
    checkBlockOverlap(
      blocks.filter((b) => b.id !== blockId),
      updated.startWeek,
      updated.endWeek,
    ),
  );
  return { ...design, blocks: blocks.sort((a, b) => a.startWeek - b.startWeek), updatedAt: new Date().toISOString() };
}

export function updateBlockNotes(design: MacrocycleDesign, blockId: string, notes: string): MacrocycleDesign {
  const idx = design.blocks.findIndex((b) => b.id === blockId);
  if (idx < 0) return design;
  const blocks = [...design.blocks];
  blocks[idx] = { ...blocks[idx], notes };
  return { ...design, blocks, updatedAt: new Date().toISOString() };
}

export function changeBlockPhase(design: MacrocycleDesign, blockId: string, newPhase: PhaseKey): MacrocycleDesign {
  const idx = design.blocks.findIndex((b) => b.id === blockId);
  if (idx < 0) return design;
  if (!BLOCK_TEMPLATES[newPhase]) return design;
  const blocks = [...design.blocks];
  const prev = blocks[idx];
  const tmpl = BLOCK_TEMPLATES[newPhase];
  // сохраняем длительность, но не превышаем totalWeeks
  const dur = prev.endWeek - prev.startWeek + 1;
  const endWeek = Math.min(prev.startWeek + Math.max(1, Math.min(dur, tmpl.weeks + 2)) - 1, design.totalWeeks);
  const updated: DesignerPhaseBlock = { ...prev, phaseKey: newPhase, endWeek };
  blocks[idx] = setOverlapNotes(
    updated,
    checkBlockOverlap(
      blocks.filter((b) => b.id !== blockId),
      updated.startWeek,
      updated.endWeek,
    ),
  );
  return { ...design, blocks: blocks.sort((a, b) => a.startWeek - b.startWeek), updatedAt: new Date().toISOString() };
}

export function duplicateBlockInDesign(design: MacrocycleDesign, blockId: string): MacrocycleDesign {
  const src = design.blocks.find((b) => b.id === blockId);
  if (!src) return design;
  const dur = src.endWeek - src.startWeek + 1;
  let startWeek = src.endWeek + 1;
  if (startWeek + dur - 1 > design.totalWeeks) startWeek = Math.max(1, design.totalWeeks - dur + 1);
  const copy: DesignerPhaseBlock = {
    ...src,
    id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    startWeek,
    endWeek: Math.min(startWeek + dur - 1, design.totalWeeks),
    notes: src.notes,
  };
  const blocks = [
    ...design.blocks,
    setOverlapNotes(copy, checkBlockOverlap(design.blocks, copy.startWeek, copy.endWeek)),
  ];
  return { ...design, blocks: blocks.sort((a, b) => a.startWeek - b.startWeek), updatedAt: new Date().toISOString() };
}

export function setDesignTotalWeeks(design: MacrocycleDesign, newTotal: number): MacrocycleDesign {
  const total = Math.max(8, Math.min(52, Math.round(newTotal)));
  if (total === design.totalWeeks) return design;
  const blocks = design.blocks
    .map((b) => {
      if (b.startWeek > total) return null;
      const endWeek = Math.min(b.endWeek, total);
      return endWeek >= b.startWeek ? { ...b, endWeek } : null;
    })
    .filter(Boolean) as DesignerPhaseBlock[];
  return {
    ...design,
    totalWeeks: total,
    blocks: blocks.sort((a, b) => a.startWeek - b.startWeek),
    updatedAt: new Date().toISOString(),
  };
}

export function getDesignVolumeCurve(
  design: MacrocycleDesign,
): { week: number; volume: number; intensity: number; color: string; label: string }[] {
  const volMap: Record<string, number> = { very_low: 1, low: 2, medium: 3, high: 4, very_high: 5 };
  const intMap: Record<string, number> = { low: 1, medium: 2, high: 3, very_high: 4 };
  const out: { week: number; volume: number; intensity: number; color: string; label: string }[] = [];
  for (let w = 1; w <= design.totalWeeks; w++) {
    const block = design.blocks.find((b) => w >= b.startWeek && w <= b.endWeek);
    const tmpl = block ? BLOCK_TEMPLATES[block.phaseKey] : null;
    const vol = tmpl ? (volMap[tmpl.volumeLevel] ?? 3) : 0;
    const int = tmpl ? (intMap[tmpl.intensityLevel] ?? 2) : 0;
    const color = block ? (PHASE_COLORS[block.phaseKey] ?? '#666') : 'rgba(255,255,255,0.06)';
    const label = block ? (PHASE_LABELS_RU[block.phaseKey] ?? block.phaseKey) : '—';
    out.push({ week: w, volume: vol, intensity: int, color, label });
  }
  return out;
}

export function getDesignStats(design: MacrocycleDesign): DesignStats {
  const totalWeeks = design.totalWeeks;
  const phaseCount: Record<string, number> = {};
  for (const b of design.blocks) {
    phaseCount[b.phaseKey] = (phaseCount[b.phaseKey] || 0) + 1;
  }
  // P1-2: интервальный difference-array вместо поиска блока для каждой недели.
  const diff = new Int32Array(Math.max(0, totalWeeks) + 2);
  for (const b of design.blocks) {
    const start = Math.max(1, Math.min(totalWeeks, Math.round(b.startWeek)));
    const end = Math.max(0, Math.min(totalWeeks, Math.round(b.endWeek)));
    if (totalWeeks < 1 || start > end) continue;
    diff[start]++;
    diff[end + 1]--;
  }
  const covered = new Set<number>();
  let active = 0;
  let overlapWeeks = 0;
  for (let w = 1; w <= totalWeeks; w++) {
    active += diff[w];
    if (active > 0) covered.add(w);
    if (active > 1) overlapWeeks++;
  }
  const gapWeeks: number[] = [];
  for (let w = 1; w <= totalWeeks; w++) {
    if (!covered.has(w)) gapWeeks.push(w);
  }
  const usedWeeks = covered.size;
  const freeWeeks = Math.max(0, totalWeeks - usedWeeks);
  // Consolidate consecutive gap weeks into ranges
  const gapRanges: string[] = [];
  if (gapWeeks.length > 0) {
    let start = gapWeeks[0],
      prev = gapWeeks[0];
    for (let i = 1; i < gapWeeks.length; i++) {
      if (gapWeeks[i] === prev + 1) {
        prev = gapWeeks[i];
      } else {
        gapRanges.push(start === prev ? String(start) : start + '-' + prev);
        start = gapWeeks[i];
        prev = gapWeeks[i];
      }
    }
    gapRanges.push(start === prev ? String(start) : start + '-' + prev);
  }
  return { totalWeeks, usedWeeks, freeWeeks, blockCount: design.blocks.length, phaseCount, overlapWeeks, gapRanges };
}

/** Пресеты для ПЛ (powerlifting): акцент — сила/техника/пик. Без гипертрофийного объёма. */
export function getPLPresetDesigns(): MacrocycleDesign[] {
  return [
    createFromPhases(
      'ПЛ · 12-нед классика (сила)',
      12,
      [
        'gpp',
        'accumulation_strength',
        'accumulation_strength',
        'deload',
        'intensification',
        'intensification',
        'deload',
        'peaking',
        'deload',
      ],
      'powerlifting',
      'strength',
    ),
    createFromPhases(
      'ПЛ · 16-нед объём → интенсификация',
      16,
      [
        'gpp',
        'accumulation_strength',
        'accumulation_strength',
        'deload',
        'intensification',
        'intensification',
        'peaking',
        'deload',
        'accumulation_strength',
        'intensification',
        'peaking',
        'deload',
      ],
      'powerlifting',
      'strength',
    ),
    createFromPhases(
      'ПЛ · 8-нед блочная (Issurin)',
      8,
      ['accumulation_strength', 'intensification', 'peaking'],
      'powerlifting',
      'peaking',
    ),
    createFromPhases(
      'ПЛ · 52-нед годовой',
      52,
      [
        'gpp',
        'gpp',
        'accumulation_strength',
        'accumulation_strength',
        'deload',
        'intensification',
        'power',
        'deload',
        'peaking',
        'deload',
        'transition',
        'gpp',
        'accumulation_strength',
        'technique',
        'deload',
        'intensification',
        'power',
        'peaking',
        'deload',
        'transition',
      ],
      'powerlifting',
      'strength',
    ),
  ];
}
/** Пресеты для ББ (bodybuilding): акцент — гипертрофия/памп/сушка. Без техники/мощности ПЛ. */
export function getBBPresetDesigns(): MacrocycleDesign[] {
  return [
    createFromPhases(
      'ББ · 16-нед масса',
      16,
      [
        'gpp',
        'accumulation_hypertrophy',
        'accumulation_hypertrophy',
        'deload',
        'accumulation_hypertrophy',
        'intensification',
        'deload',
        'peaking',
        'deload',
      ],
      'bodybuilding',
      'hypertrophy',
    ),
    createFromPhases(
      'ББ · 12-нед сушка (памп → пик)',
      12,
      [
        'accumulation_hypertrophy',
        'accumulation_hypertrophy',
        'deload',
        'conditioning',
        'conditioning',
        'deload',
        'peaking',
        'deload',
      ],
      'bodybuilding',
      'hypertrophy',
    ),
    createFromPhases(
      'ББ · 8-нед интенсификация',
      8,
      ['accumulation_hypertrophy', 'intensification', 'peaking'],
      'bodybuilding',
      'hypertrophy',
    ),
    createFromPhases(
      'ББ · 52-нед годовой (масса → сушка)',
      52,
      [
        'gpp',
        'accumulation_hypertrophy',
        'accumulation_hypertrophy',
        'deload',
        'accumulation_strength',
        'intensification',
        'deload',
        'conditioning',
        'conditioning',
        'deload',
        'peaking',
        'transition',
        'gpp',
        'accumulation_hypertrophy',
        'accumulation_hypertrophy',
        'deload',
        'intensification',
        'conditioning',
        'peaking',
        'transition',
      ],
      'bodybuilding',
      'hypertrophy',
    ),
  ];
}
/** Универсальные — legacy 4 пресета (для обратной совместимости и тестов). */
export function getDefaultPresetDesigns(): MacrocycleDesign[] {
  return [
    createFromPhases(
      'Классический 12-нед (сила)',
      12,
      [
        'accumulation_strength',
        'accumulation_strength',
        'deload',
        'intensification',
        'intensification',
        'deload',
        'peaking',
        'deload',
      ],
      'powerlifting',
      'strength',
    ),
    createFromPhases(
      'Классический 16-нед (гипертрофия)',
      16,
      [
        'accumulation_hypertrophy',
        'accumulation_hypertrophy',
        'deload',
        'accumulation_hypertrophy',
        'intensification',
        'deload',
        'accumulation_hypertrophy',
        'intensification',
        'deload',
        'peaking',
        'deload',
      ],
      'bodybuilding',
      'hypertrophy',
    ),
    createFromPhases(
      '52-нед годовой план',
      52,
      [
        'gpp',
        'gpp',
        'accumulation_strength',
        'accumulation_strength',
        'deload',
        'intensification',
        'intensification',
        'deload',
        'peaking',
        'deload',
        'transition',
        'gpp',
        'accumulation_hypertrophy',
        'accumulation_hypertrophy',
        'deload',
        'intensification',
        'intensification',
        'deload',
        'peaking',
        'deload',
        'transition',
      ],
      'general',
      'strength',
    ),
    createFromPhases(
      'Блочная 8-нед (Issurin)',
      8,
      ['accumulation_hypertrophy', 'intensification', 'peaking'],
      'powerlifting',
      'peaking',
    ),
  ];
}
/** Пресеты, отфильтрованные под дисциплину. */
export function getPresetsForDiscipline(discipline: DesignerDiscipline): MacrocycleDesign[] {
  return discipline === 'pl' ? getPLPresetDesigns() : getBBPresetDesigns();
}
export function getPresetsForSport(sport: MacrocycleDesign['sport']): MacrocycleDesign[] {
  return getPresetsForDiscipline(sportToDiscipline(sport));
}

function createFromPhases(
  name: string,
  totalWeeks: number,
  phaseKeys: PhaseKey[],
  sport: MacrocycleDesign['sport'],
  goal: MacrocycleDesign['goal'],
): MacrocycleDesign {
  const design = createEmptyDesign(name);
  design.totalWeeks = totalWeeks;
  design.sport = sport;
  design.goal = goal;
  let cursor = 1;
  for (const pk of phaseKeys) {
    const tmpl = getPhaseTemplate(pk);
    if (!tmpl) continue;
    if (cursor > totalWeeks) break;
    const end = Math.min(cursor + Math.max(1, tmpl.weeks) - 1, totalWeeks);
    // P0: защита от end < cursor при повреждённых данных (tmpl.weeks ≤ 0)
    if (end < cursor) continue;
    design.blocks.push({
      id: 'blk_' + pk + '_' + cursor,
      phaseKey: pk,
      startWeek: cursor,
      endWeek: end,
      notes: '',
    });
    cursor = end + 1;
  }
  // Пресеты могут иметь округлённые длительности, не дающие ровно totalWeeks.
  // Заполняем хвост переходом, чтобы таймлайн никогда не заканчивался раньше
  // заявленного горизонта.
  if (cursor <= totalWeeks) {
    design.blocks.push({
      id: 'blk_transition_' + cursor,
      phaseKey: 'transition',
      startWeek: cursor,
      endWeek: totalWeeks,
      notes: '',
    });
  }
  return design;
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. Block Templates + Models (unchanged from original)
// ═══════════════════════════════════════════════════════════════════════════

export function getPhaseTemplate(key: PhaseKey): PeriodizationBlock | undefined {
  return BLOCK_TEMPLATES[key];
}

const BLOCK_TEMPLATES: Record<PhaseKey, PeriodizationBlock> = {
  accumulation_hypertrophy: {
    name: 'Накопление (Гипертрофия)',
    weeks: 4,
    volumeLevel: 'high',
    intensityLevel: 'medium',
    frequencyDays: 4,
    rpeTarget: 7,
    rirTarget: 2.5,
    focus: 'hypertrophy',
    description: 'Высокий объём, 8-15 повторений. Много подсобки. Развитие мышечной выносливости.',
  },
  accumulation_strength: {
    name: 'Накопление (Сила)',
    weeks: 3,
    volumeLevel: 'medium',
    intensityLevel: 'medium',
    frequencyDays: 4,
    rpeTarget: 7.5,
    rirTarget: 2,
    focus: 'strength',
    description: 'Умеренный объём, 5-8 повторений. Фокус на технику и объём основных движений.',
  },
  intensification: {
    name: 'Интенсификация',
    weeks: 3,
    volumeLevel: 'medium',
    intensityLevel: 'high',
    frequencyDays: 4,
    rpeTarget: 8.5,
    rirTarget: 1,
    focus: 'strength',
    description: 'Снижение объёма, рост интенсивности. 3-5 повторений, высокие RPE.',
  },
  peaking: {
    name: 'Пик',
    weeks: 2,
    volumeLevel: 'low',
    intensityLevel: 'very_high',
    frequencyDays: 3,
    rpeTarget: 9,
    rirTarget: 0.5,
    focus: 'peaking',
    description: 'Минимальный объём, максимальная специфика. Синглы и двойки.',
  },
  deload: {
    name: 'Разгрузка',
    weeks: 1,
    volumeLevel: 'very_low',
    intensityLevel: 'low',
    frequencyDays: 3,
    rpeTarget: 5.5,
    rirTarget: 4,
    focus: 'deload',
    description: 'Восстановление ЦНС. 40-60% рабочих весов, мобильность.',
  },
  technique: {
    name: 'Технический блок',
    weeks: 2,
    volumeLevel: 'low',
    intensityLevel: 'low',
    frequencyDays: 5,
    rpeTarget: 6,
    rirTarget: 4,
    focus: 'technique',
    description: 'Низкая интенсивность, высокая частота. Темповые и паузные вариации.',
  },
  conditioning: {
    name: 'Кондиционный блок',
    weeks: 3,
    volumeLevel: 'high',
    intensityLevel: 'low',
    frequencyDays: 5,
    rpeTarget: 6,
    rirTarget: 3,
    focus: 'conditioning',
    description: 'Высокая плотность. Метконы, суперсеты, круговые тренировки.',
  },
  power: {
    name: 'Мощностной блок',
    weeks: 2,
    volumeLevel: 'low',
    intensityLevel: 'medium',
    frequencyDays: 3,
    rpeTarget: 7,
    rirTarget: 3,
    focus: 'power',
    description: 'Взрывная работа. 2-3 повторения с максимальной скоростью. VBT.',
  },
  gpp: {
    name: 'GPP (общая физическая подготовка)',
    weeks: 3,
    volumeLevel: 'high',
    intensityLevel: 'low',
    frequencyDays: 4,
    rpeTarget: 6,
    rirTarget: 3,
    focus: 'conditioning',
    description: 'Общая физическая подготовка: аэробная база, рабочая ёмкость и техника без предельных весов.',
  },
  transition: {
    name: 'Переходный период',
    weeks: 2,
    volumeLevel: 'very_low',
    intensityLevel: 'low',
    frequencyDays: 3,
    rpeTarget: 5,
    rirTarget: 4,
    focus: 'deload',
    description:
      'Активное восстановление после цикла: сниженный объём, лёгкая техника и подготовка к следующему этапу.',
  },
};

// ── Дисциплинарные подсказки: как фазы дизайнера соотносятся с авто ──
export const PL_PHASE_GUIDE: Record<PhaseKey, { autoPeriod: string; bbPhase: string; tip: string }> = {
  gpp: {
    autoPeriod: 'endurance (LMS)',
    bbPhase: 'accumulation',
    tip: 'ПЛ-авто: база GPP → LMS endurance/mixed, как в Макроцикле endurance',
  },
  accumulation_strength: {
    autoPeriod: 'strength (LMS)',
    bbPhase: 'accumulation',
    tip: 'ПЛ-авто: накопление силы → LMS strength, 5-8 повт, RIR 2',
  },
  intensification: {
    autoPeriod: 'strength/mixed (LMS)',
    bbPhase: 'intensification',
    tip: 'ПЛ-авто: intensification → LMS strength/peak, 3-5 повт, RIR 1',
  },
  peaking: { autoPeriod: 'peak (LMS)', bbPhase: 'peaking', tip: 'ПЛ-авто: пик → LMS peak, синглы/двойки, RIR 0.5' },
  deload: {
    autoPeriod: 'mixed/deload (LMS)',
    bbPhase: 'deload',
    tip: 'ПЛ-авто: разгрузка → LMS mixed, 40-60% веса, как в deload',
  },
  power: {
    autoPeriod: 'strength (DE) (LMS)',
    bbPhase: 'intensification',
    tip: 'ПЛ-авто: DE/скоростной → LMS strength, VBT, как в power',
  },
  technique: {
    autoPeriod: 'strength/technique (LMS)',
    bbPhase: 'accumulation',
    tip: 'ПЛ-авто: техника → LMS strength/mixed, паузы/темп',
  },
  transition: { autoPeriod: 'transition (LMS)', bbPhase: 'deload', tip: 'ПЛ-авто: переход → LMS transition/deload' },
  accumulation_hypertrophy: {
    autoPeriod: 'mass (LMS)',
    bbPhase: 'accumulation',
    tip: 'ПЛ: гипертрофия как подсобка — в ПЛ-палитре скрыта',
  },
  conditioning: {
    autoPeriod: 'endurance (LMS)',
    bbPhase: 'accumulation',
    tip: 'ПЛ: кондиция — в ПЛ-палитре скрыта, в ББ — памп',
  },
};
export const BB_PHASE_GUIDE: Record<PhaseKey, { autoPeriod: string; bbPhase: string; tip: string }> = {
  gpp: {
    autoPeriod: 'GPP/база (BB)',
    bbPhase: 'accumulation',
    tip: 'ББ-авто: GPP → накопление, объём ×1.0, RIR 3, 8-15 повт',
  },
  accumulation_hypertrophy: {
    autoPeriod: 'hypertrophy (BB)',
    bbPhase: 'accumulation',
    tip: 'ББ-авто: накопление гипертрофия → accumulation, объём ×1.0, RIR 2.5',
  },
  accumulation_strength: {
    autoPeriod: 'strength (BB)',
    bbPhase: 'accumulation',
    tip: 'ББ-авто: накопление сила → accumulation, 5-8 повт, RIR 2',
  },
  intensification: {
    autoPeriod: 'strength (BB)',
    bbPhase: 'intensification',
    tip: 'ББ-авто: intensification → intensification, объём ×0.85, RIR 1',
  },
  peaking: { autoPeriod: 'peaking (BB)', bbPhase: 'peaking', tip: 'ББ-авто: пик → peaking, объём ×0.65, RIR 0-1' },
  deload: { autoPeriod: 'deload (BB)', bbPhase: 'deload', tip: 'ББ-авто: разгрузка → deload, объём ×0.5, RIR 4' },
  conditioning: {
    autoPeriod: 'conditioning (BB)',
    bbPhase: 'accumulation',
    tip: 'ББ-авто: кондиция/памп → high volume, 5 дн/нед, как в conditioning',
  },
  transition: {
    autoPeriod: 'transition (BB)',
    bbPhase: 'deload',
    tip: 'ББ-авто: переход → deload, активное восстановление',
  },
  power: {
    autoPeriod: 'power (BB)',
    bbPhase: 'intensification',
    tip: 'ББ: мощностной — в ББ-палитре скрыт, в ПЛ — DE',
  },
  technique: {
    autoPeriod: 'technique (BB)',
    bbPhase: 'accumulation',
    tip: 'ББ: техника — в ББ-палитре скрыта, в ПЛ — спецуха',
  },
};
export function getDisciplinePhaseGuide(
  discipline: DesignerDiscipline,
  phase: PhaseKey,
): { autoPeriod: string; bbPhase: string; tip: string } {
  const map = discipline === 'pl' ? PL_PHASE_GUIDE : BB_PHASE_GUIDE;
  return map[phase] || { autoPeriod: '-', bbPhase: '-', tip: '' };
}

const PROGRESSION_MODELS = [
  { id: 'linear', name: 'Линейная периодизация', desc: 'Объём ↓, интенсивность ↑ от блока к блоку' },
  { id: 'undulating', name: 'Волновая (DUP)', desc: 'Сила/Гипертрофия/Мощность меняются ежедневно' },
  { id: 'block', name: 'Блочная', desc: 'Накопление → Трансформация → Реализация' },
  { id: 'conjugate', name: 'Сопряжённая (Westside)', desc: 'Max Effort + Dynamic Effort дни' },
  { id: 'gpp_spp_peak', name: 'GPP → SPP → Пик', desc: 'Общая подготовка → Специальная → Пик формы' },
];

export function getBlockTemplates(): PeriodizationBlock[] {
  return Object.values(BLOCK_TEMPLATES);
}

export function createMesocycle(name: string, blocks: string[], model: string): MesocycleDesign {
  const selectedBlocks = blocks.map((b) => BLOCK_TEMPLATES[b as PhaseKey] || BLOCK_TEMPLATES.accumulation_hypertrophy);
  return {
    name,
    totalWeeks: selectedBlocks.reduce((s, b) => s + b.weeks, 0),
    blocks: selectedBlocks,
    progressionModel: model as MesocycleDesign['progressionModel'],
    created: new Date().toISOString(),
  };
}

export function getProgressionModels() {
  return PROGRESSION_MODELS;
}

/** Generate a 12-week default periodization */
export function defaultPeriodization(goal: 'strength' | 'hypertrophy' | 'peaking'): MesocycleDesign {
  if (goal === 'hypertrophy') {
    return createMesocycle(
      '12-недельная гипертрофия',
      [
        'accumulation_hypertrophy',
        'accumulation_hypertrophy',
        'deload',
        'accumulation_hypertrophy',
        'intensification',
        'deload',
      ],
      'block',
    );
  }
  if (goal === 'peaking') {
    return createMesocycle(
      '12-недельный выход на пик',
      [
        'accumulation_strength',
        'accumulation_strength',
        'deload',
        'intensification',
        'intensification',
        'peaking',
        'deload',
      ],
      'gpp_spp_peak',
    );
  }
  return createMesocycle(
    '12-недельная сила',
    [
      'accumulation_strength',
      'accumulation_strength',
      'deload',
      'intensification',
      'intensification',
      'deload',
      'peaking',
    ],
    'block',
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. Goal Tracker
// ═══════════════════════════════════════════════════════════════════════════

const GOALS_KEY = 'he_training_goals';

export function loadGoals(): TrainingGoal[] {
  try {
    return JSON.parse(localStorage.getItem(GOALS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveGoals(goals: TrainingGoal[]) {
  localStorage.setItem(GOALS_KEY, JSON.stringify(goals));
}

export function createGoal(
  title: string,
  category: TrainingGoal['category'],
  targetValue: number,
  unit: string,
  targetDate: string,
): TrainingGoal {
  return {
    id: 'goal_' + Date.now(),
    title,
    category,
    targetValue,
    currentValue: 0,
    unit,
    startDate: localIsoDate(),
    targetDate,
    status: 'not_started',
    progress: 0,
    milestones: [],
    notes: '',
  };
}

export function addGoal(goal: TrainingGoal): TrainingGoal[] {
  const goals = loadGoals();
  goals.push(goal);
  saveGoals(goals);
  return goals;
}

export function updateGoalProgress(id: string, currentValue: number): TrainingGoal[] {
  const goals = loadGoals();
  const idx = goals.findIndex((g) => g.id === id);
  if (idx < 0) return goals;

  const goal = goals[idx];
  goal.currentValue = currentValue;
  goal.progress = Math.round(Math.min(100, (currentValue / goal.targetValue) * 100));

  if (goal.progress >= 100) goal.status = 'achieved';
  else if (goal.progress > 0) goal.status = 'in_progress';

  goals[idx] = goal;
  saveGoals(goals);
  return goals;
}

export function addMilestone(goalId: string, value: number): TrainingGoal[] {
  const goals = loadGoals();
  const goal = goals.find((g) => g.id === goalId);
  if (!goal) return goals;

  goal.milestones.push({ value, date: localIsoDate(), achieved: false });
  saveGoals(goals);
  return goals;
}

export function checkMilestones(goalId: string): string[] {
  const goals = loadGoals();
  const goal = goals.find((g) => g.id === goalId);
  if (!goal) return [];

  const achieved: string[] = [];
  for (const m of goal.milestones) {
    if (!m.achieved && goal.currentValue >= m.value) {
      m.achieved = true;
      achieved.push(`🎯 Достигнут: ${m.value}${goal.unit}`);
    }
  }

  saveGoals(goals);
  return achieved;
}

export function getActiveGoals(): TrainingGoal[] {
  return loadGoals().filter((g) => g.status !== 'achieved' && g.status !== 'abandoned');
}

export function getGoalStats(): { total: number; achieved: number; inProgress: number; abandoned: number } {
  const goals = loadGoals();
  return {
    total: goals.length,
    achieved: goals.filter((g) => g.status === 'achieved').length,
    inProgress: goals.filter((g) => g.status === 'in_progress').length,
    abandoned: goals.filter((g) => g.status === 'abandoned').length,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Habit Builder
// ═══════════════════════════════════════════════════════════════════════════
export const HABITS_KEY = 'he_habits';
export const HABITS_MAX = 30;
export const HABIT_NAME_MAX = 60;
export const HABIT_TARGET_MAX = 40;
export const HABIT_CATEGORIES: readonly DailyHabit['category'][] = [
  'nutrition',
  'training',
  'recovery',
  'mindset',
  'health',
];

const DEFAULT_HABITS: DailyHabit[] = [
  {
    id: 'water',
    name: 'Вода 3л+',
    category: 'nutrition',
    target: '3 литра',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
  {
    id: 'protein',
    name: 'Белок по норме',
    category: 'nutrition',
    target: '180г+',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
  {
    id: 'training',
    name: 'Тренировка',
    category: 'training',
    target: 'По плану',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
  {
    id: 'sleep',
    name: 'Сон 7.5ч+',
    category: 'recovery',
    target: '7.5+ часов',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
  {
    id: 'stretching',
    name: 'Растяжка 15мин',
    category: 'recovery',
    target: '15 минут',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
  {
    id: 'supplements',
    name: 'Все добавки',
    category: 'health',
    target: 'По списку',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
  {
    id: 'steps',
    name: '8000+ шагов',
    category: 'health',
    target: '8000 шагов',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
  {
    id: 'meditation',
    name: 'Медитация 10мин',
    category: 'mindset',
    target: '10 минут',
    completions: [],
    streak: 0,
    bestStreak: 0,
    completionRate: 0,
  },
];

function habitsStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function cloneDefaultHabits(): DailyHabit[] {
  return DEFAULT_HABITS.map((h) => ({ ...h, completions: [] }));
}

function shiftHabitDate(iso: string, days: number): string {
  const d = parseLocalIsoDate(iso);
  if (!d) return iso;
  d.setDate(d.getDate() + days);
  return localIsoDate(d);
}

function recalcHabit(habit: DailyHabit, todayIso: string): void {
  // Одна запись на дату; done=false — явная «Пропущено», не ломает серию до конца дня.
  const byDate = new Map<string, { date: string; done: boolean; notes: string }>();
  for (const c of habit.completions) {
    if (!c || typeof c.date !== 'string') continue;
    if (!parseLocalIsoDate(c.date)) continue;
    byDate.set(c.date, {
      date: c.date,
      done: c.done === true,
      notes: typeof c.notes === 'string' ? c.notes.slice(0, 200) : '',
    });
  }
  habit.completions = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  const doneDates = new Set(habit.completions.filter((c) => c.done).map((c) => c.date));
  // Серия жива до конца сегодняшнего дня: если сегодня ещё не отмечено, считаем от вчера.
  let cursor = doneDates.has(todayIso) ? todayIso : shiftHabitDate(todayIso, -1);
  let streak = 0;
  while (doneDates.has(cursor)) {
    streak += 1;
    cursor = shiftHabitDate(cursor, -1);
  }
  habit.streak = streak;

  // Лучшая серия — по всей истории, а не только по текущей.
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const iso of [...doneDates].sort()) {
    run = prev && shiftHabitDate(prev, 1) === iso ? run + 1 : 1;
    if (run > best) best = run;
    prev = iso;
  }
  habit.bestStreak = Math.max(habit.bestStreak || 0, best, streak);

  // % выполнения за окно до 30 дней от первой записи (1 запись из 1 — не 100% за месяц).
  const cutoff = shiftHabitDate(todayIso, -29);
  const inWindow = habit.completions.filter((c) => c.date >= cutoff && c.date <= todayIso);
  if (inWindow.length === 0) {
    habit.completionRate = 0;
  } else {
    const first = inWindow[0].date;
    let windowDays = 1;
    let cur = first;
    let guard = 0;
    while (cur < todayIso && guard < 31) {
      windowDays += 1;
      cur = shiftHabitDate(cur, 1);
      guard += 1;
    }
    const done = inWindow.filter((c) => c.done).length;
    habit.completionRate = Math.max(0, Math.min(100, Math.round((done / Math.max(1, windowDays)) * 100)));
  }
}

function sanitizeHabits(items: unknown): DailyHabit[] | null {
  if (!Array.isArray(items)) return null;
  const out: DailyHabit[] = [];
  const ids = new Set<string>();
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Partial<DailyHabit>;
    const id = typeof r.id === 'string' ? r.id.trim().slice(0, 80) : '';
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, HABIT_NAME_MAX) : '';
    if (!id || !name || ids.has(id)) continue;
    ids.add(id);
    const category = HABIT_CATEGORIES.includes(r.category as DailyHabit['category'])
      ? (r.category as DailyHabit['category'])
      : 'health';
    const completions = Array.isArray(r.completions) ? (r.completions as DailyHabit['completions']) : [];
    out.push({
      id,
      name,
      category,
      target: typeof r.target === 'string' ? r.target.trim().slice(0, HABIT_TARGET_MAX) : '',
      completions,
      streak: 0,
      bestStreak: Number.isFinite(r.bestStreak) ? Math.max(0, Math.floor(Number(r.bestStreak))) : 0,
      completionRate: 0,
    });
    if (out.length >= HABITS_MAX) break;
  }
  return out;
}

export interface HabitsReadResult {
  habits: DailyHabit[];
  persisted: boolean;
  damaged: boolean;
}

/** Чтение с честным различением «ключа нет» / «битый JSON» / «ок» (для UI-ошибок). */
export function readHabitsResult(storage?: Storage | null): HabitsReadResult {
  const st = habitsStorage(storage);
  if (!st) return { habits: cloneDefaultHabits(), persisted: false, damaged: false };
  let raw: string | null = null;
  try {
    raw = st.getItem(HABITS_KEY);
  } catch {
    return { habits: cloneDefaultHabits(), persisted: false, damaged: false };
  }
  if (raw == null) return { habits: cloneDefaultHabits(), persisted: false, damaged: false };
  try {
    const parsed = sanitizeHabits(JSON.parse(raw));
    if (!parsed) return { habits: cloneDefaultHabits(), persisted: true, damaged: true };
    const today = localIsoDate();
    parsed.forEach((h) => recalcHabit(h, today));
    return { habits: parsed, persisted: true, damaged: false };
  } catch {
    return { habits: cloneDefaultHabits(), persisted: true, damaged: true };
  }
}

export function loadHabits(storage?: Storage | null): DailyHabit[] {
  return readHabitsResult(storage).habits;
}

function persistHabitsChecked(habits: DailyHabit[], storage?: Storage | null): boolean {
  const st = habitsStorage(storage);
  if (!st || typeof st.setItem !== 'function') return false;
  const payload = JSON.stringify(habits);
  try {
    st.setItem(HABITS_KEY, payload);
    return typeof st.getItem === 'function' ? st.getItem(HABITS_KEY) === payload : true;
  } catch {
    return false;
  }
}

/** Записать уже провалидированный список (для импорта/сброса) с read-back. */
export function writeHabitsChecked(items: DailyHabit[], storage?: Storage | null): boolean {
  const clean = sanitizeHabits(items);
  if (!clean) return false;
  const today = localIsoDate();
  clean.forEach((h) => recalcHabit(h, today));
  return persistHabitsChecked(clean, storage);
}

export interface HabitMutationResult {
  ok: boolean;
  habits: DailyHabit[];
  error?: 'name' | 'target' | 'duplicate' | 'limit' | 'not_found' | 'quota';
}

export function toggleHabitChecked(
  habitId: string,
  opts: { date?: string; storage?: Storage | null } = {},
): HabitMutationResult {
  const current = loadHabits(opts.storage);
  const today = opts.date && parseLocalIsoDate(opts.date) ? opts.date : localIsoDate();
  const habit = current.find((h) => h.id === habitId);
  if (!habit) return { ok: false, habits: current, error: 'not_found' };
  const next = current.map((h) =>
    h.id === habitId
      ? { ...h, completions: h.completions.map((c) => ({ ...c })) }
      : { ...h, completions: [...h.completions] },
  );
  const target = next.find((h) => h.id === habitId)!;
  const existing = target.completions.find((c) => c.date === today);
  if (existing) {
    existing.done = !existing.done;
    existing.notes = existing.done ? '' : 'Пропущено';
  } else {
    target.completions.push({ date: today, done: true, notes: '' });
  }
  next.forEach((h) => recalcHabit(h, today));
  if (!persistHabitsChecked(next, opts.storage)) return { ok: false, habits: current, error: 'quota' };
  return { ok: true, habits: next };
}

export function toggleHabit(habitId: string): DailyHabit[] {
  return toggleHabitChecked(habitId).habits;
}

export function addCustomHabitChecked(
  name: string,
  category: DailyHabit['category'],
  target: string,
  opts: { storage?: Storage | null; now?: number } = {},
): HabitMutationResult {
  const current = loadHabits(opts.storage);
  const cleanName = String(name ?? '').trim();
  const cleanTarget = String(target ?? '').trim();
  if (!cleanName) return { ok: false, habits: current, error: 'name' };
  if (cleanName.length > HABIT_NAME_MAX) return { ok: false, habits: current, error: 'name' };
  if (cleanTarget.length > HABIT_TARGET_MAX) return { ok: false, habits: current, error: 'target' };
  if (current.some((h) => h.name.trim().toLowerCase() === cleanName.toLowerCase())) {
    return { ok: false, habits: current, error: 'duplicate' };
  }
  if (current.length >= HABITS_MAX) return { ok: false, habits: current, error: 'limit' };
  const base = opts.now ?? Date.now();
  let id = `habit_${base.toString(36)}`;
  let n = 1;
  while (current.some((h) => h.id === id)) id = `habit_${base.toString(36)}_${n++}`;
  const next: DailyHabit[] = [
    ...current.map((h) => ({ ...h, completions: [...h.completions] })),
    {
      id,
      name: cleanName,
      category: HABIT_CATEGORIES.includes(category) ? category : 'health',
      target: cleanTarget,
      completions: [],
      streak: 0,
      bestStreak: 0,
      completionRate: 0,
    },
  ];
  const today = localIsoDate();
  next.forEach((h) => recalcHabit(h, today));
  if (!persistHabitsChecked(next, opts.storage)) return { ok: false, habits: current, error: 'quota' };
  return { ok: true, habits: next };
}

export function addCustomHabit(name: string, category: DailyHabit['category'], target: string): DailyHabit[] {
  return addCustomHabitChecked(name, category, target).habits;
}

export function removeHabitChecked(habitId: string, opts: { storage?: Storage | null } = {}): HabitMutationResult {
  const current = loadHabits(opts.storage);
  if (!current.some((h) => h.id === habitId)) return { ok: false, habits: current, error: 'not_found' };
  const next = current.filter((h) => h.id !== habitId);
  if (!persistHabitsChecked(next, opts.storage)) return { ok: false, habits: current, error: 'quota' };
  return { ok: true, habits: next };
}

export function getHabitStats(): HabitStats {
  const habits = loadHabits();
  const today = localIsoDate();

  let todayCompleted = 0;
  for (const h of habits) {
    if (h.completions.some((c) => c.date === today && c.done)) todayCompleted++;
  }

  const sortedByStreak = [...habits].sort((a, b) => b.streak - a.streak);

  // За 7 календарных дней (включая сегодня): знаменатель — все привычки × 7,
  // а не только те дни, когда пользователь вообще открывал отметки.
  const weekStart = shiftHabitDate(today, -6);
  let weekDone = 0;
  for (const h of habits) {
    weekDone += h.completions.filter((c) => c.done && c.date >= weekStart && c.date <= today).length;
  }
  const weekRate = habits.length > 0 ? Math.min(100, Math.round((weekDone / (habits.length * 7)) * 100)) : 0;

  return {
    totalHabits: habits.length,
    activeHabits: habits.filter((h) => h.completions.length > 0).length,
    todayCompleted,
    todayTotal: habits.length,
    weekCompletionRate: weekRate,
    bestHabit: sortedByStreak[0]
      ? { name: sortedByStreak[0].name, streak: sortedByStreak[0].streak }
      : { name: '', streak: 0 },
    worstHabit: sortedByStreak[sortedByStreak.length - 1]
      ? {
          name: sortedByStreak[sortedByStreak.length - 1].name,
          streak: sortedByStreak[sortedByStreak.length - 1].streak,
        }
      : { name: '', streak: 0 },
  };
}
