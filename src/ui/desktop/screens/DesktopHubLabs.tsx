/**
 * DesktopHubLabs.tsx — хаб «Анализы» Windows-десктопа (Precision Glass Workspace).
 *
 * Сводка по лаборатории: уникальные маркеры, отклонения, последний забор и
 * число записей дневника. Данные — `useDataLink().labs` (последнее значение по
 * коду) и зеркало `he_lab_diary` через `getLabDiary()`. Любое чтение обёрнуто в
 * try/catch: битый storage даёт честные нули и «нет заборов», а не падение.
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { useDataLink } from '../../../core/data-link';
import { isIsoDate } from '../../../core/local-date';
import { getLabDiary } from '../../../engines/lab-diary.engine';
import { RU_DEVIATIONS, RU_ENTRIES, RU_MARKERS, ruCount } from '../../../engines/ru-plural';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}

export interface LabsHubData {
  /** Уникальные коды маркеров (labs ∪ дневник); при отсутствии кодов — totalMarkers дневника. */
  markers: number;
  /** Доказанные отклонения последнего забора (дневник) или флаги isAbnormal (labs). */
  abnormal: number;
  /** Последняя дата забора `YYYY-MM-DD`, пустая строка — заборов нет. */
  lastDate: string;
  /** Число записей дневника; при пустом дневнике — число уникальных дат labs. */
  entries: number;
}

const EMPTY_LABS_DATA: LabsHubData = { markers: 0, abnormal: 0, lastDate: '', entries: 0 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function toNonNegInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

function formatIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : iso;
}

function readDiaryEntries(): unknown[] {
  try {
    const diary = getLabDiary();
    return Array.isArray(diary) ? diary : [];
  } catch {
    return [];
  }
}

/** Сводка хаба «Анализы»; не бросает на битых/чужих данных. */
export function readLabsHubData(labsInput: unknown): LabsHubData {
  const latestByCode = new Map<string, { date: string; isAbnormal: boolean }>();
  const labDates = new Set<string>();

  if (Array.isArray(labsInput)) {
    for (const item of labsInput) {
      if (!isRecord(item)) continue;
      const code = typeof item.code === 'string' ? item.code.trim() : '';
      if (!code) continue;
      const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
      const date = isIsoDate(rawDate) ? rawDate : '';
      if (date) labDates.add(date);
      const prev = latestByCode.get(code);
      // Последнее значение по коду: более старая или недатированная запись не перекрывает датированную.
      if (prev && prev.date && (!date || date < prev.date)) continue;
      latestByCode.set(code, { date: date || prev?.date || '', isAbnormal: item.isAbnormal === true });
    }
  }

  let diaryEntries = 0;
  let diaryLastDate = '';
  let latestEntry: Record<string, unknown> | null = null;
  const diaryCodes = new Set<string>();

  for (const item of readDiaryEntries()) {
    if (!isRecord(item)) continue;
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    if (!isIsoDate(date)) continue;
    diaryEntries += 1;
    if (date >= diaryLastDate) {
      diaryLastDate = date;
      latestEntry = item;
    }
    if (Array.isArray(item.markers)) {
      for (const marker of item.markers) {
        if (!isRecord(marker)) continue;
        const code = typeof marker.code === 'string' ? marker.code.trim() : '';
        if (code) diaryCodes.add(code);
      }
    }
  }

  let latestTotal = 0;
  let latestAbnormal = 0;
  let hasDiaryAbnormal = false;
  if (latestEntry) {
    const markers = Array.isArray(latestEntry.markers) ? latestEntry.markers : [];
    latestTotal = Math.max(toNonNegInt(latestEntry.totalMarkers) ?? 0, markers.length);
    if (latestTotal > 0) {
      const abnormalField = toNonNegInt(latestEntry.abnormalCount);
      const abnormalFromMarkers = markers.filter((m) => isRecord(m) && m.inRange === false).length;
      latestAbnormal = Math.min(abnormalField ?? abnormalFromMarkers, latestTotal);
      hasDiaryAbnormal = true;
    }
  }

  const codes = new Set<string>([...latestByCode.keys(), ...diaryCodes]);
  const markers = codes.size > 0 ? codes.size : latestTotal;
  const labLastDate = Array.from(labDates).sort().pop() ?? '';
  const lastDate = [labLastDate, diaryLastDate].filter(Boolean).sort().pop() ?? '';
  const entries = diaryEntries > 0 ? diaryEntries : labDates.size;

  let abnormal = 0;
  if (hasDiaryAbnormal) {
    abnormal = latestAbnormal;
  } else {
    for (const item of latestByCode.values()) {
      if (item.isAbnormal) abnormal += 1;
    }
  }

  return { markers, abnormal, lastDate, entries };
}

