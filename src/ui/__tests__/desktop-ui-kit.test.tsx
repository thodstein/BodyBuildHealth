/**
 * desktop-ui-kit.test.tsx — общие desktop-компоненты «Precision Glass Workspace»:
 * PageHeader, SegmentedTabs/UnderlineTabs (ARIA/клавиатура/панель), KpiCard,
 * Drawer (фокус-трап/Esc/подложка/возврат фокуса/блокировка скролла),
 * Skeleton и EmptyState.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopEmptyState } from '../desktop/DesktopEmptyState';
import { DesktopDrawer } from '../desktop/DesktopDrawer';
import { DesktopKpiCard } from '../desktop/DesktopKpiCard';
import { DesktopPageHeader } from '../desktop/DesktopPageHeader';
import { DesktopSegmentedTabs, type DesktopTabItem } from '../desktop/DesktopSegmentedTabs';
import { DesktopSkeleton } from '../desktop/DesktopSkeleton';
import { DesktopUnderlineTabs } from '../desktop/DesktopUnderlineTabs';

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  document.body.style.overflow = '';
});

const TABS: DesktopTabItem[] = [
  { id: 'day', label: 'День' },
  { id: 'week', label: 'Неделя', badge: 3 },
  { id: 'month', label: 'Месяц', disabled: true },
  { id: 'year', label: 'Год', badge: 'new' },
];

function SegmentedHarness() {
  const [active, setActive] = useState('day');
  return (
    <DesktopSegmentedTabs
      tabs={TABS}
      activeId={active}
      onChange={setActive}
      ariaLabel="Период"
      idPrefix="period"
      className="extra-tabs"
    >
      <div>Контент: {active}</div>
    </DesktopSegmentedTabs>
  );
}

function UnderlineHarness() {
  const [active, setActive] = useState('day');
  return (
    <DesktopUnderlineTabs tabs={TABS} activeId={active} onChange={setActive} ariaLabel="Разделы" idPrefix="sec">
      <div>Панель: {active}</div>
    </DesktopUnderlineTabs>
  );
}

function DrawerHarness({ initialOpen = false, width, id }: { initialOpen?: boolean; width?: number; id?: string }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Открыть панель
      </button>
      <DesktopDrawer
        open={open}
        onClose={() => setOpen(false)}
        title="Детали анализа"
        subtitle="Гемоглобин"
        width={width}
        id={id}
        footer={
          <button type="button" onClick={() => setOpen(false)}>
            Сохранить
          </button>
        }
      >
        <button type="button">Первая кнопка</button>
        <button type="button">Вторая кнопка</button>
      </DesktopDrawer>
    </div>
  );
}

describe('DesktopPageHeader', () => {
  it('1. рендерит eyebrow, h1, подзаголовок, meta, actions и className', () => {
    const { container } = render(
      <DesktopPageHeader
        eyebrow="АНАЛИТИКА"
        title="Анализы"
        subtitle="Биомаркеры и динамика"
        meta={<span className="chip">12 показателей</span>}
        actions={<button type="button">Добавить</button>}
        className="extra"
      />,
    );
    const header = container.querySelector('header') as HTMLElement;
    expect(header.className).toBe('d-page-header extra');
    const text = header.querySelector('.d-page-header-text') as HTMLElement;
    expect(text).not.toBeNull();
    expect(text.querySelector('.d-page-eyebrow')?.textContent).toBe('АНАЛИТИКА');
    const h1 = screen.getByRole('heading', { level: 1, name: 'Анализы' });
    expect(h1.tagName).toBe('H1');
    expect(h1.classList.contains('d-page-title')).toBe(true);
    expect(h1.parentElement).toBe(text);
    expect(text.querySelector('.d-page-sub')?.textContent).toBe('Биомаркеры и динамика');
    expect(text.querySelector('.d-page-meta .chip')?.textContent).toBe('12 показателей');
    expect(header.querySelector('.d-page-actions button')?.textContent).toBe('Добавить');
  });

  it('2. без необязательных полей: только h1, без пустых обёрток, один h1', () => {
    const { container } = render(<DesktopPageHeader title="Профиль" />);
    const header = container.querySelector('.d-page-header') as HTMLElement;
    expect(header.className).toBe('d-page-header');
    expect(container.querySelector('.d-page-eyebrow')).toBeNull();
    expect(container.querySelector('.d-page-sub')).toBeNull();
    expect(container.querySelector('.d-page-meta')).toBeNull();
    expect(container.querySelector('.d-page-actions')).toBeNull();
    expect(container.querySelectorAll('h1').length).toBe(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Профиль' })).toBeInTheDocument();
  });
});

describe('DesktopSegmentedTabs', () => {
  it('3. рендерит tablist, вкладки с id/aria-controls/aria-selected/badge/disabled и панель', () => {
    const onChange = vi.fn();
    const { container } = render(
      <DesktopSegmentedTabs
        tabs={TABS}
        activeId="week"
        onChange={onChange}
        ariaLabel="Период"
        idPrefix="period"
        className="extra"
      >
        <div className="content">Тело панели</div>
      </DesktopSegmentedTabs>,
    );
    const list = screen.getByRole('tablist', { name: 'Период' });
    expect(list.className).toBe('d-seg extra');
    expect(screen.getAllByRole('tab').length).toBe(4);

    const day = screen.getByRole('tab', { name: 'День' });
    expect(day.id).toBe('period-tab-day');
    expect(day.getAttribute('aria-controls')).toBe('period-panel-day');
    expect(day.getAttribute('aria-selected')).toBe('false');
    expect(day.tabIndex).toBe(-1);
    expect(day.className).toBe('d-seg-tab');
    expect(day.getAttribute('type')).toBe('button');
    expect(day.querySelector('.d-tab-badge')).toBeNull();

    const week = screen.getByRole('tab', { name: 'Неделя' });
    expect(week.id).toBe('period-tab-week');
    expect(week.getAttribute('aria-selected')).toBe('true');
    expect(week.tabIndex).toBe(0);
    expect(week.className).toBe('d-seg-tab is-active');
    expect(week.querySelector('.d-tab-badge')?.textContent).toBe('3');

    const month = screen.getByRole('tab', { name: 'Месяц' });
    expect(month).toBeDisabled();
    expect(month.getAttribute('aria-selected')).toBe('false');
    expect(month.tabIndex).toBe(-1);

    const year = screen.getByRole('tab', { name: 'Год' });
    expect(year.querySelector('.d-tab-badge')?.textContent).toBe('new');

    const panel = screen.getByRole('tabpanel');
    expect(panel.id).toBe('period-panel-week');
    expect(panel.getAttribute('aria-labelledby')).toBe('period-tab-week');
    expect(panel.className).toBe('d-tabs-panel');
    expect(panel.textContent).toBe('Тело панели');

    fireEvent.click(day);
    expect(onChange).toHaveBeenCalledWith('day');
    fireEvent.click(month);
    expect(onChange).toHaveBeenCalledTimes(1);

    expect(container.querySelector('.d-seg-tab.is-active')?.id).toBe('period-tab-week');
  });

  it('4. префикс id по умолчанию — d-tabs, пустой бейдж/ноль не рендерятся', () => {
    render(
      <DesktopSegmentedTabs
        tabs={[
          { id: 'a', label: 'A', badge: 0 },
          { id: 'b', label: 'B', badge: '  ' },
        ]}
        activeId="a"
        onChange={() => {}}
        ariaLabel="Без префикса"
      />,
    );
    expect(screen.getByRole('tab', { name: 'A' }).id).toBe('d-tabs-tab-a');
    expect(screen.getByRole('tab', { name: 'A' }).getAttribute('aria-controls')).toBe('d-tabs-panel-a');
    expect(screen.getByRole('tabpanel').id).toBe('d-tabs-panel-a');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('d-tabs-tab-a');
    expect(document.querySelectorAll('.d-tab-badge').length).toBe(0);
  });

  it('5. клавиатура: ArrowRight/ArrowLeft с переносом и пропуском disabled, Home/End, фокус и выбор', () => {
    render(<SegmentedHarness />);
    const day = screen.getByRole('tab', { name: 'День' });
    const week = screen.getByRole('tab', { name: 'Неделя' });
    const year = screen.getByRole('tab', { name: 'Год' });

    day.focus();
    expect(document.activeElement).toBe(day);

    fireEvent.keyDown(day, { key: 'ArrowDown' });
    expect(day.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(day);

    fireEvent.keyDown(day, { key: 'ArrowRight' });
    expect(week.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(week);

    fireEvent.keyDown(week, { key: 'ArrowRight' });
    expect(year.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(year);

    fireEvent.keyDown(year, { key: 'ArrowRight' });
    expect(day.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(day);

    fireEvent.keyDown(day, { key: 'ArrowLeft' });
    expect(year.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(year);

    fireEvent.keyDown(year, { key: 'Home' });
    expect(day.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(day);

    fireEvent.keyDown(day, { key: 'End' });
    expect(year.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(year);

    expect(screen.getByRole('tabpanel').textContent).toBe('Контент: year');
    expect(screen.getByRole('tab', { name: 'Месяц' }).tabIndex).toBe(-1);
  });

  it('6. все вкладки disabled — клавиши не меняют выбор и не падают', () => {
    const onChange = vi.fn();
    render(
      <DesktopSegmentedTabs
        tabs={[
          { id: 'a', label: 'A', disabled: true },
          { id: 'b', label: 'B', disabled: true },
        ]}
        activeId="a"
        onChange={onChange}
        ariaLabel="Все выключены"
      />,
    );
    const a = screen.getByRole('tab', { name: 'A' });
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    fireEvent.keyDown(a, { key: 'End' });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('DesktopUnderlineTabs', () => {
  it('7. рендерит d-utabs/d-utab, активный класс, badge, disabled, панель и click', () => {
    const onChange = vi.fn();
    const { container } = render(
      <DesktopUnderlineTabs tabs={TABS} activeId="day" onChange={onChange} ariaLabel="Разделы" idPrefix="u">
        <span>Подвкладка</span>
      </DesktopUnderlineTabs>,
    );
    const list = screen.getByRole('tablist', { name: 'Разделы' });
    expect(list.className).toBe('d-utabs');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.length).toBe(4);
    const day = screen.getByRole('tab', { name: 'День' });
    expect(day.className).toBe('d-utab is-active');
    expect(day.id).toBe('u-tab-day');
    expect(day.getAttribute('aria-selected')).toBe('true');
    expect(day.tabIndex).toBe(0);
    const week = screen.getByRole('tab', { name: 'Неделя' });
    expect(week.className).toBe('d-utab');
    expect(week.getAttribute('aria-selected')).toBe('false');
    expect(week.tabIndex).toBe(-1);
    expect(week.querySelector('.d-tab-badge')?.textContent).toBe('3');
    expect(screen.getByRole('tab', { name: 'Месяц' })).toBeDisabled();
    const panel = screen.getByRole('tabpanel');
    expect(panel.id).toBe('u-panel-day');
    expect(panel.getAttribute('aria-labelledby')).toBe('u-tab-day');
    expect(panel.className).toBe('d-tabs-panel');
    expect(panel.textContent).toBe('Подвкладка');

    fireEvent.click(week);
    expect(onChange).toHaveBeenCalledWith('week');
    fireEvent.click(screen.getByRole('tab', { name: 'Месяц' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('.d-seg').length).toBe(0);
  });

  it('8. клавиатура Underline: ArrowRight/ArrowLeft/Home/End и пропуск disabled', () => {
    render(<UnderlineHarness />);
    const day = screen.getByRole('tab', { name: 'День' });
    const week = screen.getByRole('tab', { name: 'Неделя' });
    const year = screen.getByRole('tab', { name: 'Год' });

    day.focus();
    fireEvent.keyDown(day, { key: 'ArrowRight' });
    expect(week.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(week);

    fireEvent.keyDown(week, { key: 'ArrowRight' });
    expect(year.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(year);

    fireEvent.keyDown(year, { key: 'Home' });
    expect(day.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(day);

    fireEvent.keyDown(day, { key: 'End' });
    expect(year.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(year);

    fireEvent.keyDown(year, { key: 'ArrowLeft' });
    expect(week.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(week);

    fireEvent.keyDown(week, { key: 'ArrowLeft' });
    expect(day.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(day);

    expect(screen.getByRole('tabpanel').textContent).toBe('Панель: day');
  });

  it('9. префикс id по умолчанию — d-tabs', () => {
    render(<DesktopUnderlineTabs tabs={[{ id: 'x', label: 'X' }]} activeId="x" onChange={() => {}} ariaLabel="X" />);
    expect(screen.getByRole('tab').id).toBe('d-tabs-tab-x');
    expect(screen.getByRole('tabpanel').id).toBe('d-tabs-panel-x');
  });
});

describe('DesktopKpiCard', () => {
  it('10. рендерит label, value+unit, delta с тоном, sub, icon, accent, id и className', () => {
    const { container } = render(
      <DesktopKpiCard
        id="protein"
        label="Белок"
        value={120}
        unit="г"
        sub="Цель 160 г"
        delta={{ value: '+12%', tone: 'up' }}
        icon={<span data-testid="kpi-ico">i</span>}
        accent
        className="kpi-extra"
      />,
    );
    const card = container.querySelector('article') as HTMLElement;
    expect(card.className).toBe('d-kpi2 is-accent kpi-extra');
    expect(card.getAttribute('data-kpi')).toBe('protein');
    expect(container.querySelector('.d-kpi2-icon')?.textContent).toBe('i');
    expect(container.querySelector('.d-kpi2-label')?.textContent).toBe('Белок');
    expect(container.querySelector('.d-kpi2-value')?.textContent).toBe('120г');
    expect(container.querySelector('.d-kpi2-unit')?.textContent).toBe('г');
    const delta = container.querySelector('.d-kpi2-delta') as HTMLElement;
    expect(delta.textContent).toBe('+12%');
    expect(delta.getAttribute('data-tone')).toBe('up');
    expect(container.querySelector('.d-kpi2-sub')?.textContent).toBe('Цель 160 г');
  });

  it('11. минимальная карточка без необязательных узлов и с tone=down', () => {
    const { container, rerender } = render(<DesktopKpiCard label="Вес" value="82,4" unit="кг" />);
    const card = container.querySelector('.d-kpi2') as HTMLElement;
    expect(card.className).toBe('d-kpi2');
    expect(card.getAttribute('data-kpi')).toBeNull();
    expect(container.querySelector('.d-kpi2-icon')).toBeNull();
    expect(container.querySelector('.d-kpi2-delta')).toBeNull();
    expect(container.querySelector('.d-kpi2-sub')).toBeNull();
    expect(container.querySelector('.d-kpi2-unit')?.textContent).toBe('кг');

    rerender(<DesktopKpiCard label="Вес" value="82,4" delta={{ value: '−0,4', tone: 'down' }} />);
    expect(container.querySelector('.d-kpi2-delta')?.getAttribute('data-tone')).toBe('down');
    expect(container.querySelector('.d-kpi2-unit')).toBeNull();

    rerender(<DesktopKpiCard label="Вес" value="82,4" delta={{ value: '0', tone: 'flat' }} />);
    expect(container.querySelector('.d-kpi2-delta')?.getAttribute('data-tone')).toBe('flat');
  });
});

describe('DesktopDrawer', () => {
  it('12. закрытый drawer возвращает null и не блокирует скролл', () => {
    const { container } = render(<DrawerHarness />);
    expect(container.querySelector('.d-drawer-overlay')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('13. открытый drawer: role=dialog, aria-modal, aria-labelledby, head/body/foot, width, id, скролл-лок', () => {
    render(<DrawerHarness initialOpen width={480} id="lab-detail" />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.classList.contains('d-drawer')).toBe(true);
    expect(dialog.id).toBe('lab-detail');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('lab-detail-title');
    expect(dialog.style.width).toBe('480px');
    expect(dialog.parentElement?.classList.contains('d-drawer-overlay')).toBe(true);

    const heading = screen.getByRole('heading', { level: 2, name: 'Детали анализа' });
    expect(heading.id).toBe('lab-detail-title');
    expect(heading.closest('.d-drawer-head')).not.toBeNull();
    expect(screen.getByText('Гемоглобин').classList.contains('d-drawer-sub')).toBe(true);
    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    expect(closeBtn.classList.contains('d-drawer-close')).toBe(true);
    expect(closeBtn.getAttribute('type')).toBe('button');

    const body = dialog.querySelector('.d-drawer-body') as HTMLElement;
    expect(body.textContent).toContain('Первая кнопка');
    expect(body.textContent).toContain('Вторая кнопка');
    expect(dialog.querySelector('.d-drawer-foot')?.textContent).toBe('Сохранить');
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('14. без id/width: базовый id заголовка d-drawer-title, inline-ширина не задана', () => {
    render(<DrawerHarness initialOpen />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.id).toBe('');
    expect(dialog.style.width).toBe('');
    expect(dialog.getAttribute('aria-labelledby')).toBe('d-drawer-title');
    expect(screen.getByRole('heading', { level: 2 }).id).toBe('d-drawer-title');
  });

  it('15. закрывает по кнопке, Esc и mousedown по подложке; клик внутри — нет', () => {
    render(<DrawerHarness initialOpen />);
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    cleanup();
    render(<DrawerHarness initialOpen />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    cleanup();
    const { container } = render(<DrawerHarness initialOpen />);
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.mouseDown(container.querySelector('.d-drawer-overlay') as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('16. EN-локаль: кнопка закрытия называется Close', () => {
    setLocale('en');
    render(<DrawerHarness initialOpen />);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Закрыть' })).toBeNull();
  });

  it('17. фокус-трап: начальный фокус на закрытии, Tab/Shift+Tab циклятся по focusable, фокус снаружи возвращается', () => {
    render(<DrawerHarness initialOpen />);
    const close = screen.getByRole('button', { name: 'Закрыть' });
    const first = screen.getByRole('button', { name: 'Первая кнопка' });
    const second = screen.getByRole('button', { name: 'Вторая кнопка' });
    const save = screen.getByRole('button', { name: 'Сохранить' });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(save);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(save);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(second);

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
  });

  it('18. возврат фокуса на триггер и восстановление overflow body после закрытия', () => {
    document.body.style.overflow = 'clip';
    render(<DrawerHarness />);
    const trigger = screen.getByRole('button', { name: 'Открыть панель' });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Закрыть' }));
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe('clip');
  });

  it('19. unmount снимает слушатель Esc и возвращает overflow', () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <DesktopDrawer open onClose={onClose} title="Панель">
        <span>Контент</span>
      </DesktopDrawer>,
    );
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('DesktopSkeleton', () => {
  it('20. list по умолчанию: role=status, aria-busy, aria-label «Загрузка…», 3 строки', () => {
    const { container } = render(<DesktopSkeleton />);
    const root = screen.getByRole('status');
    expect(root.className).toBe('d-skeleton d-skeleton-list');
    expect(root.getAttribute('aria-busy')).toBe('true');
    expect(root.getAttribute('aria-label')).toBe('Загрузка…');
    expect(container.querySelectorAll('.d-skeleton-line').length).toBe(3);
    expect(container.querySelectorAll('.d-skeleton-card').length).toBe(0);
  });

  it('21. cards: rows=4, свой label, className и только карточки', () => {
    const { container } = render(
      <DesktopSkeleton variant="cards" rows={4} label="Грузим карточки" className="extra" />,
    );
    const root = screen.getByRole('status', { name: 'Грузим карточки' });
    expect(root.className).toBe('d-skeleton d-skeleton-cards extra');
    expect(root.getAttribute('aria-label')).toBe('Грузим карточки');
    expect(container.querySelectorAll('.d-skeleton-card').length).toBe(4);
    expect(container.querySelectorAll('.d-skeleton-line').length).toBe(0);
  });

  it('22. text: rows=5 строк, rows=0 → пусто, NaN → 3', () => {
    const { container, rerender } = render(<DesktopSkeleton variant="text" rows={5} />);
    expect(container.querySelectorAll('.d-skeleton-line').length).toBe(5);
    expect(container.querySelector('.d-skeleton')?.classList.contains('d-skeleton-text')).toBe(true);

    rerender(<DesktopSkeleton variant="text" rows={0} />);
    expect(container.querySelectorAll('.d-skeleton-line').length).toBe(0);

    rerender(<DesktopSkeleton variant="text" rows={Number.NaN} />);
    expect(container.querySelectorAll('.d-skeleton-line').length).toBe(3);
  });
});

describe('DesktopEmptyState', () => {
  it('23. рендерит иконку по умолчанию, h3, описание, действие и className', () => {
    const { container } = render(
      <DesktopEmptyState
        title="Пока пусто"
        description="Добавьте первый показатель"
        action={<button type="button">Добавить</button>}
        className="extra"
      />,
    );
    const root = container.querySelector('.d-empty2') as HTMLElement;
    expect(root.className).toBe('d-empty2 extra');
    const icon = container.querySelector('.d-empty2-icon') as HTMLElement;
    expect(icon.querySelector('svg')).not.toBeNull();
    expect(icon.querySelector('circle')).not.toBeNull();
    const heading = screen.getByRole('heading', { level: 3, name: 'Пока пусто' });
    expect(heading.classList.contains('d-empty2-title')).toBe(true);
    expect(container.querySelector('.d-empty2-text')?.textContent).toBe('Добавьте первый показатель');
    expect(container.querySelector('.d-empty2-action button')?.textContent).toBe('Добавить');
  });

  it('24. кастомная иконка и минимальный набор без описания/действия', () => {
    const { container } = render(
      <DesktopEmptyState title="Нет данных" icon={<span data-testid="custom-icon">★</span>} />,
    );
    expect(container.querySelector('.d-empty2')?.className).toBe('d-empty2');
    expect(container.querySelector('.d-empty2-icon')?.textContent).toBe('★');
    expect(container.querySelector('.d-empty2-icon svg')).toBeNull();
    expect(container.querySelector('.d-empty2-text')).toBeNull();
    expect(container.querySelector('.d-empty2-action')).toBeNull();
  });
});
