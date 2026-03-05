import { Camera3D } from '../../scene/camera3d';

describe('Camera3D', () => {
    it('produces finite view-projection matrices', () => {
        const cam = new Camera3D({
            target: [1, 2, 3],
            yaw: 0.7,
            pitch: 0.4,
            distance: 12
        });
        const vp = cam.getViewProjectionMatrix(16 / 9);
        expect(vp).toHaveLength(16);
        for (const v of vp) {
            expect(Number.isFinite(v)).toBe(true);
        }
    });

    it('clamps pitch during orbit and updates version', () => {
        const cam = new Camera3D({ pitch: 0 });
        const before = cam.version.get();
        cam.orbit(0, -100000);
        expect(cam.pitch).toBeLessThanOrEqual(Math.PI * 0.495);
        expect(cam.pitch).toBeGreaterThanOrEqual(-Math.PI * 0.495);
        expect(cam.version.get()).toBeGreaterThan(before);
    });

    it('supports orthographic projection and pan/dolly updates', () => {
        const cam = new Camera3D({
            projection: 'orthographic',
            orthoSize: 10,
            distance: 20
        });
        const beforeTarget = [...cam.target] as [number, number, number];
        cam.pan(20, -10, 800);
        expect(cam.target).not.toEqual(beforeTarget);
        const beforeOrtho = cam.orthoSize;
        cam.dolly(120);
        expect(cam.orthoSize).not.toBe(beforeOrtho);
        const proj = cam.getProjectionMatrix(1.5);
        expect(proj).toHaveLength(16);
    });
});

