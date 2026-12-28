import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { StrongmanDiagnosticsHub } from '../StrongmanDiagnosticsHub';

beforeEach(() => {
  localStorage.clear();
  (HTMLCanvasElement.prototype as any).getContext = vi.fn(() => null);
});

describe('StrongmanDiagnosticsHub corrective + top nav', () => {
  it('верхняя навигация: 7 табов + применить, дубль шапки внизу удалён', () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    expect(container.querySelector('[data-sm="bottom-nav"]')).toBeNull();
    const top = container.querySelector('[data-sm="top-nav"]');
    expect(top).toBeTruthy();
    expect((top as HTMLElement).style.position).not.toBe('sticky');
    for (const id of ['press', 'carry', 'load', 'grip', 'mobility', 'video', 'correction']) {
      expect(top!.querySelector(`[data-sm="top-tab-${id}"]`)).toBeTruthy();
    }
    expect(top!.querySelector('[data-sm="top-apply"]')).toBeTruthy();
  });
  it('таб Коррекция: пустое состояние без фаз', () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    expect(document.body.textContent).toContain('Выбери 1–4 слабые фазы');
  });
  it('таб Коррекция: фаза → причина → топ с дозой/кью/прогрессией + сессия + волна', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-card"]')).toBeTruthy());
    const card = document.body.textContent || '';
    expect(card).toContain('Доза:');
    expect(card).toContain('Кью:');
    expect(card).toContain('Прогрессия:');
    expect(card).toContain('Источник:');
    expect(document.body.querySelector('[data-sm="corr-session"]')).toBeTruthy();
    expect(document.body.querySelector('[data-sm="corr-block"]')).toBeTruthy();
  });
  it('карточка упражнения: без плана Δ-симуляции нет (не выдумываем) — доза/кью/прогрессия/регресс есть', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(container.querySelector('[data-sm="corr-row"]')).toBeTruthy());
    expect(container.textContent).toContain('Доза:');
    expect(container.textContent).toContain('Регресс:');
    expect(container.querySelector('[data-sm="corr-sim"]')).toBeNull();
  });

  it('карточка упражнения: при реальном плане показывает Δ-симуляцию (вес/тоннаж/покрытие) из движка', async () => {
    localStorage.setItem(
      'he_strength_sport_plan_v1',
      JSON.stringify({
        workMax: { deadlift: 180, front_squat: 140, press: 90 },
        weeksData: [
          { deload: false, sessions: [{ exercises: [{ name: 'log_press', sets: 4, reps: 5 }] }] },
          { deload: false, sessions: [{ exercises: [{ name: 'log_press', sets: 4, reps: 5 }] }] },
        ],
      }),
    );
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(container.querySelector('[data-sm="corr-sim"]')).toBeTruthy());
    const sim = (container.querySelector('[data-sm="corr-sim"]') as HTMLElement).textContent || '';
    expect(sim).toContain('Симуляция:');
    expect(sim).toContain('покрытие');
    // честная привязка к движку: симуляция не выдумывает — без плана её нет (проверено тестом выше)
    expect(sim).not.toContain('NaN');
  });
  it('кнопка коррекции пишет мост с smCorrections', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    const btn = await screen.findByText(/Коррекцию в Стронг/);
    fireEvent.click(btn);
    await waitFor(() => expect(document.body.textContent).toContain('Применено'), { timeout: 2000 });
    expect(localStorage.getItem('he_planner_apply')).toContain('smCorrections');
  });
  it('хинт Видео: sway 4см → топ-упражнение + переход в Коррекцию', async () => {
    localStorage.setItem('he_strongman_diagnostics_hub_v1', JSON.stringify({ swayCm: '4' }));
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(container.querySelector('[data-sm="top-tab-video"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-video"]')).toBeTruthy());
    expect(document.body.textContent).toContain('yoke_walk →');
    fireEvent.click(screen.getByText(/Открыть Коррекцию/));
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-tab"]')).toBeTruthy());
  });
  it('хинт асимметрии: L/R 100/90 → слабее справа + добивка', async () => {
    localStorage.setItem('he_strongman_diagnostics_hub_v1', JSON.stringify({ leftMax: '100', rightMax: '90' }));
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(container.querySelector('[data-sm="top-tab-mobility"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-split"]')).toBeTruthy());
    expect(document.body.textContent).toContain('Слабее справа');
  });
  it('хинт мобильности: OHS 2 провала → щадящие дозы + переход', async () => {
    localStorage.setItem(
      'he_strongman_diagnostics_hub_v1',
      JSON.stringify({ ohsKneeValgus: true, ohsHipBelowParallel: false }),
    );
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(container.querySelector('[data-sm="top-tab-mobility"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-mobility"]')).toBeTruthy());
    expect(document.body.textContent).toContain('щадящие дозы');
  });
  it('⭐: клик ставит предпочитаемую, персист и мост несут smPreferredCorr', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    const stars = await screen.findAllByText('☆');
    expect(stars.length).toBeGreaterThan(0);
    fireEvent.click(stars[0]);
    await waitFor(() => expect(screen.getAllByText('⭐').length).toBeGreaterThan(0));
    expect(localStorage.getItem('he_sm_preferred_corr_v1')).toContain('sm_log');
    const btn = await screen.findByText(/Коррекцию в Стронг/);
    fireEvent.click(btn);
    await waitFor(() => expect(document.body.textContent).toContain('Применено'), { timeout: 2000 });
    expect(localStorage.getItem('he_planner_apply')).toContain('smPreferredCorr');
    expect(localStorage.getItem('he_planner_apply')).toContain('smCorrectiveDetail');
  });
  it('P1: замер sway 6см → RU-теги ошибок в Коррекции', async () => {
    localStorage.setItem('he_strongman_diagnostics_hub_v1', JSON.stringify({ swayCm: '6' }));
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-errtags"]')).toBeTruthy());
    expect(document.body.textContent).toContain('Качание');
  });
  it('P4/P6: волна с дозой причины — строки с sm_ id и @%', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-block-lines"]')).toBeTruthy());
    const txt = document.body.querySelector('[data-sm="corr-block-lines"]')?.textContent || '';
    expect(txt).toMatch(/sm_log/);
    expect(txt).toMatch(/@/);
  });
  it('D2: фильтры подбора — уровень персистится, зал режет топ (ROUND-9: 5→3)', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-filters"]')).toBeTruthy());
    // было: 3 (в фазе было ровно 3 записи) → стало 5: ROUND-9 добил пул фазы до 5 вариантов
    expect(document.body.querySelectorAll('[data-sm="corr-row"]').length).toBe(5);
    fireEvent.click(screen.getByText('Штанга'));
    // было: 2 → стало 3: из 5 кандидатов под штангу проходят 3 (выбор шире)
    await waitFor(() => expect(document.body.querySelectorAll('[data-sm="corr-row"]').length).toBe(3));
    fireEvent.click(screen.getByText('Новичок'));
    expect(screen.getByText('Новичок').getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('he_strongman_diagnostics_hub_v1')).toContain('corrLevel');
    const applyBtn = await screen.findByText(/Коррекцию в Стронг/);
    fireEvent.click(applyBtn);
    await waitFor(() => expect(document.body.textContent).toContain('Применено'), { timeout: 2000 });
    expect(localStorage.getItem('he_planner_apply')).toContain('smCorrEquipment');
  });
  it('ROUND-10: превью моста — что уедет в конструктор (фазы/⭐/сессия/блок)', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="bridge-preview"]')).not.toBeNull());
    expect(document.body.querySelector('[data-sm="bridge-preview"]')!.textContent).toContain('Что уедет в конструктор');
    await waitFor(() =>
      expect(document.body.querySelector('[data-sm="bridge-preview"]')!.textContent).toMatch(/Фазы: /),
    );
    const t = document.body.querySelector('[data-sm="bridge-preview"]')!.textContent || '';
    expect(t).toMatch(/Предпочтения \(⭐\): /);
    expect(t).toMatch(/Сессия: /);
    expect(t).toMatch(/Блок: \d+ нед/);
  });
  it('O1: фильтр без совпадений — честная нота вместо пустой карточки', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-row"]')).toBeTruthy());
    fireEvent.click(screen.getByText('Свой вес'));
    await waitFor(() => expect(document.body.querySelector('[data-sm="corr-empty-phase"]')).toBeTruthy());
    expect(document.body.textContent).toContain('ослабь фильтры');
  });
  it('ROUND-10: слабые по дневнику читаются из ЖИВОГО ключа he_workout_log_v2', () => {
    const ago = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    const sess = (date: string, sessionId: string, w: number) => ({
      sessionId,
      date,
      focus: 'strongman',
      exercises: [{ exerciseId: 'yoke_walk', exerciseName: 'Yoke Walk', sets: [{ weightKg: w, reps: 5, rpe: 9 }] }],
    });
    localStorage.setItem('he_workout_log_v2', JSON.stringify([sess(ago(40), 'a', 200), sess(ago(3), 'b', 150)]));
    const { container } = render(<StrongmanDiagnosticsHub />);
    expect(container.textContent).toContain('📓 Дневник:');
  });
  it('ROUND-10: превью моста честно помечает фазу без вариантов под фильтр зала', async () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    fireEvent.click(container.querySelector('[data-sm="top-tab-correction"]')!);
    await waitFor(() => expect(document.body.querySelector('[data-sm="bridge-preview"]')).toBeTruthy());
    await waitFor(() =>
      expect(document.body.querySelector('[data-sm="bridge-preview"]')!.textContent).toMatch(/Фаза → упражнение: /),
    );
    fireEvent.click(screen.getByText('Свой вес'));
    await waitFor(() =>
      expect(document.body.querySelector('[data-sm="bridge-preview"]')!.textContent).toMatch(
        /⊘ нет вариантов под фильтр/,
      ),
    );
  });
  it('C5: асимметрия + grip-фаза → мост несёт smUnilateral', async () => {
    localStorage.setItem(
      'he_strongman_diagnostics_hub_v1',
      JSON.stringify({ gripWeak: ['grip'], leftMax: '100', rightMax: '90' }),
    );
    render(<StrongmanDiagnosticsHub />);
    const btns = screen.getAllByText(/Применить в Стронг/);
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(document.body.textContent).toContain('Применено'), { timeout: 2000 });
    const raw = localStorage.getItem('he_planner_apply') || '';
    expect(raw).toContain('smUnilateral');
    expect(raw).toContain('farmers_grip');
  });
  it('C6: мост несёт smWaveSets волны', async () => {
    render(<StrongmanDiagnosticsHub />);
    fireEvent.click(await screen.findByText(/Жим\/лог: старт/));
    const btns = screen.getAllByText(/Применить в Стронг/);
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(document.body.textContent).toContain('Применено'), { timeout: 2000 });
    const raw = localStorage.getItem('he_planner_apply') || '';
    expect(raw).toContain('smWaveSets');
  });
});

