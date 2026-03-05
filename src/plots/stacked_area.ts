import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import { band, type BandOpts, type BandPlot } from './band';
import { lines, type LineOpts, type LinePlot } from './lines';
import { Color } from '../core/color';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { buildColormapLut, type ColormapName } from './colormap';
import { normalizeCommonPlotOpts } from './common_opts';

type NumericArray = Float32Array | number[];
type NumericInput = NumericArray | Observable<NumericArray>;

function toF32(value: NumericArray): Float32Array {
    return value instanceof Float32Array ? value : new Float32Array(value);
}

function toObservable(input: NumericInput): { obs: Observable<Float32Array>; dispose?: () => void } {
    if (isObservable(input)) {
        const source = input as Observable<NumericArray>;
        const out = new Observable<Float32Array>(toF32(source.get()));
        const unsub = source.subscribe((next) => out.set(toF32(next)));
        return {
            obs: out,
            dispose: () => {
                unsub();
                out.dispose();
            }
        };
    }
    return { obs: new Observable<Float32Array>(toF32(input as NumericArray)) };
}

export interface StackedAreaSeries {
    lower: Float32Array;
    upper: Float32Array;
}

export interface ComputeStackedSeriesOpts {
    stackOffset?: 'zero' | 'expand' | 'center';
    stackOrder?: 'none' | 'reverse';
}

export function computeStackedSeries(series: readonly Float32Array[], opts: ComputeStackedSeriesOpts = {}): StackedAreaSeries[] {
    if (series.length === 0) return [];
    const len = series.reduce((m, s) => Math.min(m, s.length), Number.POSITIVE_INFINITY);
    if (!Number.isFinite(len) || len <= 0) return [];

    const out: StackedAreaSeries[] = Array.from({ length: series.length }, () => ({
        lower: new Float32Array(len),
        upper: new Float32Array(len)
    }));
    const cumulative = new Float32Array(len);
    const totals = new Float32Array(len);
    const stackOffset = opts.stackOffset ?? 'zero';
    const stackOrder = opts.stackOrder ?? 'none';
    const order = [...Array(series.length).keys()];
    if (stackOrder === 'reverse') order.reverse();

    for (let i = 0; i < series.length; i++) {
        const src = series[i];
        for (let j = 0; j < len; j++) {
            const value = Number.isFinite(src[j]) ? src[j] : 0;
            totals[j] += value;
        }
    }

    for (const srcIndex of order) {
        const src = series[srcIndex];
        const lower = new Float32Array(len);
        const upper = new Float32Array(len);
        for (let j = 0; j < len; j++) {
            const base = cumulative[j];
            const rawValue = Number.isFinite(src[j]) ? src[j] : 0;
            const value = stackOffset === 'expand'
                ? (totals[j] !== 0 ? rawValue / totals[j] : 0)
                : rawValue;
            lower[j] = base;
            const next = base + value;
            upper[j] = next;
            cumulative[j] = next;
        }
        out[srcIndex] = { lower, upper };
    }

    if (stackOffset === 'center') {
        for (let i = 0; i < out.length; i++) {
            for (let j = 0; j < len; j++) {
                const shift = totals[j] * 0.5;
                out[i].lower[j] -= shift;
                out[i].upper[j] -= shift;
            }
        }
    }
    return out;
}

export interface StackedAreaOpts {
    name?: string;
    label?: string;
    colors?: Array<number[] | string | Color>;
    colormap?: ColormapName;
    stackOffset?: 'zero' | 'expand' | 'center';
    stackOrder?: 'none' | 'reverse';
    seriesStyles?: Array<{
        color?: number[] | string | Color;
        opacity?: number;
        lineWidth?: number;
    }>;
    opacity?: number;
    alpha?: number;
    outlines?: boolean;
    lineWidth?: number;
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeStackedAreaOpts(opts: StackedAreaOpts = {}): StackedAreaOpts {
    const normalized: StackedAreaOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    return normalized;
}

export class StackedAreaGroup {
    public bands: BandPlot[] = [];
    public outlines: LinePlot[] = [];
    private unsubs: Array<() => void> = [];

    constructor(bands: BandPlot[], outlines: LinePlot[], unsubs: Array<() => void>) {
        this.bands = bands;
        this.outlines = outlines;
        this.unsubs = unsubs;
    }

