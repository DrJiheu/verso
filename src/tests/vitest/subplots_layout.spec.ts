import { computeSubplotViewports } from '../../layout/subplots';

describe('computeSubplotViewports', () => {
    it('returns row-major viewports with valid normalized bounds', () => {
        const viewports = computeSubplotViewports(2, 3, {
            gapX: 0.02,
            gapY: 0.03,
            padding: { top: 0.1, right: 0.05, bottom: 0.08, left: 0.07 }
        });

        expect(viewports).toHaveLength(6);
        expect(viewports[0].row).toBe(0);
        expect(viewports[0].col).toBe(0);
        expect(viewports[5].row).toBe(1);
        expect(viewports[5].col).toBe(2);

        for (const vp of viewports) {
            expect(vp.x).toBeGreaterThanOrEqual(0);
            expect(vp.y).toBeGreaterThanOrEqual(0);
            expect(vp.w).toBeGreaterThan(0);
            expect(vp.h).toBeGreaterThan(0);
            expect(vp.x + vp.w).toBeLessThanOrEqual(1);
            expect(vp.y + vp.h).toBeLessThanOrEqual(1);
        }
    });

    it('throws for invalid grid shapes', () => {
        expect(() => computeSubplotViewports(0, 2)).toThrow();
        expect(() => computeSubplotViewports(2, -1)).toThrow();
    });

    it('throws when padding and gaps consume full area', () => {
        expect(() => computeSubplotViewports(1, 2, { padding: { left: 0.6, right: 0.5 } })).toThrow();
        expect(() => computeSubplotViewports(2, 1, { padding: { top: 0.7, bottom: 0.4 } })).toThrow();
    });
});
