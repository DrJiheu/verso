import { Axis } from '../scene/axis';
import { scatter, type ScatterOpts, type ScatterPlot } from './scatter';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { normalizeCommonPlotOpts } from './common_opts';

type NumericArray = Float32Array | number[];
type SampleArray = Float32Array | number[];

function toNumberArray(input: SampleArray): number[] {
    return Array.from(input);
}

function toFloat32(input: NumericArray): Float32Array {
    return input instanceof Float32Array ? input : new Float32Array(input);
}

function deterministicUnit(seed: number, index: number): number {
    let x = (seed ^ (index * 374761393)) >>> 0;
    x ^= x >>> 13;
    x = Math.imul(x, 1274126177) >>> 0;
    x ^= x >>> 16;
    return x / 0xffffffff;
}

function offsetIndexFromCount(count: number): number {
    if (count <= 0) return 0;
    const ring = Math.floor((count + 1) / 2);
    return count % 2 === 1 ? ring : -ring;
}

export interface StripBuildOptions {
    orientation?: 'vertical' | 'horizontal';
    jitter?: number;
    seed?: number;
    stackStrategy?: 'random' | 'symmetric' | 'none';
}

export interface StripBuildResult {
    x: Float32Array;
    y: Float32Array;
}

export function buildStripPositions(
    centers: NumericArray,
    samples: SampleArray[],
    opts: StripBuildOptions = {}
): StripBuildResult {
    const c = toFloat32(centers);
    const len = Math.min(c.length, samples.length);
    const orientation = opts.orientation ?? 'vertical';
    const jitter = Math.max(0, opts.jitter ?? 0.22);
    const seed = Math.floor(opts.seed ?? 1337);
    const stackStrategy = opts.stackStrategy ?? 'random';

    let total = 0;
    for (let i = 0; i < len; i++) {
        const values = toNumberArray(samples[i]);
        for (let j = 0; j < values.length; j++) {
            if (Number.isFinite(values[j])) total++;
        }
    }

    const x = new Float32Array(total);
    const y = new Float32Array(total);
    let k = 0;
    let seq = 0;

    for (let i = 0; i < len; i++) {
        const center = c[i];
        const values = toNumberArray(samples[i]);
        let localCount = 0;
        for (let j = 0; j < values.length; j++) {
            const value = values[j];
            if (!Number.isFinite(value)) continue;

            let offset = 0;
            if (stackStrategy === 'random') {
                const r = deterministicUnit(seed, seq++);
                offset = (r * 2 - 1) * jitter;
            } else if (stackStrategy === 'symmetric') {
                const step = Math.max(1e-5, jitter / 4);
                offset = Math.max(-jitter, Math.min(jitter, offsetIndexFromCount(localCount) * step));
            }

            if (orientation === 'vertical') {
                x[k] = center + offset;
                y[k] = value;
            } else {
                x[k] = value;
                y[k] = center + offset;
            }
            localCount++;
            k++;
        }
    }

    return { x, y };
}

export interface BeeswarmLiteBuildOptions {
    orientation?: 'vertical' | 'horizontal';
    spread?: number;
    binSize?: number;
    pointRadius?: number;
    collisionSpacing?: number;
}

export function buildBeeswarmLitePositions(
    centers: NumericArray,
    samples: SampleArray[],
    opts: BeeswarmLiteBuildOptions = {}
): StripBuildResult {
    const c = toFloat32(centers);
    const len = Math.min(c.length, samples.length);
    const orientation = opts.orientation ?? 'vertical';
    const spread = Math.max(0, opts.spread ?? 0.36);

    const xs: number[] = [];
    const ys: number[] = [];

    for (let i = 0; i < len; i++) {
        const center = c[i];
        const finiteValues = toNumberArray(samples[i]).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
        if (finiteValues.length === 0) continue;

        const min = finiteValues[0];
        const max = finiteValues[finiteValues.length - 1];
        const range = Math.max(1e-12, max - min);
        const defaultBin = range / Math.max(24, Math.floor(Math.sqrt(finiteValues.length) * 8));
        const binSize = Math.max(1e-9, opts.binSize ?? defaultBin);

        const step = Math.max(1e-5, opts.collisionSpacing ?? opts.pointRadius ?? (spread / 6));
        const binCounts = new Map<number, number>();

        for (let j = 0; j < finiteValues.length; j++) {
            const value = finiteValues[j];
            const key = Math.round(value / binSize);
            const used = binCounts.get(key) ?? 0;
            binCounts.set(key, used + 1);

            const offsetIndex = offsetIndexFromCount(used);
            const offset = Math.max(-spread, Math.min(spread, offsetIndex * step));

            if (orientation === 'vertical') {
                xs.push(center + offset);
                ys.push(value);
            } else {
                xs.push(value);
                ys.push(center + offset);
            }
        }
    }

    return {
        x: new Float32Array(xs),
        y: new Float32Array(ys)
    };
}

