/**
 * bb-rom-profile.ts — опция профиля амплитуды (M-09, 2026-12-21).
 *
 * Полная амплитуда — дефолт. Растянутые частичные / акцент на растяжении — осознанная
 * опция с честной пометкой смешанных данных (Pedrosa 2022; Wolf 2025; Havers 2025).
 */
export type BBRomProfile = 'full' | 'lengthened_partial' | 'stretch_emphasis';

export const BB_ROM_PROFILES: Array<{ id: BBRomProfile; labelRu: string; hintRu: string }> = [
  { id: 'full', labelRu: 'Полная амплитуда', hintRu: 'Дефолт; доказательная база самая надёжная.' },
  {
    id: 'lengthened_partial',
    labelRu: 'Растянутые частичные',
    hintRu: 'Опция/акцент: смешанные данные (Pedrosa 2022; Wolf 2025; Havers 2025), не «доказанное превосходство».',
  },
  {
    id: 'stretch_emphasis',
    labelRu: 'Акцент на растяжении',
    hintRu: 'Полная амплитуда с паузой/контролем в растянутой позиции; без обещаний сверх полной амплитуды.',
  },
];

export function normalizeBBRomProfile(v: unknown): BBRomProfile {
  return v === 'lengthened_partial' || v === 'stretch_emphasis' ? v : 'full';
}

/**
 * Применить профиль амплитуды к готовому плану (мутация workSets/комментариев, как другие
 * проходы движка). Дефолт 'full' — no-op байт-в-байт.
 */
export function applyRomProfileToPlan(plan: any, romProfile?: BBRomProfile | string | null): void {
  const profile = normalizeBBRomProfile(romProfile);
  if (!plan || profile === 'full') return;
  let applied = 0;
  for (const week of plan.weeks || []) {
    for (const session of week.sessions || []) {
      for (const ex of session.exercises || []) {
        if (!ex || ex.warmupActivator || ex.optional) continue;
        if (ex.role !== 'accessory') continue;
        const sets = Array.isArray(ex.workSets) ? ex.workSets : [];
        if (profile === 'lengthened_partial') {
          for (const ws of sets) {
            if (!ws.technique) ws.technique = 'lengthened_partial';
          }
          ex.rationale = [
            ex.rationale,
            'Амплитуда: растянутые частичные (опция; смешанные данные — Pedrosa 2022, Wolf 2025, Havers 2025)',
          ]
            .filter(Boolean)
            .join(' · ');
          applied++;
        } else if (profile === 'stretch_emphasis') {
          ex.rationale = [
            ex.rationale,
            'Амплитуда: акцент на растянутой позиции — темп/пауза внизу (полная амплитуда; без обещаний сверх неё)',
          ]
            .filter(Boolean)
            .join(' · ');
          applied++;
        }
      }
    }
  }
  if (applied > 0) {
    plan.romProfile = profile;
    plan.rationale = [
      ...(plan.rationale || []),
      profile === 'lengthened_partial'
        ? 'Амплитуда: растянутые частичные на изоляции — опция/акцент, данные смешанные (Pedrosa 2022; Wolf 2025; Havers 2025).'
        : 'Амплитуда: акцент на растянутой позиции (полная амплитуда, контроль внизу) — без обещаний превосходства.',
    ];
  }
}
