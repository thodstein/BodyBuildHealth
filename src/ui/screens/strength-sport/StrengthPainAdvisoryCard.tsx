/**
 * StrengthPainAdvisoryCard.tsx — карточка «Боль / красные флаги / возврат» (волна 15).
 * Паритет с BB-карточкой возврата: правила нагрузки, красные флаги и ступени возврата
 * берутся из strength-sport-safety-advisory.engine (Silbernagel pain-monitoring и др.).
 * Это скрининг/правило нагрузки, не диагноз и не лечение; пороги не дублируются в UI.
 * Только kit-контролы, без нативных селектов/чекбоксов/hostile; сохранение — SS_PAIN_LOG_KEY.
 */
import React from 'react';
import {
  SS_PAIN_LOG_KEY,
  assessPainSS,
  assessRedFlagsSS,
  buildReturnToPlanSS,
  evaluateReturnCriteriaSS,
  scaleUpGateSS,
  type PainCheckInputSS,
  type PainLocationSS,
  type RedFlagsSS,
  type ReturnCriteriaSSInput,
} from '../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import {
  SectionCard,
  StrengthPopupSelect,
  ChipToggle,
  InfoBanner,
  Field,
  Divider,
  GroupHeading,
  Highlight,
  Badge,
  BTN_SMALL,
  CHIP,
  CHIP_ACTIVE,
  TEXT_3,
} from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

const LOCATION_OPTIONS: { id: PainLocationSS | ''; label: string; labelEn: string }[] = [
  { id: '', label: 'Не выбрано', labelEn: 'Not selected' },
  { id: 'patellar', label: 'Колено', labelEn: 'Knee' },
  { id: 'achilles', label: 'Ахилл', labelEn: 'Achilles' },
  { id: 'elbow', label: 'Локоть', labelEn: 'Elbow' },
  { id: 'shoulder', label: 'Плечо', labelEn: 'Shoulder' },
  { id: 'lower_back', label: 'Поясница', labelEn: 'Lower back' },
  { id: 'other', label: 'Другое', labelEn: 'Other' },
];

type StiffnessSS = 'better' | 'same' | 'worse';

const STIFFNESS_OPTIONS: { id: StiffnessSS; label: string; labelEn: string }[] = [
  { id: 'better', label: 'Лучше', labelEn: 'Better' },
  { id: 'same', label: 'Так же', labelEn: 'Same' },
  { id: 'worse', label: 'Хуже', labelEn: 'Worse' },
];

const EMPTY_FLAGS: RedFlagsSS = { acutePain: false, swelling: false, numbness: false, jointClickPain: false };

interface PainLogState {
  location: PainLocationSS | '';
  during010: number | null;
  nextMorning010: number | null;
  nightPain: boolean;
  sharp: boolean;
  weeksRising: boolean;
  flags: RedFlagsSS;
  morningStiffness: StiffnessSS | null;
  plyoTolerated: boolean | null;
}

function emptyPainLog(): PainLogState {
  return {
    location: '',
    during010: null,
    nextMorning010: null,
    nightPain: false,
    sharp: false,
    weeksRising: false,
    flags: { ...EMPTY_FLAGS },
    morningStiffness: null,
    plyoTolerated: null,
  };
}

function painScore010(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(10, Math.round(n)));
}

function isPainLocation(v: unknown): v is PainLocationSS {
  return typeof v === 'string' && ['patellar', 'achilles', 'elbow', 'shoulder', 'lower_back', 'other'].includes(v);
}