export interface StripOpts {
    name?: string;
    label?: string;
    orientation?: 'vertical' | 'horizontal';
    jitter?: number;
    seed?: number;
    stackStrategy?: 'random' | 'symmetric' | 'none';
    color?: ScatterOpts['color'];
    size?: ScatterOpts['size'];
    markersize?: ScatterOpts['size'];
    shape?: ScatterOpts['shape'];
    marker?: ScatterOpts['shape'];
    strokeColor?: ScatterOpts['strokeColor'];
    markerstrokecolor?: ScatterOpts['strokeColor'];
    strokeWidth?: ScatterOpts['strokeWidth'];
    markerstrokewidth?: ScatterOpts['strokeWidth'];
    opacity?: number;
    alpha?: number;
    visible?: boolean;
    zOrder?: number;
    zorder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    categories?: string[];
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    tooltipFormatter?: ScatterOpts['tooltipFormatter'];
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export interface BeeswarmLiteOpts {
    name?: string;
    label?: string;
    orientation?: 'vertical' | 'horizontal';
    spread?: number;
    binSize?: number;
    pointRadius?: number;
    collisionSpacing?: number;
    color?: ScatterOpts['color'];
    size?: ScatterOpts['size'];
    markersize?: ScatterOpts['size'];
    shape?: ScatterOpts['shape'];
    marker?: ScatterOpts['shape'];
    strokeColor?: ScatterOpts['strokeColor'];
    markerstrokecolor?: ScatterOpts['strokeColor'];
    strokeWidth?: ScatterOpts['strokeWidth'];
    markerstrokewidth?: ScatterOpts['strokeWidth'];
    opacity?: number;
    alpha?: number;
    visible?: boolean;
    zOrder?: number;
    zorder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    categories?: string[];
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    tooltipFormatter?: ScatterOpts['tooltipFormatter'];
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeStripOpts(opts: StripOpts = {}): StripOpts {
    const normalized: StripOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.markersize !== undefined && opts.size === undefined) normalized.size = opts.markersize;
    if (opts.marker !== undefined && opts.shape === undefined) normalized.shape = opts.marker;
    if (opts.markerstrokecolor !== undefined && opts.strokeColor === undefined) normalized.strokeColor = opts.markerstrokecolor;
    if (opts.markerstrokewidth !== undefined && opts.strokeWidth === undefined) normalized.strokeWidth = opts.markerstrokewidth;
    return normalized;
}

export function normalizeBeeswarmLiteOpts(opts: BeeswarmLiteOpts = {}): BeeswarmLiteOpts {
    const normalized: BeeswarmLiteOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.markersize !== undefined && opts.size === undefined) normalized.size = opts.markersize;
    if (opts.marker !== undefined && opts.shape === undefined) normalized.shape = opts.marker;
    if (opts.markerstrokecolor !== undefined && opts.strokeColor === undefined) normalized.strokeColor = opts.markerstrokecolor;
    if (opts.markerstrokewidth !== undefined && opts.strokeWidth === undefined) normalized.strokeWidth = opts.markerstrokewidth;
    if (opts.collisionSpacing !== undefined && opts.pointRadius === undefined) normalized.pointRadius = opts.collisionSpacing;
    return normalized;
}

function buildScatterOptions(
    opts: StripOpts | BeeswarmLiteOpts | undefined,
    fallbackName: string,
    fallbackSize: number
): ScatterOpts {
    return {
        name: opts?.name ?? fallbackName,
        color: opts?.color ?? '#1f77b4',
        size: opts?.size ?? fallbackSize,
        shape: opts?.shape ?? 'circle',
        strokeColor: opts?.strokeColor,
        strokeWidth: opts?.strokeWidth,
        opacity: opts?.opacity ?? 0.9,
        visible: opts?.visible,
        zOrder: opts?.zOrder,
        inspectable: opts?.inspectable,
        inspector_label: opts?.inspector_label,
        inspector_hover: opts?.inspector_hover,
        inspector_clear: opts?.inspector_clear,
        tooltipTemplate: opts?.tooltipTemplate ?? 'xy',
        tooltipTemplateOptions: opts?.tooltipTemplateOptions,
        tooltipFormatter: opts?.tooltipFormatter,
        xAxis: opts?.xAxis,
        yAxis: opts?.yAxis
    };
}

export function strip(axis: Axis, centers: NumericArray, samples: SampleArray[], opts: StripOpts = {}): ScatterPlot {
    const resolved = normalizeStripOpts(opts);
    const geometry = buildStripPositions(centers, samples, resolved);
    if (resolved.categories && resolved.categories.length > 0) {
        axis.setCategories((resolved.orientation ?? 'vertical') === 'vertical' ? 'x' : 'y', resolved.categories);
    }
    return scatter(axis, geometry.x, geometry.y, buildScatterOptions(resolved, resolved.name ?? 'Strip', 4));
}

export function beeswarmLite(axis: Axis, centers: NumericArray, samples: SampleArray[], opts: BeeswarmLiteOpts = {}): ScatterPlot {
    const resolved = normalizeBeeswarmLiteOpts(opts);
    const geometry = buildBeeswarmLitePositions(centers, samples, resolved);
    if (resolved.categories && resolved.categories.length > 0) {
        axis.setCategories((resolved.orientation ?? 'vertical') === 'vertical' ? 'x' : 'y', resolved.categories);
    }
    return scatter(axis, geometry.x, geometry.y, buildScatterOptions(resolved, resolved.name ?? 'Beeswarm', 4.5));
}
