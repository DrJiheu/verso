import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createBuffer, writeTextureR32Float } from '../core/resources';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline, createDebugSampler, createDebugTexture } from '../core/gpu_debug';
import { logShaderCompilationInfo } from '../core/wgsl';
import { Color } from '../core/color';
import { getColormapLutTexture, parseColorToRgba, type ColormapName } from './colormap';
import { normalizeCommonPlotOpts } from './common_opts';
import { TRANSFORM_WGSL } from '../core/transform';

const SURFACE2D_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style0 {
    opacity: f32,
    vmin: f32,
    vmax: f32,
    interp: f32,
    lowclip_enabled: f32,
    highclip_enabled: f32,
    _pad0: f32,
    _pad1: f32,
    nan_color: vec4<f32>,
    lowclip_color: vec4<f32>,
    highclip_color: vec4<f32>,
}
struct Style1 {
    heightScale: f32,
    ambient: f32,
    diffuse: f32,
    _pad0: f32,
}
struct Light {
    dir: vec3<f32>,
    _pad1: f32,
}
@group(1) @binding(0) var<uniform> u_style0 : Style0;
@group(1) @binding(1) var<uniform> u_style1 : Style1;
@group(1) @binding(2) var<uniform> u_light : Light;
@group(1) @binding(3) var u_lut_sampler : sampler;
@group(1) @binding(4) var u_lut_tex : texture_2d<f32>;
@group(1) @binding(5) var u_data_tex : texture_2d<f32>;

struct VertexIn {
    @location(0) position : vec2<f32>,
    @location(1) uv : vec2<f32>,
}

struct VertexOut {
    @builtin(position) position : vec4<f32>,
    @location(0) uv : vec2<f32>,
}

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
    var out: VertexOut;
    let tx = transform_x(input.position.x, u_scales);
    let ty = transform_y(input.position.y, u_scales);
    out.position = u_transform.mvp * vec4<f32>(tx, ty, 0.0, 1.0);
    out.uv = input.uv;
    return out;
}

fn finite_or(v: f32, fallback: f32) -> f32 {
    if (v != v || abs(v) > 1.0e30) { return fallback; }
    return v;
}

