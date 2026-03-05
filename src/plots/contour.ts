import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createBuffer } from '../core/resources';
import { resolveDevicePixelRatio } from '../core/config';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugRenderPipeline } from '../core/gpu_debug';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';
import { TRANSFORM_WGSL } from '../core/transform';
import { Color } from '../core/color';
import { GrowableBuffer } from '../core/buffer_pool';
import { AnnotationManager, type AxisAnnotations } from '../ui/annotations';
import { transformValue } from '../scene/axis_model';
import { normalizeCommonPlotOpts } from './common_opts';

const CONTOUR_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    width: f32,
    soft_aa: f32,
    opacity: f32,
    _pad0: f32,
}
@group(1) @binding(0) var<uniform> u_style : Style;

struct Screen {
    width: f32,
    height: f32,
}
@group(1) @binding(1) var<uniform> u_screen : Screen;

@group(1) @binding(2) var<storage, read> segments : array<vec4<f32>>;
@group(1) @binding(3) var<storage, read> colors : array<vec4<f32>>;
@group(1) @binding(4) var<storage, read> widths : array<f32>;

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) perpDist: f32,
    @location(1) color: vec4<f32>,
    @location(2) lineWidth: f32,
}

@vertex
fn vs_main(@builtin(vertex_index) v_idx : u32) -> VertexOutput {
    var out: VertexOutput;
    let segment_idx = v_idx / 6u;
    let quad_idx = v_idx % 6u;

    let seg = segments[segment_idx];
    let start = seg.xy;
    let end = seg.zw;

    let c = colors[segment_idx];
    out.color = c;

    var lineWidth = widths[segment_idx];
    if (lineWidth <= 0.0) {
        lineWidth = u_style.width;
    }
    let feather = select(0.0, 1.0, u_style.soft_aa > 0.5);
    let halfWidth = lineWidth * 0.5 + feather;

    var offsets = array<vec2<f32>, 6>(
        vec2<f32>(0.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(0.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
    );
    let off = offsets[quad_idx];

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

    let extend = halfWidth;
    let s0_ext = s0 - dir * extend;
    let s1_ext = s1 + dir * extend;

    let p_screen = mix(s0_ext, s1_ext, off.x) + normal * off.y * halfWidth;
    let p_clip_xy = p_screen / (vec2<f32>(u_screen.width, u_screen.height) * 0.5);
    let w = mix(p0.w, p1.w, off.x);

    out.position = vec4<f32>(p_clip_xy * w, 0.0, w);
    out.perpDist = off.y * halfWidth;
    out.lineWidth = lineWidth;
    return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let halfLineWidth = in.lineWidth * 0.5;
    let dist = abs(in.perpDist);
    var alpha = 1.0;
    if (u_style.soft_aa > 0.5) {
        // Analytic AA using fwidth for DPI-independent feathering
        let aa = max(fwidth(dist), 0.5);
        alpha = 1.0 - smoothstep(halfLineWidth - aa, halfLineWidth + aa, dist);
    }

    if (alpha <= 0.0) { discard; }
    let outAlpha = in.color.a * alpha * u_style.opacity;
    return vec4<f32>(in.color.rgb * outAlpha, outAlpha);
}
`;

export interface ContourOpts {
    name?: string;
    label?: string;
    width: number;
    height: number;
    extent?: { xmin: number; xmax: number; ymin: number; ymax: number };
    origin?: 'lower' | 'upper';
    levels?: number | number[];
    colormap?: ColormapName;
    colorrange?: [number, number];
    color?: number[] | string | Color;
    levelColors?: Array<number[] | string | Color>;
    levelOpacities?: number[];
    levelWidths?: number[];
    vmin?: number;
    vmax?: number;
    linewidth?: number;
    lineWidth?: number;
    alpha?: number;
    opacity?: number;
    linestyle?: 'solid' | 'dash' | 'dot' | 'dashdot';
    linecap?: 'butt' | 'round' | 'square';
    softAA?: boolean | 'analytic';
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
    labels?: boolean;
    labelRotation?: 'follow' | 'none' | number;
    labelLayer?: 'text' | 'annotations' | 'data' | 'background' | 'overlay';
    labelFormat?: (value: number) => string;
    labelFontSize?: number;
    labelColor?: number[] | string | Color;
    labelTextOpacity?: number;
    labelBoxColor?: number[] | string | Color;
    labelBoxOpacity?: number;
    labelBorderColor?: number[] | string | Color;
    labelBorderWidth?: number;
    labelCut?: boolean;
}

export function normalizeContourOpts(opts: ContourOpts): ContourOpts {
    const normalized: ContourOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.linewidth !== undefined && opts.lineWidth === undefined) normalized.lineWidth = opts.linewidth;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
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

function defaultLabelFormat(value: number): string {
    const abs = Math.abs(value);
    if (abs === 0) return '0';
    if (abs >= 10000 || abs < 0.001) return value.toExponential(2);
    if (abs >= 100) return value.toFixed(1);
    if (abs >= 10) return value.toFixed(2);
    return value.toPrecision(3);
}

function measureLabelWidth(text: string, fontSize: number): number {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return text.length * fontSize * 0.6;
    ctx.font = `${fontSize}px sans-serif`;
    return ctx.measureText(text).width;
}

export class ContourPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Contour';

    axis: Axis;
    values: Observable<Float32Array>;
    opts: ContourOpts;

    private pipeline: GPURenderPipeline | null = null;
    private styleBuffer: GPUBuffer | null = null;
    private screenBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private segmentBuffer = new GrowableBuffer(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'ContourSegments');
    private colorBuffer = new GrowableBuffer(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'ContourColors');
    private widthBuffer = new GrowableBuffer(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'ContourWidths');
    private segmentCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private currentSampleCount = 1;
    private lastLayoutID = -1;
    private labelIds: string[] = [];
    private labelKey = '';
    private labelData: Array<{ x: number; y: number; level: number; color: string; angle: number }> = [];

    constructor(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: ContourOpts) {
        this.axis = axis;
        this.values = (isObservable(values) ? values : new Observable(values)) as Observable<Float32Array>;
        this.opts = normalizeContourOpts(opts);
        this.name = this.opts.name ?? 'Contour';

        this.subscriptions.push(
            this.values.subscribe(() => {
                this.dirty = true;
                this.axis.onRequestRender?.();
            })
        );

        this.axis.addPlot(this);
    }

    setOpts(opts: Partial<ContourOpts>) {
        this.opts = normalizeContourOpts({ ...this.opts, ...opts } as ContourOpts);
        this.name = this.opts.name ?? this.name;
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.subscriptions.forEach(unsub => unsub());
        this.subscriptions = [];
        this.segmentBuffer.destroy();
        this.colorBuffer.destroy();
        this.widthBuffer.destroy();
        this.styleBuffer?.destroy();
        this.screenBuffer?.destroy();
        this.pipeline = null;
        this.clearLabels();
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    update(device: GPUDevice, width = 800, height = 600, sampleCount = 1) {
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null;
        }
        this.updateResources(device, width, height);
    }

    private updateResources(device: GPUDevice, width: number, height: number) {
        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);
            const styleLayout = createDebugBindGroupLayout(device, {
                label: 'Contour.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                    { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                    { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
                    { binding: 3, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
                    { binding: 4, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }
                ]
            }, 'Contour.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: CONTOUR_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'ContourPlot',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: []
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
            }, 'ContourPlot');
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Contour.StyleBuffer');
        }
        if (!this.screenBuffer) {
            this.screenBuffer = createBuffer(device, new Float32Array(2), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Contour.ScreenBuffer');
        }

        const softAA = this.opts.softAA === false ? 0.0 : 1.0;
        const lineWidth = this.opts.lineWidth ?? 1.5;
        const opacity = this.opts.opacity ?? 1.0;
        device.queue.writeBuffer(this.styleBuffer, 0, new Float32Array([lineWidth, softAA, opacity, 0]));
        device.queue.writeBuffer(this.screenBuffer, 0, new Float32Array([width, height]));

        if (this.dirty) {
            this.rebuildSegments();
            if (this.segmentCount > 0) {
                this.segmentBuffer.write(device, this.segmentBufferData);
                this.colorBuffer.write(device, this.colorBufferData);
                this.widthBuffer.write(device, this.widthBufferData);
            }
            this.dirty = false;
        }

        const segBuffer = this.segmentBuffer.getBuffer();
        const colBuffer = this.colorBuffer.getBuffer();
        const widthBuffer = this.widthBuffer.getBuffer();
        if (this.pipeline && segBuffer && colBuffer && widthBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Contour.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer! } },
                    { binding: 1, resource: { buffer: this.screenBuffer! } },
                    { binding: 2, resource: { buffer: segBuffer } },
                    { binding: 3, resource: { buffer: colBuffer } },
                    { binding: 4, resource: { buffer: widthBuffer } }
                ]
            }, 'Contour.StyleBindGroup');
        }
    }

    private segmentBufferData: Float32Array = new Float32Array();
    private colorBufferData: Float32Array = new Float32Array();
    private widthBufferData: Float32Array = new Float32Array();

    private rebuildSegments() {
        const width = Math.max(2, Math.floor(this.opts.width));
        const height = Math.max(2, Math.floor(this.opts.height));
        const values = this.values.get();
        const total = width * height;
        const count = Math.min(values.length, total);

        if (count < total) {
            this.segmentBufferData = new Float32Array();
            this.colorBufferData = new Float32Array();
            this.widthBufferData = new Float32Array();
            this.segmentCount = 0;
            this.labelData = [];
            this.updateLabels();
            return;
        }

        const extent = this.getExtent();
        const origin = this.opts.origin ?? 'lower';
        const dx = (extent.xmax - extent.xmin) / (width - 1);
        const dy = (extent.ymax - extent.ymin) / (height - 1);

        const { levels, vmin, vmax } = this.resolveLevels(values, count);
        const lut = buildColormapLut(this.opts.colormap ?? 'viridis');

        const segments: number[] = [];
        const colors: number[] = [];
        const widths: number[] = [];
        const labelsEnabled = this.opts.labels === true;
        const labelRotationMode = this.opts.labelRotation ?? 'none';
        const needsLabelAngle = labelsEnabled && labelRotationMode === 'follow';
        const needsLabelCut = labelsEnabled && this.opts.labelCut === true;

        const labelCandidates = levels.map(() => ({
            len: -1,
            x: 0,
            y: 0,
            angle: 0,
            segIndex: -1,
            tx: 0,
            ty: 0,
            dirX: 0,
            dirY: 0,
            halfWidthPx: 0,
            halfHeightPx: 0
        }));
        const labelColors: string[] = [];
        const levelColors = this.opts.levelColors ?? [];
        const levelOpacities = this.opts.levelOpacities ?? [];
        const levelWidths = this.opts.levelWidths ?? [];
        const baseLineWidth = this.opts.lineWidth ?? 1.5;

        const toRgba = (color: number[] | string | Color | undefined, fallback: number[]) => {
            if (color === undefined) return fallback.slice();
            if (color instanceof Color) return color.toArray() as number[];
            return parseColorToRgba(color);
        };

        const toCss = (rgba: number[]) => {
            const r = Math.round((rgba[0] ?? 0) * 255);
            const g = Math.round((rgba[1] ?? 0) * 255);
            const b = Math.round((rgba[2] ?? 0) * 255);
            const a = rgba.length > 3 ? rgba[3] : 1;
            return `rgba(${r}, ${g}, ${b}, ${a})`;
        };

        const labelTransformCtx = (() => {
            if (!needsLabelAngle && !needsLabelCut) return null;
            const fig = this.axis.figure;
            const canvas = fig?.canvas;
            if (!canvas) return null;
            const cssW = canvas.clientWidth || canvas.width;
            const dpr = cssW > 0 ? (canvas.width / cssW) : resolveDevicePixelRatio();
            const vp = this.axis.viewport;
            const margins = this.axis.margins;
            const plotWidth = canvas.width * vp.w - (margins.left + margins.right) * dpr;
            const plotHeight = canvas.height * vp.h - (margins.top + margins.bottom) * dpr;
            if (plotWidth <= 0 || plotHeight <= 0) return null;

            const xAxis = this.opts.xAxis ?? 'primary';
            const yAxis = this.opts.yAxis ?? 'primary';
            const limits = (xAxis === 'secondary' || yAxis === 'secondary')
                ? this.axis.model.getSecondaryLimits()
                : this.axis.model.getCurrentLimits();

            let xScale = this.axis.xScale;
            let yScale = this.axis.yScale;
            let xThresh = this.axis.xLinearThresh;
            let yThresh = this.axis.yLinearThresh;
            if (xAxis === 'secondary') {
                xScale = this.axis.secondaryX.scale;
                xThresh = this.axis.secondaryX.linearThresh;
            }
            if (yAxis === 'secondary') {
                yScale = this.axis.secondaryY.scale;
                yThresh = this.axis.secondaryY.linearThresh;
            }

            const txmin = transformValue(limits.xmin, xScale, xThresh);
            const txmax = transformValue(limits.xmax, xScale, xThresh);
            const tymin = transformValue(limits.ymin, yScale, yThresh);
            const tymax = transformValue(limits.ymax, yScale, yThresh);

            const pxPerX = plotWidth / ((txmax - txmin) || 1);
            const pxPerY = plotHeight / ((tymax - tymin) || 1);

            return {
                dpr,
                pxPerX,
                pxPerY,
                xScale,
                yScale,
                xThresh,
                yThresh
            };
        })();

        const angleFromSegment = (p0: [number, number], p1: [number, number]) => {
            const dx = p1[0] - p0[0];
            const dy = p1[1] - p0[1];
            let angle = 0;
            if (labelTransformCtx) {
                const tx0 = transformValue(p0[0], labelTransformCtx.xScale, labelTransformCtx.xThresh);
                const ty0 = transformValue(p0[1], labelTransformCtx.yScale, labelTransformCtx.yThresh);
                const tx1 = transformValue(p1[0], labelTransformCtx.xScale, labelTransformCtx.xThresh);
                const ty1 = transformValue(p1[1], labelTransformCtx.yScale, labelTransformCtx.yThresh);
                const sx = (tx1 - tx0) * labelTransformCtx.pxPerX;
                const sy = -(ty1 - ty0) * labelTransformCtx.pxPerY;
                angle = Math.atan2(sy, sx) * 180 / Math.PI;
            } else {
                angle = Math.atan2(dy, dx) * 180 / Math.PI;
            }
            if (angle > 90) angle -= 180;
            else if (angle < -90) angle += 180;
            return angle;
        };

        const sample = (row: number, col: number) => values[row * width + col];
        const yCoord = (row: number) => {
            const y = extent.ymin + row * dy;
            return origin === 'upper' ? (extent.ymax - row * dy) : y;
        };

        const segmentLevels: number[] = [];

        for (let li = 0; li < levels.length; li++) {
            const level = levels[li];
            const t = (level - vmin) / ((vmax - vmin) || 1);
            const colorIdx = Math.min(lut.length / 4 - 1, Math.max(0, Math.round(t * (lut.length / 4 - 1))));
            const lutOffset = colorIdx * 4;
            const levelColor = [
                lut[lutOffset] / 255,
                lut[lutOffset + 1] / 255,
                lut[lutOffset + 2] / 255,
                (lut[lutOffset + 3] / 255)
            ];

            let baseColor = levelColor.slice();
            if (this.opts.color) {
                baseColor = toRgba(this.opts.color, baseColor);
            }
            if (levelColors[li] !== undefined) {
                baseColor = toRgba(levelColors[li], baseColor);
            }
            const levelOpacity = levelOpacities[li];
            if (levelOpacity !== undefined && isFinite(levelOpacity)) {
                baseColor[3] = (baseColor[3] ?? 1) * Math.max(0, Math.min(1, levelOpacity));
            }

            const levelWidth = (levelWidths[li] !== undefined && isFinite(levelWidths[li]))
                ? Math.max(0, levelWidths[li] as number)
                : baseLineWidth;

            const labelColorOverride = this.opts.labelColor;
            const labelColorArr = labelColorOverride ? toRgba(labelColorOverride, baseColor) : baseColor.slice();
            const labelColor = toCss(labelColorArr);
            labelColors[li] = labelColor;

            for (let j = 0; j < height - 1; j++) {
                for (let i = 0; i < width - 1; i++) {
                    const v0 = sample(j, i);
                    const v1 = sample(j, i + 1);
                    const v2 = sample(j + 1, i + 1);
                    const v3 = sample(j + 1, i);

                    const caseIndex =
                        (v0 >= level ? 1 : 0) |
                        (v1 >= level ? 2 : 0) |
                        (v2 >= level ? 4 : 0) |
                        (v3 >= level ? 8 : 0);

                    if (caseIndex === 0 || caseIndex === 15) continue;

                    const x0 = extent.xmin + i * dx;
                    const x1 = extent.xmin + (i + 1) * dx;
                    const y0 = yCoord(j);
                    const y1 = yCoord(j + 1);

                    const interp = (a: number, b: number, aPos: number, bPos: number) => {
                        const denom = (b - a);
                        if (denom === 0) return aPos;
                        return aPos + (level - a) * (bPos - aPos) / denom;
                    };

                    const edge = (edgeIndex: number): [number, number] => {
                        switch (edgeIndex) {
                            case 0: // top (v0-v1)
                                return [interp(v0, v1, x0, x1), y0];
                            case 1: // right (v1-v2)
                                return [x1, interp(v1, v2, y0, y1)];
                            case 2: // bottom (v3-v2)
                                return [interp(v3, v2, x0, x1), y1];
                            case 3: // left (v0-v3)
                                return [x0, interp(v0, v3, y0, y1)];
                            default:
                                return [x0, y0];
                        }
                    };

                    const cases: Record<number, number[][]> = {
                        1: [[3, 0]],
                        2: [[0, 1]],
                        3: [[3, 1]],
                        4: [[1, 2]],
                        5: [[3, 2], [0, 1]],
                        6: [[0, 2]],
                        7: [[3, 2]],
                        8: [[2, 3]],
                        9: [[0, 2]],
                        10: [[0, 3], [1, 2]],
                        11: [[1, 2]],
                        12: [[1, 3]],
                        13: [[0, 1]],
                        14: [[3, 0]]
                    };

                    const segs = cases[caseIndex];
                    if (!segs) continue;
                    for (const seg of segs) {
                        const p0 = edge(seg[0]);
                        const p1 = edge(seg[1]);
                        const segIndex = segments.length / 4;
                        segments.push(p0[0], p0[1], p1[0], p1[1]);
                        colors.push(baseColor[0], baseColor[1], baseColor[2], baseColor[3]);
                        widths.push(levelWidth);
                        segmentLevels.push(li);

                        if (labelsEnabled) {
                            const dxSeg = p1[0] - p0[0];
                            const dySeg = p1[1] - p0[1];
                            const len = dxSeg * dxSeg + dySeg * dySeg;
                            if (len > labelCandidates[li].len) {
                                const angle = needsLabelAngle ? angleFromSegment(p0, p1) : 0;
                                let tx = 0;
                                let ty = 0;
                                if (labelTransformCtx) {
                                    const midX = (p0[0] + p1[0]) * 0.5;
                                    const midY = (p0[1] + p1[1]) * 0.5;
                                    tx = transformValue(midX, labelTransformCtx.xScale, labelTransformCtx.xThresh);
                                    ty = transformValue(midY, labelTransformCtx.yScale, labelTransformCtx.yThresh);
                                }
                                labelCandidates[li] = {
                                    len,
                                    x: (p0[0] + p1[0]) * 0.5,
                                    y: (p0[1] + p1[1]) * 0.5,
                                    angle,
                                    segIndex,
                                    tx,
                                    ty,
                                    dirX: 0,
                                    dirY: 0,
                                    halfWidthPx: 0,
                                    halfHeightPx: 0
                                };
                            }
                        }
                    }
                }
            }
        }

        if (labelsEnabled && needsLabelCut && labelTransformCtx) {
            const fontSize = this.opts.labelFontSize ?? 11;
            const formatter = this.opts.labelFormat ?? defaultLabelFormat;
            const labelPaddingX = 16; // 8px left + 8px right
            const labelPaddingY = 8;  // 4px top + 4px bottom

            for (let i = 0; i < levels.length; i++) {
                const candidate = labelCandidates[i];
                if (candidate.len <= 0 || candidate.segIndex < 0) continue;
                const text = formatter(levels[i]);
                const textWidth = measureLabelWidth(text, fontSize);
                const labelWidthPx = (textWidth + labelPaddingX) * labelTransformCtx.dpr;
                const labelHeightPx = (fontSize + labelPaddingY) * labelTransformCtx.dpr;
                const halfLabelPx = Math.max(4, labelWidthPx * 0.5);
                const halfLabelPy = Math.max(4, labelHeightPx * 0.5);

                const segOffset = candidate.segIndex * 4;
                const p0x = segments[segOffset];
                const p0y = segments[segOffset + 1];
                const p1x = segments[segOffset + 2];
                const p1y = segments[segOffset + 3];
                const tx0 = transformValue(p0x, labelTransformCtx.xScale, labelTransformCtx.xThresh);
                const ty0 = transformValue(p0y, labelTransformCtx.yScale, labelTransformCtx.yThresh);
                const tx1 = transformValue(p1x, labelTransformCtx.xScale, labelTransformCtx.xThresh);
                const ty1 = transformValue(p1y, labelTransformCtx.yScale, labelTransformCtx.yThresh);

                const vx = tx1 - tx0;
                const vy = ty1 - ty0;
                const screenDx = vx * labelTransformCtx.pxPerX;
                const screenDy = vy * labelTransformCtx.pxPerY;
                const screenLen = Math.sqrt(screenDx * screenDx + screenDy * screenDy);
                if (screenLen > 0) {
                    candidate.dirX = screenDx / screenLen;
                    candidate.dirY = screenDy / screenLen;
                } else {
                    candidate.dirX = 1;
                    candidate.dirY = 0;
                }
                candidate.halfWidthPx = halfLabelPx;
                candidate.halfHeightPx = halfLabelPy;
            }

            const filteredSegments: number[] = [];
            const filteredColors: number[] = [];
            const filteredWidths: number[] = [];

            for (let s = 0; s < segmentLevels.length; s++) {
                const levelIndex = segmentLevels[s];
                const candidate = labelCandidates[levelIndex];
                let skip = false;
                if (candidate && candidate.halfWidthPx > 0) {
                    const segOffset = s * 4;
                    const midX = (segments[segOffset] + segments[segOffset + 2]) * 0.5;
                    const midY = (segments[segOffset + 1] + segments[segOffset + 3]) * 0.5;
                    const tx = transformValue(midX, labelTransformCtx.xScale, labelTransformCtx.xThresh);
                    const ty = transformValue(midY, labelTransformCtx.yScale, labelTransformCtx.yThresh);
                    const dxScreen = (tx - candidate.tx) * labelTransformCtx.pxPerX;
                    const dyScreen = (ty - candidate.ty) * labelTransformCtx.pxPerY;
                    const proj = dxScreen * candidate.dirX + dyScreen * candidate.dirY;
                    const perp = -dxScreen * candidate.dirY + dyScreen * candidate.dirX;
                    if (Math.abs(proj) <= candidate.halfWidthPx && Math.abs(perp) <= candidate.halfHeightPx) {
                        skip = true;
                    }
                }

                if (skip) continue;
                const segOffset = s * 4;
                const colOffset = s * 4;
                filteredSegments.push(
                    segments[segOffset],
                    segments[segOffset + 1],
                    segments[segOffset + 2],
                    segments[segOffset + 3]
                );
                filteredColors.push(
                    colors[colOffset],
                    colors[colOffset + 1],
                    colors[colOffset + 2],
                    colors[colOffset + 3]
                );
                filteredWidths.push(widths[s]);
            }

            segments.length = 0;
            colors.length = 0;
            widths.length = 0;
            segments.push(...filteredSegments);
            colors.push(...filteredColors);
            widths.push(...filteredWidths);
        } else if (labelsEnabled && needsLabelCut) {
            const skip = new Set<number>();
            for (const candidate of labelCandidates) {
                if (candidate.segIndex >= 0) skip.add(candidate.segIndex);
            }
            if (skip.size > 0) {
                const filteredSegments: number[] = [];
                const filteredColors: number[] = [];
                const filteredWidths: number[] = [];
                for (let s = 0; s < segmentLevels.length; s++) {
                    if (skip.has(s)) continue;
                    const segOffset = s * 4;
                    const colOffset = s * 4;
                    filteredSegments.push(
                        segments[segOffset],
                        segments[segOffset + 1],
                        segments[segOffset + 2],
                        segments[segOffset + 3]
                    );
                    filteredColors.push(
                        colors[colOffset],
                        colors[colOffset + 1],
                        colors[colOffset + 2],
                        colors[colOffset + 3]
                    );
                    filteredWidths.push(widths[s]);
                }
                segments.length = 0;
                colors.length = 0;
                widths.length = 0;
                segments.push(...filteredSegments);
                colors.push(...filteredColors);
                widths.push(...filteredWidths);
            }
        }

        this.segmentCount = segments.length / 4;
        this.segmentBufferData = new Float32Array(segments);
        this.colorBufferData = new Float32Array(colors);
        this.widthBufferData = new Float32Array(widths);

        if (labelsEnabled) {
            const entries: Array<{ x: number; y: number; level: number; color: string; angle: number }> = [];
            for (let i = 0; i < levels.length; i++) {
                const candidate = labelCandidates[i];
                if (candidate.len <= 0) continue;
                entries.push({
                    x: candidate.x,
                    y: candidate.y,
                    level: levels[i],
                    color: labelColors[i] || 'rgba(0,0,0,1)',
                    angle: candidate.angle
                });
            }
            this.labelData = entries;
        } else {
            this.labelData = [];
        }

        this.updateLabels();
    }

    private ensureLabelManager(): AxisAnnotations | null {
        const existing = this.axis.annotations;
        if (existing) return existing;
        const container = this.axis.figure?.canvas?.parentElement;
        if (!container) return null;
        const mgr = new AnnotationManager(this.axis, container);
        this.axis.annotations = mgr;
        return mgr;
    }

    private clearLabels() {
        const ann = this.axis.annotations;
        if (ann && this.labelIds.length > 0) {
            for (const id of this.labelIds) {
                ann.removeAnnotation(id);
            }
        }
        this.labelIds = [];
        this.labelKey = '';
    }

    private updateLabels() {
        const enabled = this.opts.labels === true;
        if (!enabled || this.labelData.length === 0) {
            this.clearLabels();
            return;
        }

        const fontSize = this.opts.labelFontSize ?? 11;
        const labelRotation = this.opts.labelRotation ?? 'none';
        const labelLayer = this.opts.labelLayer ?? 'text';
        const formatter = this.opts.labelFormat ?? defaultLabelFormat;
        const labelTextOpacity = this.opts.labelTextOpacity ?? 1;
        const labelBoxOpacity = this.opts.labelBoxOpacity ?? 0.7;
        const labelBoxColor = this.opts.labelBoxColor;
        const labelBorderColor = this.opts.labelBorderColor;
        const labelBorderWidth = this.opts.labelBorderWidth ?? 1;
        const colorKey = (c: number[] | string | Color | undefined) => {
            if (!c) return '';
            if (c instanceof Color) return c.toCSS();
            if (Array.isArray(c)) return c.join(',');
            return String(c);
        };
        const key = [
            fontSize,
            labelRotation,
            labelLayer,
            labelTextOpacity,
            labelBoxOpacity,
            labelBorderWidth,
            colorKey(labelBoxColor),
            colorKey(labelBorderColor),
            formatter === defaultLabelFormat ? 'default' : formatter.toString(),
            this.labelData.map(d => `${Math.round(d.x * 1e4)},${Math.round(d.y * 1e4)},${d.level},${d.color},${Math.round(d.angle)}`).join('|')
        ].join('|');

        if (key === this.labelKey) return;
        this.clearLabels();

        const ann = this.ensureLabelManager();
        if (!ann) return;

        const newIds: string[] = [];
        for (let i = 0; i < this.labelData.length; i++) {
            const entry = this.labelData[i];
            const id = `contour-${this.id}-label-${i}`;
            const text = formatter(entry.level);
            let rotation = 0;
            if (labelRotation === 'follow') rotation = entry.angle;
            else if (labelRotation === 'none') rotation = 0;
            else if (typeof labelRotation === 'number') rotation = labelRotation;

            const boxOpacity = this.opts.labelBoxOpacity;
            const borderWidth = this.opts.labelBorderWidth;
            const useBox = !(boxOpacity !== undefined && boxOpacity <= 0 && (borderWidth === undefined || borderWidth <= 0));
            const bgOpacity = boxOpacity ?? (useBox ? 0.7 : 0);

            const toRgba = (color: number[] | string | Color | undefined, fallback: number[]) => {
                if (color === undefined) return fallback.slice();
                if (color instanceof Color) return color.toArray() as number[];
                return parseColorToRgba(color);
            };

            const toCss = (rgba: number[]) => {
                const r = Math.round((rgba[0] ?? 0) * 255);
                const g = Math.round((rgba[1] ?? 0) * 255);
                const b = Math.round((rgba[2] ?? 0) * 255);
                const a = rgba.length > 3 ? rgba[3] : 1;
                return `rgba(${r}, ${g}, ${b}, ${a})`;
            };

            const boxColorArr = toRgba(this.opts.labelBoxColor, [1, 1, 1, 1]);
            const boxColor = toCss(boxColorArr);
            const borderColorArr = toRgba(this.opts.labelBorderColor, boxColorArr);
            const borderColor = toCss(borderColorArr);

            ann.addText({
                id,
                x: entry.x,
                y: entry.y,
                text,
                color: entry.color,
                fontSize: `${fontSize}px`,
                rotation,
                opacity: this.opts.labelTextOpacity,
                bgColor: boxColor,
                bgOpacity,
                borderColor,
                borderWidth: borderWidth ?? (useBox ? 1 : 0),
                interactive: false,
                layer: 'front'
            });
            if (ann.layerManager && labelLayer) {
                ann.layerManager.moveToLayer(id, labelLayer);
            }
            newIds.push(id);
        }
        this.labelIds = newIds;
        this.labelKey = key;
    }

    private resolveLevels(values: Float32Array, count: number) {
        const levelsOpt = this.opts.levels ?? 10;
        let dataMin = Infinity;
        let dataMax = -Infinity;
        if (this.opts.vmin === undefined || this.opts.vmax === undefined) {
            for (let i = 0; i < count; i++) {
                const v = values[i];
                if (!isFinite(v)) continue;
                if (v < dataMin) dataMin = v;
                if (v > dataMax) dataMax = v;
            }
        }
        if (!isFinite(dataMin) || !isFinite(dataMax)) {
            dataMin = 0;
            dataMax = 1;
        }
        const vmin = this.opts.vmin ?? dataMin;
        const vmax = this.opts.vmax ?? dataMax;
        let levels: number[] = [];
        if (Array.isArray(levelsOpt)) {
            levels = levelsOpt.slice();
        } else {
            const n = Math.max(2, Math.floor(levelsOpt));
            const step = (vmax - vmin) / (n + 1);
            for (let i = 1; i <= n; i++) {
                levels.push(vmin + step * i);
            }
        }
        return { levels, vmin, vmax };
    }

    private getExtent() {
        const width = Math.max(2, Math.floor(this.opts.width));
        const height = Math.max(2, Math.floor(this.opts.height));
        if (this.opts.extent) return this.opts.extent;
        return { xmin: 0, xmax: width - 1, ymin: 0, ymax: height - 1 };
    }

    compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        if (!this.pipeline || !this.styleBindGroup || this.segmentCount === 0) return [];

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
            vertexBuffers: [],
            vertexCount: this.segmentCount * 6,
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
            pass.draw(p.vertexCount!, p.instanceCount!, 0, 0);
        }
    }

    getBounds() {
        if (this.opts.visible === false) return null;
        const extent = this.getExtent();
        return { xmin: extent.xmin, xmax: extent.xmax, ymin: extent.ymin, ymax: extent.ymax };
    }
}

export function contour(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: ContourOpts) {
    return new ContourPlot(axis, values, opts);
}
