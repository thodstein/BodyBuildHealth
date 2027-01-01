/**
 * local-rag.engine.ts — D-29 «GL-APP: локальный RAG по своим данным».
 *
 * Полностью офлайн-поиск по локальным записям пользователя (localStorage):
 *  • тренировочный дневник `he_workout_log_v2` и sRPE-сессии `he_srpe_sessions`;
 *  • питание `he_food_log` (сводка за день: ккал/БЖУ и названия записей);
 *  • замеры тела `he_body_comp` и взвешивания `he_weight_log`;
 *  • анализы `he_lab_diary` (маркер/значение/референс) и бланки `he_lab_archive_v1`;
 *  • чек-ины `he_daily_metrics`, `he_checkin_latest` и дневник здоровья `he_health_diary`;
 *  • заметки `he_coach_notes` (удалённые и заблокированные PIN не индексируются).
 *
 * Инварианты:
 *  • сеть не используется вовсе; никаких медицинских выводов — только факты из
 *    записей пользователя + явная пометка «не диагноз и не медицинская рекомендация»;
 *  • сбор устойчив к битому JSON/мусору: один источник не роняет остальные;
 *  • лимиты: ≤ `LOCAL_RAG_MAX_DOCS` документов, текст каждого ≤ `LOCAL_RAG_MAX_TEXT_CHARS`,
 *    сниппет ≤ `LOCAL_RAG_SNIPPET_MAX_CHARS`, дата (если есть) — `YYYY-MM-DD` по `core/local-date`;
 *  • индекс и результаты детерминированы: одинаковая память даёт одинаковый ответ;
 *  • поиск — Okapi BM25 (Robertson & Zaragoza, 2009) с k1 = 1.5, b = 0.75 — стандартные
 *    значения по умолчанию (k1 в диапазоне 1.2–2.0, b = 0.75 — типичное значение).
 */
import { isIsoDate } from '../../core/local-date';

export type RagDocKind = 'training' | 'nutrition' | 'body' | 'labs' | 'checkin' | 'note';

export interface RagDoc {
  id: string;
  kind: RagDocKind;
  date?: string;
  title: string;
  text: string;
  sourceKey: string;
}

export interface RagPosting {
  docIndex: number;
  tf: number;
}

export interface LocalRagIndex {
  docs: RagDoc[];
  postings: Record<string, RagPosting[]>;
  docLengths: number[];
  avgdl: number;
}

export interface LocalRagSearchOptions {
  limit?: number;
  kinds?: RagDocKind[];
}

export interface LocalRagSearchResult {
  doc: RagDoc;
  score: number;
  snippet: string;
}

export interface LocalRagCitation {
  n: number;
  title: string;
  date?: string;
  kind: RagDocKind;
  sourceKey: string;
}

export interface LocalRagContextOptions {
  maxChars?: number;
  limit?: number;
}

export interface LocalRagContext {
  context: string;
  citations: LocalRagCitation[];
  matches: number;
}

export interface LocalRagAnswer {
  ok: boolean;
  text: string;
  citations: LocalRagCitation[];
}

export interface LocalRagStats {
  docs: number;
  byKind: Record<RagDocKind, number>;
}

export const LOCAL_RAG_MAX_DOCS = 1500;
export const LOCAL_RAG_MAX_TEXT_CHARS = 400;
export const LOCAL_RAG_MAX_TITLE_CHARS = 120;
export const LOCAL_RAG_SNIPPET_MAX_CHARS = 160;
export const LOCAL_RAG_DEFAULT_MAX_CHARS = 2000;
export const LOCAL_RAG_DEFAULT_LIMIT = 5;
export const LOCAL_RAG_ANSWER_LIMIT = 3;
/** Okapi BM25: стандартные значения k1 = 1.5 (диапазон 1.2–2.0) и b = 0.75. */
export const LOCAL_RAG_BM25_K1 = 1.5;
export const LOCAL_RAG_BM25_B = 0.75;
export const LOCAL_RAG_MAX_SEARCH_LIMIT = 50;
export const LOCAL_RAG_HEADER = 'По локальным данным (офлайн):';
export const LOCAL_RAG_NO_MATCH_PREFIX = 'В локальных данных ничего не найдено по запросу';
export const LOCAL_RAG_DISCLAIMER = 'Факты из ваших записей; это не диагноз и не медицинская рекомендация';

export const RAG_DOC_KINDS: readonly RagDocKind[] = ['training', 'nutrition', 'body', 'labs', 'checkin', 'note'];

