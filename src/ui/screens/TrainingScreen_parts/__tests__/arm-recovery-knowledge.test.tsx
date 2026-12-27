/**
 * arm-recovery-knowledge.test.tsx — P2-4 UI: вкладка «Восстановление и питание»
 * в базе знаний ARM и панель ArmRecoveryEvidencePanel (RU/EN, поиск, источники).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmKnowledgeHub } from '../arm-knowledge-hub';
import { ArmRecoveryEvidencePanel } from '../arm-recovery-card';
import { setLocale } from '../../../../data/interactions-labels';

const CYRILLIC = /[А-Яа-яЁё]/;

beforeEach(() => {
  cleanup();
  setLocale('ru');
});

afterEach(() => {
  setLocale('ru');
  cleanup();
});

describe('ArmKnowledgeHub: вкладка восстановления (P2-4)', () => {
  it('вкладка есть, открывает панель с 5 темами и дисклеймером', () => {
    const { container } = render(<ArmKnowledgeHub open onClose={() => {}} />);
    const tab = container.querySelector('[data-arm="knowledge-tab-recovery"]') as HTMLButtonElement;
    expect(tab).toBeTruthy();
    fireEvent.click(tab);
    expect(container.querySelector('[data-arm="recovery-panel"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-arm="recovery-topic"]').length).toBe(5);
    expect(container.querySelector('[data-arm="recovery-disclaimer"]')?.textContent).toMatch(
      /не медицинская рекомендация/i,
    );
    expect(container.textContent).toContain('Сон и восстановление');
  });

  it('initialTab="recovery" открывает вкладку сразу; принципы/глоссарий не рендерятся', () => {
    const { container } = render(<ArmKnowledgeHub open onClose={() => {}} initialTab="recovery" />);
    expect(container.querySelector('[data-arm="recovery-panel"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-arm="knowledge-principle"]').length).toBe(0);
  });
});

describe('ArmRecoveryEvidencePanel: RU-контент и поиск', () => {
  it('раскрывает тему energy и показывает источники с PMID/DOI', () => {
    const { container } = render(<ArmRecoveryEvidencePanel />);
    const topics = Array.from(container.querySelectorAll('[data-arm="recovery-topic"]')) as HTMLElement[];
    const energy = topics.find((el) => el.getAttribute('data-topic') === 'energy')!;
    fireEvent.click(energy.querySelector('button')!);
    const text = energy.textContent || '';
    expect(text).toContain('PMID 37752011');
    expect(text).toContain('doi:10.1136/bjsports-2023-106994');
    expect(text).toMatch(/REDs CAT2/);
    // после открытия energy тема сна свёрнута (без PMID), раскрытие показывает её источник
    const sleep = container.querySelector('[data-arm="recovery-topic"][data-topic="sleep"]') as HTMLElement;
    expect(sleep.textContent).not.toContain('PMID 33144349');
    fireEvent.click(sleep.querySelector('button')!);
    expect(sleep.textContent).toContain('PMID 33144349');
    expect(sleep.textContent).toContain('doi:10.1136/bjsports-2020-102025');
  });

  it('поиск по PMID фильтрует темы и показывает найденный источник', () => {
    const { container } = render(<ArmRecoveryEvidencePanel />);
    const search = container.querySelector('[data-arm="recovery-search"]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '42204597' } });
    const sources = Array.from(container.querySelectorAll('[data-arm="recovery-source"]')) as HTMLElement[];
    expect(sources.map((s) => s.getAttribute('data-source'))).toContain('ogumsogutlu-2026');
    const topicIds = Array.from(container.querySelectorAll('[data-arm="recovery-topic"]')).map((t) =>
      t.getAttribute('data-topic'),
    );
    expect(topicIds).toEqual(['humerus_risk']);
    // в найденном источнике — предупреждение об ограничениях, а не «безопасная техника»
    const srcText = sources.find((s) => s.getAttribute('data-source') === 'ogumsogutlu-2026')?.textContent || '';
    expect(srcText).toContain('PMID 42204597');
    expect(srcText).toMatch(/не медицинская рекомендация/i);
  });

  it('пустой результат поиска показывает подсказку', () => {
    const { container } = render(<ArmRecoveryEvidencePanel />);
    fireEvent.change(container.querySelector('[data-arm="recovery-search"]')!, { target: { value: 'zzz-нет-такого' } });
    expect(container.textContent).toContain('Ничего не найдено');
    expect(container.querySelectorAll('[data-arm="recovery-topic"]').length).toBe(0);
  });
});

describe('ArmRecoveryEvidencePanel: EN-режим без кириллицы', () => {
  it('заголовки, действия, источники и дисклеймер на английском', () => {
    setLocale('en');
    const { container } = render(<ArmRecoveryEvidencePanel />);
    expect(container.textContent).toContain('Sleep and recovery');
    expect(container.textContent).toContain('This is not medical advice');
    expect(container.textContent).not.toMatch(CYRILLIC);
    // раскрываем все темы и проверяем, что английский текст без кириллицы
    for (const topic of Array.from(container.querySelectorAll('[data-arm="recovery-topic"] button'))) {
      fireEvent.click(topic);
      expect(container.textContent).not.toMatch(CYRILLIC);
    }
    // поиск по EN-запросу фильтрует темы (protein + темы, чьи источники упоминают protein)
    fireEvent.change(container.querySelector('[data-arm="recovery-search"]')!, { target: { value: 'protein' } });
    const ids = Array.from(container.querySelectorAll('[data-arm="recovery-topic"]')).map((t) =>
      t.getAttribute('data-topic'),
    );
    expect(ids).toContain('protein');
    expect(ids.length).toBeLessThan(5);
    expect(container.textContent).not.toMatch(CYRILLIC);
  });

  it('EN: поиск по PMID находит источник и не содержит кириллицы', () => {
    setLocale('en');
    const { container } = render(<ArmRecoveryEvidencePanel />);
    fireEvent.change(container.querySelector('[data-arm="recovery-search"]')!, { target: { value: '33144349' } });
    const sources = Array.from(container.querySelectorAll('[data-arm="recovery-source"]'));
    expect(sources.length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(CYRILLIC);
  });
});
