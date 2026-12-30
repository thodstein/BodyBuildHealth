# Студия диагностики — полный редизайн UI «Blackline Lab» (28.12.2026)

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** редизайн Blackline Lab выполнен; новый полный редизайн — MASTER-PLAN §5 (DG-серия).
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> **Статус:** выполнен · **Область:** оболочка «Студии диагностики» и все 6 направлений (ББ, ПЛ·Движение, ТА, Стронг, Арм, Армлифтинг)
> **Навыки:** `design-overhaul`, `diagnostic-studio`, `app-design-quality`, `ui-design`, `opencode-design-visual-direction`, `opencode-design-interface-craft`, `opencode-design-token-accessibility`
> **Проверки:** `npm run type-check`, 22 целевых vitest-файла (432 теста), `npm run verify:apk-design`, production Vite build, визуальный QA 390×844 / 1440×900 × dark/light/amoled.

---

## 1. Направление и сигнатура

**«Blackline Lab»** — приборная панель спортивной диагностики, а не «хаб калькуляторов».

- **Материал:** графитовые панели на токенах темы, тонкие линии, спокойная сетка, один акцент — lime темы (`var(--accent)`), без синих/фиолетовых градиентов и «стеклянных» пятен.
- **Сигнатура:** лабораторная шапка `.dl-hero` с калибровочными насечками, `LAB-01…06` на карточках направлений, `tabular-nums` в цифрах, компактная строка-крошка вместо второго большого hero.
- **Темы:** dark / light / amoled — только через токены (`--dl-*`, `--ds-*`), без сырого accent-hex в новых слоях.
- **Доступность:** цели ≥44px, видимый focus-ring, `aria-*`/`data-*` хуки сохранены, `prefers-reduced-motion`, 390px без горизонтального overflow.

## 2. Что изменено в структуре

1. **Оболочка студии:**
   - «Маршрут»: крупный hero с калибровочной линейкой, 6 этапов, 6 карточек направлений с `LAB-0N`, мета-строкой и спокойной CTA-кнопкой `.ds-btn--card`.
   - Режим направления: вместо второго большого hero — компактный `.ds-crumb` (назад в «Маршрут», eyebrow, название, счётчик модулей/этап), затем вкладки и рабочая область. На 390px мета уходит на свою строку, не перекрывается плавающими кнопками.
   - Типографика поднята: ключевые подписи ≥10px, заголовки крупнее, карточки этапов выше и читаемее.
2. **Единая лабораторная система `DiagnosticLab.css`:**
   - `.dl-hero`, `.dl-hero-top/icon/copy/side`, `.dl-eyebrow/.dl-title/.dl-desc`, `.dl-score`;
   - `.dl-chips/.dl-chip--accent/info/ok/warn/danger`, `.dl-callout--accent/warn/danger/ok`;
   - `.dl-tabs/.dl-tab` (`is-active`/`aria-pressed`), `.dl-panel`, `.dl-panel__head`, `.dl-kicker`, `.dl-panel-title/hint`;
   - `.dl-card`, `.dl-section-title`, `.dl-actionbar`, `.dl-btn--primary/soft/ghost/block`, `.dl-grid-2/3`;
   - общий скин полей ввода (44px, 13px, фокус) и локальные `--surface-1/2`, `--border-subtle` внутри `.ds-workspace`.
