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
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';

const RUG_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    width: f32,
    opacity: f32,
    depth: f32,
    _pad0: f32,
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
    @location(3) color: vec4<f32>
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
    let perp = local.y * 0.5 * u_style.width;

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

export interface RugOpts {
    name?: string;
    label?: string;
    axis?: 'x' | 'y';
    orientation?: 'x' | 'y';
    side?: 'min' | 'max';
    lengthFraction?: number;
    tickLength?: number;
    offsetFraction?: number;
    offset?: number;
    jitter?: number;
    jitterSeed?: number;
    color?: number[] | string | Color | Float32Array;
    colorValues?: Float32Array | number[];
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    linewidth?: number;
    width?: number;
    alpha?: number;
    opacity?: number;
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

export function normalizeRugOpts(opts: RugOpts = {}): RugOpts {
    const normalized: RugOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.orientation !== undefined && opts.axis === undefined) normalized.axis = opts.orientation;
    if (opts.tickLength !== undefined && opts.lengthFraction === undefined) normalized.lengthFraction = opts.tickLength;
    if (opts.offset !== undefined && opts.offsetFraction === undefined) normalized.offsetFraction = opts.offset;
    if (opts.linewidth !== undefined && opts.width === undefined) normalized.width = opts.linewidth;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [v0, v1] = opts.colorrange;
        if (Number.isFinite(v0) && Number.isFinite(v1)) {
            if (opts.vmin === undefined) normalized.vmin = v0;
            if (opts.vmax === undefined) normalized.vmax = v1;
        }
    }
    return normalized;
}

export interface RugBuildOptions {
    axis: 'x' | 'y';
    side: 'min' | 'max';
    lengthFraction: number;
    offsetFraction?: number;
    jitter?: number;
    jitterSeed?: number;
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    color?: [number, number, number, number];
    colors?: Float32Array;
}

function deterministicUnit(seed: number, index: number): number {
    let x = (seed ^ (index * 374761393)) >>> 0;
    x ^= x >>> 13;
    x = Math.imul(x, 1274126177) >>> 0;
    x ^= x >>> 16;
    return x / 0xffffffff;
}

export function buildRugSegments(values: Float32Array, opts: RugBuildOptions): Float32Array {
    const axisKind = opts.axis;
    const side = opts.side;
    const frac = Math.max(1e-5, Math.min(1, opts.lengthFraction));
    const offsetFraction = opts.offsetFraction ?? 0;
    const jitter = Math.max(0, opts.jitter ?? 0);
    const jitterSeed = Math.floor(opts.jitterSeed ?? 1337);
    const xSpan = Math.max(1e-12, opts.xmax - opts.xmin);
    const ySpan = Math.max(1e-12, opts.ymax - opts.ymin);
    const color = opts.color ?? [0, 0, 0, 1];
    const colors = opts.colors ?? null;

    let anchor0 = 0;
    let anchor1 = 0;
    if (axisKind === 'x') {
        const len = ySpan * frac;
        const off = ySpan * offsetFraction;
        if (side === 'max') {
            anchor1 = opts.ymax - off;
            anchor0 = anchor1 - len;
        } else {
            anchor0 = opts.ymin + off;
            anchor1 = anchor0 + len;
        }
    } else {
        const len = xSpan * frac;
        const off = xSpan * offsetFraction;
        if (side === 'max') {
            anchor1 = opts.xmax - off;
            anchor0 = anchor1 - len;
        } else {
            anchor0 = opts.xmin + off;
            anchor1 = anchor0 + len;
        }
    }

    const segments: number[] = [];
    let finiteIndex = 0;
    for (let i = 0; i < values.length; i++) {
        const v = values[i];
        if (!Number.isFinite(v)) continue;
        const jitterUnit = deterministicUnit(jitterSeed, finiteIndex++) * 2 - 1;
        const jitterOffset = axisKind === 'x'
            ? jitterUnit * jitter * xSpan
            : jitterUnit * jitter * ySpan;
        const c0 = colors && colors.length >= finiteIndex * 4 ? colors[(finiteIndex - 1) * 4 + 0] : color[0];
        const c1 = colors && colors.length >= finiteIndex * 4 ? colors[(finiteIndex - 1) * 4 + 1] : color[1];
        const c2 = colors && colors.length >= finiteIndex * 4 ? colors[(finiteIndex - 1) * 4 + 2] : color[2];
        const c3 = colors && colors.length >= finiteIndex * 4 ? colors[(finiteIndex - 1) * 4 + 3] : color[3];
        if (axisKind === 'x') {
            const vv = v + jitterOffset;
            segments.push(vv, anchor0, vv, anchor1, c0, c1, c2, c3);
        } else {
            const vv = v + jitterOffset;
            segments.push(anchor0, vv, anchor1, vv, c0, c1, c2, c3);
        }
    }

    return new Float32Array(segments);
}

