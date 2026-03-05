/**
 * AnnotationShapeCompiler - GPU rendering for annotation shapes
 * 
 * Handles:
 * - Band annotations (horizontal/vertical regions)
 * - Box annotations (rectangular regions)
 * - Line annotations (with optional arrows)
 */

import type { DrawPacket, CompileContext } from '../renderer/draw_packet';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../core/gpu_debug';
import { snapDevicePixel } from '../core/config';
import { transformValue } from '../scene/ticks';
import { GlobalIdAllocator } from '../renderer/picking';
import type { CoordRef } from './annotations';

// === Types ===

export interface BandShape {
    id: string;
    type: 'band';
    direction: 'horizontal' | 'vertical';
    min: number;  // Data coords
    max: number;
    color: [number, number, number, number];
    opacity?: number;
    batchGroup?: string;
}

export interface BoxShape {
    id: string;
    type: 'box';
    x1: number;  // Data coords
    y1: number;
    x2: number;
    y2: number;
    fillColor: [number, number, number, number];
    borderColor?: [number, number, number, number];
    borderWidth?: number;
    batchGroup?: string;
}

export interface LineShape {
    id: string;
    type: 'line';
    x1: number;  // Data coords
    y1: number;
    x2: number;
    y2: number;
    color: [number, number, number, number];
    width?: number;
    arrowStart?: boolean;
    arrowEnd?: boolean;
    batchGroup?: string;
}

export interface PixelBoxShape {
    id: string;
    type: 'pixel-box';
    x: number; // Data coords
    y: number;
    ref?: CoordRef;
    width: number; // Pixels
    height: number;
    fillColor: [number, number, number, number];
    borderColor?: [number, number, number, number];
    borderWidth?: number;
    rotation?: number; // Degrees
    boxStyle?: string;
    rounding?: number;
    toothSize?: number;
    useAnalytic?: boolean;
    disableSnap?: boolean;
    batchGroup?: string;
}

export type AnnotationShape = BandShape | BoxShape | LineShape | PixelBoxShape;
export const ANNOTATION_PICKING_UNIFORM_BYTES = 32;

type AxisScaleType = 'linear' | 'log' | 'symlog';

interface AnnotationDataLimits {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    xScale?: AxisScaleType;
    yScale?: AxisScaleType;
    xLinearThresh?: number;
    yLinearThresh?: number;
}

interface AnnotationProjection {
    plotArea: { x: number; y: number; width: number; height: number };
    canvasWidth: number;
    canvasHeight: number;
    limits: AnnotationDataLimits;
    txMin: number;
    txSpan: number;
    tyMin: number;
    tySpan: number;
}

// === Shader Code ===

export const ANNOTATION_SHAPE_WGSL = `
struct Uniforms {
    transform: mat4x4<f32>,
    plotArea: vec4<f32>,  // x, y, width, height in NDC
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;

struct VertexInput {
    @location(0) position: vec2<f32>,
    @location(1) color: vec4<f32>,
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
}

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
    var out: VertexOutput;
    out.position = uniforms.transform * vec4<f32>(in.position, 0.0, 1.0);
    out.color = in.color;
    return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    return in.color;
}

struct PickingOutput {
    @location(0) id: u32,
}

struct PickingUniforms {
    encodedId: u32,
    _pad0: vec3<u32>,
}
@group(1) @binding(0) var<uniform> picking: PickingUniforms;

@fragment
fn fs_picking(_in: VertexOutput) -> PickingOutput {
    var out: PickingOutput;
    out.id = picking.encodedId;
    return out;
}
`;

export const ANNOTATION_SDF_WGSL = `
struct Uniforms {
    transform: mat4x4<f32>,
    center_half: vec4<f32>, // cx, cy, halfW, halfH
    rot_params: vec4<f32>,  // cos, sin, radius, borderWidth
    fillColor: vec4<f32>,
    borderColor: vec4<f32>,
    params: vec4<f32>,      // shapeType, unused...
}

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VertexInput {
    @location(0) position: vec2<f32>,
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) posPx: vec2<f32>,
}

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
    var out: VertexOutput;
    out.position = u.transform * vec4<f32>(in.position, 0.0, 1.0);
    out.posPx = in.position;
    return out;
}

fn sdRoundRect(p: vec2<f32>, b: vec2<f32>, r: f32) -> f32 {
    let rr = max(r, 0.0);
    let q = abs(p) - (b - vec2<f32>(rr));
    let outside = length(max(q, vec2<f32>(0.0)));
    let inside = min(max(q.x, q.y), 0.0);
    return outside + inside - rr;
}

fn sdEllipse(p: vec2<f32>, b: vec2<f32>) -> f32 {
    let bb = max(b, vec2<f32>(1e-5));
    let q = p / bb;
    return (length(q) - 1.0) * min(bb.x, bb.y);
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let center = u.center_half.xy;
    let halfSize = u.center_half.zw;
    let cosA = u.rot_params.x;
    let sinA = u.rot_params.y;
    let radius = u.rot_params.z;
    let border = max(u.rot_params.w, 0.0);

    let p = in.posPx - center;
    // Rotate into box local space (inverse rotation)
    let local = vec2<f32>(
        p.x * cosA + p.y * sinA,
        -p.x * sinA + p.y * cosA
    );

    let shapeType = u.params.x;
    let useEllipse = step(1.5, shapeType);

    let distRect = sdRoundRect(local, halfSize, radius);
    let distEllipse = sdEllipse(local, halfSize);
    let dist = mix(distRect, distEllipse, useEllipse);

    let aa = fwidth(dist);
    let outer = smoothstep(aa, -aa, dist);

    let minHalf = min(halfSize.x, halfSize.y);
    let hasInner = step(border, minHalf);
    let innerHalf = max(halfSize - vec2<f32>(border), vec2<f32>(0.0));
    let innerRadius = max(radius - border, 0.0);

    let innerRect = sdRoundRect(local, innerHalf, innerRadius);
    let innerEllipse = sdEllipse(local, innerHalf);
    let innerDist = mix(innerRect, innerEllipse, useEllipse);
    let inner = smoothstep(aa, -aa, innerDist) * hasInner;

    let borderAlpha = max(outer - inner, 0.0);
    let fillAlpha = inner;

    let color = u.fillColor * fillAlpha + u.borderColor * borderAlpha;
    if (color.a <= 0.001) { discard; }
    return color;
}
`;

