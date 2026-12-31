/**
 * DesktopPharmaWorkspace.tsx — тонкая desktop-оболочка экрана «Фарма»
 * (W5-34): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopPharmaWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopPharmaWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="pharma" titleRu="Фарма" titleEn="Pharma" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopPharmaWorkspace;
