import React from 'react';
import { MealCard } from './MealCard';
import { isDesktopApp, isNativeApp } from '../../../../core/app-platform';
import { NativeEmptyArt } from '../../../../ui/native/NativeEmpty';

interface DayMealsListProps {
  dayMeals: Record<string, any[]>;
  onEditItem: (meal: string, idx: number, item: any) => void;
  onDeleteItem: (meal: string, idx: number) => void;
  onCopyMeal: (meal: string) => void;
  onSavePreset: (meal: string, items: any[]) => void;
  onImportFromPlan: () => void;
  onClearDay: () => void;
  onFillMicros: () => void;
  selectedDate: string;
  copySource: string | null;
  onPasteMeal: (date: string) => void;
  onCancelCopy: () => void;
  /** Быстрый ввод: перенести приёмы предыдущего дня в выбранный. */
  onRepeatYesterday?: () => void;
  /** Открыть полноэкранное добавление еды прямо из пустого дня. */
  onAddFood?: () => void;
  /** Голосовой ввод еды из пустого дня (тап → лист с уже слушающим микрофоном). */
  onVoiceAdd?: () => void;
  /** Быстрый переход в добавление еды с выбранным приёмом пищи. */
  onAddToMeal?: (meal: string) => void;
  /** Заметки к приёмам выбранного дня (DiaryDay.mealNotes). */
  mealNotes?: Record<string, string>;
  onSaveMealNote?: (meal: string, note: string) => void;
  userWeightKg?: number;
  userAge?: number;
}

