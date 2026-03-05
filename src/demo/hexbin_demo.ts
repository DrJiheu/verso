import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { hexbin } from '../plots/hexbin';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class HexbinDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'hexbin-demo-' + Math.random().toString(36).substring(2, 6);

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

        const ax = new Axis({ margins: { left: 64, right: 24, top: 34, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Hexbin Density Plot';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const n = 140000;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = i / Math.max(1, n - 1);
            const cluster = i % 3;
            const jitterX = (Math.random() - 0.5) * 1.2;
            const jitterY = (Math.random() - 0.5) * 1.2;
            if (cluster === 0) {
                x[i] = 1.5 + Math.cos(t * Math.PI * 6) * 0.9 + jitterX;
                y[i] = 1.2 + Math.sin(t * Math.PI * 7) * 0.7 + jitterY;
            } else if (cluster === 1) {
                x[i] = 5.5 + Math.cos(t * Math.PI * 9) * 1.1 + jitterX;
                y[i] = 3.2 + Math.sin(t * Math.PI * 5) * 0.9 + jitterY;
            } else {
                x[i] = 3.7 + Math.cos(t * Math.PI * 12) * 0.8 + jitterX;
                y[i] = 5.3 + Math.sin(t * Math.PI * 8) * 1.0 + jitterY;
            }
        }

        hexbin(ax, x, y, {
            gridSize: 48,
            minCount: 2,
            lowColor: '#bfdbfe',
            highColor: '#1d4ed8',
            opacity: 0.92
        });

        ax.limits.xmin.set(-0.5);
        ax.limits.xmax.set(7.5);
        ax.limits.ymin.set(-0.5);
        ax.limits.ymax.set(7.0);
    }

    dispose() {
        this.fig.dispose();
    }
}

export function launchHexbinDemo() {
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

    const demo = new HexbinDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
