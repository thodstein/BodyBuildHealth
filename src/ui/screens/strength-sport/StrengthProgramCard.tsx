/**
 * StrengthProgramCard.tsx — карточка готовой программы каталога (W3A, TP-A-04/05/06/07):
 * бейджи вида/недель/дней/уровней/периода/оборудования, происхождение (explicit /
 * not_stated / external-lms), fit-гейты профиля с причинами, локальное превью
 * (недели/дни/условия) и CTA «Адаптировать под себя» (только SS-циклы).
 *
 * Только kit-константы StrengthUI и нейтральные rgba: без raw hex, без эмодзи,
 * кнопки type="button", цели ≥44px, внешние LMS-шаблоны — только чтение.
 */
import React from 'react';
import {
  EXTERNAL_LMS_PLANNER_HINT,
  EXTERNAL_LMS_READONLY_LABEL,
  formatProgramProvenance,
  type StrengthSportCatalogItemMatch,
  type StrengthSportCatalogMatchFit,
  type StrengthSportCatalogSport,
  type StrengthSportProgramCatalogItem,
} from '../../../engines/strength-sport/strength-sport-program-catalog.engine';
import {
  CYCLES_GUIDE_EQUIPMENT_LABEL_RU,
  CYCLES_GUIDE_LEVEL_LABEL_RU,
  CYCLES_GUIDE_PERIOD_LABEL_RU,
} from '../../../engines/strength-sport/strength-sport-cycles-guide.engine';
import {
  ACCENT,
  ACCENT_BORDER,
  ACCENT_HYBRID,
  ACCENT_SOFT,
  ACCENT_STRONG,
  Badge,
  BTN_PRIMARY,
  BTN_SMALL,
  EQUIP_RU,
  GLASS_BORDER,
  RADIUS_MD,
  SEPARATOR,
  SESSION_TAG_RU,
  STRONG_BORDER,
  STRONG_SOFT,
  TEXT_1,
  TEXT_2,
  TEXT_3,
} from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

const SPORT_LABEL_RU: Record<StrengthSportCatalogSport, string> = {
  ta: 'ТА',
  pl: 'Пауэрлифтинг',
  strongman: 'Стронг',
  bb: 'Бодибилдинг',
  hybrid: 'Гибрид',
};

const SPORT_LABEL_EN: Record<StrengthSportCatalogSport, string> = {
  ta: 'Weightlifting',
  pl: 'Powerlifting',
  strongman: 'Strongman',
  bb: 'Bodybuilding',
  hybrid: 'Hybrid',
};

const LEVEL_EN: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  enhanced: 'Enhanced',
};

const PERIOD_EN: Record<string, string> = {
  base: 'Base',
  build: 'Build',
  peak: 'Peak',
  mixed: 'Mixed',
};

const EQUIPMENT_EN: Record<string, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbells',
  log: 'Log',
  yoke: 'Yoke',
  farmers: "Farmer's walk",
  stone: 'Stones',
  sandbag: 'Sandbag',
  keg: 'Keg',
  tire: 'Tire',
  sled: 'Sled',
  frame: 'Frame',
};

const SESSION_TAG_EN: Record<string, string> = {
  snatch_day: 'Snatch',
  clean_day: 'Clean & Jerk',
  strength_day: 'Strength',
  technique_day: 'Technique',
  pull_day: 'Pulls',
  accessory_day: 'Accessory',
  overhead_day: 'Press',
  deadlift_day: 'Deadlift',
  event_day: 'Events',
  squat_day: 'Squat',
  oly_day: 'Olympic',
  cond_day: 'Conditioning',
  mock_meet: 'Mock meet',
  jerk_day: 'Clean & Jerk',
};

const SPORT_COLOR_RU: Record<StrengthSportCatalogSport, string> = {
  ta: ACCENT,
  pl: TEXT_1,
  strongman: ACCENT_STRONG,
  bb: TEXT_1,
  hybrid: ACCENT_HYBRID,
};

const FIT_LABEL_RU: Record<StrengthSportCatalogMatchFit, string> = {
  ok: 'Совместима',
  requires_adaptation: 'Требует адаптации',
  blocked: 'Недоступна',
  external: 'Внешний шаблон (чтение)',
};

