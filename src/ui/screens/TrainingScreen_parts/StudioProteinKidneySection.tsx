/** StudioProteinKidneySection.tsx — раздел «Белок и почки» студии восстановления.
 *
 * Монотированный контекст `PlanContext` (аддитивная фабрика createStandalonePlanCtx)
 * даёт `ProteinKidneyPanel` реальные значения профиля/целей и сеттеры, чтобы
 * «применить потолок» в студии так же обновлял план/дневник, как в «Питании».
 * Все расчёты — существующий движок protein-kidney-tolerance; view-model только
 * отображает KDIGO-сетку/тренды/what-if и не меняет медицинские пороги.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ProteinKidneyPanel, uacrToMgMmol } from '../NutritionScreen_parts/ProteinKidneyPanel';
import {
  PlanContext,
  createStandalonePlanCtx,
  type PlanCtx,
} from '../NutritionScreen_parts/IndividualPlan/IndividualPlanContext';
import { readPlanTargets, publishPlanTargets } from '../NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { getProfile, updateProfile } from '../../../core/profile-manager';
import {
  PROTEIN_KIDNEY_INPUT_KEY,
  calcProteinKidney,
  loadProteinKidneyHistory,
  type PkGoal,
  type PkSex,
  type PkTraining,
  type ProteinKidneyInput,
} from '../../../engines/protein-kidney-tolerance.engine';
import { buildKidneyViewModel, buildKidneyWhatIf } from '../../../engines/studios/kidney-view-model.engine';
import { KidneyHeatmap, WhatIfSliders } from './StudioKidneyPeriExtras';
import { ExplainButton } from './StudioExplainSheet';
import { Note, Worksheet } from './StudioKit';

const TRAININGS: PkTraining[] = ['sedentary', 'recreational', 'resistance', 'athlete'];
const GOALS: PkGoal[] = ['cut', 'maintain', 'bulk'];

function readSavedInput(): ProteinKidneyInput | null {
  try {
    const raw = localStorage.getItem(PROTEIN_KIDNEY_INPUT_KEY);
    if (!raw) return null;
    const s: any = JSON.parse(raw);
    if (!s || typeof s !== 'object') return null;
    const toNum = (v: unknown): number | undefined => {
      if (v === null || v === undefined || v === '' || typeof v === 'boolean') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const pos = (v: unknown): number | undefined => {
      const n = toNum(v);
      return n !== undefined && n > 0 ? n : undefined;
    };
    const nonNeg = (v: unknown): number | undefined => {
      const n = toNum(v);
      return n !== undefined && n >= 0 ? n : undefined;
    };
    const weightKg = pos(s.weightKg);
    const age = pos(s.age);
    const proteinGPerDay = pos(s.proteinGPerDay);
    if (weightKg === undefined || age === undefined || proteinGPerDay === undefined) return null;
    // Все поля ProteinKidneyInput переносятся без потерь: иначе расчёт студии
    // расходился с ProteinKidneyPanel (белок/креатинин мочи, UACR, ОАМ, хлориды…).
    const input: ProteinKidneyInput = {
      weightKg,
      age,
      proteinGPerDay,
      sex: s.sex === 'female' ? 'female' : 'male',
      training: TRAININGS.includes(s.training) ? s.training : 'resistance',
      goal: GOALS.includes(s.goal) ? s.goal : 'maintain',
      heightCm: pos(s.heightCm),
      waterMlPerDay: pos(s.waterMlPerDay),
      bodyFatPct: pos(s.bodyFatPct),
      creatineUse: !!s.creatineUse,
      knownCkd: !!s.knownCkd,
      aasUse: s.aasUse === true ? true : undefined,
      ureaMmolL: pos(s.ureaMmolL),
      creatinineUmolL: pos(s.creatinineUmolL),
      egfrMeasured: pos(s.egfrMeasured),
      cystatinCMgL: pos(s.cystatinCMgL),
      hypertension: s.hypertension === true ? true : undefined,
      diabetes: s.diabetes === true ? true : undefined,
      nsaidUse: s.nsaidUse === true ? true : undefined,
      dietarySodiumG: pos(s.dietarySodiumG),
      dietaryPotassiumG: pos(s.dietaryPotassiumG),
      dietaryChlorideG: pos(s.dietaryChlorideG),
      urineSg: pos(s.urineSg),
      urinePh: pos(s.urinePh),
      urineProteinScore: nonNeg(s.urineProteinScore),
      urineProteinGL: nonNeg(s.urineProteinGL),
      urineCreatinineMmolL: nonNeg(s.urineCreatinineMmolL),
      microalbuminMgL: nonNeg(s.microalbuminMgL),
      urineVolume24hMl: nonNeg(s.urineVolume24hMl),
      urineLeuPerUl: nonNeg(s.urineLeuPerUl),
      urineEryPerUl: nonNeg(s.urineEryPerUl),
      urineNitriteScore: nonNeg(s.urineNitriteScore),
      urineGlucoseScore: nonNeg(s.urineGlucoseScore),
      urineKetonesScore: nonNeg(s.urineKetonesScore),
      urineCastsPerUl: nonNeg(s.urineCastsPerUl),
      plannedIncreaseGPerDay: nonNeg(s.plannedIncreaseGPerDay),
      mealsPerDay: pos(s.mealsPerDay),
    };
    const uacrValue = nonNeg(s.uacrValue);
    if (uacrValue !== undefined) {
      try {
        input.uacrMgMmol = uacrToMgMmol(uacrValue, String(s.uacrUnit || 'mg_g'));
      } catch {
        /* ignore invalid unit */
      }
    } else if (nonNeg(s.uacrMgMmol) !== undefined) {
      input.uacrMgMmol = nonNeg(s.uacrMgMmol);
    }
    return input;
  } catch {
    return null;
  }
}

