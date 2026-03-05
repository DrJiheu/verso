/**
 * PlotModel - Base interface for plot data models
 * 
 * PlotModel is the "model" part of the model/compiler separation for plots.
 * It holds the data and options needed to describe a plot, without any GPU code.
 * 
 * Each plot type has its own model (LinesModel, ScatterModel, etc.)
 * that extends this base interface.
 */

import { Observable } from '../../reactive/observable';

// === Types ===

export type PlotKind =
    | 'lines'
    | 'scatter'
    | 'bars'
    | 'hist'
    | 'band'
    | 'heatmap'
    | 'contour'
    | 'contourf'
    | 'surface2d'
    | 'quiver'
    | 'streamplot'
    | 'errorbars'
    | 'step'
    | 'datashader'
    | 'image'
    | 'hexbin'
    | 'voronoiplot'
    | 'density1d'
    | 'density2d'
    | 'boxplot'
    | 'violin'
    | 'rug'
    | 'strip'
    | 'beeswarmLite'
    | 'candlestick'
    | 'stackedArea'
    | 'scatter3d'
    | 'line3d'
    | 'mesh3d'
    | 'meshinstances3d'
    | 'surface3d'
    | 'volume3d'
    | 'isosurface3d';

export interface PlotDataBase {
    x: Float32Array;
    y: Float32Array;
}

// === PlotModel Interface ===

/**
 * Base interface for all plot models
 */
export interface PlotModel<TData = PlotDataBase, TOpts = Record<string, unknown>> {
    /** Unique identifier */
    readonly id: string;

    /** Plot type identifier */
    readonly kind: PlotKind;

    /** Human-readable name */
    name: string;

    /** Plot data (reactive) */
    data: Observable<TData>;

    /** Plot options (reactive) */
    opts: Observable<TOpts>;

    /** Visibility */
    visible: Observable<boolean>;

    /** Z-index for ordering */
    zIndex: Observable<number>;

    /** Parent plot ID (for markers/overlays) */
    parentId?: string;

    /** Axis binding - which axes to use */
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

// === Concrete Models ===

export interface LinesData {
    x: Float32Array;
    y: Float32Array;
}

export interface LinesOpts {
    name?: string;
    color?: number[];
    width?: number;
    softAA?: boolean | 'analytic';
    opacity?: number;
    tooltipFormatter?: TooltipFormatter<LinesData>;
    visible?: boolean;
    zOrder?: number;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

export interface TooltipContext<TData = PlotDataBase> {
    x: number;
    y: number;
    index: number;
    name?: string;
    plot: PlotModel<TData, any>;
    data: TData;
}

export type TooltipFormatter<TData = PlotDataBase> = (ctx: TooltipContext<TData>) => string;

/**
 * LinesModel - Model for line plots
 */
export class LinesModel implements PlotModel<LinesData, LinesOpts> {
    readonly id = Math.random().toString(36).slice(2, 9);
    readonly kind: PlotKind = 'lines';

    name: string;
    data: Observable<LinesData>;
    opts: Observable<LinesOpts>;
    visible: Observable<boolean>;
    zIndex: Observable<number>;
    parentId?: string;
    xAxis: 'primary' | 'secondary' = 'primary';
    yAxis: 'primary' | 'secondary' = 'primary';

    constructor(
        x: Float32Array | Observable<Float32Array>,
        y: Float32Array | Observable<Float32Array>,
        options: LinesOpts = {}
    ) {
        this.name = options.name ?? 'Line Plot';

        // Wrap data in observable if not already
        const xData = x instanceof Observable ? x : new Observable(x);
        const yData = y instanceof Observable ? y : new Observable(y);

        // Create combined data observable
        this.data = new Observable({ x: xData.get(), y: yData.get() });

        // Subscribe to x/y changes
        xData.subscribe((newX) => {
            this.data.set({ x: newX, y: this.data.get().y });
        });
        yData.subscribe((newY) => {
            this.data.set({ x: this.data.get().x, y: newY });
        });

        this.opts = new Observable(options);
        this.visible = new Observable(options.visible ?? true);
        this.zIndex = new Observable(options.zOrder ?? 0);
        this.xAxis = options.xAxis ?? 'primary';
        this.yAxis = options.yAxis ?? 'primary';
    }

