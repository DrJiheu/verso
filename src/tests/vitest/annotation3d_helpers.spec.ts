import { Axis } from '../../scene/axis';
import {
    distance3D,
    pointMarker3d,
    segmentDistance3d,
    planeNote3d
} from '../../plots/annotation3d';

describe('annotation3d helpers', () => {
    const prevUsage = (globalThis as any).GPUBufferUsage;

    beforeAll(() => {
        if (!(globalThis as any).GPUBufferUsage) {
            (globalThis as any).GPUBufferUsage = {
                VERTEX: 1,
                INDEX: 2,
                COPY_DST: 4,
                UNIFORM: 8
            };
        }
    });

    afterAll(() => {
        (globalThis as any).GPUBufferUsage = prevUsage;
    });

    it('computes deterministic segment distance', () => {
        expect(distance3D([0, 0, 0], [3, 4, 12])).toBeCloseTo(13, 6);
    });

    it('updates primitive annotation state through APIs', () => {
        const axis = new Axis();
        const point = pointMarker3d(axis, [1, 2, 3], { name: 'P' });
        const segment = segmentDistance3d(axis, [0, 0, 0], [1, 0, 0], { name: 'S' });
        const plane = planeNote3d(axis, [0, 0, 0], [1, 0, 0], [0, 1, 0], { name: 'Plane' });

        point.setPoint([2, 4, 6]);
        segment.setEndpoints([0, 0, 0], [0, 3, 4]);
        plane.setPlane([1, 1, 1], [2, 0, 0], [0, 2, 0]);

        expect(point.getPoint()).toEqual([2, 4, 6]);
        expect(segment.distance()).toBeCloseTo(5, 6);
        expect(segment.getEndpoints().b).toEqual([0, 3, 4]);
        expect(plane.getPlane().origin).toEqual([1, 1, 1]);

        point.dispose();
        segment.dispose();
        plane.dispose();
        axis.dispose();
    });

    it('keeps annotation edit APIs stable after camera movement', () => {
        const axis = new Axis();
        axis.enable3D({
            projection: 'orthographic',
            target: [0, 0, 0],
            yaw: 0.8,
            pitch: 0.35,
            distance: 14
        });

        const point = pointMarker3d(axis, [0, 0, 0], { name: 'P3D' });
        const segment = segmentDistance3d(axis, [0, 0, 0], [1, 1, 1], { name: 'S3D' });
        const plane = planeNote3d(axis, [0, 0, 0], [1, 0, 0], [0, 1, 0], { name: 'Plane3D' });

        axis.camera3D?.orbit(24, -18);
        axis.camera3D?.pan(12, -9, 800);
        axis.camera3D?.dolly(-120);

        point.setPoint([3, 2, 1]);
        segment.setEndpoints([1, 1, 1], [4, 5, 1]);
        plane.setPlane([2, 2, 2], [3, 0, 0], [0, 3, 0]);

        expect(point.getPoint()).toEqual([3, 2, 1]);
        expect(segment.distance()).toBeCloseTo(5, 6);
        expect(plane.getPlane().origin).toEqual([2, 2, 2]);

        point.dispose();
        segment.dispose();
        plane.dispose();
        axis.dispose();
    });
});
