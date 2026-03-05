import { describe, expect, it } from 'vitest';
import { computeDensity1DProfile, computeDensity2DGrid } from '../../plots/density';

describe('density helpers', () => {
    it('builds deterministic 1d density profile', () => {
        const values = new Float32Array([-2, -1, -0.5, 0, 0.5, 1, 2]);
        const profile = computeDensity1DProfile(values, { points: 64 });
        expect(profile.x.length).toBe(64);
        expect(profile.y.length).toBe(64);
        expect(profile.bandwidth).toBeGreaterThan(0);

        let maxIdx = 0;
        for (let i = 1; i < profile.y.length; i++) {
            if (profile.y[i] > profile.y[maxIdx]) maxIdx = i;
        }
        expect(profile.x[maxIdx]).toBeCloseTo(0, 0);
    });

    it('builds deterministic 2d density grid', () => {
        const x = new Float32Array([
            -0.2, 0.0, 0.1, 0.05, -0.1,
            1.8, 2.0, 2.1
        ]);
        const y = new Float32Array([
            0.0, 0.1, -0.1, 0.05, 0.02,
            1.9, 2.0, 2.05
        ]);
        const grid = computeDensity2DGrid(x, y, { width: 32, height: 32, normalize: 'max' });
        expect(grid.values.length).toBe(32 * 32);
        expect(grid.bandwidthX).toBeGreaterThan(0);
        expect(grid.bandwidthY).toBeGreaterThan(0);

        let maxValue = 0;
        for (let i = 0; i < grid.values.length; i++) {
            if (grid.values[i] > maxValue) maxValue = grid.values[i];
        }
        expect(maxValue).toBeCloseTo(1, 5);
    });
});
