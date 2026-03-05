import { Axis } from '../../scene/axis';

describe('Axis inset sort ordering', () => {
    it('boosts inset axis packet sort keys above base data ordering', () => {
        const parent = new Axis();
        parent.setOpts({ viewport: { x: 0, y: 0, w: 1, h: 1 }, margins: { left: 0, right: 0, top: 0, bottom: 0 } });
        parent.onRequestRender = () => void 0;
        (parent as any).update = () => void 0;

        const inset = new Axis();
        inset.parentAxis = parent;
        inset.setOpts({ viewport: { x: 0.6, y: 0.1, w: 0.3, h: 0.3 }, margins: { left: 0, right: 0, top: 0, bottom: 0 } });
        inset.onRequestRender = () => void 0;
        (inset as any).update = () => void 0;

        const mkPlot = (id: string) => ({
            id,
            opts: {},
            dispose() { },
            setOpts(next: any) {
                this.opts = { ...this.opts, ...next };
            },
            compile() {
                return [{
                    pass: 'main',
                    sortKey: 100_000,
                    pipeline: {} as any,
                    bindGroups: [],
                    vertexBuffers: [],
                    vertexCount: 0,
                    instanceCount: 0
                }];
            }
        });

        parent.addPlot(mkPlot('parent-plot') as any);
        inset.addPlot(mkPlot('inset-plot') as any);

        const ctx: any = { device: {}, format: 'rgba8unorm', sampleCount: 1, width: 800, height: 600, frameId: 1 };

        const parentPackets = parent.compile(ctx);
        const insetPackets = inset.compile(ctx);

        const parentSort = parentPackets.find((p) => p.sortKey >= 100_000)?.sortKey ?? 0;
        const insetSort = insetPackets.find((p) => p.sortKey >= 100_000)?.sortKey ?? 0;

        expect(parentSort).toBe(100_000);
        expect(insetSort).toBe(350_000);
        expect(insetSort).toBeGreaterThan(parentSort);
    });
});
