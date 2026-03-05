import { Axis } from '../scene/axis';
import { band, type BandOpts, type BandPlot } from './band';
import { lines, type LineOpts, type LinePlot } from './lines';
import { Color } from '../core/color';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { normalizeCommonPlotOpts } from './common_opts';

type NumericArray = Float32Array | number[];
type SampleArray = Float32Array | number[];

type ViolinNormalization = 'max' | 'sum' | 'density' | 'none';

function toFloat32(input: NumericArray): Float32Array {
    return input instanceof Float32Array ? input : new Float32Array(input);
}

function toFiniteSorted(values: SampleArray): number[] {
    return Array.from(values)
        .filter((v) => Number.isFinite(v))
        .sort((a, b) => a - b);
}

function percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return NaN;
    if (sorted.length === 1) return sorted[0];
    const idx = (sorted.length - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    const t = idx - lo;
    return sorted[lo] + (sorted[hi] - sorted[lo]) * t;
}

function mean(values: number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function std(values: number[], m: number): number {
    if (values.length < 2) return 0;
    const variance = values.reduce((acc, v) => acc + (v - m) ** 2, 0) / (values.length - 1);
    return Math.sqrt(Math.max(0, variance));
}

function gaussian(u: number): number {
    return Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI);
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

export interface ViolinProfile {
    y: Float32Array;
    density: Float32Array;
    median: number;
    bandwidth: number;
}

export interface ViolinDensityOpts {
    points?: number;
    resolution?: number;
    bandwidth?: number;
    kernel?: 'gaussian';
    trim?: boolean;
    trimQuantile?: number;
    normalization?: ViolinNormalization;
}

export function computeViolinProfile(values: SampleArray, opts: ViolinDensityOpts = {}): ViolinProfile {
    const sorted = toFiniteSorted(values);
    if (sorted.length === 0) {
        return { y: new Float32Array(0), density: new Float32Array(0), median: NaN, bandwidth: opts.bandwidth ?? 1 };
    }

    const data = [...sorted];
    const trim = opts.trim ?? false;
    let extentValues = data;
    if (trim && data.length > 4) {
        const q = clamp(opts.trimQuantile ?? 0.01, 0, 0.2);
        const lo = percentile(data, q);
        const hi = percentile(data, 1 - q);
        if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) {
            extentValues = data.filter((v) => v >= lo && v <= hi);
            if (extentValues.length === 0) extentValues = data;
        }
    }

    let min = extentValues[0];
    let max = extentValues[extentValues.length - 1];
    if (Math.abs(max - min) < 1e-9) {
        min -= 0.5;
        max += 0.5;
    }

    const points = Math.max(24, Math.floor(opts.points ?? opts.resolution ?? 64));
    const y = new Float32Array(points);
    const density = new Float32Array(points);
    const m = mean(data);
    const sigma = std(data, m);
    const n = data.length;
    const bandwidth = Math.max(
        1e-6,
        opts.bandwidth ?? (sigma > 0 ? 1.06 * sigma * Math.pow(n, -0.2) : (max - min) / 20)
    );

    for (let i = 0; i < points; i++) {
        const t = points === 1 ? 0 : i / (points - 1);
        const yi = min + (max - min) * t;
        y[i] = yi;
        let acc = 0;
        for (let j = 0; j < n; j++) {
            acc += gaussian((yi - data[j]) / bandwidth);
        }
        density[i] = acc / (n * bandwidth);
    }

    const mode = opts.normalization ?? 'max';
    if (mode === 'max') {
        let maxDensity = 0;
        for (let i = 0; i < density.length; i++) {
            if (density[i] > maxDensity) maxDensity = density[i];
        }
        if (maxDensity > 0) {
            for (let i = 0; i < density.length; i++) density[i] /= maxDensity;
        }
    } else if (mode === 'sum') {
        const dy = points > 1 ? (max - min) / (points - 1) : 1;
        let total = 0;
        for (let i = 0; i < density.length; i++) total += density[i] * dy;
        if (total > 0) {
            for (let i = 0; i < density.length; i++) density[i] /= total;
        }
    }

    return {
        y,
        density,
        median: percentile(sorted, 0.5),
        bandwidth
    };
}

