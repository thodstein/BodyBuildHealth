/**
 * SupportSubstancePassport.tsx — P7: паспорт вещества.
 * Один экран: био + доза/UL + вес/пол/возраст + тайминг + синергия/конфликты + аналоги-хинт + лабы + грейд.
 * Собирается из существующих движков, новых чисел нет.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { SUPPORT_CATALOG_DATA } from '../../../data/support-database';
import {
  buildBioavailabilityCatalog,
  THERAPEUTIC_WINDOWS,
  LAB_MARKERS,
  detectFormBioKey,
} from './SupportBioavailabilityData';
import { DOSE_RANGES } from './SupportEffectiveDose';
import { buildSubstancePassport } from '../../../engines/support-hub-passport.engine';
import { LAB_TOP20, resolveLabMonitor } from '../../../engines/support-hub-labs.engine';
import { LAB_MONITOR_DB } from './UnifiedSynergyCalculator';
import { isAASHonest } from '../../../engines/support-hub-aas.engine';
import { aasTimingFor, fmtHalfLife } from '../../../engines/support-hub-aas-timing.engine';
import { PHARMA_DB, getPharmaDetail } from '../../../core/pharma-database';
import { getProfile } from '../../../core/profile-manager';
import { readProfilePerson } from '../../../engines/support-hub/profile-bridge';
import { S } from './SupportShared';

export const SupportSubstancePassport: React.FC = () => {
  const [search, setSearch] = useState('');
  // P7: помним последнее вещество (как he_bio_selected в био-каталоге)
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('he_bio_passport') || null;
    } catch {
      return null;
    }
  });
  const selectId = (id: string | null, name?: string) => {
    setSelectedId(id);
    if (name !== undefined) setSearch(name);
    try {
      if (id) localStorage.setItem('he_bio_passport', id);
      else localStorage.removeItem('he_bio_passport');
    } catch {
      /* quota/private */
    }
  };
  const catalog = useMemo(() => buildBioavailabilityCatalog(), []);
  // P2-11: сохранённый id мог исчезнуть из каталога — не показываем пустой экран
  // и не держим мёртвый ключ.
  useEffect(() => {
    if (!selectedId) return;
    if (catalog.some((e) => e.id === selectedId)) return;
    setSelectedId(null);
    try {
      localStorage.removeItem('he_bio_passport');
    } catch {
      /* quota/private */
    }
  }, [catalog, selectedId]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return catalog.filter((e) => e.nameRu.toLowerCase().includes(q) || e.id.toLowerCase().includes(q)).slice(0, 12);
  }, [search, catalog]);

  const passport = useMemo(() => {
    if (!selectedId) return null;
    const entry = catalog.find((e) => e.id === selectedId);
    if (!entry) return null;
    const raw: any = (SUPPORT_CATALOG_DATA as any)[selectedId] || {};
    // P0-7: `getProfile()` не имеет корневого `personal` — поля в `settings.personal`.
    const read = readProfilePerson(getProfile());
    const person: any = {
      weightKg: read.values.weightKg,
      sex: read.values.sex,
      age: read.values.age,
    };
    const labKey = entry.windowKey;
    const windowLabs =
      labKey && (LAB_MARKERS as any)[labKey]
        ? (LAB_MARKERS as any)[labKey].map((l: any) => ({ marker: l.marker, target: l.target }))
        : [];
    // P8-добавка + раунд-10: TOP20 + полная synergy-БД (tudca/цинк/железо/омега — которых нет в LAB_MARKERS), дедуп по маркеру
    const seenLab = new Set(windowLabs.map((l: any) => l.marker));
    // P1-12: AAS-маркеры (HCT/Hb/HDL/E2/PRL) лежат в LAB_MONITOR_DB под ключом `''`
    // и раньше читались только «Синергией»; паспорт ААС был без лабораторного блока.
    const aasBlock = isAASHonest(entry.category, entry.nameRu, entry.nameEn).isAAS
      ? (LAB_MONITOR_DB as any)[''] || []
      : [];
    const dbLabs = [...resolveLabMonitor({ ...LAB_MONITOR_DB, ...LAB_TOP20 }, entry.id), ...aasBlock]
      .filter((l) => !seenLab.has(l.markerRu))
      .map((l) => ({
        marker: `${l.markerRu}${l.markerEn === '—' ? '' : ` (${l.markerEn})`}`,
        target: l.target || l.when,
      }));
    const labs = [...windowLabs, ...dbLabs];
    // P1: formKey — через канон detectFormBioKey (id форм каталога вроде magtein_2000
    // не совпадают с ключами био-таблицы; без маппинга всё падало в claim)
    const best = entry.bestForm || entry.forms[0];
    const formKey = best ? detectFormBioKey(best.name || '', best.nameRu || '', (best as any).notes) : 'standard';
    // Имена синергий/конфликтов — через каталог, а не сырые id
    const resolveName = (rid: string): string => {
      const hit: any = (SUPPORT_CATALOG_DATA as any)[rid];
      return (hit && (hit.nameRu || hit.name)) || rid;
    };
    return buildSubstancePassport({
      id: entry.id,
      nameRu: entry.nameRu,
      maxBio: entry.maxBio,
      formKey,
      therapeutic: THERAPEUTIC_WINDOWS as any,
      ranges: DOSE_RANGES as any,
      category: entry.category,
      synergies: (raw.synergies || []).map((x: any) => ({ with: x.with, effect: x.effect })),
      conflicts: (raw.conflicts || []).map((x: any) => ({ with: x.with, effect: x.effect })),
      labMarkers: labs,
      person,
      resolveName,
    });
  }, [selectedId, catalog]);

  // AAS-подпись: для AAS-веществ — краткий тайминг из данных фарм-БД + отсылка в AAS-зону
  const aasInfo = useMemo(() => {
    if (!selectedId) return null;
    const entry = catalog.find((e) => e.id === selectedId);
    if (!entry || !isAASHonest(entry.category, entry.nameRu, entry.nameEn).isAAS) return null;
    const raw: any = (PHARMA_DB as any)[selectedId];
    const det: any = raw ? getPharmaDetail(selectedId) || {} : {};
    const catRaw: any = (SUPPORT_CATALOG_DATA as any)[selectedId];
    return aasTimingFor({
      id: selectedId,
      name: raw?.name || entry.nameRu,
      cls: raw?.class || entry.category?.[1] || '',
      tHalfHours: raw?.pk?.halfLifeHours ?? det?.pk?.halfLifeHours ?? null,
      dbFrequency: det?.dosageRange?.frequency || raw?.dosageRange?.frequency || catRaw?.dosage?.timing || null,
      instructions: raw?.specialInstructions,
    });
  }, [selectedId, catalog]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', lineHeight: 1.5 }}>
        Паспорт вещества: всё из хаба в одном месте. Новых чисел нет — сборка из био/дозы/тайминга/синергии/лабов.
      </div>
      <div style={{ ...S.card }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: '#a78bfa', marginBottom: 6 }}>📄 Паспорт вещества</div>
        <input
          value={search}
          onChange={(e) => {
            selectId(null);
            setSearch(e.target.value);
          }}
          placeholder="Введите название (магний, креатин, NAC...)"
          style={{
            width: '100%',
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.1)',
            background: 'rgba(24,24,27,0.6)',
            color: '#fff',
            fontSize: 13,
            outline: 'none',
          }}
        />
        {filtered.length > 0 && !selectedId && (
          <div
            style={{ marginTop: 6, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, overflow: 'hidden' }}
          >
            {filtered.map((e) => (
              <div
                key={e.id}
                onClick={() => selectId(e.id, e.nameRu)}
                style={{
                  padding: '8px 12px',
                  cursor: 'pointer',
                  fontSize: 12,
                  borderBottom: '1px solid rgba(255,255,255,0.04)',
                }}
              >
                {e.nameRu} <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)' }}>({e.id})</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {passport && (
        <div style={{ ...S.card, border: '1px solid rgba(167,139,250,0.25)', background: 'rgba(167,139,250,0.05)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>{passport.nameRu}</div>
            <span
              style={{
                fontSize: 9,
                fontWeight: 800,
                padding: '2px 7px',
                borderRadius: 5,
                background: 'rgba(167,139,250,0.15)',
                color: '#a78bfa',
              }}
            >
              {passport.gradeLabel}
            </span>
          </div>
          {passport.bio && (
            <div style={{ fontSize: 9, color: 'var(--text-dim)', marginBottom: 3 }}>
              Био: {passport.bio.label} ({passport.bio.evidence}){passport.bio.marketing ? ' · ⚠ маркетинг' : ''}
            </div>
          )}
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginBottom: 3 }}>
            Доза:{' '}
            {passport.dose.hasData
              ? `${passport.dose.min}–${passport.dose.max} ${passport.dose.unit} (опт. ${passport.dose.opt})${passport.dose.limitText ? ` · ${passport.dose.limitText}` : ''} · ${passport.dose.note}`
              : passport.dose.note}
          </div>
          {passport.personHints.slice(0, 3).map((h, i) => (
            <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>
              • {h}
            </div>
          ))}
          {passport.outcomes.length > 0 && (
            <div style={{ marginTop: 3 }}>
              <div style={{ fontSize: 9, fontWeight: 800, color: '#a78bfa', marginBottom: 2 }}>
                🎯 Размеченные исходы
              </div>
              {passport.outcomes.map((o, i) => (
                <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>
                  • {o.outcome} — <b style={{ color: '#fff' }}>{o.grade}</b>
                  {o.note ? ` · ${o.note}` : ''}
                </div>
              ))}
            </div>
          )}
          {passport.timing.slice(0, 3).map((t, i) => (
            <div key={i} style={{ fontSize: 9, color: '#00e68a', lineHeight: 1.4 }}>
              ⏰ {t}
            </div>
          ))}
          {passport.conflictTop.slice(0, 3).map((t, i) => (
            <div key={i} style={{ fontSize: 9, color: '#f59e0b', lineHeight: 1.4 }}>
              ⚠ {t}
            </div>
          ))}
          {passport.labs.slice(0, 3).map((t, i) => (
            <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>
              🩸 {t}
            </div>
          ))}
          {aasInfo && (
            <div
              style={{
                marginTop: 4,
                padding: '6px 8px',
                borderRadius: 6,
                background: 'rgba(239,68,68,0.06)',
                border: '1px solid rgba(239,68,68,0.18)',
              }}
            >
              <div style={{ fontSize: 9, fontWeight: 800, color: '#f87171', marginBottom: 2 }}>
                💉 AAS-тайминг: {aasInfo.suggested}
              </div>
              <div style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>
                {aasInfo.route === 'inject' ? 'Инъекции' : aasInfo.route === 'oral' ? 'Орально' : 'Путь?'} · T½{' '}
                {aasInfo.halfLifeHours !== null ? fmtHalfLife(aasInfo.halfLifeHours) : '— нет в БД'}
                {aasInfo.dbFrequency ? ` · в справочнике: ${aasInfo.dbFrequency}` : ''}
              </div>
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>
                Детали — тайминг → 💉 AAS-зона. Не назначение.
              </div>
            </div>
          )}
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>{passport.analogHint}</div>
        </div>
      )}
    </div>
  );
};

export default SupportSubstancePassport;
