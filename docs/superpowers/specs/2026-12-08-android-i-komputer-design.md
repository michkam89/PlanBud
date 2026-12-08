# PlanBud na Androidzie i na komputerze

Jeden PR z gałęzi `feature/android`, squash-merge.

## Po co
Jeden użytkownik, dwa urządzenia:
- **telefon na budowie**: dodaje i aktualizuje wpisy (zadania, podzadania, blokady), często bez zasięgu;
- **komputer**: przegląda harmonogram (Kanban, Gantt, kamienie milowe) i też dodaje wpisy.

Dane muszą przechodzić między urządzeniami bez utraty czegokolwiek. Dziś import JSON nadpisuje cały stan, więc przeniesienie pliku z telefonu skasowałoby wpisy dodane na komputerze.

## Cele
- **APK jak w my-time**: CI buduje aplikację Capacitor i wydaje `v0.1.<n>` po każdym pushu na `main`, który zmienia `app/**`. Stały link: `releases/latest/download/PlanBud.apk`.
- **Komputer**: aplikacja pod https://michkam89.github.io/PlanBud/, na tym samym adresie co dziś. Dzięki temu obecne dane w przeglądarce zostają. Da się ją zainstalować jako PWA.
- **Offline**: aplikacja na telefonie wygląda i działa poprawnie w trybie samolotowym.
- **Przenoszenie danych**: w menu „Kopia” są dwie pozycje:
  - „Eksportuj”: na Androidzie otwiera systemowe Udostępnij z plikiem `planbud-RRRR-MM-DD.json`, w przeglądarce pobiera ten plik jak dziś;
  - „Importuj”: **scala** plik z bieżącymi danymi zamiast je nadpisywać. Działa w obie strony (telefon → komputer i komputer → telefon). Po imporcie toast z liczbą dodanych, zaktualizowanych i usuniętych elementów.

## Poza zakresem
- Automatyczna synchronizacja przez chmurę: osobne zgłoszenie #1.
- Przeprojektowanie interfejsu pod telefon. Układ ma już punkty łamania, poprawiamy tylko to, co na 390 px jest nieużywalne.
- Opcja „zastąp wszystko” przy imporcie.
- Dane przykładowe: świeża instalacja startuje z pustym harmonogramem, a przycisk „Reset danych przykładowych” znika (decyzja użytkownika). Kod danych startowych (`buildSeedState`) usuwamy.

## Anty-cele
- Utrata wpisu przy imporcie w dowolnej kolejności i kierunku.
- Wskrzeszanie usuniętych zadań, podzadań lub blokad.
- Zmiana klucza `planbud_state_v1` albo utrata obecnych danych z przeglądarki na komputerze.
- Podgląd PR, który psuje prawdziwe dane. Podglądy działają na tej samej domenie co aplikacja, więc mają wspólny `localStorage`.

## Ograniczenia
- Bez narzędzi budowania i bez `package.json` w repo, tak jak w my-time.
- Testy: `node --test` (Node 22+), bez zależności.
- Interfejs i dokumentacja po polsku.
- Ochrona `main`: zmiany tylko przez PR.

## Podejścia
Opakowanie na Androida ma jeden sensowny sposób: ten sam co w my-time (Capacitor generowany w CI, nic z Androida nie trafia do repo).

**Przenoszenie danych** (wybrał użytkownik):
1. *(wybrane)* Ręczny eksport i import ze scalaniem. Nie wymaga serwerów ani kont, działa offline.
2. Synchronizacja przez chmurę (Supabase/Firebase): odłożona do #1, bo dla jednej osoby koszt (konto, logowanie, kilka razy więcej kodu) przewyższa zysk.

**Wygląd offline** (wybrał użytkownik):
1. *(wybrane)* Dołączyć do aplikacji skrypt Tailwind Play (`app/vendor/tailwind.js`) i font Inter (`app/vendor/` + `@font-face`). Bez kroku budowania. Koszt: style generowane w przeglądarce przy starcie.
2. Raz wygenerowany plik CSS w repo: odrzucone, bo po każdej zmianie klas trzeba go generować ponownie, a zapomnienie oznacza brakujące style.
3. Generowanie CSS w CI: odrzucone, bo dodaje krok budowania także do podglądu lokalnego i Pages.

## Projekt

### Struktura repo (jak my-time)
- `planbud_harmonogram_i_kontrola_budowy.html` → `app/index.html` przez `git mv`, żeby zachować historię.
- W `app/`: `manifest.json`, `sw.js` (network-first z cache, jak w my-time, z dodanymi plikami `vendor/`) oraz `icon-192.png` i `icon-512.png`.
- W `app/index.html`: `const APP_VERSION = 'dev';`, widoczne np. na dole menu „Kopia” jako „Wersja …”. CI podmienia ten napis tak jak w my-time.

