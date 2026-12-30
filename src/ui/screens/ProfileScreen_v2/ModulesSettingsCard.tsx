/**
 * ModulesSettingsCard — X-06 «Модули вкл/выкл»: настройки видимости студий и
 * разделов зоны «Интеллект тренировки». Скрытие только отображение — данные
 * не удаляются. Замороженные студии (Диагностика, Биомеханика) не скрываются.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  getDisabledModules,
  resetDisabledModulesChecked,
  sectionModuleId,
  setModuleDisabledChecked,
  subscribeModules,
} from '../../../engines/studios/modules';
import { studioCardsModel } from '../TrainingScreen_parts/training-studios';
import { pick, useLocale } from '../../../data/interactions-labels';

const HINT_RU = 'Скрытие не удаляет данные — раздел просто не показывается в зоне «Интеллект тренировки»';
const HINT_EN = 'Hiding does not delete data — the section is just hidden in the Training Intelligence zone';

function toggleStyle(on: boolean): React.CSSProperties {
  return {
    minHeight: 44,
    minWidth: 64,
    padding: '0 12px',
    borderRadius: 10,
    border: `1px solid ${
      on ? 'var(--border-strong, rgba(255,255,255,0.16))' : 'var(--border-subtle, rgba(255,255,255,0.08))'
    }`,
    background: on ? 'var(--surface-2, #181d26)' : 'transparent',
    color: on ? 'var(--text, #f8fafc)' : 'var(--text-muted, rgba(248,250,252,0.55))',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    opacity: on ? 1 : 0.72,
    flexShrink: 0,
  };
}

export const ModulesSettingsCard: React.FC = () => {
  const locale = useLocale();
  const [disabled, setDisabled] = useState<string[]>(() => getDisabledModules());
  const [persistFailed, setPersistFailed] = useState(false);

  useEffect(() => subscribeModules(() => setDisabled(getDisabledModules())), []);

  const studios = useMemo(() => studioCardsModel().filter((s) => !s.frozen), []);
  const isOff = (id: string) => disabled.includes(id);

  const setEnabled = (id: string, enabled: boolean) => {
    const res = setModuleDisabledChecked(id, !enabled);
    setDisabled(res.list);
    setPersistFailed(!res.persisted);
  };

  const handleReset = () => {
    const res = resetDisabledModulesChecked();
    setDisabled(res.list);
    setPersistFailed(!res.persisted);
  };

  return (
    <section
      className="pf-modules-card"
      data-testid="modules-settings-card"
      aria-label={pick(locale, 'Модули зоны «Интеллект тренировки»', 'Training Intelligence modules')}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        color: 'var(--text, #f8fafc)',
      }}
    >
      <p
        style={{
          margin: 0,
          fontSize: 11.5,
          lineHeight: 1.45,
          color: 'var(--text-muted, rgba(248,250,252,0.6))',
        }}
      >
        {pick(locale, HINT_RU, HINT_EN)}
      </p>

      {persistFailed && (
        <p
          role="alert"
          data-module-persist-warning
          style={{
            margin: 0,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--warning, #f59e0b)',
            fontSize: 12,
            lineHeight: 1.45,
            color: 'var(--warning, #f59e0b)',
          }}
        >
          {pick(
            locale,
            'Не удалось сохранить настройки модулей: хранилище недоступно или переполнено — изменения не применены.',
            'Could not save module settings: storage is unavailable or full — changes were not applied.',
          )}
        </p>
      )}

      {studios.map((studio) => {
        const studioOn = !isOff(studio.id);
        const title = pick(locale, studio.title, studio.titleEn || studio.title);
        const typeLine = pick(locale, studio.typeLine, studio.typeLineEn || studio.typeLine);
        return (
          <div
            key={studio.id}
            data-module-studio-row={studio.id}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-1, #12161d)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: 750,
                    textDecoration: studioOn ? 'none' : 'line-through',
                    color: studioOn ? 'var(--text, #f8fafc)' : 'var(--text-muted, rgba(248,250,252,0.55))',
                  }}
                >
                  {title}
                </div>
                <div
                  style={{
                    fontSize: 11,
                    lineHeight: 1.4,
                    color: 'var(--text-muted, rgba(248,250,252,0.6))',
                  }}
                >
                  {typeLine}
                </div>
              </div>
              <button
                type="button"
                data-module-studio={studio.id}
                aria-pressed={studioOn}
                aria-label={pick(locale, `Студия «${title}»`, `Studio "${title}"`)}
                onClick={() => setEnabled(studio.id, !studioOn)}
                style={toggleStyle(studioOn)}
              >
                {studioOn ? pick(locale, 'Вкл', 'On') : pick(locale, 'Выкл', 'Off')}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {studio.sections.map((sec) => {
                const secKey = sectionModuleId(studio.id, String(sec.id));
                const secOn = !isOff(secKey);
                const label = pick(locale, sec.label, sec.labelEn || sec.label);
                return (
                  <div
                    key={sec.id}
                    data-module-section-row={String(sec.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      paddingTop: 6,
                      borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <span
                      style={{
                        minWidth: 0,
                        fontSize: 12.5,
                        textDecoration: secOn ? 'none' : 'line-through',
                        color: secOn
                          ? 'var(--text-secondary, rgba(248,250,252,0.82))'
                          : 'var(--text-muted, rgba(248,250,252,0.55))',
                      }}
                    >
                      {label}
                    </span>
                    <button
                      type="button"
                      data-module-section={String(sec.id)}
                      aria-pressed={secOn}
                      aria-label={pick(locale, `Раздел «${label}»`, `Section "${label}"`)}
                      onClick={() => setEnabled(secKey, !secOn)}
                      style={toggleStyle(secOn)}
                    >
                      {secOn ? pick(locale, 'Вкл', 'On') : pick(locale, 'Выкл', 'Off')}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {disabled.length > 0 && (
        <button
          type="button"
          data-module-reset
          onClick={handleReset}
          style={{
            ...toggleStyle(false),
            minHeight: 44,
            alignSelf: 'flex-start',
            fontWeight: 650,
          }}
        >
          {pick(locale, 'Вернуть все модули', 'Restore all modules')}
        </button>
      )}
    </section>
  );
};

export default ModulesSettingsCard;
