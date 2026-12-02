# G55 Įrankių Operacijų Dubliavimas (Dviejų Plokštumų CNC Apdirbimas)

*   **Author:** AudriusJonusevicius
*   **Status:** Approved
*   **Date:** 2026-11-06

--------------------------------------------------------------------------------

## Overview

CNC programų analizatoriuje (`cnc_analize.html`) diegiamas dviejų ruošinių / spaustuvų apdirbimo funkcionalumas, pasiekiamas per naują mygtuką **„Pridėti G55 ir kopijuoti“**.

Funkcija leidžia vienu veiksmu transformuoti vienos detalės (G54) CNC programą į optimizuotą dviejų plokštumų (G54 ir G55) programą, kurioje kiekvienas įrankis paeiliui atlieka savo operaciją abiejuose ruošiniuose (`Tool 1 G54 ➔ Tool 1 G55 ➔ Tool 2 G54 ➔ Tool 2 G55...`), eliminuojant perteklinius įrankių keitimus staklėse.

## The Problem

Serijinėje ar mažaserijinėje gamyboje ant CNC frezavimo staklių (Fanuc, Haas) stalo dažnai montuojami du spaustuvai arba dvivietis tvirtinimas: pirmoji detalė nustatoma pagal `G54` nulinį tašką, o antroji – pagal `G55`.

Šiuo metu `cnc_analize.html` įrankis palaiko tik vienos detalės programos analizę ir redagavimą. Norėdamas dirbti su dviem ruošiniais, operatorius arba programuotojas susiduria su šiomis problemomis:
1. **Rankinis kodo dubliavimas teksto redaktoriuje:** Operatorius privalo rankiniu būdu kopijuoti kiekvieno įrankio kodo blokus, keisti `G54` į `G55`, šalinti arba perkelti `M30` komandas ir rankiniu būdu sužiūrėti saugos atitraukimus. Tai atima daug laiko ir sukelia didelę žmogiškosios klaidos riziką.
2. **Įrankių keitimo laiko nuostoliai (neoptimalus eiliškumas):** Jei paleidžiamos dvi atskiros programos iš eilės (visa detalė G54, po to visa detalė G55), staklės atlieka dvigubai daugiau įrankių keitimų (angl. *Tool Changes*), kas didina ciklo laiką ir be reikalo dėvi automatinį įrankių keitiklį (ATC).
3. **Parametrų neatitikimo rizika:** Jei operatorius analizatoriuje pakeičia įrankių numerius (`T`), ilgio (`H`) ar spindulio (`D`) kompensacijas, rankiniu būdu kopijuojant G55 dalį kyla pavojus palikti seną numerį ir sukelti įrankio ar staklių veleno susidūrimą su ruošiniu.
4. **Staklių ciklo klaidos:** Paskutinis įrankis programos gale turi komandą `M30` (programos pabaiga ir persukimas). Jei blokas nukopijuojamas aklai, staklės sutinka `M30` jau po pirmojo ruošinio ir sustoja, nepradėjusios G55 operacijos.

## Goals

*   **Vieno paspaudimo automatizavimas:** Suteikti mygtuką **„Pridėti G55 ir kopijuoti“** (patalpintą rezultatų sekcijoje po mygtuku „Kopijuoti redaguotą kodą“), kuris sugeneruoja ir tiesiogiai į iškarpinę (clipboard) nukopijuoja paruoštą dviejų plokštumų G-kodą.
*   **Optimalus nuoseklus dubliavimas:** Kiekvieno įrankio operacija dubliuojama vietoje iškart už pradinio bloko: `Tool 1 (G54) ➔ Tool 1 (G55) ➔ Tool 2 (G54) ➔ Tool 2 (G55)...`.
*   **Patikima koordinačių transformacija:** Dubliuotame bloke visos `G54` ir `G054` komandos pakeičiamos į `G55` už komentarų ribų, nepažeidžiant Fanuc išplėstinių koordinačių (`G54.1 P...`) ir neįvedant neleistinų parametrų.
*   **Vartotojo parametrų sinchronizavimas:** Visi operatoriaus atlikti `T`, `H` ir `D` parametrų taisymai automatiškai pritaikomi tiek G54, tiek G55 blokams.
*   **Aiški komentarų indikacija:** Dubliuoto bloko komentaras papildomas žyma `(G55)` atskiruose skliaustuose, pvz., `(10MM FLAT) (G55)`, nepažeidžiant valdiklio skliaustų sintaksės.
*   **Pabaigos valdymas:** Paskutinio įrankio G54 pabaigoje komanda `M30` pakeičiama į `M01` (sąlyginis sustojimas), o stalo išvažiavimas `G28 Y0.`, galutinis `M30` ir `%` išvedami tik pačioje sugeneruotos programos pabaigoje po paskutinio G55 bloko.
*   **Klaidų prevencija:** Patikrinti, ar programoje egzistuoja `G54` komandos už komentarų ribų, ar programoje jau nėra `G55`, o nesant reikalavimų atitikimo – parodyti pranešimą, blokuojant kodo generavimą.

