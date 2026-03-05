import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { heatmap } from '../plots/heatmap';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { attachColorbarToPlot, attachGpuColorbarToPlot } from '../layout/plot_helpers';

export class ColorbarDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'colorbar-demo-' + Math.random().toString(36).substring(2, 6);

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

        const ax = new Axis({ margins: { left: 60, right: 80, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Colorbar (DOM vs GPU)';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const gridW = 220;
        const gridH = 220;
        const values = new Float32Array(gridW * gridH);
        for (let j = 0; j < gridH; j++) {
            const ty = j / (gridH - 1);
            for (let i = 0; i < gridW; i++) {
                const tx = i / (gridW - 1);
                values[j * gridW + i] = Math.sin(tx * Math.PI * 3) * Math.cos(ty * Math.PI * 2);
            }
        }

        const plot = heatmap(ax, values, {
            width: gridW,
            height: gridH,
            extent: { xmin: 0, xmax: 10, ymin: 0, ymax: 8 },
            colormap: 'viridis',
            interpolation: 'linear',
            opacity: 1.0
        });

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(10);
        ax.limits.ymin.set(0);
        ax.limits.ymax.set(8);

        this.buildPanel(ax, plot);
    }

    private buildPanel(ax: Axis, plot: ReturnType<typeof heatmap>) {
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
            opt.textContent = `Colorbar: ${v.toUpperCase()}`;
            select.appendChild(opt);
        });
        select.value = 'gpu';
        panel.appendChild(select);

        let domCb: any;
        let gpuCb: any;

        const sync = () => {
            domCb?.dispose();
            gpuCb?.dispose();
            domCb = undefined;
            gpuCb = undefined;
            if (select.value === 'dom') domCb = attachColorbarToPlot(ax, plot, this.container, { position: 'right', label: 'Heatmap' });
            if (select.value === 'gpu') gpuCb = attachGpuColorbarToPlot(ax, plot, this.container, { position: 'right', label: 'Heatmap' });
        };

        select.onchange = sync;
        sync();

        this.container.appendChild(panel);
        this.cleanup.push(() => panel.remove());
        this.cleanup.push(() => domCb?.dispose());
        this.cleanup.push(() => gpuCb?.dispose());
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

export function launchColorbarDemo() {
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

    const demo = new ColorbarDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}