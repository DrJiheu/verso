import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../core/gpu_debug';
import { GlobalIdAllocator } from '../renderer/picking';
import { normalizeCommonPlotOpts, type PlotInspectorContext } from './common_opts';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';

const MESH_WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    light_dir: vec4<f32>,
    light_color: vec4<f32>,
    ambient: vec4<f32>,
    point_light_pos: vec4<f32>,
    point_light_color: vec4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Material {
    base_color: vec4<f32>,
    shading_mode: f32,
    shininess: f32,
    opacity: f32,
    _pad: f32,
};
@group(1) @binding(0) var<uniform> u_material : Material;

struct VSOut {
    @builtin(position) Position: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) vcolor: vec4<f32>,
};

@vertex
fn vs_main(@location(0) pos: vec3<f32>, @location(1) normal: vec3<f32>, @location(2) color: vec4<f32>) -> VSOut {
    var out: VSOut;
    out.world_pos = pos;
    out.normal = normal;
    out.vcolor = color;
    out.Position = u_camera.view_proj * vec4<f32>(pos, 1.0);
    return out;
}

@fragment
fn fs_main(@location(0) world_pos: vec3<f32>, @location(1) normal: vec3<f32>, @location(2) vcolor: vec4<f32>) -> @location(0) vec4<f32> {
    let n = normalize(normal);
    let l = normalize(-u_camera.light_dir.xyz);
    let v = normalize(u_camera.camera_pos.xyz - world_pos);
    let ndotl = max(dot(n, l), 0.0);
    let base = vec4<f32>(vcolor.rgb * u_material.base_color.rgb, vcolor.a * u_material.base_color.a);

    var lit = base.rgb;
    if (u_material.shading_mode > 0.5) {
        let ambient_term = u_camera.ambient.rgb;
        let diffuse = u_camera.light_color.rgb * ndotl;
        var point_diffuse = vec3<f32>(0.0, 0.0, 0.0);
        if (u_camera.point_light_pos.w > 0.0) {
            let to_light = u_camera.point_light_pos.xyz - world_pos;
            let dist2 = max(1e-4, dot(to_light, to_light));
            let lpt = normalize(to_light);
            let ndotl_pt = max(dot(n, lpt), 0.0);
            point_diffuse = u_camera.point_light_color.rgb * (u_camera.point_light_pos.w * ndotl_pt / dist2);
        }
        lit = base.rgb * (ambient_term + diffuse + point_diffuse);
        if (u_material.shading_mode > 1.5) {
            let r = reflect(-l, n);
            let spec = pow(max(dot(r, v), 0.0), max(1.0, u_material.shininess));
            lit = lit + u_camera.light_color.rgb * spec * 0.35;
        }
    }
    let a = base.a * u_material.opacity;
    return vec4<f32>(lit * a, a);
}
`;

const WIRE_WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    light_dir: vec4<f32>,
    light_color: vec4<f32>,
    ambient: vec4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Style {
    color: vec4<f32>,
};
@group(1) @binding(0) var<uniform> u_style : Style;

@vertex
fn vs_main(@location(0) pos: vec3<f32>) -> @builtin(position) vec4<f32> {
    return u_camera.view_proj * vec4<f32>(pos, 1.0);
}

@fragment
fn fs_main() -> @location(0) vec4<f32> {
    let a = u_style.color.a;
    return vec4<f32>(u_style.color.rgb * a, a);
}
`;

const PICKING_WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    light_dir: vec4<f32>,
    light_color: vec4<f32>,
    ambient: vec4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Picking {
    object_id: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};
@group(1) @binding(0) var<uniform> u_picking : Picking;

struct VSOut {
    @builtin(position) Position: vec4<f32>,
    @location(0) @interpolate(flat) vertex_id: u32,
};

@vertex
fn vs_main(@builtin(vertex_index) vertex_id: u32, @location(0) pos: vec3<f32>) -> VSOut {
    var out: VSOut;
    out.Position = u_camera.view_proj * vec4<f32>(pos, 1.0);
    out.vertex_id = vertex_id;
    return out;
}

