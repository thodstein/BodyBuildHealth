# ROM-ориентиры и реестр мышечных параметров (полное тело, итерация 15)

Два справочных реестра итерации 15. Оба — **источник с provenance**, не норматив, не порог скоринга;
движок активации/скоринга их пока не использует.

## 1. ROM-справочник — `src/data/biomechanics/full-body-rom-reference.json` + `src/engines/biomechanics/rom-reference.ts`

- Покрытие: **33 DOF из 65** (21 сустав каталога), **62 направления**, **18 источников** (DOI/PMID/PMCID).
  Непокрытые 32 DOF перечисляются в `ROM_REFERENCE_COVERAGE.uncoveredDofKeys`.
- API: `getDofRomReference(jointId, dofId)` (копия/`null`), `romReferenceSource(sourceId)`,
  `formatDofRomReference(ref, 'ru' | 'en')` (`—` при `null`), `DOF_ROM_REFERENCES`,
  `ROM_REFERENCE_COVERAGE = { totalDof: 65, coveredDof: 33, uncoveredDof: 32, coveredJointIds: 21, directionsTotal: 62, sourcesTotal: 18 }`,
  `ROM_REFERENCE_DISCLAIMER_RU/EN`.
- UI: колонка «ROM-ориентир» в таблице «Суставы» Motion Studio (`motion-rom-<JOINT>-<dof>`),
  `data-rom-covered="true|false"` на строке `motion-angle-*`, подсказка `motion-rom-hint`; title ячейки — дисклеймер.
- Модель direction: `valueDeg` (mean/median), `sdDeg`, `iqrDeg [lo,hi]`, `degRangeDeg [lo,hi]`,
  `activeDeg`/`passiveDeg`, `mode` ∈ `ACTIVE | PASSIVE | MIXED | UNSPECIFIED`, `sourceId`, `noteRu/En`.
- Источники (кратко): Moromizato 2016 (пассивная ROM, 78 молодых взрослых, крупные суставы и туловище),
  Indian J Plast Surg 2024 (пальцы, активная, n=195), Cureus 2022 (большой палец, median/IQR, n=137),
  van Loon 2026 (пронация/супинация, контрлатеральная сторона), Fan 2019 (лучевое/локтевое отклонение),
  Troke 2001 (поясница, 405 чел., возрастные диапазоны), Nakanishi 2024 (сегментарный латеральный наклон),
  J Phys Ther Sci 2024 (ротация грудного отдела), Wolan-Nieroda 2025 (Zebris, шея, n=61; альтернатива — гониометрия
  Farooq 2016 в note), Pérez-Fernández 2020 (CCFT, краниоцервикальное сгибание), Clin Radiol 2002 (атланто-аксиальная
  ротация, МРТ, n=28), Özkan 2024 (приведение плеча), Muaidi 2017 (ротация колена, прибор KRKD — с оговоркой),
  Goto 2009 (подтаранная инверсия/эверсия, МРТ-кинематика, n=4).
- Честные границы: методики и выборки различаются (например, шея: Zebris vs гониометр — расхождение 1.5–2×;
  Troke vs Moromizato для туловища); часть значений — median/IQR или диапазоны, а не mean±SD; для `van Loon 2026`
  контрлатеральная сторона пациентов — не популяционная норма; subtalar/knee rotation — инструментальные измерения.
- Не покрыто (нет проверенных OA-чисел): ВНЧС, рёберно-позвоночные, крестцово-подвздошное, лонное сочленение,
  ключично-грудинный/акромиально-ключичный/лопаточно-грудной, надколенниково-бедренный, межберцовые,
  средний предплюсны/TMT/MTP/TOE_IP, противопоставление CMC и разгибание/отведение MCP большого пальца,
  произвольное сгибание/разгибание и отдельный латеральный наклон грудного отдела, латеральный наклон и
  разгибание краниоцервикального сочленения.

## 2. Реестр мышечных параметров proposed-пучков — `src/data/biomechanics/full-body-muscle-sources.json` + `src/engines/biomechanics/muscle-source-registry.ts`

