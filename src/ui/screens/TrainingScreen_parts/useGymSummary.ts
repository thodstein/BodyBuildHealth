/**
 * useGymSummary.ts — общий источник сводки «Зал и инвентарь» (R-06 / P3-9).
 *
 * Логика чтения активного профиля зала, проверки «профиль по умолчанию»,
 * подписки на storage и расчёта строк сводки/оборудования раньше дублировалась
 * в StudioGymSummaryCard и QualityHub. Теперь оба потребителя берут состояние
 * из `useGymSummary()`, а текст — из `gymSummaryParts()` / `gymEquipmentLine()`;
 * разметка (data-атрибуты, классы, aria) остаётся на стороне компонентов.
 */
import { useEffect, useState } from 'react';
import {
  GYM_ACTIVE_PROFILE_KEY,
  GYM_PROFILES_KEY,
  activeGymProfile,
  defaultGymProfiles,
  type GymProfile,
} from '../../../engines/gym-profile.engine';

/** Активный профиль зала; при недоступном/битом хранилище — дефолтный «Зал». */
export function readActiveGym(): GymProfile {
  try {
    return activeGymProfile();
  } catch {
    return defaultGymProfiles()[0];
  }
}

/** Дефолтный профиль (не сохранён кастомный зал) — показываем честную подсказку. */
export function isDefaultGymProfile(profile: GymProfile): boolean {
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

/** Поля сводки активного зала: имя, гриф, блины, шаг гантелей и тренажёров. */
export interface GymSummaryParts {
  name: string;
  barWeightKg: number;
  plateCount: number;
  platesText: string;
  dumbbellStepKg: number;
  machineStepKg: number;
}

/** Чистый расчёт полей сводки из активного профиля зала. */
export function gymSummaryParts(profile: GymProfile): GymSummaryParts {
  return {
    name: profile.name,
    barWeightKg: profile.barWeightKg,
    plateCount: profile.platesKg.length,
    platesText: profile.platesKg.join(' / '),
    dumbbellStepKg: profile.dumbbellStepKg,
    machineStepKg: profile.machineStepKg,
  };
}

/** Строка оборудования зала; null для пустого списка — блок не рендерится. */
export function gymEquipmentLine(profile: GymProfile): string | null {
  if (!profile.equipment || profile.equipment.length === 0) return null;
  return `Оборудование: ${profile.equipment.join(', ')}`;
}

export interface GymSummaryState {
  gymProfile: GymProfile;
  setGymProfile: (profile: GymProfile) => void;
  gymSheetOpen: boolean;
  setGymSheetOpen: (open: boolean) => void;
  gymIsDefault: boolean;
  gymSummary: GymSummaryParts;
  gymEquipment: string | null;
}

/** Состояние сводки «Зал и инвентарь» + подписка на storage ключей профиля зала. */
export function useGymSummary(): GymSummaryState {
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

  return {
    gymProfile,
    setGymProfile,
    gymSheetOpen,
    setGymSheetOpen,
    gymIsDefault: isDefaultGymProfile(gymProfile),
    gymSummary: gymSummaryParts(gymProfile),
    gymEquipment: gymEquipmentLine(gymProfile),
  };
}
