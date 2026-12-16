/**
 * Aktualizacje z GitHub Releases (electron-updater) i okno „Co nowego”.
 *
 * - Przy starcie zainstalowanej wersji: ciche sprawdzenie, pobranie w tle, systemowe powiadomienie.
 *   Instalacja przy zamknięciu aplikacji (instalator nadpisuje starą wersję, nie trzeba jej odinstalowywać).
 * - Menu Pomoc → „Sprawdź aktualizacje…”: to samo z oknami dialogowymi i przyciskiem „Uruchom ponownie”.
 * - Po aktualizacji pierwszy start pokazuje zmiany z CHANGELOG.md dla nowej wersji.
 */
const { app, BrowserWindow, dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { sectionFor, plainText } = require('./changelog.cjs');

const CHANGELOG = path.join(__dirname, '..', 'CHANGELOG.md');
const disabled = () => !app.isPackaged || process.env.PDF_STUDIO_HIDDEN === '1' || process.env.PDF_STUDIO_NO_UPDATES === '1';

let updater = null;
let manual = false;
let downloaded = null;

function parentWindow() {
  return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || undefined;
}

function message(options) {
  const win = parentWindow();
  return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
}

/** Zmiany dla wersji z CHANGELOG.md jako zwykły tekst. */
async function changesFor(version) {
  try {
    const section = sectionFor(await fs.readFile(CHANGELOG, 'utf8'), version);
    return section && plainText(section);
  } catch {
    return null;
  }
}

/** Opis wydania z GitHuba (electron-updater podaje HTML) jako zwykły tekst. */
function releaseNotesText(releaseNotes) {
  const html = Array.isArray(releaseNotes) ? releaseNotes.map((entry) => entry.note).join('\n') : releaseNotes;
  if (!html) return null;
  return String(html)
    .replace(/<li[^>]*>/gi, '• ').replace(/<\/(p|li|h\d|ul)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n').trim();
}

async function promptRestart(version, releaseNotes) {
  // Starsza wersja nie zna opisu nowszej w swoim CHANGELOG.md: wtedy opis wydania z GitHuba.
  const notes = (await changesFor(version)) || releaseNotesText(releaseNotes);
  const { response } = await message({
    type: 'info',
    buttons: ['Uruchom ponownie teraz', 'Później'],
    defaultId: 0,
    cancelId: 1,
    title: 'Aktualizacja gotowa',
    message: `Wersja ${version} jest pobrana.`,
    detail: `${notes ? `${notes}\n\n` : ''}„Później”: zainstaluje się sama przy zamknięciu PDF Studio.`,
  });
  // quitAndInstall zamyka okna zwykłą drogą: przy niezapisanych zmianach padnie pytanie o zapis.
  if (response === 0) updater.quitAndInstall();
}

function getUpdater() {
  if (updater) return updater;
  ({ autoUpdater: updater } = require('electron-updater'));
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-not-available', () => {
    if (!manual) return;
    manual = false;
    void message({ type: 'info', title: 'Aktualizacje', message: 'Masz najnowszą wersję.', detail: `PDF Studio ${app.getVersion()}` });
  });
  updater.on('update-available', (info) => {
    if (!manual) return;
    void message({ type: 'info', title: 'Aktualizacje', message: `Dostępna jest wersja ${info.version}.`, detail: 'Pobieram w tle. Gdy będzie gotowa, zapytam o ponowne uruchomienie.' });
  });
  updater.on('update-downloaded', (info) => {
    downloaded = info;
    if (!manual) return;
    manual = false;
    void promptRestart(info.version, info.releaseNotes);
  });
  updater.on('error', (error) => {
    if (!manual) return;
    manual = false;
    void message({ type: 'warning', title: 'Aktualizacje', message: 'Nie udało się sprawdzić aktualizacji.', detail: `Sprawdź połączenie z internetem.\n\n${error?.message ?? error}` });
  });
  return updater;
}

/** Ciche sprawdzenie przy starcie (powiadomienie systemowe po pobraniu). */
function checkOnStartup() {
  if (disabled()) return;
  try {
    getUpdater().checkForUpdatesAndNotify({
      title: 'PDF Studio: dostępna aktualizacja',
      body: 'Wersja {version} zainstaluje się po zamknięciu aplikacji.',
    }).catch((error) => console.warn('Aktualizacja:', error.message));
  } catch (error) {
    console.warn('Aktualizacja niedostępna:', error.message);
  }
}

/** Menu Pomoc → „Sprawdź aktualizacje…”. */
async function checkManually() {
  if (!app.isPackaged) {
    await message({ type: 'info', title: 'Aktualizacje', message: 'Aktualizacje działają w wersji zainstalowanej z GitHub Releases.', detail: `Wersja deweloperska ${app.getVersion()}.` });
    return;
  }
  if (downloaded) {
    await promptRestart(downloaded.version, downloaded.releaseNotes);
    return;
  }
  manual = true;
  try {
    await getUpdater().checkForUpdates();
  } catch (error) {
    if (manual) {
      manual = false;
      await message({ type: 'warning', title: 'Aktualizacje', message: 'Nie udało się sprawdzić aktualizacji.', detail: String(error?.message ?? error) });
    }
  }
}

/** Menu Pomoc → „Co nowego”. */
async function showWhatsNew(version = app.getVersion()) {
  const notes = await changesFor(version);
  await message({
    type: 'info',
    title: 'Co nowego',
    message: `PDF Studio ${version}`,
    detail: notes || 'Brak opisu zmian dla tej wersji.',
  });
}

/** Pierwszy start po aktualizacji: pokaż „Co nowego”. Pierwsza instalacja: nic nie pokazuj. */
async function showWhatsNewAfterUpdate() {
  if (process.env.PDF_STUDIO_HIDDEN === '1') return;
  const store = path.join(app.getPath('userData'), 'last-version.txt');
  const current = app.getVersion();
  let previous = null;
  try { previous = (await fs.readFile(store, 'utf8')).trim(); } catch { /* pierwsze uruchomienie */ }
  if (previous === current) return;
  try { await fs.writeFile(store, current); } catch { /* bez zapisu: pokaże się znowu, nic złego */ }
  if (previous) await showWhatsNew(current);
}

module.exports = { checkOnStartup, checkManually, showWhatsNew, showWhatsNewAfterUpdate, changesFor };
