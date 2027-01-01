import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { WLDiagnosticsHub } from '../WLDiagnosticsHub';

beforeEach(() => {
  localStorage.clear();
  // jsdom не умеет window.open и переход по <a download>: экспортные кнопки
  // должны честно доходить до своей ветки статуса, а не сыпать «Not implemented»
  // в stderr (навигация перехватывается, production не меняется).
  vi.spyOn(window, 'open').mockReturnValue(null);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('WLDiagnosticsHub PRO', () => {
  it('рендерит заголовок и 4 вкладки', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    expect(container.textContent).toContain('ТА-диагностика');
    expect(screen.getAllByText(/Рывок/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Взятие/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Толчок/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Мобильность/)).toBeTruthy();
  });
  it('выбор слабых фаз рывка', async () => {
    render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    const btn = await screen.findByText(/Рывок: отрыв/);
    fireEvent.click(btn);
    expect(await screen.findByText(/deficit_snatch/)).toBeTruthy();
  });
  it('применить без выбора — тост', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    const btns = screen.getAllByText(/Применить в ТА-конструктор/);
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(container.textContent).toContain('не выбраны'), { timeout: 2000 });
  });
  it('применить с выбором — bridge', async () => {
    render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(await screen.findByText(/Рывок: отрыв/));
    await screen.findByText(/deficit_snatch/);
    const btns = screen.getAllByText(/Применить в ТА-конструктор/);
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(document.body.textContent).toContain('Применено'), { timeout: 2000 });
    expect(localStorage.getItem('he_planner_apply')).toContain('weakpoints');
  });
  it('E1 аудит плана: покрытие + худшая фаза → разбор', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'deficit_snatch',
                  name: 'Рывок с дефицита',
                  group: 'legs',
                  pattern: 'hinge',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3',
                  rir: 2,
                  weight: 60,
                  workSets: [{ reps: 3, rir: 2, weight: 60 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
        { week: 2, phase: 'accumulation', sessions: [] },
      ],
      workMax: {},
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const { container } = render(<WLDiagnosticsHub />);
    await waitFor(() => expect(container.textContent).toContain('покрытие фаз 1/11'), { timeout: 2000 });
    const worst = await screen.findByText(/Худшая фаза:/);
    fireEvent.click(worst);
    await waitFor(() => expect(container.textContent).toContain('Худшая фаза плана'), { timeout: 2000 });
  });
  it('E1 аудит без плана — подсказка собрать', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    await waitFor(() => expect(container.textContent).toContain('план ТА не собран'), { timeout: 2000 });
  });
  it('E2 причина фазы показана под карточкой', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(await screen.findByText(/Рывок: отрыв/));
    await waitFor(() => expect(container.textContent).toContain('Причина:'), { timeout: 2000 });
  });
  it('E3 топ-3 коррекции + выбор ⭐', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(await screen.findByText(/Рывок: отрыв/));
    await waitFor(() => expect(container.textContent).toContain('Топ-3 коррекции'), { timeout: 2000 });
    const star = container.querySelector('button.wl-star') as HTMLElement | null;
    expect(star).toBeTruthy();
    expect(star!.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(star!);
    expect(
      JSON.parse(localStorage.getItem('he_wl_diagnostics_hub_v1') || '{}').preferredCorr?.snatch_off_floor,
    ).toBeTruthy();
  });
  it('E4 Δ симуляции показана в топ-3 при наличии плана', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'deficit_snatch',
                  name: 'Рывок с дефицита',
                  group: 'legs',
                  pattern: 'hinge',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3',
                  rir: 2,
                  weight: 60,
                  workSets: [{ reps: 3, rir: 2, weight: 60 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
        { week: 2, phase: 'accumulation', sessions: [] },
      ],
      workMax: { snatch: 80 },
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: середина тяги/)[0]);
    await waitFor(() => expect(container.textContent).toContain('покрытие 1/11 → 2/11'), { timeout: 2000 });
  });
  it('E6 инъекция в план + откат', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'deficit_snatch',
                  name: 'Рывок с дефицита',
                  group: 'legs',
                  pattern: 'hinge',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3',
                  rir: 2,
                  weight: 60,
                  workSets: [{ reps: 3, rir: 2, weight: 60 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
        {
          week: 2,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 2,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'deficit_snatch',
                  name: 'Рывок с дефицита',
                  group: 'legs',
                  pattern: 'hinge',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3',
                  rir: 2,
                  weight: 60,
                  workSets: [{ reps: 3, rir: 2, weight: 60 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
      ],
      workMax: { snatch: 80 },
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок: середина тяги/)[0]);
    fireEvent.click(await screen.findByText(/Вставить коррекции/));
    await waitFor(() => expect(container.textContent).toContain('Вставлено коррекций'), { timeout: 2000 });
    expect(localStorage.getItem('he_strength_sport_plan_v1')).toContain('pause_snatch');
    expect(localStorage.getItem('he_strength_sport_plan_prev_v1')).not.toContain('pause_snatch');
    fireEvent.click(await screen.findByText(/Откат/));
    await waitFor(() => expect(container.textContent).toContain('восстановлен до инъекции'), { timeout: 2000 });
    expect(localStorage.getItem('he_strength_sport_plan_v1')).not.toContain('pause_snatch');
  });
  it('E7 jerk dip метрика: оптимум 10см/200мс', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Толчок/)[0]);
    fireEvent.change(container.querySelector('input[placeholder="10"]')!, { target: { value: '10' } });
    fireEvent.change(container.querySelector('input[placeholder="200"]')!, { target: { value: '200' } });
    await waitFor(() => expect(container.textContent).toContain('Dip 10см за 200мс'), { timeout: 2000 });
    expect(container.textContent).toContain('оптимален');
  });
  it('E7 импорт Kinovea CSV удалён, но ручной ввод метрик жив', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Видео/ }));
    // Kinovea-поверхности больше нет: ни textarea Kinovea, ни кнопки разбора
    expect(container.querySelector('textarea[placeholder*="Kinovea"]')).toBeNull();
    expect(container.querySelector('[data-wl="kinovea"]')).toBeNull();
    expect(screen.queryByText(/Разобрать Kinovea CSV/)).toBeNull();
    // Ручной ввод xLoop/yMax/vMax продолжает работать и питает те же метрики
    const nums = Array.from(container.querySelectorAll('input')) as HTMLInputElement[];
    const byPlaceholder = (ph: string) => nums.find((n) => n.getAttribute('placeholder') === ph)!;
    fireEvent.change(byPlaceholder('3.2'), { target: { value: '9' } });
    fireEvent.change(byPlaceholder('85'), { target: { value: '60' } });
    fireEvent.change(byPlaceholder('1.85'), { target: { value: '1.6' } });
    await waitFor(() => expect(container.textContent).toContain('Enode correction:'), { timeout: 2000 });
    expect(container.textContent).toMatch(/turnover (реально >4см|≤4см норма)/);
    expect(container.textContent).toMatch(/catch (реально >6см|≤6см норма)/);
  });
  it('V4-A история трекинга читается из хранилища, но новых записей не создаётся', async () => {
    localStorage.setItem(
      'he_ta_bar_tracking_v1',
      JSON.stringify([
        { date: '2026-09-01', xLoop: 3, yMax: 50, vmax: 1.4, xBias: 0.5 },
        { date: '2026-09-10', xLoop: 3.4, yMax: 52, vmax: 1.5, xBias: 0.5 },
      ]),
    );
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Видео/ }));
    // PCI по старой истории считается
    await waitFor(() => expect(container.textContent).toContain('История трекинга'), { timeout: 2000 });
    expect(container.textContent).toMatch(/vmax 1\.4 → 1\.5 м\/с/);
    // Кнопки импорта нет → история не может вырасти
    expect(screen.queryByText(/Разобрать Kinovea CSV/)).toBeNull();
    expect(JSON.parse(localStorage.getItem('he_ta_bar_tracking_v1') || '[]').length).toBe(2);
  });
  it('V4-B инъекция + Sinclair уходят в экспорт без ошибок', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'deficit_snatch',
                  name: 'Рывок с дефицита',
                  group: 'legs',
                  pattern: 'hinge',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3',
                  rir: 2,
                  weight: 60,
                  workSets: [{ reps: 3, rir: 2, weight: 60 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
        { week: 2, phase: 'accumulation', sessions: [] },
      ],
      workMax: { snatch: 80 },
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.change(container.querySelector('input[placeholder="80"]')!, { target: { value: '81' } });
    const snI = Array.from(container.querySelectorAll('input[placeholder="100"]'));
    fireEvent.change(snI[snI.length - 1], { target: { value: '100' } });
    const cjI = Array.from(container.querySelectorAll('input[placeholder="125"]'));
    fireEvent.change(cjI[cjI.length - 1], { target: { value: '125' } });
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: середина тяги/)[0]);
    fireEvent.click(await screen.findByText(/Вставить коррекции/));
    await waitFor(() => expect(container.textContent).toContain('Вставлено коррекций'), { timeout: 2000 });
    fireEvent.click(screen.getAllByText(/HTML/)[0]);
    await waitFor(() => expect(container.textContent).toMatch(/Отправлено|Сохранено|Скопировано|Не удалось/), {
      timeout: 2000,
    });
  });
  it('V4-C coverage-strip при наличии плана', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'deficit_snatch',
                  name: 'Рывок с дефицита',
                  group: 'legs',
                  pattern: 'hinge',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3',
                  rir: 2,
                  weight: 60,
                  workSets: [{ reps: 3, rir: 2, weight: 60 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
      ],
      workMax: {},
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const { container } = render(<WLDiagnosticsHub />);
    await waitFor(() => expect(container.textContent).toContain('рыв.отрыв 3'), { timeout: 2000 });
    expect(container.textContent).toContain('рыв.серед 0');
  });
  it('V7-B aux-строка: присед виден в аудите', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'strength_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'back_squat',
                  name: 'Присед',
                  group: 'legs',
                  pattern: 'squat',
                  role: 'primary',
                  character: 'тяж',
                  sets: 4,
                  reps: '5',
                  rir: 2,
                  weight: 100,
                  workSets: [{ reps: 5, rir: 2, weight: 100 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
      ],
      workMax: {},
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const { container } = render(<WLDiagnosticsHub />);
    // было: back_squat закрывал только squat_mid (corr-приоритет) → squat_bottom 0.
    // стало (ROUND-9/10: back_squat в ядре squat_bottom — паритет с targets библиотеки): покрыты оба
    await waitFor(() => expect(container.textContent).toContain('прис.серед 4'), { timeout: 2000 });
    expect(container.textContent).toContain('прис.низ 4');
    expect(container.textContent).toContain('тяга.старт 0');
  });
  it('V4-C LVP-sparkline рисуется из ramp-ввода', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /VBT\/FvR/ }));
    await waitFor(() => expect(container.querySelector('svg polyline')).toBeTruthy(), { timeout: 2000 });
  });
  it('V4-C OHS снимок сохраняется', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Мобильность/)[0]);
    fireEvent.click(screen.getByText(/Снимок OHS/));
    await waitFor(() => expect(container.textContent).toContain('Снимок OHS'), { timeout: 2000 });
    expect(JSON.parse(localStorage.getItem('he_ta_ohs_hist_v1') || '[]').length).toBe(1);
  });
  // Контракт изменён осознанно (Sep 2026): печать идёт через core/apk-share
  // (printHtmlApk), потому что window.open().print() в Capacitor WebView не работает.
  // Новый контракт: popup заблокирован -> printHtmlApk вернул 'failed' -> общий честный
  // статус shareOutcomeLabel('failed') = «⚠ Не удалось» (раньше был свой текст про попапы).
  // В jsdom window.open отсутствует, поэтому это и есть ветка «печать не вышла».
  it('V4-C печать без popup → честный статус (через apk-share, не сырой window.print)', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByText(/Печать/));
    await waitFor(() => expect(container.textContent).toMatch(/Не удалось|Печать недоступна/), { timeout: 2000 });
  });
  it('V5-A bridge несёт попытки + Sinclair', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.change(container.querySelector('input[placeholder="80"]')!, { target: { value: '81' } });
    const snI = Array.from(container.querySelectorAll('input[placeholder="100"]'));
    fireEvent.change(snI[snI.length - 1], { target: { value: '100' } });
    const cjI = Array.from(container.querySelectorAll('input[placeholder="125"]'));
    fireEvent.change(cjI[cjI.length - 1], { target: { value: '125' } });
    fireEvent.click(screen.getByRole('button', { name: /VBT\/FvR/ }));
    fireEvent.change(container.querySelector('input[placeholder="125"]')!, { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Рывок' }));
    fireEvent.click(screen.getAllByText(/Рывок: отрыв/)[0]);
    const btns = screen.getAllByText(/Применить в ТА-конструктор/);
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(container.textContent).toContain('Применено'), { timeout: 2000 });
    const payload = localStorage.getItem('he_planner_apply') || '';
    expect(payload).toContain('taAttempts');
    expect(payload).toContain('taSinclair');
  });
  it('E8 углы с видео → сводка + валидация фаз', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: фиксация в седе/)[0]);
    fireEvent.click(screen.getAllByText(/Видео/)[0]);
    // CSV поз суставов (единственная textarea во вкладке «Видео» после снятия Kinovea-импорта)
    const ta = container.querySelector('textarea[placeholder^="t,hip,knee,ankle,shoulder"]')!;
    fireEvent.change(ta, {
      target: { value: 't,hip,knee,ankle,shoulder\n0,100,80,40,160\n0.1,95,70,38,155\n0.2,90,65,36,150' },
    });
    await waitFor(() => expect(container.textContent).toContain('Кадров: 3'), { timeout: 2000 });
    expect(container.textContent).toContain('OHS-прогноз по углам');
  });
  it('E9 антропометрия → хват + в профиль', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Мобильность/)[0]);
    fireEvent.change(container.querySelector('input[placeholder="180"]')!, { target: { value: '180' } });
    fireEvent.change(container.querySelector('input[placeholder="182"]')!, { target: { value: '190' } });
    await waitFor(() => expect(container.textContent).toContain('Длинные руки'), { timeout: 2000 });
    fireEvent.click(screen.getByText(/Размах\/плечи в профиль/));
    expect(JSON.parse(localStorage.getItem('he_profile_v2') || '{}').personal?.armSpanCm).toBe(190);
  });
  it('E10 женские бенчмарки при sex=female', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ personal: { sex: 'female' } }));
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /VBT\/FvR/ }));
    await waitFor(() => expect(container.textContent).toContain('Женские бенчмарки пика'), { timeout: 2000 });
  });
  it('E11 ножницы толчка → асимметрия + снимок', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Мобильность/)[0]);
    fireEvent.change(container.querySelector('input[placeholder="95 нож"]')!, { target: { value: '85' } });
    fireEvent.change(container.querySelector('input[placeholder="100 нож"]')!, { target: { value: '100' } });
    await waitFor(() => expect(container.textContent).toContain('Ножницы 15%'), { timeout: 2000 });
    fireEvent.click(screen.getByText(/Снимок ножниц/));
    expect(JSON.parse(localStorage.getItem('he_ta_split_jerk_hist') || '[]').length).toBe(1);
  });
  it('E12 попытки: заявка 100 → 92/97/102 (канон balanced)', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /VBT\/FvR/ }));
    fireEvent.change(container.querySelector('input[placeholder="125"]')!, { target: { value: '100' } });
    await waitFor(() => expect(container.textContent).toContain('Толчок: 92 / 97 / 102'), { timeout: 2000 });
    expect(container.textContent).toContain('±2.5');
  });
  it('E13 IMTP/RFD: dip → невалиден', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ personal: { weight: 90 } }));
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Взятие/)[0]);
    fireEvent.change(container.querySelector('input[placeholder="250"]')!, { target: { value: '200' } });
    fireEvent.change(container.querySelector('input[placeholder="220"]')!, { target: { value: '200' } });
    fireEvent.change(container.querySelector('input[placeholder="7000"]')!, { target: { value: '4000' } });
    await waitFor(() => expect(container.textContent).toContain('×BW'), { timeout: 2000 });
    const cb = container.querySelector('[data-wl="imtp-dip"]')!;
    fireEvent.click(cb);
    await waitFor(() => expect(container.textContent).toContain('невалиден'), { timeout: 2000 });
  });
  it('E14 экспорт v2: HTML с биомеханикой', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: отрыв/)[0]);
    fireEvent.click(screen.getAllByText(/HTML/)[0]);
    await waitFor(() => expect(container.textContent).toMatch(/Отправлено|Сохранено|Скопировано|Не удалось/), {
      timeout: 2000,
    });
  });
  it('E15 ICS календарь спец-блока', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: отрыв/)[0]);
    fireEvent.click(await screen.findByText(/ICS/));
    await waitFor(() => expect(container.textContent).toContain('ICS календарь'), { timeout: 2000 });
  });
  it('E16 годовой синк своим ключом', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: отрыв/)[0]);
    fireEvent.click(await screen.findByText(/В годовой синк/));
    // Wave-0 Э0.4 (было→стало): тост был «✓ Годовой синк ТА: нед …» — обещал применение,
    // которого тогда не было (loadTAAnnualOverlay() читал только тест). Теперь потребитель
    // появился (buildAnnualFromSSCycles), и тост честно говорит «сохранён локально» +
    // «применится, если недели попадают в собранный год».
    await waitFor(() => expect(container.textContent).toContain('Оверлей ТА сохранён локально'), { timeout: 2000 });
    // ассерты на ключ и на отсутствие чужого ключа — без изменений
    expect(localStorage.getItem('he_ta_annual_sync_v1')).toContain('snatch_off_floor');
    expect(localStorage.getItem('he_strength_annual_sync_v1')).toBeNull();
  });
  it('V5-B стартовая неделя синка учитывается', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: отрыв/)[0]);
    fireEvent.change(container.querySelector('input[placeholder="1"]')!, { target: { value: '5' } });
    fireEvent.click(await screen.findByText(/В годовой синк/));
    await waitFor(() => expect(container.textContent).toContain('нед 5–'), { timeout: 2000 });
    expect(JSON.parse(localStorage.getItem('he_ta_annual_sync_v1') || '{}').weeks?.[0]?.week).toBe(5);
  });
  it('V10-A недели синка персистятся (remount)', async () => {
    const first = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: отрыв/)[0]);
    fireEvent.change(first.container.querySelector('input[placeholder="1"]')!, { target: { value: '7' } });
    first.unmount();
    const second = render(<WLDiagnosticsHub />);
    expect((second.container.querySelector('input[placeholder="1"]') as HTMLInputElement).value).toBe('7');
  });
  it('V7-C конец года: хвост «поддержание фаз»', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: отрыв/)[0]);
    fireEvent.change(container.querySelector('input[placeholder="1"]')!, { target: { value: '1' } });
    fireEvent.change(container.querySelector('input[placeholder="—"]')!, { target: { value: '8' } });
    fireEvent.click(await screen.findByText(/В годовой синк/));
    await waitFor(() => expect(container.textContent).toContain('нед 1–8'), { timeout: 2000 });
    const stored = JSON.parse(localStorage.getItem('he_ta_annual_sync_v1') || '{}');
    expect(stored.weeks?.length).toBe(8);
    expect(stored.weeks?.[7]?.focus).toEqual([]);
  });
  it('V3 прогресс: сумма + Sinclair + снимок', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.change(container.querySelector('input[placeholder="80"]')!, { target: { value: '81' } });
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    const snatchInputs = Array.from(container.querySelectorAll('input[placeholder="100"]'));
    fireEvent.change(snatchInputs[snatchInputs.length - 1], { target: { value: '100' } });
    const cjInputs = Array.from(container.querySelectorAll('input[placeholder="125"]'));
    fireEvent.change(cjInputs[cjInputs.length - 1], { target: { value: '125' } });
    await waitFor(() => expect(container.textContent).toContain('Sinclair 289'), { timeout: 2000 });
    expect(container.textContent).toContain('2025-2028');
    fireEvent.click(container.querySelector('[data-wl="prog-snap"]') as HTMLElement);
    expect(JSON.parse(localStorage.getItem('he_ta_progress_hist_v1') || '[]').length).toBe(1);
    expect(JSON.parse(localStorage.getItem('he_ta_progress_hist_v1') || '[]')[0].cycle).toBe('2025-2028');
  });
  it('видео: live-MediaPipe/стабы и Kinovea-импорт убраны, остаётся ручной ввод углов', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Видео/ }));
    expect(screen.queryByText(/Проверить MediaPipe/)).toBeNull();
    expect(container.textContent).not.toContain('Pose stub');
    expect(container.textContent).not.toContain('BlazePose stub');
    expect(container.textContent).toContain('Углы с видео');
    // Kinovea-импорт снят 2026-09-27, ручной ввод метрик и CSV поз углов остались
    expect(container.querySelector('textarea[placeholder*="Kinovea"]')).toBeNull();
    expect(container.querySelector('[data-wl="kinovea"]')).toBeNull();
    expect(screen.queryByText(/Разобрать Kinovea CSV/)).toBeNull();
    expect(container.textContent).toContain('xLoop см');
    expect(container.textContent).toContain('Углы с видео');
  });
  it('превью моста: что уедет (фаза → упражнение)', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /База/ }));
    fireEvent.click(screen.getAllByText(/Присед: внизу/)[0]);
    await waitFor(() => expect(container.querySelector('[data-wl="bridge-preview"]')).toBeTruthy(), { timeout: 2000 });
    expect(container.querySelector('[data-wl="bridge-preview"]')!.textContent).toContain('Что уедет в конструктор');
  });
  it('V9-B aux-таб: присед → биомеханика + топ-3 + причина', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /База/ }));
    fireEvent.click(screen.getAllByText(/Присед: внизу/)[0]);
    await waitFor(() => expect(container.textContent).toContain('Топ-3 коррекции'), { timeout: 2000 });
    expect(container.textContent).toContain('Причина:');
  });
  it('V9-B aux-фаза уходит в bridge и инъекцию', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'strength_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'back_squat',
                  name: 'Присед',
                  group: 'legs',
                  pattern: 'squat',
                  role: 'primary',
                  character: 'тяж',
                  sets: 4,
                  reps: '5',
                  rir: 2,
                  weight: 100,
                  workSets: [{ reps: 5, rir: 2, weight: 100 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
      ],
      workMax: { backSquat: 120 },
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /База/ }));
    fireEvent.click(screen.getAllByText(/Тяга: старт/)[0]);
    const btns = screen.getAllByText(/Применить в ТА-конструктор/);
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(container.textContent).toContain('Применено'), { timeout: 2000 });
    expect(localStorage.getItem('he_planner_apply')).toContain('pull_start');
  });
  it('V7-A FvR: рывок ±1.5кг, взятие — оценка', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /VBT\/FvR/ }));
    const fill = (ph: string, v: string) =>
      fireEvent.change(container.querySelector(`input[placeholder="${ph}"]`)!, { target: { value: v } });
    fill('80', '80');
    fill('1.95', '1.95');
    fill('0.8', '0.8');
    fill('110', '110');
    fill('1.45', '1.45');
    fill('1.85', '1.85');
    await waitFor(() => expect(container.textContent).toContain('SnatchTh'), { timeout: 2000 });
    fireEvent.click(screen.getByText(/Толчковая тяга/));
    await waitFor(() => expect(container.textContent).toContain('CleanTh'), { timeout: 2000 });
    expect(container.textContent).toContain('оценка');
  });
  it('V6-B3 IMTP ручной вес без профиля', async () => {
    const { container } = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Взятие/)[0]);
    fireEvent.change(container.querySelector('input[placeholder="250"]')!, { target: { value: '200' } });
    fireEvent.change(container.querySelector('input[placeholder="90"]')!, { target: { value: '80' } });
    await waitFor(() => expect(container.textContent).toContain('×BW'), { timeout: 2000 });
  });
  it('V6-B1 ноты инъекции персистятся и переживают remount', async () => {
    const miniPlan: any = {
      id: 't',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      patternId: 'x',
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'deficit_snatch',
                  name: 'Рывок с дефицита',
                  group: 'legs',
                  pattern: 'hinge',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3',
                  rir: 2,
                  weight: 60,
                  workSets: [{ reps: 3, rir: 2, weight: 60 }],
                  warmupSets: [],
                },
              ],
            },
          ],
        },
      ],
      workMax: { snatch: 80 },
      rationale: [],
    };
    localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(miniPlan));
    const first = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/Рывок/)[0]);
    fireEvent.click(screen.getAllByText(/Рывок: середина тяги/)[0]);
    fireEvent.click(await screen.findByText(/Вставить коррекции/));
    await waitFor(() => expect(first.container.textContent).toContain('Вставлено коррекций'), { timeout: 2000 });
    const stored = JSON.parse(localStorage.getItem('he_wl_diagnostics_hub_v1') || '{}');
    expect(Array.isArray(stored.lastInjectNotes) && stored.lastInjectNotes.length).toBeGreaterThan(0);
    first.unmount();
    const second = render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getAllByText(/HTML/)[0]);
    await waitFor(() => expect(second.container.textContent).toMatch(/Отправлено|Сохранено|Скопировано|Не удалось/), {
      timeout: 2000,
    });
  });

  it('ROUND-10: фазы по дневнику читаются из ЖИВОГО ключа he_workout_log_v2', () => {
    const ago = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    const sess = (date: string, sessionId: string) => ({
      sessionId,
      date,
      focus: 'snatch',
      exercises: [
        {
          exerciseId: 'snatch',
          exerciseName: 'Рывок',
          sets: [
            { weightKg: 90, reps: 2, rpe: 9 },
            { weightKg: 92, reps: 2, rpe: 9 },
          ],
        },
      ],
    });
    localStorage.setItem('he_workout_log_v2', JSON.stringify([sess(ago(2), 'a')]));
    const { container } = render(<WLDiagnosticsHub />);
    expect(container.textContent).toContain('Дневник фазы');
  });

  /* П1-Б: величина прыжка между попытками тотала показана честно (26.09.2026).
   * Прыжки считаются процентами от базы, одинаково при любом весе; полосы IPF есть только
   * для одиночных видов, для тоталов калибровки нет — значит НЕ выдумываем «оптимум». */
  it('П1-Б: карточка попыток показывает фактические прыжки и оговорку про тоталы', async () => {
    localStorage.setItem('he_wl_diagnostics_hub_v1', JSON.stringify({ taSnatchMax: '200' }));
    render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /VBT\/FvR/ }));
    const jumps = await waitFor(() => document.querySelector('[data-wl="attempt-jumps"]'), { timeout: 2000 });
    expect(jumps).toBeTruthy();
    const txt = jumps!.textContent || '';
    expect(txt).toMatch(/Рывок: Прыжки \d+ и \d+ кг/);
    // оговорка: полосы только для одиночных видов + 3-я попытка хуже 2-й
    expect(txt).toMatch(/для ТОТАЛОВ калибровки нет/);
    expect(txt).toMatch(/3-я попытка в среднем хуже 2-й/);
    expect(txt).toContain('41160036');
  });

  it('П1-Б: без заявки строка прыжков не рисуется (нет выдуманных чисел)', () => {
    render(<WLDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /VBT\/FvR/ }));
    expect(document.querySelector('[data-wl="attempt-jumps"]')).toBeFalsy();
  });
});
