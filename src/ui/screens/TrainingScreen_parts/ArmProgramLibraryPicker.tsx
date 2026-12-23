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
import { AdBtn, AdChip, AdEmpty } from './arm-design-system';

type KindFilter = 'all' | 'cycle' | 'split';
type DisciplineFilter = 'all' | 'armwrestling' | 'armlifting';
type LevelFilter = 'all' | 'beginner' | 'intermediate' | 'advanced';
type WeeksFilter = 'all' | 'short' | 'mid' | 'long';

const KIND_RU: Record<string, string> = { cycle: 'цикл', split: 'сплит' };
const LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  any: 'любой уровень',
};
const DISC_RU: Record<string, string> = {
  armwrestling: 'армрестлинг',
  armlifting: 'армлифтинг',
  both: 'обе дисциплины',
};

const KIND_OPTIONS: Array<{ id: KindFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'cycle', label: 'Циклы' },
  { id: 'split', label: 'Сплиты' },
];
const DISC_OPTIONS: Array<{ id: DisciplineFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'armwrestling', label: 'Армрестлинг' },
  { id: 'armlifting', label: 'Армлифтинг' },
];
const LEVEL_OPTIONS: Array<{ id: LevelFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
];
const WEEKS_OPTIONS: Array<{ id: WeeksFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'short', label: '≤4 нед' },
  { id: 'mid', label: '5–8 нед' },
  { id: 'long', label: '9+ нед' },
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
          aria-label="Поиск программ"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="🔍 Поиск: название, тег, описание…"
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

      <div className="ad-chips" role="group" aria-label="Вид программы" data-arm="program-filters-kind">
        {KIND_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={kind === o.id} onClick={() => setKind(o.id)}>
            {o.label}
          </AdChip>
        ))}
      </div>
      <div className="ad-chips" role="group" aria-label="Дисциплина" data-arm="program-filters-discipline">
        {DISC_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={discipline === o.id} onClick={() => setDiscipline(o.id)}>
            {o.label}
          </AdChip>
        ))}
      </div>
      <div className="ad-chips" role="group" aria-label="Уровень" data-arm="program-filters-level">
        {LEVEL_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={level === o.id} onClick={() => setLevel(o.id)}>
            {o.label}
          </AdChip>
        ))}
      </div>
      <div className="ad-chips" role="group" aria-label="Длительность" data-arm="program-filters-weeks">
        {WEEKS_OPTIONS.map((o) => (
          <AdChip key={o.id} type="button" active={weeksKey === o.id} onClick={() => setWeeksKey(o.id)}>
            {o.label}
          </AdChip>
        ))}
      </div>
      <div className="ad-chips" role="group" aria-label="Теги" data-arm="program-filters-tags">
        {TOP_TAGS.map((t) => (
          <AdChip key={t} type="button" active={tag === t} onClick={() => setTag(tag === t ? null : t)}>
            {`#${t}`}
          </AdChip>
        ))}
      </div>

      <div className="ad-muted" data-arm="program-count" style={{ fontSize: 11, margin: '4px 0 8px' }}>
        Показано {filtered.length} из {TOTAL} программ · циклов {CYCLE_TOTAL} · сплитов {SPLIT_TOTAL}
      </div>

      {filtered.length === 0 ? (
        <div data-arm="program-empty">
          <AdEmpty
            icon="🔍"
            title="Ничего не найдено"
            sub="Под текущие фильтры и запрос в библиотеке нет программ. Сбросьте фильтры или измените запрос."
          >
            <AdBtn type="button" variant="ghost" onClick={reset}>
              Сбросить фильтры
            </AdBtn>
          </AdEmpty>
        </div>
      ) : (
        <div className="ad-list" data-arm="program-list" role="list">
          {filtered.map((entry) => (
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
                <b style={{ fontSize: 13, fontWeight: 800 }}>{entry.title}</b>
                <span className="ad-tag">{KIND_RU[entry.kind] ?? entry.kind}</span>
              </div>
              <div className="ad-muted" style={{ fontSize: 11, marginTop: 3 }}>
                {entry.weeks} нед · {LEVEL_RU[entry.level] ?? entry.level} ·{' '}
                {DISC_RU[entry.discipline] ?? entry.discipline}
              </div>
              {entry.tags.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                  {entry.tags.map((t) => (
                    <span key={t} className="ad-tag">{`#${t}`}</span>
                  ))}
                </div>
              )}
              <div className="ad-muted" style={{ fontSize: 11, marginTop: 5, lineHeight: 1.45 }}>
                {clip(entry.description)}
              </div>
              <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <AdBtn type="button" variant="ghost" data-arm="program-pick" onClick={() => onPick?.(entry)}>
                  Выбрать
                </AdBtn>
                {onPickBuild && (
                  <AdBtn
                    type="button"
                    variant="primary"
                    data-arm="program-pick-build"
                    aria-label={`Выбрать и собрать ${entry.title}`}
                    onClick={() => onPickBuild(entry)}
                  >
                    ⚡ Выбрать и собрать
                  </AdBtn>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ArmProgramLibraryPicker;
