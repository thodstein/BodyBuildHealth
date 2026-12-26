// risk-verification.engine.ts — перечень анализов для верификации рисков
// по механизм-ориентированной модели (6 систем, 28 механизмов).
// Каталог маркеров повторяет таблицу T4 движка risk-engine-tz-spec (пороги m_i=1/2/3)
// и якорные пороги clinicalFloorsForLabs — единый источник для UI-списка «Анализы».
import { TZ_MECH_LABELS, TZ_SYSTEM_LABELS, TZ_SYSTEM_ICONS } from '../data/support-db';
import { canonicalLabValues } from './lab-code-bridge';
import {
  LFT_ULN, LFT_STAGE_ULN, GGT_ULN, GGT_STAGE_ULN,
  HCT_STEPS, HGB_STEPS, RBC_STEPS, UA_STAGE_ULN,
  // Проход 207: ступени магния — константа резолвера норм, а не вторая копия чисел.
  MG_DEFICIT_STEPS,
  BILIRUBIN_FLAG_STEPS, CREATININE_STEPS, FERRITIN_STEPS, FT_STEPS, PRL_STEPS, PROTEINURIA_STEPS,
  NT_PROBNP_STEPS, E2_MALE_BAND, FEMALE_E2_STEPS, FEMALE_HORMONE_ULN_READ,
} from './lab-norms.engine';

export type VerifDirection = 'high' | 'low';

export interface VerifMarker {
  code: string;
  name: string;
  unit: string;
  direction: VerifDirection;
  thresholds: [number, number, number];
  /** Женские пороги m_i=1/2/3 (женская физиология: HCT/HGB/RBC, ALT/AST/GGT ULN 31, TT/FT как HIGH и т.д.). */
  femaleThresholds?: [number, number, number];
  /** Женское направление (для маркеров-«перевёртышей»: TT/FT у женщин высокий = вирилизация). */
  femaleDirection?: VerifDirection;
}

export interface VerifFloor {
  code: string;
  /** `>` нужен там, где категория гайдлайна строгая (UACR A3 — выше 300 мг/г, проход 207). */
  op: '>=' | '>' | '<=' | '<';
  value: number;
  label: string;
  risk: number;
  /** Женский порог пола (Endocrine/WADA): напр. HCT 48/52 вместо 51/54, АЛТ/АСТ 62/93 вместо 80/200. */
  femaleValue?: number;
  femaleLabel?: string;
  /** Якорь показывается только женщинам (напр. TT > 6 — вирилизация). */
  femaleOnly?: boolean;
}

export interface VerifMechanism {
  id: string;
  weight: number;
  markers: VerifMarker[];
  note?: string;
}

export interface VerifSystem {
  id: string;
  name: string;
  icon: string;
  color: string;
  mechanisms: VerifMechanism[];
  floors: VerifFloor[];
}

// ── Каталог маркеров (T4) — пороги m_i: 1/2/3 ──

/**
 * Ступени HCT/HGB/RBC — из резолвера (`HCT_STEPS`/`HGB_STEPS`/`RBC_STEPS`), один
 * ряд на маркер для этого каталога и главной модели. Раньше здесь жили три
 * собственных HCT-ряда (`[48,51,54]`/`[44,48,52]` в cv4/hem1 и `[50,54,58]`/`[46,50,54]`
 * в cv5): «верх нормы», «эритроцитоз» и «флеботомия» были перемешаны, и HCT 50
 * давал разный статус в сердце и в крови. Проход 126 убрал последние копии.
 */

const M = (
  code: string,
  name: string,
  unit: string,
  direction: VerifDirection,
  thresholds: [number, number, number],
  female?: { thresholds: [number, number, number]; direction?: VerifDirection },
): VerifMarker =>
  ({ code, name, unit, direction, thresholds, ...(female ? { femaleThresholds: female.thresholds, femaleDirection: female.direction } : {}) });

/** Пороги маркера с учётом пола (женские ветки — иначе мужские; отсутствие sex = мужской путь). */
export function markerThresholds(m: VerifMarker, sex?: 'male' | 'female'): [number, number, number] {
  return sex === 'female' && m.femaleThresholds ? m.femaleThresholds : m.thresholds;
}
export function markerDirection(m: VerifMarker, sex?: 'male' | 'female'): VerifDirection {
  return sex === 'female' && m.femaleDirection ? m.femaleDirection : m.direction;
}

