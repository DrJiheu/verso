import { Axis } from '../../scene/axis';
import { exportChartState, importChartState } from '../../data/chart_state';

describe('chart state 3d round-trip', () => {
    it('preserves camera3d state across export/import', () => {
        const source = new Axis();
        source.enable3D({
            projection: 'orthographic',
            target: [2, 3, 4],
            yaw: 0.6,
            pitch: 0.2,
            distance: 32,
            fovDeg: 55,
            near: 0.02,
            far: 2500,
            orthoSize: 18
        });
        source.set3DAxisBoxOptions({
            showTicks: false,
            showLabels: true,
            labelScale: 1.4,
            zTitle: 'Depth'
        });

        const snapshot = exportChartState([source], { includeAnnotations: false });
        expect(snapshot.axes[0].camera3d?.enabled).toBe(true);
        expect(snapshot.axes[0].axis3dBox?.showTicks).toBe(false);
        expect(snapshot.axes[0].axis3dBox?.zTitle).toBe('Depth');

        const target = new Axis();
        const result = importChartState([target], snapshot);
        expect(result.appliedAxes).toBe(1);
        expect(target.is3D).toBe(true);
        expect(target.camera3D?.projection).toBe('orthographic');
        expect(target.camera3D?.target).toEqual([2, 3, 4]);
        expect(target.camera3D?.distance).toBeCloseTo(32, 6);
        expect(target.camera3D?.orthoSize).toBeCloseTo(18, 6);
        expect(target.camera3D?.fovDeg).toBeCloseTo(55, 6);
        const box = target.get3DAxisBoxOptions();
        expect(box.showTicks).toBe(false);
        expect(box.labelScale).toBeCloseTo(1.4, 6);
        expect(box.zTitle).toBe('Depth');
    });
});
