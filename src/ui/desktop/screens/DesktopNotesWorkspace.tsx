/**
 * DesktopNotesWorkspace.tsx — тонкая desktop-оболочка экрана «Заметки»
 * (W5-40): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopNotesWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopNotesWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="notes" titleRu="Заметки" titleEn="Notes" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopNotesWorkspace;
