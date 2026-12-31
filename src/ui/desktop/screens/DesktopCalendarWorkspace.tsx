/**
 * DesktopCalendarWorkspace.tsx — тонкая desktop-оболочка экрана «Календарь»
 * (W5-41): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopCalendarWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopCalendarWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="calendar" titleRu="Календарь" titleEn="Calendar" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopCalendarWorkspace;