export const RAG_DOC_KIND_LABELS: Record<RagDocKind, string> = {
  training: 'Тренировки',
  nutrition: 'Питание',
  body: 'Замеры тела',
  labs: 'Анализы',
  checkin: 'Чек-ины',
  note: 'Заметки',
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readRaw(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  const raw = readRaw(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function readArray(key: string): unknown[] {
  const parsed = readJson(key);
  return Array.isArray(parsed) ? parsed : [];
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

function truncateText(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function normalizeDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const day = value.trim().slice(0, 10);
  return isIsoDate(day) ? day : undefined;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function addDoc(
  out: RagDoc[],
  init: { id: string; kind: RagDocKind; date?: string; title: string; text: string; sourceKey: string },
): void {
  const text = truncateText(cleanText(init.text), LOCAL_RAG_MAX_TEXT_CHARS);
  if (!text) return;
  const title = truncateText(cleanText(init.title) || 'Без названия', LOCAL_RAG_MAX_TITLE_CHARS) || 'Без названия';
  const doc: RagDoc = { id: init.id, kind: init.kind, title, text, sourceKey: init.sourceKey };
  if (init.date) doc.date = init.date;
  out.push(doc);
}

/* ── Сбор локальных документов ───────────────────────────────────────────── */

function collectTrainingDocs(): RagDoc[] {
  const out: RagDoc[] = [];
  const sessions = readArray('he_workout_log_v2');
  sessions.forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const date = normalizeDate(raw.date);
    if (!date) return;
    const focus = cleanText(raw.focus);
    const exercises = Array.isArray(raw.exercises) ? raw.exercises : [];
    const exerciseParts: string[] = [];
    for (const exRaw of exercises) {
      if (!isRecord(exRaw)) continue;
      const name = cleanText(exRaw.exerciseName) || cleanText(exRaw.name);
      if (!name) continue;
      const sets = Array.isArray(exRaw.sets) ? exRaw.sets : [];
      const setParts: string[] = [];
      for (const setRaw of sets) {
        if (!isRecord(setRaw)) continue;
        if (setRaw.isWarmup === true || setRaw.setType === 'warmup') continue;
        const weight = finiteNumber(setRaw.weightKg ?? setRaw.weight);
        const reps = finiteNumber(setRaw.reps);
        if (weight != null && reps != null) setParts.push(`${formatNumber(weight)}×${formatNumber(reps)}`);
        else if (reps != null) setParts.push(`${formatNumber(reps)} повт.`);
        else if (weight != null) setParts.push(`${formatNumber(weight)} кг`);
        if (setParts.length >= 8) break;
      }
      exerciseParts.push(setParts.length ? `${name} (${setParts.join(', ')})` : name);
      if (exerciseParts.length >= 12) break;
    }
    const totalVolume = finiteNumber(raw.totalVolume);
    const notes = cleanText(raw.notes);
    const chunks: string[] = [];
    chunks.push(exerciseParts.length ? `Упражнения: ${exerciseParts.join('; ')}.` : 'Упражнения не указаны.');
    if (totalVolume != null && totalVolume > 0) chunks.push(`Объём: ${formatNumber(totalVolume)} кг.`);
    if (notes) chunks.push(`Заметка: ${notes}`);
    addDoc(out, {
      id: `training:he_workout_log_v2:${date}:${index}`,
      kind: 'training',
      date,
      title: focus ? `Тренировка: ${focus}` : 'Тренировка',
      text: chunks.join(' '),
      sourceKey: 'he_workout_log_v2',
    });
  });

  readArray('he_srpe_sessions').forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const date = normalizeDate(raw.date);
    if (!date) return;
    const srpe = finiteNumber(raw.sRPE ?? raw.srpe);
    const duration = finiteNumber(raw.durationMin ?? raw.duration);
    if (srpe == null && duration == null) return;
    const parts: string[] = [];
    if (srpe != null) parts.push(`sRPE ${formatNumber(srpe)}`);
    if (duration != null) parts.push(`длительность ${formatNumber(duration)} мин`);
    addDoc(out, {
      id: `training:he_srpe_sessions:${date}:${index}`,
      kind: 'training',
      date,
      title: 'Тренировочная нагрузка',
      text: `Нагрузка сессии: ${parts.join(', ')}.`,
      sourceKey: 'he_srpe_sessions',
    });
  });
  return out;
}

function collectNutritionDocs(): RagDoc[] {
  interface DayAggregate {
    date: string;
    kcal: number;
    protein: number;
    fat: number;
    carbs: number;
    count: number;
    names: string[];
  }
  const days = new Map<string, DayAggregate>();
  for (const raw of readArray('he_food_log')) {
    if (!isRecord(raw)) continue;
    const date = normalizeDate(raw.date);
    if (!date) continue;
    let aggregate = days.get(date);
    if (!aggregate) {
      aggregate = { date, kcal: 0, protein: 0, fat: 0, carbs: 0, count: 0, names: [] };
      days.set(date, aggregate);
    }
    const kcal = finiteNumber(raw.kcal);
    const protein = finiteNumber(raw.protein);
    const fat = finiteNumber(raw.fat);
    const carbs = finiteNumber(raw.carbs);
    if (kcal != null && kcal > 0) aggregate.kcal += kcal;
    if (protein != null && protein > 0) aggregate.protein += protein;
    if (fat != null && fat > 0) aggregate.fat += fat;
    if (carbs != null && carbs > 0) aggregate.carbs += carbs;
    aggregate.count += 1;
    const name = cleanText(raw.name);
    if (name && aggregate.names.length < 6 && !aggregate.names.includes(name)) aggregate.names.push(name);
  }
  const out: RagDoc[] = [];
  for (const aggregate of days.values()) {
    const macros = [
      `${formatNumber(aggregate.kcal)} ккал`,
      `белки ${formatNumber(aggregate.protein)} г`,
      `жиры ${formatNumber(aggregate.fat)} г`,
      `углеводы ${formatNumber(aggregate.carbs)} г`,
    ].join(', ');
    const names = aggregate.names.length ? ` Записи (${aggregate.count}): ${aggregate.names.join(', ')}.` : '';
    addDoc(out, {
      id: `nutrition:he_food_log:${aggregate.date}`,
      kind: 'nutrition',
      date: aggregate.date,
      title: 'Питание за день',
      text: `Дневник питания: ${macros}.${names}`,
      sourceKey: 'he_food_log',
    });
  }
  return out;
}

function collectBodyDocs(): RagDoc[] {
  const out: RagDoc[] = [];
  const measurementLabels: Array<[string, string]> = [
    ['chestCm', 'грудь'],
    ['waistCm', 'талия'],
    ['hipCm', 'бёдра'],
    ['armCm', 'рука'],
    ['thighCm', 'бедро'],
    ['calfCm', 'голень'],
    ['neckCm', 'шея'],
  ];
  readArray('he_body_comp').forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const date = normalizeDate(raw.date);
    if (!date) return;
    const chunks: string[] = [];
    const weight = finiteNumber(raw.weightKg ?? raw.weight);
    if (weight != null && weight > 0) chunks.push(`Вес ${formatNumber(weight)} кг`);
    const bodyFat = finiteNumber(raw.bodyFatPercent);
    if (bodyFat != null && bodyFat > 0) chunks.push(`жир ${formatNumber(bodyFat)}%`);
    const measurementsRaw = isRecord(raw.measurements) ? raw.measurements : null;
    if (measurementsRaw) {
      const measurements: string[] = [];
      for (const [key, label] of measurementLabels) {
        const value = finiteNumber(measurementsRaw[key]);
        if (value != null && value > 0) measurements.push(`${label} ${formatNumber(value)} см`);
      }
      if (measurements.length) chunks.push(`обхваты: ${measurements.join(', ')}`);
    }
    const notes = cleanText(raw.notes);
    if (notes) chunks.push(`заметка: ${notes}`);
    if (!chunks.length) return;
    addDoc(out, {
      id: `body:he_body_comp:${date}:${index}`,
      kind: 'body',
      date,
      title: 'Замеры тела',
      text: chunks.join('; '),
      sourceKey: 'he_body_comp',
    });
  });

  readArray('he_weight_log').forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const date = normalizeDate(raw.date);
    if (!date) return;
    const weight = finiteNumber(raw.weight ?? raw.kg);
    if (weight == null || weight <= 0) return;
    addDoc(out, {
      id: `body:he_weight_log:${date}:${index}`,
      kind: 'body',
      date,
      title: 'Взвешивание',
      text: `Вес тела: ${formatNumber(weight)} кг.`,
      sourceKey: 'he_weight_log',
    });
  });
  return out;
}

