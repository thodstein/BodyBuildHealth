/**
 * bb-hub-symmetry-tab.tsx — таб «Пропорции» (волна 3 плана хабов: декомпозиция).
 *
 * Перенос разметки 1:1 из `BBDiagnosticsHub.tsx`. Границы знания прежние:
 *  - «Симметрия: нет замеров» вместо 100/«пропорции в норме» (BB-D-02);
 *  - коридор Маккаллума и триада показываются только при введённом запястье/замерах;
 *  - снимок замеров пишется локальной датой (BB-D-08), дельты — из движка симметрии.
 * Компонент без состояния: `state`/`setState` приходят пропсами.
 */
import React from 'react';
import { Icon } from '../../kit/Icon';
import { measureDeltas, type MeasureSnapshot } from '../../../engines/bb/bb-symmetry.engine';
import { BbNum } from './bb-hub-controls';
import type { BBState } from './BBDiagnosticsHub';

export interface BbSymmetryTabProps {
  state: Pick<BBState, 'circ' | 'wristCm'>;
  setState: React.Dispatch<React.SetStateAction<BBState>>;
  /** Симметрия из отчёта диагностики (tested = есть ≥2 обхвата). */
  symmetry: { tested: boolean; score: number; issues: string[]; ratios: Record<string, number | string> };
  /** Идеал Маккаллума по запястью; null — запястье не введено. */
  mcCallum: Record<string, number> | null;
  /** Триада шея = бицепс = голень, Δ% (null — данных мало). */
  triadDev: number | null;
  measureHist: MeasureSnapshot[];
  takeMeasureSnapshot: () => void;
  /** Замеры числами (только введённые) — источник дельт. */
  measNum: Record<string, number>;
  /** Русское название обхвата. */
  circRu: (k: string) => string;
}

export const BbSymmetryTab: React.FC<BbSymmetryTabProps> = ({
  state, setState, symmetry, mcCallum, triadDev, measureHist, takeMeasureSnapshot, measNum, circRu,
}) => (
  <div className="bb-lab-tabbody bb-lab-tab-symmetry">
    <div className="bb-lab-section-title" role="heading" aria-level={3}>Пропорции — замеры (см) + лево/право + идеал Маккаллума</div>
    <div className="bb-lab-callout">Пол/возраст/цикл — в <b>профиле</b> (здесь только сантиметры и дельты, без дублей).</div>
    <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6" data-bb="circ-main">
      {[{ k: 'heightCm', ru: 'Рост, см' }, { k: 'weightKg', ru: 'Вес, кг' }, { k: 'chest', ru: 'Грудь, см' }, { k: 'waist', ru: 'Талия, см' }, { k: 'hips', ru: 'Бёдра, см' }, { k: 'shoulderWidth', ru: 'Плечи (ширина), см' }, { k: 'neck', ru: 'Шея, см' }].map(({ k, ru }) => (
        <BbNum key={k} label={ru} value={state.circ[k] || ''} onChange={(v) => setState(s => ({ ...s, circ: { ...s.circ, [k]: v } }))} placeholder="—" step={0.5} />
      ))}
    </div>
    <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6" data-bb="circ-lr">
      {[{ k: 'bicepL', ru: 'Бицепс левый, см' }, { k: 'bicepR', ru: 'Бицепс правый, см' }, { k: 'thighL', ru: 'Бедро левое, см' }, { k: 'thighR', ru: 'Бедро правое, см' }, { k: 'calfL', ru: 'Голень левая, см' }, { k: 'calfR', ru: 'Голень правая, см' }, { k: 'forearmL', ru: 'Предплечье левое, см' }, { k: 'forearmR', ru: 'Предплечье правое, см' }].map(({ k, ru }) => (
        <BbNum key={k} label={ru} value={state.circ[k] || ''} onChange={(v) => setState(s => ({ ...s, circ: { ...s.circ, [k]: v } }))} placeholder="—" step={0.5} />
      ))}
    </div>
    <div className="bb-lab-wrist-grid">
      <BbNum label="Запястье, см (Маккаллум)" value={state.wristCm} onChange={(v) => setState(s => ({ ...s, wristCm: v }))} placeholder="17,5" step={0.5} />
      <span className="bb-lab-wrist-note">{mcCallum && <span className="bb-lab-micro" data-tone="accent">Маккаллум: грудь {mcCallum.chest} · биц {mcCallum.bicep} · икры {mcCallum.calf} · талия {mcCallum.waist}</span>}</span>
      {triadDev != null && <span className="bb-lab-tag bb-lab-wrist-tag" data-tone={triadDev >= 12 ? 'danger' : 'ok'}>Триада шея=биц=икры Δ {triadDev}%</span>}
    </div>
    <div className="bb-lab-card bb-lab-sym-status" data-state={!symmetry.tested ? 'nodata' : symmetry.score < 70 ? 'low' : 'ok'}>
      <div className="bb-lab-block-title bb-lab-mb0" data-tone={!symmetry.tested ? 'faint' : symmetry.score < 70 ? 'danger' : 'ok'}>{symmetry.tested ? `Симметрия ${symmetry.score}/100` : 'Симметрия: нет замеров'}</div>
      <div className="bb-lab-line">{Object.entries(symmetry.ratios).map(([k, v]) => `${circRu(k)} ${typeof v === 'number' ? v.toFixed(2) : v}`).join(' · ') || '— замеры не введены'}</div>
      <div className="bb-lab-micro bb-lab-mt4" data-tone={!symmetry.tested ? 'faint' : symmetry.score < 70 ? 'danger' : undefined}>{symmetry.issues.join(' · ') || (symmetry.tested ? 'Пропорции в норме' : 'Введи ≥2 обхвата — оценка пропорций появится после этого (сейчас 0 замеров, это не «норма»)')}</div>
    </div>
    <div className="bb-lab-card bb-lab-sym-track">
      <div className="bb-lab-row bb-lab-mb6">
        <b className="bb-lab-block-title bb-lab-mb0"><Icon name="camera" size={16} /> Трекинг замеров</b>
        <button onClick={takeMeasureSnapshot} data-bb="snapshot" className="bb-lab-btn bb-lab-btn--soft">Снимок сегодня</button>
        <span className="bb-lab-micro">снимков: {measureHist.length} · перепроверка через ~4 нед</span>
      </div>
      {measureHist.length === 0 && <div className="bb-lab-micro">Пока пусто — введи замеры и нажми «Снимок», дельты появятся здесь и в причинах (наследственность).</div>}
      {measureHist.length > 0 && (() => {
        const last = measureHist[measureHist.length - 1];
        const deltas = measureDeltas(last, measNum as any);
        const keys = Object.keys(deltas);
        if (!keys.length) return <div className="bb-lab-micro">Снимок {last.date} — введи новые замеры для дельты.</div>;
        return (
          <div>
            <div className="bb-lab-micro bb-lab-mb4">vs {last.date}:</div>
            <div className="bb-lab-chips">
              {keys.map((k) => {
                const d = deltas[k];
                const goodUp = k !== 'waist';
                const good = d.deltaPct === 0 ? null : (d.deltaPct > 0) === goodUp;
                return <span key={k} className="bb-lab-tag" data-tone={good == null ? undefined : good ? 'ok' : 'warn'}>{circRu(k)} {d.from}→{d.to} ({d.deltaPct > 0 ? '+' : ''}{d.deltaPct}%)</span>;
              })}
            </div>
          </div>
        );
      })()}
    </div>
  </div>
);

export default BbSymmetryTab;
