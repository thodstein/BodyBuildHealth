/**
 * nav-palette.ts — чистый индекс командной палитры Lumen Ledger (волна UI-W1).
 *
 * Без React и DOM: App передаёт запрос, локаль и недавние вкладки, а рендерит
 * результат через kit/CommandPalette. Группы (`PALETTE_GROUP_ORDER`):
 * recent · screens · studios · calculators · exercises · actions.
 *
 * Поиск: нормализация (lowercase, ё→е, схлопывание пробелов), fuzzy по токенам
 * (каждый токен обязан найтись в haystack; совпадение с начала слова/строки
 * весит больше подстроки), сортировка по score, затем по алфавиту.
 */
import type { IconName } from './kit/Icon';
import type { Locale } from '../data/interactions-labels';
import { pick } from '../data/interactions-labels';
import type { QuickActionId, RegistryTabId } from './nav-registry';
import {
  HEALTH_SEGMENTS,
  PRIMARY_DESTINATIONS,
  QUICK_ACTIONS,
  SECONDARY_DESTINATIONS,
  isValidRegistryTab,
  pickLabel,
  tabIcon,
  tabTitle,
} from './nav-registry';
import type { StudioId } from './screens/TrainingScreen_parts/training-studios';
import {
  resolveStudioTarget,
  searchStudioIndex,
  studioCardsModel,
  studioSectionById,
} from './screens/TrainingScreen_parts/training-studios';
import {
  equipmentLabelRu,
  getExerciseV2Enrichment,
  muscleLabelRu,
  searchExerciseCatalogV2,
  type ExerciseV2,
} from '../engines/studios/exercise-catalog-v2.engine';
import { getExerciseByIdFull } from '../core/exercise-catalog';
import { EXERCISE_LAB_CATALOG, getLabExerciseById } from '../core/exercise-catalog-lab';

export type PaletteGroupId = 'recent' | 'screens' | 'studios' | 'calculators' | 'exercises' | 'actions';

export type PaletteAction =
  | { kind: 'tab'; tab: RegistryTabId; subTab?: string }
  | { kind: 'training-event'; detail: string }
  | { kind: 'exercise'; id: string; legacyId?: string }
  | { kind: 'quick'; quick: QuickActionId };

export interface PaletteEntry {
  id: string;
  group: PaletteGroupId;
  icon: IconName;
  title: string;
  subtitle?: string;
  keywords?: string[];
  action: PaletteAction;
}

export const PALETTE_GROUP_ORDER: readonly PaletteGroupId[] = [
  'recent',
  'screens',
  'studios',
  'calculators',
  'exercises',
  'actions',
];

const GROUP_TITLES: Record<PaletteGroupId, { ru: string; en: string }> = {
  recent: { ru: 'Недавние', en: 'Recent' },
  screens: { ru: 'Экраны', en: 'Screens' },
  studios: { ru: 'Студии', en: 'Studios' },
  calculators: { ru: 'Калькуляторы', en: 'Calculators' },
  exercises: { ru: 'Упражнения', en: 'Exercises' },
  actions: { ru: 'Действия', en: 'Actions' },
};

export function paletteGroupTitle(group: PaletteGroupId, locale: Locale): string {
  const def = GROUP_TITLES[group];
  return pick(locale, def.ru, def.en);
}

/* ── Нормализация и скоринг ───────────────────────────────────────────────── */

