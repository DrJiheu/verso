import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { heatmap } from '../plots/heatmap';
import { contour } from '../plots/contour';
import { contourf } from '../plots/contourf';
import { datashader } from '../plots/datashader';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { attachColorbarToPlot } from '../layout/plot_helpers';

type Extent = { xmin: number; xmax: number; ymin: number; ymax: number };

export class RasterDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'raster-demo-' + Math.random().toString(36).substring(2, 6);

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

        const viewports = [
            { x: 0, y: 0, w: 0.5, h: 0.5 },
            { x: 0.5, y: 0, w: 0.5, h: 0.5 },
            { x: 0, y: 0.5, w: 0.5, h: 0.5 },
            { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }
        ];

        const gridW = 220;
        const gridH = 220;
        const gridExtent: Extent = { xmin: -3, xmax: 3, ymin: -3, ymax: 3 };
        const gridValues = buildWaveGrid(gridW, gridH, gridExtent);

        // Heatmap
        const axHeat = new Axis({ viewport: viewports[0], margins: { left: 60, right: 20, top: 30, bottom: 45 } });
        applyDemoAxisStyle(axHeat);
        axHeat.title = 'Heatmap';
        axHeat.xTitle = 'X';
        axHeat.yTitle = 'Y';
        this.fig.addAxis(axHeat);
        const heat = heatmap(axHeat, gridValues, {
            width: gridW,
            height: gridH,
            extent: gridExtent,
            colormap: 'viridis',
            interpolation: 'linear',
            opacity: 1.0
        });
        axHeat.limits.xmin.set(gridExtent.xmin);
        axHeat.limits.xmax.set(gridExtent.xmax);
        axHeat.limits.ymin.set(gridExtent.ymin);
        axHeat.limits.ymax.set(gridExtent.ymax);

        // Contourf
        const axContourf = new Axis({ viewport: viewports[1], margins: { left: 60, right: 20, top: 30, bottom: 45 } });
        applyDemoAxisStyle(axContourf);
        axContourf.title = 'Contourf';
        axContourf.xTitle = 'X';
        axContourf.yTitle = 'Y';
        this.fig.addAxis(axContourf);
        contourf(axContourf, gridValues, {
            width: gridW,
            height: gridH,
            extent: gridExtent,
            colormap: 'plasma',
            levels: 14,
            interpolation: 'nearest',
            opacity: 0.95
        });
        axContourf.limits.xmin.set(gridExtent.xmin);
        axContourf.limits.xmax.set(gridExtent.xmax);
        axContourf.limits.ymin.set(gridExtent.ymin);
        axContourf.limits.ymax.set(gridExtent.ymax);

        // Contour
        const axContour = new Axis({ viewport: viewports[2], margins: { left: 60, right: 20, top: 30, bottom: 45 } });
        applyDemoAxisStyle(axContour);
        axContour.title = 'Contour';
        axContour.xTitle = 'X';
        axContour.yTitle = 'Y';
        this.fig.addAxis(axContour);
        contour(axContour, gridValues, {
            width: gridW,
            height: gridH,
            extent: gridExtent,
            levels: 12,
            colormap: 'turbo',
            lineWidth: 1.6,
            softAA: 'analytic',
            opacity: 0.9
        });
        axContour.limits.xmin.set(gridExtent.xmin);
        axContour.limits.xmax.set(gridExtent.xmax);
        axContour.limits.ymin.set(gridExtent.ymin);
        axContour.limits.ymax.set(gridExtent.ymax);

        // Datashader
        const axData = new Axis({ viewport: viewports[3], margins: { left: 60, right: 20, top: 30, bottom: 45 } });
        applyDemoAxisStyle(axData);
        axData.title = 'Datashader';
        axData.xTitle = 'X';
        axData.yTitle = 'Y';
        this.fig.addAxis(axData);

        const pointCount = 250000;
        const { x: ptsX, y: ptsY, extent: ptExtent } = buildPointCloud(pointCount);
        const cloud = datashader(axData, ptsX, ptsY, {
            width: 320,
            height: 320,
            extent: ptExtent,
            colormap: 'magma',
            normalize: 'log',
            interpolation: 'linear',
            opacity: 1.0
        });

        axData.limits.xmin.set(ptExtent.xmin);
        axData.limits.xmax.set(ptExtent.xmax);
        axData.limits.ymin.set(ptExtent.ymin);
        axData.limits.ymax.set(ptExtent.ymax);

        const heatCb = attachColorbarToPlot(axHeat, heat, this.container, { position: 'right', label: 'Heatmap' });
        const dataCb = attachColorbarToPlot(axData, cloud, this.container, { position: 'right', label: 'Datashader', offset: { x: 60, y: 0 } });
        this.cleanup.push(heatCb.dispose, dataCb.dispose);
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

function buildWaveGrid(width: number, height: number, extent: Extent): Float32Array {
    const values = new Float32Array(width * height);
    for (let j = 0; j < height; j++) {
        const ty = j / (height - 1);
        const y = extent.ymin + (extent.ymax - extent.ymin) * ty;
        for (let i = 0; i < width; i++) {
            const tx = i / (width - 1);
            const x = extent.xmin + (extent.xmax - extent.xmin) * tx;
            const r = Math.sqrt(x * x + y * y);
            const v = Math.sin(r * 3.0) * Math.exp(-r * 0.5) + Math.cos(x * 1.2) * 0.2;
            values[j * width + i] = v;
        }
    }
    return values;
}

function buildPointCloud(count: number) {
    const x = new Float32Array(count);
    const y = new Float32Array(count);
    const centers = [
        { x: -1.5, y: -0.5, s: 0.6 },
        { x: 1.0, y: 1.2, s: 0.45 },
        { x: 0.5, y: -1.4, s: 0.35 }
    ];

    for (let i = 0; i < count; i++) {
        const c = centers[i % centers.length];
        const gx = randn() * c.s + c.x;
        const gy = randn() * c.s + c.y;
        x[i] = gx;
        y[i] = gy;
    }

    return {
        x,
        y,
        extent: { xmin: -3, xmax: 3, ymin: -3, ymax: 3 }
    };
}

function randn() {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export function launchRasterDemo() {
    const container = document.createElement('div');
    container.id = 'raster-demo-root';
    Object.assign(container.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        background: '#101318',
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

    const demo = new RasterDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}