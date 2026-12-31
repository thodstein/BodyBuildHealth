/**
 * desktop-ui-kit-v3.test.tsx — кит v3 Windows-оболочки (W5-12):
 * DesktopPageHeader (крошки), DesktopToolbar, DesktopCard, DesktopDataTable
 * (сортировка/клавиатура/состояния), DesktopInspector (Esc/фокус/overlay),
 * DesktopBanner, DesktopErrorState, DesktopSparkline и useCountUp
 * (reduced/disabled/анимация по rAF).
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopBanner } from '../desktop/DesktopBanner';
import { DesktopCard } from '../desktop/DesktopCard';
import { DesktopDataTable, type DesktopDataTableColumn } from '../desktop/DesktopDataTable';
import { DesktopErrorState } from '../desktop/DesktopErrorState';
import { DesktopInspector } from '../desktop/DesktopInspector';
import { DesktopPageHeader } from '../desktop/DesktopPageHeader';
import { DesktopSparkline } from '../desktop/DesktopSparkline';
import { DesktopToolbar } from '../desktop/DesktopToolbar';
import { countUpValue, useCountUp } from '../desktop/useCountUp';

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  document.documentElement.removeAttribute('data-motion');
  document.body.style.overflow = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mockReducedMotionMedia(matches: boolean): () => void {
  const original = window.matchMedia;
  const impl = ((query: string) => ({
    matches: matches && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, 'matchMedia', { value: impl, writable: true, configurable: true });
  return () => {
    Object.defineProperty(window, 'matchMedia', { value: original, writable: true, configurable: true });
  };
}

describe('DesktopPageHeader v3', () => {
  it('1. крошки: nav с aria-label, кнопки для onClick, span для текущей, разделители aria-hidden', () => {
    const onRoot = vi.fn();
    const onMid = vi.fn();
    const { container } = render(
      <DesktopPageHeader
        eyebrow="АНАЛИТИКА"
        title="Анализы"
        subtitle="Биомаркеры и динамика"
        meta={<span className="chip">12 показателей</span>}
        actions={<button type="button">Добавить</button>}
        className="extra"
        breadcrumbs={[
          { label: 'Здоровье', onClick: onRoot },
          { label: 'Анализы', onClick: onMid },
          { label: 'Биохимия' },
        ]}
      />,
    );
    const header = container.querySelector('header') as HTMLElement;
    expect(header.className).toBe('d-page-header extra');

    const nav = screen.getByRole('navigation', { name: 'Хлебные крошки' });
    expect(nav.className).toBe('d-page-breadcrumbs');
    expect(nav.parentElement?.classList.contains('d-page-header-text')).toBe(true);

    const buttons = within(nav).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Здоровье', 'Анализы']);
    expect(buttons[0].className).toBe('d-page-crumb d-page-crumb-link');
    fireEvent.click(buttons[0]);
    expect(onRoot).toHaveBeenCalledTimes(1);
    fireEvent.click(buttons[1]);
    expect(onMid).toHaveBeenCalledTimes(1);

    const spans = Array.from(nav.querySelectorAll('span.d-page-crumb'));
    expect(spans.map((span) => span.textContent)).toEqual(['Биохимия']);
    expect(spans[0].getAttribute('aria-current')).toBe('page');
    expect(buttons[1].getAttribute('aria-current')).toBeNull();
    expect(nav.querySelectorAll('.d-page-crumb-sep').length).toBe(2);
    expect(nav.querySelectorAll('.d-page-crumb-sep svg').length).toBe(2);
    expect(nav.querySelectorAll('[aria-current="page"]').length).toBe(1);

    expect(container.querySelector('.d-page-header-text > .d-page-eyebrow')?.textContent).toBe('АНАЛИТИКА');
    expect(container.querySelector('h1.d-page-title')?.textContent).toBe('Анализы');
    expect(container.querySelector('.d-page-sub')?.textContent).toBe('Биомаркеры и динамика');
    expect(container.querySelector('.d-page-meta .chip')?.textContent).toBe('12 показателей');
    expect(container.querySelector('.d-page-actions button')?.textContent).toBe('Добавить');
  });

  it('2. без крошек nav не рендерится; старая сигнатура (string) работает; EN-локаль переводит aria-label', () => {
    const { container, rerender } = render(
      <DesktopPageHeader eyebrow="ПРОФИЛЬ" title="Профиль" subtitle="Настройки" />,
    );
    expect(container.querySelector('nav')).toBeNull();
    expect(container.querySelector('.d-page-header')?.className).toBe('d-page-header');
    expect(container.querySelectorAll('h1').length).toBe(1);

    act(() => {
      setLocale('en');
    });
    rerender(
      <DesktopPageHeader title="Profile" breadcrumbs={[{ label: 'Home', onClick: () => {} }, { label: 'Profile' }]} />,
    );
    expect(screen.getByRole('navigation', { name: 'Breadcrumbs' })).toBeInTheDocument();

    rerender(<DesktopPageHeader title="Profile" breadcrumbs={[]} />);
    expect(container.querySelector('nav')).toBeNull();
  });
});

describe('DesktopToolbar', () => {
  it('3. role=toolbar, aria-label, className и дочерние контролы', () => {
    const { container } = render(
      <DesktopToolbar label="Фильтры анализов" className="extra">
        <button type="button">Все</button>
        <input aria-label="Поиск" />
      </DesktopToolbar>,
    );
    const bar = screen.getByRole('toolbar', { name: 'Фильтры анализов' });
    expect(bar.className).toBe('d-toolbar extra');
    expect(container.querySelector('.d-toolbar')).toBe(bar);
    expect(within(bar).getByRole('button', { name: 'Все' })).toBeInTheDocument();
    expect(within(bar).getByRole('textbox', { name: 'Поиск' })).toBeInTheDocument();
  });
});

describe('DesktopCard', () => {
  it('4. tier-классы, стандартный tier по умолчанию, interactive и проброс rest-атрибутов', () => {
    const onClick = vi.fn();
    const { container, rerender } = render(<DesktopCard>Тело</DesktopCard>);
    const card = container.firstElementChild as HTMLElement;
    expect(card.className).toBe('d-card d-card--standard');
    expect(card.getAttribute('data-interactive')).toBeNull();
    expect(card.textContent).toBe('Тело');

    rerender(
      <DesktopCard tier="hero" interactive className="extra" data-testid="hero" aria-label="Герой" onClick={onClick}>
        H
      </DesktopCard>,
    );
    const hero = screen.getByTestId('hero');
    expect(hero.className).toBe('d-card d-card--hero is-interactive extra');
    expect(hero.getAttribute('data-interactive')).toBe('true');
    expect(hero.getAttribute('aria-label')).toBe('Герой');
    fireEvent.click(hero);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<DesktopCard tier="summary">S</DesktopCard>);
    expect(container.firstElementChild?.className).toBe('d-card d-card--summary');

    rerender(<DesktopCard tier="ghost">G</DesktopCard>);
    expect(container.firstElementChild?.className).toBe('d-card d-card--ghost');

    rerender(<DesktopCard tier="standard">St</DesktopCard>);
    expect(container.firstElementChild?.className).toBe('d-card d-card--standard');
  });
});

interface Row {
  id: string;
  name: string;
  value: number;
  when: string;
}

const ROWS: Row[] = [
  { id: 'b', name: 'Белок', value: 120, when: '2026-01-02' },
  { id: 'a', name: 'Альбумин', value: 45, when: '2026-01-01' },
  { id: 'c', name: 'Витамин D', value: 32, when: '2026-01-03' },
];

const COLUMNS: DesktopDataTableColumn<Row>[] = [
  { id: 'name', header: 'Показатель', render: (row) => row.name, sortValue: (row) => row.name },
  { id: 'value', header: 'Значение', render: (row) => row.value, numeric: true, sortValue: (row) => row.value },
  { id: 'when', header: 'Дата', render: (row) => row.when },
];

function rowKeys(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('tbody tr[data-row-key]')).map(
    (tr) => tr.getAttribute('data-row-key') as string,
  );
}

describe('DesktopDataTable', () => {
  it('5. разметка: .d-table-wrap > table.d-table с aria-label, th scope=col, numeric-ячейки', () => {
    const { container } = render(
      <DesktopDataTable columns={COLUMNS} rows={ROWS} rowKey={(row) => row.id} ariaLabel="Показатели" />,
    );
    const table = screen.getByRole('table', { name: 'Показатели' });
    expect(table.className).toBe('d-table');
    expect(table.parentElement?.className).toBe('d-table-wrap');
    expect(table.getAttribute('aria-busy')).toBeNull();

    const headers = screen.getAllByRole('columnheader');
    expect(headers.length).toBe(3);
    expect(headers.every((th) => th.getAttribute('scope') === 'col')).toBe(true);
    expect(screen.getByRole('columnheader', { name: 'Показатель' }).getAttribute('aria-sort')).toBe('none');
    expect(screen.getByRole('columnheader', { name: 'Значение' }).getAttribute('aria-sort')).toBe('none');
    const dateHeader = screen.getByRole('columnheader', { name: 'Дата' });
    expect(dateHeader.getAttribute('aria-sort')).toBeNull();
    expect(within(dateHeader).queryByRole('button')).toBeNull();
    expect((dateHeader as HTMLElement).style.textAlign).toBe('');

    const valueHeader = screen.getByRole('columnheader', { name: 'Значение' });
    expect((valueHeader as HTMLElement).style.textAlign).toBe('right');

    expect(rowKeys(container)).toEqual(['b', 'a', 'c']);
    const firstRow = container.querySelector('tbody tr[data-row-key="b"]') as HTMLElement;
    expect(firstRow.className).toBe('d-table-row');
    expect(firstRow.tabIndex).toBe(0);
    expect(firstRow.getAttribute('aria-selected')).toBeNull();
    const cells = Array.from(firstRow.querySelectorAll('td'));
    expect(cells[0].className).toBe('');
    expect(cells[1].className).toBe('d-table--num');
    expect(cells[1].textContent).toBe('120');
    expect(cells[2].className).toBe('');
  });

  it('6. сортировка: клик по .d-table-sort переключает asc/desc, aria-sort и порядок строк', () => {
    const { container } = render(
      <DesktopDataTable columns={COLUMNS} rows={ROWS} rowKey={(row) => row.id} ariaLabel="Показатели" />,
    );
    const valueHeader = screen.getByRole('columnheader', { name: 'Значение' });
    const nameHeader = screen.getByRole('columnheader', { name: 'Показатель' });
    const sortButton = within(valueHeader).getByRole('button');
    expect(sortButton.className).toBe('d-table-sort');
    expect(sortButton.getAttribute('type')).toBe('button');
    expect(sortButton.querySelector('.d-table-sort-ind')?.textContent).toBe('↕');

    fireEvent.click(sortButton);
    expect(valueHeader.getAttribute('aria-sort')).toBe('ascending');
    expect(nameHeader.getAttribute('aria-sort')).toBe('none');
    expect(sortButton.querySelector('.d-table-sort-ind')?.textContent).toBe('↑');
    expect(rowKeys(container)).toEqual(['c', 'a', 'b']);

    fireEvent.click(sortButton);
    expect(valueHeader.getAttribute('aria-sort')).toBe('descending');
    expect(sortButton.querySelector('.d-table-sort-ind')?.textContent).toBe('↓');
    expect(rowKeys(container)).toEqual(['b', 'a', 'c']);

    fireEvent.click(sortButton);
    expect(valueHeader.getAttribute('aria-sort')).toBe('ascending');
    expect(rowKeys(container)).toEqual(['c', 'a', 'b']);

    fireEvent.click(within(nameHeader).getByRole('button'));
    expect(nameHeader.getAttribute('aria-sort')).toBe('ascending');
    expect(valueHeader.getAttribute('aria-sort')).toBe('none');
    expect(rowKeys(container)).toEqual(['a', 'b', 'c']);
  });

  it('7. initialSort применяется при монтировании; неизвестная/несортируемая колонка игнорируется', () => {
    const { container, rerender } = render(
      <DesktopDataTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        ariaLabel="Показатели"
        initialSort={{ id: 'value', dir: 'desc' }}
      />,
    );
    expect(rowKeys(container)).toEqual(['b', 'a', 'c']);
    expect(screen.getByRole('columnheader', { name: 'Значение' }).getAttribute('aria-sort')).toBe('descending');

    rerender(
      <DesktopDataTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        ariaLabel="Показатели"
        initialSort={{ id: 'when', dir: 'asc' }}
      />,
    );
    expect(rowKeys(container)).toEqual(['b', 'a', 'c']);
    expect(screen.getByRole('columnheader', { name: 'Дата' }).getAttribute('aria-sort')).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Показатель' }).getAttribute('aria-sort')).toBe('none');
  });

  it('8. клавиатура и мышь: Enter/Space/клик активируют строку, клики по контролам внутри — нет', () => {
    const onRowActivate = vi.fn();
    const columns: DesktopDataTableColumn<Row>[] = [
      ...COLUMNS,
      {
        id: 'action',
        header: 'Действие',
        render: (row) => (
          <button type="button" data-testid={`open-${row.id}`}>
            Открыть {row.id}
          </button>
        ),
      },
    ];
    const { container } = render(
      <DesktopDataTable
        columns={columns}
        rows={ROWS}
        rowKey={(row) => row.id}
        ariaLabel="Показатели"
        onRowActivate={onRowActivate}
      />,
    );
    const row = container.querySelector('tbody tr[data-row-key="b"]') as HTMLElement;
    expect(row.tabIndex).toBe(0);

    fireEvent.keyDown(row, { key: 'Enter' });
    expect(onRowActivate).toHaveBeenCalledTimes(1);
    expect(onRowActivate).toHaveBeenLastCalledWith(ROWS[0]);

    fireEvent.keyDown(row, { key: ' ' });
    expect(onRowActivate).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(row, { key: 'a' });
    expect(onRowActivate).toHaveBeenCalledTimes(2);

    fireEvent.click(row);
    expect(onRowActivate).toHaveBeenCalledTimes(3);

    const inner = screen.getByTestId('open-b');
    fireEvent.click(inner);
    fireEvent.keyDown(inner, { key: 'Enter' });
    fireEvent.keyDown(inner, { key: ' ' });
    expect(onRowActivate).toHaveBeenCalledTimes(3);
  });

  it('9. выбранная строка: is-selected и aria-selected по selectedKey', () => {
    const { container, rerender } = render(
      <DesktopDataTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        ariaLabel="Показатели"
        selectedKey="a"
      />,
    );
    const rowA = container.querySelector('tbody tr[data-row-key="a"]') as HTMLElement;
    const rowB = container.querySelector('tbody tr[data-row-key="b"]') as HTMLElement;
    expect(rowA.className).toBe('d-table-row is-selected');
    expect(rowA.getAttribute('aria-selected')).toBe('true');
    expect(rowB.className).toBe('d-table-row');
    expect(rowB.getAttribute('aria-selected')).toBe('false');

    rerender(
      <DesktopDataTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        ariaLabel="Показатели"
        selectedKey={null}
      />,
    );
    expect(container.querySelectorAll('tbody tr.is-selected').length).toBe(0);
    expect(rowB.getAttribute('aria-selected')).toBe('false');
  });

  it('10. пустое состояние: слот empty || «Нет данных» / «No data», colSpan на все колонки', () => {
    const { container, rerender } = render(
      <DesktopDataTable
        columns={COLUMNS}
        rows={[]}
        rowKey={(row) => row.id}
        ariaLabel="Показатели"
        empty={<span data-testid="empty-slot">Пока нет замеров</span>}
      />,
    );
    expect(rowKeys(container)).toEqual([]);
    const emptyCell = container.querySelector('td.d-table-empty') as HTMLTableCellElement;
    expect(emptyCell.colSpan).toBe(3);
    expect(emptyCell.textContent).toBe('Пока нет замеров');
    expect(screen.getByTestId('empty-slot')).toBeInTheDocument();

    rerender(<DesktopDataTable columns={COLUMNS} rows={[]} rowKey={(row) => row.id} ariaLabel="Показатели" />);
    expect(container.querySelector('td.d-table-empty')?.textContent).toBe('Нет данных');

    act(() => {
      setLocale('en');
    });
    rerender(<DesktopDataTable columns={COLUMNS} rows={[]} rowKey={(row) => row.id} ariaLabel="Indicators" />);
    expect(container.querySelector('td.d-table-empty')?.textContent).toBe('No data');
  });

  it('11. загрузка: строка-скелетон role=status, aria-busy, строк данных нет; после loading=false — данные', () => {
    const { container, rerender } = render(
      <DesktopDataTable columns={COLUMNS} rows={ROWS} rowKey={(row) => row.id} ariaLabel="Показатели" loading />,
    );
    const table = screen.getByRole('table', { name: 'Показатели' });
    expect(table.getAttribute('aria-busy')).toBe('true');
    expect(rowKeys(container)).toEqual([]);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
    const skeletonCell = status.closest('td.d-table-skeleton') as HTMLTableCellElement | null;
    expect(skeletonCell?.colSpan).toBe(3);
    expect(status.querySelectorAll('.d-skeleton-line').length).toBe(3);

    rerender(
      <DesktopDataTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        ariaLabel="Показатели"
        loading={false}
      />,
    );
    expect(screen.queryByRole('status')).toBeNull();
    expect(table.getAttribute('aria-busy')).toBeNull();
    expect(rowKeys(container)).toEqual(['b', 'a', 'c']);
  });
});

function InspectorHarness({
  initialOpen = false,
  variant = 'inline',
  width,
  withFooter = true,
}: {
  initialOpen?: boolean;
  variant?: 'inline' | 'overlay';
  width?: number;
  withFooter?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Открыть инспектор
      </button>
      <DesktopInspector
        open={open}
        onClose={() => setOpen(false)}
        title="Маркер: Ферритин"
        variant={variant}
        width={width}
        footer={
          withFooter ? (
            <button type="button" onClick={() => setOpen(false)}>
              Сохранить
            </button>
          ) : undefined
        }
      >
        <p>Детали маркера</p>
        <button type="button">Первая кнопка</button>
      </DesktopInspector>
    </div>
  );
}

describe('DesktopInspector', () => {
  it('12. закрытый возвращает null и не слушает Esc', () => {
    const onClose = vi.fn();
    const { container } = render(
      <DesktopInspector open={false} onClose={onClose} title="Детали">
        <span>Скрыто</span>
      </DesktopInspector>,
    );
    expect(container.querySelector('.d-inspector')).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('13. inline: role=region, data-variant, --d-inspector-w, head/title/close/body/foot', () => {
    const { container } = render(<InspectorHarness initialOpen width={520} />);
    const aside = screen.getByRole('region', { name: 'Маркер: Ферритин' });
    expect(aside.tagName).toBe('ASIDE');
    expect(aside.className).toBe('d-inspector');
    expect(aside.getAttribute('data-variant')).toBe('inline');
    expect(aside.getAttribute('aria-modal')).toBeNull();
    expect(aside.getAttribute('aria-label')).toBe('Маркер: Ферритин');
    expect(aside.style.getPropertyValue('--d-inspector-w')).toBe('520px');

    const heading = screen.getByRole('heading', { level: 2, name: 'Маркер: Ферритин' });
    expect(heading.className).toBe('d-inspector-title');
    expect(heading.closest('.d-inspector-head')).toBe(aside.querySelector('.d-inspector-head'));

    const close = within(aside).getByRole('button', { name: 'Закрыть' });
    expect(close.className).toBe('d-inspector-close');
    expect(close.getAttribute('type')).toBe('button');

    const body = aside.querySelector('.d-inspector-body') as HTMLElement;
    expect(body.textContent).toContain('Детали маркера');
    expect(within(body).getByRole('button', { name: 'Первая кнопка' })).toBeInTheDocument();
    expect(aside.querySelector('.d-inspector-foot button')?.textContent).toBe('Сохранить');
    expect(container.querySelectorAll('.d-inspector').length).toBe(1);

    cleanup();
    render(<InspectorHarness initialOpen withFooter={false} />);
    const defaultWidth = screen.getByRole('region', { name: 'Маркер: Ферритин' });
    expect(defaultWidth.style.getPropertyValue('--d-inspector-w')).toBe('400px');
    expect(defaultWidth.querySelector('.d-inspector-foot')).toBeNull();
  });

  it('14. Esc и кнопка закрытия закрывают инспектор, фокус возвращается на триггер', () => {
    render(<InspectorHarness />);
    const trigger = screen.getByRole('button', { name: 'Открыть инспектор' });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    const close = screen.getByRole('button', { name: 'Закрыть' });
    expect(screen.getByRole('region', { name: 'Маркер: Ферритин' })).toBeInTheDocument();
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Закрыть' }));
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('15. EN-локаль: кнопка закрытия называется Close; unmount снимает слушатель Esc', () => {
    setLocale('en');
    render(<InspectorHarness initialOpen />);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Закрыть' })).toBeNull();

    cleanup();
    const onClose = vi.fn();
    const { unmount } = render(
      <DesktopInspector open onClose={onClose} title="Inspector">
        <span>Body</span>
      </DesktopInspector>,
    );
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('16. overlay: role=dialog, aria-modal=true и фокус-трап Tab/Shift+Tab внутри aside', () => {
    render(<InspectorHarness initialOpen variant="overlay" />);
    const dialog = screen.getByRole('dialog', { name: 'Маркер: Ферритин' });
    expect(dialog.tagName).toBe('ASIDE');
    expect(dialog.className).toBe('d-inspector');
    expect(dialog.getAttribute('data-variant')).toBe('overlay');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.queryByRole('region')).toBeNull();

    const close = screen.getByRole('button', { name: 'Закрыть' });
    const first = screen.getByRole('button', { name: 'Первая кнопка' });
    const save = screen.getByRole('button', { name: 'Сохранить' });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(save);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(save);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(first);

    const outside = document.createElement('button');
    outside.type = 'button';
    outside.textContent = 'outside';
    document.body.appendChild(outside);
    try {
      outside.focus();
      expect(document.activeElement).toBe(outside);
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(close);
      outside.focus();
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(save);
    } finally {
      outside.remove();
    }

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('17. inline не ставит фокус-трап: Tab не перехватывается', () => {
    render(<InspectorHarness initialOpen />);
    const close = screen.getByRole('button', { name: 'Закрыть' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
  });
});

describe('DesktopBanner', () => {
  it('18. тона: role=status для info/ok/warning, alert для danger, data-tone, title/children/action/icon', () => {
    const { container, rerender } = render(<DesktopBanner title="Заголовок">Текст</DesktopBanner>);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toBe('d-banner');
    expect(root.getAttribute('data-tone')).toBe('info');
    expect(root.getAttribute('role')).toBe('status');
    expect(root.querySelector('.d-banner-title')?.textContent).toBe('Заголовок');
    expect(root.querySelector('.d-banner-body')?.textContent).toBe('ЗаголовокТекст');
    expect(root.querySelector('.d-banner-action')).toBeNull();
    expect(root.querySelector('.d-banner-icon')).toBeNull();

    rerender(
      <DesktopBanner tone="ok" action={<button type="button">Ок</button>}>
        Сохранено
      </DesktopBanner>,
    );
    expect(root.getAttribute('data-tone')).toBe('ok');
    expect(root.getAttribute('role')).toBe('status');
    expect(root.querySelector('.d-banner-title')).toBeNull();
    expect(root.querySelector('.d-banner-body')?.textContent).toBe('Сохранено');
    expect(root.querySelector('.d-banner-action button')?.textContent).toBe('Ок');

    rerender(
      <DesktopBanner tone="warning" icon="alert">
        Осторожно
      </DesktopBanner>,
    );
    expect(root.getAttribute('data-tone')).toBe('warning');
    expect(root.getAttribute('role')).toBe('status');
    expect(root.querySelector('.d-banner-icon svg')).not.toBeNull();
    expect(root.querySelector('.d-banner-icon')?.getAttribute('aria-hidden')).toBe('true');

    rerender(
      <DesktopBanner tone="danger" title="Ошибка">
        Не удалось сохранить
      </DesktopBanner>,
    );
    expect(root.getAttribute('data-tone')).toBe('danger');
    expect(root.getAttribute('role')).toBe('alert');
    expect(root.querySelector('.d-banner-title')?.textContent).toBe('Ошибка');
  });
});

describe('DesktopErrorState', () => {
  it('19. role=alert, заголовок, локализованный текст по умолчанию, retry только с onRetry', () => {
    const { container, rerender } = render(<DesktopErrorState title="Не удалось загрузить анализы" />);
    const root = screen.getByRole('alert');
    expect(root.className).toBe('d-error-state');
    expect(container.querySelector('.d-error-title')?.textContent).toBe('Не удалось загрузить анализы');
    expect(container.querySelector('.d-error-text')?.textContent).toBe(
      'Не удалось загрузить данные. Попробуйте ещё раз.',
    );
    expect(container.querySelector('.d-error-icon svg')).not.toBeNull();
    expect(container.querySelector('.d-error-retry')).toBeNull();

    const onRetry = vi.fn();
    rerender(
      <DesktopErrorState
        title="Ошибка сети"
        text="Проверьте подключение."
        onRetry={onRetry}
        retryLabel="Попробовать снова"
        className="extra"
      />,
    );
    expect(root.className).toBe('d-error-state extra');
    expect(root.querySelector('.d-error-title')?.textContent).toBe('Ошибка сети');
    expect(root.querySelector('.d-error-text')?.textContent).toBe('Проверьте подключение.');
    const retry = screen.getByRole('button', { name: 'Попробовать снова' });
    expect(retry.className).toBe('d-btn d-error-retry');
    expect(retry.getAttribute('type')).toBe('button');
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('20. EN-локаль: текст и подпись кнопки по умолчанию переводятся', () => {
    setLocale('en');
    const onRetry = vi.fn();
    render(<DesktopErrorState title="Load failed" onRetry={onRetry} />);
    expect(screen.getByRole('alert').querySelector('.d-error-text')?.textContent).toBe(
      'Could not load data. Please try again.',
    );
    const retry = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('DesktopSparkline', () => {
  it('21. svg: role=img, aria-label, viewBox/preserveAspectRatio, baseline и path с pathLength=1', () => {
    const { container } = render(
      <DesktopSparkline
        values={[10, 20, 15, 30]}
        ariaLabel="Динамика веса"
        width={240}
        height={48}
        tone="accent"
        className="extra"
      />,
    );
    const svg = screen.getByRole('img', { name: 'Динамика веса' });
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('class')).toBe('d-sparkline extra');
    expect(svg.getAttribute('viewBox')).toBe('0 0 120 32');
    expect(svg.getAttribute('preserveAspectRatio')).toBe('none');
    expect(svg.getAttribute('width')).toBe('240');
    expect(svg.getAttribute('height')).toBe('48');
    expect(svg.getAttribute('data-tone')).toBe('accent');

    const baseline = svg.querySelector('line.d-sparkline-baseline') as SVGLineElement;
    expect(baseline).not.toBeNull();
    expect(baseline.getAttribute('x1')).toBe('0');
    expect(baseline.getAttribute('x2')).toBe('120');

    const path = svg.querySelector('path.d-sparkline-path') as SVGPathElement;
    expect(path).not.toBeNull();
    expect(path.getAttribute('pathLength')).toBe('1');
    expect(path.getAttribute('fill')).toBe('none');
    const d = path.getAttribute('d') as string;
    expect(d).not.toContain('NaN');
    expect(d.startsWith('M')).toBe(true);
    const numbers = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    expect(numbers.length).toBe(8);
    expect(numbers[0]).toBe(2);
    expect(numbers[6]).toBe(118);
    // Большее значение — выше (меньше y): 30 (последнее) выше 10 (первого).
    expect(numbers[7]).toBeLessThan(numbers[1]);
    expect(container.querySelectorAll('svg.d-sparkline').length).toBe(1);
  });

  it('22. нули и < 2 значений: горизонтальная линия без NaN; нечисловые значения отбрасываются', () => {
    const { container, rerender } = render(<DesktopSparkline values={[0, 0, 0, 0]} ariaLabel="Тренировки" />);
    const readD = () => container.querySelector('path.d-sparkline-path')?.getAttribute('d') ?? '';
    const yCoords = (d: string) => {
      const numbers = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      return numbers.filter((_, index) => index % 2 === 1);
    };

    const zeros = readD();
    expect(zeros).not.toContain('NaN');
    const zeroYs = yCoords(zeros);
    expect(zeroYs.length).toBe(4);
    expect(new Set(zeroYs).size).toBe(1);
    expect(container.querySelector('svg.d-sparkline')?.getAttribute('width')).toBe('120');
    expect(container.querySelector('svg.d-sparkline')?.getAttribute('height')).toBe('32');

    rerender(<DesktopSparkline values={[42]} ariaLabel="Одна точка" />);
    const single = readD();
    expect(single).not.toContain('NaN');
    const singleYs = yCoords(single);
    expect(singleYs.length).toBe(2);
    expect(new Set(singleYs).size).toBe(1);

    rerender(<DesktopSparkline values={[]} ariaLabel="Пусто" />);
    expect(yCoords(readD()).length).toBe(2);
    expect(readD()).not.toContain('NaN');

    rerender(<DesktopSparkline values={[1, Number.NaN, Number.POSITIVE_INFINITY, 3]} ariaLabel="С пропусками" />);
    const filtered = readD();
    expect(filtered).not.toContain('NaN');
    expect(filtered).not.toContain('Infinity');
    expect(yCoords(filtered).length).toBe(2);
    expect(yCoords(filtered)[1]).toBeLessThan(yCoords(filtered)[0]);
  });
});

function CountProbe({ target, opts }: { target: number; opts?: { durationMs?: number; disabled?: boolean } }) {
  const value = useCountUp(target, opts);
  return <span data-testid="count">{String(value)}</span>;
}

describe('useCountUp', () => {
  it('23. чистый помощник countUpValue: концы, clamp и easeOutCubic', () => {
    expect(countUpValue(0, 100, 0)).toBe(0);
    expect(countUpValue(0, 100, 1)).toBe(100);
    expect(countUpValue(10, 20, 0)).toBe(10);
    expect(countUpValue(10, 20, 1)).toBe(20);
    expect(countUpValue(0, 100, -0.5)).toBe(0);
    expect(countUpValue(0, 100, 2)).toBe(100);
    expect(countUpValue(0, 100, Number.NaN)).toBe(0);
    expect(countUpValue(0, 100, 0.5)).toBeCloseTo(87.5, 6);
    expect(countUpValue(100, 0, 0.5)).toBeCloseTo(12.5, 6);
    expect(countUpValue(0, 100, 0.25)).toBeLessThan(countUpValue(0, 100, 0.75));
    expect(countUpValue(0, 100, 0.75)).toBeLessThan(countUpValue(0, 100, 1));
  });

  it('24. disabled → сразу целевое значение без rAF', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    render(<CountProbe target={128} opts={{ disabled: true }} />);
    expect(screen.getByTestId('count').textContent).toBe('128');
    expect(raf).not.toHaveBeenCalled();
  });

  it('25. reduced-motion (data-motion=reduced) → сразу целевое значение без rAF', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    document.documentElement.setAttribute('data-motion', 'reduced');
    render(<CountProbe target={96} />);
    expect(screen.getByTestId('count').textContent).toBe('96');
    expect(raf).not.toHaveBeenCalled();
  });

  it('26. prefers-reduced-motion matchMedia → сразу целевое значение без rAF', () => {
    const restore = mockReducedMotionMedia(true);
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    try {
      render(<CountProbe target={77} />);
      expect(screen.getByTestId('count').textContent).toBe('77');
      expect(raf).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it('27. нечисловой target возвращается как есть', () => {
    render(<CountProbe target={Number.NaN} />);
    expect(screen.getByTestId('count').textContent).toBe('NaN');
    cleanup();
    render(<CountProbe target={Number.POSITIVE_INFINITY} />);
    expect(screen.getByTestId('count').textContent).toBe('Infinity');
  });

  it('28. анимация по rAF 0→target (easeOutCubic), смена target идёт от текущего значения', () => {
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    const raf = vi.fn((cb: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    });
    const caf = vi.fn((id: number) => {
      callbacks.delete(id);
    });
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);

    const flushFrame = (ts: number) => {
      const entries = Array.from(callbacks.values());
      callbacks.clear();
      act(() => {
        for (const cb of entries) cb(ts);
      });
    };

    const { rerender } = render(<CountProbe target={100} />);
    expect(screen.getByTestId('count').textContent).toBe('0');
    expect(callbacks.size).toBe(1);

    flushFrame(1000);
    expect(screen.getByTestId('count').textContent).toBe('0');
    expect(callbacks.size).toBe(1);

    flushFrame(1300);
    expect(screen.getByTestId('count').textContent).toBe('87.5');
    expect(callbacks.size).toBe(1);

    rerender(<CountProbe target={50} />);
    expect(screen.getByTestId('count').textContent).toBe('87.5');

    flushFrame(2000);
    expect(screen.getByTestId('count').textContent).toBe('87.5');

    flushFrame(2300);
    expect(Number(screen.getByTestId('count').textContent)).toBeCloseTo(54.6875, 4);

    flushFrame(2600);
    expect(screen.getByTestId('count').textContent).toBe('50');
    expect(callbacks.size).toBe(0);
  });

  it('29. unmount отменяет запланированный rAF', () => {
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    const raf = vi.fn((cb: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    });
    const caf = vi.fn((id: number) => {
      callbacks.delete(id);
    });
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);

    const { unmount } = render(<CountProbe target={64} />);
    expect(raf).toHaveBeenCalledTimes(1);
    expect(callbacks.size).toBe(1);
    unmount();
    expect(caf).toHaveBeenCalledTimes(1);
    expect(callbacks.size).toBe(0);
  });
});