export const DayMealsList: React.FC<DayMealsListProps> = ({
  dayMeals,
  onEditItem,
  onDeleteItem,
  onCopyMeal,
  onSavePreset,
  onImportFromPlan,
  onClearDay,
  onFillMicros,
  selectedDate,
  copySource,
  onPasteMeal,
  onCancelCopy,
  onRepeatYesterday,
  onAddFood,
  onVoiceAdd,
  onAddToMeal,
  mealNotes,
  onSaveMealNote,
  userWeightKg,
  userAge,
}) => {
  const mealNames = Object.keys(dayMeals);
  const hasData = mealNames.length > 0;

  if (!hasData) {
    return (
      <div
        className="day-empty nut-daymeals-empty nd-dayempty"
        style={{
          textAlign: 'center',
          padding: '32px 20px 28px',
          borderRadius: 16,
          background: 'linear-gradient(135deg, rgba(0,230,138,0.06), rgba(24,24,27,0.9))',
          border: '1px solid rgba(0,230,138,0.12)',
          boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
        }}
      >
        {isNativeApp() ? (
          <NativeEmptyArt kind="plate" />
        ) : (
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: 'rgba(0,230,138,0.1)',
              border: '1px solid rgba(0,230,138,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 12px',
              fontSize: 28,
            }}
          >
            🍽
          </div>
        )}
        <div style={{ fontSize: 13, color: '#fff', marginBottom: 6, fontWeight: 700 }}>Пока пусто — начните день</div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginBottom: 14, lineHeight: 1.5 }}>
          Добавьте завтрак, обед или перекус — голосом, поиском, штрихкодом, фото или из плана
        </div>
        {onAddFood && (
          <button
            className="day-empty-cta nd-empty-addfood"
            onClick={onAddFood}
            aria-label="Добавить еду"
            style={{
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: '#000',
              border: 'none',
              boxShadow: '0 6px 18px rgba(0,230,138,0.25)',
              padding: '12px 22px',
              borderRadius: 15,
              fontSize: 13,
              fontWeight: 800,
              cursor: 'pointer',
              minHeight: 48,
              marginBottom: 8,
            }}
          >
            ＋ Добавить еду
          </button>
        )}
        {onRepeatYesterday && (
          <button
            className="day-empty-cta nd-repeat-yesterday"
            onClick={onRepeatYesterday}
            aria-label="Повторить вчерашний день"
            style={{
              background: 'rgba(139,92,246,0.14)',
              color: '#c4b5fd',
              border: '1px solid rgba(139,92,246,0.35)',
              boxShadow: 'none',
              padding: '12px 22px',
              borderRadius: 15,
              fontSize: 13,
              fontWeight: 800,
              cursor: 'pointer',
              minHeight: 48,
              marginBottom: 8,
            }}
          >
            ↩ Как вчера
          </button>
        )}
        {onVoiceAdd && (
          <button
            className="day-empty-cta nd-empty-voice"
            onClick={onVoiceAdd}
            aria-label="Сказать голосом"
            style={{
              background: 'rgba(96,165,250,0.14)',
              color: '#93c5fd',
              border: '1px solid rgba(96,165,250,0.35)',
              boxShadow: 'none',
              padding: '12px 22px',
              borderRadius: 15,
              fontSize: 13,
              fontWeight: 800,
              cursor: 'pointer',
              minHeight: 48,
              marginBottom: 8,
            }}
          >
            🎤 Сказать голосом
          </button>
        )}
        {/* APK и Windows desktop: импорт дня из плана питания (web/TG — классика). */}
        {(isNativeApp() || isDesktopApp()) && (
          <button className="day-empty-cta" onClick={onImportFromPlan} aria-label="Импорт из плана">
            📥 Импорт из плана
          </button>
        )}
        <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 9,
              padding: '4px 8px',
              borderRadius: 8,
              background: 'rgba(96,165,250,0.1)',
              border: '1px solid rgba(96,165,250,0.24)',
              color: '#93c5fd',
              fontWeight: 700,
            }}
          >
            🎤 Голос
          </span>
          <span
            style={{
              fontSize: 9,
              padding: '4px 8px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.06)',
              color: 'rgba(255,255,255,0.6)',
            }}
          >
            🔍 Поиск
          </span>
          <span
            style={{
              fontSize: 9,
              padding: '4px 8px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.06)',
              color: 'rgba(255,255,255,0.6)',
            }}
          >
            📱 Штрихкод
          </span>
          <span
            style={{
              fontSize: 9,
              padding: '4px 8px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.06)',
              color: 'rgba(255,255,255,0.6)',
            }}
          >
            📸 Фото
          </span>
          <span
            style={{
              fontSize: 9,
              padding: '4px 8px',
              borderRadius: 8,
              background: 'rgba(0,230,138,0.1)',
              border: '1px solid rgba(0,230,138,0.2)',
              color: '#00e68a',
              fontWeight: 600,
            }}
          >
            📥 Из плана
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="nut-daymeals nd-daymeals">
      {/* Actions bar */}
      <div className="nd-dayactions" style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'stretch' }}>
        <button
          onClick={onImportFromPlan}
          aria-label="Импорт из плана"
          className="nd-daybtn"
          style={{
            flex: 1,
            padding: '10px 12px',
            borderRadius: 12,
            border: '1px solid rgba(0,230,138,0.2)',
            background: 'rgba(0,230,138,0.06)',
            color: '#00e68a',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(0,230,138,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
            }}
          >
            📥
          </span>{' '}
          Из плана
        </button>
        <button
          onClick={onFillMicros}
          aria-label="Дорисовать микронутриенты"
          className="nd-daybtn"
          style={{
            flex: 1,
            padding: '10px 12px',
            borderRadius: 12,
            border: '1px solid rgba(34,197,94,0.2)',
            background: 'rgba(34,197,94,0.06)',
            color: '#86efac',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(34,197,94,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
            }}
          >
            ✨
          </span>{' '}
          Микро
        </button>
        <button
          onClick={onClearDay}
          aria-label="Очистить день"
          className="nd-daybtn"
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            border: '1px solid rgba(239,68,68,0.2)',
            background: 'rgba(239,68,68,0.06)',
            color: '#ef4444',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(239,68,68,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
            }}
          >
            🗑
          </span>{' '}
          Очистить
        </button>
        <span
          className="nd-daycount"
          style={{
            fontSize: 9,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.55)',
            display: 'flex',
            alignItems: 'center',
            padding: '0 10px',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 999,
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {mealNames.length} приёмов
        </span>
      </div>

      {/* Быстрый ввод: день обычно повторяется — одна кнопка вместо ручного ввода */}
      {onRepeatYesterday && (
        <button
          onClick={onRepeatYesterday}
          aria-label="Повторить вчерашний день"
          className="nd-repeat-yesterday"
          style={{
            width: '100%',
            padding: '9px 12px',
            marginBottom: 10,
            borderRadius: 12,
            border: '1px solid rgba(139,92,246,0.25)',
            background: 'rgba(139,92,246,0.08)',
            color: '#c4b5fd',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
          }}
        >
          ↩ Повторить вчерашний день
        </button>
      )}

      {/* Copy paste banner */}
      {copySource && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px 14px',
            borderRadius: 12,
            background: 'rgba(139,92,246,0.1)',
            border: '1px solid rgba(139,92,246,0.2)',
            marginBottom: 10,
          }}
        >
          <span style={{ fontSize: 11, color: '#8b5cf6', fontWeight: 600 }}>📋 Вставить «{copySource}»?</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              onClick={() => onPasteMeal(selectedDate)}
              aria-label="Вставить"
              className="nd-pastebtn"
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
                background: 'rgba(139,92,246,0.2)',
                color: '#8b5cf6',
                fontSize: 12,
                fontWeight: 600,
                minHeight: 44,
                minWidth: 44,
              }}
            >
              Сюда
            </button>
            <button
              onClick={onCancelCopy}
              aria-label="Отмена"
              className="nd-pastebtn"
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.04)',
                color: 'rgba(255,255,255,0.7)',
                fontSize: 12,
                minHeight: 44,
                minWidth: 44,
              }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Meal cards */}
      {mealNames.map((meal) => (
        <MealCard
          key={meal}
          mealName={meal}
          items={dayMeals[meal]}
          note={mealNotes?.[meal] || ''}
          onSaveNote={onSaveMealNote ? (note) => onSaveMealNote(meal, note) : undefined}
          onEditItem={onEditItem}
          onDeleteItem={onDeleteItem}
          onCopyMeal={onCopyMeal}
          onSavePreset={onSavePreset}
          onAddToMeal={onAddToMeal}
          userWeightKg={userWeightKg}
          userAge={userAge}
        />
      ))}
    </div>
  );
};
