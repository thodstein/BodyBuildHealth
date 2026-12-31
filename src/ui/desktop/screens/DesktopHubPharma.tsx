/**
 * DesktopHubPharma.tsx — хаб «Фарма» Windows-десктопа (Precision Glass Workspace).
 *
 * Данные: `useDataLink()` → `course` (активные записи курса) и `risk.overallNet`;
 * размер каталога — `Object.keys(PHARMA_DB).length`. Любое чтение обёрнуто в
 * try/catch: нет курса/риска — честные «в курсе: 0» и «риск: —».
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { useDataLink } from '../../../core/data-link';
import { PHARMA_DB } from '../../../core/pharma-database';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

export interface PharmaHubData {
  /** Число валидных записей курса (с непустым substanceId). */
  courseCount: number;
  /** Нетто-риск из data-link (0–100) или null, если не рассчитан. */
  riskNet: number | null;
  /** Размер каталога PHARMA_DB; 0 — каталог недоступен. */
  catalogCount: number;
}

const EMPTY_PHARMA_DATA: PharmaHubData = { courseCount: 0, riskNet: null, catalogCount: 0 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function clampPercent(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Сводка хаба «Фарма»; не бросает на битых/чужих данных. */
export function readPharmaHubData(input: { course?: unknown; risk?: unknown }): PharmaHubData {
  let courseCount = 0;
  if (Array.isArray(input.course)) {
    for (const item of input.course) {
      if (!isRecord(item)) continue;
      const substanceId = typeof item.substanceId === 'string' ? item.substanceId.trim() : '';
      if (substanceId) courseCount += 1;
    }
  }

  let riskNet: number | null = null;
  if (isRecord(input.risk)) {
    riskNet = clampPercent(input.risk.overallNet);
  }

  let catalogCount = 0;
  try {
    catalogCount = Object.keys(PHARMA_DB).length;
  } catch {
    catalogCount = 0;
  }

  return { courseCount, riskNet, catalogCount };
}

interface HubCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  text: string;
  meta: string;
  span?: 'wide' | 'half' | 'full';
}

export const DesktopHubPharma: React.FC<DesktopHubProps> = ({ onOpen }) => {
  // Хук вызывается безусловно на верхнем уровне: try/catch вокруг хука ломал бы
  // порядок хуков при исключении. Глушим только чтение данных из снимка.
  const linked = useDataLink();
  let courseInput: unknown = [];
  let riskInput: unknown = null;
  try {
    courseInput = linked?.course ?? [];
    riskInput = linked?.risk ?? null;
  } catch {
    courseInput = [];
    riskInput = null;
  }

  let data: PharmaHubData;
  try {
    data = readPharmaHubData({ course: courseInput, risk: riskInput });
  } catch {
    data = EMPTY_PHARMA_DATA;
  }

  const catalogLabel = data.catalogCount > 0 ? `каталог: ${data.catalogCount}` : 'каталог: нет данных';
  const riskLabel = data.riskNet != null ? `риск: ${data.riskNet}%` : 'риск: —';
  const summaryRisk = data.riskNet != null ? `${data.riskNet}%` : '—';
  const summaryBadge = data.courseCount > 0 ? `в курсе: ${data.courseCount}` : 'курс не заведён';

  const chips = [
    { id: 'course', text: `в курсе: ${data.courseCount}` },
    { id: 'risk', text: riskLabel },
    { id: 'catalog', text: catalogLabel },
  ];

  const cards: HubCardDef[] = [
    {
      id: 'course',
      icon: 'course',
      title: 'Курс',
      text: 'Активные вещества, дозы, частота и сроки курса.',
      meta: data.courseCount > 0 ? `в курсе: ${data.courseCount}` : 'курс не заведён',
      span: 'wide',
    },
    {
      id: 'reports',
      icon: 'reports',
      title: 'Фарма-отчёт',
      text: 'Сводка по курсу, рискам и лабораторным показателям.',
      meta: data.riskNet != null ? `риск: ${data.riskNet}%` : 'риск не рассчитан',
    },
    {
      id: 'calculators',
      icon: 'plan',
      title: 'Калькуляторы',
      text: 'PK/PD, дозировки, пептиды, маппер и диагностика.',
      meta: 'PK/PD · дозировки · пептиды',
    },
    {
      id: 'info',
      icon: 'articles',
      title: 'Каталог и знания',
      text: 'Каталог веществ, механизмы, побочные эффекты и взаимодействия.',
      meta: catalogLabel,
    },
  ];

  const open = (subTab: string, title?: string) => {
    onOpen(title ? { tab: 'pharma', subTab, title } : { tab: 'pharma', subTab });
  };

  const cardClassName = (card: HubCardDef) => {
    if (card.span === 'wide') return 'd-hub-card d-hub-card--wide';
    if (card.span === 'half') return 'd-hub-card d-hub-card--half';
    if (card.span === 'full') return 'd-hub-card d-hub-card--full';
    return 'd-hub-card';
  };

  return (
    <section className="d-hub" data-desktop-hub="pharma" aria-labelledby="d-hub-pharma-title">
      <header className="d-page-header">
        <div className="d-page-header-text">
          <div className="d-page-eyebrow">ФАРМА</div>
          <h1 className="d-page-title" id="d-hub-pharma-title">
            Фармакология
          </h1>
          <p className="d-page-sub">Курс, риск, калькуляторы и каталог веществ.</p>
          <div className="d-page-meta">
            {chips.map((chip) => (
              <span className="d-chip" data-chip={chip.id} key={`pharma-chip-${chip.id}`}>
                {chip.text}
              </span>
            ))}
          </div>
        </div>
        <div className="d-page-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => open('course', 'Курс')}>
            Открыть курс
          </button>
          <button type="button" className="d-btn" onClick={() => open('info')}>
            Каталог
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
              <aside className="d-hub-card d-hub-card--summary" data-hub-summary="pharma" aria-label="Активный курс">
                <div className="d-hub-summary-head">
                  <span className="d-hub-summary-title">Активный курс</span>
                  <span className="d-hub-summary-badge">{summaryBadge}</span>
                </div>
                <div className="d-hub-summary-body">
                  {data.courseCount === 0 ? <p className="d-hub-summary-empty">Курс не задан</p> : null}
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">В курсе</span>
                    <span className="d-hub-metric-value">{data.courseCount}</span>
                  </div>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">Каталог</span>
                    <span className="d-hub-metric-value">{data.catalogCount}</span>
                  </div>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">Риск</span>
                    <span className="d-hub-metric-value">{summaryRisk}</span>
                  </div>
                </div>
                <div className="d-hub-summary-foot">
                  <button type="button" className="d-btn d-btn-ghost" onClick={() => open('course', 'Курс')}>
                    Открыть курс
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
