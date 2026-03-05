import { Axis } from '../scene/axis';

export function applyDemoAxisStyle(axis: Axis): void {
    axis.setOpts({
        theme: {
            labels: { visible: true },
            xLabels: { visible: true },
            yLabels: { visible: true },
            ticks: { major: { visible: true } }
        }
    });
}
