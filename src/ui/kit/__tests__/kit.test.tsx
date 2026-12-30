/**
 * kit.test.tsx — контракт примитивов Lumen Ledger (src/ui/kit): Icon,
 * ScreenHeader, StatRuler, SegmentedRail, GlassSheet, HubGrid/HubCard,
 * LxButton, LxBadge, AppBar + guard «ноль raw-hex/эмодзи» в исходниках kit.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import {
  AppBar,
  GlassSheet,
  HubCard,
  HubGrid,
  ICON_NAMES,
  Icon,
  LxBadge,
  LxButton,
  ScreenHeader,
  SegmentedRail,
  StatRuler,
} from '../index';

afterEach(cleanup);

/** Временно подменяет platform/userAgent у navigator и возвращает ресторер. */
function stubNavigator(patch: { platform?: string; userAgent?: string }): () => void {
  const entries = Object.entries(patch) as Array<[string, string]>;
  const saved = entries.map(([key]) => [key, Object.getOwnPropertyDescriptor(window.navigator, key)] as const);
  for (const [key, value] of entries) {
    Object.defineProperty(window.navigator, key, { value, configurable: true });
  }
  return () => {
    for (const [key, desc] of saved) {
      if (desc) Object.defineProperty(window.navigator, key, desc);
      else delete (window.navigator as unknown as Record<string, unknown>)[key];
    }
  };
}

describe('Icon', () => {
  it('рисует 24-сетку stroke 1.6 по умолчанию и декоративен без label', () => {
    const { container } = render(<Icon name="home" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke-width')).toBe('1.6');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('role')).toBeNull();
    expect(svg.className.baseVal).toContain('lx-icon');
    expect(svg.querySelector('path,circle,polyline,line,rect')).not.toBeNull();
  });

  it('с label становится role=img с aria-label; неизвестное имя — нейтральный fallback', () => {
    render(<Icon name="heart" label="Здоровье" size={28} />);
    const img = screen.getByRole('img', { name: 'Здоровье' });
    expect(img.getAttribute('width')).toBe('28');
    expect(img.getAttribute('aria-hidden')).toBeNull();

    const { container } = render(<Icon name="no-such-icon" />);
    expect(container.querySelector('circle')?.getAttribute('cx')).toBe('12');
  });

  it('набор включает 84 имени, включая навигационные иконки Lumen Ledger', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(84);
    for (const n of [
      'home',
      'utensils',
      'calendar',
      'command',
      'chevronLeft',
      'search',
      'user',
      'alertCircle',
      'checkCircle',
      'download',
      'upload',
    ] as const) {
      expect(ICON_NAMES).toContain(n);
    }
    const seen = new Set(ICON_NAMES);
    expect(seen.size).toBe(ICON_NAMES.length);
  });
});

