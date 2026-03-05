import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { contour } from '../plots/contour';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class ContourDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'contour-demo-' + Math.random().toString(36).substring(2, 6);

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        this.init();
    }

    private async init() {
        await this.fig.ready();

        const interaction = new Interaction(this.fig);
        new Toolbar(this.fig, this.container, {}, interaction);

        const ax = new Axis({ margins: { left: 60, right: 30, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Contour';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const width = 140;
        const height = 140;
        const values = new Float32Array(width * height);
        for (let j = 0; j < height; j++) {
            const ty = j / (height - 1);
            const y = -2 + ty * 4;
            for (let i = 0; i < width; i++) {
                const tx = i / (width - 1);
                const x = -2 + tx * 4;
                const r = Math.sqrt(x * x + y * y);
                values[j * width + i] = Math.sin(r * 3) * Math.cos(x * 1.2);
            }
        }

        contour(ax, values, {
            width,
            height,
            extent: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
            levels: 12,
            colormap: 'viridis',
            lineWidth: 1.6,
            softAA: 'analytic',
            opacity: 0.95
        });

        ax.limits.xmin.set(-2);
        ax.limits.xmax.set(2);
        ax.limits.ymin.set(-2);
        ax.limits.ymax.set(2);
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchContourDemo() {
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

    const demo = new ContourDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}