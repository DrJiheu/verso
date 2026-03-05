import { buildMeshInstanceData } from '../../plots/mesh_instances3d';

describe('mesh_instances3d helpers', () => {
    it('packs position + scale into deterministic instance data', () => {
        const positions = new Float32Array([
            1, 2, 3,
            -4, 5, -6
        ]);
        const scales = new Float32Array([0.5, 2.0]);
        const packed = buildMeshInstanceData(positions, scales);
        expect(Array.from(packed)).toEqual([
            1, 2, 3, 0.5,
            -4, 5, -6, 2
        ]);
    });
});