export const StudioProteinKidneySection: React.FC = () => {
  const [tick, setTick] = useState(0);
  const [whatIfProtein, setWhatIfProtein] = useState(160);
  const [whatIfWater, setWhatIfWater] = useState(2000);
  const [whatIfTrainingDays, setWhatIfTrainingDays] = useState(4);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const events = ['storage', 'profile-updated', 'nutrition-plan-targets-updated', 'he-intel-updated'];
    for (const ev of events) window.addEventListener(ev, bump);
    return () => {
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, []);

  const updateNutrition = useCallback(
    (patch: Partial<{ kcal: number; protein: number; fat: number; carbs: number; kbjuMode: string }>) => {
      try {
        const cur = getProfile();
        const settings = { ...(cur?.settings || {}) } as any;
        const nut = { ...(settings.nutrition || {}) } as any;
        const prevMT = nut.manualTargets || {};
        const base = readPlanTargets();
        const mt = {
          kcal: Math.round(Number(patch.kcal ?? prevMT.kcal ?? base?.kcal ?? 2200)),
          protein: Math.round(Number(patch.protein ?? prevMT.protein ?? base?.protein ?? 160)),
          fat: Math.round(Number(patch.fat ?? prevMT.fat ?? base?.fats ?? 70)),
          carbs: Math.round(Number(patch.carbs ?? prevMT.carbs ?? base?.carbs ?? 250)),
        };
        nut.manualTargets = mt;
        if (patch.kbjuMode) nut.kbjuMode = patch.kbjuMode;
        settings.nutrition = nut;
        updateProfile({ settings } as any);
        if (patch.kbjuMode !== undefined && Object.keys(patch).length === 1) {
          /* только смена режима — цели не публикуем */
        } else {
          publishPlanTargets({ kcal: mt.kcal, protein: mt.protein, fats: mt.fat, carbs: mt.carbs });
        }
      } catch {
        /* профиль недоступен — панель продолжает работать в памяти */
      }
      setTick((t) => t + 1);
    },
    [],
  );

  const effective = useMemo(() => {
    try {
      const p: any = getProfile()?.settings || {};
      const base = readPlanTargets();
      const personal = p.personal || {};
      const weight = Number(personal.weight) > 20 ? Number(personal.weight) : 80;
      const height = Number(personal.height) > 100 ? Number(personal.height) : 180;
      const birth = personal.birthYear ? new Date().getFullYear() - Number(personal.birthYear) : NaN;
      const ageRaw = Number(personal.age ?? p.age ?? birth);
      const age = ageRaw > 10 && ageRaw < 110 ? ageRaw : 30;
      const sex: PkSex = personal.sex === 'female' ? 'female' : 'male';
      const bodyFatPct = Number(personal.bodyFatPct ?? p.bodyFatPct);
      const nutrition = p.nutrition || {};
      const mt = nutrition.manualTargets || {};
      const kcal = Number(base?.kcal) || Number(mt.kcal) || 2200;
      const protein = Number(base?.protein) || Number(mt.protein) || Math.round(weight * 1.8);
      const fats = Number(base?.fats) || Number(mt.fat) || 70;
      const carbs = Number(base?.carbs) || Number(mt.carbs) || 250;
      const trainType = String(p.training?.primaryGoal || p.primaryGoal || 'strength');
      const goal = String(nutrition.goal || 'maintain');
      const mealsCount = Number(nutrition.mealsCount) > 0 ? Number(nutrition.mealsCount) : 4;
      return { weight, height, age, sex, bodyFatPct, trainType, goal, mealsCount, kcal, protein, fats, carbs };
    } catch {
      return {
        weight: 80,
        height: 180,
        age: 30,
        sex: 'male' as PkSex,
        bodyFatPct: undefined as number | undefined,
        trainType: 'strength',
        goal: 'maintain',
        mealsCount: 4,
        kcal: 2200,
        protein: 160,
        fats: 70,
        carbs: 250,
      };
    }
  }, [tick]);

  const ctx = useMemo(() => {
    return createStandalonePlanCtx({
      weight: effective.weight,
      height: effective.height,
      age: effective.age,
      sex: effective.sex,
      bodyFatPct: effective.bodyFatPct,
      trainType: effective.trainType,
      goal: effective.goal as any,
      mealsCount: effective.mealsCount,
      effectiveKcal: effective.kcal,
      effectiveP: effective.protein,
      effectiveF: effective.fats,
      effectiveC: effective.carbs,
      calcTargets: {
        kcal: effective.kcal,
        protein: effective.protein,
        fats: effective.fats,
        carbs: effective.carbs,
      },
      kbjuMode: String(((getProfile()?.settings as any) || {}).nutrition?.kbjuMode || 'auto'),
      setKbjuMode: (v: any) => updateNutrition({ kbjuMode: String(v) }),
      switchKbjuMode: (v: any) => updateNutrition({ kbjuMode: String(v) }),
      setManualKcal: (v: any) => updateNutrition({ kcal: Number(v), kbjuMode: 'manual' }),
      setManualP: (v: any) => updateNutrition({ protein: Number(v), kbjuMode: 'manual' }),
      setManualF: (v: any) => updateNutrition({ fat: Number(v), kbjuMode: 'manual' }),
      setManualC: (v: any) => updateNutrition({ carbs: Number(v), kbjuMode: 'manual' }),
    });
  }, [effective, updateNutrition, tick]);

  const history = useMemo(() => {
    try {
      return loadProteinKidneyHistory();
    } catch {
      return [];
    }
  }, [tick]);

  const savedResult = useMemo(() => {
    const input = readSavedInput();
    if (!input) return null;
    try {
      return calcProteinKidney(input);
    } catch {
      return null;
    }
  }, [tick]);

  const viewModel = useMemo(
    () => buildKidneyViewModel({ result: savedResult, history, mealsCount: effective.mealsCount }),
    [savedResult, history, effective.mealsCount],
  );

  useEffect(() => {
    if (viewModel.capGPerDay != null && Number.isFinite(viewModel.capGPerDay)) {
      setWhatIfProtein(Math.round(viewModel.capGPerDay));
    }
  }, [viewModel.capGPerDay]);
  useEffect(() => {
    const saved = (() => {
      try {
        return Number(JSON.parse(localStorage.getItem(PROTEIN_KIDNEY_INPUT_KEY) || 'null')?.waterMlPerDay);
      } catch {
        return NaN;
      }
    })();
    if (saved > 0) setWhatIfWater(Math.round(saved));
  }, [tick]);

  const whatIfLines = useMemo(
    () =>
      buildKidneyWhatIf(
        { result: savedResult, weightKg: effective.weight, waterMlPerDay: whatIfWater },
        {
          proteinGPerDay: whatIfProtein,
          waterMlPerDay: whatIfWater,
          weightKg: effective.weight,
          trainingDays: whatIfTrainingDays,
        },
      ),
    [savedResult, whatIfProtein, whatIfWater, whatIfTrainingDays, effective.weight],
  );

  return (
    <div className="tstudio-protein-kidney">
      <div className="tstudio-row" style={{ marginBottom: 8 }}>
        <span className="tstudio-small tstudio-muted">
          Потолок белка: {viewModel.capGPerDay != null ? `${viewModel.capGPerDay} г/сут` : '—'}
          {viewModel.capGPerKg != null ? ` · ${viewModel.capGPerKg} г/кг` : ''}
        </span>
        <ExplainButton topic="protein_cap" label="Откуда потолок белка" />
        {viewModel.needsLabs ? (
          <span className="tstudio-status-tag" data-tone="warn">
            нужны анализы для точного потолка
          </span>
        ) : (
          <span
            className="tstudio-status-tag"
            data-tone={viewModel.statusTone === 'ok' ? 'ok' : viewModel.statusTone === 'danger' ? 'danger' : 'warn'}
          >
            {viewModel.statusLabel}
          </span>
        )}
      </div>
      <Worksheet label="KDIGO-сетка" desc="Ориентир по СКФ × альбуминурии; не диагноз">
        <div className="tstudio-row" style={{ marginBottom: 4 }}>
          <ExplainButton topic="kidney_stage" label="Как читается сетка KDIGO" />
        </div>
        <KidneyHeatmap cells={viewModel.heatmap} />
      </Worksheet>
      <Worksheet label="Что-если" desc="Белок, вода и тренировки против потолка — без новых медпорогов">
        <WhatIfSliders
          proteinGPerDay={whatIfProtein}
          waterMlPerDay={whatIfWater}
          weightKg={effective.weight}
          trainingDays={whatIfTrainingDays}
          onChange={(patch) => {
            if (patch.proteinGPerDay != null) setWhatIfProtein(patch.proteinGPerDay);
            if (patch.waterMlPerDay != null) setWhatIfWater(patch.waterMlPerDay);
            if (patch.trainingDays != null) setWhatIfTrainingDays(patch.trainingDays);
          }}
          lines={whatIfLines}
        />
      </Worksheet>
      {viewModel.proteinMealPlan.length > 0 && (
        <Worksheet label="Белок по приёмам" desc="Ориентир: распределить потолок на приёмы">
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {viewModel.proteinMealPlan.map((m, i) => (
              <li key={`${m.mealLabel}-${i}`}>
                {m.mealLabel}: <b>{m.proteinG} г</b>
                {m.timeHint ? ` · ${m.timeHint}` : ''}
              </li>
            ))}
          </ul>
        </Worksheet>
      )}
      {viewModel.trends.points.length > 0 && (
        <Note>
          История: {viewModel.trends.points.length} замеров
          {viewModel.trends.egfrDelta != null
            ? ` · Δ СКФ ${viewModel.trends.egfrDelta > 0 ? '+' : ''}${viewModel.trends.egfrDelta}`
            : ''}
          {viewModel.trends.uacrDelta != null
            ? ` · Δ UACR ${viewModel.trends.uacrDelta > 0 ? '+' : ''}${viewModel.trends.uacrDelta}`
            : ''}
        </Note>
      )}
      <PlanContext.Provider value={ctx as PlanCtx}>
        <ProteinKidneyPanel />
      </PlanContext.Provider>
    </div>
  );
};

export default StudioProteinKidneySection;
