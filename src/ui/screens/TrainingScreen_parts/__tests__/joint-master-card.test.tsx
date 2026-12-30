import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { JointMasterCard } from '../JointMasterCard';
import { localIsoDate } from '../../../../core/local-date';

describe('JointMasterCard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('есть единый ортопедический инструмент с JSI и зонами', () => {
    const html = renderToStaticMarkup(<JointMasterCard />);
    expect(html).toContain('Ортопедия и суставы');
    expect(html).toContain('JSI');
    expect(html).toContain('Поясница');
    expect(html).toContain('Плечо');
    expect(html).toContain('Колено');
    expect(html).toContain('Тазобедренный');
  });

  it('монтирует карточку pain-contingent авторегуляции (J-04) в блоке дневника', () => {
    const html = renderToStaticMarkup(<JointMasterCard />);
    expect(html).toContain('Авторегуляция по боли');
    expect(html).toContain('Авторегуляция по боли: что изменить в плане');
    expect(html).toContain('Нет записей дневника симптомов');
  });

  it('красный флаг из дневника виден в карточке авторегуляции (не подавляется)', () => {
    localStorage.setItem('he_joint_symptom_log_v1', JSON.stringify([{ date: localIsoDate(), joint: 'knee', pain: 9 }]));
    const html = renderToStaticMarkup(<JointMasterCard />);
    expect(html).toContain('Красные флаги');
    expect(html).toContain('Колено: красный флаг — остановиться и обратиться к врачу');
  });

  it('монтирует сводку активного зала «Зал и инвентарь» в блоке дневника (X-09)', () => {
    const html = renderToStaticMarkup(<JointMasterCard />);
    expect(html).toContain('Зал и инвентарь');
    expect(html).toContain('data-gym="summary"');
  });

  it('монтирует библиотеку протоколов и JSI-корреляции: Worksheet «Протоколы» с фильтрами/карточкой и «JSI и корреляции»', () => {
    const html = renderToStaticMarkup(<JointMasterCard />);
    expect(html).toContain('Протоколы');
    expect(html).toContain('aria-label="Сустав"');
    expect(html).toContain('aria-label="Цель"');
    expect(html).toContain('aria-label="Уровень"');
    expect(html).toContain('tstudio-joints-protocol');
    expect(html).toContain('JSI и корреляции');
    expect(html).toContain('Нет данных для корреляций');
  });
});