@fragment
fn fs_main(@location(0) @interpolate(flat) vertex_id: u32) -> @location(0) u32 {
    return (u_picking.object_id << 20u) | (vertex_id & 0xFFFFFu);
}
`;

export type Mesh3DShading = 'unlit' | 'lambert' | 'phong';

export interface Mesh3DOpts {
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
    opacity?: number;
    alpha?: number;
    shading?: Mesh3DShading;
    material?: 'matte' | 'shiny' | 'metallic';
    shininess?: number;
    wireframe?: boolean;
    wireColor?: number[] | string | Color;
    lightDirection?: [number, number, number];
    lightColor?: number[] | string | Color;
    pointLightPosition?: [number, number, number];
    pointLightColor?: number[] | string | Color;
    pointLightIntensity?: number;
    ambient?: number;
    decimateStride?: number;
    maxTriangles?: number;
    clip?: {
        xmin?: number; xmax?: number;
        ymin?: number; ymax?: number;
        zmin?: number; zmax?: number;
    };
    zorder?: number;
    zOrder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: PlotInspectorContext) => string);
    inspector_hover?: (ctx: PlotInspectorContext) => void;
    inspector_clear?: () => void;
    visible?: boolean;
}

export function normalizeMesh3DOpts(opts: Mesh3DOpts = {}): Mesh3DOpts {
    const normalized: Mesh3DOpts = normalizeCommonPlotOpts({ ...opts });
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
    if (opts.material && opts.shading === undefined) {
        if (opts.material === 'matte') normalized.shading = 'lambert';
        else if (opts.material === 'shiny' || opts.material === 'metallic') normalized.shading = 'phong';
    }
    if (opts.material && opts.shininess === undefined) {
        if (opts.material === 'matte') normalized.shininess = 8;
        else if (opts.material === 'shiny') normalized.shininess = 48;
        else if (opts.material === 'metallic') normalized.shininess = 96;
    }
    return normalized;
}

function normalizeVec3(x: number, y: number, z: number): [number, number, number] {
    const len = Math.hypot(x, y, z);
    if (len <= 1e-12) return [0, 1, 0];
    return [x / len, y / len, z / len];
}

function inClip(x: number, y: number, z: number, clip: Mesh3DOpts['clip'] | undefined): boolean {
    if (!clip) return true;
    if (clip.xmin !== undefined && x < clip.xmin) return false;
    if (clip.xmax !== undefined && x > clip.xmax) return false;
    if (clip.ymin !== undefined && y < clip.ymin) return false;
    if (clip.ymax !== undefined && y > clip.ymax) return false;
    if (clip.zmin !== undefined && z < clip.zmin) return false;
    if (clip.zmax !== undefined && z > clip.zmax) return false;
    return true;
}

export function computeVertexNormals(vertices: Float32Array, indices: Uint32Array): Float32Array {
    const nVerts = Math.floor(vertices.length / 3);
    const normals = new Float32Array(nVerts * 3);
    for (let i = 0; i + 2 < indices.length; i += 3) {
        const i0 = indices[i];
        const i1 = indices[i + 1];
        const i2 = indices[i + 2];
        if (i0 >= nVerts || i1 >= nVerts || i2 >= nVerts) continue;
        const a0 = i0 * 3;
        const a1 = i1 * 3;
        const a2 = i2 * 3;
        const ax = vertices[a0 + 0];
        const ay = vertices[a0 + 1];
        const az = vertices[a0 + 2];
        const bx = vertices[a1 + 0];
        const by = vertices[a1 + 1];
        const bz = vertices[a1 + 2];
        const cx = vertices[a2 + 0];
        const cy = vertices[a2 + 1];
        const cz = vertices[a2 + 2];
        const ux = bx - ax;
        const uy = by - ay;
        const uz = bz - az;
        const vx = cx - ax;
        const vy = cy - ay;
        const vz = cz - az;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        normals[a0 + 0] += nx; normals[a0 + 1] += ny; normals[a0 + 2] += nz;
        normals[a1 + 0] += nx; normals[a1 + 1] += ny; normals[a1 + 2] += nz;
        normals[a2 + 0] += nx; normals[a2 + 1] += ny; normals[a2 + 2] += nz;
    }
    for (let i = 0; i < nVerts; i++) {
        const o = i * 3;
        const [nx, ny, nz] = normalizeVec3(normals[o + 0], normals[o + 1], normals[o + 2]);
        normals[o + 0] = nx;
        normals[o + 1] = ny;
        normals[o + 2] = nz;
    }
    return normals;
}

export function buildWireframeIndices(triangleIndices: Uint32Array): Uint32Array {
    const out = new Uint32Array(Math.floor(triangleIndices.length / 3) * 6);
    let p = 0;
    for (let i = 0; i + 2 < triangleIndices.length; i += 3) {
        const i0 = triangleIndices[i];
        const i1 = triangleIndices[i + 1];
        const i2 = triangleIndices[i + 2];
        out[p++] = i0; out[p++] = i1;
        out[p++] = i1; out[p++] = i2;
        out[p++] = i2; out[p++] = i0;
    }
    return out;
}

export class Mesh3DPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public readonly type = 'mesh3d' as const;
    public parentId?: string;
    public name: string;
    public opts: Mesh3DOpts;

    private axis: Axis;
    private vertices: Observable<Float32Array>;
    private indices: Observable<Uint32Array>;
    private normals: Observable<Float32Array | null>;

    private interleavedBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX, 'Mesh3D.Vertex');
    private indexBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.INDEX, 'Mesh3D.Index');
    private wireIndexBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.INDEX, 'Mesh3D.WireIndex');
    private indexCount = 0;
    private wireIndexCount = 0;

    private meshPipeline: GPURenderPipeline | null = null;
    private meshTransparentPipeline: GPURenderPipeline | null = null;
    private wirePipeline: GPURenderPipeline | null = null;
    private pickingPipeline: GPURenderPipeline | null = null;
    private cameraBuffer: GPUBuffer | null = null;
    private materialBuffer: GPUBuffer | null = null;
    private wireStyleBuffer: GPUBuffer | null = null;
    private pickingBuffer: GPUBuffer | null = null;
    private cameraBindGroup: GPUBindGroup | null = null;
    private materialBindGroup: GPUBindGroup | null = null;
    private wireStyleBindGroup: GPUBindGroup | null = null;
    private pickingBindGroup: GPUBindGroup | null = null;
    private currentSampleCount = 1;

    private dirty = true;
    private subscriptions: (() => void)[] = [];
    private disposed = false;
    private objectId: number;
    private colorMode: 'uniform' | 'rgba' | 'scalar' = 'uniform';
    private colorRange = { vmin: 0, vmax: 1 };

    constructor(axis: Axis, vertices: any, indices: any, opts: Mesh3DOpts = {}) {
        this.axis = axis;
        this.vertices = (isObservable(vertices) ? vertices : new Observable(vertices)) as Observable<Float32Array>;
        this.indices = (isObservable(indices) ? indices : new Observable(indices)) as Observable<Uint32Array>;
        this.normals = new Observable<Float32Array | null>(null);
        this.opts = normalizeMesh3DOpts(opts);
        this.name = this.opts.name ?? 'Mesh3D Plot';
        this.objectId = 0;
        this.subscriptions.push(
            this.vertices.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.indices.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.normals.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );
        this.axis.enable3D();
        this.axis.addPlot(this);
        this.refreshPickingMetadata();
    }

    public setNormals(normals: Float32Array | Observable<Float32Array>): void {
        this.normals = (isObservable(normals) ? normals : new Observable(normals)) as Observable<Float32Array | null>;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    public setOpts(opts: Mesh3DOpts): void {
        this.opts = normalizeMesh3DOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    private refreshPickingMetadata(): void {
        this.objectId = GlobalIdAllocator.allocate(this.id, {
            type: 'mesh3d',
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
        plot: Mesh3DPlot;
    } {
        const out = {
            name: this.name,
            index: instanceId,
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
            plot: Mesh3DPlot;
        };

        const verts = this.vertices.get();
        const o = instanceId * 3;
        if (o + 2 < verts.length) {
            out.x = verts[o + 0];
            out.y = verts[o + 1];
            out.z = verts[o + 2];
            out.worldX = out.x;
            out.worldY = out.y;
            out.worldZ = out.z;
        }
        return out;
    }

    private parseColorLike(color: number[] | string | Color | undefined, fallback: [number, number, number, number]): [number, number, number, number] {
        if (color === undefined) return fallback;
        if (color instanceof Color) return color.toArray() as [number, number, number, number];
        return parseColorToRgba(color as number[] | string);
    }

    private resolvePerVertexColorMode(colorData: Float32Array | null, vertexCount: number): 'uniform' | 'rgba' | 'scalar' {
        if (!colorData || vertexCount <= 0) return 'uniform';
        if (colorData.length >= vertexCount * 4 && colorData.length % 4 === 0) return 'rgba';
        if (colorData.length >= vertexCount) return 'scalar';
        return 'uniform';
    }

    private resolveScalarColorRange(colorData: Float32Array, vertexCount: number): { vmin: number; vmax: number } {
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
            const n = Math.min(vertexCount, colorData.length);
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

    private ensurePipelines(device: GPUDevice, sampleCount: number): void {
        if (this.meshPipeline && this.meshTransparentPipeline && this.wirePipeline && this.currentSampleCount === sampleCount) return;
        this.currentSampleCount = sampleCount;

        const cameraLayout = createDebugBindGroupLayout(device, {
            label: 'Mesh3D.CameraLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Mesh3D.CameraLayout');
        const materialLayout = createDebugBindGroupLayout(device, {
            label: 'Mesh3D.MaterialLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Mesh3D.MaterialLayout');
        const wireStyleLayout = createDebugBindGroupLayout(device, {
            label: 'Mesh3D.WireStyleLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Mesh3D.WireStyleLayout');
        const pickingLayout = createDebugBindGroupLayout(device, {
            label: 'Mesh3D.PickingLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Mesh3D.PickingLayout');

        const meshModule = device.createShaderModule({ code: MESH_WGSL });
        this.meshPipeline = createDebugRenderPipeline(device, {
            label: 'Mesh3D.Mesh',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, materialLayout] }),
            vertex: {
                module: meshModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 40,
                    stepMode: 'vertex',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x3' },
                        { shaderLocation: 1, offset: 12, format: 'float32x3' },
                        { shaderLocation: 2, offset: 24, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: meshModule,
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
        }, 'Mesh3D.Mesh');

        this.meshTransparentPipeline = createDebugRenderPipeline(device, {
            label: 'Mesh3D.Mesh.Transparent',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, materialLayout] }),
            vertex: {
                module: meshModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 40,
                    stepMode: 'vertex',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x3' },
                        { shaderLocation: 1, offset: 12, format: 'float32x3' },
                        { shaderLocation: 2, offset: 24, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: meshModule,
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
                depthWriteEnabled: false,
                depthCompare: 'less-equal'
            },
            multisample: { count: sampleCount }
        }, 'Mesh3D.Mesh.Transparent');

        const wireModule = device.createShaderModule({ code: WIRE_WGSL });
        this.wirePipeline = createDebugRenderPipeline(device, {
            label: 'Mesh3D.Wire',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, wireStyleLayout] }),
            vertex: {
                module: wireModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 40,
                    stepMode: 'vertex',
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }]
                }]
            },
            fragment: {
                module: wireModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            primitive: { topology: 'line-list' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'less-equal'
            },
            multisample: { count: sampleCount }
        }, 'Mesh3D.Wire');

        const pickingModule = device.createShaderModule({ code: PICKING_WGSL });
        this.pickingPipeline = createDebugRenderPipeline(device, {
            label: 'Mesh3D.Picking',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, pickingLayout] }),
            vertex: {
                module: pickingModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 40,
                    stepMode: 'vertex',
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }]
                }]
            },
            fragment: {
                module: pickingModule,
                entryPoint: 'fs_main',
                targets: [{ format: 'r32uint' }]
            },
            primitive: { topology: 'triangle-list', cullMode: 'back' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: true,
                depthCompare: 'less'
            }
        }, 'Mesh3D.Picking');

        this.cameraBuffer = createDebugBuffer(device, {
            label: 'Mesh3D.CameraBuffer',
            size: 160,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Mesh3D.CameraBuffer');
        this.materialBuffer = createDebugBuffer(device, {
            label: 'Mesh3D.MaterialBuffer',
            size: 32,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Mesh3D.MaterialBuffer');
        this.wireStyleBuffer = createDebugBuffer(device, {
            label: 'Mesh3D.WireStyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Mesh3D.WireStyleBuffer');
        this.pickingBuffer = createDebugBuffer(device, {
            label: 'Mesh3D.PickingBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Mesh3D.PickingBuffer');

        this.cameraBindGroup = createDebugBindGroup(device, {
            label: 'Mesh3D.CameraBindGroup',
            layout: cameraLayout,
            entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }]
        }, 'Mesh3D.CameraBindGroup');
        this.materialBindGroup = createDebugBindGroup(device, {
            label: 'Mesh3D.MaterialBindGroup',
            layout: materialLayout,
            entries: [{ binding: 0, resource: { buffer: this.materialBuffer } }]
        }, 'Mesh3D.MaterialBindGroup');
        this.wireStyleBindGroup = createDebugBindGroup(device, {
            label: 'Mesh3D.WireStyleBindGroup',
            layout: wireStyleLayout,
            entries: [{ binding: 0, resource: { buffer: this.wireStyleBuffer } }]
        }, 'Mesh3D.WireStyleBindGroup');
        this.pickingBindGroup = createDebugBindGroup(device, {
            label: 'Mesh3D.PickingBindGroup',
            layout: pickingLayout,
            entries: [{ binding: 0, resource: { buffer: this.pickingBuffer } }]
        }, 'Mesh3D.PickingBindGroup');
    }

    private updateGeometry(device: GPUDevice): void {
        if (!this.dirty) return;
        const vertices = this.vertices.get();
        const indicesSrc = this.indices.get();
        if (vertices.length % 3 !== 0 || indicesSrc.length === 0) {
            this.indexCount = 0;
            this.wireIndexCount = 0;
            this.dirty = false;
            return;
        }

        let normals = this.normals.get();
        if (!normals || normals.length !== vertices.length) {
            normals = computeVertexNormals(vertices, indicesSrc);
        }

        const nVerts = vertices.length / 3;
        const interleaved = new Float32Array(nVerts * 10);
        const colorRaw = this.opts.color;
        const colorArray = colorRaw instanceof Float32Array ? colorRaw : null;
        const isUniformColor = (typeof colorRaw === 'string')
            || (colorRaw instanceof Color)
            || (Array.isArray(colorRaw) && colorRaw.length <= 4)
            || colorRaw === undefined;
        const baseColor = isUniformColor
            ? this.parseColorLike(colorRaw as any, [0.7, 0.75, 0.82, 1])
            : [0.7, 0.75, 0.82, 1];
        const colorMode = this.resolvePerVertexColorMode(colorArray, nVerts);
        this.colorMode = colorMode;
        const scalarRange = colorMode === 'scalar' && colorArray
            ? this.resolveScalarColorRange(colorArray, nVerts)
            : { vmin: 0, vmax: 1 };
        this.colorRange = scalarRange;
        const lut = colorMode === 'scalar' ? buildColormapLut(this.opts.colormap ?? 'viridis', 256) : null;

        for (let i = 0; i < nVerts; i++) {
            const p = i * 3;
            const o = i * 10;
            interleaved[o + 0] = vertices[p + 0];
            interleaved[o + 1] = vertices[p + 1];
            interleaved[o + 2] = vertices[p + 2];
            interleaved[o + 3] = normals[p + 0];
            interleaved[o + 4] = normals[p + 1];
            interleaved[o + 5] = normals[p + 2];
            if (colorMode === 'rgba' && colorArray && i * 4 + 3 < colorArray.length) {
                interleaved[o + 6] = colorArray[i * 4 + 0];
                interleaved[o + 7] = colorArray[i * 4 + 1];
                interleaved[o + 8] = colorArray[i * 4 + 2];
                interleaved[o + 9] = colorArray[i * 4 + 3];
            } else if (colorMode === 'scalar' && colorArray && lut && i < colorArray.length) {
                const c = this.mapScalarColor(colorArray[i], scalarRange, lut);
                interleaved[o + 6] = c[0];
                interleaved[o + 7] = c[1];
                interleaved[o + 8] = c[2];
                interleaved[o + 9] = c[3];
            } else {
                interleaved[o + 6] = baseColor[0];
                interleaved[o + 7] = baseColor[1];
                interleaved[o + 8] = baseColor[2];
                interleaved[o + 9] = baseColor[3];
            }
        }
        const triCountSrc = Math.floor(indicesSrc.length / 3);
        const stride = Math.max(1, Math.floor(this.opts.decimateStride ?? 1));
        const maxTriangles = Math.max(1, Math.floor(this.opts.maxTriangles ?? Number.MAX_SAFE_INTEGER));
        const triCountCap = Math.min(Math.ceil(triCountSrc / stride), maxTriangles);
        const indices = new Uint32Array(triCountCap * 3);
        let outTri = 0;
        for (let tri = 0; tri < triCountSrc && outTri < triCountCap; tri += stride) {
            const src = tri * 3;
            const i0 = indicesSrc[src + 0];
            const i1 = indicesSrc[src + 1];
            const i2 = indicesSrc[src + 2];
            if (i0 >= nVerts || i1 >= nVerts || i2 >= nVerts) continue;

            if (this.opts.clip) {
                const v0o = i0 * 3;
                const v1o = i1 * 3;
                const v2o = i2 * 3;
                const in0 = inClip(vertices[v0o + 0], vertices[v0o + 1], vertices[v0o + 2], this.opts.clip);
                const in1 = inClip(vertices[v1o + 0], vertices[v1o + 1], vertices[v1o + 2], this.opts.clip);
                const in2 = inClip(vertices[v2o + 0], vertices[v2o + 1], vertices[v2o + 2], this.opts.clip);
                if (!in0 && !in1 && !in2) continue;
            }

            const dst = outTri * 3;
            indices[dst + 0] = i0;
            indices[dst + 1] = i1;
            indices[dst + 2] = i2;
            outTri++;
        }

        const finalIndices = outTri === triCountCap ? indices : indices.subarray(0, outTri * 3);
        this.interleavedBuffer.write(device, interleaved);
        this.indexBuffer.write(device, finalIndices);
        this.indexCount = finalIndices.length;

        if (this.opts.wireframe) {
            const wire = buildWireframeIndices(finalIndices);
            this.wireIndexBuffer.write(device, wire);
            this.wireIndexCount = wire.length;
        } else {
            this.wireIndexCount = 0;
        }
        this.dirty = false;
    }

    private updateUniforms(device: GPUDevice, width: number, height: number): void {
        if (!this.cameraBuffer || !this.materialBuffer || !this.wireStyleBuffer || !this.pickingBuffer) return;
        const cam = this.axis.camera3D ?? this.axis.enable3D();
        const plotRect = this.axis.model.getPlotAreaRect(width, height);
        const aspect = Math.max(1e-6, plotRect.w / Math.max(1, plotRect.h));
        const viewProj = cam.getViewProjectionMatrix(aspect);
        const eye = cam.getPosition();
        const lightDirRaw = this.opts.lightDirection ?? [0.35, 0.85, 0.25];
        const [lx, ly, lz] = normalizeVec3(lightDirRaw[0], lightDirRaw[1], lightDirRaw[2]);
        const lightColor = Color.parse(this.opts.lightColor || [1, 1, 1, 1]).toArray();
        const pointLightPos = this.opts.pointLightPosition ?? [0, 0, 0];
        const pointLightColor = Color.parse(this.opts.pointLightColor || [1, 1, 1, 1]).toArray();
        const pointLightIntensity = Math.max(0, this.opts.pointLightIntensity ?? 0);
        const ambient = Math.max(0, Math.min(1, this.opts.ambient ?? 0.2));

        const cameraData = new Float32Array(40);
        cameraData.set(viewProj, 0);
        cameraData.set([eye[0], eye[1], eye[2], 1], 16);
        cameraData.set([lx, ly, lz, 0], 20);
        cameraData.set([lightColor[0], lightColor[1], lightColor[2], lightColor[3]], 24);
        cameraData.set([ambient, ambient, ambient, 1], 28);
        cameraData.set([pointLightPos[0], pointLightPos[1], pointLightPos[2], pointLightIntensity], 32);
        cameraData.set([pointLightColor[0], pointLightColor[1], pointLightColor[2], pointLightColor[3]], 36);
        device.queue.writeBuffer(this.cameraBuffer, 0, cameraData);

        const colorInput = this.opts.color;
        const uniformColor = (colorInput instanceof Float32Array)
            ? [1, 1, 1, 1]
            : Color.parse(colorInput || [0.7, 0.75, 0.82, 1]).toArray();
        const shading = this.opts.shading ?? 'lambert';
        const shadingMode = shading === 'unlit' ? 0 : (shading === 'lambert' ? 1 : 2);
        const materialData = new Float32Array([
            uniformColor[0], uniformColor[1], uniformColor[2], uniformColor[3],
            shadingMode,
            this.opts.shininess ?? 32,
            this.opts.opacity ?? 1,
            0
        ]);
        device.queue.writeBuffer(this.materialBuffer, 0, materialData);

        const wireColor = Color.parse(this.opts.wireColor || [0, 0, 0, 0.55]).toArray();
        device.queue.writeBuffer(this.wireStyleBuffer, 0, new Float32Array(wireColor));
        device.queue.writeBuffer(this.pickingBuffer, 0, new Uint32Array([this.objectId, 0, 0, 0]));
    }

    public update(device: GPUDevice, width: number, height: number, sampleCount: number): void {
        this.ensurePipelines(device, sampleCount);
        this.updateGeometry(device);
        this.updateUniforms(device, width, height);
    }

    public compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);

        const vbo = this.interleavedBuffer.getBuffer();
        const ibo = this.indexBuffer.getBuffer();
        if (!this.meshPipeline || !this.meshTransparentPipeline || !this.cameraBindGroup || !this.materialBindGroup || !vbo || !ibo || this.indexCount === 0) return [];
        const lm = this.axis.annotations?.layerManager;
        const baseSort = lm ? lm.getSortKey(this.id) : 100_000;
        const zOrder = Number.isFinite(this.opts.zOrder) ? (this.opts.zOrder as number) : 0;
        const sortKey = baseSort + zOrder * 1000;
        const inspectable = this.opts.inspectable !== false;
        const opacity = Math.max(0, Math.min(1, this.opts.opacity ?? 1));
        const transparent = opacity < 0.999;
        let meshSortKey = sortKey;
        if (transparent && this.axis.camera3D) {
            const bounds = this.getBounds3D();
            if (bounds) {
                const cx = (bounds.xmin + bounds.xmax) * 0.5;
                const cy = (bounds.ymin + bounds.ymax) * 0.5;
                const cz = (bounds.zmin + bounds.zmax) * 0.5;
                const eye = this.axis.camera3D.getPosition();
                const dist = Math.hypot(cx - eye[0], cy - eye[1], cz - eye[2]);
                // Farther transparent meshes should be drawn first.
                meshSortKey = sortKey + 50_000 + (1_000_000 - Math.min(999_999, dist * 1000));
            } else {
                meshSortKey = sortKey + 50_000;
            }
        }

        const packets: DrawPacket[] = [{
            pass: 'main',
            sortKey: meshSortKey,
            pipeline: transparent ? this.meshTransparentPipeline : this.meshPipeline,
            bindGroups: [this.cameraBindGroup, this.materialBindGroup],
            vertexBuffers: [{ slot: 0, buffer: vbo }],
            indexBuffer: {
                buffer: ibo,
                format: 'uint32',
                count: this.indexCount
            },
            instanceCount: 1
        }];

        if (inspectable && this.pickingPipeline && this.pickingBindGroup) {
            packets.push({
                pass: 'picking',
                sortKey,
                pipeline: this.pickingPipeline,
                bindGroups: [this.cameraBindGroup, this.pickingBindGroup],
                vertexBuffers: [{ slot: 0, buffer: vbo }],
                indexBuffer: {
                    buffer: ibo,
                    format: 'uint32',
                    count: this.indexCount
                },
                instanceCount: 1
            });
        }

        if (this.opts.wireframe && this.wirePipeline && this.wireStyleBindGroup && this.wireIndexCount > 0) {
            const wbo = this.wireIndexBuffer.getBuffer();
            if (wbo) {
                packets.push({
                    pass: 'main',
                    sortKey: meshSortKey + 1,
                    pipeline: this.wirePipeline,
                    bindGroups: [this.cameraBindGroup, this.wireStyleBindGroup],
                    vertexBuffers: [{ slot: 0, buffer: vbo }],
                    indexBuffer: {
                        buffer: wbo,
                        format: 'uint32',
                        count: this.wireIndexCount
                    },
                    instanceCount: 1
                });
            }
        }
        return packets;
    }

    public render(_pass: GPURenderPassEncoder, _canvasWidth: number, _canvasHeight: number): void {
        // Canonical path uses compile().
    }

    public getBounds(): { xmin: number; xmax: number; ymin: number; ymax: number } | null {
        const vertices = this.vertices.get();
        if (vertices.length < 3) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        for (let i = 0; i + 2 < vertices.length; i += 3) {
            xmin = Math.min(xmin, vertices[i + 0]);
            xmax = Math.max(xmax, vertices[i + 0]);
            ymin = Math.min(ymin, vertices[i + 1]);
            ymax = Math.max(ymax, vertices[i + 1]);
        }
        return { xmin, xmax, ymin, ymax };
    }

    public getBounds3D(): { xmin: number; xmax: number; ymin: number; ymax: number; zmin: number; zmax: number } | null {
        const vertices = this.vertices.get();
        if (vertices.length < 3) return null;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        let zmin = Infinity;
        let zmax = -Infinity;
        for (let i = 0; i + 2 < vertices.length; i += 3) {
            const x = vertices[i + 0];
            const y = vertices[i + 1];
            const z = vertices[i + 2];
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
        this.interleavedBuffer.destroy();
        this.indexBuffer.destroy();
        this.wireIndexBuffer.destroy();
        this.cameraBuffer?.destroy();
        this.materialBuffer?.destroy();
        this.wireStyleBuffer?.destroy();
        this.pickingBuffer?.destroy();
        this.cameraBuffer = null;
        this.materialBuffer = null;
        this.wireStyleBuffer = null;
        this.pickingBuffer = null;
        this.cameraBindGroup = null;
        this.materialBindGroup = null;
        this.wireStyleBindGroup = null;
        this.pickingBindGroup = null;
        this.meshPipeline = null;
        this.meshTransparentPipeline = null;
        this.wirePipeline = null;
        this.pickingPipeline = null;
    }

    public isDisposed(): boolean {
        return this.disposed;
    }
}

export function mesh3d(axis: Axis, vertices: any, indices: any, opts?: Mesh3DOpts): Mesh3DPlot {
    return new Mesh3DPlot(axis, vertices, indices, opts);
}
