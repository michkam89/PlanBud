# Bezpieczna edycja terminów: plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Na telefonie nie da się niechcący zmienić harmonogramu, a Gantt, nowe zadanie i zamykanie warstw zachowują się przewidywalnie.

**Architecture:** Wszystko w `app/index.html`. Wyliczenie przesunięć trafia do nowego bloku czystych funkcji `// <schedule-core>` (razem z istniejącymi narzędziami dat), testowanego w Node tak jak `merge-core`. Reszta to zmiany w obsłudze zdarzeń i renderowaniu, sprawdzane ręcznie w przeglądarce.

**Tech Stack:** HTML + inline JS, Tailwind Play (vendored), `node --test` (Node 22+, bez zależności).

**Spec:** `docs/superpowers/specs/2026-12-08-bezpieczna-edycja-terminow-design.md`

## Global Constraints
- Gałąź `fix/bezpieczna-edycja-terminow`, jeden PR do `main`, squash-merge; bez merge'a bez zgody właściciela.
- Bez zmian kształtu stanu, klucza `planbud_state_v1`, bloku `merge-core` i `const APP_VERSION = 'dev';`.
- Bez nowych zależności i kroku budowania.
- Interfejs po polsku.
- Testy: `TZ=Europe/Warsaw node --test tests/*.test.mjs` muszą być zielone po każdym zadaniu.
- Edycja myszką na desktopie (przesuwanie paska, uchwyty) działa jak dziś.

## Review Focus
1. **Zależności cykliczne w zaimportowanych danych** (import omija `wouldCreateCycle`): `planAlignment` kończy się bez wyjątku i nie przesuwa zadań w cyklu. Test w Task 1.
2. **Escape wciśnięty w trakcie pisania tytułu nowego zadania**: `change` jeszcze nie odpalił; wpisany tytuł ma zostać zapisany, a zadanie nie może zniknąć. Weryfikacja w Task 4.
3. **Laptop z ekranem dotykowym** (`pointer: fine`, dotyk palcem): dotknięcie paska nie zmienia dat, a przesuwanie palcem przewija oś. Weryfikacja w Task 3.
4. **Przeciągnięcie paska przed początek osi czasu** zmienia `minDate`; po renderze widok ma zostać na tych samych datach, a nie przeskoczyć o liczbę dodanych dni. Weryfikacja w Task 3.
5. **Wyrównanie przesuwające kilkanaście zadań na ekranie 390 px**: lista w oknie się przewija, przyciski Anuluj / Przesuń są widoczne bez przewijania strony. Weryfikacja w Task 2.

---

### Task 1: `planAlignment` w bloku `schedule-core`

**Files:**
- Modify: `app/index.html:278-309` (sekcja „NARZĘDZIA DATY” obejmuje `todayIso`, `parseIso`, `formatIso`, `addDays`, `diffDays`; owinąć ją znacznikami `// <schedule-core>` … `// </schedule-core>` i dopisać w środku `planAlignment`), `app/index.html:614-672` (`alignScheduleByDependencies`)
- Create: `tests/schedule.test.mjs`
- Modify: `CLAUDE.md` (zdanie o testach: obejmują bloki `merge-core` i `schedule-core`)

**Interfaces:**
- Produces: `planAlignment(tasks: Task[]) -> Array<{ id: string, startDate: string, endDate: string }>`: nowe daty tylko zadań, które trzeba przesunąć, w kolejności topologicznej. Nie mutuje wejścia. Reguły jak w obecnym `alignScheduleByDependencies`: minimalny start to `addDays(prev.endDate, 1)`, a dla punktu kontrolnego (`isMilestone`) `prev.endDate`; przesuwa tylko, gdy `startDate < minStart`; zachowuje długość (`diffDays(start, end)`), punkt kontrolny ma `endDate = startDate`; uwzględnia już przesunięte daty poprzedników (kaskada); pomija id zależności, których nie ma w `tasks`.

- [ ] **Step 1: Testy** w `tests/schedule.test.mjs`. Ekstrakcja bloku jak w `tests/merge.test.mjs`: regex `/\/\/ <schedule-core>([\s\S]*?)\/\/ <\/schedule-core>/`, `new Function(core + '; return { planAlignment, addDays };')()`. Przypadki:
  - brak konfliktów → `[]`;
  - `t1` 01–05.12, `t2` (dep `t1`) 03–06.12 → `[{ id: 't2', startDate: '2026-12-06', endDate: '2026-12-09' }]`;
  - kaskada: jak wyżej plus `t3` (dep `t2`) 08–08.12 → `t3` na `2026-12-10`–`2026-12-10`, kolejność `t2`, `t3`;
  - punkt kontrolny (`isMilestone`, dep `t1`) ze startem `2026-12-05` → bez przesunięcia; ze startem `2026-12-04` → `2026-12-05`–`2026-12-05`;
  - zależność od nieistniejącego id → ignorowana, `[]`;
  - cykl `a`↔`b` (dane z importu) → nie rzuca, zwraca tablicę bez `a` i `b`;
  - wejście niezmienione: `deepEqual(tasks, kopiaPrzed)`.
