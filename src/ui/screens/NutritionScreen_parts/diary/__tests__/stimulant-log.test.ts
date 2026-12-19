import { addStimulant, normalizeStimulantDay, readStimulantDay } from '../stimulant-log';

const DATE = '2026-12-19';

beforeEach(() => {
  localStorage.clear();
});

describe('stimulant-log', () => {
  it('нет строки — честный ноль этого дня', () => {
    expect(readStimulantDay(DATE)).toEqual({ date: DATE, caffeineMg: 0, alcoholG: 0 });
  });

  it('addStimulant накапливает и пишет в хранилище', () => {
    addStimulant(DATE, { caffeineMg: 100 });
    const next = addStimulant(DATE, { caffeineMg: 200, alcoholG: 14 });
    expect(next).toEqual({ date: DATE, caffeineMg: 300, alcoholG: 14 });
    expect(readStimulantDay(DATE)).toEqual(next);
  });

  it('отрицательные дельты не уводят ниже нуля', () => {
    addStimulant(DATE, { caffeineMg: 100 });
    expect(addStimulant(DATE, { caffeineMg: -250 }).caffeineMg).toBe(0);
    expect(addStimulant(DATE, { alcoholG: -14 }).alcoholG).toBe(0);
  });

  it('дни не смешиваются', () => {
    addStimulant(DATE, { caffeineMg: 300 });
    expect(readStimulantDay('2026-12-20')).toEqual({ date: '2026-12-20', caffeineMg: 0, alcoholG: 0 });
    expect(readStimulantDay(DATE).caffeineMg).toBe(300);
  });

  it('битый JSON в хранилище — ноль, а не падение', () => {
    localStorage.setItem('he_stimulant_log', 'not-json');
    expect(readStimulantDay(DATE).caffeineMg).toBe(0);
    localStorage.setItem('he_stimulant_log', JSON.stringify([{ date: DATE, caffeineMg: 'x', alcoholG: -5 }]));
    expect(readStimulantDay(DATE)).toEqual({ date: DATE, caffeineMg: 0, alcoholG: 0 });
  });

  it('normalizeStimulantDay зажимает экстремумы', () => {
    const out = normalizeStimulantDay({ caffeineMg: 99999, alcoholG: 99999 }, DATE);
    expect(out.caffeineMg).toBeLessThanOrEqual(5000);
    expect(out.alcoholG).toBeLessThanOrEqual(1000);
  });
});
