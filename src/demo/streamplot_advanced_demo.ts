import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { vectorFieldOverlay } from '../plots/analysis_overlays';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class StreamplotAdvancedDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = `streamplot-adv-demo-${Math.random().toString(36).slice(2, 6)}`;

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

        const ax = new Axis({ margins: { left: 60, right: 26, top: 28, bottom: 46 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Streamplot Advanced (Deterministic + Adaptive + Speed Styling)';
        ax.xTitle = 'x';
        ax.yTitle = 'y';
        this.fig.addAxis(ax);

        const width = 54;
        const height = 54;
        const extent = { xmin: -2.6, xmax: 2.6, ymin: -2.6, ymax: 2.6 };
        const u = new Float32Array(width * height);
        const v = new Float32Array(width * height);

        for (let j = 0; j < height; j++) {
            const y = extent.ymin + (extent.ymax - extent.ymin) * (j / Math.max(1, height - 1));
            for (let i = 0; i < width; i++) {
                const x = extent.xmin + (extent.xmax - extent.xmin) * (i / Math.max(1, width - 1));
                const r2 = x * x + y * y + 0.35;
                const idx = j * width + i;
                const swirlU = -y / r2;
                const swirlV = x / r2;
                const sourceU = 0.22 * x;
                const sourceV = 0.22 * y;
                const shearU = 0.15 * Math.sin(y * 1.8);
                const shearV = 0.1 * Math.cos(x * 1.6);
                u[idx] = swirlU + sourceU + shearU;
                v[idx] = swirlV + sourceV + shearV;
            }
        }

        vectorFieldOverlay(ax, u, v, {
            width,
            height,
            extent,
            quiverStride: 4,
            quiverOpts: {
                color: [0.06, 0.12, 0.2, 0.5],
                width: 1,
                headLength: 7,
                headWidth: 6
            },
            streamOpts: {
                density: 19,
                seedMode: 'random',
                randomSeed: 2408,
                seedJitter: 0.25,
                maxSteps: 220,
                maxStreamlines: 360,
                minPoints: 6,
                integrator: 'rk2',
                adaptiveStep: true,
                bidirectional: true,
                colorBySpeed: true,
                widthBySpeed: true,
                widthRange: [0.9, 3.0],
                lowColor: '#38bdf8',
                highColor: '#ef4444',
                lineOpts: {
                    opacity: 0.9
                }
            }
        });

        ax.limits.xmin.set(extent.xmin);
        ax.limits.xmax.set(extent.xmax);
        ax.limits.ymin.set(extent.ymin);
        ax.limits.ymax.set(extent.ymax);
    }

    dispose(): void {
        this.fig.dispose();
    }
}

export function launchStreamplotAdvancedDemo(): void {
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

    const demo = new StreamplotAdvancedDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
