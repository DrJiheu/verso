import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { errorbars } from '../plots/errorbars';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class ErrorbarsDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'errorbars-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Error Bars';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const n = 16;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const yerr = new Float32Array(n);
        let maxY = 0;
        for (let i = 0; i < n; i++) {
            x[i] = i;
            y[i] = 1.5 + Math.sin(i * 0.4) * 0.9;
            yerr[i] = 0.2 + Math.random() * 0.3;
            maxY = Math.max(maxY, y[i] + yerr[i]);
        }

        errorbars(ax, x, y, {
            color: '#2a9d8f',
            width: 2,
            capSize: 8,
            yerr,
            orientation: 'y',
            opacity: 0.9
        });

        ax.limits.xmin.set(-0.5);
        ax.limits.xmax.set(n - 0.5);
        ax.limits.ymin.set(0);
        ax.limits.ymax.set(maxY * 1.2);
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchErrorbarsDemo() {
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

    const demo = new ErrorbarsDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}