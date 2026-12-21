/**
 * PLSynthesisCard.tsx — UI второго пути ПЛ-авто: «синтез из реальных блоков»
 * + режимы «Обычный / Быстрый» + цель по разряду + провенанс.
 *
 * Вся логика — в pl-synth.engine/pl-goal-plan.engine; карточка только собирает
 * вход, показывает детерминированный предпросмотр и применяет план по явной кнопке.
 */
import React, { useMemo, useState } from 'react';
import { BbCard } from '../TrainingScreen_parts/training-ui';
import type { LMSBuildOutput } from '../../../engines/lms/lms-builder.engine';
import {
  buildPLSynthesizedOutput,
  summarizePLSynthResult,
  synthesizePLPlan,
} from '../../../engines/lms/pl-synth.engine';
import type { PLSynthInput, PLSynthResult } from '../../../engines/lms/pl-synth-types';
import {
  synthesizePLSeasonCalendar,
  type PLSeasonCalendarResult,
} from '../../../engines/lms/pl-season-calendar.engine';
import { evaluatePLRankGoal, PL_GOAL_RANK_OPTIONS, RANK_LABELS } from '../../../engines/lms/pl-goal-plan.engine';
import type { RankKey } from '../../../engines/pl-norms.engine';
import type { PLGear } from '../../../engines/lms/pl-norms-bridge.engine';

export interface PLSynthesisMeetOption {
  id: string;
  name: string;
  weeksToStart: number;
}

export interface PLSynthesisCardProps {
  level: string;
  goal: string;
  dir: string;
  days: number;
  bw: number;
  pmMap: Record<string, number>;
  fallbackPm?: number;
  defaultWeeks: number;
  equipment?: string[];
  blockedPatterns?: string[];
  meets?: PLSynthesisMeetOption[];
  mode: 'standard' | 'fast';
  onModeChange: (mode: 'standard' | 'fast') => void;
  onApply: (output: LMSBuildOutput) => void;
  sex?: string;
  bodyWeight?: number;
  federation?: string;
  gear?: string;
}

const btn = (active = false): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 9,
  border: active ? '1px solid var(--accent, #00e68a)' : '1px solid rgba(255,255,255,0.14)',
  background: active ? 'rgba(0,230,138,0.16)' : 'rgba(255,255,255,0.04)',
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
});

const inputStyle: React.CSSProperties = {
  minHeight: 44,
  padding: '8px 10px',
  borderRadius: 9,
  border: '1px solid rgba(255,255,255,0.16)',
  background: 'rgba(0,0,0,0.25)',
  color: '#fff',
  fontSize: 12,
  width: 96,
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  color: '#fff',
  opacity: 0.85,
  marginBottom: 3,
  display: 'block',
};

function asGear(v: string | undefined): PLGear {
  return v === 'single-ply' || v === 'multi-ply' ? v : 'classic';
}

function asFed(v: string | undefined): string {
  const s = String(v || '').toLowerCase();
  return s === 'ipf' || s === 'fpr' || s === 'wpc' ? s : 'fpr';
}

function asSex(v: string | undefined): 'male' | 'female' {
  return v === 'female' ? 'female' : 'male';
}

