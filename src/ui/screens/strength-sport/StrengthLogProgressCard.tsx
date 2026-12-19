/**
 * StrengthLogProgressCard.tsx — прогресс по журналу сессий ТА/стронга (волна 8).
 * Переиспользует buildLogProgress (sessionLogAnalytics/cycleReport/sessionSummary/Эпли);
 * данные только из локального he_ss_session_log_v1; kit-контролы, без hostile-API.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  formatSessionAnalyticsText,
  loadSessionLog,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  buildLogProgress,
  formatLogProgressText,
} from '../../../engines/strength-sport/strength-sport-log-progress.engine';
import {
  exportLogProgressCsv,
  printLogProgressHtml,
  type LogProgressPrintOutcome,
} from '../../../engines/strength-sport/strength-sport-log-export.engine';
import { ACCENT, Badge, BTN_SMALL, SectionCard, SESSION_TAG_RU, TEXT_3 } from './StrengthUI';
import { copyText } from './clipboard';

/** Подсказка disabled-кнопок экспорта, когда журнал пуст (нет факта для отчёта). */
const LOG_PROGRESS_EMPTY_HINT = 'Журнал пуст — нет факта для отчёта';

/** Теги сессий, которых ещё нет в SESSION_TAG_RU (карта волны 15 дополняется безопасно). */
const SESSION_TAG_RU_FALLBACK: Record<string, string> = {
  cond_day: 'Кондиция',
  mock_meet: 'Mock-старт',
  jerk_day: 'Толчок',
};

/** Русская подпись тега сессии; неизвестный тег печатается как есть. */
function sessionTagLabel(tag: string | undefined | null): string {
  if (!tag) return '';
  const map = { ...SESSION_TAG_RU_FALLBACK, ...SESSION_TAG_RU };
  return map[tag] ?? tag;
}

/** Конечное число из отчёта или «—» (null/undefined/NaN не печатаем как 0). */
function numOrDash(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : '—';
}