// Проход 169: коды маркеров — канон склада (`UCUM_MAP`, парсеры, `normalizeFlatLabs`):
// `CHOL`, `CREATININE`, `UA`, `EGFR`, `DHEA_S`, `TNF_ALPHA`, свободные `FT3`/`FT4`.
// Прежние имена модели (`TC`, `CREAT`, `URIC`, `eGFR`, `DHEAS`, `TNFA`) и старые
// снапшоты приводятся тем же мостом (`labAliasMap` → `canonicalLabValues`).
// Иначе строка «есть маркер» не находила значение склада: анализ есть, вклада нет.
export const VERIFICATION_SYSTEMS: VerifSystem[] = [
  {
    id: 'cardio', name: TZ_SYSTEM_LABELS.cardio, icon: TZ_SYSTEM_ICONS.cardio, color: '#ef4444',
    mechanisms: [
      { id: 'cv1', weight: 0.8, markers: [
        M('NT_PROBNP', 'NT-proBNP', 'пг/мл', 'high', [NT_PROBNP_STEPS[0], NT_PROBNP_STEPS[1], NT_PROBNP_STEPS[2]]),
        M('CK', 'КФК (креатинкиназа)', 'Ед/л', 'high', [200, 500, 1000]),
      ] },
      { id: 'cv2', weight: 1.0, markers: [
        M('LDL', 'ЛПНП', 'ммоль/л', 'high', [2.6, 3.4, 4.9]),
        M('HDL', 'ЛПВП', 'ммоль/л', 'low', [1.5, 1.0, 0.8]),
        M('TG', 'Триглицериды', 'ммоль/л', 'high', [1.7, 2.3, 5.6]),
        M('CHOL', 'Холестерин общий', 'ммоль/л', 'high', [5.0, 6.2, 7.5]),
      ] },
      { id: 'cv3', weight: 0.7, markers: [
        M('NA', 'Натрий', 'ммоль/л', 'high', [145, 148, 155]),
      ] },
      { id: 'cv4', weight: 1.0, markers: [
        M('HCT', 'Гематокрит', '%', 'high', HCT_STEPS.male, { thresholds: HCT_STEPS.female }),
        M('D_DIMER', 'D-димер', 'мг/л', 'high', [0.5, 1.0, 2.0]),
        M('FIBRINOGEN', 'Фибриноген', 'г/л', 'high', [4.0, 5.0, 6.0]),
        M('PLT', 'Тромбоциты', '10⁹/л', 'high', [400, 500, 600]),
      ] },
      { id: 'cv5', weight: 0.7, markers: [
        M('K', 'Калий', 'ммоль/л', 'low', [3.5, 3.0, 2.5]),
        M('HCT', 'Гематокрит', '%', 'high', HCT_STEPS.male, { thresholds: HCT_STEPS.female }),
      ] },
    ],
    floors: [
      { code: 'LDL', op: '>=', value: 4.9, label: 'ЛПНП ≥ 4.9 ммоль/л — дислипидемия (порог статинов)', risk: 50 },
      { code: 'LDL', op: '>=', value: 3.4, label: 'ЛПНП ≥ 3.4 ммоль/л', risk: 25 },
      { code: 'K', op: '<', value: 3.0, label: 'Калий < 3.0 ммоль/л — гипокалиемия', risk: 50 },
    ],
  },
  {
    id: 'hepatic', name: TZ_SYSTEM_LABELS.hepatic, icon: TZ_SYSTEM_ICONS.hepatic, color: '#f59e0b',
    mechanisms: [
      { id: 'liv1', weight: 1.0, markers: [
        M('ALT', 'АЛТ', 'Ед/л', 'high', [LFT_ULN.ALT.male, LFT_STAGE_ULN.reduce.male, LFT_STAGE_ULN.stopOral.male], { thresholds: [LFT_ULN.ALT.female, LFT_STAGE_ULN.reduce.female, LFT_STAGE_ULN.stopOral.female] }),
        M('AST', 'АСТ', 'Ед/л', 'high', [LFT_ULN.AST.male, LFT_STAGE_ULN.reduce.male, LFT_STAGE_ULN.stopOral.male], { thresholds: [LFT_ULN.AST.female, LFT_STAGE_ULN.reduce.female, LFT_STAGE_ULN.stopOral.female] }),
      ] },
      { id: 'liv2', weight: 0.7, markers: [
        M('GGT', 'ГГТ', 'Ед/л', 'high', [GGT_ULN.male, GGT_STAGE_ULN.double.male, GGT_STAGE_ULN.triple.male], { thresholds: [GGT_ULN.female, GGT_STAGE_ULN.double.female, GGT_STAGE_ULN.triple.female] }),
        // Билирубин — от резолвера (проход 126): 17.1 (ВГН) · 39.3 (×2.3) · 59.9
        // (×3.5), тот же ряд `BILIRUBIN_FLAG_STEPS`, что у печёночных карточек.
        // До прохода 126 здесь жили литералы 21/50/100 — второй ряд на один анализ:
        // билирубин 20 в карточке был «мягким повышением», а в риске давал ноль.
        M('BIL', 'Билирубин общий', 'мкмоль/л', 'high',
          [BILIRUBIN_FLAG_STEPS.mild, BILIRUBIN_FLAG_STEPS.moderate, BILIRUBIN_FLAG_STEPS.severe]),
        M('ALP', 'Щелочная фосфатаза', 'Ед/л', 'high', [150, 200, 300]),
      ] },
      { id: 'liv3', weight: 1.0, markers: [
        M('AST', 'АСТ', 'Ед/л', 'high', [LFT_ULN.AST.male, LFT_STAGE_ULN.reduce.male, LFT_STAGE_ULN.stopOral.male], { thresholds: [LFT_ULN.AST.female, LFT_STAGE_ULN.reduce.female, LFT_STAGE_ULN.stopOral.female] }),
        M('ALT', 'АЛТ', 'Ед/л', 'high', [LFT_ULN.ALT.male, LFT_STAGE_ULN.reduce.male, LFT_STAGE_ULN.stopOral.male], { thresholds: [LFT_ULN.ALT.female, LFT_STAGE_ULN.reduce.female, LFT_STAGE_ULN.stopOral.female] }),
      ], note: 'соотношение АСТ/АЛТ > 1.5 (расчёт из значений)' },
    ],
    floors: [
      // Ступени — из `LFT_STAGE_ULN` (2× снизить · 3× отмена оралов · 5× отмена всего).
      // Раньше мужчина получал «гепатотоксичность» на 5×ВГН, а женщина — на 3×:
      // один и тот же симптом жил по двум разным ступеням (аудит, проход 57).
      { code: 'ALT', op: '>', value: LFT_STAGE_ULN.stopAll.male, label: `АЛТ > ${LFT_STAGE_ULN.stopAll.male} Ед/л (5×ВГН) — отмена всего + гепатолог`, risk: 50, femaleValue: LFT_STAGE_ULN.stopAll.female, femaleLabel: `АЛТ > ${LFT_STAGE_ULN.stopAll.female} Ед/л (5×ВГН) — отмена всего + гепатолог` },
      { code: 'AST', op: '>', value: LFT_STAGE_ULN.stopAll.male, label: `АСТ > ${LFT_STAGE_ULN.stopAll.male} Ед/л (5×ВГН) — отмена всего + гепатолог`, risk: 50, femaleValue: LFT_STAGE_ULN.stopAll.female, femaleLabel: `АСТ > ${LFT_STAGE_ULN.stopAll.female} Ед/л (5×ВГН) — отмена всего + гепатолог` },
      { code: 'ALT', op: '>', value: LFT_STAGE_ULN.stopOral.male, label: `АЛТ > ${LFT_STAGE_ULN.stopOral.male} Ед/л (3×ВГН) — отмена оралов (17α)`, risk: 40, femaleValue: LFT_STAGE_ULN.stopOral.female, femaleLabel: `АЛТ > ${LFT_STAGE_ULN.stopOral.female} Ед/л (3×ВГН) — отмена оралов (17α)` },
      { code: 'AST', op: '>', value: LFT_STAGE_ULN.stopOral.male, label: `АСТ > ${LFT_STAGE_ULN.stopOral.male} Ед/л (3×ВГН) — отмена оралов (17α)`, risk: 40, femaleValue: LFT_STAGE_ULN.stopOral.female, femaleLabel: `АСТ > ${LFT_STAGE_ULN.stopOral.female} Ед/л (3×ВГН) — отмена оралов (17α)` },
      { code: 'ALT', op: '>', value: LFT_STAGE_ULN.reduce.male, label: `АЛТ > ${LFT_STAGE_ULN.reduce.male} Ед/л (2×ВГН) — снизить/пересмотреть орал`, risk: 25, femaleValue: LFT_STAGE_ULN.reduce.female, femaleLabel: `АЛТ > ${LFT_STAGE_ULN.reduce.female} Ед/л (2×ВГН) — снизить/пересмотреть орал` },
      { code: 'AST', op: '>', value: LFT_STAGE_ULN.reduce.male, label: `АСТ > ${LFT_STAGE_ULN.reduce.male} Ед/л (2×ВГН) — снизить/пересмотреть орал`, risk: 25, femaleValue: LFT_STAGE_ULN.reduce.female, femaleLabel: `АСТ > ${LFT_STAGE_ULN.reduce.female} Ед/л (2×ВГН) — снизить/пересмотреть орал` },
    ],
  },
  {
    id: 'renal', name: TZ_SYSTEM_LABELS.renal, icon: TZ_SYSTEM_ICONS.renal, color: '#3b82f6',
    mechanisms: [
      { id: 'ren1', weight: 1.0, markers: [
        M('EGFR', 'СКФ (eGFR)', 'мл/мин', 'low', [90, 60, 30]),
        // Ступени — из `CREATININE_STEPS` (♂ 110/130/200, ♀ 97/130/200, проход 126):
        // мужской ряд начинался с 90, то есть ниже ВГН 110 — норма читалась как
        // отклонение, а у женщины вторая ступень стояла на 110 при её ВГН 97.
        M('CREATININE', 'Креатинин', 'мкмоль/л', 'high', CREATININE_STEPS.male, { thresholds: CREATININE_STEPS.female }),
        M('UREA', 'Мочевина', 'ммоль/л', 'high', [8, 12, 20]),
        // Ступени — из резолвера (`UA_STAGE_ULN`): ♂ 420/480/540, ♀ 350/400/450.
        // До прохода 77 у женщины не было ни ВГН, ни ступеней: 380 мкмоль/л не
        // давало вклада в риск, хотя её норма (350) уже превышена.
        M('UA', 'Мочевая кислота', 'мкмоль/л', 'high', UA_STAGE_ULN.male, { thresholds: UA_STAGE_ULN.female }),
      ] },
      { id: 'ren2', weight: 0.6, markers: [
        M('EGFR', 'СКФ (eGFR)', 'мл/мин', 'high', [120, 140, 160]),
      ], note: 'гиперфильтрация — ранний признак перегрузки' },
      { id: 'ren3', weight: 0.8, markers: [
        M('UACR', 'Альбумин/креатинин мочи', 'мг/г', 'high', [30, 300, 1000]),
        // Проход 130: белок мочи — свой маркер в г/л (ступени `PROTEINURIA_STEPS`).
        // До этого поле «Белок» общего анализа мочи уезжало в UACR, то есть
        // альбумин/креатинин, и протеинурия 3 г/л читалась как «3 мг/г».
        M('PROTEIN_URINE', 'Белок мочи', 'г/л', 'high', PROTEINURIA_STEPS),
      ] },
      { id: 'ren4', weight: 0.7, markers: [
        M('K', 'Калий', 'ммоль/л', 'low', [3.5, 3.0, 2.5]),
        M('NA', 'Натрий', 'ммоль/л', 'low', [135, 130, 125]),
        M('MG', 'Магний', 'ммоль/л', 'low', MG_DEFICIT_STEPS),
        M('CA', 'Кальций', 'ммоль/л', 'low', [2.2, 2.0, 1.75]),
      ] },
    ],
    floors: [
      { code: 'EGFR', op: '<', value: 60, label: 'СКФ < 60 мл/мин — ХБП', risk: 50 },
      { code: 'EGFR', op: '<', value: 30, label: 'СКФ < 30 мл/мин — тяжёлая ХБП', risk: 75 },
      // Проход 207 (ревью P3-7): категория A3 у KDIGO — строго выше 300 мг/г
      // (PMID 38490803), поэтому оператор совпадает с подписью («> 300»), как и у
      // якорей риск-модели (`clinicalFloorsForLabs`).
      { code: 'UACR', op: '>', value: 300, label: 'Альбуминурия > 300 мг/г', risk: 50 },
      // A2 начинается с 30 включительно — тот же порог, что у риск-модели; без
      // него вкладка «Анализы» на 100 мг/г показывала «якорей: 0». Подпись
      // называет ПОРОГ, а не категорию: якоря — пересечённые пороги (как HCT 51
      // и 54), поэтому на 1000 мг/г видны оба, а категорию печатает карточка.
      { code: 'UACR', op: '>=', value: 30, label: 'Альбуминурия ≥ 30 мг/г — порог A2', risk: 25 },
    ],
  },
  {
    id: 'cns', name: TZ_SYSTEM_LABELS.cns, icon: TZ_SYSTEM_ICONS.cns, color: '#a855f7',
    mechanisms: [
      { id: 'cns1', weight: 0.6, markers: [
        // Женский ряд — из `PRL_STEPS.female` (800/1500 мМЕ/л = 37.7/70.8 нг/мл, проход 126).
        M('PRL', 'Пролактин', 'нг/мл', 'high', PRL_STEPS.male, { thresholds: PRL_STEPS.female }),
      ] },
      { id: 'cns2', weight: 0.5, markers: [
        M('CRP', 'СРБ', 'мг/л', 'high', [5, 10, 20]),
        M('HOMOCYSTEINE', 'Гомоцистеин', 'мкмоль/л', 'high', [15, 20, 30]),
        M('IL6', 'IL-6', 'пг/мл', 'high', [2, 5, 10]),
        M('TNF_ALPHA', 'TNF-α', 'пг/мл', 'high', [3, 5, 10]),
        // Женский ряд — `FERRITIN_STEPS.female` (♀ цель 150 · 300 · 400, проход 126):
        // раньше женской ветки не было, и 200 мкг/л у женщины давали ноль вклада.
        M('FERRITIN', 'Ферритин', 'мкг/л', 'high', FERRITIN_STEPS.male, { thresholds: FERRITIN_STEPS.female }),
      ] },
      { id: 'cns3', weight: 0.5, markers: [
        M('HOMOCYSTEINE', 'Гомоцистеин', 'мкмоль/л', 'high', [15, 20, 30]),
      ] },
      { id: 'cns4', weight: 0.7, markers: [
        M('TSH', 'ТТГ', 'мМЕ/л', 'high', [4.0, 6.0, 10.0]),
        M('CORTISOL', 'Кортизол', 'нмоль/л', 'high', [690, 900, 1380]),
        // Первая ступень Т3/Т4 (4.5 / 12 пмоль/л) выше нижней нормы тиров (3.5 / 9)
        // намеренно — это функциональная цель, как 12 нмоль/л у общего тестостерона
        // при LLN 8.6; вторая ступень уже совпадает с LLN. Проверено в проходе 126.
        M('FT3', 'Т3 свободный', 'пмоль/л', 'low', [4.5, 3.5, 2.5]),
        M('FT4', 'Т4 свободный', 'пмоль/л', 'low', [12, 9, 6]),
        // ДГЭА-С: женской ветки нет намеренно — её норма возрастная (пик 20–30 лет
        // и спад после 40), одного числа в репозитории нет, а ряд «по памяти»
        // запрещён (проход 126). Мужской ряд — 100/50/20 мкг/дл.
        M('DHEA_S', 'DHEA-S', 'мкг/дл', 'low', [100, 50, 20]),
      ] },
      { id: 'cns5', weight: 0.8, markers: [
        M('GLU', 'Глюкоза', 'ммоль/л', 'low', [3.9, 3.3, 2.8]),
      ] },
      { id: 'cns6', weight: 0.4, markers: [], note: 'нет прямого лабораторного маркера — оценка по фармакологии' },
    ],
    floors: [
      // Женский PRL — по канону FEMALE_HORMONE_ULN_READ (37.7 / 70.8 нг/мл), а не
      // по мужским 25/50: PRL 30 у женщины — норма, а не якорь риска 25.
      { code: 'PRL', op: '>', value: 50, label: 'Пролактин > 50 нг/мл — пролактинома-риск', risk: 50, femaleValue: FEMALE_HORMONE_ULN_READ.PRL.criticalHigh, femaleLabel: `Пролактин > ${FEMALE_HORMONE_ULN_READ.PRL.criticalHigh} нг/мл — критический (♀)` },
      { code: 'PRL', op: '>', value: 25, label: 'Пролактин > 25 нг/мл', risk: 25, femaleValue: FEMALE_HORMONE_ULN_READ.PRL.high, femaleLabel: `Пролактин > ${FEMALE_HORMONE_ULN_READ.PRL.high} нг/мл (♀ верх нормы)` },
      { code: 'GLU', op: '<', value: 2.8, label: 'Глюкоза < 2.8 ммоль/л — гипогликемия', risk: 50 },
    ],
  },
  {
    id: 'reproductive', name: TZ_SYSTEM_LABELS.reproductive, icon: TZ_SYSTEM_ICONS.reproductive, color: '#ec4899',
    mechanisms: [
      { id: 'rep1', weight: 1.0, markers: [
        M('LH', 'ЛГ', 'МЕ/л', 'low', [2.0, 1.0, 0.5]),
        M('FSH', 'ФСГ', 'МЕ/л', 'low', [2.0, 1.0, 0.5]),
      ] },
      { id: 'rep2', weight: 0.8, markers: [
        M('TT', 'Тестостерон общий', 'нмоль/л', 'low', [12, 8, 4], { thresholds: [2.5, 4, 6], direction: 'high' }),
        // Свободный тест — в пг/мл (канон `UCUM_MAP.FT` 8–30, проход 125): ряд
        // [250,150,50] был в пмоль/л, и нормальные 15 пг/мл давали m=3 «тяжело».
        M('FT', 'Тестостерон свободный', 'пг/мл', 'low', FT_STEPS.male, { thresholds: FT_STEPS.female, direction: 'high' }),
        M('SHBG', 'ГСПГ', 'нмоль/л', 'high', [60, 80, 100], { thresholds: [100, 150, 200] }),
      ] },
      { id: 'rep3', weight: 0.8, markers: [
        M('FSH', 'ФСГ', 'МЕ/л', 'low', [2.0, 1.0, 0.5]),
      ], note: 'олигозооспермия при супрессии ФСГ' },
      { id: 'rep4', weight: 0.5, markers: [
        // Подпись единицы врала (проход 126): пороги и данные — пг/мл
        // (`FLAT_TARGET_UNIT.E2 = pg/mL`, `readLabValue` канон пг/мл), а рядом с числом
        // печаталось «пмоль/л» — 60 пг/мл читались как 60 пмоль/л (16 пг/мл).
        M('E2', 'Эстрадиол', 'пг/мл', 'high', [E2_MALE_BAND.steps[0], E2_MALE_BAND.steps[1], E2_MALE_BAND.steps[2]], { thresholds: FEMALE_E2_STEPS }),
      ] },
      { id: 'rep5', weight: 0.6, markers: [
        M('LH', 'ЛГ', 'МЕ/л', 'low', [2.0, 1.0, 0.5]),
        M('TT', 'Тестостерон общий', 'нмоль/л', 'low', [12, 8, 4], { thresholds: [2.5, 4, 6], direction: 'high' }),
      ], note: 'восстановление после цикла (PCT)' },
    ],
    floors: [
      { code: 'LH', op: '<', value: 0.5, label: 'ЛГ < 0.5 МЕ/л — глубокая супрессия HPG-оси', risk: 50 },
      { code: 'TT', op: '>', value: 6, label: 'Тестостерон > 6 нмоль/л — вирилизация (женский порог), отмена', risk: 50, femaleOnly: true },
    ],
  },
  {
    id: 'hematologic', name: TZ_SYSTEM_LABELS.hematologic, icon: TZ_SYSTEM_ICONS.hematologic, color: '#14b8a6',
    mechanisms: [
      { id: 'hem1', weight: 1.0, markers: [
        M('HCT', 'Гематокрит', '%', 'high', HCT_STEPS.male, { thresholds: HCT_STEPS.female }),
        M('HGB', 'Гемоглобин', 'г/л', 'high', HGB_STEPS.male, { thresholds: HGB_STEPS.female }),
        M('RBC', 'Эритроциты', '10¹²/л', 'high', RBC_STEPS.male, { thresholds: RBC_STEPS.female }),
        M('WBC', 'Лейкоциты', '10⁹/л', 'high', [11, 13, 15]),
      ] },
      { id: 'hem2', weight: 0.7, markers: [
        M('GLU', 'Глюкоза', 'ммоль/л', 'high', [5.6, 6.1, 7.0]),
        M('HOMA', 'HOMA-IR', '—', 'high', [2.0, 3.0, 5.0]),
        M('HBA1C', 'Гликированный гемоглобин', '%', 'high', [5.7, 6.5, 7.5]),
      ] },
      { id: 'hem3', weight: 0.6, markers: [
        M('GLU', 'Глюкоза', 'ммоль/л', 'low', [3.9, 3.3, 2.8]),
      ] },
      { id: 'hem4', weight: 0.5, markers: [
        M('K', 'Калий', 'ммоль/л', 'low', [3.5, 3.0, 2.5]),
      ] },
      { id: 'hem5', weight: 0.4, markers: [
        M('K', 'Калий', 'ммоль/л', 'low', [3.5, 3.0, 2.5]),
        M('NA', 'Натрий', 'ммоль/л', 'low', [135, 130, 125]),
        M('MG', 'Магний', 'ммоль/л', 'low', MG_DEFICIT_STEPS),
        M('CA', 'Кальций', 'ммоль/л', 'low', [2.2, 2.0, 1.75]),
      ] },
    ],
    floors: [
      { code: 'HCT', op: '>=', value: 54, label: 'Гематокрит ≥ 54% — порог флеботомии', risk: 50, femaleValue: 52, femaleLabel: 'Гематокрит ≥ 52% — женский порог флеботомии' },
      { code: 'HCT', op: '>=', value: 51, label: 'Гематокрит ≥ 51% — эритроцитоз', risk: 25, femaleValue: 48, femaleLabel: 'Гематокрит ≥ 48% — эритроцитоз (женский порог)' },
      { code: 'HOMA', op: '>', value: 5, label: 'HOMA-IR > 5 — выраженная инсулинорезистентность', risk: 25 },
    ],
  },
];

