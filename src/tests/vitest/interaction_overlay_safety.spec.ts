import { Axis } from '../../scene/axis';
import { Interaction } from '../../ui/interaction';
import { GlobalIdAllocator } from '../../renderer/picking';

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
    return { host, interaction };
}

describe('Interaction overlay safety', () => {
    it('uses overlay-local brush coordinates when canvas parent is available', () => {
        const env = createInteraction();
        try {
            const internals = env.interaction as any;
            const selectionBox = internals.selectionBox as HTMLDivElement;
            expect(selectionBox.style.position).toBe('absolute');
            expect(internals.selectionBoxUsesLocalCoords).toBe(true);
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('normalizes control characters and collapses whitespace', () => {
        const env = createInteraction();
        try {
            const out = (env.interaction as any).normalizeOverlayText('hello\u0000\n  world\t\tok');
            expect(out).toBe('hello world ok');
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('truncates long overlay text to bounded length', () => {
        const env = createInteraction();
        try {
            const longText = 'x'.repeat(600);
            const out = (env.interaction as any).normalizeOverlayText(longText);
            expect(out.length).toBe((env.interaction as any).tooltipMaxChars);
            expect(out.endsWith('...')).toBe(true);
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('renders slice readout lines via text nodes (no HTML interpretation)', () => {
        const env = createInteraction();
        try {
            const payload = '<img src=x onerror=alert(1)> plain';
            (env.interaction as any).setSliceReadoutLines([payload]);
            const readout = (env.interaction as any).sliceReadout as HTMLDivElement;
            expect(readout.querySelector('img')).toBeNull();
            expect(readout.textContent).toContain('<img src=x onerror=alert(1)> plain');
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('formats interaction coordinates with locale-aware decimal separators', () => {
        const env = createInteraction();
        try {
            const out = (env.interaction as any).formatCoord(12.5, 'de-DE');
            expect(out).toContain('12,5');
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('formats resolver-based 3D pick labels with xyz values', () => {
        const env = createInteraction();
        try {
            const label = (env.interaction as any).formatResolvedPickLabel({
                name: 'Scatter3D Plot',
                index: 7,
                x: 1.25,
                y: -2.5,
                z: 0.5,
                worldX: 2.25,
                worldY: -1.5,
                worldZ: 1.5
            }, 'en-US');
            expect(label).toContain('Scatter3D Plot');
            expect(label).toContain('data(');
            expect(label).toContain('world(');
            expect(label).toContain('world(x=2.25');
            expect(label).toContain('index=7');
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('formats resolver-based mesh pick labels with primitive metadata', () => {
        const env = createInteraction();
        try {
            const label = (env.interaction as any).formatResolvedPickLabel({
                name: 'Mesh3D Plot',
                primitiveIndex: 12,
                vertexIndices: [11, 25, 31]
            }, 'en-US');
            expect(label).toContain('Mesh3D Plot');
            expect(label).toContain('tri=12');
            expect(label).toContain('verts=[11,25,31]');
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('stores and restores 3D camera view presets', () => {
        const env = createInteraction();
        try {
            const fig = (env.interaction as any).figure;
            const axis = fig.axes[0];
            axis.enable3D({
                target: [1, 2, 3],
                yaw: 0.2,
                pitch: 0.3,
                distance: 12,
                projection: 'orthographic',
                orthoSize: 4
            });
            (env.interaction as any).savePreset(1);

            axis.camera3D.yaw = 1.8;
            axis.camera3D.pitch = -0.4;
            axis.camera3D.distance = 38;
            axis.camera3D.target = [9, 9, 9];
            (env.interaction as any).applyPreset(1);

            expect(axis.camera3D.yaw).toBeCloseTo(0.2, 6);
            expect(axis.camera3D.pitch).toBeCloseTo(0.3, 6);
            expect(axis.camera3D.distance).toBeCloseTo(12, 6);
            expect(axis.camera3D.target[0]).toBeCloseTo(1, 6);
            expect(axis.camera3D.projection).toBe('orthographic');
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('suppresses tooltip for non-inspectable plots', async () => {
        const env = createInteraction();
        try {
            const objectId = GlobalIdAllocator.allocate('phase25-noninspectable', {
                name: 'Hidden Plot',
                opts: { inspectable: false },
                data: {
                    get: () => ({
                        x: new Float32Array([1]),
                        y: new Float32Array([2])
                    })
                }
            } as any);

            (env.interaction as any).figure.renderer = {
                pick: async () => ({ hit: true, id: { objectId, instanceId: 0 } })
            };
            (env.interaction as any).setTooltipEnabled(true);
            await (env.interaction as any).pickAndShowTooltip({
                clientX: 10,
                clientY: 10,
                shiftKey: false,
                ctrlKey: false,
                altKey: false,
                metaKey: false
            }, false);
            expect(((env.interaction as any).tooltipEl as HTMLDivElement).style.display).toBe('none');
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });

    it('supports inspector callbacks for tooltip label/hover/clear lifecycle', async () => {
        const env = createInteraction();
        try {
            let hoverCount = 0;
            let clearCount = 0;
            const objectId = GlobalIdAllocator.allocate('phase25-inspector-callbacks', {
                name: 'Callback Plot',
                opts: {
                    inspectable: true,
                    inspector_label: 'Custom Inspector Label',
                    inspector_hover: () => { hoverCount++; },
                    inspector_clear: () => { clearCount++; }
                },
                data: {
                    get: () => ({
                        x: new Float32Array([3]),
                        y: new Float32Array([4])
                    })
                }
            } as any);

            (env.interaction as any).figure.renderer = {
                pick: async () => ({ hit: true, id: { objectId, instanceId: 0 } })
            };
            (env.interaction as any).setTooltipEnabled(true);
            await (env.interaction as any).pickAndShowTooltip({
                clientX: 10,
                clientY: 10,
                shiftKey: false,
                ctrlKey: false,
                altKey: false,
                metaKey: false
            }, false);

            const tooltip = (env.interaction as any).tooltipEl as HTMLDivElement;
            expect(tooltip.style.display).toBe('block');
            expect(tooltip.textContent).toContain('Custom Inspector Label');
            expect(hoverCount).toBeGreaterThan(0);

            (env.interaction as any).hideTooltip();
            expect(clearCount).toBeGreaterThan(0);
        } finally {
            env.interaction.dispose();
            env.host.remove();
        }
    });
});
