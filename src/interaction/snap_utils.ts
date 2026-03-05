/**
 * Snap Utilities
 *
 * Pure functions for snapping coordinates to grid or nearest data points.
 * Extracted from Interaction for testability and reuse.
 */

import { Axis } from '../scene/axis';
import { transformValue, inverseTransformValue } from '../scene/ticks';

export interface SnapOptions {
    grid: boolean;
    data: boolean;
    angle: boolean;
    gridDivisions: number;
    dataThresholdPx: number;
    dataMaxPoints: number;
}

export const DEFAULT_SNAP_OPTIONS: SnapOptions = {
    grid: false,
    data: false,
    angle: false,
    gridDivisions: 10,
    dataThresholdPx: 20,
    dataMaxPoints: 10000
};

/**
 * Snap a single axis value to the nearest grid line.
 */
export function snapAxisValueToGrid(
    value: number,
    min: number,
    max: number,
    scale: Axis['xScale'],
    linearThresh: number,
    gridDivisions: number
): number {
    const tMin = transformValue(min, scale, linearThresh);
    const tMax = transformValue(max, scale, linearThresh);
    const tValue = transformValue(value, scale, linearThresh);
    const span = tMax - tMin;

    if (![tMin, tMax, tValue, span].every(Number.isFinite) || Math.abs(span) < 1e-12) {
        const step = Math.max(1e-12, Math.abs(max - min) / gridDivisions);
        return min + Math.round((value - min) / step) * step;
    }

    const tStep = Math.max(1e-12, Math.abs(span) / gridDivisions);
    const snappedT = tMin + Math.round((tValue - tMin) / tStep) * tStep;
    const snappedValue = inverseTransformValue(snappedT, scale, linearThresh);
    return Number.isFinite(snappedValue) ? snappedValue : value;
}

/**
 * Snap both X and Y values to the axis grid.
 */
export function snapToGrid(
    axis: Axis,
    x: number,
    y: number,
    gridDivisions: number
): { x: number; y: number } {
    const xmin = axis.limits.xmin.get();
    const xmax = axis.limits.xmax.get();
    const ymin = axis.limits.ymin.get();
    const ymax = axis.limits.ymax.get();

    return {
        x: snapAxisValueToGrid(x, xmin, xmax, axis.xScale, axis.xLinearThresh, gridDivisions),
        y: snapAxisValueToGrid(y, ymin, ymax, axis.yScale, axis.yLinearThresh, gridDivisions)
    };
}
