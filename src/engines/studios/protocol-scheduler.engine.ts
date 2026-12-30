/**
 * protocol-scheduler.engine.ts — J-02: прехаб/реабилитационные протоколы суставов.
 *
 * Чистый детерминированный движок (без React/UI):
 *  - библиотека протоколов по 8 суставам + общий (мобильность / прехаб / щадящий rehab-режим);
 *  - журнал выполнения в localStorage под `he_joint_protocol_journal_v1`
 *    (upsert по date+protocolId);
 *  - приверженность за N дней: planned = max(1, round(frequencyPerWeek * days / 7)),
 *    done = уникальные даты с done=true в окне, pct = min(100, round(done / planned * 100));
 *  - недельный план на 7 последовательных дней от today/now: равномерное распределение
 *    частоты каждого протокола (floor((i + 0.5) * 7 / freq)) со сдвигом по индексу
 *    отсортированного списка протоколов, чтобы протоколы не ложились на одни и те же дни.
 *
 * Протоколы — справочные упражнения мобильности/прехаба, не диагноз и не лечение.
 *
 * @module protocol-scheduler-engine
 */

import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import type { JointIdLike } from './joint-symptom-log.engine';

export interface ProtocolExercise {
  name: string;
  sets: number;
  reps: string;
  tempo?: string;
  note?: string;
  /** id упражнения в EXERCISE_CATALOG_FULL для медиа (ExerciseMedia); только при уверенном совпадении. */
  catalogId?: string;
}

export interface JointProtocol {
  id: string;
  title: string;
  joint: JointIdLike | 'general';
  goal: 'prehab' | 'rehab' | 'mobility';
  level: 'beginner' | 'intermediate' | 'advanced';
  frequencyPerWeek: number;
  description: string;
  exercises: ProtocolExercise[];
  regression?: string;
  progression?: string;
}

export interface ProtocolCompletion {
  date: string;
  protocolId: string;
  done: boolean;
  note?: string;
}

export interface ProtocolAdherence {
  planned: number;
  done: number;
  pct: number;
  lastDone: string | null;
}

export interface WeeklyProtocolPlanDay {
  date: string;
  protocolIds: string[];
}

export const PROTOCOL_JOURNAL_KEY = 'he_joint_protocol_journal_v1';

const DISCLAIMER = 'Не диагноз и не лечение: при боли, отёке или нестабильности остановитесь и обратитесь к врачу.';

// ═══════════════════════════════════════════════════════════════════════════
// Library (8 суставов + общий; упражнения — безопасная мобильность/прехаб)
// ═══════════════════════════════════════════════════════════════════════════

