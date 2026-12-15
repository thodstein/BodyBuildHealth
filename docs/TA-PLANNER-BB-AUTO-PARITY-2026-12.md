# Паритет ТА-планировщика с BB-Auto (анализ и план) — 2026-12-15

## 1. Метод и цифры

Сравнение `src/engines/strength-sport` + `src/ui/screens/strength-sport` с BB-Auto
(`src/engines/bb`, `TrainingScreen_parts/BbAutoConstructor.tsx` и его guard-тестами).

| Метрика | BB-Auto | ТА/стронг |
|---|---|---|
| Engine-модулей (.ts) | 154 | 143 |
| Engine-тестов (файлов) | 340 | 122 |
| UI-тестов TrainingScreen_parts (файлов) | 264 | 24 (в strength-sport) |
| Доков-аудитов | 27 (BB-AUTO-*, BB-*) | 3 (TA/SM-PLANNER-*, STRONG_TA_*) |
| APK-controls guard | `bb-auto-apk-controls.test.ts` | не было → добавлен `ss-apk-controls.test.ts` |

## 2. Найденные расхождения (баги/пробелы)

1. **Голый `<select>` в конструкторе ТА** — «Время сессий» (`StrengthSportConstructor.tsx`).
   В BB-Auto голые select/checkbox запрещены guard-ом: только kit-контролы (PopupSelect/
   BbRowSwitch/BbToggleChip, цели ≥44px). Исправлено: `StrengthPopupSelect label="Время сессий"`.
2. **Голый `<input type="checkbox">` в дневнике попыток** (`TaAuditCards.tsx`, 6 тумблеров
   opener/2-я/3-я). Исправлено: `ChipToggle` (role=button, `aria-pressed`, цель ~44px) с
   новым `ariaLabel`-пропом; `aria-label` сохранён для тестов и скринридеров.
3. **Нет APK-controls guard для ТА/стронга.** Добавлен `ss-apk-controls.test.ts`:
   запрет голых `<select>`/`type="checkbox"` во всех UI-файлах strength-sport, проверка
   kit-контролов, a11y-атрибутов, `BTN_SMALL.minHeight: 44` и `CHIP` (padding 11×18).
4. **Разрыв в объёме тестов.** BB-Auto: 340 engine-файлов и 264 UI-файла; SS: 122 и 24.
   По модулям покрытие плотное (122 engine-файла на 143 модуля; ключевые инварианты —
   `sets === workSets.length`, детерминизм, делод/тейпер, бюджет — покрыты), но
   fixture-heavy UI-тестов и wiring-guard'ов меньше. Это главный долг по «уровню BB-Auto».
5. **Wiring-guard конструктора.** BB-Auto держит guard на пост-обработку (`revalidateEditedPlan`,
   синк `workSets` при `adjustVolume`). У SS инвариант `workSets` теперь проверяется тестами
   движка, а проводка контролов — source-guard'ами (волна, фаза, категория, дневник,
   по-блочные цели, APK-controls); отдельного «полного» wiring-guard'а нет.

## 3. План (по приоритету)

Сделано в этом проходе:
- [x] P1: заменить голый `<select>` на PopupSelect, checkbox'ы — на ChipToggle (a11y-проп).
- [x] P1: добавить `ss-apk-controls.test.ts` (паритет APK-контролов).
- [x] P1: калькулятор дисков на штангу (IWF-оборудование) — `strength-sport-plates.engine.ts` + карточка старта (закрыт пробел против топ-приложений).
- [x] P2: по-попыточная модель (opener/2/3) и точный Beta-ДИ — закрыты ранее.

Остаётся (следующие итерации):
- [ ] P2: нарастить fixture-heavy UI-тесты и wiring-guard конструктора до плотности BB-Auto
  (смоук всех шагов + сквозной «профиль → план → сезон → экспорт» с моками хранилища).
- [ ] P2: отдельный a11y-guard по диалогам/поповерам (аналог `bb-a11y-dialogs.test.ts`).
- [ ] P3: видео-анализ и облако — вне планировщика (медиа/бэкенд); официальные таблицы очков
  федераций — открытых данных нет.
- [ ] P3: exceljs-XLS (сейчас HTML-XLS); APK-визуал новых контролов — нужен CI-APK.

## 4. Источники

- BB-Auto guard-файлы: `src/ui/screens/TrainingScreen_parts/__tests__/bb-auto-wiring.test.ts`,
  `bb-auto-apk-controls.test.ts`, `bb-auto-nav.test.ts`, `bb-a11y-dialogs.test.ts`.
- IWF TCRR 2025 — оборудование (гриф 20/15 кг, диски 25…0.5 кг, замки 2.5 кг) для калькулятора дисков.
- Внешний поиск в этой среде недоступен (EPMC abort, PubMed 429) — новых медицинских чисел не добавлялось.
