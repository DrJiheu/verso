/**
 * AxisPlotManager — owns plot lifecycle and z-ordering.
 *
 * Extracted from Axis to keep the god-class lean.
 */
import type { Renderable } from '../core/renderer';
import { assertPlotContract } from '../plots/plot_contract';
import { resolvePlotLabel } from '../plots/common_opts';

export class AxisPlotManager {
    public plots: Renderable[] = [];

    addPlot(plot: Renderable, onRequestRender?: () => void): void {
        assertPlotContract(plot);

        // Resolve runtime name from label if available
        const label = resolvePlotLabel(plot);
        if (label) {
            (plot as any).name = label;
        }

        this.plots.push(plot);
        this.recalculateZOrder();

        if (onRequestRender) onRequestRender();
    }

    recalculateZOrder(): void {
        // Separate into manual-zorder and auto-zorder plots
        const manualPlots: Renderable[] = [];
        const autoPlots: Renderable[] = [];

        for (const plot of this.plots) {
            if ((plot as any).internal) continue;

            const opts = (plot as any).opts;
            // Check if the plot has an explicit zorder/zOrder set by the user
            const hasExplicit = opts && (
                (typeof opts.zorder === 'number' && isFinite(opts.zorder)) ||
                (typeof opts.zOrder === 'number' && isFinite(opts.zOrder))
            );

            if (hasExplicit) {
                const explicitZ = typeof opts.zorder === 'number' ? opts.zorder : opts.zOrder;
                // Set the canonical zOrder from alias
                (plot as any).setOpts({ zOrder: explicitZ });
                manualPlots.push(plot);
            } else {
                autoPlots.push(plot);
            }
        }

        // Auto-assign z-order to remaining plots
        const numPlots = autoPlots.length + manualPlots.length;
        for (let i = 0; i < autoPlots.length; i++) {
            const plot = autoPlots[i];
            // Find the overall index of this auto-plot
            const index = this.plots.indexOf(plot);
            const t = numPlots > 1 ? index / (numPlots - 1) : 1.0;
            const targetZ = (1.0 - t) * 0.99;
            (plot as any).setOpts({ zOrder: targetZ });
        }

        // Handle internal plots (should render above their parent)
        for (const plot of this.plots) {
            if ((plot as any).internal) {
                const parentId = plot.parentId;
                if (parentId) {
                    const parent = this.plots.find(p => p.id === parentId);
                    if (parent) {
                        const parentZ = (parent as any).opts?.zOrder ?? 0.5;
                        (plot as any).setOpts({ zOrder: parentZ + 0.001 });
                    }
                }
            }
        }
    }

    movePlot(fromIndex: number, toIndex: number, onRequestRender?: () => void): void {
        if (fromIndex < 0 || fromIndex >= this.plots.length) return;
        if (toIndex < 0 || toIndex >= this.plots.length) return;
        if (fromIndex === toIndex) return;

        const plot = this.plots[fromIndex];
        const children = this.plots.filter(p => p.parentId === plot.id);

        // Remove main + children
        this.plots = this.plots.filter(p => p !== plot && p.parentId !== plot.id);

        // Reinsert at target
        const insertAt = Math.min(toIndex, this.plots.length);
        this.plots.splice(insertAt, 0, plot, ...children);

        this.recalculateZOrder();
        if (onRequestRender) onRequestRender();
    }

    setPlotsOrder(ids: string[], onRequestRender?: () => void): void {
        const ordered: Renderable[] = [];
        const remaining: Renderable[] = [];

        // Build lookup
        const plotMap = new Map<string, Renderable>();
        for (const p of this.plots) {
            plotMap.set(p.id, p);
        }

        // Order by provided IDs, including children
        for (const id of ids) {
            const plot = plotMap.get(id);
            if (!plot) continue;

            ordered.push(plot);
            plotMap.delete(id);

            // Include children immediately after parent
            for (const child of this.plots) {
                if (child.parentId === id && plotMap.has(child.id)) {
                    ordered.push(child);
                    plotMap.delete(child.id);
                }
            }
        }

        // Remaining plots not in the IDs list
        for (const p of this.plots) {
            if (plotMap.has(p.id)) {
                remaining.push(p);
            }
        }

        this.plots = [...ordered, ...remaining];
        this.recalculateZOrder();
        if (onRequestRender) onRequestRender();
    }
}
