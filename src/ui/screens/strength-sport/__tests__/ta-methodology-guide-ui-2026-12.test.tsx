/**
 * ta-methodology-guide-ui-2026-12.test.tsx — карточка «Методика и доказательность — PRO»
 * (Волна 7): рендер без пропсов, все секции/пункты/9 evidence-тегов, поиск
 * (пункты + реестр, статус, пустое состояние), оговорка и APK-контракт.
 * Решение по фильтрации реестра: при поиске фильтруются и пункты, и строки
 * доказательности; если совпадений в реестре нет — блок реестра скрывается;
 * пустое состояние показывается, когда нет совпадений ни там, ни там.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthMethodologyGuideCard } from '../StrengthMethodologyGuideCard';
import {
  MG_EVIDENCE_ROWS,
  MG_GUIDE_ITEMS,
  MG_SECTIONS,
  mgGuideItemAsText,
  searchMgEvidence,
  searchMgGuide,
} from '../../../../engines/strength-sport/strength-sport-methodology-guide.engine';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthMethodologyGuideCard.tsx'), 'utf8');

afterEach(() => {
  cleanup();
});

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

function restoreClipboard(orig: PropertyDescriptor | undefined) {
  if (orig) Object.defineProperty(navigator, 'clipboard', orig);
  else {
    try {
      delete (navigator as any).clipboard;
    } catch {
      /* noop */
    }
  }
}

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function idsOf(container: Element, selector: string): string[] {
  return Array.from(container.querySelectorAll(selector))
    .map((el) => el.getAttribute(selector.replace(/^\[|\]$/g, '').split('=')[0]) || '')
    .filter(Boolean);
}

