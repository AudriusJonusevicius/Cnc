# CNC Programos Analizatoriaus H Poslinkio Sinchronizavimas

*   **Author:** AudriusJonusevicius
*   **Status:** Approved
*   **Date:** 2026-11-06

--------------------------------------------------------------------------------

## Overview

CNC programų analizatoriuje (`cnc_analize.html`) atnaujinamas įrankio ilgio kompensavimo registrų (`H`) atpažinimas ir sinchronizavimas su įrankio numeriu (`T`) Fanuc ir Haas valdikliams.

## The Problem

Šiuo metu `cnc_analize.html` įrankyje 384 eilutėje H atpažinimas apribotas reikalavimu, kad H reikšmė sutaptų su T (`parseInt(hMatch[1]) === toolNumberForComparison`).

Kai CAM programuotojai ar post-procesoriai sugeneruoja programą, kurioje šie numeriai skiriasi (pvz., `T191 M6` ir `G43 H1 Z3.`):
1. Analizatorius neatpažįsta `H` parametro, o vidinėje struktūroje `hLineIndexes` lieka tuščias.
2. Generuojant redaguotą kodą, `H` komandos eilutė lieka nepakeista, nes nesant susieto registro pakeitimo logika nėra iškviečiama.
3. Jei operatorius pernumeruoja įrankį (pvz., `T191` -> `T2`), kode pakeičiamas tik `T2`, o `G43 H1` lieka galioti.
4. Jei operatorius įrankio `T191` nekeičia, nesutapimas `H1` taip pat lieka nepataisytas.
5. Pasekmė: staklėse velenas su naujuoju įrankiu naudoja kito įrankio ilgio korekciją, sukeldamas įrankio susidūrimą (angl. *machine crash*) su ruošiniu ar stalu.

## Goals

*   **Besąlyginis H susiejimas**: Bet kuri `G43 H...` instrukcija aktyvaus įrankio bloke (nuo `T...` iki kito `T...` arba programos pabaigos) turi būti susieta su atitinkamu įrankiu, nepriklausomai nuo to, koks pradinis skaičius nurodytas po `H`.
*   **Privalomas H sinchronizavimas su T**: Generuojamoje programoje `H` reikšmė visada privalo sutapti su galutiniu įrankio numeriu (`H = currentToolId`). Tai turi galioti tiek pakeitus `T`, tiek palikus pradinį `T` (automatinis CAM klaidos ištaisymas).
*   **Saugus G-kodo pakeitimas**: Keičiant `H` reikšmę privaloma naudoti parametrų ribų atitiktį ir izoliuoti komentarus, kad nebūtų pažeisti kiti skaičiai (pvz., `H10`) arba komentaro tekstas `(H1...)`.
*   **G43 kontekstinis kvalifikavimas**: `H` parametras turi būti atpažįstamas tik eilutėse su `G43` (arba `G44`), atmetant kitas Fanuc/Haas instrukcijas (pvz., C ašies posūkį `G0 H90.`).
*   **H būsenos indikacija UI**: Sąsajos rezultatų sąraše operatoriui turi būti rodoma aptikta `H` reikšmė, vizualus perspėjimas esant pradiniam nesutapimui (`H != T`) ir įspėjimas, jei bloke apskritai nerastas `G43 H` poslinkis.

## Non-Goals

*   Atskiro rankinio `H` laukelio kūrimas UI sąsajoje (laikomasi griežtos H = T taisyklės, siekiant pašalinti žmogiškosios klaidos riziką).
*   Kitų staklių valdymo dialektų (Heidenhain, Siemens Sinumerik) palaikymas šiame etape (apsiribojama Fanuc ir Haas ISO G-kodu).
*   Pilno G-kodo AST sintaksinio medžio analizatoriaus kūrimas (pakanka esamo eilutinio skenavimo patikslinimo).
*   Kelių to paties įrankio iškvietimų (`T1`, `T1_2`) apjungimas į vieną bendrą UI laukelį (paliekamas esamas instancijų skaidymas).

