/**
 * StrengthExerciseLibraryScreen.tsx — верхнеуровневая «Библиотека упражнений» ТА/стронгмена.
 *
 * Показывает все 121 упражнение из существующего движка инструкций: поиск (синонимы/ё→е),
 * фильтры по семейству (классика/тяги/приседы/стронг-ивенты/подсобка…) и группе, список
 * и подробную карточку (зачем/что развивает, пошаговая техника, cue, ошибки, инвентарь,
 * альтернативы с причинами, биомеханика/целевая мышца, источник и уровень доказательности).
 *
 * Только kit-контролы: без нативных селектов/чекбоксов, без сети/хранилища и hostile-API; цели ≥44px,
 * aria-label/aria-pressed, токены темы. Контент — существующие методические записи (RU).
 */
import React from 'react';
import {
  buildExerciseLibrary,
  exerciseLibraryDetail,
  exerciseLibrarySize,
  filterExerciseLibrary,
  libraryEquipmentFacets,
  libraryFamilyFacets,
  libraryGroupFacets,
  libraryRestrictionFacets,
} from '../../../engines/strength-sport/strength-sport-exercise-library.engine';
import { ExerciseMedia } from './ExerciseMedia';
import { evidenceTagText } from '../../../engines/strength-sport/strength-sport-evidence';
import { formatExerciseInstruction } from '../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import { copyText } from './clipboard';
import {
  ACCENT,
  Badge,
  BTN_SMALL,
  ChipToggle,
  Highlight,
  InfoBanner,
  INPUT,
  SectionCard,
  TEXT_1,
  TEXT_2,
  TEXT_3,
} from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface StrengthExerciseLibraryScreenProps {
  onBack: () => void;
  initialId?: string;
}

const ALL = 'all';

const panelStyle: React.CSSProperties = {
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 14,
  padding: 12,
  minWidth: 0,
  boxSizing: 'border-box',
};

const rowLabelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: TEXT_2,
  lineHeight: 1.4,
  marginBottom: 2,
};

const mutedText: React.CSSProperties = {
  fontSize: 12.5,
  color: TEXT_2,
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
};

