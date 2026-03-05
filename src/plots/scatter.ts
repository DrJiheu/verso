import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import { createBuffer } from '../core/resources';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { validateArrayLength, validateFinite } from '../core/validation';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { downsampleStride, downsampleStrideVec4 } from '../core/lod';
import { getPerformanceConfig } from '../core/config';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugRenderPipeline, createDebugSampler } from '../core/gpu_debug';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { normalizeCommonPlotOpts } from './common_opts';
import { getColormapLutTexture, parseColorToRgba, type ColormapName } from './colormap';

import { TRANSFORM_WGSL } from '../core/transform';

const WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;


@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    color: vec4<f32>,
    size: f32,
    shape: f32,
    soft_aa: f32,
    depth: f32, // Z-depth offset
    opacity: f32,
    stroke_width: f32, // pixels
    colormap_enabled: f32,
    color_min: f32,
    color_max: f32,
    lowclip_enabled: f32,
    highclip_enabled: f32,
    nan_color: vec4<f32>,
    lowclip_color: vec4<f32>,
    highclip_color: vec4<f32>,
    stroke_color: vec4<f32>,
}
@group(1) @binding(0) var<uniform> u_style : Style;

struct Screen {
    width: f32,
    height: f32,
}
@group(1) @binding(1) var<uniform> u_screen : Screen;
@group(1) @binding(2) var u_lut_sampler : sampler;
@group(1) @binding(3) var u_lut_tex : texture_2d<f32>;


@vertex
fn vs_main(
    @builtin(vertex_index) v_index : u32,
    @location(0) instance_pos : vec2<f32>,
    @location(1) instance_size : f32,       // Per-point size
    @location(2) instance_color : vec4<f32>, // Per-point color
    @location(3) instance_scalar : f32
) -> VertexOutput {
    var output : VertexOutput;
    
    // Quad vertices (local -1..1)
    var quad = array<vec2<f32>, 6>(
        vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0,  1.0),
        vec2<f32>(-1.0,  1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0,  1.0)
    );
    let curr = quad[v_index];
    output.uv = curr;
    
    // Transform coordinates based on scale
    let tx = transform_x(instance_pos.x, u_scales);
    let ty = transform_y(instance_pos.y, u_scales);
    
    let center = u_transform.mvp * vec4<f32>(tx, ty, 0.0, 1.0);
    
    // Use instance_size instead of uniform size
    // If instance_size is 0 or less (not provided/default), maybe fallback? 
    // But we will ensure buffer is populated.
    // Multiply by u_style.size as a scalar factor? 
    // Let's decide: Attributes are absolute pixels? Or relative? 
    // User asked for "size for each individual point". Usually pixels.
    // Let's multiply: final_size = instance_size * u_style.size. 
    // If user sets global size to 1.0, instance_size is pixels.
    // If user sets global size to 10.0, instance_size is scale.
    // Default global size is 5.0. 
    // Let's assume instance_size REPLACEs global size if we use attributes.
    // But to support Mixed mode easily, let's say:
    // If we use buffering, we fill buffer with 1.0 if not provided?
    
    // We will populate buffer with opts.size if per-point is missing.
    // u_style.size is now a GLOBAL SCALAR (default 1.0 if using point sizes, or global size if using 1.0 in buffer)
    
    let offset_x = curr.x * instance_size * u_style.size * 2.0 / u_screen.width;
    let offset_y = curr.y * instance_size * u_style.size * 2.0 / u_screen.height;
    
    // Force Z to match u_style.depth exactly (NDC space)
    // We add offset_x/y to x/y, but we strictly set Z.
    var final_pos = center + vec4<f32>(offset_x, offset_y, 0.0, 0.0);
    final_pos.z = u_style.depth * final_pos.w;
    output.Position = final_pos;
    
    // Pass color and radius (px) to fragment
    output.v_color = instance_color; 
    output.v_radius = instance_size * u_style.size * 0.5; // Radius in pixels
    output.v_scalar = instance_scalar;
    
    return output;
}

struct VertexOutput {
    @builtin(position) Position : vec4<f32>,
    @location(0) uv : vec2<f32>,
    @location(1) v_color : vec4<f32>,
    @location(2) v_radius : f32,
    @location(3) v_scalar : f32,
}

