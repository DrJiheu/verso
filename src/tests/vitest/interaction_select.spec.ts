import { Axis } from '../../scene/axis';
import { Observable } from '../../reactive/observable';
import { Interaction } from '../../ui/interaction';

type Env = {
    host: HTMLDivElement;
    axis: Axis;
    interaction: Interaction;
    cleanup: () => void;
};

function createEnv(rect: DOMRect): Env {
    const host = document.createElement('div');
    host.style.position = 'relative';
    host.style.width = `${rect.width}px`;
    host.style.height = `${rect.height}px`;
    (host as any).getBoundingClientRect = () => rect;
    document.body.appendChild(host);

    const canvas = document.createElement('canvas');
    canvas.width = rect.width;
    canvas.height = rect.height;
    (canvas as any).getBoundingClientRect = () => rect;
    host.appendChild(canvas);

    const axis = new Axis();
    axis.setOpts({
        viewport: { x: 0, y: 0, w: 1, h: 1 },
        margins: { left: 0, right: 0, top: 0, bottom: 0 }
    });
    axis.limits.xmin.set(0);
    axis.limits.xmax.set(100);
    axis.limits.ymin.set(0);
    axis.limits.ymax.set(100);

    const figure = {
        canvas,
        axes: [axis],
        annotationTool: null,
        renderer: null,
        requestRender: () => void 0
    } as any;
    axis.figure = figure;
    axis.onRequestRender = () => void 0;

    const interaction = new Interaction(figure);
    return {
        host,
        axis,
        interaction,
        cleanup: () => {
            interaction.dispose();
            host.remove();
        }
    };
}

function dataToClient(rect: DOMRect, x: number, y: number): { x: number; y: number } {
    return {
        x: rect.left + (x / 100) * rect.width,
        y: rect.top + (1 - y / 100) * rect.height
    };
}

describe('Interaction select tool', () => {
    it('select mode click picks and highlights nearest data point', () => {
        const rect = new DOMRect(120, 80, 400, 300);
        const env = createEnv(rect);
        try {
            env.interaction.setSelectionEnabled(false);
            const interactionAny = env.interaction as any;
            const fakePlot = {
                id: 'select-plot',
                name: 'select-plot',
                x: new Observable(new Float32Array([20, 70])),
                y: new Observable(new Float32Array([30, 85]))
            };
            interactionAny.getSelectablePlots = () => [fakePlot];

            const applySpy = vi.spyOn(interactionAny.selectionManager, 'applySelection').mockImplementation(
                (...args: any[]) => {
                    const [axis, region, results] = args as [Axis, any, any[]];
                    return {
                        axisId: axis.id,
                        region,
                        entries: results.map((r) => ({
                            plotId: r.plot.id,
                            plotType: 'scatter',
                            indices: r.indices,
                            count: r.indices.length
                        })),
                        timestamp: 0
                    };
                }
            );

            const p = dataToClient(rect, 20, 30);
            interactionAny.onDown(new MouseEvent('mousedown', { button: 0, clientX: p.x + 2, clientY: p.y + 1 }));

            expect(applySpy).toHaveBeenCalledTimes(1);
            const [, region, results] = applySpy.mock.calls[0] as [Axis, any, any[]];
            expect(region.type).toBe('rect');
            expect(results).toHaveLength(1);
            expect(results[0].indices).toEqual([0]);
        } finally {
            env.cleanup();
        }
    });

    it('select mode click clears stale selection when no point is close enough', () => {
        const rect = new DOMRect(120, 80, 400, 300);
        const env = createEnv(rect);
        try {
            env.interaction.setSelectionEnabled(false);
            const interactionAny = env.interaction as any;
            const fakePlot = {
                id: 'select-plot',
                name: 'select-plot',
                x: new Observable(new Float32Array([10])),
                y: new Observable(new Float32Array([10]))
            };
            interactionAny.getSelectablePlots = () => [fakePlot];

            const clearSpy = vi.spyOn(interactionAny.selectionManager, 'clear');
            const p = dataToClient(rect, 90, 90);
            interactionAny.onDown(new MouseEvent('mousedown', { button: 0, clientX: p.x, clientY: p.y }));

            expect(clearSpy).toHaveBeenCalledTimes(1);
            expect(clearSpy).toHaveBeenCalledWith(env.axis);
        } finally {
            env.cleanup();
        }
    });
});