export const PLSynthesisCard: React.FC<PLSynthesisCardProps> = ({
  level,
  goal,
  dir,
  days,
  bw,
  pmMap,
  fallbackPm = 80,
  defaultWeeks,
  equipment,
  blockedPatterns,
  meets = [],
  mode,
  onModeChange,
  onApply,
  sex,
  bodyWeight,
  federation,
  gear,
}) => {
  const [pathMode, setPathMode] = useState<'auto' | 'compose' | 'synthesize'>('auto');
  const [weeksInput, setWeeksInput] = useState<number>(Math.max(1, Math.round(defaultWeeks || 8)));
  const [useMeet, setUseMeet] = useState<boolean>(false);
  const [meetId, setMeetId] = useState<string>(meets[0]?.id ?? '');
  const [meetWeeks, setMeetWeeks] = useState<number>(Math.max(2, Math.round(meets[0]?.weeksToStart ?? 10)));
  const [taperWeeks, setTaperWeeks] = useState<number>(2);
  const [postMeet, setPostMeet] = useState<boolean>(false);
  const [skippedWeeks, setSkippedWeeks] = useState<number>(0);
  const [minutes, setMinutes] = useState<number>(90);
  const [goalFed, setGoalFed] = useState<string>(asFed(federation));
  const [goalGear, setGoalGear] = useState<PLGear>(asGear(gear));
  const [goalSex, setGoalSex] = useState<'male' | 'female'>(asSex(sex));
  const [goalBw, setGoalBw] = useState<number>(Math.max(30, Math.round(bodyWeight ?? bw ?? 80)));
  const [goalRank, setGoalRank] = useState<RankKey>('kms');
  const [lastResult, setLastResult] = useState<PLSynthResult | null>(null);
  const [lastInput, setLastInput] = useState<PLSynthInput | null>(null);
  const [seasonResult, setSeasonResult] = useState<PLSeasonCalendarResult | null>(null);
  const [message, setMessage] = useState<string>('');

  const selectedMeet = meets.find((m) => m.id === meetId) ?? meets[0];
  const effectiveMeetWeeks = useMeet
    ? meets.length > 0
      ? (selectedMeet?.weeksToStart ?? meetWeeks)
      : meetWeeks
    : undefined;

  const goalResult = useMemo(
    () =>
      evaluatePLRankGoal({
        fed: goalFed,
        gear: goalGear,
        sex: goalSex,
        bodyWeight: goalBw,
        plannedPm: pmMap,
        targetRank: goalRank,
      }),
    [goalFed, goalGear, goalSex, goalBw, pmMap, goalRank],
  );

  const makeInput = (): PLSynthInput => ({
    goal,
    level,
    direction: dir,
    daysPerWeek: days,
    weeks: useMeet ? undefined : Math.max(1, Math.round(Number(weeksInput) || 1)),
    meet: useMeet
      ? {
          weeksToStart: Math.max(1, Math.round(Number(effectiveMeetWeeks) || 1)),
          name: selectedMeet?.name,
          taperWeeks: Math.max(1, Math.min(4, Math.round(Number(taperWeeks) || 2))),
          postMeet,
          strategy: 'balanced',
        }
      : null,
    pmMap,
    fallbackPm,
    equipment,
    blockedPatterns,
    minutesPerSession: Number(minutes) > 0 ? Number(minutes) : undefined,
    skippedWeeks: Math.max(0, Math.min(51, Math.round(Number(skippedWeeks) || 0))),
    mode: pathMode,
  });

  const run = () => {
    try {
      const input = makeInput();
      const result = synthesizePLPlan(input);
      setLastInput(input);
      setLastResult(result);
      setSeasonResult(null);
      setMessage(
        result.ok
          ? '✅ План рассчитан — проверьте провенанс и примените.'
          : `⛔ ${result.reasons[0] ?? 'синтез невозможен'}`,
      );
    } catch (err) {
      setLastResult(null);
      setLastInput(null);
      setMessage(`⚠ Ошибка синтеза: ${(err as Error)?.message ?? String(err)}`);
    }
  };

  const runSeason = () => {
    try {
      const input = makeInput();
      const result = synthesizePLSeasonCalendar({
        ...input,
        weeks: undefined,
        meet: null,
        meets: meets.map((m) => ({
          id: m.id,
          name: m.name,
          weeksToStart: m.weeksToStart,
          taperWeeks: Math.max(1, Math.min(4, Math.round(Number(taperWeeks) || 2))),
          postMeet,
        })),
      });
      setSeasonResult(result);
      setLastResult(null);
      setLastInput(null);
      setMessage(
        result.ok
          ? `✅ Сезон по ${meets.length} стартам (${result.totalWeeks} нед) рассчитан — проверьте и примените.`
          : `⛔ ${result.reasons[0] ?? 'сезон не собран'}`,
      );
    } catch (err) {
      setSeasonResult(null);
      setMessage(`⚠ Ошибка календаря сезона: ${(err as Error)?.message ?? String(err)}`);
    }
  };

  const apply = () => {
    if (seasonResult?.ok && seasonResult.output) {
      onApply(seasonResult.output);
      setMessage(
        `✅ Применён сезон: ${seasonResult.output.weeks.length} нед (${seasonResult.segments.length} старта).`,
      );
      return;
    }
    if (!lastResult?.ok || !lastInput) return;
    try {
      const out = buildPLSynthesizedOutput(lastResult, lastInput);
      onApply(out);
      setMessage(
        `✅ Применено: ${out.weeks.length} нед (${lastResult.provenance?.mode === 'compose' ? 'композиция блоков' : 'дневной синтез'}).`,
      );
    } catch (err) {
      setMessage(`⚠ Не удалось применить: ${(err as Error)?.message ?? String(err)}`);
    }
  };

  const fast = mode === 'fast';
  const resultLines = lastResult ? summarizePLSynthResult(lastResult) : [];

  return (
    <div data-pl="pl-synth-card">
      <BbCard icon="🧬" accent="#22d3ee" title="Синтез из реальных блоков (путь B)" style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 10, color: '#fff', fontWeight: 700 }}>Режим:</span>
          <button
            type="button"
            data-pl="synth-mode-standard"
            aria-pressed={!fast}
            onClick={() => onModeChange('standard')}
            style={btn(!fast)}
          >
            Обычный
          </button>
          <button
            type="button"
            data-pl="synth-mode-fast"
            aria-pressed={fast}
            onClick={() => onModeChange('fast')}
            style={btn(fast)}
          >
            ⚡ Быстрый
          </button>
          <span style={{ fontSize: 10, color: '#fff', opacity: 0.8 }}>
            {fast
              ? 'Минимум полей, тот же движок, проверки и согласие.'
              : 'Полный конструктор: путь, календарь, ограничения, цель и сравнение.'}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            alignItems: 'center',
            marginBottom: 8,
            fontSize: 10,
            color: '#fff',
          }}
        >
          <span>
            Уровень: <b>{level}</b>
          </span>
          <span>
            Цель: <b>{goal}</b>
          </span>
          <span>
            Дней/нед: <b>{days}</b>
          </span>
          <span>
            ПМ: <b>{Object.values(pmMap).filter((v) => Number.isFinite(v) && v > 0).length}</b>
          </span>
          {equipment && equipment.length > 0 && <span>Оборудование задано ({equipment.length})</span>}
        </div>

        {!fast && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <span style={labelStyle}>Путь:</span>
            {(['auto', 'compose', 'synthesize'] as const).map((m) => (
              <button
                key={m}
                type="button"
                data-pl={`synth-path-${m}`}
                aria-pressed={pathMode === m}
                onClick={() => setPathMode(m)}
                style={btn(pathMode === m)}
              >
                {m === 'auto' ? 'Авто' : m === 'compose' ? 'Композиция блоков' : 'Дневной синтез'}
              </button>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 8 }}>
          <label>
            <span style={labelStyle}>Длина плана, нед</span>
            <input
              type="number"
              min={1}
              max={52}
              step={1}
              value={weeksInput}
              disabled={useMeet}
              onChange={(e) => setWeeksInput(Math.max(1, Math.min(52, Math.round(Number(e.target.value) || 1))))}
              style={{ ...inputStyle, opacity: useMeet ? 0.5 : 1 }}
              data-pl="synth-weeks"
              aria-label="Длина плана в неделях"
            />
          </label>
          <button
            type="button"
            data-pl="synth-use-meet"
            aria-pressed={useMeet}
            onClick={() => setUseMeet((v) => !v)}
            style={btn(useMeet)}
          >
            🏁 До старта
          </button>
          <label>
            <span style={labelStyle}>Пропущено нед (не догонять)</span>
            <input
              type="number"
              min={0}
              max={51}
              step={1}
              value={skippedWeeks}
              onChange={(e) => setSkippedWeeks(Math.max(0, Math.min(51, Math.round(Number(e.target.value) || 0))))}
              style={{ ...inputStyle, width: 72 }}
              data-pl="synth-skipped"
              aria-label="Пропущено недель (не догонять объёмом)"
            />
          </label>
          {useMeet && (
            <>
              {meets.length > 0 ? (
                <div>
                  <span style={labelStyle}>Старт из реестра</span>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {meets.slice(0, 4).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMeetId(m.id)}
                        aria-pressed={meetId === m.id}
                        style={btn(meetId === m.id)}
                      >
                        {m.name} · {m.weeksToStart} нед
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <label>
                  <span style={labelStyle}>Недель до старта</span>
                  <input
                    type="number"
                    min={2}
                    max={52}
                    value={meetWeeks}
                    onChange={(e) => setMeetWeeks(Math.max(2, Math.min(52, Math.round(Number(e.target.value) || 2))))}
                    style={inputStyle}
                    aria-label="Недель до старта"
                  />
                </label>
              )}
              {!fast && (
                <>
                  <label>
                    <span style={labelStyle}>Тапер, нед</span>
                    <input
                      type="number"
                      min={1}
                      max={4}
                      value={taperWeeks}
                      onChange={(e) => setTaperWeeks(Math.max(1, Math.min(4, Math.round(Number(e.target.value) || 2))))}
                      style={{ ...inputStyle, width: 72 }}
                      aria-label="Недель тапера"
                    />
                  </label>
                  <button
                    type="button"
                    aria-pressed={postMeet}
                    onClick={() => setPostMeet((v) => !v)}
                    style={btn(postMeet)}
                  >
                    + пост-нед
                  </button>
                </>
              )}
            </>
          )}
          {!fast && (
            <label>
              <span style={labelStyle}>Лимит мин/сессию (оценка)</span>
              <input
                type="number"
                min={20}
                max={240}
                value={minutes}
                onChange={(e) => setMinutes(Math.max(20, Math.min(240, Math.round(Number(e.target.value) || 90))))}
                style={{ ...inputStyle, width: 84 }}
                aria-label="Лимит минут на сессию"
              />
            </label>
          )}
        </div>

        {!fast && (
          <div
            data-pl="synth-goal"
            style={{
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 10,
              padding: 8,
              marginBottom: 8,
              background: 'rgba(255,255,255,0.02)',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 4 }}>
              🎯 Цель по разряду (из таблиц нормативов)
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
              {(['fpr', 'ipf', 'wpc'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setGoalFed(f)}
                  aria-pressed={goalFed === f}
                  style={btn(goalFed === f)}
                >
                  {f === 'fpr' ? 'ФПР/IPF' : f.toUpperCase()}
                </button>
              ))}
              {(['classic', 'single-ply', 'multi-ply'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGoalGear(g)}
                  aria-pressed={goalGear === g}
                  style={btn(goalGear === g)}
                >
                  {g === 'classic' ? 'Классика' : g === 'single-ply' ? 'Однослой' : 'Многослой'}
                </button>
              ))}
              {(['male', 'female'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setGoalSex(s)}
                  aria-pressed={goalSex === s}
                  style={btn(goalSex === s)}
                >
                  {s === 'male' ? 'Муж' : 'Жен'}
                </button>
              ))}
              <label>
                <span style={labelStyle}>Вес, кг</span>
                <input
                  type="number"
                  min={30}
                  max={250}
                  value={goalBw}
                  onChange={(e) => setGoalBw(Math.max(30, Math.min(250, Math.round(Number(e.target.value) || 80))))}
                  style={{ ...inputStyle, width: 76 }}
                  aria-label="Вес тела для норматива"
                />
              </label>
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
              {PL_GOAL_RANK_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setGoalRank(r)}
                  aria-pressed={goalRank === r}
                  style={btn(goalRank === r)}
                >
                  {RANK_LABELS[r]}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.5 }}>
              {goalResult.ok ? (
                <>
                  <div>
                    Плановый тотал: <b>{goalResult.total} кг</b> · категория <b>{goalResult.categoryLabel}</b> · сейчас:{' '}
                    <b>{goalResult.achievedLabel}</b>
                  </div>
                  <div>
                    Цель {goalResult.targetLabel}:{' '}
                    <b>
                      {goalResult.targetTotal != null
                        ? goalResult.reached
                          ? `✅ достигнута (${goalResult.targetTotal} кг)`
                          : `разрыв ${Math.abs(goalResult.gapKg ?? 0)} кг (до ${goalResult.targetTotal} кг)`
                        : 'нет порога в таблице'}
                    </b>
                  </div>
                </>
              ) : (
                <div>{goalResult.note}</div>
              )}
              <div style={{ opacity: 0.85 }}>{goalResult.note}</div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            data-pl="synth-run"
            onClick={run}
            style={{
              ...btn(true),
              minHeight: 48,
              background: 'linear-gradient(135deg, var(--accent, #00e68a), #22d3ee)',
              color: '#06110d',
              border: 'none',
            }}
          >
            {fast ? '⚡ Собрать быстрый план' : '⚙ Рассчитать синтез'}
          </button>
          {!fast && meets.length > 1 && (
            <button
              type="button"
              data-pl="synth-run-season"
              onClick={runSeason}
              style={{ ...btn(false), minHeight: 44 }}
              title="Календарь по датам всех стартов: обучение + канонический тапер + старт для каждого"
            >
              🏁 Сезон по всем стартам ({meets.length})
            </button>
          )}
          {message && (
            <span
              role="status"
              data-pl="synth-message"
              style={{
                fontSize: 11,
                color: message.startsWith('⛔') || message.startsWith('⚠') ? '#f59e0b' : '#22c55e',
              }}
            >
              {message}
            </span>
          )}
        </div>

        {seasonResult && (
          <div data-pl="synth-season-result" style={{ marginTop: 10, fontSize: 11, color: '#fff', lineHeight: 1.5 }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>
              {seasonResult.ok ? `🏁 Сезон по стартам: ${seasonResult.totalWeeks} нед` : '⛔ Сезон не собран'}
            </div>
            {seasonResult.ok ? (
              <>
                {seasonResult.segments.map((s) => (
                  <div key={s.meetId}>
                    • {s.meetName} (нед {s.meetWeek}): {s.note}
                  </div>
                ))}
                {seasonResult.rationale && <div style={{ opacity: 0.85, marginTop: 4 }}>{seasonResult.rationale}</div>}
                {seasonResult.warnings.slice(0, 4).map((w, i) => (
                  <div key={i} style={{ color: '#f59e0b' }}>
                    {w}
                  </div>
                ))}
              </>
            ) : (
              seasonResult.reasons.map((r, i) => <div key={i}>• {r}</div>)
            )}
            {seasonResult.ok && (
              <button
                type="button"
                data-pl="synth-apply-season"
                onClick={apply}
                style={{
                  ...btn(true),
                  minHeight: 48,
                  marginTop: 8,
                  background: '#22c55e',
                  color: '#05130a',
                  border: 'none',
                }}
              >
                ✅ Применить сезон
              </button>
            )}
          </div>
        )}

        {lastResult && (
          <div data-pl="synth-result" style={{ marginTop: 10, fontSize: 11, color: '#fff', lineHeight: 1.5 }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>
              {lastResult.ok ? (fast ? '⚡ Быстрый вариант' : '📋 Результат синтеза') : '⛔ Синтез заблокирован'}
            </div>
            {lastResult.ok ? (
              <>
                {resultLines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
                {!fast && lastResult.candidates.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <div style={{ fontWeight: 700 }}>Кандидаты (метрики + ограничения):</div>
                    {lastResult.candidates.slice(0, 3).map((c) => (
                      <div key={`${c.cycleId}-${c.weeks}`} style={{ opacity: 0.9 }}>
                        • {c.title} ({c.cycleId}) · {c.weeks} нед · {c.period} · {c.sessionsPerWeek} дн/нед — {c.reason}
                      </div>
                    ))}
                  </div>
                )}
                {!fast && lastResult.provenance && lastResult.provenance.weeks.length > 0 && (
                  <details style={{ marginTop: 6 }}>
                    <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>
                      Провенанс по неделям ({lastResult.provenance.weeks.length})
                    </summary>
                    {lastResult.provenance.weeks.map((w) => (
                      <div key={w.week} style={{ fontSize: 10, opacity: 0.9 }}>
                        нед {w.week}: {w.kind}
                        {w.sourceCycleId ? ` · ${w.sourceCycleId}#${(w.sourceWeekIndex ?? 0) + 1}` : ''}
                        {w.omittedDayIndexes?.length
                          ? ` · опущены дни ${w.omittedDayIndexes.map((d) => d + 1).join(',')}`
                          : ''}
                        {w.substituted?.length
                          ? ` · замены: ${w.substituted.map((s) => `${s.from}→${s.to}`).join('; ')}`
                          : ''}
                      </div>
                    ))}
                  </details>
                )}
              </>
            ) : (
              <>
                {lastResult.reasons.map((r, i) => (
                  <div key={i}>• {r}</div>
                ))}
                {fast && (
                  <button
                    type="button"
                    onClick={() => onModeChange('standard')}
                    style={{ ...btn(false), marginTop: 6 }}
                  >
                    Открыть обычный режим
                  </button>
                )}
              </>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
              {lastResult.ok && (
                <button
                  type="button"
                  data-pl="synth-apply"
                  onClick={apply}
                  style={{ ...btn(true), minHeight: 48, background: '#22c55e', color: '#05130a', border: 'none' }}
                >
                  ✅ Применить синтезированный план
                </button>
              )}
              {!fast && lastResult.candidates.length > 3 && (
                <span style={{ fontSize: 10, opacity: 0.75 }}>
                  Показаны первые 3 из {lastResult.candidates.length} кандидатов.
                </span>
              )}
            </div>
          </div>
        )}
      </BbCard>
    </div>
  );
};
