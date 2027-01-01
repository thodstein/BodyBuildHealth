/**
 * StudioHealthPulseSection.tsx — раздел «Пульт» студии «Здоровье» (HS-волна 1).
 *
 * P2 Индекс здоровья 2.0 (кольцо 0–100 + 6 подшкал, тултип-пояснения)
 * P1 Статусы 8 систем организма (6 статусов, «Нет данных» не превращается в норму)
 * P3 «Что изменилось» (лента событий + отметить просмотренным)
 * P4 «Что делать» (3–5 карточек-действий по приоритету)
 * P5 Линза ААС (бейдж + пояснение рядом с данными)
 */
import React, { useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import { getUnifiedHealthEntries, type UnifiedHealthEntry } from '../../../engines/health-diary.engine';
import type { HealthScoreOutput } from '../../../engines/health-score-v2.engine';
import { resolveHealthAasLens } from '../../../engines/studios/health-lens';
import {
  computeSystemStatuses,
  summarizeSystemStatuses,
  HEALTH_SYSTEM_STATUS_LABELS,
  type HealthSystemId,
  type HealthSystemRow,
} from '../../../engines/studios/health-system-status.engine';
import { organsOfHealthSystem } from '../../../engines/studios/health-3d-map';
import {
  buildHealthWatch,
  filterUnseenWatch,
  getHealthWatchSeen,
  markHealthWatchSeen,
  type HealthWatchEvent,
} from '../../../engines/studios/health-watch.engine';
import {
  buildHealthActions,
  dismissHealthAction,
  getDismissedHealthActions,
  restoreHealthActions,
  type HealthAction,
} from '../../../engines/studios/health-actions.engine';
import { buildPreventionPlan } from '../../../engines/studios/prevention-due.engine';
import { computeProfileHealthScore } from '../../../engines/studios/health-pulse.engine';
import {
  EmptyState,
  LedgerTable,
  MetricFigure,
  Note,
  SkeletonLines,
  StageTitle,
  StatusTag,
  Worksheet,
} from './StudioKit';
import { HealthDigestWorksheet, HealthStreaksWorksheet } from './StudioHealthPulseExtras';
import { HealthAssistantWorksheet } from './StudioHealthAssistantWorksheet';
import type { HealthSectionId } from './training-studios';

const HealthOrgan3DLazy = React.lazy(() => import('./HealthOrgan3D').then((m) => ({ default: m.HealthOrgan3D })));

export interface StudioHealthPulseSectionProps {
  onOpenSection?: (section: HealthSectionId) => void;
}

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

const SUBSCALE_LABELS: Array<{ key: keyof HealthScoreOutput['breakdown']; label: string }> = [
  { key: 'pharma', label: 'Фарма-риск' },
  { key: 'labs', label: 'Свежесть анализов' },
  { key: 'nutrition', label: 'Питание' },
  { key: 'training', label: 'Тренировки' },
  { key: 'recovery', label: 'Восстановление' },
  { key: 'bodyComp', label: 'Вес и состав' },
];

function scoreTone(score: number): Tone {
  if (score >= 65) return 'ok';
  if (score >= 45) return 'warn';
  return 'danger';
}

function statusTone(row: HealthSystemRow): Tone {
  if (row.tone === 'muted') return 'neutral';
  if (row.tone === 'ok') return 'ok';
  if (row.tone === 'warn') return 'warn';
  return 'danger';
}

function watchTone(sev: HealthWatchEvent['severity']): Tone {
  if (sev === 'high') return 'danger';
  if (sev === 'warn') return 'warn';
  return 'neutral';
}

function fmtDate(iso?: string): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

export const StudioHealthPulseSection: React.FC<StudioHealthPulseSectionProps> = ({ onOpenSection }) => {
  const linked = useDataLink();
  const [seenTick, setSeenTick] = useState(0);
  const [actionTick, setActionTick] = useState(0);
  const [selectedSystem, setSelectedSystem] = useState<HealthSystemId | null>(null);
  const profileSex: 'male' | 'female' =
    (linked.profile?.settings as { personal?: { sex?: string } } | undefined)?.personal?.sex === 'female'
      ? 'female'
      : 'male';

  const entries = useMemo<UnifiedHealthEntry[]>(() => {
    try {
      return getUnifiedHealthEntries();
    } catch {
      return [];
    }
  }, []);

  const pharma = (linked.profile?.settings as { pharma?: Record<string, unknown> } | undefined)?.pharma;
  const lens = useMemo(
    () => resolveHealthAasLens((pharma || null) as Parameters<typeof resolveHealthAasLens>[0]),
    [pharma],
  );

  const systems = useMemo(
    () => computeSystemStatuses({ labAnalysis: linked.labAnalysis, entries }),
    [linked.labAnalysis, entries],
  );
  const sysSum = summarizeSystemStatuses(systems);

  const prevention = useMemo(
    () => buildPreventionPlan({ labs: linked.labs, phase: String(pharma?.phase || '') }),
    [linked.labs, pharma],
  );
  const overdueItems = prevention.filter((p) => p.state === 'overdue');
  const overdueMarkers = overdueItems.reduce((n, it) => n + (it.markers?.length || 0), 0);

  const watchAll = useMemo(
    () =>
      buildHealthWatch({
        labs: linked.labs,
        labAnalysis: linked.labAnalysis,
        entries,
        overdue: overdueItems.map((it) => ({
          system: it.id,
          name: it.title,
          count: it.markers?.length || 1,
          markers: it.markers || [],
        })),
      }),
    [linked.labs, linked.labAnalysis, entries, overdueItems],
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seen = useMemo(() => getHealthWatchSeen(), [seenTick]);
  const unseen = useMemo(() => filterUnseenWatch(watchAll, seen), [watchAll, seen]);

  const score = useMemo<HealthScoreOutput>(() => computeProfileHealthScore(), []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dismissed = useMemo(() => getDismissedHealthActions(), [actionTick]);
  const actions = useMemo<HealthAction[]>(() => {
    const list = buildHealthActions({
      systems,
      watch: watchAll,
      lens,
      hasLabs: linked.labs.length > 0,
      overdueCount: overdueItems.length,
      overdueMarkers,
    });
    return list.filter((a) => !dismissed.includes(a.id));
  }, [systems, watchAll, lens, linked.labs.length, overdueItems.length, overdueMarkers, dismissed]);

  const ringPct = Math.max(0, Math.min(100, score.overallScore));
  const ringDash = (ringPct / 100) * 326.7;
  const selectedRow = selectedSystem ? systems.find((r) => r.id === selectedSystem) || null : null;
  const selectedTone = selectedRow ? statusTone(selectedRow) : 'neutral';
  const selectedNoteTone: 'neutral' | 'warn' | 'danger' | 'signal' =
    selectedTone === 'warn' || selectedTone === 'danger' || selectedTone === 'signal' ? selectedTone : 'neutral';

  const sysColumns = [
    {
      key: 'system',
      label: 'Система',
      render: (row: HealthSystemRow) => <span className="health-sys-name">{row.label}</span>,
    },
    {
      key: 'status',
      label: 'Статус',
      render: (row: HealthSystemRow) => (
        <StatusTag tone={statusTone(row)}>{HEALTH_SYSTEM_STATUS_LABELS[row.status]}</StatusTag>
      ),
    },
    {
      key: 'detail',
      label: 'Основание',
      render: (row: HealthSystemRow) => <span className="health-sys-detail">{row.detail}</span>,
    },
  ];

  return (
    <div className="health-pulse">
      <StageTitle
        title="Пульт здоровья"
        hint="Индекс, статусы 8 систем, что изменилось и что делать — по вашим данным (анализы, дневник, профиль)."
      />

      <Note tone="signal" source="профиль → фарма">
        <b>Линза ААС: {lens.label}.</b> {lens.detail}
      </Note>

      <Worksheet
        label="Индекс здоровья 2.0"
        desc="0–100: фарма-риск, свежесть анализов, питание, тренировки, восстановление, вес"
      >
        <div className="health-ring-row">
          <div
            className="health-ring"
            role="img"
            aria-label={`Индекс здоровья ${score.overallScore} из 100 — ${score.label}`}
          >
            <svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true" focusable="false">
              <circle className="health-ring-track" cx="60" cy="60" r="52" />
              <circle
                className="health-ring-value"
                cx="60"
                cy="60"
                r="52"
                strokeDasharray={`${ringDash.toFixed(1)} 326.7`}
                transform="rotate(-90 60 60)"
                data-tone={scoreTone(score.overallScore)}
              />
            </svg>
            <div className="health-ring-num">
              {score.overallScore}
              <small>/100</small>
            </div>
          </div>
          <div className="health-ring-side">
            <div className="health-ring-status">
              <StatusTag tone={scoreTone(score.overallScore)}>{score.label}</StatusTag>
            </div>
            <ul className="health-subscales">
              {SUBSCALE_LABELS.map(({ key, label }) => {
                const part = score.breakdown[key];
                const tone = scoreTone(part.score);
                return (
                  <li key={key} className="health-subscale">
                    <span className="health-subscale-l">{label}</span>
                    <span className="health-subscale-bar" aria-hidden="true">
                      <span
                        className="health-subscale-fill"
                        data-tone={tone}
                        style={{ width: `${Math.max(4, Math.min(100, part.score))}%` }}
                      />
                    </span>
                    <span className="health-subscale-v">{part.score}</span>
                    <span className="health-subscale-h">{part.message}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        {score.topIssues.length > 0 ? (
          <p className="health-pulse-issues">
            <b>Тянет вниз:</b> {score.topIssues.slice(0, 3).join(' · ')}
          </p>
        ) : null}
        {score.topWins.length > 0 ? (
          <p className="health-pulse-wins">
            <b>Сильные стороны:</b> {score.topWins.slice(0, 3).join(' · ')}
          </p>
        ) : null}
      </Worksheet>

      <Worksheet
        label={`Статусы систем · ${sysSum.ok} из ${sysSum.total} в норме`}
        desc="Разбор анализов + дневник боли. «Нет данных» — не выдуманная норма; пустые системы не считаются здоровыми"
      >
        <div className="health-sys-metrics">
          <MetricFigure value={sysSum.ok} label="в норме" tone="ok" />
          <MetricFigure
            value={sysSum.attention}
            label="требуют внимания"
            tone={sysSum.attention > 0 ? 'warn' : 'neutral'}
          />
          <MetricFigure value={sysSum.unknown} label="без данных" tone="neutral" />
        </div>
        <LedgerTable<HealthSystemRow>
          columns={sysColumns}
          rows={systems}
          rowKey={(row) => row.id}
          ariaLabel="Статусы 8 систем организма"
        />
      </Worksheet>

      <Worksheet
        label="3D-организм · статусы систем"
        desc="Цвет органа — статус его системы по анализам (не диагноз). Нажмите орган или плитку системы — покажем основание."
      >
        <div className="health-3d-tiles" role="group" aria-label="Системы организма">
          {systems.map((row) => (
            <button
              key={row.id}
              type="button"
              className="health-3d-tile"
              data-health3d-system={row.id}
              data-tone={row.tone}
              aria-pressed={selectedSystem === row.id}
              onClick={() => setSelectedSystem((cur) => (cur === row.id ? null : row.id))}
            >
              <span className="health-3d-tile-label">{row.label}</span>
              <StatusTag tone={statusTone(row)}>{HEALTH_SYSTEM_STATUS_LABELS[row.status]}</StatusTag>
            </button>
          ))}
        </div>
        <React.Suspense fallback={<SkeletonLines lines={3} label="Загрузка 3D-организма" />}>
          <HealthOrgan3DLazy
            systems={systems}
            sex={profileSex}
            selected={selectedSystem}
            onSelect={setSelectedSystem}
          />
        </React.Suspense>
        {selectedRow ? (
          <Note tone={selectedNoteTone} source="разбор анализов и дневник">
            <b>{selectedRow.label}:</b> {HEALTH_SYSTEM_STATUS_LABELS[selectedRow.status]} — {selectedRow.detail}.{' '}
            {(() => {
              const organs = organsOfHealthSystem(selectedRow.id);
              return organs.length > 0
                ? `Органы системы на 3D-модели: ${organs.length}.`
                : 'Отдельного органа у системы нет — статус показан плиткой.';
            })()}
          </Note>
        ) : (
          <Note tone="neutral">
            Выберите орган на 3D-модели или плитку системы — здесь появятся статус и основание.
          </Note>
        )}
      </Worksheet>

      <Worksheet
        label="Что изменилось"
        desc="Маркеры, симптомы, боль, вес и просрочки — только по событиям из ваших данных"
      >
        {watchAll.length === 0 ? (
          <EmptyState
            title="Изменений нет"
            hint="Пока не накопилось данных для сравнения: нужны анализы в двух датах, записи боли/симптомов или вес за 2+ недели."
          />
        ) : (
          <>
            {unseen.length > 0 ? (
              <div className="health-watch-actions">
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="ghost"
                  onClick={() => {
                    markHealthWatchSeen(unseen.map((e) => e.id));
                    setSeenTick((t) => t + 1);
                  }}
                >
                  Отметить просмотренными ({unseen.length})
                </button>
              </div>
            ) : null}
            <ul className="health-watch" aria-label="Лента изменений">
              {watchAll.slice(0, 8).map((ev) => (
                <li
                  key={ev.id}
                  className="health-watch-item"
                  data-new={seen[ev.id] ? 'false' : 'true'}
                  data-severity={ev.severity}
                >
                  <div className="health-watch-head">
                    <StatusTag tone={watchTone(ev.severity)}>{ev.kind.replace(/-/g, ' ')}</StatusTag>
                    <span className="health-watch-title">{ev.title}</span>
                    {ev.date ? <span className="health-watch-date">{fmtDate(ev.date)}</span> : null}
                  </div>
                  <div className="health-watch-detail">{ev.detail}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Worksheet>

      <Worksheet label="Что делать" desc="3–5 действий по приоритету: сдать / пересдать / проверить / открыть">
        {actions.length === 0 ? (
          <>
            <EmptyState
              title="Все действия скрыты"
              hint="Вы скрыли карточки — верните список, чтобы снова видеть приоритетные шаги."
            />
            <button
              type="button"
              className="tstudio-btn"
              data-kind="ghost"
              onClick={() => {
                restoreHealthActions();
                setActionTick((t) => t + 1);
              }}
            >
              Вернуть действия
            </button>
          </>
        ) : (
          <ol className="health-actions" aria-label="Что делать">
            {actions.map((a) => (
              <li key={a.id} className="health-action">
                <div className="health-action-main">
                  <div className="health-action-title">{a.title}</div>
                  <div className="health-action-why">{a.why}</div>
                </div>
                <div className="health-action-btns">
                  {onOpenSection ? (
                    <button
                      type="button"
                      className="tstudio-btn"
                      data-kind="primary"
                      onClick={() => onOpenSection(a.section)}
                    >
                      {a.cta}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="ghost"
                    aria-label={`Скрыть действие: ${a.title}`}
                    onClick={() => {
                      dismissHealthAction(a.id);
                      setActionTick((t) => t + 1);
                    }}
                  >
                    Скрыть
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
        {linked.labs.length === 0 ? (
          <Note tone="warn">
            Анализов ещё нет: индекс и статусы систем опираются на дневник и профиль. Сдайте базовую панель, чтобы
            появились статусы «по анализам».
          </Note>
        ) : null}
      </Worksheet>

      <HealthDigestWorksheet labs={linked.labs} labAnalysis={linked.labAnalysis} />
      <HealthStreaksWorksheet />
      <HealthAssistantWorksheet
        onOpenSection={onOpenSection ? (section: string) => onOpenSection(section as HealthSectionId) : undefined}
      />
    </div>
  );
};

export default StudioHealthPulseSection;