interface HubCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  text: string;
  meta: string;
  wide?: boolean;
}

export const DesktopHubLabs: React.FC<DesktopHubProps> = ({ onOpen }) => {
  let labsInput: unknown = [];
  try {
    const linked = useDataLink();
    labsInput = linked?.labs ?? [];
  } catch {
    labsInput = [];
  }

  let data: LabsHubData;
  try {
    data = readLabsHubData(labsInput);
  } catch {
    data = EMPTY_LABS_DATA;
  }

  const chips = [
    ruCount(data.markers, RU_MARKERS),
    ruCount(data.abnormal, RU_DEVIATIONS),
    data.lastDate ? `последний забор: ${formatIsoDate(data.lastDate)}` : 'нет заборов',
  ];

  const cards: HubCardDef[] = [
    {
      id: 'overview',
      icon: 'labs',
      title: 'Анализы · обзор',
      text: 'Ключевые биомаркеры, нормы и интерпретация последнего забора.',
      meta: data.markers > 0 ? `маркеров: ${data.markers} · отклонений: ${data.abnormal}` : 'нет данных',
      wide: true,
    },
    {
      id: 'diary',
      icon: 'journal',
      title: 'Дневник и архив',
      text: 'Заборы по датам, история значений и архив бланков.',
      meta: data.entries > 0 ? ruCount(data.entries, RU_ENTRIES) : 'записей пока нет',
    },
    {
      id: 'trends',
      icon: 'health',
      title: 'Тренды',
      text: 'Динамика маркеров на графиках за выбранный период.',
      meta: data.markers > 0 ? `маркеров: ${data.markers}` : 'нет данных для графика',
    },
    {
      id: 'catalog',
      icon: 'articles',
      title: 'Каталог маркеров',
      text: 'Справочник биомаркеров, единиц измерения и референсных норм.',
      meta: 'нормы и единицы',
    },
    {
      id: 'risks',
      icon: 'risks',
      title: 'Риски и индексы',
      text: 'Расчётные индексы и риски по лабораторным показателям.',
      meta: 'индексы и интерпретации',
    },
    {
      id: 'reports',
      icon: 'reports',
      title: 'Отчёты',
      text: 'Сводный отчёт по дневнику и маркерам для печати и экспорта.',
      meta: 'сводка по анализам',
    },
  ];

  const open = (subTab: string, title?: string) => {
    onOpen(title ? { tab: 'labs', subTab, title } : { tab: 'labs', subTab });
  };

  return (
    <section className="d-hub" data-desktop-hub="labs" aria-labelledby="d-hub-labs-title">
      <header className="d-page-header">
        <div className="d-page-header-text">
          <div className="d-page-eyebrow">АНАЛИЗЫ</div>
          <h1 className="d-page-title" id="d-hub-labs-title">
            Лаборатория
          </h1>
          <p className="d-page-sub">Биомаркеры, дневник заборов, тренды и отчёты в одном месте.</p>
          <div className="d-page-meta">
            {chips.map((chip, index) => (
              <span className="d-chip" key={`labs-chip-${index}`}>
                {chip}
              </span>
            ))}
          </div>
        </div>
        <div className="d-page-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => open('diary', 'Дневник анализов')}>
            Добавить анализы
          </button>
          <button type="button" className="d-btn" onClick={() => open('trends')}>
            Тренды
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
