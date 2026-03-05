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

const QUIVER_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    shaftWidth: f32,
    headWidth: f32,
    headLength: f32,
    opacity: f32,
    depth: f32,
    _pad0: f32,
    _pad1: f32,
    _pad2: f32,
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
    @location(1) kind: f32,
    @location(2) start: vec2<f32>,
    @location(3) end: vec2<f32>,
    @location(4) color: vec4<f32>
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
    let headLen = min(u_style.headLength, len);
    let shaftLen = max(0.0, len - headLen);

    let along = select(local.x * shaftLen, shaftLen + local.x * headLen, kind > 0.5);
    let perp = select(local.y * 0.5 * u_style.shaftWidth, local.y * 0.5 * u_style.headWidth, kind > 0.5);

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

export interface QuiverOpts {
    name?: string;
    label?: string;
    color?: number[] | string | Color | Float32Array | Observable<Float32Array>;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    colorByMagnitude?: boolean;
    linewidth?: number;
    width?: number;
    headWidth?: number;
    headLength?: number;
    scale?: number;
    scaleUnits?: 'data' | 'normalized';
    normalize?: boolean;
    minLength?: number;
    maxLength?: number;
    alpha?: number;
    opacity?: number;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

function parseQuiverColor(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

type QuiverColorMode = 'global' | 'rgba' | 'scalar';

export function normalizeQuiverOpts(opts: QuiverOpts = {}): QuiverOpts {
    const normalized: QuiverOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.linewidth !== undefined && opts.width === undefined) normalized.width = opts.linewidth;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    if (opts.scaleUnits === 'normalized' && opts.normalize === undefined) normalized.normalize = true;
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

export class QuiverPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Quiver';

    axis: Axis;
    x: Observable<Float32Array>;
    y: Observable<Float32Array>;
    u: Observable<Float32Array>;
    v: Observable<Float32Array>;
    colors: Observable<Float32Array | null>;
    opts: QuiverOpts;

    private pipeline: GPURenderPipeline | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private instanceBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'QuiverInstances');
    private styleBuffer: GPUBuffer | null = null;
    private screenBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private instanceCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;
    private colorMode: QuiverColorMode = 'global';
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, x: any, y: any, u: any, v: any, opts: QuiverOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        this.u = (isObservable(u) ? u : new Observable(u)) as Observable<Float32Array>;
        this.v = (isObservable(v) ? v : new Observable(v)) as Observable<Float32Array>;

        const resolvedOpts = normalizeQuiverOpts(opts);
        const c = resolvedOpts.color;
        const isGlobal = (typeof c === 'string') || (c instanceof Color) || (Array.isArray(c) && c.length <= 4) || (c === undefined);
        this.colors = (c && !isGlobal)
            ? (isObservable(c) ? c : new Observable(c)) as Observable<Float32Array | null>
            : new Observable<Float32Array | null>(null);

