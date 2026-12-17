# PDF Studio

Darmowa przeglądarka i edytor PDF na Windows (także Linux i przeglądarka internetowa). Najważniejsze są **prawdziwe formularze interaktywne**: obliczenia, formatowanie i walidacja działają jak w Adobe Acrobat Reader, a wartości trafiają do oryginalnych pól dokumentu.

Pliki nie opuszczają komputera: aplikacja nie wysyła dokumentów do żadnego serwera.

## Instalacja (Windows 10/11)

1. Pobierz **PDF-Studio-Setup-….exe** z [najnowszego wydania](https://github.com/Stolarovsky/pdf/releases/latest) (sekcja *Assets*).
2. Uruchom instalator. Instalacja idzie na bieżącego użytkownika, bez uprawnień administratora.
   Instalator nie jest jeszcze podpisany certyfikatem, więc Windows może pokazać okno „System Windows ochronił ten komputer”: kliknij **Więcej informacji → Uruchom mimo to**.
3. W PDF Studio kliknij **Ustaw jako domyślną** (ekran startowy, pasek stanu albo menu Pomoc). W Ustawieniach przy **.pdf** wybierz PDF Studio.
   Windows nie pozwala programom samym ustawić się jako domyślne, dlatego ten wybór zawsze robi użytkownik. Bez przycisku: prawy klik na PDF → **Otwórz za pomocą → Wybierz inną aplikację → PDF Studio → Zawsze**.

**Aktualizacje** instalują się same: aplikacja sprawdza nowe wersje przy starcie, pobiera je w tle i instaluje po zamknięciu, w miejsce poprzedniej. Ręcznie: **Pomoc → Sprawdź aktualizacje…**. Lista zmian: **Pomoc → Co nowego** i [CHANGELOG.md](CHANGELOG.md).

**Odinstalowanie**: Ustawienia → Aplikacje → PDF Studio → Odinstaluj. Skojarzenia z plikami PDF są usuwane razem z aplikacją.

## Możliwości

- **Formularze AcroForm**: pola tekstowe (także z kratkami na pojedyncze znaki), pola wyboru, przyciski opcji, listy, przyciski. Kontrolki tworzy PDF.js z definicji pól w pliku.
- **JavaScript w formularzach**: obliczenia (`AFSimple_Calculate`, kolejność `/CO`), formatowanie liczb i dat (`AFNumber_Format`…), walidacja z `app.alert`, akcje przycisków i zdarzenia dokumentu (WillSave, WillPrint). Skrypty działają w odizolowanej piaskownicy QuickJS (WebAssembly), bez dostępu do plików i sieci.
- **Formularze XFA**: renderowane i wypełniane przez warstwę XFA w PDF.js.
- **Zapis jak w Acrobacie**: wartości trafiają do oryginalnych pól jako aktualizacja przyrostowa. Nazwy pól, skrypty i wygląd zostają, a inne programy czytają plik bez problemu.
- **Adnotacje**: tekst, rysowanie i odręczny podpis, zakreślanie, obrazy. Zapisują się jako standardowe adnotacje PDF.
- **Strony**: obracanie, usuwanie, przestawianie, wstawianie pustych stron i stron z innych PDF-ów, z zachowaniem formularza i jego skryptów.
- **Zamazywanie danych wrażliwych** przed wysłaniem pliku dalej (np. do czatu AI). Zobacz niżej.
- **Hasła**: otwieranie plików chronionych hasłem, ustawianie i zdejmowanie hasła (AES-256).
- **Druk** z podglądem: wybór stron, rzeczywisty rozmiar albo dopasowanie do papieru, orientacja.

## Obsługa

- Dwuklik na PDF otwiera go w nowym oknie. Kolejne pliki trafiają do działającej aplikacji. Ekran startowy pokazuje ostatnio otwierane pliki, a każdy plik otwiera się na stronie i w powiększeniu, w których był zamknięty.
- **Ctrl+S** zapisuje do oryginalnego pliku (atomowo, przez plik tymczasowy), **Ctrl+Shift+S** to Zapisz jako, **Ctrl+P** otwiera podgląd wydruku, **Ctrl+F** wyszukuje, **Ctrl +/−** zmienia powiększenie.
- Zamknięcie okna z niezapisanymi zmianami pyta: Zapisz / Nie zapisuj / Anuluj.
- Pliki z hasłem: aplikacja pyta o hasło przy otwarciu i zapisuje z tym samym hasłem. „Hasło” w pasku zmienia je albo usuwa.
- Miniatury: przeciągnij, żeby zmienić kolejność; przyciski przy miniaturze obracają albo usuwają stronę.

## Zamazywanie danych wrażliwych

1. Kliknij na pasku **Zamaż dane wrażliwe** (przekreślone oko).
2. Przeciągnij **prostokąt** po danych albo przełącz na **pędzel** (np. dla podpisu lub pieczątki). Wpisane wartości pól formularza też można zamazać.
3. **Eksportuj do udostępnienia** (Ctrl+Shift+E) zapisuje nowy plik `nazwa (do udostępnienia).pdf`.

Jak to działa: każda strona jest renderowana do obrazu, czarne pola są malowane w pikselach, a z tych obrazów powstaje nowy PDF. Nie ma w nim tekstu, czcionek, pól formularza, skryptów, adnotacji, metadanych ani wcześniejszych wersji dokumentu. Przed zapisem aplikacja sprawdza wynik i odmawia zapisu, gdy znajdzie w nim cokolwiek poza obrazami stron. Zwykłe narysowanie czarnego prostokąta (np. narzędziem „Rysuj”) **nie** usuwa danych: tekst pod nim zostaje w pliku.

Skutki: wynik nie ma zaznaczalnego tekstu (czaty AI czytają strony jako obrazy), a plik bywa większy niż oryginał, bo strony są obrazami (rozmiar zależy od wybranej rozdzielczości: 150, 200 lub 300 DPI). Zaznaczenia nie są zapisywane w oryginale i znikają po jego zamknięciu. Formularze XFA nie są obsługiwane.

## Wypełnianie z wiersza poleceń (CLI)

CLI (w wersji ze źródeł) otwiera plik w tej samej aplikacji, tylko w niewidocznej przeglądarce. Skrypty formularza działają tak samo jak w oknie, a wartości trafiają do oryginalnych pól. Przydaje się do wypełniania formularzy ze skryptu albo z asystentem AI: lista pól zawiera opisy z dokumentu, a obraz strony pokazuje wynik.

```powershell
npm run cli -- fields wniosek.pdf                        # lista pól: nazwa, typ, opis z dokumentu, opcje
npm run cli -- fill wniosek.pdf -o wypelniony.pdf --set "Imię=Jan" --set "zgoda=tak"
npm run cli -- fill wniosek.pdf -o wypelniony.pdf --values dane.json   # {"nazwa pola": "wartość"}
npm run cli -- render wypelniony.pdf --page 1 -o strona1.png           # strona tak, jak wyjdzie z drukarki
```

Pole wyboru: `tak`/`nie`. Przycisk opcji: wartość z kolumny „opcje”. Komunikaty formularza (np. o błędnym e-mailu) CLI wypisuje po zapisie. Plik źródłowy nie jest nadpisywany, chyba że podasz `--in-place`.

## Rozwój

Wymagany **Node.js 24** (qpdf-wasm): `winget install OpenJS.NodeJS`.

```bash
git clone https://github.com/Stolarovsky/pdf.git && cd pdf
npm install
npm run dev        # wersja w przeglądarce (Vite)
npm run app:dev    # aplikacja desktopowa w trybie deweloperskim
npm run dist:win   # instalator: release/PDF-Studio-Setup-<wersja>.exe
npm run dist       # Linux: release/*.rpm i *.AppImage
```

Na czym to stoi: [PDF.js](https://github.com/mozilla/pdf.js) od Mozilli z komponentami `pdf_viewer` (jak przeglądarka PDF w Firefoksie), [qpdf](https://github.com/qpdf/qpdf) w WebAssembly do operacji na stronach i hasłach, [Electron](https://www.electronjs.org/) dla aplikacji desktopowej. Rejestracja w Windows (ProgID `PDFStudio.Document`, Capabilities, RegisteredApplications) jest w `build/installer.nsh`. Poprawki do PDF.js nakładane przy budowaniu: `scripts/vite-pdfjs-fixes.mjs`.

### Testy

```bash
npm test           # jednostkowe (Node)
npm run test:e2e   # E2E: aplikacja w Chromium, aplikacja desktopowa (Electron, ukryte okna) i CLI
npm run fixtures   # przykładowe PDF-y w test/fixtures/
```

GitHub Actions uruchamia oba zestawy na Windows przy każdym pull requeście.

### Wydanie nowej wersji

1. Zmień `"version"` w `package.json`, dopisz sekcję `## [x.y.z] – data` w `CHANGELOG.md` (test jednostkowy tego pilnuje) i scal zmiany do `main`.
2. `git tag vx.y.z` i `git push origin vx.y.z`.
3. Workflow **Wydanie** uruchamia testy, zakłada szkic wydania z opisem z `CHANGELOG.md`, wgrywa instalator, `latest.yml` i `.blockmap`, a na końcu publikuje wydanie. Zainstalowane aplikacje pobiorą je same.

## Ograniczenia

- Podpisy cyfrowe (certyfikaty) są zachowywane przy zapisie, ale aplikacja nie składa nowych podpisów certyfikatem. Odręczny podpis to adnotacja.
- Skrypty z dostępem do plików, sieci lub drukarki (`app.launchURL`, `submitForm` do serwera itp.) są celowo wyłączone, tak jak w Firefoksie.
- Formularze bez zasobów czcionek (`/DR` w AcroForm), np. wygenerowane biblioteką pdf-lib: tekst z polskimi znakami PDF.js zapisuje bez wyglądu pola i nie potrafi go narysować. Acrobat pokaże go poprawnie. Formularze z Acrobata i od urzędów mają te zasoby.
- Dynamiczne formularze XFA, które zmieniają układ stron, są obsługiwane w zakresie PDF.js. Adnotacji w czystych formularzach XFA nie da się dodawać.

## Licencja

[MIT](LICENSE). Wykorzystane biblioteki mają własne licencje: PDF.js i qpdf (Apache 2.0), pdf-lib (MIT), Electron (MIT).
