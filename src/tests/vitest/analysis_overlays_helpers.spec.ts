import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Axis } from '../../scene/axis';
import { buildVectorGrid, densityContourOverlay } from '../../plots/analysis_overlays';

describe('analysis overlay helpers', () => {
    const prevUsage = (globalThis as any).GPUBufferUsage;

    beforeAll(() => {
        if (!(globalThis as any).GPUBufferUsage) {
            (globalThis as any).GPUBufferUsage = {
                VERTEX: 1,
                INDEX: 2,
                COPY_DST: 4,
                UNIFORM: 8,
                STORAGE: 16
            };
        }
    });

    afterAll(() => {
        (globalThis as any).GPUBufferUsage = prevUsage;
    });

    it('builds deterministic vector grid with stride', () => {
        const grid = buildVectorGrid(5, 4, { xmin: 0, xmax: 4, ymin: 0, ymax: 3 }, 2);
        expect(Array.from(grid.x)).toEqual([0, 2, 4, 0, 2, 4]);
        expect(Array.from(grid.y)).toEqual([0, 0, 0, 2, 2, 2]);
    });

    it('creates disposable density+contour overlay group', () => {
        const axis = new Axis();
        const x = new Float32Array([0, 0.2, 0.4, 1.8, 2.0, 2.1]);
        const y = new Float32Array([0, 0.1, -0.1, 1.8, 2.0, 2.2]);

        const group = densityContourOverlay(axis, x, y, {
            width: 32,
            height: 28,
            showPoints: true,
            pointSample: 4
        });

        expect(group.density).toBeTruthy();
        expect(group.points).toBeTruthy();
        group.dispose();
        axis.dispose();
    });
});
