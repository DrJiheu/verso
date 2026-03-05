import { describe, expect, it } from 'vitest';
import { normalizeScatter3DOpts } from '../../plots/scatter3d';
import { normalizeLine3DOpts } from '../../plots/line3d';
import { normalizeMesh3DOpts } from '../../plots/mesh3d';
import { normalizeMeshInstances3DOpts } from '../../plots/mesh_instances3d';
import { normalizeSurface3DOpts } from '../../plots/surface3d';
import { buildVolumePointCloud, normalizeVolume3DOpts } from '../../plots/volume3d';
import { normalizeIsoSurface3DOpts } from '../../plots/isosurface3d';

describe('phase25e 3d parity', () => {
    it('normalizes scatter3d marker/color aliases and metadata', () => {
        const normalized = normalizeScatter3DOpts({
            label: 's3d',
            marker: 'triangle',
            markersize: 7,
            colorrange: [2, 6],
            nanColor: '#111',
            alpha: 0.35,
            zorder: 4
        });
        expect(normalized.name).toBe('s3d');
        expect(normalized.shape).toBe('triangle');
        expect(normalized.size).toBe(7);
        expect(normalized.vmin).toBe(2);
        expect(normalized.vmax).toBe(6);
        expect(normalized.nan_color).toBe('#111');
        expect(normalized.opacity).toBe(0.35);
        expect(normalized.zOrder).toBe(4);
    });

    it('normalizes line3d colormap aliases and metadata', () => {
        const normalized = normalizeLine3DOpts({
            label: 'l3d',
            colorrange: [1, 9],
            nanColor: '#222',
            alpha: 0.7,
            zorder: 8
        });
        expect(normalized.name).toBe('l3d');
        expect(normalized.vmin).toBe(1);
        expect(normalized.vmax).toBe(9);
        expect(normalized.nan_color).toBe('#222');
        expect(normalized.opacity).toBe(0.7);
        expect(normalized.zOrder).toBe(8);
    });

    it('normalizes mesh3d material presets and color aliases', () => {
        const normalized = normalizeMesh3DOpts({
            label: 'm3d',
            material: 'shiny',
            colorrange: [3, 12],
            nanColor: '#333',
            alpha: 0.6,
            zorder: 5
        });
        expect(normalized.name).toBe('m3d');
        expect(normalized.shading).toBe('phong');
        expect(normalized.shininess).toBe(48);
        expect(normalized.vmin).toBe(3);
        expect(normalized.vmax).toBe(12);
        expect(normalized.nan_color).toBe('#333');
        expect(normalized.opacity).toBe(0.6);
        expect(normalized.zOrder).toBe(5);
    });

    it('normalizes meshinstances3d aliases and color controls', () => {
        const normalized = normalizeMeshInstances3DOpts({
            label: 'inst',
            colorrange: [0.2, 0.9],
            nanColor: '#444',
            alpha: 0.5,
            zorder: 3
        });
        expect(normalized.name).toBe('inst');
        expect(normalized.vmin).toBe(0.2);
        expect(normalized.vmax).toBe(0.9);
        expect(normalized.nan_color).toBe('#444');
        expect(normalized.opacity).toBe(0.5);
        expect(normalized.zOrder).toBe(3);
    });

    it('normalizes surface3d inherited mesh aliases', () => {
        const normalized = normalizeSurface3DOpts({
            width: 2,
            height: 2,
            label: 'surf',
            colorrange: [10, 20],
            nanColor: '#555',
            alpha: 0.4,
            zorder: 2
        });
        expect(normalized.name).toBe('surf');
        expect(normalized.vmin).toBe(10);
        expect(normalized.vmax).toBe(20);
        expect(normalized.nan_color).toBe('#555');
        expect(normalized.opacity).toBe(0.4);
        expect(normalized.zOrder).toBe(2);
    });

    it('normalizes volume3d aliases and mode compatibility', () => {
        const normalized = normalizeVolume3DOpts({
            width: 2,
            height: 2,
            depth: 2,
            label: 'vol',
            mode: 'mip',
            colorrange: [0.1, 0.8],
            nanColor: '#666',
            alpha: 0.25,
            zorder: 6
        });
        expect(normalized.name).toBe('vol');
        expect(normalized.mode).toBe('maxip');
        expect(normalized.vmin).toBe(0.1);
        expect(normalized.vmax).toBe(0.8);
        expect(normalized.nan_color).toBe('#666');
        expect(normalized.opacity).toBe(0.25);
        expect(normalized.zOrder).toBe(6);
    });

    it('applies volume3d clip/nan transfer colors deterministically', () => {
        const values = new Float32Array([-1, 0.5, 2, Number.NaN]);
        const cloud = buildVolumePointCloud(values, {
            width: 4,
            height: 1,
            depth: 1,
            mode: 'slice',
            sliceAxis: 'z',
            sliceIndex: 0,
            vmin: 0,
            vmax: 1,
            lowclip: '#ff0000',
            highclip: '#00ff00',
            nan_color: '#0000ff'
        });
        expect(cloud.x.length).toBe(4);
        expect(Array.from(cloud.colors.slice(0, 4))).toEqual([1, 0, 0, 1]);
        expect(Array.from(cloud.colors.slice(8, 12))).toEqual([0, 1, 0, 1]);
        expect(Array.from(cloud.colors.slice(12, 16))).toEqual([0, 0, 1, 1]);
    });

    it('normalizes isosurface aliases', () => {
        const normalized = normalizeIsoSurface3DOpts({
            width: 2,
            height: 2,
            depth: 2,
            label: 'iso',
            level: 0.42,
            clipPlanes: { xmin: 0, xmax: 1 },
            colorrange: [0.15, 0.75],
            alpha: 0.3,
            zorder: 7
        });
        expect(normalized.name).toBe('iso');
        expect(normalized.isoLevel).toBe(0.42);
        expect(normalized.clip).toEqual({ xmin: 0, xmax: 1 });
        expect(normalized.vmin).toBe(0.15);
        expect(normalized.vmax).toBe(0.75);
        expect(normalized.opacity).toBe(0.3);
        expect(normalized.zOrder).toBe(7);
    });
});
