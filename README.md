# CNC Programos Analizatorius

Kliento pusės vieno puslapio web aplikacija (`HTML` / `Vanilla JS` / `CSS`), skirta Fanuc ir Haas CNC programų (G-kodo) analizei, redagavimui ir paruošimui dviejų plokštumų apdirbimui.

## Pagrindinės funkcijos

- **G-kodo analizė:** atpažįsta įrankių numerius (`T`), komentarus, Z gylius, `G43 H...` ilgio ir `G41/G42 D...` spindulio kompensacijas, palaiko paskutinių programų seanso istoriją (iki 6 įrašų vienoje eilėje).
- **T / H / D registrų sinchronizavimas:** pakeitus įrankio numerį `T`, automatiškai atnaujinami susiję `H` ir `D` registrai (įskaitant kompaktišką formatą, pvz., `G43H1Z3.`), nepažeidžiant komentarų.
- **G54 → G55 dubliavimas:** automatiškai dubliuoja kiekvieno įrankio operaciją poromis (`Tool X (G54)` → `Tool X (G55)`), saugiai keičia `G54` / `G054` į `G55` (apsaugant `G54.1`), sutvarko `M30` → `M01` bei stalo judesius tarp spaustuvų ir nukopijuoja rezultatą į iškarpinę.
- **Grąžtų apsisukimų, pastūmos ir žingsnio kontrolė (`G73` / `G83`):** pagal pasirinktą medžiagą (Aliuminis GARANT 114150, Plienas GARANT 114150, Nerūdijantis plienas / INOX GARANT 114400) tikrina `S`, `F` ir `Q` reikšmes, įspėja apie nuokrypius (>15 %) ir leidžia vienu paspaudimu pritaikyti lentelės parametrus.
- **Įrankio ištrynimas iš programos:** kiekvienas analizės sąrašo įrankis turi raudoną `✕` mygtuką pilnam pašalinimui (su galimybe atstatyti ir automatiniu `M30` / `G28 Y0.` perkėlimu, jei pašalintas paskutinis įrankis).
- **Saugus failų skaitymas ir išsaugojimas į USB:** failą arba kelis failus vienu kartu iš laptopo galima tiesiog nutempti ant lango (**Drag & Drop**), atidaryti per **„Atidaryti .NC“** arba per Windows **Open with → CNC Analizė** (PWA `file_handlers` + [`sw.js`](public/sw.js)). Originalai tik nuskaitomi, o rezultatai išsaugomi į USB po vieną arba visi iš karto (**„Išsaugoti į USB aplanką“** / **„Išsaugoti visas į USB (N)“** per aplanko pasirinkimą, su pasirinktine varnele **„Išvalyti senus .NC iš USB“** ir patvirtinimu prieš trinant tik `.nc`/`.cnc`/`.tap` failus).
- **Kelių programų darbo stalas (Dark Slate & Cyan):** kairėje rodomos atidarytų programų plytelės su būsenos ženkliukais (`⚠️`, `●`, `✓ USB`), `G55` jungikliu ir `👁` iššokančiu kodo peržiūros langu; dešinėje — vienos eilutės įrankių kortelės, bendra medžiaga visoms programoms ir horizontali veiksmų juosta.

## Naudojimas lokaliai

Aplikacija nereikalauja jokio build žingsnio ar serverio — atidarykite [`public/index.html`](public/index.html) tiesiogiai naršyklėje.

## Testų paleidimas

Testų rinkiniai reikalauja Node.js:

```bash
node scratch/test_g55_sync.js
node scratch/test_drill_and_delete.js
node scratch/test_file_io.js
node scratch/test_multi_programs.js
```

*(Pastaba: regresinis testas TC-11 su vietiniu cecho failu `doc/T4030101011_1OP.NC` automatiškai praleidžiamas, jei `doc/` aplankas nėra įtrauktas į aplinką.)*

## Diegimas į Vercel

Projektas sukonfigūruotas per [`vercel.json`](vercel.json) (`"framework": null`, `"outputDirectory": "public"`, `"cleanUrls": true`), todėl Vercel viešai pateikia tik `public/` aplanko turinį.