/** Каркас и визуал стронг-хаба должны совпадать с ТА-хабом (тот же порядок секций и та же палитра). */
describe('хаб стронга: каркас и визуал 1-в-1 с ТА', () => {
  const HUB_SRC = (): string =>
    fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'StrongmanDiagnosticsHub.tsx'),
      'utf-8',
    );

  it('каркас 1-в-1 с ТА: герой → ряд табов + «Применить» → контент → настройки недели/года → нижний ряд (без своего фона)', () => {
    const { container } = render(<StrongmanDiagnosticsHub />);
    // 1 — герой (счёт + чипы + как пользоваться) — в ТА это верхняя карточка
    expect(container.querySelector('[data-sm="hero"]')).toBeTruthy();
    // 2 — ряд табов, «Применить» В ТОМ ЖЕ ряду (marginLeft:auto — как в ТА)
    const nav = container.querySelector('[data-sm="top-nav"]')!;
    expect(nav.querySelector('[data-sm="top-apply"]')).toBeTruthy();
    expect(HUB_SRC()).toMatch(/data-sm="top-apply"[\s\S]{0,220}marginLeft: 'auto'/);
    // 3 — в ТА НЕТ отдельного заголовка «Итог»: настройки недели/года идут своей секцией
    expect(container.querySelector('[data-sm="year-settings"]')).toBeTruthy();
    expect(container.querySelector('[data-sm="result-head"]')).toBeNull();
    // 4 — нижний ряд действий: применить + весь экспорт В ОДНОМ ряду
    const bar = container.querySelector('[data-sm="action-bar"]')!;
    expect(bar).toBeTruthy();
    expect(bar.querySelector('[data-sm="apply-bottom"]')).toBeTruthy();
    for (const hook of [
      'export-html',
      'export-csv',
      'export-ics',
      'export-annual',
      'export-backup',
      'export-restore',
    ]) {
      expect(bar.querySelector(`[data-sm="${hook}"]`), hook).toBeTruthy();
    }
    // НИЗ = обычный flex-ряд: в ТА у него НЕТ своего фона/кромки (паритет, а не «своя панель»)
    const barSrc = HUB_SRC().slice(
      HUB_SRC().indexOf('data-sm="action-bar"'),
      HUB_SRC().indexOf('data-sm="apply-bottom"'),
    );
    expect(barSrc).not.toMatch(/background/);
    expect(barSrc).not.toMatch(/border:/);
    // панель — последняя значимая секция (ниже только счётчик хранилища и закрытие корня)
    expect(bar.nextElementSibling?.getAttribute('data-sm')).toBeNull();
  });

  it('визуал Blackline Lab: .dl-hero/.dl-tabs/.dl-panel, единый lime-акцент, без синего градиента в шапке и вкладках', () => {
    const src = HUB_SRC();
    expect(src).toContain("import './strongman-diag-lab.css'");
    expect(src).toContain('className="dl-hero sm-hero"');
    expect(src).toContain('className="dl-tabs sm-tabs"');
    expect(src).toContain("className={`dl-tab${activeTab ? ' is-active' : ''}`}");
    expect(src).toContain('dl-panel sm-nav-panel');
    expect(src).toContain('dl-panel sm-tab-panel');
    expect(src).toContain('className="dl-actionbar sm-actionbar"');
    expect(src).toContain('dl-section-title sm-section-title');
    // Верхние «Применить» — лабораторная кнопка, а не старый синий градиент.
    expect(src).toMatch(/data-sm="top-apply"[\s\S]{0,220}dl-btn dl-btn--primary/);
    expect(src).toMatch(/data-sm="apply-bottom"[\s\S]{0,160}dl-btn dl-btn--primary/);
    expect(src).not.toMatch(/data-sm="top-apply"[\s\S]{0,220}linear-gradient\(135deg,#3b82f6,#a855f7\)/);
    expect(src).not.toMatch(/data-sm="apply-bottom"[\s\S]{0,220}linear-gradient\(135deg,#3b82f6,#a855f7\)/);
    // Шапка и лента вкладок не содержат старых синих hex.
    const chrome = src.slice(src.indexOf('data-sm="hero"'), src.indexOf('data-sm="top-nav"'));
    expect(chrome).not.toMatch(/#3b82f6|#a855f7|#0a1629|#1f3a5f/);
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'strongman-diag-lab.css'),
      'utf-8',
    );
    expect(css).toContain('.diag-studio .ds-workspace .train-strongdiag');
    expect(css).not.toMatch(/#00e68a|#c9f73a/i);
  });

  it('полный хром Blackline Lab: legacy-палитра перекрыта scoped CSS, статусная семантика сохранена', () => {
    const src = HUB_SRC();
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'strongman-diag-lab.css'),
      'utf-8',
    );
    // 1) служебные шиты/тумблеры с прежними inline-цветами перекрываются scoped-слоем.
    expect(css).toContain("[style*='rgb(10, 22, 41)']");
    expect(css).toContain("[style*='rgb(31, 58, 95)']");
    expect(css).toContain("[style*='background: rgba(59, 130, 246']");
    expect(css).toContain("[style*='color: rgb(59, 130, 246)']");
    expect(css).toContain('var(--dl-panel-2)');
    expect(css).toContain('var(--dl-line)');
    // 2) старые не-TA градиенты кнопок не вернулись.
    for (const g of ['#f59e0b,#ef4444', '#a855f7,#6366f1', '#16a34a,#30d158', '#0a84ff,#30d158']) {
      expect(src, g).not.toContain(g);
    }
    // 3) статусная семантика inline-цветов перекрыта общим lab-слоем и берёт тематические --ss-* токены.
    const labCss = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'DiagnosticLab.css'),
      'utf-8',
    );
    expect(css).toMatch(/--dl-accent/);
    expect(css).toMatch(/--dl-ok|--dl-warn|--dl-danger/);
    for (const c of ['rgb(34, 197, 94)', 'rgb(245, 158, 11)', 'rgb(239, 68, 68)']) {
      expect(labCss).toContain(`[style*='color: ${c}']`);
    }
    expect(labCss).toContain('--dl-ok: var(--ss-success');
    expect(labCss).toContain('--dl-warn: var(--ss-warn');
    expect(labCss).toContain('--dl-info: var(--ss-info');
    expect(css).toContain('@keyframes strongmanDiagFade');
    expect(css).not.toContain('@keyframes hubFade');
    // 4) новые секции используют единые лабораторные заголовки и панели.
    const sectionTitles = (src.match(/dl-section-title/g) || []).length;
    expect(sectionTitles).toBeGreaterThanOrEqual(6);
    expect(src).toContain('dl-panel sm-summary-panel');
  });

  it('видео в стронге: ручные замеры остались, Kinovea-импорт удалён (2026-09-27)', () => {
    const src = HUB_SRC();
    // CSV-разбор и его состояния убраны из хаба
    expect(src).not.toMatch(/parseKinoveaCSV/);
    expect(src).not.toMatch(/analyzeBarTracking/);
    expect(src).not.toMatch(/handleCsvParse/);
    expect(src).not.toMatch(/csvText/);
    expect(src).not.toMatch(/Разобрать Kinovea CSV/);
    // но ручной контур на месте: качание, скорость, Энод, гониометр
    expect(src).toMatch(/swayCm/);
    expect(src).toMatch(/correctEnodeByVariable/);
    expect(src).toMatch(/diagnoseCarrySway/);
    expect(src).toMatch(/VideoHubLinkCard/);
    // таб «Видео» остаётся в навигации (id через шаблон `top-tab-${t.id}`)
    const { container } = render(<StrongmanDiagnosticsHub />);
    expect(container.querySelector('[data-sm="top-tab-video"]')).toBeTruthy();
    // и сам движок CSV не тронут (инструмент остаётся доступен внешним потребителям)
    const eng = fs.readFileSync(
      path.join(process.cwd(), 'src', 'engines', 'strength-sport', 'strength-sport-video.engine.ts'),
      'utf-8',
    );
    expect(eng.length).toBeGreaterThan(500);
  });

  it('паритет с ТА: печать в окно, а «Печать (HTML)» больше не врёт (скачивает файл)', async () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'StrongmanDiagnosticsHub.tsx'),
      'utf-8',
    );
    // подпись «Печать (HTML)» была ложью: кнопка СКАЧИВАЛА файл. Теперь это «Выгрузка (HTML)».
    expect(src).not.toMatch(/Печать \(HTML\)/);
    expect(src).toMatch(/data-sm="print"/);
    expect(src).toMatch(/Выгрузка \(HTML\)/);
    // АПК-безопасность: window.open().print() в Capacitor WebView не работает
    // (документировано в core/apk-share.ts) — печать идёт через printHtmlApk.
    expect(src).toMatch(
      /import \{[^}]*printHtmlApk[^}]*shareOutcomeLabel[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/,
    );
    expect(src).toMatch(/const handlePrint = async \(\) => \{[\s\S]{0,400}await printHtmlApk\(/);
    expect(src).not.toMatch(/const handlePrint = \(\) => \{[\s\S]{0,400}window\.open/);
    // снимок выгрузки один на HTML/CSV/печать — иначе сводки расходятся
    expect(src).toMatch(/const smExportSnap = \(\) => \(\{/);
    expect((src.match(/smExportSnap\(\)/g) || []).length).toBe(3);

    // поведение (web-ветка printHtmlApk): клик по печати открывает окно и вызывает print()
    const w: any = { document: { write: vi.fn(), close: vi.fn() }, print: vi.fn(), focus: vi.fn() };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(w as any);
    const { container } = render(<StrongmanDiagnosticsHub />);
    fireEvent.click(container.querySelector('[data-sm="print"]')!);
    await waitFor(() => expect(w.print).toHaveBeenCalled());
    expect(w.document.write).toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalled();
    // окно печати заблокировано — не падаем, показываем честный статус
    openSpy.mockReturnValue(null);
    fireEvent.click(container.querySelector('[data-sm="print"]')!);
    await waitFor(() => expect(screen.getByText(/Не удалось/)).not.toBeNull());
    openSpy.mockRestore();
  });
});
