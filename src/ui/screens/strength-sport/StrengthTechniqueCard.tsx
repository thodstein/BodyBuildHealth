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
  type SSInstructionOptions,
} from '../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import { evidenceTagText } from '../../../engines/strength-sport/strength-sport-evidence';
import { SectionCard, Badge, InfoBanner, TEXT_3, CHIP, CHIP_ACTIVE, BTN_SMALL, INPUT } from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';

export interface StrengthTechniqueCardProps {
  plan?: StrengthSportPlan | null;
  exerciseId?: string;
  exerciseName?: string;
}

interface PlanExerciseItem {
  /** Полный ключ вхождения в плане: week|day|exIdx|occurrence|id (дубли id не смешиваются). */
  key: string;
  id: string;
  name: string;
  /** Подпись чипа: имя; при нескольких вариантах одного id в плане — «Имя (2)», «Имя (3)»… */
  label: string;
  restSeconds?: number;
  tempo?: string;
}

const MAX_PLAN_EXERCISES = 24;
const TOTAL_INSTRUCTION_COUNT = listInstructionIds().length;
const SEARCH_MIN_CHARS = 2;
const PROFILE_FIELDS: Array<{
  field: 'stretch' | 'peak' | 'mmc' | 'tempo' | 'order' | 'progression';
  hook: string;
  label: string;
  labelEn: string;
}> = [
  { field: 'stretch', hook: 'technique-stretch', label: 'Растяжка/подготовка', labelEn: 'Stretch/prep' },
  { field: 'peak', hook: 'technique-peak', label: 'Пик движения', labelEn: 'Peak contraction' },
  { field: 'mmc', hook: 'technique-mmc', label: 'Фокус (MMC)', labelEn: 'Focus (MMC)' },
  { field: 'tempo', hook: 'technique-tempo', label: 'Темп', labelEn: 'Tempo' },
  { field: 'order', hook: 'technique-order', label: 'Порядок', labelEn: 'Order' },
  { field: 'progression', hook: 'technique-progression', label: 'Прогрессия', labelEn: 'Progression' },
];
const LABEL_STYLE: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
  color: 'var(--text, #f8fafc)',
};
const JOINT_KEYS = ['knee', 'hip', 'spine', 'shoulder', 'elbow', 'ankle'] as const;
type JointKey = (typeof JOINT_KEYS)[number];
const JOINT_LABELS: Record<string, string> = {
  knee: 'колено',
  hip: 'бедро',
  spine: 'спина',
  shoulder: 'плечо',
  elbow: 'локоть',
  ankle: 'голеностоп',
  wrist: 'запястье',
};
const JOINT_LABELS_EN: Record<string, string> = {
  knee: 'knee',
  hip: 'hip',
  spine: 'spine',
  shoulder: 'shoulder',
  elbow: 'elbow',
  ankle: 'ankle',
  wrist: 'wrist',
};
const CATEGORY_RU: Record<string, string> = {
  powerlifting: 'пауэрлифтинг',
  bodybuilding: 'бодибилдинг',
  weightlifting: 'тяжёлая атлетика',
  strongman: 'силовой экстрим',
  accessory: 'вспомогательное',
  rehab: 'реабилитация',
  cardio: 'кардио',
  conditioning: 'кондиционирование',
};
const CATEGORY_EN: Record<string, string> = {
  powerlifting: 'powerlifting',
  bodybuilding: 'bodybuilding',
  weightlifting: 'weightlifting',
  strongman: 'strongman',
  accessory: 'accessory',
  rehab: 'rehab',
  cardio: 'cardio',
  conditioning: 'conditioning',
};
const RISK_RU: Record<string, string> = { low: 'низкий', medium: 'средний', high: 'высокий' };
const RISK_EN: Record<string, string> = { low: 'low', medium: 'moderate', high: 'high' };
const MUSCLE_GROUP_RU: Record<string, string> = {
  chest: 'грудь',
  back: 'спина',
  legs: 'ноги',
  shoulders: 'плечи',
  arms: 'руки',
  core: 'кор',
};
const MUSCLE_GROUP_EN: Record<string, string> = {
  chest: 'chest',
  back: 'back',
  legs: 'legs',
  shoulders: 'shoulders',
  arms: 'arms',
  core: 'core',
};

