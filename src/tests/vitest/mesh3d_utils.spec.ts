import { buildWireframeIndices, computeVertexNormals } from '../../plots/mesh3d';

describe('mesh3d helpers', () => {
    it('computes normals for a single triangle', () => {
        const vertices = new Float32Array([
            0, 0, 0,
            1, 0, 0,
            0, 1, 0
        ]);
        const indices = new Uint32Array([0, 1, 2]);
        const normals = computeVertexNormals(vertices, indices);
        expect(normals).toHaveLength(vertices.length);
        for (let i = 0; i < normals.length; i += 3) {
            expect(Math.abs(normals[i + 0])).toBeLessThan(1e-6);
            expect(Math.abs(normals[i + 1])).toBeLessThan(1e-6);
            expect(normals[i + 2]).toBeGreaterThan(0.99);
        }
    });

    it('builds wireframe edges from triangle indices', () => {
        const tri = new Uint32Array([0, 1, 2, 2, 1, 3]);
        const wire = buildWireframeIndices(tri);
        expect(Array.from(wire)).toEqual([
            0, 1, 1, 2, 2, 0,
            2, 1, 1, 3, 3, 2
        ]);
    });
});

