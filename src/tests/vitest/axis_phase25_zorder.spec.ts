import { describe, expect, it } from 'vitest';
import { Axis } from '../../scene/axis';

function makeStubPlot(id: string, opts: Record<string, unknown> = {}) {
    return {
        id,
        name: id,
        opts: { ...opts },
        compile: () => [],
        dispose: () => void 0,
        setOpts(next: Record<string, unknown>) {
            this.opts = { ...this.opts, ...next };
        }
    };
}

describe('Axis Phase25 zorder behavior', () => {
    it('honors explicit zorder alias without auto-overwrite', () => {
        const axis = new Axis();
        const manual = makeStubPlot('manual', { zorder: 0.25 });
        const auto = makeStubPlot('auto');

        axis.addPlot(manual as any);
        axis.addPlot(auto as any);

        expect((manual as any).opts.zOrder).toBeCloseTo(0.25, 6);
        expect(typeof (auto as any).opts.zOrder).toBe('number');
        expect((auto as any).opts.zOrder).not.toBeCloseTo(0.25, 6);
    });

    it('uses label as runtime name when provided', () => {
        const axis = new Axis();
        const labeled = makeStubPlot('labeled', { label: 'Phase25 Label' });
        axis.addPlot(labeled as any);
        expect((labeled as any).name).toBe('Phase25 Label');
    });
});

