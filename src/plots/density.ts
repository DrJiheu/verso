import { Axis } from '../scene/axis';
import { Color } from '../core/color';
import { band, type BandPlot } from './band';
import { lines, type LinePlot } from './lines';
import { contour, type ContourOpts, type ContourPlot } from './contour';
import { heatmap, type HeatmapOpts, type HeatmapPlot } from './heatmap';
import type { ColormapName } from './colormap';
import { normalizeCommonPlotOpts } from './common_opts';

type NumericArray = Float32Array | number[];

type Density1DNormalization = 'density' | 'max' | 'sum' | 'probability' | 'none';
type Density2DNormalization = 'max' | 'sum' | 'none';

function toFinite(values: NumericArray): number[] {
    return Array.from(values).filter((v) => Number.isFinite(v));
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

function inferExtent(values: number[]): { min: number; max: number } {
    if (values.length === 0) return { min: -1, max: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const v of values) {
        if (v < min) min = v;
        if (v > max) max = v;
    }
    if (!(max > min)) {
        min -= 0.5;
        max += 0.5;
    } else {
        const pad = (max - min) * 0.05;
        min -= pad;
        max += pad;
    }
    return { min, max };
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return NaN;
    if (sorted.length === 1) return sorted[0];
    const q = clamp(p, 0, 1);
    const idx = (sorted.length - 1) * q;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    const t = idx - lo;
    return sorted[lo] + (sorted[hi] - sorted[lo]) * t;
}

function buildGaussianKernel1D(sigma: number): Float32Array {
    const s = Math.max(0, sigma);
    if (s <= 1e-9) return new Float32Array([1]);
    const radius = Math.max(1, Math.ceil(s * 3));
    const k = new Float32Array(radius * 2 + 1);
    let sum = 0;
    for (let i = -radius; i <= radius; i++) {
        const w = Math.exp(-0.5 * (i / s) ** 2);
        k[i + radius] = w;
        sum += w;
    }
    if (sum > 0) {
        for (let i = 0; i < k.length; i++) k[i] /= sum;
    }
    return k;
}

function blurHorizontal(src: Float32Array, width: number, height: number, kernel: Float32Array): Float32Array {
    if (kernel.length <= 1) return new Float32Array(src);
    const radius = (kernel.length - 1) >> 1;
    const out = new Float32Array(src.length);
    for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
            let acc = 0;
            for (let k = -radius; k <= radius; k++) {
                const xx = clamp(x + k, 0, width - 1);
                acc += src[row + xx] * kernel[k + radius];
            }
            out[row + x] = acc;
        }
    }
    return out;
}

function blurVertical(src: Float32Array, width: number, height: number, kernel: Float32Array): Float32Array {
    if (kernel.length <= 1) return new Float32Array(src);
    const radius = (kernel.length - 1) >> 1;
    const out = new Float32Array(src.length);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let acc = 0;
            for (let k = -radius; k <= radius; k++) {
                const yy = clamp(y + k, 0, height - 1);
                acc += src[yy * width + x] * kernel[k + radius];
            }
            out[y * width + x] = acc;
        }
    }
    return out;
}

function normalizeDensity1DMode(mode: Density1DComputeOpts['normalization']): Density1DNormalization {
    const normalized = mode ?? 'density';
    if (normalized === 'count') return 'sum';
    return normalized;
}

function normalizeDensity2DMode(mode: Density2DGridOpts['normalize'] | Density2DGridOpts['normalization']): Density2DNormalization {
    const normalized = mode ?? 'max';
    if (normalized === 'density' || normalized === 'probability') return 'sum';
    if (normalized === 'none' || normalized === 'max' || normalized === 'sum') return normalized;
    return 'max';
}

function resolveDensity2DResolution(opts: Density2DGridOpts): { width: number; height: number } {
    if (typeof opts.resolution === 'number' && Number.isFinite(opts.resolution)) {
        const r = Math.max(4, Math.floor(opts.resolution));
        return { width: r, height: r };
    }
    if (opts.resolution && typeof opts.resolution === 'object') {
        const w = Number.isFinite(opts.resolution.width) ? Math.max(4, Math.floor(opts.resolution.width!)) : undefined;
        const h = Number.isFinite(opts.resolution.height) ? Math.max(4, Math.floor(opts.resolution.height!)) : undefined;
        return {
            width: w ?? Math.max(4, Math.floor(opts.width ?? 128)),
            height: h ?? Math.max(4, Math.floor(opts.height ?? 128))
        };
    }
    return {
        width: Math.max(4, Math.floor(opts.width ?? 128)),
        height: Math.max(4, Math.floor(opts.height ?? 128))
    };
}

