import React, { useState, useRef, useEffect, useMemo } from 'react';
import { FOOD_DB } from '../../../../core/nutrition-database';
import { RU_DELI_FOODS } from '../../../../data/ru-deli-foods';
import {
  RU_RETAIL_FOODS,
  RU_RETAIL_STORES,
  ruRetailToFoodItem,
  searchRuRetailFoods,
  type RuRetailStoreId,
} from '../../../../data/ru-retail-foods';
import { RU_CAFE_FOODS } from '../../../../data/ru-cafe-foods';
import { FIBER_FOODS } from '../../../../data/fiber-foods';
import { CAT_MAP_EMOJI } from '../../../../core/nutrition-utils';
import { type FoodItemLike } from '../types';
import { BarcodeScanner } from '../../../components/BarcodeScanner';
import {
  type OFFProduct,
  productToFoodItem,
  searchByName as searchOFF,
} from '../../../../engines/openfoodfacts.engine';
import { searchSharedCatalogByName } from '../../../../engines/food-barcode-catalog.engine';
import {
  importFoodCardRemote,
  isFoodCatalogRemoteConfigured,
  searchFoodCatalogRemote,
  type FoodCardImportRemoteResult,
} from '../../../../engines/food-catalog-remote';
import {
  RETAIL_CHAINS,
  RETAIL_RESULT_LIMIT,
  retailToFoodItem,
  searchRetailProducts,
  type RetailProduct,
} from '../../../../engines/retail-search.engine';
import { lookupBarcode } from '../../../../engines/barcode-lookup.engine';
import { searchLocalFoods } from '../../../../engines/food-search.engine';
import { loadFoodOfflineShard, type FoodShardItem } from '../../../../engines/food-offline-shard';
import { isCapacitorNative } from '../../../../core/app-platform';
import { parseNutritionText, findFood } from '../../../../engines/nutrition-ocr-parser';
import { readDiaryV2 } from '../diary-storage-v2';
import { LabelNutritionPanel, type LabelDraftView } from './LabelNutritionPanel';
import { PortionSheet } from './PortionSheet';
import { AddToBaseModal, type BaseFoodInitial } from './AddToBaseModal';
import { RecipePickerPanel } from './RecipePickerPanel';
import { RecipeComponentsList } from './RecipeComponentsList';
import { customFoodToFoodItem } from '../../../../engines/meal-custom-food';
import { useCustomFoods } from './hooks/useCustomFoods';
import { clampItemGrams } from './portion-limits';
import { readFavIds, servingQtyGrams, toggleFavorite } from './food-favorites';
import { per100Food } from './food-basis';
import { copyOrShareText, dataUrlToFile } from '../../../../core/apk-share';
import { consumeFoodCardShare } from '../../../../core/widget-bridge';
import { startDictation, openMicrophoneSettings, type DictationSession } from '../../../../engines/note-speech';
import { normalizeVoiceFoodText } from './voice-food-text';
import { buildRepeatYesterday, buildUsualMeals, type RepeatMealTemplate, type UsualMealTemplate } from './usual-meals';
import {
  mergeFoodResults,
  parseFoodCardText,
  TRUST_LABEL_RU,
  type FoodCardParseResult,
  type SearchCandidate,
} from '../../../../engines/food-catalog.engine';
import { rememberPortion } from './portion-memory';
import { localIsoDate } from '../../../../core/local-date';

interface AddFoodPanelProps {
  foodSearch: string;
  onFoodSearchChange: (v: string) => void;
  debouncedSearch: string;
  usdaFoods: FoodItemLike[];
  mealType: string;
  onMealTypeChange: (v: string) => void;
  allMealTypes: string[];
  onAddFoodFromDB: (food: FoodItemLike, qty?: number) => void;
  /** Рецепт из базы/«Моих рецептов» → очередь (блюдо целиком с составом). */
  onAddRecipe?: (
    recipe: import('../../../../engines/nutrition-periodization.engine').Recipe,
    servings?: number,
    custom?: boolean,
  ) => void;
  onDirectAdd?: (food: FoodItemLike, qty?: number) => void;
  customMealInput: string;
  onCustomMealInputChange: (value: string) => void;
  onAddCustomMeal: () => void;
  onShowBarcode: () => void;
  onCloseBarcode: () => void;
  showBarcode: boolean;
  onBarcodeProduct: (product: OFFProduct, grams?: number) => void;
  labelOpen: boolean;
  labelLoading: boolean;
  labelProgress: number;
  labelHint: string;
  labelError: string;
  labelDraft: LabelDraftView | null;
  labelRawText: string;
  labelBarcodeLoading: boolean;
  onOpenLabelScan: () => void;
  onCloseLabelScan: () => void;
  onLabelCamera: () => void;
  onLabelGallery: () => void;
  onLabelFieldChange: (field: 'name' | 'kcal' | 'p' | 'f' | 'c' | 'fiber' | 'barcode', value: string) => void;
  onLabelSaveToBase: () => void;
  onLabelAddToDiary: () => void;
  onLabelBarcodeScan: () => void;
  onOcrFile: (file: File) => void;
  ocrFileLoading: boolean;
  /** 0..1 — прогресс распознавания скриншота (проценты как у анализов). */
  ocrProgress?: number;
  onShowOCR: () => void;
  showOCR: boolean;
  ocrText: string;
  onOcrTextChange: (v: string) => void;
  onOcrSubmit: () => void;
  ocrError: string;
  ocrHint?: string;
  onOcrClose: () => void;
  parsedItems: any[];
  onRemoveParsedItem: (idx: number) => void;
  onUpdateParsedItemQty: (idx: number, qty: number) => void;
  onFillMicros: () => void;
  onSaveItems: () => void;
  onEditParsedItem?: (idx: number, item: any) => void;
  onFixAllLowConfidence?: () => void;
  favoriteFoods: any[];
  mealPresets: any[];
  onAddPreset: (items: any[]) => void;
  showCustomFood: boolean;
  onToggleCustomFood: () => void;
  customFoodName: string;
  onCustomFoodNameChange: (v: string) => void;
  customFoodKcal: string;
  customFoodP: string;
  customFoodF: string;
  customFoodC: string;
  onCustomFoodFieldChange: (field: string, v: string) => void;
  onAddCustomFood: () => void;
  ocrFileRef: React.RefObject<HTMLInputElement>;
  ocrCameraRef: React.RefObject<HTMLInputElement>;
  /** Очистить всю очередь (кнопка в шапке очереди). */
  onClearQueue?: () => void;
  /** Дополнительные блоки под поиском (частые продукты, недавние). */
  below?: React.ReactNode;
  /** Избранное изменилось — попросить дневник перечитать список. */
  onFavoritesChanged?: () => void;
  /** Удалить пресет приёма пищи. */
  onDeleteMealPreset?: (idx: number) => void;
  /** Открыть ручное заполнение карточки этикетки (без фото). */
  onOpenLabelManual?: () => void;
  /** Показать уведомление в дневнике. */
  onToast?: (msg: string) => void;
  /** Остаток дня до очереди (для подсказки «останется после сохранения»). */
  dayTotals?: { kcal: number; p: number; f: number; c: number };
  /** Цели дня (из плана/профиля) — для остатка в очереди и подсказок. */
  targets?: { kcal: number; protein: number; fats: number; carbs: number };
  /** Добавить шаблон приёма («Обычный завтрак» / «Как вчера») одной операцией. */
  onAddMealTemplate?: (meal: string, items: any[], label: string) => boolean;
  /** Сохранить текущую очередь как набор приёма пищи. */
  onSaveQueueAsPreset?: (meal: string, items: any[]) => void;
}

const fmt = (v: number) => Math.round((v || 0) * 10) / 10;
const fmtKcal = (v: number) => String(Math.round(v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** Честное значение карточки: отсутствующее поле — «—», а не NaN/0. */
const cardNum = (v: number | null | undefined, digits: 0 | 1 = 1) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return String(digits === 0 ? Math.round(v) : Math.round(v * 10) / 10);
};
/** App.tsx ставит флаг при deep-link «Поделиться карточкой»: обычный монтаж share не забирает. */
const CARD_SHARE_PENDING_KEY = 'he:card-share-pending';

/** Быстрые запросы для пустого поиска: то, что ищут чаще всего. */
const POPULAR_QUERIES = ['творог', 'куриная грудка', 'гречка', 'кефир', 'яйца', 'овсянка', 'банан', 'рис'];

/** 8–14 цифр — это штрихкод (EAN-8/13, UPC, ITF-14), а не название продукта. */
const isBarcodeQuery = (q: string) => /^\d{8,14}$/.test((q || '').trim());

/**
 * Ответ edge food-card-import → черновик карточки. Принимаем только полный
 * конечный КБЖУ: при любом пропуске/нечисле возвращаем null, и «Разобрать»
 * честно уходит на локальный парсер (никаких нулей вместо отсутствующих полей).
 */
function remoteCardToDraft(r: FoodCardImportRemoteResult | null | undefined): FoodCardParseResult | null {
  if (!r || !r.ok || !r.per100) return null;
  const { kcal, protein, fat, carbs } = r.per100;
  if (![kcal, protein, fat, carbs].every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)) return null;
  const rawBasis = typeof r.basis === 'string' ? r.basis.trim() : '';
  const basis: FoodCardParseResult['basis'] = rawBasis === 'serving' || rawBasis === '100g' ? rawBasis : 'unknown';
  const warnings = Array.isArray(r.warnings) ? r.warnings.map((w) => String(w)) : [];
  // Как локальный парсер: без явного базиса не делаем вид, что он точно на 100 г.
  if (basis === 'unknown') warnings.push('Базис не указан — считаем значения на 100 г');
  return {
    ok: true,
    name: r.name || 'Товар с карточки',
    ...(r.brand ? { brand: r.brand } : {}),
    ...(typeof r.packG === 'number' && Number.isFinite(r.packG) && r.packG > 0 ? { packG: r.packG } : {}),
    ...(typeof r.servingG === 'number' && Number.isFinite(r.servingG) && r.servingG > 0
      ? { servingG: r.servingG }
      : {}),
    per100: { kcal, protein, fat, carbs },
    partialPer100: { kcal, protein, fat, carbs },
    missingFields: [],
    ...(typeof r.fiber === 'number' && Number.isFinite(r.fiber) && r.fiber >= 0 ? { fiber: r.fiber } : {}),
    warnings,
    basis,
    confidence: typeof r.confidence === 'number' && Number.isFinite(r.confidence) ? r.confidence : 0.8,
  };
}

/** Строка для единого рейтинга mergeFoodResults: FoodItem + источник/доверие. */
interface MergeableFood extends SearchCandidate {
  id?: string;
  _foodSource?: string;
  [key: string]: any;
}

/**
 * Кандидат в единую выдачу: только валидные строки (непустое имя и
 * конечная ккал ≥ 0 — отсутствующее значение не подменяем нулём), с
 * точным источником для дедупа/доверия. Возвращаем копию, чтобы не
 * мутировать исходные объекты секций.
 */
function toMergeFood(item: any, source?: string): MergeableFood | null {
  if (!item || typeof item.name !== 'string' || !item.name.trim()) return null;
  if (typeof item.kcal !== 'number' || !Number.isFinite(item.kcal) || item.kcal < 0) return null;
  const resolved = String(source || item._foodSource || item.source || '').trim() || 'unknown';
  return {
    ...item,
    source: resolved,
    _foodSource: String(item._foodSource || resolved),
  };
}

/** Реальные длины GTIN: EAN-8, UPC-A (12), EAN-13, ITF-14. */
const BARCODE_LENGTHS = new Set([8, 12, 13, 14]);

/**
 * Отказы диктовки, которые лечатся не повтором, а разрешением в настройках
 * Android: для них показываем кнопку «Настройки микрофона» (как в заметках профиля).
 */
const VOICE_PERMISSION_CODES = new Set([
  'no-permission',
  'permission-blocked',
  'permission-timeout',
  'permission-request-failed',
  'no-activity',
]);

