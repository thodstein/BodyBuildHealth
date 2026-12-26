/**
 * combat-fight-journal.ts — C-P2-6: журнал боёв/соревнований, синхронизация с
 * годовым планом и напоминания (бой/взвешивание/тапер/тестовая неделя).
 *
 * Честные границы:
 *  - журнал хранит только то, что ввёл пользователь (дата/название/результат);
 *    id детерминированный от даты и нормализованного названия (дедуп);
 *  - синхронизация с годом ДОБАВЛЯЕТ бои как соревнования `priority:
 *    'secondary'` (мини-тапер 1 нед, чтобы не назначать всем боям полный
 *    2-нед тапер), не удаляет и не перезаписывает ручные соревнования;
 *  - напоминания — только будущие/сегодняшние даты; если дата тестовой
 *    недели не рассчитана (нет валидного старта) — честный текст без
 *    выдуманной даты. Никаких порогов/медицинских нормативов здесь нет.
 */
import type { CombatFightJournalEntry, CombatPlan } from './combat.types';
import { isAnnualCBShape } from './combat-annual-shape';
import type { AnnualCB, AnnualCBBlock, AnnualCBCompetition } from './combat-annual';
import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';

export const COMBAT_FIGHTS_KEY = 'he_combat_fight_journal_v1';
export const COMBAT_FIGHTS_CAP = 50;

function normFightName(s: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ');
}

function fnv1a(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

/** Детерминированный id записи: дата + хэш нормализованного названия. */
function fightId(date: string, name: string): string {
  return `f_${date}_${fnv1a(normFightName(name))}`;
}

function sanitizeEntry(raw: any, preserveId = true): CombatFightJournalEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const date = typeof raw.date === 'string' ? raw.date.trim() : '';
  if (!isIsoDate(date)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 160) : '';
  if (!name) return null;
  const rawId = preserveId && typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 120) : '';
  const entry: CombatFightJournalEntry = { id: rawId || fightId(date, name), date, name };
  if (typeof raw.discipline === 'string' && raw.discipline.trim()) {
    entry.discipline = raw.discipline.trim().slice(0, 60);
  }
  if (typeof raw.result === 'string' && raw.result.trim()) {
    entry.result = raw.result.trim().slice(0, 120);
  }
  if (raw.weightKg != null) {
    const w = Number(raw.weightKg);
    if (Number.isFinite(w) && w > 0 && w <= 500) entry.weightKg = Math.round(w * 10) / 10;
  }
  if (typeof raw.notes === 'string' && raw.notes.trim()) {
    entry.notes = raw.notes.trim().slice(0, 500);
  }
  return entry;
}

function normalizeList(list: unknown): CombatFightJournalEntry[] {
  if (!Array.isArray(list)) return [];
  const byId = new Map<string, CombatFightJournalEntry>();
  for (const raw of list) {
    const e = sanitizeEntry(raw);
    if (e) byId.set(e.id, e);
  }
  const sorted = [...byId.values()].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });
  return sorted.slice(-COMBAT_FIGHTS_CAP);
}

