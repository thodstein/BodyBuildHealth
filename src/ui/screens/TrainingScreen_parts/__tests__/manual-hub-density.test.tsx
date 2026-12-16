/**
 * manual-hub-density.test.tsx — ручной планировщик в APK (Huawei P70 Pro, ~411px):
 * первый экран больше не вертикальная стена текста.
 *
 * Проверяем поведение, а не исходники:
 *  - «Единый конструктор» — чип шапки, а не отдельная карточка; полный текст
 *    остаётся доступным по клику;
 *  - онбординг по умолчанию свёрнут в одну строку: плиток `.manual-onboard-card`
 *    нет, после клика их три; ключ «пройдено» (he_manual_onboarding_done) работает;
 *  - импорт/бэкап рендерятся свёрнутыми, раскрываются кликом, file-input и
 *    кнопки 44px остаются на месте;
 *  - строка сохранённой программы: название одной строкой с title, кнопки
 *    действий доступны, без многострочного «Заполнено: N из M дн.»;
 *  - CSS-маркеры APK — отдельный структурный сторож (см. последний describe).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { cloneFromLibrary, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';

/** Ширина CSS-вьюпорта Huawei P70 Pro в WebView. */
function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 900 });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
  localStorage.clear();
  setViewport(411);
});

afterEach(() => {
  setViewport(1024);
  localStorage.clear();
});

describe('Ручной планировщик: плотность первого экрана (APK 411px)', () => {
  it('«Единый конструктор» — чип шапки, полный текст раскрывается по клику', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);

    // Чип живёт в шапке, а не отдельной карточкой на экране.
    const chip = container.querySelector('.manual-head [data-manual-head-chip]') as HTMLElement | null;
    expect(chip).toBeTruthy();
    expect(chip!.textContent).toContain('Единый конструктор');
    expect(chip!.getAttribute('aria-expanded')).toBe('false');

    // Полного текста на экране нет, пока чип не нажали.
    expect(container.querySelector('[data-manual-unified]')).toBeNull();
    expect(screen.queryByText(/Все инструменты — профи \+ база/)).toBeNull();

    fireEvent.click(chip!);
    expect(container.querySelector('[data-manual-unified]')).toBeTruthy();
    expect(screen.getByText(/Все инструменты — профи \+ база/)).toBeInTheDocument();

    // Повторный клик сворачивает подсказку — карточка не «прилипает» к экрану.
    fireEvent.click(container.querySelector('.manual-head [data-manual-head-chip]') as HTMLElement);
    expect(container.querySelector('[data-manual-unified]')).toBeNull();
  });

  it('онбординг свёрнут по умолчанию: плиток нет; клик раскрывает 3 плитки', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);

    const collapsed = container.querySelector('.manual-onboard') as HTMLElement;
    expect(collapsed).toBeTruthy();
    expect(collapsed.getAttribute('data-manual-onboard')).toBe('collapsed');
    // Одна строка: заголовок и кнопка есть, плиток шагов нет.
    expect(collapsed.textContent).toContain('Как работает ручной конструктор');
    expect(collapsed.textContent).toContain('3 шага · 1 мин');
    expect(container.querySelectorAll('.manual-onboard-card').length).toBe(0);

    fireEvent.click(collapsed.querySelector('[data-manual-onboard-toggle]') as HTMLElement);

    const expanded = container.querySelector('.manual-onboard') as HTMLElement;
    expect(expanded.getAttribute('data-manual-onboard')).toBe('expanded');
    expect(container.querySelectorAll('.manual-onboard-card').length).toBe(3);
    expect(screen.getByText('📚 Выбор')).toBeInTheDocument();
    expect(screen.getByText(/Недели → дни → упражнения/)).toBeInTheDocument();

    // Ключ прохождения прежний: «Понятно, поехали →» скрывает онбординг навсегда.
    fireEvent.click(screen.getByText('Понятно, поехали →'));
    expect(container.querySelector('.manual-onboard')).toBeNull();
    expect(localStorage.getItem('he_manual_onboarding_done')).toBe('1');
  });

  it('импорт и бэкап свёрнуты в строку, раскрываются кликом, тач-цели и file-input на месте', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);

    const importCard = container.querySelector('[data-manual-import]') as HTMLElement;
    expect(importCard).toBeTruthy();
    expect(importCard.getAttribute('data-manual-import')).toBe('collapsed');
    expect(importCard.textContent).toContain('Импорт CSV / XLSX');
    expect(importCard.textContent).not.toContain('одна строка = один подход');
    const importBtn = screen.getByLabelText('Выбрать файл программы CSV или XLSX') as HTMLButtonElement;
    expect(importBtn).toBeVisible();
    expect(importBtn.style.minHeight).toBe('44px');

    fireEvent.click(importCard.querySelector('[data-manual-import-toggle]') as HTMLElement);
    expect(container.querySelector('[data-manual-import]')!.getAttribute('data-manual-import')).toBe('open');
    expect(screen.getByText(/одна строка = один подход/)).toBeInTheDocument();
    expect(container.querySelector('input[data-manual-import-input]')).toBeTruthy();
    // Кнопка выбора файла остаётся видимой и после раскрытия.
    expect(screen.getByLabelText('Выбрать файл программы CSV или XLSX')).toBeVisible();

    const backupCard = container.querySelector('[data-manual-backup]') as HTMLElement;
    expect(backupCard).toBeTruthy();
    expect(backupCard.getAttribute('data-manual-backup')).toBe('collapsed');
    expect(backupCard.textContent).toContain('Бэкап планировщика');
    expect(screen.queryByText(/Один файл переносит все программы/)).toBeNull();
    const download = screen.getByLabelText('Скачать бэкап планировщика') as HTMLButtonElement;
    const restore = screen.getByLabelText('Восстановить бэкап планировщика') as HTMLButtonElement;
    expect(download).toBeVisible();
    expect(restore).toBeVisible();
    expect(download.style.minHeight).toBe('44px');
    expect(restore.style.minHeight).toBe('44px');

    fireEvent.click(backupCard.querySelector('[data-manual-backup-toggle]') as HTMLElement);
    expect(container.querySelector('[data-manual-backup]')!.getAttribute('data-manual-backup')).toBe('open');
    expect(screen.getByText(/Один файл переносит все программы/)).toBeInTheDocument();
    expect(container.querySelector('input[data-manual-backup-input]')).toBeTruthy();
  });

  it('блок действий: 4 создания + 2 загрузки, все тач-цели 44px+', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const buttons = Array.from(container.querySelectorAll('.manual-actions .manual-action-btn')) as HTMLElement[];
    expect(buttons.length).toBe(6);
    for (const btn of buttons) {
      expect(Number.parseInt(btn.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    }
    const actionsText = container.querySelector('.manual-actions')!.textContent || '';
    expect(actionsText).toContain('ББ');
    expect(actionsText).toContain('ПЛ');
    expect(actionsText).toContain('Powerbuilder');
    expect(actionsText).toContain('ARM');
  });

  it('строка программы: название с title и доступные кнопки действий, без прогресс-текста', () => {
    const library = getAllPrograms()[0];
    saveUserProgram(cloneFromLibrary(library), 'seed');
    const stored = loadUserPrograms()[0];
    expect(stored).toBeTruthy();

    const { container } = render(<ProgramManagerPanelWithProvider />);
    const row = container.querySelector('.manual-prog-row') as HTMLElement;
    expect(row).toBeTruthy();

    const title = row.querySelector('.manual-prog-title') as HTMLElement;
    expect(title).toBeTruthy();
    expect(title.textContent).toBe(stored.meta.title);
    // Полное название не теряется: оно в title (обрезанная строка).
    expect(title.getAttribute('title')).toBe(stored.meta.title);

    // Метрики — чипы в одну строку, а не абзац описания.
    const metrics = row.querySelector('.manual-prog-metrics') as HTMLElement;
    expect(metrics).toBeTruthy();
    expect(metrics.textContent).toMatch(/\d+н · \d+д/);
    expect(metrics.children.length).toBeGreaterThanOrEqual(2);

    // Действия строки доступны как кнопки (набор может расширяться меню).
    const actions = row.querySelector('.manual-prog-actions') as HTMLElement;
    expect(actions).toBeTruthy();
    expect(actions.querySelectorAll('button').length).toBeGreaterThan(0);

    // Старый многострочный прогресс «Заполнено: N из M дн.» больше не рендерится.
    expect(row.textContent).not.toContain('Заполнено:');
  });
});

