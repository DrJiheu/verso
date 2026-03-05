import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../core/gpu_debug';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { computeVertexNormals } from './mesh3d';
import { normalizeCommonPlotOpts, type PlotInspectorContext } from './common_opts';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';

const WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Style {
    color: vec4<f32>,
    opacity: f32,
    _pad0: f32,
    _pad1: f32,
    _pad2: f32,
};
@group(1) @binding(0) var<uniform> u_style : Style;

struct VSOut {
    @builtin(position) Position: vec4<f32>,
    @location(0) normal: vec3<f32>,
    @location(1) color: vec4<f32>,
};

fn rotate_xyz(v: vec3<f32>, r: vec3<f32>) -> vec3<f32> {
    let cx = cos(r.x); let sx = sin(r.x);
    let cy = cos(r.y); let sy = sin(r.y);
    let cz = cos(r.z); let sz = sin(r.z);

    let rx = vec3<f32>(v.x, v.y * cx - v.z * sx, v.y * sx + v.z * cx);
    let ry = vec3<f32>(rx.x * cy + rx.z * sy, rx.y, -rx.x * sy + rx.z * cy);
    let rz = vec3<f32>(ry.x * cz - ry.y * sz, ry.x * sz + ry.y * cz, ry.z);
    return rz;
}

@vertex
fn vs_main(
    @location(0) pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) instance_tsr: vec4<f32>,
    @location(3) instance_rot: vec4<f32>,
    @location(4) instance_color: vec4<f32>
) -> VSOut {
    var out: VSOut;
    let local = rotate_xyz(pos * instance_tsr.w, instance_rot.xyz);
    let world_pos = local + instance_tsr.xyz;
    out.Position = u_camera.view_proj * vec4<f32>(world_pos, 1.0);
    out.normal = rotate_xyz(normal, instance_rot.xyz);
    out.color = instance_color;
    return out;
}

