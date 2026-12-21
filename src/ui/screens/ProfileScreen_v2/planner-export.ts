/**
 * planner-export.ts — экспорт/импорт задач планёра (JSON и ICS, RFC 5545).
 *
 * Что важно:
 *  • JSON — самодостаточный снимок: `{ version: 1, exportedAt, items }`;
 *    импорт проверяет формат/версию и нормализует строки движком планёра
 *    (`parseCoachPlanner`), чтобы битые поля не попали в хранилище;
 *  • импорт ICS (`parsePlannerIcs`): VEVENT → задача, SUMMARY/DTSTART/
 *    DESCRIPTION/UID/RRULE разбираются обратно в модель планёра и тоже
 *    нормализуются движком; `parsePlannerImport` сам различает ICS и JSON;
 *  • слияние безопасно для id и содержимого: та же задача (по id или
 *    семантическому отпечатку) — дубликат (пропускается) независимо от id,
 *    совпадающий id с другим содержимым получает новый уникальный id, лимит
 *    `COACH_PLANNER_MAX` соблюдается;
 *  • ICS — минимальный, но честный: VEVENT на задачу, всё-время-дня
 *    (`VALUE=DATE` + следующий день как DTEND) или время (`DTSTART` +
 *    `DURATION:PT<durationMin>M`, по умолчанию 30 минут), RRULE по модели
 *    повтора планёра (daily/eod/weekdays/weekly/biweekly/monthly/yearly/
 *    custom → FREQ/INTERVAL/BYDAY; для none RRULE нет, текст «Повтор: …»
 *    остаётся в DESCRIPTION), стабильный UID от id задачи, напоминание —
 *    VALARM с абсолютным UTC-триггером, текст экранируется и складывается
 *    через общий `ics-format`, строки разделяются CRLF;
 *  • метаданные планёра (заметка, список, приоритет, теги, повтор с
 *    интервалом/днями, подзадачи, выполнено, напоминание, атлет, закрепление,
 *    ручной порядок) пишутся машиночитаемыми свойствами `X-BBH-*` и
 *    восстанавливаются из них без потерь; человекочитаемые строки
 *    DESCRIPTION остаются для внешних календарей, а внешний ICS без `X-BBH-*`
 *    читается как есть: DESCRIPTION — заметка целиком, повтор — из RRULE;
 *  • теги дополнительно пишутся как `CATEGORIES:<escaped comma-separated>`
 *    (RFC 5545 §3.8.1.2) для внешних календарей; при импорте своих файлов
 *    `X-BBH-TAGS` приоритетнее `CATEGORIES` (round-trip точен), а внешние
 *    `CATEGORIES` (в т.ч. несколько свойств) режутся по неэкранированным
 *    запятым и нормализуются движком;
 *  • UID обратимый: «чистые» id → `planner-<id>@bodybuildhealth` (как раньше),
 *    id со спецсимволами → `planner-<safe>-~<encodeURIComponent(id)>@…`;
 *    старый `planner-<safe>-<hash>@…` и внешние UID тоже читаются; совпавший
 *    id получает суффикс `_2`…, не выходя за лимит id в 80 символов;
 *  • импорт длительности: для событий со временем `DURATION` (RFC 5545,
 *    ISO 8601 `PT45M`/`PT1H30M`/`P0DT2H`/`PT300S`…) или разница
 *    `DTEND − DTSTART` дают `durationMin` (целое 5..720; значения меньше 5
 *    или больше 720 минут, а также нецелые минуты отбрасываются — поле не
 *    задаётся); при обоих свойствах приоритет у валидного `DURATION`, затем
 *    `DTEND`; всё-время-дня
 *    длительность игнорирует; внешний VALARM не импортируется и не протекает
 *    в заметку (заметка — только DESCRIPTION события, напоминание — из
 *    `X-BBH-REMINDER`); `STATUS:CANCELLED` события пропускаются; COUNT/UNTIL
 *    и прочие неподдерживаемые части RRULE остаются текстом в note;
 *    LOCATION/TZID не хранятся (время переводится в локальное при импорте);
 *  • даты — календарные (`YYYY-MM-DD`), без `toISOString()`-сдвига дня;
 *    `Z` и `±HHMM` в DTSTART/DTEND переводятся в локальное время устройства,
 *    TZID — через Intl (неизвестный TZID остаётся настенным временем файла,
 *    т.е. читается как локальное — без догадочного сдвига даты); в смешанной
 *    паре плавающее время для разницы DTEND−DTSTART разрешается через
 *    локальный пояс устройства.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { icsEscape, icsFoldLine, icsProperty, icsUnfold } from '../../../engines/ics-format';
import {
  COACH_PLANNER_MAX,
  COACH_PRIORITY_LABELS,
  coachRepeatLabel,
  coachTaskListLabel,
  coachTaskDuration,
  coachTaskList,
  coachTaskPriority,
  coachTaskRepeat,
  coachTaskRepeatDays,
  coachTaskSubtasks,
  coachTaskTags,
  coachWeekdayIndex,
  normalizeCoachRepeatCount,
  normalizeCoachRepeatUntil,
  normalizeCoachTaskDuration,
  normalizeCoachTaskIcsUid,
  normalizeCoachTaskLocation,
  normalizeCoachTaskTimeZone,
  normalizeRepeat,
  normalizeRepeatDays,
  normalizeRepeatInterval,
  normalizeTags,
  parseCoachPlanner,
  type CoachPlannerStore,
  type CoachRepeat,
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

const ICS_UID_DOMAIN = '@bodybuildhealth';
/** Длительность тайм-блока по умолчанию для задач со временем (исторический PT30M). */
const DEFAULT_TIMED_DURATION_MIN = 30;
const safeUidPart = (id: string): string => id.replace(/[^A-Za-z0-9_.-]/g, '_');

