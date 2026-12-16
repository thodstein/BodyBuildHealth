/**
 * coach-mode.engine.ts — «Режим тренера» (п.9 аудита PL-auto), ОБЩИЙ слой.
 *
 * Зачем отдельный движок, а не фича PL-авто: тренер ведёт не только пауэрлифтинг.
 * Поэтому здесь нет ни одного PL-понятия — только реестр атлетов, выбор разделов
 * приложения и активный атлет. Пользуются этим и тренировки, и питание, и анализы.
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ (важно не соврать в UI):
 *  • данные разделов (планы, дневники, анализы) по-прежнему живут в профиле
 *    устройства — этот движок НЕ делает изоляцию данных по атлетам. Он ведёт
 *    карточки атлетов, выбор разделов и активного атлета. Изоляция — следующий шаг,
 *    и UI обязан говорить это прямо, а не делать вид, что у каждого атлета свой план;
 *  • количество атлетов не ограничено продуктом; единственный порог в парсере —
 *    защита от испорченного файла, а не «лимит» (обрезать данные молча нельзя);
 *  • числовые поля (возраст/вес/рост) проверяются только на здравый смысл
 *    (опечатка/минус/мусор), это НЕ медицинские нормативы и не «норма»;
 *  • парсер терпимый: битый JSON, чужая версия и мусорные записи не роняют
 *    профиль, а невалидные атлеты просто не загружаются.
 */
import { localIsoDate } from '../../core/local-date';
import { ruCount, RU_SECTIONS } from '../ru-plural';

export const COACH_STORE_KEY = 'he_coach_mode';
/**
 * Защита парсера от испорченного файла (не продуктовый лимит): список атлетов
 * не ограничен, но миллион записей из поддельного JSON разбирать незачем.
 */
export const MAX_STORED_ATHLETES = 1000;
const MAX_NAME_CHARS = 60;
const MAX_TEXT_CHARS = 240;
/** Здравый смысл полей, не нормативы. */
const AGE_MIN = 10;
const AGE_MAX = 100;
const WEIGHT_MIN = 20;
const WEIGHT_MAX = 400;
const HEIGHT_MIN = 80;
const HEIGHT_MAX = 260;

export type CoachSectionId = 'training' | 'nutrition' | 'labs' | 'risks' | 'pharma' | 'supplements';

export interface CoachSectionDef {
  id: CoachSectionId;
  label: string;
  hint: string;
  /** Ключ навигации приложения (NAV_TARGETS) для быстрого перехода. */
  nav: string;
}

/** Разделы = реальные направления приложения (нижняя навигация), не выдумка. */
export const COACH_SECTIONS: readonly CoachSectionDef[] = [
  { id: 'training', label: 'Тренировки', hint: 'План, дневник, объём', nav: 'training' },
  { id: 'nutrition', label: 'Питание', hint: 'КБЖУ, рацион, дневник', nav: 'nutrition' },
  { id: 'labs', label: 'Анализы', hint: 'Биохимия и динамика', nav: 'labs' },
  { id: 'risks', label: 'Риски', hint: 'Риски и противопоказания', nav: 'risks' },
  { id: 'pharma', label: 'Фарма', hint: 'Курсы и препараты', nav: 'pharma' },
  { id: 'supplements', label: 'БАДы', hint: 'Добавки и симптомы', nav: 'support' },
];

const SECTION_IDS: CoachSectionId[] = COACH_SECTIONS.map((s) => s.id);

export type CoachSex = 'male' | 'female' | 'unspecified';

/**
 * Состояние работы с атлетом.
 *  • active — тренируется, виден в ростере;
 *  • paused — перерыв (болезнь, отпуск, травма): не удаляем и не прячем;
 *  • archived — работа закончена: скрыт по умолчанию, но данные и история остаются.
 */
export type CoachAthleteStatus = 'active' | 'paused' | 'archived';

export const COACH_STATUS_LABELS: Record<CoachAthleteStatus, string> = {
  active: 'активен',
  paused: 'пауза',
  archived: 'архив',
};

