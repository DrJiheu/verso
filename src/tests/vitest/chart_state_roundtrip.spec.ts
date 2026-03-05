import { Axis } from '../../scene/axis';
import { AnnotationManager } from '../../ui/annotations';
import { exportChartState, importChartState } from '../../data/chart_state';
import { chartStateFixtureV1 } from '../fixtures/chart_state_roundtrip_fixtures';

type AxisEnv = {
    axis: Axis;
    annotations: AnnotationManager;
    container: HTMLDivElement;
    cleanup: () => void;
};

function createAxisEnv(): AxisEnv {
    const rect = new DOMRect(0, 0, 960, 640);
    const container = document.createElement('div');
    container.style.position = 'relative';
    container.style.width = '960px';
    container.style.height = '640px';
    (container as any).getBoundingClientRect = () => rect;
    document.body.appendChild(container);

    const axis = new Axis();
    axis.setOpts({
        viewport: { x: 0, y: 0, w: 1, h: 1 },
        margins: { left: 60, right: 16, top: 18, bottom: 40 }
    });
    axis.limits.xmin.set(0);
    axis.limits.xmax.set(10);
    axis.limits.ymin.set(-1);
    axis.limits.ymax.set(1);

    const annotations = new AnnotationManager(axis, container);
    axis.annotations = annotations;

    return {
        axis,
        annotations,
        container,
        cleanup: () => {
            annotations.dispose();
            container.remove();
        }
    };
}

describe('chart state round-trip', () => {
    it('round-trips axis+annotation snapshot across environments', () => {
        const source = createAxisEnv();
        const target = createAxisEnv();
        try {
            source.axis.title = 'Source Axis';
            source.axis.xTitle = 'x';
            source.axis.yTitle = 'y';
            source.axis.xScale = 'linear';
            source.axis.yScale = 'linear';
            source.axis.limits.xmin.set(-4);
            source.axis.limits.xmax.set(42);
            source.axis.limits.ymin.set(2);
            source.axis.limits.ymax.set(88);
            source.axis.setCategories('x', ['A', 'B', 'C'], { setLimits: false });
            source.axis.setOpts({
                theme: {
                    xLabels: { format: 'eng' },
                    yLabels: { format: 'si' }
                }
            });
            source.annotations.addText({ id: 'rt-text', x: 5, y: 6, text: 'hello' });
            source.annotations.addBand({ id: 'rt-band', axis: 'x', min: 3, max: 7, opacity: 0.2 });

            const snapshot = exportChartState([source.axis], { includeAnnotations: true });
            const importResult = importChartState([target.axis], snapshot);

            expect(importResult.appliedAxes).toBe(1);
            const roundTripped = exportChartState([target.axis], { includeAnnotations: true });
            expect(roundTripped.chartStateSchemaVersion).toBe(snapshot.chartStateSchemaVersion);
            expect(roundTripped.axes).toHaveLength(1);
            expect(roundTripped.axes[0].limits).toEqual(snapshot.axes[0].limits);
            expect(roundTripped.axes[0].secondaryLimits).toEqual(snapshot.axes[0].secondaryLimits);
            expect(roundTripped.axes[0].xScale).toBe(snapshot.axes[0].xScale);
            expect(roundTripped.axes[0].yScale).toBe(snapshot.axes[0].yScale);
            expect(roundTripped.axes[0].title).toBe(snapshot.axes[0].title);
            expect(roundTripped.axes[0].xCategories).toEqual(snapshot.axes[0].xCategories);
            expect(roundTripped.axes[0].annotations?.order).toEqual(snapshot.axes[0].annotations?.order);
            const roundTripIds = roundTripped.axes[0].annotations?.annotations.map((a) => a.id);
            const sourceIds = snapshot.axes[0].annotations?.annotations.map((a) => a.id);
            expect(roundTripIds).toEqual(sourceIds);
        } finally {
            source.cleanup();
            target.cleanup();
        }
    });

    it('imports chart-state fixture and preserves annotation ids/order', () => {
        const env = createAxisEnv();
        try {
            const result = importChartState([env.axis], chartStateFixtureV1);
            expect(result.appliedAxes).toBe(1);

            const exported = exportChartState([env.axis], { includeAnnotations: true });
            const ann = exported.axes[0].annotations;
            expect(ann).not.toBeNull();
            expect(ann?.order).toEqual(['state-band', 'state-text']);
            expect(ann?.annotations.length).toBe(2);
            expect(exported.axes[0].title).toBe('Fixture Axis');
            expect(exported.axes[0].xCategories).toEqual(['A', 'B', 'C']);
        } finally {
            env.cleanup();
        }
    });
});
