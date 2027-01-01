/**
 * StudioHealthDevicesSection.tsx — раздел «Устройства» студии «Здоровье» (HS-волна 2).
 *
 * W1 Центр устройств: статус Health Connect / Apple Health, кнопка «Синхронизировать»
 *    (`syncNativeHealthTelemetry`), последний синк, карточки метрик (сон, HRV, пульс
 *    покоя, шаги, АД, вес) с мини-спарклайнами по 14 дням; импорт файлов
 *    (FIT/TCX/GPX/CSV/JSON/Apple XML/ZIP) через `detectCardioFormat` + `parseCardioImport`
 *    с итогом `summarizeCardioImport` и сохранением в журнал кардио
 *    (`importCardioEntriesChecked` — тот же путь, что у импорта в дневнике профиля).
 * W3 Сон и HRV база: личная база HRV (`computePersonalHrvBaseline`), сон-долг,
 *    эффективность и регулярность (`sleep-facts`).
 *
 * Все числа — только из локальных данных; нет данных → «—» / «нет данных».
 * Отклонения от личной базы/цели — не диагноз. Только токены темы, 44px-цели,
 * клавиатура/ARIA; обновление по `he-wearable-updated` и `storage`.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getHealthBridgeAvailability,
  syncNativeHealthTelemetry,
  WEARABLE_UPDATED_EVENT,
  type HealthBridgeAvailability,
} from '../../../core/health-telemetry-bridge';
import {
  collectDeviceSeries,
  collectDeviceSnapshot,
  summarizeCardioImport,
  type CardioImportSummary,
  type DeviceBridgeInfo,
  type DeviceCard,
  type DeviceCardStatus,
  type DeviceSeriesMetric,
  type DeviceSeriesPoint,
} from '../../../engines/studios/health-devices.engine';
import {
  readHrvBaselineView,
  readSleepBaselineView,
  type BaselineStatus,
  type HrvBaselineView,
  type SleepBaselineView,
} from '../../../engines/studios/health-baselines.engine';
import {
  cardioImportFormatLabel,
  detectCardioFormat,
  parseCardioFitAsync,
  parseCardioImport,
  parseCardioZipAsync,
  type CardioImportResult,
} from '../../../engines/cardio-import.engine';
import { importCardioEntriesChecked, loadCardioLog } from '../../../engines/lms/cardio-diary.engine';
import { ActionRow, EmptyState, Note, StageTitle, StatusTag, Worksheet } from './StudioKit';
import { useHealthT } from './health-studio-i18n';
import { StudioHealthCorrelationsCard } from './StudioHealthCorrelationsCard';
import './StudioHealthDevices.css';

export interface StudioHealthDevicesSectionProps {
  onOpenSection?: (section: string) => void;
}

type TagTone = 'neutral' | 'ok' | 'warn';

const TEXT_MAX_BYTES = 5 * 1024 * 1024;
const BINARY_MAX_BYTES = 60 * 1024 * 1024;
const SERIES_DAYS = 14;
const SERIES_METRICS: DeviceSeriesMetric[] = ['sleep', 'hrv', 'rhr', 'steps'];

const CARD_TONE: Record<DeviceCardStatus, TagTone> = { ok: 'ok', watch: 'warn', nodata: 'neutral' };
const CARD_STATUS_LABEL: Record<DeviceCardStatus, string> = {
  ok: 'получено',
  watch: 'отклонение от базы',
  nodata: 'нет данных',
};
const CARD_STATUS_LABEL_EN: Record<DeviceCardStatus, string> = {
  ok: 'received',
  watch: 'baseline deviation',
  nodata: 'no data',
};
const BASELINE_TONE: Record<BaselineStatus, TagTone> = { ok: 'ok', watch: 'warn', nodata: 'neutral' };
const BASELINE_LABEL: Record<BaselineStatus, string> = {
  ok: 'данные есть',
  watch: 'отклонение',
  nodata: 'нет данных',
};
const BASELINE_LABEL_EN: Record<BaselineStatus, string> = {
  ok: 'data present',
  watch: 'deviation',
  nodata: 'no data',
};
const PLATFORM_LABEL: Record<DeviceBridgeInfo['platform'], string> = {
  android: 'Android',
  ios: 'iOS',
  web: 'Веб / Telegram',
};
const PLATFORM_LABEL_EN: Record<DeviceBridgeInfo['platform'], string> = {
  android: 'Android',
  ios: 'iOS',
  web: 'Web / Telegram',
};
const PLATFORM_HINT: Record<DeviceBridgeInfo['platform'], string> = {
  android:
    'Android: Health Connect (или @capgo/capacitor-health). Huawei Health передаёт HRV, пульс покоя, сон и шаги в Health Connect, если разрешить обмен.',
  ios: 'iOS: Apple Health (HealthKit). Разрешите чтение HRV, пульса покоя, сна и шагов в системных настройках здоровья.',
  web: 'Веб/Telegram: нативная синхронизация недоступна — используйте импорт файлов (Apple export.zip/XML, Garmin FIT/TCX, Huawei/Samsung CSV, GPX, JSON) или ручные дневники.',
};
const PLATFORM_HINT_EN: Record<DeviceBridgeInfo['platform'], string> = {
  android:
    'Android: Health Connect (or @capgo/capacitor-health). Huawei Health passes HRV, resting HR, sleep and steps to Health Connect if sharing is allowed.',
  ios: 'iOS: Apple Health (HealthKit). Allow reading HRV, resting HR, sleep and steps in system health settings.',
  web: 'Web/Telegram: native sync is unavailable — use file import (Apple export.zip/XML, Garmin FIT/TCX, Huawei/Samsung CSV, GPX, JSON) or manual diaries.',
};

interface ImportPreviewState {
  fileName: string;
  detectedFormat: string;
  result: CardioImportResult;
  summary: CardioImportSummary;
}

interface ImportStatusState {
  tone: 'ok' | 'error';
  text: string;
}

interface SyncResultState {
  ok: boolean;
  message: string;
}

function readBridgeAvailability(t: (ru: string, en: string) => string): HealthBridgeAvailability {
  try {
    return getHealthBridgeAvailability();
  } catch {
    return {
      native: false,
      available: false,
      platform: 'web',
      pluginName: null,
      reason: t(
        'Не удалось определить доступность Health-моста — используйте импорт файлов.',
        'Could not determine Health bridge availability — use file import.',
      ),
    };
  }
}

function formatIsoDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function formatDateTime(raw: string | null | undefined): string {
  if (!raw) return '—';
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) return raw;
  try {
    return new Date(t).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return raw;
  }
}

function formatNumber(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
}

function formatPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v}%`;
}

function readFileAsText(file: File, readError: string): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error instanceof Error ? reader.error : new Error(readError));
    reader.readAsText(file);
  });
}

function readFileAsBuffer(file: File, readError: string): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error instanceof Error ? reader.error : new Error(readError));
    reader.readAsArrayBuffer(file);
  });
}

function isSeriesCard(card: DeviceCard): card is DeviceCard & { id: DeviceSeriesMetric } {
  return card.id === 'sleep' || card.id === 'hrv' || card.id === 'rhr' || card.id === 'steps';
}

/** Мини-спарклайн: чистый inline-SVG `<polyline>`, без библиотек. */
const Sparkline: React.FC<{ points: DeviceSeriesPoint[]; label: string }> = ({ points, label }) => {
  const { t } = useHealthT();
  const width = 132;
  const height = 34;
  const pad = 3;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points
    .map((p, i) => {
      const x = points.length === 1 ? width / 2 : pad + (i / (points.length - 1)) * (width - pad * 2);
      const y = pad + (1 - (p.value - min) / span) * (height - pad * 2);
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
    })
    .join(' ');
  const summary = points.map((p) => `${formatIsoDate(p.date)}: ${formatNumber(p.value)}`).join(', ');
  return (
    <svg
      className="health-devices-spark"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={t(`${label}, ${points.length} дней: ${summary}`, `${label}, ${points.length} days: ${summary}`)}
    >
      <polyline points={coords} vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

const HrvBaselineCard: React.FC<{ view: HrvBaselineView }> = ({ view }) => {
  const { t } = useHealthT();
  return (
    <article className="health-devices-baseline" data-baseline="hrv">
      <div className="health-devices-baseline-head">
        <strong className="health-devices-baseline-title" role="heading" aria-level={3}>
          {t('HRV: личная база', 'HRV: personal baseline')}
        </strong>
        <StatusTag tone={BASELINE_TONE[view.status]}>
          {t(BASELINE_LABEL[view.status], BASELINE_LABEL_EN[view.status])}
        </StatusTag>
      </div>
      <dl className="health-devices-figures">
        <div>
          <dt>{t('Личная база', 'Personal baseline')}</dt>
          <dd>
            {view.baseline != null ? t(`${formatNumber(view.baseline)} мс`, `${formatNumber(view.baseline)} ms`) : '—'}
          </dd>
        </div>
        <div>
          <dt>{t('Последний HRV', 'Last HRV')}</dt>
          <dd>{view.last != null ? t(`${formatNumber(view.last)} мс`, `${formatNumber(view.last)} ms`) : '—'}</dd>
        </div>
        <div>
          <dt>{t('Отклонение', 'Deviation')}</dt>
          <dd>{formatPct(view.deltaPct)}</dd>
        </div>
        <div>
          <dt>{t('Замеров', 'Readings')}</dt>
          <dd>{view.n}</dd>
        </div>
      </dl>
      <p className="health-devices-baseline-note">{view.note}</p>
      {view.lastDate ? (
        <p className="health-devices-hint">
          {t('Последний замер:', 'Last reading:')} {formatIsoDate(view.lastDate)}
        </p>
      ) : null}
    </article>
  );
};

const SleepBaselineCard: React.FC<{ view: SleepBaselineView }> = ({ view }) => {
  const { t } = useHealthT();
  const reg = view.regularity;
  const regularityText = reg
    ? t(
        `σ отбоя ${formatNumber(reg.bedtimeStdMin)} мин · σ подъёма ${formatNumber(reg.wakeStdMin)} мин${
          reg.jetlagMin != null ? ` · джетлаг ${formatNumber(reg.jetlagMin)} мин` : ''
        }`,
        `σ bedtime ${formatNumber(reg.bedtimeStdMin)} min · σ wake ${formatNumber(reg.wakeStdMin)} min${
          reg.jetlagMin != null ? ` · jetlag ${formatNumber(reg.jetlagMin)} min` : ''
        }`,
      )
    : '—';
  return (
    <article className="health-devices-baseline" data-baseline="sleep">
      <div className="health-devices-baseline-head">
        <strong className="health-devices-baseline-title" role="heading" aria-level={3}>
          {t('Сон: база и долг', 'Sleep: baseline and debt')}
        </strong>
        <StatusTag tone={BASELINE_TONE[view.status]}>
          {t(BASELINE_LABEL[view.status], BASELINE_LABEL_EN[view.status])}
        </StatusTag>
      </div>
      <dl className="health-devices-figures">
        <div>
          <dt>{t('Средний сон (7 дней)', 'Average sleep (7 days)')}</dt>
          <dd>
            {view.avgHours != null ? t(`${formatNumber(view.avgHours)} ч`, `${formatNumber(view.avgHours)} h`) : '—'}
          </dd>
        </div>
        <div>
          <dt>{t('Эффективность (≤30 записей)', 'Efficiency (≤30 entries)')}</dt>
          <dd>{view.avgEfficiency != null ? `${formatNumber(view.avgEfficiency)} %` : '—'}</dd>
        </div>
        <div>
          <dt>{t('Долг сна (7 дней)', 'Sleep debt (7 days)')}</dt>
          <dd>{view.debt != null ? t(`${formatNumber(view.debt)} ч`, `${formatNumber(view.debt)} h`) : '—'}</dd>
        </div>
        <div>
          <dt>{view.targetIsReference ? t('Ориентир сна', 'Sleep reference') : t('Цель сна', 'Sleep goal')}</dt>
          <dd>
            {t(
              `${formatNumber(view.targetHours)} ч${view.targetIsReference ? ' (ориентир)' : ''}`,
              `${formatNumber(view.targetHours)} h${view.targetIsReference ? ' (reference)' : ''}`,
            )}
          </dd>
        </div>
        <div>
          <dt>{t('Записей сна', 'Sleep entries')}</dt>
          <dd>{view.n}</dd>
        </div>
        <div>
          <dt>{t('Регулярность (14 дней)', 'Regularity (14 days)')}</dt>
          <dd>{regularityText}</dd>
        </div>
      </dl>
      <p className="health-devices-baseline-note">{view.note}</p>
      {view.lastDate ? (
        <p className="health-devices-hint">
          {t(
            `Последняя ночь в дневнике: ${formatIsoDate(view.lastDate)}${
              view.lastNightHours != null ? ` · ${formatNumber(view.lastNightHours)} ч` : ''
            }`,
            `Last night in diary: ${formatIsoDate(view.lastDate)}${
              view.lastNightHours != null ? ` · ${formatNumber(view.lastNightHours)} h` : ''
            }`,
          )}
        </p>
      ) : null}
    </article>
  );
};

export const StudioHealthDevicesSection: React.FC<StudioHealthDevicesSectionProps> = ({ onOpenSection }) => {
  const { t } = useHealthT();
  const [tick, setTick] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResultState | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importStatus, setImportStatus] = useState<ImportStatusState | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewState | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener(WEARABLE_UPDATED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(WEARABLE_UPDATED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bridge = useMemo(() => readBridgeAvailability(t), [tick, t]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const snapshot = useMemo(() => collectDeviceSnapshot(), [tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hrvView = useMemo(() => readHrvBaselineView(), [tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sleepView = useMemo(() => readSleepBaselineView(), [tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seriesByMetric = useMemo(() => {
    const out: Partial<Record<DeviceSeriesMetric, DeviceSeriesPoint[]>> = {};
    for (const metric of SERIES_METRICS) out[metric] = collectDeviceSeries(metric, SERIES_DAYS);
    return out;
  }, [tick]);

  const onSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncResult(null);
    let result: SyncResultState;
    try {
      const res = await syncNativeHealthTelemetry();
      const message =
        typeof res?.message === 'string' && res.message.trim()
          ? res.message
          : res?.ok
            ? t('Синхронизация завершена.', 'Sync complete.')
            : t('Синхронизация недоступна на этой платформе.', 'Sync is unavailable on this platform.');
      result = { ok: Boolean(res?.ok), message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      result = {
        ok: false,
        message: t(`Ошибка синхронизации: ${msg}`, `Sync error: ${msg}`),
      };
    }
    if (mountedRef.current) {
      setSyncResult(result);
      setSyncing(false);
      setTick((t) => t + 1);
    }
  }, [syncing, t]);

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
    try {
      e.target.value = '';
    } catch {
      /* сброс значения input не критичен для разбора уже выбранного файла */
    }
    if (!file || importBusy) return;
    setImportPreview(null);
    setImportStatus(null);
    if (file.size === 0) {
      setImportStatus({
        tone: 'error',
        text: t('Файл пуст — выберите файл тренировок.', 'The file is empty — choose a workout file.'),
      });
      return;
    }
    const lower = file.name.toLowerCase();
    const isBinaryLike = lower.endsWith('.zip') || lower.endsWith('.fit');
    const limit = isBinaryLike ? BINARY_MAX_BYTES : TEXT_MAX_BYTES;
    if (file.size > limit) {
      const maxMb = isBinaryLike ? 60 : 5;
      setImportStatus({
        tone: 'error',
        text: t(
          `Файл слишком большой (>${maxMb} МБ) — выберите файл поменьше.`,
          `File too large (>${maxMb} MB) — choose a smaller file.`,
        ),
      });
      return;
    }
    setImportBusy(true);
    try {
      const readError = t('Не удалось прочитать файл', 'Could not read file');
      let result: CardioImportResult;
      let detectedFormat: string;
      if (isBinaryLike) {
        const buffer = await readFileAsBuffer(file, readError);
        detectedFormat = detectCardioFormat(file.name, buffer);
        if (detectedFormat === 'zip') result = await parseCardioZipAsync(buffer);
        else if (detectedFormat === 'fit' || lower.endsWith('.fit')) result = await parseCardioFitAsync(buffer);
        else result = parseCardioImport(file.name, buffer);
      } else {
        const text = await readFileAsText(file, readError);
        detectedFormat = detectCardioFormat(file.name, text);
        result = parseCardioImport(file.name, text);
      }
      const summary = summarizeCardioImport(result);
      if (!result.entries.length) {
        const reason = result.warnings[0] || t('не найдено ни одной тренировки', 'no workouts found');
        setImportPreview(null);
        setImportStatus({ tone: 'error', text: t(`Импорт не удался: ${reason}`, `Import failed: ${reason}`) });
        return;
      }
      setImportPreview({ fileName: file.name, detectedFormat, result, summary });
      setImportStatus({
        tone: 'ok',
        text: t(
          `Файл разобран: тренировок — ${summary.workouts} (${summary.formatLabel}). Проверьте итог и сохраните в дневник.`,
          `File parsed: workouts — ${summary.workouts} (${summary.formatLabel}). Check the summary and save to the diary.`,
        ),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImportPreview(null);
      setImportStatus({
        tone: 'error',
        text: t(`Не удалось прочитать файл: ${msg}`, `Could not read file: ${msg}`),
      });
    } finally {
      if (mountedRef.current) setImportBusy(false);
    }
  };

  const onSaveImport = () => {
    if (!importPreview) return;
    const before = loadCardioLog().length;
    try {
      const merged = importCardioEntriesChecked(importPreview.result.entries);
      if (!merged) {
        setImportStatus({
          tone: 'error',
          text: t(
            'Не удалось сохранить импорт: в хранилище недостаточно места. Журнал кардио не изменён.',
            'Could not save import: not enough storage space. The cardio log was not changed.',
          ),
        });
        return;
      }
      const added = Math.max(0, merged.length - before);
      const total = importPreview.result.entries.length;
      const skipped = Math.max(0, total - added);
      setImportStatus({
        tone: 'ok',
        text:
          added > 0
            ? t(
                `Импортировано в дневник кардио: ${added}${skipped > 0 ? ` · дубликаты пропущены: ${skipped}` : ''}.`,
                `Imported to cardio diary: ${added}${skipped > 0 ? ` · duplicates skipped: ${skipped}` : ''}.`,
              )
            : t(
                `Новых записей нет — все ${total} уже есть в дневнике кардио.`,
                `No new entries — all ${total} are already in the cardio diary.`,
              ),
      });
      setImportPreview(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImportStatus({
        tone: 'error',
        text: t(`Ошибка сохранения импорта: ${msg}`, `Import save error: ${msg}`),
      });
    }
  };

  const hasAnyMetric = snapshot.cards.some((card) => card.status !== 'nodata');
  const hasWatchCard = snapshot.cards.some((card) => card.status === 'watch');
  const detectedLabel = importPreview
    ? cardioImportFormatLabel(
        importPreview.detectedFormat === 'unknown' ? importPreview.summary.format : importPreview.detectedFormat,
      )
    : '';

  return (
    <div className="health-devices">
      <StageTitle
        title={t('Устройства', 'Devices')}
        hint={t(
          'Health Connect / Apple Health, синхронизация и импорт файлов, последние метрики носимого, личная база HRV и сон-долг.',
          'Health Connect / Apple Health, sync and file import, latest wearable metrics, personal HRV baseline and sleep debt.',
        )}
      />

      <Worksheet
        label={t('Подключение и синхронизация', 'Connection & sync')}
        desc={t(
          'Нативный мост Capacitor Health, статус платформы и последний синк',
          'Capacitor Health native bridge, platform status and last sync',
        )}
      >
        <div className="health-devices-sync">
          <div className="health-devices-bridge-grid">
            <div
              className="health-devices-bridge-item"
              data-bridge="health_connect"
              data-available={snapshot.bridge.healthConnect ? 'true' : 'false'}
            >
              <span className="health-devices-bridge-name">Health Connect</span>
              <StatusTag tone={snapshot.bridge.healthConnect ? 'ok' : 'neutral'}>
                {snapshot.bridge.healthConnect
                  ? t('доступен', 'available')
                  : snapshot.bridge.platform === 'android'
                    ? t('не подключён', 'not connected')
                    : t('только Android', 'Android only')}
              </StatusTag>
            </div>
            <div
              className="health-devices-bridge-item"
              data-bridge="apple_health"
              data-available={snapshot.bridge.appleHealth ? 'true' : 'false'}
            >
              <span className="health-devices-bridge-name">Apple Health</span>
              <StatusTag tone={snapshot.bridge.appleHealth ? 'ok' : 'neutral'}>
                {snapshot.bridge.appleHealth
                  ? t('доступен', 'available')
                  : snapshot.bridge.platform === 'ios'
                    ? t('не подключён', 'not connected')
                    : t('только iOS', 'iOS only')}
              </StatusTag>
            </div>
          </div>

          <div className="health-devices-sync-row">
            <button
              type="button"
              className="tstudio-btn"
              data-kind="primary"
              onClick={() => {
                void onSync();
              }}
              disabled={syncing}
              aria-busy={syncing}
            >
              {syncing ? t('Синхронизация…', 'Syncing…') : t('Синхронизировать', 'Sync now')}
            </button>
            <span className="health-devices-sync-meta">
              {t('Платформа:', 'Platform:')}{' '}
              {t(PLATFORM_LABEL[snapshot.bridge.platform], PLATFORM_LABEL_EN[snapshot.bridge.platform])}
              {snapshot.source ? ` · ${t('источник:', 'source:')} ${snapshot.source}` : ''}
            </span>
          </div>

          {syncResult ? (
            <p
              className="health-devices-status"
              data-devices-status="sync"
              data-tone={syncResult.ok ? 'ok' : 'warn'}
              role="status"
            >
              {syncResult.message}
            </p>
          ) : null}

          {bridge.available ? (
            <p className="health-devices-hint">
              {t(
                `Мост доступен: ${bridge.pluginName || 'Health'}. Синхронизация читает HRV, пульс покоя, сон и шаги за последние 24 часа.`,
                `Bridge available: ${bridge.pluginName || 'Health'}. Sync reads HRV, resting HR, sleep and steps for the last 24 hours.`,
              )}
            </p>
          ) : (
            <Note tone="warn" source="health-telemetry-bridge">
              {bridge.reason ||
                t(
                  'Нативный Health-мост недоступен на этой платформе.',
                  'Native Health bridge is unavailable on this platform.',
                )}
            </Note>
          )}
          <p className="health-devices-hint">
            {t(PLATFORM_HINT[snapshot.bridge.platform], PLATFORM_HINT_EN[snapshot.bridge.platform])}
          </p>
          <p className="health-devices-hint">
            {snapshot.lastSyncAt
              ? t(
                  `Последняя синхронизация: ${formatDateTime(snapshot.lastSyncAt)}`,
                  `Last sync: ${formatDateTime(snapshot.lastSyncAt)}`,
                )
              : t('Синхронизаций ещё не было — данных носимого пока нет.', 'No syncs yet — no wearable data so far.')}
          </p>
        </div>
      </Worksheet>

      <Worksheet
        label={t('Метрики', 'Metrics')}
        desc={t(
          'Последнее значение из носимого, дневников веса/давления и сна; пусто → «нет данных», не 0',
          'Latest value from wearables, weight/BP diaries and sleep; empty → “no data”, not 0',
        )}
      >
        {!hasAnyMetric ? (
          <EmptyState
            title={t('Данных носимого ещё нет', 'No wearable data yet')}
            hint={t(
              'Нажмите «Синхронизировать» в APK или импортируйте файл часов ниже; вес и давление также берутся из дневников профиля.',
              'Tap “Sync” in the APK or import a watch file below; weight and blood pressure also come from profile diaries.',
            )}
          />
        ) : (
          <>
            <div
              className="health-devices-tiles"
              role="list"
              aria-label={t('Последние метрики устройств и дневников', 'Latest device and diary metrics')}
            >
              {snapshot.cards.map((card) => {
                const series = isSeriesCard(card) ? seriesByMetric[card.id] || [] : [];
                return (
                  <article
                    className="health-devices-tile"
                    role="listitem"
                    key={card.id}
                    data-metric={card.id}
                    data-status={card.status}
                  >
                    <div className="health-devices-tile-head">
                      <span className="health-devices-tile-label">{card.label}</span>
                      <StatusTag tone={CARD_TONE[card.status]}>
                        {t(CARD_STATUS_LABEL[card.status], CARD_STATUS_LABEL_EN[card.status])}
                      </StatusTag>
                    </div>
                    <div className="health-devices-tile-value">
                      {card.status === 'nodata' ? '—' : card.display || formatNumber(card.value)}
                      {card.status !== 'nodata' && card.unit ? <small>{card.unit}</small> : null}
                    </div>
                    {card.id === 'hrv' && card.baseline != null ? (
                      <div className="health-devices-tile-sub">
                        {t('личная база:', 'personal baseline:')} {formatNumber(card.baseline)} {card.unit}
                        {card.deltaPct != null ? ` · ${formatPct(card.deltaPct)}` : ''}
                      </div>
                    ) : null}
                    <div className="health-devices-tile-meta">
                      <span>
                        {card.status === 'nodata'
                          ? t('нет данных', 'no data')
                          : card.date
                            ? formatIsoDate(card.date)
                            : t('дата не указана', 'date not set')}
                      </span>
                      {card.status !== 'nodata' ? <span>{card.source}</span> : null}
                    </div>
                    {series.length >= 2 ? (
                      <Sparkline points={series} label={t(`${card.label}, 14 дней`, `${card.label}, 14 days`)} />
                    ) : null}
                  </article>
                );
              })}
            </div>
            {hasWatchCard ? (
              <Note tone="warn">
                {t(
                  'Флаг «отклонение от базы» — только сравнение с вашей личной базой HRV, не диагноз.',
                  'The “deviation from baseline” flag is only a comparison with your personal HRV baseline, not a diagnosis.',
                )}
              </Note>
            ) : null}
          </>
        )}
      </Worksheet>

      <Worksheet
        label={t('Сон и HRV база', 'Sleep & HRV baseline')}
        desc={t(
          'Личная база HRV по истории носимого; сон — 7-дневное среднее, эффективность, долг и регулярность',
          'Personal HRV baseline from wearable history; sleep — 7-day average, efficiency, debt and regularity',
        )}
      >
        <div className="health-devices-baselines">
          <HrvBaselineCard view={hrvView} />
          <SleepBaselineCard view={sleepView} />
        </div>
        {onOpenSection ? (
          <ActionRow align="between">
            <span className="health-devices-hint">
              {t(
                'Данные остаются локально: в облако ничего не отправляется.',
                'Data stays local: nothing is sent to the cloud.',
              )}
            </span>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('pulse')}>
              {t('К «Пульту здоровья» →', 'To health pulse →')}
            </button>
          </ActionRow>
        ) : null}
      </Worksheet>

      <Worksheet
        label={t('Импорт файлов', 'File import')}
        desc={t(
          'Apple Health export.xml/zip, Garmin FIT/TCX, GPX, CSV, JSON — разбор локально, без сети',
          'Apple Health export.xml/zip, Garmin FIT/TCX, GPX, CSV, JSON — parsed locally, offline',
        )}
      >
        <div className="health-devices-import">
          <div className="health-devices-import-row">
            <label className="health-devices-file-label">
              <span>
                {importBusy
                  ? t('Разбираем файл…', 'Parsing file…')
                  : t('Выбрать файл тренировок', 'Choose workout file')}
              </span>
              <input
                type="file"
                className="health-devices-file-input"
                accept=".fit,.tcx,.gpx,.csv,.json,.zip,.xml"
                aria-label={t(
                  'Файл тренировок для импорта: FIT, TCX, GPX, CSV, JSON, ZIP или Apple Health XML',
                  'Workout file to import: FIT, TCX, GPX, CSV, JSON, ZIP or Apple Health XML',
                )}
                onChange={(e) => {
                  void onFileChange(e);
                }}
                disabled={importBusy}
              />
            </label>
            <span className="health-devices-hint">
              {t(
                'Формат определяется автоматически. Текст — до 5 МБ, ZIP — до 60 МБ. Файл не отправляется в сеть.',
                'Format is detected automatically. Text up to 5 MB, ZIP up to 60 MB. The file is not sent over the network.',
              )}
            </span>
          </div>

          {importBusy ? (
            <p className="health-devices-status" data-devices-status="import-busy" role="status">
              {t('Разбираем файл…', 'Parsing file…')}
            </p>
          ) : null}

          {importStatus ? (
            <p
              className="health-devices-status"
              data-devices-status="import"
              data-tone={importStatus.tone === 'ok' ? 'ok' : 'error'}
              role="status"
            >
              {importStatus.text}
            </p>
          ) : null}

          {importPreview ? (
            <div className="health-devices-import-preview">
              <div className="health-devices-import-head">
                <strong className="health-devices-import-file">{importPreview.fileName}</strong>
                <span className="health-devices-hint">
                  {t('Формат:', 'Format:')} {detectedLabel}
                </span>
              </div>
              <dl className="health-devices-figures">
                <div>
                  <dt>{t('Тренировок', 'Workouts')}</dt>
                  <dd>{importPreview.summary.workouts}</dd>
                </div>
                <div>
                  <dt>{t('Минут всего', 'Total minutes')}</dt>
                  <dd>{importPreview.summary.totalMinutes}</dd>
                </div>
                <div>
                  <dt>{t('Ккал всего', 'Total kcal')}</dt>
                  <dd>{importPreview.summary.totalKcal}</dd>
                </div>
                <div>
                  <dt>{t('Период', 'Period')}</dt>
                  <dd>
                    {importPreview.summary.dateFrom
                      ? `${formatIsoDate(importPreview.summary.dateFrom)}${
                          importPreview.summary.dateTo &&
                          importPreview.summary.dateTo !== importPreview.summary.dateFrom
                            ? ` — ${formatIsoDate(importPreview.summary.dateTo)}`
                            : ''
                        }`
                      : '—'}
                  </dd>
                </div>
              </dl>
              {importPreview.summary.warnings.length > 0 ? (
                <ul
                  className="health-devices-warnings"
                  aria-label={t('Предупреждения разбора файла', 'File parsing warnings')}
                >
                  {importPreview.summary.warnings.slice(0, 5).map((w, i) => (
                    <li key={`${i}-${w}`}>{w}</li>
                  ))}
                  {importPreview.summary.warnings.length > 5 ? (
                    <li>
                      {t(
                        `…и ещё ${importPreview.summary.warnings.length - 5}`,
                        `…and ${importPreview.summary.warnings.length - 5} more`,
                      )}
                    </li>
                  ) : null}
                </ul>
              ) : null}
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={onSaveImport}>
                  {t('Импортировать в дневник кардио', 'Import to cardio diary')}
                </button>
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="ghost"
                  onClick={() => {
                    setImportPreview(null);
                    setImportStatus(null);
                  }}
                >
                  {t('Отмена', 'Cancel')}
                </button>
              </ActionRow>
            </div>
          ) : null}

          <Note tone="neutral" source="cardio-import.engine">
            {t(
              'Итог разбора показывает формат, число тренировок, минуты, ккал и период. Сохранение идёт в тот же журнал кардио, что и импорт из дневника профиля, с пропуском дубликатов.',
              'The parse summary shows format, workouts, minutes, kcal and period. Saving goes to the same cardio log as the profile diary import, skipping duplicates.',
            )}
          </Note>
        </div>
      </Worksheet>

      <Worksheet
        label={t('Связи метрик', 'Metric links')}
        desc={t(
          'Корреляции по дням с лагом 0–3 дня: r Пирсона и число пар; корреляция ≠ причина',
          'Day-by-day correlations with 0–3 day lag: Pearson r and pair count; correlation ≠ cause',
        )}
      >
        <StudioHealthCorrelationsCard />
      </Worksheet>
    </div>
  );
};

export default StudioHealthDevicesSection;
