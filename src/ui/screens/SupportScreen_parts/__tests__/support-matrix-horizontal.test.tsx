/**
 * support-matrix-horizontal.test.tsx — заголовки матриц совместимости должны быть
 * горизонтальными и читаемыми: без vertical-rl/rotate(180deg) и без микрошрифта < 9px.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { UnifiedSynergyCalculator } from '../UnifiedSynergyCalculator';
import { SupportInteractionsView } from '../SupportInteractionsView';

const UNIFIED_SRC = resolve(process.cwd(), 'src/ui/screens/SupportScreen_parts/UnifiedSynergyCalculator.tsx');
const INTERACTIONS_SRC = resolve(process.cwd(), 'src/ui/screens/SupportScreen_parts/SupportInteractionsView.tsx');

function readSrc(path: string): string {
  return readFileSync(path, 'utf8');
}

/** Находит грид матрицы по заголовку (без опоры на cssstyle-сериализацию grid-template-columns). */
function findMatrixGrid(container: HTMLElement, titlePrefix: string): HTMLElement | null {
  const all = Array.from(container.querySelectorAll('*')) as HTMLElement[];
  const title = all.find((el) => el.children.length === 0 && (el.textContent || '').startsWith(titlePrefix));
  if (!title || !title.parentElement) return null;
  const root = title.parentElement;
  const grids = Array.from(root.querySelectorAll('*')) as HTMLElement[];
  return grids.find((el) => (el.getAttribute('style') || '').replace(/\s+/g, '').includes('display:grid')) || null;
}

function headerCells(grid: HTMLElement, n: number): HTMLElement[] {
  return Array.from(grid.children).slice(1, 1 + n) as HTMLElement[];
}

function assertNoVerticalOrRotated(root: ParentNode): void {
  const bad: string[] = [];
  Array.from(root.querySelectorAll('*')).forEach((el) => {
    const e = el as HTMLElement;
    const raw = e.getAttribute('style') || '';
    const wm = (e.style.writingMode || '').toLowerCase();
    const tr = e.style.transform || '';
    if (/writing-mode\s*:\s*vertical|vertical-rl|vertical-lr/i.test(raw) || wm.includes('vertical')) {
      bad.push(`writingMode: ${raw.slice(0, 120)}`);
    }
    if (/rotate\(\s*180deg\s*\)/i.test(raw) || /rotate\(\s*180deg\s*\)/i.test(tr)) {
      bad.push(`rotate(180deg): ${raw.slice(0, 120)}`);
    }
  });
  expect(bad).toEqual([]);
}

describe('матрицы совместимости: горизонтальные заголовки без вертикального текста', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });

  it('UnifiedSynergyCalculator: в блоке матрицы нет writingMode и rotate(180deg)', () => {
    const src = readSrc(UNIFIED_SRC);
    expect(src).not.toMatch(/writingMode/);
    const start = src.indexOf('Матрица совместимости');
    const end = src.indexOf('DEEP-DIVE PAIR PANEL', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = src.slice(start, end);
    expect(block).not.toMatch(/writingMode/);
    expect(block).not.toMatch(/rotate\(\s*180deg\s*\)/);
  });

  it('UnifiedSynergyCalculator: при >5 веществах заголовки матрицы горизонтальные', () => {
    const ids = ['maca', 'inositol', 'creatine', 'alpha_lipoic', 'zinc', 'magnesium'];
    localStorage.setItem('he_unified_ids', JSON.stringify(ids));
    const { container } = render(<UnifiedSynergyCalculator s={{}} />);
    const grid = findMatrixGrid(container, 'Матрица совместимости');
    expect(grid, 'грид матрицы').not.toBeNull();
    const headers = headerCells(grid!, ids.length);
    expect(headers).toHaveLength(ids.length);
    headers.forEach((h) => {
      expect((h.textContent || '').trim().length).toBeGreaterThan(0);
      expect((h.getAttribute('style') || '').match(/vertical|rotate\(\s*180deg/i)).toBeNull();
      expect((h.style.writingMode || '').toLowerCase()).not.toContain('vertical');
    });
    assertNoVerticalOrRotated(container);
  });

  it('SupportInteractionsView: в исходнике нет vertical-rl и rotate(180deg) в матрице', () => {
    const src = readSrc(INTERACTIONS_SRC);
    const start = src.indexOf('🔬 Матрица совместимости');
    const end = src.indexOf('Рекомендации для усиления синергии', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = src.slice(start, end);
    expect(block).not.toMatch(/writingMode/);
    expect(block).not.toMatch(/rotate\(\s*180deg\s*\)/);
  });

  it('SupportInteractionsView: в блоке матрицы нет микрошрифта < 9px', () => {
    const src = readSrc(INTERACTIONS_SRC);
    const start = src.indexOf('🔬 Матрица совместимости');
    const end = src.indexOf('Рекомендации для усиления синергии', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = src.slice(start, end);
    const small: string[] = [];
    for (const m of block.matchAll(/fontSize:\s*([0-9.]+)/g)) {
      if (Number(m[1]) < 9) small.push(m[0]);
    }
    expect(small).toEqual([]);
  });

  it('SupportInteractionsView: при >5 веществах заголовки матрицы горизонтальные', () => {
    const ids = ['zinc', 'magnesium', 'vitamin_c', 'copper', 'iron', 'maca'];
    const noop = (): void => {};
    const { container } = render(
      <SupportInteractionsView
        s={{
          mergedInteractions: [],
          infoSynergySeverity: 'all',
          setInfoSynergySeverity: noop,
          synergyCountFilter: 0,
          setSynergyCountFilter: noop,
          synergyOrganFilter: '',
          setSynergyOrganFilter: noop,
          ORGAN_CATEGORY_MAP: {},
          synergySubTab: 'calculator',
          setSynergySubTab: noop,
          synergySearch: '',
          setSynergySearch: noop,
          synergiesContent: () => null,
          expandedCategories: {},
          interactTab: 'support',
          setInteractTab: noop,
          interactionIds: ids,
          setInteractionIds: noop,
          updateInteraction: noop,
          interactionSearch: '',
          setInteractionSearch: noop,
          interactionSearchIdx: 0,
          setInteractionSearchIdx: noop,
          addInteraction: noop,
          maxInteractionsReached: false,
          allSupport: [],
          catalogSubstances: [],
          validInteractionIds: ids,
          hasSupportInteractions: false,
          supportSynergiesList: [],
          supportConflicts: [],
          supportCautions: [],
          resolveSubName: (id: string) => id,
          showEffect: false,
          pharmaInteractIds: [],
          setPharmaInteractIds: noop,
          pharmaInteractSearch: '',
          setPharmaInteractSearch: noop,
        }}
      />,
    );
    const grid = findMatrixGrid(container, '🔬 Матрица совместимости');
    expect(grid, 'грид матрицы').not.toBeNull();
    const headers = headerCells(grid!, ids.length);
    expect(headers).toHaveLength(ids.length);
    headers.forEach((h) => {
      expect((h.textContent || '').trim().length).toBeGreaterThan(0);
      expect((h.getAttribute('style') || '').match(/vertical|rotate\(\s*180deg/i)).toBeNull();
      expect((h.style.writingMode || '').toLowerCase()).not.toContain('vertical');
    });
    assertNoVerticalOrRotated(container);
  });
});
