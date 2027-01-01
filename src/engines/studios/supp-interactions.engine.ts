/**
 * supp-interactions.engine.ts — S3 «Конфликты и синергии» стека БАД (R-SUPPS, HS-2).
 *
 * Никаких новых медицинских фактов: пары берутся из существующих баз проекта
 * (`ALL_INTERACTIONS`: `support-interactions-db.ts` + `support-synergy-network.ts`,
 * плюс ручные `conflicts/cautions/synergies` из `support-catalog-data.ts`).
 * Если для пары записи нет — `unknown` с пометкой «нет данных о взаимодействии»
 * (отсутствие записи НЕ означает безопасность). «Стеки эффектов» (groups) —
 * группировка позиций по системам каталога поддержки (`systems`/`organs`).
 */
import {
  ALL_INTERACTIONS,
  ORGAN_LABELS,
  SUPPORT_CATALOG_DATA,
  SYSTEM_LABELS_CATALOG,
} from '../../data/support-database';
import type { SupportCatalogEntry } from '../../data/support-catalog-data';
import { resolveInteractionId } from '../../data/support-interactions-db';
import { resolveCanonicalId } from '../../data/support-meta';

export type StackInteractionKind = 'conflict' | 'caution' | 'synergy' | 'unknown';
export type StackInteractionSeverity = 'high' | 'moderate' | 'low' | 'none';

export interface StackInteractionPair {
  a: string;
  b: string;
  kind: StackInteractionKind;
  severity: StackInteractionSeverity;
  note: string;
  source: string;
}

export interface StackEffectGroup {
  effect: string;
  items: string[];
  note: string;
}

export interface StackInteractionMatrixCell {
  a: string;
  b: string;
  kind: StackInteractionKind;
  severity: StackInteractionSeverity;
}

export interface StackInteractionReport {
  pairs: StackInteractionPair[];
  groups: StackEffectGroup[];
  matrix: StackInteractionMatrixCell[];
}

export interface AnalyzeStackOptions {
  /** Минимальный размер группы «стека эффектов» (по умолчанию 2 позиции). */
  minGroupSize?: number;
}

export const STACK_INTERACTION_KIND_LABELS: Record<StackInteractionKind, string> = {
  conflict: 'конфликт',
  caution: 'осторожно',
  synergy: 'синергия',
  unknown: 'нет данных',
};

export const STACK_INTERACTION_SEVERITY_LABELS: Record<StackInteractionSeverity, string> = {
  high: 'высокая',
  moderate: 'умеренная',
  low: 'низкая',
  none: '—',
};

export const UNKNOWN_INTERACTION_NOTE = 'нет данных о взаимодействии';

/** Алиасы id, которых нет в общем `ALIAS_MAP` (только нормализация данных движков). */
const EXTRA_ALIASES: Record<string, string> = {
  methylfolate: 'folate',
  selenium_sup: 'selenium',
  zinc_sup: 'zinc',
  carnitine: 'l_carnitine',
};

/** Канонический токен вещества для сравнения пар и покрытия (без новых фактов). */
export function canonicalStackId(raw: string): string {
  const key = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!key) return '';
  const extra = EXTRA_ALIASES[key] ?? key;
  const upper = extra.toUpperCase();
  const canonical = resolveCanonicalId(upper);
  const normalized = canonical && canonical !== upper ? canonical : extra;
  return resolveInteractionId(normalized);
}

/** Поиск записи каталога по id (прямо, в регистрах и через канонический алиас). */
export function stackCatalogEntry(id: string): SupportCatalogEntry | undefined {
  const raw = String(id ?? '').trim();
  if (!raw) return undefined;
  const data = SUPPORT_CATALOG_DATA;
  const lower = raw.toLowerCase();
  const upper = raw.toUpperCase();
  const canonUpper = resolveCanonicalId(upper);
  const canonLower = resolveCanonicalId(lower);
  return (
    data[raw] ||
    data[lower] ||
    data[upper] ||
    (canonUpper ? data[canonUpper] : undefined) ||
    (canonLower ? data[canonLower] : undefined)
  );
}

/** Человеческое имя вещества из каталога; для неизвестного — сам id. */
export function stackSubstanceName(id: string): string {
  const entry = stackCatalogEntry(id);
  return entry?.nameRu || entry?.name || String(id ?? '');
}

