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
        axis,
        annotations,
        cleanup: () => {
            annotations.dispose();
            container.remove();
        }
    };
}

describe('Annotation GPU text font propagation', () => {
    it('uses explicit text annotation fontFamily in GPU text entries', () => {
        const env = createEnv();
        try {
            const id = env.annotations.addText({ x: 10, y: 20, text: 'Font Test', fontFamily: 'Roboto' });
            const entries = env.annotations.toGpuTextEntries(800, 600, 1);
            const entry = entries.find((e) => e.id === id);
            expect(entry).toBeTruthy();
            expect(entry?.style?.fontFamily).toBe('Roboto');
        } finally {
            env.cleanup();
        }
    });

    it('uses axis theme typography fontFamily for line labels', () => {
        const env = createEnv();
        try {
            env.axis.setOpts({
                theme: {
                    typography: {
                        fontFamily: 'Roboto',
                        fontFallbacks: ['inter-regular']
                    }
                }
            });
            const id = env.annotations.addLine({ x1: 5, y1: 5, x2: 70, y2: 60, label: 'L' });
            const entries = env.annotations.toGpuTextEntries(800, 600, 1);
            const entry = entries.find((e) => e.id === `${id}-label`);
            expect(entry).toBeTruthy();
            expect(entry?.style?.fontFamily).toBe('Roboto');
        } finally {
            env.cleanup();
        }
    });
});