export interface CoachAthlete {
  id: string;
  name: string;
  sex: CoachSex;
  /** Возраст, лет (null — не указан). */
  age: number | null;
  weightKg: number | null;
  heightCm: number | null;
  /** Направление/вид спорта свободным текстом (пауэрлифтинг, ББ, армреслинг…). */
  direction: string;
  /** Цель свободным текстом. */
  goal: string;
  /** Какие разделы тренер ведёт этому атлету. */
  sections: CoachSectionId[];
  /** Заметка тренера по атлету (короткая, не дневник). */
  note: string;
  /** Статус работы (см. `CoachAthleteStatus`). */
  status: CoachAthleteStatus;
  /** Группа/поток свободным текстом («вечерняя», «сентябрь», «сборная»). */
  group: string;
  /** Метки: до 8 коротких, для фильтров и поиска. */
  tags: string[];
  /** Контакт свободным текстом (телефон/мессенджер). Приложение НЕ пишет ему. */
  contact: string;
  /** С какого дня тренер ведёт человека (`YYYY-MM-DD`). */
  startedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CoachState {
  version: 1;
  enabled: boolean;
  /** Разделы, которые тренер выбрал для работы. Пусто — ничего не выбрано. */
  sections: CoachSectionId[];
  athletes: CoachAthlete[];
  activeAthleteId: string | null;
}

export function emptyCoachState(): CoachState {
  return { version: 1, enabled: false, sections: [], athletes: [], activeAthleteId: null };
}

const nowIso = (): string => new Date().toISOString();
const clampText = (v: unknown, max = MAX_TEXT_CHARS): string =>
  String(v ?? '')
    .trim()
    .slice(0, max);
const numOrNull = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v);
  if (!Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  return Math.round(n * 10) / 10;
};

const isSectionId = (v: unknown): v is CoachSectionId => SECTION_IDS.includes(v as CoachSectionId);

/** Уникальные известные разделы в порядке каталога. */
export function normalizeCoachSections(raw: unknown): CoachSectionId[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set(raw.filter(isSectionId));
  return SECTION_IDS.filter((id) => set.has(id));
}

/** Все разделы — «выбрать все» одним действием. */
export function allCoachSections(): CoachSectionId[] {
  return [...SECTION_IDS];
}

function normalizeSex(v: unknown): CoachSex {
  return v === 'male' || v === 'female' ? v : 'unspecified';
}

export function normalizeCoachStatus(v: unknown): CoachAthleteStatus {
  return v === 'paused' || v === 'archived' ? v : 'active';
}

/**
 * Локальный календарный день YYYY-MM-DD из значения поля: date-only строка
 * возвращается как есть, момент времени (ISO/Date/ms) переводится в местный день.
 * Нужен, чтобы `startedAt` и отчёты не брали UTC-дату из `toISOString()`.
 */
export function coachLocalDayOf(value: string | number | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  }
  const d = value instanceof Date ? value : new Date(value);
  return Number.isFinite(d.getTime()) ? localIsoDate(d) : null;
}

/** Группа/метки: строка «a, b» или массив; мусор отбрасывается. */
export function normalizeCoachTags(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  const out: string[] = [];
  for (const item of list) {
    const t = typeof item === 'string' ? item.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
    if (!t) continue;
    if (out.some((x) => x.toLowerCase() === t.toLowerCase())) continue;
    out.push(t);
    if (out.length >= 8) break;
  }
  return out;
}

function normalizeAthlete(raw: unknown): CoachAthlete | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Partial<CoachAthlete> & Record<string, unknown>;
  const id = clampText(a.id, 80);
  const name = clampText(a.name, MAX_NAME_CHARS);
  if (!id || !name) return null;
  const createdAt = clampText(a.createdAt, 40) || nowIso();
  const age = numOrNull(a.age, AGE_MIN, AGE_MAX);
  const ageNum = age === null ? null : Math.trunc(age);
  return {
    id,
    name,
    sex: normalizeSex(a.sex),
    age: ageNum,
    weightKg: numOrNull(a.weightKg, WEIGHT_MIN, WEIGHT_MAX),
    heightCm: numOrNull(a.heightCm, HEIGHT_MIN, HEIGHT_MAX),
    direction: clampText(a.direction, 80),
    goal: clampText(a.goal, MAX_TEXT_CHARS),
    sections: normalizeCoachSections(a.sections),
    note: clampText(a.note, MAX_TEXT_CHARS * 2),
    // Старые карточки (v1) не имели статуса/группы/контакта: миграция без потерь —
    // все становятся «активными», дата старта = дата создания карточки.
    status: normalizeCoachStatus(a.status),
    group: clampText(a.group, 40),
    tags: normalizeCoachTags(a.tags),
    contact: clampText(a.contact, 120),
    startedAt: coachLocalDayOf(a.startedAt) ?? coachLocalDayOf(createdAt) ?? localIsoDate(),
    createdAt,
    updatedAt: clampText(a.updatedAt, 40) || createdAt,
  };
}

