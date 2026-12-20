/**
 * support-diary-fixes.test.tsx — регрессии дневника поддержки БАД (21.12.2026):
 * - ручные вещества видны в «Сегодня» даже без плана и убираются;
 * - черновик заметок не затирается сменой настроения;
 * - ручной ввод в журнале негативного опыта не пропадает после первого символа;
 * - печать/PDF идёт через общий слой printHtmlApk, без window.open/document.write;
 * - карточка комплаенса показывает человеческие имена веществ.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { SupportDiaryView } from '../SupportDiaryView';
import { SupplementComplianceCard } from '../SupplementComplianceCard';
import { SUPPORT_CATALOG_DATA } from '../../../../data/support-catalog-data';
import '../../../../data/support-catalog-init';
import { printHtmlApk } from '../../../../core/apk-share';

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: vi.fn(async () => 'saved'),
}));

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('support diary fixes', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
    vi.mocked(printHtmlApk).mockClear();
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  it('вещество, добавленное вручную, видно в «Сегодня» даже без плана и убирается', () => {
    const { getByText, getByPlaceholderText, queryByText } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('+ Добавить вещество (не из плана)'));
    fireEvent.change(getByPlaceholderText('Своё название…'), { target: { value: 'Магний тест' } });
    fireEvent.click(getByText('＋'));

    expect(queryByText('Нет активного плана поддержки'), 'пустая заглушка не мешает списку').toBeNull();
    expect(getByText('Магний тест'), 'ручное вещество видно в списке дня').toBeTruthy();
    expect(getByText(/Активный план не выбран/)).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(stored[0].substances['custom_Магний тест'].taken).toBe(true);

    fireEvent.click(getByText('🗑 Убрать из дня'));
    const after = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    expect(after[0].substances['custom_Магний тест']).toBeUndefined();
    expect(queryByText('Магний тест')).toBeNull();
  });

  it('черновик заметок не затирается при выборе настроения и сохраняется', () => {
    const { getByPlaceholderText, getByText } = render(<SupportDiaryView s={{}} />);
    const ta = getByPlaceholderText('Самочувствие, особенности приёма, наблюдения…') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'черновик дня' } });
    fireEvent.click(getByText('Отлично'));
    expect(ta.value, 'черновик цел после смены настроения').toBe('черновик дня');

    fireEvent.click(getByText('💾 Сохранить заметки'));
    const stored = JSON.parse(localStorage.getItem('he_support_diary') || '[]');
    const today = stored.find((e: { date: string }) => e.date === todayStr());
    expect(today.notes).toBe('черновик дня');
    expect(today.mood).toBe(5);
  });

  it('журнал негативного опыта: ручное название набирается целиком и сохраняется', () => {
    const { getByText, getByPlaceholderText } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('+ Добавить негативный опыт'));
    const manual = getByPlaceholderText('или введите название вручную') as HTMLInputElement;
    fireEvent.change(manual, { target: { value: 'М' } });
    expect(manual.value, 'поле не исчезает после первого символа').toBe('М');
    fireEvent.change(manual, { target: { value: 'Мой препарат' } });
    fireEvent.click(getByText('🚫 Сохранить'));

    const st = JSON.parse(localStorage.getItem('he_autocalc_state') || '{}');
    expect(st.journal.negative.length).toBe(1);
    expect(st.journal.negative[0].substanceId).toBe('custom_Мой препарат');
    expect(st.journal.negative[0].date).toBe(todayStr());
    expect(getByText(/Мой препарат/)).toBeTruthy();
  });

  it('PDF/печать идут через printHtmlApk из обоих мест (Today и Статистика)', () => {
    localStorage.setItem('he_support_plan_result', JSON.stringify(['plan_a']));
    const { getByText } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('📄 PDF'));
    expect(printHtmlApk).toHaveBeenCalledTimes(1);
    const [html, filename] = vi.mocked(printHtmlApk).mock.calls[0];
    expect(String(html)).toContain('Дневник приёма БАД');
    expect(String(filename)).toMatch(/^support-diary-\d{4}-\d{2}-\d{2}\.html$/);

    fireEvent.click(getByText('📈 Статистика'));
    fireEvent.click(getByText('🖨 Экспорт дневника (PDF / печать)'));
    expect(printHtmlApk).toHaveBeenCalledTimes(2);
  });

  it('исходники дневника и жалоб без native-hostile window.open/document.write/checkbox', () => {
    const read = (f: string) =>
      fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', f), 'utf-8');
    const diary = read('SupportDiaryView.tsx');
    const complaints = read('ComplaintsTab.tsx');
    for (const src of [diary, complaints]) {
      expect(src).not.toContain('window.open');
      expect(src).not.toContain('document.write');
    }
    expect(diary).not.toMatch(/type=\{?["']checkbox["']/);
    expect(diary).toContain('printHtmlApk');
    expect(complaints).toContain('printHtmlApk');
  });

  it('карточка комплаенса показывает имена каталога и custom_ без префикса', () => {
    const pair = Object.entries(SUPPORT_CATALOG_DATA).find(([id, e]) => {
      const name = (e as { nameRu?: string; name?: string }).nameRu || (e as { name?: string }).name || '';
      return !!name && name !== id;
    });
    expect(pair, 'в каталоге есть запись с человеческим именем').toBeTruthy();
    const [id, cat] = pair!;
    const expectedName = (cat as { nameRu?: string; name?: string }).nameRu || (cat as { name?: string }).name || id;
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: todayStr(), substances: { [id]: { taken: true } } }]),
    );
    const { container } = render(<SupplementComplianceCard planSubs={[id]} />);
    expect(container.textContent).toContain(expectedName);
    cleanup();

    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: todayStr(), substances: { custom_МойБАД: { taken: true } } }]),
    );
    const second = render(<SupplementComplianceCard planSubs={['custom_МойБАД']} />);
    expect(second.container.textContent).toContain('МойБАД');
    expect(second.container.textContent).not.toContain('custom_МойБАД');
  });
});
