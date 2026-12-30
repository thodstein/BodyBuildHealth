import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, saveTextFileApk: vi.fn(async () => 'saved' as const) };
});

import { QualityAuditV2Card } from '../StudioQualityAuditV2';
import { QualityHub } from '../QualityHub';
import type { QualityAuditV2Result } from '../../../../engines/studios/quality-audit-v2.engine';
import { QUALITY_AUDIT_EXPORT_FORMAT } from '../../../../engines/studios/program-export.engine';
import { saveTextFileApk } from '../../../../core/apk-share';
import { createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

const saveMock = vi.mocked(saveTextFileApk);

function makeAudit(overrides: Partial<QualityAuditV2Result> = {}): QualityAuditV2Result {
  return {
    checks: [
      {
        id: 'patterns_coverage',
        group: 'patterns',
        label: 'Покрытие паттернов',
        status: 'issue',
        value: 'нет: hinge',
        why: 'Среди 5 классифицированных упражнений нет hinge.',
      },
      {
        id: 'equipment_gym',
        group: 'equipment',
        label: 'Оборудование зала',
        status: 'skipped',
        value: 'профиль зала не задан',
        why: 'Пустой профиль оборудования — проверка пропускается.',
      },
      {
        id: 'session_time',
        group: 'time',
        label: 'Время сессии',
        status: 'ok',
        value: 'макс 45 мин ≤ лимит 60 мин',
        why: 'Лимит — training.minutesPerSession профиля.',
      },
    ],
    issues: [
      {
        id: 'sfr_no_lengthened',
        severity: 'low',
        group: 'sfr',
        message: 'Нет упражнений с растянутой позицией (lengthened)',
        why: 'SFR/профиль — ориентир.',
      },
      {
        id: 'injury_excluded_chest',
        severity: 'high',
        group: 'injuries',
        message: 'Исключённая мышца в программе: chest — Жим штанги лёжа',
        why: 'Активная травма с exclude=true.',
      },
      {
        id: 'pattern_missing_hinge',
        severity: 'medium',
        group: 'patterns',
        message: 'Нет упражнений паттерна «наклон / задняя цепь (hinge)»',
        why: 'Среди 5 упражнений нет hinge.',
      },
    ],
    summary: {
      totalExercises: 5,
      totalSets: 15,
      classified: 5,
      unknown: 0,
      patternSets: { squat: 3, hinge: 0, push: 3, pull: 3, carry: 0, core: 3, unilateral: 0 },
      presentPatterns: ['squat', 'push', 'pull', 'core'],
      missingPatterns: ['hinge', 'carry', 'unilateral'],
      pushSets: 3,
      pullSets: 3,
      pushPullRatio: 1,
      sfrClassified: 5,
      sfrUnknown: 0,
      avgSfr: 3.5,
      lengthenedShare: 0,
      unilateralShare: 0,
      equipmentChecked: false,
      equipmentMissing: [],
      sessionLimitMin: 60,
      sessionMinutes: [{ name: 'День 1', minutes: 45, estimated: false, overLimit: false }],
      maxSessionMinutes: 45,
      overLimitSessions: 0,
      activeInjuries: 1,
      avoidAxialLoad: false,
      issuesBySeverity: { high: 1, medium: 1, low: 1 },
    },
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('QualityAuditV2Card — рендер карточки аудита v2', () => {
  it('Worksheet, LedgerTable (Группа/Проверка/Статус/Значение/Почему), статусы и note', () => {
    const { container } = render(<QualityAuditV2Card audit={makeAudit()} />);

    expect(container.textContent).toContain('Аудит v2: паттерны · зал · время · травмы · SFR');
    const table = container.querySelector(
      'table[aria-label="Проверки аудита программы v2"]',
    ) as HTMLTableElement | null;
    expect(table).not.toBeNull();
    const headers = Array.from(table!.querySelectorAll('th[scope="col"]')).map((th) => th.textContent);
    expect(headers).toEqual(['Группа', 'Проверка', 'Статус', 'Значение', 'Почему']);

    const rows = table!.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Паттерны');
    expect(rows[0].textContent).toContain('Покрытие паттернов');
    expect(rows[0].textContent).toContain('Проблема');
    expect(rows[0].textContent).toContain('нет: hinge');
    expect(rows[0].textContent).toContain('Среди 5 классифицированных упражнений нет hinge.');
    expect(rows[1].textContent).toContain('Оборудование');
    expect(rows[1].textContent).toContain('Пропущено');
    expect(rows[2].textContent).toContain('Время');
    expect(rows[2].textContent).toContain('OK');

    expect(container.textContent).toContain(
      'Эвристики приложения — ориентир, не диагноз; пустой профиль зала не даёт ложных ошибок.',
    );
    expect(container.textContent).not.toContain('NaN');
    expect(container.textContent).not.toContain('undefined');
  });

  it('Приоритеты отсортированы high → medium → low (даже если вход не отсортирован), с «почему»', () => {
    const { container } = render(<QualityAuditV2Card audit={makeAudit()} />);

    const section = container.querySelector('[data-q="quality-audit-v2-issues"]');
    expect(section).not.toBeNull();
    expect(section!.querySelector('h3')?.textContent).toBe('Приоритеты');
    const items = Array.from(section!.querySelectorAll('li'));
    expect(items.map((li) => li.getAttribute('data-severity'))).toEqual(['high', 'medium', 'low']);
    expect(items[0].textContent).toContain('Высокий');
    expect(items[0].textContent).toContain('Исключённая мышца в программе: chest');
    expect(items[0].textContent).toContain('Почему: Активная травма с exclude=true.');
    expect(items[1].textContent).toContain('Средний');
    expect(items[1].textContent).toContain('hinge');
    expect(items[2].textContent).toContain('Низкий');
    expect(items[2].textContent).toContain('lengthened');
    expect(items[0].textContent).toContain('Травмы');
    expect(items[1].textContent).toContain('Паттерны');
    expect(items[2].textContent).toContain('SFR');
  });

  it('без issues блок «Приоритеты» отсутствует; пустые checks → честный empty-state, без NaN/undefined', () => {
    const { container } = render(<QualityAuditV2Card audit={makeAudit({ checks: [], issues: [] })} />);

    expect(container.querySelector('[data-q="quality-audit-v2-issues"]')).toBeNull();
    expect(container.textContent).toContain('Проверок нет — нет данных программы.');
    expect(container.textContent).toContain(
      'Эвристики приложения — ориентир, не диагноз; пустой профиль зала не даёт ложных ошибок.',
    );
    expect(container.textContent).not.toContain('NaN');
    expect(container.textContent).not.toContain('undefined');
  });
});

function makeAuditProgram(id: string, opts: { estimatedMin?: number } = {}): UserProgram {
  const program = createBlank('bb');
  program.meta.id = id;
  program.meta.title = 'Audit Export';
  program.meta.weeks = 1;
  program.meta.daysPerWeek = 1;
  program.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 's1',
          name: 'День 1 · Грудь',
          focus: 'chest',
          ...(opts.estimatedMin != null ? { estimatedMin: opts.estimatedMin } : {}),
          blocks: [
            {
              id: 'b1',
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [{ reps: 8, rir: 2, weight: 60, restSec: 120 }],
            },
          ],
        },
      ],
    },
  ];
  return program as UserProgram;
}

