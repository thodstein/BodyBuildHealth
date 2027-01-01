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
const BASELINE_TONE: Record<BaselineStatus, TagTone> = { ok: 'ok', watch: 'warn', nodata: 'neutral' };
const BASELINE_LABEL: Record<BaselineStatus, string> = {
  ok: 'данные есть',
  watch: 'отклонение',
  nodata: 'нет данных',
};
const PLATFORM_LABEL: Record<DeviceBridgeInfo['platform'], string> = {
  android: 'Android',
  ios: 'iOS',
  web: 'Веб / Telegram',
};
const PLATFORM_HINT: Record<DeviceBridgeInfo['platform'], string> = {
  android:
    'Android: Health Connect (или @capgo/capacitor-health). Huawei Health передаёт HRV, пульс покоя, сон и шаги в Health Connect, если разрешить обмен.',
  ios: 'iOS: Apple Health (HealthKit). Разрешите чтение HRV, пульса покоя, сна и шагов в системных настройках здоровья.',
  web: 'Веб/Telegram: нативная синхронизация недоступна — используйте импорт файлов (Apple export.zip/XML, Garmin FIT/TCX, Huawei/Samsung CSV, GPX, JSON) или ручные дневники.',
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

function readBridgeAvailability(): HealthBridgeAvailability {
  try {
    return getHealthBridgeAvailability();
  } catch {
    return {
      native: false,
      available: false,
      platform: 'web',
      pluginName: null,
      reason: 'Не удалось определить доступность Health-моста — используйте импорт файлов.',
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

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () =>
      reject(reader.error instanceof Error ? reader.error : new Error('Не удалось прочитать файл'));
    reader.readAsText(file);
  });
}

function readFileAsBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(reader.error instanceof Error ? reader.error : new Error('Не удалось прочитать файл'));
    reader.readAsArrayBuffer(file);
  });
}

function isSeriesCard(card: DeviceCard): card is DeviceCard & { id: DeviceSeriesMetric } {
  return card.id === 'sleep' || card.id === 'hrv' || card.id === 'rhr' || card.id === 'steps';
}

