import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const HOST = '127.0.0.1';
const PORT = 4174;
const ROOT = process.cwd();
const BASELINE_PATH = path.join(ROOT, 'benchmarks', 'export-baseline.json');
const CURRENT_PATH = path.join(ROOT, 'benchmarks', 'export-current.json');

const argv = process.argv.slice(2);
const hasFlag = (flag) => argv.includes(flag);
const getArg = (flag, fallback) => {
    const idx = argv.indexOf(flag);
    if (idx >= 0 && idx + 1 < argv.length) return argv[idx + 1];
    return fallback;
};
const parseBool = (value, fallback) => {
    if (value == null) return fallback;
    const normalized = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return fallback;
};
const parseIntSafe = (value, fallback) => {
    const n = Number.parseInt(String(value ?? ''), 10);
    return Number.isFinite(n) ? n : fallback;
};

const UPDATE_MODE = hasFlag('--update') || process.env.UPDATE_EXPORT_BASELINE === '1';
const RETRIES = Math.max(0, parseIntSafe(getArg('--retries', process.env.REGRESSION_RETRIES ?? '1'), 1));
const FAIL_ON_FLAKY = parseBool(getArg('--fail-on-flaky', process.env.FAIL_ON_FLAKY ?? '1'), true);
const BROWSER = getArg('--browser', process.env.REGRESSION_BROWSER ?? 'chromium');

async function waitForServer(url, timeoutMs = 30000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const res = await fetch(url);
            if (res.ok) return;
        } catch {
            // Keep polling.
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Timed out waiting for dev server at ${url}`);
}

function startViteServer() {
    const cmd = process.execPath;
    const viteEntry = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    const args = [viteEntry, '--host', HOST, '--port', String(PORT), '--strictPort'];
    const child = spawn(cmd, args, {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, FORCE_COLOR: '0' }
    });

    child.stdout.on('data', (chunk) => process.stdout.write(String(chunk)));
    child.stderr.on('data', (chunk) => process.stderr.write(String(chunk)));
    return child;
}

function rel(filePath) {
    return path.relative(ROOT, filePath);
}

function compareReport(actual, baseline) {
    const failures = [];
    const eq = ['width', 'height', 'pngSha256', 'svgSha256', 'pdfHeader'];
    for (const key of eq) {
        if (actual[key] !== baseline[key]) {
            failures.push(`${key} mismatch (actual=${actual[key]}, baseline=${baseline[key]})`);
        }
    }

    const rangeCheck = (key, ratio) => {
        const b = baseline[key];
        const a = actual[key];
        if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) {
            failures.push(`${key} invalid numbers (actual=${a}, baseline=${b})`);
            return;
        }
        const min = b * (1 - ratio);
        const max = b * (1 + ratio);
        if (a < min || a > max) {
            failures.push(`${key} drift out of range (actual=${a}, expected ${min.toFixed(1)}..${max.toFixed(1)})`);
        }
    };

    rangeCheck('pngBytes', 0.15);
    rangeCheck('svgBytes', 0.15);
    rangeCheck('pdfBytes', 0.25);

    if (actual.pdfHeader !== '%PDF-') {
        failures.push(`pdfHeader must start with %PDF- (actual=${actual.pdfHeader})`);
    }

    return failures;
}

async function launchBrowser() {
    const launchOptions = {
        headless: true,
        args: ['--enable-unsafe-webgpu']
    };
    if (BROWSER === 'chromium') {
        return chromium.launch(launchOptions);
    }
    return chromium.launch({
        ...launchOptions,
        channel: BROWSER
    });
}

async function runSceneAttempt(page) {
    await page.goto(`http://${HOST}:${PORT}/?export_regression=1`, { waitUntil: 'networkidle' });

    const hasGpu = await page.evaluate(() => Boolean((navigator).gpu));
    if (!hasGpu) {
        return { status: 'skipped', reason: 'navigator.gpu unavailable in browser context' };
    }

    await page.waitForFunction(() => {
        const w = window;
        return Boolean(w.__WEBGPU_CHART_EXPORT_READY__ || w.__WEBGPU_CHART_EXPORT_ERROR__ || w.__WEBGPU_CHART_EXPORT_SKIPPED__);
    }, { timeout: 90000 });

    const markers = await page.evaluate(() => ({
        ready: window.__WEBGPU_CHART_EXPORT_READY__ === true,
        error: window.__WEBGPU_CHART_EXPORT_ERROR__,
        skipped: window.__WEBGPU_CHART_EXPORT_SKIPPED__,
        report: window.__WEBGPU_CHART_EXPORT_REPORT__
    }));

    if (markers.skipped) {
        return { status: 'skipped', reason: String(markers.skipped) };
    }
    if (markers.error) {
        return { status: 'failed', reason: `export regression scene error: ${markers.error}` };
    }
    if (!markers.ready || !markers.report) {
        return { status: 'failed', reason: 'export regression scene did not produce a report' };
    }
    return { status: 'ok', report: markers.report };
}

