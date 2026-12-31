/**
 * DesktopHubRisks.tsx — хаб «Риски» Windows-десктопа (Precision Glass Workspace).
 *
 * Данные: мост `he_risk_bridge` через `readRiskBridge()` (нетто-риск после
 * поддержки, до поддержки) и счётчик предупреждений `he_drug_warnings`.
 * Без моста показываем «нет данных», а не выдуманные проценты.
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { readRiskBridge, type RiskBridgeData } from '../../../engines/risk-bridge';
import { RU_WARNINGS, ruCount } from '../../../engines/ru-plural';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';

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

function readBridgeSafe(): RiskBridgeData | null {
  try {
    return readRiskBridge();
  } catch {
    return null;
  }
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

/** Сводка хаба «Риски»; не бросает на битом storage. */
export function readRisksHubData(): RisksHubData {
  const bridge = readBridgeSafe();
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
  let data: RisksHubData;
  try {
    data = readRisksHubData();
  } catch {
    data = EMPTY_RISKS_DATA;
  }

  const riskShown = data.riskAfter ?? data.riskBefore;
  const riskMeterPct = riskShown != null ? Math.max(0, Math.min(100, Math.round(riskShown))) : null;
  const riskChip = riskShown != null ? `риск: ${riskShown}%` : 'нет данных';
  const warningsChip =
    data.warnings > 0
      ? `${ruCount(data.warnings, RU_WARNINGS)}${data.highWarnings > 0 ? ` · высоких: ${data.highWarnings}` : ''}`
      : null;

  const chips: Array<{ id: string; text: string } | null> = [
    { id: 'risk', text: riskChip },
    { id: 'systems', text: `систем: ${TZ_MODEL_SYSTEMS}` },
    { id: 'mechanisms', text: `механизмов: ${TZ_MODEL_MECHANISMS}` },
    warningsChip ? { id: 'warnings', text: warningsChip } : null,
  ];

  const riskMeta =
    data.riskBefore != null && data.riskAfter != null && data.riskBefore !== data.riskAfter
      ? `до поддержки: ${data.riskBefore}% → после: ${data.riskAfter}%`
      : riskShown != null
        ? `риск: ${riskShown}%`
        : 'расчёт ещё не выполнен';

  const clinicalMeta =
    data.warnings > 0
      ? `${ruCount(data.warnings, RU_WARNINGS)}${data.highWarnings > 0 ? ` · высоких: ${data.highWarnings}` : ''}`
      : 'нет предупреждений';

  const cards: HubCardDef[] = [
    {
      id: 'calculations',
      icon: 'risks',
      title: 'Механизм-ориентированная',
      text: 'Расчёт по механизмам и системам: базовый профиль, V7 и MDSS.',
      meta: riskMeta,
      span: 'wide',
    },
    {
      id: 'clinical',
      icon: 'health',
      title: 'Клиника и комплаенс',
      text: 'Приверженность, клинические риски и лабораторные пороги.',
      meta: clinicalMeta,
    },
    {
      id: 'tz_spec',
      icon: 'plan',
      title: 'T3-модель',
      text: '6 систем и 28 механизмов: ТЗ-спецификация, синергии и поддержка.',
      meta: `систем: ${TZ_MODEL_SYSTEMS} · механизмов: ${TZ_MODEL_MECHANISMS}`,
    },
    {
      id: 'info',
      icon: 'articles',
      title: 'Общая информация',
      text: 'Методика, механизмы, пороги и принципы расчёта рисков.',
      meta: 'справочник',
    },
    {
      id: 'reports',
      icon: 'reports',
      title: 'Отчёты',
      text: 'Сводный отчёт по рискам, системам и динамике.',
      meta: 'отчёты по рискам',
      span: 'full',
    },
  ];

  const open = (subTab: string, title?: string) => {
    onOpen(title ? { tab: 'risks', subTab, title } : { tab: 'risks', subTab });
  };

  const cardClassName = (card: HubCardDef) => {
    if (card.span === 'wide') return 'd-hub-card d-hub-card--wide';
    if (card.span === 'half') return 'd-hub-card d-hub-card--half';
    if (card.span === 'full') return 'd-hub-card d-hub-card--full';
    return 'd-hub-card';
  };

  return (
    <section className="d-hub" data-desktop-hub="risks" aria-labelledby="d-hub-risks-title">
      <header className="d-page-header">
        <div className="d-page-header-text">
          <div className="d-page-eyebrow">РИСКИ</div>
          <h1 className="d-page-title" id="d-hub-risks-title">
            Оценка рисков
          </h1>
          <p className="d-page-sub">Механизм-ориентированная оценка, клинический слой и отчёты по рискам.</p>
          <div className="d-page-meta">
            {chips.map((chip) =>
              chip ? (
                <span className="d-chip" data-chip={chip.id} key={`risks-chip-${chip.id}`}>
                  {chip.text}
                </span>
              ) : null,
            )}
          </div>
        </div>
        <div className="d-page-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => open('calculations', 'Расчёт рисков')}>
            Рассчитать риски
          </button>
          <button type="button" className="d-btn" onClick={() => open('reports')}>
            Отчёты
          </button>
        </div>
      </header>
      <div className="d-hub-grid">
        {cards.map((card, index) => (
          <React.Fragment key={card.id}>
            <button type="button" className={cardClassName(card)} data-hub-card={card.id} onClick={() => open(card.id)}>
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
              <aside className="d-hub-card d-hub-card--summary" data-hub-summary="risks" aria-label="Сводка риска">
                <div className="d-hub-summary-head">
                  <span className="d-hub-summary-title">Сводка риска</span>
                  <span className="d-hub-summary-badge">{riskChip}</span>
                </div>
                <div className="d-hub-summary-body">
                  {riskShown != null && riskMeterPct != null ? (
                    <>
                      <div className="d-hub-metric">
                        <span className="d-hub-metric-label">Риск сейчас</span>
                        <span className="d-hub-metric-value">{riskShown}%</span>
                      </div>
                      <div className="d-hub-meter" role="img" aria-label={`Риск сейчас: ${riskShown}%`}>
                        <span className="d-hub-meter-fill" style={{ width: `${riskMeterPct}%` }} />
                      </div>
                    </>
                  ) : (
                    <p className="d-hub-summary-empty">Расчёт ещё не выполнялся</p>
                  )}
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">Систем</span>
                    <span className="d-hub-metric-value">{TZ_MODEL_SYSTEMS}</span>
                  </div>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">Механизмов</span>
                    <span className="d-hub-metric-value">{TZ_MODEL_MECHANISMS}</span>
                  </div>
                  {data.warnings > 0 ? (
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">Предупреждений</span>
                      <span className="d-hub-metric-value">{data.warnings}</span>
                    </div>
                  ) : null}
                </div>
                <div className="d-hub-summary-foot">
                  <button
                    type="button"
                    className="d-btn d-btn-ghost"
                    onClick={() => open('calculations', 'Расчёт рисков')}
                  >
                    Рассчитать риски
                  </button>
                </div>
              </aside>
            ) : null}
          </React.Fragment>
        ))}
      </div>
    </section>
  );
};