export interface Density1DProfile {
    x: Float32Array;
    y: Float32Array;
    bandwidth: number;
    extent: { xmin: number; xmax: number };
}

export interface Density1DComputeOpts {
    points?: number;
    resolution?: number;
    bandwidth?: number;
    kernel?: 'gaussian';
    extent?: { xmin: number; xmax: number };
    normalization?: Density1DNormalization | 'count';
    trim?: boolean;
    trimQuantile?: number;
}

export function computeDensity1DProfile(valuesInput: NumericArray, opts: Density1DComputeOpts = {}): Density1DProfile {
    const values = toFinite(valuesInput);
    const points = Math.max(32, Math.floor(opts.points ?? opts.resolution ?? 256));
    const mode = normalizeDensity1DMode(opts.normalization);

    let extentValues = values;
    if ((opts.trim ?? false) && values.length > 4) {
        const sorted = [...values].sort((a, b) => a - b);
        const q = clamp(opts.trimQuantile ?? 0.01, 0, 0.2);
        const lo = percentile(sorted, q);
        const hi = percentile(sorted, 1 - q);
        if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) {
            extentValues = values.filter((v) => v >= lo && v <= hi);
            if (extentValues.length === 0) extentValues = values;
        }
    }

    const extent = opts.extent
        ? { min: opts.extent.xmin, max: opts.extent.xmax }
        : inferExtent(extentValues);
    const n = values.length;

    const xs = new Float32Array(points);
    const ys = new Float32Array(points);
    if (n === 0) {
        return {
            x: xs,
            y: ys,
            bandwidth: opts.bandwidth ?? 1,
            extent: { xmin: extent.min, xmax: extent.max }
        };
    }

    const m = mean(values);
    const sigma = std(values, m);
    const bw = Math.max(
        1e-6,
        opts.bandwidth ?? (sigma > 0 ? 1.06 * sigma * Math.pow(n, -0.2) : (extent.max - extent.min) / 40)
    );

    for (let i = 0; i < points; i++) {
        const t = points <= 1 ? 0 : i / (points - 1);
        const x = lerp(extent.min, extent.max, t);
        xs[i] = x;
        let acc = 0;
        for (let j = 0; j < n; j++) {
            acc += gaussian((x - values[j]) / bw);
        }
        ys[i] = acc / (n * bw);
    }

    if (mode === 'max') {
        let maxY = 0;
        for (let i = 0; i < ys.length; i++) {
            if (ys[i] > maxY) maxY = ys[i];
        }
        if (maxY > 0) {
            for (let i = 0; i < ys.length; i++) ys[i] /= maxY;
        }
    } else if (mode === 'sum' || mode === 'probability') {
        const dx = points > 1 ? (extent.max - extent.min) / (points - 1) : 1;
        let total = 0;
        for (let i = 0; i < ys.length; i++) total += ys[i] * dx;
        if (total > 0) {
            for (let i = 0; i < ys.length; i++) ys[i] /= total;
        }
    }

    return {
        x: xs,
        y: ys,
        bandwidth: bw,
        extent: { xmin: extent.min, xmax: extent.max }
    };
}

export interface Density1DOpts extends Density1DComputeOpts {
    name?: string;
    label?: string;
    color?: number[] | string | Color;
    lineColor?: number[] | string | Color;
    fillColor?: number[] | string | Color;
    fillcolor?: number[] | string | Color;
    opacity?: number;
    alpha?: number;
    lineWidth?: number;
    linewidth?: number;
    linestyle?: 'solid' | 'dash' | 'dot' | 'dashdot';
    fill?: boolean;
    fillalpha?: number;
    visible?: boolean;
    zOrder?: number;
    zorder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeDensity1DOpts(opts: Density1DOpts = {}): Density1DOpts {
    const normalized: Density1DOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.linewidth !== undefined && opts.lineWidth === undefined) normalized.lineWidth = opts.linewidth;
    if (opts.fillcolor !== undefined && opts.fillColor === undefined) normalized.fillColor = opts.fillcolor;
    if (opts.lineColor !== undefined && opts.color === undefined) normalized.color = opts.lineColor;
    if (opts.resolution !== undefined && opts.points === undefined) normalized.points = opts.resolution;
    if (opts.normalization === 'count') normalized.normalization = 'sum';
    return normalized;
}

