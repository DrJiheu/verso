import { Observable } from '../reactive/observable';
import { Axis } from '../scene/axis';
import { mesh3d, normalizeMesh3DOpts, type Mesh3DOpts, type Mesh3DPlot } from './mesh3d';

export interface Surface3DOpts extends Mesh3DOpts {
    width: number;
    height: number;
    xRange?: [number, number];
    yRange?: [number, number];
    zScale?: number;
    zOffset?: number;
    contourOverlay?: boolean;
    contourLevels?: number;
}

export function normalizeSurface3DOpts(opts: Surface3DOpts): Surface3DOpts {
    const normalized = normalizeMesh3DOpts(opts) as Surface3DOpts;
    return normalized;
}

export interface Surface3DGeometry {
    vertices: Float32Array;
    indices: Uint32Array;
}

export function buildSurface3DGeometry(values: Float32Array, opts: Surface3DOpts): Surface3DGeometry {
    const w = Math.max(2, Math.floor(opts.width));
    const h = Math.max(2, Math.floor(opts.height));
    const expected = w * h;
    if (values.length < expected) {
        throw new Error(`surface3d requires at least ${expected} values, got ${values.length}`);
    }
    const [xmin, xmax] = opts.xRange ?? [0, w - 1];
    const [ymin, ymax] = opts.yRange ?? [0, h - 1];
    const zScale = opts.zScale ?? 1;
    const zOffset = opts.zOffset ?? 0;

    const vertices = new Float32Array(expected * 3);
    for (let row = 0; row < h; row++) {
        const ty = h > 1 ? row / (h - 1) : 0;
        const y = ymin + (ymax - ymin) * ty;
        for (let col = 0; col < w; col++) {
            const tx = w > 1 ? col / (w - 1) : 0;
            const x = xmin + (xmax - xmin) * tx;
            const idx = row * w + col;
            const z = values[idx] * zScale + zOffset;
            const o = idx * 3;
            vertices[o + 0] = x;
            vertices[o + 1] = y;
            vertices[o + 2] = z;
        }
    }

    const quadCount = (w - 1) * (h - 1);
    const indices = new Uint32Array(quadCount * 6);
    let p = 0;
    for (let row = 0; row < h - 1; row++) {
        for (let col = 0; col < w - 1; col++) {
            const i0 = row * w + col;
            const i1 = i0 + 1;
            const i2 = i0 + w;
            const i3 = i2 + 1;
            indices[p++] = i0;
            indices[p++] = i2;
            indices[p++] = i1;
            indices[p++] = i1;
            indices[p++] = i2;
            indices[p++] = i3;
        }
    }

    return { vertices, indices };
}

export function surface3d(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: Surface3DOpts): Mesh3DPlot {
    const resolved = normalizeSurface3DOpts(opts);
    const data: Float32Array = values instanceof Observable ? values.get() : values;
    const geometry = buildSurface3DGeometry(data, resolved);
    const shouldUseScalarColor = (resolved.color === undefined)
        && (
            resolved.colormap !== undefined
            || resolved.colorrange !== undefined
            || resolved.vmin !== undefined
            || resolved.vmax !== undefined
            || resolved.lowclip !== undefined
            || resolved.highclip !== undefined
            || resolved.nan_color !== undefined
        );
    return mesh3d(axis, geometry.vertices, geometry.indices, {
        ...resolved,
        color: shouldUseScalarColor ? data : resolved.color
    });
}
