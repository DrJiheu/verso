import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../core/gpu_debug';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { validateArrayLength, validateFinite } from '../core/validation';
import { GlobalIdAllocator } from '../renderer/picking';
import { normalizeCommonPlotOpts, type PlotInspectorContext } from './common_opts';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';

const WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Style {
    opacity: f32,
    depth_shift: f32,
    _pad0: f32,
    _pad1: f32,
};
@group(1) @binding(0) var<uniform> u_style : Style;

struct VSOut {
    @builtin(position) Position : vec4<f32>,
    @location(0) color : vec4<f32>,
};

@vertex
fn vs_main(@location(0) pos : vec3<f32>, @location(1) color : vec4<f32>) -> VSOut {
    var out : VSOut;
    out.Position = u_camera.view_proj * vec4<f32>(pos, 1.0);
    out.Position.z = out.Position.z + u_style.depth_shift * out.Position.w;
    out.color = color;
    return out;
}

@fragment
fn fs_main(@location(0) color : vec4<f32>) -> @location(0) vec4<f32> {
    let a = color.a * u_style.opacity;
    return vec4<f32>(color.rgb * a, a);
}
`;

const PICKING_WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Picking {
    object_id: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};
@group(2) @binding(0) var<uniform> u_picking : Picking;

struct VSOut {
    @builtin(position) Position : vec4<f32>,
    @location(0) @interpolate(flat) instance_id : u32,
};

@vertex
fn vs_main(@builtin(vertex_index) vertex_idx : u32, @location(0) pos : vec3<f32>) -> VSOut {
    var out : VSOut;
    out.Position = u_camera.view_proj * vec4<f32>(pos, 1.0);
    out.instance_id = vertex_idx;
    return out;
}

@fragment
fn fs_main(@location(0) @interpolate(flat) instance_id : u32) -> @location(0) u32 {
    return (u_picking.object_id << 20u) | (instance_id & 0xFFFFFu);
}
`;

export interface Line3DOpts {
    name?: string;
    label?: string;
    color?: number[] | string | Color | Float32Array;
    colors?: Float32Array;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    linewidth?: number;
    alpha?: number;
    opacity?: number;
    decimateStride?: number;
    maxPoints?: number;
    depth_shift?: number;
    zorder?: number;
    zOrder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: PlotInspectorContext) => string);
    inspector_hover?: (ctx: PlotInspectorContext) => void;
    inspector_clear?: () => void;
    visible?: boolean;
}

export function normalizeLine3DOpts(opts: Line3DOpts = {}): Line3DOpts {
    const normalized: Line3DOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.colors !== undefined && opts.color === undefined) normalized.color = opts.colors;
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [v0, v1] = opts.colorrange;
        if (Number.isFinite(v0) && Number.isFinite(v1)) {
            if (opts.vmin === undefined) normalized.vmin = v0;
            if (opts.vmax === undefined) normalized.vmax = v1;
        }
    }
    return normalized;
}