function collectLabsDocs(): RagDoc[] {
  const out: RagDoc[] = [];
  readArray('he_lab_diary').forEach((day, dayIndex) => {
    if (!isRecord(day)) return;
    const date = normalizeDate(day.date);
    if (!date) return;
    const markers = Array.isArray(day.markers) ? day.markers : [];
    const dayNote = cleanText(day.note);
    markers.forEach((raw, markerIndex) => {
      if (!isRecord(raw)) return;
      const name = cleanText(raw.name) || cleanText(raw.code);
      if (!name) return;
      const value = finiteNumber(raw.value);
      if (value == null) return;
      const unit = cleanText(raw.unit);
      const lln = finiteNumber(raw.lln);
      const uln = finiteNumber(raw.uln);
      const chunks: string[] = [`${name}: ${formatNumber(value)}${unit ? ` ${unit}` : ''}`];
      if (lln != null || uln != null) {
        const low = lln != null ? formatNumber(lln) : '—';
        const high = uln != null ? formatNumber(uln) : '—';
        chunks.push(`референс ${low}–${high}${unit ? ` ${unit}` : ''}`);
      }
      if (raw.inRange === false) chunks.push('вне референса');
      else if (raw.inRange === true) chunks.push('в референсе');
      if (dayNote) chunks.push(`заметка: ${dayNote}`);
      const code = cleanText(raw.code) || String(markerIndex);
      addDoc(out, {
        id: `labs:he_lab_diary:${date}:${code}:${markerIndex}:${dayIndex}`,
        kind: 'labs',
        date,
        title: `Анализ: ${name}`,
        text: chunks.join('; '),
        sourceKey: 'he_lab_diary',
      });
    });
  });

  readArray('he_lab_archive_v1').forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const date = normalizeDate(raw.date);
    if (!date) return;
    const title = cleanText(raw.title);
    const ocrText = cleanText(raw.ocrText);
    if (!title || !ocrText) return;
    const lab = cleanText(raw.lab);
    const tags = Array.isArray(raw.tags)
      ? raw.tags
          .map((tag) => cleanText(tag))
          .filter(Boolean)
          .slice(0, 10)
          .join(', ')
      : '';
    const head = [lab ? `Лаборатория: ${lab}` : '', tags ? `Теги: ${tags}` : ''].filter(Boolean).join('. ');
    const idPart = cleanText(raw.id) || String(index);
    addDoc(out, {
      id: `labs:he_lab_archive_v1:${idPart}:${index}`,
      kind: 'labs',
      date,
      title: `Бланк анализов: ${title}`,
      text: [head, ocrText].filter(Boolean).join('. '),
      sourceKey: 'he_lab_archive_v1',
    });
  });
  return out;
}

