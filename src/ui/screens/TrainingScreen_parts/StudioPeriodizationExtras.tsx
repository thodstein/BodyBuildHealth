/** StudioPeriodizationExtras.tsx — блоки студии периодизации: конструктор
 * правил прогрессии, библиотека программ и карточка соблюдения плана.
 *
 * Только представление: правила, текст DSL, ошибки, прогноз недель и
 * выполнение приходят пропсами (структурные типы ниже, без импорта движков).
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit, классы
 * `.tstudio-period-*`, токены темы, 44px-цели, без нативных контролов.
 */
import React, { useId, useState } from 'react';
import {
  ActionRow,
  EmptyState,
  Field,
  LedgerTable,
  MetricRow,
  Note,
  StageTitle,
  StatusTag,
  Stepper,
  StudioWorkbench,
  Worksheet,
  type LedgerColumn,
  type MetricItem,
} from './StudioKit';
import './TrainingStudio.css';
import './StudioPeriodizationExtras.css';

const DASH = '—';
const ALL_FILTER = 'Все';
const LOW_ADHERENCE_PCT = 70;

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function fmtSigned(v: number, digits = 0): string {
  if (!Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : ''}${fmtNum(rounded, digits)}`;
}

/* ── Конструктор правил ────────────────────────────────────────────────── */

export interface BuilderRuleWhen {
  allRepsAtTop?: boolean;
  maxRir?: number;
  maxRpe?: number;
  stalledWeeks?: number;
  missedReps?: boolean;
}

export interface BuilderRuleThen {
  weightKg?: number;
  weightPct?: number;
  setsDelta?: number;
  repsDelta?: number;
  deloadPct?: number;
  deload?: boolean;
}

export interface BuilderRuleLike {
  id: string;
  name: string;
  when: BuilderRuleWhen;
  then: BuilderRuleThen;
}

export interface RulePreviewWeek {
  week: number;
  weightKg: number;
  sets: number;
  repTarget: number;
  action: string;
}

function summarizeWhen(when: BuilderRuleWhen): string {
  const parts: string[] = [];
  if (when.allRepsAtTop) parts.push('все повторы на верхней границе');
  if (when.missedReps) parts.push('пропущены повторы');
  if (typeof when.maxRir === 'number' && Number.isFinite(when.maxRir)) {
    parts.push(`RIR ≤ ${fmtNum(when.maxRir, 1)}`);
  }
  if (typeof when.maxRpe === 'number' && Number.isFinite(when.maxRpe)) {
    parts.push(`RPE ≤ ${fmtNum(when.maxRpe, 1)}`);
  }
  if (typeof when.stalledWeeks === 'number' && Number.isFinite(when.stalledWeeks)) {
    parts.push(`застой ${fmtNum(when.stalledWeeks, 0)} нед`);
  }
  return parts.length > 0 ? parts.join(', ') : 'условие не задано';
}

function summarizeThen(then: BuilderRuleThen): string {
  const parts: string[] = [];
  if (then.deload) parts.push('делод');
  if (typeof then.weightKg === 'number' && Number.isFinite(then.weightKg)) {
    parts.push(`вес ${fmtSigned(then.weightKg, 1)} кг`);
  }
  if (typeof then.weightPct === 'number' && Number.isFinite(then.weightPct)) {
    parts.push(`вес ${fmtSigned(then.weightPct, 1)}%`);
  }
  if (typeof then.setsDelta === 'number' && Number.isFinite(then.setsDelta)) {
    parts.push(`подходы ${fmtSigned(then.setsDelta, 0)}`);
  }
  if (typeof then.repsDelta === 'number' && Number.isFinite(then.repsDelta)) {
    parts.push(`повторы ${fmtSigned(then.repsDelta, 0)}`);
  }
  if (typeof then.deloadPct === 'number' && Number.isFinite(then.deloadPct)) {
    parts.push(`делод ${fmtNum(then.deloadPct, 0)}%`);
  }
  return parts.length > 0 ? parts.join(', ') : 'действие не задано';
}

function summarizeRule(rule: BuilderRuleLike): string {
  return `когда ${summarizeWhen(rule.when || {})} → тогда ${summarizeThen(rule.then || {})}`;
}

function patchRule(
  rules: BuilderRuleLike[],
  index: number,
  patch: { when?: Partial<BuilderRuleWhen>; then?: Partial<BuilderRuleThen> },
): BuilderRuleLike[] {
  return rules.map((rule, i) => {
    if (i !== index) return rule;
    return {
      ...rule,
      ...(patch.when ? { when: { ...(rule.when || {}), ...patch.when } } : {}),
      ...(patch.then ? { then: { ...(rule.then || {}), ...patch.then } } : {}),
    };
  });
}

function makeDefaultRule(rules: BuilderRuleLike[]): BuilderRuleLike {
  const ids = new Set(rules.map((rule) => rule.id));
  let n = rules.length + 1;
  while (ids.has(`rule_${n}`)) n += 1;
  return {
    id: `rule_${n}`,
    name: `Правило ${n}`,
    when: { allRepsAtTop: true },
    then: { weightPct: 2.5 },
  };
}

const PREVIEW_COLUMNS: LedgerColumn<RulePreviewWeek>[] = [
  { key: 'week', label: 'Неделя', render: (row) => fmtNum(row.week, 0) },
  { key: 'weight', label: 'Вес, кг', align: 'right', render: (row) => fmtNum(row.weightKg, 1) },
  { key: 'sets', label: 'Подходы', align: 'right', render: (row) => fmtNum(row.sets, 0) },
  { key: 'reps', label: 'Повторы', align: 'right', render: (row) => fmtNum(row.repTarget, 0) },
  { key: 'action', label: 'Действие', render: (row) => row.action || DASH },
];

export const RuleBuilderStage: React.FC<{
  rules: BuilderRuleLike[];
  onChange: (next: BuilderRuleLike[]) => void;
  dslText?: string;
  onDslChange?: (text: string) => void;
  onToggleDsl?: () => void;
  showDsl?: boolean;
  errors?: string[];
  previewWeeks?: RulePreviewWeek[];
}> = ({ rules, onChange, dslText, onDslChange, onToggleDsl, showDsl, errors, previewWeeks }) => {
  const dslId = useId();
  const list = Array.isArray(rules) ? rules : [];
  const errorList = Array.isArray(errors) ? errors.filter((err) => typeof err === 'string' && err.trim()) : [];

  return (
    <StudioWorkbench className="tstudio-period-builder">
      <StageTitle
        title="Конструктор правил"
        hint="Простые условия и действия прогрессии; DSL — для точной настройки."
      />

      {errorList.length > 0 ? (
        <Note tone="danger">
          <ul className="tstudio-period-errors" aria-label="Ошибки правил">
            {errorList.map((err, i) => (
              <li key={`${i}-${err}`}>{err}</li>
            ))}
          </ul>
        </Note>
      ) : null}

      <Worksheet label="Правила" desc="Условия и действия прогрессии">
        {list.length === 0 ? (
          <EmptyState title="Правил пока нет" hint="Добавьте первое правило прогрессии." />
        ) : (
          <ul className="tstudio-period-rules" aria-label="Правила прогрессии">
            {list.map((rule, index) => {
              const when = rule.when || {};
              const then = rule.then || {};
              const ruleName = rule.name || 'Без названия';
              return (
                <li className="tstudio-period-rule" key={rule.id} data-rule-id={rule.id}>
                  <div className="tstudio-period-rule-head">
                    <h3 className="tstudio-period-rule-name">{ruleName}</h3>
                    <button
                      type="button"
                      className="tstudio-btn tstudio-period-rule-remove"
                      aria-label={`Удалить правило: ${ruleName}`}
                      onClick={() => onChange(list.filter((_, i) => i !== index))}
                    >
                      Удалить
                    </button>
                  </div>
                  <p className="tstudio-period-rule-summary">{summarizeRule(rule)}</p>

                  <div className="tstudio-period-rule-controls">
                    <div className="tstudio-period-control-group" role="group" aria-label={`Условия: ${ruleName}`}>
                      <span className="tstudio-period-control-label">Условия</span>
                      <div className="tstudio-period-toggles">
                        <button
                          type="button"
                          className="tstudio-period-toggle"
                          aria-pressed={!!when.allRepsAtTop}
                          onClick={() =>
                            onChange(patchRule(list, index, { when: { allRepsAtTop: !when.allRepsAtTop } }))
                          }
                        >
                          Все повторы
                        </button>
                        <button
                          type="button"
                          className="tstudio-period-toggle"
                          aria-pressed={!!when.missedReps}
                          onClick={() => onChange(patchRule(list, index, { when: { missedReps: !when.missedReps } }))}
                        >
                          Пропущены
                        </button>
                      </div>
                      <div className="tstudio-period-numbers">
                        <Stepper
                          label="Макс. RIR"
                          // Поле условное: если условие не задано — показываем 0 (не задано),
                          // но для RPE минимум 1, поэтому fallback не должен уходить ниже min.
                          value={when.maxRir ?? 0}
                          min={0}
                          max={10}
                          step={1}
                          onChange={(v) => onChange(patchRule(list, index, { when: { maxRir: v } }))}
                        />
                        <Stepper
                          label="Макс. RPE"
                          value={when.maxRpe ?? 1}
                          min={1}
                          max={10}
                          step={0.5}
                          onChange={(v) => onChange(patchRule(list, index, { when: { maxRpe: v } }))}
                        />
                        <Stepper
                          label="Плато, нед"
                          value={when.stalledWeeks ?? 0}
                          min={0}
                          max={12}
                          step={1}
                          onChange={(v) => onChange(patchRule(list, index, { when: { stalledWeeks: v } }))}
                        />
                      </div>
                    </div>

                    <div className="tstudio-period-control-group" role="group" aria-label={`Действия: ${ruleName}`}>
                      <span className="tstudio-period-control-label">Действие</span>
                      <div className="tstudio-period-toggles">
                        <button
                          type="button"
                          className="tstudio-period-toggle"
                          aria-pressed={!!then.deload}
                          onClick={() => onChange(patchRule(list, index, { then: { deload: !then.deload } }))}
                        >
                          Делоад
                        </button>
                      </div>
                      <div className="tstudio-period-numbers">
                        <Stepper
                          label="Вес, кг"
                          value={then.weightKg ?? 0}
                          min={-50}
                          max={50}
                          step={0.5}
                          onChange={(v) => onChange(patchRule(list, index, { then: { weightKg: v } }))}
                        />
                        <Stepper
                          label="Вес, %"
                          value={then.weightPct ?? 0}
                          min={-50}
                          max={50}
                          step={0.5}
                          onChange={(v) => onChange(patchRule(list, index, { then: { weightPct: v } }))}
                        />
                        <Stepper
                          label="Подходы Δ"
                          value={then.setsDelta ?? 0}
                          min={-10}
                          max={10}
                          step={1}
                          onChange={(v) => onChange(patchRule(list, index, { then: { setsDelta: v } }))}
                        />
                        <Stepper
                          label="Повторы Δ"
                          value={then.repsDelta ?? 0}
                          min={-10}
                          max={10}
                          step={1}
                          onChange={(v) => onChange(patchRule(list, index, { then: { repsDelta: v } }))}
                        />
                        <Stepper
                          label="Делод, %"
                          value={then.deloadPct ?? 0}
                          min={0}
                          max={100}
                          step={1}
                          onChange={(v) => onChange(patchRule(list, index, { then: { deloadPct: v } }))}
                        />
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <ActionRow>
          <button type="button" className="tstudio-btn" onClick={() => onChange([...list, makeDefaultRule(list)])}>
            Добавить правило
          </button>
          {onToggleDsl ? (
            <button type="button" className="tstudio-btn" aria-expanded={!!showDsl} onClick={onToggleDsl}>
              {showDsl ? 'Скрыть DSL' : 'Показать DSL'}
            </button>
          ) : null}
        </ActionRow>

        {showDsl ? (
          <div className="tstudio-period-dsl-wrap">
            <Field label="DSL правил" htmlFor={dslId} hint="Текстовое описание правил прогрессии">
              <textarea
                id={dslId}
                className="tstudio-input tstudio-period-dsl"
                rows={8}
                spellCheck={false}
                value={dslText ?? ''}
                readOnly={!onDslChange}
                onChange={(e) => onDslChange?.(e.target.value)}
              />
            </Field>
            <ActionRow>
              <button type="button" className="tstudio-link" onClick={() => onDslChange?.(dslText ?? '')}>
                Применить DSL
              </button>
            </ActionRow>
          </div>
        ) : null}
      </Worksheet>

      {previewWeeks !== undefined ? (
        <Worksheet label="Прогноз" desc="Недели после применения правил">
          <LedgerTable
            ariaLabel="Прогноз по неделям"
            className="tstudio-period-preview"
            columns={PREVIEW_COLUMNS}
            rows={previewWeeks}
            rowKey={(row) => `week-${row.week}`}
            empty="Нет недель для прогноза"
          />
        </Worksheet>
      ) : null}
    </StudioWorkbench>
  );
};

/* ── Библиотека программ ───────────────────────────────────────────────── */

export interface ProgramLibraryItem {
  id: string;
  name: string;
  goal?: string;
  level?: string;
  daysPerWeek?: number;
  weeks?: number;
  description?: string;
  /** Источник: базовая библиотека или v2-шаблоны (для фильтра-вкладок). */
  library?: 'base' | 'v2';
  /** Провенанс v2-шаблона: «по мотивам…», не официальный план. */
  sourceNote?: string;
}

const GOAL_LABELS_RU: Record<string, string> = {
  strength: 'Сила',
  hypertrophy: 'Гипертрофия',
  powerlifting: 'Пауэрлифтинг',
  bodybuilding: 'Бодибилдинг',
  athletic: 'Атлетизм',
  rehab: 'Реабилитация',
  peaking: 'Пик формы',
};

const LEVEL_LABELS_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
};

const LIBRARY_SOURCE_LABELS_RU: Record<string, string> = {
  base: 'База',
  v2: 'v2: GZCLP · nSuns · PPL · U/L · RP',
};

function localizedLabel(map: Record<string, string>, raw?: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return DASH;
  const key = raw.trim();
  return map[key] || key;
}

function uniqueRawValues(values: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out.sort((a, b) => a.localeCompare(b, 'ru'));
}

export const ProgramLibraryList: React.FC<{
  programs: ProgramLibraryItem[];
  onApply: (id: string) => void;
  onPreview?: (id: string) => void;
  onCloneAndEdit?: (id: string) => void;
  selectedId?: string | null;
}> = ({ programs, onApply, onPreview, onCloneAndEdit, selectedId }) => {
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [goalFilter, setGoalFilter] = useState(ALL_FILTER);
  const [levelFilter, setLevelFilter] = useState(ALL_FILTER);
  const [sourceFilter, setSourceFilter] = useState(ALL_FILTER);

  const list = Array.isArray(programs) ? programs : [];
  const hasV2 = list.some((p) => p.library === 'v2');
  const sourceValues = hasV2 ? ['base', 'v2'] : [];
  const goalValues = uniqueRawValues(list.map((p) => p.goal));
  const levelValues = uniqueRawValues(list.map((p) => p.level));
  const activeSource = sourceFilter === ALL_FILTER || sourceValues.includes(sourceFilter) ? sourceFilter : ALL_FILTER;
  const activeGoal = goalFilter === ALL_FILTER || goalValues.includes(goalFilter) ? goalFilter : ALL_FILTER;
  const activeLevel = levelFilter === ALL_FILTER || levelValues.includes(levelFilter) ? levelFilter : ALL_FILTER;

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = list.filter((p) => {
    if (activeSource !== ALL_FILTER && (p.library || 'base') !== activeSource) return false;
    if (activeGoal !== ALL_FILTER && p.goal !== activeGoal) return false;
    if (activeLevel !== ALL_FILTER && p.level !== activeLevel) return false;
    if (!normalizedQuery) return true;
    const haystack = [
      p.name,
      p.description || '',
      p.sourceNote || '',
      p.goal || '',
      localizedLabel(GOAL_LABELS_RU, p.goal),
      p.level || '',
      localizedLabel(LEVEL_LABELS_RU, p.level),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  const columns: LedgerColumn<ProgramLibraryItem>[] = [
    {
      key: 'name',
      label: 'Программа',
      render: (p) => (
        <div className="tstudio-period-prog">
          <div className="tstudio-period-prog-name">{p.name || DASH}</div>
          {p.description ? <div className="tstudio-period-prog-desc">{p.description}</div> : null}
          {p.sourceNote ? <div className="tstudio-period-prog-note">{p.sourceNote}</div> : null}
        </div>
      ),
    },
    { key: 'goal', label: 'Цель', render: (p) => localizedLabel(GOAL_LABELS_RU, p.goal) },
    { key: 'level', label: 'Уровень', render: (p) => localizedLabel(LEVEL_LABELS_RU, p.level) },
    {
      key: 'days',
      label: 'Дней/нед',
      align: 'right',
      render: (p) => (p.daysPerWeek != null ? fmtNum(p.daysPerWeek, 0) : DASH),
    },
    {
      key: 'weeks',
      label: 'Недель',
      align: 'right',
      render: (p) => (p.weeks != null ? fmtNum(p.weeks, 0) : DASH),
    },
    {
      key: 'actions',
      label: 'Действия',
      render: (p) => (
        <div className="tstudio-period-prog-actions">
          <button type="button" className="tstudio-btn" onClick={() => onApply(p.id)}>
            Применить
          </button>
          {onCloneAndEdit && p.library === 'v2' ? (
            <button type="button" className="tstudio-btn" onClick={() => onCloneAndEdit(p.id)}>
              Клонировать и редактировать
            </button>
          ) : null}
          {onPreview ? (
            <button type="button" className="tstudio-btn" onClick={() => onPreview(p.id)}>
              Превью
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <StudioWorkbench className="tstudio-period-library">
      <StageTitle title="Библиотека программ" hint="Готовые программы: выберите и примените к плану." />

      {list.length === 0 ? (
        <EmptyState title="Библиотека пуста" hint="Готовые программы не загружены." />
      ) : (
        <>
          <div className="tstudio-period-filters">
            <Field label="Поиск программ" htmlFor={searchId}>
              <input
                id={searchId}
                type="search"
                className="tstudio-input"
                placeholder="Название или описание…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </Field>

            <div className="tstudio-period-filter-row">
              {sourceValues.length > 0 ? (
                <div className="tstudio-period-filter-group" role="group" aria-label="Источник программ">
                  <span className="tstudio-period-filter-label">Библиотека</span>
                  {[ALL_FILTER, ...sourceValues].map((value) => (
                    <button
                      key={`source-${value}`}
                      type="button"
                      className="tstudio-period-filter-btn"
                      aria-pressed={activeSource === value}
                      onClick={() => setSourceFilter(value)}
                    >
                      {value === ALL_FILTER ? ALL_FILTER : LIBRARY_SOURCE_LABELS_RU[value] || value}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="tstudio-period-filter-group" role="group" aria-label="Фильтр по цели">
                <span className="tstudio-period-filter-label">Цель</span>
                {[ALL_FILTER, ...goalValues].map((value) => (
                  <button
                    key={`goal-${value}`}
                    type="button"
                    className="tstudio-period-filter-btn"
                    aria-pressed={activeGoal === value}
                    onClick={() => setGoalFilter(value)}
                  >
                    {value === ALL_FILTER ? ALL_FILTER : localizedLabel(GOAL_LABELS_RU, value)}
                  </button>
                ))}
              </div>

              <div className="tstudio-period-filter-group" role="group" aria-label="Фильтр по уровню">
                <span className="tstudio-period-filter-label">Уровень</span>
                {[ALL_FILTER, ...levelValues].map((value) => (
                  <button
                    key={`level-${value}`}
                    type="button"
                    className="tstudio-period-filter-btn"
                    aria-pressed={activeLevel === value}
                    onClick={() => setLevelFilter(value)}
                  >
                    {value === ALL_FILTER ? ALL_FILTER : localizedLabel(LEVEL_LABELS_RU, value)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="Ничего не найдено"
              hint="Измените поисковый запрос или сбросьте фильтры целей и уровней."
            />
          ) : (
            <LedgerTable
              ariaLabel="Библиотека программ"
              className="tstudio-period-library-ledger"
              columns={columns}
              rows={filtered}
              rowKey={(p) => p.id}
              activeKey={selectedId ?? undefined}
              empty="Ничего не найдено"
            />
          )}
        </>
      )}
    </StudioWorkbench>
  );
};

/* ── Соблюдение плана ──────────────────────────────────────────────────── */

export interface ComplianceWeek {
  week: number;
  planned: number;
  done: number;
  adherencePct: number;
  /** Неделя уже завершилась (по умолчанию true — старые вызовы без флага). */
  finished?: boolean;
  /** Текущая идущая неделя: не считается «провальной» для делода. */
  inProgress?: boolean;
}

const COMPLIANCE_COLUMNS: LedgerColumn<ComplianceWeek>[] = [
  { key: 'week', label: 'Неделя', render: (row) => fmtNum(row.week, 0) },
  { key: 'planned', label: 'План', align: 'right', render: (row) => fmtNum(row.planned, 0) },
  { key: 'done', label: 'Сделано', align: 'right', render: (row) => fmtNum(row.done, 0) },
  {
    key: 'adherence',
    label: 'Выполнение',
    align: 'right',
    render: (row) => {
      const pct = typeof row.adherencePct === 'number' && Number.isFinite(row.adherencePct) ? row.adherencePct : null;
      return (
        <span className="tstudio-period-compliance-cell">
          <span className="tstudio-period-compliance-pct">{pct != null ? `${fmtNum(pct, 1)}%` : DASH}</span>
          {row.inProgress ? (
            <StatusTag tone="neutral">идёт</StatusTag>
          ) : pct != null && pct < LOW_ADHERENCE_PCT ? (
            <StatusTag tone="warn">ниже 70%</StatusTag>
          ) : null}
        </span>
      );
    },
  },
];

export const ComplianceCard: React.FC<{ weeks: ComplianceWeek[]; onSuggestDeload?: () => void }> = ({
  weeks,
  onSuggestDeload,
}) => {
  const list = Array.isArray(weeks) ? weeks : [];

  if (list.length === 0) {
    return (
      <StudioWorkbench className="tstudio-period-compliance">
        <StageTitle title="Соблюдение плана" hint="План против факта по неделям: выполнение и подсказка о делоде." />
        <EmptyState
          title="Нет данных о выполнении"
          hint="Отметьте выполненные подходы в дневнике — таблица недель появится здесь."
        />
      </StudioWorkbench>
    );
  }

  // Завершённая неделя: старые вызовы без флага finished считаются завершёнными,
  // идущая (inProgress) — нет. Один предикат для среднего адхеренса и lowWeeks.
  const isFinishedWeek = (week: ComplianceWeek): boolean => week.finished !== false && !week.inProgress;
  const finishedWeeks = list.filter(isFinishedWeek);
  const finitePcts = finishedWeeks
    .map((week) => week.adherencePct)
    .filter((pct): pct is number => typeof pct === 'number' && Number.isFinite(pct));
  const avgPct = finitePcts.length > 0 ? finitePcts.reduce((sum, pct) => sum + pct, 0) / finitePcts.length : null;
  // Низкими считаем только завершённые недели: идущая неделя (finished:false /
  // inProgress) честно показывается в таблице, но не повод для делода и не тянет
  // вниз средний адхеренс («идущая неделя — не провал»).
  const lowWeeks = finishedWeeks.filter(
    (week) =>
      typeof week.adherencePct === 'number' &&
      Number.isFinite(week.adherencePct) &&
      week.adherencePct < LOW_ADHERENCE_PCT,
  );
  const avgHint =
    avgPct != null
      ? 'Среднее выполнение по завершённым неделям'
      : finishedWeeks.length === 0
        ? 'Нет завершённых недель — идущая неделя не усредняется'
        : 'Нет данных о выполнении по завершённым неделям';

  const metrics: MetricItem[] = [
    {
      label: 'Средний адхеренс',
      value: avgPct != null ? `${fmtNum(avgPct, 1)}%` : DASH,
      hint: avgHint,
      tone: avgPct == null ? 'neutral' : avgPct < LOW_ADHERENCE_PCT ? 'warn' : 'ok',
    },
    { label: 'Недель', value: fmtNum(list.length, 0) },
  ];

  return (
    <StudioWorkbench className="tstudio-period-compliance">
      <StageTitle title="Соблюдение плана" hint="План против факта по неделям: выполнение и подсказка о делоде." />

      <MetricRow items={metrics} ariaLabel="Сводка выполнения плана" />

      <LedgerTable
        ariaLabel="Выполнение по неделям"
        className="tstudio-period-compliance-table"
        columns={COMPLIANCE_COLUMNS}
        rows={list}
        rowKey={(row) => `week-${row.week}`}
        empty="Нет данных о выполнении"
      />

      {lowWeeks.length > 0 ? (
        <>
          <Note tone="warn">
            Недели с выполнением ниже 70%:{' '}
            {lowWeeks.map((week) => `№${week.week} — ${fmtNum(week.adherencePct, 0)}%`).join(', ')}. Возможен делод:
            снизьте объём или нагрузку, чтобы вернуться в график.
          </Note>
          {onSuggestDeload ? (
            <ActionRow>
              <button type="button" className="tstudio-btn" onClick={onSuggestDeload}>
                Предложить делод
              </button>
            </ActionRow>
          ) : null}
        </>
      ) : null}
    </StudioWorkbench>
  );
};

/* ── Ротации и гибкое расписание (L-Pd3) ───────────────────────────────── */

export type RotationModeLike = 'weekdays' | 'rotation';

export interface RotationLogEntryLike {
  date: string;
  dayIndex: number;
  status?: 'done' | 'missed' | 'moved';
  movedFrom?: string;
  movedTo?: string;
}

export interface RotationMovedLike {
  id?: string;
  date: string;
  dayIndex: number;
  movedFrom: string;
}

export interface RotationScheduleLike {
  version?: number;
  mode: RotationModeLike;
  weekdays?: number[];
  activeDayIndex?: number;
  log?: RotationLogEntryLike[];
  moved?: RotationMovedLike[];
}

export interface RotationHistoryItemLike {
  kind: 'move' | 'skip';
  date: string;
  fromDate?: string;
  dayIndex: number;
}

const WEEKDAY_SHORT_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

function isIsoDayText(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Реальная календарная дата (отсекает 2026-02-31, проходящее по regex). */
function isRealIsoDay(value: string): boolean {
  if (!isIsoDayText(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
}

export const RotationScheduleCard: React.FC<{
  programDays: string[];
  schedule: RotationScheduleLike;
  today: string;
  nextDate: string | null;
  nextDayIndex: number;
  completedInCycle?: number;
  history?: RotationHistoryItemLike[];
  onModeChange: (mode: RotationModeLike) => void;
  onWeekdayChange: (dayIndex: number, weekday: number) => void;
  /** false — перенос отклонён (тогда успех не объявляется); void/true — принят. */
  onMove: (newDateIso: string) => boolean | void;
  onSkip?: () => void;
  saveFailed?: boolean;
}> = ({
  programDays,
  schedule,
  today,
  nextDate,
  nextDayIndex,
  completedInCycle,
  history,
  onModeChange,
  onWeekdayChange,
  onMove,
  onSkip,
  saveFailed,
}) => {
  const moveInputId = useId();
  const [moveDate, setMoveDate] = useState('');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);

  const days = Array.isArray(programDays) ? programDays.filter((name) => typeof name === 'string') : [];
  const mode: RotationModeLike = schedule?.mode === 'rotation' ? 'rotation' : 'weekdays';
  const weekdays = Array.isArray(schedule?.weekdays) ? schedule.weekdays : [];
  const historyItems = Array.isArray(history) ? history.slice(0, 3) : [];
  const safeNextIndex = days.length > 0 ? Math.min(Math.max(0, Math.trunc(nextDayIndex) || 0), days.length - 1) : 0;
  const nextName = days[safeNextIndex] || '';
  const completed = typeof completedInCycle === 'number' && Number.isFinite(completedInCycle) ? completedInCycle : null;

  const submitMove = () => {
    const value = moveDate.trim();
    if (!isRealIsoDay(value)) {
      setNotice({ tone: 'warn', text: 'Укажите корректную дату переноса.' });
      return;
    }
    if (today && isRealIsoDay(today) && value < today) {
      setNotice({ tone: 'warn', text: `Дата переноса — не раньше ${today}.` });
      return;
    }
    if (nextDate && value === nextDate) {
      setNotice({ tone: 'warn', text: 'Сессия уже стоит на эту дату.' });
      return;
    }
    const accepted = onMove(value);
    if (accepted === false) {
      setNotice({ tone: 'warn', text: 'Не удалось перенести сессию: проверьте дату.' });
      return;
    }
    setNotice({ tone: 'ok', text: `Сессия перенесена на ${value}` });
    setMoveDate('');
  };

  return (
    <StudioWorkbench className="tstudio-period-rotation">
      <StageTitle
        title="Ротации и гибкое расписание"
        hint="Дни недели или ротация A/B/C; перенос сессии сохраняет историю."
      />

      {days.length === 0 ? (
        <EmptyState
          title="Выберите программу…"
          hint="Опубликуйте или выберите программу в планировщике — тогда появятся дни для расписания."
        />
      ) : (
        <>
          <div className="tstudio-period-rotation-modes" role="group" aria-label="Режим расписания">
            <button
              type="button"
              className="tstudio-period-toggle"
              aria-pressed={mode === 'weekdays'}
              onClick={() => onModeChange('weekdays')}
            >
              Дни недели
            </button>
            <button
              type="button"
              className="tstudio-period-toggle"
              aria-pressed={mode === 'rotation'}
              onClick={() => onModeChange('rotation')}
            >
              Ротация A/B/C
            </button>
          </div>

          <p className="tstudio-period-rotation-next">
            Следующая: <b>{nextName || DASH}</b> — {nextDate || DASH}
          </p>
          {completed != null ? (
            <p className="tstudio-period-rotation-meta">В текущем цикле: {fmtNum(completed, 0)} — ориентир.</p>
          ) : null}

          {mode === 'weekdays' ? (
            <div className="tstudio-period-weekdays" role="group" aria-label="Дни недели программы">
              {days.slice(0, WEEKDAY_SHORT_RU.length).map((name, dayIndex) => {
                const selected = weekdays[dayIndex];
                return (
                  <div
                    className="tstudio-period-weekday-row"
                    key={`wd-${dayIndex}`}
                    role="group"
                    aria-label={`День ${dayIndex + 1}: ${name || DASH} — день недели`}
                  >
                    <span className="tstudio-period-weekday-name">{name || `День ${dayIndex + 1}`}</span>
                    <div className="tstudio-period-weekday-btns">
                      {WEEKDAY_SHORT_RU.map((label, weekday) => (
                        <button
                          key={`wd-${dayIndex}-${weekday}`}
                          type="button"
                          className="tstudio-period-weekday-btn"
                          aria-pressed={selected === weekday}
                          onClick={() => onWeekdayChange(dayIndex, weekday)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="tstudio-period-rotation-meta">
              Ротация идёт по кругу: после последнего дня — снова первый; пропуск не задерживает очередь.
            </p>
          )}

          <div className="tstudio-period-rotation-move">
            <Field
              label="Перенести на…"
              htmlFor={moveInputId}
              hint="Дата следующей сессии; исходная запись останется в истории."
            >
              <input
                id={moveInputId}
                type="date"
                className="tstudio-input"
                min={today || undefined}
                value={moveDate}
                onChange={(e) => setMoveDate(e.target.value)}
              />
            </Field>
            <ActionRow>
              <button type="button" className="tstudio-btn" disabled={!moveDate} onClick={submitMove}>
                Перенести
              </button>
              {onSkip ? (
                <button
                  type="button"
                  className="tstudio-btn"
                  onClick={() => {
                    onSkip();
                    setNotice({ tone: 'ok', text: 'Сессия пропущена — ротация продолжится со следующей.' });
                  }}
                >
                  Пропустить
                </button>
              ) : null}
            </ActionRow>
            {notice ? (
              <p className="tstudio-period-rotation-notice" role="status" data-tone={notice.tone}>
                {notice.text}
              </p>
            ) : null}
          </div>

          {historyItems.length > 0 ? (
            <div className="tstudio-period-rotation-history-wrap">
              <span className="tstudio-period-history-label">Последние переносы и пропуски</span>
              <ul className="tstudio-period-rotation-history" aria-label="Последние переносы и пропуски">
                {historyItems.map((item, index) => {
                  const label = days[item.dayIndex] || `День ${item.dayIndex + 1}`;
                  const text =
                    item.kind === 'move'
                      ? `Перенос: ${label} · ${item.fromDate || DASH} → ${item.date}`
                      : `Пропуск: ${label} · ${item.date}`;
                  return <li key={`hist-${item.kind}-${item.date}-${item.dayIndex}-${index}`}>{text}</li>;
                })}
              </ul>
            </div>
          ) : null}

          <p className="tstudio-period-rotation-note">Расписание хранится локально на этом устройстве.</p>
        </>
      )}

      {saveFailed ? (
        <Note tone="warn">
          Не удалось сохранить расписание локально — проверьте доступность хранилища. Текущие настройки показаны до
          перезагрузки.
        </Note>
      ) : null}
    </StudioWorkbench>
  );
};
