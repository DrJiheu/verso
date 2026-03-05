import { Axis } from '../scene/axis';
import { Color } from '../core/color';
import { lines, type LinePlot, type LineOpts } from './lines';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';
import { normalizeCommonPlotOpts } from './common_opts';

export interface StreamplotOpts {
    name?: string;
    label?: string;
    width: number;
    height: number;
    extent?: { xmin: number; xmax: number; ymin: number; ymax: number };
    density?: number; // seeds per axis
    seedMode?: 'grid' | 'random';
    seedJitter?: number;
    randomSeed?: number;
    maxStreamlines?: number;
    maxSteps?: number;
    minPoints?: number;
    stepSize?: number;
    integrator?: 'euler' | 'rk2';
    adaptiveStep?: boolean;
    minStepFactor?: number;
    maxStepFactor?: number;
    bidirectional?: boolean;
    minSpeed?: number;
    colorBySpeed?: boolean;
    widthBySpeed?: boolean;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    lowColor?: number[] | string | Color;
    highColor?: number[] | string | Color;
    widthRange?: [number, number];
    alpha?: number;
    opacity?: number;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    inspectable?: boolean;
    inspector_label?: string;
    lineOpts?: LineOpts;
}

export interface StreamlinePath {
    x: Float32Array;
    y: Float32Array;
    avgSpeed: number;
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function seededRng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

function colorLerp(a: number[], b: number[], t: number): [number, number, number, number] {
    return [
        lerp(a[0], b[0], t),
        lerp(a[1], b[1], t),
        lerp(a[2], b[2], t),
        lerp(a[3], b[3], t)
    ];
}

export function buildStreamlines(u: Float32Array, v: Float32Array, opts: StreamplotOpts): StreamlinePath[] {
    const width = Math.max(1, Math.floor(opts.width));
    const height = Math.max(1, Math.floor(opts.height));
    const extent = opts.extent ?? { xmin: 0, xmax: width, ymin: 0, ymax: height };
    const density = Math.max(2, Math.floor(opts.density ?? 16));
    const maxSteps = Math.max(4, Math.floor(opts.maxSteps ?? 200));
    const minPoints = Math.max(2, Math.floor(opts.minPoints ?? 2));
    const stepSizeBase = opts.stepSize ?? Math.min(
        (extent.xmax - extent.xmin) / width,
        (extent.ymax - extent.ymin) / height
    );
    const minSpeed = opts.minSpeed ?? 1e-4;
    const minStepFactor = Math.max(1e-4, opts.minStepFactor ?? 0.4);
    const maxStepFactor = Math.max(minStepFactor, opts.maxStepFactor ?? 2.2);
    const integrator = opts.integrator ?? 'euler';
    const adaptiveStep = opts.adaptiveStep ?? false;
    const bidirectional = opts.bidirectional ?? false;
    const seedMode = opts.seedMode ?? 'grid';
    const seedJitter = Math.max(0, opts.seedJitter ?? 0);
    const rng = seededRng(Math.floor(opts.randomSeed ?? 1337));

    const sample = (x: number, y: number): [number, number] => {
        const tx = (x - extent.xmin) / (extent.xmax - extent.xmin);
        const ty = (y - extent.ymin) / (extent.ymax - extent.ymin);
        const gx = tx * (width - 1);
        const gy = ty * (height - 1);
        if (gx < 0 || gx > width - 1 || gy < 0 || gy > height - 1) return [0, 0];

        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const x1 = Math.min(width - 1, x0 + 1);
        const y1 = Math.min(height - 1, y0 + 1);
        const fx = gx - x0;
        const fy = gy - y0;

        const idx00 = y0 * width + x0;
        const idx10 = y0 * width + x1;
        const idx01 = y1 * width + x0;
        const idx11 = y1 * width + x1;

        const u00 = u[idx00] ?? 0;
        const u10 = u[idx10] ?? 0;
        const u01 = u[idx01] ?? 0;
        const u11 = u[idx11] ?? 0;
        const v00 = v[idx00] ?? 0;
        const v10 = v[idx10] ?? 0;
        const v01 = v[idx01] ?? 0;
        const v11 = v[idx11] ?? 0;

        const ux0 = u00 + (u10 - u00) * fx;
        const ux1 = u01 + (u11 - u01) * fx;
        const uy0 = v00 + (v10 - v00) * fx;
        const uy1 = v01 + (v11 - v01) * fx;

        const ux = ux0 + (ux1 - ux0) * fy;
        const uy = uy0 + (uy1 - uy0) * fy;
        return [ux, uy];
    };

    const integrate = (x0: number, y0: number, direction: number): { x: number[]; y: number[]; speedSum: number; samples: number } => {
        let x = x0;
        let y = y0;
        const xs: number[] = [x];
        const ys: number[] = [y];
        let speedSum = 0;
        let samples = 0;

        for (let i = 0; i < maxSteps; i++) {
            const [ux, uy] = sample(x, y);
            const speed = Math.hypot(ux, uy);
            if (!isFinite(speed) || speed < minSpeed) break;
            speedSum += speed;
            samples++;

            const base = adaptiveStep
                ? stepSizeBase * clamp(1 / speed, minStepFactor, maxStepFactor)
                : stepSizeBase;

            let nx = ux / speed * direction;
            let ny = uy / speed * direction;
            if (integrator === 'rk2') {
                const midX = x + nx * base * 0.5;
                const midY = y + ny * base * 0.5;
                const [mux, muy] = sample(midX, midY);
                const ms = Math.hypot(mux, muy);
                if (ms >= minSpeed && isFinite(ms)) {
                    nx = mux / ms * direction;
                    ny = muy / ms * direction;
                }
            }

            x += nx * base;
            y += ny * base;
            if (x < extent.xmin || x > extent.xmax || y < extent.ymin || y > extent.ymax) break;
            xs.push(x);
            ys.push(y);
        }

        return { x: xs, y: ys, speedSum, samples };
    };

    const seedCount = seedMode === 'random'
        ? density * density
        : density * density;
    const seeds: Array<[number, number]> = [];
    if (seedMode === 'random') {
        for (let i = 0; i < seedCount; i++) {
            const x = extent.xmin + rng() * (extent.xmax - extent.xmin);
            const y = extent.ymin + rng() * (extent.ymax - extent.ymin);
            seeds.push([x, y]);
        }
    } else {
        const cellW = (extent.xmax - extent.xmin) / density;
        const cellH = (extent.ymax - extent.ymin) / density;
        for (let sy = 0; sy < density; sy++) {
            const cy = extent.ymin + (sy + 0.5) * cellH;
            for (let sx = 0; sx < density; sx++) {
                const cx = extent.xmin + (sx + 0.5) * cellW;
                const jx = (rng() * 2 - 1) * cellW * seedJitter * 0.5;
                const jy = (rng() * 2 - 1) * cellH * seedJitter * 0.5;
                seeds.push([clamp(cx + jx, extent.xmin, extent.xmax), clamp(cy + jy, extent.ymin, extent.ymax)]);
            }
        }
    }

    const cap = Math.max(1, Math.floor(opts.maxStreamlines ?? seeds.length));
    const paths: StreamlinePath[] = [];
    for (let i = 0; i < seeds.length && paths.length < cap; i++) {
        const [sx, sy] = seeds[i];
        const fwd = integrate(sx, sy, 1);
        let xPoints = fwd.x;
        let yPoints = fwd.y;
        let speedSum = fwd.speedSum;
        let samples = fwd.samples;

        if (bidirectional) {
            const back = integrate(sx, sy, -1);
            const bx = back.x.slice().reverse();
            const by = back.y.slice().reverse();
            if (bx.length > 0) bx.pop();
            if (by.length > 0) by.pop();
            xPoints = bx.concat(fwd.x);
            yPoints = by.concat(fwd.y);
            speedSum += back.speedSum;
            samples += back.samples;
        }

        if (xPoints.length >= minPoints) {
            paths.push({
                x: new Float32Array(xPoints),
                y: new Float32Array(yPoints),
                avgSpeed: samples > 0 ? speedSum / samples : 0
            });
        }
    }
    return paths;
}

export class StreamplotGroup {
    public plots: LinePlot[] = [];
    private colorRange: { vmin: number; vmax: number; colormap: ColormapName | null } | null;

