import React, { useMemo, useState, useCallback } from 'react';
import type { CalculatorState, CalculatorResult, LabSlice, LabFlagOverride } from '../../../engines/support-plan';
import { ruCount, RU_MARKERS } from '../../../engines/ru-plural';
import { calculateSupportTZ, hydrateState, flagLevelRu, labFieldNumber } from '../../../engines/support-plan';
import { PHARMA_DB, PHARMA_CLASSES } from '../../../core/pharma-database';
import { getProfile } from '../../../core/profile-manager';
import { GLASS, BADGE, DEFAULT_STATE, normalizeCalculatorState } from './Calc.types';
import type { AutoCalculatorProps } from './Calc.types';
import { Card, PopupPEDInput, PopupNumber } from './Calc.parts';
import { TzRiskCard } from './TzRiskCard';
import { RiskTimelineChart } from '../SupportScreen_parts/RiskTimelineChart';
import { MechanismView } from './Calc.result';
import { deriveStateFromLabs, labPointsToSlice, countSliceMarkers, labImportNoteLine } from './Calc.labs-derived';
import type { LabImportNote } from './Calc.labs-derived';
import { db } from '../../../core/db';
import { CalcMapperCard } from './Calc.mapper';
import { CalcScenariosCard } from './CalcScenariosCard';
import { CalcViewModeSwitch } from './CalcViewModeSwitch';
import { CalcCalendarCard } from './CalcCalendarCard';
import { isCalcCardVisible, readCalcViewMode, saveCalcViewMode, type CalcViewMode } from './calc-view-mode';
import { consumePendingScenarioLoad } from '../../../engines/support-plan/scenarios';
import { useCalcT } from '../support-calc-i18n';
import { deriveCourseLinkPatch } from './calc-course-link';
import { currentLabSlice } from '../../../engines/support-plan/lab-slice';
import { ruMarker, labBoundNotes } from './Calc.lab';
import { unusedLabFields, labUnreadNotes } from './Calc.lab-coverage';
import { LAB_UNIT_CHOICES, LAB_READ_UNIT, readLabValue } from '../../../core/constants';
import type { TzSpecResult } from '../../../engines/risk-engine-tz-spec';

