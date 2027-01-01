/**
 * CalendarScreen — самостоятельный экран «Календарь» (планировщик вынесен
 * из профиля). Контент — ProfilePlannerTab: календарь задач + авто-события
 * из тренировок, инъекций, БАДов, питания, анализов и взвешивания.
 * Волна W2d: v2-оболочка ToolScreenShell (ScreenHeader/Icon, токены).
 */
import React from 'react';
import { ToolScreenShell, athleteIdFromSubTab, taskFromSubTab } from './ProfileScreen_v2/ToolScreenShell';
import { ProfilePlannerTab } from './ProfileScreen_v2/ProfilePlannerTab';
import { pick, useLocale } from './ProfileScreen_v2/profile-i18n';

export const CalendarScreen: React.FC<{ initialSubTab?: string; onBack?: () => void }> = ({
  initialSubTab,
  onBack,
}) => {
  const locale = useLocale();
  const athleteId = athleteIdFromSubTab(initialSubTab);
  const initialTask = taskFromSubTab(initialSubTab);
  return (
    <ToolScreenShell
      title={pick(locale, 'Календарь', 'Calendar')}
      subtitle={pick(
        locale,
        'Задачи и события из ваших планов · авто-сохранение',
        'Tasks and events from your plans · autosave',
      )}
      icon="calendar"
      color="var(--info)"
      onBack={onBack}
      testId="calendar"
    >
      <div className="ath-scope w2d-embed">
        {/* subtab в key: переход из поиска к другой задаче перемонтирует вкладку. */}
        <ProfilePlannerTab
          key={`${athleteId ?? 'all'}:${initialSubTab ?? ''}`}
          initialAthleteId={athleteId}
          initialTask={initialTask ?? null}
        />
      </div>
    </ToolScreenShell>
  );
};
