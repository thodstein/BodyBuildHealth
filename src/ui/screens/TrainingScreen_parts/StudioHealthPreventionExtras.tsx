/**
 * StudioHealthPreventionExtras.tsx — блоки раздела «Профилактика» студии
 * «Здоровье» (HS-волна 23):
 *  • Pr3 «Скрининг натурала» — исследования 1-го этапа диспансеризации по
 *    возрасту и полу (приказ Минздрава России № 404н, Приложение № 1);
 *  • Pr5/X1 «Напоминания» — локальные уведомления о просроченных/сегодняшних
 *    пунктах профилактики и пересдаче панели (за 3 дня и в срок); статус
 *    разрешения честный (web/без разрешения — не «поставлено»);
 *  • Pr6 «Что если» — слайдеры меняют только входы существующих уравнений
 *    PREVENT/SCORE2; таблица «до → после» (Δ п.п.) и дисклеймер «модель, не прогноз».
 *
 * Только представление: расчёты — в `prevention-screening`, `health-reminders`,
 * `health-risk-whatif`. Классы `.health-screening*`, `.health-reminders*`,
 * `.health-whatif*`; без нативных селектов и чекбоксов, без сырого инлайна.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { EmptyState, LedgerTable, Note, StatusTag, Worksheet, type LedgerColumn } from './StudioKit';
import { useHealthT } from './health-studio-i18n';
import './StudioHealthPreventionExtras.css';
import {
  SCREENING_DISCLAIMER,
  buildNaturalScreening,
  describeScreeningNextAge,
  screeningSexLabel,
  type ScreeningRule,
  type ScreeningUpcoming,
} from '../../../engines/studios/prevention-screening';
import { ruForm } from '../../../engines/ru-plural';
import {
  buildHealthReminderItems,
  cancelHealthReminders,
  getHealthReminderStatus,
  loadHealthReminderPrefs,
  planHealthReminders,
  setHealthRemindersEnabled,
  syncHealthReminders,
  type HealthReminderItem,
  type HealthReminderPrefs,
  type HealthReminderStatus,
} from '../../../engines/studios/health-reminders';
import {
  DEFAULT_QUIET_END,
  DEFAULT_QUIET_START,
  loadFeatureNotifyPrefs,
  type NotifyPermission,
} from '../../../core/notifications';
import { localIsoDate } from '../../../core/local-date';
import type { PreventionItem } from '../../../engines/studios/prevention-due.engine';
import { getAvgBp } from '../../../core/bp-hr-data';
import { getProfile } from '../../../core/profile-manager';
import {
  RISK_WHATIF_DISCLAIMER,
  buildRiskWhatIfBaseline,
  computeRiskWhatIf,
  formatDeltaPp,
  readRiskWhatIfPrefs,
  type RiskWhatIfBaseline,
  type RiskWhatIfLabLike,
  type RiskWhatIfModelResult,
  type RiskWhatIfProfileLike,
  type RiskWhatIfTweaks,
} from '../../../engines/studios/health-risk-whatif';
import type { LabPoint } from '../../../core/types';

type NoteTone = 'neutral' | 'warn' | 'danger' | 'signal';

function fmtDate(iso: string | undefined | null): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

function fmtPct(v: number): string {
  return `${v.toFixed(1).replace('.', ',')}%`;
}

function useStorageTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const onStorage = () => setTick((t) => t + 1);
    try {
      window.addEventListener('storage', onStorage);
    } catch {
      /* нет window — обновление по storage недоступно */
    }
    return () => {
      try {
        window.removeEventListener('storage', onStorage);
      } catch {
        /* ignore */
      }
    };
  }, []);
  return tick;
}

/* ── Pr3: Скрининг натурала ─────────────────────────────────────────────── */

export interface NaturalScreeningProfileLike {
  age?: number | null;
  sex?: string | null;
  gender?: string | null;
  birthDate?: string | null;
  birthYear?: number | string | null;
  settings?: {
    personal?: {
      age?: number | null;
      sex?: string | null;
      gender?: string | null;
      birthDate?: string | null;
      birthYear?: number | string | null;
    } | null;
    dateOfBirth?: string | null;
    birthDate?: string | null;
    birthYear?: number | string | null;
    age?: number | null;
    sex?: string | null;
    gender?: string | null;
  } | null;
}

