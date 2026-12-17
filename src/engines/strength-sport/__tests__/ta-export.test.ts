import { describe, it, expect, vi } from 'vitest';
import { buildWLDiagnosticsHtml, buildWLCsv } from '../strength-sport-wl-export.engine';
import { downloadStrengthCsv, downloadStrengthIcs } from '../strength-sport-export';

const BASE: any = { weakPoints: ['snatch_mid'], score: 88, level: 'ok', verification: 0.3, findings: ['ok'] };

describe('TA export v2 E14', () => {
  it('backward compat: старый снап без новых полей', () => {
    const html = buildWLDiagnosticsHtml(BASE);
    expect(html).toContain('snatch_mid');
    expect(html).not.toContain('Биомеханика фаз');
    const csv = buildWLCsv(BASE);
    expect(csv).toContain('snatch_mid');
  });
  it('биомеханика + коррекции + попытки', () => {
    const html = buildWLDiagnosticsHtml({
      ...BASE,
      causes: { snatch_mid: 'volume' },
      biomech: [
        {
          weakPoint: 'snatch_mid',
          label: 'Середина',
          joint: 'колено',
          angleRange: '60-90',
          weakMuscles: 'hams',
          reason: 'transition',
        },
      ],
      corrections: [{ weakPoint: 'snatch_mid', corrId: 'pause_snatch', name: 'Рывок с паузой', protocol: '4×5 @70%' }],
      attempts: { snatch: [90, 96, 102] },
    });
    expect(html).toContain('Биомеханика фаз');
    expect(html).toContain('Рывок с паузой');
    expect(html).toContain('90 / 96 / 102');
    expect(html).toContain('volume');
  });
  it('XSS-экранирование', () => {
    const html = buildWLDiagnosticsHtml({ ...BASE, weakPoints: ['<script>alert(1)</script>'], findings: ['<b>x</b>'] });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
  it('CSV новые строки', () => {
    const csv = buildWLCsv({
      ...BASE,
      causes: { snatch_mid: 'volume' },
      corrections: [{ weakPoint: 'snatch_mid', corrId: 'pause_snatch', protocol: '4×5' }],
      attempts: { cj: [100, 106, 112] },
    });
    expect(csv).toContain('pause_snatch');
    expect(csv).toContain('cj=100/106/112');
  });
  it('инъекция notes секция', () => {
    const html = buildWLDiagnosticsHtml({ ...BASE, injectionNotes: ['✓ snatch_mid → pause_snatch'] });
    expect(html).toContain('Инъекция в план');
  });
  it('V4-B Sinclair секция + CSV', () => {
    const snap: any = { ...BASE, sinclair: { total: 225, coeff: 1.2691, value: 285.55 } };
    const html = buildWLDiagnosticsHtml(snap);
    expect(html).toContain('Sinclair');
    expect(html).toContain('285.55');
    expect(buildWLCsv(snap)).toContain('225/1.2691/285.55/');
  });
  it('V8 Sinclair с циклом', () => {
    const snap: any = { ...BASE, sinclair: { total: 225, coeff: 1.2864, value: 289.44, cycle: '2025-2028' } };
    expect(buildWLDiagnosticsHtml(snap)).toContain('2025-2028');
    expect(buildWLCsv(snap)).toContain('225/1.2864/289.44/2025-2028');
  });
  it('C3/C5: кью+источник в HTML-таблице коррекций', () => {
    const html = buildWLDiagnosticsHtml({
      ...BASE,
      corrections: [
        {
          weakPoint: 'snatch_mid',
          corrId: 'pause_snatch',
          name: 'Рывок с паузой',
          protocol: '3×3 @65%',
          cue: 'Замри, не качай',
          source: 'Everett halting',
        },
      ],
    });
    expect(html).toContain('Замри, не качай');
    expect(html).toContain('Everett halting');
    expect(html).toContain('Кью');
  });
  it('C3/C5: correctiveDetail секция в HTML + строка в CSV', () => {
    const line = 'Рывок с паузой — 3×3 @65% · Замри · Everett halting';
    const html = buildWLDiagnosticsHtml({ ...BASE, correctiveDetail: [line] });
    expect(html).toContain('Коррекция детально');
    expect(html).toContain('Рывок с паузой');
    expect(buildWLCsv({ ...BASE, correctiveDetail: [line] })).toContain('correctiveDetail');
  });
  it('C5: cue в CSV-строке коррекций + XSS в cue', () => {
    const csv = buildWLCsv({
      ...BASE,
      corrections: [{ weakPoint: 'snatch_mid', corrId: 'pause_snatch', protocol: '3×3', cue: 'держи <угол>' }],
    });
    expect(csv).toContain('pause_snatch');
    expect(csv).toContain('держи <угол>');
    const html = buildWLDiagnosticsHtml({
      ...BASE,
      corrections: [{ weakPoint: 'snatch_mid', corrId: 'x', cue: '<script>alert(1)</script>' }],
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('downloadStrengthCsv / downloadStrengthIcs: честный статус', () => {
  const plan: any = {
    id: 'plan-export',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'x',
    workMax: {},
    rationale: [],
    weeksData: [{ week: 1, phase: 'accumulation', sessions: [] }],
  };

  it('успешное скачивание возвращает true (createObjectURL/click вызваны)', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    const create = vi.fn(() => 'blob:test');
    const revoke = vi.fn();
    const click = vi.fn();
    URL.createObjectURL = create as any;
    URL.revokeObjectURL = revoke as any;
    HTMLAnchorElement.prototype.click = click as any;
    try {
      expect(await downloadStrengthCsv(plan)).toBe(true);
      expect(await downloadStrengthIcs(plan, '2026-12-16')).toBe(true);
      expect(create).toHaveBeenCalledTimes(2);
      expect(click).toHaveBeenCalledTimes(2);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });

  it('ошибка/недоступный URL.createObjectURL → false, не бросает', async () => {
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = vi.fn(() => {
      throw new Error('no blob');
    }) as any;
    try {
      expect(await downloadStrengthCsv(plan)).toBe(false);
      expect(await downloadStrengthIcs(plan)).toBe(false);
    } finally {
      URL.createObjectURL = origCreate;
    }
  });
});
