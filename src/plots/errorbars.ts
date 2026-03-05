import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createBuffer } from '../core/resources';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugRenderPipeline } from '../core/gpu_debug';
import { TRANSFORM_WGSL } from '../core/transform';
import { normalizeCommonPlotOpts } from './common_opts';

const ERRORBAR_WGSL = `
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

struct Screen {
    width: f32,
    height: f32,
}
@group(1) @binding(1) var<uniform> u_screen : Screen;

struct VertexOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
}

@vertex
fn vs_main(
    @location(0) local: vec2<f32>,
    @location(1) start: vec2<f32>,
    @location(2) end: vec2<f32>,
    @location(3) color: vec4<f32>,
    @location(4) seg_width: f32
) -> VertexOut {
    var out: VertexOut;

    let tx0 = transform_x(start.x, u_scales);
    let ty0 = transform_y(start.y, u_scales);
    let tx1 = transform_x(end.x, u_scales);
    let ty1 = transform_y(end.y, u_scales);

    let p0 = u_transform.mvp * vec4<f32>(tx0, ty0, 0.0, 1.0);
    let p1 = u_transform.mvp * vec4<f32>(tx1, ty1, 0.0, 1.0);

    let s0 = vec2<f32>(p0.x / p0.w, p0.y / p0.w) * vec2<f32>(u_screen.width, u_screen.height) * 0.5;
    let s1 = vec2<f32>(p1.x / p1.w, p1.y / p1.w) * vec2<f32>(u_screen.width, u_screen.height) * 0.5;

    let dirVec = s1 - s0;
    let len = length(dirVec);
    if (len < 1e-3) {
        out.position = vec4<f32>(0.0, 0.0, 0.0, 0.0);
        out.color = vec4<f32>(0.0);
        return out;
    }
    let dir = dirVec / len;
    let normal = vec2<f32>(-dir.y, dir.x);
    let along = local.x * len;
    let perp = local.y * 0.5 * max(0.5, seg_width);

    let p_screen = s0 + dir * along + normal * perp;
    let p_clip = p_screen / (vec2<f32>(u_screen.width, u_screen.height) * 0.5);
    let t = clamp(along / len, 0.0, 1.0);
    let w = mix(p0.w, p1.w, t);

    out.position = vec4<f32>(p_clip * w, u_style.depth * w, w);
    out.color = color;
    return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let outAlpha = in.color.a * u_style.opacity;
    return vec4<f32>(in.color.rgb * outAlpha, outAlpha);
}
`;

export interface ErrorbarOpts {
    name?: string;
    label?: string;
    color?: number[] | string | Color | Float32Array | Observable<Float32Array>;
    linewidth?: number;
    width?: number;
    whiskerWidth?: number;
    capWidth?: number;
    capSize?: number;
    capColor?: number[] | string | Color;
    xErr?: number | Float32Array;
    yErr?: number | Float32Array;
    xerr?: number | Float32Array;
    yerr?: number | Float32Array;
    orientation?: 'x' | 'y' | 'both';
    alpha?: number;
    opacity?: number;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeErrorbarOpts(opts: ErrorbarOpts = {}): ErrorbarOpts {
    const normalized: ErrorbarOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.linewidth !== undefined && opts.width === undefined) normalized.width = opts.linewidth;
    if (opts.xErr !== undefined && opts.xerr === undefined) normalized.xerr = opts.xErr;
    if (opts.yErr !== undefined && opts.yerr === undefined) normalized.yerr = opts.yErr;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    return normalized;
}