function normalize(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

function isBoundary(ch: string | undefined): boolean {
  if (!ch) return true;
  return /[\s/·:,()\-–—|+.;]/.test(ch);
}

/** Вес одного токена в строке: начало/целое слово выше, подстрока ниже; 0 — нет совпадения. */
function tokenMatchScore(haystack: string, token: string): number {
  if (!haystack || !token) return 0;
  let best = 0;
  let from = 0;
  while (from <= haystack.length - token.length) {
    const idx = haystack.indexOf(token, from);
    if (idx < 0) break;
    const startOk = idx === 0 || isBoundary(haystack[idx - 1]);
    const endOk = isBoundary(haystack[idx + token.length]);
    let score = startOk ? 10 : 3;
    if (startOk && endOk) score += 5;
    else if (startOk) score += 2;
    if (idx === 0) score += 2;
    if (score > best) best = score;
    from = idx + 1;
  }
  return best;
}

interface SearchField {
  text: string;
  weight: number;
}

function entryFields(entry: PaletteEntry): SearchField[] {
  return [
    { text: normalize(entry.title), weight: 16 },
    { text: normalize(entry.subtitle ?? ''), weight: 10 },
    { text: normalize((entry.keywords ?? []).join(' ')), weight: 9 },
    { text: normalize(entry.id), weight: 6 },
  ];
}

/** Суммарный score записи по всем токенам; null — хотя бы один токен не найден. */
function scoreEntry(entry: PaletteEntry, tokens: readonly string[]): number | null {
  const fields = entryFields(entry);
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const field of fields) {
      if (!field.text) continue;
      const raw = tokenMatchScore(field.text, token);
      if (raw <= 0) continue;
      const weighted = raw * field.weight;
      if (weighted > best) best = weighted;
    }
    if (best <= 0) return null;
    total += best;
  }
  return total;
}

function rankEntries(entries: readonly PaletteEntry[], tokens: readonly string[], locale: Locale): PaletteEntry[] {
  const scored: { entry: PaletteEntry; score: number }[] = [];
  for (const entry of entries) {
    const score = scoreEntry(entry, tokens);
    if (score === null) continue;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title, locale === 'en' ? 'en' : 'ru'));
  return scored.map((s) => s.entry);
}

/* ── Экраны (5 направлений, вторичные, сегменты «Здоровья») ───────────────── */

const SCREEN_EXTRA_KEYWORDS: Record<string, readonly string[]> = {
  home: ['главная', 'сегодня', 'сводка', 'дашборд', 'dashboard', 'today', 'main'],
  training: ['тренировки', 'зал', 'дневник тренировок', 'workout', 'gym'],
  health: ['здоровье', 'хаб здоровья', 'анализы', 'риски', 'фарма', 'бады', 'health hub'],
  nutrition: ['питание', 'еда', 'рацион', 'кбжу', 'калории', 'food', 'diet', 'kcal'],
  profile: ['профиль', 'настройки', 'тело', 'profile', 'settings'],
  calendar: ['календарь', 'планировщик', 'расписание', 'события', 'planner', 'schedule', 'events'],
  notes: ['заметки', 'записи', 'notes'],
  journal: ['журнал', 'атлет', 'journal', 'log'],
  coach: ['тренер', 'коуч', 'наставник', 'coach'],
  articles: ['статьи', 'база знаний', 'чтение', 'articles', 'knowledge'],
  marketplace: ['магазин', 'витрина', 'товары', 'store', 'shop', 'market'],
};

const SEGMENT_EXTRA_KEYWORDS: Record<string, readonly string[]> = {
  labs: ['здоровье', 'health', 'кровь', 'биомаркеры', 'лаборатория', 'blood', 'biomarkers', 'панели'],
  risks: ['здоровье', 'health', 'индексы', 'риск', 'сердце', 'prevent', 'score2', 'fib-4', 'indexes'],
  pharma: ['здоровье', 'health', 'препараты', 'курс', 'фармакология', 'drugs', 'pk/pd'],
  support: ['здоровье', 'health', 'добавки', 'витамины', 'протеин', 'креатин', 'supplements', 'stack'],
};

