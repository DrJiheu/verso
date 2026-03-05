import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import { createBuffer } from '../core/resources';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { validateArrayLength, validateFinite } from '../core/validation';
import { GrowableBuffer } from '../core/buffer_pool';
import { MinMaxLOD, StrideLOD } from '../core/lod';
import { getPerformanceConfig } from '../core/config';
import { Color } from '../core/color';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugRenderPipeline } from '../core/gpu_debug';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { normalizeCommonPlotOpts } from './common_opts';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';

import { TRANSFORM_WGSL } from '../core/transform';

const WGSL_THICK = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform>u_transform : Transform;
@group(0) @binding(1) var<uniform>u_scales : Scale;

struct Style {
    width: f32,
    soft_aa: f32,
    depth: f32,
    linestyle: f32,
    linecap: f32,
    miter_limit: f32,
    opacity: f32,
    _pad: f32,
}
@group(1) @binding(0) var<uniform>u_style : Style;

struct Screen {
    width: f32,
        height: f32,
}
@group(1) @binding(1) var<uniform>u_screen : Screen;

// Storage Buffers for Vertex Pulling
@group(1) @binding(2) var<storage, read > x_data : array<f32>;
@group(1) @binding(3) var<storage, read > y_data : array<f32>;
@group(1) @binding(4) var<storage, read > c_data : array<vec4<f32>>;

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) perpDist: f32, // Perpendicular distance from center in pixels
    @location(1) segPosPx: f32, // Position along segment in pixels
    @location(2) segLenPx: f32, // Segment length in pixels
    @location(3) color: vec4<f32>,
}

