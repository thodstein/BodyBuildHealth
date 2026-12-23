/**
 * BbWearableSyncBar.tsx — панель синхронизации телеметрии (HRV, RHR, сон, шаги)
 * для Шага 1 («Базовые параметры»): нативный Health-мост в Capacitor + импорт CSV/JSON
 * Garmin/Apple Health/Oura/Huawei Health и индикатор личного HRV baseline в веб/PWA.
 */
import React from 'react';
import {
  computePersonalHrvBaseline,
  getHealthBridgeAvailability,
  loadWearableHistory,
  parseWearableImportText,
  saveWearableDaily,
  syncNativeHealthTelemetry,
  wearableSourceLabel,
  type WearableSource,
} from '../../../core/health-telemetry-bridge';
import { wearableRecoveryFactor, type WearableDaily } from '../../../engines/bb/bb-wearable.engine';

export interface BbWearableSyncBarProps {
  wearableData: WearableDaily | null;
  onSynced?: () => void;
}

const IMPORT_SOURCE_OPTIONS: Array<{ id: WearableSource; label: string }> = [
  { id: 'huawei_health', label: 'Huawei Health' },
  { id: 'garmin_import', label: 'Garmin / Oura / Whoop' },
  { id: 'apple_health', label: 'Apple Health' },
];

