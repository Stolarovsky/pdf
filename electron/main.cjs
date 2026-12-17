/**
 * PDF Studio: aplikacja desktopowa. Każdy otwarty plik ma własne okno (jak w Acrobacie bez kart).
 * Renderer działa w piaskownicy (contextIsolation, sandbox, bez Node); dostęp do plików tylko przez IPC.
 * Strona jest serwowana przez własny protokół app://, żeby moduły ES, workery i wasm działały jak w przeglądarce.
 */
const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { setDefaultApp, defaultAppStatus } = require('./defaultApp.cjs');
const recent = require('./recent.cjs');
const updates = require('./updates.cjs');

// Testy: osobny katalog danych (lista ostatnich plików), żeby nie mieszać z prawdziwą instalacją.
if (process.env.PDF_STUDIO_USER_DATA) app.setPath('userData', process.env.PDF_STUDIO_USER_DATA);

const DIST = path.join(__dirname, '..', 'dist');
const DEV_URL = process.env.PDF_STUDIO_DEV_URL;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

/** Pliki .pdf z linii poleceń (Windows przekazuje ścieżkę przy „Otwórz za pomocą” / dwukliku). */
function pdfArgs(argv) {
  return argv.slice(app.isPackaged ? 1 : 2)
    .filter((arg) => !arg.startsWith('-') && arg.toLowerCase().endsWith('.pdf'))
    .map((arg) => path.resolve(arg));
}

/** Stan okien: plik do otwarcia po starcie strony i flaga niezapisanych zmian. */
const windows = new Map();

async function readPdf(filePath) {
  const bytes = new Uint8Array(await fs.readFile(filePath));
  await recent.remember(filePath);
  return { path: filePath, name: path.basename(filePath), bytes };
}

function createWindow(filePath = null) {
  // Plik już otwarty w innym oknie: pokaż to okno.
  for (const [win, state] of windows) {
    if (filePath && state.path && path.resolve(state.path) === path.resolve(filePath)) {
      if (win.isMinimized()) win.restore();
      win.focus();
      return win;
    }
  }
  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 720,
    minHeight: 500,
    title: 'PDF Studio',
    // Ikona okna (Linux; na Windows okno bierze ikonę z pliku .exe).
    icon: path.join(DIST, 'icon.png'),
    backgroundColor: '#f7f8fa',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // Ukryte okna (testy) nie mogą mieć dławionych timerów: skrypty formularzy odpowiadają przez setTimeout.
      backgroundThrottling: process.env.PDF_STUDIO_HIDDEN !== '1',
    },
  });
  windows.set(win, { path: filePath, dirty: false, pendingFile: filePath, closing: false });
  // PDF_STUDIO_HIDDEN=1: okna niewidoczne (testy automatyczne).
  if (process.env.PDF_STUDIO_HIDDEN !== '1') win.once('ready-to-show', () => win.show());
  win.on('close', (event) => onClose(win, event));
  win.on('closed', () => windows.delete(win));

  // Nawigacja tylko w obrębie aplikacji; linki z PDF otwiera domyślna przeglądarka.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://') && !(DEV_URL && url.startsWith(DEV_URL))) event.preventDefault();
  });

  void win.loadURL(DEV_URL || 'app://pdf-studio/index.html');
  return win;
}

async function onClose(win, event) {
  const state = windows.get(win);
  if (!state || !state.dirty || state.closing) return;
  event.preventDefault();
  if (state.asking) return; // pytanie już jest na ekranie
  state.asking = true;
  let close;
  try {
    // Pytanie Zapisz / Nie zapisuj / Anuluj pokazuje strona (w stylu aplikacji); ona też zapisuje.
    close = await requestClose(win);
  } finally {
    state.asking = false;
  }
  if (!close || win.isDestroyed()) return;
  state.closing = true;
  win.close();
}