function seedAuditProfile(opts: { injuries?: Array<Record<string, unknown>>; minutesPerSession?: number } = {}): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        training: {
          injuries: opts.injuries ?? [],
          ...(opts.minutesPerSession != null ? { minutesPerSession: opts.minutesPerSession } : {}),
        },
      },
    }),
  );
}

describe('QualityHub — интеграция аудита v2', () => {
  it('без программы карточка аудита не рендерится (пусто, ничего не падает)', () => {
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    expect(container.querySelector('[data-q="quality-audit-v2"]')).toBeNull();
    expect(container.querySelector('[data-q="quality-audit-v2-issues"]')).toBeNull();
  });

  it('с программой: карточка аудита v2 и приоритеты появляются, без NaN/undefined', () => {
    const program = createBlank('bb');
    program.meta.id = 'audit-v2-hub';
    program.meta.title = 'Аудит v2';
    program.meta.weeks = 1;
    program.meta.daysPerWeek = 1;
    program.bb!.weeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's1',
            name: 'День 1 · Грудь',
            focus: 'chest',
            blocks: [
              {
                id: 'b1',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 8, rir: 2, weight: 60, restSec: 120 }],
              },
            ],
          },
        ],
      },
    ];
    saveUserProgram(program as UserProgram, 'seed');

    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    const card = container.querySelector('[data-q="quality-audit-v2"]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('Паттерны');
    expect(card!.textContent).toContain('Покрытие паттернов');
    expect(card!.textContent).toContain('Приоритеты');
    expect(card!.textContent).not.toContain('NaN');
    expect(card!.textContent).not.toContain('undefined');
    // Обновлённая честная заметка в Worksheet «Зал и инвентарь».
    expect(container.textContent).toContain(
      'Оборудование зала учитывается в аудите v2 ниже; пустой профиль оборудования не даёт ложных ошибок',
    );
  });

  it('правка травмы и лимита времени в he_profile_v2 подхватывается по storage-событию без ремаунта', () => {
    saveUserProgram(makeAuditProgram('audit-ctx', { estimatedMin: 45 }), 'seed');
    seedAuditProfile({ injuries: [], minutesPerSession: 60 });
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    const card = () => container.querySelector('[data-q="quality-audit-v2"]');
    expect(card()).not.toBeNull();
    expect(card()!.textContent).not.toContain('Исключённая мышца в программе: chest');
    expect(card()!.textContent).not.toContain('Сессия «День 1 · Грудь»');

    act(() => {
      seedAuditProfile({
        injuries: [{ muscle: 'chest', from: '2000-01-01', exclude: true }],
        minutesPerSession: 30,
      });
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_profile_v2' }));
    });
    expect(card()!.textContent).toContain('Исключённая мышца в программе: chest');
    expect(card()!.textContent).toContain('Сессия «День 1 · Грудь»');
    // Топ-3 мастхеда: high-issue аудита v2 попадает первым.
    const mastheadItems = container.querySelectorAll('ul[aria-label="Главные замечания"] li');
    expect(mastheadItems.length).toBeGreaterThan(0);
    expect(mastheadItems.length).toBeLessThanOrEqual(3);
    expect(mastheadItems[0].textContent).toContain('Исключённая мышца в программе: chest');

    act(() => {
      seedAuditProfile({ injuries: [], minutesPerSession: 60 });
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_profile_v2' }));
    });
    expect(card()!.textContent).not.toContain('Исключённая мышца в программе: chest');
    expect(card()!.textContent).not.toContain('Сессия «День 1 · Грудь»');
  });

  it('экспорт аудита содержит merged issues (top-3 мастхеда) и полный auditV2', async () => {
    saveMock.mockClear();
    saveUserProgram(makeAuditProgram('audit-export'), 'seed');
    seedAuditProfile({ injuries: [{ muscle: 'chest', from: '2000-01-01', exclude: true }] });

    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    const mitem = container.querySelectorAll('ul[aria-label="Главные замечания"] li');
    expect(mitem.length).toBeGreaterThan(0);
    expect(mitem[0].textContent).toContain('Исключённая мышца в программе: chest');

    const auditBtn = screen.getByRole('button', { name: 'Экспорт аудита (JSON)' });
    await waitFor(() => expect(auditBtn).not.toBeDisabled());
    fireEvent.click(auditBtn);
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));

    const [filename, text] = saveMock.mock.calls[0];
    expect(filename).toBe('quality-audit-audit-export.json');
    const parsed = JSON.parse(String(text)) as {
      format: string;
      programId: string;
      summary: {
        issues: Array<{ id?: string; severity?: string; message: string }>;
        auditV2?: QualityAuditV2Result;
      };
    };
    expect(parsed.format).toBe(QUALITY_AUDIT_EXPORT_FORMAT);
    expect(parsed.programId).toBe('audit-export');
    expect(parsed.summary.issues[0]).toMatchObject({
      id: 'injury_excluded_chest',
      severity: 'critical',
    });
    expect(parsed.summary.issues[0].message).toContain('Исключённая мышца в программе: chest');
    expect(parsed.summary.auditV2).toBeTruthy();
    expect(parsed.summary.auditV2!.checks.length).toBeGreaterThan(0);
    const auditIssue = parsed.summary.auditV2!.issues.find((i) => i.id === 'injury_excluded_chest');
    expect(auditIssue?.severity).toBe('high');
  });
});
