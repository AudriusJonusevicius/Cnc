# CNC Programos Analizatorius

Kliento pusės vieno puslapio web aplikacija (`HTML` / `Vanilla JS` / `CSS`), skirta Fanuc ir Haas CNC programų (G-kodo) analizei, redagavimui ir paruošimui dviejų plokštumų apdirbimui.

## Pagrindinės funkcijos

- **G-kodo analizė:** atpažįsta įrankių numerius (`T`), komentarus, Z gylius, `G43 H...` ilgio ir `G41/G42 D...` spindulio kompensacijas, palaiko paskutinių programų seanso istoriją (iki 10 įrašų).
- **T / H / D registrų sinchronizavimas:** pakeitus įrankio numerį `T`, automatiškai atnaujinami susiję `H` ir `D` registrai (įskaitant kompaktišką formatą, pvz., `G43H1Z3.`), nepažeidžiant komentarų.
- **G54 → G55 dubliavimas:** automatiškai dubliuoja kiekvieno įrankio operaciją poromis (`Tool X (G54)` → `Tool X (G55)`), saugiai keičia `G54` / `G054` į `G55` (apsaugant `G54.1`), sutvarko `M30` → `M01` bei stalo judesius tarp spaustuvų ir nukopijuoja rezultatą į iškarpinę.

## Naudojimas lokaliai

Aplikacija nereikalauja jokio build žingsnio ar serverio — atidarykite [`public/index.html`](public/index.html) tiesiogiai naršyklėje.

## Testų paleidimas

Testų rinkinys reikalauja Node.js:

```bash
node scratch/test_g55_sync.js
```

*(Pastaba: regresinis testas TC-11 su vietiniu cecho failu `doc/T4030101011_1OP.NC` automatiškai praleidžiamas, jei `doc/` aplankas nėra įtrauktas į aplinką.)*

## Diegimas į Vercel

Projektas sukonfigūruotas per [`vercel.json`](vercel.json) (`"framework": null`, `"outputDirectory": "public"`, `"cleanUrls": true`), todėl Vercel viešai pateikia tik `public/` aplanko turinį.
