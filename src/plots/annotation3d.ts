import type { Axis } from '../scene/axis';
import { Observable } from '../reactive/observable';
import { scatter3d, type Scatter3DOpts, type Scatter3DPlot } from './scatter3d';
import { line3d, type Line3DOpts, type Line3DPlot } from './line3d';
import { mesh3d, type Mesh3DOpts, type Mesh3DPlot } from './mesh3d';

export type Vec3 = [number, number, number];

export interface PointMarker3DOpts extends Scatter3DOpts {
    point?: Vec3;
}

export interface SegmentDistance3DOpts {
    name?: string;
    color?: Line3DOpts['color'];
    opacity?: number;
}

export interface PlaneNote3DOpts {
    name?: string;
    color?: Mesh3DOpts['color'];
    opacity?: number;
    wireframe?: boolean;
    wireColor?: Mesh3DOpts['wireColor'];
}

export function distance3D(a: Vec3, b: Vec3): number {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    return Math.hypot(dx, dy, dz);
}

function toVec3(v: Vec3): Vec3 {
    return [v[0], v[1], v[2]];
}

export class PointMarker3DAnnotation {
    public readonly plot: Scatter3DPlot;
    private point: Vec3;
    private x = new Float32Array(1);
    private y = new Float32Array(1);
    private z = new Float32Array(1);

    constructor(axis: Axis, point: Vec3, opts: PointMarker3DOpts = {}) {
        this.point = toVec3(point);
        this.sync();
        this.plot = scatter3d(axis, this.x, this.y, this.z, {
            name: opts.name ?? 'PointMarker3D',
            size: opts.size ?? 8,
            color: opts.color ?? [0.98, 0.35, 0.2, 0.95],
            shape: opts.shape ?? 'square',
            softAA: opts.softAA ?? true,
            opacity: opts.opacity ?? 1
        });
    }

    private sync(): void {
        this.x[0] = this.point[0];
        this.y[0] = this.point[1];
        this.z[0] = this.point[2];
    }

    public setPoint(point: Vec3): void {
        this.point = toVec3(point);
        this.sync();
        (this.plot.x as any).set?.(this.x);
        (this.plot.y as any).set?.(this.y);
        (this.plot.z as any).set?.(this.z);
    }

    public getPoint(): Vec3 {
        return toVec3(this.point);
    }

    public dispose(): void {
        this.plot.dispose();
    }
}

export class SegmentDistance3DAnnotation {
    public readonly plot: Line3DPlot;
    private a: Vec3;
    private b: Vec3;
    private x = new Float32Array(2);
    private y = new Float32Array(2);
    private z = new Float32Array(2);

    constructor(axis: Axis, a: Vec3, b: Vec3, opts: SegmentDistance3DOpts = {}) {
        this.a = toVec3(a);
        this.b = toVec3(b);
        this.sync();
        this.plot = line3d(axis, this.x, this.y, this.z, {
            name: opts.name ?? 'SegmentDistance3D',
            color: opts.color ?? [0.98, 0.2, 0.22, 0.95],
            opacity: opts.opacity ?? 1
        });
    }

    private sync(): void {
        this.x[0] = this.a[0];
        this.y[0] = this.a[1];
        this.z[0] = this.a[2];
        this.x[1] = this.b[0];
        this.y[1] = this.b[1];
        this.z[1] = this.b[2];
    }

    public setEndpoints(a: Vec3, b: Vec3): void {
        this.a = toVec3(a);
        this.b = toVec3(b);
        this.sync();
        (this.plot.x as any).set?.(this.x);
        (this.plot.y as any).set?.(this.y);
        (this.plot.z as any).set?.(this.z);
    }

    public getEndpoints(): { a: Vec3; b: Vec3 } {
        return { a: toVec3(this.a), b: toVec3(this.b) };
    }

    public distance(): number {
        return distance3D(this.a, this.b);
    }

    public dispose(): void {
        this.plot.dispose();
    }
}

export class PlaneNote3DAnnotation {
    public readonly plot: Mesh3DPlot;
    private origin: Vec3;
    private u: Vec3;
    private v: Vec3;
    private vertices = new Float32Array(12);
    private indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
    private verticesObs: Observable<Float32Array<ArrayBuffer>>;
    private indicesObs: Observable<Uint32Array<ArrayBuffer>>;

    constructor(axis: Axis, origin: Vec3, u: Vec3, v: Vec3, opts: PlaneNote3DOpts = {}) {
        this.origin = toVec3(origin);
        this.u = toVec3(u);
        this.v = toVec3(v);
        this.sync();
        this.verticesObs = new Observable(this.vertices);
        this.indicesObs = new Observable(this.indices);
        this.plot = mesh3d(axis, this.verticesObs, this.indicesObs, {
            name: opts.name ?? 'PlaneNote3D',
            color: opts.color ?? [0.2, 0.66, 0.96, 0.28],
            opacity: opts.opacity ?? 1,
            wireframe: opts.wireframe ?? true,
            wireColor: opts.wireColor ?? [0.08, 0.16, 0.24, 0.45],
            shading: 'unlit'
        });
    }

    private writeVertex(index: number, x: number, y: number, z: number): void {
        const o = index * 3;
        this.vertices[o + 0] = x;
        this.vertices[o + 1] = y;
        this.vertices[o + 2] = z;
    }

    private sync(): void {
        const o = this.origin;
        const u = this.u;
        const v = this.v;
        this.writeVertex(0, o[0], o[1], o[2]);
        this.writeVertex(1, o[0] + u[0], o[1] + u[1], o[2] + u[2]);
        this.writeVertex(2, o[0] + u[0] + v[0], o[1] + u[1] + v[1], o[2] + u[2] + v[2]);
        this.writeVertex(3, o[0] + v[0], o[1] + v[1], o[2] + v[2]);
    }

    public setPlane(origin: Vec3, u: Vec3, v: Vec3): void {
        this.origin = toVec3(origin);
        this.u = toVec3(u);
        this.v = toVec3(v);
        this.sync();
        this.verticesObs.set(this.vertices);
        this.indicesObs.set(this.indices);
    }

    public getPlane(): { origin: Vec3; u: Vec3; v: Vec3 } {
        return { origin: toVec3(this.origin), u: toVec3(this.u), v: toVec3(this.v) };
    }

    public dispose(): void {
        this.plot.dispose();
    }
}

export function pointMarker3d(axis: Axis, point: Vec3, opts: PointMarker3DOpts = {}): PointMarker3DAnnotation {
    return new PointMarker3DAnnotation(axis, point, opts);
}

export function segmentDistance3d(axis: Axis, a: Vec3, b: Vec3, opts: SegmentDistance3DOpts = {}): SegmentDistance3DAnnotation {
    return new SegmentDistance3DAnnotation(axis, a, b, opts);
}

export function planeNote3d(axis: Axis, origin: Vec3, u: Vec3, v: Vec3, opts: PlaneNote3DOpts = {}): PlaneNote3DAnnotation {
    return new PlaneNote3DAnnotation(axis, origin, u, v, opts);
}
