import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { hist } from '../plots/hist';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class HistDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'hist-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Histogram';
        ax.xTitle = 'Value';
        ax.yTitle = 'Count';
        this.fig.addAxis(ax);

        const count = 3000;
        const data = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const u = Math.random();
            const v = Math.random();
            const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
            data[i] = z;
        }

        hist(ax, data, {
            bins: 32,
            color: '#e76f51',
            opacity: 0.85
        });

        ax.limits.xmin.set(-4);
        ax.limits.xmax.set(4);
        ax.limits.ymin.set(0);
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchHistDemo() {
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

    const demo = new HistDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}