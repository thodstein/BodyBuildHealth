/**
 * BbWorkModePanel.tsx — D-04 (2026-12-21): ось режимов «Быстрый / Обычный / Про»
 * поверх одного движка и одних чисел. Переключение режима НЕ меняет план и его параметры:
 * меняется только объём UI и число шагов; safety-гейты, провенанс и валидация одинаковы.
 */
import React from 'react';
import { AthIcon } from '../../kit/athletic-ui';
import type { NativeIconName } from '../../native/NativeIcons';

export type BBWorkMode = 'quick' | 'normal' | 'pro';

const MODES: Array<{ id: BBWorkMode; label: string; hint: string; icon: NativeIconName }> = [
  { id: 'quick', label: 'Быстрый', hint: '1 экран · 2 клика', icon: 'zap' },
  { id: 'normal', label: 'Обычный', hint: 'пошаговый мастер', icon: 'sliders' },
  { id: 'pro', label: 'Про', hint: 'полные настройки', icon: 'cpu' },
];

const GOALS: Array<[string, string]> = [
  ['mass', 'Масса'],
  ['cut', 'Сушка'],
  ['recomp', 'Рекомпозиция'],
  ['maintenance', 'Поддержание'],
  ['strength_mass', 'Сила+масса'],
];
const LEVELS: Array<[string, string]> = [
  ['beginner', 'Новичок'],
  ['intermediate', 'Средний'],
  ['advanced', 'Продвинутый'],
  ['enhanced', 'На курсе'],
];

const chipStyle = (active: boolean): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 10,
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: active ? 800 : 600,
  background: active ? 'var(--accent-soft, rgba(0,230,138,0.16))' : 'var(--surface-subtle, rgba(255,255,255,0.04))',
  border: active ? '1px solid var(--accent, #00e68a)' : '1px solid var(--border, rgba(255,255,255,0.12))',
  color: active ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
});

export const BbWorkModeBar: React.FC<{
  workMode: BBWorkMode;
  onChange: (m: BBWorkMode) => void;
}> = ({ workMode, onChange }) => (
  <div
    data-bb="workmode-bar"
    role="group"
    aria-label="Режим работы"
    className="ath-segmented"
    style={{ marginBottom: 10 }}
  >
    {MODES.map((m) => {
      const active = workMode === m.id;
      return (
        <button
          key={m.id}
          type="button"
          data-bb={`workmode-${m.id}`}
          aria-pressed={active}
          onClick={() => onChange(m.id)}
          title={m.hint}
          className={`ath-segmented__item${active ? ' ath-segmented__item--active' : ''}`}
          style={{
            flex: '1 1 100px',
            flexDirection: 'column',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '8px 10px',
            gap: 2,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12.5,
              fontWeight: active ? 800 : 700,
              color: active ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
            }}
          >
            <AthIcon name={m.icon} size={14} />
            <span>{m.label}</span>
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 500,
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              lineHeight: 1.25,
            }}
          >
            {m.hint}
          </span>
        </button>
      );
    })}
  </div>
);

interface QuickProps {
  planMode: string;
  setPlanMode: (m: any) => void;
  bbGoal: string;
  setBbGoal: (g: string) => void;
  bbDays: number;
  setBbDays: (n: number) => void;
  bbLevel: string;
  setBbLevel: (l: string) => void;
  bbWeeks: number;
  setBbWeeks: (n: number) => void;
  programName?: string | null;
  isBuilding: boolean;
  onBuild: () => void | Promise<void>;
  /** D-03: разовая тренировка (один экран → собрать и начать). */
  onStandalone?: (focus: string) => void | Promise<void>;
}

