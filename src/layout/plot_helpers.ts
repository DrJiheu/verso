import { Axis } from '../scene/axis';
import { Legend, type LegendEntry, type LegendOptions } from './legend';
import { Colorbar, COLORMAPS, type ColorStop } from './colorbar';
import { LinePlot } from '../plots/lines';
import { ScatterPlot } from '../plots/scatter';
import { HeatmapPlot } from '../plots/heatmap';
import { ContourPlot } from '../plots/contour';
import { ContourfPlot } from '../plots/contourf';
import { Surface2DPlot } from '../plots/surface2d';
import { DatashaderPlot } from '../plots/datashader';
import { ImagePlot } from '../plots/image';
import { BandPlot } from '../plots/band';
import { BarPlot } from '../plots/bar';
import { ErrorbarPlot } from '../plots/errorbars';
import { Color } from '../core/color';
import { resolveDevicePixelRatio } from '../core/config';
import { buildColormapLut, type ColormapName } from '../plots/colormap';
import { getPlotOpts, resolvePlotLabel } from '../plots/common_opts';
import { AnnotationManager, type AxisAnnotations, type TextAnnotationOptions } from '../ui/annotations';

type PlotLike = LinePlot | ScatterPlot | HeatmapPlot | ContourPlot | ContourfPlot | Surface2DPlot | DatashaderPlot | ImagePlot | BandPlot | BarPlot | ErrorbarPlot | any;
type LegendMarker = 'circle' | 'square' | 'triangle' | 'diamond' | 'none';

export interface LegendAttachOptions {
    position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
    style?: LegendOptions['style'];
    includeHidden?: boolean;
}

export interface ColorbarAttachOptions {
    position?: 'right' | 'left' | 'top' | 'bottom';
    width?: number;
    height?: number;
    label?: string;
    orientation?: 'vertical' | 'horizontal';
    ticks?: number | number[];
    tickFormat?: (value: number) => string;
    offset?: { x: number; y: number };
}

export interface GpuLegendOptions {
    position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
    includeHidden?: boolean;
    fontSize?: number;
    fontFamily?: string;
    textColor?: string;
    backgroundColor?: string;
    borderColor?: string;
    borderWidth?: number;
    padding?: number;
    itemSpacing?: number;
    iconSize?: number;
    gap?: number;
    cornerStyle?: TextAnnotationOptions['boxStyle'];
    useAnalytic?: boolean;
}

export interface GpuColorbarOptions {
    position?: 'right' | 'left' | 'top' | 'bottom';
    width?: number;
    height?: number;
    label?: string;
    orientation?: 'vertical' | 'horizontal';
    ticks?: number | number[];
    tickFormat?: (value: number) => string;
    offset?: { x: number; y: number };
    steps?: number;
    barWidth?: number;
    fontSize?: number;
    fontFamily?: string;
    textColor?: string;
    backgroundColor?: string;
    borderColor?: string;
    borderWidth?: number;
    useAnalytic?: boolean;
}

function resolvePlotName(plot: PlotLike): string {
    return resolvePlotLabel(plot, plot?.id || 'Plot');
}

function resolvePlotVisibility(plot: PlotLike): boolean {
    return plot?.opts?.visible !== false;
}

function resolvePlotColor(plot: PlotLike): [number, number, number, number] {
    if (plot instanceof LinePlot || plot instanceof ScatterPlot || plot instanceof ContourPlot || plot instanceof BarPlot || plot instanceof ErrorbarPlot || plot instanceof BandPlot) {
        const c = plot.opts?.color;
        if (Array.isArray(c) && c.length >= 3) {
            return [c[0], c[1], c[2], c.length > 3 ? c[3] : 1];
        }
        if (typeof c === 'string' || c instanceof Color) {
            return Color.parse(c as any).toArray();
        }
    }

    const cmap = resolvePlotColormap(plot);
    if (cmap) {
        const lut = buildColormapLut(cmap, 16);
        const idx = 8 * 4;
        return [lut[idx] / 255, lut[idx + 1] / 255, lut[idx + 2] / 255, lut[idx + 3] / 255];
    }

    return [0.2, 0.2, 0.2, 1];
}

function resolvePlotColormap(plot: PlotLike): ColormapName | null {
    const cmap = plot?.opts?.colormap;
    if (!cmap) return null;
    return cmap as ColormapName;
}

