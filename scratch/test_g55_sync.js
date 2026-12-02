const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// 1. Užkrauname public/index.html ir ištraukiame JavaScript kodą
const htmlPath = path.resolve(__dirname, '../public/index.html');
const htmlContent = fs.readFileSync(htmlPath, 'utf8');

const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/i);
if (!scriptMatch) {
    console.error('KLAIDA: Nepavyko rasti <script> bloko faile public/index.html');
    process.exit(1);
}
const scriptCode = scriptMatch[1];

function createSandbox() {
    const elements = {};
    function getEl(id) {
        if (!elements[id]) {
            elements[id] = {
                id,
                value: '',
                innerHTML: '',
                textContent: '',
                style: {},
                classList: {
                    classes: new Set(),
                    add(c) { this.classes.add(c); },
                    remove(c) { this.classes.delete(c); },
                    toggle(c, force) {
                        if (force === undefined) {
                            if (this.classes.has(c)) this.classes.delete(c);
                            else this.classes.add(c);
                        } else if (force) {
                            this.classes.add(c);
                        } else {
                            this.classes.delete(c);
                        }
                    },
                    contains(c) { return this.classes.has(c); }
                },
                disabled: false
            };
        }
        return elements[id];
    }

    let clipboardText = null;
    let clipboardReject = false;

    const sandbox = {
        console,
        setTimeout,
        clearTimeout,
        parseInt,
        parseFloat,
        isNaN,
        Date,
        Math,
        String,
        RegExp,
        Array,
        Object,
        document: {
            getElementById: (id) => getEl(id),
            querySelector: (selector) => {
                const match = selector.match(/data-tool-instance-id="([^"]+)"/);
                if (match) {
                    return {
                        outerHTML: '',
                    };
                }
                return null;
            }
        },
        navigator: {
            clipboard: {
                writeText: (text) => {
                    if (clipboardReject) {
                        return Promise.reject(new Error('Clipboard error'));
                    }
                    clipboardText = text;
                    return Promise.resolve();
                }
            }
        },
        setClipboardReject: (val) => { clipboardReject = val; },
        getClipboardText: () => clipboardText
    };

    // Apgaubiame scriptCode, kad eksportuotų vidinius kintamuosius ir funkcijas testavimui
    const wrappedCode = `
        ${scriptCode}
        this.__testExports = {
            get originalCncLines() { return originalCncLines; },
            set originalCncLines(v) { originalCncLines = v; },
            get analyzedToolData() { return analyzedToolData; },
            set analyzedToolData(v) { analyzedToolData = v; },
            stripComments,
            replaceOutsideComments,
            renderHBadge,
            analyzeCncProgram,
            updateToolInfo,
            getUpdatedLinesBase,
            segmentCncProgram,
            generateNewCncProgram,
            generateG55CncProgram,
            copyNewCncProgram,
            copyG55CncProgram,
            showCopyFeedback
        };
    `;

    const ctx = vm.createContext(sandbox);
    vm.runInContext(wrappedCode, ctx);

    return { sandbox, exports: sandbox.__testExports, getEl };
}

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
    try {
        await fn();
        console.log(`[PASS] ${name}`);
        passed++;
    } catch (err) {
        console.error(`[FAIL] ${name}:`, err.message);
        failed++;
    }
}

