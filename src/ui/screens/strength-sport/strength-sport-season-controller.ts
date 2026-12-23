/**
 * strength-sport-season-controller.ts — состояние и обработчики сезона/экспорта
 * конструктора ТА/стронг (вынесено из StrengthSportConstructor.tsx без изменения поведения).
 */
import React from 'react';
import { ruCount, RU_BLOCKS } from '../../../engines/ru-plural';
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { printHtmlApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { copyText } from './clipboard';
import { buildStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-finalize.engine';
import { buildStrengthDigestWithHash } from '../../../engines/strength-sport/strength-sport-export';
import {
  exportPlanJson,
  importPlanJson,
  importPlanCsv,
  buildCoachPackageHtml,
} from '../../../engines/strength-sport/strength-sport-plan-io.engine';
import { syncStrengthAnnualToGeneral } from '../../../engines/strength-sport/strength-sport-annual-bridge';
import { buildAnnualMultiPeak } from '../../../engines/strength-sport/strength-sport-annual';
import { saveStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-storage';
import { buildAnnualFromSSCycles } from '../../../engines/strength-sport/strength-sport-ss-annual.engine';
import {
  recommendSeasonPlan,
  seasonInputSignature,
  seasonExtendTarget,
  widenSeasonHorizon,
  buildSeasonPlan,
  validateSeasonPeriodization,
  buildSeasonSummaryText,
  buildSeasonPrintHtml,
  buildSeasonIcs,
  saveSeasonPlan,
  loadSeasonPlan,
  type SSSeasonPlan,
} from '../../../engines/strength-sport/strength-sport-season-planner.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { minusDays, bodyweightCapabilityForInput, buildReadinessSafetySS } from './strength-sport-constructor-helpers';
import { useSsT } from './strength-sport-i18n';

export type StrengthSportSeasonControllerDeps = {
  plan: StrengthSportPlan | null;
  setPlan: (plan: StrengthSportPlan | null) => void;
  applyPlanSnapshot: (input: any, fallback?: { weeks?: number; days?: number }) => void;
  annual: any;
  setAnnual: (ann: any) => void;
  setStep: (s: any) => void;
  setMsg: (s: string) => void;
  clearMsgLater: (ms: number) => void;
  demoBlocked: boolean;
  annualSavedNow: (ann: any) => boolean;
  /** Читает оба годовых оверлея (TA/SM) из storage — вызывается из конструктора. */
  loadAnnualOverlays: () => { annualOverlay: any; annualOverlaySM: any };

  mode: StrengthSportInput['mode'];
  goal: StrengthSportInput['goal'];
  level: StrengthSportInput['level'];
  weeks: number;
  days: number;
  focus: StrengthSportInput['focus'];
  methodology: StrengthSportInput['methodology'];
  dupMode: StrengthSportInput['dupMode'];
  intensityTech: StrengthSportInput['intensityTech'];
  volumeWavePct: number;
  workMax: any;
  equipment: string[];
  injuries: any[];
  mobility: string[];
  sex: 'male' | 'female';
  bodyweight: number;
  age: number;
  startDate: string;
  competitionDate: string;
  meet2Date: string;
  meet3Date: string;
  sessionTime: 'morning' | 'evening';
  outsideEnabled: boolean;
  outside: any;
  acwr: any;
  hrv: any;
  cycleMode: 'faithful' | 'adapt';
  cycleConsent: boolean;
  taperWeeks: number;
  contest: any;
  contestStrategy: any;
  weakPoints: string[];
  rankedCycles: any[];
  annualCycleSel: string[] | null;
  femalePhaseMode: 'off' | 'calendar' | 'symptoms';
  femaleCycleStart: string;
  femaleCycleLen: number;
  femaleLutealPct: number;
  femaleSymptomPct: number;
  mastersVolPct: number;
  volumeWaveScope: 'all' | 'classics' | 'accessories';
  waveMode: 'all' | 'byLift';
  waveByLift: Record<'snatch' | 'cleanJerk' | 'squat' | 'pull', number>;
  wlCategoryKg: number;
  entryTotalKg: string;
  attemptsFromForecast: boolean | null;
  weightCutKg: string;
  beginnerReadiness: any;
  femaleScreen: any;
  savedCheckinScore: number | null;
  excludedExercises: string[];
  favoriteExercises: string[];
  allowExotic: boolean;
  avoidAxialLoad: boolean;
  tireFixedMass: boolean;
  bodyweightCapability: { pullUpsStrict?: number; dipsStrict?: number };
  sessionDurationCapMin: number | null;
  pedPhase: any;
  pedContested: boolean;
  pedSubstances: string[];
};

export function useStrengthSportSeasonController(deps: StrengthSportSeasonControllerDeps) {
  const { locale, L } = useSsT();
  const {
    plan,
    setPlan,
    applyPlanSnapshot,
    annual,
    setAnnual,
    setStep,
    setMsg,
    clearMsgLater,
    demoBlocked,
    annualSavedNow,
    loadAnnualOverlays,
    mode,
    goal,
    level,
    weeks,
    days,
    focus,
    methodology,
    dupMode,
    intensityTech,
    volumeWavePct,
    workMax,
    equipment,
    injuries,
    mobility,
    sex,
    bodyweight,
    age,
    startDate,
    competitionDate,
    meet2Date,
    meet3Date,
    sessionTime,
    outsideEnabled,
    outside,
    acwr,
    hrv,
    cycleMode,
    cycleConsent,
    taperWeeks,
    contest,
    contestStrategy,
    weakPoints,
    rankedCycles,
    annualCycleSel,
    femalePhaseMode,
    femaleCycleStart,
    femaleCycleLen,
    femaleLutealPct,
    femaleSymptomPct,
    mastersVolPct,
    volumeWaveScope,
    waveMode,
    waveByLift,
    wlCategoryKg,
    entryTotalKg,
    attemptsFromForecast,
    weightCutKg,
    beginnerReadiness,
    femaleScreen,
    savedCheckinScore,
    excludedExercises,
    favoriteExercises,
    allowExotic,
    avoidAxialLoad,
    tireFixedMass,
    bodyweightCapability,
    sessionDurationCapMin,
    pedPhase,
    pedContested,
    pedSubstances,
  } = deps;

  // PRO-планировщик сезона: пресет + рассчитанный сезон (блоки/фазы/циклы).
  // Персист: последний сезон и пресет переживают перемонтирование.
  const initialSeason = React.useMemo(() => {
    try {
      return loadSeasonPlan();
    } catch {
      return null;
    }
  }, []);
  const [seasonPresetId, setSeasonPresetId] = React.useState<string>(initialSeason?.presetId || '');
  const [seasonPlan, setSeasonPlan] = React.useState<SSSeasonPlan | null>(initialSeason);
  // Горизонт сезона (4–52) отдельно от слайдера мезоцикла (2–16): кнопка
  // «расширить горизонт» не должна писать 26 в поле, которое обрежет builder.
  const [seasonHorizon, setSeasonHorizon] = React.useState<number | null>(initialSeason?.requestedWeeks ?? null);
  // По-блочные цели (нед на фазу пресета); null = пропорционально горизонту.
  const [seasonBlockWeeks, setSeasonBlockWeeks] = React.useState<number[] | null>(null);

  // Длина межсезонья/перехода сезона 2 пиков. Раньше в UI стояли readOnly-заглушки
  // «4»/«2», а сборка брала хардкод — вход выглядел живым, но не делал ничего.
  const [seasonGppWeeks, setSeasonGppWeeks] = React.useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('he_ss_season_gpp'));
      return Number.isFinite(v) && v >= 2 && v <= 8 ? v : 4;
    } catch {
      return 4;
    }
  });
  const [seasonTransWeeks, setSeasonTransWeeks] = React.useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('he_ss_season_trans'));
      return Number.isFinite(v) && v >= 1 && v <= 4 ? v : 2;
    } catch {
      return 2;
    }
  });
  React.useEffect(() => {
    try {
      localStorage.setItem('he_ss_season_gpp', String(seasonGppWeeks));
    } catch {}
  }, [seasonGppWeeks]);
  React.useEffect(() => {
    try {
      localStorage.setItem('he_ss_season_trans', String(seasonTransWeeks));
    } catch {}
  }, [seasonTransWeeks]);

  /** Минимальный зазор между стартами сезона: 6 нед блока + переход (как в мультистарте). */
  const seasonMeetMinGapDays = 6 * 7 + Math.max(1, Math.min(4, seasonTransWeeks)) * 7;
  /** Общая проверка дат стартов (мультистарт и «Сезон 2 пика»): пересечение/минимальный зазор. */
  const seasonMeetDatesError = (dates: string[]): string | null => {
    const sorted = Array.from(new Set(dates.filter((s) => isIsoDate(s)))).sort();
    for (let i = 1; i < sorted.length; i++) {
      const prev = parseLocalIsoDate(sorted[i - 1]);
      const next = parseLocalIsoDate(sorted[i]);
      if (!prev || !next) continue;
      const diff = Math.round((next.getTime() - prev.getTime()) / 86400000);
      if (diff < seasonMeetMinGapDays) {
        return L(
          `⚠ Даты стартов пересекаются: минимум ${seasonMeetMinGapDays} дн между стартами (6 нед блока + переход ${seasonTransWeeks} нед)`,
          `⚠ Meet dates overlap: minimum ${seasonMeetMinGapDays} days between meets (6-wk block + ${seasonTransWeeks}-wk transition)`,
        );
      }
    }
    return null;
  };

  /** P1 (ревью): единый набор полей профиля/готовности для альтернативных путей сборки
   * (сезон 2 пика, мультистарт, год из циклов, сезон PRO): исключения, предпочтения,
   * готовность, ПЭД-контекст без доз — те же, что у основной сборки. */
  const ssProfileSafetyPatch = () => ({
    excludedExercises: excludedExercises.length ? [...excludedExercises] : undefined,
    favoriteExercises: favoriteExercises.length ? [...favoriteExercises] : undefined,
    allowExotic: allowExotic || undefined,
    avoidAxialLoad: avoidAxialLoad || undefined,
    tireFixedMass: tireFixedMass || undefined,
    bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability),
    ...(sessionDurationCapMin != null &&
    Number.isFinite(Number(sessionDurationCapMin)) &&
    Number(sessionDurationCapMin) > 0
      ? { sessionDurationCapMin: Math.round(Number(sessionDurationCapMin)) }
      : {}),
    checkinScore: savedCheckinScore ?? undefined,
    readinessSafety: buildReadinessSafetySS(),
    hrvZone: (hrv as any)?.zone || undefined,
    ...(pedPhase !== 'unknown' || pedContested ? { pedContext: { phase: pedPhase, contested: pedContested } } : {}),
    ...(pedSubstances.length ? { peds: pedSubstances } : {}),
  });

  const handleBuildSeason = () => {
    try {
      if (!plan) {
        setMsg(
          L(
            '⛔ Сначала соберите план — сезон строится от текущего блока',
            '⛔ Build a plan first — the season is built from the current block',
          ),
        );
        clearMsgLater(2400);
        return;
      }
      // P0-6: «Сезон 2 пика» строит второй блок mode:'strongman' — для ТА он подмешивал бы стронг.
      if (plan.mode !== 'strongman') {
        setMsg(
          L(
            '⛔ «Сезон 2 пика» доступен только для стронга — для ТА используйте «Год из циклов» / «Профессиональный сезон»',
            '⛔ “2-peak season” is available only for strongman — for weightlifting use “Year from cycles” / “Pro season”',
          ),
        );
        clearMsgLater(3000);
        return;
      }
      if (competitionDate && !isIsoDate(competitionDate)) {
        setMsg(L('⚠ Дата пика некорректна (ожидается YYYY-MM-DD)', '⚠ Peak date is invalid (expected YYYY-MM-DD)'));
        clearMsgLater(3000);
        return;
      }
      if (meet2Date && !isIsoDate(meet2Date)) {
        setMsg(
          L(
            '⚠ Дата 2-го старта некорректна (ожидается YYYY-MM-DD)',
            '⚠ 2nd meet date is invalid (expected YYYY-MM-DD)',
          ),
        );
        clearMsgLater(3000);
        return;
      }
      const d1 = isIsoDate(competitionDate) ? competitionDate : localIsoDate(new Date(Date.now() + 60 * 86400000));
      const base1 = parseLocalIsoDate(d1);
      const plus150 = base1 ? new Date(base1.getTime()) : new Date(Date.now() + 60 * 86400000);
      plus150.setDate(plus150.getDate() + 150);
      const d2 = isIsoDate(meet2Date) ? meet2Date : localIsoDate(plus150);
      // Даты стартов: второй позже первого и не ближе минимального зазора
      // (те же 6 нед блока + переход, что в мультистарте).
      if (d2 <= d1) {
        setMsg(
          L(
            '⚠ Даты стартов пересекаются: дата 2-го старта должна быть позже даты пика',
            '⚠ Meet dates overlap: the 2nd meet date must be later than the peak date',
          ),
        );
        clearMsgLater(3400);
        return;
      }
      const meetDatesErr = seasonMeetDatesError([d1, d2]);
      if (meetDatesErr) {
        setMsg(meetDatesErr);
        clearMsgLater(3400);
        return;
      }
      // Второй блок строится назад от даты 2-го старта (последняя неделя подходит к d2).
      const rawStart2 = minusDays(d2, 6 * 7 - 1);
      const start2 = rawStart2;
      const raw2 = buildStrengthSportPlan({
        mode: 'strongman',
        goal: 'peaking',
        level,
        weeks: 6,
        daysPerWeek: days,
        workMax,
        focus,
        methodology,
        dupMode,
        intensityTech,
        volumeWavePct,
        outsideLoad: outsideEnabled ? outside : null,
        equipment,
        injuries,
        mobilityRestrictions: mobility as any,
        sex,
        bodyweight,
        age,
        beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
        femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
        femalePhaseMode,
        femaleCycleStartDate: femaleCycleStart || undefined,
        femaleCycleLengthDays: femaleCycleLen,
        femaleLutealVolumePct: femaleLutealPct,
        femaleSymptomVolumePct: femaleSymptomPct || undefined,
        mastersVolumePct: mastersVolPct || undefined,
        volumeWaveScope,
        volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
        wlCategoryKg: wlCategoryKg || undefined,
        entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
        attemptsFromForecast: attemptsFromForecast || undefined,
        competitionDate: d2,
        startDate: start2,
        weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
        sessionTime,
        acwr: acwr as any,
        weakPoints: weakPoints.length ? weakPoints : undefined,
        contest,
        contestStrategy,
        ...ssProfileSafetyPatch(),
      } as any);
      const p2 = finalizeStrengthSportPlan(raw2);
      const ann2 = buildAnnualMultiPeak([plan, p2], {
        competitions: [{ date: d1 }, { date: d2 }],
        gppWeeks: seasonGppWeeks,
        transitionWeeks: seasonTransWeeks,
      });
      // Сначала сохраняем SS-год; мост в общий год — только после успешной записи.
      const saved = annualSavedNow(ann2);
      if (!saved) {
        setMsg(
          L(
            '⚠ Год не сохранён — нет места в хранилище (сезон 2 пика пропадёт при перезагрузке)',
            '⚠ Year not saved — no storage space (the 2-peak season will be lost on reload)',
          ),
        );
        clearMsgLater(4200);
        return;
      }
      setAnnual(ann2);
      let sync: { ok: boolean; note?: string };
      try {
        sync = syncStrengthAnnualToGeneral(ann2);
      } catch (e) {
        sync = { ok: false, note: e instanceof Error ? e.message : String(e) };
      }
      setMsg(
        sync.ok
          ? L(
              `✦ Сезон 2 пика собран (GPP ${seasonGppWeeks}н · переход ${seasonTransWeeks}н)${sync.note ? ` · ${sync.note}` : ''}`,
              `✦ 2-peak season built (GPP ${seasonGppWeeks}w · transition ${seasonTransWeeks}w)${sync.note ? ` · ${sync.note}` : ''}`,
            )
          : L(
              `⚠ Сезон 2 пика собран, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`,
              `⚠ 2-peak season built, but not synced with the general plan: ${sync.note || 'unknown'}`,
            ),
      );
      clearMsgLater(sync.ok ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS season]', m);
      } catch {}
      // Guard: якорь `setMsg(\`⛔ Сезон не собран` проверяется source-guard'ом
      // (strongman-audit-2026-10-ui); сообщение оставлено в RU как есть.
      setMsg(`⛔ Сезон не собран: ${m}`);
      clearMsgLater(3400);
    }
  };

  // P1-3: мультистарт 2–3 стартов — сезон из GPP + пиковых блоков с датами стартов.
  const handleBuildMultiMeet = () => {
    try {
      if (!plan) {
        setMsg(
          L(
            '⛔ Сначала соберите план — мультистарт строится от текущего блока',
            '⛔ Build a plan first — the multi-meet season is built from the current block',
          ),
        );
        clearMsgLater(2400);
        return;
      }
      const dates = Array.from(
        new Set([competitionDate, meet2Date, meet3Date].map((s) => String(s || '').trim()).filter((s) => isIsoDate(s))),
      ).sort();
      if (dates.length < 2) {
        setMsg(L('⚠ Укажите дату 2-го старта (YYYY-MM-DD)', '⚠ Specify the 2nd meet date (YYYY-MM-DD)'));
        clearMsgLater(2400);
        return;
      }
      const datesErr = seasonMeetDatesError(dates);
      if (datesErr) {
        setMsg(datesErr);
        clearMsgLater(3400);
        return;
      }
      // Последняя неделя (6) подходит к дате старта: блок начинается за 41 день до старта
      // (6 недель минус 1 день до даты старта).
      const plans = dates.map((date) => {
        const blockStart = minusDays(date, 6 * 7 - 1);
        const built = buildStrengthSportPlan({
          mode: plan.mode,
          goal: 'peaking',
          level,
          weeks: 6,
          daysPerWeek: days,
          workMax,
          focus,
          methodology,
          dupMode,
          intensityTech,
          volumeWavePct,
          outsideLoad: outsideEnabled ? outside : null,
          equipment,
          injuries,
          mobilityRestrictions: mobility as any,
          sex,
          bodyweight,
          age,
          beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
          femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
          femalePhaseMode,
          femaleCycleStartDate: femaleCycleStart || undefined,
          femaleCycleLengthDays: femaleCycleLen,
          femaleLutealVolumePct: femaleLutealPct,
          femaleSymptomVolumePct: femaleSymptomPct || undefined,
          mastersVolumePct: mastersVolPct || undefined,
          volumeWaveScope,
          volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
          wlCategoryKg: wlCategoryKg || undefined,
          entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
          attemptsFromForecast: attemptsFromForecast || undefined,
          competitionDate: date,
          startDate: blockStart,
          weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
          sessionTime,
          acwr: acwr as any,
          weakPoints: weakPoints.length ? weakPoints : undefined,
          contest: plan.mode === 'strongman' ? contest : undefined,
          contestStrategy,
          ...ssProfileSafetyPatch(),
        } as any);
        return finalizeStrengthSportPlan(built);
      });
      const ann = buildAnnualMultiPeak(plans, {
        competitions: dates.map((date) => ({ date })),
        gppWeeks: seasonGppWeeks,
        transitionWeeks: seasonTransWeeks,
      });
      // Сначала сохраняем SS-год; мост в общий год — только после успешной записи.
      const saved = annualSavedNow(ann);
      if (!saved) {
        setMsg(
          L(
            '⚠ Год не сохранён — нет места в хранилище (мультистарт пропадёт при перезагрузке)',
            '⚠ Year not saved — no storage space (the multi-meet will be lost on reload)',
          ),
        );
        clearMsgLater(4200);
        return;
      }
      setAnnual(ann);
      let sync: { ok: boolean; note?: string };
      try {
        sync = syncStrengthAnnualToGeneral(ann);
      } catch (e) {
        sync = { ok: false, note: e instanceof Error ? e.message : String(e) };
      }
      setMsg(
        sync.ok
          ? L(
              `✦ Мультистарт собран: ${dates.length} старта · ${ann.totalWeeks} нед (GPP ${seasonGppWeeks}н · переход ${seasonTransWeeks}н)${sync.note ? ` · ${sync.note}` : ''}`,
              `✦ Multi-meet built: ${dates.length} meets · ${ann.totalWeeks} wks (GPP ${seasonGppWeeks}w · transition ${seasonTransWeeks}w)${sync.note ? ` · ${sync.note}` : ''}`,
            )
          : L(
              `⚠ Мультистарт собран, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`,
              `⚠ Multi-meet built, but not synced with the general plan: ${sync.note || 'unknown'}`,
            ),
      );
      clearMsgLater(sync.ok ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS multi-meet]', m);
      } catch {}
      setMsg(L(`⛔ Мультистарт не собран: ${m}`, `⛔ Multi-meet not built: ${m}`));
      clearMsgLater(3400);
    }
  };

  // P1-9: экспорт плана в JSON-файл через core/apk-share (native — Documents+Share).
  const handleExportJson = async () => {
    if (!plan) return;
    try {
      const json = exportPlanJson(plan);
      const out = await saveTextFileApk(`strength-plan-${plan.id}.json`, json, 'application/json');
      setMsg(out === 'failed' ? L('⚠ JSON не сохранён', '⚠ JSON not saved') : L('JSON сохранён', 'JSON saved'));
    } catch {
      setMsg(L('⚠ JSON не сохранён', '⚠ JSON not saved'));
    }
    clearMsgLater(2200);
  };

  // P1-9: импорт плана JSON/CSV из файла → setPlan + сохранение.
  const handleImportPlanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      let text = '';
      if (typeof (file as any).text === 'function') {
        text = await (file as any).text();
      } else {
        text = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ''));
          fr.onerror = () => reject(fr.error || new Error('read failed'));
          fr.readAsText(file);
        });
      }
      const name = String(file.name || '');
      const isCsv =
        /\.csv$/i.test(name) ||
        !String(text || '')
          .trim()
          .startsWith('{');
      const res = isCsv ? importPlanCsv(text, { mode: (plan?.mode ?? mode) as any }) : importPlanJson(text);
      if (res.ok) {
        setPlan(res.plan);
        const saved = saveStrengthSportPlan(res.plan);
        // Импортированный план синхронизирует мастер (mode/ПМ/снапшот), а не только план-вью.
        try {
          applyPlanSnapshot(res.plan);
        } catch {}
        if (res.warnings?.length) {
          try {
            console.info('[SS import]', res.warnings.join(' | '));
          } catch {}
        }
        const warnNote = res.warnings?.length ? ` · ⚠ ${res.warnings.join('; ')}` : '';
        setMsg(
          saved
            ? L(`План импортирован${warnNote}`, `Plan imported${warnNote}`)
            : L(`⚠ Импортирован, но не сохранён${warnNote}`, `⚠ Imported, but not saved${warnNote}`),
        );
        setStep('plan');
      } else {
        setMsg(
          L(
            '⚠ ' + (res.error.startsWith('Импорт') ? res.error : 'Импорт: ' + res.error),
            '⚠ ' + (res.error.startsWith('Импорт') ? res.error : 'Import: ' + res.error),
          ),
        );
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      setMsg(L('⚠ Импорт: ' + m, '⚠ Import: ' + m));
    }
    clearMsgLater(3200);
    try {
      input.value = '';
    } catch {}
  };

  // P1-9: «пакет тренеру» — печать HTML с блоком заявок через core/apk-share.
  const handleCoachPackage = async () => {
    if (demoBlocked) {
      setMsg(
        L(
          '⚠ Подтвердите демо-веса — план на placeholder-базе',
          '⚠ Confirm the demo weights — the plan is on a placeholder base',
        ),
      );
      clearMsgLater(2400);
      return;
    }
    if (!plan) return;
    try {
      const html = buildCoachPackageHtml(plan);
      const out = await printHtmlApk(html, `coach-package-${plan.id}.html`, buildStrengthDigestWithHash(plan));
      setMsg(
        out === 'failed'
          ? L('⚠ Не удалось открыть пакет тренеру', '⚠ Failed to open the coach package')
          : out === 'saved'
            ? L('Пакет тренеру готов к печати', 'The coach package is ready to print')
            : shareOutcomeLabel(out, locale),
      );
    } catch {
      setMsg(L('⚠ Не удалось открыть пакет тренеру', '⚠ Failed to open the coach package'));
    }
    clearMsgLater(2400);
  };

  const handleBuildAnnualFromCycles = () => {
    try {
      const avail = rankedCycles.filter((r) => !r.blocked);
      const picked =
        annualCycleSel && annualCycleSel.length
          ? annualCycleSel.filter((id) => avail.some((r) => r.cycle.meta.id === id))
          : avail.slice(0, 3).map((r) => r.cycle.meta.id);
      if (!picked.length) {
        setMsg(L('⚠ Нет доступных циклов', '⚠ No available cycles'));
        clearMsgLater(1800);
        return;
      }
      const base: any = {
        mode,
        goal,
        level,
        workMax,
        equipment,
        injuries,
        mobilityRestrictions: mobility,
        sex,
        bodyweight,
        age,
        cycleConsent,
        methodology,
        dupMode,
        intensityTech,
        outsideLoad: outsideEnabled ? outside : null,
        acwr: acwr as any,
        weakPoints: weakPoints.length ? weakPoints : undefined,
        contest: mode === 'strongman' ? contest : undefined,
        contestStrategy: mode === 'strongman' ? contestStrategy : undefined,
        startDate,
        ...ssProfileSafetyPatch(),
      };
      // Overlay читает UI (движок детерминирован: одинаковый вход → одинаковый год).
      let annualOverlay = null as any;
      let annualOverlaySM = null as any;
      try {
        const overlays = loadAnnualOverlays();
        annualOverlay = overlays.annualOverlay;
        annualOverlaySM = overlays.annualOverlaySM;
      } catch {
        /* storage недоступен — год без overlay */
      }
      const ann3 = buildAnnualFromSSCycles(picked, base, {
        cycleMode,
        competitionDate: competitionDate || undefined,
        taperWeeks,
        annualOverlay,
        annualOverlaySM,
      });
      const saved = annualSavedNow(ann3);
      if (!saved) {
        setMsg(
          L(
            '⚠ Год из циклов собран, но НЕ сохранён (нет места в хранилище) — пропадёт при перезагрузке',
            '⚠ Year from cycles built, but NOT saved (no storage space) — it will be lost on reload',
          ),
        );
        clearMsgLater(4600);
        return;
      }
      setAnnual(ann3);
      // Исключение моста после успешного setAnnual не должно выглядеть как «год не собран» (⛔).
      let sync: { ok: boolean; note?: string };
      try {
        sync = syncStrengthAnnualToGeneral(ann3);
      } catch (syncErr) {
        sync = { ok: false, note: syncErr instanceof Error ? syncErr.message : String(syncErr) };
      }
      setMsg(
        sync.ok
          ? L(
              `✦ Год из циклов: ${ruCount(picked.length, RU_BLOCKS)} (${ann3.totalWeeks}нед)${sync.note ? ` · ${sync.note}` : ''}`,
              `✦ Year from cycles: ${picked.length} ${picked.length === 1 ? 'block' : 'blocks'} (${ann3.totalWeeks}wks)${sync.note ? ` · ${sync.note}` : ''}`,
            )
          : L(
              `⚠ Год собран, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`,
              `⚠ Year built, but not synced with the general plan: ${sync.note || 'unknown'}`,
            ),
      );
      clearMsgLater(sync.ok ? 2200 : 3800);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS annual-from-cycles]', m);
      } catch {}
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  const seasonModeLabel =
    mode === 'weightlifting'
      ? L('Тяжёлая атлетика', 'Weightlifting')
      : mode === 'strongman'
        ? L('Силовой экстрим', 'Strongman')
        : L('Гибрид', 'Hybrid');
  /** Единый вход сезона: планировщик, скорость «рассчитать/собрать» и stale-детект. */
  const seasonInputNow = React.useMemo(
    () => ({
      mode: mode as any,
      level,
      daysPerWeek: days,
      // Горизонт сезона: max(слайдер мезоцикла 2–16, явный горизонт 8–52).
      // Меньше мезоцикла сезон не строим — иначе «сезон 8» собирался бы при
      // 16-недельном мезоцикле.
      weeks: Math.max(weeks, seasonHorizon ?? 0),
      blockWeeks: seasonBlockWeeks || undefined,
      goal,
      competitionDate: competitionDate || undefined,
      startDate,
      equipment,
      age,
      presetId: seasonPresetId || undefined,
      cycleConsent,
      weakPoints: weakPoints.length ? (weakPoints as any) : undefined,
    }),
    [
      mode,
      level,
      days,
      weeks,
      seasonHorizon,
      seasonBlockWeeks,
      goal,
      competitionDate,
      equipment,
      age,
      seasonPresetId,
      cycleConsent,
      weakPoints,
    ],
  );
  const seasonSigNow = React.useMemo(() => {
    try {
      return seasonInputSignature(seasonInputNow);
    } catch {
      return '';
    }
  }, [seasonInputNow]);

  /** PRO-волна: единый вход сборки сезона (тот же набор полей, что «Год из циклов»). */
  const ssSeasonBase = (): any => ({
    mode,
    goal,
    level,
    workMax,
    equipment,
    injuries,
    mobilityRestrictions: mobility,
    sex,
    bodyweight,
    age,
    cycleConsent,
    methodology,
    dupMode,
    intensityTech,
    outsideLoad: outsideEnabled ? outside : null,
    acwr: acwr as any,
    weakPoints: weakPoints.length ? weakPoints : undefined,
    contest: mode === 'strongman' ? contest : undefined,
    contestStrategy: mode === 'strongman' ? contestStrategy : undefined,
    startDate,
    ...ssProfileSafetyPatch(),
  });

  /** Рассчитать сезон (фазы → циклы) без записи — превью для пользователя. */
  const handleRecommendSeason = () => {
    try {
      // Пересчёт идёт от текущего горизонта сезона (контрол 4-52 или слайдер
      // мезоцикла); сам горизонт не сбрасываем — им управляет пользователь.
      const season = recommendSeasonPlan(seasonInputNow);
      setSeasonPlan(season);
      const saved = saveSeasonPlan(season);
      setMsg(
        saved
          ? L(
              `🧭 Сезон рассчитан: ${ruCount(season.blocks.length, RU_BLOCKS)} · ${season.totalWeeks} нед`,
              `🧭 Season calculated: ${season.blocks.length} ${season.blocks.length === 1 ? 'block' : 'blocks'} · ${season.totalWeeks} wks`,
            )
          : L(
              `🧭 Сезон рассчитан: ${ruCount(season.blocks.length, RU_BLOCKS)} · ${season.totalWeeks} нед · ⚠ НЕ сохранён (нет места в хранилище)`,
              `🧭 Season calculated: ${season.blocks.length} ${season.blocks.length === 1 ? 'block' : 'blocks'} · ${season.totalWeeks} wks · ⚠ NOT saved (no storage space)`,
            ),
      );
      clearMsgLater(saved ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  /**
   * Расширить горизонт до фактической длины сезона (24 → 26 нед).
   *
   * Блоки НЕ пересобираются (`widenSeasonHorizon`): повторный `recommendSeasonPlan`
   * с неделями = totalWeeks подбирал бы циклы заново и дрейфовал (22 → 24 → 24),
   * то есть кнопка меняла бы сам сезон, а не горизонт. Горизонт мастера
   * синхронизируется с фактической длиной, чтобы вход сезона и stale-детект
   * оставались согласованными.
   */
  const handleExtendSeason = () => {
    const target = seasonExtendTarget(seasonPlan);
    if (!seasonPlan || target == null) return;
    try {
      const prevHorizon = seasonPlan.requestedWeeks;
      const widened = widenSeasonHorizon(seasonPlan);
      if (!widened) return;
      // Горизонт сезона — отдельный стейт: слайдер мезоцикла (2–16) не трогаем.
      setSeasonHorizon(target);
      const next = { ...widened, inputSig: seasonInputSignature({ ...seasonInputNow, weeks: target }) };
      setSeasonPlan(next);
      const saved = saveSeasonPlan(next);
      setMsg(
        saved
          ? L(
              `🧭 Горизонт расширен: ${prevHorizon} → ${next.totalWeeks} нед`,
              `🧭 Horizon extended: ${prevHorizon} → ${next.totalWeeks} wks`,
            )
          : L(
              `🧭 Горизонт расширен: ${prevHorizon} → ${next.totalWeeks} нед · ⚠ НЕ сохранён (нет места в хранилище)`,
              `🧭 Horizon extended: ${prevHorizon} → ${next.totalWeeks} wks · ⚠ NOT saved (no storage space)`,
            ),
      );
      clearMsgLater(saved ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  /** Собрать сезон: AnnualSS с кросс-мезо прогрессией ПМ + методическая валидация. */
  // Сезон устарел, если сигнатура входа не совпадает (или её нет у старого персиста):
  // сборка устаревшего сезона заблокирована до «Рассчитать сезон».
  const seasonStale = !!seasonPlan && !!seasonSigNow && seasonPlan.inputSig !== seasonSigNow;
  const handleBuildSeasonPro = () => {
    try {
      if (seasonStale) {
        setMsg(
          L(
            '⛔ Параметры изменились — нажмите «Рассчитать сезон», чтобы обновить сезон перед сборкой',
            '⛔ Parameters changed — press “Calculate season” to refresh the season before building',
          ),
        );
        clearMsgLater(3600);
        return;
      }
      const season = seasonPlan || recommendSeasonPlan(seasonInputNow);
      const v = validateSeasonPeriodization(season);
      const ann = buildSeasonPlan(season, { ...ssSeasonBase(), weeks: season.totalWeeks } as StrengthSportInput, {
        cycleMode,
        competitionDate: competitionDate || undefined,
        taperWeeks,
      });
      const annualSaved = annualSavedNow(ann);
      if (annualSaved) setAnnual(ann);
      const seasonSaved = saveSeasonPlan(season);
      // Мост в общий год имеет смысл только когда SS-год реально записан.
      let sync: { ok: boolean; note?: string };
      if (annualSaved) {
        try {
          sync = syncStrengthAnnualToGeneral(ann);
        } catch (syncErr) {
          sync = { ok: false, note: syncErr instanceof Error ? syncErr.message : String(syncErr) };
        }
      } else {
        sync = { ok: false, note: L('год не сохранён', 'year not saved') };
      }
      setSeasonPlan(season);
      const saveProblems: string[] = [];
      if (!annualSaved) saveProblems.push(L('год', 'year'));
      if (!seasonSaved) saveProblems.push(L('сезон-план', 'season plan'));
      const saveNote = saveProblems.length
        ? L(
            ` · ⚠ НЕ сохранено: ${saveProblems.join(', ')} (нет места в хранилище)`,
            ` · ⚠ NOT saved: ${saveProblems.join(', ')} (no storage space)`,
          )
        : '';
      setMsg(
        L(
          `✦ Сезон собран: ${ruCount(ann.blocks.length, RU_BLOCKS)} · ${ann.totalWeeks} нед${v.warnings.length ? ` · ⚠ ${v.warnings.length}` : ''}${sync.ok ? (sync.note ? ` · ${sync.note}` : '') : ` · ⚠ ${sync.note || 'не синхронизирован с общим планом'}`}${saveNote}`,
          `✦ Season built: ${ann.blocks.length} ${ann.blocks.length === 1 ? 'block' : 'blocks'} · ${ann.totalWeeks} wks${v.warnings.length ? ` · ⚠ ${v.warnings.length}` : ''}${sync.ok ? (sync.note ? ` · ${sync.note}` : '') : ` · ⚠ ${sync.note || 'not synced with the general plan'}`}${saveNote}`,
        ),
      );
      clearMsgLater(!sync.ok || v.warnings.length || saveProblems.length ? 4200 : 3200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS season-pro]', m);
      } catch {}
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  /** Копировать сводку сезона (для тренера/дневника). */
  const handleCopySeason = async () => {
    if (!seasonPlan) return;
    try {
      const txt = buildSeasonSummaryText(seasonPlan, {
        modeLabel: seasonModeLabel,
        competitionDate: competitionDate || undefined,
      });
      const ok = await copyText(txt);
      setMsg(
        ok
          ? L('📋 Сводка сезона скопирована', '📋 Season summary copied')
          : L('⚠ Не удалось скопировать', '⚠ Failed to copy'),
      );
    } catch {
      setMsg(L('⚠ Не удалось скопировать', '⚠ Failed to copy'));
    }
    clearMsgLater(2200);
  };

  /** Печать сводки сезона (HTML, XSS-esc внутри движка). */
  const handlePrintSeason = async () => {
    if (!seasonPlan) return;
    try {
      const html = buildSeasonPrintHtml(seasonPlan, {
        modeLabel: seasonModeLabel,
        competitionDate: competitionDate || undefined,
        startDate,
      });
      const summary = buildSeasonSummaryText(seasonPlan, {
        modeLabel: seasonModeLabel,
        competitionDate: competitionDate || undefined,
      });
      const out = await printHtmlApk(html, `ss-season-${localIsoDate()}.html`, summary);
      setMsg(
        out === 'failed'
          ? L('⚠ Не удалось открыть печать', '⚠ Failed to open print')
          : out === 'saved'
            ? L('🖨 Печать сезона готова', '🖨 Season print is ready')
            : shareOutcomeLabel(out, locale),
      );
    } catch {
      setMsg(L('⚠ Не удалось открыть печать', '⚠ Failed to open print'));
    }
    clearMsgLater(2400);
  };

  /** Календарь сезона .ics (блоки + соревнование). */
  const handleSeasonIcs = async () => {
    if (!seasonPlan) return;
    try {
      const ics = buildSeasonIcs(seasonPlan, {
        startDate,
        competitionDate: competitionDate || undefined,
        modeLabel: seasonModeLabel,
      });
      if (!ics) {
        setMsg(L('⚠ Нет даты старта для календаря', '⚠ No start date for the calendar'));
        clearMsgLater(2400);
        return;
      }
      const out = await saveTextFileApk(`ss-season-${localIsoDate()}.ics`, ics, 'text/calendar;charset=utf-8');
      setMsg(
        out === 'failed'
          ? L('⚠ Не удалось выгрузить календарь', '⚠ Failed to export the calendar')
          : L('📅 Календарь сезона выгружен', '📅 Season calendar exported'),
      );
    } catch {
      setMsg(L('⚠ Не удалось выгрузить календарь', '⚠ Failed to export the calendar'));
    }
    clearMsgLater(2400);
  };

  /** Год, собранный ИМЕННО из текущего плана сезона (сверка по циклам блоков) —
   *  только тогда кнопки «открыть блок» указывают на правильные планы. */
  const seasonAnnual = React.useMemo(() => {
    if (!annual || !seasonPlan) return null;
    if (!Array.isArray(annual.blocks) || annual.blocks.length !== seasonPlan.blocks.length) return null;
    for (let i = 0; i < annual.blocks.length; i++) {
      const cid = annual.blocks[i]?.plan?.inputSnapshot?.cycleId;
      if (cid && cid !== seasonPlan.blocks[i].cycleId) return null;
    }
    return annual;
  }, [annual, seasonPlan]);

  /**
   * Кнопка «расширить горизонт»: только когда сезон длиннее горизонта (≤52 нед),
   * сигнатура сезона не устарела (иначе расширение «мылило» бы stale-баннер)
   * и горизонт не задан календарём старта (там горизонт = недели до старта).
   */
  const seasonExtendTo =
    seasonPlan &&
    (!seasonPlan.inputSig || !seasonSigNow || seasonPlan.inputSig === seasonSigNow) &&
    !(competitionDate && startDate)
      ? seasonExtendTarget(seasonPlan)
      : null;
  /** Опции горизонта: текущее значение всегда видно, даже если оно не кратно 4. */
  const seasonHorizonOptions = React.useMemo(() => {
    const base = [8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52];
    const nums = seasonHorizon != null ? Array.from(new Set([...base, seasonHorizon])).sort((a, b) => a - b) : base;
    return [
      {
        id: 'auto',
        label: L(`Авто (${weeks} нед)`, `Auto (${weeks} wks)`),
        desc: L('как слайдер мезоцикла', 'same as the mesocycle slider'),
      },
      ...nums.map((n) => ({
        id: String(n),
        label: L(`${n} нед`, `${n} wks`),
        desc: n > 16 ? L('длинный сезон', 'long season') : '',
      })),
    ];
  }, [seasonHorizon, weeks, L]);

  /** Открыть собранный блок сезона как активный план (замкнуть контур «сезон → план»). */
  const handleOpenSeasonBlock = (idx: number) => {
    try {
      const blk = seasonAnnual?.blocks?.[idx];
      if (!blk?.plan) {
        setMsg(L('⚠ Блок не собран — нажмите «Собрать сезон»', '⚠ Block not built — press “Build season”'));
        clearMsgLater(2400);
        return;
      }
      setPlan(blk.plan);
      const savedPlan = saveStrengthSportPlan(blk.plan);
      try {
        applyPlanSnapshot(blk.plan);
      } catch {}
      setMsg(
        savedPlan
          ? L(
              `📥 Открыт блок ${idx + 1}: ${blk.plan.weeks} нед · ${blk.plan.patternId}`,
              `📥 Opened block ${idx + 1}: ${blk.plan.weeks} wks · ${blk.plan.patternId}`,
            )
          : L(
              `⚠ Открыт блок ${idx + 1}, но НЕ сохранён (нет места в хранилище) — пропадёт при перезагрузке`,
              `⚠ Opened block ${idx + 1}, but NOT saved (no storage space) — it will be lost on reload`,
            ),
      );
      setStep('plan');
    } catch {
      setMsg(L('⚠ Не удалось открыть блок', '⚠ Failed to open the block'));
    }
    clearMsgLater(2800);
  };

  return {
    seasonPresetId,
    setSeasonPresetId,
    seasonPlan,
    setSeasonPlan,
    seasonHorizon,
    setSeasonHorizon,
    seasonBlockWeeks,
    setSeasonBlockWeeks,
    seasonGppWeeks,
    setSeasonGppWeeks,
    seasonTransWeeks,
    setSeasonTransWeeks,
    seasonStale,
    seasonExtendTo,
    seasonAnnual,
    seasonHorizonOptions,
    handleBuildSeason,
    handleBuildMultiMeet,
    handleExportJson,
    handleImportPlanFile,
    handleCoachPackage,
    handleBuildAnnualFromCycles,
    handleRecommendSeason,
    handleExtendSeason,
    handleBuildSeasonPro,
    handleCopySeason,
    handlePrintSeason,
    handleSeasonIcs,
    handleOpenSeasonBlock,
  };
}

export type StrengthSportSeasonController = ReturnType<typeof useStrengthSportSeasonController>;
