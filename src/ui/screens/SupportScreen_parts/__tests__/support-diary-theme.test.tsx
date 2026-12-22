/**
 * support-diary-theme.test.tsx — F-13 (токены dark/light/amoled без raw hex
 * в трёх компонентах) и F-08 (недельные бары комплаенса — кнопки с aria-expanded).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { SupplementComplianceCard } from '../SupplementComplianceCard';

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('support diary theme tokens (F-13) и a11y комплаенса (F-08)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('support-diary-theme.css содержит токены --sd-* для dark/light/amoled', () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', 'support-diary-theme.css'),
      'utf-8',
    );
    for (const token of [
      '--sd-text:',
      '--sd-card:',
      '--sd-border:',
      '--sd-accent:',
      '--sd-danger:',
      '--sd-input-bg:',
      '--sd-on-chart:',
    ]) {
      expect(css, token).toContain(token);
    }
    expect(css, 'web light').toContain("[data-theme='light'] .support-screen .sup-diary");
    expect(css, 'apk light').toContain("html.app-native[data-apk-theme='light'] .support-screen .sup-diary");
    expect(css, 'apk amoled').toContain("html.app-native[data-apk-theme='amoled'] .support-screen .sup-diary");
    expect(css, 'diary tokens scope').toContain('.support-screen .sup-compliance');
    expect(css, 'complaints tokens scope').toContain('.support-screen .sup-complaints');
  });

  it('три компонента дневника не содержат raw hex-цветов — только var(--sd-*)', () => {
    for (const f of ['SupportDiaryView.tsx', 'SupplementComplianceCard.tsx', 'ComplaintsTab.tsx']) {
      const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', f), 'utf-8');
      expect(src, `${f}: raw hex colors`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, `${f}: uses tokens`).toContain('var(--sd-');
    }
  });

  it('весь текст дневника белый: токены --sd-text* = #ffffff и единое правило цвета', () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', 'support-diary-theme.css'),
      'utf-8',
    );
    for (const token of [
      '--sd-text:',
      '--sd-text-strong:',
      '--sd-text-soft:',
      '--sd-text-mid:',
      '--sd-text-dim:',
      '--sd-text-faint:',
      '--sd-text-ghost:',
      '--sd-placeholder:',
    ]) {
      expect(css, token).toMatch(new RegExp(`${token}\\s*#ffffff`));
    }
    expect(css, 'emerald text override').not.toMatch(/--sd-text-(soft|mid|dim|faint|ghost):\s*rgba/);
    expect(css, 'global white text rule').toContain('color: var(--sd-text) !important;');
    expect(css, 'white svg text').toContain('fill: var(--sd-text) !important;');
    expect(css, 'light theme keeps dark diary surface').toContain('background: var(--sd-card-strong);');
  });

  it('мобильные сетки дневника не схлопываются даже в APK; селекторы сильнее нативных !important', () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', 'support-diary-theme.css'),
      'utf-8',
    );
    expect(css).toContain('.sup-diary[data-theme] .sd-stats-grid');
    expect(css).toContain('grid-template-columns: repeat(3, minmax(0, 1fr)) !important;');
    expect(css).toContain('.sup-diary[data-theme] .sup-compliance .sd-compliance-hero');
    expect(css).toContain('.sup-diary[data-theme] .sup-compliance .sd-compliance-stats');
    expect(css).toContain('.sup-diary[data-theme] .sup-complaints .sd-complaints-stats');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr)) !important;');
    expect(css, 'input color beats support-design input rule').toContain(
      "input:not([type='checkbox']):not([type='radio'])",
    );
    expect(css, 'no 96px dead-space override on web').not.toContain('padding-bottom: 96px');
    const diary = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', 'SupportDiaryView.tsx'),
      'utf-8',
    );
    const compliance = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', 'SupplementComplianceCard.tsx'),
      'utf-8',
    );
    const complaints = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', 'ComplaintsTab.tsx'),
      'utf-8',
    );
    expect(diary).toContain('className="sd-stats-grid"');
    expect(diary).toContain('className="sd-tabs"');
    expect(diary).toContain('className="sd-week-table"');
    expect(diary, 'tabs use toggle-button group semantics').toContain('role="group"');
    expect(diary).not.toContain('role="tablist"');
    expect(diary).not.toContain('role="tab"');
    expect(diary).not.toContain('aria-selected');
    expect(diary, 'season tabs keep aria-pressed').toContain('aria-pressed={tab === id}');
    expect(compliance).toContain('className="sd-compliance-hero"');
    expect(compliance).toContain('className="sd-compliance-stats"');
    expect(complaints).toContain('className="sd-complaints-stats"');
    expect(compliance, 'legend dots are colored fills, not forced-white glyphs').toContain(
      "background: 'var(--sd-green)'",
    );
    expect(complaints, 'legend dots are colored fills').toContain("background: 'var(--sd-green)'");
  });

  it('F-08: недельные бары комплаенса — кнопки с aria-expanded, клик раскрывает неделю', () => {
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: todayStr(), substances: { a: { taken: true } } }]),
    );
    const { container } = render(<SupplementComplianceCard planSubs={['a']} />);
    const bars = Array.from(container.querySelectorAll('[data-sup="compliance-week-bar"]')) as HTMLElement[];
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) {
      expect(bar.tagName).toBe('BUTTON');
      expect(bar.getAttribute('aria-expanded')).toBe('false');
      expect(bar.getAttribute('aria-label')).toBeTruthy();
    }
    fireEvent.click(bars[bars.length - 1]);
    expect(bars[bars.length - 1].getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain('Принято');
  });
});
