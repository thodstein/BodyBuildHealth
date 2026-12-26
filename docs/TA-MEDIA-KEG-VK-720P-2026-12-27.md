# ТА/стронгмен медиа — волна 6: кега 720p (VK Video, WSM 2010, 27.12.2026)

**Закрывает остаток волны 5:** любительский вертикальный клип `keg_toss_odysee` (Odysee, 608×1080, 60 fps, запечённая красная подпись «Keg toss for conditioning») заменён на реальный конкурсный фрагмент WSM 2010 (Event 2: Keg Toss) в 720p.

## Источник и клип

| | |
| --- | --- |
| ref | `koklyaev_keg_toss_vk` |
| видео | VK Video `https://vkvideo.ru/video216800283_456242496` — «2010 Keg Toss- Mikhail Koklyaev - World's Strongest Man», загрузчик Gevorg Vardanyan |
| фрагмент | 56.0–65.05 с исходника (9.08 с): подъём кеги 24 кг и бросок через планку, включая полёт кеги над планкой WSM 2010 |
| файл | `clip/koklyaev_keg_toss_vk.mp4` — 1280×720 (16:9), H.264 High yuv420p, 25 fps, CRF 23, без звука, faststart, 2 972 094 Б (2.83 MiB) |
| постер | `clip/koklyaev_keg_toss_vk.webp` — 480×270 WebP q82, кадр 8.7 с (кега 24 кг над планкой), 3 764 Б |
| лицензия | `VK Video — Gevorg Vardanyan (лицензия не указана; личное использование, без звука; атрибуция сохранена)` |
| атрибуция | `VK Video: «2010 Keg Toss- Mikhail Koklyaev - World's Strongest Man» — Gevorg Vardanyan (VK Video) (реальный фрагмент 56.0–65.05 с, без звука; атрибуция сохранена)`; `sourceUrl` хранится только в `manifest.json` |
| логотипы | сохранены как в исходнике: WSM'10 в углу кадра, баннер WSM 2010 на фоне |

## Маппинг и пайплайн

- `keg_toss` — точно (не variant), `keg_over_bar` — точно (не variant: клип показывает именно бросок кеги через планку), `keg_load` — variant (база: подъём и бросок кеги через планку; note RU+EN).
- Удалены `clip/keg_toss_odysee.mp4|.webp` из `assets-src/exercise-media` и `clip/keg_toss_odysee.mp4` из `assets-src/exercise-catalog-media`; тот же 720p клип добавлен в каталог (`clip/koklyaev_keg_toss_vk.mp4`, `keg_toss`).
- `scripts/sync-exercise-media.mjs`: `CLIP_PLATFORMS` теперь `Rutube / VK Video / Internet Archive` (регулярка `vk.com|vkvideo.ru`, префикс атрибуции `VK Video:`); `sources.clip` и `policy` манифеста обновлены.
- `scripts/sync-exercise-catalog-media.mjs`: сообщение проверки обновлено; `src/data/exercise-catalog-media.ts` перегенерирован.
- Сгенерированные данные: `src/data/exercise-media-{manifest,map,bundle}.ts`, `src/data/exercise-catalog-media.ts`, оба `SHA256SUMS`.

## Проверки

| Проверка | Результат |
| --- | --- |
| `node scripts/build-exercise-media-data.mjs --check` | OK: 183 ассета, 121 упражнение; SHA256SUMS + 3 TS синхронны |
| `node scripts/sync-exercise-media.mjs --from-repo` / `--check` | OK: 121 упражнение (namnq 28 / brick 61 / clip 13 / talktofit 19), 91 уникальное видео, бандл 183 файла **32.12 MiB** (было 31.49 MiB, +0.63 MiB), внешних URL 0 |
| `node scripts/build-exercise-catalog-media-data.mjs` / `sync-exercise-catalog-media.mjs --from-repo` / `--check` | OK: 512 упражнений, 613 ассетов, 81.40 MiB |
| `npx vitest run` 4 файла медиа | **30 passed** (`exercise-media-manifest` 5, `exercise-catalog-media` 5, `ss-exercise-media-ui-2026-12-26` 11, `bb-exercise-media` 9) |
| `npm run type-check` | exit 0 |
| `npx prettier --check` изменённых файлов | clean |

## Что осталось / риски

- Клип — телевизионный реплей WSM 2010: исходник 480p-эры, на VK доступен в 720p-потоке (лёгкая мягкость кадра, логотип WSM'10 сохранён); это реальный конкурсный бросок кеги, не любительская съёмка с подписью.
- Лицензия площадки не указана — личное использование (решение пользователя 26.12.2026), атрибуция сохранена.
- Остальные `clip`-ограничения (IA 540p, Rutube 480p, 45 variant-назначений) не менялись.
