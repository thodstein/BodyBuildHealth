/**
 * UserGoalsSection — секция "Цели" вкладки Пользователь.
 * Использует PopupValueEditor для ввода значений через попап.
 */
import React, { useEffect, useState } from 'react';
import { useSectionState } from '../hooks/useSectionState';
import { AccordionSection, FieldRow, PopupValueEditor, colors, normalizeDateValue, withAlpha } from '../ui';
import { pick, useLocale } from '../profile-i18n';
import { NativeIcon } from '../../../native/NativeIcons';
import { toastStore } from '../../../../core/toast';
import { readLatestDiaryWeight } from '../profile-completeness';
import { applyWeightGoalMeta, DIARY_GOALS_KEY } from '../weight-goal-meta';
import {
  formatWeight,
  normalizeProfileUnits,
  weightFromDisplay,
  weightToDisplay,
  weightUnitLabel,
} from '../../../../core/profile-units';

/** Целевой вес из дневника веса (`he_diary_goals.weightKg`) — лёгкое чтение. */
function readDiaryWeightGoal(): number | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(DIARY_GOALS_KEY) || '{}') as { weightKg?: unknown } | null;
    const w = Number(raw?.weightKg);
    return Number.isFinite(w) && w > 0 ? w : undefined;
  } catch {
    return undefined;
  }
}

const PRIMARY_GOALS = [
  { id: 'bulk', label: 'Набор массы' },
  { id: 'cut', label: 'Сушка' },
  { id: 'maintenance', label: 'Поддержание' },
  { id: 'strength', label: 'Сила' },
  { id: 'hypertrophy', label: 'Гипертрофия' },
  { id: 'rehab', label: 'Реабилитация' },
  { id: 'recomposition', label: 'Рекомпозиция' },
  { id: 'health', label: 'Здоровье' },
];
const CYCLE_GOALS = [
  { id: 'mass', label: 'Масса' },
  { id: 'cut', label: 'Сушка' },
  { id: 'strength', label: 'Сила' },
  { id: 'definition', label: 'Рельеф' },
  { id: 'recomp', label: 'Рекомпозиция' },
];
const BB_CATEGORIES = [
  { id: "Men's Physique", label: 'Менс Физик' },
  { id: 'Classic Physique', label: 'Классик Физик' },
  { id: 'Bodybuilding', label: 'Бодибилдинг' },
  { id: 'Bikini', label: 'Бикини' },
  { id: 'Figure', label: 'Фигура' },
  { id: 'Wellness', label: 'Уэлнес' },
  { id: 'Crossfit', label: 'Кроссфит' },
  { id: 'Powerlifting', label: 'Пауэрлифтинг' },
];
const LIFE_STAGES = [
  { id: 'cut', label: 'Сушка' },
  { id: 'mass', label: 'Набор' },
  { id: 'maintenance', label: 'Поддержание' },
  { id: 'detox', label: 'Детокс' },
  { id: 'recovery', label: 'Восстановление' },
];

