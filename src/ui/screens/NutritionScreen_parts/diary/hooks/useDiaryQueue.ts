import { useState, useCallback, useRef } from 'react';
import { type OFFProduct, productToFoodItem } from '../../../../../engines/openfoodfacts.engine';
import {
  fillMissingMicros,
  parseNutritionText,
  quantityToGrams,
  findFood,
} from '../../../../../engines/nutrition-ocr-parser';
import { processUploadedFile } from '../../../../../core/ocr-engine';
import { isFoodVisionAvailable, recognizeFoodOrLabel } from '../../../../../engines/food-vision.engine';
import { isCapacitorNative, isDesktopApp } from '../../../../../core/app-platform';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import { addFiberMicros } from '../../../../../core/nutrition-micros';
import { type DiaryItem, type FoodItemLike } from '../../types';
import { readProgramRestrictions, summarizeImportChecks } from '../diary-import-guards';
import { useLabelScan } from './useLabelScan';
import { buildRecipeDiaryEntry, recipeMicros, scaleDiaryRecipeMeta } from '../recipe-to-diary';
import { clampItemGrams, MAX_ITEM_GRAMS, MIN_ITEM_GRAMS } from '../portion-limits';
import { stampDiaryItem } from '../diary-item-stamp';
import { DIARY_SAVE_FAILED_TOAST } from '../diary-save-toast';
import type { Recipe } from '../../../../../engines/nutrition-periodization.engine';
import type { CustomFoodEntry } from '../../../../../engines/meal-custom-food';

import type { DiaryConfirmFn } from './useDiaryDayOps';

/**
 * Штрихкод продукта из выдачи: явное поле `barcode` (его теперь отдаёт
 * productToFoodItem), иначе id, если он сам является GTIN. Без этого быстрый
 * «＋» терял единственный стабильный ключ товара из сети — в FOOD_DB его нет,
 * а имя меняется между упаковками.
 */
const foodBarcode = (food: FoodItemLike): string | undefined => {
  const explicit = String((food as any).barcode ?? '').trim();
  if (explicit) return explicit;
  const id = String((food as any).id ?? '').trim();
  return /^\d{8,14}$/.test(id) ? id : undefined;
};

/**
 * Микросы на 100 г → на фактическую порцию. В очереди микросы хранятся уже за
 * порцию (как их заполняет fillMissingMicros), поэтому масштаб применяется при
 * постановке, а не при сохранении — иначе скан на 60 г считался бы дважды.
 */
