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

describe('Annotation interaction LOD pixel boxes', () => {
    it('keeps text background boxes visible at normal annotation counts', () => {
        const env = createEnv();
        try {
            const id = env.annotations.addText({
                x: 20,
                y: 20,
                text: 'Zoom Stable Box',
                boxStyle: 'round',
                borderWidth: 2
            });
            env.annotations.setInteractionLod(true);

            const shapes = env.annotations.toGpuShapes(1);
            expect(shapes.some((s) => s.type === 'pixel-box' && s.id === `${id}-bg`)).toBe(true);
        } finally {
            env.cleanup();
        }
    });

    it('can skip text background boxes when LOD threshold is exceeded', () => {
        const env = createEnv();
        try {
            env.annotations.addText({
                x: 20,
                y: 20,
                text: 'LOD Skip Box',
                boxStyle: 'round',
                borderWidth: 2
            });
            env.annotations.setLodPolicy({ textThreshold: 0 });
            env.annotations.setInteractionLod(true);

            const shapes = env.annotations.toGpuShapes(1);
            expect(shapes.some((s) => s.type === 'pixel-box')).toBe(false);
        } finally {
            env.cleanup();
        }
    });
});
