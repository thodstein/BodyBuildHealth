/**
 * ta-glossary-pro-ui-2026-12.test.tsx — UI глоссария PRO (Волна 7):
 * рендер без пропсов, все термины/FAQ/категории на месте, поиск и статус,
 * пустое состояние, дисклеймер, source в записях, только kit-инпут ≥44px,
 * без select/checkbox/confirm/download/clipboard.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthGlossaryProCard } from '../StrengthGlossaryProCard';
import {
  GLOSSARY_PRO_CATEGORIES,
  GLOSSARY_PRO_FAQ,
  GLOSSARY_PRO_TERMS,
  glossaryProFaqAsText,
  glossaryProTermAsText,
} from '../../../../engines/strength-sport/strength-sport-glossary-pro';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthGlossaryProCard.tsx'), 'utf8');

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

describe('StrengthGlossaryProCard: структура и контент', () => {
  it('рендер без пропсов: data-ss, все термины/FAQ и 4 категории', () => {
    const { container } = render(<StrengthGlossaryProCard />);
    expect(container.querySelector('[data-ss="glossary-pro"]')).toBeTruthy();

    const termEls = container.querySelectorAll('[data-glossary-pro-kind="term"]');
    const faqEls = container.querySelectorAll('[data-glossary-pro-kind="faq"]');
    expect(termEls.length).toBe(GLOSSARY_PRO_TERMS.length);
    expect(faqEls.length).toBe(GLOSSARY_PRO_FAQ.length);
    expect(GLOSSARY_PRO_TERMS.length).toBeGreaterThanOrEqual(32);
    expect(GLOSSARY_PRO_FAQ.length).toBeGreaterThanOrEqual(8);

    for (const category of GLOSSARY_PRO_CATEGORIES) {
      expect(container.querySelector(`[data-glossary-pro-category="${category.id}"]`), category.id).toBeTruthy();
      const heading = container.querySelector(`[data-glossary-pro-category-heading="${category.id}"]`);
      expect(textOf(heading), category.id).toContain(category.label);
      expect(
        container.querySelector(`[data-glossary-pro-kind][data-glossary-pro-entry-category="${category.id}"]`),
        `записи категории ${category.id}`,
      ).toBeTruthy();
    }

    for (const item of GLOSSARY_PRO_TERMS) {
      const el = container.querySelector(`[data-glossary-pro-term="${item.id}"]`);
      expect(el, item.id).toBeTruthy();
      expect(el!.getAttribute('data-glossary-pro-kind')).toBe('term');
      expect(el!.getAttribute('data-glossary-pro-entry-category')).toBe(item.category);
      const txt = textOf(el);
      expect(txt, item.id).toContain(item.term);
      expect(txt, item.id).toContain(item.definition);
      if (item.note) expect(txt, `${item.id}.note`).toContain(item.note);
      if (item.source) expect(txt, `${item.id}.source`).toContain(item.source);
    }

    for (const item of GLOSSARY_PRO_FAQ) {
      const el = container.querySelector(`[data-glossary-pro-faq="${item.id}"]`);
      expect(el, item.id).toBeTruthy();
      expect(el!.getAttribute('data-glossary-pro-kind')).toBe('faq');
      expect(el!.getAttribute('data-glossary-pro-entry-category')).toBe(item.category);
      const txt = textOf(el);
      expect(txt, item.id).toContain(item.question);
      expect(txt, item.id).toContain(item.definition);
      if (item.note) expect(txt, `${item.id}.note`).toContain(item.note);
      if (item.source) expect(txt, `${item.id}.source`).toContain(item.source);
    }
  });

  it('summary/title/subtitle при сворачивании и точный дисклеймер', () => {
    const open = render(<StrengthGlossaryProCard />);
    expect(textOf(open.container.querySelector('[data-ss="glossary-pro"]'))).toContain(
      'IWF · форматы/ивенты стронга · женщины/Masters/youth · уровни доказательности',
    );
    cleanup();

    const { container } = render(<StrengthGlossaryProCard defaultOpen={false} />);
    const root = container.querySelector('[data-ss="glossary-pro"]') as HTMLElement;
    const txt = textOf(root);
    expect(txt).toContain('Глоссарий PRO: правила, стронг, атлеты, доказательность');
    expect(txt).toContain(`${GLOSSARY_PRO_TERMS.length} терминов · ${GLOSSARY_PRO_FAQ.length} вопросов FAQ`);
    expect(root.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('дисклеймер и честные «нет данных» (Robi/BVDG/рекорды) видны', () => {
    const { container } = render(<StrengthGlossaryProCard />);
    const disclaimer = container.querySelector('[data-ss="glossary-pro-disclaimer"]');
    expect(textOf(disclaimer)).toBe(
      'Образовательный словарь приложения, не официальный документ федерации и не медицинская рекомендация; регламент конкретных соревнований задаёт организатор; при боли/травме — к специалисту.',
    );
    expect(textOf(disclaimer)).toContain('не медицинская рекомендация');

    const fed = textOf(container.querySelector('[data-glossary-pro-term="ev_fed_unavailable"]'));
    expect(fed).toContain('нет данных');
    expect(fed).toContain('Robi');
    expect(fed).toContain('BVDG');
    expect(fed).toContain('рекорд');

    const faq = textOf(container.querySelector('[data-glossary-pro-faq="faq_robi_bvdg_records"]'));
    expect(faq).toContain('нет данных');
    expect(faq).toContain('Robi');
    expect(faq).toContain('BVDG');
    expect(faq).toContain('рекорд');

    const rule20 = textOf(container.querySelector('[data-glossary-pro-term="rules_20kg"]'));
    expect(rule20).toContain('20 кг');
    expect(rule20).toContain('Источник:');
    expect(rule20).toContain('strength-sport-attempts.engine.ts');
  });
});

describe('StrengthGlossaryProCard: поиск и статус', () => {
  it('поиск «20 кг» / «medley» / «Sinclair» / «нет данных» фильтрует и обновляет role=status', () => {
    const { container } = render(<StrengthGlossaryProCard />);
    const input = container.querySelector('[data-ss="glossary-pro-search"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('type')).toBe('search');
    expect(input.getAttribute('aria-label')).toBe('Поиск по глоссарию PRO');
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(input.style.fontSize)).toBeGreaterThanOrEqual(16);
    expect(input.style.width).toBe('100%');

    const status = () => container.querySelector('[data-ss="glossary-pro-status"]') as HTMLElement;
    expect(status().getAttribute('role')).toBe('status');
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(textOf(status())).toBe(
      `Показано ${GLOSSARY_PRO_TERMS.length} из ${GLOSSARY_PRO_TERMS.length} терминов и ${GLOSSARY_PRO_FAQ.length} из ${GLOSSARY_PRO_FAQ.length} вопросов FAQ`,
    );

    fireEvent.change(input, { target: { value: '20 кг' } });
    expect(container.querySelector('[data-glossary-pro-term="rules_20kg"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-faq="faq_opener_20kg"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-term="rules_sinclair"]')).toBeNull();
    expect(container.querySelectorAll('[data-glossary-pro-kind="term"]').length).toBeLessThan(
      GLOSSARY_PRO_TERMS.length,
    );
    expect(textOf(status())).toContain(`из ${GLOSSARY_PRO_TERMS.length} терминов`);
    expect(textOf(status())).toContain(`из ${GLOSSARY_PRO_FAQ.length} вопросов FAQ`);

    fireEvent.change(input, { target: { value: 'medley' } });
    expect(container.querySelector('[data-glossary-pro-term="sm_format_medley"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-faq="faq_medley_loading_ladder"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-term="rules_20kg"]')).toBeNull();

    fireEvent.change(input, { target: { value: 'Sinclair' } });
    expect(container.querySelector('[data-glossary-pro-term="rules_sinclair"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-faq="faq_sinclair_gamx_q"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-term="sm_format_medley"]')).toBeNull();

    fireEvent.change(input, { target: { value: 'нет данных' } });
    expect(container.querySelector('[data-glossary-pro-term="ev_no_data"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-faq="faq_robi_bvdg_records"]')).toBeTruthy();
    expect(container.querySelector('[data-glossary-pro-faq="faq_sm_unified_rules"]')).toBeTruthy();
  });

  it('неизвестный запрос → пустое состояние role=status; пробелы возвращают всё', () => {
    const { container } = render(<StrengthGlossaryProCard />);
    const input = container.querySelector('[data-ss="glossary-pro-search"]') as HTMLInputElement;
    const status = () => container.querySelector('[data-ss="glossary-pro-status"]') as HTMLElement;

    fireEvent.change(input, { target: { value: 'zzzz-нет-такого' } });
    const empty = container.querySelector('[data-ss="glossary-pro-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toBe('Ничего не найдено — попробуйте другое слово или откройте FAQ.');
    expect(container.querySelectorAll('[data-glossary-pro-kind]').length).toBe(0);
    expect(container.querySelectorAll('[data-glossary-pro-category]').length).toBe(0);
    expect(textOf(status())).toContain('Показано 0 из');

    fireEvent.change(input, { target: { value: '   ' } });
    expect(container.querySelector('[data-ss="glossary-pro-empty"]')).toBeNull();
    expect(container.querySelectorAll('[data-glossary-pro-kind="term"]').length).toBe(GLOSSARY_PRO_TERMS.length);
    expect(container.querySelectorAll('[data-glossary-pro-kind="faq"]').length).toBe(GLOSSARY_PRO_FAQ.length);
    expect(container.querySelectorAll('[data-glossary-pro-category]').length).toBe(GLOSSARY_PRO_CATEGORIES.length);
  });
});

describe('StrengthGlossaryProCard: APK-контракт', () => {
  it('исходник без hostile API: select/checkbox/confirm/open/print/download/clipboard', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);
    expect(SOURCE).not.toMatch(/clipboard\.writeText/);

    const { container } = render(<StrengthGlossaryProCard />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('все button/input — цели ≥44px, поиск type=search, role=status на статусе и пустом состоянии', () => {
    const { container } = render(<StrengthGlossaryProCard />);
    const targets = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) {
      expect(parseFloat(t.style.minHeight || '0'), `tap target ${t.tagName}`).toBeGreaterThanOrEqual(44);
    }

    const input = container.querySelector('[data-ss="glossary-pro-search"]') as HTMLInputElement;
    expect(input.getAttribute('type')).toBe('search');

    const status = container.querySelector('[data-ss="glossary-pro-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');

    fireEvent.change(input, { target: { value: 'zzzz-нет-такого' } });
    expect(container.querySelector('[data-ss="glossary-pro-empty"]')?.getAttribute('role')).toBe('status');
  });
});

describe('StrengthGlossaryProCard: честное копирование терминов и FAQ', () => {
  it('у каждого термина/FAQ кнопка copy type=button ≥44px; resolve → статус «Скопировано: …» и текст записи', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    try {
      setClipboard({ writeText });
      const { container } = render(<StrengthGlossaryProCard />);
      const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="glossary-pro-copy"]'));
      expect(buttons).toHaveLength(GLOSSARY_PRO_TERMS.length + GLOSSARY_PRO_FAQ.length);

      for (const term of GLOSSARY_PRO_TERMS) {
        const btn = container.querySelector(
          `[data-glossary-pro-term="${term.id}"] [data-ss="glossary-pro-copy"]`,
        ) as HTMLButtonElement | null;
        expect(btn, term.id).toBeTruthy();
        expect(btn!.getAttribute('type')).toBe('button');
        expect(btn!.getAttribute('data-copy-id')).toBe(term.id);
        expect(btn!.getAttribute('aria-label')).toBe(`Скопировать: ${term.term}`);
        expect(parseFloat(btn!.style.minHeight || '0'), term.id).toBeGreaterThanOrEqual(44);
      }
      for (const faq of GLOSSARY_PRO_FAQ) {
        const btn = container.querySelector(
          `[data-glossary-pro-faq="${faq.id}"] [data-ss="glossary-pro-copy"]`,
        ) as HTMLButtonElement | null;
        expect(btn, faq.id).toBeTruthy();
        expect(btn!.getAttribute('type')).toBe('button');
        expect(btn!.getAttribute('data-copy-id')).toBe(faq.id);
        expect(btn!.getAttribute('aria-label')).toBe(`Скопировать: ${faq.question}`);
        expect(parseFloat(btn!.style.minHeight || '0'), faq.id).toBeGreaterThanOrEqual(44);
      }

      const term = GLOSSARY_PRO_TERMS.find((t) => t.id === 'rules_20kg')!;
      fireEvent.click(
        container.querySelector(
          '[data-glossary-pro-term="rules_20kg"] [data-ss="glossary-pro-copy"]',
        ) as HTMLButtonElement,
      );
      await waitFor(() => {
        const status = container.querySelector('[data-ss="glossary-pro-copy-status"]');
        expect(status?.textContent).toBe(`Скопировано: ${term.term}`);
      });
      let status = container.querySelector('[data-ss="glossary-pro-copy-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.getAttribute('data-copy-ok')).toBe('ok');
      expect(container.querySelectorAll('[data-ss="glossary-pro-copy-status"]')).toHaveLength(1);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0][0]).toBe(glossaryProTermAsText(term));

      const faq = GLOSSARY_PRO_FAQ.find((f) => f.id === 'faq_opener_20kg')!;
      fireEvent.click(
        container.querySelector(
          '[data-glossary-pro-faq="faq_opener_20kg"] [data-ss="glossary-pro-copy"]',
        ) as HTMLButtonElement,
      );
      await waitFor(() => {
        const st = container.querySelector('[data-ss="glossary-pro-copy-status"]');
        expect(st?.textContent).toBe(`Скопировано: ${faq.question}`);
      });
      status = container.querySelector('[data-ss="glossary-pro-copy-status"]') as HTMLElement;
      expect(status.getAttribute('data-copy-ok')).toBe('ok');
      expect(container.querySelectorAll('[data-ss="glossary-pro-copy-status"]')).toHaveLength(1);
      expect(writeText).toHaveBeenCalledTimes(2);
      expect(writeText.mock.calls[1][0]).toBe(glossaryProFaqAsText(faq));
    } finally {
      restoreClipboard(orig);
    }
  });

  it('reject → статус «Не удалось скопировать — буфер недоступен» (data-copy-ok=fail)', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      const { container } = render(<StrengthGlossaryProCard />);
      const btn = container.querySelector(
        '[data-glossary-pro-faq="faq_robi_bvdg_records"] [data-ss="glossary-pro-copy"]',
      ) as HTMLButtonElement;
      fireEvent.click(btn);
      await waitFor(() => {
        const status = container.querySelector('[data-ss="glossary-pro-copy-status"]');
        expect(status?.textContent).toBe('Не удалось скопировать — буфер недоступен');
      });
      const status = container.querySelector('[data-ss="glossary-pro-copy-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.getAttribute('data-copy-ok')).toBe('fail');
      expect(container.querySelectorAll('[data-ss="glossary-pro-copy-status"]')).toHaveLength(1);
    } finally {
      restoreClipboard(orig);
    }
  });
});
