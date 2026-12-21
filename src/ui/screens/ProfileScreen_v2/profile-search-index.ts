/**
 * profile-search-index.ts — локальный поиск по контенту профиля (F7).
 *
 * Источники — только реальные данные приложения (без выдуманных фактов и доз):
 *  • заметки — `coach-notes.engine` (`readCoachNotesResult` + `filterCoachNotes`);
 *  • задачи — `coach-planner.engine` (`readCoachPlanner`);
 *  • атлеты — `coach-mode.engine` (`readCoachState`);
 *  • дневники — лёгкое чтение localStorage (`he_sleep_diary`, `he_bp_diary`,
 *    `he_weight_log`, `he_injection_diary`, `he_health_diary`, `he_cardio_sessions`)
 *    и их архивы (`he_*_archive`: вытесненные сверх лимита записи с подписью
 *    «Архив: …»);
 *  • архив отчётов — ключи `REPORT_SOURCES` из ProfileReportsTab (список
 *    продублирован ниже, чтобы не тянуть тяжёлый чанк отчётов в основной
 *    профильный бандл; синхронность проверяет profile-search.test.tsx).
 *
 * Движки заметок/планера/тренера грузятся динамически при первом поиске —
 * hero-чанк остаётся лёгким (как и у счётчиков ProfileHero).
 */
import type { NativeIconName } from '../../native/NativeIcons';
import { localIsoDate } from '../../../core/local-date';
import { formatProfileDate, pick, type Locale } from './profile-i18n';

export const PROFILE_SEARCH_EVENT = 'he-profile-search-open';
export const PROFILE_SEARCH_MIN_QUERY = 2;
export const PROFILE_SEARCH_GROUP_LIMIT = 6;

export type ProfileSearchGroupId = 'notes' | 'tasks' | 'diaries' | 'athletes' | 'reports';
export type ProfileSearchDiaryView = 'sleep' | 'bp' | 'weight' | 'injection' | 'health' | 'cardio';

export type ProfileSearchTarget =
  | { kind: 'screen'; screen: 'notes' | 'planner' | 'athlete-log' | 'coach' }
  | { kind: 'note'; id: string }
  | { kind: 'task'; id: string; date: string }
  | { kind: 'diary'; view: ProfileSearchDiaryView }
  | { kind: 'reports-archive' };

export interface ProfileSearchResult {
  id: string;
  group: ProfileSearchGroupId;
  title: string;
  subtitle: string;
  badge?: string;
  icon: NativeIconName;
  color: string;
  target: ProfileSearchTarget;
}

export interface ProfileSearchGroupResult {
  id: ProfileSearchGroupId;
  label: string;
  icon: NativeIconName;
  color: string;
  /** Всего совпадений в группе до обрезки по лимиту. */
  total: number;
  items: ProfileSearchResult[];
}

export interface ProfileSearchOutput {
  query: string;
  /** Всего совпадений по всем группам до обрезки. */
  total: number;
  groups: ProfileSearchGroupResult[];
}

const GROUP_META: Record<ProfileSearchGroupId, { label: string; icon: NativeIconName; color: string }> = {
  notes: { label: 'Заметки', icon: 'file', color: '#f59e0b' },
  tasks: { label: 'Задачи', icon: 'clock', color: '#60a5fa' },
  diaries: { label: 'Дневники', icon: 'notebook', color: '#a78bfa' },
  athletes: { label: 'Атлеты', icon: 'award', color: '#22d3ee' },
  reports: { label: 'Отчёты', icon: 'chart', color: '#f97316' },
};

const GROUP_LABELS_EN: Record<ProfileSearchGroupId, string> = {
  notes: 'Notes',
  tasks: 'Tasks',
  diaries: 'Diaries',
  athletes: 'Athletes',
  reports: 'Reports',
};

const REPORT_LABELS_EN: Record<string, string> = {
  'training-analytics': 'Coach report',
  'nutrition-reports': 'Nutrition report',
  'labs-reports': 'Doctor report',
  'support-reports': 'Support report',
  'pharma-reports': 'Pharma report',
  'risk-reports': 'Risk report',
  'custom-report': 'Comprehensive report',
};

const REPORT_DESCS_EN: Record<string, string> = {
  'training-analytics': 'Strength, progression, volume and recovery analysis',
  'nutrition-reports': 'Macros for day/week/month, micronutrients',
  'labs-reports': 'Labs: deviations, trends by phase',
  'support-reports': 'Stack, phases, cross-risks, compatibility',
  'pharma-reports': 'Cycle assessment: balance, safety, duration',
  'risk-reports': 'Organ-system risk, trends',
  'custom-report': 'Summary report across profile sections',
};

const COACH_STATUS_LABELS_EN: Record<string, string> = {
  active: 'Active',
  paused: 'Paused',
  archived: 'Archived',
};

const reportSourceLabel = (src: ProfileSearchReportSource, locale: Locale): string =>
  pick(locale, src.label, REPORT_LABELS_EN[src.target] ?? src.label);

