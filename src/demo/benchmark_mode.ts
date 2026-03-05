import { batch } from '../reactive/observable';
import { resourceTracker } from '../core/resource_tracker';
import type { RenderStats } from '../core/renderer';
import type { Figure } from '../scene/figure';
import type { Axis } from '../scene/axis';
import { PerfDemo } from './perf_demo';
import { Perf3DDemo } from './perf3d_demo';

type BenchConfig = {
    scenario: 'stress' | 'stress3d';
    warmupFrames: number;
    sampleFrames: number;
    latencyOps: number;
    timeoutMs: number;
};

type StatSummary = {
    min: number;
    max: number;
    mean: number;
    p50: number;
    p95: number;
};

type BenchmarkMetrics = {
    frameMs: StatSummary;
    compileMs: StatSummary;
    encodeMs: StatSummary;
    fps: StatSummary;
    interactivityLatencyMs: StatSummary;
    liveGpuBytes: number;
    jsHeapUsedBytes: number | null;
};

type BenchmarkReport = {
    generatedAt: string;
    config: BenchConfig;
    samples: number;
    metrics: BenchmarkMetrics;
    environment: {
        userAgent: string;
        devicePixelRatio: number;
        webgpu: boolean;
    };
};

type WindowWithBench = Window & {
    __WEBGPU_BENCHMARK__?: BenchmarkReport;
    __WEBGPU_BENCHMARK_ERROR__?: string;
};

function intParam(params: URLSearchParams, key: string, fallback: number, min: number, max: number): number {
    const raw = params.get(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function boolParam(params: URLSearchParams, key: string, fallback = false): boolean {
    const raw = params.get(key);
    if (raw === null) return fallback;
    if (raw === '1' || raw.toLowerCase() === 'true') return true;
    if (raw === '0' || raw.toLowerCase() === 'false') return false;
    return fallback;
}

function scenarioParam(params: URLSearchParams): BenchConfig['scenario'] {
    const raw = (params.get('scenario') || '').trim().toLowerCase();
    if (raw === 'stress3d' || raw === '3d') return 'stress3d';
    return 'stress';
}

function percentile(values: number[], q: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    const lower = sorted[base];
    const upper = sorted[Math.min(base + 1, sorted.length - 1)];
    return lower + (upper - lower) * rest;
}

function summarize(values: number[]): StatSummary {
    if (values.length === 0) {
        return { min: 0, max: 0, mean: 0, p50: 0, p95: 0 };
    }
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let sum = 0;
    for (const value of values) {
        if (value < min) min = value;
        if (value > max) max = value;
        sum += value;
    }
    return {
        min,
        max,
        mean: sum / values.length,
        p50: percentile(values, 0.5),
        p95: percentile(values, 0.95)
    };
}

function getJsHeapUsedBytes(): number | null {
    const perf = performance as Performance & { memory?: { usedJSHeapSize: number } };
    const used = perf.memory?.usedJSHeapSize;
    return typeof used === 'number' && Number.isFinite(used) ? used : null;
}

function ensureStatusBanner(parent: HTMLElement): HTMLDivElement {
    const el = document.createElement('div');
    Object.assign(el.style, {
        position: 'absolute',
        left: '10px',
        top: '10px',
        zIndex: '100010',
        background: 'rgba(0, 0, 0, 0.78)',
        color: '#ccffad',
        fontFamily: 'monospace',
        fontSize: '12px',
        padding: '8px 10px',
        borderRadius: '6px',
        pointerEvents: 'none'
    });
    parent.appendChild(el);
    return el;
}

function waitForNextStatsFrame(fig: Figure, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
        let done = false;
        const finish = (fn: () => void) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            off();
            fn();
        };
        const off = fig.renderer.addStatsListener(() => finish(resolve));
        const timer = window.setTimeout(() => {
            finish(() => reject(new Error('Timed out waiting for render stats.')));
        }, timeoutMs);
    });
}

async function collectFrameStats(fig: Figure, warmupFrames: number, sampleFrames: number, timeoutMs: number): Promise<RenderStats[]> {
    return new Promise((resolve, reject) => {
        const target = warmupFrames + sampleFrames;
        const collected: RenderStats[] = [];
        let done = false;
        const startedAt = performance.now();

        const finish = (fn: () => void) => {
            if (done) return;
            done = true;
            off();
            fn();
        };

        const off = fig.renderer.addStatsListener((stats) => {
            if (done) return;
            collected.push(stats);
            if (collected.length >= target) {
                const out = collected.slice(warmupFrames);
                finish(() => resolve(out));
            }
        });

        const pump = () => {
            if (done) return;
            if (performance.now() - startedAt > timeoutMs) {
                finish(() => reject(new Error(`Timed out collecting stats after ${timeoutMs} ms.`)));
                return;
            }
            fig.requestRender();
            requestAnimationFrame(pump);
        };

        pump();
    });
}

