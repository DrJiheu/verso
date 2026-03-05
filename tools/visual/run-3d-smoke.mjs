import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const HOST = '127.0.0.1';
const PORT = 4176;
const ROOT = process.cwd();
const OUT_PATH = path.join(ROOT, 'benchmarks', 'visual-current', '3d-smoke.png');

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

async function run() {
    const server = startViteServer();
    let browser = null;
    try {
        await waitForServer(`http://${HOST}:${PORT}/`);
        browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu'] });
        const context = await browser.newContext({
            viewport: { width: 1280, height: 800 },
            deviceScaleFactor: 1
        });
        const page = await context.newPage();
        await page.goto(`http://${HOST}:${PORT}/?visual=1&scene=3d`, { waitUntil: 'networkidle' });

        const hasGpu = await page.evaluate(() => Boolean(navigator.gpu));
        if (!hasGpu) {
            process.stdout.write('3D smoke skipped: navigator.gpu unavailable in browser context\n');
            return;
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
            process.stdout.write(`3D smoke skipped: ${markers.skipped}\n`);
            return;
        }
        if (markers.error || !markers.ready) {
            throw new Error(`3D smoke failed: ${markers.error || 'scene did not become ready'}`);
        }

        await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
        await page.locator('#plot-container').screenshot({ path: OUT_PATH });
        process.stdout.write(`3D smoke: OK (${path.relative(ROOT, OUT_PATH)})\n`);
    } finally {
        if (browser) await browser.close();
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

