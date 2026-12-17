/**
 * ta-sm-event-playbook-ui-2026-12.test.tsx — карточка «Справочник стронг-ивентов» (Волна 7):
 * рендер всех ивентов, поиск «йок»/пустое состояние, статус role=status, секции записи,
 * регламентная оговорка, только kit-инпут ≥44px и никаких hostile-API.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSmEventPlaybookCard } from '../StrengthSmEventPlaybookCard';
import { SM_EVENT_PLAYBOOK } from '../../../../engines/strength-sport/strength-sport-sm-event-playbook.engine';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthSmEventPlaybookCard.tsx'), 'utf8');
const SECTIONS: Array<[string, string]> = [
  ['setup', 'Сетап'],
  ['steps', 'Шаги'],
  ['cues', 'Cue'],
  ['mistakes', 'Типичные ошибки'],
  ['progression', 'Прогрессия'],
  ['safety', 'Безопасность'],
  ['rules', 'Регламент'],
];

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

function entryEls(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-sm-event-id]'));
}

describe('StrengthSmEventPlaybookCard: структура и контент', () => {
  it('рендерится без пропсов: root data-ss="sm-event-book", все ивенты и kind-атрибут', () => {
    const { container } = render(<StrengthSmEventPlaybookCard />);
    expect(container.querySelector('[data-ss="sm-event-book"]')).toBeTruthy();

    const entries = entryEls(container);
    expect(entries.length).toBe(SM_EVENT_PLAYBOOK.length);
    expect(entries.length).toBe(38);
    expect(entries.map((el) => el.getAttribute('data-sm-event-id'))).toEqual(SM_EVENT_PLAYBOOK.map((e) => e.id));
    for (const el of entries) {
      const id = el.getAttribute('data-sm-event-id')!;
      const expected = SM_EVENT_PLAYBOOK.find((e) => e.id === id)!;
      expect(el.getAttribute('data-sm-event-kind')).toBe(expected.eventClass);
      expect(textOf(el)).toContain(expected.label);
    }

    // summary карточки: число ивентов и источники/фазы
    const header = container.querySelector('[data-ss="sm-event-book"] .ss-sec-head') as HTMLElement | null;
    expect(header).toBeTruthy();
    expect(textOf(container.querySelector('[data-ss="sm-event-book"]'))).toContain('Справочник стронг-ивентов');
  });

  it('у записи видны все секции с подписями; есть rulesLine, источник и дисклеймер «не регламент»', () => {
    const { container } = render(<StrengthSmEventPlaybookCard />);
    const entry = container.querySelector('[data-sm-event-id="log_press"]') as HTMLElement | null;
    expect(entry).toBeTruthy();
    for (const [section, label] of SECTIONS) {
      const el = entry!.querySelector(`[data-sm-event-section="${section}"]`) as HTMLElement | null;
      expect(el, `section ${section}`).toBeTruthy();
      expect(textOf(el), `${section} label`).toContain(label);
    }
    const entryText = textOf(entry);
    expect(entryText).toContain('контест');
    expect(entryText).toContain('источник:');
    expect(entryText).toContain(SM_EVENT_PLAYBOOK.find((e) => e.id === 'log_press')!.rulesLine);

    const disclaimer = container.querySelector('[data-ss="sm-event-book-disclaimer"]') as HTMLElement | null;
    expect(disclaimer).toBeTruthy();
    expect(textOf(disclaimer)).toBe(
      'Образовательный методический ориентир, не регламент конкретных соревнований и не медицинская рекомендация; регламент (вес/дистанция/лимит/разворот) задаёт контест.',
    );
    const allText = textOf(container);
    expect(allText).toContain('контест');
    expect(allText).toContain('не регламент');
  });

  it('defaultOpen=false сворачивает шапку (aria-expanded=false), defaultOpen=true — раскрыта', () => {
    const closed = render(<StrengthSmEventPlaybookCard defaultOpen={false} />);
    const closedHead = closed.container.querySelector('.ss-sec-head') as HTMLButtonElement | null;
    expect(closedHead).toBeTruthy();
    expect(closedHead!.getAttribute('aria-expanded')).toBe('false');
    cleanup();

    const open = render(<StrengthSmEventPlaybookCard />);
    const openHead = open.container.querySelector('.ss-sec-head') as HTMLButtonElement | null;
    expect(openHead!.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('StrengthSmEventPlaybookCard: поиск', () => {
  it('«йок» фильтрует до yoke_walk, статус обновляется', () => {
    const { container } = render(<StrengthSmEventPlaybookCard />);
    const input = container.querySelector('[data-ss="sm-event-book-search"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(input!.getAttribute('type')).toBe('search');
    expect(input!.getAttribute('aria-label')).toBe('Поиск по ивентам стронга');

    const status = () => container.querySelector('[data-ss="sm-event-book-status"]') as HTMLElement;
    expect(status().getAttribute('role')).toBe('status');
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(textOf(status())).toBe(`Показано ${SM_EVENT_PLAYBOOK.length} из ${SM_EVENT_PLAYBOOK.length} ивентов`);

    fireEvent.change(input!, { target: { value: 'йок' } });
    const visible = entryEls(container);
    expect(visible.length).toBe(1);
    expect(visible[0].getAttribute('data-sm-event-id')).toBe('yoke_walk');
    expect(container.querySelector('[data-sm-event-id="yoke_walk"]')).toBeTruthy();
    expect(container.querySelector('[data-sm-event-id="log_press"]')).toBeNull();
    expect(textOf(status())).toBe(`Показано 1 из ${SM_EVENT_PLAYBOOK.length} ивентов`);
    expect(container.querySelector('[data-ss="sm-event-book-empty"]')).toBeNull();

    // регистр и ё→е: «ЙОК» / «фермер» / «камень»
    fireEvent.change(input!, { target: { value: 'ЙОК' } });
    expect(entryEls(container).map((el) => el.getAttribute('data-sm-event-id'))).toEqual(['yoke_walk']);
    fireEvent.change(input!, { target: { value: 'фермер' } });
    expect(entryEls(container).map((el) => el.getAttribute('data-sm-event-id'))).toEqual(['farmers_walk_heavy']);
    fireEvent.change(input!, { target: { value: 'камень' } });
    expect(entryEls(container).map((el) => el.getAttribute('data-sm-event-id'))).toContain('atlas_stone_load');

    fireEvent.change(input!, { target: { value: '   ' } });
    expect(entryEls(container).length).toBe(SM_EVENT_PLAYBOOK.length);
    expect(textOf(status())).toBe(`Показано ${SM_EVENT_PLAYBOOK.length} из ${SM_EVENT_PLAYBOOK.length} ивентов`);
  });

  it('«zzzz» → пустое состояние role=status и «Показано 0 из M»; сброс возвращает все', () => {
    const { container } = render(<StrengthSmEventPlaybookCard />);
    const input = container.querySelector('[data-ss="sm-event-book-search"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'zzzz' } });

    expect(entryEls(container).length).toBe(0);
    const empty = container.querySelector('[data-ss="sm-event-book-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toBe('Ничего не найдено — попробуйте другое название ивента.');
    const status = container.querySelector('[data-ss="sm-event-book-status"]') as HTMLElement;
    expect(textOf(status)).toBe(`Показано 0 из ${SM_EVENT_PLAYBOOK.length} ивентов`);

    fireEvent.change(input, { target: { value: '' } });
    expect(container.querySelector('[data-ss="sm-event-book-empty"]')).toBeNull();
    expect(entryEls(container).length).toBe(SM_EVENT_PLAYBOOK.length);
  });
});

describe('StrengthSmEventPlaybookCard: APK-контракт', () => {
  it('исходник без select/checkbox/hostile-API; разметка без select/checkbox', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);
    expect(SOURCE).not.toMatch(/URL\.createObjectURL/);
    expect(SOURCE).not.toMatch(/createObjectURL/);

    const { container } = render(<StrengthSmEventPlaybookCard />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('поиск/шапка ≥44px, fontSize 16, ширина 100%, статус и пустое состояние role=status', () => {
    const { container } = render(<StrengthSmEventPlaybookCard />);
    const input = container.querySelector('[data-ss="sm-event-book-search"]') as HTMLInputElement;
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(input.style.fontSize)).toBe(16);
    expect(input.style.width).toBe('100%');

    const targets = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) {
      expect(parseFloat(t.style.minHeight || '0'), `tap target ${t.tagName}`).toBeGreaterThanOrEqual(44);
    }

    const status = container.querySelector('[data-ss="sm-event-book-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    fireEvent.change(input, { target: { value: 'zzzz' } });
    const empty = container.querySelector('[data-ss="sm-event-book-empty"]') as HTMLElement | null;
    expect(empty?.getAttribute('role')).toBe('status');
  });
});

describe('StrengthSmEventPlaybookCard: честное копирование', () => {
  it('у каждой записи кнопка copy: resolve → «Скопировано: …», reject → ошибка буфера; ≥44px, type=button', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      const { container } = render(<StrengthSmEventPlaybookCard />);
      const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="sm-event-book-copy"]'));
      expect(buttons.length).toBe(SM_EVENT_PLAYBOOK.length);
      for (const b of buttons) {
        expect(b.getAttribute('type'), b.getAttribute('data-copy-id') || '').toBe('button');
        expect(parseFloat(b.style.minHeight), b.getAttribute('data-copy-id') || '').toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label') || '').toMatch(/^Скопировать: /);
      }

      const entry = container.querySelector('[data-sm-event-id="yoke_walk"]') as HTMLElement;
      const btn = entry.querySelector('[data-ss="sm-event-book-copy"]') as HTMLButtonElement;
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('data-copy-id')).toBe('yoke_walk');
      expect(btn.getAttribute('aria-label')).toBe('Скопировать: Йок');
      fireEvent.click(btn);
      await waitFor(() => {
        const st = container.querySelector('[data-ss="sm-event-book-copy-status"]');
        expect(st?.textContent).toBe('Скопировано: Йок');
      });
      expect(writeText).toHaveBeenCalledTimes(1);
      const copied = String(writeText.mock.calls[0][0]);
      expect(copied).toContain('Йок');
      expect(copied).toContain('Сетап:');
      expect(copied).toContain('Регламент:');
      const okStatus = container.querySelector('[data-ss="sm-event-book-copy-status"]') as HTMLElement;
      expect(okStatus.getAttribute('role')).toBe('status');
      expect(okStatus.getAttribute('aria-live')).toBe('polite');
      expect(okStatus.getAttribute('data-copy-ok')).toBe('ok');

      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      fireEvent.click(btn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="sm-event-book-copy-status"]')?.textContent).toBe(
          'Не удалось скопировать — буфер недоступен',
        );
      });
      const failStatus = container.querySelector('[data-ss="sm-event-book-copy-status"]') as HTMLElement;
      expect(failStatus.getAttribute('data-copy-ok')).toBe('fail');
      expect(failStatus.getAttribute('role')).toBe('status');
    } finally {
      restoreClipboard(orig);
    }
  });
});
