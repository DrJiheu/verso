import { type Renderable } from '../core/renderer';
import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { mat4Ortho } from '../math/mat4';
import { createUniformBuffer } from '../core/resources';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer } from '../core/gpu_debug';
import { Color } from '../core/color';
import { AxisModel, type AxisModelOptions as AxisOptions } from './axis_model';
import type { AxisAnnotations } from '../ui/annotations';
import { Camera3D, type Camera3DOptions } from './camera3d';
import {
    Axis3DBoxPlot,
    defaultAxis3DBoxOptions,
    type Axis3DBounds,
    type Axis3DBoxOptions
} from '../plots/axis3d_box';
import { AxisDecorations, type AxisDecorationsContext } from './axis_decorations';
import { AxisPlotManager } from './axis_plot_manager';
export { type AxisOptions }; // Re-export for compatibility
export const INSET_SORT_BOOST = 250_000;

export class Axis implements Renderable, Compilable {
    // === AxisModel Delegation ===
    // This is the "model" part of the model/compiler separation.
    private _model: AxisModel;
    private disposed = false;
    private listeners: (() => void)[] = [];

    public get model(): AxisModel { return this._model; }

    // Id delegated to model
    public get id(): string { return this._model.id; }

    // State delegated to model
    public get limits() { return this._model.limits; }
    public get secondaryLimits() { return this._model.secondaryLimits; }
    public get viewport() { return this._model.viewport; }
    public set viewport(v) { this._model.viewport = v; }
    public get margins() { return this._model.margins; }
    public set margins(v) { this._model.margins = v; }
    public get backgroundColor(): number[] { return this._model.backgroundColor; }
    public set backgroundColor(v: number[] | string | Color) { this._model.backgroundColor = v; }
    public get backgroundVisible() { return this._model.backgroundVisible; }
    public set backgroundVisible(v) { this._model.backgroundVisible = v; }
    public get theme() { return this._model.theme; }
    public set theme(v) { this._model.theme = v; }
    public get styleVersion() { return this._model.styleVersion; }

    public get title() { return this._model.title; }
    public set title(v: string) { this._model.title = v; this._model.styleVersion.set(this._model.styleVersion.get() + 1); }
    public get xTitle() { return this._model.xTitle; }
    public set xTitle(v: string) { this._model.xTitle = v; this._model.styleVersion.set(this._model.styleVersion.get() + 1); }
    public get yTitle() { return this._model.yTitle; }
    public set yTitle(v: string) { this._model.yTitle = v; this._model.styleVersion.set(this._model.styleVersion.get() + 1); }

    // Scales delegated
    public get xScale() { return this._model.xScale; }
    public set xScale(v) { this._model.xScale = v; }
    public get yScale() { return this._model.yScale; }
    public set yScale(v) { this._model.yScale = v; }
    public get xLinearThresh() { return this._model.xLinearThresh; }
    public set xLinearThresh(v) { this._model.xLinearThresh = v; }
    public get yLinearThresh() { return this._model.yLinearThresh; }
    public set yLinearThresh(v) { this._model.yLinearThresh = v; }

    // Secondary config delegated
    public get secondaryX() { return this._model.secondaryX; }
    public set secondaryX(v) { this._model.secondaryX = v; }
    public get secondaryY() { return this._model.secondaryY; }
    public set secondaryY(v) { this._model.secondaryY = v; }

    public interactive: boolean = true;
    public parentAxis?: Axis;
    public figure?: any; // ToDo: Fix type

    // ── Plot Manager (delegated) ──
    private _plotManager = new AxisPlotManager();
    public get plots(): Renderable[] { return this._plotManager.plots; }
    public set plots(v: Renderable[]) { this._plotManager.plots = v; }

    private _annotations?: AxisAnnotations;
    public onAnnotationsChange?: (ann: AxisAnnotations | undefined) => void;

    public get annotations(): AxisAnnotations | undefined { return this._annotations; }
    public set annotations(v: AxisAnnotations | undefined) {
        this._annotations = v;
        if (this.onAnnotationsChange) this.onAnnotationsChange(v);
    }

    public onRequestRender?: () => void;

