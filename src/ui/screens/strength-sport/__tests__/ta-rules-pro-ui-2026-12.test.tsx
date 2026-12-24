/**
 * ta-rules-pro-ui-2026-12.test.tsx — UI справочной карточки правил соревнований ТА (Волна 7):
 * root data-ss="ta-rules-pro", секции/записи = TA_RULES_ROWS, поиск type="search" ≥44px,
 * статус role=status, «карточк»/«20» фильтруют, «zzzz» → пустое состояние, version note и
 * честные «нет данных» (Robi/BVDG), источник у записи, kit-инпут без hostile-API.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthTaRulesCard } from '../StrengthTaRulesCard';
import {
  TA_RULES_ROWS,
  TA_RULES_SECTIONS,
  TA_RULES_VERSION_NOTE,
  getTaRule,
  searchTaRules,
  taRuleAsText,
} from '../../../../engines/strength-sport/strength-sport-ta-rules.engine';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthTaRulesCard.tsx'), 'utf8');
const DISCLAIMER =
  'Образовательный справочник, не официальный документ федерации; регламент конкретных соревнований — у организаторов.';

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

describe('StrengthTaRulesCard: структура и контент', () => {
  it('рендер без пропсов: root data-ss, все секции и записи = TA_RULES_ROWS.length, summary', () => {
    const { container } = render(<StrengthTaRulesCard />);
    expect(container.querySelector('[data-ss="ta-rules-pro"]')).toBeTruthy();
    expect(textOf(container)).toContain('Правила соревнований ТА — PRO');
    expect(textOf(container)).toContain('IWF TCRR 2025 (выдержки репо) · попытки · таймеры · весовые · Sinclair/GAMX');

    const rows = container.querySelectorAll('[data-ta-rule-id]');
    expect(rows.length).toBe(TA_RULES_ROWS.length);
    const sections = container.querySelectorAll('[data-ta-rules-section]');
    expect(sections.length).toBe(TA_RULES_SECTIONS.length);
    for (const section of TA_RULES_SECTIONS) {
      expect(container.querySelector(`[data-ta-rules-section="${section.id}"]`), section.id).toBeTruthy();
      expect(container.querySelector(`[data-ta-rules-section-heading="${section.id}"]`), section.id).toBeTruthy();
      expect(
        container.querySelector(`[data-ta-rules-section="${section.id}"] [data-ta-rule-id]`),
        `записи ${section.id}`,
      ).toBeTruthy();
    }

    for (const row of TA_RULES_ROWS) {
      const el = container.querySelector(`[data-ta-rule-id="${row.id}"]`) as HTMLElement | null;
      expect(el, row.id).toBeTruthy();
      expect(el!.getAttribute('data-ta-rule-evidence')).toBe(row.evidence);
      const text = textOf(el);
      expect(text, row.id).toContain(row.title);
      expect(text, row.id).toContain(row.body);
      expect(text, row.id).toContain(row.source);
    }

    // summary появляется при сворачивании
    const head = container.querySelector('button[aria-expanded]') as HTMLButtonElement | null;
    expect(head).toBeTruthy();
    expect(head!.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(head!);
    expect(textOf(container)).toContain(`${TA_RULES_ROWS.length} пунктов · ${TA_RULES_SECTIONS.length} разделов`);
  });

  it('у записи виден источник, evidence-подпись; есть «официальное правило (выдержка репо)» и «нет данных»', () => {
    const { container } = render(<StrengthTaRulesCard />);

    const rule = getTaRule('attempt_20kg_rule')!;
    const el = container.querySelector('[data-ta-rule-id="attempt_20kg_rule"]') as HTMLElement | null;
    expect(el).toBeTruthy();
    expect(textOf(el)).toContain(rule.source);
    expect(textOf(el!.querySelector('[data-ta-rule-source]'))).toContain(rule.source);
    expect(textOf(el)).toContain('официальное правило (выдержка репо)');

    const noData = container.querySelector('[data-ta-rule-id="scoring_robi_bvdg_records"]') as HTMLElement | null;
    expect(noData).toBeTruthy();
    expect(textOf(noData)).toContain('нет данных');
    expect(textOf(noData)).toContain('Robi');
    expect(textOf(noData)).toContain('BVDG');
    expect(noData!.getAttribute('data-ta-rule-evidence')).toBe('no_data');
  });

  it('внизу видны version note и дисклеймер', () => {
    const { container } = render(<StrengthTaRulesCard />);
    const note = container.querySelector('[data-ss="ta-rules-pro-note"]') as HTMLElement | null;
    expect(note).toBeTruthy();
    const text = textOf(note);
    expect(text).toContain(TA_RULES_VERSION_NOTE);
    expect(text).toContain(DISCLAIMER);
    expect(text).toContain('Robi');
    expect(text).toContain('BVDG');
    expect(text).toContain('нет данных');
  });
});

describe('StrengthTaRulesCard: поиск', () => {
  it('type=search с aria-label, minHeight≥44, fontSize 16; статус role=status и пустое состояние', () => {
    const { container } = render(<StrengthTaRulesCard />);
    const input = container.querySelector('[data-ss="ta-rules-pro-search"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(input!.getAttribute('type')).toBe('search');
    expect(input!.getAttribute('aria-label')).toBe('Поиск по правилам соревнований ТА');
    expect(parseFloat(input!.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(input!.style.fontSize)).toBeGreaterThanOrEqual(16);

    const status = () => container.querySelector('[data-ss="ta-rules-pro-status"]') as HTMLElement;
    expect(status().getAttribute('role')).toBe('status');
    expect(textOf(status())).toBe(`Показано ${TA_RULES_ROWS.length} из ${TA_RULES_ROWS.length} пунктов`);

    fireEvent.change(input!, { target: { value: 'карточк' } });
    const cardCount = searchTaRules('карточк').length;
    expect(cardCount).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-ta-rule-id]').length).toBe(cardCount);
    expect(container.querySelector('[data-ta-rule-id="timer_weight_changes"]')).toBeTruthy();
    expect(textOf(status())).toBe(`Показано ${cardCount} из ${TA_RULES_ROWS.length} пунктов`);
    expect(container.querySelector('[data-ss="ta-rules-pro-empty"]')).toBeNull();

    fireEvent.change(input!, { target: { value: '20' } });
    const twentyCount = searchTaRules('20').length;
    expect(twentyCount).toBeGreaterThan(0);
    expect(twentyCount).toBeLessThan(TA_RULES_ROWS.length);
    expect(container.querySelectorAll('[data-ta-rule-id]').length).toBe(twentyCount);
    expect(container.querySelector('[data-ta-rule-id="attempt_20kg_rule"]')).toBeTruthy();
    expect(textOf(status())).toBe(`Показано ${twentyCount} из ${TA_RULES_ROWS.length} пунктов`);

    fireEvent.change(input!, { target: { value: 'zzzz' } });
    expect(container.querySelectorAll('[data-ta-rule-id]').length).toBe(0);
    const empty = container.querySelector('[data-ss="ta-rules-pro-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toContain('Ничего не найдено');
    expect(textOf(status())).toBe(`Показано 0 из ${TA_RULES_ROWS.length} пунктов`);

    fireEvent.change(input!, { target: { value: '   ' } });
    expect(container.querySelector('[data-ss="ta-rules-pro-empty"]')).toBeNull();
    expect(container.querySelectorAll('[data-ta-rule-id]').length).toBe(TA_RULES_ROWS.length);
    expect(textOf(status())).toBe(`Показано ${TA_RULES_ROWS.length} из ${TA_RULES_ROWS.length} пунктов`);
  });
});

describe('StrengthTaRulesCard: APK-контракт', () => {
  it('без hostile-API: нет select/checkbox/confirm/open/print/download/clipboard', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);
    expect(SOURCE).not.toMatch(/clipboard\.writeText/);

    const { container } = render(<StrengthTaRulesCard />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('все button/input — тач-цели ≥44px; поиск шириной 100%', () => {
    const { container } = render(<StrengthTaRulesCard />);
    const input = container.querySelector('[data-ss="ta-rules-pro-search"]') as HTMLInputElement;
    expect(input.style.width).toBe('100%');

    const targets = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      expect(parseFloat(target.style.minHeight || '0'), `tap target ${target.tagName}`).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('StrengthTaRulesCard: честное копирование правил', () => {
  it('у каждой строки есть кнопка copy type=button ≥44px с aria-label; resolve → статус «Скопировано: title»', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    try {
      setClipboard({ writeText });
      const { container } = render(<StrengthTaRulesCard />);
      const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="ta-rules-pro-copy"]'));
      expect(buttons).toHaveLength(TA_RULES_ROWS.length);
      for (const row of TA_RULES_ROWS) {
        const btn = container.querySelector(
          `[data-ta-rule-id="${row.id}"] [data-ss="ta-rules-pro-copy"]`,
        ) as HTMLButtonElement | null;
        expect(btn, row.id).toBeTruthy();
        expect(btn!.getAttribute('type')).toBe('button');
        expect(btn!.getAttribute('data-copy-id')).toBe(row.id);
        expect(btn!.getAttribute('aria-label')).toBe(`Скопировать: ${row.title}`);
        expect(parseFloat(btn!.style.minHeight || '0'), row.id).toBeGreaterThanOrEqual(44);
      }

      const sample = getTaRule('attempt_20kg_rule')!;
      const btn = container.querySelector(
        '[data-ta-rule-id="attempt_20kg_rule"] [data-ss="ta-rules-pro-copy"]',
      ) as HTMLButtonElement;
      fireEvent.click(btn);
      expect(container.querySelector('[data-ss="ta-rules-pro-copy-status"]')).toBeNull();
      await waitFor(() => {
        const status = container.querySelector('[data-ss="ta-rules-pro-copy-status"]');
        expect(status?.textContent).toBe(`Скопировано: ${sample.title}`);
      });
      const status = container.querySelector('[data-ss="ta-rules-pro-copy-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.getAttribute('data-copy-ok')).toBe('ok');
      expect(container.querySelectorAll('[data-ss="ta-rules-pro-copy-status"]')).toHaveLength(1);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0][0]).toBe(taRuleAsText(sample));
    } finally {
      restoreClipboard(orig);
    }
  });

  it('reject → статус «Не удалось скопировать — буфер недоступен» (data-copy-ok=fail)', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      const { container } = render(<StrengthTaRulesCard />);
      const btn = container.querySelector(
        '[data-ta-rule-id="timer_weight_changes"] [data-ss="ta-rules-pro-copy"]',
      ) as HTMLButtonElement;
      fireEvent.click(btn);
      await waitFor(() => {
        const status = container.querySelector('[data-ss="ta-rules-pro-copy-status"]');
        expect(status?.textContent).toBe('Не удалось скопировать — буфер недоступен');
      });
      const status = container.querySelector('[data-ss="ta-rules-pro-copy-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.getAttribute('data-copy-ok')).toBe('fail');
      expect(container.querySelectorAll('[data-ss="ta-rules-pro-copy-status"]')).toHaveLength(1);
    } finally {
      restoreClipboard(orig);
    }
  });
});