const listButtonStyle = (active: boolean): React.CSSProperties => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 2,
  width: '100%',
  minHeight: 44,
  padding: '8px 10px',
  borderRadius: 10,
  border: `1px solid ${active ? ACCENT : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
  background: active ? 'var(--ss-accent-soft, rgba(0,230,138,0.10))' : 'var(--surface-3, #1e2633)',
  color: TEXT_1,
  textAlign: 'left',
  cursor: 'pointer',
  fontFamily: 'inherit',
  boxSizing: 'border-box',
});

const sectionTitleStyle: React.CSSProperties = {
  fontSize: 12.5,
  fontWeight: 800,
  color: TEXT_1,
  lineHeight: 1.35,
  marginBottom: 4,
};

const bulletListStyle: React.CSSProperties = {
  margin: 0,
  paddingLeft: 18,
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  fontSize: 12.5,
  lineHeight: 1.5,
  color: TEXT_1,
  overflowWrap: 'anywhere',
};

const chipWrapStyle: React.CSSProperties = {
  display: 'flex',
  gap: 6,
  flexWrap: 'wrap',
  alignItems: 'center',
};

export const StrengthExerciseLibraryScreen: React.FC<StrengthExerciseLibraryScreenProps> = ({ onBack, initialId }) => {
  const { L } = useSsT();
  const entries = React.useMemo(() => buildExerciseLibrary(), []);
  // При входе в библиотеку с прокрученного home/плана возвращаем скролл планировщика наверх,
  // чтобы шапка/поиск были видны сразу; при возврате — тоже наверх.
  React.useEffect(() => {
    const sc = typeof document !== 'undefined' ? document.querySelector('.tp-cbody') : null;
    if (sc && typeof (sc as HTMLElement).scrollTo === 'function') {
      try {
        (sc as HTMLElement).scrollTo(0, 0);
      } catch {
        /* noop */
      }
    }
    return () => {
      if (sc && typeof (sc as HTMLElement).scrollTo === 'function') {
        try {
          (sc as HTMLElement).scrollTo(0, 0);
        } catch {
          /* noop */
        }
      }
    };
  }, []);
  const familyFacets = React.useMemo(() => libraryFamilyFacets(), []);
  const groupFacets = React.useMemo(() => libraryGroupFacets(), []);
  const equipmentFacets = React.useMemo(() => libraryEquipmentFacets(), []);
  const restrictionFacets = React.useMemo(() => libraryRestrictionFacets(), []);
  const total = exerciseLibrarySize();

  const [query, setQuery] = React.useState('');
  const [group, setGroup] = React.useState(ALL);
  const [family, setFamily] = React.useState(ALL);
  const [equipment, setEquipment] = React.useState(ALL);
  const [safeFor, setSafeFor] = React.useState(ALL);
  const [nonAxialOnly, setNonAxialOnly] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState(() =>
    initialId && entries.some((e) => e.id === initialId) ? initialId : entries[0]?.id || 'snatch',
  );
  const [copyStatus, setCopyStatus] = React.useState<'ok' | 'fail' | null>(null);

  const filtered = React.useMemo(
    () => filterExerciseLibrary(entries, { query, group, family, equipment, safeFor, nonAxialOnly }),
    [entries, query, group, family, equipment, safeFor, nonAxialOnly],
  );

  React.useEffect(() => {
    if (filtered.length > 0 && !filtered.some((e) => e.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  const hasFilter =
    query.trim().length > 0 || group !== ALL || family !== ALL || equipment !== ALL || safeFor !== ALL || nonAxialOnly;
  const resetFilters = () => {
    setQuery('');
    setGroup(ALL);
    setFamily(ALL);
    setEquipment(ALL);
    setSafeFor(ALL);
    setNonAxialOnly(false);
  };
  const selectedEntry = filtered.length > 0 ? filtered.find((e) => e.id === selectedId) || filtered[0] : null;
  const detail = selectedEntry ? exerciseLibraryDetail(selectedEntry.id) : null;
  const instr = detail?.instruction || null;
  const why = detail?.why || null;
  React.useEffect(() => {
    setCopyStatus(null);
  }, [selectedId]);

  const biomech = instr?.biomech || null;
  const targetMuscle = instr?.targetMuscle || null;
  const handleCopy = async () => {
    if (!instr) return;
    const ok = await copyText(formatExerciseInstruction(instr));
    setCopyStatus(ok ? 'ok' : 'fail');
  };

  const statusText = hasFilter
    ? L(`Найдено: ${filtered.length} из ${total}`, `Found: ${filtered.length} of ${total}`)
    : L(`Все упражнения: ${total}`, `All exercises: ${total}`);

  const filterSummary = [
    query.trim() ? L(`поиск «${query.trim()}»`, `search “${query.trim()}”`) : null,
    family !== ALL
      ? L(
          `семейство: ${familyFacets.find((f) => f.id === family)?.labelRu || family}`,
          `family: ${familyFacets.find((f) => f.id === family)?.labelEn || family}`,
        )
      : null,
    group !== ALL
      ? L(
          `группа: ${groupFacets.find((g) => g.id === group)?.labelRu || group}`,
          `group: ${groupFacets.find((g) => g.id === group)?.labelEn || group}`,
        )
      : null,
    equipment !== ALL
      ? L(
          `инвентарь: ${equipmentFacets.find((e) => e.id === equipment)?.labelRu || equipment}`,
          `equipment: ${equipmentFacets.find((e) => e.id === equipment)?.labelEn || equipment}`,
        )
      : null,
    safeFor !== ALL
      ? L(
          `здоровье: ${restrictionFacets.find((r) => r.id === safeFor)?.labelRu || safeFor}`,
          `health: ${restrictionFacets.find((r) => r.id === safeFor)?.labelEn || safeFor}`,
        )
      : null,
    nonAxialOnly ? L('без осевой нагрузки', 'non-axial only') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const altDetails = instr?.alternativeDetails || [];
  const jointStressPairs = biomech?.jointStress
    ? Object.entries(biomech.jointStress).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0,
      )
    : [];
  const romPairs = biomech?.romRequirements
    ? Object.entries(biomech.romRequirements).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0,
      )
    : [];

  return (
    <div data-ss="exercise-library" style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          data-ss="library-back"
          aria-label={L('Назад к планировщику', 'Back to the planner')}
          onClick={onBack}
          style={{ ...BTN_SMALL, minHeight: 44 }}
        >
          {L('← Назад', '← Back')}
        </button>
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: TEXT_1, lineHeight: 1.3 }}>
            {L('📚 Библиотека упражнений', '📚 Exercise library')}
          </h2>
          <div style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45 }}>
            {L(
              `${total} упражнений ТА и стронга · техника · cue · ошибки · альтернативы · биомеханика`,
              `${total} weightlifting and strongman exercises · technique · cues · mistakes · alternatives · biomechanics`,
            )}
          </div>
        </div>
        <Badge>{L(`${total} упражнений`, `${total} exercises`)}</Badge>
      </div>

      <SectionCard
        icon="🔎"
        title={L('Поиск и фильтры', 'Search and filters')}
        subtitle={L(
          'Найдите упражнение по названию, семейству или группе',
          'Find an exercise by name, family or group',
        )}
        defaultOpen
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={rowLabelStyle}>{L('Поиск по каталогу', 'Search the catalog')}</span>
            <input
              type="search"
              data-ss="library-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L('Рывок, присед, йок, тяга, жим…', 'Snatch, squat, yoke, deadlift, press…')}
              aria-label={L(`Поиск по ${total} упражнениям`, `Search across ${total} exercises`)}
              style={{ ...INPUT, minHeight: 44, width: '100%', fontSize: 15, boxSizing: 'border-box' }}
            />
          </label>

          <div>
            <div style={rowLabelStyle}>{L('Семейство', 'Family')}</div>
            <div style={chipWrapStyle} role="group" aria-label={L('Фильтр по семейству', 'Filter by family')}>
              <span data-ss="library-family-all">
                <ChipToggle
                  active={family === ALL}
                  onClick={() => setFamily(ALL)}
                  ariaLabel={L('Семейство: все', 'Family: all')}
                >
                  {L('Все', 'All')}
                </ChipToggle>
              </span>
              {familyFacets.map((f) => (
                <span key={f.id} data-ss={`library-family-${f.id}`}>
                  <ChipToggle
                    active={family === f.id}
                    onClick={() => setFamily(f.id)}
                    ariaLabel={L(`Семейство: ${f.labelRu} (${f.count})`, `Family: ${f.labelEn} (${f.count})`)}
                  >
                    {L(f.labelRu, f.labelEn)} · {f.count}
                  </ChipToggle>
                </span>
              ))}
            </div>
          </div>

          <div>
            <div style={rowLabelStyle}>{L('Группа', 'Group')}</div>
            <div style={chipWrapStyle} role="group" aria-label={L('Фильтр по группе', 'Filter by group')}>
              <span data-ss="library-group-all">
                <ChipToggle
                  active={group === ALL}
                  onClick={() => setGroup(ALL)}
                  ariaLabel={L('Группа: все', 'Group: all')}
                >
                  {L('Все', 'All')}
                </ChipToggle>
              </span>
              {groupFacets.map((g) => (
                <span key={g.id} data-ss={`library-group-${g.id}`}>
                  <ChipToggle
                    active={group === g.id}
                    onClick={() => setGroup(g.id)}
                    ariaLabel={L(`Группа: ${g.labelRu} (${g.count})`, `Group: ${g.labelEn} (${g.count})`)}
                  >
                    {L(g.labelRu, g.labelEn)} · {g.count}
                  </ChipToggle>
                </span>
              ))}
            </div>
          </div>

          <div>
            <div style={rowLabelStyle}>{L('Инвентарь', 'Equipment')}</div>
            <div style={chipWrapStyle} role="group" aria-label={L('Фильтр по инвентарю', 'Filter by equipment')}>
              <span data-ss="library-equipment-all">
                <ChipToggle
                  active={equipment === ALL}
                  onClick={() => setEquipment(ALL)}
                  ariaLabel={L('Инвентарь: все', 'Equipment: all')}
                >
                  {L('Все', 'All')}
                </ChipToggle>
              </span>
              {equipmentFacets.map((eq) => (
                <span key={eq.id} data-ss={`library-equipment-${eq.id}`}>
                  <ChipToggle
                    active={equipment === eq.id}
                    onClick={() => setEquipment(eq.id)}
                    ariaLabel={L(`Инвентарь: ${eq.labelRu} (${eq.count})`, `Equipment: ${eq.labelEn} (${eq.count})`)}
                  >
                    {L(eq.labelRu, eq.labelEn)} · {eq.count}
                  </ChipToggle>
                </span>
              ))}
            </div>
          </div>

          <div>
            <div style={rowLabelStyle}>
              {L('Здоровье и нагрузка (ориентир, не диагноз)', 'Health and load (guide, not diagnosis)')}
            </div>
            <div
              style={chipWrapStyle}
              role="group"
              aria-label={L('Фильтр по ограничениям здоровья', 'Filter by health restrictions')}
            >
              <span data-ss="library-safe-all">
                <ChipToggle
                  active={safeFor === ALL}
                  onClick={() => setSafeFor(ALL)}
                  ariaLabel={L('Здоровье: без фильтра', 'Health: no filter')}
                >
                  {L('Все', 'All')}
                </ChipToggle>
              </span>
              {restrictionFacets.map((r) => (
                <span key={r.id} data-ss={`library-safe-${r.id}`}>
                  <ChipToggle
                    active={safeFor === r.id}
                    onClick={() => setSafeFor(r.id)}
                    ariaLabel={L(`Здоровье: ${r.labelRu} (${r.count})`, `Health: ${r.labelEn} (${r.count})`)}
                  >
                    {L(r.labelRu, r.labelEn)} · {r.count}
                  </ChipToggle>
                </span>
              ))}
              <span data-ss="library-non-axial">
                <ChipToggle
                  active={nonAxialOnly}
                  onClick={() => setNonAxialOnly((v) => !v)}
                  ariaLabel={L('Только без осевой нагрузки', 'Non-axial exercises only')}
                >
                  {L('Без осевой нагрузки', 'Non-axial only')}
                </ChipToggle>
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div
              data-ss="library-status"
              role="status"
              aria-live="polite"
              style={{ flex: '1 1 180px', fontSize: 12.5, color: TEXT_2, lineHeight: 1.45 }}
            >
              {statusText}
              {filterSummary ? ` · ${filterSummary}` : ''}
            </div>
            {hasFilter && (
              <button
                type="button"
                data-ss="library-reset"
                aria-label={L('Сбросить фильтры библиотеки', 'Reset library filters')}
                onClick={resetFilters}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('Сбросить фильтры', 'Reset filters')}
              </button>
            )}
          </div>
        </div>
      </SectionCard>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 10,
          alignItems: 'start',
          minWidth: 0,
        }}
      >
        <div data-ss="library-list-wrap" style={panelStyle}>
          <div style={rowLabelStyle}>
            {L(`Список упражнений (${filtered.length})`, `Exercise list (${filtered.length})`)}
          </div>
          {filtered.length === 0 ? (
            <div data-ss="library-empty" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <InfoBanner tone="info" live={false}>
                {L(
                  'Ничего не найдено — измените запрос или сбросьте фильтры.',
                  'Nothing found — change the query or reset the filters.',
                )}
              </InfoBanner>
              <button
                type="button"
                data-ss="library-empty-reset"
                aria-label={L('Сбросить фильтры и показать все упражнения', 'Reset filters and show all exercises')}
                onClick={resetFilters}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('Показать все упражнения', 'Show all exercises')}
              </button>
            </div>
          ) : (
            <div
              data-ss="library-list"
              role="group"
              aria-label={L('Список упражнений', 'Exercise list')}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 460,
                overflowY: 'auto',
                paddingRight: 2,
              }}
            >
              {filtered.map((e) => {
                const active = selectedEntry?.id === e.id;
                return (
                  <button
                    key={e.id}
                    type="button"
                    data-ss="library-item"
                    data-ex-id={e.id}
                    aria-pressed={active}
                    aria-label={L(`Открыть упражнение: ${e.name}`, `Open exercise: ${e.name}`)}
                    onClick={() => setSelectedId(e.id)}
                    style={listButtonStyle(active)}
                  >
                    <span style={{ fontSize: 13.5, fontWeight: 750, lineHeight: 1.3 }}>{e.name}</span>
                    <span style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.35 }}>
                      {e.id} · {L(e.groupLabelRu, e.groupLabelEn)} · {L(e.familyLabelRu, e.familyLabelEn)}
                      {e.hasBiomech ? ' · биомеханика' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {detail && detail.summary && (
          <section
            data-ss="library-detail"
            aria-label={L(`Карточка упражнения: ${detail.summary.name}`, `Exercise card: ${detail.summary.name}`)}
            style={panelStyle}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', marginBottom: 6 }}>
              <h3
                data-ss="library-detail-name"
                style={{ margin: 0, fontSize: 17, fontWeight: 800, color: TEXT_1, lineHeight: 1.3 }}
              >
                {detail.summary.name}
              </h3>
              <Badge>{detail.summary.id}</Badge>
              <Badge>{L(detail.summary.groupLabelRu, detail.summary.groupLabelEn)}</Badge>
              <Badge>{L(detail.summary.familyLabelRu, detail.summary.familyLabelEn)}</Badge>
            </div>

            <div data-ss="library-detail-media" style={{ marginBottom: 10 }}>
              <ExerciseMedia exerciseId={detail.summary.id} exerciseName={detail.summary.name} />
            </div>

            {why && (
              <div
                data-ss="library-detail-why"
                style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}
              >
                <div style={{ fontSize: 13, lineHeight: 1.55, color: TEXT_1 }}>
                  <b>{L('Зачем в плане:', 'Why in the plan:')}</b> {why.why}
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.55, color: TEXT_2 }}>
                  <b>{L('Что развивает:', 'What it develops:')}</b> {why.what}
                </div>
                <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.5 }}>
                  <b>{L('Место в сессии:', 'Place in the session:')}</b> {why.order}
                  {' · '}
                  <b>{L('Прогрессия:', 'Progression:')}</b> {why.progression}
                </div>
              </div>
            )}

            {instr && instr.steps.length > 0 && (
              <div data-ss="library-detail-steps" style={{ marginBottom: 8 }}>
                <div style={sectionTitleStyle}>{L('Техника по шагам', 'Technique step by step')}</div>
                <ol style={{ ...bulletListStyle, paddingLeft: 20 }}>
                  {instr.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>
            )}

            {instr && instr.cues.length > 0 && (
              <div data-ss="library-detail-cues" style={{ marginBottom: 8 }}>
                <div style={sectionTitleStyle}>{L('Cue для выполнения', 'Execution cues')}</div>
                <div style={chipWrapStyle}>
                  {instr.cues.map((cue, i) => (
                    <span
                      key={i}
                      style={{
                        fontSize: 12,
                        lineHeight: 1.4,
                        padding: '5px 8px',
                        borderRadius: 8,
                        background: 'var(--surface-3, #1e2633)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: TEXT_1,
                      }}
                    >
                      {cue}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {instr && instr.mistakes.length > 0 && (
              <div data-ss="library-detail-mistakes" style={{ marginBottom: 8 }}>
                <div style={sectionTitleStyle}>{L('Частые ошибки', 'Common mistakes')}</div>
                <ul style={bulletListStyle}>
                  {instr.mistakes.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            {instr && instr.equipment.length > 0 && (
              <div data-ss="library-detail-equipment" style={{ marginBottom: 8 }}>
                <div style={sectionTitleStyle}>{L('Инвентарь', 'Equipment')}</div>
                <div style={{ ...mutedText, color: TEXT_1 }}>{instr.equipment.join(' · ')}</div>
              </div>
            )}

            {(altDetails.length > 0 || (instr && instr.alternatives.length > 0)) && (
              <div data-ss="library-detail-alts" style={{ marginBottom: 8 }}>
                <div style={sectionTitleStyle}>{L('Альтернативы', 'Alternatives')}</div>
                {altDetails.length > 0 ? (
                  <ul style={bulletListStyle}>
                    {altDetails.slice(0, 8).map((a) => (
                      <li key={a.id}>
                        <b>{a.name}</b>
                        {a.reason ? ` — ${a.reason}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div style={mutedText}>{instr?.alternatives.join(' · ')}</div>
                )}
              </div>
            )}

            {(biomech || targetMuscle) && (
              <div data-ss="library-detail-biomech" style={{ marginBottom: 8 }}>
                <div style={sectionTitleStyle}>
                  {L('Биомеханика и целевые мышцы', 'Biomechanics and target muscles')}
                </div>
                <div style={{ ...mutedText, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {biomech?.category && (
                    <div>
                      <b>{L('Категория:', 'Category:')}</b> {biomech.category}
                      {typeof biomech.difficulty === 'number'
                        ? ` · ${L('сложность', 'difficulty')} ${biomech.difficulty}/5`
                        : ''}
                      {typeof biomech.cnsDemand === 'number' ? ` · CNS ${biomech.cnsDemand}/5` : ''}
                      {biomech.riskProfile ? ` · ${L('риск', 'risk')}: ${biomech.riskProfile}` : ''}
                    </div>
                  )}
                  {biomech?.primaryMuscles && biomech.primaryMuscles.length > 0 && (
                    <div>
                      <b>{L('Мышцы:', 'Muscles:')}</b> {biomech.primaryMuscles.join(', ')}
                    </div>
                  )}
                  {jointStressPairs.length > 0 && (
                    <div>
                      <b>{L('Нагрузка на суставы:', 'Joint stress:')}</b>{' '}
                      {jointStressPairs.map(([k, v]) => `${k} ${v}/10`).join(' · ')}
                    </div>
                  )}
                  {romPairs.length > 0 && (
                    <div>
                      <b>ROM:</b> {romPairs.map(([k, v]) => `${k} ${v}°`).join(' · ')}
                    </div>
                  )}
                  {targetMuscle && (
                    <div>
                      <b>{L('Целевая мышца:', 'Target muscle:')}</b> {targetMuscle.nameRu || targetMuscle.group || '—'}
                      {targetMuscle.mmc ? ` · ${targetMuscle.mmc}` : ''}
                    </div>
                  )}
                  {targetMuscle?.techniqueCues && targetMuscle.techniqueCues.length > 0 && (
                    <div>
                      <b>{L('Фокус техники:', 'Technique focus:')}</b>{' '}
                      {targetMuscle.techniqueCues.slice(0, 3).join(' · ')}
                    </div>
                  )}
                </div>
              </div>
            )}

            {instr?.safety && instr.safety.length > 0 && (
              <div data-ss="library-detail-safety" style={{ marginBottom: 8 }}>
                <InfoBanner tone="info" live={false}>
                  {instr.safety.join(' ')}
                </InfoBanner>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
              <button
                type="button"
                data-ss="library-copy"
                aria-label={L(
                  `Скопировать инструкцию: ${detail.summary.name}`,
                  `Copy instruction: ${detail.summary.name}`,
                )}
                onClick={() => {
                  void handleCopy();
                }}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('⧉ Копировать инструкцию', '⧉ Copy instruction')}
              </button>
              {copyStatus && (
                <span
                  data-ss="library-copy-status"
                  role="status"
                  aria-live="polite"
                  style={{ fontSize: 12, color: copyStatus === 'ok' ? '#30d158' : '#ff9f0a', lineHeight: 1.4 }}
                >
                  {copyStatus === 'ok'
                    ? L('Скопировано', 'Copied')
                    : L('Не удалось скопировать — выделите текст вручную', 'Copy failed — select the text manually')}
                </span>
              )}
            </div>
            <div data-ss="library-detail-source" style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>
              {L('Источник:', 'Source:')} {instr?.sourceNote || why?.source || '—'}
              {instr?.evidence ? ` · ${evidenceTagText(instr.evidence)}` : ''}
              {why?.source ? ` · ${why.source}` : ''}
            </div>
            <div style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45, marginTop: 6 }}>
              <Highlight>{L('Ориентир', 'Guide')}</Highlight>{' '}
              {L(
                'по методике приложения, не диагноз и не персональная рекомендация; при боли — к тренеру/врачу.',
                'based on app methodology, not a diagnosis or personal advice; for pain — consult a coach/doctor.',
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default StrengthExerciseLibraryScreen;
