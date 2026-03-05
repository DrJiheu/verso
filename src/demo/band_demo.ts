import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { band } from '../plots/band';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class BandDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'band-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Band / Fill Between';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const n = 300;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const yLow = new Float32Array(n);
        const yHigh = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = i / (n - 1) * Math.PI * 2;
            x[i] = t;
            const base = Math.sin(t) * 0.8;
            const spread = 0.2 + 0.2 * Math.cos(t * 1.5);
            y[i] = base;
            yLow[i] = base - spread;
            yHigh[i] = base + spread;
        }

        const bandPlot = band(ax, x, yLow, yHigh, {
            color: '#2a9d8f',
            opacity: 0.35
        });
        lines(ax, x, y, { color: [0.1, 0.2, 0.3, 1], width: 2 });

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(Math.PI * 2);
        ax.limits.ymin.set(-1.5);
        ax.limits.ymax.set(1.5);

        this.buildPanel(bandPlot);
    }

    private buildPanel(bandPlot: ReturnType<typeof band>) {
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
        opacity.value = '0.35';
        panel.appendChild(opacity);

        const label = document.createElement('span');
        label.textContent = ' Opacity: 0.35';
        label.style.marginLeft = '6px';
        panel.appendChild(label);

        opacity.oninput = () => {
            const v = parseFloat(opacity.value);
            label.textContent = ` Opacity: ${v.toFixed(2)}`;
            bandPlot.setOpts({ opacity: v });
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

export function launchBandDemo() {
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

    const demo = new BandDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}