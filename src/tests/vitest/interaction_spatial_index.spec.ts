import { Axis } from '../../scene/axis';
import { Interaction } from '../../ui/interaction';
import { Observable } from '../../reactive/observable';
import { PlotSpatialIndex } from '../../interaction/plot_spatial_index';

type Env = {
    host: HTMLDivElement;
    canvas: HTMLCanvasElement;
    axis: Axis;
    interaction: Interaction;
    cleanup: () => void;
};

function createEnv(): Env {
    const rect = new DOMRect(0, 0, 900, 600);
    const host = document.createElement('div');
    host.style.position = 'relative';
    host.style.width = '900px';
    host.style.height = '600px';
    (host as any).getBoundingClientRect = () => rect;
    document.body.appendChild(host);

    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 600;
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

function buildSeries(count: number): { x: Float32Array; y: Float32Array } {
    const x = new Float32Array(count);
    const y = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        const t = i / Math.max(1, count - 1);
        x[i] = t * 100;
        y[i] = 50 + 35 * Math.sin(t * Math.PI * 8) + 5 * Math.cos(t * Math.PI * 23);
    }
    return { x, y };
}

function makeFakePlot(id: string, x: Float32Array, y: Float32Array): any {
    return {
        id,
        name: id,
        x: new Observable(x),
        y: new Observable(y)
    };
}

describe('Interaction spatial index integration', () => {
    it('indexed rectangle selection matches linear fallback', () => {
        const env = createEnv();
        try {
            const data = buildSeries(12000);
            const plot = makeFakePlot('scatter-a', data.x, data.y);
            const region = { type: 'rect' as const, xmin: 20, xmax: 55, ymin: 25, ymax: 70 };

            const plots = [plot];
            const index = (env.interaction as any).getSpatialIndex(env.axis, plots);

            const indexed = (env.interaction as any).computeSelectionIndices(plot, region, index);
            const linear = (env.interaction as any).computeSelectionIndices(plot, region, undefined);

            expect(indexed).toEqual(linear);
        } finally {
            env.cleanup();
        }
    });

    it('indexed lasso selection matches linear fallback', () => {
        const env = createEnv();
        try {
            const data = buildSeries(10000);
            const plot = makeFakePlot('line-a', data.x, data.y);
            const region = {
                type: 'lasso' as const,
                polygon: [
                    { x: 18, y: 18 },
                    { x: 74, y: 22 },
                    { x: 82, y: 72 },
                    { x: 28, y: 78 }
                ]
            };

            const plots = [plot];
            const index = (env.interaction as any).getSpatialIndex(env.axis, plots);

            const indexed = (env.interaction as any).computeSelectionIndices(plot, region, index);
            const linear = (env.interaction as any).computeSelectionIndices(plot, region, undefined);

            expect(indexed).toEqual(linear);
        } finally {
            env.cleanup();
        }
    });

    it('nearest-point snapping uses indexed candidates', () => {
        const env = createEnv();
        try {
            const x = new Float32Array([10, 25, 60, 88]);
            const y = new Float32Array([12, 40, 65, 90]);
            const plot = makeFakePlot('nearest-a', x, y);
            (env.interaction as any).getSelectablePlots = () => [plot];

            const rect = env.canvas.getBoundingClientRect();
            const limits = (env.interaction as any).getAxisParams(env.axis);
            const target = (env.interaction as any).dataToClientWithLimits(env.axis, 25, 40, rect, limits);

            const nearest = (env.interaction as any).findNearestDataPoint(
                env.axis,
                target.x + 4,
                target.y - 3,
                rect,
                limits
            );

            expect(nearest).not.toBeNull();
            expect(nearest.x).toBeCloseTo(25, 6);
            expect(nearest.y).toBeCloseTo(40, 6);
        } finally {
            env.cleanup();
        }
    });

    it('keeps dense-overdraw selections complete and deterministic', () => {
        const env = createEnv();
        try {
            const count = 6000;
            const x = new Float32Array(count);
            const y = new Float32Array(count);
            x.fill(50);
            y.fill(50);

            const plot = makeFakePlot('dense-overdraw', x, y);
            const region = { type: 'rect' as const, xmin: 49.5, xmax: 50.5, ymin: 49.5, ymax: 50.5 };

            const plots = [plot];
            const index = (env.interaction as any).getSpatialIndex(env.axis, plots);
            const indexed = (env.interaction as any).computeSelectionIndices(plot, region, index);
            const linear = (env.interaction as any).computeSelectionIndices(plot, region, undefined);

            expect(indexed.length).toBe(count);
            expect(indexed[0]).toBe(0);
            expect(indexed[indexed.length - 1]).toBe(count - 1);
            expect(indexed).toEqual(linear);
        } finally {
            env.cleanup();
        }
    });
});

describe('PlotSpatialIndex incremental rebuilds', () => {
    it('rebuilds only changed plot entries', () => {
        const x1Obs = new Observable(new Float32Array([0, 1, 2, 3]));
        const y1Obs = new Observable(new Float32Array([0, 1, 4, 9]));
        const x2Obs = new Observable(new Float32Array([0, 2, 4, 6]));
        const y2Obs = new Observable(new Float32Array([1, 1, 2, 3]));

        const p1 = { id: 'p1', x: x1Obs, y: y1Obs };
        const p2 = { id: 'p2', x: x2Obs, y: y2Obs };

        const index = new PlotSpatialIndex();
        index.sync([p1 as any, p2 as any]);
        expect(index.getStats().rebuilds).toBe(2);

        index.sync([p1 as any, p2 as any]);
        expect(index.getStats().rebuilds).toBe(2);

        x1Obs.set(new Float32Array([0, 1, 2, 4]));
        index.sync([p1 as any, p2 as any]);
        expect(index.getStats().rebuilds).toBe(3);
    });
});