/** Prosi stronę o zgodę na zamknięcie. Gdy strona nie żyje, okno można zamknąć. */
function requestClose(win) {
  if (win.webContents.isCrashed()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const channel = `close-result-${Date.now()}-${Math.random()}`;
    const gone = () => resolve(true);
    win.webContents.once('render-process-gone', gone);
    ipcMain.once(channel, (_event, ok) => {
      win.webContents.removeListener('render-process-gone', gone);
      resolve(Boolean(ok));
    });
    win.webContents.send('pdf:close-request', channel);
  });
}

function send(command) {
  BrowserWindow.getFocusedWindow()?.webContents.send('pdf:command', command);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Plik',
      submenu: [
        { label: 'Otwórz…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { label: 'Nowe okno', accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
        { type: 'separator' },
        { label: 'Zapisz', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
        { label: 'Zapisz jako…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('saveAs') },
        { label: 'Eksportuj z zamazaniami…', accelerator: 'CmdOrCtrl+Shift+E', click: () => send('exportRedacted') },
        { type: 'separator' },
        { label: 'Drukuj…', accelerator: 'CmdOrCtrl+P', click: () => send('print') },
        { type: 'separator' },
        isMac ? { role: 'close', label: 'Zamknij' } : { role: 'quit', label: 'Zakończ' },
      ],
    },
    {
      label: 'Edycja',
      submenu: [
        { role: 'undo', label: 'Cofnij' }, { role: 'redo', label: 'Ponów' }, { type: 'separator' },
        { role: 'cut', label: 'Wytnij' }, { role: 'copy', label: 'Kopiuj' }, { role: 'paste', label: 'Wklej' },
        { role: 'selectAll', label: 'Zaznacz wszystko' }, { type: 'separator' },
        { label: 'Szukaj…', accelerator: 'CmdOrCtrl+F', click: () => send('find') },
      ],
    },
    {
      label: 'Widok',
      submenu: [
        { label: 'Powiększ', accelerator: 'CmdOrCtrl+=', click: () => send('zoomIn') },
        { label: 'Pomniejsz', accelerator: 'CmdOrCtrl+-', click: () => send('zoomOut') },
        { label: 'Dopasuj do szerokości', accelerator: 'CmdOrCtrl+0', click: () => send('fit') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pełny ekran' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Narzędzia deweloperskie' }]),
      ],
    },
    {
      label: 'Pomoc',
      submenu: [
        { label: 'Ustaw jako domyślną aplikację PDF', click: () => void setDefaultApp() },
        { type: 'separator' },
        { label: 'Sprawdź aktualizacje…', click: () => void updates.checkManually() },
        { label: 'Co nowego', click: () => void updates.showWhatsNew() },
        { label: `O programie (wersja ${app.getVersion()})`, click: () => void shell.openExternal('https://github.com/Stolarovsky/pdf/releases') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc() {
  const stateOf = (event) => windows.get(BrowserWindow.fromWebContents(event.sender));

  ipcMain.handle('pdf:ready', async (event) => {
    const state = stateOf(event);
    if (!state?.pendingFile) return null;
    const file = state.pendingFile;
    state.pendingFile = null;
    try {
      return await readPdf(file);
    } catch (error) {
      dialog.showErrorBox('Nie można otworzyć pliku', `${file}\n\n${error.message}`);
      return null;
    }
  });

  ipcMain.handle('pdf:open-dialog', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Otwórz PDF',
      filters: [{ name: 'Dokumenty PDF', extensions: ['pdf'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths[0]) return null;
    return readPdf(filePaths[0]);
  });

  ipcMain.handle('pdf:save', async (event, filePath, bytes) => {
    await writeAtomically(filePath, bytes);
    const state = stateOf(event);
    if (state) state.path = filePath;
    return true;
  });

  ipcMain.handle('pdf:save-as', async (event, suggestedName, bytes) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const state = stateOf(event);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Zapisz PDF jako',
      defaultPath: state?.path ? path.join(path.dirname(state.path), suggestedName) : suggestedName,
      filters: [{ name: 'Dokumenty PDF', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return null;
    const target = filePath.toLowerCase().endsWith('.pdf') ? filePath : `${filePath}.pdf`;
    await writeAtomically(target, bytes);
    if (state) state.path = target;
    await recent.remember(target);
    return target;
  });

  // Eksport z zamazaniami: zawsze nowy plik. Okno dalej pokazuje oryginał (ścieżka i lista ostatnich bez zmian).
  ipcMain.handle('pdf:export', async (event, suggestedName, bytes) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const state = stateOf(event);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Eksportuj PDF z zamazaniami',
      defaultPath: state?.path ? path.join(path.dirname(state.path), suggestedName) : suggestedName,
      filters: [{ name: 'Dokumenty PDF', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return null;
    const target = filePath.toLowerCase().endsWith('.pdf') ? filePath : `${filePath}.pdf`;
    if (state?.path && path.resolve(target) === path.resolve(state.path)) {
      throw new Error('Wybierz inną nazwę: eksport nie może nadpisać otwartego oryginału.');
    }
    await writeAtomically(target, bytes);
    return target;
  });

  ipcMain.handle('pdf:recent', () => recent.list());
  ipcMain.handle('pdf:open-recent', async (_event, filePath) => {
    // Tylko pliki z listy ostatnich: strona nie może prosić o dowolną ścieżkę.
    if (typeof filePath !== 'string' || !(await recent.contains(filePath))) return null;
    try {
      return await readPdf(filePath);
    } catch {
      await recent.forget(filePath);
      return null;
    }
  });

  ipcMain.on('pdf:dirty', (event, dirty) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const state = windows.get(win);
    if (state) state.dirty = Boolean(dirty);
    win?.setDocumentEdited(Boolean(dirty));
  });
  ipcMain.on('pdf:title', (event, title) => {
    BrowserWindow.fromWebContents(event.sender)?.setTitle(title ? `${title} – PDF Studio` : 'PDF Studio');
  });
  ipcMain.handle('pdf:default-status', () => defaultAppStatus());
  ipcMain.handle('pdf:make-default', async () => {
    await setDefaultApp();
    return defaultAppStatus();
  });
}

/** Zapis przez plik tymczasowy w tym samym katalogu: przerwany zapis nie niszczy oryginału. */
async function writeAtomically(filePath, bytes) {
  const temporary = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(temporary, Buffer.from(bytes));
  try {
    await fs.rename(temporary, filePath);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    if (error.code === 'EBUSY' || error.code === 'EPERM') {
      throw new Error('Plik jest otwarty w innym programie albo tylko do odczytu. Zamknij go tam lub użyj „Zapisz jako”.');
    }
    throw error;
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Kolejne uruchomienie (np. dwuklik na innym PDF) trafia do działającej aplikacji.
  app.on('second-instance', (_event, argv) => {
    const files = pdfArgs(argv);
    if (files.length) files.forEach((file) => createWindow(file));
    else BrowserWindow.getAllWindows()[0]?.focus();
  });
  // macOS: otwieranie z Findera.
  const macQueue = [];
  app.on('open-file', (event, file) => {
    event.preventDefault();
    if (app.isReady()) createWindow(file);
    else macQueue.push(file);
  });

  app.whenReady().then(() => {
    protocol.handle('app', (request) => {
      const { pathname } = new URL(request.url);
      const target = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
      if (!target.startsWith(DIST)) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(target).toString());
    });
    registerIpc();
    buildMenu();
    updates.checkOnStartup();
    const files = [...pdfArgs(process.argv), ...macQueue];
    const first = files.length ? files.map((file) => createWindow(file))[0] : createWindow();
    first.once('ready-to-show', () => setTimeout(() => void updates.showWhatsNewAfterUpdate(), 800));
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

