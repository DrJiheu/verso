import { Axis } from '../scene/axis';
import { band, type BandOpts, type BandPlot } from './band';
import { lines, type LineOpts, type LinePlot } from './lines';
import { scatter, type ScatterOpts, type ScatterPlot } from './scatter';
import { Color } from '../core/color';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { normalizeCommonPlotOpts } from './common_opts';

type NumericArray = Float32Array | number[];
type SampleArray = Float32Array | number[];

function toFloat32(input: NumericArray): Float32Array {
    return input instanceof Float32Array ? input : new Float32Array(input);
}

function toNumberArray(input: SampleArray): number[] {
    return Array.from(input);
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

export interface BoxSummary {
    q1: number;
    median: number;
    q3: number;
    whiskerLow: number;
    whiskerHigh: number;
    outliers: Float32Array;
}

export function summarizeBoxSamples(values: SampleArray, whiskerK = 1.5): BoxSummary {
    const sorted = toNumberArray(values)
        .filter((v) => Number.isFinite(v))
        .sort((a, b) => a - b);

    if (sorted.length === 0) {
        return {
            q1: NaN,
            median: NaN,
            q3: NaN,
            whiskerLow: NaN,
            whiskerHigh: NaN,
            outliers: new Float32Array(0)
        };
    }

    const q1 = percentile(sorted, 0.25);
    const median = percentile(sorted, 0.5);
    const q3 = percentile(sorted, 0.75);
    const iqr = q3 - q1;
    const lowFence = q1 - whiskerK * iqr;
    const highFence = q3 + whiskerK * iqr;

    let whiskerLow = sorted[0];
    let whiskerHigh = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length; i++) {
        if (sorted[i] >= lowFence) {
            whiskerLow = sorted[i];
            break;
        }
    }
    for (let i = sorted.length - 1; i >= 0; i--) {
        if (sorted[i] <= highFence) {
            whiskerHigh = sorted[i];
            break;
        }
    }

    const outliers = sorted.filter((v) => v < whiskerLow || v > whiskerHigh);

    return {
        q1,
        median,
        q3,
        whiskerLow,
        whiskerHigh,
        outliers: new Float32Array(outliers)
    };
}

export function summarizeBoxSeries(samples: SampleArray[], whiskerK = 1.5): BoxSummary[] {
    return samples.map((s) => summarizeBoxSamples(s, whiskerK));
}

export interface BoxPlotOpts {
    name?: string;
    label?: string;
    width?: number;
    orientation?: 'vertical' | 'horizontal';
    whiskerK?: number;
    capWidth?: number;
    boxColor?: number[] | string | Color;
    boxcolor?: number[] | string | Color;
    color?: number[] | string | Color;
    boxOpacity?: number;
    fillalpha?: number;
    boxLineColor?: number[] | string | Color;
    edgecolor?: number[] | string | Color;
    boxLineWidth?: number;
    edgewidth?: number;
    whiskerColor?: number[] | string | Color;
    whiskerWidth?: number;
    capColor?: number[] | string | Color;
    capLineWidth?: number;
    medianColor?: number[] | string | Color;
    medianWidth?: number;
    outlierColor?: number[] | string | Color;
    outlierSize?: number;
    outlierShape?: ScatterOpts['shape'];
    linewidth?: number;
    alpha?: number;
    opacity?: number;
    visible?: boolean;
    zOrder?: number;
    zorder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    showOutliers?: boolean;
    categories?: string[];
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
}

export function normalizeBoxPlotOpts(opts: BoxPlotOpts = {}): BoxPlotOpts {
    const normalized: BoxPlotOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.boxcolor !== undefined && opts.boxColor === undefined) normalized.boxColor = opts.boxcolor;
    if (opts.color !== undefined && opts.boxColor === undefined) normalized.boxColor = opts.color;
    if (opts.edgecolor !== undefined && opts.boxLineColor === undefined) normalized.boxLineColor = opts.edgecolor;
    if (opts.edgewidth !== undefined && opts.boxLineWidth === undefined) normalized.boxLineWidth = opts.edgewidth;
    if (opts.linewidth !== undefined) {
        if (normalized.boxLineWidth === undefined) normalized.boxLineWidth = opts.linewidth;
        if (opts.whiskerWidth === undefined) normalized.whiskerWidth = opts.linewidth;
        if (opts.capLineWidth === undefined) normalized.capLineWidth = opts.linewidth;
        if (opts.medianWidth === undefined) normalized.medianWidth = opts.linewidth;
    }
    if (opts.fillalpha !== undefined && opts.boxOpacity === undefined) normalized.boxOpacity = opts.fillalpha;
    return normalized;
}

