import fs from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { sectionFor, plainText } = createRequire(import.meta.url)('../../electron/changelog.cjs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');

describe('CHANGELOG.md', () => {
  it('ma sekcję dla bieżącej wersji z package.json (wymaga jej workflow wydania)', () => {
    expect(sectionFor(changelog, pkg.version)).toBeTruthy();
  });

  it('wycina tylko sekcję danej wersji', () => {
    const text = '# Zmiany\n\n## [1.2.0] – 2027-01-01\n- nowe\n\n## [1.1.0] – 2026-12-16\n- stare\n';
    expect(sectionFor(text, '1.2.0')).toBe('- nowe');
    expect(sectionFor(text, '1.1.0')).toBe('- stare');
    expect(sectionFor(text, '1.1')).toBeNull();
    expect(sectionFor(text.replace(/\n/g, '\r\n'), '1.2.0')).toBe('- nowe');
  });

  it('zamienia markdown na zwykły tekst do okna dialogowego', () => {
    expect(plainText('### Nowe\n- **Druk** z `Ctrl+P`')).toBe('Nowe\n• Druk z Ctrl+P');
  });
});
