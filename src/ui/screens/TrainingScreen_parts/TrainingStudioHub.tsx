/** TrainingStudioHub.tsx — оболочка 5 новых студий зоны «Интеллект тренировки».
 *
 * Каркас «Тренировочный журнал мастера» (§5): шапка с h1/линейкой показаний,
 * оглавление разделов (desktop sticky / mobile underline-tabs), обзор только
 * у «Студии нагрузки», ленивый монтаж и keep-alive разделов в сессии, память
 * последнего раздела (`he_studio_nav_v1`), roving focus/ARIA.
 *
 * Внутренние экраны-хабы грузятся лениво; расчёты/ключи принадлежат им.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  sectionsOfStudio,
  studioById,
  type StudioId,
  type StudioSectionDef,
  type StudioSectionId,
} from './training-studios';
import type { TrainingOpenTabDivision } from './training-open-tab';
import { getDisabledModules, sectionModuleId, subscribeModules } from '../../../engines/studios/modules';
import { pick, useLocale } from '../../../data/interactions-labels';
import { collectIntelSignals, readHubBadgeMap } from '../../../engines/pro/intel-signals.engine';
import { readHealthPulseSync } from '../../../engines/studios/health-pulse.engine';
import { InfoErrorBoundary } from '../../components/InfoErrorBoundary';
import { EmptyState, SkeletonLines } from './StudioKit';
import './TrainingStudio.css';

const NAV_KEY = 'he_studio_nav_v1';

const UnifiedIntelligenceHub = React.lazy(() =>
  import('./UnifiedIntelligenceHub').then((m) => ({ default: m.UnifiedIntelligenceHub })),
);
const StrengthAnalysisHub = React.lazy(() =>
  import('./StrengthAnalysisHub').then((m) => ({ default: m.StrengthAnalysisHub })),
);
const VolumeHub = React.lazy(() => import('./VolumeHub').then((m) => ({ default: m.VolumeHub })));
const QualityHub = React.lazy(() => import('./QualityHub').then((m) => ({ default: m.QualityHub })));
const PeriodizationHub = React.lazy(() => import('./PeriodizationHub').then((m) => ({ default: m.PeriodizationHub })));
const ExerciseLabMerged = React.lazy(() => import('./ExerciseLabMerged'));
const TempoTab = React.lazy(() => import('./TempoTab').then((m) => ({ default: m.TempoTab })));
const JointMasterCard = React.lazy(() => import('./JointMasterCard').then((m) => ({ default: m.JointMasterCard })));
const StudioRecoveryMetabolicSection = React.lazy(() => import('./StudioRecoveryMetabolicSection'));
const StudioProteinKidneySection = React.lazy(() => import('./StudioProteinKidneySection'));
const StudioPeriMealSection = React.lazy(() => import('./StudioPeriMealSection'));
const MixHub = React.lazy(() => import('./MixHub').then((m) => ({ default: m.MixHub })));
// HS-волна 1: 7-я студия «Здоровье» — 5 разделов (пульт/анализы/тело/БАД/профилактика)
const StudioHealthPulseSection = React.lazy(() => import('./StudioHealthPulseSection'));
const StudioHealthLabsSection = React.lazy(() => import('./StudioHealthLabsSection'));
const StudioHealthBodySection = React.lazy(() => import('./StudioHealthBodySection'));
const StudioHealthSuppsSection = React.lazy(() => import('./StudioHealthSuppsSection'));
const StudioHealthPreventionSection = React.lazy(() => import('./StudioHealthPreventionSection'));
// HS-волна 2–3: разделы «Динамика», «Визит и документы», «Устройства» (D1–D4, V1–V3, W1–W3)
const StudioHealthDynamicsSection = React.lazy(() => import('./StudioHealthDynamicsSection'));
const StudioHealthVisitSection = React.lazy(() => import('./StudioHealthVisitSection'));
const StudioHealthDevicesSection = React.lazy(() => import('./StudioHealthDevicesSection'));
// JT: раздел «Триггерные точки» студии «Суставы» (миофасциальная боль, 7 вкладок)
const StudioTriggerPoints = React.lazy(() => import('./StudioTriggerPoints'));
// JT W10: раздел «Движение» студии «Суставы» (3D-анализ по видео, OpenCap-подход)
const StudioMovement = React.lazy(() => import('./StudioMovement'));

type StudioSectionOrOverview = StudioSectionId | 'overview';

function readNavMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(NAV_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeNavMap(studio: StudioId, section: string): void {
  try {
    const next = { ...readNavMap(), [studio]: section };
    localStorage.setItem(NAV_KEY, JSON.stringify(next));
  } catch {
    /* приватный режим/квота — навигация продолжает работать в памяти */
  }
}

