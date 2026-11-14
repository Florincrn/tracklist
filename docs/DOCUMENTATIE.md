# Tracklist - documentație

Aplicație web personală care rulează doar pe PC-ul tău. Adună într-un singur loc taskurile zilnice, finanțele, un timer de lucru, obiceiurile și planificarea de content video. Toate datele stau local, într-un singur fișier SQLite.

---

## 1. Pornire

| Ce | Cum |
|---|---|
| Pornire normală | Dublu-click pe `start.bat`. Se deschide singur browserul la `http://localhost:4321`. |
| Oprire | Închizi fereastra neagră (consola) deschisă de `start.bat`. |
| Din terminal | `npm start` |
| Cerințe | Node.js 22.13+ (testat pe Node 24). Nu e nevoie de `npm install` pentru a rula aplicația. |
| Teste | `npm install` (o singură dată, instalează `puppeteer-core`), apoi `npm test`. Folosește Chrome-ul instalat. |

Dacă aplicația rulează deja, `start.bat` doar deschide browserul.

---

## 2. Funcționalități

**Azi (dashboard)** - taskurile zilei, taskurile rămase din zilele trecute (cu „Mută toate pe azi”), timpul lucrat azi, câți bani îți rămân luna asta, videoclipurile programate azi, bife rapide pentru obiceiuri, alerte de buget (de la 80%) și progresul obiectivelor.

**Tasks** - adăugare rapidă cu Enter. Fiecare task are prioritate (mare/medie/mică), dată limită, etichetă, subtaskuri și repetare (zilnic/săptămânal). Când bifezi un task recurent se creează automat următoarea apariție. Filtre: Active, Azi, Întârziate, Fără dată, Făcute, plus filtru pe etichetă. Butonul play pornește timerul pe acel task.

**Finance** (doar RON) - venituri și cheltuieli pe categorii. Afișează:
- soldul lunii („Îți rămâne”)
- tranzacțiile recente
- cheltuielile pe categorii, cu donut și filtrele Luna asta / Luna trecută / Total
- istoricul soldului pe 12 luni

Mai are:
- buget lunar pe categorie (click pe o categorie ca să-l setezi)
- obiective de economisire
- tranzacții recurente lunare, generate automat; dacă aplicația n-a fost deschisă o lună, luna lipsă se recuperează la următoarea pornire

Categoriile noi se creează direct din formularul de cheltuială.

**Timer** - Pomodoro (durate configurabile, pauză lungă după N sesiuni) și cronometru liber.
- Timerul poate fi legat de un task.
- Bara de jos e vizibilă pe toate paginile și supraviețuiește unui refresh.
- La finalul unei sesiuni primești un sunet și o notificare.
- Pagina arată sesiunile de azi și un grafic pe ultimele 7 zile.
- Sesiunile sub 30 de secunde nu se salvează.

**Mod Focus** - ecran complet cu taskul curent, timerul mare și subtaskurile bifabile. Se deschide din bara de jos sau din pagina Timer. Esc închide, Space pornește sau pune pauză.

**Obiceiuri** - grilă cu ultimele 14 zile, click pe o celulă ca s-o bifezi și contor de zile la rând.

**Content** (TikTok / Instagram Reels):
- **Board** cu 5 coloane: Idee, Script scris, Filmat, Editat, Postat. Cardurile se mută prin drag & drop.
- **Editor de video:** titlu, hook, script (cu numărătoare de cuvinte și timp estimat de citit), caption + hashtaguri, notițe, platformă, dată, durată și checklist de producție. Salvează automat la 1,2 s după ce te oprești din scris; Ctrl+S salvează imediat.
- **Calendar lunar:** tragi o idee pe o zi sau înapoi în lista „Idei neprogramate”. Click pe o zi goală te lasă să programezi o idee sau să creezi una nouă.

**Raport săptămânal** - pentru săptămâna aleasă: taskuri făcute, timp pe zile și pe taskuri, bilanț financiar, cheltuieli pe categorii, procentul de obiceiuri bifate și videoclipurile postate.

**Setări:**
- duratele Pomodoro
- notificări
- categorii și bugete
- backup-uri
- **Date:** Export/Import JSON, golire pe module, resetare totală (cere să scrii `RESET`)

---

## 3. Backup și restaurare

