import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { scatter } from '../plots/scatter';
import { step } from '../plots/step';
import { band } from '../plots/band';
import { bars } from '../plots/bar';
import { hist } from '../plots/hist';
import { errorbars } from '../plots/errorbars';
import { candlestick } from '../plots/candlestick';
import { stackedArea } from '../plots/stacked_area';
import { heatmap } from '../plots/heatmap';
import { contour } from '../plots/contour';
import { contourf } from '../plots/contourf';
import { surface2d } from '../plots/surface2d';
import { image } from '../plots/image';
import { datashader } from '../plots/datashader';
import { quiver } from '../plots/quiver';
import { streamplot } from '../plots/streamplot';
import { hexbin } from '../plots/hexbin';
import { boxplot } from '../plots/boxplot';
import { violin } from '../plots/violin';
import { density1d, density2d } from '../plots/density';
import { voronoiplot } from '../plots/voronoi';
import { rug } from '../plots/rug';
import { strip, beeswarmLite } from '../plots/strip';
import { scatter3d } from '../plots/scatter3d';
import { line3d } from '../plots/line3d';
import { meshInstances3d, buildMeshInstanceData } from '../plots/mesh_instances3d';
import { surface3d } from '../plots/surface3d';
import { volume3d } from '../plots/volume3d';
import { isosurface3d } from '../plots/isosurface3d';
import { AnnotationManager } from '../ui/annotations';
import { Interaction } from '../ui/interaction';
import { GlobalIdAllocator } from '../renderer/picking';

declare global {
    interface Window {
        __WEBGPU_CHART_VISUAL_READY__?: boolean;
        __WEBGPU_CHART_VISUAL_ERROR__?: string;
        __WEBGPU_CHART_VISUAL_SKIPPED__?: string;
    }
}

type SceneId =
    | 'core'
    | 'log'
    | 'annotations'
    | 'phase8'
    | 'picking'
    | '3d'
    | 'phase25b'
    | 'phase25c'
    | 'phase25d'
    | 'phase25e';

async function waitForFrames(fig: Figure, minFrames = 2, timeoutMs = 3000): Promise<void> {
    if (!fig.renderer) return;
    await new Promise<void>((resolve) => {
        let frames = 0;
        const off = fig.renderer.addStatsListener(() => {
            frames++;
            if (frames >= minFrames) {
                off();
                resolve();
            }
        });
        fig.requestRender();
        window.setTimeout(() => {
            off();
            resolve();
        }, timeoutMs);
    });
    await new Promise<void>((resolve) => window.setTimeout(resolve, 60));
}

async function createFigureWithAxis(): Promise<{ fig: Figure; axis: Axis; container: HTMLElement }> {
    const container = document.getElementById('plot-container');
    if (!container) {
        throw new Error('Missing #plot-container');
    }

    const fig = new Figure('plot-container');
    await fig.ready();

    const axis = new Axis();
    applyDemoAxisStyle(axis);
    axis.setOpts({
        viewport: { x: 0, y: 0, w: 1, h: 1 },
        margins: { left: 64, right: 24, top: 24, bottom: 48 }
    });
    fig.addAxis(axis);

    return { fig, axis, container };
}

function dataToDevicePixels(fig: Figure, axis: Axis, dataX: number, dataY: number): { x: number; y: number } {
    const rect = fig.canvas.getBoundingClientRect();
    const vp = axis.viewport;
    const margins = axis.margins;
    const plotLeft = rect.width * vp.x + margins.left;
    const plotTop = rect.height * vp.y + margins.top;
    const plotW = rect.width * vp.w - margins.left - margins.right;
    const plotH = rect.height * vp.h - margins.top - margins.bottom;

    const xmin = axis.limits.xmin.get();
    const xmax = axis.limits.xmax.get();
    const ymin = axis.limits.ymin.get();
    const ymax = axis.limits.ymax.get();

    const tx = (dataX - xmin) / Math.max(1e-12, (xmax - xmin));
    const ty = (dataY - ymin) / Math.max(1e-12, (ymax - ymin));
    const pxCss = plotLeft + tx * plotW;
    const pyCss = plotTop + (1 - ty) * plotH;
    const scaleX = fig.canvas.width / Math.max(1, rect.width);
    const scaleY = fig.canvas.height / Math.max(1, rect.height);
    return {
        x: pxCss * scaleX,
        y: pyCss * scaleY
    };
}

function project3DToDevicePixels(fig: Figure, axis: Axis, x: number, y: number, z: number): { x: number; y: number } {
    const cam = axis.camera3D;
    if (!cam) {
        throw new Error('Axis camera3D unavailable');
    }
    const rect = fig.canvas.getBoundingClientRect();
    const vp = axis.viewport;
    const margins = axis.margins;
    const plotLeft = rect.width * vp.x + margins.left;
    const plotTop = rect.height * vp.y + margins.top;
    const plotW = Math.max(1, rect.width * vp.w - margins.left - margins.right);
    const plotH = Math.max(1, rect.height * vp.h - margins.top - margins.bottom);
    const aspect = Math.max(1e-6, plotW / plotH);

    const m = cam.getViewProjectionMatrix(aspect);
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    const invW = Math.abs(cw) > 1e-12 ? 1 / cw : 1;
    const ndcX = cx * invW;
    const ndcY = cy * invW;

    const cssX = plotLeft + (ndcX * 0.5 + 0.5) * plotW;
    const cssY = plotTop + (1 - (ndcY * 0.5 + 0.5)) * plotH;
    const scaleX = fig.canvas.width / Math.max(1, rect.width);
    const scaleY = fig.canvas.height / Math.max(1, rect.height);
    return { x: cssX * scaleX, y: cssY * scaleY };
}