function lineStyleFromBox(
    opts: BoxPlotOpts,
    color: number[] | string | Color,
    width: number,
    name: string
): LineOpts {
    return {
        name,
        color,
        width,
        opacity: opts.opacity ?? 1,
        visible: opts.visible,
        zOrder: opts.zOrder,
        inspectable: opts.inspectable,
        inspector_label: opts.inspector_label,
        inspector_hover: opts.inspector_hover,
        inspector_clear: opts.inspector_clear,
        xAxis: opts.xAxis,
        yAxis: opts.yAxis,
        tooltipTemplate: opts.tooltipTemplate ?? 'xy',
        tooltipTemplateOptions: opts.tooltipTemplateOptions
    };
}

export class BoxPlotGroup {
    public body: BandPlot | null = null;
    public boxes: BandPlot[] = [];
    public whiskers: LinePlot[] = [];
    public medianLines: LinePlot[] = [];
    public capLines: LinePlot[] = [];
    public outliers?: ScatterPlot;

    dispose() {
        this.boxes.forEach((b) => b.dispose?.());
        this.whiskers.forEach((l) => l.dispose?.());
        this.medianLines.forEach((l) => l.dispose?.());
        this.capLines.forEach((l) => l.dispose?.());
        this.outliers?.dispose?.();
        this.body = null;
        this.boxes = [];
        this.whiskers = [];
        this.medianLines = [];
        this.capLines = [];
        this.outliers = undefined;
    }
}

