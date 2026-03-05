import { Axis } from '../scene/axis';
import { Color } from '../core/color';
import { lines, type LinePlot } from './lines';
import { scatter, type ScatterPlot } from './scatter';
import { normalizeCommonPlotOpts } from './common_opts';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { GrowableBuffer } from '../core/buffer_pool';
import { createDebugRenderPipeline } from '../core/gpu_debug';
import { TRANSFORM_WGSL } from '../core/transform';

type NumericArray = Float32Array | number[];
type Point = { x: number; y: number; index: number };

type Rgba = [number, number, number, number];

const VORONOI_FILL_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct VertexOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
}

@vertex
fn vs_main(
    @location(0) position: vec2<f32>,
    @location(1) color: vec4<f32>
) -> VertexOut {
    var out: VertexOut;
    let tx = transform_x(position.x, u_scales);
    let ty = transform_y(position.y, u_scales);
    out.position = u_transform.mvp * vec4<f32>(tx, ty, 0.0, 1.0);
    out.color = color;
    return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let a = clamp(in.color.a, 0.0, 1.0);
    return vec4<f32>(in.color.rgb * a, a);
}
`;

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function toFinitePoints(x: NumericArray, y: NumericArray, maxSites: number): Point[] {
    const len = Math.min(x.length, y.length);
    const points: Point[] = [];
    for (let i = 0; i < len && points.length < maxSites; i++) {
        const px = x[i];
        const py = y[i];
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        points.push({ x: px, y: py, index: i });
    }
    return points;
}

function inferExtent(points: Point[]): { xmin: number; xmax: number; ymin: number; ymax: number } {
    if (points.length === 0) {
        return { xmin: -1, xmax: 1, ymin: -1, ymax: 1 };
    }
    let xmin = Infinity;
    let xmax = -Infinity;
    let ymin = Infinity;
    let ymax = -Infinity;
    for (const p of points) {
        xmin = Math.min(xmin, p.x);
        xmax = Math.max(xmax, p.x);
        ymin = Math.min(ymin, p.y);
        ymax = Math.max(ymax, p.y);
    }
    if (!(xmax > xmin)) { xmin -= 0.5; xmax += 0.5; }
    if (!(ymax > ymin)) { ymin -= 0.5; ymax += 0.5; }
    const dx = xmax - xmin;
    const dy = ymax - ymin;
    return {
        xmin: xmin - dx * 0.08,
        xmax: xmax + dx * 0.08,
        ymin: ymin - dy * 0.08,
        ymax: ymax + dy * 0.08
    };
}

function polygonArea(poly: Array<[number, number]>): number {
    if (poly.length < 3) return 0;
    let acc = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        acc += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(acc) * 0.5;
}

function clipPolygonByBisector(poly: Array<[number, number]>, site: Point, other: Point): Array<[number, number]> {
    if (poly.length === 0) return poly;
    const dx = other.x - site.x;
    const dy = other.y - site.y;
    if (Math.abs(dx) + Math.abs(dy) < 1e-12) return poly;
    const mx = (site.x + other.x) * 0.5;
    const my = (site.y + other.y) * 0.5;
    const eps = 1e-9;
    const value = (p: [number, number]): number => (p[0] - mx) * dx + (p[1] - my) * dy;
    const inside = (p: [number, number]): boolean => value(p) <= eps;
    const intersect = (a: [number, number], b: [number, number]): [number, number] => {
        const va = value(a);
        const vb = value(b);
        const denom = va - vb;
        if (Math.abs(denom) < 1e-12) return a;
        const t = clamp(va / denom, 0, 1);
        return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    };

    const out: Array<[number, number]> = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const aIn = inside(a);
        const bIn = inside(b);
        if (aIn && bIn) {
            out.push(b);
        } else if (aIn && !bIn) {
            out.push(intersect(a, b));
        } else if (!aIn && bIn) {
            out.push(intersect(a, b), b);
        }
    }
    return out;
}

function colorLerp(a: Rgba, b: Rgba, t: number): Rgba {
    return [
        lerp(a[0], b[0], t),
        lerp(a[1], b[1], t),
        lerp(a[2], b[2], t),
        lerp(a[3], b[3], t)
    ];
}

function parseColorLike(value: number[] | string | Color | undefined, fallback: Rgba): Rgba {
    if (value === undefined) return fallback;
    if (value instanceof Color) return value.toArray() as Rgba;
    return parseColorToRgba(value as number[] | string);
}

export interface VoronoiCell {
    siteIndex: number;
    siteX: number;
    siteY: number;
    polygon: Float32Array; // [x0,y0,x1,y1,...]
    area: number;
}

export interface VoronoiComputeOpts {
    extent?: { xmin: number; xmax: number; ymin: number; ymax: number };
    clipExtent?: { xmin: number; xmax: number; ymin: number; ymax: number };
    maxSites?: number;
    minArea?: number;
}

export function computeVoronoiCells(x: NumericArray, y: NumericArray, opts: VoronoiComputeOpts = {}): VoronoiCell[] {
    const maxSites = Math.max(2, Math.floor(opts.maxSites ?? 180));
    const points = toFinitePoints(x, y, maxSites);
    if (points.length === 0) return [];
    const extent = opts.extent ?? opts.clipExtent ?? inferExtent(points);
    const minArea = Math.max(0, opts.minArea ?? 1e-8);
    const bbox: Array<[number, number]> = [
        [extent.xmin, extent.ymin],
        [extent.xmax, extent.ymin],
        [extent.xmax, extent.ymax],
        [extent.xmin, extent.ymax]
    ];

    const cells: VoronoiCell[] = [];
    for (let i = 0; i < points.length; i++) {
        const site = points[i];
        let poly = bbox.slice();
        for (let j = 0; j < points.length; j++) {
            if (i === j) continue;
            poly = clipPolygonByBisector(poly, site, points[j]);
            if (poly.length < 3) break;
        }
        const area = polygonArea(poly);
        if (poly.length < 3 || area <= minArea) continue;
        const out = new Float32Array(poly.length * 2);
        for (let k = 0; k < poly.length; k++) {
            out[k * 2 + 0] = poly[k][0];
            out[k * 2 + 1] = poly[k][1];
        }
        cells.push({
            siteIndex: site.index,
            siteX: site.x,
            siteY: site.y,
            polygon: out,
            area
        });
    }
    return cells;
}

export interface VoronoiOpts extends VoronoiComputeOpts {
    name?: string;
    label?: string;
    values?: NumericArray;
    categories?: Array<string | number>;
    lowColor?: number[] | string | Color;
    highColor?: number[] | string | Color;
    palette?: Array<number[] | string | Color>;
    categoryColors?: Record<string, number[] | string | Color>;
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
    fillOpacity?: number;
    fill?: boolean;
    showEdges?: boolean;
    edgeColor?: number[] | string | Color;
    edgeOpacity?: number;
    lineWidth?: number;
    linewidth?: number;
    showSites?: boolean;
    siteSize?: number;
    siteOpacity?: number;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeVoronoiOpts(opts: VoronoiOpts = {}): VoronoiOpts {
    const normalized: VoronoiOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.linewidth !== undefined && opts.lineWidth === undefined) normalized.lineWidth = opts.linewidth;
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    if (opts.clipExtent !== undefined && opts.extent === undefined) normalized.extent = opts.clipExtent;
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [v0, v1] = opts.colorrange;
        if (Number.isFinite(v0) && Number.isFinite(v1)) {
            if (opts.vmin === undefined) normalized.vmin = v0;
            if (opts.vmax === undefined) normalized.vmax = v1;
        }
    }
    return normalized;
}

interface VoronoiFillPlotOpts {
    name: string;
    visible?: boolean;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export class VoronoiFillPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    public name: string;
    public opts: VoronoiFillPlotOpts;
    public internal?: boolean;

    private axis: Axis;
    private vertices: Float32Array;
    private bounds: { xmin: number; xmax: number; ymin: number; ymax: number } | null;
    private vertexCount = 0;

    private pipeline: GPURenderPipeline | null = null;
    private vertexBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'VoronoiFill.Vertices');
    private disposed = false;
    private dirty = true;
    private currentSampleCount = 1;
    private lastLayoutID = -1;

    constructor(axis: Axis, vertices: Float32Array, bounds: { xmin: number; xmax: number; ymin: number; ymax: number } | null, opts: VoronoiFillPlotOpts) {
        this.axis = axis;
        this.vertices = vertices;
        this.bounds = bounds;
        this.opts = opts;
        this.name = opts.name;
        this.vertexCount = Math.floor(vertices.length / 6);
        this.axis.addPlot(this as any);
    }

    setData(vertices: Float32Array, bounds: { xmin: number; xmax: number; ymin: number; ymax: number } | null) {
        this.vertices = vertices;
        this.bounds = bounds;
        this.vertexCount = Math.floor(vertices.length / 6);
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.vertexBuffer.destroy();
        this.pipeline = null;
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    update(device: GPUDevice, _width = 800, _height = 600, sampleCount = 1) {
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null;
        }

        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);
            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!]
            });
            const module = device.createShaderModule({ code: VORONOI_FILL_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'VoronoiFill',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [{
                        arrayStride: 24,
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: 'float32x2' },
                            { shaderLocation: 1, offset: 8, format: 'float32x4' }
                        ]
                    }]
                },
                fragment: {
                    module,
                    entryPoint: 'fs_main',
                    targets: [{
                        format: navigator.gpu.getPreferredCanvasFormat(),
                        blend: {
                            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                        }
                    }]
                },
                primitive: { topology: 'triangle-list' },
                depthStencil: {
                    depthWriteEnabled: false,
                    depthCompare: 'always',
                    format: 'depth24plus'
                },
                multisample: { count: this.currentSampleCount }
            }, 'VoronoiFill');
        }

        if (this.dirty) {
            if (this.vertices.length > 0) this.vertexBuffer.write(device, this.vertices);
            this.dirty = false;
        }
    }

    compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false || this.vertexCount === 0) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);

        if (!this.pipeline) return [];
        const vertices = this.vertexBuffer.getBuffer();
        if (!vertices) return [];

        const xAxis = this.opts.xAxis ?? 'primary';
        const yAxis = this.opts.yAxis ?? 'primary';
        const viewBindGroup = this.axis.getViewBindGroupFor(xAxis, yAxis);
        if (!viewBindGroup) return [];

        const lm = this.axis.annotations?.layerManager;
        const sortKey = lm ? lm.getSortKey(this.id) : 100000;

        return [{
            pass: 'main',
            sortKey,
            pipeline: this.pipeline,
            bindGroups: [viewBindGroup],
            vertexBuffers: [{ slot: 0, buffer: vertices }],
            vertexCount: this.vertexCount,
            instanceCount: 1
        }];
    }

    render(pass: GPURenderPassEncoder, canvasWidth: number, canvasHeight: number): void {
        const packets = this.compile({
            device: (pass as any).device,
            format: 'rgba8unorm',
            sampleCount: 1,
            width: canvasWidth,
            height: canvasHeight,
            frameId: 0
        });
        for (const p of packets) {
            pass.setPipeline(p.pipeline);
            pass.setBindGroup(0, p.bindGroups[0]);
            pass.setVertexBuffer(0, p.vertexBuffers[0].buffer);
            pass.draw(p.vertexCount!, p.instanceCount!, 0, 0);
        }
    }

    getBounds() {
        return this.bounds;
    }
}

export class VoronoiPlotGroup {
    public fill: VoronoiFillPlot | null = null;
    public edges: LinePlot[] = [];
    public sites: ScatterPlot | null = null;
    private colorRange: { vmin: number; vmax: number; colormap: ColormapName } | null = null;

    dispose(): void {
        this.fill?.dispose();
        this.fill = null;
        for (const edge of this.edges) edge.dispose();
        this.edges = [];
        this.sites?.dispose();
        this.sites = null;
    }

    getColorRange() {
        return this.colorRange;
    }

    setColorRange(range: { vmin: number; vmax: number; colormap: ColormapName } | null) {
        this.colorRange = range;
    }
}

interface CellColorContext {
    values: NumericArray | null;
    categories: Array<string | number> | null;
    palette: Rgba[];
    categoryColors: Record<string, Rgba>;
    useScalarMap: boolean;
    scalarRange: { vmin: number; vmax: number };
    lut: Uint8Array | null;
    lowColor: Rgba;
    highColor: Rgba;
    lowclip?: Rgba;
    highclip?: Rgba;
    nanColor: Rgba;
}

function resolveScalarRange(values: NumericArray, opts: VoronoiOpts): { vmin: number; vmax: number } {
    let vmin = Number.isFinite(opts.vmin) ? (opts.vmin as number) : NaN;
    let vmax = Number.isFinite(opts.vmax) ? (opts.vmax as number) : NaN;
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [a, b] = opts.colorrange;
        if (Number.isFinite(a) && Number.isFinite(b)) {
            vmin = a;
            vmax = b;
        }
    }
    if (!Number.isFinite(vmin) || !Number.isFinite(vmax)) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = 0; i < values.length; i++) {
            const v = values[i];
            if (!Number.isFinite(v)) continue;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
        }
        if (!Number.isFinite(vmin)) vmin = Number.isFinite(lo) ? lo : 0;
        if (!Number.isFinite(vmax)) vmax = Number.isFinite(hi) ? hi : 1;
    }
    if (vmax < vmin) {
        const t = vmin;
        vmin = vmax;
        vmax = t;
    }
    if (vmin === vmax) vmax = vmin + 1;
    return { vmin, vmax };
}

function mapCellColor(cell: VoronoiCell, idx: number, ctx: CellColorContext): Rgba {
    const paletteColor = ctx.palette[idx % ctx.palette.length];
    if (ctx.categories && cell.siteIndex < ctx.categories.length) {
        const key = String(ctx.categories[cell.siteIndex]);
        return ctx.categoryColors[key] ?? paletteColor;
    }

    if (ctx.values && cell.siteIndex < ctx.values.length && ctx.useScalarMap) {
        const value = ctx.values[cell.siteIndex];
        if (!Number.isFinite(value)) return ctx.nanColor;
        const denom = Math.max(1e-6, ctx.scalarRange.vmax - ctx.scalarRange.vmin);
        const raw = (value - ctx.scalarRange.vmin) / denom;
        if (raw < 0) {
            if (ctx.lowclip) return ctx.lowclip;
            if (!ctx.lut) return ctx.lowColor;
            return [ctx.lut[0] / 255, ctx.lut[1] / 255, ctx.lut[2] / 255, ctx.lut[3] / 255];
        }
        if (raw > 1) {
            if (ctx.highclip) return ctx.highclip;
            if (!ctx.lut) return ctx.highColor;
            const i = 255 * 4;
            return [ctx.lut[i] / 255, ctx.lut[i + 1] / 255, ctx.lut[i + 2] / 255, ctx.lut[i + 3] / 255];
        }
        const t = clamp(raw, 0, 1);
        if (ctx.lut) {
            const lutI = Math.round(t * 255) * 4;
            return [ctx.lut[lutI] / 255, ctx.lut[lutI + 1] / 255, ctx.lut[lutI + 2] / 255, ctx.lut[lutI + 3] / 255];
        }
        return colorLerp(ctx.lowColor, ctx.highColor, t);
    }

    return paletteColor;
}

function polygonBounds(cells: VoronoiCell[]): { xmin: number; xmax: number; ymin: number; ymax: number } | null {
    if (cells.length === 0) return null;
    let xmin = Infinity;
    let xmax = -Infinity;
    let ymin = Infinity;
    let ymax = -Infinity;
    for (const cell of cells) {
        const p = cell.polygon;
        for (let i = 0; i < p.length / 2; i++) {
            const x = p[i * 2 + 0];
            const y = p[i * 2 + 1];
            if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
            if (x < xmin) xmin = x;
            if (x > xmax) xmax = x;
            if (y < ymin) ymin = y;
            if (y > ymax) ymax = y;
        }
    }
    if (!Number.isFinite(xmin) || !Number.isFinite(ymin)) return null;
    return { xmin, xmax, ymin, ymax };
}

export function voronoiplot(axis: Axis, x: NumericArray, y: NumericArray, opts: VoronoiOpts = {}): VoronoiPlotGroup {
    const resolved = normalizeVoronoiOpts(opts);
    const cells = computeVoronoiCells(x, y, resolved);
    const group = new VoronoiPlotGroup();
    if (cells.length === 0) return group;

    const palette = (resolved.palette && resolved.palette.length > 0)
        ? resolved.palette.map((c) => Color.parse(c as any).toArray() as Rgba)
        : ['#2563eb', '#16a34a', '#f59e0b', '#db2777', '#0891b2', '#7c3aed'].map((c) => Color.parse(c).toArray() as Rgba);

    const categoryColors: Record<string, Rgba> = {};
    if (resolved.categoryColors) {
        for (const [key, value] of Object.entries(resolved.categoryColors)) {
            categoryColors[key] = parseColorLike(value, [0, 0, 0, 1]);
        }
    }

    const values = resolved.values ?? null;
    const categories = resolved.categories ?? null;
    const lowColor = parseColorLike(resolved.lowColor, [0.86, 0.91, 0.99, 1]);
    const highColor = parseColorLike(resolved.highColor, [0.11, 0.31, 0.85, 1]);
    const lowclip = resolved.lowclip !== undefined ? parseColorLike(resolved.lowclip, [0, 0, 0, 1]) : undefined;
    const highclip = resolved.highclip !== undefined ? parseColorLike(resolved.highclip, [1, 1, 1, 1]) : undefined;
    const nanColor = parseColorLike(resolved.nan_color, [0, 0, 0, 0]);

    const scalarRange = values ? resolveScalarRange(values, resolved) : { vmin: 0, vmax: 1 };
    const useScalarMap = Boolean(values) && !categories;
    const lut = useScalarMap && resolved.colormap ? buildColormapLut(resolved.colormap, 256) : null;
    if (useScalarMap && resolved.colormap) {
        group.setColorRange({
            vmin: scalarRange.vmin,
            vmax: scalarRange.vmax,
            colormap: resolved.colormap
        });
    }

    const colorContext: CellColorContext = {
        values,
        categories,
        palette,
        categoryColors,
        useScalarMap,
        scalarRange,
        lut,
        lowColor,
        highColor,
        lowclip,
        highclip,
        nanColor
    };

    const siteX = new Float32Array(cells.length);
    const siteY = new Float32Array(cells.length);
    const siteColors = new Float32Array(cells.length * 4);
    const fillOpacity = clamp(resolved.fillOpacity ?? (resolved.opacity ?? 0.82), 0, 1);
    const edgeOpacity = clamp(resolved.edgeOpacity ?? (resolved.opacity ?? 0.95), 0, 1);
    const baseAlpha = clamp(resolved.opacity ?? 1, 0, 1);

    const fillVerts: number[] = [];
    for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const rgba = mapCellColor(cell, i, colorContext);

        siteX[i] = cell.siteX;
        siteY[i] = cell.siteY;
        siteColors[i * 4 + 0] = rgba[0];
        siteColors[i * 4 + 1] = rgba[1];
        siteColors[i * 4 + 2] = rgba[2];
        siteColors[i * 4 + 3] = clamp((rgba[3] ?? 1) * (resolved.siteOpacity ?? baseAlpha), 0, 1);

        if (resolved.fill !== false) {
            const poly = cell.polygon;
            const n = Math.floor(poly.length / 2);
            if (n >= 3) {
                let cx = 0;
                let cy = 0;
                for (let k = 0; k < n; k++) {
                    cx += poly[k * 2 + 0];
                    cy += poly[k * 2 + 1];
                }
                cx /= n;
                cy /= n;

                const a = clamp((rgba[3] ?? 1) * fillOpacity, 0, 1);
                for (let k = 0; k < n; k++) {
                    const k1 = (k + 1) % n;
                    const x0 = poly[k * 2 + 0];
                    const y0 = poly[k * 2 + 1];
                    const x1 = poly[k1 * 2 + 0];
                    const y1 = poly[k1 * 2 + 1];
                    fillVerts.push(
                        cx, cy, rgba[0], rgba[1], rgba[2], a,
                        x0, y0, rgba[0], rgba[1], rgba[2], a,
                        x1, y1, rgba[0], rgba[1], rgba[2], a
                    );
                }
            }
        }

        if (resolved.showEdges !== false) {
            const edgeColor = resolved.edgeColor
                ? parseColorLike(resolved.edgeColor, [0, 0, 0, 1])
                : [rgba[0], rgba[1], rgba[2], edgeOpacity] as Rgba;
            const poly = cell.polygon;
            const n = Math.floor(poly.length / 2);
            const ex = new Float32Array(n + 1);
            const ey = new Float32Array(n + 1);
            for (let k = 0; k < n; k++) {
                ex[k] = poly[k * 2 + 0];
                ey[k] = poly[k * 2 + 1];
            }
            ex[n] = ex[0];
            ey[n] = ey[0];
            const edge = lines(axis, ex, ey, {
                name: resolved.name ? `${resolved.name}.Edge${i + 1}` : `Voronoi.Edge${i + 1}`,
                color: edgeColor,
                width: Math.max(0.5, resolved.lineWidth ?? 1.2),
                opacity: clamp(edgeColor[3] ?? 1, 0, 1),
                visible: resolved.visible,
                zOrder: resolved.zOrder,
                inspectable: resolved.inspectable,
                inspector_label: resolved.inspector_label,
                inspector_hover: resolved.inspector_hover,
                inspector_clear: resolved.inspector_clear,
                xAxis: resolved.xAxis,
                yAxis: resolved.yAxis
            });
            (edge as any).internal = true;
            group.edges.push(edge);
        }
    }

    if (resolved.fill !== false && fillVerts.length > 0) {
        group.fill = new VoronoiFillPlot(axis, new Float32Array(fillVerts), polygonBounds(cells), {
            name: resolved.name ?? 'Voronoi',
            visible: resolved.visible,
            zOrder: resolved.zOrder,
            xAxis: resolved.xAxis,
            yAxis: resolved.yAxis
        });
    }

    if (resolved.showSites !== false) {
        group.sites = scatter(axis, siteX, siteY, {
            name: resolved.name ? `${resolved.name}.Sites` : 'Voronoi.Sites',
            color: siteColors,
            size: Math.max(1, resolved.siteSize ?? 4.5),
            opacity: resolved.siteOpacity ?? baseAlpha,
            shape: 'circle',
            visible: resolved.visible,
            zOrder: resolved.zOrder,
            inspectable: resolved.inspectable,
            inspector_label: resolved.inspector_label,
            inspector_hover: resolved.inspector_hover,
            inspector_clear: resolved.inspector_clear,
            xAxis: resolved.xAxis,
            yAxis: resolved.yAxis
        });
        (group.sites as any).internal = true;
        if (group.fill) group.sites.parentId = group.fill.id;
    }

    return group;
}
