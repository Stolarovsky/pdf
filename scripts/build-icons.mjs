/**
 * Ikona aplikacji z jednego źródła: build/icon.svg.
 * Tworzy build/icon.png (512 px; electron-builder robi z niego .ico dla Windows i ikony dla Linuksa)
 * oraz public/icon.svg i public/icon.png (favicon, logo na ekranie startowym, ikona okna).
 * Uruchom po zmianie logo: npm run icons
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = await fs.readFile(path.join(root, 'build', 'icon.svg'), 'utf8');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', '<svg width="512" height="512" ')}</body>`);
  const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 512, height: 512 } });
  await fs.writeFile(path.join(root, 'build', 'icon.png'), png);
  await fs.writeFile(path.join(root, 'public', 'icon.png'), png);
  await fs.writeFile(path.join(root, 'public', 'icon.svg'), svg);
  console.log('Zapisano build/icon.png, public/icon.png, public/icon.svg');
} finally {
  await browser.close();
}
