/**
 * UserPersonalSection — секция "Основное" вкладки Пользователь.
 * Личные данные + антропометрия + контакты.
 * Использует PopupValueEditor для ввода значений через попап.
 */
import React from 'react';
import { useProfileSection, useProfileRefresh, updateProfile } from '../../../../core/profile-manager';
import { useSectionState } from '../hooks/useSectionState';
import { AccordionSection, FieldRow, PopupValueEditor, colors, withAlpha } from '../ui';
import { pick, tr, useLocale } from '../profile-i18n';
import { NativeIcon } from '../../../native/NativeIcons';
import {
  formatWeight,
  heightInputUnitLabel,
  lengthFromDisplay,
  lengthToDisplay,
  normalizeProfileUnits,
  weightFromDisplay,
  weightToDisplay,
  weightUnitLabel,
} from '../../../../core/profile-units';

const BLOOD_TYPES: { id: string; label: string }[] = [
  { id: 'I+', label: 'I (резус +)' },
  { id: 'I-', label: 'I (резус −)' },
  { id: 'II+', label: 'II (резус +)' },
  { id: 'II-', label: 'II (резус −)' },
  { id: 'III+', label: 'III (резус +)' },
  { id: 'III-', label: 'III (резус −)' },
  { id: 'IV+', label: 'IV (резус +)' },
  { id: 'IV-', label: 'IV (резус −)' },
];
const SEX_OPTIONS = [
  { id: 'male', label: '♂ Мужской' },
  { id: 'female', label: '♀ Женский' },
];