const FIT_LABEL_EN: Record<StrengthSportCatalogMatchFit, string> = {
  ok: 'Compatible',
  requires_adaptation: 'Requires adaptation',
  blocked: 'Unavailable',
  external: 'External template (read-only)',
};

function fitTone(fit: StrengthSportCatalogMatchFit): { color: string; bg: string; border: string } {
  if (fit === 'ok') return { color: ACCENT, bg: ACCENT_SOFT, border: ACCENT_BORDER };
  if (fit === 'external') return { color: ACCENT_HYBRID, bg: 'var(--surface-2, #181d26)', border: SEPARATOR };
  if (fit === 'blocked') return { color: ACCENT_STRONG, bg: STRONG_SOFT, border: ACCENT_STRONG };
  return { color: ACCENT_STRONG, bg: STRONG_SOFT, border: STRONG_BORDER };
}

function equipmentLabelRu(token: string): string {
  if (token === 'bodyweight') return 'Вес тела';
  return CYCLES_GUIDE_EQUIPMENT_LABEL_RU[token] ?? EQUIP_RU[token] ?? token;
}

function equipmentLabelText(token: string, L: (ru: string, en?: string) => string): string {
  if (token === 'bodyweight') return L('Вес тела', 'Bodyweight');
  return L(equipmentLabelRu(token), EQUIPMENT_EN[token] ?? token);
}

function levelLabelRu(level: string): string {
  return CYCLES_GUIDE_LEVEL_LABEL_RU[level] ?? level;
}

function periodLabelRu(period: string | undefined): string {
  if (!period) return '—';
  return CYCLES_GUIDE_PERIOD_LABEL_RU[period] ?? period;
}

function listNumbers(values: number[] | undefined): string {
  if (!Array.isArray(values) || values.length === 0) return '—';
  return values.join(', ');
}

/** Происхождение без дубля «Источник: Источник…» (формат движка + шапка файла). */
export function formatProgramProvenanceDisplay(item: StrengthSportProgramCatalogItem): string {
  return formatProgramProvenance(item).replace(/Источник:\s*(?=Источник)/g, '');
}

const badgeStyle: React.CSSProperties = {
  fontSize: 12,
  padding: '4px 9px',
  lineHeight: 1.3,
};