## Non-Goals

*   Kelių papildomų koordinačių sistemų (G56, G57, G58, G59) pasirinkimo meniu (laikomasi YAGNI principo: ceche gamyba vykdoma konkrečiai per du spaustuvus G54 ir G55).
*   Subrutinų (`M98`, `M99`, `G65`) kodo vidaus transformavimas (aptikus subprogramas, rodomas perspėjimas).
*   Grafinis 2D/3D trajektorijų vizualizavimas naršyklėje.
*   Dirbtinis judesio komandų generavimas ar trajektorijų simuliavimas (pasitikima CAM post-procesoriaus saugos atitraukimais).
*   Atskiro kodo peržiūros lango kūrimas (laikomasi esamos analizatoriaus architektūros – rezultatas pateikiamas tiesiai per iškarpinę su informatyvia pranešimo žinute).

## Open Questions

*   Atvirų klausimų nėra (visi klausimai suderinti idėjų generavimo ir peržiūros etapuose).

## Critical User Journeys (CUJs)

### CUJ 1: Programos dubliavimas darbui per du spaustuvus (G54 + G55)
*   **Given**: Operatorius įklijuoja standartinę CAM programą su keliais įrankiais, kur kiekvienas įrankis atlieka apdirbimą `G54` koordinačių sistemoje.
*   **When**: Operatorius paspaudžia mygtuką „Analizuoti programą“, peržiūri įrankių sąrašą ir paspaudžia mygtuką „Pridėti G55 ir kopijuoti“.
*   **Then**: Programa nukopijuojama į iškarpinę, ekrane parodomas pranešimas `Nukopijuota su G55! (Dubliuota įrankių: X)`. Kiekvienas įrankis programoje sugeneruotas poromis: pirma `G54`, po to `G55` su žyma komentare, o pabaigoje yra vienintelis `M30` ir `%`.

### CUJ 2: G55 kodo generavimas su pakeistais T, H ir D numeriais
*   **Given**: Analizatoriaus sąraše operatorius pakeičia įrankio numerį, pvz., `T191` pakeičia į `T2`.
*   **When**: Operatorius paspaudžia mygtuką „Pridėti G55 ir kopijuoti“.
*   **Then**: Sugeneruotame kode tiek `G54`, tiek `G55` bloke įrankis iškviečiamas kaip `T2 M6`, o ilgio ir spindulio kompensacijos atitinkamai naudoja `H2` ir `D2`.

### CUJ 3: Įspėjimas, kai programoje nėra G54 komandų
*   **Given**: Operatorius įklijuoja programą, kurioje dėl CAM klaidos nėra nė vienos `G54` komandos už komentarų ribų.
*   **When**: Operatorius paspaudžia mygtuką „Pridėti G55 ir kopijuoti“.
*   **Then**: Kodo generavimas sustabdomas, iškarpinė nekeičiama, o ekrane parodomas klaidos pranešimas: `Klaida: Programoje nerasta G54 komandų!`.

### CUJ 4: Apsauga nuo pakartotinio programos dubliavimo (jau esant G55)
*   **Given**: Operatorius įklijuoja programą, kurioje jau yra `G55` komandų.
*   **When**: Paspaudžiamas mygtukas „Pridėti G55 ir kopijuoti“.
*   **Then**: Generavimas blokuojamas, parodomas pranešimas `Klaida: Programoje jau yra G55 komandų!`.

### CUJ 5: Vieno įrankio programos dubliavimas
*   **Given**: Programa susideda tik iš vieno įrankio (`T1 M6`), kuris baigiasi `G91 G28 Z0.`, `G28 Y0.` ir `M30`.
*   **When**: Paspaudžiamas mygtukas „Pridėti G55 ir kopijuoti“.
*   **Then**: Sugeneruojama tvarkinga 2 blokų seka: G54 bloke `M30` pakeičiamas į `M01` ir pašalinamas `G28 Y0.`, o G55 blokas atlieka operaciją G55 koordinatėse ir baigiasi `G28 Y0. \n M30 \n %`.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Duomenų srautų ir konvejerio architektūra

Funkcijos veikimas remiasi moduliniu konvejeriu (Pipeline Architecture):

