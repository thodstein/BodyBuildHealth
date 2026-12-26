import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArmForceProfileCard } from '../arm-force-profile-card';
import { setLocale } from '../../../../data/interactions-labels';
import {
  ARM_FORCE_PROFILE_KEY,
  loadArmForceProfile,
  saveArmForceProfileRecord,
  type ArmForceProfileRecord,
} from '../../../../engines/arm/arm-force-profile.engine';

const saveCsvApkMock = vi.hoisted(() => vi.fn(async (_name: string, _csv: string) => 'saved' as const));
const saveTextFileApkMock = vi.hoisted(() =>
  vi.fn(async (_name: string, _text: string, _mime?: string) => 'saved' as const),
);

vi.mock('../../../../core/apk-share', () => ({
  saveCsvApk: saveCsvApkMock,
  saveTextFileApk: saveTextFileApkMock,
  shareOutcomeLabel: (o: string, locale: string = 'ru') =>
    locale === 'en' ? (o === 'saved' ? '💾 Saved' : '⚠ Failed') : o === 'saved' ? '💾 Сохранено' : '⚠ Не удалось',
}));

let seq = 0;
const mk = (over: Partial<ArmForceProfileRecord> = {}): ArmForceProfileRecord => {
  seq += 1;
  return {
    id: `fp-${seq}`,
    dateIso: '2026-12-20',
    protocol: 'iso_3x3',
    grip: 'pron',
    side: 'right',
    valueKg: 27,
    ...over,
  };
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
  saveCsvApkMock.mockReset();
  saveTextFileApkMock.mockReset();
  saveCsvApkMock.mockResolvedValue('saved');
  saveTextFileApkMock.mockResolvedValue('saved');
  localStorage.setItem('he_arm_consent_v1', '1');
  setLocale('ru');
});

afterEach(() => {
  setLocale('ru');
  cleanup();
});

