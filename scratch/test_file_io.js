const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const htmlPath = path.resolve(__dirname, '../public/index.html');
const manifestPath = path.resolve(__dirname, '../public/manifest.webmanifest');
const swPath = path.resolve(__dirname, '../public/sw.js');

const htmlContent = fs.readFileSync(htmlPath, 'utf8');
const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/i);
if (!scriptMatch) {
    console.error('KLAIDA: Nepavyko rasti <script> bloko faile public/index.html');
    process.exit(1);
}
const scriptCode = scriptMatch[1];

function createSandbox(options = {}) {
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

    const windowListeners = {};
    const createdLinks = [];
    let pickerCalls = [];
    let writtenContent = null;
    let pickerError = null;
    let pickerSavedName = null;
    let launchConsumer = null;

    const windowObj = {
        location: { protocol: 'https:' },
        addEventListener: (type, fn) => {
            windowListeners[type] = windowListeners[type] || [];
            windowListeners[type].push(fn);
        },
        launchQueue: {
            setConsumer: (fn) => { launchConsumer = fn; }
        }
    };

    if (options.withSavePicker !== false) {
        windowObj.showSaveFilePicker = async (opts) => {
            pickerCalls.push(opts);
            if (pickerError) {
                throw pickerError;
            }
            return {
                name: pickerSavedName || opts.suggestedName,
                createWritable: async () => ({
                    write: async (data) => { writtenContent = data; },
                    close: async () => {}
                })
            };
        };
    }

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
        Blob: function (parts, opts) {
            this.parts = parts;
            this.type = opts && opts.type;
        },
        URL: {
            createObjectURL: (blob) => `blob:mock/${createdLinks.length}`,
            revokeObjectURL: () => {}
        },
        window: windowObj,
        document: {
            body: {
                classList: {
                    classes: new Set(),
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
                appendChild: () => {},
                removeChild: () => {}
            },
            getElementById: (id) => getEl(id),
            querySelector: (selector) => {
                const match = selector.match(/data-tool-instance-id="([^"]+)"/);
                if (match) return { outerHTML: '' };
                return null;
            },
            createElement: (tag) => {
                const el = {
                    tag,
                    href: '',
                    download: '',
                    clicked: false,
                    click() { this.clicked = true; }
                };
                createdLinks.push(el);
                return el;
            }
        },
        navigator: {
            clipboard: {
                writeText: () => Promise.resolve()
            },
            serviceWorker: {
                register: () => Promise.resolve()
            }
        },
        setPickerError: (e) => { pickerError = e; },
        setPickerSavedName: (n) => { pickerSavedName = n; },
        getPickerCalls: () => pickerCalls,
        getWrittenContent: () => writtenContent,
        getCreatedLinks: () => createdLinks,
        getWindowListeners: () => windowListeners,
        getLaunchConsumer: () => launchConsumer
    };

    const wrappedCode = `
        ${scriptCode}
        this.__testExports = {
            get currentFileName() { return currentFileName; },
            set currentFileName(v) { currentFileName = v; },
            get analysisHistory() { return analysisHistory; },
            get analyzedToolData() { return analyzedToolData; },
            updateLoadedFileBanner,
            loadCncFileObject,
            getSuggestedSaveFileName,
            saveTextToFile,
            saveNewCncProgramToFile,
            saveG55CncProgramToFile,
            analyzeCncProgram,
            applyDrillFix,
            toggleDeleteTool,
            updateToolInfo,
            openHistoryItem,
            clearCncProgramInput
        };
    `;

    const ctx = vm.createContext(sandbox);
    vm.runInContext(wrappedCode, ctx);
    return { sandbox, exports: ctx.__testExports, getEl };
}