@fragment
fn fs_main(@location(0) normal: vec3<f32>, @location(1) color: vec4<f32>) -> @location(0) vec4<f32> {
    let n = normalize(normal);
    let l = normalize(vec3<f32>(0.42, 0.86, 0.30));
    let ndotl = max(dot(n, l), 0.0);
    let lit = 0.25 + 0.75 * ndotl;
    let final = vec4<f32>(color.rgb * u_style.color.rgb, color.a * u_style.color.a * u_style.opacity);
    let a = final.a;
    return vec4<f32>(final.rgb * lit * a, a);
}
`;

export interface MeshInstances3DOpts {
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
    instanceScales?: Float32Array;
    instanceRotations?: Float32Array; // length n (z-angle) or n*3 (xyz euler)
    instanceColors?: Float32Array; // length n scalar or n*4 rgba
    opacity?: number;
    alpha?: number;
    zorder?: number;
    zOrder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: PlotInspectorContext) => string);
    inspector_hover?: (ctx: PlotInspectorContext) => void;
    inspector_clear?: () => void;
    visible?: boolean;
}

export function normalizeMeshInstances3DOpts(opts: MeshInstances3DOpts = {}): MeshInstances3DOpts {
    const normalized: MeshInstances3DOpts = normalizeCommonPlotOpts({ ...opts });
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

export function buildMeshInstanceData(positions: Float32Array, scales?: Float32Array | null): Float32Array {
    const n = Math.floor(positions.length / 3);
    const out = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
        const p = i * 3;
        const o = i * 4;
        out[o + 0] = positions[p + 0];
        out[o + 1] = positions[p + 1];
        out[o + 2] = positions[p + 2];
        out[o + 3] = scales && i < scales.length ? scales[i] : 1;
    }
    return out;
}

export class MeshInstances3DPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public readonly type = 'meshinstances3d' as const;
    public parentId?: string;
    public name: string;
    public opts: MeshInstances3DOpts;

    private axis: Axis;
    private vertices: Observable<Float32Array>;
    private indices: Observable<Uint32Array>;
    private instances: Observable<Float32Array>;

    private vertexBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX, 'MeshInstances3D.Vertex');
    private indexBuffer = new GrowableBuffer(GPUBufferUsage.INDEX, 'MeshInstances3D.Index');
    private instanceBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX, 'MeshInstances3D.Instance');
    private indexCount = 0;
    private instanceCount = 0;

    private pipeline: GPURenderPipeline | null = null;
    private cameraBuffer: GPUBuffer | null = null;
    private styleBuffer: GPUBuffer | null = null;
    private cameraBindGroup: GPUBindGroup | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private currentSampleCount = 1;

    private dirty = true;
    private subscriptions: (() => void)[] = [];
    private disposed = false;
    private colorMode: 'uniform' | 'rgba' | 'scalar' = 'uniform';
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, vertices: any, indices: any, instances: any, opts: MeshInstances3DOpts = {}) {
        this.axis = axis;
        this.vertices = (isObservable(vertices) ? vertices : new Observable(vertices)) as Observable<Float32Array>;
        this.indices = (isObservable(indices) ? indices : new Observable(indices)) as Observable<Uint32Array>;
        this.instances = (isObservable(instances) ? instances : new Observable(instances)) as Observable<Float32Array>;
        this.opts = normalizeMeshInstances3DOpts(opts);
        this.name = this.opts.name ?? 'MeshInstances3D';
        this.subscriptions.push(
            this.vertices.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.indices.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.instances.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );
        this.axis.enable3D();
        this.axis.addPlot(this);
    }

    public setOpts(opts: MeshInstances3DOpts): void {
        this.opts = normalizeMeshInstances3DOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    public setInstances(instances: Float32Array | Observable<Float32Array>): void {
        this.instances = (isObservable(instances) ? instances : new Observable(instances)) as Observable<Float32Array>;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    private parseColorLike(color: number[] | string | Color | undefined, fallback: [number, number, number, number]): [number, number, number, number] {
        if (color === undefined) return fallback;
        if (color instanceof Color) return color.toArray() as [number, number, number, number];
        return parseColorToRgba(color as number[] | string);
    }

    private resolvePerInstanceColorMode(colorData: Float32Array | null, count: number): 'uniform' | 'rgba' | 'scalar' {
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
            label: 'MeshInstances3D.CameraLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'MeshInstances3D.CameraLayout');
        const styleLayout = createDebugBindGroupLayout(device, {
            label: 'MeshInstances3D.StyleLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'MeshInstances3D.StyleLayout');
        const module = device.createShaderModule({ code: WGSL });
        this.pipeline = createDebugRenderPipeline(device, {
            label: 'MeshInstances3D',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, styleLayout] }),
            vertex: {
                module,
                entryPoint: 'vs_main',
                buffers: [
                    {
                        arrayStride: 24,
                        stepMode: 'vertex',
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: 'float32x3' },
                            { shaderLocation: 1, offset: 12, format: 'float32x3' }
                        ]
                    },
                    {
                        arrayStride: 48,
                        stepMode: 'instance',
                        attributes: [
                            { shaderLocation: 2, offset: 0, format: 'float32x4' },
                            { shaderLocation: 3, offset: 16, format: 'float32x4' },
                            { shaderLocation: 4, offset: 32, format: 'float32x4' }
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
            primitive: { topology: 'triangle-list', cullMode: 'back' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: true,
                depthCompare: 'less'
            },
            multisample: { count: sampleCount }
        }, 'MeshInstances3D');

        this.cameraBuffer = createDebugBuffer(device, {
            label: 'MeshInstances3D.CameraBuffer',
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'MeshInstances3D.CameraBuffer');
        this.styleBuffer = createDebugBuffer(device, {
            label: 'MeshInstances3D.StyleBuffer',
            size: 32,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'MeshInstances3D.StyleBuffer');
        this.cameraBindGroup = createDebugBindGroup(device, {
            label: 'MeshInstances3D.CameraBindGroup',
            layout: cameraLayout,
            entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }]
        }, 'MeshInstances3D.CameraBindGroup');
        this.styleBindGroup = createDebugBindGroup(device, {
            label: 'MeshInstances3D.StyleBindGroup',
            layout: styleLayout,
            entries: [{ binding: 0, resource: { buffer: this.styleBuffer } }]
        }, 'MeshInstances3D.StyleBindGroup');
    }

    private updateGeometry(device: GPUDevice): void {
        if (!this.dirty) return;
        const verts = this.vertices.get();
        const indices = this.indices.get();
        if (verts.length < 9 || indices.length < 3) {
            this.indexCount = 0;
            this.instanceCount = 0;
            this.dirty = false;
            return;
        }
        const normals = computeVertexNormals(verts, indices);
        const interleaved = new Float32Array((verts.length / 3) * 6);
        for (let i = 0; i < verts.length / 3; i++) {
            const v = i * 3;
            const o = i * 6;
            interleaved[o + 0] = verts[v + 0];
            interleaved[o + 1] = verts[v + 1];
            interleaved[o + 2] = verts[v + 2];
            interleaved[o + 3] = normals[v + 0];
            interleaved[o + 4] = normals[v + 1];
            interleaved[o + 5] = normals[v + 2];
        }
        this.vertexBuffer.write(device, interleaved);
        this.indexBuffer.write(device, indices);

        const inst = this.instances.get();
        const n = Math.floor(inst.length / 4);
        const payload = new Float32Array(n * 12);
        const scaleOverrides = this.opts.instanceScales ?? null;
        const rotationData = this.opts.instanceRotations ?? null;
        const colorInputRaw = this.opts.instanceColors
            ?? (this.opts.color instanceof Float32Array ? this.opts.color : null);
        const colorInput = colorInputRaw instanceof Float32Array ? colorInputRaw : null;
        const colorMode = this.resolvePerInstanceColorMode(colorInput, n);
        this.colorMode = colorMode;
        const scalarRange = colorMode === 'scalar' && colorInput
            ? this.resolveScalarColorRange(colorInput, n)
            : { vmin: 0, vmax: 1 };
        this.colorRange = scalarRange;
        const lut = colorMode === 'scalar' ? buildColormapLut(this.opts.colormap ?? 'viridis', 256) : null;
        const uniformColorInput = this.opts.color instanceof Float32Array ? undefined : this.opts.color;
        const baseColor = this.parseColorLike(uniformColorInput as any, [0.35, 0.68, 0.93, 1]);

        for (let i = 0; i < n; i++) {
            const io = i * 4;
            const po = i * 12;
            const sx = scaleOverrides && i < scaleOverrides.length ? scaleOverrides[i] : inst[io + 3];
            payload[po + 0] = inst[io + 0];
            payload[po + 1] = inst[io + 1];
            payload[po + 2] = inst[io + 2];
            payload[po + 3] = Number.isFinite(sx) ? sx : 1;

            if (rotationData) {
                if (rotationData.length >= n * 3) {
                    payload[po + 4] = rotationData[i * 3 + 0];
                    payload[po + 5] = rotationData[i * 3 + 1];
                    payload[po + 6] = rotationData[i * 3 + 2];
                } else if (rotationData.length >= n) {
                    payload[po + 4] = 0;
                    payload[po + 5] = 0;
                    payload[po + 6] = rotationData[i];
                } else {
                    payload[po + 4] = 0;
                    payload[po + 5] = 0;
                    payload[po + 6] = 0;
                }
            } else {
                payload[po + 4] = 0;
                payload[po + 5] = 0;
                payload[po + 6] = 0;
            }
            payload[po + 7] = 0;

            if (colorMode === 'rgba' && colorInput && i * 4 + 3 < colorInput.length) {
                payload[po + 8] = colorInput[i * 4 + 0];
                payload[po + 9] = colorInput[i * 4 + 1];
                payload[po + 10] = colorInput[i * 4 + 2];
                payload[po + 11] = colorInput[i * 4 + 3];
            } else if (colorMode === 'scalar' && colorInput && lut && i < colorInput.length) {
                const c = this.mapScalarColor(colorInput[i], scalarRange, lut);
                payload[po + 8] = c[0];
                payload[po + 9] = c[1];
                payload[po + 10] = c[2];
                payload[po + 11] = c[3];
            } else {
                payload[po + 8] = baseColor[0];
                payload[po + 9] = baseColor[1];
                payload[po + 10] = baseColor[2];
                payload[po + 11] = baseColor[3];
            }
        }

        this.instanceBuffer.write(device, payload);
        this.indexCount = indices.length;
        this.instanceCount = n;
        this.dirty = false;
    }

    public update(device: GPUDevice, width: number, height: number, sampleCount: number): void {
        this.ensurePipeline(device, sampleCount);
        if (!this.cameraBuffer || !this.styleBuffer) return;
        const cam = this.axis.camera3D ?? this.axis.enable3D();
        const plotRect = this.axis.model.getPlotAreaRect(width, height);
        const aspect = Math.max(1e-6, plotRect.w / Math.max(1, plotRect.h));
        const vp = cam.getViewProjectionMatrix(aspect);
        device.queue.writeBuffer(this.cameraBuffer, 0, new Float32Array(vp));
        const uniformColor = this.opts.color instanceof Float32Array
            ? [1, 1, 1, 1]
            : this.parseColorLike(this.opts.color as any, [1, 1, 1, 1]);
        const style = new Float32Array([
            uniformColor[0], uniformColor[1], uniformColor[2], uniformColor[3],
            this.opts.opacity ?? 1,
            0,
            0,
            0
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, style);
        this.updateGeometry(device);
    }

    public compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false || this.disposed) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        const vbo = this.vertexBuffer.getBuffer();
        const ibo = this.indexBuffer.getBuffer();
        const inst = this.instanceBuffer.getBuffer();
        if (!vbo || !ibo || !inst || !this.pipeline || !this.cameraBindGroup || !this.styleBindGroup || this.indexCount === 0 || this.instanceCount === 0) {
            return [];
        }
        const lm = this.axis.annotations?.layerManager;
        const baseSort = lm ? lm.getSortKey(this.id) : 100_000;
        const zOrder = Number.isFinite(this.opts.zOrder) ? (this.opts.zOrder as number) : 0;
        const sortKey = baseSort + zOrder * 1000;
        return [{
            pass: 'main',
            sortKey,
            pipeline: this.pipeline,
            bindGroups: [this.cameraBindGroup, this.styleBindGroup],
            vertexBuffers: [
                { slot: 0, buffer: vbo },
                { slot: 1, buffer: inst }
            ],
            indexBuffer: { buffer: ibo, format: 'uint32', count: this.indexCount },
            instanceCount: this.instanceCount
        }];
    }

    public render(_pass: GPURenderPassEncoder, _canvasWidth: number, _canvasHeight: number): void {
        // Canonical path uses compile().
    }

    public getBounds(): { xmin: number; xmax: number; ymin: number; ymax: number } | null {
        const inst = this.instances.get();
        if (inst.length < 4) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        for (let i = 0; i + 3 < inst.length; i += 4) {
            const x = inst[i + 0];
            const y = inst[i + 1];
            xmin = Math.min(xmin, x);
            xmax = Math.max(xmax, x);
            ymin = Math.min(ymin, y);
            ymax = Math.max(ymax, y);
        }
        return { xmin, xmax, ymin, ymax };
    }

    public getBounds3D(): { xmin: number; xmax: number; ymin: number; ymax: number; zmin: number; zmax: number } | null {
        const inst = this.instances.get();
        if (inst.length < 4) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        let zmin = Infinity;
        let zmax = -Infinity;
        for (let i = 0; i + 3 < inst.length; i += 4) {
            const x = inst[i + 0];
            const y = inst[i + 1];
            const z = inst[i + 2];
            xmin = Math.min(xmin, x);
            xmax = Math.max(xmax, x);
            ymin = Math.min(ymin, y);
            ymax = Math.max(ymax, y);
            zmin = Math.min(zmin, z);
            zmax = Math.max(zmax, z);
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
        this.vertexBuffer.destroy();
        this.indexBuffer.destroy();
        this.instanceBuffer.destroy();
        this.cameraBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.cameraBuffer = null;
        this.styleBuffer = null;
        this.cameraBindGroup = null;
        this.styleBindGroup = null;
        this.pipeline = null;
    }

    public isDisposed(): boolean {
        return this.disposed;
    }
}

export function meshInstances3d(
    axis: Axis,
    vertices: Float32Array | Observable<Float32Array>,
    indices: Uint32Array | Observable<Uint32Array>,
    instances: Float32Array | Observable<Float32Array>,
    opts: MeshInstances3DOpts = {}
): MeshInstances3DPlot {
    return new MeshInstances3DPlot(axis, vertices, indices, instances, opts);
}