async function runCoreScene(): Promise<void> {
    const { fig, axis } = await createFigureWithAxis();

    const n = 900;
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        x[i] = t * 12;
        y[i] = Math.sin(t * Math.PI * 4) + 0.25 * Math.cos(t * Math.PI * 17);
    }

    lines(axis, x, y, {
        name: 'Signal',
        color: [0.12, 0.38, 0.92, 1],
        width: 2.5
    });

    const xs = new Float32Array(Math.floor(n / 15));
    const ys = new Float32Array(xs.length);
    for (let i = 0; i < xs.length; i++) {
        const idx = i * 15;
        xs[i] = x[idx];
        ys[i] = y[idx];
    }
    scatter(axis, xs, ys, {
        name: 'Samples',
        color: [0.92, 0.22, 0.32, 0.95],
        size: 5
    });

    axis.limits.xmin.set(0);
    axis.limits.xmax.set(12);
    axis.limits.ymin.set(-1.8);
    axis.limits.ymax.set(1.8);
    await waitForFrames(fig);
}

async function runLogScene(): Promise<void> {
    const { fig, axis } = await createFigureWithAxis();

    axis.xScale = 'log';
    axis.yScale = 'log';

    const n = 640;
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const xv = 10 ** (t * 3);
        x[i] = xv;
        y[i] = Math.max(1e-3, 0.9 * Math.sqrt(xv) + 0.2 * Math.sin(t * Math.PI * 12));
    }

    lines(axis, x, y, {
        name: 'Power Law',
        color: [0.1, 0.5, 0.25, 1],
        width: 2
    });

    const sx = new Float32Array(28);
    const sy = new Float32Array(28);
    for (let i = 0; i < sx.length; i++) {
        const t = i / (sx.length - 1);
        const xv = 10 ** (t * 3);
        sx[i] = xv;
        sy[i] = Math.max(1e-3, 0.9 * Math.sqrt(xv));
    }

    scatter(axis, sx, sy, {
        color: [0.82, 0.35, 0.12, 0.95],
        size: 5
    });

    axis.limits.xmin.set(1);
    axis.limits.xmax.set(1000);
    axis.limits.ymin.set(0.7);
    axis.limits.ymax.set(35);
    await waitForFrames(fig);
}

async function runAnnotationScene(): Promise<void> {
    const { fig, axis, container } = await createFigureWithAxis();

    const n = 500;
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        x[i] = t * 100;
        y[i] = 40 + 20 * Math.sin(t * Math.PI * 5);
    }
    lines(axis, x, y, {
        color: [0.08, 0.35, 0.86, 0.95],
        width: 2
    });

    const annotations = new AnnotationManager(axis, container);
    const interaction = new Interaction(fig);
    annotations.setInteraction(interaction);
    axis.annotations = annotations;

    annotations.addBand({
        axis: 'x',
        min: 22,
        max: 36,
        color: '#fbbf24',
        opacity: 0.2
    });
    annotations.addBox({
        xmin: 58,
        xmax: 83,
        ymin: 18,
        ymax: 62,
        color: '#22c55e',
        opacity: 0.18,
        edgeColor: '#15803d',
        edgeWidth: 2
    });
    annotations.addLine({
        x1: 14,
        y1: 72,
        x2: 44,
        y2: 52,
        color: '#ef4444',
        width: 2,
        arrowEnd: true
    });
    annotations.addText({
        x: 30,
        y: 78,
        text: 'Peak Region',
        color: '#111827',
        bgColor: '#ffffff',
        bgOpacity: 0.85,
        borderColor: '#d1d5db',
        borderWidth: 1
    });

    axis.limits.xmin.set(0);
    axis.limits.xmax.set(100);
    axis.limits.ymin.set(0);
    axis.limits.ymax.set(100);
    await waitForFrames(fig);
}

