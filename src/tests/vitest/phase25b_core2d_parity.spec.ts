import { describe, expect, it } from 'vitest';
import { normalizeLineOpts } from '../../plots/lines';
import { buildStepData } from '../../plots/step';
import { normalizeBandOpts } from '../../plots/band';
import { normalizeBarOpts } from '../../plots/bar';
import { normalizeHistOpts } from '../../plots/hist';
import { normalizeErrorbarOpts } from '../../plots/errorbars';
import { normalizeCandlestickOpts } from '../../plots/candlestick';
import { computeStackedSeries, normalizeStackedAreaOpts } from '../../plots/stacked_area';

describe('phase25b core 2d parity', () => {
    it('normalizes line colorrange + nan aliases', () => {
        const normalized = normalizeLineOpts({
            colorrange: [2, 8],
            nanColor: '#555'
        });
        expect(normalized.vmin).toBe(2);
        expect(normalized.vmax).toBe(8);
        expect(normalized.nan_color).toBe('#555');
    });

    it('builds distinct pre/post step geometry', () => {
        const x = new Float32Array([0, 1, 2]);
        const y = new Float32Array([10, 20, 15]);
        const pre = buildStepData(x, y, 'pre');
        const post = buildStepData(x, y, 'post');
        expect(Array.from(pre.xs)).toEqual([0, 0, 1, 1, 2]);
        expect(Array.from(pre.ys)).toEqual([10, 20, 20, 15, 15]);
        expect(Array.from(post.xs)).toEqual([0, 1, 1, 2, 2]);
        expect(Array.from(post.ys)).toEqual([10, 10, 20, 20, 15]);
    });

    it('normalizes band aliases for fill/label/order', () => {
        const normalized = normalizeBandOpts({
            label: 'Band A',
            fillcolor: '#ff0000',
            fillalpha: 0.25,
            zorder: 4
        });
        expect(normalized.name).toBe('Band A');
        expect(normalized.color).toBe('#ff0000');
        expect(normalized.opacity).toBe(0.25);
        expect(normalized.zOrder).toBe(4);
    });

    it('normalizes bar color-mapping aliases', () => {
        const normalized = normalizeBarOpts({
            fillcolor: '#00ff00',
            alpha: 0.5,
            zorder: 7,
            colorrange: [1, 9],
            nanColor: '#999'
        });
        expect(normalized.color).toBe('#00ff00');
        expect(normalized.opacity).toBe(0.5);
        expect(normalized.zOrder).toBe(7);
        expect(normalized.vmin).toBe(1);
        expect(normalized.vmax).toBe(9);
        expect(normalized.nan_color).toBe('#999');
    });

    it('normalizes histogram density/normalization compatibility', () => {
        expect(normalizeHistOpts({ density: true }).normalization).toBe('density');
        expect(normalizeHistOpts({ normalization: 'density' }).density).toBe(true);
    });

    it('normalizes errorbar linewidth/alpha aliases', () => {
        const normalized = normalizeErrorbarOpts({
            label: 'Err',
            linewidth: 3,
            xErr: 0.2,
            yErr: 0.4,
            alpha: 0.6,
            zorder: 5
        });
        expect(normalized.name).toBe('Err');
        expect(normalized.width).toBe(3);
        expect(normalized.xerr).toBe(0.2);
        expect(normalized.yerr).toBe(0.4);
        expect(normalized.opacity).toBe(0.6);
        expect(normalized.zOrder).toBe(5);
    });

    it('normalizes candlestick alias palette fields', () => {
        const normalized = normalizeCandlestickOpts({
            label: 'OHLC',
            upcolor: '#0f0',
            downcolor: '#f00',
            wickcolor: '#222',
            alpha: 0.75,
            zorder: 8
        });
        expect(normalized.name).toBe('OHLC');
        expect(normalized.upColor).toBe('#0f0');
        expect(normalized.downColor).toBe('#f00');
        expect(normalized.wickColor).toBe('#222');
        expect(normalized.opacity).toBe(0.75);
        expect(normalized.zOrder).toBe(8);
    });

    it('computes stacked series with expand offset normalization', () => {
        const a = new Float32Array([1, 1, 2]);
        const b = new Float32Array([1, 3, 2]);
        const out = computeStackedSeries([a, b], { stackOffset: 'expand' });
        for (let i = 0; i < 3; i++) {
            expect(out[1].upper[i]).toBeCloseTo(1, 6);
        }
    });

    it('normalizes stacked area shared aliases', () => {
        const normalized = normalizeStackedAreaOpts({
            label: 'Stack',
            alpha: 0.4,
            zorder: 2
        });
        expect(normalized.name).toBe('Stack');
        expect(normalized.opacity).toBe(0.4);
        expect(normalized.zOrder).toBe(2);
    });
});