fn is_invalid_scalar(v: f32) -> bool {
    return v != v || abs(v) > 1.0e30;
}

@fragment
fn fs_main(@location(0) uv : vec2<f32>, @location(1) v_color : vec4<f32>, @location(2) v_radius : f32, @location(3) v_scalar : f32) -> @location(0) vec4<f32> {
    _ = v_radius;
    var dist = 0.0;
    
    if (u_style.shape < 0.5) { 
        // 0: Circle
        dist = length(uv);
    } else if (u_style.shape < 1.5) {
        // 1: Square
        dist = max(abs(uv.x), abs(uv.y));
    } else {
        // 2: Triangle (approx)
        dist = max(-2.0 * uv.y, abs(uv.x) * 1.73205 + uv.y);
    }

    // Smooth AA using fwidth for all opacity values - consistent look
    let delta = fwidth(dist);
    let alpha_edge = 1.0 - smoothstep(1.0 - delta, 1.0 + delta, dist);
    if (alpha_edge <= 0.0) { discard; }
    
    var final_color = v_color;
    if (u_style.colormap_enabled > 0.5) {
        if (is_invalid_scalar(v_scalar)) {
            final_color = u_style.nan_color;
        } else {
            let denom = max(1e-6, u_style.color_max - u_style.color_min);
            let raw = (v_scalar - u_style.color_min) / denom;
            if (raw < 0.0) {
                if (u_style.lowclip_enabled > 0.5) {
                    final_color = u_style.lowclip_color;
                } else {
                    final_color = textureSampleLevel(u_lut_tex, u_lut_sampler, vec2<f32>(0.0, 0.5), 0.0);
                }
            } else if (raw > 1.0) {
                if (u_style.highclip_enabled > 0.5) {
                    final_color = u_style.highclip_color;
                } else {
                    final_color = textureSampleLevel(u_lut_tex, u_lut_sampler, vec2<f32>(1.0, 0.5), 0.0);
                }
            } else {
                final_color = textureSampleLevel(u_lut_tex, u_lut_sampler, vec2<f32>(clamp(raw, 0.0, 1.0), 0.5), 0.0);
            }
        }
    }
    let outAlpha = final_color.a * alpha_edge * u_style.opacity;
    return vec4<f32>(final_color.rgb * outAlpha, outAlpha);
}
`;

export interface ScatterOpts {
    name?: string;
    label?: string;
    color?: number[] | string | Color | Float32Array | Observable<Float32Array>; // [r, g, b, a] global OR [r, g, b, a, r, g, b, a...] per point
    markersize?: number | Float32Array | Observable<Float32Array>;
    size?: number | Float32Array | Observable<Float32Array>; // pixel size global OR per point
    sizeScale?: number; // Global multiplier for size (default 1.0)
    marker?: 'circle' | 'square' | 'triangle' | 'o' | 's' | '^';
    shape?: 'circle' | 'square' | 'triangle';
    softAA?: boolean | 'analytic';
    visible?: boolean;
    zorder?: number;
    zOrder?: number; // Depth offset (0.0 to 1.0). Smaller is closer. Default 0.
    alpha?: number;
    opacity?: number; // Global opacity (0.0 to 1.0). Default 1.0.
    markerstrokecolor?: number[] | string | Color;
    strokeColor?: number[] | string | Color; // [r, g, b, a]
    markerstrokewidth?: number;
    strokeWidth?: number; // pixels
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    tooltipFormatter?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string);
    inspector_hover?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => void;
    inspector_clear?: () => void;
    pick_radius?: number;
    transparency?: boolean;
    overdraw?: boolean;
    fxaa?: boolean;
    // Axis binding for secondary axes
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
    // Performance
    maxPoints?: number; // 0 = disabled
    sampling?: 'stride';
}

function normalizeMarkerShape(marker: ScatterOpts['marker']): ScatterOpts['shape'] | undefined {
    if (marker === undefined) return undefined;
    if (marker === 'o') return 'circle';
    if (marker === 's') return 'square';
    if (marker === '^') return 'triangle';
    return marker;
}

export function normalizeScatterOpts(opts: ScatterOpts = {}): ScatterOpts {
    const normalized: ScatterOpts = normalizeCommonPlotOpts({ ...opts });

    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.markersize !== undefined) normalized.size = opts.markersize;
    if (opts.marker !== undefined) normalized.shape = normalizeMarkerShape(opts.marker);
    if (opts.markerstrokecolor !== undefined) normalized.strokeColor = opts.markerstrokecolor;
    if (opts.markerstrokewidth !== undefined) normalized.strokeWidth = opts.markerstrokewidth;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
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

type ScatterPerPointColorMode = 'none' | 'rgba' | 'scalar';

function isGlobalColorInput(c: ScatterOpts['color']): boolean {
    return (typeof c === 'string')
        || (c instanceof Color)
        || (Array.isArray(c) && c.length <= 4)
        || (c === undefined);
}

function parseColorLike(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

function toPerPointColorArray(
    value: ScatterOpts['color']
): Float32Array | null {
    if (!value || isGlobalColorInput(value)) return null;
    if (value instanceof Float32Array) return value;
    if (Array.isArray(value)) return new Float32Array(value);
    return null;
}

export class ScatterPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    public internal?: boolean;
    name: string = 'Scatter Plot';
    private currentSampleCount = 1;

    axis: Axis;
    x: Observable<Float32Array>;
    y: Observable<Float32Array>;
    // Optional per-point attributes
    sizes: Observable<Float32Array | null>;
    colors: Observable<Float32Array | null>;

    opts: ScatterOpts;

    private pipeline: GPURenderPipeline | null = null;
    private positionBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX);
    private styleBuffer: GPUBuffer | null = null;
    private screenBuffer: GPUBuffer | null = null;
    private lutTexture: GPUTexture | null = null;
    private lutView: GPUTextureView | null = null;
    private lutSampler: GPUSampler | null = null;
    private lastColormapKey = '';
    private styleBindGroup: GPUBindGroup | null = null;
    private dirty = true;
    private lastPerfKey = '';
    private colorMode: ScatterPerPointColorMode = 'none';
    private colorRange = { vmin: 0, vmax: 1 };

    private subscriptions: (() => void)[] = [];
    private disposed = false;
    private static readonly INSTANCE_FLOATS = 8;
    private static readonly INSTANCE_STRIDE_BYTES = ScatterPlot.INSTANCE_FLOATS * 4;

    constructor(axis: Axis, x: any, y: any, opts: ScatterOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        const resolvedOpts = normalizeScatterOpts(opts);

        // Handle Size
        const s = resolvedOpts.size;
        if (s && (isObservable(s) || s instanceof Float32Array)) {
            this.sizes = (isObservable(s) ? s : new Observable(s)) as Observable<Float32Array | null>;
        } else {
            this.sizes = new Observable<Float32Array | null>(null);
        }

        // Handle Color (Per-point)
        const c = resolvedOpts.color;
        if (c && !isGlobalColorInput(c)) {
            if (isObservable(c)) {
                this.colors = c as Observable<Float32Array | null>;
            } else {
                this.colors = new Observable<Float32Array | null>(toPerPointColorArray(c));
            }
        } else {
            this.colors = new Observable<Float32Array | null>(null);
        }

        this.opts = resolvedOpts;
        this.name = resolvedOpts.name ?? 'Scatter Plot';

        // Listen - Store subscriptions
        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.sizes.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.colors.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        // Register
        this.axis.addPlot(this);
    }

    public setOpts(opts: ScatterOpts) {
        this.opts = normalizeScatterOpts({ ...this.opts, ...opts });
        if (opts.color !== undefined && !isObservable(opts.color)) {
            this.colors.set(toPerPointColorArray(this.opts.color));
        }
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    private lastLayoutID = -1;


    public update(device: GPUDevice, width = 800, height = 600, sampleCount: number = 1) {
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null; // Force rebuild
        }
        // Update screen buffer
        if (this.screenBuffer) {
            device.queue.writeBuffer(this.screenBuffer, 0, new Float32Array([width, height, 0, 0]));
        }

        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);
            const module = device.createShaderModule({ code: WGSL });

            const styleLayout = createDebugBindGroupLayout(device, {
                label: 'Scatter.StyleLayout',
                entries: [
                    {
                        binding: 0,
                        visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX,
                        buffer: { type: 'uniform' }
                    },
                    {
                        binding: 1,
                        visibility: GPUShaderStage.VERTEX,
                        buffer: { type: 'uniform' }
                    },
                    {
                        binding: 2,
                        visibility: GPUShaderStage.FRAGMENT,
                        sampler: { type: 'filtering' }
                    },
                    {
                        binding: 3,
                        visibility: GPUShaderStage.FRAGMENT,
                        texture: { sampleType: 'float' }
                    }
                ]
            }, 'Scatter.StyleLayout');

            // Always enable blending - user requested blending even at opacity = 1
            const blendState: GPUBlendState = {
                color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
            };

            this.pipeline = createDebugRenderPipeline(device, {
                label: 'ScatterPlot',
                layout: device.createPipelineLayout({
                    bindGroupLayouts: [
                        this.axis.viewBindGroupLayout!,
                        styleLayout
                    ]
                }),
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [{
                        arrayStride: ScatterPlot.INSTANCE_STRIDE_BYTES,
                        stepMode: 'instance',
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: 'float32x2' },  // Pos
                            { shaderLocation: 1, offset: 8, format: 'float32' },    // Size
                            { shaderLocation: 2, offset: 12, format: 'float32x4' }, // Color
                            { shaderLocation: 3, offset: 28, format: 'float32' }    // Scalar for colormap
                        ]
                    }]
                },
                fragment: {
                    module,
                    entryPoint: 'fs_main',
                    targets: [{
                        format: navigator.gpu.getPreferredCanvasFormat(),
                        blend: blendState
                    }]
                },
                primitive: { topology: 'triangle-list' },
                depthStencil: {
                    // Consistent depth settings for all opacity values
                    // No depth write, compare 'always' - rely on draw order (Painter's Algorithm)
                    depthWriteEnabled: false,
                    depthCompare: 'always',
                    format: 'depth24plus',
                },
                multisample: { count: sampleCount }
            }, 'ScatterPlot');

            // Init Style Buffer with Data
            this.styleBuffer = createBuffer(device, new Float32Array(32), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Scatter.StyleBuffer');
            this.screenBuffer = createBuffer(device, new Float32Array([width, height, 0, 0]), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Scatter.ScreenBuffer');
        }

        const perfSnapshot = getPerformanceConfig();
        const perfMaxPoints = this.opts.maxPoints ?? perfSnapshot.scatterMaxPoints;
        const perfSampling = this.opts.sampling ?? perfSnapshot.scatterSampling;
        const perfKey = `${perfMaxPoints}|${perfSampling}`;
        if (perfKey !== this.lastPerfKey) {
            this.lastPerfKey = perfKey;
            this.dirty = true;
        }

        if (this.dirty) {
            let xData = this.x.get();
            let yData = this.y.get();

            validateArrayLength(xData, yData, this.name);
            validateFinite(xData, this.name + ' X');
            validateFinite(yData, this.name + ' Y');

            let count = Math.min(xData.length, yData.length);

            // Fetch optional per-point data
            let sizeData = this.sizes.get();
            let colorData = this.colors.get();
            let colorMode: ScatterPerPointColorMode = this.resolvePerPointColorMode(colorData, count);

            const maxPoints = perfMaxPoints;
            const sampling = perfSampling;
            if (maxPoints > 0 && count > maxPoints) {
                const stride = Math.max(1, Math.ceil(count / maxPoints));
                if (sampling === 'stride') {
                    xData = downsampleStride(xData, stride);
                    yData = downsampleStride(yData, stride);
                    if (sizeData) sizeData = downsampleStride(sizeData, stride);
                    if (colorData) {
                        if (colorMode === 'rgba') {
                            colorData = downsampleStrideVec4(colorData, stride);
                        } else {
                            colorData = downsampleStride(colorData, stride);
                        }
                    }
                }
                count = Math.min(xData.length, yData.length);
                colorMode = this.resolvePerPointColorMode(colorData, count);
            }

            // Stride: 
            // Pos: 2 floats
            // Size: 1 float
            // Color: 4 floats
            // Scalar: 1 float
            // Total: 8 floats * 4 bytes = 32 bytes.

            // We need to construct the interleaved data.
            const interleaved = new Float32Array(count * ScatterPlot.INSTANCE_FLOATS);

            // Extract global defaults for fallback

            // Extract global defaults for fallback
            const colorRaw = this.opts.color;
            const isGlobal = isGlobalColorInput(colorRaw);
            const globalColor = isGlobal
                ? Color.parse((colorRaw as any) || [0, 0, 0, 1] as any).toArray()
                : [0, 0, 0, 1];

            this.colorMode = colorMode;
            if (colorMode === 'scalar' && colorData) {
                this.colorRange = this.resolveScalarColorRange(colorData, count);
            } else {
                this.colorRange = { vmin: 0, vmax: 1 };
            }

            for (let i = 0; i < count; i++) {
                const off = i * ScatterPlot.INSTANCE_FLOATS;
                // Pos
                interleaved[off + 0] = xData[i];
                interleaved[off + 1] = yData[i];

                // Size
                if (sizeData && sizeData.length > i) {
                    interleaved[off + 2] = sizeData[i];
                } else {
                    // Fallback to 1.0, so the uniform SCALAR controls the actual size
                    interleaved[off + 2] = 1.0;
                }

                // Color
                if (colorMode === 'rgba' && colorData && colorData.length > i * 4 + 3) {
                    interleaved[off + 3] = colorData[i * 4 + 0];
                    interleaved[off + 4] = colorData[i * 4 + 1];
                    interleaved[off + 5] = colorData[i * 4 + 2];
                    interleaved[off + 6] = colorData[i * 4 + 3];
                } else {
                    interleaved[off + 3] = globalColor[0];
                    interleaved[off + 4] = globalColor[1];
                    interleaved[off + 5] = globalColor[2];
                    interleaved[off + 6] = globalColor[3];
                }

                if (colorMode === 'scalar' && colorData && colorData.length > i) {
                    interleaved[off + 7] = colorData[i];
                } else {
                    interleaved[off + 7] = NaN;
                }
            }

            this.positionBuffer.write(device, interleaved);
            this.dirty = false;
        }

        this.ensureLut(device);

        if (this.pipeline && this.styleBuffer && this.screenBuffer && this.lutSampler && this.lutView) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Scatter.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } },
                    { binding: 1, resource: { buffer: this.screenBuffer } },
                    { binding: 2, resource: this.lutSampler },
                    { binding: 3, resource: this.lutView }
                ]
            }, 'Scatter.StyleBindGroup');
        }

        this.writeStyleBuffer(device);
    }

    private resolvePerPointColorMode(colorData: Float32Array | null, count: number): ScatterPerPointColorMode {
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
            vmin = 0;
            vmax = 1;
        }
        if (vmin === vmax) {
            vmax = vmin + 1;
        }
        if (vmax < vmin) {
            const t = vmin;
            vmin = vmax;
            vmax = t;
        }
        return { vmin, vmax };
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
                label: 'Scatter.LutSampler',
                magFilter: 'linear',
                minFilter: 'linear'
            }, 'Scatter.LutSampler');
        }
    }

    private writeStyleBuffer(device: GPUDevice) {
        if (!this.styleBuffer) return;

        const colorRaw = this.opts.color;
        const sizeRaw = this.opts.size;
        const isGlobal = isGlobalColorInput(colorRaw);
        const globalColor = isGlobal ? Color.parse((colorRaw as any) || [0, 0, 0, 1] as any).toArray() : [0, 0, 0, 1];

        const sizeScale = this.opts.sizeScale ?? 1.0;
        const size = (typeof sizeRaw === 'number') ? sizeRaw : sizeScale;

        const shapeEnum = this.opts.shape || 'circle';
        const softAA = (this.opts.softAA ?? true) ? 1.0 : 0.0;
        let shapeVal = 0.0;
        if (shapeEnum === 'square') shapeVal = 1.0;
        else if (shapeEnum === 'triangle') shapeVal = 2.0;

        const colormapEnabled = this.colorMode === 'scalar' ? 1.0 : 0.0;
        const lowclipEnabled = this.opts.lowclip !== undefined ? 1.0 : 0.0;
        const highclipEnabled = this.opts.highclip !== undefined ? 1.0 : 0.0;
        const nanColor = parseColorLike(this.opts.nan_color, [0, 0, 0, 0]);
        const lowclipColor = parseColorLike(this.opts.lowclip, [0, 0, 0, 1]);
        const highclipColor = parseColorLike(this.opts.highclip, [1, 1, 1, 1]);

        const styleData = new Float32Array(32);
        styleData.set(globalColor, 0);
        styleData[4] = size;
        styleData[5] = shapeVal;
        styleData[6] = softAA;
        styleData[7] = this.opts.zOrder || 0.0;
        styleData[8] = this.opts.opacity ?? 1.0;
        styleData[9] = this.opts.strokeWidth || 0.0;
        styleData[10] = colormapEnabled;
        styleData[11] = 0.0;
        styleData[12] = this.colorRange.vmin;
        styleData[13] = this.colorRange.vmax;
        styleData[14] = lowclipEnabled;
        styleData[15] = highclipEnabled;
        styleData.set(nanColor, 16);
        styleData.set(lowclipColor, 20);
        styleData.set(highclipColor, 24);
        styleData.set(parseColorLike(this.opts.strokeColor, [0, 0, 0, 0]), 28);

        device.queue.writeBuffer(this.styleBuffer, 0, styleData);
    }
    public compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];

        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);

        const buffer = this.positionBuffer.getBuffer();
        if (!this.pipeline || !buffer || !this.styleBindGroup || !this.screenBuffer) return [];

        // Set bind group 0 based on axis binding (primary or secondary)
        const xAxis = this.opts.xAxis ?? 'primary';
        const yAxis = this.opts.yAxis ?? 'primary';
        const viewBindGroup = this.axis.getViewBindGroupFor(xAxis, yAxis);
        if (!viewBindGroup) return [];

        const lm = this.axis.annotations?.layerManager;
        const sortKey = lm ? lm.getSortKey(this.id) : 100000;

        const packet: DrawPacket = {
            pass: 'main',
            sortKey: sortKey,
            pipeline: this.pipeline,
            bindGroups: [viewBindGroup, this.styleBindGroup],
            vertexBuffers: [{ slot: 0, buffer }],
            vertexCount: 6,
            instanceCount: Math.floor(this.positionBuffer.getSize() / ScatterPlot.INSTANCE_STRIDE_BYTES)
        };

        return [packet];
    }

    public render(pass: GPURenderPassEncoder, canvasWidth: number, canvasHeight: number) {
        const packets = this.compile({
            device: (pass as any).device, // Hack for legacy, but Renderer handles it better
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

    public getBounds() {
        if (this.opts.visible === false) return null;
        const x = this.x.get();
        const y = this.y.get();
        if (x.length === 0 || y.length === 0) return null;

        let xmin = Infinity, xmax = -Infinity;
        let ymin = Infinity, ymax = -Infinity;

        for (let i = 0; i < x.length; i++) {
            if (x[i] < xmin) xmin = x[i];
            if (x[i] > xmax) xmax = x[i];
        }
        for (let i = 0; i < y.length; i++) {
            if (y[i] < ymin) ymin = y[i];
            if (y[i] > ymax) ymax = y[i];
        }

        if (xmin === Infinity) return null;
        return { xmin, xmax, ymin, ymax };
    }

    public resetPipeline() {
        this.pipeline = null;
    }

    public getColorRange() {
        if (this.colorMode !== 'scalar') return null;
        return {
            vmin: this.colorRange.vmin,
            vmax: this.colorRange.vmax,
            colormap: this.opts.colormap ?? 'viridis'
        };
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        this.subscriptions.forEach(unsub => unsub());
        this.subscriptions = [];

        this.positionBuffer.destroy();
        this.styleBuffer?.destroy();
        this.screenBuffer?.destroy();
        this.lutTexture?.destroy();

        // this.positionBuffer is managed by GrowableBuffer class logic, but we can't set it to null if it's typed as GrowableBuffer.
        // But we can leave the empty GrowableBuffer instance or recreate it if needed.
        // Actually, destroy() on GrowableBuffer clears the GPU resource.

        this.styleBuffer = null;
        this.screenBuffer = null;
        this.lutTexture = null;
        this.lutView = null;
        this.lutSampler = null;
        this.styleBindGroup = null;
        this.pipeline = null;
    }

    isDisposed(): boolean {
        return this.disposed;
    }
}

export function scatter(axis: Axis, x: any, y: any, opts?: ScatterOpts) {
    return new ScatterPlot(axis, x, y, opts);
}
