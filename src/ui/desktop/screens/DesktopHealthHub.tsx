/**
 * DesktopHealthHub.tsx — тонкая desktop-оболочка экрана «Здоровье»
 * (W5-34, HealthHub): хром раздела через `DesktopScreenShell`, тело —
 * существующий экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopHealthHubProps = DesktopScreenWrapperProps;

export const DesktopHealthHub: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="health" titleRu="Здоровье" titleEn="Health" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopHealthHub;