/** Терпимый парсер: чужая версия/битый JSON → пустое состояние. */
export function parseCoachState(raw: string | null | undefined): CoachState {
  if (!raw) return emptyCoachState();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return emptyCoachState();
    const obj = parsed as Partial<CoachState> & Record<string, unknown>;
    if (obj.version !== 1) return emptyCoachState();
    const seen = new Set<string>();
    const athletes: CoachAthlete[] = [];
    for (const row of Array.isArray(obj.athletes) ? obj.athletes : []) {
      const a = normalizeAthlete(row);
      if (!a || seen.has(a.id)) continue;
      seen.add(a.id);
      athletes.push(a);
      if (athletes.length >= MAX_STORED_ATHLETES) break;
    }
    const active = clampText(obj.activeAthleteId, 80);
    return {
      version: 1,
      enabled: obj.enabled === true,
      sections: normalizeCoachSections(obj.sections),
      athletes,
      activeAthleteId: active && seen.has(active) ? active : null,
    };
  } catch {
    return emptyCoachState();
  }
}

export function serializeCoachState(state: CoachState): string {
  return JSON.stringify({
    version: 1,
    enabled: state.enabled,
    sections: state.sections,
    athletes: state.athletes,
    activeAthleteId: state.activeAthleteId,
  });
}

export function readCoachState(storage: { getItem: (k: string) => string | null } | null | undefined): CoachState {
  if (!storage) return emptyCoachState();
  try {
    return parseCoachState(storage.getItem(COACH_STORE_KEY));
  } catch {
    return emptyCoachState();
  }
}

/**
 * Сохранить состояние с честным результатом: `false` — хранилище не приняло
 * данные (квота/приватный режим), проверить запись чтением не удалось или
 * прочитанное значение не совпало. Прежнее значение при этом по возможности
 * восстанавливается; если прочитать его не удалось, ключ снимается, чтобы не
 * оставить частично записанный мусор.
 */
export function writeCoachStateChecked(
  storage:
    | {
        getItem?: (k: string) => string | null;
        setItem?: (k: string, v: string) => void;
        removeItem?: (k: string) => void;
      }
    | null
    | undefined,
  state: CoachState,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const setItem = storage.setItem.bind(storage);
  const getItem = typeof storage.getItem === 'function' ? storage.getItem.bind(storage) : null;
  const removeItem = typeof storage.removeItem === 'function' ? storage.removeItem.bind(storage) : null;
  const payload = serializeCoachState(state);
  let prev: string | null = null;
  let prevKnown = false;
  if (getItem) {
    try {
      prev = getItem(COACH_STORE_KEY) ?? null;
      prevKnown = true;
    } catch {
      prevKnown = false;
    }
  }
  const restorePrevious = () => {
    try {
      if (!prevKnown) {
        // Прежнее значение неизвестно (чтение не удалось) — best-effort снимаем
        // ключ, а не оставляем возможную частичную запись.
        removeItem?.(COACH_STORE_KEY);
        return;
      }
      let cur: string | null | undefined;
      try {
        cur = getItem ? (getItem(COACH_STORE_KEY) ?? null) : undefined;
      } catch {
        cur = undefined;
      }
      if (cur === prev) return;
      if (prev === null) removeItem?.(COACH_STORE_KEY);
      else setItem(COACH_STORE_KEY, prev);
    } catch {
      /* восстановление — best-effort: вернуть false всё равно обязаны */
    }
  };
  try {
    setItem(COACH_STORE_KEY, payload);
  } catch {
    restorePrevious();
    return false;
  }
  // Без чтения проверить запись нельзя — true не обещаем.
  if (!getItem) return false;
  let after: string | null;
  try {
    after = getItem(COACH_STORE_KEY) ?? null;
  } catch {
    restorePrevious();
    return false;
  }
  if (after !== payload) {
    restorePrevious();
    return false;
  }
  // Угловая кнопка и hero профиля живут вне вкладки тренера: без события они
  // узнали бы о включении режима только после перемонтирования экрана.
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('he-coach-mode', { detail: { enabled: state.enabled } }));
    }
  } catch {
    /* среда без CustomEvent (редкие WebView) — событие необязательно */
  }
  return true;
}

