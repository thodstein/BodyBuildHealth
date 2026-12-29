/** PeriodizationHub.tsx — унифицированный калькулятор с подвкладками.
 * Объединяет: Дизайнер, Прогрессия, Трекер, Микроциклы, Делод, Пик, Taper + Сплиты.
 * Сохраняет состояние дизайнера (undo/redo) между переключениями режимов.
 */
import React, { useState, useEffect, useMemo } from 'react';
import { PeriodizationDesignerTab } from './PeriodizationDesignerTab';
import { TaperPlannerTab } from './TaperPlannerTab';
import { CompetitionPlansView } from './CompetitionPlansView';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import { ProgramLibraryList, RuleBuilderStage } from './StudioPeriodizationExtras';
import { Worksheet } from './StudioKit';
import {
  formatProgressionDsl,
  parseProgressionDsl,
  presetProgressionRules,
  simulateProgression,
  type ProgressionRule,
} from '../../../engines/studios/progression-dsl.engine';
import { getAllPrograms } from '../../../engines/complete-program-library.engine';
import { applyToPlanner } from './planner-bridge';

const ACCENT = 'var(--ts-signal, var(--warning, #f59e0b))';
const DIM = 'var(--ts-dim, var(--text-dim, rgba(248, 250, 252, 0.68)))';
const MODE_KEY = 'he_period_hub_mode_v1';
const CARD: React.CSSProperties = {
  background: 'var(--ts-surface, var(--surface-1, #12161d))',
  border: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
  borderRadius: 12,
  padding: 12,
  marginBottom: 10,
};
type PeriodizationHubMode =
  'designer' | 'progression' | 'tracker' | 'micro' | 'deload' | 'taper' | 'splits' | 'history';

const MODE_DEFS: Array<{ m: PeriodizationHubMode; label: string; icon: string; desc: string }> = [
  {
    m: 'designer',
    label: 'Дизайнер',
    icon: 'designer',
    desc: 'Единый дизайн: блоки + микро + делод + прогрессия + трекер',
  },
  { m: 'progression', label: 'Прогрессия', icon: 'progression', desc: 'Вид дизайна: кривая объёма/интенсивности' },
  { m: 'tracker', label: 'Трекер', icon: 'tracker', desc: 'Вид дизайна: факт vs план' },
  { m: 'micro', label: 'Микроциклы', icon: 'micro', desc: 'Вид дизайна: недельный план' },
  { m: 'deload', label: 'Делод', icon: 'deload', desc: 'Вид дизайна: делод-планировщик' },
  { m: 'taper', label: 'Тейпер/Пик', icon: 'taper', desc: 'PL 3 нед / BB 4 нед + шоу-пик' },
  { m: 'splits', label: 'Сплиты', icon: 'splits', desc: 'Вид дизайна: 9 сплитов' },
  { m: 'history', label: 'История', icon: 'history', desc: 'Сохранённые соревновательные циклы' },
];

