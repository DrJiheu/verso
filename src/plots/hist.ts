import { Axis } from '../scene/axis';
import { bars, normalizeBarOpts, type BarPlot, type BarOpts } from './bar';
import { normalizeCommonPlotOpts } from './common_opts';

export interface HistOpts extends BarOpts {
    bins?: number;
    range?: [number, number];
    density?: boolean;
    normalization?: 'count' | 'probability' | 'density';
}

export function normalizeHistOpts(opts: HistOpts = {}): HistOpts {
    const normalized: HistOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.density === true && opts.normalization === undefined) {
        normalized.normalization = 'density';
    }
    if (opts.normalization === 'density') normalized.density = true;
    return normalized;
}

export function hist(axis: Axis, data: Float32Array, opts: HistOpts = {}): BarPlot {
    const normalizedOpts = normalizeHistOpts(opts);
    const bins = Math.max(1, Math.floor(normalizedOpts.bins ?? 20));
    let min = normalizedOpts.range ? normalizedOpts.range[0] : Infinity;
    let max = normalizedOpts.range ? normalizedOpts.range[1] : -Infinity;
    if (!normalizedOpts.range) {
        for (let i = 0; i < data.length; i++) {
            const v = data[i];
            if (!isFinite(v)) continue;
            if (v < min) min = v;
            if (v > max) max = v;
        }
    }
    if (!isFinite(min) || !isFinite(max) || min === max) {
        min = 0;
        max = 1;
    }
    const binWidth = (max - min) / bins;
    const counts = new Float32Array(bins);
    for (let i = 0; i < data.length; i++) {
        const v = data[i];
        if (!isFinite(v)) continue;
        const idx = Math.min(bins - 1, Math.max(0, Math.floor((v - min) / binWidth)));
        counts[idx] += 1;
    }
    const normalization = normalizedOpts.normalization ?? (normalizedOpts.density ? 'density' : 'count');
    if (normalization !== 'count') {
        const total = counts.reduce((a, b) => a + b, 0);
        if (total > 0) {
            for (let i = 0; i < counts.length; i++) {
                counts[i] = normalization === 'density'
                    ? (counts[i] / total / binWidth)
                    : (counts[i] / total);
            }
        }
    }

    const x = new Float32Array(bins);
    for (let i = 0; i < bins; i++) {
        x[i] = min + (i + 0.5) * binWidth;
    }
    const barOpts: BarOpts = normalizeBarOpts({ ...normalizedOpts, width: binWidth });
    return bars(axis, x, counts, barOpts);
}