    public viewBindGroup?: GPUBindGroup;
    public viewBindGroupLayout?: GPUBindGroupLayout;
    public layoutID: number = 0;
    private _camera3D: Camera3D | null = null;
    private camera3DVersionUnsub: (() => void) | null = null;
    private axis3DBoxPlot: Axis3DBoxPlot | null = null;
    private axis3DBoxOptions: Axis3DBoxOptions = { ...defaultAxis3DBoxOptions };

    // GPU Resources - Primary Axes
    private transformBuffer?: GPUBuffer;
    private scaleBuffer?: GPUBuffer;

    // GPU Resources - Secondary Axes
    private secondaryTransformBuffer?: GPUBuffer;
    private secondaryScaleBuffer?: GPUBuffer;
    public secondaryViewBindGroup?: GPUBindGroup;

    // ── Decorations (delegated) ──
    private _decorations = new AxisDecorations();

    constructor(opts?: AxisOptions) {
        // Create internal AxisModel with options
        this._model = new AxisModel({
            viewport: opts?.viewport,
            margins: opts?.margins,
            backgroundColor: opts?.backgroundColor,
            theme: opts?.theme,
            xScale: opts?.xScale,
            yScale: opts?.yScale,
            xLinearThresh: opts?.xLinearThresh,
            yLinearThresh: opts?.yLinearThresh,
            secondaryX: opts?.secondaryX,
            secondaryY: opts?.secondaryY,
        });

        // Use Model's change notification
        this._model.onLimitsChange = () => {
            if (this.onRequestRender) this.onRequestRender();
        };

        // Ensure style version changes trigger render
        this.styleVersion.subscribe(() => {
            if (this.onRequestRender) this.onRequestRender();
        });
    }

    public setOpts(opts: AxisOptions) {
        this._model.setOptions(opts);
        if (this.onRequestRender) this.onRequestRender();
    }

    public get camera3D(): Camera3D | null {
        return this._camera3D;
    }

    public get is3D(): boolean {
        return this._camera3D !== null;
    }

    public get3DAxisBoxOptions(): Axis3DBoxOptions {
        return {
            ...this.axis3DBoxOptions
        };
    }

    public set3DAxisBoxOptions(options: Partial<Axis3DBoxOptions>): void {
        this.axis3DBoxOptions = {
            ...this.axis3DBoxOptions,
            ...options
        };
        this.axis3DBoxPlot?.setOptions(this.axis3DBoxOptions);
        this._model.styleVersion.set(this._model.styleVersion.get() + 1);
        if (this.onRequestRender) this.onRequestRender();
    }

    public get3DBounds(): Axis3DBounds | null {
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;
        let zmin = Infinity;
        let zmax = -Infinity;
        let found = false;
        for (const plot of this.plots) {
            if ((plot as any).internal) continue;
            const b = (plot as any).getBounds3D?.();
            if (!b) continue;
            found = true;
            xmin = Math.min(xmin, b.xmin);
            xmax = Math.max(xmax, b.xmax);
            ymin = Math.min(ymin, b.ymin);
            ymax = Math.max(ymax, b.ymax);
            zmin = Math.min(zmin, b.zmin);
            zmax = Math.max(zmax, b.zmax);
        }
        if (!found) return null;
        return { xmin, xmax, ymin, ymax, zmin, zmax };
    }

    private ensureAxis3DBoxPlot(): void {
        if (!this.axis3DBoxPlot) {
            this.axis3DBoxPlot = new Axis3DBoxPlot(this, this.axis3DBoxOptions);
            this.addPlot(this.axis3DBoxPlot as any);
        }
    }

    public set3DBoxVisible(visible: boolean): void {
        if (visible) {
            this.ensureAxis3DBoxPlot();
        } else if (this.axis3DBoxPlot) {
            const idx = this.plots.indexOf(this.axis3DBoxPlot as any);
            if (idx >= 0) this.plots.splice(idx, 1);
            this.axis3DBoxPlot.dispose();
            this.axis3DBoxPlot = null;
        }
    }

