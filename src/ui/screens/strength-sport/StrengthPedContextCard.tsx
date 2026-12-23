/**
 * StrengthPedContextCard.tsx — карточка «ПЭД-контекст» силового планировщика (W6, PED-3/5/6).
 *
 * Только отображение и самооценка фазы/антидопингового статуса: названия веществ из
 * профиля показываются read-only (без полей ввода и дозировок), объём не меняется
 * (`mrvMult = 1.00`), решения по препаратам — только с врачом. Источники, предупреждения,
 * красные флаги, WADA 2026 и БАД-справочник берутся из strength-sport-ped-context.engine.
 *
 * Kit-контролы StrengthUI (SectionCard/Badge/InfoBanner/BTN_SMALL/CHIP), без нативных
 * селектов/чекбоксов и враждебных API; цели ≥44px, type="button", aria-pressed/aria-expanded.
 */
import React from 'react';
import {
  WADA_CHECKED_AT,
  WADA_LIST_VERSION,
  buildStrengthSportPedContext,
  type StrengthSportPedEvidenceRef,
  type StrengthSportPedNotice,
  type StrengthSportPedPhase,
  type StrengthSportPedRedFlag,
  type StrengthSportPedSubstanceClass,
} from '../../../engines/strength-sport/strength-sport-ped-context.engine';
import { SectionCard, Badge, InfoBanner, BTN_SMALL, CHIP, CHIP_ACTIVE, TEXT_1, TEXT_2 } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface StrengthPedContextCardProps {
  /** Только названия из профиля (read-only, без полей ввода/доз). */
  substances?: string[];
  phase?: StrengthSportPedPhase;
  contested?: boolean;
  workMode?: 'quick' | 'normal' | 'pro';
  onPhaseChange?: (phase: StrengthSportPedPhase) => void;
  onContestedChange?: (v: boolean) => void;
  onOpenPharma?: () => void;
  defaultOpen?: boolean;
  compact?: boolean;
}

const PHASE_OPTIONS: Array<{ id: StrengthSportPedPhase; label: string; labelEn: string }> = [
  { id: 'none', label: 'Не принимаю', labelEn: 'Not taking' },
  { id: 'on_cycle', label: 'На курсе', labelEn: 'On cycle' },
  { id: 'pct', label: 'ПКТ', labelEn: 'PCT' },
  { id: 'trt', label: 'ТЗТ (назначена врачом)', labelEn: 'TRT (prescribed by a doctor)' },
  { id: 'unknown', label: 'Не указывать', labelEn: 'Prefer not to say' },
];

const VALID_PHASES: StrengthSportPedPhase[] = ['none', 'on_cycle', 'pct', 'trt', 'unknown'];

function normalizePhase(value: unknown): StrengthSportPedPhase {
  return typeof value === 'string' && (VALID_PHASES as string[]).includes(value)
    ? (value as StrengthSportPedPhase)
    : 'unknown';
}

const LEVEL_RU: Record<string, string> = {
  high: 'высокий',
  moderate: 'средний',
  low: 'низкий',
  very_low: 'очень низкий',
  none: 'нет данных',
  norm: 'экспертное/правила',
  expert: 'экспертное',
  heuristic: 'эвристика',
};

function levelRu(level: StrengthSportPedEvidenceRef['level'] | string): string {
  return LEVEL_RU[level] ?? 'нет данных';
}

const LEVEL_EN: Record<string, string> = {
  high: 'high',
  moderate: 'moderate',
  low: 'low',
  very_low: 'very low',
  none: 'no data',
  norm: 'expert/rules',
  expert: 'expert',
  heuristic: 'heuristic',
};

const CLASS_RU: Record<StrengthSportPedSubstanceClass, string> = {
  aas: 'ААС',
  sarm: 'SARMs',
  peptide_gh: 'GH/пептиды',
  insulin: 'инсулин',
  pct_serum: 'SERM',
  pct_ai: 'ИА',
  pct_hcg: 'ХГЧ',
  pct_dopamine: 'дофаминовый агонист',
  supplement: 'добавка',
  unknown: 'нет данных',
};