## Open Questions

*   Atvirų klausimų nėra.

## Critical User Journeys (CUJs)

### CUJ 1: Programos su T ir H neatitikimu analizė ir automatinis ištaisymas
*   **Given**: Operatorius įklijuoja CAM programą, kurioje yra `T191 M6` ir `G43 H1 Z3.`.
*   **When**: Operatorius paspaudžia mygtuką „Analizuoti programą“, palieka įrankio numerį nepakeistą (191) ir paspaudžia „Kopijuoti redaguotą kodą“.
*   **Then**: Rezultatų sąraše rodomas įrankis `T191` su perspėjimu `[H1 ⚠️ → H191]`. Nukopijuotame G-kode eilutė automatiškai pataisyta į `G43 H191 Z3.`.

### CUJ 2: Įrankio pernumeravimas į naują lizdą
*   **Given**: Analizatoriaus sąraše rodomas įrankis `T191` su aptiktu `H: 1`.
*   **When**: Operatorius įvesties laukelyje pakeičia įrankio numerį į `2` ir paspaudžia „Kopijuoti redaguotą kodą“.
*   **Then**: Nukopijuotame G-kode įrankio iškvietimas tampa `T2 M6`, o ilgio kompensavimas – `G43 H2 Z3.`. Komentarai ir gretimi parametrai lieka nepaliesti.

### CUJ 3: Įrankio blokas be G43 H ilgio korekcijos
*   **Given**: Operatorius įklijuoja programą, kurioje programuotojas pamiršo įrašyti `G43 H...` eilutę po `T5 M6`.
*   **When**: Operatorius paspaudžia mygtuką „Analizuoti programą“.
*   **Then**: Rezultatų sąraše šalia `T5` atvaizduojamas įspėjimas: `(Trūksta G43 H!)`. Generuojant kodą šis įrankio blokas paliekamas be G43 H komandos, o operatorius iš anksto mato įspėjimą.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Duomenų srautų ir būsenų architektūra

Sistemos architektūra remiasi vieno puslapio kliento pusės (in-browser) apdorojimo modeliu:

```mermaid
flowchart TD
    RawCode["Pradinis CNC kodas (G-code)"] --> Parser["Skenavimas eilutėmis (analyzeCncProgram)"]
    Parser --> StripComments["Komentarų valymas (stripComments)"]
    StripComments --> ToolDetect{"T iškvietimas?"}
    ToolDetect -- Taip --> NewScope["Naujas ToolInstanceId objekte analyzedToolData"]
    ToolDetect -- Ne --> HDetect{"G43 H radimas aktyviame bloke?"}
    HDetect -- Taip --> SaveH["Išsaugoti hLineIndexes kolekcijoje"]
    HDetect -- Ne --> NextLine["Kita eilutė"]
    SaveH --> NextLine
    NextLine --> UI["Rezultatų sąrašas UI (T, Z gylis, H būsena, perspėjimai)"]
    UI --> OperatorEdit["Operatorius pernumeruoja T (arba palieka)"]
    OperatorEdit --> UpdateBadge["updateToolInfo atnaujina DOM žymą"]
    UpdateBadge --> Emitter["Kodo generavimas (generateNewCncProgram)"]
    Emitter --> SafeReplace["Saugi transformacija (replaceOutsideComments)"]
    SafeReplace --> Output["Naujas G-kodas (H garantuotai = currentToolId)"]
```

### 2. Duomenų modelio atnaujinimas (`analyzedToolData`)

Visa informacija apie ilgio registrus saugoma vienoje kolekcijoje, atsisakant perteklinių skaliarų:

```javascript
analyzedToolData[activeToolInstanceId] = {
    originalToolId: toolNumber,       // Pradinis T numeris (pvz., 191)
    currentToolId: toolNumber,        // Dabartinis T numeris (redaguojamas UI)
    name: potentialToolName,          // Įrankio aprašymas iš komentaro
    maxDepth: 0,                      // Didžiausias pasiektas Z gylis
    lineNumber: i + 1,                // T komandos eilutės numeris
    hLineIndexes: [],                 // Kolekcija: [{ index: i, value: parsedH }]
    dLineIndexes: []                  // Kolekcija D reikšmėms: [{ index: i, value: parsedD }]
};
```

