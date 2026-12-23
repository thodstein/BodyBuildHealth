import React, { useState } from 'react';
import type { GoalId, BudgetLevel } from './types';

export interface QuickStartOnboardingProps {
  goal: GoalId;
  setGoal: (g: GoalId) => void;
  weight: number;
  setWeight: (w: number) => void;
  mealsCount: number;
  budget: BudgetLevel;
  setBudget: (b: BudgetLevel) => void;
  excludedFoods?: string[];
  onGenerate: () => void;
  onSwitchToPro: () => void;
  onDismiss: () => void;
}

const QUICK_GOALS: Array<{ id: GoalId; label: string; hint: string }> = [
  { id: 'cutting', label: '🔥 Сушка / Жиросжигание', hint: 'Умеренный дефицит −15%, высокий белок' },
  { id: 'mass', label: '💪 Набор массы', hint: 'Контролируемый профицит для роста' },
  { id: 'maintenance', label: '⚖️ Поддержание / Рекомп', hint: 'Баланс КБЖУ и микронутриентов' },
  { id: 'health', label: '🌿 Здоровье и тонус', hint: 'Сбалансированный рацион и клетчатка' },
];

export const QuickStartOnboardingCard: React.FC<QuickStartOnboardingProps> = ({
  goal,
  setGoal,
  weight,
  setWeight,
  mealsCount,
  budget,
  setBudget,
  excludedFoods = [],
  onGenerate,
  onSwitchToPro,
  onDismiss,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  return (
    <div
      data-quickstart-onboarding="1"
      style={{
        marginBottom: 10,
        padding: '12px 14px',
        borderRadius: 16,
        background: 'linear-gradient(135deg, rgba(0,230,138,0.10), rgba(59,130,246,0.08))',
        border: '1px solid rgba(0,230,138,0.28)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#00e68a' }}>🧭 Быстрый старт за 60 секунд</div>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>
            Шаг {step} из 3 — настройте главное, детали применятся автоматически
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={() => {
              onSwitchToPro();
              onDismiss();
            }}
            style={{
              minHeight: 36,
              padding: '4px 9px',
              borderRadius: 8,
              border: '1px solid rgba(96,165,250,0.35)',
              background: 'rgba(96,165,250,0.12)',
              color: '#93c5fd',
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Все настройки (Pro)
          </button>
          <button
            type="button"
            onClick={onDismiss}
            style={{
              minHeight: 36,
              padding: '4px 9px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.05)',
              color: 'rgba(255,255,255,0.75)',
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Пропустить
          </button>
        </div>
      </div>

      {step === 1 && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            {QUICK_GOALS.map((g) => {
              const active = goal === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGoal(g.id)}
                  style={{
                    textAlign: 'left',
                    padding: '8px 10px',
                    minHeight: 44,
                    borderRadius: 10,
                    cursor: 'pointer',
                    background: active ? 'rgba(0,230,138,0.16)' : 'var(--surface-1, #12161d)',
                    border: active ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.08)',
                    color: '#fff',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, color: active ? '#00e68a' : '#fff' }}>{g.label}</div>
                  <div style={{ fontSize: 8.5, color: 'rgba(255,255,255,0.65)' }}>{g.hint}</div>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setStep(2)}
            style={{
              width: '100%',
              minHeight: 44,
              borderRadius: 10,
              border: 'none',
              background: 'rgba(0,230,138,0.2)',
              color: '#00e68a',
              fontWeight: 700,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            Далее: параметры →
          </button>
        </div>
      )}

      {step === 2 && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>
              Вес (кг)
              <input
                type="number"
                value={weight}
                min={40}
                max={200}
                onChange={(e) => setWeight(Math.max(40, Math.min(200, Number(e.target.value) || weight)))}
                style={{
                  minHeight: 40,
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'var(--surface-1, #12161d)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              />
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 10, color: 'rgba(255,255,255,0.8)' }}>
              Бюджет корзины (авто {mealsCount} приёмов)
              <div style={{ display: 'flex', gap: 4 }}>
                {(
                  [
                    { id: 'low', label: 'Эконом' },
                    { id: 'medium', label: 'Стандарт' },
                    { id: 'max', label: 'Макс' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBudget(b.id)}
                    style={{
                      flex: 1,
                      minHeight: 40,
                      borderRadius: 8,
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: 10,
                      background: budget === b.id ? 'rgba(0,230,138,0.18)' : 'var(--surface-1, #12161d)',
                      border: budget === b.id ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.1)',
                      color: budget === b.id ? '#00e68a' : '#fff',
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setStep(1)}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'var(--surface-1, #12161d)',
                color: '#fff',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              ← Назад
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 10,
                border: 'none',
                background: 'rgba(0,230,138,0.2)',
                color: '#00e68a',
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Далее: проверка →
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.85)', marginBottom: 8, lineHeight: 1.5 }}>
            Цель: <b style={{ color: '#00e68a' }}>{QUICK_GOALS.find((g) => g.id === goal)?.label || goal}</b> · Вес:{' '}
            <b>{weight} кг</b> · Приёмов: <b>{mealsCount}</b> · Исключений: <b>{excludedFoods.length}</b>.
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setStep(2)}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'var(--surface-1, #12161d)',
                color: '#fff',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              ← Назад
            </button>
            <button
              type="button"
              onClick={() => {
                onGenerate();
                onDismiss();
              }}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 10,
                border: 'none',
                background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                color: '#000',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              ✨ Сгенерировать план
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