const CLASS_EN: Record<StrengthSportPedSubstanceClass, string> = {
  aas: 'AAS',
  sarm: 'SARMs',
  peptide_gh: 'GH/peptides',
  insulin: 'insulin',
  pct_serum: 'SERM',
  pct_ai: 'AI',
  pct_hcg: 'hCG',
  pct_dopamine: 'dopamine agonist',
  supplement: 'supplement',
  unknown: 'no data',
};

const NOTICE_KIND_RU: Record<StrengthSportPedNotice['kind'], string> = {
  info: 'информация',
  caution: 'внимание',
  red_flag: 'красный флаг',
  antidoping: 'антидопинг',
};

const NOTICE_KIND_EN: Record<StrengthSportPedNotice['kind'], string> = {
  info: 'info',
  caution: 'caution',
  red_flag: 'red flag',
  antidoping: 'antidoping',
};

const NOTICE_TONE: Record<StrengthSportPedNotice['kind'], string> = {
  info: 'var(--ss-info, #64d2ff)',
  caution: 'var(--ss-warn, #ff9f0a)',
  red_flag: 'var(--ss-danger, #ff4757)',
  antidoping: 'var(--ss-info, #64d2ff)',
};

const ACTION_RU: Record<StrengthSportPedRedFlag['action'], string> = {
  emergency: 'Немедленно',
  urgent: 'Срочно',
  planned: 'Планово, но не откладывать',
};

const ACTION_EN: Record<StrengthSportPedRedFlag['action'], string> = {
  emergency: 'Immediately',
  urgent: 'Urgent',
  planned: 'Planned, but do not delay',
};

const ACTION_TONE: Record<StrengthSportPedRedFlag['action'], string> = {
  emergency: 'var(--ss-danger, #ff4757)',
  urgent: 'var(--ss-warn, #ff9f0a)',
  planned: 'var(--ss-info, #64d2ff)',
};

const WADA_CHECKED_DATE_RU = WADA_CHECKED_AT.split('-').reverse().join('.');

const bodyStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  fontSize: 13,
  lineHeight: 1.5,
  color: TEXT_2,
};

const boxStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '10px 12px',
  background: 'var(--surface-2, #181d26)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const headingStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 14,
  fontWeight: 700,
  color: TEXT_1,
  lineHeight: 1.35,
};

const metaStyle: React.CSSProperties = {
  fontSize: 12,
  lineHeight: 1.45,
  color: TEXT_2,
};

