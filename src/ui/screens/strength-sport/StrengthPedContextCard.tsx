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

const PHASE_OPTIONS: Array<{ id: StrengthSportPedPhase; label: string }> = [
  { id: 'none', label: 'Не принимаю' },
  { id: 'on_cycle', label: 'На курсе' },
  { id: 'pct', label: 'ПКТ' },
  { id: 'trt', label: 'ТЗТ (назначена врачом)' },
  { id: 'unknown', label: 'Не указывать' },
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

const NOTICE_KIND_RU: Record<StrengthSportPedNotice['kind'], string> = {
  info: 'информация',
  caution: 'внимание',
  red_flag: 'красный флаг',
  antidoping: 'антидопинг',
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
  border: '0.5px solid rgba(84,84,88,0.36)',
  borderRadius: 12,
  padding: '10px 12px',
  background: 'rgba(58,58,60,0.30)',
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
  const statusText = `ПЭД-контекст: объём не изменён (mrvMult = 1.00); дозы не назначаются; предупреждения: ${visibleNotices.length}; WADA ${ctx.wadaVersion}`;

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
        title="ПЭД-контекст"
        subtitle="предупреждения и безопасность · дозы не назначаются"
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
            <h3 style={headingStyle}>Фаза ПЭД-контекста</h3>
            <div role="group" aria-label="Фаза ПЭД-контекста" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div style={metaStyle}>Фаза — самооценка; она не меняет объём и не запрашивает дозировки.</div>
          </div>

          <div data-ss="ped-substances" style={boxStyle}>
            <h3 style={headingStyle}>Вещества из профиля</h3>
            {ctx.classifiedSubstances.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {ctx.classifiedSubstances.map((s) => (
                  <Badge key={s.name} style={{ fontSize: 13, padding: '6px 12px' }}>
                    {s.name} · {CLASS_RU[s.cls]}
                  </Badge>
                ))}
              </div>
            ) : (
              <div style={metaStyle}>Вещества из профиля не указаны — показаны общие предупреждения.</div>
            )}
            <div style={metaStyle}>из профиля; изменить — в профиле; дозировки не запрашиваются и не показываются</div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              data-ss="ped-contested"
              aria-pressed={localContested}
              aria-label="Соревнуюсь под антидопинговым контролем"
              onClick={toggleContested}
              style={{ ...(localContested ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
            >
              Соревнуюсь под антидопинговым контролем
            </button>
            <span style={metaStyle}>WADA {WADA_LIST_VERSION} · TUE/ADAMS — для соревнующихся</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 style={headingStyle}>Предупреждения ({visibleNotices.length})</h3>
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
                    {NOTICE_KIND_RU[n.kind]}
                  </Badge>
                  <Badge style={{ fontSize: 12, padding: '3px 8px' }}>уровень: {levelRu(n.evidence.level)}</Badge>
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>{n.body}</div>
                <div style={metaStyle}>Источник: {n.evidence.source}</div>
              </div>
            ))}
          </div>

          <div style={boxStyle}>
            <h3 style={headingStyle}>Красные флаги</h3>
            <button
              type="button"
              data-ss="ped-redflags"
              aria-expanded={flagsOpen}
              aria-controls={redFlagsListId}
              aria-label={flagsOpen ? 'Красные флаги: скрыть список' : 'Красные флаги: показать список'}
              onClick={() => setFlagsOpen((o) => !o)}
              style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
            >
              {flagsOpen
                ? 'Скрыть красные флаги'
                : `Показать красные флаги${ctx.redFlags.length > 0 ? ` (${ctx.redFlags.length})` : ''}`}
            </button>
            {flagsOpen && (
              <div
                id={redFlagsListId}
                data-ss="ped-redflags-list"
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div style={metaStyle}>
                  Это не диагностика; обратитесь к врачу или за экстренной помощью; не корректируйте тренировку и
                  препараты самостоятельно.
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
                          {ACTION_RU[rf.action]}
                        </Badge>
                      </div>
                      <div style={{ fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>{rf.symptoms}</div>
                      <div style={metaStyle}>Источник: {rf.source}</div>
                    </div>
                  ))
                ) : (
                  <div style={metaStyle}>
                    Для текущего контекста специфические ПЭД-красные флаги не показаны; общие признаки — в
                    предупреждении PED-R16.
                  </div>
                )}
              </div>
            )}
          </div>

          <div data-ss="ped-antidoping" style={boxStyle}>
            <h3 style={headingStyle}>Антидопинг · WADA {WADA_LIST_VERSION}</h3>
            {localContested ? (
              <>
                <InfoBanner tone="info" live={false}>
                  Соревнуетесь под антидопинговым контролем: проверьте статус каждого вещества и добавки по Запрещённому
                  списку WADA 2026 и в своей антидопинговой организации (ADO). При медицинской необходимости
                  запрещённого препарата требуется TUE; WADA не принимает заявки от атлетов — её подаёт врач через
                  ADO/ADAMS.
                </InfoBanner>
                <div style={metaStyle}>
                  Запрещённый список WADA {WADA_LIST_VERSION} · проверено {WADA_CHECKED_DATE_RU} · проверяйте актуальную
                  версию и свою ADO.
                </div>
                <div style={metaStyle}>
                  Классы WADA 2026: S1.1 (ААС), S1.2 (SARMs), S2.2.1 (ХГЧ), S2.2.4 (секретагоги GH), S2.3 (факторы
                  роста), S4.1 (ИА), S4.2 (SERM), S4.4 (инсулины), M1 (манипуляции с кровью), S6 (стимуляторы в
                  соревновательный период), P1 (бета-блокаторы в отдельных видах).
                </div>
              </>
            ) : (
              <div style={metaStyle}>
                Соревнуетесь под антидопинговым контролем? Отметьте переключатель выше — покажем WADA 2026, TUE и ADAMS.
              </div>
            )}
          </div>

          {!compactMode && (
            <div data-ss="ped-supplements-block" style={boxStyle}>
              <h3 style={headingStyle}>Добавки: образовательный справочник</h3>
              <button
                type="button"
                data-ss="ped-supplements"
                aria-expanded={supplementsOpen}
                aria-controls={supplementsListId}
                aria-label={supplementsOpen ? 'Добавки: скрыть справочник' : 'Добавки: показать справочник'}
                onClick={() => setSupplementsOpen((o) => !o)}
                style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
              >
                {supplementsOpen
                  ? 'Скрыть справочник добавок'
                  : `Показать справочник добавок (${ctx.supplements.length})`}
              </button>
              {supplementsOpen && (
                <div
                  id={supplementsListId}
                  data-ss="ped-supplements-list"
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div style={metaStyle}>
                    Дозы — из источников; не персональная рекомендация. Железо и витамин D — только при подтверждённом
                    дефиците и через врача.
                  </div>
                  {ctx.supplements.map((s) => (
                    <div
                      key={s.id}
                      data-ss="ped-supplement-item"
                      data-supplement={s.id}
                      style={{
                        borderTop: '0.5px solid rgba(255,255,255,0.08)',
                        paddingTop: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 13, color: TEXT_1 }}>{s.name}</span>
                        <Badge style={{ fontSize: 12, padding: '3px 8px' }}>уровень: {levelRu(s.level)}</Badge>
                      </div>
                      <div style={{ fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>{s.effect}</div>
                      {s.doseFromSource && (
                        <div style={{ fontSize: 12, lineHeight: 1.45, color: TEXT_2 }}>{s.doseFromSource}</div>
                      )}
                      <div style={metaStyle}>Ограничения: {s.limits}</div>
                      <div style={metaStyle}>WADA: {s.wada}</div>
                      <div style={metaStyle}>Источник: {s.source}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div data-ss="ped-disclaimer" style={{ ...boxStyle, fontSize: 13, lineHeight: 1.5, color: TEXT_2 }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: TEXT_1 }}>Дисклеймер</div>
            <div>{ctx.disclaimer.full}</div>
          </div>

          {onOpenPharma && (
            <div>
              <button
                type="button"
                data-ss="ped-open-pharma"
                aria-label="Открыть раздел Фарма"
                onClick={onOpenPharma}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                Открыть раздел Фарма
              </button>
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
};

export default StrengthPedContextCard;