const FLOOR_CODES = new Set<string>(['LDL', 'K', 'ALT', 'AST', 'EGFR', 'UACR', 'PRL', 'GLU', 'LH', 'HCT', 'HOMA']);
const COMPUTED_CODES = new Set<string>(['AST', 'ALT']);

export const VERIFICATION_TOTAL_MECHANISMS = VERIFICATION_SYSTEMS.reduce((s, x) => s + x.mechanisms.length, 0);

// ── Статус маркера по порогам m_i (1/2/3) ──
// sex='female' → женские пороги/направление (если заданы); без sex — прежний мужской путь байт-в-байт.
export function markerStatus(m: VerifMarker, value: number, sex?: 'male' | 'female'): 0 | 1 | 2 | 3 {
  if (!isFinite(value)) return 0;
  const [t1, t2, t3] = markerThresholds(m, sex);
  if (markerDirection(m, sex) === 'high') {
    if (value < t1) return 0;
    if (value < t2) return 1;
    if (value < t3) return 2;
    return 3;
  }
  if (value > t1) return 0;
  if (value > t2) return 1;
  if (value > t3) return 2;
  return 3;
}

export function statusColor(status: 0 | 1 | 2 | 3): string {
  if (status === 0) return '#22c55e';
  if (status === 1) return '#eab308';
  if (status === 2) return '#f97316';
  return '#ef4444';
}

