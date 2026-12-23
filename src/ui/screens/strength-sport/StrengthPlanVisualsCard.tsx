/**
 * StrengthPlanVisualsCard.tsx — визуальные карточки плана ТА/стронга (W8A, PAR-5/TP-C-08).
 *
 * Только факты из плана, без пересчётов и новых порогов:
 *  - полоса фаз/объёма по неделям (plan.weeksData: номер, фаза/phaseTitle, бейджи
 *    deload/taper/volumeTag, totalSets/totalTonnage как есть, ширина полосы = totalSets/max);
 *  - advisory «Готовность/усталость» из plan.autoregulation (level/flags/advice/note/source,
 *    теги доказательности через evidenceTagText); без autoregulation — честное «нет данных».
 *
 * Kit-контролы StrengthUI (SectionCard/Badge), без raw accent-hex, без нативных
 * select/checkbox и враждебных API; вход не мутируется.
 */
import React from 'react';
import type {
  StrengthSportEvidenceTag,
  StrengthSportPlan,
  StrengthSportWeek,
} from '../../../engines/strength-sport/strength-sport.types';
import { EVIDENCE_LEVEL_RU, evidenceTagText } from '../../../engines/strength-sport/strength-sport-evidence';
import {
  ACCENT,
  ACCENT_HYBRID,
  ACCENT_STRONG,
  Badge,
  PHASE_RU,
  ruLabel,
  SectionCard,
  TEXT_1,
  TEXT_2,
  TEXT_3,
} from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export const PLAN_VISUALS_DISCLAIMER = 'Данные из недель плана (сеты/тоннаж); визуализация — не рекомендация.';

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  peaking: 'Peak',
  deload: 'Deload',
  transition: 'Transition',
  taper: 'Taper',
  integration: 'Integration',
};

const EVIDENCE_LEVEL_EN: Record<string, string> = {
  high: 'high',
  moderate: 'moderate',
  low: 'low',
  very_low: 'very low',
  expert: 'expert/rules',
  heuristic: 'heuristic',
};

const MAX_VISUAL_WEEKS = 16;

const READINESS_LEVEL_RU: Record<string, string> = {
  ok: 'ok',
  caution: 'внимание',
  high: 'высокая',
};

const READINESS_LEVEL_EN: Record<string, string> = {
  ok: 'ok',
  caution: 'caution',
  high: 'high',
};

const READINESS_LEVEL_COLOR: Record<string, string> = {
  ok: 'var(--ss-success, var(--accent))',
  caution: `var(--ss-warn, ${ACCENT_STRONG})`,
  high: `var(--ss-danger, ${ACCENT_STRONG})`,
};

const VOLUME_TAG_RU: Record<string, string> = {
  high: 'высокая',
  base: 'базовая',
  low: 'низкая',
};

const MODE_BAR_COLOR: Record<string, string> = {
  weightlifting: `var(--ss-wl, ${ACCENT})`,
  strongman: `var(--ss-strong, ${ACCENT_STRONG})`,
  hybrid: `var(--ss-hybrid, ${ACCENT_HYBRID})`,
};

const DELOAD_BADGE = {
  color: `var(--ss-warn, ${ACCENT_STRONG})`,
  bg: 'var(--ss-warn-soft, rgba(255, 159, 10, 0.12))',
  border: 'var(--ss-warn-border, rgba(255, 159, 10, 0.35))',
} as const;

const TAPER_BADGE = {
  color: `var(--ss-info, ${ACCENT_HYBRID})`,
  bg: 'var(--ss-info-soft, rgba(100, 210, 255, 0.12))',
  border: 'var(--ss-info-border, rgba(100, 210, 255, 0.35))',
} as const;

const VOLUME_HIGH_BADGE = {
  color: `var(--ss-success, ${ACCENT})`,
  bg: 'var(--ss-success-soft, rgba(48, 209, 88, 0.12))',
  border: 'var(--ss-success-border, rgba(48, 209, 88, 0.35))',
} as const;