describe('ScreenHeader', () => {
  it('рендерит оверлайн, серифный h1, подзаголовок, линейку и действия', () => {
    const { container } = render(
      <ScreenHeader
        overline="Студия нагрузки"
        title="Сила"
        subtitle="Профиль силы и 1ПМ"
        actions={<button type="button">Действие</button>}
      />,
    );
    expect(container.querySelector('.lx-overline')?.textContent).toBe('Студия нагрузки');
    expect(screen.getByRole('heading', { level: 1, name: 'Сила' })).toBeTruthy();
    expect(container.querySelector('.lx-header__sub')?.textContent).toBe('Профиль силы и 1ПМ');
    expect(container.querySelector('hr.lx-header__rule')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Действие' })).toBeTruthy();
  });

  it('as=h2 и без подзаголовка', () => {
    render(<ScreenHeader as="h2" title="Секция" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Секция' })).toBeTruthy();
    expect(document.querySelector('.lx-header__sub')).toBeNull();
  });
});

describe('StatRuler', () => {
  it('рендерит показания с tone/hint и aria-label; пустой список — ничего', () => {
    const { container } = render(
      <StatRuler
        ariaLabel="Показатели недели"
        items={[
          { label: 'Тоннаж', value: '12 480', hint: 'кг', tone: 'accent' },
          { label: 'Сон', value: '7.2', tone: 'neutral' },
          { label: 'Боль', value: '7/10', tone: 'danger' },
        ]}
      />,
    );
    const dl = screen.getByLabelText('Показатели недели');
    expect(dl.tagName).toBe('DL');
    const items = container.querySelectorAll('.lx-ruler__item');
    expect(items).toHaveLength(3);
    expect(items[0].getAttribute('data-tone')).toBe('accent');
    expect(items[1].getAttribute('data-tone')).toBeNull();
    expect(items[2].getAttribute('data-tone')).toBe('danger');
    expect(items[0].querySelector('.lx-ruler__value')?.textContent).toBe('12 480');
    expect(items[0].querySelector('.lx-ruler__hint')?.textContent).toBe('кг');

    const { container: empty } = render(<StatRuler items={[]} />);
    expect(empty.innerHTML).toBe('');
  });
});

describe('SegmentedRail', () => {
  const items = [
    { id: 'overview', label: 'Обзор', icon: 'home' as const },
    { id: 'labs', label: 'Анализы', badge: 3 },
    { id: 'body', label: 'Тело', disabled: true },
    { id: 'supps', label: 'БАД' },
  ];

  function Harness({ onChange }: { onChange?: (v: string) => void }) {
    const [v, setV] = useState('overview');
    return (
      <SegmentedRail
        items={items}
        value={v}
        onChange={(n) => {
          setV(n);
          onChange?.(n);
        }}
        ariaLabel="Разделы студии"
        idPrefix="health"
        panelId={(id) => `panel-${id}`}
      />
    );
  }

  it('role=tablist, aria-selected, data-tab-id, aria-controls, бейдж', () => {
    const { container } = render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Разделы студии' })).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(4);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('data-tab-id')).toBe('overview');
    expect(tabs[0].getAttribute('data-tab-id')).toBe('overview');
    expect(tabs[0].id).toBe('health-tab-overview');
    expect(tabs[0].getAttribute('aria-controls')).toBe('panel-overview');
    expect(tabs[0].getAttribute('tabindex')).toBe('0');
    expect(tabs[1].getAttribute('tabindex')).toBe('-1');
    expect(tabs[1].querySelector('.lx-rail__badge')?.textContent).toBe('3');
    expect((tabs[2] as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('.lx-rail')).not.toBeNull();
  });

  it('клик и стрелки/Home/End переключают вкладку и пропускают disabled', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const tabs = screen.getAllByRole('tab');
    fireEvent.click(tabs[1]);
    expect(onChange).toHaveBeenLastCalledWith('labs');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');

    // ArrowRight с 'labs' (индекс 1) → 'supps' (индекс 3), disabled 'body' пропущен.
    tabs[1].focus();
    fireEvent.keyDown(tabs[1], { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('supps');
    expect(document.activeElement).toBe(tabs[3]);

    fireEvent.keyDown(tabs[3], { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('overview');
    fireEvent.keyDown(tabs[0], { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('supps');
    fireEvent.keyDown(tabs[3], { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('overview');
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('supps');
  });

  it('пустой список не рендерит tablist', () => {
    const { container } = render(
      <SegmentedRail items={[]} value={'a' as string} onChange={() => {}} ariaLabel="Пусто" />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('value указывает на disabled-элемент → нет aria-selected="true", tabIndex 0 у первого enabled', () => {
    render(
      <SegmentedRail items={items} value="body" onChange={() => {}} ariaLabel="Разделы студии" idPrefix="health" />,
    );
    const tabs = screen.getAllByRole('tab');
    expect(tabs.some((t) => t.getAttribute('aria-selected') === 'true')).toBe(false);
    expect(tabs[2].getAttribute('aria-selected')).toBe('false');
    expect(tabs[0].getAttribute('tabindex')).toBe('0');
    expect(tabs[1].getAttribute('tabindex')).toBe('-1');
    expect(tabs[2].getAttribute('tabindex')).toBe('-1');
    expect(tabs[3].getAttribute('tabindex')).toBe('-1');
  });
});

describe('GlassSheet', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Открыть
        </button>
        <GlassSheet open={open} onClose={() => setOpen(false)} title="Быстрый лист" testId="sheet">
          <p>Содержимое</p>
          <button type="button">Внутри</button>
        </GlassSheet>
      </>
    );
  }

  it('закрыт — ничего не монтирует; открыт — портал, dialog, aria-modal, aria-labelledby', async () => {
    render(<Harness />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }));
    const dialog = screen.getByRole('dialog', { name: 'Быстрый лист' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('data-testid')).toBe('sheet');
    expect(screen.getByText('Содержимое')).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Закрыть');
    });
  });

  it('Escape, кнопка закрытия и клик по подложке закрывают; клик по контенту — нет', () => {
    const onClose = vi.fn();
    render(
      <GlassSheet open onClose={onClose} title="Шит">
        <p>Тело</p>
      </GlassSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Шит' });
    fireEvent.mouseDown(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    const backdrop = document.querySelector('[data-lx-sheet-backdrop]') as HTMLElement;
    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('возвращает фокус на открывший элемент после закрытия', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Открыть' });
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('focus-trap циклит Tab/Shift+Tab с последнего/первого и с самого root (tabIndex=-1)', async () => {
    // jsdom не реализует layout (offsetParent === null), поэтому эмулируем его для
    // фильтра видимости focusable-узлов в GlassSheet.
    const prevOffsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get(this: HTMLElement) {
        return this.parentElement;
      },
    });
    try {
      render(
        <GlassSheet open onClose={() => {}} title="Шит">
          <button type="button">Внутри</button>
        </GlassSheet>,
      );
      const dialog = screen.getByRole('dialog', { name: 'Шит' });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
      const close = screen.getByRole('button', { name: 'Закрыть' });
      const inside = screen.getByRole('button', { name: 'Внутри' });
      inside.focus();
      fireEvent.keyDown(dialog, { key: 'Tab' });
      expect(document.activeElement).toBe(close);
      close.focus();
      fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(inside);
      dialog.focus();
      fireEvent.keyDown(dialog, { key: 'Tab' });
      expect(document.activeElement).toBe(close);
      dialog.focus();
      fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(inside);
    } finally {
      if (prevOffsetParent) Object.defineProperty(HTMLElement.prototype, 'offsetParent', prevOffsetParent);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetParent;
    }
  });

  it('restoreFocus=false — после закрытия фокус не возвращается на открывший элемент', async () => {
    function NoRestoreHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Открыть без возврата
          </button>
          <GlassSheet open={open} onClose={() => setOpen(false)} title="Шит" restoreFocus={false}>
            <button type="button">Внутри</button>
          </GlassSheet>
        </>
      );
    }
    render(<NoRestoreHarness />);
    const opener = screen.getByRole('button', { name: 'Открыть без возврата' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Шит' });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).not.toBe(opener);
  });
});

describe('HubGrid / HubCard', () => {
  it('карточка-кнопка с оверлайном, показанием, иконкой и действием', () => {
    const onClick = vi.fn();
    const { container } = render(
      <HubGrid ariaLabel="Хаб здоровья">
        <HubCard
          title="Анализы"
          overline="01"
          icon="flask"
          reading="2 просрочено"
          hint="Панели и тренды"
          onClick={onClick}
        />
        <HubCard title="Риски" icon="shield" disabled />
      </HubGrid>,
    );
    const group = screen.getByRole('group', { name: 'Хаб здоровья' });
    expect(group.className).toContain('lx-hub-grid');
    const btns = screen.getAllByRole('button');
    expect(btns).toHaveLength(2);
    expect(btns[0].textContent).toContain('Анализы');
    expect(btns[0].textContent).toContain('2 просрочено');
    expect(btns[0].querySelector('[data-lx-icon="flask"]')).not.toBeNull();
    fireEvent.click(btns[0]);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect((btns[1] as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelectorAll('.lx-hub-card')).toHaveLength(2);
  });
});

describe('LxButton / LxBadge', () => {
  it('варианты, размеры, iconOnly и type=button по умолчанию', () => {
    const onClick = vi.fn();
    render(
      <>
        <LxButton variant="primary" icon="plus" onClick={onClick}>
          Добавить
        </LxButton>
        <LxButton variant="ghost" size="sm" iconRight="chevronRight">
          Далее
        </LxButton>
        <LxButton variant="danger" icon="trash" iconOnly aria-label="Удалить" />
      </>,
    );
    const primary = screen.getByRole('button', { name: 'Добавить' });
    expect(primary.getAttribute('type')).toBe('button');
    expect(primary.className).toContain('lx-btn--primary');
    fireEvent.click(primary);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Далее' }).className).toContain('lx-btn--sm');
    const del = screen.getByRole('button', { name: 'Удалить' });
    expect(del.className).toContain('lx-btn--icon');
    expect(del.textContent).toBe('');
  });

  it('iconOnly: aria-label/aria-labelledby рендерятся; без доступного имени — ошибка в dev', () => {
    render(
      <>
        <span id="lbl-edit">Редактировать</span>
        <LxButton icon="edit" iconOnly aria-labelledby="lbl-edit" />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Редактировать' })).toBeTruthy();
    expect(import.meta.env.DEV).toBe(true);
    // React/JSX во время ожидаемого throw шумит в console.error — глушим на время проверки.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // @ts-expect-error — iconOnly требует aria-label на уровне типов
      expect(() => render(<LxButton icon="trash" iconOnly />)).toThrow('LxButton iconOnly требует aria-label');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('бейдж: тон, точка, plain и иконка', () => {
    const { container } = render(
      <>
        <LxBadge tone="ok">В норме</LxBadge>
        <LxBadge tone="warn" icon="alertTriangle">
          Внимание
        </LxBadge>
        <LxBadge plain>Без точки</LxBadge>
      </>,
    );
    const badges = container.querySelectorAll('.lx-badge');
    expect(badges[0].className).toContain('lx-badge--ok');
    expect(badges[1].className).toContain('lx-badge--warn');
    expect(badges[1].querySelector('[data-lx-icon="alertTriangle"]')).not.toBeNull();
    expect(badges[2].className).toContain('lx-badge--plain');
  });
});

describe('AppBar', () => {
  it('крошки с aria-current, назад, поиск с подсказкой, аватар и действия', () => {
    const onBack = vi.fn();
    const onSearch = vi.fn();
    const onAvatar = vi.fn();
    render(
      <AppBar
        title="Студия нагрузки"
        crumbs={[{ label: 'Тренировка' }, { label: 'Студии' }, { label: 'Нагрузка' }]}
        onBack={onBack}
        onSearch={onSearch}
        searchHint="⌘K"
        onAvatar={onAvatar}
        avatarText="а"
        actions={<button type="button">Синк</button>}
      />,
    );
    const header = document.querySelector('[data-lx-bar]') as HTMLElement;
    expect(header.className).toContain('lx-bar');
    // AppBar — контекстная строка, не heading: h1 даёт только ScreenHeader.
    expect(screen.queryByRole('heading')).toBeNull();
    expect(header.querySelector('.lx-bar__title')?.textContent).toBe('Студия нагрузки');
    const nav = screen.getByRole('navigation', { name: 'Навигационная цепочка' });
    expect(nav.textContent).toContain('Тренировка');
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Нагрузка');
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Поиск (⌘K)' }));
    expect(onSearch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Профиль' }));
    expect(onAvatar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Профиль' }).textContent).toBe('А');
    expect(screen.getByRole('button', { name: 'Синк' })).toBeTruthy();
  });

  it('без крошек показывает оверлайн; hideSearch скрывает поиск', () => {
    render(<AppBar title="Питание" overline="Дневник" onSearch={() => {}} hideSearch onAvatar={() => {}} />);
    expect(document.querySelector('.lx-overline')?.textContent).toBe('Дневник');
    expect(screen.queryByRole('button', { name: /Поиск/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Профиль' }).querySelector('[data-lx-icon="user"]')).not.toBeNull();
  });

  it('searchHint: ⌘K на Mac-подобных, Ctrl K иначе; явный проп важнее', () => {
    const restoreWin = stubNavigator({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' });
    try {
      const { unmount } = render(<AppBar title="Питание" onSearch={() => {}} />);
      expect(screen.getByRole('button', { name: 'Поиск (Ctrl K)' })).toBeTruthy();
      unmount();
    } finally {
      restoreWin();
    }
    const restoreMac = stubNavigator({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh)' });
    try {
      const { unmount } = render(<AppBar title="Питание" onSearch={() => {}} />);
      expect(screen.getByRole('button', { name: 'Поиск (⌘K)' })).toBeTruthy();
      unmount();
    } finally {
      restoreMac();
    }
    render(<AppBar title="Питание" onSearch={() => {}} searchHint="F2" />);
    expect(screen.getByRole('button', { name: 'Поиск (F2)' })).toBeTruthy();
  });
});

describe('kit source guards', () => {
  const dir = 'src/ui/kit';
  const files = readdirSync(dir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));

  it('в исходниках kit нет raw-hex, эмодзи и any-хаков', () => {
    expect(files.length).toBeGreaterThanOrEqual(9);
    for (const f of files) {
      const src = readFileSync(`${dir}/${f}`, 'utf8');
      expect(src, `${f}: raw hex`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, `${f}: эмодзи`).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(src, `${f}: any`).not.toMatch(/:\s*any\b|\bas\s+any\b/);
      expect(src, `${f}: TODO/FIXME`).not.toMatch(/TODO|FIXME|XXX/);
    }
  });
});
