import type { SeriesColumns } from './streaming';

export type WindowAggregateMode = 'mean' | 'sum' | 'min' | 'max';
export type WindowAlign = 'start' | 'center' | 'end';

export interface WindowedAggregateOptions {
    windowSize: number;
    step?: number;
    mode?: WindowAggregateMode;
    align?: WindowAlign;
    dropPartial?: boolean;
}

export interface WindowedAggregateResult extends SeriesColumns {
    counts: Uint32Array;
}

export interface StrideResampleOptions {
    maxPoints: number;
    includeLast?: boolean;
}

function toFiniteNumber(value: number): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    return value;
}

function validateWindowArgs(windowSize: number, step: number): void {
    if (!Number.isInteger(windowSize) || windowSize <= 0) {
        throw new Error(`windowSize must be a positive integer, got ${windowSize}`);
    }
    if (!Number.isInteger(step) || step <= 0) {
        throw new Error(`step must be a positive integer, got ${step}`);
    }
}

export function windowedAggregateSeries(
    xValues: ArrayLike<number>,
    yValues: ArrayLike<number>,
    options: WindowedAggregateOptions
): WindowedAggregateResult {
    const n = Math.min(xValues.length, yValues.length);
    const windowSize = options.windowSize;
    const step = options.step ?? windowSize;
    const mode = options.mode ?? 'mean';
    const align = options.align ?? 'center';
    const dropPartial = options.dropPartial ?? true;

    validateWindowArgs(windowSize, step);

    if (n === 0) {
        return {
            x: new Float32Array(0),
            y: new Float32Array(0),
            counts: new Uint32Array(0)
        };
    }

    const outX: number[] = [];
    const outY: number[] = [];
    const outCounts: number[] = [];

    for (let start = 0; start < n; start += step) {
        const end = Math.min(start + windowSize, n);
        const length = end - start;
        if (length <= 0) break;
        if (dropPartial && length < windowSize) break;

        let count = 0;
        let sum = 0;
        let min = Number.POSITIVE_INFINITY;
        let max = Number.NEGATIVE_INFINITY;
        for (let i = start; i < end; i++) {
            const val = toFiniteNumber(yValues[i]);
            if (val === null) continue;
            count += 1;
            sum += val;
            if (val < min) min = val;
            if (val > max) max = val;
        }

        let yOut = Number.NaN;
        if (count > 0) {
            if (mode === 'sum') yOut = sum;
            else if (mode === 'min') yOut = min;
            else if (mode === 'max') yOut = max;
            else yOut = sum / count;
        }

        let xIdx = start;
        if (align === 'center') {
            xIdx = start + Math.floor((length - 1) * 0.5);
        } else if (align === 'end') {
            xIdx = end - 1;
        }

        outX.push(Number(xValues[xIdx] ?? Number.NaN));
        outY.push(yOut);
        outCounts.push(count);
    }

    return {
        x: new Float32Array(outX),
        y: new Float32Array(outY),
        counts: new Uint32Array(outCounts)
    };
}

export function resampleSeriesStride(
    xValues: ArrayLike<number>,
    yValues: ArrayLike<number>,
    options: StrideResampleOptions
): SeriesColumns {
    const n = Math.min(xValues.length, yValues.length);
    const maxPoints = options.maxPoints;
    if (!Number.isInteger(maxPoints) || maxPoints <= 0) {
        throw new Error(`maxPoints must be a positive integer, got ${maxPoints}`);
    }
    if (n <= maxPoints) {
        const outX = new Float32Array(n);
        const outY = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            outX[i] = Number(xValues[i] ?? Number.NaN);
            outY[i] = Number(yValues[i] ?? Number.NaN);
        }
        return { x: outX, y: outY };
    }

    const stride = Math.max(1, Math.ceil(n / maxPoints));
    const includeLast = options.includeLast !== false;
    const outX: number[] = [];
    const outY: number[] = [];

    for (let i = 0; i < n; i += stride) {
        outX.push(Number(xValues[i] ?? Number.NaN));
        outY.push(Number(yValues[i] ?? Number.NaN));
    }

    if (includeLast && (outX.length === 0 || outX[outX.length - 1] !== Number(xValues[n - 1]))) {
        outX.push(Number(xValues[n - 1] ?? Number.NaN));
        outY.push(Number(yValues[n - 1] ?? Number.NaN));
    }

    return {
        x: new Float32Array(outX),
        y: new Float32Array(outY)
    };
}