export class Density1DGroup {
    public line: LinePlot | null;
    public fill: BandPlot | null;

    constructor(line: LinePlot | null, fill: BandPlot | null) {
        this.line = line;
        this.fill = fill;
    }

    dispose(): void {
        this.line?.dispose();
        this.fill?.dispose();
        this.line = null;
        this.fill = null;
    }
}

export function density1d(axis: Axis, values: NumericArray, opts: Density1DOpts = {}): Density1DGroup {
    const resolved = normalizeDensity1DOpts(opts);
    const profile = computeDensity1DProfile(values, resolved);
    const name = resolved.name ?? 'Density1D';
    const lineColor = Color.parse(resolved.lineColor ?? resolved.color ?? '#2563eb').toArray();
    const fillColor = Color.parse(resolved.fillColor ?? [lineColor[0], lineColor[1], lineColor[2], 0.24]).toArray();

    const line = lines(axis, profile.x, profile.y, {
        name,
        color: lineColor,
        width: Math.max(0.5, resolved.lineWidth ?? 2),
        linestyle: resolved.linestyle,
        opacity: resolved.opacity ?? 0.95,
        visible: resolved.visible,
        zOrder: resolved.zOrder,
        inspectable: resolved.inspectable,
        inspector_label: resolved.inspector_label,
        inspector_hover: resolved.inspector_hover,
        inspector_clear: resolved.inspector_clear,
        xAxis: resolved.xAxis,
        yAxis: resolved.yAxis
    });

    const fillOpacity = resolved.fillalpha ?? Math.min(1, resolved.opacity ?? 0.85);
    const fill = (resolved.fill ?? true)
        ? band(axis, profile.x, new Float32Array(profile.y.length), profile.y, {
            name: `${name}.Fill`,
            color: fillColor,
            opacity: fillOpacity,
            visible: resolved.visible,
            zOrder: resolved.zOrder,
            inspectable: resolved.inspectable,
            inspector_label: resolved.inspector_label,
            inspector_hover: resolved.inspector_hover,
            inspector_clear: resolved.inspector_clear,
            xAxis: resolved.xAxis,
            yAxis: resolved.yAxis
        })
        : null;

    if (fill) {
        (fill as any).internal = true;
        fill.parentId = line.id;
    }

    return new Density1DGroup(line, fill);
}

export interface Density2DGrid {
    values: Float32Array;
    width: number;
    height: number;
    extent: { xmin: number; xmax: number; ymin: number; ymax: number };
    bandwidthX: number;
    bandwidthY: number;
}

export interface Density2DGridOpts {
    width?: number;
    height?: number;
    resolution?: number | { width?: number; height?: number };
    extent?: { xmin: number; xmax: number; ymin: number; ymax: number };
    bandwidthX?: number;
    bandwidthY?: number;
    bandwidth?: number;
    kernel?: 'gaussian';
    normalize?: Density2DNormalization | 'density' | 'probability';
    normalization?: Density2DNormalization | 'density' | 'probability';
}

