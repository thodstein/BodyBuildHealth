import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OplHistoryCard } from '../StudioOplCard';
import { StrengthAnalysisHub } from '../StrengthAnalysisHub';
import {
  fetchOPLHistory,
  oplToDotsHistory,
  parseOPLCsv,
  type OPLMeet,
} from '../../../../engines/openpowerlifting-import.engine';

// Сетевой путь мокается; parseOPLCsv/oplToDotsHistory остаются настоящими.
vi.mock('../../../../engines/openpowerlifting-import.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/openpowerlifting-import.engine')>();
  return { ...actual, fetchOPLHistory: vi.fn() };
});

const fetchMock = fetchOPLHistory as unknown as ReturnType<typeof vi.fn>;

const meet = (date: string, dots: number, federation = 'FPR'): OPLMeet => ({
  date,
  federation,
  totalKg: 500,
  bwKg: 83,
  dots,
  squatKg: 180,
  benchKg: 120,
  deadliftKg: 200,
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('OplHistoryCard — офлайн-кэш и загрузка по кнопке', () => {
  it('пустой кэш: «Нет данных OpenPowerlifting», подсказка, кнопка disabled без имени, сеть не вызывается', () => {
    render(<OplHistoryCard />);
    expect(screen.getByRole('heading', { level: 2, name: 'OpenPowerlifting — история DOTS' })).toBeTruthy();
    expect(screen.getByText('Нет данных OpenPowerlifting')).toBeTruthy();
    expect(screen.getByText(/Сохранённых стартов пока нет/)).toBeTruthy();

    const input = screen.getByLabelText('Имя атлета в OpenPowerlifting') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.className).toContain('tstudio-input');

    const btn = screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.className).toContain('tstudio-btn');
    expect(fetchMock).not.toHaveBeenCalled();

    // Дисклеймер и честный источник через Note source
    expect(screen.getByText(/Процентили и уровни — ориентир, не норматив/)).toBeTruthy();
    expect(
      screen.getByText(/OpenPowerlifting \(открытая база соревнований\) — колонки даты\/федерации\/DOTS/),
    ).toBeTruthy();
    expect(screen.getByText(/каноническая формула DOTS в приложении — relative-strength\.engine/)).toBeTruthy();
    expect(screen.queryByText(/DOTS — формула IPF GL\/DOTS/)).toBeNull();
    expect(screen.getByText(/минимум 3 символа/)).toBeTruthy();
  });

  it('имя короче 3 символов: кнопка disabled, подсказка «минимум 3 символа», сеть не вызывается', () => {
    render(<OplHistoryCard />);
    const input = screen.getByLabelText('Имя атлета в OpenPowerlifting') as HTMLInputElement;
    const btn = screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }) as HTMLButtonElement;
    expect(screen.getByText(/минимум 3 символа/)).toBeTruthy();

    for (const short of ['а', 'аб', '  аб  ']) {
      fireEvent.change(input, { target: { value: short } });
      expect(btn.disabled).toBe(true);
      fireEvent.click(btn);
    }
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'абв' } });
    expect(btn.disabled).toBe(false);
  });

  it('кэш he_opl_history: новые сверху, битые записи отброшены, показаны последние 10 и общий счёт', () => {
    const valid: OPLMeet[] = Array.from({ length: 12 }, (_, i) => {
      const month = String(i + 1).padStart(2, '0');
      return meet(`2024-${month}-15`, 300 + i * 5, i === 5 ? '' : 'FPR');
    });
    // Перемешанный порядок + мусор разных форм.
    const raw: unknown[] = [
      valid[4],
      { junk: true },
      valid[11],
      null,
      { date: '2024-01-01' },
      { dots: 320 },
      { date: '   ', dots: 320 },
      { date: '2024-02-02', dots: '320' },
      ...valid.filter((_, i) => i !== 4 && i !== 11),
    ];
    localStorage.setItem('he_opl_history', JSON.stringify(raw));

    render(<OplHistoryCard />);
    expect(fetchMock).not.toHaveBeenCalled();

    const table = screen.getByRole('table', { name: 'Старты OpenPowerlifting' });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows.length).toBe(10);
    expect(within(rows[0] as HTMLElement).getByText('15.12.2024')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('355')).toBeTruthy();
    expect(within(rows[9] as HTMLElement).getByText('15.03.2024')).toBeTruthy();
    expect(screen.queryByText('15.01.2024')).toBeNull();
    expect(screen.queryByText('15.02.2024')).toBeNull();
    expect(screen.getByText('В кэше 12 стартов · показаны последние 10')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);

    expect(screen.getByText(/DOTS от первого к последнему старту: 300 → 355 \(\+55\)/)).toBeTruthy();
    expect(screen.getByText('Лучший DOTS: 355 (15.12.2024)')).toBeTruthy();
    const chart = screen.getByRole('img', { name: /График DOTS по стартам OpenPowerlifting/ });
    expect(chart.querySelectorAll('circle').length).toBe(12);
  });

  it('совместимость с PLToolsCard: he_opl_history и he_opl_name читаются и отображаются', () => {
    // PLToolsCard пишет сырой массив OPLMeet и строку имени в те же ключи.
    const plToolsHistory: OPLMeet[] = [
      {
        date: '2024-03-10',
        federation: 'FPR',
        totalKg: 500,
        bwKg: 83,
        dots: 320,
        squatKg: 180,
        benchKg: 120,
        deadliftKg: 200,
      },
      {
        date: '2025-05-18',
        federation: 'FPR',
        totalKg: 530,
        bwKg: 83,
        dots: 355.5,
        squatKg: 190,
        benchKg: 130,
        deadliftKg: 210,
      },
    ];
    localStorage.setItem('he_opl_history', JSON.stringify(plToolsHistory));
    localStorage.setItem('he_opl_name', 'Иванов');

    render(<OplHistoryCard />);
    expect((screen.getByLabelText('Имя атлета в OpenPowerlifting') as HTMLInputElement).value).toBe('Иванов');
    expect(fetchMock).not.toHaveBeenCalled();

    const rows = screen.getByRole('table', { name: 'Старты OpenPowerlifting' }).querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(within(rows[0] as HTMLElement).getByText('18.05.2025')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('355,5')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('10.03.2024')).toBeTruthy();
    expect(screen.getByText(/DOTS от первого к последнему старту: 320 → 355,5 \(\+35,5\)/)).toBeTruthy();
  });

  it('кэш из 5000 записей: без RangeError, новый старт сверху, окно спарклайна 30 точек', () => {
    const big: OPLMeet[] = Array.from({ length: 5000 }, (_, i) => {
      if (i === 0) return meet('2025-12-31', 400);
      const month = String((Math.floor(i / 28) % 12) + 1).padStart(2, '0');
      const day = String((i % 28) + 1).padStart(2, '0');
      return meet(`2024-${month}-${day}`, 300 + (i % 100));
    });
    localStorage.setItem('he_opl_history', JSON.stringify(big));

    render(<OplHistoryCard />);
    expect(fetchMock).not.toHaveBeenCalled();
    const rows = screen.getByRole('table', { name: 'Старты OpenPowerlifting' }).querySelectorAll('tbody tr');
    expect(rows.length).toBe(10);
    expect(within(rows[0] as HTMLElement).getByText('31.12.2025')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('400')).toBeTruthy();
    expect(screen.getByText('В кэше 500 стартов · показаны последние 10')).toBeTruthy();
    const chart = screen.getByRole('img', { name: /График DOTS по стартам OpenPowerlifting/ });
    expect(chart.querySelectorAll('circle').length).toBe(30);
    expect(chart.querySelector('polyline')?.getAttribute('points')?.split(' ').length).toBe(30);
  });

  it('битый кэш не роняет карточку, а имя подставляется из he_opl_name без сетевых запросов', () => {
    localStorage.setItem('he_opl_history', '{not-json');
    localStorage.setItem('he_opl_name', 'Петров');
    render(<OplHistoryCard />);
    expect(screen.getByText('Нет данных OpenPowerlifting')).toBeTruthy();
    const input = screen.getByLabelText('Имя атлета в OpenPowerlifting') as HTMLInputElement;
    expect(input.value).toBe('Петров');
    const btn = screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    cleanup();
    localStorage.setItem('he_opl_history', JSON.stringify({ not: 'array' }));
    render(<OplHistoryCard />);
    expect(screen.getByText('Нет данных OpenPowerlifting')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('кнопка «Загрузить из OpenPowerlifting»: сеть только по клику, сохранение ключей и показ DOTS-тренда', async () => {
    const fetched = [meet('2024-03-10', 320, 'FPR'), meet('2025-05-18', 355.5, 'IPF')];
    fetchMock.mockResolvedValueOnce(fetched);

    render(<OplHistoryCard />);
    fireEvent.change(screen.getByLabelText('Имя атлета в OpenPowerlifting'), { target: { value: '  Иванов  ' } });
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }));
    await waitFor(() => expect(screen.getByRole('table', { name: 'Старты OpenPowerlifting' })).toBeTruthy());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('Иванов');
    expect(localStorage.getItem('he_opl_name')).toBe('Иванов');
    const saved = JSON.parse(localStorage.getItem('he_opl_history') || '[]') as OPLMeet[];
    expect(saved).toHaveLength(2);
    expect(saved[0].date).toBe('2025-05-18');

    const rows = screen.getByRole('table', { name: 'Старты OpenPowerlifting' }).querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(within(rows[0] as HTMLElement).getByText('18.05.2025')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('IPF')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('355,5')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('10.03.2024')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('FPR')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('320')).toBeTruthy();

    expect(screen.getByText(/DOTS от первого к последнему старту: 320 → 355,5 \(\+35,5\)/)).toBeTruthy();
    expect(screen.getByText('Лучший DOTS: 355,5 (18.05.2025)')).toBeTruthy();
    expect(screen.getByRole('img', { name: /График DOTS по стартам OpenPowerlifting/ })).toBeTruthy();
    expect(screen.getByText(/Загружено 2 старта с OpenPowerlifting · Иванов/)).toBeTruthy();
  });

  it('на время запроса кнопка disabled, затем снова активна', async () => {
    let resolveFetch: (meets: OPLMeet[]) => void = () => {};
    fetchMock.mockReturnValueOnce(
      new Promise<OPLMeet[]>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<OplHistoryCard />);
    fireEvent.change(screen.getByLabelText('Имя атлета в OpenPowerlifting'), { target: { value: 'Иванов' } });
    const btn = screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);

    fireEvent.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('Загружаем историю');

    await act(async () => {
      resolveFetch([meet('2024-03-10', 320)]);
    });
    await waitFor(() => expect(btn.disabled).toBe(false));
    expect(btn.getAttribute('aria-busy')).toBeNull();
    expect(screen.getByRole('table', { name: 'Старты OpenPowerlifting' })).toBeTruthy();
  });

  it('ошибка сети: честный текст, старый кэш и его список сохранены', async () => {
    const old = [meet('2022-01-15', 210, 'FPR')];
    localStorage.setItem('he_opl_history', JSON.stringify(old));
    fetchMock.mockRejectedValueOnce(new Error('сеть недоступна'));

    render(<OplHistoryCard />);
    fireEvent.change(screen.getByLabelText('Имя атлета в OpenPowerlifting'), { target: { value: 'Иванов' } });
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }));

    await waitFor(() =>
      expect(screen.getByText(/Не удалось загрузить историю из OpenPowerlifting: сеть недоступна/)).toBeTruthy(),
    );
    expect(screen.getByText(/Сохранённый кэш не изменён/)).toBeTruthy();
    expect(localStorage.getItem('he_opl_name')).toBeNull();
    const cached = JSON.parse(localStorage.getItem('he_opl_history') || '[]') as OPLMeet[];
    expect(cached).toHaveLength(1);
    expect(cached[0].date).toBe('2022-01-15');

    const rows = screen.getByRole('table', { name: 'Старты OpenPowerlifting' }).querySelectorAll('tbody tr');
    expect(rows.length).toBe(1);
    expect(within(rows[0] as HTMLElement).getByText('15.01.2022')).toBeTruthy();
  });

  it('пустой ответ OpenPowerlifting: «не вернул данных», кэш не перезаписывается', async () => {
    const old = [meet('2022-01-15', 210, 'FPR')];
    localStorage.setItem('he_opl_history', JSON.stringify(old));
    fetchMock.mockResolvedValueOnce([]);

    render(<OplHistoryCard />);
    fireEvent.change(screen.getByLabelText('Имя атлета в OpenPowerlifting'), { target: { value: 'Неизвестный' } });
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }));

    await waitFor(() =>
      expect(screen.getByText(/OpenPowerlifting не вернул данных по запросу «Неизвестный»/)).toBeTruthy(),
    );
    expect(screen.getByText(/Сохранённый кэш не изменён/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('he_opl_history') || '[]')).toHaveLength(1);
    expect(localStorage.getItem('he_opl_name')).toBeNull();
    expect(screen.getByRole('table', { name: 'Старты OpenPowerlifting' }).querySelectorAll('tbody tr').length).toBe(1);
  });

  it('ошибка записи в localStorage (квота): честная заметка, но загруженный список показан', async () => {
    fetchMock.mockResolvedValueOnce([meet('2024-03-10', 320), meet('2025-05-18', 355.5)]);
    // В setup.ts localStorage — мок-объект с собственными методами, не Storage.prototype.
    const setItemSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    render(<OplHistoryCard />);
    fireEvent.change(screen.getByLabelText('Имя атлета в OpenPowerlifting'), { target: { value: 'Иванов' } });
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }));

    await waitFor(() => expect(screen.getByRole('table', { name: 'Старты OpenPowerlifting' })).toBeTruthy());
    expect(screen.getByText(/сохранить её в кэш браузера не удалось/)).toBeTruthy();
    expect(screen.getByText(/Загружено 2 старта с OpenPowerlifting/)).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Старты OpenPowerlifting' }).querySelectorAll('tbody tr').length).toBe(2);
    expect(localStorage.getItem('he_opl_history')).toBeNull();
    expect(setItemSpy).toHaveBeenCalled();
  });

  it('частичная запись кэша: если второй ключ не записался, история откатывается, заметка честная, список показан', async () => {
    const oldRaw = JSON.stringify([meet('2022-01-15', 210, 'FPR')]);
    localStorage.setItem('he_opl_history', oldRaw);
    localStorage.setItem('he_opl_name', 'Старое');
    fetchMock.mockResolvedValueOnce([meet('2024-03-10', 320), meet('2025-05-18', 355.5)]);

    const originalSetItem = window.localStorage.setItem;
    const setItemSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_opl_name') throw new Error('QuotaExceededError');
      originalSetItem.call(window.localStorage, key, value);
    });

    render(<OplHistoryCard />);
    fireEvent.change(screen.getByLabelText('Имя атлета в OpenPowerlifting'), { target: { value: 'НовоеИмя' } });
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить из OpenPowerlifting' }));

    await waitFor(() => expect(screen.getByRole('table', { name: 'Старты OpenPowerlifting' })).toBeTruthy());
    expect(screen.getByText(/кэш оставлен без изменений/)).toBeTruthy();
    expect(screen.getByText(/Загружено 2 старта с OpenPowerlifting · НовоеИмя/)).toBeTruthy();
    expect(localStorage.getItem('he_opl_history')).toBe(oldRaw);
    expect(localStorage.getItem('he_opl_name')).toBe('Старое');
    const rows = screen.getByRole('table', { name: 'Старты OpenPowerlifting' }).querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(within(rows[0] as HTMLElement).getByText('18.05.2025')).toBeTruthy();
    expect(setItemSpy).toHaveBeenCalled();
  });

  it('StrengthAnalysisHub: карточка OPL смонтирована в «Аналитике» и не ходит в сеть на маунте', () => {
    localStorage.setItem('he_opl_history', JSON.stringify([meet('2024-03-10', 320)]));

    render(<StrengthAnalysisHub initialMode="analytics" />);
    expect(screen.getByRole('heading', { level: 2, name: 'OpenPowerlifting — история DOTS' })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Старты OpenPowerlifting' })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('openpowerlifting-import.engine — парсинг CSV и DOTS-история', () => {
  it('parseOPLCsv читает колонки OPLMeet и отбрасывает строки без даты/тотала', () => {
    const csv = [
      'Date,Federation,Total,BodyweightKg,DOTS,BestSquatKg,BestBenchKg,BestDeadliftKg',
      '2024-03-10,FPR,500,83,320.5,180,120,200',
      '2025-05-18,IPF,530,83,355,190,130,210',
      '2024-01-01,FPR,0,83,0,0,0,0',
      ',FPR,400,83,280,150,100,150',
    ].join('\n');
    const parsed = parseOPLCsv(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      date: '2024-03-10',
      federation: 'FPR',
      totalKg: 500,
      bwKg: 83,
      dots: 320.5,
      squatKg: 180,
      benchKg: 120,
      deadliftKg: 200,
    });
    expect(parsed[1].dots).toBe(355);
  });

  it('oplToDotsHistory сортирует точки по дате по возрастанию', () => {
    const hist = oplToDotsHistory([meet('2025-05-18', 355), meet('2024-03-10', 320)]);
    expect(hist).toEqual([
      { date: '2024-03-10', dots: 320 },
      { date: '2025-05-18', dots: 355 },
    ]);
  });
});
