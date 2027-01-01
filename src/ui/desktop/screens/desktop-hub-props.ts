/**
 * desktop-hub-props.ts — общий контракт landing-хабов разделов Windows-оболочки
 * (Precision Glass Workspace): навигация из хаба в раздел/подэкран.
 */
import type { WorkspaceSection } from '../../../core/desktop-workspace';

export interface DesktopHubProps {
  onOpen: (route: { tab: WorkspaceSection; subTab: string | null; title?: string }) => void;
}