function resolveLegendMarker(value: unknown, fallback: LegendMarker = 'circle'): LegendMarker {
    if (value === 'circle' || value === 'square' || value === 'triangle' || value === 'diamond' || value === 'none') {
        return value;
    }
    if (value === 'o') return 'circle';
    if (value === 's') return 'square';
    if (value === '^') return 'triangle';
    return fallback;
}

export function buildLegendEntriesFromAxis(axis: Axis, options?: LegendAttachOptions): LegendEntry[] {
    const includeHidden = options?.includeHidden ?? true;
    const entries: LegendEntry[] = [];

    axis.plots.forEach((plot: PlotLike) => {
        if ((plot as any).internal || (plot as any).opts?.internal) return;
        const visible = resolvePlotVisibility(plot);
        if (!includeHidden && !visible) return;

        const entry: LegendEntry = {
            id: plot.id,
            label: resolvePlotName(plot),
            color: resolvePlotColor(plot),
            visible
        };

        if (plot instanceof LinePlot || plot?.type === 'line') {
            entry.lineStyle = 'solid';
            entry.lineWidth = (getPlotOpts(plot).linewidth as number) ?? plot.opts?.width ?? 2;
        } else if (plot instanceof ScatterPlot || plot?.type === 'scatter') {
            const opts = getPlotOpts(plot);
            entry.marker = resolveLegendMarker(opts.marker ?? plot.opts?.shape, 'circle');
            const markerSize = opts.markersize;
            if (typeof markerSize === 'number') {
                entry.markerSize = markerSize;
            } else {
                entry.markerSize = (plot.opts?.sizeScale ?? 1) * 6;
            }
        } else {
            entry.marker = 'square';
        }

        entry.onClick = () => {
            const current = plot.opts?.visible !== false;
            plot.setOpts?.({ visible: !current });
        };

        entries.push(entry);
    });

    return entries;
}

export function attachLegendToAxis(axis: Axis, container: HTMLElement, options?: LegendAttachOptions) {
    const legend = new Legend({ style: options?.style, position: 'right' });
    const panel = document.createElement('div');
    panel.style.position = 'absolute';
    panel.style.zIndex = '1003';

    const pos = options?.position ?? 'top-right';
    if (pos.includes('right')) panel.style.right = '20px';
    if (pos.includes('left')) panel.style.left = '20px';
    if (pos.includes('top')) panel.style.top = '60px';
    if (pos.includes('bottom')) panel.style.bottom = '60px';

    container.appendChild(panel);

    const refresh = () => {
        legend.setEntries(buildLegendEntriesFromAxis(axis, options));
        legend.renderToDOM(panel);
    };

    let raf = 0;
    const scheduleRefresh = () => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
            raf = 0;
            refresh();
        });
    };

    const prev = axis.onRequestRender;
    const wrapped = () => {
        prev?.();
        scheduleRefresh();
    };
    axis.onRequestRender = wrapped;

    refresh();

    return {
        legend,
        element: panel,
        refresh,
        dispose: () => {
            if (axis.onRequestRender === wrapped) {
                axis.onRequestRender = prev;
            }
            panel.remove();
        }
    };
}

function colormapToStops(name: string | undefined): ColorStop[] | string {
    if (!name) return 'viridis';
    const mapped = name === 'gray' ? 'grayscale' : name;
    if (COLORMAPS[mapped]) return mapped;
    const lut = buildColormapLut(name as ColormapName, 16);
    const stops: ColorStop[] = [];
    const count = 16;
    for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const idx = i * 4;
        stops.push({
            position: t,
            color: [lut[idx] / 255, lut[idx + 1] / 255, lut[idx + 2] / 255, lut[idx + 3] / 255]
        });
    }
    return stops;
}

function getPlotColorRange(plot: PlotLike): { vmin: number; vmax: number; colormap?: string; normalize?: 'linear' | 'log' | 'symlog'; softRange?: number; linThreshold?: number } | null {
    if (typeof plot.getColorRange === 'function') {
        return plot.getColorRange();
    }
    const vmin = plot?.opts?.vmin;
    const vmax = plot?.opts?.vmax;
    if (vmin === undefined || vmax === undefined) return null;
    return {
        vmin,
        vmax,
        colormap: plot?.opts?.colormap,
        normalize: plot?.opts?.normalize,
        linThreshold: plot?.opts?.linThreshold
    };
}

function ensureAnnotations(axis: Axis, container: HTMLElement): AxisAnnotations {
    let ann = axis.annotations;
    if (!ann) {
        ann = new AnnotationManager(axis, container);
        axis.annotations = ann;
    }
    return ann;
}

