import { Figure } from './scene/figure';
import { Axis } from './scene/axis';
import { AxisBuilder } from './builder/axis_builder';
import { setPerformanceConfig, type PerformanceConfig } from './core/config';
import { type AnimationOptions, AnimationController } from './core/animation';
import { setGlobalTheme, setGlobalThemePreset, type AxisTheme, type ThemePresetName } from './core/theme';
import { computeSubplotViewports, type SubplotLayoutOptions } from './layout/subplots';
import type { Camera3DOptions } from './scene/camera3d';

interface SubplotContext {
    rows: number;
    cols: number;
    axes: AxisBuilder[];
}

export interface SubplotCreateOptions extends SubplotLayoutOptions {
    axisMargins?: {
        left?: number;
        right?: number;
        top?: number;
        bottom?: number;
    };
    linkX?: boolean;
    linkY?: boolean;
    configure?: (builder: AxisBuilder, row: number, col: number, index: number) => void;
}

export interface SuperTitleOptions {
    align?: 'left' | 'center' | 'right';
    topPx?: number;
    className?: string;
}

export type SubplotTitleFormatter = (row: number, col: number, index: number) => string;
export type Theme3DPresetName = 'publication3d' | 'presentation3d' | 'minimal3d';

export interface DiagnosticReferenceBand {
    axisIndex?: number;
    axis?: 'x' | 'y';
    min: number;
    max: number;
    label?: string;
    color?: string;
    opacity?: number;
    edgeColor?: string;
    edgeWidth?: number;
}

export interface DiagnosticsOverlayOptions {
    preset?: 'off' | 'publication' | 'explore';
    crosshair?: boolean;
    tooltip?: boolean;
    selection?: boolean;
    sliceMode?: 'none' | 'x' | 'y';
    referenceBands?: DiagnosticReferenceBand[];
}

export class Chart {
    private fig: Figure;
    private axes: AxisBuilder[] = [];
    private subplotContext: SubplotContext | null = null;
    private superTitleEl: HTMLDivElement | null = null;
    private diagnosticBandIds: Map<Axis, string[]> = new Map();

    private constructor(fig: Figure) {
        this.fig = fig;
    }

