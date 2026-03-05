import { Axis } from '../../scene/axis';
import { AnnotationManager } from '../../ui/annotations';

function createEnv() {
    const rect = new DOMRect(0, 0, 800, 600);
    const container = document.createElement('div');
    container.style.position = 'relative';
    container.style.width = '800px';
    container.style.height = '600px';
    (container as any).getBoundingClientRect = () => rect;
    document.body.appendChild(container);

    const axis = new Axis();
    axis.setOpts({
        viewport: { x: 0, y: 0, w: 1, h: 1 },
        margins: { left: 0, right: 0, top: 0, bottom: 0 }
    });
    axis.limits.xmin.set(0);
    axis.limits.xmax.set(100);
    axis.limits.ymin.set(0);
    axis.limits.ymax.set(100);

    const annotations = new AnnotationManager(axis, container);
    axis.annotations = annotations;

    return {
        annotations,
        cleanup: () => {
            annotations.dispose();
            container.remove();
        }
    };
}

describe('Annotation text/box anchor sync', () => {
    const shapeCenterToPixel = (shape: any) => {
        if (shape.ref === 'pixel') return { x: shape.x, y: shape.y };
        return {
            x: (shape.x / 100) * 800,
            y: (1 - shape.y / 100) * 600
        };
    };

    it('keeps GPU text anchor and background center aligned after moves', () => {
        const env = createEnv();
        try {
            const id = env.annotations.addText({
                x: 20,
                y: 30,
                text: 'Anchor',
                boxStyle: 'square',
                borderWidth: 1
            });

            let entries = env.annotations.toGpuTextEntries(800, 600, 1);
            let shapes = env.annotations.toGpuShapes(1);
            let entry = entries.find((e) => e.id === id);
            let bg = shapes.find((s) => s.id === `${id}-bg`) as any;
            expect(entry).toBeTruthy();
            expect(bg).toBeTruthy();
            let bgPx = shapeCenterToPixel(bg);
            expect(entry!.x).toBeCloseTo(bgPx.x, 5);
            expect(entry!.y).toBeCloseTo(bgPx.y, 5);

            env.annotations.updateText(id, { x: 63, y: 41 });

            entries = env.annotations.toGpuTextEntries(800, 600, 1);
            shapes = env.annotations.toGpuShapes(1);
            entry = entries.find((e) => e.id === id);
            bg = shapes.find((s) => s.id === `${id}-bg`) as any;
            expect(entry).toBeTruthy();
            expect(bg).toBeTruthy();
            bgPx = shapeCenterToPixel(bg);
            expect(entry!.x).toBeCloseTo(bgPx.x, 5);
            expect(entry!.y).toBeCloseTo(bgPx.y, 5);
        } finally {
            env.cleanup();
        }
    });

    it('uses temporary text center override for drag-stable text/box center', () => {
        const env = createEnv();
        try {
            const id = env.annotations.addText({
                x: 25,
                y: 35,
                text: 'Drag',
                boxStyle: 'square',
                borderWidth: 1
            });

            env.annotations.setTextCenterOverride(id, { x: 333.25, y: 211.5 }, false);
            env.annotations.updateText(id, { x: 60, y: 70 });

            const entries = env.annotations.toGpuTextEntries(800, 600, 1);
            const shapes = env.annotations.toGpuShapes(1);
            const entry = entries.find((e) => e.id === id);
            const bg = shapes.find((s) => s.id === `${id}-bg`) as any;
            expect(entry).toBeTruthy();
            expect(bg).toBeTruthy();
            expect(bg.ref).toBe('pixel');
            expect(entry!.x).toBeCloseTo(333.25, 4);
            expect(entry!.y).toBeCloseTo(211.5, 4);
            expect(bg.x).toBeCloseTo(333.25, 4);
            expect(bg.y).toBeCloseTo(211.5, 4);
        } finally {
            env.cleanup();
        }
    });
});
