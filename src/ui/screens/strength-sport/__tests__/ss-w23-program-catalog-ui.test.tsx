/**
 * ss-w23-program-catalog-ui.test.tsx — W3A (TP-A-04…A-07/A-10): UI каталога готовых программ.
 *
 * Покрытие: старт «Что делаем?» (два пути + «Мои планы»), карточка (бейджи, provenance,
 * fit-гейты профиля, превью, внешние LMS только чтение), сравнение 2–3 фактов без
 * «лучше/хуже», экран каталога (реальный каталог, поиск, фильтры-чипы, сброс, пустое
 * состояние, выбор 2, disabled третьей, onPickForAdapt), kit/a11y-контракт (type=button,
 * aria-label, aria-pressed, role=status, ≥44px, без select/checkbox) и рендер на 390.
 *
 * Числа каталога не захардкожены (47/29 и т.п.) — всё считается из движка.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthTwoPathsHome } from '../StrengthTwoPathsHome';
import { StrengthProgramCard } from '../StrengthProgramCard';
import { StrengthProgramCompare } from '../StrengthProgramCompare';
import { StrengthProgramCatalogScreen } from '../StrengthProgramCatalogScreen';
import {
  EXTERNAL_LMS_PLANNER_HINT,
  buildStrengthSportProgramCatalog,
  filterProgramCatalog,
  type StrengthSportProgramCatalogItem,
} from '../../../../engines/strength-sport/strength-sport-program-catalog.engine';

const FULL_CATALOG = buildStrengthSportProgramCatalog();
const FIRST_SS = FULL_CATALOG.find((i) => i.runner === 'ss-cycle')!;
const EXTERNAL = FULL_CATALOG.find((i) => i.runner === 'external-lms')!;
const SS_TA = FULL_CATALOG.find((i) => i.runner === 'ss-cycle' && i.sport === 'ta')!;
const SS_STRONGMAN = FULL_CATALOG.find((i) => i.runner === 'ss-cycle' && i.sport === 'strongman')!;
const SS_HYBRID = FULL_CATALOG.find((i) => i.runner === 'ss-cycle' && i.sport === 'hybrid')!;
const EXT_A = FULL_CATALOG.find((i) => i.runner === 'external-lms')!;
const EXT_B = FULL_CATALOG.find((i) => i.runner === 'external-lms' && i.id !== EXT_A.id)!;
const MIXED_SAMPLE: StrengthSportProgramCatalogItem[] = [SS_TA, SS_STRONGMAN, SS_HYBRID, EXT_A, EXT_B];

function textOf(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function cards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-ss="catalog-card"]'));
}

function cardById(container: HTMLElement, id: string): HTMLElement | null {
  return cards(container).find((el) => el.getAttribute('data-id') === id) ?? null;
}

function catalogCount(container: HTMLElement): string {
  return textOf(container.querySelector('[data-ss="catalog-count"]'));
}

function pickButton(card: HTMLElement): HTMLButtonElement {
  return card.querySelector('[data-ss="catalog-pick"]') as HTMLButtonElement;
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

describe('W3A: StrengthTwoPathsHome — стартовый выбор пути', () => {
  it('рендерит «Что делаем?», два пути и дисклеймер; клики ведут в каталог и мастер', () => {
    const onPickCatalog = vi.fn();
    const onPickBuilder = vi.fn();
    const { container } = render(<StrengthTwoPathsHome onPickCatalog={onPickCatalog} onPickBuilder={onPickBuilder} />);
    expect(container.querySelector('[data-ss="two-paths-home"]')).not.toBeNull();
    expect(textOf(container.querySelector('h2'))).toBe('Что делаем?');
    expect(textOf(container)).toContain('Готовая программа');
    expect(textOf(container)).toContain('Собрать по данным');
    expect(textOf(container)).toContain('Параметры — не персональная медицинская рекомендация; ПЭД не дозируется.');
    expect(container.querySelector('[data-ss="path-saved"]')).toBeNull();

    const catalogBtn = container.querySelector('[data-ss="path-catalog"]') as HTMLButtonElement;
    const builderBtn = container.querySelector('[data-ss="path-builder"]') as HTMLButtonElement;
    for (const btn of [catalogBtn, builderBtn]) {
      expect(btn).not.toBeNull();
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-label')).toBeTruthy();
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
    fireEvent.click(catalogBtn);
    expect(onPickCatalog).toHaveBeenCalledTimes(1);
    expect(onPickBuilder).not.toHaveBeenCalled();
    fireEvent.click(builderBtn);
    expect(onPickBuilder).toHaveBeenCalledTimes(1);
  });

  it('«Мои планы», слот режима в шапке и кастомный дисклеймер', () => {
    const onOpenSaved = vi.fn();
    const { container } = render(
      <StrengthTwoPathsHome
        onPickCatalog={() => {}}
        onPickBuilder={() => {}}
        onOpenSaved={onOpenSaved}
        workModeSlot={<div data-testid="work-mode-slot">Быстрый / Обычный / Про</div>}
        disclaimer="Свой дисклеймер"
      />,
    );
    expect(container.querySelector('[data-testid="work-mode-slot"]')).not.toBeNull();
    expect(textOf(container)).toContain('Свой дисклеймер');
    expect(textOf(container)).not.toContain('ПЭД не дозируется');
    const saved = container.querySelector('[data-ss="path-saved"]') as HTMLButtonElement;
    expect(saved).not.toBeNull();
    expect(saved.getAttribute('type')).toBe('button');
    expect(saved.getAttribute('aria-label')).toBe('Открыть мои планы');
    expect(parseFloat(saved.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(saved);
    expect(onOpenSaved).toHaveBeenCalledTimes(1);
  });
});

describe('W3A: StrengthProgramCatalogScreen — реальный каталог', () => {
  it('рендерит реальный каталог, счётчик role=status и обе секции (SS + внешние LMS)', () => {
    const { container } = render(<StrengthProgramCatalogScreen />);
    expect(container.querySelector('[data-ss="catalog"]')).not.toBeNull();
    expect(textOf(container.querySelector('h1'))).toBe('Готовые программы');
    expect(cards(container)).toHaveLength(FULL_CATALOG.length);

    const count = container.querySelector('[data-ss="catalog-count"]') as HTMLElement;
    expect(count).not.toBeNull();
    expect(count.getAttribute('role')).toBe('status');
    expect(count.getAttribute('aria-live')).toBe('polite');
    expect(catalogCount(container)).toContain(`Показано ${FULL_CATALOG.length} из ${FULL_CATALOG.length} программ`);

    const allText = textOf(container);
    expect(allText).toContain('Готовые программы ТА / стронг / гибрид');
    if (FULL_CATALOG.some((i) => i.runner === 'external-lms')) {
      expect(allText).toContain('Внешние шаблоны LMS (только чтение)');
    }
  });

  it('внешний шаблон LMS — только чтение: нет кнопки адаптации, есть бейдж и подсказка', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={[FIRST_SS, EXTERNAL]} />);
    const extCard = cardById(container, EXTERNAL.id);
    expect(extCard).not.toBeNull();
    expect(extCard!.getAttribute('data-runner')).toBe('external-lms');
    expect(extCard!.querySelector('[data-ss="catalog-adapt"]')).toBeNull();
    expect(textOf(extCard)).toContain('внешний шаблон LMS · только чтение');
    expect(textOf(extCard)).toContain(EXTERNAL_LMS_PLANNER_HINT);

    const ssCard = cardById(container, FIRST_SS.id);
    expect(ssCard).not.toBeNull();
    expect(ssCard!.querySelector('[data-ss="catalog-adapt"]')).not.toBeNull();
    expect(textOf(container)).toContain('Внешние шаблоны LMS (только чтение)');
  });

  it('поиск по названию фильтрует список и уменьшает счётчик; очистка возвращает всё', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={MIXED_SAMPLE} />);
    const input = container.querySelector('[data-ss="catalog-search"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.getAttribute('type')).toBe('text');
    expect(input.getAttribute('aria-label')).toBe('Поиск программ');
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);

    const before = cards(container).length;
    expect(before).toBe(MIXED_SAMPLE.length);
    const target = MIXED_SAMPLE[0];
    fireEvent.change(input, { target: { value: target.title } });

    const afterCards = cards(container);
    expect(afterCards.length).toBeLessThan(before);
    expect(cardById(container, target.id)).not.toBeNull();
    expect(catalogCount(container)).toContain(`из ${MIXED_SAMPLE.length} программ`);

    const clear = container.querySelector('[data-ss="catalog-search-clear"]') as HTMLButtonElement;
    expect(clear).not.toBeNull();
    expect(clear.getAttribute('type')).toBe('button');
    expect(clear.getAttribute('aria-label')).toBe('Очистить поиск');
    expect(parseFloat(clear.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(clear);
    expect(input.value).toBe('');
    expect(cards(container)).toHaveLength(before);
  });

  it('фильтр спорта «ТА» оставляет только карточки с видом ta', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={MIXED_SAMPLE} />);
    const chip = container.querySelector('[data-ss="catalog-filter-sport-ta"]') as HTMLButtonElement;
    expect(chip).not.toBeNull();
    expect(chip.getAttribute('type')).toBe('button');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(parseFloat(chip.style.minHeight)).toBeGreaterThanOrEqual(44);

    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    const visible = cards(container);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThan(MIXED_SAMPLE.length);
    for (const card of visible) expect(card.getAttribute('data-sport')).toBe('ta');
    expect(textOf(container.querySelector('[data-ss="catalog-count"]'))).toContain(
      `из ${MIXED_SAMPLE.length} программ`,
    );
  });

  it('фильтры-чипы: aria-pressed, мультивыбор оборудования и полный сброс', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={MIXED_SAMPLE} />);
    const click = (marker: string) => {
      const el = container.querySelector(`[data-ss="${marker}"]`) as HTMLButtonElement | null;
      expect(el, marker).not.toBeNull();
      fireEvent.click(el!);
    };
    click('catalog-filter-days-5');
    click('catalog-filter-equipment-barbell');
    click('catalog-filter-equipment-dumbbell');
    expect(container.querySelector('[data-ss="catalog-filter-days-5"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="catalog-filter-equipment-barbell"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(container.querySelector('[data-ss="catalog-filter-equipment-dumbbell"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(container.querySelector('[data-ss="catalog-filter-equipment-all"]')!.getAttribute('aria-pressed')).toBe(
      'false',
    );

    click('catalog-filter-equipment-all');
    expect(container.querySelector('[data-ss="catalog-filter-equipment-barbell"]')!.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(container.querySelector('[data-ss="catalog-filter-equipment-dumbbell"]')!.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(container.querySelector('[data-ss="catalog-filter-equipment-all"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );

    click('catalog-filter-period-base');
    click('catalog-filter-level-advanced');
    click('catalog-filter-weeks-le8');
    const reset = container.querySelector('[data-ss="catalog-reset"]') as HTMLButtonElement;
    expect(reset).not.toBeNull();
    expect(reset.getAttribute('type')).toBe('button');
    expect(reset.getAttribute('aria-label')).toBe('Сбросить фильтры');
    expect(parseFloat(reset.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(reset);

    for (const marker of [
      'catalog-filter-sport-all',
      'catalog-filter-level-all',
      'catalog-filter-period-all',
      'catalog-filter-weeks-all',
      'catalog-filter-days-all',
      'catalog-filter-equipment-all',
    ]) {
      expect(container.querySelector(`[data-ss="${marker}"]`)!.getAttribute('aria-pressed'), marker).toBe('true');
    }
    expect(cards(container)).toHaveLength(MIXED_SAMPLE.length);
  });
});

describe('W3A: сравнение 2 программ', () => {
  it('две карточки «В сравнение» → панель сравнения с фактами и дисклеймером; «Очистить» убирает', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={MIXED_SAMPLE} />);
    const before = cards(container);
    const firstPick = pickButton(before[0]);
    expect(firstPick.getAttribute('type')).toBe('button');
    expect(firstPick.getAttribute('aria-pressed')).toBe('false');
    expect(parseFloat(firstPick.style.minHeight)).toBeGreaterThanOrEqual(44);

    fireEvent.click(firstPick);
    expect(pickButton(cards(container)[0]).getAttribute('aria-pressed')).toBe('true');
    expect(textOf(pickButton(cards(container)[0]))).toBe('В сравнении');
    expect(container.querySelector('[data-ss="catalog-compare-panel"]')).toBeNull();

    fireEvent.click(pickButton(cards(container)[1]));
    const panel = container.querySelector('[data-ss="catalog-compare-panel"]');
    expect(panel).not.toBeNull();
    expect(panel!.getAttribute('role')).toBe('region');
    expect(panel!.getAttribute('aria-label')).toBe('Сравнение программ');
    const panelText = textOf(panel);
    expect(panelText).toContain('Сравнение параметров, не рекомендация');
    expect(panelText).toContain('Недели');
    expect(panelText).toContain('Источник');
    expect(panelText).toContain(MIXED_SAMPLE[0].title);
    expect(panelText).toContain(MIXED_SAMPLE[1].title);
    expect(panel!.querySelectorAll('tbody tr').length).toBeGreaterThanOrEqual(10);

    const clear = container.querySelector('[data-ss="catalog-compare-clear"]') as HTMLButtonElement;
    expect(clear).not.toBeNull();
    expect(clear.getAttribute('type')).toBe('button');
    expect(parseFloat(clear.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(clear);
    expect(container.querySelector('[data-ss="catalog-compare-panel"]')).toBeNull();
    expect(pickButton(cards(container)[0]).getAttribute('aria-pressed')).toBe('false');
  });

  it('«Закрыть» скрывает сравнение, «Сравнить» открывает снова; третья программа не добавляется', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={MIXED_SAMPLE} />);
    fireEvent.click(pickButton(cards(container)[0]));
    fireEvent.click(pickButton(cards(container)[1]));
    expect(container.querySelector('[data-ss="catalog-compare-panel"]')).not.toBeNull();

    const close = container.querySelector('[data-ss="catalog-compare-close"]') as HTMLButtonElement;
    expect(close).not.toBeNull();
    expect(close.getAttribute('type')).toBe('button');
    expect(close.getAttribute('aria-label')).toBe('Закрыть сравнение программ');
    expect(parseFloat(close.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(close);
    expect(container.querySelector('[data-ss="catalog-compare-panel"]')).toBeNull();

    const open = container.querySelector('[data-ss="catalog-compare-open"]') as HTMLButtonElement;
    expect(open).not.toBeNull();
    expect(open.getAttribute('type')).toBe('button');
    expect(open.disabled).toBe(false);
    expect(open.getAttribute('aria-label')).toBe('Сравнить выбранные программы');
    fireEvent.click(open);
    expect(container.querySelector('[data-ss="catalog-compare-panel"]')).not.toBeNull();

    const thirdPick = pickButton(cards(container)[2]);
    expect(thirdPick.disabled).toBe(true);
    expect(thirdPick.getAttribute('title')).toBe('Можно сравнить только 2');
    expect(thirdPick.getAttribute('aria-pressed')).toBe('false');
    expect(textOf(container.querySelector('[data-ss="catalog-compare-text"]'))).toContain('больше двух нельзя');
    fireEvent.click(thirdPick);
    expect(pickButton(cards(container)[2]).getAttribute('aria-pressed')).toBe('false');
    const panel = container.querySelector('[data-ss="catalog-compare-panel"]');
    expect(panel).not.toBeNull();
    expect(panel!.querySelectorAll('thead th')).toHaveLength(3);
  });
});

describe('W3A: адаптация, гейты профиля и превью', () => {
  it('«Адаптировать под себя» на SS-цикле вызывает onPickForAdapt с item', () => {
    const onPickForAdapt = vi.fn();
    const { container } = render(<StrengthProgramCatalogScreen items={MIXED_SAMPLE} onPickForAdapt={onPickForAdapt} />);
    const card = cardById(container, SS_TA.id)!;
    expect(card).not.toBeNull();
    const adapt = card.querySelector('[data-ss="catalog-adapt"]') as HTMLButtonElement;
    expect(adapt).not.toBeNull();
    expect(adapt.getAttribute('type')).toBe('button');
    expect(adapt.getAttribute('aria-label')).toBe(`Адаптировать под себя: ${SS_TA.title}`);
    expect(parseFloat(adapt.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(adapt.disabled).toBe(false);
    fireEvent.click(adapt);
    expect(onPickForAdapt).toHaveBeenCalledTimes(1);
    expect(onPickForAdapt.mock.calls[0][0].id).toBe(SS_TA.id);
  });

  it('профиль beginner: цикл без beginner получает «Недоступна» и disabled-адаптацию с причиной', () => {
    const blockedItem = FULL_CATALOG.find((i) => i.runner === 'ss-cycle' && !i.levels.includes('beginner'))!;
    expect(blockedItem).toBeTruthy();
    const { container } = render(
      <StrengthProgramCatalogScreen items={[SS_TA, blockedItem]} profile={{ level: 'beginner' }} />,
    );
    const card = cardById(container, blockedItem.id)!;
    expect(card).not.toBeNull();
    const fit = card.querySelector('[data-ss="catalog-fit"]');
    expect(fit).not.toBeNull();
    expect(textOf(fit)).toContain('Недоступна');
    const blockers = card.querySelector('[data-ss="catalog-fit-blockers"]');
    expect(blockers).not.toBeNull();
    expect(textOf(blockers)).toContain('гейт уровня');
    const adapt = card.querySelector('[data-ss="catalog-adapt"]') as HTMLButtonElement;
    expect(adapt.disabled).toBe(true);
    expect(adapt.getAttribute('title')).toBeTruthy();
    expect(adapt.getAttribute('aria-describedby')).toBe(blockers!.getAttribute('id'));

    const okCard = cardById(container, SS_TA.id)!;
    expect(textOf(okCard.querySelector('[data-ss="catalog-fit"]'))).toContain('Совместима');
    expect((okCard.querySelector('[data-ss="catalog-adapt"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('profile.excludedExercises первого упражнения первого SS-цикла — бейдж «Требует адаптации/Недоступна» и причина', () => {
    const firstExerciseId = FIRST_SS.preview[0]?.days?.[0]?.topExercises?.[0];
    expect(firstExerciseId).toBeTruthy();
    const profile = { excludedExercises: [firstExerciseId!] };
    const expected = filterProgramCatalog([FIRST_SS], { profile })[0];
    expect(expected.fit === 'requires_adaptation' || expected.fit === 'blocked').toBe(true);

    const { container } = render(<StrengthProgramCatalogScreen items={[FIRST_SS]} profile={profile} />);
    const card = cardById(container, FIRST_SS.id)!;
    expect(card).not.toBeNull();
    const fit = card.querySelector('[data-ss="catalog-fit"]');
    expect(fit).not.toBeNull();
    expect(fit!.getAttribute('data-fit')).toBe(expected.fit);
    expect(textOf(fit)).toContain(expected.fit === 'blocked' ? 'Недоступна' : 'Требует адаптации');
    expect(textOf(fit)).toContain(firstExerciseId!);
    expect(textOf(fit)).toContain('Исключено пользователем');

    const adapt = card.querySelector('[data-ss="catalog-adapt"]') as HTMLButtonElement;
    if (expected.fit === 'blocked') {
      expect(adapt.disabled).toBe(true);
      expect(adapt.getAttribute('title')).toBeTruthy();
    } else {
      expect(adapt.disabled).toBe(false);
    }
  });

  it('превью разворачивается локально (aria-expanded, недели/дни/условия) и сворачивается', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={[FIRST_SS]} />);
    const card = cardById(container, FIRST_SS.id)!;
    const previewBtn = card.querySelector('[data-ss="catalog-preview"]') as HTMLButtonElement;
    expect(previewBtn).not.toBeNull();
    expect(previewBtn.getAttribute('type')).toBe('button');
    expect(previewBtn.getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('[data-ss="catalog-preview-body"]')).toBeNull();

    fireEvent.click(previewBtn);
    expect(previewBtn.getAttribute('aria-expanded')).toBe('true');
    const body = card.querySelector('[data-ss="catalog-preview-body"]');
    expect(body).not.toBeNull();
    const bodyText = textOf(body);
    expect(bodyText).toContain('Неделя 1');
    expect(bodyText).toContain('День 1');
    if (FIRST_SS.description) expect(bodyText).toContain(FIRST_SS.description);
    if (FIRST_SS.conditions.length > 0) expect(bodyText).toContain(FIRST_SS.conditions[0]);

    fireEvent.click(previewBtn);
    expect(previewBtn.getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('[data-ss="catalog-preview-body"]')).toBeNull();
  });

  it('StrengthProgramCard: onPreview вызывается, а provenance не дублирует «Источник: Источник»', () => {
    const onPreview = vi.fn();
    const { container } = render(<StrengthProgramCard item={FIRST_SS} onPreview={onPreview} />);
    const card = container.querySelector('[data-ss="catalog-card"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.getAttribute('data-id')).toBe(FIRST_SS.id);
    expect(textOf(card.querySelector('[data-ss="catalog-card-title"]'))).toBe(FIRST_SS.title);
    expect(card.querySelector('[data-ss="catalog-pick"]')).toBeNull();

    const previewBtn = card.querySelector('[data-ss="catalog-preview"]') as HTMLButtonElement;
    fireEvent.click(previewBtn);
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview.mock.calls[0][0].id).toBe(FIRST_SS.id);
    expect(previewBtn.getAttribute('aria-expanded')).toBe('true');

    const provenanceText = textOf(card.querySelector('[data-ss="catalog-provenance"]'));
    expect(provenanceText).not.toMatch(/Источник:\s*Источник/);
    expect(provenanceText).toContain('источник указан');
  });

  it('пустой результат: «Ничего не найдено» и кнопка сброса возвращает список', () => {
    const { container } = render(<StrengthProgramCatalogScreen items={[FIRST_SS]} />);
    const input = container.querySelector('[data-ss="catalog-search"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'zzzzzz' } });
    expect(cards(container)).toHaveLength(0);
    const empty = container.querySelector('[data-ss="catalog-empty"]');
    expect(empty).not.toBeNull();
    expect(textOf(empty)).toContain('Ничего не найдено');
    expect(catalogCount(container)).toContain('Показано 0 из 1 программ');

    const reset = empty!.querySelector('[data-ss="catalog-empty-reset"]') as HTMLButtonElement;
    expect(reset).not.toBeNull();
    expect(reset.getAttribute('type')).toBe('button');
    expect(reset.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(reset.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(reset);
    expect(cards(container)).toHaveLength(1);
    expect(input.value).toBe('');
    expect(catalogCount(container)).toContain('Показано 1 из 1 программ');
  });
});

describe('W3A: kit-контракт, StrengthProgramCompare и 390', () => {
  it('в каталоге нет select/checkbox; все кнопки type=button и с aria-label; onBack/onOpenSaved', () => {
    const onBack = vi.fn();
    const onOpenSaved = vi.fn();
    const { container } = render(
      <StrengthProgramCatalogScreen items={MIXED_SAMPLE} onBack={onBack} onOpenSaved={onOpenSaved} />,
    );
    expect(container.querySelectorAll('select')).toHaveLength(0);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    const allButtons = Array.from(container.querySelectorAll('button'));
    expect(allButtons.length).toBeGreaterThan(5);
    for (const button of allButtons) {
      expect(button.getAttribute('type')).toBe('button');
      expect(button.getAttribute('aria-label')).toBeTruthy();
    }
    for (const button of Array.from(container.querySelectorAll('button[data-ss]'))) {
      expect(button.getAttribute('type')).toBe('button');
      expect(button.getAttribute('aria-label')).toBeTruthy();
    }

    const back = container.querySelector('[data-ss="catalog-back"]') as HTMLButtonElement;
    expect(back).not.toBeNull();
    expect(back.getAttribute('aria-label')).toBe('Назад к выбору пути');
    expect(parseFloat(back.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);

    const saved = container.querySelector('[data-ss="catalog-saved"]') as HTMLButtonElement;
    expect(saved).not.toBeNull();
    expect(saved.getAttribute('aria-label')).toBe('Открыть мои планы');
    expect(parseFloat(saved.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(saved);
    expect(onOpenSaved).toHaveBeenCalledTimes(1);

    const search = container.querySelector('[data-ss="catalog-search"]') as HTMLInputElement;
    expect(search.getAttribute('aria-label')).toBe('Поиск программ');
  });

  it('StrengthProgramCompare: <2 — сообщение без таблицы; 3 программы — 3 колонки фактов, дисклеймер, «Закрыть»', () => {
    const single = render(<StrengthProgramCompare items={[FIRST_SS]} />);
    expect(single.container.querySelector('table')).toBeNull();
    expect(textOf(single.container.querySelector('[data-ss="catalog-compare-panel"]'))).toContain('две программы');
    single.unmount();

    const onClose = vi.fn();
    const three = [MIXED_SAMPLE[0], MIXED_SAMPLE[1], MIXED_SAMPLE[2]];
    const { container } = render(<StrengthProgramCompare items={three} onClose={onClose} />);
    const panel = container.querySelector('[data-ss="catalog-compare-panel"]')!;
    expect(panel.getAttribute('role')).toBe('region');
    expect(panel.getAttribute('aria-label')).toBe('Сравнение программ');
    expect(panel.querySelectorAll('thead th')).toHaveLength(4);
    const panelText = textOf(panel);
    for (const item of three) expect(panelText).toContain(item.title);
    expect(panelText).toContain('Сравнение параметров, не рекомендация');
    expect(panelText).not.toMatch(/лучше|хуже/i);

    const close = panel.querySelector('[data-ss="catalog-compare-close"]') as HTMLButtonElement;
    expect(close).not.toBeNull();
    expect(close.getAttribute('type')).toBe('button');
    expect(parseFloat(close.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('390×844: экран каталога рендерится без исключений и держит kit-контракт', () => {
    const prevWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    try {
      const { container } = render(<StrengthProgramCatalogScreen items={MIXED_SAMPLE} />);
      expect(cards(container)).toHaveLength(MIXED_SAMPLE.length);
      expect(container.querySelectorAll('select')).toHaveLength(0);
      expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
      expect(Array.from(container.querySelectorAll('button')).every((b) => b.getAttribute('type') === 'button')).toBe(
        true,
      );
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: prevWidth });
    }
  });
});
