/**
 * DesktopHubSupport.tsx — хаб «БАДы» Windows-десктопа (Precision Glass Workspace).
 *
 * Данные только из localStorage (read-only, try/catch на каждый ключ):
 * - `he_support_plan_result` → фолбэк `he_general_plan` — JSON-массив id плана;
 * - `he_support_diary` — массив дней `{date, substances: {id: {taken, doses?}}}`;
 *   прогресс за сегодня считается по тем же единицам приёма, что и
 *   `support-diary-logic.ts` (`intakeDoseUnits`), — без импорта тяжёлых движков.
 * Битый/чужой JSON даёт честные нули и «сегодня: нет данных». Заголовок —
 * через `DesktopPageHeader`, пустое summary — через `DesktopEmptyState`; строки
 * переключаются `useLocale()`/`pick()` (RU/EN). Сбой чтения не маскируется
 * нулями: сетка заменяется `DesktopErrorState` с retry (тик состояния).
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import { intakeDoseUnits } from '../../../core/support-diary-units';
import { pick, useLocale } from '../../../data/interactions-labels';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopErrorState } from '../DesktopErrorState';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';
import { DesktopPageHeader } from '../DesktopPageHeader';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

export interface SupportHubData {
  /** Уникальные id в плане поддержки (he_support_plan_result → he_general_plan). */
  planCount: number;
  /** Число дней в дневнике приёма (he_support_diary). */
  diaryEntries: number;
  /** Принято единиц приёма сегодня; null — записи за сегодня нет. */
  todayTaken: number | null;
  /** Всего единиц приёма сегодня (план ∪ записи дня); null — записи за сегодня нет. */
  todayTotal: number | null;
}

