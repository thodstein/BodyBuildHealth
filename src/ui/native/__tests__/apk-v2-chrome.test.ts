/**
 * apk-v2-chrome.test.ts — сторожа A-05 (нативный chrome APK под Lumen Ledger v2)
 * и A-25 (Telegram SDK только для Telegram, boot-watchdog в палитре v2).
 */
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const indexHtml = read('index.html');
const inlineScripts = () => [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

function xml(doc: string): Document {
  const parsed = new DOMParser().parseFromString(doc, 'application/xml');
  expect(parsed.getElementsByTagName('parsererror').length, 'XML parse error').toBe(0);
  return parsed;
}

function runTelegramLoader(env: {
  cap?: unknown;
  proto?: string;
  hash?: string;
  search?: string;
  ua?: string;
  proxy?: boolean;
  desktop?: boolean;
}) {
  const code = inlineScripts().find((s) => s.includes('telegram-web-app.js') && s.includes('createElement'));
  expect(code, 'telegram loader script').toBeTruthy();
  const appended: Array<{ tagName: string; async?: boolean; src?: string; attrs: Record<string, string> }> = [];
  const fakeWindow: Record<string, unknown> = {
    Capacitor: env.cap,
    location: { protocol: env.proto ?? 'https:', hash: env.hash ?? '', search: env.search ?? '' },
  };
  if (env.proxy) fakeWindow.TelegramWebviewProxy = {};
  if (env.desktop) fakeWindow.heDesktop = { isDesktop: true };
  const fakeDocument = {
    createElement: (tag: string) => ({
      tagName: tag,
      attrs: {} as Record<string, string>,
      setAttribute(k: string, v: string) {
        this.attrs[k] = v;
      },
    }),
    head: { appendChild: (el: (typeof appended)[number]) => appended.push(el) },
    documentElement: { appendChild: (el: (typeof appended)[number]) => appended.push(el) },
  };
  const fakeNavigator = {
    userAgent:
      env.ua ?? 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
  };
  new Function('window', 'document', 'navigator', 'location', code!)(
    fakeWindow,
    fakeDocument,
    fakeNavigator,
    fakeWindow.location,
  );
  return appended;
}

function runWatchdog(theme: 'dark' | 'light' | 'amoled') {
  const code = inlineScripts().find((s) => s.includes('he-boot-watchdog') && s.includes('armWatchdog'));
  expect(code, 'watchdog script').toBeTruthy();
  let timerCb: (() => void) | null = null;
  const attrs: Record<string, string> = theme === 'dark' ? {} : { 'data-apk-theme': theme };
  const appended: Array<{ id: string; style: { cssText: string }; innerHTML: string; attrs: Record<string, string> }> =
    [];
  const fakeWindow: Record<string, unknown> = { __bootErrors: [], __bootLog: [], addEventListener: () => {} };
  const fakeDocument = {
    documentElement: { getAttribute: (k: string) => attrs[k] ?? null },
    body: {
      appendChild: (el: (typeof appended)[number]) => {
        appended.push(el);
      },
    },
    createElement: () => ({
      id: '',
      tagName: 'DIV',
      style: { cssText: '' },
      innerHTML: '',
      attrs: {} as Record<string, string>,
      setAttribute(k: string, v: string) {
        this.attrs[k] = v;
      },
    }),
    getElementById: () => null,
  };
  const fakeNavigator = { userAgent: 'Mozilla/5.0 Test', onLine: true };
  new Function('window', 'document', 'navigator', 'setTimeout', 'clearTimeout', 'location', 'indexedDB', code!)(
    fakeWindow,
    fakeDocument,
    fakeNavigator,
    (fn: () => void) => {
      timerCb = fn;
      return 1;
    },
    () => {},
    { reload: () => {} },
    { deleteDatabase: () => {} },
  );
  expect(timerCb, 'watchdog timer armed').not.toBeNull();
  timerCb!();
  expect(appended.length, 'watchdog box mounted').toBe(1);
  return appended[0];
}

describe('A-05: единый источник цветов v2 (capacitor.config, Android res, pro CSS)', () => {
  it('capacitor.config: Splash/StatusBar = #0b0d11, SystemBars DARK на холодном старте', async () => {
    const { default: config } = await import('../../../../capacitor.config');
    const plugins = config.plugins as Record<string, Record<string, unknown>>;
    expect(plugins.SplashScreen?.backgroundColor).toBe('#0b0d11');
    expect(plugins.StatusBar?.backgroundColor).toBe('#0b0d11');
    expect(plugins.StatusBar?.style).toBe('dark');
    expect(plugins.SystemBars?.style).toBe('DARK');
    expect(plugins.SystemBars?.insetsHandling).toBe('disable');
  });

  it('colors.xml: палитра v2, без pro_navy/pro_navy_deep', () => {
    const doc = xml(read('android/app/src/main/res/values/colors.xml'));
    const colors: Record<string, string> = {};
    for (const c of Array.from(doc.getElementsByTagName('color'))) {
      colors[c.getAttribute('name') || ''] = (c.textContent || '').trim().toUpperCase();
    }
    expect(colors.v2_bg).toBe('#0B0D11');
    expect(colors.v2_bg_light).toBe('#F3F1EC');
    expect(colors.v2_bg_amoled).toBe('#000000');
    expect(colors.v2_accent).toBe('#C9F73A');
    expect(colors.colorPrimary).toBe('#0B0D11');
    expect(colors.colorPrimaryDark).toBe('#0B0D11');
    expect(colors.pro_navy).toBeUndefined();
    expect(colors.pro_navy_deep).toBeUndefined();
    expect(read('android/app/src/main/res/values/colors.xml')).not.toMatch(/pro_navy/);
  });

  it('styles.xml: AppTheme/NoActionBar/Launch на v2, сплэш с отдельным vector-glyph', () => {
    const stylesText = read('android/app/src/main/res/values/styles.xml');
    expect(stylesText).not.toContain('pro_navy');
    expect(stylesText).not.toContain('Theme.AppCompat.Light.DarkActionBar');
    const doc = xml(stylesText);
    const style = (name: string) => {
      const el = Array.from(doc.getElementsByTagName('style')).find((s) => s.getAttribute('name') === name);
      expect(el, `style ${name}`).toBeTruthy();
      const items: Record<string, string> = {};
      for (const it of Array.from(el!.getElementsByTagName('item'))) {
        items[it.getAttribute('name') || ''] = (it.textContent || '').trim();
      }
      return { parent: el!.getAttribute('parent') || '', items };
    };
    const app = style('AppTheme');
    expect(app.parent).toBe('Theme.AppCompat.DayNight.NoActionBar');
    const noBar = style('AppTheme.NoActionBar');
    expect(noBar.items['android:statusBarColor']).toBe('@color/v2_bg');
    expect(noBar.items['android:navigationBarColor']).toBe('@color/v2_bg');
    expect(noBar.items['android:windowLightStatusBar']).toBe('false');
    expect(noBar.items['android:windowLightNavigationBar']).toBe('false');

    const launch = style('AppTheme.NoActionBarLaunch');
    expect(launch.items['windowSplashScreenBackground']).toBe('@color/v2_bg');
    expect(launch.items['windowSplashScreenAnimatedIcon']).toBe('@drawable/splash_glyph');
    expect(launch.items['windowSplashScreenAnimatedIcon']).not.toContain('mipmap/ic_launcher');
    expect(launch.items.windowSplashScreenIconBackgroundColor).toBeUndefined();
    expect(launch.items['android:background']).toBe('@drawable/splash');

    // Все ссылки @color/@drawable из styles.xml разрешаются в ресурсы.
    const colorsDoc = xml(read('android/app/src/main/res/values/colors.xml'));
    const colorNames = new Set(Array.from(colorsDoc.getElementsByTagName('color')).map((c) => c.getAttribute('name')));
    colorNames.add('ic_launcher_background');
    for (const m of stylesText.matchAll(/@color\/([A-Za-z0-9_]+)/g)) {
      expect(colorNames.has(m[1]), `@color/${m[1]}`).toBe(true);
    }
    for (const m of stylesText.matchAll(/@drawable\/([A-Za-z0-9_]+)/g)) {
      expect(
        fs.existsSync(path.join(root, `android/app/src/main/res/drawable/${m[1]}.xml`)) ||
          fs.existsSync(path.join(root, `android/app/src/main/res/drawable/${m[1]}.png`)),
        `@drawable/${m[1]}`,
      ).toBe(true);
    }
  });

  it('сплэш Android 8–11: белые splash.png удалены, splash.xml рисует --bg + glyph', () => {
    const res = path.join(root, 'android/app/src/main/res');
    const pngs: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name === 'splash.png') pngs.push(p);
      }
    };
    walk(res);
    expect(pngs).toEqual([]);
    const splash = xml(read('android/app/src/main/res/drawable/splash.xml'));
    expect(splash.getElementsByTagName('item').length).toBeGreaterThanOrEqual(2);
    const splashText = read('android/app/src/main/res/drawable/splash.xml');
    expect(splashText).toContain('@color/v2_bg');
    expect(splashText).toContain('@drawable/splash_glyph');
    const glyph = xml(read('android/app/src/main/res/drawable/splash_glyph.xml'));
    expect(glyph.getElementsByTagName('vector').length).toBe(1);
    expect(read('android/app/src/main/res/drawable/splash_glyph.xml')).toContain('#C9F73A');
    expect(read('android/app/src/main/res/values/ic_launcher_background.xml')).toContain('#0B0D11');
  });

  it('styles-native-pro.css: body background = var(--bg), без legacy navy #050b16', () => {
    const css = read('src/styles-native-pro.css');
    expect(css).not.toContain('#050b16');
    expect(css).toMatch(/html\.app-native body\s*\{\s*background-color:\s*var\(--bg\);/);
  });

  it('main.tsx: initNativeChrome получает тему из getApkTheme()/themeMetaColor()', () => {
    const main = read('src/main.tsx');
    expect(main).toMatch(/import\s*\{[^}]*getApkTheme[^}]*themeMetaColor[^}]*\}\s*from\s*'\.\/ui\/native\/appearance'/);
    expect(main).toMatch(
      /initNativeChrome\(\s*themeMetaColor\(apkTheme\)\s*,\s*apkTheme === 'light' \? 'light' : 'dark'\s*\)/,
    );
  });
});