export function statusLabel(status: 0 | 1 | 2 | 3): string {
  if (status === 0) return 'норма';
  if (status === 1) return 'пограничный';
  if (status === 2) return 'выраженный';
  return 'критический';
}

export function thresholdText(m: VerifMarker, sex?: 'male' | 'female'): string {
  const [t1, t2, t3] = markerThresholds(m, sex);
  const op = markerDirection(m, sex) === 'high' ? '≥' : '≤';
  // Совпадающие ступени не дублируем (у женского E2 400/800/800 — две границы).
  return Array.from(new Set([t1, t2, t3])).map(v => op + v).join(' · ');
}

// ── Отчёт верификации ──
export interface VerifMarkerRow extends VerifMarker {
  value: number | undefined;
  status: 0 | 1 | 2 | 3;
  present: boolean;
}

export interface VerifMechanismRow extends VerifMechanism {
  markers: VerifMarkerRow[];
  present: boolean;
}

export interface VerifSystemRow extends VerifSystem {
  mechanisms: VerifMechanismRow[];
  presentCount: number;
  total: number;
  verification: number;
  floorHits: VerifFloor[];
}

export interface VerifReport {
  systems: VerifSystemRow[];
  totalMarkers: number;
  presentMarkers: number;
  overall: number;
  floorsCount: number;
}

