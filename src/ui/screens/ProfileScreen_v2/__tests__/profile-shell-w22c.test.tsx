/**
 * profile-shell-w22c.test.tsx — W22-C: слои тостов над оверлеями, шапка
 * профиля на 360dp, защита глобального Ctrl+Z от открытых слоёв/полей,
 * восстановление ErrorBoundary без перезагрузки и focus-visible для полей.
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ProfileErrorBoundary, ProfileScreen_v2 } from '../ProfileScreen_v2';
import {
  _resetProfileModuleStateForTests,
  clearSnapshots,
  getProfile,
  getSnapshotsCount,
  pushSnapshot,
  updateSection,
} from '../../../../core/profile-manager';

const ROOT = process.cwd();
const stylesCss = () => fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
const nativeCss = () => fs.readFileSync(path.join(ROOT, 'src', 'styles-native.css')).toString('latin1');

const seedUndoHistory = () => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  clearSnapshots();
  updateSection('personal', { age: 30 });
  pushSnapshot();
  updateSection('personal', { age: 40 });
  pushSnapshot();
  updateSection('personal', { age: 50 });
};

const age = () => Number((getProfile().settings.personal as Record<string, unknown>)?.age);

function overlayZIndexes(dir: string): number[] {
  const out: number[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') out.push(...overlayZIndexes(full));
    } else if (/\.(tsx?|ts)$/.test(entry.name)) {
      const src = fs.readFileSync(full, 'utf8');
      for (const m of src.matchAll(/zIndex\s*:\s*(\d+)/g)) out.push(Number(m[1]));
    }
  }
  return out;
}

beforeEach(() => {
  try {
    localStorage.clear();
    document.body.style.overflow = '';
  } catch {
    /* ignore */
  }
  _resetProfileModuleStateForTests();
  clearSnapshots();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  try {
    document.body.style.overflow = '';
    localStorage.clear();
  } catch {
    /* ignore */
  }
  document.querySelectorAll('[data-w22c-host]').forEach((n) => n.remove());
});

describe('W22-C — тосты поверх всех оверлеев профиля', () => {
  it('.toast-container z-index выше PVE, дневников, поиска, заметок, отчётов и модалок (web + APK)', () => {
    const web = stylesCss();
    const toastBlock = /\.toast-container\s*\{([^}]*)\}/.exec(web)?.[1] ?? '';
    const toastZ = Number(/z-index\s*:\s*(\d+)/.exec(toastBlock)?.[1] ?? 0);
    expect(toastZ).toBeGreaterThanOrEqual(20000);

    const profileZ = overlayZIndexes(path.join(ROOT, 'src', 'ui', 'screens', 'ProfileScreen_v2'));
    // Оверлеи профиля реально существуют в диапазоне 1000..10000.
    expect(Math.max(...profileZ)).toBeGreaterThanOrEqual(10000);
    expect(toastZ).toBeGreaterThan(Math.max(...profileZ));
    // Выше верхнего системного слоя приложения (стартовый баннер 13000,
    // TrainingPopups 12000) — ошибки сохранения видны и поверх модалок.
    expect(toastZ).toBeGreaterThan(13000);

    const native = nativeCss();
    const nativeToast = /html\.app-native \.toast-container\s*\{([^}]*)\}/.exec(native)?.[1] ?? '';
    const nativeZ = Number(/z-index\s*:\s*(\d+)/.exec(nativeToast)?.[1] ?? 0);
    expect(nativeZ).toBeGreaterThanOrEqual(toastZ);
  });
});

