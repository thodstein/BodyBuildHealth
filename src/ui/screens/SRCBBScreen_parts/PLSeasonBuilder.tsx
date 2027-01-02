// LEGACY PL-AUTO — не расширять, новые фичи только в v2
/**
 * PLSeasonBuilder.tsx — ПЛ-сезон по микроциклам (задачи 1+2 плана).
 *
 * Карточка в шаге «1 ⚙️ Настройки» ПЛ-авто:
 *  - режим «🎯 Одиночный цикл» / «🧩 Сезон по микроциклам» (сохраняется в he_pl_session);
 *  - 4 периода-слота (выносливость/сила/скорость/пик) с редактируемыми неделями;
 *  - АВТО: лучший подходящий цикл на каждый слот (candidateCyclesForSlot + fitCycleToWeeks);
 *  - РУЧНОЙ: выбор цикла из подходящих в базе на каждый слот;
 *  - «🏁 Циклы между соревнованиями»: авто/ручной выбор цикла на каждый пролёт + ужатие
 *    цикла под окно + пик/тапер у каждого старта (buildPLSeasonPeaks).
 *  - ЛЮБОЕ ИЗМЕНЕНИЕ РАСКЛАДКИ — ТОЛЬКО ПО СОГЛАСИЮ (needsConsent + consents).
 *
 * Чистый UI-слой: вся логика выбора/сборки — в движках lms-season / lms-comp-gap.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  buildDefaultSeasonSlots,
  createSeasonSlot,
  planSeason,
  assembleSeasonPlan,
  seasonSegmentSummary,
  clampSlotWeeks,
  candidateCyclesForSlot,
  fitCycleToWeeks,
  applyFitConsent,
  type PLSeasonSlot,
  type PLSeasonPeriod,
  type PLSeasonPlan,
  type PLSeasonSegment,
} from '../../../engines/lms/lms-season.engine';
import { planBetweenCompetitions, type CompGapBuildOptions } from '../../../engines/lms/lms-comp-gap.engine';
import type { LMSRankedCycle, LMSSelectorInput } from '../../../engines/lms/lms-selector.engine';
import { originalCycleWeeks, type LMSBuildOutput, type LMSPlanWeek } from '../../../engines/lms/lms-builder.engine';
import type { PLSeasonMeet, MacroTaperOpts } from '../../../engines/lms/lms-macro-taper.engine';
import { LMS_CYCLES, normalizeCycleDirection } from '../../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { calcCycleMetrics, type SRExercise } from '../../../engines/lms/lms-metrics.engine';
import { BbCard, BbFoldCard } from '../TrainingScreen_parts/training-ui';
import { ruCount, RU_GAPS, RU_SEGMENTS, RU_SLOTS } from '../../../engines/ru-plural';

const ALL_PL_CYCLES = LMS_CYCLES.filter((c) => normalizeCycleDirection(c.meta.direction) !== 'bodybuilding');

/** Агрегированные метрики сезона (тот же расчёт, что в buildLMSPlan/PLCompetitionTab). */
function seasonCycleMetrics(weeks: LMSPlanWeek[]) {
  const exercises = weeks.flatMap((wk) =>
    wk.days.map((d) =>
      d.exercises.map(
        (ex) =>
          ({
            name: ex.name,
            group: ex.group,
            coef: ex.coef,
            mnosz: ex.mnosz,
            pm: ex.pm,
            sets: ex.workSets.map((s) => ({ weight: s.weight, reps: s.reps, sets: s.sets })),
          }) as SRExercise,
      ),
    ),
  );
  return calcCycleMetrics(exercises);
}

export interface PLSeasonBuilderProps {
  selector: LMSSelectorInput;
  meets: PLSeasonMeet[]; // соревнования сезона (meetList)
  taper: {
    mode?: MacroTaperOpts['mode'];
    weightGoal?: MacroTaperOpts['weightGoal'];
    strategy?: MacroTaperOpts['strategy'];
    mockMeet?: boolean;
    postMeet?: boolean;
    windowWeeks?: number; // weeksToMeet
  };
  buildOpts: Omit<CompGapBuildOptions, 'selector' | 'meets' | 'mode' | 'selections' | 'taper'>;
  /** Управляемый режим (из родителя SRCBBScreen — вкладка «План» скрывает каталог одиночного цикла). */
  mode?: 'single' | 'season';
  onModeChange?: (m: 'single' | 'season') => void;
  onBuilt: (out: LMSBuildOutput | null, notes: string[], segments: SeasonBuildInfo[]) => void;
  onNavigatePlan: () => void;
}

/** Компактная сводка выбранных циклов сезона (для вкладки «План» и печати). */
export interface SeasonBuildInfo {
  cycleTitle: string;
  weeks: number; // фактическая длина в сезоне (после ужатия/растяжения)
  cycleWeeks: number; // исходная длина выбранного цикла
  fitMode: 'exact' | 'proposed_extend' | 'proposed_shrink' | 'strict_skip' | 'extend' | 'shrink' | 'skip';
  periodLabel?: string; // метка периода/пролёта
  needsConsent?: boolean;
}

const PERIOD_ICON: Record<string, string> = {
  endurance: '🏃',
  strength: '💪',
  speed: '⚡',
  peak: '🎯',
};