describe('StrengthMethodologyGuideCard: структура и контент', () => {
  it('рендер без пропсов: root, секции, все пункты, все 9 тегов доказательности, оговорка', () => {
    const { container } = render(<StrengthMethodologyGuideCard />);
    const root = container.querySelector('[data-ss="methodology-guide"]');
    expect(root).toBeTruthy();
    expect(textOf(container)).toContain('6 уровней · 9 тегов доказательности');
    expect(textOf(container)).not.toContain('9 уровней доказательности');

    const sectionEls = Array.from(container.querySelectorAll('[data-mg-section]'));
    expect(sectionEls.map((el) => el.getAttribute('data-mg-section'))).toEqual(MG_SECTIONS.map((s) => s.id));
    expect(sectionEls).toHaveLength(MG_SECTIONS.length);

    const itemEls = Array.from(container.querySelectorAll('[data-mg-item]'));
    expect(itemEls).toHaveLength(MG_GUIDE_ITEMS.length);
    expect(itemEls.length).toBeGreaterThanOrEqual(30);
    const renderedItemIds = itemEls.map((el) => el.getAttribute('data-mg-item'));
    expect(new Set(renderedItemIds)).toEqual(new Set(MG_GUIDE_ITEMS.map((item) => item.id)));
    for (const item of MG_GUIDE_ITEMS) {
      const el = container.querySelector(`[data-mg-item="${item.id}"]`) as HTMLElement | null;
      expect(el, item.id).toBeTruthy();
      const txt = textOf(el);
      expect(txt).toContain(item.title);
      expect(txt).toContain(item.body);
      expect(txt).toContain(item.source);
    }

    const evidenceEls = Array.from(container.querySelectorAll('[data-mg-evidence]'));
    expect(evidenceEls).toHaveLength(9);
    expect(evidenceEls.map((el) => el.getAttribute('data-mg-evidence'))).toEqual(MG_EVIDENCE_ROWS.map((r) => r.id));
    expect(container.querySelector('[data-ss="methodology-guide-evidence"]')).toBeTruthy();
    expect(textOf(container.querySelector('[data-ss="methodology-guide-evidence"]'))).toContain(
      'Реестр доказательности (9 тегов)',
    );
    for (const row of MG_EVIDENCE_ROWS) {
      const el = container.querySelector(`[data-mg-evidence="${row.id}"]`) as HTMLElement | null;
      expect(el, row.id).toBeTruthy();
      const txt = textOf(el);
      expect(txt).toContain(row.label);
      expect(txt).toContain(row.levelText);
      expect(txt).toContain(row.text);
      expect(txt).toContain(row.honesty);
      for (const pmid of row.pmids) expect(txt, `${row.id} ${pmid}`).toContain(`PMID ${pmid}`);
    }

    const fullText = textOf(container);
    expect(fullText).toContain('§');
    expect(fullText).toContain('Источник:');
    expect(fullText).toContain('Методика — образовательный ориентир приложения');
    expect(fullText).toContain('не медицинская рекомендация');
    expect(textOf(container.querySelector('[data-ss="methodology-guide-disclaimer"]'))).toContain(
      'не медицинская рекомендация',
    );
  });

  it('свёрнутая карточка показывает summary с количеством пунктов/тегов/разделов', () => {
    const { container } = render(<StrengthMethodologyGuideCard defaultOpen={false} />);
    const summary = `${MG_GUIDE_ITEMS.length} пунктов · ${MG_EVIDENCE_ROWS.length} тегов доказательности · ${MG_SECTIONS.length} разделов`;
    expect(textOf(container.querySelector('.ss-sec-sum'))).toBe(summary);
  });

  it('начальный статус «Показано N из M пунктов» с role=status', () => {
    const { container } = render(<StrengthMethodologyGuideCard />);
    const status = container.querySelector('[data-ss="methodology-guide-status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(textOf(status)).toContain(`Показано ${MG_GUIDE_ITEMS.length} из ${MG_GUIDE_ITEMS.length} пунктов`);
    expect(textOf(status)).toContain(`из ${MG_EVIDENCE_ROWS.length} тегов доказательности`);
    expect(container.querySelector('[data-ss="methodology-guide-empty"]')).toBeNull();
  });
});

describe('StrengthMethodologyGuideCard: поиск', () => {
  it('фильтрует пункты и реестр, обновляет статус, пустое состояние и возврат', () => {
    const { container } = render(<StrengthMethodologyGuideCard />);
    const input = container.querySelector('[data-ss="methodology-guide-search"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('type')).toBe('search');
    expect(input.getAttribute('aria-label')).toBe('Поиск по методике и доказательности');

    fireEvent.change(input, { target: { value: 'тейпер' } });
    const expectedItems = searchMgGuide('тейпер');
    const expectedEvidence = searchMgEvidence('тейпер');
    expect(expectedItems.length).toBeGreaterThan(0);
    expect(expectedEvidence.map((r) => r.id)).toEqual(['TAPER']);
    expect(container.querySelectorAll('[data-mg-item]')).toHaveLength(expectedItems.length);
    expect(idsOf(container, '[data-mg-item]').sort()).toEqual(expectedItems.map((i) => i.id).sort());
    expect(container.querySelectorAll('[data-mg-evidence]')).toHaveLength(expectedEvidence.length);
    expect(container.querySelector('[data-mg-evidence="TAPER"]')).toBeTruthy();
    expect(container.querySelector('[data-mg-evidence="VBT20"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="methodology-guide-status"]'))).toContain(
      `Показано ${expectedItems.length} из ${MG_GUIDE_ITEMS.length} пунктов`,
    );
    expect(container.querySelector('[data-ss="methodology-guide-empty"]')).toBeNull();

    fireEvent.change(input, { target: { value: 'HRV' } });
    const hrvItems = searchMgGuide('HRV');
    const hrvEvidence = searchMgEvidence('HRV');
    expect(hrvItems.length).toBeGreaterThan(0);
    expect(hrvEvidence.map((r) => r.id)).toEqual(['HRV']);
    expect(container.querySelectorAll('[data-mg-item]')).toHaveLength(hrvItems.length);
    expect(container.querySelector('[data-mg-evidence="HRV"]')).toBeTruthy();
    expect(container.querySelector('[data-mg-evidence="TAPER"]')).toBeNull();

    fireEvent.change(input, { target: { value: 'zzzz' } });
    const empty = container.querySelector('[data-ss="methodology-guide-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toContain('Ничего не найдено');
    expect(container.querySelectorAll('[data-mg-item]').length).toBe(0);
    expect(container.querySelectorAll('[data-mg-evidence]').length).toBe(0);
    expect(container.querySelector('[data-ss="methodology-guide-evidence"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="methodology-guide-status"]'))).toContain(
      `Показано 0 из ${MG_GUIDE_ITEMS.length} пунктов`,
    );

    fireEvent.change(input, { target: { value: '   ' } });
    expect(container.querySelector('[data-ss="methodology-guide-empty"]')).toBeNull();
    expect(container.querySelectorAll('[data-mg-item]')).toHaveLength(MG_GUIDE_ITEMS.length);
    expect(container.querySelectorAll('[data-mg-evidence]')).toHaveLength(9);
    expect(container.querySelector('[data-ss="methodology-guide-evidence"]')).toBeTruthy();
  });
});

describe('StrengthMethodologyGuideCard: APK-контракт', () => {
  it('без select/checkbox/confirm/window.open/download/clipboard и печати', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);

    const { container } = render(<StrengthMethodologyGuideCard />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('поиск type=search ≥44px / 16px / 100%, все тап-таргеты ≥44px, статусы role=status', () => {
    const { container } = render(<StrengthMethodologyGuideCard />);
    const input = container.querySelector('[data-ss="methodology-guide-search"]') as HTMLInputElement;
    expect(input.getAttribute('type')).toBe('search');
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(input.style.fontSize)).toBe(16);
    expect(input.style.width).toBe('100%');

    const targets = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) {
      expect(parseFloat(t.style.minHeight || '0'), `tap target ${t.tagName}`).toBeGreaterThanOrEqual(44);
    }

    expect(container.querySelector('[data-ss="methodology-guide-status"]')?.getAttribute('role')).toBe('status');
    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect(container.querySelector('[data-ss="methodology-guide-empty"]')?.getAttribute('role')).toBe('status');
  });
});

