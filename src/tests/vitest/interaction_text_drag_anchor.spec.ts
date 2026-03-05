import { Axis } from '../../scene/axis';
import { AnnotationManager } from '../../ui/annotations';
import { Interaction } from '../../ui/interaction';

function createEnv() {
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
    axis.xScale = 'log';
    axis.yScale = 'linear';
    axis.limits.xmin.set(1);
    axis.limits.xmax.set(1000);
    axis.limits.ymin.set(0);
    axis.limits.ymax.set(100);

    const annotations = new AnnotationManager(axis, host);
    axis.annotations = annotations;

    const figure = {
        canvas,
        axes: [axis],
        annotationTool: null,
        renderer: null,
        requestRender: () => void 0
    } as any;
    axis.figure = figure;
    axis.onRequestRender = () => void 0;

    const interaction = new Interaction(figure);

    return {
        axis,
        annotations,
        interaction,
        rect,
        cleanup: () => {
            interaction.dispose();
            annotations.dispose();
            host.remove();
        }
    };
}

describe('Interaction text drag anchor', () => {
    it('keeps text center anchored in screen space during log-scale drag', () => {
        const env = createEnv();
        try {
            const interactionAny = env.interaction as any;
            const ref: 'data' = 'data';
            const startAnn = { type: 'text', x: 10, y: 40, ref };

            const startCenter = interactionAny.annotationCoordToClient(env.axis, startAnn.x, startAnn.y, ref, env.rect);
            const startMouse = { x: startCenter.x + 50, y: startCenter.y + 10 };
            const currentMouse = { x: startMouse.x + 120, y: startMouse.y - 30 };

            const deltaDataStart = env.annotations.pixelToCoord(startMouse.x, startMouse.y, ref, env.rect);
            const deltaDataCurrent = env.annotations.pixelToCoord(currentMouse.x, currentMouse.y, ref, env.rect);
            const dataDx = deltaDataCurrent.x - deltaDataStart.x;
            const dataDy = deltaDataCurrent.y - deltaDataStart.y;

            interactionAny.activeAxis = env.axis;
            interactionAny.startMouse = startMouse;

            const updates: any[] = [];
            const annotationsStub = {
                pixelToCoord: env.annotations.pixelToCoord.bind(env.annotations),
                updateText: (_id: string, partial: any) => {
                    updates.push(partial);
                }
            } as any;

            interactionAny.applyAnnotationReposition(
                annotationsStub,
                'text-id',
                startAnn,
                dataDx,
                dataDy,
                {
                    clientX: currentMouse.x,
                    clientY: currentMouse.y,
                    shiftKey: false,
                    ctrlKey: false,
                    altKey: false,
                    metaKey: false
                }
            );

            expect(updates.length).toBe(1);

            const expectedCenter = {
                x: startCenter.x + (currentMouse.x - startMouse.x),
                y: startCenter.y + (currentMouse.y - startMouse.y)
            };
            const expectedCoord = env.annotations.pixelToCoord(expectedCenter.x, expectedCenter.y, ref, env.rect);

            expect(updates[0].x).toBeCloseTo(expectedCoord.x, 6);
            expect(updates[0].y).toBeCloseTo(expectedCoord.y, 6);
        } finally {
            env.cleanup();
        }
    });
});
