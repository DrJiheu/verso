import { buildSurface3DGeometry } from '../../plots/surface3d';

describe('surface3d geometry', () => {
    it('builds deterministic geometry for a 2x2 grid', () => {
        const values = new Float32Array([
            1, 2,
            3, 4
        ]);
        const geom = buildSurface3DGeometry(values, {
            width: 2,
            height: 2
        });

        expect(Array.from(geom.vertices)).toEqual([
            0, 0, 1,
            1, 0, 2,
            0, 1, 3,
            1, 1, 4
        ]);
        expect(Array.from(geom.indices)).toEqual([0, 2, 1, 1, 2, 3]);
    });

    it('applies ranges and z transform', () => {
        const values = new Float32Array([0, 1, 2, 3]);
        const geom = buildSurface3DGeometry(values, {
            width: 2,
            height: 2,
            xRange: [10, 20],
            yRange: [-1, 1],
            zScale: 2,
            zOffset: 5
        });
        expect(Array.from(geom.vertices)).toEqual([
            10, -1, 5,
            20, -1, 7,
            10, 1, 9,
            20, 1, 11
        ]);
    });

    it('throws when input data is too short', () => {
        expect(() => buildSurface3DGeometry(new Float32Array([1, 2, 3]), {
            width: 2,
            height: 2
        })).toThrow(/requires at least/);
    });
});