async function main() {
    console.log('=== PRADEDAMI G55 IR CNC ANALIZATORIAUS TESTAI ===\n');

    // TC-01: Standartinė 2 įrankių programa su G54
    await runTest('TC-01: Standartinė 2 įrankių programa su G54 dubliuojama poromis', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1001',
            '(TEST PROG)',
            'G21',
            'G0 G17 G40 G49 G80 G90',
            '(FIRST TOOL)',
            'T1 M6',
            'G0 G90 G54 X10. Y20. S1000 M3',
            'G43 H1 Z5.',
            'G1 Z-10. F200.',
            'G0 Z5.',
            'M5',
            'G91 G28 Z0. M09',
            'M01',
            '(SECOND TOOL)',
            'T2 M6',
            'G0 G90 G54 X30. Y40. S2000 M3',
            'G43 H2 Z5.',
            'G1 Z-15. F300.',
            'G0 Z5.',
            'M5',
            'G91 G28 Z0. M09',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        assert.strictEqual(Object.keys(exports.analyzedToolData).length, 2);

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        // 1. T1 G54
        const t1FirstIdx = lines.findIndex(l => /T1\s*M6/i.test(l));
        assert(t1FirstIdx !== -1, 'T1 turi būti rastas');
        assert(lines.slice(t1FirstIdx, t1FirstIdx + 5).some(l => /G54/i.test(l)), 'Pirmas T1 turi turėti G54');

        // 2. T1 G55 turi būti iškart po pirmo bloko
        const t1SecondIdx = lines.findIndex((l, idx) => idx > t1FirstIdx && /T1\s*M6/i.test(l));
        assert(t1SecondIdx !== -1, 'T1 G55 dublikatas turi atsirasti už T1 G54 bloko');
        assert(lines.slice(t1SecondIdx, t1SecondIdx + 5).some(l => /G55/i.test(l)), 'Antras T1 turi turėti G55');
        assert(lines.slice(t1SecondIdx - 2, t1SecondIdx + 1).some(l => /\(G55\)/i.test(l)), 'Komentaras turi turėti (G55)');

        // 3. T2 G54
        const t2FirstIdx = lines.findIndex(l => /T2\s*M6/i.test(l));
        assert(t2FirstIdx > t1SecondIdx, 'T2 turi eiti po T1 G55');
        assert(lines.slice(t2FirstIdx, t2FirstIdx + 5).some(l => /G54/i.test(l)), 'Pirmas T2 turi turėti G54');

        // 4. Paskutinio G54 bloko gale M30 turi tapti M01, o G28 Y0. pašalintas
        const t2SecondIdx = lines.findIndex((l, idx) => idx > t2FirstIdx && /T2\s*M6/i.test(l));
        assert(t2SecondIdx !== -1, 'T2 G55 turi būti sugeneruotas');
        const t2G54Slice = lines.slice(t2FirstIdx, t2SecondIdx);
        assert(!t2G54Slice.some(l => /M30/i.test(l)), 'Paskutiniame G54 bloke neturi likti M30');
        assert(t2G54Slice.some(l => /M01/i.test(l)), 'Paskutiniame G54 bloke turi būti M01');
        assert(!t2G54Slice.some(l => /G28\s+Y0\./i.test(l)), 'Paskutiniame G54 bloke neturi būti G28 Y0.');

        // 5. T2 G55 turi turėti G28  Y0. ir M30
        const t2G55Slice = lines.slice(t2SecondIdx);
        assert(t2G55Slice.some(l => /G28\s+Y0\./i.test(l)), 'Galiniame bloke turi būti G28 Y0.');
        assert(t2G55Slice.some(l => /M30/i.test(l)), 'Galiniame bloke turi būti M30');
    });

    // TC-02: Vartotojo redaguotų T, H, D parametrų pritaikymas
    await runTest('TC-02: Vartotojo pakeisti T, H, D pritaikomi ir G54, ir G55 blokams', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1002',
            '(TEST)',
            'G21',
            '(10 ENDMILL)',
            'T191 M6',
            'G0 G90 G54 X0. Y0.',
            'G43 H191 Z5.',
            'G41 D191 X10. Y10.',
            'G1 Z-5.',
            'G40 X0. Y0.',
            'M5',
            'G91 G28 Z0. M09',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        // Pernumeruojame T191 į T5
        const toolKey = Object.keys(exports.analyzedToolData)[0];
        exports.updateToolInfo(toolKey, '5');

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        // Turi būti 2 T iškvietimai su T5
        const tMatches = lines.filter(l => /(^|[^A-Za-z])T\s*5\b/i.test(l));
        assert.strictEqual(tMatches.length, 2, 'Turi būti 2 T5 iškvietimai (G54 ir G55)');

        // Neturi likti senų T191, H191, D191
        assert(!lines.some(l => /(^|[^A-Za-z])[THD]\s*191\b/i.test(l)), 'Neturi likti T191/H191/D191');

        // Turi atsirasti H5 ir D5
        const hMatches = lines.filter(l => /(^|[^A-Za-z])H\s*5\b/i.test(l));
        assert.strictEqual(hMatches.length, 2, 'Turi būti 2 H5');

        const dMatches = lines.filter(l => /(^|[^A-Za-z])D\s*5\b/i.test(l));
        assert.strictEqual(dMatches.length, 2, 'Turi būti 2 D5');
    });

    // TC-03: Išplėstinių koordinačių (G54.1 P1) apsauga
    await runTest('TC-03: G54.1 P1 koordinatės griežtai apsaugotos nuo pakeitimo į G55', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1003',
            'G21',
            'T1 M6',
            'G0 G90 G54 X0. Y0.',
            'G54.1 P1 Z10.',
            'G0 G90 G054 X5. Y5.',
            'M5',
            'G91 G28 Z0. M09',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        // Patikriname, kad G54.1 P1 yra išsaugotas abiejuose blokuose
        const g541Matches = lines.filter(l => /G54\.1\s*P1/i.test(l));
        assert.strictEqual(g541Matches.length, 2, 'G54.1 P1 turi likti nepakeistas');

        // Nėra neteisėtų G55.1
        assert(!lines.some(l => /G55\.1/i.test(l)), 'Neturi atsirasti G55.1');

        // G054 antrajame bloke turi tapti G55
        const g55Matches = lines.filter(l => /(^|[^A-Za-z0-9])G55\b/i.test(l));
        assert(g55Matches.length >= 2, 'G54 ir G054 turi būti pakeisti į G55 antrajame bloke');
    });

    // TC-04: Komentarų turinio apsauga ir formavimo taisyklės
    await runTest('TC-04: Komentarai skliaustuose nepažeidžiami, G55 dedamas atskiruose skliaustuose', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1004',
            'G21',
            '(G54 ROUGH MILL)',
            'T1 M6',
            'G0 G90 G54 X0. Y0.',
            'G1 Z-5. (CUT G54 DEPTH)',
            'M5',
            'G91 G28 Z0. M09',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        // Komentaras įrankio bloke
        assert(lines.some(l => l.includes('(G54 ROUGH MILL) (G55)')), 'Komentaras turi būti papildytas (G55)');
        assert(!lines.some(l => l.includes('((')), 'Neturi būti dvigubų įdėtinių skliaustų ((');

        // Komentaras eilutės gale (CUT G54 DEPTH) neturi virsti į G55
        assert(lines.some(l => l.includes('(CUT G54 DEPTH)')), 'Komentaro viduje esantis G54 neturi būti keičiamas');
    });

    // TC-05: Paskutinio įrankio stalo išvažiavimo (G28 Y0.) valdymas
    await runTest('TC-05: Paskutinio įrankio G54 bloke G28 Y0. pašalinamas, G91 G28 Z0. išsaugomas', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1005',
            'G21',
            'T1 M6',
            'G0 G90 G54 X0. Y0.',
            'M5',
            'G91 G28 Z0. M09',
            'G28 X0. Y0. A0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        const t1FirstIdx = lines.findIndex(l => /T1\s*M6/i.test(l));
        const t1SecondIdx = lines.findIndex((l, idx) => idx > t1FirstIdx && /T1\s*M6/i.test(l));

        const g54Block = lines.slice(t1FirstIdx, t1SecondIdx);
        assert(g54Block.some(l => /G91\s+G28\s+Z0\./i.test(l)), 'G54 blokas privalo išsaugoti G91 G28 Z0.');
        assert(!g54Block.some(l => /G28\s+(?:X0\.\s+)?Y0\./i.test(l)), 'G54 blokas neturi turėti stalo judesio');
        assert(g54Block.some(l => /M01/i.test(l)), 'G54 blokas turi baigtis M01');

        const g55Block = lines.slice(t1SecondIdx);
        assert(g55Block.some(l => /G28\s+Y0\./i.test(l)), 'G55 blokas privalo turėti stalo išvažiavimą');
        assert(g55Block.some(l => /M30/i.test(l)), 'G55 blokas turi baigtis M30');
    });

    // TC-06: Apsauginė patikra – programoje nėra G54
    await runTest('TC-06: Neradus G54 komandų, generavimas nutraukiamas su klaidos pranešimu', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1006',
            'G21',
            '(PROG WITHOUT G54)',
            'T1 M6',
            'G0 G90 G55 X0. Y0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        assert.throws(() => {
            exports.generateG55CncProgram();
        }, /Klaida: Programoje nerasta G54 komandų!/);

        // Tikriname copyG55CncProgram elgseną UI
        exports.copyG55CncProgram();
        const feedback = getEl('copyFeedback');
        assert.strictEqual(feedback.textContent, 'Klaida: Programoje nerasta G54 komandų!');
        assert(feedback.classList.contains('error'), 'Grįžtamasis ryšys turi turėti error klasę');
    });

    // TC-07: Apsauginė patikra – tuščias laukas arba neanalizuota programa
    await runTest('TC-07: Bandant kopijuoti be analizės parodomas pranešimas', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        exports.originalCncLines = [];
        exports.analyzedToolData = {};

        exports.copyG55CncProgram();
        const feedback = getEl('copyFeedback');
        assert.strictEqual(feedback.textContent, 'Pirma išanalizuokite programą!');
        assert(feedback.classList.contains('error'));
    });

    // TC-08: Apsauginė patikra – programoje jau yra G55
    await runTest('TC-08: Programoje jau esant G55, generavimas blokuojamas', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1008',
            'G21',
            'T1 M6',
            'G0 G90 G54 X0. Y0.',
            'G0 G90 G55 X10. Y10.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        assert.throws(() => {
            exports.generateG55CncProgram();
        }, /Klaida: Programoje jau yra G55 komandų!/);

        exports.copyG55CncProgram();
        const feedback = getEl('copyFeedback');
        assert.strictEqual(feedback.textContent, 'Klaida: Programoje jau yra G55 komandų!');
    });

    // TC-09: Vieno įrankio programa (1-tool program)
    await runTest('TC-09: Programa su vieninteliu įrankiu korektiškai suformuoja 2 blokus', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1009',
            'G21',
            '(ONLY ONE TOOL)',
            'T1 M6',
            'G0 G90 G54 X0. Y0. S1000 M3',
            'G43 H1 Z5.',
            'G1 Z-5. F100.',
            'M5',
            'G91 G28 Z0. M09',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        const t1Occurrences = lines.filter(l => /T1\s*M6/i.test(l));
        assert.strictEqual(t1Occurrences.length, 2, 'Turi būti sugeneruotos 2 T1 operacijos');

        // Pirmas T1 turi G54 ir M01, be G28 Y0.
        const firstM01 = lines.findIndex(l => /M01/i.test(l));
        assert(firstM01 !== -1, 'Turi būti M01 po pirmo T1');

        // Antras T1 turi G55 ir M30
        const m30Idx = lines.findIndex(l => /M30/i.test(l));
        assert(m30Idx > firstM01, 'M30 turi būti pačioje pabaigoje po antro T1');

        exports.copyG55CncProgram();
        await new Promise(r => setTimeout(r, 10)); // Palaukime kol Promise iškarpinės įvyks
        const feedback = getEl('copyFeedback');
        assert.strictEqual(feedback.textContent, 'Nukopijuota su G55! (Dubliuota įrankių: 1)');
        assert(feedback.classList.contains('success'));
    });

    // TC-10: Pasikartojantis tas pats įrankis kelis kartus
    await runTest('TC-10: Tas pats įrankis kelis kartus sukuria nepriklausomas poras', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1010',
            'G21',
            '(T1 ROUGH)',
            'T1 M6',
            'G0 G90 G54 X0. Y0.',
            'G43 H1 Z5.',
            'M01',
            '(T2 DRILL)',
            'T2 M6',
            'G0 G90 G54 X10. Y10.',
            'G43 H2 Z5.',
            'M01',
            '(T1 FINISH)',
            'T1 M6',
            'G0 G90 G54 X0. Y0.',
            'G43 H1 Z5.',
            'M5',
            'G91 G28 Z0. M09',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        assert.strictEqual(Object.keys(exports.analyzedToolData).length, 3);

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        // Turi būti 6 T iškvietimai (3 poros)
        const tCalls = lines.filter(l => /T\d+\s*M6/i.test(l));
        assert.strictEqual(tCalls.length, 6, 'Turi būti 6 įrankių iškvietimai (3 poros po 2)');
    });

    // TC-11: Realaus failo regresinis testas su T4030101011_1OP.NC
    await runTest('TC-11: Realaus failo T4030101011_1OP.NC dubliavimas (16 įrankių -> 32 blokai)', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const realFilePath = path.resolve(__dirname, '../doc/T4030101011_1OP.NC');
        if (!fs.existsSync(realFilePath)) {
            console.log('  [SKIP] Lokalus failas doc/T4030101011_1OP.NC nerastas (praleidžiama)');
            return;
        }
        const realFileGcode = fs.readFileSync(realFilePath, 'utf8');

        getEl('cncProgramInput').value = realFileGcode;
        exports.analyzeCncProgram(false);

        const toolKeys = Object.keys(exports.analyzedToolData);
        assert.strictEqual(toolKeys.length, 16, 'Originalus failas privalo turėti 16 įrankių');

        const resultG55 = exports.generateG55CncProgram();
        const lines = resultG55.split('\r\n');

        // 1. Tikriname bendrą įrankių skaičių sugeneruotame faile
        const tCalls = lines.filter(l => /(^|[^A-Za-z])T\d+\s*M6/i.test(l));
        assert.strictEqual(tCalls.length, 32, 'Sugeneruota programa privalo turėti 32 įrankių blokus (16 x 2)');

        // 2. G55 koordinačių atsiradimas
        const g55Lines = lines.filter(l => /(^|[^A-Za-z0-9])G55\b/i.test(l));
        assert(g55Lines.length >= 16, 'Turi būti bent 16 G55 eilučių');

        // 3. Programos pavadinimo komentaras (T4030101011_1OP) išsaugotas pradžioje
        assert(lines.slice(0, 10).some(l => l.includes('(T4030101011_1OP)')), 'Programos pavadinimas turi būti išsaugotas');

        // 4. Paskutinio G54 bloko pabaigoje M30 pakeistas į M01, o stalo išstūmimas pašalintas
        // Paskutinis G54 blokas yra 31-asis (indeksas 30 iš 32)
        const tIndices = [];
        lines.forEach((l, idx) => {
            if (/(^|[^A-Za-z])T\d+\s*M6/i.test(l)) tIndices.push(idx);
        });

        const lastG54Start = tIndices[30];
        const lastG55Start = tIndices[31];
        const lastG54Slice = lines.slice(lastG54Start, lastG55Start);

        assert(!lastG54Slice.some(l => /M30/i.test(l)), '31-ame bloke (paskutiniame G54) neturi būti M30');
        assert(lastG54Slice.some(l => /M01/i.test(l)), '31-ame bloke (paskutiniame G54) turi būti M01');
        assert(!lastG54Slice.some(l => /G28\s+Y0\./i.test(l)), '31-ame bloke (paskutiniame G54) neturi būti G28 Y0.');
        assert(lastG54Slice.some(l => /G91\s+G28\s+Z0\./i.test(l)), '31-ame bloke (paskutiniame G54) turi likti G91 G28 Z0.');

        // 5. Galutinis stalo judesys ir M30 yra tik 32-ajame bloke (paskutiniame G55)
        const lastG55Slice = lines.slice(lastG55Start);
        assert(lastG55Slice.some(l => /G28\s+Y0\./i.test(l)), 'Galutiniame G55 bloke turi būti G28 Y0.');
        assert(lastG55Slice.some(l => /M30/i.test(l)), 'Galutiniame G55 bloke turi būti M30');
        const nonEmptyLines = lines.filter(l => l.trim().length > 0);
        assert.strictEqual(nonEmptyLines[nonEmptyLines.length - 1], '%', 'Paskutinis simbolis turi būti %');

        // 6. Testuojame copyG55CncProgram sėkmės pranešimą
        exports.copyG55CncProgram();
        await new Promise(r => setTimeout(r, 10));
        const feedback = getEl('copyFeedback');
        assert.strictEqual(feedback.textContent, 'Nukopijuota su G55! (Dubliuota įrankių: 16)');
        assert(feedback.classList.contains('success'));
    });

    // TC-12: copyNewCncProgram regresinis testas (įsitikiname, kad senas funkcionalumas nesulūžo)
    await runTest('TC-12: copyNewCncProgram veikia stabiliai ir naudoja bendrą bazę', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const gcode = [
            '%',
            'O1012',
            'G21',
            '(ORIGINAL)',
            'T1 M6',
            'G0 G90 G54 X0. Y0.',
            'G43 H1 Z5.',
            'M30',
            '%'
        ].join('\n');

        getEl('cncProgramInput').value = gcode;
        exports.analyzeCncProgram(false);

        exports.copyNewCncProgram();
        await new Promise(r => setTimeout(r, 10));
        const feedback = getEl('copyFeedback');
        assert.strictEqual(feedback.textContent, 'Nukopijuota!');
        assert(feedback.classList.contains('success'));

        const copied = sandbox.getClipboardText();
        assert(copied.includes('T1 M6'), 'Originalus įrankis nukopijuotas');
        assert(copied.includes('M30'), 'M30 išsaugotas');
    });

    console.log(`\n=== TESTŲ REZULTATAI: ${passed} PRAĖJO, ${failed} NEPAVYKO ===`);
    if (failed > 0) {
        process.exit(1);
    }
}

main();
