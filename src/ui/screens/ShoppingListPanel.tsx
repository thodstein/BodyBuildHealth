/**
 * ShoppingListPanel — полноценный список покупок (уровень TickTick/AnyList/Bring).
 *
 * Монтируется во вкладке «Покупки» экрана «Заметки» (NotesScreen).
 * Возможности: несколько списков, быстрый ввод «2 кг курица» с разбором
 * количества/единицы/категории, авто-категоризация, степперы количества,
 * звёздочка «важно», заметка и цена за единицу, перенос по категориям и
 * спискам, ручной порядок, поиск/фильтры/сортировка/скрытие купленного,
 * бюджет и прогресс, шаблоны (встроенные + свои, merge/replace), история
 * (очистка купленного/завершение списка, восстановление), экспорт
 * текст/Markdown/CSV (share/copy/save), импорт строк с предпросмотром и
 * импорт топ-продуктов из дневника питания за 7 дней.
 *
 * APK-правила: без <select>/<input type=checkbox>/window.confirm/нативного
 * clipboard; всё через кнопки 44px и core/apk-share (copyOrShareText /
 * saveTextFileApk / saveCsvApk). Токены — из ProfileScreen_v2/ui (colors,
 * withAlpha), без «голых» акцентных hex. RU по умолчанию, EN через useLocale.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { NativeIcon } from '../native/NativeIcons';
import { useAndroidBackHandler } from '../../core/use-android-back';
import { localIsoDate } from '../../core/local-date';
import {
  copyOrShareText,
  saveCsvApk,
  saveTextFileApk,
  shareOutcomeLabel,
  type ApkShareOutcome,
} from '../../core/apk-share';
import { Icon, type IconName } from '../kit';
import { colors, withAlpha } from './ProfileScreen_v2/ui';
import { formatProfileDate, pick, tr, useLocale } from './ProfileScreen_v2/profile-i18n';
import { aggregateShoppingList } from './NutritionScreen_parts/diary/shopping-list';
import { readDiaryV2 } from './NutritionScreen_parts/diary-storage-v2';
import {
  SHOPPING_CATEGORIES,
  SHOPPING_CATEGORY_ICONS,
  SHOPPING_CATEGORY_LABELS,
  SHOPPING_CATEGORY_LABELS_EN,
  SHOPPING_LISTS_MAX,
  SHOPPING_UNITS,
  addShoppingItem,
  addShoppingList,
  applyShoppingTemplate,
  autoCategorizeShoppingItem,
  checkAllShoppingItems,
  clearCheckedShoppingItems,
  clearShoppingHistory,
  completeShoppingList,
  deleteShoppingItem,
  deleteShoppingList,
  deleteShoppingTemplate,
  exportShoppingListCsv,
  exportShoppingListJson,
  exportShoppingListMarkdown,
  exportShoppingListText,
  formatShoppingMoney,
  formatShoppingQty,
  getActiveShoppingList,
  getBuiltInShoppingTemplates,
  groupShoppingItems,
  importShoppingItems,
  importShoppingListJson,
  mergeCompatibleShoppingItems,
  moveShoppingItem,
  moveShoppingItemToCategory,
  moveShoppingItemToList,
  parseShoppingImport,
  parseShoppingLine,
  parseShoppingListJson,
  qtyStepForUnit,
  readShoppingStore,
  renameShoppingList,
  restoreShoppingHistoryEntry,
  saveShoppingTemplateFromList,
  setActiveShoppingList,
  setShoppingListArchived,
  shoppingListSummary,
  stepShoppingItemQty,
  toggleShoppingItem,
  updateShoppingItem,
  type ParsedShoppingItem,
  type ShoppingCategory,
  type ShoppingFilter,
  type ShoppingHistoryEntry,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListError,
  type ShoppingListStore,
  type ShoppingMutationResult,
  type ShoppingSort,
  type ShoppingTemplate,
  type ShoppingUnit,
} from '../../engines/shopping-list.engine';
import {
  addPantryItem,
  consumePantryItem,
  listPantryItems,
  pantryStatus,
  pantryToShoppingItems,
  parseQuickExpiry,
  removePantryItem,
  type PantryError,
  type PantryItem,
  type PantryStatus,
} from '../../engines/studios/pantry-stock.engine';

type Panel = 'templates' | 'history' | 'export' | 'import' | null;
type ExportFormat = 'text' | 'md' | 'csv' | 'json';

const LOCAL_EN: Record<string, string> = {
  Отмена: 'Cancel',
  Удалить: 'Delete',
  Сохранить: 'Save',
  Закрыть: 'Close',
  Добавить: 'Add',
  Назад: 'Back',
  'Список пуст.': 'The list is empty.',
};

const BUILTIN_TEMPLATES_EN: Record<string, string> = {
  builtin_weekly: 'Weekly groceries',
  builtin_protein: 'Protein foods',
  builtin_household: 'Household',
  builtin_pharmacy: 'Pharmacy/Supplements',
};

const CARD: React.CSSProperties = {
  background: 'var(--surface-1)',
  border: '1px solid var(--rule)',
  borderRadius: 'var(--radius-m)',
  padding: 14,
  boxSizing: 'border-box',
  boxShadow: 'var(--elev-1)',
};

const INPUT: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  borderRadius: 'var(--radius-s)',
  padding: '10px 12px',
  fontSize: 16,
  color: 'var(--ink)',
  background: 'var(--surface-2)',
  border: '1px solid var(--rule)',
  outline: 'none',
  boxSizing: 'border-box',
};

const SHEET: React.CSSProperties = {
  width: '100%',
  maxWidth: 560,
  maxHeight: '86dvh',
  overflowY: 'auto',
  background: 'var(--surface-1)',
  border: '1px solid var(--rule)',
  borderRadius: 'var(--radius-l) var(--radius-l) 0 0',
  padding: '16px 14px calc(env(safe-area-inset-bottom, 0px) + 20px)',
  boxShadow: 'var(--elev-2)',
  boxSizing: 'border-box',
};

function btn(tone: 'primary' | 'ghost' | 'danger' | 'accentSoft'): React.CSSProperties {
  return {
    minHeight: 44,
    padding: '8px 12px',
    borderRadius: 999,
    fontSize: 12.5,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    whiteSpace: 'nowrap',
    border:
      tone === 'primary'
        ? '1px solid transparent'
        : tone === 'danger'
          ? '1px solid var(--danger)'
          : tone === 'accentSoft'
            ? '1px solid var(--accent-line)'
            : '1px solid var(--rule)',
    color:
      tone === 'primary'
        ? 'var(--accent-contrast)'
        : tone === 'danger'
          ? 'var(--ink)'
          : tone === 'accentSoft'
            ? 'var(--ink)'
            : 'var(--ink-dim)',
    background:
      tone === 'primary'
        ? 'var(--accent)'
        : tone === 'danger'
          ? 'var(--danger-soft)'
          : tone === 'accentSoft'
            ? 'var(--accent-soft)'
            : 'var(--surface-2)',
  };
}

function chip(active: boolean): React.CSSProperties {
  return {
    minHeight: 44,
    padding: '6px 12px',
    borderRadius: 999,
    fontSize: 11.5,
    fontWeight: 700,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    flexShrink: 0,
    border: active ? '1px solid var(--accent-line)' : '1px solid var(--rule)',
    color: active ? 'var(--ink)' : 'var(--ink-dim)',
    background: active ? 'var(--accent-soft)' : 'var(--surface-2)',
  };
}

const STEP_BTN: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  padding: 0,
  borderRadius: 12,
  border: '1px solid var(--rule)',
  background: 'var(--surface-2)',
  color: 'var(--ink)',
  fontSize: 17,
  fontWeight: 800,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const PILL: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '5px 9px',
  borderRadius: 10,
  fontSize: 11.5,
  fontWeight: 700,
  color: 'var(--ink-dim)',
  background: 'var(--surface-2)',
  border: '1px solid var(--rule)',
  fontVariantNumeric: 'tabular-nums',
};

/** Штриховые иконки категорий (kit Icon) вместо эмодзи-глифов в UI. */
const SHOP_CAT_ICON: Record<ShoppingCategory, IconName> = {
  produce: 'leaf',
  meat_fish: 'utensils',
  dairy: 'droplet',
  grains: 'bowl',
  bakery: 'flame',
  frozen: 'wind',
  drinks: 'droplet',
  household: 'flask',
  pharmacy: 'pill',
  other: 'inbox',
};

/**
 * Экспортный текст без эмодзи (W2d): движок списка покупок добавляет значок
 * корзины в заголовок, иконки категорий и звезду к важным — на границе панели снимаем их,
 * не меняя движок и не трогая пользовательские названия товаров.
 * Работает только со структурными позициями строк (заголовок/категория/маркер).
 */
function stripShoppingExportEmoji(text: string): string {
  const cartGlyph = '\u{1F6D2}';
  const starGlyph = '\u2B50';
  return text
    .split('\n')
    .map((line) => {
      let out = line.replace(new RegExp(`^(#+ )?${cartGlyph} `, 'u'), (_m, hash: string | undefined) => hash ?? '');
      for (const icon of Object.values(SHOPPING_CATEGORY_ICONS)) {
        const hashPrefix = out.startsWith('## ') ? '## ' : out.startsWith('# ') ? '# ' : '';
        const rest = hashPrefix ? out.slice(hashPrefix.length) : out;
        if (rest.startsWith(`${icon} `)) {
          out = `${hashPrefix}${rest.slice(icon.length + 1)}`;
          break;
        }
      }
      return out.replace(new RegExp(` \u00B7 ${starGlyph}\uFE0F?$`, 'u'), '');
    })
    .join('\n');
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function categoryLabel(category: ShoppingCategory, locale: 'ru' | 'en'): string {
  return locale === 'en' ? SHOPPING_CATEGORY_LABELS_EN[category] : SHOPPING_CATEGORY_LABELS[category];
}

function templateLabel(template: ShoppingTemplate, locale: 'ru' | 'en'): string {
  if (locale === 'en' && template.builtin) return BUILTIN_TEMPLATES_EN[template.id] ?? template.name;
  return template.name;
}

function safeFileName(name: string): string {
  return String(name ?? '')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 40);
}

function errorLabel(error: ShoppingListError | undefined, L: (ru: string, en?: string) => string): string {
  switch (error) {
    case 'name':
      return L('Проверьте название — оно пустое или слишком длинное.', 'Check the name — it is empty or too long.');
    case 'duplicate':
      return L('Такая запись уже есть.', 'This entry already exists.');
    case 'limit':
      return L('Достигнут лимит — сначала удалите лишнее.', 'Limit reached — remove something first.');
    case 'not_found':
      return L('Не найдено — обновите список.', 'Not found — refresh the list.');
    case 'quota':
      return L(
        'Не удалось сохранить — проверьте свободное место в хранилище.',
        'Could not save — check available storage space.',
      );
    case 'qty':
      return L('Количество должно быть больше нуля.', 'Quantity must be greater than zero.');
    case 'price':
      return L('Цена должна быть числом от 0.', 'Price must be a number ≥ 0.');
    case 'note':
      return L('Заметка слишком длинная.', 'The note is too long.');
    case 'empty':
      return L('Нет данных для операции.', 'Nothing to process.');
    case 'builtin':
      return L('Встроенный шаблон нельзя изменить или удалить.', 'A built-in template cannot be changed or deleted.');
    case 'same_list':
      return L('Этот товар уже в выбранном списке.', 'This item is already in that list.');
    case 'invalid':
      return L('Некорректное значение.', 'Invalid value.');
    default:
      return L('Не удалось выполнить действие.', 'Action failed.');
  }
}

