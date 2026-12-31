/**
 * desktop-data-search.ts — сквозной поиск по данным для командной палитры
 * Windows-версии (2.0 «Precision Glass Workspace»).
 *
 * Провайдеры ленивые: тяжёлые каталоги (упражнения, продукты, дневник
 * анализов, заметки, планер) подгружаются динамическими import() только при
 * запросе длиной ≥ 2 символов. Каждый провайдер изолирован try/catch и при
 * сбое возвращает пустой список. Статьи — маленький статический манифест.
 */

import { ARTICLES_MANIFEST } from '../data/articles-manifest';
import { searchLocalFoods } from '../engines/food-search.engine';
import type { CoachNote } from '../engines/coach/coach-notes.engine';
import type { CoachTask } from '../engines/coach/coach-planner.engine';
import type { AgendaSourceId } from '../engines/coach/coach-agenda.engine';
import { localIsoDate, shiftIsoDate } from './local-date';

export type DesktopDataKind =
  'exercise' | 'food' | 'lab' | 'note' | 'task' | 'article' | 'workout' | 'supplement' | 'calendar' | 'biomech';

export interface DesktopDataHit {
  /** Уникальный id: kind + ':' + id источника. */
  id: string;
  kind: DesktopDataKind;
  /** Отображаемое название (RU). */
  title: string;
  /** Короткий контекст: «Упражнение · Грудь», «Продукт · 120 ккал/100 г». */
  subtitle?: string;
  /** Куда перейти при выборе. */
  route: { tab: string; subTab: string | null };
  /** Дополнительные условия поиска (lowercase). */
  keywords?: string[];
}

export const DESKTOP_DATA_KIND_LABELS: Record<DesktopDataKind, string> = {
  exercise: 'Упражнение',
  food: 'Продукт',
  lab: 'Анализ',
  note: 'Заметка',
  task: 'Задача',
  article: 'Статья',
  workout: 'Тренировка',
  supplement: 'Добавка',
  calendar: 'Событие',
  biomech: 'Биомеханика',
};

const MIN_QUERY_LENGTH = 2;
const DEFAULT_LIMIT_PER_KIND = 5;
const MAX_LIMIT_PER_KIND = 5;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 20;
/** Окно авто-событий планёра для поиска «Календарь»: 7 дней назад … 21 вперёд. */
const CALENDAR_PAST_DAYS = 7;
const CALENDAR_FUTURE_DAYS = 21;
const CALENDAR_DETAIL_MAX = 80;

/** Подписи категорий статей — как в ArticlesScreen. */
const ARTICLE_CATEGORY_RU: Record<string, string> = {
  pharma: 'Фарма',
  labs: 'Анализы',
  training: 'Тренировки',
  nutrition: 'Питание',
  support: 'Поддержка',
  other: 'Прочее',
};

