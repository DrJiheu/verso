import { computeHexbinBins } from '../../plots/hexbin';
import { summarizeBoxSamples } from '../../plots/boxplot';
import { computeViolinProfile } from '../../plots/violin';

describe('phase 8 statistical plots', () => {
    it('aggregates points into hex bins with counts', () => {
        const x = new Float32Array([0, 0.05, 2, 2.05, 2.1]);
        const y = new Float32Array([0, 0.04, 2, 2.02, 2.08]);
        const result = computeHexbinBins(x, y, { radius: 0.45, minCount: 1 });

        expect(result.bins.length).toBe(2);
        expect(result.bins.map((b) => b.count).sort((a, b) => a - b)).toEqual([2, 3]);
        expect(result.minCount).toBe(2);
        expect(result.maxCount).toBe(3);
    });

    it('computes robust box summaries and outliers', () => {
        const summary = summarizeBoxSamples([1, 2, 3, 4, 100], 1.5);
        expect(summary.q1).toBeCloseTo(2);
        expect(summary.median).toBeCloseTo(3);
        expect(summary.q3).toBeCloseTo(4);
        expect(summary.whiskerLow).toBe(1);
        expect(summary.whiskerHigh).toBe(4);
        expect(Array.from(summary.outliers)).toEqual([100]);
    });

    it('builds normalized violin density profiles', () => {
        const profile = computeViolinProfile([1, 2, 2, 3, 4, 4, 5], { points: 40 });
        expect(profile.y.length).toBe(40);
        expect(profile.density.length).toBe(40);
        const maxDensity = Math.max(...profile.density);
        expect(maxDensity).toBeCloseTo(1, 5);
        expect(profile.median).toBeCloseTo(3);
    });
});
