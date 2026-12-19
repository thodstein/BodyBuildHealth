import type { DiaryRecipeMeta } from './diary-storage';

export interface DiaryItem {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  qty?: number | string;
  category?: string;
  foodId?: string;
  /**
   * Штрихкод сканированного товара. В FOOD_DB продукта из сети нет, а имя
   * меняется между упаковками — код остаётся единственным стабильным ключом.
   */
  barcode?: string;
  micros?: Record<string, number>;
  confidence?: number;
  /** Источник КБЖУ для бейджа в дневнике: db/barcode/label_photo/ocr/vision/manual/plan. */
  source?: string;
  /** Время приёма 'HH:MM' — ставится при сохранении в дневник (diary-item-stamp). */
  time?: string;
  /** Состояние продукта из FOOD_DB: сырое/готовое/сухое/… (граммы — про него). */
  foodState?: string;
  qtyGrams?: number;
  /** Состав рецепта: название блюда + продукты с КБЖУ каждого. */
  recipe?: DiaryRecipeMeta;
}

export type FoodItemLike = {
  id: string;
  name: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber?: number;
  category?: string;
  tier?: string;
  description?: string;
  isVegetarian?: boolean;
  isGlutenFree?: boolean;
  isDairyFree?: boolean;
  /** Штрихкод товара из сканера/OFF — стабильный ключ продукта из сети. */ barcode?: string;
  /** Канон дневника: микросы из штрихкода (`sodium_mg`, `calcium_mg`, …). */
  micros?: Record<string, number>;
};