- **Backup zilnic automat:** la pornire și verificat din oră în oră. Fișierele sunt `data/backups/tracklist-AAAA-LL-ZZ.db` și se păstrează ultimele 7.
- **Backup de siguranță:** se face automat înainte de orice golire sau import, ca `tracklist-AAAA-LL-ZZ_HHMMSS_inainte-....db`. Se păstrează ultimele 10.
- **Restaurare dintr-un backup `.db`:** oprește aplicația, copiază fișierul peste `data/tracklist.db` (șterge și `tracklist.db-wal` / `-shm` dacă există), apoi pornește din nou.
- **Restaurare dintr-un export JSON:** Setări → Date → Importă JSON.

---

## 4. Arhitectură

```
Browser (HTML/CSS/JS, module ES, fără build)
   │  fetch JSON
   ▼
src/server.js  (http nativ Node, doar 127.0.0.1)
   │
   ▼
data/tracklist.db  (SQLite prin node:sqlite, mod WAL)
```

- **Zero dependențe la rulare.** Serverul folosește doar module Node incluse (`http`, `fs`, `node:sqlite`). Fontul (Plus Jakarta Sans) și iconițele (Phosphor) sunt salvate local în `public/vendor/`, deci aplicația merge offline.
- **Fluxul datelor.** Clientul încarcă toată starea o dată (`GET /api/state`) și o ține în `S.data`. Fiecare modificare apelează API-ul, reîncarcă starea și redesenează pagina curentă. Pentru volumul unei aplicații personale e simplu și suficient de rapid.
- **Calculele se fac în client:** totaluri, grafice, serii de zile, raport. Serverul validează și salvează.
- **Securitate locală:**
  - serverul ascultă doar pe `127.0.0.1`
  - cererile care modifică date dintr-o altă origine primesc 403
  - un Host diferit de `localhost`/`127.0.0.1` primește 421 (protecție DNS rebinding)
  - fișierele statice sunt protejate de path traversal
  - tot textul afișat trece prin `esc()` (fără XSS)

---

## 5. Harta fișierelor

| Fișier | Rol |
|---|---|
| `start.bat` | Pornire cu dublu-click. Verifică dacă Node există. |
| `src/server.js` | Server HTTP: rutare API, validare câmpuri (`FIELDS` + `coerce`), CRUD generic, logica de recurență a taskurilor, fișiere statice, protecții. |
| `src/db.js` | Schema SQLite, migrări, categorii implicite (`seed`), helperi de dată, generarea tranzacțiilor recurente (`runRecurring`). |
| `src/backup.js` | Backup zilnic și de siguranță prin `VACUUM INTO`, cu rotație. |
| `src/data.js` | Export/import JSON (într-o tranzacție) și golire pe module. |
| `public/index.html` | Scheletul paginii: sidebar, zona de pagină, bara timer, modal, toast-uri. |
| `public/css/app.css` | Tot stilul: tokeni de culoare (temă dark), componente, responsive, reduced-motion. |
| `public/js/app.js` | Router pe hash (`#/pagina/param`), sidebar, pornire, reîncărcare la schimbarea zilei. |
| `public/js/core.js` | Starea globală `S`, `api`/`mutate`/`refresh`, formatare (RON, date, durate), modal, confirmare, toast. |
| `public/js/timer.js` | Motorul timerului (stare în localStorage, sincronizat între tab-uri), bara de jos, sunet și notificări. |
| `public/js/focus.js` | Overlay-ul Mod Focus. |
| `public/js/charts.js` | Grafice SVG proprii: donut și grafic de arie cu curbă monotonă. |
| `public/js/finance-data.js` | Calcule financiare comune (totaluri, pe categorii, istoric, alerte buget), modalul de tranzacție, câmpul de categorie nouă. |
| `public/js/pages/*.js` | Câte un fișier pe pagină: `today`, `tasks`, `finance`, `timer`, `habits`, `content`, `content-calendar`, `report`, `settings`. |
| `tests/e2e/*.test.mjs` | Teste end-to-end în Chrome headless, câte unul pe zonă. |
| `tests/run-all.mjs` | Rulează toate suitele (`npm test`). |

**Convenția pentru pagini.** Fiecare modul din `pages/` exportă `render(param)`, care întoarce HTML, și `bind(root, param)`, care atașează evenimentele. Router-ul creează un container nou la fiecare randare, deci listenerii nu se acumulează. Acțiunile se recunosc prin atribute `data-act`, `data-id` și altele, prin delegare de evenimente.

---

## 6. Modelul de date (SQLite)