async function runPhase8Scene(): Promise<void> {
    const container = document.getElementById('plot-container');
    if (!container) {
        throw new Error('Missing #plot-container');
    }

    const fig = new Figure('plot-container');
    await fig.ready();

    const axTop = new Axis({
        viewport: { x: 0, y: 0, w: 1, h: 0.5 },
        margins: { left: 64, right: 24, top: 24, bottom: 42 }
    });
    const axBottom = new Axis({
        viewport: { x: 0, y: 0.5, w: 1, h: 0.5 },
        margins: { left: 64, right: 24, top: 24, bottom: 48 }
    });

    applyDemoAxisStyle(axTop);
    applyDemoAxisStyle(axBottom);
    axTop.title = 'Phase8 Hexbin';
    axBottom.title = 'Phase8 Box+Violin';
    axTop.xTitle = 'x';
    axTop.yTitle = 'y';
    axBottom.xTitle = 'group';
    axBottom.yTitle = 'value';
    fig.addAxis(axTop);
    fig.addAxis(axBottom);

    const n = 70000;
    const hx = new Float32Array(n);
    const hy = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1);
        const mode = i % 3;
        if (mode === 0) {
            hx[i] = 1.4 + Math.cos(t * Math.PI * 14) * 0.9 + Math.sin(t * 17) * 0.2;
            hy[i] = 1.2 + Math.sin(t * Math.PI * 11) * 0.7 + Math.cos(t * 21) * 0.2;
        } else if (mode === 1) {
            hx[i] = 4.9 + Math.cos(t * Math.PI * 9) * 1.0 + Math.sin(t * 25) * 0.25;
            hy[i] = 3.1 + Math.sin(t * Math.PI * 10) * 0.85 + Math.cos(t * 13) * 0.25;
        } else {
            hx[i] = 3.4 + Math.cos(t * Math.PI * 19) * 0.65 + Math.sin(t * 29) * 0.2;
            hy[i] = 5.0 + Math.sin(t * Math.PI * 13) * 0.9 + Math.cos(t * 15) * 0.2;
        }
    }
    hexbin(axTop, hx, hy, {
        gridSize: 44,
        minCount: 2,
        lowColor: '#c7d2fe',
        highColor: '#1d4ed8',
        opacity: 0.9
    });
    axTop.limits.xmin.set(-0.5);
    axTop.limits.xmax.set(7.2);
    axTop.limits.ymin.set(-0.4);
    axTop.limits.ymax.set(7.0);

    const groups = ['A', 'B', 'C'];
    const x = new Float32Array([1, 2, 3]);
    const samples: Float32Array[] = [];
    for (let g = 0; g < x.length; g++) {
        const count = 180;
        const arr = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const t = i / Math.max(1, count - 1);
            const base = 2.2 + g * 0.9;
            const wave = Math.sin((g + 1) * t * Math.PI * 6) * (0.35 + g * 0.08);
            const ripple = Math.cos(t * Math.PI * 17 + g) * 0.12;
            arr[i] = base + wave + ripple;
        }
        samples.push(arr);
    }

    boxplot(axBottom, x, samples, {
        width: 0.46,
        boxColor: '#93c5fd',
        whiskerColor: '#0f172a',
        medianColor: '#ef4444',
        showOutliers: true
    });
    violin(axBottom, x, samples, {
        width: 0.85,
        opacity: 0.36,
        colors: ['#2563eb', '#059669', '#d97706'],
        outlines: true,
        showMedian: false
    });

    axBottom.setCategories('x', groups);
    axBottom.limits.xmin.set(0.4);
    axBottom.limits.xmax.set(3.6);
    axBottom.limits.ymin.set(1.0);
    axBottom.limits.ymax.set(5.2);

    await waitForFrames(fig);
}