- [ ] **Step 2:** `TZ=Europe/Warsaw node --test tests/*.test.mjs` → FAIL („Brak bloku // <schedule-core>”).
- [ ] **Step 3:** Owinąć sekcję dat znacznikami i dopisać `planAlignment` (algorytm Kahna z obecnej funkcji, liczony na mapie kopii dat `{ startDate, endDate }`).
- [ ] **Step 4:** `alignScheduleByDependencies` korzysta z `planAlignment`: przypisuje daty z wyniku do zadań, potem `saveState`, `renderAll` i obecne toasty. Zachowanie jak dziś: wciąż bez okna, okno dochodzi w Task 2.
- [ ] **Step 5:** Testy → PASS (oba pliki).
- [ ] **Step 6:** Commit (razem ze specyfikacją i tym planem): `Wydziel planAlignment do schedule-core z testami`.

### Task 2: Okno z podglądem przed wyrównaniem terminów

**Files:** Modify: `app/index.html` (`#modalMessage` ok. :233, `alignScheduleByDependencies`)

**Interfaces:** Consumes `planAlignment` (Task 1), `openChoiceModal({ title, message, actions })`, `formatShortPl`.

- [ ] **Step 1:** `#modalMessage` dostaje `whitespace-pre-line max-h-[50vh] overflow-y-auto`.
- [ ] **Step 2:** `alignScheduleByDependencies()`:
  - `const shifts = planAlignment(state.tasks)`;
  - pusta lista → toast `Harmonogram nie wymagał przesunięć.` (`info`), bez okna;
  - inaczej `openChoiceModal` z tytułem `` `Przesunąć terminy dla ${n} ${n === 1 ? 'zadania' : 'zadań'}?` ``;
  - treść: jedna linia na zadanie, `` `${task.title}: ${formatShortPl(staryStart)}–${formatShortPl(staryKoniec)} → ${formatShortPl(nowyStart)}–${formatShortPl(nowyKoniec)}` ``;
  - akcje: `Anuluj` (bez zmian) i `Przesuń` (klasy jak przycisk „Usuń” w oknie usuwania, tylko `bg-[#181A1F] hover:bg-[#D95D1E]` zamiast czerwieni);
  - „Przesuń”: przypisuje daty, `saveState()`, `renderAll()`, toast `` `Wyrównano terminy dla ${n} ${n === 1 ? 'zadania' : 'zadań'}.` `` (`success`).
- [ ] **Step 3: Weryfikacja ręczna** (Playwright, dane z konfliktami jak w przeglądzie):
  - kafel KPI i pasek Gantta otwierają okno z listą; „Anuluj” nie zmienia `localStorage`;
  - „Przesuń” zmienia daty i zeruje licznik konfliktów;
  - 15 konfliktów na 390×844: lista się przewija, oba przyciski widoczne (Review Focus 5).
- [ ] **Step 4:** Testy → PASS. Commit: `Pytaj przed wyrównaniem terminów`.

### Task 3: Gantt: brak przeciągania palcem, zachowane przewinięcie

**Files:** Modify: `app/index.html` (CSS `.gantt-handle` / `.gantt-bar` :65-71, `renderGantt`, `attachGanttDrag`, obsługa `.view-tab` i `.gantt-scale-btn`)

**Interfaces:**
- Produces: zmienna modułu `let ganttScroll = null` (`{ left: number, minDate: string } | null`); `null` oznacza „przewiń do Dziś”.

- [ ] **Step 1: Dotyk.**
  - Usunąć `touch-action: none` z `.gantt-bar` i `.gantt-handle` (dla myszy `touch-action` nie ma znaczenia).
  - W `pointerdown`: `if (e.pointerType !== 'mouse') return;`.
- [ ] **Step 2: Otwieranie panelu.**
  - Panel otwiera `click` na pasku (każdy rodzaj wskaźnika). Gdy `pointerup` kończy przeciąganie myszą, ustawić flagę, która każe zignorować następny `click`.
  - Z `pointerup` usunąć `openTaskDrawer`.
- [ ] **Step 3: Przewinięcie.**
  - Listener `scroll` na `rightScroll` zapisuje `ganttScroll = { left: rightScroll.scrollLeft, minDate }`.
  - Na końcu `renderGantt`: jeśli `ganttScroll` jest ustawione, `scrollLeft = ganttScroll.left + diffDays(minDate, ganttScroll.minDate) * pxPerDay`, co kompensuje przesunięcie początku osi (Review Focus 4). W przeciwnym razie przewinięcie do Dziś jak dziś.
  - `ganttScroll = null` przy kliknięciu przycisku skali i przy przełączeniu na widok Gantt z innego widoku.
- [ ] **Step 4: Weryfikacja ręczna.**
  - 1440 px: przeciągnięcie paska i uchwytów myszą działa; po upuszczeniu widok zostaje na miejscu; przeciągnięcie paska przed najwcześniejszą datę nie przesuwa widoku (Review Focus 4); klik bez ruchu otwiera panel dokładnie raz.
  - 390 px w kontekście `hasTouch: true`: `getComputedStyle(bar).touchAction === 'auto'`; sekwencja `pointerdown` / `pointermove` (+100 px) / `pointerup` z `pointerType: 'touch'` nie zmienia dat w `localStorage`; `page.touchscreen.tap` na pasku otwiera panel (Review Focus 3).
  - Zmiana skali i powrót z Kanbanu przewijają do Dziś.
- [ ] **Step 5:** Testy → PASS. Commit: `Gantt: bez przeciągania palcem, zachowane przewinięcie`.

### Task 4: Nowe zadanie jako szkic

**Files:** Modify: `app/index.html` (handler `#newTaskBtn` :2101, `closeTaskDrawer` :1710)

**Interfaces:**
- Produces: zmienna modułu `let draftTask = null` (`{ id: string, json: string } | null`).

- [ ] **Step 1:** Handler `#newTaskBtn`:
  - po `createTask` i `openTaskDrawer` ustawia `draftTask = { id, json: JSON.stringify(task) }`;
  - zaznacza tytuł: `#editTitle` dostaje `focus()` i `select()`.
- [ ] **Step 2:** `closeTaskDrawer()`:
  - **najpierw**, jeśli `document.activeElement` jest w `#taskDrawer`, robi mu `blur()`. Synchroniczny `change` zapisuje wtedy wpisany tekst (Review Focus 2);
  - potem, jeśli `draftTask` istnieje, a zadanie o tym id wciąż jest i `JSON.stringify(task) === draftTask.json`, usuwa je ze `state.tasks`, robi `saveState()` i `renderAll()`, bez toastu;
  - na końcu zawsze `draftTask = null`.
- [ ] **Step 3: Weryfikacja ręczna.**
  - „+ Nowe zadanie”, zamknięcie X / tłem / Escape bez zmian → zadania nie ma.
  - Wpisanie tytułu i natychmiastowy Escape (bez Tab) → zadanie zostaje z nowym tytułem.
  - Zmiana samego statusu → zostaje.
  - Otwarcie istniejącego zadania i zamknięcie bez zmian → zostaje.
- [ ] **Step 4:** Testy → PASS. Commit: `Nowe zadanie bez zmian znika po zamknięciu panelu`.

### Task 5: Zamykanie wierzchniej warstwy i dostępność

**Files:** Modify: `app/index.html` (`#taskDrawer` :209, okno :229-237, `#toastStack` :240, `openTaskDrawer`, handler `keydown` :2224, `backButton` :2180)

**Interfaces:**
- Produces: `closeTopLayer() -> boolean`. Zamyka pierwszą otwartą warstwę w kolejności: okno wyboru, panel zadania (przez `closeTaskDrawer`), menu Kopia. Zwraca `false`, gdy nic nie było otwarte.

- [ ] **Step 1:** `closeTopLayer` zastępuje logikę w `keydown` (Escape) i `backButton`: `if (!closeTopLayer()) capApp.exitApp()`.
- [ ] **Step 2:** Atrybuty:
  - `#taskDrawer`: `role="dialog" aria-modal="true" tabindex="-1"`;
  - wewnętrzny kontener okna: `role="dialog" aria-modal="true" aria-labelledby="modalTitle"`;
  - `#toastStack`: `aria-live="polite"`.
- [ ] **Step 3:** `openTaskDrawer` robi `taskDrawer.focus({ preventScroll: true })`. Handler nowego zadania z Task 4 przenosi potem fokus na tytuł.
- [ ] **Step 4: Weryfikacja ręczna.**
  - Panel otwarty + okno „Usunąć zadanie?” → Escape zamyka tylko okno, drugi Escape zamyka panel.
  - Menu Kopia otwarte → Escape je zamyka.
  - Po otwarciu panelu `document.activeElement === taskDrawer`.
  - Toast ma przodka z `aria-live`.
- [ ] **Step 5:** Testy → PASS. Commit: `Escape i Wstecz zamykają tylko wierzchnią warstwę; role dialog`.

### Task 6: Zamknięcie

- [ ] **Step 1:** Pełny przegląd ręczny 390 px i 1440 px: Kanban, Gantt, Kamienie, panel, import i eksport bez błędów w konsoli.
- [ ] **Step 2:** Za zgodą właściciela: `git push -u origin fix/bezpieczna-edycja-terminow` i PR do `main` z opisem celów 1–6 ze specyfikacji oraz prośbą o sprawdzenie Gantta palcem na telefonie przez podgląd PR.
