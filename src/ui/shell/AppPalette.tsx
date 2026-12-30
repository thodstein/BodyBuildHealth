/**
 * AppPalette.tsx — содержимое Command Palette оболочки UI-W1 (отдельный
 * ленивый чанк). Сюда переехал тяжёлый индекс `nav-palette.ts` (каталог
 * упражнений v2 + студии), чтобы стартовый бандл приложения не парсил их при
 * загрузке: чанк грузится при первом открытии палитры (или префетчится в
 * простое в APK / по наведению на кнопку поиска в ContextBar).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { CommandPalette, type PaletteGroupView } from '../kit/CommandPalette';
import { pick, useLocale } from '../../data/interactions-labels';
import { loadRecentNav } from '../nav-registry';
import { PALETTE_GROUP_ORDER, paletteGroupTitle, searchPalette, type PaletteAction } from '../nav-palette';

export interface AppPaletteProps {
  open: boolean;
  onClose: () => void;
  onPaletteAction: (action: PaletteAction) => void;
}

export const AppPalette: React.FC<AppPaletteProps> = ({ open, onClose, onPaletteAction }) => {
  const locale = useLocale();
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);
  const entries = useMemo(() => (open ? searchPalette(query, locale, loadRecentNav()) : []), [open, query, locale]);
  const groups = useMemo(() => {
    const out: PaletteGroupView[] = [];
    for (const group of PALETTE_GROUP_ORDER) {
      const items = entries
        .filter((e) => e.group === group)
        .map((e) => ({ id: e.id, icon: e.icon, title: e.title, subtitle: e.subtitle }));
      if (items.length > 0) {
        out.push({ id: group, title: paletteGroupTitle(group, locale), items });
      }
    }
    return out;
  }, [entries, locale]);
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  return (
    <CommandPalette
      open={open}
      onClose={onClose}
      title={pick(locale, 'Поиск по приложению', 'Search the app')}
      placeholder={pick(locale, 'Раздел, упражнение, калькулятор, действие…', 'Screen, exercise, calculator, action…')}
      query={query}
      onQueryChange={setQuery}
      groups={groups}
      onPick={(item) => {
        const entry = entryById.get(item.id);
        if (entry) onPaletteAction(entry.action);
      }}
      emptyText={pick(locale, 'Ничего не найдено', 'No results')}
      closeLabel={pick(locale, 'Закрыть', 'Close')}
      hintText={pick(locale, '↑↓ выбрать · Enter открыть · Esc закрыть', '↑↓ select · Enter open · Esc close')}
      testId="app-command-palette"
    />
  );
};

export default AppPalette;