export class ErrorbarPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Errorbars';

    axis: Axis;
    x: Observable<Float32Array>;
    y: Observable<Float32Array>;
    xerr: Observable<Float32Array | number | null>;
    yerr: Observable<Float32Array | number | null>;
    colors: Observable<Float32Array | null>;
    opts: ErrorbarOpts;

    private pipeline: GPURenderPipeline | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private instanceBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'ErrorbarInstances');
    private styleBuffer: GPUBuffer | null = null;
    private screenBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private instanceCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;

    constructor(axis: Axis, x: any, y: any, opts: ErrorbarOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        const resolvedOpts = normalizeErrorbarOpts(opts);
        this.xerr = new Observable(resolvedOpts.xerr ?? null);
        this.yerr = new Observable(resolvedOpts.yerr ?? null);

        const c = resolvedOpts.color;
        const isGlobal = (typeof c === 'string') || (c instanceof Color) || (Array.isArray(c) && c.length <= 4) || (c === undefined);
        this.colors = (c && !isGlobal)
            ? (isObservable(c) ? c : new Observable(c)) as Observable<Float32Array | null>
            : new Observable<Float32Array | null>(null);

        this.opts = resolvedOpts;
        this.name = resolvedOpts.name ?? 'Errorbars';

        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.xerr.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.yerr.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.colors.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<ErrorbarOpts>) {
        const normalized = normalizeErrorbarOpts({ ...this.opts, ...opts });
        this.opts = normalized;
        this.name = this.opts.name ?? this.name;
        if (opts.xerr !== undefined || opts.xErr !== undefined) this.xerr.set(normalized.xerr ?? null);
        if (opts.yerr !== undefined || opts.yErr !== undefined) this.yerr.set(normalized.yerr ?? null);
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.subscriptions.forEach(unsub => unsub());
        this.subscriptions = [];
        this.instanceBuffer.destroy();
        this.vertexBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.screenBuffer?.destroy();
        this.pipeline = null;
        this.styleBindGroup = null;
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    update(device: GPUDevice, width = 800, height = 600, sampleCount = 1) {
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null;
        }
        this.updateResources(device, width, height);
    }

    private updateResources(device: GPUDevice, width: number, height: number) {
        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);

            const styleLayout = createDebugBindGroupLayout(device, {
                label: 'Errorbar.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }
                ]
            }, 'Errorbar.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: ERRORBAR_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Errorbars',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [
                        {
                            arrayStride: 8,
                            attributes: [
                                { shaderLocation: 0, offset: 0, format: 'float32x2' }
                            ]
                        },
                        {
                            arrayStride: 36,
                            stepMode: 'instance',
                            attributes: [
                                { shaderLocation: 1, offset: 0, format: 'float32x2' },
                                { shaderLocation: 2, offset: 8, format: 'float32x2' },
                                { shaderLocation: 3, offset: 16, format: 'float32x4' },
                                { shaderLocation: 4, offset: 32, format: 'float32' }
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
            }, 'Errorbars');
        }

        if (!this.vertexBuffer) {
            const verts = new Float32Array([
                0, -1,
                1, -1,
                0, 1,
                0, 1,
                1, -1,
                1, 1
            ]);
            this.vertexBuffer = createBuffer(device, verts, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'Errorbar.VertexBuffer');
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Errorbar.StyleBuffer');
        }
        if (!this.screenBuffer) {
            this.screenBuffer = createBuffer(device, new Float32Array(2), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Errorbar.ScreenBuffer');
        }

        if (this.dirty) {
            this.rebuildInstances();
            if (this.instanceCount > 0) {
                this.instanceBuffer.write(device, this.instanceData);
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
        device.queue.writeBuffer(this.screenBuffer, 0, new Float32Array([width, height]));

        if (this.pipeline && this.styleBuffer && this.screenBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Errorbar.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } },
                    { binding: 1, resource: { buffer: this.screenBuffer } }
                ]
            }, 'Errorbar.StyleBindGroup');
        }
    }

    private instanceData: Float32Array = new Float32Array();

    private rebuildInstances() {
        const x = this.x.get();
        const y = this.y.get();
        const xerr = this.xerr.get();
        const yerr = this.yerr.get();
        const colors = this.colors.get();
        const len = Math.min(x.length, y.length);
        if (len === 0) {
            this.instanceData = new Float32Array();
            this.instanceCount = 0;
            return;
        }

        const orientation = this.opts.orientation ?? 'both';
        const capSize = this.opts.capSize ?? 6;
        const whiskerWidth = this.opts.whiskerWidth ?? this.opts.width ?? 2;
        const capWidth = this.opts.capWidth ?? whiskerWidth;
        const globalColor = colors
            ? [0, 0, 0, 1]
            : Color.parse(this.opts.color || [0, 0, 0, 1] as any).toArray();
        const capColor = this.opts.capColor ? Color.parse(this.opts.capColor).toArray() : null;

        const segments: number[] = [];

        const getErr = (err: Float32Array | number | null, i: number) => {
            if (err == null) return 0;
            if (typeof err === 'number') return err;
            return err[i] ?? 0;
        };

        for (let i = 0; i < len; i++) {
            const xi = x[i];
            const yi = y[i];
            const xe = getErr(xerr, i);
            const ye = getErr(yerr, i);
            const c0 = colors ? colors[i * 4 + 0] : globalColor[0];
            const c1 = colors ? colors[i * 4 + 1] : globalColor[1];
            const c2 = colors ? colors[i * 4 + 2] : globalColor[2];
            const c3 = colors ? colors[i * 4 + 3] : globalColor[3];
            const cc0 = capColor ? capColor[0] : c0;
            const cc1 = capColor ? capColor[1] : c1;
            const cc2 = capColor ? capColor[2] : c2;
            const cc3 = capColor ? capColor[3] : c3;

            if (orientation === 'y' || orientation === 'both') {
                const y0 = yi - ye;
                const y1 = yi + ye;
                segments.push(xi, y0, xi, y1, c0, c1, c2, c3, whiskerWidth);
                segments.push(xi - capSize, y0, xi + capSize, y0, cc0, cc1, cc2, cc3, capWidth);
                segments.push(xi - capSize, y1, xi + capSize, y1, cc0, cc1, cc2, cc3, capWidth);
            }
            if (orientation === 'x' || orientation === 'both') {
                const x0 = xi - xe;
                const x1 = xi + xe;
                segments.push(x0, yi, x1, yi, c0, c1, c2, c3, whiskerWidth);
                segments.push(x0, yi - capSize, x0, yi + capSize, cc0, cc1, cc2, cc3, capWidth);
                segments.push(x1, yi - capSize, x1, yi + capSize, cc0, cc1, cc2, cc3, capWidth);
            }
        }

        this.instanceData = new Float32Array(segments);
        this.instanceCount = segments.length / 9;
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
        const y = this.y.get();
        if (x.length === 0 || y.length === 0) return null;
        let xmin = Infinity, xmax = -Infinity;
        let ymin = Infinity, ymax = -Infinity;
        for (let i = 0; i < x.length; i++) {
            if (x[i] < xmin) xmin = x[i];
            if (x[i] > xmax) xmax = x[i];
        }
        for (let i = 0; i < y.length; i++) {
            if (y[i] < ymin) ymin = y[i];
            if (y[i] > ymax) ymax = y[i];
        }
        if (xmin === Infinity) return null;
        return { xmin, xmax, ymin, ymax };
    }
}

export function errorbars(axis: Axis, x: any, y: any, opts?: ErrorbarOpts) {
    return new ErrorbarPlot(axis, x, y, opts);
}