function historyDate(entry: ShoppingHistoryEntry, locale: 'ru' | 'en'): string {
  return formatProfileDate(entry.date, locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Числовой ввод с запятой или точкой; пустое/нечисло → null. */
function parseDecimalInput(raw: string): number | null {
  const text = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function pantryErrorLabel(error: PantryError | undefined, L: (ru: string, en?: string) => string): string {
  switch (error) {
    case 'name':
      return L('Проверьте название — оно пустое или слишком длинное.', 'Check the name — it is empty or too long.');
    case 'qty':
      return L('Количество должно быть числом не меньше нуля.', 'Quantity must be a number ≥ 0.');
    case 'limit':
      return L('Склад заполнен — сначала удалите лишнее.', 'Pantry is full — remove something first.');
    case 'not_found':
      return L('Позиция не найдена — обновите склад.', 'Item not found — refresh the pantry.');
    case 'duplicate':
      return L('Такая позиция склада уже есть.', 'This pantry item already exists.');
    case 'quota':
      return L(
        'Не удалось сохранить склад — проверьте свободное место в хранилище.',
        'Could not save the pantry — check available storage space.',
      );
    case 'invalid':
    default:
      return L('Некорректное значение.', 'Invalid value.');
  }
}

function pantryStatusLabel(status: PantryStatus, locale: 'ru' | 'en'): string {
  if (locale === 'en') {
    if (status === 'ok') return 'in stock';
    if (status === 'low') return 'low';
    if (status === 'out') return 'out';
    if (status === 'expiring') return 'expiring soon';
    return 'expired';
  }
  if (status === 'ok') return 'в наличии';
  if (status === 'low') return 'заканчивается';
  if (status === 'out') return 'закончилось';
  if (status === 'expiring') return 'скоро истекает';
  return 'истёк срок';
}

function pantryStatusStyle(status: PantryStatus): React.CSSProperties {
  const tone =
    status === 'ok'
      ? { fg: colors.primary, bg: withAlpha(colors.primary, '1f'), border: withAlpha(colors.primary, '55') }
      : status === 'expired' || status === 'out'
        ? { fg: colors.danger, bg: withAlpha(colors.danger, '1f'), border: withAlpha(colors.danger, '55') }
        : { fg: colors.warning, bg: withAlpha(colors.warning, '1f'), border: withAlpha(colors.warning, '55') };
  return {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '4px 9px',
    borderRadius: 10,
    fontSize: 11,
    fontWeight: 700,
    whiteSpace: 'nowrap',
    color: tone.fg,
    background: tone.bg,
    border: `1px solid ${tone.border}`,
  };
}

export const ShoppingListPanel: React.FC = () => {
  const locale = useLocale();
  const L = useCallback((ru: string, en?: string) => pick(locale, ru, en ?? LOCAL_EN[ru] ?? tr(locale, ru)), [locale]);
  const storage = typeof localStorage !== 'undefined' ? localStorage : null;

  const [store, setStore] = useState<ShoppingListStore>(() => readShoppingStore(storage));
  const [selectedListId, setSelectedListId] = useState<string>(() => getActiveShoppingList(store).id);

  const list: ShoppingList = store.lists.find((l) => l.id === selectedListId) ?? getActiveShoppingList(store);
  const otherLists = store.lists.filter((l) => l.id !== list.id && !l.archived);

  const [notice, setNotice] = useState('');

  // ── Списки ──
  const [showListManager, setShowListManager] = useState(false);
  const [listNameDraft, setListNameDraft] = useState('');
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [listRenameDraft, setListRenameDraft] = useState('');
  const [confirmListDeleteId, setConfirmListDeleteId] = useState<string | null>(null);

  // ── Добавление позиции ──
  const [addInput, setAddInput] = useState('');
  const [draftQty, setDraftQty] = useState<number | null>(null);
  const [draftUnit, setDraftUnit] = useState<ShoppingUnit | null>(null);
  const [draftCategory, setDraftCategory] = useState<ShoppingCategory | 'auto'>('auto');
  const parsedAdd = useMemo(() => parseShoppingLine(addInput), [addInput]);
  const effectiveUnit: ShoppingUnit = draftUnit ?? parsedAdd?.unit ?? 'шт';
  const effectiveQty: number | undefined = draftQty ?? parsedAdd?.qty;

  // ── Фильтры/поиск/сортировка ──
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ShoppingFilter>('all');
  const [hideChecked, setHideChecked] = useState(false);
  const [sort, setSort] = useState<ShoppingSort>('manual');

  // ── Редактирование позиции ──
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [priceEditId, setPriceEditId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [noteEditId, setNoteEditId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmComplete, setConfirmComplete] = useState(false);

  // ── Панели (модальные листы) ──
  const [panel, setPanel] = useState<Panel>(null);
  const [templateName, setTemplateName] = useState('');
  const [templateMergeQty, setTemplateMergeQty] = useState(true);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('text');
  const [exportIncludeChecked, setExportIncludeChecked] = useState(true);
  const [exportStatus, setExportStatus] = useState('');
  const [importText, setImportText] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  // ── Мини-склад (D-11) ──
  const [pantryItems, setPantryItems] = useState<PantryItem[]>(() => listPantryItems(storage));
  const [pantryName, setPantryName] = useState('');
  const [pantryQtyDraft, setPantryQtyDraft] = useState('1');
  const [pantryUnitDraft, setPantryUnitDraft] = useState<ShoppingUnit>('шт');
  const [pantryExpiryDraft, setPantryExpiryDraft] = useState('');
  const [pantryThresholdDraft, setPantryThresholdDraft] = useState('');
  const [pantryConfirmDeleteId, setPantryConfirmDeleteId] = useState<string | null>(null);

  useAndroidBackHandler(panel !== null, () => setPanel(null));

  const todayIso = localIsoDate();
  const summary = useMemo(() => shoppingListSummary(list), [list]);
  const groups = useMemo(
    () => groupShoppingItems(list, { search, filter, hideChecked, sort }),
    [list, search, filter, hideChecked, sort],
  );
  const sectionOverview = useMemo(
    () =>
      groupShoppingItems(list).map((group) => ({
        category: group.category,
        label: categoryLabel(group.category, locale),
        total: group.totalCount,
        open: group.openCount,
      })),
    [list, locale],
  );
  const builtinTemplates = useMemo(() => getBuiltInShoppingTemplates(), []);
  const importIsJson = importText.trim().startsWith('{');
  const importJson = useMemo(
    () => (importIsJson ? parseShoppingListJson(importText) : null),
    [importIsJson, importText],
  );
  const importPreview = useMemo(
    () =>
      importIsJson
        ? { items: importJson && importJson.ok ? importJson.list.items : [], skipped: 0 }
        : parseShoppingImport(importText),
    [importIsJson, importJson, importText],
  );
  const importApplyDisabled = importIsJson ? !(importJson && importJson.ok) : importPreview.items.length === 0;
  const pantryParsedExpiry = useMemo(
    () => (pantryExpiryDraft.trim() ? parseQuickExpiry(pantryExpiryDraft, todayIso) : null),
    [pantryExpiryDraft, todayIso],
  );
  const pantryCandidates = useMemo(() => pantryToShoppingItems(pantryItems, todayIso), [pantryItems, todayIso]);
  const pantryStatusCounts = useMemo(() => {
    const counts: Record<Exclude<PantryStatus, 'ok'>, number> = { low: 0, out: 0, expiring: 0, expired: 0 };
    for (const item of pantryItems) {
      const status = pantryStatus(item, todayIso);
      if (status !== 'ok') counts[status] += 1;
    }
    return counts;
  }, [pantryItems, todayIso]);

  const exportText = useMemo(() => {
    if (panel !== 'export') return '';
    if (exportFormat === 'json') return exportShoppingListJson(list, { includeChecked: exportIncludeChecked });
    if (exportFormat === 'md')
      return stripShoppingExportEmoji(
        exportShoppingListMarkdown(list, { includeChecked: exportIncludeChecked, locale }),
      );
    if (exportFormat === 'csv') return exportShoppingListCsv(list, { includeChecked: exportIncludeChecked });
    return stripShoppingExportEmoji(exportShoppingListText(list, { includeChecked: exportIncludeChecked, locale }));
  }, [panel, exportFormat, exportIncludeChecked, list, locale]);

  const applyResult = useCallback(
    (res: ShoppingMutationResult, successText?: string): boolean => {
      if (res.ok) {
        setStore(res.store);
        if (successText) setNotice(successText);
        return true;
      }
      setNotice(errorLabel(res.error, L));
      return false;
    },
    [L],
  );

  const openPanel = (next: Exclude<Panel, null>) => {
    setPanel(next);
    setConfirmRestoreId(null);
    setConfirmClearHistory(false);
    if (next === 'export') setExportStatus('');
  };

  const selectList = (listId: string) => {
    setSelectedListId(listId);
    setConfirmDeleteId(null);
    setExpandedItemId(null);
    setPriceEditId(null);
    setNoteEditId(null);
    const res = setActiveShoppingList(listId, { storage, now: Date.now() });
    if (res.ok) setStore(res.store);
  };

  // ── Списки ──
  const handleAddList = () => {
    const res = addShoppingList(listNameDraft, { storage, now: Date.now() });
    if (applyResult(res, L('Список создан.', 'List created.'))) {
      setListNameDraft('');
      if (res.listId) setSelectedListId(res.listId);
    }
  };

  const startRenameList = (l: ShoppingList) => {
    setRenamingListId(l.id);
    setListRenameDraft(l.name);
  };

  const saveRenameList = (listId: string) => {
    const res = renameShoppingList(listId, listRenameDraft, { storage, now: Date.now() });
    if (applyResult(res, L('Список переименован.', 'List renamed.'))) setRenamingListId(null);
  };

  const handleArchiveList = (l: ShoppingList) => {
    const res = setShoppingListArchived(l.id, !l.archived, { storage, now: Date.now() });
    if (
      applyResult(res, l.archived ? L('Список возвращён.', 'List restored.') : L('Список в архиве.', 'List archived.'))
    ) {
      if (!l.archived && selectedListId === l.id) setSelectedListId(res.store.activeListId);
    }
  };

  const handleDeleteList = (listId: string) => {
    const res = deleteShoppingList(listId, { storage, now: Date.now() });
    if (applyResult(res, L('Список удалён.', 'List deleted.'))) {
      setConfirmListDeleteId(null);
      if (renamingListId === listId) setRenamingListId(null);
      if (selectedListId === listId) setSelectedListId(res.store.activeListId);
    }
  };

  // ── Добавление ──
  const handleAddInputChange = (value: string) => {
    setAddInput(value);
    setDraftQty(null);
    setDraftUnit(null);
    setDraftCategory('auto');
  };

  const changeDraftQty = (direction: 1 | -1) => {
    const step = qtyStepForUnit(effectiveUnit);
    const base = effectiveQty ?? (direction === 1 ? 0 : step);
    const next = Math.max(step, round2(base + direction * step));
    setDraftQty(next);
  };

  const handleAdd = () => {
    const raw = addInput.trim();
    if (!raw) {
      setNotice(L('Введите название товара.', 'Enter an item name.'));
      return;
    }
    const name = parsedAdd?.name ?? raw;
    const res = addShoppingItem(
      list.id,
      {
        name,
        ...(effectiveQty !== undefined ? { qty: effectiveQty } : {}),
        unit: effectiveUnit,
        ...(draftCategory !== 'auto' ? { category: draftCategory } : {}),
      },
      { storage, now: Date.now() },
    );
    const ok = applyResult(
      res,
      res.merged
        ? L(`«${name}» уже был — количество объединено.`, `“${name}” was already there — quantities merged.`)
        : L(`Добавлено: ${name}`, `Added: ${name}`),
    );
    if (ok) {
      setAddInput('');
      setDraftQty(null);
      setDraftUnit(null);
      setDraftCategory('auto');
    }
  };

  // ── Мини-склад (D-11) ──
  const handleAddPantry = () => {
    const name = pantryName.trim();
    if (!name) {
      setNotice(L('Введите название продукта для склада.', 'Enter a pantry item name.'));
      return;
    }
    const qtyParsed = pantryQtyDraft.trim() === '' ? 1 : parseDecimalInput(pantryQtyDraft);
    if (qtyParsed === null || qtyParsed <= 0) {
      setNotice(L('Количество на складе должно быть больше нуля.', 'Pantry quantity must be greater than zero.'));
      return;
    }
    const expiryRaw = pantryExpiryDraft.trim();
    const expiresAt = expiryRaw ? parseQuickExpiry(expiryRaw, todayIso) : null;
    if (expiryRaw && !expiresAt) {
      setNotice(
        L(
          'Не удалось разобрать срок: подойдут +1m, +2w, +3d, +1y, 2512, 25.12 или 2027-01-01.',
          'Could not parse the expiry: use +1m, +2w, +3d, +1y, 2512, 25.12 or 2027-01-01.',
        ),
      );
      return;
    }
    let lowThreshold: number | undefined;
    if (pantryThresholdDraft.trim() !== '') {
      const threshold = parseDecimalInput(pantryThresholdDraft);
      if (threshold === null || threshold <= 0) {
        setNotice(L('Порог «заканчивается» должен быть больше нуля.', 'The low threshold must be greater than zero.'));
        return;
      }
      lowThreshold = threshold;
    }
    const res = addPantryItem(
      {
        name,
        qty: qtyParsed,
        unit: pantryUnitDraft,
        ...(expiresAt ? { expiresAt } : {}),
        ...(lowThreshold !== undefined ? { lowThreshold } : {}),
      },
      { storage, now: Date.now() },
    );
    if (res.ok) {
      setPantryItems(res.items);
      setPantryName('');
      setPantryQtyDraft('1');
      setPantryExpiryDraft('');
      setPantryThresholdDraft('');
      setNotice(L(`На склад добавлено: ${name}`, `Added to pantry: ${name}`));
    } else {
      setNotice(pantryErrorLabel(res.error, L));
    }
  };

  const handleConsumePantry = (item: PantryItem, amount: number) => {
    const res = consumePantryItem(item.id, amount, { storage, now: Date.now() });
    if (res.ok) {
      setPantryItems(res.items);
      if ((res.consumed ?? 0) > 0) {
        setNotice(
          L(
            `Списано: ${item.name} — ${formatShoppingQty(res.consumed ?? 0)} ${item.unit}.`,
            `Used up: ${item.name} — ${formatShoppingQty(res.consumed ?? 0)} ${item.unit}.`,
          ),
        );
      }
    } else {
      setNotice(pantryErrorLabel(res.error, L));
    }
  };

  const confirmRemovePantry = (itemId: string) => {
    const res = removePantryItem(itemId, { storage, now: Date.now() });
    if (res.ok) {
      setPantryItems(res.items);
      setPantryConfirmDeleteId(null);
      setNotice(L('Позиция склада удалена.', 'Pantry item removed.'));
    } else {
      setNotice(pantryErrorLabel(res.error, L));
    }
  };

  const handlePantryToShopping = () => {
    if (pantryCandidates.length === 0) {
      setNotice(
        L(
          'На складе всё в порядке — добавлять в список покупок нечего.',
          'Pantry is fine — nothing to add to the shopping list.',
        ),
      );
      return;
    }
    const res = importShoppingItems(list.id, pantryCandidates, {
      storage,
      now: Date.now(),
      mode: 'merge',
      mergeDuplicate: false,
    });
    if (res.ok) {
      setStore(res.store);
      setNotice(
        L(
          `Со склада в список покупок: добавлено ${res.added ?? 0}${
            res.skipped ? `, пропущено ${res.skipped} (уже в списке)` : ''
          }.`,
          `From pantry to shopping list: added ${res.added ?? 0}${
            res.skipped ? `, skipped ${res.skipped} (already on the list)` : ''
          }.`,
        ),
      );
    } else {
      setNotice(errorLabel(res.error, L));
    }
  };

  const handleMergeDuplicates = () => {
    const res = mergeCompatibleShoppingItems(list.id, { storage, now: Date.now() });
    if (res.ok) {
      setStore(res.store);
      setNotice(
        (res.removed ?? 0) > 0
          ? L(`Объединено строк: ${res.removed ?? 0}.`, `Merged rows: ${res.removed ?? 0}.`)
          : L('Объединять нечего.', 'Nothing to merge.'),
      );
    } else {
      setNotice(errorLabel(res.error, L));
    }
  };

  // ── Позиции ──
  const toggleItem = (itemId: string) => {
    applyResult(toggleShoppingItem(list.id, itemId, { storage, now: Date.now() }));
  };

  const stepQty = (itemId: string, direction: 1 | -1) => {
    applyResult(stepShoppingItemQty(list.id, itemId, direction, { storage, now: Date.now() }));
  };

  const toggleImportant = (item: ShoppingItem) => {
    applyResult(updateShoppingItem(list.id, item.id, { important: !item.important }, { storage, now: Date.now() }));
  };

  const openPriceEdit = (item: ShoppingItem) => {
    setPriceEditId(item.id);
    setPriceDraft(item.price !== undefined ? String(item.price) : '');
  };

  const savePrice = (item: ShoppingItem) => {
    const raw = priceDraft.trim();
    const value: number | null = raw === '' ? null : Number(raw.replace(',', '.'));
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setNotice(errorLabel('price', L));
      return;
    }
    const res = updateShoppingItem(list.id, item.id, { price: value }, { storage, now: Date.now() });
    if (applyResult(res, L('Цена сохранена.', 'Price saved.'))) setPriceEditId(null);
  };

  const openNoteEdit = (item: ShoppingItem) => {
    setNoteEditId(item.id);
    setNoteDraft(item.note ?? '');
  };

  const saveNote = (item: ShoppingItem) => {
    const res = updateShoppingItem(list.id, item.id, { note: noteDraft.trim() || null }, { storage, now: Date.now() });
    if (applyResult(res, L('Заметка сохранена.', 'Note saved.'))) setNoteEditId(null);
  };

  const askDeleteItem = (itemId: string) => {
    setConfirmDeleteId((prev) => (prev === itemId ? null : itemId));
  };

  const confirmDeleteItem = (itemId: string) => {
    const res = deleteShoppingItem(list.id, itemId, { storage, now: Date.now() });
    if (applyResult(res, L('Товар удалён.', 'Item deleted.'))) {
      setConfirmDeleteId(null);
      if (expandedItemId === itemId) setExpandedItemId(null);
      if (priceEditId === itemId) setPriceEditId(null);
      if (noteEditId === itemId) setNoteEditId(null);
    }
  };

  const moveItem = (itemId: string, direction: 'up' | 'down') => {
    applyResult(moveShoppingItem(list.id, itemId, direction, { storage, now: Date.now() }));
  };

  const moveCategory = (itemId: string, category: ShoppingCategory) => {
    applyResult(
      moveShoppingItemToCategory(list.id, itemId, category, { storage, now: Date.now() }),
      L(`Категория: ${categoryLabel(category, locale)}`, `Category: ${categoryLabel(category, locale)}`),
    );
  };

  const moveToList = (itemId: string, targetListId: string) => {
    const target = store.lists.find((l) => l.id === targetListId);
    const res = moveShoppingItemToList(list.id, itemId, targetListId, { storage, now: Date.now() });
    if (
      applyResult(
        res,
        res.merged
          ? L(`Перенесено и объединено в «${target?.name ?? ''}».`, `Moved and merged into “${target?.name ?? ''}”.`)
          : L(`Перенесено в «${target?.name ?? ''}».`, `Moved to “${target?.name ?? ''}”.`),
      )
    ) {
      setExpandedItemId(null);
    }
  };

  // ── Массовые действия ──
  const handleCheckAll = (checked: boolean) => {
    applyResult(checkAllShoppingItems(list.id, checked, { storage, now: Date.now() }));
  };

  const handleClearChecked = () => {
    if (summary.checkedCount === 0) {
      setNotice(L('Нет купленных товаров для переноса в историю.', 'No checked items to archive.'));
      return;
    }
    const res = clearCheckedShoppingItems(list.id, { storage, now: Date.now() });
    if (
      applyResult(
        res,
        L(`Купленные убраны в историю: ${res.removed ?? 0}.`, `Checked items archived: ${res.removed ?? 0}.`),
      )
    ) {
      setConfirmComplete(false);
    }
  };

  const handleComplete = () => {
    const res = completeShoppingList(list.id, { storage, now: Date.now() });
    if (
      applyResult(
        res,
        L(
          `Список завершён и сохранён в истории: ${res.removed ?? 0}.`,
          `List completed and archived: ${res.removed ?? 0}.`,
        ),
      )
    ) {
      setConfirmComplete(false);
    }
  };

  // ── Шаблоны ──
  const handleSaveTemplate = () => {
    const res = saveShoppingTemplateFromList(list.id, templateName, { storage, now: Date.now() });
    if (applyResult(res, L('Шаблон сохранён.', 'Template saved.'))) setTemplateName('');
  };

  const handleApplyTemplate = (templateId: string, mode: 'merge' | 'replace') => {
    const res = applyShoppingTemplate(list.id, templateId, {
      storage,
      now: Date.now(),
      mode,
      mergeQty: templateMergeQty,
    });
    const text = L(
      `Шаблон применён: добавлено ${res.added ?? 0}, объединено ${res.mergedCount ?? 0}${res.skipped ? `, пропущено ${res.skipped}` : ''}.`,
      `Template applied: added ${res.added ?? 0}, merged ${res.mergedCount ?? 0}${res.skipped ? `, skipped ${res.skipped}` : ''}.`,
    );
    if (applyResult(res, text)) setPanel(null);
  };

  const handleDeleteTemplate = (templateId: string) => {
    const res = deleteShoppingTemplate(templateId, { storage, now: Date.now() });
    applyResult(res, L('Шаблон удалён.', 'Template deleted.'));
  };

  // ── История ──
  const handleRestore = (historyId: string) => {
    const res = restoreShoppingHistoryEntry(historyId, {
      storage,
      now: Date.now(),
      targetListId: list.id,
      mode: 'replace',
    });
    const text = L(
      `Список восстановлен из истории: ${res.added ?? 0} поз.${res.skipped ? `, пропущено ${res.skipped}` : ''}.`,
      `List restored from history: ${res.added ?? 0} item(s)${res.skipped ? `, skipped ${res.skipped}` : ''}.`,
    );
    if (applyResult(res, text)) {
      setConfirmRestoreId(null);
      setPanel(null);
    }
  };

  const handleClearHistory = () => {
    const res = clearShoppingHistory({ storage, now: Date.now() });
    if (applyResult(res, L('История очищена.', 'History cleared.'))) setConfirmClearHistory(false);
  };

  // ── Экспорт ──
  const handleExportCopy = async () => {
    try {
      const outcome: ApkShareOutcome = await copyOrShareText(exportText, L('Список покупок', 'Shopping list'));
      setExportStatus(shareOutcomeLabel(outcome, locale));
    } catch {
      setExportStatus(shareOutcomeLabel('failed', locale));
    }
  };

  const handleExportSave = async () => {
    try {
      const base = safeFileName(list.name) || 'shopping-list';
      const stamp = localIsoDate();
      let outcome: ApkShareOutcome;
      if (exportFormat === 'csv') {
        outcome = await saveCsvApk(`${base}-${stamp}.csv`, exportText);
      } else {
        const ext = exportFormat === 'md' ? 'md' : exportFormat === 'json' ? 'json' : 'txt';
        const mime =
          exportFormat === 'md'
            ? 'text/markdown;charset=utf-8'
            : exportFormat === 'json'
              ? 'application/json;charset=utf-8'
              : 'text/plain;charset=utf-8';
        outcome = await saveTextFileApk(`${base}-${stamp}.${ext}`, exportText, mime);
      }
      setExportStatus(shareOutcomeLabel(outcome, locale));
    } catch {
      setExportStatus(shareOutcomeLabel('failed', locale));
    }
  };

  // ── Импорт ──
  const handleImportApply = () => {
    if (importIsJson) {
      if (!importJson || !importJson.ok) return;
      const res = importShoppingListJson(list.id, importText, {
        storage,
        now: Date.now(),
        mode: importMode,
        applyName: true,
      });
      if (res.ok) {
        setStore(res.store);
        setNotice(
          L(
            `Импорт: добавлено ${res.added ?? 0}, объединено ${res.mergedCount ?? 0}${res.skipped ? `, пропущено ${res.skipped}` : ''}.`,
            `Import: added ${res.added ?? 0}, merged ${res.mergedCount ?? 0}${res.skipped ? `, skipped ${res.skipped}` : ''}.`,
          ),
        );
        setImportText('');
        setPanel(null);
      } else {
        setNotice(errorLabel(res.error, L));
      }
      return;
    }
    if (importPreview.items.length === 0) return;
    const res = importShoppingItems(list.id, importPreview.items, {
      storage,
      now: Date.now(),
      mode: importMode,
      mergeDuplicate: true,
    });
    const skippedTotal = (res.skipped ?? 0) + importPreview.skipped;
    if (res.ok) {
      setStore(res.store);
      setNotice(
        L(
          `Импорт: добавлено ${res.added ?? 0}, объединено ${res.mergedCount ?? 0}${skippedTotal ? `, пропущено ${skippedTotal}` : ''}.`,
          `Import: added ${res.added ?? 0}, merged ${res.mergedCount ?? 0}${skippedTotal ? `, skipped ${skippedTotal}` : ''}.`,
        ),
      );
      setImportText('');
      setPanel(null);
    } else {
      setNotice(errorLabel(res.error, L));
    }
  };

  const handleImportDiary = () => {
    try {
      const diary = readDiaryV2();
      const top = aggregateShoppingList(diary, { days: 7, endDateISO: localIsoDate(), limit: 20 });
      if (!top.length) {
        setNotice(L('В дневнике питания за 7 дней ничего нет.', 'No nutrition diary entries for the last 7 days.'));
        return;
      }
      const parsed: ParsedShoppingItem[] = top.map((entry) => {
        const isKg = entry.grams >= 1000;
        const qty = isKg ? round2(entry.grams / 1000) : Math.round(entry.grams);
        return {
          name: entry.name,
          qty: qty > 0 ? qty : isKg ? 1 : 100,
          unit: (isKg ? 'кг' : 'г') as ShoppingUnit,
          category: autoCategorizeShoppingItem(entry.name),
        };
      });
      const res = importShoppingItems(list.id, parsed, {
        storage,
        now: Date.now(),
        mode: 'merge',
        mergeDuplicate: true,
      });
      if (res.ok) {
        setStore(res.store);
        setNotice(
          L(
            `Из дневника питания: добавлено ${res.added ?? 0}${res.mergedCount ? `, объединено ${res.mergedCount}` : ''}.`,
            `From nutrition diary: added ${res.added ?? 0}${res.mergedCount ? `, merged ${res.mergedCount}` : ''}.`,
          ),
        );
        setPanel(null);
      } else {
        setNotice(errorLabel(res.error, L));
      }
    } catch {
      setNotice(L('Не удалось прочитать дневник питания.', 'Could not read the nutrition diary.'));
    }
  };

  // ── Строка позиции ──
  const renderItem = (item: ShoppingItem) => {
    const expanded = expandedItemId === item.id;
    const lineTotal =
      item.price !== undefined ? round2((item.qty !== undefined ? item.qty : 1) * item.price) : undefined;
    const confirmingDelete = confirmDeleteId === item.id;
    return (
      <div
        key={item.id}
        data-shopping="item"
        data-item-id={item.id}
        data-category={item.category}
        data-checked={item.checked ? '1' : '0'}
        style={{
          borderRadius: 14,
          padding: 10,
          background: item.checked ? 'var(--surface-1)' : 'var(--surface-2)',
          border: `1px solid ${colors.border}`,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            data-shopping="toggle"
            aria-label={item.checked ? L('Снять отметку', 'Uncheck') : L('Отметить купленным', 'Mark checked')}
            aria-pressed={item.checked}
            onClick={() => toggleItem(item.id)}
            style={{
              ...STEP_BTN,
              flexShrink: 0,
              border: item.checked ? '1px solid var(--accent-line)' : '1px solid var(--rule-strong)',
              background: item.checked ? 'var(--accent-soft)' : 'var(--surface-2)',
              color: colors.primary,
            }}
          >
            {item.checked ? <NativeIcon name="check" size={18} /> : null}
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              data-shopping="item-name"
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: colors.text,
                lineHeight: 1.25,
                textDecoration: item.checked ? 'line-through' : 'none',
                opacity: item.checked ? 0.6 : 1,
                overflowWrap: 'anywhere',
              }}
            >
              {item.name}
            </div>
            {item.note && noteEditId !== item.id && (
              <div
                data-shopping="item-note"
                style={{ fontSize: 11.5, color: colors.textSubtle, marginTop: 2, overflowWrap: 'anywhere' }}
              >
                {item.note}
              </div>
            )}
          </div>
          <button
            type="button"
            data-shopping="important"
            aria-label={
              item.important ? L('Убрать важность', 'Remove importance') : L('Отметить важным', 'Mark important')
            }
            aria-pressed={!!item.important}
            onClick={() => toggleImportant(item)}
            style={{
              ...btn('ghost'),
              minWidth: 44,
              padding: '4px 8px',
              fontSize: 15,
              opacity: item.important ? 1 : 0.7,
            }}
          >
            <NativeIcon name="star" size={15} filled={!!item.important} />
          </button>
          <button
            type="button"
            data-shopping="delete"
            aria-label={L('Удалить товар', 'Delete item')}
            onClick={() => askDeleteItem(item.id)}
            style={{ ...btn(confirmingDelete ? 'danger' : 'ghost'), minWidth: 44, padding: '4px 8px' }}
          >
            {confirmingDelete ? '?' : <NativeIcon name="trash" size={16} />}
          </button>
        </div>

        {confirmingDelete && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
            <span style={{ fontSize: 11.5, color: colors.textSubtle }}>
              {L(`Удалить «${item.name}»?`, `Delete “${item.name}”?`)}
            </span>
            <button
              type="button"
              data-shopping="delete-confirm"
              onClick={() => confirmDeleteItem(item.id)}
              style={{ ...btn('danger'), fontSize: 11.5 }}
            >
              {L('Удалить', 'Delete')}
            </button>
            <button
              type="button"
              data-shopping="delete-cancel"
              onClick={() => setConfirmDeleteId(null)}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              {L('Отмена', 'Cancel')}
            </button>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              data-shopping="qty-minus"
              aria-label={L('Уменьшить количество', 'Decrease quantity')}
              onClick={() => stepQty(item.id, -1)}
              style={STEP_BTN}
            >
              −
            </button>
            <span
              data-shopping="item-qty"
              style={{
                minWidth: 58,
                textAlign: 'center',
                fontSize: 12.5,
                fontWeight: 700,
                color: colors.text,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {item.qty !== undefined ? `${formatShoppingQty(item.qty)} ${item.unit}` : L('без кол-ва', 'no qty')}
            </span>
            <button
              type="button"
              data-shopping="qty-plus"
              aria-label={L('Увеличить количество', 'Increase quantity')}
              onClick={() => stepQty(item.id, 1)}
              style={STEP_BTN}
            >
              +
            </button>
          </div>

          {priceEditId === item.id ? (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                data-shopping="price-input"
                value={priceDraft}
                onChange={(e) => setPriceDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    savePrice(item);
                  }
                }}
                placeholder={L('Цена за ед., ₽', 'Price per unit, ₽')}
                inputMode="decimal"
                aria-label={L('Цена за единицу', 'Price per unit')}
                style={{ ...INPUT, width: 120 }}
              />
              <button
                type="button"
                data-shopping="price-save"
                onClick={() => savePrice(item)}
                style={{ ...btn('primary'), fontSize: 11.5 }}
              >
                {L('ОК', 'OK')}
              </button>
              <button
                type="button"
                data-shopping="price-cancel"
                onClick={() => setPriceEditId(null)}
                style={{ ...btn('ghost'), fontSize: 11.5, minWidth: 44 }}
              >
                <Icon name="x" size={16} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-shopping="price-edit"
              onClick={() => openPriceEdit(item)}
              style={{ ...btn('ghost'), fontSize: 11.5, padding: '4px 10px' }}
            >
              {lineTotal !== undefined
                ? `${formatShoppingMoney(lineTotal)}${item.price !== undefined && item.qty !== undefined && item.qty !== 1 ? ` · ${formatShoppingMoney(item.price)}/${item.unit}` : ''}`
                : L('+ цена', '+ price')}
            </button>
          )}

          {noteEditId === item.id ? (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', width: '100%' }}>
              <input
                data-shopping="note-input"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    saveNote(item);
                  }
                }}
                placeholder={L('Заметка к товару', 'Item note')}
                aria-label={L('Заметка к товару', 'Item note')}
                style={{ ...INPUT, flex: 1, minWidth: 140 }}
              />
              <button
                type="button"
                data-shopping="note-save"
                onClick={() => saveNote(item)}
                style={{ ...btn('primary'), fontSize: 11.5 }}
              >
                {L('ОК', 'OK')}
              </button>
              <button
                type="button"
                data-shopping="note-cancel"
                onClick={() => setNoteEditId(null)}
                style={{ ...btn('ghost'), fontSize: 11.5, minWidth: 44 }}
              >
                <Icon name="x" size={16} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-shopping="note-edit"
              onClick={() => openNoteEdit(item)}
              style={{ ...btn('ghost'), fontSize: 11.5, padding: '4px 10px' }}
            >
              {L('Заметка', 'Note')}
            </button>
          )}

          <button
            type="button"
            data-shopping="item-details"
            aria-expanded={expanded}
            onClick={() => setExpandedItemId(expanded ? null : item.id)}
            style={{
              ...btn(expanded ? 'accentSoft' : 'ghost'),
              fontSize: 11.5,
              padding: '4px 10px',
              marginLeft: 'auto',
            }}
          >
            {expanded ? L('Скрыть', 'Hide') : L('Ещё', 'More')}
          </button>
        </div>

        {expanded && (
          <div
            data-shopping="item-details-panel"
            style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div>
              <div style={{ fontSize: 11, color: colors.textSubtle, marginBottom: 4 }}>
                {L('Категория', 'Category')}
              </div>
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                {SHOPPING_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    data-shopping="item-category"
                    data-category={cat}
                    aria-pressed={item.category === cat}
                    onClick={() => moveCategory(item.id, cat)}
                    style={chip(item.category === cat)}
                  >
                    <Icon name={SHOP_CAT_ICON[cat]} size={13} /> {categoryLabel(cat, locale)}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-shopping="move-up"
                onClick={() => moveItem(item.id, 'up')}
                style={{ ...btn('ghost'), fontSize: 11.5 }}
              >
                ↑ {L('Выше', 'Up')}
              </button>
              <button
                type="button"
                data-shopping="move-down"
                onClick={() => moveItem(item.id, 'down')}
                style={{ ...btn('ghost'), fontSize: 11.5 }}
              >
                ↓ {L('Ниже', 'Down')}
              </button>
            </div>
            {otherLists.length > 0 && (
              <div>
                <div style={{ fontSize: 11, color: colors.textSubtle, marginBottom: 4 }}>
                  {L('Перенести в список', 'Move to list')}
                </div>
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                  {otherLists.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      data-shopping="item-move-list"
                      data-list-id={target.id}
                      onClick={() => moveToList(item.id, target.id)}
                      style={chip(false)}
                    >
                      {target.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // ── Сводка количества/веса ──
  const qtyParts: string[] = [];
  if (summary.weightKg > 0) qtyParts.push(`${formatShoppingQty(summary.weightKg)} ${locale === 'en' ? 'kg' : 'кг'}`);
  if (summary.volumeL > 0) qtyParts.push(`${formatShoppingQty(summary.volumeL)} ${locale === 'en' ? 'l' : 'л'}`);
  if (summary.pieceCount > 0)
    qtyParts.push(`${formatShoppingQty(summary.pieceCount)} ${locale === 'en' ? 'pcs' : 'шт'}`);
  const qtySummary = qtyParts.length > 0 ? qtyParts.join(' · ') : L('Количество не указано', 'No quantities');
  const activeLists = store.lists.filter((l) => !l.archived || l.id === list.id);
  const panelTitle =
    panel === 'templates'
      ? L('Шаблоны покупок', 'Shopping templates')
      : panel === 'history'
        ? L('История списков', 'List history')
        : panel === 'export'
          ? L('Экспорт списка', 'Export list')
          : L('Импорт списка', 'Import list');

  return (
    <div
      data-shopping="root"
      className="ath-scope w2d-shop"
      style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 12 }}
    >
      {notice && (
        <div
          data-shopping="notice"
          role="status"
          style={{
            ...CARD,
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            borderColor: withAlpha(colors.primary, '44'),
            background: withAlpha(colors.primary, '12'),
          }}
        >
          <span style={{ flex: 1, fontSize: 12.5, color: colors.text, lineHeight: 1.4 }}>{notice}</span>
          <button
            type="button"
            data-shopping="notice-close"
            aria-label={L('Закрыть уведомление', 'Dismiss notice')}
            onClick={() => setNotice('')}
            style={{ ...btn('ghost'), minWidth: 44, padding: '4px 8px' }}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
      )}

      {/* Сводка */}
      <div className="w2d-card w2d-shop__summary" style={CARD} data-shopping="summary">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span aria-hidden="true" style={{ display: 'inline-flex', color: colors.primary }}>
            <NativeIcon name="cart" size={18} />
          </span>
          <div style={{ flex: 1, minWidth: 120 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: colors.text }}>{list.name}</div>
            <div
              data-shopping="progress-label"
              style={{ fontSize: 11.5, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}
            >
              {L(
                `Куплено ${summary.checkedCount} из ${summary.totalCount} · ${summary.progressPct}%`,
                `${summary.checkedCount} of ${summary.totalCount} checked · ${summary.progressPct}%`,
              )}
            </div>
          </div>
          <button
            type="button"
            data-shopping="lists-manage"
            aria-expanded={showListManager}
            onClick={() => setShowListManager((v) => !v)}
            style={{ ...btn(showListManager ? 'accentSoft' : 'ghost'), fontSize: 11.5 }}
          >
            {L('Списки', 'Lists')}
          </button>
        </div>
        <div
          data-shopping="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={summary.progressPct}
          style={{
            height: 8,
            borderRadius: 8,
            background: 'var(--surface-3)',
            overflow: 'hidden',
            marginTop: 10,
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${summary.progressPct}%`,
              background: colors.primary,
              borderRadius: 8,
              transition: 'width .2s ease',
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          <span data-shopping="total-cost" style={PILL}>
            {summary.pricedCount > 0
              ? `${L('Бюджет', 'Budget')}: ${formatShoppingMoney(summary.totalCost)}`
              : L('Цены не указаны', 'No prices')}
          </span>
          <span data-shopping="qty-summary" style={PILL}>
            {qtySummary}
          </span>
          {summary.openCount > 0 && (
            <span data-shopping="open-count" style={PILL}>
              {L(`Осталось: ${summary.openCount}`, `Left: ${summary.openCount}`)}
            </span>
          )}
        </div>
        <div
          data-shopping="total-line"
          style={{
            marginTop: 8,
            fontSize: 12.5,
            fontWeight: 700,
            color: colors.text,
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.4,
          }}
        >
          {summary.pricedCount > 0
            ? `${L('Итого', 'Total')}: ${formatShoppingMoney(summary.totalCost)}${
                summary.pricedCount < summary.totalCount
                  ? ` · ${L(
                      `цены у ${summary.pricedCount} из ${summary.totalCount}`,
                      `priced ${summary.pricedCount} of ${summary.totalCount}`,
                    )}`
                  : ''
              }`
            : `${L('Итого', 'Total')}: ${L('цены не указаны', 'no prices')}`}
        </div>
        {sectionOverview.length > 0 && (
          <div
            data-shopping="sections"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
            aria-label={L('Секции списка', 'List sections')}
          >
            {sectionOverview.map((section) => (
              <span
                key={section.category}
                data-shopping="section-chip"
                data-category={section.category}
                style={{ ...PILL, gap: 6 }}
              >
                <Icon name={SHOP_CAT_ICON[section.category]} size={12} /> {section.label} · {section.open}/
                {section.total}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Переключатель списков */}
      <div
        className="w2d-shop__chips"
        style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}
        data-shopping="list-chips"
      >
        {activeLists.map((l) => (
          <button
            key={l.id}
            type="button"
            data-shopping="list-chip"
            data-list-id={l.id}
            aria-pressed={l.id === list.id}
            onClick={() => selectList(l.id)}
            style={chip(l.id === list.id)}
          >
            <NativeIcon name="cart" size={14} /> {l.name}
            {l.archived ? ` · ${L('архив', 'archived')}` : ''}
            {l.items.length > 0 ? ` · ${l.items.length}` : ''}
          </button>
        ))}
      </div>

      {/* Менеджер списков */}
      {showListManager && (
        <div style={CARD} data-shopping="lists-panel">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              data-shopping="list-name-input"
              value={listNameDraft}
              onChange={(e) => setListNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddList();
                }
              }}
              placeholder={L('Название нового списка', 'New list name')}
              aria-label={L('Название нового списка', 'New list name')}
              style={{ ...INPUT, flex: 1, minWidth: 160 }}
            />
            <button
              type="button"
              data-shopping="list-add"
              onClick={handleAddList}
              style={{ ...btn('primary'), fontSize: 12 }}
            >
              {L('+ Список', '+ List')}
            </button>
          </div>
          {store.lists.length >= SHOPPING_LISTS_MAX && (
            <div style={{ fontSize: 11.5, color: colors.textSubtle, marginTop: 6 }}>
              {L(`Лимит ${SHOPPING_LISTS_MAX} списков достигнут.`, `Limit of ${SHOPPING_LISTS_MAX} lists reached.`)}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {[...store.lists]
              .sort((a, b) => Number(!!a.archived) - Number(!!b.archived))
              .map((l) => (
                <div
                  key={l.id}
                  data-shopping="list-manage-row"
                  data-list-id={l.id}
                  style={{
                    padding: 10,
                    borderRadius: 12,
                    background: 'var(--surface-2)',
                    border: `1px solid ${colors.border}`,
                  }}
                >
                  {renamingListId === l.id ? (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <input
                        data-shopping="list-rename-input"
                        value={listRenameDraft}
                        onChange={(e) => setListRenameDraft(e.target.value)}
                        aria-label={L('Новое название списка', 'New list name')}
                        style={{ ...INPUT, flex: 1, minWidth: 140 }}
                      />
                      <button
                        type="button"
                        data-shopping="list-rename-save"
                        onClick={() => saveRenameList(l.id)}
                        style={{ ...btn('primary'), fontSize: 11.5 }}
                      >
                        {L('Сохранить', 'Save')}
                      </button>
                      <button
                        type="button"
                        data-shopping="list-rename-cancel"
                        onClick={() => setRenamingListId(null)}
                        style={{ ...btn('ghost'), fontSize: 11.5, minWidth: 44 }}
                      >
                        <Icon name="x" size={16} />
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ flex: 1, minWidth: 100, fontSize: 13, fontWeight: 700, color: colors.text }}>
                        {l.name}
                        {l.archived ? ` · ${L('архив', 'archived')}` : ''}{' '}
                        <span style={{ color: colors.textSubtle, fontWeight: 500 }}>· {l.items.length}</span>
                      </span>
                      <button
                        type="button"
                        data-shopping="list-select"
                        onClick={() => selectList(l.id)}
                        style={{ ...btn(l.id === list.id ? 'accentSoft' : 'ghost'), fontSize: 11 }}
                      >
                        {L('Открыть', 'Open')}
                      </button>
                      <button
                        type="button"
                        data-shopping="list-rename"
                        onClick={() => startRenameList(l)}
                        style={{ ...btn('ghost'), fontSize: 11 }}
                      >
                        {L('Переименовать', 'Rename')}
                      </button>
                      <button
                        type="button"
                        data-shopping="list-archive"
                        onClick={() => handleArchiveList(l)}
                        style={{ ...btn('ghost'), fontSize: 11 }}
                      >
                        {l.archived ? L('Вернуть', 'Restore') : L('В архив', 'Archive')}
                      </button>
                      <button
                        type="button"
                        data-shopping="list-delete"
                        onClick={() => setConfirmListDeleteId((prev) => (prev === l.id ? null : l.id))}
                        style={{ ...btn(confirmListDeleteId === l.id ? 'danger' : 'ghost'), fontSize: 11 }}
                      >
                        {L('Удалить', 'Delete')}
                      </button>
                      {confirmListDeleteId === l.id && (
                        <button
                          type="button"
                          data-shopping="list-delete-confirm"
                          onClick={() => handleDeleteList(l.id)}
                          style={{ ...btn('danger'), fontSize: 11 }}
                        >
                          {L('Точно удалить?', 'Delete list?')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Добавление позиции */}
      <div style={CARD} data-shopping="composer">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            data-shopping="add-input"
            value={addInput}
            onChange={(e) => handleAddInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder={L('Например: 2 кг курица или молоко 1 л', 'e.g. 2 kg chicken or milk 1 l')}
            aria-label={L('Добавить товар', 'Add item')}
            style={{ ...INPUT, flex: 1, minWidth: 180 }}
          />
          <button
            type="button"
            data-shopping="add-item"
            onClick={handleAdd}
            style={{ ...btn('primary'), fontSize: 13, padding: '8px 16px' }}
          >
            {L('Добавить', 'Add')}
          </button>
        </div>
        <div
          data-shopping="add-parse-hint"
          style={{ fontSize: 11.5, color: colors.textSubtle, marginTop: 6, minHeight: 16, lineHeight: 1.4 }}
        >
          {addInput.trim() && parsedAdd
            ? L(
                `Распознано: ${parsedAdd.name}${parsedAdd.qty !== undefined ? ` · ${formatShoppingQty(parsedAdd.qty)} ${parsedAdd.unit}` : ''} · ${categoryLabel(parsedAdd.category, locale)}`,
                `Parsed: ${parsedAdd.name}${parsedAdd.qty !== undefined ? ` · ${formatShoppingQty(parsedAdd.qty)} ${parsedAdd.unit}` : ''} · ${categoryLabel(parsedAdd.category, locale)}`,
              )
            : L(
                'Подсказка: «2 кг курица» или «молоко 1 л» — количество и категория определятся сами.',
                'Tip: “2 kg chicken” or “milk 1 l” — quantity and category are detected automatically.',
              )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <span style={{ fontSize: 11.5, color: colors.textSubtle }}>{L('Количество', 'Quantity')}</span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              data-shopping="add-qty-minus"
              aria-label={L('Уменьшить количество', 'Decrease quantity')}
              onClick={() => changeDraftQty(-1)}
              style={STEP_BTN}
            >
              −
            </button>
            <span
              data-shopping="add-qty"
              style={{
                minWidth: 44,
                textAlign: 'center',
                fontSize: 12.5,
                fontWeight: 700,
                color: colors.text,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatShoppingQty(effectiveQty ?? 1)}
            </span>
            <button
              type="button"
              data-shopping="add-qty-plus"
              aria-label={L('Увеличить количество', 'Increase quantity')}
              onClick={() => changeDraftQty(1)}
              style={STEP_BTN}
            >
              +
            </button>
          </div>
          <span style={{ fontSize: 11.5, color: colors.textSubtle }}>{L('Единица', 'Unit')}</span>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, width: '100%' }}>
            {SHOPPING_UNITS.map((unit) => (
              <button
                key={unit}
                type="button"
                data-shopping="add-unit"
                data-unit={unit}
                aria-pressed={effectiveUnit === unit}
                onClick={() => setDraftUnit(unit)}
                style={chip(effectiveUnit === unit)}
              >
                {unit}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 11.5, color: colors.textSubtle, marginBottom: 4 }}>{L('Категория', 'Category')}</div>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
            <button
              type="button"
              data-shopping="add-category"
              data-category="auto"
              aria-pressed={draftCategory === 'auto'}
              onClick={() => setDraftCategory('auto')}
              style={chip(draftCategory === 'auto')}
            >
              {L('Авто', 'Auto')}
              {parsedAdd && draftCategory === 'auto' ? ` · ${categoryLabel(parsedAdd.category, locale)}` : ''}
            </button>
            {SHOPPING_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                data-shopping="add-category"
                data-category={cat}
                aria-pressed={draftCategory === cat}
                onClick={() => setDraftCategory(cat)}
                style={chip(draftCategory === cat)}
              >
                <Icon name={SHOP_CAT_ICON[cat]} size={13} /> {categoryLabel(cat, locale)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Поиск / фильтры / действия */}
      <div className="w2d-card" style={CARD} data-shopping="toolbar">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            data-shopping="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={L('Поиск по списку…', 'Search list…')}
            aria-label={L('Поиск по списку', 'Search list')}
            style={{ ...INPUT, flex: 1, minWidth: 160 }}
          />
          {search && (
            <button
              type="button"
              data-shopping="search-clear"
              aria-label={L('Очистить поиск', 'Clear search')}
              onClick={() => setSearch('')}
              style={{ ...btn('ghost'), fontSize: 11.5, minWidth: 44 }}
            >
              <Icon name="x" size={16} />
            </button>
          )}
          <button
            type="button"
            data-shopping="hide-checked"
            aria-pressed={hideChecked}
            onClick={() => {
              setHideChecked((v) => !v);
              if (filter === 'checked') setFilter('all');
            }}
            style={{ ...btn(hideChecked ? 'accentSoft' : 'ghost'), fontSize: 11.5 }}
          >
            {hideChecked ? L('Показать купленные', 'Show checked') : L('Скрыть купленные', 'Hide checked')}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 8, paddingBottom: 2 }}>
          {(['all', 'open', 'important', 'checked'] as ShoppingFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              data-shopping="filter"
              data-filter={f}
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                if (f === 'checked') setHideChecked(false);
              }}
              style={chip(filter === f)}
            >
              {f === 'all'
                ? L('Все', 'All')
                : f === 'open'
                  ? L('Открытые', 'Open')
                  : f === 'important'
                    ? L('Важные', 'Important')
                    : L('Купленные', 'Checked')}{' '}
              {f === 'open'
                ? summary.openCount
                : f === 'checked'
                  ? summary.checkedCount
                  : f === 'important'
                    ? summary.importantCount
                    : summary.totalCount}
            </button>
          ))}
        </div>

        <div
          style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 8, paddingBottom: 2, alignItems: 'center' }}
        >
          <span style={{ fontSize: 11.5, color: colors.textSubtle }}>{L('Сортировка', 'Sort')}:</span>
          {(['manual', 'name', 'created'] as ShoppingSort[]).map((s) => (
            <button
              key={s}
              type="button"
              data-shopping="sort"
              data-sort={s}
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
              style={chip(sort === s)}
            >
              {s === 'manual' ? L('По порядку', 'Manual') : s === 'name' ? L('По имени', 'Name') : L('Новые', 'Newest')}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button
            type="button"
            data-shopping="open-templates"
            onClick={() => openPanel('templates')}
            style={{ ...btn('accentSoft'), fontSize: 11.5 }}
          >
            {L('Шаблоны', 'Templates')}
          </button>
          <button
            type="button"
            data-shopping="open-history"
            onClick={() => openPanel('history')}
            style={{ ...btn('ghost'), fontSize: 11.5 }}
          >
            {L('История', 'History')}
            {store.history.length > 0 ? ` (${store.history.length})` : ''}
          </button>
          <button
            type="button"
            data-shopping="open-export"
            onClick={() => openPanel('export')}
            style={{ ...btn('ghost'), fontSize: 11.5 }}
          >
            {L('Экспорт', 'Export')}
          </button>
          <button
            type="button"
            data-shopping="open-import"
            onClick={() => openPanel('import')}
            style={{ ...btn('ghost'), fontSize: 11.5 }}
          >
            {L('Импорт', 'Import')}
          </button>
        </div>

        {list.items.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button
              type="button"
              data-shopping="check-all"
              onClick={() => handleCheckAll(true)}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              {L('Отметить все', 'Check all')}
            </button>
            <button
              type="button"
              data-shopping="uncheck-all"
              onClick={() => handleCheckAll(false)}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              {L('Снять все', 'Uncheck all')}
            </button>
            <button
              type="button"
              data-shopping="merge-duplicates"
              onClick={handleMergeDuplicates}
              style={{ ...btn('ghost'), fontSize: 11.5 }}
            >
              {L('Объединить одинаковые', 'Merge duplicates')}
            </button>
            <button
              type="button"
              data-shopping="clear-checked"
              disabled={summary.checkedCount === 0}
              onClick={handleClearChecked}
              style={{
                ...btn('ghost'),
                fontSize: 11.5,
                opacity: summary.checkedCount === 0 ? 0.5 : 1,
                cursor: summary.checkedCount === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              {L('Убрать купленные в историю', 'Archive checked')}
            </button>
            {confirmComplete ? (
              <>
                <button
                  type="button"
                  data-shopping="complete-confirm"
                  onClick={handleComplete}
                  style={{ ...btn('danger'), fontSize: 11.5 }}
                >
                  {L('Завершить и очистить?', 'Complete and clear?')}
                </button>
                <button
                  type="button"
                  data-shopping="complete-cancel"
                  onClick={() => setConfirmComplete(false)}
                  style={{ ...btn('ghost'), fontSize: 11.5 }}
                >
                  {L('Отмена', 'Cancel')}
                </button>
              </>
            ) : (
              <button
                type="button"
                data-shopping="complete-list"
                onClick={() => setConfirmComplete(true)}
                style={{ ...btn('ghost'), fontSize: 11.5 }}
              >
                {L('Завершить список', 'Complete list')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Список позиций */}
      <div className="w2d-card" style={CARD} data-shopping="list">
        {list.items.length === 0 ? (
          <div data-shopping="empty-state" style={{ fontSize: 12.5, color: colors.textSubtle, lineHeight: 1.5 }}>
            {L(
              'Список пуст. Добавьте первый товар — можно строкой «2 кг курица».',
              'The list is empty. Add your first item — try “2 kg chicken”.',
            )}
          </div>
        ) : groups.length === 0 ? (
          <div data-shopping="empty-state" style={{ fontSize: 12.5, color: colors.textSubtle, lineHeight: 1.5 }}>
            {L('Ничего не найдено по фильтру.', 'Nothing matches the filter.')}
          </div>
        ) : (
          groups.map((group) => (
            <div
              key={group.category}
              data-shopping="group"
              data-section={group.category}
              data-category={group.category}
              style={{ marginBottom: 12 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span className="w2d-shop__cat-icon" aria-hidden="true">
                  <Icon name={SHOP_CAT_ICON[group.category]} size={14} />
                </span>
                <span
                  data-shopping="section-label"
                  data-category={group.category}
                  style={{ fontSize: 12.5, fontWeight: 800, color: colors.text }}
                >
                  {categoryLabel(group.category, locale)}
                </span>
                <span
                  data-shopping="group-count"
                  style={{ fontSize: 11, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}
                >
                  {group.checkedCount > 0 ? `${group.checkedCount}/${group.totalCount}` : `${group.totalCount}`}
                </span>
                {group.totalCost > 0 && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      fontSize: 11,
                      color: colors.textSubtle,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatShoppingMoney(group.totalCost)}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {group.items.map((item) => renderItem(item))}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Мини-склад: остатки и сроки годности (D-11) */}
      <div className="w2d-card" style={CARD} data-pantry="root">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span aria-hidden="true" style={{ display: 'inline-flex', color: colors.primary }}>
            <NativeIcon name="layers" size={18} />
          </span>
          <div style={{ flex: 1, minWidth: 120 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: colors.text }}>{L('Склад', 'Pantry')}</div>
            <div
              data-pantry="summary"
              style={{ fontSize: 11.5, color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}
            >
              {pantryItems.length === 0
                ? L('Остатки и сроки годности', 'Stock and expiry dates')
                : L(`Позиций: ${pantryItems.length}`, `Items: ${pantryItems.length}`)}
            </div>
          </div>
          {pantryItems.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {pantryStatusCounts.low > 0 && (
                <span data-pantry="count-low" style={PILL}>
                  {L(`заканчивается: ${pantryStatusCounts.low}`, `low: ${pantryStatusCounts.low}`)}
                </span>
              )}
              {pantryStatusCounts.out > 0 && (
                <span data-pantry="count-out" style={PILL}>
                  {L(`закончилось: ${pantryStatusCounts.out}`, `out: ${pantryStatusCounts.out}`)}
                </span>
              )}
              {pantryStatusCounts.expiring > 0 && (
                <span data-pantry="count-expiring" style={PILL}>
                  {L(`скоро истекает: ${pantryStatusCounts.expiring}`, `expiring: ${pantryStatusCounts.expiring}`)}
                </span>
              )}
              {pantryStatusCounts.expired > 0 && (
                <span data-pantry="count-expired" style={PILL}>
                  {L(`истёк срок: ${pantryStatusCounts.expired}`, `expired: ${pantryStatusCounts.expired}`)}
                </span>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <input
            data-pantry="name"
            value={pantryName}
            onChange={(e) => setPantryName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddPantry();
              }
            }}
            placeholder={L('Название продукта', 'Product name')}
            aria-label={L('Название продукта на складе', 'Pantry product name')}
            style={{ ...INPUT, flex: 1, minWidth: 160 }}
          />
          <input
            data-pantry="qty"
            value={pantryQtyDraft}
            onChange={(e) => setPantryQtyDraft(e.target.value)}
            placeholder={L('Кол-во', 'Qty')}
            aria-label={L('Количество на складе', 'Pantry quantity')}
            inputMode="decimal"
            style={{ ...INPUT, width: 92 }}
          />
          <input
            data-pantry="expiry"
            value={pantryExpiryDraft}
            onChange={(e) => setPantryExpiryDraft(e.target.value)}
            placeholder={L('Срок: +1m, 2512, 25.12', 'Expiry: +1m, 2512, 25.12')}
            aria-label={L('Срок годности', 'Expiry date')}
            style={{ ...INPUT, flex: 1, minWidth: 150 }}
          />
          <input
            data-pantry="threshold"
            value={pantryThresholdDraft}
            onChange={(e) => setPantryThresholdDraft(e.target.value)}
            placeholder={L('Порог «заканчивается»', 'Low threshold')}
            aria-label={L('Порог «заканчивается»', 'Low threshold')}
            inputMode="decimal"
            style={{ ...INPUT, width: 150 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, marginTop: 8 }}>
          <span style={{ fontSize: 11.5, color: colors.textSubtle, alignSelf: 'center' }}>{L('Единица', 'Unit')}</span>
          {SHOPPING_UNITS.map((unit) => (
            <button
              key={unit}
              type="button"
              data-pantry="unit"
              data-unit={unit}
              aria-pressed={pantryUnitDraft === unit}
              onClick={() => setPantryUnitDraft(unit)}
              style={chip(pantryUnitDraft === unit)}
            >
              {unit}
            </button>
          ))}
        </div>

        <div
          data-pantry="expiry-hint"
          style={{ fontSize: 11.5, color: colors.textSubtle, marginTop: 6, minHeight: 16, lineHeight: 1.4 }}
        >
          {pantryExpiryDraft.trim()
            ? pantryParsedExpiry
              ? L(`Срок годности: ${pantryParsedExpiry}`, `Expiry date: ${pantryParsedExpiry}`)
              : L(
                  'Не удалось разобрать срок — примеры: +1m, +2w, +3d, +1y, 2512, 25.12, 2027-01-01.',
                  'Could not parse the date — examples: +1m, +2w, +3d, +1y, 2512, 25.12, 2027-01-01.',
                )
            : L(
                'Срок годности: +1m (месяц), +2w (недели), +3d (дни), 2512, 25.12 или 2027-01-01.',
                'Expiry date: +1m (month), +2w (weeks), +3d (days), 2512, 25.12 or 2027-01-01.',
              )}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <button
            type="button"
            data-pantry="add"
            onClick={handleAddPantry}
            style={{ ...btn('primary'), fontSize: 12.5 }}
          >
            {L('На склад', 'Add to pantry')}
          </button>
          <button
            type="button"
            data-pantry="to-shopping"
            disabled={pantryCandidates.length === 0}
            onClick={handlePantryToShopping}
            style={{
              ...btn('accentSoft'),
              fontSize: 11.5,
              opacity: pantryCandidates.length === 0 ? 0.5 : 1,
              cursor: pantryCandidates.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            {L('Добавить заканчивающееся в список покупок', 'Add low/expired items to shopping list')}
            {pantryCandidates.length > 0 ? ` (${pantryCandidates.length})` : ''}
          </button>
        </div>

        {pantryItems.length === 0 ? (
          <div data-pantry="empty" style={{ fontSize: 12.5, color: colors.textSubtle, marginTop: 10, lineHeight: 1.5 }}>
            {L(
              'Склад пуст. Добавьте продукт с остатком и сроком годности — список покупок подскажет, что заканчивается.',
              'Pantry is empty. Add a product with its amount and expiry date — the shopping list will suggest what is running low.',
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {pantryItems.map((item) => {
              const status = pantryStatus(item, todayIso);
              const confirming = pantryConfirmDeleteId === item.id;
              return (
                <div
                  key={item.id}
                  data-pantry="item"
                  data-pantry-id={item.id}
                  data-status={status}
                  style={{
                    padding: 10,
                    borderRadius: 12,
                    background: 'var(--surface-2)',
                    border: `1px solid ${colors.border}`,
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 110 }}>
                      <div
                        data-pantry="item-name"
                        style={{ fontSize: 13, fontWeight: 700, color: colors.text, overflowWrap: 'anywhere' }}
                      >
                        {item.name}
                      </div>
                      <div
                        data-pantry="item-meta"
                        style={{
                          fontSize: 11,
                          color: colors.textSubtle,
                          marginTop: 2,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {`${formatShoppingQty(item.qty)} ${item.unit}`}
                        {item.expiresAt ? ` · ${L('до', 'until')} ${item.expiresAt}` : ''}
                        {item.lowThreshold !== undefined
                          ? ` · ${L('порог', 'low')} ${formatShoppingQty(item.lowThreshold)} ${item.unit}`
                          : ''}
                      </div>
                    </div>
                    <span data-pantry="status" data-status={status} style={pantryStatusStyle(status)}>
                      {pantryStatusLabel(status, locale)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                    <button
                      type="button"
                      data-pantry="consume-1"
                      aria-label={L('Списать одну единицу', 'Use one unit')}
                      onClick={() => handleConsumePantry(item, 1)}
                      style={{ ...btn('ghost'), fontSize: 11.5, minWidth: 44 }}
                    >
                      −1
                    </button>
                    <button
                      type="button"
                      data-pantry="consume"
                      disabled={item.qty <= 0}
                      onClick={() => handleConsumePantry(item, item.qty)}
                      style={{
                        ...btn('ghost'),
                        fontSize: 11.5,
                        opacity: item.qty <= 0 ? 0.5 : 1,
                        cursor: item.qty <= 0 ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {L('Списать', 'Use up')}
                    </button>
                    <button
                      type="button"
                      data-pantry="remove"
                      aria-label={L('Удалить позицию склада', 'Remove pantry item')}
                      onClick={() => setPantryConfirmDeleteId((prev) => (prev === item.id ? null : item.id))}
                      style={{ ...btn(confirming ? 'danger' : 'ghost'), minWidth: 44, padding: '4px 8px' }}
                    >
                      {confirming ? '?' : <NativeIcon name="trash" size={15} />}
                    </button>
                    {confirming && (
                      <>
                        <button
                          type="button"
                          data-pantry="remove-confirm"
                          onClick={() => confirmRemovePantry(item.id)}
                          style={{ ...btn('danger'), fontSize: 11.5 }}
                        >
                          {L('Удалить', 'Delete')}
                        </button>
                        <button
                          type="button"
                          data-pantry="remove-cancel"
                          onClick={() => setPantryConfirmDeleteId(null)}
                          style={{ ...btn('ghost'), fontSize: 11.5 }}
                        >
                          {L('Отмена', 'Cancel')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Модальные листы */}
      {panel !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={panelTitle}
          data-shopping="sheet"
          data-sheet={panel}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPanel(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10020,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.55)',
          }}
        >
          <div data-shopping={`${panel}-panel`} style={SHEET}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 10,
                paddingBottom: 8,
                borderBottom: `1px solid ${colors.border}`,
              }}
            >
              <div style={{ flex: 1, fontSize: 15, fontWeight: 800, color: colors.text }}>{panelTitle}</div>
              <button
                type="button"
                data-shopping="close-panel"
                aria-label={L('Закрыть', 'Close')}
                onClick={() => setPanel(null)}
                style={{ ...btn('ghost'), minWidth: 44, padding: '4px 8px' }}
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            {panel === 'templates' && (
              <>
                <div style={CARD}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: colors.text, marginBottom: 4 }}>
                    {L('Сохранить текущий список', 'Save current list')}
                  </div>
                  <div style={{ fontSize: 11.5, color: colors.textSubtle, marginBottom: 8 }}>
                    {L('В шаблон попадут только некупленные позиции.', 'Only unchecked items go into the template.')}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      data-shopping="template-name-input"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      placeholder={L('Название шаблона', 'Template name')}
                      aria-label={L('Название шаблона', 'Template name')}
                      style={{ ...INPUT, flex: 1, minWidth: 160 }}
                    />
                    <button
                      type="button"
                      data-shopping="template-save"
                      onClick={handleSaveTemplate}
                      style={{ ...btn('primary'), fontSize: 12 }}
                    >
                      {L('Сохранить', 'Save')}
                    </button>
                  </div>
                  <button
                    type="button"
                    data-shopping="template-merge-qty"
                    aria-pressed={templateMergeQty}
                    onClick={() => setTemplateMergeQty((v) => !v)}
                    style={{ ...btn(templateMergeQty ? 'accentSoft' : 'ghost'), marginTop: 8, fontSize: 11.5 }}
                  >
                    {L('Суммировать количество при добавлении', 'Sum quantities when merging')}
                  </button>
                </div>

                {[
                  { key: 'builtin', title: L('Встроенные', 'Built-in'), items: builtinTemplates },
                  { key: 'custom', title: L('Мои шаблоны', 'My templates'), items: store.templates },
                ].map((section) => (
                  <div key={section.key} style={{ marginTop: 12 }}>
                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 800,
                        color: colors.textSubtle,
                        letterSpacing: '0.4px',
                        textTransform: 'uppercase',
                        marginBottom: 6,
                      }}
                    >
                      {section.title}
                    </div>
                    {section.items.length === 0 ? (
                      <div style={{ fontSize: 12, color: colors.textSubtle }}>
                        {L('Пока нет своих шаблонов.', 'No custom templates yet.')}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {section.items.map((tpl) => (
                          <div
                            key={tpl.id}
                            data-shopping="template-item"
                            data-template-id={tpl.id}
                            style={{
                              padding: 10,
                              borderRadius: 12,
                              background: 'var(--surface-2)',
                              border: `1px solid ${colors.border}`,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <div style={{ flex: 1, minWidth: 100 }}>
                                <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>
                                  {templateLabel(tpl, locale)}
                                </div>
                                <div style={{ fontSize: 11, color: colors.textSubtle, overflowWrap: 'anywhere' }}>
                                  {L(`Позиций: ${tpl.items.length}`, `Items: ${tpl.items.length}`)} ·{' '}
                                  {tpl.items
                                    .slice(0, 3)
                                    .map((i) => i.name)
                                    .join(', ')}
                                  {tpl.items.length > 3 ? '…' : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                data-shopping="template-apply-merge"
                                onClick={() => handleApplyTemplate(tpl.id, 'merge')}
                                style={{ ...btn('accentSoft'), fontSize: 11.5 }}
                              >
                                {L('В список', 'Merge')}
                              </button>
                              <button
                                type="button"
                                data-shopping="template-apply-replace"
                                onClick={() => handleApplyTemplate(tpl.id, 'replace')}
                                style={{ ...btn('ghost'), fontSize: 11.5 }}
                              >
                                {L('Заменить', 'Replace')}
                              </button>
                              {!tpl.builtin && (
                                <button
                                  type="button"
                                  data-shopping="template-delete"
                                  aria-label={L('Удалить шаблон', 'Delete template')}
                                  onClick={() => handleDeleteTemplate(tpl.id)}
                                  style={{ ...btn('danger'), fontSize: 11.5, minWidth: 44 }}
                                >
                                  <NativeIcon name="trash" size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}

            {panel === 'history' && (
              <>
                {store.history.length === 0 ? (
                  <div
                    data-shopping="history-empty"
                    style={{ fontSize: 12.5, color: colors.textSubtle, lineHeight: 1.5 }}
                  >
                    {L(
                      'История пуста. Она пополнится, когда вы уберёте купленные товары или завершите список.',
                      'History is empty. It fills up when you archive checked items or complete a list.',
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {store.history.map((entry) => (
                      <div
                        key={entry.id}
                        data-shopping="history-item"
                        data-history-id={entry.id}
                        style={{
                          padding: 10,
                          borderRadius: 12,
                          background: 'var(--surface-2)',
                          border: `1px solid ${colors.border}`,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: 120 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: colors.text }}>{entry.listName}</div>
                            <div style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
                              {historyDate(entry, locale)} ·{' '}
                              {entry.reason === 'complete'
                                ? L('Список завершён', 'List completed')
                                : L('Очистка купленного', 'Checked cleared')}{' '}
                              · {L(`Позиций: ${entry.totalCount}`, `Items: ${entry.totalCount}`)}
                              {entry.total > 0 ? ` · ${formatShoppingMoney(entry.total)}` : ''}
                            </div>
                            <div
                              style={{ fontSize: 11, color: colors.textSubtle, marginTop: 2, overflowWrap: 'anywhere' }}
                            >
                              {entry.items
                                .slice(0, 3)
                                .map((i) => i.name)
                                .join(', ')}
                              {entry.items.length > 3 ? ` +${entry.items.length - 3}` : ''}
                            </div>
                          </div>
                          {confirmRestoreId === entry.id ? (
                            <>
                              <button
                                type="button"
                                data-shopping="history-restore-confirm"
                                onClick={() => handleRestore(entry.id)}
                                style={{ ...btn('primary'), fontSize: 11.5 }}
                              >
                                {L('Заменить список?', 'Replace list?')}
                              </button>
                              <button
                                type="button"
                                data-shopping="history-restore-cancel"
                                onClick={() => setConfirmRestoreId(null)}
                                style={{ ...btn('ghost'), fontSize: 11.5 }}
                              >
                                {L('Отмена', 'Cancel')}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              data-shopping="history-restore"
                              onClick={() => setConfirmRestoreId(entry.id)}
                              style={{ ...btn('accentSoft'), fontSize: 11.5 }}
                            >
                              {L('Восстановить', 'Restore')}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {store.history.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                    {confirmClearHistory ? (
                      <>
                        <button
                          type="button"
                          data-shopping="history-clear-confirm"
                          onClick={handleClearHistory}
                          style={{ ...btn('danger'), fontSize: 11.5 }}
                        >
                          {L('Точно очистить историю?', 'Clear history?')}
                        </button>
                        <button
                          type="button"
                          data-shopping="history-clear-cancel"
                          onClick={() => setConfirmClearHistory(false)}
                          style={{ ...btn('ghost'), fontSize: 11.5 }}
                        >
                          {L('Отмена', 'Cancel')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-shopping="history-clear"
                        onClick={() => setConfirmClearHistory(true)}
                        style={{ ...btn('ghost'), fontSize: 11.5 }}
                      >
                        {L('Очистить историю', 'Clear history')}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}

            {panel === 'export' && (
              <>
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                  {(['text', 'md', 'csv', 'json'] as ExportFormat[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      data-shopping="export-format"
                      data-format={f}
                      aria-pressed={exportFormat === f}
                      onClick={() => {
                        setExportFormat(f);
                        setExportStatus('');
                      }}
                      style={chip(exportFormat === f)}
                    >
                      {f === 'text' ? L('Текст', 'Text') : f === 'md' ? 'Markdown' : f === 'csv' ? 'CSV' : 'JSON'}
                    </button>
                  ))}
                  <button
                    type="button"
                    data-shopping="export-include-checked"
                    aria-pressed={exportIncludeChecked}
                    onClick={() => setExportIncludeChecked((v) => !v)}
                    style={chip(exportIncludeChecked)}
                  >
                    {exportIncludeChecked ? L('С купленными', 'With checked') : L('Без купленных', 'Open only')}
                  </button>
                </div>
                <pre
                  data-shopping="export-preview"
                  style={{
                    margin: '10px 0 0',
                    padding: 12,
                    borderRadius: 12,
                    background: 'rgba(0,0,0,0.28)',
                    border: `1px solid ${colors.border}`,
                    color: colors.text,
                    fontSize: 12,
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    maxHeight: '42dvh',
                    overflow: 'auto',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                  }}
                >
                  {exportText}
                </pre>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
                  <button
                    type="button"
                    data-shopping="export-copy"
                    onClick={() => void handleExportCopy()}
                    style={{ ...btn('primary'), fontSize: 12 }}
                  >
                    {L('Поделиться / копировать', 'Share / copy')}
                  </button>
                  <button
                    type="button"
                    data-shopping="export-save"
                    onClick={() => void handleExportSave()}
                    style={{ ...btn('accentSoft'), fontSize: 12 }}
                  >
                    {L('Сохранить файл', 'Save file')}
                  </button>
                  {exportStatus && (
                    <span
                      data-shopping="export-status"
                      role="status"
                      style={{ fontSize: 11.5, color: colors.textMuted, alignSelf: 'center' }}
                    >
                      {exportStatus}
                    </span>
                  )}
                </div>
              </>
            )}

            {panel === 'import' && (
              <>
                <textarea
                  data-shopping="import-text"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={L(
                    'По одной позиции в строке:\n2 кг курица\nмолоко 1 л\n3 шт яйца',
                    'One item per line:\n2 kg chicken\nmilk 1 l\n3 pcs eggs',
                  )}
                  aria-label={L('Текст для импорта', 'Text to import')}
                  rows={5}
                  style={{ ...INPUT, minHeight: 110, resize: 'vertical', fontFamily: 'inherit' }}
                />
                <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {(['merge', 'replace'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      data-shopping="import-mode"
                      data-mode={m}
                      aria-pressed={importMode === m}
                      onClick={() => setImportMode(m)}
                      style={chip(importMode === m)}
                    >
                      {m === 'merge' ? L('Добавить к списку', 'Add to list') : L('Заменить список', 'Replace list')}
                    </button>
                  ))}
                </div>
                <div
                  data-shopping="import-preview"
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 12,
                    background: 'rgba(0,0,0,0.2)',
                    border: `1px solid ${colors.border}`,
                  }}
                >
                  {importText.trim() === '' ? (
                    <div style={{ fontSize: 12, color: colors.textSubtle }}>
                      {L(
                        'Вставьте строки или JSON — здесь появится предпросмотр.',
                        'Paste lines or JSON — a preview will appear here.',
                      )}
                    </div>
                  ) : importIsJson ? (
                    importJson && importJson.ok ? (
                      <>
                        <div
                          data-shopping="import-json-info"
                          style={{ fontSize: 11.5, color: colors.textSubtle, marginBottom: 6 }}
                        >
                          {L(
                            `JSON-список: ${importJson.list.name} · позиций: ${importJson.list.items.length}`,
                            `JSON list: ${importJson.list.name} · items: ${importJson.list.items.length}`,
                          )}
                        </div>
                        {importJson.list.items.length === 0 ? (
                          <div data-shopping="import-skipped" style={{ fontSize: 12, color: colors.textSubtle }}>
                            {L(
                              'JSON-список пуст — в режиме замены список будет очищен.',
                              'JSON list is empty — replace mode will clear the list.',
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                              maxHeight: '28dvh',
                              overflowY: 'auto',
                            }}
                          >
                            {importJson.list.items.map((it, idx) => (
                              <div
                                key={`${it.name}-${idx}`}
                                data-shopping="import-preview-item"
                                style={{
                                  display: 'flex',
                                  gap: 8,
                                  alignItems: 'center',
                                  fontSize: 12,
                                  color: colors.text,
                                  padding: '4px 0',
                                }}
                              >
                                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{it.name}</span>
                                <span style={{ color: colors.textSubtle, whiteSpace: 'nowrap' }}>
                                  {it.qty !== undefined ? `${formatShoppingQty(it.qty)} ${it.unit}` : it.unit}
                                </span>
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    padding: '2px 6px',
                                    borderRadius: 8,
                                    background: 'var(--surface-2)',
                                    color: colors.textSubtle,
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {categoryLabel(it.category, locale)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div data-shopping="import-json-invalid" style={{ fontSize: 12, color: colors.textSubtle }}>
                        {L(
                          'Не удалось разобрать JSON — проверьте формат файла.',
                          'Could not parse JSON — check the file format.',
                        )}
                      </div>
                    )
                  ) : importPreview.items.length === 0 ? (
                    <div data-shopping="import-skipped" style={{ fontSize: 12, color: colors.textSubtle }}>
                      {L('Не удалось распознать ни одной позиции.', 'Could not parse any item.')}
                    </div>
                  ) : (
                    <>
                      <div style={{ fontSize: 11.5, color: colors.textSubtle, marginBottom: 6 }}>
                        {L(`Распознано: ${importPreview.items.length}`, `Parsed: ${importPreview.items.length}`)}
                        {importPreview.skipped > 0 && (
                          <span data-shopping="import-skipped">
                            {L(
                              ` · пропущено строк: ${importPreview.skipped}`,
                              ` · skipped lines: ${importPreview.skipped}`,
                            )}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          maxHeight: '28dvh',
                          overflowY: 'auto',
                        }}
                      >
                        {importPreview.items.map((it, idx) => (
                          <div
                            key={`${it.name}-${idx}`}
                            data-shopping="import-preview-item"
                            style={{
                              display: 'flex',
                              gap: 8,
                              alignItems: 'center',
                              fontSize: 12,
                              color: colors.text,
                              padding: '4px 0',
                            }}
                          >
                            <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{it.name}</span>
                            <span style={{ color: colors.textSubtle, whiteSpace: 'nowrap' }}>
                              {it.qty !== undefined ? `${formatShoppingQty(it.qty)} ${it.unit}` : it.unit}
                            </span>
                            <span
                              style={{
                                fontSize: 10.5,
                                padding: '2px 6px',
                                borderRadius: 8,
                                background: 'var(--surface-2)',
                                color: colors.textSubtle,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {categoryLabel(it.category, locale)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  <button
                    type="button"
                    data-shopping="import-apply"
                    disabled={importApplyDisabled}
                    onClick={handleImportApply}
                    style={{
                      ...btn('primary'),
                      fontSize: 12,
                      opacity: importApplyDisabled ? 0.5 : 1,
                      cursor: importApplyDisabled ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('Импортировать', 'Import')}
                  </button>
                  <button
                    type="button"
                    data-shopping="import-diary"
                    onClick={handleImportDiary}
                    style={{ ...btn('accentSoft'), fontSize: 12 }}
                  >
                    {L('Из дневника питания (7 дней)', 'From nutrition diary (7 days)')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ShoppingListPanel;
