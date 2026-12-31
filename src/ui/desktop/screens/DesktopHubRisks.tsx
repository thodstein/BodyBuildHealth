/**
 * DesktopHubRisks.tsx — хаб «Риски» Windows-десктопа (Precision Glass Workspace).
 *
 * Данные: мост `he_risk_bridge` через `readRiskBridge()` (нетто-риск после
 * поддержки, до поддержки) и счётчик предупреждений `he_drug_warnings`.
 * Без моста показываем «нет данных», а не выдуманные проценты. Заголовок —
 * через `DesktopPageHeader`, пустое summary — через `DesktopEmptyState`; строки
 * переключаются `useLocale()`/`pick()` (RU/EN). Сбой чтения не маскируется
 * нулями: сетка заменяется `DesktopErrorState` с retry (тик состояния).
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import type { Locale } from '../../../data/interactions-labels';
import { pick, useLocale } from '../../../data/interactions-labels';
import { readRiskBridge } from '../../../engines/risk-bridge';
import { RU_WARNINGS, ruCount } from '../../../engines/ru-plural';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopErrorState } from '../DesktopErrorState';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';
import { DesktopPageHeader } from '../DesktopPageHeader';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

/**
 * Размерность ТЗ-модели (`engines/risk-engine-tz-spec.ts`, `SYSTEMS`):
 * 6 систем (cardio 5 + hepatic 3 + renal 4 + cns 6 + reproductive 5 +
 * hematologic 5 механизмов = 28). Это константы движка, а не данные пользователя.
 */
export const TZ_MODEL_SYSTEMS = 6;
export const TZ_MODEL_MECHANISMS = 28;

export interface RisksHubData {
  riskAfter: number | null;
  riskBefore: number | null;
  warnings: number;
  highWarnings: number;
}

