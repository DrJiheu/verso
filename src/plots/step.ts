import { Axis } from '../scene/axis';
import { lines, type LinePlot, type LineOpts } from './lines';
import { Observable, isObservable } from '../reactive/observable';

export interface StepOpts extends LineOpts {
    where?: 'pre' | 'post' | 'mid';
}

function toF32(values: Float32Array | number[]): Float32Array {
    return values instanceof Float32Array ? values : new Float32Array(values);
}

function toObs(input: Float32Array | number[] | Observable<Float32Array | number[]>): Observable<Float32Array> {
    if (isObservable(input)) {
        const source = input as Observable<Float32Array | number[]>;
        const out = new Observable<Float32Array>(toF32(source.get()));
        source.subscribe((v) => out.set(toF32(v)));
        return out;
    }
    return new Observable<Float32Array>(toF32(input as Float32Array | number[]));
}

export function buildStepData(x: Float32Array, y: Float32Array, where: 'pre' | 'post' | 'mid'): { xs: Float32Array; ys: Float32Array } {
    const len = Math.min(x.length, y.length);
    if (len === 0) return { xs: new Float32Array(0), ys: new Float32Array(0) };
    if (len === 1) return { xs: new Float32Array([x[0]]), ys: new Float32Array([y[0]]) };

    const xs: number[] = [];
    const ys: number[] = [];

    if (where === 'mid') {
        for (let i = 0; i < len - 1; i++) {
            const mid = (x[i] + x[i + 1]) * 0.5;
            xs.push(x[i], mid, mid);
            ys.push(y[i], y[i], y[i + 1]);
        }
        xs.push(x[len - 1]);
        ys.push(y[len - 1]);
        return { xs: new Float32Array(xs), ys: new Float32Array(ys) };
    }

    if (where === 'pre') {
        xs.push(x[0]);
        ys.push(y[0]);
        for (let i = 1; i < len; i++) {
            xs.push(x[i - 1], x[i]);
            ys.push(y[i], y[i]);
        }
        return { xs: new Float32Array(xs), ys: new Float32Array(ys) };
    }

    // post (default)
    xs.push(x[0]);
    ys.push(y[0]);
    for (let i = 1; i < len; i++) {
        xs.push(x[i], x[i]);
        ys.push(y[i - 1], y[i]);
    }
    return { xs: new Float32Array(xs), ys: new Float32Array(ys) };
}

export function step(
    axis: Axis,
    x: Float32Array | number[] | Observable<Float32Array | number[]>,
    y: Float32Array | number[] | Observable<Float32Array | number[]>,
    opts: StepOpts = {}
): LinePlot {
    const where = opts.where ?? 'post';
    const xo = toObs(x);
    const yo = toObs(y);
    const seed = buildStepData(xo.get(), yo.get(), where);
    const xs = new Observable<Float32Array>(seed.xs);
    const ys = new Observable<Float32Array>(seed.ys);
    const rebuild = () => {
        const out = buildStepData(xo.get(), yo.get(), where);
        xs.set(out.xs);
        ys.set(out.ys);
    };
    xo.subscribe(rebuild);
    yo.subscribe(rebuild);
    const { where: _where, ...lineOpts } = opts;
    return lines(axis, xs, ys, lineOpts as LineOpts);
}
