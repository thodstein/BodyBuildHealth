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

interface LatestLabMarker {
  date: string;
  isAbnormal: boolean;
  title: string;
  meta: string;
}

interface LabsDeviation {
  title: string;
  meta: string;
}

interface LabsHubDetails {
  data: LabsHubData;
  deviations: LabsDeviation[];
}

function markerTitle(name: unknown, code: string): string {
  const text = typeof name === 'string' ? name.trim() : '';
  return text || code;
}

function markerMeta(value: unknown, unit: unknown, fallbackDate: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const unitText = typeof unit === 'string' ? unit.trim() : '';
    return unitText ? `${value} ${unitText}` : String(value);
  }
  return fallbackDate ? formatIsoDate(fallbackDate) : '';
}

/** Сводка и список последних отклонений; не бросает на битых/чужих данных. */
function readLabsHubDetails(labsInput: unknown): LabsHubDetails {
  const latestByCode = new Map<string, LatestLabMarker>();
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
      const resolvedDate = date || prev?.date || '';
      latestByCode.set(code, {
        date: resolvedDate,
        isAbnormal: item.isAbnormal === true,
        title: markerTitle(item.name, code),
        meta: markerMeta(item.value, item.unit, resolvedDate),
      });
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
  const diaryDeviations: LabsDeviation[] = [];
  if (latestEntry) {
    const markers = Array.isArray(latestEntry.markers) ? latestEntry.markers : [];
    latestTotal = Math.max(toNonNegInt(latestEntry.totalMarkers) ?? 0, markers.length);
    if (latestTotal > 0) {
      const abnormalField = toNonNegInt(latestEntry.abnormalCount);
      const abnormalFromMarkers = markers.filter((m) => isRecord(m) && m.inRange === false).length;
      latestAbnormal = Math.min(abnormalField ?? abnormalFromMarkers, latestTotal);
      hasDiaryAbnormal = true;
      const entryDate = typeof latestEntry.date === 'string' ? latestEntry.date.trim() : '';
      for (const marker of markers) {
        if (!isRecord(marker) || marker.inRange !== false) continue;
        const code = typeof marker.code === 'string' ? marker.code.trim() : '';
        const title = markerTitle(marker.name, code);
        if (!title) continue;
        diaryDeviations.push({
          title,
          meta: markerMeta(marker.value, marker.unit, isIsoDate(entryDate) ? entryDate : ''),
        });
      }
    }
  }

  const codes = new Set<string>([...latestByCode.keys(), ...diaryCodes]);
  const markers = codes.size > 0 ? codes.size : latestTotal;
  const labLastDate = Array.from(labDates).sort().pop() ?? '';
  const lastDate = [labLastDate, diaryLastDate].filter(Boolean).sort().pop() ?? '';
  const entries = diaryEntries > 0 ? diaryEntries : labDates.size;

  let abnormal = 0;
  const labsDeviations: LabsDeviation[] = [];
  if (hasDiaryAbnormal) {
    abnormal = latestAbnormal;
  } else {
    for (const item of latestByCode.values()) {
      if (item.isAbnormal) {
        abnormal += 1;
        labsDeviations.push({ title: item.title, meta: item.meta });
      }
    }
  }

  return {
    data: { markers, abnormal, lastDate, entries },
    deviations: (hasDiaryAbnormal ? diaryDeviations : labsDeviations).slice(0, 4),
  };
}

/** Сводка хаба «Анализы»; не бросает на битых/чужих данных. */
export function readLabsHubData(labsInput: unknown): LabsHubData {
  return readLabsHubDetails(labsInput).data;
}

interface HubCardDef {
  id: string;
  icon: DesktopIconName;
  title: string;
  text: string;
  meta: string;
  span?: 'wide' | 'half' | 'full';
}

export const DesktopHubLabs: React.FC<DesktopHubProps> = ({ onOpen }) => {
  // Хук вызывается безусловно на верхнем уровне: try/catch вокруг хука ломал бы
  // порядок хуков при исключении. Глушим только чтение данных из снимка.
  const linked = useDataLink();
  let labsInput: unknown = [];
  try {
    labsInput = linked?.labs ?? [];
  } catch {
    labsInput = [];
  }

  let details: LabsHubDetails;
  try {
    details = readLabsHubDetails(labsInput);
  } catch {
    details = { data: EMPTY_LABS_DATA, deviations: [] };
  }
  const { data, deviations } = details;

  const chips = [
    { id: 'markers', text: ruCount(data.markers, RU_MARKERS) },
    { id: 'abnormal', text: ruCount(data.abnormal, RU_DEVIATIONS) },
    { id: 'last', text: data.lastDate ? `последний забор: ${formatIsoDate(data.lastDate)}` : 'нет заборов' },
  ];

  const cards: HubCardDef[] = [
    {
      id: 'diary',
      icon: 'journal',
      title: 'Дневник и архив',
      text: 'Заборы по датам, история значений и архив бланков.',
      meta: data.entries > 0 ? ruCount(data.entries, RU_ENTRIES) : 'записей пока нет',
      span: 'wide',
    },
    {
      id: 'overview',
      icon: 'labs',
      title: 'Анализы · обзор',
      text: 'Ключевые биомаркеры, нормы и интерпретация последнего забора.',
      meta: data.markers > 0 ? `маркеров: ${data.markers} · отклонений: ${data.abnormal}` : 'нет данных',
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
      span: 'half',
    },
    {
      id: 'reports',
      icon: 'reports',
      title: 'Отчёты',
      text: 'Сводный отчёт по дневнику и маркерам для печати и экспорта.',
      meta: 'сводка по анализам',
      span: 'half',
    },
  ];

  const open = (subTab: string, title?: string) => {
    onOpen(title ? { tab: 'labs', subTab, title } : { tab: 'labs', subTab });
  };

  const cardClassName = (card: HubCardDef) => {
    if (card.span === 'wide') return 'd-hub-card d-hub-card--wide';
    if (card.span === 'half') return 'd-hub-card d-hub-card--half';
    if (card.span === 'full') return 'd-hub-card d-hub-card--full';
    return 'd-hub-card';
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
            {chips.map((chip) => (
              <span className="d-chip" data-chip={chip.id} key={`labs-chip-${chip.id}`}>
                {chip.text}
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
              <aside
                className="d-hub-card d-hub-card--summary"
                data-hub-summary="labs"
                aria-label="Последние отклонения"
              >
                <div className="d-hub-summary-head">
                  <span className="d-hub-summary-title">Последние отклонения</span>
                  <span className="d-hub-summary-badge">{ruCount(data.markers, RU_MARKERS)}</span>
                </div>
                <div className="d-hub-summary-body">
                  {deviations.length > 0 ? (
                    <ul className="d-hub-list">
                      {deviations.map((deviation, deviationIndex) => (
                        <li className="d-hub-list-row" key={`labs-deviation-${deviationIndex}`}>
                          <span className="d-hub-list-title">{deviation.title}</span>
                          <span className="d-hub-list-meta">{deviation.meta}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="d-hub-summary-empty">Отклонений нет или данные не загружены</p>
                  )}
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">Маркеров</span>
                    <span className="d-hub-metric-value">{data.markers}</span>
                  </div>
                  <div className="d-hub-metric">
                    <span className="d-hub-metric-label">Отклонений</span>
                    <span className="d-hub-metric-value">{data.abnormal}</span>
                  </div>
                </div>
                <div className="d-hub-summary-foot">
                  <button type="button" className="d-btn d-btn-ghost" onClick={() => open('diary', 'Дневник анализов')}>
                    Дневник анализов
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
