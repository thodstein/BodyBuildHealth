/**
 * diary-accent-sweep.test.tsx — волна 16: modal/UI дневников используют акцент профиля.
 * - нет хрупких литералов rgba(var(--profile-accent-rgb, 52, 211, 153), X);
 * - нет сырых зелёных hex/rgba в отрендеренных модалках и карточках.
 */
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { colors, withAlpha } from '../ui';
import { AddBodyMeasurementsModal } from '../body-measurements-modal';
import { AddCardioModal } from '../cardio-diary-modal';
import { AddBPModal, bpCategory } from '../bp-diary-modal';
import { AddHealthModal } from '../health-diary-modal';
import { AddSleepModal } from '../sleep-diary-modal';
import { c } from '../diaries/WeightDiary/design';

const SRC = path.join(process.cwd(), 'src', 'ui', 'screens', 'ProfileScreen_v2');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const noop = () => {};

const RAW_GREEN =
  /#(?:22c55e|4ade80|16a34a|34c759|10b981|34d399|84cc16)|rgba?\(\s*(?:52\s*,\s*211\s*,\s*153|34\s*,\s*197\s*,\s*94|74\s*,\s*222\s*,\s*128)/;
const RAW_GREEN_HTML = ['#22c55e', '#4ade80', '#34c759', '#84cc16', 'rgba(34,197,94', 'rgba(74,222,128'];

function expectNoRawGreen(html: string) {
  for (const raw of RAW_GREEN_HTML) expect(html, raw).not.toContain(raw);
}

describe('accent sweep — исходники modal/UI', () => {
  it('нет хрупких rgba(var(--profile-accent-rgb, 52, 211, 153), X) в design/WeightDiary/diary-modals', () => {
    for (const rel of ['diary-modals.tsx', 'diaries/WeightDiary/design.ts', 'diaries/WeightDiary/WeightDiary.tsx']) {
      expect(read(rel), rel).not.toMatch(/rgba\(var\(--profile-accent-rgb, 52, 211, 153\),\s*0?\.\d+\)/);
    }
    // Динамическая альфа тепловой карты остаётся через var(--profile-accent-rgb).
    expect(read('diaries/WeightDiary/WeightDiary.tsx')).toContain(
      'rgba(var(--profile-accent-rgb, 52, 211, 153), ${(0.12 + cell.pct * 0.85).toFixed(2)})',
    );
  });

  it('в swept modal/UI файлах нет сырых зелёных акцентов', () => {
    for (const rel of [
      'diary-ui.tsx',
      'sleep-diary-modal.tsx',
      'bp-diary-modal.tsx',
      'cardio-diary-modal.tsx',
      'body-measurements-modal.tsx',
      'health-diary-modal.tsx',
      'diary-modals.tsx',
      'diaries/WeightDiary/design.ts',
      'diaries/WeightDiary/WeightDiary.tsx',
    ]) {
      expect(read(rel), rel).not.toMatch(RAW_GREEN);
    }
  });

  it('поиск профиля: вес/кардио на акценте, без хрупкой hex-склейки альфы', () => {
    const index = read('profile-search-index.ts');
    expect(index).not.toContain('#22c55e');
    expect(index).not.toContain('#4ade80');
    expect(index).toContain("weight: { icon: 'kettlebell', color: 'var(--profile-accent");
    expect(index).toContain("cardio: { icon: 'activity', color: 'var(--profile-accent");
    const overlay = read('ProfileSearchOverlay.tsx');
    expect(overlay).not.toContain('${item.color}1f');
    expect(overlay).not.toContain('${item.color}44');
    expect(overlay).toContain("withAlpha(item.color, '1f')");
  });
});

describe('accent sweep — рендер модалок дневников', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => cleanup());

  it('AddBodyMeasurementsModal: вес/замеры на акценте профиля, без сырого зелёного', () => {
    const { container } = render(<AddBodyMeasurementsModal open onClose={noop} onSave={noop} />);
    const html = container.innerHTML;
    expect(html).toContain('rgba(var(--profile-accent-rgb, 52, 211, 153)');
    expect(html).toContain(withAlpha(colors.primary, '29'));
    expect(html).not.toContain('rgba(34,197,94');
    expectNoRawGreen(html);
  });

  it('AddCardioModal: кардио на акценте профиля, без сырого #4ade80/74,222,128', () => {
    const { container } = render(<AddCardioModal open onClose={noop} onSave={noop} />);
    const html = container.innerHTML;
    expect(html).toContain('rgba(var(--profile-accent-rgb, 52, 211, 153)');
    expect(html).toContain(withAlpha(colors.primary, '26'));
    expect(html).not.toContain('#4ade80');
    expect(html).not.toContain('rgba(74,222,128');
  });

  it('AddBPModal / bpCategory: норма — colors.primary, без сырого зелёного', () => {
    expect(bpCategory(110, 70)).toEqual({ label: 'Норма', color: colors.primary });
    const { container } = render(<AddBPModal open onClose={noop} onSave={noop} />);
    expectNoRawGreen(container.innerHTML);
  });

  it('AddHealthModal: вкладка «Боль» и секции на акценте профиля, без #22c55e', () => {
    const { container } = render(<AddHealthModal open onClose={noop} onSave={noop} />);
    const html = container.innerHTML;
    expect(html).toContain('rgba(var(--profile-accent-rgb, 52, 211, 153)');
    expect(html).toContain(withAlpha(colors.primary, '30'));
    expectNoRawGreen(html);
  });

  it('AddSleepModal: шкала качества использует colors.primary в withAlpha, без #22c55e', () => {
    const { container } = render(<AddSleepModal open onClose={noop} onSave={noop} />);
    const html = container.innerHTML;
    expect(html).toContain('rgba(var(--profile-accent-rgb, 52, 211, 153)');
    expect(html).toContain(withAlpha(colors.primary, '32'));
    expectNoRawGreen(html);
  });

  it('design.ts: gradGreen/gradOcean используют var(--profile-accent) и withAlpha', () => {
    expect(c.gradGreen).toContain(colors.primary);
    expect(c.gradGreen).toContain(withAlpha(colors.primary, 'cc'));
    expect(c.gradOcean).toContain(colors.primary);
    expect(c.gradGreen).toBe(`linear-gradient(135deg, ${colors.primary} 0%, ${withAlpha(colors.primary, 'cc')} 100%)`);
  });
});