3. **Шесть направлений** переведены на единый язык (каждый — со своим scoped CSS-слоем под `.diag-studio .ds-workspace`):
   - **ББ:** `.dl-hero` + gauge + чипы + `bb-lab` чек-лист «Что делать дальше», панель вкладок, `.dl-panel` тела, футер-панель; подвкладки/контролы перекрашены через `bb-hub-lab.css`.
   - **ПЛ·Движение:** новый `.dl-hero` (`DiagnosticsHub`) + лабораторная шапка `LiftMasterCard`, сетка 12 движений как `.dl-tab`, поиск/быстрый старт/секции/экспорт в `.dl-panel/.dl-card`; убраны кислотные градиенты, 44px для BB-грануляра.
   - **ТА:** `.dl-hero` с score-кольцом, `.dl-tabs` с горизонтальным скроллом, `.dl-actionbar` с lime-primary, `.dl-panel` с kicker/title/hint для каждого модуля, итог/экспорт внизу.
   - **Стронг:** `.dl-hero`, `.dl-panel` вкладок, `.dl-section-title` в секциях, `corr-card`/аудит/мост/итог — лабораторные панели, старые синие шиты перекрыты scoped CSS.
   - **Арм:** `HubHead` переведён на `.dl-hero`, рабочая область (табы + tabpanel + следующий шаг) поднята сразу после hero/consent, consent — спокойный callout, «Как пользоваться» — details; дубль «БАЛАНС/баланс» убран.
   - **Армлифтинг:** `.dl-hero` + `.dl-chips` покрытия, `.ad-chip`-вкладки как lab-pill, consent/«Как пользоваться» как callout/details, итог/экспорт в `.dl-actionbar`; подписи полей/тайлов ≥10px.
4. **Совместимость:** все `data-bb`, `data-wl`, `data-sm`, `data-arm`, `data-lift`, `aria-*`, тексты, обработчики, `initialTab`, deep-link и ключи `localStorage` сохранены. `arm-design-system.tsx` и глобальные `arm-design*.css` не менялись — переопределения только внутри студии.
5. **Контраст в web-light/APK-light и z-index:** primary-кнопки используют градиент из тематических `var(--accent)`/`var(--accent-2)` (а не тёмный `--accent-gradient` из root), статусы `ok/info/warn/danger` — тематические `--ss-*` (в web-light и APK-light они темнее и проходят WCAG AA; legacy `--success/--ok/--info/--warning/--danger` внутри студии заалиасены на `--dl-*`), шит выбора ББ поднимает свой stacking context (`main:has(.bb-lab-select__backdrop)` и `.screen` → `z-index: 1300`) выше нижней навигации (`z-index: 100`).
6. **Ноль новых зависимостей** и сетевых вызовов.

## 3. Файлы

**Новые:**
- `src/ui/screens/TrainingScreen_parts/DiagnosticLab.css`
- `src/ui/screens/TrainingScreen_parts/bb-hub-lab.css`
- `src/ui/screens/TrainingScreen_parts/movement-diag-lab.css`
- `src/ui/screens/TrainingScreen_parts/wl-diag-lab.css`
- `src/ui/screens/TrainingScreen_parts/strongman-diag-lab.css`
- `src/ui/screens/TrainingScreen_parts/arm-diag-lab.css`
- `src/ui/screens/TrainingScreen_parts/__tests__/diagnostic-lab-redesign.test.ts`

**Изменены (наши файлы студии/хабов):**
- `DiagnosticStudioHub.tsx`, `DiagnosticStudio.css` — оболочка, `.ds-crumb`, overview, подключение `DiagnosticLab.css`;
- `src/styles-native.css` — APK-light: добавлены те же `--ss-*` токены, что в web-light (для контрастной семантики студии в APK);
- `BBDiagnosticsHub.tsx`, `bb-hub-weak-tab.tsx`, `bb-hub-screening-tab.tsx`, `bb-hub-exercise-tab.tsx`, `bb-hub-stimulus-tab.tsx`, `bb-hub-symmetry-tab.tsx`, `bb-hub-volume-tab.tsx`, `bb-hub-controls.tsx`, `bb-hub-next-actions-card.tsx`, `bb-hub-pose-card.tsx`;
- `DiagnosticsHub.tsx`, `LiftMasterCard.tsx`;
- `WLDiagnosticsHub.tsx`;
- `StrongmanDiagnosticsHub.tsx`;
- `ArmDiagnosticsHub.tsx`, `ArmliftingDiagnosticsHub.tsx`, `arm-hub-panels.tsx`, `arm-hub-tabs1.tsx`;
- `__tests__/strongman-diagnostics-corrective.test.tsx` — два source-guard теста старой синей палитры осознанно заменены на проверки Blackline Lab (`.dl-hero`, `.dl-tabs`, `.dl-panel`, scoped CSS, семантика); поведенческие проверки не удалены;
- `.opencode/skills/diagnostic-studio/SKILL.md` — раздел «Blackline Lab» и ловушки.

