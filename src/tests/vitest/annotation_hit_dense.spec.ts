import { Axis } from '../../scene/axis';
import { AnnotationManager } from '../../ui/annotations';

type Env = {
    axis: Axis;
    annotations: AnnotationManager;
    rect: DOMRect;
    container: HTMLDivElement;
    toClient: (x: number, y: number) => { x: number; y: number };
    cleanup: () => void;
};

function createEnv(): Env {
    const rect = new DOMRect(0, 0, 900, 650);
    const container = document.createElement('div');
    container.style.position = 'relative';
    container.style.width = '900px';
    container.style.height = '650px';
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
        rect,
        container,
        toClient: (x: number, y: number) => ({
            x: (x / 100) * rect.width,
            y: (1 - y / 100) * rect.height
        }),
        cleanup: () => {
            annotations.dispose();
            container.remove();
        }
    };
}

function patchRectFromStyle(el: HTMLElement): void {
    (el as any).getBoundingClientRect = () => {
        const left = parseFloat(el.style.left || '0');
        const top = parseFloat(el.style.top || '0');
        const width = parseFloat(el.style.width || '0');
        const height = parseFloat(el.style.height || '0');
        return new DOMRect(left, top, width, height);
    };
}

describe('Annotation hit testing under dense overdraw', () => {
    it('returns top-most annotation when many overlapping boxes exist', () => {
        const env = createEnv();
        try {
            const ids: string[] = [];
            for (let i = 0; i < 180; i++) {
                const id = env.annotations.addBox({
                    xmin: 20,
                    xmax: 70,
                    ymin: 20,
                    ymax: 70,
                    color: `rgba(${(i * 17) % 255}, ${(i * 41) % 255}, 180, 0.1)`
                });
                ids.push(id);
            }

            env.annotations.update();
            const map = (env.annotations as any).boxById as Map<string, { el: HTMLElement }>;
            for (const id of ids) {
                const item = map.get(id);
                if (item) patchRectFromStyle(item.el);
            }

            const center = env.toClient(40, 40);
            const hitTop = env.annotations.getAnnotationsAt(center.x, center.y);
            expect(hitTop?.id).toBe(ids[ids.length - 1]);

            const reordered = [...ids].reverse();
            env.annotations.setOrder(reordered);
            const hitAfterReorder = env.annotations.getAnnotationsAt(center.x, center.y);
            expect(hitAfterReorder?.id).toBe(ids[0]);
        } finally {
            env.cleanup();
        }
    });
});
