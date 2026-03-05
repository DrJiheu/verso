/**
 * Coordinate Transform Utilities
 *
 * Pure functions for converting between coordinate systems:
 * client (screen), local (canvas), NDC (normalized device coordinates),
 * and data (axis) space. Extracted from Interaction to enable reuse
 * and improve testability.
 */

import { Axis } from '../scene/axis';
import { transformValue, inverseTransformValue } from '../scene/ticks';

export interface PlotMetrics {
    plotLeft: number;
    plotRight: number;
    plotTop: number;
    plotBottom: number;
    plotW: number;
    plotH: number;
}

export interface Limits2D {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
}

export interface Point2D {
    x: number;
    y: number;
}

export interface TransformedRange {
    tMin: number;
    tMax: number;
    span: number;
}

/**
 * Compute the plot area metrics for an axis within a canvas rect.
 */
export function getPlotMetrics(axis: Axis, rect: DOMRect): PlotMetrics {
    const vp = axis.viewport;
    const margins = axis.margins;
    const containerX = rect.width * vp.x;
    const containerY = rect.height * vp.y;
    const containerW = rect.width * vp.w;
    const containerH = rect.height * vp.h;
    const plotLeft = containerX + margins.left;
    const plotRight = containerX + containerW - margins.right;
    const plotTop = containerY + margins.top;
    const plotBottom = containerY + containerH - margins.bottom;
    return {
        plotLeft,
        plotRight,
        plotTop,
        plotBottom,
        plotW: Math.max(1e-6, plotRight - plotLeft),
        plotH: Math.max(1e-6, plotBottom - plotTop)
    };
}

/**
 * Build a transformed range for a min/max pair in a given scale.
 * Returns null if the range is degenerate or non-finite.
 */
export function buildTransformedRange(
    min: number,
    max: number,
    scale: Axis['xScale'],
    linearThresh: number
): TransformedRange | null {
    const tMin = transformValue(min, scale, linearThresh);
    const tMax = transformValue(max, scale, linearThresh);
    const span = tMax - tMin;
    if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || !Number.isFinite(span) || Math.abs(span) < 1e-12) {
        return null;
    }
    return { tMin, tMax, span };
}

/**
 * Convert client (screen) coordinates to NDC (0..1) within the canvas rect.
 */
export function clientToNDC(clientX: number, clientY: number, rect: DOMRect): Point2D {
    const x = (clientX - rect.left) / rect.width;
    const y = 1.0 - (clientY - rect.top) / rect.height; // Y up
    return { x, y };
}

/**
 * Convert client coordinates to local (canvas-relative) coordinates.
 */
export function clientToLocal(clientX: number, clientY: number, rect: DOMRect): Point2D {
    return {
        x: clientX - rect.left,
        y: clientY - rect.top
    };
}

/**
 * Convert local (canvas-relative) coordinates to client (screen) coordinates.
 */
export function localToClient(localX: number, localY: number, rect: DOMRect): Point2D {
    return {
        x: rect.left + localX,
        y: rect.top + localY
    };
}

/**
 * Convert data coordinates to client (screen) coordinates given explicit limits.
 */
export function dataToClientWithLimits(
    axis: Axis,
    x: number,
    y: number,
    rect: DOMRect,
    limits: Limits2D
): Point2D {
    const plot = getPlotMetrics(axis, rect);
    const txMin = transformValue(limits.xmin, axis.xScale, axis.xLinearThresh);
    const txMax = transformValue(limits.xmax, axis.xScale, axis.xLinearThresh);
    const tyMin = transformValue(limits.ymin, axis.yScale, axis.yLinearThresh);
    const tyMax = transformValue(limits.ymax, axis.yScale, axis.yLinearThresh);

    const tx = transformValue(x, axis.xScale, axis.xLinearThresh);
    const ty = transformValue(y, axis.yScale, axis.yLinearThresh);

    const dx = txMax - txMin;
    const dy = tyMax - tyMin;
    const relX = (!Number.isFinite(tx) || !Number.isFinite(dx) || Math.abs(dx) < 1e-12) ? 0.5 : (tx - txMin) / dx;
    const relY = (!Number.isFinite(ty) || !Number.isFinite(dy) || Math.abs(dy) < 1e-12) ? 0.5 : (ty - tyMin) / dy;

    return {
        x: rect.left + plot.plotLeft + relX * plot.plotW,
        y: rect.top + plot.plotBottom - relY * plot.plotH
    };
}

/**
 * Convert client (screen) coordinates to data coordinates given explicit limits.
 */
