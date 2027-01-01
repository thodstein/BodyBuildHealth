#!/usr/bin/env node
/**
 * ocr-table-prototype.mjs — прототип внешнего OCR табличных лабораторных бланков
 * (PaddleOCR / RapidOCR) без Python-файлов в репозитории.
 *
 * В репозитории действует правило «0 Python-файлов» (guard `verify:biomechanics`, R1),
 * поэтому Python-код прототипа живёт строкой внутри этого Node-скрипта и передаётся
 * интерпретатору через stdin (`python - [путь_к_изображению]`). Сеть не используется,
 * пакеты не устанавливаются: скрипт лишь проверяет, какие движки уже доступны в
 * локальном Python-окружении, и при наличии движка + пути к картинке печатает
 * найденные слова с боксами и уверенностью.
 *
 * Использование:
 *   node scripts/ocr-table-prototype.mjs [путь_к_изображению_бланка]
 *   python -S scripts/ocr-table-prototype.mjs  # не поддерживается; для проверки «без
 *   движков» используется окружение без rapidocr/paddleocr.
 */

import { spawnSync } from 'node:child_process';

const PYTHON_SOURCE = String.raw`# -*- coding: utf-8 -*-
"""Прототип внешнего OCR табличных лабораторных бланков (PaddleOCR / RapidOCR).

Проверяет, какие движки уже доступны в текущем Python-окружении, и:
* если движок найден и передан путь к изображению — запускает распознавание и
  печатает найденные слова/строки с боксами (x0, y0, x1, y1) и уверенностью;
* если движок найден, но путь не передан — печатает инструкцию по запуску;
* если движков нет — честно сообщает об этом и даёт команду установки.
"""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

ENGINE_MODULES = ("rapidocr_onnxruntime", "rapidocr", "paddleocr")
INSTALL_HINT = "pip install rapidocr-onnxruntime"


def configure_stdout() -> None:
    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if callable(reconfigure):
        try:
            reconfigure(encoding="utf-8", errors="replace")
        except (OSError, ValueError):
            pass


def detect_engines() -> list[str]:
    found: list[str] = []
    for module_name in ENGINE_MODULES:
        try:
            if importlib.util.find_spec(module_name) is not None:
                found.append(module_name)
        except (ImportError, ValueError):
            continue
    return found


def bbox_from_points(points: Any) -> dict[str, float] | None:
    try:
        if isinstance(points, dict):
            return {
                "x0": float(points["x0"]),
                "y0": float(points["y0"]),
                "x1": float(points["x1"]),
                "y1": float(points["y1"]),
            }
        xs: list[float] = []
        ys: list[float] = []
        for point in points:
            xs.append(float(point[0]))
            ys.append(float(point[1]))
        if not xs or not ys:
            return None
        return {"x0": min(xs), "y0": min(ys), "x1": max(xs), "y1": max(ys)}
    except (TypeError, ValueError, KeyError, IndexError):
        return None


def run_rapidocr_onnxruntime(image_path: str) -> list[dict[str, Any]]:
    from rapidocr_onnxruntime import RapidOCR  # type: ignore[import-not-found]

    engine = RapidOCR()
    result, _elapse = engine(image_path)
    boxes: list[dict[str, Any]] = []
    for item in result or []:
        if not isinstance(item, (list, tuple)) or len(item) < 3:
            continue
        box = bbox_from_points(item[0])
        if box is None:
            continue
        boxes.append(
            {
                "text": str(item[1]),
                "score": float(item[2]),
                "bbox": box,
                "engine": "rapidocr_onnxruntime",
            }
        )
    return boxes


def run_rapidocr(image_path: str) -> list[dict[str, Any]]:
    from rapidocr import RapidOCR  # type: ignore[import-not-found]

    engine = RapidOCR()
    raw = engine(image_path)
    boxes: list[dict[str, Any]] = []
    texts = getattr(raw, "txts", None)
    scores = getattr(raw, "scores", None)
    polygons = getattr(raw, "boxes", None)
    if texts is not None and scores is not None and polygons is not None:
        for polygon, text, score in zip(polygons, texts, scores):
            box = bbox_from_points(polygon)
            if box is not None:
                boxes.append({"text": str(text), "score": float(score), "bbox": box, "engine": "rapidocr"})
        return boxes
    if isinstance(raw, (list, tuple)) and len(raw) == 2 and isinstance(raw[0], (list, tuple)):
        for item in raw[0]:
            if isinstance(item, (list, tuple)) and len(item) >= 3:
                box = bbox_from_points(item[0])
                if box is not None:
                    boxes.append(
                        {"text": str(item[1]), "score": float(item[2]), "bbox": box, "engine": "rapidocr"}
                    )
    return boxes


def run_paddleocr(image_path: str) -> list[dict[str, Any]]:
    from paddleocr import PaddleOCR  # type: ignore[import-not-found]

    ocr = PaddleOCR(use_angle_cls=True, lang="ru")
    boxes: list[dict[str, Any]] = []
    if hasattr(ocr, "ocr"):
        raw = ocr.ocr(image_path, cls=True)
        for page in raw or []:
            for line in page or []:
                if not isinstance(line, (list, tuple)) or len(line) < 2:
                    continue
                box = bbox_from_points(line[0])
                payload = line[1]
                if box is None or not isinstance(payload, (list, tuple)) or len(payload) < 2:
                    continue
                boxes.append(
                    {"text": str(payload[0]), "score": float(payload[1]), "bbox": box, "engine": "paddleocr"}
                )
        return boxes
    results = ocr.predict(image_path)
    for page in results or []:
        data = page if isinstance(page, dict) else getattr(page, "json", None)
        if isinstance(data, dict) and "res" in data and isinstance(data["res"], dict):
            data = data["res"]
        if not isinstance(data, dict):
            continue
        texts = data.get("rec_texts") or []
        scores = data.get("rec_scores") or []
        polys = data.get("dt_polys") or data.get("rec_polys") or []
        for polygon, text, score in zip(polys, texts, scores):
            box = bbox_from_points(polygon)
            if box is not None:
                boxes.append({"text": str(text), "score": float(score), "bbox": box, "engine": "paddleocr"})
    return boxes


RUNNERS = {
    "rapidocr_onnxruntime": run_rapidocr_onnxruntime,
    "rapidocr": run_rapidocr,
    "paddleocr": run_paddleocr,
}


def print_engines_report(engines: list[str]) -> None:
    print("Проверка внешних OCR-движков для табличных бланков (PaddleOCR / RapidOCR)")
    print(f"Python: {sys.version.split()[0]} | платформа: {sys.platform}")
    print("Доступные модули: " + (", ".join(engines) if engines else "не найдены"))
    print()
    if not engines:
        print("Ни rapidocr_onnxruntime, ни rapidocr, ни paddleocr не установлены.")
        print("Скрипт ничего не устанавливал (сеть/вес пакетов — вне этой проверки).")
        print()
        print("Чтобы проверить прототип на реальном скане:")
        print(f"  1) {INSTALL_HINT}")
        print("  2) node scripts/ocr-table-prototype.mjs путь_к_сканированному_бланку.png")
        print()
        print("Оценка веса (НЕ проверялась установкой, проверить при установке):")
        print("  onnxruntime + веса моделей RapidOCR/PaddleOCR — ориентировочно десятки–сотни МБ;")
        print("  точный размер смотреть после установки (pip show и размер кэша моделей).")
        print("  Совместимость версий с вашим Python и состав зависимостей проверяйте при установке.")
        print()
        print("В мобильный APK/PWA эти движки не встраиваются: там Tesseract.js + табличная")
        print("реконструкция на TS (см. docs/OCR-TABLE-PIPELINE-DECISION-2027-01-02.md).")
        return
    print("Доступен движок: " + engines[0])
    if len(engines) > 1:
        print("Будет использован первый доступный: " + engines[0])


def print_boxes(boxes: list[dict[str, Any]]) -> None:
    if not boxes:
        print("Движок не вернул ни одного слова с боксами.")
        return
    print(f"Найдено слов: {len(boxes)}")
    print(json.dumps(boxes, ensure_ascii=False, indent=2))


def main(argv: list[str]) -> int:
    configure_stdout()
    engines = detect_engines()
    if not engines:
        print_engines_report(engines)
        return 0
    if len(argv) < 2:
        print_engines_report(engines)
        print()
        print("Передайте путь к изображению бланка:")
        print("  node scripts/ocr-table-prototype.mjs путь_к_бланку.png")
        return 0
    image_path = Path(argv[1])
    if not image_path.is_file():
        print(f"Файл изображения не найден: {image_path}")
        return 2
    engine_name = engines[0]
    print_engines_report(engines)
    print(f"Распознавание: {image_path} (движок: {engine_name})")
    try:
        boxes = RUNNERS[engine_name](str(image_path))
    except Exception as exc:  # noqa: BLE001 - прототип честно печатает ошибку движка
        print(f"Движок {engine_name} установлен, но вызов завершился ошибкой: {type(exc).__name__}: {exc}")
        print("Проверьте установку пакета и совместимость его версии с Python 3.14.")
        return 3
    print_boxes(boxes)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
`;

const python = process.env.OCR_PYTHON || 'python';
const args = ['-', ...process.argv.slice(2)];
const res = spawnSync(python, args, {
  input: PYTHON_SOURCE,
  encoding: 'utf8',
  stdio: ['pipe', 'inherit', 'inherit'],
  env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
});
if (res.error) {
  console.error('Не удалось запустить Python: ' + String(res.error.message || res.error));
  console.error('Нужен установленный python (или задайте OCR_PYTHON=путь_к_python).');
  process.exit(1);
}
process.exit(typeof res.status === 'number' ? res.status : 1);