const EMPTY_RISKS_DATA: RisksHubData = { riskAfter: null, riskBefore: null, warnings: 0, highWarnings: 0 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function toNonNegInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

function clampPercent(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Английский счёт: «1 warning» / «2 warnings» (для RU — `ruCount`). */
function enCount(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function warningsLabel(locale: Locale, warnings: number, high: number): string {
  if (locale === 'en') {
    return `${enCount(warnings, 'warning', 'warnings')}${high > 0 ? ` · high: ${high}` : ''}`;
  }
  return `${ruCount(warnings, RU_WARNINGS)}${high > 0 ? ` · высоких: ${high}` : ''}`;
}

function readDrugWarnings(): { count: number; high: number } {
  try {
    const raw = localStorage.getItem('he_drug_warnings');
    if (!raw) return { count: 0, high: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { count: 0, high: 0 };
    const countRaw = toNonNegInt(parsed.count) ?? 0;
    const highRaw = toNonNegInt(parsed.highCount) ?? 0;
    const count = Math.max(countRaw, highRaw);
    const high = Math.min(highRaw, count);
    return { count, high };
  } catch {
    return { count: 0, high: 0 };
  }
}

/**
 * Сводка хаба «Риски»; битый storage даёт честные нули, а сбой чтения моста
 * (исключение ридера) пробрасывается наверх — компонент покажет ошибку с retry.
 */
export function readRisksHubData(): RisksHubData {
  const bridge = readRiskBridge();
  if (!bridge) {
    const warnings = readDrugWarnings();
    return { ...EMPTY_RISKS_DATA, warnings: warnings.count, highWarnings: warnings.high };
  }
  const warnings = readDrugWarnings();
  return {
    riskAfter: clampPercent(bridge.riskAfter),
    riskBefore: clampPercent(bridge.riskBefore),
    warnings: warnings.count,
    highWarnings: warnings.high,
  };
}

interface HubCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  text: string;
  meta: string;
  span?: 'wide' | 'half' | 'full';
}

export const DesktopHubRisks: React.FC<DesktopHubProps> = ({ onOpen }) => {
  const locale = useLocale();
  const [, setReloadTick] = React.useState(0);
  const reload = () => setReloadTick((tick) => tick + 1);

  let loadError = false;
  let data: RisksHubData = EMPTY_RISKS_DATA;
  try {
    data = readRisksHubData();
  } catch {
    data = EMPTY_RISKS_DATA;
    loadError = true;
  }

  const title = pick(locale, 'Оценка рисков', 'Risk assessment');
  const riskCalcTitle = pick(locale, 'Расчёт рисков', 'Risk calculation');
  const summaryTitle = pick(locale, 'Сводка риска', 'Risk summary');

  const riskShown = data.riskAfter ?? data.riskBefore;
  const riskMeterPct = riskShown != null ? Math.max(0, Math.min(100, Math.round(riskShown))) : null;
  const riskChip =
    riskShown != null
      ? pick(locale, `риск: ${riskShown}%`, `risk: ${riskShown}%`)
      : pick(locale, 'нет данных', 'no data');
  const warningsChip = data.warnings > 0 ? warningsLabel(locale, data.warnings, data.highWarnings) : null;

  const chips: Array<{ id: string; text: string } | null> = [
    { id: 'risk', text: riskChip },
    {
      id: 'systems',
      text: pick(locale, `систем: ${TZ_MODEL_SYSTEMS}`, `systems: ${TZ_MODEL_SYSTEMS}`),
    },
    {
      id: 'mechanisms',
      text: pick(locale, `механизмов: ${TZ_MODEL_MECHANISMS}`, `mechanisms: ${TZ_MODEL_MECHANISMS}`),
    },
    warningsChip ? { id: 'warnings', text: warningsChip } : null,
  ];

  const riskMeta =
    data.riskBefore != null && data.riskAfter != null && data.riskBefore !== data.riskAfter
      ? pick(
          locale,
          `до поддержки: ${data.riskBefore}% → после: ${data.riskAfter}%`,
          `before support: ${data.riskBefore}% → after: ${data.riskAfter}%`,
        )
      : riskShown != null
        ? pick(locale, `риск: ${riskShown}%`, `risk: ${riskShown}%`)
        : pick(locale, 'расчёт ещё не выполнен', 'calculation not run yet');

  const clinicalMeta =
    data.warnings > 0
      ? warningsLabel(locale, data.warnings, data.highWarnings)
      : pick(locale, 'нет предупреждений', 'no warnings');

  const cards: HubCardDef[] = [
    {
      id: 'calculations',
      icon: 'risks',
      title: pick(locale, 'Механизм-ориентированная', 'Mechanism-oriented'),
      text: pick(
        locale,
        'Расчёт по механизмам и системам: базовый профиль, V7 и MDSS.',
        'Calculation across mechanisms and systems: base profile, V7 and MDSS.',
      ),
      meta: riskMeta,
      span: 'wide',
    },
    {
      id: 'clinical',
      icon: 'health',
      title: pick(locale, 'Клиника и комплаенс', 'Clinic & compliance'),
      text: pick(
        locale,
        'Приверженность, клинические риски и лабораторные пороги.',
        'Adherence, clinical risks and laboratory thresholds.',
      ),
      meta: clinicalMeta,
    },
    {
      id: 'tz_spec',
      icon: 'plan',
      title: pick(locale, 'T3-модель', 'T3 model'),
      text: pick(
        locale,
        '6 систем и 28 механизмов: ТЗ-спецификация, синергии и поддержка.',
        '6 systems and 28 mechanisms: spec, synergies and support.',
      ),
      meta: pick(
        locale,
        `систем: ${TZ_MODEL_SYSTEMS} · механизмов: ${TZ_MODEL_MECHANISMS}`,
        `systems: ${TZ_MODEL_SYSTEMS} · mechanisms: ${TZ_MODEL_MECHANISMS}`,
      ),
    },
    {
      id: 'info',
      icon: 'articles',
      title: pick(locale, 'Общая информация', 'General information'),
      text: pick(
        locale,
        'Методика, механизмы, пороги и принципы расчёта рисков.',
        'Methodology, mechanisms, thresholds and risk calculation principles.',
      ),
      meta: pick(locale, 'справочник', 'reference'),
    },
    {
      id: 'reports',
      icon: 'reports',
      title: pick(locale, 'Отчёты', 'Reports'),
      text: pick(
        locale,
        'Сводный отчёт по рискам, системам и динамике.',
        'Summary report on risks, systems and dynamics.',
      ),
      meta: pick(locale, 'отчёты по рискам', 'risk reports'),
      span: 'full',
    },
  ];

  const open = (subTab: string, routeTitle?: string) => {
    onOpen(routeTitle ? { tab: 'risks', subTab, title: routeTitle } : { tab: 'risks', subTab });
  };

  const cardClassName = (card: HubCardDef) => {
    if (card.span === 'wide') return 'd-hub-card d-hub-card--wide';
    if (card.span === 'half') return 'd-hub-card d-hub-card--half';
    if (card.span === 'full') return 'd-hub-card d-hub-card--full';
    return 'd-hub-card';
  };

  return (
    <section className="d-hub" data-desktop-hub="risks" aria-labelledby="d-hub-risks-title">
      <span id="d-hub-risks-title" hidden>
        {title}
      </span>
      <DesktopPageHeader
        eyebrow={pick(locale, 'РИСКИ', 'RISKS')}
        title={title}
        subtitle={pick(
          locale,
          'Механизм-ориентированная оценка, клинический слой и отчёты по рискам.',
          'Mechanism-oriented assessment, clinical layer and risk reports.',
        )}
        meta={chips.map((chip) =>
          chip ? (
            <span className="d-chip" data-chip={chip.id} key={`risks-chip-${chip.id}`}>
              {chip.text}
            </span>
          ) : null,
        )}
        actions={
          <>
            <button type="button" className="d-btn d-btn-primary" onClick={() => open('calculations', riskCalcTitle)}>
              {pick(locale, 'Рассчитать риски', 'Calculate risks')}
            </button>
            <button type="button" className="d-btn" onClick={() => open('reports')}>
              {pick(locale, 'Отчёты', 'Reports')}
            </button>
          </>
        }
      />
      {loadError ? (
        <DesktopErrorState
          title={pick(locale, 'Не удалось загрузить риски', "Couldn't load risks")}
          text={pick(
            locale,
            'Не получилось прочитать мост рисков или предупреждения. Попробуйте ещё раз.',
            "Couldn't read the risk bridge or warnings. Please try again.",
          )}
          onRetry={reload}
          retryLabel={pick(locale, 'Повторить', 'Retry')}
        />
      ) : (
        <div className="d-hub-grid">
          {cards.map((card, index) => (
            <React.Fragment key={card.id}>
              <button
                type="button"
                className={cardClassName(card)}
                data-hub-card={card.id}
                onClick={() => open(card.id)}
              >
                <span className="d-hub-card-icon">
                  <DesktopIcon name={card.icon} size={22} />
                </span>
                <span className="d-hub-card-body">
                  <span className="d-hub-card-title">{card.title}</span>
                  <span className="d-hub-card-text">{card.text}</span>
                  <span className="d-hub-card-meta">{card.meta}</span>
                </span>
                <DesktopIcon name="chevronRight" className="d-hub-card-arrow" />
              </button>
              {index === 0 ? (
                <aside className="d-hub-card d-hub-card--summary" data-hub-summary="risks" aria-label={summaryTitle}>
                  <div className="d-hub-summary-head">
                    <span className="d-hub-summary-title">{summaryTitle}</span>
                    <span className="d-hub-summary-badge">{riskChip}</span>
                  </div>
                  <div className="d-hub-summary-body">
                    {riskShown != null && riskMeterPct != null ? (
                      <>
                        <div className="d-hub-metric">
                          <span className="d-hub-metric-label">{pick(locale, 'Риск сейчас', 'Risk now')}</span>
                          <span className="d-hub-metric-value">{riskShown}%</span>
                        </div>
                        <div
                          className="d-hub-meter"
                          role="img"
                          aria-label={pick(locale, `Риск сейчас: ${riskShown}%`, `Risk now: ${riskShown}%`)}
                        >
                          <span className="d-hub-meter-fill" style={{ width: `${riskMeterPct}%` }} />
                        </div>
                      </>
                    ) : (
                      <DesktopEmptyState
                        className="d-hub-summary-empty"
                        icon={<DesktopIcon name="risks" size={20} />}
                        title={pick(locale, 'Расчёт ещё не выполнялся', 'Calculation has not been run yet')}
                      />
                    )}
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Систем', 'Systems')}</span>
                      <span className="d-hub-metric-value">{TZ_MODEL_SYSTEMS}</span>
                    </div>
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Механизмов', 'Mechanisms')}</span>
                      <span className="d-hub-metric-value">{TZ_MODEL_MECHANISMS}</span>
                    </div>
                    {data.warnings > 0 ? (
                      <div className="d-hub-metric">
                        <span className="d-hub-metric-label">{pick(locale, 'Предупреждений', 'Warnings')}</span>
                        <span className="d-hub-metric-value">{data.warnings}</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="d-hub-summary-foot">
                    <button
                      type="button"
                      className="d-btn d-btn-ghost"
                      onClick={() => open('calculations', riskCalcTitle)}
                    >
                      {pick(locale, 'Рассчитать риски', 'Calculate risks')}
                    </button>
                  </div>
                </aside>
              ) : null}
            </React.Fragment>
          ))}
        </div>
      )}
    </section>
  );
};
