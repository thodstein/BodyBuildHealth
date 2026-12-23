/**
 * CoachScreen — самостоятельный экран «Режим тренера» (вынесен из профиля).
 * Контент остаётся в ProfileCoachTab; переходы к инструментам (Журнал,
 * Заметки, Календарь) ведут на их собственные экраны.
 */
import React from 'react';
import { ToolScreenShell } from './ProfileScreen_v2/ToolScreenShell';
import { ProfileCoachTab } from './ProfileScreen_v2/ProfileCoachTab';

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

export const CoachScreen: React.FC<CoachScreenProps> = ({ onBack, onNavigate, onOpenAthleteSection, onOpenTool }) => (
  <ToolScreenShell
    title="Режим тренера"
    subtitle="Атлеты, программы, неделя и напоминания"
    icon="award"
    color="#22d3ee"
    onBack={onBack}
    testId="coach"
  >
    <div className="ath-scope">
      <ProfileCoachTab onNavigate={onNavigate} onOpenAthlete={onOpenAthleteSection} onOpenTool={onOpenTool} />
    </div>
  </ToolScreenShell>
);
