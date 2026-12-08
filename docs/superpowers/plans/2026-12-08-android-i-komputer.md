# PlanBud na Androidzie i na komputerze — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PlanBud działa offline jako APK na Androidzie i jako strona/PWA na komputerze, a dane przenosi się eksportem i importem ze scalaniem.

**Architecture:**
- Jeden plik `app/index.html` z dołączonym Tailwindem i fontem Inter jest źródłem trzech wyjść: Pages (z podglądami PR), PWA i APK budowanego w CI przez Capacitor (wzór: my-time).
- Scalanie to czyste funkcje w bloku `// <merge-core>`, testowane z `node --test`.

**Tech Stack:** HTML/JS bez budowania, Tailwind Play CDN (lokalnie), Capacitor 9, GitHub Actions, `node --test` (Node 22+).

**Spec:** `docs/superpowers/specs/2026-12-08-android-i-komputer-design.md`

## Global Constraints
- Bez `package.json` i narzędzi budowania w repo. Testy bez zależności: `TZ=Europe/Warsaw node --test tests/*.test.mjs`.
- Klucz `localStorage`: `planbud_state_v1`. Nie zmieniać. Obecne dane w przeglądarce muszą przetrwać.
- Interfejs po polsku.
- App id `pl.planbud.app`, `SERIES: '0.1'`, plik `PlanBud.apk`.
- Napisy podmieniane przez CI (sprawdzane `grep -q`): `const APP_VERSION = 'dev';` i `const STORAGE_KEY = 'planbud_state_v1';`.
- Wszystko na gałęzi `feature/android`, jeden PR, squash-merge po akceptacji właściciela.

## Review Focus
- Import tego samego pliku drugi raz: zero zmian, toast „bez zmian” (test w Task 2).
- Import pliku sprzed zmian (bez `updatedAt`/`deleted`) do danych z nowej wersji: nic nie ginie (test w Task 2).
- Pierwsze uruchomienie nowej wersji na komputerze ze starymi danymi: `saveState()` nie podbija znaczników ani nie tworzy nagrobków, dopóki użytkownik nic nie zmieni (test `stampChanges` z `prev === null` w Task 2 i ręczna kontrola w Task 3).
- Uszkodzony lub obcy JSON przy imporcie: toast błędu, dane bez zmian (ręcznie w Task 3).
- Zadanie zależne od zadania usuniętego na drugim urządzeniu: po scaleniu brak wiszącej zależności (test w Task 2).

---

### Task 1: Struktura `app/`, praca offline, Pages i podglądy

**Files:**
- Move: `planbud_harmonogram_i_kontrola_budowy.html` → `app/index.html` (`git mv`)
- Create: `app/vendor/tailwind.js`, `app/vendor/inter-*.woff2` (wagi 400, 500, 600, 700, 800 albo jeden plik variable), `app/manifest.json`, `app/sw.js`, `app/icon-192.png`, `app/icon-512.png`
- Modify: `.github/workflows/pages.yml`, `.github/workflows/pr-preview.yml`

- [ ] **Step 1:** `git mv` pliku do `app/index.html`.
- [ ] **Step 2: Dołączyć zasoby.**
  - Pobrać `https://cdn.tailwindcss.com` (z przypiętą wersją 3.x) do `app/vendor/tailwind.js`, a Inter jako `woff2` do `app/vendor/`.
  - W `<head>` zastąpić linki do CDN i Google Fonts przez `<script src="vendor/tailwind.js">` i `<style>@font-face…</style>`.
- [ ] **Step 3: Dodać pliki PWA.**
  - `manifest.json` jak w my-time, z tymi zmianami: `name` „PlanBud — Dziennik i harmonogram budowy”, `short_name` „PlanBud”, kolory `#F6F5F1` i `#181A1F`, **bez** `orientation` (komputer i Gantt w poziomie).
  - `sw.js` jak w my-time z `CACHE_NAME = 'planbud-v1'` i plikami `vendor/` w `ASSETS`.
  - Ikony: „PB” na `#D95D1E`.
  - W HTML: `<link rel="manifest">` i rejestracja `sw.js`, tylko gdy nie działa w Capacitorze (`!window.Capacitor`).
- [ ] **Step 4: Workflowy.**
  - `pages.yml`: `run: cp -r app _site && touch _site/.nojekyll`.
  - `pr-preview.yml`: `cp -r app _site`, a potem:
    ```bash
    sed -i "s/const STORAGE_KEY = 'planbud_state_v1';/const STORAGE_KEY = 'planbud_preview_v1';/" _site/index.html
    grep -q "const STORAGE_KEY = 'planbud_preview_v1';" _site/index.html
    ```
- [ ] **Step 5: Weryfikacja.** `python3 -m http.server 8000 -d app`, potem Playwright z zablokowanymi żądaniami spoza `localhost`. Oczekiwane: strona ma style (np. tło nagłówka białe, font Inter), w konsoli brak błędów 404.
- [ ] **Step 6:** Commit `Move app to app/ and make it work offline`.

### Task 2: `merge-core` — znaczniki zmian i scalanie (TDD)