export interface ViolinOpts extends ViolinDensityOpts {
    name?: string;
    label?: string;
    width?: number;
    orientation?: 'vertical' | 'horizontal';
    side?: 'both' | 'left' | 'right';
    colors?: Array<number[] | string | Color>;
    color?: number[] | string | Color;
    fillColor?: number[] | string | Color;
    opacity?: number;
    alpha?: number;
    fillalpha?: number;
    outlines?: boolean;
    outlineColor?: number[] | string | Color;
    lineWidth?: number;
    linewidth?: number;
    linestyle?: 'solid' | 'dash' | 'dot' | 'dashdot';
    showMedian?: boolean;
    medianColor?: number[] | string | Color;
    medianWidth?: number;
    categories?: string[];
    visible?: boolean;
    zOrder?: number;
    zorder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
}

export function normalizeViolinOpts(opts: ViolinOpts = {}): ViolinOpts {
    const normalized: ViolinOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.linewidth !== undefined && opts.lineWidth === undefined) normalized.lineWidth = opts.linewidth;
    if (opts.fillalpha !== undefined && opts.opacity === undefined && opts.alpha === undefined) normalized.opacity = opts.fillalpha;
    if (opts.color !== undefined && (!opts.colors || opts.colors.length === 0)) normalized.colors = [opts.color];
    if (opts.resolution !== undefined && opts.points === undefined) normalized.points = opts.resolution;
    return normalized;
}

export class ViolinGroup {
    public bands: BandPlot[] = [];
    public outlines: LinePlot[] = [];
    public medians: LinePlot[] = [];

    dispose() {
        this.bands.forEach((b) => b.dispose?.());
        this.outlines.forEach((l) => l.dispose?.());
        this.medians.forEach((l) => l.dispose?.());
        this.bands = [];
        this.outlines = [];
        this.medians = [];
    }
}

