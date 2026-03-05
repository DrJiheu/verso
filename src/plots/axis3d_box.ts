import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../core/gpu_debug';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { generateTicks } from '../scene/ticks';
import type { ScaleType } from '../scene/axis_model';

type Vec3 = [number, number, number];

export interface Axis3DBounds {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    zmin: number;
    zmax: number;
}

export interface Axis3DBoxOptions {
    visible: boolean;
    showSpines: boolean;
    showTicks: boolean;
    showLabels: boolean;
    xAxis: boolean;
    yAxis: boolean;
    zAxis: boolean;
    color: number[] | string | Color;
    tickLengthScale: number;
    labelScale: number;
    zTitle: string;
}

export const defaultAxis3DBoxOptions: Axis3DBoxOptions = {
    visible: true,
    showSpines: true,
    showTicks: true,
    showLabels: true,
    xAxis: true,
    yAxis: true,
    zAxis: true,
    color: [0.12, 0.18, 0.26, 0.72],
    tickLengthScale: 0.02,
    labelScale: 1,
    zTitle: 'Z'
};

export interface Axis3DAnchorFrame {
    origin: Vec3;
    center: Vec3;
    xEdge: { start: Vec3; end: Vec3 };
    yEdge: { start: Vec3; end: Vec3 };
    zEdge: { start: Vec3; end: Vec3 };
}

