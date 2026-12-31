/**
 * DesktopShortcutsDialog.tsx — диалог «Горячие клавиши» Windows-версии (F1).
 *
 * Строится из реестра переназначаемых команд (`REBINDABLE_KEYBINDINGS`) с
 * действующими комбинациями (`effectiveKey` + `loadKeybindings`), фиксированных
 * сочетаний `DESKTOP_SHORTCUTS` и новых команд палитры из
 * `DESKTOP_COMMAND_REGISTRY`. Группы: навигация / вкладки / вид / система /
 * команды палитры. Esc и клик по подложке закрывают диалог; фокус удерживается
 * внутри карточки и возвращается на элемент-источник после закрытия.
 */

import React, { useEffect, useRef } from 'react';
import { DESKTOP_COMMAND_REGISTRY, type DesktopCommand } from '../../core/desktop-command-palette';
import {
  REBINDABLE_KEYBINDINGS,
  effectiveKey,
  loadKeybindings,
  type KeybindingGroup,
} from '../../core/desktop-keybindings';
import { DESKTOP_SHORTCUTS, KEYBINDING_GROUP_LABELS } from '../../core/desktop-shortcuts';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

type ShortcutGroupId = KeybindingGroup | 'palette';

interface ShortcutDialogRow {
  id: string;
  labelRu: string;
  labelEn: string;
  keys: string;
}

interface ShortcutDialogGroup {
  id: ShortcutGroupId;
  titleRu: string;
  titleEn: string;
  rows: ShortcutDialogRow[];
}

const GROUP_ORDER: KeybindingGroup[] = ['navigation', 'tabs', 'view', 'system'];

const FIXED_GROUP_BY_SHORTCUT: Record<string, KeybindingGroup> = {
  back: 'navigation',
  forward: 'navigation',
  'toggle-sidebar': 'system',
};

/** Команды палитры без собственного сочетания (запускаются через Ctrl+K). */
const PALETTE_COMMAND_LABELS: Record<string, { ru: string; en: string }> = {
  'action:onboarding': { ru: 'Обучение', en: 'Onboarding' },
  'action:whats-new': { ru: 'Что нового', en: "What's new" },
  'action:workspace-save': { ru: 'Сохранить раскладку', en: 'Save workspace' },
  'action:ui-scale-reset': { ru: 'Сбросить масштаб', en: 'Reset zoom' },
};

function registryCommands(): DesktopCommand[] {
  return DESKTOP_COMMAND_REGISTRY.flatMap((group) => group.commands);
}

function buildShortcutGroups(): ShortcutDialogGroup[] {
  const overrides = loadKeybindings().overrides;
  const groups: ShortcutDialogGroup[] = GROUP_ORDER.map((groupId) => ({
    id: groupId,
    titleRu: KEYBINDING_GROUP_LABELS[groupId].ru,
    titleEn: KEYBINDING_GROUP_LABELS[groupId].en,
    rows: [],
  }));
  const byId = new Map(groups.map((group) => [group.id, group]));

  for (const def of REBINDABLE_KEYBINDINGS) {
    byId.get(def.group)?.rows.push({
      id: def.id,
      labelRu: def.labelRu,
      labelEn: def.labelEn,
      keys: effectiveKey(def.id, overrides),
    });
  }

  const rebindableIds = new Set(REBINDABLE_KEYBINDINGS.map((def) => def.id));
  for (const shortcut of DESKTOP_SHORTCUTS) {
    if (rebindableIds.has(shortcut.id)) continue;
    const groupId = FIXED_GROUP_BY_SHORTCUT[shortcut.id];
    if (!groupId) continue;
    byId.get(groupId)?.rows.push({
      id: shortcut.id,
      labelRu: shortcut.labelRu,
      labelEn: shortcut.labelEn,
      keys: shortcut.keys,
    });
  }

  const paletteKeys = effectiveKey('palette', overrides);
  const commands = registryCommands();
  const paletteRows: ShortcutDialogRow[] = [];
  for (const [commandId, label] of Object.entries(PALETTE_COMMAND_LABELS)) {
    const command = commands.find((item) => item.id === commandId);
    if (!command) continue;
    paletteRows.push({
      id: command.id,
      labelRu: label.ru,
      labelEn: label.en,
      keys: paletteKeys,
    });
  }
  if (paletteRows.length > 0) {
    groups.push({
      id: 'palette',
      titleRu: 'Команды палитры',
      titleEn: 'Palette commands',
      rows: paletteRows,
    });
  }

  return groups.filter((group) => group.rows.length > 0);
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const DesktopShortcutsDialog: React.FC<DesktopShortcutsDialogProps> = ({ open, onClose }) => {
  const locale = useLocale();
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const activeElement = typeof document !== 'undefined' ? document.activeElement : null;
    previousFocusRef.current =
      activeElement && typeof (activeElement as HTMLElement).focus === 'function'
        ? (activeElement as HTMLElement)
        : null;
    closeRef.current?.focus();
    return () => {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (target && target.isConnected && typeof target.focus === 'function') {
        try {
          target.focus();
        } catch {
          /* возврат фокуса — необязательный слой */
        }
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!active || active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const title = pick(locale, 'Горячие клавиши', 'Keyboard shortcuts');
  const closeLabel = pick(locale, 'Закрыть', 'Close');
  const groups = buildShortcutGroups();

  return (
    <div
      className="d-dialog-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="d-dialog" role="dialog" aria-modal="true" aria-labelledby="d-shortcuts-title" ref={dialogRef}>
        <div className="d-dialog-head">
          <h2 id="d-shortcuts-title">{title}</h2>
          <button ref={closeRef} type="button" className="d-dialog-close" onClick={onClose} aria-label={closeLabel}>
            <DesktopIcon name="close" size={18} />
          </button>
        </div>

        <div className="d-shortcuts-body">
          {groups.map((group) => (
            <div className="d-shortcut-group" key={group.id} data-shortcut-group={group.id}>
              <div className="d-shortcut-group-title">{pick(locale, group.titleRu, group.titleEn)}</div>
              {group.rows.map((row) => (
                <div className="d-shortcut-row" key={row.id} data-shortcut-id={row.id}>
                  <span className="d-shortcut-label">{pick(locale, row.labelRu, row.labelEn)}</span>
                  <kbd className="d-shortcut-keys">{row.keys}</kbd>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="d-dialog-foot">
          <span className="d-dialog-foot-hint">
            <kbd>Esc</kbd> — {pick(locale, 'закрыть', 'close')}
          </span>
        </div>
      </div>
    </div>
  );
};
