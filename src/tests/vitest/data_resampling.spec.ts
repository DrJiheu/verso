import { resampleSeriesStride, windowedAggregateSeries } from '../../data/resampling';

describe('data resampling helpers', () => {
    it('computes windowed mean with counts', () => {
        const x = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7]);
        const y = new Float32Array([2, 4, 6, 8, 10, 12, 14, 16]);
        const out = windowedAggregateSeries(x, y, {
            windowSize: 4,
            step: 2,
            mode: 'mean',
            align: 'center'
        });

        expect(Array.from(out.x)).toEqual([1, 3, 5]);
        expect(Array.from(out.y)).toEqual([5, 9, 13]);
        expect(Array.from(out.counts)).toEqual([4, 4, 4]);
    });

    it('supports non-dropping partial windows', () => {
        const x = new Float32Array([0, 1, 2, 3, 4]);
        const y = new Float32Array([5, 4, 3, 2, 1]);
        const out = windowedAggregateSeries(x, y, {
            windowSize: 3,
            step: 2,
            mode: 'max',
            align: 'end',
            dropPartial: false
        });

        expect(Array.from(out.x)).toEqual([2, 4, 4]);
        expect(Array.from(out.y)).toEqual([5, 3, 1]);
        expect(Array.from(out.counts)).toEqual([3, 3, 1]);
    });

    it('resamples large series with fixed max points', () => {
        const x = new Float32Array(1000);
        const y = new Float32Array(1000);
        for (let i = 0; i < 1000; i++) {
            x[i] = i;
            y[i] = Math.sin(i * 0.01);
        }

        const out = resampleSeriesStride(x, y, { maxPoints: 64 });
        expect(out.x.length).toBeLessThanOrEqual(65);
        expect(out.y.length).toBe(out.x.length);
        expect(out.x[0]).toBe(0);
        expect(out.x[out.x.length - 1]).toBe(999);
    });
});
