import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { attachLegendToAxis, attachGpuLegendToAxis } from '../layout/plot_helpers';

export class LegendDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'legend-demo-' + Math.random().toString(36).substring(2, 6);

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

        const ax = new Axis({ margins: { left: 60, right: 60, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Legend (DOM vs GPU)';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const n = 400;
        const x = new Float32Array(n);
        const y1 = new Float32Array(n);
        const y2 = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = i / (n - 1) * 10;
            y1[i] = Math.sin(x[i]);
            y2[i] = Math.cos(x[i]);
        }

        lines(ax, x, y1, { name: 'Sine', color: [0.1, 0.4, 0.9, 1], width: 2 });
        lines(ax, x, y2, { name: 'Cosine', color: [0.9, 0.3, 0.2, 1], width: 2 });

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(10);
        ax.limits.ymin.set(-1.5);
        ax.limits.ymax.set(1.5);

        this.buildPanel(ax);
    }

    private buildPanel(ax: Axis) {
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

        const select = document.createElement('select');
        ['gpu', 'dom', 'off'].forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = `Legend: ${v.toUpperCase()}`;
            select.appendChild(opt);
        });
        select.value = 'gpu';
        panel.appendChild(select);

        let domLegend: any;
        let gpuLegend: any;

        const sync = () => {
            domLegend?.dispose();
            gpuLegend?.dispose();
            domLegend = undefined;
            gpuLegend = undefined;
            if (select.value == 'dom') domLegend = attachLegendToAxis(ax, this.container, { position: 'top-right' });
            if (select.value == 'gpu') gpuLegend = attachGpuLegendToAxis(ax, this.container, { position: 'top-right' });
        };

        select.onchange = sync;
        sync();

        this.container.appendChild(panel);
        this.cleanup.push(() => panel.remove());
        this.cleanup.push(() => domLegend?.dispose());
        this.cleanup.push(() => gpuLegend?.dispose());
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

export function launchLegendDemo() {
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

    const demo = new LegendDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}