describe('StrengthMethodologyGuideCard: честное копирование пунктов', () => {
  it('у каждого пункта кнопка copy type=button ≥44px; resolve → статус «Скопировано: title» и текст пункта', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    try {
      setClipboard({ writeText });
      const { container } = render(<StrengthMethodologyGuideCard />);
      const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="methodology-guide-copy"]'));
      expect(buttons).toHaveLength(MG_GUIDE_ITEMS.length);
      for (const item of MG_GUIDE_ITEMS) {
        const btn = container.querySelector(
          `[data-mg-item="${item.id}"] [data-ss="methodology-guide-copy"]`,
        ) as HTMLButtonElement | null;
        expect(btn, item.id).toBeTruthy();
        expect(btn!.getAttribute('type')).toBe('button');
        expect(btn!.getAttribute('data-copy-id')).toBe(item.id);
        expect(btn!.getAttribute('aria-label')).toBe(`Скопировать: ${item.title}`);
        expect(parseFloat(btn!.style.minHeight || '0'), item.id).toBeGreaterThanOrEqual(44);
      }

      const sample = MG_GUIDE_ITEMS.find((i) => i.id === 'attempts-iwf-rules')!;
      const btn = container.querySelector(
        '[data-mg-item="attempts-iwf-rules"] [data-ss="methodology-guide-copy"]',
      ) as HTMLButtonElement;
      fireEvent.click(btn);
      expect(container.querySelector('[data-ss="methodology-guide-copy-status"]')).toBeNull();
      await waitFor(() => {
        const status = container.querySelector('[data-ss="methodology-guide-copy-status"]');
        expect(status?.textContent).toBe(`Скопировано: ${sample.title}`);
      });
      const status = container.querySelector('[data-ss="methodology-guide-copy-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.getAttribute('data-copy-ok')).toBe('ok');
      expect(container.querySelectorAll('[data-ss="methodology-guide-copy-status"]')).toHaveLength(1);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0][0]).toBe(mgGuideItemAsText(sample));
    } finally {
      restoreClipboard(orig);
    }
  });

  it('reject → статус «Не удалось скопировать — буфер недоступен» (data-copy-ok=fail)', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      const { container } = render(<StrengthMethodologyGuideCard />);
      const btn = container.querySelector(
        '[data-mg-item="taper-wl"] [data-ss="methodology-guide-copy"]',
      ) as HTMLButtonElement;
      fireEvent.click(btn);
      await waitFor(() => {
        const status = container.querySelector('[data-ss="methodology-guide-copy-status"]');
        expect(status?.textContent).toBe('Не удалось скопировать — буфер недоступен');
      });
      const status = container.querySelector('[data-ss="methodology-guide-copy-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.getAttribute('data-copy-ok')).toBe('fail');
      expect(container.querySelectorAll('[data-ss="methodology-guide-copy-status"]')).toHaveLength(1);
    } finally {
      restoreClipboard(orig);
    }
  });
});