const VOLUME_BASE_BADGE = {
  color: TEXT_1,
  bg: 'var(--ss-neutral-soft, rgba(255, 255, 255, 0.06))',
  border: 'var(--ss-neutral-border, rgba(255, 255, 255, 0.12))',
} as const;

const VOLUME_LOW_BADGE = DELOAD_BADGE;

const badgeCompact: React.CSSProperties = { fontSize: 12, padding: '3px 8px', borderRadius: 12 };

const bodyStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  fontSize: 13,
  lineHeight: 1.45,
  color: TEXT_2,
  minWidth: 0,
};

const partStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  minWidth: 0,
};

const headingStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 14,
  fontWeight: 700,
  color: TEXT_1,
  lineHeight: 1.35,
};

const weekListStyle: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  minWidth: 0,
};

const weekRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: '8px 10px',
  borderRadius: 12,
  background: 'var(--ss-neutral-soft, rgba(255, 255, 255, 0.04))',
  border: '0.5px solid var(--ss-neutral-border, rgba(255, 255, 255, 0.10))',
  minWidth: 0,
};

const weekHeadStyle: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 6,
  minWidth: 0,
};

const weekNoStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 800,
  color: TEXT_1,
  fontVariantNumeric: 'tabular-nums',
};

const weekPhaseStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  color: TEXT_1,
  overflowWrap: 'anywhere',
  minWidth: 0,
};

const badgeWrapStyle: React.CSSProperties = {
  display: 'inline-flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 4,
  minWidth: 0,
};

const weekMetaStyle: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 10,
  fontSize: 12,
  color: TEXT_2,
  lineHeight: 1.45,
  fontVariantNumeric: 'tabular-nums',
};

const barTrackStyle: React.CSSProperties = {
  height: 8,
  minHeight: 8,
  borderRadius: 4,
  overflow: 'hidden',
  background: 'var(--ss-neutral-soft, rgba(255, 255, 255, 0.08))',
  width: '100%',
};

const noteStyle: React.CSSProperties = {
  fontSize: 12,
  color: TEXT_3,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
};

const emptyStyle: React.CSSProperties = {
  fontSize: 12.5,
  color: TEXT_2,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
};

const readinessBoxStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: '8px 10px',
  borderRadius: 12,
  background: 'var(--ss-neutral-soft, rgba(255, 255, 255, 0.04))',
  border: '0.5px solid var(--ss-neutral-border, rgba(255, 255, 255, 0.10))',
  minWidth: 0,
};

const readinessListStyle: React.CSSProperties = {
  margin: 0,
  paddingLeft: 18,
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  fontSize: 12.5,
  color: TEXT_2,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
};

const readinessLabelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: TEXT_3,
  lineHeight: 1.4,
};

const evidenceListStyle: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  minWidth: 0,
};

const evidenceRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  padding: '6px 8px',
  borderRadius: 10,
  background: 'var(--ss-neutral-soft, rgba(255, 255, 255, 0.03))',
  border: '0.5px solid var(--ss-neutral-border, rgba(255, 255, 255, 0.08))',
  minWidth: 0,
};

const evidenceTextStyle: React.CSSProperties = {
  fontSize: 12,
  color: TEXT_2,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
};

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
}

function evidenceLevelRu(level: StrengthSportEvidenceTag['level'] | string): string {
  return (EVIDENCE_LEVEL_RU as Record<string, string>)[level] ?? String(level);
}

function evidenceEntriesFor(plan: StrengthSportPlan): Array<[string, StrengthSportEvidenceTag]> {
  const ev = plan?.autoregulation?.evidence;
  if (!ev || typeof ev !== 'object') return [];
  const out: Array<[string, StrengthSportEvidenceTag]> = [];
  for (const [key, rawTag] of Object.entries(ev)) {
    if (!rawTag || typeof rawTag !== 'object') continue;
    const tag = rawTag as Partial<StrengthSportEvidenceTag>;
    if (typeof tag.source !== 'string' || typeof tag.design !== 'string' || typeof tag.level !== 'string') continue;
    out.push([key, tag as StrengthSportEvidenceTag]);
  }
  return out;
}