function dailyMetricText(raw: JsonRecord): string {
  const chunks: string[] = [];
  const sleep = finiteNumber(raw.sleepHours);
  if (sleep != null && sleep > 0) chunks.push(`сон ${formatNumber(sleep)} ч`);
  const sleepQuality = finiteNumber(raw.sleepQuality);
  if (sleepQuality != null && sleepQuality > 0) chunks.push(`качество сна ${formatNumber(sleepQuality)}/5`);
  const hrv = finiteNumber(raw.hrvMs);
  if (hrv != null && hrv > 0) chunks.push(`HRV ${formatNumber(hrv)} мс`);
  const pulse = finiteNumber(raw.restingHR);
  if (pulse != null && pulse > 0) chunks.push(`пульс ${formatNumber(pulse)}`);
  const weight = finiteNumber(raw.weightKg);
  if (weight != null && weight > 0) chunks.push(`вес ${formatNumber(weight)} кг`);
  const water = finiteNumber(raw.waterLiters);
  if (water != null && water > 0) chunks.push(`вода ${formatNumber(water)} л`);
  const steps = finiteNumber(raw.steps);
  if (steps != null && steps > 0) chunks.push(`шаги ${formatNumber(steps)}`);
  const energy = finiteNumber(raw.subjectiveEnergy);
  if (energy != null && energy > 0) chunks.push(`энергия ${formatNumber(energy)}/5`);
  const soreness = finiteNumber(raw.subjectiveSoreness);
  if (soreness != null && soreness > 0) chunks.push(`болезненность ${formatNumber(soreness)}/5`);
  const stress = finiteNumber(raw.subjectiveStress);
  if (stress != null && stress > 0) chunks.push(`стресс ${formatNumber(stress)}/5`);
  const notes = cleanText(raw.notes);
  if (notes) chunks.push(`заметка: ${notes}`);
  return chunks.join(', ');
}