/** Быстрый режим: один экран, дефолты из профиля, «что изменится» и те же числа движка. */
export const BbQuickModePanel: React.FC<QuickProps> = ({
  planMode,
  setPlanMode,
  bbGoal,
  setBbGoal,
  bbDays,
  setBbDays,
  bbLevel,
  setBbLevel,
  bbWeeks,
  setBbWeeks,
  programName,
  isBuilding,
  onBuild,
  onStandalone,
}) => {
  const goalLabel = GOALS.find(([id]) => id === bbGoal)?.[1] || bbGoal;
  const levelLabel = LEVELS.find(([id]) => id === bbLevel)?.[1] || bbLevel;
  const [standaloneFocus, setStandaloneFocus] = React.useState('full');
  return (
    <div
      data-bb="quick-mode-panel"
      style={{
        padding: 14,
        borderRadius: 14,
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
        color: 'var(--text, #fff)',
      }}
    >
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>⚡ Быстрый режим</div>
      <div style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--text-dim, rgba(255,255,255,0.8))', marginBottom: 10 }}>
        Тот же движок, те же числа и safety-гейты, что в «Обычном» и «Про»: переключение режима не меняет план. Меняется
        только объём экрана. Дефолты подставлены из профиля — их можно поправить ниже.
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Источник</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        <button
          type="button"
          style={chipStyle(planMode === 'generic_split')}
          onClick={() => setPlanMode('generic_split')}
        >
          🧩 Авто-генерация
        </button>
        <button type="button" style={chipStyle(planMode === 'programs')} onClick={() => setPlanMode('programs')}>
          📚 Программа из библиотеки
        </button>
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Цель</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {GOALS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={bbGoal === id}
            style={chipStyle(bbGoal === id)}
            onClick={() => setBbGoal(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Дней в неделю</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {[2, 3, 4, 5, 6].map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={bbDays === d}
            style={chipStyle(bbDays === d)}
            onClick={() => setBbDays(d)}
          >
            {d}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Уровень</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {LEVELS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={bbLevel === id}
            style={chipStyle(bbLevel === id)}
            onClick={() => setBbLevel(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Недель в мезоцикле</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {[4, 6, 8, 12].map((w) => (
          <button
            key={w}
            type="button"
            aria-pressed={bbWeeks === w}
            style={chipStyle(bbWeeks === w)}
            onClick={() => setBbWeeks(w)}
          >
            {w}
          </button>
        ))}
      </div>

      <div
        data-bb="quick-changes-preview"
        role="status"
        style={{
          padding: '9px 11px',
          borderRadius: 10,
          background: 'var(--surface, rgba(0,0,0,0.2))',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          fontSize: 11,
          lineHeight: 1.5,
          marginBottom: 10,
        }}
      >
        <div style={{ fontWeight: 800, marginBottom: 3 }}>Что будет собрано</div>
        <div>
          Источник:{' '}
          {planMode === 'programs'
            ? programName
              ? `программа «${programName}» (faithful/adapt)`
              : 'первая подходящая программа из библиотеки (подбор по дням/уровню)'
            : 'авто-генерация сплита'}
          .
        </div>
        <div>
          Цель: {goalLabel} · дней/нед: {bbDays} · уровень: {levelLabel} · недель: {bbWeeks}.
        </div>
        <div>
          Safety-гейты (травмы, оборудование, женская безопасность, &lt;18, PED-контекст), валидатор, реестр
          доказательности и провенанс работают одинаково во всех режимах.
        </div>
      </div>

      <button
        type="button"
        data-bb="quick-mode-build"
        onClick={() => void onBuild()}
        disabled={isBuilding}
        style={{
          width: '100%',
          minHeight: 48,
          padding: '12px 14px',
          borderRadius: 12,
          border: 'none',
          background: 'var(--accent, #00e68a)',
          color: 'var(--accent-contrast, #06281c)',
          fontSize: 13,
          fontWeight: 800,
          cursor: isBuilding ? 'wait' : 'pointer',
        }}
      >
        {isBuilding ? '⏳ Сборка…' : '⚡ Собрать план в 1 клик'}
      </button>
      <div style={{ fontSize: 10.5, marginTop: 6, color: 'var(--text-dim, rgba(255,255,255,0.7))' }}>
        Нужны расширенные настройки (объём, методики, PED, здоровье)? Переключитесь на «Обычный» или «Про» — параметры
        сохранятся.
      </div>

      {onStandalone && (
        <div
          data-bb="standalone-section"
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 4 }}>⚡ Разовая тренировка</div>
          <div
            style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-dim, rgba(255,255,255,0.8))', marginBottom: 8 }}
          >
            Пропустили день, командировка или хотите доп. сессию? Соберём одну тренировку тем же движком (safety-гейты,
            оборудование, workMax, минуты) и сразу отправим в плеер — текущий мезоцикл не меняется.
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {[
              ['full', 'Всё тело'],
              ['upper', 'Верх'],
              ['lower', 'Низ'],
              ['push', 'Push'],
              ['pull', 'Pull'],
              ['legs', 'Ноги'],
              ['chest', 'Грудь'],
              ['back', 'Спина'],
              ['shoulders', 'Плечи'],
              ['arms', 'Руки'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-bb={`standalone-focus-${id}`}
                aria-pressed={standaloneFocus === id}
                style={chipStyle(standaloneFocus === id)}
                onClick={() => setStandaloneFocus(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-bb="standalone-build"
            onClick={() => void onStandalone(standaloneFocus)}
            style={{
              width: '100%',
              minHeight: 44,
              padding: '10px 14px',
              borderRadius: 12,
              border: '1px solid var(--accent, #00e68a)',
              background: 'var(--accent-soft, rgba(0,230,138,0.12))',
              color: 'var(--accent, #00e68a)',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ⚡ Собрать разовую и начать
          </button>
        </div>
      )}
    </div>
  );
};

export default BbWorkModeBar;
