/**
 * CalcScenariosCard.tsx — «🗂 Сценарии расчёта» в главном калькуляторе поддержки.
 *
 * Закрывает пробел аудита (история сценариев + A/B «что изменилось»): сохраняет
 * снимок текущей анкеты/анализов/фазы, даёт загрузить его обратно и сравнить
 * с текущим расчётом — состав плана, дозы, риск и изменённые входы. Снимок
 * хранится в `he_support_scenarios_v1` (до 5 штук), логика — в
 * `src/engines/support-plan/scenarios.ts`.
 *
 * Волна D (H6-остаток): экспорт Δ «Врачу»/PDF, сохранение сценария в избранное
 * (`he_saved_calc_results` со ссылкой scenarioId и полным снимком), RU/EN.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CalculatorState } from '../../../engines/support-plan';
import {
  compareSupportScenarios,
  deleteSupportScenario,
  effectiveScenarioWeek,
  MAX_SUPPORT_SCENARIOS,
  readSupportScenarios,
  renameSupportScenario,
  saveSupportScenario,
  summarizeSupportState,
  warmSupportSummary,
  type SupportScenario,
  type SupportScenarioDiff,
} from '../../../engines/support-plan/scenarios';
import {
  buildScenarioDiffCopyText,
  buildScenarioDiffDoctorText,
  buildScenarioDiffPrintHtml,
  scenarioPhaseLabel,
  scenarioRiskStatusLabel,
  scenarioSexLabel,
  type ScenarioDiffReportInput,
} from '../../../engines/support-plan/scenario-report';
import { listScenarioFavoriteIds, saveScenarioToFavorites } from '../../../engines/support-plan/scenario-favorites';
import { normalizeCalculatorState } from './Calc.types';
import { useCalcT } from '../support-calc-i18n';
import { openPrintWindow } from './download-export';

export interface CalcScenariosCardProps {
  state: CalculatorState;
  courseWeek?: number;
  onLoadState: (state: CalculatorState) => void;
}

function formatWhen(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

const BTN_BASE: React.CSSProperties = {
  padding: '8px 10px',
  borderRadius: 10,
  minHeight: 44,
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  textAlign: 'center',
};

function formatItem(item: { name: string; dose: string }): string {
  return item.dose ? `${item.name} (${item.dose})` : item.name;
}

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      /* нет clipboard/execCommand — остаётся flash, без падения */
    }
    document.body.removeChild(ta);
  }
}

