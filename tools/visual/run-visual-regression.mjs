import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import pngjs from 'pngjs';

const { PNG } = pngjs;

const HOST = '127.0.0.1';
const PORT = 4173;
const ROOT = process.cwd();
const MAX_MISMATCH_RATIO = 0.008;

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

const UPDATE_MODE = hasFlag('--update') || process.env.UPDATE_VISUAL_BASELINE === '1';
const RETRIES = Math.max(0, parseIntSafe(getArg('--retries', process.env.REGRESSION_RETRIES ?? '1'), 1));
const FAIL_ON_FLAKY = parseBool(getArg('--fail-on-flaky', process.env.FAIL_ON_FLAKY ?? '1'), true);
const BROWSER = getArg('--browser', process.env.REGRESSION_BROWSER ?? 'chromium');
const MATRIX = getArg('--matrix', process.env.REGRESSION_MATRIX ?? 'core');

const MATRIX_SCENES = {
    core: [
        { id: 'core', query: '?visual=1&scene=core' },
        { id: 'log', query: '?visual=1&scene=log' },
        { id: 'annotations', query: '?visual=1&scene=annotations' },
        { id: 'phase8', query: '?visual=1&scene=phase8' }
    ],
    phase25: [
        { id: 'phase25b', query: '?visual=1&scene=phase25b' },
        { id: 'phase25c', query: '?visual=1&scene=phase25c' },
        { id: 'phase25d', query: '?visual=1&scene=phase25d' },
        { id: 'phase25e', query: '?visual=1&scene=phase25e' }
    ],
    all: [
        { id: 'core', query: '?visual=1&scene=core' },
        { id: 'log', query: '?visual=1&scene=log' },
        { id: 'annotations', query: '?visual=1&scene=annotations' },
        { id: 'phase8', query: '?visual=1&scene=phase8' },
        { id: 'phase25b', query: '?visual=1&scene=phase25b' },
        { id: 'phase25c', query: '?visual=1&scene=phase25c' },
        { id: 'phase25d', query: '?visual=1&scene=phase25d' },
        { id: 'phase25e', query: '?visual=1&scene=phase25e' }
    ]
};

if (!Object.prototype.hasOwnProperty.call(MATRIX_SCENES, MATRIX)) {
    throw new Error(`Unknown visual regression matrix "${MATRIX}". Expected one of: ${Object.keys(MATRIX_SCENES).join(', ')}`);
}

const SCENES = MATRIX_SCENES[MATRIX];
const BASELINE_DIR = MATRIX === 'core'
    ? path.join(ROOT, 'benchmarks', 'visual-baselines')
    : path.join(ROOT, 'benchmarks', 'visual-baselines', MATRIX);
const CURRENT_DIR = MATRIX === 'core'
    ? path.join(ROOT, 'benchmarks', 'visual-current')
    : path.join(ROOT, 'benchmarks', 'visual-current', MATRIX);
const DIFF_DIR = MATRIX === 'core'
    ? path.join(ROOT, 'benchmarks', 'visual-diffs')
    : path.join(ROOT, 'benchmarks', 'visual-diffs', MATRIX);

async function rmDir(dirPath) {
    await fs.rm(dirPath, { recursive: true, force: true });
}

async function ensureDir(dirPath) {
    await fs.mkdir(dirPath, { recursive: true });
}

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

    child.stdout.on('data', (chunk) => {
        process.stdout.write(String(chunk));
    });
    child.stderr.on('data', (chunk) => {
        process.stderr.write(String(chunk));
    });
    return child;
}

async function readPng(filePath) {
    const buf = await fs.readFile(filePath);
    return PNG.sync.read(buf);
}

async function writePng(filePath, png) {
    await fs.writeFile(filePath, PNG.sync.write(png));
}

function comparePng(actual, expected) {
    if (actual.width !== expected.width || actual.height !== expected.height) {
        return {
            diffCount: Number.POSITIVE_INFINITY,
            diffRatio: 1,
            diffImage: null
        };
    }

    const diffImage = new PNG({ width: actual.width, height: actual.height });
    const diffCount = pixelmatch(
        expected.data,
        actual.data,
        diffImage.data,
        actual.width,
        actual.height,
        { threshold: 0.1 }
    );
    const diffRatio = diffCount / (actual.width * actual.height);
    return { diffCount, diffRatio, diffImage };
}

async function captureScene(page, scene) {
    const url = `http://${HOST}:${PORT}/${scene.query}`;
    await page.goto(url, { waitUntil: 'networkidle' });

    const hasGpu = await page.evaluate(() => Boolean((navigator).gpu));
    if (!hasGpu) {
        return { status: 'skipped', reason: 'navigator.gpu unavailable in browser context' };
    }

    await page.waitForFunction(() => {
        const w = window;
        return Boolean(w.__WEBGPU_CHART_VISUAL_READY__ || w.__WEBGPU_CHART_VISUAL_ERROR__ || w.__WEBGPU_CHART_VISUAL_SKIPPED__);
    }, { timeout: 60000 });

    const markers = await page.evaluate(() => ({
        ready: window.__WEBGPU_CHART_VISUAL_READY__ === true,
        error: window.__WEBGPU_CHART_VISUAL_ERROR__,
        skipped: window.__WEBGPU_CHART_VISUAL_SKIPPED__
    }));

    if (markers.skipped) {
        return { status: 'skipped', reason: String(markers.skipped) };
    }
    if (markers.error) {
        return { status: 'failed', reason: `scene error "${markers.error}"` };
    }
    if (!markers.ready) {
        return { status: 'failed', reason: 'scene did not become ready' };
    }

    const actualPath = path.join(CURRENT_DIR, `${scene.id}.png`);
    await page.locator('#plot-container').screenshot({
        path: actualPath
    });
    return { status: 'ok', actualPath };
}

