import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { heatmap } from '../plots/heatmap';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class HeatmapDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'heatmap-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Heatmap';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const width = 240;
        const height = 200;
        const values = new Float32Array(width * height);
        for (let j = 0; j < height; j++) {
            const ty = j / (height - 1);
            for (let i = 0; i < width; i++) {
                const tx = i / (width - 1);
                values[j * width + i] = Math.sin(tx * Math.PI * 3) * Math.cos(ty * Math.PI * 2);
            }
        }

        heatmap(ax, values, {
            width,
            height,
            extent: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
            colormap: 'viridis',
            interpolation: 'linear',
            opacity: 1.0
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

export function launchHeatmapDemo() {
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

    const demo = new HeatmapDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}