export function computeDensity2DGrid(xInput: NumericArray, yInput: NumericArray, opts: Density2DGridOpts): Density2DGrid {
    const xData = Array.from(xInput);
    const yData = Array.from(yInput);
    const len = Math.min(xData.length, yData.length);
    const resolvedResolution = resolveDensity2DResolution(opts);
    const width = resolvedResolution.width;
    const height = resolvedResolution.height;
    const points: Array<[number, number]> = [];
    for (let i = 0; i < len; i++) {
        const x = xData[i];
        const y = yData[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        points.push([x, y]);
    }

    let xmin = Infinity;
    let xmax = -Infinity;
    let ymin = Infinity;
    let ymax = -Infinity;
    for (const [x, y] of points) {
        xmin = Math.min(xmin, x);
        xmax = Math.max(xmax, x);
        ymin = Math.min(ymin, y);
        ymax = Math.max(ymax, y);
    }
    if (!Number.isFinite(xmin) || !Number.isFinite(ymin)) {
        xmin = -1; xmax = 1; ymin = -1; ymax = 1;
    }
    if (!(xmax > xmin)) { xmin -= 0.5; xmax += 0.5; }
    if (!(ymax > ymin)) { ymin -= 0.5; ymax += 0.5; }
    const spanX = xmax - xmin;
    const spanY = ymax - ymin;
    const extent = opts.extent ?? {
        xmin: xmin - spanX * 0.05,
        xmax: xmax + spanX * 0.05,
        ymin: ymin - spanY * 0.05,
        ymax: ymax + spanY * 0.05
    };

    const dx = Math.max(1e-6, (extent.xmax - extent.xmin) / Math.max(1, width - 1));
    const dy = Math.max(1e-6, (extent.ymax - extent.ymin) / Math.max(1, height - 1));
    const xValues = points.map((p) => p[0]);
    const yValues = points.map((p) => p[1]);
    const xm = mean(xValues);
    const ym = mean(yValues);
    const sx = std(xValues, xm);
    const sy = std(yValues, ym);
    const n = Math.max(1, points.length);
    const bw = Number.isFinite(opts.bandwidth) ? Math.max(1e-6, opts.bandwidth as number) : null;
    const bwX = Math.max(1e-6, opts.bandwidthX ?? bw ?? (sx > 0 ? 1.06 * sx * Math.pow(n, -0.2) : dx * 2));
    const bwY = Math.max(1e-6, opts.bandwidthY ?? bw ?? (sy > 0 ? 1.06 * sy * Math.pow(n, -0.2) : dy * 2));

    const grid = new Float32Array(width * height);
    for (const [x, y] of points) {
        const tx = (x - extent.xmin) / Math.max(1e-12, extent.xmax - extent.xmin) * (width - 1);
        const ty = (y - extent.ymin) / Math.max(1e-12, extent.ymax - extent.ymin) * (height - 1);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
        const x0 = Math.floor(tx);
        const y0 = Math.floor(ty);
        const fx = tx - x0;
        const fy = ty - y0;
        for (let oy = 0; oy <= 1; oy++) {
            const yy = y0 + oy;
            if (yy < 0 || yy >= height) continue;
            const wy = oy === 0 ? 1 - fy : fy;
            for (let ox = 0; ox <= 1; ox++) {
                const xx = x0 + ox;
                if (xx < 0 || xx >= width) continue;
                const wx = ox === 0 ? 1 - fx : fx;
                grid[yy * width + xx] += wx * wy;
            }
        }
    }

    const kernelX = buildGaussianKernel1D(bwX / dx);
    const kernelY = buildGaussianKernel1D(bwY / dy);
    const blurredX = blurHorizontal(grid, width, height, kernelX);
    const blurred = blurVertical(blurredX, width, height, kernelY);

    const mode = normalizeDensity2DMode(opts.normalize ?? opts.normalization);
    if (mode === 'sum') {
        let total = 0;
        for (let i = 0; i < blurred.length; i++) total += blurred[i];
        if (total > 0) {
            for (let i = 0; i < blurred.length; i++) blurred[i] /= total;
        }
    } else if (mode === 'max') {
        let maxValue = 0;
        for (let i = 0; i < blurred.length; i++) {
            if (blurred[i] > maxValue) maxValue = blurred[i];
        }
        if (maxValue > 0) {
            for (let i = 0; i < blurred.length; i++) blurred[i] /= maxValue;
        }
    }

    return {
        values: blurred,
        width,
        height,
        extent,
        bandwidthX: bwX,
        bandwidthY: bwY
    };
}

export interface Density2DOpts extends Density2DGridOpts {
    name?: string;
    label?: string;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    opacity?: number;
    alpha?: number;
    interpolation?: 'nearest' | 'linear';
    filter?: 'nearest' | 'linear';
    contour?: boolean;
    contourLevels?: number | number[];
    contourColor?: number[] | string | Color;
    contourOpacity?: number;
    contourWidth?: number;
    contourLineStyle?: 'solid' | 'dash' | 'dot' | 'dashdot';
    contourLineCap?: 'butt' | 'round' | 'square';
    contourColormap?: ColormapName;
    contourColorRange?: [number, number];
    contourVmin?: number;
    contourVmax?: number;
    contourOpts?: Partial<ContourOpts>;
    heatmapOpts?: Partial<HeatmapOpts>;
    visible?: boolean;
    zOrder?: number;
    zorder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeDensity2DOpts(opts: Density2DOpts): Density2DOpts {
    const normalized: Density2DOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.filter !== undefined && opts.interpolation === undefined) normalized.interpolation = opts.filter;
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [v0, v1] = opts.colorrange;
        if (Number.isFinite(v0) && Number.isFinite(v1)) {
            if (opts.vmin === undefined) normalized.vmin = v0;
            if (opts.vmax === undefined) normalized.vmax = v1;
        }
    }
    if (opts.bandwidth !== undefined) {
        if (opts.bandwidthX === undefined) normalized.bandwidthX = opts.bandwidth;
        if (opts.bandwidthY === undefined) normalized.bandwidthY = opts.bandwidth;
    }
    return normalized;
}

