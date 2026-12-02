const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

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
                value: id === 'materialSelect' ? 'aluminum' : '',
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

    const sandbox = {
        console,
        setTimeout,
        clearTimeout,
        parseInt,
        parseFloat,
        isNaN,
        Number,
        Date,
        Math,
        String,
        RegExp,
        Array,
        Object,
        Set,
        document: {
            getElementById: (id) => getEl(id),
            querySelector: (selector) => {
                const match = selector.match(/data-tool-instance-id="([^"]+)"/);
                if (match) {
                    return { outerHTML: '' };
                }
                return null;
            }
        },
        navigator: {
            clipboard: {
                writeText: (text) => {
                    clipboardText = text;
                    return Promise.resolve();
                }
            }
        },
        getClipboardText: () => clipboardText
    };

    const wrappedCode = `
        ${scriptCode}
        this.__testExports = {
            get originalCncLines() { return originalCncLines; },
            get analyzedToolData() { return analyzedToolData; },
            get selectedMaterial() { return selectedMaterial; },
            set selectedMaterial(v) { selectedMaterial = v; },
            getRecommendedDrillParams,
            formatCncDecimal,
            detectMaterialFromLines,
            parseHeaderToolDiameters,
            extractDrillDiameter,
            evaluateDrillTool,
            onMaterialChange,
            updateDrillDiameter,
            applyDrillFix,
            clearDrillFix,
            applyAllDrillFixes,
            toggleDeleteTool,
            analyzeCncProgram,
            generateNewCncProgram,
            generateG55CncProgram,
            copyNewCncProgram,
            copyG55CncProgram,
            clearCncProgramInput
        };
    `;

    const ctx = vm.createContext(sandbox);
    vm.runInContext(wrappedCode, ctx);
    return { sandbox, exports: ctx.__testExports, getEl };
}

