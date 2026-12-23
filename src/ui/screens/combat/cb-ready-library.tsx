/**
 * cb-ready-library.tsx — путь «Готовые программы» конструктора единоборств.
 *
 * Библиотека COMBAT_READY_PROGRAMS: поиск, фильтры, карточки с фазами/расписанием,
 * сравнение двух программ и применение/сборка через адаптер движка
 * (combat-ready-programs). Все числа и подписи — из движка, без новых нормативов.
 */
import React from 'react';
import {
  COMBAT_READY_PROGRAMS,
  READY_DISC_LABEL,
  READY_GOAL_LABEL,
  READY_LEVEL_LABEL,
  listCombatReadyPrograms,
  compareCombatReadyPrograms,
  applyCombatReadyProgram,
  diffCombatReadyProgram,
  type CombatReadyProgram,
  type CombatReadyDiscipline,
  type CombatReadyGoal,
  type CombatReadyLevel,
  type CombatReadyAdaptationAthlete,
  type CombatReadyAdaptationResult,
} from '../../../engines/combat/combat-ready-programs';
import {
  ACCENT,
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  INPUT,
  HINT_SM,
  DISCIPLINE_COLOR,
  ChipToggle,
  CombatPopupSelect,
  CombatPopupNumber,
  SectionCard,
} from './CombatUI';

export type ReadyProgramPatch = CombatReadyAdaptationResult['patch'];

export interface CbReadyLibraryContext {
  goal: CombatReadyGoal;
  level: CombatReadyLevel;
  weeks: number;
  daysPerWeek: number;
  sex?: 'male' | 'female';
  age?: number;
  fightDate?: string;
  travelMode?: 'off' | 'hotel';
  injuries?: unknown[];
  equipmentInventory?: unknown;
}

export interface CbReadyLibraryProps {
  context: CbReadyLibraryContext;
  /** «Применить»: синхронизировать параметры визарда патчем шаблона/адаптера. */
  onApply: (patch: ReadyProgramPatch, notes: string[], programName: string) => void;
  /** «Собрать план по программе»: сборка с override входа (patch побеждает state). */
  onBuildPlan: (patch: ReadyProgramPatch, notes: string[], programName: string) => void | Promise<void>;
  /** Короткий тост конструктора (например, лимит сравнения). */
  onToast?: (msg: string) => void;
}

const READY_DISCIPLINES: CombatReadyDiscipline[] = ['boxing', 'mma', 'wrestling', 'kickboxing', 'general'];
const READY_GOALS: CombatReadyGoal[] = ['power', 'endurance', 'maintenance', 'camp', 'weight_cut'];
const READY_LEVELS: CombatReadyLevel[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];

interface ReadyLastNotes {
  programName: string;
  mode: 'faithful' | 'adapted';
  notes: string[];
}

