import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { voronoiplot } from '../plots/voronoi';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class VoronoiDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = `voronoi-demo-${Math.random().toString(36).slice(2, 6)}`;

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

        const ax = new Axis({ margins: { left: 56, right: 24, top: 28, bottom: 44 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Voronoi Plot';
        ax.xTitle = 'x';
        ax.yTitle = 'y';
        this.fig.addAxis(ax);

        const n = 48;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const values = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = i / Math.max(1, n - 1);
            const a = t * Math.PI * 2;
            const r = 2.7 + Math.sin(a * 3.3) * 0.8 + (Math.random() - 0.5) * 0.4;
            x[i] = Math.cos(a) * r + (Math.random() - 0.5) * 0.9;
            y[i] = Math.sin(a) * r + (Math.random() - 0.5) * 0.9;
            values[i] = Math.sin(a * 2.1) + Math.cos(r * 0.9);
        }

        voronoiplot(ax, x, y, {
            name: 'voronoi-cells',
            values,
            lowColor: '#bfdbfe',
            highColor: '#1d4ed8',
            lineWidth: 1.6,
            opacity: 0.95,
            showSites: true,
            siteSize: 5
        });

        ax.limits.xmin.set(-4.3);
        ax.limits.xmax.set(4.3);
        ax.limits.ymin.set(-4.3);
        ax.limits.ymax.set(4.3);
    }

    dispose(): void {
        this.fig.dispose();
    }
}

export function launchVoronoiDemo(): void {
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

    const demo = new VoronoiDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
