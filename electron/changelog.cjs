/** Sekcja jednej wersji z CHANGELOG.md („## [1.1.0] – data”). Bez zależności od Electrona: używa jej też workflow wydania. */
function sectionFor(text, version) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const heading = new RegExp(`^##\\s+\\[?${version.replace(/\./g, '\\.')}\\]?(\\s|$)`);
  const start = lines.findIndex((line) => heading.test(line));
  if (start < 0) return null;
  const end = lines.findIndex((line, index) => index > start && /^##\s/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim() || null;
}

/** Markdown → zwykły tekst do okna dialogowego. */
function plainText(markdown) {
  return markdown.split('\n')
    .map((line) => line.replace(/^###\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^- /, '• '))
    .join('\n');
}

module.exports = { sectionFor, plainText };