/** Сохранить состояние; квота/ошибка хранилища не роняет профиль. */
export function writeCoachState(
  storage: { setItem?: (k: string, v: string) => void } | null | undefined,
  state: CoachState,
): CoachState {
  // Совместимая обёртка: старые вызовы получают state и не знают про квоту.
  writeCoachStateChecked(storage, state);
  return state;
}

/* ------------------------------------------------------------------ */
/* Переключатель и разделы                                             */
/* ------------------------------------------------------------------ */

/**
 * Включение режима тренера. Первое включение с пустым выбором разделов
 * подставляет ВСЕ разделы: «включил и не понял, почему пусто» — плохой старт,
 * а снять лишние дешевле, чем искать, где они выбираются.
 */
export function setCoachEnabled(state: CoachState, enabled: boolean): CoachState {
  const sections = enabled && state.sections.length === 0 ? allCoachSections() : state.sections;
  return { ...state, enabled, sections };
}

export function toggleCoachSection(state: CoachState, id: CoachSectionId): CoachState {
  if (!isSectionId(id)) return state;
  const has = state.sections.includes(id);
  const sections = has ? state.sections.filter((s) => s !== id) : normalizeCoachSections([...state.sections, id]);
  return { ...state, sections };
}

export function setCoachSections(state: CoachState, ids: unknown): CoachState {
  return { ...state, sections: normalizeCoachSections(ids) };
}

export function selectAllCoachSections(state: CoachState): CoachState {
  return { ...state, sections: allCoachSections() };
}

/* ------------------------------------------------------------------ */
/* Атлеты                                                              */
/* ------------------------------------------------------------------ */

export type CoachAthleteError = 'name' | null;

export interface CoachAthletePatch {
  name?: string;
  sex?: CoachSex | string;
  age?: number | string | null;
  weightKg?: number | string | null;
  heightCm?: number | string | null;
  direction?: string;
  goal?: string;
  sections?: unknown;
  note?: string;
  status?: CoachAthleteStatus | string;
  group?: string;
  /** Массив меток или строка «a, b». */
  tags?: unknown;
  contact?: string;
  startedAt?: string;
}

export interface AddCoachAthleteResult {
  state: CoachState;
  athlete: CoachAthlete | null;
  error: CoachAthleteError;
}

function nextAthleteId(existing: CoachAthlete[], now: string): string {
  const base = `a_${now.replace(/[^0-9]/g, '').slice(0, 14)}`;
  let id = base;
  let i = 1;
  while (existing.some((a) => a.id === id)) id = `${base}_${++i}`;
  return id;
}

/**
 * Добавить атлета. Количество не ограничено; пустое имя — единственная причина
 * отказа (атлет без имени бесполезен в списке).
 */
export function addCoachAthlete(
  state: CoachState,
  input: CoachAthletePatch,
  opts: { id?: string; now?: string } = {},
): AddCoachAthleteResult {
  const name = clampText(input.name, MAX_NAME_CHARS);
  if (!name) return { state, athlete: null, error: 'name' };
  const now = opts.now ?? nowIso();
  const athlete: CoachAthlete = normalizeAthlete({
    id: opts.id ?? nextAthleteId(state.athletes, now),
    name,
    sex: input.sex,
    age: input.age,
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    direction: input.direction,
    goal: input.goal,
    sections: input.sections ?? state.sections,
    note: input.note,
    status: input.status,
    group: input.group,
    tags: input.tags,
    contact: input.contact,
    startedAt: input.startedAt ?? coachLocalDayOf(now) ?? localIsoDate(),
    createdAt: now,
    updatedAt: now,
  }) as CoachAthlete;
  const next: CoachState = {
    ...state,
    athletes: [...state.athletes, athlete],
    activeAthleteId: state.activeAthleteId ?? athlete.id,
  };
  return { state: next, athlete, error: null };
}

