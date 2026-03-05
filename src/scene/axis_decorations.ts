/**
 * AxisDecorations — owns all GPU rendering state for axis chrome
 * (borders, grid lines, tick marks, axis lines, background).
 *
 * Extracted from Axis to keep the god-class lean.
 */
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../core/gpu_debug';
import { Color } from '../core/color';
import { generateTicks, transformValue } from './ticks';
import type { AxisModel } from './axis_model';
import type { ScaleType } from './axis_model';
import type { DrawPacket } from '../renderer/draw_packet';

import borderWgsl from '../shaders/axis_border.wgsl?raw';
import gridWgsl from '../shaders/axis_grid.wgsl?raw';
import backgroundWgsl from '../shaders/axis_background.wgsl?raw';

/** Read-only view of Axis state that decorations need. */
export interface AxisDecorationsContext {
    readonly viewport: { x: number; y: number; w: number; h: number };
    readonly margins: { left: number; right: number; top: number; bottom: number };
    readonly theme: any;
    readonly limits: { xmin: { get(): number }; xmax: { get(): number }; ymin: { get(): number }; ymax: { get(): number } };
    readonly xScale: ScaleType;
    readonly yScale: ScaleType;
    readonly xLinearThresh: number;
    readonly yLinearThresh: number;
    readonly secondaryX: { enabled: boolean; scale: ScaleType; linearThresh: number };
    readonly secondaryY: { enabled: boolean; scale: ScaleType; linearThresh: number };
    readonly model: AxisModel;
    readonly backgroundVisible: boolean;
    readonly backgroundColor: number[] | string | Color;
}

export class AxisDecorations {
    // ── Border Resources ──
    private borderPipeline?: GPURenderPipeline;
    private borderBuffer?: GPUBuffer;
    private innerBorderStyleBuffer?: GPUBuffer;
    private outerBorderStyleBuffer?: GPUBuffer;
    private innerBorderBindGroup?: GPUBindGroup;
    private outerBorderBindGroup?: GPUBindGroup;

    // ── Grid Resources ──
    private gridPipeline?: GPURenderPipeline;
    private gridBuffer?: GPUBuffer;
    private gridVertexCount = 0;
    private gridMinorBuffer?: GPUBuffer;
    private gridMinorVertexCount = 0;
    private gridUniformBuffer?: GPUBuffer;
    private gridUniformBindGroup?: GPUBindGroup;
    private gridStyleLayout?: GPUBindGroupLayout;
    private gridStyleBuffer?: GPUBuffer;
    private gridBindGroup?: GPUBindGroup;
    private gridMinorStyleBuffer?: GPUBuffer;
    private gridMinorBindGroup?: GPUBindGroup;

    // ── Tick Resources (screen-space) ──
    private tickPipeline?: GPURenderPipeline;
    private tickUniformBuffer?: GPUBuffer;
    private tickUniformBindGroup?: GPUBindGroup;
    private tickStyleLayout?: GPUBindGroupLayout;
    private majorTickStyleBuffer?: GPUBuffer;
    private minorTickStyleBuffer?: GPUBuffer;
    private majorTickBindGroup?: GPUBindGroup;
    private minorTickBindGroup?: GPUBindGroup;
    private majorTickBuffer?: GPUBuffer;
    private majorTickVertexCount = 0;
    private minorTickBuffer?: GPUBuffer;
    private minorTickVertexCount = 0;

    // ── Axis Lines Resources ──
    private xAxisStyleBuffer?: GPUBuffer;
    private xAxisBindGroup?: GPUBindGroup;
    private yAxisStyleBuffer?: GPUBuffer;
    private yAxisBindGroup?: GPUBindGroup;
    private secXAxisStyleBuffer?: GPUBuffer;
    private secXAxisBindGroup?: GPUBindGroup;
    private secYAxisStyleBuffer?: GPUBuffer;
    private secYAxisBindGroup?: GPUBindGroup;

    // ── Background Resources ──
    private bgPipeline?: GPURenderPipeline;
    private bgBuffer?: GPUBuffer;
    private bgBindGroup?: GPUBindGroup;
    private bgColorBuffer?: GPUBuffer;

    // ─────────────────────────────────────────────
    //  Init helpers
    // ─────────────────────────────────────────────

