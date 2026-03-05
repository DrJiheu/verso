import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { quiver } from '../plots/quiver';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class QuiverDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'quiver-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Quiver';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const nx = 16;
        const ny = 16;
        const count = nx * ny;
        const x = new Float32Array(count);
        const y = new Float32Array(count);
        const u = new Float32Array(count);
        const v = new Float32Array(count);
        const cx = (nx - 1) / 2;
        const cy = (ny - 1) / 2;

        let k = 0;
        for (let j = 0; j < ny; j++) {
            for (let i = 0; i < nx; i++) {
                x[k] = i;
                y[k] = j;
                const dx = i - cx;
                const dy = j - cy;
                u[k] = -dy * 0.2;
                v[k] = dx * 0.2;
                k++;
            }
        }

        quiver(ax, x, y, u, v, {
            width: 2,
            headLength: 8,
            headWidth: 6,
            opacity: 0.9,
            normalize: false,
            scale: 1
        });

        ax.limits.xmin.set(-1);
        ax.limits.xmax.set(nx);
        ax.limits.ymin.set(-1);
        ax.limits.ymax.set(ny);
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchQuiverDemo() {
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

    const demo = new QuiverDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}