function screenEntries(locale: Locale): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  for (const dest of PRIMARY_DESTINATIONS) {
    const title = pickLabel(dest.title, locale);
    const overline = dest.overline ? pickLabel(dest.overline, locale) : undefined;
    out.push({
      id: `tab:${dest.tab}`,
      group: 'screens',
      icon: dest.icon,
      title,
      subtitle: overline && overline !== title ? overline : undefined,
      keywords: [
        dest.id,
        dest.tab,
        dest.title.ru,
        dest.title.en,
        dest.label.ru,
        dest.label.en,
        ...(dest.overline ? [dest.overline.ru, dest.overline.en] : []),
        ...(SCREEN_EXTRA_KEYWORDS[dest.tab] ?? []),
      ],
      action: { kind: 'tab', tab: dest.tab },
    });
  }
  for (const sec of SECONDARY_DESTINATIONS) {
    const title = pickLabel(sec.title, locale);
    const label = pickLabel(sec.label, locale);
    out.push({
      id: `tab:${sec.tab}`,
      group: 'screens',
      icon: sec.icon,
      title,
      subtitle: label !== title ? label : undefined,
      keywords: [
        sec.id,
        sec.tab,
        sec.label.ru,
        sec.label.en,
        sec.title.ru,
        sec.title.en,
        sec.group === 'personal' ? 'личное' : 'контент',
        sec.group === 'personal' ? 'personal' : 'content',
        ...(SCREEN_EXTRA_KEYWORDS[sec.tab] ?? []),
      ],
      action: { kind: 'tab', tab: sec.tab },
    });
  }
  for (const seg of HEALTH_SEGMENTS) {
    out.push({
      id: `health:${seg.id}`,
      group: 'screens',
      icon: seg.icon,
      title: pickLabel(seg.label, locale),
      subtitle: pickLabel(seg.desc, locale),
      keywords: [
        seg.id,
        seg.tab,
        seg.label.ru,
        seg.label.en,
        seg.desc.ru,
        seg.desc.en,
        'хаб',
        'hub',
        ...(SEGMENT_EXTRA_KEYWORDS[seg.id] ?? []),
      ],
      action: { kind: 'tab', tab: seg.tab },
    });
  }
  return out;
}

/* ── Студии («Интеллект тренировки») ──────────────────────────────────────── */

/** Валидные иконки kit для студий (в реестре студий имена — строковые ключи). */
const STUDIO_ICONS: Record<StudioId, IconName> = {
  diagnostic: 'search',
  biomechanics: 'activity',
  load: 'zap',
  exercise: 'dumbbell',
  joints: 'shield',
  recovery: 'heart',
  health: 'cross',
};

const STUDIO_HIT_LIMIT = 6;

/** Ключевые слова frozen-студий: searchStudioIndex их пропускает, поэтому ищем здесь. */
const FROZEN_STUDIO_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  diagnostic: [
    'диагностика',
    'диагностики',
    'diagnostic',
    'diagnostics',
    'студия диагностики',
    'скрининг',
    'screening',
    'причина',
    'коррекция',
    'динамика',
  ],
  biomechanics: [
    'биомеханика',
    'биомеханики',
    'biomechanics',
    'biomech',
    'видео-студия',
    'видео',
    'video',
    'пучки',
    'анатомия',
    'anatomy',
    '3d',
    'симулятор',
    'simulator',
    'кинематика',
    'kinematics',
  ],
};

