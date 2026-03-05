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
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';

const BAR_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    opacity: f32,
    depth: f32,
    edge_width: f32,
    hatch_mode: f32,
    hatch_spacing: f32,
    _pad0: f32,
    _pad1: f32,
    _pad2: f32,
    edge_color: vec4<f32>,
    hatch_color: vec4<f32>,
}
@group(1) @binding(0) var<uniform> u_style : Style;

struct VertexOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
    @location(1) local: vec2<f32>,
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
    out.local = local;
    return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    var c = in.color;
    if (u_style.edge_width > 0.0) {
        let edgeDist = min(min(in.local.x, 1.0 - in.local.x), min(in.local.y, 1.0 - in.local.y));
        if (edgeDist < u_style.edge_width) {
            c = u_style.edge_color;
        }
    }
    if (u_style.hatch_mode > 0.5) {
        let spacing = max(0.02, u_style.hatch_spacing);
        let phase = fract((in.local.x + in.local.y) / spacing);
        if (phase < 0.35) {
            c = mix(c, u_style.hatch_color, clamp(u_style.hatch_color.a, 0.0, 1.0));
        }
    }
    let outAlpha = c.a * u_style.opacity;
    return vec4<f32>(c.rgb * outAlpha, outAlpha);
}
`;

export interface BarOpts {
    name?: string;
    label?: string;
    fillcolor?: number[] | string | Color | Float32Array | Observable<Float32Array>;
    color?: number[] | string | Color | Float32Array | Observable<Float32Array>;
    edgecolor?: number[] | string | Color;
    edgewidth?: number;
    hatch?: 'none' | '/' | 'diag';
    hatchcolor?: number[] | string | Color;
    hatchspacing?: number;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    alpha?: number;
    width?: number; // data units
    base?: number;
    orientation?: 'vertical' | 'horizontal';
    categories?: string[];
    opacity?: number;
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    tooltipFormatter?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeBarOpts(opts: BarOpts = {}): BarOpts {
    const normalized: BarOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.fillcolor !== undefined && opts.color === undefined) normalized.color = opts.fillcolor;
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
    if ((opts.vmin !== undefined || opts.vmax !== undefined) && normalized.colorrange === undefined) {
        normalized.colorrange = [opts.vmin ?? 0, opts.vmax ?? 1];
    }
    return normalized;
}

type BarColorMode = 'none' | 'rgba' | 'scalar';

function isGlobalBarColorInput(c: BarOpts['color']): boolean {
    return (typeof c === 'string')
        || (c instanceof Color)
        || (Array.isArray(c) && c.length <= 4)
        || (c === undefined);
}

function parseBarColorLike(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

export class BarPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Bars';

    axis: Axis;
    x: Observable<Float32Array>;
    y: Observable<Float32Array>;
    colors: Observable<Float32Array | null>;
    opts: BarOpts;

    private pipeline: GPURenderPipeline | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private instanceBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'BarInstances');
    private styleBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private instanceCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;
    private colorMode: BarColorMode = 'none';
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, x: any, y: any, opts: BarOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        const resolvedOpts = normalizeBarOpts(opts);

        const c = resolvedOpts.color;
        const isGlobal = isGlobalBarColorInput(c);
        this.colors = (c && !isGlobal)
            ? (isObservable(c) ? c : new Observable(c instanceof Float32Array ? c : new Float32Array(c as any))) as Observable<Float32Array | null>
            : new Observable<Float32Array | null>(null);

        this.opts = resolvedOpts;
        this.name = resolvedOpts.name ?? 'Bars';

        if (resolvedOpts.categories && resolvedOpts.categories.length > 0) {
            const orient = resolvedOpts.orientation ?? 'vertical';
            this.axis.setCategories(orient === 'horizontal' ? 'y' : 'x', resolvedOpts.categories);
        }

        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.colors.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<BarOpts>) {
        this.opts = normalizeBarOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        if (opts.color !== undefined && !isObservable(opts.color)) {
            this.colors.set(isGlobalBarColorInput(this.opts.color) ? null : new Float32Array(this.opts.color as any));
        }
        if (opts.categories && opts.categories.length > 0) {
            const orient = opts.orientation ?? this.opts.orientation ?? 'vertical';
            this.axis.setCategories(orient === 'horizontal' ? 'y' : 'x', opts.categories);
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
                label: 'Bar.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }
                ]
            }, 'Bar.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: BAR_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Bars',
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
            }, 'Bars');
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
            this.vertexBuffer = createBuffer(device, verts, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'Bar.VertexBuffer');
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(16), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Bar.StyleBuffer');
        }

        if (this.dirty) {
            this.rebuildInstances();
            if (this.instanceCount > 0) {
                this.instanceBuffer.write(device, this.instanceData);
            }
            this.dirty = false;
        }

        const opacity = this.opts.opacity ?? 1.0;
        const hatchMode = this.opts.hatch && this.opts.hatch !== 'none' ? 1.0 : 0.0;
        const edgeColor = parseBarColorLike(this.opts.edgecolor, [0, 0, 0, 1]);
        const hatchColor = parseBarColorLike(this.opts.hatchcolor, [0, 0, 0, 0.35]);
        const styleData = new Float32Array([
            opacity,
            this.opts.zOrder ?? 0,
            Math.max(0, this.opts.edgewidth ?? 0),
            hatchMode,
            Math.max(0.02, this.opts.hatchspacing ?? 0.12),
            0,
            0,
            0,
            edgeColor[0], edgeColor[1], edgeColor[2], edgeColor[3],
            hatchColor[0], hatchColor[1], hatchColor[2], hatchColor[3]
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);

        if (this.pipeline && this.styleBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Bar.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [{ binding: 0, resource: { buffer: this.styleBuffer } }]
            }, 'Bar.StyleBindGroup');
        }
    }

    private instanceData: Float32Array = new Float32Array();

    private rebuildInstances() {
        const x = this.x.get();
        const y = this.y.get();
        const colors = this.colors.get();
        const len = Math.min(x.length, y.length);
        if (len === 0) {
            this.instanceData = new Float32Array();
            this.instanceCount = 0;
            return;
        }

        const width = this.opts.width ?? 0.8;
        const base = this.opts.base ?? 0;
        const orientation = this.opts.orientation ?? 'vertical';
        const globalColor = parseBarColorLike(
            isGlobalBarColorInput(this.opts.color) ? (this.opts.color as any) : undefined,
            [0.2, 0.4, 0.8, 1]
        );
        const colorMode = this.resolvePerPointColorMode(colors, len);
        this.colorMode = colorMode;
        const scalarRange = colorMode === 'scalar' && colors
            ? this.resolveScalarColorRange(colors, len)
            : { vmin: 0, vmax: 1 };
        this.colorRange = scalarRange;
        const lut = colorMode === 'scalar' ? buildColormapLut(this.opts.colormap ?? 'viridis', 256) : null;
        const data: number[] = [];

        for (let i = 0; i < len; i++) {
            let c0 = globalColor[0];
            let c1 = globalColor[1];
            let c2 = globalColor[2];
            let c3 = globalColor[3];
            if (colorMode === 'rgba' && colors) {
                c0 = colors[i * 4 + 0];
                c1 = colors[i * 4 + 1];
                c2 = colors[i * 4 + 2];
                c3 = colors[i * 4 + 3];
            } else if (colorMode === 'scalar' && colors && lut) {
                const mapped = this.mapScalarColor(colors[i], scalarRange, lut);
                c0 = mapped[0];
                c1 = mapped[1];
                c2 = mapped[2];
                c3 = mapped[3];
            }

            if (orientation === 'vertical') {
                const x0 = x[i] - width * 0.5;
                const y0 = Math.min(base, y[i]);
                const h = Math.abs(y[i] - base);
                data.push(x0, y0, width, h, c0, c1, c2, c3);
            } else {
                const y0 = y[i] - width * 0.5;
                const x0 = Math.min(base, x[i]);
                const w = Math.abs(x[i] - base);
                data.push(x0, y0, w, width, c0, c1, c2, c3);
            }
        }

        this.instanceData = new Float32Array(data);
        this.instanceCount = data.length / 8;
    }

    private resolvePerPointColorMode(colorData: Float32Array | null, count: number): BarColorMode {
        if (!colorData || count <= 0) return 'none';
        if (colorData.length >= count * 4 && colorData.length % 4 === 0) return 'rgba';
        if (colorData.length >= count) return 'scalar';
        return 'none';
    }

    private resolveScalarColorRange(colorData: Float32Array, count: number): { vmin: number; vmax: number } {
        let vmin = Number.isFinite(this.opts.vmin) ? (this.opts.vmin as number) : NaN;
        let vmax = Number.isFinite(this.opts.vmax) ? (this.opts.vmax as number) : NaN;

        if (Array.isArray(this.opts.colorrange) && this.opts.colorrange.length >= 2) {
            const [cmin, cmax] = this.opts.colorrange;
            if (Number.isFinite(cmin) && Number.isFinite(cmax)) {
                vmin = cmin;
                vmax = cmax;
            }
        }

        if (!Number.isFinite(vmin) || !Number.isFinite(vmax)) {
            let minV = Infinity;
            let maxV = -Infinity;
            const n = Math.min(count, colorData.length);
            for (let i = 0; i < n; i++) {
                const v = colorData[i];
                if (!Number.isFinite(v)) continue;
                if (v < minV) minV = v;
                if (v > maxV) maxV = v;
            }
            if (!Number.isFinite(vmin)) vmin = Number.isFinite(minV) ? minV : 0;
            if (!Number.isFinite(vmax)) vmax = Number.isFinite(maxV) ? maxV : 1;
        }

        if (!Number.isFinite(vmin) || !Number.isFinite(vmax)) {
            return { vmin: 0, vmax: 1 };
        }
        if (vmax < vmin) {
            const t = vmin;
            vmin = vmax;
            vmax = t;
        }
        if (vmin === vmax) vmax = vmin + 1;
        return { vmin, vmax };
    }

    private mapScalarColor(value: number, range: { vmin: number; vmax: number }, lut: Uint8Array): [number, number, number, number] {
        const nanColor = parseBarColorLike(this.opts.nan_color, [0, 0, 0, 0]);
        if (!Number.isFinite(value)) return nanColor;

        const denom = Math.max(1e-6, range.vmax - range.vmin);
        const raw = (value - range.vmin) / denom;
        if (raw < 0) {
            if (this.opts.lowclip !== undefined) return parseBarColorLike(this.opts.lowclip, [0, 0, 0, 1]);
            const i = 0;
            return [lut[i] / 255, lut[i + 1] / 255, lut[i + 2] / 255, lut[i + 3] / 255];
        }
        if (raw > 1) {
            if (this.opts.highclip !== undefined) return parseBarColorLike(this.opts.highclip, [1, 1, 1, 1]);
            const i = 255 * 4;
            return [lut[i] / 255, lut[i + 1] / 255, lut[i + 2] / 255, lut[i + 3] / 255];
        }
        const idx = Math.max(0, Math.min(255, Math.round(raw * 255))) * 4;
        return [lut[idx] / 255, lut[idx + 1] / 255, lut[idx + 2] / 255, lut[idx + 3] / 255];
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

    getColorRange() {
        if (this.colorMode !== 'scalar') return null;
        return {
            vmin: this.colorRange.vmin,
            vmax: this.colorRange.vmax,
            colormap: this.opts.colormap ?? 'viridis'
        };
    }

    getBounds() {
        if (this.opts.visible === false) return null;
        const x = this.x.get();
        const y = this.y.get();
        if (x.length === 0 || y.length === 0) return null;
        let xmin = Infinity, xmax = -Infinity;
        let ymin = Infinity, ymax = -Infinity;
        const base = this.opts.base ?? 0;
        const orientation = this.opts.orientation ?? 'vertical';
        if (orientation === 'horizontal') {
            for (let i = 0; i < x.length; i++) {
                xmin = Math.min(xmin, x[i], base);
                xmax = Math.max(xmax, x[i], base);
            }
            for (let i = 0; i < y.length; i++) {
                ymin = Math.min(ymin, y[i]);
                ymax = Math.max(ymax, y[i]);
            }
        } else {
            for (let i = 0; i < x.length; i++) {
                xmin = Math.min(xmin, x[i]);
                xmax = Math.max(xmax, x[i]);
            }
            for (let i = 0; i < y.length; i++) {
                ymin = Math.min(ymin, y[i], base);
                ymax = Math.max(ymax, y[i], base);
            }
        }
        if (xmin === Infinity) return null;
        return { xmin, xmax, ymin, ymax };
    }
}

export function bars(axis: Axis, x: any, y: any, opts?: BarOpts) {
    return new BarPlot(axis, x, y, opts);
}
