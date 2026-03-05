import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createBuffer } from '../core/resources';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugRenderPipeline } from '../core/gpu_debug';
import { TRANSFORM_WGSL } from '../core/transform';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';
import { normalizeCommonPlotOpts } from './common_opts';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';

const SQRT3 = Math.sqrt(3);

const HEXBIN_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    opacity: f32,
    depth: f32,
    _pad0: f32,
    _pad1: f32,
}
@group(1) @binding(0) var<uniform> u_style : Style;

struct VertexOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
}

@vertex
fn vs_main(
    @location(0) local: vec2<f32>,
    @location(1) center: vec2<f32>,
    @location(2) radius: f32,
    @location(3) _pad: f32,
    @location(4) color: vec4<f32>
) -> VertexOut {
    var out: VertexOut;
    let pos = center + local * radius;
    let tx = transform_x(pos.x, u_scales);
    let ty = transform_y(pos.y, u_scales);
    out.position = u_transform.mvp * vec4<f32>(tx, ty, 0.0, 1.0);
    out.color = color;
    return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let outAlpha = in.color.a * u_style.opacity;
    return vec4<f32>(in.color.rgb * outAlpha, outAlpha);
}
`;

type NumericArray = Float32Array | number[];
type NumericInput = NumericArray | Observable<NumericArray>;

function toFloat32(input: NumericArray): Float32Array {
    return input instanceof Float32Array ? input : new Float32Array(input);
}

export interface HexbinOpts {
    name?: string;
    label?: string;
    gridSize?: number;
    radius?: number;
    minCount?: number;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    edgecolor?: number[] | string | Color;
    edgewidth?: number;
    lowColor?: number[] | string | Color;
    highColor?: number[] | string | Color;
    alpha?: number;
    opacity?: number;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    tooltipFormatter?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string;
}

function parseHexbinColor(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

export function normalizeHexbinOpts(opts: HexbinOpts = {}): HexbinOpts {
    const normalized: HexbinOpts = normalizeCommonPlotOpts({ ...opts });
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

export interface HexbinBin {
    x: number;
    y: number;
    count: number;
}

export interface HexbinComputeResult {
    bins: HexbinBin[];
    radius: number;
    minCount: number;
    maxCount: number;
}

function roundAxial(q: number, r: number): { q: number; r: number } {
    let x = q;
    let z = r;
    let y = -x - z;

    let rx = Math.round(x);
    let ry = Math.round(y);
    let rz = Math.round(z);

    const xDiff = Math.abs(rx - x);
    const yDiff = Math.abs(ry - y);
    const zDiff = Math.abs(rz - z);

    if (xDiff > yDiff && xDiff > zDiff) {
        rx = -ry - rz;
    } else if (yDiff > zDiff) {
        ry = -rx - rz;
    } else {
        rz = -rx - ry;
    }

    x = rx;
    y = ry;
    z = rz;
    void y;
    return { q: x, r: z };
}

function inferRadius(minX: number, maxX: number, minY: number, maxY: number, gridSize: number): number {
    const spanX = Math.max(1e-6, maxX - minX);
    const spanY = Math.max(1e-6, maxY - minY);
    const span = Math.max(spanX, spanY);
    const target = Math.max(4, gridSize);
    return span / (target * SQRT3);
}

export function computeHexbinBins(xData: Float32Array, yData: Float32Array, opts: HexbinOpts = {}): HexbinComputeResult {
    const len = Math.min(xData.length, yData.length);
    if (len === 0) {
        return { bins: [], radius: opts.radius ?? 1, minCount: 0, maxCount: 0 };
    }

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < len; i++) {
        const x = xData[i];
        const y = yData[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    }

    if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
        return { bins: [], radius: opts.radius ?? 1, minCount: 0, maxCount: 0 };
    }

    const gridSize = Math.max(4, Math.floor(opts.gridSize ?? 36));
    const radius = Number.isFinite(opts.radius) && (opts.radius ?? 0) > 0
        ? (opts.radius as number)
        : inferRadius(minX, maxX, minY, maxY, gridSize);

    const originX = minX;
    const originY = minY;
    const counts = new Map<string, { q: number; r: number; count: number }>();

    for (let i = 0; i < len; i++) {
        const x = xData[i];
        const y = yData[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

        const px = x - originX;
        const py = y - originY;
        const qf = (SQRT3 / 3 * px - py / 3) / radius;
        const rf = (2 / 3 * py) / radius;
        const rounded = roundAxial(qf, rf);
        const key = `${rounded.q},${rounded.r}`;
        const current = counts.get(key);
        if (current) {
            current.count += 1;
        } else {
            counts.set(key, { q: rounded.q, r: rounded.r, count: 1 });
        }
    }

    const minCountFilter = Math.max(1, Math.floor(opts.minCount ?? 1));
    const bins: HexbinBin[] = [];
    let minCount = Number.POSITIVE_INFINITY;
    let maxCount = Number.NEGATIVE_INFINITY;
    for (const entry of counts.values()) {
        if (entry.count < minCountFilter) continue;
        const cx = radius * SQRT3 * (entry.q + entry.r / 2) + originX;
        const cy = radius * 1.5 * entry.r + originY;
        bins.push({ x: cx, y: cy, count: entry.count });
        if (entry.count < minCount) minCount = entry.count;
        if (entry.count > maxCount) maxCount = entry.count;
    }

    bins.sort((a, b) => a.count - b.count);
    if (bins.length === 0) {
        return { bins: [], radius, minCount: 0, maxCount: 0 };
    }
    return { bins, radius, minCount, maxCount };
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function toHexColorRange(opts: HexbinOpts): { low: number[]; high: number[] } {
    return {
        low: parseHexbinColor(opts.lowColor, [0.8588, 0.9176, 0.9961, 1]),
        high: parseHexbinColor(opts.highColor, [0.1137, 0.3020, 0.8471, 1])
    };
}

export class HexbinPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Hexbin';

    axis: Axis;
    x: Observable<Float32Array>;
    y: Observable<Float32Array>;
    opts: HexbinOpts;

    private pipeline: GPURenderPipeline | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private instanceBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'HexbinInstances');
    private styleBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private instanceCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;
    private lastRadius = 1;
    private lastBins: HexbinBin[] = [];
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, x: NumericInput, y: NumericInput, opts: HexbinOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(toFloat32(x as NumericArray))) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(toFloat32(y as NumericArray))) as Observable<Float32Array>;
        this.opts = normalizeHexbinOpts(opts);
        this.name = this.opts.name ?? 'Hexbin';

        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<HexbinOpts>) {
        this.opts = normalizeHexbinOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.subscriptions.forEach((unsub) => unsub());
        this.subscriptions = [];
        this.instanceBuffer.destroy();
        this.vertexBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.pipeline = null;
        this.styleBindGroup = null;
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    update(device: GPUDevice, width = 800, height = 600, sampleCount = 1) {
        void width;
        void height;
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null;
        }
        this.updateResources(device);
    }

    private buildHexVertexBuffer(device: GPUDevice): GPUBuffer {
        const vertices: number[] = [];
        for (let i = 0; i < 6; i++) {
            const a0 = (Math.PI / 3) * i;
            const a1 = (Math.PI / 3) * (i + 1);
            vertices.push(
                0, 0,
                Math.cos(a0), Math.sin(a0),
                Math.cos(a1), Math.sin(a1)
            );
        }
        return createBuffer(device, new Float32Array(vertices), GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'Hexbin.VertexBuffer');
    }

    private updateResources(device: GPUDevice) {
        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);

            const styleLayout = createDebugBindGroupLayout(device, {
                label: 'Hexbin.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }
                ]
            }, 'Hexbin.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: HEXBIN_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Hexbin',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [
                        {
                            arrayStride: 8,
                            attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                        },
                        {
                            arrayStride: 32,
                            stepMode: 'instance',
                            attributes: [
                                { shaderLocation: 1, offset: 0, format: 'float32x2' },
                                { shaderLocation: 2, offset: 8, format: 'float32' },
                                { shaderLocation: 3, offset: 12, format: 'float32' },
                                { shaderLocation: 4, offset: 16, format: 'float32x4' }
                            ]
                        }
                    ]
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
            }, 'Hexbin');
        }

        if (!this.vertexBuffer) {
            this.vertexBuffer = this.buildHexVertexBuffer(device);
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Hexbin.StyleBuffer');
        }

        if (this.dirty) {
            const result = computeHexbinBins(this.x.get(), this.y.get(), this.opts);
            this.lastRadius = result.radius;
            this.lastBins = result.bins;
            this.instanceCount = result.bins.length;

            if (this.instanceCount > 0) {
                const hasExplicitRange = Array.isArray(this.opts.colorrange) && this.opts.colorrange.length >= 2;
                const rangeMin = this.opts.vmin ?? (hasExplicitRange ? this.opts.colorrange![0] : result.minCount);
                const rangeMax = this.opts.vmax ?? (hasExplicitRange ? this.opts.colorrange![1] : result.maxCount);
                this.colorRange = {
                    vmin: Number.isFinite(rangeMin) ? rangeMin : result.minCount,
                    vmax: Number.isFinite(rangeMax) ? rangeMax : result.maxCount
                };
                const denom = Math.max(1e-9, this.colorRange.vmax - this.colorRange.vmin);
                const { low, high } = toHexColorRange(this.opts);
                const lut = this.opts.colormap ? buildColormapLut(this.opts.colormap, 256) : null;
                const nanColor = parseHexbinColor(this.opts.nan_color, [0, 0, 0, 0]);
                const lowclipColor = parseHexbinColor(this.opts.lowclip, [low[0], low[1], low[2], low[3] ?? 1]);
                const highclipColor = parseHexbinColor(this.opts.highclip, [high[0], high[1], high[2], high[3] ?? 1]);
                const sampleLut = (t: number): [number, number, number, number] => {
                    if (!lut) {
                        return [
                            lerp(low[0], high[0], t),
                            lerp(low[1], high[1], t),
                            lerp(low[2], high[2], t),
                            lerp(low[3] ?? 1, high[3] ?? 1, t)
                        ];
                    }
                    const idx = Math.max(0, Math.min(255, Math.round(t * 255)));
                    const off = idx * 4;
                    return [lut[off] / 255, lut[off + 1] / 255, lut[off + 2] / 255, lut[off + 3] / 255];
                };
                const interleaved = new Float32Array(this.instanceCount * 8);
                for (let i = 0; i < this.instanceCount; i++) {
                    const bin = result.bins[i];
                    const raw = (bin.count - this.colorRange.vmin) / denom;
                    let mapped: [number, number, number, number];
                    if (!Number.isFinite(raw)) mapped = nanColor;
                    else if (raw < 0) mapped = this.opts.lowclip !== undefined ? lowclipColor : sampleLut(0);
                    else if (raw > 1) mapped = this.opts.highclip !== undefined ? highclipColor : sampleLut(1);
                    else mapped = sampleLut(raw);
                    const off = i * 8;
                    interleaved[off + 0] = bin.x;
                    interleaved[off + 1] = bin.y;
                    interleaved[off + 2] = result.radius;
                    interleaved[off + 3] = 0;
                    interleaved[off + 4] = mapped[0];
                    interleaved[off + 5] = mapped[1];
                    interleaved[off + 6] = mapped[2];
                    interleaved[off + 7] = mapped[3];
                }
                this.instanceBuffer.write(device, interleaved);
            } else {
                this.colorRange = { vmin: 0, vmax: 1 };
            }
            this.dirty = false;
        }

        const styleData = new Float32Array([
            this.opts.opacity ?? 0.9,
            this.opts.zOrder ?? 0,
            0,
            0
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);

        if (this.pipeline && this.styleBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Hexbin.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [{ binding: 0, resource: { buffer: this.styleBuffer } }]
            }, 'Hexbin.StyleBindGroup');
        }
    }

    compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        const instances = this.instanceBuffer.getBuffer();
        if (!this.pipeline || !this.styleBindGroup || !this.vertexBuffer || !instances || this.instanceCount === 0) return [];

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
            bindGroups: [viewBindGroup, this.styleBindGroup],
            vertexBuffers: [
                { slot: 0, buffer: this.vertexBuffer },
                { slot: 1, buffer: instances }
            ],
            vertexCount: 18,
            instanceCount: this.instanceCount
        }];
    }

    render(pass: GPURenderPassEncoder, canvasWidth: number, canvasHeight: number) {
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
            pass.setBindGroup(1, p.bindGroups[1]);
            pass.setVertexBuffer(0, p.vertexBuffers[0].buffer);
            pass.setVertexBuffer(1, p.vertexBuffers[1].buffer);
            pass.draw(p.vertexCount!, p.instanceCount!, 0, 0);
        }
    }

    getBounds() {
        if (this.opts.visible === false) return null;
        if (this.lastBins.length === 0) {
            const x = this.x.get();
            const y = this.y.get();
            if (x.length === 0 || y.length === 0) return null;
            let xmin = Infinity;
            let xmax = -Infinity;
            let ymin = Infinity;
            let ymax = -Infinity;
            const len = Math.min(x.length, y.length);
            for (let i = 0; i < len; i++) {
                xmin = Math.min(xmin, x[i]);
                xmax = Math.max(xmax, x[i]);
                ymin = Math.min(ymin, y[i]);
                ymax = Math.max(ymax, y[i]);
            }
            if (!Number.isFinite(xmin)) return null;
            return { xmin, xmax, ymin, ymax };
        }

        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        for (const bin of this.lastBins) {
            xmin = Math.min(xmin, bin.x - this.lastRadius);
            xmax = Math.max(xmax, bin.x + this.lastRadius);
            ymin = Math.min(ymin, bin.y - this.lastRadius);
            ymax = Math.max(ymax, bin.y + this.lastRadius);
        }
        if (!Number.isFinite(xmin)) return null;
        return { xmin, xmax, ymin, ymax };
    }

    getColorRange() {
        return {
            vmin: this.colorRange.vmin,
            vmax: this.colorRange.vmax,
            colormap: this.opts.colormap ?? null
        };
    }
}

export function hexbin(axis: Axis, x: NumericInput, y: NumericInput, opts?: HexbinOpts) {
    return new HexbinPlot(axis, x, y, opts);
}
