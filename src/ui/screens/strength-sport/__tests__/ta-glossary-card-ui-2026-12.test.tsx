/**
 * ta-glossary-card-ui-2026-12.test.tsx — словарь терминов и FAQ ТА/стронга (Волна 6):
 * ≥24 терминов и ≥6 FAQ, категории, поиск (регистр/ё→е), статус и пустое состояние,
 * честные ответы (placeholder 60/80/100/120, «нет данных» по рекордам),
 * только kit-инпут ≥44px, без select/checkbox/confirm/download/clipboard.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import {
  GLOSSARY_CATEGORIES,
  STRENGTH_GLOSSARY_FAQ,
  STRENGTH_GLOSSARY_TERMS,
  StrengthGlossaryCard,
} from '../StrengthGlossaryCard';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthGlossaryCard.tsx'), 'utf8');

afterEach(() => {
  cleanup();
});

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

describe('StrengthGlossaryCard: структура и контент', () => {
  it('≥24 терминов, ≥6 FAQ, 5 категорий, корень data-ss="glossary-card"', () => {
    expect(STRENGTH_GLOSSARY_TERMS.length).toBeGreaterThanOrEqual(24);
    expect(STRENGTH_GLOSSARY_FAQ.length).toBeGreaterThanOrEqual(6);

    const { container } = render(<StrengthGlossaryCard />);
    expect(container.querySelector('[data-ss="glossary-card"]')).toBeTruthy();

    const termEls = container.querySelectorAll('[data-glossary-kind="term"]');
    const faqEls = container.querySelectorAll('[data-glossary-kind="faq"]');
    expect(termEls.length).toBe(STRENGTH_GLOSSARY_TERMS.length);
    expect(faqEls.length).toBe(STRENGTH_GLOSSARY_FAQ.length);

    const categoryById = new Map(GLOSSARY_CATEGORIES.map((c) => [c.id, c.label]));
    for (const c of GLOSSARY_CATEGORIES) {
      expect(container.querySelector(`[data-glossary-category-heading="${c.id}"]`), `заголовок ${c.id}`).toBeTruthy();
      expect(
        container.querySelector(`[data-glossary-kind][data-glossary-category="${c.id}"]`),
        `записи категории ${c.id}`,
      ).toBeTruthy();
    }

    const ids = [...STRENGTH_GLOSSARY_TERMS, ...STRENGTH_GLOSSARY_FAQ].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const item of STRENGTH_GLOSSARY_TERMS) {
      expect(item.term.length, item.id).toBeGreaterThan(1);
      expect(item.definition.length, item.id).toBeGreaterThan(20);
      expect(item.categoryLabel, item.id).toBe(categoryById.get(item.category));
      const el = container.querySelector(`[data-glossary-term="${item.id}"]`);
      expect(el, item.id).toBeTruthy();
      expect(el!.getAttribute('data-glossary-kind')).toBe('term');
      expect(textOf(el)).toContain(item.term);
      expect(textOf(el)).toContain(item.definition);
    }
    for (const item of STRENGTH_GLOSSARY_FAQ) {
      expect(item.question.length, item.id).toBeGreaterThan(5);
      expect(item.definition.length, item.id).toBeGreaterThan(20);
      expect(item.categoryLabel, item.id).toBe(categoryById.get(item.category));
      const el = container.querySelector(`[data-glossary-term="${item.id}"]`);
      expect(el, item.id).toBeTruthy();
      expect(el!.getAttribute('data-glossary-kind')).toBe('faq');
      expect(textOf(el)).toContain(item.question);
      expect(textOf(el)).toContain(item.definition);
    }

    expect(textOf(container.querySelector('[data-ss="glossary-disclaimer"]'))).toBe(
      'Материал — образовательный словарь приложения, не медицинская рекомендация; численные параметры методики — настройки, а не гарантия результата.',
    );
  });

  it('placeholder-ПМ объяснён честно: 60/80/100/120 + демо/placeholder', () => {
    const { container } = render(<StrengthGlossaryCard />);
    const term = container.querySelector('[data-glossary-term="placeholder_pm"]') as HTMLElement | null;
    expect(term).toBeTruthy();
    const txt = textOf(term).toLowerCase();
    expect(txt).toContain('60/80/100/120');
    expect(txt).toContain('демо');
    expect(txt).toContain('placeholder');
    const faq = container.querySelector('[data-glossary-term="faq_placeholder"]') as HTMLElement | null;
    expect(textOf(faq).toLowerCase()).toContain('60/80/100/120');
  });

  it('FAQ про официальные рекорды/формулы честно говорит «нет данных»', () => {
    const { container } = render(<StrengthGlossaryCard />);
    const faq = container.querySelector('[data-glossary-term="faq_official_records"]') as HTMLElement | null;
    expect(faq).toBeTruthy();
    expect(faq!.getAttribute('data-glossary-kind')).toBe('faq');
    const txt = textOf(faq);
    expect(txt).toContain('нет данных');
    expect(txt).toContain('Robi');
    expect(txt).toContain('BVDG');

    const rct = container.querySelector('[data-glossary-term="faq_volume_rct"]') as HTMLElement | null;
    expect(textOf(rct)).toContain('нет данных');
  });
});

describe('StrengthGlossaryCard: поиск', () => {
  it('фильтрует без учёта регистра и ё→е, обновляет role=status, пустое состояние и возврат', () => {
    const { container } = render(<StrengthGlossaryCard />);
    const input = container.querySelector('[data-ss="glossary-search"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(input!.getAttribute('type')).toBe('search');
    expect(input!.getAttribute('aria-label')).toBe('Поиск по словарю терминов');
    expect(input!.getAttribute('placeholder')).toBe('Поиск по терминам и FAQ…');

    const status = () => container.querySelector('[data-ss="glossary-search-status"]') as HTMLElement;
    expect(status().getAttribute('role')).toBe('status');
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(textOf(status())).toContain(
      `Показано ${STRENGTH_GLOSSARY_TERMS.length} из ${STRENGTH_GLOSSARY_TERMS.length} терминов`,
    );
    expect(textOf(status())).toContain(`из ${STRENGTH_GLOSSARY_FAQ.length} вопросов FAQ`);

    fireEvent.change(input!, { target: { value: 'ЙОК' } });
    expect(container.querySelector('[data-glossary-term="yoke"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-term="snatch"]')).toBeNull();
    expect(textOf(status())).toMatch(/Показано [1-9]\d* из \d+ терминов/);
    expect(container.querySelector('[data-ss="glossary-empty"]')).toBeNull();

    fireEvent.change(input!, { target: { value: 'rpe' } });
    expect(container.querySelector('[data-glossary-term="rpe"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-term="faq_rpe_cap"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-term="yoke"]')).toBeNull();

    fireEvent.change(input!, { target: { value: 'placeholder' } });
    expect(container.querySelector('[data-glossary-term="placeholder_pm"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-term="faq_placeholder"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-term="rpe"]')).toBeNull();

    fireEvent.change(input!, { target: { value: 'объем' } });
    expect(container.querySelector('[data-glossary-term="volume"]')).toBeTruthy();

    fireEvent.change(input!, { target: { value: 'щщщ-нет-такого' } });
    const empty = container.querySelector('[data-ss="glossary-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toBe('Ничего не найдено — попробуйте другое слово или откройте FAQ.');
    expect(container.querySelectorAll('[data-glossary-kind]').length).toBe(0);
    expect(textOf(status())).toContain('Показано 0 из');

    fireEvent.change(input!, { target: { value: '   ' } });
    expect(container.querySelector('[data-ss="glossary-empty"]')).toBeNull();
    expect(container.querySelectorAll('[data-glossary-kind="term"]').length).toBe(STRENGTH_GLOSSARY_TERMS.length);
    expect(container.querySelectorAll('[data-glossary-kind="faq"]').length).toBe(STRENGTH_GLOSSARY_FAQ.length);
  });
});

describe('StrengthGlossaryCard: lazyBody', () => {
  it('defaultOpen=false — тело не монтируется до раскрытия; defaultOpen=true — тело есть сразу', () => {
    const closed = render(<StrengthGlossaryCard defaultOpen={false} />);
    expect(closed.container.querySelector('[data-ss="glossary-search"]')).toBeNull();
    expect(closed.container.querySelectorAll('[data-glossary-kind]').length).toBe(0);
    expect(closed.container.textContent || '').toContain('терминов');
    const head = closed.container.querySelector('button.ss-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(closed.container.querySelector('[data-ss="glossary-search"]')).toBeTruthy();
    expect(closed.container.querySelectorAll('[data-glossary-kind]').length).toBeGreaterThan(0);
    cleanup();

    const opened = render(<StrengthGlossaryCard />);
    expect(opened.container.querySelector('[data-ss="glossary-search"]')).toBeTruthy();
    expect(opened.container.querySelectorAll('[data-glossary-kind]').length).toBeGreaterThan(0);
  });
});

describe('StrengthGlossaryCard: APK-контракт', () => {
  it('только kit-инпут: без select/checkbox/confirm/window.open/download/clipboard', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);

    const { container } = render(<StrengthGlossaryCard />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('поиск и кнопка-шапка ≥44px, ширина поиска 100%, статус role=status', () => {
    const { container } = render(<StrengthGlossaryCard />);
    const input = container.querySelector('[data-ss="glossary-search"]') as HTMLInputElement;
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(input.style.width).toBe('100%');

    const targets = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) {
      expect(parseFloat(t.style.minHeight || '0'), `tap target ${t.tagName}`).toBeGreaterThanOrEqual(44);
    }

    const status = container.querySelector('[data-ss="glossary-search-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    const emptyRole = (() => {
      fireEvent.change(container.querySelector('[data-ss="glossary-search"]') as HTMLInputElement, {
        target: { value: 'щщщ-нет-такого' },
      });
      return container.querySelector('[data-ss="glossary-empty"]') as HTMLElement | null;
    })();
    expect(emptyRole?.getAttribute('role')).toBe('status');
  });
});
