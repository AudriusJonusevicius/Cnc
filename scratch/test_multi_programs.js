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
                readOnly: false,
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
                disabled: false,
                checked: false,
                focus: () => {}
            };
        }
        return elements[id];
    }

    let dirWrittenFiles = {};
    let dirPickerCalls = [];
    let dirPickerError = null;
    let dirEntries = [];
    let removedEntries = [];
    let confirmCalls = [];
    let confirmResult = true;
    let launchConsumer = null;

    const windowObj = {
        location: { protocol: 'https:' },
        addEventListener: () => {},
        confirm: (msg) => {
            confirmCalls.push(msg);
            return confirmResult;
        },
        launchQueue: {
            setConsumer: (fn) => { launchConsumer = fn; }
        },
        showDirectoryPicker: async (opts) => {
            dirPickerCalls.push(opts);
            if (dirPickerError) throw dirPickerError;
            return {
                name: 'USB_DRIVE',
                values: async function* () {
                    for (const e of dirEntries) {
                        yield e;
                    }
                },
                removeEntry: async (name) => {
                    removedEntries.push(name);
                },
                getFileHandle: async (fileName) => ({
                    createWritable: async () => ({
                        write: async (content) => { dirWrittenFiles[fileName] = content; },
                        close: async () => {}
                    })
                })
            };
        }
    };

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
        Blob: function (parts, opts) { this.parts = parts; this.type = opts && opts.type; },
        URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
        window: windowObj,
        document: {
            body: {
                classList: { classes: new Set(), toggle() {}, contains() { return false; } },
                appendChild: () => {},
                removeChild: () => {}
            },
            getElementById: (id) => getEl(id),
            querySelector: (selector) => {
                const match = selector.match(/data-tool-instance-id="([^"]+)"/);
                if (match) return { outerHTML: '' };
                return null;
            },
            createElement: () => ({ href: '', download: '', click() {} })
        },
        navigator: {
            clipboard: { writeText: () => Promise.resolve() },
            serviceWorker: { register: () => Promise.resolve() }
        },
        getDirWrittenFiles: () => dirWrittenFiles,
        resetDirWrittenFiles: () => { dirWrittenFiles = {}; },
        getDirPickerCalls: () => dirPickerCalls,
        setDirPickerError: (e) => { dirPickerError = e; },
        setDirEntries: (entries) => { dirEntries = entries; },
        getRemovedEntries: () => removedEntries,
        resetRemovedEntries: () => { removedEntries = []; },
        getConfirmCalls: () => confirmCalls,
        resetConfirmCalls: () => { confirmCalls = []; },
        setConfirmResult: (val) => { confirmResult = val; },
        getLaunchConsumer: () => launchConsumer
    };

    const wrappedCode = `
        ${scriptCode}
        this.__testExports = {
            get programSessions() { return programSessions; },
            get activeProgramId() { return activeProgramId; },
            get selectedMaterial() { return selectedMaterial; },
            get codeModalMode() { return codeModalMode; },
            get codePreviewSource() { return codePreviewSource; },
            get analyzedToolData() { return analyzedToolData; },
            loadMultipleCncFiles,
            selectProgram,
            removeProgram,
            clearAllPrograms,
            toggleProgramG55,
            onMaterialChange,
            updateToolInfo,
            applyDrillFix,
            toggleDeleteTool,
            evaluateDrillTool,
            openProgramCodeModal,
            setCodePreviewSource,
            closeCodeModal,
            openPasteModal,
            analyzeFromModal,
            saveAllProgramsToUsbFolder,
            generateNewCncProgram
        };
    `;

    const ctx = vm.createContext(sandbox);
    vm.runInContext(wrappedCode, ctx);
    return { sandbox, exports: ctx.__testExports, getEl };
}

