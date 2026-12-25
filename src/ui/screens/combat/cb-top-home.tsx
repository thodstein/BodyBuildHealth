/**
 * cb-top-home.tsx — верхняя панель/обзор планировщика единоборств:
 * hero со статистикой, «Мой план» с прогрессом по дате, быстрые действия,
 * пресеты старта и входы в библиотеку упражнений и базу знаний.
 */
import React from 'react';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { combatPlanProgress, combatPlanSummary } from '../../../engines/combat/combat-plan-progress';
import {
  COMBAT_START_PRESETS as COMBAT_START_PRESET_UI,
  type CombatStartPreset,
} from '../../../engines/combat/combat-start-presets';
import { READY_DISC_LABEL, READY_GOAL_LABEL, READY_LEVEL_LABEL } from '../../../engines/combat/combat-ready-programs';
import { getCombatStyleVariant } from '../../../engines/combat/combat-discipline-variants';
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
  onOpenPlan: () => void;
  onApplyPreset: (preset: CombatStartPreset) => void;
  busyPresetId?: string | null;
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
  onOpenPlan,
  onApplyPreset,
  busyPresetId,
}) => {
  const summary = React.useMemo(() => combatPlanSummary(plan), [plan]);
  const progress = React.useMemo(() => combatPlanProgress(plan, todayIso), [plan, todayIso]);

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
              🥊 Быстрый старт и обзор
            </span>
            <Badge color={ACCENT} bg={ACCENT_SOFT} border="var(--accent-purple, #a78bfa)">
              ТОП-уровень
            </Badge>
          </div>
          <div style={HINT_SM}>
            Бокс · ММА · Борьба · Кикбоксинг · Общая — сила, кондиция, лагерь, весогонка и готовность с честной
            доказательной базой.
          </div>
        </div>

        <div className="cb-home-stats-grid" style={{ display: 'grid', gap: 8 }}>
          <StatTile label="Программ" value={String(programCount)} sub="готовые шаблоны" icon="📚" />
          <StatTile
            label="Упражнений"
            value={String(exerciseCount)}
            color="var(--accent-pink, #f472b6)"
            sub="с биомеханикой"
            icon="🏋"
          />
          <StatTile
            label="Принципов"
            value={String(principleCount)}
            color="var(--info, #1e90ff)"
            sub="с источниками"
            icon="📘"
          />
          <StatTile
            label="Терминов"
            value={String(glossaryCount)}
            color="var(--warning, #ffa502)"
            sub="глоссарий"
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
            📚 Готовые программы
          </button>
          <button
            type="button"
            data-cb="home-fast"
            onClick={onFast}
            style={{ ...BTN_GHOST, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
          >
            ⚡ Быстрый план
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
            ⚙ Полный конструктор
          </button>
          <button
            type="button"
            data-cb="home-exercises"
            onClick={onExercises}
            style={{ ...BTN_GHOST, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
          >
            🏋 Упражнения · {exerciseCount}
          </button>
          <button
            type="button"
            data-cb="home-knowledge"
            onClick={onKnowledge}
            style={{ ...BTN_GHOST, width: '100%', minHeight: 44, padding: '11px 12px', fontSize: 13 }}
          >
            📘 Методика и источники
          </button>
        </div>
      </div>

      {summary && plan ? (
        <div className="cb-home-plan" data-cb="home-plan" style={{ ...CARD, gap: 8, padding: 12 }}>
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
          >
            <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>📋 Мой план</span>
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
            Открыть план →
          </button>
        </div>
      ) : (
        <div className="cb-home-start" data-cb="home-start" style={{ ...CARD, gap: 6, padding: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>С чего начать</span>
          <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.5 }}>
            1. Выберите готовую программу или пресет ниже — план соберётся за 1 клик.
            <br />
            2. Проверьте шаги «Атлет» и «Вне зала» (вес, травмы, спарринг, дата боя).
            <br />
            3. В плане — недели, «Почему так», готовность, экспорт и печать.
          </div>
        </div>
      )}

      <div className="cb-home-presets" data-cb="home-presets" style={{ ...CARD, gap: 8, padding: 12 }}>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}
        >
          <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>⚡ Быстрый старт по пресетам</span>
          <span style={{ fontSize: 10.5, color: TEXT_3 }}>пресет — стартовая точка, не диагноз</span>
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
