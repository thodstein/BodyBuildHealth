/**
 * DesktopHubLabs.tsx — хаб «Анализы» Windows-десктопа (Precision Glass Workspace).
 *
 * Сводка по лаборатории: уникальные маркеры, отклонения, последний забор и
 * число записей дневника. Данные — `useDataLink().labs` (последнее значение по
 * коду) и зеркало `he_lab_diary` через `getLabDiary()`. Заголовок — через
 * `DesktopPageHeader`, пустое summary — через `DesktopEmptyState`; строки
 * переключаются `useLocale()`/`pick()` (RU/EN). Сбой чтения не маскируется
 * нулями: сетка заменяется `DesktopErrorState` с retry (тик состояния).
 */
import React from 'react';
import type { WorkspaceSection } from '../../../core/desktop-workspace';
import { useDataLink } from '../../../core/data-link';
import { isIsoDate } from '../../../core/local-date';
import type { Locale } from '../../../data/interactions-labels';
import { pick, useLocale } from '../../../data/interactions-labels';
import { getLabDiary } from '../../../engines/lab-diary.engine';
import { RU_DEVIATIONS, RU_ENTRIES, RU_MARKERS, ruCount } from '../../../engines/ru-plural';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopErrorState } from '../DesktopErrorState';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';
import { DesktopPageHeader } from '../DesktopPageHeader';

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

/** Английский счёт: «1 marker» / «2 markers» (для RU — `ruCount`). */
function enCount(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function markersLabel(locale: Locale, n: number): string {
  return locale === 'en' ? enCount(n, 'marker', 'markers') : ruCount(n, RU_MARKERS);
}

function deviationsLabel(locale: Locale, n: number): string {
  return locale === 'en' ? enCount(n, 'deviation', 'deviations') : ruCount(n, RU_DEVIATIONS);
}

function entriesLabel(locale: Locale, n: number): string {
  return locale === 'en' ? enCount(n, 'entry', 'entries') : ruCount(n, RU_ENTRIES);
}

/** ISO-дата `YYYY-MM-DD` → `ДД.ММ.ГГГГ` (ru-RU) или `ММ/ДД/ГГГГ` (en-US). */
function formatIsoDate(iso: string, locale: Locale = 'ru'): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return locale === 'en' ? `${match[2]}/${match[3]}/${match[1]}` : `${match[3]}.${match[2]}.${match[1]}`;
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

function markerMeta(value: unknown, unit: unknown, fallbackDate: string, locale: Locale): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const unitText = typeof unit === 'string' ? unit.trim() : '';
    return unitText ? `${value} ${unitText}` : String(value);
  }
  return fallbackDate ? formatIsoDate(fallbackDate, locale) : '';
}

