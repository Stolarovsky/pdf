/**
 * Ostatnio otwierane pliki (do 10), w pliku recent.json w katalogu danych aplikacji.
 * Strona dostaje tylko listę; otworzyć może wyłącznie plik z tej listy (bez dowolnych ścieżek z renderera).
 */
const { app } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const LIMIT = 10;
const storePath = () => path.join(app.getPath('userData'), 'recent.json');
let cache = null;

async function load() {
  if (cache) return cache;
  try {
    const data = JSON.parse(await fs.readFile(storePath(), 'utf8'));
    cache = Array.isArray(data) ? data.filter((entry) => typeof entry?.path === 'string') : [];
  } catch {
    cache = [];
  }
  return cache;
}

async function persist() {
  await fs.mkdir(path.dirname(storePath()), { recursive: true });
  await fs.writeFile(storePath(), JSON.stringify(cache, null, 2));
}

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

/** Dopisuje plik na początek listy (i do listy szybkiego dostępu systemu). */
async function remember(filePath) {
  const resolved = path.resolve(filePath);
  const list = await load();
  cache = [{ path: resolved, name: path.basename(resolved), openedAt: Date.now() }, ...list.filter((entry) => !same(entry.path, resolved))].slice(0, LIMIT);
  await persist().catch(() => undefined);
  try { app.addRecentDocument(resolved); } catch { /* nieobsługiwane w tym systemie */ }
}

/** Lista plików, które wciąż istnieją. */
async function list() {
  const entries = await load();
  const existing = [];
  for (const entry of entries) {
    try {
      await fs.access(entry.path);
      existing.push(entry);
    } catch { /* plik usunięty lub przeniesiony */ }
  }
  return existing;
}

async function contains(filePath) {
  return (await load()).some((entry) => same(entry.path, path.resolve(filePath)));
}

async function forget(filePath) {
  const list = await load();
  cache = list.filter((entry) => !same(entry.path, path.resolve(filePath)));
  await persist().catch(() => undefined);
}

module.exports = { remember, list, contains, forget };
