/**
 * strength-sport-plan-source.engine.ts — провенанс плана ТА/стронга и детерминированный
 * хэш входа (TP-C-01 / TP-C-02, волна 2A).
 *
 * Инварианты:
 *  - чистый детерминированный модуль: без DOM, хранилища, времени, случайности и внешних модулей;
 *  - каноническая сериализация входа: рекурсивная сортировка ключей, отбрасывание undefined,
 *    массивы сохраняют порядок; UI-only `workMode` и транзитный `previousPlanId`
 *    исключаются на верхнем уровне и внутри `inputSnapshot`;
 *  - одинаковый вход → одинаковый `inputSnapshotHash` и `plan.id` (worker = sync);
 *  - функции не мутируют входы; одинаковые аргументы дают одинаковый результат.
 */

export interface StrengthSportPlanSource {
  path: 'catalog' | 'builder';
  origin: 'template' | 'adapted' | 'builder';
  programId?: string;
  programTitle?: string;
  programVersion?: string;
  mode?: 'faithful' | 'adapt';
  provenance?: {
    sourceLine: string;
    sourceStatus: 'explicit' | 'not_stated';
    sourceKind?: string;
    sourceRef?: string;
    verifiedAt?: string;
  };
  adaptations?: Array<{
    kind:
      | 'safety_swap'
      | 'exclusion_swap'
      | 'mobility_swap'
      | 'equipment_fallback'
      | 'ui_weakpoint'
      | 'diagnostic_gate'
      | 'template_adapt';
    fromId?: string;
    toId?: string;
    reason?: string;
  }>;
  engineGenerated?: string[];
  inputSnapshotHash: string;
  generatedBy?: 'worker' | 'sync';
  derivedFrom?: Array<{ kind: 'duplicate' | 'replan' | 'mesocycle' | 'copy' | string; note?: string }>;
}

type PlanProvenance = NonNullable<StrengthSportPlanSource['provenance']>;
type PlanAdaptation = NonNullable<StrengthSportPlanSource['adaptations']>[number];
type PlanDerivation = NonNullable<StrengthSportPlanSource['derivedFrom']>[number];

const PLAN_SOURCE_PATHS = new Set<string>(['catalog', 'builder']);
const PLAN_SOURCE_ORIGINS = new Set<string>(['template', 'adapted', 'builder']);
const PLAN_SOURCE_MODES = new Set<string>(['faithful', 'adapt']);
const PLAN_SOURCE_GENERATED_BY = new Set<string>(['worker', 'sync']);
const PLAN_SOURCE_STATUSES = new Set<string>(['explicit', 'not_stated']);
const PLAN_ADAPTATION_KINDS = new Set<string>([
  'safety_swap',
  'exclusion_swap',
  'mobility_swap',
  'equipment_fallback',
  'ui_weakpoint',
  'diagnostic_gate',
  'template_adapt',
]);

const TRANSIENT_INPUT_KEYS = new Set<string>(['workMode', 'previousPlanId', 'pedContext']);
const CANONICAL_MAX_DEPTH = 64;

const LEGACY_SOURCE_TEXT = 'Происхождение не записано (старый план)';

function canonicalValue(value: unknown, stripTransient: boolean, stack: WeakSet<object>, depth: number): string {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'string') return JSON.stringify(value) ?? 'null';
  if (type === 'number') return Number.isFinite(value as number) ? (JSON.stringify(value) ?? 'null') : 'null';
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type === 'undefined' || type === 'function' || type === 'symbol') return 'null';
  if (type === 'bigint') return JSON.stringify(String(value)) ?? 'null';
  if (depth >= CANONICAL_MAX_DEPTH) return 'null';

  const obj = value as object;
  if (stack.has(obj)) return 'null';
  stack.add(obj);
  try {
    if (Array.isArray(value)) {
      const parts = value.map((item) => {
        if (item === undefined || typeof item === 'function' || typeof item === 'symbol') return 'null';
        return canonicalValue(item, false, stack, depth + 1);
      });
      return `[${parts.join(',')}]`;
    }
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => {
        if (stripTransient && TRANSIENT_INPUT_KEYS.has(key)) return false;
        const child = record[key];
        return child !== undefined && typeof child !== 'function' && typeof child !== 'symbol';
      })
      .sort();
    const parts = keys.map((key) => {
      const childStrip = stripTransient && key === 'inputSnapshot';
      return `${JSON.stringify(key)}:${canonicalValue(record[key], childStrip, stack, depth + 1)}`;
    });
    return `{${parts.join(',')}}`;
  } finally {
    stack.delete(obj);
  }
}