    public enable3D(options?: Partial<Camera3DOptions>): Camera3D {
        if (this._camera3D) {
            if (options) {
                if (options.projection) this._camera3D.projection = options.projection;
                if (options.distance !== undefined) this._camera3D.distance = options.distance;
                if (options.fovDeg !== undefined) this._camera3D.fovDeg = options.fovDeg;
                if (options.yaw !== undefined) this._camera3D.yaw = options.yaw;
                if (options.pitch !== undefined) this._camera3D.pitch = options.pitch;
                if (options.target) this._camera3D.target = options.target;
            }
            return this._camera3D;
        }

        const cam = new Camera3D(options);
        this._camera3D = cam;
        this.camera3DVersionUnsub?.();
        this.camera3DVersionUnsub = cam.version.subscribe(() => {
            if (this.onRequestRender) this.onRequestRender();
        });
        this.ensureAxis3DBoxPlot();
        return cam;
    }

    public disable3D(): void {
        this.camera3DVersionUnsub?.();
        this.camera3DVersionUnsub = null;
        this._camera3D = null;

        // Remove axis 3D box plot
        if (this.axis3DBoxPlot) {
            const idx = this.plots.indexOf(this.axis3DBoxPlot as any);
            if (idx >= 0) this.plots.splice(idx, 1);
            this.axis3DBoxPlot.dispose();
            this.axis3DBoxPlot = null;
        }

        if (this.onRequestRender) this.onRequestRender();
    }

    // Set categorical labels for an axis and optionally reset limits.
    public setCategories(axis: 'x' | 'y', categories: string[], options?: { setLimits?: boolean; padding?: number }): void {
        const list = [...categories];
        const setLimits = options?.setLimits ?? true;
        const pad = options?.padding ?? 0.5;

        if (axis === 'x') this._model.xCategories = list;
        else this._model.yCategories = list;

        if (setLimits) {
            const min = -pad;
            const max = list.length - 1 + pad;
            if (axis === 'x') {
                this.limits.xmin.set(min);
                this.limits.xmax.set(max);
            } else {
                this.limits.ymin.set(min);
                this.limits.ymax.set(max);
            }
        }
        this._model.styleVersion.set(this._model.styleVersion.get() + 1);
        if (this.onRequestRender) this.onRequestRender();
    }

    // ── Plot Management (delegated to AxisPlotManager) ──

    addPlot(plot: Renderable): void {
        this._plotManager.addPlot(plot, this.onRequestRender);
    }

    recalculateZOrder(): void {
        this._plotManager.recalculateZOrder();
    }

    movePlot(fromIndex: number, toIndex: number): void {
        this._plotManager.movePlot(fromIndex, toIndex, this.onRequestRender);
    }

    // Set the order of plots based on an array of IDs.
    // Items not in the IDs list will be placed at the end.
    setPlotsOrder(ids: string[]): void {
        this._plotManager.setPlotsOrder(ids, this.onRequestRender);
    }

    // Compute bounds across all visible plots and update limits
    autoscale(padding: number = 0.05): void {
        let xmin = Infinity;
        let xmax = -Infinity;
        let ymin = Infinity;
        let ymax = -Infinity;

        for (const plot of this.plots) {
            if ((plot as any).internal) continue;
            const bounds = (plot as any).getBounds?.();
            if (!bounds) continue;
            if (isFinite(bounds.xmin)) xmin = Math.min(xmin, bounds.xmin);
            if (isFinite(bounds.xmax)) xmax = Math.max(xmax, bounds.xmax);
            if (isFinite(bounds.ymin)) ymin = Math.min(ymin, bounds.ymin);
            if (isFinite(bounds.ymax)) ymax = Math.max(ymax, bounds.ymax);
        }

        if (!isFinite(xmin) || !isFinite(xmax)) { xmin = 0; xmax = 1; }
        if (!isFinite(ymin) || !isFinite(ymax)) { ymin = 0; ymax = 1; }

        const xRange = xmax - xmin || 1;
        const yRange = ymax - ymin || 1;
        xmin -= xRange * padding;
        xmax += xRange * padding;
        ymin -= yRange * padding;
        ymax += yRange * padding;

        this.limits.xmin.set(xmin);
        this.limits.xmax.set(xmax);
        this.limits.ymin.set(ymin);
        this.limits.ymax.set(ymax);
    }

    // ── GPU Resources ──

