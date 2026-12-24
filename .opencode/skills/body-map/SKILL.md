---
name: Body Map (карта мышц и модель тела)
description: Когда и как делать карту мышц/модель тела: js-rich-body-highlighter, маппинг MuscleKey, стиль, доступность, APK/офлайн, тесты
---

# Body Map (карта мышц / модель тела)

Используй этот навык для любых задач «карта тела», «карта мышц», heatmap мышц, силуэт front/back, визуализация подходов по мышцам, шаринг-карточка с телом, а также если просят «модель бодибилдера» в дневнике/итогах/аналитике.

## Стек (уже установлен)

- `js-rich-body-highlighter@0.1.1` (MIT, React wrapper, ~30 КБ gzip JS, 8 WebP-иллюстраций ~0.67 МБ всего; видимая ~64–106 КБ). Пакет в `package.json`; при повторной установке: `npm install js-rich-body-highlighter@0.1.1`.
- React 18, Vite, TypeScript. Плагины визуальной работы уже стоят: `opencode-design-system@1.1.0` (скиллы `opencode-design-visual-direction`, `opencode-design-interface-craft`, `opencode-design-token-accessibility`, тулы `design_system.preview/analyze/screen_spec`), `@frontendxlab/opencode-visual-inspector@1.5.1`, глобальные `frontend-design`, `no-slop-ui`, `a11y-debugging`, `chrome-devtools`, `playwright-cli`. Дополнительные OpenCode-плагины для карты тела не нужны.
- `three@0.160` уже есть в проекте, но 3D-стек для карты по умолчанию НЕ подключаем (см. «Альтернативы»).

## API (проверено по `node_modules/js-rich-body-highlighter/dist/*.d.ts`)

```tsx
import { MuscleMap } from 'js-rich-body-highlighter/react';

<MuscleMap
  gender="male" // 'male' | 'female', default 'male'
  view="front" // 'front' | 'back'
  theme="dark" // 'light' | 'dark' — выбирай под тему приложения
  width="100%" // number | string, default '100%'
  highlights={[{ group: 'chest', intensity: 72, color: accent }]}
  color="#ff0000" // глобальный цвет highlight, если не задан в элементе
  blendMode="multiply" // default 'multiply' — цвет «ложится» в рельеф мышц (3D-эффект)
  hoverHighlight
  onMuscleClick={(m) => setSelected(m.group)} // m: { id, group, name }
/>;
```

- `highlights`: `{ group?, id?, intensity: 0..100, color? }[]`; `group` зажигает все маски группы в текущем поле;`id` — одну маску; дубликаты схлопываются по max intensity. Группы: `chest, shoulders, biceps, triceps, forearms, abs, obliques, upper_back, lats, lower_back, glutes, quads, hamstrings, calves`.
- Ядро без React: `import { MuscleMap, MUSCLE_GROUPS, MUSCLES, getMuscles } from 'js-rich-body-highlighter'` (36 масок в дефолтном реестре — male/female × front/back).
- Свои картинки/маски: `bodySrc?: string | { front?, back? }` и `registry?: MuscleDefinition[]` (viewBox исходника 1365×2048 px = 0 0 361.16 541.87; кастомные пути трассировать в этом viewBox). `npm run check` не требуется, но `npm run build` должен успешно эмитить webp-ассеты.

## Маппинг канонических `MuscleKey` → группы библиотеки

Канон: `src/engines/workout-summary.engine.ts` (`MuscleKey`, `MUSCLE_LABELS`, `MUSCLE_COLORS`). Маппинг держать в одной чистой функции-адаптере (например, `src/engines/body-map.engine.ts`), покрыть юнит-тестами:

| MuscleKey                            | Группы библиотеки                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| chest                                | chest                                                                           |
| back                                 | upper_back, lats, lower_back (все три — одна интенсивность)                     |
| shoulders                            | shoulders                                                                       |
| biceps / triceps / forearms          | biceps / triceps / forearms                                                     |
| core                                 | abs, obliques                                                                   |
| quads / hamstrings / glutes / calves | одноимённые                                                                     |
| traps                                | upper_back (отдельной маски нет; при merge брать max/сумму по правилу адаптера) |
| arms                                 | biceps, triceps, forearms                                                       |
| legs                                 | quads, hamstrings, glutes, calves                                               |
| fullbody, other                      | на карту не выводить, показать в легенде/таблице «Прочее»                       |

- Интенсивность 0–100 считать из реальных подходов/неделю (те же `buildWorkoutSummary`/`volumeAdvice`, неделя с понедельника, локальные ISO-даты), нормируя к ориентирам (MEV/MRV) или к максимуму периода; нет данных — нейтральное тело + «нет данных», не выдуманные нули/цвета.
- Цвета брать из токенов/канона (не hex-литералы в разметке); если библиотеке нужен конкретный цвет — резолвить токен в JS или брать `MUSCLE_COLORS`/статусные цвета из движка.

## «Красивая модель бодибилдера» — визуальное направление