async function runPhase25BScene(): Promise<void> {
    const fig = new Figure('plot-container');
    await fig.ready();

    const axTop = new Axis({
        viewport: { x: 0, y: 0, w: 1, h: 0.5 },
        margins: { left: 64, right: 24, top: 24, bottom: 38 }
    });
    const axBottom = new Axis({
        viewport: { x: 0, y: 0.5, w: 1, h: 0.5 },
        margins: { left: 64, right: 24, top: 24, bottom: 48 }
    });
    applyDemoAxisStyle(axTop);
    applyDemoAxisStyle(axBottom);
    axTop.title = 'Phase25B Core 2D';
    axBottom.title = 'Phase25B Core 2D';
    fig.addAxis(axTop);
    fig.addAxis(axBottom);

    const n = 120;
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const yLow = new Float32Array(n);
    const yHigh = new Float32Array(n);
    const yStep = new Float32Array(n);
    const yErr = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1);
        x[i] = t * 16;
        y[i] = 2 + Math.sin(t * Math.PI * 5) * 0.9;
        yLow[i] = y[i] - 0.35 - 0.15 * Math.cos(t * Math.PI * 3);
        yHigh[i] = y[i] + 0.35 + 0.15 * Math.cos(t * Math.PI * 3);
        yStep[i] = 0.9 + Math.floor(t * 10) * 0.25;
        yErr[i] = 0.12 + 0.08 * (0.5 + 0.5 * Math.sin(t * Math.PI * 7));
    }
    lines(axTop, x, y, { color: '#2563eb', linewidth: 2, label: 'line', zorder: 2, inspectable: true });
    scatter(axTop, x, y, { markersize: 3.2, color: '#dc2626', alpha: 0.8, inspectable: true, zorder: 3 });
    step(axTop, x, yStep, { where: 'mid', color: '#7c3aed', linewidth: 1.6, alpha: 0.9, zorder: 4 });
    band(axTop, x, yLow, yHigh, { fillcolor: '#93c5fd', fillalpha: 0.35, linewidth: 1.2, linecolor: '#1e40af', zorder: 1 });
    errorbars(axTop, x, y, { yerr: yErr, linewidth: 1.2, capWidth: 1.8, whiskerWidth: 1.1, capColor: '#0f172a', zorder: 5 });
    axTop.limits.xmin.set(0);
    axTop.limits.xmax.set(16);
    axTop.limits.ymin.set(-0.2);
    axTop.limits.ymax.set(4.8);

    const nb = 18;
    const xb = new Float32Array(nb);
    const yb = new Float32Array(nb);
    for (let i = 0; i < nb; i++) {
        xb[i] = i;
        yb[i] = 1.4 + 0.8 * Math.sin(i * 0.45) + 0.25 * Math.cos(i * 1.2);
    }
    bars(axBottom, xb, yb, {
        color: yb,
        colormap: 'viridis',
        colorrange: [0.4, 2.6],
        edgecolor: '#0f172a',
        edgewidth: 0.8,
        alpha: 0.45,
        zorder: 1
    });

    const histValues = new Float32Array(1200);
    for (let i = 0; i < histValues.length; i++) {
        histValues[i] = Math.sin(i * 0.07) + 0.35 * Math.cos(i * 0.21);
    }
    hist(axBottom, histValues, {
        bins: 26,
        normalization: 'probability',
        color: '#16a34a',
        edgecolor: '#14532d',
        alpha: 0.25,
        zorder: 2
    });

    const nc = 30;
    const xc = new Float32Array(nc);
    const o = new Float32Array(nc);
    const h = new Float32Array(nc);
    const l = new Float32Array(nc);
    const c = new Float32Array(nc);
    for (let i = 0; i < nc; i++) {
        const base = 7 + Math.sin(i * 0.22) * 1.4;
        const close = base + Math.cos(i * 0.53) * 0.35;
        const open = base + Math.sin(i * 0.41) * 0.3;
        xc[i] = i * 0.55 + 1.5;
        o[i] = open;
        c[i] = close;
        h[i] = Math.max(open, close) + 0.25;
        l[i] = Math.min(open, close) - 0.25;
    }
    candlestick(axBottom, xc, o, h, l, c, {
        width: 0.42,
        upcolor: '#16a34a',
        downcolor: '#dc2626',
        wickcolor: '#0f172a',
        alpha: 0.75,
        zorder: 4
    });

    const xs = new Float32Array(36);
    const s1 = new Float32Array(36);
    const s2 = new Float32Array(36);
    const s3 = new Float32Array(36);
    for (let i = 0; i < 36; i++) {
        const t = i / 35;
        xs[i] = i * 0.45 + 1;
        s1[i] = 0.5 + 0.25 * Math.sin(t * Math.PI * 4);
        s2[i] = 0.35 + 0.2 * Math.cos(t * Math.PI * 3 + 0.3);
        s3[i] = 0.25 + 0.15 * Math.sin(t * Math.PI * 5 + 1.1);
    }
    stackedArea(axBottom, xs, [s1, s2, s3], {
        stackOffset: 'zero',
        stackOrder: 'reverse',
        outlines: true,
        lineWidth: 1.1,
        colormap: 'plasma',
        alpha: 0.42,
        zorder: 3
    });

    axBottom.limits.xmin.set(0);
    axBottom.limits.xmax.set(20);
    axBottom.limits.ymin.set(0);
    axBottom.limits.ymax.set(11);
    await waitForFrames(fig, 3);
}