export class Density2DGroup {
    public heat: HeatmapPlot;
    public contours: ContourPlot | null;

    constructor(heat: HeatmapPlot, contours: ContourPlot | null) {
        this.heat = heat;
        this.contours = contours;
    }

    dispose(): void {
        this.heat.dispose();
        this.contours?.dispose();
        this.contours = null;
    }

    getColorRange() {
        const heat = this.heat as any;
        if (typeof heat.getColorRange === 'function') return heat.getColorRange();
        return null;
    }
}

export function density2d(axis: Axis, x: NumericArray, y: NumericArray, opts: Density2DOpts): Density2DGroup {
    const resolved = normalizeDensity2DOpts(opts);
    const grid = computeDensity2DGrid(x, y, resolved);
    const name = resolved.name ?? 'Density2D';

    const heatDefaults: HeatmapOpts = {
        name,
        width: grid.width,
        height: grid.height,
        extent: grid.extent,
        colormap: resolved.colormap ?? 'magma',
        colorrange: resolved.colorrange,
        vmin: resolved.vmin,
        vmax: resolved.vmax,
        lowclip: resolved.lowclip,
        highclip: resolved.highclip,
        nan_color: resolved.nan_color,
        opacity: resolved.opacity ?? 0.9,
        interpolation: resolved.interpolation ?? 'linear',
        visible: resolved.visible,
        zOrder: resolved.zOrder,
        inspectable: resolved.inspectable,
        inspector_label: resolved.inspector_label,
        inspector_hover: resolved.inspector_hover,
        inspector_clear: resolved.inspector_clear,
        xAxis: resolved.xAxis,
        yAxis: resolved.yAxis
    };

    const heat = heatmap(axis, grid.values, {
        ...heatDefaults,
        ...(resolved.heatmapOpts ?? {})
    });

    let contours: ContourPlot | null = null;
    if (resolved.contour ?? true) {
        const contourRange = resolved.contourColorRange;
        const contourVmin = resolved.contourVmin ?? contourRange?.[0] ?? resolved.vmin;
        const contourVmax = resolved.contourVmax ?? contourRange?.[1] ?? resolved.vmax;
        const contourDefaults: ContourOpts = {
            name: `${name}.Contours`,
            width: grid.width,
            height: grid.height,
            extent: grid.extent,
            levels: resolved.contourLevels ?? 10,
            colormap: resolved.contourColormap,
            color: resolved.contourColor ?? '#111827',
            opacity: resolved.contourOpacity ?? 0.85,
            lineWidth: resolved.contourWidth ?? 1.2,
            linestyle: resolved.contourLineStyle,
            linecap: resolved.contourLineCap,
            vmin: contourVmin,
            vmax: contourVmax,
            visible: resolved.visible,
            zOrder: resolved.zOrder,
            inspectable: resolved.inspectable,
            inspector_label: resolved.inspector_label,
            inspector_hover: resolved.inspector_hover,
            inspector_clear: resolved.inspector_clear,
            xAxis: resolved.xAxis,
            yAxis: resolved.yAxis
        };

        contours = contour(axis, grid.values, {
            ...contourDefaults,
            ...(resolved.contourOpts ?? {})
        });
        (contours as any).internal = true;
        contours.parentId = heat.id;
    }

    return new Density2DGroup(heat, contours);
}
