/**
 * DesktopHubLanding.tsx — desktop-лендинги шести хабов (Тренинг, Питание,
 * Анализы, Риски, Фарма, БАДы). Подключается только из desktop-ветки App
 * (отдельный lazy-чанк), заменяет legacy-hero хабов на Windows-раскладку
 * «hub» (Precision Glass Workspace §11.5.2). Клик по карточке открывает
 * подраздел в текущей вкладке (пишется в её историю).
 */

import React from 'react';
import type { WorkspaceRoute, WorkspaceSection } from '../../core/desktop-workspace';
import { DesktopHubTraining } from './screens/DesktopHubTraining';
import { DesktopHubNutrition } from './screens/DesktopHubNutrition';
import { DesktopHubLabs } from './screens/DesktopHubLabs';
import { DesktopHubRisks } from './screens/DesktopHubRisks';
import { DesktopHubPharma } from './screens/DesktopHubPharma';
import { DesktopHubSupport } from './screens/DesktopHubSupport';

export type DesktopHubTab = 'training' | 'nutrition' | 'labs' | 'risks' | 'pharma' | 'support';

export interface DesktopHubLandingProps {
  tab: DesktopHubTab;
  onOpen: (route: WorkspaceRoute, options?: { title?: string; newTab?: boolean }) => void;
}

export const DesktopHubLanding: React.FC<DesktopHubLandingProps> = ({ tab, onOpen }) => {
  const handleOpen = (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => {
    onOpen({ tab: route.tab, subTab: route.subTab }, { title: route.title });
  };

  switch (tab) {
    case 'training':
      return <DesktopHubTraining onOpen={handleOpen} />;
    case 'nutrition':
      return <DesktopHubNutrition onOpen={handleOpen} />;
    case 'labs':
      return <DesktopHubLabs onOpen={handleOpen} />;
    case 'risks':
      return <DesktopHubRisks onOpen={handleOpen} />;
    case 'pharma':
      return <DesktopHubPharma onOpen={handleOpen} />;
    case 'support':
      return <DesktopHubSupport onOpen={handleOpen} />;
    default:
      return null;
  }
};

export default DesktopHubLanding;
