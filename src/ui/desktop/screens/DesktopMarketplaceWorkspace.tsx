/**
 * DesktopMarketplaceWorkspace.tsx — тонкая desktop-оболочка экрана «Магазин»
 * (W5-45): хром раздела через `DesktopScreenShell`, тело — существующий
 * legacy-экран без переписывания его разметки.
 */
import React from 'react';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';

export type DesktopMarketplaceWorkspaceProps = DesktopScreenWrapperProps;

export const DesktopMarketplaceWorkspace: React.FC<DesktopScreenWrapperProps> = ({ children, onBackHub, actions }) => (
  <DesktopScreenShell section="marketplace" titleRu="Магазин" titleEn="Store" onBackHub={onBackHub} actions={actions}>
    {children}
  </DesktopScreenShell>
);

export default DesktopMarketplaceWorkspace;
