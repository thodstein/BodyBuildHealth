/**
 * DesktopCoachWorkspace.tsx — тонкая desktop-оболочка экрана «AI-коуч»
 * (W5-43): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopCoachWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopCoachWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="coach" titleRu="AI-коуч" titleEn="AI Coach" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopCoachWorkspace;
