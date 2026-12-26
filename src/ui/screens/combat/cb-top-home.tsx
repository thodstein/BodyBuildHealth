/**
 * cb-top-home.tsx — верхняя панель/обзор планировщика единоборств:
 * hero со статистикой, «Мой план» с прогрессом по дате, быстрые действия,
 * пресеты старта и входы в библиотеку упражнений и базу знаний.
 */
import React from 'react';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { combatPlanProgress, combatPlanSummary, nextCombatSession } from '../../../engines/combat/combat-plan-progress';
import {
  COMBAT_START_PRESETS as COMBAT_START_PRESET_UI,
  type CombatStartPreset,
} from '../../../engines/combat/combat-start-presets';
import { READY_DISC_LABEL, READY_GOAL_LABEL, READY_LEVEL_LABEL } from '../../../engines/combat/combat-ready-programs';
import { getCombatStyleVariant } from '../../../engines/combat/combat-discipline-variants';
import { useCombatI18n } from './combat-i18n';
import { loadCombatCoachRoster, type CombatCoachRosterEntry } from '../../../engines/combat/combat-coach-roster';
import {
  ACCENT,
  ACCENT_SOFT,
  Badge,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_SMALL,
  CARD,
  CARD_ACCENT,
  HINT_SM,
  PHASE_RU,
  StatTile,
  TEXT_1,
  TEXT_3,
  ruLabel,
} from './CombatUI';

const PRESET_BTN: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 3,
  width: '100%',
  minWidth: 0,
  minHeight: 64,
  padding: '10px 12px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-2, #181d26)',
  color: TEXT_1,
  textAlign: 'left',
  cursor: 'pointer',
  fontFamily: 'inherit',
};

const ACTION_GRID: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: 8,
};