async function runPhase25CScene(): Promise<void> {
    const fig = new Figure('plot-container');
    await fig.ready();

    const axTop = new Axis({
        viewport: { x: 0, y: 0, w: 1, h: 0.5 },
        margins: { left: 64, right: 24, top: 24, bottom: 38 }
    });
    const axBottom = new Axis({
        viewport: { x: 0, y: 0.5, w: 1, h: 0.5 },
        margins: { left: 64, right: 24, top: 24, bottom: 48 }
    });
    applyDemoAxisStyle(axTop);
    applyDemoAxisStyle(axBottom);
    axTop.title = 'Phase25C Field/Raster';
    axBottom.title = 'Phase25C Vector/Aggregation';
    fig.addAxis(axTop);
    fig.addAxis(axBottom);

    const w = 52;
    const h = 40;
    const extent = { xmin: -2.2, xmax: 2.2, ymin: -1.8, ymax: 1.8 };
    const values = new Float32Array(w * h);
    for (let yy = 0; yy < h; yy++) {
        const y = extent.ymin + (yy / Math.max(1, h - 1)) * (extent.ymax - extent.ymin);
        for (let xx = 0; xx < w; xx++) {
            const x = extent.xmin + (xx / Math.max(1, w - 1)) * (extent.xmax - extent.xmin);
            values[yy * w + xx] = Math.sin(x * 2.5) * Math.cos(y * 3.1) + 0.3 * Math.cos((x + y) * 2.8);
        }
    }
    heatmap(axTop, values, {
        width: w,
        height: h,
        extent,
        colormap: 'magma',
        colorrange: [-1.5, 1.5],
        lowclip: '#1e293b',
        highclip: '#f8fafc',
        alpha: 0.6
    });
    contourf(axTop, values, {
        width: w,
        height: h,
        extent,
        levels: 10,
        colormap: 'plasma',
        interpolation: 'linear',
        alpha: 0.38
    });
    contour(axTop, values, {
        width: w,
        height: h,
        extent,
        levels: 12,
        color: '#0f172a',
        linewidth: 1.05,
        alpha: 0.9,
        zorder: 6
    });
    surface2d(axTop, values, {
        width: w,
        height: h,
        extent,
        colormap: 'viridis',
        alpha: 0.18
    });
    const iw = 28;
    const ih = 22;
    const rgba = new Uint8Array(iw * ih * 4);
    for (let j = 0; j < ih; j++) {
        for (let i = 0; i < iw; i++) {
            const k = (j * iw + i) * 4;
            rgba[k + 0] = Math.floor((i / Math.max(1, iw - 1)) * 255);
            rgba[k + 1] = Math.floor((j / Math.max(1, ih - 1)) * 255);
            rgba[k + 2] = 200;
            rgba[k + 3] = 190;
        }
    }
    image(axTop, rgba, {
        width: iw,
        height: ih,
        extent: { xmin: -2.2, xmax: -0.4, ymin: -1.8, ymax: -0.4 },
        interpolation: 'linear',
        alpha: 0.82,
        zorder: 1
    });
    axTop.limits.xmin.set(extent.xmin);
    axTop.limits.xmax.set(extent.xmax);
    axTop.limits.ymin.set(extent.ymin);
    axTop.limits.ymax.set(extent.ymax);

    const n = 26000;
    const xd = new Float32Array(n);
    const yd = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1);
        xd[i] = Math.cos(t * Math.PI * 18) * (1.4 + 0.35 * Math.sin(t * 11)) + (i % 17) * 0.03;
        yd[i] = Math.sin(t * Math.PI * 14) * (1.2 + 0.25 * Math.cos(t * 9)) + (i % 19) * 0.02;
    }
    datashader(axBottom, xd, yd, {
        width: 120,
        height: 88,
        colormap: 'viridis',
        colorrange: [0, 1],
        normalize: 'log',
        alpha: 0.72
    });
    hexbin(axBottom, xd, yd, {
        gridSize: 34,
        colormap: 'plasma',
        colorrange: [1, 130],
        edgecolor: '#0f172a',
        edgewidth: 0.4,
        alpha: 0.35,
        zorder: 4
    });

    const qn = 14;
    const qx = new Float32Array(qn * qn);
    const qy = new Float32Array(qn * qn);
    const qu = new Float32Array(qn * qn);
    const qv = new Float32Array(qn * qn);
    let p = 0;
    for (let j = 0; j < qn; j++) {
        const y = -2 + (j / Math.max(1, qn - 1)) * 4;
        for (let i = 0; i < qn; i++) {
            const x = -2 + (i / Math.max(1, qn - 1)) * 4;
            qx[p] = x;
            qy[p] = y;
            qu[p] = -y * 0.5;
            qv[p] = x * 0.5;
            p++;
        }
    }
    quiver(axBottom, qx, qy, qu, qv, {
        linewidth: 1.2,
        colormap: 'viridis',
        colorrange: [0, 1.6],
        alpha: 0.85,
        zorder: 6
    });
    streamplot(axBottom, qu, qv, {
        width: qn,
        height: qn,
        extent: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
        density: 16,
        seedMode: 'grid',
        colormap: 'turbo',
        colorrange: [0, 1.6],
        widthBySpeed: true,
        colorBySpeed: true,
        zorder: 7
    });
    axBottom.limits.xmin.set(-2.2);
    axBottom.limits.xmax.set(2.2);
    axBottom.limits.ymin.set(-2.2);
    axBottom.limits.ymax.set(2.2);
    await waitForFrames(fig, 3);
}