describe('A-25: Telegram SDK только для Telegram + boot-watchdog в палитре v2', () => {
  it('index.html статически не грузит telegram-web-app.js и не содержит navy/эмодзи', () => {
    expect(indexHtml).not.toMatch(/<script[^>]+src=["']https?:\/\/telegram\.org\/js\/telegram-web-app\.js/);
    expect(indexHtml).toContain("s.src = 'https://telegram.org/js/telegram-web-app.js'");
    // meta theme-color под v2 dark.
    expect(indexHtml).toMatch(/<meta\s+name="theme-color"\s+content="#0b0d11"/);
    // v2 цвета в boot-заглушке/спиннере.
    expect(indexHtml).toContain('#0b0d11');
    expect(indexHtml).toContain('#f3f1ec');
    expect(indexHtml).toContain('#000');
    expect(indexHtml).toContain('#c9f73a');
    expect(indexHtml).toContain('#366b00');
    for (const legacy of ['#050b16', '#eef2f6', '#c8f560', '#007aff', '#0a0a0f', '#2a2a2a']) {
      expect(indexHtml, legacy).not.toContain(legacy);
    }
    expect(indexHtml).not.toMatch(/\p{Extended_Pictographic}/u);
    // Контракт boot-скрипта (APK-гард) сохранён.
    expect(indexHtml).toContain('he_apk_theme_v1');
    expect(indexHtml).toContain('he_apk_accent_v1');
    expect(indexHtml).toContain('he_apk_system_hex_v1');
    expect(indexHtml).toContain("html[data-boot-theme='light']");
    expect(indexHtml).toContain('--boot-spin');
    expect(indexHtml).toContain('/^#[0-9a-fA-F]{6}$/');
  });

  it('Telegram SDK не подключается в APK/desktop/web, подключается только в Telegram', () => {
    // APK: Capacitor native (даже если UA похож на Telegram) — запроса нет.
    expect(
      runTelegramLoader({
        cap: { isNativePlatform: () => true },
        ua: 'Mozilla/5.0 Telegram-Android/10.0',
        hash: '#tgWebAppData=x',
      }),
    ).toEqual([]);
    expect(runTelegramLoader({ proto: 'capacitor:', hash: '#tgWebAppData=x' })).toEqual([]);
    expect(runTelegramLoader({ proto: 'file:' })).toEqual([]);
    expect(runTelegramLoader({ desktop: true })).toEqual([]);
    expect(runTelegramLoader({})).toEqual([]);

    // Telegram: hash tgWebAppData / UA Telegram / TelegramWebviewProxy.
    for (const env of [
      { hash: '#tgWebAppData=query_id%3D1&tgWebAppVersion=8.0' },
      { ua: 'Mozilla/5.0 (Linux; Android 14) Telegram-Android/10.12' },
      { proxy: true },
    ]) {
      const out = runTelegramLoader(env);
      expect(out.length, JSON.stringify(env)).toBe(1);
      expect(out[0].src).toBe('https://telegram.org/js/telegram-web-app.js');
      expect(out[0].async).toBe(true);
      expect(out[0].attrs['data-telegram-web-app']).toBe('true');
    }
  });

  it('boot-watchdog: палитра v2 в dark/light/amoled, без #007aff и эмодзи', () => {
    const dark = runWatchdog('dark');
    expect(dark.attrs.role).toBe('alert');
    expect(dark.style.cssText).toContain('#0b0d11');
    expect(dark.innerHTML).toContain('#c9f73a');
    expect(dark.innerHTML).not.toMatch(/#007aff|#0a0a0f|#2a2a2a/i);
    expect(dark.innerHTML).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(dark.innerHTML).toContain('Перезагрузить');
    expect(dark.innerHTML).toContain('Сбросить данные');
    expect(dark.innerHTML).toContain('Диагностика');

    const light = runWatchdog('light');
    expect(light.style.cssText).toContain('#f3f1ec');
    expect(light.innerHTML).toContain('#366b00');
    expect(light.innerHTML).not.toMatch(/\p{Extended_Pictographic}/u);

    const amoled = runWatchdog('amoled');
    expect(amoled.style.cssText).toContain('#000000');
    expect(amoled.innerHTML).toContain('#c9f73a');
  });
});
