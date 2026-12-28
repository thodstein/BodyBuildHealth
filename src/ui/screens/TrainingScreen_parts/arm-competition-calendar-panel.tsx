import React, { useMemo, useState } from 'react';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import { saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { armL, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import {
  ARM_CALENDAR_DISCLAIMER,
  ARM_EVENT_KINDS,
  ARM_KNOWN_EVENTS_2026,
  ARM_WAF_2026_RULES_URL,
  ARM_WAF_2026_WORLDS_URL,
  armEventKindLabel,
  buildArmCompetitionCalendar,
  buildArmCompetitionIcs,
  normalizeCompetitionEvents,
  parseArmCompetitionIcs,
  type ArmCalendarEvent,
  type ArmCompetitionCalendarItem,
  type ArmEventKind,
} from '../../../engines/arm/arm-competition-calendar.engine';
import {
  ARM_WEIGHT_CUT_BANNED_PRACTICES,
  ARM_WEIGHT_CUT_DISCLAIMER,
  ARM_WEIGHT_CUT_DISCLAIMER_EN,
  ARM_WEIGHT_CUT_GUARD_SOURCES,
  ARM_WEIGHT_CUT_RED_FLAGS,
  ARM_YOUTH_CUT_POLICY,
  ARM_YOUTH_CUT_POLICY_EN,
  armWeightCutRedFlagAction,
  assessArmWeightCut,
  formatArmWeightCutGuardNote,
  type ArmWeightCutGuardInput,
  type ArmWeightCutGuardSource,
} from '../../../engines/arm/arm-weight-cut-guard.engine';
import { ArmBadge, ArmNotice } from './arm-ui-states';
import { ARM_PHASE_RU, armRu } from './arm-labels-ru';

export const ARM_COMPETITION_EVENTS_KEY = 'he_arm_competition_events_v1';
const MAX_CUSTOM_EVENTS = 60;
const MAX_ICS_BYTES = 200_000;
const KNOWN_IDS = new Set(ARM_KNOWN_EVENTS_2026.map((e) => e.id));

const TZ_OPTIONS: ReadonlyArray<{ tz: string; offset: number; labelRu: string; labelEn: string }> = [
  { tz: 'Asia/Vladivostok', offset: 600, labelRu: 'Владивосток (UTC+10)', labelEn: 'Vladivostok (UTC+10)' },
  { tz: 'Asia/Kolkata', offset: 330, labelRu: 'Нью-Дели (UTC+5:30)', labelEn: 'New Delhi (UTC+5:30)' },
  { tz: 'Europe/Moscow', offset: 180, labelRu: 'Москва (UTC+3)', labelEn: 'Moscow (UTC+3)' },
  { tz: 'UTC', offset: 0, labelRu: 'UTC', labelEn: 'UTC' },
];

/** EN-обёртка для ARM_CALENDAR_DISCLAIMER (движок отдаёт только RU; факты/ссылки/даты те же). */
const ARM_CALENDAR_DISCLAIMER_EN =
  `The calendar is for reference: confirm dates, venue, times and rules with the organizers and official pages. ` +
  `WAF Rules & Regulations (version 2026) PDF: ${ARM_WAF_2026_RULES_URL} (verified 2026-12-26) — the file may be updated. ` +
  `WAF Worlds 2026: 26.10–07.11.2026, New Delhi (${ARM_WAF_2026_WORLDS_URL}). ` +
  `WAF §1.4.7 (Masters/Senior) is disputed and not interpreted unambiguously — check with the organizers. ` +
  `Dates for 2027 and later are not hardcoded: the user or organizer enters them.`;

const CALENDAR_WARNING_EN_BY_RU: Record<string, string> = {
  'Список событий не является массивом — календарь пуст.': 'The events list is not an array — the calendar is empty.',
  'Часть событий отброшена при валидации (некорректные поля/даты, дубли id или лимит 100).':
    'Some events were dropped during validation (invalid fields/dates, duplicate ids or the 100 limit).',
  'WAF §1.4.7 (мульти-зачёт, Masters/Senior): трактовка спорна — не трактуем однозначно; сверьтесь с организаторами и PDF WAF 2026.':
    'WAF §1.4.7 (multiple classifications, Masters/Senior): interpretation is disputed — we do not resolve it; check with the organizers and the WAF 2026 PDF.',
};

/** EN/ES-обёртка для RU-предупреждений движка календаря (неизвестные строки остаются как есть, без выдумок). */
function localizeCalendarWarning(warning: string, locale: ArmLang): string {
  if (locale === 'ru') return warning;
  let enText = warning;
  const exact = CALENDAR_WARNING_EN_BY_RU[warning];
  if (exact) enText = exact;
  else {
    let m = /^«(.+)»: дата без времени и часового пояса \(date-only\) — уточните время и пояс у организаторов\.$/.exec(
      warning,
    );
    if (m)
      enText = `"${m[1]}": date without time or time zone (date-only) — confirm the time and zone with the organizers.`;
    else if (
      (m = /^«(.+)»: не-WAF событие — окно взвешивания не задано, взвешивание уточняйте у организаторов\.$/.exec(
        warning,
      ))
    )
      enText = `"${m[1]}": non-WAF event — no weigh-in window set, confirm the weigh-in with the organizers.`;
    else if (
      (m =
        /^«(.+)»: окно взвешивания WAF не определено \(снапшот правил не WAF 2026\) — уточняйте у организаторов\.$/.exec(
          warning,
        ))
    )
      enText = `"${m[1]}": WAF weigh-in window not determined (rules snapshot is not WAF 2026) — confirm with the organizers.`;
    else if (
      (m = /^«(.+)»: событие уже прошло \(старт ([^)]+)\) — проверьте дату или добавьте следующий старт\.$/.exec(
        warning,
      ))
    )
      enText = `"${m[1]}": the event has already passed (start ${m[2]}) — check the date or add the next meet.`;
  }
  return locale === 'en' ? enText : armPick(locale, warning, enText);
}

const KNOWN_LOCATION_EN: Record<string, string> = { 'Нью-Дели': 'New Delhi' };

/** EN/ES-обёртка для RU-предупреждений импорта ICS (неизвестные строки остаются как есть). */
function localizeIcsWarning(warning: string, locale: ArmLang): string {
  if (locale === 'ru') return warning;
  let enText = warning;
  let m = /^ICS обрезан до лимита (\d+) символов\.$/.exec(warning);
  if (m) enText = `ICS truncated to the ${m[1]} character limit.`;
  else if ((m = /^ICS: учтены первые (\d+) событий \(лимит\)\.$/.exec(warning)))
    enText = `ICS: only the first ${m[1]} events were kept (limit).`;
  else if ((m = /^Пропущено некорректных блоков VEVENT: (\d+)\.$/.exec(warning)))
    enText = `Skipped invalid VEVENT blocks: ${m[1]}.`;
  else if (warning === 'Часть событий ICS отброшена при валидации (некорректные/повторяющиеся id).')
    enText = 'Some ICS events were dropped during validation (invalid/duplicate ids).';
  return locale === 'en' ? enText : armPick(locale, warning, enText);
}

function localizeEventLocation(location: string | undefined, locale: ArmLang): string | undefined {
  if (!location || locale === 'ru') return location;
  const known = KNOWN_LOCATION_EN[location];
  if (locale === 'en') return known ?? location;
  return known ? armPick(locale, location, known) : location;
}

/** EN-текст окна взвешивания WAF из структурных полей движка (RU-строка движка не меняется). */
function weighInRulesText(
  rules: NonNullable<ArmCompetitionCalendarItem['weighInRules']>,
  weighIn: ArmCompetitionCalendarItem['weighIn'],
  locale: ArmLang,
): string {
  if (locale === 'ru' || !weighIn) return rules.windowHoursText;
  const zero = rules.zeroWeightRequired ? 'weigh-in to zero (no clothing allowance)' : 'weigh-in to zero not specified';
  const jump =
    rules.maxWeightClassJump === 1
      ? '+1 weight class up'
      : rules.maxWeightClassJump !== null
        ? `+${rules.maxWeightClassJump} weight classes up`
        : 'class change not specified';
  const enText = `${weighIn.minHoursBefore}–${weighIn.maxHoursBefore} h before start; ${zero}; ${jump}`;
  return locale === 'en' ? enText : armPick(locale, rules.windowHoursText, enText);
}

function sourceLine(source: ArmWeightCutGuardSource, locale: ArmLang): string {
  const label = armPick(locale, source.label, source.labelEn ?? source.label);
  const citation = armPick(locale, source.citation, source.citationEn ?? source.citation);
  const note = armPick(locale, source.note, source.noteEn ?? source.note);
  return `${label}: ${citation} — ${note}`;
}

function readCustomEvents(): ArmCalendarEvent[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ARM_COMPETITION_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return normalizeCompetitionEvents(parsed).filter((e) => !KNOWN_IDS.has(e.id));
  } catch {
    return [];
  }
}

