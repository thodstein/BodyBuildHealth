# Основной каталог тренировок — волна 4: проверка Gaurav4123/gymapp (Ironbook), 26.12.2026 19:30

## Проверка репозитория https://github.com/Gaurav4123/gymapp (Ironbook)

- **Лицензия MIT**, TypeScript/PWA, 82 МБ (tree ~161 МБ), 2★, push 2026-12-25.
- «681 exercises in 3D, works offline»: `public/data/clips/<slug>-male.bin` (681 клип), `public/posters/<slug>.webp`
  (681 постер), `public/data/rigs|skins|equipment`, `src/player/*` (свой Three.js-плеер `.bin`),
  `src/data/catalog.json` (681 запись: id, name, muscles, mistakes, frames, gear), `guides.json` (подсказки),
  `public/data/LICENSE.txt`. Формат клипов `.bin` + риг — тот же, что у TalkToFit 3D.
- **Вывод: источник ≈ TalkToFit-библиотека (дубль уже использованного)** — в каталоге нет олимпийских вариантов
  (deficit/pause/high-hang/tall snatch, snatch balance, block clean и т.п.), стронгмена (sandbag/keg/shield/
  husafell/conan/circus) и мобилити (couch/pancake stretch), т.е. он **не закрывает оставшиеся 156** упражнений.
  Как отдельный источник не подключаем; можно держать как резервное зеркало/альтернативный плеер для TalkToFit-клипов.

## Brick 13 (недокачано)

- На 19:30 26.12 `brickgym.app/media/ex/*` всё ещё троттлит: 20 КБ за 15 с на соединение (~1.3 КБ/с);
  кандидаты и скрипт докачки без изменений: `%TEMP%\opencode\catalog-expand\brick-accepted.json`,
  `brick-dl-parallel.mjs` (докачивать при нормальной сети: 13 упражнений, 13 файлов — `curl_21s`, `chinup_weighted`,
  `situp_weighted`, `clap_pushup`, `hollow_rock`, `ring_pullup`, `cable_tricep_kickback`, `band_tricep`,
  `front_lever_tuck*`, `l_sit_rings*`, `ring_fly*`, `tricep_extension_bar*`, `lat_pulldown_mag*`).

## Итог

- Покрытие без изменений: **512 / 681** (бандл 613 файлов, 80.75 MiB), check OK, тесты 14/14.
- Оставшиеся 156: новых проверенных источников контента в этой волне не найдено (TalkToFit/Brick/namnq/LibreFit
  проверены; Ironbook — дубль TalkToFit). Нужны: реальные фрагменты Rutube/Odysee/Internet Archive под
  олимпийские варианты/стронгмен, либо новые 3D-библиотеки; альтернатива — GymVisual 180×180 GIF (низкое качество).
