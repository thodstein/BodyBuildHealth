import { useCallback, useEffect, useRef, useState } from 'react';
import { processUploadedFile } from '../../../../../core/ocr-engine';
import { isCapacitorNative, isDesktopApp } from '../../../../../core/app-platform';
import {
  parseNutritionLabel,
  labelToCustomFood,
  type ParsedNutritionLabel,
} from '../../../../../engines/nutrition-label-parser';
import {
  isFoodVisionAvailable,
  mapLabelPayloadToNutritionLabel,
  recognizeFoodPhoto,
} from '../../../../../engines/food-vision.engine';
import {
  saveOrUpdateCustomFood,
  CustomFoodStorageError,
  type CustomFoodEntry,
} from '../../../../../engines/meal-custom-food';
import { DIARY_SAVE_FAILED_TOAST } from '../diary-save-toast';
import type { LabelDraftView } from '../LabelNutritionPanel';

interface LabelDraftInternal extends LabelDraftView {
  micros: Record<string, number>;
  brand?: string;
}

interface Options {
  showToast: (message: string) => void;
  onAddToQueue: (entry: CustomFoodEntry) => void;
}

function dataUrlToFile(uri: string, format: string): Promise<File> {
  return (async () => {
    let blob: Blob | null = null;
    try {
      const { dataUrlToBlob } = await import('../../../../../engines/ocr-preprocess');
      blob = dataUrlToBlob(uri);
    } catch {
      /* fallback ниже */
    }
    if (!blob) blob = await (await fetch(uri)).blob();
    return new File([blob], `label.${format || 'jpg'}`, { type: blob.type || 'image/jpeg' });
  })();
}

type DesktopBarcodePhotoResult = { status: 'scanned'; code: string } | { status: 'cancelled' } | { status: 'failed' };

/** Desktop: выбрать фото штрихкода и декодировать через Html5Qrcode.scanFile. */
async function scanDesktopBarcodePhoto(): Promise<DesktopBarcodePhotoResult> {
  if (typeof document === 'undefined') return { status: 'failed' };
  try {
    const { pickBarcodePhoto } = await import('../../../../../core/native-bridge');
    const photo = await pickBarcodePhoto();
    if (!photo) return { status: 'cancelled' };
    const file = await dataUrlToFile(photo.uri, photo.format);
    const holder = document.createElement('div');
    const holderId = `label-barcode-decode-${Date.now()}`;
    holder.id = holderId;
    holder.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;';
    (document.body || document.documentElement).appendChild(holder);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const decoder = new Html5Qrcode(holderId);
      try {
        const decoded = await decoder.scanFile(file, false);
        const code = String(decoded ?? '').replace(/\D/g, '');
        return code.length >= 8 ? { status: 'scanned', code } : { status: 'failed' };
      } catch {
        return { status: 'failed' };
      } finally {
        try {
          await decoder.clear();
        } catch {
          /* ignore */
        }
      }
    } finally {
      holder.remove();
    }
  } catch {
    return { status: 'failed' };
  }
}

function buildDraft(parsed: ParsedNutritionLabel): LabelDraftInternal {
  return {
    name: parsed.name,
    kcal: parsed.kcal,
    p: parsed.protein,
    f: parsed.fat,
    c: parsed.carbs,
    fiber: parsed.fiber,
    barcode: '',
    confidence: parsed.confidence,
    basis: parsed.basis,
    warnings: parsed.warnings,
    micros: parsed.micros || {},
    brand: parsed.brand,
    savedToBase: false,
  };
}

