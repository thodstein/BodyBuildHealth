import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from '../arm-v3-tools';
import { ArmLiveLogCard } from '../arm-live-log-card';
import { ArmGripCard } from '../ArmGripCard';
import { ArmRulebookPanel } from '../arm-rulebook-panel';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { downloadArmXlsx } from '../../../../engines/arm/arm-xlsx-export';

vi.mock('../../../../engines/arm/arm-xlsx-export', () => ({
  downloadArmXlsx: vi.fn(async () => 'xlsx'),
}));

const INPUT: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 4,
  daysPerWeek: 4,
  mode: 'standard',
  planStartWeek: '2027-01-04',
  workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, grip_support: 45 },
};

function makePlan() {
  return finalizeArmPlan(buildArmPlan(INPUT), { level: 'intermediate' });
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});

describe('ARM v3 tools: planner tabs', () => {
  it('Pro mode exposes coach / protocol / backup tabs', () => {
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Тренер' }));
    expect(container.querySelector('[data-arm="v3-coach-workspace"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Протокол' }));
    expect(container.querySelector('[data-arm="v3-protocol-import"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Бэкап' }));
    expect(container.querySelector('[data-arm="v3-backup"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v3-cloud-sync"]')).toBeTruthy();
  });
});

describe('ArmPlanViewerV2 v3 integration', () => {
  it('has notes/video tab, export actions and closed-loop card', () => {
    const plan = makePlan();
    const { container } = render(<ArmPlanViewerV2 plan={plan} />);
    const tabs = screen.getAllByRole('tab');
    fireEvent.click(tabs.find((t) => t.textContent === 'Заметки и видео')!);
    expect(container.querySelector('[data-arm="v3-plan-notes"]')).toBeTruthy();
    fireEvent.click(tabs.find((t) => /Объём и графики/.test(t.textContent || ''))!);
    expect(container.querySelector('[data-arm="v3-closed-loop"]')).toBeTruthy();
    fireEvent.click(tabs.find((t) => t.textContent === 'Экспорт')!);
    expect(screen.getByRole('button', { name: 'Сохранить MD' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Сохранить XLSX' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Печать / PDF' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Календарь ICS' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Поделиться/копировать' })).toBeTruthy();
  });

  it('XLSX export button calls downloadArmXlsx and reports outcome', async () => {
    const plan = makePlan();
    const { container } = render(<ArmPlanViewerV2 plan={plan} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Экспорт')!);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить XLSX' }));
    await waitFor(() => expect(container.textContent).toContain('XLSX сохранён'));
    expect(vi.mocked(downloadArmXlsx)).toHaveBeenCalled();
  });

  it('XLSX export reports HTML fallback and failure outcomes honestly', async () => {
    vi.mocked(downloadArmXlsx).mockResolvedValueOnce('xls');
    let view = render(<ArmPlanViewerV2 plan={makePlan()} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Экспорт')!);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить XLSX' }));
    await waitFor(() => expect(view.container.textContent).toContain('XLS (HTML-фолбэк) сохранён'));
    view.unmount();

    vi.mocked(downloadArmXlsx).mockResolvedValueOnce(false);
    view = render(<ArmPlanViewerV2 plan={makePlan()} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Экспорт')!);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить XLSX' }));
    await waitFor(() => expect(view.container.textContent).toContain('XLSX не удалось сохранить'));
    view.unmount();

    vi.mocked(downloadArmXlsx).mockRejectedValueOnce(new Error('boom'));
    view = render(<ArmPlanViewerV2 plan={makePlan()} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Экспорт')!);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить XLSX' }));
    await waitFor(() => expect(view.container.textContent).toContain('Ошибка экспорта: boom'));
    view.unmount();
  });

  it('blocked plan disables export buttons and shows reasons', () => {
    const plan = makePlan();
    plan.validation = { ...(plan.validation as any), blocked: ['safety: тест'], errors: [] } as any;
    const { container } = render(<ArmPlanViewerV2 plan={plan} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Экспорт')!);
    expect(container.textContent).toContain('Экспорт заблокирован');
    expect((screen.getByRole('button', { name: 'Сохранить MD' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Сохранить XLSX' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('ARM hub/live wiring guards', () => {
  it('SessionPlayer renders ArmLiveLogCard only for track=arm; ExecutionZone passes track', () => {
    const dir = resolve(__dirname, '..');
    const player = readFileSync(resolve(dir, '../SRCBBScreen_parts/SessionPlayer.tsx'), 'utf8');
    expect(player).toContain("track === 'arm'");
    expect(player).toContain('ArmLiveLogCard');
    expect(player).toContain("finishArmSessionWithLiveLog(sess, noteText, effectiveSessionDur, day?.label || '')");
    const zone = readFileSync(resolve(dir, 'ExecutionZone.tsx'), 'utf8');
    expect(zone).toContain('track={plRuntime?.track}');
  });

  it('ArmGripCard seeds empty fields from unified measurements when its own key is absent', () => {
    localStorage.setItem(
      'he_arm_measurements_v1',
      JSON.stringify({ version: 1, values: { rtKg: 62.5, sideKg: 31, backKg: 52 } }),
    );
    const { container } = render(<ArmGripCard />);
    const inputs = Array.from(container.querySelectorAll('input')) as HTMLInputElement[];
    expect(inputs.find((i) => i.getAttribute('placeholder') === '60')?.value).toBe('62.5');
    expect(inputs.find((i) => i.getAttribute('placeholder') === '30')?.value).toBe('31');
    expect(inputs.find((i) => i.getAttribute('placeholder') === '50')?.value).toBe('52');
  });

  it('ArmRulebookPanel can fill opener from unified measurements for selected implement', () => {
    localStorage.setItem('he_arm_measurements_v1', JSON.stringify({ version: 1, values: { axleKg: 120 } }));
    const { container } = render(<ArmRulebookPanel discipline="armlifting" />);
    const btn = container.querySelector('[data-arm="rulebook-use-measurement"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    fireEvent.click(btn!);
    const opener = container.querySelector('input[aria-label="Опенер кг"]') as HTMLInputElement;
    expect(opener.value).toBe('120');
  });
});

describe('ARM v3 cards', () => {
  it('coach workspace adds athlete and attaches plan', () => {
    const plan = makePlan();
    const { container } = render(<ArmCoachWorkspaceCard plan={plan} />);
    const nameInput = container.querySelector('input[aria-label="Имя атлета"]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Иван' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить атлета' }));
    expect(container.querySelector('[data-arm="v3-coach-athlete"]')).toBeTruthy();
    expect(container.textContent).toContain('Иван');
    fireEvent.click(screen.getByRole('button', { name: 'Привязать текущий план' }));
    expect(container.textContent).toMatch(/План привязан/);
  });

  it('protocol importer parses pasted text and shows preview', () => {
    const { container } = render(<ArmProtocolImportCard />);
    const ta = container.querySelector('textarea[aria-label="Текст протокола"]') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'Снаряд: Rolling Thunder\n1; 60; взял\n2; 65; не взял' } });
    fireEvent.click(screen.getByRole('button', { name: 'Разобрать текст' }));
    expect(container.textContent).toContain('Предпросмотр');
    expect(container.textContent).toContain('60 кг');
    expect(screen.getByRole('button', { name: 'Сохранить в журнал платформы' })).toBeTruthy();
  });

  it('backup card creates backup and validates JSON', () => {
    localStorage.setItem('he_arm_last_plan', '{"weeks":[]}');
    const { container } = render(<ArmBackupRestoreCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Создать бэкап' }));
    const ta = container.querySelector('textarea[aria-label="JSON бэкапа ARM"]') as HTMLTextAreaElement;
    expect(ta.value).toContain('arm-backup');
    fireEvent.click(screen.getByRole('button', { name: 'Проверить JSON' }));
    expect(container.textContent).toMatch(/Бэкап корректен/);
  });

  it('live-log card opens and accepts a set + pain', () => {
    const { container } = render(
      <ArmLiveLogCard
        days={[
          {
            label: 'Тяга · ARM',
            exercises: [
              {
                name: 'Сгибание кисти',
                muscleGroup: 'wrist_flexors',
                targetSets: [{ weight: 30, reps: 8, rir: 2 }],
              },
            ],
          },
        ]}
        dayIdx={0}
        weekNumber={1}
        focus="ARM"
      />,
    );
    expect(container.querySelector('[data-arm="live-log"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }));
    fireEvent.change(container.querySelector('input[aria-label="Вес, кг"]')!, { target: { value: '30' } });
    fireEvent.change(container.querySelector('input[aria-label="Повторы"]')!, { target: { value: '8' } });
    fireEvent.change(container.querySelector('input[aria-label="RIR"]')!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '+ подход' }));
    expect(container.textContent).toContain('30×8');
    fireEvent.change(container.querySelector('input[aria-label="Боль локтя 0–10"]')!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить live-лог' }));
    expect(container.textContent).toMatch(/подходов в дневник: 1/);
    expect(container.textContent).toMatch(/боль сохранена/);
  });
});
