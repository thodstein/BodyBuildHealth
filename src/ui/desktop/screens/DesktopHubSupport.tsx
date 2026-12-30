/**
 * DesktopHubSupport.tsx — хаб «БАДы» Windows-десктопа (Precision Glass Workspace).
 *
 * Данные только из localStorage (read-only, try/catch на каждый ключ):
 * - `he_support_plan_result` → фолбэк `he_general_plan` — JSON-массив id плана;
 * - `he_support_diary` — массив дней `{date, substances: {id: {taken, doses?}}}`;
 *   прогресс за сегодня считается по тем же единицам приёма, что и
 *   `support-diary-logic.ts` (`intakeDoseUnits`), — без импорта тяжёлых движков.
 * Битый/чужой JSON даёт честные нули и «сегодня: нет данных».
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import { intakeDoseUnits } from '../../../core/support-diary-units';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';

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
  wide?: boolean;
}

export const DesktopHubSupport: React.FC<DesktopHubProps> = ({ onOpen }) => {
  let data: SupportHubData;
  try {
    data = readSupportHubData();
  } catch {
    data = EMPTY_SUPPORT_DATA;
  }

  const todayLabel =
    data.todayTaken != null && data.todayTotal != null
      ? `сегодня: ${data.todayTaken}/${data.todayTotal}`
      : 'сегодня: нет данных';

  const chips = [`в плане: ${data.planCount}`, `записей дневника: ${data.diaryEntries}`, todayLabel];

  const cards: HubCardDef[] = [
    {
      id: 'calculator',
      icon: 'plan',
      title: 'Калькулятор поддержки',
      text: 'Подбор стека, синергии, эффективные дозы и совместимость.',
      meta: data.planCount > 0 ? `в плане: ${data.planCount}` : 'план не собран',
      wide: true,
    },
    {
      id: 'protocols',
      icon: 'course',
      title: 'Протоколы поддержки',
      text: 'Готовые схемы поддержки по системам и периодам.',
      meta: 'протоколы по системам',
    },
    {
      id: 'info',
      icon: 'health',
      title: 'Общая информация',
      text: 'Общая информация, ограничения и правила приёма.',
      meta: 'справочник',
    },
    {
      id: 'catalog',
      icon: 'articles',
      title: 'Каталог',
      text: 'Препараты поддержки: формы, дозы и доказательность.',
      meta: 'каталог препаратов',
    },
    {
      id: 'diary',
      icon: 'journal',
      title: 'Дневник и избранное',
      text: 'Приём по дням, приверженность и избранные позиции.',
      meta: data.diaryEntries > 0 ? `записей: ${data.diaryEntries}` : 'записей пока нет',
    },
    {
      id: 'symptoms',
      icon: 'symptoms',
      title: 'Дневник симптомов',
      text: 'Наблюдения за самочувствием и побочными эффектами.',
      meta: 'дневник наблюдений',
    },
    {
      id: 'women',
      icon: 'support',
      title: 'Женщины и ААС',
      text: 'Особенности поддержки и рисков у женщин на ААС.',
      meta: 'отдельный раздел',
    },
  ];

  const open = (subTab: string, title?: string) => {
    onOpen(title ? { tab: 'support', subTab, title } : { tab: 'support', subTab });
  };

  return (
    <section className="d-hub" data-desktop-hub="support" aria-labelledby="d-hub-support-title">
      <header className="d-page-header">
        <div className="d-page-header-text">
          <div className="d-page-eyebrow">БАДЫ</div>
          <h1 className="d-page-title" id="d-hub-support-title">
            Поддержка
          </h1>
          <p className="d-page-sub">Стек, протоколы, дневник приёма и симптомы в одном месте.</p>
          <div className="d-page-meta">
            {chips.map((chip, index) => (
              <span className="d-chip" key={`support-chip-${index}`}>
                {chip}
              </span>
            ))}
          </div>
        </div>
        <div className="d-page-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => open('diary', 'Дневник БАДов')}>
            Дневник приёма
          </button>
          <button type="button" className="d-btn" onClick={() => open('calculator')}>
            Калькулятор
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
