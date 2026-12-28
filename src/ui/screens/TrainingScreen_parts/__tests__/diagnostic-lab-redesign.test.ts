import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts');
const read = (name: string) => fs.readFileSync(path.join(ROOT, name), 'utf-8');

describe('Студия диагностики: Blackline Lab redesign (source guards)', () => {
  it('общая лабораторная система и оболочка студии подключены', () => {
    const hub = read('DiagnosticStudioHub.tsx');
    expect(hub).toContain("import './DiagnosticStudio.css'");
    expect(hub).toContain("import './DiagnosticLab.css'");
    expect(hub).toContain('ds-crumb');
    expect(hub).toContain('ds-btn--card');
    expect(hub).toContain('LAB-');
    const lab = read('DiagnosticLab.css');
    expect(lab).toContain('.diag-studio .ds-workspace');
    expect(lab).toContain('.diag-studio .dl-hero');
    expect(lab).toContain('.diag-studio .dl-tabs');
    expect(lab).not.toMatch(/#00e68a|#c9f73a/i);
  });

  const hubs = [
    { id: 'bb', src: 'BBDiagnosticsHub.tsx', css: 'bb-hub-lab.css', hero: 'dl-hero', tabs: 'dl-tabs' },
    { id: 'movement', src: 'DiagnosticsHub.tsx', css: 'movement-diag-lab.css', hero: 'dl-hero', tabs: 'dl-hub' },
    { id: 'wl', src: 'WLDiagnosticsHub.tsx', css: 'wl-diag-lab.css', hero: 'dl-hero', tabs: 'dl-tabs' },
    {
      id: 'strongman',
      src: 'StrongmanDiagnosticsHub.tsx',
      css: 'strongman-diag-lab.css',
      hero: 'dl-hero',
      tabs: 'dl-tabs',
    },
    { id: 'armlift', src: 'ArmliftingDiagnosticsHub.tsx', css: 'arm-diag-lab.css', hero: 'dl-hero', tabs: 'lift-tabs' },
  ];

  it.each(hubs)(
    '$id: hero и вкладки на лабораторной системе, свой scoped CSS без сырого accent-hex',
    ({ src, css, hero, tabs }) => {
      const source = read(src);
      expect(source).toContain(hero);
      expect(source).toContain(tabs);
      expect(source).toMatch(/import '\.\/[a-z-]+-lab\.css'/);
      const styles = read(css);
      expect(styles).toContain('.diag-studio .ds-workspace');
      expect(styles).not.toMatch(/#00e68a|#c9f73a/i);
    },
  );

  it('movement: LiftMasterCard переведён на .dl-панели и .dl-tab-селектор движения', () => {
    const lift = read('LiftMasterCard.tsx');
    expect(lift).toContain('dl-panel');
    expect(lift).toContain('dl-tab');
    expect(lift).toContain('lm-lift-tab');
  });

  it('arm: HubHead переведён на .dl-hero, .ad-hub-tabbar/.ad-steps перекрыты arm-diag-lab.css', () => {
    const arm = read('ArmDiagnosticsHub.tsx');
    const panels = read('arm-hub-panels.tsx');
    expect(arm).toContain("import './arm-diag-lab.css'");
    expect(arm).toContain('data-arm="hub-tabbar"');
    expect(panels).toContain('dl-hero');
    const styles = read('arm-diag-lab.css');
    expect(styles).toContain('.diag-studio .ds-workspace');
    expect(styles).toContain('.ad-hub-tabbar');
    expect(styles).not.toMatch(/#00e68a|#c9f73a/i);
  });

  it('лабораторные CSS-слои покрывают все шесть направлений и не используют глобальный filter', () => {
    const cssFiles = [
      'bb-hub-lab.css',
      'movement-diag-lab.css',
      'wl-diag-lab.css',
      'strongman-diag-lab.css',
      'arm-diag-lab.css',
    ];
    for (const file of cssFiles) {
      const css = read(file);
      expect(css, `${file}: scope`).toMatch(/\.diag-studio\s+\.ds-workspace/);
      expect(css, `${file}: no global filter hack`).not.toMatch(
        /(^|\n)\s*(img|div|section|button)\s*\{[^}]*filter\s*:/,
      );
    }
  });

  it('оболочка не показывает дублирующий большой hero в режиме направления', () => {
    const hub = read('DiagnosticStudioHub.tsx');
    expect(hub).toContain("mode === 'overview' ?");
    expect(hub).toContain('ds-crumb');
    expect(hub).not.toContain('ds-hero--compact');
  });
});
