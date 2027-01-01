/**
 * desktop-marketplace-workspace.test.tsx — desktop-раскладка «Магазина»
 * (W5-45): list-detail с поиском/категориями/сортировкой, деталями товара
 * и сравнением до 3 позиций. Данные и цены — только из marketplace.engine.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { MOCK_MARKETPLACE_DB, generateAffiliateLink, getBestPrice } from '../../engines/marketplace.engine';
import DefaultMarketplaceWorkspace, {
  DesktopMarketplaceWorkspace,
} from '../desktop/screens/DesktopMarketplaceWorkspace';

const CYRILLIC = /[А-Яа-яЁё]/;

function byId(id: string) {
  const item = MOCK_MARKETPLACE_DB.find((entry) => entry.id === id);
  if (!item) throw new Error(`Нет товара ${id} в MOCK_MARKETPLACE_DB`);
  return item;
}

function renderWorkspace(props: { onBackHub?: () => void; actions?: React.ReactNode } = {}) {
  return render(
    <DesktopMarketplaceWorkspace onBackHub={props.onBackHub} actions={props.actions}>
      <p data-testid="legacy-child">legacy</p>
    </DesktopMarketplaceWorkspace>,
  );
}

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
});

describe('DesktopMarketplaceWorkspace', () => {
  it('1. по умолчанию list-detail: data-desktop-layout="marketplace", legacy-child не в DOM, слоты оболочки проброшены', () => {
    const onBackHub = vi.fn();
    const { container } = renderWorkspace({
      onBackHub,
      actions: <button type="button">Экспорт</button>,
    });

    expect(DefaultMarketplaceWorkspace).toBe(DesktopMarketplaceWorkspace);
    const shell = container.querySelector('section.d-screen-shell');
    expect(shell?.getAttribute('data-desktop-shell')).toBe('marketplace');
    expect(shell?.getAttribute('data-section')).toBe('marketplace');
    expect(container.querySelector('.d-market[data-desktop-layout="marketplace"]')).not.toBeNull();
    expect(screen.queryByTestId('legacy-child')).toBeNull();
    expect(container.querySelector('.d-screen-bar-title')?.textContent).toBe('Магазин');
    expect(container.querySelector('.d-screen-bar-actions button')?.textContent).toBe('Экспорт');

    fireEvent.click(screen.getByRole('button', { name: /К обзору/ }));
    expect(onBackHub).toHaveBeenCalledTimes(1);
  });

  it('2. список показывает все товары MOCK_MARKETPLACE_DB: счётчик, первый по цене, лучшая цена из getBestPrice', () => {
    const { container } = renderWorkspace();

    const items = container.querySelectorAll('[data-market-list] [data-market-item]');
    expect(items).toHaveLength(MOCK_MARKETPLACE_DB.length);
    expect(items[0].getAttribute('data-market-item')).toBe('aspirin');

    const firstItem = items[0] as HTMLElement;
    const aspirin = byId('aspirin');
    const best = getBestPrice(aspirin.purchaseOptions)!;
    expect(firstItem.textContent).toContain(aspirin.name);
    expect(firstItem.textContent).toContain('Фарма');
    expect(firstItem.textContent).toContain(aspirin.dailyDose!);
    expect(within(firstItem).getByText(`от ${best.price} ${best.currency}`)).toBeInTheDocument();
    expect(within(firstItem).getByText('Предложений: 3')).toBeInTheDocument();

    const count = container.querySelector('[data-market-count]');
    expect(count?.textContent).toBe(`Найдено: ${MOCK_MARKETPLACE_DB.length}`);
    expect(count?.getAttribute('aria-live')).toBe('polite');

    const prices = Array.from(items).map((element) => {
      const id = element.getAttribute('data-market-item')!;
      return getBestPrice(byId(id).purchaseOptions)?.price ?? Number.POSITIVE_INFINITY;
    });
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('3. поиск и фильтр категории сужают список, сортировка по названию меняет порядок', () => {
    const { container } = renderWorkspace();
    const search = screen.getByRole('searchbox', { name: 'Поиск по каталогу' });

    fireEvent.change(search, { target: { value: 'небиволол' } });
    let items = container.querySelectorAll('[data-market-item]');
    expect(items).toHaveLength(1);
    expect(items[0].getAttribute('data-market-item')).toBe('nebivolol');
    expect(container.querySelector('[data-market-count]')?.textContent).toBe('Найдено: 1');

    fireEvent.click(screen.getByRole('button', { name: 'Очистить поиск' }));
    expect(container.querySelectorAll('[data-market-item]')).toHaveLength(MOCK_MARKETPLACE_DB.length);

    fireEvent.click(screen.getByRole('button', { name: 'Витамины' }));
    items = container.querySelectorAll('[data-market-item]');
    expect(items).toHaveLength(2);
    expect(
      Array.from(items)
        .map((element) => element.getAttribute('data-market-item'))
        .sort(),
    ).toEqual(['selenium', 'zinc']);
    expect(container.querySelector('[data-market-count]')?.textContent).toBe('Найдено: 2');
    expect(screen.getByRole('button', { name: 'Витамины' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.change(search, { target: { value: 'аспирин' } });
    expect(container.querySelectorAll('[data-market-item]')).toHaveLength(0);
    expect(container.querySelector('[data-market-count]')?.textContent).toBe('Найдено: 0');
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(container.querySelectorAll('[data-market-item]')).toHaveLength(MOCK_MARKETPLACE_DB.length);

    fireEvent.click(screen.getByRole('button', { name: 'Название' }));
    const sortedByName = [...MOCK_MARKETPLACE_DB].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const actualOrder = Array.from(container.querySelectorAll('[data-market-item]')).map((element) =>
      element.getAttribute('data-market-item'),
    );
    expect(actualOrder).toEqual(sortedByName.map((item) => item.id));
  });

  it('4. выбор товара показывает детали: название, категория, описание, офферы и ссылки «Перейти»', () => {
    const { container } = renderWorkspace();
    const detail = container.querySelector('[data-market-detail]') as HTMLElement;
    expect(within(detail).getByText('Товар не выбран')).toBeInTheDocument();
    expect(within(detail).getByText(/Сравнение пусто/)).toBeInTheDocument();

    fireEvent.click(container.querySelector('[data-market-select="aspirin"]')!);
    const aspirin = byId('aspirin');
    const best = getBestPrice(aspirin.purchaseOptions)!;

    expect(within(detail).getByRole('heading', { name: aspirin.name })).toBeInTheDocument();
    expect(within(detail).getAllByText('Фарма').length).toBeGreaterThanOrEqual(1);
    expect(within(detail).getByText(aspirin.dailyDose!)).toBeInTheDocument();
    expect(within(detail).getByText(aspirin.synergy!)).toBeInTheDocument();
    expect(within(detail).getByText('Лучшая цена')).toBeInTheDocument();
    expect(within(detail).getByText(`${best.price} ${best.currency}`)).toBeInTheDocument();

    const offers = detail.querySelectorAll('[data-market-offers] [data-market-offer]');
    expect(offers).toHaveLength(aspirin.purchaseOptions.length);
    const bestOffer = detail.querySelector(`[data-market-offer="${best.platform}"]`);
    expect(bestOffer?.getAttribute('data-best')).toBe('true');

    aspirin.purchaseOptions.forEach((option) => {
      const link = detail.querySelector(`a[data-market-go="${option.platform}"]`) as HTMLAnchorElement | null;
      expect(link).not.toBeNull();
      expect(link?.textContent).toContain('Перейти');
      expect(link?.getAttribute('href')).toBe(generateAffiliateLink(option));
      expect(link?.getAttribute('target')).toBe('_blank');
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    });

    expect(container.querySelector('[data-market-item="aspirin"]')?.getAttribute('data-selected')).toBe('true');
    expect(container.querySelector('[data-market-select="aspirin"]')?.getAttribute('aria-current')).toBe('true');

    const detailCompare = detail.querySelector('[data-market-detail-compare]') as HTMLButtonElement;
    expect(detailCompare.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(detailCompare);
    expect(detailCompare.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-market-compare-col="aspirin"]')).not.toBeNull();
    expect(container.querySelector('[data-market-compare="aspirin"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('5. сравнение: до 3 товаров, таблица характеристик/цен/продавцов, 4-й не добавляется (сообщение), очистка', () => {
    const { container } = renderWorkspace();
    const comparePanel = container.querySelector('[data-market-compare-panel]') as HTMLElement;
    expect(comparePanel.querySelector('[data-market-compare-empty]')).not.toBeNull();
    expect(comparePanel.querySelector('[data-market-compare-table]')).toBeNull();

    const clickCompare = (id: string) => {
      const button = container.querySelector(`[data-market-compare="${id}"]`);
      if (!button) throw new Error(`Нет кнопки сравнения для ${id}`);
      fireEvent.click(button);
    };

    clickCompare('aspirin');
    clickCompare('telmi');
    clickCompare('melatonin');

    const cols = Array.from(comparePanel.querySelectorAll('[data-market-compare-col]')).map((element) =>
      element.getAttribute('data-market-compare-col'),
    );
    expect(cols).toEqual(['aspirin', 'telmi', 'melatonin']);
    expect(comparePanel.querySelector('[data-market-compare-empty]')).toBeNull();

    const table = comparePanel.querySelector('table[data-market-compare-table]') as HTMLElement;
    expect(table).not.toBeNull();
    expect(within(table).getByText('Категория')).toBeInTheDocument();
    expect(within(table).getByText('Лучшая цена')).toBeInTheDocument();
    expect(within(table).getByText('Продавцы')).toBeInTheDocument();

    const aspirinBest = getBestPrice(byId('aspirin').purchaseOptions)!;
    expect(table.querySelector('[data-market-compare-price="aspirin"]')?.textContent).toBe(
      `${aspirinBest.price} ${aspirinBest.currency}`,
    );
    const sellersRow = table.querySelector('[data-market-compare-row="sellers"]');
    expect(sellersRow?.textContent).toContain('apteka');
    expect(sellersRow?.textContent).toContain(`${aspirinBest.price} ${aspirinBest.currency}`);
    const telmi = byId('telmi');
    expect(table.textContent).toContain(telmi.name);
    expect(table.textContent).toContain(telmi.dailyDose!);

    clickCompare('metformin');
    expect(comparePanel.querySelectorAll('[data-market-compare-col]')).toHaveLength(3);
    expect(comparePanel.querySelector('[data-market-compare-col="metformin"]')).toBeNull();
    const alert = comparePanel.querySelector('[data-market-compare-alert]');
    expect(alert).not.toBeNull();
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain('3');
    expect(container.querySelector('[data-market-compare="metformin"]')?.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(comparePanel.querySelector('[data-market-compare-remove="telmi"]')!);
    expect(comparePanel.querySelectorAll('[data-market-compare-col]')).toHaveLength(2);
    expect(comparePanel.querySelector('[data-market-compare-alert]')).toBeNull();

    clickCompare('metformin');
    expect(comparePanel.querySelectorAll('[data-market-compare-col]')).toHaveLength(3);
    expect(comparePanel.querySelector('[data-market-compare-col="metformin"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Очистить сравнение' }));
    expect(comparePanel.querySelectorAll('[data-market-compare-col]')).toHaveLength(0);
    expect(comparePanel.querySelector('[data-market-compare-table]')).toBeNull();
    expect(comparePanel.querySelector('[data-market-compare-empty]')).not.toBeNull();
    expect(container.querySelector('[data-market-compare="aspirin"]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('6. «Классический вид» монтирует children и размонтирует нативную раскладку, обратно — возвращает', () => {
    const { container } = renderWorkspace();
    expect(screen.queryByTestId('legacy-child')).toBeNull();
    expect(container.querySelector('[data-desktop-layout="marketplace"]')).not.toBeNull();

    const toggle = container.querySelector('[data-desktop-classic-toggle]') as HTMLButtonElement | null;
    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle!);

    expect(screen.getByTestId('legacy-child')).toBeInTheDocument();
    expect(container.querySelector('[data-desktop-layout="marketplace"]')).toBeNull();
    expect(container.querySelector('[data-market-list]')).toBeNull();
    expect(container.querySelector('.d-screen-shell-body')?.textContent).toContain('legacy');
    expect(container.querySelector('[data-desktop-classic-toggle]')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(container.querySelector('[data-desktop-classic-toggle]')!);
    expect(screen.queryByTestId('legacy-child')).toBeNull();
    expect(container.querySelector('[data-desktop-layout="marketplace"]')).not.toBeNull();
  });

  it('7. EN-локаль: весь хром без кириллицы (кроме данных товаров), переключение реактивно', () => {
    act(() => setLocale('en'));
    const { container } = renderWorkspace();
    const chromeTexts: string[] = [];

    const search = screen.getByRole('searchbox', { name: 'Search the catalog' });
    expect(search.getAttribute('placeholder')).toBe('Search by name or category…');
    chromeTexts.push(search.getAttribute('placeholder') ?? '');
    chromeTexts.push(search.getAttribute('aria-label') ?? '');

    const count = container.querySelector('[data-market-count]');
    expect(count?.textContent).toBe(`Found: ${MOCK_MARKETPLACE_DB.length}`);
    chromeTexts.push(count?.textContent ?? '');

    const classicToggle = container.querySelector('[data-desktop-classic-toggle]');
    expect(classicToggle?.textContent).toBe('Classic view');
    chromeTexts.push(classicToggle?.textContent ?? '');

    const categories = within(container.querySelector('.d-market-chips') as HTMLElement);
    expect(categories.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'All',
      'Pharma',
      'Supplements',
      'Vitamins',
    ]);
    categories.getAllByRole('button').forEach((button) => chromeTexts.push(button.textContent ?? ''));

    const sortGroup = within(container.querySelector('.d-market-sort') as HTMLElement);
    expect(sortGroup.getAllByRole('button').map((button) => button.textContent)).toEqual(['Price', 'Name']);
    sortGroup.getAllByRole('button').forEach((button) => chromeTexts.push(button.textContent ?? ''));

    const detail = container.querySelector('[data-market-detail]') as HTMLElement;
    chromeTexts.push(detail.querySelector('.d-market-detail-card')?.textContent ?? '');
    chromeTexts.push(container.querySelector('[data-market-compare-empty]')?.textContent ?? '');

    const aspirinItem = container.querySelector('[data-market-item="aspirin"]') as HTMLElement;
    chromeTexts.push(aspirinItem.querySelector('[data-market-best-price]')?.textContent ?? '');
    chromeTexts.push(aspirinItem.querySelector('.d-market-tag')?.textContent ?? '');
    chromeTexts.push(aspirinItem.querySelector('.d-market-item-offers')?.textContent ?? '');
    chromeTexts.push(aspirinItem.querySelector('[data-market-compare="aspirin"]')?.textContent ?? '');

    fireEvent.click(screen.getByRole('button', { name: 'Pharma' }));
    expect(container.querySelector('[data-market-count]')?.textContent).toBe('Found: 5');
    chromeTexts.push(container.querySelector('[data-market-count]')?.textContent ?? '');

    fireEvent.click(container.querySelector('[data-market-compare="aspirin"]')!);
    const table = container.querySelector('table[data-market-compare-table]') as HTMLElement;
    expect(table).not.toBeNull();
    chromeTexts.push(table.getAttribute('aria-label') ?? '');
    expect(table.getAttribute('aria-label')).toBe('Product comparison table');
    expect(container.querySelector('.d-market-panel-title')?.textContent).toBe('Comparison (1/3)');
    chromeTexts.push(container.querySelector('.d-market-panel-title')?.textContent ?? '');
    expect(container.querySelector('[data-market-compare-clear]')?.textContent).toBe('Clear comparison');
    chromeTexts.push(container.querySelector('[data-market-compare-clear]')?.textContent ?? '');
    const rowHeaders = Array.from(table.querySelectorAll('tbody th')).map((cell) => cell.textContent ?? '');
    expect(rowHeaders).toEqual(['Category', 'Dose', 'Mechanisms', 'Best price', 'Sellers', 'Synergy']);
    rowHeaders.forEach((text) => chromeTexts.push(text));
    chromeTexts.push(table.querySelector('thead th')?.textContent ?? '');

    fireEvent.click(container.querySelector('[data-market-select="aspirin"]')!);
    const detailCard = container.querySelector('.d-market-detail-card') as HTMLElement;
    const factLabels = Array.from(detailCard.querySelectorAll('dt')).map((cell) => cell.textContent ?? '');
    expect(factLabels).toEqual(['Dose', 'Mechanisms', 'Synergy']);
    factLabels.forEach((text) => chromeTexts.push(text));
    chromeTexts.push(detailCard.querySelector('.d-market-subtitle')?.textContent ?? '');
    chromeTexts.push(detailCard.querySelector('.d-market-badge-best')?.textContent ?? '');
    chromeTexts.push(detailCard.querySelector('.d-market-offer-meta')?.textContent ?? '');
    chromeTexts.push(detailCard.querySelector('.d-market-go')?.textContent ?? '');
    chromeTexts.push(detailCard.querySelector('[data-market-detail-compare]')?.textContent ?? '');

    const ariaLabels = [
      container.querySelector('.d-market-list-pane')?.getAttribute('aria-label'),
      container.querySelector('.d-market-chips')?.getAttribute('aria-label'),
      container.querySelector('.d-market-sort')?.getAttribute('aria-label'),
      container.querySelector('.d-market-detail')?.getAttribute('aria-label'),
      container.querySelector('.d-market-detail-card')?.getAttribute('aria-label'),
      container.querySelector('.d-market-list')?.getAttribute('aria-label'),
    ];
    ariaLabels.forEach((label) => {
      expect(label).toBeTruthy();
      chromeTexts.push(label ?? '');
    });

    for (const text of chromeTexts) {
      expect(CYRILLIC.test(text), text).toBe(false);
    }

    act(() => setLocale('ru'));
    expect(container.querySelector('[data-market-count]')?.textContent).toBe('Найдено: 5');
    expect(screen.getByRole('searchbox', { name: 'Поиск по каталогу' })).toBeInTheDocument();
  });

  it('8. товар без предложений: «нет предложений» в списке, деталях и сравнении, без ссылок «Перейти»', () => {
    const noOfferItem = {
      id: 'test-no-offers',
      name: 'Тестовый товар без предложений',
      category: 'pharma',
      purchaseOptions: [],
    };
    MOCK_MARKETPLACE_DB.push(noOfferItem);
    try {
      const { container } = renderWorkspace();
      fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по каталогу' }), {
        target: { value: 'тестовый товар' },
      });

      const item = container.querySelector('[data-market-item="test-no-offers"]') as HTMLElement | null;
      expect(item).not.toBeNull();
      expect(within(item as HTMLElement).getByText('нет предложений')).toBeInTheDocument();

      fireEvent.click(container.querySelector('[data-market-select="test-no-offers"]')!);
      const detail = container.querySelector('[data-market-detail]') as HTMLElement;
      expect(within(detail).getByRole('heading', { name: noOfferItem.name })).toBeInTheDocument();
      expect(within(detail).getAllByText('нет предложений').length).toBeGreaterThanOrEqual(1);
      expect(detail.querySelectorAll('[data-market-go]')).toHaveLength(0);

      fireEvent.click(container.querySelector('[data-market-compare="test-no-offers"]')!);
      const table = container.querySelector('table[data-market-compare-table]') as HTMLElement;
      expect(table.querySelector('[data-market-compare-price="test-no-offers"]')?.textContent).toBe('нет предложений');
    } finally {
      const index = MOCK_MARKETPLACE_DB.indexOf(noOfferItem);
      if (index >= 0) MOCK_MARKETPLACE_DB.splice(index, 1);
    }
  });
});
