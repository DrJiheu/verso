import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const HOST = '127.0.0.1';
const PORT = 4175;
const ROOT = process.cwd();

const argv = process.argv.slice(2);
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
    await page.goto(`http://${HOST}:${PORT}/?visual=1&scene=picking`, { waitUntil: 'networkidle' });

    const hasGpu = await page.evaluate(() => Boolean(navigator.gpu));
    if (!hasGpu) {
        return { status: 'skipped', reason: 'navigator.gpu unavailable in browser context' };
    }

    await page.waitForFunction(() => {
        const w = window;
        return Boolean(w.__WEBGPU_CHART_VISUAL_READY__ || w.__WEBGPU_CHART_VISUAL_ERROR__ || w.__WEBGPU_CHART_VISUAL_SKIPPED__);
    }, { timeout: 90000 });

    const markers = await page.evaluate(() => ({
        ready: window.__WEBGPU_CHART_VISUAL_READY__ === true,
        error: window.__WEBGPU_CHART_VISUAL_ERROR__,
        skipped: window.__WEBGPU_CHART_VISUAL_SKIPPED__
    }));

    if (markers.skipped) {
        return { status: 'skipped', reason: String(markers.skipped) };
    }
    if (markers.error) {
        return { status: 'failed', reason: String(markers.error) };
    }
    if (!markers.ready) {
        return { status: 'failed', reason: 'picking scene did not become ready' };
    }
    return { status: 'ok' };
}

async function run() {
    process.stdout.write(
        `Picking regression config: browser=${BROWSER}, retries=${RETRIES}, failOnFlaky=${FAIL_ON_FLAKY ? 'true' : 'false'}\n`
    );

    const server = startViteServer();
    let browser = null;
    let skippedReason = null;
    let lastFailure = '';
    let flaky = false;
    try {
        await waitForServer(`http://${HOST}:${PORT}/`);
        browser = await launchBrowser();
        const context = await browser.newContext({
            viewport: { width: 1280, height: 800 },
            deviceScaleFactor: 1
        });
        const page = await context.newPage();

        for (let attempt = 0; attempt <= RETRIES; attempt++) {
            const result = await runSceneAttempt(page);
            if (result.status === 'skipped') {
                skippedReason = result.reason;
                break;
            }
            if (result.status === 'ok') {
                if (attempt > 0) flaky = true;
                lastFailure = '';
                break;
            }

            lastFailure = result.reason;
            if (attempt < RETRIES) {
                process.stdout.write(`Picking regression: retrying after failure (${lastFailure})\n`);
            }
        }

        if (skippedReason) {
            process.stdout.write(`Picking regression skipped: ${skippedReason}\n`);
            return;
        }
        if (lastFailure) {
            throw new Error(`Picking regression failed: ${lastFailure}`);
        }
        if (flaky) {
            const message = `Picking regression flaky run detected (passed on retry ${RETRIES})`;
            if (FAIL_ON_FLAKY) throw new Error(message);
            process.stdout.write(`${message}\n`);
        }

        process.stdout.write('Picking regression: OK\n');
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