    constructor(plots: LinePlot[], colorRange: { vmin: number; vmax: number; colormap: ColormapName | null } | null = null) {
        this.plots = plots;
        this.colorRange = colorRange;
    }

    dispose() {
        this.plots.forEach(p => p.dispose?.());
        this.plots = [];
    }

    getColorRange() {
        return this.colorRange;
    }
}

function parseStreamColor(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

export function normalizeStreamplotOpts(opts: StreamplotOpts): StreamplotOpts {
    const normalized: StreamplotOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [cmin, cmax] = opts.colorrange;
        if (Number.isFinite(cmin) && Number.isFinite(cmax)) {
            if (opts.vmin === undefined) normalized.vmin = cmin;
            if (opts.vmax === undefined) normalized.vmax = cmax;
        }
    }
    if ((opts.vmin !== undefined || opts.vmax !== undefined) && normalized.colorrange === undefined) {
        normalized.colorrange = [opts.vmin ?? 0, opts.vmax ?? 1];
    }
    return normalized;
}

export function streamplot(axis: Axis, u: Float32Array, v: Float32Array, opts: StreamplotOpts): StreamplotGroup {
    const normalizedOpts = normalizeStreamplotOpts(opts);
    const paths = buildStreamlines(u, v, normalizedOpts);
    const plots: LinePlot[] = [];
    const speeds = paths.map((p) => p.avgSpeed);
    let minSpeed = Infinity;
    let maxSpeed = -Infinity;
    for (const s of speeds) {
        if (!Number.isFinite(s)) continue;
        minSpeed = Math.min(minSpeed, s);
        maxSpeed = Math.max(maxSpeed, s);
    }
    if (!(maxSpeed > minSpeed)) {
        minSpeed = 0;
        maxSpeed = 1;
    }
    const hasExplicitRange = Array.isArray(normalizedOpts.colorrange) && normalizedOpts.colorrange.length >= 2;
    const speedMin = normalizedOpts.vmin ?? (hasExplicitRange ? normalizedOpts.colorrange![0] : minSpeed);
    const speedMax = normalizedOpts.vmax ?? (hasExplicitRange ? normalizedOpts.colorrange![1] : maxSpeed);
    const denom = Math.max(1e-9, speedMax - speedMin);
    const lowColor = parseStreamColor(normalizedOpts.lowColor, [0.3765, 0.6471, 0.9804, 1]);
    const highColor = parseStreamColor(normalizedOpts.highColor, [0.9373, 0.2667, 0.2667, 1]);
    const widthRange = normalizedOpts.widthRange ?? [0.8, 2.8];
    const widthLo = Math.max(0.1, widthRange[0]);
    const widthHi = Math.max(widthLo, widthRange[1]);
    const lut = normalizedOpts.colormap ? buildColormapLut(normalizedOpts.colormap, 256) : null;
    const nanColor = parseStreamColor(normalizedOpts.nan_color, [0, 0, 0, 0]);
    const lowclipColor = parseStreamColor(normalizedOpts.lowclip, [lowColor[0], lowColor[1], lowColor[2], lowColor[3]]);
    const highclipColor = parseStreamColor(normalizedOpts.highclip, [highColor[0], highColor[1], highColor[2], highColor[3]]);
    const sampleColor = (t: number): [number, number, number, number] => {
        if (!lut) return colorLerp(lowColor, highColor, t);
        const idx = Math.max(0, Math.min(255, Math.round(t * 255)));
        const off = idx * 4;
        return [lut[off] / 255, lut[off + 1] / 255, lut[off + 2] / 255, lut[off + 3] / 255];
    };

    for (const path of paths) {
        const raw = (path.avgSpeed - speedMin) / denom;
        let mappedColor: [number, number, number, number];
        if (!Number.isFinite(raw)) mappedColor = nanColor;
        else if (raw < 0) mappedColor = normalizedOpts.lowclip !== undefined ? lowclipColor : sampleColor(0);
        else if (raw > 1) mappedColor = normalizedOpts.highclip !== undefined ? highclipColor : sampleColor(1);
        else mappedColor = sampleColor(raw);
        const perLineColor = normalizedOpts.colorBySpeed ? mappedColor : undefined;
        const perLineWidth = normalizedOpts.widthBySpeed ? lerp(widthLo, widthHi, clamp(raw, 0, 1)) : undefined;
        const lineOpts: LineOpts = {
            ...(normalizedOpts.lineOpts ?? {}),
            color: perLineColor ?? normalizedOpts.lineOpts?.color,
            width: perLineWidth ?? normalizedOpts.lineOpts?.width,
            name: normalizedOpts.name ?? normalizedOpts.lineOpts?.name,
            opacity: normalizedOpts.opacity ?? normalizedOpts.lineOpts?.opacity,
            visible: normalizedOpts.visible ?? normalizedOpts.lineOpts?.visible,
            zOrder: normalizedOpts.zOrder ?? normalizedOpts.lineOpts?.zOrder,
            inspectable: normalizedOpts.inspectable ?? normalizedOpts.lineOpts?.inspectable,
            inspector_label: normalizedOpts.inspector_label ?? normalizedOpts.lineOpts?.inspector_label
        };
        if (path.x.length > 1) {
            plots.push(lines(axis, path.x, path.y, lineOpts));
        }
    }

    return new StreamplotGroup(plots, {
        vmin: speedMin,
        vmax: speedMax,
        colormap: normalizedOpts.colormap ?? null
    });
}
