// Wypisuje opis wydania (sekcję wersji z CHANGELOG.md) i link do instalacji. Użycie: node scripts/release-notes.mjs 1.1.0
import fs from 'node:fs';
import { createRequire } from 'node:module';

const { sectionFor } = createRequire(import.meta.url)('../electron/changelog.cjs');
const version = (process.argv[2] || JSON.parse(fs.readFileSync('package.json', 'utf8')).version).replace(/^v/, '');
const section = sectionFor(fs.readFileSync('CHANGELOG.md', 'utf8'), version);
if (!section) {
  console.error(`CHANGELOG.md nie ma sekcji „## [${version}]”.`);
  process.exit(1);
}
process.stdout.write(`${section}

### Instalacja
Pobierz **PDF-Studio-Setup-${version}.exe** poniżej i uruchom. Przy „System Windows ochronił ten komputer”: **Więcej informacji → Uruchom mimo to**.
Zainstalowana wersja aktualizuje się sama, bez odinstalowywania poprzedniej.
`);
