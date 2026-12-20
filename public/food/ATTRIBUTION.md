# Офлайн-шард продуктов `ru-top.json` — атрибуция

Файл `public/food/ru-top.json` генерируется скриптом `scripts/build-food-shard.mjs`
и содержит компактный индекс продуктов для офлайн-поиска в дневнике питания.

Источники:

- Внутренние каталоги BodyBuildHealth (`FOOD_DB`, `RU_RETAIL_FOODS`, `RU_CAFE_FOODS`,
  `RU_DELI_FOODS`, `FIBER_FOODS`) — собственные данные проекта.
- **Open Food Facts** (строки с `"source":"off"`, `"license":"ODbL-1.0"`), отфильтрованные по
  `countries_tags_en=russia` и `states_tags_en=nutrition-facts-completed`.
  База Open Food Facts распространяется под лицензией
  [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1.0/);
  отдельные элементы — под [Database Contents License (DBCL) 1.0](https://opendatacommons.org/licenses/dbcl/1.0/).
  Атрибуция: © Open Food Facts contributors, <https://world.openfoodfacts.org>.
  Изображения Open Food Facts в шард не включаются (CC-BY-SA не применяется к фактам КБЖУ,
  но при добавлении фото потребовалась бы отдельная атрибуция).

Данные КБЖУ в шарде — на 100 г/мл. Значения не являются медицинской рекомендацией;
перед сохранением в общую базу новые/непроверенные записи проходят валидацию
(`food-contribute`: EAN, диапазоны, Atwater) и модерацию.