**Files:**
- Modify: `app/index.html` (nowy blok `// <merge-core>` … `// </merge-core>` wewnątrz głównego skryptu, przed `normalizeState`)
- Create: `tests/merge.test.mjs`, `.github/workflows/tests.yml` (kopia z my-time)

**Interfaces (Produces):**
- `stampChanges(prev, next, now) -> next'`. `prev`/`next` to stany (`{ milestones, tasks, deleted, … }`), a `prev` może być `null`.
  - Zwraca kopię `next` z `updatedAt = now` na każdym kamieniu, zadaniu, podzadaniu i blokadzie, którego JSON (bez `updatedAt`; dla zadania także bez `subtasks` i `blockers`) różni się od `prev` albo którego w `prev` nie było.
  - Dla każdego id obecnego w `prev` i nieobecnego w `next` dopisuje `deleted[id] = now`.
  - `prev === null` zwraca `next` bez zmian.
- `mergeStates(local, incoming) -> { state, added, updated, removed }`:
  - pola ogólne zostają z `local`, z wyjątkiem `projectName`, które przychodzi z `incoming`, gdy w `local` jest pusta;
  - `deleted` to unia obu map z maksimum na id.
- Pomocnicza `stamp(x) = x.updatedAt || 0`.

**Reguły scalania (algorytm, którego nie wyznaczają sygnatury):**
1. Dla kamieni milowych i zadań po id: kandydaci to `local`, `incoming` i nagrobek. Wygrywa największy znacznik, przy remisie `local`.
   - Dla zadania porównujemy `max(stamp(task), stamp każdego podzadania i każdej blokady)` z nagrobkiem.
   - Własne pola zadania pochodzą z wersji z większym `stamp(task)`.
2. Podzadania i blokady zadania, które przetrwało: ta sama reguła po id w obrębie zadania, z nagrobkami z unii `deleted`. Kolejność: najpierw elementy z lokalnej listy, potem nowe z `incoming` w ich kolejności.
3. `dependencies` każdego zadania filtrujemy do istniejących id. Filtr nie zmienia `updatedAt`.
4. Liczniki: `added` = elementy, których nie było w `local`; `updated` = obecne w obu i zmienione; `removed` = obecne w `local` i usunięte przez nagrobek.

- [ ] **Step 1: Testy** w `tests/merge.test.mjs`. Ekstrakcja bloku jak w `my-time/tests/categories.test.mjs`. Przypadki:
  - `stampChanges(null, s, 5)` → identyczne `s`;
  - zmiana tytułu zadania → tylko to zadanie dostaje `updatedAt: 5`;
  - odhaczenie podzadania → `updatedAt` tylko na podzadaniu;
  - usunięcie blokady → `deleted[blkId] === 5`, zadanie bez zmiany znacznika;
  - scenariusz ze specyfikacji: blokada dodana w `incoming` i podzadanie odhaczone w `local` w tym samym zadaniu → obie zmiany w wyniku, `added: 1, updated: 0` dla lokalnej strony (blokada nowa);
  - zadanie usunięte w `local` (`deleted[t]=10`), w `incoming` z blokadą `updatedAt: 20` → zadanie wraca z blokadą;
  - zadanie usunięte w `local` (`deleted[t]=30`), w `incoming` wszystkie znaczniki ≤ 20 → zadania brak, `removed: 0` (już go nie było);
  - plik bez `updatedAt`/`deleted` scalony z danymi ze znacznikami → nic nie ginie, lokalne wygrywają remisy;
  - idempotencja: `mergeStates(m.state, incoming)` po `m = mergeStates(local, incoming)` → `added = updated = removed = 0` i `deepEqual` stanu;
  - zależność od zadania usuniętego przez nagrobek z `incoming` → usunięta z `dependencies`;
  - `projectName` pusta lokalnie → z `incoming`; niepusta → lokalna.
- [ ] **Step 2:** `TZ=Europe/Warsaw node --test tests/*.test.mjs` → FAIL (brak bloku).
- [ ] **Step 3:** Implementacja w `// <merge-core>` (bez odwołań do DOM i reszty skryptu).
- [ ] **Step 4:** Testy → PASS.
- [ ] **Step 5:** Commit `Add merge-core with tests and tests workflow`.

### Task 3: Podłączenie scalania w aplikacji, pusty start

**Files:** Modify: `app/index.html`

**Interfaces:** Consumes `stampChanges`, `mergeStates` z Task 2.

- [ ] **Step 1: `normalizeState`.**
  - Zachowuje `updatedAt` (liczba, brak → 0) na kamieniach, zadaniach, podzadaniach i blokadach.
  - Zachowuje `deleted` (obiekt liczb, brak → `{}`).
  - Kamienie normalizuje do `{ id, title, targetDate, updatedAt }`.
  - Brak `tasks`/`milestones` → `[]` zamiast danych startowych.
- [ ] **Step 2: Pusty start.**
  - Usunąć `buildSeedState`.
  - `loadState` bez zapisanych danych zwraca `normalizeState({})` (pusty harmonogram, `projectName` „Moja budowa”).
  - Pusty Kanban pokazuje zachętę „Dodaj pierwsze zadanie albo zaimportuj kopię z drugiego urządzenia”.
