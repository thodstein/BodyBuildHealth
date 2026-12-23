import { describe, expect, it } from 'vitest';
import {
  MEDICAL_DISCLAIMER_RU,
  MEDICAL_INDIVIDUAL,
  MEDICAL_NO_DATA,
  appendMedicalFrame,
  formatMedicalFrame,
  isRxProtocolText,
  medicalRowNote,
  medicalStatusLabel,
} from '../medical-protocol-meta';

describe('medical-protocol-meta: единый медицинский формат (дозы остаются)', () => {
  it('Rx-статус распознаёт рецептурные термины и не помечает обычные БАД', () => {
    expect(isRxProtocolText('Аспирин 100 мг/день')).toBe(true);
    expect(isRxProtocolText('Анастрозол 0.25-0.5 мг')).toBe(true);
    expect(isRxProtocolText('ХГЧ 500 МЕ 2р/нед (схема 3/1)')).toBe(true);
    expect(isRxProtocolText('убери НПВС')).toBe(true);
    expect(isRxProtocolText('Требуется терапия статинами')).toBe(true);
    expect(isRxProtocolText('Магний глицинат 400 мг')).toBe(false);
    expect(isRxProtocolText('Омега-3 EPA+DHA 2 г')).toBe(false);
  });

  it('formatMedicalFrame всегда содержит показание/статус/противопоказания/мониторинг/доказательность/источник/дисклеймер', () => {
    const txt = formatMedicalFrame({ indication: 'риск тромбоза', rx: true });
    expect(txt).toContain('Показание: риск тромбоза');
    expect(txt).toContain('Rx — только по назначению врача');
    expect(txt).toContain(`Противопоказания: ${MEDICAL_INDIVIDUAL}`);
    expect(txt).toContain(`Мониторинг: ${MEDICAL_INDIVIDUAL}`);
    expect(txt).toContain(`Доказательность: ${MEDICAL_NO_DATA}`);
    expect(txt).toContain(MEDICAL_DISCLAIMER_RU);
    expect(txt).toContain('не назначение');
  });

  it('appendMedicalFrame сохраняет дозу/схему в ядре и добавляет мед-обрамление', () => {
    const out = appendMedicalFrame('Аспирин 100 мг/день, обильное питьё', {
      indication: 'риск тромбоза (профиль RISK)',
      rx: true,
    });
    expect(out).toContain('Аспирин 100 мг/день');
    expect(out).toContain('Rx — только по назначению врача');
    expect(out).toContain('самолечение опасно');
  });

  it('medicalStatusLabel различает Rx и справочную поддержку', () => {
    expect(medicalStatusLabel(true)).toMatch(/Rx — только по назначению врача/);
    expect(medicalStatusLabel(false)).toMatch(/Справочно, не назначение/);
    expect(medicalStatusLabel(undefined)).toMatch(/Справочно, не назначение/);
  });

  it('medicalRowNote даёт Rx-бейдж для рецептурного названия и честный источник при отсутствии данных', () => {
    const rx = medicalRowNote({ name: 'Телмисартан 💊', note: 'ARB' });
    expect(rx).toContain('Rx — только по назначению врача');
    expect(rx).toContain('противопоказания и мониторинг определяет врач');
    expect(rx).not.toContain('Доказательность/источник');
    const withEv = medicalRowNote({
      name: 'Магний',
      note: 'условный пример',
      rx: false,
      evidence: 'B',
      source: 'обзор',
    });
    expect(withEv).toContain('Справочно, не назначение');
    expect(withEv).toContain('Доказательность/источник: B · обзор');
  });
});