export const ANNOTATION_SDF_INSTANCED_WGSL = `
struct Uniforms {
    transform: mat4x4<f32>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VertexInput {
    @location(0) position: vec2<f32>,
    @location(1) center: vec2<f32>,
    @location(2) halfSize: vec2<f32>,
    @location(3) rot: vec2<f32>,
    @location(4) radiusBorder: vec2<f32>,
    @location(5) fillColor: vec4<f32>,
    @location(6) borderColor: vec4<f32>,
    @location(7) params: vec2<f32>,
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) posPx: vec2<f32>,
    @location(1) @interpolate(flat) center: vec2<f32>,
    @location(2) @interpolate(flat) halfSize: vec2<f32>,
    @location(3) @interpolate(flat) rot: vec2<f32>,
    @location(4) @interpolate(flat) radiusBorder: vec2<f32>,
    @location(5) @interpolate(flat) fillColor: vec4<f32>,
    @location(6) @interpolate(flat) borderColor: vec4<f32>,
    @location(7) @interpolate(flat) shapeType: f32,
}

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
    var out: VertexOutput;
    let cosA = in.rot.x;
    let sinA = in.rot.y;
    let half = in.halfSize;
    let bbHalf = vec2<f32>(
        abs(half.x * cosA) + abs(half.y * sinA),
        abs(half.x * sinA) + abs(half.y * cosA)
    );
    let posPx = in.center + in.position * bbHalf;
    out.position = u.transform * vec4<f32>(posPx, 0.0, 1.0);
    out.posPx = posPx;
    out.center = in.center;
    out.halfSize = in.halfSize;
    out.rot = in.rot;
    out.radiusBorder = in.radiusBorder;
    out.fillColor = in.fillColor;
    out.borderColor = in.borderColor;
    out.shapeType = in.params.x;
    return out;
}

fn sdRoundRect(p: vec2<f32>, b: vec2<f32>, r: f32) -> f32 {
    let rr = max(r, 0.0);
    let q = abs(p) - (b - vec2<f32>(rr));
    let outside = length(max(q, vec2<f32>(0.0)));
    let inside = min(max(q.x, q.y), 0.0);
    return outside + inside - rr;
}

fn sdEllipse(p: vec2<f32>, b: vec2<f32>) -> f32 {
    let bb = max(b, vec2<f32>(1e-5));
    let q = p / bb;
    return (length(q) - 1.0) * min(bb.x, bb.y);
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let center = in.center;
    let halfSize = in.halfSize;
    let cosA = in.rot.x;
    let sinA = in.rot.y;
    let radius = in.radiusBorder.x;
    let border = max(in.radiusBorder.y, 0.0);

    let p = in.posPx - center;
    let local = vec2<f32>(
        p.x * cosA + p.y * sinA,
        -p.x * sinA + p.y * cosA
    );

    let useEllipse = step(1.5, in.shapeType);

    let distRect = sdRoundRect(local, halfSize, radius);
    let distEllipse = sdEllipse(local, halfSize);
    let dist = mix(distRect, distEllipse, useEllipse);

    let aa = fwidth(dist);
    let outer = smoothstep(aa, -aa, dist);

    let minHalf = min(halfSize.x, halfSize.y);
    let hasInner = step(border, minHalf);
    let innerHalf = max(halfSize - vec2<f32>(border), vec2<f32>(0.0));
    let innerRadius = max(radius - border, 0.0);

    let innerRect = sdRoundRect(local, innerHalf, innerRadius);
    let innerEllipse = sdEllipse(local, innerHalf);
    let innerDist = mix(innerRect, innerEllipse, useEllipse);
    let inner = smoothstep(aa, -aa, innerDist) * hasInner;

    let borderAlpha = max(outer - inner, 0.0);
    let fillAlpha = inner;

    let color = in.fillColor * fillAlpha + in.borderColor * borderAlpha;
    if (color.a <= 0.001) { discard; }
    return color;
}
`;

export const ANNOTATION_POLY_SDF_WGSL = `
const MAX_POINTS: u32 = 64u;

struct Uniforms {
    transform: mat4x4<f32>,
    center: vec2<f32>,
    halfSize: vec2<f32>,
    rot: vec2<f32>,      // cos, sin
    border: f32,
    pointCount: f32,
    fillColor: vec4<f32>,
    borderColor: vec4<f32>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> points: array<vec2<f32>, MAX_POINTS>;

struct VertexInput {
    @location(0) position: vec2<f32>,
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) posPx: vec2<f32>,
}

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
    var out: VertexOutput;
    out.position = u.transform * vec4<f32>(in.position, 0.0, 1.0);
    out.posPx = in.position;
    return out;
}

fn sdSegment(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
    let pa = p - a;
    let ba = b - a;
    let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(pa - ba * h);
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let cosA = u.rot.x;
    let sinA = u.rot.y;
    let p = in.posPx - u.center;
    let local = vec2<f32>(
        p.x * cosA + p.y * sinA,
        -p.x * sinA + p.y * cosA
    );

    let count = u32(u.pointCount);
    if (count < 3u) {
        discard;
    }

    var minDist = 1e9;
    var inside = false;

    var j = count - 1u;
    for (var i: u32 = 0u; i < MAX_POINTS; i = i + 1u) {
        if (i >= count) { break; }
        let pi = points[i];
        let pj = points[j];

        // Distance to edge
        let d = sdSegment(local, pj, pi);
        if (d < minDist) { minDist = d; }

        // Even-odd rule
        let cond = ((pi.y > local.y) != (pj.y > local.y)) &&
            (local.x < (pj.x - pi.x) * (local.y - pi.y) / max(pj.y - pi.y, 1e-5) + pi.x);
        if (cond) { inside = !inside; }

        j = i;
    }

    var dist = minDist;
    if (inside) { dist = -minDist; }

    let aa = fwidth(dist);
    let outer = smoothstep(aa, -aa, dist);
    let border = max(u.border, 0.0);
    let inner = smoothstep(aa, -aa, dist + border);
    let borderAlpha = max(outer - inner, 0.0);
    let fillAlpha = inner;

    let color = u.fillColor * fillAlpha + u.borderColor * borderAlpha;
    if (color.a <= 0.001) { discard; }
    return color;
}
`;

export const ANNOTATION_LINE_SDF_WGSL = `
struct Uniforms {
    transform: mat4x4<f32>,
    p0p1: vec4<f32>,   // x0, y0, x1, y1
    params: vec4<f32>, // width, pad...
    color: vec4<f32>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VertexInput {
    @location(0) position: vec2<f32>,
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) posPx: vec2<f32>,
}

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
    var out: VertexOutput;
    out.position = u.transform * vec4<f32>(in.position, 0.0, 1.0);
    out.posPx = in.position;
    return out;
}

fn sdSegment(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
    let pa = p - a;
    let ba = b - a;
    let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    return length(pa - ba * h);
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let a = u.p0p1.xy;
    let b = u.p0p1.zw;
    let w = u.params.x;

    let dist = sdSegment(in.posPx, a, b);
    let aa = fwidth(dist);
    let halfW = w * 0.5;
    let alpha = smoothstep(halfW + aa, halfW - aa, dist);
    if (alpha <= 0.001) { discard; }
    return vec4<f32>(u.color.rgb, u.color.a * alpha);
}
`;

// === AnnotationShapeCompiler ===

export class AnnotationShapeCompiler {
    private device: GPUDevice | null = null;
    private pipeline: GPURenderPipeline | null = null;
    private pickingPipeline: GPURenderPipeline | null = null;
    private pickingBindGroupLayout: GPUBindGroupLayout | null = null;
    private sdfPipeline: GPURenderPipeline | null = null;
    private instancedSdfPipeline: GPURenderPipeline | null = null;
    private instancedUniformBuffer: GPUBuffer | null = null;
    private instancedBindGroup: GPUBindGroup | null = null;
    private instancedQuadBuffer: GPUBuffer | null = null;
    private instancedUniformKey = '';
    private polyPipeline: GPURenderPipeline | null = null;
    private linePipeline: GPURenderPipeline | null = null;

    /**
     * Initialize GPU resources
     */
    initialize(device: GPUDevice, sampleCount: number = 1): void {
        this.device = device;
        this.lastSampleCount = sampleCount;
        this.createPipeline(sampleCount);
    }