function collectCheckinDocs(): RagDoc[] {
  const out: RagDoc[] = [];
  readArray('he_daily_metrics').forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const date = normalizeDate(raw.date);
    if (!date) return;
    const body = dailyMetricText(raw);
    if (!body) return;
    addDoc(out, {
      id: `checkin:he_daily_metrics:${date}:${index}`,
      kind: 'checkin',
      date,
      title: 'Чек-ин дня',
      text: `Чек-ин: ${body}.`,
      sourceKey: 'he_daily_metrics',
    });
  });

  const latest = readJson('he_checkin_latest');
  if (isRecord(latest)) {
    const date = normalizeDate(latest.date);
    const body = date ? dailyMetricText(latest) : '';
    if (date && body) {
      addDoc(out, {
        id: `checkin:he_checkin_latest:${date}`,
        kind: 'checkin',
        date,
        title: 'Последний чек-ин',
        text: `Чек-ин: ${body}.`,
        sourceKey: 'he_checkin_latest',
      });
    }
  }

  readArray('he_health_diary').forEach((raw, index) => {
    if (!isRecord(raw)) return;
    const date = normalizeDate(raw.date);
    if (!date) return;
    const chunks: string[] = [];
    const pain = isRecord(raw.pain) ? raw.pain : null;
    if (pain) {
      const total = finiteNumber(pain.totalScore);
      if (total != null && total > 0) chunks.push(`боль ${formatNumber(total)}/10`);
      const zonesRaw = isRecord(pain.zones) ? pain.zones : null;
      if (zonesRaw) {
        const zones: string[] = [];
        for (const [zone, value] of Object.entries(zonesRaw)) {
          const score = finiteNumber(value);
          if (score != null && score > 0 && zones.length < 6) zones.push(`${zone} ${formatNumber(score)}/10`);
        }
        if (zones.length) chunks.push(`зоны: ${zones.join(', ')}`);
      }
      const linkedExercise = cleanText(pain.linkedExercise);
      if (linkedExercise) chunks.push(`связано с упражнением: ${linkedExercise}`);
    }
    if (Array.isArray(raw.symptoms)) {
      const symptoms: string[] = [];
      for (const symptom of raw.symptoms) {
        if (!isRecord(symptom)) continue;
        const name = cleanText(symptom.name);
        if (!name) continue;
        const severity = finiteNumber(symptom.severity);
        symptoms.push(severity != null && severity > 0 ? `${name} ${formatNumber(severity)}/5` : name);
        if (symptoms.length >= 6) break;
      }
      if (symptoms.length) chunks.push(`симптомы: ${symptoms.join(', ')}`);
    }
    const notes = cleanText(raw.notes);
    if (notes) chunks.push(`заметка: ${notes}`);
    if (!chunks.length) return;
    addDoc(out, {
      id: `checkin:he_health_diary:${date}:${index}`,
      kind: 'checkin',
      date,
      title: 'Дневник здоровья',
      text: `Дневник здоровья: ${chunks.join(', ')}.`,
      sourceKey: 'he_health_diary',
    });
  });
  return out;
}

function collectNoteDocs(): RagDoc[] {
  const out: RagDoc[] = [];
  const parsed = readJson('he_coach_notes');
  const items = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.items) ? parsed.items : [];
  items.forEach((raw, index) => {
    if (!isRecord(raw)) return;
    if (raw.deletedAt) return;
    // Заметки под PIN не индексируем: их текст не должен попадать в поиск без разблокировки.
    if (raw.locked === true) return;
    const title = cleanText(raw.title);
    const body = cleanText(raw.body);
    const checklist = Array.isArray(raw.checklist)
      ? raw.checklist
          .filter(isRecord)
          .map((item) => cleanText(item.text))
          .filter(Boolean)
          .slice(0, 6)
          .join('; ')
      : '';
    const tags = Array.isArray(raw.tags)
      ? raw.tags
          .map((tag) => cleanText(tag))
          .filter(Boolean)
          .slice(0, 6)
          .join(', ')
      : '';
    const parts = [body, checklist ? `Чек-лист: ${checklist}` : '', tags ? `Теги: ${tags}` : ''].filter(Boolean);
    if (!parts.length) return;
    const date = normalizeDate(raw.dueAt) ?? normalizeDate(raw.week) ?? normalizeDate(raw.createdAt);
    const idPart = cleanText(raw.id) || String(index);
    addDoc(out, {
      id: `note:he_coach_notes:${idPart}:${index}`,
      kind: 'note',
      date,
      title: title ? `Заметка: ${title}` : 'Заметка',
      text: parts.join('. '),
      sourceKey: 'he_coach_notes',
    });
  });
  return out;
}

function compareCollectedDocs(a: RagDoc, b: RagDoc): number {
  const ad = a.date ?? '';
  const bd = b.date ?? '';
  if (ad !== bd) {
    if (!ad) return 1;
    if (!bd) return -1;
    return bd.localeCompare(ad);
  }
  return a.id.localeCompare(b.id);
}

/**
 * Собирает документы локального RAG из реальных ключей localStorage.
 * Никогда не бросает; битые данные игнорируются; пустое хранилище → `[]`.
 * Порядок детерминирован: дата по убыванию (без даты — в конце), затем id.
 */
export function collectLocalRagDocs(): RagDoc[] {
  try {
    const collected: RagDoc[] = [];
    const collectors: Array<() => RagDoc[]> = [
      collectTrainingDocs,
      collectNutritionDocs,
      collectBodyDocs,
      collectLabsDocs,
      collectCheckinDocs,
      collectNoteDocs,
    ];
    for (const collect of collectors) {
      try {
        collected.push(...collect());
      } catch {
        /* один повреждённый источник не должен ронять остальные */
      }
    }
    collected.sort(compareCollectedDocs);
    return collected.slice(0, LOCAL_RAG_MAX_DOCS);
  } catch {
    return [];
  }
}

