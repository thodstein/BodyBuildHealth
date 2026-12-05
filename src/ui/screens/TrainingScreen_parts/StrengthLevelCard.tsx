import React from 'react';
import { getStrengthLevel, getNextLevelTarget } from '../../../engines/performance-analytics.engine';
import { EditorPopupSelect } from './EditorPopup';

export const StrengthLevelCard: React.FC = () => {
  const [slEx, setSlEx] = React.useState('squat');
  const [slWt, setSlWt] = React.useState(80);
  const [sl1RM, setSl1RM] = React.useState(140);
  const level = getStrengthLevel(slEx, slWt, sl1RM) as string;
  const next = getNextLevelTarget(slEx, slWt, level as any);
  return (
    <div className="card train-strengthlevel" style={{ marginTop: 8, padding: 10 }}>
      <h4 style={{ margin: '0 0 6px', fontSize: 12 }}>📊 Уровень силы</h4>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
        <div>
          <label style={{ fontSize: 10 }}>Упражнение</label>
          <EditorPopupSelect
            value={slEx || ''}
            onChange={(v) => setSlEx(v)}
            options={[
              { id: 'squat', label: 'Присед' },
              { id: 'bench', label: 'Жим' },
              { id: 'deadlift', label: 'Тяга' },
            ]}
            title="Упражнение"
            ariaLabel="Упражнение"
            buttonStyle={{
              width: '100%',
              padding: '4px',
              borderRadius: 4,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 11,
            }}
          />
        </div>
        <div>
          <label style={{ fontSize: 10 }}>Вес тела (кг)</label>
          <input
            type="number"
            value={slWt}
            onChange={(e) => setSlWt(parseFloat(e.target.value) || 0)}
            style={{
              width: '100%',
              padding: '4px',
              borderRadius: 4,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 11,
              boxSizing: 'border-box',
            }}
          />
        </div>
        <div>
          <label style={{ fontSize: 10 }}>1RM (кг)</label>
          <input
            type="number"
            value={sl1RM}
            onChange={(e) => setSl1RM(parseFloat(e.target.value) || 0)}
            style={{
              width: '100%',
              padding: '4px',
              borderRadius: 4,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 11,
              boxSizing: 'border-box',
            }}
          />
        </div>
      </div>
      <div style={{ marginTop: 6, fontSize: 10 }}>
        Уровень: <b style={{ color: 'var(--accent)' }}>{level}</b> | До следующего:{' '}
        <b style={{ color: '#8b5cf6' }}>{next} кг</b>
      </div>
    </div>
  );
};
