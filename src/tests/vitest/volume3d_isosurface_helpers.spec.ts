import { describe, expect, it } from 'vitest';
import { buildVolumePointCloud } from '../../plots/volume3d';
import { buildIsoSurfaceVoxelGeometry } from '../../plots/isosurface3d';

describe('volume3d helpers', () => {
    it('builds deterministic maxip point cloud', () => {
        const values = new Float32Array([
            0.1, 0.5,
            0.4, 0.2,
            0.6, 0.3,
            0.2, 0.9
        ]); // w=2,h=2,d=2

        const cloud = buildVolumePointCloud(values, {
            width: 2,
            height: 2,
            depth: 2,
            mode: 'maxip',
            colormap: 'viridis'
        });

        expect(cloud.x.length).toBe(4);
        expect(cloud.y.length).toBe(4);
        expect(cloud.z.length).toBe(4);
        expect(cloud.colors.length).toBe(16);
        expect(cloud.vmax).toBeCloseTo(0.9, 6);
        expect(cloud.vmin).toBeCloseTo(0.1, 6);
    });

    it('builds deterministic axis slice with clipping', () => {
        const values = new Float32Array(3 * 3 * 3);
        for (let i = 0; i < values.length; i++) values[i] = i;

        const cloud = buildVolumePointCloud(values, {
            width: 3,
            height: 3,
            depth: 3,
            mode: 'slice',
            sliceAxis: 'z',
            sliceIndex: 1,
            clip: { xmin: 0.5, xmax: 1.5, ymin: 0.5, ymax: 1.5 },
            xRange: [0, 2],
            yRange: [0, 2],
            zRange: [0, 2]
        });

        expect(cloud.x.length).toBe(1);
        expect(cloud.y.length).toBe(1);
        expect(cloud.z.length).toBe(1);
        expect(cloud.x[0]).toBeCloseTo(1, 6);
        expect(cloud.y[0]).toBeCloseTo(1, 6);
        expect(cloud.z[0]).toBeCloseTo(1, 6);
    });
});

describe('isosurface helpers', () => {
    it('emits voxel boundary faces for a single occupied voxel', () => {
        const values = new Float32Array(2 * 2 * 2);
        values[0] = 1;
        const geom = buildIsoSurfaceVoxelGeometry(values, {
            width: 2,
            height: 2,
            depth: 2,
            isoLevel: 0.5
        });

        expect(geom.vertices.length).toBe(24 * 3);
        expect(geom.indices.length).toBe(6 * 6);
    });

    it('respects clipping and max-face limits', () => {
        const values = new Float32Array(4 * 4 * 4);
        values.fill(1);
        const geom = buildIsoSurfaceVoxelGeometry(values, {
            width: 4,
            height: 4,
            depth: 4,
            isoLevel: 0.5,
            clip: { xmin: 1000 },
            maxFaces: 2
        });

        expect(geom.vertices.length).toBe(0);
        expect(geom.indices.length).toBe(0);
    });
});