export const BbWearableSyncBar: React.FC<BbWearableSyncBarProps> = ({ wearableData, onSynced }) => {
  const [importOpen, setImportOpen] = React.useState(false);
  const [importText, setImportText] = React.useState('');
  const [importSource, setImportSource] = React.useState<WearableSource>('garmin_import');
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const avail = React.useMemo(() => getHealthBridgeAvailability(), []);
  const history = React.useMemo(() => loadWearableHistory(), [wearableData]);
  const personalBaseline = wearableData?.hrvBaseline ?? computePersonalHrvBaseline(history);
  const factor = wearableRecoveryFactor(wearableData, personalBaseline);

  const hrvRatioPct =
    wearableData?.morningHRV != null && personalBaseline && personalBaseline >= 20
      ? Math.round(((wearableData.morningHRV - personalBaseline) / personalBaseline) * 100)
      : null;

  const handleNativeSync = async () => {
    setBusy(true);
    try {
      const res = await syncNativeHealthTelemetry();
      setStatusMsg(res.message);
      if (res.ok) onSynced?.();
    } finally {
      setBusy(false);
    }
  };

  const applyImportText = (raw: string) => {
    const { daily, importedDays } = parseWearableImportText(raw, { source: importSource });
    if (!daily) {
      setStatusMsg('Не удалось распознать метрики HRV / RHR / сон в тексте.');
      return;
    }
    // Сохраняем все дни в историю, чтобы сразу рассчитать персональный HRV baseline.
    for (const row of importedDays.slice(0, -1)) {
      saveWearableDaily(row, { appendHistory: true });
    }
    const saved = saveWearableDaily(daily, { appendHistory: true });
    // saveWearableDaily глотает квоту/приватный режим и возвращает payload без syncedAt:
    // не выдаём «обновлено», если запись не легла.
    if (!saved || !saved.syncedAt) {
      setStatusMsg('Не удалось сохранить телеметрию (хранилище недоступно или переполнено).');
      return;
    }
    setStatusMsg(
      `Импортировано записей: ${importedDays.length} (${wearableSourceLabel(importSource)}). Восстановление обновлено.`,
    );
    setImportOpen(false);
    setImportText('');
    onSynced?.();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') applyImportText(reader.result);
    };
    reader.readAsText(file);
  };

  return (
    <div
      data-bb="wearable-sync-bar"
      style={{
        marginTop: 8,
        padding: '8px 10px',
        borderRadius: 10,
        border: '1px solid var(--surface-subtle, rgba(255,255,255,0.045))',
        background: 'var(--surface-2, #181d26)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div
          style={{
            fontSize: 11,
            color: 'var(--text, #e2e8f0)',
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <span>
            ⚡ Восстановление: <strong>{Math.round(factor * 100)}%</strong>
          </span>
          {personalBaseline != null && (
            <span style={{ color: 'var(--info, #38bdf8)' }}>
              База HRV: {personalBaseline} мс
              {hrvRatioPct != null && ` (${hrvRatioPct >= 0 ? '+' : ''}${hrvRatioPct}%)`}
            </span>
          )}
          {wearableData?.restingHR != null && <span>RHR: {wearableData.restingHR}</span>}
          {wearableData?.steps != null && <span>Шаги: {wearableData.steps}</span>}
          {wearableData?.source && (
            <span data-bb="wearable-source" style={{ color: 'var(--text-secondary, #94a3b8)' }}>
              Источник: {wearableSourceLabel(wearableData.source)}
              {wearableData.date ? ` · ${wearableData.date}` : ''}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {avail.native && (
            <button
              type="button"
              data-bb="wearable-native-sync"
              disabled={busy}
              onClick={handleNativeSync}
              style={{
                minHeight: 44,
                padding: '6px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--info, #38bdf8)',
                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                color: 'var(--info, #38bdf8)',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {busy ? 'Синхронизация…' : '⌚ Синхр. Health'}
            </button>
          )}
          <button
            type="button"
            data-bb="wearable-import-toggle"
            onClick={() => setImportOpen((v) => !v)}
            style={{
              minHeight: 44,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid var(--text-muted, rgba(248,250,252,0.58))',
              background: 'transparent',
              color: 'var(--text, #e2e8f0)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {importOpen ? 'Скрыть импорт' : '📥 Импорт CSV/JSON'}
          </button>
        </div>
      </div>

      {importOpen && (
        <div
          data-bb="wearable-import-drawer"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            paddingTop: 6,
            borderTop: '1px dashed var(--surface-subtle, rgba(255,255,255,0.045))',
          }}
        >
          <div style={{ fontSize: 10, color: 'var(--text-secondary, #94a3b8)' }}>
            Формат CSV (`date,hrv,rhr,sleep,steps`) или JSON (Garmin/Oura/Whoop/Apple Health/Huawei Health).
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-secondary, #94a3b8)' }}>
            {
              'Huawei Health: Здоровье → Я → Конфиденциальность → Запросить данные → CSV, либо включите передачу Huawei Health → Health Connect и нажмите «Синхр. Health».'
            }
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'var(--text-secondary, #94a3b8)' }}>Источник импорта:</span>
            {IMPORT_SOURCE_OPTIONS.map((opt) => {
              const active = importSource === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-bb={`wearable-import-source-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => setImportSource(opt.id)}
                  style={{
                    minHeight: 44,
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: active
                      ? '1px solid var(--info, #38bdf8)'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: active ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--surface-2, #181d26)',
                    color: active ? 'var(--info, #38bdf8)' : 'var(--text, #f8fafc)',
                    fontSize: 11,
                    fontWeight: active ? 700 : 600,
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <textarea
            data-bb="wearable-import-textarea"
            rows={3}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'date,hrv,rhr,sleep,steps\n2026-12-10,64,56,7.5,8400'}
            style={{
              width: '100%',
              minHeight: 96,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              padding: 10,
              fontSize: 16,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              fontFamily: 'monospace',
            }}
          />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              data-bb="wearable-import-apply"
              onClick={() => applyImportText(importText)}
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Применить телеметрию
            </button>
            <label
              style={{
                fontSize: 11,
                color: 'var(--info, #38bdf8)',
                cursor: 'pointer',
                minHeight: 44,
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <span>Выбрать файл (.csv/.json)</span>
              <input type="file" accept=".csv,.json" onChange={handleFileChange} style={{ display: 'none' }} />
            </label>
          </div>
        </div>
      )}

      {statusMsg && (
        <div data-bb="wearable-sync-status" style={{ fontSize: 10.5, color: 'var(--info, #38bdf8)' }}>
          {statusMsg}
        </div>
      )}
    </div>
  );
};
