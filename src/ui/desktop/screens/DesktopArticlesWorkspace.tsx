/**
 * DesktopArticlesWorkspace.tsx — тонкая desktop-оболочка экрана «Статьи»
 * (W5-44): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopArticlesWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopArticlesWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="articles" titleRu="Статьи" titleEn="Articles" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopArticlesWorkspace;