function collectPlanExercises(plan?: StrengthSportPlan | null): PlanExerciseItem[] {
  const out: PlanExerciseItem[] = [];
  // Схлопываем только полностью одинаковые по отображаемым plan-полям вхождения
  // (например, повтор упражнения по неделям с тем же темпом/отдыхом). Разные
  // tempo/rest/name у одного id остаются отдельными пунктами со своим ключом.
  const seenVariant = new Set<string>();
  const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  for (let wi = 0; wi < weeks.length; wi++) {
    const wk: any = weeks[wi];
    if (!wk || typeof wk !== 'object') continue;
    const weekNo = Number.isFinite(Number(wk.week)) ? Number(wk.week) : wi + 1;
    const sessions = Array.isArray(wk.sessions) ? wk.sessions : [];
    for (let di = 0; di < sessions.length; di++) {
      const sess: any = sessions[di];
      if (!sess || typeof sess !== 'object') continue;
      const dayNo = Number.isFinite(Number(sess.day)) ? Number(sess.day) : di + 1;
      const occById = new Map<string, number>();
      const exs = Array.isArray(sess.exercises) ? sess.exercises : [];
      for (let exIdx = 0; exIdx < exs.length; exIdx++) {
        const ex: any = exs[exIdx];
        const id = String(ex?.id ?? '').trim();
        if (!id) continue;
        const occurrence = occById.get(id) ?? 0;
        occById.set(id, occurrence + 1);
        const fallbackName = getExerciseInstructions(id)?.name || id;
        const rest =
          typeof ex?.restSeconds === 'number' && Number.isFinite(ex.restSeconds) && ex.restSeconds > 0
            ? ex.restSeconds
            : undefined;
        const exTempo = typeof ex?.tempo === 'string' ? ex.tempo.trim() : '';
        const setTempo = exTempo
          ? ''
          : (ex?.workSets || [])
              .map((ws: any) => (typeof ws?.tempo === 'string' ? ws.tempo.trim() : ''))
              .find((t: string) => t.length > 0) || '';
        const tempo = exTempo || setTempo;
        const name = String(ex?.name ?? '').trim() || fallbackName;
        const variantKey = [id, name, rest ?? '', tempo].join('|');
        if (seenVariant.has(variantKey)) continue;
        seenVariant.add(variantKey);
        out.push({
          key: `${weekNo}|${dayNo}|${exIdx}|${occurrence}|${id}`,
          id,
          name,
          label: name,
          ...(rest !== undefined ? { restSeconds: rest } : {}),
          ...(tempo ? { tempo } : {}),
        });
      }
    }
  }
  const limited = out.slice(0, MAX_PLAN_EXERCISES);
  const totals = new Map<string, number>();
  for (const it of limited) totals.set(it.id, (totals.get(it.id) || 0) + 1);
  const consumed = new Map<string, number>();
  return limited.map((it) => {
    const total = totals.get(it.id) || 1;
    if (total <= 1) return it;
    const n = (consumed.get(it.id) || 0) + 1;
    consumed.set(it.id, n);
    return n > 1 ? { ...it, label: `${it.name} (${n})` } : it;
  });
}

function resolveFixedInstruction(
  exerciseId?: string,
  exerciseName?: string,
  opts?: SSInstructionOptions,
): SSExerciseInstruction | null {
  const exId = typeof exerciseId === 'string' ? exerciseId.trim() : '';
  const exName = typeof exerciseName === 'string' ? exerciseName.trim() : '';
  if (!exId && !exName) return null;
  let instr = getExerciseInstructions(exId || exName, opts);
  if (!instr) return null;
  if (exId && exName && !isKnownInstructionId(exId) && instr.source === 'generic') {
    const byName = getExerciseInstructions(exName, opts);
    if (byName && byName.source !== 'generic') return byName;
    instr = { ...instr, name: exName };
  }
  return instr;
}

