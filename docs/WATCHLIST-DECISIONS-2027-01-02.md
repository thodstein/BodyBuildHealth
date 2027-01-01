# Watchlist и иконки (D-24, D-32) — решения и проверка

Дата: 2027-01-02. Волна 31 (доноры D-C). Документ фиксирует решения по «watchlist»-пунктам
MASTER-PLAN §3.4 (D-32) и статус по иконкам (D-24).

## D-32 — Watchlist (не сейчас)

Проверено по `package.json` (dependencies 36 / devDependencies 26) на 02.01.2027: ни один из
пунктов watchlist в зависимости **не добавлен**.

| Пункт | Решение | Обоснование / факт проверки |
|---|---|---|
| `uPlot` | не берём | графики тянет `chart.js ^4.5.1` (уже в зависимостях); второй лёгкий график-стек не нужен |
| `opencap-core` | вне объёма | относится к `src/engines/biomechanics/**` (frozen, отдельное окно биомеханики) |
| `Dexie` / `idb` / `localForage` | не берём | собственный `src/core/db.ts` + localStorage-слои движков; обёртки IndexedDB не нужны |
| `llama.cpp` / `transformers.js` | справочно | локальный RAG (D-29) сделан детерминированным BM25-поиском по своим данным, модель не требуется |
| `recharts` | не берём | второй график-стек рядом с `chart.js` не тянем |
| `lucide` / `lucide-react` | не берём | см. D-24 ниже — свой набор иконок |

Проверка зависимостей (факт): `lucide`, `uplot`, `opencap-core`, `dexie`, `idb`, `localforage`,
`recharts`, `llama`, `transformers.js`, `onxxruntime`/`onnxruntime` — отсутствуют в
`package.json` (grep по именам).

## D-24 — Иконки: собственный SVG-набор

- Зависимость `lucide`/`lucide-react` в `package.json` отсутствует; упоминаний `lucide` в
  `src/ui/native/NativeIcons.tsx` и `src/ui/kit/Icon.tsx` нет.
- `src/ui/native/NativeIcons.tsx` — собственный набор `NATIVE_ICON_PATHS` (84 пути, больше
  исходных 64) + `NATIVE_ICON_NAMES`/`NativeIcon`.
- `src/ui/kit/Icon.tsx` — обёртка `Icon` поверх набора (тонкая, без внешних зависимостей).
- Вывод: пункт D-24 выполнен в UI-волнах (набор расширен до 84 иконок, lucide не тянулся);
  дополнительных изменений в этой волне не требуется.

## Риски

- При добавлении новых иконок придерживаться `NativeIcons.tsx` (не тянуть `lucide`).
- Watchlist пересмотреть только при реальной потребности (например, тяжёлые графики >10k
  точек → `uPlot`; локальный LLM → `transformers.js`) с отдельным решением по весу APK.