/** Мини-спарклайн: чистый inline-SVG `<polyline>`, без библиотек. */
const Sparkline: React.FC<{ points: DeviceSeriesPoint[]; label: string }> = ({ points, label }) => {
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
      aria-label={`${label}, ${points.length} дней: ${summary}`}
    >
      <polyline points={coords} vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

const HrvBaselineCard: React.FC<{ view: HrvBaselineView }> = ({ view }) => (
  <article className="health-devices-baseline" data-baseline="hrv">
    <div className="health-devices-baseline-head">
      <strong className="health-devices-baseline-title" role="heading" aria-level={3}>
        HRV: личная база
      </strong>
      <StatusTag tone={BASELINE_TONE[view.status]}>{BASELINE_LABEL[view.status]}</StatusTag>
    </div>
    <dl className="health-devices-figures">
      <div>
        <dt>Личная база</dt>
        <dd>{view.baseline != null ? `${formatNumber(view.baseline)} мс` : '—'}</dd>
      </div>
      <div>
        <dt>Последний HRV</dt>
        <dd>{view.last != null ? `${formatNumber(view.last)} мс` : '—'}</dd>
      </div>
      <div>
        <dt>Отклонение</dt>
        <dd>{formatPct(view.deltaPct)}</dd>
      </div>
      <div>
        <dt>Замеров</dt>
        <dd>{view.n}</dd>
      </div>
    </dl>
    <p className="health-devices-baseline-note">{view.note}</p>
    {view.lastDate ? <p className="health-devices-hint">Последний замер: {formatIsoDate(view.lastDate)}</p> : null}
  </article>
);

const SleepBaselineCard: React.FC<{ view: SleepBaselineView }> = ({ view }) => (
  <article className="health-devices-baseline" data-baseline="sleep">
    <div className="health-devices-baseline-head">
      <strong className="health-devices-baseline-title" role="heading" aria-level={3}>
        Сон: база и долг
      </strong>
      <StatusTag tone={BASELINE_TONE[view.status]}>{BASELINE_LABEL[view.status]}</StatusTag>
    </div>
    <dl className="health-devices-figures">
      <div>
        <dt>Средний сон (7 дней)</dt>
        <dd>{view.avgHours != null ? `${formatNumber(view.avgHours)} ч` : '—'}</dd>
      </div>
      <div>
        <dt>Эффективность (≤30 записей)</dt>
        <dd>{view.avgEfficiency != null ? `${formatNumber(view.avgEfficiency)} %` : '—'}</dd>
      </div>
      <div>
        <dt>Долг сна (7 дней)</dt>
        <dd>{view.debt != null ? `${formatNumber(view.debt)} ч` : '—'}</dd>
      </div>
      <div>
        <dt>{view.targetIsReference ? 'Ориентир сна' : 'Цель сна'}</dt>
        <dd>
          {formatNumber(view.targetHours)} ч{view.targetIsReference ? ' (ориентир)' : ''}
        </dd>
      </div>
      <div>
        <dt>Записей сна</dt>
        <dd>{view.n}</dd>
      </div>
      <div>
        <dt>Регулярность (14 дней)</dt>
        <dd>
          {view.regularity
            ? `σ отбоя ${formatNumber(view.regularity.bedtimeStdMin)} мин · σ подъёма ${formatNumber(view.regularity.wakeStdMin)} мин${
                view.regularity.jetlagMin != null ? ` · джетлаг ${formatNumber(view.regularity.jetlagMin)} мин` : ''
              }`
            : '—'}
        </dd>
      </div>
    </dl>
    <p className="health-devices-baseline-note">{view.note}</p>
    {view.lastDate ? (
      <p className="health-devices-hint">
        Последняя ночь в дневнике: {formatIsoDate(view.lastDate)}
        {view.lastNightHours != null ? ` · ${formatNumber(view.lastNightHours)} ч` : ''}
      </p>
    ) : null}
  </article>
);

export const StudioHealthDevicesSection: React.FC<StudioHealthDevicesSectionProps> = ({ onOpenSection }) => {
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
  const bridge = useMemo(() => readBridgeAvailability(), [tick]);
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
            ? 'Синхронизация завершена.'
            : 'Синхронизация недоступна на этой платформе.';
      result = { ok: Boolean(res?.ok), message };
    } catch (err) {
      result = {
        ok: false,
        message: `Ошибка синхронизации: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
    if (mountedRef.current) {
      setSyncResult(result);
      setSyncing(false);
      setTick((t) => t + 1);
    }
  }, [syncing]);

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
      setImportStatus({ tone: 'error', text: 'Файл пуст — выберите файл тренировок.' });
      return;
    }
    const lower = file.name.toLowerCase();
    const isBinaryLike = lower.endsWith('.zip') || lower.endsWith('.fit');
    const limit = isBinaryLike ? BINARY_MAX_BYTES : TEXT_MAX_BYTES;
    if (file.size > limit) {
      setImportStatus({
        tone: 'error',
        text: `Файл слишком большой (>${isBinaryLike ? 60 : 5} МБ) — выберите файл поменьше.`,
      });
      return;
    }
    setImportBusy(true);
    try {
      let result: CardioImportResult;
      let detectedFormat: string;
      if (isBinaryLike) {
        const buffer = await readFileAsBuffer(file);
        detectedFormat = detectCardioFormat(file.name, buffer);
        if (detectedFormat === 'zip') result = await parseCardioZipAsync(buffer);
        else if (detectedFormat === 'fit' || lower.endsWith('.fit')) result = await parseCardioFitAsync(buffer);
        else result = parseCardioImport(file.name, buffer);
      } else {
        const text = await readFileAsText(file);
        detectedFormat = detectCardioFormat(file.name, text);
        result = parseCardioImport(file.name, text);
      }
      const summary = summarizeCardioImport(result);
      if (!result.entries.length) {
        const reason = result.warnings[0] || 'не найдено ни одной тренировки';
        setImportPreview(null);
        setImportStatus({ tone: 'error', text: `Импорт не удался: ${reason}` });
        return;
      }
      setImportPreview({ fileName: file.name, detectedFormat, result, summary });
      setImportStatus({
        tone: 'ok',
        text: `Файл разобран: тренировок — ${summary.workouts} (${summary.formatLabel}). Проверьте итог и сохраните в дневник.`,
      });
    } catch (err) {
      setImportPreview(null);
      setImportStatus({
        tone: 'error',
        text: `Не удалось прочитать файл: ${err instanceof Error ? err.message : String(err)}`,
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
          text: 'Не удалось сохранить импорт: в хранилище недостаточно места. Журнал кардио не изменён.',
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
            ? `Импортировано в дневник кардио: ${added}${skipped > 0 ? ` · дубликаты пропущены: ${skipped}` : ''}.`
            : `Новых записей нет — все ${total} уже есть в дневнике кардио.`,
      });
      setImportPreview(null);
    } catch (err) {
      setImportStatus({
        tone: 'error',
        text: `Ошибка сохранения импорта: ${err instanceof Error ? err.message : String(err)}`,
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
        title="Устройства"
        hint="Health Connect / Apple Health, синхронизация и импорт файлов, последние метрики носимого, личная база HRV и сон-долг."
      />

      <Worksheet
        label="Подключение и синхронизация"
        desc="Нативный мост Capacitor Health, статус платформы и последний синк"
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
                  ? 'доступен'
                  : snapshot.bridge.platform === 'android'
                    ? 'не подключён'
                    : 'только Android'}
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
                  ? 'доступен'
                  : snapshot.bridge.platform === 'ios'
                    ? 'не подключён'
                    : 'только iOS'}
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
              {syncing ? 'Синхронизация…' : 'Синхронизировать'}
            </button>
            <span className="health-devices-sync-meta">
              Платформа: {PLATFORM_LABEL[snapshot.bridge.platform]}
              {snapshot.source ? ` · источник: ${snapshot.source}` : ''}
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
              Мост доступен: {bridge.pluginName || 'Health'}. Синхронизация читает HRV, пульс покоя, сон и шаги за
              последние 24 часа.
            </p>
          ) : (
            <Note tone="warn" source="health-telemetry-bridge">
              {bridge.reason || 'Нативный Health-мост недоступен на этой платформе.'}
            </Note>
          )}
          <p className="health-devices-hint">{PLATFORM_HINT[snapshot.bridge.platform]}</p>
          <p className="health-devices-hint">
            {snapshot.lastSyncAt
              ? `Последняя синхронизация: ${formatDateTime(snapshot.lastSyncAt)}`
              : 'Синхронизаций ещё не было — данных носимого пока нет.'}
          </p>
        </div>
      </Worksheet>

      <Worksheet
        label="Метрики"
        desc="Последнее значение из носимого, дневников веса/давления и сна; пусто → «нет данных», не 0"
      >
        {!hasAnyMetric ? (
          <EmptyState
            title="Данных носимого ещё нет"
            hint="Нажмите «Синхронизировать» в APK или импортируйте файл часов ниже; вес и давление также берутся из дневников профиля."
          />
        ) : (
          <>
            <div className="health-devices-tiles" role="list" aria-label="Последние метрики устройств и дневников">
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
                      <StatusTag tone={CARD_TONE[card.status]}>{CARD_STATUS_LABEL[card.status]}</StatusTag>
                    </div>
                    <div className="health-devices-tile-value">
                      {card.status === 'nodata' ? '—' : card.display || formatNumber(card.value)}
                      {card.status !== 'nodata' && card.unit ? <small>{card.unit}</small> : null}
                    </div>
                    {card.id === 'hrv' && card.baseline != null ? (
                      <div className="health-devices-tile-sub">
                        личная база: {formatNumber(card.baseline)} {card.unit}
                        {card.deltaPct != null ? ` · ${formatPct(card.deltaPct)}` : ''}
                      </div>
                    ) : null}
                    <div className="health-devices-tile-meta">
                      <span>
                        {card.status === 'nodata'
                          ? 'нет данных'
                          : card.date
                            ? formatIsoDate(card.date)
                            : 'дата не указана'}
                      </span>
                      {card.status !== 'nodata' ? <span>{card.source}</span> : null}
                    </div>
                    {series.length >= 2 ? <Sparkline points={series} label={`${card.label}, 14 дней`} /> : null}
                  </article>
                );
              })}
            </div>
            {hasWatchCard ? (
              <Note tone="warn">
                Флаг «отклонение от базы» — только сравнение с вашей личной базой HRV, не диагноз.
              </Note>
            ) : null}
          </>
        )}
      </Worksheet>

      <Worksheet
        label="Сон и HRV база"
        desc="Личная база HRV по истории носимого; сон — 7-дневное среднее, эффективность, долг и регулярность"
      >
        <div className="health-devices-baselines">
          <HrvBaselineCard view={hrvView} />
          <SleepBaselineCard view={sleepView} />
        </div>
        {onOpenSection ? (
          <ActionRow align="between">
            <span className="health-devices-hint">Данные остаются локально: в облако ничего не отправляется.</span>
            <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => onOpenSection('pulse')}>
              К «Пульту здоровья» →
            </button>
          </ActionRow>
        ) : null}
      </Worksheet>

      <Worksheet
        label="Импорт файлов"
        desc="Apple Health export.xml/zip, Garmin FIT/TCX, GPX, CSV, JSON — разбор локально, без сети"
      >
        <div className="health-devices-import">
          <div className="health-devices-import-row">
            <label className="health-devices-file-label">
              <span>{importBusy ? 'Разбираем файл…' : 'Выбрать файл тренировок'}</span>
              <input
                type="file"
                className="health-devices-file-input"
                accept=".fit,.tcx,.gpx,.csv,.json,.zip,.xml"
                aria-label="Файл тренировок для импорта: FIT, TCX, GPX, CSV, JSON, ZIP или Apple Health XML"
                onChange={(e) => {
                  void onFileChange(e);
                }}
                disabled={importBusy}
              />
            </label>
            <span className="health-devices-hint">
              Формат определяется автоматически. Текст — до 5 МБ, ZIP — до 60 МБ. Файл не отправляется в сеть.
            </span>
          </div>

          {importBusy ? (
            <p className="health-devices-status" data-devices-status="import-busy" role="status">
              Разбираем файл…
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
                <span className="health-devices-hint">Формат: {detectedLabel}</span>
              </div>
              <dl className="health-devices-figures">
                <div>
                  <dt>Тренировок</dt>
                  <dd>{importPreview.summary.workouts}</dd>
                </div>
                <div>
                  <dt>Минут всего</dt>
                  <dd>{importPreview.summary.totalMinutes}</dd>
                </div>
                <div>
                  <dt>Ккал всего</dt>
                  <dd>{importPreview.summary.totalKcal}</dd>
                </div>
                <div>
                  <dt>Период</dt>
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
                <ul className="health-devices-warnings" aria-label="Предупреждения разбора файла">
                  {importPreview.summary.warnings.slice(0, 5).map((w, i) => (
                    <li key={`${i}-${w}`}>{w}</li>
                  ))}
                  {importPreview.summary.warnings.length > 5 ? (
                    <li>…и ещё {importPreview.summary.warnings.length - 5}</li>
                  ) : null}
                </ul>
              ) : null}
              <ActionRow>
                <button type="button" className="tstudio-btn" data-kind="primary" onClick={onSaveImport}>
                  Импортировать в дневник кардио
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
                  Отмена
                </button>
              </ActionRow>
            </div>
          ) : null}

          <Note tone="neutral" source="cardio-import.engine">
            Итог разбора показывает формат, число тренировок, минуты, ккал и период. Сохранение идёт в тот же журнал
            кардио, что и импорт из дневника профиля, с пропуском дубликатов.
          </Note>
        </div>
      </Worksheet>

      <Worksheet
        label="Связи метрик"
        desc="Корреляции по дням с лагом 0–3 дня: r Пирсона и число пар; корреляция ≠ причина"
      >
        <StudioHealthCorrelationsCard />
      </Worksheet>
    </div>
  );
};

export default StudioHealthDevicesSection;
