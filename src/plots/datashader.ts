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

const DATASHADER_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    opacity: f32,
    vmin: f32,
    vmax: f32,
    interp: f32,
    normalize: f32,
    soft_range: f32,
    lin_thresh: f32,
    lowclip_enabled: f32,
    highclip_enabled: f32,
    _pad0: f32,
    _pad1: f32,
    _pad2: f32,
    nan_color: vec4<f32>,
    lowclip_color: vec4<f32>,
    highclip_color: vec4<f32>,
}
@group(1) @binding(0) var<uniform> u_style : Style;
@group(1) @binding(1) var u_lut_sampler : sampler;
@group(1) @binding(2) var u_lut_tex : texture_2d<f32>;
@group(1) @binding(3) var u_data_tex : texture_2d<f32>;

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

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4<f32> {
    let texSize = vec2<f32>(textureDimensions(u_data_tex));
    let coord = input.uv * texSize - vec2<f32>(0.5);
    let base = floor(coord);
    let frac = coord - base;
    let maxCoord = texSize - vec2<f32>(1.0);

    var value: f32;
    if (u_style.interp < 0.5) {
        let nearest = clamp(round(coord), vec2<f32>(0.0), maxCoord);
        value = textureLoad(u_data_tex, vec2<i32>(nearest), 0).x;
    } else {
        let i0 = clamp(base, vec2<f32>(0.0), maxCoord);
        let i1 = clamp(base + vec2<f32>(1.0), vec2<f32>(0.0), maxCoord);
        let c00 = textureLoad(u_data_tex, vec2<i32>(i0), 0).x;
        let c10 = textureLoad(u_data_tex, vec2<i32>(vec2<f32>(i1.x, i0.y)), 0).x;
        let c01 = textureLoad(u_data_tex, vec2<i32>(vec2<f32>(i0.x, i1.y)), 0).x;
        let c11 = textureLoad(u_data_tex, vec2<i32>(i1), 0).x;
        let cx0 = mix(c00, c10, frac.x);
        let cx1 = mix(c01, c11, frac.x);
        value = mix(cx0, cx1, frac.y);
    }

    var final_color: vec4<f32>;
    if (value != value || abs(value) > 1.0e30) {
        final_color = u_style.nan_color;
    } else {
        var v = value;
        var invalid = false;
        if (u_style.normalize > 0.5 && u_style.normalize < 1.5) {
            if (v <= 0.0) {
                invalid = true;
            } else {
                v = log(1.0 + v);
            }
        } else if (u_style.normalize > 1.5) {
            let s = sign(v);
            v = s * log(1.0 + abs(v) / max(1e-6, u_style.lin_thresh));
        }

        if (invalid) {
            final_color = u_style.nan_color;
        } else {
            let denom = max(1e-6, u_style.vmax - u_style.vmin);
            let raw = (v - u_style.vmin) / denom;
            var t: f32;
            if (u_style.soft_range > 0.0) {
                t = smoothstep(-u_style.soft_range, 1.0 + u_style.soft_range, raw);
            } else {
                t = clamp(raw, 0.0, 1.0);
            }
            let lut = textureSampleLevel(u_lut_tex, u_lut_sampler, vec2<f32>(clamp(t, 0.0, 1.0), 0.5), 0.0);
            if (raw < 0.0 && u_style.lowclip_enabled > 0.5) {
                final_color = u_style.lowclip_color;
            } else if (raw > 1.0 && u_style.highclip_enabled > 0.5) {
                final_color = u_style.highclip_color;
            } else {
                final_color = lut;
            }
        }
    }
    let outAlpha = final_color.a * u_style.opacity;
    return vec4<f32>(final_color.rgb * outAlpha, outAlpha);
}
`;

export interface DatashaderOpts {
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
    normalize?: 'linear' | 'log' | 'symlog';
    linThreshold?: number;
    softRange?: number;
    aggregation?: 'count' | 'sum' | 'mean' | 'max';
    weights?: Float32Array | Observable<Float32Array>;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

function parseDatashaderColor(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

export function normalizeDatashaderOpts(opts: DatashaderOpts): DatashaderOpts {
    const normalized: DatashaderOpts = normalizeCommonPlotOpts({ ...opts });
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

export class DatashaderPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Datashader';

    axis: Axis;
    x: Observable<Float32Array>;
    y: Observable<Float32Array>;
    weights: Observable<Float32Array> | null = null;
    opts: DatashaderOpts;

    private pipeline: GPURenderPipeline | null = null;
    private styleBuffer: GPUBuffer | null = null;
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
    private colorRange = { vmin: 0, vmax: 1, normalize: 'linear' as 'linear' | 'log' | 'symlog' };
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private weightsSubscription?: () => void;
    private currentSampleCount = 1;
    private lastLayoutID = -1;
    private computedExtent: { xmin: number; xmax: number; ymin: number; ymax: number } | null = null;

    constructor(axis: Axis, x: Float32Array | Observable<Float32Array>, y: Float32Array | Observable<Float32Array>, opts: DatashaderOpts) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        this.opts = normalizeDatashaderOpts(opts);
        this.name = this.opts.name ?? 'Datashader';

        this.subscriptions.push(
            this.x.subscribe(() => {
                this.dirty = true;
                this.axis.onRequestRender?.();
            }),
            this.y.subscribe(() => {
                this.dirty = true;
                this.axis.onRequestRender?.();
            })
        );

        this.attachWeights(this.opts.weights);
        this.axis.addPlot(this);
    }

    private attachWeights(weights?: Float32Array | Observable<Float32Array>) {
        if (this.weightsSubscription) {
            this.weightsSubscription();
            this.weightsSubscription = undefined;
        }
        this.weights = null;
        if (!weights) return;

        this.weights = (isObservable(weights) ? weights : new Observable(weights)) as Observable<Float32Array>;
        this.weightsSubscription = this.weights.subscribe(() => {
            this.dirty = true;
            this.axis.onRequestRender?.();
        });
    }

    setOpts(opts: Partial<DatashaderOpts>) {
        this.opts = normalizeDatashaderOpts({ ...this.opts, ...opts } as DatashaderOpts);
        this.name = this.opts.name ?? this.name;
        if (opts.weights !== undefined) {
            this.attachWeights(opts.weights);
        }
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.subscriptions.forEach(unsub => unsub());
        this.subscriptions = [];
        if (this.weightsSubscription) {
            this.weightsSubscription();
            this.weightsSubscription = undefined;
        }
        this.texture?.destroy();
        this.lutTexture?.destroy();
        this.vertexBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.texture = null;
        this.lutTexture = null;
        this.vertexBuffer = null;
        this.styleBuffer = null;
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
                label: 'Datashader.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
                    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }
                ]
            }, 'Datashader.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: DATASHADER_WGSL });
            logShaderCompilationInfo(module, 'Datashader');

            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Datashader',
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
            }, 'Datashader');
        }

        this.ensureVertexBuffer(device);
        this.ensureTexture(device);
        this.ensureLut(device);

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(24), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Datashader.StyleBuffer');
        }

        const opacity = this.opts.opacity ?? 1.0;
        const interp = (this.opts.interpolation ?? 'nearest') === 'linear' ? 1.0 : 0.0;
        const normalize = this.opts.normalize ?? 'linear';
        const normalizeMode = normalize === 'log' ? 1.0 : (normalize === 'symlog' ? 2.0 : 0.0);
        const softRange = Math.max(0, this.opts.softRange ?? 0);
        const linThresh = Math.max(1e-6, this.opts.linThreshold ?? 1.0);
        const lowclipEnabled = this.opts.lowclip !== undefined ? 1.0 : 0.0;
        const highclipEnabled = this.opts.highclip !== undefined ? 1.0 : 0.0;
        const nanColor = parseDatashaderColor(this.opts.nan_color, [0, 0, 0, 0]);
        const lowclipColor = parseDatashaderColor(this.opts.lowclip, [0, 0, 0, 1]);
        const highclipColor = parseDatashaderColor(this.opts.highclip, [1, 1, 1, 1]);
        const styleData = new Float32Array(24);
        styleData[0] = opacity;
        styleData[1] = this.shaderRange.vmin;
        styleData[2] = this.shaderRange.vmax;
        styleData[3] = interp;
        styleData[4] = normalizeMode;
        styleData[5] = softRange;
        styleData[6] = linThresh;
        styleData[7] = lowclipEnabled;
        styleData[8] = highclipEnabled;
        styleData.set(nanColor, 12);
        styleData.set(lowclipColor, 16);
        styleData.set(highclipColor, 20);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);

        if (this.pipeline && this.styleBuffer && this.textureView && this.lutView && this.lutSampler) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Datashader.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } },
                    { binding: 1, resource: this.lutSampler },
                    { binding: 2, resource: this.lutView },
                    { binding: 3, resource: this.textureView }
                ]
            }, 'Datashader.StyleBindGroup');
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
                label: 'Datashader.VertexBuffer',
                size: verts.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
            }, 'Datashader.VertexBuffer');
        }

        device.queue.writeBuffer(this.vertexBuffer, 0, verts);
    }

    private ensureTexture(device: GPUDevice) {
        const width = Math.max(1, Math.floor(this.opts.width));
        const height = Math.max(1, Math.floor(this.opts.height));

        if (!this.texture || !this.textureSize || this.textureSize.width !== width || this.textureSize.height !== height) {
            this.texture?.destroy();
            this.texture = createDebugTexture(device, {
                label: 'Datashader.DataTexture',
                size: [width, height],
                format: 'r32float',
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
            }, 'Datashader.DataTexture');
            this.textureView = this.texture.createView();
            this.textureSize = { width, height };
            this.dirty = true;
        }

        if (!this.dirty || !this.texture) return;
        const scalar = this.buildScalar(width, height);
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
                label: 'Datashader.LutSampler',
                magFilter: 'linear',
                minFilter: 'linear'
            }, 'Datashader.LutSampler');
        }
    }

    private buildScalar(width: number, height: number): Float32Array {
        const total = width * height;
        const scalar = new Float32Array(total);

        const bins = this.buildBins(width, height);
        const normalize = this.opts.normalize ?? 'linear';
        const linThresh = Math.max(1e-6, this.opts.linThreshold ?? 1.0);
        const transform = (v: number) => {
            if (normalize === 'log') return Math.log1p(Math.max(0, v));
            if (normalize === 'symlog') return Math.sign(v) * Math.log1p(Math.abs(v) / linThresh);
            return v;
        };
        const isValid = (v: number) => {
            if (!isFinite(v)) return false;
            if (normalize === 'log') return v > 0;
            return true;
        };

        let vminRaw = this.opts.vmin ?? Infinity;
        let vmaxRaw = this.opts.vmax ?? -Infinity;
        let minT = this.opts.vmin !== undefined ? transform(this.opts.vmin) : Infinity;
        let maxT = this.opts.vmax !== undefined ? transform(this.opts.vmax) : -Infinity;

        if (this.opts.vmin === undefined || this.opts.vmax === undefined) {
            for (let i = 0; i < total; i++) {
                const v = bins[i];
                if (!isValid(v)) continue;
                if (this.opts.vmin === undefined && v < vminRaw) vminRaw = v;
                if (this.opts.vmax === undefined && v > vmaxRaw) vmaxRaw = v;
                const tv = transform(v);
                if (this.opts.vmin === undefined && tv < minT) minT = tv;
                if (this.opts.vmax === undefined && tv > maxT) maxT = tv;
            }
        }

        if (!isFinite(vminRaw) || !isFinite(vmaxRaw)) {
            vminRaw = 0;
            vmaxRaw = 1;
        }
        if (!isFinite(minT) || !isFinite(maxT)) {
            minT = transform(vminRaw);
            maxT = transform(vmaxRaw);
        }

        const origin = this.opts.origin ?? 'lower';
        for (let i = 0; i < total; i++) {
            const v = bins[i];
            const row = Math.floor(i / width);
            const col = i - row * width;
            const outRow = origin === 'upper' ? row : (height - 1 - row);
            const outIndex = (outRow * width + col);
            scalar[outIndex] = isFinite(v) ? v : NaN;
        }

        this.shaderRange = { vmin: minT, vmax: maxT };
        this.colorRange = { vmin: vminRaw, vmax: vmaxRaw, normalize };
        return scalar;
    }

    private buildBins(width: number, height: number): Float32Array {
        const bins = new Float32Array(width * height);
        const counts = new Float32Array(width * height);
        const x = this.x.get();
        const y = this.y.get();
        const weights = this.weights?.get();
        const n = Math.min(x.length, y.length, weights ? weights.length : Infinity);
        const aggregation = this.opts.aggregation ?? (weights ? 'sum' : 'count');
        const origin = this.opts.origin ?? 'lower';
        if (aggregation === 'max') {
            for (let i = 0; i < bins.length; i++) bins[i] = NaN;
        }

        const extent = this.computeExtent(x, y, n);
        this.computedExtent = extent;

        const xSpan = extent.xmax - extent.xmin;
        const ySpan = extent.ymax - extent.ymin;
        if (xSpan === 0 || ySpan === 0 || n === 0) return bins;

        for (let i = 0; i < n; i++) {
            const xv = x[i];
            const yv = y[i];
            if (!isFinite(xv) || !isFinite(yv)) continue;
            const u = (xv - extent.xmin) / xSpan;
            const v = (yv - extent.ymin) / ySpan;
            if (u < 0 || u > 1 || v < 0 || v > 1) continue;

            let col = Math.floor(u * width);
            let row = origin === 'upper' ? Math.floor(v * height) : Math.floor((1 - v) * height);
            if (col >= width) col = width - 1;
            if (row >= height) row = height - 1;
            if (col < 0 || row < 0) continue;
            const idx = row * width + col;
            const value = weights ? (weights[i] ?? 0) : 1;
            if (aggregation === 'count') {
                bins[idx] += 1;
            } else if (aggregation === 'sum' || aggregation === 'mean') {
                bins[idx] += value;
            } else if (aggregation === 'max') {
                bins[idx] = isFinite(bins[idx]) ? Math.max(bins[idx], value) : value;
            }
            if (aggregation === 'mean') {
                counts[idx] += 1;
            }
        }

        if (aggregation === 'mean') {
            for (let i = 0; i < bins.length; i++) {
                const c = counts[i];
                if (c > 0) bins[i] = bins[i] / c;
                else bins[i] = NaN;
            }
        }

        return bins;
    }

    private computeExtent(x: Float32Array, y: Float32Array, n: number) {
        if (this.opts.extent) return this.opts.extent;
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        for (let i = 0; i < n; i++) {
            const xv = x[i];
            const yv = y[i];
            if (!isFinite(xv) || !isFinite(yv)) continue;
            if (xv < xmin) xmin = xv;
            if (xv > xmax) xmax = xv;
            if (yv < ymin) ymin = yv;
            if (yv > ymax) ymax = yv;
        }
        if (!isFinite(xmin) || !isFinite(xmax) || !isFinite(ymin) || !isFinite(ymax)) {
            return { xmin: 0, xmax: 1, ymin: 0, ymax: 1 };
        }
        if (xmin === xmax) xmax = xmin + 1;
        if (ymin === ymax) ymax = ymin + 1;
        return { xmin, xmax, ymin, ymax };
    }

    private getExtent() {
        if (this.opts.extent) return this.opts.extent;
        if (this.computedExtent) return this.computedExtent;
        return { xmin: 0, xmax: 1, ymin: 0, ymax: 1 };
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
        return {
            vmin: this.colorRange.vmin,
            vmax: this.colorRange.vmax,
            colormap: this.opts.colormap ?? 'viridis',
            normalize: this.colorRange.normalize,
            aggregation: this.opts.aggregation ?? (this.weights ? 'sum' : 'count'),
            softRange: this.opts.softRange ?? 0,
            linThreshold: this.opts.linThreshold ?? 1
        };
    }
}

export function datashader(axis: Axis, x: Float32Array | Observable<Float32Array>, y: Float32Array | Observable<Float32Array>, opts: DatashaderOpts) {
    return new DatashaderPlot(axis, x, y, opts);
}
