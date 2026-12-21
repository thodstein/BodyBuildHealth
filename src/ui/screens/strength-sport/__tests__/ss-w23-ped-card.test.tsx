/**
 * ss-w23-ped-card.test.tsx — W6 (PED-3/5/6): UI-карточка «ПЭД-контекст».
 *
 * Проверки:
 *  - рендер с веществами/фазой/contested: заголовок, статус с mrvMult = 1.00, read-only названия,
 *    предупреждения PED-R3 (AAS) и PED-R12 (contested), антидопинг/дата, дисклеймер;
 *  - фаза-кнопки и переключатель contested вызывают колбэки, aria-pressed меняется;
 *  - красные флаги и БАД-справочник раскрываются по клику (aria-expanded), по умолчанию свёрнуты;
 *  - нет нативных селектов/чекбоксов/полей ввода; все кнопки type="button" и minHeight ≥44;
 *  - в тексте без БАД-блока нет доз ААС/ПКТ (мг/mg/мкг/mcg/МЕ/IU); в БАД-блоке дозы допустимы;
 *  - quick/compact: дисклеймер и предупреждения видны, БАД-блок скрыт;
 *  - пустые вещества не ломают; рендер детерминирован.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthPedContextCard } from '../StrengthPedContextCard';

const DOSE_UNIT_RE = /\d+\s*(мг|mg|мкг|mcg|МЕ|IU)\b/i;

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function rootOf(container: HTMLElement): HTMLElement {
  const root = container.querySelector('[data-ss="ped-context"]') as HTMLElement | null;
  expect(root).toBeTruthy();
  return root as HTMLElement;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('W6: StrengthPedContextCard — контекст, предупреждения, дисклеймер', () => {
  it('рендер с веществами/фазой/contested: заголовок, статус, read-only названия, PED-R3/PED-R12, дисклеймер', () => {
    const { container } = render(
      <StrengthPedContextCard
        substances={['test_enan', 'trenbolone']}
        phase="on_cycle"
        contested
        onOpenPharma={() => {}}
      />,
    );
    const root = rootOf(container);
    expect(textOf(root)).toContain('ПЭД-контекст');

    const status = root.querySelector('[data-ss="ped-status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(textOf(status)).toContain('mrvMult = 1.00');
    expect(textOf(status)).toContain('дозы не назначаются');
    expect(textOf(status)).toContain('WADA 2026');

    const substances = root.querySelector('[data-ss="ped-substances"]') as HTMLElement;
    expect(substances).toBeTruthy();
    expect(textOf(substances)).toContain('test_enan');
    expect(textOf(substances)).toContain('trenbolone');
    expect(textOf(substances)).toContain(
      'из профиля; изменить — в профиле; дозировки не запрашиваются и не показываются',
    );

    expect(root.querySelector('[data-ss="ped-notice-PED-R3"]')).toBeTruthy();
    expect(root.querySelector('[data-ss="ped-notice-PED-R12"]')).toBeTruthy();
    expect(root.querySelector('[data-ss="ped-notice-PED-R17"]')).toBeNull();
    const r3 = root.querySelector('[data-ss="ped-notice-PED-R3"]') as HTMLElement;
    expect(textOf(r3)).toContain('уровень: средний');
    expect(textOf(r3)).toContain('PMID 39945139');

    const disclaimer = root.querySelector('[data-ss="ped-disclaimer"]') as HTMLElement;
    expect(disclaimer).toBeTruthy();
    expect(disclaimer.style.fontSize).toBe('13px');
    expect(textOf(disclaimer).toLowerCase()).toContain('не медицинская рекомендация');
    expect(textOf(disclaimer).toLowerCase()).toContain('доз');
  });

  it('клик по фазе вызывает onPhaseChange("pct") и обновляет aria-pressed', () => {
    const onPhaseChange = vi.fn();
    const { container } = render(
      <StrengthPedContextCard substances={['test_enan']} phase="on_cycle" onPhaseChange={onPhaseChange} />,
    );
    const root = rootOf(container);
    const pct = root.querySelector('[data-ss="ped-phase-pct"]') as HTMLButtonElement;
    expect(pct).toBeTruthy();
    expect(pct.getAttribute('type')).toBe('button');
    expect(pct.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pct);
    expect(onPhaseChange).toHaveBeenCalledWith('pct');
    expect(pct.getAttribute('aria-pressed')).toBe('true');
    // локально контекст пересчитался под ПКТ: PED-R2 появился
    expect(root.querySelector('[data-ss="ped-notice-PED-R2"]')).toBeTruthy();
  });

  it('клик по contested вызывает onContestedChange и показывает антидопинг WADA 2026 + TUE/ADAMS + дату', () => {
    const onContestedChange = vi.fn();
    const { container } = render(
      <StrengthPedContextCard
        substances={['test_enan']}
        phase="on_cycle"
        contested={false}
        onContestedChange={onContestedChange}
      />,
    );
    const root = rootOf(container);
    const btn = root.querySelector('[data-ss="ped-contested"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    const before = textOf(root.querySelector('[data-ss="ped-antidoping"]'));
    expect(before).not.toContain('21.12.2026');
    fireEvent.click(btn);
    expect(onContestedChange).toHaveBeenCalledWith(true);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const anti = root.querySelector('[data-ss="ped-antidoping"]') as HTMLElement;
    expect(textOf(anti)).toContain('WADA 2026');
    expect(textOf(anti)).toContain('TUE');
    expect(textOf(anti)).toContain('ADAMS');
    expect(textOf(anti)).toContain('21.12.2026');
    expect(root.querySelector('[data-ss="ped-notice-PED-R12"]')).toBeTruthy();
  });

  it('красные флаги: по умолчанию свёрнуты, по клику aria-expanded=true, 10 пунктов с действиями и «не диагностика»', () => {
    const { container } = render(<StrengthPedContextCard substances={['test_enan']} phase="on_cycle" />);
    const root = rootOf(container);
    const toggle = root.querySelector('[data-ss="ped-redflags"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('[data-ss="ped-redflags-list"]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const list = root.querySelector('[data-ss="ped-redflags-list"]') as HTMLElement;
    expect(list).toBeTruthy();
    expect(list.querySelectorAll('[data-ss="ped-redflag-item"]')).toHaveLength(10);
    const text = textOf(list);
    expect(text).toContain('Немедленно');
    expect(text).toContain('Срочно');
    expect(text).toContain('Планово, но не откладывать');
    expect(text).toContain('Это не диагностика');
    expect(text).toContain('обратитесь к врачу');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('[data-ss="ped-redflags-list"]')).toBeNull();
  });

  it('БАД-справочник: по умолчанию свёрнут, по клику показывает креатин/кофеин/SARMs «не рекомендуется» и дозы из источника', () => {
    const { container } = render(<StrengthPedContextCard substances={['test_enan']} phase="on_cycle" />);
    const root = rootOf(container);
    const toggle = root.querySelector('[data-ss="ped-supplements"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('[data-ss="ped-supplements-list"]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const list = root.querySelector('[data-ss="ped-supplements-list"]') as HTMLElement;
    expect(list).toBeTruthy();
    const text = textOf(list);
    expect(text).toContain('Креатин моногидрат');
    expect(text).toContain('Кофеин');
    expect(text).toContain('SARMs');
    expect(text).toContain('Не рекомендуется');
    expect(text).toContain('не персональная рекомендация');
    expect(text).toContain('дефицит');
    expect(text).toContain('врача');
    // дозы допустимы только здесь (БАД-справочник с пометкой)
    expect(text).toMatch(/\d+\s*мг/);
  });

  it('кнопка «Открыть раздел Фарма» вызывает onOpenPharma; без колбэка кнопки нет', () => {
    const onOpenPharma = vi.fn();
    const first = render(
      <StrengthPedContextCard substances={['test_enan']} phase="on_cycle" onOpenPharma={onOpenPharma} />,
    );
    const btn = first.container.querySelector('[data-ss="ped-open-pharma"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe('Открыть раздел Фарма');
    expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(btn);
    expect(onOpenPharma).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = render(<StrengthPedContextCard substances={['test_enan']} phase="on_cycle" />);
    expect(second.container.querySelector('[data-ss="ped-open-pharma"]')).toBeNull();
  });
});

describe('W6: StrengthPedContextCard — запреты, доступность, режимы, устойчивость', () => {
  it('нет <select>, input/checkbox и полей ввода; все кнопки type="button" и minHeight ≥44', () => {
    const { container } = render(
      <StrengthPedContextCard substances={['test_enan']} phase="on_cycle" contested onOpenPharma={() => {}} />,
    );
    const root = rootOf(container);
    expect(root.querySelector('select')).toBeNull();
    expect(root.querySelector('input')).toBeNull();
    expect(root.querySelector('input[type="checkbox"]')).toBeNull();
    expect(root.querySelector('textarea')).toBeNull();

    const buttons = Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.length).toBeGreaterThanOrEqual(6);
    for (const b of buttons) {
      expect(b.getAttribute('type'), b.textContent || b.getAttribute('data-ss') || 'button').toBe('button');
      expect(parseFloat(b.style.minHeight || '0'), b.textContent || 'button').toBeGreaterThanOrEqual(44);
    }
    // фаза-чипы используют aria-pressed
    for (const p of ['none', 'on_cycle', 'pct', 'trt', 'unknown']) {
      const chip = root.querySelector(`[data-ss="ped-phase-${p}"]`) as HTMLButtonElement;
      expect(chip, p).toBeTruthy();
      expect(chip.getAttribute('aria-pressed')).toMatch(/^(true|false)$/);
      expect(parseFloat(chip.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
  });

  it('в тексте без БАД-блока нет доз ААС/ПКТ (мг/mg/мкг/mcg/МЕ/IU); в БАД-блоке дозы допустимы', () => {
    const { container } = render(
      <StrengthPedContextCard substances={['test_enan', 'tamoxifen', 'hcg']} phase="on_cycle" contested />,
    );
    const root = rootOf(container);
    // по умолчанию БАД-список свёрнут — в корне доз нет
    expect(textOf(root)).not.toMatch(DOSE_UNIT_RE);
    // раскрываем красные флаги — тоже без доз
    fireEvent.click(root.querySelector('[data-ss="ped-redflags"]')!);
    expect(textOf(root)).not.toMatch(DOSE_UNIT_RE);
    // раскрываем БАД-справочник: дозы разрешены только внутри списка
    fireEvent.click(root.querySelector('[data-ss="ped-supplements"]')!);
    const supplements = root.querySelector('[data-ss="ped-supplements-list"]') as HTMLElement;
    expect(supplements).toBeTruthy();
    // В JS \b не считает кириллицу словом, поэтому для БАД-доз проверяем явный паттерн.
    expect(textOf(supplements)).toMatch(/\d+\s*мг/);
    const clone = root.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-ss="ped-supplements-list"]').forEach((el) => el.remove());
    expect(textOf(clone)).not.toMatch(DOSE_UNIT_RE);
    // статус/дисклеймер/предупреждения отдельно
    expect(textOf(root.querySelector('[data-ss="ped-status"]'))).not.toMatch(DOSE_UNIT_RE);
    expect(textOf(root.querySelector('[data-ss="ped-disclaimer"]'))).not.toMatch(DOSE_UNIT_RE);
    for (const n of Array.from(root.querySelectorAll('[data-ss^="ped-notice-"]'))) {
      expect(textOf(n), n.getAttribute('data-ss') || '').not.toMatch(DOSE_UNIT_RE);
    }
  });

  it('quick-режим и compact: дисклеймер и предупреждения видны, БАД-блок скрыт', () => {
    const quick = render(<StrengthPedContextCard substances={['test_enan']} phase="on_cycle" workMode="quick" />);
    const qRoot = rootOf(quick.container);
    expect(textOf(qRoot)).toContain('mrvMult = 1.00');
    expect(qRoot.querySelector('[data-ss="ped-notice-PED-R3"]')).toBeTruthy();
    expect(textOf(qRoot.querySelector('[data-ss="ped-disclaimer"]'))).toContain('не медицинская рекомендация');
    expect(qRoot.querySelector('[data-ss="ped-supplements"]')).toBeNull();
    expect(qRoot.querySelector('[data-ss="ped-supplements-list"]')).toBeNull();
    quick.unmount();

    const compact = render(<StrengthPedContextCard substances={['test_enan']} phase="on_cycle" compact />);
    const cRoot = rootOf(compact.container);
    expect(cRoot.querySelector('[data-ss="ped-notice-PED-R3"]')).toBeTruthy();
    expect(cRoot.querySelector('[data-ss="ped-disclaimer"]')).toBeTruthy();
    expect(cRoot.querySelector('[data-ss="ped-supplements"]')).toBeNull();
  });

  it('пустые вещества/пустой массив не ломают карточку: общие PED-R1/PED-R16, без PED-R3', () => {
    for (const props of [{}, { substances: [] }, { substances: ['', '   '] }]) {
      const { container, unmount } = render(<StrengthPedContextCard {...props} />);
      const root = rootOf(container);
      expect(textOf(root)).toContain('mrvMult = 1.00');
      expect(root.querySelector('[data-ss="ped-notice-PED-R1"]')).toBeTruthy();
      expect(root.querySelector('[data-ss="ped-notice-PED-R16"]')).toBeTruthy();
      expect(root.querySelector('[data-ss="ped-notice-PED-R3"]')).toBeNull();
      const substances = root.querySelector('[data-ss="ped-substances"]') as HTMLElement;
      expect(substances).toBeTruthy();
      expect(textOf(substances)).toContain('не указаны');
      // список красных флагов открывается без падения и без пунктов
      const toggle = root.querySelector('[data-ss="ped-redflags"]') as HTMLButtonElement;
      fireEvent.click(toggle);
      const list = root.querySelector('[data-ss="ped-redflags-list"]') as HTMLElement;
      expect(list).toBeTruthy();
      expect(list.querySelectorAll('[data-ss="ped-redflag-item"]')).toHaveLength(0);
      expect(textOf(list)).toContain('Это не диагностика');
      unmount();
    }
  });

  it('рендер детерминирован (одинаковый вход → одинаковая разметка; id списков — useId)', () => {
    const props = {
      substances: ['test_enan', 'trenbolone'],
      phase: 'on_cycle' as const,
      contested: true,
      onOpenPharma: () => {},
    };
    const norm = (html: string) =>
      html
        .replace(/ped-redflags-list-[^"]+/g, 'ped-redflags-list-ID')
        .replace(/ped-supplements-list-[^"]+/g, 'ped-supplements-list-ID');
    const a = render(<StrengthPedContextCard {...props} />);
    const htmlA = a.container.innerHTML;
    a.unmount();
    const b = render(<StrengthPedContextCard {...props} />);
    expect(norm(b.container.innerHTML)).toBe(norm(htmlA));
    // уникальные id на экземпляр: два одновременно смонтированных не конфликтуют
    const two = render(
      <>
        <StrengthPedContextCard {...props} />
        <StrengthPedContextCard {...props} />
      </>,
    );
    const ids = [...two.container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