/* ── Токенизация ─────────────────────────────────────────────────────────── */

const RAG_TOKEN_RE = /[\p{L}\p{N}]+/gu;

const RAG_STOP_WORDS: ReadonlySet<string> = new Set([
  // RU: предлоги, союзы, местоимения, служебные глаголы и частые вопросы.
  'а',
  'без',
  'более',
  'бы',
  'был',
  'была',
  'были',
  'было',
  'быть',
  'в',
  'вам',
  'вас',
  'вдруг',
  'ведь',
  'весь',
  'все',
  'всегда',
  'всех',
  'всю',
  'вы',
  'где',
  'да',
  'даже',
  'для',
  'до',
  'другой',
  'его',
  'ее',
  'ей',
  'ему',
  'если',
  'есть',
  'еще',
  'же',
  'за',
  'зачем',
  'здесь',
  'и',
  'из',
  'или',
  'им',
  'иногда',
  'их',
  'к',
  'как',
  'какая',
  'какие',
  'какой',
  'когда',
  'конечно',
  'кто',
  'куда',
  'ли',
  'лучше',
  'между',
  'меня',
  'мне',
  'много',
  'мой',
  'мои',
  'моих',
  'моя',
  'мы',
  'на',
  'над',
  'надо',
  'наконец',
  'нас',
  'не',
  'него',
  'нее',
  'нельзя',
  'нет',
  'ни',
  'нибудь',
  'никогда',
  'ним',
  'них',
  'ничего',
  'но',
  'ну',
  'о',
  'об',
  'один',
  'он',
  'она',
  'они',
  'опять',
  'от',
  'перед',
  'по',
  'под',
  'покажи',
  'показать',
  'после',
  'потом',
  'потому',
  'почти',
  'при',
  'про',
  'раз',
  'разве',
  'расскажи',
  'с',
  'сам',
  'сейчас',
  'себе',
  'себя',
  'сколько',
  'со',
  'совсем',
  'сразу',
  'так',
  'такой',
  'там',
  'тебе',
  'тебя',
  'тем',
  'теперь',
  'то',
  'тогда',
  'того',
  'тоже',
  'только',
  'том',
  'тот',
  'тут',
  'ты',
  'у',
  'уж',
  'уже',
  'хорошо',
  'хоть',
  'чего',
  'чем',
  'через',
  'что',
  'чтобы',
  'чуть',
  'эта',
  'эти',
  'этим',
  'это',
  'этого',
  'этой',
  'этом',
  'этот',
  'эту',
  'я',
  // EN
  'a',
  'about',
  'after',
  'all',
  'also',
  'am',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'be',
  'been',
  'before',
  'being',
  'but',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'for',
  'from',
  'had',
  'has',
  'have',
  'he',
  'her',
  'his',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'just',
  'me',
  'more',
  'most',
  'my',
  'no',
  'not',
  'of',
  'on',
  'or',
  'our',
  'over',
  'she',
  'should',
  'show',
  'so',
  'some',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'to',
  'too',
  'very',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'will',
  'with',
  'would',
  'yes',
  'you',
  'your',
]);

/** Нормализация текста для поиска: нижний регистр, ё → е. */
export function normalizeRagText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е');
}

/**
 * Токенизатор: нижний регистр, ё → е, разбиение по не-буквам/цифрам,
 * отбрасывание односимвольных токенов и стоп-слов (RU/EN).
 */
export function tokenizeRagText(text: string): string[] {
  const tokens = normalizeRagText(text).match(RAG_TOKEN_RE) ?? [];
  const out: string[] = [];
  for (const token of tokens) {
    if (token.length < 2) continue;
    if (RAG_STOP_WORDS.has(token)) continue;
    out.push(token);
  }
  return out;
}

/* ── Индекс и поиск (Okapi BM25) ─────────────────────────────────────────── */

/** Строит сериализуемый BM25-индекс: постинги term → [{docIndex, tf}], длины документов, avgdl. */
export function buildLocalRagIndex(docs: RagDoc[]): LocalRagIndex {
  const list = (Array.isArray(docs) ? docs : []).filter(
    (doc): doc is RagDoc =>
      !!doc &&
      typeof doc === 'object' &&
      typeof doc.id === 'string' &&
      typeof doc.title === 'string' &&
      typeof doc.text === 'string' &&
      typeof doc.kind === 'string' &&
      typeof doc.sourceKey === 'string',
  );
  const termMaps: Array<Map<string, number>> = [];
  const docLengths: number[] = [];
  let totalLength = 0;
  for (const doc of list) {
    const tokens = tokenizeRagText(`${doc.title} ${doc.text}`);
    const counts = new Map<string, number>();
    for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    termMaps.push(counts);
    docLengths.push(tokens.length);
    totalLength += tokens.length;
  }
  const terms = new Set<string>();
  for (const counts of termMaps) for (const term of counts.keys()) terms.add(term);
  const postings: Record<string, RagPosting[]> = {};
  for (const term of Array.from(terms).sort()) {
    const list: RagPosting[] = [];
    termMaps.forEach((counts, docIndex) => {
      const tf = counts.get(term);
      if (tf && tf > 0) list.push({ docIndex, tf });
    });
    postings[term] = list;
  }
  return {
    docs: list,
    postings,
    docLengths,
    avgdl: list.length > 0 ? totalLength / list.length : 0,
  };
}

