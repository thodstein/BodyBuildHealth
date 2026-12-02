/**
 * ProgramStorageCard.tsx — диагностика хранилища ручных программ.
 *
 * Показывает, сколько программ из лимита занято и сколько байт занимает
 * библиотека/всё localStorage. Нужна, чтобы отказ `trySaveUserProgram`
 * («нет места») не был неожиданностью: пользователь видит запас заранее.
 */
import React from 'react';
import { ACCENT, CARD, DIM } from './training-ui';

export interface StorageUsage {
  programs: number;
  maxPrograms: number;
  programBytes: number;
  totalBytes: number;
  limitBytes: number;
}

function bytesOf(text: string): number {
  try {
    return new Blob([text]).size;
  } catch {
    return text.length * 2;
  }
}

/** Чистый расчёт: программы + всё localStorage. */
export function computeStorageUsage(
  programs: readonly unknown[],
  storage?: Storage | null,
  maxPrograms = 30,
  limitBytes = 5 * 1024 * 1024,
): StorageUsage {
  // Доступ к localStorage в приватном WebView может бросить SecurityError:
  // поэтому не в default-параметре, а внутри try.
  let store: Storage | null = storage ?? null;
  if (storage === undefined) {
    try {
      store = typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      store = null;
    }
  }
  let programBytes = 0;
  try {
    programBytes = bytesOf(JSON.stringify(programs));
  } catch {
    programBytes = 0;
  }
  let totalBytes = 0;
  if (store) {
    try {
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        if (!key) continue;
        totalBytes += bytesOf(key) + bytesOf(store.getItem(key) || '');
      }
    } catch {
      totalBytes = 0;
    }
  }
  return { programs: programs.length, maxPrograms, programBytes, totalBytes, limitBytes };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} КБ`;
  return `${Math.round(bytes / (1024 * 102.4)) / 10} МБ`;
}

export const ProgramStorageCard: React.FC<{ programs: readonly unknown[] }> = ({ programs }) => {
  // localStorage обходим только при смене набора программ — редактор рендерится часто.
  const usage = React.useMemo(() => computeStorageUsage(programs), [programs]);
  const programRatio = usage.limitBytes > 0 ? Math.min(1, usage.programBytes / usage.limitBytes) : 0;
  const totalRatio = usage.limitBytes > 0 ? Math.min(1, usage.totalBytes / usage.limitBytes) : 0;
  const nearPrograms = usage.programs >= usage.maxPrograms;
  const nearBytes = programRatio >= 0.8 || totalRatio >= 0.8;
  const color = nearPrograms || programRatio >= 0.95 || totalRatio >= 0.95 ? '#ef4444' : nearBytes ? '#f59e0b' : ACCENT;

  return (
    <div role="group" aria-label="Использование хранилища" style={{ ...CARD, padding: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color }}>💾 Хранилище</span>
        <span style={{ fontSize: 10, color: DIM, marginLeft: 'auto' }}>
          {usage.programs}/{usage.maxPrograms} программ
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 4, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(programRatio * 100)}
          aria-label="Занято хранилища программ"
          style={{ width: `${Math.max(2, programRatio * 100)}%`, height: '100%', background: color }}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 10, color: DIM, marginTop: 5 }}>
        <span>программы: {formatBytes(usage.programBytes)}</span>
        <span>всего: {formatBytes(usage.totalBytes)}</span>
      </div>
      {(nearPrograms || nearBytes) && (
        <div style={{ fontSize: 10, color: nearPrograms ? '#ef4444' : '#f59e0b', marginTop: 5, lineHeight: 1.4 }}>
          {nearPrograms
            ? `Достигнут лимит ${usage.maxPrograms} программ — новая сохранится только после удаления старой.`
            : 'Хранилище заполнено более чем на 80% — сделайте экспорт JSON и удалите лишнее.'}
        </div>
      )}
    </div>
  );
};
