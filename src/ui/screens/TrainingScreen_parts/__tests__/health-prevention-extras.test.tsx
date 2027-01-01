/**
 * health-prevention-extras.test.tsx — блоки «Профилактика» студии «Здоровье»
 * (HS-волна 23): Pr3 «Скрининг натурала» (честное «нет данных»), Pr5/X1
 * «Напоминания» (статус разрешения, тумблер, план, role=status), Pr6 «Что если»
 * (слайдеры → PREVENT/SCORE2 до/после, дисклеймер), сохранность Pr1/Pr2/X2.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { StudioHealthPreventionSection } from '../StudioHealthPreventionSection';
import {
  HealthRemindersWorksheet,
  NaturalScreeningWorksheet,
  RiskWhatIfWorksheet,
} from '../StudioHealthPreventionExtras';
import { _resetProfileModuleStateForTests, getProfile } from '../../../../core/profile-manager';
import { localIsoDate } from '../../../../core/local-date';
import { getHealthReminderStatus } from '../../../../engines/studios/health-reminders';
import { RISK_WHATIF_DISCLAIMER } from '../../../../engines/studios/health-risk-whatif';

function seedProfile(personal?: Record<string, unknown>, extra?: Record<string, unknown>): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      id: 'test-user',
      name: 'Тест',
      role: 'user',
      settings: {
        personal: personal || { age: 34, sex: 'male', height: 180, weight: 82 },
        ...(extra || {}),
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function seedBpToday(systolic: number, diastolic: number): void {
  const today = localIsoDate();
  localStorage.setItem(
    'he_bp_diary',
    JSON.stringify([
      {
        id: 'bp-today',
        date: today,
        timestamp: Date.now(),
        systolic,
        diastolic,
        hr: 72,
        timeOfDay: 'morning',
      },
    ]),
  );
}

function lab(code: string, value: number, unit: string, date = '2027-01-10') {
  return { code, value, unit, date };
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('StudioHealthPreventionSection — новые блоки вмонтированы, прежние на месте', () => {
  it('рендерит Pr1/Pr2/X2 и добавляет Pr3, Pr5/X1, Pr6 с честными статусами', async () => {
    seedProfile();
    const status = await getHealthReminderStatus();
    const { container } = render(<StudioHealthPreventionSection />);
    const text = container.textContent || '';

    // прежнее: календарь, скоры, экспорт
    expect(text).toContain('Профилактика');
    expect(text).toContain('Календарь профилактики');
    expect(text).toContain('просрочено');
    expect(text).toContain('Досдать:');
    expect(text).toContain('Клинические риск-скоры');
    expect(text).toContain('Скопировать JSON health-среза');

    // Pr3: пустой реестр источников → «нет данных», без выдуманных обследований
    expect(text).toContain('Скрининг натурала');
    expect(text).toContain(
      'Нет проверенных источников РФ по скринингу — рекомендации не формируются. Требования по фазе — в календаре выше.',
    );
    expect(text).toContain('Учитываются только правила с проверенным источником');
    expect(container.querySelectorAll('.health-screening-item').length).toBe(0);

    // Pr5/X1: напоминания, статус разрешения и список пунктов (без анализов — просрочка фазы)
    expect(text).toContain('Напоминания');
    expect(text).toContain('Разрешение');
    expect(text).toContain('Тихие часы');
    expect(container.querySelectorAll('.health-reminders-item').length).toBeGreaterThan(0);
    expect(text).toContain('Просрочено');
    const labels: Record<string, string> = {
      granted: 'Разрешены',
      denied: 'Запрещены в системе',
      prompt: 'Спросим при планировании',
      unsupported: 'Недоступны на платформе (web)',
    };
    await waitFor(() => expect(container.textContent || '').toContain(labels[status.permission]));
    expect(screen.getByRole('button', { name: 'Запланировать' })).toBeDisabled();

    // Pr6: недостаточно данных → Note со списком, слайдеры выключены, дисклеймер
    expect(text).toContain('Что если');
    expect(text).toContain(RISK_WHATIF_DISCLAIMER);
    expect(text).toContain('Недостаточно данных для расчёта');
  });
});

describe('NaturalScreeningWorksheet — Pr3', () => {
  it('без источников показывает честное «нет данных» и пояснение, без списка правил', () => {
    const { container } = render(
      <NaturalScreeningWorksheet profile={{ settings: { personal: { sex: 'male', age: 35 } } }} />,
    );
    expect(container.textContent).toContain('Скрининг натурала');
    expect(container.textContent).toContain(
      'Нет проверенных источников РФ по скринингу — рекомендации не формируются. Требования по фазе — в календаре выше.',
    );
    expect(container.querySelectorAll('.health-screening-list').length).toBe(0);
    expect(container.querySelector('.tstudio-note')).toBeTruthy();
  });
});

describe('HealthRemindersWorksheet — Pr5/X1', () => {
  const NOW = new Date(2027, 0, 15, 12, 0, 0);
  const RETEST_LABS = [lab('ALT', 30, 'U/L', '2026-12-23')];

  it('тумблер вкл/выкл, список пунктов, «Запланировать» → честный статус web в role=status', async () => {
    seedProfile(undefined, { system: { notificationsEnabled: true } });
    const { container } = render(<HealthRemindersWorksheet labs={RETEST_LABS} phase="baseline" now={NOW} />);
    const text = container.textContent || '';
    expect(text).toContain('Напоминания');
    expect(container.querySelectorAll('.health-reminders-item').length).toBe(2);
    expect(text).toContain('Пересдача панели анализов через 3 дня');
    expect(text).toContain('Пересдача панели анализов');
    expect(text).toContain('17.01.2027');
    expect(text).toContain('20.01.2027');

    const toggle = screen.getByRole('button', { name: 'Выкл' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Запланировать' })).toBeDisabled();

    fireEvent.click(toggle);
    await waitFor(() => expect(container.textContent).toContain('Напоминания включены'));
    expect(screen.getByRole('button', { name: 'Вкл' }).getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('he_health_reminders_v1') || '{}')).toEqual({
      version: 1,
      enabled: true,
    });
    expect(screen.getByRole('button', { name: 'Запланировать' })).not.toBeDisabled();

    const statusLine = container.querySelector(
      '.health-reminders-msg [role="status"], .health-reminders-msg',
    ) as HTMLElement;
    expect(statusLine).toBeTruthy();
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Напоминания включены');

    fireEvent.click(screen.getByRole('button', { name: 'Запланировать' }));
    await waitFor(() => {
      expect(container.querySelector('.health-reminders-msg')?.textContent).toContain(
        'Локальные уведомления не поставлены',
      );
    });
    expect(container.querySelector('.health-reminders-msg')?.textContent).toContain('Пунктов в плане: 2');

    // выключаем → префы false, статус-сообщение
    fireEvent.click(screen.getByRole('button', { name: 'Вкл' }));
    await waitFor(() => expect(container.textContent).toContain('Напоминания выключены'));
    expect(JSON.parse(localStorage.getItem('he_health_reminders_v1') || '{}')).toEqual({
      version: 1,
      enabled: false,
    });
  });

  it('статус разрешения честный (jsdom: unsupported/denied/prompt/granted)', async () => {
    const st = await getHealthReminderStatus();
    const labels: Record<string, string> = {
      granted: 'Разрешены',
      denied: 'Запрещены в системе',
      prompt: 'Спросим при планировании',
      unsupported: 'Недоступны на платформе (web)',
    };
    const { container } = render(<HealthRemindersWorksheet labs={[]} phase="baseline" now={NOW} />);
    await waitFor(() => expect(container.textContent || '').toContain(labels[st.permission]));
  });

  it('без просрочки/пересдачи (пустой план) — EmptyState «Напоминаний нет»', async () => {
    seedProfile();
    const { container } = render(<HealthRemindersWorksheet labs={[]} phase="baseline" prevention={[]} now={NOW} />);
    await waitFor(() => expect(container.querySelector('.tstudio-status-tag')).toBeTruthy());
    expect(container.textContent).toContain('Напоминаний нет');
    expect(container.querySelectorAll('.health-reminders-item').length).toBe(0);
  });

  it('свежий бланк анализов: окно пересдачи — за 3 дня и в срок', async () => {
    seedProfile();
    const { container } = render(
      <HealthRemindersWorksheet labs={[lab('ALT', 30, 'U/L', '2027-01-14')]} phase="baseline" now={NOW} />,
    );
    await waitFor(() => expect(container.querySelector('.tstudio-status-tag')).toBeTruthy());
    const text = container.textContent || '';
    expect(container.querySelectorAll('.health-reminders-item').length).toBe(2);
    expect(text).toContain('08.02.2027');
    expect(text).toContain('11.02.2027');
  });
});

describe('RiskWhatIfWorksheet — Pr6', () => {
  it('нет baseline → Note с недостающими данными, слайдеры выключены, таблица с прочерками', () => {
    const { container } = render(<RiskWhatIfWorksheet profile={{ settings: {} }} labs={[]} />);
    const text = container.textContent || '';
    expect(text).toContain('Что если');
    expect(text).toContain('Недостаточно данных для расчёта');
    expect(text).toContain('возраст 30–79');
    expect(text).toContain('САД');
    expect(text).toContain(RISK_WHATIF_DISCLAIMER);

    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(4);
    for (const s of sliders) expect(s).toBeDisabled();
    const quit = screen.getByRole('button', { name: /Бросить курить/ });
    expect(quit).toBeDisabled();

    const table = screen.getByRole('table', { name: 'Что если: риск ССЗ до и после' });
    expect(within(table).getByText('PREVENT (AHA 2023/2024)')).toBeTruthy();
    expect(within(table).getByText('SCORE2 (ESC 2021)')).toBeTruthy();
    expect(within(table).getAllByText('—').length).toBeGreaterThanOrEqual(6);
  });

  it('полный baseline: таблица до/после, слайдеры меняют расчёт, «бросить курить», дисклеймер', () => {
    seedBpToday(140, 90);
    seedProfile(
      { age: 55, sex: 'male', height: 180, weight: 90 },
      {
        lifestyle: { smoke: true },
        health: { contraindications: { diabetes: false, cvd: false }, previousCVD: false },
      },
    );
    localStorage.setItem(
      'he_score2_prefs_v1',
      JSON.stringify({ region: 'moderate', smoker: true, bpTx: false, statin: false }),
    );
    const labs = [
      lab('CHOL', 6.0, 'mmol/L'),
      lab('HDL', 1.2, 'mmol/L'),
      lab('LDL', 4.0, 'mmol/L'),
      lab('HBA1C', 5.8, '%'),
      lab('CREATININE', 90, 'umol/L'),
    ];
    const { container } = render(<RiskWhatIfWorksheet profile={getProfile()} labs={labs} />);
    const text = container.textContent || '';
    expect(text).not.toContain('Недостаточно данных для расчёта');
    expect(text).toContain(RISK_WHATIF_DISCLAIMER);

    const table = screen.getByRole('table', { name: 'Что если: риск ССЗ до и после' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3); // шапка + 2 модели
    // до правок дельта 0
    expect(within(table).getAllByText('0 п.п.')).toHaveLength(2);
    expect(table.textContent).not.toContain('NaN');

    const sliders = screen.getAllByRole('slider');
    for (const s of sliders) expect(s).not.toBeDisabled();
    expect(screen.getByRole('slider', { name: 'Изменение ЛПНП, %' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Изменение САД, мм рт. ст.' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Целевой HbA1c, %' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Изменение веса, кг' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Бросить курить: нет' })).not.toBeDisabled();

    // САД −10 → риск снижается (отрицательная дельта)
    fireEvent.change(screen.getByRole('slider', { name: 'Изменение САД, мм рт. ст.' }), {
      target: { value: '-10' },
    });
    expect(screen.getByRole('slider', { name: 'Изменение САД, мм рт. ст.' }).getAttribute('aria-valuetext')).toBe(
      '-10 мм рт. ст.',
    );
    expect(container.querySelectorAll('.health-whatif-delta[data-delta="down"]').length).toBeGreaterThanOrEqual(1);
    expect(within(table).queryAllByText('0 п.п.')).toHaveLength(0);
    expect(table.textContent).not.toContain('NaN');

    // отказ от курения
    const quit = screen.getByRole('button', { name: 'Бросить курить: нет' });
    fireEvent.click(quit);
    expect(screen.getByRole('button', { name: 'Бросить курить: да' }).getAttribute('aria-pressed')).toBe('true');

    // ЛПНП −20% и HbA1c 5.5 — расчёт не ломается, значения остаются числами
    fireEvent.change(screen.getByRole('slider', { name: 'Изменение ЛПНП, %' }), { target: { value: '-20' } });
    expect(screen.getByRole('slider', { name: 'Изменение ЛПНП, %' }).getAttribute('aria-valuetext')).toBe('-20 %');
    fireEvent.change(screen.getByRole('slider', { name: 'Целевой HbA1c, %' }), { target: { value: '5.5' } });
    expect(screen.getByRole('slider', { name: 'Целевой HbA1c, %' }).getAttribute('aria-valuetext')).toBe('5,5 %');
    fireEvent.change(screen.getByRole('slider', { name: 'Изменение веса, кг' }), { target: { value: '-5' } });
    expect(screen.getByRole('slider', { name: 'Изменение веса, кг' }).getAttribute('aria-valuetext')).toBe('-5 кг');
    expect(table.textContent).not.toContain('NaN');
    expect(table.textContent).toContain('%');
  });
});

describe('StudioHealthPreventionExtras — ограничения качества', () => {
  const dir = path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts');

  it('в TSX/CSS нет сырых hex, градиентов, backdrop-filter, !important, select/checkbox, h2-h4 и инлайна', () => {
    const tsx = fs.readFileSync(path.join(dir, 'StudioHealthPreventionExtras.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(dir, 'StudioHealthPreventionExtras.css'), 'utf8');
    expect(tsx).not.toMatch(/<select\b|type=["']checkbox["']|<h[234]\b/);
    expect(tsx).not.toMatch(/style=\{\{/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/gradient\s*\(|backdrop-filter|!important/i);
    expect(css).toMatch(/\.health-screening/);
    expect(css).toMatch(/\.health-reminders/);
    expect(css).toMatch(/\.health-whatif/);
    expect(css).toMatch(/min-height:\s*44px/);
    expect(css).toMatch(/:focus-visible/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/@media\s*\(max-width:\s*640px\)/);
  });
});
