/**
 * src/ui/kit — дизайн-система v2 «Lumen Ledger» (волна 16 / UI-W0).
 * Примитивы: Icon, ScreenHeader, StatRuler, SegmentedRail, GlassSheet,
 * HubGrid/HubCard, LxButton, LxBadge, AppBar. Токены и стили — styles.css §127
 * и styles-native.css §127; правила — docs/DESIGN-V2.md.
 * Оболочка (Dock/Rail/CommandPalette/QuickSheet) — волна UI-W1.
 */
export { Icon, ICON_NAMES, type IconName, type IconProps } from './Icon';
export { ScreenHeader, type ScreenHeaderProps } from './ScreenHeader';
export { StatRuler, type StatItem, type StatRulerProps, type StatTone } from './StatRuler';
export { SegmentedRail, type SegmentedRailItem, type SegmentedRailProps } from './SegmentedRail';
export { GlassSheet, type GlassSheetProps } from './GlassSheet';
export { HubGrid, HubCard, type HubCardProps, type HubGridProps } from './HubGrid';
export { LxButton, type LxButtonProps, type LxButtonSize, type LxButtonVariant } from './LxButton';
export { LxBadge, type LxBadgeProps, type LxBadgeTone } from './LxBadge';
export { AppBar, type AppBarCrumb, type AppBarProps } from './AppBar';