```mermaid
flowchart TD
    Input["Pradinis G-kodo masyvas (originalCncLines)"] --> Step1["1. Taikomi redaguoti T, H, D parametrai (getUpdatedLinesBase)"]
    Step1 --> Step2["2. Eilučių skaidymas į blokus (segmentCncProgram)"]
    Step2 --> Header["Header (%, O-Nr, G21, G0 G17...)"]
    Step2 --> ToolBlocks["ToolBlocks[] (Kiekvieno įrankio eilutės, paskutinis iki M30)"]
    Step2 --> Footer["Footer (Eilutės po M30: galinis %)"]
    
    ToolBlocks --> Step3["3. Nuoseklus dubliavimas"]
    Step3 --> G54Block["G54 blokas (jei paskutinis: M30 -> M01, pašalintas stalo G28 Y0.)"]
    Step3 --> G55Block["G55 blokas (G54/G054 -> G55, komentaras+(G55), paskutinis išlaiko M30 ir G28 Y0.)"]
    
    Header --> Step4["4. Sujungimas ir kodo valymas (applyProgramOutputRules)"]
    G54Block --> Step4
    G55Block --> Step4
    Footer --> Step4
    
    Step4 --> Clipboard["5. Nukopijavimas į iškarpinę (copyG55CncProgram)"]
    Clipboard --> Feedback["UI pranešimas: 'Nukopijuota su G55! (Dubliuota įrankių: ${toolCount})'"]
```

### 2. Eilučių segmentavimo algoritmas (`segmentCncProgram`)

Programa skaidoma į griežtą eilučių partitūrą be praleidimų ir persidengimų:

1. **Įrankių pozicijų surikiavimas:**
   - Iš `analyzedToolData` surenkamos įrankių instancijos ir surikiuojamos didėjančia tvarka pagal kodo eilutės numerį:  
     ```javascript
     const sortedTools = Object.keys(analyzedToolData)
         .map(key => ({ id: key, lineNumber: analyzedToolData[key].lineNumber, name: analyzedToolData[key].name || '' }))
         .sort((a, b) => a.lineNumber - b.lineNumber);
     ```
2. **Kiekvieno įrankio bloko pradžios nustatymas:**
   - Einama atgal nuo `tool.lineNumber - 2` (0-based indeksas eilutės virš `T... M6`):
   - Visos iš eilės einančios eilutės, kurios yra komentarai (`stripComments(line) === ''`) arba tuščios, priskiriamos šio įrankio bloko pradžiai.
   - Vos sutikus pirmąją vykdomojo kodo eilutę (arba pasiekus indekso pradžią 0), sustojama. Pirmoji komentaro eilutė (arba pati `T` eilutė) tampa šio įrankio `startIndex`.
3. **Struktūros padalijimas:**
   - **`headerLines`**: Eilutės nuo `0` iki pirmojo įrankio `startIndex - 1`. (Čia lieka `%`, `O...`, CAM antraštė, saugos blokas `G0 G17 G40 G49 G80 G90`, `G21`). Išvedama vieną kartą programos pradžioje.
   - **`toolBlocks[]`**: Kiekvieno įrankio $k$ blokas apima eilutes nuo savo `startIndex` iki kito įrankio $k+1$ `startIndex - 1`.
   - **Paskutinis įrankis ir `footerLines`**:
     - Paskutinio įrankio blokas tęsiasi iki eilutės su `M30` (imtinai), surandamos per `/(^|[^A-Za-z0-9])M\s*30(?![0-9])/i`.
     - *Fallback*: jei `M30` nerasta, paskutinio įrankio blokas tęsiasi iki masyvo galo, o `footerLines = []`.
     - **`footerLines`**: Eilutės po `M30` (dažniausiai lieka galinis `%` ir tuščios eilutės).

### 3. Transformacijos taisyklės

Kiekvienam įrankio blokui suformuojamas originalus G54 blokas ir jo G55 dublikatas:

1. **Originalus G54 blokas:**
   - Tarpiniams įrankiams kodo eilutės lieka nepakeistos (su atnaujintais T, H, D).
   - **Paskutiniam įrankiui (G54):**
     - Komanda `M30` pakeičiama į `M01` per:
       ```javascript
       line = replaceOutsideComments(line, /(^|[^A-Za-z0-9])M\s*30(?![0-9])/gi, '$1M01');
       ```
     - Stalo išstūmimo judesys `G28 Y0.` (arba `G28 X0. Y0. A0.`) pašalinamas iš G54 pabaigos universaliu filtru, išsaugant vertikalų Z pakėlimą `G91 G28 Z0.`:
       ```javascript
       toolLines = toolLines.filter(line => !/^\s*(G91\s+)?G28\s+(?:X0\.\s+)?Y0\.(?:\s+A0\.)?\s*$/i.test(stripComments(line)));
       ```
