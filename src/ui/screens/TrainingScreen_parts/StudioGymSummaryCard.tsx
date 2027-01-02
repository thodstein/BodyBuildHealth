/**
 * StudioGymSummaryCard.tsx — X-09/L-V5 «Мульти-зал и инвентарь во всех студиях».
 *
 * Компактная сводка активного профиля зала для студий «Суставы», «Сила» и
 * «Периодизация»: имя зала, гриф, блины, шаг гантелей/тренажёров, оборудование,
 * подсказка «Профиль зала по умолчанию» и кнопка «Зал и инвентарь» (44px),
 * открывающая GymProfileSheet. Слушает storage-события ключей профиля и
 * onProfileChanged, чтобы сводка обновлялась без перемонтирования.
 *
 * Состояние, подписка и расчёт сводки — в общем `useGymSummary` (R-06),
 * том же, что использует QualityHub.
 */
import React from 'react';
import { GymProfileSheet } from '../SRCBBScreen_parts/session-player/GymProfileSheet';
import { ActionRow, Worksheet } from './StudioKit';
import { useGymSummary } from './useGymSummary';

export interface StudioGymSummaryCardProps {
  /** true (по умолчанию) — обёртка Worksheet «Зал и инвентарь»; false — только содержимое. */
  asWorksheet?: boolean;
  className?: string;
}

export const StudioGymSummaryCard: React.FC<StudioGymSummaryCardProps> = ({ asWorksheet = true, className }) => {
  const { gymSummary, gymEquipment, gymIsDefault, gymSheetOpen, setGymSheetOpen, setGymProfile } = useGymSummary();

  const content = (
    <>
      <div className="tstudio-small" data-gym="summary">
        <b>{gymSummary.name}</b> · гриф {gymSummary.barWeightKg} кг · блинов: {gymSummary.plateCount} (
        {gymSummary.platesText} кг) · гантели: шаг {gymSummary.dumbbellStepKg} кг · тренажёры: шаг{' '}
        {gymSummary.machineStepKg} кг
      </div>
      {gymEquipment ? (
        <div className="tstudio-small tstudio-muted" data-gym="equipment">
          {gymEquipment}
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
