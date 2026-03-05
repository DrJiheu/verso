import { buildRugSegments } from '../../plots/rug';

describe('rug plot geometry', () => {
    it('builds vertical x-axis rug segments on min side', () => {
        const values = new Float32Array([1, 2, 3]);
        const data = buildRugSegments(values, {
            axis: 'x',
            side: 'min',
            lengthFraction: 0.1,
            xmin: 0,
            xmax: 10,
            ymin: -5,
            ymax: 5,
            color: [0, 0, 0, 1]
        });

        // 3 segments * 8 floats
        expect(data.length).toBe(24);
        // First segment starts at y=-5 and ends at y=-4 (10% of span 10)
        expect(Array.from(data.slice(0, 4))).toEqual([1, -5, 1, -4]);
    });

    it('builds horizontal y-axis rug segments on max side', () => {
        const values = new Float32Array([0, 2]);
        const data = buildRugSegments(values, {
            axis: 'y',
            side: 'max',
            lengthFraction: 0.25,
            xmin: 0,
            xmax: 8,
            ymin: -2,
            ymax: 6,
            color: [1, 0, 0, 0.5]
        });

        // x-span=8, rug length=2, max side => [6,8]
        expect(Array.from(data.slice(0, 4))).toEqual([6, 0, 8, 0]);
        expect(Array.from(data.slice(8, 12))).toEqual([6, 2, 8, 2]);
    });

    it('filters non-finite values', () => {
        const values = new Float32Array([1, Number.NaN, 2, Number.POSITIVE_INFINITY]);
        const data = buildRugSegments(values, {
            axis: 'x',
            side: 'min',
            lengthFraction: 0.05,
            xmin: 0,
            xmax: 4,
            ymin: 0,
            ymax: 4,
            color: [0, 0, 0, 1]
        });

        // finite values are 1 and 2 only => 2 segments
        expect(data.length).toBe(16);
    });
});