function studioEntries(query: string, locale: Locale): PaletteEntry[] {
  const studios = studioCardsModel();
  const out: PaletteEntry[] = [];
  const seen = new Set<string>();
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return out;

  // Frozen-студии (диагностика/биомеханика) не входят в searchStudioIndex —
  // ищем их по названию/типу/ключевым словам (RU/EN) и открываем событием.
  for (const studio of studios) {
    if (!studio.frozen) continue;
    const frozenKeywords = FROZEN_STUDIO_KEYWORDS[studio.id] ?? [];
    const hay = normalize(
      [
        studio.id,
        studio.title,
        studio.titleEn ?? '',
        studio.typeLine ?? '',
        studio.typeLineEn ?? '',
        ...frozenKeywords,
      ].join(' '),
    );
    if (!tokens.every((tok) => hay.includes(tok))) continue;
    const id = `studio:${studio.id}:overview`;
    seen.add(id);
    out.push({
      id,
      group: 'studios',
      icon: STUDIO_ICONS[studio.id] ?? 'grid',
      title: pick(locale, studio.title, studio.titleEn ?? studio.title),
      subtitle: pick(locale, studio.typeLine ?? '', studio.typeLineEn ?? studio.typeLine ?? ''),
      keywords: [studio.id, String(studio.tab), studio.title, studio.titleEn ?? '', ...frozenKeywords].filter(Boolean),
      action: { kind: 'training-event', detail: String(studio.tab) },
    });
  }

  const pushSection = (
    studioDef: (typeof studios)[number],
    section: NonNullable<ReturnType<typeof studioSectionById>>,
    titleOverride?: { ru: string; en: string; desc: string; score?: number },
  ) => {
    const id = `studio:${studioDef.id}:${section.id}`;
    if (seen.has(id)) return;
    seen.add(id);
    const legacyKeys = Object.keys(section.legacyModes ?? {});
    const action: PaletteAction =
      legacyKeys.length > 0
        ? { kind: 'tab', tab: 'training', subTab: legacyKeys[0] }
        : { kind: 'training-event', detail: String(studioDef.tab) };
    const studioTitle = pick(locale, studioDef.title, studioDef.titleEn ?? studioDef.title);
    const sectionLabel = pick(locale, section.label, section.labelEn ?? section.label);
    const sectionDesc = titleOverride
      ? locale === 'en'
        ? (section.labelEn ?? section.label)
        : titleOverride.desc
      : pick(locale, section.desc ?? '', section.labelEn ?? section.label);
    out.push({
      id,
      group: 'studios',
      icon: STUDIO_ICONS[studioDef.id] ?? 'grid',
      title: sectionLabel,
      subtitle: `${studioTitle} · ${sectionDesc}`.trim(),
      keywords: [
        studioDef.id,
        String(studioDef.tab),
        section.id,
        studioDef.title,
        studioDef.titleEn ?? '',
        section.label,
        section.labelEn ?? '',
        section.desc ?? '',
        ...(section.keywords ?? []),
        ...legacyKeys,
      ].filter(Boolean),
      action,
    });
  };

  // Основной индекс студий (RU-метки/описания/ключевые слова).
  let hits: ReturnType<typeof searchStudioIndex> = [];
  try {
    hits = searchStudioIndex(query);
  } catch {
    hits = [];
  }
  for (const hit of Array.isArray(hits) ? hits.slice(0, STUDIO_HIT_LIMIT) : []) {
    const studioDef = studios.find((s) => s.id === hit.studio);
    if (!studioDef || studioDef.frozen) continue;
    const section = studioSectionById(hit.studio, hit.section);
    if (!section) continue;
    pushSection(studioDef, section, { ru: hit.sectionLabel, en: hit.sectionLabel, desc: hit.sectionDesc });
  }

  // EN-дополнение: searchStudioIndex не индексирует titleEn/labelEn — ищем по ним
  // сами, чтобы в английском интерфейсе находились те же студии/разделы.
  for (const studio of studios) {
    if (studio.frozen) continue;
    for (const section of studio.sections) {
      const id = `studio:${studio.id}:${section.id}`;
      if (seen.has(id)) continue;
      const hay = normalize(
        [
          studio.id,
          studio.title,
          studio.titleEn ?? '',
          studio.typeLine ?? '',
          studio.typeLineEn ?? '',
          section.id,
          section.label,
          section.labelEn ?? '',
          ...(section.keywords ?? []),
        ].join(' '),
      );
      if (!tokens.every((tok) => hay.includes(tok))) continue;
      pushSection(studio, section);
      if (out.length >= STUDIO_HIT_LIMIT) break;
    }
    if (out.length >= STUDIO_HIT_LIMIT) break;
  }
  return out.slice(0, STUDIO_HIT_LIMIT);
}

/* ── Калькуляторы и инструменты тренировки ────────────────────────────────── */

