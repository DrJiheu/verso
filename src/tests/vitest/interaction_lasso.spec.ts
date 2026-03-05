import { Axis } from '../../scene/axis';
import { Observable } from '../../reactive/observable';
import { Interaction } from '../../ui/interaction';

type Env = {
    host: HTMLDivElement;
    canvas: HTMLCanvasElement;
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
        canvas,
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

describe('Interaction lasso selection', () => {
    it('classifies polygon interior points robustly across edge directions', () => {
        const rect = new DOMRect(120, 80, 400, 300);
        const env = createEnv(rect);
        try {
            const interactionAny = env.interaction as any;
            const polygon = [
                { x: 0, y: 0 },
                { x: 3, y: 0 },
                { x: 2.5, y: 2.5 },
                { x: 0, y: 2 }
            ];

            expect(interactionAny.pointInPolygon(1.2, 1.1, polygon)).toBe(true);
            expect(interactionAny.pointInPolygon(2.4, 2.2, polygon)).toBe(true);
            expect(interactionAny.pointInPolygon(2.8, 1.8, polygon)).toBe(false);
            expect(interactionAny.pointInPolygon(3, 0, polygon)).toBe(true);
        } finally {
            env.cleanup();
        }
    });

    it('renders lasso path in canvas-local coordinates for offset canvases', () => {
        const rect = new DOMRect(120, 80, 400, 300);
        const env = createEnv(rect);
        try {
            env.interaction.setTool('Lasso');
            const interactionAny = env.interaction as any;

            const p0 = dataToClient(rect, 10, 10);
            const p1 = dataToClient(rect, 40, 10);
            const p2 = dataToClient(rect, 40, 40);

            interactionAny.onDown(new MouseEvent('mousedown', { button: 0, clientX: p0.x, clientY: p0.y }));
            interactionAny.handleMove({ clientX: p1.x, clientY: p1.y, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
            interactionAny.handleMove({ clientX: p2.x, clientY: p2.y, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });

            const d = interactionAny.lassoPath.getAttribute('d');
            expect(d).toContain('M 40 270');
            expect(d).toContain('L 160 270');
            expect(d).toContain('L 160 180');
        } finally {
            env.cleanup();
        }
    });

    it('selects the expected points when lassoing with a non-zero canvas offset', () => {
        const rect = new DOMRect(120, 80, 400, 300);
        const env = createEnv(rect);
        try {
            env.interaction.setTool('Lasso');
            const interactionAny = env.interaction as any;

            const fakePlot = {
                id: 'lasso-plot',
                name: 'lasso-plot',
                x: new Observable(new Float32Array([20, 30, 75])),
                y: new Observable(new Float32Array([20, 30, 75]))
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
                            plotType: 'line',
                            indices: r.indices,
                            count: r.indices.length
                        })),
                        timestamp: 0
                    };
                }
            );

            const p0 = dataToClient(rect, 10, 10);
            const p1 = dataToClient(rect, 45, 10);
            const p2 = dataToClient(rect, 45, 45);
            const p3 = dataToClient(rect, 10, 45);

            interactionAny.onDown(new MouseEvent('mousedown', { button: 0, clientX: p0.x, clientY: p0.y }));
            interactionAny.handleMove({ clientX: p1.x, clientY: p1.y, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
            interactionAny.handleMove({ clientX: p2.x, clientY: p2.y, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
            interactionAny.handleMove({ clientX: p3.x, clientY: p3.y, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
            interactionAny.onUp(new MouseEvent('mouseup', { button: 0, clientX: p0.x, clientY: p0.y }));

            expect(applySpy).toHaveBeenCalledTimes(1);
            const [, region, results] = applySpy.mock.calls[0] as [Axis, any, any[]];
            expect(region.type).toBe('lasso');
            expect((region as any).polygon.length).toBeGreaterThanOrEqual(3);
            expect(results).toHaveLength(1);
            expect(results[0].indices).toEqual([0, 1]);
        } finally {
            env.cleanup();
        }
    });

    it('clears stale selection when lasso gesture does not produce a valid polygon', () => {
        const rect = new DOMRect(120, 80, 400, 300);
        const env = createEnv(rect);
        try {
            env.interaction.setTool('Lasso');
            const interactionAny = env.interaction as any;

            const clearSpy = vi.spyOn(interactionAny.selectionManager, 'clear');
            const applySpy = vi.spyOn(interactionAny.selectionManager, 'applySelection');

            const p0 = dataToClient(rect, 20, 20);
            const p1 = { x: p0.x + 1, y: p0.y + 1 };

            interactionAny.onDown(new MouseEvent('mousedown', { button: 0, clientX: p0.x, clientY: p0.y }));
            interactionAny.handleMove({ clientX: p1.x, clientY: p1.y, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
            interactionAny.onUp(new MouseEvent('mouseup', { button: 0, clientX: p1.x, clientY: p1.y }));

            expect(applySpy).not.toHaveBeenCalled();
            expect(clearSpy).toHaveBeenCalledTimes(1);
            expect(clearSpy).toHaveBeenCalledWith(env.axis);
        } finally {
            env.cleanup();
        }
    });
});