const icsUid = (id: string): string => {
  const safe = safeUidPart(id);
  // Для «чистых» id формат прежний и стабильный.
  if (safe === id) return `planner-${safe}${ICS_UID_DOMAIN}`;
  // Спецсимволы кодируем обратимо: encodeURIComponent не оставляет `@`, `;`,
  // `,`, пробелов и переводов строк, а `~` не встречается в старых форматах
  // (`planner-<safe>-<hash>@…`), поэтому новый UID однозначно отличим.
  try {
    const encoded = encodeURIComponent(id);
    if (encoded) return `planner-${safe}-~${encoded}${ICS_UID_DOMAIN}`;
  } catch {
    /* одиночный суррогат в id — уходим в legacy-хеш ниже */
  }
  // Legacy-фолбэк: старые импорты читают его как `safe-hash` (как и раньше).
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h * 33) ^ id.charCodeAt(i)) >>> 0;
  return `planner-${safe}-${h.toString(36)}${ICS_UID_DOMAIN}`;
};

/** Дни недели RFC 5545 BYDAY: 0 = Пн … 6 = Вс — та же нумерация, что в планёре. */
const RRULE_WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

/** Свой интервал в днях для `repeat: 'custom'` (нормализованный). */
const customRepeatInterval = (task: CoachTask): number => normalizeRepeatInterval(task.repeatInterval);

/** Дни недели для `repeat: 'weekdays'`: выбранные, а если пусто — день самой задачи. */
const weekdayRepeatDays = (task: CoachTask): number[] => {
  const days = normalizeRepeatDays(coachTaskRepeatDays(task));
  return days.length > 0 ? days : [coachWeekdayIndex(task.date)];
};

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
    case 'weekdays':
      return `FREQ=WEEKLY;BYDAY=${weekdayRepeatDays(task)
        .map((d) => RRULE_WEEKDAYS[d])
        .join(',')}`;
    case 'custom': {
      const interval = customRepeatInterval(task);
      return interval === 1 ? 'FREQ=DAILY' : `FREQ=DAILY;INTERVAL=${interval}`;
    }
    case 'none':
    default:
      return null;
  }
}

const deviceTimeZone = (): string | null => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return normalizeCoachTaskTimeZone(tz) ?? null;
  } catch {
    return null;
  }
};

/** Момент из локальных даты/времени устройства (как их видит `new Date`). */
function localTaskInstant(dateIso: string, time: string): Date | null {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const hm = timeParts(time);
  if (!date || !hm) return null;
  const d = new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3]), Number(hm[0]), Number(hm[1]), 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Настенные дата/время момента в указанном IANA-поясе. */
function wallPartsInZone(instant: Date, timeZone: string): { dateCompact: string; timeCompact: string } | null {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = fmt.formatToParts(instant);
    const num = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
    const y = num('year');
    const mo = num('month');
    const d = num('day');
    const h = num('hour');
    const mi = num('minute');
    const s = num('second');
    if (![y, mo, d, h, mi, s].every((v) => /^\d+$/.test(v))) return null;
    return { dateCompact: `${y}${mo}${d}`, timeCompact: `${h === '24' ? '00' : h}${mi}${s}` };
  } catch {
    return null;
  }
}

/**
 * UNTIL для RRULE: COUNT приоритетнее (RFC 5545 запрещает оба сразу).
 * Для DTSTART с TZID UNTIL обязан быть UTC (`Z`); для плавающего — местный.
 */
function plannerRuleLimit(task: CoachTask, allDay: boolean, tz: string | null): string | null {
  const count = normalizeCoachRepeatCount(task.repeatCount);
  if (count !== undefined) return `COUNT=${count}`;
  const until = normalizeCoachRepeatUntil(task.repeatUntil);
  if (!until) return null;
  if (allDay) return `UNTIL=${until.slice(0, 10).replace(/-/g, '')}`;
  const dateIso = until.slice(0, 10);
  const time = until.length >= 16 ? until.slice(11, 16) : '23:59';
  if (tz) {
    const instant = localTaskInstant(dateIso, time);
    if (instant) return `UNTIL=${utcStamp(instant)}`;
  }
  return `UNTIL=${isoCompact(dateIso)}T${time.replace(':', '')}00`;
}