fn sampleValue(coord: vec2<f32>, texSize: vec2<f32>, interp: f32) -> f32 {
    let base = floor(coord);
    let frac = coord - base;
    let maxCoord = texSize - vec2<f32>(1.0);
    if (interp < 0.5) {
        let nearest = clamp(round(coord), vec2<f32>(0.0), maxCoord);
        return textureLoad(u_data_tex, vec2<i32>(nearest), 0).x;
    }
    let i0 = clamp(base, vec2<f32>(0.0), maxCoord);
    let i1 = clamp(base + vec2<f32>(1.0), vec2<f32>(0.0), maxCoord);
    let c00 = textureLoad(u_data_tex, vec2<i32>(i0), 0).x;
    let c10 = textureLoad(u_data_tex, vec2<i32>(vec2<f32>(i1.x, i0.y)), 0).x;
    let c01 = textureLoad(u_data_tex, vec2<i32>(vec2<f32>(i0.x, i1.y)), 0).x;
    let c11 = textureLoad(u_data_tex, vec2<i32>(i1), 0).x;
    let cx0 = mix(c00, c10, frac.x);
    let cx1 = mix(c01, c11, frac.x);
    return mix(cx0, cx1, frac.y);
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
    let texSize = vec2<f32>(textureDimensions(u_data_tex));
    let coord = input.uv * texSize - vec2<f32>(0.5);
    let maxCoord = texSize - vec2<f32>(1.0);
    let nearest = clamp(round(coord), vec2<f32>(0.0), maxCoord);

    let value = sampleValue(coord, texSize, u_style0.interp);
    if (value != value || abs(value) > 1.0e30) {
        let outAlpha = u_style0.nan_color.a * u_style0.opacity;
        return vec4<f32>(u_style0.nan_color.rgb * outAlpha, outAlpha);
    }

    let leftRaw = textureLoad(u_data_tex, vec2<i32>(clamp(nearest + vec2<f32>(-1.0, 0.0), vec2<f32>(0.0), maxCoord)), 0).x;
    let rightRaw = textureLoad(u_data_tex, vec2<i32>(clamp(nearest + vec2<f32>(1.0, 0.0), vec2<f32>(0.0), maxCoord)), 0).x;
    let downRaw = textureLoad(u_data_tex, vec2<i32>(clamp(nearest + vec2<f32>(0.0, -1.0), vec2<f32>(0.0), maxCoord)), 0).x;
    let upRaw = textureLoad(u_data_tex, vec2<i32>(clamp(nearest + vec2<f32>(0.0, 1.0), vec2<f32>(0.0), maxCoord)), 0).x;
    let left = finite_or(leftRaw, value);
    let right = finite_or(rightRaw, value);
    let down = finite_or(downRaw, value);
    let up = finite_or(upRaw, value);

    let dx = (right - left) * 0.5 * u_style1.heightScale;
    let dy = (up - down) * 0.5 * u_style1.heightScale;
    let n = normalize(vec3<f32>(-dx, -dy, 1.0));
    let l = normalize(u_light.dir);
    let diffuse = max(dot(n, l), 0.0);
    let shade = clamp(u_style1.ambient + u_style1.diffuse * diffuse, 0.0, 2.0);

    let denom = max(1e-6, u_style0.vmax - u_style0.vmin);
    let raw = (value - u_style0.vmin) / denom;
    let lut = textureSampleLevel(u_lut_tex, u_lut_sampler, vec2<f32>(clamp(raw, 0.0, 1.0), 0.5), 0.0);
    var c = lut;
    if (raw < 0.0 && u_style0.lowclip_enabled > 0.5) {
        c = u_style0.lowclip_color;
    } else if (raw > 1.0 && u_style0.highclip_enabled > 0.5) {
        c = u_style0.highclip_color;
    }
    let outAlpha = c.a * u_style0.opacity;
    let rgb = c.rgb * shade;
    return vec4<f32>(rgb * outAlpha, outAlpha);
}
`;

export interface Surface2DOpts {
    name?: string;
    label?: string;
    width: number;
    height: number;
    extent?: { xmin: number; xmax: number; ymin: number; ymax: number };
    origin?: 'lower' | 'upper';
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    alpha?: number;
    opacity?: number;
    filter?: 'nearest' | 'linear';
    interpolation?: 'nearest' | 'linear';
    heightScale?: number;
    ambient?: number;
    diffuse?: number;
    lightDir?: [number, number, number];
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

function parseSurface2DColor(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

export function normalizeSurface2DOpts(opts: Surface2DOpts): Surface2DOpts {
    const normalized: Surface2DOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    if (opts.filter !== undefined && opts.interpolation === undefined) normalized.interpolation = opts.filter;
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

export class Surface2DPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Surface2D';

    axis: Axis;
    values: Observable<Float32Array>;
    opts: Surface2DOpts;

    private pipeline: GPURenderPipeline | null = null;
    private style0Buffer: GPUBuffer | null = null;
    private style1Buffer: GPUBuffer | null = null;
    private lightBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private texture: GPUTexture | null = null;
    private textureView: GPUTextureView | null = null;
    private lutTexture: GPUTexture | null = null;
    private lutView: GPUTextureView | null = null;
    private lutSampler: GPUSampler | null = null;
    private textureSize: { width: number; height: number } | null = null;
    private lastColormapKey = '';
    private shaderRange = { vmin: 0, vmax: 1 };
    private colorRange = { vmin: 0, vmax: 1 };
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;

    constructor(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: Surface2DOpts) {
        this.axis = axis;
        this.values = (isObservable(values) ? values : new Observable(values)) as Observable<Float32Array>;
        this.opts = normalizeSurface2DOpts(opts);
        this.name = this.opts.name ?? 'Surface2D';

        this.subscriptions.push(
            this.values.subscribe(() => {
                this.dirty = true;
                this.axis.onRequestRender?.();
            })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<Surface2DOpts>) {
        this.opts = normalizeSurface2DOpts({ ...this.opts, ...opts } as Surface2DOpts);
        this.name = this.opts.name ?? this.name;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.subscriptions.forEach(unsub => unsub());
        this.subscriptions = [];
        this.texture?.destroy();
        this.lutTexture?.destroy();
        this.vertexBuffer?.destroy();
        this.style0Buffer?.destroy();
        this.style1Buffer?.destroy();
        this.lightBuffer?.destroy();
        this.texture = null;
        this.lutTexture = null;
        this.vertexBuffer = null;
        this.style0Buffer = null;
        this.style1Buffer = null;
        this.lightBuffer = null;
        this.pipeline = null;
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
                label: 'Surface2D.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
                    { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
                    { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }
                ]
            }, 'Surface2D.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: SURFACE2D_WGSL });
            logShaderCompilationInfo(module, 'Surface2D');

            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Surface2D',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [{
                        arrayStride: 16,
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: 'float32x2' },
                            { shaderLocation: 1, offset: 8, format: 'float32x2' }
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
                    depthWriteEnabled: false,
                    depthCompare: 'always',
                    format: 'depth24plus'
                },
                multisample: { count: this.currentSampleCount }
            }, 'Surface2D');
        }

        this.ensureVertexBuffer(device);
        this.ensureTexture(device);
        this.ensureLut(device);

        if (!this.style0Buffer) {
            this.style0Buffer = createBuffer(device, new Float32Array(24), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Surface2D.Style0');
        }
        if (!this.style1Buffer) {
            this.style1Buffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Surface2D.Style1');
        }
        if (!this.lightBuffer) {
            this.lightBuffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Surface2D.Light');
        }

        const opacity = this.opts.opacity ?? 1.0;
        const interp = (this.opts.interpolation ?? 'nearest') === 'linear' ? 1.0 : 0.0;
        const lowclipEnabled = this.opts.lowclip !== undefined ? 1.0 : 0.0;
        const highclipEnabled = this.opts.highclip !== undefined ? 1.0 : 0.0;
        const nanColor = parseSurface2DColor(this.opts.nan_color, [0, 0, 0, 0]);
        const lowclipColor = parseSurface2DColor(this.opts.lowclip, [0, 0, 0, 1]);
        const highclipColor = parseSurface2DColor(this.opts.highclip, [1, 1, 1, 1]);
        const style0 = new Float32Array(24);
        style0[0] = opacity;
        style0[1] = this.shaderRange.vmin;
        style0[2] = this.shaderRange.vmax;
        style0[3] = interp;
        style0[4] = lowclipEnabled;
        style0[5] = highclipEnabled;
        style0.set(nanColor, 8);
        style0.set(lowclipColor, 12);
        style0.set(highclipColor, 16);
        device.queue.writeBuffer(this.style0Buffer, 0, style0);

        const range = Math.max(1e-6, this.shaderRange.vmax - this.shaderRange.vmin);
        const heightScale = this.opts.heightScale ?? (1.0 / range);
        const ambient = this.opts.ambient ?? 0.3;
        const diffuse = this.opts.diffuse ?? 0.9;
        device.queue.writeBuffer(this.style1Buffer, 0, new Float32Array([
            heightScale,
            ambient,
            diffuse,
            0
        ]));

        const light = this.opts.lightDir ?? [0.4, 0.6, 1.0];
        device.queue.writeBuffer(this.lightBuffer, 0, new Float32Array([light[0], light[1], light[2], 0]));

        if (this.pipeline && this.style0Buffer && this.style1Buffer && this.lightBuffer && this.textureView && this.lutView && this.lutSampler) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Surface2D.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.style0Buffer } },
                    { binding: 1, resource: { buffer: this.style1Buffer } },
                    { binding: 2, resource: { buffer: this.lightBuffer } },
                    { binding: 3, resource: this.lutSampler },
                    { binding: 4, resource: this.lutView },
                    { binding: 5, resource: this.textureView }
                ]
            }, 'Surface2D.StyleBindGroup');
        }
    }

    private ensureVertexBuffer(device: GPUDevice) {
        const extent = this.getExtent();
        const origin = this.opts.origin ?? 'lower';
        const topV = origin === 'upper' ? 0 : 1;
        const bottomV = origin === 'upper' ? 1 : 0;

        const verts = new Float32Array([
            extent.xmin, extent.ymin, 0, bottomV,
            extent.xmax, extent.ymin, 1, bottomV,
            extent.xmin, extent.ymax, 0, topV,
            extent.xmin, extent.ymax, 0, topV,
            extent.xmax, extent.ymin, 1, bottomV,
            extent.xmax, extent.ymax, 1, topV
        ]);

        if (!this.vertexBuffer) {
            this.vertexBuffer = createDebugBuffer(device, {
                label: 'Surface2D.VertexBuffer',
                size: verts.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
            }, 'Surface2D.VertexBuffer');
        }

        device.queue.writeBuffer(this.vertexBuffer, 0, verts);
    }

    private ensureTexture(device: GPUDevice) {
        const width = Math.max(1, Math.floor(this.opts.width));
        const height = Math.max(1, Math.floor(this.opts.height));

        if (!this.texture || !this.textureSize || this.textureSize.width !== width || this.textureSize.height !== height) {
            this.texture?.destroy();
            this.texture = createDebugTexture(device, {
                label: 'Surface2D.DataTexture',
                size: [width, height],
                format: 'r32float',
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
            }, 'Surface2D.DataTexture');
            this.textureView = this.texture.createView();
            this.textureSize = { width, height };
            this.dirty = true;
        }

        if (!this.dirty || !this.texture) return;
        const values = this.values.get();
        const scalar = this.valuesToScalar(values, width, height);
        writeTextureR32Float(device, this.texture, scalar, width, height);
        this.dirty = false;
    }

    private ensureLut(device: GPUDevice) {
        const colormap = this.opts.colormap ?? 'viridis';
        const key = colormap;
        if (!this.lutTexture || this.lastColormapKey !== key) {
            this.lastColormapKey = key;
            this.lutTexture = getColormapLutTexture(device, colormap);
            this.lutView = this.lutTexture.createView();
        }
        if (!this.lutSampler) {
            this.lutSampler = createDebugSampler(device, {
                label: 'Surface2D.LutSampler',
                magFilter: 'linear',
                minFilter: 'linear'
            }, 'Surface2D.LutSampler');
        }
    }

    private valuesToScalar(values: Float32Array, width: number, height: number): Float32Array {
        const total = width * height;
        const scalar = new Float32Array(total);

        let vmin = this.opts.vmin ?? Infinity;
        let vmax = this.opts.vmax ?? -Infinity;
        if (this.opts.vmin === undefined || this.opts.vmax === undefined) {
            const len = Math.min(values.length, total);
            for (let i = 0; i < len; i++) {
                const v = values[i];
                if (!isFinite(v)) continue;
                if (this.opts.vmin === undefined && v < vmin) vmin = v;
                if (this.opts.vmax === undefined && v > vmax) vmax = v;
            }
        }

        if (!isFinite(vmin) || !isFinite(vmax)) {
            vmin = 0;
            vmax = 1;
        }
        this.shaderRange = { vmin, vmax };
        this.colorRange = { vmin, vmax };

        const origin = this.opts.origin ?? 'lower';
        const len = Math.min(values.length, total);
        for (let i = 0; i < len; i++) {
            const v = values[i];
            const row = Math.floor(i / width);
            const col = i - row * width;
            const outRow = origin === 'upper' ? row : (height - 1 - row);
            const outIndex = (outRow * width + col);
            if (!isFinite(v)) {
                scalar[outIndex] = NaN;
                continue;
            }
            scalar[outIndex] = v;
        }

        return scalar;
    }

    private getExtent() {
        const width = Math.max(1, Math.floor(this.opts.width));
        const height = Math.max(1, Math.floor(this.opts.height));
        const extent = this.opts.extent;
        if (extent) return extent;
        return { xmin: 0, xmax: width, ymin: 0, ymax: height };
    }

    compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        if (!this.pipeline || !this.vertexBuffer || !this.styleBindGroup) return [];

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
            vertexBuffers: [{ slot: 0, buffer: this.vertexBuffer }],
            vertexCount: 6,
            instanceCount: 1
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
            pass.draw(p.vertexCount!, p.instanceCount!, 0, 0);
        }
    }

    getBounds() {
        if (this.opts.visible === false) return null;
        const extent = this.getExtent();
        return { xmin: extent.xmin, xmax: extent.xmax, ymin: extent.ymin, ymax: extent.ymax };
    }

    getColorRange() {
        return { vmin: this.colorRange.vmin, vmax: this.colorRange.vmax, colormap: this.opts.colormap ?? 'viridis' };
    }
}

export function surface2d(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: Surface2DOpts) {
    return new Surface2DPlot(axis, values, opts);
}