describe('W22-C — шапка профиля на 360dp: резерв Sync/EN и перенос действий', () => {
  it('DOM: шапка резервирует 104px, заголовок с ellipsis, поиск и undo в своих слотах', () => {
    seedUndoHistory();
    const { container } = render(<ProfileScreen_v2 initialSubTab="user" />);
    const head = container.querySelector('.pf-head') as HTMLElement;
    expect(head).not.toBeNull();
    expect(head.style.padding).toContain('104px');
    expect(head.querySelector('.pf-head-back')?.getAttribute('type')).toBe('button');
    expect(head.querySelector('.pf-head-icon')).not.toBeNull();
    const title = head.querySelector('.pf-head-title') as HTMLElement;
    expect(title).not.toBeNull();
    expect(title.style.overflow).toBe('hidden');
    expect((title.firstElementChild as HTMLElement).style.whiteSpace).toBe('nowrap');
    expect((title.firstElementChild as HTMLElement).style.textOverflow).toBe('ellipsis');
    expect(head.querySelector('.pf-head-search')).not.toBeNull();
    const undoRow = head.querySelector('.pf-head-undo-row') as HTMLElement;
    expect(undoRow).not.toBeNull();
    const undo = undoRow.querySelector('.pf-undo') as HTMLButtonElement;
    expect(undo).not.toBeNull();
    expect(undo.getAttribute('type')).toBe('button');
    expect(undo.style.minHeight).toBe('44px');
    expect(undo.style.minWidth).not.toBe('32px');
  });

  it('CSS: ≤520px действия переносятся на вторую строку, ≤380px иконка уступает место заголовку', () => {
    const web = stylesCss();
    expect(web).toMatch(/\.pf-head-undo-row\s*\{[^}]*display:\s*flex/);
    expect(web).toMatch(/\.pf-head-undo-row:empty\s*\{[^}]*display:\s*none/);
    expect(web).toMatch(/@media \(max-width: 520px\)\s*\{[\s\S]*?\.pf-head\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(web).toMatch(/@media \(max-width: 520px\)\s*\{[\s\S]*?\.pf-head-undo-row\s*\{[^}]*flex:\s*1 1 100%/);
    expect(web).toMatch(/@media \(max-width: 380px\)\s*\{[\s\S]*?\.pf-head-icon\s*\{[^}]*display:\s*none !important/);
  });

  it('APK CSS ≤380px сохраняет резерв 104px (раньше padding: 6px 8px !important перебивал его)', () => {
    const native = nativeCss();
    const mediaStart = native.indexOf('@media (max-width: 380px) {\n  html.app-native .pf-head {');
    expect(mediaStart).toBeGreaterThan(0);
    const block = native.slice(mediaStart, native.indexOf('}', mediaStart + 80));
    expect(block).toContain('padding: 6px 104px 6px 8px !important;');
    expect(block).not.toMatch(/padding:\s*6px 8px !important/);
    // Тап-нормы кнопок шапки в APK остаются 44px.
    expect(native).toContain('html.app-native .pf-head-back {');
    expect(native).toMatch(/html\.app-native \.pf-head-back\s*\{[^}]*min-height:\s*44px !important/);
  });
});

describe('W22-C — глобальный Ctrl+Z не перехватывает открытые слои и contentEditable', () => {
  it('фокус внутри модалки/планировщика/поиска/contentEditable/полей → undo не срабатывает', () => {
    seedUndoHistory();
    render(<ProfileScreen_v2 initialSubTab="user" />);
    expect(getSnapshotsCount()).toBe(2);
    expect(age()).toBe(50);

    const host = document.createElement('div');
    host.setAttribute('data-w22c-host', '1');
    host.innerHTML = `
      <div role="dialog" aria-modal="true"><button id="in-dialog">ok</button></div>
      <div data-planner="detail"><button id="in-planner">ok</button></div>
      <div data-profile-search-dialog="1"><button id="in-search">ok</button></div>
      <div contenteditable="true"><span id="in-editable">текст</span></div>
      <input id="in-input" />
      <button id="outside">вне слоёв</button>
    `;
    document.body.appendChild(host);

    for (const id of ['in-dialog', 'in-planner', 'in-search', 'in-input']) {
      const el = host.querySelector('#' + id) as HTMLElement;
      el.focus();
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true });
      expect(getSnapshotsCount(), id).toBe(2);
      expect(age(), id).toBe(50);
    }
    // contentEditable: потомок внутри редактируемого узла.
    const editableChild = host.querySelector('#in-editable') as HTMLElement;
    fireEvent.keyDown(editableChild, { key: 'z', ctrlKey: true });
    expect(getSnapshotsCount()).toBe(2);
    expect(age()).toBe(50);

    // Убираем оверлеи из DOM — вне слоёв undo снова работает: последний
    // снимок (age 40) восстановлен.
    host.innerHTML = '<button id="outside">вне слоёв</button>';
    const outside = host.querySelector('#outside') as HTMLElement;
    outside.focus();
    fireEvent.keyDown(outside, { key: 'z', ctrlKey: true });
    expect(getSnapshotsCount()).toBe(1);
    expect(age()).toBe(40);
    host.remove();
  });

  it('открытый оверлей в DOM блокирует undo с фокусом на body; без оверлея undo работает', () => {
    seedUndoHistory();
    render(<ProfileScreen_v2 initialSubTab="user" />);
    expect(getSnapshotsCount()).toBe(2);
    expect(age()).toBe(50);

    const overlays = [
      '<div role="dialog" aria-modal="true"></div>',
      '<div role="alertdialog"></div>',
      '<div data-profile-search-dialog="1"></div>',
      '<div data-profile-search-overlay="1"></div>',
      '<div data-planner="detail"></div>',
      '<div data-notes="viewer"></div>',
      '<div data-hero-avatar="overlay"></div>',
      '<div class="pf-pve-overlay"></div>',
      '<div class="dm-overlay"></div>',
      '<div class="pf-search-overlay"></div>',
    ];
    for (const html of overlays) {
      const host = document.createElement('div');
      host.setAttribute('data-w22c-host', '1');
      host.innerHTML = html;
      document.body.appendChild(host);
      // Фокус на body (не на оверлее и не на поле): старый guard пропускал undo.
      (document.activeElement as HTMLElement | null)?.blur?.();
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      expect(getSnapshotsCount(), html).toBe(2);
      expect(age(), html).toBe(50);
      host.remove();
    }

    // Оверлеев в DOM нет — Ctrl+Z на body снова откатывает снимок.
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(getSnapshotsCount()).toBe(1);
    expect(age()).toBe(40);
  });

  it('defaultPrevented=true (undo уже обработан другим слоем) → undo профиля не срабатывает', () => {
    seedUndoHistory();
    render(<ProfileScreen_v2 initialSubTab="user" />);
    expect(getSnapshotsCount()).toBe(2);
    expect(age()).toBe(50);

    const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    ev.preventDefault();
    expect(ev.defaultPrevented).toBe(true);
    fireEvent(document.body, ev);
    expect(getSnapshotsCount()).toBe(2);
    expect(age()).toBe(50);

    // Контроль: без preventDefault то же событие откатывает снимок.
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(getSnapshotsCount()).toBe(1);
    expect(age()).toBe(40);
  });

  it('вне модалок Ctrl+Z и Meta+Z откатывают снимок, а без снимков ничего не ломают', () => {
    seedUndoHistory();
    render(<ProfileScreen_v2 initialSubTab="user" />);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(getSnapshotsCount()).toBe(1);
    expect(age()).toBe(40);
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true });
    expect(getSnapshotsCount()).toBe(0);
    expect(age()).toBe(30);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(getSnapshotsCount()).toBe(0);
    expect(age()).toBe(30);
    // Shift+Z (redo) не перехватывается.
    updateSection('personal', { age: 31 });
    pushSnapshot();
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(getSnapshotsCount()).toBe(1);
  });

  it('кнопка «Отменить» — type=button; ошибка записи при undo не роняет UI и не теряет снимок', () => {
    seedUndoHistory();
    const { container } = render(<ProfileScreen_v2 initialSubTab="user" />);
    const undo = container.querySelector('.pf-undo') as HTMLButtonElement;
    expect(undo).not.toBeNull();
    expect(undo.getAttribute('type')).toBe('button');

    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === 'he_profile_v2') throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      expect(() => fireEvent.click(undo)).not.toThrow();
      // undoLastSnapshot вернул false, снимок не был израсходован.
      expect(getSnapshotsCount()).toBe(2);
      expect(container.querySelector('.pf-undo')).not.toBeNull();
      expect(() => fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })).not.toThrow();
      expect(getSnapshotsCount()).toBe(2);
    } finally {
      spy.mockRestore();
    }
    fireEvent.click(container.querySelector('.pf-undo') as HTMLElement);
    expect(getSnapshotsCount()).toBe(1);
    expect(age()).toBe(40);
  });
});