function getPlotRect(axis: Axis, container: HTMLElement) {
    const rect = container.getBoundingClientRect();
    const vp = axis.viewport;
    const margins = axis.margins;
    const containerX = rect.width * vp.x;
    const containerY = rect.height * vp.y;
    const containerW = rect.width * vp.w;
    const containerH = rect.height * vp.h;
    const left = containerX + margins.left;
    const right = containerX + containerW - margins.right;
    const top = containerY + margins.top;
    const bottom = containerY + containerH - margins.bottom;
    return { left, right, top, bottom, width: right - left, height: bottom - top };
}

function pixelToData(axis: Axis, container: HTMLElement, px: number, py: number) {
    const plot = getPlotRect(axis, container);
    const xmin = axis.limits.xmin.get();
    const xmax = axis.limits.xmax.get();
    const ymin = axis.limits.ymin.get();
    const ymax = axis.limits.ymax.get();
    const relX = (px - plot.left) / (plot.right - plot.left);
    const relY = (py - plot.bottom) / (plot.top - plot.bottom);
    return {
        x: xmin + relX * (xmax - xmin),
        y: ymin + relY * (ymax - ymin)
    };
}

function measureTextWidth(text: string, fontSize: number, fontFamily: string): number {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return text.length * fontSize * 0.6;
    ctx.font = `${fontSize}px ${fontFamily}`;
    return ctx.measureText(text).width;
}

function formatTickDefault(value: number): string {
    const abs = Math.abs(value);
    if (abs < 0.001 || abs >= 10000) return value.toExponential(1);
    return value.toPrecision(3);
}

