import { Axis } from '../../scene/axis';
import { createLayerManager } from '../../scene/layer_manager';
import { ScatterPlot } from '../../plots/scatter';
import { AnnotationManager } from '../../ui/annotations';
import { Interaction } from '../../ui/interaction';

function createEnv() {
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
        requestRender: () => void 0,
        addAxis(ax: Axis) {
            ax.figure = this as any;
            ax.onRequestRender = () => void 0;
            this.axes.push(ax);
        },
        removeAxis(ax: Axis) {
            const idx = this.axes.indexOf(ax);
            if (idx >= 0) this.axes.splice(idx, 1);
        }
    } as any;
    axis.figure = figure;
    axis.onRequestRender = () => void 0;

    const interaction = new Interaction(figure);
    const annotations = new AnnotationManager(axis, host);
    annotations.setInteraction(interaction);
    axis.annotations = annotations;

    return {
        axis,
        annotations,
        interaction,
        cleanup: () => {
            interaction.dispose();
            annotations.dispose();
            host.remove();
        }
    };
}

describe('Interaction inset selection behavior', () => {
    it('hit-tests inset axes even when they are marked non-interactive', () => {
        const env = createEnv();
        try {
            const insetId = env.annotations.addInset({ xmin: 20, xmax: 40, ymin: 20, ymax: 40 });
            const inset = env.annotations.getInsetById(insetId);
            expect(inset).toBeTruthy();
            expect(inset!.axis.interactive).toBe(false);
            expect(inset!.labels).toBeUndefined();

            const vp = inset!.axis.viewport;
            const ndcx = vp.x + vp.w * 0.5;
            const ndcy = 1 - (vp.y + vp.h * 0.5);

            const hitAxis = (env.interaction as any).getAxisAt(ndcx, ndcy) as Axis | null;
            expect(hitAxis).toBe(inset!.axis);
        } finally {
            env.cleanup();
        }
    });

    it('filters inset selectable plots through parent layer visibility', () => {
        const env = createEnv();
        try {
            const scatter = Object.assign(Object.create(ScatterPlot.prototype), {
                id: 'inset-scatter',
                internal: false,
                axis: env.axis,
                opts: {}
            }) as ScatterPlot;
            env.axis.plots.push(scatter as any);

            const lm = createLayerManager();
            lm.addItem('data', {
                id: scatter.id,
                type: 'plot',
                visible: true
            });
            env.annotations.setLayerManager(lm);

            const insetId = env.annotations.addInset({ xmin: 10, xmax: 35, ymin: 10, ymax: 35 });
            const inset = env.annotations.getInsetById(insetId);
            expect(inset).toBeTruthy();

            const getSelectablePlots = (env.interaction as any).getSelectablePlots.bind(env.interaction);
            const visiblePlots = getSelectablePlots(inset!.axis) as ScatterPlot[];
            expect(visiblePlots.some((p) => p.id === scatter.id)).toBe(true);

            lm.updateItem(scatter.id, { visible: false });
            const hiddenPlots = getSelectablePlots(inset!.axis) as ScatterPlot[];
            expect(hiddenPlots.some((p) => p.id === scatter.id)).toBe(false);
        } finally {
            env.cleanup();
        }
    });

    it('uses zoom rectangle on inset data instead of moving inset frame', () => {
        const env = createEnv();
        try {
            const insetId = env.annotations.addInset({ xmin: 20, xmax: 40, ymin: 20, ymax: 40 });
            const inset = env.annotations.getInsetById(insetId);
            expect(inset).toBeTruthy();

            env.interaction.setTool('Zoom');
            const interactionAny = env.interaction as any;
            const rect = new DOMRect(0, 0, 900, 600);
            const limits = interactionAny.getAxisParams(inset!.axis);

            const p0 = interactionAny.dataToClientWithLimits(inset!.axis, 22, 22, rect, limits);
            const p1 = interactionAny.dataToClientWithLimits(inset!.axis, 34, 34, rect, limits);

            const before = {
                xmin: inset!.axis.limits.xmin.get(),
                xmax: inset!.axis.limits.xmax.get(),
                ymin: inset!.axis.limits.ymin.get(),
                ymax: inset!.axis.limits.ymax.get()
            };

            interactionAny.onDown(new MouseEvent('mousedown', { button: 0, clientX: p0.x, clientY: p0.y }));
            interactionAny.handleMove({
                clientX: p1.x,
                clientY: p1.y,
                shiftKey: false,
                ctrlKey: false,
                altKey: false,
                metaKey: false
            });
            interactionAny.onUp(new MouseEvent('mouseup', { button: 0, clientX: p1.x, clientY: p1.y }));

            const after = {
                xmin: inset!.axis.limits.xmin.get(),
                xmax: inset!.axis.limits.xmax.get(),
                ymin: inset!.axis.limits.ymin.get(),
                ymax: inset!.axis.limits.ymax.get()
            };

            expect(after.xmin).toBeGreaterThanOrEqual(before.xmin);
            expect(after.xmax).toBeLessThanOrEqual(before.xmax);
            expect(after.ymin).toBeGreaterThanOrEqual(before.ymin);
            expect(after.ymax).toBeLessThanOrEqual(before.ymax);
            expect(after.xmax - after.xmin).toBeLessThan(before.xmax - before.xmin);
            expect(after.ymax - after.ymin).toBeLessThan(before.ymax - before.ymin);
        } finally {
            env.cleanup();
        }
    });

    it('updates drag rectangle preview while zooming inside inset axes', () => {
        const env = createEnv();
        try {
            const insetId = env.annotations.addInset({ xmin: 20, xmax: 40, ymin: 20, ymax: 40 });
            const inset = env.annotations.getInsetById(insetId);
            expect(inset).toBeTruthy();

            env.interaction.setTool('Zoom');
            const interactionAny = env.interaction as any;
            const rect = new DOMRect(0, 0, 900, 600);
            const limits = interactionAny.getAxisParams(inset!.axis);

            const p0 = interactionAny.dataToClientWithLimits(inset!.axis, 22, 22, rect, limits);
            const p1 = interactionAny.dataToClientWithLimits(inset!.axis, 34, 34, rect, limits);

            interactionAny.onDown(new MouseEvent('mousedown', { button: 0, clientX: p0.x, clientY: p0.y }));
            interactionAny.handleMove({
                clientX: p1.x,
                clientY: p1.y,
                shiftKey: false,
                ctrlKey: false,
                altKey: false,
                metaKey: false
            });

            expect(interactionAny.selectionBox.style.display).toBe('block');
            expect(parseFloat(interactionAny.selectionBox.style.width)).toBeGreaterThan(0);
            expect(parseFloat(interactionAny.selectionBox.style.height)).toBeGreaterThan(0);
        } finally {
            env.cleanup();
        }
    });

    it('renders inset plots using inset axis limits (not parent axis limits)', () => {
        const env = createEnv();
        try {
            const seen: Array<{ axisId: string; xmin: number; xmax: number; ymin: number; ymax: number }> = [];
            const sourcePlot: any = {
                id: 'source-plot',
                opts: {},
                setOpts(next: any) {
                    this.opts = { ...this.opts, ...next };
                },
                compile(_ctx: any) {
                    seen.push({
                        axisId: this.axis.id,
                        xmin: this.axis.limits.xmin.get(),
                        xmax: this.axis.limits.xmax.get(),
                        ymin: this.axis.limits.ymin.get(),
                        ymax: this.axis.limits.ymax.get()
                    });
                    return [];
                },
                dispose() { }
            };
            sourcePlot.axis = env.axis;
            env.axis.addPlot(sourcePlot as any);

            const insetId = env.annotations.addInset({ xmin: 12, xmax: 18, ymin: 22, ymax: 28 });
            const inset = env.annotations.getInsetById(insetId);
            expect(inset).toBeTruthy();

            const proxy = inset!.axis.plots.find((p: any) => p.sourcePlotId === sourcePlot.id) as any;
            expect(proxy).toBeTruthy();
            proxy.compile({});

            expect(seen.length).toBe(1);
            expect(seen[0].axisId).toBe(inset!.axis.id);
            expect(seen[0].xmin).toBeCloseTo(12, 6);
            expect(seen[0].xmax).toBeCloseTo(18, 6);
            expect(seen[0].ymin).toBeCloseTo(22, 6);
            expect(seen[0].ymax).toBeCloseTo(28, 6);
            expect(sourcePlot.axis).toBe(env.axis);
        } finally {
            env.cleanup();
        }
    });
});
