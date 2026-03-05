import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { hist } from '../plots/hist';
import { density1d } from '../plots/density';
import { rug } from '../plots/rug';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

function gaussian(rng: () => number, mean: number, std: number): number {
    const u1 = Math.max(1e-9, rng());
    const u2 = rng();
    const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z0 * std;
}

function seededRng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

export class Density1DDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = `density1d-demo-${Math.random().toString(36).slice(2, 6)}`;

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

        const ax = new Axis({ margins: { left: 58, right: 22, top: 28, bottom: 44 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Density1D + Histogram';
        ax.xTitle = 'value';
        ax.yTitle = 'density';
        this.fig.addAxis(ax);

        const rng = seededRng(2026);
        const n = 4200;
        const values = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const m = i < n * 0.6 ? -0.9 : 1.35;
            const s = i < n * 0.6 ? 0.55 : 0.35;
            values[i] = gaussian(rng, m, s);
        }

        hist(ax, values, {
            name: 'hist',
            bins: 50,
            density: true,
            color: [0.59, 0.7, 0.9, 0.35],
            opacity: 0.45
        });

        density1d(ax, values, {
            name: 'kde',
            color: '#1d4ed8',
            fillColor: [0.3, 0.5, 0.95, 0.16],
            lineWidth: 2.2,
            points: 280
        });

        rug(ax, values, {
            name: 'rug',
            axis: 'x',
            side: 'min',
            lengthFraction: 0.06,
            color: [0.1, 0.16, 0.24, 0.2]
        });

        ax.limits.xmin.set(-3.5);
        ax.limits.xmax.set(3.8);
        ax.limits.ymin.set(0);
        ax.limits.ymax.set(0.65);
    }

    dispose(): void {
        this.fig.dispose();
    }
}

export function launchDensity1DDemo(): void {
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

    const demo = new Density1DDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
