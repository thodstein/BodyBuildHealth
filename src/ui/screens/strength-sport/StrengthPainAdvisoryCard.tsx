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

const LOCATION_OPTIONS: { id: PainLocationSS | ''; label: string }[] = [
  { id: '', label: 'Не выбрано' },
  { id: 'patellar', label: 'Колено' },
  { id: 'achilles', label: 'Ахилл' },
  { id: 'elbow', label: 'Локоть' },
  { id: 'shoulder', label: 'Плечо' },
  { id: 'lower_back', label: 'Поясница' },
  { id: 'other', label: 'Другое' },
];

type StiffnessSS = 'better' | 'same' | 'worse';

const STIFFNESS_OPTIONS: { id: StiffnessSS; label: string }[] = [
  { id: 'better', label: 'Лучше' },
  { id: 'same', label: 'Так же' },
  { id: 'worse', label: 'Хуже' },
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
      ? 'красный уровень боли'
      : criteriaResult.blocked
        ? 'критерии возврата'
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
      setSaveStatus('Отметка сохранена');
      notifyPainUpdated();
    } catch {
      setSaveStatus('Не удалось сохранить отметку (хранилище недоступно)');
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
    color: '#fff',
    lineHeight: 1.45,
  };
  const chipRow: React.CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' };
  const box: React.CSSProperties = {
    border: '0.5px solid rgba(84,84,88,0.34)',
    borderRadius: 12,
    padding: '8px 10px',
    background: 'rgba(58,58,60,0.30)',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  };
  const noteStyle: React.CSSProperties = { fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 };

  const summary =
    painVerdict.level === 'red' || flagsResult.blocked
      ? 'красный уровень — стоп-нагрузка'
      : painVerdict.level === 'not_tested' && !flagsResult.active
        ? 'не заполнено — скрининг'
        : `${painVerdict.text.split(':')[0] || 'оценка'} · ${flagsResult.blocked ? 'стоп' : flagsResult.active ? 'флаги' : 'без флагов'}`;

  return (
    <div data-ss="pain-advisory">
      <SectionCard
        icon="🩹"
        title="Боль / красные флаги / возврат"
        subtitle="скрининг нагрузки · Silbernagel · не диагноз и не лечение"
        collapsible
        lazyBody
        defaultOpen={defaultOpen || forceOpen}
        summary={summary}
        status={flagsResult.blocked || painVerdict.level === 'red' ? 'warn' : undefined}
      >
        <div style={cardBody}>
          <div data-ss="pain-inputs" style={box}>
            <StrengthPopupSelect
              label="Локация боли"
              value={state.location}
              onChange={(v) => patch({ location: isPainLocation(v) ? v : '' })}
              options={LOCATION_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
              hint="Пусто = не выбрано; выбор локации уточняет текст правила, пороги — из движка."
            />
            <Field
              label="Боль во время нагрузки"
              hint={state.during010 == null ? 'не заполнено (0–10)' : `${state.during010}/10`}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="range"
                  data-ss="pain-during"
                  aria-label="Боль во время нагрузки, 0–10"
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
                  aria-label="Боль во время нагрузки: 0 — боли нет"
                  aria-pressed={state.during010 === 0}
                  onClick={() => patch({ during010: 0 })}
                  style={{ ...(state.during010 === 0 ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                >
                  0 — боли нет
                </button>
                <button
                  type="button"
                  data-ss="pain-during-reset"
                  onClick={() => patch({ during010: null })}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                  aria-label="Сбросить замер боли во время нагрузки"
                >
                  Сбросить замер
                </button>
              </div>
            </Field>
            <Field
              label="Боль на следующее утро"
              hint={state.nextMorning010 == null ? 'не заполнено (0–10)' : `${state.nextMorning010}/10`}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="range"
                  data-ss="pain-morning"
                  aria-label="Боль на следующее утро, 0–10"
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
                  aria-label="Боль на следующее утро: 0 — боли нет"
                  aria-pressed={state.nextMorning010 === 0}
                  onClick={() => patch({ nextMorning010: 0 })}
                  style={{ ...(state.nextMorning010 === 0 ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                >
                  0 — боли нет
                </button>
                <button
                  type="button"
                  data-ss="pain-morning-reset"
                  onClick={() => patch({ nextMorning010: null })}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                  aria-label="Сбросить замер боли на следующее утро"
                >
                  Сбросить замер
                </button>
              </div>
            </Field>
            <div data-ss="pain-reset-note" style={noteStyle}>
              Сброс применится к сохранённой отметке после «Сохранить отметку».
            </div>
            <div style={chipRow}>
              <ChipToggle
                active={state.nightPain}
                onClick={() => patch({ nightPain: !state.nightPain })}
                ariaLabel="Ночная боль"
              >
                Ночная боль
              </ChipToggle>
              <ChipToggle active={state.sharp} onClick={() => patch({ sharp: !state.sharp })} ariaLabel="Резкая боль">
                Резкая боль
              </ChipToggle>
              <ChipToggle
                active={state.weeksRising}
                onClick={() => patch({ weeksRising: !state.weeksRising })}
                ariaLabel="Боль растёт по неделям"
              >
                Боль растёт по неделям
              </ChipToggle>
            </div>
            <InfoBanner tone={painTone} live={false}>
              {painVerdict.text}
            </InfoBanner>
            {painVerdict.advice && (
              <div data-ss="pain-advice" style={{ fontSize: 12, color: '#fff', lineHeight: 1.5 }}>
                {painVerdict.advice}
              </div>
            )}
          </div>

          <Divider />
          <GroupHeading icon="🚩" text="Красные флаги" desc="отметьте, если есть — скрининг, не диагноз" />
          <div data-ss="pain-flags" style={box}>
            <div style={chipRow}>
              <ChipToggle active={state.flags.acutePain} onClick={() => patchFlag('acutePain')} ariaLabel="Острая боль">
                Острая боль
              </ChipToggle>
              <ChipToggle active={state.flags.swelling} onClick={() => patchFlag('swelling')} ariaLabel="Отёк">
                Отёк
              </ChipToggle>
              <ChipToggle
                active={state.flags.numbness}
                onClick={() => patchFlag('numbness')}
                ariaLabel="Онемение или покалывание"
              >
                Онемение/покалывание
              </ChipToggle>
              <ChipToggle
                active={state.flags.jointClickPain}
                onClick={() => patchFlag('jointClickPain')}
                ariaLabel="Щелчки с болью"
              >
                Щелчки с болью
              </ChipToggle>
            </div>
            <InfoBanner tone={flagsTone} live={false}>
              {flagsResult.text}
            </InfoBanner>
          </div>

          <Divider />
          <GroupHeading icon="↩️" text="Критерии возврата" desc="пустые поля — «нет данных», не «всё хорошо»" />
          <div data-ss="pain-return-criteria" style={box}>
            <div style={chipRow}>
              {STIFFNESS_OPTIONS.map((opt) => (
                <ChipToggle
                  key={opt.id}
                  active={state.morningStiffness === opt.id}
                  onClick={() => patch({ morningStiffness: state.morningStiffness === opt.id ? null : opt.id })}
                  ariaLabel={`Утренняя скованность: ${opt.label.toLowerCase()}`}
                >
                  Скованность: {opt.label.toLowerCase()}
                </ChipToggle>
              ))}
            </div>
            <div style={chipRow}>
              <ChipToggle
                active={state.plyoTolerated === true}
                onClick={() => patch({ plyoTolerated: state.plyoTolerated === true ? null : true })}
                ariaLabel="Плиометрика терпится: да"
              >
                Плиометрика терпится: да
              </ChipToggle>
              <ChipToggle
                active={state.plyoTolerated === false}
                onClick={() => patch({ plyoTolerated: state.plyoTolerated === false ? null : false })}
                ariaLabel="Плиометрика терпится: нет"
              >
                Плиометрика терпится: нет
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
                    borderTop: '0.5px solid rgba(255,255,255,0.08)',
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
                      {criterionStateRu[c.state]}
                    </Badge>
                  </div>
                  <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.45 }}>{c.rule}</div>
                  <div style={noteStyle}>Источник: {c.source}</div>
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
            {gate.allowed ? '' : 'Повышение нагрузки заблокировано. '}
            {gate.reason}
          </InfoBanner>

          <Divider />
          {returnBlock ? (
            <>
              <GroupHeading icon="📉" text="Возврат после флагов" desc="ступени — переход только вручную" />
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
                        borderLeft: '3px solid rgba(255,255,255,0.22)',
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
                      <div style={{ fontSize: 11, color: '#fff' }}>{st.note}</div>
                    </div>
                  ))}
                </div>
                <div data-ss="pain-return-note" style={noteStyle}>
                  {returnBlock.disclaimer}
                </div>
                <div data-ss="pain-source" style={noteStyle}>
                  <b>Источник:</b> {painVerdict.source} · {painVerdict.disclaimer}
                </div>
              </div>
            </>
          ) : (
            <div data-ss="pain-return-idle" style={noteStyle}>
              Активных флагов и стоп-критериев нет — ступени возврата не показаны.
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="pain-save"
              onClick={saveMark}
              style={{ ...BTN_SMALL, minHeight: 44 }}
              aria-label="Сохранить отметку боли"
            >
              💾 Сохранить отметку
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
