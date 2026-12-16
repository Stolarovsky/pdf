import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import { buildCombForm, buildInteractiveForm } from '../fixtures/buildFixtures.mjs';

/** CLI (scripts/cli.mjs): lista pól, wypełnianie ze skryptami formularza i obraz strony do sprawdzenia. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const run = (...args) => promisify(execFile)(process.execPath, [path.join(root, 'scripts', 'cli.mjs'), ...args], { cwd: root, timeout: 120_000 });
let dir;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-studio-cli-'));
  await fs.writeFile(path.join(dir, 'formularz.pdf'), await buildInteractiveForm());
  await fs.writeFile(path.join(dir, 'kratki.pdf'), await buildCombForm());
});
afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

/** Ile ciemnych pikseli jest w prostokącie strony (współrzędne PDF w punktach, obraz w `dpi`). */
async function inkInRect(png, [x1, y1, x2, y2], pageHeight, dpi) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    return await page.evaluate(async ({ data, rect }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const { data: pixels } = context.getImageData(rect.x, rect.y, rect.width, rect.height);
      let dark = 0;
      for (let index = 0; index < pixels.length; index += 4) if (pixels[index] < 100 && pixels[index + 3] > 0) dark += 1;
      return dark;
    }, {
      data: png.toString('base64'),
      // Wnętrze pola, bez ramki.
      rect: {
        x: Math.round((x1 + 3) * dpi / 72), y: Math.round((pageHeight - y2 + 3) * dpi / 72),
        width: Math.round((x2 - x1 - 6) * dpi / 72), height: Math.round((y2 - y1 - 6) * dpi / 72),
      },
    });
  } finally {
    await browser.close();
  }
}

describe('CLI', () => {
  it('fields: wypisuje pola z typami, opcjami i podpisami z dokumentu', async () => {
    const { stdout } = await run('fields', path.join(dir, 'formularz.pdf'));
    expect(stdout).toContain('• cena  [str. 1 · text]');
    expect(stdout).toMatch(/opis: Cena/);
    expect(stdout).toMatch(/• dostawa[\s\S]*opcje: kurier \| odbior/);
    expect(stdout).toContain('tylko do odczytu');

    const { stdout: json } = await run('fields', path.join(dir, 'kratki.pdf'), '--json');
    const nazwisko = JSON.parse(json).find((field) => field.name === 'nazwisko');
    expect(nazwisko).toMatchObject({ type: 'text', comb: true, maxLength: 20, value: 'Jan Kowalski' });
  });

  it('fill: wypełnia jak użytkownik, skrypty formularza przeliczają, wynik jest w oryginalnych polach', async () => {
    const output = path.join(dir, 'wynik.pdf');
    const { stdout } = await run('fill', path.join(dir, 'formularz.pdf'), '-o', output,
      '--set', 'cena=12.5', '--set', 'ilosc=3', '--set', 'zgoda=tak', '--set', 'dostawa=odbior', '--set', 'kraj=Czechy');
    expect(stdout).toContain('suma = 37.5  (przeliczone przez formularz)');
    const form = (await PDFDocument.load(await fs.readFile(output))).getForm();
    expect(Number(form.getTextField('cena').getText())).toBe(12.5);
    expect(Number(form.getTextField('suma').getText())).toBe(37.5);
    expect(form.getCheckBox('zgoda').isChecked()).toBe(true);
    expect(form.getRadioGroup('dostawa').getSelected()).toBe('odbior');
    expect(form.getDropdown('kraj').getSelected()).toEqual(['Czechy']);
  });

  it('fill: walidacja formularza odrzuca wartość i pokazuje komunikat', async () => {
    const { stdout } = await run('fill', path.join(dir, 'formularz.pdf'), '-o', path.join(dir, 'zle.pdf'), '--set', 'ilosc=150');
    expect(stdout).toContain('Komunikat formularza: Maksymalnie 100 sztuk.');
  });

  it('fill: nieznane pole i brak pliku wynikowego to czytelne błędy', async () => {
    await expect(run('fill', path.join(dir, 'formularz.pdf'), '-o', path.join(dir, 'x.pdf'), '--set', 'brak=1')).rejects.toMatchObject({ stderr: expect.stringContaining('Nie ma pola „brak”') });
    await expect(run('fill', path.join(dir, 'formularz.pdf'), '--set', 'cena=1')).rejects.toMatchObject({ stderr: expect.stringContaining('-o wynik.pdf') });
  });

  it('render: polskie znaki są na wydruku także po ponownym otwarciu zapisanego pliku', async () => {
    const output = path.join(dir, 'polskie.pdf');
    await run('fill', path.join(dir, 'kratki.pdf'), '-o', output, '--set', 'nazwisko=Łódź Żółw');
    const png = path.join(dir, 'strona.png');
    await run('render', output, '--page', '1', '-o', png, '--dpi', '100');
    // Pole „nazwisko”: x 130–530, y 755–775 na stronie 842 pt.
    expect(await inkInRect(await fs.readFile(png), [130, 755, 530, 775], 842, 100)).toBeGreaterThan(100);
  });
});
