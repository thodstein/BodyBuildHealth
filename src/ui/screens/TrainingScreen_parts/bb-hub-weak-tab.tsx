/**
 * bb-hub-weak-tab.tsx — таб «Слабые» (волна 3 плана хабов: декомпозиция).
 *
 * Перенос разметки 1:1 из `BBDiagnosticsHub.tsx`: зоны роста (1–2), причины из
 * движка слабости, топ-3 упражнений и коррекции с выбором (идёт первой в
 * инъекцию/экспорт/блок). Расчёты остаются в хабе — здесь только рендер.
 *
 * Про контракт пропсов: это ЧИСТО презентационная секция, значения приходят из
 * мемо-узлов хаба (report/weakCauses/correctiveTopByZone/…), поэтому вычисленные
 * величины описаны как `any` — их форму задаёт движок, а не эта разметка.
 * Жёстко типизированы только state/setState: их форма — контракт хаба.
 */
import React from 'react';
import { Icon } from '../../kit/Icon';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { ruCount } from '../../../engines/ru-plural';
import type { BBState } from './BBDiagnosticsHub';

export interface BbWeakTabProps {
  state: BBState;
  setState: React.Dispatch<React.SetStateAction<BBState>>;
  toggleWeak: (id: string) => void;
  bbPlan: any;
  canonicalMuscle: any;
  chipStyle: any;
  corrBlockLines: any;
  corrDoseFlags: any;
  corrInPlanDropped: any;
  correctiveDose: any;
  correctiveLoadFactor: any;
  correctiveTopByZone: any;
  correctiveWeightHint: any;
  diarySessions: any;
  e1rmTrend: any;
  handleAnnualApply: any;
  handleInjectToPlan: any;
  handleRestoreSnapshot: any;
  handleRollbackInject: any;
  handleSpecIcs: any;
  hasInjectPrev: any;
  headCoverage: any;
  lastWeakHeads: any;
  lrDirection: any;
  lrVerdicts: any;
  mmcAdvice: any;
  planHistory: any;
  profileWorkMax: any;
  readiness: any;
  redFlags: any;
  report: any;
  returnActive: any;
  returnCriteria: any;
  returnToPlan: any;
  top3ByZone: any;
  weakCauses: any;
  weakRu: any;
  GRANULAR_OPTS: any;
  MUSCLE_LABEL_RU: any;
  LR_PHASE_ASYM_NOTE: any;
}

