/**
 * StrengthTechniqueCard.tsx — карточка техники упражнения ТА/стронга (паритет с BB-Auto).
 * Пошаговая техника, cue, ошибки, альтернативы, инвентарь и источник — из методических
 * записей репозитория (SS_TECHNIQUE / exercise-why / cue-library), без выдуманных PMID.
 * Только kit-контролы (чипы/SectionCard), без нативных селектов/чекбоксов, тапы ≥44px.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  formatExerciseInstruction,
  getExerciseInstructions,
  isKnownInstructionId,
  listInstructionIds,
  searchInstructionIds,
  type SSExerciseInstruction,
} from '../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import { evidenceTagText } from '../../../engines/strength-sport/strength-sport-evidence';
import { SectionCard, Badge, InfoBanner, TEXT_3, CHIP, CHIP_ACTIVE, BTN_SMALL, INPUT } from './StrengthUI';
import { copyText } from './clipboard';

export interface StrengthTechniqueCardProps {
  plan?: StrengthSportPlan | null;
  exerciseId?: string;
  exerciseName?: string;
}

interface PlanExerciseItem {
  id: string;
  name: string;
}

const MAX_PLAN_EXERCISES = 24;
const TOTAL_INSTRUCTION_COUNT = listInstructionIds().length;
const SEARCH_MIN_CHARS = 2;
const PROFILE_FIELDS: Array<{
  field: 'stretch' | 'peak' | 'mmc' | 'tempo' | 'order' | 'progression';
  hook: string;
  label: string;
}> = [
  { field: 'stretch', hook: 'technique-stretch', label: 'Растяжка/подготовка' },
  { field: 'peak', hook: 'technique-peak', label: 'Пик движения' },
  { field: 'mmc', hook: 'technique-mmc', label: 'Фокус (MMC)' },
  { field: 'tempo', hook: 'technique-tempo', label: 'Темп' },
  { field: 'order', hook: 'technique-order', label: 'Порядок' },
  { field: 'progression', hook: 'technique-progression', label: 'Прогрессия' },
];
const LABEL_STYLE: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
  color: '#fff',
};

function collectPlanExercises(plan?: StrengthSportPlan | null): PlanExerciseItem[] {
  const out: PlanExerciseItem[] = [];
  const seen = new Set<string>();
  for (const wk of plan?.weeksData || []) {
    for (const sess of wk?.sessions || []) {
      for (const ex of sess?.exercises || []) {
        const id = String(ex?.id ?? '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const fallbackName = getExerciseInstructions(id)?.name || id;
        out.push({ id, name: String(ex?.name ?? '').trim() || fallbackName });
      }
    }
  }
  return out.slice(0, MAX_PLAN_EXERCISES);
}

function resolveFixedInstruction(exerciseId?: string, exerciseName?: string): SSExerciseInstruction | null {
  const exId = typeof exerciseId === 'string' ? exerciseId.trim() : '';
  const exName = typeof exerciseName === 'string' ? exerciseName.trim() : '';
  if (!exId && !exName) return null;
  let instr = getExerciseInstructions(exId || exName);
  if (!instr) return null;
  if (exId && exName && !isKnownInstructionId(exId) && instr.source === 'generic') {
    const byName = getExerciseInstructions(exName);
    if (byName && byName.source !== 'generic') return byName;
    instr = { ...instr, name: exName };
  }
  return instr;
}

function resolvePlanInstruction(item: PlanExerciseItem): SSExerciseInstruction | null {
  const instr = getExerciseInstructions(item.id);
  if (!instr) return null;
  if (instr.source === 'generic' && item.name && item.name !== item.id) {
    return { ...instr, name: item.name };
  }
  return instr;
}

export const StrengthTechniqueCard: React.FC<StrengthTechniqueCardProps> = ({ plan, exerciseId, exerciseName }) => {
  const fixed = resolveFixedInstruction(exerciseId, exerciseName);
  const items = React.useMemo(() => collectPlanExercises(plan), [plan]);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState<'ok' | 'fail' | null>(null);

  const trimmedQuery = query.trim();
  const searchResults = React.useMemo(() => {
    if (trimmedQuery.length < SEARCH_MIN_CHARS) return [];
    return searchInstructionIds(trimmedQuery, { limit: 50 }).map((id) => ({
      id,
      name: getExerciseInstructions(id)?.name || id,
    }));
  }, [trimmedQuery]);

  const searchStatusText =
    trimmedQuery.length === 0
      ? `Поиск по ${TOTAL_INSTRUCTION_COUNT} упражнениям`
      : trimmedQuery.length < SEARCH_MIN_CHARS
        ? 'Введите ещё символ — минимум 2 символа'
        : searchResults.length === 0
          ? 'Ничего не найдено — попробуйте другое название'
          : `Найдено ${searchResults.length} из ${TOTAL_INSTRUCTION_COUNT}`;

  const selectedPlanItem = selectedId ? items.find((it) => it.id === selectedId) || null : null;
  const selectedInstruction = selectedId
    ? selectedPlanItem
      ? resolvePlanInstruction(selectedPlanItem)
      : getExerciseInstructions(selectedId)
    : null;
  const activeItem = selectedPlanItem || items[0] || null;
  // Явно выбранный из поиска id (даже вне плана) имеет приоритет над чипами плана.
  const instr =
    selectedInstruction ||
    fixed ||
    (activeItem ? resolvePlanInstruction(activeItem) : getExerciseInstructions('snatch'));
  const activeExerciseId = instr?.exerciseId || activeItem?.id || '';
  const profileRows = instr
    ? PROFILE_FIELDS.map((f) => ({ hook: f.hook, label: f.label, value: String(instr[f.field] || '').trim() })).filter(
        (row) => row.value.length > 0,
      )
    : [];

  React.useEffect(() => {
    setCopyStatus(null);
  }, [instr?.exerciseId]);

  const handleCopy = async () => {
    if (!instr) return;
    const ok = await copyText(formatExerciseInstruction(instr));
    setCopyStatus(ok ? 'ok' : 'fail');
  };

  const summary = instr?.name || 'Выберите упражнение плана';

  return (
    <div data-ss="technique-card">
      <SectionCard
        icon="📐"
        title="Техника упражнения"
        subtitle="пошагово · cue · ошибки · альтернативы"
        collapsible
        lazyBody
        defaultOpen={false}
        summary={summary}
      >
        <div data-ss="technique-search-wrap" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <input
            type="search"
            data-ss="technique-search"
            aria-label="Поиск упражнения из 99"
            placeholder="Поиск среди 99 упражнений…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ ...INPUT, minHeight: 44, fontSize: 15 }}
          />
          <div
            data-ss="technique-search-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {searchStatusText}
          </div>
          {trimmedQuery.length >= SEARCH_MIN_CHARS && (
            <div
              data-ss="technique-search-results"
              aria-label="Результаты поиска упражнений"
              style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
            >
              {searchResults.length > 0 && (
                <div
                  data-ss="technique-all-results"
                  role="group"
                  aria-label="Найденные упражнения"
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                >
                  {searchResults.map((r) => {
                    const active = activeExerciseId === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        data-ss="technique-result"
                        data-ss-ex-id={r.id}
                        aria-pressed={active}
                        onClick={() => setSelectedId(r.id)}
                        style={active ? CHIP_ACTIVE : CHIP}
                      >
                        {r.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
        {!fixed && items.length > 0 && (
          <div
            data-ss="technique-picker"
            role="group"
            aria-label="Выбор упражнения плана"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {items.map((it) => {
              const active = activeExerciseId === it.id;
              return (
                <button
                  key={it.id}
                  type="button"
                  data-ss-ex-id={it.id}
                  aria-pressed={active}
                  onClick={() => setSelectedId(it.id)}
                  style={active ? CHIP_ACTIVE : CHIP}
                >
                  {it.name}
                </button>
              );
            })}
          </div>
        )}
        {!fixed && items.length === 0 && (
          <div style={{ fontSize: 11, color: TEXT_3 }}>В плане нет упражнений — показан общий ориентир по рывку.</div>
        )}
        {instr && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <div data-ss="technique-name" style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>
                {instr.name}
              </div>
              <Badge>{instr.pattern}</Badge>
            </div>
            {instr.source === 'generic' && <InfoBanner tone="warn">{instr.sourceNote}</InfoBanner>}

            <div data-ss="technique-steps" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={LABEL_STYLE}>Техника</div>
              <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {instr.steps.map((step, i) => (
                  <li key={i} style={{ fontSize: 13, color: '#fff', lineHeight: 1.45 }}>
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            <div data-ss="technique-cues" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={LABEL_STYLE}>Cue</div>
              {instr.cues.map((cue, i) => (
                <div key={i} style={{ fontSize: 13, color: '#fff', lineHeight: 1.45 }}>
                  → {cue}
                </div>
              ))}
            </div>

            <div data-ss="technique-mistakes" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={LABEL_STYLE}>Ошибки</div>
              {instr.mistakes.map((mistake, i) => (
                <div key={i} style={{ fontSize: 13, color: '#fff', lineHeight: 1.45 }}>
                  ⚠ {mistake}
                </div>
              ))}
            </div>

            {profileRows.length > 0 && (
              <div data-ss="technique-profile" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {profileRows.map((row) => (
                  <div key={row.hook} data-ss={row.hook} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={LABEL_STYLE}>{row.label}</div>
                    <div style={{ fontSize: 13, color: '#fff', lineHeight: 1.45 }}>{row.value}</div>
                  </div>
                ))}
              </div>
            )}

            {instr.alternatives.length > 0 && (
              <div data-ss="technique-alts" style={{ fontSize: 12, color: '#fff', lineHeight: 1.45 }}>
                Альтернативы: {instr.alternatives.join(', ')}
              </div>
            )}
            {instr.equipment.length > 0 && (
              <div data-ss="technique-equipment" style={{ fontSize: 12, color: '#fff', lineHeight: 1.45 }}>
                Инвентарь: {instr.equipment.join('; ')}
              </div>
            )}
            {instr.safety && instr.safety.length > 0 && (
              <div data-ss="technique-safety" style={{ fontSize: 12, color: '#fff', lineHeight: 1.45 }}>
                {instr.safety.join(' ')}
              </div>
            )}

            <div data-ss="technique-source" style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.45 }}>
              Источник: {instr.sourceNote} · {evidenceTagText(instr.evidence)}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => void handleCopy()}
                style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)', color: '#fff' }}
              >
                {copyStatus === 'ok' ? 'Скопировано' : 'Копировать технику'}
              </button>
              {copyStatus && (
                <span
                  data-copy-status={copyStatus}
                  role="status"
                  aria-live="polite"
                  style={{ fontSize: 11, color: copyStatus === 'ok' ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
                >
                  {copyStatus === 'ok' ? 'Скопировано' : 'Не удалось скопировать'}
                </span>
              )}
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
