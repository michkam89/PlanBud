# Bezpieczna edycja terminów

Jeden PR z gałęzi `fix/bezpieczna-edycja-terminow`, squash-merge. Pierwsza z trzech zmian po przeglądzie UX/UI (2: układ pod telefon, 3: odświeżenie wyglądu).

## Po co
Na telefonie łatwo dziś niechcący zmienić harmonogram i nie da się tego cofnąć: przewijanie Gantta palcem po pasku przesuwa daty, a „Wyrównaj terminy” jednym dotknięciem zmienia wiele zadań. Do tego drobne pułapki: Gantt po każdej zmianie wraca do „Dziś”, „+ Nowe zadanie” zostawia śmieciowe zadania, Escape zamyka naraz okno i panel.

## Cele
1. **Paski Gantta na dotyk się nie przeciągają.** Dotknięcie paska otwiera panel zadania; daty zmienia się polami Start/Koniec. Przewijanie palcem po paskach przewija oś czasu. Myszka na desktopie działa jak dziś (przesuwanie i uchwyty).
2. **„Wyrównaj terminy wg zależności” pyta przed zmianą.** Okno (istniejące `openChoiceModal`) z listą przesunięć, np. „Więźba dachowa: 10.12 → 12.12”, i przyciskami Anuluj / Przesuń. Gdy nic nie wymaga przesunięcia, toast jak dziś, bez okna. Dotyczy obu przycisków (kafel KPI i pasek Gantta).
3. **Gantt zachowuje przewinięcie** między renderami. Do „Dziś” skacze tylko przy pierwszym wejściu w widok i po zmianie skali.
4. **„+ Nowe zadanie”**: po otwarciu panelu tytuł ma fokus i jest zaznaczony. Zamknięcie panelu, gdy zadanie jest dokładnie takie, jak przy utworzeniu, usuwa je.
5. **Escape i Wstecz w Androidzie zamykają tylko wierzchnią warstwę**: okno, potem panel, potem menu Kopia. Jedna wspólna funkcja dla obu.
6. **Dostępność:** panel i okno mają `role="dialog"` i `aria-modal="true"`, stos toastów `aria-live="polite"`, po otwarciu panelu fokus przechodzi do niego.

## Poza zakresem
- Etykieta suwaka postępu, która się nie odświeża: zmiana 2 (przebudowa panelu).
- Pułapka fokusu w panelu i oknie, cele dotyku 44 px, układ pod telefon: zmiana 2.
- Toast z „Cofnij” i ogólny mechanizm cofania.

## Anty-cele
- Utrata lub zmiana danych użytkownika: bez zmian kształtu stanu, klucza `planbud_state_v1` i `merge-core`.
- Pogorszenie edycji myszką na desktopie.

## Ograniczenia
- Wszystko w `app/index.html`, bez nowych zależności i kroku budowania.
- Interfejs po polsku.
- Testy (`node --test`) obejmują tylko `merge-core` i muszą zostać zielone; zmiany UI sprawdzane ręcznie w przeglądarce na 390 px i 1440 px.

## Podejścia
**Przeciąganie pasków na dotyk** (wybrał użytkownik):
1. *(wybrane)* Na dotyk brak przeciągania; dotknięcie otwiera panel. Kilka linii, zero ryzyka.
2. Przeciąganie po długim przytrzymaniu: odrzucone, więcej kodu i konflikt z zaznaczaniem tekstu w Android WebView.

**Wyrównanie terminów** (wybrał użytkownik):
1. *(wybrane)* Okno z podglądem przesunięć przed zmianą, na istniejącym `openChoiceModal`.
2. Zmiana od razu i toast „Cofnij”: odrzucone, wymaga przebudowy toastów i pamiętania poprzedniego stanu.

Pozostałe cele mają jeden sensowny sposób.

## Zostawione wykonawcy
- Rozpoznanie dotyku: `pointerType` w `pointerdown` i CSS dla `(pointer: coarse)`, tak żeby przewijanie działało, a dotknięcie wciąż otwierało panel.
- Wyliczenie przesunięć na kopii zadań (bez mutowania stanu) i zastosowanie dopiero po „Przesuń”. Wiele linii w oknie wymaga `whitespace-pre-line` lub listy.
- Kryterium „nietknięte zadanie” w celu 4: porównanie z kopią zrobioną przy utworzeniu.