2. **Dubliuotas G55 blokas:**
   - **`G54` keitimas į `G55`:**
     Taikomas reguliarusis reiškinys su palaikymu vedantiesiems nuliams (`G054`) ir neigiama peržiūra `G54.1`:
     ```javascript
     const g54Regex = /(^|[^A-Za-z0-9])G\s*0*54(?!\.[0-9]|\s*P[0-9]|\d)/gi;
     newLine = replaceOutsideComments(line, g54Regex, '$1G55');
     ```
   - **Įrankio komentaro papildymas `(G55)`:**
     - Jei `block.name` ne tuščias ir eilutėje yra `(${block.name})`, pridedamas ` (G55)`:
       ```javascript
       if (block.name && line.includes('(' + block.name + ')')) {
           line = line.replace('(' + block.name + ')', '(' + block.name + ') (G55)');
           commentUpdated = true;
       }
       ```
     - Jei komentaras nerastas – prieš pirmą eilutę su `/(^|[^A-Za-z])T\d+/i` įterpiama atskira eilutė `(G55)`. Niekada nenaudojami įdėtiniai skliaustai `((...))`.
   - **`T... M6` išlaikymas:**
     Įrankio iškvietimo eilutė `T... M6` G55 bloke išlaikoma nepakeista (užtikrina saugų *mid-program restart* staklėse nuo antros detalės).
   - **Paskutinio įrankio G55 pabaiga:**
     G55 paskutiniame bloke išlaikoma komanda `M30` ir stalo išstūmimas į priekį `G28  Y0. `.

### 4. Pabaiga ir galutinis formavimas

- Galutinė programa surenkama: `Header + Tool 1 (G54) + Tool 1 (G55) + ... + Tool N (G54) + Tool N (G55) + Footer`.
- Paleidžiama per esamą `applyProgramOutputRules()`, kuri užtikrina `G28  Y0. ` formatavimą ir nereikalingų CAM komentarų iki G21 pašalinimą.
- Užtikrinama, kad simbolis `%` atsirastų tik vieną kartą pačioje failo pradžioje ir tik vieną kartą pačioje failo pabaigoje po galutinio `M30`.

### 5. Vartotojo sąsaja (UI) ir iškarpinės integracija

1. **Mygtukų konteinerio išdėstymas (`.results-buttons`):**
   - CSS konteineris atnaujinamas į stulpelio išdėstymą:
     ```css
     .results-buttons {
         display: flex;
         flex-direction: column;
         align-items: flex-end;
         gap: 8px;
     }
     .results-buttons button {
         margin-right: 0;
     }
     ```
   - Mygtuko HTML:
     ```html
     <button id="copyG55Btn" onclick="copyG55CncProgram()">Pridėti G55 ir kopijuoti</button>
     ```
2. **Grįžtamojo ryšio pranešimas (`showCopyFeedback` pagalbinė funkcija):**
   - Bendra pagalbinė funkcija `showCopyFeedback(text, isError = false)` su 2 s laikmačiu.
   - Sėkmės atveju: `Nukopijuota su G55! (Dubliuota įrankių: ${toolCount})`.
   - Klaidų atvejai:
     - Jei nėra išanalizuotų įrankių: `Pirma išanalizuokite programą!`.
     - Jei programoje nerasta nė vieno `G54`: `Klaida: Programoje nerasta G54 komandų!`.
     - Jei programoje jau yra `G55`: `Klaida: Programoje jau yra G55 komandų!`.
     - Jei iškarpinės API atmetė užklausą: `Klaida kopijuojant programą!`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Visos detalės apdirbimas iš eilės (All G54 -> All G55)
*   **Pros**: Paprastesnė kodo generavimo logika.
*   **Cons**: Dvigubai daugiau įrankių keitimo operacijų (ATC), ilgesnis bendras ciklo laikas, padidėjęs staklių mechanizmų dėvėjimasis.
*   **Reason for Rejection**: Cecho gamyboje efektyviausia vienu įrankiu iškart apdirbti abu ruošinius.

### Alternative B: Tiesioginis `generateNewCncProgram()` modifikavimas in-place
*   **Pros**: Mažesnis kodo apimties padidėjimas.
*   **Cons**: Suardytų fiksuotus eilučių indeksus ir sukeltų regresijos riziką bazinei programos generavimo funkcijai.
*   **Reason for Rejection**: Būtina kurti nepriklausomą kopiją `[...originalCncLines]`.