- Основа красоты — детализированная иллюстрация + `mix-blend-mode: multiply` (не плоские полигоны). Для тёмной темы APK: `theme="dark"`, карточка-«арена» с мягким радиальным светом, тонкой рамкой и акцентом `var(--accent)`; для светлой — `theme="light"`, светлый фон и контурная тень. Не перекрашивать тело целиком.
- Front и back — рядом на десктопе/широкой карточке, на 390px — переключатель `front/back` (две кнопки ≥44px) или горизонтальный свайп; сохранять пропорции (не растягивать `width/height` вручную).
- Вокруг модели: легенда «мышца · подходы/нед · статус» (ниже MEV / норма / выше MRV), селектор периода, цифры `tabular-nums`. Hover/тап — подсветка группы и краткая сводка, но не единственный способ узнать значение.
- Учитывать `gender` из профиля (male/female), не угадывать; при отсутствии пола — male по умолчанию и явный переключатель не обязателен, если продукт не просит.

## Доступность (обязательно)

- У SVG библиотеки нет ARIA/клавиатуры: клики только pointer. Поэтому визуал помечай как декоративный (`aria-hidden` на обёртке или `role="img" + aria-label`) и дублируй доступной легендой/таблицей: кнопки-строки мышц (≥44×44px), keyboard focus, `aria-pressed`, текст статуса (не только цвет), таблица «мышца — подходы — ориентир — статус».
- Контраст текста AA; `prefers-reduced-motion` для любых анимаций; тап по мелким маскам на теле не считать основным способом выбора.

## Офлайн, APK, производительность

- **Ловушка Vite dev (проверено 2026-12-20):** если оставить пакет в `optimizeDeps` (предсборка `.vite/deps`), `new URL('./bodies/*.webp', import.meta.url)` резолвится в `/node_modules/.vite/deps/bodies/...` и Vite отдаёт `index.html` (200 `text/html`) вместо WebP — модель пустая. В `vite.config.ts` обязательно `optimizeDeps.exclude: ['js-rich-body-highlighter']`; тогда dev отдаёт `/node_modules/js-rich-body-highlighter/dist/bodies/*.webp` (`image/webp`), а `npm run build` должен эмитить webp в `dist/assets` (проверять фактически).
- Библиотека использует `new URL('./bodies/<...>.webp', import.meta.url)`: Vite эмитит 8 webp как отдельные ассеты, в рантайме грузится только видимая (~64–106 КБ). Никаких CDN; всё работает офлайн в APK WebView.
- Тяжёлые расчёты/агрегации — в `useMemo`/движке, не в рендере; при необходимости лениво грузить компонент (`React.lazy`) или рендерить карту только на открытой вкладке «Итоги».
- Проверить `npm run build` (ассеты в `dist/assets`) и в APK WebView: загрузку webp и `mix-blend-mode`; на слабых устройствах не держать одновременно две большие карточки с телом без нужды.

## Тесты и ловушки

- `MuscleMap` создаёт SVG в `useEffect`: `renderToStaticMarkup` даст только пустую обёртку — для компонента использовать `@testing-library/react` `render` (jsdom), а статическую легенду/таблицу можно проверять `renderToStaticMarkup`.
- Тестировать: маппинг всех `MuscleKey` (включая `fullbody/other` → без масок), расчёт интенсивности (нет данных → без highlight; клип 0..100), число масок/групп для male/female × front/back, `onMuscleClick` возвращает `group/id`, пустое состояние, отсутствие выдуманных цифр.
- Визуальный QA: 390×844 и 1440×900, light/dark, male/female, front/back; проверить загрузку картинок, отсутствие layout shift/overflow, консоль; `design_system.analyze/check` для токенов и `design_system.preview` для показательного HTML.
- Лицензия MIT: не удалять `LICENSE` пакета; при копировании иллюстраций/реестра в `public/`/репозиторий — сохранить копирайт/MIT-уведомление; чужие картинки из приложений-конкурентов не брать.

## Альтернативы (проверены, по умолчанию НЕ ставить)

- `react-body-highlighter` (MIT) — плоские SVG-полигоны, проще выглядит; годится только как запасной вариант/референс.
- `body-muscles` (Apache-2.0, 70+ регионов) — техническая анатомическая карта, много мелких зон; сложнее мапить и менее «бодибилдерская» визуально.
- `open-anatomy-3d` — полноценное 3D-анатомическое тело (skin/skeleton/muscles/organs; ~7.6 и 8.1 МБ GLB, ~1 млн треугольников на тело, CC BY 4.0 с обязательной атрибуцией BodyParts3D/MakeHuman, React 18 требует R3F 8 + drei 9). Тяжёлое для APK, поза анатомическая, а не бодибилдер; подключать только по явному запросу 3D, self-host моделей через `modelUrls` и с `ATTRIBUTION`.
- Кастомная «модель бодибилдера»: `bodySrc` + собственный `registry` путей в том же viewBox; не подменять иллюстрацию без перетрассировки масок.
