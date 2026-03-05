import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { densityContourOverlay } from '../plots/analysis_overlays';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class AnalysisOverlayDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = `analysis-overlay-demo-${Math.random().toString(36).slice(2, 6)}`;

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
        ax.title = 'Analysis Overlay: Density + Contour + Samples';
        ax.xTitle = 'x';
        ax.yTitle = 'y';
        this.fig.addAxis(ax);

        const n = 6200;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = i / Math.max(1, n - 1);
            const a = t * Math.PI * 20;
            const r = 0.35 + 2.8 * t;
            x[i] = Math.cos(a * 0.95) * r + (Math.random() - 0.5) * 0.6;
            y[i] = Math.sin(a * 1.05) * (r * 0.78) + (Math.random() - 0.5) * 0.5;
        }

        densityContourOverlay(ax, x, y, {
            name: 'density+contour',
            width: 160,
            height: 120,
            colormap: 'turbo',
            contour: true,
            contourLevels: 11,
            contourColor: [0.06, 0.1, 0.15, 0.92],
            contourWidth: 1.2,
            showPoints: true,
            pointSample: 360,
            pointOpts: {
                color: [0.98, 0.98, 1, 0.58],
                size: 2
            }
        });

        ax.limits.xmin.set(-4.0);
        ax.limits.xmax.set(4.0);
        ax.limits.ymin.set(-3.3);
        ax.limits.ymax.set(3.3);
    }

    dispose(): void {
        this.fig.dispose();
    }
}

export function launchAnalysisOverlayDemo(): void {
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

    const demo = new AnalysisOverlayDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