async function runAllTests() {
    let passed = 0;
    let failed = 0;

    async function runTest(name, fn) {
        try {
            await fn();
            console.log(`[PASS] ${name}`);
            passed++;
        } catch (err) {
            console.error(`[FAIL] ${name}`);
            console.error('  ->', err.stack || err.message);
            failed++;
        }
    }

    console.log('=== PRADEDAMI ID-009 (GRĄŽTAI) IR ID-010 (IŠTRYNIMAS) TESTAI ===\n');

    // TD-01: Grąžtų lentelių tikslumas prieš GARANT 114150 ir 114400 PDF
    await runTest('TD-01: Grąžtų S/F/Q skaičiavimas atitinka GARANT 114150 ir 114400 lenteles', async () => {
        const { exports } = createSandbox();

        const aluCases = [
            [2, 7166, 215, 1],
            [5, 2866, 201, 2.5],
            [6.5, 2205, 154, 3.25],
            [9, 1592, 159, 4.5],
            [14, 1024, 164, 7]
        ];
        for (const [d, s, f, q] of aluCases) {
            const p = exports.getRecommendedDrillParams(d, 'aluminum');
            assert.strictEqual(p.outOfRange, false);
            assert.strictEqual(p.s, s, `Alu Ø${d} S`);
            assert.strictEqual(p.f, f, `Alu Ø${d} F`);
            assert.strictEqual(p.q, q, `Alu Ø${d} Q`);
        }

        const steelCases = [
            [4.2, 1896, 57, 2.1],
            [6.5, 1225, 86, 3.25],
            [12, 663, 106, 6]
        ];
        for (const [d, s, f, q] of steelCases) {
            const p = exports.getRecommendedDrillParams(d, 'steel');
            assert.strictEqual(p.outOfRange, false);
            assert.strictEqual(p.s, s, `Steel Ø${d} S`);
            assert.strictEqual(p.f, f, `Steel Ø${d} F`);
            assert.strictEqual(p.q, q, `Steel Ø${d} Q`);
        }

        const inoxCases = [
            [2, 1911, 57, 1],
            [4.2, 910, 55, 2.1],
            [6.8, 562, 79, 3.4],
            [10, 382, 76, 5],
            [11, 347, 69, 5.5]
        ];
        for (const [d, s, f, q] of inoxCases) {
            const p = exports.getRecommendedDrillParams(d, 'inox');
            assert.strictEqual(p.outOfRange, false);
            assert.strictEqual(p.s, s, `INOX Ø${d} S`);
            assert.strictEqual(p.f, f, `INOX Ø${d} F`);
            assert.strictEqual(p.q, q, `INOX Ø${d} Q`);
        }

        assert.strictEqual(exports.getRecommendedDrillParams(1.5, 'aluminum').outOfRange, true);
        assert.strictEqual(exports.getRecommendedDrillParams(15, 'steel').outOfRange, true);
        assert.strictEqual(exports.getRecommendedDrillParams(12, 'inox').outOfRange, true);
    });

    // TD-02: Ciklų G73/G83 atpažinimas ir G81/G84/G1 ignoravimas
    await runTest('TD-02: Atpažįsta tik G73 ir G83, neįtraukia G81, G84 ir G1', async () => {
        const { exports, getEl } = createSandbox();
        getEl('cncProgramInput').value = [
            '%',
            'O0',
            '(TEST_CYCLES)',
            'G21',
            '(3.15 C)',
            'T8 M6',
            'G0 G90 G54 X0. Y0. S3000 M3',
            'G43 H8 Z2.',
            'G99 G81 Z-2. R2. F100.',
            'G80',
            'M01',
            '(M5)',
            'T261 M6',
            'G0 G90 G54 X0. Y0. S300 M3',
            'G43 H261 Z2.',
            'G98 G84 Z-15. R2. F240.',
            'G80',
            'M01',
            '(6.5 GR)',
            'T118 M6',
            'G0 G90 G54 X0. Y0. S2200 M3',
            'G43 H118 Z2.',
            'G99 G83 Z-20. R2. Q3.25 F155.',
            'G80',
            'M01',
            '(5 GR)',
            'T100 M6',
            'G0 G90 G54 X0. Y0. S1000 M3',
            'G43 H100 Z2.',
            'G99 G73 Z-18. R2. Q2.5 F100.',
            'G80',
            'M30',
            '%'
        ].join('\n');

        exports.analyzeCncProgram(false);

        assert.strictEqual(exports.analyzedToolData['T8'].isDrillCycle, false);
        assert.strictEqual(exports.analyzedToolData['T261'].isDrillCycle, false);
        assert.strictEqual(exports.analyzedToolData['T118'].isDrillCycle, true);
        assert.strictEqual(exports.analyzedToolData['T118'].drillDiameter, 6.5);
        assert.strictEqual(exports.analyzedToolData['T100'].isDrillCycle, true);
        assert.strictEqual(exports.analyzedToolData['T100'].drillCycleLines[0].cycle, 'G73');
        assert.strictEqual(exports.analyzedToolData['T100'].drillDiameter, 5);
    });

    // TD-03: Diametro ištraukimas iš antraštės, komentarų ir saugus null intervalams
    await runTest('TD-03: Teisingas diametro ištraukimas iš antraštės ir komentarų', async () => {
        const { exports } = createSandbox();
        const header = [
            '(T118|6.5 DRILL|H118|D118|TOOL DIA. - 6.5)',
            '(T106|5.5 DRILL|H106|D106|TOOL DIA. - 5.5)'
        ];
        const headerMap = exports.parseHeaderToolDiameters(header, 2);
        assert.strictEqual(headerMap[118], 6.5);
        assert.strictEqual(headerMap[106], 5.5);

        assert.strictEqual(exports.extractDrillDiameter({ originalToolId: 118, name: 'GR' }, headerMap), 6.5);
        assert.strictEqual(exports.extractDrillDiameter({ originalToolId: 148, name: '9 GR' }, {}), 9);
        assert.strictEqual(exports.extractDrillDiameter({ originalToolId: 106, name: '5.5GR' }, {}), 5.5);
        assert.strictEqual(exports.extractDrillDiameter({ originalToolId: 175, name: '14-15 GR IKI PUSES' }, {}), null);
    });

    // TD-04: Realaus failo T4030101011_1OP.NC patikra (be melagingų įspėjimų)
    await runTest('TD-04: Realaus failo T4030101011_1OP.NC grąžtai (Alu) praeina be melagingų įspėjimų', async () => {
        const realPath = path.resolve(__dirname, '../doc/T4030101011_1OP.NC');
        if (!fs.existsSync(realPath)) {
            console.log('  [SKIP] Lokalus failas doc/T4030101011_1OP.NC nerastas');
            return;
        }
        const { exports, getEl } = createSandbox();
        getEl('cncProgramInput').value = fs.readFileSync(realPath, 'utf8');
        exports.analyzeCncProgram(false);

        for (const id of ['T148', 'T100', 'T175']) {
            const t = exports.analyzedToolData[id];
            assert(t && t.isDrillCycle, `${id} turi būti gręžimo ciklas`);
            const ev = exports.evaluateDrillTool(t, 'aluminum');
            assert.strictEqual(ev.status, 'ok', `${id} (${t.name}) turi būti ok, gauta: ${JSON.stringify(ev)}`);
        }
    });

    // TD-05: Realaus failo T301000009M1_1OP.NC patikra ir pataisymas
    await runTest('TD-05: Realaus failo T301000009M1_1OP.NC klaidingi greičiai pagaunami ir pataisomi', async () => {
        const realPath = path.resolve(__dirname, '../doc/T301000009M1_1OP.NC');
        if (!fs.existsSync(realPath)) {
            console.log('  [SKIP] Lokalus failas doc/T301000009M1_1OP.NC nerastas');
            return;
        }
        const { exports, getEl } = createSandbox();
        getEl('materialSelect').value = 'steel';
        getEl('cncProgramInput').value = fs.readFileSync(realPath, 'utf8');
        exports.analyzeCncProgram(false);

        assert.strictEqual(exports.selectedMaterial, 'aluminum', 'Turi automatiškai aptikti ALUMINUM iš antraštės');
        assert.strictEqual(exports.evaluateDrillTool(exports.analyzedToolData['T118']).status, 'mismatch');
        assert.strictEqual(exports.evaluateDrillTool(exports.analyzedToolData['T110']).status, 'mismatch');
        assert.strictEqual(exports.evaluateDrillTool(exports.analyzedToolData['T92']).status, 'mismatch');

        exports.applyAllDrillFixes();
        const updated = exports.generateNewCncProgram();
        assert(updated.includes('S2205 M3'), 'T118 turi gauti S2205');
        assert(updated.includes('G99 G83 Z-17. R2. Q3.25 F154.'), 'T118 turi gauti Q3.25 ir F154.');
        assert(updated.includes('S2471 M3'), 'T110 turi gauti S2471');
        assert(updated.includes('G99 G83 Z-17. R2. Q2.9 F173.'), 'T110 turi gauti Q2.9 ir F173.');
    });

    // TD-06: S, F, Q keitimas G73 ir G83 eilutėse, komentarų apsauga, Q įterpimas, atšaukimas ir G55
    await runTest('TD-06: S/F/Q keitimas G73/G83, Q įterpimas, atšaukimas ir G55 suderinamumas', async () => {
        const { exports, getEl } = createSandbox();
        getEl('materialSelect').value = 'steel';
        getEl('cncProgramInput').value = [
            '%',
            'O0',
            '(T1001_1OP)',
            'G21',
            '(6 GR S1000 F50.)',
            'T10 M6',
            'G0 G90 G54 X0. Y0. S5000 M3 (KOMENTARAS S5000)',
            'G43 H10 Z3.',
            'G99 G73 Z-18. R3. F500. (F500. Q1.)',
            'G80',
            'G91 G28 Z0. M9',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        exports.analyzeCncProgram(false);
        const ev = exports.evaluateDrillTool(exports.analyzedToolData['T10'], 'steel');
        assert.strictEqual(ev.status, 'mismatch');
        assert.strictEqual(ev.rec.s, 1327);
        assert.strictEqual(ev.rec.f, 93);
        assert.strictEqual(ev.rec.q, 3);

        exports.applyDrillFix('T10');
        const out = exports.generateNewCncProgram();
        assert(out.includes('S1327 M3 (KOMENTARAS S5000)'), 'S keičiamas tik už komentaro ribų');
        assert(out.includes('G99 G73 Z-18. R3. Q3. F93. (F500. Q1.)'), 'Q3. įterpiamas su tašku, F93. pakeičiamas, komentaras saugus');

        const outG55 = exports.generateG55CncProgram();
        const sMatches = outG55.match(/S1327/g) || [];
        assert.strictEqual(sMatches.length, 2, 'G54 ir G55 blokai abu turi S1327');

        exports.clearDrillFix('T10');
        const restoredOut = exports.generateNewCncProgram();
        assert(restoredOut.includes('S5000 M3'), 'Po atšaukimo grįžta pradinis S5000');
        assert(restoredOut.includes('G99 G73 Z-18. R3. F500.'), 'Po atšaukimo grįžta pradinis F500.');
    });

    // TD-07: Vidurinio, pirmojo ir paskutinio įrankio ištrynimas (ID-010)
    await runTest('TD-07: Įrankio ištrynimas (vidurinis, pirmas, paskutinis ir atstatymas)', async () => {
        const { exports, getEl } = createSandbox();
        getEl('cncProgramInput').value = [
            '%',
            'O0',
            '(T2002_1OP)',
            'G21',
            'G0 G17 G40 G49 G80 G90',
            '(80 FACE)',
            'T1 M6',
            'G0 G90 G54 X0. Y0. S800 M3',
            'G43 H1 Z2.',
            'G1 Z-1. F500.',
            'G91 G28 Z0. M9',
            'M01',
            '(BLOGAS GRAZTAS)',
            'T10 M6',
            'G0 G90 G54 X10. Y10. S1000 M3',
            'G43 H10 Z2.',
            'G99 G83 Z-10. R2. Q2. F100.',
            'G80',
            'G91 G28 Z0. M9',
            'M01',
            '(16 FR)',
            'T20 M6',
            'G0 G90 G54 X20. Y20. S3000 M3',
            'G43 H20 Z2.',
            'G1 Z-5. F800.',
            'G91 G28 Z0. M9',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        exports.analyzeCncProgram(false);

        // 1. Ištriname vidurinį (T10)
        exports.toggleDeleteTool('T10');
        let out = exports.generateNewCncProgram();
        assert(!out.includes('T10 M6') && !out.includes('(BLOGAS GRAZTAS)'), 'Vidurinis įrankis turi būti visiškai pašalintas');
        assert(out.includes('T1 M6') && out.includes('T20 M6'), 'Kiti įrankiai išlieka');

        // 2. Ištriname dar ir paskutinį (T20) -> T1 turi perimti G28 Y0. ir M30
        exports.toggleDeleteTool('T20');
        out = exports.generateNewCncProgram();
        assert(!out.includes('T20 M6') && !out.includes('(16 FR)'), 'Paskutinis įrankis turi būti pašalintas');
        assert(!out.includes('M01'), 'Likęs paskutinis įrankis neturi baigtis M01');
        assert(out.includes('G28 Y0.\r\nM30\r\n%'), 'Paskutinio įrankio G28 Y0. ir M30 perkelti į T1, % išsaugotas');

        // 3. Atstatome T20 ir ištriname pirmąjį (T1) -> antraštė turi išlikti
        exports.toggleDeleteTool('T20');
        exports.toggleDeleteTool('T1');
        out = exports.generateNewCncProgram();
        assert(!out.includes('T1 M6') && !out.includes('(80 FACE)'), 'Pirmasis įrankis turi būti pašalintas');
        assert(out.includes('(T2002_1OP)') && out.includes('G21') && out.includes('G0 G17 G40 G49 G80 G90'), 'Antraštė išsaugota');
        assert(out.includes('T20 M6'), 'Paskutinis įrankis išliko');
    });

    // TD-08: Visų įrankių ištrynimo klaida ir ištrynimas su G55 dubliavimu
    await runTest('TD-08: Visų įrankių ištrynimas meta klaidą; ištrynimas + G55 dubliuoja tik aktyvius', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        getEl('cncProgramInput').value = [
            '%',
            'O0',
            '(T3003_1OP)',
            'G21',
            '(80 FACE)',
            'T1 M6',
            'G0 G90 G54 X0. Y0. S800 M3',
            'G43 H1 Z2.',
            'G1 Z-1. F500.',
            'G91 G28 Z0. M9',
            'M01',
            '(10 FR)',
            'T2 M6',
            'G0 G90 G54 X10. Y10. S2000 M3',
            'G43 H2 Z2.',
            'G1 Z-2. F400.',
            'G91 G28 Z0. M9',
            'G28 Y0.',
            'M30',
            '%'
        ].join('\n');

        exports.analyzeCncProgram(false);

        // Ištriname T2 ir kopijuojame su G55 -> turi dubliuoti tik T1
        exports.toggleDeleteTool('T2');
        await exports.copyG55CncProgram();
        const clip = sandbox.getClipboardText();
        assert(!clip.includes('T2 M6'), 'Ištrintas T2 negali patekti į G55 programą');
        assert((clip.match(/T1 M6/g) || []).length === 2, 'Likęs T1 turi būti dubliuotas į G54 ir G55');
        assert(getEl('copyFeedback').textContent.includes('Dubliuota įrankių: 1'), 'Skaitiklis turi rodyti 1 aktyvų įrankį');

        // Ištriname ir T1 -> turi mesti klaidą
        exports.toggleDeleteTool('T1');
        assert.throws(() => exports.generateNewCncProgram(), /Pašalinti visi įrankiai/);
        assert.throws(() => exports.generateG55CncProgram(), /Pašalinti visi įrankiai/);
    });

    console.log(`\n=== TESTŲ REZULTATAI: ${passed} PRAĖJO, ${failed} NEPAVYKO ===`);
    process.exit(failed > 0 ? 1 : 0);
}

runAllTests();