## 4. Визуальный QA: до / после

Замеры через Playwright: ширина `documentElement.scrollWidth - innerWidth`, число видимых кнопок `<44px`, число текстовых узлов с `font-size < 10px` внутри `[data-testid="diagnostic-studio"]`.

| Экран | До (dark, 1440 / 390) | После (dark/light/amoled, 1440 и 390) |
|---|---|---|
| Обзор «Маршрут» | overflow 0; `smallText` **69 / 69** | overflow 0; **tooSmall 0; smallText 0** |
| ББ | `smallText` 1 / 1; на 390 сломанный callout | 0 / 0 / 0 |
| ПЛ·Движение | `tooSmall` **20 / 20**, `smallText` 1 / 1 | 0 / 0 / 0 (включая BB-грануляр 44px) |
| ТА | `smallText` 1 / 1; сине-фиолетовый хаб | 0 / 0 / 0 |
| Стронг | `smallText` 1 / 1; `#0a1629`/синие градиенты | 0 / 0 / 0 |
| Арм | `smallText` 2 / 2, `tooSmall` 0 / **6** | 0 / 0 / 0 |
| Армлифтинг | `smallText` 1 / 1 | 0 / 0 / 0 |

Скриншоты (вне репозитория): `C:\Users\thods\AppData\Local\Temp\opencode\diag-redesign\` — `desktop-*`, `mobile-*` × `dark/light/amoled` для overview и всех 6 направлений; baseline — `...\diag-baseline\`.

## 5. Проверки

- `npm run type-check` — OK (tsgo, без ошибок).
- Целевой прогон (22 файла, включая studio/lab-redesign/все 6 направлений/навигацию) — **432/432 passed**.
- `npm run verify:apk-design` — `OK: all APK design markers in place`.
- Production Vite build — успешно (`✓ built in 1m 2s`), чанки `DiagnosticStudioHub-*.js` (~16.48 kB / gzip 5.93 kB), `DiagnosticStudioHub-*.css` (~24.52 kB / gzip 4.37 kB), `arm-diag-lab-*.css` (~32.09 kB / gzip 4.18 kB).
- Light-тема проверена по computed-style: primary-кнопки `linear-gradient(135deg, rgb(0,107,69), rgb(0,90,58))` + белый текст; `--ds-info=#1d4ed8`, `--dl-ok=#15803d`; в APK-light добавлены те же `--ss-*` (styles-native.css), legacy-переменные внутри `.ds-workspace` заалиасены. Шит ББ проверен в браузере: `screen z=1300`, `main z=1300`, `backdrop z=1200`, hit-test в точке «Готово» попадает в кнопку шита, а не в нижнюю навигацию (`nav z=100`).
- Prettier — новые файлы/тесты/доки/навык и `arm-hub-panels.tsx`/`DiagnosticsHub.tsx` clean; большие легаси-хабы не переформатировались (`git diff --numstat` по ним точечный).
- `git diff --check` по изменённым файлам — чисто; в новых файлах нет TODO/FIXME/console/debugger/заглушек.

## 6. Остаточные риски

- Часть старой inline-палитры в хабах перекрыта scoped CSS (включая селекторы по `style*='rgb(...)'`); при будущей замене inline-стилей на классы нужно синхронно чистить эти правила.
- `AdSheetSelect` (портал в `document.body`) вне `.ds-workspace` сохраняет базовый скин `arm-design.css` на токенах темы; в APK `styles-native-arm.css` может давать отличия в 2px по второстепенным размерам.
- Полноэкранный портал позы ББ (`data-bb="pose-stage"`) и `OrthoScreenCard` не перекрашивались (вне объёма редизайна, работают как раньше).
- Вне студии (прямой standalone-рендер хабов в тестах/старых путях) классы `.dl-*` не имеют scoped-стилей; в рабочем приложении все шесть направлений открываются только внутри `.diag-studio .ds-workspace`.