/** Минимальный ICS-календарь задач (RFC 5545): VEVENT + VALARM, CRLF. */
export function buildPlannerIcs(store: CoachPlannerStore, now: Date = new Date()): string {
  const stamp = utcStamp(now);
  const tzDevice = deviceTimeZone();
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Planner Tasks//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    icsProperty('X-WR-CALNAME', 'Планёр задач'),
    ...(tzDevice ? [`X-WR-TIMEZONE:${tzDevice}`] : []),
  ];
  for (const task of store.items) {
    const dateCompact = isoCompact(task.date);
    if (!dateCompact) continue;
    const time = timeParts(task.time);
    const reminder = timeParts(task.reminder);
    const taskTz = time ? (normalizeCoachTaskTimeZone(task.timeZone) ?? null) : null;
    // UID события: импортированный UID сохраняем для round-trip и дедупликации,
    // иначе стабильный детерминированный `planner-<id>@…`.
    const uidValue = normalizeCoachTaskIcsUid(task.icsUid) ?? icsUid(task.id);
    lines.push('BEGIN:VEVENT', icsProperty('UID', uidValue), `DTSTAMP:${stamp}`);
    if (time) {
      const durationMin = coachTaskDuration(task) ?? DEFAULT_TIMED_DURATION_MIN;
      if (taskTz) {
        const instant = localTaskInstant(task.date, `${time[0]}:${time[1]}`);
        const wall = instant ? wallPartsInZone(instant, taskTz) : null;
        if (wall) {
          lines.push(`DTSTART;TZID=${taskTz}:${wall.dateCompact}T${wall.timeCompact}`, `DURATION:PT${durationMin}M`);
        } else {
          lines.push(`DTSTART:${dateCompact}T${time[0]}${time[1]}00`, `DURATION:PT${durationMin}M`);
        }
      } else {
        lines.push(`DTSTART:${dateCompact}T${time[0]}${time[1]}00`, `DURATION:PT${durationMin}M`);
      }
    } else {
      const next = isoCompact(shiftIsoDate(task.date, 1)) ?? dateCompact;
      lines.push(`DTSTART;VALUE=DATE:${dateCompact}`, `DTEND;VALUE=DATE:${next}`);
    }
    // RRULE не экранируем: `;` и `,` здесь разделители правила, а не текст.
    const baseRrule = plannerRrule(task);
    if (baseRrule) {
      const limit = plannerRuleLimit(task, !time, taskTz);
      lines.push(`RRULE:${limit ? `${baseRrule};${limit}` : baseRrule}`);
    }
    lines.push(icsProperty('SUMMARY', task.title));
    // Машиночитаемые метаданные планёра: DESCRIPTION ниже остаётся
    // человекочитаемым для внешних календарей, а свои файлы восстанавливают
    // поля без потерь и без вырезания строк заметки, похожих на метаданные.
    lines.push('X-BBH-PLANNER:1');
    if (task.note) lines.push(icsProperty('X-BBH-NOTE', task.note));
    const desc: string[] = [];
    if (task.note) desc.push(task.note);
    const list = coachTaskList(task);
    if (list !== 'inbox') {
      lines.push(icsProperty('X-BBH-LIST', list));
      desc.push(`Список: ${coachTaskListLabel(list)}`);
    }
    const priority = coachTaskPriority(task);
    if (priority !== 'none') {
      lines.push(icsProperty('X-BBH-PRIORITY', priority));
      desc.push(`Приоритет: ${COACH_PRIORITY_LABELS[priority]}`);
    }
    const tags = coachTaskTags(task);
    if (tags.length > 0) {
      lines.push(icsProperty('X-BBH-TAGS', JSON.stringify(tags)));
      // RFC 5545 §3.8.1.2: CATEGORIES — список TEXT через запятую; запятые
      // внутри тега экранируются, строка складывается по 75 октетов. Нужно
      // внешним календарям; свои файлы восстанавливают точный JSON из
      // X-BBH-TAGS (он приоритетнее при импорте).
      lines.push(icsFoldLine(`CATEGORIES:${tags.map((t) => icsEscape(t)).join(',')}`));
      desc.push(`Теги: ${tags.map((t) => `#${t}`).join(' ')}`);
    }
    const repeat = coachTaskRepeat(task);
    if (repeat !== 'none') {
      lines.push(icsProperty('X-BBH-REPEAT', repeat));
      if (repeat === 'weekdays') {
        lines.push(icsProperty('X-BBH-REPEAT-DAYS', weekdayRepeatDays(task).join(',')));
      } else if (repeat === 'custom') {
        lines.push(icsProperty('X-BBH-REPEAT-INTERVAL', customRepeatInterval(task)));
      }
      const repeatCount = normalizeCoachRepeatCount(task.repeatCount);
      if (repeatCount !== undefined) lines.push(icsProperty('X-BBH-REPEAT-COUNT', repeatCount));
      const repeatUntil = normalizeCoachRepeatUntil(task.repeatUntil);
      if (repeatUntil) lines.push(icsProperty('X-BBH-REPEAT-UNTIL', repeatUntil));
      desc.push(`Повтор: ${coachRepeatLabel(task)}`);
    }
    if (time && taskTz) lines.push(icsProperty('X-BBH-TZID', taskTz));
    const location = normalizeCoachTaskLocation(task.location);
    if (location) {
      lines.push(icsProperty('LOCATION', location));
      desc.push(`Место: ${location}`);
    }
    const subtasks = coachTaskSubtasks(task);
    if (subtasks.length > 0) {
      lines.push(
        icsProperty(
          'X-BBH-SUBTASKS',
          JSON.stringify(subtasks.map((s) => ({ id: s.id, title: s.title, done: s.done === true }))),
        ),
      );
      desc.push(`Подзадачи: ${subtasks.map((s) => `${s.done ? '[x]' : '[ ]'} ${s.title}`).join('; ')}`);
    }
    if (task.done) {
      lines.push('X-BBH-DONE:1');
      desc.push('Статус: выполнено');
    }
    if (reminder) {
      lines.push(icsProperty('X-BBH-REMINDER', `${reminder[0]}:${reminder[1]}`));
      desc.push(`Напоминание: ${reminder[0]}:${reminder[1]}`);
    }
    if (task.athleteId) lines.push(icsProperty('X-BBH-ATHLETE', task.athleteId));
    if (task.pinned === true) lines.push('X-BBH-PINNED:1');
    if (typeof task.order === 'number' && Number.isFinite(task.order) && task.order >= 0) {
      lines.push(icsProperty('X-BBH-ORDER', Math.trunc(task.order)));
    }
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

/** Экранирование текста свойства ICS (RFC 5545 §3.3.11) → обычная строка. */
function icsUnescape(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch !== '\\' || i + 1 >= value.length) {
      out += ch;
      continue;
    }
    i += 1;
    const next = value[i];
    if (next === 'n' || next === 'N') out += '\n';
    else out += next;
  }
  return out;
}

/**
 * Список TEXT через запятую (RFC 5545: CATEGORIES/RESOURCES/…): режем только
 * по НЕэкранированным запятым, `\,` и `\\` остаются в токене для icsUnescape.
 */
function splitIcsList(value: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === '\\' && i + 1 < value.length) {
      current += ch + value[i + 1];
      i += 1;
      continue;
    }
    if (ch === ',') {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

/**
 * `CATEGORIES` (возможно, несколько свойств) → теги: unescape каждого токена,
 * trim, дедупликация без учёта регистра и лимиты — через `normalizeTags` движка.
 */
function parseIcsCategories(values: readonly string[]): string[] {
  if (values.length === 0) return [];
  const raw: string[] = [];
  for (const value of values) {
    for (const token of splitIcsList(value)) {
      const tag = icsUnescape(token).trim();
      if (tag) raw.push(tag);
    }
  }
  return normalizeTags(raw);
}

const localTimeOf = (d: Date): string => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/**
 * UTC-момент из «настенных» чисел года/месяца/дня/времени с проверкой, что
 * календарь их не перекатил (2026-02-31, 25:99 и т.п. → null).
 */
function utcMsOfWallParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): number | null {
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const probe = new Date(ms);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    probe.getUTCHours() !== hour ||
    probe.getUTCMinutes() !== minute ||
    probe.getUTCSeconds() !== second
  ) {
    return null;
  }
  return ms;
}

/** TZID из параметров свойства (`TZID=Europe/Moscow` или `TZID="…"`), регистр сохраняем. */
function parseTzidParam(params: string): string | null {
  const match = /(?:^|;)\s*TZID\s*=\s*(?:"([^"]*)"|([^;]*))/i.exec(params);
  const tzid = (match?.[1] ?? match?.[2] ?? '').trim();
  return tzid || null;
}

