import { LayerManager } from '../../scene/layer_manager';

describe('LayerManager sort fallback', () => {
    it('keeps unknown items in data-layer ordering by default', () => {
        const lm = new LayerManager();
        expect(lm.getSortKey('unknown-plot-id')).toBe(lm.getSortKeyForLayer('data'));
    });
});

