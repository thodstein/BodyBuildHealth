/**
 * planner-export.ts — экспорт/импорт задач планёра (JSON и ICS, RFC 5545).
 *
 * Что важно:
 *  • JSON — самодостаточный снимок: `{ version: 1, exportedAt, items }`;
 *    импорт проверяет формат/версию и нормализует строки движком планёра
 *    (`parseCoachPlanner`), чтобы битые поля не попали в хранилище;
 *  • слияние безопасно для id и содержимого: та же задача (по id или
 *    семантическому отпечатку) — дубликат (пропускается) независимо от id,
 *    совпадающий id с другим содержимым получает новый уникальный id, лимит
 *    `COACH_PLANNER_MAX` соблюдается;
 *  • ICS — минимальный, но честный: VEVENT на задачу, всё-время-дня
 *    (`VALUE=DATE` + следующий день как DTEND) или время (`DTSTART` + 30 минут),
 *    RRULE по модели повтора планёра (daily/eod/weekdays/weekly/biweekly/
 *    monthly/yearly/custom → FREQ/INTERVAL/BYDAY; для none RRULE нет, текст
 *    «Повтор: …» остаётся в DESCRIPTION), стабильный UID от id задачи,
 *    напоминание — VALARM с абсолютным UTC-триггером, текст экранируется и
 *    складывается через общий `ics-format`, строки разделяются CRLF;
 *  • даты — календарные (`YYYY-MM-DD`), без `toISOString()`-сдвига дня.
 */
import { shiftIsoDate } from '../../../core/local-date';
import { icsProperty } from '../../../engines/ics-format';
import {
  COACH_PLANNER_MAX,
  COACH_PRIORITY_LABELS,
  COACH_TASK_LIST_LABELS,
  coachRepeatLabel,
  coachTaskList,
  coachTaskPriority,
  coachTaskRepeat,
  coachTaskRepeatDays,
  coachTaskSubtasks,
  coachTaskTags,
  coachWeekdayIndex,
  normalizeRepeatDays,
  normalizeRepeatInterval,
  parseCoachPlanner,
  type CoachPlannerStore,
  type CoachTask,
} from '../../../engines/coach/coach-planner.engine';

export const PLANNER_EXPORT_VERSION = 1 as const;

export interface PlannerExportFile {
  version: typeof PLANNER_EXPORT_VERSION;
  exportedAt: string;
  items: CoachTask[];
}

