/**
 * CalendarScreen — самостоятельный экран «Календарь» (планировщик вынесен
 * из профиля). Контент — ProfilePlannerTab: календарь задач + авто-события
 * из тренировок, инъекций, БАДов, питания, анализов и взвешивания.
 */
import React from 'react';
import { ToolScreenShell, athleteIdFromSubTab } from './ProfileScreen_v2/ToolScreenShell';
import { ProfilePlannerTab } from './ProfileScreen_v2/ProfilePlannerTab';

export const CalendarScreen: React.FC<{ initialSubTab?: string; onBack?: () => void }> = ({
  initialSubTab,
  onBack,
}) => {
  const athleteId = athleteIdFromSubTab(initialSubTab);
  return (
    <ToolScreenShell
      title="Календарь"
      subtitle="Задачи и события из ваших планов · авто-сохранение"
      icon="clock"
      color="#60a5fa"
      onBack={onBack}
      testId="calendar"
    >
      <ProfilePlannerTab key={athleteId ?? 'all'} initialAthleteId={athleteId} />
    </ToolScreenShell>
  );
};