const btnMini: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 6,
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 10,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
};
const segBtn = (active: boolean): React.CSSProperties => ({
  padding: '5px 10px',
  borderRadius: 7,
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 10,
  border: active ? '1px solid var(--accent-purple, #a78bfa)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: active ? 'var(--surface-2, #181d26)' : 'var(--surface-2, #181d26)',
  color: active ? 'var(--accent-purple, #a78bfa)' : 'var(--text, #f8fafc)',
});
const selStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 6,
  color: 'var(--text, #f8fafc)',
  padding: '4px 6px',
  fontSize: 11,
  minHeight: 44,
};
const consentBtnOk: React.CSSProperties = {
  padding: '4px 8px',
  borderRadius: 6,
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 10,
  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
  color: 'var(--accent, #00e68a)',
};
const consentBtnNo: React.CSSProperties = {
  padding: '4px 8px',
  borderRadius: 6,
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 10,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
};

export const PLSeasonBuilder: React.FC<PLSeasonBuilderProps> = ({
  selector,
  meets,
  taper,
  buildOpts,
  mode,
  onModeChange,
  onBuilt,
  onNavigatePlan,
}) => {
  const [localMode, setLocalMode] = useState<'single' | 'season'>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      return s && s.mode === 'season' ? 'season' : 'single';
    } catch {
      return 'single';
    }
  });
  const seasonMode = mode ?? localMode;
  const setSeasonMode = (m: 'single' | 'season') => {
    if (mode != null) {
      onModeChange?.(m);
    } else {
      setLocalMode(m);
    }
    saveSeasonStateValue(m, undefined, undefined, undefined, undefined, undefined, undefined);
  };
  const [slots, setSlots] = useState<PLSeasonSlot[]>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      if (s && Array.isArray(s.slots) && s.slots.length > 0) {
        return buildDefaultSeasonSlots().map((d, i) => {
          const saved = s.slots[i];
          if (!saved) return d;
          return { ...d, weeks: clampSlotWeeks(d, saved.weeks), enabled: saved.enabled !== false };
        });
      }
    } catch {
      /* ignore */
    }
    return buildDefaultSeasonSlots();
  });
  const [pickMode, setPickMode] = useState<'auto' | 'manual'>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      return s && s.pickMode === 'manual' ? 'manual' : 'auto';
    } catch {
      return 'auto';
    }
  });
  const [selections, setSelections] = useState<Record<number, string>>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      return s && typeof s.selections === 'object' && s.selections ? { ...s.selections } : {};
    } catch {
      return {};
    }
  });
  const [consents, setConsents] = useState<Record<number, boolean>>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      if (s && typeof s.consents === 'object' && s.consents) return { ...s.consents };
      // legacy: строгая совместимость — если нет consents, считаем все false (требует согласия)
      return {};
    } catch {
      return {};
    }
  });
  const [compPickMode, setCompPickMode] = useState<'auto' | 'manual'>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      return s && s.compPickMode === 'manual' ? 'manual' : 'auto';
    } catch {
      return 'auto';
    }
  });
  /**
   * P1-4: старые сохранения «циклы между соревнованиями» были с ключом-индексом
   * пролёта — при удалении/добавлении старта выбор и согласие «переезжали».
   * Мигрируем числовые ключи в meetId по текущему порядку (как сортирует движок).
   */
  const migrateCompKeys = <T,>(raw: Record<string, T>): Record<string, T> => {
    const ordered = (meets ?? [])
      .filter((m) => m && Number.isFinite(m.weeksToStart) && m.weeksToStart >= 1)
      .slice()
      .sort((a, b) => a.weeksToStart - b.weeksToStart);
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(raw ?? {})) {
      if (/^\d+$/.test(k)) {
        const id = ordered[Number(k)]?.id;
        if (id) out[id] = v;
        continue;
      }
      out[k] = v;
    }
    return out;
  };
  const [compSelections, setCompSelections] = useState<Record<string, string>>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      const v = s?.compSelections ?? s?.compGaps?.selections;
      return v && typeof v === 'object' ? migrateCompKeys(v as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [compConsents, setCompConsents] = useState<Record<string, boolean>>(() => {
    try {
      const s = JSON.parse(localStorage.getItem('he_pl_session') || '{}').season;
      const v = s?.compConsents ?? s?.compGaps?.consents;
      return v && typeof v === 'object' ? migrateCompKeys(v as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const enabledSlots = useMemo(() => slots.filter((s) => s.enabled), [slots]);

  // P1-5: кандидаты — по СЫРОМУ индексу слота (рендер идёт по slots.map), а не по
  // индексу среди включённых: иначе после выключения слота выбор/согласие съезжали.
  const slotCandidates = useMemo(
    () => slots.map((s) => (s.enabled ? candidateCyclesForSlot(s, selector) : [])),
    [slots, selector],
  );

  /** Сырой индекс слота → индекс среди включённых (движок planSeason индексирует по enabled). */
  const enabledIdxOf = useMemo(() => {
    const m: Record<number, number> = {};
    let e = 0;
    slots.forEach((s, i) => {
      if (s.enabled) m[i] = e++;
    });
    return m;
  }, [slots]);

  /** Пере-ключить selections/consents (сырые индексы UI) в ключи enabled-индексов движка. */
  const toEnabledKeyed = <T,>(src: Record<number, T>): Record<number, T> => {
    const out: Record<number, T> = {};
    for (const k of Object.keys(src)) {
      const e = enabledIdxOf[Number(k)];
      if (e != null) out[e] = src[Number(k)] as T;
    }
    return out;
  };

  /** Сегмент плана для СЫРОГО индекса слота (по slotIndex, а не по позиции массива). */
  const segFor = (rawIdx: number): PLSeasonSegment | undefined => {
    const e = enabledIdxOf[rawIdx];
    if (e == null) return undefined;
    return seasonPlan.segments.find((seg) => seg.slotIndex === e);
  };

  // Единая сборка taper-опций для buildPLSeasonPeaks (и пролёты, и одиночный старт).
  const taperOpts = useMemo<MacroTaperOpts>(
    () => ({
      mode: taper.mode,
      weightGoal: taper.weightGoal === 'auto' ? undefined : taper.weightGoal,
      strategy: taper.strategy,
      mockMeet: taper.mockMeet,
      postMeet: taper.postMeet,
      windowWeeks: taper.windowWeeks ?? 2,
    }),
    [taper.mode, taper.weightGoal, taper.strategy, taper.mockMeet, taper.postMeet, taper.windowWeeks],
  );

  const seasonPlan: PLSeasonPlan = useMemo(() => {
    if (seasonMode !== 'season' || enabledSlots.length === 0) {
      return { segments: [], totalWeeks: 0, notes: [], cycleIds: [] };
    }
    return planSeason({
      slots: enabledSlots,
      selector,
      mode: pickMode,
      selections: toEnabledKeyed(selections),
      consents: toEnabledKeyed(consents),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonMode, enabledSlots, selector, pickMode, selections, consents, enabledIdxOf]);

  const compGap = useMemo(() => {
    if (seasonMode !== 'season' || meets.length < 2) return null;
    try {
      return planBetweenCompetitions(meets, {
        ...buildOpts,
        selector,
        mode: compPickMode,
        selections: compSelections,
        consents: compConsents,
        taper: taperOpts,
      });
    } catch (e) {
      console.warn('[PLSeasonBuilder] planBetweenCompetitions failed:', e);
      return null;
    }
  }, [seasonMode, meets, compPickMode, compSelections, compConsents, selector, buildOpts, taperOpts]);

  // Согласие на подгонку пролёта привязано к конкретному окну: сдвиг стартов
  // или тапера делает его недействительным (иначе старая галочка молча
  // применяла бы сжатие к другому окну). Подпись окна переживает перезагрузку:
  // сохранённое согласие с ДРУГОЙ подписью считается недействительным.
  useEffect(() => {
    const sig = JSON.stringify({ meets: meets.map((m) => [m.id, m.weeksToStart]), taper: taperOpts });
    let savedSig: string | null = null;
    try {
      savedSig = localStorage.getItem('he_pl_comp_consent_sig');
      localStorage.setItem('he_pl_comp_consent_sig', sig);
    } catch {
      /* ignore */
    }
    if (savedSig === sig) return;
    if (Object.keys(compConsents).length === 0) return;
    setCompConsents({});
    saveSeasonStateValue(seasonMode, undefined, undefined, undefined, undefined, undefined, undefined, {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meets, taperOpts]);

  const setSlotWeeks = (idx: number, weeks: number) => {
    const next = slots.map((s, i) => (i === idx ? { ...s, weeks: clampSlotWeeks(s, weeks) } : s));
    setSlots(next);
    // P2-4: правка «недель в периоде» раньше жила только в state и терялась
    // при перезагрузке экрана — сохраняем сразу, как у соседних обработчиков слотов.
    // Согласие на подгонку относилось к прежней длине слота — при её изменении
    // оно недействительно (иначе 8→7 применилось бы молча как 8→5).
    const nextConsents = { ...consents };
    if (next[idx].weeks !== slots[idx].weeks && nextConsents[idx] != null) {
      delete nextConsents[idx];
      setConsents(nextConsents);
      saveSeasonStateValue(seasonMode, next, undefined, undefined, nextConsents);
      return;
    }
    saveSeasonStateValue(seasonMode, next);
  };

  const toggleSlot = (idx: number) => {
    const next = slots.map((s, i) => (i === idx ? { ...s, enabled: !s.enabled } : s));
    setSlots(next);
    // Persist: раньше вкл/выкл слота не сохранялся до следующей правки.
    saveSeasonStateValue(seasonMode, next);
  };

  const moveSlot = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= slots.length) return;
    const next = [...slots];
    const tmp = next[idx];
    next[idx] = next[j];
    next[j] = tmp;
    setSlots(next);
    // Выбор/согласие привязаны к слоту (сырой индекс) — при перемещении меняем ключи местами,
    // иначе выбор «съезжал» на соседний период.
    const swapKey = <T,>(m: Record<number, T>): Record<number, T> => {
      const out = { ...m };
      const va = out[idx];
      const vb = out[j];
      if (vb === undefined) delete out[idx];
      else out[idx] = vb;
      if (va === undefined) delete out[j];
      else out[j] = va;
      return out;
    };
    const nextSel = swapKey(selections);
    const nextCons = swapKey(consents);
    setSelections(nextSel);
    setConsents(nextCons);
    saveSeasonStateValue(seasonMode, next, undefined, nextSel, nextCons);
  };

  const addSlot = (period: PLSeasonPeriod) => {
    const next = [...slots, createSeasonSlot(period)];
    setSlots(next);
    // сброс consents/selections чтобы не съехали индексы
    const clearedConsents: Record<number, boolean> = {};
    const clearedSelections: Record<number, string> = {};
    setConsents(clearedConsents);
    setSelections(clearedSelections);
    saveSeasonStateValue(seasonMode, next, undefined, clearedSelections, clearedConsents);
  };

  const removeSlot = (idx: number) => {
    if (slots.length <= 1) return;
    const next = slots.filter((_, i) => i !== idx);
    setSlots(next);
    setConsents({});
    setSelections({});
    saveSeasonStateValue(seasonMode, next, undefined, {}, {});
  };

  const saveSeasonStateValue = (
    m: 'single' | 'season' = seasonMode,
    slotsOverride?: PLSeasonSlot[],
    pickModeOverride?: 'auto' | 'manual',
    selectionsOverride?: Record<number, string>,
    consentsOverride?: Record<number, boolean>,
    compPickModeOverride?: 'auto' | 'manual',
    compSelectionsOverride?: Record<string, string>,
    compConsentsOverride?: Record<string, boolean>,
  ) => {
    try {
      const cur = JSON.parse(localStorage.getItem('he_pl_session') || '{}');
      const curSeason = cur.season ?? {};
      localStorage.setItem(
        'he_pl_session',
        JSON.stringify({
          ...cur,
          season: {
            mode: m,
            slots: slotsOverride ?? slots,
            pickMode: pickModeOverride ?? pickMode,
            selections: selectionsOverride ?? selections,
            consents: consentsOverride ?? consents,
            compPickMode: compPickModeOverride ?? compPickMode,
            compSelections: compSelectionsOverride ?? compSelections,
            compConsents: compConsentsOverride ?? compConsents,
            // legacy duplicate for backward compat with older readers
            compGaps: {
              mode: compPickModeOverride ?? compPickMode,
              selections: compSelectionsOverride ?? compSelections,
              consents: compConsentsOverride ?? compConsents,
            },
          },
        }),
      );
    } catch {
      /* ignore */
    }
  };

  const saveSeasonState = () => saveSeasonStateValue(seasonMode);

  const hasBlockedSegments =
    seasonPlan.segments.some((s) => s.fit.mode === 'strict_skip') ||
    (compGap?.segments.some((s) => s.fitMode === 'strict_skip' && s.needsConsent) ?? false);

  const buildSeason = () => {
    try {
      const useGaps = meets.length >= 2 && compGap && compGap.segments.length > 0;
      const notes: string[] = [];
      let out: LMSBuildOutput | null = null;
      const buildInfo: SeasonBuildInfo[] = [];
      if (useGaps) {
        // Если есть заблокированные пролёты — блокируем сборку
        const blockedGaps = compGap!.segments.filter((s) => s.fitMode === 'strict_skip' && s.needsConsent);
        if (blockedGaps.length > 0) {
          onBuilt(
            null,
            [
              `⛔ Сборка заблокирована: ${ruCount(blockedGaps.length, RU_GAPS)} требуют согласия на изменение раскладки — подтвердите или выберите другой цикл.`,
            ],
            [],
          );
          return;
        }
        // P2-6: план с «дырами» не собираем — иначе пустые недели выглядят как тренировки.
        const emptyWeeks = compGap!.emptyWeeks ?? [];
        if (emptyWeeks.length > 0) {
          onBuilt(
            null,
            [
              `⛔ План не собран: ${emptyWeeks.length} нед без тренировочного блока (нед ${emptyWeeks.join(', ')}).`,
              ...compGap!.notes.filter(
                (n) => n.includes('Без тренировочного блока') || n.includes('нет подходящих циклов'),
              ),
            ],
            [],
          );
          return;
        }
        // compGap.weeks уже включает пик-блоки (buildPLSeasonPeaks) — используем напрямую.
        notes.push(...compGap!.notes);
        const firstCycle = compGap!.segments[0]?.fittedCycle ?? compGap!.segments[0]?.candidates[0]?.cycle;
        if (!firstCycle) {
          onBuilt(null, ['⚠ Нет подходящих циклов для пролётов — проверьте выбор.'], []);
          return;
        }
        // Проверяем также сезонные слоты на блокировку
        const blockedSeason = seasonPlan.segments.filter((s) => s.fit.mode === 'strict_skip');
        if (blockedSeason.length > 0) {
          onBuilt(null, [`⛔ Сборка заблокирована: ${ruCount(blockedSeason.length, RU_SLOTS)} требуют согласия.`], []);
          return;
        }
        out = {
          template: firstCycle as LMSBuildOutput['template'],
          progressionRationale: notes.join('\n'),
          weeks: compGap!.weeks,
          cycleMetrics: seasonCycleMetrics(compGap!.weeks),
        };
        compGap!.segments.forEach((seg) => {
          buildInfo.push({
            cycleTitle: seg.cycleTitle || 'Нет цикла',
            weeks: seg.fitWeeks ?? 0,
            cycleWeeks: seg.cycleWeeks,
            fitMode: seg.fitMode as SeasonBuildInfo['fitMode'],
            periodLabel: `Пролёт к «${seg.meetName}»`,
            needsConsent: seg.needsConsent,
          });
        });
      } else if (seasonPlan.segments.length > 0) {
        const blocked = seasonPlan.segments.filter((s) => s.fit.mode === 'strict_skip');
        if (blocked.length > 0) {
          onBuilt(
            null,
            [
              `⛔ Сборка заблокирована: ${ruCount(blocked.length, RU_SLOTS)} требуют согласия на изменение раскладки — подтвердите или выберите другой цикл.`,
            ],
            [],
          );
          return;
        }
        out = assembleSeasonPlan(seasonPlan, {
          ...buildOpts,
          mode:
            ((buildOpts as unknown as { progressionMode?: string })
              .progressionMode as unknown as typeof buildOpts.progressionMode) ??
            ((buildOpts as unknown as { mode?: string }).mode as unknown as typeof buildOpts.progressionMode),
          meets: meets.length ? meets : undefined,
          taper: taperOpts,
        } as unknown as Parameters<typeof assembleSeasonPlan>[1]);
        notes.push(...seasonPlan.notes);
        out = { ...out, cycleMetrics: seasonCycleMetrics(out.weeks) };
        seasonPlan.segments.forEach((seg) => {
          const orig = LMS_CYCLES.find((c) => c.meta.id === seg.cycleId)?.meta.weeks ?? seg.weeks;
          buildInfo.push({
            cycleTitle: seg.cycleTitle,
            weeks: seg.weeks,
            cycleWeeks: orig,
            fitMode: seg.fit.mode as SeasonBuildInfo['fitMode'],
            periodLabel: seg.slot.label,
            needsConsent: seg.fit.needsConsent,
          });
        });
      }
      if (!out) {
        onBuilt(null, ['⚠ Сезон пуст — включите хотя бы один период или добавьте соревнования.'], []);
        return;
      }
      // Фильтруем заблокированные (weeks=0) из итоговых — они уже заблокировали выше, но на всякий случай
      onBuilt(out, notes, buildInfo);
      onNavigatePlan();
    } catch (e) {
      onBuilt(null, ['⚠ Ошибка сборки сезона: ' + (e as Error).message], []);
    }
  };

  const slotSummary = seasonSegmentSummary(seasonPlan.segments);

  const renderConsentForSlot = (slot: PLSeasonSlot, idx: number) => {
    const candidates = slotCandidates[idx] ?? [];
    const chosenId = pickMode === 'manual' ? (selections[idx] ?? '') : (segFor(idx)?.cycleId ?? '');
    const chosen = candidates.find((c) => c.cycle.meta.id === chosenId) ?? candidates[0];
    if (!chosen || !slot.enabled) return null;
    const raw = fitCycleToWeeks(chosen.cycle, slot.weeks);
    if (!raw.needsConsent) return null;
    const consented = consents[idx] === true;
    // Реальная длина оригинала — из реестра (raw.cycle.meta.weeks у производной
    // уже равен целевому окну, из-за чего диалог показывал «сжать N→N»).
    const orig = originalCycleWeeks(chosen.cycle);
    // raw уже содержит предложение; показываем диалог только если needsConsent
    // seasonPlan уже применил consents, поэтому проверяем raw, а не seasonPlan
    return (
      <div
        style={{
          marginTop: 6,
          padding: 8,
          borderRadius: 8,
          background: consented ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--danger-soft, rgba(255,71,87,0.14))',
          border: consented ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--danger, #ff4757)',
        }}
      >
        <div style={{ fontSize: 10, fontWeight: 700, color: consented ? 'var(--accent, #00e68a)' : 'var(--danger, #ff4757)', marginBottom: 4 }}>
          {consented
            ? `✓ Согласие дано: ${raw.mode === 'proposed_shrink' ? `сжать ${orig}→${slot.weeks}` : `растянуть ${orig}→${slot.weeks}`} по согласию`
            : `⚠️ Требуется согласие: цикл «${chosen.cycle.meta.title}» ${orig} нед не влезает в окно ${slot.weeks} нед`}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.4, marginBottom: 6 }}>
          Предложение: {raw.notes.join(' · ')}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {!consented ? (
            <>
              <button type="button"
                onClick={() => {
                  const next = { ...consents, [idx]: true };
                  setConsents(next);
                  saveSeasonStateValue(seasonMode, undefined, undefined, undefined, next);
                }}
                style={{ ...(consentBtnOk), minHeight: 44 }}
              >
                ✓ Согласен, применить {orig}→{slot.weeks}
              </button>
              <button type="button"
                onClick={() => {
                  const next = { ...consents, [idx]: false };
                  setConsents(next);
                  saveSeasonStateValue(seasonMode, undefined, undefined, undefined, next);
                }}
                style={{ ...(consentBtnNo), minHeight: 44 }}
                title="Оригинал цикла не изменяется: слот пропускается, раскладка сезона остаётся прежней"
              >
                ✕ Пропустить слот (цикл не меняем)
              </button>
              <button type="button"
                onClick={() => {
                  setPickMode('manual');
                  saveSeasonStateValue(seasonMode, undefined, 'manual');
                }}
                style={{ ...(consentBtnNo), minHeight: 44 }}
              >
                🔄 Выбрать другой цикл
              </button>
            </>
          ) : (
            <button type="button"
              onClick={() => {
                const next = { ...consents, [idx]: false };
                setConsents(next);
                saveSeasonStateValue(seasonMode, undefined, undefined, undefined, next);
              }}
              style={{ ...(consentBtnNo), minHeight: 44 }}
            >
              ↩ Отозвать согласие
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderSlot = (slot: PLSeasonSlot, idx: number) => {
    const candidates = slotCandidates[idx] ?? [];
    const chosenId = pickMode === 'manual' ? (selections[idx] ?? '') : (segFor(idx)?.cycleId ?? '');
    const chosen = candidates.find((c) => c.cycle.meta.id === chosenId) ?? candidates[0];
    const seg = segFor(idx);
    const isBlocked = seg?.fit.mode === 'strict_skip';
    return (
      <div
        key={idx}
        style={{
          padding: 8,
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: isBlocked
            ? 'var(--danger-soft, rgba(255,71,87,0.14))'
            : slot.enabled
              ? 'var(--accent-soft, rgba(0,230,138,0.14))'
              : 'var(--surface-subtle, rgba(255,255,255,0.045))',
          border: isBlocked
            ? '1px solid var(--danger, #ff4757)'
            : slot.enabled
              ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
              : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12 }}>{PERIOD_ICON[slot.period]}</span>
          <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{slot.label}</span>
          <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
            ({slot.weeksMin}–{slot.weeksMax} нед)
          </span>
          {isBlocked && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                color: 'var(--danger, #ff4757)',
                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                padding: '1px 6px',
                borderRadius: 6,
              }}
            >
              ⛔ Требует согласия
            </span>
          )}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 3 }}>
            <button type="button"
              onClick={() => moveSlot(idx, -1)}
              title="Переместить раньше"
              aria-label="Переместить слот раньше"
              style={{  minHeight: 44,...btnMini }}
            >
              ◀
            </button>
            <button type="button"
              onClick={() => moveSlot(idx, 1)}
              title="Переместить позже"
              aria-label="Переместить слот позже"
              style={{  minHeight: 44,...btnMini }}
            >
              ▶
            </button>
            <button type="button"
              onClick={() => toggleSlot(idx)}
              title={slot.enabled ? 'Отключить период' : 'Включить период'}
              aria-label={slot.enabled ? 'Отключить период' : 'Включить период'}
              style={{

                minHeight: 44,                ...btnMini,
                border: slot.enabled ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                color: slot.enabled ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
              }}
            >
              {slot.enabled ? '✓' : '○'}
            </button>
            {slots.length > 1 && (
              <button type="button"
                onClick={() => removeSlot(idx)}
                title="Удалить слот"
                aria-label="Удалить слот"
                style={{  minHeight: 44,...btnMini, color: 'var(--danger, #ff4757)', border: '1px solid var(--danger, #ff4757)' }}
              >
                ✕
              </button>
            )}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, alignItems: 'center' }}>
          <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>Недель в периоде</div>
          <input
            type="number"
            min={slot.weeksMin}
            max={slot.weeksMax}
            value={slot.weeks}
            disabled={!slot.enabled}
            onChange={(e) => setSlotWeeks(idx, Number(e.target.value))}
            style={{

              minHeight: 48,              width: '100%',
              background: 'var(--surface-2, #181d26)',
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              borderRadius: 6,
              color: 'var(--text, #f8fafc)',
              padding: '4px 8px',
              fontSize: 12,
            }}
          />
        </div>
        {slot.enabled && pickMode === 'manual' && (
          <div
            role="listbox"
            aria-label={`Выбор цикла для периода «${slot.label}»`}
            style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 176, overflowY: 'auto', marginTop: 6 }}
          >
            {candidates.length === 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.68))', padding: 6 }}>
                Нет подходящих циклов в базе
              </div>
            )}
            {candidates.map((c) => {
              const active = chosenId === c.cycle.meta.id;
              return (
                <button
                  key={c.cycle.meta.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-value={c.cycle.meta.id}
                  onClick={() => {
                    const next = { ...selections, [idx]: c.cycle.meta.id };
                    setSelections(next);
                    const nextConsents = { ...consents, [idx]: false };
                    setConsents(nextConsents);
                    saveSeasonStateValue(seasonMode, undefined, undefined, next, nextConsents);
                  }}
                  style={{
                    minHeight: 44,
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 11.5,
                    fontWeight: active ? 700 : 500,
                    cursor: 'pointer',
                    border: active ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                    color: active ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                  }}
                >
                  {c.cycle.meta.title} · {c.cycle.meta.level} · {c.cycle.meta.weeks} нед
                </button>
              );
            })}
          </div>
        )}
        {slot.enabled && chosen && (
          <div style={{ marginTop: 6, fontSize: 10, lineHeight: 1.5, color: 'var(--text, #f8fafc)' }}>
            {isBlocked ? (
              <b style={{ color: 'var(--danger, #ff4757)' }}>⛔ Требует согласия: </b>
            ) : pickMode === 'auto' ? (
              <b style={{ color: 'var(--accent, #00e68a)' }}>🏆 Рекомендован: </b>
            ) : (
              <b style={{ color: 'var(--info, #1e90ff)' }}>Выбран: </b>
            )}
            {chosen.cycle.meta.title}
            <span style={{ display: 'block', color: 'var(--text, #f8fafc)' }}>
              {seg ? seg.fit.notes.join(' · ') : chosen.rationale.join(' · ')}
            </span>
            {seg && seg.fit.mode !== 'strict_skip' && seg.fit.mode !== 'exact' && !seg.fit.needsConsent && (
              <span style={{ display: 'block', color: 'var(--accent, #00e68a)', fontWeight: 700 }}>
                ⬇ сжат по согласию {seg.fit.notes[0] ?? ''}
              </span>
            )}
          </div>
        )}
        {renderConsentForSlot(slot, idx)}
      </div>
    );
  };

  const renderCompGap = () => {
    if (seasonMode !== 'season' || meets.length < 2 || !compGap) return null;
    return (
      <BbFoldCard icon="🏁" accent="#f59e0b" title="Циклы между соревнованиями" defaultOpen style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
          <button type="button"
            onClick={() => {
              setCompPickMode('auto');
              saveSeasonStateValue(seasonMode, undefined, undefined, undefined, undefined, 'auto');
            }}
            style={{ ...(segBtn(compPickMode === 'auto')), minHeight: 44 }}
          >
            🤖 Авто-подбор
          </button>
          <button type="button"
            onClick={() => {
              setCompPickMode('manual');
              saveSeasonStateValue(seasonMode, undefined, undefined, undefined, undefined, 'manual');
            }}
            style={{ ...(segBtn(compPickMode === 'manual')), minHeight: 44 }}
          >
            👆 Выбрать вручную
          </button>
        </div>
        {compGap.segments.map((seg, i) => {
          const isBlocked = seg.fitMode === 'strict_skip' && seg.needsConsent;
          const rawChosen = seg.candidates.find((c) => c.cycle.meta.id === seg.cycleId) ?? seg.candidates[0];
          const needsConsentRaw = rawChosen ? fitCycleToWeeks(rawChosen.cycle, seg.availableWeeks).needsConsent : false;
          return (
            <div
              key={i}
              style={{
                padding: 8,
                marginBottom: 6,
                borderRadius: 8,
                background: isBlocked ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: isBlocked ? '1px solid var(--danger, #ff4757)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, color: isBlocked ? 'var(--danger, #ff4757)' : 'var(--warning, #ffa502)', marginBottom: 4 }}>
                {seg.meetName} (нед {seg.meetWeek}) · окно {seg.availableWeeks} нед · тапер {seg.taperWeeks} нед
                {taper.postMeet ? ' + пост' : ''}{' '}
                {isBlocked && (
                  <span style={{ background: 'var(--danger-soft, rgba(255,71,87,0.14))', padding: '1px 6px', borderRadius: 6 }}>
                    ⛔ Требует согласия
                  </span>
                )}
              </div>
              {compPickMode === 'manual' && (
                <>
                  <div
                    role="listbox"
                    aria-label={`Выбор цикла для пролёта к «${seg.meetName}»`}
                    style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 168, overflowY: 'auto', marginBottom: 6 }}
                  >
                    {seg.candidates.length === 0 && (
                      <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.68))', padding: 6 }}>
                        Нет подходящих — выберите из каталога ниже
                      </div>
                    )}
                    {(seg.candidates.length > 0 ? seg.candidates.map((c) => c.cycle) : ALL_PL_CYCLES).map((cyc) => {
                      const active = seg.cycleId === cyc.meta.id;
                      return (
                        <button
                          key={cyc.meta.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          data-value={cyc.meta.id}
                          onClick={() => {
                            const next = { ...compSelections, [seg.meetId]: cyc.meta.id };
                            setCompSelections(next);
                            const nextCons = { ...compConsents, [seg.meetId]: false };
                            setCompConsents(nextCons);
                            saveSeasonStateValue(
                              seasonMode,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              next,
                              nextCons,
                            );
                          }}
                          style={{
                            minHeight: 44,
                            textAlign: 'left',
                            padding: '8px 10px',
                            borderRadius: 8,
                            fontSize: 11.5,
                            fontWeight: active ? 700 : 500,
                            cursor: 'pointer',
                            border: active ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                            color: active ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                          }}
                        >
                          {cyc.meta.title} · {cyc.meta.level} · {cyc.meta.weeks} нед
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                {seg.cycleId ? (
                  <>
                    Цикл: <b>{seg.cycleTitle}</b> ({seg.cycleWeeks} нед) →{' '}
                    {seg.fitMode === 'skip' ? (
                      'только старт'
                    ) : seg.fitMode === 'strict_skip' ? (
                      <span style={{ color: 'var(--danger, #ff4757)', fontWeight: 700 }}>⛔ без согласия — пропущен</span>
                    ) : (
                      `${seg.fitWeeks} нед`
                    )}
                    {seg.fitMode === 'proposed_shrink' && !seg.needsConsent && (
                      <span style={{ color: 'var(--accent, #00e68a)', fontWeight: 700 }}>
                        {' '}
                        · ⬇ сжат по согласию {seg.cycleWeeks}→{seg.fitWeeks}
                      </span>
                    )}
                    {seg.fitMode === 'proposed_extend' && !seg.needsConsent && (
                      <span style={{ color: 'var(--accent, #00e68a)', fontWeight: 700 }}> · ⬆ растянут по согласию</span>
                    )}
                    {seg.needsConsent && seg.fitMode !== 'strict_skip' && (
                      <span style={{ color: 'var(--warning, #ffa502)', fontWeight: 700 }}>
                        {' '}
                        · ⬇ предлагается сжать {seg.cycleWeeks}→{seg.fitWeeks}
                      </span>
                    )}
                    {seg.fitMode === 'exact' && <span style={{ color: 'var(--accent, #00e68a)', fontWeight: 700 }}> · ✓ точно</span>}
                  </>
                ) : (
                  'Поддерживающий объём (последняя неделя цикла)'
                )}
                {seg.notes.slice(1).map((n, ni) => (
                  <span key={ni} style={{ display: 'block', color: 'var(--text, #f8fafc)' }}>
                    {n}
                  </span>
                ))}
              </div>
              {(needsConsentRaw || seg.needsConsent) && (
                <div
                  style={{
                    marginTop: 6,
                    padding: 8,
                    borderRadius: 8,
                    background: compConsents[seg.meetId] === true ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--danger-soft, rgba(255,71,87,0.14))',
                    border:
                      compConsents[seg.meetId] === true
                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                        : '1px solid var(--danger, #ff4757)',
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: compConsents[seg.meetId] === true ? 'var(--accent, #00e68a)' : 'var(--danger, #ff4757)',
                      marginBottom: 4,
                    }}
                  >
                    {compConsents[seg.meetId] === true
                      ? `✓ Согласие дано: ${seg.cycleWeeks}→${seg.availableWeeks} по согласию`
                      : `⚠️ Требуется согласие: ${seg.cycleWeeks} нед не влезает в окно ${seg.availableWeeks} нед`}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {compConsents[seg.meetId] !== true ? (
                      <>
                        <button type="button"
                          onClick={() => {
                            const next = { ...compConsents, [seg.meetId]: true };
                            setCompConsents(next);
                            saveSeasonStateValue(
                              seasonMode,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              next,
                            );
                          }}
                          style={{ ...(consentBtnOk), minHeight: 44 }}
                        >
                          ✓ Согласен, применить {seg.cycleWeeks}→{seg.availableWeeks}
                        </button>
                        <button type="button"
                          onClick={() => {
                            const next = { ...compConsents, [seg.meetId]: false };
                            setCompConsents(next);
                            saveSeasonStateValue(
                              seasonMode,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              next,
                            );
                          }}
                          style={{ ...(consentBtnNo), minHeight: 44 }}
                        >
                          ✕ Оставить как есть
                        </button>
                      </>
                    ) : (
                      <button type="button"
                        onClick={() => {
                          const next = { ...compConsents, [seg.meetId]: false };
                          setCompConsents(next);
                          saveSeasonStateValue(
                            seasonMode,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            undefined,
                            next,
                          );
                        }}
                        style={{ ...(consentBtnNo), minHeight: 44 }}
                      >
                        ↩ Отозвать согласие
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
          Итого: {compGap.totalPlanWeeks} нед плана, у каждого старта пик-блок (вход в пик + mock + тапер + старт
          {taper.postMeet ? ' + пост' : ''}).
        </div>
        {(compGap.emptyWeeks?.length ?? 0) > 0 && (
          <div data-pl="season-empty-weeks" style={{ fontSize: 10, color: 'var(--danger, #ff4757)', marginTop: 4 }}>
            ⚠ Без тренировочного блока: нед {compGap.emptyWeeks!.join(', ')} · тренировочных недель{' '}
            {compGap.trainingWeeks} из {compGap.totalPlanWeeks} — сборка плана заблокирована, выберите цикл или сдвиньте
            старт.
          </div>
        )}
      </BbFoldCard>
    );
  };

  return (
    <BbCard
      className="pl-season"
      icon="🧩"
      accent="#a855f7"
      title="Сезон по микроциклам"
      style={{ marginTop: 10 }}
      right={
        <>
          <button type="button"
            onClick={() => {
              setSeasonMode('single');
              saveSeasonStateValue('single');
            }}
            style={{ ...(segBtn(seasonMode === 'single')), minHeight: 44 }}
          >
            🎯 Одиночный цикл
          </button>
          <button type="button"
            onClick={() => {
              setSeasonMode('season');
              saveSeasonStateValue('season');
            }}
            style={{ ...(segBtn(seasonMode === 'season')), minHeight: 44 }}
          >
            🧩 Сезон
          </button>
        </>
      }
    >
      {seasonMode === 'season' && (
        <>
          <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
            Периоды-микроциклы: выносливость 6–20 · сила 6–12 · скорость/координация 6–10 · пик 8–10 нед. Включите
            нужные, задайте недели, порядок. Авто-подбор подберёт лучший цикл под каждый период.{' '}
            <b style={{ color: 'var(--warning, #ffa502)' }}>Любое изменение раскладки — только по вашему согласию.</b>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 8,
              marginBottom: 8,
            }}
          >
            {slots.map((slot, idx) => renderSlot(slot, idx))}
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
            <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', alignSelf: 'center' }}>＋ Добавить период:</span>
            <button type="button" onClick={() => addSlot('endurance')} style={{ ...(btnMini), minHeight: 44 }}>
              🏃 Выносливость
            </button>
            <button type="button" onClick={() => addSlot('strength')} style={{ ...(btnMini), minHeight: 44 }}>
              💪 Сила
            </button>
            <button type="button" onClick={() => addSlot('speed')} style={{ ...(btnMini), minHeight: 44 }}>
              ⚡ Скорость
            </button>
            <button type="button" onClick={() => addSlot('peak')} style={{ ...(btnMini), minHeight: 44 }}>
              🎯 Пик
            </button>
            <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)', alignSelf: 'center' }}>(дубль — напр. сила→скорость→сила)</span>
          </div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
            <button type="button"
              onClick={() => {
                setPickMode('auto');
                saveSeasonStateValue(seasonMode, undefined, 'auto');
              }}
              style={{ ...(segBtn(pickMode === 'auto')), minHeight: 44 }}
            >
              🤖 Авто-подбор циклов
            </button>
            <button type="button"
              onClick={() => {
                setPickMode('manual');
                saveSeasonStateValue(seasonMode, undefined, 'manual');
              }}
              style={{ ...(segBtn(pickMode === 'manual')), minHeight: 44 }}
            >
              👆 Выбрать вручную
            </button>
          </div>
          {pickMode === 'manual' && seasonPlan.segments.length === 0 && (
            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
              Включите хотя бы один период, чтобы выбрать для него цикл.
            </div>
          )}
          {slotSummary && <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>📅 Сезон: {slotSummary}</div>}
          {hasBlockedSegments && (
            <div
              style={{
                fontSize: 10,
                color: 'var(--danger, #ff4757)',
                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                border: '1px solid var(--danger, #ff4757)',
                borderRadius: 8,
                padding: 8,
                marginBottom: 8,
              }}
            >
              ⛔ Сборка заблокирована:{' '}
              {ruCount(
                seasonPlan.segments.filter((s) => s.fit.mode === 'strict_skip').length +
                  (compGap?.segments.filter((s) => s.fitMode === 'strict_skip' && s.needsConsent).length ?? 0),
                RU_SEGMENTS,
              )}{' '}
              требуют согласия. Подтвердите изменения или выберите другой цикл.
            </div>
          )}
          {renderCompGap()}
          <button type="button"
            onClick={() => {
              saveSeasonState();
              buildSeason();
            }}
            disabled={hasBlockedSegments}
            style={{
              width: '100%',
              padding: 10,
              borderRadius: 8,
              border: 'none',
              cursor: hasBlockedSegments ? 'not-allowed' : 'pointer',
              background: hasBlockedSegments ? 'var(--surface-2, #181d26)' : 'var(--accent-purple, #a78bfa)',
              color: 'var(--text, #f8fafc)',
              fontWeight: 800,
              fontSize: 12,
              minHeight: 44,
              opacity: hasBlockedSegments ? 0.6 : 1,
            }}
          >
            {hasBlockedSegments
              ? '⛔ Требуется согласие — подтвердите изменения'
              : '🧩 Собрать сезон и перейти к плану →'}
          </button>
        </>
      )}
    </BbCard>
  );
};

export default PLSeasonBuilder;