- Покрытие: **58 из 73** proposed-пучков (`SOURCED`), **15 `NOT_FOUND`**, **289 значений**, **14 источников**.
  `byMetric`: `PCSA_CM2 63`, `FMAX_N 70`, `OPTIMAL_FIBER_LENGTH_M 77`, `PENNATION_RAD 51`,
  `MOMENT_ARM_MM 20`, `VOLUME_CM3 4`, `FASCICLE_LENGTH_M 4`.
- API: `MUSCLE_SOURCE_BUNDLES` (73 в порядке `full-body-muscles.json`), `MUSCLE_SOURCE_BY_BUNDLE`,
  `MUSCLE_SOURCE_SOURCES`, `MUSCLE_SOURCE_COVERAGE` (`sourcedBundles: 58`, `notFoundBundles: 15`,
  `notFoundBundleIds`, `valuesTotal: 289`, `byMetric`), `muscleSourceForBundle(id)`, `muscleSourceValues(id, metric)`,
  `muscleSourceCitation(sourceId)` (все читатели возвращают копии).
- `NOT_FOUND` (15): `masseter`, `temporalis`, `rectus_abdominis`, `transversus_abdominis`, `quadratus_lumborum`,
  `multifidus`, `rotatores`, `intercostales`, `diaphragm`, `iliocostalis_lumborum`, `longissimus_thoracis`,
  `thenar_intrinsic`, `hypothenar_intrinsic`, `pelvic_floor`, `intrinsic_foot`.
- Provenance (каждое значение — `sourceId` + `muscleName`/`note`):
  - OpenSim `.osim` (скачаны и распарсены в temp, в репо не лежат): `RajagopalLaiUhlrich2023` (бедро/голень, 80 мышц),
    `Hamner2010` (добавляет `quad_fem`, `gem`, `pect`, `per_tert`, `extobl`, `intobl`), `MoBL-ARMS` (плечо/предплечье/кисть, 50),
    `gait2392` и `wrist.osim` — только для фиксации конфликтов (в values не смешаны);
  - `OpenSim-DSEM` (`TDSEM_AddMuscles.m`): PCSA-суммы групп плечевого пояса/руки (supraspinatus 6.21, infraspinatus 14.32,
    subscapularis 14.31, teres minor 4.97, teres major 6.08, rhomboid lumped 4.34, levator scapulae 1.92,
    pectoralis minor 3.07, serratus anterior 9.47, coracobrachialis 4.63, brachioradialis 1.64, supinator 8.38,
    pronator quadratus 4.70, pronator teres 6.51, trapezius 13.77+1.44, deltoid 28.02+5.05);
  - статьи (PMC full text): Charles 2019 (in-vivo DTI PCSA/Lopt нижней конечности), Zhang 2024 (вращательная манжета:
    PCSA/fascicle/pennation/moment arm, n=20), Ruggiero 2016 (n=1 кадавр 104 лет: глубокие ротаторы бедра, plantaris и др.),
    Goislard de Monsabert 2018 (n=1, предплечье), Synek 2019 (Chao 1989, кисть/пальцы), Roos 2020 (шея, Fmax),
    De La Paz 2023 (шея + subclavius, 4 популяции), Lee 2015 (moment arms пальцев, index).
- Разрешённые конфликты: для `FMAX_N` одного пучка — ровно один `sourceId` (тест); расхождения моделей
  (wrist.osim vs MoBL-ARMS 1.6–8×; Hamner vs Rajagopal) записаны в `notes`; компартменты (gluteus_minimus ×3,
  iliopsoas iliacus+psoas, FDS/FDP/EDC per-finger) не суммируются; lumped `ercspn` не разбит на
  iliocostalis/longissimus; DSEM lumped rhomboid не присвоен раздельным rhomboid_major/minor.
- Честные границы: moment arms из `.osim` без OpenSim runtime не извлечены (только статьи — 20 значений);
  PCSA нигде не лежит в `.osim` (вычисление из Fmax требует фиксированного σ и не делалось); Ruggiero/Goislard — n=1;
  DSEM/Roos — модельные значения; реестр не подключён к активации/скорингу (следующий шаг, потребует выбора σ и
  валидации влияния на оценки).