/** JSON-снимок текущих задач планёра. */
export function buildPlannerExportJson(store: CoachPlannerStore, exportedAt: Date = new Date()): string {
  const file: PlannerExportFile = {
    version: PLANNER_EXPORT_VERSION,
    exportedAt: exportedAt.toISOString(),
    items: store.items,
  };
  return JSON.stringify(file, null, 2);
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

const isoCompact = (iso: string): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[1]}${m[2]}${m[3]}` : null;
};

const timeParts = (value: string | null | undefined): [string, string] | null => {
  if (!value) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m ? [m[1], m[2]] : null;
};

const utcStamp = (d: Date): string =>
  `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(
    d.getUTCMinutes(),
  )}${pad2(d.getUTCSeconds())}Z`;

const icsUid = (id: string): string => {
  const safe = id.replace(/[^A-Za-z0-9_.-]/g, '_');
  // Для «чистых» id формат стабилен; если санитизация что-то заменила,
  // добавляем короткий хэш исходного id — иначе `a:b` и `a_b` дали бы один UID.
  if (safe === id) return `planner-${safe}@bodybuildhealth`;
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h * 33) ^ id.charCodeAt(i)) >>> 0;
  return `planner-${safe}-${h.toString(36)}@bodybuildhealth`;
};

/** Дни недели RFC 5545 BYDAY: 0 = Пн … 6 = Вс — та же нумерация, что в планёре. */
const RRULE_WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

/**
 * RRULE по модели повтора планёра (RFC 5545 §3.3.10).
 *  • daily/eod → FREQ=DAILY (INTERVAL=2 для «через день»);
 *  • weekly/biweekly → FREQ=WEEKLY (INTERVAL=2);
 *  • weekdays → FREQ=WEEKLY;BYDAY=… по выбранным дням (пусто — день задачи);
 *  • monthly/yearly → FREQ=MONTHLY / FREQ=YEARLY;
 *  • custom — «каждые N дней» — честно FREQ=DAILY;INTERVAL=N;
 *  • none (или неизвестное значение) → null: RRULE не пишем, остаётся текст
 *    «Повтор: …» в DESCRIPTION.
 */
function plannerRrule(task: CoachTask): string | null {
  const repeat = coachTaskRepeat(task);
  switch (repeat) {
    case 'daily':
      return 'FREQ=DAILY';
    case 'eod':
      return 'FREQ=DAILY;INTERVAL=2';
    case 'weekly':
      return 'FREQ=WEEKLY';
    case 'biweekly':
      return 'FREQ=WEEKLY;INTERVAL=2';
    case 'monthly':
      return 'FREQ=MONTHLY';
    case 'yearly':
      return 'FREQ=YEARLY';
    case 'weekdays': {
      const days = normalizeRepeatDays(coachTaskRepeatDays(task));
      const chosen = days.length > 0 ? days : [coachWeekdayIndex(task.date)];
      return `FREQ=WEEKLY;BYDAY=${chosen.map((d) => RRULE_WEEKDAYS[d]).join(',')}`;
    }
    case 'custom': {
      const interval = normalizeRepeatInterval(task.repeatInterval);
      return interval === 1 ? 'FREQ=DAILY' : `FREQ=DAILY;INTERVAL=${interval}`;
    }
    case 'none':
    default:
      return null;
  }
}

/** Минимальный ICS-календарь задач (RFC 5545): VEVENT + VALARM, CRLF. */
export function buildPlannerIcs(store: CoachPlannerStore, now: Date = new Date()): string {
  const stamp = utcStamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Planner Tasks//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    icsProperty('X-WR-CALNAME', 'Планёр задач'),
  ];
  for (const task of store.items) {
    const dateCompact = isoCompact(task.date);
    if (!dateCompact) continue;
    const time = timeParts(task.time);
    const reminder = timeParts(task.reminder);
    lines.push('BEGIN:VEVENT', icsProperty('UID', icsUid(task.id)), `DTSTAMP:${stamp}`);
    if (time) {
      lines.push(`DTSTART:${dateCompact}T${time[0]}${time[1]}00`, 'DURATION:PT30M');
    } else {
      const next = isoCompact(shiftIsoDate(task.date, 1)) ?? dateCompact;
      lines.push(`DTSTART;VALUE=DATE:${dateCompact}`, `DTEND;VALUE=DATE:${next}`);
    }
    // RRULE не экранируем: `;` и `,` здесь разделители правила, а не текст.
    const rrule = plannerRrule(task);
    if (rrule) lines.push(`RRULE:${rrule}`);
    lines.push(icsProperty('SUMMARY', task.title));
    const desc: string[] = [];
    if (task.note) desc.push(task.note);
    const list = coachTaskList(task);
    if (list !== 'inbox') desc.push(`Список: ${COACH_TASK_LIST_LABELS[list]}`);
    const priority = coachTaskPriority(task);
    if (priority !== 'none') desc.push(`Приоритет: ${COACH_PRIORITY_LABELS[priority]}`);
    const tags = coachTaskTags(task);
    if (tags.length > 0) desc.push(`Теги: ${tags.map((t) => `#${t}`).join(' ')}`);
    const repeat = coachTaskRepeat(task);
    if (repeat !== 'none') desc.push(`Повтор: ${coachRepeatLabel(task)}`);
    const subtasks = coachTaskSubtasks(task);
    if (subtasks.length > 0) {
      desc.push(`Подзадачи: ${subtasks.map((s) => `${s.done ? '[x]' : '[ ]'} ${s.title}`).join('; ')}`);
    }
    if (task.done) desc.push('Статус: выполнено');
    if (reminder) desc.push(`Напоминание: ${reminder[0]}:${reminder[1]}`);
    if (desc.length > 0) lines.push(icsProperty('DESCRIPTION', desc.join('\n')));
    lines.push('STATUS:CONFIRMED');
    if (reminder) {
      // Абсолютный TRIGGER в RFC 5545 обязан быть UTC; локальные дата+время
      // задачи переводятся в UTC через Date, как их видит устройство.
      const triggerAt = new Date(`${task.date}T${reminder[0]}:${reminder[1]}:00`);
      if (!Number.isNaN(triggerAt.getTime())) {
        lines.push(
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          icsProperty('DESCRIPTION', task.title),
          `TRIGGER;VALUE=DATE-TIME:${utcStamp(triggerAt)}`,
          'END:VALARM',
        );
      }
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export type PlannerImportResult = { ok: true; items: CoachTask[]; skipped: number } | { ok: false; error: string };

/** Разбор и проверка JSON-экспорта задач. */
export function parsePlannerImport(text: string): PlannerImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(text ?? '')) as unknown;
  } catch {
    return { ok: false, error: 'Это не JSON-файл задач — проверьте, что выбран экспорт планёра.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Файл не похож на экспорт задач планёра.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== PLANNER_EXPORT_VERSION) {
    return {
      ok: false,
      error:
        obj.version === undefined
          ? 'В файле нет версии формата — это не экспорт задач планёра.'
          : `Неподдерживаемая версия файла задач: ${String(obj.version)}.`,
    };
  }
  if (!Array.isArray(obj.items)) {
    return { ok: false, error: 'В файле нет списка задач.' };
  }
  if (obj.items.length === 0) {
    return { ok: false, error: 'В файле нет задач для импорта.' };
  }
  const normalized = parseCoachPlanner(JSON.stringify({ version: 1, items: obj.items })).items;
  if (normalized.length === 0) {
    return { ok: false, error: 'В файле нет корректных задач: проверьте поля id, title и date.' };
  }
  return { ok: true, items: normalized, skipped: Math.max(0, obj.items.length - normalized.length) };
}

export interface PlannerMergeResult {
  store: CoachPlannerStore;
  added: number;
  renamed: number;
  /** Та же задача уже была (по id или содержимому) — такие не дублируются. */
  duplicates: number;
  /** Не влезли в лимит планёра. */
  dropped: number;
}

/**
 * Семантический отпечаток задачи для импорта: без id, служебных
 * createdAt/updatedAt, статуса выполнения, ручного порядка и spawnedFrom —
 * повторный импорт того же файла не плодит копии, даже если id пришлось
 * сменить. Подзадачи сравниваются по содержимому (title + done), без их id.
 */
function taskFingerprint(t: CoachTask): string {
  return JSON.stringify([
    t.title,
    t.date,
    t.time ?? null,
    t.athleteId ?? null,
    t.note ?? '',
    t.priority ?? 'none',
    t.repeat ?? 'none',
    t.repeatDays ?? [],
    t.repeatInterval ?? null,
    t.list ?? 'inbox',
    t.tags ?? [],
    (t.subtasks ?? []).map((s) => [s.title, s.done === true]),
    t.pinned === true,
    t.reminder ?? null,
  ]);
}

/**
 * Слияние импортированных задач с текущими: существующие не меняются,
 * задача с тем же содержимым — дубликат (пропускается) независимо от id,
 * совпадающий id с другим содержимым получает новый уникальный id,
 * лимит соблюдается. Вход не мутируется.
 */
export function mergePlannerImport(current: CoachPlannerStore, incoming: readonly CoachTask[]): PlannerMergeResult {
  const items: CoachTask[] = [...current.items];
  const byId = new Map(current.items.map((t) => [t.id, t]));
  const used = new Set(byId.keys());
  const fingerprints = new Set(current.items.map(taskFingerprint));
  let added = 0;
  let renamed = 0;
  let duplicates = 0;
  let dropped = 0;
  for (const raw of incoming) {
    const fp = taskFingerprint(raw);
    // Дубликат по содержимому пропускаем независимо от id: иначе тот же текст
    // из файла с другими id плодил бы копии. Совпадающий id с тем же
    // содержимым тоже попадает сюда (его отпечаток уже в множестве).
    if (fingerprints.has(fp)) {
      duplicates += 1;
      continue;
    }
    if (items.length >= COACH_PLANNER_MAX) {
      dropped += 1;
      continue;
    }
    const task = { ...raw };
    if (byId.has(task.id)) {
      const base = task.id.slice(0, 60);
      let nextId = `${base}_imp`;
      let n = 2;
      while (used.has(nextId)) nextId = `${base}_imp${n++}`;
      task.id = nextId;
      renamed += 1;
    }
    used.add(task.id);
    byId.set(task.id, task);
    fingerprints.add(fp);
    items.push(task);
    added += 1;
  }
  return { store: { version: 1, items }, added, renamed, duplicates, dropped };
}
