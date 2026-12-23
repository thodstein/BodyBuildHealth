import { describe, expect, it } from 'vitest';
import { getSupportMedicalMeta } from '../support-medical-meta';
import { SUPPORT_DOSING, isPrescriptionSupportId } from '../support-dosing';
import { AAS_PROTOCOLS } from '../aas-support-protocols';
import {
  MEDICAL_DISCLAIMER_RU,
  MEDICAL_INDIVIDUAL,
  MEDICAL_NO_DATA,
  MEDICAL_SOURCE_NONE,
  medicalStatusLabel,
} from '../medical-protocol-meta';

describe('support-medical-meta: медицинское обрамление из существующих реестров', () => {
  it('Rx-статус: рецептурные вещества — Rx, обычные БАД/минералы — нет', () => {
    for (const id of [
      'telmisartan',
      'anastrozole',
      'hcg',
      'tamoxifen',
      'cabergoline',
      'metformin',
      'clomi',
      'insulin_rapid',
    ]) {
      expect(getSupportMedicalMeta(id).rx, id).toBe(true);
    }
    for (const id of ['magnesium', 'omega3', 'nac', 'tudca']) {
      expect(getSupportMedicalMeta(id).rx, id).toBe(false);
    }
    expect(isPrescriptionSupportId('telmisartan')).toBe(true);
    expect(isPrescriptionSupportId('hcg')).toBe(true);
    expect(isPrescriptionSupportId('magnesium')).toBe(false);
    expect(isPrescriptionSupportId('omega3')).toBe(false);
  });

  it('telmisartan: поля заполняются из SUPPORT_DOSING/EVIDENCE_DOSAGES/каталога', () => {
    const m = getSupportMedicalMeta('telmisartan', '40 мг 1 раз/день');
    expect(m.name).toBe('Телмисартан');
    expect(m.doseText).toBe('40 мг 1 раз/день');
    expect(m.indication).toContain('hypertension');
    expect(m.contraindications).not.toBe(MEDICAL_INDIVIDUAL);
    expect(m.contraindications).toContain('Беременность');
    expect(m.monitoring).not.toBe(MEDICAL_INDIVIDUAL);
    expect(m.evidence).toBe('уровень A');
    expect(m.source).not.toBe(MEDICAL_SOURCE_NONE);
    expect(m.source).toMatch(/FDA|ESC|ESH/i);
    expect(m.disclaimer).toBe(MEDICAL_DISCLAIMER_RU);
    expect(m.frame).toContain('Показание:');
    expect(m.frame).toContain(medicalStatusLabel(true));
    expect(m.frame).toContain('Противопоказания:');
    expect(m.frame).toContain('Мониторинг:');
    expect(m.frame).toContain('Доказательность: уровень A');
    expect(m.frame).toContain('Источник:');
    expect(m.frame).toContain('Дисклеймер:');
    expect(m.frame).toContain(MEDICAL_DISCLAIMER_RU);
    expect(m.summary.startsWith('40 мг 1 раз/день')).toBe(true);
    expect(m.fields.disclaimer).toBe(MEDICAL_DISCLAIMER_RU);
  });

  it('доза/схема сохраняется в doseText и summary, не подменяется', () => {
    const dose = '0.25-0.5 мг 2р/нед по E2';
    const m = getSupportMedicalMeta('anastrozole', dose);
    expect(m.doseText).toBe(dose);
    expect(m.summary).toContain(dose);
    expect(m.summary).toContain(m.frame);
    // Запись реестра не изменилась
    expect(SUPPORT_DOSING.anastrozole.doseRange.min).toBe(0.25);
    expect(SUPPORT_DOSING.anastrozole.doseRange.max).toBe(0.5);
  });

  it('неизвестное вещество: честные «нет данных»/«индивидуально», без выдуманного источника', () => {
    const m = getSupportMedicalMeta('nonexistent_xyz');
    expect(m.rx).toBe(false);
    expect(m.indication).toBe('уточняется врачом');
    expect(m.contraindications).toBe(MEDICAL_INDIVIDUAL);
    expect(m.monitoring).toBe(MEDICAL_INDIVIDUAL);
    expect(m.evidence).toBe(MEDICAL_NO_DATA);
    expect(m.source).toBe(MEDICAL_SOURCE_NONE);
    expect(m.frame).toContain(MEDICAL_NO_DATA);
    expect(m.frame).toContain(MEDICAL_SOURCE_NONE);
    expect(m.frame).toContain(medicalStatusLabel(false));
  });

  it('бАД без записи в evidence-db не получает выдуманный источник', () => {
    // omega3 есть в EVIDENCE_DOSAGES; unknown — нет. Проверяем, что отсутствие ссылок = MEDICAL_SOURCE_NONE.
    const noSrc = getSupportMedicalMeta('nonexistent_xyz');
    expect(noSrc.source).toBe(MEDICAL_SOURCE_NONE);
    const omega = getSupportMedicalMeta('omega3');
    expect(omega.rx).toBe(false);
    expect(omega.source).not.toBe(MEDICAL_SOURCE_NONE);
    // Дозы реестра не тронуты
    expect(SUPPORT_DOSING.telmisartan.doseRange.max).toBe(80);
    expect(SUPPORT_DOSING.hcg.doseRange.min).toBe(250);
  });

  it('AAS_PROTOCOLS: Rx-протоколы помечены prescriptionOnly, дозы сохранены', () => {
    for (const id of ['pct-serm', 'pct-hcg-bridge', 'insulin-management']) {
      const p = AAS_PROTOCOLS.find((x) => x.id === id);
      expect(p, id).toBeDefined();
      expect(p!.prescriptionOnly, id).toBe(true);
      expect(p!.substances.length, id).toBeGreaterThan(0);
      expect(
        p!.substances.every((s) => s.dose.length > 0),
        id,
      ).toBe(true);
      expect(p!.source.length, id).toBeGreaterThan(0);
    }
    expect(AAS_PROTOCOLS.find((x) => x.id === 'liver-hepatoprotection')?.prescriptionOnly).toBeUndefined();
  });
});