const scaleMicros = (
  micros: Record<string, number> | undefined,
  factor: number,
): Record<string, number> | undefined => {
  if (!micros) return undefined;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(micros)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      out[key] = Math.round(value * factor * 100) / 100;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

export interface DiaryOcrTimeouts {
  raceMs: number;
  backupMs: number;
  hardMs: number;
}

/**
 * Таймауты гонки распознавания фото в дневнике:
 * web — серверный OCR + офлайн-фолбэк (как раньше 45/50/55с);
 * APK — локальный tesseract (120/130/140с);
 * Windows desktop — тот же локальный tesseract без серверных ./api (150/160/170с).
 */
export function diaryOcrTimeouts(platform: 'web' | 'native' | 'desktop'): DiaryOcrTimeouts {
  if (platform === 'native') return { raceMs: 120_000, backupMs: 130_000, hardMs: 140_000 };
  if (platform === 'desktop') return { raceMs: 150_000, backupMs: 160_000, hardMs: 170_000 };
  return { raceMs: 45_000, backupMs: 50_000, hardMs: 55_000 };
}

export function useDiaryQueue({
  diaryData,
  selectedDate,
  mealType,
  usdaFoods,
  saveDiary,
  showToast,
  bumpRefresh,
  setShowBarcode,
  requestConfirm,
}: {
  diaryData: Record<string, any>;
  selectedDate: string;
  mealType: string;
  usdaFoods: FoodItemLike[];
  saveDiary: (data: any) => boolean;
  showToast: (msg: string) => void;
  bumpRefresh: () => void;
  setShowBarcode: (v: boolean) => void;
  requestConfirm?: DiaryConfirmFn;
}) {
  const [ocrText, setOcrText] = useState('');
  const [parsedItems, setParsedItems] = useState<DiaryItem[]>([]);
  const [ocrError, setOcrError] = useState('');
  const [ocrHint, setOcrHint] = useState('');
  const [ocrFileLoading, setOcrFileLoading] = useState(false);
  /** 0..1 — прогресс распознавания скриншота (как у анализов), не «бегущий» текст. */
  const [ocrProgress, setOcrProgress] = useState(0);
  // Счётчик запросов распознавания: пока пользователь грузит второе фото,
  // ответ по первому не должен перетирать очередь (AI-путь идёт до 2 минут).
  const ocrRequestRef = useRef(0);
  const [showCustomFood, setShowCustomFood] = useState(false);
  const [customFoodName, setCustomFoodName] = useState('');
  const [customFoodKcal, setCustomFoodKcal] = useState('100');
  const [customFoodP, setCustomFoodP] = useState('10');
  const [customFoodF, setCustomFoodF] = useState('5');
  const [customFoodC, setCustomFoodC] = useState('10');

  const addFoodFromDB = useCallback(
    (food: FoodItemLike, qty = 100) => {
      const grams = Math.max(MIN_ITEM_GRAMS, Math.min(MAX_ITEM_GRAMS, Math.round(Number(qty) || 100)));
      setParsedItems((prev) => [
        ...prev,
        {
          name: food.name,
          kcal: food.kcal,
          p: food.protein,
          f: food.fat,
          c: food.carbs,
          qty: grams,
          category: food.category || 'other',
          foodId: String((food as any).id || '') || undefined,
          barcode: foodBarcode(food),
          source: 'db',
          micros: addFiberMicros(scaleMicros((food as any).micros, grams / 100), food as any, grams),
        },
      ]);
      // Поиск НЕ сбрасываем: иначе после каждого «＋» список результатов
      // схлопывается и приходится искать заново — добавить несколько
      // продуктов подряд становится невозможно.
      try {
        // FIX (аудит NUT-27): добавление из поиска больше НЕ перезаписывает
        // «Избранное» (лимит 12 вытеснял явные звёзды). Избранное — только по ⭐;
        // «Частое» считается из дневника, снимок для сети сохраняет toggleFavorite.
        bumpRefresh();
      } catch {}
    },
    [bumpRefresh],
  );

  /**
   * Рецепт → очередь дневника. Одна позиция «блюдо целиком» с составом:
   * название, общее КБЖУ и КБЖУ каждого продукта (recipe.components).
   */
  const addRecipeToQueue = useCallback(
    (recipe: Recipe, servings = 1, custom = false) => {
      const entry = buildRecipeDiaryEntry(recipe, { servings, custom });
      setParsedItems((prev) => [...prev, entry]);
      bumpRefresh();
      // FIX button-audit: кнопка панели теперь «В очередь» — тост говорит, что
      // рецепт ещё надо проверить и сохранить, а не «уже в дневнике».
      showToast(
        `🍲 ${entry.name} добавлено в очередь — проверьте и сохраните (${entry.recipe?.components.length || 0} прод.)`,
      );
    },
    [bumpRefresh, showToast],
  );

  /** Продукт, распознанный с упаковки, — в очередь дневника (100 г). */
  const addCustomEntryToQueue = useCallback(
    (entry: CustomFoodEntry) => {
      const micros: Record<string, number> = {};
      const microMap: Array<[string, number | undefined]> = [
        ['sodium_mg', entry.sodium_mg],
        ['potassium_mg', entry.potassium_mg],
        ['magnesium_mg', entry.magnesium_mg],
        ['calcium_mg', entry.calcium_mg],
        ['phosphorus_mg', entry.phosphorus_mg],
        ['zinc_mg', entry.zinc_mg],
        ['iron_mg', entry.iron_mg],
        ['selenium_mcg', entry.selenium_mcg],
        ['vitamin_a_mcg', entry.vitamin_a_mcg],
        ['vitamin_c_mg', entry.vitamin_c_mg],
        ['vitamin_d_mcg', entry.vitamin_d_mcg],
        ['vitamin_e_mg', entry.vitamin_e_mg],
        ['vitamin_k_mcg', entry.vitamin_k_mcg],
        ['vitamin_b12_mcg', entry.vitamin_b12_mcg],
        ['fiber_g', entry.fiber],
      ];
      for (const [key, value] of microMap) {
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) micros[key] = value;
      }
      setParsedItems((prev) => [
        ...prev,
        {
          name: entry.name,
          kcal: entry.kcal,
          p: entry.protein,
          f: entry.fat,
          c: entry.carbs,
          qty: 100,
          category: entry.category,
          foodId: entry.id,
          barcode: entry.barcode,
          source: 'label_photo',
          micros: Object.keys(micros).length > 0 ? micros : undefined,
          confidence: 0.95,
        },
      ]);
      bumpRefresh();
    },
    [bumpRefresh],
  );

  const labelScan = useLabelScan({ showToast, onAddToQueue: addCustomEntryToQueue });

  const handleDirectAdd = useCallback(
    (food: FoodItemLike, qty = 100) => {
      const grams = Math.max(MIN_ITEM_GRAMS, Math.min(2000, Math.round(Number(qty) || 100)));
      const factor = grams / 100;
      const data = { ...diaryData };
      // FIX button-audit: push в массив из diaryData мутировал состояние на
      // месте — при провале записи позиция всё равно появлялась, а повтор давал дубль.
      const day = data[selectedDate]
        ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
        : { meals: {} as Record<string, any[]> };
      const mt = mealType || 'Перекус';
      day.meals[mt] = [...(day.meals[mt] || [])];
      day.meals[mt].push(
        stampDiaryItem(
          {
            name: food.name,
            qty: grams,
            kcal: Math.round((food.kcal || 0) * factor),
            p: Math.round((food.protein || 0) * factor * 10) / 10,
            f: Math.round((food.fat || 0) * factor * 10) / 10,
            c: Math.round((food.carbs || 0) * factor * 10) / 10,
            category: food.category,
            foodId: (food as any).id,
            barcode: foodBarcode(food),
            micros: addFiberMicros(scaleMicros((food as any).micros, factor), food as any, grams),
          },
          { source: 'db' },
        ),
      );
      data[selectedDate] = day;
      // FIX button-audit: без подтверждения записи не показываем «добавлено» —
      // при quota позиция остаётся только в памяти и после перезагрузки исчезнет.
      if (saveDiary(data) === false) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return;
      }
      // Сверка с действующими ограничениями программы: дневник — факт, поэтому
      // предупреждаем, а не отказываем (тихий отказ съел бы реальную еду).
      const summary = summarizeImportChecks(
        [{ name: food.name, foodId: (food as any).id, category: food.category }],
        readProgramRestrictions(),
      );
      showToast(summary.text || `⚡ ${food.name} → ${mt} ${grams}г`);
    },
    [diaryData, selectedDate, mealType, saveDiary, showToast],
  );

  const handleBarcodeProduct = useCallback(
    (product: OFFProduct, grams = 100) => {
      setShowBarcode(false);
      const qty = Math.max(MIN_ITEM_GRAMS, Math.min(MAX_ITEM_GRAMS, Math.round(Number(grams) || 100)));
      const item = productToFoodItem(product);
      // Сканер уже кладёт в shared-базу, но очередь — вторая точка входа
      // (страховка: продукт из кэша/поиска тоже должен расходиться по устройствам).
      try {
        import('../../../../../engines/food-barcode-catalog.engine')
          .then((m) => {
            try {
              void m.saveSharedBarcode(product);
            } catch {
              /* ignore */
            }
          })
          .catch(() => {});
      } catch {
        /* ignore */
      }
      // Штрихкод — единственный стабильный идентификатор товара из сети: в FOOD_DB
      // его нет, а имя меняется («Творог 5%» / «Творог 5%, 200г»). Без него запись
      // нельзя было ни найти, ни дедуплицировать при повторном сканировании.
      setParsedItems((prev) => [
        ...prev,
        {
          name: item.name,
          kcal: item.kcal,
          p: item.protein,
          f: item.fat,
          c: item.carbs,
          qty,
          category: (item as any).category || 'other',
          foodId: (item as any).id,
          barcode: product.barcode,
          source: 'barcode',
          micros: addFiberMicros(scaleMicros(item.micros, qty / 100), item as any, qty),
          confidence: 1,
        },
      ]);
      // Товар из сети почти всегда без id в FOOD_DB → сверка идёт по названию.
      const summary = summarizeImportChecks(
        [{ name: item.name, foodId: (item as any).id, category: (item as any).category }],
        readProgramRestrictions(),
      );
      showToast(summary.text || `📷 ${item.name} → очередь (${qty} г)`);
    },
    [setShowBarcode, showToast],
  );

  const convertOCRItems = useCallback(
    (
      meals: {
        mealType: string;
        items: Array<{
          name: string;
          qty: string;
          qtyGrams?: number;
          kcal: number;
          p: number;
          f: number;
          c: number;
          category?: string;
          foodId?: string;
          micros?: Record<string, number>;
          confidence?: number;
        }>;
      }[],
      usdaFallback?: FoodItemLike[],
      source: 'ocr' | 'voice' = 'ocr',
    ) => {
      return meals
        .flatMap((m) =>
          m.items.map((item) => {
            // Русская упаковка/меню пишут порцию словом: «1 стакан», «2 шт», «1 ст. л.».
            // Наивный парсинг первого числа давал 1 шт → флор 10 г вместо ~240 г:
            // позиция молча уезжала в КБЖУ на порядок. Канон порций — тот же,
            // что у nutrition-ocr-parser при разборе текста.
            const catalogFood = findFood(item.name) as any;
            const grams = item.qtyGrams ?? (item.qty ? quantityToGrams(item.qty, catalogFood) : 100);
            const qty = Math.max(MIN_ITEM_GRAMS, Math.round(grams || 100));
            let result: DiaryItem = {
              name: item.name || m.mealType || 'Блюдо',
              kcal: Math.round(item.kcal) || 0,
              p: Math.round((item.p || 0) * 10) / 10,
              f: Math.round((item.f || 0) * 10) / 10,
              c: Math.round((item.c || 0) * 10) / 10,
              qty,
              category: item.category,
              foodId: item.foodId,
              micros: item.micros,
              confidence: item.confidence,
              source,
            };
            if (result.foodId == null && catalogFood?.id) result.foodId = catalogFood.id;
            if (!result.category && catalogFood?.category) result.category = catalogFood.category;
            // USDA is only an identity/category fallback. Keep the actual values
            // captured in the screenshot instead of replacing them with another item.
            if (!result.foodId && usdaFallback?.length) {
              const usdaMatch = findFood(item.name, usdaFallback as any);
              if (usdaMatch) {
                result.foodId = (usdaMatch as any).id || result.foodId;
                result.category = (usdaMatch as any).category || result.category;
              }
            }
            return result;
            // Unknown catalogue matches remain editable in the queue. Confidence is
            // a review hint, not a reason to silently discard a recognized food row.
          }),
        )
        .filter((item) => Boolean(item.name.trim()) && (item.kcal > 0 || item.p > 0 || item.f > 0 || item.c > 0));
    },
    [],
  );

  const fillQueuedMicros = useCallback(
    () =>
      setParsedItems((prev) =>
        prev.map((item) => ({ ...item, micros: fillMissingMicros(item.name, Number(item.qty) || 100, item.micros) })),
      ),
    [],
  );

  /**
   * Голосовые позиции → очередь дневника (источник `voice`, чтобы в приёме
   * пищи было видно «🎤 голос»). Голос добавляет, а не заменяет очередь:
   * несколько фраз подряд и ручной поиск сосуществуют.
   */
  const convertVoiceMeals = useCallback(
    (meals: Parameters<typeof convertOCRItems>[0]) => convertOCRItems(meals, usdaFoods, 'voice'),
    [convertOCRItems, usdaFoods],
  );

  const appendParsedItems = useCallback((items: DiaryItem[]) => {
    if (!items.length) return;
    setParsedItems((prev) => [...prev, ...items]);
  }, []);

  const handleOcrFileUpload = useCallback(
    async (file: File) => {
      if (!file) {
        setOcrError('Файл не выбран. Попробуйте ещё раз.');
        setOcrFileLoading(false);
        return;
      }
      const requestId = ++ocrRequestRef.current;
      setOcrFileLoading(true);
      setOcrError('');
      setOcrProgress(0);
      setOcrHint(
        `⏳ Файл выбран: ${(file as any)?.size ? (file.size / 1024 / 1024).toFixed(2) + ' МБ' : '…'} — загружаем…`,
      );
      if ((file as any)?.size > 15 * 1024 * 1024) {
        setOcrFileLoading(false);
        setOcrError('Фото больше 15 МБ. Сделайте скриншот экрана или уменьшите изображение и повторите.');
        return;
      }
      let backup: number | undefined;
      let hard: number | undefined;
      // АПК и Windows desktop: серверный OCR недоступен, работает локальный
      // tesseract — таймауты гонки шире, иначе оффлайн-путь внутри
      // processUploadedFile убивается раньше, чем успевает ответить.
      const nativeOcr = isCapacitorNative();
      const desktopOcr = !nativeOcr && isDesktopApp();
      const ocrPlatform = nativeOcr ? 'native' : desktopOcr ? 'desktop' : 'web';
      const { raceMs, backupMs, hardMs } = diaryOcrTimeouts(ocrPlatform);
      const backupPromise = new Promise<never>((_, reject) => {
        backup = window.setTimeout(
          () =>
            reject(
              new Error(
                nativeOcr
                  ? 'Превышено время ожидания (120с). Попробуйте фото меньше/чётче.'
                  : desktopOcr
                    ? 'Превышено время ожидания (160с). Попробуйте фото меньше/чётче.'
                    : 'Превышено время ожидания (50с). Попробуйте скриншот экрана вместо фото камеры.',
              ),
            ) as any,
          backupMs,
        );
      });
      hard = window.setTimeout(() => {
        if (requestId !== ocrRequestRef.current) return;
        setOcrFileLoading(false);
        setOcrError(
          (prev) =>
            (prev as any) ||
            (nativeOcr
              ? 'Зависло на телефоне. Попробуйте фото при хорошем свете или вставьте текст вручную через «Текст».'
              : desktopOcr
                ? 'Зависло. Попробуйте фото при хорошем свете или вставьте текст вручную через «Текст».'
                : 'Зависло на телефоне. Попробуйте кнопку «Фото/файл» → выберите скриншот из галереи (не «Камера»).'),
        );
      }, hardMs) as any;
      let lastPct = -1;
      let sawProgress = false;
      const onOcrProgress = (fraction: number) => {
        sawProgress = true;
        const safe = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
        setOcrProgress(safe);
        const pct = Math.round(safe * 100);
        if (pct >= lastPct + 10 || pct >= 100) {
          lastPct = pct;
          setOcrHint(`⏳ Распознаём скриншот… ${pct}% (текст+цифры КБЖУ)`);
        }
      };
      // Первый запуск оффлайн-движка (ядро + rus/eng traineddata) на телефоне
      // занимает 10-30с ДО первого процента прогресса. Без этой подсказки
      // экран выглядит как «зависло на загрузке».
      let stageTimer: number | undefined;
      // PDF/текст AI-зрение не касается: у них свой путь (лабы/парсер текста).
      // Всё остальное processUploadedFile считает изображением — тем же правилом
      // пользуемся здесь, чтобы fallback не срабатывал на .txt.
      const fileNameLower = typeof (file as any)?.name === 'string' ? (file as any).name : '';
      const isPdfLike = (file as any)?.type === 'application/pdf' || /\.pdf$/i.test(fileNameLower);
      const isTextLike = String((file as any)?.type || '').includes('text') || /\.(txt|csv)$/i.test(fileNameLower);
      const isImageFile = !isPdfLike && !isTextLike;
      try {
        stageTimer = window.setTimeout(() => {
          if (!sawProgress) setOcrHint('⏳ Готовим движок OCR (первый запуск дольше обычного)…');
        }, 12_000) as any;
        const result: any = await Promise.race([
          processUploadedFile(file, { onProgress: onOcrProgress }),
          new Promise<never>((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    nativeOcr
                      ? 'Оффлайн-распознавание не ответило за 120 секунд.'
                      : desktopOcr
                        ? 'Оффлайн-распознавание не ответило за 150 секунд.'
                        : 'Мобильный OCR не ответил за 45 секунд. Проверьте интернет и попробуйте скриншот меньшего размера.',
                  ),
                ),
              raceMs,
            ),
          ),
          backupPromise,
        ]);
        // OCR уже ответил: гонки-таймеры сворачиваем здесь, а не в finally.
        // Иначе `backupPromise` отклоняется уже после того, как Promise.race
        // осел (необработанный rejection), а AI-fallback получает чужой бюджет.
        if (stageTimer) {
          clearTimeout(stageTimer);
          stageTimer = undefined;
        }
        if (backup) {
          clearTimeout(backup);
          backup = undefined;
        }
        if (hard) {
          clearTimeout(hard);
          hard = undefined;
        }
        if (requestId !== ocrRequestRef.current) return;
        setOcrText(result.text || '');
        setOcrProgress(1);
        if (result.meals.length > 0) {
          const converted = convertOCRItems(result.meals, usdaFoods);
          if (converted.length > 0) {
            const applyOcrQueue = () => {
              setParsedItems(converted);
              setOcrError('');
              setOcrHint(
                `Распознано позиций: ${converted.length}. Проверьте очередь — тап по названию для правки. Сырой текст ниже.`,
              );
            };
            // FIX (аудит NUT-20): новый разбор заменяет очередь молча — спрашиваем.
            if (parsedItems.length > 0 && requestConfirm) {
              requestConfirm({
                title: 'Заменить очередь?',
                body: `В очереди уже ${parsedItems.length} поз. Заменить их новым разбором?`,
                confirmLabel: 'Заменить',
                onConfirm: applyOcrQueue,
              });
              return;
            }
            applyOcrQueue();
          } else {
            setOcrError(
              'Строки распознаны, но пищевые позиции не найдены. Попробуйте более чёткий снимок экрана MyFitnessPal/FatSecret или вставьте текст через «Текст».',
            );
          }
        } else if (result.meals.length === 0 && result.labs.length === 0 && isImageFile && isFoodVisionAvailable()) {
          // OCR не нашёл позиций. Два случая: фото тарелки (текста нет) и фото
          // упаковки (текст есть, но таблица не разобрана). recognizeFoodOrLabel
          // сам выбирает порядок режимов, а КБЖУ раскладывает по контракту очереди.
          setOcrProgress(0);
          setOcrHint(
            result.text?.trim()
              ? '🏷 Текст есть, таблица не разобрана — AI читает упаковку…'
              : '🍽 Текст на фото не найден — AI определяет блюдо и порции…',
          );
          const vision = await recognizeFoodOrLabel(file, { ocrText: result.text || '' });
          if (requestId !== ocrRequestRef.current) return;
          if (vision.ok && vision.meals.length > 0) {
            const converted = convertOCRItems(vision.meals, usdaFoods);
            if (converted.length > 0) {
              const applyVisionQueue = () => {
                setParsedItems(converted);
                setOcrError('');
                setOcrHint(
                  (vision.mode === 'label'
                    ? `🏷 AI прочитал упаковку: ${converted.length} поз. на 100 г — укажите съеденную граммовку.`
                    : `🍽 AI-распознавание: ${converted.length} поз. Проверьте очередь — вес и состав правятся тапом.`) +
                    (vision.warnings.length ? ` ${vision.warnings[0]}` : ''),
                );
              };
              if (parsedItems.length > 0 && requestConfirm) {
                requestConfirm({
                  title: 'Заменить очередь?',
                  body: `В очереди уже ${parsedItems.length} поз. Заменить их новым разбором?`,
                  confirmLabel: 'Заменить',
                  onConfirm: applyVisionQueue,
                });
                return;
              }
              applyVisionQueue();
              return;
            }
          }
          // Причина отказа AI важнее общего warning от OCR: иначе «нет ключа»
          // или «провайдер перегружен» выглядит как «ничего не нашли».
          setOcrError(
            vision.error ||
              result.warnings?.[0] ||
              'Не удалось распознать данные питания. Попробуйте более чёткий скриншот.',
          );
        } else if (result.meals.length === 0 && result.labs.length === 0) {
          setOcrError(
            result.warnings?.[0] || 'Не удалось распознать данные питания. Попробуйте более чёткий скриншот.',
          );
        }
      } catch (e) {
        // Ошибка устаревшего запроса не должна появляться поверх нового фото.
        if (requestId === ocrRequestRef.current) {
          setOcrError('Ошибка: ' + (e instanceof Error ? e.message : String(e)));
        }
      } finally {
        if (stageTimer) clearTimeout(stageTimer);
        if (backup) clearTimeout(backup);
        if (hard) clearTimeout(hard);
        // Спиннер гасит только актуальный запрос: устаревший не должен снять
        // загрузку с нового фото.
        if (requestId === ocrRequestRef.current) setOcrFileLoading(false);
      }
    },
    [convertOCRItems, usdaFoods, parsedItems.length, requestConfirm],
  );

  const handleOCR = useCallback(() => {
    if (!ocrText.trim()) return;
    setOcrError('');
    setOcrHint('');
    try {
      const converted = convertOCRItems(parseNutritionText(ocrText));
      if (converted.length === 0)
        setOcrError('Не удалось найти продукты. Пример: «Курица 200 г» или «Курица 200 г 330 ккал Б:35 Ж:7 У:0».');
      else {
        const applyTextOcrQueue = () => {
          setParsedItems(converted);
          if (converted.length <= 2 && ocrText.split(/\r?\n/).filter((l) => l.trim().length > 2).length > 4) {
            setOcrHint(
              '💡 Распознано мало позиций для такого объёма текста. Проверьте, весь ли скриншот был распознан, или добавьте недостающие продукты вручную.',
            );
          }
        };
        if (parsedItems.length > 0 && requestConfirm) {
          requestConfirm({
            title: 'Заменить очередь?',
            body: `В очереди уже ${parsedItems.length} поз. Заменить их новым разбором?`,
            confirmLabel: 'Заменить',
            onConfirm: applyTextOcrQueue,
          });
          return;
        }
        applyTextOcrQueue();
      }
    } catch (e) {
      setOcrError('' + (e instanceof Error ? e.message : String(e)));
    }
  }, [ocrText, convertOCRItems, parsedItems, requestConfirm]);

  const saveItemsToDiary = useCallback(
    (items: DiaryItem[]): boolean => {
      if (items.length === 0) return false;
      const data = { ...diaryData };
      // FIX button-audit: push в массив из diaryData мутировал состояние на
      // месте — при провале записи позиции выглядели сохранёнными, а повтор
      // сохранения давал дубли.
      const day = data[selectedDate]
        ? { ...data[selectedDate], meals: { ...(data[selectedDate].meals || {}) } }
        : { meals: {} as Record<string, any[]> };
      const mt = mealType || 'Перекус';
      day.meals[mt] = [...(day.meals[mt] || [])];
      items.forEach((item) => {
        const q = Number(item.qty) || 100;
        if (q <= 0) return;
        // Pull bb_quality_score from FOOD_DB for usefulness tracking
        let qualityScore: number | undefined;
        const food = item.foodId
          ? FOOD_DB.find((f) => f.id === item.foodId)
          : FOOD_DB.find((f) => f.name.toLowerCase() === (item.name || '').toLowerCase());
        if (food?.bb_quality_score != null) qualityScore = food.bb_quality_score;
        // Рецепт: сохраняем состав; если в очереди поменяли общий вес —
        // продукты пересчитываются пропорционально, чтобы итог и раскладка сходились.
        const recipeMeta = item.recipe
          ? scaleDiaryRecipeMeta(
              { ...item.recipe, name: item.name, totalWeight: item.recipe.totalWeight },
              item.recipe.totalWeight > 0 ? q / item.recipe.totalWeight : 1,
            )
          : undefined;
        // У блюда нет foodId — витамины/минералы берём из состава (иначе целый
        // приём выпадает из отчёта). Состав уже пересчитан на итоговый вес.
        const recipeMicrosValue = recipeMeta ? recipeMicros(recipeMeta.components) : undefined;
        // Штамп сохранения (diary-item-stamp): время «сейчас», состояние продукта
        // из FOOD_DB и источник из очереди; confidence пробрасываем, иначе бейдж ⚠
        // в MealCard после сохранения терял смысл.
        day.meals[mt].push(
          stampDiaryItem({
            name: item.name,
            qty: q,
            kcal: Math.round((item.kcal * q) / 100),
            p: Math.round(((item.p * q) / 100) * 10) / 10,
            f: Math.round(((item.f * q) / 100) * 10) / 10,
            c: Math.round(((item.c * q) / 100) * 10) / 10,
            category: item.category,
            foodId: item.foodId,
            barcode: item.barcode,
            source: item.source,
            confidence: item.confidence,
            micros: recipeMicrosValue ?? item.micros,
            qualityScore,
            ...(recipeMeta ? { recipe: recipeMeta } : {}),
          }),
        );
      });
      data[selectedDate] = day;
      // FIX button-audit: на провале записи очередь и OCR-текст НЕ чистим —
      // пользователь должен иметь возможность повторить сохранение, а не
      // потерять распознанные позиции вместе с ложным тостом «сохранено».
      if (saveDiary(data) === false) {
        showToast(DIARY_SAVE_FAILED_TOAST);
        return false;
      }
      setParsedItems([]);
      setOcrText('');
      // Сверка очереди с действующими ограничениями программы. Пишем как факт
      // (еда реально съедена), но явно говорим, что позиция противоречит
      // настройкам рациона — иначе пользователь узнаёт об этом из отчёта.
      const summary = summarizeImportChecks(
        items.map((it) => ({ name: it.name, foodId: it.foodId, category: it.category })),
        readProgramRestrictions(),
      );
      if (summary.text) {
        setOcrHint(summary.text);
        showToast(summary.text);
      } else {
        showToast(`✅ ${items.length} позиций → ${mt}`);
      }
      return true;
    },
    [diaryData, selectedDate, mealType, saveDiary, showToast],
  );

  const addCustomFood = useCallback(() => {
    const name = customFoodName.trim();
    if (!name) {
      showToast('❌ Введите название продукта');
      return;
    }
    setParsedItems((prev) => [
      ...prev,
      {
        name,
        kcal: Math.round(+customFoodKcal || 0),
        p: Math.round((+customFoodP || 0) * 10) / 10,
        f: Math.round((+customFoodF || 0) * 10) / 10,
        c: Math.round((+customFoodC || 0) * 10) / 10,
        qty: 100,
        source: 'manual',
      },
    ]);
    setCustomFoodName('');
    setCustomFoodKcal('100');
    setCustomFoodP('10');
    setCustomFoodF('5');
    setCustomFoodC('10');
    setShowCustomFood(false);
    showToast(`✅ ${name} → очередь`);
  }, [customFoodName, customFoodKcal, customFoodP, customFoodF, customFoodC, showToast]);

  const updateParsedItemQty = useCallback((idx: number, qty: number) => {
    setParsedItems((prev) =>
      prev.map((x, j) => {
        if (j !== idx) return x;
        const next = clampItemGrams(qty);
        const prevQty = Number(x.qty) || 0;
        // Микронутриенты в очереди — на текущий вес позиции (так их считает
        // fillMissingMicros). Меняя граммовку, пересчитываем и их, иначе итог
        // по витаминам расходится с КБЖУ. У рецепта микро берутся из состава.
        const micros =
          x.micros && !x.recipe && prevQty > 0 && next !== prevQty
            ? Object.fromEntries(
                Object.entries(x.micros).map(([key, value]) => [
                  key,
                  Math.round(((Number(value) * next) / prevQty) * 100) / 100,
                ]),
              )
            : x.micros;
        return { ...x, qty: next, micros };
      }),
    );
  }, []);

  const extractQty = useCallback((item: any): number => {
    if (typeof item.qty === 'string') {
      const m = String(item.qty).match(/[\d.,]+/);
      if (m) return Math.max(MIN_ITEM_GRAMS, Math.round(parseFloat(m[0].replace(',', '.')))) || 100;
    }
    if (typeof item.qty === 'number' && Number.isFinite(item.qty))
      return Math.max(MIN_ITEM_GRAMS, Math.round(item.qty));
    if (typeof item.qtyGrams === 'number' && Number.isFinite(item.qtyGrams))
      return Math.max(MIN_ITEM_GRAMS, Math.round(item.qtyGrams));
    return 100;
  }, []);

  const addPresetItems = useCallback(
    (items: any[]) => {
      // Items in presets are stored per 100g; queue expects per-100 values + qty in grams.
      // Состав рецепта и микронутриенты переносим как есть: иначе блюдо из набора
      // приходит одной строкой без продуктов и выпадает из отчёта по витаминам.
      const presetQty = (qty: any): number => {
        if (typeof qty === 'number' && Number.isFinite(qty)) return clampItemGrams(qty);
        const match = String(qty ?? '').match(/(\d+(?:[.,]\d+)?)/);
        return clampItemGrams(match ? Number(match[1].replace(',', '.')) : 100);
      };
      setParsedItems((prev) => [
        ...prev,
        ...items.map((it: any) => ({
          ...it,
          name: it.name,
          kcal: it.kcal || 0,
          p: it.p || 0,
          f: it.f || 0,
          c: it.c || 0,
          qty: presetQty(it.qty),
        })),
      ]);
      showToast(`📦 Набор "${items.length} поз." → очередь`);
    },
    [showToast],
  );

  return {
    ocrText,
    setOcrText,
    parsedItems,
    setParsedItems,
    ocrError,
    ocrHint,
    ocrFileLoading,
    ocrProgress,
    showCustomFood,
    setShowCustomFood,
    customFoodName,
    setCustomFoodName,
    customFoodKcal,
    setCustomFoodKcal,
    customFoodP,
    setCustomFoodP,
    customFoodF,
    setCustomFoodF,
    customFoodC,
    setCustomFoodC,
    addFoodFromDB,
    addRecipeToQueue,
    handleDirectAdd,
    handleBarcodeProduct,
    fillQueuedMicros,
    convertVoiceMeals,
    appendParsedItems,
    handleOcrFileUpload,
    handleOCR,
    saveItemsToDiary,
    addCustomFood,
    updateParsedItemQty,
    extractQty,
    addPresetItems,
    ...labelScan,
  };
}