        this.opts = resolvedOpts;
        this.name = resolvedOpts.name ?? 'Quiver';

        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.u.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.v.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.colors.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<QuiverOpts>) {
        this.opts = normalizeQuiverOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        if (opts.color !== undefined && !isObservable(opts.color)) {
            const c = this.opts.color;
            const isGlobal = (typeof c === 'string') || (c instanceof Color) || (Array.isArray(c) && c.length <= 4) || (c === undefined);
            this.colors.set(isGlobal ? null : new Float32Array(c as any));
        }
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
                label: 'Quiver.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }
                ]
            }, 'Quiver.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: QUIVER_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Quiver',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [
                        {
                            arrayStride: 12,
                            attributes: [
                                { shaderLocation: 0, offset: 0, format: 'float32x2' },
                                { shaderLocation: 1, offset: 8, format: 'float32' }
                            ]
                        },
                        {
                            arrayStride: 32,
                            stepMode: 'instance',
                            attributes: [
                                { shaderLocation: 2, offset: 0, format: 'float32x2' },
                                { shaderLocation: 3, offset: 8, format: 'float32x2' },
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
            }, 'Quiver');
        }

        if (!this.vertexBuffer) {
            const verts = new Float32Array([
                // shaft (kind = 0)
                0, -1, 0,
                1, -1, 0,
                0, 1, 0,
                0, 1, 0,
                1, -1, 0,
                1, 1, 0,
                // head (kind = 1)
                0, -1, 1,
                0, 1, 1,
                1, 0, 1
            ]);
            this.vertexBuffer = createBuffer(device, verts, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'Quiver.VertexBuffer');
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(8), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Quiver.StyleBuffer');
        }
        if (!this.screenBuffer) {
            this.screenBuffer = createBuffer(device, new Float32Array(2), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Quiver.ScreenBuffer');
        }

        if (this.dirty) {
            this.rebuildInstances();
            if (this.instanceCount > 0) {
                this.instanceBuffer.write(device, this.instanceData);
            }
            this.dirty = false;
        }

        const shaftWidth = this.opts.width ?? 2;
        const headWidth = this.opts.headWidth ?? (shaftWidth * 3);
        const headLength = this.opts.headLength ?? Math.max(6, shaftWidth * 3);
        const opacity = this.opts.opacity ?? 1.0;
        const styleData = new Float32Array([
            shaftWidth,
            headWidth,
            headLength,
            opacity,
            this.opts.zOrder ?? 0,
            0,
            0,
            0
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);
        device.queue.writeBuffer(this.screenBuffer, 0, new Float32Array([width, height]));

        if (this.pipeline && this.styleBuffer && this.screenBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Quiver.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } },
                    { binding: 1, resource: { buffer: this.screenBuffer } }
                ]
            }, 'Quiver.StyleBindGroup');
        }
    }

    private instanceData: Float32Array = new Float32Array();

    private rebuildInstances() {
        const x = this.x.get();
        const y = this.y.get();
        const u = this.u.get();
        const v = this.v.get();
        const colors = this.colors.get();
        const len = Math.min(x.length, y.length, u.length, v.length);
        if (len === 0) {
            this.instanceData = new Float32Array();
            this.instanceCount = 0;
            return;
        }

        const scale = this.opts.scale ?? 1.0;
        const normalize = this.opts.normalize ?? false;
        const minLength = this.opts.minLength ?? 0;
        const maxLength = this.opts.maxLength ?? Infinity;
        const globalColor = parseQuiverColor(this.opts.color as any, [0, 0, 0, 1]);

        const magnitude = new Float32Array(len);
        for (let i = 0; i < len; i++) {
            magnitude[i] = Math.hypot(u[i], v[i]);
        }

        let colorMode: QuiverColorMode = 'global';
        if (colors && colors.length >= len * 4) colorMode = 'rgba';
        else if (colors && colors.length >= len) colorMode = 'scalar';
        else if (this.opts.colorByMagnitude === true) colorMode = 'scalar';
        this.colorMode = colorMode;

        const scalarInput = colorMode === 'scalar'
            ? ((colors && colors.length >= len) ? colors : magnitude)
            : null;

        let vmin = this.opts.vmin ?? Infinity;
        let vmax = this.opts.vmax ?? -Infinity;
        if (scalarInput) {
            if (Array.isArray(this.opts.colorrange) && this.opts.colorrange.length >= 2) {
                const [cmin, cmax] = this.opts.colorrange;
                if (Number.isFinite(cmin)) vmin = cmin;
                if (Number.isFinite(cmax)) vmax = cmax;
            }
            if (this.opts.vmin === undefined || this.opts.vmax === undefined) {
                for (let i = 0; i < len; i++) {
                    const sv = scalarInput[i];
                    if (!Number.isFinite(sv)) continue;
                    if (this.opts.vmin === undefined && sv < vmin) vmin = sv;
                    if (this.opts.vmax === undefined && sv > vmax) vmax = sv;
                }
            }
            if (!Number.isFinite(vmin) || !Number.isFinite(vmax) || vmin === vmax) {
                vmin = 0;
                vmax = 1;
            }
            this.colorRange = { vmin, vmax };
        }

        const nanColor = parseQuiverColor(this.opts.nan_color, [0, 0, 0, 0]);
        const lowclipColor = parseQuiverColor(this.opts.lowclip, [0, 0, 0, 1]);
        const highclipColor = parseQuiverColor(this.opts.highclip, [1, 1, 1, 1]);
        const lut = scalarInput ? buildColormapLut(this.opts.colormap ?? 'viridis', 256) : null;
        const scalarDenom = Math.max(1e-9, vmax - vmin);
        const sampleLut = (t: number): [number, number, number, number] => {
            if (!lut) return [0, 0, 0, 1];
            const idx = Math.max(0, Math.min(255, Math.round(t * 255)));
            const off = idx * 4;
            return [lut[off] / 255, lut[off + 1] / 255, lut[off + 2] / 255, lut[off + 3] / 255];
        };

        const data: number[] = [];
        for (let i = 0; i < len; i++) {
            let vx = u[i];
            let vy = v[i];
            let mag = Math.hypot(vx, vy);
            if (!isFinite(mag) || mag <= 0) continue;
            if (normalize) {
                vx /= mag;
                vy /= mag;
                mag = 1;
            }
            let length = mag * scale;
            if (length < minLength) continue;
            if (length > maxLength) {
                const s = maxLength / length;
                vx *= s;
                vy *= s;
                length = maxLength;
            }
            const x0 = x[i];
            const y0 = y[i];
            const x1 = x0 + vx * scale;
            const y1 = y0 + vy * scale;

            let c0 = globalColor[0];
            let c1 = globalColor[1];
            let c2 = globalColor[2];
            let c3 = globalColor[3];
            if (colorMode === 'rgba' && colors) {
                c0 = colors[i * 4 + 0];
                c1 = colors[i * 4 + 1];
                c2 = colors[i * 4 + 2];
                c3 = colors[i * 4 + 3];
            } else if (scalarInput && colorMode === 'scalar') {
                const sv = scalarInput[i];
                if (!Number.isFinite(sv)) {
                    [c0, c1, c2, c3] = nanColor;
                } else {
                    const raw = (sv - vmin) / scalarDenom;
                    if (raw < 0) {
                        [c0, c1, c2, c3] = this.opts.lowclip !== undefined ? lowclipColor : sampleLut(0);
                    } else if (raw > 1) {
                        [c0, c1, c2, c3] = this.opts.highclip !== undefined ? highclipColor : sampleLut(1);
                    } else {
                        [c0, c1, c2, c3] = sampleLut(raw);
                    }
                }
            }

            data.push(
                x0, y0,
                x1, y1,
                c0, c1, c2, c3
            );
        }

        this.instanceData = new Float32Array(data);
        this.instanceCount = data.length / 8;
    }

    getColorRange() {
        if (this.colorMode !== 'scalar') return null;
        return {
            vmin: this.colorRange.vmin,
            vmax: this.colorRange.vmax,
            colormap: this.opts.colormap ?? 'viridis'
        };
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
            vertexCount: 9,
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

export function quiver(axis: Axis, x: any, y: any, u: any, v: any, opts?: QuiverOpts) {
    return new QuiverPlot(axis, x, y, u, v, opts);
}