### Alternative C: `T... M6` komandos pašalinimas iš G55 bloko
*   **Pros**: Pašalinamas pasikartojantis įrankio iškvietimas.
*   **Cons**: Prarandama galimybė operatoriui saugiai paleisti programą tiesiai nuo G55 bloko (mid-program restart); staklės Haas ir Fanuc komandą `T... M6` su tuo pačiu įrankiu įvykdo akimirksniu.
*   **Reason for Rejection**: Saugumui ir patogumui svarbu turėti restarto tašką G55 bloke.

### Alternative D: Atskiras modalinis langas arba naujas teksto laukas G55 kodo peržiūrai
*   **Pros**: Galimybė vizualiai peržiūrėti sugeneruotą kodą.
*   **Cons**: Perteklinis UI sudėtingumas.
*   **Reason for Rejection**: Pakanka tiesioginio nukopijavimo į iškarpinę su informatyviu pranešimu.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Saugumas ir avarijų prevencija**: Paskutiniame G54 bloke pašalinamas tik stalo judesys (`G28 Y0.`), išsaugant `G91 G28 Z0. M09` ir pakeičiant `M30` į `M01`. `G54.1` koordinatės neliečiamos.
*   **Kliento pusės veikimas (Client-side, Offline)**: Visi skaičiavimai vykdomi vartotojo naršyklėje be išorinių užklausų.
*   **Našumas**: Programų segmentavimas ir dvigubinimas neturi blokuoti naudotojo sąsajos su failais iki 20 000 eilučių (<100 ms).

--------------------------------------------------------------------------------

## Additional Resources