/** Разбор сохранённой отметки: битый JSON/чужие типы → null (дефолт без throw). */
function readSavedPainLog(): PainLogState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SS_PAIN_LOG_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const f = o.flags && typeof o.flags === 'object' && !Array.isArray(o.flags) ? o.flags : {};
    const base = emptyPainLog();
    return {
      location: isPainLocation(o.location) ? o.location : base.location,
      during010: o.during010 == null ? null : painScore010(o.during010),
      nextMorning010: o.nextMorning010 == null ? null : painScore010(o.nextMorning010),
      nightPain: o.nightPain === true,
      sharp: o.sharp === true,
      weeksRising: o.weeksRising === true,
      flags: {
        acutePain: f.acutePain === true,
        swelling: f.swelling === true,
        numbness: f.numbness === true,
        jointClickPain: f.jointClickPain === true,
      },
      morningStiffness:
        o.morningStiffness === 'better' || o.morningStiffness === 'same' || o.morningStiffness === 'worse'
          ? o.morningStiffness
          : null,
      plyoTolerated: o.plyoTolerated === true ? true : o.plyoTolerated === false ? false : null,
    };
  } catch {
    return null;
  }
}

const criterionStateRu: Record<'met' | 'not_met' | 'no_data', string> = {
  met: 'выполнено',
  not_met: 'не выполнено',
  no_data: 'нет данных',
};

const criterionStateEn: Record<'met' | 'not_met' | 'no_data', string> = {
  met: 'met',
  not_met: 'not met',
  no_data: 'no data',
};

const criterionTone = (state: 'met' | 'not_met' | 'no_data'): string =>
  state === 'met' ? '#30D158' : state === 'not_met' ? '#FF9F0A' : TEXT_3;

export interface StrengthPainAdvisoryCardProps {
  defaultOpen?: boolean;
  /** W4A (TP-M-3): принудительно раскрыть карточку (сохранённые stop/caution в логе боли). */
  forceOpen?: boolean;
}

