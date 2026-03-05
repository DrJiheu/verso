import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { scatter } from '../plots/scatter';
import { datashader } from '../plots/datashader';
import { heatmap } from '../plots/heatmap';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { attachGpuLegendToAxis, attachGpuColorbarToPlot } from '../layout/plot_helpers';

function seededRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

export class PerfDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];
    private initPromise: Promise<void>;
    private axis: Axis | null = null;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'perf-demo-' + Math.random().toString(36).substring(2, 6);

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        this.initPromise = this.init();
    }

    private async init() {
        await this.fig.ready();

        const interaction = new Interaction(this.fig);
        new Toolbar(this.fig, this.container, {}, interaction);

        const ax = new Axis({ margins: { left: 70, right: 70, top: 50, bottom: 60 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Performance Test Scene';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);
        this.axis = ax;

        const rng = seededRng(1337);

        // Dense line plot
        const lineCount = 1_000_000;
        const xLine = new Float32Array(lineCount);
        const yLine = new Float32Array(lineCount);
        for (let i = 0; i < lineCount; i++) {
            const t = i / (lineCount - 1);
            const x = t * 100;
            xLine[i] = x;
            yLine[i] = Math.sin(x * 0.08) + Math.cos(x * 0.03) * 0.35;
        }
        lines(ax, xLine, yLine, { name: 'Signal', color: [0.15, 0.7, 1.0, 1], width: 2, lod: true });

        // Scatter cloud (repeatable)
        const scatterCount = 500_000;
        const xScatter = new Float32Array(scatterCount);
        const yScatter = new Float32Array(scatterCount);
        for (let i = 0; i < scatterCount; i++) {
            const t = rng() * Math.PI * 2;
            const r = 2.0 + rng() * 1.5;
            xScatter[i] = 50 + Math.cos(t) * r + (rng() - 0.5) * 2.0;
            yScatter[i] = Math.sin(t) * r + (rng() - 0.5) * 2.0;
        }
        scatter(ax, xScatter, yScatter, { name: 'Scatter', color: [1.0, 0.5, 0.2, 0.35], size: 2 });

        // Heatmap grid
        const gridW = 360;
        const gridH = 360;
        const values = new Float32Array(gridW * gridH);
        for (let j = 0; j < gridH; j++) {
            const ty = j / (gridH - 1);
            for (let i = 0; i < gridW; i++) {
                const tx = i / (gridW - 1);
                const v = Math.sin(tx * Math.PI * 4) * Math.cos(ty * Math.PI * 3);
                values[j * gridW + i] = v;
            }
        }
        heatmap(ax, values, {
            width: gridW,
            height: gridH,
            extent: { xmin: 0, xmax: 100, ymin: -5, ymax: 5 },
            colormap: 'viridis',
            opacity: 0.5,
            interpolation: 'linear',
            zOrder: 0.8
        });

        // Datashader aggregation
        const dsCount = 800_000;
        const xPts = new Float32Array(dsCount);
        const yPts = new Float32Array(dsCount);
        const weights = new Float32Array(dsCount);
        for (let i = 0; i < dsCount; i++) {
            const t = rng() * Math.PI * 2;
            const r = 1.5 + rng() * 2.2;
            xPts[i] = 50 + Math.cos(t) * r + (rng() - 0.5) * 4.0;
            yPts[i] = Math.sin(t) * r + (rng() - 0.5) * 3.0;
            weights[i] = 0.5 + rng() * 2.0;
        }
        const cloud = datashader(ax, xPts, yPts, {
            width: 300,
            height: 300,
            extent: { xmin: 0, xmax: 100, ymin: -5, ymax: 5 },
            colormap: 'magma',
            normalize: 'log',
            aggregation: 'sum',
            weights
        });

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(100);
        ax.limits.ymin.set(-5);
        ax.limits.ymax.set(5);

        const gpuLegend = attachGpuLegendToAxis(ax, this.container, { position: 'top-right' });
        const gpuColorbar = attachGpuColorbarToPlot(ax, cloud, this.container, { position: 'right', label: 'Datashader' });
        this.cleanup.push(gpuLegend.dispose, gpuColorbar.dispose);
    }

    ready(): Promise<void> {
        return this.initPromise;
    }

    getFigure(): Figure {
        return this.fig;
    }

    getAxis(): Axis | null {
        return this.axis;
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.axis = null;
        this.fig.dispose();
    }
}

export function launchPerfDemo() {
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

    const demo = new PerfDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