/** Lowercase, ё → е, схлопывание пробелов и обрезка. */
export function normalizeDesktopDataQuery(query: string): string {
  if (typeof query !== 'string') return '';
  return query.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function normalizeForMatch(value: unknown): string {
  return typeof value === 'string' ? normalizeDesktopDataQuery(value) : '';
}

/**
 * Сопоставление запроса с названием/ключевыми словами.
 * Возвращает ранг (меньше — выше): 0 exact, 1 prefix названия, 2 префикс
 * слова названия, 3 подстрока названия, 4 совпадение только в keywords.
 * null — не совпало (каждый токен запроса должен найтись).
 */
function scoreHit(query: string, tokens: readonly string[], title: string, keywords: readonly string[]): number | null {
  const titleNorm = normalizeDesktopDataQuery(title);
  const haystack = [titleNorm, ...keywords.map(normalizeForMatch)].filter(Boolean).join(' ');
  if (!tokens.length || !tokens.every((token) => haystack.includes(token))) return null;
  if (titleNorm === query) return 0;
  if (titleNorm.startsWith(query)) return 1;
  const titleWords = titleNorm.split(' ').filter(Boolean);
  if (tokens.every((token) => titleWords.some((word) => word.startsWith(token)))) return 2;
  if (tokens.every((token) => titleNorm.includes(token))) return 3;
  return 4;
}

function dedupeStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

interface RankedHit {
  score: number;
  order: number;
  done?: boolean;
  hit: DesktopDataHit;
}

function sortRanked(ranked: RankedHit[], limit: number): DesktopDataHit[] {
  ranked.sort((a, b) => a.score - b.score || Number(a.done === true) - Number(b.done === true) || a.order - b.order);
  return ranked.slice(0, Math.max(0, limit)).map((entry) => entry.hit);
}

function clampLimit(value: number | undefined, fallback: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const n = Math.floor(value);
  if (n <= 0) return 0;
  return Math.min(max, n);
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/* ── Провайдеры ─────────────────────────────────────────────────────────── */

async function searchExerciseHits(query: string, tokens: readonly string[], limit: number): Promise<DesktopDataHit[]> {
  const catalogMod = await import('../engines/studios/exercise-catalog-v2.engine');
  const catalog = typeof catalogMod.loadExerciseCatalogV2 === 'function' ? catalogMod.loadExerciseCatalogV2() : [];
  if (!Array.isArray(catalog) || catalog.length === 0) return [];

  let legacyMod: typeof import('./exercise-catalog') | null = null;
  const ranked: RankedHit[] = [];
  let order = 0;

  for (const ex of catalog) {
    const currentOrder = order++;
    if (!ex || typeof ex.id !== 'string' || !ex.id || typeof ex.name !== 'string' || !ex.name.trim()) {
      continue;
    }

    let legacyId: string | null = null;
    if (typeof catalogMod.getExerciseV2Enrichment === 'function') {
      try {
        legacyId = catalogMod.getExerciseV2Enrichment(ex)?.legacyId ?? null;
      } catch {
        legacyId = null;
      }
    }

    let legacyName: string | undefined;
    if (legacyId) {
      try {
        if (!legacyMod) legacyMod = await import('./exercise-catalog');
        if (typeof legacyMod.getExerciseByIdFull === 'function') {
          legacyName = legacyMod.getExerciseByIdFull(legacyId)?.name;
        }
      } catch {
        legacyName = undefined;
      }
    }

    const title = typeof legacyName === 'string' && legacyName.trim() ? legacyName.trim() : ex.name.trim();
    const primary = Array.isArray(ex.primary)
      ? ex.primary.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
      : [];
    const secondary = Array.isArray(ex.secondary)
      ? ex.secondary.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
      : [];

    const muscleLabel = (muscle: string): string => {
      if (typeof catalogMod.muscleLabelRu === 'function') {
        try {
          return catalogMod.muscleLabelRu(muscle) || muscle;
        } catch {
          return muscle;
        }
      }
      return muscle;
    };
    const primaryRu = primary.map(muscleLabel).filter(Boolean);
    const secondaryRu = secondary.map(muscleLabel).filter(Boolean);

    let equipmentLabel = '';
    const equipment = typeof ex.equipment === 'string' ? ex.equipment.trim() : '';
    if (equipment) {
      if (typeof catalogMod.equipmentLabelRu === 'function') {
        try {
          equipmentLabel = catalogMod.equipmentLabelRu(equipment) || equipment;
        } catch {
          equipmentLabel = equipment;
        }
      } else {
        equipmentLabel = equipment;
      }
    }

    const keywords = dedupeStrings(
      [
        title,
        ex.id,
        ex.name,
        ...primary,
        ...secondary,
        ...primaryRu,
        ...secondaryRu,
        equipment,
        equipmentLabel,
        typeof ex.category === 'string' ? ex.category : '',
      ]
        .map(normalizeForMatch)
        .filter(Boolean),
    );

    const score = scoreHit(query, tokens, title, keywords);
    if (score === null) continue;

    const muscles = primaryRu.slice(0, 2).join(', ');
    const hit: DesktopDataHit = {
      id: `exercise:${ex.id}`,
      kind: 'exercise',
      title,
      subtitle: muscles ? `Упражнение · ${muscles}` : 'Упражнение',
      route: { tab: 'training', subTab: 'library' },
      keywords: keywords.slice(0, 12),
    };
    ranked.push({ score, order: currentOrder, hit });
  }

  return sortRanked(ranked, limit);
}

async function searchFoodHits(query: string, limit: number): Promise<DesktopDataHit[]> {
  if (limit <= 0) return [];
  const mod = await import('./nutrition-database');
  const db = Array.isArray(mod.FOOD_DB) ? mod.FOOD_DB : [];
  const items = db.filter((item) => !!item && typeof item.name === 'string' && item.name.trim().length > 0);
  if (items.length === 0) return [];

  const matches = searchLocalFoods(items, query, limit);
  const hits: DesktopDataHit[] = [];
  for (const match of Array.isArray(matches) ? matches : []) {
    const item = match?.item;
    if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
    const name = item.name.trim();
    const sourceId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : name;
    const kcal = Number(item.kcal);
    hits.push({
      id: `food:${sourceId}`,
      kind: 'food',
      title: name,
      subtitle: Number.isFinite(kcal) ? `Продукт · ${Math.round(kcal)} ккал/100 г` : 'Продукт',
      route: { tab: 'nutrition', subTab: 'diary' },
      keywords: dedupeStrings([normalizeForMatch(name), normalizeForMatch(item.category)]),
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

async function searchLabHits(query: string, tokens: readonly string[], limit: number): Promise<DesktopDataHit[]> {
  const mod = await import('../engines/lab-diary.engine');
  const diary = typeof mod.getLabDiary === 'function' ? mod.getLabDiary() : [];
  const entries = Array.isArray(diary) ? diary : [];

  const markers = new Map<string, { name: string; count: number; order: number }>();
  let order = 0;
  for (const day of entries) {
    if (!day || typeof day !== 'object' || !Array.isArray(day.markers)) continue;
    const seenInDay = new Set<string>();
    for (const marker of day.markers) {
      if (!marker || typeof marker !== 'object') continue;
      const code = typeof marker.code === 'string' ? marker.code.trim() : '';
      const name = typeof marker.name === 'string' ? marker.name.trim() : '';
      if (!code && !name) continue;
      const key = code || name;
      if (seenInDay.has(key)) continue;
      seenInDay.add(key);
      const existing = markers.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.name && name) existing.name = name;
      } else {
        markers.set(key, { name: name || code, count: 1, order: order++ });
      }
    }
  }

  const ranked: RankedHit[] = [];
  for (const [code, info] of markers) {
    const score = scoreHit(query, tokens, info.name, [code]);
    if (score === null) continue;
    const hit: DesktopDataHit = {
      id: `lab:${code}`,
      kind: 'lab',
      title: info.name,
      subtitle: `Анализ · ${info.count} записей`,
      route: { tab: 'labs', subTab: 'diary' },
      keywords: dedupeStrings([normalizeForMatch(code)]),
    };
    ranked.push({ score, order: info.order, hit });
  }
  return sortRanked(ranked, limit);
}

async function searchNoteHits(query: string, tokens: readonly string[], limit: number): Promise<DesktopDataHit[]> {
  const mod = await import('../engines/coach/coach-notes.engine');
  const storage = safeLocalStorage();
  const store = mod.readCoachNotes(storage);

  const candidates = new Map<string, CoachNote>();
  const addList = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const row of list) {
      if (!row || typeof row !== 'object') continue;
      const note = row as CoachNote;
      if (typeof note.id !== 'string' || !note.id) continue;
      if (note.locked === true || note.deletedAt) continue;
      if (!candidates.has(note.id)) candidates.set(note.id, note);
    }
  };
  if (typeof mod.filterCoachNotes === 'function') {
    // Штатный поиск движка (заголовок/тело/чек-лист/таблицы/теги, без замков
    // и корзины) + полный живой список для нормализации ё → е.
    addList(mod.filterCoachNotes(store, { query }));
    addList(mod.filterCoachNotes(store, {}));
  }

  let folderNames: Map<string, string> | null = null;
  try {
    if (typeof mod.readCoachNoteFolders === 'function') {
      const folders = mod.readCoachNoteFolders(storage);
      if (folders && Array.isArray(folders.items)) {
        folderNames = new Map<string, string>();
        for (const folder of folders.items) {
          if (folder && typeof folder.id === 'string' && typeof folder.name === 'string' && folder.name.trim()) {
            folderNames.set(folder.id, folder.name.trim());
          }
        }
      }
    }
  } catch {
    folderNames = null;
  }

  const ranked: RankedHit[] = [];
  let order = 0;
  for (const note of candidates.values()) {
    const currentOrder = order++;
    if (!note || typeof note.id !== 'string' || !note.id) continue;
    if (note.locked === true || note.deletedAt) continue;

    const title = typeof note.title === 'string' && note.title.trim() ? note.title.trim() : 'Без названия';
    const checklistText = Array.isArray(note.checklist)
      ? note.checklist.map((item) => (item && typeof item.text === 'string' ? item.text : '')).filter(Boolean)
      : [];
    const tableText = Array.isArray(note.tables)
      ? note.tables.flatMap((table) => {
          if (!table || !Array.isArray(table.header)) return [];
          const cells = Array.isArray(table.rows) ? table.rows.flat() : [];
          return [...table.header, ...cells].filter((cell): cell is string => typeof cell === 'string');
        })
      : [];
    const keywords = dedupeStrings(
      [
        normalizeForMatch(note.body),
        ...(Array.isArray(note.tags) ? note.tags.map(normalizeForMatch) : []),
        ...checklistText.map(normalizeForMatch),
        ...tableText.map(normalizeForMatch),
      ].filter(Boolean),
    );

    const score = scoreHit(query, tokens, title, keywords);
    if (score === null) continue;

    const folderId = typeof note.folderId === 'string' ? note.folderId : '';
    const folderName = folderId && folderNames ? folderNames.get(folderId) : undefined;
    const date = typeof note.updatedAt === 'string' ? note.updatedAt.slice(0, 10) : '';
    const context = folderName || date;
    const hit: DesktopDataHit = {
      id: `note:${note.id}`,
      kind: 'note',
      title,
      subtitle: context ? `Заметка · ${context}` : 'Заметка',
      route: { tab: 'notes', subTab: `note:${encodeURIComponent(note.id)}` },
      keywords: keywords.slice(0, 8).map((k) => k.slice(0, 160)),
    };
    ranked.push({ score, order: currentOrder, hit });
  }
  return sortRanked(ranked, limit);
}

async function searchTaskHits(query: string, tokens: readonly string[], limit: number): Promise<DesktopDataHit[]> {
  const mod = await import('../engines/coach/coach-planner.engine');
  const storage = safeLocalStorage();
  const store = typeof mod.readCoachPlanner === 'function' ? mod.readCoachPlanner(storage) : null;
  const items: CoachTask[] = store && Array.isArray(store.items) ? store.items : [];

  const ranked: RankedHit[] = [];
  items.forEach((task, order) => {
    if (!task || typeof task.id !== 'string' || !task.id.trim()) return;
    if (typeof task.title !== 'string' || !task.title.trim()) return;
    const title = task.title.trim();
    const tags = Array.isArray(task.tags)
      ? task.tags.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
      : [];
    const note = typeof task.note === 'string' ? task.note : '';
    const keywords = dedupeStrings([note, ...tags].map(normalizeForMatch).filter(Boolean));

    const score = scoreHit(query, tokens, title, keywords);
    if (score === null) return;

    const date = typeof task.date === 'string' ? task.date.trim() : '';
    const time = typeof task.time === 'string' ? task.time.trim() : '';
    const subtitle = date ? `Задача · ${date}${time ? ` ${time}` : ''}` : time ? `Задача · ${time}` : 'Задача';
    const hit: DesktopDataHit = {
      id: `task:${task.id}`,
      kind: 'task',
      title,
      subtitle,
      route: {
        tab: 'calendar',
        subTab: date ? `task:${date}:${encodeURIComponent(task.id)}` : null,
      },
      keywords: keywords.slice(0, 8).map((k) => k.slice(0, 160)),
    };
    ranked.push({ score, order, done: task.done === true, hit });
  });
  return sortRanked(ranked, limit);
}

function searchArticleHits(query: string, tokens: readonly string[], limit: number): DesktopDataHit[] {
  const articles = Array.isArray(ARTICLES_MANIFEST) ? ARTICLES_MANIFEST : [];
  const ranked: RankedHit[] = [];
  articles.forEach((article, order) => {
    if (
      !article ||
      typeof article.id !== 'string' ||
      !article.id ||
      typeof article.title !== 'string' ||
      !article.title.trim()
    ) {
      return;
    }
    const category = typeof article.category === 'string' ? article.category : '';
    const categoryRu = ARTICLE_CATEGORY_RU[category] ?? category;
    const tags = Array.isArray(article.tags)
      ? article.tags.filter((tag): tag is string => typeof tag === 'string')
      : [];
    const keywords = dedupeStrings(
      [article.description ?? '', ...tags, category, categoryRu].map(normalizeForMatch).filter(Boolean),
    );
    const score = scoreHit(query, tokens, article.title.trim(), keywords);
    if (score === null) return;
    const hit: DesktopDataHit = {
      id: `article:${article.id}`,
      kind: 'article',
      title: article.title.trim(),
      subtitle: categoryRu ? `Статья · ${categoryRu}` : 'Статья',
      route: { tab: 'articles', subTab: null },
      keywords: keywords.slice(0, 10),
    };
    ranked.push({ score, order, hit });
  });
  return sortRanked(ranked, limit);
}

/* ── Провайдеры v2: тренировки, добавки, календарь, биомеханика ─────────── */

function readStoredJson(storage: Storage, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

async function searchWorkoutHits(query: string, tokens: readonly string[], limit: number): Promise<DesktopDataHit[]> {
  if (limit <= 0) return [];
  const mod = await import('../engines/workout-logger.engine');
  const sessions = typeof mod.loadSessions === 'function' ? mod.loadSessions() : [];
  if (!Array.isArray(sessions) || sessions.length === 0) return [];

  const ranked: RankedHit[] = [];
  sessions.forEach((session, order) => {
    if (!session || typeof session !== 'object') return;
    const focus = typeof session.focus === 'string' ? session.focus.trim() : '';
    const date = typeof session.date === 'string' ? session.date.trim() : '';
    const startTime = typeof session.startTime === 'string' ? session.startTime.trim() : '';
    const notes = typeof session.notes === 'string' ? session.notes : '';
    const exercises = Array.isArray(session.exercises) ? session.exercises : [];
    const exerciseNames: string[] = [];
    for (const exercise of exercises) {
      const name = exercise && typeof exercise.exerciseName === 'string' ? exercise.exerciseName.trim() : '';
      if (name && !exerciseNames.includes(name)) exerciseNames.push(name);
    }

    const title = focus || exerciseNames[0] || (date ? `Тренировка ${date}` : 'Тренировка');
    const totalSetsRaw = Number(session.totalSets);
    const totalSets = Number.isFinite(totalSetsRaw) && totalSetsRaw > 0 ? Math.round(totalSetsRaw) : 0;
    const keywords = dedupeStrings(
      [date, focus, ...exerciseNames, notes, startTime].map(normalizeForMatch).filter(Boolean),
    );
    const score = scoreHit(query, tokens, title, keywords);
    if (score === null) return;

    const subtitleParts = ['Тренировка'];
    if (date) subtitleParts.push(date);
    if (exerciseNames.length > 0) {
      const exerciseLabel = exerciseNames.slice(0, 2).join(', ');
      subtitleParts.push(exerciseLabel.length > 60 ? `${exerciseLabel.slice(0, 59).trimEnd()}…` : exerciseLabel);
    }
    if (totalSets > 0) subtitleParts.push(`подходов: ${totalSets}`);

    const sessionId = typeof session.sessionId === 'string' ? session.sessionId.trim() : '';
    const idPart = sessionId || (date ? `${date}|${startTime}` : `#${order}`);
    ranked.push({
      score,
      order,
      hit: {
        id: `workout:${idPart}`,
        kind: 'workout',
        title,
        subtitle: subtitleParts.join(' · '),
        route: { tab: 'training', subTab: 'diary' },
        keywords: keywords.slice(0, 10).map((keyword) => keyword.slice(0, 160)),
      },
    });
  });
  return sortRanked(ranked, limit);
}

function readSupportPlanIds(storage: Storage): string[] {
  for (const key of ['he_support_plan_result', 'he_general_plan']) {
    const parsed = readStoredJson(storage, key);
    if (!Array.isArray(parsed)) continue;
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const row of parsed) {
      if (typeof row !== 'string') continue;
      const id = row.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    if (ids.length > 0) return ids;
  }
  return [];
}

function readSupportDiaryIds(storage: Storage): string[] {
  const parsed = readStoredJson(storage, 'he_support_diary');
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const day of parsed) {
    if (!day || typeof day !== 'object' || Array.isArray(day)) continue;
    const substances = (day as { substances?: unknown }).substances;
    if (!substances || typeof substances !== 'object' || Array.isArray(substances)) continue;
    for (const rawId of Object.keys(substances as Record<string, unknown>)) {
      const id = rawId.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

async function searchSupplementHits(
  query: string,
  tokens: readonly string[],
  limit: number,
): Promise<DesktopDataHit[]> {
  if (limit <= 0) return [];
  const storage = safeLocalStorage();
  if (!storage) return [];
  const planIds = readSupportPlanIds(storage);
  const diaryIds = readSupportDiaryIds(storage);
  if (planIds.length === 0 && diaryIds.length === 0) return [];

  const namesMod = await import('../data/support-names');
  const resolveName = (id: string): string => {
    try {
      if (typeof namesMod.supportNameRu === 'function') {
        const name = namesMod.supportNameRu(id);
        if (typeof name === 'string' && name.trim() && name.trim() !== '—') return name.trim();
      }
    } catch {
      /* резолвер недоступен — честно показываем id */
    }
    return id;
  };

  const planSet = new Set(planIds);
  const orderedIds = dedupeStrings([...planIds, ...diaryIds]);
  const ranked: RankedHit[] = [];
  orderedIds.forEach((id, order) => {
    const name = resolveName(id) || id;
    const inPlan = planSet.has(id);
    const keywords = dedupeStrings([normalizeForMatch(id), normalizeForMatch(name)]);
    const score = scoreHit(query, tokens, name, keywords);
    if (score === null) return;
    ranked.push({
      score,
      order,
      hit: {
        id: `supplement:${id}`,
        kind: 'supplement',
        title: name,
        subtitle: inPlan ? 'Добавка · в плане поддержки' : 'Добавка · в дневнике приёма',
        route: inPlan ? { tab: 'support', subTab: 'calculator' } : { tab: 'support', subTab: 'diary' },
        keywords: keywords.slice(0, 8).map((keyword) => keyword.slice(0, 160)),
      },
    });
  });
  return sortRanked(ranked, limit);
}

async function searchCalendarHits(query: string, tokens: readonly string[], limit: number): Promise<DesktopDataHit[]> {
  if (limit <= 0) return [];
  const mod = await import('../engines/coach/coach-agenda.engine');
  if (typeof mod.collectAgenda !== 'function') return [];
  const storage = safeLocalStorage();
  const today = localIsoDate();
  const from = shiftIsoDate(today, -CALENDAR_PAST_DAYS);
  const to = shiftIsoDate(today, CALENDAR_FUTURE_DAYS);
  let sources: AgendaSourceId[] | undefined;
  if (typeof mod.readAgendaSources === 'function') {
    try {
      sources = mod.readAgendaSources(storage);
    } catch {
      sources = undefined;
    }
  }
  const events = mod.collectAgenda(storage, { from, to, today, sources, locale: 'ru' });
  if (!Array.isArray(events) || events.length === 0) return [];

  const ranked: RankedHit[] = [];
  const seen = new Set<string>();
  events.forEach((event, order) => {
    if (!event || typeof event !== 'object') return;
    const id = typeof event.id === 'string' ? event.id.trim() : '';
    const title = typeof event.title === 'string' ? event.title.trim() : '';
    if (!id || !title || seen.has(id)) return;
    seen.add(id);
    const date = typeof event.date === 'string' ? event.date.trim() : '';
    const time = typeof event.time === 'string' ? event.time.trim() : '';
    const detail = typeof event.detail === 'string' ? event.detail.trim() : '';
    const source = typeof event.source === 'string' ? event.source : '';
    let sourceLabel = source;
    if (typeof mod.agendaSourceMeta === 'function' && source) {
      try {
        sourceLabel = mod.agendaSourceMeta(source as AgendaSourceId, 'ru')?.label ?? source;
      } catch {
        sourceLabel = source;
      }
    }
    const keywords = dedupeStrings([date, time, detail, source, sourceLabel].map(normalizeForMatch).filter(Boolean));
    const score = scoreHit(query, tokens, title, keywords);
    if (score === null) return;

    const subtitleParts = ['Событие'];
    const dateTime = date ? (time ? `${date} ${time}` : date) : time;
    if (dateTime) subtitleParts.push(dateTime);
    if (detail) {
      subtitleParts.push(
        detail.length > CALENDAR_DETAIL_MAX ? `${detail.slice(0, CALENDAR_DETAIL_MAX - 1).trimEnd()}…` : detail,
      );
    }
    ranked.push({
      score,
      order,
      done: event.done === true,
      hit: {
        id: `calendar:${id}`,
        kind: 'calendar',
        title,
        subtitle: subtitleParts.join(' · '),
        route: { tab: 'calendar', subTab: null },
        keywords: keywords.slice(0, 10).map((keyword) => keyword.slice(0, 160)),
      },
    });
  });
  return sortRanked(ranked, limit);
}

async function searchBiomechHits(query: string, tokens: readonly string[], limit: number): Promise<DesktopDataHit[]> {
  if (limit <= 0) return [];
  const mod = await import('../engines/biomechanics/exercises');
  const catalog = typeof mod.getExerciseCatalog === 'function' ? mod.getExerciseCatalog() : [];
  if (!Array.isArray(catalog) || catalog.length === 0) return [];

  const ranked: RankedHit[] = [];
  catalog.forEach((exercise, order) => {
    if (!exercise || typeof exercise !== 'object') return;
    const id = typeof exercise.id === 'string' ? exercise.id.trim() : '';
    const slug = typeof exercise.slug === 'string' ? exercise.slug.trim() : '';
    const nameRu = typeof exercise.name_ru === 'string' ? exercise.name_ru.trim() : '';
    const nameEn = typeof exercise.name_en === 'string' ? exercise.name_en.trim() : '';
    const title = nameRu || nameEn || slug || id;
    if (!id || !title) return;
    const category = typeof exercise.category === 'string' ? exercise.category.trim() : '';
    const planes: string[] = Array.isArray(exercise.planes)
      ? exercise.planes.filter((plane) => typeof plane === 'string')
      : [];
    const disciplines: string[] = Array.isArray(exercise.supported_disciplines)
      ? exercise.supported_disciplines.filter((discipline) => typeof discipline === 'string')
      : [];
    const keywords = dedupeStrings(
      [nameRu, nameEn, slug, id, category, ...planes, ...disciplines].map(normalizeForMatch).filter(Boolean),
    );
    const score = scoreHit(query, tokens, title, keywords);
    if (score === null) return;
    ranked.push({
      score,
      order,
      hit: {
        id: `biomech:${id}`,
        kind: 'biomech',
        title,
        subtitle: category ? `Биомеханика · ${category}` : 'Биомеханика',
        route: { tab: 'training', subTab: 'intelligence' },
        keywords: keywords.slice(0, 12).map((keyword) => keyword.slice(0, 160)),
      },
    });
  });
  return sortRanked(ranked, limit);
}

async function safeProvider(fn: () => DesktopDataHit[] | Promise<DesktopDataHit[]>): Promise<DesktopDataHit[]> {
  try {
    const result = await fn();
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}

/* ── Публичный поиск ────────────────────────────────────────────────────── */

export async function searchDesktopData(
  query: string,
  options?: { limitPerKind?: number; limit?: number },
): Promise<DesktopDataHit[]> {
  const normalized = normalizeDesktopDataQuery(query);
  if (normalized.length < MIN_QUERY_LENGTH) return [];
  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  const perKind = clampLimit(options?.limitPerKind, DEFAULT_LIMIT_PER_KIND, MAX_LIMIT_PER_KIND);
  const totalLimit = clampLimit(options?.limit, DEFAULT_LIMIT, MAX_LIMIT);
  if (perKind <= 0 || totalLimit <= 0) return [];

  const batches = await Promise.all([
    safeProvider(() => searchExerciseHits(normalized, tokens, perKind)),
    safeProvider(() => searchFoodHits(normalized, perKind)),
    safeProvider(() => searchLabHits(normalized, tokens, perKind)),
    safeProvider(() => searchNoteHits(normalized, tokens, perKind)),
    safeProvider(() => searchTaskHits(normalized, tokens, perKind)),
    safeProvider(() => searchArticleHits(normalized, tokens, perKind)),
    safeProvider(() => searchWorkoutHits(normalized, tokens, perKind)),
    safeProvider(() => searchSupplementHits(normalized, tokens, perKind)),
    safeProvider(() => searchCalendarHits(normalized, tokens, perKind)),
    safeProvider(() => searchBiomechHits(normalized, tokens, perKind)),
  ]);

  const seen = new Set<string>();
  const out: DesktopDataHit[] = [];
  for (const batch of batches) {
    let taken = 0;
    for (const hit of batch) {
      if (taken >= perKind) break;
      if (!hit || typeof hit.id !== 'string' || !hit.id || seen.has(hit.id)) continue;
      seen.add(hit.id);
      out.push(hit);
      taken += 1;
      if (out.length >= totalLimit) return out;
    }
  }
  return out;
}