/** Точное/префиксное сопоставление введённого названия с id каталога. */
export function resolveCatalogIdByName(name: string): string | null {
  const q = String(name ?? '')
    .trim()
    .toLowerCase();
  if (!q) return null;
  let prefixMatch: string | null = null;
  for (const [id, entry] of Object.entries(SUPPORT_CATALOG_DATA)) {
    const ru = String(entry?.nameRu || '')
      .trim()
      .toLowerCase();
    const en = String(entry?.name || '')
      .trim()
      .toLowerCase();
    if (id.toLowerCase() === q || ru === q || en === q) return id;
    if (!prefixMatch && q.length >= 4 && (ru.startsWith(q) || en.startsWith(q))) {
      prefixMatch = id;
    }
  }
  return prefixMatch;
}

interface Candidate {
  kind: Exclude<StackInteractionKind, 'unknown'>;
  severity: StackInteractionSeverity;
  note: string;
  source: string;
}

const KIND_RANK: Record<Exclude<StackInteractionKind, 'unknown'>, number> = {
  conflict: 3,
  caution: 2,
  synergy: 1,
};

const SEVERITY_RANK: Record<StackInteractionSeverity, number> = {
  high: 3,
  moderate: 2,
  low: 1,
  none: 0,
};

function mapSeverity(raw: unknown): StackInteractionSeverity {
  const s = String(raw ?? '').toUpperCase();
  if (s === 'HIGH') return 'high';
  if (s === 'LOW') return 'low';
  return 'moderate';
}

function pairKey(a: string, b: string): string {
  return a <= b ? `${a}\u0001${b}` : `${b}\u0001${a}`;
}

function interactionNote(ix: { notes?: string; mechanisms?: string[]; effect?: string }): string {
  const notes = typeof ix.notes === 'string' ? ix.notes.trim() : '';
  if (notes) return notes;
  const mechanisms = Array.isArray(ix.mechanisms) ? ix.mechanisms : [];
  const mech = mechanisms.find((m) => typeof m === 'string' && m.trim());
  if (mech) return mech.trim();
  const effect = typeof ix.effect === 'string' ? ix.effect.trim() : '';
  return effect || 'взаимодействие из базы проекта';
}

function interactionSource(interactionId: string): string {
  return interactionId.startsWith('NET_')
    ? `support-synergy-network.ts:${interactionId}`
    : `support-interactions-db.ts:${interactionId}`;
}

// Индекс существующих пар из ALL_INTERACTIONS (INTERACTIONS_DB + SYNERGY_NETWORK).
const INTERACTION_INDEX = new Map<string, Candidate[]>();
for (const ix of ALL_INTERACTIONS) {
  const ta = canonicalStackId(ix.substanceA);
  const tb = canonicalStackId(ix.substanceB);
  if (!ta || !tb || ta === tb) continue;
  if (ix.type !== 'conflict' && ix.type !== 'caution' && ix.type !== 'synergy') continue;
  const key = pairKey(ta, tb);
  const list = INTERACTION_INDEX.get(key) ?? [];
  list.push({
    kind: ix.type,
    severity: mapSeverity(ix.severity),
    note: interactionNote(ix),
    source: interactionSource(ix.interactionId),
  });
  INTERACTION_INDEX.set(key, list);
}

const CATALOG_LISTS: Array<{
  field: 'conflicts' | 'cautions' | 'synergies';
  kind: Exclude<StackInteractionKind, 'unknown'>;
}> = [
  { field: 'conflicts', kind: 'conflict' },
  { field: 'cautions', kind: 'caution' },
  { field: 'synergies', kind: 'synergy' },
];

function catalogCandidatesFor(entry: SupportCatalogEntry, counterpartToken: string): Candidate[] {
  const out: Candidate[] = [];
  for (const { field, kind } of CATALOG_LISTS) {
    const list = (entry[field] || []) as Array<{
      with?: string;
      effect?: string;
      mechanism?: string;
      severity?: string;
    }>;
    for (const item of list) {
      if (!item || !item.with) continue;
      if (canonicalStackId(item.with) !== counterpartToken) continue;
      const note = String(item.mechanism || item.effect || '').trim() || 'взаимодействие из каталога';
      out.push({
        kind,
        severity: mapSeverity(item.severity),
        note,
        source: `support-catalog-data.ts:${entry.id || 'entry'}.${field}`,
      });
    }
  }
  return out;
}

function pickBest(candidates: Candidate[]): Candidate | null {
  if (candidates.length === 0) return null;
  const bestByKind = new Map<Exclude<StackInteractionKind, 'unknown'>, Candidate>();
  for (const c of candidates) {
    const prev = bestByKind.get(c.kind);
    if (!prev || SEVERITY_RANK[c.severity] > SEVERITY_RANK[prev.severity]) {
      bestByKind.set(c.kind, c);
    }
  }
  let chosen: Candidate | undefined;
  for (const c of bestByKind.values()) {
    if (
      !chosen ||
      KIND_RANK[c.kind] > KIND_RANK[chosen.kind] ||
      (KIND_RANK[c.kind] === KIND_RANK[chosen.kind] && SEVERITY_RANK[c.severity] > SEVERITY_RANK[chosen.severity])
    ) {
      chosen = c;
    }
  }
  return chosen ?? null;
}