export function boxplot(axis: Axis, x: NumericArray, samples: SampleArray[], opts: BoxPlotOpts = {}): BoxPlotGroup {
    const resolved = normalizeBoxPlotOpts(opts);
    const xData = toFloat32(x);
    const orientation = resolved.orientation ?? 'vertical';
    const width = Math.max(1e-6, resolved.width ?? 0.7);
    const halfWidth = width * 0.5;
    const capWidth = Math.max(1e-6, resolved.capWidth ?? width * 0.55);
    const summaries = summarizeBoxSeries(samples, resolved.whiskerK ?? 1.5);
    const len = Math.min(xData.length, summaries.length);

    if (resolved.categories && resolved.categories.length > 0) {
        axis.setCategories(orientation === 'vertical' ? 'x' : 'y', resolved.categories);
    }

    const group = new BoxPlotGroup();
    const name = resolved.name ?? 'Box Plot';

    const boxColor = Color.parse(resolved.boxColor ?? '#60a5fa').toArray();
    const boxLineColor = Color.parse(resolved.boxLineColor ?? '#1f2937').toArray();
    const whiskerColor = Color.parse(resolved.whiskerColor ?? '#1f2937').toArray();
    const capColor = Color.parse(resolved.capColor ?? whiskerColor).toArray();
    const medianColor = Color.parse(resolved.medianColor ?? '#ef4444').toArray();

    const boxOpacity = resolved.boxOpacity ?? Math.min(1, resolved.opacity ?? 0.75);
    const boxLineWidth = Math.max(0.5, resolved.boxLineWidth ?? 1.1);
    const whiskerWidth = Math.max(0.5, resolved.whiskerWidth ?? 1.5);
    const capLineWidth = Math.max(0.5, resolved.capLineWidth ?? whiskerWidth);
    const medianWidth = Math.max(0.5, resolved.medianWidth ?? 2);

    const outlierX: number[] = [];
    const outlierY: number[] = [];

    for (let i = 0; i < len; i++) {
        const s = summaries[i];
        const center = xData[i];
        if (![s.q1, s.q3, s.median, s.whiskerLow, s.whiskerHigh, center].every(Number.isFinite)) continue;

        const bandOpts: BandOpts = {
            name: i === 0 ? name : `${name}.${i + 1}`,
            color: boxColor,
            opacity: boxOpacity,
            outlines: true,
            linecolor: boxLineColor,
            linewidth: boxLineWidth,
            orientation,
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

        const lowWhisker = lineStyleFromBox(resolved, whiskerColor, whiskerWidth, `${name}.WhiskerLow.${i + 1}`);
        const highWhisker = lineStyleFromBox(resolved, whiskerColor, whiskerWidth, `${name}.WhiskerHigh.${i + 1}`);
        const lowCapStyle = lineStyleFromBox(resolved, capColor, capLineWidth, `${name}.CapLow.${i + 1}`);
        const highCapStyle = lineStyleFromBox(resolved, capColor, capLineWidth, `${name}.CapHigh.${i + 1}`);
        const medianStyle = lineStyleFromBox(resolved, medianColor, medianWidth, `${name}.Median.${i + 1}`);

        let boxBand: BandPlot;
        if (orientation === 'horizontal') {
            boxBand = band(
                axis,
                new Float32Array([center - halfWidth, center + halfWidth]),
                new Float32Array([s.q1, s.q1]),
                new Float32Array([s.q3, s.q3]),
                { ...bandOpts, orientation: 'horizontal' }
            );

            group.whiskers.push(lines(axis, new Float32Array([s.q3, s.whiskerHigh]), new Float32Array([center, center]), highWhisker));
            group.whiskers.push(lines(axis, new Float32Array([s.whiskerLow, s.q1]), new Float32Array([center, center]), lowWhisker));

            group.capLines.push(lines(axis,
                new Float32Array([s.whiskerLow, s.whiskerLow]),
                new Float32Array([center - capWidth * 0.5, center + capWidth * 0.5]),
                lowCapStyle
            ));
            group.capLines.push(lines(axis,
                new Float32Array([s.whiskerHigh, s.whiskerHigh]),
                new Float32Array([center - capWidth * 0.5, center + capWidth * 0.5]),
                highCapStyle
            ));

            group.medianLines.push(lines(axis,
                new Float32Array([s.median, s.median]),
                new Float32Array([center - halfWidth * 0.9, center + halfWidth * 0.9]),
                medianStyle
            ));

            if (resolved.showOutliers ?? true) {
                for (let j = 0; j < s.outliers.length; j++) {
                    outlierX.push(s.outliers[j]);
                    outlierY.push(center);
                }
            }
        } else {
            boxBand = band(
                axis,
                new Float32Array([center - halfWidth, center + halfWidth]),
                new Float32Array([s.q1, s.q1]),
                new Float32Array([s.q3, s.q3]),
                bandOpts
            );

            group.whiskers.push(lines(axis, new Float32Array([center, center]), new Float32Array([s.q3, s.whiskerHigh]), highWhisker));
            group.whiskers.push(lines(axis, new Float32Array([center, center]), new Float32Array([s.whiskerLow, s.q1]), lowWhisker));

            group.capLines.push(lines(axis,
                new Float32Array([center - capWidth * 0.5, center + capWidth * 0.5]),
                new Float32Array([s.whiskerLow, s.whiskerLow]),
                lowCapStyle
            ));
            group.capLines.push(lines(axis,
                new Float32Array([center - capWidth * 0.5, center + capWidth * 0.5]),
                new Float32Array([s.whiskerHigh, s.whiskerHigh]),
                highCapStyle
            ));

            group.medianLines.push(lines(axis,
                new Float32Array([center - halfWidth * 0.9, center + halfWidth * 0.9]),
                new Float32Array([s.median, s.median]),
                medianStyle
            ));

            if (resolved.showOutliers ?? true) {
                for (let j = 0; j < s.outliers.length; j++) {
                    outlierX.push(center);
                    outlierY.push(s.outliers[j]);
                }
            }
        }

        if (i > 0) {
            (boxBand as any).internal = true;
            if (group.body) boxBand.parentId = group.body.id;
        } else {
            group.body = boxBand;
        }

        group.boxes.push(boxBand);
    }

    for (const plot of [...group.whiskers, ...group.capLines, ...group.medianLines]) {
        (plot as any).internal = true;
        if (group.body) plot.parentId = group.body.id;
    }

    if (outlierX.length > 0) {
        const outlierOpts: ScatterOpts = {
            name: `${name}.Outliers`,
            color: resolved.outlierColor ?? '#6b7280',
            size: resolved.outlierSize ?? 4,
            shape: resolved.outlierShape ?? 'circle',
            opacity: resolved.opacity ?? 0.9,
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
        group.outliers = scatter(axis, new Float32Array(outlierX), new Float32Array(outlierY), outlierOpts);
        (group.outliers as any).internal = true;
        if (group.body) group.outliers.parentId = group.body.id;
    }

    return group;
}
