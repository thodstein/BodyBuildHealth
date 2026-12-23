/**
 * StrengthProgramCatalogScreen.tsx — экран каталога готовых программ (W3A, TP-A-04…A-07/A-10):
 * поиск, фильтры-чипы (спорт/уровень/период/недели/дни/оборудование), секции SS-циклов
 * и внешних LMS-шаблонов (только чтение), карточки с превью/гейтами/происхождением,
 * выбор 2 программ и панель сравнения фактов.
 *
 * Только kit-контролы/константы StrengthUI: без нативных селектов и чекбоксов (hostile API);
 * все кнопки type="button", тач-цели ≥44px, счётчик/статусы — role="status"/aria-live.
 */
import React from 'react';
import {
  buildStrengthSportProgramCatalog,
  catalogSummary,
  filterProgramCatalog,
  type StrengthSportCatalogFilter,
  type StrengthSportCatalogItemMatch,
  type StrengthSportCatalogSport,
  type StrengthSportProgramCatalogItem,
} from '../../../engines/strength-sport/strength-sport-program-catalog.engine';
import type { StrengthSportGateProfile } from '../../../engines/strength-sport/strength-sport-program-gates.engine';
import {
  CYCLES_GUIDE_DISCLAIMER,
  CYCLES_GUIDE_LEVEL_LABEL_RU,
  CYCLES_GUIDE_PERIOD_LABEL_RU,
} from '../../../engines/strength-sport/strength-sport-cycles-guide.engine';
import { StrengthProgramCard } from './StrengthProgramCard';
import { StrengthProgramCompare } from './StrengthProgramCompare';
import {
  ACCENT_BORDER,
  BTN_SMALL,
  CHIP,
  CHIP_ACTIVE,
  GLASS_BORDER,
  INPUT,
  RADIUS_MD,
  SEPARATOR,
  TEXT_1,
  TEXT_2,
  TEXT_3,
} from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface StrengthProgramCatalogScreenProps {
  items?: StrengthSportProgramCatalogItem[];
  profile?: StrengthSportGateProfile;
  onBack?: () => void;
  onPickForAdapt?: (item: StrengthSportProgramCatalogItem) => void;
  onOpenSaved?: () => void;
  initialFilters?: Partial<StrengthSportCatalogFilter>;
}

type WeeksBucket = 'all' | 'le6' | 'le8' | 'le12';
type DaysBucket = 'all' | '3' | '4' | '5' | '6';

const WEEKS_BUCKET_MAX: Record<Exclude<WeeksBucket, 'all'>, number> = {
  le6: 6,
  le8: 8,
  le12: 12,
};

interface FilterChipOption {
  id: string;
  label: string;
}

const SPORT_OPTIONS: FilterChipOption[] = [
  { id: 'all', label: 'Все' },
  { id: 'ta', label: 'ТА' },
  { id: 'pl', label: 'Пауэрлифтинг' },
  { id: 'strongman', label: 'Стронг' },
  { id: 'bb', label: 'Бодибилдинг' },
  { id: 'hybrid', label: 'Гибрид' },
];

const LEVEL_OPTIONS: FilterChipOption[] = [
  { id: 'all', label: 'Все' },
  ...Object.entries(CYCLES_GUIDE_LEVEL_LABEL_RU).map(([id, label]) => ({ id, label })),
];

const PERIOD_OPTIONS: FilterChipOption[] = [
  { id: 'all', label: 'Все' },
  ...Object.entries(CYCLES_GUIDE_PERIOD_LABEL_RU).map(([id, label]) => ({ id, label })),
];

const WEEKS_OPTIONS: FilterChipOption[] = [
  { id: 'all', label: 'Все' },
  { id: 'le6', label: '≤6 нед' },
  { id: 'le8', label: '≤8 нед' },
  { id: 'le12', label: '≤12 нед' },
];

const DAYS_OPTIONS: FilterChipOption[] = [
  { id: 'all', label: 'Все' },
  { id: '3', label: '3' },
  { id: '4', label: '4' },
  { id: '5', label: '5' },
  { id: '6', label: '6' },
];

const EQUIPMENT_OPTIONS: FilterChipOption[] = [
  { id: 'all', label: 'Все' },
  { id: 'barbell', label: 'Штанга' },
  { id: 'dumbbell', label: 'Гантели' },
  { id: 'machine', label: 'Тренажёр' },
  { id: 'cable', label: 'Блоки' },
  { id: 'other', label: 'Прочее/спец' },
];

