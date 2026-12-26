import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from '../arm-v3-tools';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { createArmBackup, restoreArmBackup } from '../../../../engines/arm/arm-backup.engine';
import { loadPlatformLog, savePlatformLogEntry } from '../../../../engines/arm/arm-platform.engine';
import {
  importArmProtocolToPlatformDetailed,
  parseArmProtocolText,
} from '../../../../engines/arm/arm-protocol-import.engine';
import { isKvExcludedKey } from '../../../../core/cloud-kv';
import {
  addArmCoachAthlete,
  emptyArmCoachWorkspace,
  updateArmCoachAthlete,
} from '../../../../engines/arm/arm-coach-workspace.engine';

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
};

function makePlan() {
  return finalizeArmPlan(buildArmPlan(INPUT), { level: 'intermediate' });
}

function mockStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  } as Storage;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});

describe('ARM coach workspace: real editing and attached plans', () => {
  it('edits athlete name/note, lists attached plans, opens and deletes them', () => {
    const plan = makePlan();
    const onOpenPlan = vi.fn();
    const { container } = render(<ArmCoachWorkspaceCard plan={plan} onOpenPlan={onOpenPlan} />);
    const nameInput = container.querySelector('input[aria-label="Имя атлета"]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Иван' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить атлета' }));
    fireEvent.click(screen.getByRole('button', { name: 'Редактировать' }));
    fireEvent.change(container.querySelector('input[aria-label="Имя атлета (редактирование)"]')!, {
      target: { value: 'Иван Петров' },
    });
    fireEvent.change(container.querySelector('input[aria-label="Заметка тренера (редактирование)"]')!, {
      target: { value: 'hook, беречь локоть' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить атлета' }));
    expect(container.textContent).toContain('Иван Петров');
    expect(container.textContent).toContain('hook, беречь локоть');

    fireEvent.click(screen.getByRole('button', { name: 'Привязать текущий план' }));
    const planEl = container.querySelector('[data-arm="v3-coach-plan"]') as HTMLElement | null;
    expect(planEl).toBeTruthy();
    fireEvent.click(within(planEl!).getByRole('button', { name: 'Открыть' }));
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
    expect(onOpenPlan.mock.calls[0][0].weeks.length).toBe(plan.weeks.length);
    fireEvent.click(within(planEl!).getByRole('button', { name: 'Удалить' }));
    expect(container.querySelector('[data-arm="v3-coach-plan"]')).toBeNull();
  });

  it('clears sex explicitly (toggle off → null) and keeps it on string patch', () => {
    const res = addArmCoachAthlete(emptyArmCoachWorkspace(), { name: 'Анна', sex: 'female', ageYears: 29 });
    expect(res.athlete?.sex).toBe('female');
    const id = res.athlete!.id;
    const cleared = updateArmCoachAthlete(res.workspace, id, { sex: null } as any);
    expect(cleared.athletes[0].sex).toBeUndefined();
    const restored = updateArmCoachAthlete(cleared, id, { sex: 'male' });
    expect(restored.athletes[0].sex).toBe('male');
    const untouched = updateArmCoachAthlete(restored, id, { note: 'ok' });
    expect(untouched.athletes[0].sex).toBe('male');
  });
});

describe('ARM protocol import: honest saved state', () => {
  const RAW = 'Снаряд: Rolling Thunder\nДата: 2027-03-01\n1; 60; взял\n2; 65; не взял';

  it('saves protocol to platform log, reports added entries and disables repeat save', () => {
    const { container } = render(<ArmProtocolImportCard />);
    fireEvent.change(container.querySelector('textarea[aria-label="Текст протокола"]')!, {
      target: { value: RAW },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Разобрать текст' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить в журнал платформы' }));
    expect(container.textContent).toMatch(/Сохранено в журнал платформы: добавлено записей 2/);
    const btn = screen.getByRole('button', { name: 'Сохранено в журнал платформы' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(loadPlatformLog().length).toBe(2);
  });

  it('reports not saved when storage write fails and keeps button available', () => {
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_arm_platform_log') throw new Error('quota');
      original(key, value);
    });
    try {
      const { container } = render(<ArmProtocolImportCard />);
      fireEvent.change(container.querySelector('textarea[aria-label="Текст протокола"]')!, {
        target: { value: RAW },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Разобрать текст' }));
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить в журнал платформы' }));
      expect(container.textContent).toMatch(/Журнал платформы не обновлён/);
      const btn = screen.getByRole('button', { name: 'Сохранить в журнал платформы' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('refuses to save protocol without ARM consent and keeps button available', () => {
    localStorage.setItem('he_arm_consent_v1', '0');
    const { container } = render(<ArmProtocolImportCard />);
    fireEvent.change(container.querySelector('textarea[aria-label="Текст протокола"]')!, {
      target: { value: RAW },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Разобрать текст' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить в журнал платформы' }));
    expect(container.textContent).toMatch(/Нужно согласие ARM/);
    expect(localStorage.getItem('he_arm_platform_log')).toBeNull();
    const btn = screen.getByRole('button', { name: 'Сохранить в журнал платформы' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
  });

  it('does not false-positive when identical attempts already exist but write fails', () => {
    savePlatformLogEntry({ implement: 'rolling_thunder', weightKg: 60, success: true, dateIso: '2027-03-01' });
    savePlatformLogEntry({ implement: 'rolling_thunder', weightKg: 65, success: false, dateIso: '2027-03-01' });
    const preview = parseArmProtocolText(RAW, { sex: 'male' });
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_arm_platform_log') throw new Error('quota');
      original(key, value);
    });
    let res: ReturnType<typeof importArmProtocolToPlatformDetailed>;
    try {
      res = importArmProtocolToPlatformDetailed(preview, 'male');
    } finally {
      spy.mockRestore();
    }
    expect(res.savedCount).toBe(0);
    expect(res.ok).toBe(false);
  });

  it('reports partial save when the second write fails', () => {
    const preview = parseArmProtocolText(RAW, { sex: 'male' });
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    let writes = 0;
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_arm_platform_log') {
        writes++;
        if (writes >= 2) throw new Error('quota');
      }
      original(key, value);
    });
    let res: ReturnType<typeof importArmProtocolToPlatformDetailed>;
    try {
      res = importArmProtocolToPlatformDetailed(preview, 'male');
    } finally {
      spy.mockRestore();
    }
    expect(res.savedCount).toBe(1);
    expect(res.added).toBe(1);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/частично/i);
    expect(loadPlatformLog().length).toBe(1);
  });

  it('reports added=0 when the 52-entry cap evicts old attempts (no false added count)', () => {
    for (let i = 0; i < 52; i++) {
      savePlatformLogEntry({
        implement: 'rolling_thunder',
        weightKg: 40 + (i % 5),
        success: i % 2 === 0,
        dateIso: '2027-02-01',
      });
    }
    expect(loadPlatformLog().length).toBe(52);
    const preview = parseArmProtocolText(RAW, { sex: 'male' });
    const res = importArmProtocolToPlatformDetailed(preview, 'male');
    expect(res.ok).toBe(true);
    expect(res.savedCount).toBe(2);
    expect(res.added).toBe(0);
    expect(res.log.length).toBe(52);
  });

  it('UI reports partial save and disables repeat when the second write fails', () => {
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    let logWrites = 0;
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_arm_platform_log') {
        logWrites++;
        if (logWrites >= 2) throw new Error('quota');
      }
      original(key, value);
    });
    try {
      const { container } = render(<ArmProtocolImportCard />);
      fireEvent.change(container.querySelector('textarea[aria-label="Текст протокола"]')!, {
        target: { value: RAW },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Разобрать текст' }));
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить в журнал платформы' }));
      expect(container.textContent).toMatch(/Сохранено частично: 1\/2/);
      const btn = screen.getByRole('button', { name: 'Сохранено в журнал платформы' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('ARM backup replace/merge: stale ARM runtime', () => {
  it('replace removes stale track=arm runtime when backup lacks it; merge and other tracks keep it', () => {
    const backup = createArmBackup(mockStorage({ he_arm_consent_v1: '1', he_arm_last_plan: '{"weeks":[]}' }));
    const raw = JSON.stringify(backup.backup);
    const replaceTarget = mockStorage({
      he_arm_consent_v1: '1',
      he_pl_runtime: JSON.stringify({ track: 'arm', week: 2 }),
      he_other_track: 'keep',
    });
    const rep = restoreArmBackup(raw, { store: replaceTarget, mode: 'replace' });
    expect(rep.ok).toBe(true);
    expect(replaceTarget.getItem('he_pl_runtime')).toBeNull();
    expect(replaceTarget.getItem('he_other_track')).toBe('keep');

    const mergeRuntime = JSON.stringify({ track: 'arm', week: 3 });
    const mergeTarget = mockStorage({ he_arm_consent_v1: '1', he_pl_runtime: mergeRuntime });
    restoreArmBackup(raw, { store: mergeTarget, mode: 'merge' });
    expect(mergeTarget.getItem('he_pl_runtime')).toBe(mergeRuntime);

    const nonArmRuntime = JSON.stringify({ track: 'bb', week: 1 });
    const otherTarget = mockStorage({ he_arm_consent_v1: '1', he_pl_runtime: nonArmRuntime });
    restoreArmBackup(raw, { store: otherTarget, mode: 'replace' });
    expect(otherTarget.getItem('he_pl_runtime')).toBe(nonArmRuntime);
  });

  it('does not overwrite a foreign track runtime when backup contains ARM runtime', () => {
    const armRuntime = JSON.stringify({ track: 'arm', week: 2 });
    const backup = createArmBackup(
      mockStorage({
        he_arm_consent_v1: '1',
        he_pl_runtime: armRuntime,
        he_arm_last_plan: '{"weeks":[]}',
      }),
    );
    expect(Object.keys(backup.backup.entries)).toContain('he_pl_runtime');
    const bbRuntime = JSON.stringify({ track: 'bb', week: 5 });
    for (const mode of ['merge', 'replace'] as const) {
      const target = mockStorage({ he_arm_consent_v1: '1', he_pl_runtime: bbRuntime });
      const res = restoreArmBackup(JSON.stringify(backup.backup), { store: target, mode });
      expect(target.getItem('he_pl_runtime')).toBe(bbRuntime);
      expect(res.warnings.join(' ')).toContain('другого трека');
    }
  });

  it('replace without ARM consent does not delete existing health keys', () => {
    const backup = createArmBackup(mockStorage({ he_arm_consent_v1: '1', he_arm_last_plan: '{"weeks":[]}' }));
    const target = mockStorage({
      he_arm_consent_v1: '0',
      he_arm_platform_log: '[{"date":"2027-01-01","implement":"hub","weightKg":20,"success":true}]',
      he_arm_last_plan: '{"old":true}',
    });
    const res = restoreArmBackup(JSON.stringify(backup.backup), { store: target, mode: 'replace' });
    expect(res.ok).toBe(true);
    expect(target.getItem('he_arm_platform_log')).not.toBeNull();
    expect(target.getItem('he_arm_last_plan')).toBe('{"weeks":[]}');
  });

  it('rolls back replaced/created keys when a write fails mid-restore', () => {
    const backup = createArmBackup(
      mockStorage({
        he_arm_consent_v1: '1',
        he_arm_last_plan: '{"new":true}',
        he_arm_platform_log: '[]',
      }),
    );
    const base = mockStorage({
      he_arm_consent_v1: '1',
      he_arm_last_plan: '{"old":true}',
    });
    const realSet = base.setItem.bind(base);
    let writes = 0;
    let failedOnce = false;
    const failing = {
      ...base,
      get length() {
        return base.length;
      },
      getItem: (k: string) => base.getItem(k),
      key: (i: number) => base.key(i),
      removeItem: (k: string) => base.removeItem(k),
      clear: () => base.clear(),
      setItem: (k: string, v: string) => {
        writes++;
        if (writes >= 2 && !failedOnce) {
          failedOnce = true;
          throw new Error('quota');
        }
        realSet(k, v);
      },
    } as Storage;
    const res = restoreArmBackup(JSON.stringify(backup.backup), { store: failing, mode: 'replace' });
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toContain('Ошибка записи');
    expect(res.warnings.join(' ')).toContain('откат');
    // старый ключ восстановлен, новый (созданный первой записью) удалён
    expect(base.getItem('he_arm_last_plan')).toBe('{"old":true}');
    expect(base.getItem('he_arm_platform_log')).toBeNull();
  });
});

describe('ARM backup card UI', () => {
  it('reads a backup file, resets input before await and allows re-selecting the same file', async () => {
    const { container } = render(<ArmBackupRestoreCard />);
    const input = container.querySelector('input[aria-label="Файл бэкапа"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const payload = JSON.stringify({ format: 'arm-backup', version: 1, entries: { he_arm_last_plan: '{"w":[]}' } });
    const makeFile = () => {
      const f = new File([payload], 'backup.json', { type: 'application/json' });
      Object.defineProperty(f, 'text', { value: async () => payload });
      return f;
    };
    const f1 = makeFile();
    Object.defineProperty(input, 'files', { configurable: true, value: [f1] });
    fireEvent.change(input);
    expect(input.value).toBe('');
    await waitFor(() => {
      expect((container.querySelector('textarea[aria-label="JSON бэкапа ARM"]') as HTMLTextAreaElement).value).toBe(
        payload,
      );
    });
    // повторный выбор того же файла: input снова сбрасывается и текст читается
    fireEvent.change(container.querySelector('textarea[aria-label="JSON бэкапа ARM"]')!, {
      target: { value: '' },
    });
    const f2 = makeFile();
    Object.defineProperty(input, 'files', { configurable: true, value: [f2] });
    fireEvent.change(input);
    expect(input.value).toBe('');
    await waitFor(() => {
      expect((container.querySelector('textarea[aria-label="JSON бэкапа ARM"]') as HTMLTextAreaElement).value).toBe(
        payload,
      );
    });
  });
});

describe('ARM health keys cloud-kv gate', () => {
  it('health keys excluded from cloud when ARM consent is absent, allowed with consent', () => {
    localStorage.clear();
    expect(isKvExcludedKey('he_arm_platform_log')).toBe(true);
    expect(isKvExcludedKey('he_arm_last_plan')).toBe(false);
    localStorage.setItem('he_arm_consent_v1', '1');
    expect(isKvExcludedKey('he_arm_platform_log')).toBe(false);
  });
});
