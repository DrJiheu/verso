import { describe, expect, it } from 'vitest';
import { buildStreamlines } from '../../plots/streamplot';

describe('streamplot helpers', () => {
    it('produces deterministic random-seeded streamlines', () => {
        const width = 20;
        const height = 20;
        const u = new Float32Array(width * height);
        const v = new Float32Array(width * height);
        for (let i = 0; i < u.length; i++) {
            u[i] = 1;
            v[i] = 0.4;
        }

        const opts = {
            width,
            height,
            extent: { xmin: 0, xmax: 10, ymin: 0, ymax: 10 },
            density: 8,
            seedMode: 'random' as const,
            randomSeed: 42,
            maxSteps: 40,
            minSpeed: 1e-6
        };
        const a = buildStreamlines(u, v, opts);
        const b = buildStreamlines(u, v, opts);
        expect(a.length).toBe(b.length);
        expect(Array.from(a[0].x)).toEqual(Array.from(b[0].x));
        expect(Array.from(a[0].y)).toEqual(Array.from(b[0].y));
    });

    it('supports bidirectional + adaptive integration controls', () => {
        const width = 16;
        const height = 16;
        const u = new Float32Array(width * height);
        const v = new Float32Array(width * height);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const i = y * width + x;
                u[i] = 0.8 + x * 0.02;
                v[i] = -0.5 + y * 0.03;
            }
        }

        const forward = buildStreamlines(u, v, {
            width,
            height,
            density: 5,
            maxSteps: 30,
            bidirectional: false
        });
        const bi = buildStreamlines(u, v, {
            width,
            height,
            density: 5,
            maxSteps: 30,
            bidirectional: true,
            adaptiveStep: true,
            integrator: 'rk2'
        });

        expect(forward.length).toBeGreaterThan(0);
        expect(bi.length).toBeGreaterThan(0);
        expect(bi[0].x.length).toBeGreaterThanOrEqual(forward[0].x.length);
    });
});