function compareSearchResults(a: LocalRagSearchResult, b: LocalRagSearchResult): number {
  if (b.score !== a.score) return b.score - a.score;
  const ad = a.doc.date ?? '';
  const bd = b.doc.date ?? '';
  if (ad !== bd) {
    if (!ad) return 1;
    if (!bd) return -1;
    return bd.localeCompare(ad);
  }
  if (a.doc.id !== b.doc.id) return a.doc.id.localeCompare(b.doc.id);
  return 0;
}

function buildSnippet(doc: RagDoc, queryTerms: string[]): string {
  const text = cleanText(typeof doc.text === 'string' ? doc.text : '');
  const max = LOCAL_RAG_SNIPPET_MAX_CHARS;
  if (text.length <= max) return text;
  const normalized = normalizeRagText(text);
  let anchor = -1;
  for (const term of queryTerms) {
    const idx = normalized.indexOf(term);
    if (idx >= 0 && (anchor === -1 || idx < anchor)) anchor = idx;
  }
  const maxBody = max - 2; // резерв под два многоточия (префикс/суффикс)
  let start = 0;
  if (anchor >= Math.floor(maxBody / 3)) start = anchor - Math.floor(maxBody / 3);
  const rawEnd = Math.min(text.length, start + maxBody);
  const body = text.slice(start, rawEnd).trim();
  const prefix = start > 0 ? '…' : '';
  const suffix = rawEnd < text.length ? '…' : '';
  let snippet = `${prefix}${body}${suffix}`;
  if (snippet.length > max) snippet = `${snippet.slice(0, max - 1).trimEnd()}…`;
  return snippet;
}

function clampLimit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(LOCAL_RAG_MAX_SEARCH_LIMIT, Math.floor(value)));
}

/**
 * BM25-поиск по индексу. Сортировка: score desc → date desc → id asc.
 * Пустой запрос/только стоп-слова → `[]`. Сниппет — вокруг первого совпадения (≤ 160 символов).
 */
export function searchLocalRag(
  index: LocalRagIndex,
  query: string,
  opts?: LocalRagSearchOptions,
): LocalRagSearchResult[] {
  try {
    if (!index || !Array.isArray(index.docs) || index.docs.length === 0) return [];
    const queryTerms = Array.from(new Set(tokenizeRagText(query)));
    if (queryTerms.length === 0) return [];
    const limit = clampLimit(opts?.limit, LOCAL_RAG_DEFAULT_LIMIT);
    if (limit === 0) return [];
    const kinds = Array.isArray(opts?.kinds) && opts.kinds.length > 0 ? new Set(opts.kinds) : null;
    const docs = index.docs;
    const n = docs.length;
    const avgdl = index.avgdl > 0 ? index.avgdl : 1;
    const scores = new Array<number>(n).fill(0);
    for (const term of queryTerms) {
      const postings = index.postings[term];
      if (!Array.isArray(postings) || postings.length === 0) continue;
      const df = postings.length;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      for (const posting of postings) {
        const doc = docs[posting.docIndex];
        if (!doc) continue;
        if (kinds && !kinds.has(doc.kind)) continue;
        const dl = index.docLengths[posting.docIndex] ?? 0;
        const tf = posting.tf;
        const denom = tf + LOCAL_RAG_BM25_K1 * (1 - LOCAL_RAG_BM25_B + LOCAL_RAG_BM25_B * (dl / avgdl));
        if (denom <= 0) continue;
        scores[posting.docIndex] += (idf * (tf * (LOCAL_RAG_BM25_K1 + 1))) / denom;
      }
    }
    const hits: LocalRagSearchResult[] = [];
    for (let i = 0; i < n; i += 1) {
      if (scores[i] > 0) {
        const doc = docs[i];
        if (kinds && !kinds.has(doc.kind)) continue;
        hits.push({ doc, score: scores[i], snippet: buildSnippet(doc, queryTerms) });
      }
    }
    hits.sort(compareSearchResults);
    return hits.slice(0, limit);
  } catch {
    return [];
  }
}

/* ── Контекст и экстрактивный ответ ──────────────────────────────────────── */

