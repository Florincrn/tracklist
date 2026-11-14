# Personal Tracklist

**Organizatorul tău personal, care rulează doar pe calculatorul tău.**

Tracklist adună într-o singură aplicație taskurile zilnice, finanțele, un timer de lucru (Pomodoro), obiceiurile și planificarea de content video. Fără cont, fără cloud, fără abonament: toate datele stau local, într-un singur fișier pe PC-ul tău.

![Pagina Azi](docs/screenshots/azi.png)

---

## De ce Tracklist?

- **100% local și privat.** Datele nu pleacă niciodată de pe calculatorul tău.
- **Merge offline.** Fonturile și iconițele sunt incluse, nu e nevoie de internet.
- **Zero instalări complicate.** Ai nevoie doar de Node.js. Dublu-click pe `start.bat` și gata.
- **Totul în limba română**, cu sume în RON.
- **Backup automat zilnic**, ca să nu pierzi nimic.

---

## Instalare (Windows)

1. Instalează **Node.js 22.13 sau mai nou** de pe [nodejs.org](https://nodejs.org) (varianta LTS e perfectă).
2. Descarcă proiectul: butonul verde **Code → Download ZIP** de pe pagina GitHub, apoi dezarhivează-l.
   Sau, dacă folosești git:
   ```bash
   git clone https://github.com/Florincrn/tracklist.git
   ```
3. Intră în folder și dă **dublu-click pe `start.bat`**.
4. Se deschide automat browserul la `http://localhost:4321`. Gata!

Ca să oprești aplicația, închide fereastra neagră (consola) deschisă de `start.bat`.

> Pe macOS / Linux: deschide un terminal în folderul proiectului și rulează `npm start`.

Nu e nevoie de `npm install` ca să folosești aplicația.

---

## Ce poți face

### Azi: dashboard-ul zilei
Pagina de start îți arată dintr-o privire tot ce contează azi:
- taskurile de azi (și cele rămase din zilele trecute, cu butonul „Mută toate pe azi”)
- cât timp ai lucrat azi
- câți bani îți mai rămân luna asta
- videoclipurile programate azi, bife rapide pentru obiceiuri
- alerte de buget și progresul obiectivelor

Poți adăuga un task direct din câmpul „Ce mai ai de făcut azi?”.

### Tasks
- Adăugare rapidă cu **Enter**.
- Fiecare task are **prioritate** (mare / medie / mică), **dată limită**, **etichetă**, **subtaskuri** și **repetare** (zilnic / săptămânal).
- Când bifezi un task recurent, următorul se creează automat.
- Filtre: Active, Azi, Întârziate, Fără dată, Făcute, plus filtru pe etichetă.
- Butonul **▶ play** de lângă un task pornește timerul pe el.

### Finance

![Finance](docs/screenshots/finance.png)

- Adaugi **venituri** și **cheltuieli** pe categorii (butoanele din dreapta sus).
- Vezi soldul lunii („Îți rămâne luna asta”), tranzacțiile recente și cheltuielile pe categorii într-un grafic donut (Luna asta / Luna trecută / Total).
- **Istoricul soldului** pe ultimele 12 luni.
- **Buget lunar pe categorie**: dă click pe o categorie ca să-l setezi. Primești alertă de la 80%.
- **Obiective de economisire** (ex. „Laptop nou: 0 din 400 RON”).
- **Tranzacții recurente** lunare (chirie, abonamente), generate automat.
- Categoriile noi se creează direct din formularul de cheltuială.

### Timer
- **Pomodoro** cu durate configurabile (pauză lungă după un număr de sesiuni) sau **cronometru liber**.
- Timerul poate fi legat de un task, iar timpul se adună pe acel task.
- **Bara de timer de jos** e vizibilă pe toate paginile și supraviețuiește unui refresh.
- La final primești un sunet și o notificare.
- Grafic cu timpul lucrat în ultimele 7 zile.

**Mod Focus**: ecran complet cu taskul curent, timerul mare și subtaskurile de bifat. Se deschide din bara de jos (iconița de ecran complet). **Space** pornește/pune pauză, **Esc** închide.

### Obiceiuri
O grilă cu ultimele 14 zile: dai click pe o zi ca s-o bifezi și vezi câte zile la rând ai ținut obiceiul.

### Content (TikTok / Instagram Reels)

![Content](docs/screenshots/content.png)

- **Board** cu 5 coloane: Idee → Script scris → Filmat → Editat → Postat. Muți cardurile prin **drag & drop**.
- **Editor de video**: titlu, hook, script (cu număr de cuvinte și timp estimat de citit), caption + hashtaguri, notițe, platformă, dată și checklist de producție. Se salvează automat; **Ctrl+S** salvează imediat.
- **Calendar lunar**: tragi o idee pe o zi ca s-o programezi.

### Raport săptămânal
Pentru orice săptămână: taskuri făcute, timp lucrat pe zile și pe taskuri, bilanț financiar, cheltuieli pe categorii, procentul de obiceiuri bifate și videoclipurile postate.

### Setări
Durate Pomodoro, notificări, categorii și bugete, backup-uri, **Export / Import JSON**, golire pe module și resetare totală.

---

## Datele tale și backup

- Toate datele sunt în `data/tracklist.db` (creat automat la prima pornire).
- **Backup automat zilnic** în `data/backups/` (se păstrează ultimele 7).
- Înainte de orice golire sau import se face automat un backup de siguranță.
- Ca să muți datele pe alt calculator: **Setări → Date → Exportă JSON**, apoi **Importă JSON** pe celălalt.

---

## Pentru dezvoltatori

- Frontend: HTML/CSS/JavaScript simplu (module ES, fără build).
- Backend: server HTTP nativ Node + SQLite (`node:sqlite`). **Zero dependențe la rulare.**
- Serverul ascultă doar pe `127.0.0.1` (nu e accesibil din rețea).
- Teste end-to-end: `npm install`, apoi `npm test` (folosesc Chrome-ul instalat pe sistem).

Documentația tehnică completă: [docs/DOCUMENTATIE.md](docs/DOCUMENTATIE.md).