export const CbReadyLibrary: React.FC<CbReadyLibraryProps> = ({ context, onApply, onBuildPlan, onToast }) => {
  const [query, setQuery] = React.useState('');
  const [fDisc, setFDisc] = React.useState<CombatReadyDiscipline | 'all'>('all');
  const [fGoal, setFGoal] = React.useState<CombatReadyGoal | 'all'>('all');
  const [fLevel, setFLevel] = React.useState<CombatReadyLevel | 'all'>('all');
  const [fDays, setFDays] = React.useState<'all' | 2 | 3 | 4>('all');
  const [fWeeksMax, setFWeeksMax] = React.useState(0);

  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [lastNotes, setLastNotes] = React.useState<ReadyLastNotes | null>(null);

  // По умолчанию — «Точно по шаблону»: скрытые параметры визарда не переписывают
  // выбранную программу, пока пользователь явно не включит адаптацию.
  const [adaptMode, setAdaptMode] = React.useState<'faithful' | 'adapted'>('faithful');
  const [adaptGoal, setAdaptGoal] = React.useState<'keep' | CombatReadyGoal>('keep');
  const [adaptDays, setAdaptDays] = React.useState<2 | 3 | 4>(() => {
    const d = Math.round(Number(context.daysPerWeek) || 3);
    return d === 2 || d === 4 ? d : 3;
  });
  const [adaptLevel, setAdaptLevel] = React.useState<CombatReadyLevel>(context.level);
  const [adaptWeeks, setAdaptWeeks] = React.useState<number>(() => {
    const w = Math.round(Number(context.weeks) || 6);
    return Math.max(2, Math.min(12, w));
  });
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const filtered = React.useMemo(
    () =>
      listCombatReadyPrograms({
        discipline: fDisc,
        goal: fGoal,
        level: fLevel,
        daysPerWeek: fDays === 'all' ? 'all' : fDays,
        weeksMax: fWeeksMax > 0 ? fWeeksMax : undefined,
        query,
      }),
    [fDisc, fGoal, fLevel, fDays, fWeeksMax, query],
  );

  const compareRows = React.useMemo(() => {
    if (selected.length !== 2) return null;
    return compareCombatReadyPrograms(selected[0]!, selected[1]!);
  }, [selected]);
  const compareA = selected.length === 2 ? COMBAT_READY_PROGRAMS.find((p) => p.id === selected[0]) : null;
  const compareB = selected.length === 2 ? COMBAT_READY_PROGRAMS.find((p) => p.id === selected[1]) : null;

  const toggleCompare = (id: string) => {
    if (selected.includes(id)) {
      setSelected(selected.filter((x) => x !== id));
      return;
    }
    if (selected.length >= 2) {
      onToast?.('Сравнение — максимум 2 программы; снимите одну из выбранных');
      return;
    }
    setSelected([...selected, id]);
  };

  const athleteForAdapter = (): CombatReadyAdaptationAthlete => ({
    level: adaptLevel,
    daysPerWeek: adaptDays,
    weeks: adaptWeeks,
    // «Цель шаблона» (keep) не передаётся — адаптер оставит цель программы;
    // цель меняется только при явном выборе в блоке адаптации.
    goal: adaptGoal === 'keep' ? undefined : adaptGoal,
    fightDate: context.fightDate || null,
    sex: context.sex,
    age: context.age,
    travelMode: context.travelMode,
    injuries: context.injuries,
    equipmentInventory: context.equipmentInventory,
  });

  const handleApply = (p: CombatReadyProgram) => {
    const res = applyCombatReadyProgram(p.id, athleteForAdapter(), adaptMode);
    if (!res) {
      onToast?.(`⚠ Программа «${p.name}» не найдена в библиотеке`);
      return;
    }
    setLastNotes({ programName: p.name, mode: res.mode, notes: res.notes });
    onApply(res.patch, res.notes, p.name);
  };

  const handleBuild = async (p: CombatReadyProgram) => {
    if (busyId) return;
    const res = applyCombatReadyProgram(p.id, athleteForAdapter(), adaptMode);
    if (!res) {
      onToast?.(`⚠ Программа «${p.name}» не найдена в библиотеке`);
      return;
    }
    setLastNotes({ programName: p.name, mode: res.mode, notes: res.notes });
    setBusyId(p.id);
    try {
      await onBuildPlan(res.patch, res.notes, p.name);
    } catch {
      onToast?.(`⚠ Не удалось собрать план по программе «${p.name}» — попробуйте ещё раз`);
    } finally {
      setBusyId(null);
    }
  };

  const selStyle = (active: boolean): React.CSSProperties => ({
    ...(active ? BTN_PRIMARY : BTN),
    minHeight: 44,
    minWidth: 44,
    padding: '10px 12px',
    fontSize: 12,
    borderRadius: 'var(--ath-radius-sm, 10px)',
    whiteSpace: 'normal',
    textAlign: 'center',
  });

  return (
    <section
      className="cb-ready-library"
      data-cb="ready-library"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0 }}
    >
      <SectionCard
        icon="📚"
        title="Готовые программы"
        subtitle={`${COMBAT_READY_PROGRAMS.length} авторских шаблонов · поиск, сравнение и адаптация под атлета`}
      >
        <input
          type="text"
          className="cb-ready-search"
          aria-label="Поиск готовых программ"
          placeholder="Поиск: бокс, кэмп, 8 нед…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ ...INPUT, minHeight: 44, fontSize: 16, padding: '10px 12px' }}
        />

        <div
          className="cb-ready-filters"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}
        >
          <CombatPopupSelect
            label="Дисциплина"
            value={fDisc}
            onChange={(v) => setFDisc(v as CombatReadyDiscipline | 'all')}
            options={[
              { id: 'all', label: 'Все дисциплины' },
              ...READY_DISCIPLINES.map((d) => ({ id: d, label: READY_DISC_LABEL[d] || d })),
            ]}
          />
          <CombatPopupSelect
            label="Цель"
            value={fGoal}
            onChange={(v) => setFGoal(v as CombatReadyGoal | 'all')}
            options={[
              { id: 'all', label: 'Все цели' },
              ...READY_GOALS.map((g) => ({ id: g, label: READY_GOAL_LABEL[g] || g })),
            ]}
          />
          <CombatPopupSelect
            label="Уровень"
            value={fLevel}
            onChange={(v) => setFLevel(v as CombatReadyLevel | 'all')}
            options={[
              { id: 'all', label: 'Все уровни' },
              ...READY_LEVELS.map((l) => ({ id: l, label: READY_LEVEL_LABEL[l] || l })),
            ]}
          />
        </div>

        <div
          role="group"
          aria-label="Фильтр по дням в неделю"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Дней/нед:</span>
          {(['all', 2, 3, 4] as const).map((d) => (
            <ChipToggle key={String(d)} active={fDays === d} onClick={() => setFDays(d)}>
              {d === 'all' ? 'Все' : `${d}×`}
            </ChipToggle>
          ))}
        </div>

        <div
          role="group"
          aria-label="Фильтр по максимуму недель"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Недель до:</span>
          {[0, 4, 6, 8, 10, 12].map((w) => (
            <ChipToggle key={w} active={fWeeksMax === w} onClick={() => setFWeeksMax(w)}>
              {w === 0 ? 'Любая' : `≤${w}`}
            </ChipToggle>
          ))}
        </div>

        <div
          className="cb-ready-count"
          data-cb="ready-count"
          role="status"
          aria-live="polite"
          style={{
            fontSize: 12,
            color: 'var(--accent-purple, #a78bfa)',
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          Найдено: {filtered.length} из {COMBAT_READY_PROGRAMS.length}
        </div>
      </SectionCard>

      <div
        className="cb-ready-adapt"
        data-cb="ready-adapt"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: '12px 14px',
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-1, #12161d)',
          border: '1px solid rgba(167,139,250,0.22)',
          fontSize: 12,
          color: 'var(--text, #f8fafc)',
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>Адаптация под атлета</div>
        <div role="group" aria-label="Режим адаптации" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <ChipToggle active={adaptMode === 'faithful'} onClick={() => setAdaptMode('faithful')}>
            Точно по шаблону
          </ChipToggle>
          <ChipToggle active={adaptMode === 'adapted'} onClick={() => setAdaptMode('adapted')}>
            Адаптировать под атлета
          </ChipToggle>
        </div>
        <div
          role="group"
          aria-label="Дней в неделю для адаптации"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Дней/нед:</span>
          {([2, 3, 4] as const).map((d) => (
            <ChipToggle key={d} active={adaptDays === d} onClick={() => setAdaptDays(d)}>
              {d}×
            </ChipToggle>
          ))}
        </div>
        <div
          role="group"
          aria-label="Уровень для адаптации"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Уровень:</span>
          {READY_LEVELS.map((l) => (
            <ChipToggle key={l} active={adaptLevel === l} onClick={() => setAdaptLevel(l)}>
              {READY_LEVEL_LABEL[l] || l}
            </ChipToggle>
          ))}
        </div>
        <div
          role="group"
          aria-label="Цель для адаптации"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Цель:</span>
          <ChipToggle active={adaptGoal === 'keep'} onClick={() => setAdaptGoal('keep')}>
            Цель шаблона
          </ChipToggle>
          {READY_GOALS.map((g) => (
            <ChipToggle key={g} active={adaptGoal === g} onClick={() => setAdaptGoal(g)}>
              {READY_GOAL_LABEL[g] || g}
            </ChipToggle>
          ))}
        </div>
        <div style={{ maxWidth: 220 }}>
          <CombatPopupNumber
            label="Недель (адаптация)"
            value={adaptWeeks}
            min={2}
            max={12}
            suffix="нед"
            onChange={(v) => setAdaptWeeks(Math.max(2, Math.min(12, Math.round(v))))}
          />
        </div>
        <div style={HINT_SM}>
          Травмы, пол, возраст, режим отеля/дороги и дата боя берутся из состояния визарда и передаются адаптеру движка.
          По умолчанию включено «Точно по шаблону» — параметры программы не меняются; цель/дни/уровень/недели
          применяются только после явного выбора «Адаптировать под атлета».
        </div>
      </div>

      {lastNotes && (
        <div
          className="cb-ready-notes"
          data-cb="ready-notes"
          role="status"
          aria-live="polite"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'rgba(167,139,250,0.10)',
            border: '1px solid rgba(167,139,250,0.26)',
            fontSize: 11,
            lineHeight: 1.5,
            color: 'var(--text, #f8fafc)',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
            Заметки адаптации · «{lastNotes.programName}» ·{' '}
            {lastNotes.mode === 'faithful' ? 'точно по шаблону' : 'адаптировано под атлета'}
          </div>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, display: 'grid', gap: 2 }}>
            {lastNotes.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      {compareRows && compareA && compareB && (
        <div
          className="cb-ready-compare-wrap"
          data-cb="ready-compare"
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-1, #12161d)',
            border: '1px solid rgba(167,139,250,0.26)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>
            Сравнение: {compareA.name} ↔ {compareB.name}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table
              className="cb-ready-compare"
              style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, color: 'var(--text, #f8fafc)' }}
            >
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '6px 8px', color: 'var(--accent-purple, #a78bfa)' }}>
                    Критерий
                  </th>
                  <th style={{ textAlign: 'left', padding: '6px 8px', color: 'var(--accent-purple, #a78bfa)' }}>
                    {compareA.name}
                  </th>
                  <th style={{ textAlign: 'left', padding: '6px 8px', color: 'var(--accent-purple, #a78bfa)' }}>
                    {compareB.name}
                  </th>
                </tr>
              </thead>
              <tbody>
                {compareRows.map((r) => (
                  <tr key={r.label}>
                    <th
                      scope="row"
                      style={{
                        textAlign: 'left',
                        padding: '6px 8px',
                        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        whiteSpace: 'nowrap',
                        fontWeight: 700,
                      }}
                    >
                      {r.label}
                    </th>
                    <td
                      style={{
                        padding: '6px 8px',
                        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        verticalAlign: 'top',
                      }}
                    >
                      {r.a}
                    </td>
                    <td
                      style={{
                        padding: '6px 8px',
                        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        verticalAlign: 'top',
                      }}
                    >
                      {r.b}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="cb-ready-compare-clear"
            onClick={() => setSelected([])}
            style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, width: '100%', marginTop: 8, fontSize: 12 }}
          >
            Очистить сравнение
          </button>
        </div>
      )}

      <div className="cb-ready-cards" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.length === 0 && (
          <div
            className="cb-empty cb-ready-empty"
            style={{
              padding: '16px 14px',
              borderRadius: 'var(--ath-radius, 14px)',
              border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
              fontSize: 12,
              color: 'var(--text, #f8fafc)',
              textAlign: 'center',
            }}
          >
            Ничего не найдено — измените запрос или фильтры
          </div>
        )}
        {filtered.map((p) => {
          const edge = DISCIPLINE_COLOR[p.discipline] || ACCENT;
          const isExpanded = expandedId === p.id;
          const isSelected = selected.includes(p.id);
          return (
            <div
              key={p.id}
              className="cb-cycle-card cb-ready-card"
              data-program-id={p.id}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: 'var(--ath-radius, 14px)',
                fontSize: 12,
                background: 'var(--surface-1, #12161d)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderLeft: `4px solid ${edge}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{p.name}</span>
                <span
                  className="cb-cycle-meta"
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: 'var(--accent-purple, #a78bfa)',
                    background: 'rgba(167,139,250,0.18)',
                    padding: '5px 12px',
                    borderRadius: 22,
                    border: '1px solid rgba(167,139,250,0.33)',
                    whiteSpace: 'nowrap',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {p.weeks}нед · {p.daysPerWeek}×
                </span>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                <span
                  className="cb-cycle-author"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: edge,
                    background: `${edge}1f`,
                    padding: '4px 10px',
                    borderRadius: 22,
                    border: `1px solid ${edge}55`,
                  }}
                >
                  ✒ {p.author}
                </span>
                {[
                  p.disciplineLabel,
                  p.goalLabel,
                  p.levelLabel,
                  `${p.weeks} нед`,
                  `${p.daysPerWeek}×/нед`,
                  p.periodizationLabel,
                ].map((label, idx) => (
                  <span
                    key={`${p.id}-b-${idx}`}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: 'var(--text, #f8fafc)',
                      background: 'var(--surface-3, #202733)',
                      padding: '4px 10px',
                      borderRadius: 22,
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {label}
                  </span>
                ))}
              </div>

              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.45 }}>
                {p.blurb}
              </div>

              <div
                className="cb-ready-phases"
                style={{ fontSize: 11, color: 'var(--accent-purple, #a78bfa)', marginTop: 6, lineHeight: 1.45 }}
              >
                Фазы: {p.phases.map((ph) => `${ph.label} ${ph.weeks}`).join(' → ')}
              </div>

              <div
                className="cb-ready-schedule"
                style={{
                  fontSize: 11,
                  color: 'var(--text, #f8fafc)',
                  marginTop: 6,
                  fontFamily: 'ui-monospace, monospace',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  padding: '6px 8px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                {p.schedulePreview}
              </div>

              <div
                className="cb-ready-tags"
                style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', marginTop: 6, opacity: 0.9 }}
              >
                Теги: {p.tags.join(' · ')}
              </div>

              {isExpanded && (
                <div
                  id={`cb-ready-detail-${p.id}`}
                  className="cb-ready-detail"
                  data-cb="ready-detail"
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'rgba(167,139,250,0.08)',
                    border: '1px solid rgba(167,139,250,0.22)',
                    fontSize: 11,
                    lineHeight: 1.5,
                    color: 'var(--text, #f8fafc)',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <div>
                    <b>Фазы:</b> {p.phases.map((ph) => `${ph.label} ${ph.weeks} — ${ph.focus}`).join(' · ')}
                  </div>
                  {Array.isArray(p.weeksPreview) && p.weeksPreview.length > 0 && (
                    <div className="cb-ready-weeks-preview" data-cb="ready-weeks-preview">
                      <b>Недели:</b>
                      <div style={{ display: 'grid', gap: 2, marginTop: 4 }}>
                        {p.weeksPreview.map((wp) => (
                          <div key={wp.week} style={{ fontSize: 11, lineHeight: 1.4 }}>
                            <b>Н{wp.week}</b> · {wp.phaseLabel} ·{' '}
                            {(wp.sessions || []).map((s) => s.label || s.tag).join(' / ')}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {isExpanded &&
                    (() => {
                      const diffRows = diffCombatReadyProgram(p.id, athleteForAdapter());
                      const changedRows = (diffRows || []).filter((r) => r.changed);
                      return (
                        <div
                          className="cb-ready-adapted-diff"
                          data-cb="ready-adapted-diff"
                          style={{
                            marginTop: 4,
                            padding: '6px 8px',
                            borderRadius: 8,
                            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                            border: '0.5px solid rgba(167,139,250,0.18)',
                          }}
                        >
                          <b>Отличия faithful → adapted:</b>
                          {changedRows.length > 0 ? (
                            changedRows.map((r) => (
                              <div key={r.label} style={{ fontSize: 11, lineHeight: 1.4 }}>
                                {r.label}: {r.template} → {r.adapted}
                              </div>
                            ))
                          ) : (
                            <div style={{ fontSize: 11, lineHeight: 1.4 }}>
                              Отличий нет — адаптированные параметры совпадают с шаблоном.
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  <div>
                    <b>Дни:</b> {p.trainingDays.join(', ')}
                  </div>
                  <div>
                    <b>Кому:</b> {p.whoFor}
                  </div>
                  <div>
                    <b>Оборудование:</b> {p.equipmentNote}
                  </div>
                  <div>
                    <b>Источник:</b> {p.sourceNote}
                  </div>
                </div>
              )}

              <div
                className="cb-ready-actions"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: 8,
                  marginTop: 8,
                }}
              >
                <button
                  type="button"
                  className="cb-ready-more"
                  aria-expanded={isExpanded}
                  aria-controls={`cb-ready-detail-${p.id}`}
                  onClick={() => setExpandedId(isExpanded ? null : p.id)}
                  style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, fontSize: 12, padding: '8px 10px' }}
                >
                  {isExpanded ? 'Свернуть' : 'Подробнее'}
                </button>
                <button
                  type="button"
                  className="cb-ready-compare-btn"
                  aria-pressed={isSelected}
                  onClick={() => toggleCompare(p.id)}
                  style={selStyle(isSelected)}
                >
                  {isSelected ? '✓ В сравнении' : 'Сравнить'}
                </button>
                <button
                  type="button"
                  className="cb-cycle-apply cb-ready-apply"
                  onClick={() => handleApply(p)}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    minWidth: 44,
                    fontSize: 12,
                    padding: '8px 10px',
                    borderRadius: 'var(--ath-radius, 14px)',
                  }}
                >
                  Применить
                </button>
                <button
                  type="button"
                  className="cb-ready-build"
                  disabled={busyId === p.id}
                  aria-busy={busyId === p.id}
                  onClick={() => void handleBuild(p)}
                  style={{
                    ...BTN_PRIMARY,
                    minHeight: 44,
                    minWidth: 44,
                    fontSize: 12,
                    padding: '10px 12px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    whiteSpace: 'normal',
                    opacity: busyId === p.id ? 0.7 : 1,
                  }}
                >
                  {busyId === p.id ? '⏳ Собираю…' : '🚀 Собрать план по программе'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default CbReadyLibrary;