/** Сводка и список последних отклонений; не бросает на битых/чужих данных. */
function readLabsHubDetails(labsInput: unknown, locale: Locale = 'ru'): LabsHubDetails {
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
        meta: markerMeta(item.value, item.unit, resolvedDate, locale),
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
          meta: markerMeta(marker.value, marker.unit, isIsoDate(entryDate) ? entryDate : '', locale),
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
  // Хуки вызываются безусловно на верхнем уровне: try/catch вокруг хука ломал бы
  // порядок хуков при исключении. Глушим только чтение данных из снимка.
  const linked = useDataLink();
  const locale = useLocale();
  const [, setReloadTick] = React.useState(0);
  const reload = () => setReloadTick((tick) => tick + 1);

  let loadError = false;
  let details: LabsHubDetails = { data: EMPTY_LABS_DATA, deviations: [] };
  try {
    details = readLabsHubDetails(linked?.labs ?? [], locale);
  } catch {
    details = { data: EMPTY_LABS_DATA, deviations: [] };
    loadError = true;
  }
  const { data, deviations } = details;

  const title = pick(locale, 'Лаборатория', 'Laboratory');
  const diaryTitle = pick(locale, 'Дневник анализов', 'Lab diary');
  const deviationsTitle = pick(locale, 'Последние отклонения', 'Latest deviations');

  const chips = [
    { id: 'markers', text: markersLabel(locale, data.markers) },
    { id: 'abnormal', text: deviationsLabel(locale, data.abnormal) },
    {
      id: 'last',
      text: data.lastDate
        ? pick(
            locale,
            `последний забор: ${formatIsoDate(data.lastDate, locale)}`,
            `last draw: ${formatIsoDate(data.lastDate, locale)}`,
          )
        : pick(locale, 'нет заборов', 'no draws'),
    },
  ];

  const cards: HubCardDef[] = [
    {
      id: 'diary',
      icon: 'journal',
      title: pick(locale, 'Дневник и архив', 'Diary & archive'),
      text: pick(
        locale,
        'Заборы по датам, история значений и архив бланков.',
        'Lab draws by date, value history and archived forms.',
      ),
      meta: data.entries > 0 ? entriesLabel(locale, data.entries) : pick(locale, 'записей пока нет', 'no entries yet'),
      span: 'wide',
    },
    {
      id: 'overview',
      icon: 'labs',
      title: pick(locale, 'Анализы · обзор', 'Labs · overview'),
      text: pick(
        locale,
        'Ключевые биомаркеры, нормы и интерпретация последнего забора.',
        'Key biomarkers, reference ranges and interpretation of the latest draw.',
      ),
      meta:
        data.markers > 0
          ? pick(
              locale,
              `маркеров: ${data.markers} · отклонений: ${data.abnormal}`,
              `markers: ${data.markers} · deviations: ${data.abnormal}`,
            )
          : pick(locale, 'нет данных', 'no data'),
    },
    {
      id: 'trends',
      icon: 'health',
      title: pick(locale, 'Тренды', 'Trends'),
      text: pick(
        locale,
        'Динамика маркеров на графиках за выбранный период.',
        'Marker dynamics charts for the selected period.',
      ),
      meta:
        data.markers > 0
          ? pick(locale, `маркеров: ${data.markers}`, `markers: ${data.markers}`)
          : pick(locale, 'нет данных для графика', 'no data for chart'),
    },
    {
      id: 'catalog',
      icon: 'articles',
      title: pick(locale, 'Каталог маркеров', 'Marker catalog'),
      text: pick(
        locale,
        'Справочник биомаркеров, единиц измерения и референсных норм.',
        'Reference guide to biomarkers, units and reference ranges.',
      ),
      meta: pick(locale, 'нормы и единицы', 'ranges and units'),
    },
    {
      id: 'risks',
      icon: 'risks',
      title: pick(locale, 'Риски и индексы', 'Risks & indices'),
      text: pick(
        locale,
        'Расчётные индексы и риски по лабораторным показателям.',
        'Calculated indices and risks from lab markers.',
      ),
      meta: pick(locale, 'индексы и интерпретации', 'indices and interpretation'),
      span: 'half',
    },
    {
      id: 'reports',
      icon: 'reports',
      title: pick(locale, 'Отчёты', 'Reports'),
      text: pick(
        locale,
        'Сводный отчёт по дневнику и маркерам для печати и экспорта.',
        'Summary report on diary and markers for print and export.',
      ),
      meta: pick(locale, 'сводка по анализам', 'lab summary'),
      span: 'half',
    },
  ];

  const open = (subTab: string, routeTitle?: string) => {
    onOpen(routeTitle ? { tab: 'labs', subTab, title: routeTitle } : { tab: 'labs', subTab });
  };

  const cardClassName = (card: HubCardDef) => {
    if (card.span === 'wide') return 'd-hub-card d-hub-card--wide';
    if (card.span === 'half') return 'd-hub-card d-hub-card--half';
    if (card.span === 'full') return 'd-hub-card d-hub-card--full';
    return 'd-hub-card';
  };

  return (
    <section className="d-hub" data-desktop-hub="labs" aria-labelledby="d-hub-labs-title">
      <span id="d-hub-labs-title" hidden>
        {title}
      </span>
      <DesktopPageHeader
        eyebrow={pick(locale, 'АНАЛИЗЫ', 'LABS')}
        title={title}
        subtitle={pick(
          locale,
          'Биомаркеры, дневник заборов, тренды и отчёты в одном месте.',
          'Biomarkers, lab diary, trends and reports in one place.',
        )}
        meta={chips.map((chip) => (
          <span className="d-chip" data-chip={chip.id} key={`labs-chip-${chip.id}`}>
            {chip.text}
          </span>
        ))}
        actions={
          <>
            <button type="button" className="d-btn d-btn-primary" onClick={() => open('diary', diaryTitle)}>
              {pick(locale, 'Добавить анализы', 'Add lab results')}
            </button>
            <button type="button" className="d-btn" onClick={() => open('trends')}>
              {pick(locale, 'Тренды', 'Trends')}
            </button>
          </>
        }
      />
      {loadError ? (
        <DesktopErrorState
          title={pick(locale, 'Не удалось загрузить анализы', "Couldn't load labs")}
          text={pick(
            locale,
            'Не получилось прочитать дневник анализов или снимок данных. Попробуйте ещё раз.',
            "Couldn't read the lab diary or data snapshot. Please try again.",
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
                <aside className="d-hub-card d-hub-card--summary" data-hub-summary="labs" aria-label={deviationsTitle}>
                  <div className="d-hub-summary-head">
                    <span className="d-hub-summary-title">{deviationsTitle}</span>
                    <span className="d-hub-summary-badge">{markersLabel(locale, data.markers)}</span>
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
                      <DesktopEmptyState
                        className="d-hub-summary-empty"
                        icon={<DesktopIcon name="labs" size={20} />}
                        title={pick(
                          locale,
                          'Отклонений нет или данные не загружены',
                          'No deviations or data not loaded',
                        )}
                      />
                    )}
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Маркеров', 'Markers')}</span>
                      <span className="d-hub-metric-value">{data.markers}</span>
                    </div>
                    <div className="d-hub-metric">
                      <span className="d-hub-metric-label">{pick(locale, 'Отклонений', 'Deviations')}</span>
                      <span className="d-hub-metric-value">{data.abnormal}</span>
                    </div>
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