interface CalculatorDef {
  alias: string;
  ru: string;
  en: string;
  icon: IconName;
  keywords: readonly string[];
}

/** Проверенные алиасы зоны «Интеллект тренировки» (каждый резолвится resolveStudioTarget). */
const CALCULATOR_DEFS: readonly CalculatorDef[] = [
  {
    alias: 'calc_1rm',
    ru: 'Калькулятор 1ПМ',
    en: '1RM calculator',
    icon: 'target',
    keywords: ['1rm', '1пм', 'e1rm', 'максимум', 'повторения', 'rm', 'одноповторный'],
  },
  {
    alias: 'calc_vbt',
    ru: 'VBT / скорость',
    en: 'VBT / velocity',
    icon: 'activity',
    keywords: ['vbt', 'скорость', 'velocity', 'bar speed', 'vbt-зоны', 'скоростно-силовые'],
  },
  {
    alias: 'tonnage',
    ru: 'Тоннаж',
    en: 'Tonnage',
    icon: 'scale',
    keywords: ['тоннаж', 'tonnage', 'объём', 'объем', 'кпш', 'volume load', 'volume'],
  },
  {
    alias: 'calc_plates',
    ru: 'Блины штанги',
    en: 'Barbell plates',
    icon: 'grid',
    keywords: ['блины', 'плиты', 'гриф', 'plates', 'штанга', 'калькулятор блинов', 'навес'],
  },
  {
    alias: 'strength_analysis',
    ru: 'Силовой профиль',
    en: 'Strength profile',
    icon: 'award',
    keywords: ['сила', 'силовой профиль', 'анализ силы', 'strength', 'dots', 'wilks', 'симметрия'],
  },
  {
    alias: 'quality_hub',
    ru: 'Качество техники',
    en: 'Program quality',
    icon: 'checkCircle',
    keywords: ['качество', 'quality', 'оценка программы', 'аудит', 'баланс', 'программа'],
  },
  {
    alias: 'periodization_hub',
    ru: 'Периодизация',
    en: 'Periodization',
    icon: 'calendar',
    keywords: ['периодизация', 'periodization', 'циклы', 'дизайнер', 'делоад', 'deload', 'микроциклы'],
  },
  {
    alias: 'taper_planner',
    ru: 'Тапер / разгон',
    en: 'Taper planner',
    icon: 'clock',
    keywords: ['тапер', 'тейпер', 'taper', 'разгон', 'пик', 'peaking', 'соревнование'],
  },
  {
    alias: 'split_gen',
    ru: 'Генератор сплита',
    en: 'Split generator',
    icon: 'layers',
    keywords: ['сплит', 'сплиты', 'split', 'генератор', 'ротация', 'программа'],
  },
  {
    alias: 'exercise_lab',
    ru: 'Лаборатория упражнений',
    en: 'Exercise lab',
    icon: 'dumbbell',
    keywords: ['упражнение', 'упражнения', 'лаборатория', 'каталог', 'техника', 'exercise', 'замена'],
  },
  {
    alias: 'tempo_hub',
    ru: 'Темп',
    en: 'Tempo',
    icon: 'timer',
    keywords: ['темп', 'tempo', 'tut', 'метроном', 'эксцентрика', 'пауза', 'время под нагрузкой'],
  },
  {
    alias: 'joints_ortho',
    ru: 'Суставы и ортопедия',
    en: 'Joints & ortho',
    icon: 'shield',
    keywords: ['суставы', 'ортопедия', 'jsi', 'боль', 'травма', 'реабилитация', 'прехаб', 'fms', 'joints'],
  },
  {
    alias: 'metabolic_hub',
    ru: 'Метаболика',
    en: 'Metabolic',
    icon: 'flame',
    keywords: ['метаболика', 'метаболизм', 'tdee', 'bmr', 'bmi', 'вода', 'калории', 'metabolic'],
  },
  {
    alias: 'protein_kidney',
    ru: 'Белок и почки',
    en: 'Protein & kidneys',
    icon: 'kidney',
    keywords: ['белок', 'почки', 'скф', 'креатинин', 'protein', 'kidney', 'kdigo'],
  },
  {
    alias: 'peri',
    ru: 'До и после тренировки',
    en: 'Pre & post workout',
    icon: 'utensils',
    keywords: ['до и после', 'peri', 'предтренировочный', 'посттренировочный', 'углеводы', 'тайминг'],
  },
  {
    alias: 'mix_hub',
    ru: 'Миксы',
    en: 'Mixes',
    icon: 'flask',
    keywords: ['миксы', 'mix', 'предтренировочный комплекс', 'памп', 'добавки', 'стек', 'pre-workout'],
  },
];