/**
 * «Настенное» время в поясе IANA → момент времени. Intl даёт смещение пояса
 * на конкретный момент; итеративно подгоняем момент, пока пояс не покажет
 * нужное время. Неизвестный TZID или несуществующее время перехода (дырка
 * DST) → null: вызывающий не угадывает сдвиг.
 */
function zonedWallTimeToInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date | null {
  const targetMs = utcMsOfWallParts(year, month, day, hour, minute, second);
  if (targetMs === null) return null;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return null;
  }
  const wallMsAt = (ms: number): number | null => {
    const parts = formatter.formatToParts(new Date(ms));
    const num = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? NaN);
    const y = num('year');
    const mo = num('month');
    const d = num('day');
    const h = num('hour');
    const mi = num('minute');
    const s = num('second');
    if (![y, mo, d, h, mi, s].every(Number.isFinite)) return null;
    return Date.UTC(y, mo - 1, d, h === 24 ? 0 : h, mi, s);
  };
  let guess = targetMs;
  for (let i = 0; i < 4; i += 1) {
    const wall = wallMsAt(guess);
    if (wall === null) return null;
    const delta = targetMs - wall;
    if (delta === 0) return new Date(guess);
    guess += delta;
  }
  return null;
}

interface ParsedIcsDate {
  date: string;
  time: string | null;
  /**
   * Момент для разницы DTEND−DTSTART: UTC-мс для `Z`/`±HHMM`/TZID и
   * «настенные» мс (как UTC) для плавающего времени без зоны; у DATE — null.
   */
  ms: number | null;
  /** Время плавающее (нет зоны или TZID не распознан) — его база не UTC-момент. */
  floating: boolean;
  /**
   * Плавающее настенное время, разрешённое через локальный пояс устройства
   * (`new Date(y, m-1, d, h, mi, s)`); нужно для смешанной пары с абсолютным
   * временем. У абсолютного времени и DATE — null.
   */
  localMs: number | null;
}

/**
 * Дата/время DTSTART/DTEND: `YYYYMMDD` → без времени, `YYYYMMDDTHHMMSS[Z|±HHMM]` → HH:MM.
 * `Z` и `±HHMM` переводятся в локальное время устройства через Date; `TZID` —
 * через Intl (IANA). Неизвестный TZID не угадываем: оставляем настенное время
 * файла как локальное (ограничение: экзотический пояс не сконвертирован, но
 * дата не сдвигается догадкой). Некорректное время (T259900) → null: событие
 * пропускается, а не превращается в задачу на весь день.
 */
function parseIcsDateValue(value: string, params = ''): ParsedIcsDate | null {
  const raw = String(value ?? '').trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  if (dateOnly) {
    const iso = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    return isIsoDate(iso) ? { date: iso, time: null, ms: null, floating: false, localMs: null } : null;
  }
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{2}:?\d{2})?$/i.exec(raw);
  if (!dateTime) return null;
  const year = Number(dateTime[1]);
  const month = Number(dateTime[2]);
  const day = Number(dateTime[3]);
  const hour = Number(dateTime[4]);
  const minute = Number(dateTime[5]);
  const second = dateTime[6] ? Number(dateTime[6]) : 0;
  const iso = `${dateTime[1]}-${dateTime[2]}-${dateTime[3]}`;
  const time = `${dateTime[4]}:${dateTime[5]}`;
  if (!isIsoDate(iso) || hour > 23 || minute > 59 || second > 59) return null;
  const wallMs = utcMsOfWallParts(year, month, day, hour, minute, second);
  if (wallMs === null) return null;
  // Плавающее время позже может встретиться в паре с абсолютным DTEND/DTSTART:
  // разрешаем его через локальный пояс устройства (с секундами).
  const deviceLocalMs = new Date(year, month - 1, day, hour, minute, second).getTime();
  const floatingDate = (): ParsedIcsDate => ({
    date: iso,
    time,
    ms: wallMs,
    floating: true,
    localMs: Number.isFinite(deviceLocalMs) ? deviceLocalMs : null,
  });
  const suffix = (dateTime[7] ?? '').toUpperCase();
  if (!suffix) {
    const tzid = parseTzidParam(params);
    if (!tzid) return floatingDate();
    const zoned = zonedWallTimeToInstant(year, month, day, hour, minute, second, tzid);
    if (!zoned) return floatingDate();
    return {
      date: localIsoDate(zoned),
      time: localTimeOf(zoned),
      ms: zoned.getTime(),
      floating: false,
      localMs: null,
    };
  }
  let utcMs = wallMs;
  if (suffix !== 'Z') {
    const offset = /^([+-])(\d{2}):?(\d{2})$/.exec(suffix);
    if (!offset) return null;
    const offsetHours = Number(offset[2]);
    const offsetMinutes = Number(offset[3]);
    if (offsetHours > 23 || offsetMinutes > 59) return null;
    const sign = offset[1] === '+' ? 1 : -1;
    utcMs = wallMs - sign * (offsetHours * 60 + offsetMinutes) * 60_000;
  }
  const local = new Date(utcMs);
  return { date: localIsoDate(local), time: localTimeOf(local), ms: utcMs, floating: false, localMs: null };
}

/**
 * `DURATION` (RFC 5545 §3.3.6 / ISO 8601): `PT45M`, `PT1H30M`, `P0DT2H`,
 * `PT300S`, `PT720M`… → целое число минут 5..720. Отрицательные,
 * нестандартные, нецелые минуты и значения вне диапазона (например `PT4M`,
 * `PT721M`, `P1DT2H`, `P2W`) отбрасываются → undefined (поле durationMin не
 * задаём).
 */
