import { describe, expect, it } from 'vitest';
import { processUploadedFile } from '../ocr-engine';
import { detectLabProvider, extractLabFormDate, stripRfServiceCodes, stripValueFlags } from '../lab-providers';
import { GEMOTEST_CLASSIC_ANON, GEMOTEST_2026_ANON, OTHER_RF_PROVIDERS_ANON } from './fixtures/ru-labs-fixtures';

const file = (text: string, name = 'lab.txt') => new File([text], name, { type: 'text/plain' });

describe('Золотой корпус РФ: реальные форматы Гемотест (обезличенные)', () => {
  it('очистка флагов Гемотеста НИКОГДА не съедает дробную часть числа', () => {
    expect(stripValueFlags('Холестерин-ЛПВП 0.39-- ммоль/л')).toBe('Холестерин-ЛПВП 0.39 ммоль/л');
    expect(stripValueFlags('Натрий 134.8- ммоль/л')).toBe('Натрий 134.8 ммоль/л');
    expect(stripValueFlags('ТТГ 0.005-- мкМЕ/мл')).toBe('ТТГ 0.005 мкМЕ/мл');
    expect(stripValueFlags('Т3 свободный 2.74-- пг/мл')).toBe('Т3 свободный 2.74 пг/мл');
    expect(stripValueFlags('ИФР-1 64.1- нг/мл')).toBe('ИФР-1 64.1 нг/мл');
    expect(stripValueFlags('Коэффициент насыщения трансферрина 13- %')).toBe('Коэффициент насыщения трансферрина 13 %');
    expect(stripValueFlags('АЛТ 240.6+ Ед/л < 41')).toBe('АЛТ 240.6 Ед/л < 41');
    expect(stripValueFlags('↳ Лимфоциты % ↓ 14.1 %')).toContain('14.1 %');
    expect(stripValueFlags('Холестерин-ЛПОНП 0.49 ммоль/л 0.26 - 1.04')).toBe('Холестерин-ЛПОНП 0.49 ммоль/л 0.26 - 1.04');
  });

  it('дата исследования выбирается приоритетнее даты рождения, лицензии и печати', () => {
    expect(extractLabFormDate(GEMOTEST_CLASSIC_ANON)).toBe('2026-04-20');
    expect(extractLabFormDate(GEMOTEST_2026_ANON)).toBe('2026-05-13');
  });

  it('классический Гемотест (5 стр.): точные значения с флагами, конвертация единиц и изоляция ОАМ', async () => {
    const res = await processUploadedFile(file(GEMOTEST_CLASSIC_ANON, 'gemotest-classic.txt'), {
      context: { sex: 'male', age: 35 },
    });
    expect(res.provider).toBe('gemotest');
    expect(res.date).toBe('2026-04-20');

    const byCode = (code: string) => res.labs.find((l) => l.code === code);

    // Критические значения с флагами `-`/`--`/`+`/`++` (раньше ломались в 0./134./2./64.!)
    expect(byCode('HDL')?.value).toBeCloseTo(0.39, 2);
    expect(byCode('NA')?.value).toBeCloseTo(134.8, 1);
    expect(byCode('TSH')?.value).toBeCloseTo(0.005, 3);
    expect(byCode('IGF1')?.value).toBeCloseTo(78.3, 1);
    expect(byCode('TRANSFERRIN_SAT')?.value).toBeCloseTo(13, 1);
    expect(byCode('E2')?.value).toBeCloseTo(114.0, 1);
    expect(byCode('PRL')?.value).toBeCloseTo(5.7, 1);

    // Конвертация Т3 своб. (5.44 пг/мл → ~8.36 пмоль/л) и Т4 своб. (3.28 нг/дл → ~42.22 пмоль/л)
    expect(byCode('FT3')?.unit).toBe('pmol/L');
    expect(byCode('FT3')?.value).toBeCloseTo(8.357, 1);
    expect(byCode('FT4')?.unit).toBe('pmol/L');
    expect(byCode('FT4')?.value).toBeCloseTo(42.22, 1);

    // Изоляция крови от ОАМ: глюкоза 5.00 (не 0.0 из мочи!), белок в моче — отдельный маркер
    expect(byCode('GLU')?.value).toBeCloseTo(5.0, 1);
    expect(byCode('PROTEIN_URINE')?.value).toBeCloseTo(0.3, 2);
    expect(byCode('URINE_SG')?.value).toBeCloseTo(1.018, 3);
    expect(byCode('URINE_PH')?.value).toBeCloseTo(6.5, 1);

    // ОАК: разделение абсолютных (`*_ABS`) и относительных (`%`) значений лейкоформулы
    expect(byCode('HGB')?.value).toBe(143);
    expect(byCode('HCT')?.value).toBeCloseTo(43.2, 1);
    expect(byCode('NEUT')?.value).toBeCloseTo(67.9, 1);
    expect(byCode('NEUT_ABS')?.value).toBeCloseTo(4.92, 2);
    expect(byCode('LYMPH')?.value).toBeCloseTo(13.9, 1);
    expect(byCode('LYMPH_ABS')?.value).toBeCloseTo(1.01, 2);

    // Подстрочные референсы «Смотри текст»
    expect(byCode('LDL')?.refHigh).toBeCloseTo(2.59, 2);
    expect(byCode('TG')?.refHigh).toBeCloseTo(1.7, 2);
    expect(byCode('CHOL')?.refHigh).toBeCloseTo(5.18, 2);
    expect(byCode('FERRITIN')?.refLow).toBeCloseTo(30, 1);
    expect(byCode('FERRITIN')?.refHigh).toBeCloseTo(400, 1);
    expect(byCode('HbA1c')?.refHigh).toBeCloseTo(6.0, 1);

    // Новые показатели РФ
    expect(byCode('ATHEROGENIC_INDEX')?.value).toBeCloseTo(6.23, 2);
    expect(byCode('PSA')?.value).toBeCloseTo(0.447, 3);
    expect(byCode('PSA_FREE')?.value).toBeCloseTo(0.17, 2);
    expect(byCode('PSA_RATIO')?.value).toBeCloseTo(38.0, 1);
    expect(byCode('CYSTATIN_C')?.value).toBeCloseTo(1.12, 2);
    expect(byCode('APO_A1')?.value).toBeCloseTo(0.5, 2);
    expect(byCode('APO_B')?.value).toBeCloseTo(0.87, 2);
  });

  it('новый Гемотест 2026: многострочные АЛТ/АСТ, стрелки ↑/↓, изоляция ОАМ и крови', async () => {
    const res = await processUploadedFile(file(GEMOTEST_2026_ANON, 'gemotest-2026.txt'), {
      context: { sex: 'male', age: 35 },
    });
    expect(res.provider).toBe('gemotest');
    expect(res.date).toBe('2026-05-13');

    const byCode = (code: string) => res.labs.find((l) => l.code === code);
    // Кровь не перезаписана мочой!
    expect(byCode('TP')?.value).toBeCloseTo(74.1, 1);
    expect(byCode('PROTEIN_URINE')?.value).toBeCloseTo(0.3, 2);
    expect(byCode('ALT')?.value).toBeCloseTo(240.6, 1);
    expect(byCode('ALT')?.refHigh).toBe(41);
    expect(byCode('AST')?.value).toBeCloseTo(94.8, 1);
    expect(byCode('GGT')?.value).toBe(82);
    expect(byCode('ALP')?.value).toBe(68);
    expect(byCode('BIL_INDIRECT')?.value).toBeCloseTo(3.0, 1);
    expect(byCode('FT3')?.unit).toBe('pmol/L');
    expect(byCode('FT3')?.value).toBeCloseTo(4.209, 1);
    expect(byCode('FT4')?.unit).toBe('pmol/L');
    expect(byCode('FT4')?.value).toBeCloseTo(16.09, 1);
    expect(byCode('TSH')?.value).toBeCloseTo(0.008, 3);
    expect(byCode('IGF1')?.value).toBeCloseTo(64.1, 1);
    expect(byCode('HGB')?.value).toBe(155);
    expect(byCode('LYMPH_ABS')?.value).toBeCloseTo(1.49, 2);
    expect(byCode('LYMPH')?.value).toBeCloseTo(14.1, 1);
  });

  it('распознаёт все остальные лаборатории РФ: CMD, Ситилаб, ДНКОМ, ЕМИАС, Хеликс [06-003]', async () => {
    expect(detectLabProvider(OTHER_RF_PROVIDERS_ANON.cmd)).toBe('cmd');
    expect(detectLabProvider(OTHER_RF_PROVIDERS_ANON.citilab)).toBe('citilab');
    expect(detectLabProvider(OTHER_RF_PROVIDERS_ANON.dnkom)).toBe('dnkom');
    expect(detectLabProvider(OTHER_RF_PROVIDERS_ANON.emias)).toBe('emias');
    expect(detectLabProvider(OTHER_RF_PROVIDERS_ANON.helix_codes)).toBe('helix');

    expect(stripRfServiceCodes('[06-003] АЛТ\t33\t<41\tЕд/л')).toBe('АЛТ\t33\t<41\tЕд/л');

    const emias = await processUploadedFile(file(OTHER_RF_PROVIDERS_ANON.emias, 'emias.txt'));
    const altEmias = emias.labs.find((l) => l.code === 'ALT');
    // 0.5 мккат/л × 60 = 30 U/L
    expect(altEmias?.unit).toBe('U/L');
    expect(altEmias?.value).toBeCloseTo(30, 1);

    const helix = await processUploadedFile(file(OTHER_RF_PROVIDERS_ANON.helix_codes, 'helix.txt'));
    expect(helix.provider).toBe('helix');
    expect(helix.date).toBe('2026-03-20');
    expect(helix.labs.find((l) => l.code === 'ALT')?.value).toBe(33);
    expect(helix.labs.find((l) => l.code === 'DHT')?.value).toBe(520);
    expect(helix.labs.find((l) => l.code === 'NA')?.value).toBe(139);
    expect(helix.labs.find((l) => l.code === 'CHLORIDE')?.value).toBe(102);

    const kdl = await processUploadedFile(file(OTHER_RF_PROVIDERS_ANON.kdl, 'kdl.txt'));
    expect(kdl.provider).toBe('kdl');
    expect(kdl.date).toBe('2026-03-19');
    expect(kdl.labs.find((l) => l.code === 'GLU')?.value).toBeCloseTo(4.9, 1);
    expect(kdl.labs.find((l) => l.code === 'MG')?.value).toBeCloseTo(0.85, 2);
    expect(kdl.labs.find((l) => l.code === 'CRP')?.bound).toBe('<');

    const cmd = await processUploadedFile(file(OTHER_RF_PROVIDERS_ANON.cmd, 'cmd.txt'));
    expect(cmd.date).toBe('2026-03-12');
    expect(cmd.labs.find((l) => l.code === 'ALT')?.value).toBe(28);
    expect(cmd.labs.find((l) => l.code === 'NA')?.value).toBe(140);
    expect(cmd.labs.find((l) => l.code === 'WBC')?.value).toBeCloseTo(6.8, 1);

    const citilab = await processUploadedFile(file(OTHER_RF_PROVIDERS_ANON.citilab, 'citilab.txt'));
    expect(citilab.date).toBe('2026-03-15');
    expect(citilab.labs.find((l) => l.code === 'CREATININE')?.value).toBe(90);
    expect(citilab.labs.find((l) => l.code === 'UREA')?.value).toBeCloseTo(5.4, 1);
    expect(citilab.labs.find((l) => l.code === 'ALB')?.value).toBe(45);

    const invitro = await processUploadedFile(file(OTHER_RF_PROVIDERS_ANON.invitro, 'invitro.txt'), {
      context: { sex: 'female', age: 28, cyclePhase: 'luteal' },
    });
    expect(invitro.provider).toBe('invitro');
    expect(invitro.date).toBe('2026-03-11');
    expect(invitro.labs.find((l) => l.code === 'NEUT_ABS')?.value).toBeCloseTo(4.1, 1);
    expect(invitro.labs.find((l) => l.code === 'NEUT')?.value).toBeCloseTo(58.2, 1);
    // Без дублей DIVERGENT-пар (PROG/PROGESTERONE и P/PHOSPHORUS)
    expect(invitro.labs.filter((l) => l.code === 'PROG' || l.code === 'PROGESTERONE')).toHaveLength(1);
    expect(invitro.labs.filter((l) => l.code === 'P' || l.code === 'PHOSPHORUS')).toHaveLength(1);
  });

  it('восстанавливает грязный OCR (мкмоль/п, Ед/л), дедуплицирует DIVERGENT-пары и учитывает пол/фазу цикла', async () => {
    const dirtyOcr = [
      'ИНВИТРО',
      'Креатинин\t88\tмкмоль/п\t62 - 106',
      'АЛТ\t28\tЕд/л\t< 41',
      'Прогестерон\t35.4\tнмоль/л\tФолликулярная фаза: 0.3-2.2 Лютеиновая фаза: 7.0-56.6',
      'Фосфор неорганический\t1.15\tммоль/л\t0.81 - 1.45',
      'Гемоглобин\t128\tг/л\tМужчины: 132-173 Женщины: 117-155',
    ].join('\n');

    const femaleLuteal = await processUploadedFile(file(dirtyOcr, 'invitro-female.txt'), {
      context: { sex: 'female', age: 28, cyclePhase: 'luteal' },
    });
    const creat = femaleLuteal.labs.find((l) => l.code === 'CREATININE');
    expect(creat?.value).toBe(88);
    expect(creat?.unit).toBe('umol/L');
    const alt = femaleLuteal.labs.find((l) => l.code === 'ALT');
    expect(alt?.value).toBe(28);
    expect(alt?.unit).toBe('U/L');
    const hgbF = femaleLuteal.labs.find((l) => l.code === 'HGB');
    expect(hgbF?.value).toBe(128);
    expect(hgbF?.refLow).toBeCloseTo(117, 1);
    expect(hgbF?.refHigh).toBeCloseTo(155, 1);
    expect(hgbF?.isAbnormal).toBe(false);
    expect(femaleLuteal.labs.filter((l) => l.code === 'PROG' || l.code === 'PROGESTERONE')).toHaveLength(1);
    expect(femaleLuteal.labs.filter((l) => l.code === 'P' || l.code === 'PHOSPHORUS')).toHaveLength(1);
    const progLuteal = femaleLuteal.labs.find((l) => l.code === 'PROG');
    expect(progLuteal?.unit).toBe('ng/mL');
    expect(progLuteal?.value).toBeCloseTo(35.4 / 3.18, 1);
    expect(progLuteal?.refLow).toBeCloseTo(7.0 / 3.18, 1);
    expect(progLuteal?.refHigh).toBeCloseTo(56.6 / 3.18, 1);
    expect(progLuteal?.isAbnormal).toBe(false);

    const male = await processUploadedFile(file(dirtyOcr, 'invitro-male.txt'), {
      context: { sex: 'male', age: 30 },
    });
    const hgbM = male.labs.find((l) => l.code === 'HGB');
    expect(hgbM?.refLow).toBeCloseTo(132, 1);
    expect(hgbM?.refHigh).toBeCloseTo(173, 1);
    expect(hgbM?.isAbnormal).toBe(true);
  });
});
