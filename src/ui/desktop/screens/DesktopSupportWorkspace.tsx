/**
 * DesktopSupportWorkspace.tsx — тонкая desktop-оболочка экрана «БАДы»
 * (W5-34): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopSupportWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopSupportWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="support" titleRu="БАДы" titleEn="Stack" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopSupportWorkspace;
