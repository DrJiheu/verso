import { describe, expect, it } from 'vitest';
import { normalizeHeatmapOpts } from '../../plots/heatmap';
import { normalizeContourOpts } from '../../plots/contour';
import { normalizeContourfOpts } from '../../plots/contourf';
import { normalizeSurface2DOpts } from '../../plots/surface2d';
import { normalizeImageOpts } from '../../plots/image';
import { normalizeDatashaderOpts } from '../../plots/datashader';
import { normalizeQuiverOpts } from '../../plots/quiver';
import { normalizeHexbinOpts } from '../../plots/hexbin';
import { normalizeStreamplotOpts } from '../../plots/streamplot';

describe('phase25c field/raster/vector parity', () => {
    it('normalizes heatmap color mapping aliases', () => {
        const normalized = normalizeHeatmapOpts({
            width: 4,
            height: 3,
            label: 'hm',
            colorrange: [2, 8],
            nanColor: '#111',
            alpha: 0.4,
            zorder: 3,
            filter: 'linear'
        });
        expect(normalized.name).toBe('hm');
        expect(normalized.vmin).toBe(2);
        expect(normalized.vmax).toBe(8);
        expect(normalized.nan_color).toBe('#111');
        expect(normalized.opacity).toBe(0.4);
        expect(normalized.zOrder).toBe(3);
        expect(normalized.interpolation).toBe('linear');
    });

    it('normalizes contour stroke/metadata aliases', () => {
        const normalized = normalizeContourOpts({
            width: 8,
            height: 6,
            label: 'cont',
            linewidth: 2.5,
            alpha: 0.7,
            zorder: 4,
            colorrange: [1, 9]
        });
        expect(normalized.name).toBe('cont');
        expect(normalized.lineWidth).toBe(2.5);
        expect(normalized.opacity).toBe(0.7);
        expect(normalized.zOrder).toBe(4);
        expect(normalized.vmin).toBe(1);
        expect(normalized.vmax).toBe(9);
    });

    it('normalizes contourf colormap aliases', () => {
        const normalized = normalizeContourfOpts({
            width: 8,
            height: 8,
            label: 'cf',
            colorrange: [0, 5],
            nanColor: '#222',
            alpha: 0.5,
            zorder: 2,
            filter: 'nearest'
        });
        expect(normalized.name).toBe('cf');
        expect(normalized.vmin).toBe(0);
        expect(normalized.vmax).toBe(5);
        expect(normalized.nan_color).toBe('#222');
        expect(normalized.opacity).toBe(0.5);
        expect(normalized.zOrder).toBe(2);
        expect(normalized.interpolation).toBe('nearest');
    });

    it('normalizes surface2d colormap aliases', () => {
        const normalized = normalizeSurface2DOpts({
            width: 8,
            height: 8,
            label: 's2d',
            colorrange: [10, 20],
            nanColor: '#333',
            alpha: 0.6,
            zorder: 6
        });
        expect(normalized.name).toBe('s2d');
        expect(normalized.vmin).toBe(10);
        expect(normalized.vmax).toBe(20);
        expect(normalized.nan_color).toBe('#333');
        expect(normalized.opacity).toBe(0.6);
        expect(normalized.zOrder).toBe(6);
    });

    it('normalizes image aliases', () => {
        const normalized = normalizeImageOpts({
            width: 2,
            height: 2,
            label: 'img',
            alpha: 0.8,
            filter: 'linear',
            zorder: 7
        });
        expect(normalized.name).toBe('img');
        expect(normalized.opacity).toBe(0.8);
        expect(normalized.interpolation).toBe('linear');
        expect(normalized.zOrder).toBe(7);
    });

    it('normalizes datashader colormap aliases', () => {
        const normalized = normalizeDatashaderOpts({
            width: 32,
            height: 24,
            label: 'ds',
            colorrange: [3, 12],
            nanColor: '#444',
            alpha: 0.9,
            zorder: 1,
            filter: 'linear'
        });
        expect(normalized.name).toBe('ds');
        expect(normalized.vmin).toBe(3);
        expect(normalized.vmax).toBe(12);
        expect(normalized.nan_color).toBe('#444');
        expect(normalized.opacity).toBe(0.9);
        expect(normalized.zOrder).toBe(1);
        expect(normalized.interpolation).toBe('linear');
    });

    it('normalizes quiver aliases and scale units', () => {
        const normalized = normalizeQuiverOpts({
            label: 'q',
            linewidth: 3,
            scaleUnits: 'normalized',
            colorrange: [0.2, 0.8],
            nanColor: '#555',
            alpha: 0.35,
            zorder: 9
        });
        expect(normalized.name).toBe('q');
        expect(normalized.width).toBe(3);
        expect(normalized.normalize).toBe(true);
        expect(normalized.vmin).toBe(0.2);
        expect(normalized.vmax).toBe(0.8);
        expect(normalized.nan_color).toBe('#555');
        expect(normalized.opacity).toBe(0.35);
        expect(normalized.zOrder).toBe(9);
    });

    it('normalizes hexbin aliases', () => {
        const normalized = normalizeHexbinOpts({
            label: 'hex',
            colorrange: [2, 22],
            nanColor: '#666',
            alpha: 0.45,
            zorder: 5
        });
        expect(normalized.name).toBe('hex');
        expect(normalized.vmin).toBe(2);
        expect(normalized.vmax).toBe(22);
        expect(normalized.nan_color).toBe('#666');
        expect(normalized.opacity).toBe(0.45);
        expect(normalized.zOrder).toBe(5);
    });

    it('normalizes streamplot aliases', () => {
        const normalized = normalizeStreamplotOpts({
            width: 10,
            height: 10,
            label: 'stream',
            colorrange: [0.1, 1.1],
            nanColor: '#777',
            alpha: 0.25,
            zorder: 8
        });
        expect(normalized.name).toBe('stream');
        expect(normalized.vmin).toBe(0.1);
        expect(normalized.vmax).toBe(1.1);
        expect(normalized.nan_color).toBe('#777');
        expect(normalized.opacity).toBe(0.25);
        expect(normalized.zOrder).toBe(8);
    });
});

