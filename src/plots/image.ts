import { Observable, isObservable, type IObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createBuffer, writeTextureRGBA8 } from '../core/resources';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline, createDebugSampler, createDebugTexture } from '../core/gpu_debug';
import { logShaderCompilationInfo } from '../core/wgsl';
import { TRANSFORM_WGSL } from '../core/transform';
import { getColormapLutTexture, type ColormapName } from './colormap';
import { normalizeCommonPlotOpts } from './common_opts';

const IMAGE_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    opacity: f32,
    gamma: f32,
    contrast: f32,
    useColormap: f32,
    useMask: f32,
    _pad0: f32,
    _pad1: f32,
    _pad2: f32,
}
@group(1) @binding(0) var<uniform> u_style : Style;
@group(1) @binding(1) var u_sampler : sampler;
@group(1) @binding(2) var u_tex : texture_2d<f32>;
@group(1) @binding(3) var u_lut : texture_2d<f32>;
@group(1) @binding(4) var u_mask : texture_2d<f32>;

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
    let c = textureSample(u_tex, u_sampler, input.uv);
    var rgb = c.rgb;
    var alpha = c.a;

    if (u_style.useColormap > 0.5) {
        let luma = dot(rgb, vec3<f32>(0.299, 0.587, 0.114));
        let g = max(1e-4, u_style.gamma);
        var t = pow(clamp(luma, 0.0, 1.0), g);
        t = clamp((t - 0.5) * u_style.contrast + 0.5, 0.0, 1.0);
        let mapped = textureSample(u_lut, u_sampler, vec2<f32>(t, 0.5));
        rgb = mapped.rgb;
        alpha *= mapped.a;
    } else {
        let g = max(1e-4, u_style.gamma);
        rgb = pow(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(g));
        rgb = clamp((rgb - vec3<f32>(0.5)) * u_style.contrast + vec3<f32>(0.5), vec3<f32>(0.0), vec3<f32>(1.0));
    }

    if (u_style.useMask > 0.5) {
        let m = textureSample(u_mask, u_sampler, input.uv).r;
        alpha *= m;
    }

    let outAlpha = alpha * u_style.opacity;
    return vec4<f32>(rgb * outAlpha, outAlpha);
}
`;

export interface ImageOpts {
    name?: string;
    label?: string;
    width: number;
    height: number;
    extent?: { xmin: number; xmax: number; ymin: number; ymax: number };
    origin?: 'lower' | 'upper';
    alpha?: number;
    opacity?: number;
    filter?: 'nearest' | 'linear';
    interpolation?: 'nearest' | 'linear';
    gamma?: number;
    contrast?: number;
    colormap?: ColormapName;
    alphaMask?: ImageSource;
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeImageOpts(opts: ImageOpts): ImageOpts {
    const normalized: ImageOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.filter !== undefined && opts.interpolation === undefined) normalized.interpolation = opts.filter;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    return normalized;
}

type ImageSource = Uint8Array | Uint8ClampedArray | ImageData;

export class ImagePlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Image';

    axis: Axis;
    values: IObservable<Uint8Array>;
    opts: ImageOpts;

    private pipeline: GPURenderPipeline | null = null;
    private styleBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private vertexBuffer: GPUBuffer | null = null;
    private texture: GPUTexture | null = null;
    private textureView: GPUTextureView | null = null;
    private maskTexture: GPUTexture | null = null;
    private maskView: GPUTextureView | null = null;
    private sampler: GPUSampler | null = null;
    private textureSize: { width: number; height: number } | null = null;
    private maskSize: { width: number; height: number } | null = null;
    private lutTexture: GPUTexture | null = null;
    private lutView: GPUTextureView | null = null;
    private lastColormapKey = '';
    private lastInterp: 'nearest' | 'linear' | null = null;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;

    constructor(axis: Axis, values: ImageSource | Observable<ImageSource>, opts: ImageOpts) {
        this.axis = axis;
        this.opts = normalizeImageOpts({ ...opts });
        this.name = this.opts.name ?? 'Image';

        let source = values;
        if (source instanceof ImageData) {
            if (!this.opts.width) this.opts.width = source.width;
            if (!this.opts.height) this.opts.height = source.height;
            source = source.data;
        }

        const normalized = this.normalizeSource(source as ImageSource);
        this.values = (isObservable(values) ? (values as Observable<ImageSource>).map(v => this.normalizeSource(v)) : new Observable(normalized)) as IObservable<Uint8Array>;

        this.subscriptions.push(
            this.values.subscribe(() => {
                this.dirty = true;
                this.axis.onRequestRender?.();
            })
        );

        this.axis.addPlot(this);
    }

    private normalizeSource(source: ImageSource): Uint8Array {
        if (source instanceof ImageData) {
            return new Uint8Array(source.data.buffer.slice(0));
        }
        if (source instanceof Uint8ClampedArray) {
            return new Uint8Array(source.buffer.slice(0));
        }
        return source as Uint8Array;
    }

    setOpts(opts: Partial<ImageOpts>) {
        this.opts = normalizeImageOpts({ ...this.opts, ...opts } as ImageOpts);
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
        this.maskTexture?.destroy();
        this.lutTexture?.destroy();
        this.vertexBuffer?.destroy();
        this.styleBuffer?.destroy();
        this.texture = null;
        this.maskTexture = null;
        this.lutTexture = null;
        this.vertexBuffer = null;
        this.styleBuffer = null;
        this.pipeline = null;
        this.sampler = null;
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
                label: 'Image.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
                    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
                    { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }
                ]
            }, 'Image.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: IMAGE_WGSL });
            logShaderCompilationInfo(module, 'Image');

            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Image',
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
            }, 'Image');
        }

        this.ensureVertexBuffer(device);
        this.ensureTexture(device);
        this.ensureLut(device);
        this.ensureMask(device);
        this.ensureSampler(device);

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(8), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Image.StyleBuffer');
        }

        const opacity = this.opts.opacity ?? 1.0;
        const gamma = this.opts.gamma ?? 1.0;
        const contrast = this.opts.contrast ?? 1.0;
        const useColormap = this.opts.colormap ? 1.0 : 0.0;
        const useMask = this.opts.alphaMask ? 1.0 : 0.0;
        device.queue.writeBuffer(this.styleBuffer, 0, new Float32Array([
            opacity,
            gamma,
            contrast,
            useColormap,
            useMask,
            0,
            0,
            0
        ]));

        if (this.pipeline && this.styleBuffer && this.textureView && this.sampler && this.lutView && this.maskView) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Image.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } },
                    { binding: 1, resource: this.sampler },
                    { binding: 2, resource: this.textureView },
                    { binding: 3, resource: this.lutView },
                    { binding: 4, resource: this.maskView }
                ]
            }, 'Image.StyleBindGroup');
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
                label: 'Image.VertexBuffer',
                size: verts.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
            }, 'Image.VertexBuffer');
        }

        device.queue.writeBuffer(this.vertexBuffer, 0, verts);
    }

    private ensureTexture(device: GPUDevice) {
        const width = Math.max(1, Math.floor(this.opts.width));
        const height = Math.max(1, Math.floor(this.opts.height));

        if (!this.texture || !this.textureSize || this.textureSize.width !== width || this.textureSize.height !== height) {
            this.texture?.destroy();
            this.texture = createDebugTexture(device, {
                label: 'Image.Texture',
                size: [width, height],
                format: 'rgba8unorm',
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
            }, 'Image.Texture');
            this.textureView = this.texture.createView();
            this.textureSize = { width, height };
            this.dirty = true;
        }

        if (!this.dirty || !this.texture) return;
        const values = this.values.get();
        const expected = width * height * 4;
        const data = values.length >= expected ? values.subarray(0, expected) : this.padImage(values, expected);
        writeTextureRGBA8(device, this.texture, data, width, height);
        this.dirty = false;
    }

    private ensureMask(device: GPUDevice) {
        if (!this.opts.alphaMask) {
            if (!this.maskTexture) {
                this.maskTexture = createDebugTexture(device, {
                    label: 'Image.MaskTexture',
                    size: [1, 1],
                    format: 'rgba8unorm',
                    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
                }, 'Image.MaskTexture');
                writeTextureRGBA8(device, this.maskTexture, new Uint8Array([255, 255, 255, 255]), 1, 1);
                this.maskView = this.maskTexture.createView();
                this.maskSize = { width: 1, height: 1 };
            }
            return;
        }

        const maskSource = this.normalizeSource(this.opts.alphaMask);
        const width = Math.max(1, Math.floor(this.opts.width));
        const height = Math.max(1, Math.floor(this.opts.height));
        if (!this.maskTexture || !this.maskSize || this.maskSize.width !== width || this.maskSize.height !== height) {
            this.maskTexture?.destroy();
            this.maskTexture = createDebugTexture(device, {
                label: 'Image.MaskTexture',
                size: [width, height],
                format: 'rgba8unorm',
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
            }, 'Image.MaskTexture');
            this.maskView = this.maskTexture.createView();
            this.maskSize = { width, height };
        }
        const expected = width * height * 4;
        const data = maskSource.length >= expected ? maskSource.subarray(0, expected) : this.padImage(maskSource, expected);
        writeTextureRGBA8(device, this.maskTexture, data, width, height);
    }

    private ensureLut(device: GPUDevice) {
        const colormap = this.opts.colormap ?? 'viridis';
        const key = this.opts.colormap ? colormap : 'identity';
        if (!this.lutTexture || this.lastColormapKey !== key) {
            this.lastColormapKey = key;
            this.lutTexture = getColormapLutTexture(device, colormap);
            this.lutView = this.lutTexture.createView();
        }
    }

    private padImage(values: Uint8Array, expected: number): Uint8Array {
        const padded = new Uint8Array(expected);
        padded.set(values.subarray(0, Math.min(values.length, expected)));
        return padded;
    }

    private ensureSampler(device: GPUDevice) {
        const interp = this.opts.interpolation ?? 'nearest';
        if (!this.sampler || this.lastInterp !== interp) {
            this.lastInterp = interp;
            this.sampler = createDebugSampler(device, {
                label: 'Image.Sampler',
                magFilter: interp === 'linear' ? 'linear' : 'nearest',
                minFilter: interp === 'linear' ? 'linear' : 'nearest'
            }, 'Image.Sampler');
        }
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
        if (!this.opts.colormap) return null;
        return { vmin: 0, vmax: 1, colormap: this.opts.colormap };
    }
}

export function image(axis: Axis, values: ImageSource | Observable<ImageSource>, opts: ImageOpts) {
    return new ImagePlot(axis, values, opts);
}