export function attachGpuLegendToAxis(axis: Axis, container: HTMLElement, options?: GpuLegendOptions) {
    const ann = ensureAnnotations(axis, container);
    const prefix = `gpu-legend-${Math.random().toString(36).substring(2, 8)}`;
    const ids: string[] = [];
    let disposed = false;

    const refresh = () => {
        if (disposed || axis.isDisposed?.()) return;
        ann.beginBatch();
        try {
        const entries = buildLegendEntriesFromAxis(axis, { includeHidden: options?.includeHidden ?? true });
        const fontSize = options?.fontSize ?? 12;
        const fontFamily = options?.fontFamily ?? 'sans-serif';
        const padding = options?.padding ?? 8;
        const itemSpacing = options?.itemSpacing ?? 4;
        const iconSize = options?.iconSize ?? 10;
        const gap = options?.gap ?? 6;
        const textColor = options?.textColor ?? '#111';
        const bgColor = options?.backgroundColor ?? 'rgba(255,255,255,0.9)';
        const borderColor = options?.borderColor ?? 'rgba(0,0,0,0.2)';
        const borderWidth = options?.borderWidth ?? 1;
        const cornerStyle = options?.cornerStyle ?? 'round';
        const useAnalytic = options?.useAnalytic ?? true;

        const widths = entries.map(e => measureTextWidth(e.label, fontSize, fontFamily));
        const maxWidth = widths.length > 0 ? Math.max(...widths) : 0;
        const lineHeight = fontSize * 1.2;
        const legendWidth = padding * 2 + iconSize + gap + maxWidth;
        const legendHeight = padding * 2 + entries.length * lineHeight + Math.max(0, entries.length - 1) * itemSpacing;

        const plot = getPlotRect(axis, container);
        const pos = options?.position ?? 'top-right';
        let x = plot.left + padding;
        let y = plot.top + padding;
        if (pos.includes('right')) x = plot.right - legendWidth - padding;
        if (pos.includes('bottom')) y = plot.bottom - legendHeight - padding;

        const center = pixelToData(axis, container, x + legendWidth * 0.5, y + legendHeight * 0.5);
        const bgId = `${prefix}-bg`;
        ids.push(bgId);
        if (ann.getAnnotationById(bgId)) {
            ann.updateText(bgId, {
                x: center.x,
                y: center.y,
                text: '',
                interactive: false,
                fontSize: `${fontSize}px`,
                width: legendWidth,
                height: legendHeight,
                bgColor: bgColor,
                bgOpacity: 1,
                borderColor,
                borderWidth,
                boxStyle: cornerStyle,
                useAnalytic,
                batchGroup: `${prefix}-bg`
            });
        } else {
            ann.addText({
                id: bgId,
                x: center.x,
                y: center.y,
                text: '',
                interactive: false,
                color: 'transparent',
                fontSize: `${fontSize}px`,
                width: legendWidth,
                height: legendHeight,
                bgColor: bgColor,
                bgOpacity: 1,
                borderColor,
                borderWidth,
                boxStyle: cornerStyle,
                useAnalytic,
                batchGroup: `${prefix}-bg`
            });
        }

        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            const rowY = y + padding + i * (lineHeight + itemSpacing) + lineHeight / 2;
            const swatchX = x + padding + iconSize / 2;
            const labelLeft = x + padding + iconSize + gap;
            const labelWidth = widths[i] ?? 0;
            const labelX = labelLeft + labelWidth / 2;

            const swatchCenter = pixelToData(axis, container, swatchX, rowY);
            const labelCenter = pixelToData(axis, container, labelX, rowY);

            const swatchId = `${prefix}-swatch-${entry.id}`;
            const labelId = `${prefix}-label-${entry.id}`;
            ids.push(swatchId, labelId);

            const swatchColor = entry.color;
            const swatchColorCss = `rgba(${Math.round(swatchColor[0] * 255)}, ${Math.round(swatchColor[1] * 255)}, ${Math.round(swatchColor[2] * 255)}, ${swatchColor[3]})`;
            const labelColor = entry.visible === false ? 'rgba(80,80,80,0.5)' : textColor;

            if (ann.getAnnotationById(swatchId)) {
                ann.updateText(swatchId, {
                    x: swatchCenter.x,
                    y: swatchCenter.y,
                    text: '',
                    interactive: false,
                    fontSize: `${fontSize}px`,
                    width: iconSize,
                    height: iconSize,
                    bgColor: swatchColorCss,
                    bgOpacity: 1,
                    borderColor: 'rgba(0,0,0,0.2)',
                    borderWidth: 1,
                    boxStyle: 'square',
                    useAnalytic,
                    batchGroup: `${prefix}-swatch`
                });
            } else {
                ann.addText({
                    id: swatchId,
                    x: swatchCenter.x,
                    y: swatchCenter.y,
                    text: '',
                    interactive: false,
                    color: 'transparent',
                    fontSize: `${fontSize}px`,
                    width: iconSize,
                    height: iconSize,
                    bgColor: swatchColorCss,
                    bgOpacity: 1,
                    borderColor: 'rgba(0,0,0,0.2)',
                    borderWidth: 1,
                    boxStyle: 'square',
                    useAnalytic,
                    batchGroup: `${prefix}-swatch`
                });
            }

            if (ann.getAnnotationById(labelId)) {
                ann.updateText(labelId, {
                    x: labelCenter.x,
                    y: labelCenter.y,
                    text: entry.label,
                    interactive: false,
                    color: labelColor,
                    fontSize: `${fontSize}px`,
                    bgOpacity: 0,
                    borderWidth: 0
                });
            } else {
                ann.addText({
                    id: labelId,
                    x: labelCenter.x,
                    y: labelCenter.y,
                    text: entry.label,
                    interactive: false,
                    color: labelColor,
                    fontSize: `${fontSize}px`,
                    bgOpacity: 0,
                    borderWidth: 0
                });
            }
        }

        const allIds = new Set(ids);
        const toRemove = ann.getAll().filter(item => item.id.startsWith(prefix) && !allIds.has(item.id));
        toRemove.forEach(item => ann.removeAnnotation(item.id));
        } finally {
            ann.endBatch();
        }
    };

    let raf = 0;
    const scheduleRefresh = () => {
        if (disposed || axis.isDisposed?.()) return;
        if (raf) return;
        raf = requestAnimationFrame(() => {
            raf = 0;
            refresh();
        });
    };

    const prev = axis.onRequestRender;
    const wrapped = () => {
        if (disposed || axis.isDisposed?.()) return;
        prev?.();
        scheduleRefresh();
    };
    axis.onRequestRender = wrapped;

    refresh();

    return {
        refresh,
        dispose: () => {
            disposed = true;
            if (raf) {
                cancelAnimationFrame(raf);
                raf = 0;
            }
            if (axis.onRequestRender === wrapped) {
                axis.onRequestRender = prev;
            }
            ann.getAll().forEach(item => {
                if (item.id.startsWith(prefix)) ann.removeAnnotation(item.id);
            });
        }
    };
}