function parseIcsDurationMinutes(value: string | undefined): number | undefined {
  const raw = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!raw) return undefined;
  const match = /^([+-])?P(?:(\d+)W|(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/.exec(raw);
  if (!match) return undefined;
  const [, sign, weeks, days, hours, mins, secs] = match;
  if (sign === '-') return undefined;
  // «P», «+P», «PT», «P1DT» без единиц времени — не длительность.
  if (![weeks, days, hours, mins, secs].some((part) => part !== undefined)) return undefined;
  if (raw.includes('T') && ![hours, mins, secs].some((part) => part !== undefined)) return undefined;
  const totalSeconds =
    ((Number(weeks ?? 0) * 7 + Number(days ?? 0)) * 24 + Number(hours ?? 0)) * 3600 +
    Number(mins ?? 0) * 60 +
    Number(secs ?? 0);
  if (!Number.isSafeInteger(totalSeconds) || totalSeconds <= 0 || totalSeconds % 60 !== 0) return undefined;
  return normalizeCoachTaskDuration(totalSeconds / 60);
}

/**
 * Длительность из пары DTSTART/DTEND (только для событий со временем).
 * Однотипные пары вычитаются в своей базе (настенная−настенная или
 * момент−момент); у смешанной пары плавающее время разрешается через
 * локальный пояс устройства, чтобы не вычитать псевдо-UTC из UTC-момента.
 */
function parseIcsDtendMinutes(dt: ParsedIcsDate | null, dtEnd: ParsedIcsDate | null): number | undefined {
  if (!dt?.time || !dtEnd?.time || dt.ms === null || dtEnd.ms === null) return undefined;
  let diffMs: number;
  if (dt.floating === dtEnd.floating) {
    diffMs = dtEnd.ms - dt.ms;
  } else {
    const startMs = dt.floating ? dt.localMs : dt.ms;
    const endMs = dtEnd.floating ? dtEnd.localMs : dtEnd.ms;
    if (startMs === null || endMs === null) return undefined;
    diffMs = endMs - startMs;
  }
  if (diffMs <= 0 || diffMs % 60_000 !== 0) return undefined;
  return normalizeCoachTaskDuration(diffMs / 60_000);
}

/**
 * Строка свойства `NAME;PARAM=...:value` → имя, параметры и значение.
 * Двоеточие внутри кавычек параметра (`ALTREP="cid:..."`) — не разделитель
 * имени и значения; параметры не апперкейсим (TZID регистрозависим).
 */
function parseIcsLine(line: string): { name: string; params: string; value: string } | null {
  let idx = -1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ':' && !inQuotes) {
      idx = i;
      break;
    }
  }
  if (idx <= 0) return null;
  const left = line.slice(0, idx);
  const value = line.slice(idx + 1);
  const semi = left.indexOf(';');
  const name = (semi >= 0 ? left.slice(0, semi) : left).trim().toUpperCase();
  if (!name) return null;
  return { name, value, params: semi >= 0 ? left.slice(semi + 1) : '' };
}

/** VEVENT/VTODO-блоки без вложенных VALARM (их DESCRIPTION — не заметка задачи). */
function extractIcsEventBlocks(unfolded: string): Array<{ lines: string[]; todo: boolean }> {
  const blocks: Array<{ lines: string[]; todo: boolean }> = [];
  let current: string[] | null = null;
  let todo = false;
  let endToken = 'END:VEVENT';
  let inAlarm = false;
  for (const rawLine of unfolded.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT' || upper === 'BEGIN:VTODO') {
      current = [];
      todo = upper === 'BEGIN:VTODO';
      endToken = todo ? 'END:VTODO' : 'END:VEVENT';
      inAlarm = false;
      continue;
    }
    if (upper === endToken) {
      if (current) blocks.push({ lines: current, todo });
      current = null;
      inAlarm = false;
      continue;
    }
    if (!current) continue;
    if (upper === 'BEGIN:VALARM' || upper.startsWith('BEGIN:VALARM;')) {
      inAlarm = true;
      continue;
    }
    if (upper === 'END:VALARM' || upper.startsWith('END:VALARM;')) {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;
    if (line.trim()) current.push(line);
  }
  return blocks;
}

/**
 * RRULE → модель повтора планёра (RFC 5545 §3.3.10).
 * Ограничения, которых модель не умеет хранить, не теряются молча: они
 * возвращаются в `notes` и дописываются в заметку внешней задачи.
 */
/**
 * UNTIL: `YYYYMMDD` (дата), `YYYYMMDDTHHMMSS` (плавающее локальное) или
 * `...Z`/`±HHMM` (момент → локальное время устройства). Возвращает
 * `YYYY-MM-DD` / `YYYY-MM-DDTHH:MM`, которые хранит модель.
 */
function parseIcsUntil(value: string | undefined): string | undefined {
  const raw = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!raw) return undefined;
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  if (dateOnly) {
    const iso = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    return isIsoDate(iso) ? iso : undefined;
  }
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{2}:?\d{2})?$/.exec(raw);
  if (!dateTime) return undefined;
  const iso = `${dateTime[1]}-${dateTime[2]}-${dateTime[3]}`;
  const time = `${dateTime[4]}:${dateTime[5]}`;
  if (!isIsoDate(iso) || Number(dateTime[4]) > 23 || Number(dateTime[5]) > 59) return undefined;
  const wallMs = utcMsOfWallParts(
    Number(dateTime[1]),
    Number(dateTime[2]),
    Number(dateTime[3]),
    Number(dateTime[4]),
    Number(dateTime[5]),
    dateTime[6] ? Number(dateTime[6]) : 0,
  );
  if (wallMs === null) return undefined;
  const suffix = dateTime[7] ?? '';
  if (!suffix) return `${iso}T${time}`;
  let utcMs = wallMs;
  if (suffix !== 'Z') {
    const off = /^([+-])(\d{2}):?(\d{2})$/.exec(suffix);
    if (!off) return undefined;
    const oh = Number(off[2]);
    const om = Number(off[3]);
    if (oh > 23 || om > 59) return undefined;
    utcMs = wallMs - (off[1] === '+' ? 1 : -1) * (oh * 60 + om) * 60_000;
  }
  const local = new Date(utcMs);
  return `${localIsoDate(local)}T${localTimeOf(local)}`;
}

