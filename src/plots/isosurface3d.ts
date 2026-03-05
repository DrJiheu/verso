import type { Axis } from '../scene/axis';
import { Observable } from '../reactive/observable';
import { Mesh3DPlot, normalizeMesh3DOpts, type Mesh3DOpts } from './mesh3d';
import type { ColormapName } from './colormap';
import type { VolumeClipBox } from './volume3d';

export interface IsoSurface3DOpts extends Mesh3DOpts {
    width: number;
    height: number;
    depth: number;
    xRange?: [number, number];
    yRange?: [number, number];
    zRange?: [number, number];
    isoLevel?: number;
    level?: number;
    clip?: VolumeClipBox;
    clipPlanes?: VolumeClipBox;
    maxFaces?: number;
    colormap?: ColormapName;
    colorrange?: [number, number];
    vmin?: number;
    vmax?: number;
    alpha?: number;
    zorder?: number;
}

export function normalizeIsoSurface3DOpts(opts: IsoSurface3DOpts): IsoSurface3DOpts {
    const normalized = normalizeMesh3DOpts(opts) as IsoSurface3DOpts;
    if (opts.level !== undefined && opts.isoLevel === undefined) normalized.isoLevel = opts.level;
    if (opts.clipPlanes !== undefined && opts.clip === undefined) normalized.clip = opts.clipPlanes;
    if (Array.isArray(opts.colorrange) && opts.colorrange.length >= 2) {
        const [v0, v1] = opts.colorrange;
        if (Number.isFinite(v0) && Number.isFinite(v1)) {
            if (opts.vmin === undefined) normalized.vmin = v0;
            if (opts.vmax === undefined) normalized.vmax = v1;
        }
    }
    if (opts.alpha !== undefined && opts.opacity === undefined) normalized.opacity = opts.alpha;
    if (opts.zorder !== undefined) normalized.zOrder = opts.zorder;
    return normalized;
}

export interface IsoSurfaceGeometry {
    vertices: Float32Array;
    indices: Uint32Array;
}

type Vec3 = [number, number, number];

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

function voxelIndex(x: number, y: number, z: number, w: number, h: number): number {
    return z * w * h + y * w + x;
}

const FACE_CORNERS: Array<[Vec3, Vec3, Vec3, Vec3]> = [
    [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]], // -x
    [[1, 0, 1], [1, 1, 1], [1, 1, 0], [1, 0, 0]], // +x
    [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], // -y
    [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], // +y
    [[1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 0]], // -z
    [[0, 0, 1], [0, 1, 1], [1, 1, 1], [1, 0, 1]]  // +z
];

const FACE_NEIGHBOR_DELTA: Vec3[] = [
    [-1, 0, 0],
    [1, 0, 0],
    [0, -1, 0],
    [0, 1, 0],
    [0, 0, -1],
    [0, 0, 1]
];