export const UserGoalsSection: React.FC = React.memo(function UserGoalsSection() {
  const locale = useLocale();
  const [goals, updateGoals] = useSectionState('goals');
  const [training, updateTraining] = useSectionState('training');
  const [, updatePharma] = useSectionState('pharma');
  // Тот же честный источник, что и в «1.1 Личные данные»: на чистой установке
  // не показываем демо-вес 70 кг как текущий (seed тренера при этом виден).
  const [personal] = useSectionState('personal');
  const [system] = useSectionState('system');
  const units = normalizeProfileUnits((system as { preferredUnits?: unknown } | undefined)?.preferredUnits);
  const imperial = units === 'imperial';
  // Свежий вес из дневника важнее устаревшего personal.weight; цель зеркалится
  // с he_diary_goals.weightKg, если в профиле ещё не задана.
  const [diaryWeight, setDiaryWeight] = useState<number | null>(() => readLatestDiaryWeight());
  const [diaryWeightGoal, setDiaryWeightGoal] = useState<number | undefined>(() => readDiaryWeightGoal());
  useEffect(() => {
    const refresh = () => {
      setDiaryWeight(readLatestDiaryWeight());
      setDiaryWeightGoal(readDiaryWeightGoal());
    };
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const currentWeight =
    diaryWeight && diaryWeight > 0 ? diaryWeight : personal.weight && personal.weight > 0 ? personal.weight : undefined;
  const targetWeight = goals.targetWeight ?? diaryWeightGoal;

  const delta = targetWeight && currentWeight ? Math.round((targetWeight - currentWeight) * 10) / 10 : null;
  const deltaTone = delta !== null && delta > 0 ? colors.green : colors.warning;

  return (
    <AccordionSection
      id="profile-section-1-6"
      title="1.6 Цели"
      subtitle="Тренировочная цель, цели курса, таргеты"
      icon={<NativeIcon name="target" size={20} />}
      color={colors.orange}
    >
      <FieldRow cols={2}>
        <PopupValueEditor
          label="Основная цель"
          value={goals.primaryGoal || training.primaryGoal}
          type="select"
          options={PRIMARY_GOALS}
          onChange={(v) => {
            updateGoals({ primaryGoal: v as any });
            updateTraining({ primaryGoal: v as any });
          }}
          placeholder="—"
        />
        <PopupValueEditor
          label="Цель курса"
          value={goals.cycleGoal}
          type="select"
          options={CYCLE_GOALS}
          onChange={(v) => updateGoals({ cycleGoal: v })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Длительность курса"
          value={goals.cycleWeeks}
          unit="нед"
          type="number"
          min={1}
          max={52}
          onChange={(v) => {
            const weeks = typeof v === 'number' && Number.isFinite(v) ? v : undefined;
            updateGoals({ cycleWeeks: weeks });
            updatePharma({ trainingCycleWeeks: weeks } as any);
          }}
          placeholder="—"
        />
        <PopupValueEditor
          label="Срок достижения"
          value={goals.goalTimelineWeeks}
          unit="нед"
          type="number"
          min={1}
          max={104}
          onChange={(v) => updateGoals({ goalTimelineWeeks: v })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Целевой вес"
          value={targetWeight != null ? weightToDisplay(targetWeight, units) : undefined}
          unit={weightUnitLabel(units)}
          type="number"
          min={imperial ? 66 : 30}
          max={imperial ? 551 : 250}
          step={0.5}
          onChange={(v) => {
            const next = typeof v === 'number' && Number.isFinite(v) && v > 0 ? weightFromDisplay(v, units) : undefined;
            // Семантика цели по весу: при установке/смене — weightKg + startWeight
            // (последний вес дневника) + createdAt, при очистке — снять всё и в
            // профиле; при той же цели метаданные не перезаписываются.
            const res = applyWeightGoalMeta(next);
            if (!res.ok) {
              if (res.error === 'diary_write_failed') {
                // Дневник не записан и профиль не зеркалился — не двигаем локальное
                // состояние, чтобы UI показывал прежнюю цель, а не ложный успех.
                toastStore.error(
                  pick(
                    locale,
                    '⚠ Не удалось сохранить цель по весу: недостаточно места на устройстве',
                    '⚠ Could not save weight goal: not enough storage on the device',
                  ),
                );
                return;
              }
              toastStore.error(
                pick(
                  locale,
                  '⚠ Цель сохранена в дневник, но не синхронизирована с профилем: недостаточно места на устройстве',
                  '⚠ Goal saved to the diary but not synced to the profile: not enough storage on the device',
                ),
              );
            }
            // Синхронизируем локальное состояние с записью/очисткой: иначе после
            // очистки targetWeight ?? diaryWeightGoal вернёт старое значение.
            setDiaryWeightGoal(next);
            updateGoals({ targetWeight: next });
          }}
          placeholder="—"
        />
        <PopupValueEditor
          label="Целевой % жира"
          value={goals.targetBodyFat}
          unit="%"
          type="number"
          min={3}
          max={50}
          step={0.5}
          onChange={(v) => updateGoals({ targetBodyFat: v })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Категория ББ"
          value={goals.bbCategory}
          type="select"
          options={BB_CATEGORIES}
          onChange={(v) => updateGoals({ bbCategory: v })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Этап жизни"
          value={goals.lifeStage}
          type="select"
          options={LIFE_STAGES}
          onChange={(v) => updateGoals({ lifeStage: v })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Дата шоу"
          value={goals.peakShowDay}
          type="date"
          onChange={(v) => {
            const day = normalizeDateValue(v);
            updateGoals(day ? { peakShowDay: day, peakWeek: true } : { peakShowDay: undefined, peakWeek: false });
          }}
          placeholder="YYYY-MM-DD (peak week)"
        />
      </FieldRow>

      {delta !== null && delta !== 0 && (
        <div
          style={{
            marginTop: 14,
            padding: 15,
            borderRadius: 18,
            background: `linear-gradient(135deg, ${withAlpha(deltaTone, '24')}, ${withAlpha(deltaTone, '0a')})`,
            border: `1px solid ${withAlpha(deltaTone, '47')}`,
            boxShadow: `0 8px 24px ${withAlpha(deltaTone, '24')}, inset 0 1px 0 rgba(255,255,255,0.08)`,
            display: 'flex',
            alignItems: 'center',
            gap: 13,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 19,
              color: '#fff',
              background: `linear-gradient(135deg, ${withAlpha(deltaTone, '66')}, ${withAlpha(deltaTone, '26')})`,
              border: `1px solid ${withAlpha(deltaTone, '73')}`,
            }}
          >
            {delta > 0 ? '⬆' : '⬇'}
          </span>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: '#fff',
                letterSpacing: '-0.2px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {delta > 0
                ? pick(
                    locale,
                    `До цели: набрать ${formatWeight(delta, units)}`,
                    `To goal: gain ${formatWeight(delta, units)}`,
                  )
                : pick(
                    locale,
                    `До цели: сбросить ${formatWeight(Math.abs(delta), units)}`,
                    `To goal: lose ${formatWeight(Math.abs(delta), units)}`,
                  )}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'rgba(255,255,255,0.6)',
                marginTop: 3,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {pick(
                locale,
                `Текущий вес: ${currentWeight != null ? formatWeight(currentWeight, units) : '—'} → цель: ${targetWeight != null ? formatWeight(targetWeight, units) : '—'}`,
                `Current weight: ${currentWeight != null ? formatWeight(currentWeight, units) : '—'} → goal: ${targetWeight != null ? formatWeight(targetWeight, units) : '—'}`,
              )}
            </div>
          </div>
        </div>
      )}
    </AccordionSection>
  );
});
