/**
 * StudioHealthPreventionExtras.tsx — блоки раздела «Профилактика» студии
 * «Здоровье» (HS-волна 23):
 *  • Pr3 «Скрининг натурала» — честный статус реестра: проверенных источников
 *    РФ нет → «нет данных», рекомендации не выдумываются;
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
import './StudioHealthPreventionExtras.css';
import { buildNaturalScreening, type ScreeningRule } from '../../../engines/studios/prevention-screening';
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

export interface NaturalScreeningWorksheetProps {
  profile?: {
    settings?: { personal?: { sex?: string; age?: number } | null } | null;
  } | null;
  sex?: 'male' | 'female';
  age?: number;
}

function resolveProfileSexAge(profile: NaturalScreeningWorksheetProps['profile']): {
  sex?: 'male' | 'female';
  age?: number;
} {
  let personal = profile?.settings?.personal;
  if (profile === undefined) {
    try {
      personal = getProfile()?.settings?.personal;
    } catch {
      personal = undefined;
    }
  }
  const sex: 'male' | 'female' | undefined =
    personal?.sex === 'female' ? 'female' : personal?.sex === 'male' ? 'male' : undefined;
  const rawAge = personal?.age;
  const age = typeof rawAge === 'number' && Number.isFinite(rawAge) && rawAge > 0 ? rawAge : undefined;
  return { sex, age };
}

export const NaturalScreeningWorksheet: React.FC<NaturalScreeningWorksheetProps> = ({
  profile,
  sex: sexProp,
  age: ageProp,
}) => {
  const resolved = useMemo(() => resolveProfileSexAge(profile), [profile]);
  const sex = sexProp ?? resolved.sex;
  const age = ageProp ?? resolved.age;
  const result = useMemo(() => buildNaturalScreening({ sex, age }), [sex, age]);

  return (
    <Worksheet
      label="Скрининг натурала"
      desc="Правила скрининга — только с проверенным источником; без источника рекомендации не формируются"
    >
      <div className="health-screening">
        <Note tone="neutral">{result.reason}</Note>
        <p className="health-screening-explain">
          Учитываются только правила с проверенным источником: пол и возраст сверяются с реестром. Выдуманные
          обследования и возрастные пороги не показываются.
        </p>
        {result.status === 'ready' ? (
          result.matched.length > 0 ? (
            <ul className="health-screening-list" aria-label="Проверенные правила скрининга">
              {result.matched.map((rule: ScreeningRule) => (
                <li key={rule.id} className="health-screening-item">
                  <span className="health-screening-title">{rule.title}</span>
                  <span className="health-screening-hint">{rule.hint}</span>
                  <span className="health-screening-source">
                    Источник: {rule.source}
                    {rule.sourceNote ? ` — ${rule.sourceNote}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="health-screening-none">Проверенные правила есть, но ни одно не подходит по полу/возрасту.</p>
          )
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

function permissionTone(permission: NotifyPermission): 'ok' | 'warn' | 'danger' | 'neutral' {
  if (permission === 'granted') return 'ok';
  if (permission === 'denied') return 'danger';
  if (permission === 'prompt') return 'warn';
  return 'neutral';
}

function reminderDisplay(
  item: HealthReminderItem,
  today: string,
): { label: string; tone: 'danger' | 'warn' | 'signal' | 'neutral' } {
  if (item.dueDate < today) return { label: 'Просрочено', tone: 'danger' };
  if (item.dueDate === today) return { label: 'Сегодня', tone: 'warn' };
  return { label: fmtDate(item.dueDate), tone: item.tone };
}

export const HealthRemindersWorksheet: React.FC<HealthRemindersWorksheetProps> = ({ labs, phase, prevention, now }) => {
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
        text: 'Не удалось сохранить настройку напоминаний — проверьте память устройства или приватный режим',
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
            text: res.cancelled > 0 ? `Напоминания выключены · снято: ${res.cancelled}` : 'Напоминания выключены',
          });
        })
        .catch(() => {
          setMessage({
            tone: 'warn',
            text: 'Напоминания выключены, но снять ранее поставленные уведомления не удалось',
          });
        })
        .finally(() => setBusy(false));
    } else {
      setMessage({
        tone: 'neutral',
        text: 'Напоминания включены — нажмите «Запланировать», чтобы поставить уведомления.',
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
        setMessage({ tone: 'neutral', text: 'Напоминания выключены — поставленные ранее сняты' });
      } else if (!st.masterEnabled) {
        setMessage({
          tone: 'warn',
          text: `Мастер уведомлений выключен в профиле — напоминания не поставлены. Пунктов в плане: ${res.planned}`,
        });
      } else if (res.scheduled > 0) {
        setMessage({
          tone: 'signal',
          text: `Запланировано: ${res.scheduled}${res.shifted > 0 ? ` · сдвинуто из тихих часов: ${res.shifted}` : ''}`,
        });
      } else if (res.planned === 0) {
        setMessage({
          tone: 'neutral',
          text: 'Нет будущих пунктов для планирования — просроченные даты не ставятся',
        });
      } else {
        setMessage({
          tone: 'warn',
          text: `Локальные уведомления не поставлены (web или нет разрешения). Пунктов в плане: ${res.planned}`,
        });
      }
    } catch {
      setMessage({ tone: 'danger', text: 'Не удалось запланировать напоминания' });
    } finally {
      setBusy(false);
    }
  };

  const quietLine = quiet.quietEnabled ? `${quiet.quietStart}–${quiet.quietEnd}` : 'выключены';

  return (
    <Worksheet
      label="Напоминания"
      desc="Локальные уведомления о просроченных/сегодняшних пунктах профилактики и пересдаче панели (за 3 дня и в срок); тихие часы из настроек напоминаний"
    >
      <div className="health-reminders">
        <div className="health-reminders-status-row">
          <div className="health-reminders-perm">
            <span className="health-reminders-k">Разрешение</span>
            {status ? (
              <StatusTag tone={permissionTone(status.permission)}>{PERMISSION_LABEL[status.permission]}</StatusTag>
            ) : (
              <StatusTag tone="neutral">Проверяем…</StatusTag>
            )}
          </div>
          <div className="health-reminders-perm">
            <span className="health-reminders-k">Тихие часы</span>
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
            <span>{prefs.enabled ? 'Вкл' : 'Выкл'}</span>
          </button>
        </div>

        {status && !status.masterEnabled ? (
          <Note tone="warn">
            Мастер уведомлений выключен в профиле (Настройки → Уведомления) — даже включённые напоминания не будут
            поставлены.
          </Note>
        ) : null}

        {items.length === 0 ? (
          <EmptyState
            title="Напоминаний нет"
            hint="Нет просроченных или сегодняшних пунктов профилактики и близкой пересдачи панели анализов."
          />
        ) : (
          <ul className="health-reminders-list" aria-label="Пункты напоминаний">
            {items.map((it) => {
              const disp = reminderDisplay(it, today);
              return (
                <li key={it.id} className="health-reminders-item" data-kind={it.kind}>
                  <div className="health-reminders-item-main">
                    <span className="health-reminders-item-title">{it.title}</span>
                    <span className="health-reminders-item-body">{it.body}</span>
                    <span className="health-reminders-item-due">Срок: {fmtDate(it.dueDate)}</span>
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
            Запланировать
          </button>
          <span className="health-reminders-count">
            В плане: {plan.length} · пунктов: {items.length}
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

function deltaLabel(value: number, unit: string): string {
  if (value === 0) return 'без изменений';
  return `${value > 0 ? '+' : ''}${String(value).replace('.', ',')} ${unit}`;
}

export const RiskWhatIfWorksheet: React.FC<RiskWhatIfWorksheetProps> = ({ profile, labs, now }) => {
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
      label: 'Модель',
      render: (row) => (
        <div className="health-whatif-model">
          <span className="health-whatif-model-name">{row.label}</span>
          <span className="health-whatif-model-note">{row.note}</span>
        </div>
      ),
    },
    {
      key: 'before',
      label: 'До, %',
      align: 'right',
      render: (row) => (row.beforePct != null ? fmtPct(row.beforePct) : '—'),
    },
    {
      key: 'after',
      label: 'После, %',
      align: 'right',
      render: (row) => (row.afterPct != null ? fmtPct(row.afterPct) : '—'),
    },
    {
      key: 'delta',
      label: 'Δ, п.п.',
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
      label="Что если"
      desc="Слайдеры меняют только входы моделей PREVENT/SCORE2 — предпросмотр по популяционным уравнениям, не прогноз"
    >
      <div className="health-whatif">
        {!hasAnyModel ? (
          <Note tone="neutral">
            Недостаточно данных для расчёта: {missingText || 'нет обязательных входов моделей PREVENT/SCORE2'}.
          </Note>
        ) : null}

        <div className="health-whatif-controls" role="group" aria-label="Параметры что если">
          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>ЛПНП</span>
              <strong>{ldlEnabled ? `${deltaLabel(ldlDeltaPct, '%')}` : 'нет данных'}</strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={LDL_DELTA_MIN}
              max={LDL_DELTA_MAX}
              step={5}
              value={ldlDeltaPct}
              disabled={!ldlEnabled}
              aria-label="Изменение ЛПНП, %"
              aria-valuetext={ldlEnabled ? deltaLabel(ldlDeltaPct, '%') : 'нет данных ЛПНП'}
              onChange={(e) => setLdlDeltaPct(Number(e.target.value))}
            />
          </label>

          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>САД</span>
              <strong>{sbpEnabled ? deltaLabel(sbpDelta, 'мм рт. ст.') : 'нет данных'}</strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={SBP_DELTA_MIN}
              max={SBP_DELTA_MAX}
              step={1}
              value={sbpDelta}
              disabled={!sbpEnabled}
              aria-label="Изменение САД, мм рт. ст."
              aria-valuetext={sbpEnabled ? deltaLabel(sbpDelta, 'мм рт. ст.') : 'нет данных САД'}
              onChange={(e) => setSbpDelta(Number(e.target.value))}
            />
          </label>

          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>HbA1c</span>
              <strong>{hba1cEnabled ? `${hba1cValue.toFixed(1).replace('.', ',')} %` : 'нет данных'}</strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={HBA1C_MIN}
              max={HBA1C_MAX}
              step={0.1}
              value={hba1cValue}
              disabled={!hba1cEnabled}
              aria-label="Целевой HbA1c, %"
              aria-valuetext={hba1cEnabled ? `${hba1cValue.toFixed(1).replace('.', ',')} %` : 'нет данных HbA1c'}
              onChange={(e) => setHba1cState(Math.round(Number(e.target.value) * 10) / 10)}
            />
          </label>

          <label className="health-whatif-control">
            <span className="health-whatif-control-head">
              <span>Вес</span>
              <strong>{weightEnabled ? deltaLabel(weightDeltaKg, 'кг') : 'нет данных'}</strong>
            </span>
            <input
              type="range"
              className="health-whatif-range"
              min={WEIGHT_DELTA_MIN}
              max={WEIGHT_DELTA_MAX}
              step={1}
              value={weightDeltaKg}
              disabled={!weightEnabled}
              aria-label="Изменение веса, кг"
              aria-valuetext={weightEnabled ? deltaLabel(weightDeltaKg, 'кг') : 'нет данных веса'}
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
            Бросить курить: {quitEnabled ? (quitSmoking ? 'да' : 'нет') : 'не отмечено в профиле'}
          </button>
        </div>

        <p className="health-whatif-hint">
          ЛПНП меняет ОХС на ту же величину (остальные фракции неизменны); САД — абсолютный сдвиг; HbA1c — только если
          он есть в анализах; вес меняет ИМТ пропорционально массе; отказ от курения — только если курение отмечено в
          профиле.
        </p>

        <LedgerTable<RiskWhatIfModelResult>
          columns={columns}
          rows={result.models}
          rowKey={(row) => row.id}
          ariaLabel="Что если: риск ССЗ до и после"
        />

        <p className="health-whatif-disclaimer" role="note">
          {RISK_WHATIF_DISCLAIMER}
        </p>
      </div>
    </Worksheet>
  );
};

export default NaturalScreeningWorksheet;