export const CalcScenariosCard: React.FC<CalcScenariosCardProps> = ({ state, courseWeek, onLoadState }) => {
  const { t, tf, locale } = useCalcT();
  const [scenarios, setScenarios] = useState<SupportScenario[]>(() => readSupportScenarios());
  const [flash, setFlash] = useState('');
  const [compareId, setCompareId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<'current' | 'pair'>('current');
  const [pairIds, setPairIds] = useState<string[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [copyFlash, setCopyFlash] = useState(false);
  const [doctorFlash, setDoctorFlash] = useState(false);
  const [pdfFlash, setPdfFlash] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => listScenarioFavoriteIds());
  const [diffState, setDiffState] = useState<{
    baseName: string;
    nextName: string;
    diff?: SupportScenarioDiff;
    error?: string;
  } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFlash = useCallback((msg: string) => {
    setFlash(msg);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(''), 4000);
  }, []);

  // H12: прогрев кэша Δ в простое (текущий расчёт + сохранённые сценарии).
  // Первый холодный summarizeSupportState ~25–200 мс; после прогрева клик «Δ Сравнить»
  // мгновенный. Ошибки прогрева молчаливы — боевой расчёт покажет их как раньше.
  useEffect(() => {
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      warmSupportSummary(state, courseWeek);
      for (const sc of scenarios.slice(0, MAX_SUPPORT_SCENARIOS)) {
        if (cancelled) return;
        try {
          const st = normalizeCalculatorState(sc.state);
          const week = sc.courseWeek ?? effectiveScenarioWeek(st);
          warmSupportSummary(st, week);
        } catch {
          /* битый снимок не должен ломать прогрев */
        }
      }
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;
    const win =
      typeof window !== 'undefined'
        ? (window as typeof window & { requestIdleCallback?: Function; cancelIdleCallback?: Function })
        : null;
    if (win && typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(run, { timeout: 1500 }) as number;
    } else {
      timer = setTimeout(run, 350);
    }
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (idleId !== null && win && typeof win.cancelIdleCallback === 'function') win.cancelIdleCallback(idleId);
    };
  }, [state, courseWeek, scenarios]);

  const phaseT = (phase: string) => t(scenarioPhaseLabel(phase));
  const sexT = (sex?: string) => t(scenarioSexLabel(sex));
  const riskStatusT = (status?: string) => t(scenarioRiskStatusLabel(status));

  const handleSave = useCallback(() => {
    const now = Date.now();
    const phase = phaseT(String(state.pharma?.phase || 'course'));
    const name = `${phase} · ${formatWhen(now)}`;
    const result = saveSupportScenario({ state, courseWeek, name, now });
    setScenarios(result.scenarios);
    if (result.ok) {
      showFlash(tf('Сохранено: «{name}»', { name: result.scenario.name }));
    } else if (result.reason === 'limit') {
      showFlash(tf('Лимит {n} сценариев — удалите один, чтобы сохранить новый', { n: MAX_SUPPORT_SCENARIOS }));
    } else {
      showFlash(t('Не удалось сохранить сценарий: хранилище недоступно'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, courseWeek, showFlash, t, tf]);

  const handleDelete = useCallback(
    (scenario: SupportScenario) => {
      const next = deleteSupportScenario(scenario.id);
      setScenarios(next);
      if (compareId === scenario.id) {
        setCompareId(null);
        setDiffState(null);
      }
      if (pairIds.includes(scenario.id)) {
        setPairIds(pairIds.filter((id) => id !== scenario.id));
        setDiffState(null);
      }
      if (renamingId === scenario.id) {
        setRenamingId(null);
        setRenameValue('');
      }
      showFlash(tf('Удалено: «{name}»', { name: scenario.name }));
    },
    [compareId, pairIds, renamingId, showFlash, tf],
  );

  const handleLoad = useCallback(
    (scenario: SupportScenario) => {
      try {
        const loaded = normalizeCalculatorState(scenario.state);
        onLoadState(loaded);
        showFlash(tf('Загружен сценарий «{name}»', { name: scenario.name }));
      } catch {
        showFlash(t('Не удалось загрузить сценарий: повреждённые данные'));
      }
    },
    [onLoadState, showFlash, t, tf],
  );

  const handleStartRename = useCallback((scenario: SupportScenario) => {
    setRenamingId(scenario.id);
    setRenameValue(scenario.name);
  }, []);

  const handleCancelRename = useCallback(() => {
    setRenamingId(null);
    setRenameValue('');
  }, []);

  const handleSaveRename = useCallback(() => {
    if (!renamingId) return;
    const next = renameSupportScenario(renamingId, renameValue);
    setScenarios(next);
    setRenamingId(null);
    setRenameValue('');
    showFlash(t('Имя сценария обновлено'));
  }, [renamingId, renameValue, showFlash, t]);

  const handleSaveFavorite = useCallback(
    (scenario: SupportScenario) => {
      const res = saveScenarioToFavorites(scenario.id);
      if (res.ok) {
        setFavoriteIds(listScenarioFavoriteIds());
        showFlash(t('Сценарий сохранён в избранное'));
      } else if (res.reason === 'not_found') {
        showFlash(t('Не удалось сохранить в избранное: сценарий не найден'));
      } else if (res.reason === 'calc') {
        showFlash(t('Не удалось пересчитать сценарий для избранного'));
      } else {
        showFlash(t('Не удалось сохранить в избранное: хранилище недоступно'));
      }
    },
    [showFlash, t],
  );

  const handleTogglePairMode = useCallback(() => {
    if (scenarios.length < 2) {
      showFlash(t('Сохраните два сценария, чтобы сравнить их между собой'));
      return;
    }
    setCompareMode(compareMode === 'pair' ? 'current' : 'pair');
    setPairIds([]);
    setCompareId(null);
    setDiffState(null);
    setCopyFlash(false);
    setDoctorFlash(false);
    setPdfFlash(false);
  }, [compareMode, scenarios.length, showFlash, t]);

  const handleCompare = useCallback(
    (scenario: SupportScenario) => {
      if (compareId === scenario.id) {
        setCompareId(null);
        setDiffState(null);
        return;
      }
      setCompareId(scenario.id);
      setCopyFlash(false);
      setDoctorFlash(false);
      setPdfFlash(false);
      try {
        const savedState = normalizeCalculatorState(scenario.state);
        const savedWeek = scenario.courseWeek ?? effectiveScenarioWeek(savedState);
        const savedSummary = summarizeSupportState(savedState, savedWeek);
        const currentSummary = summarizeSupportState(state, courseWeek);
        setDiffState({
          baseName: scenario.name,
          nextName: t('текущий расчёт'),
          diff: compareSupportScenarios(savedSummary, currentSummary),
        });
      } catch (e: any) {
        setDiffState({
          baseName: scenario.name,
          nextName: t('текущий расчёт'),
          error: e?.message
            ? tf('Не удалось пересчитать сценарий: {msg}', { msg: e.message })
            : t('Не удалось пересчитать сценарий'),
        });
      }
    },
    [compareId, state, courseWeek, t, tf],
  );

  const handlePairSelect = useCallback(
    (scenario: SupportScenario) => {
      if (pairIds.includes(scenario.id)) {
        setPairIds(pairIds.filter((id) => id !== scenario.id));
        setDiffState(null);
        setCopyFlash(false);
        setDoctorFlash(false);
        setPdfFlash(false);
        return;
      }
      const nextPair = pairIds.length >= 2 ? [pairIds[1], scenario.id] : [...pairIds, scenario.id];
      setPairIds(nextPair);
      setCompareId(null);
      setCopyFlash(false);
      setDoctorFlash(false);
      setPdfFlash(false);
      if (nextPair.length < 2) {
        setDiffState(null);
        return;
      }
      const base = scenarios.find((s) => s.id === nextPair[0]);
      const target = scenarios.find((s) => s.id === nextPair[1]);
      if (!base || !target) {
        setDiffState({ baseName: '', nextName: '', error: t('Сценарий не найден') });
        return;
      }
      try {
        const summarize = (sc: SupportScenario) => {
          const st = normalizeCalculatorState(sc.state);
          const wk = sc.courseWeek ?? effectiveScenarioWeek(st);
          return summarizeSupportState(st, wk);
        };
        setDiffState({
          baseName: base.name,
          nextName: target.name,
          diff: compareSupportScenarios(summarize(base), summarize(target)),
        });
      } catch (e: any) {
        setDiffState({
          baseName: base.name,
          nextName: target.name,
          error: e?.message
            ? tf('Не удалось пересчитать сценарий: {msg}', { msg: e.message })
            : t('Не удалось пересчитать сценарий'),
        });
      }
    },
    [pairIds, scenarios, t, tf],
  );

  const reportInput = useCallback((): ScenarioDiffReportInput | null => {
    if (!diffState) return null;
    return {
      baseName: diffState.baseName,
      nextName: diffState.nextName,
      diff: diffState.diff,
      error: diffState.error,
      generatedAt: new Date(),
    };
  }, [diffState]);

  const handleCopyDiff = useCallback(async () => {
    if (!diffState) return;
    const text = buildScenarioDiffCopyText({
      baseName: diffState.baseName,
      nextName: diffState.nextName,
      diff: diffState.diff,
      error: diffState.error,
    });
    await copyTextToClipboard(text);
    setCopyFlash(true);
    setTimeout(() => setCopyFlash(false), 1800);
  }, [diffState]);

  const handleCopyDoctor = useCallback(async () => {
    const input = reportInput();
    if (!input) return;
    await copyTextToClipboard(buildScenarioDiffDoctorText(input));
    setDoctorFlash(true);
    setTimeout(() => setDoctorFlash(false), 1800);
  }, [reportInput]);

  const handlePrintPdf = useCallback(() => {
    const input = reportInput();
    if (!input) return;
    const ok = openPrintWindow(buildScenarioDiffPrintHtml(input));
    if (!ok) {
      showFlash(t('Не удалось открыть окно печати — разрешите всплывающие окна'));
      return;
    }
    setPdfFlash(true);
    setTimeout(() => setPdfFlash(false), 1800);
  }, [reportInput, showFlash, t]);

  const renderDiff = () => {
    if (!diffState) return null;
    const { baseName, nextName, diff, error } = diffState;
    const inputChanges: string[] = [];
    if (diff) {
      if (diff.phaseChanged)
        inputChanges.push(tf('Фаза: {from} → {to}', { from: phaseT(diff.phaseFrom), to: phaseT(diff.phaseTo) }));
      if (diff.courseWeekChanged)
        inputChanges.push(tf('Неделя курса: {from} → {to}', { from: diff.courseWeekFrom, to: diff.courseWeekTo }));
      if (diff.weightChanged)
        inputChanges.push(tf('Вес: {from} → {to} кг', { from: diff.weightFrom ?? '—', to: diff.weightTo ?? '—' }));
      if (diff.ageChanged)
        inputChanges.push(tf('Возраст: {from} → {to}', { from: diff.ageFrom ?? '—', to: diff.ageTo ?? '—' }));
      if (diff.sexChanged)
        inputChanges.push(tf('Пол: {from} → {to}', { from: sexT(diff.sexFrom), to: sexT(diff.sexTo) }));
      if (diff.labDateChanged)
        inputChanges.push(
          tf('Дата анализов: {from} → {to}', { from: diff.labDateFrom || 'нет', to: diff.labDateTo || 'нет' }),
        );
    }
    return (
      <div
        data-scenario-diff
        role="region"
        aria-label={tf('Что изменилось: {from} → {to}', { from: baseName, to: nextName })}
        style={{
          marginTop: 8,
          padding: '8px 10px',
          borderRadius: 10,
          background: 'rgba(0,0,0,0.18)',
          border: '1px solid rgba(96,165,250,0.28)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 8,
            marginBottom: 4,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, color: '#93c5fd', lineHeight: 1.35 }}>
            Δ «{baseName}» → «{nextName}»
          </div>
          <button
            type="button"
            onClick={() => {
              setCompareId(null);
              setPairIds([]);
              setDiffState(null);
            }}
            aria-label={t('Скрыть сравнение')}
            style={{
              ...BTN_BASE,
              minWidth: 44,
              minHeight: 44,
              padding: '4px 10px',
              background: 'transparent',
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              color: 'rgba(255,255,255,0.78)',
              fontSize: 11,
            }}
          >
            ✕
          </button>
        </div>
        {error ? (
          <div style={{ fontSize: 10, color: '#fca5a5', lineHeight: 1.45 }}>{error}</div>
        ) : diff ? (
          <>
            {diff.identical ? (
              <div style={{ fontSize: 10, color: '#4ade80', lineHeight: 1.45, marginBottom: 4 }}>
                {t('Изменений нет — расчёты совпадают.')}
              </div>
            ) : null}
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.86)', lineHeight: 1.5 }}>
              {tf('Риск до поддержки: {a}% → {b}% ({d} п.п.)', {
                a: diff.baseRiskBefore,
                b: diff.nextRiskBefore,
                d: signed(diff.riskBeforeDelta),
              })}
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.86)', lineHeight: 1.5 }}>
              {tf('Риск после поддержки: {a}% → {b}% ({d} п.п.)', {
                a: diff.baseRiskAfter,
                b: diff.nextRiskAfter,
                d: signed(diff.riskAfterDelta),
              })}
            </div>
            {diff.riskStatusFrom !== diff.riskStatusTo || (diff.riskStatusTo && diff.riskStatusTo !== 'ok') ? (
              <div style={{ fontSize: 10, color: '#fbbf24', lineHeight: 1.45, marginTop: 2 }}>
                {tf(
                  '⚠ Статус риска: было «{from}» → стало «{to}». Неполный/не рассчитанный риск нельзя читать как точный процент.',
                  {
                    from: riskStatusT(diff.riskStatusFrom) || 'нет',
                    to: riskStatusT(diff.riskStatusTo) || 'нет',
                  },
                )}
              </div>
            ) : null}
            {inputChanges.length > 0 ? (
              <div style={{ marginTop: 5 }}>
                <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.68)', marginBottom: 2 }}>
                  {t('ВХОДНЫЕ ДАННЫЕ')}
                </div>
                {inputChanges.map((line) => (
                  <div key={line} style={{ fontSize: 10, color: 'rgba(255,255,255,0.82)', lineHeight: 1.45 }}>
                    • {line}
                  </div>
                ))}
              </div>
            ) : null}
            <div style={{ marginTop: 5 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.68)', marginBottom: 2 }}>
                {t('ПЛАН')}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.82)', lineHeight: 1.45 }}>
                {tf('Позиций в плане: было {a} → стало {b}', {
                  a: diff.baseCount,
                  b: diff.nextCount,
                })}
              </div>
              {diff.added.length > 0 ? (
                <div style={{ fontSize: 10, color: '#4ade80', lineHeight: 1.45 }}>
                  {tf('Добавлено ({n}): {list}', { n: diff.added.length, list: diff.added.map(formatItem).join('; ') })}
                </div>
              ) : null}
              {diff.removed.length > 0 ? (
                <div style={{ fontSize: 10, color: '#fca5a5', lineHeight: 1.45 }}>
                  {tf('Убрано ({n}): {list}', {
                    n: diff.removed.length,
                    list: diff.removed.map(formatItem).join('; '),
                  })}
                </div>
              ) : null}
              {diff.doseChanges.length > 0 ? (
                <div style={{ fontSize: 10, color: '#fbbf24', lineHeight: 1.45 }}>
                  {tf('Дозы: {list}', {
                    list: diff.doseChanges.map((c) => `${c.name} ${c.from || '—'} → ${c.to || '—'}`).join('; '),
                  })}
                </div>
              ) : null}
              {diff.added.length === 0 && diff.removed.length === 0 && diff.doseChanges.length === 0 ? (
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.82)', lineHeight: 1.45 }}>
                  {t('Состав и дозы плана не изменились.')}
                </div>
              ) : null}
            </div>
            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.62)', lineHeight: 1.4, marginTop: 5 }}>
              {t(
                'Сравнение пересчитывает снимки анкеты одним движком. Это не медицинская рекомендация — решение по препаратам принимает врач.',
              )}
            </div>
            <button
              type="button"
              data-scenario-action="copy-diff"
              onClick={handleCopyDiff}
              style={{
                ...BTN_BASE,
                width: '100%',
                marginTop: 6,
                background: 'rgba(96,165,250,0.10)',
                border: '1px solid rgba(96,165,250,0.3)',
                color: '#93c5fd',
              }}
            >
              {copyFlash ? t('✓ Скопировано') : t('📋 Копировать Δ')}
            </button>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button
                type="button"
                data-scenario-action="doctor-diff"
                onClick={handleCopyDoctor}
                style={{
                  ...BTN_BASE,
                  flex: '1 1 0',
                  minWidth: 0,
                  padding: '8px 4px',
                  background: 'rgba(168,85,247,0.10)',
                  border: '1px solid rgba(168,85,247,0.3)',
                  color: '#c4b5fd',
                }}
              >
                {doctorFlash ? t('✓ Врачу') : t('📄 Врачу')}
              </button>
              <button
                type="button"
                data-scenario-action="pdf-diff"
                onClick={handlePrintPdf}
                style={{
                  ...BTN_BASE,
                  flex: '1 1 0',
                  minWidth: 0,
                  padding: '8px 4px',
                  background: 'rgba(245,158,11,0.10)',
                  border: '1px solid rgba(245,158,11,0.3)',
                  color: '#fbbf24',
                }}
              >
                {pdfFlash ? t('✓ PDF') : t('🖨 PDF')}
              </button>
            </div>
          </>
        ) : null}
      </div>
    );
  };

  // locale в зависимостях не нужен для рендера, но помогает линтеру видеть использование
  void locale;

  return (
    <div
      data-calc="scenarios"
      style={{
        marginBottom: 10,
        borderRadius: 14,
        background: 'rgba(96,165,250,0.07)',
        border: '1.5px solid rgba(96,165,250,0.18)',
        padding: '10px 12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd', letterSpacing: '-0.2px' }}>
          {t('🗂 Сценарии расчёта')}
        </span>
        <span
          data-scenario-count
          style={{
            fontSize: 9,
            fontWeight: 700,
            color: 'rgba(147,197,253,0.9)',
            padding: '1px 5px',
            borderRadius: 4,
            background: 'rgba(96,165,250,0.12)',
          }}
        >
          {scenarios.length} / {MAX_SUPPORT_SCENARIOS}
        </span>
      </div>
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)', lineHeight: 1.45, marginBottom: 8 }}>
        {t(
          'Сохраните текущую анкету, анализы и фазу. Потом измените данные и нажмите «Δ Сравнить» — покажем, что изменилось в составе, дозах и риске.',
        )}
      </div>

      <button
        type="button"
        data-scenario-action="save"
        onClick={handleSave}
        style={{
          ...BTN_BASE,
          width: '100%',
          background: 'rgba(0,230,138,0.10)',
          border: '1px solid rgba(0,230,138,0.3)',
          color: '#00e68a',
          fontSize: 11,
          fontWeight: 800,
        }}
      >
        {t('💾 Сохранить текущий расчёт')}
      </button>

      <button
        type="button"
        data-scenario-action="toggle-pair-mode"
        aria-pressed={compareMode === 'pair'}
        onClick={handleTogglePairMode}
        style={{
          ...BTN_BASE,
          width: '100%',
          marginTop: 6,
          background: compareMode === 'pair' ? 'rgba(168,85,247,0.16)' : 'rgba(255,255,255,0.04)',
          border: compareMode === 'pair' ? '1px solid rgba(168,85,247,0.45)' : '1px solid rgba(255,255,255,0.14)',
          color: compareMode === 'pair' ? '#c4b5fd' : '#fff',
        }}
      >
        {compareMode === 'pair' ? t('← Сравнение с текущим') : t('🔀 Сравнить два сценария (A↔B)')}
      </button>

      {compareMode === 'pair' ? (
        <div
          data-scenario-pair-hint
          style={{ fontSize: 10, color: 'rgba(196,181,253,0.9)', marginTop: 6, lineHeight: 1.4 }}
        >
          {tf('A↔B: выберите два сценария кнопкой «Δ» (выбрано {n}/2). Сравнение покажет, что изменилось от A к B.', {
            n: pairIds.length,
          })}
        </div>
      ) : null}

      {flash ? (
        <div
          data-scenario-status
          role="status"
          aria-live="polite"
          style={{ fontSize: 10, color: '#a5b4fc', marginTop: 6, lineHeight: 1.4 }}
        >
          {flash}
        </div>
      ) : null}

      {scenarios.length === 0 ? (
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.62)', marginTop: 8, lineHeight: 1.45 }}>
          {t(
            'Сценариев пока нет. После сохранения здесь появится список — можно загрузить снимок обратно или сравнить его с текущим расчётом.',
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
          {scenarios.map((scenario) => {
            const pairIndex = pairIds.indexOf(scenario.id);
            const active = compareMode === 'current' ? compareId === scenario.id : pairIndex >= 0;
            const isRenaming = renamingId === scenario.id;
            const isFavorite = favoriteIds.includes(scenario.id);
            const compareLabel =
              compareMode === 'pair'
                ? pairIndex === 0
                  ? '✓ A'
                  : pairIndex === 1
                    ? '✓ B'
                    : t('Δ Выбрать')
                : active
                  ? t('Δ Скрыть')
                  : t('Δ Сравнить');
            const stateWeight = (scenario.state.profile as { weight?: number } | undefined)?.weight;
            const statePhase = (scenario.state.pharma as { phase?: string } | undefined)?.phase || 'course';
            return (
              <div
                key={scenario.id}
                data-scenario-id={scenario.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: active ? 'rgba(96,165,250,0.08)' : 'rgba(255,255,255,0.025)',
                  border: active ? '1px solid rgba(96,165,250,0.3)' : '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  {isRenaming ? (
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', width: '100%' }}>
                      <input
                        data-scenario-rename-input
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveRename();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            handleCancelRename();
                          }
                        }}
                        aria-label={t('Новое имя сценария')}
                        maxLength={80}
                        style={{
                          flex: '1 1 140px',
                          minWidth: 0,
                          minHeight: 44,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid rgba(96,165,250,0.35)',
                          background: 'rgba(0,0,0,0.3)',
                          color: 'var(--text, #f8fafc)',
                          fontSize: 11,
                        }}
                      />
                      <button
                        type="button"
                        data-scenario-action="rename-save"
                        onClick={handleSaveRename}
                        aria-label={t('Сохранить имя')}
                        style={{
                          ...BTN_BASE,
                          minWidth: 44,
                          padding: '4px 10px',
                          background: 'rgba(0,230,138,0.12)',
                          border: '1px solid rgba(0,230,138,0.3)',
                          color: '#00e68a',
                        }}
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        data-scenario-action="rename-cancel"
                        onClick={handleCancelRename}
                        aria-label={t('Отменить переименование')}
                        style={{
                          ...BTN_BASE,
                          minWidth: 44,
                          padding: '4px 10px',
                          background: 'transparent',
                          border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                          color: 'rgba(255,255,255,0.78)',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: 'var(--text, #fff)',
                          lineHeight: 1.35,
                          flex: '1 1 auto',
                        }}
                      >
                        {scenario.name}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.65)' }}>
                          {formatWhen(scenario.savedAt)}
                        </span>
                        <button
                          type="button"
                          data-scenario-action="rename"
                          aria-label={tf('Переименовать сценарий: {name}', { name: scenario.name })}
                          onClick={() => handleStartRename(scenario)}
                          style={{
                            ...BTN_BASE,
                            minWidth: 44,
                            minHeight: 44,
                            padding: '4px 6px',
                            background: 'transparent',
                            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                            color: 'rgba(255,255,255,0.78)',
                            fontSize: 11,
                          }}
                        >
                          ✏️
                        </button>
                      </div>
                    </>
                  )}
                </div>
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.68)', lineHeight: 1.4, marginBottom: 6 }}>
                  {phaseT(statePhase)}
                  {typeof stateWeight === 'number' ? ` · ${stateWeight} кг` : ''}
                  {scenario.courseWeek ? ` · ${scenario.courseWeek} нед` : ''}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    data-scenario-action="load"
                    onClick={() => handleLoad(scenario)}
                    style={{
                      ...BTN_BASE,
                      flex: '1 1 0',
                      minWidth: 0,
                      padding: '8px 4px',
                      background: 'rgba(96,165,250,0.10)',
                      border: '1px solid rgba(96,165,250,0.28)',
                      color: '#93c5fd',
                    }}
                  >
                    {t('📂 Загрузить')}
                  </button>
                  <button
                    type="button"
                    data-scenario-action="compare"
                    data-pair-role={
                      compareMode === 'pair' ? (pairIndex === 0 ? 'A' : pairIndex === 1 ? 'B' : undefined) : undefined
                    }
                    aria-pressed={active}
                    onClick={() => (compareMode === 'pair' ? handlePairSelect(scenario) : handleCompare(scenario))}
                    style={{
                      ...BTN_BASE,
                      flex: '1 1 0',
                      minWidth: 0,
                      padding: '8px 4px',
                      background: active ? 'rgba(168,85,247,0.18)' : 'rgba(168,85,247,0.08)',
                      border: active ? '1px solid rgba(168,85,247,0.45)' : '1px solid rgba(168,85,247,0.24)',
                      color: '#c4b5fd',
                    }}
                  >
                    {compareLabel}
                  </button>
                  <button
                    type="button"
                    data-scenario-action="delete"
                    aria-label={tf('Удалить сценарий: {name}', { name: scenario.name })}
                    onClick={() => handleDelete(scenario)}
                    style={{
                      ...BTN_BASE,
                      flex: '1 1 0',
                      minWidth: 0,
                      padding: '8px 4px',
                      background: 'rgba(239,68,68,0.08)',
                      border: '1px solid rgba(239,68,68,0.24)',
                      color: '#fca5a5',
                    }}
                  >
                    {t('🗑 Удалить')}
                  </button>
                </div>
                <button
                  type="button"
                  data-scenario-action="save-favorite"
                  data-scenario-favorite={isFavorite ? '1' : '0'}
                  aria-pressed={isFavorite}
                  onClick={() => handleSaveFavorite(scenario)}
                  style={{
                    ...BTN_BASE,
                    width: '100%',
                    marginTop: 6,
                    background: isFavorite ? 'rgba(99,102,241,0.14)' : 'rgba(99,102,241,0.06)',
                    border: isFavorite ? '1px solid rgba(99,102,241,0.4)' : '1px solid rgba(99,102,241,0.24)',
                    color: '#c7d2fe',
                  }}
                >
                  {isFavorite ? t('✓ В избранном') : t('💾 В избранное')}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {renderDiff()}
    </div>
  );
};

export default CalcScenariosCard;
