import { Axis } from '../../scene/axis';
import { AxisLabels } from '../../ui/axis-labels';

function listenerCounts(axis: Axis) {
    return {
        xmin: axis.limits.xmin.getListenerCount(),
        xmax: axis.limits.xmax.getListenerCount(),
        ymin: axis.limits.ymin.getListenerCount(),
        ymax: axis.limits.ymax.getListenerCount(),
        sxmin: axis.secondaryLimits.xmin.getListenerCount(),
        sxmax: axis.secondaryLimits.xmax.getListenerCount(),
        symin: axis.secondaryLimits.ymin.getListenerCount(),
        symax: axis.secondaryLimits.ymax.getListenerCount(),
        style: axis.styleVersion.getListenerCount()
    };
}

function createLabelHost() {
    const rect = new DOMRect(0, 0, 640, 480);
    const host = document.createElement('div');
    host.style.position = 'relative';
    host.style.width = '640px';
    host.style.height = '480px';
    (host as any).getBoundingClientRect = () => rect;
    const canvas = document.createElement('canvas');
    host.appendChild(canvas);
    document.body.appendChild(host);
    return host;
}

describe('AxisLabels lifecycle', () => {
    it('destroy removes resize wiring and observable subscriptions', () => {
        const addSpy = vi.spyOn(window, 'addEventListener');
        const removeSpy = vi.spyOn(window, 'removeEventListener');

        const axis = new Axis();
        const host = createLabelHost();
        const baseline = listenerCounts(axis);

        const labels = new AxisLabels(axis, host, { isOverlay: true });
        const active = listenerCounts(axis);

        expect(active.xmin).toBe(baseline.xmin + 1);
        expect(active.xmax).toBe(baseline.xmax + 1);
        expect(active.ymin).toBe(baseline.ymin + 1);
        expect(active.ymax).toBe(baseline.ymax + 1);
        expect(active.sxmin).toBe(baseline.sxmin + 1);
        expect(active.sxmax).toBe(baseline.sxmax + 1);
        expect(active.symin).toBe(baseline.symin + 1);
        expect(active.symax).toBe(baseline.symax + 1);
        expect(active.style).toBe(baseline.style + 1);

        labels.destroy();
        expect(listenerCounts(axis)).toEqual(baseline);

        const resizeAdds = addSpy.mock.calls.filter(([name]) => name === 'resize').length;
        const resizeRemoves = removeSpy.mock.calls.filter(([name]) => name === 'resize').length;
        expect(resizeAdds).toBe(1);
        expect(resizeRemoves).toBe(1);

        addSpy.mockRestore();
        removeSpy.mockRestore();
        host.remove();
        axis.dispose();
    });

    it('repeated create/destroy cycles do not accumulate listeners', () => {
        const axis = new Axis();
        const host = createLabelHost();
        const baseline = listenerCounts(axis);

        for (let i = 0; i < 20; i++) {
            const labels = new AxisLabels(axis, host, { isOverlay: true });
            labels.destroy();
        }

        expect(listenerCounts(axis)).toEqual(baseline);

        host.remove();
        axis.dispose();
    });
});