function calculatorEntries(locale: Locale): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  const studios = studioCardsModel();
  for (const def of CALCULATOR_DEFS) {
    // Не выдумываем несуществующие инструменты: в палитру попадает только то,
    // что resolveStudioTarget действительно умеет открыть.
    const target = resolveStudioTarget(def.alias);
    if (!target) continue;
    const studio = studios.find((s) => s.id === target.studio);
    const section = target.section ? studioSectionById(target.studio, target.section) : undefined;
    const studioTitle = studio ? pick(locale, studio.title, studio.titleEn ?? studio.title) : '';
    const sectionLabel = section ? pick(locale, section.label, section.labelEn ?? section.label) : '';
    const subtitle = [studioTitle, sectionLabel].filter(Boolean).join(' · ');
    out.push({
      id: `calc:${def.alias}`,
      group: 'calculators',
      icon: def.icon,
      title: pick(locale, def.ru, def.en),
      subtitle: subtitle || undefined,
      keywords: [def.alias, def.ru, def.en, ...def.keywords],
      action: { kind: 'tab', tab: 'training', subTab: def.alias },
    });
  }
  return out;
}

/* ── Упражнения (каталог v2; RU-запрос переводится в английские термины) ──── */

const EXERCISE_SEARCH_LIMIT = 8;

/** Русские фразы → английские запросы каталога (free-exercise-db англоязычный). */
const EXERCISE_QUERY_RU: Readonly<Record<string, readonly string[]>> = {
  жим: ['press'],
  'жим лежа': ['bench press'],
  'жим стоя': ['shoulder press', 'overhead press'],
  'жим ногами': ['leg press'],
  присед: ['squat'],
  приседания: ['squat'],
  'присед со штангой': ['barbell squat'],
  становая: ['deadlift'],
  'становая тяга': ['deadlift'],
  тяга: ['deadlift', 'row'],
  'тяга блока': ['cable row', 'pulldown'],
  подтягивания: ['pullup', 'chinup'],
  отжимания: ['push-up', 'pushup'],
  выпад: ['lunge'],
  выпады: ['lunge'],
  махи: ['raise'],
  разводка: ['fly'],
  разводки: ['fly'],
  сгибания: ['curl'],
  разгибания: ['extension'],
  планка: ['plank'],
  пресс: ['crunch', 'sit-up'],
  шраги: ['shrug'],
};

/** Пословный перевод русских терминов упражнений в английские токены каталога. */
const EXERCISE_TOKEN_RU: Readonly<Record<string, string>> = {
  жим: 'press',
  присед: 'squat',
  приседания: 'squat',
  приседаний: 'squat',
  становая: 'deadlift',
  тяга: 'row',
  подтягивания: 'pullup',
  отжимания: 'push-up',
  выпад: 'lunge',
  выпады: 'lunge',
  махи: 'raise',
  сгибание: 'curl',
  разгибание: 'extension',
  штанга: 'barbell',
  штанги: 'barbell',
  штангой: 'barbell',
  гантели: 'dumbbell',
  гантелей: 'dumbbell',
  гантель: 'dumbbell',
  блок: 'cable',
  блока: 'cable',
  тренажер: 'machine',
  пресс: 'crunch',
  планка: 'plank',
};