async function runPhase25DScene(): Promise<void> {
    const fig = new Figure('plot-container');
    await fig.ready();

    const axA = new Axis({ viewport: { x: 0, y: 0, w: 0.5, h: 0.5 }, margins: { left: 58, right: 16, top: 20, bottom: 34 } });
    const axB = new Axis({ viewport: { x: 0.5, y: 0, w: 0.5, h: 0.5 }, margins: { left: 50, right: 16, top: 20, bottom: 34 } });
    const axC = new Axis({ viewport: { x: 0, y: 0.5, w: 0.5, h: 0.5 }, margins: { left: 58, right: 16, top: 22, bottom: 44 } });
    const axD = new Axis({ viewport: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, margins: { left: 50, right: 16, top: 22, bottom: 44 } });
    for (const ax of [axA, axB, axC, axD]) {
        applyDemoAxisStyle(ax);
        fig.addAxis(ax);
    }
    axA.title = 'Phase25D Density1D + Rug';
    axB.title = 'Phase25D Density2D + Voronoi';
    axC.title = 'Phase25D Box + Violin';
    axD.title = 'Phase25D Strip + Beeswarm';

    const n = 420;
    const samples = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        samples[i] = Math.sin(i * 0.09) + 0.35 * Math.cos(i * 0.23);
    }
    density1d(axA, samples, {
        resolution: 96,
        linewidth: 1.8,
        fillalpha: 0.28,
        fillcolor: '#93c5fd',
        color: '#1d4ed8',
        alpha: 0.9
    });
    rug(axA, samples, {
        orientation: 'x',
        tickLength: 0.07,
        linewidth: 1.2,
        colormap: 'viridis',
        colorrange: [-1.6, 1.6],
        alpha: 0.7
    });
    axA.limits.xmin.set(-1.8);
    axA.limits.xmax.set(1.8);
    axA.limits.ymin.set(0);
    axA.limits.ymax.set(0.9);

    const m = 280;
    const vx = new Float32Array(m);
    const vy = new Float32Array(m);
    for (let i = 0; i < m; i++) {
        const t = i / Math.max(1, m - 1);
        vx[i] = Math.cos(t * Math.PI * 9) + 0.15 * Math.sin(i * 0.7);
        vy[i] = Math.sin(t * Math.PI * 7) + 0.1 * Math.cos(i * 0.8);
    }
    density2d(axB, vx, vy, {
        width: 72,
        height: 64,
        colorrange: [0, 1],
        colormap: 'magma',
        alpha: 0.8
    });
    const vSel = new Float32Array(36);
    const wSel = new Float32Array(36);
    for (let i = 0; i < 36; i++) {
        vSel[i] = vx[i * 3];
        wSel[i] = vy[i * 3];
    }
    voronoiplot(axB, vSel, wSel, {
        fillOpacity: 0.22,
        linewidth: 1.0,
        colormap: 'turbo',
        colorrange: [0, 1],
        alpha: 0.85
    });
    axB.limits.xmin.set(-1.6);
    axB.limits.xmax.set(1.6);
    axB.limits.ymin.set(-1.6);
    axB.limits.ymax.set(1.6);

    const centers = new Float32Array([1, 2, 3]);
    const groups: Float32Array[] = [];
    for (let g = 0; g < centers.length; g++) {
        const arr = new Float32Array(140);
        for (let i = 0; i < arr.length; i++) {
            const t = i / Math.max(1, arr.length - 1);
            arr[i] = 2 + g * 0.8 + Math.sin(t * Math.PI * (3 + g)) * (0.25 + g * 0.05);
        }
        groups.push(arr);
    }
    boxplot(axC, centers, groups, {
        orientation: 'vertical',
        color: '#60a5fa',
        edgecolor: '#1e3a8a',
        edgewidth: 1.0,
        alpha: 0.85
    });
    violin(axC, centers, groups, {
        side: 'both',
        trim: true,
        colors: ['#2563eb', '#059669', '#d97706'],
        alpha: 0.35,
        outlines: true
    });
    axC.limits.xmin.set(0.4);
    axC.limits.xmax.set(3.6);
    axC.limits.ymin.set(1.2);
    axC.limits.ymax.set(4.8);

    strip(axD, centers, groups, {
        marker: 'circle',
        markersize: 3.4,
        stackStrategy: 'symmetric',
        alpha: 0.7,
        zorder: 2
    });
    beeswarmLite(axD, centers, groups, {
        marker: 'triangle',
        markersize: 3.2,
        collisionSpacing: 0.08,
        alpha: 0.55,
        zorder: 3
    });
    axD.limits.xmin.set(0.4);
    axD.limits.xmax.set(3.6);
    axD.limits.ymin.set(1.2);
    axD.limits.ymax.set(4.8);
    await waitForFrames(fig, 3);
}

async function runPhase25EScene(): Promise<void> {
    await run3DScene();
}

async function runPickingScene(): Promise<void> {
    const { fig, axis, container } = await createFigureWithAxis();

    const annotations = new AnnotationManager(axis, container);
    axis.annotations = annotations;
    const interaction = new Interaction(fig);
    annotations.setInteraction(interaction);

    const backBandId = annotations.addBand({
        id: 'pick-band-back',
        axis: 'x',
        min: 12,
        max: 78,
        color: '#1d4ed8',
        opacity: 0.22
    });
    const frontBoxId = annotations.addBox({
        id: 'pick-box-front',
        xmin: 34,
        xmax: 92,
        ymin: 18,
        ymax: 70,
        color: '#dc2626',
        opacity: 0.55,
        edgeColor: '#7f1d1d',
        edgeWidth: 1
    });
    const topBandId = annotations.addBand({
        id: 'pick-band-top',
        axis: 'y',
        min: 42,
        max: 88,
        color: '#16a34a',
        opacity: 0.45
    });
    annotations.setOrder([backBandId, frontBoxId, topBandId]);

    axis.limits.xmin.set(0);
    axis.limits.xmax.set(100);
    axis.limits.ymin.set(0);
    axis.limits.ymax.set(100);
    await waitForFrames(fig, 3);

    const renderer = fig.renderer;
    if (!renderer) {
        throw new Error('Renderer unavailable for picking scene');
    }

    const pickShape = async (x: number, y: number): Promise<string | null> => {
        const pixel = dataToDevicePixels(fig, axis, x, y);
        const result = await renderer.pick(pixel.x, pixel.y);
        if (!result.hit || !result.id) return null;
        const meta = GlobalIdAllocator.resolve(result.id.objectId) as { shapeId?: string } | undefined;
        return meta?.shapeId ?? null;
    };

    const overlapTop = await pickShape(55, 52);
    if (overlapTop !== topBandId) {
        throw new Error(`Expected top overlap pick "${topBandId}", got "${overlapTop ?? 'none'}"`);
    }

    const boxOnly = await pickShape(86, 26);
    if (boxOnly !== frontBoxId) {
        throw new Error(`Expected box-only pick "${frontBoxId}", got "${boxOnly ?? 'none'}"`);
    }

    const bandOnly = await pickShape(18, 8);
    if (bandOnly !== backBandId) {
        throw new Error(`Expected band-only pick "${backBandId}", got "${bandOnly ?? 'none'}"`);
    }
}

