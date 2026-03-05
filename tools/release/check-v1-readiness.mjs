import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { collectExports, diffSets } from './api_freeze_utils.mjs';

const ROOT = process.cwd();
const argv = process.argv.slice(2);

function getArg(name, fallback = null) {
    const i = argv.indexOf(name);
    if (i >= 0 && i + 1 < argv.length) return argv[i + 1];
    return fallback;
}

function hasFlag(name) {
    return argv.includes(name);
}

async function readJson(filePath) {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
}

async function exists(filePath) {
    try {
        await fs.access(filePath);
        return true;
    } catch {
        return false;
    }
}

async function run() {
    const requireVersion = getArg('--require-version', null);
    const strictTierCert = hasFlag('--strict-tier-cert');
    const strictCertifiedReports = hasFlag('--strict-certified-reports');

    const checks = [];
    const addCheck = (name, ok, detail) => checks.push({ name, ok, detail });

    const packagePath = path.join(ROOT, 'package.json');
    const packageJson = await readJson(packagePath);
    const version = packageJson.version;
    addCheck('package.version', true, version);

    if (requireVersion) {
        addCheck(
            `require-version=${requireVersion}`,
            version === requireVersion,
            version === requireVersion ? 'OK' : `found ${version}`
        );
    }

    const requiredDocs = [
        'docs/API_REFERENCE.md',
        'docs/SEMVER_AND_MIGRATION.md',
        'docs/V1_STABILIZATION.md',
        'docs/PERFORMANCE_CERTIFICATION_MATRIX.md',
        'docs/LTS_POLICY.md',
        'docs/api-freeze-v1.json'
    ];
    for (const rel of requiredDocs) {
        addCheck(`doc:${rel}`, await exists(path.join(ROOT, rel)), rel);
    }

    const requiredBenchFiles = [
        'benchmarks/budgets.json',
        'benchmarks/baseline.stress.json',
        'benchmarks/export-baseline.json',
        'benchmarks/certification_matrix.json'
    ];
    for (const rel of requiredBenchFiles) {
        addCheck(`benchmark:${rel}`, await exists(path.join(ROOT, rel)), rel);
    }

    const requiredScripts = [
        'test',
        'test:smoke',
        'test:leaks',
        'test:visual',
        'test:picking-regression',
        'test:export-regression',
        'test:perf-smoke',
        'build',
        'build:lib',
        'bench:check',
        'release:api-freeze',
        'release:check'
    ];
    const scripts = packageJson.scripts ?? {};
    for (const scriptName of requiredScripts) {
        addCheck(`script:${scriptName}`, typeof scripts[scriptName] === 'string', scripts[scriptName] ?? 'missing');
    }

    const indexPath = path.join(ROOT, 'src', 'index.ts');
    const baselinePath = path.join(ROOT, 'docs', 'api-freeze-v1.json');
    const currentExports = await collectExports(indexPath);
    const baseline = await readJson(baselinePath);
    const valueDiff = diffSets(baseline.valueExports ?? [], currentExports.valueExports);
    const typeDiff = diffSets(baseline.typeExports ?? [], currentExports.typeExports);
    const apiFreezeOk = valueDiff.missing.length === 0
        && valueDiff.added.length === 0
        && typeDiff.missing.length === 0
        && typeDiff.added.length === 0;
    addCheck('api-freeze:value', apiFreezeOk, apiFreezeOk ? 'OK' : JSON.stringify(valueDiff));
    addCheck('api-freeze:type', apiFreezeOk, apiFreezeOk ? 'OK' : JSON.stringify(typeDiff));

    const matrixPath = path.join(ROOT, 'benchmarks', 'certification_matrix.json');
    const matrix = await readJson(matrixPath);
    const tiers = Array.isArray(matrix.tiers) ? matrix.tiers : [];
    const entries = Array.isArray(matrix.matrix) ? matrix.matrix : [];
    addCheck('cert-matrix:has-tiers', tiers.length > 0, `${tiers.length}`);
    addCheck('cert-matrix:has-entries', entries.length > 0, `${entries.length}`);

    const tierIds = new Set(tiers.map((t) => t.id));
    let badTierRefs = 0;
    for (const entry of entries) {
        if (!tierIds.has(entry.tier)) badTierRefs += 1;
    }
    addCheck('cert-matrix:tier-references', badTierRefs === 0, badTierRefs === 0 ? 'OK' : `${badTierRefs} invalid references`);

    const certifiedByTier = new Map();
    for (const tier of tiers) {
        certifiedByTier.set(tier.id, 0);
    }
    let certifiedWithoutReport = 0;
    for (const entry of entries) {
        if (entry.status === 'certified' || entry.status === 'provisional') {
            if (certifiedByTier.has(entry.tier)) {
                certifiedByTier.set(entry.tier, certifiedByTier.get(entry.tier) + 1);
            }
            if (strictCertifiedReports && (!entry.report || !(await exists(path.join(ROOT, entry.report))))) {
                certifiedWithoutReport += 1;
            }
        }
    }

    if (strictTierCert) {
        for (const [tierId, count] of certifiedByTier.entries()) {
            addCheck(`cert-matrix:tier-certified:${tierId}`, count > 0, `${count}`);
        }
    } else {
        addCheck('cert-matrix:certified-summary', true, JSON.stringify(Object.fromEntries(certifiedByTier)));
    }

    if (strictCertifiedReports) {
        addCheck('cert-matrix:certified-reports', certifiedWithoutReport === 0, `${certifiedWithoutReport}`);
    }

    const failing = checks.filter((c) => !c.ok);
    const summary = {
        ok: failing.length === 0,
        totalChecks: checks.length,
        failedChecks: failing.length,
        checks
    };

    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    if (failing.length > 0) {
        process.exitCode = 1;
    }
}

run().catch((error) => {
    if (error instanceof Error) {
        console.error(error.stack || error.message);
    } else {
        console.error(String(error));
    }
    process.exitCode = 1;
});
