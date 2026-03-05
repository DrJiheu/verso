import { Axis } from '../../scene/axis';
import { GPUAxisLabels } from '../../text/gpu-labels';
import { resolveAxis3DAnchorFrame } from '../../plots/axis3d_box';

describe('axis3d box labels', () => {
    it('projects deterministic 3d axis titles/ticks into text entries', () => {
        const axis = new Axis();
        axis.enable3D({
            target: [0, 0, 0],
            yaw: 0.72,
            pitch: 0.32,
            distance: 18
        });
        axis.xTitle = 'X Axis';
        axis.yTitle = 'Y Axis';
        axis.addPlot({
            id: 'dummy3d',
            compile: () => [],
            dispose: () => void 0,
            setOpts: () => void 0,
            opts: {},
            getBounds3D: () => ({ xmin: -3, xmax: 4, ymin: -2, ymax: 6, zmin: -1, zmax: 5 })
        } as any);

        const labels = new GPUAxisLabels(axis);
        const entries = labels.getTextEntries(1024, 768, 1);

        expect(entries.some((e) => e.id === 'axis3d-x-title')).toBe(true);
        expect(entries.some((e) => e.id === 'axis3d-y-title')).toBe(true);
        expect(entries.some((e) => e.id === 'axis3d-z-title')).toBe(true);
        expect(entries.some((e) => e.id.startsWith('axis3d-x-tick-'))).toBe(true);
        expect(entries.some((e) => e.id.startsWith('axis3d-y-tick-'))).toBe(true);
        expect(entries.some((e) => e.id.startsWith('axis3d-z-tick-'))).toBe(true);
    });

    it('respects 3d axis-label visibility toggles', () => {
        const axis = new Axis();
        axis.enable3D();
        axis.addPlot({
            id: 'dummy3d',
            compile: () => [],
            dispose: () => void 0,
            setOpts: () => void 0,
            opts: {},
            getBounds3D: () => ({ xmin: 0, xmax: 2, ymin: 0, ymax: 2, zmin: 0, zmax: 2 })
        } as any);
        axis.set3DAxisBoxOptions({ showLabels: false });
        const labels = new GPUAxisLabels(axis);
        const entries = labels.getTextEntries(640, 480, 1);
        expect(entries.some((e) => e.id.startsWith('axis3d-'))).toBe(false);
    });

    it('chooses nearest-corner anchor for 3d axis frame', () => {
        const bounds = { xmin: -1, xmax: 1, ymin: -2, ymax: 2, zmin: -3, zmax: 3 };
        const frameA = resolveAxis3DAnchorFrame(bounds, [9, 9, 9]);
        expect(frameA.origin).toEqual([1, 2, 3]);

        const frameB = resolveAxis3DAnchorFrame(bounds, [-9, -9, -9]);
        expect(frameB.origin).toEqual([-1, -2, -3]);
    });
});
