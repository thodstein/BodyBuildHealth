import React, { useEffect, useState } from 'react';
import { ModernHero, modernCardBg } from './nutrition-modern-kit';
import { syncAchievements, type AchievementProgress } from './planner-achievements';

// Все 12 достижений теперь рассчитываются из реальных записей дневника, воды, квестов и анализов.
const NO_DATA_ACHIEVEMENTS = new Set<string>();

const ACHIEVEMENTS = [
  { id: 'iron_will', name: 'Железная воля', icon: '💪', desc: 'Заполнять дневник питания 7 дней подряд', target: 7, unit: 'дней' },
  { id: 'biochemist', name: 'Биохимик', icon: '🧬', desc: 'Внести анализы крови 3 раза в месяц', target: 3, unit: 'раз/мес' },
  { id: 'mtor_master', name: 'mTOR-мастер', icon: '🧬', desc: 'Активировать mTOR (≥25 г белка в ≥3 приёмах) 5 дней', target: 5, unit: 'дней' },
  { id: 'peak_form', name: 'Пик формы', icon: '⚡', desc: '7 дней в цели по Ккал (±15%) и белку (≥85%)', target: 7, unit: 'дней' },
  { id: 'gourmet', name: 'Гурман', icon: '🍽️', desc: 'Использовать более 50 различных продуктов', target: 50, unit: 'продуктов' },
  { id: 'detox_master', name: 'Мастер Детокса', icon: '🌿', desc: 'Клетчатка ≥ 25 г в дневнике 14 дней', target: 14, unit: 'дней' },
  { id: 'omega_balance', name: 'Омега-Баланс', icon: '🐟', desc: 'Омега-3 ≥ 1.2 г и баланс Омега-6/3 ≤ 4.5:1 30 дней', target: 30, unit: 'дней' },
  { id: 'clean_kidneys', name: 'Чистые Почки', icon: '🫘', desc: 'Гидратация ≥ 2 л и умеренный белок 30 дней', target: 30, unit: 'дней' },
  { id: 'anti_ammonia', name: 'Анти-Аммиак', icon: '💨', desc: '7 дней без перегрузки белком без клетчатки', target: 7, unit: 'дней' },
  { id: 'insulin_control', name: 'Инсулиновый Контроль', icon: '💉', desc: 'Гликемическая нагрузка ≤ 120 без скачков 30 дней', target: 30, unit: 'дней' },
  { id: 'vitamin_balance', name: 'Витаминный Баланс', icon: '💊', desc: '30 дней без критических дефицитов микронутриентов', target: 30, unit: 'дней' },
  { id: 'omega_check', name: 'Квест-мастер', icon: '🎯', desc: 'Выполнить 30 ежедневных квестов', target: 30, unit: 'квестов' },
];

export const Achievements: React.FC = () => {
  const [state, setState] = useState<Record<string, AchievementProgress>>(() => {
    try { return JSON.parse(localStorage.getItem('he_achievements') || '{}'); } catch { return {}; }
  });
  const [showAll, setShowAll] = useState(false);
  const display = showAll ? ACHIEVEMENTS : ACHIEVEMENTS.filter(a => state[a.id]?.progress > 0 || state[a.id]?.unlocked);

  // FIX button-audit: he_achievements никто не писал, поэтому прогресс был вечно
  // нулевым. Теперь при открытии вкладки считаем его из дневника и квестов;
  // событие дневника и storage-события обновляют панель.
  useEffect(() => {
    const refresh = () => setState(syncAchievements());
    refresh();
    window.addEventListener('he-diary-updated', refresh);
    window.addEventListener('he-water-updated', refresh);
    window.addEventListener('he-targets-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('he-diary-updated', refresh);
      window.removeEventListener('he-water-updated', refresh);
      window.removeEventListener('he-targets-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const resetProgress = () => {
    // FIX button-audit: сброс писал пустой объект, но прогресс снова считается
    // из реальных данных — иначе панель навсегда оставалась бы нулевой.
    try { localStorage.setItem('he_achievements', '{}'); } catch { /* quota */ }
    setState(syncAchievements());
  };

  const unlockedCount = Object.values(state).filter(s => s.unlocked).length;

  return (
    <div className="nut-achieve" style={{ paddingBottom: 12 }}>
      <ModernHero icon="🏆" title="Достижения" subtitle="Награды за регулярность, цели и рекорды." />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#8b5cf6' }}>🏆 Достижения</div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.85)', fontWeight: 600 }}>{unlockedCount}/{ACHIEVEMENTS.length}</div>
      </div>

      <div style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(24,24,27,0.6)', border: '1px solid rgba(255,255,255,0.04)', marginBottom: 8 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
          <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
            <div style={{ width: `${(unlockedCount / ACHIEVEMENTS.length) * 100}%`, height: '100%', borderRadius: 4, background: 'linear-gradient(90deg,#8b5cf6,#c084fc)', transition: 'width 0.3s' }} />
          </div>
          <span style={{ fontSize: 11, color: '#c084fc', fontWeight: 700 }}>{Math.round(unlockedCount / ACHIEVEMENTS.length * 100)}%</span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            onClick={resetProgress}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              background: 'rgba(0,230,138,0.08)',
              border: '1px solid rgba(0,230,138,0.18)',
              color: '#00e68a',
            }}
          >
            🔄 Сбросить прогресс
          </button>
          <button
            onClick={() => setShowAll(!showAll)}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              background: 'rgba(139,92,246,0.1)',
              border: '1px solid rgba(139,92,246,0.22)',
              color: '#c084fc',
            }}
          >
            {showAll ? '✅ Все' : '🔍 В процессе'}
          </button>
        </div>
      </div>

      {display.length === 0 && (
        <div style={{ ...modernCardBg, padding: '14px', textAlign: 'center', marginBottom: 8 }}>
          <div style={{ fontSize: 22 }}>🏆</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginTop: 4 }}>Пока нет прогресса</div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', marginTop: 3, lineHeight: 1.4 }}>
            Достижения считаются из дневника и квестов.
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {display.map(a => {
          const s = state[a.id] || { progress: 0, unlocked: false };
          const pct = NO_DATA_ACHIEVEMENTS.has(a.id) && !s.unlocked ? 0 : Math.min(100, Math.round(s.progress / a.target * 100));
          return (
            <div key={a.id} style={{
              padding: '10px', borderRadius: 10,
              background: s.unlocked ? 'rgba(139,92,246,0.08)' : 'rgba(24,24,27,0.6)',
              border: s.unlocked ? '1px solid rgba(139,92,246,0.22)' : '1px solid rgba(255,255,255,0.05)',
              opacity: s.progress === 0 && !s.unlocked ? 0.6 : 1,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 16 }}>{a.icon}</span>
                {s.unlocked && <span style={{ fontSize: 11, color: '#c084fc' }}>✅</span>}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, color: s.unlocked ? '#c084fc' : '#fff', marginBottom: 3 }}>{a.name}</div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', lineHeight: 1.35, marginBottom: 6 }}>{a.desc}</div>
              <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.06)' }}>
                <div style={{ width: `${pct}%`, height: '100%', borderRadius: 2, background: s.unlocked ? '#c084fc' : pct > 0 ? '#8b5cf6' : 'rgba(255,255,255,0.1)' }} />
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>{s.unlocked ? '✅ Выполнено!' : `${NO_DATA_ACHIEVEMENTS.has(a.id) ? 'нет данных' : `${s.progress}/${a.target} ${a.unit}`}`}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
