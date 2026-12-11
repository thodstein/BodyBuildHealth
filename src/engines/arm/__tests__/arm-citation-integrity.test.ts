/**
 * arm-citation-integrity.test.ts — целостность цитат арм-движков.
 *
 * Правило репозитория: факт/число в коде подписано проверенным источником.
 * Marotta 2026 существует (Applied Sciences 16(2):713, DOI 10.3390/app16020713),
 * но НЕ индексирован в PubMed/Europe PMC — в коде ссылка идёт по DOI.
 * Ключевые утверждения ссылаются на PMID/DOI, а невыверенные сырые Нм и
 * IJSPT-норма убраны из ER:IR-движка.
 */
import { describe, it, expect } from 'vitest';
import { SourceFileReader } from './helpers/source-reader';

describe('ARM — целостность цитат', () => {
  it('Marotta 2026 подписан DOI (не PubMed): 10.3390/app16020713', () => {
    const src = new SourceFileReader('src/engines/arm/arm-pro5-safety.engine.ts');
    expect(src.text).toContain('10.3390/app16020713');
  });

  it('ER:IR-движок: Gonzaga/Pascoa 2026 (PMID 41696553), без сырых Нм и IJSPT-нормы', () => {
    const src = new SourceFileReader('src/engines/arm/arm-shoulder-erir.engine.ts');
    expect(src.text).toContain('PMID 41696553');
    expect(src.text).not.toContain('58.9');
    expect(src.text).not.toContain('102.7');
    expect(src.text).not.toContain('IJSPT');
  });

  it('PRO-5 safety ссылается на Melkonyan 2026 (PMID 42741895)', () => {
    const src = new SourceFileReader('src/engines/arm/arm-pro5-safety.engine.ts');
    expect(src.text).toContain('PMID 42741895');
  });

  it('билдер: делод подписан Pancar 2026 (PMID 41730991)', () => {
    const src = new SourceFileReader('src/engines/arm/arm-builder.engine.ts');
    expect(src.text).toMatch(/PMID 41730991|Pancar/);
  });

  it('финализатор hook-капа ссылается на Melkonyan', () => {
    const src = new SourceFileReader('src/engines/arm/arm-finalize.engine.ts');
    expect(src.text).toContain('Melkonyan');
  });

  it('остальные PMID исследования закреплены в своих движках', () => {
    const map: Array<[string, string]> = [
      ['src/engines/arm/arm-annual.ts', 'PMID 42611173'], // Winwood 2026
      ['src/engines/arm/arm-shoulder-erir.engine.ts', 'PMID 43091336'], // Ismaily 2026
      ['src/engines/arm/arm-humerus-axis.engine.ts', 'PMID 22534710'], // Kruczyński 2012
      ['src/engines/arm/arm-calibration.engine.ts', 'PMID 33541232'], // García-Ramos 2021
      ['src/engines/arm/arm-calibration.engine.ts', 'PMID 43034269'], // Holmes 2026
      ['src/engines/arm/arm-pro5-safety.engine.ts', 'PMID 43108098'], // Manieu Seguel 2026
    ];
    for (const [file, pmid] of map) expect(new SourceFileReader(file).text, file).toContain(pmid);
  });
});