describe('структурный сторож CSS (не поведение: маркеры APK-плотности)', () => {
  // Единственное место с readFileSync: APK-маркеры живут в CSS, а не в DOM.
  // Всё остальное в файле проверяется поведением через render/fireEvent.
  it('styles-native.css: секция MANUAL DENSITY, все селекторы под html.app-native', () => {
    const css = readFileSync('src/styles-native.css', 'utf8');
    const marker = css.indexOf('MANUAL DENSITY');
    expect(marker, 'нет секции MANUAL DENSITY в styles-native.css').toBeGreaterThan(-1);
    const start = css.lastIndexOf('/*', marker);

    const section = css.slice(start).replace(/\/\*[\s\S]*?\*\//g, '');
    // Плотность: две колонки быстрых шаблонов и обрезка длинных подписей.
    expect(section).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(section).toMatch(/-webkit-line-clamp:\s*1/);
    expect(section).toMatch(/\.manual-quick-tile/);
    expect(section).toMatch(/\.manual-prog-row\s+\.manual-prog-title/);

    const preludes = Array.from(section.matchAll(/([^{}]+)\{/g))
      .map((m) => m[1].trim())
      .filter((sel) => sel.length > 0 && !sel.startsWith('@'));
    expect(preludes.length).toBeGreaterThan(10);
    const unscoped = preludes.filter((sel) => !sel.startsWith('html.app-native'));
    expect(unscoped, 'селекторы без html.app-native в секции MANUAL DENSITY').toEqual([]);
  });

  it('styles.css: свёрнутая строка онбординга удерживает nowrap (web = APK 54 dp)', () => {
    // Секция 3 styles.css (`.training-screen button { white-space: normal !important }`)
    // переносила заголовок онбординга в 4 строки: строка росла 44 → 54, карточка
    // 54 → 64 dp в web против 54 dp в APK. Точечный override обязан быть.
    const css = readFileSync('src/styles.css', 'utf8');
    const rule = css.match(
      /\.manual-constructor \.manual-onboard\[data-manual-onboard='collapsed'\] > div\.manual-onboard-row button span\s*\{([^}]*)\}/,
    );
    expect(rule, 'нет nowrap-override для свёрнутой строки онбординга').toBeTruthy();
    expect(rule![1]).toMatch(/white-space:\s*nowrap\s*!important/);
    expect(rule![1]).toMatch(/overflow:\s*hidden\s*!important/);
    expect(rule![1]).toMatch(/text-overflow:\s*ellipsis\s*!important/);
  });
});
