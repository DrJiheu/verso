import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { scatter } from '../plots/scatter';
import { density2d } from '../plots/density';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class DensityDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = `density-demo-${Math.random().toString(36).slice(2, 6)}`;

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

        const ax = new Axis({ margins: { left: 58, right: 24, top: 28, bottom: 44 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Density2D + Contours';
        ax.xTitle = 'x';
        ax.yTitle = 'y';
        this.fig.addAxis(ax);

        const n = 5000;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = i / Math.max(1, n - 1);
            const a = t * Math.PI * 18;
            const r = 0.35 + 2.7 * t;
            x[i] = Math.cos(a) * r + (Math.random() - 0.5) * 0.55;
            y[i] = Math.sin(a * 0.82) * r * 0.7 + (Math.random() - 0.5) * 0.45;
        }

        density2d(ax, x, y, {
            width: 140,
            height: 110,
            contour: true,
            contourLevels: 12,
            contourColor: [0.06, 0.09, 0.12, 0.9],
            colormap: 'magma',
            opacity: 0.9
        });

        const sampleN = 350;
        const sx = new Float32Array(sampleN);
        const sy = new Float32Array(sampleN);
        for (let i = 0; i < sampleN; i++) {
            const idx = Math.floor((i / sampleN) * n);
            sx[i] = x[idx];
            sy[i] = y[idx];
        }
        scatter(ax, sx, sy, {
            name: 'sample points',
            color: [0.95, 0.95, 0.95, 0.55],
            size: 2.5,
            opacity: 0.8
        });

        ax.limits.xmin.set(-3.8);
        ax.limits.xmax.set(3.8);
        ax.limits.ymin.set(-3.2);
        ax.limits.ymax.set(3.2);
    }

    dispose(): void {
        this.fig.dispose();
    }
}

export function launchDensityDemo(): void {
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

    const demo = new DensityDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
