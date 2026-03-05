import { Axis } from '../scene/axis';
import { AnnotationManager } from '../ui/annotations';
import { recordTestFailure, recordTestSuccess } from './runtime';

function describe(name: string, fn: () => void): void {
    console.log(`\n[${name}]`);
    fn();
}

function it(name: string, fn: () => void): void {
    try {
        fn();
        recordTestSuccess();
        console.log(`  OK ${name}`);
    } catch (e) {
        recordTestFailure();
        console.error(`  FAIL ${name}`);
        console.error(`    ${e}`);
    }
}

function expect(condition: boolean, message: string): void {
    if (!condition) throw new Error(message);
}

type HitEnv = {
    container: HTMLDivElement;
    axis: Axis;
    annotations: AnnotationManager;
    toClient: (x: number, y: number) => { x: number; y: number };
    cleanup: () => void;
};

function createHitEnv(): HitEnv {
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

    const toClient = (x: number, y: number) => ({
        x: (x / 100) * rect.width,
        y: (1 - y / 100) * rect.height
    });

    const cleanup = () => {
        annotations.dispose();
        container.remove();
    };

    return { container, axis, annotations, toClient, cleanup };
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

function defineAnnotationHitIndexTests(): void {
    describe('Annotation Spatial Hit Index', () => {
        it('should hit top-most box according to z-order', () => {
            const env = createHitEnv();
            try {
                const backId = env.annotations.addBox({ xmin: 20, xmax: 40, ymin: 20, ymax: 40, color: 'rgba(255,0,0,0.2)' });
                const frontId = env.annotations.addBox({ xmin: 20, xmax: 40, ymin: 20, ymax: 40, color: 'rgba(0,0,255,0.2)' });

                env.annotations.update();
                const backBox = (env.annotations as any).boxById.get(backId)?.el as HTMLElement | undefined;
                const frontBox = (env.annotations as any).boxById.get(frontId)?.el as HTMLElement | undefined;
                if (backBox) patchRectFromStyle(backBox);
                if (frontBox) patchRectFromStyle(frontBox);

                const c = env.toClient(30, 30);
                const hit1 = env.annotations.getAnnotationsAt(c.x, c.y);
                expect(hit1?.id === frontId, 'Expected newer box to be hit first');

                env.annotations.setOrder([frontId, backId]);
                const hit2 = env.annotations.getAnnotationsAt(c.x, c.y);
                expect(hit2?.id === backId, 'Expected reordered top box to be hit first');
            } finally {
                env.cleanup();
            }
        });

        it('should hit line geometry through indexed candidate lookup', () => {
            const env = createHitEnv();
            try {
                const lineId = env.annotations.addLine({
                    x1: 10, y1: 10,
                    x2: 90, y2: 90,
                    width: 2,
                    color: '#333'
                });
                const c = env.toClient(50, 50);
                const hit = env.annotations.getAnnotationsAt(c.x, c.y);
                expect(hit?.id === lineId, 'Expected indexed line hit at center point');
                expect(hit?.type === 'line', 'Expected line hit type');
            } finally {
                env.cleanup();
            }
        });

        it('should expose annotation hit perf counters', () => {
            const env = createHitEnv();
            try {
                env.annotations.addBox({ xmin: 10, xmax: 25, ymin: 10, ymax: 25 });
                env.annotations.update();
                const c = env.toClient(15, 15);
                env.annotations.getAnnotationsAt(c.x, c.y);
                env.annotations.getAnnotationsAt(c.x + 1, c.y + 1);
                const perf = env.annotations.getPerfStats();
                expect(perf.hitQueries >= 2, 'Expected hit query counter to increase');
                expect(perf.hitRebuilds >= 1, 'Expected hit index rebuild counter to increase');
                expect(perf.avgHitCandidates >= 0, 'Expected average candidate metric');
            } finally {
                env.cleanup();
            }
        });
    });
}

export function runAnnotationHitIndexTests(): void {
    console.log('Annotation Spatial Hit Index Tests');
    defineAnnotationHitIndexTests();
}