export const BbWeakTab: React.FC<BbWeakTabProps> = (props) => {
  const {
    state, setState, toggleWeak, bbPlan, canonicalMuscle, chipStyle, corrBlockLines, corrDoseFlags, corrInPlanDropped, correctiveDose, correctiveLoadFactor, correctiveTopByZone, correctiveWeightHint, diarySessions, e1rmTrend, handleAnnualApply, handleInjectToPlan, handleRestoreSnapshot, handleRollbackInject, handleSpecIcs, hasInjectPrev, headCoverage, lastWeakHeads, lrDirection, lrVerdicts, mmcAdvice, planHistory, profileWorkMax, readiness, redFlags, report, returnActive, returnCriteria, returnToPlan, top3ByZone, weakCauses, weakRu, GRANULAR_OPTS, MUSCLE_LABEL_RU, LR_PHASE_ASYM_NOTE,
  } = props;
  return (
    <div className="bb-lab-tabbody bb-lab-tab-weak">
      <div className="bb-lab-section-title" role="heading" aria-level={3}>Отстающие — зоны роста (1–2)</div>
      <div className="bb-lab-row bb-lab-mb6">
        {GRANULAR_OPTS.map((o: any) => (
          <button key={o.id} onClick={() => toggleWeak(o.id)} aria-pressed={state.weakManual.includes(o.id)} data-bb="weak-zone" data-active={state.weakManual.includes(o.id) ? '1' : '0'} className="bb-lab-pill">{o.label}</button>
        ))}
      </div>
      <div className="bb-lab-micro bb-lab-mb6">Авто-кандидаты: {report.weakCandidates.length ? report.weakCandidates.map((c: any) => `${MUSCLE_LABEL_RU[c.muscle] || c.muscle}${c.granular ? ` (${c.granular})` : ''} ${c.deltaPct == null ? 'выбрано вручную' : `${c.deltaPct}%`}`).join(' · ') : '— баланс (дневник/объём/замеры не выдали)'}</div>
      <div className="bb-lab-callout bb-lab-selected">
        Выбрано: {report.weakZonesGranular.join(', ') || '—'} → канонические: {report.weakMusclesCanonical.join(', ') || '—'} (×1.15 объём + бонус упражнения в ББ-авто)
      </div>
      {report.weakZonesGranular.length === 0 && lastWeakHeads.length > 0 && (
        <div className="bb-lab-block bb-lab-row bb-lab-mt6">
          <span className="bb-lab-line">Прошлый разбор: {lastWeakHeads.map(weakRu).join(', ')}</span>
          <button onClick={() => setState((s) => ({ ...s, weakManual: lastWeakHeads.slice(0, 2) }))} data-bb="restore-weak" className="bb-lab-btn bb-lab-btn--soft">↩ Вернуть в работу</button>
        </div>
      )}
      {report.weakZonesGranular.length > 0 && (
        <div className="bb-lab-grid bb-lab-grid--1 bb-lab-mt6">
          {report.weakZonesGranular.slice(0, 2).map((z: any) => {
            const c = weakCauses[z];
            if (!c) return null;
            const causeTone = c.cause === 'recovery' ? 'danger' : c.cause === 'volume' ? 'warn' : 'accent';
            const causeRuMap: Record<string, string> = { volume: 'объём', recovery: 'восстановление', technique: 'техника', strength: 'сила', mobility: 'подвижность', fatigue: 'усталость', activation: 'включение мышцы', genetics: 'особенности строения' };
            const causeRu = causeRuMap[String(c.cause)] || String(c.cause);
            return (
              <div key={z} className="bb-lab-card bb-lab-cause">
                <b data-tone={causeTone}>{weakRu(z)}: причина — {causeRu} ({Math.round(c.confidence * 100)}%)</b>
                <div className="bb-lab-line">{c.evidence.join(' · ') || '—'}</div>
                {(() => {
                  let t: { deltaPct: number; sessions: number } | null = null;
                  try { t = (e1rmTrend as any)[z] || (e1rmTrend as any)[canonicalMuscle(z)] || null; } catch { /* noop */ }
                  if (!t || !Number.isFinite(t.deltaPct)) {
                    if (diarySessions.length > 0) {
                      return <div className="bb-lab-line">Дневник e1RM: мало данных — нужны замеры 3+ нед назад для тренда</div>;
                    }
                    return null;
                  }
                  const arrow = t.deltaPct <= -5 ? '▼' : t.deltaPct <= 1 ? '►' : '▲';
                  const tone = t.deltaPct <= -5 ? 'danger' : t.deltaPct <= 1 ? 'warn' : 'ok';
                  return <div className="bb-lab-line" data-tone={tone}>Дневник e1RM (28д): {arrow} {t.deltaPct}% · {t.sessions} зам.</div>;
                })()}
                <div className="bb-lab-line">Чинить: {c.fix}</div>
                {top3ByZone[z] && top3ByZone[z].length > 0 && (
                  <div className="bb-lab-chips bb-lab-mt4">
                    {top3ByZone[z].map((r: any, i: any) => (
                      <span key={r.id} title={r.reason} className="bb-lab-tag" data-tone={i === 0 ? 'accent' : undefined}>#{i + 1} {r.name} · {r.reason}</span>
                    ))}
                  </div>
                )}
                {correctiveTopByZone[z] && correctiveTopByZone[z].length > 0 && (
                  <div className="bb-lab-corr" data-bb="corrective-card" data-zone={z}>
                    <b className="bb-lab-corr__head"><Icon name="syringe" size={16} /> Коррекция по скринингам (доза + техника)</b>
                    <span className="bb-lab-micro" data-bb="corrective-coverage"> · зона: {ruCount(correctiveTopByZone[z].length, ['вариант', 'варианта', 'вариантов'])}</span>
                    {(corrInPlanDropped[z] || 0) > 0 && (
                      <div className="bb-lab-micro bb-lab-mt2" data-bb="corrective-inplan-note">
                        ⓘ Скрыто {corrInPlanDropped[z]}: упражнение уже есть в плане — показаны альтернативы
                      </div>
                    )}
                    {/* Выбор упражнения: клик по строке — запись идёт первой в инъекцию/экспорт/блок/превью. */}
                    <div className="bb-lab-picker bb-lab-mt6" data-bb="corrective-picker">
                      {correctiveTopByZone[z].map((r: any, i: any) => {
                        const isChosen = (state.prefCorr || {})[z] === r.corr.id;
                        return (
                          <button
                            key={r.corr.id}
                            type="button"
                            data-bb="corrective-pick"
                            data-corr={r.corr.id}
                            data-active={isChosen ? '1' : '0'}
                            aria-pressed={isChosen}
                            aria-label={`Выбрать коррекцию: ${r.corr.title}`}
                            onClick={() => setState((s) => {
                              const cur = { ...(s.prefCorr || {}) };
                              if (cur[z] === r.corr.id) delete cur[z]; else cur[z] = r.corr.id;
                              return { ...s, prefCorr: cur };
                            })}
                            className="bb-lab-pick"
                          >
                            <span aria-hidden data-bb="corrective-star" className="bb-lab-pick__star"><Icon name="star" size={16} /></span>
                            <span className="bb-lab-pick__text">
                              {r.corr.title}
                              <span className="bb-lab-pick__sub">
                                {i === 0 ? 'идёт первой в план' : 'нажми — поставить первой'} · {r.why.join(' + ') || 'по зоне'}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="bb-lab-micro bb-lab-mt4" data-bb="corrective-pick-note">
                      {/* «Выбрано» = выбрано И доступно в текущей выдаче. После вставки выбранного
                          упражнения гейт K5 его прячет (оно уже в плане) — обещать «попадёт в
                          инъекцию» было бы враньём, поэтому такое состояние честно гасится. */}
                      {(() => {
                        const live = (correctiveTopByZone[z] || []).map((r: any) => r.corr.id);
                        const pref = (state.prefCorr || {})[z] || '';
                        if (pref && live.includes(pref)) {
                          return `Выбрано: ${weakRu(z)} · попадёт в инъекцию, экспорт и блок`;
                        }
                        if (pref && !live.includes(pref)) {
                          return `Выбор снят: упражнение уже в плане (или отсечено фильтром) — снова топ-1 по ранжиру`;
                        }
                        return 'Своё упражнение не выбрано — в план идёт топ-1 по ранжиру (нажми на звезду, чтобы поменять)';
                      })()}
                    </div>
                    {correctiveTopByZone[z].slice(0, 2).map((r: any) => {
                      // П2: те же флаги, что вставка (readiness-red/жёлтая боль) — «показано = вставится».
                      const dose = (() => { try { return correctiveDose(r.corr, (weakCauses as any)?.[z]?.cause ?? null, corrDoseFlags()); } catch { return null; } })();
                      // K7: вес/отдых — из тех же входов, что вставка (workMax профиля + loadFactor записи).
                      const hint = (() => { try { return correctiveWeightHint(r.corr.exerciseId, profileWorkMax, canonicalMuscle(z), { loadFactor: correctiveLoadFactor(r.corr.phase) }); } catch { return null; } })();
                      const phaseRu = r.corr.phase === 'strength' ? 'сила' : r.corr.phase === 'stability' ? 'стабильность' : 'техника';
                      return (
                        <div key={r.corr.id} className="bb-lab-corr-row" data-bb="corrective-row" data-corr={r.corr.id}>
                          <b className="bb-lab-ink">{r.corr.title}</b>
                          <span className="bb-lab-ink" data-bb="corrective-badge"> · {phaseRu}{r.corr.level !== 'any' ? ` · ${r.corr.level === 'intermediate' ? 'любитель+' : 'профи'}` : ''}</span>
                          <div>Доза: {dose ? `${dose.sets}×${dose.repsMin}–${dose.repsMax} RIR${dose.rir} ${dose.tempo}` : `${r.corr.protocol.sets}×${r.corr.protocol.repsMin}–${r.corr.protocol.repsMax}`}{hint ? ` · ${hint.kg != null ? `≈${hint.kg} кг` : hint.bodyweight ? 'без кг' : 'вес по факту'}` : ''} · отдых {r.corr.protocol.restSec}с · {r.why.join(' + ') || 'по зоне'}</div>
                          <div>Кью: {r.corr.cues.join(' · ')}</div>
                          <div>Дальше: {r.corr.progression} · Ре-тест: {r.corr.retest} ({r.corr.source})</div>
                          {/* K6: мёртвые поля оживлены — «чем заменить» (equipmentAlt) и регрессия (спад) */}
                          {r.corr.regression ? <div>Регрессия: {r.corr.regression}</div> : null}
                          {r.corr.equipmentAlt.length > 0 ? <div data-bb="corrective-alt">Если нет снаряда: {r.corr.equipmentAlt.map((id: any) => { try { const c = (EXERCISE_CATALOG as any[]).find((e) => String(e.id).toLowerCase() === String(id).toLowerCase()); return c ? String(c.name) : id; } catch { return id; } }).join(', ')}</div> : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <div className="bb-lab-callout">
        Подсказка: две зоны одной мышцы (средняя + задняя дельты) — можно, плечи + зона — конфликт.
      </div>
      {/* ROUND-10: блок коррекции (волна) — тот же источник, что карточка/вставка (без нового ранжира) */}
      {(() => {
        try {
          if (!corrBlockLines) return null;
          const block = corrBlockLines.block;
          return (
            <div className="bb-lab-corr bb-lab-mt6" data-bb="corr-block">
              <b className="bb-lab-corr__head"><Icon name="layers" size={16} /> Блок коррекции (волна 4–8 нед)</b>
              <div className="bb-lab-line" data-bb="corr-block-summary">{block.summary}</div>
              {block.weeks.map((wk: any) => (
                <div key={wk.week} className="bb-lab-micro" data-bb="corr-block-week">
                  Нед {wk.week} ({wk.focus}): {wk.items.map((i: any) => `${i.name} ${i.sets}×${i.repsMin}–${i.repsMax} RIR${i.rir}`).join('; ')}
                </div>
              ))}
            </div>
          );
        } catch { return null; }
      })()}
      <div className="bb-lab-block bb-lab-mt6" data-bb="lr-card">
        <b className="bb-lab-block-title">↔ Лево/право по дневнику (унилатеральные — своей стороне, штанга — поровну)</b>
        {lrVerdicts.length === 0 && <div className="bb-lab-line bb-lab-mt4">Пока пусто — нужны унилатеральные сеты в дневнике (гантели, по одной стороне).</div>}
        {lrVerdicts.slice(0, 4).map((v: any) => (
          <div key={v.group} className="bb-lab-line bb-lab-mt4" data-tone={v.verdict === 'norm' ? 'ok' : v.verdict === 'watch' ? 'warn' : 'danger'}>
            {MUSCLE_LABEL_RU[v.group] || v.group}: Л {v.left} · П {v.right}{v.asymPct != null ? ` · перекос ${v.asymPct}%` : ''} — {v.text}
          </div>
        ))}
        <div className="bb-lab-micro bb-lab-mt4" data-bb="lr-disclaimer">Перекос/LSI — ориентир приоритета, не прогноз травмы (BJSM 2025: LSI не различает безопасный возврат)</div>
        <div className="bb-lab-micro bb-lab-mt4" data-bb="lr-phase-note">{LR_PHASE_ASYM_NOTE}</div>
      </div>
      {report.weakZonesGranular.length > 0 && (
        <div className="bb-lab-block bb-lab-mt6">
          <b className="bb-lab-block-title" data-tone="accent">Покрытие головок планом:</b>
          {!bbPlan && <div className="bb-lab-line">Нет плана ББ — собери в ББ-авто, покрытие появится здесь.</div>}
          {bbPlan && headCoverage.length === 0 && <div className="bb-lab-line">—</div>}
          {headCoverage.map((hc: any) => (
            <div key={hc.head} className="bb-lab-headcov-row" data-tone={hc.covered ? 'ok' : 'warn'}>
              <Icon name={hc.covered ? 'checkCircle' : 'alertCircle'} size={14} /> {hc.head}{hc.covered ? ` — ${hc.by.join(', ')}` : ' — нет упражнения в плане (см. топ-3 выше)'}
            </div>
          ))}
        </div>
      )}
      {/* Движения, не нагрузка: скорость/LVP/сухожилия/возврат — в своих хабах, здесь только ссылки */}
      <div className="bb-lab-block bb-lab-mt6" data-bb="pro3-card">
        <b className="bb-lab-block-title"><Icon name="share" size={16} /> Смежные хабы (без дублей)</b>
        <div className="bb-lab-micro bb-lab-mt4">
          Скорость/VBT — <b>Анализ силы → VBT</b> · Сухожилия/возврат/боль — <b>Суставы и ортопедия</b> · Нагрузка/сон/готовность — <b>Интеллект</b> · Объём MEV/MRV — <b>Объём-хаб</b> · Видеоразбор траектории — <b>ТА/СМ-хаб</b>
        </div>
        {/* AUDIT: «готовность» больше не прячется — при отсутствии метрик это
            видно, иначе «зелёный» выглядел измеренным результатом. */}
        <div className="bb-lab-line bb-lab-mt4" data-tone={(readiness as any)?.level === 'red' ? 'danger' : (readiness as any)?.level === 'yellow' ? 'warn' : 'ok'} data-bb="readiness-line">
          {(readiness as any)?.noData ? <Icon name="alertTriangle" size={14} /> : null}Готовность: {((readiness as any)?.level === 'red' ? 'красный' : (readiness as any)?.level === 'yellow' ? 'жёлтый' : 'зелёный')}{(readiness as any)?.advice ? ` — ${(readiness as any).advice}` : ''}
        </div>
        {mmcAdvice && (
          <div className="bb-lab-line bb-lab-mt4" data-bb="mmc-line">
            <Icon name="target" size={14} /> {mmcAdvice.focus === 'internal' ? 'Внутренний' : 'Внешний'} фокус: {mmcAdvice.cue} — {mmcAdvice.text}
          </div>
        )}
        {lrDirection.length > 0 && (
          <div className="bb-lab-mt4" data-bb="lr-direction">
            {lrDirection.map((d: any) => (
              <div key={d.group} className="bb-lab-line bb-lab-mt2">{d.text}</div>
            ))}
          </div>
        )}
        <button onClick={handleSpecIcs} data-bb="export-ics" className="bb-lab-btn bb-lab-btn--block bb-lab-inline-btn"><Icon name="clock" size={16} /> Спец-блок (.ics)</button>
        <button onClick={handleAnnualApply} data-bb="annual-apply" className="bb-lab-btn bb-lab-btn--soft bb-lab-btn--block bb-lab-inline-btn"><Icon name="calendar" size={16} /> Спец-блок → в годовой план</button>
      </div>
      {report.weakZonesGranular.length > 0 && (
        <div className="bb-lab-block bb-lab-mt6" data-bb="stop-flags">
          <b className="bb-lab-block-title"><Icon name="shield" size={16} /> Стоп-флаги вставки (скрининг, не диагноз)</b>
          <div className="bb-lab-row bb-lab-mt6">
            {([
              ['acutePain', 'Острая боль', 'в суставе/мышце'],
              ['swelling', 'Отёк', 'сустав опух'],
              ['numbness', 'Онемение', 'покалывание'],
              ['jointClickPain', 'Щелчки с болью', 'щёлкает и болит'],
            ] as Array<['acutePain' | 'swelling' | 'numbness' | 'jointClickPain', string, string]>).map(([k, title, desc]) => (
              <button
                key={k}
                type="button"
                role="switch"
                aria-checked={state[k]}
                aria-pressed={state[k]}
                aria-label={title}
                data-bb="stop-flag"
                data-on={state[k] ? '1' : '0'}
                onClick={() => setState((s) => ({ ...s, [k]: !s[k] }))}
                className="bb-lab-pill bb-lab-pill--danger"
              >
                {title}
              </button>
            ))}
          </div>
          {(redFlags as any).active && (
            <div className="bb-lab-line bb-lab-mt6" data-bb="stop-note">
              {(redFlags as any).blocked ? <Icon name="shield" size={14} /> : <Icon name="alertTriangle" size={14} />} {(redFlags as any).text} — при сомнениях к врачу.
            </div>
          )}
          <div className="bb-lab-micro bb-lab-mt4">Полный суставной скрининг — <b>Суставы и ортопедия</b> (здесь только гейт вставки).</div>
        </div>
      )}
      {returnToPlan && (
        <div className="bb-lab-block bb-lab-block--warn bb-lab-mt6" data-bb="return-card">
          <b className="bb-lab-block-title"><Icon name="refresh" size={16} /> Возврат в работу после стоп-флагов (ступени — только ручные)</b>
          <div className="bb-lab-micro bb-lab-mt4">{returnToPlan.text}</div>
          <div className="bb-lab-row bb-lab-mt6">
            {([['', 'Авто · ступень 1'], ['1', '1 · техника'], ['2', '2 · ×0.5 RIR+3'], ['3', '3 · полный']] as Array<[BBState['returnStage'], string]>).map(([v, label]) => (
              <button
                key={v || 'auto'}
                type="button"
                aria-pressed={(state.returnStage || '') === v}
                aria-label={`Ступень возврата: ${label}`}
                data-bb="return-stage"
                data-active={(state.returnStage || '') === v ? '1' : '0'}
                onClick={() => setState((s) => ({ ...s, returnStage: v }))}
                className="bb-lab-pill bb-lab-pill--warn"
              >{label}</button>
            ))}
          </div>
          {returnActive && (
            <div className="bb-lab-micro bb-lab-mt6" data-bb="return-active">
              Активная: <b data-tone="warn">{returnActive.title}</b> · {returnActive.volume} · {returnActive.rir}
              {returnActive.action.volumeMult <= 0 ? ' — силовые коррекции не вставляются (только техника)' : ''}
            </div>
          )}
          <div className="bb-lab-micro bb-lab-mt4">
            Правило боли (ПММ): во время ≤5/10 и к утру — как до нагрузки. Боль вернулась — назад на ступень. Ступень уехает в ББ-авто кнопкой «→ В ББ-авто» и учитывается при вставке коррекций.
          </div>
          {returnCriteria && (
            <div className="bb-lab-subblock bb-lab-mt6" data-bb="return-criteria">
              <b className="bb-lab-block-title bb-lab-mb0"><Icon name="checkCircle" size={16} /> Критерии выхода (измеримые) — {returnCriteria.metCount} из {returnCriteria.total}</b>
              {/* вводы: 0–10 для боли, чипы для скованности/плиометрики */}
              <div className="bb-lab-row bb-lab-mt6">
                {([['retPainLoad', 'Боль при нагрузке 0–10'], ['retPainMorning', 'Боль утром 0–10']] as Array<['retPainLoad' | 'retPainMorning', string]>).map(([key, label]) => (
                  <label key={key} className="bb-lab-criterion-field">
                    {label}
                    <input
                      type="number" inputMode="numeric" min={0} max={10} step={1}
                      aria-label={label} data-bb="return-criterion-input" data-key={key}
                      value={state[key] ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const n = raw === '' ? null : Math.max(0, Math.min(10, Math.round(Number(raw) || 0)));
                        setState((s) => ({ ...s, [key]: n }));
                      }}
                      className="bb-lab-criterion-input"
                    />
                  </label>
                ))}
              </div>
              <div className="bb-lab-row bb-lab-mt6">
                {([['worse', 'Скованность хуже'], ['same', 'Так же'], ['better', 'Лучше']] as Array<['better' | 'same' | 'worse', string]>).map(([v, label]) => (
                  <button
                    key={`stiff-${v}`} type="button" data-bb="return-stiffness" data-value={v}
                    aria-pressed={state.retStiffness === v}
                    onClick={() => setState((s) => ({ ...s, retStiffness: s.retStiffness === v ? null : v }))}
                    className="bb-lab-pill bb-lab-pill--ok"
                  >{label}</button>
                ))}
                <button
                  type="button" data-bb="return-plyo"
                  aria-pressed={state.retPlyo === true}
                  onClick={() => setState((s) => ({ ...s, retPlyo: s.retPlyo === true ? null : true }))}
                  className="bb-lab-pill bb-lab-pill--ok"
                >{state.retPlyo === true ? <><Icon name="check" size={14} /> Плиометрика терпится</> : 'Плиометрика терпится'}</button>
              </div>
              <div className="bb-lab-mt6">
                {returnCriteria.criteria.map((c: any) => (
                  <div key={c.id} data-bb="return-criterion" data-state={c.state} className="bb-lab-crit" data-tone={c.state === 'not_met' ? 'danger' : c.state === 'met' ? 'ok' : 'dim'}>
                    {c.state === 'met' ? <Icon name="checkCircle" size={14} /> : c.state === 'not_met' ? <Icon name="alertCircle" size={14} /> : '—'} {c.label}: {c.state === 'no_data' ? 'нет данных' : c.rule}
                  </div>
                ))}
              </div>
              <div className="bb-lab-micro bb-lab-mt6" data-bb="return-criteria-verdict">{returnCriteria.text}</div>
              <div className="bb-lab-micro bb-lab-mt2" data-bb="return-criteria-note">ⓘ {returnCriteria.note}</div>
            </div>
          )}
        </div>
      )}
      {report.weakZonesGranular.length > 0 && (
        <div className="bb-lab-row bb-lab-mt6">
          <button onClick={handleInjectToPlan} data-bb="inject" className="bb-lab-btn bb-lab-btn--primary"><Icon name="syringe" size={16} /> Вставить коррекции в план</button>
          {hasInjectPrev && <button onClick={handleRollbackInject} data-bb="rollback" className="bb-lab-btn">↩ Откатить вставку</button>}
        </div>
      )}
      {planHistory.length > 0 && (
        <div className="bb-lab-block bb-lab-mt6">
          <b className="bb-lab-block-title" data-tone="accent"><Icon name="clock" size={16} /> Журнал плана ({planHistory.length}):</b>
          {planHistory.map((s: any, i: any) => (
            <div key={`${s.date}-${i}`} className="bb-lab-row bb-lab-mt4">
              <span className="bb-lab-line">{s.date} · {s.label || 'снимок'}</span>
              <button onClick={() => handleRestoreSnapshot(i)} data-bb="snapshot-restore" className="bb-lab-btn bb-lab-btn--sm">↩ Восстановить</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default BbWeakTab;
