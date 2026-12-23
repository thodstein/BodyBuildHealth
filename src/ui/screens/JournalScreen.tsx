/**
 * JournalScreen — самостоятельный экран «Журнал» (журнал атлета вынесен из
 * профиля). Контент — ProfileAthleteLogTab: подходы, вес тела, тоннаж.
 */
import React from 'react';
import { ToolScreenShell, athleteIdFromSubTab } from './ProfileScreen_v2/ToolScreenShell';
import { ProfileAthleteLogTab } from './ProfileScreen_v2/ProfileAthleteLogTab';

export const JournalScreen: React.FC<{
  initialSubTab?: string;
  onBack?: () => void;
  /** Кнопка из пустого состояния «нет атлетов» → экран Режима тренера. */
  onOpenCoach?: () => void;
}> = ({ initialSubTab, onBack, onOpenCoach }) => {
  const athleteId = athleteIdFromSubTab(initialSubTab);
  return (
    <ToolScreenShell
      title="Журнал"
      subtitle="Подходы, вес тела и итоги по атлетам"
      icon="activity"
      color="#a78bfa"
      onBack={onBack}
      testId="journal"
    >
      <div className="ath-scope">
        <ProfileAthleteLogTab key={athleteId ?? 'all'} initialAthleteId={athleteId} onOpenCoach={onOpenCoach} />
      </div>
    </ToolScreenShell>
  );
};