/**
 * Стабильная JSON-сериализация входа для хэша: ключи объектов сортируются рекурсивно,
 * undefined/функции/символы в объектах отбрасываются, массивы сохраняют порядок
 * (undefined-элемент массива → null, как в JSON). Исключаются только UI-only `workMode`
 * и транзитный `previousPlanId` на верхнем уровне и внутри `inputSnapshot`;
 * реальные параметры входа не удаляются.
 */
export function canonicalizeInputForHash(input: unknown): string {
  return canonicalValue(input, true, new WeakSet<object>(), 0);
}

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const FNV_SECOND_SEED = 0x9e3779b9;

function fnv1a32(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Короткий стабильный хэш канонизированного входа: два 32-битных FNV-1a (64 бита) → base36.
 * Не криптография: используется для провенанса, идемпотентности и дедупликации.
 */
export function hashInputSnapshot(input: unknown): string {
  const canonical = canonicalizeInputForHash(input);
  const first = fnv1a32(canonical, FNV_OFFSET_BASIS);
  const second = fnv1a32(canonical, FNV_SECOND_SEED);
  return `${first.toString(36).padStart(7, '0')}${second.toString(36).padStart(7, '0')}`;
}

/** Детерминированный id плана: `ss_<path>_<hash>` (+ `_<derivedKind>` для производных). */
export function buildDeterministicPlanId(args: {
  path: 'catalog' | 'builder';
  inputHash: string;
  derivedKind?: string;
}): string {
  const base = `ss_${args.path}_${args.inputHash}`;
  const kind = typeof args.derivedKind === 'string' ? args.derivedKind.trim() : '';
  return kind ? `${base}_${kind}` : base;
}

function cloneProvenance(provenance: PlanProvenance): PlanProvenance {
  const out: PlanProvenance = {
    sourceLine: provenance.sourceLine,
    sourceStatus: provenance.sourceStatus,
  };
  if (provenance.sourceKind !== undefined) out.sourceKind = provenance.sourceKind;
  if (provenance.sourceRef !== undefined) out.sourceRef = provenance.sourceRef;
  if (provenance.verifiedAt !== undefined) out.verifiedAt = provenance.verifiedAt;
  return out;
}

function cloneAdaptation(adaptation: PlanAdaptation): PlanAdaptation {
  const out: PlanAdaptation = { kind: adaptation.kind };
  if (adaptation.fromId !== undefined) out.fromId = adaptation.fromId;
  if (adaptation.toId !== undefined) out.toId = adaptation.toId;
  if (adaptation.reason !== undefined) out.reason = adaptation.reason;
  return out;
}

function cloneDerivation(derivation: PlanDerivation): PlanDerivation {
  const out: PlanDerivation = { kind: derivation.kind };
  if (derivation.note !== undefined) out.note = derivation.note;
  return out;
}

function cloneSource(source: StrengthSportPlanSource): StrengthSportPlanSource {
  const out: StrengthSportPlanSource = {
    path: source.path,
    origin: source.origin,
    inputSnapshotHash: source.inputSnapshotHash,
  };
  if (source.programId !== undefined) out.programId = source.programId;
  if (source.programTitle !== undefined) out.programTitle = source.programTitle;
  if (source.programVersion !== undefined) out.programVersion = source.programVersion;
  if (source.mode !== undefined) out.mode = source.mode;
  if (source.provenance !== undefined) out.provenance = cloneProvenance(source.provenance);
  if (source.adaptations !== undefined) out.adaptations = source.adaptations.map(cloneAdaptation);
  if (source.engineGenerated !== undefined) out.engineGenerated = [...source.engineGenerated];
  if (source.generatedBy !== undefined) out.generatedBy = source.generatedBy;
  if (source.derivedFrom !== undefined) out.derivedFrom = source.derivedFrom.map(cloneDerivation);
  return out;
}

/** Собрать `plan.source` из плоского описания; вход не мутируется, вложенные значения копируются. */
export function buildPlanSource(input: {
  path: 'catalog' | 'builder';
  origin: 'template' | 'adapted' | 'builder';
  inputHash: string;
  programId?: string;
  programTitle?: string;
  programVersion?: string;
  mode?: 'faithful' | 'adapt';
  provenance?: StrengthSportPlanSource['provenance'];
  adaptations?: StrengthSportPlanSource['adaptations'];
  engineGenerated?: string[];
  generatedBy?: 'worker' | 'sync';
  derivedFrom?: StrengthSportPlanSource['derivedFrom'];
}): StrengthSportPlanSource {
  const out: StrengthSportPlanSource = {
    path: input.path,
    origin: input.origin,
    inputSnapshotHash: input.inputHash,
  };
  if (input.programId !== undefined) out.programId = input.programId;
  if (input.programTitle !== undefined) out.programTitle = input.programTitle;
  if (input.programVersion !== undefined) out.programVersion = input.programVersion;
  if (input.mode !== undefined) out.mode = input.mode;
  if (input.provenance !== undefined) out.provenance = cloneProvenance(input.provenance);
  if (input.adaptations !== undefined) out.adaptations = input.adaptations.map(cloneAdaptation);
  if (input.engineGenerated !== undefined) out.engineGenerated = [...input.engineGenerated];
  if (input.generatedBy !== undefined) out.generatedBy = input.generatedBy;
  if (input.derivedFrom !== undefined) out.derivedFrom = input.derivedFrom.map(cloneDerivation);
  return out;
}

/**
 * Аддитивно добавить адаптации к источнику. Дедупликация по кортежу
 * `kind|fromId|toId|reason`; исходный объект и переданный массив не мутируются.
 */
export function mergeSourceAdaptations(
  source: StrengthSportPlanSource | undefined,
  adaptations: StrengthSportPlanSource['adaptations'],
): StrengthSportPlanSource | undefined {
  if (!source) return undefined;
  const existing = Array.isArray(source.adaptations) ? source.adaptations : [];
  const incoming = Array.isArray(adaptations) ? adaptations : [];
  const seen = new Set<string>();
  const merged: PlanAdaptation[] = [];
  for (const item of [...existing, ...incoming]) {
    if (!item || typeof item !== 'object' || typeof item.kind !== 'string') continue;
    const dedupKey = JSON.stringify([item.kind, item.fromId ?? '', item.toId ?? '', item.reason ?? '']);
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    merged.push(cloneAdaptation(item));
  }
  const out = cloneSource(source);
  if (merged.length > 0 || Array.isArray(source.adaptations)) {
    out.adaptations = merged;
  } else {
    delete out.adaptations;
  }
  return out;
}

/** Добавить запись производной операции (дубль/replan/мезоцикл/копия), не мутируя источник. */
export function appendDerivation(
  source: StrengthSportPlanSource | undefined,
  kind: string,
  note?: string,
): StrengthSportPlanSource | undefined {
  if (!source) return undefined;
  const out = cloneSource(source);
  const list = Array.isArray(out.derivedFrom) ? out.derivedFrom : [];
  const entry: PlanDerivation = { kind };
  if (note !== undefined) entry.note = note;
  list.push(entry);
  out.derivedFrom = list;
  return out;
}

function formatAdaptationSummary(adaptation: PlanAdaptation): string {
  const hasIds = adaptation.fromId !== undefined || adaptation.toId !== undefined;
  const arrow = hasIds ? ` ${adaptation.fromId ?? '?'}→${adaptation.toId ?? '?'}` : '';
  const reason = adaptation.reason ? ` (${adaptation.reason})` : '';
  return `${adaptation.kind}${arrow}${reason}`;
}

function formatAdaptationsList(adaptations: PlanAdaptation[]): string {
  if (!adaptations.length) return 'нет';
  return adaptations.map(formatAdaptationSummary).join('; ');
}

const ENGINE_GENERATED_LABELS: Record<string, string> = {
  warmup: 'разминка',
  rest: 'отдых',
  tempo: 'темп',
  deload_scale: 'делод по чек-ину',
  date_taper: 'тейпер по дате',
  outer_taper: 'внешний тейпер',
  gentle_injury: 'щадящий режим по травме',
  equipment_fallback: 'замена по инвентарю',
  tm_factor: 'коэффициент ПМ',
  female_coeff: 'женский коэффициент',
  contest_progression: 'прогрессия к старту',
};

const DERIVATION_LABELS: Record<string, string> = {
  duplicate: 'дубль недели/дня',
  copy: 'копия плана',
  replan: 'пересборка остатка',
  mesocycle: 'следующий мезоцикл',
};

function formatEngineGeneratedList(list: string[]): string {
  return list.map((k) => ENGINE_GENERATED_LABELS[k] || k).join(', ');
}

function formatDerivationsList(list: PlanDerivation[]): string {
  return list
    .map((d) => {
      const label = DERIVATION_LABELS[d.kind] || d.kind;
      return d.note ? `${label} (${d.note})` : label;
    })
    .join('; ');
}

function provenanceExtras(source: StrengthSportPlanSource): string {
  const parts: string[] = [];
  if (Array.isArray(source.engineGenerated) && source.engineGenerated.length) {
    parts.push(`сегменты движка: ${formatEngineGeneratedList(source.engineGenerated)}`);
  }
  if (Array.isArray(source.derivedFrom) && source.derivedFrom.length) {
    parts.push(`производные: ${formatDerivationsList(source.derivedFrom)}`);
  }
  return parts.length ? ` · ${parts.join(' · ')}` : '';
}

/** Человекочитаемое описание происхождения плана (для UI/печати/экспорта). */
export function formatPlanSourceText(source: StrengthSportPlanSource | undefined): string {
  if (!source) return LEGACY_SOURCE_TEXT;

  const adaptations = Array.isArray(source.adaptations) ? source.adaptations : [];

  if (source.path === 'builder') {
    let text = `Происхождение: сгенерировано движком · вход ${source.inputSnapshotHash}`;
    if (adaptations.length) text += ` · адаптации: ${formatAdaptationsList(adaptations)}`;
    text += provenanceExtras(source);
    return text;
  }

  const label = source.programTitle || source.programId || 'без названия';
  const provenance = source.provenance;
  const sourceText =
    provenance &&
    provenance.sourceStatus === 'explicit' &&
    typeof provenance.sourceLine === 'string' &&
    provenance.sourceLine.trim()
      ? provenance.sourceLine.trim()
      : 'не указан';

  let text = `Происхождение: готовая программа „${label}“ (источник: ${sourceText})`;
  if (source.mode) text += ` · режим ${source.mode}`;
  text += ` · адаптации: ${formatAdaptationsList(adaptations)}`;
  text += provenanceExtras(source);
  return text;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

/**
 * Валидация формы `plan.source` для импорта/миграции. Проверяются только известные поля
 * (JSON-примитивы/массивы); неизвестные дополнительные поля допускаются и игнорируются.
 */
export function isPlanSourceShape(value: unknown): value is StrengthSportPlanSource {
  if (!isRecord(value)) return false;
  if (typeof value.path !== 'string' || !PLAN_SOURCE_PATHS.has(value.path)) return false;
  if (typeof value.origin !== 'string' || !PLAN_SOURCE_ORIGINS.has(value.origin)) return false;
  if (typeof value.inputSnapshotHash !== 'string' || !value.inputSnapshotHash.trim()) return false;

  if (
    !isOptionalString(value.programId) ||
    !isOptionalString(value.programTitle) ||
    !isOptionalString(value.programVersion)
  ) {
    return false;
  }
  if (value.mode !== undefined && (typeof value.mode !== 'string' || !PLAN_SOURCE_MODES.has(value.mode))) {
    return false;
  }
  if (
    value.generatedBy !== undefined &&
    (typeof value.generatedBy !== 'string' || !PLAN_SOURCE_GENERATED_BY.has(value.generatedBy))
  ) {
    return false;
  }

  if (value.provenance !== undefined) {
    const provenance = value.provenance;
    if (!isRecord(provenance)) return false;
    if (typeof provenance.sourceLine !== 'string') return false;
    if (typeof provenance.sourceStatus !== 'string' || !PLAN_SOURCE_STATUSES.has(provenance.sourceStatus)) {
      return false;
    }
    if (
      !isOptionalString(provenance.sourceKind) ||
      !isOptionalString(provenance.sourceRef) ||
      !isOptionalString(provenance.verifiedAt)
    ) {
      return false;
    }
  }

  if (value.adaptations !== undefined) {
    if (!Array.isArray(value.adaptations)) return false;
    for (const raw of value.adaptations) {
      if (!isRecord(raw)) return false;
      if (typeof raw.kind !== 'string' || !PLAN_ADAPTATION_KINDS.has(raw.kind)) return false;
      if (!isOptionalString(raw.fromId) || !isOptionalString(raw.toId) || !isOptionalString(raw.reason)) {
        return false;
      }
    }
  }

  if (value.engineGenerated !== undefined) {
    if (!Array.isArray(value.engineGenerated)) return false;
    if (!value.engineGenerated.every((item) => typeof item === 'string')) return false;
  }

  if (value.derivedFrom !== undefined) {
    if (!Array.isArray(value.derivedFrom)) return false;
    for (const raw of value.derivedFrom) {
      if (!isRecord(raw)) return false;
      if (typeof raw.kind !== 'string' || !raw.kind.trim()) return false;
      if (!isOptionalString(raw.note)) return false;
    }
  }

  return true;
}