export class RugPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    public name: string = 'Rug';

    axis: Axis;
    values: Observable<Float32Array>;
    opts: RugOpts;

    private pipeline: GPURenderPipeline | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private instanceBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'RugInstances');
    private styleBuffer: GPUBuffer | null = null;
    private screenBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private instanceCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;
    private lastGeometryKey = '';
    private colorMode: 'none' | 'rgba' | 'scalar' = 'none';
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: RugOpts = {}) {
        this.axis = axis;
        this.values = (isObservable(values) ? values : new Observable(values)) as Observable<Float32Array>;
        this.opts = normalizeRugOpts(opts);
        this.name = this.opts.name ?? 'Rug';

        this.subscriptions.push(
            this.values.subscribe(() => {
                this.dirty = true;
                this.axis.onRequestRender?.();
            })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<RugOpts>) {
        this.opts = normalizeRugOpts({ ...this.opts, ...opts });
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
        this.screenBuffer?.destroy();
        this.pipeline = null;
        this.styleBindGroup = null;
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    update(device: GPUDevice, width = 800, height = 600, sampleCount = 1): void {
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null;
        }
        this.updateResources(device, width, height);
    }

    private updateResources(device: GPUDevice, width: number, height: number): void {
        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);

            const styleLayout = createDebugBindGroupLayout(device, {
                label: 'Rug.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }
                ]
            }, 'Rug.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: RUG_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Rug',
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
            }, 'Rug');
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
            this.vertexBuffer = createBuffer(device, verts, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'Rug.VertexBuffer');
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Rug.StyleBuffer');
        }
        if (!this.screenBuffer) {
            this.screenBuffer = createBuffer(device, new Float32Array(2), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Rug.ScreenBuffer');
        }

        const geometryKey = this.computeGeometryKey();
        if (this.dirty || geometryKey !== this.lastGeometryKey) {
            this.lastGeometryKey = geometryKey;
            this.rebuildInstances();
            if (this.instanceCount > 0) {
                this.instanceBuffer.write(device, this.instanceData);
            }
            this.dirty = false;
        }

        const widthPx = this.opts.width ?? this.opts.linewidth ?? 1.5;
        const opacity = this.opts.opacity ?? this.opts.alpha ?? 0.85;
        const styleData = new Float32Array([widthPx, opacity, this.opts.zOrder ?? 0.0, 0]);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);
        device.queue.writeBuffer(this.screenBuffer, 0, new Float32Array([width, height]));

        if (this.pipeline && this.styleBuffer && this.screenBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Rug.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } },
                    { binding: 1, resource: { buffer: this.screenBuffer } }
                ]
            }, 'Rug.StyleBindGroup');
        }
    }

    private instanceData: Float32Array = new Float32Array();

    private rebuildInstances(): void {
        const values = this.values.get();
        if (!values || values.length === 0) {
            this.instanceData = new Float32Array();
            this.instanceCount = 0;
            this.colorMode = 'none';
            return;
        }

        const axisKind = this.opts.axis ?? this.opts.orientation ?? 'x';
        const side = this.opts.side ?? 'min';
        const lengthFraction = this.opts.lengthFraction ?? this.opts.tickLength ?? 0.04;
        const color = this.parseColorLike(
            this.opts.color instanceof Float32Array ? undefined : (this.opts.color as any),
            [0, 0, 0, 0.9]
        );
        const colors = this.resolvePerSampleColors(values);

        const xLimits = this.resolveAxisLimits('x');
        const yLimits = this.resolveAxisLimits('y');
        this.instanceData = buildRugSegments(values, {
            axis: axisKind,
            side,
            lengthFraction,
            offsetFraction: this.opts.offsetFraction ?? this.opts.offset ?? 0,
            jitter: this.opts.jitter ?? 0,
            jitterSeed: this.opts.jitterSeed,
            xmin: xLimits.min,
            xmax: xLimits.max,
            ymin: yLimits.min,
            ymax: yLimits.max,
            color,
            colors: colors ?? undefined
        });
        this.instanceCount = this.instanceData.length / 8;
    }

    private resolveAxisLimits(axisKind: 'x' | 'y'): { min: number; max: number } {
        const binding = axisKind === 'x'
            ? (this.opts.xAxis ?? 'primary')
            : (this.opts.yAxis ?? 'primary');
        if (binding === 'secondary') {
            const secondary = this.axis.model.getSecondaryLimits();
            return axisKind === 'x'
                ? { min: secondary.xmin, max: secondary.xmax }
                : { min: secondary.ymin, max: secondary.ymax };
        }
        if (axisKind === 'x') {
            return { min: this.axis.limits.xmin.get(), max: this.axis.limits.xmax.get() };
        }
        return { min: this.axis.limits.ymin.get(), max: this.axis.limits.ymax.get() };
    }

    private computeGeometryKey(): string {
        const axisKind = this.opts.axis ?? this.opts.orientation ?? 'x';
        const side = this.opts.side ?? 'min';
        const lengthFraction = this.opts.lengthFraction ?? this.opts.tickLength ?? 0.04;
        const offsetFraction = this.opts.offsetFraction ?? this.opts.offset ?? 0;
        const jitter = this.opts.jitter ?? 0;
        const x = this.resolveAxisLimits('x');
        const y = this.resolveAxisLimits('y');
        return [
            axisKind,
            side,
            lengthFraction,
            offsetFraction,
            jitter,
            x.min,
            x.max,
            y.min,
            y.max,
            this.values.get().length,
            this.colorInputLength()
        ].join('|');
    }

    private colorInputLength(): number {
        const c = this.opts.color;
        if (c instanceof Float32Array) return c.length;
        if (Array.isArray(this.opts.colorValues)) return this.opts.colorValues.length;
        if (this.opts.colorValues instanceof Float32Array) return this.opts.colorValues.length;
        return 0;
    }

    private parseColorLike(color: number[] | string | Color | undefined, fallback: [number, number, number, number]): [number, number, number, number] {
        if (color === undefined) return fallback;
        if (color instanceof Color) return color.toArray() as [number, number, number, number];
        return parseColorToRgba(color as number[] | string);
    }

    private resolvePerSampleColors(values: Float32Array): Float32Array | null {
        const count = values.length;
        if (count <= 0) {
            this.colorMode = 'none';
            return null;
        }

        const colorInput = this.opts.color instanceof Float32Array
            ? this.opts.color
            : (this.opts.colorValues instanceof Float32Array
                ? this.opts.colorValues
                : (Array.isArray(this.opts.colorValues) ? new Float32Array(this.opts.colorValues) : null));

        if (!colorInput) {
            this.colorMode = 'none';
            return null;
        }

        if (colorInput.length >= count * 4 && colorInput.length % 4 === 0) {
            this.colorMode = 'rgba';
            return colorInput;
        }

        if (colorInput.length >= count) {
            this.colorMode = 'scalar';
            const range = this.resolveScalarRange(colorInput, count);
            this.colorRange = range;
            const lut = buildColormapLut(this.opts.colormap ?? 'viridis', 256);
            const out = new Float32Array(count * 4);
            for (let i = 0; i < count; i++) {
                const c = this.mapScalarColor(colorInput[i], range, lut);
                out[i * 4 + 0] = c[0];
                out[i * 4 + 1] = c[1];
                out[i * 4 + 2] = c[2];
                out[i * 4 + 3] = c[3];
            }
            return out;
        }

        this.colorMode = 'none';
        return null;
    }

    private resolveScalarRange(data: Float32Array, count: number): { vmin: number; vmax: number } {
        let vmin = Number.isFinite(this.opts.vmin) ? (this.opts.vmin as number) : NaN;
        let vmax = Number.isFinite(this.opts.vmax) ? (this.opts.vmax as number) : NaN;
        if (Array.isArray(this.opts.colorrange) && this.opts.colorrange.length >= 2) {
            const [a, b] = this.opts.colorrange;
            if (Number.isFinite(a) && Number.isFinite(b)) {
                vmin = a;
                vmax = b;
            }
        }
        if (!Number.isFinite(vmin) || !Number.isFinite(vmax)) {
            let lo = Infinity;
            let hi = -Infinity;
            const n = Math.min(count, data.length);
            for (let i = 0; i < n; i++) {
                const v = data[i];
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
        if (vmax === vmin) vmax = vmin + 1;
        return { vmin, vmax };
    }

    private mapScalarColor(value: number, range: { vmin: number; vmax: number }, lut: Uint8Array): [number, number, number, number] {
        const nanColor = this.parseColorLike(this.opts.nan_color, [0, 0, 0, 0]);
        if (!Number.isFinite(value)) return nanColor;
        const denom = Math.max(1e-6, range.vmax - range.vmin);
        const raw = (value - range.vmin) / denom;
        if (raw < 0) {
            if (this.opts.lowclip !== undefined) return this.parseColorLike(this.opts.lowclip, [0, 0, 0, 1]);
            return [lut[0] / 255, lut[1] / 255, lut[2] / 255, lut[3] / 255];
        }
        if (raw > 1) {
            if (this.opts.highclip !== undefined) return this.parseColorLike(this.opts.highclip, [1, 1, 1, 1]);
            const i = 255 * 4;
            return [lut[i] / 255, lut[i + 1] / 255, lut[i + 2] / 255, lut[i + 3] / 255];
        }
        const idx = Math.max(0, Math.min(255, Math.round(raw * 255))) * 4;
        return [lut[idx] / 255, lut[idx + 1] / 255, lut[idx + 2] / 255, lut[idx + 3] / 255];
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
            vertexCount: 6,
            instanceCount: this.instanceCount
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
            pass.setBindGroup(1, p.bindGroups[1]);
            pass.setVertexBuffer(0, p.vertexBuffers[0].buffer);
            pass.setVertexBuffer(1, p.vertexBuffers[1].buffer);
            pass.draw(p.vertexCount!, p.instanceCount!, 0, 0);
        }
    }

    // Rug marks should not influence autoscale ranges.
    getBounds() {
        return null;
    }
}

export function rug(axis: Axis, values: Float32Array | Observable<Float32Array>, opts?: RugOpts) {
    return new RugPlot(axis, values, opts);
}
