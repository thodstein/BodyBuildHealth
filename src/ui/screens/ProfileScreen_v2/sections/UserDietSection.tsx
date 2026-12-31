/**
 * UserDietSection — секция "Питание" вкладки Пользователь.
 * Использует PopupValueEditor для ввода значений через попап.
 */
import React from 'react';
import { useSectionState } from '../hooks/useSectionState';
import { AccordionSection, FieldRow, PopupValueEditor, BoolChip, GroupHeader, colors, withAlpha } from '../ui';
import { tr, useLocale } from '../profile-i18n';
import { NativeIcon } from '../../../native/NativeIcons';
import { ALLERGEN_LIST } from '../../../../core/contraindications';

const DIET_TYPES = [
  { id: 'omnivore', label: 'Омнивор' },
  { id: 'vegetarian', label: 'Вегетарианец' },
  { id: 'vegan', label: 'Веган' },
  { id: 'pescatarian', label: 'Пескетарианец' },
  { id: 'keto', label: 'Кето' },
  { id: 'paleo', label: 'Палео' },
  { id: 'mediterranean', label: 'Средиземноморская' },
];
/** Планировщик (IndividualPlanContext/recipe-engine) понимает только basic|medium|advanced. */
export const COOKING_SKILLS = [
  { id: 'basic', label: 'Базовый' },
  { id: 'medium', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
];

/** Легаси-значения профиля ('none'/'intermediate') показываем как актуальные. */
export function normalizeCookingSkill(v: unknown): string | undefined {
  if (typeof v !== 'string' || v === '') return undefined;
  if (v === 'none') return 'basic';
  if (v === 'intermediate') return 'medium';
  return v;
}

export const UserDietSection: React.FC = React.memo(function UserDietSection() {
  const locale = useLocale();
  const [nutrition, updateNutrition] = useSectionState('nutrition');

  const toggle = (
    key:
      'foodAllergies' | 'foodIntolerances' | 'excludedFoods' | 'preferredFoods' | 'tasteProfile' | 'excludedCategories',
    id: string,
  ) => {
    const arr = Array.isArray((nutrition as any)[key]) ? (nutrition as any)[key] : [];
    const next = arr.includes(id) ? arr.filter((x: string) => x !== id) : [...arr, id];
    updateNutrition({ [key]: next } as any);
  };

  return (
    <AccordionSection
      id="profile-section-1-3"
      title="1.3 Питание"
      subtitle="Диета, аллергии, макронутриенты, БАДы, лекарства"
      icon={<NativeIcon name="leaf" size={20} />}
      color={colors.green}
    >
      <FieldRow cols={3}>
        <PopupValueEditor
          label="Тип питания"
          value={nutrition.dietType}
          type="select"
          options={DIET_TYPES}
          onChange={(v) => updateNutrition({ dietType: v as any })}
          placeholder="—"
        />
        {/* Число приёмов — АВТО (выбор пользователя убран): планировщик подбирает
            количество по ёмкости нормальной тарелки (белок/угли/ккал на приём),
            тренировочные peri-окна и окна болюсов идут сверх. Значение в профиле —
            производное от последнего собранного плана (для отчётов), не настройка. */}
        <div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)', marginBottom: 2 }}>
            {tr(locale, 'Приёмов пищи в день')}
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>
            {typeof nutrition.mealsPerDay === 'number' && nutrition.mealsPerDay > 0 ? nutrition.mealsPerDay : '—'}
            <span style={{ fontWeight: 400, fontSize: 10, marginLeft: 4 }}>{tr(locale, '· авто')}</span>
          </div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)', marginTop: 2 }}>
            {tr(locale, 'Подбирает планировщик по ёмкости тарелки')}
          </div>
        </div>
        <PopupValueEditor
          label="Навык готовки"
          value={normalizeCookingSkill(nutrition.cookingSkill)}
          type="select"
          options={COOKING_SKILLS}
          onChange={(v) => updateNutrition({ cookingSkill: v as any })}
          placeholder="—"
        />
      </FieldRow>

      <div style={{ marginBottom: 16 }}>
        <GroupHeader icon={<NativeIcon name="alertTriangle" size={14} />} title="Аллергии" color={colors.danger} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ALLERGEN_LIST.map((a) => (
            <BoolChip
              key={a.id}
              label={a.label}
              checked={(Array.isArray(nutrition.foodAllergies) ? nutrition.foodAllergies : []).includes(a.id)}
              onChange={() => toggle('foodAllergies', a.id)}
              color={colors.danger}
            />
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <GroupHeader
          icon={<NativeIcon name="alertTriangle" size={14} />}
          title="Непереносимости"
          color={colors.warning}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ALLERGEN_LIST.map((a) => (
            <BoolChip
              key={a.id}
              label={a.label}
              checked={(Array.isArray(nutrition.foodIntolerances) ? nutrition.foodIntolerances : []).includes(a.id)}
              onChange={() => toggle('foodIntolerances', a.id)}
              color={colors.warning}
            />
          ))}
        </div>
      </div>

      <FieldRow cols={3}>
        <PopupValueEditor
          label="Белок/кг"
          value={nutrition.proteinPerKg}
          unit="г/кг"
          type="number"
          min={0.8}
          max={4}
          step={0.1}
          onChange={(v) => updateNutrition({ proteinPerKg: v ?? undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Клетчатка"
          value={nutrition.fiberG}
          unit="г/день"
          type="number"
          min={10}
          max={80}
          onChange={(v) => updateNutrition({ fiberG: v ?? undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Омега-3"
          value={nutrition.omega3G}
          unit="г/день"
          type="number"
          min={0}
          max={10}
          step={0.1}
          onChange={(v) => updateNutrition({ omega3G: v ?? undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Натрий"
          value={nutrition.sodiumG}
          unit="г/день"
          type="number"
          min={0.5}
          max={10}
          step={0.1}
          onChange={(v) => updateNutrition({ sodiumG: v ?? undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Калий"
          value={nutrition.potassiumG}
          unit="г/день"
          type="number"
          min={0.5}
          max={10}
          step={0.1}
          onChange={(v) => updateNutrition({ potassiumG: v ?? undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Алкоголь в неделю"
          value={nutrition.alcoholPerWeek}
          unit="порций"
          type="number"
          min={0}
          max={30}
          onChange={(v) => updateNutrition({ alcoholPerWeek: v ?? undefined })}
          placeholder="—"
        />
      </FieldRow>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        <BoolChip
          label="Гистамин-чувствительность"
          checked={nutrition.histamineSensitive}
          onChange={(v) => updateNutrition({ histamineSensitive: v })}
          color={colors.warning}
        />
        <BoolChip
          label="Низкоуглеводный вечер"
          checked={!!nutrition.eveningLowCarb}
          onChange={(v) => updateNutrition({ eveningLowCarb: v })}
        />
      </div>

      <div
        style={{
          display: 'flex',
          gap: 10,
          marginTop: 12,
          padding: '11px 13px',
          borderRadius: 14,
          background: withAlpha(colors.green, '12'),
          border: `1px solid ${withAlpha(colors.green, '33')}`,
          fontSize: 11.5,
          color: 'rgba(255,255,255,0.75)',
          lineHeight: 1.5,
        }}
      >
        <span aria-hidden="true" style={{ flexShrink: 0, display: 'inline-flex' }}>
          <NativeIcon name="info" size={14} />
        </span>
        <span>
          {locale === 'en' ? (
            <>
              Supplements and medications are managed in the <b>Support calculator</b> (via{' '}
              <code>nutrition.currentSupplements/Medications</code>). General preferences are stored here.
            </>
          ) : (
            <>
              БАДы и лекарства управляются в <b>Калькуляторе поддержки</b> (через{' '}
              <code>nutrition.currentSupplements/Medications</code>). Здесь хранятся общие предпочтения.
            </>
          )}
        </span>
      </div>
    </AccordionSection>
  );
});