const reportSourceDesc = (src: ProfileSearchReportSource, locale: Locale): string =>
  pick(locale, src.desc, REPORT_DESCS_EN[src.target] ?? src.desc);

export const PROFILE_SEARCH_GROUPS: readonly {
  id: ProfileSearchGroupId;
  label: string;
  icon: NativeIconName;
  color: string;
}[] = (Object.keys(GROUP_META) as ProfileSearchGroupId[]).map((id) => ({ id, ...GROUP_META[id] }));

export interface ProfileSearchReportSource {
  label: string;
  current: string;
  archiveKeys: string[];
  desc: string;
  target: string;
}

/**
 * Ключи архива отчётов — зеркало `REPORT_SOURCES` из ProfileReportsTab.tsx.
 * Не импортируем сам ProfileReportsTab, чтобы не подтягивать ReportsScreen в
 * основной чанк профиля; совпадение с REPORT_SOURCES проверяется тестом.
 */
export const PROFILE_SEARCH_REPORT_SOURCES: ProfileSearchReportSource[] = [
  {
    current: 'he_training_report_current',
    label: 'Тренер-отчёт',
    archiveKeys: ['he_training_reports'],
    target: 'training-analytics',
    desc: 'Анализ силы, прогрессии, объёма, восстановления',
  },
  {
    current: 'he_nutrition_report_current_ui',
    label: 'Отчёт по питанию',
    archiveKeys: ['he_nutrition_report_archive', 'he_nutrition_report_current'],
    target: 'nutrition-reports',
    desc: 'КБЖУ за день/неделю/месяц, микронутриенты',
  },
  {
    current: 'he_labs_report_current',
    label: 'Врач-отчёт',
    archiveKeys: ['he_lab_reports'],
    target: 'labs-reports',
    desc: 'Анализы: отклонения, динамика по фазам',
  },
  {
    current: 'he_support_reports',
    label: 'Отчёт поддержки',
    archiveKeys: ['he_support_reports_archive', 'he_support_reports'],
    target: 'support-reports',
    desc: 'Стек, фазы, перекрёстные риски, совместимость',
  },
  {
    current: 'he_pharma_report_current',
    label: 'Фарма-отчёт',
    archiveKeys: ['he_pharma_reports'],
    target: 'pharma-reports',
    desc: 'Оценка курса: баланс, безопасность, длительность',
  },
  {
    current: 'he_risk_report_current',
    label: 'Отчёт по рискам',
    archiveKeys: ['he_risk_reports'],
    target: 'risk-reports',
    desc: 'Риск по системам органов, динамика',
  },
  {
    current: 'he_profile_reports',
    label: 'Комплексный отчёт',
    archiveKeys: ['he_profile_reports'],
    target: 'custom-report',
    desc: 'Сводный отчёт по разделам профиля',
  },
];

/* ── Общие хелперы ─────────────────────────────────────────────────────── */

const normalizeQuery = (query: unknown): string =>
  String(query ?? '')
    .trim()
    .toLowerCase();

const snippet = (value: unknown, max = 70): string => {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
};

const formatIsoDateRu = (iso: unknown): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim());
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};

const formatIsoDate = (iso: unknown, locale: Locale = 'ru'): string => {
  if (locale !== 'en') return formatIsoDateRu(iso);
  return formatProfileDate(String(iso ?? '').trim(), 'en') || '';
};

const dateHay = (iso: unknown, locale: Locale = 'ru'): string => {
  const raw = String(iso ?? '').trim();
  const ru = formatIsoDateRu(raw);
  const loc = formatIsoDate(raw, locale);
  const parts = [raw, ru, ru ? ru.slice(0, 5) : '', loc, loc ? loc.slice(0, 5) : ''];
  return Array.from(new Set(parts.filter(Boolean))).join(' ');
};

