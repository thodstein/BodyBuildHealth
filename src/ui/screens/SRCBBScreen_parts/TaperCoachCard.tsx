// LEGACY PL-AUTO — не расширять, новые фичи только в v2
/**
 * TaperCoachCard.tsx — 🧠 ТРЕНЕРСКАЯ КАРТОЧКА тапера/пика ПЛ (вынесена из SRCBBScreen,
 * чтобы не перегружать главный экран): авто-подбор схемы, вердикт готовности к старту,
 * сравнение сценариев «что если…», оценка прикидов из дневника, копирование сводки.
 */
import React from 'react';
import type { LMSBuildOutput } from '../../../engines/lms/lms-builder.engine';
import {
  recommendTaperConfig, coachPLPeakPlan, pmFeasibility, projectPmToMeet,
  compareTaperScenarios, evaluateMeetAttemptsFromDiary, buildTaperCoachPrintHtml,
  type TaperCoachCtx, type TaperConfigRecommendation,
} from '../../../engines/lms/lms-taper-coach.engine';
import { MEET_STRATEGY_PCT_LABEL, type MeetStrategy } from '../../../engines/lms/competition-attempts';
import { BTN_GHOST as TRAIN_BTN_GHOST } from '../TrainingScreen_parts/training-ui';

// Фаза 3: кнопка — из единого кита training-ui.
const BTN_GHOST = TRAIN_BTN_GHOST;

export interface TaperCoachCardProps {
  /** Текущий план ПЛ (с тапером или без). */
  builtSrc: LMSBuildOutput | null;
  /** Тапер уже применён к плану (показывать вердикт/сценарии/оценку). */
  hasTaper: boolean;
  /** Строит контекст спортсмена (усталость/ACWR/дневник/вес/ПМ). */
  buildCtx: () => TaperCoachCtx;
  /** Применить рекомендацию (схема/длительность/весовая цель/mock/пост-старт). */
  applyRecommendation: (r: TaperConfigRecommendation) => void;
  /** Текущая стратегия прикидов. */
  attemptStrategy: MeetStrategy;
  /** Сменить стратегию прикидов (из оценки по дневнику). */
  onStrategyChange: (s: MeetStrategy) => void;
  /** Сессии дневника тренировок (WorkoutSession[]) для оценки прикидов. */
  diarySessions: unknown[];
  /** Показать сообщение пользователю. */
  onNote: (msg: string) => void;
}

import { copyOrShareText, printHtmlApk } from '../../../core/apk-share';

const copyText = (text: string, done: () => void) => {
  void copyOrShareText(text, 'Тренерский вердикт тапера')
    .then((outcome) => {
      if (outcome !== 'failed') done();
    })
    .catch((e) => console.warn('[TaperCoachCard] copyOrShareText failed:', e));
};

