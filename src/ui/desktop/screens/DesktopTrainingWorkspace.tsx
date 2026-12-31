/**
 * DesktopTrainingWorkspace.tsx — тонкая desktop-оболочка экрана «Тренировки»
 * (W5-31): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopTrainingWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopTrainingWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell
    section="training"
    titleRu="Тренировки"
    titleEn="Training"
    onBackHub={onBackHub}
    actions={actions}
  >
    {children}
  </DesktopScreenShell>
);

export default DesktopTrainingWorkspace;
