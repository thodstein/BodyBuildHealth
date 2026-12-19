/**
 * arm-contest-prep-evidence-2026-12.test.ts — P2 #14: contest-prep вода/натрий/поза.
 *
 * Проверяет, что в `arm-competition-prep.engine.ts` добавлены только предупреждения
 * и проверенные ссылки/тезисы research-проверки 2026-12-19:
 *  - дисклеймер: нет протоколов water loading / sodium loading|restriction / сауны /
 *    диуретиков; манипуляции — только под наблюдением врача/диетолога; для
 *    армрестлинга польза не доказана; ссылки Helms 2014 / ACSM 1996 / NATA 2011 / ISSN 2025;
 *  - `ARM_CONTEST_PREP_EVIDENCE_NOTES`: NATA 2011, ACSM 2007, ACSM/AND/DC 2016,
 *    Savoie 2015, EAH Consensus 2015, Sun 2026, поза = стойка/хват рефери WAF 2026;
 *  - чек-лист после взвешивания: «как обычно/по жажде, небольшими порциями,
 *    электролиты/привычная еда; без манипуляций водой/натрием; при симптомах — к врачу»,
 *    плюс «набор веса ≠ полное восстановление (Sun 2026)»;
 *  - никаких новых протоколов/дозировок воды/натрия/сауны/диуретиков.
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_CONTEST_PREP_EVIDENCE_NOTES,
  ARM_CONTEST_PREP_NO_PROTOCOL_NOTE,
  ARM_MEET_DAY_CHECKLIST,
  ARM_MEET_DAY_DISCLAIMER,
  buildArmMeetDayPlan,
  planWeightCut,
  targetCutRate,
} from '../arm-competition-prep.engine';

const CHECKLIST_TEXT = ARM_MEET_DAY_CHECKLIST.map((i) => `${i.text}\n${i.source}`).join('\n');
const NOTES_TEXT = ARM_CONTEST_PREP_EVIDENCE_NOTES.map((n) =>
  [n.id, n.citation, n.pmid ?? '', n.doi ?? '', n.thesis, n.appRule].join(' '),
).join('\n');
const ALL_TEXT = [ARM_CONTEST_PREP_NO_PROTOCOL_NOTE, ARM_MEET_DAY_DISCLAIMER, CHECKLIST_TEXT, NOTES_TEXT].join('\n');
const noteById = (id: string) => ARM_CONTEST_PREP_EVIDENCE_NOTES.find((n) => n.id === id)!;

describe('P2 #14 · contest-prep: дисклеймер без протоколов воды/натрия/сауны/диуретиков', () => {
  it('дисклеймер: отрицание протоколов, наблюдение врача/диетолога, недоказанность для ARM, 4 ссылки', () => {
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('не медицинская рекомендация');
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('не даёт протоколов water loading');
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('sodium loading/restriction');
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('сауны');
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('диуретиков');
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/только под наблюдением врача\/диетолога/);
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('квалифицированного спортивного диетолога');
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/для армрестлинга их польза не доказана/);
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/ARM-специфичных РКИ нет/);
    for (const ref of [
      '10.1186/1550-2783-11-20',
      '24864135',
      '8926865',
      '10.4085/1062-6050-46.3.322',
      '21669104',
      '10.1080/15502783.2025.2467909',
      '40059405',
    ]) {
      expect(ARM_MEET_DAY_DISCLAIMER, ref).toContain(ref);
    }
    // Существующие ключевые фразы для UI/тестов сохранены.
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/водой\/натрием/);
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/врача\/диетолога/);
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('обезвоживания');
    expect(ARM_MEET_DAY_DISCLAIMER).toContain('WAF 2026');
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/к врачу/);
  });

  it('«water loading» / «sodium loading» встречаются только в отрицании протоколов', () => {
    const texts = [
      ARM_CONTEST_PREP_NO_PROTOCOL_NOTE,
      ARM_MEET_DAY_DISCLAIMER,
      ...ARM_MEET_DAY_CHECKLIST.map((i) => `${i.text} ${i.source}`),
      ...ARM_CONTEST_PREP_EVIDENCE_NOTES.flatMap((n) => [n.citation, n.thesis, n.appRule]),
    ];
    for (const text of texts) {
      if (/water loading/i.test(text)) {
        expect(text).toMatch(
          /(не даёт протоколов|не реализуются|не добавляет|не выдаются|без протоколов)[^.]*water loading/i,
        );
      }
      if (/sodium loading/i.test(text)) {
        expect(text).toMatch(
          /(не даёт протоколов|не реализуются|не добавляет|не выдаются|без протоколов)[^.]*sodium loading/i,
        );
      }
    }
  });

  it('нет новых протоколов/дозировок воды/натрия/сауны/диуретиков (regex-гард)', () => {
    expect(ALL_TEXT).not.toMatch(/\bwater\s+loading\s+protocol\b/i);
    expect(ALL_TEXT).not.toMatch(/\bsodium\s+loading\s+protocol\b/i);
    expect(ALL_TEXT).not.toMatch(/\d+(?:[.,]\d+)?\s*мл\/кг/i);
    expect(ALL_TEXT).not.toMatch(/\d+(?:[.,]\d+)?\s*г\s+натрия/i);
    expect(ALL_TEXT).not.toMatch(/натрий[^.]{0,30}\d+(?:[.,]\d+)?\s*г\b/i);
    expect(ALL_TEXT).not.toMatch(/диуретик[^.]{0,30}\d+\s*(?:мг|таб|шт)/i);
    expect(ALL_TEXT).not.toMatch(/саун[^.]{0,30}\d+(?:[.,]\d+)?\s*(?:мин|°|градус)/i);
    // Никаких дозировок мл/мг/л; «Na <135 ммоль/л» — единица концентрации из источника, не доза.
    const withoutNaUnit = ALL_TEXT.replace(/ммоль\/л/gi, 'ммоль_л');
    expect(withoutNaUnit).not.toMatch(/\d+(?:[.,]\d+)?\s*(?:мл|мг|л)\b/i);
  });
});

describe('P2 #14 · ARM_CONTEST_PREP_EVIDENCE_NOTES: проверенные ссылки и тезисы', () => {
  it('структура: уникальные id, непустые поля, допустимые темы', () => {
    const ids = ARM_CONTEST_PREP_EVIDENCE_NOTES.map((n) => n.id);
    expect(ids.length).toBeGreaterThanOrEqual(10);
    expect(new Set(ids).size).toBe(ids.length);
    const topics = new Set(['weight_cut', 'hydration', 'dehydration', 'hyponatremia', 'recovery', 'pose']);
    for (const n of ARM_CONTEST_PREP_EVIDENCE_NOTES) {
      expect(topics.has(n.topic), n.id).toBe(true);
      expect(n.citation.trim().length, n.id).toBeGreaterThan(0);
      expect(n.thesis.trim().length, n.id).toBeGreaterThan(0);
      expect(n.appRule.trim().length, n.id).toBeGreaterThan(0);
    }
  });

  it('Helms 2014 / ACSM 1996 / ISSN 2025: ссылки дисклеймера, протоколы не добавляют', () => {
    expect(noteById('helms-2014')).toMatchObject({ doi: '10.1186/1550-2783-11-20', pmid: '24864135' });
    expect(noteById('acsm-1996')).toMatchObject({ pmid: '8926865' });
    expect(noteById('issn-2025')).toMatchObject({ doi: '10.1080/15502783.2025.2467909', pmid: '40059405' });
    expect(noteById('helms-2014').appRule).toMatch(/не даёт протоколов/);
  });

  it('NATA 2011: >1.5%/нед — чрезмерно; 0.5%/0.4% — практика, не норма', () => {
    const n = noteById('nata-2011');
    expect(n).toMatchObject({ doi: '10.4085/1062-6050-46.3.322', pmid: '21669104' });
    expect(n.thesis).toContain('>1.5% массы тела/нед');
    expect(n.thesis).not.toContain('2–3%');
    expect(n.appRule).toContain('0.5%/нед (М) / 0.4%/нед (Ж)');
    expect(n.appRule).toMatch(/практика, не медицинская норма/);
    expect(n.appRule).toMatch(/ARM-специфичных РКИ нет/);
    expect(n.appRule).toMatch(/предупреждение, а не повод ускорять/);
  });

  it('ACSM 2007 / ACSM/AND/DC 2016: >2% потери воды во время нагрузки; индивидуальные потребности и спортивный диетолог', () => {
    const a = noteById('acsm-2007');
    expect(a.pmid).toBe('17277604');
    expect(a.thesis).toContain('>2% массы тела');
    expect(a.thesis).toContain('спортивным диетологом');
    expect(a.appRule).toMatch(/не задаёт индивидуальный питьевой план/);
    const b = noteById('acsm-and-dc-2016');
    expect(b.pmid).toBe('26891166');
    expect(b.thesis).toMatch(/потребности в жидкости варьируются/);
    expect(b.thesis).toContain('спортивным диетологом');
  });

  it('Savoie 2015: гипогидратация ↓ силу ~5.5%, выносливость ~8.3%, анаэробную мощность ~5.8%; активное хуже пассивного', () => {
    const n = noteById('savoie-2015');
    expect(n.pmid).toBe('26178327');
    expect(n.thesis).toContain('~5.5%');
    expect(n.thesis).toContain('~8.3%');
    expect(n.thesis).toContain('~5.8%');
    expect(n.thesis).toContain('активное обезвоживание хуже пассивного');
  });

  it('EAH Consensus 2015: гипонатриемия Na <135 ммоль/л, симптомы, профилактика по жажде, не диагноз', () => {
    const n = noteById('eah-consensus-2015');
    expect(n).toMatchObject({ doi: '10.1097/JSM.0000000000000221', pmid: '26102445' });
    expect(n.thesis).toContain('Na <135 ммоль/л');
    for (const sym of ['тошнота', 'головокружение', 'головная боль', 'спутанность', 'судороги']) {
      expect(n.thesis, sym).toContain(sym);
    }
    expect(n.thesis).toMatch(/пить по жажде/);
    expect(n.thesis).toMatch(/не диагноз, при симптомах — к врачу/);
    expect(n.appRule).toMatch(/не перегружать водой/);
    expect(n.appRule).toMatch(/обратиться к врачу/);
  });

  it('Sun 2026 SR/MA: быстрый набор веса ≠ полное восстановление; универсального протокола восстановления нет', () => {
    const n = noteById('sun-2026');
    expect(n.pmid).toBe('42827936');
    expect(n.thesis).toMatch(/Быстрый набор веса после взвешивания не равен полному восстановлению/);
    expect(n.thesis).toMatch(/универсального превосходного протокола восстановления нет/);
    expect(n.appRule).toMatch(/набор веса ≠ полное восстановление/);
  });

  it('«Поза»: стойка/хват рефери WAF 2026 (§5.3.6/§7.1/§8.2) + ARM-движки; BB-позирование не применимо', () => {
    const n = noteById('pose-arm');
    expect(n.pmid).toBeUndefined();
    expect(n.doi).toBeUndefined();
    for (const token of [
      '§5.3.6',
      '§7.1',
      '§8.2',
      'arm-contest-sim.engine.ts',
      'arm-warmup.engine.ts',
      'arm-rulebook.ts',
    ]) {
      expect(n.citation, token).toContain(token);
    }
    expect(n.thesis).toMatch(/«Поза» в ARM = стойка\/хват рефери/);
    expect(n.thesis).toMatch(/BB-позирование/);
    expect(n.thesis).toMatch(/не применимо/);
    expect(n.appRule).toMatch(/Не добавляются|не добавляются/);
    expect(CHECKLIST_TEXT).not.toMatch(/BB-позирование|позирование/i);
  });
});

describe('P2 #14 · чек-лист meet-day: взвешивание → питьё по жажде, восстановление, симптомы', () => {
  it('ключи и число пунктов чек-листа сохранены (18, UI-совместимость)', () => {
    expect(ARM_MEET_DAY_CHECKLIST).toHaveLength(18);
    expect(ARM_MEET_DAY_CHECKLIST.map((i) => i.id)).toEqual([
      'week-weigh-in-window',
      'week-age-group',
      'week-docs-multi-entry',
      'week-weight-plan',
      'day-before-sleep-food',
      'day-before-gear',
      'day-before-check-weight',
      'day-before-pain',
      'weigh-in-zero',
      'weigh-in-jump',
      'weigh-in-refuel',
      'weigh-in-dehydration-stop',
      'warmup-protocol',
      'warmup-no-new',
      'warmup-no-fight',
      'table-start-fouls',
      'table-first-grips',
      'table-stop-pain',
    ]);
  });

  it('после взвешивания: как обычно/по жажде, небольшими порциями, электролиты/привычная еда, без манипуляций, Sun 2026', () => {
    const refuel = ARM_MEET_DAY_CHECKLIST.find((i) => i.id === 'weigh-in-refuel')!;
    expect(refuel.phase).toBe('weigh_in');
    expect(refuel.text).toMatch(/как обычно\/по жажде/);
    expect(refuel.text).toContain('небольшими порциями');
    expect(refuel.text).toContain('электролиты');
    expect(refuel.text).toMatch(/привычная еда/);
    expect(refuel.text).toContain('водой/натрием');
    expect(refuel.text).toContain('Набор веса после взвешивания');
    expect(refuel.text).toContain('≠ полное восстановление гидратации/готовности');
    expect(refuel.text).toContain('Sun 2026');
    expect(refuel.text).toContain('PMID 42827936');
    expect(refuel.source).toContain('PMID 42827936');
    expect(refuel.source).toContain('PMID 26102445');
  });

  it('симптомы (обезвоживание/гипонатриемия) → остановиться и обратиться к врачу; EAH 2015 в источнике', () => {
    const stop = ARM_MEET_DAY_CHECKLIST.find((i) => i.id === 'weigh-in-dehydration-stop')!;
    expect(stop.phase).toBe('weigh_in');
    expect(stop.text).toMatch(/обезвоживания/);
    expect(stop.text).toMatch(/гипонатриемии/);
    expect(stop.text).toMatch(/головная боль, спутанность/);
    expect(stop.text).toMatch(/остановиться и обратиться к врачу/);
    expect(stop.source).toContain('PMID 26102445');
    expect(stop.source).toMatch(/не диагноз/);
  });

  it('недельный пункт: целевой темп — практика, не медицинская норма; NATA 2011 в источнике', () => {
    const plan = ARM_MEET_DAY_CHECKLIST.find((i) => i.id === 'week-weight-plan')!;
    expect(plan.text).toMatch(/практика, не медицинская норма/);
    expect(plan.text).toContain('в ноль');
    expect(plan.source).toContain('PMID 21669104');
    expect(plan.source).toContain('>1.5%');
  });

  it('buildArmMeetDayPlan отдаёт обновлённые disclaimer/чек-лист и шаг weigh_in без поломки контракта', () => {
    const r = buildArmMeetDayPlan({});
    expect(r.disclaimer).toBe(ARM_MEET_DAY_DISCLAIMER);
    expect(r.disclaimer).toContain('не даёт протоколов water loading');
    expect(r.checklist).toEqual(ARM_MEET_DAY_CHECKLIST);
    const weighIn = r.steps.find((s) => s.phase === 'weigh_in')!;
    const lines = weighIn.lines.join('\n');
    expect(lines).toContain('по жажде');
    expect(lines).toContain('PMID 42827936');
    expect(lines).toContain('гипонатриемии');
    // Целевые темпы приложения не изменены (0.5% М / 0.4% Ж) и planWeightCut работает.
    expect(targetCutRate('male')).toBe(0.5);
    expect(targetCutRate('female')).toBe(0.4);
    expect(planWeightCut({ startKg: 86, targetKg: 85, weeksOut: 4, sex: 'male' }).status).toBe('on_track');
  });
});