function parseIcsRrule(value: string | undefined): {
  repeat: CoachRepeat;
  repeatDays?: number[];
  repeatInterval?: number;
  repeatCount?: number;
  repeatUntil?: string;
  notes: string[];
} {
  if (!value) return { repeat: 'none', notes: [] };
  const parts = new Map<string, string>();
  for (const piece of value.split(';')) {
    const eq = piece.indexOf('=');
    if (eq <= 0) continue;
    parts.set(
      piece.slice(0, eq).trim().toUpperCase(),
      piece
        .slice(eq + 1)
        .trim()
        .toUpperCase(),
    );
  }
  const freq = parts.get('FREQ') ?? '';
  const intervalRaw = Number.parseInt(parts.get('INTERVAL') ?? '1', 10);
  const interval = Number.isFinite(intervalRaw) && intervalRaw > 0 ? intervalRaw : 1;
  const notes: string[] = [];
  let result: { repeat: CoachRepeat; repeatDays?: number[]; repeatInterval?: number } = { repeat: 'none' };
  switch (freq) {
    case 'DAILY':
      result =
        interval === 1
          ? { repeat: 'daily' }
          : interval === 2
            ? { repeat: 'eod' }
            : { repeat: 'custom', repeatInterval: normalizeRepeatInterval(interval) };
      break;
    case 'WEEKLY': {
      const byday = (parts.get('BYDAY') ?? '')
        .split(',')
        .map((token) => RRULE_WEEKDAYS.indexOf(token.trim().slice(-2) as (typeof RRULE_WEEKDAYS)[number]))
        .filter((day) => day >= 0);
      const days = normalizeRepeatDays(byday);
      if (days.length > 0) {
        result = { repeat: 'weekdays', repeatDays: days };
        if (interval > 1) {
          notes.push(`Повтор ограничен (INTERVAL): дни недели импортированы без интервала ${interval} нед.`);
        }
      } else if (interval === 1) {
        result = { repeat: 'weekly' };
      } else if (interval === 2) {
        result = { repeat: 'biweekly' };
      } else {
        result = { repeat: 'weekly' };
        notes.push(`Повтор ограничен (INTERVAL): импортирована еженедельная серия вместо интервала ${interval} нед.`);
      }
      break;
    }
    case 'MONTHLY':
      result = { repeat: 'monthly' };
      if (interval > 1) {
        notes.push(`Повтор ограничен (INTERVAL): импортирован каждый месяц вместо интервала ${interval} мес.`);
      }
      break;
    case 'YEARLY':
      result = { repeat: 'yearly' };
      if (interval > 1) {
        notes.push(`Повтор ограничен (INTERVAL): импортирован каждый год вместо интервала ${interval} г.`);
      }
      break;
    default:
      result = { repeat: 'none' };
      break;
  }
  if (result.repeat !== 'none') {
    const countRaw = parts.get('COUNT');
    const repeatCount =
      countRaw !== undefined && /^\d+$/.test(countRaw) ? normalizeCoachRepeatCount(Number(countRaw)) : undefined;
    const repeatUntil = parts.has('UNTIL') ? parseIcsUntil(parts.get('UNTIL')) : undefined;
    return {
      ...result,
      ...(repeatCount !== undefined ? { repeatCount } : {}),
      ...(repeatUntil ? { repeatUntil } : {}),
      notes,
    };
  }
  return { ...result, notes };
}

/** Флаг `X-BBH-*`: 1/true → true, остальное (и отсутствие) → false. */
const isTruthyFlag = (value: string | undefined): boolean => {
  if (value === undefined) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true';
};

