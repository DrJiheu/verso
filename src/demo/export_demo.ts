import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { Interaction } from '../ui/interaction';
import { SavePanel } from '../ui/save_panel';

export class ExportDemo {
    private fig: Figure;
    private container: HTMLElement;
    private savePanel: SavePanel | null = null;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'export-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'Export (PNG / SVG / PDF)';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const n = 400;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = i / (n - 1) * 10;
            y[i] = Math.sin(x[i]) * 0.8 + Math.cos(x[i] * 0.25) * 0.3;
        }
        lines(ax, x, y, { color: [0.2, 0.6, 0.9, 1], width: 2 });

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(10);
        ax.limits.ymin.set(-1.5);
        ax.limits.ymax.set(1.5);

        this.savePanel = new SavePanel(this.fig, this.container);
        this.savePanel.show();

        const note = document.createElement('div');
        note.textContent = 'Use the Save panel to export PNG/JPEG/SVG/PDF.';
        Object.assign(note.style, {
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
        this.container.appendChild(note);
    }

    dispose() {
        this.savePanel?.hide();
        this.savePanel = null;
        this.fig.dispose();
    }
}

export function launchExportDemo() {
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

    const demo = new ExportDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}