export function attachGpuColorbarToPlot(axis: Axis, plot: PlotLike, container: HTMLElement, options?: GpuColorbarOptions) {
    const fig = axis.figure as { canvas?: HTMLCanvasElement; addAxis?: (ax: Axis) => void; removeAxis?: (ax: Axis) => void } | undefined;
    let overlayAxis: Axis | null = null;
    if (fig?.addAxis) {
        overlayAxis = new Axis({ viewport: { x: 0, y: 0, w: 1, h: 1 }, margins: { left: 0, right: 0, top: 0, bottom: 0 } });
        overlayAxis.interactive = false;
        overlayAxis.setOpts({
            theme: {
                ticks: { major: { visible: false }, minor: { visible: false } },
                grid: { major: { visible: false }, minor: { visible: false } },
                xAxis: { visible: false },
                yAxis: { visible: false },
                innerBorder: { visible: false },
                outerBorder: { visible: false },
                labels: { visible: false },
                xLabels: { visible: false },
                yLabels: { visible: false }
            }
        });
        fig.addAxis(overlayAxis);
    }
    const annAxis = overlayAxis ?? axis;
    const ann = ensureAnnotations(annAxis, container);
    const prefix = `gpu-colorbar-${Math.random().toString(36).substring(2, 8)}`;
    const ids: string[] = [];
    let disposed = false;
    const colorbar = new Colorbar();
    let lastKey: string | null = null;

    const syncOverlayAxis = () => {
        if (!overlayAxis || !fig?.canvas) return;
        const w = fig.canvas.width;
        const h = fig.canvas.height;
        if (w > 0 && h > 0) {
            overlayAxis.limits.xmin.set(0);
            overlayAxis.limits.xmax.set(w);
            overlayAxis.limits.ymin.set(h);
            overlayAxis.limits.ymax.set(0);
        }
    };

    const refresh = () => {
        if (disposed || axis.isDisposed?.()) return;
        ids.length = 0;
        const canvas = fig?.canvas;
        const dpr = canvas?.clientWidth ? canvas.width / canvas.clientWidth : resolveDevicePixelRatio();
        syncOverlayAxis();
        ann.beginBatch();
        try {
        const plotRect = getPlotRect(axis, container);
        const orientation = options?.orientation ?? 'vertical';
        const width = options?.width ?? (orientation === 'vertical' ? 60 : Math.max(120, plotRect.width * 0.5));
        const height = options?.height ?? (orientation === 'vertical' ? Math.max(140, plotRect.height * 0.7) : 40);
        const offset = options?.offset ?? { x: 12, y: 0 };
        const position = options?.position ?? 'right';
        const barWidth = options?.barWidth ?? (orientation === 'vertical' ? 14 : height * 0.5);
        const steps = Math.max(8, options?.steps ?? 32);
        const fontSize = options?.fontSize ?? 11;
        const textColor = options?.textColor ?? '#111';
        const bgColor = options?.backgroundColor ?? 'rgba(255,255,255,0.9)';
        const borderColor = options?.borderColor ?? 'rgba(0,0,0,0.2)';
        const borderWidth = options?.borderWidth ?? 1;
        const useAnalytic = options?.useAnalytic ?? true;

        const range = getPlotColorRange(plot);
        const vmin = range?.vmin ?? 0;
        const vmax = range?.vmax ?? 1;
        const cmap = range?.colormap ?? plot?.opts?.colormap ?? 'viridis';
        const cmapKey = typeof cmap === 'string' ? cmap : 'custom';
        const tickKey = Array.isArray(options?.ticks) ? options?.ticks.join(',') : `${options?.ticks ?? 'auto'}`;
        const labelText = options?.label ?? resolvePlotName(plot);
        const keyNum = (v: number) => Math.round(v * 100) / 100;
        const key = [
            canvas?.width ?? 0,
            canvas?.height ?? 0,
            keyNum(plotRect.left),
            keyNum(plotRect.top),
            keyNum(plotRect.width),
            keyNum(plotRect.height),
            orientation,
            position,
            keyNum(width),
            keyNum(height),
            keyNum(barWidth),
            steps,
            keyNum(offset.x),
            keyNum(offset.y),
            fontSize,
            textColor,
            bgColor,
            borderColor,
            borderWidth,
            cmapKey,
            vmin,
            vmax,
            range?.normalize ?? 'linear',
            range?.linThreshold ?? '',
            labelText,
            tickKey
        ].join('|');

        if (key === lastKey) {
            return;
        }
        lastKey = key;

        const toOverlay = (x: number, y: number) => ({ x: x * dpr, y: y * dpr });

        let left = plotRect.left;
        let top = plotRect.top;
        if (position === 'right') {
            left = plotRect.right + offset.x;
            top = plotRect.top + (plotRect.height - height) * 0.5 + offset.y;
        } else if (position === 'left') {
            left = plotRect.left - width - offset.x;
            top = plotRect.top + (plotRect.height - height) * 0.5 + offset.y;
        } else if (position === 'top') {
            left = plotRect.left + (plotRect.width - width) * 0.5 + offset.x;
            top = plotRect.top - height - offset.y;
        } else if (position === 'bottom') {
            left = plotRect.left + (plotRect.width - width) * 0.5 + offset.x;
            top = plotRect.bottom + offset.y;
        }

        const bgCenter = toOverlay(left + width * 0.5, top + height * 0.5);
        const bgId = `${prefix}-bg`;
        ids.push(bgId);
        if (ann.getAnnotationById(bgId)) {
            ann.updateText(bgId, {
                x: bgCenter.x,
                y: bgCenter.y,
                text: '',
                interactive: false,
                fontSize: `${fontSize}px`,
                width,
                height,
                bgColor,
                bgOpacity: 1,
                borderColor,
                borderWidth,
                boxStyle: 'round',
                useAnalytic,
                batchGroup: `${prefix}-bg`
            });
        } else {
            ann.addText({
                id: bgId,
                x: bgCenter.x,
                y: bgCenter.y,
                text: '',
                interactive: false,
                color: 'transparent',
                fontSize: `${fontSize}px`,
                width,
                height,
                bgColor,
                bgOpacity: 1,
                borderColor,
                borderWidth,
                boxStyle: 'round',
                useAnalytic,
                batchGroup: `${prefix}-bg`
            });
        }

        const tickFormat = options?.tickFormat ?? formatTickDefault;

        const stepsData = colormapToStops(cmap as any);
        colorbar.setColormap(stepsData as any);
        colorbar.setRange(vmin, vmax);
        colorbar.setScale(range?.normalize ?? 'linear', range?.linThreshold);
        colorbar.setLabel(labelText);
        colorbar.setOrientation(orientation);
        colorbar.setDimensions(width, height);
        if (options?.ticks !== undefined) colorbar.setTicks(options.ticks);
        if (options?.tickFormat) colorbar.setTickFormat(options.tickFormat);
        const ticks = Array.isArray(options?.ticks) ? options?.ticks : colorbar.getTicks();

        if (orientation === 'vertical') {
            const barLeft = left + 12;
            const barTop = top + 12;
            const barHeight = height - 24;
            const stepH = barHeight / steps;

            for (let i = 0; i < steps; i++) {
                const t = 1 - i / (steps - 1);
                const c = colorbar.getColorAt(t);
                const colorCss = `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${c[3]})`;
                const centerY = barTop + i * stepH + stepH / 2;
                const center = toOverlay(barLeft + barWidth / 2, centerY);
                const stepId = `${prefix}-step-${i}`;
                ids.push(stepId);
                const heightStep = stepH + 0.5;
                if (ann.getAnnotationById(stepId)) {
                    ann.updateText(stepId, {
                        x: center.x,
                        y: center.y,
                        text: '',
                        interactive: false,
                        fontSize: `${fontSize}px`,
                        width: barWidth,
                        height: heightStep,
                        bgColor: colorCss,
                        bgOpacity: 1,
                        borderWidth: 0,
                        boxStyle: 'square',
                        useAnalytic,
                        batchGroup: `${prefix}-step`
                    });
                } else {
                    ann.addText({
                        id: stepId,
                        x: center.x,
                        y: center.y,
                        text: '',
                        interactive: false,
                        color: 'transparent',
                        fontSize: `${fontSize}px`,
                        width: barWidth,
                        height: heightStep,
                        bgColor: colorCss,
                        bgOpacity: 1,
                        borderWidth: 0,
                        boxStyle: 'square',
                        useAnalytic,
                        batchGroup: `${prefix}-step`
                    });
                }
            }

            ticks.forEach((tick, idx) => {
                const t = colorbar.valueToT(tick);
                const y = barTop + barHeight * (1 - t);
                const labelCenter = toOverlay(barLeft + barWidth + 26, y);
                const labelId = `${prefix}-tick-${idx}`;
                ids.push(labelId);
                const label = tickFormat(tick);
                if (ann.getAnnotationById(labelId)) {
                    ann.updateText(labelId, {
                        x: labelCenter.x,
                        y: labelCenter.y,
                        text: label,
                        interactive: false,
                        color: textColor,
                        fontSize: `${fontSize}px`,
                        bgOpacity: 0,
                        borderWidth: 0
                    });
                } else {
                    ann.addText({
                        id: labelId,
                        x: labelCenter.x,
                        y: labelCenter.y,
                        text: label,
                        interactive: false,
                        color: textColor,
                        fontSize: `${fontSize}px`,
                        bgOpacity: 0,
                        borderWidth: 0
                    });
                }
            });

            const labelCenter = toOverlay(barLeft - 10, top + height / 2);
            const labelId = `${prefix}-label`;
            ids.push(labelId);
            if (ann.getAnnotationById(labelId)) {
                ann.updateText(labelId, {
                    x: labelCenter.x,
                    y: labelCenter.y,
                    text: labelText,
                    interactive: false,
                    color: textColor,
                    fontSize: `${fontSize}px`,
                    rotation: -90,
                    bgOpacity: 0,
                    borderWidth: 0
                });
            } else {
                ann.addText({
                    id: labelId,
                    x: labelCenter.x,
                    y: labelCenter.y,
                    text: labelText,
                    interactive: false,
                    color: textColor,
                    fontSize: `${fontSize}px`,
                    rotation: -90,
                    bgOpacity: 0,
                    borderWidth: 0
                });
            }
        } else {
            const barLeft = left + 12;
            const barTop = top + 12;
            const barWidthTotal = width - 24;
            const stepW = barWidthTotal / steps;

            for (let i = 0; i < steps; i++) {
                const t = i / (steps - 1);
                const c = colorbar.getColorAt(t);
                const colorCss = `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${c[3]})`;
                const centerX = barLeft + i * stepW + stepW / 2;
                const center = toOverlay(centerX, barTop + barWidth / 2);
                const stepId = `${prefix}-step-${i}`;
                ids.push(stepId);
                const widthStep = stepW + 0.5;
                if (ann.getAnnotationById(stepId)) {
                    ann.updateText(stepId, {
                        x: center.x,
                        y: center.y,
                        text: '',
                        interactive: false,
                        fontSize: `${fontSize}px`,
                        width: widthStep,
                        height: barWidth,
                        bgColor: colorCss,
                        bgOpacity: 1,
                        borderWidth: 0,
                        boxStyle: 'square',
                        useAnalytic,
                        batchGroup: `${prefix}-step`
                    });
                } else {
                    ann.addText({
                        id: stepId,
                        x: center.x,
                        y: center.y,
                        text: '',
                        interactive: false,
                        color: 'transparent',
                        fontSize: `${fontSize}px`,
                        width: widthStep,
                        height: barWidth,
                        bgColor: colorCss,
                        bgOpacity: 1,
                        borderWidth: 0,
                        boxStyle: 'square',
                        useAnalytic,
                        batchGroup: `${prefix}-step`
                    });
                }
            }

            ticks.forEach((tick, idx) => {
                const t = colorbar.valueToT(tick);
                const x = barLeft + barWidthTotal * t;
                const labelCenter = toOverlay(x, barTop + barWidth + 14);
                const labelId = `${prefix}-tick-${idx}`;
                ids.push(labelId);
                const label = tickFormat(tick);
                if (ann.getAnnotationById(labelId)) {
                    ann.updateText(labelId, {
                        x: labelCenter.x,
                        y: labelCenter.y,
                        text: label,
                        interactive: false,
                        color: textColor,
                        fontSize: `${fontSize}px`,
                        bgOpacity: 0,
                        borderWidth: 0
                    });
                } else {
                    ann.addText({
                        id: labelId,
                        x: labelCenter.x,
                        y: labelCenter.y,
                        text: label,
                        interactive: false,
                        color: textColor,
                        fontSize: `${fontSize}px`,
                        bgOpacity: 0,
                        borderWidth: 0
                    });
                }
            });

            const labelCenter = toOverlay(left + width / 2, barTop - 10);
            const labelId = `${prefix}-label`;
            ids.push(labelId);
            if (ann.getAnnotationById(labelId)) {
                ann.updateText(labelId, {
                    x: labelCenter.x,
                    y: labelCenter.y,
                    text: labelText,
                    interactive: false,
                    color: textColor,
                    fontSize: `${fontSize}px`,
                    bgOpacity: 0,
                    borderWidth: 0
                });
            } else {
                ann.addText({
                    id: labelId,
                    x: labelCenter.x,
                    y: labelCenter.y,
                    text: labelText,
                    interactive: false,
                    color: textColor,
                    fontSize: `${fontSize}px`,
                    bgOpacity: 0,
                    borderWidth: 0
                });
            }
        }

        const allIds = new Set(ids);
        const toRemove = ann.getAll().filter(item => item.id.startsWith(prefix) && !allIds.has(item.id));
        toRemove.forEach(item => ann.removeAnnotation(item.id));
        } finally {
            ann.endBatch();
        }
    };

    let raf = 0;
    const scheduleRefresh = () => {
        if (disposed || axis.isDisposed?.()) return;
        if (raf) return;
        raf = requestAnimationFrame(() => {
            raf = 0;
            refresh();
        });
    };

    const prev = axis.onRequestRender;
    const wrapped = () => {
        if (disposed || axis.isDisposed?.()) return;
        prev?.();
        scheduleRefresh();
    };
    axis.onRequestRender = wrapped;

    refresh();

    return {
        refresh,
        dispose: () => {
            disposed = true;
            if (raf) {
                cancelAnimationFrame(raf);
                raf = 0;
            }
            if (axis.onRequestRender === wrapped) {
                axis.onRequestRender = prev;
            }
            ann.getAll().forEach(item => {
                if (item.id.startsWith(prefix)) ann.removeAnnotation(item.id);
            });
            if (overlayAxis && fig?.removeAxis) {
                fig.removeAxis(overlayAxis);
                overlayAxis.dispose();
            }
        }
    };
}

