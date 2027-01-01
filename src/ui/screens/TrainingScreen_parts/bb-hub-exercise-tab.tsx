/**
 * bb-hub-exercise-tab.tsx — таб «Разбор» (волна 3 плана хабов: декомпозиция).
 *
 * Перенос разметки 1:1 из `BBDiagnosticsHub.tsx`: каталог упражнений (план первыми),
 * техника/замены, стимул по упражнению, LVP-калибровка и рабочий коридор из
 * индивидуального e1RM (BB-D-33 хвост). Расчёты остаются в хабе.
 *
 * Контракт пропсов: презентационная секция, вычисленные величины — `any`
 * (их форму задают движки); жёстко типизированы только state/setState.
 */
import React from 'react';
import { Icon } from '../../kit/Icon';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { BbCheckCard, BbSheetSelect } from './bb-hub-controls';
import type { BBState } from './BBDiagnosticsHub';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';

/**
 * Честная подпись капа каталога: «Разбор» показывает первые N (шторка 80 / библиотека 40)
 * из всего списка. Раньше кап молчал — выглядело, будто упражнений всего 40–80.
 * Возвращает null, когда ничего не обрезано (подпись не нужна).
 */
export const catalogLimitNote = (shown: number, total: number, where: 'picker' | 'library'): string | null => {
  if (!Number.isFinite(shown) || !Number.isFinite(total) || total <= shown) return null;
  return where === 'picker'
    ? `Показаны первые ${shown} из ${total} — поиск ищет по всему каталогу: уточни запрос, чтобы дойти до остальных`
    : `Показаны ${shown} из ${total} — сузь поиск или фильтры, остальные в списке не показаны`;
};

export interface BbExerciseTabProps {
  state: BBState;
  setState: React.Dispatch<React.SetStateAction<BBState>>;
  weakRu: (z: string) => string;
  LVP_LIFTS: any;
  MUSCLE_LABEL_RU: any;
  asymMax: any;
  bbPlan: any;
  buildExerciseInstructions: any;
  calcExerciseEffect: any;
  clearLvp: any;
  exPicker: { options: Array<{ id: string; label: string; hint?: string }>; shown: number; total: number };
  exQuery: any;
  exerciseEffectScore: any;
  exerciseLibrary: { list: any[]; shown: number; total: number };
  flagRu: any;
  handleApplyExerciseCorrection: any;
  headsHitOf: any;
  libWeakHeads: any;
  lvpLift: any;
  lvpProfile: any;
  lvpSaved: any;
  lvpText: any;
  lvpWorkingRange: any;
  planAudit: any;
  profileRu: any;
  report: any;
  runLvp: any;
  selectWorstExercise: any;
  selectedCorrections: any;
  selectedDiagnosis: any;
  selectedExRaw: any;
  selectedProf: any;
  setExQuery: any;
  setLvpLift: any;
  setLvpText: any;
  simulateCorrection: any;
  weakListRu: any;
}