    private createPipeline(sampleCount: number): void {
        if (!this.device) return;
        this.lastSampleCount = sampleCount;
        this.instancedUniformBuffer = null;
        this.instancedBindGroup = null;
        this.instancedQuadBuffer = null;
        this.instancedUniformKey = '';

        const shaderModule = this.device.createShaderModule({
            code: ANNOTATION_SHAPE_WGSL
        });

        const bindGroupLayout = createDebugBindGroupLayout(this.device, {
            label: 'AnnotationShape.BindGroupLayout',
            entries: [{
                binding: 0,
                visibility: GPUShaderStage.VERTEX,
                buffer: { type: 'uniform' }
            }]
        }, 'AnnotationShape.BindGroupLayout');

        const pipelineLayout = this.device.createPipelineLayout({
            bindGroupLayouts: [bindGroupLayout]
        });

        this.pickingBindGroupLayout = createDebugBindGroupLayout(this.device, {
            label: 'AnnotationShape.PickingBindGroupLayout',
            entries: [{
                binding: 0,
                visibility: GPUShaderStage.FRAGMENT,
                buffer: { type: 'uniform' }
            }]
        }, 'AnnotationShape.PickingBindGroupLayout');

        this.pipeline = createDebugRenderPipeline(this.device, {
            label: 'AnnotationShape.Main',
            layout: pipelineLayout,
            vertex: {
                module: shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 24,  // 2 floats pos + 4 floats color
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: shaderModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
                    }
                }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' },
            multisample: { count: sampleCount }
        });

