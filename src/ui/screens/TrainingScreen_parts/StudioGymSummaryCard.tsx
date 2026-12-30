/**
 * StudioGymSummaryCard.tsx — X-09/L-V5 «Мульти-зал и инвентарь во всех студиях».
 *
 * Компактная сводка активного профиля зала для студий «Суставы», «Сила» и
 * «Периодизация»: имя зала, гриф, блины, шаг гантелей/тренажёров, оборудование,
 * подсказка «Профиль зала по умолчанию» и кнопка «Зал и инвентарь» (44px),
 * открывающая GymProfileSheet. Слушает storage-события ключей профиля и
 * onProfileChanged, чтобы сводка обновлялась без перемонтирования.
 *
 * Логика чтения профиля намеренно продублирована с QualityHub (референс
 * X-09): QualityHub в этой задаче не рефакторим, чтобы не рисковать регрессией.
 */
import React, { useEffect, useState } from 'react';
import { GymProfileSheet } from '../SRCBBScreen_parts/session-player/GymProfileSheet';
import {
  GYM_ACTIVE_PROFILE_KEY,
  GYM_PROFILES_KEY,
  activeGymProfile,
  defaultGymProfiles,
  type GymProfile,
} from '../../../engines/gym-profile.engine';
import { ActionRow, Worksheet } from './StudioKit';

/** Активный профиль зала; при недоступном/битом хранилище — дефолтный «Зал». */
function readActiveGym(): GymProfile {
  try {
    return activeGymProfile();
  } catch {
    return defaultGymProfiles()[0];
  }
}

/** Дефолтный профиль (не сохранён кастомный зал) — показываем честную подсказку. */
function isDefaultGymProfile(profile: GymProfile): boolean {
  const d = defaultGymProfiles()[0];
  if (!d) return true;
  return (
    profile.id === d.id &&
    profile.name === d.name &&
    profile.barWeightKg === d.barWeightKg &&
    profile.platesKg.join(',') === d.platesKg.join(',') &&
    profile.dumbbellStepKg === d.dumbbellStepKg &&
    profile.machineStepKg === d.machineStepKg &&
    (profile.equipment || []).join(',') === (d.equipment || []).join(',')
  );
}

export interface StudioGymSummaryCardProps {
  /** true (по умолчанию) — обёртка Worksheet «Зал и инвентарь»; false — только содержимое. */
  asWorksheet?: boolean;
  className?: string;
}

export const StudioGymSummaryCard: React.FC<StudioGymSummaryCardProps> = ({ asWorksheet = true, className }) => {
  const [gymProfile, setGymProfile] = useState<GymProfile>(() => readActiveGym());
  const [gymSheetOpen, setGymSheetOpen] = useState(false);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === GYM_PROFILES_KEY || e.key === GYM_ACTIVE_PROFILE_KEY) {
        setGymProfile(readActiveGym());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const gymIsDefault = isDefaultGymProfile(gymProfile);

  const content = (
    <>
      <div className="tstudio-small" data-gym="summary">
        <b>{gymProfile.name}</b> · гриф {gymProfile.barWeightKg} кг · блинов: {gymProfile.platesKg.length} (
        {gymProfile.platesKg.join(' / ')} кг) · гантели: шаг {gymProfile.dumbbellStepKg} кг · тренажёры: шаг{' '}
        {gymProfile.machineStepKg} кг
      </div>
      {gymProfile.equipment && gymProfile.equipment.length > 0 ? (
        <div className="tstudio-small tstudio-muted" data-gym="equipment">
          Оборудование: {gymProfile.equipment.join(', ')}
        </div>
      ) : null}
      {gymIsDefault ? (
        <div className="tstudio-small tstudio-muted" data-gym="default-hint">
          Профиль зала по умолчанию
        </div>
      ) : null}
      <ActionRow>
        <button
          type="button"
          className="tstudio-btn"
          data-gym="open-profile"
          aria-label="Зал и инвентарь"
          onClick={() => setGymSheetOpen(true)}
        >
          Зал и инвентарь
        </button>
      </ActionRow>
    </>
  );

  return (
    <>
      {asWorksheet ? (
        <Worksheet
          label="Зал и инвентарь"
          desc="Активный профиль зала: гриф, блины и шаг веса — общий для калькулятора блинов и выбора веса"
          className={className}
        >
          {content}
        </Worksheet>
      ) : (
        <div className={className} data-gym="card">
          {content}
        </div>
      )}
      <GymProfileSheet
        open={gymSheetOpen}
        onClose={() => setGymSheetOpen(false)}
        onProfileChanged={(profile) => setGymProfile(profile)}
      />
    </>
  );
};

export default StudioGymSummaryCard;
