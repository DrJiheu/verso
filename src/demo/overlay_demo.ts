import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { scatter } from '../plots/scatter';
import { datashader } from '../plots/datashader';
import { heatmap } from '../plots/heatmap';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { attachLegendToAxis, attachColorbarToPlot, attachGpuLegendToAxis, attachGpuColorbarToPlot } from '../layout/plot_helpers';

export class OverlayDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'overlay-demo-' + Math.random().toString(36).substring(2, 6);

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
        ax.title = 'GPU Overlays + Datashader Aggregation';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const x = new Float32Array(400);
        const y = new Float32Array(400);
        for (let i = 0; i < x.length; i++) {
            x[i] = i / (x.length - 1) * 10;
            y[i] = Math.sin(x[i]) * 1.2 + Math.cos(x[i] * 0.5) * 0.5;
        }
        lines(ax, x, y, { name: 'Signal', color: [0.1, 0.4, 0.9, 1], width: 2 });
        scatter(ax, x, y, { name: 'Markers', color: [1, 0.4, 0.1, 0.8], size: 4, opacity: 0.7 });

        const gridW = 120;
        const gridH = 120;
        const values = new Float32Array(gridW * gridH);
        for (let j = 0; j < gridH; j++) {
            const ty = j / (gridH - 1);
            for (let i = 0; i < gridW; i++) {
                const tx = i / (gridW - 1);
                const v = Math.sin(tx * Math.PI * 2) * Math.cos(ty * Math.PI * 2);
                values[j * gridW + i] = v;
            }
        }
        const heat = heatmap(ax, values, {
            width: gridW,
            height: gridH,
            extent: { xmin: 0, xmax: 10, ymin: -2, ymax: 2 },
            colormap: 'viridis',
            opacity: 0.6,
            interpolation: 'linear',
            zOrder: 0.9
        });

        const count = 160000;
        const xPts = new Float32Array(count);
        const yPts = new Float32Array(count);
        const weights = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const t = Math.random() * Math.PI * 2;
            const r = Math.random() * 1.5 + 0.4;
            xPts[i] = 5 + Math.cos(t) * r + (Math.random() - 0.5) * 0.5;
            yPts[i] = Math.sin(t) * r + (Math.random() - 0.5) * 0.5;
            weights[i] = Math.random() * 2 + 0.5;
        }
        const cloud = datashader(ax, xPts, yPts, {
            width: 220,
            height: 220,
            extent: { xmin: 0, xmax: 10, ymin: -2, ymax: 2 },
            colormap: 'magma',
            normalize: 'log',
            aggregation: 'sum',
            weights
        });

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(10);
        ax.limits.ymin.set(-2);
        ax.limits.ymax.set(2);

        const gpuLegend = attachGpuLegendToAxis(ax, this.container, { position: 'top-right' });
        const gpuColorbar = attachGpuColorbarToPlot(ax, cloud, this.container, { position: 'right', label: 'Datashader' });
        this.cleanup.push(gpuLegend.dispose, gpuColorbar.dispose);

        this.buildPanel(ax, heat, cloud);
    }

    private buildPanel(ax: Axis, heat: any, cloud: any) {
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

        const legendMode = document.createElement('select');
        ['gpu', 'dom', 'off'].forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = `Legend: ${v.toUpperCase()}`;
            legendMode.appendChild(opt);
        });
        legendMode.value = 'gpu';
        panel.appendChild(legendMode);

        const colorbarMode = document.createElement('select');
        ['gpu', 'dom', 'off'].forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = `Colorbar: ${v.toUpperCase()}`;
            colorbarMode.appendChild(opt);
        });
        colorbarMode.value = 'gpu';
        colorbarMode.style.marginLeft = '8px';
        panel.appendChild(colorbarMode);

        const agg = document.createElement('select');
        ['count', 'sum', 'mean', 'max'].forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = `Agg: ${v.toUpperCase()}`;
            agg.appendChild(opt);
        });
        agg.value = 'sum';
        agg.style.marginLeft = '8px';
        panel.appendChild(agg);

        let domLegend: any;
        let gpuLegend: any;
        let domColorbar: any;
        let gpuColorbar: any;

        const syncLegend = () => {
            domLegend?.dispose();
            gpuLegend?.dispose();
            domLegend = undefined;
            gpuLegend = undefined;
            if (legendMode.value === 'dom') domLegend = attachLegendToAxis(ax, this.container, { position: 'top-right' });
            if (legendMode.value === 'gpu') gpuLegend = attachGpuLegendToAxis(ax, this.container, { position: 'top-right' });
        };

        const syncColorbar = () => {
            domColorbar?.dispose();
            gpuColorbar?.dispose();
            domColorbar = undefined;
            gpuColorbar = undefined;
            if (colorbarMode.value === 'dom') domColorbar = attachColorbarToPlot(ax, cloud, this.container, { position: 'right', label: 'Datashader' });
            if (colorbarMode.value === 'gpu') gpuColorbar = attachGpuColorbarToPlot(ax, cloud, this.container, { position: 'right', label: 'Datashader' });
        };

        legendMode.onchange = syncLegend;
        colorbarMode.onchange = syncColorbar;
        syncLegend();
        syncColorbar();

        agg.onchange = () => {
            cloud.setOpts({ aggregation: agg.value });
            heat.setOpts({ opacity: heat.opts.opacity ?? 0.6 });
        };

        this.container.appendChild(panel);
        this.cleanup.push(() => panel.remove());
        this.cleanup.push(() => domLegend?.dispose());
        this.cleanup.push(() => gpuLegend?.dispose());
        this.cleanup.push(() => domColorbar?.dispose());
        this.cleanup.push(() => gpuColorbar?.dispose());
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

export function launchOverlayDemo() {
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

    const demo = new OverlayDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}