        this.pickingPipeline = createDebugRenderPipeline(this.device, {
            label: 'AnnotationShape.Picking',
            layout: this.device.createPipelineLayout({
                bindGroupLayouts: [bindGroupLayout, this.pickingBindGroupLayout]
            }),
            vertex: {
                module: shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 24,
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: shaderModule,
                entryPoint: 'fs_picking',
                targets: [{ format: 'r32uint' }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' }
        }, 'AnnotationShape.Picking');

        const sdfModule = this.device.createShaderModule({
            code: ANNOTATION_SDF_WGSL
        });

        this.sdfPipeline = createDebugRenderPipeline(this.device, {
            label: 'Annotation.SDF',
            layout: 'auto',
            vertex: {
                module: sdfModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 8, // vec2 position
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                }]
            },
            fragment: {
                module: sdfModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
                    }
                }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' },
            multisample: { count: sampleCount }
        }, 'Annotation.SDF');

        const instancedModule = this.device.createShaderModule({
            code: ANNOTATION_SDF_INSTANCED_WGSL
        });

        this.instancedSdfPipeline = createDebugRenderPipeline(this.device, {
            label: 'Annotation.SDF.Instanced',
            layout: 'auto',
            vertex: {
                module: instancedModule,
                entryPoint: 'vs_main',
                buffers: [
                    {
                        arrayStride: 8,
                        stepMode: 'vertex',
                        attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                    },
                    {
                        arrayStride: 72,
                        stepMode: 'instance',
                        attributes: [
                            { shaderLocation: 1, offset: 0, format: 'float32x2' },   // center
                            { shaderLocation: 2, offset: 8, format: 'float32x2' },   // halfSize
                            { shaderLocation: 3, offset: 16, format: 'float32x2' },  // rot
                            { shaderLocation: 4, offset: 24, format: 'float32x2' },  // radius, border
                            { shaderLocation: 5, offset: 32, format: 'float32x4' },  // fill
                            { shaderLocation: 6, offset: 48, format: 'float32x4' },  // border
                            { shaderLocation: 7, offset: 64, format: 'float32x2' }   // params
                        ]
                    }
                ]
            },
            fragment: {
                module: instancedModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
                    }
                }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' },
            multisample: { count: sampleCount }
        }, 'Annotation.SDF.Instanced');

        const polyModule = this.device.createShaderModule({
            code: ANNOTATION_POLY_SDF_WGSL
        });

        this.polyPipeline = createDebugRenderPipeline(this.device, {
            label: 'Annotation.PolySDF',
            layout: 'auto',
            vertex: {
                module: polyModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 8,
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                }]
            },
            fragment: {
                module: polyModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
                    }
                }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' },
            multisample: { count: sampleCount }
        }, 'Annotation.PolySDF');

        const lineModule = this.device.createShaderModule({
            code: ANNOTATION_LINE_SDF_WGSL
        });

        this.linePipeline = createDebugRenderPipeline(this.device, {
            label: 'Annotation.LineSDF',
            layout: 'auto',
            vertex: {
                module: lineModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 8,
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                }]
            },
            fragment: {
                module: lineModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
                    }
                }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' },
            multisample: { count: sampleCount }
        }, 'Annotation.LineSDF');
    }

    private checkResources(device: GPUDevice, sampleCount: number): void {
        if (this.device === device && this.pipeline && this.lastSampleCount === sampleCount) {
            return;
        }

        this.device = device;
        this.lastSampleCount = sampleCount;
        this.createPipeline(sampleCount);
    }

    private lastSampleCount: number = 1;

    /**
     * Compile annotation shapes to DrawPackets
     */
    compile(
        shapes: AnnotationShape[],
        ctx: CompileContext,
        plotArea: { x: number; y: number; width: number; height: number },
        dataLimits: AnnotationDataLimits
    ): DrawPacket[] {
        this.checkResources(ctx.device, ctx.sampleCount);

        const device = this.device;
        if (!device || !this.pipeline || shapes.length === 0) {
            return [];
        }

        // console.log(`[AnnotationShapeCompiler] Compiling ${shapes.length} shapes. First: ${shapes[0].id} type=${shapes[0].type}`);

        const packets: DrawPacket[] = [];
        const instancedGroups = new Map<string, { order: number; data: number[] }>();
        const projection = this.buildProjection(plotArea, dataLimits, ctx.width, ctx.height);
        const pushPacket = (packet: DrawPacket, ownedBuffers?: GPUBuffer[]) => {
            if (ownedBuffers && ownedBuffers.length > 0) {
                packet.ownedBuffers = ownedBuffers;
            }
            packets.push(packet);
        };

        const addInstance = (group: string, order: number, instance: number[]) => {
            const existing = instancedGroups.get(group);
            if (!existing) {
                instancedGroups.set(group, { order, data: [...instance] });
                return;
            }
            existing.order = Math.min(existing.order, order);
            existing.data.push(...instance);
        };

        for (let i = 0; i < shapes.length; i++) {
            const shape = shapes[i];
            const group = (shape as any).batchGroup as string | undefined;
            if (group && this.instancedSdfPipeline) {
                const instance = this.buildInstancedData(shape, projection);
                if (instance) {
                    addInstance(group, i, instance);
                    continue;
                }
            }

            let vertices: number[] = [];
            let useSdf = false;
            let usePoly = false;
            let useLine = false;
            let sdfParams: {
                centerX: number;
                centerY: number;
                halfW: number;
                halfH: number;
                cos: number;
                sin: number;
                radius: number;
                border: number;
                shapeType: number;
                fill: [number, number, number, number];
                borderColor: [number, number, number, number];
            } | null = null;
            let polyParams: {
                centerX: number;
                centerY: number;
                cos: number;
                sin: number;
                border: number;
                fill: [number, number, number, number];
                borderColor: [number, number, number, number];
                points: Float32Array;
                count: number;
                bbHalfW: number;
                bbHalfH: number;
            } | null = null;
            let lineParams: {
                x0: number;
                y0: number;
                x1: number;
                y1: number;
                width: number;
                color: [number, number, number, number];
            } | null = null;
            switch (shape.type) {
                case 'band':
                    this.addBandVertices(vertices, shape as BandShape, projection);
                    break;
                case 'box':
                    this.addBoxVertices(vertices, shape as BoxShape, projection);
                    break;
                case 'line':
                    lineParams = this.buildLineSdf(vertices, shape as LineShape, projection);
                    useLine = !!lineParams && !!this.linePipeline;
                    if (!useLine) {
                        this.addLineVertices(vertices, shape as LineShape, projection);
                    }
                    break;
                case 'pixel-box':
                    sdfParams = this.buildPixelBoxSdf(vertices, shape as PixelBoxShape, projection);
                    useSdf = !!sdfParams && !!this.sdfPipeline;
                    if (!useSdf) {
                        polyParams = this.buildPixelBoxPolySdf(vertices, shape as PixelBoxShape, projection);
                        usePoly = !!polyParams && !!this.polyPipeline;
                    }
                    if (!useSdf && !usePoly) {
                        vertices = [];
                        this.addPixelBoxVertices(vertices, shape as PixelBoxShape, projection);
                    }
                    break;
            }

            if (vertices.length === 0) continue;

            const vertexData = new Float32Array(vertices);
            const vertexBuffer = createDebugBuffer(device, {
                size: vertexData.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                label: `Annotation-${shape.id}`
            }, `Annotation-${shape.id}`);
            device.queue.writeBuffer(vertexBuffer, 0, vertexData);

            let pipeline: GPURenderPipeline;
            let uniformBuffer: GPUBuffer;
            let bindGroup: GPUBindGroup;
            let numVertices: number;

            if (useLine && lineParams && this.linePipeline) {
                pipeline = this.linePipeline;
                numVertices = vertices.length / 2;
                uniformBuffer = createDebugBuffer(device, {
                    size: 112,
                    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
                    label: `AnnotationLineUniform-${shape.id}`
                }, `AnnotationLineUniform-${shape.id}`);
                const uniformData = new Float32Array([
                    2 / ctx.width, 0, 0, 0,
                    0, -2 / ctx.height, 0, 0,
                    0, 0, 1, 0,
                    -1, 1, 0, 1,
                    lineParams.x0, lineParams.y0, lineParams.x1, lineParams.y1,
                    lineParams.width, 0, 0, 0,
                    ...lineParams.color
                ]);
                device.queue.writeBuffer(uniformBuffer, 0, uniformData);
                bindGroup = createDebugBindGroup(device, {
                    label: `AnnotationLineBindGroup-${shape.id}`,
                    layout: pipeline.getBindGroupLayout(0),
                    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }]
                }, `AnnotationLineBindGroup-${shape.id}`);
                pushPacket({
                    id: shape.id,
                    pass: 'main',
                    sortKey: 200,
                    pipeline,
                    bindGroups: [bindGroup],
                    vertexBuffers: [{ slot: 0, buffer: vertexBuffer }],
                    vertexCount: numVertices
                }, [vertexBuffer, uniformBuffer]);
            } else if (useSdf && sdfParams && this.sdfPipeline) {
                pipeline = this.sdfPipeline;
                numVertices = vertices.length / 2;
                uniformBuffer = createDebugBuffer(device, {
                    size: 144,
                    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
                    label: `AnnotationSdfUniform-${shape.id}`
                }, `AnnotationSdfUniform-${shape.id}`);

                const uniformData = new Float32Array([
                    2 / ctx.width, 0, 0, 0,
                    0, -2 / ctx.height, 0, 0,
                    0, 0, 1, 0,
                    -1, 1, 0, 1,
                    sdfParams.centerX, sdfParams.centerY, sdfParams.halfW, sdfParams.halfH,
                    sdfParams.cos, sdfParams.sin, sdfParams.radius, sdfParams.border,
                    ...sdfParams.fill,
                    ...sdfParams.borderColor,
                    sdfParams.shapeType, 0, 0, 0
                ]);
                device.queue.writeBuffer(uniformBuffer, 0, uniformData);

                bindGroup = createDebugBindGroup(device, {
                    label: `AnnotationSdfBindGroup-${shape.id}`,
                    layout: pipeline.getBindGroupLayout(0),
                    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }]
                }, `AnnotationSdfBindGroup-${shape.id}`);

                pushPacket({
                    id: shape.id,
                    pass: 'main',
                    sortKey: 200,
                    pipeline,
                    bindGroups: [bindGroup],
                    vertexBuffers: [{ slot: 0, buffer: vertexBuffer }],
                    vertexCount: numVertices
                }, [vertexBuffer, uniformBuffer]);
            } else if (usePoly && polyParams) {
                if (this.polyPipeline) {
                    pipeline = this.polyPipeline;
                    numVertices = vertices.length / 2;

                    uniformBuffer = createDebugBuffer(device, {
                        size: 128,
                        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
                        label: `AnnotationPolyUniform-${shape.id}`
                    }, `AnnotationPolyUniform-${shape.id}`);

                    const uniformData = new Float32Array([
                        2 / ctx.width, 0, 0, 0,
                        0, -2 / ctx.height, 0, 0,
                        0, 0, 1, 0,
                        -1, 1, 0, 1,
                        polyParams.centerX, polyParams.centerY,
                        polyParams.bbHalfW, polyParams.bbHalfH,
                        polyParams.cos, polyParams.sin,
                        polyParams.border, polyParams.count,
                        ...polyParams.fill,
                        ...polyParams.borderColor
                    ]);
                    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

                    const pointBuffer = createDebugBuffer(device, {
                        size: polyParams.points.byteLength,
                        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
                        label: `AnnotationPolyPoints-${shape.id}`
                    }, `AnnotationPolyPoints-${shape.id}`);
                    const pointBytes = polyParams.points.buffer;
                    const pointOffset = polyParams.points.byteOffset;
                    const pointSize = polyParams.points.byteLength;
                    if (pointBytes instanceof ArrayBuffer) {
                        device.queue.writeBuffer(pointBuffer, 0, pointBytes, pointOffset, pointSize);
                    } else {
                        const copy = new Float32Array(polyParams.points.length);
                        copy.set(polyParams.points);
                        device.queue.writeBuffer(pointBuffer, 0, copy);
                    }

                    bindGroup = createDebugBindGroup(device, {
                        label: `AnnotationPolyBindGroup-${shape.id}`,
                        layout: pipeline.getBindGroupLayout(0),
                        entries: [
                            { binding: 0, resource: { buffer: uniformBuffer } },
                            { binding: 1, resource: { buffer: pointBuffer } }
                        ]
                    }, `AnnotationPolyBindGroup-${shape.id}`);

                    pushPacket({
                        id: shape.id,
                        pass: 'main',
                        sortKey: 200,
                        pipeline,
                        bindGroups: [bindGroup],
                        vertexBuffers: [{ slot: 0, buffer: vertexBuffer }],
                        vertexCount: numVertices
                    }, [vertexBuffer, uniformBuffer, pointBuffer]);
                }
            } else {
                pipeline = this.pipeline!;
                numVertices = vertices.length / 6;

                // Create UNIQUE uniform buffer for this shape
                uniformBuffer = createDebugBuffer(device, {
                    size: 80,
                    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
                    label: `AnnotationUniform-${shape.id}`
                }, `AnnotationUniform-${shape.id}`);

                const uniformData = new Float32Array([
                    2 / ctx.width, 0, 0, 0,
                    0, -2 / ctx.height, 0, 0,
                    0, 0, 1, 0,
                    -1, 1, 0, 1,
                    plotArea.x, plotArea.y, plotArea.width, plotArea.height
                ]);
                device.queue.writeBuffer(uniformBuffer, 0, uniformData);

                bindGroup = createDebugBindGroup(device, {
                    label: `AnnotationBindGroup-${shape.id}`,
                    layout: this.pipeline.getBindGroupLayout(0),
                    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }]
                }, `AnnotationBindGroup-${shape.id}`);

                pushPacket({
                    id: shape.id,
                    pass: 'main',
                    sortKey: 200,
                    pipeline,
                    bindGroups: [bindGroup],
                    vertexBuffers: [{ slot: 0, buffer: vertexBuffer }],
                    vertexCount: numVertices
                }, [vertexBuffer, uniformBuffer]);

                if (this.pickingPipeline) {
                    const objectId = GlobalIdAllocator.allocate(`annotation-shape:${shape.id}`, {
                        type: 'annotation-shape',
                        shapeId: shape.id
                    });
                    const encodedId = ((objectId & 0xFFF) << 20) >>> 0;
                    const pickingUniformBuffer = createDebugBuffer(device, {
                        size: ANNOTATION_PICKING_UNIFORM_BYTES,
                        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
                        label: `AnnotationPickingUniform-${shape.id}`
                    }, `AnnotationPickingUniform-${shape.id}`);
                    // WGSL uniform layout for PickingUniforms is 32 bytes (u32 + vec3<u32> with 16-byte alignment).
                    const pickingUniformData = new Uint32Array(ANNOTATION_PICKING_UNIFORM_BYTES / 4);
                    pickingUniformData[0] = encodedId;
                    device.queue.writeBuffer(pickingUniformBuffer, 0, pickingUniformData);
                    const pickingBindGroup = createDebugBindGroup(device, {
                        label: `AnnotationPickingBindGroup-${shape.id}`,
                        layout: this.pickingBindGroupLayout!,
                        entries: [{ binding: 0, resource: { buffer: pickingUniformBuffer } }]
                    }, `AnnotationPickingBindGroup-${shape.id}`);

                    pushPacket({
                        id: shape.id,
                        pass: 'picking',
                        sortKey: 200,
                        pipeline: this.pickingPipeline,
                        bindGroups: [bindGroup, pickingBindGroup],
                        vertexBuffers: [{ slot: 0, buffer: vertexBuffer }],
                        vertexCount: numVertices
                    }, [pickingUniformBuffer]);
                }
            }
        }

        if (instancedGroups.size > 0) {
            this.ensureInstancedResources(ctx);
            for (const group of instancedGroups.values()) {
                if (group.data.length === 0) continue;
                const instanceData = new Float32Array(group.data);
                const instanceBuffer = createDebugBuffer(device, {
                    size: instanceData.byteLength,
                    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                    mappedAtCreation: true,
                    label: 'Annotation.InstanceBuffer'
                }, 'Annotation.InstanceBuffer');
                new Float32Array(instanceBuffer.getMappedRange()).set(instanceData);
                instanceBuffer.unmap();

                const instanceCount = group.data.length / 18;
                if (!this.instancedSdfPipeline || !this.instancedBindGroup || !this.instancedQuadBuffer) continue;

                pushPacket({
                    pass: 'main',
                    sortKey: group.order,
                    pipeline: this.instancedSdfPipeline,
                    bindGroups: [this.instancedBindGroup],
                    vertexBuffers: [
                        { slot: 0, buffer: this.instancedQuadBuffer },
                        { slot: 1, buffer: instanceBuffer }
                    ],
                    vertexCount: 6,
                    instanceCount
                }, [instanceBuffer]);
            }
        }

        return packets;
    }

    private ensureInstancedResources(ctx: CompileContext): void {
        if (!this.device || !this.instancedSdfPipeline) return;

        if (!this.instancedQuadBuffer) {
            const quad = new Float32Array([
                -1, -1,
                1, -1,
                -1, 1,
                -1, 1,
                1, -1,
                1, 1
            ]);
            this.instancedQuadBuffer = createDebugBuffer(this.device, {
                label: 'Annotation.InstancedQuad',
                size: quad.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                mappedAtCreation: true
            }, 'Annotation.InstancedQuad');
            new Float32Array(this.instancedQuadBuffer.getMappedRange()).set(quad);
            this.instancedQuadBuffer.unmap();
        }

        if (!this.instancedUniformBuffer) {
            this.instancedUniformBuffer = createDebugBuffer(this.device, {
                label: 'Annotation.InstancedUniforms',
                size: 64,
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
            }, 'Annotation.InstancedUniforms');
        }

        const uniformKey = `${ctx.width}|${ctx.height}`;
        if (uniformKey !== this.instancedUniformKey && this.instancedUniformBuffer) {
            const uniformData = new Float32Array([
                2 / ctx.width, 0, 0, 0,
                0, -2 / ctx.height, 0, 0,
                0, 0, 1, 0,
                -1, 1, 0, 1
            ]);
            this.device.queue.writeBuffer(this.instancedUniformBuffer, 0, uniformData);
            this.instancedUniformKey = uniformKey;
        }

        if (!this.instancedBindGroup && this.instancedUniformBuffer) {
            this.instancedBindGroup = createDebugBindGroup(this.device, {
                label: 'Annotation.InstancedBindGroup',
                layout: this.instancedSdfPipeline.getBindGroupLayout(0),
                entries: [{ binding: 0, resource: { buffer: this.instancedUniformBuffer } }]
            }, 'Annotation.InstancedBindGroup');
        }
    }

    private buildProjection(
        plotArea: { x: number; y: number; width: number; height: number },
        limits: AnnotationDataLimits,
        canvasWidth: number,
        canvasHeight: number
    ): AnnotationProjection {
        const xScale = limits.xScale ?? 'linear';
        const yScale = limits.yScale ?? 'linear';
        const xThresh = limits.xLinearThresh ?? 1;
        const yThresh = limits.yLinearThresh ?? 1;
        const txMin = transformValue(limits.xmin, xScale, xThresh);
        const txMax = transformValue(limits.xmax, xScale, xThresh);
        const tyMin = transformValue(limits.ymin, yScale, yThresh);
        const tyMax = transformValue(limits.ymax, yScale, yThresh);
        return {
            plotArea,
            canvasWidth,
            canvasHeight,
            limits,
            txMin,
            txSpan: txMax - txMin,
            tyMin,
            tySpan: tyMax - tyMin
        };
    }

    private dataToPixelX(x: number, p: AnnotationProjection): number {
        const scale = p.limits.xScale ?? 'linear';
        const thresh = p.limits.xLinearThresh ?? 1;
        const tx = transformValue(x, scale, thresh);
        if (!Number.isFinite(tx) || !Number.isFinite(p.txSpan) || Math.abs(p.txSpan) < 1e-12) {
            return p.plotArea.x + p.plotArea.width * 0.5;
        }
        return p.plotArea.x + ((tx - p.txMin) / p.txSpan) * p.plotArea.width;
    }

    private dataToPixelY(y: number, p: AnnotationProjection): number {
        const scale = p.limits.yScale ?? 'linear';
        const thresh = p.limits.yLinearThresh ?? 1;
        const ty = transformValue(y, scale, thresh);
        if (!Number.isFinite(ty) || !Number.isFinite(p.tySpan) || Math.abs(p.tySpan) < 1e-12) {
            return p.plotArea.y + p.plotArea.height * 0.5;
        }
        return p.plotArea.y + p.plotArea.height * (1 - ((ty - p.tyMin) / p.tySpan));
    }

    private coordToPixel(
        x: number,
        y: number,
        ref: CoordRef | undefined,
        p: AnnotationProjection
    ): { x: number; y: number } {
        if (ref === 'axes') {
            return {
                x: p.plotArea.x + x * p.plotArea.width,
                y: p.plotArea.y + p.plotArea.height * (1 - y)
            };
        }
        if (ref === 'figure') {
            return {
                x: x * p.canvasWidth,
                y: (1 - y) * p.canvasHeight
            };
        }
        if (ref === 'pixel') {
            return { x, y };
        }
        return {
            x: this.dataToPixelX(x, p),
            y: this.dataToPixelY(y, p)
        };
    }

    private buildInstancedData(
        shape: AnnotationShape,
        projection: AnnotationProjection
    ): number[] | null {
        if (shape.type === 'band') {
            return this.buildBandInstance(shape as BandShape, projection);
        }
        if (shape.type === 'box') {
            return this.buildBoxInstance(shape as BoxShape, projection);
        }
        if (shape.type === 'pixel-box') {
            return this.buildPixelBoxInstance(shape as PixelBoxShape, projection);
        }
        return null;
    }

    private buildBandInstance(
        band: BandShape,
        p: AnnotationProjection
    ): number[] | null {
        const opacity = band.opacity ?? 0.3;
        const color = [...band.color.slice(0, 3), band.color[3] * opacity] as [number, number, number, number];

        let x1: number, y1: number, x2: number, y2: number;
        if (band.direction === 'horizontal') {
            x1 = p.plotArea.x;
            x2 = p.plotArea.x + p.plotArea.width;
            y1 = this.dataToPixelY(band.min, p);
            y2 = this.dataToPixelY(band.max, p);
        } else {
            y1 = p.plotArea.y;
            y2 = p.plotArea.y + p.plotArea.height;
            x1 = this.dataToPixelX(band.min, p);
            x2 = this.dataToPixelX(band.max, p);
        }

        return this.rectToInstance(x1, y1, x2, y2, color, [0, 0, 0, 0], 0, 0, 0);
    }

    private buildBoxInstance(
        box: BoxShape,
        p: AnnotationProjection
    ): number[] | null {
        const x1 = this.dataToPixelX(box.x1, p);
        const x2 = this.dataToPixelX(box.x2, p);
        const y1 = this.dataToPixelY(box.y1, p);
        const y2 = this.dataToPixelY(box.y2, p);

        const borderColor = box.borderColor ?? [0, 0, 0, 0];
        const border = box.borderWidth ?? 0;
        return this.rectToInstance(x1, y1, x2, y2, box.fillColor, borderColor, border, 0, 0);
    }

    private buildPixelBoxInstance(
        box: PixelBoxShape,
        p: AnnotationProjection
    ): number[] | null {
        const style = box.boxStyle || 'square';
        const analytic = box.useAnalytic !== false;
        const supported = style === 'square' || style === 'round' || style === 'round4' || style === 'circle';
        if (!analytic || !supported) return null;

        const cp = this.coordToPixel(box.x, box.y, box.ref, p);
        const cxRaw = cp.x;
        const cyRaw = cp.y;
        const rad = (box.rotation || 0) * (Math.PI / 180);
        const shouldSnap = Math.abs(rad) < 1e-4 && box.disableSnap !== true;
        const cx = shouldSnap ? snapDevicePixel(cxRaw) : cxRaw;
        const cy = shouldSnap ? snapDevicePixel(cyRaw) : cyRaw;

        const halfW = Math.max(0.5, box.width * 0.5);
        const halfH = Math.max(0.5, box.height * 0.5);

        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        const radius = (style === 'round' || style === 'round4')
            ? Math.min(box.rounding ?? 4, halfW, halfH)
            : 0;
        const border = box.borderWidth ?? 0;
        const shapeType = style === 'circle' ? 2 : 0;
        const borderColor = box.borderColor ?? [0, 0, 0, 0];

        return [
            cx, cy,
            halfW, halfH,
            cos, sin,
            radius, border,
            ...box.fillColor,
            ...borderColor,
            shapeType, 0
        ];
    }

    private rectToInstance(
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        fill: [number, number, number, number],
        borderColor: [number, number, number, number],
        border: number,
        rotation: number,
        radius: number,
        shapeType: number = 0
    ): number[] | null {
        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2);
        const top = Math.min(y1, y2);
        const bottom = Math.max(y1, y2);
        const halfW = (right - left) * 0.5;
        const halfH = (bottom - top) * 0.5;
        if (halfW <= 0 || halfH <= 0) return null;

        const cx = snapDevicePixel((left + right) * 0.5);
        const cy = snapDevicePixel((top + bottom) * 0.5);
        const cos = Math.cos(rotation);
        const sin = Math.sin(rotation);

        return [
            cx, cy,
            halfW, halfH,
            cos, sin,
            radius, border,
            ...fill,
            ...borderColor,
            shapeType, 0
        ];
    }

    private addBandVertices(
        vertices: number[],
        band: BandShape,
        p: AnnotationProjection
    ): void {
        const opacity = band.opacity ?? 0.3;
        const color = [...band.color.slice(0, 3), band.color[3] * opacity] as [number, number, number, number];

        let x1: number, y1: number, x2: number, y2: number;

        if (band.direction === 'horizontal') {
            // Band spans full width, limited vertically
            x1 = p.plotArea.x;
            x2 = p.plotArea.x + p.plotArea.width;
            y1 = this.dataToPixelY(band.min, p);
            y2 = this.dataToPixelY(band.max, p);
        } else {
            // Band spans full height, limited horizontally
            y1 = p.plotArea.y;
            y2 = p.plotArea.y + p.plotArea.height;
            x1 = this.dataToPixelX(band.min, p);
            x2 = this.dataToPixelX(band.max, p);
        }

        // Two triangles for quad
        this.addQuadVertices(vertices, x1, y1, x2, y2, color);
    }

    private addBoxVertices(
        vertices: number[],
        box: BoxShape,
        p: AnnotationProjection
    ): void {
        // Convert data coords to pixel coords
        const x1 = this.dataToPixelX(box.x1, p);
        const x2 = this.dataToPixelX(box.x2, p);
        const y1 = this.dataToPixelY(box.y1, p);
        const y2 = this.dataToPixelY(box.y2, p);

        this.addQuadVertices(vertices, x1, y1, x2, y2, box.fillColor);
    }

    private addPixelBoxVertices(
        vertices: number[],
        box: PixelBoxShape,
        p: AnnotationProjection
    ): void {
        // Center position in pixels
        const cp = this.coordToPixel(box.x, box.y, box.ref, p);
        const cxRaw = cp.x;
        const cyRaw = cp.y;
        const rad = (box.rotation || 0) * (Math.PI / 180);
        const shouldSnap = Math.abs(rad) < 1e-4 && box.disableSnap !== true;
        const cx = shouldSnap ? snapDevicePixel(cxRaw) : cxRaw;
        const cy = shouldSnap ? snapDevicePixel(cyRaw) : cyRaw;

        const w = box.width;
        const h = box.height;
        const c = box.fillColor;
        const style = box.boxStyle || 'square';
        const pts = this.buildPixelBoxLocalPoints(style, w, h, box);
        if (pts.length < 3) return;

        // Rotate and Translate
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        const transformed = pts.map(p => ({
            x: cx + (p.x * cos - p.y * sin),
            y: cy + (p.x * sin + p.y * cos)
        }));

        // Triangulate (Fan from center or first point since they are convex)
        if (transformed.length >= 3 && c[3] > 0) {
            for (let i = 1; i < transformed.length - 1; i++) {
                vertices.push(
                    transformed[0].x, transformed[0].y, c[0], c[1], c[2], c[3],
                    transformed[i].x, transformed[i].y, c[0], c[1], c[2], c[3],
                    transformed[i + 1].x, transformed[i + 1].y, c[0], c[1], c[2], c[3]
                );
            }
        }

        // Non-analytic fallback: still draw border stroke so visual output does not
        // depend on analytic AA toggle for border visibility.
        const border = box.borderWidth ?? 0;
        const borderColor = box.borderColor ?? [0, 0, 0, 0];
        if (transformed.length >= 2 && border > 0 && borderColor[3] > 0) {
            this.addClosedPolylineAsQuads(vertices, transformed, border, borderColor);
        }
    }

    private addClosedPolylineAsQuads(
        vertices: number[],
        points: { x: number; y: number }[],
        width: number,
        color: [number, number, number, number]
    ): void {
        if (points.length < 2 || width <= 0 || color[3] <= 0) return;
        const half = width * 0.5;
        for (let i = 0; i < points.length; i++) {
            const a = points[i];
            const b = points[(i + 1) % points.length];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy);
            if (!Number.isFinite(len) || len <= 1e-6) continue;
            const nx = -dy / len;
            const ny = dx / len;

            const aLx = a.x + nx * half;
            const aLy = a.y + ny * half;
            const bLx = b.x + nx * half;
            const bLy = b.y + ny * half;
            const aRx = a.x - nx * half;
            const aRy = a.y - ny * half;
            const bRx = b.x - nx * half;
            const bRy = b.y - ny * half;

            // Two triangles for one stroke segment quad.
            vertices.push(
                aLx, aLy, color[0], color[1], color[2], color[3],
                bLx, bLy, color[0], color[1], color[2], color[3],
                aRx, aRy, color[0], color[1], color[2], color[3]
            );
            vertices.push(
                aRx, aRy, color[0], color[1], color[2], color[3],
                bLx, bLy, color[0], color[1], color[2], color[3],
                bRx, bRy, color[0], color[1], color[2], color[3]
            );
        }
    }

    private buildPixelBoxSdf(
        vertices: number[],
        box: PixelBoxShape,
        p: AnnotationProjection
    ): {
        centerX: number;
        centerY: number;
        halfW: number;
        halfH: number;
        cos: number;
        sin: number;
        radius: number;
        border: number;
        shapeType: number;
        fill: [number, number, number, number];
        borderColor: [number, number, number, number];
    } | null {
        const style = box.boxStyle || 'square';
        const useSdf = (box.useAnalytic !== false) && (style === 'square' || style === 'round' || style === 'round4' || style === 'circle');
        if (!useSdf) return null;

        // Center position in pixels
        const cp = this.coordToPixel(box.x, box.y, box.ref, p);
        const cxRaw = cp.x;
        const cyRaw = cp.y;
        const rad = (box.rotation || 0) * (Math.PI / 180);
        const shouldSnap = Math.abs(rad) < 1e-4 && box.disableSnap !== true;
        const cx = shouldSnap ? snapDevicePixel(cxRaw) : cxRaw;
        const cy = shouldSnap ? snapDevicePixel(cyRaw) : cyRaw;

        const w = box.width;
        const h = box.height;
        const halfW = w * 0.5;
        const halfH = h * 0.5;

        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        const bbHalfW = Math.abs(halfW * cos) + Math.abs(halfH * sin);
        const bbHalfH = Math.abs(halfW * sin) + Math.abs(halfH * cos);

        const x0 = cx - bbHalfW;
        const x1 = cx + bbHalfW;
        const y0 = cy - bbHalfH;
        const y1 = cy + bbHalfH;

        vertices.push(
            x0, y0, x1, y0, x0, y1,
            x0, y1, x1, y0, x1, y1
        );

        const radius = (style === 'round' || style === 'round4')
            ? Math.min(box.rounding ?? 4, halfW, halfH)
            : 0;

        const border = box.borderWidth ?? 0;
        const shapeType = style === 'circle' ? 2 : 0;

        return {
            centerX: cx,
            centerY: cy,
            halfW,
            halfH,
            cos,
            sin,
            radius,
            border,
            shapeType,
            fill: box.fillColor,
            borderColor: box.borderColor ?? [0, 0, 0, 0]
        };
    }

    private buildPixelBoxPolySdf(
        vertices: number[],
        box: PixelBoxShape,
        p: AnnotationProjection
    ): {
        centerX: number;
        centerY: number;
        cos: number;
        sin: number;
        border: number;
        fill: [number, number, number, number];
        borderColor: [number, number, number, number];
        points: Float32Array;
        count: number;
        bbHalfW: number;
        bbHalfH: number;
    } | null {
        const style = box.boxStyle || 'square';
        const usePoly = (box.useAnalytic !== false) && (style === 'larrow' || style === 'rarrow' || style === 'darrow' || style === 'sawtooth' || style === 'roundtooth');
        if (!usePoly) return null;

        const cp = this.coordToPixel(box.x, box.y, box.ref, p);
        const cxRaw = cp.x;
        const cyRaw = cp.y;
        const rad = (box.rotation || 0) * (Math.PI / 180);
        const shouldSnap = Math.abs(rad) < 1e-4 && box.disableSnap !== true;
        const cx = shouldSnap ? snapDevicePixel(cxRaw) : cxRaw;
        const cy = shouldSnap ? snapDevicePixel(cyRaw) : cyRaw;

        const w = box.width;
        const h = box.height;

        const ptsLocal = this.buildPixelBoxLocalPoints(style, w, h, box);
        if (ptsLocal.length < 3) return null;

        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of ptsLocal) {
            const rx = p.x * cos - p.y * sin;
            const ry = p.x * sin + p.y * cos;
            minX = Math.min(minX, rx);
            minY = Math.min(minY, ry);
            maxX = Math.max(maxX, rx);
            maxY = Math.max(maxY, ry);
        }

        const bbHalfW = (maxX - minX) * 0.5;
        const bbHalfH = (maxY - minY) * 0.5;

        const x0 = cx - bbHalfW;
        const x1 = cx + bbHalfW;
        const y0 = cy - bbHalfH;
        const y1 = cy + bbHalfH;

        vertices.push(
            x0, y0, x1, y0, x0, y1,
            x0, y1, x1, y0, x1, y1
        );

        const maxPoints = 64;
        const count = Math.min(ptsLocal.length, maxPoints);
        const pointsData = new Float32Array(maxPoints * 2);
        const stride = Math.max(1, Math.floor(ptsLocal.length / count));
        let write = 0;
        for (let i = 0; i < ptsLocal.length && write < count; i += stride) {
            const p = ptsLocal[i];
            pointsData[write * 2] = p.x;
            pointsData[write * 2 + 1] = p.y;
            write++;
        }

        return {
            centerX: cx,
            centerY: cy,
            cos,
            sin,
            border: box.borderWidth ?? 0,
            fill: box.fillColor,
            borderColor: box.borderColor ?? [0, 0, 0, 0],
            points: pointsData,
            count: write,
            bbHalfW,
            bbHalfH
        };
    }

    private buildLineSdf(
        vertices: number[],
        line: LineShape,
        p: AnnotationProjection
    ): {
        x0: number;
        y0: number;
        x1: number;
        y1: number;
        width: number;
        color: [number, number, number, number];
    } | null {
        const px1 = this.dataToPixelX(line.x1, p);
        const px2 = this.dataToPixelX(line.x2, p);
        const py1 = this.dataToPixelY(line.y1, p);
        const py2 = this.dataToPixelY(line.y2, p);

        const width = line.width ?? 2;
        const half = width * 0.5 + 1.0;

        const minX = Math.min(px1, px2) - half;
        const maxX = Math.max(px1, px2) + half;
        const minY = Math.min(py1, py2) - half;
        const maxY = Math.max(py1, py2) + half;

        if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
            return null;
        }

        vertices.push(
            minX, minY, maxX, minY, minX, maxY,
            minX, maxY, maxX, minY, maxX, maxY
        );

        return {
            x0: px1,
            y0: py1,
            x1: px2,
            y1: py2,
            width,
            color: line.color
        };
    }

    private buildPixelBoxLocalPoints(style: string, w: number, h: number, box: PixelBoxShape): { x: number; y: number }[] {
        const pts: { x: number; y: number }[] = [];
        if (style === 'round' || style === 'round4') {
            const r = Math.min(box.rounding ?? 4, w / 2, h / 2);
            const segments = Math.max(6, Math.min(24, Math.ceil(r)));
            const corners = [
                { cx: w / 2 - r, cy: -h / 2 + r, start: 0, end: Math.PI / 2 },
                { cx: -w / 2 + r, cy: -h / 2 + r, start: Math.PI / 2, end: Math.PI },
                { cx: -w / 2 + r, cy: h / 2 - r, start: Math.PI, end: 3 * Math.PI / 2 },
                { cx: w / 2 - r, cy: h / 2 - r, start: 3 * Math.PI / 2, end: 2 * Math.PI }
            ];
            for (const corner of corners) {
                for (let i = 0; i <= segments; i++) {
                    const angle = corner.start + (corner.end - corner.start) * (i / segments);
                    pts.push({
                        x: corner.cx + r * Math.cos(angle),
                        y: corner.cy - r * Math.sin(angle)
                    });
                }
            }
        } else if (style === 'larrow') {
            const arrowD = Math.min(box.toothSize ?? 15, w);
            pts.push({ x: -w / 2 + arrowD, y: -h / 2 });
            pts.push({ x: w / 2, y: -h / 2 });
            pts.push({ x: w / 2, y: h / 2 });
            pts.push({ x: -w / 2 + arrowD, y: h / 2 });
            pts.push({ x: -w / 2 + arrowD, y: h / 6 });
            pts.push({ x: -w / 2, y: 0 });
            pts.push({ x: -w / 2 + arrowD, y: -h / 6 });
        } else if (style === 'rarrow') {
            const arrowD = Math.min(box.toothSize ?? 15, w);
            pts.push({ x: -w / 2, y: -h / 2 });
            pts.push({ x: w / 2 - arrowD, y: -h / 2 });
            pts.push({ x: w / 2 - arrowD, y: -h / 6 });
            pts.push({ x: w / 2, y: 0 });
            pts.push({ x: w / 2 - arrowD, y: h / 6 });
            pts.push({ x: w / 2 - arrowD, y: h / 2 });
            pts.push({ x: -w / 2, y: h / 2 });
        } else if (style === 'darrow') {
            const arrowD = Math.min(box.toothSize ?? 15, w / 2);
            pts.push({ x: -w / 2 + arrowD, y: -h / 2 });
            pts.push({ x: w / 2 - arrowD, y: -h / 2 });
            pts.push({ x: w / 2 - arrowD, y: -h / 6 });
            pts.push({ x: w / 2, y: 0 });
            pts.push({ x: w / 2 - arrowD, y: h / 6 });
            pts.push({ x: w / 2 - arrowD, y: h / 2 });
            pts.push({ x: -w / 2 + arrowD, y: h / 2 });
            pts.push({ x: -w / 2 + arrowD, y: h / 6 });
            pts.push({ x: -w / 2, y: 0 });
            pts.push({ x: -w / 2 + arrowD, y: -h / 6 });
        } else if (style === 'sawtooth') {
            const tSize = Math.max(1, box.toothSize ?? 5);
            const teeth = Math.max(1, Math.min(24, Math.floor(w / tSize)));
            const actualT = w / teeth;
            pts.push({ x: -w / 2, y: -h / 2 });
            pts.push({ x: w / 2, y: -h / 2 });
            pts.push({ x: w / 2, y: h / 2 - actualT });
            for (let i = 0; i < teeth; i++) {
                pts.push({ x: w / 2 - (i + 0.5) * actualT, y: h / 2 });
                pts.push({ x: w / 2 - (i + 1) * actualT, y: h / 2 - actualT });
            }
        } else if (style === 'roundtooth') {
            const wSize = Math.max(2, box.toothSize ?? 10);
            const waves = Math.max(1, Math.min(24, Math.floor(w / wSize)));
            const actualW = w / waves;
            pts.push({ x: -w / 2, y: -h / 2 });
            pts.push({ x: w / 2, y: -h / 2 });
            pts.push({ x: w / 2, y: h / 2 - 5 });
            for (let i = 0; i < waves; i++) {
                pts.push({ x: w / 2 - (i + 0.5) * actualW, y: h / 2 });
                pts.push({ x: w / 2 - (i + 1) * actualW, y: h / 2 - 5 });
            }
        } else if (style === 'circle') {
            const segments = Math.max(24, Math.min(96, Math.ceil(Math.max(w, h) / 2)));
            for (let i = 0; i < segments; i++) {
                const angle = (i / segments) * Math.PI * 2;
                pts.push({ x: (w / 2) * Math.cos(angle), y: (h / 2) * Math.sin(angle) });
            }
        } else {
            pts.push({ x: -w / 2, y: -h / 2 });
            pts.push({ x: w / 2, y: -h / 2 });
            pts.push({ x: w / 2, y: h / 2 });
            pts.push({ x: -w / 2, y: h / 2 });
        }
        return pts;
    }

    private addLineVertices(
        vertices: number[],
        line: LineShape,
        p: AnnotationProjection
    ): void {
        // Convert data coords to pixel coords
        const px1 = this.dataToPixelX(line.x1, p);
        const px2 = this.dataToPixelX(line.x2, p);
        const py1 = this.dataToPixelY(line.y1, p);
        const py2 = this.dataToPixelY(line.y2, p);

        const width = line.width ?? 2;

        // Calculate perpendicular offset for line width
        const dx = px2 - px1;
        const dy = py2 - py1;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len === 0) return;

        const nx = -dy / len * width / 2;
        const ny = dx / len * width / 2;

        // Line as quad
        const x1 = px1 + nx;
        const y1 = py1 + ny;
        const x2 = px1 - nx;
        const y2 = py1 - ny;
        const x3 = px2 + nx;
        const y3 = py2 + ny;
        const x4 = px2 - nx;
        const y4 = py2 - ny;

        const c = line.color;

        // Triangle 1
        vertices.push(x1, y1, c[0], c[1], c[2], c[3]);
        vertices.push(x2, y2, c[0], c[1], c[2], c[3]);
        vertices.push(x3, y3, c[0], c[1], c[2], c[3]);

        // Triangle 2
        vertices.push(x2, y2, c[0], c[1], c[2], c[3]);
        vertices.push(x4, y4, c[0], c[1], c[2], c[3]);
        vertices.push(x3, y3, c[0], c[1], c[2], c[3]);
    }

    private addQuadVertices(
        vertices: number[],
        x1: number, y1: number,
        x2: number, y2: number,
        color: [number, number, number, number]
    ): void {
        const c = color;

        // Triangle 1
        vertices.push(x1, y1, c[0], c[1], c[2], c[3]);
        vertices.push(x2, y1, c[0], c[1], c[2], c[3]);
        vertices.push(x1, y2, c[0], c[1], c[2], c[3]);

        // Triangle 2
        vertices.push(x2, y1, c[0], c[1], c[2], c[3]);
        vertices.push(x2, y2, c[0], c[1], c[2], c[3]);
        vertices.push(x1, y2, c[0], c[1], c[2], c[3]);
    }

    /**
     * Dispose GPU resources
     */
    dispose(): void {
        this.device = null;
        this.pipeline = null;
        this.pickingPipeline = null;
        this.pickingBindGroupLayout = null;
        this.sdfPipeline = null;
        this.instancedSdfPipeline = null;
        this.instancedUniformBuffer?.destroy();
        this.instancedUniformBuffer = null;
        this.instancedBindGroup = null;
        this.instancedQuadBuffer?.destroy();
        this.instancedQuadBuffer = null;
        this.polyPipeline = null;
    }
}

// === Factory ===

export function createAnnotationShapeCompiler(): AnnotationShapeCompiler {
    return new AnnotationShapeCompiler();
}