async function measureInteractivityLatency(fig: Figure, axis: Axis, ops: number, timeoutMs: number): Promise<number[]> {
    const latencies: number[] = [];
    for (let i = 0; i < ops; i++) {
        const xmin = axis.limits.xmin.get();
        const xmax = axis.limits.xmax.get();
        const span = xmax - xmin;
        const shift = span * (i % 2 === 0 ? 0.008 : -0.008);

        const t0 = performance.now();
        const waitNext = waitForNextStatsFrame(fig, timeoutMs);
        batch(() => {
            axis.limits.xmin.set(xmin + shift);
            axis.limits.xmax.set(xmax + shift);
        });
        fig.requestRender();
        await waitNext;
        latencies.push(performance.now() - t0);
    }
    return latencies;
}

async function measureCameraLatency(fig: Figure, axis: Axis, ops: number, timeoutMs: number): Promise<number[]> {
    const cam = axis.camera3D;
    if (!cam) return measureInteractivityLatency(fig, axis, ops, timeoutMs);
    const latencies: number[] = [];
    for (let i = 0; i < ops; i++) {
        const t0 = performance.now();
        const waitNext = waitForNextStatsFrame(fig, timeoutMs);
        if (i % 3 === 0) {
            cam.orbit(16, -8);
        } else if (i % 3 === 1) {
            cam.pan(10, -6, fig.canvas.height || 720);
        } else {
            cam.dolly(42);
        }
        fig.requestRender();
        await waitNext;
        latencies.push(performance.now() - t0);
    }
    return latencies;
}

function downloadReport(report: BenchmarkReport): void {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benchmark-stress-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

function getPlotContainer(): HTMLElement {
    const container = document.getElementById('plot-container');
    if (!container) {
        throw new Error('Benchmark mode requires #plot-container.');
    }
    return container;
}

export async function runBenchmarkMode(): Promise<void> {
    const w = window as WindowWithBench;
    w.__WEBGPU_BENCHMARK__ = undefined;
    w.__WEBGPU_BENCHMARK_ERROR__ = undefined;

    const params = new URLSearchParams(window.location.search);
    const config: BenchConfig = {
        scenario: scenarioParam(params),
        warmupFrames: intParam(params, 'warmupFrames', 90, 10, 2000),
        sampleFrames: intParam(params, 'sampleFrames', 240, 30, 4000),
        latencyOps: intParam(params, 'latencyOps', 24, 4, 500),
        timeoutMs: intParam(params, 'timeoutMs', 120000, 5000, 600000)
    };
    const shouldDownload = boolParam(params, 'download', false);
    const keepScene = boolParam(params, 'keepScene', false);

    const container = getPlotContainer();
    const status = ensureStatusBanner(container);

    try {
        resourceTracker.reset();
        status.textContent = `Benchmark: initializing ${config.scenario} scene...`;
        const demo = config.scenario === 'stress3d'
            ? new Perf3DDemo(container)
            : new PerfDemo(container);
        await demo.ready();

        const fig = demo.getFigure();
        const axis = demo.getAxis();
        if (!axis) {
            throw new Error('Benchmark mode failed to resolve axis from PerfDemo.');
        }

        status.textContent = `Benchmark: collecting ${config.warmupFrames + config.sampleFrames} frames...`;
        const frameStats = await collectFrameStats(fig, config.warmupFrames, config.sampleFrames, config.timeoutMs);

        status.textContent = `Benchmark: measuring interaction latency (${config.latencyOps} ops)...`;
        const latencyMs = config.scenario === 'stress3d'
            ? await measureCameraLatency(fig, axis, config.latencyOps, config.timeoutMs)
            : await measureInteractivityLatency(fig, axis, config.latencyOps, config.timeoutMs);

        const frameMs = frameStats.map((s) => s.frameMs);
        const compileMs = frameStats.map((s) => s.compileMs);
        const encodeMs = frameStats.map((s) => s.encodeMs);
        const fps = frameMs.map((ms) => (ms > 0 ? 1000 / ms : 0));
        const resources = resourceTracker.getSummary();

        const report: BenchmarkReport = {
            generatedAt: new Date().toISOString(),
            config,
            samples: frameStats.length,
            metrics: {
                frameMs: summarize(frameMs),
                compileMs: summarize(compileMs),
                encodeMs: summarize(encodeMs),
                fps: summarize(fps),
                interactivityLatencyMs: summarize(latencyMs),
                liveGpuBytes: resources.liveBytes,
                jsHeapUsedBytes: getJsHeapUsedBytes()
            },
            environment: {
                userAgent: navigator.userAgent,
                devicePixelRatio: window.devicePixelRatio || 1,
                webgpu: typeof navigator !== 'undefined' && 'gpu' in navigator
            }
        };

        w.__WEBGPU_BENCHMARK__ = report;
        status.textContent = `Benchmark done: frame p95 ${report.metrics.frameMs.p95.toFixed(2)} ms, fps p50 ${report.metrics.fps.p50.toFixed(1)}.`;
        console.log('[webgpu-chart bench report]', JSON.stringify(report));

        if (shouldDownload) {
            downloadReport(report);
        }

        if (!keepScene) {
            demo.dispose();
        }
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        w.__WEBGPU_BENCHMARK_ERROR__ = message;
        status.textContent = `Benchmark failed: ${message}`;
        console.error('[webgpu-chart bench error]', error);
        throw error;
    }
}
