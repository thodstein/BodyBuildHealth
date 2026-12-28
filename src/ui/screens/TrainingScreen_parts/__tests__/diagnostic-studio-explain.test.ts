import { describe, expect, it } from 'vitest';
import { createDiagCase } from '../diagnostic-studio-case';
import { buildDiagExplain } from '../diagnostic-studio-explain';
import { emptySnapshot, type DiagDirectionSnapshot } from '../diagnostic-studio-stages';

const snap = (): DiagDirectionSnapshot => ({
  ...emptySnapshot('bb', new Date('2026-12-28T11:00:00.000Z')),
  facts: [{ id: 'f1', kind: 'test', label: 'OHS', value: '4/6' }],
  hypotheses: [
    {
      id: 'h1',
      label: 'Грудь: Не хватает объёма',
      confidence: 'medium',
      supporting: ['объём 6 сетов/нед'],
      causeRef: 'bb:volume',
    },
  ],
  corrections: [{ id: 'c1', priority: 1, title: 'Жим гантелей', dose: '3×10 @ RIR 2' }],
  dynamics: {
    series: [],
    deltas: [],
    retests: [{ id: 'r', label: 'OHS-скрининг', tab: 'screening' }],
  },
});

describe('diagnostic-studio-explain: офлайн-пересказ фактов (не диагноз)', () => {
  it('пересказывает факты, гипотезы, коррекции и ретест без новых чисел', () => {
    const e = buildDiagExplain(snap(), 'ru');
    expect(e.hasContent).toBe(true);
    expect(e.title).toBe('Объяснение словами');
    const text = e.lines.map((l) => l.text).join('\n');
    expect(text).toContain('Фактов: 1');
    expect(text).toContain('OHS');
    expect(text).toContain('Гипотеза (уверенность средняя): Грудь: Не хватает объёма');
    expect(text).toContain('объём 6 сетов/нед');
    expect(text).toContain('Коррекция P1: Жим гантелей — 3×10 @ RIR 2');
    expect(text).toContain('Повторная проверка: OHS-скрининг');
    expect(e.lines.some((l) => l.kind === 'hypothesis')).toBe(true);
    expect(e.lines.some((l) => l.kind === 'action')).toBe(true);
    expect(e.disclaimer).toContain('Не диагноз');
    // никаких новых порогов/чисел, которых нет в снимке
    expect(text).not.toContain('MEV');
    expect(text).not.toContain('%');
  });

  it('EN-версия и пустой снимок — честная оговорка «данных недостаточно»', () => {
    const en = buildDiagExplain(snap(), 'en');
    expect(en.lines.map((l) => l.text).join('\n')).toContain('Hypothesis (confidence medium)');
    expect(en.disclaimer).toContain('Not a diagnosis');

    const empty = buildDiagExplain(emptySnapshot('wl'), 'ru');
    expect(empty.hasContent).toBe(true);
    expect(empty.lines).toHaveLength(1);
    expect(empty.lines[0].kind).toBe('caution');
    expect(empty.lines[0].text).toContain('Данных для гипотез недостаточно');
  });

  it('работает и по кейсу (те же поля: notes вместо supporting, factId вместо label)', () => {
    const c = {
      ...createDiagCase('bb', new Date('2026-12-28T10:00:00.000Z')),
      facts: [
        { id: 'f1', kind: 'test' as const, label: 'OHS', value: 4, unit: 'из 6', at: '2026-12-28T10:00:00.000Z' },
      ],
      hypotheses: [
        {
          id: 'h1',
          label: 'Грудь: Не хватает объёма',
          confidence: 'high' as const,
          supportingFactIds: ['f1'],
          contradictingFactIds: [],
          supportingNotes: ['сигнал A'],
        },
      ],
      corrections: [{ id: 'c1', priority: 1 as const, title: 'Жим гантелей', dose: '3×10' }],
      retests: [{ id: 'r1', factId: 'OHS', dueAt: '2027-01-10' }],
    };
    const e = buildDiagExplain(c, 'ru');
    const text = e.lines.map((l) => l.text).join('\n');
    expect(text).toContain('уверенность высокая');
    expect(text).toContain('сигнал A');
    expect(text).toContain('Повторная проверка: OHS');
  });
});
