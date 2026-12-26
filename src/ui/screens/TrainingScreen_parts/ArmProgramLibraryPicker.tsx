/**
 * ArmProgramLibraryPicker.tsx — wave 9: пикер готовых ARM-программ
 * (именные циклы + сплиты) с живым поиском и фильтрами.
 *
 * Самодостаточный: данные — ARM_PROGRAM_LIBRARY / filterArmPrograms,
 * оформление — кит arm-design-system (AdChip/AdBtn/AdEmpty). Без hex-литералов
 * и нативных select/checkbox; выбор строки отдаёт onPick(entry), а при заданном
 * onPickBuild(entry) — дополнительная кнопка «⚡ Выбрать и собрать» (wave 11).
 */
import React, { useMemo, useState } from 'react';
import {
  ARM_PROGRAM_LIBRARY,
  filterArmPrograms,
  type ArmProgramEntry,
  type ArmProgramFilters,
} from '../../../engines/arm/arm-program-library';
import {
  ARM_TAG_EN,
  armProgramEntryDescription,
  armProgramEntryTags,
  armProgramEntryTitle,
} from '../../../data/arm-programs-en';
import { useLocale } from '../../../data/interactions-labels';
import { AdBtn, AdChip, AdEmpty } from './arm-design-system';

type KindFilter = 'all' | 'cycle' | 'split';
type DisciplineFilter = 'all' | 'armwrestling' | 'armlifting';
type LevelFilter = 'all' | 'beginner' | 'intermediate' | 'advanced';
type WeeksFilter = 'all' | 'short' | 'mid' | 'long';

const KIND_RU: Record<string, string> = { cycle: 'цикл', split: 'сплит' };
const KIND_EN: Record<string, string> = { cycle: 'cycle', split: 'split' };
const LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  any: 'любой уровень',
};
const LEVEL_EN: Record<string, string> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  any: 'any level',
};
const DISC_RU: Record<string, string> = {
  armwrestling: 'армрестлинг',
  armlifting: 'армлифтинг',
  both: 'обе дисциплины',
};
const DISC_EN: Record<string, string> = {
  armwrestling: 'armwrestling',
  armlifting: 'armlifting',
  both: 'both disciplines',
};

interface FilterOption<T extends string> {
  id: T;
  ru: string;
  en: string;
}

const KIND_OPTIONS: Array<FilterOption<KindFilter>> = [
  { id: 'all', ru: 'Все', en: 'All' },
  { id: 'cycle', ru: 'Циклы', en: 'Cycles' },
  { id: 'split', ru: 'Сплиты', en: 'Splits' },
];
const DISC_OPTIONS: Array<FilterOption<DisciplineFilter>> = [
  { id: 'all', ru: 'Все', en: 'All' },
  { id: 'armwrestling', ru: 'Армрестлинг', en: 'Armwrestling' },
  { id: 'armlifting', ru: 'Армлифтинг', en: 'Armlifting' },
];
const LEVEL_OPTIONS: Array<FilterOption<LevelFilter>> = [
  { id: 'all', ru: 'Все', en: 'All' },
  { id: 'beginner', ru: 'Новичок', en: 'Beginner' },
  { id: 'intermediate', ru: 'Средний', en: 'Intermediate' },
  { id: 'advanced', ru: 'Продвинутый', en: 'Advanced' },
];
const WEEKS_OPTIONS: Array<FilterOption<WeeksFilter>> = [
  { id: 'all', ru: 'Все', en: 'All' },
  { id: 'short', ru: '≤4 нед', en: '≤4 wk' },
  { id: 'mid', ru: '5–8 нед', en: '5–8 wk' },
  { id: 'long', ru: '9+ нед', en: '9+ wk' },
];

