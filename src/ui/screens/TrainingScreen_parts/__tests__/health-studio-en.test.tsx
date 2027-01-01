/**
 * health-studio-en.test.tsx — EN-локализация UI-хрома новых разделов студии
 * «Здоровье» (волна 23): описания разделов в реестре/оболочке, заголовки и
 * подписи новых компонентов через useHealthT/pick.
 *
 * Проверяем только статические строки интерфейса: строки движков (события,
 * статусы, ответы ассистента, дисклеймеры) остаются RU до полной i18n-волны.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: vi.fn(async () => 'saved'),
  saveCsvApk: vi.fn(async () => 'saved'),
}));

vi.mock('../../ProfileScreen_v2/diaries/HealthDiary/PainZone3D', () => ({
  PainZone3D: () => <div data-testid="pain-zone3d-mock" />,
}));

import { setLocale } from '../../../../data/interactions-labels';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { _resetHealthDocumentFilesForTests } from '../../../../engines/studios/health-document-files';
import { TrainingStudioHub } from '../TrainingStudioHub';
import { sectionsOfStudio } from '../training-studios';
import { StudioHealthDynamicsSection } from '../StudioHealthDynamicsSection';
import { StudioHealthVisitSection } from '../StudioHealthVisitSection';
import { StudioHealthDevicesSection } from '../StudioHealthDevicesSection';
import { StudioHealthCorrelationsCard } from '../StudioHealthCorrelationsCard';
import { HealthAssistantWorksheet } from '../StudioHealthAssistantWorksheet';
import { HealthDigestWorksheet, HealthStreaksWorksheet } from '../StudioHealthPulseExtras';
import { HealthNeuroWorksheet, HealthPain3DWorksheet, HealthPainCorrelationWorksheet } from '../StudioHealthBodyExtras';
import {
  HealthRemindersWorksheet,
  NaturalScreeningWorksheet,
  RiskWhatIfWorksheet,
} from '../StudioHealthPreventionExtras';
import { SuppCoverageMatrix } from '../SuppCoverageMatrix';
import { StudioHealthPain3D } from '../StudioHealthPain3D';

function seedProfile(): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      id: 'test-user',
      name: 'Test',
      role: 'user',
      settings: {
        personal: { age: 34, sex: 'male', height: 180, weight: 82 },
        pharma: { phase: 'baseline' },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

beforeEach(() => {
  localStorage.clear();
  seedProfile();
  setLocale('en');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  _resetProfileModuleStateForTests();
  _resetHealthDocumentFilesForTests();
});

describe('health studio EN — реестр и оболочка', () => {
  it('у 8 разделов «Здоровья» заполнены английские описания', () => {
    const sections = sectionsOfStudio('health');
    expect(sections).toHaveLength(8);
    for (const s of sections) {
      expect(s.descEn, s.id).toBeTruthy();
      expect(/[А-Яа-яЁё]/.test(s.descEn || ''), s.id).toBe(false);
    }
    const dynamics = sections.find((s) => s.id === 'dynamics');
    expect(dynamics?.descEn).toBe('Unified timeline, period comparison, 30/90-day report and episodes');
  });

  it('TrainingStudioHub в EN показывает английское описание раздела и заголовок «Dynamics»', async () => {
    const { container } = render(<TrainingStudioHub studioId="health" initialSection="dynamics" />);
    const text = () => container.textContent || '';
    expect(text()).toContain('Unified timeline, period comparison, 30/90-day report and episodes');
    await waitFor(() => expect(text()).toContain('D1 · Timeline'));
    expect(text()).toContain('D2 · Compare');
    expect(text()).toContain('D3 · Report');
    expect(text()).toContain('D4 · Episodes');
    expect(text()).toContain('D1 · Unified timeline');
    expect(screen.getAllByRole('heading', { level: 2 }).some((h) => h.textContent === 'Dynamics')).toBe(true);
    expect(screen.getAllByRole('tab', { name: 'D1 · Timeline' })[0].getAttribute('aria-selected')).toBe('true');
  });
});

describe('health studio EN — Динамика (D1–D4)', () => {
  it('заголовок раздела, вкладки D1–D4 и worksheet D1 на английском', () => {
    const { container } = render(<StudioHealthDynamicsSection />);
    expect(screen.getByRole('heading', { level: 2, name: 'Dynamics' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'D1 · Timeline' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'D2 · Compare' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'D3 · Report' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'D4 · Episodes' })).toBeTruthy();
    const text = container.textContent || '';
    expect(text).toContain('D1 · Unified timeline');
    expect(text).toContain('No events');
    expect(text).toContain('Events:');
  });
});

describe('health studio EN — Визит и документы, Устройства', () => {
  it('Visit: английские заголовки, Worksheet-секции, поля и кнопки', () => {
    const { container } = render(<StudioHealthVisitSection />);
    expect(screen.getByRole('heading', { level: 2, name: 'Visit & docs' })).toBeTruthy();
    const text = container.textContent || '';
    for (const expected of [
      'Visit prep',
      'One-pager for the appointment: complaints, meds and supplements, out-of-range labs, overdue prevention, risk scores and questions.',
      'Questions & open items',
      'Documents',
      'Print / PDF',
      'Copy text',
      'Add document',
      'Add question',
    ]) {
      expect(text, expected).toContain(expected);
    }
    expect(screen.getByPlaceholderText('What to ask the doctor')).toBeTruthy();
  });

  it('Devices: английские заголовки, кнопка синка и карточка корреляций', () => {
    const { container } = render(<StudioHealthDevicesSection />);
    expect(screen.getByRole('heading', { level: 2, name: 'Devices' })).toBeTruthy();
    const text = container.textContent || '';
    for (const expected of [
      'Connection & sync',
      'Metrics',
      'Sleep & HRV baseline',
      'File import',
      'Metric links',
      'Correlations',
      'Sync now',
      'No wearable data yet',
      'No data for correlations',
    ]) {
      expect(text, expected).toContain(expected);
    }
  });
});

describe('health studio EN — ассистент, корреляции, прочие новые блоки', () => {
  it('Ассистент: английский заголовок, placeholder и кнопка AI-коуча', () => {
    const { container } = render(<HealthAssistantWorksheet />);
    const text = container.textContent || '';
    expect(screen.getByRole('region', { name: 'Assistant on your data' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Quick questions' })).toBeTruthy();
    expect(text).toContain('Assistant on your data');
    expect(text).toContain('Local answers from your data without network + optional AI coach (BYOK, only on your tap)');
    expect(screen.getByPlaceholderText('For example: what do my labs show?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ask the AI coach (BYOK)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Answer' })).toBeTruthy();
  });

  it('Корреляции: английский заголовок, подзаголовок, окно и пустое состояние', () => {
    const { container } = render(<StudioHealthCorrelationsCard />);
    expect(screen.getByRole('heading', { name: 'Correlations' })).toBeTruthy();
    const text = container.textContent || '';
    expect(text).toContain('Not a diagnosis and not a forecast.');
    expect(screen.getByRole('tab', { name: '14 days' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '30 days' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '90 days' })).toBeTruthy();
    expect(text).toContain('No data for correlations');
  });

  it('Дайджест и стрики: английские Worksheet-заголовки и метрики', () => {
    const digest = render(<HealthDigestWorksheet />);
    expect(digest.container.textContent).toContain('Week digest');
    expect(digest.container.textContent).toContain('No data for the week yet');
    cleanup();
    const streaks = render(<HealthStreaksWorksheet />);
    const text = streaks.container.textContent || '';
    expect(text).toContain('Streaks & badges');
    expect(text).toContain('current diary streak');
    expect(text).toContain('best diary streak');
    expect(text).toContain('measurement streak (weight/BP/labs)');
  });

  it('Тело и боль: 3D-карта, связь с тренировками и нейро — английские заголовки', () => {
    const pain3d = render(<HealthPain3DWorksheet heat={{}} />);
    expect(pain3d.container.textContent).toContain('3D pain map');
    expect(pain3d.container.textContent).toContain('Show 3D');
    cleanup();

    const corr = render(<HealthPainCorrelationWorksheet entries={[]} sessions={[]} />);
    expect(corr.container.textContent).toContain('Training link');
    expect(corr.container.textContent).toContain('No pain data to link with training');
    cleanup();

    const neuro = render(<HealthNeuroWorksheet entries={[]} />);
    const neuroText = neuro.container.textContent || '';
    expect(neuroText).toContain('Neuro & mood');
    expect(neuroText).toContain('No neuro entries');
  });

  it('3D-карта боли: английская подсказка и кнопка перехода на 2D', async () => {
    const { container } = render(<StudioHealthPain3D zones={{}} onShow2D={() => undefined} />);
    const text = container.textContent || '';
    expect(text).toContain('Rotate the model to inspect the zone from all sides');
    expect(screen.getByRole('button', { name: 'Show 2D map (95 zones)' })).toBeTruthy();
    await screen.findByTestId('pain-zone3d-mock');
  });

  it('Профилактика: скрининг, напоминания и «Что если» — английские заголовки', () => {
    const screening = render(<NaturalScreeningWorksheet profile={{ age: 34, sex: 'male' }} />);
    expect(screening.container.textContent).toContain('Natural athlete screening');
    expect(screening.container.textContent).toContain('Stage 1 dispensary screening tests');
    cleanup();

    const reminders = render(<HealthRemindersWorksheet />);
    expect(reminders.container.textContent).toContain('Reminders');
    expect(reminders.container.textContent).toContain('Permission');
    expect(reminders.container.textContent).toContain('Quiet hours');
    cleanup();

    const whatif = render(<RiskWhatIfWorksheet profile={{}} labs={[]} />);
    expect(whatif.container.textContent).toContain('What if');
    expect(screen.getByRole('group', { name: 'What-if parameters' })).toBeTruthy();
    expect(whatif.container.textContent).toContain('Sliders change only the inputs of PREVENT/SCORE2 models');
  });

  it('Покрытие дефицитов: английский заголовок и пустое состояние', () => {
    const { container } = render(<SuppCoverageMatrix items={[]} labs={[]} />);
    expect(screen.getByRole('region', { name: 'Deficit coverage by stack' })).toBeTruthy();
    expect(container.textContent).toContain('No deficits yet');
  });
});
