import { Axis } from '../../scene/axis';
import { AnnotationManager, type CoordRef } from '../../ui/annotations';

type Env = {
    axis: Axis;
    container: HTMLDivElement;
    annotations: AnnotationManager;
    rect: DOMRect;
    cleanup: () => void;
};

function createEnv(): Env {
    const rect = new DOMRect(120, 80, 960, 640);
    const container = document.createElement('div');
    container.style.position = 'relative';
    container.style.width = `${rect.width}px`;
    container.style.height = `${rect.height}px`;
    (container as any).getBoundingClientRect = () => rect;
    document.body.appendChild(container);

    const axis = new Axis();
    axis.setOpts({
        viewport: { x: 0, y: 0, w: 1, h: 1 },
        margins: { left: 70, right: 30, top: 24, bottom: 48 }
    });
    axis.xScale = 'log';
    axis.yScale = 'symlog';
    axis.yLinearThresh = 2;
    axis.limits.xmin.set(1);
    axis.limits.xmax.set(1000);
    axis.limits.ymin.set(-120);
    axis.limits.ymax.set(120);

    const annotations = new AnnotationManager(axis, container);
    axis.annotations = annotations;

    return {
        axis,
        container,
        annotations,
        rect,
        cleanup: () => {
            annotations.dispose();
            container.remove();
        }
    };
}

function expectClose(a: number, b: number, eps: number): void {
    expect(Math.abs(a - b)).toBeLessThanOrEqual(eps);
}

describe('Annotation coordinate transforms', () => {
    it('round-trips mixed coordinate refs with non-linear axis scales', () => {
        const env = createEnv();
        try {
            const mgrAny = env.annotations as any;
            const projection = mgrAny.buildProjection(env.rect);

            const cases: Array<{ ref: CoordRef; x: number; y: number; eps: number }> = [
                { ref: 'data', x: 24, y: -18, eps: 1e-5 },
                { ref: 'axes', x: 0.35, y: 0.72, eps: 1e-8 },
                { ref: 'figure', x: 0.22, y: 0.81, eps: 1e-8 },
                { ref: 'pixel', x: 410, y: 250, eps: 1e-8 }
            ];

            for (const c of cases) {
                const local = mgrAny.coordToLocalPixel(c.x, c.y, c.ref, projection, env.rect.width, env.rect.height);
                const clientX = env.rect.left + local.x;
                const clientY = env.rect.top + local.y;
                const round = env.annotations.pixelToCoord(clientX, clientY, c.ref, env.rect);

                expectClose(round.x, c.x, c.eps);
                expectClose(round.y, c.y, c.eps);
            }
        } finally {
            env.cleanup();
        }
    });

    it('keeps data-space conversion stable around symlog zero crossing', () => {
        const env = createEnv();
        try {
            const yValues = [-1.5, -0.25, 0, 0.25, 1.5];
            for (const y of yValues) {
                const mgrAny = env.annotations as any;
                const p = mgrAny.buildProjection(env.rect);
                const local = mgrAny.coordToLocalPixel(20, y, 'data', p, env.rect.width, env.rect.height);
                const back = env.annotations.pixelToCoord(env.rect.left + local.x, env.rect.top + local.y, 'data', env.rect);
                expect(back.x).toBeCloseTo(20, 5);
                expect(back.y).toBeCloseTo(y, 5);
            }
        } finally {
            env.cleanup();
        }
    });
});