*   [doc/T4030101011_1OP.NC](file:///d:/_app/ai/cnc/doc/T4030101011_1OP.NC) – Pavyzdinis cecho G-kodo failas.
*   [cnc_analize.html](file:///d:/_app/ai/cnc/cnc_analize.html) – Analizatoriaus kodo bazė.

## Future Improvements

*   Galimybė vartotojui sąsajoje pasirinkti Z saugos lygio parametrą greitiesiems pervažiavimams tarp spaustuvų.
*   Pasirinktinis G56–G59 plokštumų palaikymas ateities 3–4 spaustuvų apdirbimo ciklams.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `cnc_analize.html` (Modify)

*   **Type / Scope**: Client-Side Single Page Application (HTML / Vanilla JavaScript / CSS)
*   **Proposed Changes**:
    1.  **CSS stiliai (`.results-buttons`)**:
        ```css
        .results-buttons {
            margin-top: 10px;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 8px;
        }
        .results-buttons button {
            margin-right: 0;
        }
        ```
    2.  **HTML žymėjimas (Mygtuko įtraukimas)**:
        Po `<button onclick="copyNewCncProgram()">` pridėti:
        ```html
        <button id="copyG55Btn" onclick="copyG55CncProgram()">Pridėti G55 ir kopijuoti</button>
        ```
    3.  **Grįžtamojo ryšio pagalbinė funkcija (`showCopyFeedback`)**:
        ```javascript
        function showCopyFeedback(text, isError = false) {
            const feedbackElement = document.getElementById('copyFeedback');
            if (!feedbackElement) return;
            feedbackElement.textContent = text;
            feedbackElement.classList.toggle('error', isError);
            feedbackElement.classList.toggle('success', !isError);
            feedbackElement.style.display = 'inline-block';
            feedbackElement.style.opacity = 1;

            setTimeout(() => {
                feedbackElement.style.opacity = 0;
                setTimeout(() => {
                    feedbackElement.style.display = 'none';
                }, 500);
            }, 2000);
        }
        ```
    4.  **Bazinio kodo redagavimo atskyrimas (`getUpdatedLinesBase`)**:
        Iš `generateNewCncProgram()` išskirti bendrą T, H, D parametrų pritaikymo logiką:
        ```javascript
        function getUpdatedLinesBase() {
            let newCncLines = [...originalCncLines];
            for (const toolInstanceId in analyzedToolData) {
                const toolInfo = analyzedToolData[toolInstanceId];
                const originalToolNum = toolInfo.originalToolId;
                const newToolNum = toolInfo.currentToolId;
                const toolLineIndex = toolInfo.lineNumber - 1;

                if (originalToolNum !== newToolNum) {
                    if (toolLineIndex >= 0 && toolLineIndex < newCncLines.length) {
                        const originalLine = newCncLines[toolLineIndex];
                        const toolRegex = new RegExp(`(^|[^A-Za-z])T\\s*0*${originalToolNum}(?![0-9])`, 'i');
                        newCncLines[toolLineIndex] = replaceOutsideComments(originalLine, toolRegex, (m, p1) => p1 + 'T' + newToolNum);
                    }
                }

                const targetH = newToolNum;
                if (toolInfo.hLineIndexes && toolInfo.hLineIndexes.length > 0) {
                    for (const hItem of toolInfo.hLineIndexes) {
                        const originalH = hItem.value;
                        const lineIdx = hItem.index;
                        if (originalH !== targetH && lineIdx >= 0 && lineIdx < newCncLines.length) {
                            const originalLine = newCncLines[lineIdx];
                            const hRegex = new RegExp(`(^|[^A-Za-z0-9])H\\s*0*${originalH}(?![0-9])`, 'i');
                            newCncLines[lineIdx] = replaceOutsideComments(originalLine, hRegex, (m, p1) => p1 + 'H' + targetH);
                        }
                    }
                }

                const targetD = newToolNum;
                if (toolInfo.dLineIndexes && toolInfo.dLineIndexes.length > 0) {
                    for (const dItem of toolInfo.dLineIndexes) {
                        const originalD = dItem.value;
                        const lineIdx = dItem.index;
                        if (originalD !== targetD && lineIdx >= 0 && lineIdx < newCncLines.length) {
                            const originalLine = newCncLines[lineIdx];
                            const dRegex = new RegExp(`(^|[^A-Za-z0-9])D\\s*0*${originalD}(?![0-9])`, 'i');
                            newCncLines[lineIdx] = replaceOutsideComments(originalLine, dRegex, (m, p1) => p1 + 'D' + targetD);
                        }
                    }
                }
            }
            return newCncLines;
        }
        ```
    5.  **Eilučių segmentavimo funkcija (`segmentCncProgram(lines)`)**:
        ```javascript
        function segmentCncProgram(lines) {
            const sortedTools = Object.keys(analyzedToolData)
                .map(key => ({
                    id: key,
                    lineNumber: analyzedToolData[key].lineNumber,
                    name: analyzedToolData[key].name || ''
                }))
                .sort((a, b) => a.lineNumber - b.lineNumber);

            if (sortedTools.length === 0) {
                return { headerLines: lines, toolBlocks: [], footerLines: [] };
            }

            const toolStartIndices = sortedTools.map(tool => {
                let start = tool.lineNumber - 1;
                let cur = start - 1;
                while (cur >= 0) {
                    const stripped = stripComments(lines[cur]);
                    if (stripped === '') {
                        start = cur;
                        cur--;
                    } else {
                        break;
                    }
                }
                return start;
            });

            const headerLines = lines.slice(0, toolStartIndices[0]);

            let m30Index = -1;
            const m30Regex = /(^|[^A-Za-z0-9])M\s*30(?![0-9])/i;
            for (let i = lines.length - 1; i >= toolStartIndices[toolStartIndices.length - 1]; i--) {
                if (m30Regex.test(stripComments(lines[i]))) {
                    m30Index = i;
                    break;
                }
            }

            const toolBlocks = [];
            for (let i = 0; i < sortedTools.length; i++) {
                const start = toolStartIndices[i];
                let end;
                if (i < sortedTools.length - 1) {
                    end = toolStartIndices[i + 1];
                } else {
                    end = m30Index !== -1 ? m30Index + 1 : lines.length;
                }
                toolBlocks.push({
                    name: sortedTools[i].name,
                    lines: lines.slice(start, end)
                });
            }

            const footerLines = m30Index !== -1 ? lines.slice(m30Index + 1) : [];

            return { headerLines, toolBlocks, footerLines };
        }
        ```
    6.  **G55 kodo generavimo funkcija (`generateG55CncProgram()`)**:
        ```javascript
        function generateG55CncProgram() {
            const g54DetectRegex = /(^|[^A-Za-z0-9])G\s*0*54(?!\.[0-9]|\s*P[0-9]|\d)/i;
            const g55DetectRegex = /(^|[^A-Za-z0-9])G\s*0*55(?!\.[0-9]|\s*P[0-9]|\d)/i;

            const hasG54 = originalCncLines.some(line => g54DetectRegex.test(stripComments(line)));
            if (!hasG54) {
                throw new Error('Klaida: Programoje nerasta G54 komandų!');
            }

            const hasG55 = originalCncLines.some(line => g55DetectRegex.test(stripComments(line)));
            if (hasG55) {
                throw new Error('Klaida: Programoje jau yra G55 komandų!');
            }

            const updatedLines = getUpdatedLinesBase();
            const { headerLines, toolBlocks, footerLines } = segmentCncProgram(updatedLines);

            const tableMoveRegex = /^\s*(G91\s+)?G28\s+(?:X0\.\s+)?Y0\.(?:\s+A0\.)?\s*$/i;
            const m30Regex = /(^|[^A-Za-z0-9])M\s*30(?![0-9])/gi;
            const g54ReplaceRegex = /(^|[^A-Za-z0-9])G\s*0*54(?!\.[0-9]|\s*P[0-9]|\d)/gi;

            let combinedLines = [...headerLines];

            for (let i = 0; i < toolBlocks.length; i++) {
                const block = toolBlocks[i];
                const isLastTool = (i === toolBlocks.length - 1);

                // 1. G54 blokas
                let g54Lines = [...block.lines];
                if (isLastTool) {
                    g54Lines = g54Lines
                        .filter(line => !tableMoveRegex.test(stripComments(line)))
                        .map(line => replaceOutsideComments(line, m30Regex, '$1M01'));
                }
                combinedLines.push(...g54Lines);

                // 2. G55 blokas
                let g55Lines = [];
                let commentUpdated = false;

                for (let line of block.lines) {
                    let newLine = replaceOutsideComments(line, g54ReplaceRegex, '$1G55');

                    if (!commentUpdated && block.name && newLine.includes('(' + block.name + ')')) {
                        newLine = newLine.replace('(' + block.name + ')', '(' + block.name + ') (G55)');
                        commentUpdated = true;
                    }

                    g55Lines.push(newLine);
                }

                if (!commentUpdated) {
                    const tIndex = g55Lines.findIndex(line => /(^|[^A-Za-z])T\d+/i.test(stripComments(line)));
                    if (tIndex !== -1) {
                        g55Lines.splice(tIndex, 0, '(G55)');
                    } else {
                        g55Lines.unshift('(G55)');
                    }
                }

                combinedLines.push(...g55Lines);
            }

            combinedLines.push(...footerLines);

            combinedLines = applyProgramOutputRules(combinedLines);
            return combinedLines.join('\r\n');
        }
        ```
    7.  **Iškarpinės ir pranešimų funkcija (`copyG55CncProgram()`)**:
        ```javascript
        function copyG55CncProgram() {
            if (!originalCncLines || originalCncLines.length === 0 || Object.keys(analyzedToolData).length === 0) {
                showCopyFeedback('Pirma išanalizuokite programą!', true);
                return;
            }

            let newProgramText;
            try {
                newProgramText = generateG55CncProgram();
            } catch (err) {
                showCopyFeedback(err.message, true);
                return;
            }

            const toolCount = Object.keys(analyzedToolData).length;

            navigator.clipboard.writeText(newProgramText)
                .then(() => {
                    showCopyFeedback(`Nukopijuota su G55! (Dubliuota įrankių: ${toolCount})`, false);
                })
                .catch(err => {
                    console.error('Klaida kopijuojant programą:', err);
                    showCopyFeedback('Klaida kopijuojant programą!', true);
                });
        }
        ```

--------------------------------------------------------------------------------

### Verification Plan

#### 1. Rankinė patikra naršyklėje (Manual Functional Verification Matrix)

*   **Test Case 1: Standartinė 2 įrankių programa su G54**:
    - *Įvestis*: Programa su `T1 M6`, `G43 H1`, `G54`, `M01` ir `T2 M6`, `G43 H2`, `G54`, `M30`.
    - *Veiksmas*: Paspausti „Pridėti G55 ir kopijuoti“.
    - *Tikėtinas rezultatas*: Iškarpinėje atsiranda 4 blokų seka: `T1 (G54) -> T1 (G55) -> T2 (G54) -> T2 (G55)`. G55 blokai turi `G55` koordinates ir `(G55)` komentaruose. Paskutinio G54 bloko `M30` pakeistas į `M01`, o galutinis `M30` ir `%` yra po paskutinio G55 bloko.
*   **Test Case 2: Vartotojo redaguotų T, H, D parametrų pritaikymas**:
    - *Įvestis*: `T191 M6`, `G43 H1`, `G54`.
    - *Veiksmas*: Pakeisti `T191` į `T2`, spausti „Pridėti G55 ir kopijuoti“.
    - *Tikėtinas rezultatas*: Tiek G54, tiek G55 bloke įrankis tampa `T2 M6`, o ilgio kompensacija – `G43 H2`.
*   **Test Case 3: Išplėstinių koordinačių (`G54.1 P1`) apsauga**:
    - *Įvestis*: Eilutė `G0 G90 G54 X0. Y0.` ir `G54.1 P1 Z10.`.
    - *Veiksmas*: Generuoti G55.
    - *Tikėtinas rezultatas*: `G54` virsta `G55`, o `G54.1 P1` lieka griežtai nepakeistas.
*   **Test Case 4: Komentarų turinio apsauga ir formavimo taisyklės**:
    - *Įvestis*: `(G54 FREZAVIMAS)` ir `G54 X10.`.
    - *Veiksmas*: Generuoti G55.
    - *Tikėtinas rezultatas*: Komentaras tampa `(G54 FREZAVIMAS) (G55)`, o kodo `G54` tampa `G55`. Nėra jokių neleistinų dvigubų skliaustų `((...))`.
*   **Test Case 5: Paskutinio įrankio stalo išvažiavimo (`G28 Y0.`) valdymas**:
    - *Įvestis*: Paskutinio įrankio pabaigoje yra `G91 G28 Z0.` ir `G28 Y0. \n M30`.
    - *Veiksmas*: Generuoti G55.
    - *Tikėtinas rezultatas*: G54 bloke lieka `G91 G28 Z0. \n M01` (be `G28 Y0.`), o `G28 Y0. \n M30 \n %` išvedama po G55 bloko.
*   **Test Case 6: Apsauginė patikra – programoje nėra G54**:
    - *Įvestis*: Programa be `G54` komandų.
    - *Veiksmas*: Paspausti „Pridėti G55 ir kopijuoti“.
    - *Tikėtinas rezultatas*: Parodomas klaidos pranešimas `Klaida: Programoje nerasta G54 komandų!`, kodas nekopijuojamas.
*   **Test Case 7: Apsauginė patikra – tuščias laukas arba neanalizuota programa**:
    - *Įvestis*: Tuščias įvesties laukas.
    - *Veiksmas*: Paspausti „Pridėti G55 ir kopijuoti“.
    - *Tikėtinas rezultatas*: Parodomas pranešimas `Pirma išanalizuokite programą!`.
*   **Test Case 8: UI ir mygtukų išdėstymas**:
    - *Veiksmas*: Atverti `cnc_analize.html` naršyklėje.
    - *Tikėtinas rezultatas*: Mygtukas „Pridėti G55 ir kopijuoti“ yra dešinėje pusėje tiesiai po „Kopijuoti redaguotą kodą“, tvarkingai suderintas su bendru dizainu.
*   **Test Case 9: Vieno įrankio programa (1-tool program)**:
    - *Įvestis*: Programa su vienu `T1 M6`, `G54`, `G91 G28 Z0.`, `G28 Y0.`, `M30`.
    - *Veiksmas*: Paspausti „Pridėti G55 ir kopijuoti“.
    - *Tikėtinas rezultatas*: Sugeneruojami du blokai (`T1 G54` ir `T1 G55`). Pirmame bloke `M30` pakeistas į `M01` ir `G28 Y0.` pašalintas; antrame bloke yra `G55`, `G28 Y0. \n M30 \n %`.
*   **Test Case 10: Pasikartojantis tas pats įrankis (Multiple Instances)**:
    - *Įvestis*: Programa, kurioje `T1 M6` kviečiamas rupiam apdirbimui, po to `T2 M6`, po to vėl `T1 M6` švariam apdirbimui.
    - *Veiksmas*: Pernumeruoti pirmą `T1` į `T10`, antrą `T1` į `T11`. Paspausti „Pridėti G55 ir kopijuoti“.
    - *Tikėtinas rezultatas*: Sukuriamos 3 įrankių poros (iš viso 6 blokai). Kiekvienas blokas atitinka savo pernumeruotą T/H/D reikšmę.
*   **Test Case 11: Iškarpinės API klaidos apdorojimas**:
    - *Veiksmas*: Simuliuoti `navigator.clipboard.writeText` atmetimą (`Promise.reject()`).
    - *Tikėtinas rezultatas*: Parodomas raudonas pranešimas `Klaida kopijuojant programą!`.

#### 2. Realaus failo regresinis testas

*   Įklijuoti visą [`T4030101011_1OP.NC`](file:///d:/_app/ai/cnc/doc/T4030101011_1OP.NC) failo turinį (~1400 eilučių, 16 įrankių).
*   *Veiksmas*: Pernumeruoti kelis įrankius ir paspausti „Pridėti G55 ir kopijuoti“.
*   *Priėmimo kriterijus*:
    - Sugeneruojama 32 įrankių seka (16 porų G54 / G55).
    - Visi G55 blokai turi teisingas `G55` koordinates ir `(G55)` žymas.
    - Visi T, H, D numeriai idealiai atitinka vartotojo nustatymus abiejuose blokuose.
    - Tarp pirmo ir antro ruošinio paskutiniame G54 bloke yra `M01`, o galutinis `G28 Y0.`, `M30` ir `%` – tik pačiame faile gale.
