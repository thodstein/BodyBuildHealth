import React, { useEffect, useMemo, useState } from 'react';
import {
  buildArmPedContext,
  applyArmPedContext,
  armPedHonestyLine,
  armPedSafetyFlags,
  armPedSummaryRu,
} from '../../../engines/arm/arm-ped-context.engine';
import { matchPharmaSubstance } from '../../../engines/arm/arm-pharma-bridge';
import { ARM_PED_PHASE_RU, armRu } from './arm-labels-ru';
import { ArmBadge, ArmNotice } from './arm-ui-states';

const PED_RULE_RU: Record<string, string> = {
  'arm_ped:no_boost': 'без ПЭД-буста',
  'arm_ped:age_gate': 'возрастной гейт 18+',
  'arm_ped:status:none': 'статус: не принимаю',
  'arm_ped:status:declined': 'статус: ответ скрыт',
  'arm_ped:status:declared': 'статус: принимаю (указано)',
  'arm_ped:phase:off': 'фаза: вне курса',
  'arm_ped:phase:on_course': 'фаза: курс',
  'arm_ped:phase:cruise': 'фаза: круиз/мост',
  'arm_ped:phase:trt': 'фаза: ТЗТ',
  'arm_ped:phase:pct': 'фаза: ПКТ',
  'arm_ped:phase:unknown': 'фаза не указана',
  'arm_ped:unknown_substance:blocked': 'неизвестное вещество — буст заблокирован',
  'arm_ped:boost': 'ПЭД-буст (существующая тренировочная эвристика)',
  'arm_ped:heuristic:adaptForPEDs': 'эвристика adaptForPEDs',
  'arm_ped:course_intensity:mild': 'интенсивность: мягкая',
  'arm_ped:course_intensity:moderate': 'интенсивность: средняя',
  'arm_ped:course_intensity:heavy': 'интенсивность: высокая',
};

function pedRuleRu(rule: string): string {
  const key = String(rule || '');
  if (PED_RULE_RU[key]) return PED_RULE_RU[key];
  if (key.startsWith('arm_ped:phase:')) return `фаза: ${armRu(ARM_PED_PHASE_RU, key.slice('arm_ped:phase:'.length))}`;
  if (key.startsWith('arm_ped:status:')) return 'статус ПЭД учтён';
  return 'правило ПЭД';
}

type PedStatus = 'none' | 'declared' | 'declined';
type PedPhase = 'off' | 'on_course' | 'cruise' | 'trt' | 'pct' | 'unknown';

const PHASES: Array<{ id: PedPhase; label: string }> = [
  { id: 'off', label: 'Вне курса' },
  { id: 'on_course', label: 'Курс' },
  { id: 'cruise', label: 'Круиз/мост' },
  { id: 'trt', label: 'ТЗТ' },
  { id: 'pct', label: 'ПКТ' },
  { id: 'unknown', label: 'Не знаю' },
];

export interface ArmPedUiPatch {
  pedContext: any;
  pedStatus: PedStatus;
  pharmaPhase: PedPhase;
  courseIntensity?: 'mild' | 'moderate' | 'heavy' | '';
  linkedSubstances: Array<{ name: string; class?: string; matched?: boolean; id?: string }>;
}

function useArmPedState(props: { ageYears?: number; sex?: string; initial?: Partial<ArmPedUiPatch> }) {
  const [status, setStatus] = useState<PedStatus>((props.initial?.pedStatus as PedStatus) || 'none');
  const [phase, setPhase] = useState<PedPhase>((props.initial?.pharmaPhase as PedPhase) || 'off');
  const [intensity, setIntensity] = useState<'mild' | 'moderate' | 'heavy' | ''>(
    props.initial?.courseIntensity || props.initial?.pedContext?.courseIntensity || '',
  );
  const [query, setQuery] = useState('');
  const [substances, setSubstances] = useState<Array<{ name: string; class?: string; matched?: boolean; id?: string }>>(
    props.initial?.linkedSubstances || [],
  );

  const ctx = useMemo(
    () =>
      buildArmPedContext({
        status,
        phase: status === 'declared' ? phase : 'off',
        substances,
        courseIntensity: intensity || undefined,
        ageYears: props.ageYears,
        sex: props.sex,
      }),
    [status, phase, substances, intensity, props.ageYears, props.sex],
  );
  const flags = useMemo(() => armPedSafetyFlags(ctx), [ctx]);
  const summary = useMemo(() => armPedSummaryRu(ctx), [ctx]);
  const honesty = useMemo(() => armPedHonestyLine(ctx), [ctx]);

  const addSubstance = () => {
    const raw = query.trim();
    if (!raw) return;
    const m = matchPharmaSubstance(raw);
    setSubstances((prev) => [
      ...prev,
      { name: m.matched ? m.displayName : raw, class: m.class, matched: m.matched, id: m.id },
    ]);
    setQuery('');
  };

  return {
    status,
    setStatus,
    phase,
    setPhase,
    intensity,
    setIntensity,
    query,
    setQuery,
    substances,
    setSubstances,
    addSubstance,
    ctx,
    flags,
    summary,
    honesty,
  };
}