const FILTER_OPTION_EN: Record<string, string> = {
  Все: 'All',
  ТА: 'Weightlifting',
  Пауэрлифтинг: 'Powerlifting',
  Стронг: 'Strongman',
  Бодибилдинг: 'Bodybuilding',
  Гибрид: 'Hybrid',
  '≤6 нед': '≤6 wk',
  '≤8 нед': '≤8 wk',
  '≤12 нед': '≤12 wk',
  Штанга: 'Barbell',
  Гантели: 'Dumbbells',
  Тренажёр: 'Machine',
  Блоки: 'Cables',
  'Прочее/спец': 'Other/specialty',
  Новичок: 'Beginner',
  Средний: 'Intermediate',
  Продвинутый: 'Advanced',
  'На курсе': 'Enhanced',
  База: 'Base',
  Напор: 'Build',
  Пик: 'Peak',
  Смешанный: 'Mixed',
};

function initialWeeksBucket(filters?: Partial<StrengthSportCatalogFilter>): WeeksBucket {
  const max = filters?.weeksMax;
  if (typeof max === 'number' && Number.isFinite(max)) {
    if (max <= WEEKS_BUCKET_MAX.le6) return 'le6';
    if (max <= WEEKS_BUCKET_MAX.le8) return 'le8';
    if (max <= WEEKS_BUCKET_MAX.le12) return 'le12';
  }
  return 'all';
}

function initialDaysBucket(days: StrengthSportCatalogFilter['days'] | undefined): DaysBucket {
  if (days === 3) return '3';
  if (days === 4) return '4';
  if (days === 5) return '5';
  if (days === 6) return '6';
  return 'all';
}

interface FilterChipGroupProps {
  label: string;
  marker: string;
  options: FilterChipOption[];
  isActive: (id: string) => boolean;
  onToggle: (id: string) => void;
}

const FilterChipGroup: React.FC<FilterChipGroupProps> = ({ label, marker, options, isActive, onToggle }) => {
  const { L } = useSsT();
  return (
    <div
      role="group"
      aria-label={label}
      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}
    >
      <span style={{ fontSize: 12, fontWeight: 700, color: TEXT_2, lineHeight: 1.3 }}>{label}</span>
      {options.map((opt) => {
        const active = isActive(opt.id);
        const optLabel = L(opt.label, FILTER_OPTION_EN[opt.label] ?? opt.label);
        return (
          <button
            key={opt.id}
            type="button"
            className="kit-chiptoggle"
            data-active={active}
            data-ss={`${marker}-${opt.id}`}
            aria-pressed={active}
            aria-label={`${label}: ${optLabel}`}
            onClick={() => onToggle(opt.id)}
            style={{ ...(active ? CHIP_ACTIVE : CHIP), minHeight: 44, padding: '10px 14px', fontSize: 13 }}
          >
            {optLabel}
          </button>
        );
      })}
    </div>
  );
};

const groupTitleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 18,
  fontWeight: 750,
  lineHeight: 1.3,
  color: TEXT_1,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const noteStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 12.5,
  color: TEXT_3,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const cardsGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
  gap: 10,
  alignItems: 'start',
  minWidth: 0,
};

