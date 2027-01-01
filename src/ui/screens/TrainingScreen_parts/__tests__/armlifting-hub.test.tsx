import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { ArmliftingDiagnosticsHub } from '../ArmliftingDiagnosticsHub';

const HUB_SRC = (): string =>
  fs.readFileSync(
    path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'ArmliftingDiagnosticsHub.tsx'),
    'utf-8',
  );

describe('W-AL UI: хаб армлифтинга', () => {
  it('рендер: замеры + вердикт-хинт без данных', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    expect(screen.getByLabelText(/RT кг/)).toBeTruthy();
    expect(screen.getByLabelText(/CoC уровень/)).toBeTruthy();
    expect(screen.getByLabelText(/Excalibur кг/)).toBeTruthy();
    expect(document.body.textContent).toContain('Введи замеры');
  });
  it('ROUND-10: годовой overlay спец-блока — кнопка есть, клик кладёт недели года или честно пусто', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    // Consent 2026-12: годовой overlay — health-данные, без явного согласия заблокирован.
    fireEvent.click(screen.getByRole('button', { name: 'Согласие на хранение данных здоровья' }));
    const annual = document.body.querySelector('[data-arm="lift-annual"]');
    expect(annual).not.toBeNull();
    const btn = Array.from(annual!.querySelectorAll('button')).find((b) => /В годовой план/.test(b.textContent || ''))!;
    fireEvent.click(btn);
    await waitFor(() => expect(document.body.textContent).toMatch(/Годовой overlay|Спец-блок пуст/));
  });
  it('ROUND-10: ICS спец-блока — кнопка есть, клик даёт честный ответ (календарь/пусто)', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    // Consent 2026-12: .ics — health-данные, без явного согласия заблокирован.
    fireEvent.click(screen.getByRole('button', { name: 'Согласие на хранение данных здоровья' }));
    const btn = document.body.querySelector('[data-arm="lift-export-ics"]');
    expect(btn).not.toBeNull();
    fireEvent.click(btn!);
    // Контракт изменён осознанно: ICS уходит через core/apk-share (saveTextFileApk),
    // тост — честный итог операции, а не обещание «Календарь .ics» (на АПК старый
    // путь через Blob/<a download> файл не писал). Пустой спец-блок — тот же статус.
    await waitFor(() =>
      expect(document.body.textContent).toMatch(/Отправлено|Сохранено|Скопировано|Не удалось|Спец-блок пуст/),
    );
  });
  it('ROUND-10: чипы покрытия снарядов — 0/7 без замеров, RT отмечается после ввода', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    const cov = document.querySelector('[data-arm="lift-coverage"]');
    expect(cov).not.toBeNull();
    expect(cov!.textContent).toContain('Покрытие снарядов: 0/7');
    const chips = cov!.querySelectorAll('[data-covered]');
    expect(chips.length).toBe(7);
    fireEvent.change(screen.getByLabelText(/RT кг/), { target: { value: '100' } });
    const cov2 = document.querySelector('[data-arm="lift-coverage"]')!;
    expect(cov2.textContent).toContain('Покрытие снарядов: 1/7');
    const rt = Array.from(cov2.querySelectorAll('[data-covered]')).find((c) => (c.textContent || '').includes('RT'));
    expect(rt!.getAttribute('data-covered')).toBe('true');
  });
  it('ROUND-10: аудит плана — пусто без плана, покрытие звена с планом + метка дыры', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    expect(document.querySelector('[data-arm="lift-plan-empty"]')).not.toBeNull();
    // apollon_axle — только пул «пальцы» (rolling_thunder закрыл бы и выносливость)
    window.localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          weeks: [
            {
              week: 1,
              sessions: [{ day: 1, sessionTag: 'GripHeavy', exercises: [{ exerciseId: 'apollon_axle', sets: 4 }] }],
            },
          ],
        },
      }),
    );
    fireEvent(window, new Event('he-arm-plan-saved'));
    await waitFor(() => expect(document.querySelector('[data-arm="lift-plan-empty"]')).toBeNull());
    const card = document.querySelector('[data-arm="lift-plan-audit"]')!;
    expect(card.textContent).toMatch(/покрытие звеньев 1\/5 \(20%\)/);
    const chips = Array.from(card.querySelectorAll('[data-covered]'));
    expect(chips.length).toBe(5);
    expect(chips.filter((c) => c.getAttribute('data-covered') === 'true').length).toBe(1);
    expect(card.querySelectorAll('[data-worst="true"]').length).toBe(1);
  });
  it('паритет с ТА: слабейшая связка закрыта планом → кнопка «разобрать» открывает коррекции', async () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    // Без плана кнопки нет (как data-wl="worst" за planAudit.hasPlan)
    expect(document.querySelector('[data-arm="lift-worst"]')).toBeNull();
    // Все 5 звеньев закрыты (реальные id пулов), у crush — 1 сет: худшая связка покрыта,
    // поэтому показывается «разобрать», а не «дыра»
    window.localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        plan: {
          weeks: [
            {
              week: 1,
              sessions: [
                {
                  day: 1,
                  sessionTag: 'GripHeavy',
                  exercises: [
                    { exerciseId: 'plate_pinch_hold', sets: 4 },
                    { exerciseId: 'rolling_thunder', sets: 3 },
                    { exerciseId: 'wrist_ext_bb', sets: 3 },
                    { exerciseId: 'farmer_walk_fat', sets: 2 },
                    { exerciseId: 'coc_trainer', sets: 1 },
                  ],
                },
              ],
            },
          ],
        },
      }),
    );
    fireEvent(window, new Event('he-arm-plan-saved'));
    await waitFor(() => expect(document.querySelector('[data-arm="lift-worst"]')).not.toBeNull());
    // «дыра» (0 сетов) остаётся отдельной кнопкой — дубля нет
    expect(document.querySelector('[data-arm="lift-audit-go"]')).toBeNull();
    fireEvent.click(document.querySelector('[data-arm="lift-worst"]')!);
    await waitFor(() => expect(screen.getByText(/Слабейшая связка:.*открыта на разбор/)).not.toBeNull());
  });
  it('RT 65.25 → 50% и вердикт многоборья', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    fireEvent.change(screen.getByLabelText(/RT кг/), { target: { value: '65.25' } });
    expect(document.body.textContent).toContain('50%');
    expect(document.body.textContent).toContain('Многоборье');
  });
  it('пустой мост — честный тост, без отправки', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    fireEvent.click(screen.getByText(/В Арм-конструктор/));
    expect(document.body.textContent).toContain('Нечего отправлять');
  });
  it('W5c: кнопки экспорта рендерятся', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    expect(screen.getByText('HTML')).toBeTruthy();
    expect(screen.getByText('CSV')).toBeTruthy();
    expect(screen.getByText('Печать')).toBeTruthy();
  });
  it('W6: сид из арм-хаба при первом входе (своего ключа нет)', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    try {
      localStorage.setItem('he_arm_consent_v1', '1');
      localStorage.setItem(
        'he_arm_diagnostics_hub_v4',
        JSON.stringify({ rtKg: '77', axleKg: '', pinchSec: '', excalKg: '', sex: 'male', bwKg: '90' }),
      );
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    expect((screen.getByLabelText(/RT кг/) as HTMLInputElement).value).toBe('77');
  });
  it('W6: свой ввод приоритетнее сида (свой ключ есть — чужое не затирает)', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    try {
      localStorage.setItem('he_arm_consent_v1', '1');
      localStorage.setItem('he_arm_diagnostics_hub_v4', JSON.stringify({ rtKg: '77', sex: 'male', bwKg: '90' }));
      localStorage.setItem('he_armlifting_diag_v1', JSON.stringify({ rtKg: '60', sex: 'male' }));
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    expect((screen.getByLabelText(/RT кг/) as HTMLInputElement).value).toBe('60');
  });
  it('превью плана: что встанет (упражнения + волна) после диагноза', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    fireEvent.change(screen.getByLabelText(/RT кг/), { target: { value: '100' } });
    fireEvent.click(screen.getByText('Диагностика'));
    fireEvent.click(screen.getByText('Срыв с пола'));
    const prev = document.querySelector('[data-arm="lift-bridge-preview"]');
    expect(prev).toBeTruthy();
    expect(prev!.textContent).toContain('Что встанет в план');
    expect(prev!.textContent).toContain('Волна');
  });
  it('мост с RT — тост про армлифтинг + трек arm', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    render(<ArmliftingDiagnosticsHub />);
    fireEvent.change(screen.getByLabelText(/RT кг/), { target: { value: '80' } });
    // Аудит 2026-11: без согласия health-payload не уходит — явно даём его в тесте.
    fireEvent.click(screen.getByRole('button', { name: 'Согласие на хранение данных здоровья' }));
    fireEvent.click(screen.getByText(/В Арм-конструктор/));
    expect(document.body.textContent).toContain('армлифтинг');
    expect(localStorage.getItem('he_training_planning_track')).toBe('arm');
  });
});