export function updateCoachAthlete(
  state: CoachState,
  id: string,
  patch: CoachAthletePatch,
  opts: { now?: string } = {},
): CoachState {
  const idx = state.athletes.findIndex((a) => a.id === id);
  if (idx < 0) return state;
  const prev = state.athletes[idx];
  const merged = normalizeAthlete({
    ...prev,
    name: patch.name === undefined ? prev.name : clampText(patch.name, MAX_NAME_CHARS),
    sex: patch.sex === undefined ? prev.sex : patch.sex,
    age: patch.age === undefined ? prev.age : patch.age,
    weightKg: patch.weightKg === undefined ? prev.weightKg : patch.weightKg,
    heightCm: patch.heightCm === undefined ? prev.heightCm : patch.heightCm,
    direction: patch.direction === undefined ? prev.direction : clampText(patch.direction, 80),
    goal: patch.goal === undefined ? prev.goal : clampText(patch.goal, MAX_TEXT_CHARS),
    sections: patch.sections === undefined ? prev.sections : patch.sections,
    note: patch.note === undefined ? prev.note : clampText(patch.note, MAX_TEXT_CHARS * 2),
    status: patch.status === undefined ? prev.status : patch.status,
    group: patch.group === undefined ? prev.group : clampText(patch.group, 40),
    tags: patch.tags === undefined ? prev.tags : patch.tags,
    contact: patch.contact === undefined ? prev.contact : clampText(patch.contact, 120),
    startedAt: patch.startedAt === undefined ? prev.startedAt : patch.startedAt,
    updatedAt: opts.now ?? nowIso(),
  });
  if (!merged) return state; // пустое имя не сохраняем: атлет без имени бесполезен
  const athletes = [...state.athletes];
  athletes[idx] = merged;
  return { ...state, athletes };
}

/**
 * Сменить статус работы. Отдельная функция, а не «патч наугад»: статус меняется
 * одной кнопкой в карточке, и архивирование не должно терять другие поля.
 */
export function setCoachAthleteStatus(
  state: CoachState,
  id: string,
  status: CoachAthleteStatus,
  opts: { now?: string } = {},
): CoachState {
  return updateCoachAthlete(state, id, { status }, opts);
}

/** Сколько атлетов в каждом статусе (для подписи и фильтров). */
export function coachStatusCounts(state: CoachState): Record<CoachAthleteStatus, number> {
  const counts: Record<CoachAthleteStatus, number> = { active: 0, paused: 0, archived: 0 };
  for (const a of state.athletes) counts[a.status] += 1;
  return counts;
}

export function removeCoachAthlete(state: CoachState, id: string): CoachState {
  const athletes = state.athletes.filter((a) => a.id !== id);
  if (athletes.length === state.athletes.length) return state;
  return {
    ...state,
    athletes,
    activeAthleteId: state.activeAthleteId === id ? null : state.activeAthleteId,
  };
}

export function setActiveCoachAthlete(state: CoachState, id: string | null): CoachState {
  if (id === null) return { ...state, activeAthleteId: null };
  if (!state.athletes.some((a) => a.id === id)) return state;
  return { ...state, activeAthleteId: id };
}

export function coachActiveAthlete(state: CoachState): CoachAthlete | null {
  if (!state.activeAthleteId) return null;
  return state.athletes.find((a) => a.id === state.activeAthleteId) ?? null;
}

/** Короткая подпись для карточки профиля. */
export function coachSummary(state: CoachState): string {
  if (!state.enabled) return 'Выключен · карточки атлетов, разделы и активный атлет';
  const parts = [`Атлетов: ${state.athletes.length}`, ruCount(state.sections.length, RU_SECTIONS)];
  const active = coachActiveAthlete(state);
  if (active) parts.push(`активный: ${active.name}`);
  return parts.join(' · ');
}

/** Дефолтная дата для новых записей (нужна UI, чтобы не тащить канон в компонент). */
export function coachToday(): string {
  return localIsoDate();
}
