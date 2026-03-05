import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../core/gpu_debug';
import { validateArrayLength, validateFinite } from '../core/validation';
import { GlobalIdAllocator } from '../renderer/picking';
import { normalizeCommonPlotOpts, type PlotInspectorContext } from './common_opts';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';

const WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Screen {
    width: f32,
    height: f32,
    _pad: vec2<f32>,
};
@group(1) @binding(0) var<uniform> u_screen : Screen;

struct Style {
    size_scale: f32,
    shape: f32,
    opacity: f32,
    soft_aa: f32,
};
@group(1) @binding(1) var<uniform> u_style : Style;

struct VSOut {
    @builtin(position) Position : vec4<f32>,
    @location(0) uv : vec2<f32>,
    @location(1) color : vec4<f32>,
};

@vertex
fn vs_main(
    @builtin(vertex_index) v_idx : u32,
    @location(0) pos : vec3<f32>,
    @location(1) size : f32,
    @location(2) color : vec4<f32>
) -> VSOut {
    var out : VSOut;
    var quad = array<vec2<f32>, 6>(
        vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0,  1.0),
        vec2<f32>(-1.0,  1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0,  1.0)
    );
    let q = quad[v_idx];

    let clip = u_camera.view_proj * vec4<f32>(pos, 1.0);
    let px = max(0.1, size * u_style.size_scale);
    let offset_ndc = vec2<f32>(
        q.x * px * 2.0 / max(1.0, u_screen.width),
        q.y * px * 2.0 / max(1.0, u_screen.height)
    );

    out.Position = vec4<f32>(
        clip.x + offset_ndc.x * clip.w,
        clip.y + offset_ndc.y * clip.w,
        clip.z,
        clip.w
    );
    out.uv = q;
    out.color = color;
    return out;
}

@fragment
fn fs_main(@location(0) uv: vec2<f32>, @location(1) color: vec4<f32>) -> @location(0) vec4<f32> {
    var dist = 0.0;
    if (u_style.shape < 0.5) {
        dist = length(uv); // circle
    } else if (u_style.shape < 1.5) {
        dist = max(abs(uv.x), abs(uv.y)); // square
    } else {
        dist = max(-2.0 * uv.y, abs(uv.x) * 1.73205 + uv.y); // triangle
    }

    var alpha_edge = 1.0;
    if (u_style.soft_aa > 0.5) {
        let delta = fwidth(dist);
        alpha_edge = 1.0 - smoothstep(1.0 - delta, 1.0 + delta, dist);
    } else {
        if (dist > 1.0) { discard; }
        alpha_edge = 1.0;
    }
    if (alpha_edge <= 0.0) { discard; }

    let out_alpha = color.a * alpha_edge * u_style.opacity;
    return vec4<f32>(color.rgb * out_alpha, out_alpha);
}
`;

const PICKING_WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Screen {
    width: f32,
    height: f32,
    _pad: vec2<f32>,
};
@group(1) @binding(0) var<uniform> u_screen : Screen;

struct Style {
    size_scale: f32,
    shape: f32,
    opacity: f32,
    soft_aa: f32,
};
@group(1) @binding(1) var<uniform> u_style : Style;

struct Picking {
    object_id: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};
@group(2) @binding(0) var<uniform> u_picking : Picking;

struct VSOut {
    @builtin(position) Position : vec4<f32>,
    @location(0) uv : vec2<f32>,
    @location(1) @interpolate(flat) instance_id: u32,
};

@vertex
fn vs_main(
    @builtin(vertex_index) v_idx : u32,
    @builtin(instance_index) inst_idx : u32,
    @location(0) pos : vec3<f32>,
    @location(1) size : f32,
    @location(2) _color : vec4<f32>
) -> VSOut {
    var out : VSOut;
    var quad = array<vec2<f32>, 6>(
        vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0,  1.0),
        vec2<f32>(-1.0,  1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0,  1.0)
    );
    let q = quad[v_idx];

    let clip = u_camera.view_proj * vec4<f32>(pos, 1.0);
    let px = max(0.1, size * u_style.size_scale);
    let offset_ndc = vec2<f32>(
        q.x * px * 2.0 / max(1.0, u_screen.width),
        q.y * px * 2.0 / max(1.0, u_screen.height)
    );

    out.Position = vec4<f32>(
        clip.x + offset_ndc.x * clip.w,
        clip.y + offset_ndc.y * clip.w,
        clip.z,
        clip.w
    );
    out.uv = q;
    out.instance_id = inst_idx;
    return out;
}

@fragment
fn fs_main(@location(0) uv: vec2<f32>, @location(1) @interpolate(flat) instance_id: u32) -> @location(0) u32 {
    var dist = 0.0;
    if (u_style.shape < 0.5) {
        dist = length(uv); // circle
    } else if (u_style.shape < 1.5) {
        dist = max(abs(uv.x), abs(uv.y)); // square
    } else {
        dist = max(-2.0 * uv.y, abs(uv.x) * 1.73205 + uv.y); // triangle
    }

    if (dist > 1.0) { discard; }
    return (u_picking.object_id << 20u) | (instance_id & 0xFFFFFu);
}
`;