export function clientToDataWithLimits(
    axis: Axis,
    clientX: number,
    clientY: number,
    rect: DOMRect,
    limits: Limits2D
): Point2D {
    const plot = getPlotMetrics(axis, rect);
    const relX = (clientX - rect.left - plot.plotLeft) / plot.plotW;
    const relY = (plot.plotBottom - (clientY - rect.top)) / plot.plotH;

    const txMin = transformValue(limits.xmin, axis.xScale, axis.xLinearThresh);
    const txMax = transformValue(limits.xmax, axis.xScale, axis.xLinearThresh);
    const tyMin = transformValue(limits.ymin, axis.yScale, axis.yLinearThresh);
    const tyMax = transformValue(limits.ymax, axis.yScale, axis.yLinearThresh);

    const tx = txMin + relX * (txMax - txMin);
    const ty = tyMin + relY * (tyMax - tyMin);

    return {
        x: inverseTransformValue(tx, axis.xScale, axis.xLinearThresh),
        y: inverseTransformValue(ty, axis.yScale, axis.yLinearThresh)
    };
}

/**
 * Apply a pan by pixel deltas.
 * Returns the new limits or null if the operation can't be performed.
 */
export function applyPanByPixels(
    axis: Axis,
    limits: Limits2D,
    pixelDx: number,
    pixelDy: number,
    rect: DOMRect
): Limits2D | null {
    const vp = axis.viewport;
    const axisPixelW = Math.max(1e-6, rect.width * vp.w);
    const axisPixelH = Math.max(1e-6, rect.height * vp.h);

    const xRange = buildTransformedRange(limits.xmin, limits.xmax, axis.xScale, axis.xLinearThresh);
    const yRange = buildTransformedRange(limits.ymin, limits.ymax, axis.yScale, axis.yLinearThresh);
    if (!xRange || !yRange) return null;

    const deltaTx = -(pixelDx / axisPixelW) * xRange.span;
    const deltaTy = (pixelDy / axisPixelH) * yRange.span;

    const xmin = inverseTransformValue(xRange.tMin + deltaTx, axis.xScale, axis.xLinearThresh);
    const xmax = inverseTransformValue(xRange.tMax + deltaTx, axis.xScale, axis.xLinearThresh);
    const ymin = inverseTransformValue(yRange.tMin + deltaTy, axis.yScale, axis.yLinearThresh);
    const ymax = inverseTransformValue(yRange.tMax + deltaTy, axis.yScale, axis.yLinearThresh);

    if (![xmin, xmax, ymin, ymax].every(Number.isFinite)) return null;
    return { xmin, xmax, ymin, ymax };
}

/**
 * Apply a zoom by factor around a relative position within the plot.
 * Returns the new limits or null if the operation can't be performed.
 */
export function applyZoomByFactor(
    axis: Axis,
    limits: Limits2D,
    rel: Point2D,
    factor: number
): Limits2D | null {
    const safeFactor = Number.isFinite(factor) && factor > 1e-6 ? factor : 1;
    const relX = Math.max(0, Math.min(1, rel.x));
    const relY = Math.max(0, Math.min(1, rel.y));

    const xRange = buildTransformedRange(limits.xmin, limits.xmax, axis.xScale, axis.xLinearThresh);
    const yRange = buildTransformedRange(limits.ymin, limits.ymax, axis.yScale, axis.yLinearThresh);
    if (!xRange || !yRange) return null;

    const mx = xRange.tMin + relX * xRange.span;
    const my = yRange.tMin + relY * yRange.span;
    const newW = xRange.span * (1 / safeFactor);
    const newH = yRange.span * (1 / safeFactor);

    const xmin = inverseTransformValue(mx - newW * relX, axis.xScale, axis.xLinearThresh);
    const xmax = inverseTransformValue(mx + newW * (1 - relX), axis.xScale, axis.xLinearThresh);
    const ymin = inverseTransformValue(my - newH * relY, axis.yScale, axis.yLinearThresh);
    const ymax = inverseTransformValue(my + newH * (1 - relY), axis.yScale, axis.yLinearThresh);
    if (![xmin, xmax, ymin, ymax].every(Number.isFinite)) return null;
    return { xmin, xmax, ymin, ymax };
}

/**
 * Get the relative position of a client point within a plot area.
 * Returns values in 0..1 range (clamped).
 */
export function getPlotRelative(
    axis: Axis,
    clientX: number,
    clientY: number,
    rect: DOMRect
): Point2D {
    const vp = axis.viewport;
    const margins = axis.margins;

    const plotLeft = rect.left + rect.width * vp.x + margins.left;
    const plotRight = plotLeft + Math.max(1, rect.width * vp.w - margins.left - margins.right);
    const plotTop = rect.top + rect.height * vp.y + margins.top;
    const plotBottom = plotTop + Math.max(1, rect.height * vp.h - margins.top - margins.bottom);

    return {
        x: Math.max(0, Math.min(1, (clientX - plotLeft) / (plotRight - plotLeft))),
        y: 1 - Math.max(0, Math.min(1, (clientY - plotTop) / (plotBottom - plotTop)))
    };
}