export function buildIsoSurfaceVoxelGeometry(values: Float32Array, opts: IsoSurface3DOpts): IsoSurfaceGeometry {
    const resolved = normalizeIsoSurface3DOpts(opts);
    const width = Math.max(1, Math.floor(resolved.width));
    const height = Math.max(1, Math.floor(resolved.height));
    const depth = Math.max(1, Math.floor(resolved.depth));
    const expected = width * height * depth;
    if (values.length < expected) {
        throw new Error(`isosurface requires at least ${expected} values, got ${values.length}`);
    }

    let vmin = resolved.vmin ?? Infinity;
    let vmax = resolved.vmax ?? -Infinity;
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
    const iso = resolved.isoLevel ?? (vmin + (vmax - vmin) * 0.5);
    const xRange = resolved.xRange ?? [0, width - 1];
    const yRange = resolved.yRange ?? [0, height - 1];
    const zRange = resolved.zRange ?? [0, depth - 1];
    const maxFaces = Math.max(1, Math.floor(resolved.maxFaces ?? 250_000));

    const vertices: number[] = [];
    const indices: number[] = [];
    let faceCount = 0;

    const isInside = (x: number, y: number, z: number): boolean => {
        if (x < 0 || x >= width || y < 0 || y >= height || z < 0 || z >= depth) return false;
        const v = values[voxelIndex(x, y, z, width, height)];
        return Number.isFinite(v) && v >= iso;
    };

    const emitFace = (x: number, y: number, z: number, face: [Vec3, Vec3, Vec3, Vec3]) => {
        if (faceCount >= maxFaces) return;

        const localToWorld = (px: number, py: number, pz: number): Vec3 => {
            const wx = mapCoord(x + px, width, xRange);
            const wy = mapCoord(y + py, height, yRange);
            const wz = mapCoord(z + pz, depth, zRange);
            return [wx, wy, wz];
        };

        const p0 = localToWorld(face[0][0], face[0][1], face[0][2]);
        const p1 = localToWorld(face[1][0], face[1][1], face[1][2]);
        const p2 = localToWorld(face[2][0], face[2][1], face[2][2]);
        const p3 = localToWorld(face[3][0], face[3][1], face[3][2]);
        if (
            !inClip(p0[0], p0[1], p0[2], resolved.clip)
            && !inClip(p1[0], p1[1], p1[2], resolved.clip)
            && !inClip(p2[0], p2[1], p2[2], resolved.clip)
            && !inClip(p3[0], p3[1], p3[2], resolved.clip)
        ) {
            return;
        }

        const base = vertices.length / 3;
        vertices.push(
            p0[0], p0[1], p0[2],
            p1[0], p1[1], p1[2],
            p2[0], p2[1], p2[2],
            p3[0], p3[1], p3[2]
        );
        indices.push(base + 0, base + 1, base + 2, base + 0, base + 2, base + 3);
        faceCount++;
    };

    for (let z = 0; z < depth; z++) {
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (!isInside(x, y, z)) continue;
                for (let f = 0; f < 6; f++) {
                    const d = FACE_NEIGHBOR_DELTA[f];
                    if (!isInside(x + d[0], y + d[1], z + d[2])) {
                        emitFace(x, y, z, FACE_CORNERS[f]);
                        if (faceCount >= maxFaces) break;
                    }
                }
                if (faceCount >= maxFaces) break;
            }
            if (faceCount >= maxFaces) break;
        }
        if (faceCount >= maxFaces) break;
    }

    return {
        vertices: new Float32Array(vertices),
        indices: new Uint32Array(indices)
    };
}

export class IsoSurface3DPlot extends Mesh3DPlot {
    public readonly colormap: ColormapName;
    public readonly vmin: number;
    public readonly vmax: number;

    constructor(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: IsoSurface3DOpts) {
        const resolved = normalizeIsoSurface3DOpts(opts);
        const data = values instanceof Observable ? values.get() : values;
        const geometry = buildIsoSurfaceVoxelGeometry(data, resolved);
        super(axis, geometry.vertices, geometry.indices, {
            ...resolved,
            name: resolved.name ?? 'IsoSurface3D',
            shading: resolved.shading ?? 'lambert',
            color: resolved.color ?? [0.82, 0.72, 0.32, 0.9],
            wireframe: resolved.wireframe ?? false
        });

        let vmin = resolved.vmin ?? Infinity;
        let vmax = resolved.vmax ?? -Infinity;
        for (let i = 0; i < data.length; i++) {
            const v = data[i];
            if (!Number.isFinite(v)) continue;
            if (v < vmin) vmin = v;
            if (v > vmax) vmax = v;
        }
        if (!(vmax > vmin)) {
            vmin = 0;
            vmax = 1;
        }
        this.colormap = resolved.colormap ?? 'viridis';
        this.vmin = vmin;
        this.vmax = vmax;
    }

    getColorRange(): { vmin: number; vmax: number; colormap: ColormapName } {
        return {
            vmin: this.vmin,
            vmax: this.vmax,
            colormap: this.colormap
        };
    }
}

export function isosurface3d(axis: Axis, values: Float32Array | Observable<Float32Array>, opts: IsoSurface3DOpts): IsoSurface3DPlot {
    return new IsoSurface3DPlot(axis, values, opts);
}