async function run3DScene(): Promise<void> {
    const { fig, axis } = await createFigureWithAxis();
    axis.enable3D({
        projection: 'perspective',
        target: [0, 0, 0],
        distance: 16,
        yaw: 0.72,
        pitch: 0.36
    });
    axis.title = '3D Smoke';

    const n = 1200;
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const z = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = (i / Math.max(1, n - 1)) * Math.PI * 10;
        x[i] = Math.cos(t) * (2.2 + 0.35 * Math.sin(t * 0.4));
        y[i] = Math.sin(t) * (2.2 + 0.35 * Math.sin(t * 0.4));
        z[i] = -3 + 6 * (i / Math.max(1, n - 1));
    }
    line3d(axis, x, y, z, { color: [0.88, 0.2, 0.26, 0.95] });
    scatter3d(axis, x, y, z, { color: [0.07, 0.49, 0.92, 0.8], size: 2.2, sizeScale: 1.1 });

    const instVertices = new Float32Array([
        -0.4, -0.4, -0.4,
         0.4, -0.4, -0.4,
         0.0,  0.4, -0.4,
         0.0,  0.0,  0.5
    ]);
    const instIndices = new Uint32Array([
        0, 1, 2,
        0, 1, 3,
        1, 2, 3,
        2, 0, 3
    ]);
    const instPositions = new Float32Array([
        -6.2, -4.2, 3.7,
        -5.4, -4.4, 3.9,
        -5.8, -3.6, 4.1
    ]);
    const instData = buildMeshInstanceData(instPositions, new Float32Array([1, 0.8, 1.2]));
    meshInstances3d(axis, instVertices, instIndices, instData, {
        instanceRotations: new Float32Array([
            0.2, 0.2, 0,
            0.4, 0.1, 0.3,
            0.1, 0.5, 0.2
        ]),
        instanceColors: new Float32Array([
            0.95, 0.45, 0.1, 0.9,
            0.25, 0.85, 0.35, 0.9,
            0.1, 0.62, 0.95, 0.9
        ]),
        alpha: 0.86,
        zorder: 2
    });

    const probeScatterX = new Float32Array([6.1]);
    const probeScatterY = new Float32Array([5.1]);
    const probeScatterZ = new Float32Array([4.6]);
    scatter3d(axis, probeScatterX, probeScatterY, probeScatterZ, {
        name: 'probe-scatter3d',
        color: [0.12, 0.95, 0.22, 1],
        size: 10,
        shape: 'square'
    });

    const probeLineX = new Float32Array([-7.3, -5.1]);
    const probeLineY = new Float32Array([-5.1, -5.1]);
    const probeLineZ = new Float32Array([4.4, 4.4]);
    line3d(axis, probeLineX, probeLineY, probeLineZ, {
        name: 'probe-line3d',
        color: [0.95, 0.88, 0.12, 1]
    });

    const w = 24;
    const h = 20;
    const values = new Float32Array(w * h);
    for (let row = 0; row < h; row++) {
        const yy = (row / Math.max(1, h - 1)) * 2 - 1;
        for (let col = 0; col < w; col++) {
            const xx = (col / Math.max(1, w - 1)) * 2 - 1;
            values[row * w + col] = Math.sin(xx * 3.4) * Math.cos(yy * 2.7);
        }
    }
    surface3d(axis, values, {
        width: w,
        height: h,
        xRange: [-4, 4],
        yRange: [-3.3, 3.3],
        zScale: 1.6,
        zOffset: -2.2,
        color: [0.93, 0.8, 0.24, 0.66],
        shading: 'lambert',
        wireframe: true,
        wireColor: [0.08, 0.1, 0.15, 0.45]
    });

    const vw = 16;
    const vh = 14;
    const vd = 12;
    const voxels = new Float32Array(vw * vh * vd);
    for (let zz = 0; zz < vd; zz++) {
        const zt = (zz / Math.max(1, vd - 1)) * 2 - 1;
        for (let yy = 0; yy < vh; yy++) {
            const yt = (yy / Math.max(1, vh - 1)) * 2 - 1;
            for (let xx = 0; xx < vw; xx++) {
                const xt = (xx / Math.max(1, vw - 1)) * 2 - 1;
                const r2 = xt * xt + yt * yt + zt * zt;
                voxels[zz * vw * vh + yy * vw + xx] = Math.exp(-r2 * 2.8);
            }
        }
    }
    volume3d(axis, voxels, {
        width: vw,
        height: vh,
        depth: vd,
        xRange: [-3.4, 3.4],
        yRange: [-2.8, 2.8],
        zRange: [-2.2, 2.2],
        mode: 'slice',
        sliceAxis: 'z',
        sliceIndex: 5,
        pointSize: 2,
        colormap: 'plasma',
        opacityScale: 0.7
    });
    isosurface3d(axis, voxels, {
        width: vw,
        height: vh,
        depth: vd,
        xRange: [-3.4, 3.4],
        yRange: [-2.8, 2.8],
        zRange: [-2.2, 2.2],
        isoLevel: 0.58,
        color: [0.74, 0.9, 0.84, 0.45],
        wireframe: true,
        maxFaces: 12_000
    });

    await waitForFrames(fig, 3);

    const renderer = fig.renderer;
    if (!renderer) {
        throw new Error('Renderer unavailable for 3D scene');
    }
    const pickTypeAt = async (p: { x: number; y: number; z: number }): Promise<string | null> => {
        const px = project3DToDevicePixels(fig, axis, p.x, p.y, p.z);
        const result = await renderer.pick(px.x, px.y);
        if (!result.hit || !result.id) return null;
        const meta = GlobalIdAllocator.resolve(result.id.objectId) as { type?: string } | undefined;
        return meta?.type ?? null;
    };

    const tScatter = await pickTypeAt({ x: probeScatterX[0], y: probeScatterY[0], z: probeScatterZ[0] });
    if (tScatter !== 'scatter3d') {
        throw new Error(`Expected scatter3d pick, got "${tScatter ?? 'none'}"`);
    }
    const tLine = await pickTypeAt({ x: (probeLineX[0] + probeLineX[1]) * 0.5, y: probeLineY[0], z: probeLineZ[0] });
    if (tLine !== 'line3d') {
        throw new Error(`Expected line3d pick, got "${tLine ?? 'none'}"`);
    }
    const tMesh = await pickTypeAt({ x: 0, y: 0, z: -2.2 });
    if (tMesh !== 'mesh3d') {
        throw new Error(`Expected mesh3d pick, got "${tMesh ?? 'none'}"`);
    }

    // Re-run one pick assertion in orthographic mode for camera-mode parity.
    if (axis.camera3D) {
        axis.camera3D.projection = 'orthographic';
        axis.camera3D.orthoSize = 9;
        axis.camera3D.version.set(axis.camera3D.version.get() + 1);
        axis.onRequestRender?.();
        await waitForFrames(fig, 2);
        const tScatterOrtho = await pickTypeAt({ x: probeScatterX[0], y: probeScatterY[0], z: probeScatterZ[0] });
        if (tScatterOrtho !== 'scatter3d') {
            throw new Error(`Expected scatter3d orthographic pick, got "${tScatterOrtho ?? 'none'}"`);
        }
    }
}

