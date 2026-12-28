import { useEffect, useMemo, useState } from 'react';
import {
  buildArmPedContext,
  applyArmPedContext,
  armPedHonestyLine,
  armPedHonestyLineEn,
  armPedSafetyFlags,
  armPedSummaryRu,
  armPedSummaryEn,
} from '../../../engines/arm/arm-ped-context.engine';
import { matchPharmaSubstance } from '../../../engines/arm/arm-pharma-bridge';
import { armLocalize, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { ARM_PED_PHASE_RU } from './arm-labels-ru';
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

const PED_RULE_EN: Record<string, string> = {
  'arm_ped:no_boost': 'no PED boost',
  'arm_ped:age_gate': '18+ age gate',
  'arm_ped:status:none': 'status: not taking',
  'arm_ped:status:declined': 'status: response hidden',
  'arm_ped:status:declared': 'status: taking (declared)',
  'arm_ped:phase:off': 'phase: off-cycle',
  'arm_ped:phase:on_course': 'phase: on cycle',
  'arm_ped:phase:cruise': 'phase: cruise/bridge',
  'arm_ped:phase:trt': 'phase: TRT',
  'arm_ped:phase:pct': 'phase: PCT',
  'arm_ped:phase:unknown': 'phase not specified',
  'arm_ped:unknown_substance:blocked': 'unknown substance — boost blocked',
  'arm_ped:boost': 'PED boost (existing training heuristic)',
  'arm_ped:heuristic:adaptForPEDs': 'adaptForPEDs heuristic',
  'arm_ped:course_intensity:mild': 'intensity: mild',
  'arm_ped:course_intensity:moderate': 'intensity: moderate',
  'arm_ped:course_intensity:heavy': 'intensity: high',
};

const SOURCE_TITLE_EN: Record<string, string> = {
  waf_anti_doping: 'WAF Anti-Doping — prohibited substances (WAF refers to the current WADA Prohibited List)',
};

const PED_PHASE_EN: Record<string, string> = {
  off: 'Off-cycle',
  on_course: 'On cycle',
  cruise: 'Cruise / bridge',
  trt: 'TRT',
  pct: 'PCT',
  unknown: 'Not specified',
};

const CYRILLIC_RE = /[А-Яа-яЁё]/;

function pedPhaseLabel(value: unknown, locale: ArmLang, fallback = '—'): string {
  const key = String(value ?? '').trim();
  if (!key) return fallback;
  const lk = key.toLowerCase();
  const ru = ARM_PED_PHASE_RU[key] || ARM_PED_PHASE_RU[lk];
  const en = PED_PHASE_EN[key] || PED_PHASE_EN[lk];
  if (!ru && !en) return key;
  return armPick(locale, ru || key, en || key);
}

/** Заголовок источника: RU — как в движке; EN/ES — без кириллицы (известный WAF-источник или EN-заголовок). */
function sourceLabel(src: any, locale: ArmLang): string {
  const label = String(src?.label ?? '').trim();
  const title = String(src?.title ?? '').trim();
  if (locale === 'ru') return label || title || 'Источник';
  if (label) return CYRILLIC_RE.test(label) ? 'Source' : label;
  if (src?.id && SOURCE_TITLE_EN[src.id]) return SOURCE_TITLE_EN[src.id];
  if (title && !CYRILLIC_RE.test(title)) return title;
  return 'Source';
}

function pedRuleLabel(rule: string, locale: ArmLang = 'ru'): string {
  const key = String(rule || '');
  const ruLabel = PED_RULE_RU[key];
  const enLabel = PED_RULE_EN[key];
  if (ruLabel || enLabel) return armPick(locale, ruLabel || enLabel!, enLabel || ruLabel!);
  if (key.startsWith('arm_ped:phase:'))
    return `${armPick(locale, 'фаза', 'phase')}: ${pedPhaseLabel(key.slice('arm_ped:phase:'.length), locale)}`;
  if (key.startsWith('arm_ped:status:')) return armPick(locale, 'статус ПЭД учтён', 'PED status accounted for');
  return armPick(locale, 'правило ПЭД', 'PED rule');
}

type PedStatus = 'none' | 'declared' | 'declined';
type PedPhase = 'off' | 'on_course' | 'cruise' | 'trt' | 'pct' | 'unknown';

const PHASES: Array<{ id: PedPhase; ru: string; en: string }> = [
  { id: 'off', ru: 'Вне курса', en: 'Off-cycle' },
  { id: 'on_course', ru: 'Курс', en: 'On cycle' },
  { id: 'cruise', ru: 'Круиз/мост', en: 'Cruise / bridge' },
  { id: 'trt', ru: 'ТЗТ', en: 'TRT' },
  { id: 'pct', ru: 'ПКТ', en: 'PCT' },
  { id: 'unknown', ru: 'Не знаю', en: 'Not sure' },
];

export interface ArmPedUiPatch {
  pedContext: any;
  pedStatus: PedStatus;
  pharmaPhase: PedPhase;
  courseIntensity?: 'mild' | 'moderate' | 'heavy' | '';
  linkedSubstances: Array<{ name: string; class?: string; matched?: boolean; id?: string }>;
}

function useArmPedState(props: { ageYears?: number; sex?: string; initial?: Partial<ArmPedUiPatch> }) {
  const locale = useArmLang();
  const en = locale !== 'ru';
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
  const flags = useMemo(() => armPedSafetyFlags(ctx, en ? 'en' : 'ru'), [ctx, en]);
  const summary = useMemo(() => (en ? armPedSummaryEn(ctx) : armPedSummaryRu(ctx)), [ctx, en]);
  const honesty = useMemo(() => (en ? armPedHonestyLineEn(ctx) : armPedHonestyLine(ctx)), [ctx, en]);

  const addSubstance = () => {
    const raw = query.trim();
    if (!raw) return;
    const m = matchPharmaSubstance(raw);
    // В EN-режиме не показываем русское displayName из PHARMA_DB, если пользователь ввёл латиницу.
    const displayName = m.matched
      ? en && CYRILLIC_RE.test(m.displayName) && !CYRILLIC_RE.test(raw)
        ? raw
        : m.displayName
      : raw;
    setSubstances((prev) => [...prev, { name: displayName, class: m.class, matched: m.matched, id: m.id }]);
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
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const opts: Array<{ id: PedStatus; label: string }> = [
    { id: 'none', label: t('Не принимаю', 'Not taking') },
    { id: 'declared', label: t('Принимаю — указать', 'Taking — specify') },
    { id: 'declined', label: t('Не хочу отвечать', 'Prefer not to answer') },
  ];
  return (
    <div className="av2-row" role="group" aria-label={t('ПЭД-контекст: статус', 'PED context: status')}>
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
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  return (
    <div className="av2-stack" style={{ marginTop: 8 }}>
      <div className="av2-row">
        <input
          className="av2-input"
          style={{ flex: '1 1 200px' }}
          value={s.query}
          onChange={(e) => s.setQuery(e.target.value)}
          placeholder={t('Название вещества (поиск по фарма-базе)', 'Substance name (search the pharma database)')}
          aria-label={t('Название вещества', 'Substance name')}
        />
        <button type="button" className="av2-btn" onClick={s.addSubstance}>
          {t('Добавить', 'Add')}
        </button>
      </div>
      {s.substances.length ? (
        <ul>
          {s.substances.map((sub, i) => (
            <li key={`${sub.name}-${i}`} className="av2-row">
              <span>{armLocalize(locale, sub.name)}</span>
              <ArmBadge tone={sub.matched ? 'ok' : 'warn'}>
                {sub.matched ? sub.class || t('класс', 'class') : t('не распознано', 'not recognized')}
              </ArmBadge>
              <button
                type="button"
                className="av2-btn av2-btn-ghost"
                onClick={() => s.setSubstances((prev) => prev.filter((_, idx) => idx !== i))}
                aria-label={t(`Убрать ${armLocalize(locale, sub.name)}`, `Remove ${armLocalize(locale, sub.name)}`)}
              >
                {t('Убрать', 'Remove')}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="av2-sub">
          {t(
            'Вещества не указаны. Дозы в ARM не вводятся и не рассчитываются.',
            'No substances listed. ARM does not enter or calculate doses.',
          )}
        </p>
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
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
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
        <h3 className="av2-card-title">{t('Фарма-контекст', 'Pharma context')}</h3>
        <ArmNotice tone="warn">
          {t(
            'Возраст до 18 лет: ПЭД-контекст в планировщике недоступен. Обсудите тренировки и здоровье со специалистом; никакие препараты не рекомендуются.',
            'Under 18: PED context is unavailable in the planner. Discuss training and health with a specialist; no drugs are recommended.',
          )}
        </ArmNotice>
      </div>
    );
  }
  return (
    <div className="av2-card" data-arm="v2-ped-card">
      <h3 className="av2-card-title">{t('Фарма-контекст (необязательно)', 'Pharma context (optional)')}</h3>
      <p className="av2-sub">
        {t(
          'ARM не назначает препараты и не рассчитывает дозы. Контекст влияет только на тренировочные допущения/предупреждения.',
          'ARM does not prescribe drugs or calculate doses. The context only affects training assumptions/warnings.',
        )}
      </p>
      <PedStatusChooser status={s.status} onChange={s.setStatus} />
      {s.status === 'declined' ? <ArmNotice tone="info">{s.summary}</ArmNotice> : null}
      {s.status === 'declared' ? (
        <div className="av2-stack" style={{ marginTop: 8 }}>
          <div className="av2-row" role="group" aria-label={t('Фаза фарма-контекста', 'Pharma context phase')}>
            {PHASES.map((p) => (
              <button
                key={p.id}
                type="button"
                className="av2-chip"
                aria-pressed={s.phase === p.id}
                onClick={() => s.setPhase(p.id)}
              >
                {t(p.ru, p.en)}
              </button>
            ))}
          </div>
          <div className="av2-row" role="group" aria-label={t('Интенсивность (необязательно)', 'Intensity (optional)')}>
            {(
              [
                ['', 'Не указывать', 'Not specified'],
                ['mild', 'Мягкая', 'Mild'],
                ['moderate', 'Средняя', 'Moderate'],
                ['heavy', 'Высокая', 'High'],
              ] as const
            ).map(([id, labelRu, labelEn]) => (
              <button
                key={id}
                type="button"
                className="av2-chip"
                aria-pressed={s.intensity === id}
                onClick={() => s.setIntensity(id as any)}
              >
                {t(labelRu, labelEn)}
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
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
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
          <h3 className="av2-card-title">{t('ПЭД и фарма-контекст (Про)', 'PED and pharma context (Pro)')}</h3>
          <ArmNotice tone="warn">
            {t(
              'Возраст до 18 лет: ПЭД-контекст в планировщике недоступен. Обсудите тренировки и здоровье со специалистом; никакие препараты не рекомендуются.',
              'Under 18: PED context is unavailable in the planner. Discuss training and health with a specialist; no drugs are recommended.',
            )}
          </ArmNotice>
        </div>
      </div>
    );
  }
  return (
    <div data-arm="v2-ped-console">
      <div className="av2-card">
        <h3 className="av2-card-title">{t('ПЭД и фарма-контекст (Про)', 'PED and pharma context (Pro)')}</h3>
        <ArmNotice tone="warn">
          {t(
            'Безопасная интеграция: только чтение/контекст и существующие тренировочные эвристики. Дозы не вводятся, не рекомендуются и не рассчитываются. Офф-лейбл (off-label) — обсудите с врачом. Проверяйте WADA Prohibited List и правила WAF перед стартом.',
            'Safe integration: read-only/context and existing training heuristics only. Doses are not entered, recommended or calculated. Off-label use — discuss with a doctor. Check the WADA Prohibited List and WAF rules before starting.',
          )}
        </ArmNotice>
        <PedStatusChooser status={s.status} onChange={s.setStatus} />
        {s.status === 'declined' ? <ArmNotice tone="info">{s.summary}</ArmNotice> : null}
        {s.status === 'declared' ? (
          <div className="av2-stack" style={{ marginTop: 8 }}>
            <div className="av2-row" role="group" aria-label={t('Фаза фарма-контекста', 'Pharma context phase')}>
              {PHASES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="av2-chip"
                  aria-pressed={s.phase === p.id}
                  onClick={() => s.setPhase(p.id)}
                >
                  {t(p.ru, p.en)}
                </button>
              ))}
            </div>
            <div
              className="av2-row"
              role="group"
              aria-label={t('Интенсивность (необязательно)', 'Intensity (optional)')}
            >
              {(
                [
                  ['', 'Не указывать', 'Not specified'],
                  ['mild', 'Мягкая', 'Mild'],
                  ['moderate', 'Средняя', 'Moderate'],
                  ['heavy', 'Высокая', 'High'],
                ] as const
              ).map(([id, labelRu, labelEn]) => (
                <button
                  key={id}
                  type="button"
                  className="av2-chip"
                  aria-pressed={s.intensity === id}
                  onClick={() => s.setIntensity(id as any)}
                >
                  {t(labelRu, labelEn)}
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
                {t('Очистить ПЭД-данные', 'Clear PED data')}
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
            <strong>{t('Влияние на план:', 'Impact on plan:')}</strong> {t('фаза', 'phase')}{' '}
            {pedPhaseLabel(preview.effective.armPedPhase, locale, t('не указана', 'not specified'))};{' '}
            {t('существующий PED-буст', 'existing PED boost')}{' '}
            {preview.effective.pedBoostAllowed
              ? t('разрешён (только существующие эвристики, с пометкой)', 'allowed (existing heuristics only, flagged)')
              : t('отключён (×1.00)', 'disabled (×1.00)')}
            .
            {preview.appliedRules.length
              ? ` ${t('Правила', 'Rules')}: ${preview.appliedRules.map((r) => pedRuleLabel(r, locale)).join(', ')}.`
              : ''}
          </div>
        ) : null}
        {Array.isArray(s.ctx?.sources) && s.ctx.sources.length ? (
          <details>
            <summary className="av2-cap">{t('Источники и дата проверки', 'Sources and check date')}</summary>
            <ul className="av2-cap">
              {s.ctx.sources.map((src: any, i: number) => (
                <li key={i}>
                  {sourceLabel(src, locale)}
                  {src.pmid ? ` · PMID ${src.pmid}` : ''}
                  {src.doi ? ` · DOI ${src.doi}` : ''}
                  {src.url ? ` · ${src.url}` : ''}
                  {src.checkedAt ? ` · ${t('проверено', 'checked')} ${src.checkedAt}` : ''}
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
