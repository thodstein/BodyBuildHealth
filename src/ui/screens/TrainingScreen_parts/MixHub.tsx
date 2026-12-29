/** MixHub.tsx — тренировочные миксы / пресеты здоровья (Студия восстановления).
 *  Режимы: TrainingMixTab (пред/во время/после) + MixPresetsCard (7 стеков).
 *  Экспорт Capacitor-safe; ключи/данные не меняются.
 */
import React, { useMemo, useState, useEffect } from 'react';
import { TrainingMixTab } from './TrainingMixTab';
import { MixPresetsCard } from './MixPresetsCard';
import { readDiaryMixes, buildMixExportHtml, buildMixExportCsv } from '../../../engines/training-plan-save.engine';
import { isCapacitorNative } from '../../../core/app-platform';
import { saveTextFile } from '../../../core/native-bridge';
import { getProfile } from '../../../core/profile-manager';
import { SupplementTimeline } from './StudioKidneyPeriExtras';
import { buildSupplementTimeline } from '../../../engines/studios/supplement-timeline.engine';
import { Worksheet } from './StudioKit';

const ACCENT = 'var(--ts-signal, var(--info, #60a5fa))';
const CARD: React.CSSProperties = {
  background: 'var(--ts-surface, var(--surface-1, #12161d))',
  border: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
  borderRadius: 12,
  padding: 12,
  marginBottom: 10,
};
type MixHubMode = 'training' | 'health';

const MODE_DEFS: Array<{ m: MixHubMode; label: string; icon: string; desc: string; accent: string; hint: string }> = [
  {
    m: 'training',
    label: 'Тренировочные',
    icon: 'training',
    desc: 'Цели: Памп/Выносливость/Сила/Фокус — пред/во время/после',
    accent: 'var(--ts-signal, var(--info, #60a5fa))',
    hint: 'Расчёт от цели + тип/время/дозы/форма + скоринг и безопасность',
  },
  {
    m: 'health',
    label: 'Пресеты здоровья',
    icon: 'health',
    desc: 'Сердце/суставы/сон/печень/иммунитет/антистресс/восстановление',
    accent: 'var(--accent, #60a5fa)',
    hint: '7 стеков: состав pre/intra/post из каталога',
  },
];

