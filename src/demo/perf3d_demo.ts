import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { scatter3d } from '../plots/scatter3d';
import { line3d } from '../plots/line3d';
import { surface3d } from '../plots/surface3d';

function seededRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

export class Perf3DDemo {
    private fig: Figure;
    private initPromise: Promise<void>;
    private axis: Axis | null = null;

    constructor(container: HTMLElement) {
        if (!container.id) container.id = `perf3d-demo-${Math.random().toString(36).slice(2, 6)}`;

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        this.initPromise = this.init();
    }

    private async init(): Promise<void> {
        await this.fig.ready();

        const ax = new Axis({ margins: { left: 56, right: 20, top: 24, bottom: 42 } });
        ax.title = '3D Performance Scene';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        ax.enable3D({
            target: [0, 0, 0],
            distance: 28,
            yaw: 0.75,
            pitch: 0.38
        });
        this.fig.addAxis(ax);
        this.axis = ax;

        const rng = seededRng(42);
        const n = 260_000;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const z = new Float32Array(n);
        const colors = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
            const u = rng() * Math.PI * 2;
            const v = rng() * 2 - 1;
            const r = 7 + (rng() - 0.5) * 1.8;
            const c = Math.sqrt(1 - v * v);
            x[i] = Math.cos(u) * c * r;
            y[i] = v * r;
            z[i] = Math.sin(u) * c * r;
            const o = i * 4;
            colors[o + 0] = 0.12 + 0.75 * (i / n);
            colors[o + 1] = 0.22 + 0.55 * (1 - i / n);
            colors[o + 2] = 0.88;
            colors[o + 3] = 0.75;
        }
        scatter3d(ax, x, y, z, {
            color: colors,
            size: 1.5,
            sizeScale: 1.05,
            softAA: true
        });

        const ln = 5000;
        const lx = new Float32Array(ln);
        const ly = new Float32Array(ln);
        const lz = new Float32Array(ln);
        for (let i = 0; i < ln; i++) {
            const t = (i / Math.max(1, ln - 1)) * Math.PI * 20;
            lx[i] = Math.cos(t) * 8;
            ly[i] = Math.sin(t * 0.6) * 5;
            lz[i] = Math.sin(t) * 8;
        }
        line3d(ax, lx, ly, lz, { color: [0.98, 0.31, 0.27, 0.95] });

        const w = 80;
        const h = 80;
        const values = new Float32Array(w * h);
        for (let row = 0; row < h; row++) {
            const yy = (row / Math.max(1, h - 1)) * 2 - 1;
            for (let col = 0; col < w; col++) {
                const xx = (col / Math.max(1, w - 1)) * 2 - 1;
                values[row * w + col] = Math.sin(xx * 6.1) * Math.cos(yy * 5.4);
            }
        }
        surface3d(ax, values, {
            width: w,
            height: h,
            xRange: [-10, 10],
            yRange: [-10, 10],
            zScale: 1.6,
            zOffset: -8,
            color: [0.92, 0.82, 0.24, 0.55],
            shading: 'lambert',
            wireframe: true,
            wireColor: [0.08, 0.12, 0.18, 0.45],
            ambient: 0.28
        });
    }

    ready(): Promise<void> {
        return this.initPromise;
    }

    getFigure(): Figure {
        return this.fig;
    }

    getAxis(): Axis | null {
        return this.axis;
    }

    dispose(): void {
        this.axis = null;
        this.fig.dispose();
    }
}