const noteStyle: React.CSSProperties = {
  fontSize: 12.5,
  color: TEXT_3,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

export interface StrengthProgramCardProps {
  item: StrengthSportProgramCatalogItem;
  match?: StrengthSportCatalogItemMatch;
  selected?: boolean;
  onPreview?: (item: StrengthSportProgramCatalogItem) => void;
  onCompareToggle?: (item: StrengthSportProgramCatalogItem) => void;
  onAdapt?: (item: StrengthSportProgramCatalogItem) => void;
  /** Выбор в сравнение недоступен (например, уже выбраны 2 программы). */
  compareDisabled?: boolean;
  compareDisabledHint?: string;
}

export const StrengthProgramCard: React.FC<StrengthProgramCardProps> = ({
  item,
  match,
  selected = false,
  onPreview,
  onCompareToggle,
  onAdapt,
  compareDisabled = false,
  compareDisabledHint = 'Можно сравнить только 2',
}) => {
  const { L } = useSsT();
  const [open, setOpen] = React.useState(false);
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blockerId = `catalog-blockers-${uid}`;
  const isExternal = item.runner === 'external-lms';
  const isSsCycle = item.runner === 'ss-cycle';
  const sourceStatus = item.provenance?.sourceStatus ?? 'not_stated';

  const provenanceLabel = isExternal
    ? L('внешний шаблон LMS · только чтение', 'external LMS template · read-only')
    : sourceStatus === 'explicit'
      ? L('источник указан', 'source specified')
      : L('источник не указан', 'source not specified');
  const provTone = isExternal
    ? { color: ACCENT_HYBRID, bg: 'var(--surface-2, #181d26)', border: SEPARATOR }
    : sourceStatus === 'explicit'
      ? { color: ACCENT, bg: ACCENT_SOFT, border: ACCENT_BORDER }
      : { color: ACCENT_STRONG, bg: STRONG_SOFT, border: STRONG_BORDER };
  const provenanceText = formatProgramProvenanceDisplay(item);

  const adaptDisabled = match?.fit === 'blocked';
  const adaptReason = adaptDisabled
    ? match?.blockers?.filter(Boolean).join('; ') ||
      match?.reasons?.filter(Boolean).join('; ') ||
      L('Программа недоступна для текущего профиля', 'Program unavailable for the current profile')
    : undefined;
  const pickDisabled = compareDisabled && !selected;
  const compareHint =
    compareDisabledHint === 'Можно сравнить только 2'
      ? L('Можно сравнить только 2', 'Only 2 can be compared')
      : compareDisabledHint;
  const previewLabel = open ? L('Свернуть превью', 'Collapse preview') : L('Превью', 'Preview');
  const pickLabel = selected ? L('В сравнении', 'In comparison') : L('В сравнение', 'Compare');

  const sessionsRange =
    item.sessionsPerWeekMax != null && item.sessionsPerWeekMax !== item.sessionsPerWeek
      ? `${item.sessionsPerWeek}→${item.sessionsPerWeekMax}`
      : `${item.sessionsPerWeek}`;
  const levelsText =
    item.levels.length > 0
      ? item.levels.map((lv) => L(levelLabelRu(lv), LEVEL_EN[lv] ?? lv)).join(' · ')
      : L('уровень не указан', 'level not specified');
  const equipmentText =
    item.equipment.length > 0
      ? item.equipment.map((eq) => equipmentLabelText(eq, L)).join(', ')
      : L('оборудование не указано', 'equipment not specified');

  const fit = match ? fitTone(match.fit) : null;

  const togglePreview = () => {
    const next = !open;
    setOpen(next);
    if (onPreview) onPreview(item);
  };

  return (
    <article
      data-ss="catalog-card"
      data-id={item.id}
      data-runner={item.runner}
      data-sport={item.sport}
      data-selected={selected ? 'true' : 'false'}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 12,
        borderRadius: RADIUS_MD,
        background: 'var(--surface-2, #181d26)',
        border: `1px solid ${selected ? ACCENT : GLASS_BORDER}`,
        minWidth: 0,
        boxSizing: 'border-box',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
      }}
    >
      <h3
        data-ss="catalog-card-title"
        style={{
          margin: 0,
          fontSize: 15.5,
          fontWeight: 750,
          lineHeight: 1.35,
          color: TEXT_1,
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
        }}
      >
        {item.title}
      </h3>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}>
        <Badge
          style={badgeStyle}
          color={SPORT_COLOR_RU[item.sport] ?? TEXT_1}
          bg="var(--surface-2, #181d26)"
          border={SEPARATOR}
        >
          {L(SPORT_LABEL_RU[item.sport] ?? item.sport, SPORT_LABEL_EN[item.sport] ?? item.sport)}
        </Badge>
        <Badge style={badgeStyle}>
          {L(`${item.weeks} нед × ${sessionsRange} дн/нед`, `${item.weeks} wk × ${sessionsRange} d/wk`)}
        </Badge>
        <Badge style={badgeStyle}>{levelsText}</Badge>
        {item.period ? (
          <Badge style={badgeStyle}>{L(periodLabelRu(item.period), PERIOD_EN[item.period] ?? item.period)}</Badge>
        ) : null}
        <Badge style={badgeStyle}>{equipmentText}</Badge>
        {item.needsSpecialty ? (
          <Badge style={badgeStyle} color={ACCENT_STRONG} bg={STRONG_SOFT} border={STRONG_BORDER}>
            {L('нужны спец-снаряды', 'specialty equipment required')}
          </Badge>
        ) : null}
        {item.bulgarian ? (
          <Badge style={badgeStyle} color={ACCENT_STRONG} bg={STRONG_SOFT} border={STRONG_BORDER}>
            {L('болгарский daily-max', 'Bulgarian daily-max')}
          </Badge>
        ) : null}
        {item.sourcePhaseSource === 'inferred' ? (
          <Badge style={badgeStyle} color={ACCENT_STRONG} bg={STRONG_SOFT} border={STRONG_BORDER}>
            {L('разметка фаз выведена приложением', 'phase markup inferred by the app')}
          </Badge>
        ) : null}
        {item.tmFactor != null ? <Badge style={badgeStyle}>TM {Math.round(item.tmFactor * 100)}%</Badge> : null}
      </div>

      <div
        data-ss="catalog-provenance"
        data-source-status={sourceStatus}
        style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Badge style={badgeStyle} color={provTone.color} bg={provTone.bg} border={provTone.border}>
            {provenanceLabel}
          </Badge>
        </div>
        <div style={noteStyle}>{provenanceText}</div>
        {!isExternal && sourceStatus === 'explicit' ? (
          <div style={{ ...noteStyle, fontSize: 12 }}>
            {L(
              'Строка источника есть в шапке файла; URL/PMID не заявлены (нет данных).',
              'A source line is present in the file header; URL/PMID are not declared (no data).',
            )}
          </div>
        ) : null}
      </div>

      {match && fit ? (
        <div data-ss="catalog-fit" data-fit={match.fit} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge style={badgeStyle} color={fit.color} bg={fit.bg} border={fit.border}>
              {L(FIT_LABEL_RU[match.fit], FIT_LABEL_EN[match.fit])}
            </Badge>
          </div>
          {match.reasons.length > 0 ? (
            <div data-ss="catalog-fit-reasons" style={noteStyle}>
              {match.reasons.map((reason, index) => (
                <div key={`reason-${index}`}>{reason}</div>
              ))}
            </div>
          ) : null}
          {match.blockers.length > 0 ? (
            <div id={blockerId} data-ss="catalog-fit-blockers" style={noteStyle}>
              {match.blockers.map((blocker, index) => (
                <div key={`blocker-${index}`}>
                  {L('Причина блокировки:', 'Block reason:')} {blocker}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {isExternal ? (
        <div
          data-ss="catalog-readonly-hint"
          style={{
            fontSize: 12.5,
            color: TEXT_2,
            lineHeight: 1.45,
            borderLeft: `3px solid ${ACCENT_HYBRID}`,
            paddingLeft: 8,
          }}
        >
          {item.plannerHint || EXTERNAL_LMS_PLANNER_HINT}
        </div>
      ) : null}

      {item.description ? (
        <div
          style={
            {
              fontSize: 13,
              color: TEXT_2,
              lineHeight: 1.45,
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            } as React.CSSProperties
          }
        >
          {item.description}
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}>
        <button
          type="button"
          data-ss="catalog-preview"
          aria-expanded={open}
          aria-label={`${previewLabel}: ${item.title}`}
          onClick={togglePreview}
          style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)' }}
        >
          {open ? L('Свернуть', 'Collapse') : L('Превью', 'Preview')}
        </button>
        {onCompareToggle ? (
          <button
            type="button"
            data-ss="catalog-pick"
            aria-pressed={selected}
            aria-label={`${pickLabel}: ${item.title}`}
            disabled={pickDisabled}
            title={pickDisabled ? compareHint : undefined}
            onClick={() => onCompareToggle(item)}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              ...(selected
                ? { border: `1px solid ${ACCENT}`, color: ACCENT, background: ACCENT_SOFT }
                : { background: 'var(--surface-2, #181d26)' }),
              opacity: pickDisabled ? 0.5 : 1,
              cursor: pickDisabled ? 'not-allowed' : 'pointer',
            }}
          >
            {pickLabel}
          </button>
        ) : null}
        {isSsCycle ? (
          <button
            type="button"
            data-ss="catalog-adapt"
            aria-label={L(`Адаптировать под себя: ${item.title}`, `Adapt to yourself: ${item.title}`)}
            disabled={adaptDisabled}
            title={adaptReason}
            aria-describedby={adaptDisabled && match && match.blockers.length > 0 ? blockerId : undefined}
            onClick={() => onAdapt?.(item)}
            style={{
              ...BTN_PRIMARY,
              minHeight: 44,
              padding: '10px 14px',
              fontSize: 14,
              opacity: adaptDisabled ? 0.45 : 1,
              cursor: adaptDisabled ? 'not-allowed' : 'pointer',
            }}
          >
            {L('Адаптировать под себя', 'Adapt to yourself')}
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          data-ss="catalog-preview-body"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            borderTop: `1px solid ${SEPARATOR}`,
            paddingTop: 8,
            fontSize: 12.5,
            color: TEXT_2,
            lineHeight: 1.45,
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: TEXT_1 }}>{L('Превью программы', 'Program preview')}</div>
          {item.description ? (
            <div>
              <b style={{ color: TEXT_1 }}>{L('Описание:', 'Description:')}</b> {item.description}
            </div>
          ) : null}
          {item.howItWorks ? (
            <div>
              <b style={{ color: TEXT_1 }}>{L('Как устроено:', 'How it works:')}</b> {item.howItWorks}
            </div>
          ) : null}
          {item.conditions.length > 0 ? (
            <div>
              <b style={{ color: TEXT_1 }}>{L('Условия:', 'Conditions:')}</b> {item.conditions.join('; ')}
            </div>
          ) : null}
          <div>
            <b style={{ color: TEXT_1 }}>{L('Структура:', 'Structure:')}</b>{' '}
            {L(
              `${item.weeks} нед · ${sessionsRange} дн/нед · фаз: ${item.phasesCount} · делоды: ${listNumbers(item.deloadWeeks)} · тейпер: ${listNumbers(item.taperWeeks)} · mock: ${listNumbers(item.mockWeeks)}`,
              `${item.weeks} wk · ${sessionsRange} d/wk · phases: ${item.phasesCount} · deloads: ${listNumbers(item.deloadWeeks)} · taper: ${listNumbers(item.taperWeeks)} · mock: ${listNumbers(item.mockWeeks)}`,
            )}
          </div>
          {item.phaseTitles && item.phaseTitles.length > 0 ? (
            <div>
              <b style={{ color: TEXT_1 }}>{L('Фазы:', 'Phases:')}</b> {item.phaseTitles.join(' · ')}
            </div>
          ) : null}
          {item.sourcePhaseSource === 'inferred' ? (
            <div>
              {L(
                'Разметка фаз выведена приложением (не авторская разметка).',
                'Phase markup is inferred by the app (not the author’s markup).',
              )}
            </div>
          ) : null}
          {item.preview.length > 0 ? (
            <div data-ss="catalog-preview-weeks" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {item.preview.map((week) => (
                <div
                  key={week.week}
                  style={{
                    border: `1px solid ${SEPARATOR}`,
                    borderRadius: 10,
                    padding: '6px 8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ fontWeight: 700, color: TEXT_1 }}>
                    {L(
                      `Неделя ${week.week}${week.phase ? ` · ${week.phase}` : ''}`,
                      `Week ${week.week}${week.phase ? ` · ${week.phase}` : ''}`,
                    )}
                  </div>
                  {(week.days ?? []).map((day) => {
                    const tagText = L(
                      SESSION_TAG_RU[day.tag] ?? (day.tag || '—'),
                      SESSION_TAG_EN[day.tag] ?? (day.tag || '—'),
                    );
                    return (
                      <div key={`${week.week}-${day.day}`} data-ss="catalog-preview-day">
                        {L(
                          `День ${day.day} · ${tagText} · ${day.exerciseCount} упр.${
                            day.topExercises && day.topExercises.length > 0 ? `: ${day.topExercises.join(', ')}` : ''
                          }`,
                          `Day ${day.day} · ${tagText} · ${day.exerciseCount} ex.${
                            day.topExercises && day.topExercises.length > 0 ? `: ${day.topExercises.join(', ')}` : ''
                          }`,
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            <div>
              {L(
                'Разбивка недель в превью не указана (нет данных).',
                'Week breakdown is not specified in the preview (no data).',
              )}
            </div>
          )}
          <div data-ss="catalog-preview-source">{provenanceText}</div>
          {isExternal ? (
            <div>
              {EXTERNAL_LMS_READONLY_LABEL}. {EXTERNAL_LMS_PLANNER_HINT}
            </div>
          ) : null}
          {item.bulgarian ? (
            <div>
              {L(
                'Болгарский daily-max: требуется явное согласие и прохождение гейтов профиля; иначе программа недоступна.',
                'Bulgarian daily-max: explicit consent and passing profile gates are required; otherwise the program is unavailable.',
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
};