export interface Scatter3DOpts {
    name?: string;
    label?: string;
    color?: number[] | string | Color | Float32Array | Observable<Float32Array>;
    colors?: Float32Array | Observable<Float32Array>;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    size?: number | Float32Array | Observable<Float32Array>;
    markersize?: number | Float32Array | Observable<Float32Array>;
    marker?: 'circle' | 'square' | 'triangle';
    sizeScale?: number;
    shape?: 'circle' | 'square' | 'triangle';
    linewidth?: number;
    alpha?: number;
    softAA?: boolean;
    opacity?: number;
    decimateStride?: number;
    maxPoints?: number;
    depth_shift?: number;
    transparency?: boolean;
    zorder?: number;
    zOrder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: PlotInspectorContext) => string);
    inspector_hover?: (ctx: PlotInspectorContext) => void;
    inspector_clear?: () => void;
    visible?: boolean;
}

export function normalizeScatter3DOpts(opts: Scatter3DOpts = {}): Scatter3DOpts {
    const normalized: Scatter3DOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.marker !== undefined && opts.shape === undefined) normalized.shape = opts.marker;
    if (opts.markersize !== undefined && opts.size === undefined) normalized.size = opts.markersize;
    if (opts.colors !== undefined && opts.color === undefined) normalized.color = opts.colors;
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