async function compareScene(scene, attempt, actualPath) {
    const baselinePath = path.join(BASELINE_DIR, `${scene.id}.png`);
    const diffBasePath = path.join(DIFF_DIR, `${scene.id}.png`);
    const diffAttemptPath = path.join(DIFF_DIR, `${scene.id}.attempt${attempt}.png`);

    const baselineExists = await fs.stat(baselinePath).then(() => true).catch(() => false);
    if (UPDATE_MODE || !baselineExists) {
        if (!UPDATE_MODE && !baselineExists) {
            return {
                status: 'failed',
                reason: `missing baseline ${path.relative(ROOT, baselinePath)} (run with --update to create)`
            };
        }
        await fs.copyFile(actualPath, baselinePath);
        process.stdout.write(`Updated baseline: ${path.relative(ROOT, baselinePath)}\n`);
        return { status: 'ok' };
    }

    const [actualPng, baselinePng] = await Promise.all([
        readPng(actualPath),
        readPng(baselinePath)
    ]);

    const { diffCount, diffRatio, diffImage } = comparePng(actualPng, baselinePng);
    if (!Number.isFinite(diffCount)) {
        return { status: 'failed', reason: 'image size mismatch' };
    }

    if (diffRatio > MAX_MISMATCH_RATIO) {
        if (diffImage) {
            await writePng(diffAttemptPath, diffImage);
            await writePng(diffBasePath, diffImage);
        }
        return {
            status: 'failed',
            reason: `diff ${(diffRatio * 100).toFixed(3)}% (${diffCount} pixels) exceeds ${(MAX_MISMATCH_RATIO * 100).toFixed(3)}%`
        };
    }

    process.stdout.write(`${scene.id}: OK (${(diffRatio * 100).toFixed(4)}% diff)\n`);
    return { status: 'ok' };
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

async function run() {
    await rmDir(CURRENT_DIR);
    await rmDir(DIFF_DIR);
    await ensureDir(CURRENT_DIR);
    await ensureDir(DIFF_DIR);
    await ensureDir(BASELINE_DIR);

    process.stdout.write(
        `Visual regression config: matrix=${MATRIX}, browser=${BROWSER}, retries=${RETRIES}, failOnFlaky=${FAIL_ON_FLAKY ? 'true' : 'false'}\n`
    );

    const server = startViteServer();
    let browser = null;
    let skippedReason = null;
    const failures = [];
    const flaky = [];

    try {
        await waitForServer(`http://${HOST}:${PORT}/`);

        browser = await launchBrowser();
        const context = await browser.newContext({
            viewport: { width: 1280, height: 800 },
            deviceScaleFactor: 1
        });
        const page = await context.newPage();

        for (const scene of SCENES) {
            let success = false;
            let lastReason = '';

            for (let attempt = 0; attempt <= RETRIES; attempt++) {
                const captured = await captureScene(page, scene);
                if (captured.status === 'skipped') {
                    skippedReason = captured.reason;
                    break;
                }
                if (captured.status === 'failed') {
                    lastReason = captured.reason;
                    if (attempt < RETRIES) {
                        process.stdout.write(`${scene.id}: retrying after failure (${lastReason})\n`);
                        continue;
                    }
                    break;
                }

                const compared = await compareScene(scene, attempt, captured.actualPath);
                if (compared.status === 'ok') {
                    success = true;
                    if (attempt > 0) {
                        flaky.push(`${scene.id} (passed on retry ${attempt}/${RETRIES})`);
                    }
                    break;
                }

                lastReason = compared.reason;
                if (attempt < RETRIES) {
                    process.stdout.write(`${scene.id}: retrying after mismatch (${lastReason})\n`);
                }
            }

            if (skippedReason) break;
            if (!success) {
                failures.push(`${scene.id}: ${lastReason || 'unknown failure'}`);
            }
        }

        if (skippedReason) {
            process.stdout.write(`Visual regression skipped: ${skippedReason}\n`);
            return;
        }

        if (failures.length > 0) {
            throw new Error(`Visual regression failed:\n- ${failures.join('\n- ')}`);
        }

        if (flaky.length > 0) {
            const msg = `Visual regression flaky scenes detected:\n- ${flaky.join('\n- ')}`;
            if (FAIL_ON_FLAKY) {
                throw new Error(msg);
            }
            process.stdout.write(`${msg}\n`);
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