/**
 * Плоский список анализов в кодах, на которые смотрит `VERIFICATION_SYSTEMS`.
 *
 * Проход 169: главный мост — `canonicalLabValues` (легаси-имена модели → код
 * склада, `EGFR`/`CREATININE`/`UA`/`DHEA_S`/`TNF_ALPHA`/`BIL`/`HGB`). Здесь
 * остаются только имена, которых нет в `UCUM_MAP`: парсерные `POTASSIUM`,
 * `SODIUM`, `GLUCOSE`. Один анализ не занимает чужое имя: канонический ключ
 * перезаписывается только тогда, когда его нет.
 */
export function labAliasMap(labMap: Record<string, number>): Record<string, number> {
  const m: Record<string, number> = { ...canonicalLabValues(labMap) };
  const bridge = (code: string, aliases: string[]) => {
    if (m[code] !== undefined) return;
    for (const alias of aliases) {
      const value = m[alias];
      if (value !== undefined && Number.isFinite(value)) {
        m[code] = value;
        return;
      }
    }
  };
  bridge('K', ['POTASSIUM']);
  bridge('NA', ['SODIUM']);
  bridge('GLU', ['GLUCOSE']);
  // Канонический код склада — «HbA1c» (смешанный регистр), а каталог ждёт HBA1C.
  if (m['HBA1C'] === undefined) {
    const hb = m['HbA1c'] ?? m['HBA1C'];
    if (hb !== undefined && Number.isFinite(hb)) m['HBA1C'] = hb;
  }
  return m;
}

