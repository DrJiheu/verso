import { Axis } from '../../scene/axis';
import { LEGACY_MODEL_COMPILER_ENABLED } from '../../core/architecture';
import { SceneCompiler } from '../../scene/scene_compiler';

describe('Phase 14 architecture convergence', () => {
    it('enforces plot contract in Axis.addPlot', () => {
        const axis = new Axis();

        expect(() => axis.addPlot({ id: 'bad' } as any)).toThrow(/canonical plot contract/i);

        const ok = {
            id: 'ok-plot',
            opts: {},
            compile: () => [],
            dispose: () => void 0,
            render: () => void 0,
            setOpts(next: Record<string, unknown>) {
                this.opts = { ...this.opts, ...next };
            }
        };
        axis.addPlot(ok as any);
        expect(axis.plots.some((p) => p.id === 'ok-plot')).toBe(true);
    });

    it('disables legacy SceneCompiler plot-model registration path', () => {
        expect(LEGACY_MODEL_COMPILER_ENABLED).toBe(false);

        expect(() => SceneCompiler.prototype.registerCompiler.call({} as SceneCompiler, {
            kind: 'dummy',
            compile: () => []
        } as any)).toThrow(/disabled/i);

        const compiler = SceneCompiler.prototype.getCompiler.call({} as SceneCompiler, 'dummy');
        expect(compiler).toBeUndefined();
    });
});
