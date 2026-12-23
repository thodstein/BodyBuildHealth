/**
 * StrengthSportGymProfilesBlock.tsx — блок «Профили зала» конструктора ТА/стронг
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import {
  gymProfileMatchesEquipment,
  type SSGymProfile,
} from '../../../engines/strength-sport/strength-sport-gym-profiles.engine';
import { BTN_SMALL, EQUIP_RU, GroupHeading, INPUT } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export type StrengthSportGymProfilesBlockProps = {
  gymProfileList: SSGymProfile[];
  equipment: string[];
  gymDeleteConfirmId: string | null;
  setGymDeleteConfirmId: React.Dispatch<React.SetStateAction<string | null>>;
  gymProfileName: string;
  setGymProfileName: React.Dispatch<React.SetStateAction<string>>;
  applyGymProfile: (profile: SSGymProfile) => void;
  saveCurrentGymProfile: () => void;
  confirmDeleteGymProfile: (id: string) => void;
};

export const StrengthSportGymProfilesBlock: React.FC<StrengthSportGymProfilesBlockProps> = ({
  gymProfileList,
  equipment,
  gymDeleteConfirmId,
  setGymDeleteConfirmId,
  gymProfileName,
  setGymProfileName,
  applyGymProfile,
  saveCurrentGymProfile,
  confirmDeleteGymProfile,
}) => {
  const { L } = useSsT();
  return (
    <div data-ss="gym-profiles" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
      <GroupHeading icon="🏷️" text={L('Профили зала')} desc={L('Пресеты и свои наборы — клик применяет инвентарь')} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {gymProfileList.map((gp) => {
          const active = gymProfileMatchesEquipment(gp, equipment);
          return (
            <div
              key={gp.id}
              data-ss="gym-profile-item"
              data-profile-id={gp.id}
              data-builtin={gp.builtin ? 'true' : 'false'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}
            >
              <button
                type="button"
                data-ss="gym-profile-apply"
                aria-pressed={active}
                title={gp.equipment.map((eq) => L((EQUIP_RU as any)[eq] || eq)).join(', ')}
                onClick={() => applyGymProfile(gp)}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  ...(active ? { border: '1px solid rgba(0,230,138,0.55)', background: 'rgba(0,230,138,0.14)' } : {}),
                }}
              >
                {gp.builtin ? '★ ' : ''}
                {gp.name}
              </button>
              {!gp.builtin &&
                (gymDeleteConfirmId === gp.id ? (
                  <>
                    <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>{L('Удалить?')}</span>
                    <button
                      type="button"
                      data-ss="gym-profile-delete-confirm"
                      onClick={() => confirmDeleteGymProfile(gp.id)}
                      style={{
                        ...BTN_SMALL,
                        minHeight: 44,
                        background: 'rgba(255,59,48,0.18)',
                        color: '#ff6b60',
                      }}
                    >
                      {L('Да')}
                    </button>
                    <button
                      type="button"
                      data-ss="gym-profile-delete-cancel"
                      onClick={() => setGymDeleteConfirmId(null)}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      {L('Отмена')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-ss="gym-profile-delete"
                    aria-label={L(`Удалить профиль: ${gp.name}`, `Delete profile: ${gp.name}`)}
                    onClick={() => setGymDeleteConfirmId(gp.id)}
                    style={{ ...BTN_SMALL, minHeight: 44 }}
                  >
                    {L('Удалить')}
                  </button>
                ))}
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          type="text"
          data-ss="gym-profile-name"
          aria-label={L('Название профиля зала')}
          placeholder={L('напр.: Мой зал')}
          maxLength={40}
          value={gymProfileName}
          onChange={(e) => setGymProfileName(e.target.value)}
          style={{ ...INPUT, flex: 1, minWidth: 160 }}
        />
        <button
          type="button"
          data-ss="gym-profile-save"
          onClick={saveCurrentGymProfile}
          style={{ ...BTN_SMALL, minHeight: 44 }}
        >
          {L('💾 Сохранить профиль')}
        </button>
      </div>
    </div>
  );
};
