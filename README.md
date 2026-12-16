# PDF Studio

> **Wersja 1.1.** Testy automatyczne (jednostkowe, E2E w Chromium, aplikacja desktopowa i CLI) przechodzą na Windowsie
> i są uruchamiane w GitHub Actions przy każdej zmianie. Ręczne sprawdzenia na prawdziwym komputerze:
> [Do przetestowania na Windowsie](#do-przetestowania-na-windowsie).

## Instalacja (dla domowników)

1. Wejdź na **[github.com/Stolarovsky/pdf/releases/latest](https://github.com/Stolarovsky/pdf/releases/latest)** i pobierz plik **PDF-Studio-Setup-…exe** (sekcja *Assets*).
2. Uruchom go. Windows może pokazać niebieskie okno „System Windows ochronił ten komputer”, bo instalator nie ma płatnego certyfikatu: kliknij **Więcej informacji → Uruchom mimo to**. Instalacja nie wymaga hasła administratora.
3. Otwórz PDF Studio i kliknij **Ustaw jako domyślną**, a w Ustawieniach przy **.pdf** wybierz PDF Studio. Od teraz dwuklik na PDF otwiera PDF Studio.

**Aktualizacje** nie wymagają odinstalowywania. Aplikacja sprawdza nowe wersje przy starcie, pobiera je w tle i instaluje po zamknięciu. Nowa wersja zastępuje starą w tym samym miejscu, więc w systemie nie zostaje nic do usunięcia. Ręcznie: menu **Pomoc → Sprawdź aktualizacje…** (z przyciskiem „Uruchom ponownie teraz”). Po aktualizacji pokazuje się okno **Co nowego**, a pełna lista zmian jest w [CHANGELOG.md](CHANGELOG.md).

Kto ma wersję 1.0.0 zbudowaną ze źródeł, instaluje raz wersję z Releases na wierzch (bez odinstalowywania). Dalej aktualizuje się już sama.

Przeglądarka i edytor PDF na komputer (Windows, Linux) oraz w przeglądarce. Najważniejsze: **prawdziwe formularze interaktywne**, działające jak w Adobe Acrobat Reader, a nie pola narysowane na obrazku strony.

## Na czym to stoi

Wzorem jest przeglądarka PDF w Firefoksie: [PDF.js](https://github.com/mozilla/pdf.js) od Mozilli, z oficjalnymi komponentami `pdf_viewer` (przykład `examples/components/simpleviewer`).

- **Formularze AcroForm**: pola tekstowe, pola wyboru, przyciski opcji, listy, przyciski. Kontrolki tworzy PDF.js z definicji pól w pliku.
- **JavaScript w formularzach**: obliczenia (`AFSimple_Calculate`, kolejność `/CO`), formatowanie liczb i dat (`AFNumber_Format`…), walidacja z `app.alert`, akcje przycisków i zdarzenia dokumentu (WillSave, WillPrint). Skrypty działają w odizolowanej piaskownicy QuickJS (WebAssembly), bez dostępu do plików i sieci.
- **Formularze XFA** (np. z niektórych urzędów): renderowane i wypełniane przez warstwę XFA w PDF.js.
- **Zapis jak w Acrobacie**: `saveDocument()` dopisuje wartości do **oryginalnych pól** jako aktualizację przyrostową. Nazwy pól, skrypty i wygląd zostają, a inne programy (Acrobat, urzędowe systemy) czytają plik bez problemu.
- **Adnotacje** (edytory PDF.js): tekst, rysowanie lub odręczny podpis, zakreślanie, obrazy. Zapisują się jako standardowe adnotacje PDF (FreeText, Ink, Highlight, Stamp).
- **Strony i hasła**: [qpdf](https://github.com/qpdf/qpdf) w WebAssembly. Usuwanie, przestawianie, wstawianie stron i pustych stron zachowuje formularz razem ze skryptami: bazą jest bieżący dokument, a pola z dołączanych plików qpdf dokleja i przy duplikatach nazw nadaje nowe nazwy. Szyfrowanie AES-256.

Inne przejrzane projekty: [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (PDFium w WebAssembly) wypełnia pola, ale w wersji wasm nie wykonuje JavaScriptu formularzy. Dlatego obliczenia i walidacja z Acrobata by tam nie działały. [NightPDF](https://github.com/Lunarequest/NightPDF) (Electron + PDF.js) jest zarchiwizowany i nie ma formularzy.

## Uruchomienie

```bash
npm install
npm run dev        # wersja w przeglądarce (Vite)
npm run app:dev    # aplikacja desktopowa w trybie deweloperskim
npm run app        # aplikacja desktopowa z buildu produkcyjnego
```

## Budowanie ze źródeł (Windows)

1. **Node.js 24** (raz): `winget install OpenJS.NodeJS`, potem nowe okno PowerShell. Sprawdź: `node -v` (qpdf-wasm wymaga Node 24).
2. **Pobranie kodu**:
   ```powershell
   cd C:\workspace\tools
   git clone https://github.com/Stolarovsky/pdf.git
   cd pdf
   ```
   (Gdy repozytorium już jest: `git pull`.)
3. **Zbudowanie instalatora**:
   ```powershell
   npm install
   npm run dist:win
   ```
   Wynik: `release\PDF-Studio-Setup-<wersja>.exe`.
4. **Instalacja**: uruchom instalator. Instalator nie jest podpisany certyfikatem, więc SmartScreen może pokazać „System Windows ochronił ten komputer”: **Więcej informacji → Uruchom mimo to**. Instalacja idzie na bieżącego użytkownika, bez uprawnień administratora.
5. **Ustawienie jako domyślnej**: uruchom PDF Studio i kliknij **Ustaw jako domyślną** (ekran startowy albo pasek stanu; także menu Pomoc). Otworzą się Ustawienia → Aplikacje domyślne → PDF Studio. Przy **.pdf** wybierz PDF Studio.
   - Bez przycisku: prawy klik na dowolnym PDF → **Otwórz za pomocą → Wybierz inną aplikację → PDF Studio → Zawsze**.
   - Sprawdzenie: dwuklik na PDF otwiera PDF Studio, a przycisk „Ustaw jako domyślną” znika.
6. **Aktualizacja**: wersja z GitHub Releases aktualizuje się sama. Przy własnym buildzie: `git pull`, `npm install`, `npm run dist:win` i ponowna instalacja (ustawienia domyślnej aplikacji zostają).
7. **Odinstalowanie**: Ustawienia → Aplikacje → PDF Studio → Odinstaluj. Wpisy skojarzeń z rejestru są usuwane.

Rejestracja w systemie (ProgID `PDFStudio.Document`, Capabilities, RegisteredApplications) jest w `build/installer.nsh`. Windows 10/11 nie pozwala programom same ustawić się jako domyślne (wybór chroni skrót UserChoice), dlatego ostatni krok zawsze wykonuje użytkownik.

### Wydanie nowej wersji

1. Zmień `"version"` w `package.json` (np. 1.2.0), dopisz sekcję `## [1.2.0] – data` w `CHANGELOG.md` (test jednostkowy tego pilnuje) i scal zmiany do `main`.
2. `git tag v1.2.0` i `git push origin v1.2.0`.
3. Workflow **Wydanie** (`.github/workflows/release.yml`) uruchamia testy, zakłada szkic wydania z opisem z `CHANGELOG.md`, wgrywa instalator, `latest.yml` i `.blockmap`, a na końcu publikuje wydanie. Aktualizacje nie widzą szkiców, więc nikt nie pobierze niepełnego wydania.

### Linux (Fedora)

```bash
npm install && npm run dist          # release/*.rpm i *.AppImage
sudo dnf install ./release/pdf-studio-*.x86_64.rpm
xdg-mime default pdf-studio.desktop application/pdf   # albo przycisk „Ustaw jako domyślną”
```

## Obsługa

- Dwuklik na PDF otwiera go w nowym oknie. Kolejne pliki trafiają do działającej aplikacji.
- **Ctrl+S** zapisuje do oryginalnego pliku (atomowo, przez plik tymczasowy), **Ctrl+Shift+S** to Zapisz jako, **Ctrl+P** otwiera podgląd wydruku (wybór stron, rzeczywisty rozmiar albo dopasowanie do papieru, orientacja), a potem systemowe okno drukowania, **Ctrl+F** wyszukuje, **Ctrl +/−** zmienia powiększenie.
- Zamknięcie okna z niezapisanymi zmianami pyta: Zapisz / Nie zapisuj / Anuluj.
- Pliki z hasłem: aplikacja pyta o hasło przy otwarciu i zapisuje z tym samym hasłem. „Hasło” w pasku zmienia je albo usuwa.
- Miniatury: przeciągnij, żeby zmienić kolejność; kosz usuwa stronę. Przyciski w pasku wstawiają pustą stronę lub strony z innego PDF za bieżącą.

## Wypełnianie z wiersza poleceń (CLI)

CLI otwiera plik w tej samej aplikacji, tylko w niewidocznej przeglądarce. Skrypty formularza (formatowanie, obliczenia, walidacja) działają tak samo jak w oknie, a wartości trafiają do oryginalnych pól. Przydaje się do wypełniania wniosków razem z Claude: pola i podpisy z dokumentu są w czytelnej liście, a obraz strony pokazuje wynik.

```powershell
npm run cli -- fields wniosek.pdf                        # lista pól: nazwa, typ, opis z dokumentu, opcje
npm run cli -- fill wniosek.pdf -o wypelniony.pdf --set "Pole tekstowe 207=Jan Kowalski" --set "zgoda=tak"
npm run cli -- fill wniosek.pdf -o wypelniony.pdf --values dane.json   # {"nazwa pola": "wartość"}
npm run cli -- render wypelniony.pdf --page 1 -o strona1.png           # strona tak, jak wyjdzie z drukarki
```

Pole wyboru: `tak`/`nie`. Przycisk opcji: wartość z kolumny „opcje”. Komunikaty formularza (np. o błędnym e-mailu) CLI wypisuje po zapisie. Plik źródłowy nie jest nadpisywany, chyba że podasz `--in-place`.

## Testy

```bash
npm test           # jednostkowe (Node): układ stron, qpdf, zapis PDF.js, pola z kratkami, zakres stron
npm run test:e2e   # E2E: aplikacja w Chromium, aplikacja desktopowa (Electron, ukryte okna) i CLI
npm run fixtures   # przykładowe PDF-y w test/fixtures/
```

`test/fixtures/formularz-interaktywny.pdf` to formularz z prawdziwymi skryptami Acrobata (obliczenie sumy, formatowanie, walidacja, przycisk z akcją JS). Testy E2E sprawdzają, że skrypty działają w aplikacji, a zapisany plik ma wartości w oryginalnych polach z zachowanymi skryptami.

## Do przetestowania na Windowsie

- [ ] Instalator z GitHub Releases instaluje się (SmartScreen: Więcej informacji → Uruchom mimo to).
- [ ] Po wydaniu kolejnej wersji zainstalowana aplikacja pokazuje powiadomienie o aktualizacji i po zamknięciu ma nową wersję.
- [ ] PDF Studio jest w „Otwórz za pomocą” dla plików .pdf.
- [ ] Przycisk **Ustaw jako domyślną** otwiera Ustawienia → Aplikacje domyślne → PDF Studio; po wybraniu .pdf dwuklik na PDF otwiera PDF Studio, a przycisk znika.
- [ ] Dwuklik na drugim PDF przy otwartej aplikacji otwiera nowe okno (bez drugiej kopii programu).
- [ ] Prawdziwy formularz urzędowy lub firmowy z obliczeniami: wartości się przeliczają, zapis (Ctrl+S) działa, plik otwiera się poprawnie w Adobe Acrobat Reader.
- [ ] Formularz XFA (jeśli masz taki plik): wyświetla się i zapisuje.
- [ ] Druk (Ctrl+P): podgląd zgadza się z wydrukiem, „Rzeczywisty rozmiar” daje stronę 1:1, „Dopasuj do papieru” mieści całą stronę.
- [ ] Zapis do pliku otwartego w innym programie pokazuje czytelny komunikat; „Zapisz jako” działa.
- [ ] Plik z hasłem: otwarcie, zapis z tym samym hasłem, ustawienie i usunięcie hasła.
- [ ] Odinstalowanie usuwa PDF Studio z „Otwórz za pomocą” i z Aplikacji domyślnych.

## Ograniczenia

- Podpisy cyfrowe (certyfikaty) są zachowywane przy zapisie, bo zapis jest przyrostowy, ale aplikacja nie składa nowych podpisów certyfikatem. Odręczny podpis to adnotacja.
- Skrypty z dostępem do plików, sieci lub drukarki (`app.launchURL`, `submitForm` do serwera itp.) są celowo wyłączone, tak jak w Firefoksie.
- Formularze bez zasobów czcionek (`/DR` w AcroForm), np. wygenerowane biblioteką pdf-lib: tekst z polskimi znakami (ą, ł, ż…) PDF.js zapisuje bez wyglądu pola i nie potrafi go narysować. Acrobat pokaże go poprawnie. Formularze z Acrobata i od urzędów mają te zasoby.
- Dynamiczne formularze XFA, które zmieniają układ stron, są obsługiwane w zakresie PDF.js. Adnotacji w czystych formularzach XFA nie da się dodawać.
