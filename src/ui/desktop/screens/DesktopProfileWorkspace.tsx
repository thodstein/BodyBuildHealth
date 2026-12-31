/**
 * DesktopProfileWorkspace.tsx — тонкая desktop-оболочка экрана «Профиль»
 * (W5-46): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopProfileWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopProfileWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="profile" titleRu="Профиль" titleEn="Profile" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopProfileWorkspace;
