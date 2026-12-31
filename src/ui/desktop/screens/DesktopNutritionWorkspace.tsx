/**
 * DesktopNutritionWorkspace.tsx — тонкая desktop-оболочка экрана «Питание»
 * (W5-32): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopNutritionWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopNutritionWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="nutrition" titleRu="Питание" titleEn="Nutrition" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopNutritionWorkspace;
