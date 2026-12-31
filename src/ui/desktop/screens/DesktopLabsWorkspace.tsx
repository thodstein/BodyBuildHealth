/**
 * DesktopLabsWorkspace.tsx — тонкая desktop-оболочка экрана «Анализы»
 * (W5-33): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopLabsWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopLabsWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="labs" titleRu="Анализы" titleEn="Labs" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopLabsWorkspace;