    setOptions(opts: Partial<LinesOpts>): void {
        this.opts.set({ ...this.opts.get(), ...opts });
        if (opts.visible !== undefined) this.visible.set(opts.visible);
        if (opts.zOrder !== undefined) this.zIndex.set(opts.zOrder);
        if (opts.xAxis) this.xAxis = opts.xAxis;
        if (opts.yAxis) this.yAxis = opts.yAxis;
    }
}

// === Scatter Model ===

export interface ScatterData {
    x: Float32Array;
    y: Float32Array;
    sizes?: Float32Array;
    colors?: Float32Array;
}

export interface ScatterOpts {
    name?: string;
    color?: number[] | Float32Array;
    size?: number | Float32Array;
    sizeScale?: number;
    shape?: 'circle' | 'square' | 'triangle';
    softAA?: boolean | 'analytic';
    visible?: boolean;
    zOrder?: number;
    opacity?: number;
    strokeColor?: number[];
    strokeWidth?: number;
    tooltipFormatter?: TooltipFormatter<ScatterData>;
    xAxis?: 'primary' | 'secondary';
    yAxis?: 'primary' | 'secondary';
}

/**
 * ScatterModel - Model for scatter plots
 */
export class ScatterModel implements PlotModel<ScatterData, ScatterOpts> {
    readonly id = Math.random().toString(36).slice(2, 9);
    readonly kind: PlotKind = 'scatter';

    name: string;
    data: Observable<ScatterData>;
    opts: Observable<ScatterOpts>;
    visible: Observable<boolean>;
    zIndex: Observable<number>;
    parentId?: string;
    xAxis: 'primary' | 'secondary' = 'primary';
    yAxis: 'primary' | 'secondary' = 'primary';

    constructor(
        x: Float32Array | Observable<Float32Array>,
        y: Float32Array | Observable<Float32Array>,
        options: ScatterOpts = {}
    ) {
        this.name = options.name ?? 'Scatter Plot';

        // Wrap data in observable if not already
        const xData = x instanceof Observable ? x : new Observable(x);
        const yData = y instanceof Observable ? y : new Observable(y);

        // Build initial data
        const initialData: ScatterData = {
            x: xData.get(),
            y: yData.get()
        };

        // Handle per-point sizes
        if (options.size instanceof Float32Array) {
            initialData.sizes = options.size;
        }

        // Handle per-point colors
        if (options.color instanceof Float32Array) {
            initialData.colors = options.color;
        }

        this.data = new Observable(initialData);

        // Subscribe to x/y changes
        xData.subscribe((newX) => {
            this.data.set({ ...this.data.get(), x: newX });
        });
        yData.subscribe((newY) => {
            this.data.set({ ...this.data.get(), y: newY });
        });

        this.opts = new Observable(options);
        this.visible = new Observable(options.visible ?? true);
        this.zIndex = new Observable(options.zOrder ?? 0);
        this.xAxis = options.xAxis ?? 'primary';
        this.yAxis = options.yAxis ?? 'primary';
    }

    setOptions(opts: Partial<ScatterOpts>): void {
        this.opts.set({ ...this.opts.get(), ...opts });
        if (opts.visible !== undefined) this.visible.set(opts.visible);
        if (opts.zOrder !== undefined) this.zIndex.set(opts.zOrder);
        if (opts.xAxis) this.xAxis = opts.xAxis;
        if (opts.yAxis) this.yAxis = opts.yAxis;

        // Handle per-point data updates
        if (opts.size instanceof Float32Array) {
            this.data.set({ ...this.data.get(), sizes: opts.size });
        }
        if (opts.color instanceof Float32Array) {
            this.data.set({ ...this.data.get(), colors: opts.color });
        }
    }
}