export const TaperCoachCard: React.FC<TaperCoachCardProps> = ({ builtSrc, hasTaper, buildCtx, applyRecommendation, attemptStrategy, onStrategyChange, diarySessions, onNote }) => {
  const ctx = buildCtx();
  return (
    <div className="pl-tapercoach" style={{ padding: 8, borderRadius: 'var(--ath-radius-sm, 10px)', background: 'var(--surface-2, #181d26)', border: '1px solid var(--accent-purple, #a78bfa)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>🧠 Тренерская работа</div>
        <button type="button"
          onClick={() => { try { applyRecommendation(recommendTaperConfig(buildCtx())); } catch (error) { onNote(`⚠ Ошибка подбора: ${(error as Error).message}`); } }}
          style={{  minHeight: 44,...BTN_GHOST, border: '1px solid var(--accent-purple, #a78bfa)', color: 'var(--accent-purple, #a78bfa)', background: 'var(--surface-2, #181d26)' }}
          title="Автоматически подобрать схему тапера, длительность, весовую цель, mock meet и пост-старт под ваши усталость/ACWR/вес/план ПМ"
        >🤖 Подобрать тапер автоматически</button>
      </div>

      {builtSrc && hasTaper && (() => {
        try {
          const verdict = coachPLPeakPlan(builtSrc, buildCtx());
          const scoreColor = verdict.score >= 85 ? 'var(--accent, #00e68a)' : verdict.score >= 65 ? 'var(--warning, #ffa502)' : verdict.score >= 40 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)';
          const feas = pmFeasibility(buildCtx());
          const weeksToMeet = ctx.weeksToMeet ?? 1;
          const projected = builtSrc.weeks[builtSrc.weeks.length - 1]?.pmRow
            ? projectPmToMeet(builtSrc.weeks[builtSrc.weeks.length - 1].pmRow, builtSrc.template?.meta?.correctionPct ?? 0.005, weeksToMeet) : null;
          return (
            <div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                <span style={{ fontSize: 20, fontWeight: 800, color: scoreColor }}>{verdict.score}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{verdict.label}</span>
                {projected && (() => {
                  const sq = projected['Присед'] ?? projected['Приседания со штангой'];
                  if (!sq) return null;
                  return <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>· прогноз к старту: присед ≈ {sq} кг</span>;
                })()}
              </div>
              {verdict.notes.slice(0, 6).map((n, i) => (
                <div key={i} style={{ fontSize: 10, color: n.severity === 'danger' ? 'var(--danger, #ff4757)' : n.severity === 'warn' ? 'var(--warning, #ffa502)' : n.severity === 'info' ? 'var(--info, #1e90ff)' : 'var(--text, #f8fafc)', padding: '2px 0', lineHeight: 1.4 }}>{n.icon} {n.text}</div>
              ))}
              {feas.status !== 'realistic' && feas.lifts.length > 0 && (
                <div style={{ fontSize: 10, color: feas.status === 'unrealistic' ? 'var(--danger, #ff4757)' : 'var(--warning, #ffa502)', marginTop: 3 }}>🎯 {feas.summary}</div>
              )}
              <button type="button"
                onClick={() => { try { applyRecommendation(verdict.actions ?? recommendTaperConfig(buildCtx())); } catch (error) { onNote(`⚠ Ошибка: ${(error as Error).message}`); } }}
                style={{  minHeight: 44,...BTN_GHOST, marginTop: 6, border: '1px solid var(--accent-line, rgba(0,230,138,0.45))', color: 'var(--accent, #00e68a)', background: 'var(--accent-soft, rgba(0,230,138,0.14))' }}
                title="Применить рекомендуемые настройки тапера (схема/длительность/весовая цель/mock/пост-старт) — затем нажмите «📉 Добавить тапер к плану»"
              >✅ Применить рекомендации тренера</button>
              <button type="button"
                onClick={() => {
                  try {
                    const lines = [
                      `🧠 Тренерский вердикт: ${verdict.score}/100 — ${verdict.label}`,
                      ...verdict.notes.map(n => `${n.icon} ${n.text}`),
                      feas.summary && feas.lifts.length > 0 ? `🎯 ${feas.summary}` : '',
                      projected && projected['Присед'] ? `🔮 Прогноз к старту: присед ≈ ${projected['Присед']} кг` : '',
                    ].filter(Boolean);
                    copyText(lines.join('\n'), () => onNote('📋 Вердикт тренера скопирован в буфер'));
                  } catch (error) { onNote(`⚠ Не удалось скопировать: ${(error as Error).message}`); }
                }}
                style={{  minHeight: 44,...BTN_GHOST, marginTop: 6, marginLeft: 6, border: '1px solid var(--border-strong, rgba(255,255,255,0.16))', color: 'var(--text, #f8fafc)', background: 'var(--surface-2, #181d26)' }}
                title="Скопировать полную сводку вердикта тренера (score, заметки, достижимость ПМ, прогноз)"
              >📋 Копировать вердикт</button>
              <button
                type="button"
                onClick={() => {
                  try {
                    void printHtmlApk(buildTaperCoachPrintHtml(verdict, buildCtx()), 'taper-coach-report.html');
                  } catch (error) { onNote(`⚠ Не удалось открыть печать: ${(error as Error).message}`); }
                }}
                style={{  minHeight: 44,...BTN_GHOST, marginTop: 6, marginLeft: 6, border: '1px solid var(--info, #1e90ff)', color: 'var(--info, #1e90ff)', background: 'var(--info-soft, rgba(56,189,248,0.14))' }}
                title="Печать полной тренерской сводки (score, заметки, достижимость ПМ, сценарии) — PDF через диалог печати"
              >🖨 Печать сводки (PDF)</button>

              {/* 🔀 Сравнение сценариев тапера */}
              <div style={{ marginTop: 8, padding: 6, borderRadius: 8, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)', marginBottom: 4 }}>🔀 Сравнение сценариев («что если…»)</div>
                {(() => {
                  const cmp = compareTaperScenarios(buildCtx());
                  return (
                    <>
                      {cmp.results.slice(0, 5).map((r) => (
                        <div key={r.scenario.id} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 10, padding: '2px 0' }}>
                          <span style={{ minWidth: 26, fontWeight: 800, color: r.scenario.id === cmp.best.scenario.id ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)' }}>{r.score}</span>
                          <span style={{ flex: 1, color: 'var(--text, #f8fafc)' }}>{r.summary}</span>
                          {r.scenario.id === cmp.best.scenario.id && <span style={{ fontSize: 9, color: 'var(--accent, #00e68a)', fontWeight: 700 }}>лучший</span>}
                        </div>
                      ))}
                      <button type="button"
                        onClick={() => { applyRecommendation({ mode: cmp.best.scenario.mode, taperWeeks: cmp.best.scenario.taperWeeks, weightGoal: 'auto', mockMeet: true, postMeet: true, strategy: attemptStrategy, rationale: [`🔀 Лучший сценарий: ${cmp.best.summary}`] }); }}
                        style={{  minHeight: 44,...BTN_GHOST, marginTop: 4, border: '1px solid var(--accent-purple, #a78bfa)', color: 'var(--accent-purple, #a78bfa)', background: 'var(--surface-2, #181d26)' }}
                        title="Применить лучший сценарий (схема + длительность) — затем «📉 Добавить тапер к плану»"
                      >🎯 Применить лучший сценарий</button>
                    </>
                  );
                })()}
              </div>

              {/* 🩺 Оценка прикидов из дневника */}
              {(() => {
                const attempts = [...builtSrc.weeks].reverse().find(w => w.meetAttempts)?.meetAttempts;
                if (!attempts) return null;
                const evalRes = evaluateMeetAttemptsFromDiary(attempts, diarySessions as never);
                if (!evalRes) return null;
                return (
                  <div style={{ marginTop: 6, padding: 6, borderRadius: 8, background: 'var(--info-soft, rgba(56,189,248,0.14))', border: '1px solid var(--info, #1e90ff)' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--info, #1e90ff)', marginBottom: 2 }}>🩺 Оценка прикидов по дневнику</div>
                    <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{evalRes.summary}</div>
                    {evalRes.nextStrategy !== attemptStrategy && (
                      <button type="button"
                        onClick={() => { onStrategyChange(evalRes.nextStrategy); onNote(`🏁 Стратегия прикидов обновлена по факту дневника: ${MEET_STRATEGY_PCT_LABEL[evalRes.nextStrategy]} — нажмите «🔄 Обновить прикиды».`); }}
                        style={{  minHeight: 44,...BTN_GHOST, marginTop: 4, border: '1px solid var(--info, #1e90ff)', color: 'var(--info, #1e90ff)', background: 'var(--info-soft, rgba(56,189,248,0.14))' }}
                      >📌 Применить стратегию «{MEET_STRATEGY_PCT_LABEL[evalRes.nextStrategy]}»</button>
                    )}
                  </div>
                );
              })()}
            </div>
          );
        } catch { return null; }
      })()}
    </div>
  );
};

export default TaperCoachCard;
