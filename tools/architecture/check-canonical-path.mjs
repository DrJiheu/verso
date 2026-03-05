import { promises as fs } from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const srcRoot = path.join(repoRoot, 'src');

const normalize = (p) => p.split(path.sep).join('/');
const rel = (p) => normalize(path.relative(repoRoot, p));

const legacyAllowedFiles = new Set([
    'src/scene/scene_compiler.ts',
    'src/scene/index.ts',
    'src/plots/models/index.ts',
    'src/plots/models/plot_model.ts',
    'src/plots/compilers/index.ts',
    'src/plots/compilers/lines_compiler.ts',
    'src/plots/compilers/scatter_compiler.ts'
]);

const legacyDirAllowed = new Set([
    'src/plots/models/index.ts',
    'src/plots/models/plot_model.ts',
    'src/plots/compilers/index.ts',
    'src/plots/compilers/lines_compiler.ts',
    'src/plots/compilers/scatter_compiler.ts'
]);

const importPattern = /from\s+['"]([^'"]+)['"]/g;
const legacyImportPattern = /(\/|^)\.\.?(\/|$).*(plots\/models|plots\/compilers)(\/|$)/;
const registerCompilerPattern = /\bregisterCompiler\s*\(/;

async function walk(dir) {
    const out = [];
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...await walk(abs));
        } else {
            out.push(abs);
        }
    }
    return out;
}

function fail(message) {
    console.error(`[architecture-check] ${message}`);
    process.exitCode = 1;
}

async function main() {
    const files = (await walk(srcRoot))
        .filter((abs) => abs.endsWith('.ts') || abs.endsWith('.tsx'))
        .map((abs) => ({ abs, rel: rel(abs) }));

    for (const file of files) {
        if (!(file.rel.startsWith('src/plots/models/') || file.rel.startsWith('src/plots/compilers/'))) continue;
        if (!legacyDirAllowed.has(file.rel)) {
            fail(`Unexpected file in deprecated legacy path: ${file.rel}`);
        }
    }

    for (const file of files) {
        const text = await fs.readFile(file.abs, 'utf8');

        if (!legacyAllowedFiles.has(file.rel)) {
            for (const match of text.matchAll(importPattern)) {
                const spec = match[1];
                if (legacyImportPattern.test(spec)) {
                    fail(`Illegal import from deprecated legacy path in ${file.rel}: "${spec}"`);
                }
            }
        }

        const isTestFile = file.rel.startsWith('src/tests/');
        if (!isTestFile && file.rel !== 'src/scene/scene_compiler.ts' && registerCompilerPattern.test(text)) {
            fail(`registerCompiler usage is restricted to SceneCompiler legacy shim: ${file.rel}`);
        }
    }

    if (process.exitCode) {
        throw new Error('Architecture conformance check failed.');
    }

    console.log('[architecture-check] Canonical render architecture conformance passed.');
}

main().catch((err) => {
    if (!process.exitCode) {
        console.error(`[architecture-check] ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
    } else {
        process.exit(process.exitCode);
    }
});