describe('W22-C — ErrorBoundary: читаемый retry 44px и восстановление без reload', () => {
  it('стилизованная кнопка/сводка, onRetry и успешный remount после сбоя', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Реальный сбой держится до нажатия «Попробовать снова»: React в dev
    // повторяет рендер упавшего поддерева, поэтому одноразового throw мало.
    let broken = true;
    const Flaky = () => {
      if (broken) throw new Error('boom-tab');
      return <div data-testid="tab-recovered">восстановлено</div>;
    };
    const onRetry = vi.fn(() => {
      broken = false;
    });
    render(
      <ProfileErrorBoundary tabName="Дневники" onRetry={onRetry}>
        <Flaky />
      </ProfileErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Дневники');
    const retry = screen.getByRole('button', { name: 'Попробовать снова' }) as HTMLButtonElement;
    expect(retry.getAttribute('type')).toBe('button');
    expect(retry.style.minHeight).toBe('44px');
    expect(retry.style.minWidth).toBe('44px');
    const summary = alert.querySelector('summary') as HTMLElement;
    expect(parseFloat(summary.style.fontSize)).toBeGreaterThanOrEqual(11);
    expect(summary.style.minHeight).toBe('44px');
    const pre = alert.querySelector('pre') as HTMLElement;
    expect(parseFloat(pre.style.fontSize)).toBeGreaterThanOrEqual(11);

    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('tab-recovered')).toBeTruthy();

    const src = fs.readFileSync(
      path.join(ROOT, 'src', 'ui', 'screens', 'ProfileScreen_v2', 'ProfileScreen_v2.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/location\.reload\s*\(/);
    errSpy.mockRestore();
  });
});

describe('W22-C — focus-visible для полей профиля/инструментов поверх inline outline:none', () => {
  it('styles.css задаёт 2px акцентное кольцо с !important для полей в scoped-контейнерах и не ломает .pf-input', () => {
    const css = stylesCss();
    // Существующее правило .pf-input остаётся с тем же токеном.
    expect(css).toMatch(
      /\.pf-input:focus-visible\s*\{\s*outline:\s*2px solid var\(--profile-accent, var\(--accent, #34d399\)\);\s*outline-offset:\s*2px;\s*border-radius:\s*10px;/,
    );
    const rule =
      /\.profile-inner input:focus-visible,[\s\S]*?\.pf-search-overlay select:focus-visible\s*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    const body = rule?.[1] ?? '';
    expect(body).toMatch(/outline:\s*2px solid var\(--profile-accent, var\(--accent, #34d399\)\) !important/);
    expect(body).toMatch(/outline-offset:\s*2px !important/);
    expect(body).not.toMatch(/border-radius/);
    for (const scope of [
      '.profile-inner input:focus-visible',
      '.pf-inner textarea:focus-visible',
      '.tool-screen select:focus-visible',
      '.pf-pve-overlay input:focus-visible',
      '.dm-overlay input:focus-visible',
      '.pf-search-overlay input:focus-visible',
    ]) {
      expect(rule?.[0]).toContain(scope);
    }
    // В APK слой использует существующий токен --accent-rgb.
    const native = nativeCss();
    const nativeRule =
      /html\.app-native \.profile-inner input:focus-visible,[\s\S]*?\.pf-search-overlay select:focus-visible\s*\{([^}]*)\}/.exec(
        native,
      );
    expect(nativeRule).not.toBeNull();
    expect(nativeRule?.[1]).toMatch(/outline:\s*2px solid rgba\(var\(--accent-rgb\), 0\.7\) !important/);
    expect(nativeRule?.[1]).toMatch(/outline-offset:\s*2px !important/);
  });

  it('контраст фокуса и accent-ink по реальным токенам styles.css/styles-native.css (dark/light web + APK)', () => {
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const clean = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const blockVars = (css: string, selector: RegExp): Record<string, string> => {
      const src = clean(css);
      const m = selector.exec(src);
      if (!m) throw new Error(`blockVars: блок не найден (${selector})`);
      const open = src.indexOf('{', m.index);
      const close = src.indexOf('}', open);
      const out: Record<string, string> = {};
      for (const d of src.slice(open + 1, close).matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
        out[`--${d[1]}`] = d[2].trim();
      }
      return out;
    };
    // Все :root-блоки по порядку (поздние перекрывают ранние) — фактическая
    // тёмная база web/TG, включая THEME V2.
    const allRoots = (css: string): Record<string, string> => {
      const src = clean(css);
      const out: Record<string, string> = {};
      // Тёмная база THEME V2 скоуплена `:root:not([data-theme='light']):not([data-apk-theme='light'])`,
      // чтобы не перекрывать светлую тему; для тёмной базы учитываем и такой селектор.
      for (const m of src.matchAll(/(?:^|\})\s*:root(?::not\([^)]*\))*\s*\{([^}]*)\}/g)) {
        for (const d of m[1].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[`--${d[1]}`] = d[2].trim();
      }
      return out;
    };

    const web = stylesCss();
    const webDark = allRoots(web);
    const webLight = { ...webDark, ...blockVars(web, /\[data-theme='light'\]\s*\{/) };
    // Тёмная тема web/TG (THEME V2): фокус-кольцо ≥3:1, ink на акцентах ≥4.5:1.
    expect(webDark['--accent']).toBe('#c9f73a');
    expect(webDark['--accent-2']).toBe('#00e68a');
    expect(webDark['--accent-contrast']).toBe('#0a1a08');
    expect(ratio(webDark['--accent'], webDark['--bg'])).toBeGreaterThanOrEqual(3);
    expect(ratio(webDark['--accent-contrast'], webDark['--accent'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(webDark['--accent-contrast'], webDark['--accent-2'])).toBeGreaterThanOrEqual(4.5);
    // Реальная светлая тема web/TG: --accent #006b45, --accent-2 #005a3a,
    // --accent-contrast #ffffff (а не прежний #06281c с ~2.4:1).
    expect(webLight['--accent']).toBe('#006b45');
    expect(webLight['--accent-2']).toBe('#005a3a');
    expect(webLight['--accent-contrast']).toBe('#ffffff');
    expect(ratio(webLight['--accent'], webLight['--bg'])).toBeGreaterThanOrEqual(3);
    expect(ratio(webLight['--accent-contrast'], webLight['--accent'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(webLight['--accent-contrast'], webLight['--accent-2'])).toBeGreaterThanOrEqual(4.5);
    // Фолбэк --profile-accent (#34d399) из focus-visible: контраст к тёмному bg.
    expect(ratio('#34d399', webDark['--bg'])).toBeGreaterThanOrEqual(3);

    const native = nativeCss();
    const apkDark = blockVars(native, /html\.app-native\s*\{/);
    const apkLight = blockVars(native, /html\.app-native\[data-apk-theme='light'\]\s*\{/);
    expect(apkDark['--accent']).toBe('#c9f73a');
    expect(apkDark['--accent-contrast']).toBe('#0a1a08');
    expect(ratio(apkDark['--accent'], apkDark['--bg'])).toBeGreaterThanOrEqual(3);
    expect(ratio(apkDark['--accent-contrast'], apkDark['--accent'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(apkDark['--accent-contrast'], apkDark['--accent-2'])).toBeGreaterThanOrEqual(4.5);
    expect(apkLight['--accent']).toBe('#3a7300');
    expect(apkLight['--accent-contrast']).toBe('#ffffff');
    expect(ratio(apkLight['--accent'], apkLight['--bg'])).toBeGreaterThanOrEqual(3);
    expect(ratio(apkLight['--accent-contrast'], apkLight['--accent'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(apkLight['--accent-contrast'], apkLight['--accent-2'])).toBeGreaterThanOrEqual(4.5);
  });
});