function mix(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function length3(v: Vec3): number {
    return Math.hypot(v[0], v[1], v[2]);
}

function normalize3(v: Vec3): Vec3 {
    const len = length3(v);
    if (len <= 1e-12) return [0, 1, 0];
    return [v[0] / len, v[1] / len, v[2] / len];
}

export function getAxis3DCorners(bounds: Axis3DBounds): Vec3[] {
    const { xmin, xmax, ymin, ymax, zmin, zmax } = bounds;
    return [
        [xmin, ymin, zmin],
        [xmax, ymin, zmin],
        [xmin, ymax, zmin],
        [xmax, ymax, zmin],
        [xmin, ymin, zmax],
        [xmax, ymin, zmax],
        [xmin, ymax, zmax],
        [xmax, ymax, zmax]
    ];
}

export function resolveAxis3DAnchorFrame(bounds: Axis3DBounds, cameraPos: Vec3): Axis3DAnchorFrame {
    const corners = getAxis3DCorners(bounds);
    let origin = corners[0];
    let best = Infinity;
    for (const c of corners) {
        const dx = c[0] - cameraPos[0];
        const dy = c[1] - cameraPos[1];
        const dz = c[2] - cameraPos[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best) {
            best = d2;
            origin = c;
        }
    }

    const xEnd: Vec3 = [
        Math.abs(origin[0] - bounds.xmin) < 1e-9 ? bounds.xmax : bounds.xmin,
        origin[1],
        origin[2]
    ];
    const yEnd: Vec3 = [
        origin[0],
        Math.abs(origin[1] - bounds.ymin) < 1e-9 ? bounds.ymax : bounds.ymin,
        origin[2]
    ];
    const zEnd: Vec3 = [
        origin[0],
        origin[1],
        Math.abs(origin[2] - bounds.zmin) < 1e-9 ? bounds.zmax : bounds.zmin
    ];

    return {
        origin,
        center: [
            (bounds.xmin + bounds.xmax) * 0.5,
            (bounds.ymin + bounds.ymax) * 0.5,
            (bounds.zmin + bounds.zmax) * 0.5
        ],
        xEdge: { start: origin, end: xEnd },
        yEdge: { start: origin, end: yEnd },
        zEdge: { start: origin, end: zEnd }
    };
}

function pointOnAxisEdge(frame: Axis3DAnchorFrame, axisName: 'x' | 'y' | 'z', value: number): Vec3 {
    if (axisName === 'x') return [value, frame.origin[1], frame.origin[2]];
    if (axisName === 'y') return [frame.origin[0], value, frame.origin[2]];
    return [frame.origin[0], frame.origin[1], value];
}

function valueToTickList(min: number, max: number, scale: ScaleType, linearThresh: number): number[] {
    const ticks = generateTicks(min, max, {
        scale,
        linearThresh,
        pixelSpan: 260,
        targetPx: 70,
        minCount: 4,
        maxCount: 10,
        includeZero: true
    });
    return ticks.major;
}

const WGSL = `
struct Camera {
    view_proj: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> u_camera : Camera;

struct Style {
    color: vec4<f32>,
};
@group(1) @binding(0) var<uniform> u_style : Style;

@vertex
fn vs_main(@location(0) pos : vec3<f32>) -> @builtin(position) vec4<f32> {
    return u_camera.view_proj * vec4<f32>(pos, 1.0);
}

@fragment
fn fs_main() -> @location(0) vec4<f32> {
    let a = u_style.color.a;
    return vec4<f32>(u_style.color.rgb * a, a);
}
`;

interface Axis3DHost {
    id: string;
    name?: string;
    camera3D: {
        getViewProjectionMatrix: (aspect: number) => Float32Array;
        getPosition: () => [number, number, number];
    } | null;
    model: {
        getPlotAreaRect: (w: number, h: number) => { x: number; y: number; w: number; h: number };
    };
    xScale: ScaleType;
    yScale: ScaleType;
    xLinearThresh: number;
    yLinearThresh: number;
    get3DBounds: () => Axis3DBounds | null;
}

export class Axis3DBoxPlot implements Renderable, Compilable {
    public id: string;
    public readonly type = 'axis3d-box' as const;
    public name = 'Axis 3D Box';
    public internal = true;
    public opts: Axis3DBoxOptions;

    private axis: Axis3DHost;
    private pipeline: GPURenderPipeline | null = null;
    private cameraBuffer: GPUBuffer | null = null;
    private styleBuffer: GPUBuffer | null = null;
    private cameraBindGroup: GPUBindGroup | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private currentSampleCount = 1;
    private vertices: GrowableBuffer;
    private vertexCount = 0;
    private disposed = false;

    constructor(axis: Axis3DHost, opts?: Partial<Axis3DBoxOptions>) {
        this.axis = axis;
        this.id = `${axis.id}-axis3dbox`;
        this.opts = { ...defaultAxis3DBoxOptions, ...(opts ?? {}) };
        const vertexUsage = typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage.VERTEX : 0;
        this.vertices = new GrowableBuffer(vertexUsage, 'Axis3DBox.Vertices');
    }

    public setOptions(opts: Partial<Axis3DBoxOptions>): void {
        this.setOpts(opts);
    }

    public setOpts(opts: Partial<Axis3DBoxOptions> & { zOrder?: number }): void {
        const { zOrder, ...rest } = opts as Partial<Axis3DBoxOptions> & { zOrder?: number };
        this.opts = { ...this.opts, ...rest };
        if (typeof zOrder === 'number') {
            (this.opts as any).zOrder = zOrder;
        }
    }

    private ensurePipeline(device: GPUDevice, sampleCount: number): void {
        if (this.pipeline && this.currentSampleCount === sampleCount) return;
        this.currentSampleCount = sampleCount;
        const cameraLayout = createDebugBindGroupLayout(device, {
            label: 'Axis3DBox.CameraLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'Axis3DBox.CameraLayout');
        const styleLayout = createDebugBindGroupLayout(device, {
            label: 'Axis3DBox.StyleLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Axis3DBox.StyleLayout');
        const module = device.createShaderModule({ code: WGSL });
        this.pipeline = createDebugRenderPipeline(device, {
            label: 'Axis3DBox',
            layout: device.createPipelineLayout({ bindGroupLayouts: [cameraLayout, styleLayout] }),
            vertex: {
                module,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 12,
                    stepMode: 'vertex',
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }]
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
            primitive: { topology: 'line-list' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'less'
            },
            multisample: { count: sampleCount }
        }, 'Axis3DBox');

        this.cameraBuffer = createDebugBuffer(device, {
            label: 'Axis3DBox.CameraBuffer',
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis3DBox.CameraBuffer');
        this.styleBuffer = createDebugBuffer(device, {
            label: 'Axis3DBox.StyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis3DBox.StyleBuffer');
        this.cameraBindGroup = createDebugBindGroup(device, {
            label: 'Axis3DBox.CameraBindGroup',
            layout: cameraLayout,
            entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }]
        }, 'Axis3DBox.CameraBindGroup');
        this.styleBindGroup = createDebugBindGroup(device, {
            label: 'Axis3DBox.StyleBindGroup',
            layout: styleLayout,
            entries: [{ binding: 0, resource: { buffer: this.styleBuffer } }]
        }, 'Axis3DBox.StyleBindGroup');
    }

    private pushSegment(out: number[], a: Vec3, b: Vec3): void {
        out.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }

    private buildLineVertices(bounds: Axis3DBounds, cameraPos: Vec3): Float32Array {
        const out: number[] = [];
        const { xmin, xmax, ymin, ymax, zmin, zmax } = bounds;
        const corners = getAxis3DCorners(bounds);
        const axisEdges = {
            x: [[0, 1], [2, 3], [4, 5], [6, 7]] as Array<[number, number]>,
            y: [[0, 2], [1, 3], [4, 6], [5, 7]] as Array<[number, number]>,
            z: [[0, 4], [1, 5], [2, 6], [3, 7]] as Array<[number, number]>
        };

        if (this.opts.showSpines) {
            if (this.opts.xAxis) {
                for (const [a, b] of axisEdges.x) this.pushSegment(out, corners[a], corners[b]);
            }
            if (this.opts.yAxis) {
                for (const [a, b] of axisEdges.y) this.pushSegment(out, corners[a], corners[b]);
            }
            if (this.opts.zAxis) {
                for (const [a, b] of axisEdges.z) this.pushSegment(out, corners[a], corners[b]);
            }
        }

        if (!this.opts.showTicks) {
            return new Float32Array(out);
        }

        const frame = resolveAxis3DAnchorFrame(bounds, cameraPos);
        const diag = Math.hypot(xmax - xmin, ymax - ymin, zmax - zmin);
        const tickLen = Math.max(1e-5, diag * Math.max(1e-4, this.opts.tickLengthScale));
        const center = frame.center;
        const epsilon = Math.max(1e-9, diag * 1e-6);

        const appendAxisTicks = (axisName: 'x' | 'y' | 'z', values: number[]) => {
            for (const value of values) {
                const p = pointOnAxisEdge(frame, axisName, value);
                const isEndpoint = axisName === 'x'
                    ? Math.abs(value - xmin) <= epsilon || Math.abs(value - xmax) <= epsilon
                    : axisName === 'y'
                        ? Math.abs(value - ymin) <= epsilon || Math.abs(value - ymax) <= epsilon
                        : Math.abs(value - zmin) <= epsilon || Math.abs(value - zmax) <= epsilon;
                if (isEndpoint) continue;
                const outward = normalize3([p[0] - center[0], p[1] - center[1], p[2] - center[2]]);
                const q: Vec3 = [
                    p[0] + outward[0] * tickLen,
                    p[1] + outward[1] * tickLen,
                    p[2] + outward[2] * tickLen
                ];
                this.pushSegment(out, p, q);
            }
        };

        if (this.opts.xAxis) {
            appendAxisTicks('x', valueToTickList(xmin, xmax, this.axis.xScale, this.axis.xLinearThresh));
        }
        if (this.opts.yAxis) {
            appendAxisTicks('y', valueToTickList(ymin, ymax, this.axis.yScale, this.axis.yLinearThresh));
        }
        if (this.opts.zAxis) {
            appendAxisTicks('z', valueToTickList(zmin, zmax, 'linear', 1));
        }

        return new Float32Array(out);
    }

    public update(device: GPUDevice, width: number, height: number, sampleCount: number): void {
        this.ensurePipeline(device, sampleCount);
        if (!this.cameraBuffer || !this.styleBuffer) return;
        const cam = this.axis.camera3D;
        if (!cam) return;

        const plotRect = this.axis.model.getPlotAreaRect(width, height);
        const aspect = Math.max(1e-6, plotRect.w / Math.max(1, plotRect.h));
        const vp = cam.getViewProjectionMatrix(aspect);
        const vpData = new Float32Array(16);
        vpData.set(vp);
        device.queue.writeBuffer(this.cameraBuffer, 0, vpData);

        const color = Color.parse(this.opts.color).toArray();
        device.queue.writeBuffer(this.styleBuffer, 0, new Float32Array(color));

        const bounds = this.axis.get3DBounds();
        if (!bounds) {
            this.vertexCount = 0;
            return;
        }

        const verts = this.buildLineVertices(bounds, cam.getPosition());
        this.vertices.write(device, verts);
        this.vertexCount = Math.floor(verts.length / 3);
    }

    public compile(ctx: CompileContext): DrawPacket[] {
        if (!this.opts.visible || this.disposed) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        const vb = this.vertices.getBuffer();
        if (!vb || !this.pipeline || !this.cameraBindGroup || !this.styleBindGroup || this.vertexCount <= 0) {
            return [];
        }
        return [{
            pass: 'main',
            sortKey: 360_000,
            pipeline: this.pipeline,
            bindGroups: [this.cameraBindGroup, this.styleBindGroup],
            vertexBuffers: [{ slot: 0, buffer: vb }],
            vertexCount: this.vertexCount,
            instanceCount: 1
        }];
    }

    public render(_pass: GPURenderPassEncoder, _canvasWidth: number, _canvasHeight: number): void {
        // Canonical path uses compile().
    }

    public getBounds(): { xmin: number; xmax: number; ymin: number; ymax: number } | null {
        const b = this.axis.get3DBounds();
        if (!b) return null;
        return { xmin: b.xmin, xmax: b.xmax, ymin: b.ymin, ymax: b.ymax };
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.vertices.destroy();
        this.cameraBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.cameraBuffer = null;
        this.styleBuffer = null;
        this.cameraBindGroup = null;
        this.styleBindGroup = null;
        this.pipeline = null;
        this.vertexCount = 0;
    }

    public isDisposed(): boolean {
        return this.disposed;
    }
}

export function computeAxisValueAtT(min: number, max: number, t: number): number {
    return mix(min, max, t);
}