/** Adherence из отчёта или «—». */
function adherenceText(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${v}%` : '—';
}

/** Компактная «план/факт» по неделе лифта; пусто, если движок не отдал новые поля. */
function weekPlanFactText(w: any): string {
  if (!w || !('plannedSets' in w || 'adherencePct' in w || 'doneTonnageKg' in w)) return '';
  const plannedRaw = w.plannedSets;
  const hasPlan = typeof plannedRaw === 'number' && Number.isFinite(plannedRaw) && plannedRaw > 0;
  const planTxt = hasPlan ? String(plannedRaw) : '—';
  return ` · план ${planTxt} / факт ${numOrDash(w.attempts)} · adherence ${adherenceText(w.adherencePct)}`;
}

/** Строка плана по лифту: «план N сетов / T кг · факт K сетов / F кг · adherence P%». */
function liftPlanFactText(l: {
  plannedSets?: number | null;
  plannedTonnageKg?: number | null;
  attempts?: number | null;
  doneTonnageKg?: number | null;
  adherencePct?: number | null;
}): string {
  const hasPlan = typeof l.plannedSets === 'number' && Number.isFinite(l.plannedSets) && l.plannedSets > 0;
  const planSets = hasPlan ? String(l.plannedSets) : '—';
  const planTonnage = hasPlan ? numOrDash(l.plannedTonnageKg) : '—';
  return `план ${planSets} сетов / ${planTonnage} кг · факт ${numOrDash(l.attempts)} сетов / ${numOrDash(l.doneTonnageKg)} кг · adherence ${adherenceText(l.adherencePct)}`;
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.45,
};

const entryStyle: React.CSSProperties = {
  border: '0.5px solid rgba(84,84,88,0.34)',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  background: 'rgba(58,58,60,0.30)',
};

const lineStyle: React.CSSProperties = {
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
};

const subHeadingStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: '#fff',
  lineHeight: 1.3,
};

const badgeStyle: React.CSSProperties = {
  fontSize: 10,
  padding: '3px 8px',
  lineHeight: 1.3,
};

export interface StrengthLogProgressCardProps {
  plan: StrengthSportPlan | null | undefined;
  /** Явные логи (тесты/родитель); undefined → читает loadSessionLog() и обновляет по кнопке. */
  logs?: SSessionSetLog[];
  /** Вызывается по «🔄 Обновить» — родитель перечитывает controlled logs (sessionLogs). */
  onRefresh?: () => void;
  onOpenRunner?: () => void;
  defaultOpen?: boolean;
}

export const StrengthLogProgressCard: React.FC<StrengthLogProgressCardProps> = ({
  plan,
  logs,
  onRefresh,
  onOpenRunner,
  defaultOpen = false,
}) => {
  const [tick, setTick] = React.useState(0);
  const [copyStatus, setCopyStatus] = React.useState<{ ok: boolean; label: 'report' | 'analytics' } | null>(null);
  const copySeqRef = React.useRef(0);
  const [exportStatus, setExportStatus] = React.useState<
    { ok: boolean; kind: 'csv' } | { ok: boolean; kind: 'print'; outcome: LogProgressPrintOutcome } | null
  >(null);
  const exportSeqRef = React.useRef(0);
  const resolvedLogs = React.useMemo<SSessionSetLog[]>(() => {
    if (logs !== undefined) return logs;
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
  }, [logs, tick]);

  const report = React.useMemo(() => buildLogProgress(plan ?? null, resolvedLogs), [plan, resolvedLogs]);
  const analytics = report?.analytics;
  const hasLogs = !!(report && report.hasLogs);
  const summary =
    !report || !report.hasLogs
      ? 'журнал пуст'
      : `${analytics!.totalSets} сетов · make ${analytics!.makePct != null ? `${analytics!.makePct}%` : '—'}`;

  const handleCopyReport = async () => {
    const seq = ++copySeqRef.current;
    const ok = await copyText(formatLogProgressText(report));
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ ok, label: 'report' });
  };

  const handleCopyAnalytics = async () => {
    const seq = ++copySeqRef.current;
    const text = formatSessionAnalyticsText(plan ?? null, resolvedLogs);
    const ok = text ? await copyText(text) : false;
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ ok, label: 'analytics' });
  };

  const handleExportCsv = async () => {
    if (!plan || !report || !report.hasLogs) return;
    const seq = ++exportSeqRef.current;
    const ok = await exportLogProgressCsv(plan, report);
    if (seq !== exportSeqRef.current) return;
    setExportStatus({ ok, kind: 'csv' });
  };

  const handlePrintReport = async () => {
    if (!plan || !report || !report.hasLogs) return;
    const seq = ++exportSeqRef.current;
    const res = await printLogProgressHtml(plan, report, formatLogProgressText(report));
    if (seq !== exportSeqRef.current) return;
    setExportStatus({ ok: res.ok, kind: 'print', outcome: res.outcome });
  };

  return (
    <div data-ss="log-progress">
      <SectionCard
        icon="📈"
        title="Прогресс по журналу"
        subtitle="make/miss · e1RM/PR · объём 7д · последние сессии"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={summary}
      >
        <div style={cardStyle}>
          {!report || !report.hasLogs ? (
            <div data-ss="log-progress-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              Журнал сессий пуст — отметьте подходы в «Тренировке» (данные только на устройстве).
            </div>
          ) : (
            <>
              <div
                data-ss="log-progress-total"
                role="status"
                aria-live="polite"
                style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.45 }}
              >
                Сетов: {analytics!.madeSets}/{analytics!.totalSets} · make{' '}
                {analytics!.makePct != null ? `${analytics!.makePct}%` : '—'} · PR: {report.totalPrs}
              </div>

              <div data-ss="log-progress-plan-fact" style={lineStyle}>
                {`План vs факт: сеты ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%) · тоннаж ${report.totals.tonnageDoneKg}/${report.totals.tonnagePlannedKg} кг · сделано ${report.totals.madeSets} (${report.totals.madePct}%)`}
              </div>

              <div data-ss="log-progress-weeks" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={subHeadingStyle}>План vs факт по неделям</div>
                {report.weeks.map((w) => (
                  <div key={w.week} data-ss="log-progress-week" data-week={w.week} style={entryStyle}>
                    <div
                      role="progressbar"
                      aria-label={`Выполнение недели ${w.week}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={w.donePct}
                      style={{
                        height: 8,
                        background: 'rgba(255,255,255,0.08)',
                        borderRadius: 999,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: 8,
                          width: `${Math.min(100, Math.max(0, w.donePct))}%`,
                          background: ACCENT,
                          borderRadius: 999,
                        }}
                      />
                    </div>
                    <div style={lineStyle}>
                      {w.doneSets > 0
                        ? `Нед ${w.week}: ${w.doneSets}/${w.plannedSets} сетов (${w.donePct}%) · make ${w.madePct}% · тоннаж ${w.tonnageDoneKg}/${w.tonnagePlannedKg} кг · e1RM ${w.bestE1rmKg > 0 ? `${w.bestE1rmKg} кг` : '—'}`
                        : `Нед ${w.week}: 0/${w.plannedSets} сетов · нет записей в журнале`}
                    </div>
                  </div>
                ))}
              </div>

              <div data-ss="log-progress-7d" style={lineStyle}>
                Объём 7д: {analytics!.recent7dVolumeKg} кг · ранее: {analytics!.prev7dVolumeKg} кг
                {analytics!.volumeDeltaPct != null
                  ? ` · Δ ${analytics!.volumeDeltaPct}%`
                  : ' · нет данных за прошлые 7д'}
              </div>

              <div data-ss="log-progress-bands" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {report.bands
                  .filter((b) => b.attempts > 0)
                  .map((b) => (
                    <span key={b.band} data-ss="log-progress-band" data-band={b.band}>
                      <Badge style={badgeStyle}>
                        {b.band}: {b.made}/{b.attempts}
                        {b.makePct != null ? ` · ${b.makePct}%` : ''}
                      </Badge>
                    </span>
                  ))}
              </div>

              {report.lifts.length > 0 && (
                <div data-ss="log-progress-lifts" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>По лифтам</div>
                  {report.lifts.map((l) => (
                    <div key={l.exerciseId} data-ss="log-progress-lift" data-ex={l.exerciseId} style={entryStyle}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>
                        {l.exerciseName}
                      </div>
                      <div style={lineStyle}>
                        Сделано: {l.made}/{l.attempts} · make {l.makePct != null ? `${l.makePct}%` : '—'}
                      </div>
                      <div style={lineStyle}>
                        Лучший e1RM: {l.bestE1rmKg > 0 ? `${l.bestE1rmKg} кг (Эпли)` : '—'} · лучший вес:{' '}
                        {l.bestWeightKg > 0 ? `${l.bestWeightKg} кг` : '—'}
                      </div>
                      {l.byWeek.length > 0 && (
                        <div data-ss="log-progress-lift-weeks" style={lineStyle}>
                          {'По неделям: '}
                          {l.byWeek.map((w, i) => (
                            <React.Fragment key={w.week}>
                              {i > 0 ? ' · ' : null}
                              <span data-ss="log-progress-lift-week" data-week={w.week}>
                                {`нед ${w.week} — ${w.bestE1rmKg > 0 ? `${w.bestE1rmKg} кг` : '—'}${weekPlanFactText(w)}`}
                              </span>
                            </React.Fragment>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {report.lifts.length > 0 && (
                <div data-ss="log-progress-adherence" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>Adherence по лифтам (план vs факт)</div>
                  {report.lifts.map((l) => (
                    <div
                      key={l.exerciseId}
                      data-ss="log-progress-adherence-row"
                      data-ex={l.exerciseId}
                      data-adherence={
                        typeof l.adherencePct === 'number' && Number.isFinite(l.adherencePct)
                          ? String(l.adherencePct)
                          : undefined
                      }
                      style={entryStyle}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.35 }}>
                        {l.exerciseName}
                      </div>
                      <div style={lineStyle}>{liftPlanFactText(l)}</div>
                    </div>
                  ))}
                </div>
              )}

              {report.prEvents.length > 0 && (
                <div data-ss="log-progress-prs" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>Личные рекорды (e1RM)</div>
                  {report.prEvents.map((p, i) => (
                    <div
                      key={`${p.week}:${p.exerciseId}:${p.e1rmKg}:${i}`}
                      data-ss="log-progress-pr"
                      data-week={p.week}
                      data-ex={p.exerciseId}
                      style={entryStyle}
                    >
                      {`Нед ${p.week} · ${p.exerciseName}: e1RM ${p.e1rmKg} кг (было ${p.prevBestKg > 0 ? `${p.prevBestKg} кг` : '—'})`}
                    </div>
                  ))}
                </div>
              )}

              {report.sessions.length > 0 && (
                <div data-ss="log-progress-sessions" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>Последние сессии</div>
                  {report.sessions.map((s) => (
                    <div
                      key={`${s.week}:${s.day}`}
                      data-ss="log-progress-session"
                      data-week={s.week}
                      data-day={s.day}
                      style={entryStyle}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.35 }}>
                        Нед {s.week} · день {s.day}
                        {s.date ? ` · ${s.date}` : ''}
                        {s.sessionTag ? ` · ${sessionTagLabel(s.sessionTag)}` : ''}
                      </div>
                      <div style={lineStyle}>
                        Сеты: {s.loggedSets}/{s.plannedSets} ({s.completionPct}%) · сделано {s.madeSets} · тоннаж{' '}
                        {s.volumeKg} кг
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {report.warnings.length > 0 && (
                <div
                  data-ss="log-progress-advisories"
                  role="status"
                  aria-live="polite"
                  style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                >
                  {report.warnings.map((w, i) => (
                    <div
                      key={i}
                      data-ss="log-progress-advisory"
                      style={{ fontSize: 11, color: '#ff9f0a', lineHeight: 1.45 }}
                    >
                      ⚠ {w}
                    </div>
                  ))}
                </div>
              )}

              <div data-ss="log-progress-note" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
                {report.note}
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-ss="log-progress-refresh"
              onClick={() => {
                setTick((t) => t + 1);
                onRefresh?.();
              }}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              🔄 Обновить
            </button>
            <button
              type="button"
              data-ss="log-progress-copy"
              onClick={() => void handleCopyReport()}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              📋 Копировать отчёт
            </button>
            <button
              type="button"
              data-ss="log-progress-copy-analytics"
              onClick={() => void handleCopyAnalytics()}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              📋 Копировать аналитику
            </button>
            <button
              type="button"
              data-ss="log-progress-csv"
              aria-label="Экспортировать CSV план vs факт"
              title={hasLogs ? undefined : LOG_PROGRESS_EMPTY_HINT}
              disabled={!hasLogs}
              onClick={() => void handleExportCsv()}
              style={{ ...BTN_SMALL, minHeight: 44, opacity: hasLogs ? 1 : 0.5 }}
            >
              ⤓ CSV план vs факт
            </button>
            <button
              type="button"
              data-ss="log-progress-print"
              aria-label="Печать или PDF план vs факт"
              title={hasLogs ? undefined : LOG_PROGRESS_EMPTY_HINT}
              disabled={!hasLogs}
              onClick={() => void handlePrintReport()}
              style={{ ...BTN_SMALL, minHeight: 44, opacity: hasLogs ? 1 : 0.5 }}
            >
              ⎙ Печать/PDF план vs факт
            </button>
            {onOpenRunner && (
              <button
                type="button"
                data-ss="log-progress-open-runner"
                onClick={onOpenRunner}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                🏋 К тренировке
              </button>
            )}
          </div>
          {copyStatus && (
            <div
              data-ss="log-progress-copy-status"
              data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {copyStatus.ok
                ? copyStatus.label === 'analytics'
                  ? 'Скопировано: аналитика сессий'
                  : 'Скопировано: отчёт прогресса'
                : 'Не удалось скопировать — буфер недоступен'}
            </div>
          )}
          {exportStatus && (
            <div
              data-ss="log-progress-export-status"
              data-export-ok={exportStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: exportStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {exportStatus.kind === 'csv'
                ? exportStatus.ok
                  ? 'CSV сохранён'
                  : 'Не удалось сохранить CSV'
                : exportStatus.outcome === 'copied'
                  ? 'Печать не открыта — отчёт скопирован в буфер'
                  : exportStatus.ok
                    ? 'Печать открыта'
                    : 'Не удалось открыть печать'}
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
};
