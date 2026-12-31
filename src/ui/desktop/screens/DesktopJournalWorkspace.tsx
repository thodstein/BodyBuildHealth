/**
 * DesktopJournalWorkspace.tsx — тонкая desktop-оболочка экрана «Журнал»
 * (W5-42): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopJournalWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopJournalWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="journal" titleRu="Журнал" titleEn="Journal" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopJournalWorkspace;