const EMPTY_SUPPORT_DATA: SupportHubData = {
  planCount: 0,
  diaryEntries: 0,
  todayTaken: null,
  todayTotal: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readJson(key: string): unknown {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function readPlanIds(): string[] {
  for (const key of ['he_support_plan_result', 'he_general_plan']) {
    const parsed = readJson(key);
    if (!Array.isArray(parsed)) continue;
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    if (ids.length > 0) return ids;
  }
  return [];
}

function readDiarySubstancesByDate(): Map<string, Record<string, unknown>> {
  const byDate = new Map<string, Record<string, unknown>>();
  const parsed = readJson('he_support_diary');
  if (!Array.isArray(parsed)) return byDate;
  for (const item of parsed) {
    if (!isRecord(item)) continue;
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    if (!isIsoDate(date)) continue;
    if (!isRecord(item.substances)) continue;
    const prev = byDate.get(date);
    byDate.set(date, prev ? { ...prev, ...item.substances } : { ...item.substances });
  }
  return byDate;
}

/** Сводка хаба «БАДы»; не бросает на битом/чужом storage. */
export function readSupportHubData(today: string = localIsoDate()): SupportHubData {
  const planIds = readPlanIds();
  const subsByDate = readDiarySubstancesByDate();
  const todaySubs = subsByDate.get(today) ?? null;

  let todayTaken: number | null = null;
  let todayTotal: number | null = null;
  if (todaySubs) {
    const ids = new Set<string>(planIds);
    for (const id of Object.keys(todaySubs)) ids.add(id);
    let taken = 0;
    let total = 0;
    for (const id of ids) {
      const units = intakeDoseUnits(todaySubs[id]);
      total += units.total;
      taken += units.taken;
    }
    if (total > 0) {
      todayTaken = taken;
      todayTotal = total;
    }
  }

  return { planCount: planIds.length, diaryEntries: subsByDate.size, todayTaken, todayTotal };
}

interface HubCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  text: string;
  meta: string;
  span?: 'wide' | 'half' | 'full';
}

export const DesktopHubSupport: React.FC<DesktopHubProps> = ({ onOpen }) => {
  const locale = useLocale();
  const [, setReloadTick] = React.useState(0);
  const reload = () => setReloadTick((tick) => tick + 1);

  let loadError = false;
  let data: SupportHubData = EMPTY_SUPPORT_DATA;
  try {
    data = readSupportHubData();
  } catch {
    data = EMPTY_SUPPORT_DATA;
    loadError = true;
  }

  const title = pick(locale, 'Поддержка', 'Support');
  const diaryTitle = pick(locale, 'Дневник БАДов', 'Supplement diary');
  const summaryTitle = pick(locale, 'Стек на сегодня', "Today's stack");

  const todayLabel =
    data.todayTaken != null && data.todayTotal != null
      ? pick(locale, `сегодня: ${data.todayTaken}/${data.todayTotal}`, `today: ${data.todayTaken}/${data.todayTotal}`)
      : pick(locale, 'сегодня: нет данных', 'today: no data');
  const todaySummary =
    data.todayTaken != null && data.todayTotal != null
      ? `${data.todayTaken}/${data.todayTotal}`
      : pick(locale, 'нет данных', 'no data');
  const todayProgress =
    data.todayTaken != null && data.todayTotal != null && data.todayTotal > 0
      ? {
          taken: data.todayTaken,
          total: data.todayTotal,
          pct: Math.max(0, Math.min(100, Math.round((data.todayTaken / data.todayTotal) * 100))),
        }
      : null;

  const chips = [
    { id: 'plan', text: pick(locale, `в плане: ${data.planCount}`, `in plan: ${data.planCount}`) },
    {
      id: 'diary',
      text: pick(locale, `записей дневника: ${data.diaryEntries}`, `diary entries: ${data.diaryEntries}`),
    },
    { id: 'today', text: todayLabel },
  ];

  const cards: HubCardDef[] = [
    {
      id: 'diary',
      icon: 'journal',
      title: pick(locale, 'Дневник и избранное', 'Diary & favorites'),
      text: pick(
        locale,
        'Приём по дням, приверженность и избранные позиции.',
        'Intake by day, adherence and favorites.',
      ),
      meta:
        data.diaryEntries > 0
          ? pick(locale, `записей: ${data.diaryEntries}`, `entries: ${data.diaryEntries}`)
          : pick(locale, 'записей пока нет', 'no entries yet'),
      span: 'wide',
    },
    {
      id: 'calculator',
      icon: 'plan',
      title: pick(locale, 'Калькулятор поддержки', 'Support calculator'),
      text: pick(
        locale,
        'Подбор стека, синергии, эффективные дозы и совместимость.',
        'Stack builder, synergies, effective doses and compatibility.',
      ),
      meta:
        data.planCount > 0
          ? pick(locale, `в плане: ${data.planCount}`, `in plan: ${data.planCount}`)
          : pick(locale, 'план не собран', 'plan not built'),
    },
    {
      id: 'protocols',
      icon: 'course',
      title: pick(locale, 'Протоколы поддержки', 'Support protocols'),
      text: pick(
        locale,
        'Готовые схемы поддержки по системам и периодам.',
        'Ready-made support schemes by system and period.',
      ),
      meta: pick(locale, 'протоколы по системам', 'protocols by system'),
    },
    {
      id: 'info',
      icon: 'health',
      title: pick(locale, 'Общая информация', 'General information'),
      text: pick(
        locale,
        'Общая информация, ограничения и правила приёма.',
        'General information, limitations and intake rules.',
      ),
      meta: pick(locale, 'справочник', 'reference'),
    },
    {
      id: 'catalog',
      icon: 'articles',
      title: pick(locale, 'Каталог', 'Catalog'),
      text: pick(
        locale,
        'Препараты поддержки: формы, дозы и доказательность.',
        'Support agents: forms, doses and evidence.',
      ),
      meta: pick(locale, 'каталог препаратов', 'catalog of agents'),
    },
    {
      id: 'symptoms',
      icon: 'symptoms',
      title: pick(locale, 'Дневник симптомов', 'Symptom diary'),
      text: pick(
        locale,
        'Наблюдения за самочувствием и побочными эффектами.',
        'Well-being and side effect observations.',
      ),
      meta: pick(locale, 'дневник наблюдений', 'observation diary'),
    },
    {
      id: 'women',
      icon: 'support',
      title: pick(locale, 'Женщины и ААС', 'Women & AAS'),
      text: pick(
        locale,
        'Особенности поддержки и рисков у женщин на ААС.',
        'Support and risk specifics for women on AAS.',
      ),
      meta: pick(locale, 'отдельный раздел', 'dedicated section'),
    },
  ];

  const open = (subTab: string, routeTitle?: string) => {
    onOpen(routeTitle ? { tab: 'support', subTab, title: routeTitle } : { tab: 'support', subTab });
  };

  const cardClassName = (card: HubCardDef) => {
    if (card.span === 'wide') return 'd-hub-card d-hub-card--wide';
    if (card.span === 'half') return 'd-hub-card d-hub-card--half';
    if (card.span === 'full') return 'd-hub-card d-hub-card--full';
    return 'd-hub-card';
  };

  return (
    <section className="d-hub" data-desktop-hub="support" aria-labelledby="d-hub-support-title">
      <span id="d-hub-support-title" hidden>
        {title}
      </span>
      <DesktopPageHeader
        eyebrow={pick(locale, 'БАДЫ', 'SUPPLEMENTS')}
        title={title}
        subtitle={pick(
          locale,
          'Стек, протоколы, дневник приёма и симптомы в одном месте.',
          'Stack, protocols, intake diary and symptoms in one place.',
        )}
        meta={chips.map((chip) => (
          <span className="d-chip" data-chip={chip.id} key={`support-chip-${chip.id}`}>
            {chip.text}
          </span>
        ))}
        actions={
          <>
            <button type="button" className="d-btn d-btn-primary" onClick={() => open('diary', diaryTitle)}>
              {pick(locale, 'Дневник приёма', 'Intake diary')}
            </button>
            <button type="button" className="d-btn" onClick={() => open('calculator')}>
              {pick(locale, 'Калькулятор', 'Calculator')}
            </button>
          </>
        }
      />
      {loadError ? (
        <DesktopErrorState
          title={pick(locale, 'Не удалось загрузить БАДы', "Couldn't load supplements")}
          text={pick(
            locale,
            'Не получилось прочитать план приёма или дневник. Попробуйте ещё раз.',
            "Couldn't read the intake plan or diary. Please try again.",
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
                <aside className="d-hub-card d-hub-card--summary" data-hub-summary="support" aria-label={summaryTitle}>
                  <div className="d-hub-summary-head">
                    <span className="d-hub-summary-title">{summaryTitle}</span>
                    <span className="d-hub-summary-badge">{todayLabel}</span>
                  </div>
                  <div className="d-hub-summary-body">
                    {data.planCount === 0 ? (
                      <DesktopEmptyState
                        className="d-hub-summary-empty"
                        icon={<DesktopIcon name="support" size={20} />}
                        title={pick(locale, 'План приёма не задан', 'Intake plan not set')}
                      />
                    ) : null}
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'В плане', 'In plan')}</span>
                      <span className="d-hub-metric-value">{data.planCount}</span>
                    </div>
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Записей дневника', 'Diary entries')}</span>
                      <span className="d-hub-metric-value">{data.diaryEntries}</span>
                    </div>
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Сегодня', 'Today')}</span>
                      <span className="d-hub-metric-value">{todaySummary}</span>
                    </div>
                    {todayProgress ? (
                      <div
                        className="d-hub-meter"
                        role="img"
                        aria-label={pick(
                          locale,
                          `Принято сегодня: ${todayProgress.taken} из ${todayProgress.total}`,
                          `Taken today: ${todayProgress.taken} of ${todayProgress.total}`,
                        )}
                      >
                        <span className="d-hub-meter-fill" style={{ width: `${todayProgress.pct}%` }} />
                      </div>
                    ) : null}
                  </div>
                  <div className="d-hub-summary-foot">
                    <button type="button" className="d-btn d-btn-ghost" onClick={() => open('diary', diaryTitle)}>
                      {diaryTitle}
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