@vertex
fn vs_main(
    @builtin(vertex_index) v_idx : u32
) -> VertexOutput {
    var out: VertexOutput;

    // Calculate segment index and quad vertex index
    // Each segment uses 6 vertices
    let segment_idx = v_idx / 6u;
    let quad_idx = v_idx % 6u;

    // Load points P0 and P1
    let x0 = x_data[segment_idx];
    let y0 = y_data[segment_idx];
    let x1 = x_data[segment_idx + 1u];
    let y1 = y_data[segment_idx + 1u];

    let start = vec2<f32>(x0, y0);
    let end = vec2<f32>(x1, y1);

    // Expand quad for AA feathering — 1px is sufficient since fwidth handles DPI in fragment shader
    let feather = select(0.0, 1.0, u_style.soft_aa > 0.5);
    let halfWidth = u_style.width * 0.5 + feather;

    // Quad vertices: 2 triangles forming a rectangle
    // off.x: 0=start, 1=end
    // off.y: -1=left edge, +1=right edge (in half-width units)
    var offsets = array<vec2<f32>, 6>(
        vec2<f32>(0.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(0.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
    );
    let off = offsets[quad_idx];

    // Transform coordinates based on scale
    let tx0 = transform_x(start.x, u_scales);
    let ty0 = transform_y(start.y, u_scales);
    let tx1 = transform_x(end.x, u_scales);
    let ty1 = transform_y(end.y, u_scales);

    let p0 = u_transform.mvp * vec4<f32>(tx0, ty0, 0.0, 1.0);
    let p1 = u_transform.mvp * vec4<f32>(tx1, ty1, 0.0, 1.0);

    let s0 = vec2<f32>(p0.x / p0.w, p0.y / p0.w) * vec2<f32>(u_screen.width, u_screen.height) * 0.5;
    let s1 = vec2<f32>(p1.x / p1.w, p1.y / p1.w) * vec2<f32>(u_screen.width, u_screen.height) * 0.5;

    let dir = normalize(s1 - s0);
    let normal = vec2<f32>(-dir.y, dir.x);

    // linecap: 0=butt, 1=round, 2=square
    var extend = 0.0;
    if (u_style.linecap > 0.5) {
        extend = halfWidth;
    }
    let s0_ext = s0 - dir * extend;
    let s1_ext = s1 + dir * extend;
    let segLen = length(s1_ext - s0_ext);

    // Position along extended line + perpendicular offset
    let p_screen = mix(s0_ext, s1_ext, off.x) + normal * off.y * halfWidth;
    let p_clip_xy = p_screen / (vec2<f32>(u_screen.width, u_screen.height) * 0.5);
    let w = mix(p0.w, p1.w, off.x);

    // Z = u_style.depth
    out.position = vec4<f32>(p_clip_xy * w, u_style.depth * w, w);
    // Pass the actual perpendicular distance in pixels
    out.perpDist = off.y * halfWidth;
    out.segPosPx = off.x * segLen;
    out.segLenPx = segLen;
    let c0 = c_data[segment_idx];
    let c1 = c_data[segment_idx + 1u];
    out.color = mix(c0, c1, off.x);
    return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4 < f32 > {
    let halfLineWidth = u_style.width * 0.5;
    let dist = abs(in.perpDist);

    // linestyle: 0=solid, 1=dash, 2=dot, 3=dashdot
    if (u_style.linestyle > 0.5) {
        let p = in.segPosPx;
        var on = true;
        if (u_style.linestyle < 1.5) {
            let period = 12.0;
            let t = p - floor(p / period) * period;
            on = t < 8.0;
        } else if (u_style.linestyle < 2.5) {
            let period = 6.0;
            let t = p - floor(p / period) * period;
            on = t < 1.6;
        } else {
            let period = 18.0;
            let t = p - floor(p / period) * period;
            on = (t < 8.0) || (t > 11.0 && t < 12.8);
        }
        if (!on) { discard; }
    }

    // Compute all fwidth-dependent values unconditionally (WGSL requires uniform control flow for fwidth)
    let edgeAA = max(fwidth(dist), 0.5);
    let capStartDx = in.segPosPx - halfLineWidth;
    let capStartR = length(vec2<f32>(capStartDx, in.perpDist));
    let capStartAA = fwidth(capStartR);
    let capEndDx = in.segPosPx - (in.segLenPx - halfLineWidth);
    let capEndR = length(vec2<f32>(capEndDx, in.perpDist));
    let capEndAA = fwidth(capEndR);

    var alpha = 1.0;

    // Smooth edge: fully opaque inside, fade out at edge
    if (u_style.soft_aa > 0.5) {
        alpha = min(alpha, 1.0 - smoothstep(halfLineWidth - edgeAA, halfLineWidth + edgeAA, dist));
    }

    // linecap: 0=butt, 1=round, 2=square
    // For round caps, use SDF-based smoothstep instead of hard discard
    if (u_style.linecap > 0.5 && u_style.linecap < 1.5) {
        if (in.segPosPx < halfLineWidth) {
            let capAlpha = 1.0 - smoothstep(halfLineWidth - capStartAA, halfLineWidth + capStartAA, capStartR);
            if (capAlpha <= 0.0) { discard; }
            alpha = min(alpha, capAlpha);
        }
        if (in.segPosPx > in.segLenPx - halfLineWidth) {
            let capAlpha = 1.0 - smoothstep(halfLineWidth - capEndAA, halfLineWidth + capEndAA, capEndR);
            if (capAlpha <= 0.0) { discard; }
            alpha = min(alpha, capAlpha);
        }
    }

if (alpha <= 0.0) { discard; }

let outAlpha = in.color.a * alpha * u_style.opacity;
return vec4<f32>(in.color.rgb * outAlpha, outAlpha);
}
`;

export interface LineOpts {
    name?: string;
    label?: string;
    color?: number[] | string | Color | Float32Array | Observable<Float32Array>;
    linewidth?: number;
    width?: number; // default 1.0
    linestyle?: 'solid' | 'dash' | 'dot' | 'dashdot';
    linecap?: 'butt' | 'round' | 'square';
    joinstyle?: 'miter' | 'bevel' | 'round';
    miter_limit?: number;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string | Color;
    highclip?: number[] | string | Color;
    nan_color?: number[] | string | Color;
    nanColor?: number[] | string | Color;
    softAA?: boolean | 'analytic'; // default true/soft
    alpha?: number;
    opacity?: number;
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    tooltipFormatter?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string;
    visible?: boolean;
    zorder?: number;
    zOrder?: number; // 0.0 to 1.0. Default 0.001.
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
    // LOD Options
    lod?: boolean; // Override global mode
    lodMode?: 'off' | 'auto' | 'force';
    lodResolution?: number; // Pixels per bucket, default 2.0
    lodStrategy?: 'minmax' | 'stride';
    lodMinPoints?: number;
}

export function normalizeLineOpts(opts: LineOpts = {}): LineOpts {
    const normalized: LineOpts = normalizeCommonPlotOpts({ ...opts });

    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.linewidth !== undefined) normalized.width = opts.linewidth;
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

type LinePerPointColorMode = 'none' | 'rgba' | 'scalar';

function isGlobalLineColorInput(c: LineOpts['color']): boolean {
    return (typeof c === 'string')
        || (c instanceof Color)
        || (Array.isArray(c) && c.length <= 4)
        || (c === undefined);
}

function parseLineColorLike(
    color: number[] | string | Color | undefined,
    fallback: [number, number, number, number]
): [number, number, number, number] {
    if (color === undefined) return fallback;
    if (color instanceof Color) return color.toArray() as [number, number, number, number];
    return parseColorToRgba(color as number[] | string);
}

function toLinePerPointColorArray(value: LineOpts['color']): Float32Array | null {
    if (!value || isGlobalLineColorInput(value)) return null;
    if (value instanceof Float32Array) return value;
    if (Array.isArray(value)) return new Float32Array(value);
    return null;
}



export class LinePlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Line Plot';
    axis: Axis;
    x: Observable<Float32Array>;
    y: Observable<Float32Array>;
    opts: LineOpts;

    private pipeline: GPURenderPipeline | null = null;

    // Vertex Pulling uses storage buffers for x/y data directly
    private xBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'LineX');
    private yBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'LineY');
    private colorBuffer: GrowableBuffer = new GrowableBuffer(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'LineColor');

    private styleBuffer: GPUBuffer | null = null;
    private screenBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;

    // To handle view bind group updates correctly, we need a separate bind group layout for accessing X/Y from the plot!
    // But axis.viewBindGroupLayout is for UBOs (transform, scales).
    // The LinePlot WGSL uses @group(0) @binding(2) and (3) for storage.
    // Axis's layout only has 0 and 1.
    // So we CANNOT use Axis.viewBindGroupLayout directly if we want to add bindings to Group 0.
    // BUT we can extend it or use Group 1 for storage?
    // WGSL says X/Y are in Group 0. This conflicts with Axis layout which is shared.
    // Strategy: Move X/Y storage to Group 1 (Style/Data group).

    private dirty = true;

    private segmentCount = 0;

    private lodMinMax: MinMaxLOD = new MinMaxLOD();
    private lodStride: StrideLOD = new StrideLOD();

    private subscriptions: (() => void)[] = [];
    private disposed = false;

    private colors: Observable<Float32Array | null>;

    private isThick = false;
    private currentSampleCount = 1;
    private lastLodKey = '';
    private colorMode: LinePerPointColorMode = 'none';
    private colorRange = { vmin: 0, vmax: 1 };



    constructor(axis: Axis, x: any, y: any, opts: LineOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y = (isObservable(y) ? y : new Observable(y)) as Observable<Float32Array>;
        const resolvedOpts = normalizeLineOpts(opts);

        const c = resolvedOpts.color;
        if (c && !isGlobalLineColorInput(c)) {
            if (isObservable(c)) {
                this.colors = c as Observable<Float32Array | null>;
            } else {
                this.colors = new Observable<Float32Array | null>(toLinePerPointColorArray(c));
            }
        } else {
            this.colors = new Observable<Float32Array | null>(null);
        }

        this.opts = resolvedOpts;
        this.name = resolvedOpts.name ?? 'Line Plot';
        // Force "Thick" (Quad-based) rendering for consistent AA, even for thin lines.
        // Hardware 'line-list' often lacks AA support.
        this.isThick = true;

        // Listen
        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.colors.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        // Register
        this.axis.addPlot(this);
    }

    setOpts(opts: LineOpts) {
        const oldThick = this.isThick;
        this.opts = normalizeLineOpts({ ...this.opts, ...opts });
        if (opts.color !== undefined && !isObservable(opts.color)) {
            this.colors.set(toLinePerPointColorArray(this.opts.color));
        }
        this.isThick = true; // Always use high-quality quad path

        if (oldThick !== this.isThick) {
            this.pipeline = null;
            // Note: We should probably destroy old resources (styleBuffer) to avoid leaks if this happens often, 
            // but for demo it's fine.
            this.styleBuffer = null; // Force recreate buffer with correct size? 
            // Actually I allocated 64 bytes always now, so size is fine. 
            // But binding layout (thin vs thick) changes, so BindGroup invalid.
            // resetting pipeline=null triggers recreation of everything including BindGroup.
        }
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    resetPipeline() {
        this.pipeline = null;
        // styleBuffer depends on pipeline layout? No, but bindGroup does.
        // pipeline=null suffices to recreate everything
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        this.subscriptions.forEach(unsub => unsub());
        this.subscriptions = [];

        this.xBuffer.destroy();
        this.yBuffer.destroy();
        this.colorBuffer.destroy();
        this.styleBuffer?.destroy();
        this.screenBuffer?.destroy();

        this.styleBuffer = null;
        this.screenBuffer = null;
        this.styleBindGroup = null;
        this.pipeline = null;
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    private lastLayoutID = -1;

    public update(device: GPUDevice, width = 800, height = 600, sampleCount: number = 1) {
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null; // Force rebuild
        }
        this.updateResources(device, width, height);
    }

    private updateResources(device: GPUDevice, width: number, height: number) {
        if (!this.pipeline) {
            const axisEntry = this.axis.viewBindGroupLayout;
            if (!axisEntry) {
                this.axis.getOrCreateResources(device);
            }
            // re-check
            if (!this.axis.viewBindGroupLayout) return; // Should not happen

            const styleBindGroupLayout = createDebugBindGroupLayout(device, {
                label: 'Line.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }, // Style
                    { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }, // Screen
                    { binding: 2, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }, // X Data - visibility modified to allow robust access? No, VERTEX is enough for pulling.
                    { binding: 3, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }, // Y Data
                    { binding: 4, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } }, // Color Data
                ]
            }, 'Line.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleBindGroupLayout]
            });

            const module = device.createShaderModule({
                code: WGSL_THICK
            });

            this.pipeline = createDebugRenderPipeline(device, {
                label: 'LinePlot.Thick',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [] // Vertex Pulling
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
                primitive: {
                    topology: 'triangle-list',
                },
                depthStencil: {
                    depthWriteEnabled: false,
                    depthCompare: 'always',
                    format: 'depth24plus',
                },
                multisample: { count: this.currentSampleCount }
            }, 'LinePlot.Thick');
        }

        const perf = getPerformanceConfig();
        const lodMode = this.opts.lod !== undefined
            ? (this.opts.lod ? 'force' : 'off')
            : (this.opts.lodMode ?? perf.lodMode);
        const lodMinPoints = this.opts.lodMinPoints ?? perf.lodMinPoints;
        const lodResolution = this.opts.lodResolution ?? perf.lodResolution;
        const lodStrategy = this.opts.lodStrategy ?? perf.lodStrategy;
        const lodKey = `${lodMode}|${lodMinPoints}|${lodResolution}|${lodStrategy}|${Math.round(width)}`;

        if (lodKey !== this.lastLodKey) {
            this.lastLodKey = lodKey;
            this.dirty = true;
        }

        if (this.dirty) {
            let x = this.x.get();
            let y = this.y.get();
            let perPointColor = this.colors.get();

            validateArrayLength(x, y, this.name);
            validateFinite(x, this.name + ' X');
            validateFinite(y, this.name + ' Y');

            const lodEnabledBase = lodMode === 'force' || (lodMode === 'auto' && x.length > lodMinPoints);
            const lodEnabled = lodEnabledBase && !perPointColor;

            if (lodEnabled && width > 0) {
                const lodImpl = lodStrategy === 'stride' ? this.lodStride : this.lodMinMax;
                const reduced = lodImpl.process(x, y, width, lodResolution);
                x = reduced.x;
                y = reduced.y;
            }

            const len = Math.min(x.length, y.length);
            this.segmentCount = Math.max(0, len - 1);

            if (len > 0) {
                this.xBuffer.write(device, x);
                this.yBuffer.write(device, y);
                const lineColors = this.resolveLineColors(len, perPointColor);
                this.colorBuffer.write(device, lineColors);
            }
            this.dirty = false;
        }

        // Ensure Uniform Buffers exist
        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(8), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Line.StyleBuffer');
        }
        if (!this.screenBuffer) {
            this.screenBuffer = createBuffer(device, new Float32Array(2), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Line.ScreenBuffer');
        }

        // Update Uniforms
        const opacity = this.opts.opacity ?? 1.0;
        const softAAOpt = this.opts.softAA ?? true;
        const softAAMode = softAAOpt === false ? 0.0 : 1.0; // 0=off, 1=analytic (always use analytic when enabled)
        const lineStyle = this.opts.linestyle ?? 'solid';
        const lineStyleMode = lineStyle === 'dash' ? 1.0 : (lineStyle === 'dot' ? 2.0 : (lineStyle === 'dashdot' ? 3.0 : 0.0));
        const lineCap = this.opts.linecap ?? 'butt';
        const lineCapMode = lineCap === 'round' ? 1.0 : (lineCap === 'square' ? 2.0 : 0.0);
        const styleData = new Float32Array([
            this.opts.width ?? 2,
            softAAMode,
            0.0, // Depth
            lineStyleMode,
            lineCapMode,
            this.opts.miter_limit ?? 4.0,
            opacity,
            0.0 // Pad
        ]);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);

        const screenData = new Float32Array([width, height]);
        device.queue.writeBuffer(this.screenBuffer, 0, screenData);

        // Recreate BindGroup if needed (buffer swapping in GrowableBuffer)
        const xb = this.xBuffer.getBuffer();
        const yb = this.yBuffer.getBuffer();
        const cb = this.colorBuffer.getBuffer();

        if (xb && yb && cb && this.styleBuffer && this.screenBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Line.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } },
                    { binding: 1, resource: { buffer: this.screenBuffer } },
                    { binding: 2, resource: { buffer: xb } },
                    { binding: 3, resource: { buffer: yb } },
                    { binding: 4, resource: { buffer: cb } },
                ]
            }, 'Line.StyleBindGroup');
        }
    }

    private resolvePerPointColorMode(colorData: Float32Array | null, count: number): LinePerPointColorMode {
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
        if (vmax < vmin) {
            const t = vmin;
            vmin = vmax;
            vmax = t;
        }
        if (vmin === vmax) {
            vmax = vmin + 1;
        }

        return { vmin, vmax };
    }

    private mapScalarColor(value: number, range: { vmin: number; vmax: number }, lut: Uint8Array): [number, number, number, number] {
        const nanColor = parseLineColorLike(this.opts.nan_color, [0, 0, 0, 0]);
        if (!Number.isFinite(value)) return nanColor;

        const denom = Math.max(1e-6, range.vmax - range.vmin);
        const raw = (value - range.vmin) / denom;

        if (raw < 0) {
            if (this.opts.lowclip !== undefined) {
                return parseLineColorLike(this.opts.lowclip, [0, 0, 0, 1]);
            }
            const idx = 0;
            return [lut[idx] / 255, lut[idx + 1] / 255, lut[idx + 2] / 255, lut[idx + 3] / 255];
        }
        if (raw > 1) {
            if (this.opts.highclip !== undefined) {
                return parseLineColorLike(this.opts.highclip, [1, 1, 1, 1]);
            }
            const idx = (255 * 4);
            return [lut[idx] / 255, lut[idx + 1] / 255, lut[idx + 2] / 255, lut[idx + 3] / 255];
        }

        const t = Math.max(0, Math.min(1, raw));
        const i = Math.max(0, Math.min(255, Math.round(t * 255))) * 4;
        return [lut[i] / 255, lut[i + 1] / 255, lut[i + 2] / 255, lut[i + 3] / 255];
    }

    private resolveLineColors(count: number, perPointColor: Float32Array | null): Float32Array {
        const global = parseLineColorLike(
            isGlobalLineColorInput(this.opts.color) ? (this.opts.color as number[] | string | Color | undefined) : undefined,
            [0, 0, 0, 1]
        );
        const out = new Float32Array(count * 4);
        this.colorMode = this.resolvePerPointColorMode(perPointColor, count);
        this.colorRange = { vmin: 0, vmax: 1 };

        if (this.colorMode === 'rgba' && perPointColor) {
            for (let i = 0; i < count; i++) {
                out[i * 4 + 0] = perPointColor[i * 4 + 0];
                out[i * 4 + 1] = perPointColor[i * 4 + 1];
                out[i * 4 + 2] = perPointColor[i * 4 + 2];
                out[i * 4 + 3] = perPointColor[i * 4 + 3];
            }
            return out;
        }

        if (this.colorMode === 'scalar' && perPointColor) {
            const range = this.resolveScalarColorRange(perPointColor, count);
            this.colorRange = range;
            const lut = buildColormapLut(this.opts.colormap ?? 'viridis', 256);
            for (let i = 0; i < count; i++) {
                const mapped = this.mapScalarColor(perPointColor[i], range, lut);
                out[i * 4 + 0] = mapped[0];
                out[i * 4 + 1] = mapped[1];
                out[i * 4 + 2] = mapped[2];
                out[i * 4 + 3] = mapped[3];
            }
            return out;
        }

        for (let i = 0; i < count; i++) {
            out[i * 4 + 0] = global[0];
            out[i * 4 + 1] = global[1];
            out[i * 4 + 2] = global[2];
            out[i * 4 + 3] = global[3];
        }
        return out;
    }

    public compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];

        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);

        if (!this.pipeline || !this.styleBindGroup || this.segmentCount === 0) return [];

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
            vertexBuffers: [], // LinePlot uses storage buffers in bind group 1
            vertexCount: this.segmentCount * 6,
            instanceCount: 1
        };

        return [packet];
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
            pass.draw(p.vertexCount!, p.instanceCount!, 0, 0);
        }
    }

    getColorRange() {
        if (this.colorMode !== 'scalar') return null;
        return {
            vmin: this.colorRange.vmin,
            vmax: this.colorRange.vmax,
            colormap: this.opts.colormap ?? 'viridis'
        };
    }

    getBounds() {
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

}

export function lines(axis: Axis, x: any, y: any, opts?: LineOpts) {
    return new LinePlot(axis, x, y, opts);
}
