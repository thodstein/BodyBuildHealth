import { describe, expect, it } from 'vitest';
import { getSupportMedicalMeta } from '../support-medical-meta';
import { SUPPORT_DOSING, isPrescriptionSupportId } from '../support-dosing';
import { EVIDENCE_DOSAGES } from '../evidence-dosage-db';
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

  it('канонические варианты (CANONICAL_ID_MAP) получают данные канона, а не голый id', () => {
    const b12 = getSupportMedicalMeta('VIT_B12_METHYL');
    expect(b12.name).toContain('12');
    expect(b12.source).not.toBe(MEDICAL_SOURCE_NONE);
    expect(b12.doseText).toContain('мкг');
    const d3 = getSupportMedicalMeta('VIT_D3');
    expect(d3.name).toBe('Витамин D3');
    expect(d3.doseText).toBe('2000 МЕ');
    expect(getSupportMedicalMeta('PHOSPHATIDYLCHOLINE').source).not.toBe(MEDICAL_SOURCE_NONE);
  });

  it('ошибочные маппинги CANONICAL_ID_MAP не подставляют чужой канон; case-независимость и Rx-id', () => {
    for (const id of ['VIT_CHOLINE', 'VIT_CHOLINE_CDP', 'VIT_NADH', 'VIT_K1', 'VIT_C_RALA', 'VIT_B15_PANGAMATE']) {
      const m = getSupportMedicalMeta(id);
      expect(m.name.toLowerCase(), id).not.toMatch(/витамин c|nmn|витамин k2|витамин b1/);
      expect(m.source, id).toBe(MEDICAL_SOURCE_NONE);
      expect(m.doseText, id).toBeUndefined();
    }
    expect(getSupportMedicalMeta('VIT_CHOLINE').name).toBe('vit_choline');
    expect(getSupportMedicalMeta('udca').doseText).toBe('500 мг');
    expect(getSupportMedicalMeta('tudca').doseText).toBe('1 г');
    expect(getSupportMedicalMeta('pharma_enclomiphene').name).toBe('Энкломифен');
    expect(getSupportMedicalMeta('pharma_enclomiphene').monitoring).toBe(
      getSupportMedicalMeta('PHARMA_ENCLOMIPHENE').monitoring,
    );
    for (const id of ['ins_short', 'ins_long', 'ins_aspart', 'ins_detemir', 'spironolactone', 'tadalafil']) {
      expect(getSupportMedicalMeta(id).rx, id).toBe(true);
    }
  });

  it('clomi (id протокола ПКТ) читает тот же реестр, что clomiphene', () => {
    const clomi = getSupportMedicalMeta('clomi');
    expect(clomi.indication).toContain('pct');
    expect(clomi.evidence).toBe('уровень C');
    expect(clomi.name).toBe('Кломифен');
  });

  it('исправленные канонические алиасы и pharma_clomiphene/pharma_enclomiphene резолвятся в реестр', () => {
    for (const id of ['VIT_CARNITINE_LC', 'VIT_CARNITINE_ALCAR']) {
      const m = getSupportMedicalMeta(id);
      expect(m.id, id).toBe('l_carnitine');
      expect(m.name, id).toBe('Л-Карнитин');
    }
    for (const id of ['VIT_CHROMIUM_PIC', 'VIT_CHROMIUM_NIC']) {
      const m = getSupportMedicalMeta(id);
      expect(m.id, id).toBe('chromium');
      expect(m.name, id).toBe('Хром');
    }
    const mk7 = getSupportMedicalMeta('VIT_MENAQ7');
    expect(mk7.id).toBe('vitamin_k2');
    expect(mk7.name).toContain('K2');
    const clomi = getSupportMedicalMeta('pharma_clomiphene');
    expect(clomi.id).toBe('clomiphene');
    expect(clomi.name).toBe('Кломифен');
    expect(clomi.rx).toBe(true);
    const enclomi = getSupportMedicalMeta('pharma_enclomiphene');
    expect(enclomi.id).toBe('enclomiphene');
    expect(enclomi.name).toBe('Энкломифен');
    expect(enclomi.rx).toBe(true);
  });

  it('EVIDENCE_DOSAGES: Rx-записи имеют явный prescriptionOnly', () => {
    for (const id of ['telmisartan', 'nebivolol', 'hcg', 'anastrozole', 'cabergoline', 'tamoxifen']) {
      expect(EVIDENCE_DOSAGES[id]?.prescriptionOnly, id).toBe(true);
    }
  });
});