export const PROTOCOL_LIBRARY: JointProtocol[] = [
  {
    id: 'shoulder_rotator_prehab',
    title: 'Плечо: прехаб ротаторов и лопаток',
    joint: 'shoulder',
    goal: 'prehab',
    level: 'beginner',
    frequencyPerWeek: 3,
    description: `Контроль лопаток и внешней ротации с резинкой — подготовка плечевого пояса к жимам и тягам. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'Внешняя ротация с резинкой (лёжа на боку)',
        sets: 3,
        reps: '12–15',
        tempo: 'медленно 2-0-2-0',
        note: 'Локоть прижат к корпусу, без боли.',
      },
      {
        name: 'Тяга к лицу (face pull) с лёгкой резинкой',
        sets: 3,
        reps: '12–15',
        note: 'Локти ниже линии плеч, лопатки сводить.',
        catalogId: 'face_pull',
      },
      {
        name: 'Скольжение руками по стене (wall slides)',
        sets: 3,
        reps: '8–10',
        tempo: 'медленно',
        note: 'Спина и поясница прижаты к стене.',
        catalogId: 'wall_slide',
      },
      {
        name: 'Лопаточные отжимания (scapular push-up)',
        sets: 2,
        reps: '10',
        note: 'Только движение лопаток, локти не сгибаются.',
      },
    ],
    regression: 'Сократить до 2 подходов и выполнять в безболевой амплитуде.',
    progression: 'Добавить 1 подход или более жёсткую резинку, если все повторы без боли.',
  },
  {
    id: 'elbow_tendon_prehab',
    title: 'Локоть: щадящий прехаб сухожилий',
    joint: 'elbow',
    goal: 'prehab',
    level: 'beginner',
    frequencyPerWeek: 3,
    description: `Медленная эксцентрика и изометрия с лёгким весом для подготовки локтя к нагрузке. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'Сгибание запястья с лёгкой гантелью (эксцентрика)',
        sets: 3,
        reps: '10–12',
        tempo: '3-0-1-0',
        note: 'Медленный подконтрольный возврат, вес небольшой.',
        catalogId: 'wrist_curl_db',
      },
      {
        name: 'Разгибание запястья с лёгкой гантелью (эксцентрика)',
        sets: 3,
        reps: '10–12',
        tempo: '3-0-1-0',
        note: 'Предплечье на скамье, амплитуда без боли.',
        catalogId: 'wrist_extension_db',
      },
      {
        name: 'Сгибание локтя с EZ-грифом лёгкого веса',
        sets: 3,
        reps: '10–12',
        tempo: '2-0-2-0',
        note: 'Без читинга, локти у корпуса.',
      },
      {
        name: 'Изометрия сгибания локтя с резинкой',
        sets: 2,
        reps: '20–30 с',
        note: 'Умеренное усилие, без резких движений.',
      },
    ],
    regression: 'Уменьшить вес и количество подходов до 2; при боли остановиться.',
    progression: 'Добавить 1 подход или немного увеличить вес при безболезненном выполнении.',
  },
  {
    id: 'wrist_mobility',
    title: 'Запястье: мобильность и CARs',
    joint: 'wrist',
    goal: 'mobility',
    level: 'beginner',
    frequencyPerWeek: 4,
    description: `Суставная гимнастика запястья (CARs) и мягкая растяжка сгибателей/разгибателей предплечья. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'CARs запястья (круги в обе стороны)',
        sets: 2,
        reps: '5 кругов в каждую сторону',
        tempo: 'медленно',
        note: 'Работать в безболевой амплитуде.',
      },
      {
        name: 'Растяжка сгибателей предплечья в упоре на ладонях',
        sets: 2,
        reps: '20–30 с',
        note: 'Натяжение 6/10, без рывков.',
      },
      {
        name: 'Растяжка разгибателей предплечья (ладонь вверх)',
        sets: 2,
        reps: '20–30 с',
        note: 'Плечо опущено, локоть почти прямой.',
      },
      {
        name: 'Сгибание и разгибание кисти без веса',
        sets: 2,
        reps: '10–12',
        tempo: 'медленно',
        note: 'Полная безболевая амплитуда.',
      },
    ],
    regression: 'Уменьшить амплитуду и время удержаний до 10–15 с.',
    progression: 'Добавить 1 подход или лёгкое сопротивление резинкой.',
  },
  {
    id: 'spine_mobility',
    title: 'Позвоночник: сегментарная мобильность',
    joint: 'spine',
    goal: 'mobility',
    level: 'beginner',
    frequencyPerWeek: 4,
    description: `Мягкая подвижность позвоночника (cat-cow, open book, вращения) и планка без осевой нагрузки. ${DISCLAIMER}`,
    exercises: [
      {
        name: '«Кошка–корова» (cat-cow)',
        sets: 3,
        reps: '8–10',
        tempo: 'медленно',
        note: 'Движение по сегментам без боли.',
        catalogId: 'cat_cow',
      },
      {
        name: 'Open book (ротация лёжа на боку)',
        sets: 2,
        reps: '8 на сторону',
        note: 'Колени вместе, дыхание ровное.',
      },
      {
        name: 'Thread-the-needle (колено за колено)',
        sets: 2,
        reps: '6–8 на сторону',
        note: 'Плечо и висок к полу без давления.',
      },
      {
        name: 'Планка на предплечьях',
        sets: 3,
        reps: '20–40 с',
        note: 'Нейтральная поясница, живот подтянут.',
        catalogId: 'plank',
      },
    ],
    regression: 'Сократить удержания планки до 15–20 с и подходы до 2.',
    progression: 'Увеличить время планки на 5–10 с или добавить 1 подход.',
  },
  {
    id: 'hip_mobility',
    title: 'Тазобедренные: мобильность и CARs',
    joint: 'hip',
    goal: 'mobility',
    level: 'beginner',
    frequencyPerWeek: 3,
    description: `CARs тазобедренного сустава, растяжка сгибателей бедра и ягодичный мост. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'CARs тазобедренного сустава',
        sets: 2,
        reps: '5 кругов на ногу',
        tempo: 'медленно',
        note: 'Таз неподвижен, амплитуда без боли.',
      },
      {
        name: 'Couch stretch (растяжка сгибателей бедра у стены)',
        sets: 2,
        reps: '30–45 с на сторону',
        note: 'Натяжение 6/10, не прогибать поясницу.',
        catalogId: 'couch_stretch',
      },
      {
        name: 'Ягодичный мост (glute bridge)',
        sets: 3,
        reps: '10–12',
        tempo: '2-1-2-0',
        note: 'Сжатие ягодиц в верхней точке.',
        catalogId: 'glute_bridge',
      },
      {
        name: 'Глубокий присед с удержанием (без веса)',
        sets: 2,
        reps: '30–45 с',
        note: 'Пятки на полу, колени по носкам.',
      },
    ],
    regression: 'Сократить время удержаний и делать только безболезненную амплитуду.',
    progression: 'Добавить 1 подход или увеличить удержание на 5–10 с.',
  },
  {
    id: 'knee_control_prehab',
    title: 'Колено: контроль трекинга и прехаб',
    joint: 'knee',
    goal: 'prehab',
    level: 'intermediate',
    frequencyPerWeek: 3,
    description: `Контроль положения колена над носками, ягодичные и изометрии без ударной нагрузки. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'Присед на ящик (box squat) без веса',
        sets: 3,
        reps: '8–10',
        tempo: '3-1-1-0',
        note: 'Колени над 2–3 пальцем стопы.',
        catalogId: 'squat_box',
      },
      {
        name: 'Шаги с резинкой в стороны (lateral band walk)',
        sets: 3,
        reps: '10 шагов в каждую сторону',
        note: 'Натяжение лёгкое, колени не заваливать внутрь.',
        catalogId: 'band_walks',
      },
      {
        name: 'Изометрия у стены (wall sit)',
        sets: 3,
        reps: '20–30 с',
        note: 'Комфортная глубина, без боли.',
        catalogId: 'wall_sit',
      },
      {
        name: 'Подъём прямой ноги лёжа',
        sets: 2,
        reps: '10–12 на ногу',
        tempo: '2-1-2-0',
        note: 'Колено прямое, движение медленное.',
      },
    ],
    regression: 'Уменьшить глубину приседа и время удержания, сократить до 2 подходов.',
    progression: 'Добавить 1 подход или темп 3-1-1-0 при безболезненном выполнении.',
  },
  {
    id: 'ankle_mobility',
    title: 'Голеностоп: дорсифлексия и ахилл',
    joint: 'ankle',
    goal: 'mobility',
    level: 'beginner',
    frequencyPerWeek: 4,
    description: `Мобилизация голеностопа с лентой, наклон колена к стене и мягкая растяжка икр. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'Мобилизация голеностопа с лентой (колено вперёд)',
        sets: 3,
        reps: '10–12 на сторону',
        tempo: 'медленно',
        note: 'Пятка не отрывается от пола.',
      },
      {
        name: 'Наклон колена к стене (knee-to-wall)',
        sets: 2,
        reps: '8–10 на сторону',
        note: 'Без боли, пятка на полу.',
      },
      {
        name: 'Растяжка икроножной мышцы у стены',
        sets: 2,
        reps: '30–45 с на сторону',
        note: 'Натяжение 6/10, стопа строго вперёд.',
      },
      {
        name: 'Подъёмы на носки без веса',
        sets: 2,
        reps: '10–12',
        tempo: '3-1-1-0',
        note: 'Медленное опускание.',
        catalogId: 'calf_raise',
      },
    ],
    regression: 'Уменьшить амплитуду и время удержаний; выполнять только без боли.',
    progression: 'Добавить 1 подход или лёгкое сопротивление при подъёмах на носки.',
  },
  {
    id: 'neck_mobility',
    title: 'Шея: мягкая мобильность и осанка',
    joint: 'neck',
    goal: 'mobility',
    level: 'beginner',
    frequencyPerWeek: 4,
    description: `Медленные повороты и наклоны шеи, втягивание подбородка и тяга к лицу — без резких движений. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'Медленные повороты головы в стороны',
        sets: 2,
        reps: '8–10 в обе стороны',
        tempo: 'медленно',
        note: 'Без боли и головокружения.',
      },
      {
        name: 'Втягивание подбородка (chin tuck)',
        sets: 3,
        reps: '10',
        tempo: '2-1-2-0',
        note: 'Без давления на шею.',
      },
      {
        name: 'Тяга к лицу (face pull) с лёгкой резинкой',
        sets: 3,
        reps: '12–15',
        note: 'Лопатки сводить, плечи опущены.',
      },
      {
        name: 'Наклоны головы в стороны (ухо к плечу)',
        sets: 2,
        reps: '20–30 с на сторону',
        note: 'Только вес руки, без тяги.',
      },
    ],
    regression: 'Уменьшить амплитуду и время удержаний, исключить наклоны при головокружении.',
    progression: 'Добавить 1 подход или увеличить время удержаний на 5 с.',
  },
  {
    id: 'general_cars_warmup',
    title: 'Все суставы: утренняя рутина CARs',
    joint: 'general',
    goal: 'mobility',
    level: 'beginner',
    frequencyPerWeek: 5,
    description: `Короткая суставная гимнастика по всем основным суставам — ежедневный базовый минимум. ${DISCLAIMER}`,
    exercises: [
      { name: 'Круги плечами вперёд/назад', sets: 2, reps: '5 кругов в каждую сторону', tempo: 'медленно' },
      { name: 'CARs локтей и запястий', sets: 2, reps: '5 кругов', tempo: 'медленно' },
      { name: 'Повороты и наклоны шеи', sets: 2, reps: '5 в каждую сторону', tempo: 'медленно' },
      {
        name: '«Кошка–корова» и тазобедренные круги',
        sets: 2,
        reps: '5–8',
        tempo: 'медленно',
        catalogId: 'cat_cow',
      },
    ],
    regression: 'Выполнять по 1–2 круга в безболевой амплитуде.',
    progression: 'Добавить 1 подход или увеличить амплитуду по мере комфорта.',
  },
  {
    id: 'knee_isometric_rehab',
    title: 'Колено: щадящие изометрии (реабилитационный режим)',
    joint: 'knee',
    goal: 'rehab',
    level: 'beginner',
    frequencyPerWeek: 3,
    description: `Спокойные изометрические удержания без ударной нагрузки; объём согласуйте с врачом или реабилитологом. ${DISCLAIMER}`,
    exercises: [
      {
        name: 'Изометрия у стены (wall sit, комфортная глубина)',
        sets: 3,
        reps: '20–30 с',
        note: 'Без боли; глубину подобрать щадящую.',
        catalogId: 'wall_sit',
      },
      {
        name: 'Изометрия разгибания колена (лёжа, валик под коленом)',
        sets: 3,
        reps: '20–30 с',
        note: 'Напряжение умеренное, без резких усилий.',
      },
      {
        name: 'Подъём прямой ноги лёжа (quad set)',
        sets: 3,
        reps: '10–12',
        tempo: '2-1-2-0',
        note: 'Колено прямое, движение медленное.',
      },
      {
        name: 'Ягодичный мост',
        sets: 2,
        reps: '10–12',
        tempo: '2-1-2-0',
        note: 'Без прогиба в пояснице.',
        catalogId: 'glute_bridge',
      },
    ],
    regression: 'Сократить удержания до 10–15 с и число подходов до 2; при боли остановиться.',
    progression: 'Увеличивать время удержания на 5 с, если упражнение безболезненно.',
  },
];

export function getProtocolsForJoint(joint: string): JointProtocol[] {
  const key = typeof joint === 'string' ? joint.trim().toLowerCase() : '';
  if (!key) return [];
  return PROTOCOL_LIBRARY.filter((p) => p.joint === key);
}

// ═══════════════════════════════════════════════════════════════════════════
// Completion journal (guarded localStorage)
// ═══════════════════════════════════════════════════════════════════════════

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    /* quota / приватный режим / SSR — сообщаем вызывающему через false */
    return false;
  }
}

function readRawArray(key: string): unknown[] {
  const raw = storageGet(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function sortCompletions(list: ProtocolCompletion[]): ProtocolCompletion[] {
  return [...list].sort((a, b) => a.date.localeCompare(b.date) || a.protocolId.localeCompare(b.protocolId));
}

function sanitizeCompletion(raw: unknown): ProtocolCompletion | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<ProtocolCompletion>;
  if (typeof r.date !== 'string' || !isIsoDate(r.date)) return null;
  const protocolId = typeof r.protocolId === 'string' ? r.protocolId.trim() : '';
  if (!protocolId) return null;
  if (typeof r.done !== 'boolean') return null;
  const out: ProtocolCompletion = { date: r.date, protocolId, done: r.done };
  if (typeof r.note === 'string') {
    const note = r.note.trim();
    if (note.length > 0) out.note = note.slice(0, 500);
  }
  return out;
}

export function loadProtocolJournal(): ProtocolCompletion[] {
  const byKey = new Map<string, ProtocolCompletion>();
  for (const raw of readRawArray(PROTOCOL_JOURNAL_KEY)) {
    const clean = sanitizeCompletion(raw);
    if (!clean) continue;
    byKey.set(`${clean.date}|${clean.protocolId}`, clean);
  }
  return sortCompletions([...byKey.values()]);
}

/**
 * Upsert отметки выполнения по date+protocolId с подтверждением записи (read-back).
 * Возвращает true только если запись реально сохранилась и читается обратно
 * (date+protocolId+done+note). Ошибка хранилища/невалидные данные → false, без исключений.
 */
export function saveProtocolCompletion(completion: ProtocolCompletion): boolean {
  const clean = sanitizeCompletion(completion);
  if (!clean) return false;
  const current = loadProtocolJournal();
  const idx = current.findIndex((c) => c.date === clean.date && c.protocolId === clean.protocolId);
  if (idx >= 0) current[idx] = clean;
  else current.push(clean);
  const sorted = sortCompletions(current);
  if (!storageSet(PROTOCOL_JOURNAL_KEY, JSON.stringify(sorted))) return false;
  const persisted = loadProtocolJournal().find((c) => c.date === clean.date && c.protocolId === clean.protocolId);
  if (!persisted) return false;
  return persisted.done === clean.done && (persisted.note ?? '') === (clean.note ?? '');
}

// ═══════════════════════════════════════════════════════════════════════════
// Adherence
// ═══════════════════════════════════════════════════════════════════════════

const EMPTY_ADHERENCE: ProtocolAdherence = { planned: 0, done: 0, pct: 0, lastDone: null };

/**
 * Чистый расчёт приверженности по переданному журналу (без чтения storage).
 * Окно — последние `days` календарных дней (по умолчанию 28) по `now` включительно.
 * `lastDone` — самая поздняя дата с done=true за всю историю (не позже `now`).
 */
export function protocolAdherenceFromJournal(
  journal: ProtocolCompletion[],
  protocol: Pick<JointProtocol, 'id' | 'frequencyPerWeek'> | null | undefined,
  days = 28,
  now?: string,
): ProtocolAdherence {
  if (!protocol || typeof protocol.id !== 'string' || !protocol.id) return EMPTY_ADHERENCE;
  const freq = protocol.frequencyPerWeek;
  if (typeof freq !== 'number' || !Number.isFinite(freq) || freq <= 0) return EMPTY_ADHERENCE;

  const safeNow = typeof now === 'string' && isIsoDate(now) ? now : localIsoDate();
  const rawDays = typeof days === 'number' && Number.isFinite(days) ? Math.floor(days) : 28;
  const windowDays = Math.max(1, Math.min(366, rawDays));
  const start = shiftIsoDate(safeNow, -(windowDays - 1));

  const planned = Math.max(1, Math.round((freq * windowDays) / 7));
  const doneDates = new Set<string>();
  let lastDone: string | null = null;

  for (const c of Array.isArray(journal) ? journal : []) {
    if (!c || typeof c !== 'object') continue;
    if (c.protocolId !== protocol.id || c.done !== true || typeof c.date !== 'string' || !isIsoDate(c.date)) continue;
    if (c.date <= safeNow && (lastDone === null || c.date > lastDone)) lastDone = c.date;
    if (c.date >= start && c.date <= safeNow) doneDates.add(c.date);
  }

  const done = doneDates.size;
  const pct = Math.min(100, Math.round((done / planned) * 100));
  return { planned, done, pct, lastDone };
}

export function protocolAdherence(protocolId: string, days = 28, now?: string): ProtocolAdherence {
  const id = typeof protocolId === 'string' ? protocolId.trim() : '';
  const protocol = PROTOCOL_LIBRARY.find((p) => p.id === id);
  if (!protocol) return { ...EMPTY_ADHERENCE };
  return protocolAdherenceFromJournal(loadProtocolJournal(), protocol, days, now);
}

// ═══════════════════════════════════════════════════════════════════════════
// Weekly plan
// ═══════════════════════════════════════════════════════════════════════════

/**
 * План на 7 последовательных дней от `now` (по умолчанию — сегодня, `localIsoDate()`).
 * Неизвестные id игнорируются, дубликаты схлопываются, протоколы сортируются по id.
 * Частота протокола (clamp 1..7) раскладывается равномерно:
 * день = (floor((i + 0.5) * 7 / freq) + index) % 7, где index — позиция в отсортированном списке.
 * Если валидных протоколов нет — возвращается пустой массив.
 */
export function buildWeeklyProtocolPlan(protocolIds: string[], now?: string): WeeklyProtocolPlanDay[] {
  const start = typeof now === 'string' && isIsoDate(now) ? now : localIsoDate();
  const rawIds = Array.isArray(protocolIds) ? protocolIds : [];
  const uniqueIds = [
    ...new Set(
      rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim()),
    ),
  ].sort((a, b) => a.localeCompare(b));

  const protocols = uniqueIds
    .map((id) => PROTOCOL_LIBRARY.find((p) => p.id === id))
    .filter((p): p is JointProtocol => !!p);
  if (protocols.length === 0) return [];

  const days: string[][] = Array.from({ length: 7 }, () => []);
  protocols.forEach((protocol, index) => {
    const rawFreq = protocol.frequencyPerWeek;
    const freq = Math.max(1, Math.min(7, Math.round(Number.isFinite(rawFreq) ? rawFreq : 1)));
    const assigned = new Set<number>();
    for (let i = 0; i < freq; i++) {
      const day = (Math.floor(((i + 0.5) * 7) / freq) + index) % 7;
      assigned.add(day);
    }
    for (const day of assigned) days[day].push(protocol.id);
  });

  return days.map((ids, i) => ({
    date: shiftIsoDate(start, i),
    protocolIds: [...new Set(ids)].sort((a, b) => a.localeCompare(b)),
  }));
}