export const UserPersonalSection: React.FC = React.memo(function UserPersonalSection() {
  const locale = useLocale();
  const [personal, updatePersonal] = useSectionState('personal');
  const [system, setSystem] = useProfileSection('system');
  const profile = useProfileRefresh();
  const units = normalizeProfileUnits((system as { preferredUnits?: unknown } | undefined)?.preferredUnits);
  const imperial = units === 'imperial';

  const filled = [personal.age, personal.sex, personal.height, personal.weight, personal.bodyFat].filter(
    (v) => v !== undefined && v !== null && v !== 0,
  ).length;

  return (
    <AccordionSection
      id="profile-section-1-1"
      title="1.1 Основное"
      subtitle="Личные данные, антропометрия, контакты"
      icon={<NativeIcon name="user" size={20} />}
      color={colors.primary}
      defaultOpen
      badge={pick(locale, `${filled}/5 заполнено`, `${filled}/5 filled`)}
    >
      <FieldRow cols={3}>
        <PopupValueEditor
          label="Возраст"
          value={personal.age}
          unit="лет"
          type="number"
          min={10}
          max={120}
          onChange={(v) => updatePersonal({ age: v ?? undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Пол"
          value={personal.sex}
          type="select"
          options={SEX_OPTIONS}
          onChange={(v) => updatePersonal({ sex: v as 'male' | 'female' })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Группа крови"
          value={personal.bloodType}
          type="select"
          options={BLOOD_TYPES}
          onChange={(v) => updatePersonal({ bloodType: v })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Рост"
          value={personal.height != null ? lengthToDisplay(personal.height, units) : undefined}
          unit={heightInputUnitLabel(units)}
          type="number"
          min={imperial ? 39 : 100}
          max={imperial ? 99 : 250}
          step={0.1}
          onChange={(v) => updatePersonal({ height: typeof v === 'number' ? lengthFromDisplay(v, units) : undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="Вес"
          value={personal.weight != null ? weightToDisplay(personal.weight, units) : undefined}
          unit={weightUnitLabel(units)}
          type="number"
          min={imperial ? 66 : 30}
          max={imperial ? 551 : 250}
          step={0.1}
          onChange={(v) => updatePersonal({ weight: typeof v === 'number' ? weightFromDisplay(v, units) : undefined })}
          placeholder="—"
        />
        <PopupValueEditor
          label="% жира"
          value={personal.bodyFat}
          unit="%"
          type="number"
          min={3}
          max={60}
          step={0.1}
          onChange={(v) => updatePersonal({ bodyFat: v ?? undefined })}
          placeholder="—"
        />
      </FieldRow>

      <div style={{ height: 1, background: 'rgba(255,255,255,0.07)', margin: '14px 0' }} />

      <div
        style={{
          borderRadius: 16,
          padding: 13,
          background: 'rgba(139,92,246,0.06)',
          border: '1px solid rgba(139,92,246,0.18)',
        }}
      >
        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', marginBottom: 3, letterSpacing: '-0.1px' }}>
          {tr(locale, '📐 Антропометрия для техники')}
        </div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginBottom: 11, lineHeight: 1.45 }}>
          {tr(
            locale,
            'Размах рук и ширина плеч → подсказка по хвату в мастере «Жим — единый инструмент»; длина бедра и торса → ортопедический калькулятор JSI.',
          )}
        </div>
        <FieldRow cols={4}>
          <PopupValueEditor
            label="Размах рук"
            value={personal.armSpanCm != null ? lengthToDisplay(personal.armSpanCm, units) : undefined}
            unit={heightInputUnitLabel(units)}
            type="number"
            min={imperial ? 47 : 120}
            max={imperial ? 91 : 230}
            step={0.1}
            onChange={(v) =>
              updatePersonal({ armSpanCm: typeof v === 'number' ? lengthFromDisplay(v, units) : undefined })
            }
            placeholder="—"
          />
          <PopupValueEditor
            label="Ширина плеч (биакром.)"
            value={personal.shoulderWidthCm != null ? lengthToDisplay(personal.shoulderWidthCm, units) : undefined}
            unit={heightInputUnitLabel(units)}
            type="number"
            min={imperial ? 12 : 30}
            max={imperial ? 24 : 60}
            step={0.1}
            onChange={(v) =>
              updatePersonal({ shoulderWidthCm: typeof v === 'number' ? lengthFromDisplay(v, units) : undefined })
            }
            placeholder="—"
          />
          <PopupValueEditor
            label="Длина бедра"
            value={personal.femurLengthCm != null ? lengthToDisplay(personal.femurLengthCm, units) : undefined}
            unit={heightInputUnitLabel(units)}
            type="number"
            min={imperial ? 12 : 30}
            max={imperial ? 28 : 70}
            step={0.1}
            onChange={(v) =>
              updatePersonal({ femurLengthCm: typeof v === 'number' ? lengthFromDisplay(v, units) : undefined })
            }
            placeholder="—"
          />
          <PopupValueEditor
            label="Длина торса"
            value={personal.torsoLengthCm != null ? lengthToDisplay(personal.torsoLengthCm, units) : undefined}
            unit={heightInputUnitLabel(units)}
            type="number"
            min={imperial ? 12 : 30}
            max={imperial ? 31 : 80}
            step={0.1}
            onChange={(v) =>
              updatePersonal({ torsoLengthCm: typeof v === 'number' ? lengthFromDisplay(v, units) : undefined })
            }
            placeholder="—"
          />
        </FieldRow>
        <FieldRow cols={3}>
          <PopupValueEditor
            label="Хват жима"
            value={personal.benchGeometryPrefs?.gripWidth ?? 'auto'}
            type="select"
            options={[
              { id: 'auto', label: 'Авто (по антропометрии)' },
              { id: 'narrow', label: 'Узкий 1.0×' },
              { id: 'medium', label: 'Средний 1.3×' },
              { id: 'wide', label: 'Широкий 1.5×/81см' },
            ]}
            onChange={(v) =>
              updatePersonal({ benchGeometryPrefs: { ...(personal.benchGeometryPrefs || {}), gripWidth: v as any } })
            }
            placeholder="—"
          />
          <PopupValueEditor
            label="Локти жима"
            value={personal.benchGeometryPrefs?.elbowFlare ?? 'auto'}
            type="select"
            options={[
              { id: 'auto', label: 'Авто' },
              { id: 'tucked', label: 'Прижаты 30-45°' },
              { id: 'moderate', label: 'Умеренно 45-60°' },
              { id: 'flared', label: 'Разведены 70-80°' },
            ]}
            onChange={(v) =>
              updatePersonal({ benchGeometryPrefs: { ...(personal.benchGeometryPrefs || {}), elbowFlare: v as any } })
            }
            placeholder="—"
          />
          <PopupValueEditor
            label="Мост жима"
            value={personal.benchGeometryPrefs?.archLevel ?? 'auto'}
            type="select"
            options={[
              { id: 'auto', label: 'Авто' },
              { id: 'flat', label: 'Плоская' },
              { id: 'moderate', label: 'Средняя' },
              { id: 'high', label: 'Высокая арка' },
            ]}
            onChange={(v) =>
              updatePersonal({ benchGeometryPrefs: { ...(personal.benchGeometryPrefs || {}), archLevel: v as any } })
            }
            placeholder="—"
          />
        </FieldRow>
        <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.5)', marginTop: 8, lineHeight: 1.45 }}>
          {tr(locale, 'Хват, локти и мост — заметки о технике жима; в расчётах пока не используются.')}
        </div>
        {typeof personal.armSpanCm === 'number' && typeof personal.height === 'number' && personal.height > 0 && (
          <div
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(167,139,250,0.10)',
              border: '1px solid rgba(167,139,250,0.25)',
              fontSize: 11.5,
              color: '#c4b5fd',
              lineHeight: 1.45,
            }}
          >
            {(() => {
              const diffCm = personal.armSpanCm - personal.height;
              // diffCm — в сантиметрах; имперский порог 2 дюйма переводим в см.
              const limit = imperial ? 2 * 2.54 : 5;
              const shown = lengthToDisplay(diffCm, units);
              const lenUnit = heightInputUnitLabel(units);
              return diffCm > limit
                ? pick(
                    locale,
                    `🦴 Длинные руки +${shown} ${lenUnit} → рекомендуем узкий хват (1.0×) + прижатые локти`,
                    `🦴 Long arms +${shown} ${lenUnit} → narrow grip (1.0×) + tucked elbows recommended`,
                  )
                : diffCm < -limit
                  ? pick(
                      locale,
                      `🦴 Короткие руки ${shown} ${lenUnit} → шире хват + разведённые локти`,
                      `🦴 Short arms ${shown} ${lenUnit} → wider grip + flared elbows`,
                    )
                  : pick(
                      locale,
                      '🦴 Пропорциональное сложение — баланс 45–60°',
                      '🦴 Proportional build — 45–60° balance',
                    );
            })()}
          </div>
        )}
      </div>

      <div style={{ height: 1, background: 'rgba(255,255,255,0.07)', margin: '14px 0' }} />

      <div style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', marginBottom: 10, letterSpacing: '-0.1px' }}>
        {tr(locale, '📇 Контакты')}
      </div>
      <FieldRow cols={2}>
        <PopupValueEditor
          label="Имя"
          value={profile.name}
          type="text"
          onChange={(v) => updateProfile({ name: v })}
          placeholder="Имя"
        />
        <PopupValueEditor
          label="Электронная почта"
          value={system.email}
          type="text"
          onChange={(v) => setSystem({ email: v })}
          placeholder="example@mail.com"
        />
        <PopupValueEditor
          label="Экстренный контакт (имя)"
          value={personal.emergencyName}
          type="text"
          onChange={(v) => updatePersonal({ emergencyName: v })}
          placeholder="Имя"
        />
        <PopupValueEditor
          label="Экстренный контакт (телефон)"
          value={personal.emergencyPhone}
          type="text"
          onChange={(v) => updatePersonal({ emergencyPhone: v })}
          placeholder="+7..."
        />
      </FieldRow>

      {personal.weight && personal.height && personal.weight > 0 && personal.height > 0 && (
        <div
          style={{
            marginTop: 14,
            padding: 15,
            borderRadius: 18,
            background: `linear-gradient(135deg, ${withAlpha(colors.green, '24')}, ${withAlpha(colors.green, '0d')})`,
            border: `1px solid ${withAlpha(colors.green, '40')}`,
            boxShadow: `0 8px 24px ${withAlpha(colors.green, '1f')}, inset 0 1px 0 rgba(255,255,255,0.08)`,
          }}
        >
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 800,
              color: '#fff',
              marginBottom: 10,
              letterSpacing: '-0.1px',
            }}
          >
            {tr(locale, '📊 Композиция тела')}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <span
              style={{
                flex: '1 1 90px',
                textAlign: 'center',
                padding: '10px 8px',
                borderRadius: 13,
                background: 'rgba(0,0,0,0.3)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <span
                style={{
                  display: 'block',
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '0.8px',
                  color: 'rgba(255,255,255,0.55)',
                  marginBottom: 3,
                }}
              >
                {pick(locale, 'ИМТ', 'BMI')}
              </span>
              <b style={{ color: colors.green, fontSize: 17, fontVariantNumeric: 'tabular-nums' }}>
                {(personal.weight / Math.pow(personal.height / 100, 2)).toFixed(1)}
              </b>
            </span>
            {(() => {
              // Тощая масса = LBM — формула Mattila et al. 2001
              const bodyFat = personal.bodyFat ?? 0;
              if (bodyFat <= 0) return null;
              const lbm = personal.weight * (1 - bodyFat / 100);
              const ffmi = lbm / Math.pow(personal.height / 100, 2);
              return (
                <>
                  <span
                    style={{
                      flex: '1 1 90px',
                      textAlign: 'center',
                      padding: '10px 8px',
                      borderRadius: 13,
                      background: 'rgba(0,0,0,0.3)',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span
                      style={{
                        display: 'block',
                        fontSize: 10,
                        fontWeight: 800,
                        letterSpacing: '0.8px',
                        color: 'rgba(255,255,255,0.55)',
                        marginBottom: 3,
                      }}
                    >
                      {pick(locale, 'ТОЩАЯ МАССА', 'LEAN MASS')}
                    </span>
                    <b style={{ color: colors.green, fontSize: 17, fontVariantNumeric: 'tabular-nums' }}>
                      {formatWeight(lbm, units)}
                    </b>
                  </span>
                  <span
                    style={{
                      flex: '1 1 90px',
                      textAlign: 'center',
                      padding: '10px 8px',
                      borderRadius: 13,
                      background: 'rgba(0,0,0,0.3)',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <span
                      style={{
                        display: 'block',
                        fontSize: 10,
                        fontWeight: 800,
                        letterSpacing: '0.8px',
                        color: 'rgba(255,255,255,0.55)',
                        marginBottom: 3,
                      }}
                    >
                      FFMI
                    </span>
                    <b style={{ color: colors.green, fontSize: 17, fontVariantNumeric: 'tabular-nums' }}>
                      {ffmi.toFixed(1)}
                    </b>
                  </span>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </AccordionSection>
  );
});