export function attachColorbarToPlot(axis: Axis, plot: PlotLike, container: HTMLElement, options?: ColorbarAttachOptions) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas2D not available');

    canvas.style.position = 'absolute';
    canvas.style.zIndex = '1003';
    container.appendChild(canvas);

    const colorbar = new Colorbar();

    const refresh = () => {
        const c = axis.figure?.canvas;
        if (!c) return;
        const dpr = c.clientWidth ? c.width / c.clientWidth : resolveDevicePixelRatio();
        const axisRect = axis.getAxisAreaRect(c.width, c.height);
        const cssRect = {
            x: axisRect.x / dpr,
            y: axisRect.y / dpr,
            w: axisRect.w / dpr,
            h: axisRect.h / dpr
        };

        const orientation = options?.orientation ?? 'vertical';
        const width = options?.width ?? (orientation === 'vertical' ? 60 : Math.max(120, cssRect.w * 0.5));
        const height = options?.height ?? (orientation === 'vertical' ? Math.max(120, cssRect.h * 0.8) : 40);
        const offset = options?.offset ?? { x: 10, y: 0 };
        const position = options?.position ?? 'right';

        let left = cssRect.x;
        let top = cssRect.y;
        if (position === 'right') {
            left = cssRect.x + cssRect.w + offset.x;
            top = cssRect.y + (cssRect.h - height) * 0.5 + offset.y;
        } else if (position === 'left') {
            left = cssRect.x - width - offset.x;
            top = cssRect.y + (cssRect.h - height) * 0.5 + offset.y;
        } else if (position === 'top') {
            left = cssRect.x + (cssRect.w - width) * 0.5 + offset.x;
            top = cssRect.y - height - offset.y;
        } else if (position === 'bottom') {
            left = cssRect.x + (cssRect.w - width) * 0.5 + offset.x;
            top = cssRect.y + cssRect.h + offset.y;
        }

        canvas.style.left = `${Math.round(left)}px`;
        canvas.style.top = `${Math.round(top)}px`;
        canvas.style.width = `${Math.round(width)}px`;
        canvas.style.height = `${Math.round(height)}px`;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));

        const range = getPlotColorRange(plot);
        const colormap = colormapToStops(range?.colormap ?? plot?.opts?.colormap);
        colorbar.setColormap(colormap as any);
        if (range) {
            colorbar.setRange(range.vmin, range.vmax);
        }
        colorbar.setScale(range?.normalize ?? 'linear', range?.linThreshold);
        colorbar.setLabel(options?.label ?? resolvePlotName(plot));
        colorbar.setDimensions(width, height);
        colorbar.setOrientation(orientation);
        if (options?.ticks !== undefined) {
            colorbar.setTicks(options.ticks);
        }
        if (options?.tickFormat) {
            colorbar.setTickFormat(options.tickFormat);
        }

        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.scale(dpr, dpr);
        colorbar.renderToCanvas(ctx, 0, 0);
        ctx.restore();
    };

    let raf = 0;
    const scheduleRefresh = () => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
            raf = 0;
            refresh();
        });
    };

    const prev = axis.onRequestRender;
    const wrapped = () => {
        prev?.();
        scheduleRefresh();
    };
    axis.onRequestRender = wrapped;

    refresh();

    return {
        colorbar,
        canvas,
        refresh,
        dispose: () => {
            if (axis.onRequestRender === wrapped) {
                axis.onRequestRender = prev;
            }
            canvas.remove();
        }
    };
}
