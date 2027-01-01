/**
 * JournalScreen — самостоятельный экран «Журнал» (журнал атлета вынесен из
 * профиля). Контент — ProfileAthleteLogTab: подходы, вес тела, тоннаж.
 * Волна W2d: v2-оболочка ToolScreenShell (ScreenHeader/Icon, токены).
 */
import React from 'react';
import { ToolScreenShell, athleteIdFromSubTab } from './ProfileScreen_v2/ToolScreenShell';
import { ProfileAthleteLogTab } from './ProfileScreen_v2/ProfileAthleteLogTab';
import { pick, useLocale } from './ProfileScreen_v2/profile-i18n';

export const JournalScreen: React.FC<{
  initialSubTab?: string;
  onBack?: () => void;
  /** Кнопка из пустого состояния «нет атлетов» → экран Режима тренера. */
  onOpenCoach?: () => void;
}> = ({ initialSubTab, onBack, onOpenCoach }) => {
  const locale = useLocale();
  const athleteId = athleteIdFromSubTab(initialSubTab);
  return (
    <ToolScreenShell
      title={pick(locale, 'Журнал', 'Journal')}
      subtitle={pick(locale, 'Подходы, вес тела и итоги по атлетам', 'Sets, body weight and totals by athlete')}
      icon="activity"
      color="var(--chart-12)"
      onBack={onBack}
      testId="journal"
    >
      <div className="ath-scope w2d-embed">
        <ProfileAthleteLogTab key={athleteId ?? 'all'} initialAthleteId={athleteId} onOpenCoach={onOpenCoach} />
      </div>
    </ToolScreenShell>
  );
};
