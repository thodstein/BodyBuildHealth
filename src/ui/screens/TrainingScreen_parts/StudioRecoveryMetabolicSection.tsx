/** StudioRecoveryMetabolicSection.tsx — раздел «Метаболика» студии восстановления.
 *
 * Над существующим MetabolicHub (16 режимов, без изменения расчётов) добавлены
 * сценарные блоки студии: недельный чек-ин с адаптивной целью, паттерны 8 недель,
 * микронутриенты, замеры/фото. Все числа — из существующих движков/логов.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MetabolicHub } from '../Shared/MetabolicHub';
import { getProfile, updateProfile } from '../../../core/profile-manager';
import { localIsoDate } from '../../../core/local-date';
import { readPlanTargets, publishPlanTargets } from '../NutritionScreen_parts/IndividualPlan/plan-targets-bridge';
import { deleteEntry, loadEntries, saveEntry } from '../../../engines/body-composition.engine';
import { buildWeeklyCheckIn } from '../../../engines/studios/weekly-checkin.engine';
import { buildMicronutrientReport } from '../../../engines/studios/micronutrient-report.engine';
import { analyzeNutritionPatterns } from '../../../engines/studios/patterns.engine';
import { loadStrengthHistoryFromStorage } from '../../../engines/studios/strength-history.engine';
import {
  addStudioPhoto,
  deleteStudioPhoto,
  loadStudioPhotos,
  type StudioPhoto,
} from '../../../engines/studios/photo-store';
import { MeasurementsDiary, MicronutrientReport, PhotoTimeline, WeeklyCheckInSheet } from './StudioWeeklyExtras';
import { ExplainSheet } from './StudioExplainSheet';
import { Note, Worksheet } from './StudioKit';
import { positiveWeight, readDiaryGoalsObject } from '../ProfileScreen_v2/weight-goal-meta';

/** Лимит файла: base64 раздувает размер ~на треть, а хранилище устройства
 *  ограничено — 700 КБ бинарных данных ≈ 0,95 МБ строки. */
const PHOTO_MAX_FILE_BYTES = 700 * 1024;