const resolveStorage = (storage?: Storage | null): Storage | null => {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

const readArray = (storage: Storage | null, key: string): unknown[] => {
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const makeGroup = (
  id: ProfileSearchGroupId,
  items: ProfileSearchResult[],
  total: number,
  locale: Locale = 'ru',
): ProfileSearchGroupResult => {
  const meta = GROUP_META[id];
  return {
    id,
    label: pick(locale, meta.label, GROUP_LABELS_EN[id] ?? meta.label),
    icon: meta.icon,
    color: meta.color,
    total,
    items,
  };
};

/* ── Заметки / задачи / атлеты (движки грузятся динамически) ───────────── */

type PlannerMod = typeof import('../../../engines/coach/coach-planner.engine');
type NotesMod = typeof import('../../../engines/coach/coach-notes.engine');
type CoachMod = typeof import('../../../engines/coach/coach-mode.engine');

let coachEnginesPromise: Promise<[PlannerMod, NotesMod, CoachMod]> | null = null;

function loadCoachEngines(): Promise<[PlannerMod, NotesMod, CoachMod]> {
  if (!coachEnginesPromise) {
    coachEnginesPromise = Promise.all([
      import('../../../engines/coach/coach-planner.engine'),
      import('../../../engines/coach/coach-notes.engine'),
      import('../../../engines/coach/coach-mode.engine'),
    ]).catch((err) => {
      coachEnginesPromise = null;
      throw err;
    });
  }
  return coachEnginesPromise;
}

function searchNotes(
  q: string,
  storage: Storage | null,
  mod: NotesMod,
  locale: Locale = 'ru',
): ProfileSearchGroupResult {
  const { store } = mod.readCoachNotesResult(storage);
  const folderNameById = new Map(mod.readCoachNoteFolders(storage).items.map((f) => [f.id, f.name]));
  const folderNameOf = (n: { folderId?: string | null }): string => {
    const id = typeof n.folderId === 'string' ? n.folderId.trim() : '';
    return id ? (folderNameById.get(id) ?? '') : '';
  };
  // filterCoachNotes ищет по заголовку, телу, чек-листу и тегам; срок и имя
  // папки проверяем отдельно — они не входят в его haystack.
  const primary = mod.filterCoachNotes(store, { query: q, sort: 'updated' });
  const primaryIds = new Set(primary.map((n) => n.id));
  // Заблокированные заметки не участвуют в поиске по сроку/папке (иначе
  // подзаголовок утёк бы телом/заголовком) — движок исключает их из текстового.
  const allSorted = mod.filterCoachNotes(store, { sort: 'updated' }).filter((n) => n.locked !== true);
  const dueOnly = allSorted.filter((n) => !primaryIds.has(n.id) && dateHay(n.dueAt, locale).toLowerCase().includes(q));
  const dueIds = new Set([...primaryIds, ...dueOnly.map((n) => n.id)]);
  const folderOnly = allSorted.filter((n) => !dueIds.has(n.id) && folderNameOf(n).toLowerCase().includes(q));
  const matched = mod.sortCoachNotes([...primary, ...dueOnly, ...folderOnly], 'updated');
  const items = matched.slice(0, PROFILE_SEARCH_GROUP_LIMIT).map((note): ProfileSearchResult => {
    const tags = mod.noteTags(note);
    const due = formatIsoDate(note.dueAt, locale);
    const folder = folderNameOf(note);
    const body = note.locked === true ? '' : snippet(note.body, 70);
    const subtitle = [
      folder ? pick(locale, `Папка: ${folder}`, `Folder: ${folder}`) : '',
      due ? pick(locale, `Срок: ${due}`, `Due: ${due}`) : '',
      tags.length ? tags.map((tag) => `#${tag}`).join(' ') : '',
      body,
    ]
      .filter(Boolean)
      .join(' · ');
    const badge =
      note.priority === 'high'
        ? pick(locale, 'Важно', 'Important')
        : note.pinned
          ? pick(locale, 'Закреплено', 'Pinned')
          : undefined;
    return {
      id: `note-${note.id}`,
      group: 'notes',
      title:
        note.locked === true
          ? pick(locale, '🔒 Заблокировано', '🔒 Locked')
          : snippet(note.title, 120) || snippet(note.body, 70) || pick(locale, 'Без названия', 'Untitled'),
      subtitle: subtitle || pick(locale, 'Заметка', 'Note'),
      badge,
      icon: 'file',
      color: '#f59e0b',
      target: { kind: 'note', id: note.id },
    };
  });
  return makeGroup('notes', items, matched.length, locale);
}

function taskHay(task: Record<string, any>, mod: PlannerMod, locale: Locale = 'ru'): string {
  const tags = mod.coachTaskTags(task as any);
  const subtasks = mod
    .coachTaskSubtasks(task as any)
    .map((s) => s.title)
    .join(' ');
  return [
    task.title,
    task.note,
    tags.join(' '),
    tags.map((tag) => `#${tag}`).join(' '),
    dateHay(task.date, locale),
    task.time || '',
    subtasks,
  ]
    .join(' ')
    .toLowerCase();
}

function searchTasks(
  q: string,
  storage: Storage | null,
  mod: PlannerMod,
  locale: Locale = 'ru',
): ProfileSearchGroupResult {
  const store = mod.readCoachPlanner(storage);
  const matched = store.items
    .filter((task) => taskHay(task as unknown as Record<string, any>, mod, locale).includes(q))
    .sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
  const items = matched.slice(0, PROFILE_SEARCH_GROUP_LIMIT).map((task): ProfileSearchResult => {
    const dateLabel = formatIsoDate(task.date, locale) || task.date || '';
    const subtitle = [dateLabel, task.time || '', snippet(task.note, 60)].filter(Boolean).join(' · ');
    return {
      id: `task-${task.id}`,
      group: 'tasks',
      title: snippet(task.title, 140) || pick(locale, 'Без названия', 'Untitled'),
      subtitle: subtitle || pick(locale, 'Задача', 'Task'),
      badge: task.done
        ? pick(locale, 'Выполнено', 'Done')
        : task.priority === 'high'
          ? pick(locale, 'Важно', 'Important')
          : undefined,
      icon: 'clock',
      color: '#60a5fa',
      target: { kind: 'task', id: task.id, date: task.date },
    };
  });
  return makeGroup('tasks', items, matched.length, locale);
}

function athleteHay(athlete: Record<string, any>): string {
  return [
    athlete.name,
    athlete.direction,
    athlete.goal,
    athlete.note,
    athlete.group,
    Array.isArray(athlete.tags) ? athlete.tags.join(' ') : '',
    athlete.contact,
    athlete.status,
  ]
    .join(' ')
    .toLowerCase();
}

function searchAthletes(
  q: string,
  storage: Storage | null,
  mod: CoachMod,
  locale: Locale = 'ru',
): ProfileSearchGroupResult {
  const state = mod.readCoachState(storage);
  const matched = state.athletes.filter((athlete) => athleteHay(athlete as unknown as Record<string, any>).includes(q));
  const items = matched.slice(0, PROFILE_SEARCH_GROUP_LIMIT).map((athlete): ProfileSearchResult => {
    const tags = Array.isArray(athlete.tags) ? athlete.tags.map((tag) => `#${tag}`).join(' ') : '';
    const subtitle = [athlete.direction, athlete.goal, athlete.group, tags, snippet(athlete.note, 60)]
      .filter(Boolean)
      .join(' · ');
    return {
      id: `athlete-${athlete.id}`,
      group: 'athletes',
      title: athlete.name || pick(locale, 'Атлет', 'Athlete'),
      subtitle: subtitle || pick(locale, 'Атлет', 'Athlete'),
      badge:
        athlete.status !== 'active'
          ? pick(
              locale,
              mod.COACH_STATUS_LABELS[athlete.status],
              COACH_STATUS_LABELS_EN[athlete.status] ?? mod.COACH_STATUS_LABELS[athlete.status],
            )
          : undefined,
      icon: 'award',
      color: '#22d3ee',
      target: { kind: 'screen', screen: 'athlete-log' },
    };
  });
  return makeGroup('athletes', items, matched.length, locale);
}

/* ── Дневники (лёгкое чтение localStorage) ─────────────────────────────── */

const DIARY_VIEW_META: Record<ProfileSearchDiaryView, { icon: NativeIconName; color: string }> = {
  sleep: { icon: 'moon', color: '#a78bfa' },
  bp: { icon: 'heart', color: '#ef4444' },
  weight: { icon: 'kettlebell', color: 'var(--profile-accent, #34d399)' },
  injection: { icon: 'syringe', color: '#f59e0b' },
  health: { icon: 'cross', color: '#ec4899' },
  cardio: { icon: 'activity', color: 'var(--profile-accent, #34d399)' },
};

/** Подписи дисциплин кардио — синхронно с CARDIO_SPORT_RU (cardio-diary.engine). */
const CARDIO_SPORT_LABELS: Record<string, string> = { run: 'бег', bike: 'велосипед', row: 'гребля', other: 'другое' };
const CARDIO_SPORT_LABELS_EN: Record<string, string> = {
  run: 'running',
  bike: 'cycling',
  row: 'rowing',
  other: 'other',
};

const DIARY_LIVE_KEYS: Record<ProfileSearchDiaryView, string> = {
  sleep: 'he_sleep_diary',
  bp: 'he_bp_diary',
  weight: 'he_weight_log',
  injection: 'he_injection_diary',
  health: 'he_health_diary',
  cardio: 'he_cardio_sessions',
};

/** Архивные ключи дневников — записи, вытесненные сверх лимита live-ключа. */
export const PROFILE_SEARCH_DIARY_ARCHIVE_KEYS: Record<ProfileSearchDiaryView, string> = {
  sleep: 'he_sleep_diary_archive',
  bp: 'he_bp_diary_archive',
  weight: 'he_weight_log_archive',
  injection: 'he_injection_diary_archive',
  health: 'he_health_diary_archive',
  cardio: 'he_cardio_sessions_archive',
};

/** Честная подпись архивного источника в выдаче: «Архив: Сон» и т.д. */
const DIARY_ARCHIVE_LABELS: Record<ProfileSearchDiaryView, string> = {
  sleep: 'Сон',
  bp: 'Давление',
  weight: 'Вес',
  injection: 'Инъекции',
  health: 'Здоровье',
  cardio: 'Кардио',
};
const DIARY_ARCHIVE_LABELS_EN: Record<ProfileSearchDiaryView, string> = {
  sleep: 'Sleep',
  bp: 'Blood pressure',
  weight: 'Weight',
  injection: 'Injections',
  health: 'Health',
  cardio: 'Cardio',
};

/**
 * Потолок на один ключ (live или архив): архив растёт без ограничения, а поиск
 * пересчитывается на каждый ввод. Индексируем самые свежие записи по дате.
 */
export const PROFILE_SEARCH_DIARY_SOURCE_LIMIT = 200;

interface DiaryCandidate {
  id: string;
  view: ProfileSearchDiaryView;
  date: string;
  title: string;
  subtitle: string;
  haystack: string;
  archived: boolean;
}

interface DiaryEntryParts {
  title: string;
  subtitleParts: Array<string | undefined | null>;
  extraHay: Array<unknown>;
}

const DIARY_ENTRY_PARSERS: Record<
  ProfileSearchDiaryView,
  (e: Record<string, any>, date: string, locale: Locale) => DiaryEntryParts
> = {
  sleep: (e, date, locale) => {
    const hours = Number(e.hours);
    const quality = Number(e.quality);
    const notes = typeof e.notes === 'string' ? e.notes : '';
    const hasHours = Number.isFinite(hours) && hours > 0;
    return {
      title: pick(locale, `Сон${hasHours ? ` · ${hours} ч` : ''}`, `Sleep${hasHours ? ` · ${hours} h` : ''}`),
      subtitleParts: [
        formatIsoDate(date, locale),
        Number.isFinite(quality) && quality > 0 ? pick(locale, `качество ${quality}/5`, `quality ${quality}/5`) : '',
        snippet(notes, 70),
      ],
      extraHay: [
        'сон',
        ...(locale === 'en' ? ['sleep'] : []),
        hours,
        quality,
        notes,
        e.bedtime,
        e.wakeTime,
        e.stressLevel,
        e.caffeineCutoff,
        e.exerciseTiming,
      ],
    };
  },
  bp: (e, date, locale) => {
    const systolic = Number(e.systolic);
    const diastolic = Number(e.diastolic);
    const hr = Number(e.hr ?? e.pulse);
    const notes = typeof e.notes === 'string' ? e.notes : '';
    const symptoms = Array.isArray(e.symptoms) ? e.symptoms.join(' ') : '';
    const hasBp = Number.isFinite(systolic) && Number.isFinite(diastolic);
    return {
      title: pick(
        locale,
        `Давление${hasBp ? ` · ${systolic}/${diastolic}` : ''}`,
        `Blood pressure${hasBp ? ` · ${systolic}/${diastolic}` : ''}`,
      ),
      subtitleParts: [
        formatIsoDate(date, locale),
        Number.isFinite(hr) && hr > 0 ? pick(locale, `пульс ${hr}`, `pulse ${hr}`) : '',
        snippet(notes, 60),
      ],
      extraHay: [
        'давление',
        'ад',
        systolic,
        diastolic,
        hr,
        notes,
        symptoms,
        e.position,
        e.arm,
        e.timeOfDay,
        ...(locale === 'en' ? ['blood pressure', 'bp', 'pulse', 'pressure'] : []),
      ],
    };
  },
  weight: (e, date, locale) => {
    const weight = Number(e.weight);
    const notes = typeof e.notes === 'string' ? e.notes : '';
    const hasWeight = Number.isFinite(weight) && weight > 0;
    return {
      title: pick(locale, `Вес${hasWeight ? ` · ${weight} кг` : ''}`, `Weight${hasWeight ? ` · ${weight} kg` : ''}`),
      subtitleParts: [formatIsoDate(date, locale), snippet(notes, 70)],
      extraHay: [
        'вес',
        'замеры',
        weight,
        notes,
        e.timeOfDay,
        e.bodyFat,
        e.muscleMass,
        ...(locale === 'en' ? ['weight', 'measurements'] : []),
      ],
    };
  },
  injection: (e, date, locale) => {
    const substance = String(e.substance ?? '').trim();
    const dose = String(e.dose ?? '').trim();
    const zone = String(e.zone ?? '').trim();
    const notes = typeof e.notes === 'string' ? e.notes : '';
    return {
      title: pick(
        locale,
        `Инъекция${substance ? ` · ${substance}` : ''}`,
        `Injection${substance ? ` · ${substance}` : ''}`,
      ),
      subtitleParts: [formatIsoDate(date, locale), dose, snippet(notes, 60)],
      extraHay: [
        'инъекции',
        'инъекция',
        'укол',
        substance,
        dose,
        zone,
        notes,
        e.side,
        ...(locale === 'en' ? ['injection', 'shot'] : []),
      ],
    };
  },
  health: (e, date, locale) => {
    const notes = typeof e.notes === 'string' ? e.notes : '';
    const painScore = e.pain && typeof e.pain === 'object' ? Number(e.pain.totalScore) : NaN;
    const symptoms = Array.isArray(e.symptoms)
      ? e.symptoms.map((s: any) => (typeof s === 'string' ? s : String(s?.name ?? ''))).join(' ')
      : '';
    const hasPain = Number.isFinite(painScore) && painScore > 0;
    return {
      title: pick(
        locale,
        `Здоровье${hasPain ? ` · боль ${painScore}` : ''}`,
        `Health${hasPain ? ` · pain ${painScore}` : ''}`,
      ),
      subtitleParts: [formatIsoDate(date, locale), snippet(notes, 70)],
      extraHay: [
        'здоровье',
        'самочувствие',
        'боль',
        painScore,
        notes,
        symptoms,
        ...(locale === 'en' ? ['health', 'wellbeing', 'pain'] : []),
      ],
    };
  },
  cardio: (e, date, locale) => {
    const duration = Number(e.durationMin ?? e.minutes);
    const type = String(e.type ?? '');
    const sport = String(e.sport ?? '');
    const sportRu = CARDIO_SPORT_LABELS[sport] || '';
    const sportEn = CARDIO_SPORT_LABELS_EN[sport] || '';
    const sportLabel = pick(locale, sportRu, sportEn);
    const notes = typeof e.notes === 'string' ? e.notes : '';
    const hasDuration = Number.isFinite(duration) && duration > 0;
    return {
      title: pick(
        locale,
        `Кардио${hasDuration ? ` · ${duration} мин` : ''}`,
        `Cardio${hasDuration ? ` · ${duration} min` : ''}`,
      ),
      subtitleParts: [formatIsoDate(date, locale), sportLabel || type, snippet(notes, 60)],
      extraHay:
        locale === 'en'
          ? ['кардио', 'кардиотренировка', 'cardio', 'cardio workout', type, sport, sportRu, sportEn, duration, notes]
          : ['кардио', 'кардиотренировка', type, sport, sportRu, duration, notes],
    };
  },
};

/** Детерминированная сериализация (порядок ключей не важен) для дедупликации. */
const stableKey = (value: unknown): string => {
  if (value === null || typeof value !== 'object') {
    const json = JSON.stringify(value);
    return json === undefined ? '' : json;
  }
  if (Array.isArray(value)) return `[${value.map((item) => stableKey(item)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableKey(obj[key])}`)
    .join(',')}}`;
};

function diaryEntryKeys(
  view: ProfileSearchDiaryView,
  entry: Record<string, any>,
  date: string,
): { idKey: string; contentKey: string } {
  const rawId = entry.id;
  const id =
    typeof rawId === 'string' ? rawId.trim() : typeof rawId === 'number' && Number.isFinite(rawId) ? String(rawId) : '';
  const content: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (key !== 'id') content[key] = value;
  }
  let contentKey = '';
  try {
    contentKey = `${view}|${date}|${stableKey(content)}`;
  } catch {
    contentKey = '';
  }
  return { idKey: id ? `${view}|id:${id}` : '', contentKey };
}

function collectDiaryCandidates(storage: Storage | null, locale: Locale = 'ru'): DiaryCandidate[] {
  const out: DiaryCandidate[] = [];
  // Дедупликация live/архив: одна запись не должна встречаться дважды.
  // Записи с id сверяем по id, без id — по содержимому; две разные записи
  // с разными id и одинаковым содержимым (две инъекции в один день) остаются.
  const seenIds = new Set<string>();
  const seenIdless = new Set<string>();
  const seenContent = new Set<string>();

  const collectSource = (view: ProfileSearchDiaryView, key: string, archived: boolean) => {
    const entries: Array<{ entry: Record<string, any>; date: string; index: number }> = [];
    readArray(storage, key).forEach((raw, index) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      const entry = raw as Record<string, any>;
      const date = typeof entry.date === 'string' ? entry.date.trim() : '';
      if (!date) return;
      entries.push({ entry, date, index });
    });
    if (entries.length > PROFILE_SEARCH_DIARY_SOURCE_LIMIT) {
      entries.sort((a, b) => b.date.localeCompare(a.date));
      entries.length = PROFILE_SEARCH_DIARY_SOURCE_LIMIT;
    }

    for (const { entry, date, index } of entries) {
      const { idKey, contentKey } = diaryEntryKeys(view, entry, date);
      if (idKey) {
        if (seenIds.has(idKey)) continue;
        if (contentKey && seenIdless.has(contentKey)) continue;
      } else if (contentKey && (seenIdless.has(contentKey) || seenContent.has(contentKey))) {
        continue;
      }
      if (idKey) seenIds.add(idKey);
      else if (contentKey) seenIdless.add(contentKey);
      if (contentKey) seenContent.add(contentKey);

      const parts = DIARY_ENTRY_PARSERS[view](entry, date, locale);
      const archiveLabel = archived
        ? pick(locale, `Архив: ${DIARY_ARCHIVE_LABELS[view]}`, `Archive: ${DIARY_ARCHIVE_LABELS_EN[view]}`)
        : '';
      const subtitleParts = archived ? [archiveLabel, ...parts.subtitleParts] : parts.subtitleParts;
      const subtitle = subtitleParts.filter(Boolean).join(' · ');
      const extraHay = archived
        ? [
            'архив',
            DIARY_ARCHIVE_LABELS[view],
            `архив ${DIARY_ARCHIVE_LABELS[view].toLowerCase()}`,
            ...(locale === 'en'
              ? ['archive', DIARY_ARCHIVE_LABELS_EN[view], `archive ${DIARY_ARCHIVE_LABELS_EN[view].toLowerCase()}`]
              : []),
            ...parts.extraHay,
          ]
        : parts.extraHay;
      const haystack = [
        ...(locale === 'en' ? ['дневник', 'diary'] : ['дневник']),
        parts.title,
        subtitle,
        dateHay(date, locale),
        ...extraHay.map((part) => (part === undefined || part === null ? '' : String(part))),
      ]
        .join(' ')
        .toLowerCase();
      out.push({
        id: `diary-${archived ? 'archive-' : ''}${view}-${date}-${index}`,
        view,
        date,
        title: parts.title,
        subtitle: subtitle || (archived ? archiveLabel : pick(locale, 'Запись дневника', 'Diary entry')),
        haystack,
        archived,
      });
    }
  };

  (Object.keys(DIARY_LIVE_KEYS) as ProfileSearchDiaryView[]).forEach((view) => {
    collectSource(view, DIARY_LIVE_KEYS[view], false);
    const archiveKey = PROFILE_SEARCH_DIARY_ARCHIVE_KEYS[view];
    if (archiveKey) collectSource(view, archiveKey, true);
  });

  return out;
}

function searchDiaries(q: string, storage: Storage | null, locale: Locale = 'ru'): ProfileSearchGroupResult {
  const matched = collectDiaryCandidates(storage, locale)
    .filter((candidate) => candidate.haystack.includes(q))
    .sort((a, b) => b.date.localeCompare(a.date));
  const items = matched.slice(0, PROFILE_SEARCH_GROUP_LIMIT).map((candidate): ProfileSearchResult => {
    const meta = DIARY_VIEW_META[candidate.view];
    return {
      id: candidate.id,
      group: 'diaries',
      title: candidate.title,
      subtitle: candidate.subtitle,
      badge: candidate.archived ? pick(locale, 'Архив', 'Archive') : undefined,
      icon: meta.icon,
      color: meta.color,
      target: { kind: 'diary', view: candidate.view },
    };
  });
  return makeGroup('diaries', items, matched.length, locale);
}

/* ── Архив отчётов (localStorage, зеркало чтения ProfileReportsTab) ─────── */

interface StoredReport {
  date?: unknown;
  generatedAt?: unknown;
  timestamp?: unknown;
  [key: string]: unknown;
}

function reportDateIso(rep: StoredReport): string {
  const candidates: unknown[] = [rep.date, rep.generatedAt, rep.timestamp];
  for (const raw of candidates) {
    if (raw === undefined || raw === null) continue;
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) continue;
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) return localIsoDate(d);
      continue;
    }
    if (typeof raw !== 'string') continue;
    const s = raw.trim();
    if (!s) continue;
    const iso = /^(\d{4}-\d{2}-\d{2})$/.exec(s);
    if (iso) return iso[1];
    const d = /^\d{10,}$/.test(s) ? new Date(Number(s)) : new Date(s);
    if (!Number.isNaN(d.getTime())) return localIsoDate(d);
  }
  return '';
}

function reportIdentity(rep: StoredReport): string {
  const id = rep.id;
  if ((typeof id === 'string' && id) || (typeof id === 'number' && Number.isFinite(id))) return `id:${id}`;
  const ts = rep.timestamp;
  if (typeof ts === 'number' && Number.isFinite(ts)) return `ts:${ts}`;
  if (typeof ts === 'string' && ts) return `ts:${ts}`;
  const gen = rep.generatedAt;
  if (typeof gen === 'string' && gen) return `gen:${gen}`;
  try {
    return `json:${JSON.stringify(rep)}`;
  } catch {
    return '';
  }
}

function readStoredReports(src: ProfileSearchReportSource, storage: Storage | null): StoredReport[] {
  if (!storage) return [];
  const list: StoredReport[] = [];
  const seenKeys = new Set<string>();
  const seenEntries = new Set<string>();
  for (const key of [src.current, ...src.archiveKeys]) {
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    let raw: string | null = null;
    try {
      raw = storage.getItem(key);
    } catch {
      raw = null;
    }
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as StoredReport;
        const identity = reportIdentity(entry);
        if (identity) {
          if (seenEntries.has(identity)) continue;
          seenEntries.add(identity);
        }
        list.push(entry);
      }
    } catch {
      /* битый ключ одного источника не ломает поиск по остальным */
    }
  }
  list.sort((a, b) => reportDateIso(b).localeCompare(reportDateIso(a)));
  return list;
}

function snapshotMeta(rep: StoredReport): { title?: string; period?: string } | null {
  const raw = rep.snapshot;
  if (!raw) return null;
  if (typeof raw === 'string') return raw.trim() ? {} : null;
  if (typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const text = typeof obj.text === 'string' ? obj.text : typeof obj.content === 'string' ? obj.content : '';
  if (!text.trim()) return null;
  return {
    title: typeof obj.title === 'string' ? obj.title : undefined,
    period: typeof obj.period === 'string' ? obj.period : undefined,
  };
}

function reportSearchHay(
  rep: StoredReport,
  src: ProfileSearchReportSource,
  snap: { title?: string; period?: string } | null,
  iso: string,
  dateLabel: string,
  locale: Locale = 'ru',
): string {
  const bits: string[] = [src.label, src.target, src.desc, iso, dateLabel];
  if (locale === 'en') {
    bits.push(reportSourceLabel(src, locale), reportSourceDesc(src, locale));
  }
  if (typeof rep.title === 'string' && rep.title) bits.push(rep.title);
  if (typeof rep.period === 'string' && rep.period) bits.push(rep.period);
  if (snap?.title) bits.push(snap.title);
  if (snap?.period) bits.push(snap.period);
  const type = typeof rep.type === 'string' ? rep.type : '';
  if (type) {
    bits.push(type);
    if (type === 'weekly') bits.push('неделя', '7д', ...(locale === 'en' ? ['week', 'weekly', '7d'] : []));
    if (type === 'monthly') bits.push('месяц', '30д', ...(locale === 'en' ? ['month', 'monthly', '30d'] : []));
  }
  if (typeof rep.generatedAt === 'string') bits.push(rep.generatedAt);
  return bits.join(' ').toLowerCase();
}

function searchReports(q: string, storage: Storage | null, locale: Locale = 'ru'): ProfileSearchGroupResult {
  const all = PROFILE_SEARCH_REPORT_SOURCES.flatMap((src) =>
    readStoredReports(src, storage).map((rep, i) => ({
      id: `report-${src.target}-${i}`,
      src,
      rep,
      iso: reportDateIso(rep),
      snap: snapshotMeta(rep),
    })),
  ).sort((a, b) => b.iso.localeCompare(a.iso));

  const matched = all.filter((entry) => {
    const dateLabel = formatIsoDate(entry.iso, locale);
    return reportSearchHay(entry.rep, entry.src, entry.snap, entry.iso, dateLabel, locale).includes(q);
  });

  const items = matched.slice(0, PROFILE_SEARCH_GROUP_LIMIT).map((entry): ProfileSearchResult => {
    const dateLabel = formatIsoDate(entry.iso, locale);
    const repTitle = typeof entry.rep.title === 'string' ? entry.rep.title.trim() : '';
    const srcLabel = reportSourceLabel(entry.src, locale);
    const title = repTitle || entry.snap?.title || srcLabel;
    const period =
      typeof entry.rep.period === 'string' && entry.rep.period ? entry.rep.period : entry.snap?.period || '';
    const type = typeof entry.rep.type === 'string' ? entry.rep.type : '';
    const subtitle = [title !== srcLabel ? srcLabel : '', dateLabel, period].filter(Boolean).join(' · ');
    const badge =
      type === 'weekly' ? pick(locale, '7д', '7d') : type === 'monthly' ? pick(locale, '30д', '30d') : undefined;
    return {
      id: entry.id,
      group: 'reports',
      title,
      subtitle: subtitle || pick(locale, 'Архив отчётов', 'Report archive'),
      badge,
      icon: 'chart',
      color: GROUP_META.reports.color,
      target: { kind: 'reports-archive' },
    };
  });
  return makeGroup('reports', items, matched.length, locale);
}

/**
 * Поиск по профилю. Минимум 2 символа (после trim), регистронезависимо.
 * Ошибки отдельных источников не роняют весь поиск — группа просто пустеет.
 * locale — язык подписей/заголовков выдачи; по умолчанию RU (обратная совместимость).
 */
export async function searchProfile(
  query: string,
  storage?: Storage | null,
  locale: Locale = 'ru',
): Promise<ProfileSearchOutput> {
  const q = normalizeQuery(query);
  if (q.length < PROFILE_SEARCH_MIN_QUERY) {
    return { query: q, total: 0, groups: [] };
  }
  const loc: Locale = locale === 'en' ? 'en' : 'ru';
  const st = resolveStorage(storage);
  let plannerMod: PlannerMod | null = null;
  let notesMod: NotesMod | null = null;
  let coachMod: CoachMod | null = null;
  try {
    [plannerMod, notesMod, coachMod] = await loadCoachEngines();
  } catch {
    /* движки недоступны — ищем по дневникам и отчётам */
  }

  const groups: ProfileSearchGroupResult[] = [];
  const run = (fn: () => ProfileSearchGroupResult) => {
    try {
      const group = fn();
      if (group.items.length > 0) groups.push(group);
    } catch {
      /* сбой одного источника не скрывает остальные */
    }
  };

  if (notesMod) run(() => searchNotes(q, st, notesMod!, loc));
  if (plannerMod) run(() => searchTasks(q, st, plannerMod!, loc));
  run(() => searchDiaries(q, st, loc));
  if (coachMod) run(() => searchAthletes(q, st, coachMod!, loc));
  run(() => searchReports(q, st, loc));

  const total = groups.reduce((sum, group) => sum + group.total, 0);
  return { query: q, total, groups };
}
