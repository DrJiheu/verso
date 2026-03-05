import { computeStackedSeries } from '../../plots/stacked_area';
import { buildCandlestickGeometry } from '../../plots/candlestick';
import { formatTooltipTemplate } from '../../plots/tooltip';

describe('phase 8 parity helpers', () => {
    it('computes cumulative stacked bounds', () => {
        const s0 = new Float32Array([1, 2, 3]);
        const s1 = new Float32Array([4, 5, 6]);
        const stacks = computeStackedSeries([s0, s1]);

        expect(stacks).toHaveLength(2);
        expect(Array.from(stacks[0].lower)).toEqual([0, 0, 0]);
        expect(Array.from(stacks[0].upper)).toEqual([1, 2, 3]);
        expect(Array.from(stacks[1].lower)).toEqual([1, 2, 3]);
        expect(Array.from(stacks[1].upper)).toEqual([5, 7, 9]);
    });

    it('builds candlestick geometry with wick + body per item', () => {
        const geometry = buildCandlestickGeometry(
            new Float32Array([1, 2]),
            new Float32Array([10, 8]),
            new Float32Array([12, 10]),
            new Float32Array([9, 6]),
            new Float32Array([11, 7]),
            { width: 0.5, wickWidth: 0.1 }
        );

        // 2 candles -> 4 rectangles (wick + body for each)
        expect(geometry.instanceCount).toBe(4);
        // Each rectangle instance uses 8 floats.
        expect(geometry.instanceData.length).toBe(32);
    });

    it('formats template-based tooltips consistently', () => {
        const ohlc = formatTooltipTemplate('ohlc', {
            name: 'Price',
            index: 1,
            x: 2,
            data: {
                open: new Float32Array([10, 11]),
                high: new Float32Array([12, 13]),
                low: new Float32Array([9, 10]),
                close: new Float32Array([11, 12])
            }
        }, { precision: 2 });
        expect(ohlc).toContain('Price');
        expect(ohlc).toContain('O=11.00');
        expect(ohlc).toContain('C=12.00');

        const range = formatTooltipTemplate('range', {
            name: 'Band',
            index: 0,
            x: 5,
            data: {
                y1: new Float32Array([1]),
                y2: new Float32Array([3])
            }
        }, { precision: 1 });
        expect(range).toContain('Band');
        expect(range).toContain('y=[1.0, 3.0]');
    });

    it('supports locale-aware tooltip formatting', () => {
        const out = formatTooltipTemplate('xy', {
            name: 'Localized',
            index: 0,
            x: 12.5,
            y: 3.25
        }, { precision: 1, locale: 'de-DE' });

        expect(out).toContain('Localized');
        expect(out).toContain('x=12,5');
        expect(out).toContain('y=3,3');
    });
});
