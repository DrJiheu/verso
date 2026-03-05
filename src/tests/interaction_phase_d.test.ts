import { Axis } from '../scene/axis';
import { ScatterPlot } from '../plots/scatter';
import { Interaction } from '../ui/interaction';
import { AnnotationManager } from '../ui/annotations';
import { recordTestFailure, recordTestSuccess } from './runtime';

type TestEnv = {
    host: HTMLDivElement;
    canvas: HTMLCanvasElement;
    axis: Axis;
    interaction: Interaction;
    annotations: AnnotationManager;
    toClient: (x: number, y: number) => { x: number; y: number };
    cleanup: () => void;
};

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

function expectNear(actual: number, expected: number, eps: number, message: string): void {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${message}. expected=${expected}, actual=${actual}, eps=${eps}`);
    }
}

function mouseEvent(x: number, y: number): MouseEvent {
    return new MouseEvent('mousedown', { button: 0, clientX: x, clientY: y });
}

function createEnv(): TestEnv {
    const rect = new DOMRect(0, 0, 800, 600);

    const host = document.createElement('div');
    host.style.position = 'relative';
    host.style.width = '800px';
    host.style.height = '600px';
    (host as any).getBoundingClientRect = () => rect;
    document.body.appendChild(host);

    const canvas = document.createElement('canvas');
    canvas.width = 800;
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

    const annotations = new AnnotationManager(axis, host);
    axis.annotations = annotations;

    const interaction = new Interaction(figure);

    const toClient = (x: number, y: number) => ({
        x: rect.left + (x / 100) * rect.width,
        y: rect.top + (1 - y / 100) * rect.height
    });

    const cleanup = () => {
        annotations.dispose();
        host.remove();
    };

    return { host, canvas, axis, interaction, annotations, toClient, cleanup };
}

function defineInteractionPhaseDTests(): void {
    describe('Interaction Phase D Regression', () => {
        it('draw-rect tool should create a box annotation', () => {
            const env = createEnv();
            try {
                env.interaction.setTool('Rect');
                const start = env.toClient(10, 20);
                const end = env.toClient(42, 74);

                env.interaction.onDown(mouseEvent(start.x, start.y));
                env.interaction['onUp'](mouseEvent(end.x, end.y));

                const ids = env.annotations.getOrderedIds();
                expect(ids.length === 1, 'Expected one annotation after rect draw');
                const ann = env.annotations.getAnnotationById(ids[0]);
                expect(ann?.type === 'box', 'Expected created annotation to be a box');
                if (ann?.type === 'box') {
                    expectNear(ann.xmin, 10, 1e-6, 'Unexpected xmin');
                    expectNear(ann.xmax, 42, 1e-6, 'Unexpected xmax');
                    expectNear(ann.ymin, 20, 1e-6, 'Unexpected ymin');
                    expectNear(ann.ymax, 74, 1e-6, 'Unexpected ymax');
                }
            } finally {
                env.cleanup();
            }
        });

        it('erase tool should delete the hit annotation', () => {
            const env = createEnv();
            try {
                const id = env.annotations.addBox({
                    xmin: 20, xmax: 40, ymin: 20, ymax: 40,
                    color: 'rgba(255, 0, 0, 0.2)'
                });
                const original = env.annotations.getAnnotationsAt.bind(env.annotations);
                (env.annotations as any).getAnnotationsAt = () => ({ type: 'box', id, part: 'center' });

                env.interaction.setTool('Erase');
                env.interaction.onDown(mouseEvent(100, 100));
                (env.annotations as any).getAnnotationsAt = original;

                expect(env.annotations.getAnnotationById(id) === null, 'Expected annotation to be deleted by erase tool');
            } finally {
                env.cleanup();
            }
        });

        it('line creation should snap endpoint to nearest data point with Alt', () => {
            const env = createEnv();
            try {
                new ScatterPlot(
                    env.axis,
                    new Float32Array([40, 75]),
                    new Float32Array([60, 10]),
                    { size: 6 }
                );
                env.interaction.setSnapOptions({ data: true, dataThresholdPx: 24, dataMaxPoints: 1000 });
                env.interaction.setTool('Line');

                const start = env.toClient(10, 10);
                env.interaction.onDown(mouseEvent(start.x, start.y));

                const near = env.toClient(39.2, 60.7);
                (env.interaction as any).handleMove({
                    clientX: near.x,
                    clientY: near.y,
                    shiftKey: false,
                    ctrlKey: false,
                    altKey: true,
                    metaKey: false
                });

                const ids = env.annotations.getOrderedIds();
                const line = env.annotations.getAnnotationById(ids[ids.length - 1]);
                expect(line?.type === 'line', 'Expected active annotation to be line');
                if (line?.type === 'line') {
                    expectNear(line.x2, 40, 1e-6, 'Line endpoint x did not snap to nearest data point');
                    expectNear(line.y2, 60, 1e-6, 'Line endpoint y did not snap to nearest data point');
                }
            } finally {
                env.cleanup();
            }
        });

        it('box aspect helper should preserve original aspect ratio for corner resize', () => {
            const env = createEnv();
            try {
                const out = (env.interaction as any).applyBoxAspectConstraint(
                    { xmin: 10, xmax: 30, ymin: 5, ymax: 15 },
                    'tr',
                    { xmin: 10, xmax: 70, ymin: 5, ymax: 31 }
                );
                const ratio = (out.xmax - out.xmin) / Math.max(1e-12, (out.ymax - out.ymin));
                expectNear(ratio, 2, 1e-9, 'Aspect ratio should stay fixed to original ratio');
                expectNear(out.xmin, 10, 1e-9, 'TR resize should keep xmin anchor');
                expectNear(out.ymin, 5, 1e-9, 'TR resize should keep ymin anchor');
            } finally {
                env.cleanup();
            }
        });

        it('fixed-length helper should keep distance from fixed point', () => {
            const env = createEnv();
            try {
                const out = (env.interaction as any).enforceFixedLength(
                    { x: 4, y: 2 },
                    { x: 12, y: 9 },
                    5
                );
                const len = Math.hypot(out.x - 4, out.y - 2);
                expectNear(len, 5, 1e-9, 'Fixed-length helper should preserve requested length');
            } finally {
                env.cleanup();
            }
        });
    });
}

export function runInteractionPhaseDTests(): void {
    console.log('Interaction Phase D Tests');
    defineInteractionPhaseDTests();
}