export function buildVerificationReport(rawLabMap: Record<string, number>, sex?: 'male' | 'female'): VerifReport {
  const labMap = labAliasMap(rawLabMap);
  const female = sex === 'female';
  const systems: VerifSystemRow[] = VERIFICATION_SYSTEMS.map(sys => {
    const mechanisms: VerifMechanismRow[] = sys.mechanisms.map(mech => {
      const markers: VerifMarkerRow[] = mech.markers.map(mk => {
        const value = labMap[mk.code];
        return {
          ...mk,
          value,
          present: value !== undefined,
          status: value !== undefined ? markerStatus(mk, value, sex) : 0,
        };
      });
      const present = markers.length > 0 && markers.some(x => x.present);
      return { ...mech, markers, present };
    });
    const presentCount = mechanisms.filter(m => m.present).length;
    const verification = mechanisms.length > 0 ? presentCount / mechanisms.length : 0;
    const floorHits = sys.floors.filter(f => {
      if (f.femaleOnly && !female) return false;
      const v = labMap[f.code];
      if (v === undefined) return false;
      const thr = female && f.femaleValue !== undefined ? f.femaleValue : f.value;
      if (f.op === '>=') return v >= thr;
      if (f.op === '>') return v > thr;
      if (f.op === '<') return v < thr;
      return v <= thr;
    });
    return { ...sys, mechanisms, presentCount, total: mechanisms.length, verification, floorHits };
  });
  const codeSet = new Set<string>();
  const presentCodeSet = new Set<string>();
  for (const sys of VERIFICATION_SYSTEMS) {
    for (const mech of sys.mechanisms) {
      for (const mk of mech.markers) {
        codeSet.add(mk.code);
        if (labMap[mk.code] !== undefined) presentCodeSet.add(mk.code);
      }
    }
  }
  const totalMarkers = codeSet.size;
  const presentMarkers = presentCodeSet.size;
  const overall = systems.length > 0 ? systems.reduce((s, x) => s + x.verification, 0) / systems.length : 0;
  const floorsCount = systems.reduce((s, x) => s + x.floorHits.length, 0);
  return { systems, totalMarkers, presentMarkers, overall, floorsCount };
}

