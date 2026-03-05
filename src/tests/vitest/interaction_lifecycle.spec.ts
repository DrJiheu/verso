import { Axis } from '../../scene/axis';
import { Interaction } from '../../ui/interaction';

function createInteraction() {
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

describe('Interaction lifecycle', () => {
    it('dispose is idempotent and clears figure interaction', () => {
        const env = createInteraction();
        expect(env.figure.interaction).toBe(env.interaction);

        env.interaction.dispose();
        expect(env.figure.interaction).toBeUndefined();

        expect(() => env.interaction.dispose()).not.toThrow();
        env.host.remove();
    });

    it('setTool is a no-op after dispose', () => {
        const env = createInteraction();
        let calls = 0;
        env.interaction.subscribeToolChange(() => {
            calls++;
        });

        env.interaction.setTool('Pan');
        expect(calls).toBe(1);

        env.interaction.dispose();
        env.interaction.setTool('Zoom');
        expect(calls).toBe(1);

        expect((env.interaction as any).ghostTextElement.isConnected).toBe(false);
        env.host.remove();
    });
});