function resolvePair(
  a: string,
  b: string,
  tokenA: string,
  tokenB: string,
  stackIds: string[],
  stackTokens: string[],
): Omit<StackInteractionPair, 'a' | 'b'> {
  const key = pairKey(tokenA, tokenB);
  const candidates: Candidate[] = [...(INTERACTION_INDEX.get(key) || [])];
  for (let i = 0; i < stackIds.length; i += 1) {
    const token = stackTokens[i];
    if (token !== tokenA && token !== tokenB) continue;
    const entry = stackCatalogEntry(stackIds[i]);
    if (!entry) continue;
    const counterpart = token === tokenA ? tokenB : tokenA;
    candidates.push(...catalogCandidatesFor(entry, counterpart));
  }
  const best = pickBest(candidates);
  if (!best) {
    return {
      kind: 'unknown',
      severity: 'none',
      note: UNKNOWN_INTERACTION_NOTE,
      source: 'нет данных',
    };
  }
  return {
    kind: best.kind,
    severity: best.severity,
    note: best.note,
    source: best.source,
  };
}

function buildEffectGroups(ids: string[], tokens: string[], minGroupSize: number): StackEffectGroup[] {
  const byEffect = new Map<string, string[]>();
  for (let i = 0; i < ids.length; i += 1) {
    if (!tokens[i]) continue;
    const entry = stackCatalogEntry(ids[i]);
    if (!entry) continue;
    const labels: string[] = [];
    for (const sys of entry.systems || []) {
      const label = String(SYSTEM_LABELS_CATALOG[sys] || sys || '').trim();
      if (label) labels.push(label);
    }
    if (labels.length === 0) {
      for (const organ of entry.organs || []) {
        const label = ORGAN_LABELS[organ];
        if (label) labels.push(label);
      }
    }
    for (const label of new Set(labels)) {
      const list = byEffect.get(label) ?? [];
      list.push(ids[i]);
      byEffect.set(label, list);
    }
  }
  const minSize = Math.max(1, Math.trunc(minGroupSize || 2));
  const groups: StackEffectGroup[] = [];
  for (const [effect, items] of byEffect.entries()) {
    if (items.length < minSize) continue;
    groups.push({
      effect,
      items,
      note: `общая система по каталогу поддержки (support-catalog-data.ts: systems; ${items.length} поз.)`,
    });
  }
  groups.sort((a, b) => b.items.length - a.items.length || a.effect.localeCompare(b.effect, 'ru'));
  return groups;
}

/**
 * Анализ стека: пары (конфликт/осторожно/синергия/нет данных), группы «стеки эффектов»
 * и матрица «мой стек × стек» (упорядоченные пары без диагонали).
 */
export function analyzeStackInteractions(stackIds: string[], opts: AnalyzeStackOptions = {}): StackInteractionReport {
  const ids: string[] = [];
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(stackIds) ? stackIds : []) {
    const id = String(raw ?? '').trim();
    if (!id) continue;
    const token = canonicalStackId(id);
    if (!token || seen.has(token)) continue;
    seen.add(token);
    ids.push(id);
    tokens.push(token);
  }

  const pairs: StackInteractionPair[] = [];
  const cellByKey = new Map<string, { kind: StackInteractionKind; severity: StackInteractionSeverity }>();
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const resolved = resolvePair(ids[i], ids[j], tokens[i], tokens[j], ids, tokens);
      pairs.push({ a: ids[i], b: ids[j], ...resolved });
      cellByKey.set(`${ids[i]}\u0000${ids[j]}`, { kind: resolved.kind, severity: resolved.severity });
      cellByKey.set(`${ids[j]}\u0000${ids[i]}`, { kind: resolved.kind, severity: resolved.severity });
    }
  }

  const matrix: StackInteractionMatrixCell[] = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = 0; j < ids.length; j += 1) {
      if (i === j) continue;
      const cell = cellByKey.get(`${ids[i]}\u0000${ids[j]}`);
      if (!cell) continue;
      matrix.push({ a: ids[i], b: ids[j], kind: cell.kind, severity: cell.severity });
    }
  }

  const groups = buildEffectGroups(ids, tokens, opts.minGroupSize ?? 2);
  return { pairs, groups, matrix };
}
