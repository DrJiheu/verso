import { Axis } from '../scene/axis';
import { ScatterPlot } from '../plots/scatter';
import { LinePlot } from '../plots/lines';
import { Observable } from '../reactive/observable';
import { Color } from '../core/color';

export type SelectionRegion =
    | { type: 'rect'; xmin: number; xmax: number; ymin: number; ymax: number }
    | { type: 'lasso'; polygon: { x: number; y: number }[] };

export interface SelectionEntry {
    plotId: string;
    plotType: 'scatter' | 'line';
    indices: number[];
    count: number;
}

export interface SelectionSummary {
    axisId: string;
    region: SelectionRegion;
    entries: SelectionEntry[];
    timestamp: number;
}

interface SelectionOverlay {
    axis: Axis;
    plotId: string;
    overlay: ScatterPlot;
    xObs: Observable<Float32Array>;
    yObs: Observable<Float32Array>;
}

export interface SelectionStyle {
    color?: string | number[];
    size?: number;
    sizeScale?: number;
    opacity?: number;
}

const DEFAULT_STYLE: Required<SelectionStyle> = {
    color: '#ffb703',
    size: 6,
    sizeScale: 1.2,
    opacity: 1
};

export class SelectionManager {
    private overlays = new Map<string, SelectionOverlay>();
    private lastSummary: SelectionSummary | null = null;
    private style: Required<SelectionStyle>;

    public onSelection?: (summary: SelectionSummary) => void;

    constructor(style?: SelectionStyle) {
        this.style = { ...DEFAULT_STYLE, ...(style || {}) };
    }

    setStyle(style: SelectionStyle) {
        this.style = { ...this.style, ...style };
    }

    getSelection(): SelectionSummary | null {
        return this.lastSummary;
    }

    clear(axis?: Axis) {
        for (const [key, overlay] of this.overlays.entries()) {
            if (axis && overlay.axis !== axis) continue;
            overlay.overlay.setOpts({ visible: false });
            overlay.xObs.set(new Float32Array(0));
            overlay.yObs.set(new Float32Array(0));
            if (!axis) this.overlays.delete(key);
        }
        if (!axis) {
            this.lastSummary = null;
        }
    }

    applySelection(
        axis: Axis,
        region: SelectionRegion,
        results: Array<{ plot: ScatterPlot | LinePlot; indices: number[] }>
    ): SelectionSummary {
        const entries: SelectionEntry[] = [];

        for (const result of results) {
            const plot = result.plot;
            const indices = result.indices;
            if (indices.length === 0) {
                this.updateOverlay(axis, plot, new Float32Array(0), new Float32Array(0));
                continue;
            }

            const { x, y } = this.extractPlotData(plot);
            const selectedX = new Float32Array(indices.length);
            const selectedY = new Float32Array(indices.length);

            for (let i = 0; i < indices.length; i++) {
                const idx = indices[i];
                selectedX[i] = x[idx] ?? 0;
                selectedY[i] = y[idx] ?? 0;
            }

            this.updateOverlay(axis, plot, selectedX, selectedY);
            entries.push({
                plotId: plot.id,
                plotType: plot instanceof ScatterPlot ? 'scatter' : 'line',
                indices,
                count: indices.length
            });
        }

        const summary: SelectionSummary = {
            axisId: axis.id,
            region,
            entries,
            timestamp: Date.now()
        };

        this.lastSummary = summary;
        this.onSelection?.(summary);
        return summary;
    }

    private extractPlotData(plot: ScatterPlot | LinePlot): { x: Float32Array; y: Float32Array } {
        if (plot instanceof ScatterPlot || plot instanceof LinePlot) {
            return {
                x: plot.x.get(),
                y: plot.y.get()
            };
        }
        return { x: new Float32Array(0), y: new Float32Array(0) };
    }

    private overlayKey(axis: Axis, plotId: string): string {
        return `${axis.id}:${plotId}`;
    }

    private updateOverlay(axis: Axis, plot: ScatterPlot | LinePlot, x: Float32Array, y: Float32Array) {
        const key = this.overlayKey(axis, plot.id);
        let overlay = this.overlays.get(key);

        if (!overlay) {
            const xObs = new Observable(x);
            const yObs = new Observable(y);
            const color = Array.isArray(this.style.color)
                ? this.style.color
                : Color.parse(this.style.color).toArray();

            const baseSize = plot instanceof ScatterPlot
                ? (typeof plot.opts?.size === 'number' ? plot.opts.size : 6)
                : 6;

            const overlayPlot = new ScatterPlot(axis, xObs, yObs, {
                color,
                size: baseSize,
                sizeScale: this.style.sizeScale,
                opacity: this.style.opacity,
                shape: plot instanceof ScatterPlot ? (plot.opts?.shape ?? 'circle') : 'circle',
                maxPoints: 0,
                sampling: 'stride',
                visible: x.length > 0
            });

            overlayPlot.internal = true;
            overlayPlot.parentId = plot.id;
            overlayPlot.name = `${plot.name || 'Plot'} (Selection)`;

            overlay = { axis, plotId: plot.id, overlay: overlayPlot, xObs, yObs };
            this.overlays.set(key, overlay);
        } else {
            overlay.xObs.set(x);
            overlay.yObs.set(y);
            overlay.overlay.setOpts({ visible: x.length > 0 });
        }
    }
}