/** JSON-массив из `X-BBH-*` (битый/не-массив → null: поле просто не задаём). */
function parseJsonArray(value: string): unknown[] | null {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Разбор ICS-календаря (экспорт планёра или внешний календарь): VEVENT →
 * задача, SUMMARY → заголовок, DTSTART → дата/время, UID
 * `planner-<id>@bodybuildhealth` / обратимый `planner-<safe>-~<encoded>@…` →
 * исходный id. Свои файлы (`X-BBH-*`) восстанавливают метаданные планёра из
 * машиночитаемых свойств и заметку из `X-BBH-NOTE`; внешний ICS без `X-BBH-*`
 * читает DESCRIPTION как заметку целиком (без вырезания строк), повтор из
 * RRULE, теги из `CATEGORIES`. VALARM внешних событий игнорируется целиком
 * (`extractIcsEventBlocks`). Для событий со временем `DURATION` (приоритет)
 * или разница `DTEND − DTSTART` дают `durationMin` (целое 5..720; значения
 * меньше 5 или больше 720 минут и нецелые минуты отбрасываются — поле не
 * задаётся); всё-время-дня длительность игнорирует. `STATUS:CANCELLED`
 * пропускается. Задачи нормализуются движком планёра, чтобы битые поля не
 * попали в стор.
 */
export function parsePlannerIcs(text: string): PlannerImportResult {
  const normalized = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n/g, '\r\n');
  const unfolded = icsUnfold(normalized).replace(/\n[ \t]/g, '');
  if (!/BEGIN:VCALENDAR/i.test(unfolded)) {
    return { ok: false, error: 'Это не файл календаря (.ics) — не найден BEGIN:VCALENDAR.' };
  }
  const blocks = extractIcsEventBlocks(unfolded);
  if (blocks.length === 0) {
    return { ok: false, error: 'В файле календаря нет событий (VEVENT/VTODO) для импорта.' };
  }
  const used = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];
  blocks.forEach((block, index) => {
    const props = new Map<string, { value: string; params: string }>();
    // CATEGORIES может встречаться несколько раз — копим все значения.
    const categories: string[] = [];
    const lines = block.lines;
    for (const line of lines) {
      const parsedLine = parseIcsLine(line);
      if (!parsedLine) continue;
      if (parsedLine.name === 'CATEGORIES') categories.push(parsedLine.value);
      if (
        (parsedLine.name === 'SUMMARY' ||
          parsedLine.name === 'DESCRIPTION' ||
          parsedLine.name === 'DTSTART' ||
          // DTEND/DURATION нужны для durationMin тайм-блока; STATUS — для
          // пропуска отменённых событий и VTODO COMPLETED; DUE — дата VTODO.
          parsedLine.name === 'DTEND' ||
          parsedLine.name === 'DUE' ||
          parsedLine.name === 'DURATION' ||
          parsedLine.name === 'STATUS' ||
          parsedLine.name === 'LOCATION' ||
          parsedLine.name === 'PRIORITY' ||
          parsedLine.name === 'PERCENT-COMPLETE' ||
          parsedLine.name === 'UID' ||
          parsedLine.name === 'RRULE' ||
          parsedLine.name.startsWith('X-BBH-')) &&
        !props.has(parsedLine.name)
      ) {
        props.set(parsedLine.name, { value: parsedLine.value, params: parsedLine.params });
      }
    }
    // Отменённое событие — не активная задача: пропускаем (попадёт в skipped).
    const statusUp = (props.get('STATUS')?.value ?? '').trim().toUpperCase();
    if (statusUp === 'CANCELLED') return;
    const propValue = (name: string): string | undefined => props.get(name)?.value;
    const ownMeta = (name: string): string | undefined => {
      const raw = propValue(name);
      return raw === undefined ? undefined : icsUnescape(raw);
    };
    const ownFile = [...props.keys()].some((name) => name.startsWith('X-BBH-'));
    const summary = icsUnescape(propValue('SUMMARY') ?? '').trim();
    const dtStartProps = props.get('DTSTART');
    const dtDueProps = props.get('DUE');
    const dt =
      parseIcsDateValue(propValue('DTSTART') ?? '', dtStartProps?.params ?? '') ??
      (block.todo ? parseIcsDateValue(propValue('DUE') ?? '', dtDueProps?.params ?? '') : null);
    // Длительность — только у событий со временем: валидный DURATION
    // приоритетнее разницы DTEND − DTSTART; всё-время-дня игнорирует оба.
    const durationMin = dt?.time
      ? (parseIcsDurationMinutes(propValue('DURATION')) ??
        parseIcsDtendMinutes(dt, parseIcsDateValue(propValue('DTEND') ?? '', props.get('DTEND')?.params ?? '')))
      : undefined;
    const rule = parseIcsRrule(propValue('RRULE'));
    const tzParam = dt?.time ? parseTzidParam(dtStartProps?.params ?? '') : null;
    const tzForTask = tzParam && normalizeCoachTaskTimeZone(tzParam) ? tzParam : null;
    const locationRaw = propValue('LOCATION');
    const location = locationRaw !== undefined ? normalizeCoachTaskLocation(icsUnescape(locationRaw)) : undefined;
    const externalPriorityRaw = Number.parseInt((propValue('PRIORITY') ?? '').trim(), 10);
    const externalPriority =
      Number.isFinite(externalPriorityRaw) && externalPriorityRaw >= 1 && externalPriorityRaw <= 4
        ? 'high'
        : externalPriorityRaw === 5
          ? 'medium'
          : externalPriorityRaw >= 6 && externalPriorityRaw <= 9
            ? 'low'
            : undefined;
    let note: string;
    let repeat: CoachRepeat = 'none';
    let repeatDays: number[] | undefined;
    let repeatInterval: number | undefined;
    const extra: Record<string, unknown> = {};
    if (ownFile) {
      note = ownMeta('X-BBH-NOTE') ?? '';
      repeat = normalizeRepeat(ownMeta('X-BBH-REPEAT') ?? 'none');
      if (repeat === 'weekdays') {
        const rawDays = ownMeta('X-BBH-REPEAT-DAYS');
        if (rawDays !== undefined) {
          const days = normalizeRepeatDays(rawDays.split(',').map((token) => Number.parseInt(token.trim(), 10)));
          if (days.length > 0) repeatDays = days;
        }
      } else if (repeat === 'custom') {
        const rawInterval = ownMeta('X-BBH-REPEAT-INTERVAL');
        if (rawInterval !== undefined) {
          const interval = Number.parseInt(rawInterval.trim(), 10);
          if (Number.isFinite(interval) && interval > 0) {
            repeatInterval = normalizeRepeatInterval(interval);
          }
        }
      }
      const priority = ownMeta('X-BBH-PRIORITY');
      if (priority !== undefined) extra.priority = priority.trim();
      const list = ownMeta('X-BBH-LIST');
      if (list !== undefined) extra.list = list.trim();
      const athlete = ownMeta('X-BBH-ATHLETE');
      if (athlete !== undefined) extra.athleteId = athlete;
      if (isTruthyFlag(ownMeta('X-BBH-DONE')) || statusUp === 'COMPLETED') extra.done = true;
      const reminder = ownMeta('X-BBH-REMINDER');
      if (reminder !== undefined) extra.reminder = reminder.trim();
      if (isTruthyFlag(ownMeta('X-BBH-PINNED'))) extra.pinned = true;
      if (location) extra.location = location;
      const ownCount = ownMeta('X-BBH-REPEAT-COUNT');
      const repeatCountOwn =
        ownCount !== undefined && /^\d+$/.test(ownCount.trim())
          ? normalizeCoachRepeatCount(Number(ownCount.trim()))
          : rule.repeatCount;
      if (repeat !== 'none' && repeatCountOwn !== undefined) extra.repeatCount = repeatCountOwn;
      const ownUntil = ownMeta('X-BBH-REPEAT-UNTIL');
      const repeatUntilOwn = ownUntil !== undefined ? normalizeCoachRepeatUntil(ownUntil) : rule.repeatUntil;
      if (repeat !== 'none' && repeatUntilOwn) extra.repeatUntil = repeatUntilOwn;
      const ownTz = ownMeta('X-BBH-TZID');
      const timeZoneOwn =
        (ownTz !== undefined ? normalizeCoachTaskTimeZone(ownTz) : undefined) ?? tzForTask ?? undefined;
      if (dt?.time && timeZoneOwn) extra.timeZone = timeZoneOwn;
      const order = ownMeta('X-BBH-ORDER');
      if (order !== undefined) {
        const parsedOrder = Number(order.trim());
        if (Number.isFinite(parsedOrder) && parsedOrder >= 0) extra.order = Math.trunc(parsedOrder);
      }
      const tags = ownMeta('X-BBH-TAGS');
      const parsedTags = tags === undefined ? null : parseJsonArray(tags);
      if (parsedTags) {
        // Свой точный JSON приоритетнее человекочитаемых/внешних CATEGORIES.
        extra.tags = parsedTags;
      } else {
        const categoryTags = parseIcsCategories(categories);
        if (categoryTags.length > 0) extra.tags = categoryTags;
      }
      const subtasks = ownMeta('X-BBH-SUBTASKS');
      if (subtasks !== undefined) {
        const parsedSubtasks = parseJsonArray(subtasks);
        if (parsedSubtasks) extra.subtasks = parsedSubtasks;
      }
    } else {
      // Внешний календарь: DESCRIPTION — заметка как есть (без вырезания строк
      // «Список:/Приоритет:/…»), повтор — из RRULE, теги — из CATEGORIES;
      // ограничения RRULE дописываем в заметку, чтобы не потерять их молча.
      note = icsUnescape(propValue('DESCRIPTION') ?? '');
      repeat = rule.repeat;
      repeatDays = rule.repeatDays;
      repeatInterval = rule.repeatInterval;
      if (rule.notes.length > 0) {
        note = [note, ...rule.notes].filter((part) => part.length > 0).join('\n');
      }
      const categoryTags = parseIcsCategories(categories);
      if (categoryTags.length > 0) extra.tags = categoryTags;
      if (repeat !== 'none' && rule.repeatCount !== undefined) extra.repeatCount = rule.repeatCount;
      if (repeat !== 'none' && rule.repeatUntil) extra.repeatUntil = rule.repeatUntil;
      if (dt?.time && tzForTask) extra.timeZone = tzForTask;
      if (location) extra.location = location;
      if (externalPriority) extra.priority = externalPriority;
      if (statusUp === 'COMPLETED' || (propValue('PERCENT-COMPLETE') ?? '').trim() === '100') extra.done = true;
    }
    const uid = icsUnescape(propValue('UID') ?? '').trim();
    const icsUidValue = normalizeCoachTaskIcsUid(uid);
    if (icsUidValue) extra.icsUid = icsUidValue;
    // 1) Новый обратимый UID `planner-<safe>-~<encodeURIComponent(id)>@…`.
    // 2) Прежние `planner-<id>@…` (чистые id) и `planner-<safe>-<hash>@…`
    //    (старые спецсимволы, необратимо) — читаются как раньше.
    // 3) Произвольный внешний UID → `ics_<safe>`.
    let baseId = '';
    let idMax = 70;
    const encodedUid = /^planner-[A-Za-z0-9_.-]+-~(.+)@bodybuildhealth$/i.exec(uid);
    if (encodedUid) {
      try {
        const decoded = decodeURIComponent(encodedUid[1]).trim();
        if (decoded) {
          baseId = decoded;
          idMax = 80; // лимит id в движке планёра (normalizeTask)
        }
      } catch {
        /* битый percentage-код → пробуем legacy-шаблоны ниже */
      }
    }
    if (!baseId) {
      const recovered = /^planner-([A-Za-z0-9_.-]+)@bodybuildhealth$/i.exec(uid);
      if (recovered?.[1]) {
        baseId = recovered[1];
        idMax = 80;
      }
    }
    if (!baseId) {
      const safeUid = uid
        .replace(/^urn:uuid:/i, '')
        .replace(/[^A-Za-z0-9_.-]/g, '_')
        .slice(0, 60);
      baseId = safeUid ? `ics_${safeUid}` : `ics_${index + 1}`;
    }
    let id = baseId.slice(0, idMax) || `ics_${index + 1}`;
    if (used.has(id)) {
      let n = 2;
      let candidate = '';
      do {
        // Суффикс не выводит id за лимит движка (80): иначе parseCoachPlanner
        // обрежет id и два события сольются в дубликат.
        const suffix = `_${n}`;
        candidate = `${id.slice(0, 80 - suffix.length)}${suffix}`;
        n += 1;
      } while (used.has(candidate));
      id = candidate;
    }
    used.add(id);
    rows.push({
      id,
      title: summary,
      date: dt?.date ?? '',
      time: dt?.time ?? null,
      ...(durationMin !== undefined ? { durationMin } : {}),
      note,
      repeat,
      ...(repeat === 'weekdays' && repeatDays && repeatDays.length > 0 ? { repeatDays } : {}),
      ...(repeat === 'custom' && repeatInterval !== undefined ? { repeatInterval } : {}),
      ...extra,
    });
  });
  const items = parseCoachPlanner(JSON.stringify({ version: 1, items: rows })).items;
  if (items.length === 0) {
    return { ok: false, error: 'В файле нет корректных задач: проверьте поля SUMMARY и DTSTART.' };
  }
  return { ok: true, items, skipped: Math.max(0, blocks.length - items.length) };
}