export const StrengthPedContextCard: React.FC<StrengthPedContextCardProps> = ({
  substances,
  phase,
  contested,
  workMode,
  onPhaseChange,
  onContestedChange,
  onOpenPharma,
  defaultOpen = true,
  compact = false,
}) => {
  const { L } = useSsT();
  const [localPhase, setLocalPhase] = React.useState<StrengthSportPedPhase>(() => normalizePhase(phase));
  const [localContested, setLocalContested] = React.useState<boolean>(contested === true);
  const [flagsOpen, setFlagsOpen] = React.useState(false);
  const uid = React.useId();
  const redFlagsListId = `ped-redflags-list-${uid}`;
  const supplementsListId = `ped-supplements-list-${uid}`;
  const [supplementsOpen, setSupplementsOpen] = React.useState(false);

  React.useEffect(() => {
    if (phase !== undefined) setLocalPhase(normalizePhase(phase));
  }, [phase]);
  React.useEffect(() => {
    if (contested !== undefined) setLocalContested(contested === true);
  }, [contested]);

  const ctx = React.useMemo(
    () =>
      buildStrengthSportPedContext({
        substances,
        phase: localPhase,
        contested: localContested,
      }),
    [substances, localPhase, localContested],
  );
  const visibleNotices = React.useMemo(() => ctx.notices.filter((n) => n.id !== 'PED-R17'), [ctx]);
  const compactMode = compact === true || workMode === 'quick';
  const levelText = (level: StrengthSportPedEvidenceRef['level'] | string): string =>
    L(levelRu(level), LEVEL_EN[String(level)] ?? 'no data');
  const statusText = L(
    `ПЭД-контекст: объём не изменён (mrvMult = 1.00); дозы не назначаются; предупреждения: ${visibleNotices.length}; WADA ${ctx.wadaVersion}`,
    `PED context: volume unchanged (mrvMult = 1.00); doses are not prescribed; warnings: ${visibleNotices.length}; WADA ${ctx.wadaVersion}`,
  );

  const pickPhase = (next: StrengthSportPedPhase) => {
    setLocalPhase(next);
    onPhaseChange?.(next);
  };
  const toggleContested = () => {
    const next = !localContested;
    setLocalContested(next);
    onContestedChange?.(next);
  };

  return (
    <div
      data-ss="ped-context"
      data-phase={localPhase}
      data-contested={localContested ? 'true' : 'false'}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <SectionCard
        title={L('ПЭД-контекст', 'PED context')}
        subtitle={L(
          'предупреждения и безопасность · дозы не назначаются',
          'warnings and safety · doses are not prescribed',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={statusText}
      >
        <div style={bodyStyle}>
          <div
            data-ss="ped-status"
            role="status"
            aria-live="polite"
            style={{
              ...boxStyle,
              borderLeft: '3px solid var(--ss-info, #64d2ff)',
              fontSize: 13,
              fontWeight: 600,
              color: TEXT_1,
            }}
          >
            {statusText}
          </div>

          <div style={boxStyle}>
            <h3 style={headingStyle}>{L('Фаза ПЭД-контекста', 'PED context phase')}</h3>
            <div
              role="group"
              aria-label={L('Фаза ПЭД-контекста', 'PED context phase')}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
            >
              {PHASE_OPTIONS.map((opt) => {
                const active = localPhase === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-ss={`ped-phase-${opt.id}`}
                    data-phase={opt.id}
                    aria-pressed={active}
                    onClick={() => pickPhase(opt.id)}
                    style={{ ...(active ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                  >
                    {L(opt.label, opt.labelEn)}
                  </button>
                );
              })}
            </div>
            <div style={metaStyle}>
              {L(
                'Фаза — самооценка; она не меняет объём и не запрашивает дозировки.',
                'The phase is self-reported; it does not change volume and does not request doses.',
              )}
            </div>
          </div>

          <div data-ss="ped-substances" style={boxStyle}>
            <h3 style={headingStyle}>{L('Вещества из профиля', 'Substances from profile')}</h3>
            {ctx.classifiedSubstances.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {ctx.classifiedSubstances.map((s) => (
                  <Badge key={s.name} style={{ fontSize: 13, padding: '6px 12px' }}>
                    {s.name} · {L(CLASS_RU[s.cls], CLASS_EN[s.cls])}
                  </Badge>
                ))}
              </div>
            ) : (
              <div style={metaStyle}>
                {L(
                  'Вещества из профиля не указаны — показаны общие предупреждения.',
                  'No substances specified in the profile — general warnings are shown.',
                )}
              </div>
            )}
            <div style={metaStyle}>
              {L(
                'из профиля; изменить — в профиле; дозировки не запрашиваются и не показываются',
                'from the profile; edit in the profile; doses are neither requested nor shown',
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              data-ss="ped-contested"
              aria-pressed={localContested}
              aria-label={L('Соревнуюсь под антидопинговым контролем', 'I compete under antidoping control')}
              onClick={toggleContested}
              style={{ ...(localContested ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
            >
              {L('Соревнуюсь под антидопинговым контролем', 'I compete under antidoping control')}
            </button>
            <span style={metaStyle}>
              {L(
                `WADA ${WADA_LIST_VERSION} · TUE/ADAMS — для соревнующихся`,
                `WADA ${WADA_LIST_VERSION} · TUE/ADAMS — for competing athletes`,
              )}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 style={headingStyle}>
              {L(`Предупреждения (${visibleNotices.length})`, `Warnings (${visibleNotices.length})`)}
            </h3>
            {visibleNotices.map((n) => (
              <div
                key={n.id}
                data-ss={`ped-notice-${n.id}`}
                data-kind={n.kind}
                style={{ ...boxStyle, borderLeft: `3px solid ${NOTICE_TONE[n.kind]}` }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: 14, color: TEXT_1 }}>{n.title}</span>
                  <Badge style={{ fontSize: 12, padding: '3px 8px', color: NOTICE_TONE[n.kind] }}>
                    {L(NOTICE_KIND_RU[n.kind], NOTICE_KIND_EN[n.kind])}
                  </Badge>
                  <Badge style={{ fontSize: 12, padding: '3px 8px' }}>
                    {L('уровень:', 'level:')} {levelText(n.evidence.level)}
                  </Badge>
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>{n.body}</div>
                <div style={metaStyle}>
                  {L('Источник:', 'Source:')} {n.evidence.source}
                </div>
              </div>
            ))}
          </div>

          <div style={boxStyle}>
            <h3 style={headingStyle}>{L('Красные флаги', 'Red flags')}</h3>
            <button
              type="button"
              data-ss="ped-redflags"
              aria-expanded={flagsOpen}
              aria-controls={redFlagsListId}
              aria-label={
                flagsOpen
                  ? L('Красные флаги: скрыть список', 'Red flags: hide list')
                  : L('Красные флаги: показать список', 'Red flags: show list')
              }
              onClick={() => setFlagsOpen((o) => !o)}
              style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
            >
              {flagsOpen
                ? L('Скрыть красные флаги', 'Hide red flags')
                : L(
                    `Показать красные флаги${ctx.redFlags.length > 0 ? ` (${ctx.redFlags.length})` : ''}`,
                    `Show red flags${ctx.redFlags.length > 0 ? ` (${ctx.redFlags.length})` : ''}`,
                  )}
            </button>
            {flagsOpen && (
              <div
                id={redFlagsListId}
                data-ss="ped-redflags-list"
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div style={metaStyle}>
                  {L(
                    'Это не диагностика; обратитесь к врачу или за экстренной помощью; не корректируйте тренировку и препараты самостоятельно.',
                    'This is not a diagnosis; consult a doctor or seek emergency care; do not adjust training or medications on your own.',
                  )}
                </div>
                {ctx.redFlags.length > 0 ? (
                  ctx.redFlags.map((rf) => (
                    <div
                      key={rf.id}
                      data-ss="ped-redflag-item"
                      data-flag={rf.id}
                      style={{
                        borderLeft: `3px solid ${ACTION_TONE[rf.action]}`,
                        paddingLeft: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <Badge style={{ fontSize: 12, padding: '3px 8px', color: ACTION_TONE[rf.action] }}>
                          {L(ACTION_RU[rf.action], ACTION_EN[rf.action])}
                        </Badge>
                      </div>
                      <div style={{ fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>{rf.symptoms}</div>
                      <div style={metaStyle}>
                        {L('Источник:', 'Source:')} {rf.source}
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={metaStyle}>
                    {L(
                      'Для текущего контекста специфические ПЭД-красные флаги не показаны; общие признаки — в предупреждении PED-R16.',
                      'No specific PED red flags are shown for the current context; general signs are in warning PED-R16.',
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div data-ss="ped-antidoping" style={boxStyle}>
            <h3 style={headingStyle}>
              {L(`Антидопинг · WADA ${WADA_LIST_VERSION}`, `Antidoping · WADA ${WADA_LIST_VERSION}`)}
            </h3>
            {localContested ? (
              <>
                <InfoBanner tone="info" live={false}>
                  {L(
                    'Соревнуетесь под антидопинговым контролем: проверьте статус каждого вещества и добавки по Запрещённому списку WADA 2026 и в своей антидопинговой организации (ADO). При медицинской необходимости запрещённого препарата требуется TUE; WADA не принимает заявки от атлетов — её подаёт врач через ADO/ADAMS.',
                    'You compete under antidoping control: check the status of each substance and supplement against the WADA 2026 Prohibited List and with your anti-doping organization (ADO). A TUE is required if a prohibited medication is medically necessary; WADA does not accept applications from athletes — a doctor submits it via ADO/ADAMS.',
                  )}
                </InfoBanner>
                <div style={metaStyle}>
                  {L(
                    `Запрещённый список WADA ${WADA_LIST_VERSION} · проверено ${WADA_CHECKED_DATE_RU} · проверяйте актуальную версию и свою ADO.`,
                    `WADA ${WADA_LIST_VERSION} Prohibited List · checked ${WADA_CHECKED_DATE_RU} · verify the current version and your ADO.`,
                  )}
                </div>
                <div style={metaStyle}>
                  {L(
                    'Классы WADA 2026: S1.1 (ААС), S1.2 (SARMs), S2.2.1 (ХГЧ), S2.2.4 (секретагоги GH), S2.3 (факторы роста), S4.1 (ИА), S4.2 (SERM), S4.4 (инсулины), M1 (манипуляции с кровью), S6 (стимуляторы в соревновательный период), P1 (бета-блокаторы в отдельных видах).',
                    'WADA 2026 classes: S1.1 (AAS), S1.2 (SARMs), S2.2.1 (hCG), S2.2.4 (GH secretagogues), S2.3 (growth factors), S4.1 (AI), S4.2 (SERM), S4.4 (insulins), M1 (blood manipulation), S6 (stimulants in competition), P1 (beta-blockers in some sports).',
                  )}
                </div>
              </>
            ) : (
              <div style={metaStyle}>
                {L(
                  'Соревнуетесь под антидопинговым контролем? Отметьте переключатель выше — покажем WADA 2026, TUE и ADAMS.',
                  'Compete under antidoping control? Toggle the switch above — we will show WADA 2026, TUE and ADAMS.',
                )}
              </div>
            )}
          </div>

          {!compactMode && (
            <div data-ss="ped-supplements-block" style={boxStyle}>
              <h3 style={headingStyle}>
                {L('Добавки: образовательный справочник', 'Supplements: educational reference')}
              </h3>
              <button
                type="button"
                data-ss="ped-supplements"
                aria-expanded={supplementsOpen}
                aria-controls={supplementsListId}
                aria-label={
                  supplementsOpen
                    ? L('Добавки: скрыть справочник', 'Supplements: hide reference')
                    : L('Добавки: показать справочник', 'Supplements: show reference')
                }
                onClick={() => setSupplementsOpen((o) => !o)}
                style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
              >
                {supplementsOpen
                  ? L('Скрыть справочник добавок', 'Hide supplement reference')
                  : L(
                      `Показать справочник добавок (${ctx.supplements.length})`,
                      `Show supplement reference (${ctx.supplements.length})`,
                    )}
              </button>
              {supplementsOpen && (
                <div
                  id={supplementsListId}
                  data-ss="ped-supplements-list"
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div style={metaStyle}>
                    {L(
                      'Дозы — из источников; не персональная рекомендация. Железо и витамин D — только при подтверждённом дефиците и через врача.',
                      'Doses are from sources; not a personal recommendation. Iron and vitamin D — only with a confirmed deficiency and via a doctor.',
                    )}
                  </div>
                  {ctx.supplements.map((s) => (
                    <div
                      key={s.id}
                      data-ss="ped-supplement-item"
                      data-supplement={s.id}
                      style={{
                        borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        paddingTop: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 13, color: TEXT_1 }}>{s.name}</span>
                        <Badge style={{ fontSize: 12, padding: '3px 8px' }}>
                          {L('уровень:', 'level:')} {levelText(s.level)}
                        </Badge>
                      </div>
                      <div style={{ fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>{s.effect}</div>
                      {s.doseFromSource && (
                        <div style={{ fontSize: 12, lineHeight: 1.45, color: TEXT_2 }}>{s.doseFromSource}</div>
                      )}
                      <div style={metaStyle}>
                        {L('Ограничения:', 'Limits:')} {s.limits}
                      </div>
                      <div style={metaStyle}>WADA: {s.wada}</div>
                      <div style={metaStyle}>
                        {L('Источник:', 'Source:')} {s.source}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div data-ss="ped-disclaimer" style={{ ...boxStyle, fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: TEXT_1 }}>{L('Дисклеймер', 'Disclaimer')}</div>
            <div>{ctx.disclaimer.full}</div>
          </div>

          {onOpenPharma && (
            <div>
              <button
                type="button"
                data-ss="ped-open-pharma"
                aria-label={L('Открыть раздел Фарма', 'Open Pharma section')}
                onClick={onOpenPharma}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('Открыть раздел Фарма', 'Open Pharma section')}
              </button>
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
};

export default StrengthPedContextCard;