export class Line3DPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public readonly type = 'line3d' as const;
    public parentId?: string;
    public name: string;
    public opts: Line3DOpts;

    private axis: Axis;
    public x: Observable<Float32Array>;
    public y: Observable<Float32Array>;
    public z: Observable<Float32Array>;
    private points: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX, 'Line3D.Points');
    private pipeline: GPURenderPipeline | null = null;
    private pickingPipeline: GPURenderPipeline | null = null;
    private cameraBuffer: GPUBuffer | null = null;
    private styleBuffer: GPUBuffer | null = null;
    private pickingBuffer: GPUBuffer | null = null;
    private cameraBindGroup: GPUBindGroup | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private pickingBindGroup: GPUBindGroup | null = null;
    private currentSampleCount = 1;
    private pointCount = 0;
    private dirty = true;
    private subscriptions: (() => void)[] = [];
    private disposed = false;
    private objectId: number;
    private pickIndexMap: Uint32Array | null = null;
    private colorMode: 'uniform' | 'rgba' | 'scalar' = 'uniform';
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, x: any, y: any, z: any, opts: Line3DOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        this.z = (isObservable(z) ? z : new Observable(z)) as Observable<Float32Array>;
        this.opts = normalizeLine3DOpts(opts);
        this.name = this.opts.name ?? 'Line3D Plot';
        this.objectId = 0;
        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.z.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );
        this.axis.enable3D();
        this.axis.addPlot(this);
        this.refreshPickingMetadata();
    }

    public setOpts(opts: Line3DOpts): void {
        this.opts = normalizeLine3DOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    private refreshPickingMetadata(): void {
        this.objectId = GlobalIdAllocator.allocate(this.id, {
            type: 'line3d',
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
        plot: Line3DPlot;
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
            plot: Line3DPlot;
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

    private resolvePerVertexColorMode(colorData: Float32Array | null, count: number): 'uniform' | 'rgba' | 'scalar' {
        if (!colorData || count <= 0) return 'uniform';
        if (colorData.length >= count * 4 && colorData.length % 4 === 0) return 'rgba';
        if (colorData.length >= count) return 'scalar';
        return 'uniform';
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
            label: 'Line3D.CameraLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'Line3D.CameraLayout');
        const styleLayout = createDebugBindGroupLayout(device, {
            label: 'Line3D.StyleLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'Line3D.StyleLayout');
        const pickingLayout = createDebugBindGroupLayout(device, {
            label: 'Line3D.PickingLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Line3D.PickingLayout');
        const module = device.createShaderModule({ code: WGSL });
        this.pipeline = createDebugRenderPipeline(device, {
            label: 'Line3D',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, styleLayout] }),
            vertex: {
                module,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 28,
                    stepMode: 'vertex',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x3' },
                        { shaderLocation: 1, offset: 12, format: 'float32x4' }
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
            primitive: { topology: 'line-strip' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'less'
            },
            multisample: { count: sampleCount }
        }, 'Line3D');

        const pickingModule = device.createShaderModule({ code: PICKING_WGSL });
        this.pickingPipeline = createDebugRenderPipeline(device, {
            label: 'Line3D.Picking',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, styleLayout, pickingLayout] }),
            vertex: {
                module: pickingModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 28,
                    stepMode: 'vertex',
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }]
                }]
            },
            fragment: {
                module: pickingModule,
                entryPoint: 'fs_main',
                targets: [{ format: 'r32uint' }]
            },
            primitive: { topology: 'line-strip' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'less'
            }
        }, 'Line3D.Picking');

        this.cameraBuffer = createDebugBuffer(device, {
            label: 'Line3D.CameraBuffer',
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Line3D.CameraBuffer');
        this.styleBuffer = createDebugBuffer(device, {
            label: 'Line3D.StyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Line3D.StyleBuffer');
        this.pickingBuffer = createDebugBuffer(device, {
            label: 'Line3D.PickingBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Line3D.PickingBuffer');
        this.cameraBindGroup = createDebugBindGroup(device, {
            label: 'Line3D.CameraBindGroup',
            layout: cameraLayout,
            entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }]
        }, 'Line3D.CameraBindGroup');
        this.styleBindGroup = createDebugBindGroup(device, {
            label: 'Line3D.StyleBindGroup',
            layout: styleLayout,
            entries: [{ binding: 0, resource: { buffer: this.styleBuffer } }]
        }, 'Line3D.StyleBindGroup');
        this.pickingBindGroup = createDebugBindGroup(device, {
            label: 'Line3D.PickingBindGroup',
            layout: pickingLayout,
            entries: [{ binding: 0, resource: { buffer: this.pickingBuffer } }]
        }, 'Line3D.PickingBindGroup');
    }

    public update(device: GPUDevice, width: number, height: number, sampleCount: number): void {
        this.ensurePipeline(device, sampleCount);
        if (!this.cameraBuffer || !this.styleBuffer || !this.pickingBuffer) return;

        const cam = this.axis.camera3D ?? this.axis.enable3D();
        const plotRect = this.axis.model.getPlotAreaRect(width, height);
        const aspect = Math.max(1e-6, plotRect.w / Math.max(1, plotRect.h));
        const vp = cam.getViewProjectionMatrix(aspect);
        const vpData = new Float32Array(16);
        vpData.set(vp);
        device.queue.writeBuffer(this.cameraBuffer, 0, vpData);

        const style = new Float32Array([
            this.opts.opacity ?? 1,
            this.opts.depth_shift ?? 0,
            0,
            0
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, style);
        device.queue.writeBuffer(this.pickingBuffer, 0, new Uint32Array([this.objectId, 0, 0, 0]));

        if (!this.dirty) return;
        const x = this.x.get();
        const y = this.y.get();
        const z = this.z.get();
        validateArrayLength(x, y, this.name);
        validateArrayLength(y, z, this.name);
        validateFinite(x, `${this.name} X`);
        validateFinite(y, `${this.name} Y`);
        validateFinite(z, `${this.name} Z`);
        const n = Math.min(x.length, y.length, z.length);
        const stride = Math.max(1, Math.floor(this.opts.decimateStride ?? 1));
        const maxPoints = Math.max(2, Math.floor(this.opts.maxPoints ?? Number.MAX_SAFE_INTEGER));
        const approx = Math.max(0, Math.min(n, Math.ceil(n / stride)));
        const limited = Math.min(approx, maxPoints);
        const data = new Float32Array(limited * 7);
        const pickMap = new Uint32Array(limited);
        const colorRaw = this.opts.color;
        const colorArray = colorRaw instanceof Float32Array ? colorRaw : null;
        const isUniformColor = (typeof colorRaw === 'string')
            || (colorRaw instanceof Color)
            || (Array.isArray(colorRaw) && colorRaw.length <= 4)
            || colorRaw === undefined;
        const baseColor = isUniformColor ? this.parseColorLike(colorRaw as any, [0.1, 0.2, 0.95, 1]) : [0.1, 0.2, 0.95, 1];
        const colorMode = this.resolvePerVertexColorMode(colorArray, n);
        this.colorMode = colorMode;
        const scalarRange = colorMode === 'scalar' && colorArray
            ? this.resolveScalarColorRange(colorArray, n)
            : { vmin: 0, vmax: 1 };
        this.colorRange = scalarRange;
        const lut = colorMode === 'scalar' ? buildColormapLut(this.opts.colormap ?? 'viridis', 256) : null;
        let out = 0;
        for (let i = 0; i < n && out < limited; i += stride) {
            const o = out * 7;
            data[o + 0] = x[i];
            data[o + 1] = y[i];
            data[o + 2] = z[i];
            if (colorMode === 'rgba' && colorArray && i * 4 + 3 < colorArray.length) {
                data[o + 3] = colorArray[i * 4 + 0];
                data[o + 4] = colorArray[i * 4 + 1];
                data[o + 5] = colorArray[i * 4 + 2];
                data[o + 6] = colorArray[i * 4 + 3];
            } else if (colorMode === 'scalar' && colorArray && lut) {
                const c = this.mapScalarColor(colorArray[i], scalarRange, lut);
                data[o + 3] = c[0];
                data[o + 4] = c[1];
                data[o + 5] = c[2];
                data[o + 6] = c[3];
            } else {
                data[o + 3] = baseColor[0];
                data[o + 4] = baseColor[1];
                data[o + 5] = baseColor[2];
                data[o + 6] = baseColor[3];
            }
            pickMap[out] = i;
            out++;
        }
        this.pickIndexMap = pickMap;
        this.points.write(device, out === limited ? data : data.subarray(0, out * 3));
        this.pointCount = out;
        this.dirty = false;
    }

    public compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        const pointsBuffer = this.points.getBuffer();
        if (!this.pipeline || !this.cameraBindGroup || !this.styleBindGroup || !pointsBuffer || this.pointCount < 2) return [];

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
            vertexBuffers: [{ slot: 0, buffer: pointsBuffer }],
            vertexCount: this.pointCount,
            instanceCount: 1
        }];
        if (inspectable && this.pickingPipeline && this.pickingBindGroup) {
            packets.push({
                pass: 'picking',
                sortKey,
                pipeline: this.pickingPipeline,
                bindGroups: [this.cameraBindGroup, this.styleBindGroup, this.pickingBindGroup],
                vertexBuffers: [{ slot: 0, buffer: pointsBuffer }],
                vertexCount: this.pointCount,
                instanceCount: 1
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
        const n = Math.min(x.length, y.length, z.length);
        if (n === 0) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        let zmin = Infinity;
        let zmax = -Infinity;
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
        this.points.destroy();
        this.cameraBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.pickingBuffer?.destroy();
        this.cameraBuffer = null;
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

export function line3d(axis: Axis, x: any, y: any, z: any, opts?: Line3DOpts): Line3DPlot {
    return new Line3DPlot(axis, x, y, z, opts);
}
