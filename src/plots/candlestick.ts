import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createBuffer } from '../core/resources';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugRenderPipeline } from '../core/gpu_debug';
import { TRANSFORM_WGSL } from '../core/transform';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { normalizeCommonPlotOpts } from './common_opts';

const CANDLE_WGSL = `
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
    @location(1) origin: vec2<f32>,
    @location(2) size: vec2<f32>,
    @location(3) color: vec4<f32>
) -> VertexOut {
    var out: VertexOut;
    let pos = origin + local * size;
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

export interface CandlestickOpts {
    name?: string;
    label?: string;
    width?: number;
    wickWidth?: number;
    upcolor?: number[] | string | Color;
    upColor?: number[] | string | Color;
    downcolor?: number[] | string | Color;
    downColor?: number[] | string | Color;
    wickcolor?: number[] | string | Color;
    wickColor?: number[] | string | Color;
    minBodyHeight?: number;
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

export function normalizeCandlestickOpts(opts: CandlestickOpts = {}): CandlestickOpts {
    const normalized: CandlestickOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.upcolor !== undefined && opts.upColor === undefined) normalized.upColor = opts.upcolor;
    if (opts.downcolor !== undefined && opts.downColor === undefined) normalized.downColor = opts.downcolor;
    if (opts.wickcolor !== undefined && opts.wickColor === undefined) normalized.wickColor = opts.wickcolor;
    return normalized;
}

export interface CandlestickGeometry {
    instanceData: Float32Array;
    instanceCount: number;
}

function resolveArray(input: Float32Array | number[]): Float32Array {
    return input instanceof Float32Array ? input : new Float32Array(input);
}

export function buildCandlestickGeometry(
    x: Float32Array,
    open: Float32Array,
    high: Float32Array,
    low: Float32Array,
    close: Float32Array,
    opts: CandlestickOpts = {}
): CandlestickGeometry {
    const normalizedOpts = normalizeCandlestickOpts(opts);
    const len = Math.min(x.length, open.length, high.length, low.length, close.length);
    if (len === 0) {
        return { instanceData: new Float32Array(0), instanceCount: 0 };
    }

    const bodyWidth = Math.max(1e-6, normalizedOpts.width ?? 0.6);
    const wickWidth = Math.max(1e-6, normalizedOpts.wickWidth ?? bodyWidth * 0.2);
    const minBodyHeight = Math.max(0, normalizedOpts.minBodyHeight ?? 1e-6);

    const upColor = Color.parse(normalizedOpts.upColor ?? [0.11, 0.63, 0.33, 1]).toArray();
    const downColor = Color.parse(normalizedOpts.downColor ?? [0.85, 0.21, 0.2, 1]).toArray();
    const wickColor = normalizedOpts.wickColor ? Color.parse(normalizedOpts.wickColor).toArray() : null;

    const data: number[] = [];
    for (let i = 0; i < len; i++) {
        const xi = x[i];
        const oi = open[i];
        const hi = high[i];
        const li = low[i];
        const ci = close[i];

        if (![xi, oi, hi, li, ci].every(Number.isFinite)) continue;

        const top = Math.max(oi, ci);
        const bottom = Math.min(oi, ci);
        const bodyHeight = Math.max(minBodyHeight, top - bottom);
        const wickLow = Math.min(li, hi);
        const wickHigh = Math.max(li, hi);
        const wickHeight = Math.max(minBodyHeight, wickHigh - wickLow);

        const rising = ci >= oi;
        const bodyColor = rising ? upColor : downColor;
        const wickCol = wickColor ?? bodyColor;

        // Wick rectangle.
        data.push(
            xi - wickWidth * 0.5,
            wickLow,
            wickWidth,
            wickHeight,
            wickCol[0],
            wickCol[1],
            wickCol[2],
            wickCol[3]
        );

        // Body rectangle.
        data.push(
            xi - bodyWidth * 0.5,
            bottom,
            bodyWidth,
            bodyHeight,
            bodyColor[0],
            bodyColor[1],
            bodyColor[2],
            bodyColor[3]
        );
    }

    return {
        instanceData: new Float32Array(data),
        instanceCount: Math.floor(data.length / 8)
    };
}

export class CandlestickPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Candlestick';

    axis: Axis;
    x: Observable<Float32Array>;
    open: Observable<Float32Array>;
    high: Observable<Float32Array>;
    low: Observable<Float32Array>;
    close: Observable<Float32Array>;
    opts: CandlestickOpts;

    private pipeline: GPURenderPipeline | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private instanceBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'CandlestickInstances');
    private styleBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private instanceCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;

    constructor(axis: Axis, x: any, open: any, high: any, low: any, close: any, opts: CandlestickOpts = {}) {
        this.axis = axis;
        const resolvedOpts = normalizeCandlestickOpts(opts);
        this.x = (isObservable(x) ? x : new Observable(resolveArray(x))) as Observable<Float32Array>;
        this.open = (isObservable(open) ? open : new Observable(resolveArray(open))) as Observable<Float32Array>;
        this.high = (isObservable(high) ? high : new Observable(resolveArray(high))) as Observable<Float32Array>;
        this.low = (isObservable(low) ? low : new Observable(resolveArray(low))) as Observable<Float32Array>;
        this.close = (isObservable(close) ? close : new Observable(resolveArray(close))) as Observable<Float32Array>;
        this.opts = resolvedOpts;
        this.name = resolvedOpts.name ?? 'Candlestick';

        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.open.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.high.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.low.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.close.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<CandlestickOpts>) {
        this.opts = normalizeCandlestickOpts({ ...this.opts, ...opts });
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

    private updateResources(device: GPUDevice) {
        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);
            const styleLayout = createDebugBindGroupLayout(device, {
                label: 'Candlestick.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }
                ]
            }, 'Candlestick.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: CANDLE_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Candlestick',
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
                                { shaderLocation: 2, offset: 8, format: 'float32x2' },
                                { shaderLocation: 3, offset: 16, format: 'float32x4' }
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
            }, 'Candlestick');
        }

        if (!this.vertexBuffer) {
            const verts = new Float32Array([
                0, 0,
                1, 0,
                0, 1,
                0, 1,
                1, 0,
                1, 1
            ]);
            this.vertexBuffer = createBuffer(device, verts, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'Candlestick.VertexBuffer');
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Candlestick.StyleBuffer');
        }

        if (this.dirty) {
            const geometry = buildCandlestickGeometry(
                this.x.get(),
                this.open.get(),
                this.high.get(),
                this.low.get(),
                this.close.get(),
                this.opts
            );
            this.instanceCount = geometry.instanceCount;
            if (this.instanceCount > 0) {
                this.instanceBuffer.write(device, geometry.instanceData);
            }
            this.dirty = false;
        }

        const opacity = this.opts.opacity ?? 1.0;
        const styleData = new Float32Array([
            opacity,
            this.opts.zOrder ?? 0,
            0,
            0
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);

        if (this.pipeline && this.styleBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Candlestick.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [{ binding: 0, resource: { buffer: this.styleBuffer } }]
            }, 'Candlestick.StyleBindGroup');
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
            vertexCount: 6,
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
        const x = this.x.get();
        const high = this.high.get();
        const low = this.low.get();
        if (x.length === 0 || high.length === 0 || low.length === 0) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        const halfW = Math.max(1e-6, this.opts.width ?? 0.6) * 0.5;
        const len = Math.min(x.length, high.length, low.length);
        for (let i = 0; i < len; i++) {
            xmin = Math.min(xmin, x[i] - halfW);
            xmax = Math.max(xmax, x[i] + halfW);
            ymin = Math.min(ymin, low[i], high[i]);
            ymax = Math.max(ymax, low[i], high[i]);
        }
        if (!Number.isFinite(xmin)) return null;
        return { xmin, xmax, ymin, ymax };
    }
}

export function candlestick(axis: Axis, x: any, open: any, high: any, low: any, close: any, opts?: CandlestickOpts) {
    return new CandlestickPlot(axis, x, open, high, low, close, opts);
}
