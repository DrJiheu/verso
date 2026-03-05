import { describe, expect, it } from 'vitest';
import { normalizeLineOpts } from '../../plots/lines';
import { normalizeScatterOpts } from '../../plots/scatter';

describe('plot option normalization', () => {
    it('normalizes line aliases to canonical runtime fields', () => {
        const normalized = normalizeLineOpts({
            label: 'Series A',
            linewidth: 3,
            zorder: 17,
            alpha: 0.4,
            linestyle: 'dash',
            linecap: 'round'
        });

        expect(normalized.name).toBe('Series A');
        expect(normalized.width).toBe(3);
        expect(normalized.zOrder).toBe(17);
        expect(normalized.opacity).toBe(0.4);
        expect(normalized.linestyle).toBe('dash');
        expect(normalized.linecap).toBe('round');
    });

    it('keeps explicit line opacity over alpha alias', () => {
        const normalized = normalizeLineOpts({
            alpha: 0.2,
            opacity: 0.8
        });
        expect(normalized.opacity).toBe(0.8);
    });

    it('normalizes scatter aliases to canonical runtime fields', () => {
        const normalized = normalizeScatterOpts({
            label: 'Points',
            markersize: 9,
            marker: 'o',
            markerstrokecolor: '#ff0000',
            markerstrokewidth: 2,
            zorder: 5,
            alpha: 0.6
        });

        expect(normalized.name).toBe('Points');
        expect(normalized.size).toBe(9);
        expect(normalized.shape).toBe('circle');
        expect(normalized.strokeColor).toBe('#ff0000');
        expect(normalized.strokeWidth).toBe(2);
        expect(normalized.zOrder).toBe(5);
        expect(normalized.opacity).toBe(0.6);
    });

    it('supports matplotlib-style marker shorthands', () => {
        expect(normalizeScatterOpts({ marker: 's' }).shape).toBe('square');
        expect(normalizeScatterOpts({ marker: '^' }).shape).toBe('triangle');
    });

    it('normalizes scatter colormap aliases and range compatibility', () => {
        const normalized = normalizeScatterOpts({
            colorrange: [10, 20],
            nanColor: '#888888'
        });

        expect(normalized.vmin).toBe(10);
        expect(normalized.vmax).toBe(20);
        expect(normalized.nan_color).toBe('#888888');
    });

    it('keeps explicit scatter vmin/vmax while exposing colorrange', () => {
        const normalized = normalizeScatterOpts({
            vmin: -2,
            vmax: 3
        });

        expect(normalized.colorrange).toEqual([-2, 3]);
    });
});