    getOrCreateResources(device: GPUDevice) {
        if (this.transformBuffer) return;

        // Transform layout
        this.viewBindGroupLayout = createDebugBindGroupLayout(device, {
            label: 'Axis.ViewBindGroupLayout',
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
            ]
        }, 'Axis.ViewBindGroupLayout');

        // Primary
        this.transformBuffer = createUniformBuffer(device, 64, 'Axis.TransformBuffer');
        this.scaleBuffer = createDebugBuffer(device, {
            label: 'Axis.ScaleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis.ScaleBuffer');

        this.viewBindGroup = createDebugBindGroup(device, {
            label: 'Axis.ViewBindGroup',
            layout: this.viewBindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: this.transformBuffer } },
                { binding: 1, resource: { buffer: this.scaleBuffer } },
            ]
        }, 'Axis.ViewBindGroup');

        // Secondary
        this.secondaryTransformBuffer = createUniformBuffer(device, 64, 'Axis.SecondaryTransformBuffer');
        this.secondaryScaleBuffer = createDebugBuffer(device, {
            label: 'Axis.SecondaryScaleBuffer',
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'Axis.SecondaryScaleBuffer');

        this.secondaryViewBindGroup = createDebugBindGroup(device, {
            label: 'Axis.SecondaryViewBindGroup',
            layout: this.viewBindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: this.secondaryTransformBuffer } },
                { binding: 1, resource: { buffer: this.secondaryScaleBuffer } },
            ]
        }, 'Axis.SecondaryViewBindGroup');
    }

    private currentSampleCount = 1;

    public update(device: GPUDevice, _w: number, _h: number, sampleCount: number = 1) {
        if (this.currentSampleCount !== sampleCount) {
            this.currentSampleCount = sampleCount;
            this._decorations.resetPipeline();
        }
        this.updateUniforms(device, _w, _h, sampleCount);
        for (const plot of this.plots) {
            if (plot.update) plot.update(device, _w, _h, sampleCount);
        }
    }

    updateUniforms(device: GPUDevice, w: number, h: number, sampleCount: number) {
        this.getOrCreateResources(device);

        // Delegate decoration init/update
        this._decorations.initAndUpdate(device, this._asDecorationsContext(), w, h, sampleCount);

        // Apply Log Transformation to Limits for Matrix
        let xmin = this.limits.xmin.get();
        let xmax = this.limits.xmax.get();
        let ymin = this.limits.ymin.get();
        let ymax = this.limits.ymax.get();

        const transformVal = (v: number, type: string, thresh: number) => {
            if (type === 'log') return Math.log(Math.max(v, 1e-10));
            if (type === 'symlog') {
                return Math.sign(v) * Math.log(1 + Math.abs(v) / thresh);
            }
            return v;
        };

        const t_xmin = transformVal(xmin, this.xScale, this.xLinearThresh);
        const t_xmax = transformVal(xmax, this.xScale, this.xLinearThresh);
        const t_ymin = transformVal(ymin, this.yScale, this.yLinearThresh);
        const t_ymax = transformVal(ymax, this.yScale, this.yLinearThresh);

        const m = mat4Ortho(
            t_xmin, t_xmax, t_ymin, t_ymax,
            -1, 1
        );

        device.queue.writeBuffer(this.transformBuffer!, 0, m as any);

        // Update Scale Uniforms
        // vec4: xType, yType, xThresh, yThresh
        const typeToId = (t: string) => t === 'log' ? 1 : (t === 'symlog' ? 2 : 0);
        const scaleData = new Float32Array([
            typeToId(this.xScale),
            typeToId(this.yScale),
            this.xLinearThresh,
            this.yLinearThresh
        ]);
        device.queue.writeBuffer(this.scaleBuffer!, 0, scaleData);

        // === Secondary Axis Uniforms ===
        let sec_xmin = this.secondaryLimits.xmin.get();
        let sec_xmax = this.secondaryLimits.xmax.get();
        let sec_ymin = this.secondaryLimits.ymin.get();
        let sec_ymax = this.secondaryLimits.ymax.get();

        if (this.secondaryX.enabled && this.secondaryX.mode === 'linked' && this.secondaryX.forward) {
            sec_xmin = this.secondaryX.forward(xmin);
            sec_xmax = this.secondaryX.forward(xmax);
        }
        if (this.secondaryY.enabled && this.secondaryY.mode === 'linked' && this.secondaryY.forward) {
            sec_ymin = this.secondaryY.forward(ymin);
            sec_ymax = this.secondaryY.forward(ymax);
        }

        const t_sec_xmin = transformVal(sec_xmin, this.secondaryX.scale, this.secondaryX.linearThresh);
        const t_sec_xmax = transformVal(sec_xmax, this.secondaryX.scale, this.secondaryX.linearThresh);
        const t_sec_ymin = transformVal(sec_ymin, this.secondaryY.scale, this.secondaryY.linearThresh);
        const t_sec_ymax = transformVal(sec_ymax, this.secondaryY.scale, this.secondaryY.linearThresh);

        const secM = mat4Ortho(
            t_sec_xmin, t_sec_xmax, t_sec_ymin, t_sec_ymax,
            -1, 1
        );
        device.queue.writeBuffer(this.secondaryTransformBuffer!, 0, secM as any);

        const secScaleData = new Float32Array([
            typeToId(this.secondaryX.scale),
            typeToId(this.secondaryY.scale),
            this.secondaryX.linearThresh,
            this.secondaryY.linearThresh
        ]);
        device.queue.writeBuffer(this.secondaryScaleBuffer!, 0, secScaleData);
    }

    public compile(ctx: CompileContext): DrawPacket[] {
        const packets: DrawPacket[] = [];
        this.update(ctx.device, ctx.width, ctx.height, ctx.sampleCount);

        const insetSortBoost = this.parentAxis ? INSET_SORT_BOOST : 0;
        const canvasWidth = ctx.width;
        const canvasHeight = ctx.height;

        const cx = Math.floor(this.viewport.x * canvasWidth);
        const cy = Math.floor(this.viewport.y * canvasHeight);
        const cw = Math.floor(this.viewport.w * canvasWidth);
        const ch = Math.floor(this.viewport.h * canvasHeight);

        const x = cx + this.margins.left;
        const y = cy + this.margins.top;
        const w = Math.max(0, cw - this.margins.left - this.margins.right);
        const h = Math.max(0, ch - this.margins.top - this.margins.bottom);

        const lm = this.annotations?.layerManager;
        const fallbackLayerSort = (layerId: 'background' | 'grid' | 'data' | 'annotations' | 'text' | 'overlay'): number => {
            const base: Record<'background' | 'grid' | 'data' | 'annotations' | 'text' | 'overlay', number> = {
                background: 0,
                grid: 50_000,
                data: 100_000,
                annotations: 200_000,
                text: 300_000,
                overlay: 400_000
            };
            return base[layerId];
        };
        const layerSort = (layerId: 'background' | 'grid' | 'data' | 'annotations' | 'text' | 'overlay', offset: number = 0): number => {
            if (lm) {
                return lm.getSortKeyForLayer(layerId) + offset;
            }
            return fallbackLayerSort(layerId) + offset;
        };

        // --- Decoration packets (background, borders, grid, ticks, axis lines) ---
        const decorationCtx = this._asDecorationsContext();
        const decoPackets = this._decorations.compilePackets(decorationCtx, canvasWidth, canvasHeight, layerSort);
        packets.push(...decoPackets);

        // --- Plots ---
        const renderedIds = new Set<string>();
        for (const plot of this.plots) {
            if (renderedIds.has(plot.id) || plot.parentId) continue;

            const plotPackets = (plot as any).compile(ctx);
            for (const p of plotPackets) {
                p.viewport = { x, y, w, h };
                p.scissor = { x, y, w, h };
                packets.push(p);
            }
            renderedIds.add(plot.id);

            // Children
            for (const child of this.plots) {
                if (child.parentId === plot.id && !renderedIds.has(child.id)) {
                    const childPackets = (child as any).compile(ctx);
                    for (const cp of childPackets) {
                        cp.viewport = { x, y, w, h };
                        cp.scissor = { x, y, w, h };
                        packets.push(cp);
                    }
                    renderedIds.add(child.id);
                }
            }
        }

        if (insetSortBoost !== 0) {
            for (const packet of packets) {
                packet.sortKey += insetSortBoost;
            }
        }

        return packets;
    }

    render(_pass: GPURenderPassEncoder, _canvasWidth: number, _canvasHeight: number) {
        // Legacy render - Figure now uses compile()
        // No-op to avoid confusion and performance hits
    }

    public resetPipeline() {
        this._decorations.resetPipeline();
    }

    // Helper for plots to get the axis transform layout
    getBindGroupLayout(): GPUBindGroupLayout | undefined {
        return this.viewBindGroupLayout;
    }

    /**
     * Get the appropriate view bind group for a plot based on its axis binding.
     * @param xAxis 'primary' or 'secondary' - which X axis to use
     * @param yAxis 'primary' or 'secondary' - which Y axis to use
     * @returns The appropriate GPUBindGroup (primary or secondary)
     */
    getViewBindGroupFor(xAxis: 'primary' | 'secondary' = 'primary', yAxis: 'primary' | 'secondary' = 'primary'): GPUBindGroup | undefined {
        if (xAxis === 'secondary' || yAxis === 'secondary') {
            return this.secondaryViewBindGroup;
        }
        return this.viewBindGroup;
    }

    /**
     * Get the plot area rect in pixel coordinates.
     * This is the area where plots are drawn (inside margins).
     * Useful for scissor clipping in DrawPacket-based rendering.
     */
    getPlotAreaRect(canvasWidth: number, canvasHeight: number): { x: number; y: number; w: number; h: number } {
        const cx = Math.floor(this.viewport.x * canvasWidth);
        const cy = Math.floor(this.viewport.y * canvasHeight);
        const cw = Math.floor(this.viewport.w * canvasWidth);
        const ch = Math.floor(this.viewport.h * canvasHeight);

        return {
            x: cx + this.margins.left,
            y: cy + this.margins.top,
            w: Math.max(0, cw - this.margins.left - this.margins.right),
            h: Math.max(0, ch - this.margins.top - this.margins.bottom)
        };
    }

    /**
     * Get the full axis area rect in pixel coordinates.
     * This is the entire axis container (including margins).
     */
    getAxisAreaRect(canvasWidth: number, canvasHeight: number): { x: number; y: number; w: number; h: number } {
        return {
            x: Math.floor(this.viewport.x * canvasWidth),
            y: Math.floor(this.viewport.y * canvasHeight),
            w: Math.floor(this.viewport.w * canvasWidth),
            h: Math.floor(this.viewport.h * canvasHeight)
        };
    }

    /** Build the read-only context object for AxisDecorations. */
    private _asDecorationsContext(): AxisDecorationsContext {
        return {
            viewport: this.viewport,
            margins: this.margins,
            theme: this.theme,
            limits: this.limits,
            xScale: this.xScale,
            yScale: this.yScale,
            xLinearThresh: this.xLinearThresh,
            yLinearThresh: this.yLinearThresh,
            secondaryX: this.secondaryX,
            secondaryY: this.secondaryY,
            model: this._model,
            backgroundVisible: this.backgroundVisible,
            backgroundColor: this.backgroundColor,
        };
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.camera3DVersionUnsub?.();
        this.camera3DVersionUnsub = null;
        this._camera3D = null;

        // Cleanup plots
        this.plots.forEach(p => {
            if (p.dispose) p.dispose();
        });
        this._plotManager.plots = [];

        // Cleanup annotations
        if (this._annotations) {
            this._annotations.dispose();
        }
        this._annotations = undefined;
        this.onAnnotationsChange = undefined;

        // Cleanup Listeners
        this.listeners.forEach(unsub => unsub());
        this.listeners = [];

        // Cleanup Model
        this._model.dispose();

        // Cleanup GPU Resources
        this.transformBuffer?.destroy();
        this.scaleBuffer?.destroy();
        this.secondaryTransformBuffer?.destroy();
        this.secondaryScaleBuffer?.destroy();

        // Cleanup decorations
        this._decorations.dispose();

        // Clear refs
        this.transformBuffer = undefined;
        this.scaleBuffer = undefined;
        this.viewBindGroup = undefined;
        this.onRequestRender = undefined;
    }

    isDisposed(): boolean {
        return this.disposed;
    }
}