### 3. H parametro atpažinimo algoritmas (`analyzeCncProgram`)

1. **Kvalifikuota paieška su G43 kontekstu**:
   Tikrinama tik išvalytoje eilutėje `strippedLine = stripComments(line)`.
   Raidė `H` fiksuojama tik jei eilutėje yra `G43` (arba `G44`), palaikant neprivalomus tarpus ir kompaktišką formatą:
   ```javascript
   const hasG43 = /\bG4[34](?=[A-Za-z]|\b)/i.test(strippedLine);
   const hMatch = strippedLine.match(/(?:^|[^A-Za-z])H\s*(\d+)(?=[A-Za-z]|\b)/i);
   ```
2. **Besąlyginis susiejimas**:
   Pašalinamas ribojimas `parseInt(hMatch[1]) === toolNumberForComparison`.
   Jei `hasG43` yra `true` ir `hMatch !== null`:
   ```javascript
   const parsedH = parseInt(hMatch[1], 10);
   toolInfo.hLineIndexes.push({
       index: i,
       value: parsedH
   });
   ```

### 4. Komentarų izoliavimas ir saugus keitimas (`replaceOutsideComments`)

Pagalbinė funkcija atskiria kodo dalį nuo komentarų ir atlieka pakeitimus tik kodo segmentuose:

```javascript
function replaceOutsideComments(line, regex, replacement) {
    const parts = line.split(/(\(.*?\)|;.*$)/);
    return parts.map((part, index) => {
        // Lyginiai indeksai (0, 2, 4...) yra grynas G-kodas, nelyginiai – komentarai
        if (index % 2 === 0) {
            return part.replace(regex, replacement);
        }
        return part;
    }).join('');
}
```

### 5. Kodo regeneravimo taisyklės (`generateNewCncProgram`)

Kodo generavimo metu `H`, `T` ir `D` reikšmės atnaujinamos naudojant `replaceOutsideComments` ir saugias callback funkcijas:

```javascript
// 1. T komandos atnaujinimas
if (oldToolNumber !== newToolNumber) {
    const toolLineIndex = toolInfo.lineNumber - 1;
    if (newCncLines[toolLineIndex]) {
        const tRegex = new RegExp(`(^|[^A-Za-z])T(\\s*)${oldToolNumber}(?=[A-Za-z]|\\b)`, 'gi');
        newCncLines[toolLineIndex] = replaceOutsideComments(
            newCncLines[toolLineIndex],
            tRegex,
            (match, p1, p2) => `${p1}T${p2}${newToolNumber}`
        );
    }
}

// 2. H komandos atnaujinimas
const targetH = newToolNumber;
toolInfo.hLineIndexes.forEach(hItem => {
    if (hItem.value !== targetH && newCncLines[hItem.index]) {
        const hRegex = new RegExp(`(^|[^A-Za-z])H(\\s*)0*${hItem.value}(?=[A-Za-z]|\\b)`, 'gi');
        newCncLines[hItem.index] = replaceOutsideComments(
            newCncLines[hItem.index],
            hRegex,
            (match, p1, p2) => `${p1}H${p2}${targetH}`
        );
    }
});

// 3. D komandos atnaujinimas
const newToolNumForD = newToolNumber;
toolInfo.dLineIndexes.forEach(dItem => {
    if (dItem.value !== newToolNumForD && newCncLines[dItem.index]) {
        const dRegex = new RegExp(`(^|[^A-Za-z])D(\\s*)0*${dItem.value}(?=[A-Za-z]|\\b)`, 'gi');
        newCncLines[dItem.index] = replaceOutsideComments(
            newCncLines[dItem.index],
            dRegex,
            (match, p1, p2) => `${p1}D${p2}${newToolNumForD}`
        );
    }
});
```