export function violin(axis: Axis, x: NumericArray, samples: SampleArray[], opts: ViolinOpts = {}): ViolinGroup {
    const resolved = normalizeViolinOpts(opts);
    const xData = toFloat32(x);
    const len = Math.min(xData.length, samples.length);
    const orientation = resolved.orientation ?? 'vertical';
    const side = resolved.side ?? 'both';
    const width = Math.max(1e-6, resolved.width ?? 0.8);
    const halfWidth = width * 0.5;
    const opacity = resolved.fillalpha ?? resolved.opacity ?? 0.65;

    if (resolved.categories && resolved.categories.length > 0) {
        axis.setCategories(orientation === 'vertical' ? 'x' : 'y', resolved.categories);
    }

    const palette = (resolved.colors && resolved.colors.length > 0)
        ? resolved.colors
        : (resolved.fillColor ? [resolved.fillColor] : ['#60a5fa', '#34d399', '#f59e0b', '#f472b6', '#a78bfa', '#f87171']);

    const group = new ViolinGroup();
    const name = resolved.name ?? 'Violin';

    for (let i = 0; i < len; i++) {
        const profile = computeViolinProfile(samples[i], resolved);
        if (profile.y.length === 0) continue;

        const left = new Float32Array(profile.y.length);
        const right = new Float32Array(profile.y.length);
        for (let j = 0; j < profile.y.length; j++) {
            const spread = profile.density[j] * halfWidth;
            if (side === 'left') {
                left[j] = xData[i] - spread;
                right[j] = xData[i];
            } else if (side === 'right') {
                left[j] = xData[i];
                right[j] = xData[i] + spread;
            } else {
                left[j] = xData[i] - spread;
                right[j] = xData[i] + spread;
            }
        }

        const fillColor = palette[i % palette.length];
        const bandOpts: BandOpts = {
            name: i === 0 ? name : `${name}.${i + 1}`,
            color: fillColor,
            opacity,
            orientation: orientation === 'vertical' ? 'horizontal' : 'vertical',
            visible: resolved.visible,
            zOrder: resolved.zOrder,
            inspectable: resolved.inspectable,
            inspector_label: resolved.inspector_label,
            inspector_hover: resolved.inspector_hover,
            inspector_clear: resolved.inspector_clear,
            xAxis: resolved.xAxis,
            yAxis: resolved.yAxis,
            tooltipTemplate: resolved.tooltipTemplate ?? 'range',
            tooltipTemplateOptions: resolved.tooltipTemplateOptions
        };

        let violinBand: BandPlot;
        if (orientation === 'vertical') {
            violinBand = band(axis, profile.y, left, right, { ...bandOpts, orientation: 'horizontal' });
        } else {
            violinBand = band(axis, profile.y, left, right, { ...bandOpts, orientation: 'vertical' });
        }

        if (i > 0) {
            (violinBand as any).internal = true;
            if (group.bands.length > 0) violinBand.parentId = group.bands[0].id;
        }
        group.bands.push(violinBand);

        if (resolved.outlines ?? true) {
            const outlineColor = resolved.outlineColor ?? fillColor;
            const outlineOpts: LineOpts = {
                color: outlineColor,
                width: resolved.lineWidth ?? 1.3,
                linestyle: resolved.linestyle,
                visible: resolved.visible,
                zOrder: resolved.zOrder,
                inspectable: resolved.inspectable,
                inspector_label: resolved.inspector_label,
                inspector_hover: resolved.inspector_hover,
                inspector_clear: resolved.inspector_clear,
                xAxis: resolved.xAxis,
                yAxis: resolved.yAxis,
                tooltipTemplate: resolved.tooltipTemplate ?? 'xy',
                tooltipTemplateOptions: resolved.tooltipTemplateOptions
            };

            if (orientation === 'vertical') {
                group.outlines.push(lines(axis, left, profile.y, { ...outlineOpts, name: `${name}.OutlineL.${i + 1}` }));
                group.outlines.push(lines(axis, right, profile.y, { ...outlineOpts, name: `${name}.OutlineR.${i + 1}` }));
            } else {
                group.outlines.push(lines(axis, profile.y, left, { ...outlineOpts, name: `${name}.OutlineL.${i + 1}` }));
                group.outlines.push(lines(axis, profile.y, right, { ...outlineOpts, name: `${name}.OutlineR.${i + 1}` }));
            }
        }

        if (resolved.showMedian ?? true) {
            const medianColor = Color.parse(resolved.medianColor ?? '#111827').toArray();
            const medianOpts: LineOpts = {
                color: medianColor,
                width: Math.max(1.5, resolved.medianWidth ?? resolved.lineWidth ?? 2),
                visible: resolved.visible,
                zOrder: resolved.zOrder,
                inspectable: resolved.inspectable,
                inspector_label: resolved.inspector_label,
                inspector_hover: resolved.inspector_hover,
                inspector_clear: resolved.inspector_clear,
                xAxis: resolved.xAxis,
                yAxis: resolved.yAxis,
                tooltipTemplate: resolved.tooltipTemplate ?? 'xy',
                tooltipTemplateOptions: resolved.tooltipTemplateOptions
            };

            if (orientation === 'vertical') {
                group.medians.push(
                    lines(
                        axis,
                        new Float32Array([xData[i] - halfWidth * 0.65, xData[i] + halfWidth * 0.65]),
                        new Float32Array([profile.median, profile.median]),
                        { ...medianOpts, name: `${name}.Median.${i + 1}` }
                    )
                );
            } else {
                group.medians.push(
                    lines(
                        axis,
                        new Float32Array([profile.median, profile.median]),
                        new Float32Array([xData[i] - halfWidth * 0.65, xData[i] + halfWidth * 0.65]),
                        { ...medianOpts, name: `${name}.Median.${i + 1}` }
                    )
                );
            }
        }
    }

    for (const child of [...group.outlines, ...group.medians]) {
        (child as any).internal = true;
        if (group.bands.length > 0) child.parentId = group.bands[0].id;
    }

    return group;
}