    initBorder(device: GPUDevice, sampleCount: number): void {
        if (this.borderPipeline) return;

        const module = device.createShaderModule({ code: borderWgsl });
        const layout = createDebugBindGroupLayout(device, {
            label: 'Axis.Border.Layout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'Axis.Border.Layout');

        this.borderPipeline = createDebugRenderPipeline(device, {
            label: 'Axis.Border',
            layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
            vertex: {
                module,
                entryPoint: 'vs',
                buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }]
            },
            fragment: {
                module,
                entryPoint: 'fs',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            primitive: { topology: 'triangle-strip' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'always',
            },
            multisample: { count: sampleCount }
        }, 'Axis.Border');

        const data = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
        this.borderBuffer = createDebugBuffer(device, {
            label: 'Axis.Border.VertexBuffer',
            size: data.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            mappedAtCreation: true
        }, 'Axis.Border.VertexBuffer');
        new Float32Array(this.borderBuffer.getMappedRange()).set(data);
        this.borderBuffer.unmap();

        this.innerBorderStyleBuffer = createDebugBuffer(device, { label: 'Axis.Border.InnerStyle', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }, 'Axis.Border.InnerStyle');
        this.outerBorderStyleBuffer = createDebugBuffer(device, { label: 'Axis.Border.OuterStyle', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }, 'Axis.Border.OuterStyle');
        this.xAxisStyleBuffer = createDebugBuffer(device, { label: 'Axis.Border.XAxisStyle', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }, 'Axis.Border.XAxisStyle');
        this.yAxisStyleBuffer = createDebugBuffer(device, { label: 'Axis.Border.YAxisStyle', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }, 'Axis.Border.YAxisStyle');
        this.secXAxisStyleBuffer = createDebugBuffer(device, { label: 'Axis.Border.SecXAxisStyle', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }, 'Axis.Border.SecXAxisStyle');
        this.secYAxisStyleBuffer = createDebugBuffer(device, { label: 'Axis.Border.SecYAxisStyle', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }, 'Axis.Border.SecYAxisStyle');

        this.innerBorderBindGroup = createDebugBindGroup(device, { label: 'Axis.Border.InnerBindGroup', layout, entries: [{ binding: 0, resource: { buffer: this.innerBorderStyleBuffer } }] }, 'Axis.Border.InnerBindGroup');
        this.outerBorderBindGroup = createDebugBindGroup(device, { label: 'Axis.Border.OuterBindGroup', layout, entries: [{ binding: 0, resource: { buffer: this.outerBorderStyleBuffer } }] }, 'Axis.Border.OuterBindGroup');
        this.xAxisBindGroup = createDebugBindGroup(device, { label: 'Axis.Border.XAxisBindGroup', layout, entries: [{ binding: 0, resource: { buffer: this.xAxisStyleBuffer } }] }, 'Axis.Border.XAxisBindGroup');
        this.yAxisBindGroup = createDebugBindGroup(device, { label: 'Axis.Border.YAxisBindGroup', layout, entries: [{ binding: 0, resource: { buffer: this.yAxisStyleBuffer } }] }, 'Axis.Border.YAxisBindGroup');
        this.secXAxisBindGroup = createDebugBindGroup(device, { label: 'Axis.Border.SecXAxisBindGroup', layout, entries: [{ binding: 0, resource: { buffer: this.secXAxisStyleBuffer } }] }, 'Axis.Border.SecXAxisBindGroup');
        this.secYAxisBindGroup = createDebugBindGroup(device, { label: 'Axis.Border.SecYAxisBindGroup', layout, entries: [{ binding: 0, resource: { buffer: this.secYAxisStyleBuffer } }] }, 'Axis.Border.SecYAxisBindGroup');
    }

    updateBorder(device: GPUDevice, ctx: AxisDecorationsContext, canvasWidth: number, canvasHeight: number): void {
        const cw = Math.floor(ctx.viewport.w * canvasWidth);
        const ch = Math.floor(ctx.viewport.h * canvasHeight);
        const w = Math.max(0, cw - ctx.margins.left - ctx.margins.right);
        const h = Math.max(0, ch - ctx.margins.top - ctx.margins.bottom);

        const innerData = new Float32Array(16);
        innerData.set(Color.parse(ctx.theme.innerBorder.color).toArray(), 0);
        innerData[4] = ctx.theme.innerBorder.width;
        innerData[6] = w;
        innerData[7] = h;
        innerData.set([0, 1, 0, 1], 8);
        device.queue.writeBuffer(this.innerBorderStyleBuffer!, 0, innerData);

        const outerData = new Float32Array(16);
        outerData.set(Color.parse(ctx.theme.outerBorder.color).toArray(), 0);
        outerData[4] = ctx.theme.outerBorder.width;
        outerData[6] = cw;
        outerData[7] = ch;
        outerData.set([1, 1, 1, 1], 8);
        device.queue.writeBuffer(this.outerBorderStyleBuffer!, 0, outerData);
    }

    // ─────────────────────────────────────────────
    //  Grid
    // ─────────────────────────────────────────────

    initGrid(device: GPUDevice, ctx: AxisDecorationsContext, sampleCount: number): void {
        if (this.gridPipeline) return;
        if (!ctx.theme.grid.major.visible && !ctx.theme.grid.minor.visible) return;

        const module = device.createShaderModule({ code: gridWgsl });

        const uniformLayout = createDebugBindGroupLayout(device, {
            label: 'Axis.Grid.UniformLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'Axis.Grid.UniformLayout');

        this.gridStyleLayout = createDebugBindGroupLayout(device, {
            label: 'Axis.Grid.StyleLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Axis.Grid.StyleLayout');

        this.gridPipeline = createDebugRenderPipeline(device, {
            label: 'Axis.Grid',
            layout: device.createPipelineLayout({
                bindGroupLayouts: [uniformLayout, this.gridStyleLayout]
            }),
            vertex: {
                module,
                entryPoint: 'vs',
                buffers: [{
                    arrayStride: 8,
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                }]
            },
            fragment: {
                module,
                entryPoint: 'fs',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            primitive: { topology: 'triangle-list' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'always',
            },
            multisample: { count: sampleCount }
        }, 'Axis.Grid');

        this.gridUniformBuffer = createDebugBuffer(device, {
            label: 'Axis.Grid.UniformBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis.Grid.UniformBuffer');

        this.gridUniformBindGroup = createDebugBindGroup(device, {
            label: 'Axis.Grid.UniformBindGroup',
            layout: uniformLayout,
            entries: [{ binding: 0, resource: { buffer: this.gridUniformBuffer } }]
        }, 'Axis.Grid.UniformBindGroup');

        this.gridStyleBuffer = createDebugBuffer(device, {
            label: 'Axis.Grid.StyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        }, 'Axis.Grid.StyleBuffer');

        this.gridBindGroup = createDebugBindGroup(device, {
            label: 'Axis.Grid.StyleBindGroup',
            layout: this.gridStyleLayout,
            entries: [{ binding: 0, resource: { buffer: this.gridStyleBuffer } }]
        }, 'Axis.Grid.StyleBindGroup');

        this.gridMinorStyleBuffer = createDebugBuffer(device, {
            label: 'Axis.Grid.MinorStyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        }, 'Axis.Grid.MinorStyleBuffer');

        this.gridMinorBindGroup = createDebugBindGroup(device, {
            label: 'Axis.Grid.MinorStyleBindGroup',
            layout: this.gridStyleLayout,
            entries: [{ binding: 0, resource: { buffer: this.gridMinorStyleBuffer } }]
        }, 'Axis.Grid.MinorStyleBindGroup');
    }

    updateGrid(device: GPUDevice, ctx: AxisDecorationsContext, w: number, h: number): void {
        const xmin = ctx.limits.xmin.get();
        const xmax = ctx.limits.xmax.get();
        const ymin = ctx.limits.ymin.get();
        const ymax = ctx.limits.ymax.get();

        if (!ctx.theme.grid.major.visible && !ctx.theme.grid.minor.visible) {
            this.gridVertexCount = 0;
            this.gridMinorVertexCount = 0;
            this.gridBuffer?.destroy();
            this.gridBuffer = undefined;
            this.gridMinorBuffer?.destroy();
            this.gridMinorBuffer = undefined;
            this.updateAxisLines(device, ctx, w, h);
            return;
        }

        const cw = Math.floor(ctx.viewport.w * w);
        const ch = Math.floor(ctx.viewport.h * h);
        const plotW = Math.max(0, cw - ctx.margins.left - ctx.margins.right);
        const plotH = Math.max(0, ch - ctx.margins.top - ctx.margins.bottom);

        if (this.gridUniformBuffer) {
            device.queue.writeBuffer(this.gridUniformBuffer, 0, new Float32Array([w, h, 0, 0]));
        }

        const majorLines: number[] = [];
        const minorLines: number[] = [];

        const pushRect = (verts: number[], x0: number, y0: number, x1: number, y1: number) => {
            const minX = Math.min(x0, x1);
            const maxX = Math.max(x0, x1);
            const minY = Math.min(y0, y1);
            const maxY = Math.max(y0, y1);
            verts.push(
                minX, minY,
                maxX, minY,
                minX, maxY,
                maxX, minY,
                maxX, maxY,
                minX, maxY
            );
        };

        const addVertical = (verts: number[], x: number, y0: number, y1: number, width: number) => {
            const halfW = Math.max(0.5, width * 0.5);
            pushRect(verts, x - halfW, y0, x + halfW, y1);
        };

        const addHorizontal = (verts: number[], x0: number, x1: number, y: number, width: number) => {
            const halfW = Math.max(0.5, width * 0.5);
            pushRect(verts, x0, y - halfW, x1, y + halfW);
        };

        const xTicks = ctx.model.xCategories && ctx.model.xCategories.length > 0
            ? this.buildCategoryTicks(ctx.model.xCategories, xmin, xmax, plotW, 80)
            : generateTicks(xmin, xmax, {
                scale: ctx.xScale,
                linearThresh: ctx.xLinearThresh,
                pixelSpan: plotW,
                targetPx: 80,
                includeZero: true
            });
        const yTicks = ctx.model.yCategories && ctx.model.yCategories.length > 0
            ? this.buildCategoryTicks(ctx.model.yCategories, ymin, ymax, plotH, 80)
            : generateTicks(ymin, ymax, {
                scale: ctx.yScale,
                linearThresh: ctx.yLinearThresh,
                pixelSpan: plotH,
                targetPx: 80,
                includeZero: true
            });

        const tXmin = transformValue(xmin, ctx.xScale, ctx.xLinearThresh);
        const tXmax = transformValue(xmax, ctx.xScale, ctx.xLinearThresh);
        const tYmin = transformValue(ymin, ctx.yScale, ctx.yLinearThresh);
        const tYmax = transformValue(ymax, ctx.yScale, ctx.yLinearThresh);
        const xSpan = tXmax - tXmin;
        const ySpan = tYmax - tYmin;

        const plotLeft = Math.floor(ctx.viewport.x * w) + ctx.margins.left;
        const plotRight = plotLeft + plotW;
        const plotTop = Math.floor(ctx.viewport.y * h) + ctx.margins.top;
        const plotBottom = plotTop + plotH;

        const mapX = (val: number) => {
            const tVal = transformValue(val, ctx.xScale, ctx.xLinearThresh);
            if (!isFinite(tVal) || !isFinite(xSpan) || xSpan === 0) return NaN;
            return plotLeft + ((tVal - tXmin) / xSpan) * plotW;
        };
        const mapY = (val: number) => {
            const tVal = transformValue(val, ctx.yScale, ctx.yLinearThresh);
            if (!isFinite(tVal) || !isFinite(ySpan) || ySpan === 0) return NaN;
            return plotBottom - ((tVal - tYmin) / ySpan) * plotH;
        };

        if (ctx.theme.grid.major.visible) {
            const majorWidth = ctx.theme.grid.major.width;
            for (const x of xTicks.major) {
                const px = mapX(x);
                if (!isFinite(px)) continue;
                addVertical(majorLines, px, plotTop, plotBottom, majorWidth);
            }
            for (const y of yTicks.major) {
                const py = mapY(y);
                if (!isFinite(py)) continue;
                addHorizontal(majorLines, plotLeft, plotRight, py, majorWidth);
            }
        }

        if (ctx.theme.grid.minor.visible) {
            const minorWidth = ctx.theme.grid.minor.width;
            for (const x of xTicks.minor) {
                const px = mapX(x);
                if (!isFinite(px)) continue;
                addVertical(minorLines, px, plotTop, plotBottom, minorWidth);
            }
            for (const y of yTicks.minor) {
                const py = mapY(y);
                if (!isFinite(py)) continue;
                addHorizontal(minorLines, plotLeft, plotRight, py, minorWidth);
            }
        }

        const majorData = new Float32Array(majorLines);
        this.gridVertexCount = majorData.length / 2;

        if (this.gridBuffer) {
            this.gridBuffer.destroy();
            this.gridBuffer = undefined;
        }

        if (majorData.length > 0) {
            this.gridBuffer = createDebugBuffer(device, {
                label: 'Axis.Grid.MajorBuffer',
                size: majorData.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                mappedAtCreation: true
            }, 'Axis.Grid.MajorBuffer');
            new Float32Array(this.gridBuffer.getMappedRange()).set(majorData);
            this.gridBuffer.unmap();
        }

        const minorData = new Float32Array(minorLines);
        this.gridMinorVertexCount = minorData.length / 2;

        if (this.gridMinorBuffer) {
            this.gridMinorBuffer.destroy();
            this.gridMinorBuffer = undefined;
        }

        if (minorData.length > 0) {
            this.gridMinorBuffer = createDebugBuffer(device, {
                label: 'Axis.Grid.MinorBuffer',
                size: minorData.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                mappedAtCreation: true
            }, 'Axis.Grid.MinorBuffer');
            new Float32Array(this.gridMinorBuffer.getMappedRange()).set(minorData);
            this.gridMinorBuffer.unmap();
        }

        if (this.gridStyleBuffer) {
            const c = Color.parse(ctx.theme.grid.major.color).toArray();
            device.queue.writeBuffer(this.gridStyleBuffer, 0, new Float32Array(c));
        }
        if (this.gridMinorStyleBuffer) {
            const c = Color.parse(ctx.theme.grid.minor.color).toArray();
            device.queue.writeBuffer(this.gridMinorStyleBuffer, 0, new Float32Array(c));
        }

        this.updateAxisLines(device, ctx, w, h);
    }

    // ─────────────────────────────────────────────
    //  Ticks
    // ─────────────────────────────────────────────

    initTicks(device: GPUDevice, ctx: AxisDecorationsContext, sampleCount: number): void {
        if (this.tickPipeline) return;
        if (!ctx.theme.ticks.major.visible && !ctx.theme.ticks.minor.visible) return;

        const module = device.createShaderModule({ code: gridWgsl }); // Same shader as grid

        const uniformLayout = createDebugBindGroupLayout(device, {
            label: 'Axis.Ticks.UniformLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
        }, 'Axis.Ticks.UniformLayout');

        this.tickStyleLayout = createDebugBindGroupLayout(device, {
            label: 'Axis.Ticks.StyleLayout',
            entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }]
        }, 'Axis.Ticks.StyleLayout');

        this.tickPipeline = createDebugRenderPipeline(device, {
            label: 'Axis.Ticks',
            layout: device.createPipelineLayout({ bindGroupLayouts: [uniformLayout, this.tickStyleLayout] }),
            vertex: {
                module,
                entryPoint: 'vs',
                buffers: [{
                    arrayStride: 8,
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                }]
            },
            fragment: {
                module,
                entryPoint: 'fs',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            primitive: { topology: 'triangle-list' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'always',
            },
            multisample: { count: sampleCount }
        }, 'Axis.Ticks');

        this.tickUniformBuffer = createDebugBuffer(device, {
            label: 'Axis.Ticks.UniformBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis.Ticks.UniformBuffer');

        this.tickUniformBindGroup = createDebugBindGroup(device, {
            label: 'Axis.Ticks.UniformBindGroup',
            layout: uniformLayout,
            entries: [{ binding: 0, resource: { buffer: this.tickUniformBuffer } }]
        }, 'Axis.Ticks.UniformBindGroup');

        this.majorTickStyleBuffer = createDebugBuffer(device, {
            label: 'Axis.Ticks.MajorStyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis.Ticks.MajorStyleBuffer');
        this.minorTickStyleBuffer = createDebugBuffer(device, {
            label: 'Axis.Ticks.MinorStyleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis.Ticks.MinorStyleBuffer');

        this.majorTickBindGroup = createDebugBindGroup(device, {
            label: 'Axis.Ticks.MajorBindGroup',
            layout: this.tickStyleLayout,
            entries: [{ binding: 0, resource: { buffer: this.majorTickStyleBuffer } }]
        }, 'Axis.Ticks.MajorBindGroup');
        this.minorTickBindGroup = createDebugBindGroup(device, {
            label: 'Axis.Ticks.MinorBindGroup',
            layout: this.tickStyleLayout,
            entries: [{ binding: 0, resource: { buffer: this.minorTickStyleBuffer } }]
        }, 'Axis.Ticks.MinorBindGroup');
    }

    updateTicks(device: GPUDevice, ctx: AxisDecorationsContext, w: number, h: number): void {
        if (!this.tickPipeline || !this.tickUniformBuffer || !this.tickUniformBindGroup) {
            this.majorTickVertexCount = 0;
            this.minorTickVertexCount = 0;
            return;
        }

        if (!ctx.theme.ticks.major.visible && !ctx.theme.ticks.minor.visible) {
            this.majorTickVertexCount = 0;
            this.minorTickVertexCount = 0;
            return;
        }

        device.queue.writeBuffer(this.tickUniformBuffer, 0, new Float32Array([w, h, 0, 0]));

        if (this.majorTickStyleBuffer) {
            const c = Color.parse(ctx.theme.ticks.major.color).toArray();
            device.queue.writeBuffer(this.majorTickStyleBuffer, 0, new Float32Array(c));
        }
        if (this.minorTickStyleBuffer) {
            const c = Color.parse(ctx.theme.ticks.minor.color).toArray();
            device.queue.writeBuffer(this.minorTickStyleBuffer, 0, new Float32Array(c));
        }

        const cx = Math.floor(ctx.viewport.x * w);
        const cy = Math.floor(ctx.viewport.y * h);
        const cw = Math.floor(ctx.viewport.w * w);
        const ch = Math.floor(ctx.viewport.h * h);

        const plotLeft = cx + ctx.margins.left;
        const plotRight = cx + cw - ctx.margins.right;
        const plotTop = cy + ctx.margins.top;
        const plotBottom = cy + ch - ctx.margins.bottom;
        const plotW = plotRight - plotLeft;
        const plotH = plotBottom - plotTop;

        if (plotW <= 0 || plotH <= 0) {
            this.majorTickVertexCount = 0;
            this.minorTickVertexCount = 0;
            return;
        }

        const majorVerts: number[] = [];
        const minorVerts: number[] = [];

        const pushRect = (verts: number[], x0: number, y0: number, x1: number, y1: number) => {
            const minX = Math.min(x0, x1);
            const maxX = Math.max(x0, x1);
            const minY = Math.min(y0, y1);
            const maxY = Math.max(y0, y1);
            verts.push(
                minX, minY,
                maxX, minY,
                minX, maxY,
                maxX, minY,
                maxX, maxY,
                minX, maxY
            );
        };

        const addVerticalTick = (verts: number[], x: number, y0: number, y1: number, width: number) => {
            const halfW = Math.max(0.5, width * 0.5);
            pushRect(verts, x - halfW, y0, x + halfW, y1);
        };

        const addHorizontalTick = (verts: number[], x0: number, x1: number, y: number, width: number) => {
            const halfW = Math.max(0.5, width * 0.5);
            pushRect(verts, x0, y - halfW, x1, y + halfW);
        };

        const xmin = ctx.limits.xmin.get();
        const xmax = ctx.limits.xmax.get();
        const ymin = ctx.limits.ymin.get();
        const ymax = ctx.limits.ymax.get();

        const tXmin = transformValue(xmin, ctx.xScale, ctx.xLinearThresh);
        const tXmax = transformValue(xmax, ctx.xScale, ctx.xLinearThresh);
        const tYmin = transformValue(ymin, ctx.yScale, ctx.yLinearThresh);
        const tYmax = transformValue(ymax, ctx.yScale, ctx.yLinearThresh);
        const xSpan = tXmax - tXmin;
        const ySpan = tYmax - tYmin;

        const mapX = (val: number) => {
            const tVal = transformValue(val, ctx.xScale, ctx.xLinearThresh);
            if (!isFinite(tVal) || !isFinite(xSpan) || xSpan === 0) return NaN;
            return plotLeft + ((tVal - tXmin) / xSpan) * plotW;
        };

        const mapY = (val: number) => {
            const tVal = transformValue(val, ctx.yScale, ctx.yLinearThresh);
            if (!isFinite(tVal) || !isFinite(ySpan) || ySpan === 0) return NaN;
            return plotBottom - ((tVal - tYmin) / ySpan) * plotH;
        };

        const majorTick = ctx.theme.ticks.major;
        const minorTick = ctx.theme.ticks.minor;

        const xTicks = generateTicks(xmin, xmax, {
            scale: ctx.xScale,
            linearThresh: ctx.xLinearThresh,
            pixelSpan: plotW,
            targetPx: 80,
            includeZero: true
        });
        const yTicks = generateTicks(ymin, ymax, {
            scale: ctx.yScale,
            linearThresh: ctx.yLinearThresh,
            pixelSpan: plotH,
            targetPx: 80,
            includeZero: true
        });

        if (majorTick.visible) {
            for (const x of xTicks.major) {
                const px = mapX(x);
                if (!isFinite(px)) continue;
                const [y0, y1] = this.resolveTickSpan(plotBottom, majorTick.length, majorTick.direction, true);
                addVerticalTick(majorVerts, px, y0, y1, majorTick.width);
            }
            for (const y of yTicks.major) {
                const py = mapY(y);
                if (!isFinite(py)) continue;
                const [x0, x1] = this.resolveTickSpan(plotLeft, majorTick.length, majorTick.direction, false);
                addHorizontalTick(majorVerts, x0, x1, py, majorTick.width);
            }
        }

        if (minorTick.visible) {
            for (const x of xTicks.minor) {
                const px = mapX(x);
                if (!isFinite(px)) continue;
                const [y0, y1] = this.resolveTickSpan(plotBottom, minorTick.length, minorTick.direction, true);
                addVerticalTick(minorVerts, px, y0, y1, minorTick.width);
            }
            for (const y of yTicks.minor) {
                const py = mapY(y);
                if (!isFinite(py)) continue;
                const [x0, x1] = this.resolveTickSpan(plotLeft, minorTick.length, minorTick.direction, false);
                addHorizontalTick(minorVerts, x0, x1, py, minorTick.width);
            }
        }

        // Secondary X ticks
        if (ctx.secondaryX.enabled) {
            const secLimits = ctx.model.getSecondaryLimits();
            const sxMin = secLimits.xmin;
            const sxMax = secLimits.xmax;
            const secXTicks = generateTicks(sxMin, sxMax, {
                scale: ctx.secondaryX.scale,
                linearThresh: ctx.secondaryX.linearThresh,
                pixelSpan: plotW,
                targetPx: 80,
                includeZero: true
            });

            const tSecMin = transformValue(sxMin, ctx.secondaryX.scale, ctx.secondaryX.linearThresh);
            const tSecMax = transformValue(sxMax, ctx.secondaryX.scale, ctx.secondaryX.linearThresh);
            const secSpan = tSecMax - tSecMin;
            const mapSecX = (val: number) => {
                const tVal = transformValue(val, ctx.secondaryX.scale, ctx.secondaryX.linearThresh);
                if (!isFinite(tVal) || !isFinite(secSpan) || secSpan === 0) return NaN;
                return plotLeft + ((tVal - tSecMin) / secSpan) * plotW;
            };

            if (majorTick.visible) {
                for (const x of secXTicks.major) {
                    const px = mapSecX(x);
                    if (!isFinite(px)) continue;
                    const [y0, y1] = this.resolveTickSpan(plotTop, majorTick.length, majorTick.direction, false);
                    addVerticalTick(majorVerts, px, y0, y1, majorTick.width);
                }
            }
            if (minorTick.visible) {
                for (const x of secXTicks.minor) {
                    const px = mapSecX(x);
                    if (!isFinite(px)) continue;
                    const [y0, y1] = this.resolveTickSpan(plotTop, minorTick.length, minorTick.direction, false);
                    addVerticalTick(minorVerts, px, y0, y1, minorTick.width);
                }
            }
        }

        // Secondary Y ticks
        if (ctx.secondaryY.enabled) {
            const secLimits = ctx.model.getSecondaryLimits();
            const syMin = secLimits.ymin;
            const syMax = secLimits.ymax;
            const secYTicks = generateTicks(syMin, syMax, {
                scale: ctx.secondaryY.scale,
                linearThresh: ctx.secondaryY.linearThresh,
                pixelSpan: plotH,
                targetPx: 80,
                includeZero: true
            });

            const tSecMin = transformValue(syMin, ctx.secondaryY.scale, ctx.secondaryY.linearThresh);
            const tSecMax = transformValue(syMax, ctx.secondaryY.scale, ctx.secondaryY.linearThresh);
            const secSpan = tSecMax - tSecMin;
            const mapSecY = (val: number) => {
                const tVal = transformValue(val, ctx.secondaryY.scale, ctx.secondaryY.linearThresh);
                if (!isFinite(tVal) || !isFinite(secSpan) || secSpan === 0) return NaN;
                return plotBottom - ((tVal - tSecMin) / secSpan) * plotH;
            };

            if (majorTick.visible) {
                for (const y of secYTicks.major) {
                    const py = mapSecY(y);
                    if (!isFinite(py)) continue;
                    const [x0, x1] = this.resolveTickSpan(plotRight, majorTick.length, majorTick.direction, true);
                    addHorizontalTick(majorVerts, x0, x1, py, majorTick.width);
                }
            }
            if (minorTick.visible) {
                for (const y of secYTicks.minor) {
                    const py = mapSecY(y);
                    if (!isFinite(py)) continue;
                    const [x0, x1] = this.resolveTickSpan(plotRight, minorTick.length, minorTick.direction, true);
                    addHorizontalTick(minorVerts, x0, x1, py, minorTick.width);
                }
            }
        }

        // Write buffers
        const majorData = new Float32Array(majorVerts);
        this.majorTickVertexCount = majorData.length / 2;
        if (this.majorTickBuffer) {
            this.majorTickBuffer.destroy();
            this.majorTickBuffer = undefined;
        }
        if (majorData.length > 0) {
            this.majorTickBuffer = createDebugBuffer(device, {
                label: 'Axis.Ticks.MajorBuffer',
                size: majorData.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                mappedAtCreation: true
            }, 'Axis.Ticks.MajorBuffer');
            new Float32Array(this.majorTickBuffer.getMappedRange()).set(majorData);
            this.majorTickBuffer.unmap();
        }

        const minorData = new Float32Array(minorVerts);
        this.minorTickVertexCount = minorData.length / 2;
        if (this.minorTickBuffer) {
            this.minorTickBuffer.destroy();
            this.minorTickBuffer = undefined;
        }
        if (minorData.length > 0) {
            this.minorTickBuffer = createDebugBuffer(device, {
                label: 'Axis.Ticks.MinorBuffer',
                size: minorData.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                mappedAtCreation: true
            }, 'Axis.Ticks.MinorBuffer');
            new Float32Array(this.minorTickBuffer.getMappedRange()).set(minorData);
            this.minorTickBuffer.unmap();
        }
    }

    // ─────────────────────────────────────────────
    //  Background
    // ─────────────────────────────────────────────

    initBackground(device: GPUDevice, sampleCount: number): void {
        if (this.bgPipeline) return;

        const module = device.createShaderModule({ code: backgroundWgsl });

        const bgLayout = createDebugBindGroupLayout(device, {
            label: 'Axis.Background.Layout',
            entries: [{
                binding: 0,
                visibility: GPUShaderStage.FRAGMENT,
                buffer: { type: 'uniform' }
            }]
        }, 'Axis.Background.Layout');

        this.bgPipeline = createDebugRenderPipeline(device, {
            label: 'Axis.Background',
            layout: device.createPipelineLayout({ bindGroupLayouts: [bgLayout] }),
            vertex: {
                module,
                entryPoint: 'vs',
                buffers: [{
                    arrayStride: 8,
                    attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }]
                }]
            },
            fragment: {
                module,
                entryPoint: 'fs',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat(),
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            primitive: { topology: 'triangle-strip' },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: false,
                depthCompare: 'always',
            },
            multisample: { count: sampleCount }
        }, 'Axis.Background');

        const data = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
        this.bgBuffer = createDebugBuffer(device, {
            label: 'Axis.Background.VertexBuffer',
            size: data.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            mappedAtCreation: true
        }, 'Axis.Background.VertexBuffer');
        new Float32Array(this.bgBuffer.getMappedRange()).set(data);
        this.bgBuffer.unmap();

        this.bgColorBuffer = createDebugBuffer(device, {
            label: 'Axis.Background.ColorBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        }, 'Axis.Background.ColorBuffer');

        this.bgBindGroup = createDebugBindGroup(device, {
            label: 'Axis.Background.BindGroup',
            layout: this.bgPipeline.getBindGroupLayout(0),
            entries: [{
                binding: 0,
                resource: { buffer: this.bgColorBuffer }
            }]
        }, 'Axis.Background.BindGroup');
    }

    updateBackground(device: GPUDevice, ctx: AxisDecorationsContext): void {
        if (ctx.backgroundVisible && this.bgColorBuffer) {
            const c = Color.parse(ctx.backgroundColor).toFloat32Array();
            device.queue.writeBuffer(this.bgColorBuffer, 0, c as any);
        }
    }

    // ─────────────────────────────────────────────
    //  Axis Lines
    // ─────────────────────────────────────────────

    updateAxisLines(device: GPUDevice, ctx: AxisDecorationsContext, w: number, h: number): void {
        this.initBorder(device, 1); // Ensure border pipeline is ready

        const plotW = Math.max(0, Math.floor(w * ctx.viewport.w) - ctx.margins.left - ctx.margins.right);
        const plotH = Math.max(0, Math.floor(h * ctx.viewport.h) - ctx.margins.top - ctx.margins.bottom);

        if (this.xAxisStyleBuffer) {
            const styleData = new Float32Array(16);
            styleData.set(Color.parse(ctx.theme.xAxis.color).toArray(), 0);
            styleData[4] = ctx.theme.xAxis.width;
            styleData[6] = plotW;
            styleData[7] = plotH;
            styleData.set([0, 0, 1, 0], 8);
            device.queue.writeBuffer(this.xAxisStyleBuffer, 0, styleData);
        }

        if (this.yAxisStyleBuffer) {
            const styleData = new Float32Array(16);
            styleData.set(Color.parse(ctx.theme.yAxis.color).toArray(), 0);
            styleData[4] = ctx.theme.yAxis.width;
            styleData[6] = plotW;
            styleData[7] = plotH;
            styleData.set([1, 0, 0, 0], 8);
            device.queue.writeBuffer(this.yAxisStyleBuffer, 0, styleData);
        }

        if (this.secXAxisStyleBuffer) {
            const styleData = new Float32Array(16);
            styleData.set(Color.parse(ctx.theme.xAxis.color).toArray(), 0);
            styleData[4] = ctx.theme.xAxis.width;
            styleData[6] = plotW;
            styleData[7] = plotH;
            styleData.set([0, 0, 0, 1], 8);
            device.queue.writeBuffer(this.secXAxisStyleBuffer, 0, styleData);
        }

        if (this.secYAxisStyleBuffer) {
            const styleData = new Float32Array(16);
            styleData.set(Color.parse(ctx.theme.yAxis.color).toArray(), 0);
            styleData[4] = ctx.theme.yAxis.width;
            styleData[6] = plotW;
            styleData[7] = plotH;
            styleData.set([0, 1, 0, 0], 8);
            device.queue.writeBuffer(this.secYAxisStyleBuffer, 0, styleData);
        }
    }

    // ─────────────────────────────────────────────
    //  Helpers
    // ─────────────────────────────────────────────

    resolveTickSpan(base: number, length: number, direction: 'in' | 'out' | 'center', outwardPositive: boolean): [number, number] {
        if (direction === 'center') {
            return [base - length * 0.5, base + length * 0.5];
        }
        const sign = direction === 'out' ? (outwardPositive ? 1 : -1) : (outwardPositive ? -1 : 1);
        return [base, base + sign * length];
    }

    buildCategoryTicks(categories: string[], min: number, max: number, pixelSpan: number, targetPx: number) {
        const positions = categories.map((_, i) => i);
        const visible = positions.filter(v => v >= min - 1e-6 && v <= max + 1e-6);
        const maxLabels = Math.max(1, Math.floor(pixelSpan / Math.max(1, targetPx)));
        const stride = Math.max(1, Math.ceil(visible.length / maxLabels));
        const major = visible.filter((_, i) => i % stride === 0);
        return { mode: 'linear' as const, major, minor: [], step: stride };
    }

    // ─────────────────────────────────────────────
    //  Lifecycle
    // ─────────────────────────────────────────────

    /** Initialize all decorations for the current frame. */
    initAndUpdate(device: GPUDevice, ctx: AxisDecorationsContext, w: number, h: number, sampleCount: number): void {
        this.initBorder(device, sampleCount);
        this.updateBorder(device, ctx, w, h);
        this.initGrid(device, ctx, sampleCount);
        this.updateGrid(device, ctx, w, h);
        this.initTicks(device, ctx, sampleCount);
        this.updateTicks(device, ctx, w, h);
        this.initBackground(device, sampleCount);
        this.updateBackground(device, ctx);
    }

    resetPipeline(): void {
        this.borderPipeline = undefined;
        this.gridPipeline = undefined;
        this.gridStyleLayout = undefined;
        this.gridStyleBuffer = undefined;
        this.gridBindGroup = undefined;
        this.gridMinorStyleBuffer = undefined;
        this.gridMinorBindGroup = undefined;
        this.gridUniformBuffer = undefined;
        this.gridUniformBindGroup = undefined;
        this.tickPipeline = undefined;
        this.tickUniformBuffer = undefined;
        this.tickUniformBindGroup = undefined;
        this.tickStyleLayout = undefined;
        this.majorTickStyleBuffer = undefined;
        this.minorTickStyleBuffer = undefined;
        this.majorTickBindGroup = undefined;
        this.minorTickBindGroup = undefined;
        this.bgPipeline = undefined;
    }

    // ─────────────────────────────────────────────
    //  Compile — produce DrawPackets for decorations
    // ─────────────────────────────────────────────

    compilePackets(
        ctx: AxisDecorationsContext,
        canvasWidth: number,
        canvasHeight: number,
        layerSort: (layerId: 'background' | 'grid' | 'data' | 'annotations' | 'text' | 'overlay', offset?: number) => number,
    ): DrawPacket[] {
        const packets: DrawPacket[] = [];

        const cx = Math.floor(ctx.viewport.x * canvasWidth);
        const cy = Math.floor(ctx.viewport.y * canvasHeight);
        const cw = Math.floor(ctx.viewport.w * canvasWidth);
        const ch = Math.floor(ctx.viewport.h * canvasHeight);
        const x = cx + ctx.margins.left;
        const y = cy + ctx.margins.top;
        const w = Math.max(0, cw - ctx.margins.left - ctx.margins.right);
        const h = Math.max(0, ch - ctx.margins.top - ctx.margins.bottom);

        // 1. Background
        if (ctx.backgroundVisible && this.bgPipeline && this.bgBindGroup && this.bgBuffer) {
            packets.push({
                pass: 'main',
                sortKey: layerSort('background'),
                viewport: { x: cx, y: cy, w: cw, h: ch },
                pipeline: this.bgPipeline,
                bindGroups: [this.bgBindGroup],
                vertexBuffers: [{ slot: 0, buffer: this.bgBuffer }],
                vertexCount: 4,
                instanceCount: 1
            });
        }

        // 2. Outer Border
        if (ctx.theme.outerBorder.visible && this.borderPipeline && this.outerBorderBindGroup && this.borderBuffer) {
            packets.push({
                pass: 'main',
                sortKey: layerSort('background', 1),
                viewport: { x: cx, y: cy, w: cw, h: ch },
                pipeline: this.borderPipeline,
                bindGroups: [this.outerBorderBindGroup],
                vertexBuffers: [{ slot: 0, buffer: this.borderBuffer }],
                vertexCount: 4,
                instanceCount: 1
            });
        }

        // 3. Grid
        const gridViewport = { x: 0, y: 0, w: canvasWidth, h: canvasHeight };
        const gridScissor = { x, y, w, h };

        if (this.gridPipeline && this.gridUniformBindGroup && this.gridMinorBindGroup && this.gridMinorBuffer && this.gridMinorVertexCount > 0) {
            packets.push({
                pass: 'main',
                sortKey: layerSort('grid', -1),
                viewport: gridViewport,
                scissor: gridScissor,
                pipeline: this.gridPipeline,
                bindGroups: [this.gridUniformBindGroup, this.gridMinorBindGroup],
                vertexBuffers: [{ slot: 0, buffer: this.gridMinorBuffer }],
                vertexCount: this.gridMinorVertexCount,
                instanceCount: 1
            });
        }

        if (this.gridPipeline && this.gridUniformBindGroup && this.gridBindGroup && this.gridBuffer && this.gridVertexCount > 0) {
            packets.push({
                pass: 'main',
                sortKey: layerSort('grid'),
                viewport: gridViewport,
                scissor: gridScissor,
                pipeline: this.gridPipeline,
                bindGroups: [this.gridUniformBindGroup, this.gridBindGroup],
                vertexBuffers: [{ slot: 0, buffer: this.gridBuffer }],
                vertexCount: this.gridVertexCount,
                instanceCount: 1
            });
        }

        // 4. Ticks (screen-space, above data)
        const tickSortBase = layerSort('overlay');
        const tickViewport = { x: 0, y: 0, w: canvasWidth, h: canvasHeight };
        const tickScissor = { x: cx, y: cy, w: cw, h: ch };

        if (this.tickPipeline && this.tickUniformBindGroup && this.minorTickBindGroup && this.minorTickBuffer && this.minorTickVertexCount > 0) {
            packets.push({
                pass: 'main',
                sortKey: tickSortBase - 2,
                viewport: tickViewport,
                scissor: tickScissor,
                pipeline: this.tickPipeline,
                bindGroups: [this.tickUniformBindGroup, this.minorTickBindGroup],
                vertexBuffers: [{ slot: 0, buffer: this.minorTickBuffer }],
                vertexCount: this.minorTickVertexCount,
                instanceCount: 1
            });
        }

        if (this.tickPipeline && this.tickUniformBindGroup && this.majorTickBindGroup && this.majorTickBuffer && this.majorTickVertexCount > 0) {
            packets.push({
                pass: 'main',
                sortKey: tickSortBase - 1,
                viewport: tickViewport,
                scissor: tickScissor,
                pipeline: this.tickPipeline,
                bindGroups: [this.tickUniformBindGroup, this.majorTickBindGroup],
                vertexBuffers: [{ slot: 0, buffer: this.majorTickBuffer }],
                vertexCount: this.majorTickVertexCount,
                instanceCount: 1
            });
        }

        // 5. Axis Lines
        const drawAxisLines = (bindGroup: GPUBindGroup | undefined, sortLayer: string) => {
            if (bindGroup && this.borderPipeline && this.borderBuffer) {
                packets.push({
                    pass: 'main',
                    sortKey: sortLayer === 'overlay' ? layerSort('overlay') : layerSort('data'),
                    viewport: { x, y, w, h },
                    pipeline: this.borderPipeline,
                    bindGroups: [bindGroup],
                    vertexBuffers: [{ slot: 0, buffer: this.borderBuffer }],
                    vertexCount: 4,
                    instanceCount: 1
                });
            }
        };

        if (ctx.theme.xAxis.visible) drawAxisLines(this.xAxisBindGroup, 'overlay');
        if (ctx.theme.yAxis.visible) drawAxisLines(this.yAxisBindGroup, 'overlay');
        if (ctx.secondaryX.enabled && ctx.theme.xAxis.visible) drawAxisLines(this.secXAxisBindGroup, 'overlay');
        if (ctx.secondaryY.enabled && ctx.theme.yAxis.visible) drawAxisLines(this.secYAxisBindGroup, 'overlay');

        // 6. Inner Border
        if (ctx.theme.innerBorder.visible && this.borderPipeline && this.innerBorderBindGroup && this.borderBuffer) {
            packets.push({
                pass: 'main',
                sortKey: layerSort('overlay', -1),
                viewport: { x, y, w, h },
                pipeline: this.borderPipeline,
                bindGroups: [this.innerBorderBindGroup],
                vertexBuffers: [{ slot: 0, buffer: this.borderBuffer }],
                vertexCount: 4,
                instanceCount: 1
            });
        }

        return packets;
    }

    // ─────────────────────────────────────────────
    //  Dispose
    // ─────────────────────────────────────────────

    dispose(): void {
        this.borderBuffer?.destroy();
        this.innerBorderStyleBuffer?.destroy();
        this.outerBorderStyleBuffer?.destroy();
        this.xAxisStyleBuffer?.destroy();
        this.yAxisStyleBuffer?.destroy();
        this.secXAxisStyleBuffer?.destroy();
        this.secYAxisStyleBuffer?.destroy();

        this.gridBuffer?.destroy();
        this.gridStyleBuffer?.destroy();
        this.gridMinorBuffer?.destroy();
        this.gridMinorStyleBuffer?.destroy();
        this.gridUniformBuffer?.destroy();

        this.bgColorBuffer?.destroy();

        this.tickUniformBuffer?.destroy();
        this.majorTickStyleBuffer?.destroy();
        this.minorTickStyleBuffer?.destroy();
        this.majorTickBuffer?.destroy();
        this.minorTickBuffer?.destroy();
    }
}