/** Эффективный порог якоря с учётом пола. */
export function floorThreshold(f: VerifFloor, sex?: 'male' | 'female'): number {
  return sex === 'female' && f.femaleValue !== undefined ? f.femaleValue : f.value;
}
/** Эффективная подпись якоря с учётом пола. */
export function floorLabel(f: VerifFloor, sex?: 'male' | 'female'): string {
  return sex === 'female' && f.femaleLabel ? f.femaleLabel : f.label;
}

// ── Экспорт: текст ──
export function buildVerificationText(rawLabMap: Record<string, number>, sex?: 'male' | 'female'): string {
  const rep = buildVerificationReport(rawLabMap, sex);
  const lines: string[] = [];
  lines.push(`🔬 ВЕРИФИКАЦИЯ РИСКОВ АНАЛИЗАМИ${sex === 'female' ? ' (♀ женские пороги)' : ''} · ${Math.round(rep.overall * 100)}% систем (${rep.presentMarkers}/${rep.totalMarkers} маркеров)`);
  for (const sys of rep.systems) {
    lines.push('');
    lines.push(`${sys.icon} ${sys.name} — верификация ${Math.round(sys.verification * 100)}% (${sys.presentCount}/${sys.total} механизмов)`);
    for (const mech of sys.mechanisms) {
      const label = TZ_MECH_LABELS[mech.id] || mech.id;
      lines.push(`  · ${label} (w=${mech.weight})${mech.note ? ` — ${mech.note}` : ''}`);
      if (mech.markers.length === 0) {
        lines.push(`      маркер: —`);
        continue;
      }
      for (const mk of mech.markers) {
        const val = mk.present ? `${mk.value} ${mk.unit}` : '—';
        lines.push(`      ${mk.name} (${mk.code}): ${val} · пороги ${thresholdText(mk, sex)} ${mk.unit} → ${mk.present ? statusLabel(mk.status) : 'нет данных'}`);
      }
    }
    if (sys.floorHits.length > 0) {
      for (const f of sys.floorHits) lines.push(`  ⚓ ${floorLabel(f, sex)} — якорный риск ≥${f.risk}%`);
    }
  }
  return lines.join('\n');
}

