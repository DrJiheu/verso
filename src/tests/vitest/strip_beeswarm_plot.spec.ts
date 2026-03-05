import { Axis } from '../../scene/axis';
import { beeswarmLite, buildBeeswarmLitePositions, buildStripPositions, strip } from '../../plots/strip';

describe('strip and beeswarm-lite helpers', () => {
    beforeAll(() => {
        if (!(globalThis as any).GPUBufferUsage) {
            (globalThis as any).GPUBufferUsage = {
                MAP_READ: 1 << 0,
                MAP_WRITE: 1 << 1,
                COPY_SRC: 1 << 2,
                COPY_DST: 1 << 3,
                INDEX: 1 << 4,
                VERTEX: 1 << 5,
                UNIFORM: 1 << 6,
                STORAGE: 1 << 7,
                INDIRECT: 1 << 8,
                QUERY_RESOLVE: 1 << 9
            };
        }
    });

    it('buildStripPositions is deterministic for a fixed seed', () => {
        const centers = new Float32Array([1, 2]);
        const samples = [
            new Float32Array([10, 11, 12]),
            new Float32Array([20, 21])
        ];

        const a = buildStripPositions(centers, samples, { jitter: 0.2, seed: 42 });
        const b = buildStripPositions(centers, samples, { jitter: 0.2, seed: 42 });

        expect(Array.from(a.x)).toEqual(Array.from(b.x));
        expect(Array.from(a.y)).toEqual(Array.from(b.y));
    });

    it('buildStripPositions supports horizontal orientation', () => {
        const out = buildStripPositions(
            new Float32Array([3]),
            [new Float32Array([1, 2])],
            { orientation: 'horizontal', jitter: 0 }
        );
        expect(Array.from(out.x)).toEqual([1, 2]);
        expect(Array.from(out.y)).toEqual([3, 3]);
    });

    it('buildBeeswarmLitePositions spreads dense equal-value points within bounds', () => {
        const out = buildBeeswarmLitePositions(
            new Float32Array([1]),
            [new Float32Array([2, 2, 2, 2, 2])],
            { spread: 0.4, pointRadius: 0.1, binSize: 0.01 }
        );

        const xs = Array.from(out.x).sort((a, b) => a - b);
        const rounded = xs.map((v) => Number(v.toFixed(3)));
        expect(rounded).toEqual([0.8, 0.9, 1, 1.1, 1.2]);
        expect(Array.from(out.y)).toEqual([2, 2, 2, 2, 2]);
    });

    it('composes strip and beeswarm-lite plots onto an axis', () => {
        const axis = new Axis();
        const a = strip(axis, new Float32Array([0]), [new Float32Array([1, 2, 3])], { jitter: 0.1 });
        const b = beeswarmLite(axis, new Float32Array([1]), [new Float32Array([4, 5, 6])], { spread: 0.25 });

        expect(axis.plots.includes(a)).toBe(true);
        expect(axis.plots.includes(b)).toBe(true);
    });
});
