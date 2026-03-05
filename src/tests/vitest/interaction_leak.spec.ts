import { Axis } from '../../scene/axis';
import { Interaction } from '../../ui/interaction';

function createInteractionCycle() {
    const rect = new DOMRect(0, 0, 640, 480);
    const host = document.createElement('div');
    host.style.position = 'relative';
    (host as any).getBoundingClientRect = () => rect;
    document.body.appendChild(host);

    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    (canvas as any).getBoundingClientRect = () => rect;
    host.appendChild(canvas);

    const axis = new Axis();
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
    return { host, figure, interaction };
}

describe('Interaction leak regression', () => {
    it('repeated create/dispose detaches all overlay nodes and figure references', () => {
        const cycles = 25;
        for (let i = 0; i < cycles; i++) {
            const env = createInteractionCycle();
            const internals = env.interaction as any;

            env.interaction.dispose();

            expect(env.figure.interaction).toBeUndefined();
            expect(internals.selectionBox.isConnected).toBe(false);
            expect(internals.crosshairX.isConnected).toBe(false);
            expect(internals.crosshairY.isConnected).toBe(false);
            expect(internals.crosshairLabel.isConnected).toBe(false);
            expect(internals.tooltipEl.isConnected).toBe(false);
            expect(internals.lassoSvg.isConnected).toBe(false);
            expect(internals.sliceReadout.isConnected).toBe(false);
            expect(internals.ghostTextElement.isConnected).toBe(false);

            env.host.remove();
        }
    });
});
