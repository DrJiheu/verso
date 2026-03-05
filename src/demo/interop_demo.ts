import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { Interaction } from '../ui/interaction';
import { loadCsv } from '../data/loaders';

export class InteropDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'interop-demo-' + Math.random().toString(36).substring(2, 6);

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
        new Interaction(this.fig);

        const ax = new Axis({ margins: { left: 60, right: 30, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'CSV Interop (loadCsv)';
        ax.xTitle = 't';
        ax.yTitle = 'value';
        this.fig.addAxis(ax);

        const status = document.createElement('div');
        Object.assign(status.style, {
            position: 'absolute',
            left: '20px',
            top: '70px',
            background: 'rgba(255,255,255,0.95)',
            border: '1px solid #ccc',
            borderRadius: '6px',
            padding: '8px 10px',
            fontSize: '12px',
            zIndex: '1005'
        });
        status.textContent = 'Loading /data/stream.csv ...';
        this.container.appendChild(status);

        try {
            const table = await loadCsv('/data/stream.csv');
            const x = table.columns.t;
            const y = table.columns.value;
            if (!x || !y) {
                throw new Error('CSV missing columns: t, value');
            }

            lines(ax, x, y, { color: [0.2, 0.7, 0.3, 1], width: 2 });
            ax.limits.xmin.set(x[0] ?? 0);
            ax.limits.xmax.set(x[x.length - 1] ?? 1);
            ax.limits.ymin.set(-2);
            ax.limits.ymax.set(2);

            status.textContent = 'Loaded CSV with columns: t, value';
        } catch (err) {
            const n = 200;
            const x = new Float32Array(n);
            const y = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const t = i * 0.05;
                x[i] = t;
                y[i] = Math.sin(t * 0.8);
            }
            lines(ax, x, y, { color: [0.9, 0.3, 0.2, 1], width: 2 });
            ax.limits.xmin.set(0);
            ax.limits.xmax.set(x[x.length - 1]);
            ax.limits.ymin.set(-1.2);
            ax.limits.ymax.set(1.2);

            const message = err instanceof Error ? err.message : 'CSV load failed';
            status.textContent = `CSV load failed: ${message}. Showing fallback data.`;
        }
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchInteropDemo() {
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

    const demo = new InteropDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}