export async function runVisualRegressionScene(sceneRaw: string | null): Promise<void> {
    window.__WEBGPU_CHART_VISUAL_READY__ = false;
    window.__WEBGPU_CHART_VISUAL_ERROR__ = undefined;
    window.__WEBGPU_CHART_VISUAL_SKIPPED__ = undefined;

    if (!navigator.gpu) {
        window.__WEBGPU_CHART_VISUAL_SKIPPED__ = 'navigator.gpu unavailable';
        return;
    }

    const scene = (sceneRaw || 'core') as SceneId;
    try {
        if (scene === 'core') {
            await runCoreScene();
        } else if (scene === 'log') {
            await runLogScene();
        } else if (scene === 'annotations') {
            await runAnnotationScene();
        } else if (scene === 'phase8') {
            await runPhase8Scene();
        } else if (scene === 'phase25b') {
            await runPhase25BScene();
        } else if (scene === 'phase25c') {
            await runPhase25CScene();
        } else if (scene === 'phase25d') {
            await runPhase25DScene();
        } else if (scene === 'phase25e') {
            await runPhase25EScene();
        } else if (scene === 'picking') {
            await runPickingScene();
        } else if (scene === '3d') {
            await run3DScene();
        } else {
            throw new Error(`Unknown visual scene "${scene}"`);
        }

        window.__WEBGPU_CHART_VISUAL_READY__ = true;
    } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (
            msg.includes('No WebGPU adapter found')
            || msg.includes('WebGPU not supported')
            || msg.includes('Could not get WebGPU context')
        ) {
            window.__WEBGPU_CHART_VISUAL_SKIPPED__ = msg;
        } else {
            window.__WEBGPU_CHART_VISUAL_ERROR__ = msg;
        }
    }
}