export const PeriodizationHub: React.FC<{ initialMode?: PeriodizationHubMode }> = ({ initialMode }) => {
  const [mode, setMode] = useState<PeriodizationHubMode>(() => {
    if (initialMode) return initialMode;
    try {
      const saved = localStorage.getItem(MODE_KEY) as PeriodizationHubMode | null;
      if (saved && MODE_DEFS.some((d) => d.m === saved)) return saved;
    } catch {
      /* ignore */
    }
    return 'designer';
  });
  const [taperView, setTaperView] = useState<'blocks' | 'calc'>('blocks');
  const [heroOpen, setHeroOpen] = useState(false);
  // L-Pd1: визуальный конструктор правил прогрессии + безопасный DSL (без eval).
  const [rules, setRules] = useState<ProgressionRule[]>(() => presetProgressionRules('linear'));
  const [showDsl, setShowDsl] = useState(false);
  const [dslText, setDslText] = useState(() => formatProgressionDsl(presetProgressionRules('linear')));
  const [dslErrors, setDslErrors] = useState<string[]>([]);
  const [rulePreset, setRulePreset] = useState<'linear' | 'greyskull' | 'double' | 'triple' | 'add_time'>('linear');
  const previewWeeks = useMemo(
    () =>
      simulateProgression(
        {
          weightKg: 100,
          repsTop: 8,
          sets: 3,
          weeklyReps: [
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 7],
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 8],
            [8, 8, 8],
          ],
        },
        rules,
        8,
      ),
    [rules],
  );
  const updateRules = (next: ProgressionRule[]) => {
    setRules(next);
    setDslText(formatProgressionDsl(next));
    setDslErrors([]);
  };
  const pickRulePreset = (kind: typeof rulePreset) => {
    setRulePreset(kind);
    const preset = presetProgressionRules(kind);
    setRules(preset);
    setDslText(formatProgressionDsl(preset));
    setDslErrors([]);
  };
  const applyDslText = (text: string) => {
    setDslText(text);
    const parsed = parseProgressionDsl(text);
    setDslErrors(parsed.errors);
    if (parsed.errors.length === 0 && parsed.rules.length > 0) setRules(parsed.rules);
  };
  const programs = useMemo(
    () =>
      getAllPrograms().map((p) => ({
        id: p.id,
        name: p.name,
        goal: p.goal,
        level: p.level,
        daysPerWeek: p.daysPerWeek,
        weeks: p.durationWeeks,
        description: p.description,
      })),
    [],
  );

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
      notifyIntelUpdated();
    } catch {
      /* ignore */
    }
  }, [mode]);

  return (
    <div
      className="train-periodhub tstudio"
      data-studio="load"
      style={{
        padding: '4px 0 18px',
        color: 'var(--ts-text, var(--text, #f8fafc))',
        maxWidth: 820,
        margin: '0 auto',
        scrollMarginTop: 8,
      }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Периодизация · Макро · Микро · Тейпер
        </h2>
        <p className="tstudio-stage-sub">
          Блочная модель (Issurin/Bompa): собери дизайн на таймлайне → переключай Микро / Делод / Прогрессию / Трекер /
          Тейпер — всё на одних данных (undo/redo сохраняется).
        </p>
        <div className="tstudio-actionrow">
          <button
            type="button"
            className="tstudio-btn"
            data-kind="ghost"
            onClick={() => setHeroOpen((v) => !v)}
            aria-expanded={heroOpen}
            aria-label="О хабе периодизации"
          >
            {heroOpen ? 'Скрыть пояснение' : 'Как устроен хаб'}
          </button>
        </div>
      </header>

      <div className="tstudio-seg" aria-label="Режимы периодизации">
        {MODE_DEFS.map(({ m, label, desc }) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            title={desc}
            aria-pressed={mode === m}
            className="tstudio-seg-tab"
          >
            {label}
          </button>
        ))}
      </div>

      {heroOpen && (
        <div className="tstudio-note" style={{ marginTop: 0 }}>
          <b>Периодизация — Макро · Микро · Тейпер/Пик.</b> Дизайнер — единый экран: блоки, микроциклы, делод,
          прогрессия и трекер читают одни данные. История хранит сохранённые соревновательные циклы.
        </div>
      )}

      <div className="ph-hub-body">
        <div style={{ display: mode === 'designer' ? 'block' : 'none' }}>
          <PeriodizationDesignerTab />
          <Worksheet label="Библиотека программ" desc="Готовые программы: фильтр по цели и уровню, применить в план">
            <ProgramLibraryList
              programs={programs}
              onApply={(id) => {
                const p = getAllPrograms().find((x) => x.id === id);
                if (!p) return;
                const firstWeek = p.weeks?.[0];
                const cycle = (firstWeek?.days || []).map((d) => d.exercises.map((e) => e.name));
                try {
                  applyToPlanner({
                    kind: 'split',
                    label: `Программа: ${p.name}`,
                    data: { cycle, name: p.name },
                  });
                } catch {
                  /* мост планировщика недоступен — список остаётся видимым */
                }
              }}
            />
          </Worksheet>
        </div>
        {mode === 'progression' && (
          <>
            <Worksheet
              label="Конструктор правил"
              desc="Простые правила прогрессии + DSL без eval, песочница на 8 недель"
            >
              <div className="tstudio-seg" aria-label="Пресеты правил">
                {(
                  [
                    ['linear', 'Линейная'],
                    ['greyskull', 'Greyskull'],
                    ['double', 'Двойная'],
                    ['triple', 'Тройная'],
                    ['add_time', '+время'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => pickRulePreset(id)}
                    aria-pressed={rulePreset === id}
                    className="tstudio-seg-tab"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <RuleBuilderStage
                rules={rules}
                onChange={updateRules}
                dslText={dslText}
                onDslChange={applyDslText}
                onToggleDsl={() => setShowDsl((v) => !v)}
                showDsl={showDsl}
                errors={dslErrors}
                previewWeeks={previewWeeks}
              />
            </Worksheet>
            <PeriodizationDesignerTab initialUnifiedMode="progression" />
          </>
        )}
        {mode === 'tracker' && <PeriodizationDesignerTab initialUnifiedMode="tracker" />}
        {mode === 'micro' && <PeriodizationDesignerTab initialUnifiedMode="micro" />}
        {mode === 'deload' && <PeriodizationDesignerTab initialUnifiedMode="deload" />}
        {mode === 'taper' && (
          <div>
            <div className="tstudio-seg" aria-label="Вид тейпера">
              {[
                { id: 'blocks' as const, label: 'Блоки дизайна' },
                { id: 'calc' as const, label: 'Калькулятор тейпера' },
              ].map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setTaperView(v.id)}
                  aria-pressed={taperView === v.id}
                  className="tstudio-seg-tab"
                >
                  {v.label}
                </button>
              ))}
            </div>
            {taperView === 'blocks' ? <PeriodizationDesignerTab initialUnifiedMode="taper" /> : <TaperPlannerTab />}
          </div>
        )}
        {mode === 'splits' && <PeriodizationDesignerTab initialActivePanel="splits" />}
        {mode === 'history' && <CompetitionPlansView />}
      </div>
    </div>
  );
};

export const PeriodizationTaperHub = PeriodizationHub;

export default PeriodizationHub;