const LATIN_TOKEN_RE = /^[a-z0-9/+-]+$/;

/** Варианты запроса к каталогу: английские эквиваленты первыми, оригинал — последним. */
function exerciseQueryVariants(rawQuery: string): string[] {
  const q = normalize(rawQuery);
  if (!q) return [];
  const variants: string[] = [];
  const add = (value: string) => {
    const n = normalize(value);
    if (n && !variants.includes(n)) variants.push(n);
  };
  for (const [ru, enList] of Object.entries(EXERCISE_QUERY_RU)) {
    if (q === ru) for (const en of enList) add(en);
  }
  const tokens = q.split(' ').filter(Boolean);
  const mapped = tokens.map((tok) => EXERCISE_TOKEN_RU[tok] ?? (LATIN_TOKEN_RE.test(tok) ? tok : ''));
  if (mapped.length > 0 && mapped.every(Boolean)) add(mapped.join(' '));
  // Оригинал: каталог сам понимает английские названия, мышцы и оборудование (включая RU-алиасы).
  add(q);
  return variants;
}

function searchExercises(query: string): ExerciseV2[] {
  const found: ExerciseV2[] = [];
  const seen = new Set<string>();
  for (const variant of exerciseQueryVariants(query)) {
    try {
      const hits = searchExerciseCatalogV2({ query: variant, limit: EXERCISE_SEARCH_LIMIT });
      for (const ex of hits) {
        if (seen.has(ex.id)) continue;
        seen.add(ex.id);
        found.push(ex);
        if (found.length >= EXERCISE_SEARCH_LIMIT) return found;
      }
    } catch {
      /* сбой каталога не должен ломать палитру — просто пропускаем вариант */
    }
  }
  return found;
}

function labNorm(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
}

/**
 * Найти lab-id упражнения для записи каталога v2 (зеркало
 * ExerciseLabMerged.findLabExerciseForV2): «Лаборатория упражнений» принимает
 * в selectedId только id из EXERCISE_LAB_CATALOG. Без сопоставления — undefined
 * (App не затирает прежний выбор).
 */
function resolveLabIdForExercise(ex: ExerciseV2): string | undefined {
  try {
    const direct = getLabExerciseById(ex.id) ?? (ex.name ? getLabExerciseById(ex.name) : undefined);
    if (direct) return direct.id;
    const idKey = labNorm(ex.id);
    const nameKey = labNorm(ex.name || '');
    const found = EXERCISE_LAB_CATALOG.find((lab) => {
      const lid = labNorm(lab.id);
      const lname = labNorm(lab.name || '');
      return (idKey.length > 0 && lid === idKey) || (nameKey.length > 0 && (lname === nameKey || lid === nameKey));
    });
    return found?.id;
  } catch {
    return undefined;
  }
}

function exerciseEntries(query: string, locale: Locale): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  for (const ex of searchExercises(query)) {
    let legacyId: string | undefined = resolveLabIdForExercise(ex);
    let ruName = '';
    try {
      const enrichment = getExerciseV2Enrichment(ex);
      if (enrichment.legacyId) {
        const legacy = getExerciseByIdFull(enrichment.legacyId);
        if (legacy && typeof legacy.name === 'string') ruName = legacy.name.trim();
        if (!legacyId && getLabExerciseById(enrichment.legacyId)) legacyId = enrichment.legacyId;
      }
    } catch {
      /* обогащение — необязательный слой: без него остаётся английское имя */
    }
    const title = locale === 'en' ? ex.name : ruName || ex.name;
    const primary = ex.primary.slice(0, 2).map((m) => (locale === 'en' ? m : muscleLabelRu(m)));
    const equipment = ex.equipment ? (locale === 'en' ? ex.equipment : equipmentLabelRu(ex.equipment)) : '';
    const subtitle = [...primary, equipment].filter(Boolean).join(' · ');
    const keywords = [
      ex.id,
      ex.name,
      ruName,
      ...ex.primary,
      ...ex.primary.map((m) => muscleLabelRu(m)),
      ex.equipment ?? '',
      ex.equipment ? equipmentLabelRu(ex.equipment) : '',
      ex.category ?? '',
    ].filter(Boolean);
    out.push({
      id: `ex:${ex.id}`,
      group: 'exercises',
      icon: 'dumbbell',
      title,
      subtitle: subtitle || undefined,
      keywords,
      action: legacyId ? { kind: 'exercise', id: ex.id, legacyId } : { kind: 'exercise', id: ex.id },
    });
  }
  return out;
}

