import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { bars } from '../plots/bar';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class BarDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'bar-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Bar Plot';
        ax.xTitle = 'Category';
        ax.yTitle = 'Value';
        this.fig.addAxis(ax);

        const n = 8;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        let maxY = 0;
        for (let i = 0; i < n; i++) {
            x[i] = i;
            const v = 2 + Math.sin(i * 0.6) * 1.4 + i * 0.2;
            y[i] = v;
            maxY = Math.max(maxY, v);
        }

        const plot = bars(ax, x, y, {
            color: '#4c78a8',
            width: 0.75,
            opacity: 0.9
        });

        ax.limits.xmin.set(-0.6);
        ax.limits.xmax.set(n - 0.4);
        ax.limits.ymin.set(0);
        ax.limits.ymax.set(maxY * 1.2);

        this.buildPanel(plot);
    }

    private buildPanel(plot: ReturnType<typeof bars>) {
        const panel = document.createElement('div');
        Object.assign(panel.style, {
            position: 'absolute',
            left: '20px',
            top: '70px',
            background: 'rgba(255,255,255,0.95)',
            border: '1px solid #ccc',
            borderRadius: '6px',
            padding: '10px',
            fontSize: '12px',
            zIndex: '1005'
        });

        const opacity = document.createElement('input');
        opacity.type = 'range';
        opacity.min = '0';
        opacity.max = '1';
        opacity.step = '0.05';
        opacity.value = '0.9';
        panel.appendChild(opacity);

        const label = document.createElement('span');
        label.textContent = ' Opacity: 0.90';
        label.style.marginLeft = '6px';
        panel.appendChild(label);

        opacity.oninput = () => {
            const v = parseFloat(opacity.value);
            label.textContent = ` Opacity: ${v.toFixed(2)}`;
            plot.setOpts({ opacity: v });
        };

        this.container.appendChild(panel);
        this.cleanup.push(() => panel.remove());
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

export function launchBarDemo() {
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

    const demo = new BarDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}