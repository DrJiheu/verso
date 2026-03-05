import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { scatter3d } from '../plots/scatter3d';
import { line3d } from '../plots/line3d';
import { surface3d } from '../plots/surface3d';
import { volume3d } from '../plots/volume3d';
import { isosurface3d } from '../plots/isosurface3d';

export class Plot3DDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = `plot3d-demo-${Math.random().toString(36).slice(2, 6)}`;

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        void this.init();
    }

    private async init(): Promise<void> {
        await this.fig.ready();
        const interaction = new Interaction(this.fig);
        new Toolbar(this.fig, this.container, {}, interaction);

        const ax = new Axis({ margins: { left: 54, right: 20, top: 26, bottom: 44 } });
        ax.title = '3D Scatter + Line + Surface';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        ax.enable3D({
            projection: 'perspective',
            target: [0, 0, 0],
            distance: 22,
            yaw: 0.85,
            pitch: 0.4
        });
        this.fig.addAxis(ax);

        const n = 9000;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const z = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = (i / Math.max(1, n - 1)) * Math.PI * 28;
            const r = 2.5 + 0.7 * Math.sin(t * 0.35);
            x[i] = Math.cos(t) * r;
            y[i] = Math.sin(t) * r;
            z[i] = -6 + 12 * (i / Math.max(1, n - 1));
        }
        scatter3d(ax, x, y, z, {
            name: 'helix-points',
            size: 2,
            sizeScale: 1.2,
            color: [0.08, 0.55, 0.93, 0.82],
            shape: 'circle',
            softAA: true
        });

        const ln = 2200;
        const lx = new Float32Array(ln);
        const ly = new Float32Array(ln);
        const lz = new Float32Array(ln);
        for (let i = 0; i < ln; i++) {
            const t = (i / Math.max(1, ln - 1)) * Math.PI * 16;
            lx[i] = Math.cos(t) * (4 + Math.cos(t * 0.4));
            ly[i] = Math.sin(t) * (4 + Math.cos(t * 0.4));
            lz[i] = 2.5 * Math.sin(t * 0.22);
        }
        line3d(ax, lx, ly, lz, {
            name: 'orbit-line',
            color: [0.96, 0.24, 0.28, 0.95]
        });

        const w = 68;
        const h = 52;
        const values = new Float32Array(w * h);
        for (let row = 0; row < h; row++) {
            const yy = (row / Math.max(1, h - 1)) * 2 - 1;
            for (let col = 0; col < w; col++) {
                const xx = (col / Math.max(1, w - 1)) * 2 - 1;
                values[row * w + col] = 0.85 * Math.sin(xx * 4.3) * Math.cos(yy * 3.7);
            }
        }
        surface3d(ax, values, {
            width: w,
            height: h,
            xRange: [-7, 7],
            yRange: [-5.5, 5.5],
            zScale: 2.8,
            zOffset: -3.2,
            color: [0.86, 0.76, 0.25, 0.68],
            shading: 'phong',
            shininess: 44,
            wireframe: true,
            wireColor: [0.05, 0.08, 0.12, 0.45],
            ambient: 0.28,
            lightDirection: [0.25, 1, 0.35]
        });

        const vw = 22;
        const vh = 18;
        const vd = 16;
        const voxels = new Float32Array(vw * vh * vd);
        for (let z = 0; z < vd; z++) {
            const zz = (z / Math.max(1, vd - 1)) * 2 - 1;
            for (let y = 0; y < vh; y++) {
                const yy = (y / Math.max(1, vh - 1)) * 2 - 1;
                for (let x = 0; x < vw; x++) {
                    const xx = (x / Math.max(1, vw - 1)) * 2 - 1;
                    const r2 = xx * xx + yy * yy + zz * zz;
                    const ripple = Math.sin((xx + yy + zz) * 6.5) * 0.12;
                    voxels[z * vw * vh + y * vw + x] = Math.exp(-r2 * 3.2) + ripple;
                }
            }
        }

        volume3d(ax, voxels, {
            name: 'volume-maxip',
            width: vw,
            height: vh,
            depth: vd,
            xRange: [-6.8, 6.8],
            yRange: [-5.4, 5.4],
            zRange: [-4.8, 4.8],
            mode: 'maxip',
            stride: 1,
            pointSize: 1.6,
            colormap: 'plasma',
            opacityScale: 0.72,
            threshold: 0.12
        });

        isosurface3d(ax, voxels, {
            name: 'iso-shell',
            width: vw,
            height: vh,
            depth: vd,
            xRange: [-6.8, 6.8],
            yRange: [-5.4, 5.4],
            zRange: [-4.8, 4.8],
            isoLevel: 0.44,
            color: [0.38, 0.86, 0.74, 0.42],
            shading: 'phong',
            wireframe: true,
            wireColor: [0.02, 0.08, 0.09, 0.26],
            ambient: 0.3,
            maxFaces: 22_000
        });
    }

    dispose(): void {
        this.fig.dispose();
    }
}

export function launch3DDemo(): void {
    const container = document.createElement('div');
    Object.assign(container.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        background: '#fff',
        zIndex: '99999'
    });
    document.body.appendChild(container);

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close Demo';
    Object.assign(closeBtn.style, {
        position: 'absolute',
        top: '10px',
        right: '10px',
        zIndex: '100000'
    });

    const demo = new Plot3DDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