### 6. Vartotojo sąsajos (UI) atnaujinimas ir reaktyvumas

UI žymos generavimui apibrėžiama bendra funkcija:

```javascript
function renderHBadge(toolInfo) {
    if (!toolInfo.hLineIndexes || toolInfo.hLineIndexes.length === 0) {
        return '<span class="h-badge" style="color: #dc3545; font-weight: bold;">(Trūksta G43 H!)</span>';
    }
    const originalH = toolInfo.hLineIndexes[0].value;
    if (originalH === toolInfo.currentToolId) {
        return `<span class="h-badge" style="color: #28a745;">[H${originalH}]</span>`;
    }
    return `<span class="h-badge" style="color: #d97706; font-weight: bold;" title="CAM programoje H nesutampa su T">[H${originalH} ⚠️ → H${toolInfo.currentToolId}]</span>`;
}
```

Šablone `resultsHtml` žyma įterpiama tiesiai po įrankio numerio `<input>` laukelio:

```javascript
`<li class="tool-info" data-tool-instance-id="${toolInstanceId}">
    Įrankis: <input type="number" class="tool-number-input" value="${toolInfo.currentToolId}" oninput="updateToolInfo('${toolInstanceId}', this.value)" onchange="updateToolInfo('${toolInstanceId}', this.value)">
    ${renderHBadge(toolInfo)}
    ${toolInfo.name ? `(${escapeHtml(toolInfo.name)})` : ''}: Z <span class="depth">${toolInfo.maxDepth.toFixed(2)}</span> (Eilutė: ${toolInfo.lineNumber})
</li>`
```

**Reaktyvumas**: Funkcija `updateToolInfo` dinamiškai atnaujina DOM žymą:

```javascript
function updateToolInfo(toolInstanceId, newToolNumber) {
    const toolInfo = analyzedToolData[toolInstanceId];
    if (!toolInfo) return;
    const newNum = parseInt(newToolNumber, 10);
    if (isNaN(newNum) || newNum <= 0) return;
    toolInfo.currentToolId = newNum;

    const badge = document.querySelector(`li[data-tool-instance-id="${toolInstanceId}"] .h-badge`);
    if (badge) {
        badge.outerHTML = renderHBadge(toolInfo);
    }
}
```

--------------------------------------------------------------------------------

## Risks & Mitigations

| Rizika / Gedimo scenarijus | Poveikis | Švelninimo priemonė (Mitigation) |
| :------------------------- | :------- | :------------------------------- |
| **Nuliniai pradžios skaitmenys (`H01`, `D01`)** | Regex `H1\b` nesutampa su `H01`, ilgio poslinkis lieka nepakeistas. | Regex šablone naudojama `0*${originalH}` kartu su žodžio / raidės riba. |
| **Keli H poslinkiai tame pačiame bloke** | Vartotojas mato tik pirmąjį H, o antrasis lieka nepastebėtas. | `hLineIndexes` fiksuoja visus poslinkius; kodo generavimo metu visi poslinkiai bloke unifikuojami pagal `targetH`. |
| **Kompaktiškas formatas be tarpų (`G43H1Z3.`)** | JavaScript `\b` nesuveikia tarp skaičiaus ir raidės (`1` ir `Z` yra `\w`). | Vietoj vienišo `\b` naudojamas `(?=[A-Za-z]\|\b)` šablonas. |
| **Išankstinis įrankio parengimas (`Tool staging`)** | `T2` be `M6` klaidingai nukerta `T1` bloką. | Staklių programose įrankio keitimas vykdomas su `M6`; parengiamieji `T` be `M6` ateities etape atskiriami per `toolRegex`. |
| **Didelės apimties programos** | Naršyklės tabo sulėtėjimas. | Programos iki 10 000–20 000 eilučių apdorojamos sinchroniškai be juntamo vėlavimo (<100 ms). |

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternatyva A: Atskiras redaguojamas H įvesties laukelis šalia kiekvieno įrankio UI
*   **Privalumai (Pros)**: Suteiktų laisvę rankiniu būdu priskirti nestandartinį H numerį specifinėse operacijose.
*   **Trūkumai (Cons)**: Reikalauja papildomų operatoriaus veiksmų, padidina operatoriaus klaidų riziką (jei operatorius pernumeruoja T, bet pamiršta pakeisti H).
*   **Atmetimo priežastis (Reason for Rejection)**: Atmesta: cecho staklėse (Fanuc/Haas) galioja griežta taisyklė H = T. Rankinis redagavimas tik didintų avarijų tikimybę.

