/**
 * health-assistant.test.tsx — X4 «Ассистент по вашим данным» в разделе «Пульт»
 * студии «Здоровье»: Worksheet вмонтирован после стриков, чипы и ввод вопроса
 * дают локальные ответы без сети, обновление по storage / he-wearable-updated,
 * кнопка «Спросить AI-коуча (BYOK)» открывает AiCoachSheet с отчётом по здоровью
 * (без ключа — детерминированный отчёт, fetch не вызывается), прежние блоки целы.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { StudioHealthPulseSection } from '../StudioHealthPulseSection';
import { HealthAssistantWorksheet } from '../StudioHealthAssistantWorksheet';
import {
  HEALTH_ASSISTANT_DISCLAIMER,
  HEALTH_ASSISTANT_QUESTIONS,
} from '../../../../engines/studios/health-assistant.engine';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { WEARABLE_UPDATED_EVENT } from '../../../../core/health-telemetry-bridge';

function seedProfile(): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      id: 'test-user',
      name: 'Тест',
      role: 'user',
      settings: {
        personal: { age: 34, sex: 'male', height: 180, weight: 82 },
        pharma: { phase: 'baseline' },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function seedPain(painByDate: Record<string, number>): void {
  const entries = Object.entries(painByDate).map(([date, pain]) => ({
    id: `e-${date}`,
    date,
    pain: { zones: { knee_l: pain }, totalScore: pain },
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  }));
  localStorage.setItem('he_health_diary', JSON.stringify(entries));
  localStorage.setItem('he_health_diary_migrated_v1', '1');
}

function chipByText(container: HTMLElement, text: string): HTMLElement {
  const chip = Array.from(container.querySelectorAll('.health-assistant-chip')).find((b) => b.textContent === text) as
    HTMLElement | undefined;
  if (!chip) throw new Error(`Не найден чип «${text}»`);
  return chip;
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  seedProfile();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('StudioHealthPulseSection — ассистент вмонтирован после стриков, прежние блоки на месте', () => {
  it('Worksheet «Ассистент по вашим данным» + дисклеймер + 8 чипов; P1–P6 и X3 живы', () => {
    const { container } = render(<StudioHealthPulseSection />);
    const text = container.textContent || '';

    // прежние блоки Пульта
    expect(text).toContain('Пульт здоровья');
    expect(text).toContain('Индекс здоровья 2.0');
    expect(text).toContain('Статусы систем');
    expect(text).toContain('Что изменилось');
    expect(text).toContain('Что делать');
    expect(text).toContain('Дайджест недели');
    expect(text).toContain('Стрики и бейджи');

    // X4: ассистент
    expect(text).toContain('Ассистент по вашим данным');
    expect(text).toContain(
      'Локальные ответы по вашим данным без сети + опционально AI-коуч (BYOK, только по вашему нажатию)',
    );
    expect(text).toContain(HEALTH_ASSISTANT_DISCLAIMER);
    expect(screen.getByRole('region', { name: 'Ассистент по вашим данным' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Быстрые вопросы' })).toBeTruthy();
    expect(container.querySelectorAll('.health-assistant-chip').length).toBe(HEALTH_ASSISTANT_QUESTIONS.length);
    expect(text).toContain('Спросить AI-коуча (BYOK)');
    expect(text).toContain(
      'AI-коуч выключен по умолчанию; ключ хранится только на этом устройстве и уходит лишь на указанный endpoint при нажатии «Спросить». Без ключа работает детерминированный отчёт.',
    );

    // порядок в разметке: ассистент идёт после стриков
    const html = container.innerHTML;
    expect(html.indexOf('Ассистент по вашим данным')).toBeGreaterThan(html.indexOf('Стрики и бейджи'));
  });
});

describe('HealthAssistantWorksheet — локальные ответы без сети', () => {
  it('клик по чипу «Что с болью?» даёт ответ по данным с источниками и пометкой «без сети»', () => {
    const today = localIsoDate();
    seedPain({ [today]: 4, [shiftIsoDate(today, -1)]: 4 });
    const { container } = render(<HealthAssistantWorksheet />);

    fireEvent.click(chipByText(container, 'Что с болью?'));

    const answerBlock = container.querySelector('.health-assistant-answer') as HTMLElement;
    expect(answerBlock).toBeTruthy();
    expect(answerBlock.getAttribute('role')).toBe('status');
    expect(answerBlock.getAttribute('aria-live')).toBe('polite');
    expect(answerBlock.textContent).toContain('Локальный ответ (без сети)');

    const output = within(answerBlock).getByLabelText('Ответ ассистента');
    expect(output.textContent).toContain('Средняя боль за 7 дней: 4/10');
    expect(output.textContent).toContain('Колено');
    expect(output.textContent).toContain('(не диагноз)');
    expect(answerBlock.textContent).toContain('Источники:');
    expect(answerBlock.textContent).toContain('health-body-map.engine');
    expect(answerBlock.textContent).toContain('health-pulse.engine');

    const input = screen.getByLabelText('Вопрос по вашим данным') as HTMLInputElement;
    expect(input.value).toBe('Что с болью?');
  });

  it('ввод вопроса + submit (Enter) и кнопка «Ответить»; неизвестный вопрос — фолбэк', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_sleep_diary',
      JSON.stringify([
        { date: shiftIsoDate(today, -1), hours: 6 },
        { date: today, hours: 6 },
      ]),
    );
    const { container } = render(<HealthAssistantWorksheet />);
    const input = screen.getByLabelText('Вопрос по вашим данным') as HTMLInputElement;
    const submit = screen.getByRole('button', { name: 'Ответить' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(input, { target: { value: 'Что с соном и HRV?' } });
    expect(submit.disabled).toBe(false);
    // Enter в форме = submit
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    let output = screen.getByLabelText('Ответ ассистента');
    expect(output.textContent).toContain('Сон: средний за 7 дней 6 ч');
    expect(output.textContent).toContain('(не диагноз)');

    // Кнопка «Ответить» на неизвестный вопрос — фолбэк без источников
    fireEvent.change(input, { target: { value: 'Какая завтра погода?' } });
    fireEvent.click(submit);
    output = screen.getByLabelText('Ответ ассистента');
    expect(output.textContent).toContain('В ваших данных нет ответа на этот вопрос.');
    expect(output.textContent).not.toContain('(не диагноз)');
    expect(container.querySelector('.health-assistant-sources')).toBeNull();
    expect(container.querySelector('.health-assistant-answer')?.textContent).toContain('Локальный ответ (без сети)');
  });

  it('события storage и he-wearable-updated обновляют данные к следующему вопросу', () => {
    const today = localIsoDate();
    seedPain({ [today]: 4 });
    const { container } = render(<HealthAssistantWorksheet />);
    const painChip = chipByText(container, 'Что с болью?');

    fireEvent.click(painChip);
    expect(screen.getByLabelText('Ответ ассистента').textContent).toContain('4/10');

    act(() => {
      seedPain({ [today]: 8 });
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_health_diary' }));
    });
    fireEvent.click(painChip);
    expect(screen.getByLabelText('Ответ ассистента').textContent).toContain('8/10');

    act(() => {
      localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7 }]));
      window.dispatchEvent(new Event(WEARABLE_UPDATED_EVENT));
    });
    fireEvent.click(chipByText(container, 'Что с соном и HRV?'));
    expect(screen.getByLabelText('Ответ ассистента').textContent).toContain('Сон: средний за 7 дней 7 ч');
  });

  it('кнопка «Спросить AI-коуча (BYOK)» открывает AiCoachSheet с детерминированным отчётом без сети', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const today = localIsoDate();
    seedPain({ [today]: 4 });
    render(<HealthAssistantWorksheet />);

    const btn = screen.getByRole('button', { name: 'Спросить AI-коуча (BYOK)' });
    expect(screen.queryByRole('dialog', { name: 'AI-коуч (BYOK, опционально)' })).toBeNull();
    fireEvent.click(btn);

    expect(screen.getByRole('dialog', { name: 'AI-коуч (BYOK, опционально)' })).toBeTruthy();
    expect(screen.getByText(/AI-коуч выключен по умолчанию/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Показать детерминированный отчёт' }));
    const pre = document.querySelector('pre.tstudio-aicoach-report') as HTMLElement | null;
    expect(pre).toBeTruthy();
    expect(pre?.textContent).toContain('ОТЧЁТ «ЗДОРОВЬЕ» ПО ВАШИМ ЛОКАЛЬНЫМ ДАННЫМ');
    expect(pre?.textContent).toContain('Средняя за 7 дней: 4/10');
    expect(pre?.textContent).toContain(HEALTH_ASSISTANT_DISCLAIMER);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog', { name: 'AI-коуч (BYOK, опционально)' })).toBeNull();
  });
});

describe('StudioHealthAssistant — ограничения качества', () => {
  const dir = path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts');

  it('TSX/CSS: без hex/градиентов/!important/сырых заголовков/инлайна; селекторы под .health-assistant; 44px и reduced-motion', () => {
    const tsx = fs.readFileSync(path.join(dir, 'StudioHealthAssistantWorksheet.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(dir, 'StudioHealthAssistant.css'), 'utf8');
    expect(tsx).not.toMatch(/<h[234]\b|style=\{\{|console\.log|debugger/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|gradient\s*\(|backdrop-filter|!important/i);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/min-height:\s*44px/);
    expect(css).toMatch(/\.health-assistant/);

    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors: string[] = [];
    for (const match of stripped.matchAll(/([^{}]+)\{/g)) {
      const raw = match[1].trim();
      if (!raw || raw.startsWith('@media')) continue;
      for (const part of raw.split(',')) {
        const sel = part.trim();
        if (sel) selectors.push(sel);
      }
    }
    expect(selectors.length).toBeGreaterThan(0);
    for (const sel of selectors) {
      expect(sel.startsWith('.health-assistant'), sel).toBe(true);
    }

    const section = fs.readFileSync(path.join(dir, 'StudioHealthPulseSection.tsx'), 'utf8');
    expect(section).toContain("from './StudioHealthAssistantWorksheet'");
    expect(section.indexOf('<HealthAssistantWorksheet')).toBeGreaterThan(section.indexOf('<HealthStreaksWorksheet'));
  });
});
