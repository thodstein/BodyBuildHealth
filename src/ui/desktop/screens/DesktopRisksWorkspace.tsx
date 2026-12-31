/**
 * DesktopRisksWorkspace.tsx — тонкая desktop-оболочка экрана «Риски»
 * (W5-33): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopRisksWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopRisksWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="risks" titleRu="Риски" titleEn="Risks" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopRisksWorkspace;
