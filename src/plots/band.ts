import { Observable, isObservable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import type { Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { createBuffer } from '../core/resources';
import { GrowableBuffer } from '../core/buffer_pool';
import { Color } from '../core/color';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugRenderPipeline } from '../core/gpu_debug';
import { TRANSFORM_WGSL } from '../core/transform';
import type { TooltipTemplateName, TooltipTemplateOptions } from './tooltip';
import { lines, type LinePlot } from './lines';
import { normalizeCommonPlotOpts } from './common_opts';

const BAND_WGSL = `
${TRANSFORM_WGSL}

struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    color: vec4<f32>,
}
@group(1) @binding(0) var<uniform> u_style : Style;

struct VertexIn {
    @location(0) position : vec2<f32>,
}

struct VertexOut {
    @builtin(position) position : vec4<f32>,
}

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
    var out: VertexOut;
    let tx = transform_x(input.position.x, u_scales);
    let ty = transform_y(input.position.y, u_scales);
    out.position = u_transform.mvp * vec4<f32>(tx, ty, 0.0, 1.0);
    return out;
}

@fragment
fn fs_main(_in: VertexOut) -> @location(0) vec4<f32> {
    return u_style.color;
}
`;

export interface BandOpts {
    name?: string;
    label?: string;
    fillcolor?: number[] | string | Color;
    fillalpha?: number;
    color?: number[] | string | Color;
    linecolor?: number[] | string | Color;
    linewidth?: number;
    outlines?: boolean;
    opacity?: number;
    alpha?: number;
    tooltipTemplate?: TooltipTemplateName;
    tooltipTemplateOptions?: TooltipTemplateOptions;
    tooltipFormatter?: (ctx: { x: number; y: number; index: number; name?: string; data?: unknown }) => string;
    orientation?: 'vertical' | 'horizontal';
    visible?: boolean;
    zorder?: number;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export function normalizeBandOpts(opts: BandOpts = {}): BandOpts {
    const normalized: BandOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.fillcolor !== undefined && opts.color === undefined) normalized.color = opts.fillcolor;
    if (opts.fillalpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.fillalpha;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    return normalized;
}

export class BandPlot implements Renderable, Compilable {
    public id: string = Math.random().toString(36).substring(2, 9);
    public parentId?: string;
    name: string = 'Band';

    axis: Axis;
    x: Observable<Float32Array>;
    y1: Observable<Float32Array>;
    y2: Observable<Float32Array>;
    opts: BandOpts;

    private pipeline: GPURenderPipeline | null = null;
    private styleBuffer: GPUBuffer | null = null;
    private styleBindGroup: GPUBindGroup | null = null;
    private vertexBuffer = new GrowableBuffer(GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, 'BandVertices');
    private vertexCount = 0;
    private dirty = true;
    private disposed = false;
    private subscriptions: (() => void)[] = [];
    private outlineLow: LinePlot | null = null;
    private outlineHigh: LinePlot | null = null;
    private currentSampleCount = 1;
    private lastLayoutID = -1;

    constructor(axis: Axis, x: any, y1: any, y2: any, opts: BandOpts = {}) {
        this.axis = axis;
        this.x = (isObservable(x) ? x : new Observable(x)) as Observable<Float32Array>;
        this.y1 = (isObservable(y1) ? y1 : new Observable(y1)) as Observable<Float32Array>;
        this.y2 = (isObservable(y2) ? y2 : new Observable(y2)) as Observable<Float32Array>;
        this.opts = normalizeBandOpts(opts);
        this.name = this.opts.name ?? 'Band';

        this.subscriptions.push(
            this.x.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y1.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); }),
            this.y2.subscribe(() => { this.dirty = true; this.axis.onRequestRender?.(); })
        );

        this.axis.addPlot(this);
        this.syncOutlines();
    }

    setOpts(opts: Partial<BandOpts>) {
        this.opts = normalizeBandOpts({ ...this.opts, ...opts });
        this.name = this.opts.name ?? this.name;
        this.syncOutlines();
        this.dirty = true;
        this.axis.onRequestRender?.();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.subscriptions.forEach(unsub => unsub());
        this.subscriptions = [];
        this.outlineLow?.dispose();
        this.outlineHigh?.dispose();
        this.outlineLow = null;
        this.outlineHigh = null;
        this.vertexBuffer.destroy();
        this.styleBuffer?.destroy();
        this.pipeline = null;
        this.styleBindGroup = null;
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    private syncOutlines() {
        const outlinesEnabled = this.opts.outlines === true;
        if (!outlinesEnabled) {
            this.outlineLow?.dispose();
            this.outlineHigh?.dispose();
            this.outlineLow = null;
            this.outlineHigh = null;
            return;
        }

        const lineColor = this.opts.linecolor ?? this.opts.color ?? '#111827';
        const lineWidth = this.opts.linewidth ?? 1.5;
        const shared = {
            color: lineColor,
            width: lineWidth,
            xAxis: this.opts.xAxis,
            yAxis: this.opts.yAxis,
            visible: this.opts.visible,
            zOrder: this.opts.zOrder
        };

        if (!this.outlineLow) {
            this.outlineLow = lines(this.axis, this.x, this.y1, { ...shared, name: `${this.name} Lower` });
            (this.outlineLow as any).internal = true;
            this.outlineLow.parentId = this.id;
        } else {
            this.outlineLow.setOpts({ ...shared, name: `${this.name} Lower` });
        }

        if (!this.outlineHigh) {
            this.outlineHigh = lines(this.axis, this.x, this.y2, { ...shared, name: `${this.name} Upper` });
            (this.outlineHigh as any).internal = true;
            this.outlineHigh.parentId = this.id;
        } else {
            this.outlineHigh.setOpts({ ...shared, name: `${this.name} Upper` });
        }
    }

    update(device: GPUDevice, width = 800, height = 600, sampleCount = 1) {
        if (this.currentSampleCount !== sampleCount || this.axis.layoutID !== this.lastLayoutID) {
            this.currentSampleCount = sampleCount;
            this.lastLayoutID = this.axis.layoutID;
            this.pipeline = null;
        }
        this.updateResources(device, width, height);
    }

    private updateResources(device: GPUDevice, _width: number, _height: number) {
        if (!this.pipeline) {
            this.axis.getOrCreateResources(device);

            const styleLayout = createDebugBindGroupLayout(device, {
                label: 'Band.StyleLayout',
                entries: [
                    { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }
                ]
            }, 'Band.StyleLayout');

            const layout = device.createPipelineLayout({
                bindGroupLayouts: [this.axis.viewBindGroupLayout!, styleLayout]
            });

            const module = device.createShaderModule({ code: BAND_WGSL });
            this.pipeline = createDebugRenderPipeline(device, {
                label: 'Band',
                layout,
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                    buffers: [{
                        arrayStride: 8,
                        attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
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
            }, 'Band');
        }

        if (!this.styleBuffer) {
            this.styleBuffer = createBuffer(device, new Float32Array(4), GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Band.StyleBuffer');
        }

        if (this.dirty) {
            this.rebuildVertices();
            if (this.vertexCount > 0) {
                this.vertexBuffer.write(device, this.vertexBufferData);
            }
            this.dirty = false;
        }

        const color = this.opts.color ? Color.parse(this.opts.color).toArray() : [0.2, 0.4, 0.8, 1];
        const opacity = this.opts.opacity ?? 0.3;
        const styleData = new Float32Array([color[0], color[1], color[2], (color[3] ?? 1) * opacity]);
        device.queue.writeBuffer(this.styleBuffer, 0, styleData);

        if (this.pipeline && this.styleBuffer) {
            this.styleBindGroup = createDebugBindGroup(device, {
                label: 'Band.StyleBindGroup',
                layout: this.pipeline.getBindGroupLayout(1),
                entries: [
                    { binding: 0, resource: { buffer: this.styleBuffer } }
                ]
            }, 'Band.StyleBindGroup');
        }
    }

    private vertexBufferData: Float32Array = new Float32Array();

    private rebuildVertices() {
        const x = this.x.get();
        const y1 = this.y1.get();
        const y2 = this.y2.get();
        const len = Math.min(x.length, y1.length, y2.length);
        if (len < 2) {
            this.vertexBufferData = new Float32Array();
            this.vertexCount = 0;
            return;
        }

        const orientation = this.opts.orientation ?? 'vertical';
        const verts: number[] = [];
        for (let i = 0; i < len - 1; i++) {
            if (orientation === 'horizontal') {
                const y0 = x[i];
                const y1v = x[i + 1];
                const x0a = y1[i];
                const x1a = y1[i + 1];
                const x0b = y2[i];
                const x1b = y2[i + 1];

                verts.push(
                    x0a, y0,
                    x0b, y0,
                    x1b, y1v,
                    x0a, y0,
                    x1b, y1v,
                    x1a, y1v
                );
            } else {
                const x0 = x[i];
                const x1 = x[i + 1];
                const y0a = y1[i];
                const y1a = y1[i + 1];
                const y0b = y2[i];
                const y1b = y2[i + 1];

                verts.push(
                    x0, y0a,
                    x0, y0b,
                    x1, y1b,
                    x0, y0a,
                    x1, y1b,
                    x1, y1a
                );
            }
        }

        this.vertexBufferData = new Float32Array(verts);
        this.vertexCount = verts.length / 2;
    }

    compile(ctx: CompileContext): DrawPacket[] {
        if (this.opts.visible === false) return [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);
        if (!this.pipeline || !this.styleBindGroup || this.vertexCount === 0) return [];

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
            vertexBuffers: [{ slot: 0, buffer: this.vertexBuffer.getBuffer()! }],
            vertexCount: this.vertexCount,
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
        const x = this.x.get();
        const y1 = this.y1.get();
        const y2 = this.y2.get();
        if (x.length === 0 || y1.length === 0 || y2.length === 0) return null;

        let xmin = Infinity, xmax = -Infinity;
        let ymin = Infinity, ymax = -Infinity;
        const orientation = this.opts.orientation ?? 'vertical';

        if (orientation === 'horizontal') {
            for (let i = 0; i < y1.length; i++) {
                if (y1[i] < xmin) xmin = y1[i];
                if (y1[i] > xmax) xmax = y1[i];
            }
            for (let i = 0; i < y2.length; i++) {
                if (y2[i] < xmin) xmin = y2[i];
                if (y2[i] > xmax) xmax = y2[i];
            }
            for (let i = 0; i < x.length; i++) {
                if (x[i] < ymin) ymin = x[i];
                if (x[i] > ymax) ymax = x[i];
            }
        } else {
            for (let i = 0; i < x.length; i++) {
                if (x[i] < xmin) xmin = x[i];
                if (x[i] > xmax) xmax = x[i];
            }
            for (let i = 0; i < y1.length; i++) {
                if (y1[i] < ymin) ymin = y1[i];
                if (y1[i] > ymax) ymax = y1[i];
            }
            for (let i = 0; i < y2.length; i++) {
                if (y2[i] < ymin) ymin = y2[i];
                if (y2[i] > ymax) ymax = y2[i];
            }
        }

        if (xmin === Infinity) return null;
        return { xmin, xmax, ymin, ymax };
    }
}

export function band(axis: Axis, x: any, y1: any, y2: any, opts?: BandOpts) {
    return new BandPlot(axis, x, y1, y2, opts);
}

export function fillBetween(axis: Axis, x: any, y1: any, y2: any, opts?: BandOpts) {
    return band(axis, x, y1, y2, opts);
}

export function fillBetweenX(axis: Axis, y: any, x1: any, x2: any, opts?: BandOpts) {
    return band(axis, y, x1, x2, { ...opts, orientation: 'horizontal' });
}