export function loadCombatFights(): CombatFightJournalEntry[] {
  try {
    const raw = localStorage.getItem(COMBAT_FIGHTS_KEY);
    if (!raw) return [];
    return normalizeList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCombatFights(list: CombatFightJournalEntry[]): boolean {
  const clean = normalizeList(list);
  try {
    localStorage.setItem(COMBAT_FIGHTS_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export const COMBAT_FIGHT_VALIDATION_ERROR = 'проверьте дату (ГГГГ-ММ-ДД) и название';
export const COMBAT_FIGHT_STORAGE_ERROR = 'не удалось сохранить журнал (хранилище недоступно/переполнено)';

export type CombatFightEntryInput = Omit<CombatFightJournalEntry, 'id'> & { id?: string };
export type CombatFightEntryResult = { ok: true; entry: CombatFightJournalEntry } | { ok: false; error: string };

/** Проверка записи журнала без записи в Storage (для честного различения ошибок). */
export function validateCombatFightEntry(entry: CombatFightEntryInput): CombatFightEntryResult {
  const clean = sanitizeEntry(entry, false);
  if (!clean) return { ok: false, error: COMBAT_FIGHT_VALIDATION_ERROR };
  return { ok: true, entry: clean };
}

/**
 * Добавляет запись журнала с различением причины отказа: невалидная дата/имя
 * (validation) vs сбой записи в Storage (переполнение/недоступность).
 */
export function addCombatFightDetailed(entry: CombatFightEntryInput): CombatFightEntryResult {
  const valid = validateCombatFightEntry(entry);
  if (!valid.ok) return valid;
  const clean = valid.entry;
  const rest = loadCombatFights().filter((e) => e.id !== clean.id);
  const next = normalizeList([...rest, clean]);
  try {
    localStorage.setItem(COMBAT_FIGHTS_KEY, JSON.stringify(next));
  } catch {
    return { ok: false, error: COMBAT_FIGHT_STORAGE_ERROR };
  }
  if (!next.some((e) => e.id === clean.id)) return { ok: false, error: COMBAT_FIGHT_STORAGE_ERROR };
  return { ok: true, entry: clean };
}

/**
 * Добавляет запись журнала. Дата обязана быть валидной ISO ГГГГ-ММ-ДД, имя —
 * непустым; id генерируется детерминированно (`f_<date>_<hash(name)>`),
 * повторная запись с тем же id заменяет старую (дедуп), список ограничен 50.
 */
export function addCombatFight(entry: CombatFightEntryInput): CombatFightJournalEntry | null {
  const res = addCombatFightDetailed(entry);
  return res.ok ? res.entry : null;
}

export function removeCombatFight(id: string): boolean {
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key) return false;
  const current = loadCombatFights();
  const next = current.filter((e) => e.id !== key);
  if (next.length === current.length) return false;
  try {
    localStorage.setItem(COMBAT_FIGHTS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

function minimalAnnual(discipline: string, totalWeeks: number, competitions: AnnualCBCompetition[]): AnnualCB {
  const tw = Math.max(1, Math.round(totalWeeks || 52));
  const block: AnnualCBBlock = {
    id: `atr_acc_${discipline}_${tw}`,
    startWeek: 1,
    weeks: tw,
    discipline,
    phase: 'accumulation',
    status: 'planned',
  };
  return {
    id: `ann_cb_fights_${discipline}`,
    totalWeeks: tw,
    discipline,
    blocks: [block],
    competitions,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Слияние журнала боёв с годовым планом. Существующие ручные/чужие
 * соревнования сохраняются; синхронизированные ранее `fight_*`, которых больше
 * нет в текущем журнале, удаляются (reconciliation). Каждый бой журнала
 * добавляется как `fight_<entry.id>` с `priority: 'secondary'`, если такого id
 * или пары (date, name) ещё нет. `annual === null` → минимальный валидный год
 * (52 нед, один блок), чтобы результат проходил `isAnnualCBShape`. Вход не
 * мутируется.
 */
export function syncCombatFightsToAnnual(
  annual: AnnualCB | null,
  fights: CombatFightJournalEntry[],
  fallbackDiscipline?: string | null,
): AnnualCB {
  const validFights = normalizeList(fights);
  const activeFightIds = new Set(validFights.map((f) => `fight_${f.id}`));
  const validAnnual = annual && isAnnualCBShape(annual) ? annual : null;
  const existingRaw = annual && Array.isArray((annual as any).competitions) ? (annual as any).competitions : [];
  const existingComps: AnnualCBCompetition[] = (Array.isArray(existingRaw) ? existingRaw : [])
    .filter(
      (c: any) =>
        c &&
        typeof c === 'object' &&
        typeof c.id === 'string' &&
        typeof c.date === 'string' &&
        typeof c.name === 'string',
    )
    .filter((c: AnnualCBCompetition) => {
      const id = String(c.id);
      return !id.startsWith('fight_') || activeFightIds.has(id);
    })
    .map((c: AnnualCBCompetition) => ({ ...c }));

  let base: AnnualCB;
  if (validAnnual) {
    base = {
      ...validAnnual,
      blocks: (validAnnual.blocks || []).map((b) => ({ ...b })),
      competitions: existingComps,
    };
  } else {
    const discipline =
      (annual && typeof annual.discipline === 'string' && annual.discipline) ||
      validFights[0]?.discipline ||
      (typeof fallbackDiscipline === 'string' && fallbackDiscipline.trim()) ||
      'general';
    const totalRaw = Number(annual?.totalWeeks);
    const totalWeeks = Number.isFinite(totalRaw) && totalRaw >= 1 ? Math.round(totalRaw) : 52;
    base = minimalAnnual(discipline, totalWeeks, existingComps);
  }

  const competitions: AnnualCBCompetition[] = base.competitions.map((c) => ({ ...c }));
  const seenIds = new Set(competitions.map((c) => String(c.id)));
  const seenDateName = new Set(competitions.map((c) => `${c.date}|${c.name}`));
  for (const f of validFights) {
    const id = `fight_${f.id}`;
    const key = `${f.date}|${f.name}`;
    if (seenIds.has(id) || seenDateName.has(key)) continue;
    competitions.push({ id, name: f.name, date: f.date, priority: 'secondary' });
    seenIds.add(id);
    seenDateName.add(key);
  }
  competitions.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });
  return { ...base, competitions };
}

export type CombatReminderKind = 'fight' | 'test' | 'taper' | 'weighin';

export interface CombatReminder {
  id: string;
  /** ISO ГГГГ-ММ-ДД; пустая строка, если дата не рассчитана (нет старта). */
  date: string;
  /** Дней от todayIso до даты; null, если дата не рассчитана. */
  daysLeft: number | null;
  kind: CombatReminderKind;
  text: string;
}

function daysBetween(fromIso: string, toIso: string): number | null {
  if (!isIsoDate(fromIso) || !isIsoDate(toIso)) return null;
  const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return Math.round((utc(toIso) - utc(fromIso)) / 86400000);
}

const REMINDER_KIND_RANK: Record<CombatReminderKind, number> = { fight: 0, weighin: 1, taper: 2, test: 3 };

/**
 * Ближайшие напоминания (только сегодня/будущее): бои журнала, бой плана,
 * окно тапера и взвешивание от даты боя плана, тестовые недели плана.
 * Даты считаются календарно (без Date.now при заданном todayIso). Дата тестовой
 * недели — канон `combat-test-battery.ts`: понедельник недели старта + день
 * сессии (`day`), с переходом на следующую неделю, если день раньше старта.
 * Тестовая неделя без валидного startDate получает date='' / daysLeft=null и
 * честный текст «дата не рассчитана — нет старта».
 */
export function upcomingCombatReminders(
  plan: CombatPlan | null | undefined,
  fights: CombatFightJournalEntry[] | null | undefined,
  todayIso: string = localIsoDate(),
): CombatReminder[] {
  const today = typeof todayIso === 'string' && isIsoDate(todayIso) ? todayIso : localIsoDate();
  const reminders: CombatReminder[] = [];
  const pushDated = (id: string, date: string, kind: CombatReminderKind, text: string) => {
    const daysLeft = daysBetween(today, date);
    if (daysLeft == null || daysLeft < 0) return;
    reminders.push({ id, date, daysLeft, kind, text });
  };

  for (const f of normalizeList(fights)) {
    pushDated(`fight_${f.id}`, f.date, 'fight', `Бой: ${f.name}`);
  }

  const snap: any = plan?.inputSnapshot || {};
  const fightRaw = snap.fightDate;
  const planFightDate = typeof fightRaw === 'string' && isIsoDate(fightRaw) ? fightRaw : null;
  if (planFightDate) {
    pushDated(`plan_fight_${planFightDate}`, planFightDate, 'fight', `Бой по плану: ${planFightDate}`);
    const taperRaw = Number(snap.taperWeeks);
    const taperDefault = plan?.goal === 'camp' ? 2 : 1;
    const taperWeeks = Math.max(
      1,
      Math.min(2, Number.isFinite(taperRaw) && taperRaw > 0 ? Math.round(taperRaw) : taperDefault),
    );
    pushDated(
      `taper_${planFightDate}`,
      shiftIsoDate(planFightDate, -7 * taperWeeks),
      'taper',
      `Тапер ${taperWeeks} нед к бою ${planFightDate}`,
    );
    const sameDay = snap.weightCutProtocol?.weighInType === 'same_day_2h';
    const weighInDate = sameDay ? planFightDate : shiftIsoDate(planFightDate, -1);
    pushDated(
      `weighin_${planFightDate}`,
      weighInDate,
      'weighin',
      sameDay ? 'Взвешивание в день боя' : 'Взвешивание за 24 ч до боя',
    );
  }

  const startRaw = snap.startDate;
  const startDate = typeof startRaw === 'string' && isIsoDate(startRaw) ? startRaw : null;
  const monday = startDate ? mondayOfIso(startDate) : null;
  const weeksData = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  for (let i = 0; i < weeksData.length; i++) {
    const wk = weeksData[i];
    if (!wk) continue;
    const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
    const taggedTest = sessions.find((s) => s?.sessionTag === 'test');
    const isTest = wk.testWeek === true || sessions.some((s) => s?.sessionTag === 'test');
    if (!isTest) continue;
    const weekNo = Number.isFinite(Number(wk.week)) && Number(wk.week) > 0 ? Math.round(Number(wk.week)) : i + 1;
    if (startDate && monday) {
      // Канон battery: тестовая сессия (тег test), иначе последний валидный день
      // недели с флагом testWeek; без сессий — день 1.
      let day = 1;
      if (taggedTest) {
        const d = Math.trunc(Number(taggedTest.day));
        if (d >= 1 && d <= 7) day = d;
      } else if (wk.testWeek === true) {
        let bestDay = 0;
        for (const s of sessions) {
          const d = Math.trunc(Number(s?.day));
          if (d >= 1 && d <= 7 && d > bestDay) bestDay = d;
        }
        if (bestDay) day = bestDay;
      }
      const rawDate = shiftIsoDate(monday, day - 1);
      const firstDate = rawDate < startDate ? shiftIsoDate(rawDate, 7) : rawDate;
      const date = shiftIsoDate(firstDate, (weekNo - 1) * 7);
      pushDated(`test_w${weekNo}`, date, 'test', `Тестовая неделя ${weekNo}`);
    } else {
      reminders.push({
        id: `test_w${weekNo}`,
        date: '',
        daysLeft: null,
        kind: 'test',
        text: `тестовая неделя ${weekNo} (дата не рассчитана — нет старта)`,
      });
    }
  }

  reminders.sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    const ra = REMINDER_KIND_RANK[a.kind] ?? 9;
    const rb = REMINDER_KIND_RANK[b.kind] ?? 9;
    if (ra !== rb) return ra - rb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return reminders;
}
