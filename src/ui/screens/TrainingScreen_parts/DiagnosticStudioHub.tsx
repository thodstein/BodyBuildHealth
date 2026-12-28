/**
 * DiagnosticStudioHub.tsx — единая «Студия диагностики» тренировочного блока.
 *
 * Собирает шесть уже существующих диагностических хабов в одну оболочку:
 *   Маршрут → Кейсы → ББ → ПЛ·Движение → ТА → Стронг → Арм → Армлифтинг.
 *
 * Что здесь есть:
 *  - верхние подвкладки направлений (horizontal scroll, roving focus, 44px);
 *  - «Маршрут»: 6 этапов «диагностика → причина → коррекция → упражнения →
 *    техника → динамика» и матрица направлений с честными заметками о том,
 *    что уже живёт в каждом хабе;
 *  - рельс этапов внутри направления + панель этапа (сводка из движков через
 *    ленивые адаптеры `diagnostic-studio-adapter-*`, без дублей расчётов);
 *  - «Кейсы»: сквозной локальный кейс, ретесты, напоминания, отчёт и импорт;
 *  - переход в нужную внутреннюю вкладку хаба (initialTab) из этапа/панели;
 *  - память последнего раздела и кнопка «Продолжить»;
 *  - обратная совместимость: старые deep-link вкладки TrainingScreen
 *    открывают студию сразу на нужном направлении.
 *
 * Контент и расчёты не дублируются: хабы монтируются лениво и сохраняют свои
 * localStorage-ключи и движки. Студия — навигация, маршрут, этапы и кейс.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ruCount } from '../../../engines/ru-plural';
import type { DiagnosticsHubProps } from './DiagnosticsHub';
import type { BBTab } from './bb-hub-state';
import type { WLTab } from './WLDiagnosticsHub';
import type { SMTab } from './StrongmanDiagnosticsHub';
import type { HubTab } from './arm-hub-shared';
import type { DiagTab } from './ArmliftingDiagnosticsHub';
import {
  DIAG_DIRECTIONS,
  DIAG_DIRECTIONS_BY_ID,
  DIAG_STAGES,
  DIAG_STUDIO_TABS,
  isDiagStudioTab,
  readLastStudioMode,
  saveLastStudioMode,
  stageTabFor,
  stageTabLabelFor,
  studioTabLabel,
  type DiagDirectionId,
  type DiagStageId,
  type DiagStudioTab,
} from './diagnostic-studio-model';
import type { DiagDirectionSnapshot } from './diagnostic-studio-stages';
import { applySnapshotToCase } from './diagnostic-studio-case-sync';
import {
  canPersistDiagCases,
  createDiagCase,
  loadDiagCases,
  upsertDiagCase,
  type DiagnosticCase,
} from './diagnostic-studio-case';
import { loadDirectionSnapshot } from './diagnostic-studio-adapters';
import { openBiomechanicsLab, openExerciseLab, openVideoLabHub } from './diagnostic-studio-links';
import { DiagnosticStageRail } from './DiagnosticStageRail';
import { DiagnosticStagePanel } from './DiagnosticStagePanel';
import { DiagnosticCasesPanel } from './DiagnosticCasesPanel';
import './DiagnosticStudio.css';
import './DiagnosticLab.css';
import './DiagnosticStudioStages.css';

// Хабы грузятся отдельными чанками: открыт только выбранный раздел.
const BBDiagnosticsHub = React.lazy(() => import('./BBDiagnosticsHub').then((m) => ({ default: m.BBDiagnosticsHub })));
const DiagnosticsHub = React.lazy(() => import('./DiagnosticsHub').then((m) => ({ default: m.DiagnosticsHub })));
const WLDiagnosticsHub = React.lazy(() => import('./WLDiagnosticsHub').then((m) => ({ default: m.WLDiagnosticsHub })));
const StrongmanDiagnosticsHub = React.lazy(() =>
  import('./StrongmanDiagnosticsHub').then((m) => ({ default: m.StrongmanDiagnosticsHub })),
);
const ArmDiagnosticsHub = React.lazy(() =>
  import('./ArmDiagnosticsHub').then((m) => ({ default: m.ArmDiagnosticsHub })),
);
const ArmliftingDiagnosticsHub = React.lazy(() =>
  import('./ArmliftingDiagnosticsHub').then((m) => ({ default: m.ArmliftingDiagnosticsHub })),
);

const MOVEMENT_DEFAULT_PROPS: DiagnosticsHubProps = {
  sessions: [],
  tprofile: { weakPoints: [] } as unknown as DiagnosticsHubProps['tprofile'],
  readinessRecovery: 70,
  readinessFatigue: 30,
  mesoWeeks: 12,
  missedSessions: 0,
  currentVolume: 0,
  currentRir: null,
};

export interface DiagnosticStudioHubProps {
  /** Начальный раздел (deep-link из старой вкладки или теста). */
  initialMode?: DiagStudioTab;
  /** Начальный фокус этапа маршрута (необязательно). */
  initialStage?: DiagStageId;
  /** Монотонный id запроса: даже повторный deep-link на тот же раздел сбрасывает студию. */
  requestId?: number;
  /** Живые входы для хаба «ПЛ · Движение» (Диагностика движения). */
  movementProps?: DiagnosticsHubProps;
}

