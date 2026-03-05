/**
 * AxisModel - Pure state for an axis without any GPU dependencies
 * 
 * This is the "model" part of the model/compiler separation.
 * It holds all the state needed to describe an axis:
 * - Limits (xmin, xmax, ymin, ymax)
 * - Scale types (linear, log, symlog)
 * - Viewport and margins
 * - Theme configuration
 * - Secondary axis configuration
 * 
 * The AxisModel can be constructed and manipulated without a GPU device.
 */

import { Observable, computed } from '../reactive/observable';
import { type AxisTheme, defaultTheme, getGlobalTheme } from '../core/theme';
import { type Disposable } from '../core/disposable';
import { Color } from '../core/color';

// === Types ===

export type ScaleType = 'linear' | 'log' | 'symlog';

export interface AxisLimits {
    xmin: Observable<number>;
    xmax: Observable<number>;
    ymin: Observable<number>;
    ymax: Observable<number>;
}

export interface AxisScaling {
    xScale: ScaleType;
    yScale: ScaleType;
    xLinearThresh: number;
    yLinearThresh: number;
}

export interface AxisViewport {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface AxisMargins {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

export interface SecondaryAxisConfig {
    enabled: boolean;
    scale: ScaleType;
    linearThresh: number;
    label: string;
    mode: 'independent' | 'linked';
    forward?: (v: number) => number;
    inverse?: (v: number) => number;
}

export const defaultSecondaryAxisConfig: SecondaryAxisConfig = {
    enabled: false,
    scale: 'linear',
    linearThresh: 1.0,
    label: '',
    mode: 'independent',
};

export type DeepPartial<T> = {
    [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

export interface AxisModelOptions {
    viewport?: AxisViewport;
    margins?: Partial<AxisMargins>;
    backgroundColor?: number[] | string | Color;
    theme?: DeepPartial<AxisTheme>;
    title?: string;
    xTitle?: string;
    yTitle?: string;
    xScale?: ScaleType;
    yScale?: ScaleType;
    xLinearThresh?: number;
    yLinearThresh?: number;
    secondaryX?: Partial<SecondaryAxisConfig>;
    secondaryY?: Partial<SecondaryAxisConfig>;
    xCategories?: string[];
    yCategories?: string[];
    initialLimits?: {
        xmin?: number;
        xmax?: number;
        ymin?: number;
        ymax?: number;
    };
}

// === AxisModel Class ===

export class AxisModel implements Disposable {
    public readonly id: string = Math.random().toString(36).substring(2, 9);
    private disposed = false;

    // Titles
    public title = '';
    public xTitle = '';
    public yTitle = '';

    // Primary limits
    public limits: AxisLimits = {
        xmin: new Observable(0),
        xmax: new Observable(10),
        ymin: new Observable(0),
        ymax: new Observable(10),
    };

    // Secondary limits (for independent mode)
    public secondaryLimits: AxisLimits = {
        xmin: new Observable(0),
        xmax: new Observable(10),
        ymin: new Observable(0),
        ymax: new Observable(10),
    };

    // Viewport (0..1 relative to canvas)
    public viewport: AxisViewport = { x: 0, y: 0, w: 1, h: 1 };

    // Margins (pixels)
    public margins: AxisMargins = { left: 50, right: 10, top: 10, bottom: 30 };

    // Background
    private _backgroundColor: number[] = [1, 1, 1, 1];
    public get backgroundColor(): number[] { return this._backgroundColor; }
    public set backgroundColor(v: number[] | string | Color) {
        this._backgroundColor = Color.parse(v as any).toArray();
        this.backgroundVisible = true;
        this.styleVersion.set(this.styleVersion.get() + 1);
    }
    public backgroundVisible = false;

    // Scales
    public xScale: ScaleType = 'linear';
    public yScale: ScaleType = 'linear';
    public xLinearThresh: number = 1.0;
    public yLinearThresh: number = 1.0;

    // Secondary axes
    public secondaryX: SecondaryAxisConfig = { ...defaultSecondaryAxisConfig };
    public secondaryY: SecondaryAxisConfig = { ...defaultSecondaryAxisConfig };

    public xCategories: string[] | null = null;
    public yCategories: string[] | null = null;

    // Theme
    public theme: AxisTheme;

    // Style version - bumped when styles change (for invalidation)
    public styleVersion = new Observable(0);

    // Change callback
    public onLimitsChange?: () => void;

    // Dispose listeners
    private limitListeners: (() => void)[] = [];

    constructor(opts?: AxisModelOptions) {
        // Deep clone default theme
        this.theme = deepClone(defaultTheme);
        const globalTheme = getGlobalTheme();
        if (globalTheme && Object.keys(globalTheme).length > 0) {
            this.mergeTheme(this.theme, globalTheme);
        }

        if (opts?.viewport) this.viewport = opts.viewport;
        if (opts?.margins) this.margins = { ...this.margins, ...opts.margins };
        if (opts?.backgroundColor) {
            this.backgroundColor = opts.backgroundColor;
        }

        if (opts?.title !== undefined) this.title = opts.title;
        if (opts?.xTitle !== undefined) this.xTitle = opts.xTitle;
        if (opts?.yTitle !== undefined) this.yTitle = opts.yTitle;

        if (opts?.theme) {
            this.mergeTheme(this.theme, opts.theme);
        }

        if (opts?.xScale) this.xScale = opts.xScale;
        if (opts?.yScale) this.yScale = opts.yScale;
        if (opts?.xLinearThresh !== undefined) this.xLinearThresh = opts.xLinearThresh;
        if (opts?.yLinearThresh !== undefined) this.yLinearThresh = opts.yLinearThresh;

        if (opts?.secondaryX) {
            this.secondaryX = { ...defaultSecondaryAxisConfig, ...opts.secondaryX };
        }
        if (opts?.secondaryY) {
            this.secondaryY = { ...defaultSecondaryAxisConfig, ...opts.secondaryY };
        }

        if (opts?.xCategories) this.xCategories = opts.xCategories.slice();
        if (opts?.yCategories) this.yCategories = opts.yCategories.slice();

        if (opts?.initialLimits) {
            if (opts.initialLimits.xmin !== undefined) this.limits.xmin.set(opts.initialLimits.xmin);
            if (opts.initialLimits.xmax !== undefined) this.limits.xmax.set(opts.initialLimits.xmax);
            if (opts.initialLimits.ymin !== undefined) this.limits.ymin.set(opts.initialLimits.ymin);
            if (opts.initialLimits.ymax !== undefined) this.limits.ymax.set(opts.initialLimits.ymax);
        }

        // Set up reactive tracking
        this.setupReactiveTracking();
    }

    private setupReactiveTracking(): void {
        const c = computed(() => {
            // Track all limit changes
            this.limits.xmin.get();
            this.limits.xmax.get();
            this.limits.ymin.get();
            this.limits.ymax.get();
            this.secondaryLimits.xmin.get();
            this.secondaryLimits.xmax.get();
            this.secondaryLimits.ymin.get();
            this.secondaryLimits.ymax.get();

            // Trigger callback
            if (this.onLimitsChange) this.onLimitsChange();
        });

        // We need to dispose the computed as well
        this.limitListeners.push(() => c.dispose());
    }

    private mergeTheme(target: any, source: any): any {
        for (const key in source) {
            if (source[key] !== null && typeof source[key] === 'object' && !Array.isArray(source[key]) && key in target) {
                this.mergeTheme(target[key], source[key]);
            } else {
                target[key] = source[key];
            }
        }
        return target;
    }

    /**
     * Update options
     */
    setOptions(opts: Partial<AxisModelOptions>): void {
        if (opts.viewport) this.viewport = opts.viewport;
        if (opts.margins) this.margins = { ...this.margins, ...opts.margins };
        if (opts.backgroundColor) {
            this.backgroundColor = opts.backgroundColor;
        }
        if (opts.title !== undefined) this.title = opts.title;
        if (opts.xTitle !== undefined) this.xTitle = opts.xTitle;
        if (opts.yTitle !== undefined) this.yTitle = opts.yTitle;
        if (opts.theme) this.mergeTheme(this.theme, opts.theme);

        if (opts.xScale) this.xScale = opts.xScale;
        if (opts.yScale) this.yScale = opts.yScale;
        if (opts.xLinearThresh !== undefined) this.xLinearThresh = opts.xLinearThresh;
        if (opts.yLinearThresh !== undefined) this.yLinearThresh = opts.yLinearThresh;

        if (opts.secondaryX) {
            this.secondaryX = { ...this.secondaryX, ...opts.secondaryX };
        }
        if (opts.secondaryY) {
            this.secondaryY = { ...this.secondaryY, ...opts.secondaryY };
        }

        if (opts.xCategories !== undefined) this.xCategories = opts.xCategories ? opts.xCategories.slice() : null;
        if (opts.yCategories !== undefined) this.yCategories = opts.yCategories ? opts.yCategories.slice() : null;

        // Bump style version
        this.styleVersion.set(this.styleVersion.get() + 1);
    }

    /**
     * Get the plot area rect in pixel coordinates.
     * This is the area where plots are drawn (inside margins).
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

    /**
     * Get current limits as plain object (non-reactive)
     */
    getCurrentLimits(): { xmin: number; xmax: number; ymin: number; ymax: number } {
        return {
            xmin: this.limits.xmin.get(),
            xmax: this.limits.xmax.get(),
            ymin: this.limits.ymin.get(),
            ymax: this.limits.ymax.get()
        };
    }

    /**
     * Get current secondary limits as plain object (non-reactive)
     */
    getSecondaryLimits(): { xmin: number; xmax: number; ymin: number; ymax: number } {
        // If linked mode with transform functions, compute from primary
        const primary = this.getCurrentLimits();
        let sec = {
            xmin: this.secondaryLimits.xmin.get(),
            xmax: this.secondaryLimits.xmax.get(),
            ymin: this.secondaryLimits.ymin.get(),
            ymax: this.secondaryLimits.ymax.get()
        };

        if (this.secondaryX.enabled && this.secondaryX.mode === 'linked' && this.secondaryX.forward) {
            sec.xmin = this.secondaryX.forward(primary.xmin);
            sec.xmax = this.secondaryX.forward(primary.xmax);
        }
        if (this.secondaryY.enabled && this.secondaryY.mode === 'linked' && this.secondaryY.forward) {
            sec.ymin = this.secondaryY.forward(primary.ymin);
            sec.ymax = this.secondaryY.forward(primary.ymax);
        }

        return sec;
    }

    /**
     * Get scaling configuration as plain object
     */
    getScaling(): AxisScaling {
        return {
            xScale: this.xScale,
            yScale: this.yScale,
            xLinearThresh: this.xLinearThresh,
            yLinearThresh: this.yLinearThresh
        };
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        // Clean up computed listeners
        this.limitListeners.forEach(cleanup => cleanup());
        this.limitListeners = [];

        // Dispose observables
        this.limits.xmin.dispose();
        this.limits.xmax.dispose();
        this.limits.ymin.dispose();
        this.limits.ymax.dispose();

        this.secondaryLimits.xmin.dispose();
        this.secondaryLimits.xmax.dispose();
        this.secondaryLimits.ymin.dispose();
        this.secondaryLimits.ymax.dispose();

        this.styleVersion.dispose();
        this.onLimitsChange = undefined;
    }
}

// === Helper Functions ===

/**
 * Deep clone an object, properly handling typed arrays and functions.
 * Replaces JSON.parse(JSON.stringify()) which breaks these types.
 */
export function deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Float32Array) return new Float32Array(obj) as T;
    if (obj instanceof Int32Array) return new Int32Array(obj) as T;
    if (obj instanceof Uint8Array) return new Uint8Array(obj) as T;
    if (obj instanceof Uint32Array) return new Uint32Array(obj) as T;
    if (Array.isArray(obj)) return obj.map(deepClone) as T;

    const result: any = {};
    for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
            result[key] = deepClone((obj as any)[key]);
        }
    }
    return result;
}

/**
 * Transform a value according to scale type.
 * This is the CPU-side equivalent of the shader transform.
 */
export function transformValue(v: number, scaleType: ScaleType, thresh: number): number {
    if (scaleType === 'log') {
        return Math.log(Math.max(v, 1e-10));
    }
    if (scaleType === 'symlog') {
        return Math.sign(v) * Math.log(1 + Math.abs(v) / thresh);
    }
    return v; // linear
}
