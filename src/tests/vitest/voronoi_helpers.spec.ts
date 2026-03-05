import { describe, expect, it } from 'vitest';
import { computeVoronoiCells } from '../../plots/voronoi';

function polygonCentroid(poly: Float32Array): { x: number; y: number } {
    const n = Math.floor(poly.length / 2);
    if (n === 0) return { x: 0, y: 0 };
    let x = 0;
    let y = 0;
    for (let i = 0; i < n; i++) {
        x += poly[i * 2 + 0];
        y += poly[i * 2 + 1];
    }
    return { x: x / n, y: y / n };
}

describe('voronoi helpers', () => {
    it('computes deterministic 2-site split inside explicit extent', () => {
        const x = new Float32Array([0, 2]);
        const y = new Float32Array([0.5, 0.5]);
        const cells = computeVoronoiCells(x, y, {
            extent: { xmin: 0, xmax: 2, ymin: 0, ymax: 1 },
            maxSites: 8
        });
        expect(cells.length).toBe(2);

        const c0 = polygonCentroid(cells[0].polygon);
        const c1 = polygonCentroid(cells[1].polygon);
        expect(c0.x).toBeLessThan(1);
        expect(c1.x).toBeGreaterThan(1);

        const areaSum = cells.reduce((acc, c) => acc + c.area, 0);
        expect(areaSum).toBeCloseTo(2, 6);
    });

    it('drops non-finite sites and keeps finite cells', () => {
        const x = new Float32Array([0, 1, Number.NaN, 2]);
        const y = new Float32Array([0, 1, 2, Number.POSITIVE_INFINITY]);
        const cells = computeVoronoiCells(x, y, { maxSites: 16 });
        expect(cells.length).toBeGreaterThan(0);
        for (const cell of cells) {
            expect(Number.isFinite(cell.siteX)).toBe(true);
            expect(Number.isFinite(cell.siteY)).toBe(true);
            expect(cell.polygon.length).toBeGreaterThanOrEqual(6);
        }
    });
});
