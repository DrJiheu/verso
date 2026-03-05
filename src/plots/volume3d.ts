import type { Axis } from '../scene/axis';
import { Observable } from '../reactive/observable';
import { Scatter3DPlot, type Scatter3DOpts } from './scatter3d';
import { buildColormapLut, parseColorToRgba, type ColormapName } from './colormap';
import { normalizeCommonPlotOpts } from './common_opts';

export type VolumeRenderMode = 'maxip' | 'mean' | 'slice';
export type VolumeSliceAxis = 'x' | 'y' | 'z';

export interface VolumeClipBox {
    xmin?: number;
    xmax?: number;
    ymin?: number;
    ymax?: number;
    zmin?: number;
    zmax?: number;
}

export interface Volume3DOpts extends Omit<Scatter3DOpts, 'color' | 'size'> {
    label?: string;
    width: number;
    height: number;
    depth: number;
    xRange?: [number, number];
    yRange?: [number, number];
    zRange?: [number, number];
    mode?: VolumeRenderMode | 'mip';
    sliceAxis?: VolumeSliceAxis;
    sliceIndex?: number;
    stride?: number;
    threshold?: number;
    pointSize?: number;
    colormap?: ColormapName;
    colorrange?: [number, number];
    opacityScale?: number;
    opacityRange?: [number, number];
    gamma?: number;
    clip?: VolumeClipBox;
    vmin?: number;
    vmax?: number;
    lowclip?: number[] | string;
    highclip?: number[] | string;
    nan_color?: number[] | string;
    nanColor?: number[] | string;
    alpha?: number;
    zorder?: number;
}

export interface VolumePointCloud {
    x: Float32Array;
    y: Float32Array;
    z: Float32Array;
    colors: Float32Array;
    sizes: Float32Array;
    vmin: number;
    vmax: number;
}

export function normalizeVolume3DOpts(opts: Volume3DOpts): Volume3DOpts {
    const normalized: Volume3DOpts = normalizeCommonPlotOpts({ ...opts });
    if (opts.label !== undefined) normalized.name = opts.label;
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    if (opts.mode === 'mip') normalized.mode = 'maxip';
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [v0, v1] = opts.colorrange;
        if (Number.isFinite(v0) && Number.isFinite(v1)) {
            if (opts.vmin === undefined) normalized.vmin = v0;
            if (opts.vmax === undefined) normalized.vmax = v1;
        }
    }
    if (opts.nanColor !== undefined && opts.nan_color === undefined) normalized.nan_color = opts.nanColor;
    return normalized;
}

function clampIndex(v: number, maxInclusive: number): number {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(maxInclusive, Math.floor(v)));
}

function resolveBounds(opts: Volume3DOpts): {
    width: number;
    height: number;
    depth: number;
    xRange: [number, number];
    yRange: [number, number];
    zRange: [number, number];
} {
    const width = Math.max(1, Math.floor(opts.width));
    const height = Math.max(1, Math.floor(opts.height));
    const depth = Math.max(1, Math.floor(opts.depth));
    return {
        width,
        height,
        depth,
        xRange: opts.xRange ?? [0, width - 1],
        yRange: opts.yRange ?? [0, height - 1],
        zRange: opts.zRange ?? [0, depth - 1]
    };
}

function voxelIndex(x: number, y: number, z: number, w: number, h: number): number {
    return z * w * h + y * w + x;
}

function normValue(v: number, vmin: number, vmax: number): number {
    if (!Number.isFinite(v)) return 0;
    if (!(vmax > vmin)) return 0;
    return Math.max(0, Math.min(1, (v - vmin) / (vmax - vmin)));
}

function mapCoord(i: number, n: number, range: [number, number]): number {
    if (n <= 1) return range[0];
    const t = i / (n - 1);
    return range[0] + (range[1] - range[0]) * t;
}

function inClip(x: number, y: number, z: number, clip?: VolumeClipBox): boolean {
    if (!clip) return true;
    if (clip.xmin !== undefined && x < clip.xmin) return false;
    if (clip.xmax !== undefined && x > clip.xmax) return false;
    if (clip.ymin !== undefined && y < clip.ymin) return false;
    if (clip.ymax !== undefined && y > clip.ymax) return false;
    if (clip.zmin !== undefined && z < clip.zmin) return false;
    if (clip.zmax !== undefined && z > clip.zmax) return false;
    return true;
}