function notifyMix(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

export const MixHub: React.FC<{ initialMode?: MixHubMode }> = ({ initialMode }) => {
  const [mode, setMode] = useState<MixHubMode>(initialMode ?? 'training');
  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  const savedMixes = readDiaryMixes();
  const profileWeight = (() => {
    try {
      const w = Number((getProfile()?.settings as any)?.personal?.weight);
      return Number.isFinite(w) && w > 0 ? w : null;
    } catch {
      return null;
    }
  })();

  const active = MODE_DEFS.find((d) => d.m === mode)!;

  const timeline = useMemo(() => {
    try {
      const latest = savedMixes && savedMixes.length ? savedMixes[savedMixes.length - 1] : null;
      const selectedIds = Array.isArray((latest as any)?.substances)
        ? ((latest as any).substances as any[]).map((x) => String(x?.id || x?.name || '')).filter(Boolean)
        : [];
      return buildSupplementTimeline({ selectedIds, weightKg: profileWeight || undefined });
    } catch {
      return buildSupplementTimeline({ selectedIds: [] });
    }
  }, [savedMixes, profileWeight]);

  const handleExportHtml = () => {
    const mixes = readDiaryMixes();
    if (!mixes || mixes.length === 0) {
      notifyMix('Нет сохранённых миксов для печати', 'info');
      return;
    }
    try {
      const html = buildMixExportHtml(mixes);
      if (isCapacitorNative()) {
        saveTextFile('mixes-report.html', html)
          .then((ok) =>
            notifyMix(ok ? 'Отчёт сохранён / Share' : 'Не удалось сохранить отчёт', ok ? 'success' : 'warning'),
          )
          .catch(() => notifyMix('Не удалось сохранить отчёт', 'warning'));
        return;
      }
      const w = window.open('', '_blank');
      if (!w) {
        notifyMix('Всплывающие окна заблокированы', 'warning');
        return;
      }
      w.document.write(html);
      w.document.close();
      w.print();
    } catch {
      notifyMix('Ошибка при формировании отчёта', 'warning');
    }
  };

  const handleExportCsv = () => {
    const mixes = readDiaryMixes();
    if (!mixes || mixes.length === 0) {
      notifyMix('Нет сохранённых миксов для CSV', 'info');
      return;
    }
    try {
      const csv = buildMixExportCsv(mixes);
      if (isCapacitorNative()) {
        saveTextFile('mixes.csv', csv)
          .then((ok) => notifyMix(ok ? 'CSV сохранён / Share' : 'Не удалось сохранить CSV', ok ? 'success' : 'warning'))
          .catch(() => notifyMix('Не удалось сохранить CSV', 'warning'));
        return;
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'mixes.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      notifyMix('CSV миксов скачан', 'success');
    } catch {
      notifyMix('Ошибка экспорта CSV', 'warning');
    }
  };

  return (
    <div
      className="train-mixhub tstudio"
      data-studio="recovery"
      style={{
        padding: '4px 0 18px',
        color: 'var(--ts-text, var(--text, #f8fafc))',
        maxWidth: 840,
        margin: '0 auto',
      }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Миксы — единый центр
        </h2>
        <p className="tstudio-stage-sub">
          Тренировочные + пресеты здоровья{' '}
          {profileWeight ? `· вес из профиля ${profileWeight} кг` : '· укажите вес в профиле'}. Дозы и безопасность — из
          каталога ISSN/Examine, без дублей.
        </p>
        <div className="tstudio-row">
          <span className="tstudio-status-tag" data-tone="signal">
            ISSN · Examine
          </span>
        </div>
      </header>

      <div className="tstudio-seg" role="tablist" aria-label="Режимы миксов" style={{ marginTop: 12 }}>
        {MODE_DEFS.map((d) => {
          const isActive = mode === d.m;
          return (
            <button
              key={d.m}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setMode(d.m)}
              className="tstudio-seg-tab"
            >
              {d.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" aria-label={active.label} style={{ ...CARD, padding: 10 }}>
        <div className="tstudio-row" style={{ marginBottom: 8 }}>
          <span className="tstudio-status-tag" data-tone="signal">
            {active.label}
          </span>
          <span className="tstudio-small tstudio-muted">{active.desc}</span>
        </div>
        <div style={{ display: mode === 'training' ? 'block' : 'none' }}>
          <TrainingMixTab />
        </div>
        <div style={{ display: mode === 'health' ? 'block' : 'none' }}>
          <MixPresetsCard />
        </div>
      </div>

      <Worksheet
        label="Таймлайн добавок"
        desc="Утро · до/во время/после · вечер · сон; суммарный кофеин и safety-gates"
      >
        <SupplementTimeline result={timeline} />
      </Worksheet>

      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="tstudio-btn"
          data-kind="primary"
          data-mix="export-html"
          onClick={handleExportHtml}
        >
          Печать миксов {savedMixes.length > 0 ? `(${savedMixes.length})` : ''}
        </button>
        <button type="button" className="tstudio-btn" data-mix="export-csv" onClick={handleExportCsv}>
          CSV миксов {savedMixes.length > 0 ? `(${savedMixes.length})` : ''}
        </button>
      </div>
      <p className="tstudio-small tstudio-muted" style={{ textAlign: 'center', marginTop: 10 }}>
        Миксы — учебный инструмент: тренировочные цели (цель → пред/во время/после) + пресеты здоровья (7 стеков) в
        одном хабе. Не медицинская рекомендация.
      </p>
    </div>
  );
};

export default MixHub;