const SAMPLE_NC = [
    '%',
    'O0',
    '(T4030101011_1OP)',
    'G21',
    '(6.5 GR)',
    'T118 M6',
    'G0 G90 G54 X0. Y0. S1200 M3',
    'G43 H118 Z2.',
    'G99 G83 Z-17. R2. Q3.5 F120.',
    'G80',
    'G91 G28 Z0. M9',
    'M01',
    '(16 FR)',
    'T476 M6',
    'G0 G90 G54 X10. Y10. S3000 M3',
    'G43 H476 Z2.',
    'G1 Z-5. F800.',
    'G91 G28 Z0. M9',
    'G28 Y0.',
    'M30',
    '%'
].join('\n');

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

    console.log('=== PRADEDAMI FAILŲ ĮKĖLIMO IR SAUGOJIMO Į USB TESTAI ===\n');

    // TF-01: getSuggestedSaveFileName scenarijai
    await runTest('TF-01: getSuggestedSaveFileName su .NC, .nc, be plėtinio ir rankiniu įklijavimu', async () => {
        const { exports, getEl } = createSandbox();

        exports.currentFileName = 'T4030101011_1OP.NC';
        assert.strictEqual(exports.getSuggestedSaveFileName(false), 'T4030101011_1OP.NC');
        assert.strictEqual(exports.getSuggestedSaveFileName(true), 'T4030101011_1OP_G55.NC');

        exports.currentFileName = 'T4030101011_1OP_G55.nc';
        assert.strictEqual(exports.getSuggestedSaveFileName(true), 'T4030101011_1OP_G55.nc');

        exports.currentFileName = 'detale';
        assert.strictEqual(exports.getSuggestedSaveFileName(false), 'detale.NC');
        assert.strictEqual(exports.getSuggestedSaveFileName(true), 'detale_G55.NC');

        exports.currentFileName = null;
        getEl('cncProgramInput').value = SAMPLE_NC;
        assert.strictEqual(exports.getSuggestedSaveFileName(false), 'T4030101011_1OP.NC');
        assert.strictEqual(exports.getSuggestedSaveFileName(true), 'T4030101011_1OP_G55.NC');
    });

    // TF-02: loadCncFileObject įkelia failą, rodo banerį ir automatiškai analizuoja
    await runTest('TF-02: loadCncFileObject įkelia tekstą, rodo banerį ir atlieka automatinę analizę', async () => {
        const { exports, getEl } = createSandbox();
        await exports.loadCncFileObject({
            name: 'T4030101011_1OP.NC',
            text: async () => SAMPLE_NC
        });

        assert.strictEqual(exports.currentFileName, 'T4030101011_1OP.NC');
        assert.strictEqual(getEl('cncProgramInput').value, SAMPLE_NC);
        assert.strictEqual(getEl('loadedFileBanner').style.display, 'block');
        assert(getEl('loadedFileBanner').textContent.includes('T4030101011_1OP.NC'));
        assert(exports.analyzedToolData['T118'] && exports.analyzedToolData['T476'], 'Turi automatiškai išanalizuoti įrankius');
    });

    // TF-03: saveNewCncProgramToFile su showSaveFilePicker ir redagavimais (T, grąžtas, trynimas)
    await runTest('TF-03: saveNewCncProgramToFile išsaugo per showSaveFilePicker (id: cnc-usb-export) su pakeitimais', async () => {
        const { sandbox, exports } = createSandbox();
        await exports.loadCncFileObject({
            name: 'T4030101011_1OP.NC',
            text: async () => SAMPLE_NC
        });

        exports.updateToolInfo('T118', '12');
        exports.applyDrillFix('T118');
        exports.toggleDeleteTool('T476');

        await exports.saveNewCncProgramToFile();

        const calls = sandbox.getPickerCalls();
        assert.strictEqual(calls.length, 1);
        assert.strictEqual(calls[0].id, 'cnc-usb-export');
        assert.strictEqual(calls[0].suggestedName, 'T4030101011_1OP.NC');
        assert.deepStrictEqual(Array.from(calls[0].types[0].accept['text/plain']), ['.nc', '.cnc', '.tap', '.txt']);

        const written = sandbox.getWrittenContent();
        assert(written.includes('T12 M6') && written.includes('G43 H12'), 'T/H pakeitimai turi būti išsaugoti');
        assert(written.includes('S2205 M3') && written.includes('Q3.25 F154.'), 'Grąžto S/F/Q pataisymas turi būti išsaugotas');
        assert(!written.includes('T476 M6'), 'Ištrintas įrankis negali patekti į failą');
        assert(written.includes('G28 Y0.\r\nM30\r\n%'), 'Paskutinio įrankio pabaiga perkelta teisingai');
    });

    // TF-04: saveG55CncProgramToFile su _G55.NC pavadinimu
    await runTest('TF-04: saveG55CncProgramToFile siūlo _G55.NC ir įrašo G54+G55 kodą', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        await exports.loadCncFileObject({
            name: 'detale.NC',
            text: async () => SAMPLE_NC
        });

        await exports.saveG55CncProgramToFile();

        const calls = sandbox.getPickerCalls();
        assert.strictEqual(calls.length, 1);
        assert.strictEqual(calls[0].suggestedName, 'detale_G55.NC');

        const written = sandbox.getWrittenContent();
        assert(written.includes('G54') && written.includes('G55') && written.includes('(G55)'));
        assert(getEl('copyFeedback').textContent.includes('Dubliuota įrankių: 2'));
    });

    // TF-05: AbortError tyliai grįžta be klaidos pranešimo
    await runTest('TF-05: Atšaukus save dialogą (AbortError), klaidos pranešimas nerodomas', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        await exports.loadCncFileObject({
            name: 'detale.NC',
            text: async () => SAMPLE_NC
        });

        const abortErr = new Error('User cancelled');
        abortErr.name = 'AbortError';
        sandbox.setPickerError(abortErr);

        await exports.saveNewCncProgramToFile();
        assert.strictEqual(getEl('copyFeedback').classList.contains('error'), false);
    });

    // TF-06: Atsarginis Blob atsisiuntimas kai showSaveFilePicker nėra
    await runTest('TF-06: Kai showSaveFilePicker neegzistuoja, veikia Blob atsisiuntimas', async () => {
        const { sandbox, exports, getEl } = createSandbox({ withSavePicker: false });
        await exports.loadCncFileObject({
            name: 'telefonas.NC',
            text: async () => SAMPLE_NC
        });

        await exports.saveG55CncProgramToFile();
        const links = sandbox.getCreatedLinks();
        assert.strictEqual(links.length, 1);
        assert.strictEqual(links[0].download, 'telefonas_G55.NC');
        assert.strictEqual(links[0].clicked, true);
        assert(getEl('copyFeedback').textContent.includes('Atsisiųsta su G55: telefonas_G55.NC'));
    });

    // TF-07: clearCncProgramInput, openHistoryItem ir launchQueue (tik skaitymui)
    await runTest('TF-07: clearCncProgramInput, openHistoryItem ir PWA launchQueue veikia korektiškai', async () => {
        const { sandbox, exports, getEl } = createSandbox();
        const consumer = sandbox.getLaunchConsumer();
        assert.strictEqual(typeof consumer, 'function', 'launchQueue consumer turi būti užregistruotas');

        await consumer({
            files: [{
                getFile: async () => ({
                    name: 'is_windows.NC',
                    text: async () => SAMPLE_NC
                })
            }]
        });
        assert.strictEqual(exports.currentFileName, 'is_windows.NC');
        assert.strictEqual(getEl('loadedFileBanner').style.display, 'block');

        const histId = exports.analysisHistory[0].id;
        exports.clearCncProgramInput();
        assert.strictEqual(exports.currentFileName, null);
        assert.strictEqual(getEl('loadedFileBanner').style.display, 'none');

        exports.currentFileName = 'senas.NC';
        exports.openHistoryItem(histId);
        assert.strictEqual(exports.currentFileName, null);
        assert.strictEqual(getEl('loadedFileBanner').style.display, 'none');
    });

    // TF-08: manifest.webmanifest file_handlers ir sw.js patikra
    await runTest('TF-08: manifest.webmanifest turi validų file_handlers (.nc/.cnc/.tap) ir sw.js egzistuoja', async () => {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        assert(Array.isArray(manifest.file_handlers) && manifest.file_handlers.length === 1);
        assert.deepStrictEqual(manifest.file_handlers[0].accept['text/plain'], ['.nc', '.cnc', '.tap']);
        assert(fs.existsSync(swPath), 'public/sw.js turi egzistuoti');
    });

    console.log(`\n=== TESTŲ REZULTATAI: ${passed} PRAĖJO, ${failed} NEPAVYKO ===`);
    process.exit(failed > 0 ? 1 : 0);
}

runAllTests();