export function buildVolumePointCloud(values: Float32Array, opts: Volume3DOpts): VolumePointCloud {
    const resolved = normalizeVolume3DOpts(opts);
    const bounds = resolveBounds(resolved);
    const expected = bounds.width * bounds.height * bounds.depth;
    if (values.length < expected) {
        throw new Error(`volume3d requires at least ${expected} values, got ${values.length}`);
    }

    const mode = resolved.mode ?? 'maxip';
    const stride = Math.max(1, Math.floor(resolved.stride ?? 1));
    const threshold = resolved.threshold ?? Number.NEGATIVE_INFINITY;
    const pointSize = Math.max(0.1, resolved.pointSize ?? 2.2);
    const opacityScale = Math.max(0, resolved.opacityScale ?? 0.85);
    const opacityRange = resolved.opacityRange ?? [0, 1];
    const gamma = Math.max(1e-6, resolved.gamma ?? 1);
    const cmap = buildColormapLut(resolved.colormap ?? 'viridis', 256);

    let vmin = resolved.vmin ?? Infinity;
    let vmax = resolved.vmax ?? -Infinity;
    if (!(Number.isFinite(vmin) && Number.isFinite(vmax) && vmax > vmin)) {
        for (let i = 0; i < expected; i++) {
            const v = values[i];
            if (!Number.isFinite(v)) continue;
            if (v < vmin) vmin = v;
            if (v > vmax) vmax = v;
        }
        if (!(vmax > vmin)) {
            vmin = 0;
            vmax = 1;
        }
    }

    const xOut: number[] = [];
    const yOut: number[] = [];
    const zOut: number[] = [];
    const sizeOut: number[] = [];
    const colorOut: number[] = [];

    const parseClipColor = (value: number[] | string | undefined, fallback: [number, number, number, number]) => {
        if (value === undefined) return fallback;
        return parseColorToRgba(value);
    };
    const lowClipColor = parseClipColor(resolved.lowclip, [cmap[0] / 255, cmap[1] / 255, cmap[2] / 255, cmap[3] / 255]);
    const highClipColor = parseClipColor(resolved.highclip, [cmap[255 * 4 + 0] / 255, cmap[255 * 4 + 1] / 255, cmap[255 * 4 + 2] / 255, cmap[255 * 4 + 3] / 255]);
    const nanColor = parseClipColor(resolved.nan_color, [0, 0, 0, 0]);

    const emit = (xi: number, yi: number, zi: number, raw: number) => {
        const x = mapCoord(xi, bounds.width, bounds.xRange);
        const y = mapCoord(yi, bounds.height, bounds.yRange);
        const z = mapCoord(zi, bounds.depth, bounds.zRange);
        if (!inClip(x, y, z, resolved.clip)) return;
        if (raw < threshold) return;
        const rawT = (raw - vmin) / Math.max(1e-6, vmax - vmin);
        const t = Math.max(0, Math.min(1, Math.pow(normValue(raw, vmin, vmax), gamma)));
        const lutIdx = Math.max(0, Math.min(255, Math.round(t * 255))) * 4;
        xOut.push(x);
        yOut.push(y);
        zOut.push(z);
        sizeOut.push(pointSize);
        let c0 = cmap[lutIdx + 0] / 255;
        let c1 = cmap[lutIdx + 1] / 255;
        let c2 = cmap[lutIdx + 2] / 255;
        let c3 = Math.max(0, Math.min(1, (opacityRange[0] + (opacityRange[1] - opacityRange[0]) * t) * opacityScale));
        if (!Number.isFinite(raw)) {
            c0 = nanColor[0]; c1 = nanColor[1]; c2 = nanColor[2]; c3 = nanColor[3];
        } else if (rawT < 0) {
            c0 = lowClipColor[0]; c1 = lowClipColor[1]; c2 = lowClipColor[2]; c3 = lowClipColor[3];
        } else if (rawT > 1) {
            c0 = highClipColor[0]; c1 = highClipColor[1]; c2 = highClipColor[2]; c3 = highClipColor[3];
        }
        colorOut.push(
            c0,
            c1,
            c2,
            c3
        );
    };

    if (mode === 'slice') {
        const axis = resolved.sliceAxis ?? 'z';
        if (axis === 'z') {
            const zi = clampIndex(resolved.sliceIndex ?? Math.floor(bounds.depth / 2), bounds.depth - 1);
            for (let y = 0; y < bounds.height; y += stride) {
                for (let x = 0; x < bounds.width; x += stride) {
                    emit(x, y, zi, values[voxelIndex(x, y, zi, bounds.width, bounds.height)]);
                }
            }
        } else if (axis === 'y') {
            const yi = clampIndex(resolved.sliceIndex ?? Math.floor(bounds.height / 2), bounds.height - 1);
            for (let z = 0; z < bounds.depth; z += stride) {
                for (let x = 0; x < bounds.width; x += stride) {
                    emit(x, yi, z, values[voxelIndex(x, yi, z, bounds.width, bounds.height)]);
                }
            }
        } else {
            const xi = clampIndex(resolved.sliceIndex ?? Math.floor(bounds.width / 2), bounds.width - 1);
            for (let z = 0; z < bounds.depth; z += stride) {
                for (let y = 0; y < bounds.height; y += stride) {
                    emit(xi, y, z, values[voxelIndex(xi, y, z, bounds.width, bounds.height)]);
                }
            }
        }
    } else if (mode === 'mean') {
        for (let y = 0; y < bounds.height; y += stride) {
            for (let x = 0; x < bounds.width; x += stride) {
                let sum = 0;
                let count = 0;
                for (let z = 0; z < bounds.depth; z++) {
                    const v = values[voxelIndex(x, y, z, bounds.width, bounds.height)];
                    if (!Number.isFinite(v)) continue;
                    sum += v;
                    count++;
                }
                const mean = count > 0 ? sum / count : Number.NaN;
                emit(x, y, Math.floor(bounds.depth * 0.5), mean);
            }
        }
    } else {
        for (let y = 0; y < bounds.height; y += stride) {
            for (let x = 0; x < bounds.width; x += stride) {
                let best = Number.NEGATIVE_INFINITY;
                let bestZ = 0;
                for (let z = 0; z < bounds.depth; z++) {
                    const v = values[voxelIndex(x, y, z, bounds.width, bounds.height)];
                    if (v > best) {
                        best = v;
                        bestZ = z;
                    }
                }
                emit(x, y, bestZ, best);
            }
        }
    }

    return {
        x: new Float32Array(xOut),
        y: new Float32Array(yOut),
        z: new Float32Array(zOut),
        colors: new Float32Array(colorOut),
        sizes: new Float32Array(sizeOut),
        vmin,
        vmax
    };
}

export class Volume3DPlot extends Scatter3DPlot {
    public readonly colormap: ColormapName;
    public readonly vmin: number;
    public readonly vmax: number;

    constructor(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: Volume3DOpts) {
        const resolved = normalizeVolume3DOpts(opts);
        const data = values instanceof Observable ? values.get() : values;
        const cloud = buildVolumePointCloud(data, resolved);
        super(axis, cloud.x, cloud.y, cloud.z, {
            ...resolved,
            size: cloud.sizes,
            color: cloud.colors,
            shape: resolved.shape ?? 'square',
            softAA: resolved.softAA ?? true,
            opacity: resolved.opacity ?? 1,
            name: resolved.name ?? 'Volume3D'
        });
        this.colormap = resolved.colormap ?? 'viridis';
        this.vmin = cloud.vmin;
        this.vmax = cloud.vmax;
    }

    getColorRange(): { vmin: number; vmax: number; colormap: ColormapName } {
        return {
            vmin: this.vmin,
            vmax: this.vmax,
            colormap: this.colormap
        };
    }
}

export function volume3d(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: Volume3DOpts): Volume3DPlot {
    return new Volume3DPlot(axis, values, opts);
}