export const AddFoodPanel: React.FC<AddFoodPanelProps> = ({
  foodSearch,
  onFoodSearchChange,
  debouncedSearch,
  usdaFoods,
  mealType,
  onMealTypeChange,
  allMealTypes,
  onAddFoodFromDB,
  onAddRecipe,
  onDirectAdd,
  customMealInput,
  onCustomMealInputChange,
  onAddCustomMeal,
  onShowBarcode,
  onCloseBarcode,
  showBarcode,
  onBarcodeProduct,
  labelOpen,
  labelLoading,
  labelProgress,
  labelHint,
  labelError,
  labelDraft,
  labelRawText,
  labelBarcodeLoading,
  onOpenLabelScan,
  onCloseLabelScan,
  onLabelCamera,
  onLabelGallery,
  onLabelFieldChange,
  onLabelSaveToBase,
  onLabelAddToDiary,
  onLabelBarcodeScan,
  onOcrFile,
  ocrFileLoading,
  ocrProgress = 0,
  onShowOCR,
  showOCR,
  ocrText,
  onOcrTextChange,
  onOcrSubmit,
  ocrError,
  ocrHint,
  onOcrClose,
  parsedItems,
  onRemoveParsedItem,
  onUpdateParsedItemQty,
  onFillMicros,
  onSaveItems,
  onEditParsedItem,
  onFixAllLowConfidence,
  favoriteFoods,
  mealPresets,
  onAddPreset,
  showCustomFood,
  onToggleCustomFood,
  customFoodName,
  onCustomFoodNameChange,
  customFoodKcal,
  customFoodP,
  customFoodF,
  customFoodC,
  onCustomFoodFieldChange,
  onAddCustomFood,
  ocrFileRef,
  ocrCameraRef,
  onClearQueue,
  below,
  onFavoritesChanged,
  onDeleteMealPreset,
  onOpenLabelManual,
  onToast,
  dayTotals,
  targets,
  onAddMealTemplate,
  onSaveQueueAsPreset,
}) => {
  // АПК: системная камера/галерея вместо сырого file-input (в WebView он
  // открывается через раз). Перехват клика по плитке «Фото».
  // Свои продукты (в т.ч. распознанные с упаковки) ищем в той же строке, что
  // и FOOD_DB: иначе сохранённый продукт есть в базе, но найти его нельзя.
  const customFoods = useCustomFoods();
  // Голосовой ввод в OCR-текст: единый вход note-speech (нативный HeSpeech в APK,
  // web SpeechRecognition вне его). Промежуточные гипотезы показываем строкой
  // «Слышу: …» (в поле не пишем), финальные — нормализуем числа/единицы под
  // парсер (voice-food-text: «двести грамм» → «200 г») и дописываем с новой
  // строки: непрерывная диктовка отдаёт фразы по одной, парсер разбирает
  // продукты построчно.
  const [dictating, setDictating] = useState(false);
  /** Старт асинхронный (мост/разрешение): кнопка не даёт запустить второй микрофон. */
  const [voiceStarting, setVoiceStarting] = useState(false);
  /** Промежуточная гипотеза распознавания — показываем, что нас слышат. */
  const [voiceInterim, setVoiceInterim] = useState('');
  const [voiceError, setVoiceError] = useState('');
  /** Отказ из-за разрешения микрофона: показываем кнопку «Настройки микрофона». */
  const [micSettingsNeeded, setMicSettingsNeeded] = useState(false);
  const dictationSessionRef = useRef<DictationSession | null>(null);
  const voiceStartingRef = useRef(false);
  /** Поколение старта: стоп/закрытие панели отменяет опоздавший ответ startDictation. */
  const voiceSeqRef = useRef(0);
  const ocrTextRef = useRef(ocrText);
  const showOcrRef = useRef(showOCR);
  useEffect(() => {
    ocrTextRef.current = ocrText;
  }, [ocrText]);
  useEffect(() => {
    showOcrRef.current = showOCR;
  }, [showOCR]);
  const stopVoice = () => {
    voiceSeqRef.current += 1;
    dictationSessionRef.current?.stop();
    dictationSessionRef.current = null;
    setDictating(false);
    setVoiceInterim('');
  };
  useEffect(
    () => () => {
      showOcrRef.current = false;
      voiceSeqRef.current += 1;
      dictationSessionRef.current?.stop();
      dictationSessionRef.current = null;
    },
    [],
  );
  useEffect(() => {
    if (showOCR) return;
    stopVoice();
    setVoiceError('');
    setMicSettingsNeeded(false);
    // Только на закрытие панели: stopVoice работает через refs/сеттеры.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOCR]);
  const toggleDictation = async () => {
    if (dictating) {
      stopVoice();
      return;
    }
    if (voiceStartingRef.current) return;
    voiceStartingRef.current = true;
    const seq = ++voiceSeqRef.current;
    setVoiceStarting(true);
    setVoiceError('');
    setMicSettingsNeeded(false);
    setVoiceInterim('');
    // Причина отказа может прийти из движка ДО возврата null — тогда не
    // затираем её общим «недоступно» (паттерн ProfileNotesTab; нативный отказ
    // в разрешении иначе показывался как «нет диктовки на устройстве»).
    let reported = false;
    try {
      const session = await startDictation({
        lang: 'ru-RU',
        onText: (text, final) => {
          const t = String(text || '').trim();
          if (!t) return;
          if (!final) {
            setVoiceInterim(t);
            return;
          }
          setVoiceInterim('');
          const normalized = normalizeVoiceFoodText(t);
          if (!normalized || seq !== voiceSeqRef.current) return;
          const cur = ocrTextRef.current;
          const next = cur.trim().length === 0 ? normalized : `${cur.replace(/\s+$/, '')}\n${normalized}`;
          ocrTextRef.current = next;
          onOcrTextChange(next);
        },
        onError: (message) => {
          reported = true;
          setVoiceError(message);
          setDictating(false);
          setVoiceInterim('');
        },
        onErrorCode: (code) => {
          if (VOICE_PERMISSION_CODES.has(code)) setMicSettingsNeeded(true);
        },
        onEnd: () => {
          setDictating(false);
          setVoiceInterim('');
          dictationSessionRef.current = null;
        },
      });
      if (session && (seq !== voiceSeqRef.current || !showOcrRef.current)) {
        // Панель закрыли/нажали «Стоп», пока мост запускал движок — не оставляем микрофон.
        session.stop();
        return;
      }
      if (session) {
        dictationSessionRef.current = session;
        setDictating(true);
      } else if (!reported && seq === voiceSeqRef.current && showOcrRef.current) {
        setVoiceError('Голос недоступен на этом устройстве: нет ни системной диктовки, ни распознавания в браузере.');
      }
    } finally {
      voiceStartingRef.current = false;
      setVoiceStarting(false);
    }
  };
  const handlePhotoTile = async (e: React.MouseEvent) => {
    if (!isCapacitorNative()) return;
    e.preventDefault();
    if (ocrFileLoading) return;
    try {
      const { pickPhoto } = await import('../../../../core/native-bridge');
      const photo = await pickPhoto();
      if (!photo) return;
      // data: URL напрямую в Blob: fetch(data:) в части WebView режется CSP.
      let blob: Blob | null = null;
      try {
        const { dataUrlToBlob } = await import('../../../../engines/ocr-preprocess');
        blob = dataUrlToBlob(photo.uri);
      } catch {
        /* fallback ниже */
      }
      if (!blob) blob = await (await fetch(photo.uri)).blob();
      const file = new File([blob], `food.${photo.format || 'jpg'}`, { type: blob.type || 'image/jpeg' });
      onOcrFile(file);
    } catch {
      try {
        ocrFileRef.current?.click();
      } catch {
        /* ignore */
      }
    }
  };

  const query = debouncedSearch.trim();
  const hasQuery = query.length > 0;

  // Снимки ⭐ не хранят servingSize, поэтому для строки FOOD_DB берём полную
  // запись каталога: иначе пересчёт «порция → 100 г» не к чему применить.
  const foodDbById = useMemo(() => {
    const map = new Map<string, any>();
    for (const f of FOOD_DB as any[]) map.set(String(f.id), f);
    return map;
  }, []);
  const fullFood = (food: any) => (food?.id != null && foodDbById.get(String(food.id))) || food;
  /** Несёт источник продукта до порции/дневника: `_foodSource` читает useDiaryQueue. */
  const withFoodSource = (food: any, source?: string) => {
    const resolved = String(source ?? '').trim();
    return resolved ? { ...food, _foodSource: resolved } : food;
  };

  // FIX button-audit: ⭐ хранят урезанный снимок без servingSize — показываем и
  // кладём в дневник те же КБЖУ на 100 г, что и из поиска (Big Mac: 245 ккал).
  const favoriteFoodsPer100 = useMemo(
    () => (favoriteFoods as any[]).map((f) => per100Food(fullFood(f))),
    [favoriteFoods, foodDbById],
  );

  // ── Мгновенная обратная связь: продукт попал в очередь ───────────────────
  const [lastQueued, setLastQueued] = useState('');
  const lastQueuedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (lastQueuedTimer.current) clearTimeout(lastQueuedTimer.current);
    },
    [],
  );
  /** Что именно добавили — чтобы «Отменить» снимало нужную позицию. */
  const lastQueuedRef = useRef<{ name: string; idx: number } | null>(null);
  const queueFood = (food: any, qty = 100) => {
    // FIX button-audit: fast_food в FOOD_DB — КБЖУ порции, а очередь считает
    // строку как «на 100 г». Кладём пересчёт на 100 г, чтобы 220 г Big Mac
    // стоили 540 ккал, а не 1188.
    const per100 = per100Food(food);
    lastQueuedRef.current = { name: String(per100?.name || ''), idx: parsedItems.length };
    onAddFoodFromDB(per100, qty);
    setLastQueued(String(per100?.name || ''));
    if (lastQueuedTimer.current) clearTimeout(lastQueuedTimer.current);
    lastQueuedTimer.current = setTimeout(() => setLastQueued(''), 3500);
  };

  /** FIX button-audit: «⚡ в дневник» тоже должен считать FOOD_DB на 100 г. */
  // FIX (аудит NUT-21): не 100 г вслепую, а реальная порция из servingSize
  // («4 г» у псиллиума, «1 шт (220 г)» у бургера). Нет порции — 100 г.
  // FIX (ревью): единый разбор порции (`servingQtyGrams`) учитывает и
  // `defaultPortion` (отруби 10 г), и мл; локальная копия регэкспа это теряла.
  const defaultPortionG = (food: any): number => servingQtyGrams(food) ?? 100;
  const directAddNow = (food: any) => {
    const grams = defaultPortionG(food);
    rememberPortion(food, grams, mealType || undefined);
    onDirectAdd?.(per100Food(food), grams);
  };

  // ── «Сколько грамм?» ─────────────────────────────────────────────────────
  // Из поиска продукт больше не падает в очередь молча на 100 г: сначала
  // спрашиваем порцию, показываем пересчитанное КБЖУ и только потом добавляем.
  const [portionFood, setPortionFood] = useState<any | null>(null);
  const openPortion = (food: any) => setPortionFood(food);

  // ── «Добавить в базу» ────────────────────────────────────────────────────
  const [baseOpen, setBaseOpen] = useState(false);
  const [baseInitial, setBaseInitial] = useState<BaseFoodInitial | null>(null);
  const openBase = (food?: any) => {
    if (food) {
      setBaseInitial({
        name: String(food.name || ''),
        brand: food.brand ? String(food.brand) : undefined,
        barcode: food.barcode ? String(food.barcode) : undefined,
        kcal: Number(food.kcal) || 0,
        protein: Number(food.protein) || 0,
        fat: Number(food.fat) || 0,
        carbs: Number(food.carbs) || 0,
        fiber: Number(food.fiber) || 0,
        servingSize: food.servingSize ? String(food.servingSize) : '100 г',
        category: food.category,
        description: food.description ? String(food.description) : undefined,
      });
    } else {
      setBaseInitial(null);
    }
    setBaseOpen(true);
  };
  /** «＋» нажали случайно — один тап возвращает как было. */
  const undoLastQueued = () => {
    const rec = lastQueuedRef.current;
    if (rec) {
      let idx = rec.idx;
      const at = parsedItems[idx];
      if (!at || String(at.name) !== rec.name) {
        const same = parsedItems
          .map((it, i) => ({ name: String(it?.name || ''), i }))
          .filter((x) => x.name === rec.name)
          .map((x) => x.i);
        idx = same.length ? same[same.length - 1] : -1;
      }
      if (idx >= 0) onRemoveParsedItem(idx);
    }
    lastQueuedRef.current = null;
    setLastQueued('');
    if (lastQueuedTimer.current) clearTimeout(lastQueuedTimer.current);
  };

  // ── ⭐ в результатах поиска ──────────────────────────────────────────────
  // Подсказка «добавляйте ⭐ из поиска» раньше была неправдой: звезды в этом
  // листе не было. Теперь любимый продукт (в т.ч. из сети) попадает в
  // «Избранное» и «Частое» одним тапом.
  const [favIds, setFavIds] = useState<string[]>(() => readFavIds());
  const toggleFav = (food: any) => {
    const id = String(food?.id || food?.name || '');
    if (!id) return;
    const source = String(food?._foodSource || food?.source || '').trim();
    toggleFavorite({
      id,
      name: String(food.name || 'Продукт'),
      kcal: food.kcal,
      protein: food.protein,
      fat: food.fat,
      carbs: food.carbs,
      category: food.category,
      // Клетчатка/микросы — в снимок: из ⭐ продукт должен считаться так же,
      // как из поиска.
      fiber: food.fiber,
      micros: food.micros,
      ...(source ? { source: source.slice(0, 24) } : {}),
      // FIX (аудит NUT-38): порция упаковки едет в снимок — иначе виджет
      // добавлял порошок порцией 100 г вместо 30 г.
      servingSize: food.servingSize,
      defaultPortion: food.defaultPortion,
    });
    setFavIds(readFavIds());
    try {
      onFavoritesChanged?.();
    } catch {
      /* ignore */
    }
  };
  const favButton = (food: any) => {
    const on = favIds.includes(String(food?.id || food?.name || ''));
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          toggleFav(food);
        }}
        aria-label={on ? 'Убрать из избранного' : 'В избранное'}
        aria-pressed={on}
        title={on ? 'Убрать из избранного' : 'В избранное'}
        className="nd-fav-toggle"
        data-fav={on ? 'true' : undefined}
        style={{
          width: 36,
          height: 44,
          flexShrink: 0,
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          fontSize: 15,
          lineHeight: 1,
          padding: 0,
          color: on ? '#fbbf24' : 'rgba(255,255,255,0.32)',
        }}
      >
        {on ? '★' : '☆'}
      </button>
    );
  };
  // Кол-во в очереди — число граммов, но старый набор мог сохранить «250 г».
  const queueQty = (qty: any): number => {
    if (typeof qty === 'number' && Number.isFinite(qty)) return qty;
    const match = String(qty ?? '').match(/(\d+(?:[.,]\d+)?)/);
    return match ? Number(match[1].replace(',', '.')) || 100 : 100;
  };
  const queueKcal = parsedItems.reduce((sum, it) => sum + Math.round(((it.kcal || 0) * queueQty(it.qty)) / 100), 0);
  const queueMacros = parsedItems.reduce(
    (acc, it) => {
      const f = queueQty(it.qty) / 100;
      return {
        p: acc.p + (Number(it.p) || 0) * f,
        f: acc.f + (Number(it.f) || 0) * f,
        c: acc.c + (Number(it.c) || 0) * f,
      };
    },
    { p: 0, f: 0, c: 0 },
  );
  const remainingAfter = targets
    ? {
        kcal: Math.round(targets.kcal - (dayTotals?.kcal || 0) - queueKcal),
        p: Math.round((targets.protein || 0) - (dayTotals?.p || 0) - queueMacros.p),
        f: Math.round((targets.fats || 0) - (dayTotals?.f || 0) - queueMacros.f),
        c: Math.round((targets.carbs || 0) - (dayTotals?.c || 0) - queueMacros.c),
      }
    : null;
  /**
   * «💾 Набор»: confirmSavePreset ждёт diary-позиции с КБЖУ на всю порцию
   * (как MealCard) и делит их на qty/100, а очередь хранит КБЖУ на 100 г +
   * qty в граммах. Пересчитываем снимок в КБЖУ порции без округления
   * (confirmSavePreset округлит сам), иначе набор сохранится с КБЖУ/qty
   * (121 ккал/100 г × 200 г → 61 ккал/100 г вместо 121).
   */
  const queueAsPresetItems = () =>
    parsedItems.map((it) => {
      const qty = queueQty(it.qty);
      const factor = qty / 100;
      return {
        ...it,
        qty,
        kcal: (Number(it.kcal) || 0) * factor,
        p: (Number(it.p) || 0) * factor,
        f: (Number(it.f) || 0) * factor,
        c: (Number(it.c) || 0) * factor,
      };
    });

  // ── «Обычные приёмы» / «Как вчера» и импорт карточки Ozon/WB/сети ─────────
  const [cardImportOpen, setCardImportOpen] = useState(false);
  const [shardFoods, setShardFoods] = useState<FoodShardItem[]>([]);
  useEffect(() => {
    // Ленивый офлайн-шард популярных SKU РФ (public/food/ru-top.json): грузим
    // после открытия «Добавить»; при отсутствии сети/файла просто пусто.
    let alive = true;
    if (typeof fetch !== 'function') return;
    void loadFoodOfflineShard()
      .then((items) => {
        if (alive && items.length > 0) setShardFoods(items);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const [cardText, setCardText] = useState('');
  const [cardDraft, setCardDraft] = useState<FoodCardParseResult | null>(null);
  const [cardError, setCardError] = useState('');
  /** Edge food-card-import в полёте: «Разобрать» не шлёт дубль и показывает прогресс. */
  const [cardParsing, setCardParsing] = useState(false);
  const usualTemplates = useMemo(() => {
    try {
      const diary = readDiaryV2() as any;
      const today = localIsoDate();
      return {
        usual: buildUsualMeals(diary, today),
        repeat: buildRepeatYesterday(diary, today),
      };
    } catch {
      return { usual: [] as UsualMealTemplate[], repeat: [] as RepeatMealTemplate[] };
    }
  }, []);
  const quickMealTemplates = useMemo(() => {
    const items: Array<{ key: string; meal: string; label: string; kcal: number; items: any[] }> = [];
    for (const tpl of usualTemplates.usual) {
      items.push({
        key: `usual:${tpl.meal}`,
        meal: tpl.meal,
        label: tpl.label,
        kcal: tpl.total.kcal,
        items: tpl.items,
      });
    }
    for (const tpl of usualTemplates.repeat) {
      items.push({
        key: `repeat:${tpl.meal}`,
        meal: tpl.meal,
        label: tpl.label,
        kcal: tpl.total.kcal,
        items: tpl.items,
      });
    }
    if (!mealType) return items.slice(0, 6);
    return [...items.filter((x) => x.meal === mealType), ...items.filter((x) => x.meal !== mealType)].slice(0, 6);
  }, [usualTemplates, mealType]);
  /** Поколение разбора: правка текста/закрытие отменяет опоздавший ответ edge. */
  const cardParseSeqRef = useRef(0);
  const cardTextRef = useRef(cardText);
  useEffect(() => {
    cardTextRef.current = cardText;
  }, [cardText]);
  const invalidateCardParse = () => {
    cardParseSeqRef.current += 1;
    setCardParsing(false);
  };
  const applyCardDraft = (draft: FoodCardParseResult) => {
    setCardDraft(draft);
    setCardError(draft.ok ? '' : draft.warnings.join('; ') || 'Не удалось разобрать КБЖУ');
  };
  const parseCard = () => {
    const text = cardText;
    // Без настроенного edge (и для пустого текста) разбор локальный и
    // синхронный: офлайн-сценарии не ждут сеть.
    if (!isFoodCatalogRemoteConfigured() || !text.trim()) {
      invalidateCardParse();
      applyCardDraft(parseFoodCardText(text));
      return;
    }
    if (cardParsing) return;
    const seq = ++cardParseSeqRef.current;
    setCardParsing(true);
    void (async () => {
      let draft: FoodCardParseResult | null = null;
      try {
        const remote = await importFoodCardRemote(text, 'card_text');
        if (seq !== cardParseSeqRef.current || cardTextRef.current !== text) return;
        draft = remoteCardToDraft(remote);
      } catch {
        // Сеть/edge недоступны — ниже честный локальный разбор.
      }
      if (seq !== cardParseSeqRef.current || cardTextRef.current !== text) return;
      applyCardDraft(draft || parseFoodCardText(text));
    })().finally(() => {
      if (seq === cardParseSeqRef.current) setCardParsing(false);
    });
  };
  // Share-target Android («Поделиться в Health Engine»): текст карточки товара
  // открывает импорт с готовым разбором, скриншот уходит в OCR-пайплайн. Забор
  // одноразовый (нативная сторона очищает префы), поэтому обрабатываем и на
  // монтировании, и по событию — для уже открытого экрана «Добавить».
  const shareBusyRef = useRef(false);
  const shareToastRef = useRef(onToast);
  const shareOcrRef = useRef(onOcrFile);
  useEffect(() => {
    shareToastRef.current = onToast;
    shareOcrRef.current = onOcrFile;
  }, [onToast, onOcrFile]);
  useEffect(() => {
    const applyShare = async () => {
      if (shareBusyRef.current) return;
      shareBusyRef.current = true;
      try {
        const share = await consumeFoodCardShare();
        if (!share) return;
        const text = String(share.text || '').trim();
        if (text) {
          const rawText = share.text;
          const draft = parseFoodCardText(rawText);
          // Share-текст заменяет поле целиком — отменяем опоздавший edge-разбор старого текста.
          invalidateCardParse();
          cardTextRef.current = rawText;
          setCardText(rawText);
          applyCardDraft(draft);
          setCardImportOpen(true);
          shareToastRef.current?.('🏪 Текст карточки загружен — проверьте КБЖУ');
          return;
        }
        if (share.imageBase64) {
          const rawMime = String(share.mime || '').trim();
          const mime = /^image\/[a-z0-9.+-]+$/i.test(rawMime) ? rawMime : 'image/jpeg';
          const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
          const file = dataUrlToFile(`data:${mime};base64,${share.imageBase64}`, `food-card.${ext}`);
          if (file) {
            shareToastRef.current?.('Скриншот карточки распознаётся…');
            shareOcrRef.current(file);
          }
        }
      } catch {
        /* share — необязательный слой */
      } finally {
        shareBusyRef.current = false;
      }
    };
    const clearPending = () => {
      try {
        sessionStorage.removeItem(CARD_SHARE_PENDING_KEY);
      } catch {
        /* приватный режим */
      }
    };
    const hasPending = () => {
      try {
        return sessionStorage.getItem(CARD_SHARE_PENDING_KEY) === '1';
      } catch {
        return false;
      }
    };
    // Обычный монтаж «Добавить» не должен открывать старый share-модал:
    // забираем карточку только если App пришёл с целью nutrition_card_import.
    if (hasPending()) {
      clearPending();
      void applyShare();
    }
    const onShare = () => {
      clearPending();
      void applyShare();
    };
    window.addEventListener('he-food-card-share', onShare);
    return () => window.removeEventListener('he-food-card-share', onShare);
  }, []);
  const addCardDraft = () => {
    if (!cardDraft || !cardDraft.ok) return;
    const food = {
      id: `card:${Date.now()}`,
      name: cardDraft.name,
      brand: cardDraft.brand,
      category: 'other',
      kcal: cardDraft.per100.kcal,
      protein: cardDraft.per100.protein,
      fat: cardDraft.per100.fat,
      carbs: cardDraft.per100.carbs,
      fiber: cardDraft.fiber || 0,
      servingSize: cardDraft.servingG ? `${cardDraft.servingG} г` : '100 г',
      source: 'card_text',
    };
    queueFood(food, cardDraft.servingG || 100);
    onToast?.(`🏪 ${cardDraft.name} → очередь`);
    invalidateCardParse();
    cardTextRef.current = '';
    setCardImportOpen(false);
    setCardText('');
    setCardDraft(null);
    setCardError('');
  };

  /**
   * Ранжирование локальной выдачи живёт в food-search.engine (точное имя →
   * префикс → все слова → синонимы → опечатки), здесь только секции, лимиты
   * и дедуп: «Творог 5%» не должен тонуть под «Сырниками творожными».
   */
  const foodSearchResults = useMemo(() => {
    if (query.length < 2) return [];
    // Источник передаём в строку (`_foodSource`) — по нему рисуем бейдж
    // provenance и дедуплицируем пересечения с сетевым/офлайн-слоем.
    const take = (list: any[], cap: number, source: string) =>
      searchLocalFoods(list as any[], query, cap).map((x) => {
        const item = x.item as any;
        const resolved = source === 'shard' ? String(item.source || 'off') : source;
        return { ...item, _foodSource: resolved };
      });
    const custom = take(customFoods.map(customFoodToFoodItem) as any[], 8, 'custom');
    // Бытовая гастрономия (ветчина/сосиски/окорок) живёт вне FOOD_DB: см. src/data/ru-deli-foods.ts.
    const deli = take(RU_DELI_FOODS as any[], 8, 'ru_deli');
    // Сухая клетчатка (псиллиум, отруби) — src/data/fiber-foods.ts, тоже вне FOOD_DB:
    // новые позиции в FOOD_DB сдвигают пулы автоплана (см. шапку файла каталога).
    const fiber = take(FIBER_FOODS as any[], 8, 'ru_fiber');
    // Кафе, кофейни и сети QSR РФ (Вкусно — и точка, Додо, Rostic's, Теремок, Кофейни, Суши)
    const cafes = take(RU_CAFE_FOODS as any[], 8, 'ru_cafe');
    const internal = take(FOOD_DB as any[], 24, 'db');
    const shard = shardFoods.length ? take(shardFoods as any[], 16, 'shard') : [];
    const usda = take(usdaFoods as any[], 24, 'usda');
    const seen = new Set<string>();
    const out: any[] = [];
    for (const f of [...custom, ...deli, ...fiber, ...shard, ...internal, ...cafes, ...usda]) {
      const key = String(f.id || f.name || '').toLowerCase();
      if (key && seen.has(key)) continue;
      seen.add(key);
      out.push(f);
    }
    // FIX button-audit: строки FOOD_DB нормализуем к «на 100 г» сразу, чтобы
    // подпись «КБЖУ на 100 г», превью порции и очередь считались одинаково.
    return out.slice(0, 40).map((f) => per100Food(f));
  }, [query, usdaFoods, customFoods, shardFoods]);

  const [history, setHistory] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('he_search_history') || '[]');
      return Array.isArray(v) ? v.filter((x: any) => typeof x === 'string').slice(0, 5) : [];
    } catch {
      return [];
    }
  });
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [recipeQuery, setRecipeQuery] = useState('');
  const [customMealOpen, setCustomMealOpen] = useState(false);
  /**
   * Карточка сырого текста: раскрыта, когда распознавать больше нечего
   * (позиций нет) — там же кнопки «Разобрать» и «Добавить».
   * null = пользователь ещё не трогал, берём значение по умолчанию.
   */
  const [rawTextOpen, setRawTextOpen] = useState<boolean | null>(null);
  const [quickTab, setQuickTab] = useState<'fav' | 'recent' | 'last' | 'presets'>('fav');
  const lastAddedSortDiary = () => {
    const diary = readDiaryV2();
    const dates = Object.keys(diary || {}).sort();
    const all: any[] = [];
    for (const date of dates) {
      const meals = (diary as any)[date]?.meals;
      if (!meals || typeof meals !== 'object') continue;
      Object.values(meals).forEach((items: any) => {
        if (Array.isArray(items)) items.forEach((it) => all.push(it));
      });
    }
    const seen = new Map<string, any>();
    for (let i = all.length - 1; i >= 0 && seen.size < 8; i--) {
      const it = all[i];
      const key = (it.foodId || it.name || '').toLowerCase();
      if (key && !seen.has(key)) seen.set(key, it);
    }
    return [...seen.values()];
  };
  const [lastAdded, setLastAdded] = useState<any[]>(() => {
    try {
      return lastAddedSortDiary();
    } catch {
      return [];
    }
  });
  const [internetResults, setInternetResults] = useState<any[]>([]);
  const [isSearchingNet, setIsSearchingNet] = useState(false);
  const [retailResults, setRetailResults] = useState<RetailProduct[]>([]);
  const [isSearchingRetail, setIsSearchingRetail] = useState(false);
  /** null — ещё не спрашивали; false — бэкенд/сети не отвечают. */
  const [retailAvailable, setRetailAvailable] = useState<boolean | null>(null);
  const [activeRetailStore, setActiveRetailStore] = useState<RuRetailStoreId | 'all'>('all');
  const [browseStore, setBrowseStore] = useState<RuRetailStoreId | null>(null);
  const [browseCat, setBrowseCat] = useState<'all' | 'dairy' | 'protein' | 'grain' | 'supplement' | 'fast_food'>('all');
  const [sharedCatalogResults, setSharedCatalogResults] = useState<any[]>([]);

  useEffect(() => {
    const q = query;
    if (!q || q.length < 3 || isBarcodeQuery(q)) {
      setSharedCatalogResults([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        // Сначала каталог 2.0 (food-search по каноническим продуктам/claim'ам);
        // если edge недоступен — legacy-таблица сканов.
        const remote = await searchFoodCatalogRemote(q, 10);
        let res: any[] = remote.ok ? remote.items : [];
        if (!remote.ok) {
          try {
            res = await searchSharedCatalogByName(q, 10);
          } catch {
            res = [];
          }
        }
        if (cancelled) return;
        const mapped = res
          .map((raw: any) => {
            const item = productToFoodItem(raw) as any;
            if (!item || !(item.kcal > 0)) return null;
            const source = String(raw?.source ?? '').trim() || 'community';
            // productToFoodItem теряет brand/verified — сохраняем для строки
            // (бренд) и для trust в едином рейтинге (этикетка/проверено).
            const enriched = {
              ...item,
              ...(raw?.brand && !item.brand ? { brand: String(raw.brand) } : {}),
              ...(raw?.verified === true ? { verified: true } : {}),
            };
            return withFoodSource(enriched, source);
          })
          .filter((f: any) => f && f.kcal > 0);
        setSharedCatalogResults(mapped);
      } catch {
        if (!cancelled) setSharedCatalogResults([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [query]);

  useEffect(() => {
    if (query && !isBarcodeQuery(query) && foodSearchResults.length > 0) {
      setHistory((prev) => {
        if (prev[0] === query) return prev;
        const next = [query, ...prev.filter((x) => x !== query)].slice(0, 5);
        try {
          localStorage.setItem('he_search_history', JSON.stringify(next));
        } catch {}
        return next;
      });
    }
  }, [query, foodSearchResults.length]);

  useEffect(() => {
    if (!showQuickAdd) return;
    try {
      const diary = readDiaryV2();
      const all: any[] = [];
      Object.values(diary as any).forEach((day: any) => {
        Object.values(day.meals || {}).forEach((items: any) => (items as any[]).forEach((it) => all.push(it)));
      });
      const seen = new Map<string, any>();
      for (let i = all.length - 1; i >= 0 && seen.size < 8; i--) {
        const it = all[i];
        const key = (it.foodId || it.name || '').toLowerCase();
        if (key && !seen.has(key)) seen.set(key, it);
      }
      setLastAdded([...seen.values()]);
    } catch {}
  }, [showQuickAdd, parsedItems.length]);

  useEffect(() => {
    const q = query;
    if (!q || q.length < 3 || isBarcodeQuery(q)) {
      setInternetResults([]);
      // Прошлый запуск отменён cleanup'ом и его .finally не сбросит флаг —
      // иначе «ищем ещё…»/лоадер зависают после очистки/штрихкода/короткого запроса.
      setIsSearchingNet(false);
      return;
    }
    let cancelled = false;
    setIsSearchingNet(true);
    searchOFF(q, 16)
      .then((res) => {
        if (cancelled) return;
        const mapped = res
          .map((p) => {
            const item = productToFoodItem(p) as any;
            // productToFoodItem кладёт бренд только в description — для строки
            // и дедупа name+brand сохраняем поле brand.
            const enriched = p?.brand && item && !item.brand ? { ...item, brand: String(p.brand) } : item;
            return withFoodSource(enriched as any, 'off');
          })
          .filter((f: any) => f && f.kcal > 0)
          .slice(0, 16);
        setInternetResults(mapped);
      })
      .catch(() => {
        if (!cancelled) setInternetResults([]);
      })
      .finally(() => {
        if (!cancelled) setIsSearchingNet(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  // ── Штрихкод, вставленный в поиск («4600…») — ищем сразу по нему ─────────
  // Цепочка та же, что у сканера (barcode-lookup.engine): свои продукты → OFF
  // → общая база → сети. Найденный без КБЖУ товар — не «не найден».
  const barcodeQuery = isBarcodeQuery(query) ? query : '';
  /** Искать есть смысл только на реальных длинах GTIN: набор 13 цифр с паузами
   * >250 мс отдаёт дебаунсу 8,9,10,…,14 — на каждой длине уходила своя цепочка
   * OFF (до 6 параллельных по 4–8 запросов), из-за чего OFF отвечал 429/503. */
  const barcodeLengthOk = BARCODE_LENGTHS.has(barcodeQuery.length);
  const [barcodeFound, setBarcodeFound] = useState<{ product: any; incomplete: boolean; barcode: string } | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  /** Последний искомый код и его результат: повторный тот же код не гоняет сеть. */
  const lastBarcodeLookupRef = useRef<{
    code: string;
    found: { product: any; incomplete: boolean; barcode: string } | null;
  } | null>(null);
  useEffect(() => {
    if (!barcodeQuery) {
      setBarcodeFound(null);
      setBarcodeLoading(false);
      return;
    }
    if (!BARCODE_LENGTHS.has(barcodeQuery.length)) {
      setBarcodeFound(null);
      setBarcodeLoading(false);
      return;
    }
    const remembered = lastBarcodeLookupRef.current;
    if (remembered && remembered.code === barcodeQuery) {
      setBarcodeFound(remembered.found);
      setBarcodeLoading(false);
      return;
    }
    let cancelled = false;
    setBarcodeLoading(true);
    lookupBarcode(barcodeQuery)
      .then((res) => {
        if (cancelled) return;
        const hitSource =
          res.hit?.source === 'custom'
            ? 'custom'
            : res.hit?.source === 'off'
              ? 'off'
              : res.hit?.source === 'shared'
                ? 'community'
                : 'ru_retail';
        const found = res.hit
          ? {
              // FIX button-audit: сканер тоже отдаёт строку в пересчёте на 100 г.
              product: withFoodSource(per100Food(productToFoodItem(res.hit.product)), hitSource),
              incomplete: res.hit.incomplete,
              barcode: res.barcode || barcodeQuery,
            }
          : null;
        lastBarcodeLookupRef.current = { code: barcodeQuery, found };
        setBarcodeFound(found);
      })
      .catch(() => {
        if (!cancelled) setBarcodeFound(null);
      })
      .finally(() => {
        if (!cancelled) setBarcodeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [barcodeQuery]);

  useEffect(() => {
    const q = query;
    if (!q || q.length < 2 || isBarcodeQuery(q)) {
      setRetailResults([]);
      // Симметрично OFF-эффекту: отменённый запрос не снимет флаг сам.
      setIsSearchingRetail(false);
      return;
    }
    let cancelled = false;
    setIsSearchingRetail(true);
    // 24 = 3 сети × 8 позиций: раньше забирали 9 суммарно, поэтому
    // «супермаркеты» выглядели почти пустыми.
    searchRetailProducts(q, RETAIL_RESULT_LIMIT)
      .then((res) => {
        if (cancelled) return;
        setRetailAvailable(res.available);
        setRetailResults(res.available ? res.items.slice(0, RETAIL_RESULT_LIMIT) : []);
      })
      .catch(() => {
        if (!cancelled) {
          setRetailAvailable(false);
          setRetailResults([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsSearchingRetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  // После распознавания очередь продуктов должна быть видна сразу.
  // При активном поиске НЕ скроллим: иначе выдача «улетает» из-под пальца.
  const queueRef = useRef<HTMLDivElement>(null);
  const ocrPanelRef = useRef<HTMLDivElement>(null);
  const prevParsedCount = useRef(parsedItems.length);
  useEffect(() => {
    const prev = prevParsedCount.current;
    prevParsedCount.current = parsedItems.length;
    if (prev === 0 && parsedItems.length > 0 && !hasQuery) {
      const el = queueRef.current;
      if (el && typeof el.scrollIntoView === 'function') {
        try {
          el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        } catch {
          /* WebView без options */
        }
      }
    }
  }, [parsedItems.length, hasQuery]);

  // Открыли «Текст» — сразу показываем панель вставки.
  useEffect(() => {
    if (!showOCR) return;
    const el = ocrPanelRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } catch {
        /* WebView без options */
      }
    }
  }, [showOCR]);

  const [editingIdx, setEditingIdx] = useState<number>(-1);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState(100);
  const [editKcal, setEditKcal] = useState(0);
  const [editP, setEditP] = useState(0);
  const [editF, setEditF] = useState(0);
  const [editC, setEditC] = useState(0);

  const startEdit = (idx: number, item: any) => {
    setEditingIdx(idx);
    setEditName(item.name || '');
    // qty в старых записях — строка «250 г», в новых — число граммов.
    const rawQty =
      typeof item.qty === 'number'
        ? item.qty
        : Number(
            String(item.qty ?? '')
              .match(/(\d+(?:[.,]\d+)?)/)?.[1]
              ?.replace(',', '.'),
          );
    setEditQty(Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 100);
    setEditKcal(Math.round(item.kcal || 0));
    setEditP(Math.round((item.p || 0) * 10) / 10);
    setEditF(Math.round((item.f || 0) * 10) / 10);
    setEditC(Math.round((item.c || 0) * 10) / 10);
  };

  const saveEdit = () => {
    if (editingIdx < 0 || !onEditParsedItem) return;
    const orig = parsedItems[editingIdx];
    const nextQty = clampItemGrams(editQty);
    const oldQty = queueQty(orig?.qty);
    const ratio = oldQty > 0 ? nextQty / oldQty : 1;
    let nextMicros: Record<string, number> | undefined = orig?.micros ? { ...orig.micros } : undefined;
    if (nextMicros && ratio !== 1) {
      const scaled: Record<string, number> = {};
      for (const [k, v] of Object.entries(nextMicros)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          scaled[k] = Math.round(v * ratio * 100) / 100;
        }
      }
      nextMicros = scaled;
    }
    onEditParsedItem(editingIdx, {
      name: editName || 'Блюдо',
      qty: nextQty,
      kcal: Math.max(0, editKcal),
      p: Math.max(0, editP),
      f: Math.max(0, editF),
      c: Math.max(0, editC),
      ...(nextMicros ? { micros: nextMicros } : {}),
    });
    setEditingIdx(-1);
  };

  const localRetailMatchesRaw = useMemo(() => {
    if (query.length < 2 || isBarcodeQuery(query)) return [];
    return searchRuRetailFoods(query, activeRetailStore, 24);
  }, [query, activeRetailStore]);
  // Единый дедуп: если тот же продукт уже пришёл из офлайн-шарда/базы (например,
  // RU_RETAIL в shard или FOOD_DB), не показываем его второй раз в секции сетей.
  const localRetailMatches = useMemo(() => {
    if (localRetailMatchesRaw.length === 0) return [];
    const taken = new Set(
      foodSearchResults.map((f: any) =>
        String(f.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .trim(),
      ),
    );
    return localRetailMatchesRaw.filter(
      (item) =>
        !taken.has(
          String(item.name || '')
            .toLowerCase()
            .replace(/ё/g, 'е')
            .trim(),
        ),
    );
  }, [localRetailMatchesRaw, foodSearchResults]);

  const filteredEdgeRetail = useMemo(() => {
    if (activeRetailStore === 'all') return retailResults;
    return retailResults.filter((p) => (p.source as string) === activeRetailStore);
  }, [retailResults, activeRetailStore]);

  const sharedRetailUnique = useMemo(() => {
    if (activeRetailStore !== 'all' || sharedCatalogResults.length === 0) return [];
    const seenNames = new Set(
      localRetailMatches.map((x) =>
        String(x.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .trim(),
      ),
    );
    for (const r of retailResults) {
      seenNames.add(
        String(r.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .trim(),
      );
    }
    return sharedCatalogResults.filter((it) => {
      const k = String(it?.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .trim();
      return k && !seenNames.has(k);
    });
  }, [activeRetailStore, sharedCatalogResults, localRetailMatches, retailResults]);

  const browsedStoreItems = useMemo(() => {
    if (!browseStore) return [];
    return searchRuRetailFoods('', browseStore, 30, browseCat);
  }, [browseStore, browseCat]);

  // Дубли между источниками: «Творог 5%» есть и в базе, и в интернете — не
  // показываем одну и ту же позицию дважды (в интернете прячем совпадения по имени).
  const internetUnique = useMemo(() => {
    const taken = new Set<string>();
    for (const f of foodSearchResults)
      taken.add(
        String(f.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .trim(),
      );
    for (const p of retailResults)
      taken.add(
        String(p.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .trim(),
      );
    for (const r of localRetailMatches)
      taken.add(
        String(r.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .trim(),
      );
    for (const s of sharedRetailUnique)
      taken.add(
        String(s.name || '')
          .toLowerCase()
          .replace(/ё/g, 'е')
          .trim(),
      );
    return internetResults.filter((f) => {
      const key = String(f.name || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .trim();
      return key ? !taken.has(key) : true;
    });
  }, [foodSearchResults, retailResults, localRetailMatches, sharedRetailUnique, internetResults]);

  /**
   * F2: единая федеративная выдача вместо стены секций. Локальные каталоги,
   * офлайн/edge-ритейл, общая база и OFF/интернет сливаются в один рейтинг:
   * дедуп по штрихкоду или name+brand, слияние источников, trust и порядок.
   */
  const mergedFoodResults = useMemo(() => {
    if (query.length < 2 || isBarcodeQuery(query)) return [];
    const prep = (items: any[], source?: string) =>
      (items || []).map((it) => toMergeFood(it, source)).filter((it): it is MergeableFood => it != null);
    // Локальный retail → FoodItem тем же ruRetailToFoodItem: brand/stores/
    // packWeight/description (метка магазина) не теряются.
    const localRetailFoods = localRetailMatchesRaw.map((item) =>
      withFoodSource(ruRetailToFoodItem(item) as any, 'ru_retail'),
    );
    const edgeRetailFoods = filteredEdgeRetail.map((p) => {
      const mapped = retailToFoodItem(p) as any;
      return withFoodSource(
        {
          ...mapped,
          ...(p.brand ? { brand: p.brand } : {}),
          ...(p.weight ? { packWeight: p.weight } : {}),
          stores: [p.source],
        },
        'ru_retail',
      );
    });
    return mergeFoodResults<MergeableFood>(
      query,
      [
        // foodSearchResults уже несёт _foodSource на каждой строке (db/custom/…/usda/shard→off|…).
        { items: prep(foodSearchResults) },
        { source: 'ru_retail', items: prep(localRetailFoods, 'ru_retail') },
        { source: 'ru_retail', items: prep(edgeRetailFoods, 'ru_retail') },
        { source: 'community', items: prep(sharedCatalogResults) },
        { source: 'off', items: prep(internetResults, 'off') },
      ],
      30,
    );
  }, [query, foodSearchResults, localRetailMatchesRaw, filteredEdgeRetail, sharedCatalogResults, internetResults]);

  /** Обычный поиск (все сети, без витрины магазина): одна объединённая выдача. */
  const isUnifiedSearch = query.length >= 2 && !barcodeQuery && activeRetailStore === 'all' && !browseStore;

  const totalRetailShown = filteredEdgeRetail.length + localRetailMatches.length + sharedRetailUnique.length;
  const legacyTotalFound =
    foodSearchResults.length +
    retailResults.length +
    localRetailMatches.length +
    sharedRetailUnique.length +
    internetUnique.length;
  const totalFound = isUnifiedSearch ? mergedFoodResults.length : legacyTotalFound;
  const showEmpty =
    hasQuery && query.length >= 2 && !barcodeQuery && totalFound === 0 && !isSearchingNet && !isSearchingRetail;

  // ── Общие стили строк результата ─────────────────────────────────────────
  const rowStyle: React.CSSProperties = {
    padding: '12px 12px',
    borderRadius: 12,
    color: '#fff',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    minHeight: 64,
    background: 'rgba(255,255,255,0.02)',
    border: '1px solid rgba(255,255,255,0.04)',
  };
  const nameStyle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 700,
    lineHeight: 1.3,
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
  };
  const metaStyle: React.CSSProperties = {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '2px 8px',
    fontSize: 9,
    color: 'rgba(255,255,255,0.65)',
    marginTop: 3,
    fontVariantNumeric: 'tabular-nums',
  };
  const addBtnStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: 12,
    border: '1px solid rgba(255,255,255,0.12)',
    background: 'rgba(255,255,255,0.07)',
    color: '#fff',
    fontSize: 18,
    cursor: 'pointer',
    minHeight: 48,
    minWidth: 52,
    flexShrink: 0,
  };
  const nowBtnStyle: React.CSSProperties = {
    padding: '8px 10px',
    borderRadius: 12,
    border: 'none',
    background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
    color: '#000',
    fontSize: 12,
    fontWeight: 800,
    cursor: 'pointer',
    minHeight: 48,
    flexShrink: 0,
  };
  const sectionHead = (color: string): React.CSSProperties => ({
    fontSize: 11,
    fontWeight: 800,
    color,
    marginBottom: 6,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  });

  const macros = (kcal: number, p: number, f: number, c: number) => (
    <div style={metaStyle}>
      <span style={{ color: '#00e68a', fontWeight: 800 }}>{Math.round(kcal)} ккал</span>
      <span style={{ color: '#60a5fa' }}>Б {fmt(p)}</span>
      <span style={{ color: '#fbbf24' }}>Ж {fmt(f)}</span>
      <span style={{ color: '#fb923c' }}>У {fmt(c)}</span>
    </div>
  );
  const SOURCE_BADGE_LABEL: Record<string, string> = {
    custom: '👤 свои',
    ru_retail: '🏪 сети РФ',
    ru_cafe: '🍔 кафе РФ',
    ru_deli: '🥓 дели',
    ru_fiber: '🌿 клетчатка',
    off: '🌍 OFF · ODbL',
    usda: '🌍 USDA',
    db: '📚 база',
    community: '👤 сообщество',
    label: '🏷 этикетка',
    open: '🌍 открытые данные',
    manufacturer: '🏭 производитель',
    partner: '🤝 партнёр',
    card_text: '🏪 карточка',
    ozon_card: '🟦 Ozon',
    wb_card: '🟣 WB',
    legacy: '🗂 архив',
    manual: '✍ вручную',
    ai_estimate: '🤖 AI-оценка',
    template: '⚡ шаблон',
    preset: '📦 набор',
    recipe: '📦 рецепт',
    unknown: '❔ источник не указан',
  };
  const sourceBadge = (source?: string) => {
    if (!source) return null;
    const label = SOURCE_BADGE_LABEL[source] || `📦 ${source}`;
    return (
      <span
        className="nd-source-badge"
        data-source={source}
        style={{
          display: 'inline-block',
          marginTop: 2,
          fontSize: 8.5,
          fontWeight: 700,
          padding: '1px 6px',
          borderRadius: 999,
          background: 'rgba(255,255,255,0.06)',
          border: '1px solid rgba(255,255,255,0.08)',
          color: 'rgba(255,255,255,0.62)',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
    );
  };

  /** Фильтр по сетям и маркетплейсам РФ: общий для единой выдачи и старой секции. */
  const renderRetailStoreFilter = () => (
    <div
      role="radiogroup"
      aria-label="Фильтр по сетям и маркетплейсам РФ"
      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}
    >
      <button
        type="button"
        role="radio"
        aria-checked={activeRetailStore === 'all'}
        onClick={() => setActiveRetailStore('all')}
        style={{
          padding: '6px 10px',
          minHeight: 44,
          borderRadius: 10,
          border: activeRetailStore === 'all' ? '1px solid rgba(0,230,138,0.45)' : '1px solid rgba(255,255,255,0.08)',
          background: activeRetailStore === 'all' ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.03)',
          color: activeRetailStore === 'all' ? '#00e68a' : 'rgba(255,255,255,0.75)',
          fontSize: 11,
          fontWeight: activeRetailStore === 'all' ? 700 : 500,
          cursor: 'pointer',
        }}
      >
        Все сети
      </button>
      {(Object.keys(RU_RETAIL_STORES) as RuRetailStoreId[]).map((sid) => {
        const st = RU_RETAIL_STORES[sid];
        const active = activeRetailStore === sid;
        return (
          <button
            key={sid}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={st.label}
            onClick={() => setActiveRetailStore(active ? 'all' : sid)}
            style={{
              padding: '6px 10px',
              minHeight: 44,
              borderRadius: 10,
              border: active ? `1px solid ${st.color}88` : '1px solid rgba(255,255,255,0.08)',
              background: active ? `${st.color}22` : 'rgba(255,255,255,0.03)',
              color: active ? st.color : 'rgba(255,255,255,0.78)',
              fontSize: 11,
              fontWeight: active ? 700 : 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <span>{st.emoji}</span>
            <span>{st.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className="nd-add"
      style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
    >
      {/* ── Верх: поиск и приём пищи. Не скроллится — всегда под рукой. ── */}
      <div
        className="nd-add-top"
        style={{
          flexShrink: 0,
          padding: '10px 12px 8px',
          background: '#141417',
          borderBottom: '1px solid rgba(255,255,255,0.07)',
        }}
      >
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="text"
            value={foodSearch}
            onChange={(e) => onFoodSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            aria-label="Поиск продуктов"
            placeholder="🔍 Продукт или бренд: Простоквашино, ВкусВилл…"
            className="nd-search-input"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            style={{
              flex: 1,
              padding: '12px 14px',
              borderRadius: 12,
              background: '#202023',
              border: '1px solid rgba(255,255,255,0.07)',
              color: '#fff',
              fontSize: 16,
              boxSizing: 'border-box',
              outline: 'none',
              minHeight: 48,
            }}
          />
          {foodSearch && (
            <button
              onClick={() => onFoodSearchChange('')}
              aria-label="Очистить поиск"
              className="nd-search-clear"
              style={{
                width: 44,
                height: 48,
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.04)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: 14,
                flexShrink: 0,
              }}
            >
              ✕
            </button>
          )}
        </div>

        <div
          className="nd-mealchips"
          style={{ display: 'flex', gap: 6, flexWrap: 'nowrap', overflowX: 'auto', marginTop: 8, paddingBottom: 4 }}
        >
          <span
            style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.5)', alignSelf: 'center', flexShrink: 0 }}
          >
            Приём:
          </span>
          {allMealTypes.map((mt) => {
            const isActive = mealType === mt;
            const icon = mt.toLowerCase().includes('завтрак')
              ? '🌅'
              : mt.toLowerCase().includes('обед')
                ? '☀️'
                : mt.toLowerCase().includes('ужин')
                  ? '🌙'
                  : mt.toLowerCase().includes('перекус')
                    ? '🍿'
                    : mt.toLowerCase().includes('трениров')
                      ? '💪'
                      : '🍽';
            return (
              <button
                key={mt}
                onClick={() => onMealTypeChange(isActive ? '' : mt)}
                aria-label={`Приём: ${mt}`}
                aria-pressed={isActive}
                data-active={isActive}
                className="nd-mealchip"
                style={{
                  padding: '9px 13px',
                  borderRadius: 999,
                  fontSize: 11,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  flexShrink: 0,
                  background: isActive ? 'linear-gradient(135deg,#00e68a,#00c8a0)' : '#202023',
                  border: isActive ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.07)',
                  color: isActive ? '#000' : '#fff',
                  fontWeight: isActive ? 800 : 500,
                  minHeight: 40,
                }}
              >
                <span style={{ fontSize: 11 }}>{icon}</span> {mt}
              </button>
            );
          })}
          <button
            onClick={() => setCustomMealOpen((v) => !v)}
            aria-label={customMealOpen ? 'Скрыть новый приём' : 'Новый приём пищи'}
            className="nd-mealchip"
            style={{
              padding: '9px 12px',
              borderRadius: 999,
              fontSize: 12,
              cursor: 'pointer',
              flexShrink: 0,
              minHeight: 40,
              background: customMealOpen ? 'rgba(139,92,246,0.16)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${customMealOpen ? 'rgba(139,92,246,0.35)' : 'rgba(255,255,255,0.08)'}`,
              color: customMealOpen ? '#a78bfa' : 'rgba(255,255,255,0.75)',
            }}
          >
            {customMealOpen ? '✕' : '＋ свой'}
          </button>
        </div>

        {customMealOpen && (
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            <input
              value={customMealInput}
              onChange={(e) => onCustomMealInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onAddCustomMeal();
              }}
              placeholder="Название приёма (например: Перед сном)"
              aria-label="Новый тип приёма пищи"
              className="nd-custommeal-input"
              style={{
                flex: 1,
                padding: '10px 12px',
                borderRadius: 10,
                background: '#202023',
                border: '1px solid rgba(255,255,255,0.07)',
                color: '#fff',
                fontSize: 16,
                minHeight: 44,
              }}
            />
            <button
              onClick={onAddCustomMeal}
              aria-label="Добавить тип приёма пищи"
              className="nd-custommeal-add"
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid rgba(0,230,138,0.25)',
                background: 'rgba(0,230,138,0.10)',
                color: '#00e68a',
                fontSize: 13,
                minHeight: 44,
                minWidth: 44,
              }}
            >
              ＋
            </button>
          </div>
        )}
      </div>

      {/* ── Скроллируемое тело: результаты/инструменты/очередь ── */}
      <div
        className={`nd-add-body${hasQuery ? ' nd-add-body--search' : ''}`}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          overscrollBehavior: 'contain',
          padding: '10px 12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {/* ── Обычные приёмы / «Как вчера»: 1 тап из реальной истории дневника ── */}
        {!hasQuery && quickMealTemplates.length > 0 && (
          <div
            className="nd-usual-meals"
            style={{
              padding: '10px 10px 8px',
              borderRadius: 14,
              background: 'rgba(0,230,138,0.05)',
              border: '1px solid rgba(0,230,138,0.16)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#00e68a' }}>⚡ Обычные приёмы</span>
              <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>
                1 тап · {mealType || 'текущий приём'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
              {quickMealTemplates.map((tpl) => (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => {
                    if (!onAddMealTemplate) return;
                    onAddMealTemplate(tpl.meal, tpl.items, tpl.label);
                  }}
                  aria-label={`Добавить: ${tpl.label}, ${tpl.kcal} ккал`}
                  className="nd-usual-chip"
                  style={{
                    flex: '0 0 auto',
                    minHeight: 44,
                    padding: '6px 12px',
                    borderRadius: 12,
                    border: '1px solid rgba(0,230,138,0.24)',
                    background: tpl.meal === mealType ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.03)',
                    color: '#fff',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 1,
                  }}
                >
                  <span style={{ fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{tpl.label}</span>
                  <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.55)', whiteSpace: 'nowrap' }}>
                    {tpl.items.length} поз. · {tpl.kcal} ккал
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Статус фото-распознавания, когда панель «Текст» закрыта:
            иначе ошибка/подсказка просто не видна. */}
        {!showOCR && ocrError && (
          <div
            role="alert"
            className="nd-ocr-err nd-ocr-err-bar"
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(239,68,68,0.10)',
              border: '1px solid rgba(239,68,68,0.30)',
              color: '#fca5a5',
              fontSize: 11,
              lineHeight: 1.35,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>{ocrError}</span>
            <button
              onClick={onShowOCR}
              aria-label="Открыть текст"
              style={{
                flexShrink: 0,
                padding: '8px 10px',
                borderRadius: 9,
                border: '1px solid rgba(239,68,68,0.30)',
                background: 'rgba(239,68,68,0.12)',
                color: '#fecaca',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
                minHeight: 36,
              }}
            >
              Текст
            </button>
          </div>
        )}
        {!showOCR && ocrHint && !ocrError && !ocrFileLoading && (
          <div
            role="status"
            className="nd-ocr-hint nd-ocr-hint-bar"
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(0,230,138,0.08)',
              border: '1px solid rgba(0,230,138,0.16)',
              color: '#86efac',
              fontSize: 11,
              lineHeight: 1.35,
            }}
          >
            {ocrHint}
          </div>
        )}

        {/* Тост «добавлено» — чтобы «＋» ощущалось как действие, а не «ничего» */}
        {lastQueued && (
          <div
            role="status"
            aria-live="polite"
            className="nd-queued-toast"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 12,
              background: 'rgba(0,230,138,0.10)',
              border: '1px solid rgba(0,230,138,0.25)',
              color: '#86efac',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <span aria-hidden>✓</span>
            <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>В очереди: {lastQueued}</span>
            <button
              type="button"
              onClick={undoLastQueued}
              aria-label="Отменить добавление"
              title="Убрать из очереди"
              className="nd-queued-undo"
              style={{
                flexShrink: 0,
                width: 44,
                height: 44,
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.14)',
                background: 'rgba(255,255,255,0.06)',
                color: 'rgba(255,255,255,0.8)',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ↩
            </button>
            <button
              type="button"
              onClick={() => {
                const el = queueRef.current;
                if (el && typeof el.scrollIntoView === 'function') {
                  try {
                    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
                  } catch {
                    /* noop */
                  }
                }
              }}
              aria-label="Показать очередь"
              className="nd-queued-open"
              style={{
                flexShrink: 0,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid rgba(0,230,138,0.25)',
                background: 'rgba(0,230,138,0.12)',
                color: '#00e68a',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
                minHeight: 44,
              }}
            >
              {parsedItems.length} поз. ↓
            </button>
          </div>
        )}

        {/* Очередь: при пустом поиске — первой (сразу видно, что добавлено),
            при активном поиске — ниже результатов (CSS order), чтобы выдача
            не «прыгала» после каждого «＋». */}
        {parsedItems.length > 0 && (
          <div
            ref={queueRef}
            className="nd-queue"
            style={{
              padding: 12,
              borderRadius: 16,
              background: 'rgba(0,230,138,0.05)',
              border: '1px solid rgba(0,230,138,0.18)',
              scrollMarginTop: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <span style={{ fontSize: 12, color: '#00e68a', fontWeight: 800 }}>
                📋 На очереди ({parsedItems.length})
              </span>
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.7)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {queueKcal} ккал · Б{fmt(queueMacros.p)} Ж{fmt(queueMacros.f)} У{fmt(queueMacros.c)}
              </span>
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: 'rgba(0,230,138,0.10)',
                  color: '#00e68a',
                  border: '1px solid rgba(0,230,138,0.18)',
                }}
              >
                {mealType || 'Приём пищи'}
              </span>
              {onSaveQueueAsPreset && parsedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSaveQueueAsPreset(mealType || 'Перекус', queueAsPresetItems())}
                  aria-label="Сохранить очередь как набор"
                  title="Сохранить как набор"
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 10,
                    border: '1px solid rgba(0,230,138,0.24)',
                    background: 'rgba(0,230,138,0.08)',
                    color: '#00e68a',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  💾 Набор
                </button>
              )}
              {onClearQueue && (
                <button
                  onClick={() => {
                    setEditingIdx(-1);
                    onClearQueue();
                  }}
                  aria-label="Очистить очередь"
                  title="Очистить очередь"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 9,
                    border: '1px solid rgba(239,68,68,0.25)',
                    background: 'rgba(239,68,68,0.10)',
                    color: '#f87171',
                    fontSize: 12,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  🗑
                </button>
              )}
            </div>

            {remainingAfter && (
              <div
                className="nd-queue-remaining"
                role="status"
                style={{
                  marginBottom: 8,
                  fontSize: 10,
                  fontWeight: 700,
                  color: remainingAfter.kcal < 0 ? '#f87171' : 'rgba(255,255,255,0.72)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {remainingAfter.kcal >= 0
                  ? `После сохранения останется ${fmtKcal(remainingAfter.kcal)} ккал · Б${Math.max(0, remainingAfter.p)} Ж${Math.max(0, remainingAfter.f)} У${Math.max(0, remainingAfter.c)}`
                  : `После сохранения перебор ${fmtKcal(-remainingAfter.kcal)} ккал`}
              </div>
            )}

            {parsedItems.map((item, i) => {
              const q = queueQty(item.qty);
              const kcal = Math.round(((Number(item.kcal) || 0) * q) / 100);
              const p = fmt(((Number(item.p) || 0) * q) / 100);
              const f = fmt(((Number(item.f) || 0) * q) / 100);
              const c = fmt(((Number(item.c) || 0) * q) / 100);
              const isLowConf = typeof item.confidence === 'number' && item.confidence < 0.5;
              const isEditing = editingIdx === i;

              return (
                <div
                  key={i}
                  className="nd-queueitem"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: isEditing ? 'rgba(245,158,11,0.06)' : '#202023',
                    border: `1px solid ${isEditing ? 'rgba(245,158,11,0.25)' : 'rgba(255,255,255,0.06)'}`,
                    marginBottom: 6,
                  }}
                >
                  {isEditing ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Название"
                        aria-label="Название блюда"
                        className="nd-qedit-name"
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: '#18181b',
                          border: '1px solid rgba(255,255,255,0.06)',
                          color: '#fff',
                          fontSize: 16,
                          minHeight: 44,
                        }}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
                        {[
                          { l: 'г', v: editQty, f: setEditQty },
                          { l: 'ккал', v: editKcal, f: setEditKcal },
                          { l: 'Б', v: editP, f: setEditP },
                          { l: 'Ж', v: editF, f: setEditF },
                          { l: 'У', v: editC, f: setEditC },
                        ].map((x, xi) => (
                          <div key={xi}>
                            <label
                              style={{ fontSize: 8, color: 'rgba(255,255,255,0.6)', marginBottom: 1, display: 'block' }}
                            >
                              {x.l}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              value={x.v}
                              onChange={(e) => x.f(Number.parseFloat(e.target.value) || 0)}
                              aria-label={x.l}
                              className="nd-qedit-num"
                              style={{
                                width: '100%',
                                padding: '6px',
                                borderRadius: 6,
                                background: '#18181b',
                                border: '1px solid rgba(255,255,255,0.06)',
                                color: '#fff',
                                fontSize: 16,
                                minHeight: 44,
                                boxSizing: 'border-box',
                              }}
                            />
                          </div>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                        <button
                          onClick={saveEdit}
                          aria-label="Сохранить правку"
                          className="nd-qedit-save"
                          style={{
                            flex: 1,
                            padding: '8px',
                            borderRadius: 8,
                            border: 'none',
                            cursor: 'pointer',
                            background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
                            color: '#000',
                            fontWeight: 700,
                            fontSize: 12,
                            minHeight: 44,
                          }}
                        >
                          ✓
                        </button>
                        <button
                          onClick={() => setEditingIdx(-1)}
                          aria-label="Отменить правку"
                          className="nd-qedit-cancel"
                          style={{
                            flex: 1,
                            padding: '8px',
                            borderRadius: 8,
                            border: '1px solid rgba(255,255,255,0.08)',
                            background: '#18181b',
                            color: 'rgba(255,255,255,0.7)',
                            fontSize: 12,
                            minHeight: 44,
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 8,
                          marginBottom: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#fff',
                              lineHeight: 1.3,
                              overflowWrap: 'anywhere',
                              cursor: isLowConf ? 'pointer' : 'default',
                              textDecoration: isLowConf ? 'underline dotted' : 'none',
                            }}
                            onClick={() => isLowConf && startEdit(i, item)}
                          >
                            {item.name}
                          </span>
                          {item.recipe && (
                            <span
                              style={{
                                fontSize: 9,
                                color: '#fbbf24',
                                fontWeight: 700,
                                background: 'rgba(245,158,11,0.12)',
                                padding: '2px 6px',
                                borderRadius: 6,
                              }}
                            >
                              🍲 рецепт · {item.recipe.components?.length || 0} прод.
                            </span>
                          )}
                          {isLowConf && (
                            <span
                              onClick={() => startEdit(i, item)}
                              style={{
                                fontSize: 9,
                                color: '#f59e0b',
                                fontWeight: 700,
                                background: 'rgba(245,158,11,0.12)',
                                padding: '2px 6px',
                                borderRadius: 6,
                                cursor: 'pointer',
                              }}
                            >
                              ⚠ проверьте
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                          {!isLowConf && (
                            <button
                              onClick={() => startEdit(i, item)}
                              aria-label="Изменить"
                              style={{
                                padding: '4px 8px',
                                borderRadius: 8,
                                border: 'none',
                                cursor: 'pointer',
                                background: 'rgba(59,130,246,0.12)',
                                color: '#3b82f6',
                                fontSize: 12,
                                minHeight: 44,
                                minWidth: 44,
                              }}
                            >
                              ✎
                            </button>
                          )}
                          <button
                            onClick={() => onRemoveParsedItem(i)}
                            aria-label="Удалить"
                            style={{
                              padding: '4px 8px',
                              borderRadius: 8,
                              border: 'none',
                              cursor: 'pointer',
                              background: 'rgba(239,68,68,0.12)',
                              color: '#ef4444',
                              fontSize: 12,
                              minHeight: 44,
                              minWidth: 44,
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div
                        className="nd-qtyrow"
                        style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            background: '#18181b',
                            borderRadius: 10,
                            padding: '2px 4px',
                          }}
                        >
                          <button
                            onClick={() => onUpdateParsedItemQty(i, clampItemGrams(q - 10))}
                            aria-label="Уменьшить"
                            className="nd-qtybtn"
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 10,
                              border: 'none',
                              background: 'rgba(255,255,255,0.06)',
                              color: '#fff',
                              cursor: 'pointer',
                              fontSize: 16,
                              fontWeight: 600,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            −
                          </button>
                          <button
                            onClick={() => startEdit(i, item)}
                            aria-label={`Изменить количество: ${q} г`}
                            className="nd-qtyval"
                            style={{
                              minWidth: 52,
                              height: 44,
                              borderRadius: 10,
                              border: 'none',
                              background: 'transparent',
                              color: '#fff',
                              cursor: 'pointer',
                              fontSize: 14,
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              padding: 0,
                            }}
                          >
                            {q}г
                          </button>
                          <button
                            onClick={() => onUpdateParsedItemQty(i, clampItemGrams(q + 10))}
                            aria-label="Увеличить"
                            className="nd-qtybtn"
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 10,
                              border: 'none',
                              background: 'rgba(255,255,255,0.06)',
                              color: '#fff',
                              cursor: 'pointer',
                              fontSize: 16,
                              fontWeight: 600,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            +
                          </button>
                        </div>
                        <div style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexWrap: 'wrap' }}>
                          {[50, 100, 200, 300].map((v) => (
                            <button
                              key={v}
                              onClick={() => onUpdateParsedItemQty(i, v)}
                              aria-label={`${v} грамм`}
                              aria-pressed={q === v}
                              className="nd-qpreset"
                              style={{
                                padding: '4px 10px',
                                borderRadius: 8,
                                border: '1px solid rgba(255,255,255,0.06)',
                                background: q === v ? 'rgba(0,230,138,0.12)' : '#18181b',
                                color: q === v ? '#00e68a' : 'rgba(255,255,255,0.7)',
                                cursor: 'pointer',
                                fontSize: 11,
                                fontWeight: q === v ? 700 : 400,
                                minHeight: 44,
                              }}
                            >
                              {v}г
                            </button>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 10, marginTop: 6, fontSize: 10 }}>
                        <span style={{ color: '#00e68a', fontWeight: 700 }}>{kcal} ккал</span>
                        <span style={{ color: '#60a5fa' }}>Б {p}г</span>
                        <span style={{ color: '#fbbf24' }}>Ж {f}г</span>
                        <span style={{ color: '#fb923c' }}>У {c}г</span>
                      </div>
                      {item.recipe?.components?.length > 0 && (
                        <RecipeComponentsList
                          components={item.recipe.components}
                          scale={item.recipe.totalWeight > 0 ? q / item.recipe.totalWeight : 1}
                          title={`Продукты рецепта${item.recipe.servings && item.recipe.servings !== 1 ? ` · ×${item.recipe.servings}` : ''}`}
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}

            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {parsedItems.some((item) => typeof item.confidence === 'number' && item.confidence < 0.5) &&
                onFixAllLowConfidence && (
                  <button
                    onClick={onFixAllLowConfidence}
                    aria-label="Исправить все"
                    style={{
                      flex: 1,
                      minWidth: 130,
                      padding: '10px',
                      borderRadius: 10,
                      border: '1px solid rgba(245,158,11,0.25)',
                      background: 'rgba(245,158,11,0.06)',
                      color: '#fbbf24',
                      cursor: 'pointer',
                      fontSize: 12,
                      fontWeight: 700,
                      minHeight: 44,
                    }}
                  >
                    ⚡ Исправить все (
                    {parsedItems.filter((item) => typeof item.confidence === 'number' && item.confidence < 0.5).length})
                  </button>
                )}
              <button
                onClick={onFillMicros}
                aria-label="Микронутриенты"
                style={{
                  flex: 1,
                  minWidth: 130,
                  padding: '10px',
                  borderRadius: 10,
                  border: '1px solid rgba(34,197,94,0.2)',
                  background: 'rgba(34,197,94,0.06)',
                  color: '#86efac',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  minHeight: 44,
                }}
              >
                ✨ Микронутриенты
              </button>
            </div>
            {/* Второй «зелёный» CTA под очередью спорил с нижней строкой
                листа: оставляем спокойную вторичную кнопку. */}
            <button
              onClick={onSaveItems}
              aria-label="Добавить позиции в дневник"
              className="nd-ocr-add-inline"
              style={{
                width: '100%',
                marginTop: 8,
                padding: '10px',
                borderRadius: 10,
                cursor: 'pointer',
                background: 'rgba(0,230,138,0.06)',
                border: '1px solid rgba(0,230,138,0.25)',
                color: '#00e68a',
                fontWeight: 700,
                fontSize: 11,
                minHeight: 44,
              }}
            >
              💾 Добавить {parsedItems.length} поз. в дневник
            </button>
          </div>
        )}

        {/* OCR-панель */}
        {showOCR && (
          <div
            ref={ocrPanelRef}
            className="nd-ocr"
            style={{
              padding: 14,
              borderRadius: 16,
              background: '#18181b',
              border: '1px solid rgba(255,255,255,0.06)',
              scrollMarginTop: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)', fontWeight: 600 }}>
                Скриншот из приложения калорий
              </span>
              <button
                onClick={() => {
                  stopVoice();
                  setVoiceError('');
                  setMicSettingsNeeded(false);
                  onOcrClose();
                }}
                aria-label="Закрыть OCR"
                style={{
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: 'none',
                  cursor: 'pointer',
                  background: 'rgba(239,68,68,0.1)',
                  color: '#ef4444',
                  fontSize: 10,
                  minHeight: 44,
                }}
              >
                ✕
              </button>
            </div>
            <textarea
              aria-label="Текст для распознавания"
              value={ocrText}
              onChange={(e) => onOcrTextChange(e.target.value)}
              placeholder="Курица 200 г 330 ккал Б:35 Ж:7 У:0"
              className="nd-ocr-text"
              style={{
                width: '100%',
                minHeight: 88,
                padding: 12,
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.06)',
                background: '#202023',
                color: '#fff',
                fontSize: 16,
                resize: 'vertical',
                boxSizing: 'border-box',
                marginBottom: 8,
              }}
            />
            <button
              type="button"
              onClick={toggleDictation}
              disabled={voiceStarting}
              aria-label={
                dictating
                  ? 'Остановить голосовой ввод'
                  : voiceStarting
                    ? 'Запуск голосового ввода'
                    : 'Начать голосовой ввод текста'
              }
              aria-pressed={dictating}
              className="nd-ocr-voice"
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: 10,
                border: dictating ? '1px solid rgba(239,68,68,0.45)' : '1px solid rgba(96,165,250,0.3)',
                background: dictating ? 'rgba(239,68,68,0.12)' : 'rgba(96,165,250,0.10)',
                color: dictating ? '#f87171' : '#93c5fd',
                fontWeight: 700,
                fontSize: 12,
                cursor: voiceStarting ? 'wait' : 'pointer',
                opacity: voiceStarting ? 0.7 : 1,
                minHeight: 44,
                marginBottom: 8,
              }}
            >
              {dictating
                ? '⏹ Слушаю… нажмите, чтобы остановить'
                : voiceStarting
                  ? '⏳ Запускаю…'
                  : '🎤 Наговорить текст'}
            </button>
            {dictating && (
              <div
                role="status"
                aria-live="polite"
                className="nd-ocr-interim"
                style={{
                  fontSize: 11,
                  color: 'rgba(147,197,253,0.9)',
                  marginBottom: 8,
                  lineHeight: 1.4,
                  minHeight: 16,
                }}
              >
                {voiceInterim ? `Слышу: ${voiceInterim}` : 'Скажите, например: «Курица двести грамм»'}
              </div>
            )}
            {voiceError && (
              <div
                role="status"
                className="nd-ocr-voiceerr"
                style={{ fontSize: 11, color: '#fbbf24', marginBottom: 8, lineHeight: 1.4 }}
              >
                <div>{voiceError}</div>
                {/* Кнопка только в APK: в браузере системных настроек приложения нет. */}
                {micSettingsNeeded && isCapacitorNative() && (
                  <button
                    type="button"
                    onClick={() => {
                      void openMicrophoneSettings();
                    }}
                    aria-label="Открыть настройки микрофона"
                    className="nd-ocr-voice-settings"
                    style={{
                      marginTop: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: 'rgba(255,255,255,0.06)',
                      color: 'rgba(255,255,255,0.85)',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      minHeight: 44,
                    }}
                  >
                    Настройки микрофона
                  </button>
                )}
              </div>
            )}
            <button
              onClick={() => {
                if (dictating || voiceStarting) stopVoice();
                onOcrSubmit();
              }}
              aria-label="Распознать"
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
                color: '#000',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                minHeight: 44,
              }}
            >
              ✨ Распознать
            </button>

            {ocrFileLoading && (
              <div
                role="status"
                aria-live="polite"
                className="nd-ocr-progress"
                style={{
                  marginTop: 10,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(0,230,138,0.06)',
                  border: '1px solid rgba(0,230,138,0.18)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#86efac',
                  }}
                >
                  <span>Распознаю скриншот…</span>
                  <span
                    aria-label="Прогресс распознавания"
                    style={{ fontVariantNumeric: 'tabular-nums', color: '#00e68a' }}
                  >
                    {ocrProgress > 0 ? `${Math.round(ocrProgress * 100)}%` : '—'}
                  </span>
                </div>
                <div
                  style={{
                    marginTop: 8,
                    height: 6,
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.10)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(4, Math.min(100, Math.round(ocrProgress * 100)))}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: 'linear-gradient(90deg,#00e68a,#00c8a0)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
                <div style={{ marginTop: 8, fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>
                  {ocrProgress > 0
                    ? 'Распознавание на устройстве…'
                    : 'Отправляю скриншот… (первый запуск дольше обычного)'}
                </div>
              </div>
            )}

            {ocrError && (
              <div
                role="alert"
                className="nd-ocr-err"
                style={{
                  marginTop: 8,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: '#fca5a5',
                  fontSize: 11,
                  lineHeight: 1.35,
                }}
              >
                {ocrError}
              </div>
            )}
            {ocrHint && !ocrError && !ocrFileLoading && (
              <div
                className="nd-ocr-hint"
                style={{
                  marginTop: 8,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(0,230,138,0.08)',
                  border: '1px solid rgba(0,230,138,0.15)',
                  color: '#86efac',
                  fontSize: 11,
                  lineHeight: 1.35,
                }}
              >
                {ocrHint}
              </div>
            )}
          </div>
        )}

        {/* ── Результаты поиска (полноэкранно, без обрезки названий) ── */}
        {hasQuery && (
          <div className="nd-results" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, color: 'rgba(255,255,255,0.65)' }}
            >
              <span role="status" aria-live="polite">
                🔎 Найдено: <b style={{ color: '#fff' }}>{totalFound}</b>
              </span>
              <span style={{ color: 'rgba(255,255,255,0.4)' }}>· КБЖУ на 100 г</span>
              {(isSearchingRetail || isSearchingNet) && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#00e68a' }}>
                  <span
                    style={{
                      width: 11,
                      height: 11,
                      border: '2px solid rgba(0,230,138,0.3)',
                      borderTop: '2px solid #00e68a',
                      borderRadius: '50%',
                      display: 'inline-block',
                      animation: 'spin 0.8s linear infinite',
                    }}
                  />
                  ищем ещё…
                </span>
              )}
            </div>

            {barcodeQuery && (
              <div
                className="nd-barcode-result"
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(59,130,246,0.06)',
                  border: '1px solid rgba(59,130,246,0.16)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 16, width: 24, textAlign: 'center', flexShrink: 0 }}>🔢</span>
                  {barcodeLoading ? (
                    <span role="status" aria-live="polite" style={{ fontSize: 11, color: '#60a5fa' }}>
                      Ищем штрихкод {barcodeQuery}…
                    </span>
                  ) : barcodeFound && !barcodeFound.incomplete ? (
                    <>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={nameStyle}>{barcodeFound.product.name}</div>
                        <div style={{ ...metaStyle, color: 'rgba(96,165,250,0.85)' }}>штрихкод {barcodeQuery}</div>
                        {macros(
                          barcodeFound.product.kcal,
                          barcodeFound.product.protein,
                          barcodeFound.product.fat,
                          barcodeFound.product.carbs,
                        )}
                      </div>
                      {favButton(barcodeFound.product)}
                    </>
                  ) : barcodeFound ? (
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={nameStyle}>{barcodeFound.product.name}</div>
                      <div style={{ ...metaStyle, color: 'rgba(251,191,36,0.9)' }}>
                        штрихкод {barcodeQuery} • найден, но без КБЖУ
                      </div>
                    </div>
                  ) : !barcodeLengthOk ? (
                    <span className="nd-barcode-hint" style={{ fontSize: 11, color: 'rgba(251,191,36,0.9)' }}>
                      Введите 8–14 цифр штрихкода — ищем на длинах EAN-8, UPC-A (12), EAN-13 и ITF-14.
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>
                      Штрихкод {barcodeQuery} не найден в базе — попробуйте отсканировать камерой (кнопка «Штрих-код»).
                    </span>
                  )}
                </div>
                {!barcodeLoading && barcodeFound && !barcodeFound.incomplete && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <button
                      onClick={() => queueFood(barcodeFound.product, 100)}
                      aria-label="Добавить 100 грамм в очередь"
                      className="nd-barcode-queue"
                      style={{ ...nowBtnStyle, flex: 1 }}
                    >
                      ＋ 100 г в очередь
                    </button>
                    <button
                      onClick={() => openPortion(barcodeFound.product)}
                      aria-label="Указать порцию"
                      className="nd-addq"
                      style={{
                        ...addBtnStyle,
                        border: '1px solid rgba(59,130,246,0.18)',
                        background: 'rgba(59,130,246,0.08)',
                        color: '#60a5fa',
                      }}
                    >
                      ⚖
                    </button>
                    {onDirectAdd && (
                      <button
                        onClick={() => directAddNow(barcodeFound.product)}
                        aria-label="Сразу в дневник"
                        className="nd-addnow"
                        style={{ ...nowBtnStyle, background: 'linear-gradient(135deg,#60a5fa,#3b82f6)', color: '#fff' }}
                      >
                        ⚡
                      </button>
                    )}
                  </div>
                )}
                {!barcodeLoading && barcodeFound && barcodeFound.incomplete && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    <button
                      onClick={() => {
                        onFoodSearchChange('');
                        onOpenLabelScan();
                      }}
                      aria-label="Снять КБЖУ с упаковки"
                      className="nd-barcode-label"
                      style={{ ...nowBtnStyle, width: '100%' }}
                    >
                      🏷 Снять КБЖУ с упаковки
                    </button>
                    <button
                      onClick={() => openBase({ name: barcodeFound.product.name, barcode: barcodeQuery })}
                      aria-label="Ввести КБЖУ вручную"
                      className="nd-barcode-manual"
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: '1px solid rgba(139,92,246,0.3)',
                        background: 'rgba(139,92,246,0.10)',
                        color: '#c4b5fd',
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer',
                        minHeight: 44,
                      }}
                    >
                      ✎ Ввести вручную (штрихкод сохранится)
                    </button>
                  </div>
                )}
                {!barcodeLoading && !barcodeFound && barcodeLengthOk && (
                  <button
                    onClick={() => openBase({ barcode: barcodeQuery })}
                    aria-label="Создать свою еду по штрихкоду"
                    className="nd-barcode-base"
                    style={{
                      width: '100%',
                      marginTop: 8,
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: '1px solid rgba(139,92,246,0.3)',
                      background: 'rgba(139,92,246,0.10)',
                      color: '#c4b5fd',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                      minHeight: 44,
                    }}
                  >
                    ＋ Создать свою еду (штрихкод сохранится)
                  </button>
                )}
              </div>
            )}

            {/* F2: обычный поиск — один рейтинг с дедупом, источниками и trust.
                Класс nd-retail-section оставлен для совместимости селекторов/тестов. */}
            {isUnifiedSearch && mergedFoodResults.length > 0 && (
              <div className="nd-merged-results nd-retail-section">
                <div className="nd-nethead" style={sectionHead('#00e68a')}>
                  <span>✨ Лучшие совпадения</span>
                  <span
                    style={{
                      fontSize: 8,
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: 'rgba(0,230,138,0.12)',
                      color: '#00e68a',
                      border: '1px solid rgba(0,230,138,0.18)',
                    }}
                  >
                    {mergedFoodResults.length}
                  </span>
                </div>
                {renderRetailStoreFilter()}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {mergedFoodResults.map((merged, idx) => {
                    const f = merged.item as any;
                    const srcSet = Array.from(
                      new Set([...(merged.sources || []), String(f._foodSource || f.source || '')].filter(Boolean)),
                    );
                    const isRetail = srcSet.includes('ru_retail');
                    const brandText = String(f.brand || '').trim();
                    const storeLabels = Array.isArray(f.stores)
                      ? (f.stores as string[])
                          .map((s) => RU_RETAIL_STORES[s as RuRetailStoreId]?.shortLabel || '')
                          .filter(Boolean)
                      : [];
                    const packText = f.packWeight ? String(f.packWeight) : '';
                    const brandLine = [brandText, ...storeLabels, packText].filter(Boolean).join(' · ');
                    const descRaw = String(f.description || '').trim();
                    const desc =
                      descRaw &&
                      !(isRetail && brandLine) &&
                      !(brandText && descRaw.toLowerCase().startsWith(brandText.toLowerCase()))
                        ? descRaw
                        : '';
                    const trustText = merged.trust !== 'unknown' ? TRUST_LABEL_RU[merged.trust] : '';
                    return (
                      <div
                        key={`${String(f.id || f.barcode || f.name || 'food')}-${idx}`}
                        className={`nd-result${isRetail ? ' nd-netrow nd-ru-retail-row' : ''}`}
                        data-trust={merged.trust}
                        style={rowStyle}
                      >
                        <span
                          className="nd-result-emoji"
                          style={{ fontSize: 18, width: 24, textAlign: 'center', flexShrink: 0 }}
                        >
                          {CAT_MAP_EMOJI[f.category || 'other'] || '📦'}
                        </span>
                        <button
                          onClick={() => openPortion(f)}
                          role="button"
                          aria-label={`Добавить ${f.name}`}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            textAlign: 'left',
                            cursor: 'pointer',
                            color: '#fff',
                          }}
                        >
                          <div style={nameStyle}>{f.name}</div>
                          {brandLine ? (
                            <div
                              className="nd-result-brand"
                              style={{
                                fontSize: 9,
                                color: 'rgba(255,255,255,0.62)',
                                marginTop: 2,
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {storeLabels.length ? '🏪' : '🏷'} {brandLine}
                            </div>
                          ) : null}
                          {macros(f.kcal, f.protein, f.fat, f.carbs)}
                          <div
                            className="nd-provenance"
                            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 3 }}
                          >
                            {trustText ? (
                              <span
                                className="nd-trust-badge"
                                data-trust={merged.trust}
                                style={{
                                  display: 'inline-block',
                                  fontSize: 8.5,
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  background:
                                    merged.trust === 'verified' ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.06)',
                                  border: `1px solid ${
                                    merged.trust === 'verified' ? 'rgba(0,230,138,0.3)' : 'rgba(255,255,255,0.08)'
                                  }`,
                                  color: merged.trust === 'verified' ? '#86efac' : 'rgba(255,255,255,0.78)',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {trustText}
                              </span>
                            ) : null}
                            {srcSet.map((s) => (
                              <React.Fragment key={s}>{sourceBadge(s)}</React.Fragment>
                            ))}
                          </div>
                          {desc ? (
                            <div
                              style={{
                                fontSize: 9,
                                color: 'rgba(255,255,255,0.45)',
                                marginTop: 2,
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {desc}
                            </div>
                          ) : null}
                        </button>
                        <button
                          onClick={() => openPortion(f)}
                          title="Указать граммы и добавить"
                          aria-label="Указать порцию"
                          className="nd-addq"
                          style={addBtnStyle}
                        >
                          ＋
                        </button>
                        {onDirectAdd && (
                          <button
                            onClick={() => directAddNow(f)}
                            title={`Сразу в ${mealType || 'дневник'} ${defaultPortionG(f)}г`}
                            aria-label="Сразу в дневник"
                            className="nd-addnow"
                            style={nowBtnStyle}
                          >
                            ⚡ {defaultPortionG(f)}г
                          </button>
                        )}
                        {favButton(f)}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {isUnifiedSearch && mergedFoodResults.length === 0 && (isSearchingRetail || isSearchingNet) && (
              <div
                className="nd-merged-loading"
                style={{
                  fontSize: 10,
                  color: 'rgba(0,230,138,0.85)',
                  padding: '10px 12px',
                  background: 'rgba(0,230,138,0.05)',
                  borderRadius: 10,
                  border: '1px solid rgba(0,230,138,0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    width: 12,
                    height: 12,
                    border: '2px solid rgba(0,230,138,0.3)',
                    borderTop: '2px solid #00e68a',
                    borderRadius: '50%',
                    display: 'inline-block',
                    animation: 'spin 0.8s linear infinite',
                  }}
                />
                {isSearchingRetail ? '🏪 Ищем в каталогах сетей и маркетплейсов…' : '🌐 Ищем российские бренды…'}
              </div>
            )}

            {!isUnifiedSearch && foodSearchResults.length > 0 && (
              <div>
                <div className="nd-nethead" style={sectionHead('#00e68a')}>
                  <span>🥗 База продуктов</span>
                  <span
                    style={{
                      fontSize: 8,
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: 'rgba(0,230,138,0.12)',
                      color: '#00e68a',
                      border: '1px solid rgba(0,230,138,0.18)',
                    }}
                  >
                    {foodSearchResults.length}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {foodSearchResults.map((f) => (
                    <div key={f.id} className="nd-result" style={rowStyle}>
                      <span
                        className="nd-result-emoji"
                        style={{ fontSize: 18, width: 24, textAlign: 'center', flexShrink: 0 }}
                      >
                        {CAT_MAP_EMOJI[f.category || 'other'] || '📦'}
                      </span>
                      <button
                        onClick={() => openPortion(f)}
                        role="button"
                        aria-label={`Добавить ${f.name}`}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          textAlign: 'left',
                          cursor: 'pointer',
                          color: '#fff',
                        }}
                      >
                        <div style={nameStyle}>{f.name}</div>
                        {macros(f.kcal, f.protein, f.fat, f.carbs)}
                        {sourceBadge(f._foodSource)}
                        {f.description ? (
                          <div
                            style={{
                              fontSize: 9,
                              color: 'rgba(255,255,255,0.45)',
                              marginTop: 2,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {f.description}
                          </div>
                        ) : null}
                      </button>
                      <button
                        onClick={() => openPortion(f)}
                        title="Указать граммы и добавить"
                        aria-label="Указать порцию"
                        className="nd-addq"
                        style={addBtnStyle}
                      >
                        ＋
                      </button>
                      {onDirectAdd && (
                        <button
                          onClick={() => directAddNow(f)}
                          title={`Сразу в ${mealType || 'дневник'} ${defaultPortionG(f)}г`}
                          aria-label="Сразу в дневник"
                          className="nd-addnow"
                          style={nowBtnStyle}
                        >
                          ⚡ {defaultPortionG(f)}г
                        </button>
                      )}
                      {favButton(f)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!isUnifiedSearch &&
              (isSearchingRetail ||
                totalRetailShown > 0 ||
                (hasQuery && query.length >= 2 && !barcodeQuery && activeRetailStore !== 'all')) && (
                <div className="nd-retail-section">
                  <div className="nd-nethead" style={sectionHead('#00e68a')}>
                    <span>🏪 Супермаркеты и маркетплейсы РФ</span>
                    {totalRetailShown > 0 && (
                      <span
                        style={{
                          fontSize: 10,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: 'rgba(0,230,138,0.12)',
                          color: '#00e68a',
                          border: '1px solid rgba(0,230,138,0.18)',
                        }}
                      >
                        {totalRetailShown}
                      </span>
                    )}
                    {localRetailMatches.length > 0 && (
                      <span
                        style={{
                          fontSize: 10,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: 'rgba(255,255,255,0.05)',
                          color: 'rgba(255,255,255,0.75)',
                          border: '1px solid rgba(255,255,255,0.08)',
                        }}
                      >
                        Офлайн РФ · {RU_RETAIL_FOODS.length} поз.
                      </span>
                    )}
                  </div>

                  {/* Фильтр по магазину / маркетплейсу */}
                  {renderRetailStoreFilter()}

                  {isSearchingRetail && totalRetailShown === 0 && (
                    <div
                      style={{
                        fontSize: 10,
                        color: 'rgba(0,230,138,0.85)',
                        padding: '10px 12px',
                        background: 'rgba(0,230,138,0.05)',
                        borderRadius: 10,
                        border: '1px solid rgba(0,230,138,0.12)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          border: '2px solid rgba(0,230,138,0.3)',
                          borderTop: '2px solid #00e68a',
                          borderRadius: '50%',
                          display: 'inline-block',
                          animation: 'spin 0.8s linear infinite',
                        }}
                      />
                      🏪 Ищем в каталогах сетей и маркетплейсов…
                    </div>
                  )}

                  {totalRetailShown > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {/* Офлайн-каталог брендов РФ, ВкусВилл, 5ка, Магнит, Перекрёсток, Лента, Самокат, Ozon, WB */}
                      {localRetailMatches.map((item) => {
                        const foodItem = withFoodSource(ruRetailToFoodItem(item), 'ru_retail');
                        const highProtein =
                          item.protein >= 10 && item.kcal > 0 && (item.protein / item.kcal) * 100 >= 8;
                        return (
                          <div
                            key={item.id}
                            className="nd-netrow nd-ru-retail-row"
                            style={{
                              ...rowStyle,
                              background: 'rgba(0,230,138,0.03)',
                              border: '1px solid rgba(0,230,138,0.12)',
                            }}
                          >
                            <button
                              onClick={() => openPortion(foodItem as any)}
                              role="button"
                              aria-label={`Добавить ${item.name}`}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                textAlign: 'left',
                                cursor: 'pointer',
                                color: '#fff',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  flexWrap: 'wrap',
                                  marginBottom: 2,
                                }}
                              >
                                {item.stores.slice(0, 2).map((sid) => {
                                  const st = RU_RETAIL_STORES[sid];
                                  return (
                                    <span
                                      key={sid}
                                      style={{
                                        fontSize: 10,
                                        fontWeight: 700,
                                        padding: '2px 6px',
                                        borderRadius: 999,
                                        background: `${st.color}1c`,
                                        color: st.color,
                                        border: `1px solid ${st.color}35`,
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {st.emoji} {st.shortLabel}
                                    </span>
                                  );
                                })}
                                {item.stores.length > 2 && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      padding: '2px 6px',
                                      borderRadius: 999,
                                      background: 'rgba(255,255,255,0.05)',
                                      color: 'rgba(255,255,255,0.65)',
                                    }}
                                  >
                                    +{item.stores.length - 2}
                                  </span>
                                )}
                                {highProtein && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 700,
                                      padding: '2px 6px',
                                      borderRadius: 999,
                                      background: 'rgba(59,130,246,0.14)',
                                      color: '#60a5fa',
                                    }}
                                  >
                                    💪 ВБ
                                  </span>
                                )}
                              </div>
                              <div style={nameStyle}>{item.name}</div>
                              <div style={{ ...metaStyle, fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>
                                <span>{item.brand}</span>
                                {item.packWeight ? <span>• {item.packWeight}</span> : null}
                                <span style={{ color: '#00e68a', fontWeight: 800 }}>{item.kcal} ккал</span>
                                <span style={{ color: '#60a5fa' }}>Б {item.protein}</span>
                                <span style={{ color: '#fbbf24' }}>Ж {item.fat}</span>
                                <span style={{ color: '#fb923c' }}>У {item.carbs}</span>
                              </div>
                            </button>
                            <button
                              onClick={() => openPortion(foodItem as any)}
                              title="Указать граммы и добавить"
                              aria-label="Указать порцию"
                              className="nd-addq"
                              style={{
                                ...addBtnStyle,
                                border: '1px solid rgba(0,230,138,0.2)',
                                background: 'rgba(0,230,138,0.08)',
                                color: '#00e68a',
                              }}
                            >
                              ＋
                            </button>
                            {onDirectAdd && (
                              <button
                                onClick={() => directAddNow(foodItem)}
                                title={`Сразу в ${mealType || 'дневник'} ${defaultPortionG(foodItem)}г`}
                                aria-label="Сразу в дневник"
                                className="nd-addnow"
                                style={nowBtnStyle}
                              >
                                ⚡ {defaultPortionG(foodItem)}г
                              </button>
                            )}
                            {favButton(foodItem as any)}
                          </div>
                        );
                      })}

                      {/* Живая выдача edge-функции (ВкусВилл, Пятёрочка, Магнит и OFF stores) */}
                      {filteredEdgeRetail.map((p) => {
                        const meta = RETAIL_CHAINS[p.source] ?? RU_RETAIL_STORES[p.source as RuRetailStoreId];
                        if (!meta) return null;
                        const foodItem = withFoodSource(retailToFoodItem(p), 'ru_retail');
                        return (
                          <div
                            key={`${p.source}-${p.id}`}
                            className="nd-netrow"
                            style={{
                              ...rowStyle,
                              background: 'rgba(0,230,138,0.03)',
                              border: '1px solid rgba(0,230,138,0.10)',
                            }}
                          >
                            <button
                              onClick={() => openPortion(foodItem as any)}
                              role="button"
                              aria-label={`Добавить ${p.name} из ${meta.label}`}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                textAlign: 'left',
                                cursor: 'pointer',
                                color: '#fff',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: '2px 6px',
                                    borderRadius: 999,
                                    background: `${meta.color}1c`,
                                    color: meta.color,
                                    border: `1px solid ${meta.color}35`,
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {meta.emoji} {meta.label}
                                </span>
                                <span style={nameStyle}>{p.name}</span>
                              </div>
                              <div style={{ ...metaStyle, fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>
                                {p.brand ? <span>• {p.brand}</span> : null}
                                {p.weight ? <span>{p.weight}</span> : null}
                                <span style={{ color: '#00e68a', fontWeight: 800 }}>{p.kcal} ккал</span>
                                <span style={{ color: '#60a5fa' }}>Б {p.protein}</span>
                                <span style={{ color: '#fbbf24' }}>Ж {p.fat}</span>
                                <span style={{ color: '#fb923c' }}>У {p.carbs}</span>
                              </div>
                            </button>
                            <button
                              onClick={() => openPortion(foodItem as any)}
                              title="Указать граммы и добавить"
                              aria-label="Указать порцию"
                              className="nd-addq"
                              style={{
                                ...addBtnStyle,
                                border: '1px solid rgba(0,230,138,0.2)',
                                background: 'rgba(0,230,138,0.08)',
                                color: '#00e68a',
                              }}
                            >
                              ＋
                            </button>
                            {onDirectAdd && (
                              <button
                                onClick={() => directAddNow(foodItem)}
                                title={`Сразу в ${mealType || 'дневник'} ${defaultPortionG(foodItem)}г`}
                                aria-label="Сразу в дневник"
                                className="nd-addnow"
                                style={nowBtnStyle}
                              >
                                ⚡ {defaultPortionG(foodItem)}г
                              </button>
                            )}
                            {favButton(foodItem as any)}
                          </div>
                        );
                      })}

                      {/* Общая база пользователей (сканирования штрихкодов и карточки упаковок) */}
                      {sharedRetailUnique.map((f) => (
                        <div
                          key={`shared-${f.id || f.barcode || f.name}`}
                          className="nd-netrow"
                          style={{
                            ...rowStyle,
                            background: 'rgba(139,92,246,0.04)',
                            border: '1px solid rgba(139,92,246,0.16)',
                          }}
                        >
                          <button
                            onClick={() => openPortion(f)}
                            role="button"
                            aria-label={`Добавить ${f.name}`}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              textAlign: 'left',
                              cursor: 'pointer',
                              color: '#fff',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '2px 6px',
                                  borderRadius: 999,
                                  background: 'rgba(139,92,246,0.16)',
                                  color: '#c4b5fd',
                                }}
                              >
                                🏷 База пользователей
                              </span>
                              <span style={nameStyle}>{f.name}</span>
                            </div>
                            <div style={{ ...metaStyle, fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>
                              {f.brand ? <span>• {f.brand}</span> : null}
                              <span style={{ color: '#00e68a', fontWeight: 800 }}>{f.kcal} ккал</span>
                              <span style={{ color: '#60a5fa' }}>Б {f.protein}</span>
                              <span style={{ color: '#fbbf24' }}>Ж {f.fat}</span>
                              <span style={{ color: '#fb923c' }}>У {f.carbs}</span>
                            </div>
                          </button>
                          <button
                            onClick={() => openPortion(f)}
                            aria-label="Указать порцию"
                            className="nd-addq"
                            style={addBtnStyle}
                          >
                            ＋
                          </button>
                          {onDirectAdd && (
                            <button
                              onClick={() => directAddNow(f)}
                              aria-label="Сразу в дневник"
                              className="nd-addnow"
                              style={nowBtnStyle}
                            >
                              ⚡ {defaultPortionG(f)}г
                            </button>
                          )}
                          {favButton(f)}
                        </div>
                      ))}
                    </div>
                  )}

                  {!isSearchingRetail && totalRetailShown === 0 && activeRetailStore !== 'all' && (
                    <div
                      style={{
                        fontSize: 11,
                        color: 'rgba(255,255,255,0.6)',
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.03)',
                      }}
                    >
                      В фильтре «{RU_RETAIL_STORES[activeRetailStore].label}» по «{query}» ничего нет — нажмите «Все
                      сети» или добавьте с этикетки.
                    </div>
                  )}
                </div>
              )}

            {/* Сети реально недоступны (бэкенд/403) — говорим об этом прямо,
                иначе пустой раздел «супермаркеты» выглядит как баг. */}
            {hasQuery && !isSearchingRetail && retailAvailable === false && (
              <div
                className="nd-retail-off"
                style={{
                  fontSize: 10,
                  lineHeight: 1.35,
                  color: 'rgba(255,255,255,0.5)',
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.05)',
                }}
              >
                🏪 Каталоги сетей сейчас недоступны онлайн — показаны офлайн-каталог РФ, база продуктов и бренды.
              </div>
            )}

            {!isUnifiedSearch && (isSearchingNet || internetUnique.length > 0) && (
              <div>
                <div className="nd-nethead" style={sectionHead('#60a5fa')}>
                  <span>🌐 Бренды РФ и интернет</span>
                  {internetUnique.length > 0 && (
                    <span
                      style={{
                        fontSize: 8,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: 'rgba(59,130,246,0.12)',
                        color: '#60a5fa',
                        border: '1px solid rgba(59,130,246,0.18)',
                      }}
                    >
                      {internetUnique.length}
                    </span>
                  )}
                </div>
                {isSearchingNet && internetUnique.length === 0 && (
                  <div
                    style={{
                      fontSize: 10,
                      color: 'rgba(96,165,250,0.85)',
                      padding: '10px 12px',
                      background: 'rgba(59,130,246,0.06)',
                      borderRadius: 10,
                      border: '1px solid rgba(59,130,246,0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        border: '2px solid rgba(96,165,250,0.3)',
                        borderTop: '2px solid #60a5fa',
                        borderRadius: '50%',
                        display: 'inline-block',
                        animation: 'spin 0.8s linear infinite',
                      }}
                    />
                    🌐 Ищем российские бренды…
                  </div>
                )}
                {internetUnique.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {internetUnique.map((f) => (
                      <div
                        key={f.id}
                        className="nd-netrow"
                        style={{
                          ...rowStyle,
                          background: 'rgba(59,130,246,0.03)',
                          border: '1px solid rgba(59,130,246,0.10)',
                        }}
                      >
                        <span
                          className="nd-result-emoji"
                          style={{ fontSize: 18, width: 24, textAlign: 'center', flexShrink: 0 }}
                        >
                          🌐
                        </span>
                        <button
                          onClick={() => openPortion(f)}
                          role="button"
                          aria-label={`Добавить ${f.name}`}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            textAlign: 'left',
                            cursor: 'pointer',
                            color: '#fff',
                          }}
                        >
                          <div style={nameStyle}>{f.name}</div>
                          {f.brand ? (
                            <div
                              style={{
                                fontSize: 9,
                                color: 'rgba(255,255,255,0.6)',
                                marginTop: 2,
                                overflowWrap: 'anywhere',
                              }}
                            >
                              🏷 {f.brand}
                            </div>
                          ) : null}
                          {macros(f.kcal, f.protein, f.fat, f.carbs)}
                        </button>
                        <button
                          onClick={() => openPortion(f)}
                          aria-label="Указать порцию"
                          className="nd-addq"
                          style={{
                            ...addBtnStyle,
                            border: '1px solid rgba(59,130,246,0.18)',
                            background: 'rgba(59,130,246,0.08)',
                            color: '#60a5fa',
                          }}
                        >
                          ＋
                        </button>
                        {onDirectAdd && (
                          <button
                            onClick={() => directAddNow(f)}
                            title={`Сразу в ${mealType || 'дневник'} ${defaultPortionG(f)}г`}
                            aria-label="Сразу в дневник"
                            className="nd-addnow"
                            style={{
                              ...nowBtnStyle,
                              background: 'linear-gradient(135deg,#60a5fa,#3b82f6)',
                              color: '#fff',
                            }}
                          >
                            ⚡ {defaultPortionG(f)}г
                          </button>
                        )}
                        {favButton(f)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {showEmpty && (
              <div
                className="nd-noresult"
                style={{
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.55)',
                  textAlign: 'center',
                  padding: '16px 12px',
                  background: 'rgba(255,255,255,0.02)',
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.05)',
                }}
              >
                <div>Ничего не найдено по «{query}».</div>
                <div style={{ fontSize: 10, marginTop: 4, color: 'rgba(255,255,255,0.45)' }}>
                  Добавьте продукт один раз — дальше он находится поиском и сканером.
                </div>
                <button
                  onClick={() => openBase({ name: query })}
                  aria-label="Добавить найденное название в базу"
                  className="nd-base-empty"
                  style={{
                    width: '100%',
                    marginTop: 10,
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: 'none',
                    cursor: 'pointer',
                    background: 'linear-gradient(135deg,#8b5cf6,#6d28d9)',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: 12,
                    minHeight: 48,
                  }}
                >
                  ＋ Создать свой продукт «{query}»
                </button>
                <button
                  onClick={() => {
                    if (query && !customFoodName) onCustomFoodNameChange(query);
                    onToggleCustomFood();
                  }}
                  className="nd-base-quick"
                  style={{
                    width: '100%',
                    marginTop: 8,
                    padding: '10px 16px',
                    borderRadius: 12,
                    border: '1px solid rgba(255,255,255,0.10)',
                    background: 'rgba(255,255,255,0.04)',
                    color: 'rgba(255,255,255,0.7)',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                    minHeight: 44,
                  }}
                >
                  🍎 Быстро: только КБЖУ
                </button>
              </div>
            )}

            {/* Рецепт по тому же запросу: «борщ» ищется и среди блюд, а не
                только среди отдельных продуктов. */}
            {query.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  setRecipeQuery(query);
                  setRecipeOpen(true);
                }}
                aria-label="Искать рецепт"
                className="nd-recipe-search-link"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '12px 14px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  minHeight: 48,
                  background: 'rgba(245,158,11,0.08)',
                  border: '1px solid rgba(245,158,11,0.25)',
                  color: '#fbbf24',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                🍲 Искать рецепт «{query}» — с продуктами и КБЖУ
              </button>
            )}

            {/* Как в MyFitnessPal/FatSecret: из выдачи всегда можно уйти в свою базу или снять с этикетки. */}
            {!showEmpty && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => openBase({ name: query })}
                  aria-label="Добавить свой продукт в базу"
                  className="nd-base-link"
                  style={{
                    flex: '1 1 200px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '12px 14px',
                    borderRadius: 12,
                    cursor: 'pointer',
                    minHeight: 50,
                    background: 'rgba(139,92,246,0.07)',
                    border: '1px dashed rgba(139,92,246,0.35)',
                    color: '#c4b5fd',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  ➕ Не нашли нужное? Добавить в базу
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFoodSearchChange('');
                    onOpenLabelScan();
                  }}
                  aria-label="Снять КБЖУ с этикетки"
                  className="nd-label-from-search"
                  style={{
                    flex: '1 1 160px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '12px 14px',
                    borderRadius: 12,
                    cursor: 'pointer',
                    minHeight: 50,
                    background: 'rgba(0,230,138,0.07)',
                    border: '1px dashed rgba(0,230,138,0.3)',
                    color: '#00e68a',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  🏷 Снять КБЖУ с этикетки
                </button>
              </div>
            )}
          </div>
        )}

        <LabelNutritionPanel
          open={labelOpen}
          loading={labelLoading}
          progress={labelProgress}
          hint={labelHint}
          error={labelError}
          draft={labelDraft}
          rawText={labelRawText}
          barcodeLoading={labelBarcodeLoading}
          onCamera={onLabelCamera}
          onGallery={onLabelGallery}
          onClose={onCloseLabelScan}
          onFieldChange={onLabelFieldChange}
          onSaveToBase={onLabelSaveToBase}
          onAddToDiary={onLabelAddToDiary}
          onScanBarcode={onLabelBarcodeScan}
          onManualDraft={onOpenLabelManual}
        />

        {/* ── Инструменты и быстрые действия (когда поиск пуст) ── */}
        {!hasQuery && (
          <>
            <div className="nd-tools" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              <button
                type="button"
                onClick={onShowBarcode}
                aria-label="Штрих-код"
                style={{
                  padding: '12px 6px',
                  borderRadius: 14,
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  background: showBarcode
                    ? 'linear-gradient(135deg, rgba(0,230,138,0.18), rgba(0,200,160,0.08))'
                    : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${showBarcode ? 'rgba(0,230,138,0.3)' : 'rgba(255,255,255,0.06)'}`,
                  color: showBarcode ? '#00e68a' : 'rgba(255,255,255,0.85)',
                  minHeight: 84,
                  fontWeight: 700,
                }}
              >
                <span style={{ fontSize: 24 }}>📱</span>
                <span>Штрих-код</span>
              </button>
              <label
                onClick={handlePhotoTile}
                style={{
                  padding: '12px 6px',
                  borderRadius: 14,
                  fontSize: 11,
                  cursor: ocrFileLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  background: ocrFileLoading
                    ? 'linear-gradient(135deg, rgba(0,230,138,0.18), rgba(0,200,160,0.08))'
                    : 'rgba(139,92,246,0.06)',
                  border: `1px solid ${ocrFileLoading ? 'rgba(0,230,138,0.3)' : 'rgba(139,92,246,0.14)'}`,
                  color: ocrFileLoading ? '#00e68a' : 'rgba(255,255,255,0.9)',
                  minHeight: 84,
                  fontWeight: 700,
                  pointerEvents: ocrFileLoading ? 'none' : 'auto',
                }}
              >
                <input
                  ref={ocrFileRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0] as File | undefined;
                    e.currentTarget.value = '';
                    onOcrFile(f as any);
                  }}
                />
                <span style={{ fontSize: 24 }}>{ocrFileLoading ? '⏳' : '📸'}</span>
                <span>{ocrFileLoading ? 'Сканируем…' : 'Фото'}</span>
              </label>
              <button
                onClick={onShowOCR}
                aria-label="Текст"
                style={{
                  padding: '12px 6px',
                  borderRadius: 14,
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  background: showOCR
                    ? 'linear-gradient(135deg, rgba(59,130,246,0.18), rgba(59,130,246,0.08))'
                    : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${showOCR ? 'rgba(59,130,246,0.3)' : 'rgba(255,255,255,0.06)'}`,
                  color: showOCR ? '#60a5fa' : 'rgba(255,255,255,0.85)',
                  minHeight: 84,
                  fontWeight: 700,
                }}
              >
                <span style={{ fontSize: 24 }}>📋</span>
                <span>Словами</span>
              </button>
              <button
                type="button"
                onClick={labelOpen ? onCloseLabelScan : onOpenLabelScan}
                aria-label="КБЖУ с упаковки камерой"
                aria-expanded={labelOpen}
                className="nd-label-open"
                style={{
                  padding: '12px 6px',
                  borderRadius: 14,
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  background: labelOpen ? 'rgba(0,230,138,0.16)' : 'rgba(0,230,138,0.05)',
                  border: `1px solid ${labelOpen ? 'rgba(0,230,138,0.35)' : 'rgba(0,230,138,0.16)'}`,
                  color: labelOpen ? '#00e68a' : 'rgba(255,255,255,0.9)',
                  minHeight: 84,
                  fontWeight: 700,
                }}
              >
                <span style={{ fontSize: 24 }}>🏷</span>
                <span>С упаковки</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCardImportOpen(true)}
              className="nd-card-import-open"
              aria-label="Импорт карточки Ozon, Wildberries или сети"
              style={{
                width: '100%',
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 12,
                border: '1px dashed rgba(96,165,250,0.35)',
                background: 'rgba(96,165,250,0.06)',
                color: '#93c5fd',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              🏪 Импорт карточки Ozon / Wildberries / сети — вставить текст с КБЖУ
            </button>

            {below}

            {/* Каталог супермаркетов РФ и маркетплейсов в 1 тап */}
            <div
              className="nd-retail-browse"
              style={{
                padding: '10px 12px',
                borderRadius: 14,
                background: 'rgba(255,255,255,0.025)',
                border: '1px solid rgba(255,255,255,0.07)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>🏪 Магазины РФ и Ozon / WB</span>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>
                  {RU_RETAIL_FOODS.length} товаров офлайн
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label="Выбор магазина или маркетплейса"
                style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}
              >
                {(Object.keys(RU_RETAIL_STORES) as RuRetailStoreId[]).map((sid) => {
                  const st = RU_RETAIL_STORES[sid];
                  const active = browseStore === sid;
                  return (
                    <button
                      key={sid}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={st.label}
                      onClick={() => {
                        setBrowseStore(active ? null : sid);
                        setBrowseCat('all');
                      }}
                      style={{
                        minHeight: 44,
                        flex: '0 0 auto',
                        minWidth: 62,
                        padding: '6px 8px',
                        borderRadius: 10,
                        border: active ? `1px solid ${st.color}88` : '1px solid rgba(255,255,255,0.07)',
                        background: active ? `${st.color}1e` : 'rgba(255,255,255,0.03)',
                        color: active ? st.color : 'rgba(255,255,255,0.85)',
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 2,
                      }}
                    >
                      <span style={{ fontSize: 14 }}>{st.emoji}</span>
                      <span>{st.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              {browseStore && (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {(
                      [
                        ['all', 'Все'],
                        ['dairy', 'Молочка'],
                        ['protein', 'Мясо/Рыба'],
                        ['grain', 'Крупы'],
                        ['supplement', 'Спортпит'],
                        ['fast_food', 'Снеки'],
                      ] as const
                    ).map(([catId, label]) => {
                      const active = browseCat === catId;
                      return (
                        <button
                          key={catId}
                          type="button"
                          onClick={() => setBrowseCat(catId)}
                          style={{
                            minHeight: 44,
                            padding: '6px 10px',
                            borderRadius: 10,
                            border: active ? '1px solid rgba(0,230,138,0.45)' : '1px solid rgba(255,255,255,0.08)',
                            background: active ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.03)',
                            color: active ? '#00e68a' : 'rgba(255,255,255,0.75)',
                            fontSize: 11,
                            fontWeight: active ? 700 : 500,
                            cursor: 'pointer',
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
                    {browsedStoreItems.map((item) => {
                      const foodItem = withFoodSource(ruRetailToFoodItem(item), 'ru_retail');
                      return (
                        <div key={item.id} className="nd-netrow nd-ru-retail-row" style={rowStyle}>
                          <button
                            type="button"
                            onClick={() => openPortion(foodItem as any)}
                            aria-label={`Добавить ${item.name}`}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              textAlign: 'left',
                              cursor: 'pointer',
                              color: '#fff',
                            }}
                          >
                            <div style={nameStyle}>{item.name}</div>
                            <div style={{ ...metaStyle, fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>
                              <span>{item.brand}</span>
                              {item.packWeight ? <span>• {item.packWeight}</span> : null}
                              <span style={{ color: '#00e68a', fontWeight: 800 }}>{item.kcal} ккал</span>
                              <span style={{ color: '#60a5fa' }}>Б {item.protein}</span>
                              <span style={{ color: '#fbbf24' }}>Ж {item.fat}</span>
                              <span style={{ color: '#fb923c' }}>У {item.carbs}</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => openPortion(foodItem as any)}
                            aria-label="Указать порцию"
                            className="nd-addq"
                            style={addBtnStyle}
                          >
                            ＋
                          </button>
                          {onDirectAdd && (
                            <button
                              type="button"
                              onClick={() => directAddNow(foodItem)}
                              aria-label="Сразу в дневник"
                              className="nd-addnow"
                              style={nowBtnStyle}
                            >
                              ⚡ {defaultPortionG(foodItem)}г
                            </button>
                          )}
                          {favButton(foodItem as any)}
                        </div>
                      );
                    })}
                    {browsedStoreItems.length === 0 && (
                      <div
                        style={{
                          fontSize: 11,
                          color: 'rgba(255,255,255,0.5)',
                          padding: '8px 4px',
                          textAlign: 'center',
                        }}
                      >
                        Нет товаров в этой категории — выберите «Все» или воспользуйтесь поиском выше.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Рецепт — такой же способ внести еду, как продукт: в дневник
                уходят название блюда и КБЖУ каждого продукта, а не только итог. */}
            <button
              type="button"
              onClick={() => {
                setRecipeQuery('');
                setRecipeOpen(true);
              }}
              aria-label="Добавить рецепт в дневник"
              className="nd-recipe-cta"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 14,
                cursor: 'pointer',
                background: 'linear-gradient(135deg, rgba(245,158,11,0.16), rgba(234,88,12,0.06))',
                border: '1px solid rgba(245,158,11,0.32)',
                color: '#fff',
                textAlign: 'left',
                minHeight: 62,
              }}
            >
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: 'rgba(245,158,11,0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 18,
                  flexShrink: 0,
                }}
              >
                🍲
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: '#fbbf24' }}>
                  Добавить рецепт
                </span>
                <span style={{ display: 'block', fontSize: 9.5, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                  Блюдо целиком: продукты и КБЖУ каждого · база и «Мои рецепты»
                </span>
              </span>
              <span style={{ color: '#fbbf24', fontSize: 16, flexShrink: 0 }}>→</span>
            </button>

            {/* Главная точка входа в «свою базу»: не спрятана в разделе Кухня. */}
            <button
              type="button"
              onClick={() => openBase()}
              aria-label="Открыть добавление продукта в базу"
              className="nd-base-cta"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 14,
                cursor: 'pointer',
                background: 'linear-gradient(135deg, rgba(139,92,246,0.14), rgba(109,40,217,0.06))',
                border: '1px solid rgba(139,92,246,0.3)',
                color: '#fff',
                textAlign: 'left',
                minHeight: 62,
              }}
            >
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: 'rgba(139,92,246,0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 18,
                  flexShrink: 0,
                }}
              >
                ➕
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: '#c4b5fd' }}>
                  Добавить продукт в базу
                </span>
                <span style={{ display: 'block', fontSize: 9.5, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                  КБЖУ, марка, штрихкод — найдётся в поиске и сканере
                </span>
              </span>
              <span style={{ color: '#c4b5fd', fontSize: 16, flexShrink: 0 }}>→</span>
            </button>

            {/* Популярные запросы — чтобы пустой поиск не был пустым экраном */}
            {history.length === 0 && (
              <div className="nd-popular" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>Часто ищут:</span>
                {POPULAR_QUERIES.map((q) => (
                  <button
                    key={q}
                    onClick={() => onFoodSearchChange(q)}
                    aria-label={`Искать ${q}`}
                    className="nd-hist"
                    style={{
                      padding: '9px 13px',
                      borderRadius: 999,
                      fontSize: 11,
                      minHeight: 40,
                      background: 'rgba(0,230,138,0.06)',
                      border: '1px solid rgba(0,230,138,0.14)',
                      color: '#86efac',
                      cursor: 'pointer',
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {history.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>История:</span>
                {history.map((h) => (
                  <button
                    key={h}
                    onClick={() => onFoodSearchChange(h)}
                    className="nd-hist"
                    style={{
                      padding: '10px 14px',
                      borderRadius: 999,
                      fontSize: 11,
                      minHeight: 44,
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      color: 'rgba(255,255,255,0.75)',
                      cursor: 'pointer',
                    }}
                  >
                    {h}
                  </button>
                ))}
                <button
                  onClick={() => {
                    setHistory([]);
                    try {
                      localStorage.removeItem('he_search_history');
                    } catch {}
                  }}
                  aria-label="Очистить историю"
                  style={{
                    fontSize: 11,
                    color: 'rgba(255,255,255,0.5)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    minWidth: 44,
                    minHeight: 44,
                  }}
                >
                  ✕
                </button>
              </div>
            )}

            <button
              onClick={() => setShowQuickAdd((v) => !v)}
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: 12,
                border: `1px solid ${showQuickAdd ? 'rgba(0,230,138,0.25)' : 'rgba(255,255,255,0.06)'}`,
                background: showQuickAdd ? 'rgba(0,230,138,0.10)' : 'rgba(255,255,255,0.03)',
                color: showQuickAdd ? '#00e68a' : 'rgba(255,255,255,0.85)',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 15 }}>⚡</span>
              <span>Быстрое добавление</span>
              <span style={{ marginLeft: 'auto', fontSize: 10, opacity: 0.7 }}>{showQuickAdd ? '▲' : '▼'}</span>
            </button>
            {showQuickAdd && (
              <div
                style={{
                  padding: 10,
                  borderRadius: 14,
                  background: 'rgba(18,18,20,0.9)',
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <div className="nd-qtabs" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                  {[
                    { id: 'fav', label: '⭐ Избранное', count: favoriteFoods.length },
                    { id: 'recent', label: '🔍 Запросы', count: history.length },
                    { id: 'last', label: '🆕 Последние', count: lastAdded.length },
                    { id: 'presets', label: '📦 Наборы', count: mealPresets.length },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setQuickTab(tab.id as any)}
                      aria-pressed={quickTab === tab.id}
                      data-active={quickTab === tab.id}
                      className="nd-qtab"
                      style={{
                        flex: '1 1 auto',
                        padding: '9px 6px',
                        borderRadius: 10,
                        fontSize: 10,
                        fontWeight: quickTab === tab.id ? 700 : 500,
                        cursor: 'pointer',
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 3,
                        background: quickTab === tab.id ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.03)',
                        border: `1px solid ${quickTab === tab.id ? 'rgba(0,230,138,0.3)' : 'rgba(255,255,255,0.06)'}`,
                        color: quickTab === tab.id ? '#00e68a' : 'rgba(255,255,255,0.65)',
                      }}
                    >
                      {tab.label}
                      {tab.count > 0 && (
                        <span
                          style={{
                            background: quickTab === tab.id ? '#00e68a' : 'rgba(255,255,255,0.08)',
                            color: quickTab === tab.id ? '#000' : 'rgba(255,255,255,0.65)',
                            padding: '1px 5px',
                            borderRadius: 999,
                            fontSize: 9,
                            fontWeight: 700,
                          }}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                {quickTab === 'fav' &&
                  (favoriteFoods.length > 0 ? (
                    <div style={{ display: 'grid', gap: 6 }}>
                      {favoriteFoodsPer100.slice(0, 8).map((f) => (
                        <div
                          key={f.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'rgba(139,92,246,0.06)',
                            border: '1px solid rgba(139,92,246,0.12)',
                          }}
                        >
                          <span style={{ fontSize: 16, width: 24, textAlign: 'center' }}>
                            {CAT_MAP_EMOJI[f.category || 'other'] || '📦'}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, color: '#fff', overflowWrap: 'anywhere' }}>
                              {f.name}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                gap: 6,
                                fontSize: 9,
                                color: 'rgba(255,255,255,0.55)',
                                marginTop: 2,
                                flexWrap: 'wrap',
                              }}
                            >
                              <span style={{ color: '#00e68a', fontWeight: 700 }}>{f.kcal} ккал</span>
                              <span>Б{fmt(f.protein)}</span>
                              <span>Ж{fmt(f.fat)}</span>
                              <span>У{fmt(f.carbs)}</span>
                            </div>
                          </div>
                          <button
                            onClick={() => queueFood(f)}
                            aria-label="В очередь"
                            className="nd-favadd"
                            style={{
                              padding: '6px 12px',
                              borderRadius: 10,
                              border: 'none',
                              background: 'linear-gradient(135deg,#8b5cf6,#7c3aed)',
                              color: '#fff',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              minHeight: 44,
                              minWidth: 44,
                            }}
                          >
                            ＋
                          </button>
                          {onDirectAdd && (
                            <button
                              onClick={() => directAddNow(f)}
                              aria-label="Сразу в дневник"
                              className="nd-favnow"
                              style={{
                                padding: '6px 10px',
                                borderRadius: 10,
                                border: '1px solid rgba(0,230,138,0.2)',
                                background: 'rgba(0,230,138,0.08)',
                                color: '#00e68a',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                                minHeight: 44,
                                minWidth: 44,
                              }}
                            >
                              ⚡
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{ textAlign: 'center', padding: '14px', color: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    >
                      Нет избранного — добавляйте ⭐ из поиска
                    </div>
                  ))}
                {quickTab === 'recent' &&
                  (history.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {history.map((h) => {
                          const food = findFood(h);
                          return (
                            <button
                              key={h}
                              onClick={() => onFoodSearchChange(h)}
                              style={{
                                padding: '7px 12px',
                                borderRadius: 999,
                                fontSize: 10,
                                background: 'rgba(255,255,255,0.04)',
                                border: '1px solid rgba(255,255,255,0.06)',
                                color: 'rgba(255,255,255,0.75)',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <span>🕒</span> {h}
                              {food && (
                                <span
                                  style={{
                                    background: 'rgba(0,230,138,0.12)',
                                    color: '#00e68a',
                                    padding: '1px 6px',
                                    borderRadius: 999,
                                    fontSize: 9,
                                  }}
                                >
                                  ＋
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
                      <div style={{ display: 'grid', gap: 6 }}>
                        {history.slice(0, 4).map((h) => {
                          const f = findFood(h);
                          if (!f) return null;
                          return (
                            <div
                              key={h}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'rgba(255,255,255,0.02)',
                                border: '1px solid rgba(255,255,255,0.04)',
                              }}
                            >
                              <span style={{ fontSize: 14 }}>{CAT_MAP_EMOJI[f.category || 'other'] || '📦'}</span>
                              <span
                                style={{
                                  flex: 1,
                                  fontSize: 11,
                                  color: '#fff',
                                  fontWeight: 500,
                                  overflowWrap: 'anywhere',
                                }}
                              >
                                {f.name}
                              </span>
                              <button
                                onClick={() => queueFood(f)}
                                aria-label="В очередь"
                                className="nd-histadd"
                                style={{
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  background: 'rgba(255,255,255,0.06)',
                                  border: '1px solid rgba(255,255,255,0.08)',
                                  color: '#fff',
                                  fontSize: 11,
                                  cursor: 'pointer',
                                  minHeight: 44,
                                }}
                              >
                                ＋ В очередь
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{ textAlign: 'center', padding: '14px', color: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    >
                      История пуста — ваши поисковые запросы появятся здесь
                    </div>
                  ))}
                {quickTab === 'last' &&
                  (lastAdded.length > 0 ? (
                    <div style={{ display: 'grid', gap: 6 }}>
                      {lastAdded.map((it: any, idx: number) => (
                        <div
                          key={idx}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'rgba(0,230,138,0.05)',
                            border: '1px solid rgba(0,230,138,0.12)',
                          }}
                        >
                          <span style={{ fontSize: 16, width: 24, textAlign: 'center' }}>
                            {CAT_MAP_EMOJI[it.category || 'other'] || '📦'}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, color: '#fff', overflowWrap: 'anywhere' }}>
                              {it.name}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                gap: 6,
                                fontSize: 9,
                                color: 'rgba(255,255,255,0.5)',
                                marginTop: 2,
                              }}
                            >
                              <span style={{ color: '#00e68a', fontWeight: 700 }}>{it.kcal} ккал</span>
                              <span>{typeof it.qty === 'number' ? `${Math.round(it.qty)} г` : it.qty || '100 г'}</span>
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              // FIX button-audit: запись дневника хранит КБЖУ и
                              // микросы за ВСЮ порцию, а очередь ждёт значения на
                              // 100 г + qty. Без этого «200 г» из «Последних»
                              // попадали в очередь как 100 г, а правка порции
                              // удваивала калории. Переводим на 100 г и передаём
                              // реальную порцию, чтобы строка и макросы совпадали.
                              const gramsOf = (value: any): number => {
                                const n =
                                  typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(',', '.'));
                                return Number.isFinite(n) && n > 0 ? n : 0;
                              };
                              const qty = gramsOf(it.qty) || gramsOf(it.amount) || 100;
                              const per100 = (value: any) => ((Number(value) || 0) / qty) * 100;
                              const micros =
                                it.micros && typeof it.micros === 'object'
                                  ? Object.fromEntries(
                                      Object.entries(it.micros).map(([key, value]) => [key, per100(value)]),
                                    )
                                  : undefined;
                              queueFood(
                                {
                                  id: it.foodId || it.name,
                                  name: it.name,
                                  kcal: per100(it.kcal),
                                  protein: per100(it.p),
                                  fat: per100(it.f),
                                  carbs: per100(it.c),
                                  micros,
                                  category: it.category,
                                } as any,
                                qty,
                              );
                            }}
                            aria-label="Добавить последнее"
                            className="nd-lastadd"
                            style={{
                              padding: '6px 12px',
                              borderRadius: 10,
                              border: 'none',
                              background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
                              color: '#000',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              minHeight: 44,
                              minWidth: 44,
                            }}
                          >
                            ＋
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{ textAlign: 'center', padding: '14px', color: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    >
                      Нет последних — добавь еду в дневник
                    </div>
                  ))}
                {quickTab === 'presets' &&
                  (mealPresets.length > 0 ? (
                    <div style={{ display: 'grid', gap: 6 }}>
                      {mealPresets.map((p, i) => (
                        <div
                          key={i}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'rgba(0,230,138,0.05)',
                            border: '1px solid rgba(0,230,138,0.12)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 9,
                              background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 13,
                              flexShrink: 0,
                            }}
                          >
                            📦
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', overflowWrap: 'anywhere' }}>
                              {p.name}
                            </div>
                            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.55)' }}>
                              {p.items?.length || 0} продуктов •{' '}
                              {Math.round(
                                p.items?.reduce(
                                  (s: number, it: any) => s + (Number(it.kcal) || 0) * ((Number(it.qty) || 100) / 100),
                                  0,
                                ) || 0,
                              )}{' '}
                              ккал
                            </div>
                          </div>
                          {onDeleteMealPreset && (
                            <button
                              type="button"
                              onClick={() => onDeleteMealPreset(i)}
                              aria-label={`Удалить набор ${p.name}`}
                              title="Удалить набор"
                              className="nd-presetdel"
                              style={{
                                width: 44,
                                height: 44,
                                borderRadius: 10,
                                border: '1px solid rgba(239,68,68,0.2)',
                                background: 'rgba(239,68,68,0.08)',
                                color: '#f87171',
                                fontSize: 12,
                                cursor: 'pointer',
                                flexShrink: 0,
                              }}
                            >
                              🗑
                            </button>
                          )}
                          <button
                            onClick={() => onAddPreset(p.items)}
                            aria-label="Добавить набор"
                            className="nd-presetadd"
                            style={{
                              padding: '7px 14px',
                              borderRadius: 10,
                              border: 'none',
                              background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
                              color: '#000',
                              fontWeight: 700,
                              fontSize: 12,
                              cursor: 'pointer',
                              minHeight: 44,
                            }}
                          >
                            Добавить
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      style={{ textAlign: 'center', padding: '14px', color: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    >
                      Нет сохранённых наборов — собери продукты и сохрани как пресет
                    </div>
                  ))}
              </div>
            )}
          </>
        )}

        {/* Сырой текст — отдельная карточка, действие добавления прямо в ней */}
        {ocrText && !hasQuery && (
          <details
            className="nd-ocr-raw"
            open={rawTextOpen ?? parsedItems.length === 0}
            onToggle={(e) => setRawTextOpen((e.currentTarget as HTMLDetailsElement).open)}
            style={{
              padding: '10px 12px',
              borderRadius: 14,
              background: 'rgba(59,130,246,0.05)',
              border: '1px solid rgba(59,130,246,0.16)',
              fontSize: 12,
            }}
          >
            <summary
              style={{
                cursor: 'pointer',
                color: 'rgba(255,255,255,0.85)',
                fontSize: 11,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              🧾 Текст со скриншота
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: 'rgba(59,130,246,0.14)',
                  color: '#93c5fd',
                }}
              >
                {ocrText.split(/\r?\n/).filter((l) => l.trim()).length} стр. · {ocrText.length} симв.
              </span>
            </summary>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                marginTop: 8,
                marginBottom: 8,
                padding: 10,
                borderRadius: 10,
                background: '#141417',
                color: 'rgba(255,255,255,0.72)',
                fontSize: 11,
                lineHeight: 1.45,
                maxHeight: 160,
                overflowY: 'auto',
                border: '1px solid rgba(255,255,255,0.05)',
              }}
            >
              {ocrText.slice(0, 1500)}
            </pre>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                onClick={async () => {
                  const outcome = await copyOrShareText(ocrText, 'Текст OCR');
                  if (outcome === 'copied') onToast?.('📋 Текст OCR скопирован');
                  else if (outcome === 'shared') onToast?.('📋 Текст OCR отправлен');
                  else onToast?.('❌ Не удалось скопировать текст');
                }}
                aria-label="Копировать текст"
                style={{
                  flex: 1,
                  minWidth: 100,
                  padding: '10px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.08)',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.75)',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 44,
                }}
              >
                📋 Копировать
              </button>
              <button
                onClick={onOcrSubmit}
                aria-label="Разобрать заново"
                style={{
                  flex: 1,
                  minWidth: 100,
                  padding: '10px',
                  borderRadius: 10,
                  border: '1px solid rgba(59,130,246,0.22)',
                  background: 'rgba(59,130,246,0.08)',
                  color: '#93c5fd',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 44,
                }}
              >
                🔁 Разобрать
              </button>
              <button
                onClick={onSaveItems}
                disabled={parsedItems.length === 0}
                aria-label="Добавить в дневник"
                style={{
                  flex: 1.4,
                  minWidth: 110,
                  padding: '10px',
                  borderRadius: 10,
                  border: 'none',
                  background: parsedItems.length ? 'linear-gradient(135deg,#00e68a,#00c8a0)' : 'rgba(255,255,255,0.06)',
                  color: parsedItems.length ? '#000' : 'rgba(255,255,255,0.4)',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: parsedItems.length ? 'pointer' : 'not-allowed',
                  minHeight: 44,
                }}
              >
                ➕ Добавить
              </button>
            </div>
          </details>
        )}

        {/* Своя еда — всегда доступна внизу */}
        <button
          onClick={onToggleCustomFood}
          aria-label="Своя еда"
          className="nd-cfood-toggle"
          style={{
            width: '100%',
            padding: '11px',
            borderRadius: 12,
            fontSize: 12,
            cursor: 'pointer',
            background: showCustomFood ? 'rgba(139,92,246,0.12)' : 'rgba(255,255,255,0.03)',
            border: `1px solid ${showCustomFood ? 'rgba(139,92,246,0.25)' : 'rgba(255,255,255,0.06)'}`,
            color: showCustomFood ? '#a78bfa' : 'rgba(255,255,255,0.85)',
            minHeight: 46,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(139,92,246,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
            }}
          >
            🍎
          </span>
          {showCustomFood ? '✕ Скрыть' : 'Своя еда (ввести вручную)'}
        </button>

        {showCustomFood && (
          <div
            className="nd-cfood-panel"
            style={{ padding: 12, borderRadius: 14, background: '#202023', border: '1px solid rgba(139,92,246,0.15)' }}
          >
            <input
              value={customFoodName}
              onChange={(e) => onCustomFoodNameChange(e.target.value)}
              placeholder="Название"
              aria-label="Название своей еды"
              className="nd-cfood-name"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                background: '#18181b',
                border: '1px solid rgba(255,255,255,0.06)',
                color: '#fff',
                fontSize: 16,
                marginBottom: 8,
                boxSizing: 'border-box',
                minHeight: 48,
              }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {[
                { l: 'Ккал', v: customFoodKcal, f: 'customFoodKcal' },
                { l: 'Белки', v: customFoodP, f: 'customFoodP' },
                { l: 'Жиры', v: customFoodF, f: 'customFoodF' },
                { l: 'Угл.', v: customFoodC, f: 'customFoodC' },
              ].map((x, i) => (
                <div key={i}>
                  <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', marginBottom: 2, display: 'block' }}>
                    {x.l}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={x.v}
                    onChange={(e) => onCustomFoodFieldChange(x.f, e.target.value)}
                    aria-label={x.l}
                    className="nd-cfood-num"
                    style={{
                      width: '100%',
                      padding: '8px',
                      borderRadius: 8,
                      background: '#18181b',
                      border: '1px solid rgba(255,255,255,0.06)',
                      color: '#fff',
                      fontSize: 16,
                      boxSizing: 'border-box',
                      minHeight: 44,
                    }}
                  />
                </div>
              ))}
            </div>
            {(() => {
              const pVal = parseFloat(String(customFoodP || 0).replace(',', '.')) || 0;
              const fVal = parseFloat(String(customFoodF || 0).replace(',', '.')) || 0;
              const cVal = parseFloat(String(customFoodC || 0).replace(',', '.')) || 0;
              const autoKcal = Math.round(pVal * 4 + fVal * 9 + cVal * 4);
              const rawKcal = parseFloat(String(customFoodKcal || '').replace(',', '.'));
              const effectiveKcal = Number.isFinite(rawKcal) && rawKcal > 0 ? Math.round(rawKcal) : autoKcal;
              return (
                <>
                  {(!Number.isFinite(rawKcal) || rawKcal <= 0) && autoKcal > 0 && (
                    <div style={{ fontSize: 10, color: '#93c5fd', marginTop: 6 }}>
                      Расчёт по БЖУ: <b>{autoKcal} ккал</b> на 100 г
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <button
                      onClick={onAddCustomFood}
                      aria-label="Добавить свою еду"
                      className="nd-cfood-add"
                      style={{
                        flex: 1,
                        padding: '10px',
                        borderRadius: 10,
                        border: 'none',
                        cursor: 'pointer',
                        background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
                        color: '#000',
                        fontWeight: 700,
                        fontSize: 12,
                        minHeight: 48,
                      }}
                    >
                      + Добавить
                    </button>
                    {onDirectAdd && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!customFoodName.trim() && effectiveKcal <= 0) return;
                          onDirectAdd(
                            {
                              id: `custom-quick-${Date.now()}`,
                              name: customFoodName.trim() || 'Своя еда',
                              kcal: effectiveKcal,
                              protein: pVal,
                              fat: fVal,
                              carbs: cVal,
                              category: 'custom',
                            } as FoodItemLike,
                            100,
                          );
                        }}
                        aria-label="Сразу в дневник 100г"
                        className="nd-cfood-direct"
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: '1px solid rgba(59,130,246,0.28)',
                          cursor: 'pointer',
                          background: 'rgba(59,130,246,0.14)',
                          color: '#93c5fd',
                          fontWeight: 700,
                          fontSize: 12,
                          minHeight: 48,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ⚡ Сразу
                      </button>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>

      {showBarcode && (
        <BarcodeScanner
          onProductFound={onBarcodeProduct}
          onClose={onCloseBarcode}
          // «＋ В очередь»: продукт сразу в очередь дневника с порцией из карточки,
          // сканер остаётся открытым — второй товар без повторного входа.
          onQuickAdd={(product, grams) =>
            queueFood(withFoodSource(productToFoodItem(product), 'barcode') as any, grams ?? 100)
          }
          // «Указать вес…» открывает «Сколько грамм?» вместо молчаливых 100 г.
          onPortionRequest={(product) => {
            onCloseBarcode();
            openPortion(withFoodSource(productToFoodItem(product), 'barcode') as any);
          }}
          onLabelScan={() => {
            onCloseBarcode();
            onOpenLabelScan();
          }}
        />
      )}

      {/* Импорт карточки Ozon/WB/сети: пользователь вставляет текст с КБЖУ,
          парсер извлекает значения и пересчитывает «на порцию» → «на 100 г». */}
      {cardImportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Импорт карточки товара"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 520,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 12,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              invalidateCardParse();
              setCardImportOpen(false);
            }
          }}
        >
          <div
            className="nd-card-import"
            style={{
              width: '100%',
              maxWidth: 480,
              maxHeight: '88dvh',
              overflowY: 'auto',
              padding: 16,
              borderRadius: 18,
              background: '#18181b',
              border: '1px solid rgba(255,255,255,0.1)',
              color: '#fff',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>
              🏪 Импорт карточки Ozon / Wildberries / сети
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', lineHeight: 1.4, marginBottom: 10 }}>
              Вставьте описание товара или фрагмент «Пищевая ценность…» (можно скопировать текст карточки/этикетки).
              Парсер найдёт КБЖУ, массу и пересчитает «на порцию» в «на 100 г».{' '}
              {isFoodCatalogRemoteConfigured()
                ? 'Текст отправляется на сервер разбора карточки; если он недоступен — разбор идёт локально.'
                : 'Разбор локальный: ничего не отправляется в сеть.'}
            </div>
            <textarea
              value={cardText}
              onChange={(e) => {
                const value = e.target.value;
                // Черновик привязан к старому тексту: после правки нужен новый
                // «Разобрать», иначе «＋ В очередь» добавит устаревшие КБЖУ.
                // Заодно отменяем опоздавший edge-ответ на старый текст.
                cardTextRef.current = value;
                invalidateCardParse();
                setCardText(value);
                setCardDraft(null);
                setCardError('');
              }}
              aria-label="Текст карточки товара"
              rows={6}
              placeholder="Например: Творог Савушкин 5%, масса нетто 200 г. Пищевая ценность на 100 г: белки 16 г, жиры 5 г, углеводы 3 г, 121 ккал."
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: 10,
                borderRadius: 12,
                background: '#202023',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#fff',
                fontSize: 16,
                minHeight: 120,
                resize: 'vertical',
              }}
            />
            {cardError && (
              <div role="alert" style={{ marginTop: 8, fontSize: 11, color: '#fca5a5' }}>
                {cardError}
              </div>
            )}
            {cardDraft && (
              <div
                style={{
                  marginTop: 10,
                  padding: 10,
                  borderRadius: 12,
                  background: 'rgba(0,230,138,0.06)',
                  border: '1px solid rgba(0,230,138,0.18)',
                  fontSize: 11,
                  lineHeight: 1.45,
                }}
              >
                <div style={{ fontWeight: 800 }}>{cardDraft.name}</div>
                {cardDraft.brand ? <div style={{ color: 'rgba(255,255,255,0.6)' }}>{cardDraft.brand}</div> : null}
                <div style={{ marginTop: 3, color: cardDraft.ok ? '#86efac' : '#fca5a5' }}>
                  На 100 г: {cardNum(cardDraft.partialPer100.kcal, 0)} ккал · Б{' '}
                  {cardNum(cardDraft.partialPer100.protein)} · Ж {cardNum(cardDraft.partialPer100.fat)} · У{' '}
                  {cardNum(cardDraft.partialPer100.carbs)}
                  {cardDraft.servingG ? ` · порция ${cardDraft.servingG} г` : ''}
                  {cardDraft.packG ? ` · упаковка ${cardDraft.packG} г` : ''}
                </div>
                {cardDraft.warnings.length > 0 && (
                  <div style={{ marginTop: 4, fontSize: 10, color: '#fbbf24' }}>{cardDraft.warnings.join(' · ')}</div>
                )}
                <div style={{ marginTop: 4, fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>
                  Источник: карточка магазина · проверьте по этикетке перед сохранением
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                type="button"
                onClick={() => {
                  invalidateCardParse();
                  setCardImportOpen(false);
                  setCardDraft(null);
                  setCardError('');
                }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.8)',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                Закрыть
              </button>
              <button
                type="button"
                onClick={parseCard}
                disabled={cardParsing}
                aria-busy={cardParsing || undefined}
                aria-label="Разобрать карточку"
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 12,
                  border: '1px solid rgba(59,130,246,0.35)',
                  background: 'rgba(59,130,246,0.14)',
                  color: '#93c5fd',
                  fontSize: 12,
                  fontWeight: 700,
                  opacity: cardParsing ? 0.7 : 1,
                  cursor: cardParsing ? 'wait' : 'pointer',
                }}
              >
                {cardParsing ? 'Разбираю…' : 'Разобрать'}
              </button>
              <button
                type="button"
                onClick={addCardDraft}
                disabled={!cardDraft?.ok}
                aria-label="Добавить из карточки в очередь"
                style={{
                  flex: 1.2,
                  minHeight: 44,
                  borderRadius: 12,
                  border: 'none',
                  background: cardDraft?.ok ? 'linear-gradient(135deg,#00e68a,#00c8a0)' : 'rgba(255,255,255,0.06)',
                  color: cardDraft?.ok ? '#000' : 'rgba(255,255,255,0.4)',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                ＋ В очередь
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Порция: продукт из поиска → граммы → очередь/дневник */}
      <PortionSheet
        open={!!portionFood}
        food={portionFood}
        mealType={mealType || undefined}
        onClose={() => setPortionFood(null)}
        onAddToQueue={(food, grams) => queueFood(food, grams)}
        onAddDirect={onDirectAdd ? (food, grams) => onDirectAdd(food as FoodItemLike, grams) : undefined}
        onAddToBase={(food) => openBase(food)}
      />

      {/* Новая запись в собственной базе продуктов */}
      <AddToBaseModal
        open={baseOpen}
        initial={baseInitial}
        onClose={() => {
          setBaseOpen(false);
          setBaseInitial(null);
        }}
      />

      <input ref={ocrCameraRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={() => {}} />

      {/* ── Нижняя строка добавления: один раз и навсегда внизу листа ── */}
      {parsedItems.length > 0 && (
        <div
          className="nd-ocr-actions"
          style={{
            position: 'sticky',
            bottom:
              'var(--tabbar-lift, calc(var(--nav-height, 76px) + max(env(safe-area-inset-bottom, 0px), 28px) + 18px))',
            zIndex: 22,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 12px calc(8px + max(env(safe-area-inset-bottom, 0px), 12px))',
            background: 'linear-gradient(180deg, rgba(24,24,27,0.98), #18181b)',
            borderTop: '1px solid rgba(0,230,138,0.18)',
            boxShadow: '0 -6px 20px rgba(0,0,0,0.35)',
          }}
        >
          <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: '#00e68a', fontVariantNumeric: 'tabular-nums' }}>
              {queueKcal} ккал
            </span>
            <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.55)' }}>
              {parsedItems.length} поз. · {mealType || 'без приёма'}
            </span>
          </div>
          <button
            onClick={onSaveItems}
            aria-label="Сохранить"
            className="nd-ocr-add"
            style={{
              flex: 1,
              padding: '12px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
              color: '#000',
              fontWeight: 800,
              fontSize: 13,
              minHeight: 48,
              boxShadow: '0 4px 16px rgba(0,230,138,0.22)',
            }}
          >
            💾 Добавить {parsedItems.length} поз. в дневник
          </button>
        </div>
      )}
      {/* Выбор рецепта: блюдо целиком с продуктами и КБЖУ каждого */}
      <RecipePickerPanel
        open={recipeOpen}
        onClose={() => setRecipeOpen(false)}
        mealType={mealType}
        initialQuery={recipeQuery}
        onAdd={(recipe, servings, custom) => {
          onAddRecipe?.(recipe, servings, custom);
          setRecipeOpen(false);
        }}
      />
    </div>
  );
};
