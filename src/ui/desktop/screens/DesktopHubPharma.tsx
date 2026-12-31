/**
 * DesktopHubPharma.tsx — хаб «Фарма» Windows-десктопа (Precision Glass Workspace).
 *
 * Данные: `useDataLink()` → `course` (активные записи курса) и `risk.overallNet`;
 * размер каталога — `Object.keys(PHARMA_DB).length`. Нет курса/риска — честные
 * «в курсе: 0» и «риск: —». Заголовок — через `DesktopPageHeader`, пустое
 * summary — через `DesktopEmptyState`; строки переключаются
 * `useLocale()`/`pick()` (RU/EN). Сбой чтения не маскируется нулями: сетка
 * заменяется `DesktopErrorState` с retry (тик состояния).
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { useDataLink } from '../../../core/data-link';
import { PHARMA_DB } from '../../../core/pharma-database';
import { pick, useLocale } from '../../../data/interactions-labels';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopErrorState } from '../DesktopErrorState';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';
import { DesktopPageHeader } from '../DesktopPageHeader';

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
  // Хуки вызываются безусловно на верхнем уровне: try/catch вокруг хука ломал бы
  // порядок хуков при исключении. Глушим только чтение данных из снимка.
  const linked = useDataLink();
  const locale = useLocale();
  const [, setReloadTick] = React.useState(0);
  const reload = () => setReloadTick((tick) => tick + 1);

  let loadError = false;
  let data: PharmaHubData = EMPTY_PHARMA_DATA;
  try {
    const courseInput = linked?.course ?? [];
    const riskInput = linked?.risk ?? null;
    data = readPharmaHubData({ course: courseInput, risk: riskInput });
  } catch {
    data = EMPTY_PHARMA_DATA;
    loadError = true;
  }

  const title = pick(locale, 'Фармакология', 'Pharmacology');
  const courseTitle = pick(locale, 'Курс', 'Course');
  const summaryTitle = pick(locale, 'Активный курс', 'Active course');

  const catalogLabel =
    data.catalogCount > 0
      ? pick(locale, `каталог: ${data.catalogCount}`, `catalog: ${data.catalogCount}`)
      : pick(locale, 'каталог: нет данных', 'catalog: no data');
  const riskLabel =
    data.riskNet != null
      ? pick(locale, `риск: ${data.riskNet}%`, `risk: ${data.riskNet}%`)
      : pick(locale, 'риск: —', 'risk: —');
  const summaryRisk = data.riskNet != null ? `${data.riskNet}%` : '—';
  const summaryBadge =
    data.courseCount > 0
      ? pick(locale, `в курсе: ${data.courseCount}`, `in course: ${data.courseCount}`)
      : pick(locale, 'курс не заведён', 'no course set');

  const chips = [
    {
      id: 'course',
      text: pick(locale, `в курсе: ${data.courseCount}`, `in course: ${data.courseCount}`),
    },
    { id: 'risk', text: riskLabel },
    { id: 'catalog', text: catalogLabel },
  ];

  const cards: HubCardDef[] = [
    {
      id: 'course',
      icon: 'course',
      title: courseTitle,
      text: pick(
        locale,
        'Активные вещества, дозы, частота и сроки курса.',
        'Active substances, doses, frequency and course timing.',
      ),
      meta:
        data.courseCount > 0
          ? pick(locale, `в курсе: ${data.courseCount}`, `in course: ${data.courseCount}`)
          : pick(locale, 'курс не заведён', 'no course set'),
      span: 'wide',
    },
    {
      id: 'reports',
      icon: 'reports',
      title: pick(locale, 'Фарма-отчёт', 'Pharma report'),
      text: pick(
        locale,
        'Сводка по курсу, рискам и лабораторным показателям.',
        'Summary of course, risks and lab markers.',
      ),
      meta:
        data.riskNet != null
          ? pick(locale, `риск: ${data.riskNet}%`, `risk: ${data.riskNet}%`)
          : pick(locale, 'риск не рассчитан', 'risk not calculated'),
    },
    {
      id: 'calculators',
      icon: 'plan',
      title: pick(locale, 'Калькуляторы', 'Calculators'),
      text: pick(
        locale,
        'PK/PD, дозировки, пептиды, маппер и диагностика.',
        'PK/PD, dosing, peptides, mapper and diagnostics.',
      ),
      meta: pick(locale, 'PK/PD · дозировки · пептиды', 'PK/PD · dosing · peptides'),
    },
    {
      id: 'info',
      icon: 'articles',
      title: pick(locale, 'Каталог и знания', 'Catalog & knowledge'),
      text: pick(
        locale,
        'Каталог веществ, механизмы, побочные эффекты и взаимодействия.',
        'Substance catalog, mechanisms, side effects and interactions.',
      ),
      meta: catalogLabel,
    },
  ];

  const open = (subTab: string, routeTitle?: string) => {
    onOpen(routeTitle ? { tab: 'pharma', subTab, title: routeTitle } : { tab: 'pharma', subTab });
  };

  const cardClassName = (card: HubCardDef) => {
    if (card.span === 'wide') return 'd-hub-card d-hub-card--wide';
    if (card.span === 'half') return 'd-hub-card d-hub-card--half';
    if (card.span === 'full') return 'd-hub-card d-hub-card--full';
    return 'd-hub-card';
  };

  return (
    <section className="d-hub" data-desktop-hub="pharma" aria-labelledby="d-hub-pharma-title">
      <span id="d-hub-pharma-title" hidden>
        {title}
      </span>
      <DesktopPageHeader
        eyebrow={pick(locale, 'ФАРМА', 'PHARMA')}
        title={title}
        subtitle={pick(
          locale,
          'Курс, риск, калькуляторы и каталог веществ.',
          'Course, risk, calculators and substance catalog.',
        )}
        meta={chips.map((chip) => (
          <span className="d-chip" data-chip={chip.id} key={`pharma-chip-${chip.id}`}>
            {chip.text}
          </span>
        ))}
        actions={
          <>
            <button type="button" className="d-btn d-btn-primary" onClick={() => open('course', courseTitle)}>
              {pick(locale, 'Открыть курс', 'Open course')}
            </button>
            <button type="button" className="d-btn" onClick={() => open('info')}>
              {pick(locale, 'Каталог', 'Catalog')}
            </button>
          </>
        }
      />
      {loadError ? (
        <DesktopErrorState
          title={pick(locale, 'Не удалось загрузить фарму', "Couldn't load pharma")}
          text={pick(
            locale,
            'Не получилось прочитать данные курса или риска. Попробуйте ещё раз.',
            "Couldn't read course or risk data. Please try again.",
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
                <aside className="d-hub-card d-hub-card--summary" data-hub-summary="pharma" aria-label={summaryTitle}>
                  <div className="d-hub-summary-head">
                    <span className="d-hub-summary-title">{summaryTitle}</span>
                    <span className="d-hub-summary-badge">{summaryBadge}</span>
                  </div>
                  <div className="d-hub-summary-body">
                    {data.courseCount === 0 ? (
                      <DesktopEmptyState
                        className="d-hub-summary-empty"
                        icon={<DesktopIcon name="course" size={20} />}
                        title={pick(locale, 'Курс не задан', 'No course set')}
                      />
                    ) : null}
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'В курсе', 'In course')}</span>
                      <span className="d-hub-metric-value">{data.courseCount}</span>
                    </div>
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Каталог', 'Catalog')}</span>
                      <span className="d-hub-metric-value">{data.catalogCount}</span>
                    </div>
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Риск', 'Risk')}</span>
                      <span className="d-hub-metric-value">{summaryRisk}</span>
                    </div>
                  </div>
                  <div className="d-hub-summary-foot">
                    <button type="button" className="d-btn d-btn-ghost" onClick={() => open('course', courseTitle)}>
                      {pick(locale, 'Открыть курс', 'Open course')}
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