export const StrengthProgramCatalogScreen: React.FC<StrengthProgramCatalogScreenProps> = ({
  items,
  profile,
  onBack,
  onPickForAdapt,
  onOpenSaved,
  initialFilters,
}) => {
  const { L } = useSsT();
  const catalog = React.useMemo(
    () => (Array.isArray(items) && items.length > 0 ? items : buildStrengthSportProgramCatalog()),
    [items],
  );
  const summary = React.useMemo(() => catalogSummary(catalog), [catalog]);

  const [query, setQuery] = React.useState<string>(initialFilters?.query ?? '');
  const [sport, setSport] = React.useState<StrengthSportCatalogSport | 'all'>(initialFilters?.sport ?? 'all');
  const [level, setLevel] = React.useState<string>(initialFilters?.level ?? 'all');
  const [period, setPeriod] = React.useState<string>(initialFilters?.period ?? 'all');
  const [weeksBucket, setWeeksBucket] = React.useState<WeeksBucket>(() => initialWeeksBucket(initialFilters));
  const [days, setDays] = React.useState<DaysBucket>(() => initialDaysBucket(initialFilters?.days));
  const [equipment, setEquipment] = React.useState<string[]>(() =>
    Array.isArray(initialFilters?.equipment) ? [...initialFilters!.equipment!] : [],
  );

  const [picks, setPicks] = React.useState<string[]>([]);
  const [compareOpen, setCompareOpen] = React.useState(true);

  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ssGroupId = `catalog-ss-group-${uid}`;
  const extGroupId = `catalog-ext-group-${uid}`;

  const filters: StrengthSportCatalogFilter = React.useMemo(() => {
    const next: StrengthSportCatalogFilter = {};
    if (sport !== 'all') next.sport = sport;
    if (level !== 'all') next.level = level;
    if (period !== 'all') next.period = period;
    if (weeksBucket !== 'all') next.weeksMax = WEEKS_BUCKET_MAX[weeksBucket];
    if (days !== 'all') next.days = Number(days);
    if (equipment.length > 0) next.equipment = equipment;
    if (query.trim()) next.query = query;
    if (profile) next.profile = profile;
    return next;
  }, [sport, level, period, weeksBucket, days, equipment, query, profile]);

  const filteredMatches = React.useMemo(() => filterProgramCatalog(catalog, filters), [catalog, filters]);

  const ssMatches = React.useMemo(() => filteredMatches.filter((m) => m.item.runner === 'ss-cycle'), [filteredMatches]);
  const externalMatches = React.useMemo(
    () => filteredMatches.filter((m) => m.item.runner === 'external-lms'),
    [filteredMatches],
  );

  const pickedItems = React.useMemo(
    () =>
      picks
        .map((id) => catalog.find((item) => item.id === id))
        .filter((item): item is StrengthSportProgramCatalogItem => Boolean(item)),
    [picks, catalog],
  );

  const activeFilterCount =
    (sport !== 'all' ? 1 : 0) +
    (level !== 'all' ? 1 : 0) +
    (period !== 'all' ? 1 : 0) +
    (weeksBucket !== 'all' ? 1 : 0) +
    (days !== 'all' ? 1 : 0) +
    equipment.length +
    (query.trim() ? 1 : 0);

  const resetFilters = () => {
    setQuery('');
    setSport('all');
    setLevel('all');
    setPeriod('all');
    setWeeksBucket('all');
    setDays('all');
    setEquipment([]);
  };

  const togglePick = (item: StrengthSportProgramCatalogItem) => {
    if (picks.includes(item.id)) {
      setPicks(picks.filter((id) => id !== item.id));
      return;
    }
    if (picks.length >= 2) return;
    const next = [...picks, item.id];
    setPicks(next);
    if (next.length >= 2) setCompareOpen(true);
  };

  const clearPicks = () => {
    setPicks([]);
    setCompareOpen(true);
  };

  const toggleEquipment = (id: string) => {
    if (id === 'all') {
      setEquipment([]);
      return;
    }
    setEquipment((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const renderMatch = (entry: StrengthSportCatalogItemMatch) => {
    const item = entry.item;
    const selected = picks.includes(item.id);
    const showMatch = profile != null || entry.fit !== 'ok';
    return (
      <StrengthProgramCard
        key={item.id}
        item={item}
        match={showMatch ? entry : undefined}
        selected={selected}
        onCompareToggle={togglePick}
        onAdapt={(next) => onPickForAdapt?.(next)}
        compareDisabled={picks.length >= 2 && !selected}
        compareDisabledHint={L('Можно сравнить только 2', 'Only 2 can be compared')}
      />
    );
  };

  return (
    <div
      data-ss="catalog"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        width: '100%',
        maxWidth: 1240,
        margin: '0 auto',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', minWidth: 0 }}>
        {onBack ? (
          <button
            type="button"
            data-ss="catalog-back"
            aria-label={L('Назад к выбору пути', 'Back to path selection')}
            onClick={onBack}
            style={{ ...BTN_SMALL, minHeight: 44 }}
          >
            {L('Назад к выбору пути', 'Back to path selection')}
          </button>
        ) : null}
        {onOpenSaved ? (
          <button
            type="button"
            data-ss="catalog-saved"
            aria-label={L('Открыть мои планы', 'Open my plans')}
            onClick={onOpenSaved}
            style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)' }}
          >
            {L('Мои планы', 'My plans')}
          </button>
        ) : null}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 24,
            fontWeight: 800,
            lineHeight: 1.2,
            color: TEXT_1,
            letterSpacing: -0.02 * 24,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {L('Готовые программы', 'Ready-made programs')}
        </h1>
        <p style={noteStyle}>
          {L(
            `В каталоге ${summary.total} программ: ${summary.ssCycles} шаблонов ТА/стронг/гибрид и ${summary.external} внешних шаблонов LMS (только чтение). Источник указан у ${summary.explicitSources}, не указан у ${summary.notStatedSources}.`,
            `Catalog: ${summary.total} programs: ${summary.ssCycles} WL/strongman/hybrid templates and ${summary.external} external LMS templates (read-only). Source specified for ${summary.explicitSources}, not stated for ${summary.notStatedSources}.`,
          )}
        </p>
        <p style={noteStyle}>{CYCLES_GUIDE_DISCLAIMER}</p>
        {profile ? (
          <p data-ss="catalog-profile-note" style={noteStyle}>
            {L(
              'Совместимость оценена по профилю: требующие адаптации и недоступные программы помечены, но не скрыты.',
              'Compatibility is estimated from the profile: programs requiring adaptation or unavailable are marked but not hidden.',
            )}
          </p>
        ) : null}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', minWidth: 0 }}>
        <input
          type="text"
          data-ss="catalog-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={L('Поиск программ', 'Search programs')}
          placeholder={L('Поиск: название, тег, источник…', 'Search: title, tag, source…')}
          style={{
            ...INPUT,
            minHeight: 44,
            padding: '10px 12px',
            fontSize: 16,
            flex: '1 1 220px',
            minWidth: 0,
            width: 'auto',
          }}
        />
        <button
          type="button"
          data-ss="catalog-search-clear"
          aria-label={L('Очистить поиск', 'Clear search')}
          onClick={() => setQuery('')}
          style={{ ...BTN_SMALL, minHeight: 44 }}
        >
          {L('Очистить', 'Clear')}
        </button>
      </div>

      <div
        data-ss="catalog-filters"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: 10,
          borderRadius: RADIUS_MD,
          border: `1px solid ${SEPARATOR}`,
          background: 'var(--surface-2, #181d26)',
          minWidth: 0,
        }}
      >
        <FilterChipGroup
          label={L('Вид спорта', 'Sport')}
          marker="catalog-filter-sport"
          options={SPORT_OPTIONS}
          isActive={(id) => sport === id}
          onToggle={(id) => setSport(id as StrengthSportCatalogSport | 'all')}
        />
        <FilterChipGroup
          label={L('Уровень', 'Level')}
          marker="catalog-filter-level"
          options={LEVEL_OPTIONS}
          isActive={(id) => level === id}
          onToggle={(id) => setLevel(id)}
        />
        <FilterChipGroup
          label={L('Период', 'Period')}
          marker="catalog-filter-period"
          options={PERIOD_OPTIONS}
          isActive={(id) => period === id}
          onToggle={(id) => setPeriod(id)}
        />
        <FilterChipGroup
          label={L('Недели', 'Weeks')}
          marker="catalog-filter-weeks"
          options={WEEKS_OPTIONS}
          isActive={(id) => weeksBucket === id}
          onToggle={(id) => setWeeksBucket(id as WeeksBucket)}
        />
        <FilterChipGroup
          label={L('Дней в неделю', 'Days per week')}
          marker="catalog-filter-days"
          options={DAYS_OPTIONS}
          isActive={(id) => days === id}
          onToggle={(id) => setDays(id as DaysBucket)}
        />
        <FilterChipGroup
          label={L('Доступное оборудование', 'Available equipment')}
          marker="catalog-filter-equipment"
          options={EQUIPMENT_OPTIONS}
          isActive={(id) => (id === 'all' ? equipment.length === 0 : equipment.includes(id))}
          onToggle={toggleEquipment}
        />
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
            minWidth: 0,
          }}
        >
          <div
            data-ss="catalog-count"
            role="status"
            aria-live="polite"
            style={{ fontSize: 13, fontWeight: 600, color: TEXT_1, lineHeight: 1.45 }}
          >
            {L(
              `Показано ${filteredMatches.length} из ${catalog.length} программ`,
              `Showing ${filteredMatches.length} of ${catalog.length} programs`,
            )}
          </div>
          <button
            type="button"
            data-ss="catalog-reset"
            aria-label={L('Сбросить фильтры', 'Reset filters')}
            onClick={resetFilters}
            style={{ ...BTN_SMALL, minHeight: 44 }}
          >
            {L('Сбросить фильтры', 'Reset filters')}
          </button>
        </div>
      </div>

      {picks.length > 0 ? (
        <div
          data-ss="catalog-compare-bar"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            padding: '8px 10px',
            borderRadius: RADIUS_MD,
            border: `1px solid ${picks.length >= 2 ? ACCENT_BORDER : GLASS_BORDER}`,
            background: 'var(--surface-2, #181d26)',
            minWidth: 0,
          }}
        >
          <div
            data-ss="catalog-compare-text"
            role="status"
            aria-live="polite"
            style={{ flex: '1 1 180px', minWidth: 0, fontSize: 13, color: TEXT_1, lineHeight: 1.45 }}
          >
            {picks.length === 1
              ? L('Выбрано 1 из 2 — выберите ещё одну программу', 'Selected 1 of 2 — choose one more program')
              : L(
                  'Выбрано 2 из 2 — можно сравнить; больше двух нельзя',
                  'Selected 2 of 2 — ready to compare; no more than two',
                )}
          </div>
          <button
            type="button"
            data-ss="catalog-compare-open"
            aria-label={L('Сравнить выбранные программы', 'Compare selected programs')}
            disabled={picks.length < 2}
            title={picks.length < 2 ? L('Нужно выбрать две программы', 'Select two programs') : undefined}
            onClick={() => setCompareOpen(true)}
            style={{ ...BTN_SMALL, minHeight: 44, opacity: picks.length < 2 ? 0.5 : 1 }}
          >
            {L('Сравнить', 'Compare')}
          </button>
          <button
            type="button"
            data-ss="catalog-compare-clear"
            aria-label={L('Очистить выбор для сравнения', 'Clear comparison selection')}
            onClick={clearPicks}
            style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)' }}
          >
            {L('Очистить', 'Clear')}
          </button>
        </div>
      ) : null}

      {picks.length >= 2 && compareOpen ? (
        <StrengthProgramCompare items={pickedItems} onClose={() => setCompareOpen(false)} />
      ) : null}

      {filteredMatches.length === 0 ? (
        <div
          data-ss="catalog-empty"
          role="status"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: 14,
            borderRadius: RADIUS_MD,
            border: `1px solid ${GLASS_BORDER}`,
            background: 'var(--surface-2, #181d26)',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT_1 }}>{L('Ничего не найдено', 'Nothing found')}</div>
          <div style={{ fontSize: 13, color: TEXT_2, lineHeight: 1.5 }}>
            {L(
              `Ничего не найдено — измените фильтры или сбросьте их. Активных фильтров: ${activeFilterCount}.`,
              `Nothing found — change or reset the filters. Active filters: ${activeFilterCount}.`,
            )}
          </div>
          <div>
            <button
              type="button"
              data-ss="catalog-empty-reset"
              aria-label={L('Сбросить фильтры и поиск', 'Reset filters and search')}
              onClick={resetFilters}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('Сбросить фильтры', 'Reset filters')}
            </button>
          </div>
        </div>
      ) : (
        <div data-ss="catalog-list" style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          {ssMatches.length > 0 ? (
            <section
              aria-labelledby={ssGroupId}
              style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}
            >
              <h2 id={ssGroupId} style={groupTitleStyle}>
                {L('Готовые программы ТА / стронг / гибрид', 'Ready-made WL / strongman / hybrid programs')}
              </h2>
              <div style={cardsGridStyle}>{ssMatches.map(renderMatch)}</div>
            </section>
          ) : null}
          {externalMatches.length > 0 ? (
            <section
              aria-labelledby={extGroupId}
              style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}
            >
              <h2 id={extGroupId} style={groupTitleStyle}>
                {L('Внешние шаблоны LMS (только чтение)', 'External LMS templates (read-only)')}
              </h2>
              <p style={noteStyle}>
                {L(
                  'Только просмотр: внешние шаблоны общего реестра LMS не адаптированы под SS-движок и не собираются этим планировщиком.',
                  'View only: external templates from the shared LMS registry are not adapted to the SS engine and are not built by this planner.',
                )}
              </p>
              <div style={cardsGridStyle}>{externalMatches.map(renderMatch)}</div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
};
