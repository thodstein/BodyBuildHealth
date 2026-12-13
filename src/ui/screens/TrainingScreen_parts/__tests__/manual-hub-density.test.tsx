/**
 * manual-hub-density.test.tsx — ручной планировщик в APK (Huawei P70 Pro, ~411px):
 * первый экран больше не вертикальная стена текста.
 *
 * Доказываем:
 *  - «Единый конструктор» — чип шапки, а не отдельная карточка; полный текст
 *    остаётся доступным по клику;
 *  - онбординг по умолчанию свёрнут в одну строку, шаги раскрываются кликом,
 *    ключ «пройдено» (he_manual_onboarding_done) продолжает работать;
 *  - импорт/бэкап рендерятся свёрнутыми (короткий заголовок), раскрываются кликом,
 *    file-input и кнопки 44px остаются на месте;
 *  - строка сохранённой программы: одна строка названия с title + чипы метрик,
 *    без многострочного «Заполнено: N из M дн.»;
 *  - CSS: в styles-native.css есть секция MANUAL DENSITY, все её селекторы
 *    начинаются с html.app-native.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { cloneFromLibrary, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';

const PANEL_SRC = 'src/ui/screens/TrainingScreen_parts/ProgramManagerPanel.tsx';
const NATIVE_CSS = 'src/styles-native.css';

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

  it('онбординг свёрнут по умолчанию и раскрывается кликом; ключ «пройдено» работает', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);

    const collapsed = container.querySelector('.manual-onboard') as HTMLElement;
    expect(collapsed).toBeTruthy();
    expect(collapsed.getAttribute('data-manual-onboard')).toBe('collapsed');
    // Одна строка: заголовок и кнопка есть, плиток шагов нет.
    expect(collapsed.textContent).toContain('Как работает ручной конструктор');
    expect(collapsed.textContent).toContain('3 шага · 1 мин');
    expect(screen.queryByText('📚 Выбор')).toBeNull();
    expect(screen.queryByText(/Недели → дни → упражнения/)).toBeNull();

    fireEvent.click(collapsed.querySelector('[data-manual-onboard-toggle]') as HTMLElement);

    const expanded = container.querySelector('.manual-onboard') as HTMLElement;
    expect(expanded.getAttribute('data-manual-onboard')).toBe('expanded');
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
    expect(importBtn.style.minHeight).toBe('44px');

    fireEvent.click(importCard.querySelector('[data-manual-import-toggle]') as HTMLElement);
    expect(container.querySelector('[data-manual-import]')!.getAttribute('data-manual-import')).toBe('open');
    expect(screen.getByText(/одна строка = один подход/)).toBeInTheDocument();
    expect(container.querySelector('input[data-manual-import-input]')).toBeTruthy();

    const backupCard = container.querySelector('[data-manual-backup]') as HTMLElement;
    expect(backupCard).toBeTruthy();
    expect(backupCard.getAttribute('data-manual-backup')).toBe('collapsed');
    expect(backupCard.textContent).toContain('Бэкап планировщика');
    expect(screen.queryByText(/Один файл переносит все программы/)).toBeNull();
    const download = screen.getByLabelText('Скачать бэкап планировщика') as HTMLButtonElement;
    const restore = screen.getByLabelText('Восстановить бэкап планировщика') as HTMLButtonElement;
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

  it('строка программы: одна строка названия с title, метрики чипами, без прогресс-текста', () => {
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
    expect(title.getAttribute('title')).toBe(stored.meta.title);
    expect(title.style.whiteSpace).toBe('nowrap');
    expect(title.style.overflow).toBe('hidden');
    expect(title.style.textOverflow).toBe('ellipsis');

    // Метрики — чипы в одну строку, а не абзац описания.
    const metrics = row.querySelector('.manual-prog-metrics') as HTMLElement;
    expect(metrics).toBeTruthy();
    expect(metrics.textContent).toMatch(/\d+н · \d+д/);
    expect(metrics.children.length).toBeGreaterThanOrEqual(2);

    // Старый многострочный прогресс «Заполнено: N из M дн.» больше не рендерится.
    expect(row.textContent).not.toContain('Заполнено:');
    expect(row.querySelector('.manual-prog-actions')!.querySelectorAll('button').length).toBe(5);

    // «Открыть» остаётся доступным именем кнопки (иконка + скрытая подпись).
    expect(screen.getByText('Открыть')).toBeInTheDocument();
  });

  it('источник: отдельной карточки «Единый конструктор» больше нет, подсказка — по клику', () => {
    const src = readFileSync(PANEL_SRC, 'utf8');
    // Старая карточка-блок (заголовок 11/800 + описание) удалена из обоих веток.
    expect(src).not.toMatch(
      /<span style=\{\{ fontSize: 11, fontWeight: 800, color: '#00e68a' \}\}>✋ Единый конструктор<\/span>/,
    );
    // Смысл сохранён: константа с полным текстом и раскрываемая подсказка.
    expect(src).toContain('UNIFIED_CONSTRUCTOR_HINT');
    expect(src).toContain('data-manual-unified');
    expect(src).toContain("label: '✋ Единый конструктор'");
    // Онбординг и быстрые шаблоны — общие компоненты плотности.
    expect(src).toContain('<ManualOnboarding');
    expect(src).toContain('<ManualQuickTile');
  });
});

describe('CSS-маркеры плотности', () => {
  it('styles-native.css: секция MANUAL DENSITY, все селекторы под html.app-native', () => {
    const css = readFileSync(NATIVE_CSS, 'utf8');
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

  it('styles.css: мобильная плотность ручного конструктора и тач-норма редактора', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.manual-constructor \.manual-quick-grid\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/\.manual-constructor \.manual-head \.manual-head-sub\s*\{[^}]*-webkit-line-clamp:\s*1/);
    expect(css).toMatch(
      /\.manual-constructor \.manual-prog-row \.manual-prog-actions\s*\{[^}]*margin-top:\s*0\s*!important/,
    );
    // Существующая тач-норма редактора не тронута (её ищет scripts/check-apk-markers.mjs).
    const touchAt = css.search(/^@media \(hover: none\)/m);
    const anchor = css.indexOf('.manual-constructor--editor .editor-session-actions > button');
    expect(touchAt).toBeGreaterThan(-1);
    expect(anchor).toBeGreaterThan(touchAt);
    expect(css.slice(anchor, anchor + 1200)).toMatch(/min-height:\s*44px\s*!important/);
  });
});