function isNavigableSection(
  _studioId: StudioId,
  section: string | undefined,
  visible: StudioSectionDef[],
): section is StudioSectionId {
  if (!section) return false;
  return visible.some((s) => s.id === section);
}

function resolveInitialSection(
  studioId: StudioId,
  explicit: string | undefined,
  memory: Record<string, string>,
  visible: StudioSectionDef[],
): StudioSectionOrOverview {
  if (isNavigableSection(studioId, explicit, visible)) return explicit;
  if (studioId === 'load' && explicit === 'overview') return 'overview';
  const remembered = memory[studioId];
  if (isNavigableSection(studioId, remembered, visible)) return remembered;
  if (studioId === 'load' && remembered === 'overview') return 'overview';
  if (visible.length === 0) return 'overview';
  if (studioId === 'load' && !explicit && !remembered) return 'overview';
  return visible[0].id;
}

export interface TrainingStudioHubProps {
  studioId: StudioId;
  initialSection?: string;
  initialMode?: string;
  initialAnchor?: string;
  focus?: string;
  requestId?: number;
  division?: TrainingOpenTabDivision;
  readinessRecovery?: number;
  onExit?: () => void;
  onBuildPlan?: () => void;
  onOpenTool?: (tab: string, opts?: { division?: TrainingOpenTabDivision }) => void;
  /** Переход во внешний экран приложения по id (например `support-calculator` из «БАД и препараты»). */
  onNavigate?: (tab: string) => void;
  onSectionChange?: (section: string) => void;
  /** Тестовый/внешний override сигналов (иначе читаются локальные данные). */
  initialTick?: number;
}

function Reading({ label, value, unit }: { label: string; value: React.ReactNode; unit?: string }) {
  return (
    <div className="tstudio-reading">
      <div className="tstudio-reading-k">{label}</div>
      <div className="tstudio-reading-v">
        {value}
        {unit ? <small>{unit}</small> : null}
      </div>
    </div>
  );
}

function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  return digits > 0 ? n.toFixed(digits) : String(Math.round(n));
}

