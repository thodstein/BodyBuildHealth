/**
 * strength-sport-gym-profiles-handlers.ts — обработчики профилей зала
 * (вынесены из StrengthSportConstructor.tsx без изменения поведения).
 */
import type { Dispatch, SetStateAction } from 'react';
import {
  deleteGymProfile,
  equipmentForGymProfile,
  loadGymProfiles,
  saveGymProfiles,
  upsertGymProfile,
  type SSGymProfile,
} from '../../../engines/strength-sport/strength-sport-gym-profiles.engine';

export type StrengthSportGymProfileHandlerDeps = {
  equipment: string[];
  setEquipment: Dispatch<SetStateAction<string[]>>;
  gymProfiles: SSGymProfile[];
  setGymProfiles: Dispatch<SetStateAction<SSGymProfile[]>>;
  gymProfileName: string;
  setGymProfileName: Dispatch<SetStateAction<string>>;
  setGymDeleteConfirmId: Dispatch<SetStateAction<string | null>>;
  setMsg: (s: string) => void;
  clearMsgLater: (ms: number) => void;
};

export function createStrengthSportGymProfileHandlers({
  equipment,
  setEquipment,
  gymProfiles,
  setGymProfiles,
  gymProfileName,
  setGymProfileName,
  setGymDeleteConfirmId,
  setMsg,
  clearMsgLater,
}: StrengthSportGymProfileHandlerDeps) {
  const applyGymProfile = (profile: SSGymProfile) => {
    const nextEquipment = equipmentForGymProfile(profile);
    if (!nextEquipment.length) {
      setMsg('⚠ Профиль без доступных снарядов — не применён');
      clearMsgLater(2600);
      return;
    }
    setEquipment(nextEquipment);
    setGymDeleteConfirmId(null);
    setMsg(`✦ Профиль зала применён: ${profile.name}`);
    clearMsgLater(2200);
  };
  /** Сохранить текущий набор оборудования как пользовательский профиль (честно о квоте). */
  const saveCurrentGymProfile = () => {
    let stored: SSGymProfile[] = [];
    try {
      stored = loadGymProfiles();
    } catch {
      stored = [];
    }
    const res = upsertGymProfile(stored, { name: gymProfileName, equipment });
    const saved = res.profile;
    if (!res.ok || !saved) {
      setMsg(`⚠ ${res.error || 'Профиль не сохранён'}`);
      clearMsgLater(3000);
      return;
    }
    if (!saveGymProfiles(res.profiles)) {
      setMsg('⚠ Профиль не сохранён (квота/хранилище недоступно)');
      clearMsgLater(3200);
      return;
    }
    setGymProfiles(res.profiles);
    setGymProfileName('');
    setGymDeleteConfirmId(null);
    setMsg(`✦ Профиль сохранён: ${saved.name}`);
    clearMsgLater(2200);
  };
  /** Удалить пользовательский профиль после inline-подтверждения (без window.confirm). */
  const confirmDeleteGymProfile = (id: string) => {
    const res = deleteGymProfile(gymProfiles, id);
    if (!res.ok) {
      setGymDeleteConfirmId(null);
      setMsg(`⚠ ${res.error || 'Профиль не удалён'}`);
      clearMsgLater(3000);
      return;
    }
    if (!saveGymProfiles(res.profiles)) {
      setGymDeleteConfirmId(null);
      setMsg('⚠ Профиль не удалён (квота/хранилище недоступно)');
      clearMsgLater(3200);
      return;
    }
    setGymProfiles(res.profiles);
    setGymDeleteConfirmId(null);
    setMsg('✦ Профиль зала удалён');
    clearMsgLater(2200);
  };
  return { applyGymProfile, saveCurrentGymProfile, confirmDeleteGymProfile };
}
