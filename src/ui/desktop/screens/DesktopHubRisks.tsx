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
  wide?: boolean;
}

export const DesktopHubRisks: React.FC<DesktopHubProps> = ({ onOpen }) => {
  let data: RisksHubData;
  try {
    data = readRisksHubData();
  } catch {
    data = EMPTY_RISKS_DATA;
  }

  const riskShown = data.riskAfter ?? data.riskBefore;
  const riskChip = riskShown != null ? `риск: ${riskShown}%` : 'нет данных';
  const warningsChip =
    data.warnings > 0
      ? `${ruCount(data.warnings, RU_WARNINGS)}${data.highWarnings > 0 ? ` · высоких: ${data.highWarnings}` : ''}`
      : null;

  const chips: Array<string | null> = [
    riskChip,
    `систем: ${TZ_MODEL_SYSTEMS}`,
    `механизмов: ${TZ_MODEL_MECHANISMS}`,
    warningsChip,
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
      wide: true,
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
    },
  ];

  const open = (subTab: string, title?: string) => {
    onOpen(title ? { tab: 'risks', subTab, title } : { tab: 'risks', subTab });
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
            {chips.map((chip, index) =>
              chip ? (
                <span className="d-chip" key={`risks-chip-${index}`}>
                  {chip}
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
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            className={card.wide ? 'd-hub-card d-hub-card--wide' : 'd-hub-card'}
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
        ))}
      </div>
    </section>
  );
};
