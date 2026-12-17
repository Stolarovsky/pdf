# Zmiany w PDF Studio

Nowe wersje instalują się same (patrz README). Ten plik pokazuje też okno „Co nowego” w aplikacji
i opis wydania na GitHubie, więc każda wersja ma tu sekcję `## [x.y.z] – data`.

## [1.2.0] – 2026-12-17

### Nowe
- **Zamazywanie danych wrażliwych** (przycisk z przekreślonym okiem na pasku): zaznacz dane prostokątem albo pędzlem, a potem **Eksportuj do udostępnienia** (Ctrl+Shift+E, menu Plik). Wynik to nowy PDF, w którym każda strona jest obrazem z czarnymi polami w miejscu zaznaczeń. Nie ma w nim tekstu, pól formularza, skryptów, adnotacji ani metadanych, więc zamazanych danych nie da się odczytać ani skopiować. Plik nadaje się do wysłania np. do czatu AI.
- Zaznaczenia można wybrać i usunąć (Delete), cofnąć (Ctrl+Z) i obejrzeć w podglądzie. Idą za swoją stroną przy obracaniu, przestawianiu i wstawianiu stron.
- Oryginał się nie zmienia: zaznaczenia nie są zapisywane w pliku. Przy zamykaniu z niewyeksportowanymi zaznaczeniami aplikacja pyta o eksport.

## [1.1.2] – 2026-12-16

### Licencja
- Projekt jest dostępny na licencji MIT.

### Naprawione
- Zamknięcie PDF-a bez zmian nie pyta już o zapis. Wcześniej wystarczyło otworzyć albo przewinąć niektóre formularze, żeby aplikacja uznała je za zmienione. Cofnięcie zmiany (np. odznaczenie pola) też przywraca stan „Zapisano”.

### Zmienione
- Pytanie o zapis i o wyczyszczenie formularza pokazuje się w oknie w stylu aplikacji zamiast w systemowym okienku.

## [1.1.1] – 2026-12-16

### Nowe
- Menu Pomoc → **Sprawdź aktualizacje…**: pobiera nową wersję i pyta, czy uruchomić ponownie od razu.
- Menu Pomoc → **Co nowego**. Po aktualizacji to okno pokazuje się samo przy pierwszym uruchomieniu.
- Ten dziennik zmian, także jako opis wydań na GitHubie.

## [1.1.0] – 2026-12-16

### Naprawione
- Pola z kratkami (np. wnioski od dostawców energii): przed kliknięciem słowa nie zlewają się już w jeden ciąg, a po wpisaniu ostatniego znaku tekst nie przesuwa się.
- Druk z kursorem w polu formularza: na wydruk trafia tekst po formatowaniu (np. kwota z „zł”).

### Nowe
- **Podgląd wydruku** (Ctrl+P): wybór stron, rzeczywisty rozmiar albo dopasowanie do papieru, orientacja.
- **Obracanie stron** przyciskiem przy miniaturze.
- **Wyczyść formularz** na pasku nad dokumentem.
- **Ostatnio otwierane pliki** na ekranie startowym. Każdy plik otwiera się na stronie i w powiększeniu, w których był zamknięty.
- Własne logo.
- Instalator w GitHub Releases i **automatyczne aktualizacje**.
- Wypełnianie formularzy z wiersza poleceń (`npm run cli`), dla wersji ze źródeł.

## [1.0.0] – 2026-12-12

### Nowe
- Prawdziwe formularze interaktywne (PDF.js): obliczenia, formatowanie i walidacja jak w Acrobacie, zapis do oryginalnych pól.
- Aplikacja na Windows: każdy plik w osobnym oknie, Ctrl+S zapisuje w miejscu, pytanie o niezapisane zmiany.
- Ustawienie jako domyślnej aplikacji PDF.
- Adnotacje: tekst, rysowanie i podpis odręczny, zakreślanie, obrazy.
- Strony i hasła: łączenie, usuwanie, przestawianie, szyfrowanie AES-256.
