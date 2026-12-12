/**
 * Aplikacja domyślna dla plików PDF.
 * - Windows 10/11 nie pozwala programom same ustawić się jako domyślne (wybór jest chroniony skrótem UserChoice).
 *   Instalator rejestruje PDF Studio (ProgID PDFStudio.Document + Capabilities), a ta funkcja otwiera
 *   Ustawienia → Aplikacje domyślne na stronie PDF Studio, gdzie użytkownik jednym kliknięciem wybiera .pdf.
 * - Linux: xdg-mime default (plik .desktop instaluje pakiet rpm/deb).
 */
const { app, shell } = require('electron');
const { execFile } = require('node:child_process');

const PROG_ID = 'PDFStudio.Document';
const REGISTERED_NAME = 'PDF Studio';
const DESKTOP_FILE = 'pdf-studio.desktop';

function run(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: 5000 }, (error, stdout) => resolve(error ? null : String(stdout).trim()));
  });
}

async function defaultAppStatus() {
  if (process.platform === 'win32') {
    const output = await run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf\\UserChoice', '/v', 'ProgId']);
    const current = output?.match(/ProgId\s+REG_SZ\s+(.+)/i)?.[1]?.trim() ?? null;
    return { platform: 'win32', isDefault: current === PROG_ID, current, canSet: app.isPackaged };
  }
  if (process.platform === 'linux') {
    const current = await run('xdg-mime', ['query', 'default', 'application/pdf']);
    return { platform: 'linux', isDefault: current === DESKTOP_FILE, current, canSet: app.isPackaged };
  }
  return { platform: process.platform, isDefault: false, current: null, canSet: false };
}

async function setDefaultApp() {
  if (process.platform === 'win32') {
    // Windows 11 i nowsze Windows 10: od razu strona aplikacji w ustawieniach.
    await shell.openExternal(`ms-settings:defaultapps?registeredAppUser=${encodeURIComponent(REGISTERED_NAME)}`)
      .catch(() => shell.openExternal('ms-settings:defaultapps'));
    return;
  }
  if (process.platform === 'linux') {
    await run('xdg-mime', ['default', DESKTOP_FILE, 'application/pdf']);
  }
}

module.exports = { defaultAppStatus, setDefaultApp, PROG_ID, REGISTERED_NAME };