describe('хаб армлифтинга: каркас и визуал 1-в-1 с ТА', () => {
  it('каркас: герой → ряд табов + «Применить» → итог → нижняя панель (применить + весь экспорт)', () => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
    const { container } = render(<ArmliftingDiagnosticsHub />);
    // 1 — герой (замеры/покрытие/аудит плана/как пользоваться — всё в шапке)
    expect(container.querySelector('[data-arm="lift-head"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="lift-coverage"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="lift-plan-audit"]')).toBeTruthy();
    // 2 — ряд табов с «Применить» В ТОМ ЖЕ ряду (как в ТА-хабе, не отдельной карточкой снизу)
    const tabs = container.querySelector('[data-arm="lift-tabs"]')!;
    expect(tabs).toBeTruthy();
    expect(tabs.querySelector('[data-arm="lift-apply-top"]')).toBeTruthy();
    const alCss = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'armlifting-diag-lab.css'),
      'utf-8',
    );
    expect(alCss).toMatch(/\[data-arm='lift-tabs'\] > \.ad-btn/);
    // 3 — в ТА НЕТ отдельного заголовка «Итог»: мост-превью идёт своей карточкой «📦 Что уедет»
    expect(container.querySelector('[data-arm="lift-result-head"]')).toBeNull();
    expect(container.querySelector('[data-arm="lift-bridge-preview"]')).toBeTruthy();
    // 4 — нижняя панель действий: применить + весь экспорт
    const bar = container.querySelector('[data-arm="lift-export"]')!;
    expect(bar).toBeTruthy();
    expect(bar.querySelector('[data-arm="lift-apply-bottom"]')).toBeTruthy();
    for (const hook of ['export-html', 'export-csv', 'lift-export-ics', 'export-print', 'lift-annual']) {
      expect(bar.querySelector(`[data-arm="${hook}"]`), hook).toBeTruthy();
    }
    // низ — последняя секция хаба (ниже только закрывающий тег корня)
    expect(bar.nextElementSibling).toBeNull();
  });

  it('визуал v2: общий root .train-armdiag, слой .al-hub, выбор упражнения — акцент темы', () => {
    const src = HUB_SRC();
    // корень тот же, что у арм-хаба; стили хаба привязаны к внутреннему слою .al-hub
    expect(src).toContain('rootClass="train-armdiag"');
    expect(src).toContain('className="al-hub"');
    expect(src).toContain('al-pick-btn');
    expect(src).toContain('al-corr-row');
    expect(src).toContain('data-arm="lift-corr-source"');
    expect(src).toContain('data-arm="lift-corr-warmup"');
    // legacy-градиентов и переменных Blackline в хабе нет
    expect(src).not.toContain('linear-gradient');
    expect(src).not.toMatch(/var\(--dl-/);
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'armlifting-diag-lab.css'),
      'utf-8',
    );
    expect(css).toContain('.diag-studio .ds-workspace .train-armdiag .al-hub');
    expect(css).toMatch(/\[data-arm='lift-tabs'\] > \.ad-btn/);
    expect(css).toMatch(/\[data-arm='lift-tiles'\]/);
    expect(css).toMatch(/\.lift-bar\b/);
    expect(css).toMatch(/\.lift-num\b/);
    expect(css).toMatch(/\.lift-action-bar\b/);
    expect(css).not.toMatch(/gradient\(/);
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toContain('!important');
    expect(css).not.toMatch(/#00e68a|#c9f73a/i);
    expect(css).not.toMatch(/--dl-/);
    expect(css).toContain('380px');
  });

  it('полный хром v2: без legacy-палитры и emoji; семантика — на токенах v2', () => {
    const src = HUB_SRC();
    expect(src).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    expect(src).not.toMatch(/rgba\(22,30,52/);
    expect(src).not.toMatch(/rgba\(140,190,255/);
    for (const g of ['#f59e0b,#ef4444', '#a855f7,#6366f1', '#16a34a,#30d158', '#0a84ff,#30d158']) {
      expect(src, g).not.toContain(g);
    }
    expect(src).not.toMatch(/border-color:rgba\(245,158,11/);
    expect(src).not.toMatch(/#0f1c33/);
    const inlineStyles = src.match(/style=\{\{[\s\S]*?\}\}/g) || [];
    expect(inlineStyles.length).toBeLessThanOrEqual(1);
    for (const st of inlineStyles) expect(st).toMatch(/--al-/);
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'armlifting-diag-lab.css'),
      'utf-8',
    );
    expect(css).toMatch(/--ad-bg: var\(--surface-1\)/);
    expect(css).toMatch(/--ad-c-blue: var\(--accent\)/);
    expect(css).toContain('.diag-studio .ds-workspace');
    expect(css).not.toMatch(/--dl-/);
    // arm-design.css не тронут (вне студии — прежняя палитра)
    const taCss = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'arm-design.css'),
      'utf-8',
    );
    expect(taCss).toContain('--ad-bg: #0a1629;');
    expect(taCss).toContain('--ad-field: rgba(255, 255, 255, 0.05);');
  });

  it('видео в армлифтинге: ручные замеры остались, Kinovea-CSV импорт убран (2026-09-27)', () => {
    const src = HUB_SRC();
    // Флаги по ручным полям (угол/параллельность) остались
    expect(src).toContain('lift-video-flags');
    expect(src).toContain('videoWristDeg');
    expect(src).toContain('videoParallelBad');
    // Kinovea-поверхность в хабе убрана (гард — на интерфейс, а не на слово:
    // честный комментарий «импорт убран» в источнике остаться может)
    expect(src).not.toMatch(/Kinovea CSV/);
    expect(src).not.toMatch(/videoCsv/);
    expect(src).not.toMatch(/<textarea/);
    // и движок разбора CSV не тронут (инструмент остаётся внешним потребителям)
    const eng = fs.readFileSync(
      path.join(process.cwd(), 'src', 'engines', 'arm', 'arm-video-analysis.engine.ts'),
      'utf-8',
    );
    expect(eng.length).toBeGreaterThan(500);
  });
});