/** Разбор и проверка экспорта задач: ICS определяется по BEGIN:VCALENDAR, иначе JSON. */
export function parsePlannerImport(text: string): PlannerImportResult {
  const raw = String(text ?? '');
  // BOM (UTF-8 из Блокнота/Windows) ломает JSON.parse — снимаем до разбора.
  const cleaned = raw.replace(/^\uFEFF/, '');
  const head = cleaned.trimStart();
  if (/^BEGIN:VCALENDAR\b/i.test(head)) return parsePlannerIcs(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned) as unknown;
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
    // Длительность входит в содержимое (иначе задачи, отличающиеся только
    // длительностью, слились бы как дубликаты). Для задач со временем
    // отсутствие поля эквивалентно экспортируемым по умолчанию 30 минутам —
    // повторный импорт своего ICS не плодит копию; у all-day — null.
    coachTaskDuration(t) ?? (timeParts(t.time) ? DEFAULT_TIMED_DURATION_MIN : null),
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
    t.location ?? null,
    t.repeatCount ?? null,
    t.repeatUntil ?? null,
    t.timeZone ?? null,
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
  // UID события ICS — стабильная идентичность: то же событие не дублируется,
  // даже если его текст поменялся между экспортами/импортами.
  const uids = new Set<string>();
  for (const t of current.items) {
    const uid = normalizeCoachTaskIcsUid(t.icsUid);
    if (uid) uids.add(uid);
  }
  let added = 0;
  let renamed = 0;
  let duplicates = 0;
  let dropped = 0;
  for (const raw of incoming) {
    const incomingUid = normalizeCoachTaskIcsUid(raw.icsUid);
    if (incomingUid && uids.has(incomingUid)) {
      duplicates += 1;
      continue;
    }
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
    if (incomingUid) uids.add(incomingUid);
    items.push(task);
    added += 1;
  }
  return { store: { version: 1, items }, added, renamed, duplicates, dropped };
}
