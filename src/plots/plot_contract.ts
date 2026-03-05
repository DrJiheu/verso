import type { Compilable } from '../renderer/draw_packet';
import type { Disposable } from '../core/disposable';

export interface PlotContract extends Compilable, Disposable {
    id: string;
    parentId?: string;
    name?: string;
    internal?: boolean;
    getBounds?: () => { xmin: number; xmax: number; ymin: number; ymax: number } | null;
}

export function isPlotContract(value: unknown): value is PlotContract {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Record<string, unknown>;
    return typeof candidate.id === 'string'
        && typeof candidate.compile === 'function'
        && typeof candidate.dispose === 'function';
}

export function assertPlotContract(value: unknown, source = 'Axis.addPlot'): asserts value is PlotContract {
    if (isPlotContract(value)) return;

    const id = (value as { id?: unknown } | null)?.id;
    const label = typeof id === 'string' ? id : 'unknown';
    throw new Error(
        `${source} requires canonical plot contract (id + compile + dispose). `
        + `Received "${label}".`
    );
}