function resolvePlanInstruction(item: PlanExerciseItem): SSExerciseInstruction | null {
  const opts: SSInstructionOptions = {};
  if (item.restSeconds !== undefined) opts.restSeconds = item.restSeconds;
  if (item.tempo) opts.tempo = item.tempo;
  const instr = getExerciseInstructions(item.id, opts.restSeconds !== undefined || opts.tempo ? opts : undefined);
  if (!instr) return null;
  if (instr.source === 'generic' && item.name && item.name !== item.id) {
    return { ...instr, name: item.name };
  }
  return instr;
}

export const StrengthTechniqueCard: React.FC<StrengthTechniqueCardProps> = ({ plan, exerciseId, exerciseName }) => {
  const { L } = useSsT();
  const fixed = resolveFixedInstruction(exerciseId, exerciseName);
  const items = React.useMemo(() => collectPlanExercises(plan), [plan]);
  // План-элемент выбирается по полному ключу вхождения (week/day/exIdx/occurrence/id),
  // а результат поиска — по id: дубли одного exerciseId не смешивают planTempo/отдых.
  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);
  const [selectedSearchId, setSelectedSearchId] = React.useState<string | null>(null);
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
      ? L(`Поиск по ${TOTAL_INSTRUCTION_COUNT} упражнениям`, `Search across ${TOTAL_INSTRUCTION_COUNT} exercises`)
      : trimmedQuery.length < SEARCH_MIN_CHARS
        ? L('Введите ещё символ — минимум 2 символа', 'Type one more character — minimum 2 characters')
        : searchResults.length === 0
          ? L('Ничего не найдено — попробуйте другое название', 'Nothing found — try another name')
          : L(
              `Найдено ${searchResults.length} из ${TOTAL_INSTRUCTION_COUNT}`,
              `Found ${searchResults.length} of ${TOTAL_INSTRUCTION_COUNT}`,
            );

  const selectedPlanItem = selectedKey ? items.find((it) => it.key === selectedKey) || null : null;
  const selectedSearchInstruction = selectedSearchId ? getExerciseInstructions(selectedSearchId) : null;
  const selectedInstruction = selectedPlanItem ? resolvePlanInstruction(selectedPlanItem) : selectedSearchInstruction;
  const activeItem = selectedPlanItem || items[0] || null;
  // Активный чип плана: выбранный ключ, а без явного выбора — первый пункт;
  // выбранный из поиска id (даже вне плана) имеет приоритет над чипами плана.
  const activeKey = selectedPlanItem ? selectedPlanItem.key : selectedSearchId ? null : items[0]?.key || null;
  const instr =
    selectedInstruction ||
    fixed ||
    (activeItem ? resolvePlanInstruction(activeItem) : getExerciseInstructions('snatch'));
  const activeExerciseId = instr?.exerciseId || activeItem?.id || '';
  // Профильный guidance и темп плана — разные поля; не дублируем значение, если они совпали.
  const profileTempo = String(instr?.tempo || '').trim();
  const planTempo = String(instr?.planTempo || '').trim();
  const showPlanTempo = planTempo.length > 0 && planTempo !== profileTempo;
  const profileRows = instr
    ? PROFILE_FIELDS.map((f) => ({
        hook: f.hook,
        label: L(f.label, f.labelEn),
        value: String(instr[f.field] || '').trim(),
      })).filter((row) => row.value.length > 0)
    : [];
  const biomech = instr?.biomech || null;
  const targetMuscle = instr?.targetMuscle || null;
  const restSeconds =
    typeof instr?.restSeconds === 'number' && Number.isFinite(instr.restSeconds) && instr.restSeconds > 0
      ? instr.restSeconds
      : null;
  const jointStressValue = (key: JointKey): number | undefined => {
    const value = biomech?.jointStress?.[key];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
  };
  const jointStressPairs = biomech
    ? JOINT_KEYS.map((key) => ({ key, value: jointStressValue(key) })).filter(
        (pair): pair is { key: JointKey; value: number } => pair.value !== undefined,
      )
    : [];
  const romPairs = biomech?.romRequirements
    ? Object.entries(biomech.romRequirements).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]),
      )
    : [];
  const biomechRows: Array<{ label: string; value: string }> = [];
  if (biomech) {
    if (biomech.category) {
      biomechRows.push({
        label: L('Категория', 'Category'),
        value: L(CATEGORY_RU[biomech.category] || biomech.category, CATEGORY_EN[biomech.category] || biomech.category),
      });
    }
    if (typeof biomech.difficulty === 'number' && Number.isFinite(biomech.difficulty)) {
      biomechRows.push({ label: L('Сложность', 'Difficulty'), value: `${biomech.difficulty}/5` });
    }
    if (typeof biomech.cnsDemand === 'number' && Number.isFinite(biomech.cnsDemand)) {
      biomechRows.push({ label: 'CNS', value: `${biomech.cnsDemand}/5` });
    }
    if (biomech.riskProfile) {
      biomechRows.push({
        label: L('Риск', 'Risk'),
        value: L(
          RISK_RU[biomech.riskProfile] || biomech.riskProfile,
          RISK_EN[biomech.riskProfile] || biomech.riskProfile,
        ),
      });
    }
    if (jointStressPairs.length > 0) {
      biomechRows.push({
        label: L('Нагрузка на суставы', 'Joint stress'),
        value: jointStressPairs
          .map(
            (pair) =>
              `${L(JOINT_LABELS[pair.key] ?? pair.key, JOINT_LABELS_EN[pair.key] ?? pair.key)} ${pair.value}/10`,
          )
          .join(' · '),
      });
    }
    if (biomech.primaryMuscles && biomech.primaryMuscles.length > 0) {
      biomechRows.push({ label: L('Первичные мышцы', 'Primary muscles'), value: biomech.primaryMuscles.join(', ') });
    }
    if (biomech.secondaryMuscles && biomech.secondaryMuscles.length > 0) {
      biomechRows.push({
        label: L('Вторичные мышцы', 'Secondary muscles'),
        value: biomech.secondaryMuscles.join(', '),
      });
    }
    if (biomech.stabilizers && biomech.stabilizers.length > 0) {
      biomechRows.push({ label: L('Стабилизаторы', 'Stabilizers'), value: biomech.stabilizers.join(', ') });
    }
    if (romPairs.length > 0) {
      biomechRows.push({
        label: 'ROM',
        value: romPairs
          .map(([key, value]) => `${L(JOINT_LABELS[key] || key, JOINT_LABELS_EN[key] || key)}: ${value}°`)
          .join(' · '),
      });
    }
  }
  const biomechCues = (biomech?.techniqueCues || []).slice(0, 4);
  const substitutionLabels = (biomech?.substitutions || []).map((sub) =>
    isKnownInstructionId(sub) ? getExerciseInstructions(sub)?.name || sub : sub,
  );
  const targetCues = (targetMuscle?.techniqueCues || []).slice(0, 3);
  const targetMistakes = (targetMuscle?.commonMistakes || []).slice(0, 2);

  React.useEffect(() => {
    setCopyStatus(null);
  }, [instr?.exerciseId, selectedKey, selectedSearchId, planTempo, restSeconds]);

  const handleCopy = async () => {
    if (!instr) return;
    // Одинаковые профильный guidance и темп плана в карточке не дублируются
    // (showPlanTempo) — в копии тоже оставляем только «Темп: …» без повтора значения.
    const copyInstr = planTempo.length > 0 && planTempo === profileTempo ? { ...instr, planTempo: null } : instr;
    const ok = await copyText(formatExerciseInstruction(copyInstr));
    setCopyStatus(ok ? 'ok' : 'fail');
  };

  const summary = instr?.name || L('Выберите упражнение плана', 'Select a plan exercise');

  return (
    <div data-ss="technique-card">
      <SectionCard
        icon="📐"
        title={L('Техника упражнения', 'Exercise technique')}
        subtitle={L('пошагово · cue · ошибки · альтернативы', 'step by step · cue · mistakes · alternatives')}
        collapsible
        lazyBody
        defaultOpen={false}
        summary={summary}
      >
        <div data-ss="technique-search-wrap" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <input
            type="search"
            data-ss="technique-search"
            aria-label={L(
              `Поиск упражнения из ${TOTAL_INSTRUCTION_COUNT}`,
              `Search exercise among ${TOTAL_INSTRUCTION_COUNT}`,
            )}
            placeholder={L(
              `Поиск среди ${TOTAL_INSTRUCTION_COUNT} упражнений…`,
              `Search among ${TOTAL_INSTRUCTION_COUNT} exercises…`,
            )}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ ...INPUT, minHeight: 44, fontSize: 15 }}
          />
          <div
            data-ss="technique-search-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}
          >
            {searchStatusText}
          </div>
          {trimmedQuery.length >= SEARCH_MIN_CHARS && (
            <div
              data-ss="technique-search-results"
              aria-label={L('Результаты поиска упражнений', 'Exercise search results')}
              style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
            >
              {searchResults.length > 0 && (
                <div
                  data-ss="technique-all-results"
                  role="group"
                  aria-label={L('Найденные упражнения', 'Found exercises')}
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
                        onClick={() => {
                          setSelectedSearchId(r.id);
                          setSelectedKey(null);
                        }}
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
            aria-label={L('Выбор упражнения плана', 'Select plan exercise')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {items.map((it) => {
              const active = activeKey === it.key;
              return (
                <button
                  key={it.key}
                  type="button"
                  data-ss-ex-id={it.id}
                  data-ss-ex-key={it.key}
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedKey(it.key);
                    setSelectedSearchId(null);
                  }}
                  style={active ? CHIP_ACTIVE : CHIP}
                >
                  {it.label}
                </button>
              );
            })}
          </div>
        )}
        {!fixed && items.length === 0 && (
          <div style={{ fontSize: 12, color: TEXT_3 }}>
            {L(
              'В плане нет упражнений — показан общий ориентир по рывку.',
              'There are no exercises in the plan — a general snatch guide is shown.',
            )}
          </div>
        )}
        {instr && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <div data-ss="technique-name" style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {instr.name}
              </div>
              <Badge>{instr.pattern}</Badge>
            </div>
            {instr.source === 'generic' && <InfoBanner tone="warn">{instr.sourceNote}</InfoBanner>}

            <div data-ss="technique-steps" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={LABEL_STYLE}>{L('Техника', 'Technique')}</div>
              <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {instr.steps.map((step, i) => (
                  <li key={i} style={{ fontSize: 13, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            <div data-ss="technique-cues" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={LABEL_STYLE}>Cue</div>
              {instr.cues.map((cue, i) => (
                <div key={i} style={{ fontSize: 13, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  → {cue}
                </div>
              ))}
            </div>

            <div data-ss="technique-mistakes" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={LABEL_STYLE}>{L('Ошибки', 'Mistakes')}</div>
              {instr.mistakes.map((mistake, i) => (
                <div key={i} style={{ fontSize: 13, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  ⚠ {mistake}
                </div>
              ))}
            </div>

            {profileRows.length > 0 && (
              <div data-ss="technique-profile" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {profileRows.map((row) => (
                  <div key={row.hook} data-ss={row.hook} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={LABEL_STYLE}>{row.label}</div>
                    <div style={{ fontSize: 13, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>{row.value}</div>
                  </div>
                ))}
              </div>
            )}

            {restSeconds !== null && (
              <div data-ss="technique-rest" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                {L('Отдых:', 'Rest:')} {L(`${restSeconds} с`, `${restSeconds} s`)}
              </div>
            )}

            {showPlanTempo && (
              <div data-ss="technique-plan-tempo" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                {L('Темп плана:', 'Plan tempo:')} {planTempo}
              </div>
            )}

            {biomech && (
              <div data-ss="technique-biomech" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={LABEL_STYLE}>{L('Биомеханика (справочник)', 'Biomechanics (reference)')}</div>
                {biomechRows.map((row) => (
                  <div key={row.label} style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                    <span style={{ color: TEXT_3 }}>{row.label}: </span>
                    {row.value}
                  </div>
                ))}
                {biomechCues.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                    <span style={{ color: TEXT_3 }}>{L('Cue справочника: ', 'Reference cue: ')}</span>
                    {biomechCues.join(' → ')}
                  </div>
                )}
                {substitutionLabels.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                    <span style={{ color: TEXT_3 }}>{L('Замены: ', 'Substitutions: ')}</span>
                    {substitutionLabels.join(', ')}
                  </div>
                )}
                <div data-ss="technique-biomech-note" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
                  {L('справочник приложения, ориентир', 'app reference, guidance')}
                </div>
              </div>
            )}

            {targetMuscle && (
              <div data-ss="technique-target-muscle" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={LABEL_STYLE}>{L('Целевая мышца (справочник)', 'Target muscle (reference)')}</div>
                {(targetMuscle.nameRu || targetMuscle.group) && (
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                    {targetMuscle.nameRu || targetMuscle.group}
                    {targetMuscle.group ? (
                      <span style={{ fontWeight: 400, color: TEXT_3 }}>
                        {' · '}
                        {L(
                          MUSCLE_GROUP_RU[targetMuscle.group] || targetMuscle.group,
                          MUSCLE_GROUP_EN[targetMuscle.group] || targetMuscle.group,
                        )}
                      </span>
                    ) : null}
                  </div>
                )}
                {targetMuscle.mmc && (
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                    <span style={{ color: TEXT_3 }}>MMC: </span>
                    {targetMuscle.mmc}
                  </div>
                )}
                {targetCues.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ fontSize: 12, color: TEXT_3 }}>{L('Cue справочника', 'Reference cue')}</div>
                    {targetCues.map((cue, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                        → {cue}
                      </div>
                    ))}
                  </div>
                )}
                {targetMistakes.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ fontSize: 12, color: TEXT_3 }}>{L('Ошибки справочника', 'Reference mistakes')}</div>
                    {targetMistakes.map((mistake, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                        ⚠ {mistake}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {instr.alternatives.length > 0 && (
              <div data-ss="technique-alts" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                {L('Альтернативы:', 'Alternatives:')} {instr.alternatives.join(', ')}
              </div>
            )}
            {instr.equipment.length > 0 && (
              <div data-ss="technique-equipment" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                {L('Инвентарь:', 'Equipment:')} {instr.equipment.join('; ')}
              </div>
            )}
            {instr.safety && instr.safety.length > 0 && (
              <div data-ss="technique-safety" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                {instr.safety.join(' ')}
              </div>
            )}

            <div data-ss="technique-source" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              {L('Источник:', 'Source:')} {instr.sourceNote} · {evidenceTagText(instr.evidence)}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => void handleCopy()}
                style={{ ...BTN_SMALL, background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)' }}
              >
                {copyStatus === 'ok' ? L('Скопировано', 'Copied') : L('Копировать технику', 'Copy technique')}
              </button>
              {copyStatus && (
                <span
                  data-copy-status={copyStatus}
                  role="status"
                  aria-live="polite"
                  style={{
                    fontSize: 12,
                    color: copyStatus === 'ok' ? 'var(--ss-success)' : 'var(--ss-warn)',
                    lineHeight: 1.45,
                  }}
                >
                  {copyStatus === 'ok' ? L('Скопировано', 'Copied') : L('Не удалось скопировать', 'Copy failed')}
                </span>
              )}
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