function makeProgram(progComment, drillDia, sVal, fVal, qVal, extraTool = false) {
    const lines = [
        '%',
        'O0',
        `(${progComment})`,
        'G21',
        `(${drillDia} GR)`,
        'T118 M6',
        `G0 G90 G54 X0. Y0. S${sVal} M3`,
        'G43 H118 Z2.',
        `G99 G83 Z-15. R2. Q${qVal} F${fVal}`,
        'G80',
        'G91 G28 Z0. M9'
    ];
    if (extraTool) {
        lines.push(
            'M01',
            '(16 FR)',
            'T476 M6',
            'G0 G90 G54 X10. Y10. S3000 M3',
            'G43 H476 Z2.',
            'G1 Z-5. F800.',
            'G91 G28 Z0. M9'
        );
    }
    lines.push('G28 Y0.', 'M30', '%');
    return lines.join('\n');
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

    console.log('=== PRADEDAMI KELIŲ PROGRAMŲ DARBO STALO TESTAI ===\n');

    // TM-01: Kelių failų įkėlimas ir natūralus rikiavimas
    await runTest('TM-01: Kelių failų įkėlimas surikiuoja natūralia tvarka (1OP -> 2OP -> 3OP)', async () => {
        const { exports, getEl } = createSandbox();
        await exports.loadMultipleCncFiles([
            { name: 'T301_3OP.NC', text: async () => makeProgram('T301_3OP', 9, 1592, '159.', '4.5') },
            { name: 'T301_1OP.NC', text: async () => makeProgram('T301_1OP', 6.5, 1200, '120.', '3.5', true) },
            { name: 'T301_2OP.NC', text: async () => makeProgram('T301_2OP', 5, 2866, '201.', '2.5') }
        ]);

        assert.strictEqual(exports.programSessions.length, 3);
        assert.deepStrictEqual(
            Array.from(exports.programSessions.map(s => s.fileName)),
            ['T301_1OP.NC', 'T301_2OP.NC', 'T301_3OP.NC']
        );
        assert.strictEqual(exports.activeProgramId, exports.programSessions[0].id);
        assert.strictEqual(getEl('programCountBadge').textContent, '3');
        assert.strictEqual(getEl('saveAllUsbBtn').style.display, 'inline-block');
    });

    // TM-02: Persijungimas tarp programų išsaugo visus redagavimus
    await runTest('TM-02: Persijungimas tarp programų išsaugo T, grąžto ir trynimo pakeitimus', async () => {
        const { exports } = createSandbox();
        await exports.loadMultipleCncFiles([
            { name: 'T301_1OP.NC', text: async () => makeProgram('T301_1OP', 6.5, 1200, '120.', '3.5', true) },
            { name: 'T301_2OP.NC', text: async () => makeProgram('T301_2OP', 5, 2866, '201.', '2.5') }
        ]);

        const id1 = exports.programSessions[0].id;
        const id2 = exports.programSessions[1].id;

        exports.updateToolInfo('T118', '15');
        exports.applyDrillFix('T118');
        exports.toggleDeleteTool('T476');
        assert.strictEqual(exports.programSessions[0].dirty, true);

        // Perjungiame į 2OP, tada grįžtame į 1OP
        exports.selectProgram(id2);
        assert.strictEqual(exports.activeProgramId, id2);
        assert(exports.analyzedToolData['T118'] && !exports.analyzedToolData['T476']);

        exports.selectProgram(id1);
        assert.strictEqual(exports.activeProgramId, id1);
        assert.strictEqual(exports.analyzedToolData['T118'].currentToolId, 15);
        assert.strictEqual(exports.analyzedToolData['T118'].targetDrillParams.s, 2205);
        assert.strictEqual(exports.analyzedToolData['T476'].deleted, true);
    });

    // TM-03: Bendra medžiaga visoms programoms
    await runTest('TM-03: Pakeitus medžiagą, ji galioja visoms programoms ir nuima senus pataisymus', async () => {
        const { exports } = createSandbox();
        await exports.loadMultipleCncFiles([
            { name: 'P1.NC', text: async () => makeProgram('P1', 6.5, 1200, '120.', '3.5') },
            { name: 'P2.NC', text: async () => makeProgram('P2', 9, 1592, '159.', '4.5') }
        ]);

        exports.applyDrillFix('T118');
        assert(exports.programSessions[0].analyzedToolData['T118'].targetDrillParams !== null);

        exports.onMaterialChange('steel');
        assert.strictEqual(exports.selectedMaterial, 'steel');
        assert.strictEqual(exports.programSessions[0].analyzedToolData['T118'].targetDrillParams, null);

        // P2 (Ø9 S1592) Aliuminyje buvo OK, o Pliene (reikia S885) privalo tapti mismatch
        const evP2Steel = exports.evaluateDrillTool(exports.programSessions[1].analyzedToolData['T118'], 'steel');
        assert.strictEqual(evP2Steel.status, 'mismatch');
    });

    // TM-04: Kodo peržiūros modalas (Redaguotas vs Pradinis)
    await runTest('TM-04: Kodo peržiūros modalas rodo redaguotą ir pradinį kodą readOnly režimu', async () => {
        const { exports, getEl } = createSandbox();
        const origText = makeProgram('T301_1OP', 6.5, 1200, '120.', '3.5');
        await exports.loadMultipleCncFiles([{ name: 'T301_1OP.NC', text: async () => origText }]);

        exports.applyDrillFix('T118');
        exports.openProgramCodeModal(exports.programSessions[0].id);

        assert.strictEqual(exports.codeModalMode, 'view');
        assert.strictEqual(getEl('codeModalBackdrop').classList.contains('open'), true);
        assert.strictEqual(getEl('cncProgramInput').readOnly, true);
        assert(getEl('cncProgramInput').value.includes('S2205 M3'), 'Redaguoto kodo peržiūra turi rodyti naują S2205');

        exports.setCodePreviewSource('original');
        assert(getEl('cncProgramInput').value.includes('S1200 M3'), 'Pradinio kodo peržiūra turi rodyti seną S1200');

        exports.closeCodeModal();
        assert.strictEqual(getEl('codeModalBackdrop').classList.contains('open'), false);
        assert.strictEqual(getEl('cncProgramInput').readOnly, false);
    });

    // TM-05: Masinis išsaugojimas į USB aplanką (įskaitant G55 per plytelę ir AbortError / klaidų apsaugą)
    await runTest('TM-05: Masinis išsaugojimas į USB aplanką su G55 parinktimi ir klaidų apsauga', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        await exports.loadMultipleCncFiles([
            { name: 'OP1.NC', text: async () => makeProgram('OP1', 6.5, 1200, '120.', '3.5') },
            { name: 'OP2.NC', text: async () => makeProgram('OP2', 9, 1592, '159.', '4.5') }
        ]);

        // OP1 pažymime su G55, OP2 pataisome T numerį
        exports.toggleProgramG55(exports.programSessions[0].id);
        exports.selectProgram(exports.programSessions[1].id);
        exports.updateToolInfo('T118', '25');

        // 1. AbortError neturi pažymėti savedToUsb
        const abortErr = new Error('Cancelled');
        abortErr.name = 'AbortError';
        sandbox.setDirPickerError(abortErr);
        await exports.saveAllProgramsToUsbFolder();
        assert.strictEqual(exports.programSessions[0].savedToUsb, false);

        // 2. Sėkmingas įrašymas į USB aplanką
        sandbox.setDirPickerError(null);
        await exports.saveAllProgramsToUsbFolder();

        const calls = sandbox.getDirPickerCalls();
        assert.strictEqual(calls[calls.length - 1].id, 'cnc-usb-dir');
        const written = sandbox.getDirWrittenFiles();
        assert(written['OP1_G55.NC'], 'OP1 turi būti išsaugotas su _G55.NC priesaga');
        assert(written['OP2.NC'], 'OP2 turi būti išsaugotas standartiniu pavadinimu');
        assert(written['OP1_G55.NC'].includes('G55') && written['OP1_G55.NC'].includes('(G55)'));
        assert(written['OP2.NC'].includes('T25 M6') && written['OP2.NC'].includes('G43 H25'));
        assert(exports.programSessions.every(s => s.savedToUsb && !s.dirty));

        // 3. Jei vienoje programoje visi įrankiai ištrinti -> neleidžia rašyti nė vieno failo
        sandbox.resetDirWrittenFiles();
        exports.toggleDeleteTool('T118');
        await exports.saveAllProgramsToUsbFolder();
        assert.deepStrictEqual(sandbox.getDirWrittenFiles(), {});
        assert.strictEqual(getEl('copyFeedback').classList.contains('error'), true);
    });

    // TM-06: Plytelės pašalinimas ir viso sąrašo išvalymas
    await runTest('TM-06: removeProgram ir clearAllPrograms tvarkingai valdo būseną', async () => {
        const { exports, getEl } = createSandbox();
        await exports.loadMultipleCncFiles([
            { name: 'A.NC', text: async () => makeProgram('A', 6.5, 1200, '120.', '3.5') },
            { name: 'B.NC', text: async () => makeProgram('B', 9, 1592, '159.', '4.5') }
        ]);

        const idA = exports.programSessions[0].id;
        const idB = exports.programSessions[1].id;
        exports.removeProgram(idA);
        assert.strictEqual(exports.programSessions.length, 1);
        assert.strictEqual(exports.activeProgramId, idB);

        exports.clearAllPrograms();
        assert.strictEqual(exports.programSessions.length, 0);
        assert.strictEqual(exports.activeProgramId, null);
        assert.strictEqual(getEl('programCountBadge').textContent, '0');
    });

    // TM-07: USB senų .NC/.CNC/.TAP failų išvalymas su patvirtinimu ir kitų failų apsauga
    await runTest('TM-07: Varnelė cleanUsbOldFiles išvalo tik senus .NC/.CNC/.TAP su confirm patvirtinimu', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        await exports.loadMultipleCncFiles([
            { name: 'NEW_1OP.NC', text: async () => makeProgram('NEW_1OP', 6.5, 2205, '154.', '3.25') }
        ]);

        assert.strictEqual(getEl('saveAllUsbBtn').style.display, 'inline-block', 'Mygtukas turi būti matomas ir su 1 programa');
        assert.strictEqual(getEl('cleanUsbLabel').style.display, 'inline-flex', 'Varnelė turi būti matoma ir su 1 programa');
        assert.strictEqual(getEl('cleanUsbOldFiles').checked, false, 'Pagal nutylėjimą varnelė išjungta');

        sandbox.setDirEntries([
            { kind: 'file', name: 'OLD_1OP.NC' },
            { kind: 'file', name: 'OLD_2OP.tap' },
            { kind: 'file', name: 'sriegiai.pdf' },
            { kind: 'directory', name: 'Archive' }
        ]);

        getEl('cleanUsbOldFiles').checked = true;
        sandbox.setConfirmResult(true);

        await exports.saveAllProgramsToUsbFolder();

        const confirms = sandbox.getConfirmCalls();
        assert.strictEqual(confirms.length, 1);
        assert(confirms[0].includes('USB_DRIVE') && confirms[0].includes('2'), 'Patvirtinime turi būti aplanko vardas ir 2 failai');
        assert(!confirms[0].includes('sriegiai.pdf') && !confirms[0].includes('Archive'), 'Kiti failai ir poaplankiai neturi patekti į sąrašą');

        assert.deepStrictEqual(sandbox.getRemovedEntries(), ['OLD_1OP.NC', 'OLD_2OP.tap']);
        assert(sandbox.getDirWrittenFiles()['NEW_1OP.NC'], 'Naujas failas turi būti įrašytas');
        assert(getEl('copyFeedback').textContent.includes('Išvalyta senų: 2'));
    });

    // TM-08: Atšaukus patvirtinimą niekas neištrinama ir neįrašoma; išjungta varnelė nekviečia confirm
    await runTest('TM-08: Atšaukus confirm nieko netrina ir nerašo; išjungus varnelę nevalo USB', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        await exports.loadMultipleCncFiles([
            { name: 'NEW_1OP.NC', text: async () => makeProgram('NEW_1OP', 6.5, 2205, '154.', '3.25') }
        ]);

        sandbox.setDirEntries([{ kind: 'file', name: 'OLD_1OP.NC' }]);
        getEl('cleanUsbOldFiles').checked = true;
        sandbox.setConfirmResult(false);

        await exports.saveAllProgramsToUsbFolder();
        assert.deepStrictEqual(sandbox.getRemovedEntries(), [], 'Atšaukus confirm neturi nieko trinti');
        assert.deepStrictEqual(sandbox.getDirWrittenFiles(), {}, 'Atšaukus confirm neturi nieko rašyti');

        sandbox.resetConfirmCalls();
        getEl('cleanUsbOldFiles').checked = false;
        await exports.saveAllProgramsToUsbFolder();
        assert.strictEqual(sandbox.getConfirmCalls().length, 0, 'Išjungus varnelę confirm neturi būti kviečiamas');
        assert.deepStrictEqual(sandbox.getRemovedEntries(), []);
        assert(sandbox.getDirWrittenFiles()['NEW_1OP.NC'], 'Naujas failas turi būti įrašytas');
    });

    console.log(`\n=== TESTŲ REZULTATAI: ${passed} PRAĖJO, ${failed} NEPAVYKO ===`);
    process.exit(failed > 0 ? 1 : 0);
}

runAllTests();