/** Топ-6 тегов по частоте в библиотеке; при равенстве — порядок первого появления. */
const TOP_TAGS: string[] = (() => {
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const entry of ARM_PROGRAM_LIBRARY) {
    for (const tag of entry.tags) {
      if (!counts.has(tag)) order.push(tag);
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  order.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  return order.slice(0, 6);
})();

const TOTAL = ARM_PROGRAM_LIBRARY.length;
const CYCLE_TOTAL = ARM_PROGRAM_LIBRARY.filter((e) => e.kind === 'cycle').length;
const SPLIT_TOTAL = TOTAL - CYCLE_TOTAL;

function clip(text: string, max = 160): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export const ArmProgramLibraryPicker: React.FC<{
  onPick?: (entry: ArmProgramEntry) => void;
  onPickBuild?: (entry: ArmProgramEntry) => void;
  className?: string;
}> = ({ onPick, onPickBuild, className }) => {
  const locale = useLocale();
  const t = (ru: string, en: string) => (locale === 'en' ? en : ru);
  const kindLabel = (k: string) => (locale === 'en' ? (KIND_EN[k] ?? k) : (KIND_RU[k] ?? k));
  const levelLabel = (l: string) => (locale === 'en' ? (LEVEL_EN[l] ?? l) : (LEVEL_RU[l] ?? l));
  const discLabel = (d: string) => (locale === 'en' ? (DISC_EN[d] ?? d) : (DISC_RU[d] ?? d));
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [discipline, setDiscipline] = useState<DisciplineFilter>('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [weeksKey, setWeeksKey] = useState<WeeksFilter>('all');
  const [tag, setTag] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const weeks: Pick<ArmProgramFilters, 'weeksMin' | 'weeksMax'> =
      weeksKey === 'short'
        ? { weeksMax: 4 }
        : weeksKey === 'mid'
          ? { weeksMin: 5, weeksMax: 8 }
          : weeksKey === 'long'
            ? { weeksMin: 9 }
            : {};
    return filterArmPrograms(ARM_PROGRAM_LIBRARY, { query, kind, discipline, level, tag, ...weeks });
  }, [query, kind, discipline, level, weeksKey, tag]);

  const reset = () => {
    setQuery('');
    setKind('all');
    setDiscipline('all');
    setLevel('all');
    setWeeksKey('all');
    setTag(null);
  };

  return (
    <div
      className={className ? `ad-program-lib ath-scope ${className}` : 'ad-program-lib ath-scope'}
      data-arm="program-library"
    >
      <div style={{ marginBottom: 8 }}>
        <input
          data-arm="program-search"
          aria-label={t('Поиск программ', 'Search programs')}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('🔍 Поиск: название, тег, описание…', '🔍 Search: title, tag, description…')}
          style={{
            width: '100%',
            minHeight: 48,
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--border-subtle)',
            background: 'var(--surface-2)',
            color: 'var(--text)',
            fontSize: 16,
            fontVariantNumeric: 'tabular-nums',
            boxSizing: 'border-box',
          }}
        />
      </div>

      <div
        className="ad-chips"
        role="group"
        aria-label={t('Вид программы', 'Program kind')}
        data-arm="program-filters-kind"
      >
        {KIND_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={kind === o.id} onClick={() => setKind(o.id)}>
            {t(o.ru, o.en)}
          </AdChip>
        ))}
      </div>
      <div
        className="ad-chips"
        role="group"
        aria-label={t('Дисциплина', 'Discipline')}
        data-arm="program-filters-discipline"
      >
        {DISC_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={discipline === o.id} onClick={() => setDiscipline(o.id)}>
            {t(o.ru, o.en)}
          </AdChip>
        ))}
      </div>
      <div className="ad-chips" role="group" aria-label={t('Уровень', 'Level')} data-arm="program-filters-level">
        {LEVEL_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={level === o.id} onClick={() => setLevel(o.id)}>
            {t(o.ru, o.en)}
          </AdChip>
        ))}
      </div>
      <div
        className="ad-chips"
        role="group"
        aria-label={t('Длительность', 'Duration')}
        data-arm="program-filters-weeks"
      >
        {WEEKS_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={weeksKey === o.id} onClick={() => setWeeksKey(o.id)}>
            {t(o.ru, o.en)}
          </AdChip>
        ))}
      </div>
      <div className="ad-chips" role="group" aria-label={t('Теги', 'Tags')} data-arm="program-filters-tags">
        {TOP_TAGS.map((tagKey) => (
          <AdChip
            key={tagKey}
            type="button"
            active={tag === tagKey}
            onClick={() => setTag(tag === tagKey ? null : tagKey)}
          >
            {`#${t(tagKey, ARM_TAG_EN[tagKey] || tagKey)}`}
          </AdChip>
        ))}
      </div>

      <div className="ad-muted" data-arm="program-count" style={{ fontSize: 11, margin: '4px 0 8px' }}>
        {t(
          `Показано ${filtered.length} из ${TOTAL} программ · циклов ${CYCLE_TOTAL} · сплитов ${SPLIT_TOTAL}`,
          `Showing ${filtered.length} of ${TOTAL} programs · cycles ${CYCLE_TOTAL} · splits ${SPLIT_TOTAL}`,
        )}
      </div>

      {filtered.length === 0 ? (
        <div data-arm="program-empty">
          <AdEmpty
            icon="🔍"
            title={t('Ничего не найдено', 'Nothing found')}
            sub={t(
              'Под текущие фильтры и запрос в библиотеке нет программ. Сбросьте фильтры или измените запрос.',
              'No programs in the library match the current filters and query. Reset the filters or change the query.',
            )}
          >
            <AdBtn type="button" variant="ghost" onClick={reset}>
              {t('Сбросить фильтры', 'Reset filters')}
            </AdBtn>
          </AdEmpty>
        </div>
      ) : (
        <div className="ad-list" data-arm="program-list" role="list">
          {filtered.map((entry) => {
            const title = armProgramEntryTitle(entry, locale);
            const description = armProgramEntryDescription(entry, locale);
            const tags = armProgramEntryTags(entry, locale);
            return (
              <div
                key={entry.id}
                className="ad-card"
                role="listitem"
                data-arm="program-row"
                data-program-id={entry.id}
                data-kind={entry.kind}
                data-level={entry.level}
                data-discipline={entry.discipline}
                data-weeks={entry.weeks}
                style={{ padding: 12, margin: 0 }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <b style={{ fontSize: 13, fontWeight: 800 }}>{title}</b>
                  <span className="ad-tag">{kindLabel(entry.kind)}</span>
                </div>
                <div className="ad-muted" style={{ fontSize: 11, marginTop: 3 }}>
                  {`${entry.weeks} ${t('нед', 'wk')} · ${levelLabel(entry.level)} · ${discLabel(entry.discipline)}`}
                </div>
                {tags.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                    {tags.map((tagName) => (
                      <span key={tagName} className="ad-tag">{`#${tagName}`}</span>
                    ))}
                  </div>
                )}
                <div className="ad-muted" style={{ fontSize: 11, marginTop: 5, lineHeight: 1.45 }}>
                  {clip(description)}
                </div>
                <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <AdBtn type="button" variant="ghost" data-arm="program-pick" onClick={() => onPick?.(entry)}>
                    {t('Выбрать', 'Select')}
                  </AdBtn>
                  {onPickBuild &&
                    (locale === 'en' ? (
                      <AdBtn
                        type="button"
                        variant="primary"
                        data-arm="program-pick-build"
                        aria-label={`Select and build ${title}`}
                        onClick={() => onPickBuild(entry)}
                      >
                        ⚡ Select and build
                      </AdBtn>
                    ) : (
                      <AdBtn
                        type="button"
                        variant="primary"
                        data-arm="program-pick-build"
                        aria-label={`Выбрать и собрать ${entry.title}`}
                        onClick={() => onPickBuild(entry)}
                      >
                        ⚡ Выбрать и собрать
                      </AdBtn>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ArmProgramLibraryPicker;
