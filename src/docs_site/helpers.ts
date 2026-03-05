import { Chart, Interaction } from '../index';
import type { Extent2D, DocsRenderContext } from './types';

export function enablePanZoom(chart: Chart): void {
    const interaction = new Interaction(chart.figure);
    interaction.setTool('Pan');
}

export function fitAxisToPlots(
    ax: { instance: { autoscale: (padding?: number) => void } },
    padding = 0.02
): void {
    ax.instance.autoscale(padding);
}

export function fitAxisToExtent(
    ax: { rangeX: (min: number, max: number) => unknown; rangeY: (min: number, max: number) => unknown },
    extent: Extent2D,
    padFraction = 0.02
): void {
    const dx = Math.max(1e-6, extent.xmax - extent.xmin);
    const dy = Math.max(1e-6, extent.ymax - extent.ymin);
    const px = dx * padFraction;
    const py = dy * padFraction;
    ax.rangeX(extent.xmin - px, extent.xmax + px);
    ax.rangeY(extent.ymin - py, extent.ymax + py);
}

export function esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function plotPageHref(plotId: string): string {
    return `/docs-${plotId}.html`;
}

export function parseDocsContext(body: HTMLElement): DocsRenderContext {
    const page = body.dataset.docPage;
    if (page === 'plot') return { page, plotId: body.dataset.plotId ?? 'contour' };
    if (page === 'api' || page === 'demos' || page === 'overview') return { page };
    if (body.dataset.plotId) return { page: 'plot', plotId: body.dataset.plotId };
    return { page: 'overview' };
}
