/**
 * trigger-point-locator.engine.ts — JT W2/W3: «Где болит» — области → мышцы, поиск по фразе.
 *
 * Чистый детерминированный движок (без React/сети):
 *  - область (16) → мышцы-кандидаты в порядке референса (порядок — не вероятность);
 *  - поиск по фразе («между лопатками», «висок», «жёсткая шея») по токенам:
 *    имя мышцы (EN/RU), ключевые слова, паттерны ТТ, ключевые слова областей;
 *  - фильтр списка мышц по области и по строке;
 *  - «12 самых частых» — по числу областей отражённой боли (метод приложения, помечен).
 */
import type { BodyPainRegionId, LocatorArea, LocatorData, TriggerMuscleDef } from '../../data/myofascial/types';
import { BODY_PAIN_REGIONS, painRegionKeywords } from '../../data/myofascial/mapping';

export interface LocatorSearchResult {
  areas: LocatorArea[];
  muscles: TriggerMuscleDef[];
}

/** Нормализация текста: нижний регистр, ё→е, пунктуация → пробел. */
export function normalizeLocatorText(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function tokenizeLocatorQuery(query: string): string[] {
  const norm = normalizeLocatorText(query);
  if (!norm) return [];
  return norm.split(/\s+/).filter((t) => t.length >= 2);
}

export function locatorAreas(locator: LocatorData | null | undefined): LocatorArea[] {
  return locator && Array.isArray(locator.areas) ? locator.areas : [];
}

export function locatorAreaById(locator: LocatorData | null | undefined, id: string): LocatorArea | undefined {
  return locatorAreas(locator).find((a) => a.id === id);
}

/** Мышцы области в порядке референса (пустые/неизвестные id отбрасываются). */
export function musclesForArea(
  locator: LocatorData | null | undefined,
  areaId: BodyPainRegionId | string,
  musclesById: Map<string, TriggerMuscleDef> | Record<string, TriggerMuscleDef>,
): TriggerMuscleDef[] {
  const area = locatorAreaById(locator, areaId);
  if (!area) return [];
  const get = (id: string) =>
    musclesById instanceof Map ? musclesById.get(id) : (musclesById as Record<string, TriggerMuscleDef>)[id];
  const out: TriggerMuscleDef[] = [];
  for (const ref of area.muscles) {
    const m = get(ref.muscleId);
    if (m) out.push(m);
  }
  return out;
}

export interface AreaCandidate {
  muscle: TriggerMuscleDef;
  /** Области выбора, в которых встречается мышца. */
  areas: BodyPainRegionId[];
}

/**
 * Кандидаты по 1–3 выбранным областям: объединение в порядке выбора областей,
 * внутри области — порядок референса; дубли схлопываются (первое вхождение).
 */
export function candidateMusclesForAreas(
  locator: LocatorData | null | undefined,
  areaIds: BodyPainRegionId[],
  musclesById: Map<string, TriggerMuscleDef> | Record<string, TriggerMuscleDef>,
  limit = 24,
): AreaCandidate[] {
  const get = (id: string) =>
    musclesById instanceof Map ? musclesById.get(id) : (musclesById as Record<string, TriggerMuscleDef>)[id];
  const seen = new Map<string, AreaCandidate>();
  const order: string[] = [];
  for (const areaId of areaIds) {
    const area = locatorAreaById(locator, areaId);
    if (!area) continue;
    for (const ref of area.muscles) {
      const m = get(ref.muscleId);
      if (!m) continue;
      const cur = seen.get(m.id);
      if (cur) {
        if (!cur.areas.includes(areaId)) cur.areas.push(areaId);
      } else {
        seen.set(m.id, { muscle: m, areas: [areaId] });
        order.push(m.id);
      }
    }
  }
  return order.slice(0, limit).map((id) => seen.get(id)!);
}

const blobCache = new WeakMap<TriggerMuscleDef, string>();

/** Текстовый «стог» мышцы для токен-матча (имя, RU, id, ТТ, паттерны, ключевые слова). */
export function muscleSearchBlob(m: TriggerMuscleDef): string {
  const cached = blobCache.get(m);
  if (cached) return cached;
  const parts: string[] = [m.name, m.nameRu || '', m.id.replace(/-/g, ' '), ...(m.searchTerms || [])];
  for (const rid of [...(m.regionIds || []), ...(m.referralRegionIds || [])]) {
    parts.push(rid.replace(/_/g, ' '), ...painRegionKeywords(rid));
  }
  for (const tp of m.triggerPoints || []) {
    parts.push(tp.label, tp.labelRu || '', tp.referralText, ...(tp.pattern || []));
  }
  for (const a of m.aggravators || []) parts.push(a);
  for (const c of m.complaints || []) parts.push(c);
  const blob = normalizeLocatorText(parts.join(' '));
  blobCache.set(m, blob);
  return blob;
}

/** Поиск по фразе: возвращает подходящие области и мышцы (все токены должны найтись). */
export function searchLocator(
  query: string,
  locator: LocatorData | null | undefined,
  muscles: TriggerMuscleDef[],
  opts: { limit?: number } = {},
): LocatorSearchResult {
  const tokens = tokenizeLocatorQuery(query);
  if (tokens.length === 0) return { areas: [], muscles: [] };
  const limit = opts.limit ?? 40;

  const areaBlob = (a: LocatorArea): string => {
    const meta = BODY_PAIN_REGIONS.find((r) => r.id === a.id);
    return normalizeLocatorText(
      [a.label, a.labelRu || '', meta?.labelRu || '', ...painRegionKeywords(a.id), ...(meta?.keywords || [])].join(' '),
    );
  };

  const areas = locatorAreas(locator).filter((a) => {
    const blob = areaBlob(a);
    return tokens.every((t) => blob.includes(t));
  });

  const scored: Array<{ m: TriggerMuscleDef; score: number }> = [];
  for (const m of muscles) {
    const blob = muscleSearchBlob(m);
    if (!tokens.every((t) => blob.includes(t))) continue;
    let score = m.trpCount || 0;
    const nameNorm = normalizeLocatorText(`${m.name} ${m.nameRu || ''} ${m.id.replace(/-/g, ' ')}`);
    const qNorm = tokens.join(' ');
    if (nameNorm === qNorm) score += 1000;
    else if (nameNorm.includes(qNorm)) score += 300;
    scored.push({ m, score });
  }
  scored.sort((a, b) => b.score - a.score || a.m.name.localeCompare(b.m.name));
  return { areas, muscles: scored.slice(0, limit).map((s) => s.m) };
}

/** Фильтр списка мышц: область (regionIds/referralRegionIds) и строка поиска. */
export function filterTriggerMuscles(
  muscles: TriggerMuscleDef[],
  opts: { regionId?: BodyPainRegionId | null; query?: string } = {},
): TriggerMuscleDef[] {
  const tokens = opts.query ? tokenizeLocatorQuery(opts.query) : [];
  return muscles.filter((m) => {
    if (opts.regionId) {
      const inRegion =
        (m.regionIds || []).includes(opts.regionId) || (m.referralRegionIds || []).includes(opts.regionId);
      if (!inRegion) return false;
    }
    if (tokens.length > 0) {
      const blob = muscleSearchBlob(m);
      if (!tokens.every((t) => blob.includes(t))) return false;
    }
    return true;
  });
}

/**
 * «Самые частые» мышцы: метод приложения — по числу областей отражённой боли
 * (referralRegionIds), затем по числу триггерных точек, затем по имени.
 * Помечается в UI как «по числу областей отражённой боли», не вероятность.
 */
export function frequentTriggerMuscles(muscles: TriggerMuscleDef[], limit = 12): TriggerMuscleDef[] {
  return [...muscles]
    .sort(
      (a, b) =>
        (b.referralRegionIds?.length || 0) - (a.referralRegionIds?.length || 0) ||
        (b.trpCount || 0) - (a.trpCount || 0) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}

/** Индекс мышц по id (для UI/движков). */
export function indexMusclesById(muscles: TriggerMuscleDef[]): Map<string, TriggerMuscleDef> {
  return new Map(muscles.map((m) => [m.id, m]));
}