    dispose() {
        this.unsubs.forEach((u) => u());
        this.unsubs = [];
        this.bands.forEach((b) => b.dispose?.());
        this.outlines.forEach((l) => l.dispose?.());
        this.bands = [];
        this.outlines = [];
    }
}

export function stackedArea(axis: Axis, x: NumericInput, ys: NumericInput[], opts: StackedAreaOpts = {}): StackedAreaGroup {
    const normalizedOpts = normalizeStackedAreaOpts(opts);
    const xSrc = toObservable(x);
    const ySrc = ys.map((s) => toObservable(s));
    const xObs = xSrc.obs;
    const yObs = ySrc.map((s) => s.obs);
    const lowerObs = yObs.map(() => new Observable<Float32Array>(new Float32Array(0)));
    const upperObs = yObs.map(() => new Observable<Float32Array>(new Float32Array(0)));
    const unsubs: Array<() => void> = [];

    const rebuild = () => {
        const xData = xObs.get();
        const seriesData = yObs.map((s) => s.get());
        const stacks = computeStackedSeries(seriesData, {
            stackOffset: normalizedOpts.stackOffset,
            stackOrder: normalizedOpts.stackOrder
        });
        for (let i = 0; i < stacks.length; i++) {
            const len = Math.min(xData.length, stacks[i].lower.length, stacks[i].upper.length);
            lowerObs[i].set(stacks[i].lower.subarray(0, len));
            upperObs[i].set(stacks[i].upper.subarray(0, len));
        }
    };

    unsubs.push(xObs.subscribe(rebuild));
    for (const s of yObs) {
        unsubs.push(s.subscribe(rebuild));
    }
    if (xSrc.dispose) unsubs.push(xSrc.dispose);
    for (const src of ySrc) {
        if (src.dispose) unsubs.push(src.dispose);
    }
    unsubs.push(() => {
        xObs.dispose();
        yObs.forEach((s) => s.dispose());
        lowerObs.forEach((s) => s.dispose());
        upperObs.forEach((s) => s.dispose());
    });
    rebuild();

    const palette = (normalizedOpts.colors && normalizedOpts.colors.length > 0)
        ? normalizedOpts.colors
        : (normalizedOpts.colormap ? (() => {
            const lut = buildColormapLut(normalizedOpts.colormap, Math.max(2, yObs.length));
            const colors: Array<number[] | string | Color> = [];
            for (let i = 0; i < yObs.length; i++) {
                const idx = i * 4;
                colors.push([lut[idx] / 255, lut[idx + 1] / 255, lut[idx + 2] / 255, lut[idx + 3] / 255]);
            }
            return colors;
        })() : ['#4e79a7', '#f28e2c', '#59a14f', '#e15759', '#76b7b2', '#edc949']);

    const bands: BandPlot[] = [];
    const outlines: LinePlot[] = [];
    for (let i = 0; i < yObs.length; i++) {
        const seriesStyle = normalizedOpts.seriesStyles?.[i];
        const color = seriesStyle?.color ?? palette[i % palette.length];
        const bandOpts: BandOpts = {
            name: normalizedOpts.name ? `${normalizedOpts.name} ${i + 1}` : `Stacked Area ${i + 1}`,
            color,
            opacity: seriesStyle?.opacity ?? (normalizedOpts.opacity ?? 0.65),
            xAxis: normalizedOpts.xAxis,
            yAxis: normalizedOpts.yAxis,
            visible: normalizedOpts.visible,
            zOrder: normalizedOpts.zOrder,
            tooltipTemplate: normalizedOpts.tooltipTemplate ?? 'range',
            tooltipTemplateOptions: normalizedOpts.tooltipTemplateOptions
        };
        bands.push(band(axis, xObs, lowerObs[i], upperObs[i], bandOpts));
        if (normalizedOpts.outlines) {
            const lineOpts: LineOpts = {
                color,
                width: seriesStyle?.lineWidth ?? (normalizedOpts.lineWidth ?? 1.5),
                xAxis: normalizedOpts.xAxis,
                yAxis: normalizedOpts.yAxis,
                visible: normalizedOpts.visible,
                zOrder: normalizedOpts.zOrder,
                tooltipTemplate: normalizedOpts.tooltipTemplate ?? 'xy',
                tooltipTemplateOptions: normalizedOpts.tooltipTemplateOptions
            };
            outlines.push(lines(axis, xObs, upperObs[i], lineOpts));
        }
    }

    return new StackedAreaGroup(bands, outlines, unsubs);
}