function PedStatusChooser(props: { status: PedStatus; onChange: (s: PedStatus) => void }) {
  const opts: Array<{ id: PedStatus; label: string }> = [
    { id: 'none', label: 'Не принимаю' },
    { id: 'declared', label: 'Принимаю — указать' },
    { id: 'declined', label: 'Не хочу отвечать' },
  ];
  return (
    <div className="av2-row" role="group" aria-label="ПЭД-контекст: статус">
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          className="av2-chip"
          aria-pressed={props.status === o.id}
          onClick={() => props.onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function PedFlags(props: { flags: ReturnType<typeof armPedSafetyFlags> }) {
  if (!props.flags.length) return null;
  return (
    <div className="av2-stack" style={{ marginTop: 8 }}>
      {props.flags.map((f) => (
        <ArmNotice key={f.id} tone={f.severity === 'critical' ? 'danger' : f.severity === 'warning' ? 'warn' : 'info'}>
          {f.message}
        </ArmNotice>
      ))}
    </div>
  );
}

function PedSubstancesEditor(props: { state: ReturnType<typeof useArmPedState> }) {
  const s = props.state;
  return (
    <div className="av2-stack" style={{ marginTop: 8 }}>
      <div className="av2-row">
        <input
          className="av2-input"
          style={{ flex: '1 1 200px' }}
          value={s.query}
          onChange={(e) => s.setQuery(e.target.value)}
          placeholder="Название вещества (поиск по фарма-базе)"
          aria-label="Название вещества"
        />
        <button type="button" className="av2-btn" onClick={s.addSubstance}>
          Добавить
        </button>
      </div>
      {s.substances.length ? (
        <ul>
          {s.substances.map((sub, i) => (
            <li key={`${sub.name}-${i}`} className="av2-row">
              <span>{sub.name}</span>
              <ArmBadge tone={sub.matched ? 'ok' : 'warn'}>
                {sub.matched ? sub.class || 'класс' : 'не распознано'}
              </ArmBadge>
              <button
                type="button"
                className="av2-btn av2-btn-ghost"
                onClick={() => s.setSubstances((prev) => prev.filter((_, idx) => idx !== i))}
                aria-label={`Убрать ${sub.name}`}
              >
                Убрать
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="av2-sub">Вещества не указаны. Дозы в ARM не вводятся и не рассчитываются.</p>
      )}
    </div>
  );
}

/** Стандартная короткая карточка (Обычный режим): 3 варианта + опционально указать фазу/вещества. */
export function ArmPedCard(props: {
  ageYears?: number;
  sex?: string;
  initial?: Partial<ArmPedUiPatch>;
  onChange?: (patch: ArmPedUiPatch) => void;
}) {
  const s = useArmPedState(props);
  useEffect(() => {
    props.onChange?.({
      pedContext: s.ctx,
      pedStatus: s.status,
      pharmaPhase: s.phase,
      courseIntensity: s.intensity,
      linkedSubstances: s.substances,
    });
  }, [s.ctx, s.status, s.phase, s.intensity, s.substances]);
  if (props.ageYears != null && Number(props.ageYears) < 18) {
    return (
      <div className="av2-card" data-arm="v2-ped-card">
        <h3 className="av2-card-title">Фарма-контекст</h3>
        <ArmNotice tone="warn">
          Возраст до 18 лет: ПЭД-контекст в планировщике недоступен. Обсудите тренировки и здоровье со специалистом;
          никакие препараты не рекомендуются.
        </ArmNotice>
      </div>
    );
  }
  return (
    <div className="av2-card" data-arm="v2-ped-card">
      <h3 className="av2-card-title">Фарма-контекст (необязательно)</h3>
      <p className="av2-sub">
        ARM не назначает препараты и не рассчитывает дозы. Контекст влияет только на тренировочные
        допущения/предупреждения.
      </p>
      <PedStatusChooser status={s.status} onChange={s.setStatus} />
      {s.status === 'declined' ? <ArmNotice tone="info">{s.summary}</ArmNotice> : null}
      {s.status === 'declared' ? (
        <div className="av2-stack" style={{ marginTop: 8 }}>
          <div className="av2-row" role="group" aria-label="Фаза фарма-контекста">
            {PHASES.map((p) => (
              <button
                key={p.id}
                type="button"
                className="av2-chip"
                aria-pressed={s.phase === p.id}
                onClick={() => s.setPhase(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="av2-row" role="group" aria-label="Интенсивность (необязательно)">
            {(
              [
                ['', 'Не указывать'],
                ['mild', 'Мягкая'],
                ['moderate', 'Средняя'],
                ['heavy', 'Высокая'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="av2-chip"
                aria-pressed={s.intensity === id}
                onClick={() => s.setIntensity(id as any)}
              >
                {label}
              </button>
            ))}
          </div>
          <PedSubstancesEditor state={s} />
        </div>
      ) : null}
      <p className="av2-sub" style={{ marginTop: 8 }}>
        {s.summary}
      </p>
      <PedFlags flags={s.flags} />
      <ArmNotice tone="info">{s.honesty}</ArmNotice>
    </div>
  );
}

/** PRO-консоль: полный контекст, предпросмотр влияния, источники, очистка. */
export function ArmPedConsole(props: {
  ageYears?: number;
  sex?: string;
  initial?: Partial<ArmPedUiPatch>;
  onChange?: (patch: ArmPedUiPatch) => void;
}) {
  const s = useArmPedState(props);
  useEffect(() => {
    props.onChange?.({
      pedContext: s.ctx,
      pedStatus: s.status,
      pharmaPhase: s.phase,
      courseIntensity: s.intensity,
      linkedSubstances: s.substances,
    });
  }, [s.ctx, s.status, s.phase, s.intensity, s.substances]);
  const preview = useMemo(() => {
    try {
      return applyArmPedContext({}, s.ctx);
    } catch {
      return null;
    }
  }, [s.ctx]);
  if (props.ageYears != null && Number(props.ageYears) < 18) {
    return (
      <div data-arm="v2-ped-console">
        <div className="av2-card">
          <h3 className="av2-card-title">ПЭД и фарма-контекст (Про)</h3>
          <ArmNotice tone="warn">
            Возраст до 18 лет: ПЭД-контекст в планировщике недоступен. Обсудите тренировки и здоровье со специалистом;
            никакие препараты не рекомендуются.
          </ArmNotice>
        </div>
      </div>
    );
  }
  return (
    <div data-arm="v2-ped-console">
      <div className="av2-card">
        <h3 className="av2-card-title">ПЭД и фарма-контекст (Про)</h3>
        <ArmNotice tone="warn">
          Безопасная интеграция: только чтение/контекст и существующие тренировочные эвристики. Дозы не вводятся, не
          рекомендуются и не рассчитываются. Офф-лейбл (off-label) — обсудите с врачом. Проверяйте WADA Prohibited List
          и правила WAF перед стартом.
        </ArmNotice>
        <PedStatusChooser status={s.status} onChange={s.setStatus} />
        {s.status === 'declined' ? <ArmNotice tone="info">{s.summary}</ArmNotice> : null}
        {s.status === 'declared' ? (
          <div className="av2-stack" style={{ marginTop: 8 }}>
            <div className="av2-row" role="group" aria-label="Фаза фарма-контекста">
              {PHASES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="av2-chip"
                  aria-pressed={s.phase === p.id}
                  onClick={() => s.setPhase(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="av2-row" role="group" aria-label="Интенсивность (необязательно)">
              {(
                [
                  ['', 'Не указывать'],
                  ['mild', 'Мягкая'],
                  ['moderate', 'Средняя'],
                  ['heavy', 'Высокая'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="av2-chip"
                  aria-pressed={s.intensity === id}
                  onClick={() => s.setIntensity(id as any)}
                >
                  {label}
                </button>
              ))}
            </div>
            <PedSubstancesEditor state={s} />
            <div className="av2-row">
              <button
                type="button"
                className="av2-btn av2-btn-ghost"
                onClick={() => {
                  s.setSubstances([]);
                  s.setStatus('none');
                  s.setPhase('off');
                  s.setIntensity('');
                  s.setQuery('');
                }}
              >
                Очистить ПЭД-данные
              </button>
            </div>
          </div>
        ) : null}
        <p className="av2-sub" style={{ marginTop: 8 }}>
          {s.summary}
        </p>
        <PedFlags flags={s.flags} />
        {preview ? (
          <div className="av2-notice" data-arm="v2-ped-impact">
            <strong>Влияние на план:</strong> фаза{' '}
            {armRu(ARM_PED_PHASE_RU, preview.effective.armPedPhase, 'не указана')}; существующий PED-буст{' '}
            {preview.effective.pedBoostAllowed
              ? 'разрешён (только существующие эвристики, с пометкой)'
              : 'отключён (×1.00)'}
            .{preview.appliedRules.length ? ` Правила: ${preview.appliedRules.map(pedRuleRu).join(', ')}.` : ''}
          </div>
        ) : null}
        {Array.isArray(s.ctx?.sources) && s.ctx.sources.length ? (
          <details>
            <summary className="av2-cap">Источники и дата проверки</summary>
            <ul className="av2-cap">
              {s.ctx.sources.map((src: any, i: number) => (
                <li key={i}>
                  {src.label || src.title || 'Источник'}
                  {src.pmid ? ` · PMID ${src.pmid}` : ''}
                  {src.doi ? ` · DOI ${src.doi}` : ''}
                  {src.url ? ` · ${src.url}` : ''}
                  {src.checkedAt ? ` · проверено ${src.checkedAt}` : ''}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <ArmNotice tone="info">{s.honesty}</ArmNotice>
      </div>
    </div>
  );
}