### Alternatyva B: H atnaujinimas tik pasikeitus T reikšmei (`oldToolNumber !== newToolNumber`)
*   **Privalumai (Pros)**: Mažiausias kodo pakeitimas.
*   **Trūkumai (Cons)**: Kritinis funkcinis trūkumas: jei CAM post-procesorius sugeneruoja programą su T191 ir G43 H1, o operatorius įrankio 191 nepernumeruoja, klaida išlieka faile ir staklės sugadina ruošinį.
*   **Atmetimo priežastis (Reason for Rejection)**: Atmesta: analizatorius privalo užtikrinti H = T taisyklę net ir tais atvejais, kai T numeris nekeičiamas.

### Alternatyva C: Tiesioginis `String.prototype.replace` be komentarų izoliavimo
*   **Privalumai (Pros)**: Paprastesnis kodas be pagalbinės `replaceOutsideComments` funkcijos.
*   **Trūkumai (Cons)**: Kodo modifikavimas komentarų viduje (pvz., `(H1 GRAV) G43 H1 Z3.`) ar dalinių parametrų pažeidimas (`H1` -> `H10`) yra nepriimtinas.
*   **Atmetimo priežastis (Reason for Rejection)**: Atmesta: CNC gamybos saugumo reikalavimai netoleruoja nekontroliuojamo kodo pakeitimo rizikų.

### Alternatyva D: Pilno G-kodo AST sintaksinio analizatoriaus (Parser) diegimas
*   **Privalumai (Pros)**: Formali G-kodo gramatika ir abstraktus sintaksinis medis.
*   **Trūkumai (Cons)**: Perteklinis funkcionalumas, nebūtinas šiai užduočiai, išorinių bibliotekų priklausomybė ir šimtai papildomų kodo eilučių paprastam vieno failo HTML įrankiui.
*   **Atmetimo priežastis (Reason for Rejection)**: Atmesta: esamas eilutinis skenavimas su patikslintais regex ir komentarų izoliacija užtikrina pakankamą atpažinimo patikimumą palaikomiems Fanuc ir Haas dialektams be kodo bazės didinimo.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Saugumas ir koregavimo parametrų vientisumas**: Kodo generavimo algoritmas negali palikti nė vieno `G43 H...` poslinkio, kuris nesutaptų su atitinkamu `currentToolId`.
*   **Veikimas naršyklėje (Client-side, Offline)**: Visi skaičiavimai vykdomi vartotojo naršyklėje be išorinių API, serverio užklausų ar priklausomybių.
*   **Našumas**: Programų analizė ir generavimas neturi blokuoti naršyklės naudotojo sąsajos gijos su failais iki 20 000 eilučių (<100 ms).

--------------------------------------------------------------------------------

## Additional Resources