export const AutoCalculator: React.FC<AutoCalculatorProps> = ({ onApply, embedded, courseWeek: propWeek, courseLinked, labsLinked, onOpenManualPicker, onOpenLabs, planResult, onResetEdits, onOptionsChange }) => {
  const { t } = useCalcT();
  const [viewMode, setViewMode] = useState<CalcViewMode>(() => readCalcViewMode());
  React.useEffect(() => {
    saveCalcViewMode(viewMode);
  }, [viewMode]);
  const [state, setState] = useState<CalculatorState>(() => {
    // H6: сценарий, выбранный в избранном, кладёт полный снимок в одноразовый ключ
    // (навигация перемонтирует калькулятор; hydrateState не восстанавливает profile/pharma).
    const pending = consumePendingScenarioLoad();
    if (pending) {
      try {
        return normalizeCalculatorState(pending.state);
      } catch {
        /* битый снимок — обычный путь гидратации */
      }
    }
    const h = hydrateState();
    return normalizeCalculatorState({ ...DEFAULT_STATE, ...h });
  });
  /** Перекрытия ответов анкеты анализами (проход 105) — показываем оба значения. */
  const [labOverrides, setLabOverrides] = useState<LabFlagOverride[]>(() => state.labFlagOverrides ?? []);
  /**
   * Маркеры, которые движок читает по величине, потому что единицы нет, а бланки
   * расходятся (проход 106). Молчать об этом нельзя: E2 500 без единицы — это либо
   * высокая пг/мл, либо нормальная пмоль/л, и вердикт зависит от выбора.
   */
  const unitMissing = useMemo(() => {
    const slice = currentLabSlice(state.labs);
    if (!slice) return [] as { marker: string; text: string }[];
    const sex = state.profile?.sex === 'female' ? 'female' as const : 'male' as const;
    const out: { marker: string; text: string }[] = [];
    for (const panel of Object.keys(slice)) {
      if (panel === 'units' || panel === 'date') continue;
      const markers = (slice as any)[panel] as Record<string, string> | undefined;
      if (!markers) continue;
      for (const marker of Object.keys(markers)) {
        if (!markers[marker] || !LAB_UNIT_CHOICES[marker]) continue;
        if (slice.units?.[panel]?.[marker]) continue;
        // Проход 128: сказать «единица не указана» мало — надо назвать число, с которым
        // движок реально работает. Догадка по величине могла его пересчитать, и тогда
        // «500» в бланке превратилось в 136 пг/мл без всякого следа на экране.
        // Проход 141: число берём тем же правилом, что и движок, — иначе «>1000» или
        // «1 000» превращались здесь в NaN, и подсказка молчала о прочитанном значении.
        const raw = labFieldNumber(markers[marker]);
        const canon = LAB_READ_UNIT[marker] || '';
        const read = raw !== undefined ? readLabValue(marker, raw, undefined, sex).value : undefined;
        const text = read !== undefined && raw !== undefined && read !== raw && canon
          ? `${ruMarker(marker)} ${raw} → ${read} ${canon}`
          : `${ruMarker(marker)}${canon ? ` · ${canon}` : ''}`;
        out.push({ marker, text });
      }
    }
    const seen = new Set<string>();
    return out.filter(x => (seen.has(x.marker) ? false : (seen.add(x.marker), true)));
  }, [state.labs, state.profile?.sex]);
  /**
   * Проход 131: в полях бывают границы — «>1000» ферритина, «<0.5» СРБ. Движок
   * читает такую строку как её число (иначе анализ пропадал бы целиком), значит
   * экран обязан сказать, что число — граница, а не измерение.
   */
  const boundNotes = useMemo(() => {
    const slice = currentLabSlice(state.labs);
    return labBoundNotes(slice);
  }, [state.labs]);
  /**
   * Проход 140: поле заполнено, но расчёт его не читает (нет шкалы ступеней, правила
   * советов, вклада в риск и вывода в анкету). Показываем именно это, а не «норму»:
   * человек должен знать, что на эту строку в советах опираться нельзя.
   */
  const unusedFields = useMemo(() => {
    const slice = currentLabSlice(state.labs);
    return unusedLabFields(slice);
  }, [state.labs]);
  /**
   * Проход 141: поле читается моделью, но из записи не вышло числа. Это опаснее
   * пустого поля: человек видит заполненную ячейку и считает, что показатель учтён,
   * а расчёт его не видит вовсе («повышен», «1+» в белке мочи).
   */
  const unreadFields = useMemo(() => {
    const slice = currentLabSlice(state.labs);
    return labUnreadNotes(slice);
  }, [state.labs]);
  const [fillStatus, setFillStatus] = useState('');
  const [labDerivedFields, setLabDerivedFields] = useState<string[]>([]);
  const [labSyncFlash, setLabSyncFlash] = useState(false);
  // Д10 (остаток): риск с учётом ручных правок попапов (CalcMapperCard → onRiskChange).
  // null — правок нет, верхняя карточка показывает расчёт движка (как раньше).
  const [mapperRisk, setMapperRisk] = useState<TzSpecResult | null>(null);
  const lastFullPanelRef = React.useRef<string>('');

  const effectiveWeek = propWeek || Math.min(state.goals.cycleWeeks || 12, Math.max(1, ...state.pharma.aas.map(a => a.weeks || 12), 6));

  // Дебаунс тяжёлого пересчёта: каждое нажатие в маппере правит state,
  // а calculateSupportTZ гоняет 400+ веществ × 28 механизмов синхронно —
  // на телефоне это фризило ввод. Инпуты остаются мгновенными (state),
  // тяжёлый результат догоняет через 250мс после последнего изменения.
  const [deferredState, setDeferredState] = useState<CalculatorState>(state);
  const [deferredWeek, setDeferredWeek] = useState<number>(effectiveWeek);
  React.useEffect(() => {
    const t = setTimeout(() => { setDeferredState(state); setDeferredWeek(effectiveWeek); }, 250);
    return () => clearTimeout(t);
  }, [state, effectiveWeek]);

  const result = useMemo<CalculatorResult>(() => {
    try {
      return calculateSupportTZ({ ...deferredState, courseWeek: deferredWeek });
    } catch (error) {
      console.error('AutoCalculator calculation failed', error);
      return {
        risk: { systems: [], overallRaw: 0, overallAfterSupport: 0, timestamp: new Date().toISOString() },
        schedule: [], selectedSubstances: [], synergyIdsUsed: [], titrationApplied: {}, labDeltas: [],
        overallRiskBefore: 0, overallRiskAfter: 0, contraindicationAlerts: ['Не удалось рассчитать риск. Проверьте данные курса и анализов.'],
        negativeBlocks: [], comparisonBeforeAfter: [], timestamp: new Date().toISOString(),
      } as CalculatorResult;
    }
  }, [deferredState, deferredWeek]);

  // Персист тоже дебаунсим: JSON всего стейта на каждый кейстрок — лишние мс на телефоне.
  React.useEffect(() => {
    const t = setTimeout(() => {
      try {
        // Слияние с уже сохранённым: другие экраны (SupportDiaryView) пишут
        // `journal.negative` в тот же ключ. Раньше автосейв калькулятора
        // перетирал их своей копией стейта — записи дневника пропадали.
        const rawPrev = localStorage.getItem('he_autocalc_state');
        const prev = rawPrev ? JSON.parse(rawPrev) : null;
        const journal = prev?.journal && typeof prev.journal === 'object'
          ? {
              positive: Array.isArray(prev.journal.positive) ? prev.journal.positive : state.journal.positive,
              negative: Array.isArray(prev.journal.negative) ? prev.journal.negative : state.journal.negative,
            }
          : state.journal;
        // Анализы: пустой срез в стейте не должен стирать сохранённый.
        const labs = { ...(state.labs || {}) } as any;
        const prevLabs = prev?.labs || {};
        for (const slice of ['preCourse', 'midCourse', 'postPCT', 'fullPanel']) {
          if ((labs[slice] === null || labs[slice] === undefined) && prevLabs[slice]) labs[slice] = prevLabs[slice];
        }
        localStorage.setItem('he_autocalc_state', JSON.stringify({ ...state, journal, labs }));
      } catch {}
    }, 500);
    return () => clearTimeout(t);
  }, [state]);

  React.useEffect(() => {
    // Д12 (P2): единый маппер курса (тот же, что в «Фарма курс») — без дублирования логики.
    const patch = deriveCourseLinkPatch(courseLinked);
    if (!patch) return;
    setState(s => {
      const existingIds = new Set(s.pharma.aas.map(a => a.id));
      const newAas = patch.aas.filter(a => !existingIds.has(a.id));
      return {
        ...s,
        pharma: {
          ...s.pharma,
          aas: [...s.pharma.aas, ...newAas],
          hasHCG: s.pharma.hasHCG || patch.flags.hasHCG,
          hasAI: s.pharma.hasAI || patch.flags.hasAI,
          hasSERM: s.pharma.hasSERM || patch.flags.hasSERM,
          hasCaber: s.pharma.hasCaber || patch.flags.hasCaber,
          hasGH: s.pharma.hasGH || patch.flags.hasGH,
          hasIGF: s.pharma.hasIGF || patch.flags.hasIGF,
          hasInsulin: s.pharma.hasInsulin || patch.flags.hasInsulin,
          hasSARMs: s.pharma.hasSARMs || patch.flags.hasSARMs,
          hasMGF: s.pharma.hasMGF || patch.flags.hasMGF,
          ghIU: patch.doses.ghIU > 0 ? patch.doses.ghIU : s.pharma.ghIU,
          insulinIU: patch.doses.insulinIU > 0 ? patch.doses.insulinIU : s.pharma.insulinIU,
          igfMcg: patch.doses.igfMcg > 0 ? patch.doses.igfMcg : s.pharma.igfMcg,
          clenMcg: patch.doses.clenMcg > 0 ? patch.doses.clenMcg : s.pharma.clenMcg,
          t3Mcg: patch.doses.t3Mcg > 0 ? patch.doses.t3Mcg : s.pharma.t3Mcg,
        },
      };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseLinked]);

  React.useEffect(() => {
    const fp = state.labs.fullPanel;
    // Бланка `fullPanel` нет — выводить нечего. Перекрытия, записанные `hydrateState`,
    // при этом не стираем: они описывают то, что уже случилось при загрузке профиля.
    if (!fp) { setLabDerivedFields([]); return; }
    const fpStr = JSON.stringify(fp);
    if (fpStr === lastFullPanelRef.current) return;
    lastFullPanelRef.current = fpStr;
    // Проход 105: сравнение идёт с ответом анкеты (`labFlagBaseline`), а не с прошлым
    // значением из анализов — иначе при смене бланка «в анкете было» врало бы.
    const derived = deriveStateFromLabs(fp, state.profile?.sex === 'female' ? 'female' : 'male', state.labFlagBaseline);
    if (derived.derivedFields.length === 0) { setLabDerivedFields([]); setLabOverrides(derived.overrides); return; }
    setState(s => ({
      ...s,
      hepatobiliary: { ...s.hepatobiliary, ...derived.hepatobiliary },
      cardio: { ...s.cardio, ...derived.cardio },
      urinary: { ...s.urinary, ...derived.urinary },
      goals: { ...s.goals, ...derived.goals },
      contraindications: { ...s.contraindications, ...derived.contraindications },
      labFlagOverrides: derived.overrides,
    }));
    setLabDerivedFields(derived.derivedFields);
    setLabOverrides(derived.overrides);
    setLabSyncFlash(true);
    setTimeout(() => setLabSyncFlash(false), 1800);
  }, [state.labs.fullPanel]);

  const update = <K extends keyof CalculatorState>(key: K, val: CalculatorState[K]) => setState(s => ({ ...s, [key]: val }));

  // Загрузка сохранённого сценария (карточка «🗂 Сценарии расчёта»): состояние
  // уже нормализовано карточкой; синхронизируем зависимые локальные зеркала,
  // чтобы ручной риск/перекрытия анализов не остались от прежнего ввода.
  const handleLoadScenario = useCallback((loaded: CalculatorState) => {
    setState(loaded);
    setLabOverrides(loaded.labFlagOverrides ?? []);
    setMapperRisk(null);
    onOptionsChange?.();
  }, [onOptionsChange]);

  // ── Опция «📥 Анализы из дневника»: авто-подстановка свежих анализов (opt-in) ──
  // Если в Лаборатории есть запись ДАТИРОВАННАЯ ПОЗЖЕ текущего fullPanel —
  // подставляем её автоматически (тот же конвертер labPointsToSlice, что у ручной
  // кнопки). Проход 151: читаем оба места, где живут анализы, — склад `labs_log`
  // (главный источник, кнопка «из анализов» брала его) и зеркало `he_lab_diary`
  // (его пишет вкладка «Дневник»); раньше опция смотрела только в зеркало, и
  // анализы, введённые на вкладке «Анализы», автоматически не подставлялись.
  // Побеждает более поздняя дата; архивные записи не берутся.
  const diaryPullRef = React.useRef<string>('');
  React.useEffect(() => {
    if (!state.options?.diaryLabs) { diaryPullRef.current = ''; return; }
    let cancelled = false;
    void (async () => {
      // Проход 196: записи, которые в бланк не легли, называются в статусе. Раньше
      // ретикулоциты 50 10⁹/л могли занять поле процентов, а анализ без поля
      // пропадал молча — при этом «анализы подставлены» звучало как успех.
      // Проход 197: тот же отчёт говорит и о пересчёте (ретикулоциты по
      // эритроцитам), чтобы вычисленное число не выглядело строкой бланка.
      let found: { date: string; slice: LabSlice; source: 'Лаборатории' | 'дневника'; notes: LabImportNote[] } | null = null;
      // Проход 160: читался ли склад и сколько в нём неархивных записей. Зеркало
      // дневника — производная склада (пишется из него), поэтому оно не спорит со
      // складом, в котором есть записи.
      let storeRows: any[] | null = null;
      // Проход 196: всё, что не легло в бланк, собирается здесь — и если не легло
      // ничего, статус всё равно скажет, что анализы есть и почему они не в форме.
      const allNotes: LabImportNote[] = [];

      // 1. Склад анализов (IndexedDB). Ошибка чтения — не повод молчать: ниже
      //    остаётся зеркало дневника.
      try {
        await db.init();
        const pid = getProfile()?.id || 'current-user';
        const rows = (await db.getAll<any>('labs_log'))
          .filter((l: any) => l && !l.archived && (l.patientId === pid || !l.patientId));
        storeRows = rows;
        const notes: LabImportNote[] = [];
        const slice = rows.length > 0 ? labPointsToSlice(rows, notes) : null;
        if (slice) found = { date: String(slice.date || ''), slice, source: 'Лаборатории', notes };
        else allNotes.push(...notes);
      } catch { /* IndexedDB недоступен — пробуем зеркало */ }

      // 2. Зеркало дневника (localStorage). Дневник отсортирован по дате, но
      //    берём не «последний элемент», а запись с позднейшей датой.
      //    Проход 160: только когда склад пуст или недоступен. Раньше зеркало
      //    могло «воскресить» удалённый бланк: запись удалили из склада (или её
      //    вычистил optimizeDBSpace), а зеркало хранило её и подставляло как
      //    более свежую — форма получала анализ, которого в Лаборатории нет.
      try {
        if (!storeRows || storeRows.length === 0) {
          const hist = JSON.parse(localStorage.getItem('he_lab_diary') || '[]');
          if (Array.isArray(hist)) {
            let last: any = null;
            for (const e of hist) {
              if (!e || !Array.isArray(e.markers)) continue;
              if (!last || String(e.date || '') > String(last.date || '')) last = e;
            }
            const lastDate = String(last?.date || '');
            if (last && lastDate && (!found || lastDate > found.date)) {
              const notes: LabImportNote[] = [];
              const slice = labPointsToSlice(last.markers, notes);
              if (slice) found = { date: lastDate, slice: { ...slice, date: lastDate }, source: 'дневника', notes };
              else allNotes.push(...notes);
            }
          }
        }
      } catch { /* нет дневника — тихо */ }

      if (cancelled) return;
      // Проход 196: «ничего не подставлено» — это не тишина. Если записи есть, но
      // ни одна не легла в бланк, человек узнаёт и это (иначе «не подставилось»
      // неотличимо от «анализов нет»).
      if (!found || !found.date) {
        const line = labImportNoteLine(allNotes);
        if (line) {
          setFillStatus(`📥 Анализы есть, но не перенесены · ${line}`);
          setTimeout(() => setFillStatus(''), 6000);
        }
        return;
      }
      if (found.date === diaryPullRef.current) return; // эту запись уже подтягивали
      const cur = state.labs.fullPanel;
      if (cur?.date && String(cur.date) >= found.date) { diaryPullRef.current = found.date; return; }
      diaryPullRef.current = found.date;
      update('labs', { ...state.labs, fullPanel: found.slice });
      const shown = found.date.split('-').reverse().join('.');
      // Проход 196: «не перенесено» — рядом с датой, а не вместо неё. Строка живёт
      // дольше, потому что её надо прочитать (обычный статус — 2.5 с).
      const noteLine = labImportNoteLine(found.notes);
      setFillStatus(`📥 Анализы от ${shown} подставлены из ${found.source}${noteLine ? ` · ${noteLine}` : ''}`);
      setTimeout(() => setFillStatus(''), noteLine ? 6000 : 2500);
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.options?.diaryLabs, state.labs.fullPanel?.date]);

  const uProf = (v: Partial<CalculatorState['profile']>) => setState(s => ({ ...s, profile: { ...s.profile, ...v } }));
  const uPharm = (v: Partial<CalculatorState['pharma']>) => setState(s => ({ ...s, pharma: { ...s.pharma, ...v } }));
  const uGoals = (v: Partial<CalculatorState['goals']>) => setState(s => ({ ...s, goals: { ...s.goals, ...v } }));

  const fillProfile = () => {
    try {
      const p = getProfile();
      const s: any = p?.settings || {};
      uProf({
        weight: s.personal?.weight ?? 80,
        age: s.personal?.age ?? 30,
        sex: (s.personal?.sex === 'female' ? 'female' : 'male') as any,
        workoutsPerWeek: s.training?.daysPerWeek ?? 3,
        avgWorkoutMinutes: s.training?.minutesPerSession ?? 60,
      });
      const goalMap: Record<string, string> = { 'bulk':'mass','mass':'mass','hypertrophy':'mass','strength':'mass','cut':'cut','maintenance':'maintenance','support':'maintenance','endurance':'endurance','recomposition':'mass' };
      const goalRaw = s.pharma?.trainingCycleType || s.training?.primaryGoal || s.personal?.goal || 'mass';
      uGoals({
        trainingCycle: (goalMap[goalRaw] || 'mass') as any,
        cycleWeeks: s.pharma?.trainingCycleWeeks ?? 12,
        previousCycles: s.pharma?.previousCycles ?? 0,
        timeSinceLastCycle: (s.pharma?.timeSinceLastCycle || 'none') as any,
      });
      setFillStatus('✅ Профиль и цели заполнены'); setTimeout(() => setFillStatus(''), 2000);
    } catch { setFillStatus('❌ Нет данных профиля'); setTimeout(() => setFillStatus(''), 2000); }
  };

  const fillPharma = () => {
    try {
      // Д12 (P2): единый маппер курса (тот же, что в эффекте монтирования) — без дублирования.
      const patch = deriveCourseLinkPatch(courseLinked);
      if (!patch) { setFillStatus('❌ Нет активного курса'); setTimeout(() => setFillStatus(''), 2000); return; }
      uPharm({
        aas: patch.aas,
        hasHCG: patch.flags.hasHCG || state.pharma.hasHCG,
        hasAI: patch.flags.hasAI || state.pharma.hasAI,
        hasSERM: patch.flags.hasSERM || state.pharma.hasSERM,
        hasCaber: patch.flags.hasCaber || state.pharma.hasCaber,
        hasGH: patch.flags.hasGH || state.pharma.hasGH,
        hasIGF: patch.flags.hasIGF || state.pharma.hasIGF,
        hasInsulin: patch.flags.hasInsulin || state.pharma.hasInsulin,
        hasSARMs: patch.flags.hasSARMs || state.pharma.hasSARMs,
        hasMGF: patch.flags.hasMGF || state.pharma.hasMGF,
        ghIU: patch.doses.ghIU > 0 ? patch.doses.ghIU : state.pharma.ghIU,
        insulinIU: patch.doses.insulinIU > 0 ? patch.doses.insulinIU : state.pharma.insulinIU,
        igfMcg: patch.doses.igfMcg > 0 ? patch.doses.igfMcg : state.pharma.igfMcg,
        clenMcg: patch.doses.clenMcg > 0 ? patch.doses.clenMcg : state.pharma.clenMcg,
        t3Mcg: patch.doses.t3Mcg > 0 ? patch.doses.t3Mcg : state.pharma.t3Mcg,
        phase: 'course',
      });
      setFillStatus(`✅ Курс: ${patch.aas.length} веществ`); setTimeout(() => setFillStatus(''), 2000);
    } catch { setFillStatus('❌ Ошибка курса'); setTimeout(() => setFillStatus(''), 2000); }
  };

  const fillLabs = async () => {
    try {
      let src: any[] = [];

      // ── 1. Основной источник: IndexedDB labs_log (Лабскрин) ──
      try {
        await db.init();
        const profile = getProfile();
        const pid = profile?.id || 'current-user';
        const allLabs = await db.getAll<any>('labs_log');
        // Проход 151: архивная запись (удалённая из Лаборатории) в форму не идёт —
        // иначе удалённый анализ продолжал считать риск.
        const userLabs = allLabs.filter((l: any) => l && !l.archived && (l.patientId === pid || !l.patientId));
        if (userLabs.length > 0) src = userLabs;
      } catch { /* IndexedDB недоступен — пробуем дальше */ }

      // ── 2. Пропс labsLinked: готовый срез бланка или строки анализов ──
      if (src.length === 0 && labsLinked) {
        const asAny = labsLinked as any;
        // Проход 151: раньше срез (панели формы) оборачивался в массив и
        // отбрасывался проверкой `l.code` — переданный срез молча не применялся.
        if (!Array.isArray(labsLinked) && !asAny.code && (asAny.panelBiochem || asAny.panelSex || asAny.panelHematology)) {
          const slice = labsLinked as LabSlice;
          update('labs', { ...state.labs, fullPanel: slice });
          const markers = countSliceMarkers(slice);
          const when = slice.date ? ` · бланк от ${slice.date.split('-').reverse().join('.')}` : '';
          setFillStatus(`✅ Анализы загружены (${ruCount(markers, RU_MARKERS)}${when})`);
          setTimeout(() => setFillStatus(''), 2000);
          return;
        }
        const ll = Array.isArray(labsLinked) ? labsLinked : [labsLinked];
        if (ll.length > 0 && ll.some((l: any) => l.code && l.value != null)) src = ll;
      }

      // ── 3. localStorage he_lab_diary (зеркало дневника Лаборатории) ──
      if (src.length === 0) {
        try {
          const hist = JSON.parse(localStorage.getItem('he_lab_diary') || '[]');
          if (Array.isArray(hist) && hist.length > 0) {
            // Проход 151: главнее дата, а не позиция в массиве.
            let last: any = null;
            for (const e of hist) {
              if (!e) continue;
              if (!last || String(e.date || '') > String(last.date || '')) last = e;
            }
            if (last?.markers && Array.isArray(last.markers)) src = last.markers;
            else if (last) src = [last];
          }
        } catch { /* нет данных */ }
      }

      if (src.length === 0) {
        setFillStatus('❌ Нет анализов — откройте Лабораторию и введите результаты');
        setTimeout(() => setFillStatus(''), 3000);
        return;
      }

      const notes: LabImportNote[] = [];
      const slice = labPointsToSlice(src, notes);
      const noteLine = labImportNoteLine(notes);
      if (!slice) {
        setFillStatus(noteLine ? `❌ Ни один анализ не перенесён · ${noteLine}` : '❌ Не удалось распознать анализы');
        setTimeout(() => setFillStatus(''), noteLine ? 6000 : 3000);
        return;
      }
      update('labs', { ...state.labs, fullPanel: slice });
      // Проход 151: считаем маркеры, которые реально легли в форму, а не строки
      // базы. Раньше «загружено (12)» означало 12 строк labs_log, даже если
      // знакомыми оказались три.
      const markers = countSliceMarkers(slice);
      const when = slice.date ? ` · бланк от ${slice.date.split('-').reverse().join('.')}` : '';
      // Проход 196: неперенесённые записи названы здесь же — «загружено» без них
      // звучало как «всё на месте».
      setFillStatus(`✅ Анализы загружены (${ruCount(markers, RU_MARKERS)}${when})${noteLine ? ` · ${noteLine}` : ''}`);
      setTimeout(() => setFillStatus(''), noteLine ? 6000 : 2000);
    } catch {
      setFillStatus('❌ Ошибка загрузки анализов');
      setTimeout(() => setFillStatus(''), 3000);
    }
  };

  return (
    <div className="sup-autocalc ath-scope" style={embedded ? {} : { padding: '0 12px 130px', maxWidth: 600, margin: '0 auto' }}>
      {!embedded && <div style={{ marginBottom: 10, textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>🧮 {t('Калькулятор поддержки')}</div>
        <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight:1.4 }}>Механизм-ориентированная модель ТЗ-28: лабы → 28 механизмов → отбор веществ по k×breadth → фаза → guardrails → бустеры</div>
      </div>}

      <CalcViewModeSwitch mode={viewMode} onChange={setViewMode} />

      {/* Автозаполнение — карточка как у старого калькулятора */}
      <Card icon="⚡" title="Автозаполнение" defaultOpen={true} cols={3}>
        <button onClick={fillProfile} style={{
          background: 'var(--surface-1, #12161d)',
          border: '2px solid rgba(0,230,138,0.2)',
          borderRadius: 10,
          padding: '10px 6px',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 4,
          minHeight: 64,
          justifyContent: 'center',
        }}>
          <span style={{ fontSize: 18 }}>👤</span>
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-secondary, rgba(248,250,252,0.82))' }}>Сведения</span>
          <span style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>из профиля</span>
        </button>
        <button onClick={fillPharma} style={{
          background: 'var(--surface-1, #12161d)',
          border: '2px solid rgba(0,230,138,0.2)',
          borderRadius: 10,
          padding: '10px 6px',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 4,
          minHeight: 64,
          justifyContent: 'center',
        }}>
          <span style={{ fontSize: 18 }}>💉</span>
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-secondary, rgba(248,250,252,0.82))' }}>Фарма курс</span>
          <span style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>из активного курса</span>
        </button>
        <button onClick={fillLabs} style={{
          background: 'var(--surface-1, #12161d)',
          border: '2px solid rgba(0,230,138,0.2)',
          borderRadius: 10,
          padding: '10px 6px',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 4,
          minHeight: 64,
          justifyContent: 'center',
        }}>
          <span style={{ fontSize: 18 }}>🧪</span>
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-secondary, rgba(248,250,252,0.82))' }}>Анализы</span>
          <span style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>из лаборатории</span>
        </button>
      </Card>
      {fillStatus && <div style={{ fontSize:9, color:'#00e68a', textAlign:'center', marginBottom:6, fontWeight: 700 }}>{fillStatus}</div>}

      

      {/* ===== КАРТОЧКА ДОП PED (GH/инсулин/IGF/clen/T3) ===== */}
      {isCalcCardVisible(viewMode, 'ped') && (
      <div data-calc-card="ped" style={{
        marginBottom: 10,
        borderRadius: 14,
        background: 'rgba(59,130,246,0.06)',
        border: '1.5px solid rgba(59,130,246,0.18)',
        padding: '10px 12px',
      }}>
        <div style={{ fontSize:11, fontWeight:800, color:'#60a5fa', marginBottom:8, letterSpacing:'-0.2px', display:'flex', alignItems:'center', gap:6 }}>
          <span>⚙️</span>
          <span>{t('Дополнительные PED')}</span>
          <span style={{ fontSize:9, fontWeight:600, color:'rgba(255,255,255,0.7)', letterSpacing:0 }}>(GH · Insulin · IGF · Clen · T3)</span>
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(100px, 1fr))', gap:5 }}>
          <PopupPEDInput id="ghIU" value={state.pharma.ghIU ?? 0} onChange={v => uPharm({ ...state.pharma, ghIU: v, hasGH: v > 0 })} />
          <PopupPEDInput id="insulinIU" value={state.pharma.insulinIU ?? 0} onChange={v => uPharm({ ...state.pharma, insulinIU: v, hasInsulin: v > 0 })} />
          <PopupPEDInput id="igfMcg" value={state.pharma.igfMcg ?? 0} onChange={v => uPharm({ ...state.pharma, igfMcg: v })} />
          <PopupPEDInput id="clenMcg" value={state.pharma.clenMcg ?? 0} onChange={v => uPharm({ ...state.pharma, clenMcg: v })} />
          <PopupPEDInput id="t3Mcg" value={state.pharma.t3Mcg ?? 0} onChange={v => uPharm({ ...state.pharma, t3Mcg: v })} />
        </div>
      </div>
      )}

      {/* ===== КАРТОЧКА ВЫБОРА ФАЗЫ ===== */}
      {(() => {
        const phases: { key: string; icon: string; label: string; desc: string; gradient: string; color: string; }[] = [
          { key:'course', icon:'💉', label:'Курс ААС', desc:'Активный приём ААС/GH/инсулина. Риски макс.', gradient:'rgba(239,68,68,0.1)', color: '#fca5a5' },
          { key:'bridge', icon:'🌉', label:'Мост', desc:'Между курсами. Низкая доза, HPTA подавлена.', gradient:'rgba(245,158,11,0.1)', color:'#f59e0b' },
          { key:'pct', icon:'🔄', label:'ПКТ', desc:'Восстановление HPTA. SERM + hCG + T-бустеры.', gradient:'rgba(59,130,246,0.1)', color:'#60a5fa' },
          { key:'fertility', icon:'⚧', label:'Фертильность', desc:'Восстановление сперматогенеза. hCG + rFSH.', gradient:'rgba(168,85,247,0.1)', color:'#a78bfa' },
          { key:'trt', icon:'♾', label:'ЗГТ (TRT)', desc:'Терапевтический T. HPTA подавлена хронически.', gradient:'rgba(34,197,94,0.1)', color:'#22c55e' },
        ];
        const current = state.pharma.phase;
        const protoDesc = (() => {
          const map: Record<string, string> = {
            course:'💉 Курс: гепатопротектор (NAC/TUDCA) · кардиопротектор (телмисартан/бергамот, ЭПК при ↑ТГ) · антиоксидант (АЛЬК/CoQ10) · hCG 500 МЕ 2р/нед · AI по E2',
            bridge:'🌉 Мост: гепато- и кардиопротекция (доза ×0.6) · адаптогены · опционально T-бустеры · липиды + АЛТ/АСТ каждые 6 нед',
            pct:'🔄 ПКТ: SERM (тамоксифен/кломифен) · hCG 500-1000 МЕ 2р/нед · T-бустеры · адаптогены · гепато/кардио 4-6 нед',
            fertility:'⚧ Фертильность: hCG 1500-2500 МЕ 2-3р/нед · SERM (кломифен) · антиоксиданты · фолат + цинк · 8-12 нед',
            trt:'♾ TRT: кардиопротектор (телмисартан) · гепатопротектор · контроль HCT · AI по E2 · T-бустеры НЕ назначать',
          };
          return map[current] || '';
        })();

        const handleAutoPhase = () => {
          const aas = state.pharma.aas;
          const gh = state.pharma.ghIU || 0;
          const insulin = state.pharma.insulinIU || 0;
          const onCycle = aas.length > 0 || gh > 0 || insulin > 0;
          const phase = onCycle ? 'course' : 'bridge';
          uPharm({ ...state.pharma, phase });
          setFillStatus('🔍 Фаза: ' + (onCycle ? 'Курс ААС' : 'Мост') + ' (авто)'); setTimeout(() => setFillStatus(''), 2000);
        };

        return (
          <div style={{
            marginBottom: 10,
            borderRadius: 14,
            background: 'rgba(139,92,246,0.06)',
            border: '1.5px solid rgba(139,92,246,0.18)',
            padding: '10px 12px',
          }}>
            {/* Заголовок */}
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <div style={{ fontSize:11, fontWeight:800, color:'#a78bfa', letterSpacing:'-0.2px', display:'flex', alignItems:'center', gap:6 }}>
                <span>📋</span>
                <span>{t('Выбор фазы')}</span>
              </div>
              <button onClick={handleAutoPhase}
                style={{ padding:'4px 10px', borderRadius:8, fontSize: 9, fontWeight:700, cursor:'pointer',
                  background:'rgba(168,85,247,0.12)', border:'1px solid rgba(168,85,247,0.25)',
                  color:'#c084fc', display:'flex', alignItems:'center', gap:4 }}>
                <span style={{fontSize:10}}>🔍</span>
                <span>Автозаполнение</span>
              </button>
            </div>

            {/* Сетка фаз 5 button-карточек */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr 1fr 1fr', gap:4, marginBottom:6 }}>
              {phases.map(p => {
                const active = current === p.key;
                return (
                  <div key={p.key} onClick={() => uPharm({ ...state.pharma, phase: p.key as typeof state.pharma.phase })}
                    style={{
                      padding:'6px 4px', borderRadius:10, cursor:'pointer', textAlign:'center',
                      background: active ? p.gradient : 'rgba(255,255,255,0.02)',
                      border: active ? `1.5px solid ${p.color}44` : '1px solid rgba(255,255,255,0.05)',
                      transition:'all 0.15s',
                    }}>
                    <div style={{ fontSize:16, marginBottom:1 }}>{p.icon}</div>
                    <div style={{ fontSize:9, fontWeight:700, color: active ? p.color : 'rgba(255,255,255,0.72)', lineHeight:1.2 }}>
                      {t(p.label)}
                    </div>
                    {active && <div style={{ fontSize: 9, color:p.color, marginTop:1 }}>✓</div>}
                  </div>
                );
              })}
            </div>

            {/* Описание выбранной фазы */}
            <div style={{
              padding:'5px 8px', borderRadius:8, fontSize: 9, lineHeight:1.5,
              background:'rgba(0,0,0,0.15)', border:'1px solid rgba(255,255,255,0.04)',
              color:'rgba(255,255,255,0.7)',
            }}>
              {protoDesc}
              {/* Д13 (P2): единый источник фазового протокола — PHASE_PROTOCOL движка (блок «📋 Фаза» в карточке подбора) */}
              <div data-phase-source style={{ marginTop:3, paddingTop:3, borderTop:'1px solid rgba(255,255,255,0.06)', fontSize: 9, color:'rgba(255,255,255,0.72)' }}>
                Источник: PHASE_PROTOCOL движка — подробности в блоке «📋 Фаза» карточки подбора ниже.
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===== КАРТОЧКА ОПЦИЙ ПОДБОРА (opt-in, выбор пользователя) ===== */}
      {isCalcCardVisible(viewMode, 'options') && (() => {
        const opts = state.options || {};
        const dietNotes = planResult?.dietCoverageNotes || [];
        const rows: { key: 'diaryLabs' | 'dietAware' | 'geneticsOn' | 'dietCoverage'; icon: string; label: string; desc: string; color: string }[] = [
          { key: 'diaryLabs', icon: '📥', label: t('Анализы из дневника'), desc: t('свежие анализы из Лаборатории подставляются автоматически'), color: '#60a5fa' },
          { key: 'dietAware', icon: '🍽', label: t('Учёт принятых добавок'), desc: t('уже принимаемые перекрывают позиции плана (по дозе)'), color: '#00e68a' },
          { key: 'geneticsOn', icon: '🧬', label: t('Генетика (MTHFR/HFE)'), desc: t('корректировка плана по маркерам профиля'), color: '#a78bfa' },
          { key: 'dietCoverage', icon: '🥗', label: t('Рацион покрывает вещество'), desc: t('покрытое дневником питания помечается, но остаётся в плане'), color: '#22d3ee' },
        ];
        const geneInfo = (() => {
          const g = state.genetics || {};
          const parts: string[] = [];
          if (g.mthfr === 'c677t') parts.push('MTHFR C677T ✓');
          if (g.hfe && g.hfe !== 'unknown' && g.hfe !== 'normal') parts.push('HFE ' + g.hfe + ' ✓');
          return parts.length > 0 ? parts.join(' · ') : 'маркеры не указаны в профиле';
        })();
        return (
          <div data-calc="options" style={{
            marginBottom: 10,
            borderRadius: 14,
            background: 'rgba(0,230,138,0.05)',
            border: '1.5px solid rgba(0,230,138,0.14)',
            padding: '10px 12px',
          }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#00e68a', marginBottom: 8, letterSpacing: '-0.2px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>⚙️</span>
              <span>{t('Опции подбора')}</span>
              <span style={{ fontSize: 9, fontWeight: 600, color: 'rgba(255,255,255,0.7)', letterSpacing: 0 }}>{t('(по умолчанию выкл.)')}</span>
            </div>
            <div style={{ display: 'grid', gap: 4 }}>
              {rows.map(r => {
                const active = !!(opts as any)[r.key];
                return (
                  <div key={r.key} role="button" tabIndex={0} aria-pressed={active}
                    data-calc-option={r.key}
                    onClick={() => { update('options', { ...opts, [r.key]: !active }); onOptionsChange?.(); }}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); update('options', { ...opts, [r.key]: !active }); onOptionsChange?.(); } }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', minHeight: 44,
                      padding: '6px 10px', borderRadius: 10,
                      background: active ? 'rgba(0,230,138,0.07)' : 'rgba(255,255,255,0.02)',
                      border: active ? '1.5px solid rgba(0,230,138,0.3)' : '1px solid rgba(255,255,255,0.05)',
                    }}>
                    <span style={{ fontSize: 15 }}>{r.icon}</span>
                    <span style={{ flex: 1, textAlign: 'left' }}>
                      <span style={{ display: 'block', fontSize: 9.5, fontWeight: 700, color: active ? r.color : 'var(--text)' }}>{r.label}</span>
                      <span style={{ display: 'block', fontSize: 9, color:'rgba(255,255,255,0.72)' }}>{r.desc}</span>
                    </span>
                    <span style={{ fontSize: 12, color: active ? r.color : 'rgba(255,255,255,0.72)', fontWeight: 800 }}>{active ? '✓' : '○'}</span>
                  </div>
                );
              })}
            </div>
            {opts.geneticsOn && (
              <div data-calc-genetics-info style={{ marginTop: 6, padding: '5px 8px', borderRadius: 8, fontSize: 9, background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(255,255,255,0.04)', color:'rgba(255,255,255,0.72)' }}>
                🧬 Маркеры: {geneInfo}. MTHFR → метилфолат/B2/гомоцистеин; HFE → железо исключено. Спросите анализ при сомнениях — не диагноз.
              </div>
            )}
            {opts.dietCoverage && (
              <div data-calc-dietcoverage-info style={{ marginTop: 6, padding: '5px 8px', borderRadius: 8, fontSize: 9, background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(255,255,255,0.04)', color:'rgba(255,255,255,0.72)' }}>
                {dietNotes.length > 0
                  ? dietNotes.map((n, i) => <div key={i}>{n}</div>)
                  : planResult
                    ? '🥗 Пометки появятся после пересчёта плана с этой опцией. Покрытие считается только по нутриентам, записанным в дневнике питания за сегодня (клетчатка, калий, магний, кальций, железо, витамин D). Чего в дневнике нет — «нет данных»: это не «покрыто» и не «не покрыто».'
                    : '🥗 План ещё не рассчитан — пометки появятся в результате.'}
              </div>
            )}
          </div>
        );
      })()}

      {/* ===== КАРТОЧКА СЦЕНАРИЕВ РАСЧЁТА (снимок / загрузка / Δ с текущим) ===== */}
      {isCalcCardVisible(viewMode, 'scenarios') && (
        <CalcScenariosCard state={state} courseWeek={effectiveWeek} onLoadState={handleLoadScenario} />
      )}
      {isCalcCardVisible(viewMode, 'calendar') && (
        <CalcCalendarCard state={state} courseWeek={effectiveWeek} planResult={planResult} />
      )}

      {/* ===== КАРТОЧКА КУРСА ААС (большая, красивая) ===== */}
      {state.pharma.aas.length > 0 && (
        <div style={{
          marginBottom: 10,
          borderRadius: 16,
          background: 'rgba(99,102,241,0.1)',
          border: '1.5px solid rgba(99,102,241,0.2)',
          padding: '14px 14px 12px',
          boxShadow: '0 4px 20px rgba(99,102,241,0.06)',
          position: 'relative',
          overflow: 'hidden',
        }}>
          {/* Декоративная полоса */}
          <div style={{ position:'absolute', top:0, left:0, right:0, height:3, background:'#818cf8', borderTopLeftRadius:16, borderTopRightRadius:16 }} />

          {/* Заголовок */}
          <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
            <div style={{
              width:36, height:36, borderRadius:10,
              background:'rgba(99,102,241,0.2)',
              display:'flex', alignItems:'center', justifyContent:'center',
              fontSize:18,
            }}>💉</div>
            <div>
              <div style={{ fontSize:13, fontWeight:800, color:'#818cf8', letterSpacing:'-0.3px' }}>
                Курс ААС · {state.pharma.aas.length} препарат{state.pharma.aas.length > 1 ? 'а' : ''}
              </div>
              <div style={{ fontSize: 9, color:'rgba(255,255,255,0.72)', marginTop:1, letterSpacing:'-0.2px' }}>
                Длительность: ~{Math.max(...state.pharma.aas.map(a => a.weeks || 12))} нед
              </div>
            </div>
          </div>

          {/* Список ААС */}
          <div style={{ display:'flex', flexDirection:'column', gap:4, marginBottom:8 }}>
            {state.pharma.aas.map((a, i) => {
              const phName = PHARMA_DB[a.id]?.name || a.id;
              const phClass = PHARMA_DB[a.id]?.class || '';
              const classColor = phClass === 'testosterone' ? 'rgba(99,102,241,0.15)'
                : phClass === 'nandrolone' ? 'rgba(34,197,94,0.15)'
                : phClass === 'trenbolone' ? 'rgba(239,68,68,0.15)'
                : phClass === 'oral_17aa' ? 'rgba(245,158,11,0.15)'
                : phClass === 'dht' ? 'rgba(168,85,247,0.15)'
                : phClass === 'sarm' ? 'rgba(59,130,246,0.15)'
                : 'rgba(255,255,255,0.04)';
              return (
              <div key={i} style={{
                display:'flex', flexDirection:'column', gap:6,
                padding:'8px 10px', borderRadius:10,
                background:'rgba(0,0,0,0.15)',
                border:'1px solid rgba(255,255,255,0.04)',
              }}>
                <div style={{
                  display:'flex', alignItems:'center', gap:8, flexWrap:'wrap',
                }}>
                  <div style={{
                    width:6, height:6, borderRadius:3,
                    background: phClass === 'testosterone' ? '#818cf8'
                      : phClass === 'nandrolone' ? '#22c55e'
                      : phClass === 'trenbolone' ? '#ef4444'
                      : phClass === 'oral_17aa' ? '#f59e0b'
                      : phClass === 'dht' ? '#a855f7'
                      : phClass === 'sarm' ? '#3b82f6'
                      : '#6b7280',
                  }} />
                  <span style={{ flex:1, fontSize:10, fontWeight:700, color:'var(--text)', letterSpacing:'-0.2px' }}>{phName}</span>
                  <span style={{ fontSize:9, fontWeight:600, color:'#00e68a' }}>{a.doseMgWeek} мг/нед</span>
                  <span style={{ fontSize: 9, color:'rgba(255,255,255,0.72)', fontWeight:500 }}>{a.weeks} нед</span>
                  {phClass && (
                    <span style={{
                      fontSize: 9, padding:'1px 6px', borderRadius:4,
                      background:classColor, color:'var(--text-dim, rgba(248,250,252,0.68))', fontWeight:600,
                    }}>
                      {phClass === 'oral_17aa' ? 'орал' : phClass.slice(0,6)}
                    </span>
                  )}
                </div>
                {/* C19: редактор недель старта/конца для ААС */}
                <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                  <PopupNumber
                    label={`${phName} · старт нед`}
                    value={a.startWeek || 1}
                    min={1} max={Math.max(2, (a.endWeek || 12) - 1)} step={1}
                    suffix="нед"
                    onChange={(v: number) => {
                      const sw = Math.max(1, Math.min(v, (a.endWeek || 12) - 1));
                      uPharm({ aas: state.pharma.aas.map((x, xi) => xi === i ? { ...x, startWeek: sw } : x) });
                    }}
                  />
                  <PopupNumber
                    label={`${phName} · конец нед`}
                    value={a.endWeek || 12}
                    min={Math.min((a.startWeek || 1) + 1, 2)} max={52} step={1}
                    suffix="нед"
                    onChange={(v: number) => {
                      const ew = Math.max((a.startWeek || 1) + 1, Math.min(v, 52));
                      uPharm({ aas: state.pharma.aas.map((x, xi) => xi === i ? { ...x, endWeek: ew } : x) });
                    }}
                  />
                </div>
              </div>
              );
            })}
          </div>

          {/* Сопутствующие препараты */}
          <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
            {state.pharma.hasHCG && (
              <span style={{ fontSize: 9, padding:'4px 10px', borderRadius:8, background:'rgba(168,85,247,0.12)', border:'1px solid rgba(168,85,247,0.2)', color:'#c084fc', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
                💪 ХГЧ
              </span>
            )}
            {state.pharma.hasAI && (
              <span style={{ fontSize: 9, padding:'4px 10px', borderRadius:8, background:'rgba(245,158,11,0.12)', border:'1px solid rgba(245,158,11,0.2)', color:'#fbbf24', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
                ⚖️ АИ (ингибитор ароматазы)
              </span>
            )}
            {state.pharma.hasSERM && (
              <span style={{ fontSize: 9, padding:'4px 10px', borderRadius:8, background:'rgba(34,197,94,0.12)', border:'1px solid rgba(34,197,94,0.2)', color:'#4ade80', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
                🛡️ SERM
              </span>
            )}
            {state.pharma.hasCaber && (
              <span style={{ fontSize: 9, padding:'4px 10px', borderRadius:8, background:'rgba(99,102,241,0.12)', border:'1px solid rgba(99,102,241,0.2)', color:'#818cf8', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
                💤 Каберголин
              </span>
            )}
            {state.pharma.hasGH && (
              <span style={{ fontSize: 9, padding:'4px 10px', borderRadius:8, background:'rgba(59,130,246,0.12)', border:'1px solid rgba(59,130,246,0.2)', color:'#60a5fa', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
                📈 GH
              </span>
            )}
            {state.pharma.hasInsulin && (
              <span style={{ fontSize: 9, padding:'4px 10px', borderRadius:8, background:'rgba(245,158,11,0.12)', border:'1px solid rgba(245,158,11,0.2)', color:'#fbbf24', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
                💉 Инсулин
              </span>
            )}
            {state.pharma.hasSARMs && (
              <span style={{ fontSize: 9, padding:'4px 10px', borderRadius:8, background:'rgba(59,130,246,0.12)', border:'1px solid rgba(59,130,246,0.2)', color:'#60a5fa', fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
                🔬 SARMs
              </span>
            )}
          </div>
        </div>
      )}

      {/* Данные анализов — краткая сводка (не карточка ввода) */}
      {state.labs.fullPanel && (
        <div style={{ ...GLASS, padding: '6px 10px', marginBottom: 6 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text)', marginBottom: 3 }}>🧪 Анализы загружены</div>
          {labDerivedFields.length > 0 && (
            <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
              🤖 Авто-вывод: {labDerivedFields.length} полей (печень/ССС/почки/цели/противопоказания)
            </div>
          )}
        </div>
      )}

      {/* Проход 105: анализы главнее анкеты, но перекрытие видно и без бланка
          `fullPanel` — флаги могли прийти из истории анализов при загрузке профиля. */}
      {labOverrides.length > 0 && (
        <div style={{ ...GLASS, padding: '6px 10px', marginBottom: 6 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: '#fbbf24', marginBottom: 3 }}>
            ✍️ Анализы главнее анкеты — перекрыто {labOverrides.length}
          </div>
          <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.35 }}>
            {labOverrides.map(o => (
              <div key={o.field} data-lab-override={o.field}>
                • {o.title}: по анализам «{flagLevelRu(o.lab)}» ({o.marker} {o.value}, предел {o.limit}) — в анкете было «{flagLevelRu(o.manual)}»
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Проход 106: единица не указана — значение читается по величине, и об этом
          надо сказать вслух, потому что бланки расходятся (пг/мл против пмоль/л). */}
      {unitMissing.length > 0 && (
        <div data-lab-unit-missing style={{ ...GLASS, padding: '6px 10px', marginBottom: 6 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: '#fbbf24', marginBottom: 2 }}>
            ⚠ Единица не указана
          </div>
          <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.35 }}>
            {unitMissing.map(u => u.text).join(' · ')} — прочитано по величине. Выберите единицу
            в бланке анализов, иначе вердикт может быть противоположным (пг/мл против пмоль/л).
          </div>
        </div>
      )}

      {/* Проход 141: запись есть, но числа в ней нет. Пустое поле и поле с «повышен»
          расчёт видит одинаково — никак, — а человек видит заполненную ячейку. */}
      {unreadFields.length > 0 && (
        <div data-lab-unread style={{ ...GLASS, padding: '6px 10px', marginBottom: 6 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: '#fbbf24', marginBottom: 2 }}>
            ⚠ Запись без числа — {unreadFields.length}
          </div>
          <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.35 }}>
            {unreadFields.map(f => (
              <div key={f.key} data-lab-unread-field={f.key}>
                • {ruMarker(f.marker)} «{f.text}» — {f.hint}
              </div>
            ))}
            <div style={{ marginTop: 2 }}>
              Для расчёта такое поле — незаполненное (это не «в норме»). Впишите число,
              и показатель начнёт учитываться.
            </div>
          </div>
        </div>
      )}

      {/* Проход 131: граница вместо числа. «>1000» ферритина — не 1000, а «не меньше
          1000»; движок читает границу как число, чтобы анализ не исчезал молча. */}
      {boundNotes.length > 0 && (
        <div data-lab-bound-note style={{ ...GLASS, padding: '6px 10px', marginBottom: 6 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: '#fbbf24', marginBottom: 2 }}>
            ⚠ Граница вместо числа
          </div>
          <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.35 }}>
            {boundNotes.map(n => n.text).join(' · ')} — прочитано как само число, точного значения
            в бланке нет. Если лаборатория даёт точное — впишите его.
          </div>
        </div>
      )}

      {/* Проход 140: поле сохранено, но расчёт его не читает. «Нет записи» и
          «записано, но не прочитано» на экране неотличимы, а «нет шкалы» не значит
          «в норме» — поэтому называем такие поля вслух, с причиной. */}
      {unusedFields.length > 0 && (
        <div data-lab-unused style={{ ...GLASS, padding: '6px 10px', marginBottom: 6 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))', marginBottom: 2 }}>
            ℹ️ Сохранено, но в расчёт не входит — {unusedFields.length}
          </div>
          <div style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.35 }}>
            {unusedFields.map(f => (
              <div key={f.key} data-lab-unused-field={f.key}>
                • {ruMarker(f.marker)} — {f.reason}
              </div>
            ))}
            <div style={{ marginTop: 2 }}>
              Это не «в норме»: приложение не умеет судить об этих показателях по своей
              шкале. Решение по ним — за врачом.
            </div>
          </div>
        </div>
      )}

      {/* ── РИСК: механизм-ориентированная модель (TZ) ── */}
      {(() => {
        const tz = mapperRisk ?? result.tzSpecResult;
        const scoredSystems = result.risk.systems.filter(s => s.rawScore > 0);
        return tz && Array.isArray(tz.organs) ? (
          <div style={{ marginTop: 6 }}>
            {mapperRisk && (
              <div data-manual-risk style={{ fontSize: 9, color: '#a5b4fc', padding: '4px 8px', borderRadius: 6, background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.18)', marginBottom: 4, lineHeight: 1.4 }}>
                {mapperRisk.riskStatus === 'no_data'
                  ? '📝 Учтены ручные правки состава — риск не рассчитан (нет препаратов с известным механизмом)'
                  : `📝 Учтены ручные правки состава (попапы калькулятора) — ${mapperRisk.overallRaw}% → ${mapperRisk.overallAfter}%`}
              </div>
            )}
            <TzRiskCard
              tz={tz}
              before={result.overallRiskBefore}
              after={mapperRisk ? (mapperRisk.overallAfter ?? result.overallRiskAfter) : result.overallRiskAfter}
              peakWeek={result.peakWeek}
            />
          </div>
        ) : scoredSystems.length > 0 ? (
          <div style={{ marginTop: 6 }}>
            {/* Ветка старой системной модели (V7): механизм-модель ТЗ-28 не дала
                органов (нет препаратов с известными механизмами). Без подписи
                такие числа читались как результат основной модели. */}
            <div style={{ fontSize: 9, color: '#fbbf24', paddingLeft: 4, marginBottom: 3 }}>
              ⚠ Механизм-модель недоступна — показана старая системная модель (усл. ед. эвристики, не вероятность и не сверена с 28 механизмами)
            </div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text)', marginBottom: 2, paddingLeft: 4 }}>📊 Системный индекс (усл. ед., эвристика): {result.overallRiskBefore > 0 || result.overallRiskAfter > 0 ? <>{result.overallRiskBefore} → <span style={{ color: 'var(--text, #f8fafc)' }}>{result.overallRiskAfter}</span></> : 'сводный индекс не рассчитан (показаны оценки систем)'}</div>
            <div data-system-disclaimer style={{ fontSize: 9, color: 'var(--text-dim, rgba(248,250,252,0.68))', paddingLeft: 4, marginBottom: 4, lineHeight: 1.45 }}>Системный индекс — эвристика (усл. ед. 0–100), не вероятность события, не диагноз и не медицинская рекомендация; не валидирована. Не заменяет врача и анализы.</div>
            {scoredSystems.map(sys =>
              <div key={sys.id} style={{ ...GLASS, padding: '4px 10px', marginBottom: 3 }}>
                <MechanismView sys={sys} />
              </div>
            )}
          </div>
        ) : null;
      })()}

      {/* Пошаговая динамика риска по неделям курса. Движок её считал всегда
          (calculateTzSpecRiskTimeline → result.timeline), а компонент
          RiskTimelineChart никем не рендерился — график был мёртвым кодом. */}
      {isCalcCardVisible(viewMode, 'timeline') && result.timeline && result.timeline.length > 1 && (
        <div data-risk-timeline style={{ marginTop: 6 }}>
          <RiskTimelineChart timeline={result.timeline} />
        </div>
      )}

      <CalcMapperCard viewMode={viewMode} state={state} onStateChange={(n) => setState(n)} onRiskChange={setMapperRisk} onApply={(rec, removed) => {
        const subIds = rec.subs.map(s => s.substanceId);
        onApply({ level: rec.level, subs: subIds, removed, tzRec: rec });
      }} onOpenManualPicker={onOpenManualPicker} onOpenLabs={onOpenLabs} planResult={planResult} onResetEdits={onResetEdits} />

      {/* Д11 (P2): источник — ограничения ПО СОСТОЯНИЮ ЗДОРОВЬЯ (движок поддержки);
          противопоказания конкретных веществ — в блоке «Противопоказания» карточки подбора выше (дедуп по источнику). */}
      {result.contraindicationAlerts.length > 0 && (
        <div data-health-restrictions style={{ ...GLASS, padding: 8, marginTop: 6 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: '#fbbf24', marginBottom: 4 }}>⚠ Медицинские ограничения (по состоянию здоровья)</div>
          {result.contraindicationAlerts.map((a, i) => <div key={i} style={{ fontSize: 9, color: 'var(--text)', marginBottom: 2 }}>{a}</div>)}
          <div style={{ fontSize: 9, color:'rgba(255,255,255,0.72)', marginTop: 3, lineHeight: 1.4 }}>
            Противопоказания конкретных веществ — в блоке «Противопоказания» карточки подбора выше.
          </div>
        </div>
      )}
    </div>
  );
};

export default AutoCalculator;
