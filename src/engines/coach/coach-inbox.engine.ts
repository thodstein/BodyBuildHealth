/**
 * coach-inbox.engine.ts — «кто требует внимания» одним списком.
 *
 * ЗАЧЕМ. Карточки в ростере отвечают на вопрос «что с этим атлетом», но тренер,
 * открывая вкладку на 20 человек, сначала спрашивает «к кому идти сейчас». Инбокс
 * собирает только те поводы, которые видны ИЗ ДАННЫХ, и не дублирует один и тот
 * же повод дважды (ключ = атлет + вид повода).
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ:
 *  • никаких «мало/много», «плохо/хорошо» — только «нет программы», «нет
 *    тренировок в дневнике», «план прошлой недели не выполнен: X из Y»,
 *    «анализы просрочены: …»;
 *  • архивных атлетов в инбокс не берём: работа с ними закончена;
 *  • если у атлета нет данных вообще, это не повод для тревоги, а «смотреть
 *    нечего» — такой повод уже покрыт «нет программы»/«нет тренировок».
 *
 * Инбокс НЕ пишет данные и не ходит в базу: ему передают уже посчитанные
 * снапшот и выполнение недели. Назначения анализов лежат в устройственном
 * ключе (не в базе): их читаем только на чтение, если не передали готовый
 * store в `opts`. Один и тот же атлет может дать несколько пунктов; это не
 * дубль, а разные поводы.
 */
import type { AthleteSnapshot } from './coach-athlete-snapshot.engine';
import type { AdherenceResult } from './coach-adherence.engine';
import type { CoachAthlete } from './coach-mode.engine';
import {
  labOrderState,
  listCoachLabOrders,
  readCoachLabOrders,
  type CoachLabOrdersStore,
} from './coach-lab-order.engine';
import { isIsoDate, localIsoDate } from '../../core/local-date';

export type CoachInboxKind = 'week-plan-missed' | 'lab-order-overdue' | 'no-plan' | 'never-checked-in' | 'no-training';

export interface CoachInboxItem {
  /** Уникальный ключ: `athleteId:kind`. Гарантирует отсутствие дублей. */
  key: string;
  athleteId: string;
  athleteName: string;
  kind: CoachInboxKind;
  /** Что случилось — коротко и с цифрами, если они есть. */
  text: string;
}

export interface CoachInboxRow {
  athlete: Pick<CoachAthlete, 'id' | 'name' | 'status'>;
  snapshot?: AthleteSnapshot;
  adherence?: AdherenceResult;
}

export interface CoachInboxOptions {
  /** Сегодняшняя календарная дата `YYYY-MM-DD`; по умолчанию — локальное сегодня. */
  today?: string;
  /** Готовый store назначений анализов; по умолчанию читается из localStorage (read-only). */
  labOrders?: CoachLabOrdersStore;
  /** Язык текстов инбокса (RU по умолчанию). */
  locale?: 'ru' | 'en';
}

/** Порядок в списке: сначала то, что случилось на закончившейся неделе. */
const KIND_ORDER: Record<CoachInboxKind, number> = {
  'week-plan-missed': 0,
  'lab-order-overdue': 1,
  'no-plan': 2,
  'never-checked-in': 3,
  'no-training': 4,
};

function deviceStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** `2026-11-10` → `10.11.2026`; невалидную строку возвращаем как есть. */
const ruDate = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
};

export function buildCoachInbox(rows: readonly CoachInboxRow[], opts: CoachInboxOptions = {}): CoachInboxItem[] {
  const seen = new Set<string>();
  const items: CoachInboxItem[] = [];
  const en = opts.locale === 'en';
  const today = opts.today && isIsoDate(opts.today) ? opts.today : localIsoDate();
  const labOrders = opts.labOrders ?? readCoachLabOrders(deviceStorage());

  const push = (row: CoachInboxRow, kind: CoachInboxKind, text: string) => {
    const key = `${row.athlete.id}:${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ key, athleteId: row.athlete.id, athleteName: row.athlete.name, kind, text });
  };

  for (const row of rows) {
    if (row.athlete.status === 'archived') continue;

    // Прошлая неделя закончилась — это факт, а не оценка.
    if (row.adherence?.previous.state === 'behind') {
      push(
        row,
        'week-plan-missed',
        en
          ? `last week: ${row.adherence.previous.done} of ${row.adherence.previous.planned}`
          : `прошлая неделя: ${row.adherence.previous.done} из ${row.adherence.previous.planned}`,
      );
    }

    // Просроченные назначения анализов: срок прошёл, а результат не отмечен.
    const overdue = listCoachLabOrders(labOrders, row.athlete.id).filter(
      (order) => labOrderState(order, today) === 'overdue',
    );
    if (overdue.length) {
      const first = overdue[0];
      const names = first.markers.map((m) => m.name).join(', ');
      const more = overdue.length > 1 ? (en ? ` and ${overdue.length - 1} more` : ` и ещё ${overdue.length - 1}`) : '';
      const due = first.dueDate ? (en ? ` (due ${ruDate(first.dueDate)})` : ` (срок ${ruDate(first.dueDate)})`) : '';
      push(
        row,
        'lab-order-overdue',
        en ? `lab tests overdue${due}: ${names}${more}` : `анализы просрочены${due}: ${names}${more}`,
      );
    }

    if (row.snapshot && !row.snapshot.hasPlan) {
      push(row, 'no-plan', en ? 'no saved program' : 'нет сохранённой программы');
    }
    // «Нет тренировок» говорим только если данных нет совсем: иначе это уже
    // видно в строке сводки и не повод для отдельного пункта.
    if (row.snapshot && !row.snapshot.hasAnyData) {
      push(row, 'no-training', en ? 'no app data' : 'нет данных в приложении');
    }
    // Атлет уже пользуется приложением (есть данные), но ни разу не проходил
    // чекин — тренеру полезно напомнить про «Сегодня» (без дубля с no-training).
    if (row.snapshot && row.snapshot.hasAnyData && !row.snapshot.lastCheckin) {
      push(row, 'never-checked-in', en ? 'never checked in' : 'ни разу не чекинился');
    }
  }

  return items.sort((a, b) => {
    const byKind = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (byKind !== 0) return byKind;
    return a.athleteName.localeCompare(b.athleteName, 'ru');
  });
}

/** Короткая подпись для заголовка инбокса. */
export function inboxSummary(items: readonly CoachInboxItem[]): string {
  if (!items.length) return 'Всё под контролем — поводов нет.';
  const people = new Set(items.map((i) => i.athleteId)).size;
  return `${people} ${people === 1 ? 'атлет' : people < 5 ? 'атлета' : 'атлетов'}, ${items.length} ${items.length === 1 ? 'повод' : items.length < 5 ? 'повода' : 'поводов'}`;
}