function writeCustomEvents(events: ArmCalendarEvent[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(ARM_COMPETITION_EVENTS_KEY, JSON.stringify(events.slice(0, MAX_CUSTOM_EVENTS)));
    return true;
  } catch {
    return false;
  }
}

function phaseLabel(phase: string, t: (ru: string, en: string) => string): string {
  if (phase === 'past') return t('прошёл', 'past');
  return armL(armRu(ARM_PHASE_RU, phase));
}

function fmtIsoDateTime(iso: string): string {
  return iso.replace('T', ' ').replace(/:00$/, '').slice(0, 16);
}

function readTextFile(file: File, locale: ArmLang = 'ru'): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(armPick(locale, 'не удалось прочитать файл', 'could not read file')));
      reader.readAsText(file);
    } catch (e: any) {
      reject(new Error(String(e?.message || e)));
    }
  });
}

/**
 * Календарь соревнований ARM (P0-1/P1-3): дата-центричные старты WAF/armlifting/локальные,
 * обратный отсчёт/фаза, окно взвешивания 24–30 ч и +1 категория, ICS с TZID/VTODO и импорт,
 * плюс safety-контур весогонки (P0-2): гейт <18, запрет агрессивных методов, красные флаги → врач.
 */
export function ArmCompetitionCalendarPanel(props: { initialFromIso?: string; onToast?: (msg: string) => void }) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const fromIso = props.initialFromIso && isIsoDate(props.initialFromIso) ? props.initialFromIso : undefined;
  const [customEvents, setCustomEvents] = useState<ArmCalendarEvent[]>(() => readCustomEvents());
  const [msg, setMsg] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    kind: 'local' as ArmEventKind,
    startIso: '',
    endIso: '',
    location: '',
    tz: 'Asia/Vladivostok',
    priority: 'B' as 'A' | 'B' | 'C',
  });
  const [cutEventId, setCutEventId] = useState('');
  const [cutManualWeeks, setCutManualWeeks] = useState('8');
  const [cutAge, setCutAge] = useState('');
  const [cutStartKg, setCutStartKg] = useState('');
  const [cutTargetKg, setCutTargetKg] = useState('');
  const [cutSupervised, setCutSupervised] = useState(false);
  const [cutGuardian, setCutGuardian] = useState(false);
  const [cutMethods, setCutMethods] = useState<string[]>([]);
  const [cutFlags, setCutFlags] = useState<string[]>([]);

  const allEvents = useMemo(() => {
    const merged = normalizeCompetitionEvents([...ARM_KNOWN_EVENTS_2026, ...customEvents]);
    return merged;
  }, [customEvents]);

  const model = useMemo(() => buildArmCompetitionCalendar({ events: allEvents, fromIso }), [allEvents, fromIso]);

  const upcoming = useMemo(() => model.events.filter((i) => i.phase !== 'past'), [model]);
  const cutItem: ArmCompetitionCalendarItem | null = useMemo(() => {
    const chosen = model.events.find((i) => i.event.id === cutEventId);
    return chosen || upcoming[0] || model.events[0] || null;
  }, [model, cutEventId, upcoming]);
  const cutWeeks = cutItem
    ? cutItem.weeks > 0
      ? cutItem.weeks
      : Number(cutManualWeeks) > 0
        ? Math.round(Number(cutManualWeeks))
        : null
    : Number(cutManualWeeks) > 0
      ? Math.round(Number(cutManualWeeks))
      : null;

  const guardResult = useMemo(() => {
    const age = Number(cutAge.replace(',', '.'));
    const startKg = Number(cutStartKg.replace(',', '.'));
    const targetKg = Number(cutTargetKg.replace(',', '.'));
    if (!cutAge.trim() && !cutStartKg.trim() && !cutTargetKg.trim()) return null;
    const input: ArmWeightCutGuardInput = {
      ageYears: Number.isFinite(age) && cutAge.trim() ? age : null,
      startWeightKg: Number.isFinite(startKg) && cutStartKg.trim() ? startKg : null,
      targetWeightKg: Number.isFinite(targetKg) && cutTargetKg.trim() ? targetKg : null,
      weeksUntilWeighIn: cutWeeks,
      methods: cutMethods,
      supervisedByDoctor: cutSupervised,
      guardianConsent: cutGuardian,
    };
    return assessArmWeightCut(input);
  }, [cutAge, cutStartKg, cutTargetKg, cutWeeks, cutMethods, cutSupervised, cutGuardian]);
  const redFlagAction = useMemo(() => armWeightCutRedFlagAction(cutFlags), [cutFlags]);

  const guardLabel = guardResult ? armPick(locale, guardResult.label, guardResult.labelEn) : '';
  const guardBlockedReasons = guardResult
    ? armPick(locale, guardResult.blockedReasons, guardResult.blockedReasonsEn)
    : [];
  const guardWarnings = guardResult ? armPick(locale, guardResult.warnings, guardResult.warningsEn) : [];
  const guardNotes = guardResult ? armPick(locale, guardResult.notes, guardResult.notesEn) : [];

  const persist = (next: ArmCalendarEvent[], okText: string): boolean => {
    const custom = next.filter((e) => !KNOWN_IDS.has(e.id));
    if (custom.length > MAX_CUSTOM_EVENTS) {
      setMsg(
        t(
          `Лимит локальных стартов — ${MAX_CUSTOM_EVENTS}: удалите лишние, чтобы добавить новый.`,
          `Local events limit is ${MAX_CUSTOM_EVENTS}: remove some before adding another.`,
        ),
      );
      return false;
    }
    if (!writeCustomEvents(custom)) {
      setMsg(
        t('Не удалось сохранить календарь (Storage недоступен).', 'Could not save the calendar (Storage unavailable).'),
      );
      return false;
    }
    setCustomEvents(custom);
    setMsg(okText);
    props.onToast?.(okText);
    return true;
  };

  const addEvent = () => {
    const name = form.name.trim();
    if (!name) {
      setMsg(t('Укажите название старта.', 'Enter the event name.'));
      return;
    }
    if (customEvents.length >= MAX_CUSTOM_EVENTS) {
      setMsg(
        t(
          `Лимит локальных стартов — ${MAX_CUSTOM_EVENTS}: удалите лишние, чтобы добавить новый.`,
          `Local events limit is ${MAX_CUSTOM_EVENTS}: remove some before adding another.`,
        ),
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startIso)) {
      setMsg(t('Укажите дату старта (YYYY-MM-DD).', 'Enter the start date (YYYY-MM-DD).'));
      return;
    }
    const tzDef = TZ_OPTIONS.find((z) => z.tz === form.tz) || TZ_OPTIONS[0];
    const candidate = {
      id: `custom-${form.startIso}-${Date.now().toString(36)}`,
      name,
      kind: form.kind,
      startIso: form.startIso,
      ...(form.endIso && form.endIso >= form.startIso ? { endIso: form.endIso } : {}),
      ...(form.location.trim() ? { location: form.location.trim() } : {}),
      timezone: tzDef.tz,
      timezoneOffsetMinutes: tzDef.offset,
      priority: form.priority,
      official: false,
    };
    const normalized = normalizeCompetitionEvents([...allEvents, candidate]);
    if (!normalized.some((e) => e.id === candidate.id)) {
      setMsg(
        t('Старт не прошёл валидацию (проверьте даты/название).', 'The event failed validation (check dates/name).'),
      );
      return;
    }
    if (persist(normalized, t(`Старт добавлен: ${name}.`, `Event added: ${name}.`))) {
      setForm((f) => ({ ...f, name: '', startIso: '', endIso: '', location: '' }));
    }
  };

  const updateEvent = (id: string, patch: Partial<ArmCalendarEvent>) => {
    const nextInput = allEvents.map((e) => (e.id === id ? { ...e, ...patch } : e));
    const normalized = normalizeCompetitionEvents(nextInput);
    const updated = normalized.find((e) => e.id === id);
    if (!updated) {
      setMsg(t('Дата не изменена: проверьте формат YYYY-MM-DD.', 'Date not changed: check the YYYY-MM-DD format.'));
      return;
    }
    if (updated.endIso && updated.endIso < updated.startIso) updated.endIso = undefined;
    persist(
      normalized,
      t(
        `Старт «${updated.name}» обновлён — фазы пересчитаны.`,
        `Event "${updated.name}" updated — phases recalculated.`,
      ),
    );
  };

  const removeEvent = (id: string) => {
    const target = allEvents.find((e) => e.id === id);
    if (!target || KNOWN_IDS.has(id)) return;
    persist(
      allEvents.filter((e) => e.id !== id),
      t(`Старт удалён: ${target.name}.`, `Event removed: ${target.name}.`),
    );
  };

  const resetCustom = () => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_COMPETITION_EVENTS_KEY);
    } catch {
      /* noop */
    }
    setCustomEvents([]);
    setMsg(
      t('Локальные старты сброшены (остались справочные WAF 2026).', 'Local events reset (reference WAF 2026 kept).'),
    );
  };

  const exportIcs = async () => {
    try {
      const ics = buildArmCompetitionIcs(allEvents, { nowIso: `${localIsoDate()}T00:00:00Z` });
      const out = await saveTextFileApk('arm-competition-calendar.ics', ics, 'text/calendar;charset=utf-8');
      const outcome = armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'));
      setExportMsg(t(`ICS стартов: ${outcome}.`, `Competition ICS: ${outcome}.`));
    } catch (e: any) {
      setExportMsg(
        t(`Ошибка экспорта ICS: ${String(e?.message || e)}`, `ICS export error: ${String(e?.message || e)}`),
      );
    }
  };

  const importIcs = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_ICS_BYTES) {
      setImportMsg(t('Файл ICS больше 200 КБ — импорт отклонён.', 'ICS file is larger than 200 KB — import rejected.'));
      return;
    }
    try {
      const text = await readTextFile(file, locale);
      const parsed = parseArmCompetitionIcs(text);
      if (!parsed.events.length) {
        const warnText = parsed.warnings.map((w) => localizeIcsWarning(w, locale)).join(' ');
        setImportMsg(
          t(
            `В ICS не найдено событий${parsed.warnings.length ? `: ${warnText}` : ''}.`,
            `No events found in the ICS${parsed.warnings.length ? `: ${warnText}` : ''}.`,
          ),
        );
        return;
      }
      const imported = parsed.events
        .filter((e) => !KNOWN_IDS.has(e.id))
        .map((e) => ({
          ...e,
          id: KNOWN_IDS.has(e.id) ? e.id : e.id.startsWith('ics-') ? e.id : `ics-${e.id}`,
          official: false,
        }));
      const byId = new Map<string, ArmCalendarEvent>();
      for (const e of customEvents) byId.set(e.id, e);
      for (const e of imported) byId.set(e.id, e);
      const merged = normalizeCompetitionEvents([...ARM_KNOWN_EVENTS_2026, ...Array.from(byId.values())]);
      persist(
        merged,
        t(
          `Импортировано стартов из ICS: ${imported.length}, напоминаний о взвешивании: ${parsed.todoCount}.`,
          `Imported events from ICS: ${imported.length}, weigh-in reminders: ${parsed.todoCount}.`,
        ),
      );
      setImportMsg(parsed.warnings.length ? parsed.warnings.map((w) => localizeIcsWarning(w, locale)).join(' ') : null);
    } catch (e: any) {
      setImportMsg(t(`Ошибка импорта ICS: ${String(e?.message || e)}`, `ICS import error: ${String(e?.message || e)}`));
    }
  };

  const toggle = (list: string[], id: string, set: (next: string[]) => void) => {
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  return (
    <div className="av2-stack" data-arm="competition-calendar">
      <div className="av2-card">
        <div className="av2-row av2-row-between">
          <h3 className="av2-card-title" style={{ margin: 0 }}>
            {t('Календарь соревнований', 'Competition calendar')}
          </h3>
          <span className="av2-sub">
            {t('Стартов', 'Events')}: {allEvents.length}
          </span>
        </div>
        <p className="av2-sub">
          {t(
            'Даты стартов — из календаря WAF 2026 и ваших локальных стартов. Фаза/тейпер считаются от даты старта; взвешивание WAF — за 24–30 ч, «в ноль», можно на +1 категорию выше.',
            'Meet dates come from the WAF 2026 calendar and your local meets. Phase/taper are computed from the meet date; WAF weigh-in is 24–30 h before, to zero, with a +1 weight-class move.',
          )}
        </p>
        {model.warnings.length ? (
          <ArmNotice tone="warn">{model.warnings.map((w) => localizeCalendarWarning(w, locale)).join(' · ')}</ArmNotice>
        ) : null}
        <div className="av2-stack" data-arm="calendar-events" style={{ marginTop: 8 }}>
          {model.events.map((item) => {
            const e = item.event;
            const editable = !KNOWN_IDS.has(e.id);
            return (
              <div key={e.id} className="av2-summary-card" data-arm="calendar-event" data-event-id={e.id}>
                <div className="av2-row av2-row-between">
                  <strong>{e.name}</strong>
                  <ArmBadge
                    tone={
                      item.phase === 'past'
                        ? 'muted'
                        : item.phase === 'peak' || item.phase === 'taper'
                          ? 'warn'
                          : 'info'
                    }
                  >
                    {phaseLabel(item.phase, t)}
                  </ArmBadge>
                </div>
                <div className="av2-hint">
                  {armPick(locale, armEventKindLabel(e.kind, 'ru'), armEventKindLabel(e.kind, 'en'))} · {e.startIso}
                  {e.endIso ? `–${e.endIso}` : ''}
                  {e.location ? ` · ${localizeEventLocation(e.location, locale)}` : ''}
                  {e.timezone ? ` · ${e.timezone}` : ''}
                  {e.official ? ` · ${t('официальный', 'official')}` : ''}
                </div>
                <div className="av2-hint" data-arm="calendar-countdown">
                  {item.phase === 'past'
                    ? t(`Прошёл ${Math.abs(item.days)} дн. назад`, `${Math.abs(item.days)} days ago`)
                    : t(
                        `До старта ${item.days} дн. (${item.weeks} нед) · фаза: ${phaseLabel(item.phase, t)}`,
                        `${item.days} days (${item.weeks} weeks) to go · phase: ${phaseLabel(item.phase, t)}`,
                      )}
                </div>
                {item.weighIn ? (
                  <div className="av2-hint" data-arm="calendar-weighin">
                    {t(
                      `Взвешивание: ${fmtIsoDateTime(item.weighIn.earliestIso)} … ${fmtIsoDateTime(item.weighIn.latestIso)} (${item.weighIn.minHoursBefore}–${item.weighIn.maxHoursBefore} ч до старта)`,
                      `Weigh-in: ${fmtIsoDateTime(item.weighIn.earliestIso)} … ${fmtIsoDateTime(item.weighIn.latestIso)} (${item.weighIn.minHoursBefore}–${item.weighIn.maxHoursBefore} h before start)`,
                    )}
                  </div>
                ) : (
                  <div className="av2-hint" data-arm="calendar-weighin">
                    {t(
                      'Окно взвешивания уточняйте у организаторов старта.',
                      'Confirm the weigh-in window with the event organizers.',
                    )}
                  </div>
                )}
                {item.weighInRules ? (
                  <div className="av2-hint" data-arm="calendar-waf-rules">
                    WAF 2026: {weighInRulesText(item.weighInRules, item.weighIn, locale)}
                  </div>
                ) : null}
                {e.sourceUrl ? (
                  <div className="av2-hint">
                    <a href={e.sourceUrl} target="_blank" rel="noreferrer noopener">
                      {t('источник события', 'event source')}
                    </a>
                  </div>
                ) : null}
                {editable ? (
                  <div className="av2-row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 8 }}>
                    <label className="av2-field" style={{ minWidth: 150 }}>
                      <span className="av2-label">{t('Дата старта', 'Start date')}</span>
                      <input
                        className="av2-input"
                        type="date"
                        value={e.startIso}
                        aria-label={t(`Дата старта: ${e.name}`, `Start date: ${e.name}`)}
                        onChange={(ev) => updateEvent(e.id, { startIso: ev.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      className="av2-btn av2-btn-ghost"
                      aria-label={t(`Удалить старт: ${e.name}`, `Remove event: ${e.name}`)}
                      onClick={() => removeEvent(e.id)}
                    >
                      {t('Удалить', 'Remove')}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="av2-row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="av2-btn" onClick={() => void exportIcs()}>
            {t('Экспорт ICS (TZID/VTODO)', 'Export ICS (TZID/VTODO)')}
          </button>
          <label className="av2-field" style={{ minWidth: 220 }}>
            <span className="av2-label">{t('Импорт ICS стартов', 'Import events ICS')}</span>
            <input
              type="file"
              accept=".ics,text/calendar"
              className="av2-input"
              style={{ minHeight: 44 }}
              aria-label={t('Импорт ICS стартов', 'Import events ICS')}
              onChange={(ev) => {
                const f = ev.target.files?.[0];
                void importIcs(f);
                ev.target.value = '';
              }}
            />
          </label>
          {customEvents.length ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={resetCustom}>
              {t('Сбросить локальные старты', 'Reset local events')}
            </button>
          ) : null}
        </div>
        {exportMsg ? <ArmNotice tone="ok">{exportMsg}</ArmNotice> : null}
        {importMsg ? <ArmNotice tone="warn">{importMsg}</ArmNotice> : null}
        {msg ? <ArmNotice>{msg}</ArmNotice> : null}
      </div>

      <div className="av2-card" data-arm="calendar-add-form">
        <h3 className="av2-card-title">{t('Добавить свой старт', 'Add your own meet')}</h3>
        <div className="av2-grid2">
          <label className="av2-field">
            <span className="av2-label">{t('Название старта', 'Event name')}</span>
            <input
              className="av2-input"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              aria-label={t('Название старта', 'Event name')}
              placeholder={t('Кубок города / локальный старт', 'City cup / local meet')}
            />
          </label>
          <div className="av2-field">
            <span className="av2-label">{t('Тип старта', 'Event type')}</span>
            <div
              className="av2-row"
              role="group"
              aria-label={t('Тип старта', 'Event type')}
              style={{ flexWrap: 'wrap', gap: 6 }}
            >
              {ARM_EVENT_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className="av2-chip"
                  aria-pressed={form.kind === k}
                  onClick={() => setForm((f) => ({ ...f, kind: k }))}
                >
                  {armPick(locale, armEventKindLabel(k, 'ru'), armEventKindLabel(k, 'en'))}
                </button>
              ))}
            </div>
          </div>
          <label className="av2-field">
            <span className="av2-label">{t('Дата старта', 'Start date')}</span>
            <input
              className="av2-input"
              type="date"
              value={form.startIso}
              onChange={(e) => setForm((f) => ({ ...f, startIso: e.target.value }))}
              aria-label={t('Дата старта нового события', 'New event start date')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Дата окончания (опц.)', 'End date (optional)')}</span>
            <input
              className="av2-input"
              type="date"
              value={form.endIso}
              onChange={(e) => setForm((f) => ({ ...f, endIso: e.target.value }))}
              aria-label={t('Дата окончания события', 'Event end date')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Город / место', 'City / venue')}</span>
            <input
              className="av2-input"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              aria-label={t('Город или место старта', 'Event city or venue')}
            />
          </label>
          <div className="av2-field">
            <span className="av2-label">{t('Часовой пояс', 'Time zone')}</span>
            <div
              className="av2-row"
              role="group"
              aria-label={t('Часовой пояс старта', 'Event time zone')}
              style={{ flexWrap: 'wrap', gap: 6 }}
            >
              {TZ_OPTIONS.map((z) => (
                <button
                  key={z.tz}
                  type="button"
                  className="av2-chip"
                  aria-pressed={form.tz === z.tz}
                  onClick={() => setForm((f) => ({ ...f, tz: z.tz }))}
                >
                  {armPick(locale, z.labelRu, z.labelEn)}
                </button>
              ))}
            </div>
          </div>
          <div className="av2-field">
            <span className="av2-label">{t('Приоритет', 'Priority')}</span>
            <div
              className="av2-row"
              role="group"
              aria-label={t('Приоритет старта', 'Event priority')}
              style={{ flexWrap: 'wrap', gap: 6 }}
            >
              {(['A', 'B', 'C'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className="av2-chip"
                  aria-pressed={form.priority === p}
                  onClick={() => setForm((f) => ({ ...f, priority: p }))}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button type="button" className="av2-btn av2-btn-primary" onClick={addEvent}>
            {t('Добавить старт', 'Add event')}
          </button>
        </div>
      </div>

      <div className="av2-card" data-arm="weight-cut-guard">
        <h3 className="av2-card-title">
          {t('Весогонка и безопасность (WAF 2026)', 'Weight cut and safety (WAF 2026)')}
        </h3>
        <p className="av2-sub">
          {t(
            'Гейт безопасности: до 18 лет — только под наблюдением врача/тренера и с согласия родителей; агрессивная сгонка и дегидратация запрещены. Это не медицинская рекомендация.',
            'Safety gate: under 18 — only under doctor/coach supervision and with parental consent; aggressive cutting and dehydration are prohibited. Not medical advice.',
          )}
        </p>
        <div className="av2-field">
          <span className="av2-label">{t('Старт для расчёта недель', 'Meet used for the week count')}</span>
          <div
            className="av2-row"
            role="group"
            aria-label={t('Старт для расчёта сгонки', 'Meet for the cut calculation')}
            style={{ flexWrap: 'wrap', gap: 6 }}
          >
            {model.events.map((i) => (
              <button
                key={i.event.id}
                type="button"
                className="av2-chip"
                aria-pressed={cutItem?.event.id === i.event.id}
                onClick={() => setCutEventId(i.event.id)}
              >
                {i.event.name} · {i.event.startIso} ·{' '}
                {i.phase === 'past' ? t('прошёл', 'past') : `${i.weeks} ${t('нед', 'wk')}`}
              </button>
            ))}
          </div>
        </div>
        <div className="av2-grid2" style={{ marginTop: 8 }}>
          <label className="av2-field">
            <span className="av2-label">{t('Возраст, лет', 'Age, years')}</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={cutAge}
              onChange={(e) => setCutAge(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
              aria-label={t('Возраст для гейта весогонки', 'Age for the weight-cut gate')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Текущий вес, кг', 'Current weight, kg')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={cutStartKg}
              onChange={(e) => setCutStartKg(e.target.value)}
              aria-label={t('Текущий вес для расчёта сгонки', 'Current weight for the cut calculation')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Целевой вес, кг', 'Target weight, kg')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={cutTargetKg}
              onChange={(e) => setCutTargetKg(e.target.value)}
              aria-label={t('Целевой вес для расчёта сгонки', 'Target weight for the cut calculation')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">
              {cutItem && cutItem.weeks > 0
                ? t('Недель до взвешивания (из даты старта)', 'Weeks until weigh-in (from meet date)')
                : t('Недель до взвешивания (вручную)', 'Weeks until weigh-in (manual)')}
            </span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={cutItem && cutItem.weeks > 0 ? String(cutItem.weeks) : cutManualWeeks}
              readOnly={!!(cutItem && cutItem.weeks > 0)}
              onChange={(e) => setCutManualWeeks(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
              aria-label={t('Недель до взвешивания', 'Weeks until weigh-in')}
            />
          </label>
        </div>
        <div className="av2-row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          <button
            type="button"
            className="av2-chip"
            aria-pressed={cutSupervised}
            onClick={() => setCutSupervised((v) => !v)}
          >
            {t('Наблюдение врача/тренера', 'Doctor/coach supervision')}
          </button>
          <button
            type="button"
            className="av2-chip"
            aria-pressed={cutGuardian}
            onClick={() => setCutGuardian((v) => !v)}
          >
            {t('Согласие родителей (для <18)', 'Parental consent (under 18)')}
          </button>
        </div>
        <div className="av2-hint" style={{ marginTop: 8 }}>
          {t(
            'Запрещённые методы (отметьте, если планируются — гейт заблокирует):',
            'Prohibited methods (select any planned — the gate blocks them):',
          )}
        </div>
        <div className="av2-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {ARM_WEIGHT_CUT_BANNED_PRACTICES.map((m) => (
            <button
              key={m.id}
              type="button"
              className="av2-chip"
              aria-pressed={cutMethods.includes(m.id)}
              onClick={() => toggle(cutMethods, m.id, setCutMethods)}
            >
              {armPick(locale, m.labelRu, m.labelEn)}
            </button>
          ))}
        </div>
        {guardResult ? (
          <div style={{ marginTop: 8 }} data-arm="weight-cut-result" data-status={guardResult.status}>
            <ArmNotice tone={guardResult.allowed ? (guardResult.status === 'ok' ? 'ok' : 'warn') : 'danger'}>
              <strong>{guardLabel}</strong>
              {guardResult.weeklyRatePct != null ? (
                <span>
                  {' '}
                  · {t('темп', 'rate')} {guardResult.weeklyRatePct}%/{t('нед', 'wk')} ({t('гейт', 'gate')}{' '}
                  {guardResult.rateThresholdPct}%)
                </span>
              ) : null}
            </ArmNotice>
            <div data-arm="weight-cut-note" className="av2-hint">
              {armPick(
                locale,
                formatArmWeightCutGuardNote(guardResult, 'ru'),
                formatArmWeightCutGuardNote(guardResult, 'en'),
              )}
            </div>
            {guardBlockedReasons.map((r, i) => (
              <div key={`b-${i}`} className="av2-hint" style={{ color: 'var(--av2-danger)' }}>
                ⛔ {r}
              </div>
            ))}
            {guardWarnings.map((r, i) => (
              <div key={`w-${i}`} className="av2-hint">
                ⚠️ {r}
              </div>
            ))}
            {guardNotes.map((r, i) => (
              <div key={`n-${i}`} className="av2-hint">
                {r}
              </div>
            ))}
          </div>
        ) : (
          <p className="av2-hint">
            {t(
              'Укажите возраст и вес, чтобы применить возрастной гейт и проверку темпа.',
              'Enter age and weights to apply the age gate and rate check.',
            )}
          </p>
        )}
        <div className="av2-hint" style={{ marginTop: 8 }}>
          {armPick(locale, ARM_YOUTH_CUT_POLICY, ARM_YOUTH_CUT_POLICY_EN)}
        </div>
        <div className="av2-row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {ARM_WEIGHT_CUT_RED_FLAGS.map((f) => (
            <button
              key={f.id}
              type="button"
              className="av2-chip"
              aria-pressed={cutFlags.includes(f.id)}
              onClick={() => toggle(cutFlags, f.id, setCutFlags)}
            >
              {armPick(locale, f.labelRu, f.labelEn)}
            </button>
          ))}
        </div>
        {redFlagAction.stop ? (
          <ArmNotice tone="danger">⛔ {armPick(locale, redFlagAction.referral, redFlagAction.referralEn)}</ArmNotice>
        ) : null}
        <p className="av2-hint">{armPick(locale, ARM_WEIGHT_CUT_DISCLAIMER, ARM_WEIGHT_CUT_DISCLAIMER_EN)}</p>
        <details className="av2-hint">
          <summary>
            {t('Источники и дисклеймер календаря', 'Calendar sources and disclaimer')} (
            {ARM_WEIGHT_CUT_GUARD_SOURCES.length})
          </summary>
          <p>{armPick(locale, ARM_CALENDAR_DISCLAIMER, ARM_CALENDAR_DISCLAIMER_EN)}</p>
          <p>
            WAF 2026 Rules:{' '}
            <a href={ARM_WAF_2026_RULES_URL} target="_blank" rel="noreferrer noopener">
              {t('PDF (проверено 26.12.2026)', 'PDF (verified 26.12.2026)')}
            </a>
          </p>
          <ul>
            {ARM_WEIGHT_CUT_GUARD_SOURCES.map((s) => (
              <li key={s.id}>{sourceLine(s, locale)}</li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}
