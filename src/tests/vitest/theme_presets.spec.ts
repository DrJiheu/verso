import {
    getGlobalTheme,
    getThemePreset,
    listThemePresets,
    setGlobalTheme,
    setGlobalThemePreset
} from '../../core/theme';

describe('theme presets', () => {
    it('lists supported presets', () => {
        expect(listThemePresets()).toEqual(['publication', 'presentation', 'minimal']);
    });

    it('returns deep-cloned presets', () => {
        const a = getThemePreset('publication');
        const b = getThemePreset('publication');

        expect(a).toEqual(b);
        (a as any).xAxis.color = '#ff0000';
        expect((b as any).xAxis.color).not.toBe('#ff0000');
    });

    it('applies preset to global theme', () => {
        setGlobalTheme({});
        setGlobalThemePreset('minimal');
        const current = getGlobalTheme();
        expect(current.grid?.major?.visible).toBe(false);
        expect(current.xAxis?.visible).toBe(true);
    });
});