export const TrainingStudioHub: React.FC<TrainingStudioHubProps> = ({
  studioId,
  initialSection,
  initialMode,
  initialAnchor,
  focus,
  requestId = 0,
  division,
  readinessRecovery = 70,
  onExit,
  onBuildPlan,
  onOpenTool,
  onNavigate,
  onSectionChange,
  initialTick,
}) => {
  const locale = useLocale();
  const studio = studioById(studioId);
  const studioTitle = studio ? pick(locale, studio.title, studio.titleEn || studio.title) : '';
  const studioTypeLine = studio ? pick(locale, studio.typeLine, studio.typeLineEn || studio.typeLine) : '';
  const [disabled, setDisabled] = useState<string[]>(() => getDisabledModules());
  useEffect(() => subscribeModules(() => setDisabled(getDisabledModules())), []);
  const sections = useMemo(() => {
    // Скрытая студия целиком (по id студии) — прячем все её разделы (пустое состояние).
    if (disabled.includes(String(studioId))) return [];
    return sectionsOfStudio(studioId).filter((s) => !disabled.includes(sectionModuleId(studioId, String(s.id))));
  }, [studioId, disabled]);
  const hasOverview = studioId === 'load';
  const singleSection = sections.length === 1;

  const [active, setActive] = useState<StudioSectionOrOverview>(() =>
    resolveInitialSection(studioId, initialSection, readNavMap(), sections),
  );
  const [visited, setVisited] = useState<Set<string>>(() => new Set([String(active)]));
  const [tick, setTick] = useState(0);
  const panelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lastRequestId = useRef(requestId);
  const lastStudio = useRef(studioId);

  // Память раздела + явный deep-link сильнее памяти; повторный вызов с тем же
  // разделом (новый requestId) перескроллит наверх.
  useEffect(() => {
    const studioChanged = lastStudio.current !== studioId;
    const requestChanged = lastRequestId.current !== requestId;
    if (!studioChanged && !requestChanged) return;
    lastStudio.current = studioId;
    lastRequestId.current = requestId;
    const next = resolveInitialSection(
      studioId,
      studioChanged ? initialSection : initialSection,
      readNavMap(),
      sections,
    );
    if (studioChanged || initialSection) {
      setActive(next);
      setVisited((prev) => {
        if (prev.has(String(next))) return prev;
        const copy = new Set(prev);
        copy.add(String(next));
        return copy;
      });
      writeNavMap(studioId, String(next));
    }
    try {
      const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
      if (isJsdom) return;
      const screen = document.querySelector('.screen.training-screen');
      const reduce =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (screen && typeof (screen as HTMLElement).scrollTo === 'function') {
        (screen as HTMLElement).scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      } else if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      }
    } catch {
      /* среда без scrollTo (jsdom) */
    }
  }, [studioId, initialSection, requestId]);

  // Если активный раздел скрыли в настройках модулей — уходим на первый видимый.
  useEffect(() => {
    if (sections.length === 0) return;
    if (active === 'overview' && hasOverview) return;
    if (active !== 'overview' && sections.some((s) => s.id === active)) return;
    const fallback = sections[0].id;
    setActive(fallback);
    setVisited((prev) => {
      if (prev.has(fallback)) return prev;
      const copy = new Set(prev);
      copy.add(fallback);
      return copy;
    });
    writeNavMap(studioId, String(fallback));
  }, [sections, active, studioId, hasOverview]);

  // Живые сигналы для линейки показаний (без выдуманных чисел — прочерк).
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const events = ['storage', 'focus', 'profile-updated', 'he-intel-updated', 'he-strength-sport-plan-saved'];
    for (const ev of events) window.addEventListener(ev, bump);
    return () => {
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, []);

  const signals = useMemo(() => collectIntelSignals(readinessRecovery), [tick, initialTick, readinessRecovery]);
  const badges = useMemo(() => readHubBadgeMap(signals), [signals]);

  const readings = useMemo(() => {
    switch (studioId) {
      case 'load':
        return [
          { label: 'Готовность', value: fmtNum(signals.readinessRecovery), unit: '%' },
          { label: 'ACWR', value: signals.acwrRatio != null ? fmtNum(signals.acwrRatio, 2) : '—' },
          {
            label: 'Тотал',
            value: signals.strengthTotalKg != null ? fmtNum(signals.strengthTotalKg) : '—',
            unit: signals.strengthTotalKg != null ? 'кг' : undefined,
          },
          {
            label: 'Качество',
            value: signals.qualityScore != null ? fmtNum(signals.qualityScore) : '—',
            unit: signals.qualityScore != null ? '/100' : undefined,
          },
          { label: 'Режим', value: signals.periodMode || '—' },
        ];
      case 'exercise':
        return [
          { label: 'Выбрано', value: badges.exercise_lab?.text || '—' },
          { label: 'Темп', value: signals.tempoLabel || '—' },
          { label: 'Качество', value: signals.qualityScore != null ? `${Math.round(signals.qualityScore)}/100` : '—' },
        ];
      case 'joints':
        return [
          { label: 'Сустав', value: signals.jointName || '—' },
          {
            label: 'Боль',
            value: signals.jointPainMax != null ? `${Math.round(signals.jointPainMax)}/10` : '—',
          },
          { label: 'Фаза', value: signals.jointPhase || '—' },
        ];
      case 'health': {
        const hp = readHealthPulseSync();
        return [
          { label: 'Линза', value: hp.lens.label },
          { label: 'Боль 7д', value: hp.painAvg7 != null ? `${hp.painAvg7}/10` : '—' },
          { label: 'Симптомы', value: String(hp.symptoms30) },
          { label: 'Дневник', value: hp.diaryDays > 0 ? `${hp.diaryDays} дн.` : '—' },
        ];
      }
      case 'recovery':
      default:
        return [
          {
            label: 'Метаболика',
            value: signals.metabolicKcal != null ? `${Math.round(signals.metabolicKcal)} ккал` : '—',
          },
          {
            label: 'Вода',
            value: signals.metabolicWaterMl != null ? `${(signals.metabolicWaterMl / 1000).toFixed(1)} л` : '—',
          },
          { label: 'Миксы', value: badges.mix_hub?.text || '—' },
        ];
    }
  }, [studioId, signals, badges, tick, initialTick]);

  const selectSection = useCallback(
    (next: StudioSectionOrOverview, opts?: { focusPanel?: boolean }) => {
      setActive(next);
      setVisited((prev) => {
        if (prev.has(String(next))) return prev;
        const copy = new Set(prev);
        copy.add(String(next));
        return copy;
      });
      writeNavMap(studioId, String(next));
      onSectionChange?.(String(next));
      if (opts?.focusPanel) {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            panelRefs.current[String(next)]?.focus();
          });
        } else {
          panelRefs.current[String(next)]?.focus();
        }
      }
    },
    [studioId, onSectionChange],
  );

  const sectionDesc = useCallback(
    (s: StudioSectionDef): string => (locale === 'en' && s.descEn ? s.descEn : s.desc),
    [locale],
  );

  const navItems: Array<{ id: StudioSectionOrOverview; label: string; desc: string }> = useMemo(() => {
    const base = hasOverview
      ? [
          {
            id: 'overview' as StudioSectionOrOverview,
            label: pick(locale, 'Обзор', 'Overview'),
            desc: pick(locale, 'С чего начать и что где считается', 'Where to start and what is counted where'),
          },
        ]
      : [];
    return [
      ...base,
      ...sections.map((s) => ({
        id: s.id as StudioSectionOrOverview,
        label: pick(locale, s.label, s.labelEn || s.label),
        desc: sectionDesc(s),
      })),
    ];
  }, [hasOverview, sections, locale, sectionDesc]);

  const handleKeyNav = (e: React.KeyboardEvent, idx: number) => {
    if (!navItems.length) return;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % navItems.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + navItems.length) % navItems.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = navItems.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const item = navItems[next];
    selectSection(item.id);
    // Фокус ведём в том же таб-листе (мобильном или десктопном), из которого
    // пришло событие: у двух списков один и тот же раздел.
    const list = (e.currentTarget as HTMLElement).closest('[role="tablist"]');
    const el =
      list?.querySelector<HTMLButtonElement>(`[data-tab-id="${String(item.id)}"]`) || tabRefs.current[`${item.id}`];
    if (el) el.focus();
  };

  const openExternal = useCallback(
    (tab: string) => {
      if (onOpenTool) {
        onOpenTool(tab);
        return;
      }
      try {
        window.dispatchEvent(new CustomEvent('training-open-tab', { detail: tab }));
      } catch {
        /* SSR/test */
      }
    },
    [onOpenTool],
  );

  const badgeForSection = (sec: StudioSectionDef) => {
    for (const key of sec.badgeKeys) {
      const b = badges[key];
      if (b) return b;
    }
    return undefined;
  };

  /**
   * Режим маршрута (`initialMode`) принадлежит только тому разделу, который его
   * задал: у каждого хаба свой словарь режимов, и передача чужого значения
   * (например `volume` → StrengthAnalysisHub) роняла хаб на `MODE_DEFS.find(...)!`.
   * Поэтому режим отдаётся лишь владельцу и только если он входит в его набор.
   */
  const ownMode = (
    sectionId: StudioSectionId,
    owner: StudioSectionId,
    allowed: readonly string[],
    fallback: string,
  ) => {
    if (sectionId !== owner) return fallback;
    if (typeof initialMode === 'string' && allowed.includes(initialMode)) return initialMode;
    return fallback;
  };

  const renderSectionContent = (sectionId: StudioSectionId) => {
    switch (sectionId) {
      case 'intelligence':
        return <UnifiedIntelligenceHub initialAnchor={initialAnchor as any} />;
      case 'strength':
        return (
          <StrengthAnalysisHub
            initialMode={
              ownMode(sectionId, 'strength', ['1rm', 'vbt', 'relstrength', 'norms', 'analytics'], '1rm') as any
            }
          />
        );
      case 'volume':
        return (
          <VolumeHub
            initialMode={ownMode(sectionId, 'volume', ['volume', 'tonnage', 'plates'], 'volume') as any}
            division={division as any}
          />
        );
      case 'quality':
        return <QualityHub onBuildPlan={() => onBuildPlan?.()} />;
      case 'periodization':
        return (
          <PeriodizationHub
            initialMode={
              ownMode(
                sectionId,
                'periodization',
                ['designer', 'progression', 'tracker', 'micro', 'deload', 'taper', 'splits', 'history'],
                'designer',
              ) as any
            }
          />
        );
      case 'exercise':
        return <ExerciseLabMerged />;
      case 'tempo':
        return <TempoTab />;
      case 'joints':
        return <JointMasterCard />;
      case 'trigger_points':
        return (
          <StudioTriggerPoints
            onOpenStudio={(tab) => openExternal(tab)}
            onOpenJointsSection={(sec) => selectSection(sec)}
          />
        );
      case 'movement':
        return (
          <StudioMovement
            onOpenStudio={(tab) => openExternal(tab)}
            onOpenTriggerPoints={() => selectSection('trigger_points')}
          />
        );
      case 'metabolic':
        return <StudioRecoveryMetabolicSection />;
      case 'protein_kidney':
        return <StudioProteinKidneySection />;
      case 'peri':
        return <StudioPeriMealSection focus={focus} />;
      case 'mix':
        return <MixHub initialMode={ownMode(sectionId, 'mix', ['training', 'health'], 'training') as any} />;
      // HS-волна 1: студия «Здоровье»
      case 'pulse':
        return <StudioHealthPulseSection onOpenSection={(next) => selectSection(next)} />;
      case 'labs':
        return <StudioHealthLabsSection />;
      case 'body':
        return <StudioHealthBodySection onOpenStudio={(tab) => openExternal(tab)} />;
      case 'supps':
        return <StudioHealthSuppsSection onNavigate={onNavigate} />;
      case 'prevention':
        return <StudioHealthPreventionSection />;
      // HS-волна 2–3: «Динамика», «Визит и документы», «Устройства»
      case 'dynamics':
        return <StudioHealthDynamicsSection onOpenSection={(next) => selectSection(next as StudioSectionOrOverview)} />;
      case 'visit':
        return <StudioHealthVisitSection onOpenSection={(next) => selectSection(next as StudioSectionOrOverview)} />;
      case 'devices':
        return <StudioHealthDevicesSection onOpenSection={(next) => selectSection(next as StudioSectionOrOverview)} />;
      default:
        return null;
    }
  };

  if (!studio) {
    return (
      <div className="tstudio" data-studio="load">
        <div className="tstudio-wrap">
          <button type="button" className="tstudio-back" onClick={onExit}>
            ← Все студии
          </button>
          <p className="tstudio-note">Студия не найдена.</p>
        </div>
      </div>
    );
  }

  if (sections.length === 0) {
    return (
      <div className="tstudio" data-studio={studioId} data-studio-id={studio.id}>
        <div className="tstudio-wrap">
          <div className="tstudio-masthead">
            <button type="button" className="tstudio-back" onClick={onExit}>
              ← Все студии
            </button>
            <h1 className="tstudio-title">{studioTitle}</h1>
            <p className="tstudio-lede">{studioTypeLine}</p>
          </div>
          <div data-testid="studio-all-sections-hidden">
            <EmptyState
              title="Все разделы этой студии скрыты в настройках модулей"
              hint="Включите нужные разделы в Профиль → Настройки → Модули."
            />
          </div>
        </div>
      </div>
    );
  }

  const activeMeta = sections.find((s) => s.id === active);
  const activeTitle =
    active === 'overview'
      ? pick(locale, 'Обзор студии', 'Studio overview')
      : activeMeta
        ? pick(locale, activeMeta.label, activeMeta.labelEn || activeMeta.label)
        : '';
  const activeDesc =
    active === 'overview'
      ? pick(
          locale,
          'Пять разделов студии: от пульта готовности до периодизации и тейпера.',
          'Five studio sections: from the readiness console to periodization and taper.',
        )
      : activeMeta
        ? sectionDesc(activeMeta)
        : '';

  return (
    <div className="tstudio" data-studio={studioId} data-studio-id={studio.id}>
      <div className="tstudio-wrap">
        <div className="tstudio-masthead">
          <button type="button" className="tstudio-back" onClick={onExit}>
            ← Все студии
          </button>
          <h1 className="tstudio-title">{studioTitle}</h1>
          <p className="tstudio-lede">{studioTypeLine}</p>
          {studio.tagline ? <span className="tstudio-frozen-note">{studio.tagline}</span> : null}
          <div
            className="tstudio-rail"
            role="group"
            aria-label={pick(locale, 'Живые показатели студии', 'Live studio readings')}
          >
            {readings.map((r) => (
              <Reading key={r.label} label={r.label} value={r.value} unit={r.unit} />
            ))}
          </div>
        </div>

        {singleSection ? (
          <div className="tstudio-grid" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <main className="tstudio-stage">
              <div className="tstudio-stage-head">
                <h2>{activeTitle}</h2>
              </div>
              <p className="tstudio-stage-sub">{activeDesc}</p>
              <div
                className="tstudio-stage-panel"
                role="tabpanel"
                id={`tstudio-panel-${studioId}-${active}`}
                aria-label={activeTitle || studioTitle}
                tabIndex={-1}
                ref={(el) => {
                  panelRefs.current[String(active)] = el;
                }}
              >
                <InfoErrorBoundary label={activeTitle || studioTitle}>
                  <React.Suspense fallback={<SkeletonLines />}>
                    {isNavigableSection(studioId, active, sections) ? renderSectionContent(active) : null}
                  </React.Suspense>
                </InfoErrorBoundary>
                {studioId === 'joints' ? (
                  <div className="tstudio-links-row">
                    <button type="button" className="tstudio-link" onClick={() => openExternal('diagnostic_studio')}>
                      Открыть в Студии диагностики
                    </button>
                    <button type="button" className="tstudio-link" onClick={() => openExternal('biomechanics_lab')}>
                      Открыть в Биомеханике
                    </button>
                  </div>
                ) : null}
              </div>
            </main>
          </div>
        ) : (
          <>
            <div className="tstudio-mobile-toc">
              <div
                className="tstudio-mobile-tabs"
                role="tablist"
                aria-label={pick(locale, `Разделы студии: ${studioTitle}`, `Studio sections: ${studioTitle}`)}
                onKeyDown={(e) => {
                  const idx = navItems.findIndex((it) => it.id === active);
                  handleKeyNav(e, idx);
                }}
              >
                {navItems.map((it) => (
                  <button
                    key={String(it.id)}
                    ref={(el) => {
                      tabRefs.current[`${it.id}`] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tstudio-tab-m-${studioId}-${it.id}`}
                    data-tab-id={String(it.id)}
                    aria-selected={active === it.id}
                    aria-controls={`tstudio-panel-${studioId}-${it.id}`}
                    tabIndex={active === it.id ? 0 : -1}
                    className="tstudio-mobile-tab"
                    onClick={() => selectSection(it.id)}
                  >
                    {it.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="tstudio-grid">
              <nav
                className="tstudio-toc"
                aria-label={pick(locale, `Оглавление студии: ${studioTitle}`, `Studio contents: ${studioTitle}`)}
              >
                <p className="tstudio-toc-label">{pick(locale, 'Разделы', 'Sections')}</p>
                <ul className="tstudio-toc-list" role="tablist" aria-orientation="vertical">
                  {navItems.map((it) => (
                    <li key={String(it.id)}>
                      <button
                        type="button"
                        role="tab"
                        id={`tstudio-tab-${studioId}-${it.id}`}
                        data-tab-id={String(it.id)}
                        aria-selected={active === it.id}
                        aria-current={active === it.id ? 'page' : undefined}
                        aria-controls={`tstudio-panel-${studioId}-${it.id}`}
                        tabIndex={active === it.id ? 0 : -1}
                        className="tstudio-toc-btn"
                        onClick={() => selectSection(it.id)}
                        onKeyDown={(e) => {
                          const idx = navItems.findIndex((n) => n.id === it.id);
                          handleKeyNav(e, idx);
                        }}
                      >
                        <span className="tstudio-toc-title">{it.label}</span>
                        <span className="tstudio-toc-desc">{it.desc}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>

              <main className="tstudio-stage">
                <div className="tstudio-stage-head">
                  <h2>{activeTitle}</h2>
                </div>
                <p className="tstudio-stage-sub">{activeDesc}</p>

                {hasOverview && (
                  <div
                    className="tstudio-stage-panel"
                    role="tabpanel"
                    id={`tstudio-panel-${studioId}-overview`}
                    aria-label={pick(locale, 'Обзор студии', 'Studio overview')}
                    tabIndex={-1}
                    hidden={active !== 'overview'}
                    ref={(el) => {
                      panelRefs.current['overview'] = el;
                    }}
                  >
                    {visited.has('overview') && (
                      <>
                        <div className="tstudio-overview">
                          {sections.map((sec, i) => {
                            const badge = badgeForSection(sec);
                            return (
                              <button
                                key={sec.id}
                                type="button"
                                className="tstudio-seq-row"
                                onClick={() => selectSection(sec.id, { focusPanel: true })}
                              >
                                <span className="tstudio-seq-num">{i + 1}</span>
                                <span>
                                  <span className="tstudio-seq-title">
                                    {pick(locale, sec.label, sec.labelEn || sec.label)}
                                  </span>
                                  <span className="tstudio-seq-q" style={{ display: 'block' }}>
                                    {sectionDesc(sec)}
                                  </span>
                                  <span className="tstudio-seq-go" style={{ display: 'inline-block' }}>
                                    Открыть
                                  </span>
                                </span>
                                <span className="tstudio-seq-live">
                                  {badge ? (
                                    <>
                                      <b>{badge.text}</b>
                                    </>
                                  ) : (
                                    '—'
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <p className="tstudio-overview-note">
                          Порядок работы: Пульт → Сила → Объём → Качество → Периодизация. Начните с вердикта «Сегодня»
                          на Пульте, затем проверьте силу и объём, при необходимости — качество программы и
                          периодизацию.
                        </p>
                      </>
                    )}
                  </div>
                )}

                {sections.map((sec) => {
                  const sectionId = sec.id;
                  if (!visited.has(String(sectionId))) return null;
                  const isActive = active === sectionId;
                  const secLabel = pick(locale, sec.label, sec.labelEn || sec.label);
                  return (
                    <div
                      key={sectionId}
                      className="tstudio-stage-panel"
                      role="tabpanel"
                      id={`tstudio-panel-${studioId}-${sectionId}`}
                      aria-label={secLabel}
                      tabIndex={-1}
                      hidden={!isActive}
                      ref={(el) => {
                        panelRefs.current[String(sectionId)] = el;
                      }}
                    >
                      <InfoErrorBoundary label={secLabel}>
                        <React.Suspense fallback={<SkeletonLines />}>{renderSectionContent(sectionId)}</React.Suspense>
                      </InfoErrorBoundary>
                    </div>
                  );
                })}
                {studioId === 'joints' ? (
                  <div className="tstudio-links-row">
                    <button type="button" className="tstudio-link" onClick={() => openExternal('diagnostic_studio')}>
                      Открыть в Студии диагностики
                    </button>
                    <button type="button" className="tstudio-link" onClick={() => openExternal('biomechanics_lab')}>
                      Открыть в Биомеханике
                    </button>
                  </div>
                ) : null}
              </main>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default TrainingStudioHub;
