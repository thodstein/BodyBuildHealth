import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

/**
 * Desktop-сборка (Windows/Electron) не должна тянуть Telegram-скрипт из сети:
 * в Electron-приложении Telegram-контекста нет, а внешний скрипт мешает
 * офлайн-старту и CSP. В web/APK/iOS index.html не меняется.
 */
function desktopIndexPlugin() {
  return {
    name: 'he-desktop-index',
    transformIndexHtml(html: string) {
      if (process.env.VITE_APP_DESKTOP !== '1') return html;
      return html.replace(
        /[ \t]*<script[^>]*src="https:\/\/telegram\.org\/js\/telegram-web-app\.js"[^>]*><\/script>\r?\n?/i,
        '',
      );
    },
  };
}

export default defineConfig(({ command }) => ({
  base: './',
  // Метка сборки: меняется при каждом `npm run build` (для диагностики —
  // понять, какая именно сборка крутится). Сброс устаревшего OTA-бандла по
  // ней делать НЕЛЬЗЯ: она меняется и у самого бандла, поэтому каждый только
  // что применённый бандл откатывался бы при перезапуске. Решение — по
  // версиям APK vs бандла (src/core/live-update.ts).
  define: {
    __APP_BUILD__: JSON.stringify(Date.now()),
  },
  plugins: [
    react(),
    desktopIndexPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      disable: command === 'serve' || process.env.VITE_APP_DESKTOP === '1',
      // Авто-регистрация SW выключена всегда: единственный путь — явный
      // registerSW() из main.tsx (там гейты TG/web + OCR-рантайм).
      // Авто-инжект вшивался в dist в обход гейтов и вешал зелёный
      // PWA-баннер поверх hero в APK (волна 32).
      injectRegister: false,
      workbox: {
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\/api\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 300 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts' },
          },
          {
            // GAMX-A/U17/M: официальные таблицы лежат в public/gamx и грузятся только
            // при выборе возрастного варианта. В precache их не кладём, но после первого
            // использования кешируем на год (в APK файлы уже локальные).
            urlPattern: /\/gamx\/params-total-(?:age|u17|mas)-[^/]*\.json(?:\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gamx-age-tables',
              expiration: { maxEntries: 6, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
          {
            // 3D-анимация TalkToFit (биомеханика): клипы .bin, риги/оборудование .json/.bin, скин .jpg и
            // лицензии .md/.txt грузятся лениво и кешируются на год после первого открытия (в APK файлы уже
            // локальные). Правило обязано стоять ВЫШЕ общего images, иначе skins/male.jpg уедет в images.
            urlPattern: /\/biomechanics\/talktofit\/.*\.(?:bin|json|md|txt|jpg)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'biomechanics-talktofit',
              expiration: { maxEntries: 160, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 60, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
        ],
        // MediaPipe WASM (биомеханика, on-device CV) весит до ~18.4 МБ на файл
        // и не должен попадать в precache service worker (десятки МБ на установку
        // PWA). Исключаем его из precache, сохраняя прежний лимит 12 МБ.
        // Медиа упражнений (локальные public/exercise-media и опциональные внешние
        // паки, docs/EXERCISE-MEDIA-PACKS-2027-01-02.md) тоже вне precache: грузятся
        // лениво по требованию, иначе PWA/APK-бюджет §8.7 раздувается.
        globIgnores: ['mediapipe/wasm/**', 'exercise-media/**'],
        maximumFileSizeToCacheInBytes: 12000000,
      },
      manifest: {
        name: 'Health Engine',
        short_name: 'HealthEngine',
        description: 'Фармакология, Лабы, Риски, Нутриции',
        theme_color: '#0a1628',
        background_color: '#0a0a0f',
        display: 'standalone',
        icons: [
          {
            src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" rx="32" fill="%230a1628"/><text x="96" y="120" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="64" fill="%2300e68a">HE</text></svg>',
            sizes: '192x192',
            type: 'image/svg+xml',
          },
          {
            src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="64" fill="%230a1628"/><text x="256" y="310" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="160" fill="%2300e68a">HE</text></svg>',
            sizes: '512x512',
            type: 'image/svg+xml',
          },
        ],
      },
      devOptions: { enabled: true },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '~': path.resolve(__dirname, 'public'),
    },
  },
  optimizeDeps: {
    include: ['tesseract.js', 'pdfjs-dist'],
    // js-rich-body-highlighter ссылается на телесные WebP через new URL(...,
    // import.meta.url): в предсобранном .vite/deps пути к bodies/* ломаются
    // (dev отдаёт index.html вместо картинки). Пусть Vite отдаёт ESM пакета
    // напрямую — тогда ассеты резолвятся и в dev, и в build/APK.
    exclude: ['js-rich-body-highlighter'],
  },
  server: {
    port: 3000,
    open: true,
  },
  worker: {
    format: 'es',
  },
  build: {
    sourcemap: false,
    // APK ставится и на старые телефоны: дефолтный таргет vite
    // (baseline-widely-available = Chrome 107+) на древнем WebView даёт
    // SyntaxError всего бандла = вечная «Загрузка». es2019 (Chrome 63+)
    // парсится везде, где вообще живёт IndexedDB/WebView. TG/web — без
    // изменений поведения, бандл чуть толще.
    target: 'es2019',
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('chart.js') || id.includes('react-chartjs-2')) return 'chart-js';
          if (id.includes('pdf-lib')) return 'pdf';
          if (id.includes('Risk3DModel')) return 'risk-3d';
          if (id.includes('usda-foods')) return 'usda-foods';
          if (id.includes('pharma-database')) return 'pharma-db';
          // FOOD_DB (383 кБ) — отдельный чанк: его читают десятки модулей питания,
          // и без группы он уезжал целиком в recipe-db. nutrition-v2-data сюда
          // НЕ входит — его импортирует nutrition-v2.engine на старте.
          if (id.includes('nutrition-database')) return 'nutrition-db';
          // Данные БАДов НЕ группируем вручную: при ручной группе rollup
          // добавлял статический import этого чанка в entry, и старт тянул
          // весь каталог (2.5 МБ) в preload. Без группы rollup кладёт данные
          // в общий on-demand чанк (data-link/SupportScreen), а не в старт.
          // См. docs/UI-PERF-PASS-2026-11.md.
          // recipe-decompose — чистый слой (только core/nutrition-database): держим в
          // recipe-db чанке, а не в nutrition-plan, иначе цикл чанков
          // nutrition-plan → recipe-db → nutrition-plan даёт TDZ на старте APK.
          if (id.includes('recipe-decompose')) return 'recipe-db';
          if (id.includes('recipe-db')) return 'recipe-db';
          if (id.includes('symptom-solver.data')) return 'symptom-solver';
          if (id.includes('programs-data') || id.includes('training-methodology') || id.includes('lms-cycles'))
            return 'training-data';
          // Хранилище дневника питания — лист без зависимостей, его читает
          // widget-sync на старте. Без отдельного чанка старт приложения тянул
          // через него весь nutrition-ui (1.3 МБ) и nutrition-plan (3.5 МБ).
          if (/NutritionScreen_parts[\\/]diary-storage/.test(id)) return 'diary-storage';
          // Экраны больше НЕ группируем по папкам вручную: они и так грузятся
          // динамическим import() и получают собственный чанк. Ручные группы
          // (nutrition-plan/support-ui/...) заставляли rollup складывать туда
          // ещё и общие модули (React, core/*, engines/*), и старт приложения
          // тянул весь каталог БАДов и весь планировщик питания. См.
          // docs/UI-PERF-PASS-2026-11.md.
        },
      },
    },
  },
}));
