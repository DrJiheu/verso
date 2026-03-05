import { Axis } from '../../scene/axis';
import { Interaction } from '../../ui/interaction';

type Env = {
    host: HTMLDivElement;
    canvas: HTMLCanvasElement;
    axis: Axis;
    interaction: Interaction;
    cleanup: () => void;
};

function createEnv(): Env {
    const rect = new DOMRect(0, 0, 800, 600);
    const host = document.createElement('div');
    host.style.position = 'relative';
    host.style.width = '800px';
    host.style.height = '600px';
    (host as any).getBoundingClientRect = () => rect;
    document.body.appendChild(host);

    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    (canvas as any).getBoundingClientRect = () => rect;
    host.appendChild(canvas);

    const axis = new Axis();
    axis.setOpts({
        viewport: { x: 0, y: 0, w: 1, h: 1 },
        margins: { left: 0, right: 0, top: 0, bottom: 0 }
    });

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

describe('Interaction scale-aware pan/zoom', () => {
    it('zooms in log-space around cursor', () => {
        const env = createEnv();
        try {
            env.axis.xScale = 'log';
            env.axis.yScale = 'log';
            env.axis.limits.xmin.set(1);
            env.axis.limits.xmax.set(1000);
            env.axis.limits.ymin.set(1);
            env.axis.limits.ymax.set(1000);

            (env.interaction as any).handleZoom(env.axis, { x: 0.5, y: 0.5 }, 2);

            expect(env.axis.limits.xmin.get()).toBeCloseTo(5.623413, 5);
            expect(env.axis.limits.xmax.get()).toBeCloseTo(177.82794, 5);
            expect(env.axis.limits.ymin.get()).toBeCloseTo(5.623413, 5);
            expect(env.axis.limits.ymax.get()).toBeCloseTo(177.82794, 5);
        } finally {
            env.cleanup();
        }
    });

    it('pans linearly in linear scale and multiplicatively in log scale', () => {
        const env = createEnv();
        try {
            const rect = env.canvas.getBoundingClientRect();

            env.axis.xScale = 'linear';
            env.axis.yScale = 'linear';
            env.axis.limits.xmin.set(0);
            env.axis.limits.xmax.set(100);
            env.axis.limits.ymin.set(0);
            env.axis.limits.ymax.set(100);

            const linearBase = (env.interaction as any).getAxisParams(env.axis);
            const linearPan = (env.interaction as any).applyPanByPixels(env.axis, linearBase, 80, 60, rect);
            expect(linearPan.xmin).toBeCloseTo(-10, 6);
            expect(linearPan.xmax).toBeCloseTo(90, 6);
            expect(linearPan.ymin).toBeCloseTo(10, 6);
            expect(linearPan.ymax).toBeCloseTo(110, 6);

            env.axis.xScale = 'log';
            env.axis.yScale = 'log';
            env.axis.limits.xmin.set(1);
            env.axis.limits.xmax.set(1000);
            env.axis.limits.ymin.set(1);
            env.axis.limits.ymax.set(1000);

            const logBase = (env.interaction as any).getAxisParams(env.axis);
            const logPan = (env.interaction as any).applyPanByPixels(env.axis, logBase, 80, 0, rect);
            expect(logPan.xmin).toBeCloseTo(0.501187, 5);
            expect(logPan.xmax).toBeCloseTo(501.18723, 5);
        } finally {
            env.cleanup();
        }
    });

    it('maps client coordinates in log space when annotation helpers are unavailable', () => {
        const env = createEnv();
        try {
            env.axis.xScale = 'log';
            env.axis.yScale = 'log';
            env.axis.limits.xmin.set(1);
            env.axis.limits.xmax.set(1000);
            env.axis.limits.ymin.set(1);
            env.axis.limits.ymax.set(1000);
            env.axis.annotations = undefined as any;

            const rect = env.canvas.getBoundingClientRect();
            const center = (env.interaction as any).clientToData(env.axis, 400, 300, rect);

            expect(center.x).toBeCloseTo(31.622776, 5);
            expect(center.y).toBeCloseTo(31.622776, 5);
        } finally {
            env.cleanup();
        }
    });

    it('snaps grid in transformed space for log scales', () => {
        const env = createEnv();
        try {
            env.axis.xScale = 'log';
            env.axis.yScale = 'linear';
            env.axis.limits.xmin.set(1);
            env.axis.limits.xmax.set(1000);
            env.axis.limits.ymin.set(0);
            env.axis.limits.ymax.set(100);

            const snapped = (env.interaction as any).snapToGrid(env.axis, 20, 22);

            expect(snapped.x).toBeCloseTo(22.387211, 5);
            expect(snapped.y).toBeCloseTo(20, 6);
        } finally {
            env.cleanup();
        }
    });
});