// ── Экспорт: CSV ──
export function buildVerificationCsv(rawLabMap: Record<string, number>, sex?: 'male' | 'female'): string {
  const rep = buildVerificationReport(rawLabMap, sex);
  const esc = (s: string) => {
    const v = String(s);
    return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const rows: string[] = ['Система;Механизм;Маркер;Код;Единица;Значение;Порог 1;Порог 2;Порог 3;Направление;Статус'];
  for (const sys of rep.systems) {
    for (const mech of sys.mechanisms) {
      const mechName = TZ_MECH_LABELS[mech.id] || mech.id;
      for (const mk of mech.markers) {
        const [t1, t2, t3] = markerThresholds(mk, sex);
        rows.push([
          esc(sys.name), esc(mechName), esc(mk.name), esc(mk.code), esc(mk.unit),
          mk.present ? esc(String(mk.value)) : '',
          String(t1), String(t2), String(t3), markerDirection(mk, sex) === 'high' ? 'выше нормы' : 'ниже нормы',
          mk.present ? statusLabel(mk.status) : 'нет данных',
        ].join(';'));
      }
      if (mech.markers.length === 0) {
        rows.push([esc(sys.name), esc(mechName), '—', '', '', '', '', '', '', '', 'нет маркера'].join(';'));
      }
    }
  }
  return '\uFEFF' + rows.join('\r\n');
}

// ── Экспорт: печать (HTML, XSS-экранированный) ──
export function buildVerificationHtml(rawLabMap: Record<string, number>, sex?: 'male' | 'female'): string {
  const rep = buildVerificationReport(rawLabMap, sex);
  const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cards = rep.systems.map(sys => {
    const mechs = sys.mechanisms.map(mech => {
      const label = esc(TZ_MECH_LABELS[mech.id] || mech.id);
      const note = mech.note ? `<div style="color:#888;font-size:10px;margin:2px 0">— ${esc(mech.note)}</div>` : '';
      const rows = mech.markers.length === 0
        ? '<tr><td colspan="3" style="color:#888">маркер отсутствует</td></tr>'
        : mech.markers.map(mk => {
          const val = mk.present ? esc(String(mk.value)) : '—';
          const color = mk.present ? statusColor(mk.status) : '#888';
          return `<tr><td>${esc(mk.name)} <span style="color:#888;font-size:9px">${esc(mk.code)}</span></td>` +
            `<td style="text-align:center">${val} <span style="color:#888;font-size:9px">${esc(mk.unit)}</span></td>` +
            `<td style="text-align:center">${esc(thresholdText(mk, sex))} <span style="color:#888;font-size:9px">${esc(mk.unit)}</span></td>` +
            `<td style="text-align:center;color:${color};font-weight:600">${mk.present ? esc(statusLabel(mk.status)) : 'нет данных'}</td></tr>`;
        }).join('');
      const floorLine = sys.floorHits.length > 0
        ? `<div style="font-size:10px;color:#b91c1c;margin:2px 0">⚓ ${sys.floorHits.map(f => esc(floorLabel(f, sex))).join(' · ')}</div>`
        : '';
      return `<div style="border:1px solid #ddd;border-radius:8px;padding:8px;margin:6px 0">
        <div style="font-weight:600;font-size:11px">${label} <span style="color:#888">(w=${mech.weight})</span></div>
        ${note}
        <table style="width:100%;border-collapse:collapse;font-size:10px;margin-top:4px">
          <tr style="background:#f5f5f5"><th style="padding:3px;text-align:left">Маркер</th><th style="padding:3px">Значение</th><th style="padding:3px">Пороги m_i=1/2/3</th><th style="padding:3px">Статус</th></tr>
          ${rows}
        </table>
        ${floorLine}
      </div>`;
    }).join('');
    const bar = `<div style="background:#eee;border-radius:3px;height:6px;margin:4px 0"><div style="background:${sys.color};height:6px;border-radius:3px;width:${Math.round(sys.verification * 100)}%"></div></div>`;
    return `<div style="border:1px solid #ddd;border-radius:10px;padding:10px;margin:8px 0">
      <div style="font-weight:700;font-size:13px">${sys.icon} ${esc(sys.name)}
        <span style="float:right;color:${sys.color}">${Math.round(sys.verification * 100)}% · ${sys.presentCount}/${sys.total}</span>
      </div>
      ${bar}
      ${mechs}
    </div>`;
  }).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Верификация рисков анализами</title></head>
<body style="font-family:system-ui,Arial,sans-serif;padding:24px;max-width:860px;margin:0 auto">
  <h1 style="font-size:18px">🔬 Верификация рисков анализами</h1>
  <div style="font-size:12px;color:#555;margin-bottom:8px">
    Систем верифицировано: <b>${Math.round(rep.overall * 100)}%</b> (${rep.systems.filter(s => s.verification >= 0.5).length}/${rep.systems.length}) ·
    маркеров: ${rep.presentMarkers}/${rep.totalMarkers} · якорных попаданий: ${rep.floorsCount}${sex === 'female' ? ' · <b>♀ женские пороги</b>' : ''}
  </div>
  <div style="font-size:10px;color:#888;margin-bottom:16px">Пороги — таблица T4 механизм-ориентированной модели (m_i = 1/2/3)${sex === 'female' ? '; для женщины применены женские пороги (HCT, HGB, RBC, АЛТ/АСТ/ГГТ ULN 31, ТТ/FT, E2, креатинин)' : ''}. Якорные floors поднимают риск системы независимо от препаратов.</div>
  ${cards}
</body></html>`;
}

export const VERIF_COLORS = {
  cv1: '#ef4444', cv2: '#ef4444', cv3: '#ef4444', cv4: '#ef4444', cv5: '#ef4444',
  liv1: '#f59e0b', liv2: '#f59e0b', liv3: '#f59e0b',
  ren1: '#3b82f6', ren2: '#3b82f6', ren3: '#3b82f6', ren4: '#3b82f6',
  cns1: '#a855f7', cns2: '#a855f7', cns3: '#a855f7', cns4: '#a855f7', cns5: '#a855f7', cns6: '#a855f7',
  rep1: '#ec4899', rep2: '#ec4899', rep3: '#ec4899', rep4: '#ec4899', rep5: '#ec4899',
  hem1: '#14b8a6', hem2: '#14b8a6', hem3: '#14b8a6', hem4: '#14b8a6', hem5: '#14b8a6',
};

export { FLOOR_CODES, COMPUTED_CODES };