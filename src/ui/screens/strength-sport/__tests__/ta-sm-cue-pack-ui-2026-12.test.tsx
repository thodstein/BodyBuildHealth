/**
 * ta-sm-cue-pack-ui-2026-12.test.tsx — UI Cue/Drill Pack стронга (Волны 7–8):
 * 18 тегов + 16 фазовых гайдов + conditioning-блок (3 цели), поиск/статусы/
 * пустое состояние/lazyBody, причина/cue/дриллы/correctiveIds/источник,
 * оговорка «не медицинская рекомендация», kit-инпут ≥44px, без hostile-API/
 * select/checkbox, честное копирование.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrengthSmCuePackCard } from '../StrengthSmCuePackCard';
import {
  SM_CUE_PACK,
  SM_CUE_PACK_CONDITIONING,
  SM_CUE_PACK_DISCLAIMER,
  SM_CUE_PACK_EVENT_GUIDES,
} from '../../../../engines/strength-sport/strength-sport-sm-cue-pack.engine';
import { SM_BIOMECH } from '../../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import { allSMCondSessions } from '../../../../engines/strength-sport/strength-sport-sm-conditioning.engine';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthSmCuePackCard.tsx'), 'utf8');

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

describe('StrengthSmCuePackCard: структура и контент', () => {
  it('рендер без пропсов: root data-ss, 18 тегов, 16 фазовых гайдов и conditioning-блок, сворачивание', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    expect(container.querySelector('[data-ss="sm-cue-pack"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="sm-cue-pack-tags"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="sm-cue-pack-event-guides"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeTruthy();
    expect(SM_CUE_PACK.length).toBe(18);
    expect(SM_CUE_PACK_EVENT_GUIDES.length).toBe(16);

    const tags = container.querySelectorAll('[data-sm-cue-tag]');
    expect(tags.length).toBe(SM_CUE_PACK.length);
    const guides = container.querySelectorAll('[data-sm-event-guide-id]');
    expect(guides.length).toBe(SM_CUE_PACK_EVENT_GUIDES.length);
    expect(guides.length).toBe(16);
    expect(
      Array.from(guides)
        .map((el) => el.getAttribute('data-sm-event-guide-phase'))
        .sort(),
    ).toEqual(Object.keys(SM_BIOMECH).sort());
    for (const el of Array.from(guides)) {
      const id = el.getAttribute('data-sm-event-guide-id') || '';
      const ph = el.getAttribute('data-sm-event-guide-phase') || '';
      expect(id).toBe(`phase_${ph}`);
      expect(Object.keys(SM_BIOMECH)).toContain(ph);
    }
    const conds = container.querySelectorAll('[data-sm-cue-cond]');
    expect(conds.length).toBe(SM_CUE_PACK_CONDITIONING.goals.length);
    expect(Array.from(conds).map((el) => el.getAttribute('data-sm-cue-cond'))).toEqual([
      'alactic',
      'lactic',
      'aerobic',
    ]);
    const sessions = allSMCondSessions();
    for (let i = 0; i < SM_CUE_PACK_CONDITIONING.goals.length; i++) {
      const g = SM_CUE_PACK_CONDITIONING.goals[i];
      const s = sessions[i];
      const el = container.querySelector(`[data-sm-cue-cond="${g.id}"]`) as HTMLElement | null;
      expect(el, g.id).toBeTruthy();
      const gTxt = textOf(el);
      expect(gTxt, g.id).toContain(g.label);
      expect(gTxt, g.id).toContain(g.modality);
      expect(gTxt, g.id).toContain(`${s.sets}×${s.work} / ${s.rest}`);
      expect(gTxt, g.id).toContain(g.hrZone);
      expect(gTxt, g.id).toContain(g.note);
    }
    const condText = textOf(container.querySelector('[data-ss="sm-cue-pack-conditioning"]'));
    expect(condText).toContain(SM_CUE_PACK_CONDITIONING.title);
    expect(condText).toContain(SM_CUE_PACK_CONDITIONING.goals[0].protocol);
    expect(condText).toContain(SM_CUE_PACK_CONDITIONING.cues[0]);
    expect(condText).toContain(SM_CUE_PACK_CONDITIONING.mistakes[0]);
    expect(condText).toContain(SM_CUE_PACK_CONDITIONING.drills[0]);
    expect(condText).toContain(SM_CUE_PACK_CONDITIONING.source);

    const guidesStatus = container.querySelector('[data-ss="sm-cue-pack-guides-status"]') as HTMLElement;
    expect(textOf(guidesStatus)).toBe(`Гайдов: ${SM_CUE_PACK_EVENT_GUIDES.length} из 16`);
    const condStatus = container.querySelector('[data-ss="sm-cue-pack-cond-status"]') as HTMLElement;
    expect(condStatus.getAttribute('role')).toBe('status');
    expect(condStatus.getAttribute('aria-live')).toBe('polite');
    expect(textOf(condStatus)).toBe(
      `Кондиция: ${SM_CUE_PACK_CONDITIONING.goals.length} из ${SM_CUE_PACK_CONDITIONING.goals.length} целей`,
    );

    const text = container.textContent || '';
    expect(text).toContain('Cue-пак стронга: ошибка → причина → cue → дрилл');
    expect(text).toContain('18 тегов ошибок · 16 фазовых гайдов · кондиция');

    const head = screen.getByRole('button', { name: /Cue-пак стронга/ });
    expect(head.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack"]'))).toContain(
      `${SM_CUE_PACK.length} тегов · ${SM_CUE_PACK_EVENT_GUIDES.length} фазовых гайдов`,
    );
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
  });

  it('в записи видны причина, cue, дриллы, correctiveIds, события/фазы и источник', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    const entry = SM_CUE_PACK[0];
    const el = container.querySelector(`[data-sm-cue-tag="${entry.tag}"]`) as HTMLElement | null;
    expect(el).toBeTruthy();
    const txt = textOf(el);
    expect(txt).toContain(entry.label);
    expect(txt).toContain('Причина:');
    expect(txt).toContain(entry.cause);
    expect(txt).toContain('Cue:');
    expect(txt).toContain(entry.cue);
    expect(txt).toContain('Дриллы:');
    for (const drill of entry.drills) expect(txt).toContain(drill);
    expect(txt).toContain('Источник:');
    expect(txt).toContain(entry.source);
    expect(txt).toContain('экспертное/методическое правило');
    for (const ev of entry.events) expect(txt).toContain(ev);
    for (const ph of entry.phases) {
      const badge = el!.querySelector(`[data-sm-cue-phase="${ph}"]`) as HTMLElement | null;
      expect(badge, `phase badge ${ph}`).toBeTruthy();
      expect(textOf(badge).length).toBeGreaterThan(0);
    }
    const corr = el!.querySelector('[data-sm-cue-correctives]') as HTMLElement | null;
    expect(corr).toBeTruthy();
    for (const id of entry.correctiveIds) expect(textOf(corr)).toContain(id);
  });

  it('в фазовом гайде видны title/cues/mistakes/drills/source', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    const guide = SM_CUE_PACK_EVENT_GUIDES[0];
    const el = container.querySelector(`[data-sm-event-guide-id="${guide.id}"]`) as HTMLElement | null;
    expect(el).toBeTruthy();
    expect(el!.getAttribute('data-sm-event-guide-phase')).toBe(guide.phase);
    const txt = textOf(el);
    expect(txt).toContain(guide.title);
    expect(txt).toContain(guide.event);
    expect(txt).toContain('Биомеханика:');
    expect(txt).toContain(guide.why);
    expect(txt).toContain(guide.cues[0]);
    expect(txt).toContain(guide.mistakes[0]);
    expect(txt).toContain(guide.drills[0]);
    expect(txt).toContain(guide.source);
    expect(txt).toContain('Ошибки:');
    expect(txt).toContain('Cue:');
    expect(txt).toContain('Дриллы:');
    expect(txt).toContain('Источник:');
  });

  it('оговорка «не медицинская рекомендация» на месте', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    expect(container.textContent).toContain('не медицинская рекомендация');
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-disclaimer"]'))).toBe(SM_CUE_PACK_DISCLAIMER);
  });
});

describe('StrengthSmCuePackCard: поиск', () => {
  it('запрос только к фазовому гайду: 0 тегов, 1 гайд, пустое состояние не показывается', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    const input = container.querySelector('[data-ss="sm-cue-pack-search"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'phase_yoke_turn' } });
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(0);
    const onlyGuides = container.querySelectorAll('[data-sm-event-guide-id]');
    expect(onlyGuides.length).toBe(1);
    expect(onlyGuides[0].getAttribute('data-sm-event-guide-id')).toBe('phase_yoke_turn');
    expect(onlyGuides[0].getAttribute('data-sm-event-guide-phase')).toBe('yoke_turn');
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-cond-status"]'))).toBe(
      `Кондиция: 0 из ${SM_CUE_PACK_CONDITIONING.goals.length} целей`,
    );
    expect(container.querySelector('[data-ss="sm-cue-pack-empty"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-guides-status"]'))).toBe(
      `Гайдов: 1 из ${SM_CUE_PACK_EVENT_GUIDES.length}`,
    );
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-status"]'))).toBe(
      `Показано 0 из ${SM_CUE_PACK.length} записей`,
    );
  });

  it('фильтрует по «йок»/«камень»/«log», обновляет статус, zzzz → пустое состояние и возврат', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    const input = container.querySelector('[data-ss="sm-cue-pack-search"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(input!.getAttribute('type')).toBe('search');
    expect(input!.getAttribute('aria-label')).toBe('Поиск по ошибкам и cue стронга');

    const status = () => container.querySelector('[data-ss="sm-cue-pack-status"]') as HTMLElement;
    expect(status().getAttribute('role')).toBe('status');
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(textOf(status())).toBe(`Показано ${SM_CUE_PACK.length} из ${SM_CUE_PACK.length} записей`);
    expect(container.querySelector('[data-ss="sm-cue-pack-empty"]')).toBeNull();

    fireEvent.change(input!, { target: { value: 'йок' } });
    const yokeTags = Array.from(container.querySelectorAll('[data-sm-cue-tag]')).map((el) =>
      el.getAttribute('data-sm-cue-tag'),
    );
    expect(yokeTags.length).toBeGreaterThan(0);
    expect(yokeTags.length).toBeLessThan(SM_CUE_PACK.length);
    expect(yokeTags).toContain('sway');
    expect(textOf(status())).toBe(`Показано ${yokeTags.length} из ${SM_CUE_PACK.length} записей`);
    expect(container.querySelector('[data-ss="sm-cue-pack-empty"]')).toBeNull();
    const yokeGuides = Array.from(container.querySelectorAll('[data-sm-event-guide-id]')).map((el) =>
      el.getAttribute('data-sm-event-guide-id'),
    );
    expect(yokeGuides.length).toBeGreaterThan(0);
    expect(yokeGuides).toEqual(expect.arrayContaining(['phase_yoke_pickup', 'phase_yoke_walk', 'phase_yoke_turn']));
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-cond-status"]'))).toBe(
      `Кондиция: 0 из ${SM_CUE_PACK_CONDITIONING.goals.length} целей`,
    );

    fireEvent.change(input!, { target: { value: 'камень' } });
    const stoneTags = Array.from(container.querySelectorAll('[data-sm-cue-tag]')).map((el) =>
      el.getAttribute('data-sm-cue-tag'),
    );
    expect(stoneTags.length).toBeGreaterThan(0);
    expect(stoneTags).toContain('lap_skip');
    expect(textOf(status())).toBe(`Показано ${stoneTags.length} из ${SM_CUE_PACK.length} записей`);
    const stoneGuides = Array.from(container.querySelectorAll('[data-sm-event-guide-id]')).map((el) =>
      el.getAttribute('data-sm-event-guide-id'),
    );
    expect(stoneGuides).toEqual(
      expect.arrayContaining(['phase_stone_off_floor', 'phase_stone_lap', 'phase_stone_load']),
    );
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeNull();

    fireEvent.change(input!, { target: { value: 'log' } });
    const logTags = Array.from(container.querySelectorAll('[data-sm-cue-tag]')).map((el) =>
      el.getAttribute('data-sm-cue-tag'),
    );
    expect(logTags.length).toBeGreaterThan(0);
    expect(logTags).toContain('dip_forward');
    expect(textOf(status())).toBe(`Показано ${logTags.length} из ${SM_CUE_PACK.length} записей`);
    const logGuides = Array.from(container.querySelectorAll('[data-sm-event-guide-id]')).map((el) =>
      el.getAttribute('data-sm-event-guide-id'),
    );
    expect(logGuides).toEqual(
      expect.arrayContaining(['phase_log_dip', 'phase_log_drive', 'phase_log_lockout', 'phase_log_clean']),
    );
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeNull();

    fireEvent.change(input!, { target: { value: 'zzzz' } });
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(0);
    expect(container.querySelectorAll('[data-sm-event-guide-id]').length).toBe(0);
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-guides-status"]'))).toBe(
      `Гайдов: 0 из ${SM_CUE_PACK_EVENT_GUIDES.length}`,
    );
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-cond-status"]'))).toBe(
      `Кондиция: 0 из ${SM_CUE_PACK_CONDITIONING.goals.length} целей`,
    );
    const empty = container.querySelector('[data-ss="sm-cue-pack-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toContain('Ничего не найдено');
    expect(textOf(status())).toBe(`Показано 0 из ${SM_CUE_PACK.length} записей`);

    fireEvent.change(input!, { target: { value: '   ' } });
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(SM_CUE_PACK.length);
    expect(container.querySelectorAll('[data-sm-event-guide-id]').length).toBe(SM_CUE_PACK_EVENT_GUIDES.length);
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="sm-cue-pack-empty"]')).toBeNull();
    expect(textOf(status())).toBe(`Показано ${SM_CUE_PACK.length} из ${SM_CUE_PACK.length} записей`);
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-guides-status"]'))).toBe(
      `Гайдов: ${SM_CUE_PACK_EVENT_GUIDES.length} из ${SM_CUE_PACK_EVENT_GUIDES.length}`,
    );
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-cond-status"]'))).toBe(
      `Кондиция: ${SM_CUE_PACK_CONDITIONING.goals.length} из ${SM_CUE_PACK_CONDITIONING.goals.length} целей`,
    );

    // Запрос к conditioning-блоку: блок остаётся, пустое состояние не показывается.
    fireEvent.change(input!, { target: { value: 'alactic' } });
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-sm-cue-cond]').length).toBe(3);
    expect(container.querySelector('[data-ss="sm-cue-pack-empty"]')).toBeNull();
  });

  it('поиск «покрышка»/«сани»/«conditioning» показывает conditioning и гайд фазы; cond-only не даёт пустого состояния', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    const input = container.querySelector('[data-ss="sm-cue-pack-search"]') as HTMLInputElement;

    for (const q of ['покрышка', 'сани', 'conditioning']) {
      fireEvent.change(input, { target: { value: q } });
      expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]'), q).toBeTruthy();
      expect(container.querySelectorAll('[data-sm-cue-cond]').length, q).toBe(3);
      const guideIds = Array.from(container.querySelectorAll('[data-sm-event-guide-id]')).map((el) =>
        el.getAttribute('data-sm-event-guide-id'),
      );
      expect(guideIds, q).toContain('phase_conditioning');
      expect(container.querySelector('[data-ss="sm-cue-pack-empty"]'), q).toBeNull();
    }

    // «покрышка» также находит тег pop_fail (extraEvents «Покрышка (tire)»); «сани»/«conditioning» — без тегов.
    fireEvent.change(input, { target: { value: 'покрышка' } });
    const coverTags = Array.from(container.querySelectorAll('[data-sm-cue-tag]')).map((el) =>
      el.getAttribute('data-sm-cue-tag'),
    );
    expect(coverTags).toContain('pop_fail');
    fireEvent.change(input, { target: { value: 'сани' } });
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(0);
    fireEvent.change(input, { target: { value: 'conditioning' } });
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(0);

    // Cond-only запрос: 0 тегов и 0 гайдов, блок кондиции виден, пустое состояние не показывается.
    fireEvent.change(input, { target: { value: 'алактат' } });
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(0);
    expect(container.querySelectorAll('[data-sm-event-guide-id]').length).toBe(0);
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-sm-cue-cond]').length).toBe(3);
    expect(container.querySelector('[data-ss="sm-cue-pack-empty"]')).toBeNull();
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-status"]'))).toBe(
      `Показано 0 из ${SM_CUE_PACK.length} записей`,
    );
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-guides-status"]'))).toBe(
      `Гайдов: 0 из ${SM_CUE_PACK_EVENT_GUIDES.length}`,
    );
    expect(textOf(container.querySelector('[data-ss="sm-cue-pack-cond-status"]'))).toBe(
      `Кондиция: ${SM_CUE_PACK_CONDITIONING.goals.length} из ${SM_CUE_PACK_CONDITIONING.goals.length} целей`,
    );

    // Очистка после cond-only возвращает все три блока.
    fireEvent.change(input, { target: { value: '' } });
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(SM_CUE_PACK.length);
    expect(container.querySelectorAll('[data-sm-event-guide-id]').length).toBe(SM_CUE_PACK_EVENT_GUIDES.length);
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="sm-cue-pack-empty"]')).toBeNull();
  });

  it('defaultOpen={false}: lazyBody не монтирует тело до клика, после клика появляются теги/гайды/кондиция', () => {
    const { container } = render(<StrengthSmCuePackCard defaultOpen={false} />);
    expect(container.querySelector('[data-ss="sm-cue-pack"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="sm-cue-pack-search"]')).toBeNull();
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(0);
    expect(container.querySelectorAll('[data-sm-event-guide-id]').length).toBe(0);
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeNull();

    const head = screen.getByRole('button', { name: /Cue-пак стронга/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-ss="sm-cue-pack-search"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-sm-cue-tag]').length).toBe(SM_CUE_PACK.length);
    expect(container.querySelectorAll('[data-sm-event-guide-id]').length).toBe(SM_CUE_PACK_EVENT_GUIDES.length);
    expect(container.querySelector('[data-ss="sm-cue-pack-conditioning"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-sm-cue-cond]').length).toBe(SM_CUE_PACK_CONDITIONING.goals.length);
  });
});

describe('StrengthSmCuePackCard: APK-контракт', () => {
  it('без hostile-API и голых select/checkbox', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);

    const { container } = render(<StrengthSmCuePackCard />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('поиск и тап-цели ≥44px, fontSize поиска ≥16, статус/пустое role=status', () => {
    const { container } = render(<StrengthSmCuePackCard />);
    const input = container.querySelector('[data-ss="sm-cue-pack-search"]') as HTMLInputElement;
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(input.style.fontSize)).toBeGreaterThanOrEqual(16);
    expect(input.style.width).toBe('100%');

    const targets = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) {
      expect(parseFloat(t.style.minHeight || '0'), `tap target ${t.tagName}`).toBeGreaterThanOrEqual(44);
    }

    for (const attr of ['sm-cue-pack-status', 'sm-cue-pack-guides-status', 'sm-cue-pack-cond-status']) {
      const status = container.querySelector(`[data-ss="${attr}"]`) as HTMLElement | null;
      expect(status, attr).toBeTruthy();
      expect(status!.getAttribute('role'), attr).toBe('status');
      expect(status!.getAttribute('aria-live'), attr).toBe('polite');
    }
    fireEvent.change(input, { target: { value: 'zzzz' } });
    const empty = container.querySelector('[data-ss="sm-cue-pack-empty"]') as HTMLElement | null;
    expect(empty?.getAttribute('role')).toBe('status');
  });
});

describe('StrengthSmCuePackCard: честное копирование', () => {
  it('теги/гайды/цели кондиции: resolve → «Скопировано: …», reject → ошибка буфера; ≥44px, type=button', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      const { container } = render(<StrengthSmCuePackCard />);
      const copyButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss="sm-cue-pack-copy"]'));
      const expectedCount =
        SM_CUE_PACK.length + SM_CUE_PACK_EVENT_GUIDES.length + SM_CUE_PACK_CONDITIONING.goals.length;
      expect(copyButtons.length).toBe(expectedCount);
      for (const b of copyButtons) {
        expect(b.getAttribute('type'), b.getAttribute('data-copy-id') || '').toBe('button');
        expect(parseFloat(b.style.minHeight), b.getAttribute('data-copy-id') || '').toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label') || '').toMatch(/^Скопировать: /);
      }

      const entry = SM_CUE_PACK[0];
      const tagEl = container.querySelector(`[data-sm-cue-tag="${entry.tag}"]`) as HTMLElement;
      const tagBtn = tagEl.querySelector('[data-ss="sm-cue-pack-copy"]') as HTMLButtonElement;
      expect(tagBtn).toBeTruthy();
      expect(tagBtn.getAttribute('data-copy-id')).toBe(entry.tag);
      expect(tagBtn.getAttribute('aria-label')).toBe(`Скопировать: ${entry.label}`);
      fireEvent.click(tagBtn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="sm-cue-pack-copy-status"]')?.textContent).toBe(
          `Скопировано: ${entry.label}`,
        );
      });
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(String(writeText.mock.calls[0][0])).toContain(`Ошибка: ${entry.label}`);
      expect(String(writeText.mock.calls[0][0])).toContain(`Cue: ${entry.cue}`);
      let st = container.querySelector('[data-ss="sm-cue-pack-copy-status"]') as HTMLElement;
      expect(st.getAttribute('role')).toBe('status');
      expect(st.getAttribute('aria-live')).toBe('polite');
      expect(st.getAttribute('data-copy-ok')).toBe('ok');

      const guide = SM_CUE_PACK_EVENT_GUIDES[0];
      const guideEl = container.querySelector(`[data-sm-event-guide-id="${guide.id}"]`) as HTMLElement;
      const guideBtn = guideEl.querySelector('[data-ss="sm-cue-pack-copy"]') as HTMLButtonElement;
      expect(guideBtn.getAttribute('data-copy-id')).toBe(guide.id);
      expect(guideBtn.getAttribute('aria-label')).toBe(`Скопировать: ${guide.title}`);
      fireEvent.click(guideBtn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="sm-cue-pack-copy-status"]')?.textContent).toBe(
          `Скопировано: ${guide.title}`,
        );
      });
      const guideText = String(writeText.mock.calls[1][0]);
      expect(guideText).toContain(guide.title);
      expect(guideText).toContain(guide.why);
      expect(guideText).toContain(guide.cues[0]);
      expect(guideText).toContain(guide.mistakes[0]);
      expect(guideText).toContain(guide.source);

      const goal = SM_CUE_PACK_CONDITIONING.goals[0];
      const goalEl = container.querySelector(`[data-sm-cue-cond="${goal.id}"]`) as HTMLElement;
      const goalBtn = goalEl.querySelector('[data-ss="sm-cue-pack-copy"]') as HTMLButtonElement;
      expect(goalBtn.getAttribute('data-copy-id')).toBe(goal.id);
      expect(goalBtn.getAttribute('aria-label')).toBe(`Скопировать: ${goal.label}`);
      fireEvent.click(goalBtn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="sm-cue-pack-copy-status"]')?.textContent).toBe(
          `Скопировано: ${goal.label}`,
        );
      });
      const goalText = String(writeText.mock.calls[2][0]);
      expect(goalText).toContain(goal.label);
      expect(goalText).toContain(goal.modality);
      expect(goalText).toContain(goal.protocol);
      expect(goalText).toContain(goal.hrZone);
      expect(goalText).toContain(SM_CUE_PACK_CONDITIONING.source);

      setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
      fireEvent.click(goalBtn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="sm-cue-pack-copy-status"]')?.textContent).toBe(
          'Не удалось скопировать — буфер недоступен',
        );
      });
      st = container.querySelector('[data-ss="sm-cue-pack-copy-status"]') as HTMLElement;
      expect(st.getAttribute('data-copy-ok')).toBe('fail');
      expect(st.getAttribute('role')).toBe('status');
    } finally {
      restoreClipboard(orig);
    }
  });
});
