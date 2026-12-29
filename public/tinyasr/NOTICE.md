# tinyasr (offline speech recognition for Windows dictation)

Встроенный офлайн-распознаватель речи для диктовки Windows-версии Health Engine.

- Источник: <https://github.com/dkaraush/tinyasr> (коммит `8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0`).
- Модели: <https://huggingface.co/TelegramMessenger/TinyASR> (те же файлы лежат в `models/` репозитория).
- Лицензия: GNU GPL v3.0 or later (`LICENSE`) с дополнительным разрешением для магазинов приложений
  (`LICENSE-EXCEPTION.md`); Silero VAD — MIT. Файлы скопированы без изменений; исходники доступны по ссылке выше.
- Ассеты в этой папке:
  - `tinyasr.wasm`, `tinyasr-relaxed.wasm` — WebAssembly-сборка движка (single-thread, relaxed SIMD — если поддерживается браузером/Electron);
  - `en-ru-uk.tzf.gz` — квантованная INT4-модель (английский, русский, украинский, ~33,4 МБ gzip);
  - `silero_vad.onnx.gz` — VAD-модель Silero (MIT, ~1,9 МБ gzip);
  - `tinyasr-worker.js` — небольшой Web Worker-адаптер (производная от `web/index.html` демо, та же лицензия GPL-3.0-or-later);
  - `LICENSE`, `LICENSE-EXCEPTION.md` — тексты лицензий.
- SHA-256 скачанных файлов:
  - `en-ru-uk.tzf.gz`: `5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53`
  - `silero_vad.onnx.gz`: `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13`
  - `tinyasr-relaxed.wasm`: `02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d`
  - `tinyasr.wasm`: `feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7`