export const StrengthPainAdvisoryCard: React.FC<StrengthPainAdvisoryCardProps> = ({
  defaultOpen = false,
  forceOpen = false,
}) => {
  const { L } = useSsT();
  const [state, setState] = React.useState<PainLogState>(() => readSavedPainLog() || emptyPainLog());
  const [saveStatus, setSaveStatus] = React.useState('');
  // Любое изменение формы после сохранения делает статус «Отметка сохранена»
  // устаревшим: сбрасываем его здесь (не в saveMark, который его выставляет).
  const patch = (p: Partial<PainLogState>) => {
    setSaveStatus('');
    setState((prev) => ({ ...prev, ...p }));
  };
  const patchFlag = (k: keyof RedFlagsSS) => {
    setSaveStatus('');
    setState((prev) => ({ ...prev, flags: { ...prev.flags, [k]: !prev.flags[k] } }));
  };

  const painInput: PainCheckInputSS = {
    location: state.location,
    during010: state.during010,
    nextMorning010: state.nextMorning010,
    nightPain: state.nightPain,
    sharp: state.sharp,
    weeksRising: state.weeksRising,
  };
  const painVerdict = assessPainSS(painInput);
  const flagsResult = assessRedFlagsSS(state.flags);
  const criteriaInput: ReturnCriteriaSSInput = {
    painDuringLoad: state.during010,
    painNextMorning: state.nextMorning010,
    morningStiffness: state.morningStiffness,
    plyoTolerated: state.plyoTolerated,
  };
  const criteriaResult = evaluateReturnCriteriaSS(criteriaInput);
  // Блок возврата показываем только при реальной причине: активные красные флаги,
  // красный уровень боли или проваленные критерии возврата. При чистом скрининге
  // ступени возврата не нужны (не пугаем «Возврат после “флаги”» без флагов).
  const showReturnBlock = flagsResult.active || painVerdict.level === 'red' || criteriaResult.blocked;
  const stopReason = flagsResult.active
    ? flagsResult.items.join(', ')
    : painVerdict.level === 'red'
      ? L('красный уровень боли', 'red pain level')
      : criteriaResult.blocked
        ? L('критерии возврата', 'return criteria')
        : '';
  const returnBlock = showReturnBlock ? buildReturnToPlanSS(stopReason) : null;
  const gate = scaleUpGateSS({ pain: painInput, flags: state.flags, returnCriteria: criteriaInput });

  const painTone =
    painVerdict.level === 'red'
      ? 'warn'
      : painVerdict.level === 'yellow'
        ? 'strong'
        : painVerdict.level === 'green'
          ? 'ok'
          : 'info';
  const flagsTone = flagsResult.blocked ? 'warn' : flagsResult.active ? 'strong' : 'info';
  const criteriaTone = criteriaResult.blocked ? 'warn' : criteriaResult.allMet ? 'ok' : 'info';
  const gateTone = gate.level === 'stop' ? 'warn' : gate.level === 'caution' ? 'strong' : 'ok';
  const returnTone = flagsResult.active || painVerdict.level === 'red' ? 'warn' : 'info';

  const notifyPainUpdated = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('he-ss-pain-updated'));
  };

  const saveMark = () => {
    try {
      localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(state));
      setSaveStatus(L('Отметка сохранена', 'Check-in saved'));
      notifyPainUpdated();
    } catch {
      setSaveStatus(
        L('Не удалось сохранить отметку (хранилище недоступно)', 'Failed to save check-in (storage unavailable)'),
      );
    }
  };

  // Первое взаимодействие со слайдером из «не заполнено» фиксирует текущее значение
  // (включая 0/10 — иначе браузер не шлёт change и замер остаётся null).
  const handleRangeArmFromNull = (
    current: number | null,
    apply: (v: number) => void,
    e: React.PointerEvent<HTMLInputElement> | React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (current != null) return;
    if (e.type === 'keydown') {
      const key = (e as React.KeyboardEvent<HTMLInputElement>).key;
      if (key === 'Home') apply(0);
      else if (key === 'End') apply(10);
      else if (key === 'ArrowRight' || key === 'ArrowUp' || key === 'PageUp') apply(Math.min(10, 1));
      else if (key === 'ArrowLeft' || key === 'ArrowDown' || key === 'PageDown') apply(0);
      return;
    }
    apply(painScore010((e as React.PointerEvent<HTMLInputElement>).currentTarget.value) ?? 0);
  };

  const numColor = (v: number | null) => (v == null ? TEXT_3 : v > 5 ? '#FF9F0A' : '#30D158');

  const cardBody: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    fontSize: 12,
    color: 'var(--text, #f8fafc)',
    lineHeight: 1.45,
  };
  const chipRow: React.CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' };
  const box: React.CSSProperties = {
    border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
    borderRadius: 12,
    padding: '8px 10px',
    background: 'var(--surface-2, #181d26)',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  };
  const noteStyle: React.CSSProperties = { fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 };

  const verdictHead = painVerdict.text.split(':')[0] || '';
  const summary =
    painVerdict.level === 'red' || flagsResult.blocked
      ? L('красный уровень — стоп-нагрузка', 'red level — stop loading')
      : painVerdict.level === 'not_tested' && !flagsResult.active
        ? L('не заполнено — скрининг', 'not filled — screening')
        : L(
            `${verdictHead || 'оценка'} · ${flagsResult.blocked ? 'стоп' : flagsResult.active ? 'флаги' : 'без флагов'}`,
            `${verdictHead || 'assessment'} · ${
              flagsResult.blocked ? 'stop' : flagsResult.active ? 'flags' : 'no flags'
            }`,
          );

  return (
    <div data-ss="pain-advisory">
      <SectionCard
        icon="🩹"
        title={L('Боль / красные флаги / возврат', 'Pain / red flags / return')}
        subtitle={L(
          'скрининг нагрузки · Silbernagel · не диагноз и не лечение',
          'load screening · Silbernagel · not a diagnosis or treatment',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen || forceOpen}
        summary={summary}
        status={flagsResult.blocked || painVerdict.level === 'red' ? 'warn' : undefined}
      >
        <div style={cardBody}>
          <div data-ss="pain-inputs" style={box}>
            <StrengthPopupSelect
              label={L('Локация боли', 'Pain location')}
              value={state.location}
              onChange={(v) => patch({ location: isPainLocation(v) ? v : '' })}
              options={LOCATION_OPTIONS.map((o) => ({ id: o.id, label: L(o.label, o.labelEn) }))}
              hint={L(
                'Пусто = не выбрано; выбор локации уточняет текст правила, пороги — из движка.',
                'Empty = not selected; location refines the rule text, thresholds come from the engine.',
              )}
            />
            <Field
              label={L('Боль во время нагрузки', 'Pain during training')}
              hint={state.during010 == null ? L('не заполнено (0–10)', 'not filled (0–10)') : `${state.during010}/10`}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="range"
                  data-ss="pain-during"
                  aria-label={L('Боль во время нагрузки, 0–10', 'Pain during training, 0–10')}
                  min={0}
                  max={10}
                  step={1}
                  value={state.during010 ?? 0}
                  onPointerDown={(e) => handleRangeArmFromNull(state.during010, (v) => patch({ during010: v }), e)}
                  onKeyDown={(e) => handleRangeArmFromNull(state.during010, (v) => patch({ during010: v }), e)}
                  onChange={(e) => patch({ during010: painScore010(e.target.value) })}
                  style={{ flex: 1, minHeight: 44 }}
                />
                <Highlight color={numColor(state.during010)}>
                  {state.during010 == null ? '—' : state.during010}
                </Highlight>
                <button
                  type="button"
                  data-ss="pain-during-zero"
                  aria-label={L('Боль во время нагрузки: 0 — боли нет', 'Pain during training: 0 — no pain')}
                  aria-pressed={state.during010 === 0}
                  onClick={() => patch({ during010: 0 })}
                  style={{ ...(state.during010 === 0 ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                >
                  {L('0 — боли нет', '0 — no pain')}
                </button>
                <button
                  type="button"
                  data-ss="pain-during-reset"
                  onClick={() => patch({ during010: null })}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                  aria-label={L('Сбросить замер боли во время нагрузки', 'Reset pain-during-training measurement')}
                >
                  {L('Сбросить замер', 'Reset measurement')}
                </button>
              </div>
            </Field>
            <Field
              label={L('Боль на следующее утро', 'Pain the next morning')}
              hint={
                state.nextMorning010 == null
                  ? L('не заполнено (0–10)', 'not filled (0–10)')
                  : `${state.nextMorning010}/10`
              }
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="range"
                  data-ss="pain-morning"
                  aria-label={L('Боль на следующее утро, 0–10', 'Pain the next morning, 0–10')}
                  min={0}
                  max={10}
                  step={1}
                  value={state.nextMorning010 ?? 0}
                  onPointerDown={(e) =>
                    handleRangeArmFromNull(state.nextMorning010, (v) => patch({ nextMorning010: v }), e)
                  }
                  onKeyDown={(e) =>
                    handleRangeArmFromNull(state.nextMorning010, (v) => patch({ nextMorning010: v }), e)
                  }
                  onChange={(e) => patch({ nextMorning010: painScore010(e.target.value) })}
                  style={{ flex: 1, minHeight: 44 }}
                />
                <Highlight color={numColor(state.nextMorning010)}>
                  {state.nextMorning010 == null ? '—' : state.nextMorning010}
                </Highlight>
                <button
                  type="button"
                  data-ss="pain-morning-zero"
                  aria-label={L('Боль на следующее утро: 0 — боли нет', 'Pain the next morning: 0 — no pain')}
                  aria-pressed={state.nextMorning010 === 0}
                  onClick={() => patch({ nextMorning010: 0 })}
                  style={{ ...(state.nextMorning010 === 0 ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                >
                  {L('0 — боли нет', '0 — no pain')}
                </button>
                <button
                  type="button"
                  data-ss="pain-morning-reset"
                  onClick={() => patch({ nextMorning010: null })}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                  aria-label={L('Сбросить замер боли на следующее утро', 'Reset next-morning pain measurement')}
                >
                  {L('Сбросить замер', 'Reset measurement')}
                </button>
              </div>
            </Field>
            <div data-ss="pain-reset-note" style={noteStyle}>
              {L(
                'Сброс применится к сохранённой отметке после «Сохранить отметку».',
                'The reset will apply to the saved check-in after pressing “Save check-in”.',
              )}
            </div>
            <div style={chipRow}>
              <ChipToggle
                active={state.nightPain}
                onClick={() => patch({ nightPain: !state.nightPain })}
                ariaLabel={L('Ночная боль', 'Night pain')}
              >
                {L('Ночная боль', 'Night pain')}
              </ChipToggle>
              <ChipToggle
                active={state.sharp}
                onClick={() => patch({ sharp: !state.sharp })}
                ariaLabel={L('Резкая боль', 'Sharp pain')}
              >
                {L('Резкая боль', 'Sharp pain')}
              </ChipToggle>
              <ChipToggle
                active={state.weeksRising}
                onClick={() => patch({ weeksRising: !state.weeksRising })}
                ariaLabel={L('Боль растёт по неделям', 'Pain rising week over week')}
              >
                {L('Боль растёт по неделям', 'Pain rising week over week')}
              </ChipToggle>
            </div>
            <InfoBanner tone={painTone} live={false}>
              {painVerdict.text}
            </InfoBanner>
            {painVerdict.advice && (
              <div data-ss="pain-advice" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                {painVerdict.advice}
              </div>
            )}
          </div>

          <Divider />
          <GroupHeading
            icon="🚩"
            text={L('Красные флаги', 'Red flags')}
            desc={L('отметьте, если есть — скрининг, не диагноз', 'tick if present — screening, not a diagnosis')}
          />
          <div data-ss="pain-flags" style={box}>
            <div style={chipRow}>
              <ChipToggle
                active={state.flags.acutePain}
                onClick={() => patchFlag('acutePain')}
                ariaLabel={L('Острая боль', 'Acute pain')}
              >
                {L('Острая боль', 'Acute pain')}
              </ChipToggle>
              <ChipToggle
                active={state.flags.swelling}
                onClick={() => patchFlag('swelling')}
                ariaLabel={L('Отёк', 'Swelling')}
              >
                {L('Отёк', 'Swelling')}
              </ChipToggle>
              <ChipToggle
                active={state.flags.numbness}
                onClick={() => patchFlag('numbness')}
                ariaLabel={L('Онемение или покалывание', 'Numbness or tingling')}
              >
                {L('Онемение/покалывание', 'Numbness/tingling')}
              </ChipToggle>
              <ChipToggle
                active={state.flags.jointClickPain}
                onClick={() => patchFlag('jointClickPain')}
                ariaLabel={L('Щелчки с болью', 'Clicking with pain')}
              >
                {L('Щелчки с болью', 'Clicking with pain')}
              </ChipToggle>
            </div>
            <InfoBanner tone={flagsTone} live={false}>
              {flagsResult.text}
            </InfoBanner>
          </div>

          <Divider />
          <GroupHeading
            icon="↩️"
            text={L('Критерии возврата', 'Return criteria')}
            desc={L('пустые поля — «нет данных», не «всё хорошо»', 'empty fields — “no data”, not “all good”')}
          />
          <div data-ss="pain-return-criteria" style={box}>
            <div style={chipRow}>
              {STIFFNESS_OPTIONS.map((opt) => {
                const optText = L(opt.label.toLowerCase(), opt.labelEn.toLowerCase());
                return (
                  <ChipToggle
                    key={opt.id}
                    active={state.morningStiffness === opt.id}
                    onClick={() => patch({ morningStiffness: state.morningStiffness === opt.id ? null : opt.id })}
                    ariaLabel={L(`Утренняя скованность: ${optText}`, `Morning stiffness: ${optText}`)}
                  >
                    {L(`Скованность: ${optText}`, `Stiffness: ${optText}`)}
                  </ChipToggle>
                );
              })}
            </div>
            <div style={chipRow}>
              <ChipToggle
                active={state.plyoTolerated === true}
                onClick={() => patch({ plyoTolerated: state.plyoTolerated === true ? null : true })}
                ariaLabel={L('Плиометрика терпится: да', 'Plyometrics tolerated: yes')}
              >
                {L('Плиометрика терпится: да', 'Plyometrics tolerated: yes')}
              </ChipToggle>
              <ChipToggle
                active={state.plyoTolerated === false}
                onClick={() => patch({ plyoTolerated: state.plyoTolerated === false ? null : false })}
                ariaLabel={L('Плиометрика терпится: нет', 'Plyometrics tolerated: no')}
              >
                {L('Плиометрика терпится: нет', 'Plyometrics tolerated: no')}
              </ChipToggle>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {criteriaResult.criteria.map((c) => (
                <div
                  key={c.id}
                  data-ss="pain-criterion"
                  data-criterion={c.id}
                  data-state={c.state}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    padding: '4px 0',
                    borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700 }}>{c.label}</span>
                    <Badge
                      style={{
                        fontSize: 10,
                        padding: '3px 8px',
                        color: criterionTone(c.state),
                      }}
                    >
                      {L(criterionStateRu[c.state], criterionStateEn[c.state])}
                    </Badge>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>{c.rule}</div>
                  <div style={noteStyle}>
                    {L('Источник:', 'Source:')} {c.source}
                  </div>
                </div>
              ))}
            </div>
            <InfoBanner tone={criteriaTone} live={false}>
              {criteriaResult.text}
            </InfoBanner>
            <div data-ss="pain-criteria-note" style={noteStyle}>
              {criteriaResult.note}
            </div>
          </div>

          <InfoBanner tone={gateTone} live={false}>
            {gate.allowed ? '' : L('Повышение нагрузки заблокировано. ', 'Load increase is blocked. ')}
            {gate.reason}
          </InfoBanner>

          <Divider />
          {returnBlock ? (
            <>
              <GroupHeading
                icon="📉"
                text={L('Возврат после флагов', 'Return after flags')}
                desc={L('ступени — переход только вручную', 'stages — manual progression only')}
              />
              <div data-ss="pain-return" style={box}>
                <InfoBanner tone={returnTone} live={false}>
                  {returnBlock.text}
                </InfoBanner>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {returnBlock.stages.map((st) => (
                    <div
                      key={st.stage}
                      data-ss="pain-return-stage"
                      data-stage={st.stage}
                      style={{
                        borderLeft: '3px solid var(--border-strong, rgba(255,255,255,0.16))',
                        paddingLeft: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                        fontSize: 12,
                        lineHeight: 1.45,
                      }}
                    >
                      <div style={{ fontWeight: 700 }}>{st.title}</div>
                      <div style={{ fontSize: 11 }}>
                        {st.volume} · {st.rir}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>{st.note}</div>
                    </div>
                  ))}
                </div>
                <div data-ss="pain-return-note" style={noteStyle}>
                  {returnBlock.disclaimer}
                </div>
                <div data-ss="pain-source" style={noteStyle}>
                  <b>{L('Источник:', 'Source:')}</b> {painVerdict.source} · {painVerdict.disclaimer}
                </div>
              </div>
            </>
          ) : (
            <div data-ss="pain-return-idle" style={noteStyle}>
              {L(
                'Активных флагов и стоп-критериев нет — ступени возврата не показаны.',
                'No active flags or stop criteria — return stages are not shown.',
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="pain-save"
              onClick={saveMark}
              style={{ ...BTN_SMALL, minHeight: 44 }}
              aria-label={L('Сохранить отметку боли', 'Save pain check-in')}
            >
              {L('💾 Сохранить отметку', '💾 Save check-in')}
            </button>
            {saveStatus && (
              <span
                data-ss="pain-save-status"
                role="status"
                aria-live="polite"
                style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
              >
                {saveStatus}
              </span>
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
