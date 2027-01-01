import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor-обёртка для APK.
 * Web-актив общий: webDir = dist (тот же билд, что уезжает в Telegram Mini App / Vercel).
 * Ничего платформозависимого в конфиге движка нет — отличия версий живут
 * в src/core/app-config.ts + src/core/native-bridge.ts.
 */
const config: CapacitorConfig = {
  appId: 'com.healthengine.app',
  appName: 'Health Engine',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      // v2 (Lumen Ledger): холодный старт не задерживаем, фон = --bg dark.
      launchShowDuration: 300,
      backgroundColor: '#0b0d11',
      showSpinner: false,
    },
    StatusBar: {
      style: 'dark',
      backgroundColor: '#0b0d11',
      // API 35+ принудительно edge-to-edge: контент идёт под системные бары,
      // отступы закрывают safe-area в styles-native(-pro).css. Стиль иконок
      // обеих панелей на старте задаёт SystemBars (см. plugins.SystemBars.style),
      // затем initNativeChrome(themeMetaColor(theme)) по выбранной теме APK.
      overlaysWebView: true,
    },
    Keyboard: {
      // WebView не схлопывается под клавиатуру (проблема известна по TG WebView).
      resize: 'body',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_default',
      iconColor: '#00e68a',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    LiveUpdate: {
      // Self-hosted OTA без облаков: бандлы тянем из GitHub Releases
      // (см. docs/NATIVE-APP.md §12). appId для self-hosted не нужен.
      // readyTimeout + ready() в main.tsx = авто-откат на встроенный dist,
      // если новый бандл не загрузился за 10с.
      readyTimeout: 10000,
      autoDeleteBundles: true,
    },
    SystemBars: {
      // Холодный старт — тёмная v2-база (#0b0d11): светлые иконки обоих баров
      // до первого JS-кадра; initNativeChrome затем ставит стиль по теме APK.
      style: 'DARK',
      // Capacitor 8.5.1 инжектит --safe-area-inset-* в WebView до появления
      // document.documentElement → "Cannot read properties of null (reading
      // 'style')" на каждом старте. Приложение использует env(safe-area-inset-*),
      // а не эти переменные, поэтому инъекцию отключаем.
      insetsHandling: 'disable',
    },
  },
};

export default config;