interface OpenEntry {
  id: DiagDirectionId;
  stage: DiagStageId | null;
}

interface SnapshotState {
  loading: boolean;
  snapshot: DiagDirectionSnapshot | null;
  error: string | null;
}

const EMPTY_SNAPSHOT_STATE: SnapshotState = { loading: false, snapshot: null, error: null };

function validStage(value: unknown): DiagStageId | null {
  return DIAG_STAGES.some((s) => s.id === value) ? (value as DiagStageId) : null;
}

function isDirectionMode(mode: DiagStudioTab): mode is DiagDirectionId {
  return mode !== 'overview' && mode !== 'cases';
}

export const DiagnosticStudioHub: React.FC<DiagnosticStudioHubProps> = ({
  initialMode,
  initialStage,
  requestId,
  movementProps,
}) => {
  const safeInitial: DiagStudioTab = initialMode && isDiagStudioTab(initialMode) ? initialMode : 'overview';
  const [mode, setMode] = useState<DiagStudioTab>(safeInitial);
  const [entry, setEntry] = useState<OpenEntry | null>(
    safeInitial !== 'overview' && safeInitial !== 'cases' ? { id: safeInitial, stage: validStage(initialStage) } : null,
  );
  const [stageFocus, setStageFocus] = useState<DiagStageId | null>(validStage(initialStage));
  const [lastMode, setLastMode] = useState<DiagStudioTab | null>(() => readLastStudioMode());
  /** Ручной выбор внутренней вкладки хаба из панели этапа (перекрывает маппинг этапа). */
  const [hubTab, setHubTab] = useState<string | null>(null);
  const [cases, setCases] = useState<DiagnosticCase[]>(() => loadDiagCases());
  const [snapState, setSnapState] = useState<SnapshotState>(EMPTY_SNAPSHOT_STATE);
  const [snapNonce, setSnapNonce] = useState(0);
  const [caseBusy, setCaseBusy] = useState(false);
  const [caseNote, setCaseNote] = useState<string | null>(null);
  const tabRefs = useRef<Partial<Record<DiagStudioTab, HTMLButtonElement | null>>>({});
  const panelRef = useRef<HTMLElement | null>(null);
  const focusPanelAfterOpen = useRef(false);

  // Родитель может прислать новый deep-link, пока студия уже смонтирована.
  // requestId в зависимостях — чтобы повторный запрос на тот же раздел (например,
  // клик по активной пилюле «Студия диагностики» или повторный deep-link после
  // ухода внутри студии на «Маршрут») гарантированно сбросил внутреннее состояние.
  useEffect(() => {
    if (!initialMode || !isDiagStudioTab(initialMode)) return;
    setMode(initialMode);
    setStageFocus(validStage(initialStage));
    setHubTab(null);
    setCaseNote(null);
    setEntry(
      initialMode !== 'overview' && initialMode !== 'cases'
        ? { id: initialMode, stage: validStage(initialStage) }
        : null,
    );
    if (initialMode !== 'overview') {
      saveLastStudioMode(initialMode);
      setLastMode(initialMode);
    }
  }, [initialMode, initialStage, requestId]);

  // Переход из «Маршрута» в направление размонтирует нажатую карточку — переносим
  // фокус на панель, чтобы клавиатурный/скринридерный пользователь не терял контекст.
  useEffect(() => {
    if (!focusPanelAfterOpen.current) return;
    focusPanelAfterOpen.current = false;
    panelRef.current?.focus();
  }, [mode]);

  const remember = useCallback((next: DiagStudioTab) => {
    // «Маршрут» не затирает память последнего направления — иначе кнопка
    // «Продолжить» исчезала бы сразу после возврата в обзор.
    if (next === 'overview') return;
    saveLastStudioMode(next);
    setLastMode(next);
  }, []);

  const selectTab = useCallback(
    (next: DiagStudioTab) => {
      setMode(next);
      setEntry(null);
      setHubTab(null);
      setCaseNote(null);
      remember(next);
    },
    [remember],
  );

  const openDirection = useCallback(
    (id: DiagDirectionId, stage?: DiagStageId | null) => {
      const nextStage = stage ?? null;
      focusPanelAfterOpen.current = true;
      setHubTab(null);
      setCaseNote(null);
      setEntry({ id, stage: nextStage });
      setMode(id);
      if (nextStage) setStageFocus(nextStage);
      remember(id);
    },
    [remember],
  );

  const continueLast = useCallback(() => {
    if (lastMode && lastMode !== 'overview') {
      focusPanelAfterOpen.current = true;
      selectTab(lastMode);
    }
  }, [lastMode, selectTab]);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const order = DIAG_STUDIO_TABS.map((t) => t.id);
    const current = order.indexOf(mode);
    if (current < 0) return;
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % order.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + order.length) % order.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = order.length - 1;
    else return;
    event.preventDefault();
    const nextId = order[next];
    selectTab(nextId);
    tabRefs.current[nextId]?.focus();
  };

  const directionMode = isDirectionMode(mode) ? mode : null;
  const activeMeta = directionMode ? DIAG_DIRECTIONS_BY_ID[directionMode] : null;
  const activeStage: DiagStageId | null = directionMode && entry && entry.id === directionMode ? entry.stage : null;
  const mappedTab = directionMode && activeStage ? stageTabFor(directionMode, activeStage) : undefined;
  const activeEntryTab = hubTab ?? mappedTab;
  const activeStageTabLabel = directionMode && activeStage ? stageTabLabelFor(directionMode, activeStage) : undefined;
  const movementLive = movementProps ?? MOVEMENT_DEFAULT_PROPS;

  // aria-live для смены раздела/этапа (план §6): скринридер слышит, куда перешли.
  const liveText = useMemo(() => {
    if (mode === 'overview') return 'Студия диагностики: маршрут';
    if (mode === 'cases') return 'Студия диагностики: кейсы';
    const title = DIAG_DIRECTIONS_BY_ID[mode]?.title ?? mode;
    const stageLabel = activeStage ? DIAG_STAGES.find((s) => s.id === activeStage)?.label : null;
    return stageLabel ? `${title}: этап ${stageLabel}` : title;
  }, [mode, activeStage]);

  const activeDirectionCase = useMemo(
    () => (directionMode ? (cases.find((c) => c.direction === directionMode && c.status !== 'closed') ?? null) : null),
    [cases, directionMode],
  );

  // Снимок этапа: ленивый адаптер направления (движки — отдельным чанком).
  useEffect(() => {
    if (!directionMode || !activeStage) {
      setSnapState(EMPTY_SNAPSHOT_STATE);
      return;
    }
    let cancelled = false;
    setSnapState({ loading: true, snapshot: null, error: null });
    loadDirectionSnapshot(directionMode, new Date())
      .then((snapshot) => {
        if (!cancelled) setSnapState({ loading: false, snapshot, error: null });
      })
      .catch(() => {
        if (!cancelled) {
          setSnapState({
            loading: false,
            snapshot: null,
            error: 'Не удалось собрать сводку этапа — проверь данные хаба и попробуй обновить.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [directionMode, activeStage, snapNonce]);

  useEffect(() => {
    setCaseNote(null);
  }, [directionMode, activeStage]);

  const toggleStage = useCallback(
    (stage: DiagStageId) => {
      if (!directionMode) return;
      setHubTab(null);
      setEntry((prev) =>
        prev && prev.id === directionMode
          ? { id: directionMode, stage: prev.stage === stage ? null : stage }
          : { id: directionMode, stage },
      );
    },
    [directionMode],
  );

  const openHubTab = useCallback(
    (tabId: string) => {
      if (!directionMode) return;
      setHubTab(tabId);
      setEntry((prev) => (prev && prev.id === directionMode ? prev : { id: directionMode, stage: null }));
    },
    [directionMode],
  );

  const refreshSnapshot = useCallback(() => {
    setSnapState((prev) => ({ ...prev, loading: !!activeStage }));
    setSnapNonce((n) => n + 1);
  }, [activeStage]);

  const saveSnapshotToCase = useCallback(() => {
    if (!directionMode || !snapState.snapshot) return;
    setCaseBusy(true);
    try {
      if (!canPersistDiagCases()) {
        setCaseNote('Хранилище недоступно — кейс не сохранится');
        return;
      }
      const existing = cases.find((c) => c.direction === directionMode && c.status !== 'closed');
      const base = existing ?? createDiagCase(directionMode);
      const next = applySnapshotToCase(base, snapState.snapshot, new Date());
      const list = upsertDiagCase(next);
      setCases(list);
      const saved = loadDiagCases().some((c) => c.id === next.id);
      setCaseNote(
        !saved
          ? 'Не удалось сохранить кейс'
          : existing
            ? 'Кейс обновлён из текущих данных'
            : 'Кейс создан из текущих данных',
      );
    } catch {
      setCaseNote('Не удалось сохранить кейс');
    } finally {
      setCaseBusy(false);
    }
  }, [directionMode, snapState.snapshot, cases]);

  const renderActiveHub = () => {
    if (mode === 'bb') {
      return (
        <BBDiagnosticsHub key={`bb:${activeEntryTab ?? 'default'}`} initialTab={activeEntryTab as BBTab | undefined} />
      );
    }
    if (mode === 'movement') {
      return <DiagnosticsHub key="movement" {...movementLive} />;
    }
    if (mode === 'wl') {
      return (
        <WLDiagnosticsHub key={`wl:${activeEntryTab ?? 'default'}`} initialTab={activeEntryTab as WLTab | undefined} />
      );
    }
    if (mode === 'strongman') {
      return (
        <StrongmanDiagnosticsHub
          key={`strongman:${activeEntryTab ?? 'default'}`}
          initialTab={activeEntryTab as SMTab | undefined}
        />
      );
    }
    if (mode === 'arm') {
      return (
        <ArmDiagnosticsHub
          key={`arm:${activeEntryTab ?? 'default'}`}
          initialTab={activeEntryTab as HubTab | undefined}
        />
      );
    }
    if (mode === 'armlift') {
      return (
        <ArmliftingDiagnosticsHub
          key={`armlift:${activeEntryTab ?? 'default'}`}
          initialTab={activeEntryTab as DiagTab | undefined}
        />
      );
    }
    return null;
  };

  return (
    <div className="diag-studio" data-testid="diagnostic-studio" data-diag-studio="root" data-diag-mode={mode}>
      <div className="ds-sr-only" role="status" aria-live="polite" data-diag-live="1">
        {liveText}
      </div>
      {mode === 'overview' ? (
        <header className="ds-hero">
          <div className="ds-hero-main">
            <div className="ds-hero-icon" aria-hidden="true">
              🧭
            </div>
            <div className="ds-hero-text">
              <div className="ds-eyebrow">ДИАГНОСТИЧЕСКАЯ СТУДИЯ</div>
              <h2 className="ds-title">Студия диагностики</h2>
              <p className="ds-subtitle">
                Один вход в шесть диагностических направлений. Сначала факты, затем причина, затем коррекция — без
                дублей и «чёрных ящиков».
              </p>
              <div className="ds-chips" aria-label="Сводка студии">
                <span className="ds-chip">6 направлений</span>
                <span className="ds-chip">6 этапов маршрута</span>
                {cases.length ? <span className="ds-chip">кейсов: {cases.length}</span> : null}
                <span className="ds-chip ds-chip--quiet">офлайн · данные на устройстве</span>
              </div>
            </div>
          </div>
          {lastMode && lastMode !== 'overview' ? (
            <div className="ds-hero-actions">
              <button type="button" className="ds-btn ds-btn--primary" data-diag="continue" onClick={continueLast}>
                Продолжить: {studioTabLabel(lastMode)}
              </button>
            </div>
          ) : null}
        </header>
      ) : (
        <div className="ds-crumb" data-diag="crumb">
          <button
            type="button"
            className="ds-btn ds-btn--ghost"
            data-diag="to-route"
            onClick={() => selectTab('overview')}
          >
            ← Маршрут
          </button>
          <div className="ds-crumb-text">
            <span className="ds-eyebrow">СТУДИЯ ДИАГНОСТИКИ</span>
            <span className="ds-crumb-title">
              {activeMeta ? (
                <>
                  {activeMeta.icon} {activeMeta.title}
                </>
              ) : (
                <>🗂️ Кейсы</>
              )}
            </span>
          </div>
          {activeMeta ? (
            <div className="ds-crumb-meta">
              <span className="ds-chip ds-chip--quiet">
                {ruCount(activeMeta.tabs.length, ['модуль', 'модуля', 'модулей'])}
              </span>
              {activeStageTabLabel ? <span className="ds-chip">этап → {activeStageTabLabel}</span> : null}
            </div>
          ) : null}
        </div>
      )}

      <div className="ds-tabs" role="tablist" aria-label="Разделы студии диагностики" onKeyDown={handleTabKeyDown}>
        {DIAG_STUDIO_TABS.map((t) => {
          const active = mode === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={`diag-studio-tab-${t.id}`}
              aria-selected={active}
              aria-controls={active ? `diag-studio-panel-${t.id}` : undefined}
              tabIndex={active ? 0 : -1}
              className={`ds-tab ${active ? 'ds-tab--active' : ''}`}
              data-diag-tab={t.id}
              data-active={active ? '1' : '0'}
              onClick={() => selectTab(t.id)}
            >
              <span aria-hidden="true">{t.icon}</span> {t.label}
            </button>
          );
        })}
      </div>

      {mode === 'overview' ? (
        <section
          ref={(el) => {
            panelRef.current = el;
          }}
          className="ds-overview"
          role="tabpanel"
          id="diag-studio-panel-overview"
          aria-labelledby="diag-studio-tab-overview"
          tabIndex={-1}
          data-diag-panel="overview"
        >
          <div className="ds-card ds-chain-card">
            <div className="ds-section-head">
              <div>
                <h3 className="ds-h3">Маршрут: от факта к действию</h3>
                <p className="ds-hint">
                  Нажми этап, чтобы подсветить его во всех направлениях. Внутри карточек — только то, что уже
                  реализовано.
                </p>
              </div>
              {stageFocus ? (
                <button
                  type="button"
                  className="ds-btn ds-btn--soft"
                  data-diag="clear-stage"
                  onClick={() => setStageFocus(null)}
                >
                  Сбросить этап
                </button>
              ) : null}
            </div>
            <div className="ds-chain" role="group" aria-label="Этапы диагностического маршрута">
              {DIAG_STAGES.map((stage) => {
                const active = stageFocus === stage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    className={`ds-stage ${active ? 'ds-stage--active' : ''}`}
                    aria-pressed={active}
                    data-diag-stage={stage.id}
                    data-active={active ? '1' : '0'}
                    onClick={() => setStageFocus((prev) => (prev === stage.id ? null : stage.id))}
                  >
                    <span className="ds-stage-top">
                      <span className="ds-stage-num">{stage.num}</span>
                      <span className="ds-stage-icon" aria-hidden="true">
                        {stage.icon}
                      </span>
                    </span>
                    <span className="ds-stage-label">{stage.label}</span>
                    <span className="ds-stage-short">{stage.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ds-dirs-head">
            <div>
              <h3 className="ds-h3">Направления</h3>
              <p className="ds-hint">
                Шесть рабочих пространств под своими задачами. Внутренние вкладки и сохранённые данные остались
                прежними.
              </p>
            </div>
            <span className="ds-count" aria-label={`Направлений: ${DIAG_DIRECTIONS.length}`}>
              {DIAG_DIRECTIONS.length}
            </span>
          </div>

          <div className="ds-dirs">
            {DIAG_DIRECTIONS.map((dir, dirIndex) => {
              const ctaTab = stageTabFor(dir.id, stageFocus);
              const ctaLabel = stageFocus
                ? ctaTab
                  ? `Открыть: ${stageTabLabelFor(dir.id, stageFocus)}`
                  : `Открыть: ${dir.title}`
                : 'Открыть направление';
              return (
                <article
                  key={dir.id}
                  className={`ds-card ds-dir ${stageFocus ? 'ds-dir--focused' : ''}`}
                  data-diag-direction={dir.id}
                >
                  <div className="ds-dir-head">
                    <div className="ds-dir-icon" aria-hidden="true">
                      {dir.icon}
                    </div>
                    <div className="ds-dir-title-wrap">
                      <div className="ds-dir-meta">
                        <span className="ds-dir-code">LAB-{String(dirIndex + 1).padStart(2, '0')}</span>
                        <span className="ds-dir-badge">
                          {ruCount(dir.tabs.length, ['модуль', 'модуля', 'модулей'])}
                        </span>
                      </div>
                      <h4 className="ds-dir-title">{dir.title}</h4>
                      <p className="ds-dir-short">{dir.short}</p>
                    </div>
                  </div>
                  <div className="ds-route-grid" role="group" aria-label={`Этапы: ${dir.title}`}>
                    {DIAG_STAGES.map((stage) => {
                      const note = dir.notes[stage.id];
                      const tabLabel = stageTabLabelFor(dir.id, stage.id);
                      const highlighted = stageFocus === stage.id;
                      return (
                        <button
                          key={stage.id}
                          type="button"
                          className={`ds-cell ${highlighted ? 'ds-cell--focus' : ''}`}
                          data-diag-cell={stage.id}
                          data-active={highlighted ? '1' : '0'}
                          aria-label={`${dir.title} · ${stage.label}: ${note}. Открыть`}
                          onClick={() => openDirection(dir.id, stage.id)}
                        >
                          <span className="ds-cell-head">
                            <span className="ds-cell-step">{stage.num}</span>
                            <span className="ds-cell-label">{stage.label}</span>
                            {tabLabel && tabLabel !== stage.label ? (
                              <span className="ds-cell-tab">{tabLabel}</span>
                            ) : null}
                          </span>
                          <span className="ds-cell-note">{note}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="ds-dir-foot">
                    <button
                      type="button"
                      className="ds-btn ds-btn--card ds-btn--wide"
                      data-diag-cta={dir.id}
                      onClick={() => openDirection(dir.id, stageFocus)}
                    >
                      {ctaLabel} <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="ds-note" role="note">
            <span aria-hidden="true">🛡️</span>
            <span>
              Студия помогает разобрать движение и нагрузку, но не ставит диагноз и не заменяет врача. Красные флаги,
              острая боль, травма или неврологические симптомы — повод остановиться и обратиться к специалисту.
            </span>
          </div>
        </section>
      ) : mode === 'cases' ? (
        <section
          ref={(el) => {
            panelRef.current = el;
          }}
          className="ds-workspace ds-workspace--cases"
          role="tabpanel"
          id="diag-studio-panel-cases"
          aria-labelledby="diag-studio-tab-cases"
          tabIndex={-1}
          data-diag-panel="cases"
        >
          <DiagnosticCasesPanel
            cases={cases}
            onChange={setCases}
            onOpenDirection={(dir, stage) => openDirection(dir, stage ?? null)}
            initialDirection={DIAG_DIRECTIONS[0]?.id ?? 'bb'}
          />
        </section>
      ) : (
        <section
          ref={(el) => {
            panelRef.current = el;
          }}
          className="ds-workspace"
          role="tabpanel"
          id={`diag-studio-panel-${mode}`}
          aria-labelledby={`diag-studio-tab-${mode}`}
          tabIndex={-1}
          data-diag-panel={mode}
        >
          <div className="ds-note ds-note--compact" role="note" data-diag="safety-note">
            <span aria-hidden="true">🛡️</span>
            <span>
              Скрининг и разбор — не диагноз. Красные флаги, острая боль, травма или неврологические симптомы —
              остановиться и обратиться к врачу.
            </span>
          </div>
          {directionMode ? (
            <DiagnosticStageRail direction={directionMode} activeStage={activeStage} onSelect={toggleStage} />
          ) : null}
          {directionMode && activeStage ? (
            <DiagnosticStagePanel
              direction={directionMode}
              stage={activeStage}
              snapshot={snapState.snapshot}
              loading={snapState.loading}
              error={snapState.error}
              onRefresh={refreshSnapshot}
              onClose={() => toggleStage(activeStage)}
              onOpenTab={openHubTab}
              onOpenExercise={(exerciseId) => {
                openExerciseLab(exerciseId);
              }}
              onOpenBiomechanics={openBiomechanicsLab}
              onOpenVideo={openVideoLabHub}
              caseId={activeDirectionCase?.id ?? null}
              onSaveToCase={saveSnapshotToCase}
              caseBusy={caseBusy}
              caseNote={caseNote}
              onOpenCases={() => selectTab('cases')}
            />
          ) : null}
          <React.Suspense
            fallback={
              <div className="ds-loading" role="status" data-diag="loading">
                Загрузка модуля диагностики…
              </div>
            }
          >
            {renderActiveHub()}
          </React.Suspense>
        </section>
      )}
    </div>
  );
};

export default DiagnosticStudioHub;
