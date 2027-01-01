'use strict';

/**
 * windows-shell-multiwindow.test.cjs — чистые хелперы мультиокна (D-13/D-20):
 * реестр живых окон, рассылка событий, фон/системная тема overlay.
 */

const shell = require('../windows-shell.cjs');

function makeWindow(options = {}) {
  const sent = [];
  const win = {
    id: options.id || 1,
    sent,
    isDestroyed: () => options.destroyed === true,
    webContents: {
      isDestroyed: () => options.wcDestroyed === true,
      send: (channel, payload) => {
        if (options.throwSend === true) throw new Error('send failed');
        sent.push([channel, payload]);
      },
    },
  };
  return win;
}

describe('windows-shell: тема окна и системная тема (D-20)', () => {
  it('windowBackgroundForTheme возвращает фон под тему', () => {
    expect(shell.windowBackgroundForTheme('dark')).toBe('#080d16');
    expect(shell.windowBackgroundForTheme('light')).toBe('#f3f5f8');
    expect(shell.windowBackgroundForTheme('amoled')).toBe('#000000');
    expect(shell.windowBackgroundForTheme('unknown')).toBe('#080d16');
    expect(shell.windowBackgroundForTheme(null)).toBe('#080d16');
  });

  it('resolveSystemWindowTheme пересчитывает тему только для режима system', () => {
    expect(shell.resolveSystemWindowTheme('system', true)).toBe('dark');
    expect(shell.resolveSystemWindowTheme('system', false)).toBe('light');
    expect(shell.resolveSystemWindowTheme('manual', true)).toBeNull();
    expect(shell.resolveSystemWindowTheme(null, false)).toBeNull();
  });
});

describe('windows-shell: реестр окон и рассылка (D-13)', () => {
  it('liveWindows объединяет main + вторичные, пропускает уничтоженные и дубли', () => {
    const main = makeWindow({ id: 1 });
    const a = makeWindow({ id: 2 });
    const b = makeWindow({ id: 3 });
    const destroyed = makeWindow({ id: 4, destroyed: true });
    const secondary = new Set([a, destroyed, b, a]);
    expect(shell.liveWindows(main, secondary)).toEqual([main, a, b]);
    expect(shell.liveWindows(null, [a])).toEqual([a]);
    expect(shell.liveWindows(main, null)).toEqual([main]);
    expect(shell.isWindowAlive(main)).toBe(true);
    expect(shell.isWindowAlive(destroyed)).toBe(false);
    expect(shell.isWindowAlive(null)).toBe(false);
  });

  it('sendToWindow/broadcastToWindows доставляют события и переживают ошибки окон', () => {
    const main = makeWindow({ id: 1 });
    const ok = makeWindow({ id: 2 });
    const broken = makeWindow({ id: 3, throwSend: true });
    const destroyedWc = makeWindow({ id: 4, wcDestroyed: true });
    const destroyed = makeWindow({ id: 5, destroyed: true });

    expect(shell.sendToWindow(main, 'he:update-status', { phase: 'ready' })).toBe(true);
    expect(main.sent).toEqual([['he:update-status', { phase: 'ready' }]]);
    expect(shell.sendToWindow(broken, 'he:lock-now')).toBe(false);
    expect(shell.sendToWindow(destroyedWc, 'he:lock-now')).toBe(false);
    expect(shell.sendToWindow(destroyed, 'he:lock-now')).toBe(false);

    const delivered = shell.broadcastToWindows(main, new Set([ok, broken, destroyed]), 'he:desktop-command', 'palette');
    expect(delivered).toBe(2);
    expect(ok.sent).toEqual([['he:desktop-command', 'palette']]);
    expect(shell.sendToWindow(main, '', 'x')).toBe(false);
  });

  it('titleBarOverlayForTheme сохраняет контракт палитры', () => {
    const dark = shell.titleBarOverlayForTheme('dark');
    expect(dark).toEqual({ color: '#080d16', symbolColor: '#e8eff8', height: 48 });
    const light = shell.titleBarOverlayForTheme('light');
    expect(light).toEqual({ color: '#f3f5f8', symbolColor: '#1b2430', height: 48 });
  });
});