export function useLabelScan({ showToast, onAddToQueue }: Options) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [hint, setHint] = useState('');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<LabelDraftInternal | null>(null);
  const [rawText, setRawText] = useState('');
  const [savedId, setSavedId] = useState<string | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const requestRef = useRef(0);

  const persist = useCallback(
    (
      value: LabelDraftInternal,
      opts?: { silent?: boolean; keepId?: string | null; rawText?: string },
    ): CustomFoodEntry | null => {
      // Текст распознавания передаём явно: после setRawText() в том же тике
      // state ещё старый, и в labelText попал бы предыдущий снимок.
      const text = opts?.rawText ?? rawText;
      const entry = labelToCustomFood(
        {
          name: value.name.trim() || 'Продукт с упаковки',
          brand: value.brand,
          kcal: value.kcal,
          protein: value.p,
          fat: value.f,
          carbs: value.c,
          fiber: value.fiber,
          micros: value.micros,
          servingSize: '100 г',
          basis: value.basis,
          confidence: value.confidence,
          rawText: text,
          warnings: value.warnings,
        },
        { id: opts?.keepId || undefined, barcode: value.barcode, brand: value.brand },
      );

      let saved: CustomFoodEntry;
      try {
        saved = saveOrUpdateCustomFood(entry);
      } catch (error) {
        if (!(error instanceof CustomFoodStorageError)) throw error;
        // Черновик остаётся в панели: можно освободить место и сохранить снова.
        showToast(DIARY_SAVE_FAILED_TOAST);
        return null;
      }
      setSavedId(saved.id);
      setDraft((prev) => (prev ? { ...prev, savedToBase: true } : prev));

      const barcode = (value.barcode || '').replace(/\D/g, '');
      if (barcode.length >= 8) {
        // Кладём и в локальный кэш OFF, и в общую базу: сканер штрихкодов
        // проверяет кэш первым и находит продукт без сети. Fire-and-forget —
        // отсутствие Supabase/интернета не должно отменять локальное сохранение.
        void (async () => {
          try {
            const off = await import('../../../../../engines/openfoodfacts.engine');
            const product = {
              id: barcode,
              barcode,
              name: saved.name,
              brand: saved.brand,
              category: saved.category,
              kcal: saved.kcal,
              protein: saved.protein,
              fat: saved.fat,
              carbs: saved.carbs,
              fiber: saved.fiber,
              servingSize: saved.servingSize,
              cachedAt: Date.now(),
            } as import('../../../../../engines/openfoodfacts.engine').OFFProduct;
            await off.saveToCache(product);
            const shared = await import('../../../../../engines/food-barcode-catalog.engine');
            await shared.saveSharedBarcode(product);
          } catch {
            /* оффлайн — локальная запись уже есть */
          }
        })();
      }

      if (!opts?.silent) {
        showToast(`🏷 «${saved.name}» сохранён в базу (на 100 г)`);
      }
      return saved;
    },
    [rawText, showToast],
  );

  const handlePick = useCallback(
    async (source: 'camera' | 'gallery') => {
      if (loading) return;
      const requestId = ++requestRef.current;
      setLoading(true);
      setError('');
      setHint(source === 'camera' ? 'Открываем камеру…' : 'Открываем галерею…');
      setProgress(0);
      try {
        const bridge = await import('../../../../../core/native-bridge');
        const photo = source === 'camera' ? await bridge.pickCameraPhoto() : await bridge.pickPhoto();
        if (!photo) {
          if (requestId === requestRef.current) {
            setError(
              source === 'camera'
                ? 'Камера не открылась или снимок отменён. Разрешите камеру в настройках приложения и попробуйте снова.'
                : 'Фото не выбрано. Попробуйте ещё раз.',
            );
          }
          return;
        }
        setHint('Распознаём этикетку…');
        const file = await dataUrlToFile(photo.uri, photo.format);
        const native = isCapacitorNative() || isDesktopApp();
        // APK: локальный офлайн-OCR, 140 с. Desktop и веб: 170 с — запас на
        // серверный OCR (2 эндпоинта × 35 с) и офлайн-фолбэк (90 с); на
        // desktop серверные ./api недоступны, остаётся локальный OCR.
        const timeoutMs = isCapacitorNative() ? 140_000 : 170_000;
        const timeoutSec = Math.round(timeoutMs / 1000);
        const result = await Promise.race([
          processUploadedFile(file, {
            purpose: 'nutrition',
            onProgress: (fraction) => {
              if (requestId !== requestRef.current) return;
              setProgress(fraction);
              const pct = Math.round(fraction * 100);
              setHint(`Читаем КБЖУ… ${pct}%`);
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    `Распознавание не ответило за ${timeoutSec} секунд. Сфотографируйте только блок «Пищевая ценность» при хорошем свете${
                      native ? '.' : ' или сделайте снимок меньшего размера.'
                    }`,
                  ),
                ),
              timeoutMs,
            ),
          ),
        ]);
        if (requestId !== requestRef.current) return;
        setRawText(result.text || '');
        let parsed = parseNutritionLabel(result.text || '');
        let visionError = '';
        if (!parsed && isFoodVisionAvailable()) {
          // OCR не тянет мелкую/бликующую таблицу — читаем тем же vision-слоем,
          // что и тарелку (purpose='label'), а текст OCR передаём как подсказку.
          setHint('🏷 OCR не разобрал таблицу — читаем упаковку нейросетью…');
          const vision = await recognizeFoodPhoto(file, {
            purpose: 'label',
            hint: result.text || '',
            highRes: true,
          });
          if (requestId !== requestRef.current) return;
          if (vision.ok && vision.label) {
            parsed = mapLabelPayloadToNutritionLabel(vision.label, result.text || '');
            if (vision.warnings.length) parsed.warnings = [...parsed.warnings, ...vision.warnings];
          } else {
            visionError = vision.error || '';
          }
        }
        if (!parsed) {
          const baseError = result.warnings?.[0]
            ? `Не удалось найти КБЖУ: ${result.warnings[0]}`
            : 'На фото не найден блок «Пищевая ценность» с ккал/БЖУ. Сфотографируйте таблицу крупным планом.';
          setError(visionError ? `${baseError} AI: ${visionError}` : baseError);
          return;
        }
        const nextDraft = buildDraft(parsed);
        setDraft(nextDraft);
        setSavedId(null);
        setHint('');
        persist(nextDraft, { rawText: result.text || '' });
      } catch (err) {
        if (requestId === requestRef.current) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    },
    [loading, persist],
  );

  const handleFieldChange = useCallback(
    (field: 'name' | 'kcal' | 'p' | 'f' | 'c' | 'fiber' | 'barcode', value: string) => {
      setDraft((prev) => {
        if (!prev) return prev;
        if (field === 'name' || field === 'barcode') return { ...prev, [field]: value };
        const numericValue = Number.parseFloat(value.replace(',', '.'));
        return { ...prev, [field]: Number.isFinite(numericValue) ? numericValue : 0 };
      });
    },
    [],
  );

  const handleSaveToBase = useCallback(() => {
    if (!draft) return;
    persist(draft, { keepId: savedId });
  }, [draft, persist, savedId]);

  const handleAddToDiary = useCallback(() => {
    if (!draft) return;
    const saved = persist(draft, { keepId: savedId, silent: true });
    if (!saved) return;
    onAddToQueue(saved);
    // FIX button-audit: кнопка теперь «В очередь», и тост говорит правду:
    // продукт ещё не записан в день, его надо проверить и сохранить из очереди.
    showToast(`➕ «${saved.name}» добавлено в очередь — проверьте и сохраните`);
  }, [draft, onAddToQueue, persist, savedId, showToast]);

  const handleScanBarcode = useCallback(async () => {
    if (barcodeLoading) return;
    setBarcodeLoading(true);
    setError('');
    try {
      if (isDesktopApp()) {
        // Desktop: нативного MLKit нет — не тупик, а выбор фото + scanFile.
        const desktopOutcome = await scanDesktopBarcodePhoto();
        if (desktopOutcome.status === 'scanned') {
          setDraft((prev) => (prev ? { ...prev, barcode: desktopOutcome.code } : prev));
          showToast('📷 Штрихкод считан — нажмите «Обновить в базе», чтобы привязать его');
        } else if (desktopOutcome.status === 'failed') {
          setError('Штрихкод на фото не распознан. Выберите более чёткое фото или введите цифры вручную.');
        }
        return;
      }
      const { scanNativeBarcode } = await import('../../../../../core/native-bridge');
      const outcome = await scanNativeBarcode();
      if (outcome.status === 'scanned') {
        setDraft((prev) => (prev ? { ...prev, barcode: outcome.code } : prev));
        showToast('📷 Штрихкод считан — нажмите «Обновить в базе», чтобы привязать его');
      } else if (outcome.status === 'denied') {
        setError('Нет доступа к камере. Разрешите камеру или введите штрихкод цифрами вручную.');
      } else if (outcome.status === 'unavailable') {
        setError('Нативный сканер недоступен. Введите штрихкод цифрами вручную.');
      }
    } catch {
      setError('Сканер не запустился. Введите штрихкод цифрами вручную.');
    } finally {
      setBarcodeLoading(false);
    }
  }, [barcodeLoading, showToast]);

  // Виджет «Питание» → «Фото»: сразу открываем камеру и панель распознавания.
  // Экран ставит флаг в sessionStorage — он переживает монтаж этого хука.
  useEffect(() => {
    const openCamera = () => {
      let pending: string | null = null;
      try {
        pending = sessionStorage.getItem('he:nut-label-cam');
        if (pending) sessionStorage.removeItem('he:nut-label-cam');
      } catch {
        return;
      }
      if (!pending) return;
      setOpen(true);
      setError('');
      void handlePick('camera');
    };
    openCamera();
    window.addEventListener('he-nutrition-label-camera', openCamera);
    return () => window.removeEventListener('he-nutrition-label-camera', openCamera);
  }, [handlePick]);

  const handleClose = useCallback(() => {
    requestRef.current += 1;
    setOpen(false);
    setLoading(false);
    setProgress(0);
    setHint('');
    setError('');
  }, []);

  const openManualDraft = useCallback(() => {
    requestRef.current += 1;
    setOpen(true);
    setLoading(false);
    setProgress(0);
    setHint('');
    setError('');
    setSavedId(null);
    setRawText('');
    setDraft({
      name: '',
      kcal: 0,
      p: 0,
      f: 0,
      c: 0,
      fiber: 0,
      barcode: '',
      confidence: 100,
      basis: '100g',
      warnings: [],
      micros: {},
      savedToBase: false,
    });
  }, []);

  return {
    labelOpen: open,
    labelLoading: loading,
    labelProgress: progress,
    labelHint: hint,
    labelError: error,
    labelDraft: draft,
    labelRawText: rawText,
    labelBarcodeLoading: barcodeLoading,
    openLabelScan: () => {
      setOpen(true);
      setError('');
    },
    openManualDraft,
    closeLabelScan: handleClose,
    handleLabelCamera: () => {
      void handlePick('camera');
    },
    handleLabelGallery: () => {
      void handlePick('gallery');
    },
    handleLabelFieldChange: handleFieldChange,
    handleLabelSaveToBase: handleSaveToBase,
    handleLabelAddToDiary: handleAddToDiary,
    handleLabelBarcodeScan: () => {
      void handleScanBarcode();
    },
  };
}