- [ ] **Step 3: `saveState`.**
  - Trzyma `lastSaved` (głęboka kopia) i robi `state = stampChanges(lastSaved, state, Date.now())` przed zapisem.
  - `lastSaved` ustawiane po `loadState` i po każdym zapisie.
- [ ] **Step 4: Import.**
  - Handler robi `const r = mergeStates(state, normalizeState(parsed))`, potem `state = r.state`, potem zapis z ustawieniem `lastSaved = r.state` **przed** `saveState`, żeby scalone znaczniki nie zostały nadpisane `now`.
  - Toast: `Zaimportowano: +${added} nowe, ${updated} zmienione, ${removed} usunięte.`, a gdy wszystkie są 0: `Import: bez zmian.`.
  - Błędny JSON zostawia dane bez zmian (jak dziś).
- [ ] **Step 5:** Usunąć przycisk `resetDemoBtn` i jego handler.
- [ ] **Step 6: Weryfikacja ręczna (Playwright, dwa konteksty przeglądarki jako dwa urządzenia).**
  - A: dodaj zadanie z podzadaniem, eksport.
  - B: import → zadanie jest. B: dodaj blokadę, eksport.
  - A: odhacz podzadanie, import → blokada i odhaczenie są.
  - Ponowny import tego samego pliku → „bez zmian”.
  - Stary `localStorage` (bez `updatedAt`) wczytany i odświeżony → brak nagrobków w zapisie.
- [ ] **Step 7:** Testy → PASS. Commit `Merge imports instead of replacing, start empty`.

### Task 4: Android — eksport, Wstecz, wersja, build APK

**Files:**
- Modify: `app/index.html`
- Create: `.github/workflows/build-apk.yml`

- [ ] **Step 1: Eksport.** Jeśli `Capacitor.Plugins.Filesystem` i `Share` istnieją: `writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' })`, potem `Share.share({ title: name, files: [uri] })`. W przeciwnym razie obecne pobieranie. Wzór: my-time `app/index.html` około linii 1950.
- [ ] **Step 2: Wstecz.** `Capacitor.Plugins.App.addListener('backButton', …)` zamyka po kolei: okno wyboru, panel zadania, menu Kopia. Gdy nic nie jest otwarte → `exitApp()`.
- [ ] **Step 3: Wersja.** `const APP_VERSION = 'dev';` i stopka w menu Kopia: `Wersja ${APP_VERSION}`.
- [ ] **Step 4: `build-apk.yml`.**
  - Kopia z my-time z podmianami:
    - `SERIES: '0.1'`;
    - `npx cap init "PlanBud" "pl.planbud.app" --web-dir=app`;
    - wtyczki `@capacitor/{core,cli,android,app,filesystem,share}@9`;
    - plik `PlanBud.apk`;
    - artefakt `PlanBud-test`.
  - Pomijamy podmianę `DEMO`.
- [ ] **Step 5: Sekret.**
  ```bash
  keytool -genkeypair -keystore debug.keystore -storetype PKCS12 -alias androiddebugkey -storepass android -keypass android -dname "CN=Android Debug,O=Android,C=US" -keyalg RSA -validity 10000
  base64 -w0 debug.keystore | gh secret set ANDROID_DEBUG_KEYSTORE -R michkam89/PlanBud
  ```
  Pliku keystore nie commitować. Kopię zapasową przenieść poza repo i poinformować o niej właściciela.
- [ ] **Step 6: Weryfikacja.**
  - Push gałęzi i `gh workflow run build-apk.yml --ref feature/android`.
  - Oczekiwane: zielony przebieg, artefakt `PlanBud-test`, brak wydania.
  - Właściciel instaluje APK na telefonie i sprawdza: tryb samolotowy (styl i font), Udostępnij kopię, Import, Wstecz.
- [ ] **Step 7:** Commit `Add Android build and native export`.

### Task 5: Telefon 390 px, dokumentacja, PR

**Files:** Modify: `app/index.html` (tylko jeśli coś nieużywalne), `CLAUDE.md`

- [ ] **Step 1: Przegląd ekranów.**
  - Playwright 390×780: Kanban, Gantt, Kamienie, panel zadania, menu Kopia.
  - Poprawić tylko elementy nieużywalne (ucięte przyciski, poziomy scroll całej strony poza Ganttem).
- [ ] **Step 2: `CLAUDE.md`.** Przepisać na wzór my-time:
  - struktura `app/`;
  - trzy wyjścia (APK, Pages i podglądy, PWA);
  - napisy podmieniane przez CI;
  - podgląd lokalny `python3 -m http.server 8000 -d app`;
  - nienaruszalne dane: `planbud_state_v1`, kształt stanu z `updatedAt` i `deleted`, app id i klucz podpisu;
  - testy.
- [ ] **Step 3: PR.**
  - `gh pr create` do `main`, opis po polsku z listą rzeczy do sprawdzenia na telefonie.
  - Po pierwszym zielonym `tests` dodać check `tests` jako wymagany w ochronie `main`.
- [ ] **Step 4:** Nie scalać. Scala właściciel (squash).