/* ── Действия (Quick Sheet) ───────────────────────────────────────────────── */

const QUICK_ACTION_KEYWORDS: Record<QuickActionId, readonly string[]> = {
  meal: ['еда', 'поесть', 'прием пищи', 'приём пищи', 'food', 'meal', 'eat', 'кбжу'],
  water: ['вода', 'воды', 'пить', 'гидратация', 'water', 'drink', 'hydration', '250'],
  workout: ['тренировка', 'тренировку', 'зал', 'workout', 'training', 'session'],
  measure: ['замер', 'замеры', 'вес', 'обхваты', 'measure', 'measurements', 'weight', 'body'],
  note: ['заметка', 'заметку', 'запись', 'note', 'notes', 'capture'],
  event: ['событие', 'календарь', 'план', 'event', 'calendar', 'plan'],
};

function actionEntries(locale: Locale): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  for (const action of QUICK_ACTIONS) {
    out.push({
      id: `quick:${action.id}`,
      group: 'actions',
      icon: action.icon,
      title: pickLabel(action.label, locale),
      subtitle: pickLabel(action.hint, locale),
      keywords: [
        action.id,
        action.label.ru,
        action.label.en,
        action.hint.ru,
        action.hint.en,
        ...QUICK_ACTION_KEYWORDS[action.id],
      ],
      action: { kind: 'quick', quick: action.id },
    });
  }
  return out;
}

/* ── Сборка результата ────────────────────────────────────────────────────── */

const RECENT_LIMIT = 5;

function recentEntries(recent: readonly RegistryTabId[], locale: Locale): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  const seen = new Set<RegistryTabId>();
  for (const tab of recent) {
    if (!isValidRegistryTab(tab) || seen.has(tab)) continue;
    seen.add(tab);
    out.push({
      id: `recent:${tab}`,
      group: 'recent',
      icon: tabIcon(tab),
      title: tabTitle(tab, locale),
      subtitle: pick(locale, 'Недавний переход', 'Recent'),
      keywords: [tab, tabTitle(tab, locale)],
      action: { kind: 'tab', tab },
    });
    if (out.length >= RECENT_LIMIT) break;
  }
  return out;
}

function emptyQueryEntries(locale: Locale, recent: readonly RegistryTabId[]): PaletteEntry[] {
  return [...recentEntries(recent, locale), ...screenEntries(locale), ...actionEntries(locale)];
}

/**
 * Поиск по индексу палитры.
 *
 * Пустой запрос — компактный набор: `recent` (если передан, до 5 уникальных
 * вкладок), все `screens` и 6 `actions`. Непустой запрос — fuzzy по всем
 * группам в порядке `PALETTE_GROUP_ORDER`.
 */
export function searchPalette(query: string, locale: Locale, recent: readonly RegistryTabId[] = []): PaletteEntry[] {
  const q = normalize(query);
  if (!q) return emptyQueryEntries(locale, recent);
  const tokens = q.split(' ').filter(Boolean);
  return [
    ...rankEntries(screenEntries(locale), tokens, locale),
    ...studioEntries(q, locale),
    ...rankEntries(calculatorEntries(locale), tokens, locale),
    ...exerciseEntries(q, locale),
    ...rankEntries(actionEntries(locale), tokens, locale),
  ];
}