function evidenceTextSafe(tag: StrengthSportEvidenceTag, L: (ru: string, en?: string) => string): string {
  try {
    return evidenceTagText(tag);
  } catch {
    return L(
      `${tag.source} · ${tag.design} · уровень: ${evidenceLevelRu(tag.level)}`,
      `${tag.source} · ${tag.design} · level: ${EVIDENCE_LEVEL_EN[tag.level] ?? String(tag.level)}`,
    );
  }
}

function volumeBadge(tag: StrengthSportWeek['volumeTag'], L: (ru: string, en?: string) => string) {
  if (tag === 'high') return { label: L(VOLUME_TAG_RU.high, 'high'), tone: VOLUME_HIGH_BADGE };
  if (tag === 'low') return { label: L(VOLUME_TAG_RU.low, 'low'), tone: VOLUME_LOW_BADGE };
  if (tag === 'base') return { label: L(VOLUME_TAG_RU.base, 'base'), tone: VOLUME_BASE_BADGE };
  return null;
}

export interface StrengthPlanVisualsCardProps {
  plan: StrengthSportPlan;
  defaultOpen?: boolean;
}

export const StrengthPlanVisualsCard: React.FC<StrengthPlanVisualsCardProps> = ({ plan, defaultOpen = false }) => {
  const { L } = useSsT();
  const allWeeks: StrengthSportWeek[] = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const weeks = allWeeks.slice(0, MAX_VISUAL_WEEKS);
  const maxSets = weeks.reduce((max, wk) => {
    const sets = finiteOrNull(wk?.totalSets);
    return sets != null && sets > max ? sets : max;
  }, 0);
  const planMode = plan?.mode ?? 'weightlifting';
  const barColor = MODE_BAR_COLOR[planMode] ?? MODE_BAR_COLOR.weightlifting;

  const auto = plan?.autoregulation;
  const autoLevelLabel = auto
    ? L(READINESS_LEVEL_RU[auto.level] ?? String(auto.level), READINESS_LEVEL_EN[auto.level] ?? String(auto.level))
    : null;
  const autoLevelColor = auto ? (READINESS_LEVEL_COLOR[auto.level] ?? TEXT_2) : TEXT_2;
  const autoFlags = textList(auto?.flags);
  const autoAdvice = textList(auto?.advice);
  const autoNote = typeof auto?.note === 'string' && auto.note.trim() ? auto.note.trim() : '';
  const autoSource = typeof auto?.source === 'string' && auto.source.trim() ? auto.source.trim() : '';
  const autoEvidence = evidenceEntriesFor(plan);

  const summary = L(
    `${weeks.length} нед · готовность: ${auto ? autoLevelLabel : 'нет данных'}`,
    `${weeks.length} wk · readiness: ${auto ? autoLevelLabel : 'no data'}`,
  );

  return (
    <div
      data-ss="plan-visuals"
      data-mode={planMode}
      style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}
    >
      <SectionCard
        title={L('Фазы и объём · готовность', 'Phases and volume · readiness')}
        subtitle={L(
          'недели плана: фазы, сеты, тоннаж · авторегуляция (advisory)',
          'plan weeks: phases, sets, tonnage · autoregulation (advisory)',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={summary}
      >
        <div style={bodyStyle}>
          <section
            data-ss="plan-visuals-weeks-section"
            aria-label={L('Фазы и объём по неделям', 'Phases and volume by week')}
            style={partStyle}
          >
            <h3 style={headingStyle}>{L('Фазы и объём по неделям', 'Phases and volume by week')}</h3>
            {weeks.length > 0 ? (
              <ul
                data-ss="plan-visuals-weeks"
                aria-label={L('Недели плана: фаза, объём, сеты, тоннаж', 'Plan weeks: phase, volume, sets, tonnage')}
                style={weekListStyle}
              >
                {weeks.map((wk, idx) => {
                  const sets = finiteOrNull(wk?.totalSets);
                  const tonnage = finiteOrNull(wk?.totalTonnage);
                  const pct = maxSets > 0 && sets != null && sets > 0 ? Math.min(100, (sets / maxSets) * 100) : 0;
                  const phaseBase = L(
                    ruLabel(PHASE_RU, wk?.phase) || String(wk?.phase ?? '—'),
                    PHASE_EN[wk?.phase ?? ''] ?? String(wk?.phase ?? '—'),
                  );
                  const phaseTitle = typeof wk?.phaseTitle === 'string' ? wk.phaseTitle.trim() : '';
                  const phaseLabel = phaseTitle
                    ? L(`${phaseBase} · «${phaseTitle}»`, `${phaseBase} · “${phaseTitle}”`)
                    : phaseBase;
                  const vol = volumeBadge(wk?.volumeTag, L);
                  return (
                    <li
                      key={`${wk?.week ?? idx}-${idx}`}
                      data-ss="plan-visuals-week"
                      data-week={wk?.week}
                      data-phase={wk?.phase || undefined}
                      data-volume-tag={wk?.volumeTag || undefined}
                      data-deload={wk?.deload ? 'true' : undefined}
                      data-taper={wk?.taper ? 'true' : undefined}
                      style={weekRowStyle}
                    >
                      <div style={weekHeadStyle}>
                        <span data-ss="plan-visuals-week-no" style={weekNoStyle}>
                          {L('Нед', 'Wk')} {wk?.week ?? '—'}
                        </span>
                        <span data-ss="plan-visuals-week-phase" style={weekPhaseStyle}>
                          {phaseLabel}
                        </span>
                        <span style={badgeWrapStyle}>
                          {wk?.deload ? (
                            <Badge
                              color={DELOAD_BADGE.color}
                              bg={DELOAD_BADGE.bg}
                              border={DELOAD_BADGE.border}
                              style={badgeCompact}
                            >
                              {L('делод', 'deload')}
                            </Badge>
                          ) : null}
                          {wk?.taper ? (
                            <Badge
                              color={TAPER_BADGE.color}
                              bg={TAPER_BADGE.bg}
                              border={TAPER_BADGE.border}
                              style={badgeCompact}
                            >
                              {L('тейпер', 'taper')}
                            </Badge>
                          ) : null}
                          {vol ? (
                            <Badge
                              color={vol.tone.color}
                              bg={vol.tone.bg}
                              border={vol.tone.border}
                              style={badgeCompact}
                            >
                              {vol.label}
                            </Badge>
                          ) : null}
                        </span>
                      </div>
                      <div data-ss="plan-visuals-week-meta" style={weekMetaStyle}>
                        <span>{L(`Сеты: ${sets != null ? sets : '—'}`, `Sets: ${sets != null ? sets : '—'}`)}</span>
                        <span>
                          {L(
                            `Тоннаж: ${tonnage != null ? `${tonnage} кг` : '—'}`,
                            `Tonnage: ${tonnage != null ? `${tonnage} kg` : '—'}`,
                          )}
                        </span>
                      </div>
                      <div data-ss="plan-visuals-week-bar" aria-hidden="true" style={barTrackStyle}>
                        <span
                          data-ss="plan-visuals-week-bar-fill"
                          style={{
                            display: 'block',
                            height: '100%',
                            width: `${pct}%`,
                            minWidth: pct > 0 ? 8 : 0,
                            borderRadius: 4,
                            background: barColor,
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div data-ss="plan-visuals-weeks-empty" style={emptyStyle}>
                {L(
                  'Нет недель в плане — визуализация недоступна.',
                  'No weeks in the plan — visualization unavailable.',
                )}
              </div>
            )}
            {allWeeks.length > weeks.length ? (
              <div data-ss="plan-visuals-truncated" style={noteStyle}>
                {L(
                  `Показаны первые ${MAX_VISUAL_WEEKS} из ${allWeeks.length} недель.`,
                  `Showing the first ${MAX_VISUAL_WEEKS} of ${allWeeks.length} weeks.`,
                )}
              </div>
            ) : null}
            <div data-ss="plan-visuals-disclaimer" style={noteStyle}>
              {L(
                PLAN_VISUALS_DISCLAIMER,
                'Data from plan weeks (sets/tonnage); visualization is not a recommendation.',
              )}
            </div>
          </section>

          <section
            data-ss="plan-visuals-readiness"
            aria-label={L('Готовность и усталость (advisory)', 'Readiness and fatigue (advisory)')}
            style={partStyle}
          >
            <h3 style={headingStyle}>{L('Готовность и усталость (advisory)', 'Readiness and fatigue (advisory)')}</h3>
            {auto ? (
              <div style={readinessBoxStyle}>
                <div
                  data-ss="plan-visuals-readiness-level"
                  data-level={auto.level}
                  style={{ fontSize: 13, fontWeight: 800, color: autoLevelColor, lineHeight: 1.4 }}
                >
                  {L('Уровень:', 'Level:')} {autoLevelLabel}
                </div>
                {autoFlags.length > 0 ? (
                  <>
                    <div style={readinessLabelStyle}>{L('Флаги', 'Flags')}</div>
                    <ul
                      data-ss="plan-visuals-readiness-flags"
                      aria-label={L('Флаги готовности', 'Readiness flags')}
                      style={readinessListStyle}
                    >
                      {autoFlags.map((flag, i) => (
                        <li key={`f-${i}`} data-ss="plan-visuals-flag">
                          {flag}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {autoAdvice.length > 0 ? (
                  <>
                    <div style={readinessLabelStyle}>{L('Советы', 'Advice')}</div>
                    <ul
                      data-ss="plan-visuals-readiness-advice"
                      aria-label={L('Советы авторегуляции', 'Autoregulation advice')}
                      style={readinessListStyle}
                    >
                      {autoAdvice.map((line, i) => (
                        <li key={`a-${i}`} data-ss="plan-visuals-advice">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {autoNote ? (
                  <div data-ss="plan-visuals-readiness-note" style={noteStyle}>
                    {autoNote}
                  </div>
                ) : null}
                {autoSource ? (
                  <div data-ss="plan-visuals-readiness-source" style={noteStyle}>
                    {L(`Источник: ${autoSource}`, `Source: ${autoSource}`)}
                  </div>
                ) : null}
                {autoEvidence.length > 0 ? (
                  <div style={readinessLabelStyle}>
                    {L('Уровни доказательности сигналов', 'Evidence levels of signals')}
                  </div>
                ) : null}
                {autoEvidence.length > 0 ? (
                  <ul
                    data-ss="plan-visuals-evidence"
                    aria-label={L('Уровни доказательности сигналов готовности', 'Evidence levels of readiness signals')}
                    style={evidenceListStyle}
                  >
                    {autoEvidence.map(([key, tag]) => (
                      <li
                        key={key}
                        data-ss="plan-visuals-evidence-row"
                        data-evidence-key={key}
                        style={evidenceRowStyle}
                      >
                        <span style={badgeWrapStyle}>
                          <Badge
                            color={TAPER_BADGE.color}
                            bg={TAPER_BADGE.bg}
                            border={TAPER_BADGE.border}
                            style={badgeCompact}
                          >
                            {L(
                              `${key} · ${evidenceLevelRu(tag.level)}`,
                              `${key} · ${EVIDENCE_LEVEL_EN[tag.level] ?? String(tag.level)}`,
                            )}
                          </Badge>
                        </span>
                        <span style={evidenceTextStyle}>{evidenceTextSafe(tag, L)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <div data-ss="plan-visuals-readiness-empty" style={emptyStyle}>
                {L(
                  'Готовность/авторегуляция: нет данных (ACWR/HRV/VBT не переданы) — это не «всё хорошо».',
                  'Readiness/autoregulation: no data (ACWR/HRV/VBT not provided) — this does not mean “all good”.',
                )}
              </div>
            )}
          </section>

          <div data-ss="plan-visuals-compare-hint" style={noteStyle}>
            {L('Сравнение планов — в библиотеке (Мои планы).', 'Plan comparison is in the library (My plans).')}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