async function run() {
    process.stdout.write(
        `Export regression config: browser=${BROWSER}, retries=${RETRIES}, failOnFlaky=${FAIL_ON_FLAKY ? 'true' : 'false'}\n`
    );

    const server = startViteServer();
    let browser = null;
    const flaky = [];
    try {
        await waitForServer(`http://${HOST}:${PORT}/`);
        browser = await launchBrowser();
        const context = await browser.newContext({
            viewport: { width: 1280, height: 800 },
            deviceScaleFactor: 1
        });
        const page = await context.newPage();

        let baseline = null;
        let baselineLoaded = false;

        let finalReport = null;
        let skippedReason = null;
        let lastFailure = '';

        for (let attempt = 0; attempt <= RETRIES; attempt++) {
            const scene = await runSceneAttempt(page);
            if (scene.status === 'skipped') {
                skippedReason = scene.reason;
                break;
            }
            if (scene.status === 'failed') {
                lastFailure = scene.reason;
                if (attempt < RETRIES) {
                    process.stdout.write(`Export regression: retrying after failure (${lastFailure})\n`);
                    continue;
                }
                break;
            }

            finalReport = scene.report;
            await fs.mkdir(path.dirname(CURRENT_PATH), { recursive: true });
            await fs.writeFile(CURRENT_PATH, JSON.stringify(finalReport, null, 2));
            process.stdout.write(`Wrote current export report: ${rel(CURRENT_PATH)}\n`);

            if (!baselineLoaded) {
                const baselineExists = await fs.stat(BASELINE_PATH).then(() => true).catch(() => false);
                if (!baselineExists && !UPDATE_MODE) {
                    lastFailure = `Missing baseline ${rel(BASELINE_PATH)} (run with --update to create)`;
                    break;
                }
                baseline = baselineExists ? JSON.parse(await fs.readFile(BASELINE_PATH, 'utf8')) : null;
                baselineLoaded = true;
            }

            if (UPDATE_MODE) {
                await fs.writeFile(BASELINE_PATH, JSON.stringify(finalReport, null, 2));
                process.stdout.write(`Updated baseline: ${rel(BASELINE_PATH)}\n`);
                lastFailure = '';
                break;
            }

            const failures = compareReport(finalReport, baseline);
            if (failures.length === 0) {
                if (attempt > 0) {
                    flaky.push(`export report (passed on retry ${attempt}/${RETRIES})`);
                }
                lastFailure = '';
                break;
            }

            lastFailure = failures.join('\n- ');
            if (attempt < RETRIES) {
                process.stdout.write(`Export regression: retrying after mismatch\n- ${lastFailure}\n`);
            }
        }

        if (skippedReason) {
            process.stdout.write(`Export regression skipped: ${skippedReason}\n`);
            return;
        }
        if (lastFailure) {
            throw new Error(`Export regression failed:\n- ${lastFailure}`);
        }

        if (flaky.length > 0) {
            const msg = `Export regression flaky runs detected:\n- ${flaky.join('\n- ')}`;
            if (FAIL_ON_FLAKY) {
                throw new Error(msg);
            }
            process.stdout.write(`${msg}\n`);
        }

        if (!UPDATE_MODE) {
            process.stdout.write('Export regression: OK\n');
        }
    } finally {
        if (browser) {
            await browser.close();
        }
        if (server && !server.killed) {
            try {
                server.kill();
            } catch {
                // Ignore process shutdown errors.
            }
        }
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