describe('ArmForceProfileCard', () => {
  it('RU: сводка L/R, асимметрия, evidence с PMID и без raw enum', () => {
    saveArmForceProfileRecord(mk({ id: 'l', side: 'left', valueKg: 24 }));
    saveArmForceProfileRecord(mk({ id: 'r', side: 'right', valueKg: 30 }));
    const { container } = render(<ArmForceProfileCard />);
    const card = container.querySelector('[data-arm="force-profile-card"]') as HTMLElement;
    expect(card).toBeTruthy();
    const text = card.textContent || '';
    expect(text).toContain('Профиль силы');
    expect(text).toContain('Пронация');
    expect(text).toContain('24 кг');
    expect(text).toContain('30 кг');
    expect(text).toContain('Асимметрия L/R 20%');
    expect(text).toContain('наблюдение, не диагноз/не норматив');
    expect(text).toContain('40030076');
    expect(text).toContain('41696553');
    expect(text).toContain('наблюдение/практика, не норматив');
    expect(card.querySelectorAll('[data-arm="force-profile-row"]').length).toBe(2);
    expect(text).not.toContain('iso_3x3');
    expect(text).not.toContain('iso_3x20');
    expect(text).not.toMatch(/\bleft\b/);
    expect(text).not.toMatch(/\bpron\b/);
  });

  it('EN: переключает видимые подписи и aria на английский', () => {
    setLocale('en');
    saveArmForceProfileRecord(mk({ id: 'en1', side: 'right', valueKg: 30 }));
    const { container } = render(<ArmForceProfileCard />);
    const text = container.textContent || '';
    expect(text).toContain('Strength profile · isometric');
    expect(text).toContain('Summary by grip');
    expect(text).toContain('Pronation');
    expect(text).toContain('Right');
    expect(text).toContain('Plan vs fact');
    expect(text).toContain('Recent records');
    expect(text).not.toContain('Профиль силы');
    expect(screen.getByRole('button', { name: 'Save test' })).toBeTruthy();
    expect(screen.getByLabelText('Value, kg')).toBeTruthy();
    expect(screen.getByLabelText('Test date')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'CSV export' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeTruthy();
    expect(text).not.toContain('iso_3x3');
  });

  it('ввод значения и сохранение обновляет список и localStorage', async () => {
    const onToast = vi.fn();
    render(<ArmForceProfileCard onToast={onToast} />);
    expect(screen.getByText('Пока нет тестов — сохраните первый замер.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Значение, кг'), { target: { value: '31.5' } });
    fireEvent.change(screen.getByLabelText('Заметка'), { target: { value: 'тест старта' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить тест' }));
    await waitFor(() => expect(screen.getByText(/Тест сохранён/)).toBeTruthy());

    const saved = loadArmForceProfile();
    expect(saved).toHaveLength(1);
    expect(saved[0].valueKg).toBe(31.5);
    expect(saved[0].note).toBe('тест старта');
    expect(saved[0].protocol).toBe('iso_3x3');
    expect(saved[0].grip).toBe('pron');
    expect(saved[0].side).toBe('right');
    expect(document.querySelectorAll('[data-arm="force-profile-row"]').length).toBe(1);
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Тест сохранён'));
    expect((screen.getByLabelText('Значение, кг') as HTMLInputElement).value).toBe('');
  });

  it('ошибки валидации: пустые значения, диапазон, нечисло, дата', async () => {
    render(<ArmForceProfileCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить тест' }));
    await waitFor(() => expect(screen.getByText(/Укажите хотя бы одно/)).toBeTruthy());
    expect(loadArmForceProfile()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Значение, кг'), { target: { value: '999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить тест' }));
    await waitFor(() => expect(screen.getByText(/1–400 кг/)).toBeTruthy());
    expect(loadArmForceProfile()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Значение, кг'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить тест' }));
    await waitFor(() => expect(screen.getByText(/Числа должны быть корректными/)).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Значение, кг'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Дата теста'), { target: { value: '2026-02-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить тест' }));
    await waitFor(() => expect(screen.getByText(/корректную дату/)).toBeTruthy());
    expect(loadArmForceProfile()).toHaveLength(0);
  });

  it('удаление записи из списка и localStorage', async () => {
    saveArmForceProfileRecord(mk({ id: 'del-1', side: 'left', valueKg: 20, dateIso: '2026-12-18' }));
    saveArmForceProfileRecord(mk({ id: 'del-2', side: 'right', valueKg: 22, dateIso: '2026-12-19' }));
    render(<ArmForceProfileCard />);
    expect(document.querySelectorAll('[data-arm="force-profile-row"]').length).toBe(2);
    const delButtons = screen.getAllByRole('button', { name: /Удалить запись/ });
    expect(delButtons).toHaveLength(2);
    fireEvent.click(delButtons[0]);
    await waitFor(() => expect(document.querySelectorAll('[data-arm="force-profile-row"]').length).toBe(1));
    const left = loadArmForceProfile();
    expect(left).toHaveLength(1);
    expect(left[0].id).toBe('del-1');
    expect(screen.getByText('Запись удалена.')).toBeTruthy();
  });

  it('без согласия: подсказка, список пуст, сохранение не пишет и не падает', async () => {
    localStorage.removeItem('he_arm_consent_v1');
    const raw = JSON.stringify([mk({ id: 'hidden' })]);
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, raw);
    const { container } = render(<ArmForceProfileCard />);
    expect(container.querySelector('[data-arm="force-profile-card"]')).toBeTruthy();
    expect(screen.getByText(/чтобы сохранять и видеть профиль силы/)).toBeTruthy();
    expect(document.querySelectorAll('[data-arm="force-profile-row"]').length).toBe(0);
    fireEvent.change(screen.getByLabelText('Значение, кг'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить тест' }));
    await waitFor(() => expect(screen.getByText(/чтобы сохранять тесты силы/)).toBeTruthy());
    expect(loadArmForceProfile()).toEqual([]);
    expect(localStorage.getItem(ARM_FORCE_PROFILE_KEY)).toBe(raw);
  });

  it('экспорт CSV/JSON через apk-share и показ shareOutcomeLabel', async () => {
    saveArmForceProfileRecord(mk({ id: 'exp-1', valueKg: 27.5, note: '=cmd' }));
    render(<ArmForceProfileCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    await waitFor(() => expect(saveCsvApkMock).toHaveBeenCalledTimes(1));
    const [csvName, csvText] = saveCsvApkMock.mock.calls[0];
    expect(csvName).toBe('arm-force-profile.csv');
    expect(csvText).toContain('Пронация');
    expect(csvText).toContain("'=cmd");
    await waitFor(() => expect(screen.getByText(/CSV: 💾 Сохранено/)).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт JSON' }));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [jsonName, jsonText, jsonMime] = saveTextFileApkMock.mock.calls[0];
    expect(jsonName).toBe('arm-force-profile.json');
    expect(jsonMime).toBe('application/json');
    expect(JSON.parse(jsonText).records).toHaveLength(1);
    await waitFor(() => expect(screen.getByText(/JSON: 💾 Сохранено/)).toBeTruthy());
  });

  it('импорт JSON: валидные добавляются, невалидные считаются; лимит 200 КБ', async () => {
    render(<ArmForceProfileCard />);
    const input = screen.getByLabelText('Импорт JSON профиля силы') as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.accept).toBe('application/json,.json');

    const good1 = mk({ id: 'imp-1', dateIso: '2026-12-10', valueKg: 30 });
    const good2 = mk({ id: 'imp-2', dateIso: '2026-12-11', side: 'left', valueKg: 24 });
    const file = new File([JSON.stringify([good1, good2, { id: 'bad' }])], 'force.json', {
      type: 'application/json',
    });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText(/Импорт: принято 2, отклонено 1/)).toBeTruthy());
    const loaded = loadArmForceProfile();
    expect(loaded.map((r) => r.id)).toEqual(['imp-2', 'imp-1']);
    expect(document.querySelectorAll('[data-arm="force-profile-row"]').length).toBe(2);

    const big = new File(['x'.repeat(200 * 1024 + 1)], 'big.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [big] } });
    await waitFor(() => expect(screen.getByText(/больше 200 КБ/)).toBeTruthy());
    expect(loadArmForceProfile()).toHaveLength(2);
  });

  it('план vs факт: цель 30 при факте 27 → −10%, нет данных → «нет данных»', () => {
    saveArmForceProfileRecord(mk({ id: 't-1', side: 'right', valueKg: 27 }));
    render(<ArmForceProfileCard />);
    fireEvent.change(screen.getByLabelText('Цель, кг'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Задать цель' }));
    const targetsText = () => document.querySelector('[data-arm="force-profile-targets"]')?.textContent || '';
    expect(targetsText()).toContain('Пронация · Правая');
    expect(targetsText()).toContain('27 кг / цель 30 кг');
    expect(targetsText()).toContain('-10%');
    expect(targetsText()).not.toContain('iso_3x3');

    fireEvent.click(screen.getByRole('button', { name: 'Левая' }));
    fireEvent.change(screen.getByLabelText('Цель, кг'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Задать цель' }));
    expect(targetsText()).toContain('Пронация · Левая');
    expect(targetsText()).toContain('нет данных (цель 25 кг)');
    expect(screen.getByRole('button', { name: 'Сбросить цели' })).toBeTruthy();
  });

  it('EN и RU: строка план vs факт сохраняет примечание протокола и цель', () => {
    saveArmForceProfileRecord(mk({ id: 'proto-note-1', side: 'right', valueKg: 27 }));
    setLocale('en');
    const en = render(<ArmForceProfileCard />);
    fireEvent.change(screen.getByLabelText('Target, kg'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set target' }));
    const enText = en.container.querySelector('[data-arm="force-profile-targets"]')?.textContent || '';
    expect(enText).toContain('Pronation · Right (Isometric 3×3 s): 27 kg / target 30 kg (-10%)');
    expect(enText).not.toContain('Пронация');
    en.unmount();

    setLocale('ru');
    const ru = render(<ArmForceProfileCard />);
    fireEvent.change(screen.getByLabelText('Цель, кг'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Задать цель' }));
    const ruText = ru.container.querySelector('[data-arm="force-profile-targets"]')?.textContent || '';
    expect(ruText).toContain('Пронация · Правая (Изометрия 3×3 с): 27 кг / цель 30 кг (-10%)');
  });
});
