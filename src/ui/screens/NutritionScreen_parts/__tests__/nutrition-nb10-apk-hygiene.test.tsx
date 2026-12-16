import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';

const { isCapacitorNativeMock, saveTextFileMock } = vi.hoisted(() => ({
  isCapacitorNativeMock: vi.fn(() => false),
  saveTextFileMock: vi.fn(async () => true),
}));

vi.mock('../../../../core/app-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/app-platform')>();
  return {
    ...actual,
    isCapacitorNative: isCapacitorNativeMock,
  };
});

vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    saveTextFile: saveTextFileMock,
    shareText: vi.fn(async () => true),
  };
});

vi.mock('../../../../engines/openfoodfacts.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/openfoodfacts.engine')>();
  return {
    ...actual,
    saveToCache: vi.fn(async () => {}),
  };
});

vi.mock('../../../../engines/food-barcode-catalog.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/food-barcode-catalog.engine')>();
  return {
    ...actual,
    saveSharedBarcode: vi.fn(async () => true),
  };
});

import { AddToBaseModal } from '../diary/AddToBaseModal';
import { NutritionCustomFood } from '../NutritionCustomFood';
import { RecipesTabModern } from '../RecipesTabModern';
import { useDiaryDayOps } from '../diary/hooks/useDiaryDayOps';
import { printDayReport, printMealTimeline, downloadCoachExport } from '../IndividualPlan/planner-day-print';

function collectNutritionSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      out.push(...collectNutritionSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\/\/.*$/, '').replace(/\s+\/\/.*$/, ''))
    .join('\n');
}

describe('Wave NB10 — Nutrition APK Purity, Native Print Fallback & In-App Confirmations', () => {
  beforeEach(() => {
    localStorage.clear();
    isCapacitorNativeMock.mockReset().mockReturnValue(false);
    saveTextFileMock.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. Static APK guard: zero <select>, zero <input type="checkbox">, zero alert/confirm/prompt, zero raw clipboard', () => {
    const nutritionScreenPath = path.resolve(process.cwd(), 'src/ui/screens/NutritionScreen.tsx');
    const partsDir = path.resolve(process.cwd(), 'src/ui/screens/NutritionScreen_parts');
    const files = [nutritionScreenPath, ...collectNutritionSourceFiles(partsDir)];

    const selectHits: string[] = [];
    const checkboxHits: string[] = [];
    const dialogHits: string[] = [];
    const clipboardHits: string[] = [];

    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      if (/<select\b/.test(code)) selectHits.push(rel);
      if (/type=["']checkbox["']/.test(code)) checkboxHits.push(rel);
      if (/\b(?:window\.)?(?:alert|confirm|prompt)\(/.test(code)) dialogHits.push(rel);
      if (/navigator\.clipboard\.writeText/.test(code) && !rel.endsWith('planner-day-print.ts')) {
        clipboardHits.push(rel);
      }
    }

    expect(selectHits).toEqual([]);
    expect(checkboxHits).toEqual([]);
    expect(dialogHits).toEqual([]);
    expect(clipboardHits).toEqual([]);
  });

  it('2. AddToBaseModal uses APK-safe radiogroup pills instead of <select>', () => {
    const { container } = render(<AddToBaseModal open initial={null} onClose={vi.fn()} />);
    expect(container.querySelectorAll('select')).toHaveLength(0);

    const group = screen.getByRole('radiogroup', { name: 'Категория' });
    const fatsRadio = within(group).getByRole('radio', { name: 'Жиры' });
    expect(fatsRadio.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(fatsRadio);
    expect(fatsRadio.getAttribute('aria-checked')).toBe('true');
  });

  it('3. NutritionCustomFood uses APK-safe radiogroup pills instead of <select>', () => {
    const { container } = render(<NutritionCustomFood />);
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    expect(container.querySelectorAll('select')).toHaveLength(0);

    const group = screen.getByRole('radiogroup', { name: 'Категория продукта' });
    const dairyRadio = within(group).getByRole('radio', { name: 'Молочные' });
    expect(dairyRadio.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(dairyRadio);
    expect(dairyRadio.getAttribute('aria-checked')).toBe('true');
  });

  it('4. RecipesTabModern uses APK-safe sort radiogroup pills instead of <select>', () => {
    const { container } = render(<RecipesTabModern />);
    expect(container.querySelectorAll('select')).toHaveLength(0);

    const group = screen.getByRole('radiogroup', { name: 'Сортировка рецептов' });
    const proteinRadio = within(group).getByRole('radio', { name: /По белку/i });
    expect(proteinRadio.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(proteinRadio);
    expect(proteinRadio.getAttribute('aria-checked')).toBe('true');
  });

  it('5. useDiaryDayOps routes overwrite confirmation via requestConfirm without window.confirm', () => {
    const confirmSpy = vi.spyOn(window, 'confirm');
    const saveDiary = vi.fn(() => true);
    const showToast = vi.fn();
    const safeSet = vi.fn();
    const requestConfirm = vi.fn();

    const diaryData = {
      '2026-12-16': { meals: { Завтрак: [{ name: 'Овсянка', qty: 100, kcal: 350, p: 12, f: 6, c: 60 }] } },
      '2026-12-17': { meals: { Завтрак: [{ name: 'Творог', qty: 150, kcal: 180, p: 24, f: 5, c: 5 }] } },
    };

    const { result } = renderHook(() =>
      useDiaryDayOps({
        diaryData,
        selectedDate: '2026-12-16',
        saveDiary,
        showToast,
        safeSet,
        requestConfirm,
      }),
    );

    act(() => {
      result.current.copyMeal('Завтрак');
    });
    act(() => {
      result.current.pasteMeal('2026-12-17');
    });

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(saveDiary).not.toHaveBeenCalled();
    expect(requestConfirm).toHaveBeenCalledTimes(1);
    const req = requestConfirm.mock.calls[0][0];
    expect(req.title).toContain('Заменить приём');

    act(() => {
      req.onConfirm();
    });
    expect(saveDiary).toHaveBeenCalledTimes(1);
  });

  it('6. printDayReport, printMealTimeline and downloadCoachExport delegate to saveTextFile on Capacitor native', () => {
    isCapacitorNativeMock.mockReturnValue(true);
    const openSpy = vi.spyOn(window, 'open');

    expect(printDayReport('<h1>Report</h1>')).toBe(true);
    expect(printMealTimeline('<h1>Timeline</h1>')).toBe(true);
    expect(downloadCoachExport('<h1>Coach</h1>', 'coach.html')).toBe(true);

    expect(openSpy).not.toHaveBeenCalled();
    expect(saveTextFileMock).toHaveBeenNthCalledWith(1, 'plan-report.html', '<h1>Report</h1>');
    expect(saveTextFileMock).toHaveBeenNthCalledWith(2, 'meal-timeline.html', '<h1>Timeline</h1>');
    expect(saveTextFileMock).toHaveBeenNthCalledWith(3, 'coach.html', '<h1>Coach</h1>');
  });
});
