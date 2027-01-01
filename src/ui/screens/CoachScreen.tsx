/**
 * CoachScreen — самостоятельный экран «Режим тренера» (вынесен из профиля).
 * Контент остаётся в ProfileCoachTab; переходы к инструментам (Журнал,
 * Заметки, Календарь) ведут на их собственные экраны.
 * Волна W2d: v2-оболочка ToolScreenShell (ScreenHeader/Icon, токены).
 */
import React from 'react';
import { ToolScreenShell } from './ProfileScreen_v2/ToolScreenShell';
import { ProfileCoachTab } from './ProfileScreen_v2/ProfileCoachTab';
import { pick, useLocale } from './ProfileScreen_v2/profile-i18n';

export type CoachToolTarget = 'log' | 'notes' | 'planner';

export interface CoachScreenProps {
  initialSubTab?: string;
  onBack?: () => void;
  onNavigate?: (screen: string) => void;
  /** Переход к заметкам/задачам/журналу конкретного атлета (на отдельный экран с фильтром). */
  onOpenAthleteSection?: (athleteId: string, target: CoachToolTarget) => void;
  /** Переход в инструмент тренера (Журнал / Заметки / Календарь). */
  onOpenTool?: (tool: CoachToolTarget) => void;
}

export const CoachScreen: React.FC<CoachScreenProps> = ({ onBack, onNavigate, onOpenAthleteSection, onOpenTool }) => {
  const locale = useLocale();
  return (
    <ToolScreenShell
      title={pick(locale, 'Режим тренера', 'Coach mode')}
      subtitle={pick(locale, 'Атлеты, программы, неделя и напоминания', 'Athletes, programs, week and reminders')}
      icon="award"
      color="var(--chart-11)"
      onBack={onBack}
      testId="coach"
    >
      <div className="ath-scope w2d-embed">
        <ProfileCoachTab onNavigate={onNavigate} onOpenAthlete={onOpenAthleteSection} onOpenTool={onOpenTool} />
      </div>
    </ToolScreenShell>
  );
};
