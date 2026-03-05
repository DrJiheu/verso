import { Axis } from '../scene/axis';
import { scatter, type ScatterPlot, type ScatterOpts } from './scatter';
import { density2d, type Density2DGroup, type Density2DOpts } from './density';
import { quiver, type QuiverPlot, type QuiverOpts } from './quiver';
import { streamplot, type StreamplotGroup, type StreamplotOpts } from './streamplot';

type NumericArray = Float32Array | number[];

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

export interface DensityContourOverlayOpts extends Density2DOpts {
    showPoints?: boolean;
    pointOpts?: ScatterOpts;
    pointSample?: number;
}

export class DensityContourOverlayGroup {
    public density: Density2DGroup;
    public points: ScatterPlot | null;

    constructor(density: Density2DGroup, points: ScatterPlot | null) {
        this.density = density;
        this.points = points;
    }

    dispose(): void {
        this.density.dispose();
        this.points?.dispose();
        this.points = null;
    }
}

export function densityContourOverlay(axis: Axis, x: NumericArray, y: NumericArray, opts: DensityContourOverlayOpts): DensityContourOverlayGroup {
    const density = density2d(axis, x, y, opts);
    let points: ScatterPlot | null = null;
    if (opts.showPoints ?? false) {
        const sample = Math.max(1, Math.floor(opts.pointSample ?? 250));
        const len = Math.min(x.length, y.length);
        const outX = new Float32Array(Math.min(sample, len));
        const outY = new Float32Array(Math.min(sample, len));
        if (len > 0) {
            for (let i = 0; i < outX.length; i++) {
                const idx = clamp(Math.floor((i / Math.max(1, outX.length - 1)) * (len - 1)), 0, len - 1);
                outX[i] = x[idx] as number;
                outY[i] = y[idx] as number;
            }
        }
        points = scatter(axis, outX, outY, {
            name: (opts.name ?? 'Density2D') + '.Points',
            color: [0.98, 0.98, 1, 0.55],
            size: 2,
            opacity: 0.8,
            ...(opts.pointOpts ?? {})
        });
    }
    return new DensityContourOverlayGroup(density, points);
}

export interface VectorGridData {
    x: Float32Array;
    y: Float32Array;
}

export function buildVectorGrid(width: number, height: number, extent: { xmin: number; xmax: number; ymin: number; ymax: number }, stride = 1): VectorGridData {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const step = Math.max(1, Math.floor(stride));
    const outX: number[] = [];
    const outY: number[] = [];
    for (let j = 0; j < h; j += step) {
        const ty = h <= 1 ? 0 : j / (h - 1);
        const y = extent.ymin + (extent.ymax - extent.ymin) * ty;
        for (let i = 0; i < w; i += step) {
            const tx = w <= 1 ? 0 : i / (w - 1);
            const x = extent.xmin + (extent.xmax - extent.xmin) * tx;
            outX.push(x);
            outY.push(y);
        }
    }
    return {
        x: new Float32Array(outX),
        y: new Float32Array(outY)
    };
}

export interface VectorFieldOverlayOpts {
    width: number;
    height: number;
    extent: { xmin: number; xmax: number; ymin: number; ymax: number };
    quiverStride?: number;
    quiverOpts?: QuiverOpts;
    streamOpts?: Omit<StreamplotOpts, 'width' | 'height' | 'extent'>;
}

export class VectorFieldOverlayGroup {
    public quiver: QuiverPlot | null;
    public stream: StreamplotGroup;

    constructor(quiverPlot: QuiverPlot | null, streamGroup: StreamplotGroup) {
        this.quiver = quiverPlot;
        this.stream = streamGroup;
    }

    dispose(): void {
        this.quiver?.dispose();
        this.quiver = null;
        this.stream.dispose();
    }
}

export function vectorFieldOverlay(axis: Axis, u: Float32Array, v: Float32Array, opts: VectorFieldOverlayOpts): VectorFieldOverlayGroup {
    const width = Math.max(1, Math.floor(opts.width));
    const height = Math.max(1, Math.floor(opts.height));
    const extent = opts.extent;
    const stream = streamplot(axis, u, v, {
        width,
        height,
        extent,
        density: 16,
        maxSteps: 160,
        stepSize: Math.min((extent.xmax - extent.xmin) / width, (extent.ymax - extent.ymin) / height),
        colorBySpeed: true,
        widthBySpeed: true,
        ...(opts.streamOpts ?? {})
    });

    const stride = Math.max(1, Math.floor(opts.quiverStride ?? 3));
    const grid = buildVectorGrid(width, height, extent, stride);
    const vecU: number[] = [];
    const vecV: number[] = [];
    const gxStep = stride;
    const gyStep = stride;
    for (let j = 0; j < height; j += gyStep) {
        for (let i = 0; i < width; i += gxStep) {
            const idx = j * width + i;
            vecU.push(u[idx] ?? 0);
            vecV.push(v[idx] ?? 0);
        }
    }

    const quiverPlot = quiver(axis, grid.x, grid.y, new Float32Array(vecU), new Float32Array(vecV), {
        color: [0.12, 0.2, 0.3, 0.58],
        width: 1.2,
        headLength: 8,
        headWidth: 6,
        scale: 1,
        ...(opts.quiverOpts ?? {})
    });

    return new VectorFieldOverlayGroup(quiverPlot, stream);
}