function makeCitation(n: number, doc: RagDoc): LocalRagCitation {
  const citation: LocalRagCitation = {
    n,
    title: doc.title,
    kind: doc.kind,
    sourceKey: doc.sourceKey,
  };
  if (doc.date) citation.date = doc.date;
  return citation;
}

/**
 * Собирает нумерованный контекст `[1] …` по лучшим совпадениям (≤ `maxChars`,
 * по умолчанию 2000). Нет совпадений/пустое хранилище → `{ context: '', citations: [], matches: 0 }`.
 * `matches` — число фрагментов, вошедших в контекст (`citations.length`).
 */
export function buildRagContext(question: string, opts?: LocalRagContextOptions): LocalRagContext {
  const empty: LocalRagContext = { context: '', citations: [], matches: 0 };
  try {
    const maxCharsRaw = opts?.maxChars;
    const maxChars =
      typeof maxCharsRaw === 'number' && Number.isFinite(maxCharsRaw)
        ? Math.max(0, Math.floor(maxCharsRaw))
        : LOCAL_RAG_DEFAULT_MAX_CHARS;
    if (maxChars <= 0) return empty;
    const docs = collectLocalRagDocs();
    if (docs.length === 0) return empty;
    const index = buildLocalRagIndex(docs);
    const searchOpts: LocalRagSearchOptions = {};
    if (typeof opts?.limit === 'number' && Number.isFinite(opts.limit)) searchOpts.limit = opts.limit;
    const found = searchLocalRag(index, question, searchOpts);
    if (found.length === 0) return empty;
    const lines: string[] = [];
    const citations: LocalRagCitation[] = [];
    let length = 0;
    for (const hit of found) {
      const n = citations.length + 1;
      const head = `[${n}] ${hit.doc.title}${hit.doc.date ? ` (${hit.doc.date})` : ''}: `;
      const full = `${head}${hit.snippet}`;
      const separator = lines.length > 0 ? 1 : 0;
      if (length + separator + full.length > maxChars) {
        if (lines.length === 0 && maxChars > head.length) {
          lines.push(truncateText(full, maxChars));
          citations.push(makeCitation(n, hit.doc));
        }
        break;
      }
      lines.push(full);
      citations.push(makeCitation(n, hit.doc));
      length += separator + full.length;
    }
    if (citations.length === 0) return empty;
    return { context: lines.join('\n'), citations, matches: citations.length };
  } catch {
    return empty;
  }
}

/**
 * Детерминированный экстрактивный ответ строго по локальным данным (без сети и LLM):
 * шапка «По локальным данным (офлайн):», топ-фрагменты со ссылками `[n]`,
 * список источников и дисклеймер. Нет совпадений → `ok: false` с честным отказом.
 */
export function answerWithLocalRag(question: string, opts?: LocalRagContextOptions): LocalRagAnswer {
  const safeQuestion = cleanText(question).slice(0, 200);
  const queryPart = safeQuestion ? ` «${safeQuestion}»` : '';
  const refusal = `${LOCAL_RAG_HEADER}\n\n${LOCAL_RAG_NO_MATCH_PREFIX}${queryPart}.\n\n${LOCAL_RAG_DISCLAIMER}.`;
  try {
    const limit = typeof opts?.limit === 'number' && Number.isFinite(opts.limit) ? opts.limit : LOCAL_RAG_ANSWER_LIMIT;
    const ctxOpts: LocalRagContextOptions = { limit };
    if (typeof opts?.maxChars === 'number' && Number.isFinite(opts.maxChars)) ctxOpts.maxChars = opts.maxChars;
    const ctx = buildRagContext(safeQuestion, ctxOpts);
    if (ctx.citations.length === 0) {
      return { ok: false, text: refusal, citations: [] };
    }
    const sourceLine = ctx.citations.map((c) => `[${c.n}] ${c.title}${c.date ? ` (${c.date})` : ''}`).join('; ');
    const text = [
      LOCAL_RAG_HEADER,
      '',
      ctx.context,
      '',
      `Источники: ${sourceLine}`,
      '',
      `${LOCAL_RAG_DISCLAIMER}.`,
    ].join('\n');
    return { ok: true, text, citations: ctx.citations };
  } catch {
    return { ok: false, text: refusal, citations: [] };
  }
}

/** Сводка по локальному индексу: всего документов и разбивка по видам (все 6 видов присутствуют). */
export function ragStats(): LocalRagStats {
  const byKind: Record<RagDocKind, number> = { training: 0, nutrition: 0, body: 0, labs: 0, checkin: 0, note: 0 };
  let docs = 0;
  for (const doc of collectLocalRagDocs()) {
    if (RAG_DOC_KINDS.includes(doc.kind)) {
      byKind[doc.kind] += 1;
      docs += 1;
    }
  }
  return { docs, byKind };
}