### CI (wzorowane na my-time)
- **`build-apk.yml`**:
  - kopia z my-time ze zmianami: `SERIES: '0.1'`, nazwa „PlanBud”, app id `pl.planbud.app`, plik `PlanBud.apk`;
  - wtyczki `@capacitor/{core,cli,android,app,filesystem,share}@9`;
  - najpierw testy: czerwone testy oznaczają brak wydania.
- **Klucz podpisu**: nowy keystore debug, zapisany jako sekret `ANDROID_DEBUG_KEYSTORE` (base64 PKCS12, alias `androiddebugkey`, hasło `android`). Zmiana klucza albo app id oznacza, że trzeba odinstalować aplikację, a to kasuje dane na telefonie.
- **`tests.yml`**: kopia z my-time. Po pierwszym przebiegu check `tests` staje się wymagany w ochronie `main`.
- **`pages.yml` i `pr-preview.yml`**: publikują `app/` zamiast pojedynczego pliku. Podgląd PR podmienia klucz pamięci, np. `const STORAGE_KEY = 'planbud_state_v1';` → `'planbud_preview_v1'`, i sprawdza podmianę przez `grep -q`.

### Android w `app/index.html` (jak my-time)
- Eksport: jeśli dostępne są `Capacitor.Plugins.Filesystem` i `Share`, zapis do `CACHE` i `Share.share`. W przeciwnym razie obecne pobieranie pliku.
- Przycisk Wstecz zamyka otwarty panel lub okno, a gdy nic nie jest otwarte, wychodzi z aplikacji.

### Scalanie (`// <merge-core>`, czyste funkcje, testy w `tests/merge.test.mjs`)
- **Trzy rodzaje elementów** scalane osobno, każdy z własnym `updatedAt` (ms, brak = 0):
  - kamień milowy;
  - zadanie, czyli jego własne pola bez `subtasks` i `blockers`;
  - każde podzadanie i każda blokada, w obrębie swojego zadania.

  Dzięki temu blokada dodana na telefonie i podzadanie odhaczone na komputerze w tym samym zadaniu przeżywają oba (decyzja użytkownika).
- **Nagrobki** `state.deleted: { [id]: ms }` dla usuniętych elementów wszystkich trzech rodzajów. Id są unikalne, bo `uid()` dodaje prefiks rodzaju.
- **Znaczniki bez dotykania ~24 miejsc zapisu**: `saveState()` porównuje bieżący stan z ostatnio zapisanym, element po elemencie, po JSON bez `updatedAt`:
  - zmienionym ustawia `updatedAt = Date.now()`;
  - dla zniknięcia dopisuje nagrobek.

  Kaskada przy usuwaniu zadania (czyszczenie `dependencies` w innych zadaniach) sama podbija ich znaczniki.
- **`merge(local, incoming)`** dla każdego id bierze wersję z większym znacznikiem, licząc nagrobek jako wersję. Przy remisie wygrywa strona lokalna.
  - Nagrobek zadania wygrywa z zadaniem tylko wtedy, gdy jest nowszy od znaczników zadania i wszystkich jego podzadań i blokad. Świeży wpis z budowy w zadaniu usuniętym wcześniej na komputerze przywraca to zadanie.
  - Na końcu usuwa `dependencies` wskazujące na nieistniejące zadania.
  - Scalanie jest idempotentne: drugi import tego samego pliku niczego nie zmienia.
- **Pola ogólne**: `projectName`, widok i filtry zostają lokalne. Wyjątek: pusta lokalna nazwa projektu bierze nazwę z importu.
- **Stare pliki i dane** bez `updatedAt` i `deleted` normalizują się do 0 i `{}`. Obecne dane w przeglądarce na komputerze zostają bez zmian.
- **Zegary urządzeń**: wygrywa późniejsza zmiana według zegara urządzenia. Dla jednej osoby to wystarcza.

## Dla wykonawcy
- Wygląd ikon (np. litery „PB” na akcencie `#D95D1E`).
- Wersja i źródło `tailwind.js` oraz plików Inter (`woff2`, wagi 400–800).
- Gdzie dokładnie pokazać wersję aplikacji.
- Wygląd pustego stanu przy pierwszym uruchomieniu (np. krótka zachęta „Dodaj pierwsze zadanie albo zaimportuj kopię”).
- Przegląd na 390×780 (Playwright) i poprawki tylko tam, gdzie coś jest nieużywalne.
- Sekret `ANDROID_DEBUG_KEYSTORE` trzeba utworzyć przed pierwszym buildem APK (repo nie ma jeszcze sekretów).
- Aktualizacja `CLAUDE.md` (struktura, wydania, stałe podmieniane przez CI, nienaruszalne dane).

## Decyzje projektanta (do sprawdzenia przez użytkownika)
- App id `pl.planbud.app`, seria wersji `0.1`, nazwa pliku `PlanBud.apk`.
- Nowy klucz podpisu zamiast klucza z my-time.
- Podgląd PR na osobnym kluczu `localStorage`.
- Nazwa projektu po imporcie zostaje lokalna (chyba że lokalnie pusta).
- Nagrobek zadania przegrywa ze świeższym wpisem w tym zadaniu.
