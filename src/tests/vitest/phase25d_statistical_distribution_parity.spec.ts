import { describe, expect, it } from 'vitest';
import { normalizeDensity1DOpts, normalizeDensity2DOpts } from '../../plots/density';
import { normalizeVoronoiOpts } from '../../plots/voronoi';
import { normalizeBoxPlotOpts } from '../../plots/boxplot';
import { normalizeViolinOpts } from '../../plots/violin';
import { normalizeRugOpts, buildRugSegments } from '../../plots/rug';
import { normalizeStripOpts, normalizeBeeswarmLiteOpts, buildStripPositions } from '../../plots/strip';

describe('phase25d statistical/distribution parity', () => {
    it('normalizes density1d aliases and style controls', () => {
        const normalized = normalizeDensity1DOpts({
            label: 'd1',
            alpha: 0.4,
            zorder: 3,
            linewidth: 2.5,
            fillcolor: '#123456',
            resolution: 96
        });
        expect(normalized.name).toBe('d1');
        expect(normalized.opacity).toBe(0.4);
        expect(normalized.zOrder).toBe(3);
        expect(normalized.lineWidth).toBe(2.5);
        expect(normalized.fillColor).toBe('#123456');
        expect(normalized.points).toBe(96);
    });

    it('normalizes density2d aliases and grid controls', () => {
        const normalized = normalizeDensity2DOpts({
            width: 32,
            height: 24,
            label: 'd2',
            alpha: 0.9,
            zorder: 2,
            filter: 'nearest',
            colorrange: [1, 9],
            bandwidth: 0.2,
            nanColor: '#111'
        });
        expect(normalized.name).toBe('d2');
        expect(normalized.opacity).toBe(0.9);
        expect(normalized.zOrder).toBe(2);
        expect(normalized.interpolation).toBe('nearest');
        expect(normalized.vmin).toBe(1);
        expect(normalized.vmax).toBe(9);
        expect(normalized.bandwidthX).toBe(0.2);
        expect(normalized.bandwidthY).toBe(0.2);
        expect(normalized.nan_color).toBe('#111');
    });

    it('normalizes voronoi aliases and clipping metadata', () => {
        const normalized = normalizeVoronoiOpts({
            label: 'vor',
            alpha: 0.5,
            zorder: 7,
            linewidth: 1.8,
            colorrange: [2, 8],
            nanColor: '#222',
            clipExtent: { xmin: -1, xmax: 1, ymin: -2, ymax: 2 }
        });
        expect(normalized.name).toBe('vor');
        expect(normalized.opacity).toBe(0.5);
        expect(normalized.zOrder).toBe(7);
        expect(normalized.lineWidth).toBe(1.8);
        expect(normalized.vmin).toBe(2);
        expect(normalized.vmax).toBe(8);
        expect(normalized.nan_color).toBe('#222');
        expect(normalized.extent).toEqual({ xmin: -1, xmax: 1, ymin: -2, ymax: 2 });
    });

    it('normalizes boxplot aliases', () => {
        const normalized = normalizeBoxPlotOpts({
            label: 'box',
            color: '#333',
            edgecolor: '#444',
            edgewidth: 1.1,
            linewidth: 2.2,
            fillalpha: 0.3,
            alpha: 0.8,
            zorder: 6
        });
        expect(normalized.name).toBe('box');
        expect(normalized.boxColor).toBe('#333');
        expect(normalized.boxLineColor).toBe('#444');
        expect(normalized.boxLineWidth).toBe(1.1);
        expect(normalized.whiskerWidth).toBe(2.2);
        expect(normalized.opacity).toBe(0.8);
        expect(normalized.boxOpacity).toBe(0.3);
        expect(normalized.zOrder).toBe(6);
    });

    it('normalizes violin aliases and density controls', () => {
        const normalized = normalizeViolinOpts({
            label: 'vio',
            alpha: 0.55,
            zorder: 5,
            linewidth: 1.6,
            color: '#555',
            fillalpha: 0.25,
            resolution: 48
        });
        expect(normalized.name).toBe('vio');
        expect(normalized.opacity).toBe(0.55);
        expect(normalized.zOrder).toBe(5);
        expect(normalized.lineWidth).toBe(1.6);
        expect(normalized.colors).toEqual(['#555']);
        expect(normalized.points).toBe(48);
    });

    it('normalizes rug aliases and color mapping aliases', () => {
        const normalized = normalizeRugOpts({
            label: 'rug',
            orientation: 'y',
            tickLength: 0.2,
            offset: 0.1,
            linewidth: 2.1,
            alpha: 0.4,
            zorder: 4,
            colorrange: [0.1, 0.9],
            nanColor: '#666'
        });
        expect(normalized.name).toBe('rug');
        expect(normalized.axis).toBe('y');
        expect(normalized.lengthFraction).toBe(0.2);
        expect(normalized.offsetFraction).toBe(0.1);
        expect(normalized.width).toBe(2.1);
        expect(normalized.opacity).toBe(0.4);
        expect(normalized.zOrder).toBe(4);
        expect(normalized.vmin).toBe(0.1);
        expect(normalized.vmax).toBe(0.9);
        expect(normalized.nan_color).toBe('#666');
    });

    it('normalizes strip aliases', () => {
        const normalized = normalizeStripOpts({
            label: 'strip',
            marker: 'square',
            markersize: 6,
            markerstrokecolor: '#000',
            markerstrokewidth: 1.5,
            alpha: 0.6,
            zorder: 3
        });
        expect(normalized.name).toBe('strip');
        expect(normalized.shape).toBe('square');
        expect(normalized.size).toBe(6);
        expect(normalized.strokeColor).toBe('#000');
        expect(normalized.strokeWidth).toBe(1.5);
        expect(normalized.opacity).toBe(0.6);
        expect(normalized.zOrder).toBe(3);
    });

    it('normalizes beeswarm-lite aliases', () => {
        const normalized = normalizeBeeswarmLiteOpts({
            label: 'swarm',
            marker: 'triangle',
            markersize: 5,
            markerstrokecolor: '#123',
            markerstrokewidth: 0.8,
            collisionSpacing: 0.12,
            alpha: 0.7,
            zorder: 2
        });
        expect(normalized.name).toBe('swarm');
        expect(normalized.shape).toBe('triangle');
        expect(normalized.size).toBe(5);
        expect(normalized.strokeColor).toBe('#123');
        expect(normalized.strokeWidth).toBe(0.8);
        expect(normalized.pointRadius).toBe(0.12);
        expect(normalized.opacity).toBe(0.7);
        expect(normalized.zOrder).toBe(2);
    });

    it('buildStripPositions supports symmetric stack strategy deterministically', () => {
        const out = buildStripPositions(
            new Float32Array([1]),
            [new Float32Array([10, 10, 10, 10, 10])],
            { stackStrategy: 'symmetric', jitter: 0.4, orientation: 'vertical' }
        );
        const xs = Array.from(out.x).map((v) => Number(v.toFixed(3)));
        expect(xs).toEqual([1, 1.1, 0.9, 1.2, 0.8]);
    });

    it('buildRugSegments supports offset and jitter while preserving finite filtering', () => {
        const data = buildRugSegments(new Float32Array([1, Number.NaN, 2]), {
            axis: 'x',
            side: 'min',
            lengthFraction: 0.1,
            offsetFraction: 0.05,
            jitter: 0,
            xmin: 0,
            xmax: 10,
            ymin: -5,
            ymax: 5,
            color: [0, 0, 0, 1]
        });
        expect(data.length).toBe(16);
        expect(Array.from(data.slice(0, 4))).toEqual([1, -4.5, 1, -3.5]);
    });
});