function notifyPhoto(msg: string, kind: 'success' | 'warning' | 'info' = 'info'): void {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

function parseNutritionDiary(): {
  intake: { date: string; kcal: number; proteinG: number }[];
  microDays: { date: string; items: { name: string; micros?: Record<string, number> }[] }[];
} {
  const intake: { date: string; kcal: number; proteinG: number }[] = [];
  const microDays: { date: string; items: { name: string; micros?: Record<string, number> }[] }[] = [];
  try {
    const nd = JSON.parse(localStorage.getItem('nutrition_diary_v2') || 'null');
    if (!nd || typeof nd !== 'object' || Array.isArray(nd)) return { intake, microDays };
    for (const date of Object.keys(nd)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()) {
      const meals = (nd as any)[date]?.meals;
      if (!meals || typeof meals !== 'object') continue;
      const items = Object.values(meals).flat() as any[];
      if (!items.length) continue;
      let kcal = 0;
      let prot = 0;
      const microItems: { name: string; micros?: Record<string, number> }[] = [];
      for (const it of items) {
        kcal += Number(it?.kcal) || 0;
        prot += Number(it?.p) || 0;
        const micros = it?.micros && typeof it.micros === 'object' ? it.micros : undefined;
        microItems.push({ name: String(it?.name || ''), micros });
      }
      if (kcal > 0) intake.push({ date, kcal, proteinG: prot });
      microDays.push({ date, items: microItems });
    }
  } catch {
    /* ignore */
  }
  return { intake, microDays };
}

/**
 * Единый резолвер цели по весу (кг) для карточки замеров и недельного чек-ина.
 * Канон — settings.goals.targetWeight (types.ts; зеркало he_diary_goals.weightKg
 * из weight-goal-meta.ts), затем сам дневник целей, затем legacy-поля.
 * Нет валидной цели → null (карточка/чек-ин честно молчат).
 */
export function resolveGoalWeightKg(profileOrSettings?: unknown): number | null {
  const raw =
    profileOrSettings && typeof profileOrSettings === 'object'
      ? (profileOrSettings as Record<string, any>)
      : ({} as Record<string, any>);
  const settings = raw.settings && typeof raw.settings === 'object' ? (raw.settings as Record<string, any>) : raw;
  const canonical = positiveWeight(settings.goals?.targetWeight);
  if (canonical !== undefined) return canonical;
  try {
    const diary = positiveWeight(readDiaryGoalsObject().weightKg);
    if (diary !== undefined) return diary;
  } catch {
    /* ignore */
  }
  const legacy = positiveWeight(settings.nutrition?.targetWeightKg) ?? positiveWeight(settings.goals?.targetWeightKg);
  return legacy ?? null;
}

export const StudioRecoveryMetabolicSection: React.FC = () => {
  const [tick, setTick] = useState(0);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [explainTopic, setExplainTopic] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const loadSeq = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const events = ['storage', 'profile-updated', 'he-intel-updated', 'nutrition-plan-targets-updated'];
    for (const ev of events) window.addEventListener(ev, bump);
    return () => {
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, []);

  const profile = useMemo(() => {
    try {
      return ((getProfile()?.settings as any) || {}) as any;
    } catch {
      return {};
    }
  }, [tick]);

  // R-03: цель по весу для ETA на карточке замеров и недельного чек-ина —
  // один резолвер: settings.goals.targetWeight → he_diary_goals.weightKg → legacy.
  const goalWeightKg = useMemo(() => resolveGoalWeightKg(profile) ?? undefined, [profile]);

  const bodyEntries = useMemo(() => {
    try {
      return loadEntries();
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const weightSeries = useMemo(() => {
    const fromComp = bodyEntries
      .filter((e) => e.date && Number(e.weightKg) > 0)
      .map((e) => ({ date: e.date, weightKg: Number(e.weightKg) }));
    if (fromComp.length > 0) return fromComp;
    try {
      const raw = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      return (Array.isArray(raw) ? raw : [])
        .map((r: any) => ({ date: String(r?.date || ''), weightKg: Number(r?.weight ?? r?.weightKg) }))
        .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.weightKg > 0);
    } catch {
      return [];
    }
  }, [bodyEntries, tick]);

  const diary = useMemo(() => parseNutritionDiary(), [tick]);
  const plan = readPlanTargets();

  const strengthDeltas = useMemo(() => {
    try {
      const hist = loadStrengthHistoryFromStorage();
      return hist.exercises.flatMap((ex) => {
        const pts = ex.points;
        if (pts.length < 2) return [];
        const last = pts[pts.length - 1];
        const prev = [...pts].reverse().find((p) => p.date < last.date);
        if (!prev || prev.e1rm <= 0) return [];
        return [
          {
            exercise: ex.exerciseName,
            deltaPct: Math.round(((last.e1rm - prev.e1rm) / prev.e1rm) * 1000) / 10,
          },
        ];
      });
    } catch {
      return [];
    }
  }, [tick]);

  const weekly = useMemo(() => {
    try {
      const goalRaw = String(
        profile?.nutrition?.goal ||
          (profile?.training?.primaryGoal === 'cut'
            ? 'lose'
            : profile?.training?.primaryGoal === 'mass'
              ? 'gain'
              : 'maintain'),
      );
      const goal = /cut|loss|суш|жир/i.test(goalRaw)
        ? 'lose'
        : /bulk|gain|масс|набор/i.test(goalRaw)
          ? 'gain'
          : 'maintain';
      const targetWeightKg = goalWeightKg ?? null;
      const trainingDays = Number(profile?.training?.daysPerWeek) || 4;
      return buildWeeklyCheckIn({
        weightSeries,
        intakeSeries: diary.intake.map((d) => ({ date: d.date, kcal: d.kcal, proteinG: d.proteinG })),
        targetWeightKg,
        goal,
        currentTargetKcal: plan?.kcal ?? null,
        trainingDaysPerWeek: trainingDays,
        today: localIsoDate(),
        strengthDeltas,
        proteinTargetGPerKg: Number(profile?.nutrition?.proteinPerKg) || undefined,
      });
    } catch {
      return buildWeeklyCheckIn({ weightSeries: [], intakeSeries: [], today: localIsoDate() });
    }
  }, [weightSeries, diary, plan, profile, goalWeightKg, strengthDeltas]);

  const microReport = useMemo(() => {
    try {
      const sex = profile?.personal?.sex === 'female' ? 'female' : 'male';
      const ageRaw = Number(profile?.personal?.age || 30);
      const age = ageRaw > 10 && ageRaw < 110 ? ageRaw : 30;
      return buildMicronutrientReport({ days: diary.microDays, sex, age });
    } catch {
      return null;
    }
  }, [diary, profile]);

  const patterns = useMemo(() => {
    try {
      const targetKcal = plan?.kcal ?? null;
      const proteinTargetG = plan?.protein ?? null;
      return analyzeNutritionPatterns({
        weightSeries,
        intakeSeries: diary.intake.map((d) => ({ date: d.date, kcal: d.kcal, proteinG: d.proteinG })),
        targetKcal,
        proteinTargetG,
        today: localIsoDate(),
      });
    } catch {
      return [];
    }
  }, [weightSeries, diary, plan]);

  const [photos, setPhotos] = useState<StudioPhoto[]>([]);

  useEffect(() => {
    const seq = ++loadSeq.current;
    let alive = true;
    loadStudioPhotos()
      .then((list) => {
        if (alive && seq === loadSeq.current) setPhotos(list);
      })
      .catch(() => {
        if (alive && seq === loadSeq.current) notifyPhoto('Не удалось загрузить фото', 'warning');
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  /** Применить список после мутации: старый незавершённый load его не перетрёт. */
  const applyPhotosLatest = useCallback((next: StudioPhoto[]) => {
    loadSeq.current += 1;
    if (aliveRef.current) setPhotos(next);
  }, []);

  const applyWeeklyTarget = useCallback((kcal: number) => {
    try {
      const cur = getProfile();
      const settings = { ...(cur?.settings || {}) } as any;
      const nut = { ...(settings.nutrition || {}) } as any;
      const prevMT = nut.manualTargets || {};
      const base = readPlanTargets();
      const protein = Math.round(Number(prevMT.protein ?? base?.protein ?? 160));
      const fats = Math.round(Number(prevMT.fat ?? base?.fats ?? 70));
      const nextKcal = Math.round(kcal);
      const carbs = Math.max(20, Math.round((nextKcal - protein * 4 - fats * 9) / 4));
      nut.manualTargets = { kcal: nextKcal, protein, fat: fats, carbs };
      nut.kbjuMode = 'manual';
      settings.nutrition = nut;
      updateProfile({ settings } as any);
      publishPlanTargets({ kcal: nextKcal, protein, fats, carbs });
      setTick((t) => t + 1);
      try {
        (window as any).showToast?.(`Цель обновлена: ${nextKcal} ккал`, 'success');
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }, []);

  const measurements = useMemo(
    () =>
      bodyEntries.map((e) => ({
        date: e.date,
        weightKg: e.weightKg,
        waistCm: e.measurements?.waistCm,
        hipsCm: e.measurements?.hipCm,
        chestCm: e.measurements?.chestCm,
        neckCm: e.measurements?.neckCm,
        armCm: e.measurements?.armCm,
        thighCm: e.measurements?.thighCm,
        bfPercent: e.bodyFatPercent,
      })),
    [bodyEntries],
  );

  return (
    <div className="tstudio-metabolic-section">
      <Worksheet
        label="Недельный чек-ин"
        desc="Тренд веса + средние ккал → адаптивная цель; только после подтверждения"
      >
        <div className="tstudio-row" style={{ marginBottom: 8 }}>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => setCheckInOpen(true)}>
            {weekly.hasData ? 'Открыть недельный чек-ин' : 'Недельный чек-ин'}
          </button>
          <span className="tstudio-small tstudio-muted">
            {weekly.hasData
              ? `Тренд ${weekly.weightTrendKgPerWeek != null ? `${weekly.weightTrendKgPerWeek > 0 ? '+' : ''}${weekly.weightTrendKgPerWeek} кг/нед` : '—'} · средние ${weekly.avgKcal != null ? `${weekly.avgKcal} ккал` : '—'} · ${weekly.reason}`
              : weekly.reason}
          </span>
        </div>
        {patterns.length > 0 && (
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {patterns.slice(0, 4).map((p) => (
              <li key={p.id} className={`tstudio-small tstudio-pattern-${p.tone}`}>
                {p.text}
              </li>
            ))}
          </ul>
        )}
      </Worksheet>
      <WeeklyCheckInSheet
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        result={weekly}
        onApplyTarget={applyWeeklyTarget}
        onDismiss={() => setCheckInOpen(false)}
      />

      <Worksheet label="Микронутриенты" desc="Средние по дням с данными; пропуски не считаются нулём">
        <MicronutrientReport report={microReport} onExplain={() => setExplainTopic('micronutrients')} />
      </Worksheet>

      <Worksheet label="Замеры и фото" desc="Вес, обхваты, Navy %жира, waist-to-height; фото — локально">
        <MeasurementsDiary
          entries={measurements}
          heightCm={Number(profile?.personal?.height) || undefined}
          goalWeight={goalWeightKg}
          onAdd={(entry) => {
            try {
              const prev = loadEntries().find((e) => e.date === entry.date);
              saveEntry({
                date: entry.date,
                weightKg: Number(entry.weightKg ?? prev?.weightKg ?? 0),
                bodyFatPercent: prev?.bodyFatPercent,
                measurements: {
                  ...(prev?.measurements || {}),
                  ...(entry.waistCm != null ? { waistCm: entry.waistCm } : {}),
                  ...(entry.hipsCm != null ? { hipCm: entry.hipsCm } : {}),
                  ...(entry.chestCm != null ? { chestCm: entry.chestCm } : {}),
                  ...(entry.neckCm != null ? { neckCm: entry.neckCm } : {}),
                  ...(entry.armCm != null ? { armCm: entry.armCm } : {}),
                  ...(entry.thighCm != null ? { thighCm: entry.thighCm } : {}),
                },
              });
              setTick((t) => t + 1);
            } catch {
              /* ignore */
            }
          }}
          onDelete={(date) => {
            try {
              deleteEntry(date);
              setTick((t) => t + 1);
            } catch {
              /* ignore */
            }
          }}
          onExplain={() => setExplainTopic('bodymeasure')}
        />
        <div style={{ marginTop: 10 }}>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const input = e.target;
              const f = input.files?.[0];
              // Сброс значения сразу: иначе повторный выбор того же файла не вызовет change.
              input.value = '';
              if (!f) return;
              if (f.size > PHOTO_MAX_FILE_BYTES) {
                notifyPhoto('Фото больше 700 КБ — хранилище устройства ограничено, выберите файл меньше', 'warning');
                return;
              }
              try {
                const reader = new FileReader();
                reader.onload = () => {
                  // Компонент могли размонтировать, пока файл читался: не пишем фото и не трогаем state.
                  if (!aliveRef.current) return;
                  const src = typeof reader.result === 'string' ? reader.result : undefined;
                  addStudioPhoto({
                    date: localIsoDate(),
                    label: f.name,
                    src,
                  })
                    .then((res) => {
                      if (!aliveRef.current) return;
                      if (!res.ok) {
                        // Квота/приватный режим: не делаем вид, что фото сохранилось.
                        notifyPhoto(
                          'Не удалось сохранить фото: хранилище переполнено — удалите старые фото',
                          'warning',
                        );
                        return;
                      }
                      applyPhotosLatest(res.photos);
                    })
                    .catch(() => {
                      if (aliveRef.current) {
                        notifyPhoto(
                          'Не удалось сохранить фото: хранилище переполнено — удалите старые фото',
                          'warning',
                        );
                      }
                    });
                };
                reader.onerror = () => {
                  input.value = '';
                  notifyPhoto('Не удалось прочитать файл фото', 'warning');
                };
                reader.readAsDataURL(f);
              } catch {
                input.value = '';
                notifyPhoto('Не удалось прочитать файл фото', 'warning');
              }
            }}
          />
          <PhotoTimeline
            photos={photos}
            onAdd={() => fileRef.current?.click()}
            onDelete={(photo, index) => {
              // Удаляем конкретную запись (по id/индексу), а не все фото за дату.
              deleteStudioPhoto(photo.id || '', index, photos)
                .then((res) => {
                  if (!aliveRef.current) return;
                  if (!res.ok) notifyPhoto('Не удалось обновить список фото', 'warning');
                  else applyPhotosLatest(res.photos);
                })
                .catch(() => {
                  if (aliveRef.current) notifyPhoto('Не удалось обновить список фото', 'warning');
                });
            }}
          />
        </div>
      </Worksheet>

      <ExplainSheet open={explainTopic !== null} topic={explainTopic || ''} onClose={() => setExplainTopic(null)} />
      <Note>
        Метаболика Pro — 16 калькуляторов ниже читают те же данные профиля/дневника; пороги и формулы не изменены.
      </Note>
      <MetabolicHub />
    </div>
  );
};

export default StudioRecoveryMetabolicSection;