export const BbExerciseTab: React.FC<BbExerciseTabProps> = (props) => {
  const {
    state, setState, weakRu, LVP_LIFTS, MUSCLE_LABEL_RU, asymMax, bbPlan, buildExerciseInstructions, calcExerciseEffect, clearLvp, exPicker, exQuery, exerciseEffectScore, exerciseLibrary, flagRu, handleApplyExerciseCorrection, headsHitOf, libWeakHeads, lvpLift, lvpProfile, lvpSaved, lvpText, lvpWorkingRange, planAudit, profileRu, report, runLvp, selectWorstExercise, selectedCorrections, selectedDiagnosis, selectedExRaw, selectedProf, setExQuery, setLvpLift, setLvpText, simulateCorrection, weakListRu,
  } = props;
  const pickerNote = catalogLimitNote(exPicker.shown, exPicker.total, 'picker');
  const libraryNote = catalogLimitNote(exerciseLibrary.shown, exerciseLibrary.total, 'library');
  return (
    <div className="bb-lab-tabbody bb-lab-tab-exercise">
      <div className="bb-lab-section-title" role="heading" aria-level={3}>Разбор — упражнение + техника → стимул в плане (подробно)</div>
      {/* Лента аудита */}
      {planAudit ? (
        <div className="bb-lab-card bb-lab-audit">
          <div className="bb-lab-row bb-lab-mb4">
            <span className="bb-lab-tag" data-tone={planAudit.avgSfr != null && planAudit.avgSfr < 3.5 ? 'danger' : 'ok'}>SFR {planAudit.avgSfr ?? '—'}/5 {planAudit.avgSfr != null && planAudit.avgSfr < 3.5 ? 'низко' : 'порядок'}</span>
            <span className="bb-lab-tag" data-tone={planAudit.lengthenedRatio < 0.3 ? 'danger' : 'ok'}>растяж. {(planAudit.lengthenedRatio * 100).toFixed(0)}% {planAudit.lengthenedRatio < 0.3 ? 'мало' : 'порядок'}</span>
            <span className="bb-lab-tag" data-tone={planAudit.unilateralRatio < 0.08 ? 'warn' : 'ok'}>одност. {(planAudit.unilateralRatio * 100).toFixed(0)}% {planAudit.unilateralRatio < 0.08 ? '→ добавь' : 'порядок'}</span>
            <span className="bb-lab-tag" data-tone={planAudit.fatigueDensity > 1.35 ? 'danger' : undefined}>усталость {planAudit.fatigueDensity.toFixed(2)} {planAudit.fatigueDensity > 1.35 ? 'высоко' : ''}</span>
            <span className="bb-lab-tag">{planAudit.totalExercises} упр · {ruCount(planAudit.totalSets, RU_SETS)}</span>
          </div>
          {planAudit.flags.length > 0 && <div className="bb-lab-micro" data-tone="warn">Замечания: {planAudit.flags.map((f: any) => {
            const base = String(f).split(':')[0];
            const ru: Record<string, string> = { lowSFR: 'низкий стимул', midSFR: 'стимул средний', missingLengthened: 'мало растянутой', missingShortened: 'нет пиковой (сечка)', lowUnilateral: 'мало односторонних', highFatigue: 'усталость высокая', singleAngle: 'один угол' };
            const tail = String(f).includes(':') ? ` (${String(f).split(':').slice(1).map((m) => MUSCLE_LABEL_RU[m] || m).join(', ')})` : '';
            return `${ru[base] || f}${tail}`;
          }).join(' · ')}</div>}
          <div className="bb-lab-line bb-lab-mt2">План: {bbPlan ? `${bbPlan.weeks?.length || 0} нед` : '— нет плана (собери в ББ-авто)'} · слабые: {weakListRu(report.weakZonesGranular) || '—'} · перекос {asymMax != null ? `${asymMax.toFixed(1)}%` : '—'}</div>
        </div>
      ) : (
        <div className="bb-lab-callout bb-lab-audit-empty">Нет плана ББ — собери в ББ-авто, тогда аудит портфеля появится здесь.</div>
      )}

      {/* Секция 1: Аудит портфеля по мышцам */}
      {planAudit && (
        <div className="bb-lab-card bb-lab-ex-section">
          <div className="bb-lab-ex-section__head">1 · Аудит портфеля по мышцам (каждое упражнение — максимально)</div>
          <div className="bb-lab-ex-scroll">
            {Object.entries(planAudit.byMuscle as Record<string, any>).map(([m, bm]: [string, any]) => (
              <div key={m} className="bb-lab-ex-muscle" data-flag={bm.totalSets >= 6 && bm.angleCoverage.covered === 1 ? '1' : undefined}>
                <div className="bb-lab-row bb-lab-mb4">
                  <b className="bb-lab-ex-muscle__name">{MUSCLE_LABEL_RU[m] || m}</b>
                  <span className="bb-lab-tag bb-lab-tag--xs" data-tone={bm.avgSfr != null && bm.avgSfr < 3.5 ? 'danger' : 'ok'}>SFR {bm.avgSfr ?? '—'}</span>
                  <span className="bb-lab-micro">раст. {bm.lengthened}/{bm.totalSets} · сред. {bm.mid} · пик. {bm.shortened}</span>
                  <span className="bb-lab-micro" data-tone={bm.angleCoverage.missing.length ? 'warn' : 'ok'}>углы {bm.angleCoverage.covered}/{bm.angleCoverage.total} {bm.angleCoverage.missing.length ? `→ нет: ${bm.angleCoverage.missing.slice(0, 2).join(', ')}` : 'порядок'}</span>
                  <span className="bb-lab-micro" data-tone={bm.strictCoverage.missing.length ? 'warn' : undefined}>строгие {bm.strictCoverage.covered}/{bm.strictCoverage.total}</span>
                  <span className="bb-lab-micro" data-tone={bm.regionalCoverage.missing.length ? 'warn' : undefined}>подрег {bm.regionalCoverage.covered}/{bm.regionalCoverage.total}</span>
                  <span className="bb-lab-micro">{bm.totalSets} сет · уни {bm.unilateral} · устал {bm.fatigueDensity.toFixed(2)}</span>
                </div>
                <div className="bb-lab-row bb-lab-row--tight">
                  {bm.exercises.map((eff: any, i: any) => {
                    const sc = exerciseEffectScore(eff);
                    return (
                      <button key={i} type="button" title={`${eff.name}: SFR ${eff.sfr ?? '—'} · ${eff.profile ?? '—'} · ${eff.angleClass ?? '—'} · ${eff.strictGroup?.key ?? '—'} · ${eff.jointStress ?? '—'} · tempo ${eff.note || '—'}`} aria-label={`Разобрать ${eff.name}`} className={`bb-lab-chip-btn bb-lab-chip-btn--${sc >= 70 ? 'ok' : sc >= 50 ? 'warn' : 'low'}`} onClick={() => setState(s => ({ ...s, exerciseSelectedId: eff.id || eff.name, stimCheating: false, stimShortRom: false, stimSetupNote: '' }))}>
                        {eff.name} · СФР {eff.sfr ?? '—'} {eff.profile === 'lengthened' ? <Icon name="ruler" size={14} /> : eff.profile === 'short' ? <Icon name="zap" size={14} /> : '▪'} {eff.unilateral ? '↔' : ''} {eff.angleClass ? `·${eff.angleClass}` : ''} {eff.strictGroup ? `·${eff.strictGroup.key}` : ''} ·{sc}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Секция 2: Диагноз выбранного */}
      <div className="bb-lab-card bb-lab-ex-diag">
        <div className="bb-lab-row bb-lab-mb6">
          <div className="bb-lab-ex-title">2 · Диагноз упражнения (выбери из портфеля выше или из каталога)</div>
          <button type="button" onClick={selectWorstExercise} data-bb="worst" className="bb-lab-btn bb-lab-btn--warn"><Icon name="target" size={16} /> Худшее в плане</button>
        </div>
        <div className="bb-lab-grid bb-lab-grid--search bb-lab-mb6" data-bb="ex-search-row">
          <input
            value={exQuery}
            onChange={(e) => setExQuery(e.target.value)}
            placeholder="Поиск упражнения (план — первыми)"
            aria-label="Поиск упражнения"
            data-bb="ex-search"
            data-testid="bb-ex-search"
            className="bb-lab-input"
          />
          <button onClick={() => setExQuery('')} data-bb="ex-search-clear" aria-label="Очистить поиск" className="bb-lab-btn bb-lab-btn--icon"><Icon name="x" size={16} /></button>
        </div>
        <div className="bb-lab-grid bb-lab-grid--search bb-lab-mb6" data-bb="ex-picker">
          <BbSheetSelect label="Упражнение" value={state.exerciseSelectedId || ''} onChange={(v) => setState(s => ({ ...s, exerciseSelectedId: v || null, stimCheating: false, stimShortRom: false, stimSetupNote: '' }))} testId="bb-exercise" options={exPicker.options} />
          <button onClick={() => setState(s => ({ ...s, exerciseSelectedId: null, stimCheating: false, stimShortRom: false, stimSetupNote: '' }))} data-bb="ex-reset" className="bb-lab-btn bb-lab-reset-btn">Сброс</button>
        </div>
        {pickerNote && (
          <div data-bb="catalog-limit-picker" className="bb-lab-micro bb-lab-mb6">{pickerNote}</div>
        )}
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6" data-bb="exec-cards">
          <BbCheckCard active={state.stimCheating} title="Читинг / раскачка" desc="включаю рывок корпусом" onToggle={() => setState(s => ({ ...s, stimCheating: !s.stimCheating }))} accent="var(--warn)" />
          <BbCheckCard active={state.stimShortRom} title="Амплитуда укорочена" desc="не довожу до конца" onToggle={() => setState(s => ({ ...s, stimShortRom: !s.stimShortRom }))} accent="var(--warn)" />
        </div>
        {/* Текст, а не число: у BbNum `inputMode="decimal"`, и RU-клавиатура
            предлагала цифры/запятую там, где нужно описать отклонение. */}
        <div className="bb-lab-mb6">
          <label data-bb="text-field" className="bb-lab-field-label">
            <span className="bb-lab-field-label__text">Отклонение в технике (например: локти вперёд)</span>
            <input
              value={state.stimSetupNote}
              onChange={(e) => setState(s => ({ ...s, stimSetupNote: e.target.value }))}
              placeholder="Опиши отклонение"
              aria-label="Отклонение в технике"
              data-bb="text-input"
              className="bb-lab-input"
            />
          </label>
        </div>
        {selectedDiagnosis?.stimulus?.record && selectedDiagnosis.stimulus.record.cheating.length > 0 && (
          <div className="bb-lab-row bb-lab-mb6">
            <span className="bb-lab-micro">Проверь себя:</span>
            {selectedDiagnosis.stimulus.record.cheating.map((ch: any, i: any) => {
              const active = state.stimSetupNote.toLowerCase().includes(ch.deviation.toLowerCase().split(' ')[0]);
              return (
                <button
                  key={i}
                  title={`Если так делаешь — забирает: ${ch.steals}`}
                  onClick={() => setState((s) => {
                    const parts = s.stimSetupNote.split(',').map((p) => p.trim()).filter(Boolean);
                    const key = ch.deviation.toLowerCase().split(' ')[0];
                    const has = parts.some((p) => p.toLowerCase().includes(key));
                    const next = has ? parts.filter((p) => !p.toLowerCase().includes(key)) : [...parts, ch.deviation];
                    return { ...s, stimSetupNote: next.join(', ') };
                  })}
                  aria-pressed={active}
                  className="bb-lab-pill bb-lab-pill--warn"
                >
                  {active ? <Icon name="check" size={14} /> : null}{ch.deviation}
                </button>
              );
            })}
          </div>
        )}
        {!selectedDiagnosis ? (
          <div className="bb-lab-line">Выбери упражнение — появится разбор 12 признаков + проверка техники + оценка 0–100.</div>
        ) : (
          <div>
            <div className="bb-lab-row bb-lab-mb6">
              <span className="bb-lab-tag" data-tone={selectedDiagnosis.score >= 70 ? 'ok' : selectedDiagnosis.score >= 50 ? 'warn' : 'danger'}>Оценка {selectedDiagnosis.score}/100</span>
              <span className="bb-lab-micro">{selectedDiagnosis.effect.name} · {MUSCLE_LABEL_RU[selectedDiagnosis.effect.muscle || ''] || selectedDiagnosis.effect.muscle || '—'} · СФР {selectedDiagnosis.effect.sfr ?? '—'} · {profileRu(selectedDiagnosis.effect.profile)} · {selectedDiagnosis.effect.angleClass ?? '—'} · {selectedDiagnosis.effect.strictGroup?.key ?? '—'} · {selectedDiagnosis.effect.jointStress ?? '—'} · {selectedDiagnosis.effect.unilateral ? '↔ одностороннее' : 'двустороннее'}</span>
              {selectedProf && <span className="bb-lab-micro" data-tone="accent">Техника {selectedProf.label}: {selectedProf.cues[0]}</span>}
            </div>
            <div className="bb-lab-row bb-lab-mb6">
              {selectedDiagnosis.flags.map((f: any) => <span key={f} title={f} className="bb-lab-tag" data-tone="warn">{flagRu(f)}</span>)}
              {selectedDiagnosis.flags.length === 0 && <span className="bb-lab-tag" data-tone="ok">Порядок — выполнение чистое</span>}
            </div>
            <div className="bb-lab-note-line" data-tone={selectedDiagnosis.issues.length ? 'warn' : 'ok'}>{selectedDiagnosis.issues.join(' · ') || 'Замечаний нет — эталон для ББ'}</div>
            {selectedDiagnosis.profGaps.length > 0 && <div className="bb-lab-note-line bb-lab-mt4" data-tone="accent">Разрывы техники: {selectedDiagnosis.profGaps.map((g: any) => g.issue).join(' · ')}</div>}
            {selectedDiagnosis.stimulus && selectedDiagnosis.stimulus.score != null && (
              <div className="bb-lab-corr bb-lab-mt4">
                <b className="bb-lab-corr__head"><Icon name="target" size={16} /> Стимул в цель: {selectedDiagnosis.stimulus.score}/100</b>
                <span className="bb-lab-line"> — {selectedDiagnosis.stimulus.headsHit.join(', ') || '—'}</span>
                {selectedDiagnosis.stimulus.headsMissed.length > 0 && <span className="bb-lab-line" data-tone="warn"> · мимо: {selectedDiagnosis.stimulus.headsMissed.join(', ')}</span>}
                <div className="bb-lab-row bb-lab-mt4">
                  {Object.entries(selectedDiagnosis.stimulus.breakdown || {}).map(([k, v]: [string, any]) => (
                    <span key={k} className="bb-lab-tag bb-lab-tag--xs" data-tone={(v as number) >= 80 ? 'ok' : (v as number) >= 60 ? 'warn' : 'danger'}>{k} {String(v)}</span>
                  ))}
                </div>
              </div>
            )}
            {selectedProf && (selectedProf.setupChecklist || selectedProf.leakTo) && (
              <div className="bb-lab-note-line bb-lab-mt4">
                {selectedProf.setupChecklist && <div><b>Сетап:</b> {selectedProf.setupChecklist.join(' · ')}</div>}
                {selectedProf.leakTo && <div data-tone="danger">Утечка: {selectedProf.leakTo}</div>}
              </div>
            )}
            {selectedExRaw && (() => { try { const instr = buildExerciseInstructions({ exerciseId: selectedExRaw.id || undefined, exerciseName: selectedExRaw.name, muscle: selectedExRaw.muscle || undefined } as any); return <div className="bb-lab-note-line bb-lab-mt6"><b>Техника ({instr.source}) · паттерн {instr.pattern} · темп {instr.tempo} · {instr.order}</b><br />{instr.cues.slice(0, 3).join(' · ')}<br /><span data-tone="danger">Ошибки: {instr.mistakes.slice(0, 3).join(' · ')}</span></div>; } catch { return null; } })()}
          </div>
        )}
      </div>

      {/* Секция 3: PROF-коррекция выполнения (центральная) */}
      {selectedDiagnosis && selectedProf && (
        <div className="bb-lab-card bb-lab-ex-prof">
          <div className="bb-lab-ex-title">3 · Техника выполнения — как дать именно в мышцу ({selectedProf.label})</div>
          <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6">
            <div className="bb-lab-note-line"><b>Угол:</b> {selectedProf.angle || '—'}</div>
            <div className="bb-lab-note-line"><b>Локти:</b> {selectedProf.elbow || '—'}</div>
            <div className="bb-lab-note-line"><b>Лопатки:</b> {selectedProf.scapula || '—'}</div>
            <div className="bb-lab-note-line"><b>Темп:</b> {selectedProf.tempo} · <b>ROM:</b> {selectedProf.rom}</div>
          </div>
          <div className="bb-lab-row bb-lab-mb6">
            {selectedProf.cues.map((c: any, i: any) => <span key={i} className="bb-lab-tag" data-tone="accent">{i + 1}. {c}</span>)}
          </div>
          <div className="bb-lab-note-line bb-lab-mb6" data-tone="danger">Ошибки: {selectedProf.errors.join(' · ')}</div>
          <div className="bb-lab-note-line">Связь с мышцей: {selectedProf.mindMuscle} · время под нагрузкой ↑, пауза в растянутой работает лучше</div>
          <button onClick={() => handleApplyExerciseCorrection({ type: 'modifyExecution', execCues: selectedProf.cues, reason: `Техника: ${selectedProf.label}`, confidence: 0.85, deltaPreview: `Проработка: ${selectedProf.label}` } as any, selectedExRaw?.id || null)} data-bb="apply-exec" className="bb-lab-btn bb-lab-btn--primary bb-lab-btn--block bb-lab-inline-btn"><Icon name="play" size={16} /> Применить технику в план</button>
        </div>
      )}

      {/* Секция 4: Коррекция упражнением (замена/дополнение) */}
      {selectedDiagnosis && selectedCorrections.length > 0 && (
        <div className="bb-lab-mb6">
          <div className="bb-lab-ex-title">4 · Коррекция упражнением → эффект (топ-3)</div>
          {selectedCorrections.slice(0, 3).map((a: any, i: any) => {
            const delta = (() => { try { return simulateCorrection(bbPlan, a as any, selectedExRaw?.id || null); } catch { return null; } })();
            return (
              <div key={i} className="bb-lab-card bb-lab-ex-corr" data-first={i === 0 ? '1' : '0'}>
                <div className="bb-lab-row bb-lab-mb4">
                  <span className="bb-lab-rank" data-first={i === 0 ? '1' : '0'}>#{i + 1} {a.type}</span>
                  <span className="bb-lab-line bb-lab-strong">{a.targetName || a.tempo || a.execCues?.[0] || a.type}</span>
                  <span className="bb-lab-tag bb-lab-tag--xs bb-lab-ml-auto" data-tone="accent">увер. {(a.confidence * 100).toFixed(0)}%</span>
                </div>
                <div className="bb-lab-micro bb-lab-mb4">{a.reason}</div>
                <div className="bb-lab-micro bb-lab-mb6" data-tone="accent">{a.deltaPreview} {delta?.summary ? `· Δ ${delta.summary}` : ''} {delta?.issuesResolved?.length ? `→ исправит: ${delta.issuesResolved.join(', ')}` : ''}</div>
                <button type="button" onClick={() => handleApplyExerciseCorrection(a as any, selectedExRaw?.id || null)} data-bb="apply-correction" className={i === 0 ? 'bb-lab-btn bb-lab-btn--primary bb-lab-btn--block' : 'bb-lab-btn bb-lab-btn--block'}>▶ Применить в ББ-авто</button>
              </div>
            );
          })}
          {selectedCorrections.length > 3 && (
            <details className="bb-lab-details">
              <summary className="bb-lab-details__summary">Ещё {ruCount(selectedCorrections.length - 3, ['коррекция', 'коррекции', 'коррекций'])}</summary>
              <div className="bb-lab-mt6">
                {selectedCorrections.slice(3).map((a: any, i: any) => (
                  <div key={i} className="bb-lab-note-line bb-lab-mb4">
                    <div className="bb-lab-strong">{a.type} {a.targetName || a.tempo || ''}</div>
                    <div>{a.reason}</div>
                    <button type="button" onClick={() => handleApplyExerciseCorrection(a as any, selectedExRaw?.id || null)} data-bb="apply-correction-more" className="bb-lab-btn bb-lab-btn--sm bb-lab-inline-btn">Применить</button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {/* Секция 5: Библиотека */}
      <div className="bb-lab-card bb-lab-ex-lib">
        <div className="bb-lab-ex-title">5 · Библиотека упражнений (подробно по каждому)</div>
        <div className="bb-lab-micro bb-lab-mb6">Детали объёма — <b>Объём-хаб → Объём</b> · качество плана — <b>→ Качество</b> · нагрузка — <b>Интеллект</b> (без дублей, здесь только выбор).</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6" data-bb="lib-filters">
          <BbSheetSelect label="Стимул от " value={String(state.exerciseFilterSfr)} onChange={(v) => setState(s => ({ ...s, exerciseFilterSfr: parseInt(v) }))} options={[{ id: '0', label: 'Любой' }, { id: '4', label: '4 и выше' }, { id: '5', label: 'Только 5' }]} />
          <BbSheetSelect label="Профиль" value={state.exerciseFilterProfile} onChange={(v) => setState(s => ({ ...s, exerciseFilterProfile: v }))} options={[{ id: 'all', label: 'Все' }, { id: 'lengthened', label: 'Растянутая' }, { id: 'mid', label: 'Средняя' }, { id: 'short', label: 'Пиковая' }]} />
        </div>
        <div className="bb-lab-mb6"><BbCheckCard active={state.exerciseFilterUnilateral} title="Только односторонние" desc="гантели, по одной стороне" onToggle={() => setState(s => ({ ...s, exerciseFilterUnilateral: !s.exerciseFilterUnilateral }))} /></div>
        {libraryNote && (
          <div data-bb="catalog-limit-library" className="bb-lab-micro bb-lab-mb6">{libraryNote}</div>
        )}
        <div className="bb-lab-lib-scroll">
          {exerciseLibrary.list.map((c: any) => {
            const eff = (() => { try { return calcExerciseEffect(c as any, {}); } catch { return null; } })();
            const sc = eff ? exerciseEffectScore(eff) : 50;
            const heads = (() => { try { return headsHitOf({ id: c.id, name: c.name }); } catch { return []; } })();
            const hitsWeak = heads.some((h: any) => libWeakHeads.includes(h));
            return (
              <button key={c.id} type="button" title={`${c.name}: SFR ${eff?.sfr ?? '—'} · ${eff?.profile ?? '—'} · ${eff?.angleClass ?? '—'} · ${eff?.strictGroup?.key ?? '—'} · ${eff?.jointStress ?? '—'} · бьёт: ${heads.join(', ') || '—'}`} aria-label={`Разобрать ${c.name}`} className={`bb-lab-chip-btn${hitsWeak ? ' is-target' : ''} bb-lab-chip-btn--${sc >= 70 ? 'ok' : sc >= 50 ? 'warn' : 'low'}`} onClick={() => setState(s => ({ ...s, exerciseSelectedId: c.id, stimCheating: false, stimShortRom: false, stimSetupNote: '' }))}>
                {hitsWeak ? <Icon name="target" size={14} /> : null}{c.name} · СФР {eff?.sfr ?? '—'} {eff?.profile === 'lengthened' ? <Icon name="ruler" size={14} /> : eff?.profile === 'short' ? <Icon name="zap" size={14} /> : '▪'} {eff?.unilateral ? '↔' : ''} ·{sc}
              </button>
            );
          })}
        </div>
      </div>

      {/* Секция 6: LVP-калибровка (Э6 PRO-5 — движок был без UI) */}
      <details data-bb="lvp-card" className="bb-lab-card bb-lab-lvp-card">
        <summary className="bb-lab-details__summary"><Icon name="zap" size={16} /> 6 · LVP-калибровка (индивидуальный профиль нагрузка–скорость)</summary>
        <div className="bb-lab-micro bb-lab-mt6">
          3+ точки «вес скорость лучшего повтора», по одной в строке: «80 0.62» (кг, м/с). Профиль даёт индивидуальный e1RM при MVT движения (канон VBT).
          В мост/план не идёт — ориентир; в отчёт уходит рабочий коридор. Сохранено профилей: {lvpSaved}.
        </div>
        <div className="bb-lab-grid bb-lab-grid--1 bb-lab-mt6">
          <BbSheetSelect label="Движение" value={lvpLift} onChange={setLvpLift} testId="bb-lvp-lift" options={LVP_LIFTS} />
          <textarea value={lvpText} onChange={(e) => setLvpText(e.target.value)} placeholder={'80 0.62\n100 0.5\n120 0.4'} aria-label="Точки вес скорость" data-bb="lvp-text" data-testid="bb-lvp-text" className="bb-lab-textarea" />
        </div>
        <div className="bb-lab-row bb-lab-mt6">
          <button onClick={runLvp} data-bb="lvp-run" className="bb-lab-btn bb-lab-btn--soft"><Icon name="chart" size={16} /> Калибровать</button>
          {lvpSaved > 0 && <button onClick={clearLvp} data-bb="lvp-clear" className="bb-lab-btn">Очистить профили</button>}
        </div>
        {lvpProfile && (
          <div data-bb="lvp-result" className="bb-lab-micro bb-lab-mt6" data-tone={lvpProfile.valid ? 'ok' : 'warn'}>
            {lvpProfile.text}
          </div>
        )}
        {/* BB-D-33: рабочий коридор виден в хабе и уезжает в отчёт одним и тем же текстом. */}
        {lvpWorkingRange && (
          <div data-bb="working-range" className="bb-lab-micro bb-lab-mt4">
            <Icon name="dumbbell" size={14} /> Рабочий вес (ориентир): {lvpWorkingRange}
          </div>
        )}
      </details>
    </div>
  );
};

export default BbExerciseTab;
