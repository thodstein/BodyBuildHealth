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

const SPORT_LABEL_RU: Record<StrengthSportCatalogSport, string> = {
  ta: 'ТА',
  pl: 'Пауэрлифтинг',
  strongman: 'Стронг',
  bb: 'Бодибилдинг',
  hybrid: 'Гибрид',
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

function fitTone(fit: StrengthSportCatalogMatchFit): { color: string; bg: string; border: string } {
  if (fit === 'ok') return { color: ACCENT, bg: ACCENT_SOFT, border: ACCENT_BORDER };
  if (fit === 'external') return { color: ACCENT_HYBRID, bg: 'rgba(255,255,255,0.06)', border: SEPARATOR };
  if (fit === 'blocked') return { color: ACCENT_STRONG, bg: STRONG_SOFT, border: ACCENT_STRONG };
  return { color: ACCENT_STRONG, bg: STRONG_SOFT, border: STRONG_BORDER };
}

function equipmentLabelRu(token: string): string {
  if (token === 'bodyweight') return 'Вес тела';
  return CYCLES_GUIDE_EQUIPMENT_LABEL_RU[token] ?? EQUIP_RU[token] ?? token;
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
  const [open, setOpen] = React.useState(false);
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blockerId = `catalog-blockers-${uid}`;
  const isExternal = item.runner === 'external-lms';
  const isSsCycle = item.runner === 'ss-cycle';
  const sourceStatus = item.provenance?.sourceStatus ?? 'not_stated';

  const provenanceLabel = isExternal
    ? 'внешний шаблон LMS · только чтение'
    : sourceStatus === 'explicit'
      ? 'источник указан'
      : 'источник не указан';
  const provTone = isExternal
    ? { color: ACCENT_HYBRID, bg: 'rgba(255,255,255,0.06)', border: SEPARATOR }
    : sourceStatus === 'explicit'
      ? { color: ACCENT, bg: ACCENT_SOFT, border: ACCENT_BORDER }
      : { color: ACCENT_STRONG, bg: STRONG_SOFT, border: STRONG_BORDER };
  const provenanceText = formatProgramProvenanceDisplay(item);

  const adaptDisabled = match?.fit === 'blocked';
  const adaptReason = adaptDisabled
    ? match?.blockers?.filter(Boolean).join('; ') ||
      match?.reasons?.filter(Boolean).join('; ') ||
      'Программа недоступна для текущего профиля'
    : undefined;
  const pickDisabled = compareDisabled && !selected;

  const sessionsRange =
    item.sessionsPerWeekMax != null && item.sessionsPerWeekMax !== item.sessionsPerWeek
      ? `${item.sessionsPerWeek}→${item.sessionsPerWeekMax}`
      : `${item.sessionsPerWeek}`;
  const levelsText = item.levels.length > 0 ? item.levels.map(levelLabelRu).join(' · ') : 'уровень не указан';
  const equipmentText =
    item.equipment.length > 0 ? item.equipment.map(equipmentLabelRu).join(', ') : 'оборудование не указано';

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
        background: 'rgba(58,58,60,0.36)',
        border: `0.5px solid ${selected ? ACCENT : GLASS_BORDER}`,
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
          bg="rgba(255,255,255,0.06)"
          border={SEPARATOR}
        >
          {SPORT_LABEL_RU[item.sport] ?? item.sport}
        </Badge>
        <Badge style={badgeStyle}>
          {item.weeks} нед × {sessionsRange} дн/нед
        </Badge>
        <Badge style={badgeStyle}>{levelsText}</Badge>
        {item.period ? <Badge style={badgeStyle}>{periodLabelRu(item.period)}</Badge> : null}
        <Badge style={badgeStyle}>{equipmentText}</Badge>
        {item.needsSpecialty ? (
          <Badge style={badgeStyle} color={ACCENT_STRONG} bg={STRONG_SOFT} border={STRONG_BORDER}>
            нужны спец-снаряды
          </Badge>
        ) : null}
        {item.bulgarian ? (
          <Badge style={badgeStyle} color={ACCENT_STRONG} bg={STRONG_SOFT} border={STRONG_BORDER}>
            болгарский daily-max
          </Badge>
        ) : null}
        {item.sourcePhaseSource === 'inferred' ? (
          <Badge style={badgeStyle} color={ACCENT_STRONG} bg={STRONG_SOFT} border={STRONG_BORDER}>
            разметка фаз выведена приложением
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
            Строка источника есть в шапке файла; URL/PMID не заявлены (нет данных).
          </div>
        ) : null}
      </div>

      {match && fit ? (
        <div data-ss="catalog-fit" data-fit={match.fit} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge style={badgeStyle} color={fit.color} bg={fit.bg} border={fit.border}>
              {FIT_LABEL_RU[match.fit]}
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
                <div key={`blocker-${index}`}>Причина блокировки: {blocker}</div>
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
          aria-label={`${open ? 'Свернуть превью' : 'Превью'}: ${item.title}`}
          onClick={togglePreview}
          style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,255,255,0.06)' }}
        >
          {open ? 'Свернуть' : 'Превью'}
        </button>
        {onCompareToggle ? (
          <button
            type="button"
            data-ss="catalog-pick"
            aria-pressed={selected}
            aria-label={`${selected ? 'В сравнении' : 'В сравнение'}: ${item.title}`}
            disabled={pickDisabled}
            title={pickDisabled ? compareDisabledHint : undefined}
            onClick={() => onCompareToggle(item)}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              ...(selected
                ? { border: `1px solid ${ACCENT}`, color: ACCENT, background: ACCENT_SOFT }
                : { background: 'rgba(255,255,255,0.06)' }),
              opacity: pickDisabled ? 0.5 : 1,
              cursor: pickDisabled ? 'not-allowed' : 'pointer',
            }}
          >
            {selected ? 'В сравнении' : 'В сравнение'}
          </button>
        ) : null}
        {isSsCycle ? (
          <button
            type="button"
            data-ss="catalog-adapt"
            aria-label={`Адаптировать под себя: ${item.title}`}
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
            Адаптировать под себя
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
            borderTop: `0.5px solid ${SEPARATOR}`,
            paddingTop: 8,
            fontSize: 12.5,
            color: TEXT_2,
            lineHeight: 1.45,
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: TEXT_1 }}>Превью программы</div>
          {item.description ? (
            <div>
              <b style={{ color: TEXT_1 }}>Описание:</b> {item.description}
            </div>
          ) : null}
          {item.howItWorks ? (
            <div>
              <b style={{ color: TEXT_1 }}>Как устроено:</b> {item.howItWorks}
            </div>
          ) : null}
          {item.conditions.length > 0 ? (
            <div>
              <b style={{ color: TEXT_1 }}>Условия:</b> {item.conditions.join('; ')}
            </div>
          ) : null}
          <div>
            <b style={{ color: TEXT_1 }}>Структура:</b> {item.weeks} нед · {sessionsRange} дн/нед · фаз:{' '}
            {item.phasesCount} · делоды: {listNumbers(item.deloadWeeks)} · тейпер: {listNumbers(item.taperWeeks)} ·
            mock: {listNumbers(item.mockWeeks)}
          </div>
          {item.phaseTitles && item.phaseTitles.length > 0 ? (
            <div>
              <b style={{ color: TEXT_1 }}>Фазы:</b> {item.phaseTitles.join(' · ')}
            </div>
          ) : null}
          {item.sourcePhaseSource === 'inferred' ? (
            <div>Разметка фаз выведена приложением (не авторская разметка).</div>
          ) : null}
          {item.preview.length > 0 ? (
            <div data-ss="catalog-preview-weeks" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {item.preview.map((week) => (
                <div
                  key={week.week}
                  style={{
                    border: `0.5px solid ${SEPARATOR}`,
                    borderRadius: 10,
                    padding: '6px 8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ fontWeight: 700, color: TEXT_1 }}>
                    Неделя {week.week}
                    {week.phase ? ` · ${week.phase}` : ''}
                  </div>
                  {(week.days ?? []).map((day) => (
                    <div key={`${week.week}-${day.day}`} data-ss="catalog-preview-day">
                      День {day.day} · {SESSION_TAG_RU[day.tag] ?? (day.tag || '—')} · {day.exerciseCount} упр.
                      {day.topExercises && day.topExercises.length > 0 ? `: ${day.topExercises.join(', ')}` : ''}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div>Разбивка недель в превью не указана (нет данных).</div>
          )}
          <div data-ss="catalog-preview-source">{provenanceText}</div>
          {isExternal ? (
            <div>
              {EXTERNAL_LMS_READONLY_LABEL}. {EXTERNAL_LMS_PLANNER_HINT}
            </div>
          ) : null}
          {item.bulgarian ? (
            <div>
              Болгарский daily-max: требуется явное согласие и прохождение гейтов профиля; иначе программа недоступна.
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
};
