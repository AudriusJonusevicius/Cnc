# CNC Programos Analizatoriaus Projekto Būsena (PROJECT_STATE)

* **Atnaujinimo data:** 2026-12-02
* **Būsena:** Visos suplanuotos funkcijos (įskaitant ID-009, ID-010, failų įkėlimą, saugų išsaugojimą į USB, Dark Slate dizainą ir kelių programų darbo stalą) įdiegtos ir patikrintos (12/12 + 8/8 + 8/8 + 8/8 testų praėjo); projektas veikia GitHub ir Vercel.

---

## 1. Dabartinė Architektūra ir Įdiegtos Funkcijos

* **Pagrindinis failas:** [`public/index.html`](file:///d:/_app/ai/cnc/public/index.html) – kliento pusės (HTML / Vanilla JS / CSS) vieno puslapio aplikacija Fanuc ir Haas CNC programų analizei bei redagavimui.
* **G-kodo analizė:**
  - Atpažįsta įrankių numerius (`T`), komentarus, Z gylius, `G43 H...` ilgio kompensacijas ir `G41/G42 D...` spindulio kompensacijas.
  - Saugus komentarų filtravimas per `replaceOutsideComments` ir `stripComments`.
  - Laikina seanso istorija (iki 6 programų vienoje eilėje).
* **Įrankių parametrų sinchronizavimas:**
  - Vartotojui pakeitus `T`, automatiškai sinchronizuojami `H` ir `D` registrai (su kompaktiško formato palaikymu, pvz., `G43H1Z3.`).
  - Dinaminis DOM indikatorius `renderHBadge`.
* **G55 Įrankių Operacijų Dubliavimas (Dviejų Plokštumų CNC Apdirbimas):**
  - Mygtukas **„Pridėti G55 ir kopijuoti“** patalpintas po „Kopijuoti redaguotą kodą“.
  - Nuoseklus įrankių dubliavimas poromis: `Tool 1 (G54) ➔ Tool 1 (G55) ➔ Tool 2 (G54) ➔ Tool 2 (G55)...`.
  - Tikslus `G54` ir `G054` pakeitimas į `G55` (su griežta `G54.1` apsauga).
  - Paskutiniame G54 bloke pašalinamas stalo judesys (`G28 Y0.` / `G28 X0. Y0. A0.`), išsaugomas `G91 G28 Z0. M09` ir pakeičiama `M30` į `M01`.
  - G55 bloke pridedama `(G55)` žyma atskiruose skliaustuose, išlaikomas `T... M6` saugiam restartui, o paskutinio įrankio gale išlaikomas `G28  Y0. `, `M30` ir `%`.
  - Tiesioginis nukopijavimas į iškarpinę su informatyvia žinute `Nukopijuota su G55! (Dubliuota įrankių: X)`.

---

## 2. Paskutiniai Pakeitimai Šioje Sesijoje

1. **Dizainas ir RFC:**
   - Parengtas ir patvirtintas [`docs/designs/cnc_g55_duplication.md`](file:///d:/_app/ai/cnc/docs/designs/cnc_g55_duplication.md) (`Status: Approved`).
   - Atnaujintas [`docs/designs/SITEMAP.md`](file:///d:/_app/ai/cnc/docs/designs/SITEMAP.md).
   - Užbaigtas pilnas EGM peržiūros ciklas: [`zoom_out_report.md`](file:///d:/_app/ai/cnc/zoom_out_report.md), [`comprehension_report.md`](file:///d:/_app/ai/cnc/comprehension_report.md), [`critic_report.md`](file:///d:/_app/ai/cnc/critic_report.md), [`intermediate_zoom_out_report.md`](file:///d:/_app/ai/cnc/intermediate_zoom_out_report.md), [`implementation_readiness_report.md`](file:///d:/_app/ai/cnc/implementation_readiness_report.md) ir [`consolidated_review_report.md`](file:///d:/_app/ai/cnc/consolidated_review_report.md).
2. **Kodo modifikacijos [`cnc_analize.html`](file:///d:/_app/ai/cnc/cnc_analize.html):**
   - CSS: `.results-buttons` pakeistas į vertikalų stulpelį su `gap: 8px` ir `margin-right: 0` mygtukams.
   - HTML: Pridėtas mygtukas `<button id="copyG55Btn" onclick="copyG55CncProgram()">Pridėti G55 ir kopijuoti</button>`.
   - JS:
     - `showCopyFeedback(text, isError)` – unifikuotas grįžtamojo ryšio pagalbininkas su laikmačių valymu.
     - `getUpdatedLinesBase()` – sukuria kloną `[...originalCncLines]` ir pritaiko visus redaguotus T, H, D parametrus.
     - `generateNewCncProgram()` – naudoja bendrą `getUpdatedLinesBase()`.
     - `segmentCncProgram(lines)` – surikiuoja įrankius pagal `lineNumber`, atskiria antraštę, komentarus virš `T`, įrankių blokus ir poraštę po `M30`.
     - `generateG55CncProgram()` – saugiai patikrina `hasG54` ir `hasG55`, dubliuoja įrankių poras, valdo `M30 -> M01` bei stalo judesį, paleidžia per `applyProgramOutputRules`.
     - `copyG55CncProgram()` – apgaubta `try...catch`, kopijuoja į iškarpinę ir atvaizduoja rezultatą.
3. **Verifikacija:**
   - Sukurtas testų rinkinys [`scratch/test_g55_sync.js`](file:///d:/_app/ai/cnc/scratch/test_g55_sync.js): 12/12 testų sėkmingai praėjo (apima standartinius, ribinius, klaidų ir realaus cecho failo `doc/T4030101011_1OP.NC` 16 įrankių testus).
4. **Paruošimas GitHub (`AudriusJonusevicius/cnc`) ir Vercel diegimui:**
   - Pagrindinis failas perkeltas į [`public/index.html`](file:///d:/_app/ai/cnc/public/index.html).
   - Sukurtas [`vercel.json`](file:///d:/_app/ai/cnc/vercel.json) (`framework: null`, `outputDirectory: "public"`, `cleanUrls: true`).
   - Sukurtas [`.gitignore`](file:///d:/_app/ai/cnc/.gitignore) (išskiria `doc/`, `*kopija*.html`, tarpines EGM ataskaitas ir aplinkos failus).
   - Sukurtas [`README.md`](file:///d:/_app/ai/cnc/README.md) ir atnaujintas [`scratch/test_g55_sync.js`](file:///d:/_app/ai/cnc/scratch/test_g55_sync.js) kelias į `../public/index.html` su `fs.existsSync` apsauga TC-11 teste.
5. **Mobiliosios piktogramos, Favicon ir PWA Manifest:**
   - Pridėti failai aplanke `public/`: [`apple-touch-icon.png`](file:///d:/_app/ai/cnc/public/apple-touch-icon.png) (180×180), [`icon-192.png`](file:///d:/_app/ai/cnc/public/icon-192.png) (192×192), [`icon-512.png`](file:///d:/_app/ai/cnc/public/icon-512.png) (512×512), [`favicon-32x32.png`](file:///d:/_app/ai/cnc/public/favicon-32x32.png) (32×32), [`favicon.svg`](file:///d:/_app/ai/cnc/public/favicon.svg) ir [`manifest.webmanifest`](file:///d:/_app/ai/cnc/public/manifest.webmanifest).
   - Atnaujinta [`public/index.html`](file:///d:/_app/ai/cnc/public/index.html) `<head>` sekcija (`apple-touch-icon`, `manifest`, `icon`, `theme-color`, `apple-mobile-web-app-*`).
6. **Grąžtų S/F/Q kontrolė (ID-009) ir įrankio ištrynimas (ID-010) ([`public/index.html`](file:///d:/_app/ai/cnc/public/index.html)):**
   - Pridėtas medžiagų pasirinkimas (`Aliuminis`, `Plienas` pagal GARANT 114150 ir `Nerūdijantis plienas / INOX` pagal GARANT 114400) su automatiniu `(MATERIAL ...)` atpažinimu iš programos antraštės.
   - `G73` ir `G83` gręžimo ciklų aptikimas, diametro ištraukimas iš antraštės (`TOOL DIA.`) arba komentarų (su rankiniu pataisymo laukeliu), nuokrypių (>15 %) įspėjimas ir vieno paspaudimo `S`, `F`, `Q` pakeitimas (įskaitant `Pataisyti visus grąžtus` mygtuką).
   - Kiekvienam įrankiui pridėtas raudonas ištrynimo mygtukas `✕` (`toggleDeleteTool`) ir `Atstatyti`; šalinant paskutinį įrankį, `getActiveProgramSegments` saugiai perkelia `G28 Y0.` ir `M30` į naują paskutinį įrankį. Veikia tiek įprastam kopijavimui, tiek G55 dubliavimui.
   - Sukurtas ir patikrintas naujas testų rinkinys [`scratch/test_drill_and_delete.js`](file:///d:/_app/ai/cnc/scratch/test_drill_and_delete.js) (8/8 testų praėjo) bei pakartotinai patikrintas [`scratch/test_g55_sync.js`](file:///d:/_app/ai/cnc/scratch/test_g55_sync.js) (12/12 praėjo).
7. **Saugus failų įkėlimas (tik skaitymui) ir išsaugojimas į USB:**
   - Atnaujintas [`public/manifest.webmanifest`](file:///d:/_app/ai/cnc/public/manifest.webmanifest) su `file_handlers` (`.nc`, `.cnc`, `.tap`) ir sukurtas Network-First Service Worker [`public/sw.js`](file:///d:/_app/ai/cnc/public/sw.js), kad Windows 11 aplinkoje veiktų PWA diegimas ir *Open with → CNC Analizė*.
   - [`public/index.html`](file:///d:/_app/ai/cnc/public/index.html) pridėtas viso lango **Drag & Drop** (su vizualia perdanga), mygtukas **„Atidaryti .NC failą“**, `window.launchQueue` vartotojas, aktyvaus failo juosta (`#loadedFileBanner`) bei mygtukai **„Išsaugoti failą (į USB)“** ir **„Išsaugoti su G55 (į USB)“** per `showSaveFilePicker({ id: 'cnc-usb-export' })` (su atsarginiu `Blob` atsisiuntimu). Originalūs laptopo failai tik nuskaitomi (`FileSystemFileHandle` rašymui nesaugomas).
   - Sukurtas ir patikrintas testų rinkinys [`scratch/test_file_io.js`](file:///d:/_app/ai/cnc/scratch/test_file_io.js) (8/8 testų praėjo).
8. **1 varianto (Dark Slate & Precision Cyan) UI atnaujinimas ir 6 įrašų istorija:**
   - Pritaikyta Stitch 1 varianto tamsaus pramoninio CNC valdiklio spalvų paletė (`#0b1120` fonas, `#151b2b` / `#1c2335` kortelės, `#38bdf8` cyan, `#10b981` USB mygtukai, `#f59e0b` grąžtų įspėjimai).
   - Asimetrinis darbalaukio išdėstymas: kairysis G-kodo redaktorius susiaurintas iki ~32 %, dešinysis įrankių analizės langas išplėstas iki ~68 %, veiksmo mygtukai išrikiuoti horizontaliai (kairėje USB, dešinėje kopijavimas).
   - `MAX_HISTORY_ITEMS` sumažintas iki `6`, o `.history-list` sukonfigūruotas kaip 6 kortelių vienos eilės tinklelis.
   - Suderintos PWA temos spalvos [`public/manifest.webmanifest`](file:///d:/_app/ai/cnc/public/manifest.webmanifest) (`#0b1120`) ir atnaujintas kešas [`public/sw.js`](file:///d:/_app/ai/cnc/public/sw.js) (`cnc-analyzer-v2`).
9. **Kelių programų darbo stalas, vienos eilutės įrankiai ir masinis išsaugojimas į USB:**
   - Įrankio informacija ir grąžto kontrolė sutalpinti į vieną horizontalią eilutę.
   - Pašalinta apatinė istorijos sekcija iš UI; kairiajame skydelyje (~26 %) vietoj G-kodo lango rodomos atidarytų programų plytelės (`programSessions`) su būsenos ženkliukais (`⚠️ N`, `●`, `✓ USB`), `G55` jungikliu, `👁` kodo peržiūros modalu (Redaguotas / Pradinis) ir `✕` uždarymu.
   - Palaikomas kelių `.NC` failų įkėlimas vienu kartu (Drag & Drop, `<input multiple>`, `launchQueue`) su natūraliu rikiavimu ir bendra medžiaga visoms programoms.
   - Pridėtas masinis išsaugojimas į USB aplanką (`saveAllProgramsToUsbFolder` per `window.showDirectoryPicker({ id: 'cnc-usb-dir' })` su atsarginiu `Blob` atsisiuntimu) bei atnaujintas kešas [`public/sw.js`](file:///d:/_app/ai/cnc/public/sw.js) (`cnc-analyzer-v3`).
   - Sukurtas ir patikrintas testų rinkinys [`scratch/test_multi_programs.js`](file:///d:/_app/ai/cnc/scratch/test_multi_programs.js) (6/6 testų praėjo).
10. **Pasirinktinas senų `.NC` failų išvalymas iš USB aplanko:**
   - Šalia aplanko eksporto mygtuko (kuris dabar rodomas nuo 1 programos) pridėta varnelė **„Išvalyti senus .NC iš USB“** (`#cleanUsbOldFiles`, pagal nutylėjimą išjungta).
   - Pažymėjus varnelę ir saugant per `showDirectoryPicker`, programa surenka tik `.nc`/`.cnc`/`.tap` failus aplanko šaknyje (niekada neliečia poaplankių ar kitų failų), parodo `window.confirm` patvirtinimą su aplanko vardu ir sąrašu, išvalo senus CNC failus ir įrašo naujus.
   - Atnaujintas kešas [`public/sw.js`](file:///d:/_app/ai/cnc/public/sw.js) (`cnc-analyzer-v4`) ir papildyti testai [`scratch/test_multi_programs.js`](file:///d:/_app/ai/cnc/scratch/test_multi_programs.js) (8/8 testų praėjo).

---

## 3. Žinomos Problemos ir Tolesnės Užduotys

* **Žinomų klaidų nėra.**
* **Galimi būsimi patobulinimai:**
  - Pasirinktinis papildomų koordinačių sistemų (G56–G59) palaikymas ateities 3–4 spaustuvų ciklams, jei kiltų toks poreikis.
  - Vartotojo konfigūruojamas saugus Z atitraukimo lygis tarp spaustuvų.
