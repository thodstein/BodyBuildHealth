/**
 * UserGoalsSection — секция "Цели" вкладки Пользователь.
 * Использует PopupValueEditor для ввода значений через попап.
 */
import React from 'react';
import { useSectionState } from '../hooks/useSectionState';
import { AccordionSection, FieldRow, PopupValueEditor, colors } from '../ui';
import { NativeIcon } from '../../../native/NativeIcons';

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
  const [goals, updateGoals] = useSectionState('goals');
  const [training, updateTraining] = useSectionState('training');
  const [, updatePharma] = useSectionState('pharma');
  // Тот же честный источник, что и в «1.1 Личные данные»: на чистой установке
  // не показываем демо-вес 70 кг как текущий (seed тренера при этом виден).
  const [personal] = useSectionState('personal');

  const delta =
    goals.targetWeight && personal.weight && personal.weight > 0
      ? Math.round((goals.targetWeight - personal.weight) * 10) / 10
      : null;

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
          value={goals.targetWeight}
          unit="кг"
          type="number"
          min={30}
          max={250}
          step={0.5}
          onChange={(v) => updateGoals({ targetWeight: v })}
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
          type="text"
          onChange={(v) => {
            const day = typeof v === 'string' ? v.trim() : '';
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
            background: `linear-gradient(135deg, ${delta > 0 ? 'rgba(52,211,153,0.14)' : 'rgba(245,158,11,0.14)'}, ${delta > 0 ? 'rgba(52,211,153,0.04)' : 'rgba(245,158,11,0.04)'})`,
            border: `1px solid ${delta > 0 ? 'rgba(52,211,153,0.28)' : 'rgba(245,158,11,0.28)'}`,
            boxShadow: `0 8px 24px ${delta > 0 ? 'rgba(52,211,153,0.14)' : 'rgba(245,158,11,0.14)'}, inset 0 1px 0 rgba(255,255,255,0.08)`,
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
              background: `linear-gradient(135deg, ${delta > 0 ? 'rgba(52,211,153,0.4), rgba(52,211,153,0.15)' : 'rgba(245,158,11,0.4), rgba(245,158,11,0.15)'})`,
              border: `1px solid ${delta > 0 ? 'rgba(52,211,153,0.45)' : 'rgba(245,158,11,0.45)'}`,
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
              {delta > 0 ? `До цели: набрать ${delta} кг` : `До цели: сбросить ${Math.abs(delta)} кг`}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'rgba(255,255,255,0.6)',
                marginTop: 3,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Текущий вес: {personal.weight} кг → цель: {goals.targetWeight} кг
            </div>
          </div>
        </div>
      )}
    </AccordionSection>
  );
});
