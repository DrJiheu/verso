import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { collectExports, diffSets } from './api_freeze_utils.mjs';

const ROOT = process.cwd();
const INDEX_PATH = path.join(ROOT, 'src', 'index.ts');
const BASELINE_PATH = path.join(ROOT, 'docs', 'api-freeze-v1.json');
const argv = process.argv.slice(2);
const UPDATE = argv.includes('--update');

function printDiff(label, diff) {
    if (diff.missing.length === 0 && diff.added.length === 0) return;
    process.stdout.write(`${label} differences:\n`);
    if (diff.missing.length > 0) {
        process.stdout.write(`  missing: ${diff.missing.join(', ')}\n`);
    }
    if (diff.added.length > 0) {
        process.stdout.write(`  added: ${diff.added.join(', ')}\n`);
    }
}

async function run() {
    const current = await collectExports(INDEX_PATH);
    if (UPDATE) {
        const payload = {
            schemaVersion: 1,
            generatedAt: new Date().toISOString(),
            indexPath: 'src/index.ts',
            ...current
        };
        await fs.writeFile(BASELINE_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
        process.stdout.write(`Updated API freeze baseline: ${path.relative(ROOT, BASELINE_PATH)}\n`);
        return;
    }

    const baselineRaw = await fs.readFile(BASELINE_PATH, 'utf8')
        .catch(() => null);
    if (!baselineRaw) {
        throw new Error(`Missing baseline ${path.relative(ROOT, BASELINE_PATH)}. Run with --update.`);
    }

    const baseline = JSON.parse(baselineRaw);
    const valueDiff = diffSets(baseline.valueExports ?? [], current.valueExports);
    const typeDiff = diffSets(baseline.typeExports ?? [], current.typeExports);

    const hasDiff =
        valueDiff.missing.length > 0 || valueDiff.added.length > 0
        || typeDiff.missing.length > 0 || typeDiff.added.length > 0;

    if (hasDiff) {
        printDiff('Value export', valueDiff);
        printDiff('Type export', typeDiff);
        throw new Error('Public API freeze check failed.');
    }

    process.stdout.write('API freeze check: OK\n');
}

run().catch((error) => {
    if (error instanceof Error) {
        console.error(error.stack || error.message);
    } else {
        console.error(String(error));
    }
    process.exitCode = 1;
});