export class Scatter3DPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public readonly type = 'scatter3d' as const;
    public parentId?: string;
    public name: string;

    private axis: Axis;
    public x: Observable<Float32Array>;
    public y: Observable<Float32Array>;
    public z: Observable<Float32Array>;
    private sizes: Observable<Float32Array | null>;
    private colors: Observable<Float32Array | null>;
    public opts: Scatter3DOpts;

    private pipeline: GPURenderPipeline | null = null;
    private pickingPipeline: GPURenderPipeline | null = null;
    private cameraBuffer: GPUBuffer | null = null;
    private screenBuffer: GPUBuffer | null = null;
    private styleBuffer: GPUBuffer | null = null;
    private pickingBuffer: GPUBuffer | null = null;
    private cameraBindGroup: GPUBindGroup | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private pickingBindGroup: GPUBindGroup | null = null;
    private pointsBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX, 'Scatter3D.Points');
    private dirty = true;
    private currentSampleCount = 1;
    private subscriptions: (() => void)[] = [];
    private disposed = false;
    private objectId: number;
    private pickIndexMap: Uint32Array | null = null;
    private colorMode: 'none' | 'rgba' | 'scalar' = 'none';
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, x: any, y: any, z: any, opts: Scatter3DOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        this.z = (isObservable(z) ? z : new Observable(z)) as Observable<Float32Array>;
        this.opts = normalizeScatter3DOpts(opts);
        this.name = this.opts.name ?? 'Scatter3D Plot';
        this.objectId = 0;

        const sizeInput = this.opts.size;
        if (sizeInput && (isObservable(sizeInput) || sizeInput instanceof Float32Array)) {
            this.sizes = (isObservable(sizeInput) ? sizeInput : new Observable(sizeInput)) as Observable<Float32Array | null>;
        } else {
            this.sizes = new Observable<Float32Array | null>(null);
        }

        const colorInput = this.opts.color;
        const isGlobalColor = (typeof colorInput === 'string')
            || (colorInput instanceof Color)
            || (Array.isArray(colorInput) && colorInput.length <= 4)
            || colorInput === undefined;
        if (colorInput && !isGlobalColor) {
            this.colors = (isObservable(colorInput) ? colorInput : new Observable(colorInput)) as Observable<Float32Array | null>;
        } else {
            this.colors = new Observable<Float32Array | null>(null);
        }

        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.z.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.sizes.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.colors.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        this.axis.enable3D();
        this.axis.addPlot(this);
        this.refreshPickingMetadata();
    }

    public setOpts(opts: Scatter3DOpts): void {
        this.opts = normalizeScatter3DOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        if (opts.size !== undefined || opts.markersize !== undefined || opts.color !== undefined || opts.colors !== undefined) {
            const sizeInput = this.opts.size;
            if (sizeInput instanceof Float32Array) {
                this.sizes.set(sizeInput);
            } else if (typeof sizeInput === 'number') {
                this.sizes.set(null);
            }
        }
        if (opts.color !== undefined || opts.colors !== undefined) {
            const colorInput = this.opts.color;
            const isGlobalColor = (typeof colorInput === 'string')
                || (colorInput instanceof Color)
                || (Array.isArray(colorInput) && colorInput.length <= 4)
                || colorInput === undefined;
            if (colorInput instanceof Float32Array && !isGlobalColor) {
                this.colors.set(colorInput);
            } else {
                this.colors.set(null);
            }
        }
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    private refreshPickingMetadata(): void {
        this.objectId = GlobalIdAllocator.allocate(this.id, {
            type: 'scatter3d',
            plot: this,
            resolvePick: (instanceId: number) => this.resolvePick(instanceId)
        });
    }

    private resolvePick(instanceId: number): {
        name: string;
        index: number;
        x?: number;
        y?: number;
        z?: number;
        worldX?: number;
        worldY?: number;
        worldZ?: number;
        plot: Scatter3DPlot;
    } {
        const x = this.x.get();
        const y = this.y.get();
        const z = this.z.get();
        const mapped = this.pickIndexMap && instanceId >= 0 && instanceId < this.pickIndexMap.length
            ? this.pickIndexMap[instanceId]
            : instanceId;
        const point = {
            name: this.name,
            index: mapped,
            plot: this
        } as {
            name: string;
            index: number;
            x?: number;
            y?: number;
            z?: number;
            worldX?: number;
            worldY?: number;
            worldZ?: number;
            plot: Scatter3DPlot;
        };
        if (mapped >= 0 && mapped < x.length) {
            point.x = x[mapped];
            point.worldX = point.x;
        }
        if (mapped >= 0 && mapped < y.length) {
            point.y = y[mapped];
            point.worldY = point.y;
        }
        if (mapped >= 0 && mapped < z.length) {
            point.z = z[mapped];
            point.worldZ = point.z;
        }
        return point;
    }

    private parseColorLike(color: number[] | string | Color | undefined, fallback: [number, number, number, number]): [number, number, number, number] {
        if (color === undefined) return fallback;
        if (color instanceof Color) return color.toArray() as [number, number, number, number];
        return parseColorToRgba(color as number[] | string);
    }

    private resolvePerPointColorMode(colorData: Float32Array | null, count: number): 'none' | 'rgba' | 'scalar' {
        if (!colorData || count <= 0) return 'none';
        if (colorData.length >= count * 4 && colorData.length % 4 === 0) return 'rgba';
        if (colorData.length >= count) return 'scalar';
        return 'none';
    }

    private resolveScalarColorRange(colorData: Float32Array, count: number): { vmin: number; vmax: number } {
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
            const n = Math.min(count, colorData.length);
            for (let i = 0; i < n; i++) {
                const v = colorData[i];
                if (!Number.isFinite(v)) continue;
                if (v < lo) lo = v;
                if (v > hi) hi = v;
            }
            if (!Number.isFinite(vmin)) vmin = Number.isFinite(lo) ? lo : 0;
            if (!Number.isFinite(vmax)) vmax = Number.isFinite(hi) ? hi : 1;
        }
        if (!Number.isFinite(vmin) || !Number.isFinite(vmax)) return { vmin: 0, vmax: 1 };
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

    private ensurePipeline(device: GPUDevice, sampleCount: number): void {
        if (this.pipeline && this.currentSampleCount === sampleCount) return;
        this.currentSampleCount = sampleCount;

        const cameraLayout = createDebugBindGroupLayout(device, {
            label: 'Scatter3D.CameraLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'Scatter3D.CameraLayout');

        const styleLayout = createDebugBindGroupLayout(device, {
            label: 'Scatter3D.StyleLayout',
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }
            ]
        }, 'Scatter3D.StyleLayout');
        const pickingLayout = createDebugBindGroupLayout(device, {
            label: 'Scatter3D.PickingLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Scatter3D.PickingLayout');

        const module = device.createShaderModule({ code: WGSL });
        this.pipeline = createDebugRenderPipeline(device, {
            label: 'Scatter3D',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, styleLayout] }),
            vertex: {
                module,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 32,
                    stepMode: 'instance',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x3' },
                        { shaderLocation: 1, offset: 12, format: 'float32' },
                        { shaderLocation: 2, offset: 16, format: 'float32x4' }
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
                format: 'depth24plus',
                depthWriteEnabled: true,
                depthCompare: 'less'
            },
            multisample: { count: sampleCount }
        }, 'Scatter3D');

        const pickingModule = device.createShaderModule({ code: PICKING_WGSL });
        this.pickingPipeline = createDebugRenderPipeline(device, {
            label: 'Scatter3D.Picking',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, styleLayout, pickingLayout] }),
            vertex: {
                module: pickingModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 32,
                    stepMode: 'instance',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x3' },
                        { shaderLocation: 1, offset: 12, format: 'float32' },
                        { shaderLocation: 2, offset: 16, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: pickingModule,
                entryPoint: 'fs_main',
                targets: [{ format: 'r32uint' }]
            },
            primitive: { topology: 'triangle-list' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: true,
                depthCompare: 'less'
            }
        }, 'Scatter3D.Picking');

        this.cameraBuffer = createDebugBuffer(device, {
            label: 'Scatter3D.CameraBuffer',
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Scatter3D.CameraBuffer');
        this.screenBuffer = createDebugBuffer(device, {
            label: 'Scatter3D.ScreenBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Scatter3D.ScreenBuffer');
        this.styleBuffer = createDebugBuffer(device, {
            label: 'Scatter3D.StyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Scatter3D.StyleBuffer');
        this.pickingBuffer = createDebugBuffer(device, {
            label: 'Scatter3D.PickingBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Scatter3D.PickingBuffer');

        this.cameraBindGroup = createDebugBindGroup(device, {
            label: 'Scatter3D.CameraBindGroup',
            layout: cameraLayout,
            entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }]
        }, 'Scatter3D.CameraBindGroup');
        this.styleBindGroup = createDebugBindGroup(device, {
            label: 'Scatter3D.StyleBindGroup',
            layout: styleLayout,
            entries: [
                { binding: 0, resource: { buffer: this.screenBuffer } },
                { binding: 1, resource: { buffer: this.styleBuffer } }
            ]
        }, 'Scatter3D.StyleBindGroup');
        this.pickingBindGroup = createDebugBindGroup(device, {
            label: 'Scatter3D.PickingBindGroup',
            layout: pickingLayout,
            entries: [{ binding: 0, resource: { buffer: this.pickingBuffer } }]
        }, 'Scatter3D.PickingBindGroup');
    }

    public update(device: GPUDevice, width: number, height: number, sampleCount: number): void {
        this.ensurePipeline(device, sampleCount);
        if (!this.cameraBuffer || !this.screenBuffer || !this.styleBuffer || !this.pickingBuffer) return;

        const cam = this.axis.camera3D ?? this.axis.enable3D();
        const plotRect = this.axis.model.getPlotAreaRect(width, height);
        const aspect = Math.max(1e-6, plotRect.w / Math.max(1, plotRect.h));
        const vp = cam.getViewProjectionMatrix(aspect);
        const vpData = new Float32Array(16);
        vpData.set(vp);
        device.queue.writeBuffer(this.cameraBuffer, 0, vpData);
        device.queue.writeBuffer(this.screenBuffer, 0, new Float32Array([plotRect.w, plotRect.h, 0, 0]));

        let shape = 0;
        if (this.opts.shape === 'square') shape = 1;
        else if (this.opts.shape === 'triangle') shape = 2;
        const style = new Float32Array([
            this.opts.sizeScale ?? 1,
            shape,
            this.opts.opacity ?? 1,
            this.opts.softAA === false ? 0 : 1
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, style);
        device.queue.writeBuffer(this.pickingBuffer, 0, new Uint32Array([this.objectId, 0, 0, 0]));

        if (!this.dirty) return;
        let x = this.x.get();
        let y = this.y.get();
        let z = this.z.get();
        validateArrayLength(x, y, this.name);
        validateArrayLength(y, z, this.name);
        validateFinite(x, `${this.name} X`);
        validateFinite(y, `${this.name} Y`);
        validateFinite(z, `${this.name} Z`);

        const count = Math.min(x.length, y.length, z.length);
        const stride = Math.max(1, Math.floor(this.opts.decimateStride ?? 1));
        const maxPoints = Math.max(1, Math.floor(this.opts.maxPoints ?? Number.MAX_SAFE_INTEGER));
        const sizeData = this.sizes.get();
        const colorData = this.colors.get();
        const colorRaw = this.opts.color;
        const isGlobalColor = (typeof colorRaw === 'string')
            || (colorRaw instanceof Color)
            || (Array.isArray(colorRaw) && colorRaw.length <= 4)
            || colorRaw === undefined;
        const baseColor = isGlobalColor ? Color.parse(colorRaw || [0.2, 0.5, 0.9, 1]).toArray() : [0.2, 0.5, 0.9, 1];
        const colorMode = this.resolvePerPointColorMode(colorData, count);
        this.colorMode = colorMode;
        const scalarRange = colorMode === 'scalar' && colorData
            ? this.resolveScalarColorRange(colorData, count)
            : { vmin: 0, vmax: 1 };
        this.colorRange = scalarRange;
        const lut = colorMode === 'scalar' ? buildColormapLut(this.opts.colormap ?? 'viridis', 256) : null;
        const approx = Math.max(0, Math.min(count, Math.ceil(count / stride)));
        const limited = Math.min(approx, maxPoints);
        const pointData = new Float32Array(limited * 8);
        const pickMap = new Uint32Array(limited);
        let out = 0;

        for (let i = 0; i < count && out < limited; i += stride) {
            const o = out * 8;
            pointData[o + 0] = x[i];
            pointData[o + 1] = y[i];
            pointData[o + 2] = z[i];
            pointData[o + 3] = sizeData && i < sizeData.length ? sizeData[i] : (typeof this.opts.size === 'number' ? this.opts.size : 6);
            if (colorMode === 'rgba' && colorData && i * 4 + 3 < colorData.length) {
                pointData[o + 4] = colorData[i * 4 + 0];
                pointData[o + 5] = colorData[i * 4 + 1];
                pointData[o + 6] = colorData[i * 4 + 2];
                pointData[o + 7] = colorData[i * 4 + 3];
            } else if (colorMode === 'scalar' && colorData && lut) {
                const c = this.mapScalarColor(colorData[i], scalarRange, lut);
                pointData[o + 4] = c[0];
                pointData[o + 5] = c[1];
                pointData[o + 6] = c[2];
                pointData[o + 7] = c[3];
            } else {
                pointData[o + 4] = baseColor[0];
                pointData[o + 5] = baseColor[1];
                pointData[o + 6] = baseColor[2];
                pointData[o + 7] = baseColor[3];
            }
            pickMap[out] = i;
            out++;
        }

        this.pickIndexMap = pickMap;
        this.pointsBuffer.write(device, out === limited ? pointData : pointData.subarray(0, out * 8));
        this.dirty = false;
    }

    public compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        const buffer = this.pointsBuffer.getBuffer();
        if (!this.pipeline || !this.cameraBindGroup || !this.styleBindGroup || !buffer) return [];

        const lm = this.axis.annotations?.layerManager;
        const baseSort = lm ? lm.getSortKey(this.id) : 100_000;
        const zOrder = Number.isFinite(this.opts.zOrder) ? (this.opts.zOrder as number) : 0;
        const sortKey = baseSort + zOrder * 1000;
        const inspectable = this.opts.inspectable !== false;
        const packets: DrawPacket[] = [{
            pass: 'main',
            sortKey,
            pipeline: this.pipeline,
            bindGroups: [this.cameraBindGroup, this.styleBindGroup],
            vertexBuffers: [{ slot: 0, buffer }],
            vertexCount: 6,
            instanceCount: Math.floor(this.pointsBuffer.getSize() / 32)
        }];
        if (inspectable && this.pickingPipeline && this.pickingBindGroup) {
            packets.push({
                pass: 'picking',
                sortKey,
                pipeline: this.pickingPipeline,
                bindGroups: [this.cameraBindGroup, this.styleBindGroup, this.pickingBindGroup],
                vertexBuffers: [{ slot: 0, buffer }],
                vertexCount: 6,
                instanceCount: Math.floor(this.pointsBuffer.getSize() / 32)
            });
        }
        return packets;
    }

    public render(_pass: GPURenderPassEncoder, _canvasWidth: number, _canvasHeight: number): void {
        // Canonical path uses compile().
    }

    public getBounds(): { xmin: number; xmax: number; ymin: number; ymax: number } | null {
        const x = this.x.get();
        const y = this.y.get();
        if (x.length === 0 || y.length === 0) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        for (let i = 0; i < x.length; i++) {
            xmin = Math.min(xmin, x[i]);
            xmax = Math.max(xmax, x[i]);
        }
        for (let i = 0; i < y.length; i++) {
            ymin = Math.min(ymin, y[i]);
            ymax = Math.max(ymax, y[i]);
        }
        return { xmin, xmax, ymin, ymax };
    }

    public getBounds3D(): { xmin: number; xmax: number; ymin: number; ymax: number; zmin: number; zmax: number } | null {
        const x = this.x.get();
        const y = this.y.get();
        const z = this.z.get();
        if (x.length === 0 || y.length === 0 || z.length === 0) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        let zmin = Infinity;
        let zmax = -Infinity;
        const n = Math.min(x.length, y.length, z.length);
        for (let i = 0; i < n; i++) {
            xmin = Math.min(xmin, x[i]);
            xmax = Math.max(xmax, x[i]);
            ymin = Math.min(ymin, y[i]);
            ymax = Math.max(ymax, y[i]);
            zmin = Math.min(zmin, z[i]);
            zmax = Math.max(zmax, z[i]);
        }
        return { xmin, xmax, ymin, ymax, zmin, zmax };
    }

    public getColorRange(): { vmin: number; vmax: number; colormap: ColormapName } | null {
        if (this.colorMode !== 'scalar') return null;
        return {
            vmin: this.colorRange.vmin,
            vmax: this.colorRange.vmax,
            colormap: this.opts.colormap ?? 'viridis'
        };
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        for (const unsub of this.subscriptions) unsub();
        this.subscriptions = [];
        this.pointsBuffer.destroy();
        this.cameraBuffer?.destroy();
        this.screenBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.pickingBuffer?.destroy();
        this.cameraBuffer = null;
        this.screenBuffer = null;
        this.styleBuffer = null;
        this.pickingBuffer = null;
        this.cameraBindGroup = null;
        this.styleBindGroup = null;
        this.pickingBindGroup = null;
        this.pipeline = null;
        this.pickingPipeline = null;
        this.pickIndexMap = null;
    }

    public isDisposed(): boolean {
        return this.disposed;
    }
}

export function scatter3d(axis: Axis, x: any, y: any, z: any, opts?: Scatter3DOpts): Scatter3DPlot {
    return new Scatter3DPlot(axis, x, y, z, opts);
}