*   [doc/T4030101011_1OP.NC](file:///d:/_app/ai/cnc/doc/T4030101011_1OP.NC) – Pavyzdinis cecho G-kodo failas.
*   [cnc_analize.html](file:///d:/_app/ai/cnc/cnc_analize.html) – Pirminė analizatoriaus versija.

## Future Improvements

*   Galimybė masiniu būdu pernumeruoti visas pasikartojančias to paties įrankio instancijas (pvz., `T476`, `T476_2`, `T476_3`).
*   E2E testavimo failų rinkinio (test suite) automatizavimas naršyklėje.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `cnc_analize.html` (Modify)

*   **Type / Scope**: Client-Side Single Page Application (HTML / Vanilla JavaScript)
*   **Proposed Changes**:
    1.  **Pagalbinė funkcija `replaceOutsideComments(line, regex, replacement)`**:
        - Įterpti prieš `analyzeCncProgram()`.
        - Skaidyti eilutę pagal skliaustus ir kabliataškius su capturing group `line.split(/(\(.*?\)|;.*$)/)`, atlikti pakeitimus tik kodo segmentuose (lyginiuose indeksuose).
    2.  **Duomenų struktūros atnaujinimas (`analyzeCncProgram`)**:
        - `analyzedToolData[activeToolInstanceId]` struktūroje naudoti vienintelį `hLineIndexes: []` masyvą, atsisakant perteklinių skaliarų `hLineIndex` ir `originalHValue`.
    3.  **H paieškos ir susiejimo pataisymas**:
        - Pakeisti `hValueRegex` į `/(?:^|[^A-Za-z])H\s*(\d+)(?=[A-Za-z]|\b)/i`.
        - Eilutėse 382–386 pašalinti griežtą patikrą `parseInt(hMatch[1]) === toolNumberForComparison`.
        - Pridėti `G43/G44` patikrą: `/\bG4[34](?=[A-Za-z]|\b)/i.test(strippedLine)`.
        - Radus `G43 H...`, įtraukti `{ index: i, value: parseInt(hMatch[1], 10) }` į `hLineIndexes`.
    4.  **Kodo regeneravimo taisyklės (`generateNewCncProgram`)**:
        - T komandos atnaujinimui panaudoti `replaceOutsideComments` su šablonu `new RegExp('(^|[^A-Za-z])T(\\s*)' + oldToolNumber + '(?=[A-Za-z]|\\b)', 'gi')` ir callback funkcija `(m, p1, p2) => p1 + 'T' + p2 + newToolNumber`.
        - Pakeisti H atnaujinimo logiką: deklaruoti `const targetH = newToolNumber;`, iteruoti per `toolInfo.hLineIndexes`, tikrinti `hItem.value !== targetH`, atlikti pakeitimą su `new RegExp('(^|[^A-Za-z])H(\\s*)0*' + hItem.value + '(?=[A-Za-z]|\\b)', 'gi')` ir callback funkcija `(m, p1, p2) => p1 + 'H' + p2 + targetH`.
        - D komandos pakeitimui naudoti `replaceOutsideComments` su `new RegExp('(^|[^A-Za-z])D(\\s*)0*' + dItem.value + '(?=[A-Za-z]|\\b)', 'gi')` ir callback funkcija `(m, p1, p2) => p1 + 'D' + p2 + newToolNumForD`.
    5.  **UI rezultatų pateikimas ir reaktyvumas (`renderHBadge`, `updateToolInfo`)**:
        - Sukurti pagalbinę funkciją `renderHBadge(toolInfo)`, grąžinančią `.h-badge` žymos HTML.
        - Šablone `resultsHtml` įterpti `${renderHBadge(toolInfo)}` tiesiai po įvesties laukeliu.
        - Įvesties laukelyje pridėti `oninput="updateToolInfo('${toolInstanceId}', this.value)"`.
        - Funkciją `updateToolInfo(toolInstanceId, newToolNumber)` papildyti DOM atnaujinimu, kad pernumeravus T dinamiškai persipieštų `.h-badge` žyma.
    6.  **Nenaudojamų kintamųjų ir funkcijų šalinimas**:
        - Ištrinti nenaudojamas funkcijas `updateHValue` (eil. 442–447) ir `updateDValue` (eil. 449–454).
        - Pašalinti nenaudojamą kintamąjį `toolNumberForComparison` (eil. 380) ir senąją `hValueRegex` deklaraciją (eil. 330).

---

### Verification Plan

#### 1. Rankinė patikra naršyklėje (Manual Functional Verification Matrix)

*   **Test Case 1: Standartinė programa su sutampančiais T ir H**:
    - *Įvestis*: `T1 M6 \n G0 G90 G54 X0 Y0 S1000 M3 \n G43 H1 Z3.`
    - *Veiksmas*: Pakeisti `T1` -> `T10`, spausti „Kopijuoti redaguotą kodą“.
    - *Tikėtinas rezultatas*: Rezultatas turi `T10 M6` ir `G43 H10 Z3.`.
*   **Test Case 2: Automatinis CAM klaidos taisymas (T nekeičiamas)**:
    - *Įvestis*: `T191 M6 \n G43 H1 Z3.`
    - *Veiksmas*: `T191` paliekamas nepakeistas, spausti „Kopijuoti redaguotą kodą“.
    - *Tikėtinas rezultatas*: UI rodo `[H1 ⚠️ → H191]`. Generuotame kode atsiranda `G43 H191 Z3.`.
*   **Test Case 3: CAM klaidos taisymas su T pernumeravimu ir UI reaktyvumu**:
    - *Įvestis*: `T191 M6 \n G43 H1 Z3.`
    - *Veiksmas*: Įvesties laukelyje pakeisti `T191` -> `T2`.
    - *Tikėtinas rezultatas*: UI žyma dinamiškai pasikeičia į `[H1 ⚠️ → H2]`. Generuotame kode atsiranda `T2 M6` ir `G43 H2 Z3.`.
*   **Test Case 4: Trūkstamos G43 H komandos aptikimas**:
    - *Įvestis*: `T5 M6 \n G0 X0 Y0 \n Z-10.` (be G43 H).
    - *Veiksmas*: Analizuoti programą.
    - *Tikėtinas rezultatas*: UI rodo perspėjimą `(Trūksta G43 H!)`. Sugeneruotame kode šis įrankio blokas paliekamas be `G43 H` komandos; kodo kopijavimo funkcija sėkmingai sugeneruoja visą programos tekstą.
*   **Test Case 5: Komentarų turinio apsauga**:
    - *Įvestis*: `T1 M6 \n (H1 APDIRBIMAS) G43 H1 Z3.`
    - *Veiksmas*: Pakeisti T į `2`.
    - *Tikėtinas rezultatas*: Eilutė tampa `(H1 APDIRBIMAS) G43 H2 Z3.` (komentaras lieka `H1`, kodas tampa `H2`).
*   **Test Case 6: G-kodo formatų įvairovė (be tarpų, su tarpais, su priekiniais nuliais)**:
    - *Įvestis*: `T1 M6 \n G43H1Z3. \n G43 H 1 Z3. \n G43 H01 Z3.`
    - *Veiksmas*: Pakeisti T į `3`.
    - *Tikėtinas rezultatas*: Eilutės tampa atitinkamai `G43H3Z3.`, `G43 H 3 Z3.` ir `G43 H3 Z3.`.
*   **Test Case 7: Keli G43 H tame pačiame įrankio bloke**:
    - *Įvestis*: `T1 M6 \n G43 H1 Z3. \n A90. \n G43 H1 Z3.`
    - *Veiksmas*: Pakeisti T į `4`.
    - *Tikėtinas rezultatas*: Abi eilutės tampa `G43 H4 Z3.`.
*   **Test Case 8: Ne įrankio H parametrų atmetimas (C ašis / Makrokomandos)**:
    - *Įvestis*: `T1 M6 \n G0 H90. \n G43 H1 Z3.`
    - *Veiksmas*: Pakeisti T į `2`.
    - *Tikėtinas rezultatas*: `G0 H90.` lieka nepakeista, o `G43 H1` tampa `G43 H2`.

#### 2. Realaus failo regresinis testas

*   Įklijuoti visą [`T4030101011_1OP.NC`](file:///d:/_app/ai/cnc/doc/T4030101011_1OP.NC) failo turinį (~1400 eilučių).
*   *Priėmimo kriterijus*: Patikrinti, kad visi įrankiai (`T191`, `T1`, `T476` ir kt.) turi teisingas H būsenas, atlikti bandomąjį pernumeravimą ir patikrinti, kad sugeneruotame kode visi H poslinkiai idealiai atitinka naujus T numerius.
