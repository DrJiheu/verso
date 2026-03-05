import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { streamplot } from '../plots/streamplot';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class StreamplotDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'streamplot-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Streamplot';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const width = 40;
        const height = 40;
        const extent = { xmin: -2, xmax: 2, ymin: -2, ymax: 2 };
        const u = new Float32Array(width * height);
        const v = new Float32Array(width * height);

        for (let j = 0; j < height; j++) {
            const y = extent.ymin + (extent.ymax - extent.ymin) * (j / (height - 1));
            for (let i = 0; i < width; i++) {
                const x = extent.xmin + (extent.xmax - extent.xmin) * (i / (width - 1));
                const r2 = x * x + y * y + 0.2;
                const idx = j * width + i;
                u[idx] = -y / r2;
                v[idx] = x / r2;
            }
        }

        streamplot(ax, u, v, {
            width,
            height,
            extent,
            density: 16,
            maxSteps: 160,
            stepSize: 0.06,
            lineOpts: { color: [0.1, 0.5, 0.9, 0.9], width: 1.2 }
        });

        ax.limits.xmin.set(extent.xmin);
        ax.limits.xmax.set(extent.xmax);
        ax.limits.ymin.set(extent.ymin);
        ax.limits.ymax.set(extent.ymax);
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchStreamplotDemo() {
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

    const demo = new StreamplotDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}