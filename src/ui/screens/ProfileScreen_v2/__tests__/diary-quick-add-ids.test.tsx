/**
 * diary-quick-add-ids.test.tsx — быстрые модалки/движки не сохраняют записи
 * с пустым id: кардио, инъекции, здоровье; legacy-инъекции без id получают
 * уникальные id, удаление одной не задевает остальные.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AddCardioModal } from '../cardio-diary-modal';
import { AddInjectionModal } from '../injection-diary-modal';
import { AddHealthModal } from '../health-diary-modal';
import {
  getInjectionDiary,
  migrateAllLegacyEntries,
  deleteInjection,
  updateInjection,
} from '../../../../engines/injection-diary.engine';
import { mergeHealthEntry } from '../../../../engines/health-diary.engine';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => cleanup());

describe('quick-add id', () => {
  it('AddCardioModal: запись получает уникальный id и корректный клэмп минут', () => {
    const saved: any[] = [];
    render(<AddCardioModal open onClose={() => {}} onSave={(e) => { saved.push(e); }} />);
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toMatch(/^c_/);
    expect(saved[0].durationMin).toBe(45);
  });

  it('AddCardioModal: клэмп минут 1..600 на уровне обработчика', () => {
    const saved: any[] = [];
    const { container } = render(<AddCardioModal open onClose={() => {}} onSave={(e) => { saved.push(e); }} />);
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '999' } });
    const form = container.querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    expect(saved).toHaveLength(1);
    expect(saved[0].durationMin).toBe(600);
  });

  it('AddCardioModal: не падает на битом JSON в he_cardio_sessions', () => {
    localStorage.setItem('he_cardio_sessions', '{bad json');
    expect(() => render(<AddCardioModal open onClose={() => {}} onSave={() => {}} />)).not.toThrow();
  });

  it('AddInjectionModal: id не пустой', () => {
    let saved: any = null;
    render(
      <AddInjectionModal
        open
        onClose={() => {}}
        onSave={(e) => {
          saved = e;
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Препарат/), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText(/Доза/), { target: { value: '250 мг' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить →/ }));
    expect(saved).toBeTruthy();
    expect(typeof saved.id).toBe('string');
    expect(saved.id.length).toBeGreaterThan(3);
  });

  it('AddHealthModal: quick-add получает непустой id и createdAt', () => {
    let saved: any = null;
    render(
      <AddHealthModal
        open
        onClose={() => {}}
        onSave={(e) => {
          saved = e;
        }}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Нейро/ }));
    fireEvent.click(screen.getByRole('button', { name: /Тревожность/ }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(saved).toBeTruthy();
    expect(typeof saved.id).toBe('string');
    expect(saved.id.length).toBeGreaterThan(3);
    expect(saved.createdAt).toBeTruthy();
  });

  it('mergeHealthEntry(null, entry) назначает id и даты', () => {
    const merged = mergeHealthEntry(null, {
      date: '2026-09-01',
      pain: null,
      symptoms: [],
      neuro: null,
      acne: null,
      hemato: null,
      notes: 'x',
    });
    expect(merged.id).toBeTruthy();
    expect(merged.createdAt).toBeTruthy();
    expect(merged.updatedAt).toBeTruthy();
  });
});

describe('injection-diary.engine — legacy без id', () => {
  it('migrateAllLegacyEntries назначает уникальные id legacy-записям (zone+painLevel)', () => {
    localStorage.setItem(
      'he_injection_diary',
      JSON.stringify([
        { date: '2026-09-01', substance: 'A', dose: '1', zone: 'glute_dorsal', painLevel: 0, pipLevel: 0 },
        { date: '2026-09-02', substance: 'B', dose: '2', zone: 'deltoid_l', painLevel: 1, pipLevel: 1 },
      ]),
    );
    const migrated = migrateAllLegacyEntries();
    expect(migrated).toHaveLength(2);
    expect(migrated[0].id).toBeTruthy();
    expect(migrated[1].id).toBeTruthy();
    expect(migrated[0].id).not.toBe(migrated[1].id);
  });

  it('удаление одной legacy-записи удаляет только её (а не все id-less)', () => {
    localStorage.setItem(
      'he_injection_diary',
      JSON.stringify([
        { date: '2026-09-01', substance: 'A', dose: '1', zone: 'glute_dorsal', painLevel: 0, pipLevel: 0 },
        { date: '2026-09-02', substance: 'B', dose: '2', zone: 'deltoid_l', painLevel: 1, pipLevel: 1 },
      ]),
    );
    const withIds = getInjectionDiary();
    expect(withIds).toHaveLength(2);
    expect(new Set(withIds.map((e) => e.id)).size).toBe(2);
    const rest = deleteInjection(withIds[0].id);
    expect(rest).toHaveLength(1);
    expect(rest[0].id).toBe(withIds[1].id);
    // Защита: пустой id не удаляет и не патчит все записи.
    expect(deleteInjection('')).toHaveLength(1);
    expect(updateInjection('', { painLevel: 9 })).toHaveLength(1);
    expect(getInjectionDiary()).toHaveLength(1);
  });
});