const WEEKDAY_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const CbTopHome: React.FC<{
  plan: CombatPlan | null;
  todayIso: string;
  programCount: number;
  exerciseCount: number;
  principleCount: number;
  glossaryCount: number;
  onReady: () => void;
  onFast: () => void;
  onWizard: () => void;
  onExercises: () => void;
  onKnowledge: () => void;
  onProgress?: () => void;
  onOpenPlan: () => void;
  onApplyPreset: (preset: CombatStartPreset) => void;
  busyPresetId?: string | null;
  /** P0-1: даты журнала с подходами (закрытые тренировки) для блока «Сегодня». */
  loggedDates?: string[];
  readinessSummary?: string | null;
  /** P0-2: последняя запущенная сессия из origin — вернуться на неделю/день. */
  originWeek?: number | null;
  originLabel?: string | null;
  onStartSession?: (week: number, day: number) => void;
  onCheckin?: () => void;
  onOpenWeek?: (week: number) => void;
}> = ({
  plan,
  todayIso,
  programCount,
  exerciseCount,
  principleCount,
  glossaryCount,
  onReady,
  onFast,
  onWizard,
  onExercises,
  onKnowledge,
  onProgress,
  onOpenPlan,
  onApplyPreset,
  busyPresetId,
  loggedDates,
  readinessSummary,
  originWeek,
  originLabel,
  onStartSession,
  onCheckin,
  onOpenWeek,
}) => {
  const { L } = useCombatI18n();
  const summary = React.useMemo(() => combatPlanSummary(plan), [plan]);
  const progress = React.useMemo(() => combatPlanProgress(plan, todayIso), [plan, todayIso]);
  const nextSession = React.useMemo(
    () => nextCombatSession(plan, todayIso, loggedDates || []),
    [plan, todayIso, loggedDates],
  );
  const coachRoster = React.useMemo<CombatCoachRosterEntry[]>(() => loadCombatCoachRoster(), [plan]);

  return (
    <div
      className="cb-top-home"
      data-cb="top-home"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}
    >
      <div style={{ ...CARD_ACCENT, padding: 12, gap: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 16, fontWeight: 900, color: TEXT_1, letterSpacing: -0.01 * 16 }}>
              {L('🥊 Быстрый старт и обзор', '🥊 Quick start & overview')}
            </span>
            <Badge color={ACCENT} bg={ACCENT_SOFT} border="var(--accent-purple, #a78bfa)">
              {L('ТОП-уровень', 'Top tier')}
            </Badge>
          </div>
          <div style={HINT_SM}>
            {L(
              'Бокс · ММА · Борьба · Кикбоксинг · Общая — сила, кондиция, лагерь, весогонка и готовность с честной доказательной базой.',
              'Boxing · MMA · Wrestling · Kickboxing · General — strength, conditioning, fight camp, weight cut and readiness with an honest evidence base.',
            )}
          </div>
        </div>

        <div className="cb-home-stats-grid" style={{ display: 'grid', gap: 8 }}>
          <StatTile
            label={L('Программ', 'Programs')}
            value={String(programCount)}
            sub={L('готовые шаблоны', 'ready templates')}
            icon="📚"
          />
          <StatTile
            label={L('Упражнений', 'Exercises')}
            value={String(exerciseCount)}
            color="var(--accent-pink, #f472b6)"
            sub={L('с биомеханикой', 'with biomechanics')}
            icon="🏋"
          />
          <StatTile
            label={L('Принципов', 'Principles')}
            value={String(principleCount)}
            color="var(--info, #1e90ff)"
            sub={L('с источниками', 'with sources')}
            icon="📘"
          />
          <StatTile
            label={L('Терминов', 'Terms')}
            value={String(glossaryCount)}
            color="var(--warning, #ffa502)"
            sub={L('глоссарий', 'glossary')}
            icon="🔎"
          />
        </div>

        <div style={ACTION_GRID}>
          <button
            type="button"
            data-cb="home-ready"
            onClick={onReady}
            style={{ ...BTN_PRIMARY, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
          >
            {L('📚 Готовые программы', '📚 Ready programs')}
          </button>
          <button
            type="button"
            data-cb="home-fast"
            onClick={onFast}
            style={{ ...BTN_GHOST, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
          >
            {L('⚡ Быстрый план', '⚡ Quick plan')}
          </button>
          <button
            type="button"
            data-cb="home-wizard"
            onClick={onWizard}
            style={{
              ...BTN_GHOST,
              width: '100%',
              minHeight: 44,
              padding: '11px 12px',
              fontSize: 13,
              gridColumn: '1 / -1',
            }}
          >
            {L('⚙ Полный конструктор', '⚙ Full constructor')}
          </button>
          <button
            type="button"
            data-cb="home-exercises"
            onClick={onExercises}
            style={{ ...BTN_GHOST, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
          >
            {L('🏋 Упражнения', '🏋 Exercises')} · {exerciseCount}
          </button>
          <button
            type="button"
            data-cb="home-knowledge"
            onClick={onKnowledge}
            style={{ ...BTN_GHOST, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
          >
            {L('📘 Методика и источники', '📘 Methodology & sources')}
          </button>
          {onProgress && (
            <button
              type="button"
              data-cb="home-progress"
              onClick={onProgress}
              style={{
                ...BTN_GHOST,
                width: '100%',
                minHeight: 44,
                padding: '11px 12px',
                fontSize: 13,
                gridColumn: '1 / -1',
              }}
            >
              {L('📈 Прогресс и динамика', '📈 Progress & trends')}
            </button>
          )}
        </div>
      </div>

      {/* P0-1: «Сегодня» — главный рабочий блок бойца (countdown, следующая сессия, Start, чек-ин). */}
      <div
        className="cb-home-today"
        data-cb="home-today"
        style={{ ...CARD, gap: 8, padding: 12, borderTop: `2px solid ${ACCENT}` }}
      >
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
        >
          <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>
            {L('🔥 Сегодня', '🔥 Today')} · {todayIso}
          </span>
          <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {progress.daysToFight != null && (
              <Badge color="var(--danger, #ff4757)">
                {progress.daysToFight > 0
                  ? L(`до боя ${progress.daysToFight} дн.`, `${progress.daysToFight} d to fight`)
                  : progress.daysToFight === 0
                    ? L('бой сегодня', 'fight today')
                    : L('бой прошёл', 'fight passed')}
              </Badge>
            )}
            {progress.status === 'active' && progress.currentWeek != null && (
              <Badge color={ACCENT} bg={ACCENT_SOFT} border="var(--accent-purple, #a78bfa)">
                {L('Неделя', 'Week')} {progress.currentWeek} {L('из', 'of')} {progress.totalWeeks}
              </Badge>
            )}
          </span>
        </div>
        {!plan ? (
          <div style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>
            {L(
              'План ещё не выбран — начните с готовой программы или пресета ниже, и здесь появится следующая тренировка.',
              'No plan selected yet — start from a ready program or a preset below, and your next session will appear here.',
            )}
          </div>
        ) : (
          <>
            {originWeek != null && onOpenWeek ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 11.5, color: TEXT_1, fontWeight: 700 }}>
                  {L('▶ Последняя сессия: неделя', '▶ Last session: week')} {originWeek}
                  {originLabel ? ` · ${originLabel}` : ''}
                </span>
                <button
                  type="button"
                  data-cb="home-resume"
                  onClick={() => onOpenWeek(originWeek)}
                  style={{ ...BTN_SMALL, minHeight: 44, padding: '8px 11px', fontSize: 12 }}
                >
                  {L('Вернуться в план', 'Back to plan')}
                </button>
              </div>
            ) : null}
            {progress.status === 'finished' ? (
              <div style={{ fontSize: 11.5, color: TEXT_3 }}>
                {L(
                  'План завершён — соберите новый цикл или используйте готовую программу.',
                  'Plan completed — build a new cycle or pick a ready program.',
                )}
              </div>
            ) : nextSession ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12, color: TEXT_1, fontWeight: 800 }}>
                  {nextSession.isToday ? L('Сегодня', 'Today') : L('Следующая', 'Next')}: {L('неделя', 'week')}{' '}
                  {nextSession.week} · {WEEKDAY_RU[nextSession.day - 1] || nextSession.day} · {nextSession.label}
                </div>
                <div style={{ fontSize: 10.5, color: TEXT_3 }}>
                  {nextSession.isToday
                    ? L('Плановая дата — сегодня.', 'Scheduled date — today.')
                    : `${L('Плановая дата —', 'Scheduled date —')} ${nextSession.date}.`}
                </div>
                <button
                  type="button"
                  data-cb="home-start-session"
                  onClick={() => {
                    if (onStartSession) onStartSession(nextSession.week, nextSession.day);
                    else if (onOpenWeek) onOpenWeek(nextSession.week);
                    else onOpenPlan();
                  }}
                  style={{ ...BTN_PRIMARY, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
                >
                  {L('▶ Начать тренировку', '▶ Start workout')}
                </button>
              </div>
            ) : (
              <div style={{ fontSize: 11.5, color: TEXT_3 }}>
                {progress.status === 'not_started'
                  ? L(
                      `План стартует ${progress.startDate || 'позже'} — сессии появятся по расписанию.`,
                      `Plan starts ${progress.startDate || 'later'} — sessions will appear on schedule.`,
                    )
                  : L(
                      'Незакрытых плановых сессий не осталось — проверьте «План vs факт» в плане.',
                      'No open scheduled sessions left — check “Plan vs fact” in the plan.',
                    )}
              </div>
            )}
            {onCheckin ? (
              <button
                type="button"
                data-cb="home-checkin"
                onClick={onCheckin}
                style={{ ...BTN_GHOST, width: '100%', minHeight: 44, padding: '9px 12px', fontSize: 12 }}
              >
                {readinessSummary
                  ? `${L('☑ Чек-ин:', '☑ Check-in:')} ${readinessSummary}`
                  : L('☑ Чек-ин готовности на сегодня', '☑ Today’s readiness check-in')}
              </button>
            ) : null}
          </>
        )}
      </div>

      {summary && plan ? (
        <div className="cb-home-plan" data-cb="home-plan" style={{ ...CARD, gap: 8, padding: 12 }}>
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
          >
            <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>{L('📋 Мой план', '📋 My plan')}</span>
            <span style={{ fontSize: 11, color: TEXT_3, fontWeight: 700 }}>
              {progress.status === 'active'
                ? `Неделя ${progress.currentWeek} из ${progress.totalWeeks} · день ${progress.dayIndex} из ${progress.totalDays}`
                : progress.status === 'finished'
                  ? 'План завершён'
                  : progress.status === 'not_started'
                    ? `Старт ${progress.startDate}`
                    : 'Дата старта не задана'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Badge color={ACCENT} bg={ACCENT_SOFT} border="var(--accent-purple, #a78bfa)">
              {READY_DISC_LABEL[summary.discipline as keyof typeof READY_DISC_LABEL] || summary.discipline || '—'}
            </Badge>
            <Badge>{READY_GOAL_LABEL[summary.goal as keyof typeof READY_GOAL_LABEL] || summary.goal || '—'}</Badge>
            <Badge>{READY_LEVEL_LABEL[summary.level as keyof typeof READY_LEVEL_LABEL] || summary.level || '—'}</Badge>
            <Badge>{summary.weeks} нед</Badge>
            {summary.styleVariant && getCombatStyleVariant(summary.styleVariant as any) && (
              <Badge>{getCombatStyleVariant(summary.styleVariant as any)!.short}</Badge>
            )}
            {progress.currentPhase && <Badge>{ruLabel(PHASE_RU, progress.currentPhase)}</Badge>}
            {progress.currentDeload && <Badge color="var(--warning, #ffa502)">Разгрузка</Badge>}
            {progress.currentTaper && <Badge color="var(--info, #1e90ff)">Тапер</Badge>}
            {progress.currentTestWeek && <Badge color="var(--accent-pink, #f472b6)">🧪 Тест</Badge>}
          </div>
          <div
            role="progressbar"
            aria-label="Прогресс плана"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            style={{
              height: 8,
              borderRadius: 999,
              background: 'var(--surface-3, #202733)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${Math.max(0, Math.min(100, progress.percent))}%`,
                height: '100%',
                borderRadius: 999,
                background: 'linear-gradient(90deg, var(--accent-purple, #a78bfa), var(--accent-pink, #f472b6))',
              }}
            />
          </div>
          <div style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}>
            {summary.sessions} сессий · {summary.totalSets} сетов · {Math.round(summary.totalTonnage / 1000)}т ·{' '}
            {progress.percent}%
            {progress.daysToFight != null
              ? ` · до боя ${progress.daysToFight >= 0 ? progress.daysToFight : 0} дн.`
              : ''}
          </div>
          <button
            type="button"
            data-cb="home-open-plan"
            onClick={onOpenPlan}
            style={{ ...BTN_SMALL, width: '100%', minHeight: 44 }}
          >
            {L('Открыть план →', 'Open plan →')}
          </button>
        </div>
      ) : (
        <div className="cb-home-start" data-cb="home-start" style={{ ...CARD, gap: 6, padding: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>{L('С чего начать', 'Where to start')}</span>
          <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.5 }}>
            1. Выберите готовую программу или пресет ниже — план соберётся за 1 клик.
            <br />
            2. Проверьте шаги «Атлет» и «Вне зала» (вес, травмы, спарринг, дата боя).
            <br />
            3. В плане — недели, «Почему так», готовность, экспорт и печать.
          </div>
        </div>
      )}

      {coachRoster.length > 0 && (
        <div className="cb-home-roster" data-cb="coach-roster" style={{ ...CARD, gap: 6, padding: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>
            👥 {L('Тренерский ростер', 'Coach roster')} · {coachRoster.length}
          </span>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {coachRoster.slice(0, 8).map((a) => (
              <Badge
                key={a.id}
                color={a.active ? ACCENT : TEXT_1}
                bg={a.active ? ACCENT_SOFT : 'var(--surface-2, #181d26)'}
                border={a.active ? 'var(--accent-purple, #a78bfa)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}
              >
                {a.label}
                {a.active ? ' ✓' : ''}
              </Badge>
            ))}
          </div>
          <span style={HINT_SM}>
            {L(
              'Переключение атлета и PIN — в существующем разделе Профиль → Тренер (quick switch).',
              'Athlete switching and PIN live in the existing Profile → Coach (quick switch) screen.',
            )}
          </span>
        </div>
      )}

      <div className="cb-home-presets" data-cb="home-presets" style={{ ...CARD, gap: 8, padding: 12 }}>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}
        >
          <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>
            {L('⚡ Быстрый старт по пресетам', '⚡ Quick start presets')}
          </span>
          <span style={{ fontSize: 10.5, color: TEXT_3 }}>
            {L('пресет — стартовая точка, не диагноз', 'a preset is a starting point, not a diagnosis')}
          </span>
        </div>
        <div className="cb-home-preset-grid" style={{ display: 'grid', gap: 8 }}>
          {COMBAT_START_PRESET_UI.map((p) => {
            const busy = busyPresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                data-cb="home-preset"
                data-preset-id={p.id}
                title={p.assumes}
                disabled={!!busyPresetId}
                onClick={() => onApplyPreset(p)}
                style={{ ...PRESET_BTN, opacity: busyPresetId && !busy ? 0.55 : 1 }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 800, color: TEXT_1 }}>
                  {p.emoji} {p.title}
                </span>
                <span style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.35 }}>
                  {busy ? 'Собираю план…' : p.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