| Tabel | Câmpuri principale |
|---|---|
| `tasks` | `title`, `done`, `priority` (0-2), `due`, `label`, `parent_id` (subtask), `recurrence` (none/daily/weekly), `completed_at`, `spawned` |
| `time_entries` | `task_id`, `kind` (focus/stopwatch), `seconds`, `day` |
| `categories` | `name` (unic), `budget` |
| `transactions` | `type` (income/expense), `amount` > 0, `category_id`, `note`, `date`, `recurring_id` |
| `recurring` | `type`, `amount`, `category_id`, `note`, `day` (1-31), `last_month` |
| `goals` | `name`, `target`, `saved` |
| `videos` | `title`, `hook`, `script`, `status`, `platform`, `caption`, `duration`, `notes`, `date`, `ck_film/edit/thumb/caption` |
| `habits` / `habit_logs` | `name` / (`habit_id`, `day`) |
| `settings` | `key`, `value` (doar `pomo_focus`, `pomo_break`, `pomo_long`, `pomo_every`) |

Datele se salvează ca text `AAAA-LL-ZZ`, în ora locală. Sumele se rotunjesc la 2 zecimale.

---

## 7. API

Toate rutele întorc JSON. Erorile au forma `{ "error": "mesaj" }` și coduri 400/403/404/409/413/421.

| Metodă | Rută | Ce face |
|---|---|---|
| GET | `/api/state` | Toată starea, inclusiv `today`. Generează întâi recurențele scadente. |
| POST | `/api/{tabel}` | Creează un rând. Tabele: `tasks`, `time_entries`, `categories`, `transactions`, `recurring`, `goals`, `videos`, `habits`. |
| PATCH | `/api/{tabel}/{id}` | Modificare parțială. |
| DELETE | `/api/{tabel}/{id}` | Ștergere. |
| POST | `/api/habit_logs/toggle` | `{habit_id, day}`: bifează sau debifează o zi. |
| PUT | `/api/settings` | Setările Pomodoro (numere întregi, cu limite). |
| GET / POST | `/api/backups` | Listează backup-urile / creează unul acum. |
| GET | `/api/export` | Export JSON complet. |
| POST | `/api/import` | Înlocuiește toate datele, cu backup înainte. Totul sau nimic. |
| POST | `/api/wipe` | `{module}`: `tasks`, `timer`, `finance`, `content`, `habits`, `all`. Face backup înainte. |

**Validare.** Fiecare câmp are o regulă în `FIELDS` din `src/server.js`:
- `str`: text
- `int`: număr întreg
- `posint`: întreg mai mare ca 0
- `day`: zi din lună, 1-31
- `pos`: sumă mai mare ca 0
- `nneg`: valoare care nu poate fi negativă
- `date`: dată calendaristică reală
- `enum:a,b`: una din valorile listate
- `bool`: da/nu

Sufixul `!` marchează un câmp obligatoriu, iar `?` un câmp care poate rămâne gol.

---

## 8. Cum extinzi aplicația

**O pagină nouă:**
1. Creezi `public/js/pages/x.js` cu `render` și `bind`.
2. O adaugi în `ROUTES` din `app.js`, cu iconiță Phosphor.

**Un tabel nou:**
1. `CREATE TABLE` în `SCHEMA` din `src/db.js`.
2. Regulile de câmpuri în `FIELDS` din `server.js`.
3. Interogarea în `state()`.
4. Tabelul în `TABLES` și, opțional, în `MODULES` din `src/data.js`, ca să intre în export și golire.

**O coloană nouă într-un tabel existent:** o migrare în `open()` din `db.js`, după modelul coloanei `spawned`.

---

## 9. Teste

`npm test` rulează toate suitele din `tests/e2e/`: 94 de pași, toți trec. Fiecare suită pornește propriul server, pe port separat și cu o bază de date temporară goală, deci datele tale reale nu sunt atinse. Dacă portul unei suite e ocupat, testul se oprește cu un mesaj clar, ca să nu vorbească din greșeală cu alt server.

| Suită | Acoperă |
|---|---|
| `smoke` | Încărcarea aplicației, fără erori în consolă. |
| `tasks` | Taskuri, subtaskuri, recurență, filtre, rollover, timer, Pomodoro, Mod Focus. |
| `finance` | Tranzacții, categorii, bugete, obiective, recurente, grafice, setări, backup, securitatea API-ului. |
| `content` | Board, editor cu autosave, calendar, obiceiuri, raport săptămânal. |
| `data-api` | Export, import, golire pe module, resetare. |
