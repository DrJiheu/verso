import { Axis } from '../../scene/axis';
import { Chart } from '../../chart';

describe('Chart diagnostics overlays', () => {
    it('applies publication preset interaction defaults', () => {
        const axis = new Axis();
        const calls: Record<string, unknown> = {};

        const chart = Object.create(Chart.prototype) as any;
        chart.axes = [{ instance: axis }];
        chart.diagnosticBandIds = new Map();
        chart.fig = {
            interaction: {
                setCrosshairEnabled: (v: boolean) => { calls.crosshair = v; },
                setTooltipEnabled: (v: boolean) => { calls.tooltip = v; },
                setSelectionEnabled: (v: boolean) => { calls.selection = v; },
                setSliceMode: (v: 'none' | 'x' | 'y') => { calls.sliceMode = v; }
            }
        };

        chart.diagnostics({ preset: 'publication' });

        expect(calls.crosshair).toBe(true);
        expect(calls.tooltip).toBe(true);
        expect(calls.selection).toBe(false);
        expect(calls.sliceMode).toBe('x');
    });

    it('adds and clears diagnostic reference bands', () => {
        const axis = new Axis();
        const added: Array<{ axis: 'x' | 'y'; min: number; max: number }> = [];
        const removed: string[] = [];
        let nextId = 0;

        axis.annotations = {
            addBand: (opts: { axis: 'x' | 'y'; min: number; max: number }) => {
                added.push(opts);
                nextId += 1;
                return `diag-${nextId}`;
            },
            removeAnnotation: (id: string) => {
                removed.push(id);
            }
        } as any;

        const chart = Object.create(Chart.prototype) as any;
        chart.axes = [{ instance: axis }];
        chart.diagnosticBandIds = new Map();
        chart.fig = { interaction: null };

        chart.diagnostics({
            referenceBands: [
                { axis: 'y', min: 1, max: 2 }
            ]
        });
        expect(added.length).toBe(1);
        expect(added[0].axis).toBe('y');
        expect(added[0].min).toBe(1);
        expect(added[0].max).toBe(2);

        chart.diagnostics({ referenceBands: [] });
        expect(removed).toEqual(['diag-1']);
    });
});