export interface NaturalScreeningWorksheetProps {
  profile?: NaturalScreeningProfileLike | null;
  sex?: 'male' | 'female';
  age?: number;
  /** Переопределение реестра правил (для тестов/встраивания); пусто → реестр по умолчанию. */
  rules?: readonly ScreeningRule[] | null;
}

const AGE_YEAR_FORMS = ['год', 'года', 'лет'] as const;
const UPCOMING_AGE_LIMIT = 5;

interface ScreeningUpcomingGroup {
  age: number;
  titles: string[];
}

function parseBirthDateParts(raw: unknown): { year: number; month: number; day: number } | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  // Отсекаем несуществующие даты (например, 31 февраля).
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function ageFromBirthDate(raw: unknown, now: Date): number | undefined {
  const birth = parseBirthDateParts(raw);
  if (!birth) return undefined;
  let age = now.getFullYear() - birth.year;
  const currentMonth = now.getMonth() + 1;
  if (currentMonth < birth.month || (currentMonth === birth.month && now.getDate() < birth.day)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : undefined;
}

function ageFromBirthYear(raw: unknown, now: Date): number | undefined {
  const year = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  if (!Number.isInteger(year) || year < 1900 || year > now.getFullYear()) return undefined;
  const age = now.getFullYear() - year;
  return age >= 0 && age <= 130 ? age : undefined;
}

function ageFromRawNumber(raw: unknown): number | undefined {
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  if (!Number.isFinite(value) || value <= 0 || value > 130) return undefined;
  return Math.trunc(value);
}

function normalizeSex(raw: unknown): 'male' | 'female' | undefined {
  if (raw === 'female') return 'female';
  if (raw === 'male') return 'male';
  return undefined;
}

function resolveProfileSexAge(
  profile: NaturalScreeningProfileLike | null | undefined,
  now: Date,
): { sex?: 'male' | 'female'; age?: number } {
  let data: NaturalScreeningProfileLike | null | undefined = profile;
  if (profile === undefined) {
    try {
      data = getProfile() as unknown as NaturalScreeningProfileLike;
    } catch {
      data = undefined;
    }
  }
  const settings = data?.settings;
  const personal = settings?.personal;
  const sex =
    normalizeSex(personal?.sex) ??
    normalizeSex(personal?.gender) ??
    normalizeSex(settings?.sex) ??
    normalizeSex(settings?.gender) ??
    normalizeSex(data?.sex) ??
    normalizeSex(data?.gender);
  const birthDateAge =
    ageFromBirthDate(personal?.birthDate, now) ??
    ageFromBirthDate(settings?.birthDate, now) ??
    ageFromBirthDate(settings?.dateOfBirth, now) ??
    ageFromBirthDate(data?.birthDate, now);
  const birthYearAge =
    ageFromBirthYear(personal?.birthYear, now) ??
    ageFromBirthYear(settings?.birthYear, now) ??
    ageFromBirthYear(data?.birthYear, now);
  const age =
    birthDateAge ??
    birthYearAge ??
    ageFromRawNumber(personal?.age) ??
    ageFromRawNumber(settings?.age) ??
    ageFromRawNumber(data?.age);
  return { sex, age };
}

function groupScreeningUpcoming(upcoming: ScreeningUpcoming[]): ScreeningUpcomingGroup[] {
  const byAge = new Map<number, string[]>();
  for (const item of upcoming) {
    const titles = byAge.get(item.nextAge);
    if (titles) {
      if (!titles.includes(item.title)) titles.push(item.title);
    } else {
      byAge.set(item.nextAge, [item.title]);
    }
  }
  return Array.from(byAge.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([age, titles]) => ({ age, titles }));
}

export const NaturalScreeningWorksheet: React.FC<NaturalScreeningWorksheetProps> = ({
  profile,
  sex: sexProp,
  age: ageProp,
  rules,
}) => {
  const { t } = useHealthT();
  const resolved = useMemo(() => resolveProfileSexAge(profile, new Date()), [profile]);
  const sexValue = sexProp ?? resolved.sex;
  const ageValue = ageProp ?? resolved.age;
  const result = useMemo(
    () =>
      buildNaturalScreening({
        sex: sexValue === 'male' || sexValue === 'female' ? sexValue : null,
        age: typeof ageValue === 'number' ? ageValue : null,
        rules,
      }),
    [sexValue, ageValue, rules],
  );
  const upcomingGroups = useMemo(() => groupScreeningUpcoming(result.upcoming), [result.upcoming]);
  const shownGroups = upcomingGroups.slice(0, UPCOMING_AGE_LIMIT);
  const readyAge =
    typeof ageValue === 'number' && Number.isInteger(ageValue) && ageValue >= 18 && ageValue <= 99 ? ageValue : null;
  const readySex = sexValue === 'male' || sexValue === 'female' ? sexValue : null;
  const ready = result.status === 'ready' && readyAge != null && readySex != null;
  const summaryLine =
    result.status === 'ready' && readyAge != null && readySex != null
      ? t(
          `Возраст: ${readyAge} ${ruForm(readyAge, AGE_YEAR_FORMS)} · пол: ${screeningSexLabel(readySex)} · исследований сейчас: ${result.matched.length}`,
          `Age: ${readyAge} ${readyAge === 1 ? 'year' : 'years'} · sex: ${screeningSexLabel(readySex)} · current screenings: ${result.matched.length}`,
        )
      : '';

  return (
    <Worksheet
      label={t('Скрининг натурала', 'Natural athlete screening')}
      desc={t(
        'Исследования 1-го этапа диспансеризации по возрасту и полу — по приказу Минздрава России № 404н (ред. 15.06.2026), Приложение № 1',
        'Stage 1 dispensary screening tests by age and sex — per Russian Ministry of Health Order No. 404n (rev. 15.06.2026), Annex No. 1',
      )}
    >
      <div className="health-screening">
        {result.status === 'no_source' ? (
          <>
            <Note tone="neutral">{result.reason}</Note>
            <p className="health-screening-explain">
              {t(
                'Правила скрининга публикуются только с проверенным источником: без источника рекомендации не формируются.',
                'Screening rules are published only with a verified source: no recommendations are generated without a source.',
              )}
            </p>
          </>
        ) : null}

        {result.status === 'need_profile' ? <Note tone="neutral">{result.reason}</Note> : null}

        {ready ? (
          <>
            <p className="health-screening-summary">{summaryLine}</p>

            {result.matched.length > 0 ? (
              <ul
                className="health-screening-list"
                aria-label={t('Исследования 1-го этапа диспансеризации', 'Stage 1 dispensary screening tests')}
              >
                {result.matched.map((rule) => (
                  <li key={rule.id} className="health-screening-item" data-rule={rule.id}>
                    <div className="health-screening-item-head">
                      <span className="health-screening-title">{rule.title}</span>
                      <StatusTag tone="signal">{t('сейчас', 'now')}</StatusTag>
                    </div>
                    <span className="health-screening-hint">{rule.hint}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="health-screening-none">
                {t(
                  'Для вашего возраста и пола исследований в перечне нет.',
                  'No tests in the list for your age and sex.',
                )}
              </p>
            )}

            {upcomingGroups.length > 0 ? (
              <div className="health-screening-upcoming">
                <p className="health-screening-upcoming-title">{t('Далее по возрасту', 'Next by age')}</p>
                <ul
                  className="health-screening-upcoming-list"
                  aria-label={t('Следующие исследования по возрасту', 'Upcoming screening tests by age')}
                >
                  {shownGroups.map((group) => (
                    <li key={group.age} className="health-screening-upcoming-item">
                      <span className="health-screening-upcoming-age">{describeScreeningNextAge(group.age)}</span>
                      <span className="health-screening-upcoming-rules">{group.titles.join('; ')}</span>
                    </li>
                  ))}
                </ul>
                {upcomingGroups.length > UPCOMING_AGE_LIMIT ? (
                  <p className="health-screening-upcoming-more">
                    {t(
                      `Показаны ${UPCOMING_AGE_LIMIT} ближайших возрастов из ${upcomingGroups.length}.`,
                      `Showing the ${UPCOMING_AGE_LIMIT} nearest ages of ${upcomingGroups.length}.`,
                    )}
                  </p>
                ) : null}
              </div>
            ) : null}

            <Note tone="neutral" source={result.source.doc}>
              {SCREENING_DISCLAIMER}
            </Note>
            <p className="health-screening-source">
              {result.source.url} · {t('сверено', 'checked')} {fmtDate(result.source.checkedAt)}
            </p>
          </>
        ) : null}
      </div>
    </Worksheet>
  );
};

/* ── Pr5/X1: Напоминания ────────────────────────────────────────────────── */

export interface HealthRemindersWorksheetProps {
  labs?: LabPoint[] | null;
  phase?: string;
  /** Готовый план профилактики (для тестов/встраивания); нет — из labs/phase. */
  prevention?: PreventionItem[] | null;
  now?: Date;
}

const PERMISSION_LABEL: Record<NotifyPermission, string> = {
  granted: 'Разрешены',
  denied: 'Запрещены в системе',
  prompt: 'Спросим при планировании',
  unsupported: 'Недоступны на платформе (web)',
};

const PERMISSION_LABEL_EN: Record<NotifyPermission, string> = {
  granted: 'Allowed',
  denied: 'Blocked in system',
  prompt: 'Will ask when scheduling',
  unsupported: 'Unavailable on platform (web)',
};

function permissionTone(permission: NotifyPermission): 'ok' | 'warn' | 'danger' | 'neutral' {
  if (permission === 'granted') return 'ok';
  if (permission === 'denied') return 'danger';
  if (permission === 'prompt') return 'warn';
  return 'neutral';
}

function reminderDisplay(
  item: HealthReminderItem,
  today: string,
  t: (ru: string, en: string) => string,
): { label: string; tone: 'danger' | 'warn' | 'signal' | 'neutral' } {
  if (item.dueDate < today) return { label: t('Просрочено', 'Overdue'), tone: 'danger' };
  if (item.dueDate === today) return { label: t('Сегодня', 'Today'), tone: 'warn' };
  return { label: fmtDate(item.dueDate), tone: item.tone };
}

export const HealthRemindersWorksheet: React.FC<HealthRemindersWorksheetProps> = ({ labs, phase, prevention, now }) => {
  const { t } = useHealthT();
  const nowDate = useMemo(() => (now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date()), [now]);
  const tick = useStorageTick();
  const [prefs, setPrefs] = useState<HealthReminderPrefs>(() => loadHealthReminderPrefs());
  const [status, setStatus] = useState<HealthReminderStatus | null>(null);
  const [message, setMessage] = useState<{ tone: NoteTone; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const quiet = useMemo(() => {
    try {
      const p = loadFeatureNotifyPrefs();
      return {
        quietEnabled: p.quietEnabled === true,
        quietStart: p.quietStart ?? DEFAULT_QUIET_START,
        quietEnd: p.quietEnd ?? DEFAULT_QUIET_END,
      };
    } catch {
      return { quietEnabled: false, quietStart: DEFAULT_QUIET_START, quietEnd: DEFAULT_QUIET_END };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const items = useMemo(
    () =>
      buildHealthReminderItems({ labs: labs ?? [], phase: phase ?? '', prevention: prevention ?? undefined }, nowDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [labs, phase, prevention, nowDate, tick],
  );

  const plan = useMemo(
    () =>
      planHealthReminders(
        items,
        {
          enabled: prefs.enabled,
          quietEnabled: quiet.quietEnabled,
          quietStart: quiet.quietStart,
          quietEnd: quiet.quietEnd,
        },
        nowDate,
      ),
    [items, prefs.enabled, quiet, nowDate],
  );

  const today = localIsoDate(nowDate);

  useEffect(() => {
    let alive = true;
    void getHealthReminderStatus()
      .then((st) => {
        if (alive) setStatus(st);
      })
      .catch(() => {
        if (alive) {
          setStatus({ permission: 'unsupported', masterEnabled: false, enabled: loadHealthReminderPrefs().enabled });
        }
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  const onToggle = (): void => {
    if (busy) return;
    const next = !prefs.enabled;
    if (!setHealthRemindersEnabled(next)) {
      setMessage({
        tone: 'danger',
        text: t(
          'Не удалось сохранить настройку напоминаний — проверьте память устройства или приватный режим',
          'Could not save reminder setting — check device storage or private mode',
        ),
      });
      return;
    }
    setPrefs({ version: 1, enabled: next });
    setStatus((prev) => (prev ? { ...prev, enabled: next } : prev));
    if (!next) {
      setBusy(true);
      void cancelHealthReminders()
        .then((res) => {
          setMessage({
            tone: 'neutral',
            text:
              res.cancelled > 0
                ? t(`Напоминания выключены · снято: ${res.cancelled}`, `Reminders off · cancelled: ${res.cancelled}`)
                : t('Напоминания выключены', 'Reminders off'),
          });
        })
        .catch(() => {
          setMessage({
            tone: 'warn',
            text: t(
              'Напоминания выключены, но снять ранее поставленные уведомления не удалось',
              'Reminders off, but previously scheduled notifications could not be cancelled',
            ),
          });
        })
        .finally(() => setBusy(false));
    } else {
      setMessage({
        tone: 'neutral',
        text: t(
          'Напоминания включены — нажмите «Запланировать», чтобы поставить уведомления.',
          'Reminders on — tap “Schedule” to set notifications.',
        ),
      });
    }
  };

  const onSchedule = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await syncHealthReminders(items, prefs, { now: nowDate, quietPrefs: quiet });
      let st: HealthReminderStatus;
      try {
        st = await getHealthReminderStatus();
      } catch {
        st = { permission: 'unsupported', masterEnabled: false, enabled: prefs.enabled };
      }
      setStatus(st);
      if (!prefs.enabled) {
        setMessage({
          tone: 'neutral',
          text: t(
            'Напоминания выключены — поставленные ранее сняты',
            'Reminders off — previously scheduled ones cancelled',
          ),
        });
      } else if (!st.masterEnabled) {
        setMessage({
          tone: 'warn',
          text: t(
            `Мастер уведомлений выключен в профиле — напоминания не поставлены. Пунктов в плане: ${res.planned}`,
            `Notification master is off in the profile — reminders not scheduled. Planned items: ${res.planned}`,
          ),
        });
      } else if (res.scheduled > 0) {
        setMessage({
          tone: 'signal',
          text: t(
            `Запланировано: ${res.scheduled}${res.shifted > 0 ? ` · сдвинуто из тихих часов: ${res.shifted}` : ''}`,
            `Scheduled: ${res.scheduled}${res.shifted > 0 ? ` · shifted out of quiet hours: ${res.shifted}` : ''}`,
          ),
        });
      } else if (res.planned === 0) {
        setMessage({
          tone: 'neutral',
          text: t(
            'Нет будущих пунктов для планирования — просроченные даты не ставятся',
            'No future items to schedule — overdue dates are not scheduled',
          ),
        });
      } else {
        setMessage({
          tone: 'warn',
          text: t(
            `Локальные уведомления не поставлены (web или нет разрешения). Пунктов в плане: ${res.planned}`,
            `Local notifications not scheduled (web or no permission). Planned items: ${res.planned}`,
          ),
        });
      }
    } catch {
      setMessage({ tone: 'danger', text: t('Не удалось запланировать напоминания', 'Could not schedule reminders') });
    } finally {
      setBusy(false);
    }
  };

  const quietLine = quiet.quietEnabled ? `${quiet.quietStart}–${quiet.quietEnd}` : t('выключены', 'off');

  return (
    <Worksheet
      label={t('Напоминания', 'Reminders')}
      desc={t(
        'Локальные уведомления о просроченных/сегодняшних пунктах профилактики и пересдаче панели (за 3 дня и в срок); тихие часы из настроек напоминаний',
        'Local notifications for overdue/today prevention items and panel retests (3 days before and on due date); quiet hours from reminder settings',
      )}
    >
      <div className="health-reminders">
        <div className="health-reminders-status-row">
          <div className="health-reminders-perm">
            <span className="health-reminders-k">{t('Разрешение', 'Permission')}</span>
            {status ? (
              <StatusTag tone={permissionTone(status.permission)}>
                {t(PERMISSION_LABEL[status.permission], PERMISSION_LABEL_EN[status.permission])}
              </StatusTag>
            ) : (
              <StatusTag tone="neutral">{t('Проверяем…', 'Checking…')}</StatusTag>
            )}
          </div>
          <div className="health-reminders-perm">
            <span className="health-reminders-k">{t('Тихие часы', 'Quiet hours')}</span>
            <span className="health-reminders-v">{quietLine}</span>
          </div>
          <button
            type="button"
            className="health-reminders-toggle"
            aria-pressed={prefs.enabled}
            disabled={busy}
            onClick={onToggle}
          >
            <span className="health-reminders-toggle-track" aria-hidden="true" />
            <span>{prefs.enabled ? t('Вкл', 'On') : t('Выкл', 'Off')}</span>
          </button>
        </div>

        {status && !status.masterEnabled ? (
          <Note tone="warn">
            {t(
              'Мастер уведомлений выключен в профиле (Настройки → Уведомления) — даже включённые напоминания не будут поставлены.',
              'Notification master is off in the profile (Settings → Notifications) — even enabled reminders will not be scheduled.',
            )}
          </Note>
        ) : null}

        {items.length === 0 ? (
          <EmptyState
            title={t('Напоминаний нет', 'No reminders')}
            hint={t(
              'Нет просроченных или сегодняшних пунктов профилактики и близкой пересдачи панели анализов.',
              'No overdue or today prevention items and no upcoming panel retest.',
            )}
          />
        ) : (
          <ul className="health-reminders-list" aria-label={t('Пункты напоминаний', 'Reminder items')}>
            {items.map((it) => {
              const disp = reminderDisplay(it, today, t);
              return (
                <li key={it.id} className="health-reminders-item" data-kind={it.kind}>
                  <div className="health-reminders-item-main">
                    <span className="health-reminders-item-title">{it.title}</span>
                    <span className="health-reminders-item-body">{it.body}</span>
                    <span className="health-reminders-item-due">
                      {t('Срок:', 'Due:')} {fmtDate(it.dueDate)}
                    </span>
                  </div>
                  <StatusTag tone={disp.tone}>{disp.label}</StatusTag>
                </li>
              );
            })}
          </ul>
        )}

        <div className="health-reminders-actions">
          <button
            type="button"
            className="tstudio-btn"
            data-kind="primary"
            disabled={busy || !prefs.enabled}
            onClick={() => {
              void onSchedule();
            }}
          >
            {t('Запланировать', 'Schedule')}
          </button>
          <span className="health-reminders-count">
            {t('В плане:', 'Planned:')} {plan.length} · {t('пунктов:', 'items:')} {items.length}
          </span>
        </div>

        <div className="health-reminders-msg" role="status" aria-live="polite">
          {message ? <Note tone={message.tone}>{message.text}</Note> : null}
        </div>
      </div>
    </Worksheet>
  );
};

/* ── Pr6: Что если (риск ССЗ) ──────────────────────────────────────────── */

export interface RiskWhatIfWorksheetProps {
  profile?: RiskWhatIfProfileLike | null;
  labs?: ReadonlyArray<RiskWhatIfLabLike | LabPoint> | null;
  now?: Date;
}

const SBP_DELTA_MIN = -30;
const SBP_DELTA_MAX = 30;
const LDL_DELTA_MIN = -50;
const LDL_DELTA_MAX = 30;
const WEIGHT_DELTA_MIN = -20;
const WEIGHT_DELTA_MAX = 20;
/** Диапазон HbA1c, % — допустимый вход модели PREVENT (4.5–15). */
const HBA1C_MIN = 4.5;
const HBA1C_MAX = 15;

function deltaLabel(
  value: number,
  unitRu: string,
  unitEn: string,
  t: (ru: string, en: string) => string,
  locale: 'ru' | 'en',
): string {
  if (value === 0) return t('без изменений', 'no change');
  const num = locale === 'en' ? String(value) : String(value).replace('.', ',');
  return `${value > 0 ? '+' : ''}${num} ${t(unitRu, unitEn)}`;
}

export const RiskWhatIfWorksheet: React.FC<RiskWhatIfWorksheetProps> = ({ profile, labs, now }) => {
  const { t, locale } = useHealthT();
  const profileData = useMemo<RiskWhatIfProfileLike | null>(() => {
    if (profile !== undefined) return profile;
    try {
      return getProfile() as unknown as RiskWhatIfProfileLike;
    } catch {
      return null;
    }
  }, [profile]);

  const sbp = useMemo(() => {
    try {
      const avg = getAvgBp(7);
      const s = avg?.systolic;
      return typeof s === 'number' && Number.isFinite(s) && s > 0 ? s : undefined;
    } catch {
      return undefined;
    }
  }, []);

  const prefs = useMemo(() => readRiskWhatIfPrefs(), []);

  const baseline = useMemo<RiskWhatIfBaseline>(
    () =>
      buildRiskWhatIfBaseline({
        profile: profileData,
        labs: labs ?? [],
        sbp,
        prefs,
      }),
    [profileData, labs, sbp, prefs],
  );

  const [ldlDeltaPct, setLdlDeltaPct] = useState(0);
  const [sbpDelta, setSbpDelta] = useState(0);
  const [hba1cState, setHba1cState] = useState<number | null>(null);
  const [weightDeltaKg, setWeightDeltaKg] = useState(0);
  const [quitSmoking, setQuitSmoking] = useState(false);

  const ldlEnabled = baseline.ldlMmol != null && baseline.totalCholMmol != null;
  const sbpEnabled = baseline.sbp != null;
  const hba1cEnabled = baseline.hba1cPct != null;
  const weightEnabled = baseline.bmi != null && (baseline.weightKg != null || baseline.heightCm != null);
  const quitEnabled = baseline.smoking === true;

  const result = useMemo(() => {
    const tweaks: RiskWhatIfTweaks = {};
    if (ldlEnabled && ldlDeltaPct !== 0) tweaks.ldlDeltaPct = ldlDeltaPct;
    if (sbpEnabled && sbpDelta !== 0) tweaks.sbpDelta = sbpDelta;
    if (
      hba1cEnabled &&
      hba1cState != null &&
      baseline.hba1cPct != null &&
      Math.abs(hba1cState - baseline.hba1cPct) > 0.0001
    ) {
      tweaks.hba1c = hba1cState;
    }
    if (weightEnabled && weightDeltaKg !== 0) tweaks.weightDeltaKg = weightDeltaKg;
    if (quitEnabled && quitSmoking) tweaks.quitSmoking = true;
    return computeRiskWhatIf(baseline, tweaks);
  }, [
    baseline,
    ldlEnabled,
    ldlDeltaPct,
    sbpEnabled,
    sbpDelta,
    hba1cEnabled,
    hba1cState,
    weightEnabled,
    weightDeltaKg,
    quitEnabled,
    quitSmoking,
  ]);

  const hba1cValue = hba1cState ?? baseline.hba1cPct ?? 5.7;
  const fmtOne = (v: number): string => (locale === 'en' ? v.toFixed(1) : v.toFixed(1).replace('.', ','));
  const hasAnyModel = result.models.some((m) => m.beforePct != null);
  const missingText =
    result.missing.length > 0
      ? result.missing.join(', ')
      : result.models
          .map((m) => m.note)
          .filter(Boolean)
          .join(' ');

  const columns: LedgerColumn<RiskWhatIfModelResult>[] = [
    {
      key: 'model',
      label: t('Модель', 'Model'),
      render: (row) => (
        <div className="health-whatif-model">
          <span className="health-whatif-model-name">{row.label}</span>
          <span className="health-whatif-model-note">{row.note}</span>
        </div>
      ),
    },
    {
      key: 'before',
      label: t('До, %', 'Before, %'),
      align: 'right',
      render: (row) => (row.beforePct != null ? fmtPct(row.beforePct) : '—'),
    },
    {
      key: 'after',
      label: t('После, %', 'After, %'),
      align: 'right',
      render: (row) => (row.afterPct != null ? fmtPct(row.afterPct) : '—'),
    },
    {
      key: 'delta',
      label: t('Δ, п.п.', 'Δ, pp'),
      align: 'right',
      render: (row) => (
        <span
          className="health-whatif-delta"
          data-delta={row.deltaPp == null ? 'none' : row.deltaPp < 0 ? 'down' : row.deltaPp > 0 ? 'up' : 'same'}
        >
          {formatDeltaPp(row.deltaPp)}
        </span>
      ),
    },
  ];

  return (
    <Worksheet
      label={t('Что если', 'What if')}
      desc={t(
        'Слайдеры меняют только входы моделей PREVENT/SCORE2 — предпросмотр по популяционным уравнениям, не прогноз',
        'Sliders change only the inputs of PREVENT/SCORE2 models — a preview from population equations, not a forecast',
      )}
    >
      <div className="health-whatif">
        {!hasAnyModel ? (
          <Note tone="neutral">
            {t('Недостаточно данных для расчёта:', 'Not enough data to calculate:')}{' '}
            {missingText ||
              t('нет обязательных входов моделей PREVENT/SCORE2', 'required PREVENT/SCORE2 inputs are missing')}
            .
          </Note>
        ) : null}

        <div className="health-whatif-controls" role="group" aria-label={t('Параметры что если', 'What-if parameters')}>
          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>{t('ЛПНП', 'LDL')}</span>
              <strong>{ldlEnabled ? deltaLabel(ldlDeltaPct, '%', '%', t, locale) : t('нет данных', 'no data')}</strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={LDL_DELTA_MIN}
              max={LDL_DELTA_MAX}
              step={5}
              value={ldlDeltaPct}
              disabled={!ldlEnabled}
              aria-label={t('Изменение ЛПНП, %', 'LDL change, %')}
              aria-valuetext={
                ldlEnabled ? deltaLabel(ldlDeltaPct, '%', '%', t, locale) : t('нет данных ЛПНП', 'no LDL data')
              }
              onChange={(e) => setLdlDeltaPct(Number(e.target.value))}
            />
          </label>

          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>{t('САД', 'SBP')}</span>
              <strong>
                {sbpEnabled ? deltaLabel(sbpDelta, 'мм рт. ст.', 'mmHg', t, locale) : t('нет данных', 'no data')}
              </strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={SBP_DELTA_MIN}
              max={SBP_DELTA_MAX}
              step={1}
              value={sbpDelta}
              disabled={!sbpEnabled}
              aria-label={t('Изменение САД, мм рт. ст.', 'SBP change, mmHg')}
              aria-valuetext={
                sbpEnabled ? deltaLabel(sbpDelta, 'мм рт. ст.', 'mmHg', t, locale) : t('нет данных САД', 'no SBP data')
              }
              onChange={(e) => setSbpDelta(Number(e.target.value))}
            />
          </label>

          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>HbA1c</span>
              <strong>{hba1cEnabled ? `${fmtOne(hba1cValue)} %` : t('нет данных', 'no data')}</strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={HBA1C_MIN}
              max={HBA1C_MAX}
              step={0.1}
              value={hba1cValue}
              disabled={!hba1cEnabled}
              aria-label={t('Целевой HbA1c, %', 'Target HbA1c, %')}
              aria-valuetext={hba1cEnabled ? `${fmtOne(hba1cValue)} %` : t('нет данных HbA1c', 'no HbA1c data')}
              onChange={(e) => setHba1cState(Math.round(Number(e.target.value) * 10) / 10)}
            />
          </label>

          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>{t('Вес', 'Weight')}</span>
              <strong>
                {weightEnabled ? deltaLabel(weightDeltaKg, 'кг', 'kg', t, locale) : t('нет данных', 'no data')}
              </strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={WEIGHT_DELTA_MIN}
              max={WEIGHT_DELTA_MAX}
              step={1}
              value={weightDeltaKg}
              disabled={!weightEnabled}
              aria-label={t('Изменение веса, кг', 'Weight change, kg')}
              aria-valuetext={
                weightEnabled
                  ? deltaLabel(weightDeltaKg, 'кг', 'kg', t, locale)
                  : t('нет данных веса', 'no weight data')
              }
              onChange={(e) => setWeightDeltaKg(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="health-whatif-smoking-row">
          <button
            type="button"
            className="health-whatif-toggle"
            aria-pressed={quitSmoking && quitEnabled}
            disabled={!quitEnabled}
            onClick={() => setQuitSmoking((v) => !v)}
          >
            {t('Бросить курить:', 'Quit smoking:')}{' '}
            {quitEnabled
              ? quitSmoking
                ? t('да', 'yes')
                : t('нет', 'no')
              : t('не отмечено в профиле', 'not set in profile')}
          </button>
        </div>

        <p className="health-whatif-hint">
          {t(
            'ЛПНП меняет ОХС на ту же величину (остальные фракции неизменны); САД — абсолютный сдвиг; HbA1c — только если он есть в анализах; вес меняет ИМТ пропорционально массе; отказ от курения — только если курение отмечено в профиле.',
            'LDL changes total cholesterol by the same amount (other fractions unchanged); SBP is an absolute shift; HbA1c only if it is present in labs; weight changes BMI proportionally to mass; quitting smoking only if smoking is marked in the profile.',
          )}
        </p>

        <LedgerTable<RiskWhatIfModelResult>
          columns={columns}
          rows={result.models}
          rowKey={(row) => row.id}
          ariaLabel={t('Что если: риск ССЗ до и после', 'What if: CVD risk before and after')}
        />

        <p className="health-whatif-disclaimer" role="note">
          {RISK_WHATIF_DISCLAIMER}
        </p>
      </div>
    </Worksheet>
  );
};

export default NaturalScreeningWorksheet;