    /**
     * Create a new Chart instance attached to a DOM container.
     * Automatically creates a canvas element if the container is empty.
     * @param containerId The ID of the HTML container element.
     */
    public static async create(containerId: string): Promise<Chart> {
        const container = document.getElementById(containerId);
        if (container && !(container instanceof HTMLCanvasElement) && !container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        const fig = new Figure(containerId);
        await fig.ready();
        return new Chart(fig);
    }

    /**
     * Add an Axis to the chart and configure it via a builder.
     * @param config Optional callback to configure the axis using AxisBuilder.
     */
    public addAxis(config?: (builder: AxisBuilder) => void): this {
        this.subplotContext = null;
        const ax = new Axis();
        this.fig.addAxis(ax);

        const builder = new AxisBuilder(ax);
        this.axes.push(builder);

        if (config) {
            config(builder);
        }
        return this;
    }

    /**
     * Configure global performance settings.
     */
    public performance(opts: Partial<PerformanceConfig>): this {
        setPerformanceConfig(opts);
        this.fig.requestRender();
        return this;
    }

    /**
     * Get the underlying Figure instance.
     */
    public get figure(): Figure {
        return this.fig;
    }

    /**
     * Access the animation controller for timeline control.
     */
    public get animation(): AnimationController {
        return this.fig.animation;
    }

    /**
     * Start an animation with timeline control.
     */
    public animate(options: AnimationOptions): AnimationController {
        this.fig.animation.play(options);
        return this.fig.animation;
    }

    /**
     * Get the first AxisBuilder (convenience for single-axis charts).
     */
    public get axis(): AxisBuilder | undefined {
        return this.axes[0];
    }

    /**
     * Link X limits across provided axes (or all axes if none provided).
     */
    public linkX(...axes: AxisBuilder[]): this {
        const targets = axes.length ? axes : this.axes;
        this.fig.linkX(targets.map(a => a.instance));
        return this;
    }

    /**
     * Link Y limits across provided axes (or all axes if none provided).
     */
    public linkY(...axes: AxisBuilder[]): this {
        const targets = axes.length ? axes : this.axes;
        this.fig.linkY(targets.map(a => a.instance));
        return this;
    }

    /**
     * Link X and/or Y limits across provided axes (or all axes if none provided).
     */
    public linkAxes(opts: { x?: boolean; y?: boolean }, ...axes: AxisBuilder[]): this {
        const targets = axes.length ? axes : this.axes;
        this.fig.linkAxes(targets.map(a => a.instance), opts);
        return this;
    }

    /**
     * Apply the current global theme to all axes in this chart.
     */
    public applyGlobalTheme(): this {
        this.fig.applyGlobalTheme();
        return this;
    }

    /**
     * Set and apply a global theme object to this chart.
     */
    public setTheme(theme: Partial<AxisTheme>): this {
        setGlobalTheme(theme);
        this.fig.applyGlobalTheme();
        return this;
    }

    /**
     * Apply a built-in theme preset to this chart.
     */
    public themePreset(name: ThemePresetName): this {
        setGlobalThemePreset(name);
        this.fig.applyGlobalTheme();
        return this;
    }

    /**
     * Apply a 3D-oriented preset (grid/depth-cue/label-scale defaults) across 3D axes.
     */
    public themePreset3D(name: Theme3DPresetName): this {
        const presets: Record<Theme3DPresetName, {
            gridVisible: boolean;
            gridOpacity: number;
            labelScale: number;
            meshOpacity: number;
            wireAlpha: number;
            pointLightIntensity: number;
        }> = {
            publication3d: {
                gridVisible: true,
                gridOpacity: 0.18,
                labelScale: 1.0,
                meshOpacity: 0.82,
                wireAlpha: 0.45,
                pointLightIntensity: 0.7
            },
            presentation3d: {
                gridVisible: true,
                gridOpacity: 0.28,
                labelScale: 1.2,
                meshOpacity: 0.9,
                wireAlpha: 0.55,
                pointLightIntensity: 1.2
            },
            minimal3d: {
                gridVisible: false,
                gridOpacity: 0.0,
                labelScale: 0.9,
                meshOpacity: 0.76,
                wireAlpha: 0.24,
                pointLightIntensity: 0.35
            }
        };
        const preset = presets[name];
        for (const builder of this.axes) {
            const axis = builder.instance;
            if (!axis.camera3D) continue;

            const baseLabelSize = 11;
            const labelSize = Math.max(8, Math.round(baseLabelSize * preset.labelScale));
            axis.setOpts({
                theme: {
                    grid: {
                        major: { visible: preset.gridVisible, color: `rgba(120, 120, 120, ${preset.gridOpacity})` },
                        minor: { visible: false, color: 'rgba(120, 120, 120, 0)' }
                    },
                    labels: { fontSize: labelSize, visible: true },
                    xLabels: { fontSize: labelSize, visible: true },
                    yLabels: { fontSize: labelSize, visible: true }
                }
            });

            for (const plot of axis.plots as Array<{ type?: string; setOpts?: (opts: Record<string, unknown>) => void; opts?: Record<string, unknown> }>) {
                if (typeof plot.setOpts !== 'function') continue;
                if (plot.type === 'mesh3d' || plot.type === 'surface3d') {
                    const wireColor = plot.opts?.wireColor;
                    if (Array.isArray(wireColor) && wireColor.length >= 3) {
                        plot.setOpts({
                            opacity: preset.meshOpacity,
                            wireColor: [wireColor[0], wireColor[1], wireColor[2], preset.wireAlpha],
                            pointLightIntensity: preset.pointLightIntensity
                        });
                    } else {
                        plot.setOpts({
                            opacity: preset.meshOpacity,
                            pointLightIntensity: preset.pointLightIntensity
                        });
                    }
                } else if (plot.type === 'scatter3d') {
                    plot.setOpts({ sizeScale: name === 'presentation3d' ? 1.2 : 1.0 });
                } else if (plot.type === 'line3d') {
                    plot.setOpts({ opacity: name === 'minimal3d' ? 0.8 : 1.0 });
                }
            }
        }
        return this;
    }

    /**
     * Create a subplot grid and return the AxisBuilder list in row-major order.
     */
    public subplots(rows: number, cols: number, options: SubplotCreateOptions = {}): AxisBuilder[] {
        const viewports = computeSubplotViewports(rows, cols, options);
        const created: AxisBuilder[] = [];
        const margins = {
            left: options.axisMargins?.left ?? 56,
            right: options.axisMargins?.right ?? 18,
            top: options.axisMargins?.top ?? 22,
            bottom: options.axisMargins?.bottom ?? 44
        };

        for (const viewport of viewports) {
            const ax = new Axis({
                viewport: { x: viewport.x, y: viewport.y, w: viewport.w, h: viewport.h },
                margins
            });
            this.fig.addAxis(ax);
            const builder = new AxisBuilder(ax);
            this.axes.push(builder);
            created.push(builder);
            options.configure?.(builder, viewport.row, viewport.col, viewport.index);
        }

        if (created.length > 1 && (options.linkX || options.linkY)) {
            this.fig.linkAxes(
                created.map((b) => b.instance),
                { x: options.linkX ?? false, y: options.linkY ?? false }
            );
        }

        this.subplotContext = { rows, cols, axes: created };
        return created;
    }

    /**
     * Set a figure-level title above all subplots.
     */
    public superTitle(text: string, options: SuperTitleOptions = {}): this {
        const parent = this.fig.canvas.parentElement;
        if (!parent) return this;

        if (!text.trim()) {
            this.superTitleEl?.remove();
            this.superTitleEl = null;
            return this;
        }

        if (!this.superTitleEl) {
            const el = document.createElement('div');
            el.style.position = 'absolute';
            el.style.pointerEvents = 'none';
            el.style.fontFamily = 'system-ui, sans-serif';
            el.style.fontSize = '16px';
            el.style.fontWeight = '600';
            el.style.color = '#111';
            el.style.zIndex = '1007';
            this.superTitleEl = el;
            const parentStyle = window.getComputedStyle(parent);
            if (parentStyle.position === 'static') {
                parent.style.position = 'relative';
            }
            parent.appendChild(el);
        }

        const align = options.align ?? 'center';
        const topPx = options.topPx ?? 8;
        const el = this.superTitleEl;
        el.className = options.className ?? '';
        el.textContent = text;
        el.style.top = `${topPx}px`;
        el.style.left = '';
        el.style.right = '';
        el.style.transform = '';
        el.style.textAlign = align;

        if (align === 'left') {
            el.style.left = '16px';
        } else if (align === 'right') {
            el.style.right = '16px';
        } else {
            el.style.left = '50%';
            el.style.transform = 'translateX(-50%)';
        }

        return this;
    }

    /**
     * Apply shared axis labels in subplot mode.
     * X label is shown on the bottom row, Y label on the left column.
     */
    public sharedAxisLabels(labels: { x?: string; y?: string }): this {
        if (!this.subplotContext) {
            if (this.axes.length > 0) {
                if (labels.x !== undefined) this.axes[0].xLabel(labels.x);
                if (labels.y !== undefined) this.axes[0].yLabel(labels.y);
            }
            return this;
        }

        const { rows, cols, axes } = this.subplotContext;
        for (let i = 0; i < axes.length; i++) {
            const row = Math.floor(i / cols);
            const col = i % cols;
            if (labels.x !== undefined) axes[i].xLabel(row === rows - 1 ? labels.x : '');
            if (labels.y !== undefined) axes[i].yLabel(col === 0 ? labels.y : '');
        }
        return this;
    }

    /**
     * Add a 3D axis with camera controls enabled.
     */
    public addAxis3D(config?: (builder: AxisBuilder) => void, cameraOptions?: Camera3DOptions): this {
        this.subplotContext = null;
        const ax = new Axis();
        ax.enable3D(cameraOptions);
        this.fig.addAxis(ax);
        const builder = new AxisBuilder(ax);
        this.axes.push(builder);
        if (config) {
            config(builder);
        }
        return this;
    }

    /**
     * Set subplot titles from list or formatter in row-major order.
     */
    public subplotTitles(titles: string[] | SubplotTitleFormatter): this {
        if (!this.subplotContext) return this;
        const { cols, axes } = this.subplotContext;
        for (let i = 0; i < axes.length; i++) {
            const row = Math.floor(i / cols);
            const col = i % cols;
            const title = Array.isArray(titles) ? (titles[i] ?? '') : titles(row, col, i);
            axes[i].title(title);
        }
        return this;
    }

    /**
     * Apply diagnostics overlay defaults for publication/review workflows.
     * Presets:
     * - off: disables diagnostics overlays.
     * - publication: crosshair + tooltip + x-slice defaults.
     * - explore: crosshair + tooltip + selection, no active slice.
     */
    public diagnostics(options: DiagnosticsOverlayOptions = {}): this {
        const preset = options.preset ?? 'publication';
        const defaults: Record<'off' | 'publication' | 'explore', { crosshair: boolean; tooltip: boolean; selection: boolean; sliceMode: 'none' | 'x' | 'y' }> = {
            off: { crosshair: false, tooltip: false, selection: false, sliceMode: 'none' },
            publication: { crosshair: true, tooltip: true, selection: false, sliceMode: 'x' },
            explore: { crosshair: true, tooltip: true, selection: true, sliceMode: 'none' }
        };
        const base = defaults[preset];
        const resolved = {
            crosshair: options.crosshair ?? base.crosshair,
            tooltip: options.tooltip ?? base.tooltip,
            selection: options.selection ?? base.selection,
            sliceMode: options.sliceMode ?? base.sliceMode
        };

        const interaction = this.fig.interaction as any;
        if (interaction?.setCrosshairEnabled) {
            interaction.setCrosshairEnabled(resolved.crosshair);
        }
        if (interaction?.setTooltipEnabled) {
            interaction.setTooltipEnabled(resolved.tooltip);
        }
        if (interaction?.setSelectionEnabled) {
            interaction.setSelectionEnabled(resolved.selection);
        }
        if (interaction?.setSliceMode) {
            interaction.setSliceMode(resolved.sliceMode);
        }

        this.applyDiagnosticReferenceBands(options.referenceBands ?? []);
        return this;
    }

    private applyDiagnosticReferenceBands(referenceBands: DiagnosticReferenceBand[]): void {
        this.clearDiagnosticReferenceBands();
        if (referenceBands.length === 0) return;

        for (const band of referenceBands) {
            const axisIndex = Math.max(0, Math.floor(band.axisIndex ?? 0));
            const builder = this.axes[axisIndex];
            if (!builder) continue;

            const ann = builder.instance.annotations;
            if (!ann || typeof ann.addBand !== 'function') continue;

            const id = ann.addBand({
                axis: band.axis ?? 'y',
                min: band.min,
                max: band.max,
                label: band.label,
                color: band.color ?? '#0ea5e9',
                opacity: band.opacity ?? 0.14,
                edgeColor: band.edgeColor ?? '#0284c7',
                edgeWidth: band.edgeWidth ?? 1,
                layer: 'back'
            });

            const list = this.diagnosticBandIds.get(builder.instance) ?? [];
            list.push(id);
            this.diagnosticBandIds.set(builder.instance, list);
        }
    }

    private clearDiagnosticReferenceBands(): void {
        for (const [axis, ids] of this.diagnosticBandIds.entries()) {
            const ann = axis.annotations;
            if (!ann || typeof ann.removeAnnotation !== 'function') continue;
            for (const id of ids) {
                ann.removeAnnotation(id);
            }
        }
        this.diagnosticBandIds.clear();
    }

    /**
     * Dispose the chart and release all GPU/UI resources.
     */
    public dispose(): void {
        this.clearDiagnosticReferenceBands();
        this.superTitleEl?.remove();
        this.superTitleEl = null;
        this.subplotContext = null;
        this.fig.dispose();
        this.axes = [];
    }
}
