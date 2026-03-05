import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { scatter } from '../plots/scatter';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class ScatterDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'scatter-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Scatter Plot';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const count = 2000;
        const x = new Float32Array(count);
        const y = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const t = Math.random() * Math.PI * 2;
            const r = 1 + Math.random() * 2;
            x[i] = Math.cos(t) * r;
            y[i] = Math.sin(t) * r;
        }

        scatter(ax, x, y, { color: [0.9, 0.4, 0.2, 0.85], size: 5, opacity: 0.9 });

        ax.limits.xmin.set(-3.2);
        ax.limits.xmax.set(3.2);
        ax.limits.ymin.set(-3.2);
        ax.limits.ymax.set(3.2);
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchScatterDemo() {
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

    const demo = new ScatterDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}